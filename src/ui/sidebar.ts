import { buildingDef, hqOf, structuresOf, unitDef, type Faction } from '../data/defs';
import { cancelPlan } from './cancelPlan';
import { ensureTheme, type SkinId } from './theme';
import { fireState, queueRefusal, rallyHint, SellConfirm, superweaponRows } from './feedback';
import { newestQueued, trainKinds, trainSource } from './production';
import { QUEUE_MAX, TICKS_PER_SECOND, type BuildingSnap, type Snapshot } from '../sim';

const CSS = `
#sidebar { position: fixed; right: 12px; top: 12px; bottom: 12px; width: 248px; display: flex; flex-direction: column; gap: 8px; pointer-events: none; font: 12px/1.25 var(--font-body); color: var(--ink); }
#sidebar .box { background: var(--panel-big); border: 1px solid var(--edge); border-radius: var(--r); clip-path: var(--clip); box-shadow: var(--frame-shadow); padding: 8px 10px; pointer-events: auto; }
#sidebar .res { display: flex; justify-content: space-between; align-items: center; font-size: 15px; font-weight: 600; font-family: var(--font-head); font-stretch: 87.5%; letter-spacing: .08em; text-transform: uppercase; }
#sidebar .res .cr { color: var(--accent); }
#sidebar .power { height: 6px; background: var(--field); border-radius: 3px; margin-top: 6px; overflow: hidden; }
#sidebar .power > i { display: block; height: 100%; background: var(--good); }
#sidebar .power.low > i { background: var(--bad); }
#sidebar .power-label { display: flex; justify-content: space-between; font-size: 11px; color: var(--ink-dim); margin-top: 3px; }
#sidebar .power-label.low { color: var(--bad); }
#sidebar h4 { margin: 0 0 8px; font-size: 12px; letter-spacing: .14em; color: var(--ink-dim); }
#sidebar .list { overflow-y: auto; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
#sidebar .scroll { flex: 1; min-height: 0; overflow-y: auto; display: flex; flex-direction: column; gap: 8px; }
#sidebar button.item { position: relative; text-align: left; background: var(--field); color: inherit; border: 1px solid var(--edge); border-radius: var(--r-s); clip-path: var(--clip-s); padding: 5px 6px; cursor: pointer; overflow: hidden; font: inherit; }
#sidebar button.item:hover:not(.off) { border-color: var(--accent); }
#sidebar button.item.off { opacity: .55; cursor: not-allowed; }
#sidebar button.item.ready { border-color: var(--warn); animation: pulse 1.4s ease-in-out infinite alternate; }
#sidebar button.item .n { display: block; font-weight: 600; }
#sidebar button.item.has-ic { display: grid; grid-template-columns: 40px minmax(0, 1fr); grid-template-rows: auto auto; column-gap: 5px; align-content: center; align-items: center; min-height: 50px; padding: 4px 5px; }
#sidebar button.item.has-ic .ic { grid-row: 1 / span 2; width: 40px; height: 40px; display: block; object-fit: contain; pointer-events: none; }
#sidebar button.item.has-ic .n { font-family: var(--font-head); font-stretch: 87.5%; font-size: 11.5px; line-height: 1.1; align-self: end; }
#sidebar button.item.has-ic .c { align-self: start; }
#sidebar button.item.has-ic .q { left: 6px; right: auto; top: 5px; padding: 0 3px; border-radius: 3px; background: rgba(0,0,0,.6); line-height: 1.3; }
#sidebar button.item .c { color: var(--accent); font-size: 11px; }
#sidebar button.item .q { position: absolute; right: 5px; top: 4px; font-size: 11px; color: var(--warn); }
#sidebar button.item .p { position: absolute; left: 0; bottom: 0; height: 3px; background: var(--accent); }
#sidebar button.act { background: var(--sel-bg); color: inherit; border: 1px solid var(--edge); border-radius: var(--r-s); padding: 4px 8px; cursor: pointer; font: inherit; margin-right: 6px; }
#sidebar button.act:hover { border-color: var(--accent); }
#sidebar .sel-name { font-weight: 600; margin-bottom: 4px; font-family: var(--font-head); font-stretch: 87.5%; letter-spacing: .08em; text-transform: uppercase; font-size: 14px; }
@keyframes pulse { from { box-shadow: 0 0 2px rgba(224,176,64,.15); } to { box-shadow: 0 0 6px rgba(224,176,64,.3); } }
@media (prefers-reduced-motion: reduce) { #sidebar button.item.ready, #sidebar .sw-row.ready button.fire { animation: none; } }
#sidebar .sw { border-color: var(--warn); }
#sidebar .sw-row { display: grid; grid-template-columns: 1fr auto; gap: 3px 8px; align-items: center; }
#sidebar .sw-row + .sw-row { margin-top: 8px; }
#sidebar .sw-name { font-weight: 600; }
#sidebar .sw-state { font-size: 11px; color: var(--ink-dim); }
#sidebar .sw-bar { grid-column: 1 / -1; height: 5px; background: var(--field); border-radius: 3px; overflow: hidden; }
#sidebar .sw-bar > i { display: block; height: 100%; background: linear-gradient(90deg, #a0582a, #ff9a3a); }
#sidebar button.fire { grid-row: 1 / span 2; grid-column: 2; min-width: 66px; padding: 9px 10px; border-radius: var(--r-s); border: 1px solid var(--edge); background: var(--field); color: var(--ink-dim); font: 700 12px/1 var(--font-head); letter-spacing: .1em; text-transform: uppercase; cursor: not-allowed; }
#sidebar .sw-row.ready .sw-bar > i { background: var(--warn); }
#sidebar .sw-row.ready button.fire { cursor: pointer; color: var(--accent-ink); background: var(--btn-bg); border-color: var(--accent); animation: swpulse .9s ease-in-out infinite alternate; }
#sidebar .sw.alien .sw-row.ready .sw-bar > i, #sidebar .sw.crystal .sw-row.ready .sw-bar > i { background: var(--accent); }
#sidebar .sw-row.armed button.fire { cursor: pointer; background: #3a1010; color: var(--bad); border-color: var(--bad); animation: none; }
#sidebar .sw-row.armed .sw-state { color: var(--bad); }
@keyframes swpulse { from { box-shadow: 0 0 2px rgba(255,138,58,.15); } to { box-shadow: 0 0 7px rgba(255,176,74,.3); } }
`;

