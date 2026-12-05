import { FACTIONS } from '../data/defs';
import { hostRoom, joinRoom, type Match, type Pending } from '../net/lobby';
import { normalizeCode, type Faction, type MapName } from '../net/protocol';
import { defaultEnemy } from './factionPick';
import { connectRoom, multiplayerStatus, negotiate, type Transport } from '../net/transport';

/**
 * The Multiplayer panel of the main menu (MENU-2, NET-1): host a room with the faction and map picked on the Single
 * player panel and share its code, or join a friend's room with theirs. When both are in, the match starts.
 */

export const ONLINE_CSS = `
#menu .mp [hidden] { display: none !important; }
#menu .mp { display: flex; flex-direction: column; gap: 16px; max-width: 760px; }
#menu .mp-cards { display: grid; grid-template-columns: 1fr 1fr; gap: 16px; }
#menu .mp-card { display: flex; flex-direction: column; gap: 10px; padding: 20px; border-radius: var(--r); border: 1px solid var(--edge); background: var(--panel); }
#menu .mp-card h3 { margin: 0; font-size: 19px; color: var(--accent); }
#menu .mp-card p { margin: 0; color: var(--ink); font-size: 13.5px; }
#menu .mp-card b { color: var(--ink); }
#menu .mp button.act { align-self: flex-start; padding: 11px 22px; border-radius: var(--r-s); border: 0; cursor: pointer; font: inherit; font-weight: 700; letter-spacing: .06em; background: var(--btn-bg); color: var(--accent-ink); }
#menu .mp button.act:disabled { opacity: .45; cursor: default; }
#menu .mp button.ghost { padding: 10px 18px; border-radius: var(--r-s); border: 1px solid var(--edge); background: var(--field); color: var(--ink); font: inherit; font-weight: 600; cursor: pointer; }
#menu .mp input { width: 9ch; padding: 10px 12px; border-radius: var(--r-s); border: 1px solid var(--edge); background: var(--field); color: var(--ink); font: 600 20px/1 ui-monospace, monospace; letter-spacing: .2em; text-transform: uppercase; }
#menu .mp .guest-faction { align-self: flex-start; }
#menu .mp .guest-faction button { padding: 8px 12px; font-size: 13px; }
#menu .mp .joinrow { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
#menu .mp-wait { padding: 22px; border-radius: var(--r); border: 1px solid var(--edge); background: var(--sel-bg); display: flex; flex-direction: column; gap: 12px; }
#menu .mp-code { font: 800 44px/1 ui-monospace, monospace; letter-spacing: .3em; color: var(--accent); }
#menu .mp-status { color: var(--ink); }
#menu .mp-status::after { content: ''; display: inline-block; width: 1.2em; text-align: left; animation: mp-dots 1.2s steps(4) infinite; }
@keyframes mp-dots { 0% { content: ''; } 25% { content: '.'; } 50% { content: '..'; } 75% { content: '...'; } }
#menu .mp-err { margin: 0; color: var(--bad); min-height: 1.4em; }
#menu .mp-off { padding: 18px 20px; border-radius: var(--r); border: 1px dashed var(--edge); background: var(--field); color: var(--ink); }
@media (max-width: 860px) { #menu .mp-cards { grid-template-columns: 1fr; } }
`;

const NAMES = { human: 'Aegis Union', alien: 'Vrax Hive', crystal: 'Shardborn' } as const;
const MAP_NAMES = { crossroads: 'Crossroads', riverbed: 'Riverbed', highlands: 'Highlands', generated: 'Generated' } as const;

export interface OnlinePanelDeps {
  pick(): { faction: Faction; map: MapName; mapSeed: number };
  /** A fresh random seed for a hosted match. */
  seed(): number;
  start(m: Match): void;
  status?: typeof multiplayerStatus;
  ticket?: typeof negotiate;
  connect?: (t: Awaited<ReturnType<typeof negotiate>>) => Promise<Transport>;
}