interface ItemData {
  act: string;
  kind: string;
  src: number;
  idx: number;
  name: string;
  cost: number;
  off: boolean;
  ready: boolean;
  pct: number;
  count: number;
  title: string;
  /** Why the item is unavailable, shown when it is clicked anyway. */
  why: string;
}

interface ItemRef {
  el: HTMLButtonElement;
  n: HTMLElement;
  c: HTMLElement;
  q: HTMLElement;
  p: HTMLElement;
  kind: string;
}

export interface SidebarActions {
  /** Whether the sidebar accepts clicks right now (not while paused or after the game ends). */
  enabled(): boolean;
  produce(source: number, kind: string): void;
  cancel(source: number, index: number): void;
  startPlacement(source: number, kind: string): void;
  sell(id: number): void;
  repair(id: number, on: boolean): void;
  fire(id: number): void;
  /** An action was refused; tell the player why. */
  refused(reason: string): void;
}

const own = (snap: Snapshot): BuildingSnap[] => snap.buildings.filter((b) => b.owner === snap.viewer);

function missing(snap: Snapshot, requires: readonly string[]): string[] {
  const have = new Set(own(snap).map((b) => b.kind));
  return requires.filter((r) => !have.has(r));
}

/** How many items a Ctrl-click queues. */
export const BULK_QUEUE = 5;

/** What a building's repair drones do (DRN-4), in plain words, or null for a building without them. */
export function dronesText(kind: string): string | null {
  const d = buildingDef(kind).drones;
  return d ? `Its repair drones mend up to ${d.count === 3 ? 'three' : d.count} of your units within ${d.range} tiles` : null;
}

/** A build button's tooltip: what it still requires, else its name and power, and what its drones do (DRN-4). */
export function buildTitle(kind: string, missing: readonly string[]): string {
  if (missing.length) return `Requires ${missing.join(', ')}`;
  const d = buildingDef(kind);
  const drones = dronesText(kind);
  return `${d.name}: power ${d.power > 0 ? '+' : ''}${d.power}${drones ? `. ${drones}` : ''}`;
}

export class Sidebar {
  private root = document.createElement('div');
  private resEl: HTMLElement;
  private buildEl: HTMLElement;
  private trainEl: HTMLElement;
  private selEl: HTMLElement;
  private swEl: HTMLElement;
  private swRows: HTMLElement;
  private swRefs = new Map<number, { row: HTMLElement; name: HTMLElement; state: HTMLElement; bar: HTMLElement; btn: HTMLButtonElement }>();
  private queues = new Map<number, { kind: string }[]>();
  private mine: BuildingSnap[] = [];
  /** Ticks left on each own superweapon (SW-1). */
  private left = new Map<number, number>();
  private lastKey = '';
  private selKey = 'init';
  private lastAt = 0;
  private sellConfirm = new SellConfirm(3000);

  constructor(private actions: SidebarActions, faction: SkinId = 'human') {
    ensureTheme();
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.appendChild(style);
    this.root.id = 'sidebar';
    this.root.className = 'skin';
    this.root.dataset.faction = faction;
    this.root.innerHTML = '<div class="box" id="sb-res"></div><div class="box sw" id="sb-sw" style="display:none"><h4>Superweapon</h4><div id="sb-sw-rows"></div></div><div class="scroll"><div class="box" id="sb-sel" style="display:none"></div><div class="box"><h4>Structures</h4><div class="list" id="sb-build"></div></div><div class="box"><h4>Units</h4><div class="list" id="sb-train"></div></div></div>';
    document.body.appendChild(this.root);
    this.resEl = this.root.querySelector('#sb-res') as HTMLElement;
    this.buildEl = this.root.querySelector('#sb-build') as HTMLElement;
    this.trainEl = this.root.querySelector('#sb-train') as HTMLElement;
    this.selEl = this.root.querySelector('#sb-sel') as HTMLElement;
    this.swEl = this.root.querySelector('#sb-sw') as HTMLElement;
    this.swRows = this.root.querySelector('#sb-sw-rows') as HTMLElement;
    this.root.addEventListener('click', (e) => this.onClick(e, false));
    this.root.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.onClick(e, true);
    });
  }

  /** Queues one item, or five with Ctrl held; the sim ignores any that do not fit or cannot be afforded. */
  private queue(src: number, kind: string, bulk: boolean): void {
    for (let i = 0; i < (bulk ? BULK_QUEUE : 1); i++) this.actions.produce(src, kind);
  }

  /** Queues one unit, or five with Ctrl held, each to the producer that would finish it soonest (PRD-11). */
  private train(kind: string, bulk: boolean): void {
    const plan = this.mine.map((b) => ({ ...b, queue: [...b.queue] }));
    for (let i = 0; i < (bulk ? BULK_QUEUE : 1); i++) {
      const src = trainSource(plan, kind);
      if (src === null) return;
      this.actions.produce(src, kind);
      plan.find((b) => b.id === src)?.queue.push({ kind, pct: 0, ready: false });
    }
  }

  /** Cancels the newest queued unit of a kind across all buildings, or five with Ctrl held (PRD-12). */
  private untrain(kind: string, bulk: boolean): void {
    const plan = this.mine.map((b) => ({ ...b, queue: [...b.queue] }));
    for (let i = 0; i < (bulk ? BULK_QUEUE : 1); i++) {
      const q = newestQueued(plan, kind);
      if (!q) return;
      this.actions.cancel(q.source, q.index);
      plan.find((b) => b.id === q.source)?.queue.splice(q.index, 1);
    }
  }

  private onClick(e: MouseEvent, right: boolean): void {
    const el = (e.target as HTMLElement).closest('[data-act]') as HTMLElement | null;
    if (!el || !this.actions.enabled()) return;
    const a = el.dataset.act;
    const kind = el.dataset.kind ?? '';
    const src = Number(el.dataset.src ?? -1);
    const idx = Number(el.dataset.idx ?? -1);
    if (right) {
      // Cancelling is always allowed, even when the item is disabled (full queue, unaffordable, locked).
      if (a === 'train') this.untrain(kind, e.ctrlKey);
      else if (idx >= 0 && a === 'build') for (const i of cancelPlan(this.queues.get(src) ?? [], kind, e.ctrlKey ? BULK_QUEUE : 1)) this.actions.cancel(src, i);
      return;
    }
    if (el.classList.contains('off')) {
      if (el.dataset.why) this.actions.refused(el.dataset.why);
      return;
    }
    if (a === 'build') {
      if (el.classList.contains('ready')) this.actions.startPlacement(src, kind);
      else this.queue(src, kind, e.ctrlKey);
    } else if (a === 'train') this.train(kind, e.ctrlKey);
    else if (a === 'sell') {
      if (this.sellConfirm.click(src, performance.now()) === 'sell') this.actions.sell(src);
      this.selKey = 'stale';
      this.lastKey = '';
    }
    else if (a === 'repair') this.actions.repair(src, el.dataset.on === '1');
    else if (a === 'fire') this.actions.fire(src);
  }

  update(snap: Snapshot, selectedBuilding: number | null, now: number, targeting: number | null = null): void {
    const me = snap.viewer;
    if (me === null) return;
    const player = snap.players[me];
    if (!player) return;
    const mine = own(snap);
    this.mine = mine;
    this.queues = new Map(mine.map((b) => [b.id, b.queue.map((q) => ({ kind: q.kind }))]));
    const armed = selectedBuilding !== null && this.sellConfirm.armed(selectedBuilding, now);
    // Seconds left on each own superweapon (SW-1), so the panel's countdown ticks over.
    const left = (snap.superweapons ?? []).filter((w) => w.owner === me).map((w) => [w.id, Math.ceil(w.left / TICKS_PER_SECOND)]);
    this.left = new Map((snap.superweapons ?? []).filter((w) => w.owner === me).map((w) => [w.id, w.left]));
    const key = JSON.stringify([player.credits, player.powerOut, player.powerIn, mine.map((b) => [b.id, b.kind, b.hp, b.repairing, b.charge, b.queue.map((q) => [q.kind, q.pct, q.ready])]), selectedBuilding, armed, targeting, left]);
    if (key === this.lastKey || now - this.lastAt < 120) return;
    this.lastKey = key;
    this.lastAt = now;

    const low = player.powerIn > player.powerOut;
    const pct = Math.min(100, Math.round((player.powerIn / Math.max(1, player.powerOut)) * 100));
    this.resEl.innerHTML = `<div class="res"><span>Shards</span><span class="cr">◈ ${player.credits}</span></div><div class="power ${low ? 'low' : ''}"><i style="width:${pct}%"></i></div><div class="power-label ${low ? 'low' : ''}"><span>Power ${player.powerIn}/${player.powerOut}</span><span>${low ? 'LOW POWER' : 'OK'}</span></div>`;

    this.renderBuild(snap, player.faction, player.credits, mine);
    this.renderTrain(snap, player.faction, player.credits, mine);
    this.renderSelection(mine, selectedBuilding, low, armed);
    this.renderSuperweapons(mine, low, targeting, player.faction);
  }

  /** The superweapon panel (UI-9): always in view while the player owns one, with a fire button once it is ready. */
  private renderSuperweapons(mine: BuildingSnap[], low: boolean, targeting: number | null, faction: Faction): void {
    const rows = superweaponRows(mine, low, targeting, this.left);
    this.swEl.style.display = rows.length ? 'block' : 'none';
    this.swEl.classList.toggle('alien', faction === 'alien');
    this.swEl.classList.toggle('crystal', faction === 'crystal');
    const seen = new Set<number>();
    for (const r of rows) {
      seen.add(r.id);
      let ref = this.swRefs.get(r.id);
      if (!ref) {
        // Built once per weapon and updated in place, so a click is never lost to a re-render.
        const row = document.createElement('div');
        row.className = 'sw-row';
        row.innerHTML = '<span class="sw-name"></span><button class="fire" data-act="fire"></button><span class="sw-state"></span><div class="sw-bar"><i></i></div>';
        this.swRows.appendChild(row);
        ref = { row, name: row.querySelector('.sw-name') as HTMLElement, state: row.querySelector('.sw-state') as HTMLElement, bar: row.querySelector('.sw-bar > i') as HTMLElement, btn: row.querySelector('button') as HTMLButtonElement };
        ref.btn.dataset.src = String(r.id);
        this.swRefs.set(r.id, ref);
      }
      ref.name.textContent = r.name;
      if (ref.state.textContent !== r.state) ref.state.textContent = r.state;
      if (ref.btn.textContent !== r.button) ref.btn.textContent = r.button;
      ref.bar.style.width = `${r.pct}%`;
      ref.row.classList.toggle('ready', r.ready && !r.armed);
      ref.row.classList.toggle('armed', r.armed);
      ref.btn.classList.toggle('off', !r.ready && !r.armed);
      ref.btn.dataset.why = r.why;
      ref.btn.title = r.armed ? 'Cancel targeting (or right-click the map)' : r.ready ? 'Fire: then click the target' : r.why;
    }
    for (const [id, ref] of this.swRefs) {
      if (seen.has(id)) continue;
      ref.row.remove();
      this.swRefs.delete(id);
    }
  }

  private refs = new Map<string, ItemRef>();
  /** Pictures of the buttons' units and buildings from their 3D models, by kind (UI-17); none in the classic view. */
  private icons = new Map<string, string>();

  /** Give the buttons their pictures: those made so far and any made later (UI-17). */
  setIcons(icons: ReadonlyMap<string, string>): void {
    this.icons = new Map(icons);
    for (const r of this.refs.values()) this.showIcon(r);
  }

  private showIcon(r: ItemRef): void {
    const src = this.icons.get(r.kind);
    let img = r.el.querySelector<HTMLImageElement>('img.ic');
    if (!src) {
      img?.remove();
      r.el.classList.remove('has-ic');
      return;
    }
    if (!img) {
      img = document.createElement('img');
      img.className = 'ic';
      img.alt = '';
      img.width = img.height = 40;
      r.el.prepend(img);
    }
    if (img.src !== src) img.src = src;
    r.el.classList.add('has-ic');
  }

  /** Create the button once per list/kind, then update it in place so clicks are never lost to a re-render. */
  private item(list: HTMLElement, a: ItemData): void {
    const id = `${list.id}:${a.kind}`;
    let r = this.refs.get(id);
    if (!r) {
      const el = document.createElement('button');
      el.className = 'item';
      el.innerHTML = '<span class="n"></span><span class="c"></span><span class="q"></span><span class="p"></span>';
      list.appendChild(el);
      r = { el, n: el.querySelector('.n') as HTMLElement, c: el.querySelector('.c') as HTMLElement, q: el.querySelector('.q') as HTMLElement, p: el.querySelector('.p') as HTMLElement, kind: a.kind };
      this.showIcon(r);
      r.n.textContent = a.name;
      r.c.textContent = `◈ ${a.cost}`;
      el.dataset.kind = a.kind;
      this.refs.set(id, r);
    }
    r.el.dataset.act = a.act;
    r.el.dataset.src = String(a.src);
    r.el.dataset.idx = String(a.idx);
    r.el.title = a.title;
    r.el.dataset.why = a.why;
    r.el.classList.toggle('off', a.off);
    r.el.classList.toggle('ready', a.ready);
    const q = a.ready ? 'PLACE' : a.count > 0 ? `×${a.count}` : '';
    if (r.q.textContent !== q) r.q.textContent = q;
    r.p.style.width = `${a.pct}%`;
  }

  private renderBuild(snap: Snapshot, faction: Faction, credits: number, mine: BuildingSnap[]): void {
    const hq = mine.find((b) => buildingDef(b.kind).hq);
    for (const kind of structuresOf(faction)) {
        const d = buildingDef(kind);
        const miss = missing(snap, d.requires);
        const idx = hq ? hq.queue.findIndex((q) => q.kind === kind) : -1;
        const q = idx >= 0 && hq ? hq.queue[idx] : undefined;
        const full = !!hq && hq.queue.length >= QUEUE_MAX;
        const placeable = !!q && q.ready && idx === 0;
        const off = !placeable && (!hq || miss.length > 0 || credits < d.cost || full);
        const why = off ? (!hq ? `Requires ${buildingDef(hqOf(faction)).name}` : (queueRefusal(kind, mine.map((b) => b.kind), credits, !full) ?? 'Unavailable')) : '';
        const title = buildTitle(kind, miss.map((m) => buildingDef(m).name));
        this.item(this.buildEl, { act: 'build', kind, src: hq?.id ?? -1, idx, name: d.name, cost: d.cost, off, ready: placeable, pct: q ? q.pct : 0, count: hq ? hq.queue.filter((x) => x.kind === kind).length : 0, title, why });
    }
  }

  private renderTrain(snap: Snapshot, faction: Faction, credits: number, mine: BuildingSnap[]): void {
    for (const kind of trainKinds(faction)) {
      {
        const d = unitDef(kind);
        const producers = mine.filter((b) => b.kind === d.builtAt);
        const miss = missing(snap, [d.builtAt, ...d.requires]);
        const queued = producers.flatMap((b) => b.queue.map((q, i) => ({ b, q, i }))).filter((x) => x.q.kind === kind);
        const lead = queued.reduce<(typeof queued)[number] | undefined>((best, x) => (!best || x.q.pct > best.q.pct ? x : best), undefined);
        // A hero is one at a time (HERO-1): none while one is alive or in production.
        const heroTaken = !!d.hero && (queued.length > 0 || snap.units.some((u) => u.owner === snap.viewer && u.kind === kind));
        const why = queueRefusal(kind, mine.map((b) => b.kind), credits, trainSource(mine, kind) !== null, heroTaken) ?? '';
        const off = why !== '';
        const title = miss.length ? `Requires ${miss.map((m) => buildingDef(m).name).join(', ')}` : `${d.name}: ${d.hp} HP`;
        this.item(this.trainEl, { act: 'train', kind, src: -1, idx: -1, name: d.name, cost: d.cost, off, ready: false, pct: lead ? lead.q.pct : 0, count: queued.length, title, why });
      }
    }
  }

  private renderSelection(mine: BuildingSnap[], selectedBuilding: number | null, low: boolean, sellArmed: boolean): void {
    const b = selectedBuilding === null ? undefined : mine.find((x) => x.id === selectedBuilding);
    const selKey = b ? `${b.id}:${b.hp}:${b.repairing}:${b.charge}:${low}:${sellArmed}` : '';
    if (selKey === this.selKey) return; // keep the buttons stable unless something visible changed
    this.selKey = selKey;
    if (!b) {
      this.selEl.style.display = 'none';
      return;
    }
    const d = buildingDef(b.kind);
    this.selEl.style.display = 'block';
    const sellable = !d.hq;
    const fs = fireState(b.charge, low);
    const fire = d.superweapon ? `<button class="act${fs.ready ? '' : ' off'}" data-act="fire" data-src="${b.id}" data-why="${fs.label}" ${fs.ready ? '' : 'style="opacity:.4"'}>${fs.label}</button>` : '';
    const sell = sellable ? `<button class="act" data-act="sell" data-src="${b.id}" ${sellArmed ? 'style="border-color:var(--bad);color:var(--bad)"' : ''}>${sellArmed ? 'Confirm sell?' : 'Sell'}</button>` : '';
    const rally = rallyHint(b.kind) ? '<div style="margin-top:6px;color:var(--ink-dim)">Right-click ground to set rally</div>' : '';
    this.selEl.innerHTML = `<div class="sel-name">${d.name}</div><div style="color:var(--ink-dim);margin-bottom:6px">HP ${b.hp}/${d.hp}${d.superweapon ? ` · charge ${b.charge}%` : ''}</div>${fire}${sell}<button class="act" data-act="repair" data-src="${b.id}" data-on="${b.repairing ? 0 : 1}">${b.repairing ? 'Stop repair' : 'Repair'}</button>${rally}`;
  }
}