export function mountOnlinePanel(el: HTMLElement, badge: HTMLElement, deps: OnlinePanelDeps): { refresh(): void } {
  el.innerHTML = `<div class="mp">
    <div class="mp-off" hidden></div>
    <div class="mp-cards">
      <div class="mp-card"><h3>Host a match</h3><p>You play <b data-mp="faction"></b> on <b data-mp="map"></b>, as picked on the Single player page. Your friend picks their own faction.</p><button class="act" id="mp-host">Create room</button></div>
      <div class="mp-card"><h3>Join a match</h3><p>Type the room code your friend gives you, and pick your faction.</p><div class="seg guest-faction" role="group" aria-label="Your faction">${FACTIONS.map((f) => `<button data-guest="${f}">${NAMES[f]}</button>`).join('')}</div><div class="joinrow"><input id="mp-code" maxlength="7" autocomplete="off" spellcheck="false" aria-label="Room code" placeholder="ABC234"><button class="act" id="mp-join">Join</button></div></div>
    </div>
    <div class="mp-wait" hidden><div>Room code</div><div class="mp-code" id="mp-room"></div><div class="mp-status" id="mp-status"></div><div class="joinrow"><button class="ghost" id="mp-copy" hidden>Copy code</button><button class="ghost" id="mp-cancel">Cancel</button></div></div>
    <p class="mp-err" id="mp-err" role="alert"></p>
    <p class="note">One versus one against a friend over the internet. Online matches run at normal speed and cannot be paused.</p>
  </div>`;
  const q = <T extends HTMLElement>(s: string): T => el.querySelector<T>(s)!;
  const off = q('.mp-off');
  const cards = q('.mp-cards');
  const wait = q('.mp-wait');
  const err = q('#mp-err');
  const code = q<HTMLInputElement>('#mp-code');
  const hostBtn = q<HTMLButtonElement>('#mp-host');
  const joinBtn = q<HTMLButtonElement>('#mp-join');
  const copyBtn = q<HTMLButtonElement>('#mp-copy');
  let pending: Pending | null = null;
  let transport: Transport | null = null;
  let busy = false;
  /** The faction this browser plays when it joins a room (SHB-18): its own pick, not the host's. */
  let guestFaction: Faction = deps.pick().faction;
  let guestTouched = false;
  const showGuest = (): void => el.querySelectorAll<HTMLElement>('[data-guest]').forEach((b) => b.classList.toggle('sel', b.dataset.guest === guestFaction));
  el.querySelector('.guest-faction')?.addEventListener('click', (e) => {
    const f = (e.target as HTMLElement).closest<HTMLElement>('[data-guest]')?.dataset.guest as Faction | undefined;
    if (f && FACTIONS.includes(f)) {
      guestFaction = f;
      guestTouched = true;
      showGuest();
    }
  });
  showGuest();

  const refresh = (): void => {
    const p = deps.pick();
    q('[data-mp="faction"]').textContent = NAMES[p.faction];
    // Until the player picks one here, the guest seat follows the Single player pick.
    if (!guestTouched) guestFaction = p.faction;
    showGuest();
    q('[data-mp="map"]').textContent = p.map === 'generated' ? `${MAP_NAMES.generated} (seed ${p.mapSeed})` : MAP_NAMES[p.map];
  };
  const show = (waiting: boolean, room = '', status = ''): void => {
    cards.hidden = waiting;
    wait.hidden = !waiting;
    q('#mp-room').textContent = room;
    q('#mp-status').textContent = status;
    copyBtn.hidden = !room;
  };
  const reset = (message = ''): void => {
    pending?.cancel();
    pending = null;
    transport?.close();
    transport = null;
    busy = false;
    show(false);
    err.textContent = message;
  };
  const begin = async (room: string | null): Promise<void> => {
    if (busy) return;
    busy = true;
    err.textContent = '';
    show(true, room ?? '', 'Connecting');
    try {
      const ticket = await (deps.ticket ?? negotiate)(room);
      if (!busy) return;
      transport = await (deps.connect ?? connectRoom)(ticket);
      if (!busy) {
        transport.close();
        return;
      }
      transport.onClose = () => reset('The connection to the game server was lost.');
      if (room === null) {
        const p = deps.pick();
        show(true, ticket.room, 'Waiting for your friend to join');
        pending = hostRoom(transport, ticket.room, { seed: deps.seed(), map: p.map, ...(p.map === 'generated' ? { mapSeed: p.mapSeed } : {}), factions: [p.faction, defaultEnemy(p.faction)] });
      } else {
        show(true, ticket.room, 'Joining');
        pending = joinRoom(transport, ticket.room, undefined, guestFaction);
      }
      const match = await pending.match;
      transport.onClose = null;
      q('#mp-status').textContent = 'Starting';
      deps.start(match);
    } catch (e) {
      if (e instanceof Error && e.message === 'cancelled') return;
      reset(e instanceof Error ? e.message : 'Something went wrong.');
    }
  };

  hostBtn.addEventListener('click', () => void begin(null));
  const join = (): void => {
    const c = normalizeCode(code.value);
    if (!c) {
      err.textContent = 'A room code is six letters and numbers, like ABC234.';
      return;
    }
    void begin(c);
  };
  joinBtn.addEventListener('click', join);
  code.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') join();
    e.stopPropagation();
  });
  q('#mp-cancel').addEventListener('click', () => reset());
  copyBtn.addEventListener('click', () => {
    const room = q('#mp-room').textContent ?? '';
    navigator.clipboard?.writeText(room).then(
      () => (copyBtn.textContent = 'Copied'),
      () => undefined,
    );
  });

  // Online play needs the website's game server; say so plainly where it is missing (NET-1).
  hostBtn.disabled = joinBtn.disabled = true;
  void (deps.status ?? multiplayerStatus)().then((s) => {
    hostBtn.disabled = joinBtn.disabled = !s.available;
    off.hidden = s.available;
    off.textContent = s.reason;
    cards.hidden = !s.available;
    badge.hidden = s.available;
  });
  refresh();
  return { refresh };
}
