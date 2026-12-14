import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FACTIONS, UNIT_DEFS } from '../../src/data/defs';
import { hostRoom, joinRoom } from '../../src/net/lobby';
import { NET_VERSION, parseMessage, type NetMsg } from '../../src/net/protocol';
import type { Transport } from '../../src/net/transport';
import { rankBadge } from '../../src/render/rank';
import { defaultEnemy, factionOf, factionsOfParams } from '../../src/ui/factionPick';
import { MENU_FACTIONS } from '../../src/ui/menu';
import { CONTRAST_PAIRS, contrast, SKINS, themeCss, tokenOf } from '../../src/ui/theme';
import { FACTION_INFO } from '../../src/ui/unitSheet';
import { unitCards } from '../../src/ui/unitInfo';

/** Two transports wired to each other, enough for the lobby handshake. */
function pair(): [Transport & { sent: NetMsg[] }, Transport & { sent: NetMsg[] }] {
  const make = (id: string): Transport & { sent: NetMsg[]; kept: [NetMsg, string][]; peer?: { handler: ((m: NetMsg, f: string) => void) | null; kept: [NetMsg, string][] } } => {
    const t = { userId: id, sent: [] as NetMsg[], kept: [] as [NetMsg, string][], handler: null as ((m: NetMsg, f: string) => void) | null, onClose: null, close() {}, send() {}, setHandler() {} } as never as ReturnType<typeof make> & { handler: ((m: NetMsg, f: string) => void) | null };
    return t;
  };
  const a = make('uhost') as ReturnType<typeof make> & { handler: ((m: NetMsg, f: string) => void) | null };
  const b = make('uguest') as ReturnType<typeof make> & { handler: ((m: NetMsg, f: string) => void) | null };
  const wire = (me: typeof a, other: typeof a): void => {
    me.send = (msg: NetMsg): void => {
      me.sent.push(msg);
      const data = parseMessage(JSON.parse(JSON.stringify(msg)));
      if (!data) return;
      if (other.handler) other.handler(data, me.userId);
      else other.kept.push([data, me.userId]);
    };
    me.setHandler = (h): void => {
      me.handler = h;
      while (h && me.kept.length) {
        const [m, f] = me.kept.shift()!;
        h(m, f);
      }
    };
  };
  wire(a, b);
  wire(b, a);
  return [a, b];
}

const timers = { every: () => 1, after: () => 2, clearEvery: () => undefined, clearAfter: () => undefined };

describe('Shardborn menus and online (SHB-17, SHB-18)', () => {
  it('SHB-17: the main menu lists three faction cards, Aegis Union, Vrax Hive and Shardborn, each with a hero line', () => {
    expect(MENU_FACTIONS.map((f) => f.id)).toEqual(['human', 'alien', 'crystal']);
    expect(MENU_FACTIONS.map((f) => FACTION_INFO[f.id].name)).toEqual(['Aegis Union', 'Vrax Hive', 'Shardborn']);
    expect(MENU_FACTIONS.every((f) => f.hero.length > 10)).toBe(true);
    expect(MENU_FACTIONS.map((f) => f.id)).toEqual([...FACTIONS]);
    expect(FACTION_INFO.crystal.color).toBe('#5ff2e0');
  });

  it('SHB-17: the URL carries both factions; the enemy defaults to a faction other than the player\'s', () => {
    const of = (q: string): string[] => factionsOfParams(new URLSearchParams(q));
    expect(of('faction=crystal&enemy=human')).toEqual(['crystal', 'human']);
    expect(of('faction=human&enemy=crystal')).toEqual(['human', 'crystal']);
    expect(of('faction=alien&enemy=crystal')).toEqual(['alien', 'crystal']);
    expect(of('')).toEqual(['human', 'alien']);
    expect(of('faction=human')).toEqual(['human', 'alien']);
    expect(of('faction=alien')).toEqual(['alien', 'human']);
    expect(of('faction=crystal')).toEqual(['crystal', 'human']);
    // Junk falls back to the defaults.
    expect(of('faction=zerg&enemy=nope')).toEqual(['human', 'alien']);
    expect(factionOf('crystal', 'human')).toBe('crystal');
    for (const f of FACTIONS) expect(defaultEnemy(f)).not.toBe(f);
  });

  it('SHB-17: the Shardborn skin is teal and violet on dark glass with faceted corners, readable like the other skins', () => {
    const s = SKINS.crystal;
    expect(s['--accent']).toBe('#5ff2e0');
    expect(s['--accent-2']).toBe('#b98cff');
    // Faceted and uneven on the big frames: every corner cut, the upper left the longest cut, the upper right a short one.
    expect(s['--clip']).toContain('14px 0');
    expect(s['--clip']).toContain('calc(100% - 6px) 0');
    expect(s['--clip']!.split(',')).toHaveLength(8);
    expect(s['--panel-big']).toContain('--facet');
    expect(s['--facet']).toContain('rgba(95,242,224');
    expect(s['--facet']).toContain('rgba(185,140,255');
    expect(themeCss()).toContain('.skin[data-faction="crystal"] .hdr::before');
    expect(s['--clip']).not.toBe(SKINS.human['--clip']);
    expect(themeCss()).toContain('.skin[data-faction="crystal"]');
    for (const { fg, bg, large } of CONTRAST_PAIRS) expect(contrast(tokenOf('crystal', fg), tokenOf('crystal', bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(large ? 3 : 4.5);
  });

  it('SHB-17: small and dense Shardborn elements (build buttons, help sheet, tooltips) get no big cut and no facet layer', () => {
    const s = SKINS.crystal;
    // The plain tokens carry no facet lines; the small chamfer is even and at most 4 px.
    for (const k of ['--panel', '--glass']) expect(s[k], k).not.toContain('--facet');
    expect([...s['--clip-s']!.matchAll(/(\d+)px/g)].every((m) => Number(m[1]) <= 4)).toBe(true);
    expect(s['--clip-doc']).toBe('var(--clip-s)');
    const src = (f: string): string => readFileSync(`src/ui/${f}`, 'utf8');
    const rule = (text: string, sel: string): string => text.split(/\r?\n/).find((l) => l.startsWith(sel)) ?? '';
    const big = /var\(--clip\)|--panel-big/;
    const item = rule(src('sidebar.ts'), '#sidebar button.item {');
    expect(item).toContain('var(--clip-s)');
    expect(item).not.toMatch(big);
    const help = rule(src('hud.ts'), '#hud #help .sheet');
    expect(help).toContain('var(--clip-doc)');
    expect(help).not.toMatch(big);
    const tip = src('loading.ts').split(/\r?\n/).find((x) => x.includes('class="tip frame"')) ?? '';
    for (const l of [rule(src('hud.ts'), '#hud .toast'), rule(src('hud.ts'), '#hud .panel'), tip]) {
      expect(l).toContain('var(--clip-s)');
      expect(l).not.toMatch(big);
    }
    // The big frames keep the facet layer.
    expect(rule(src('sidebar.ts'), '#sidebar .box')).toContain('--panel-big');
  });

  it('SHB-17: Shardborn rank badges are teal, in shapes of their own (crystal diamonds and a cut crystal, VET-3)', () => {
    expect(rankBadge(1, 'crystal')).toMatchObject({ kind: 'diamonds', count: 1, color: 0x5ff2e0 });
    expect(rankBadge(3, 'crystal')).toMatchObject({ kind: 'gem' });
    expect(rankBadge(0, 'crystal')).toBeNull();
  });

  it('SHB-17: unit cards of each faction are written against one opposing faction, which defaults and can be switched', () => {
    const names = (f: 'human' | 'alien' | 'crystal'): string[] => Object.values(UNIT_DEFS).filter((d) => d.faction === f).map((d) => d.name);
    const mentioned = (f: 'human' | 'alien' | 'crystal', vs?: 'human' | 'alien' | 'crystal'): Set<string> => new Set(unitCards(f, vs).flatMap((c) => [...c.weak, ...c.strong.flatMap((s) => s.units)]));
    const only = (set: Set<string>, f: 'human' | 'alien' | 'crystal'): boolean => [...set].every((n) => names(f).includes(n));
    expect(only(mentioned('human'), 'alien')).toBe(true);
    expect(only(mentioned('alien'), 'human')).toBe(true);
    expect(only(mentioned('crystal'), 'human')).toBe(true);
    expect(only(mentioned('human', 'crystal'), 'crystal')).toBe(true);
    expect(mentioned('human', 'crystal').size).toBeGreaterThan(0);
    expect(unitCards('crystal').length).toBe(names('crystal').length);
    expect(unitCards('human', 'alien')).toEqual(unitCards('human'));
  });

  it('SHB-18: protocol validation accepts the Shardborn in a match setup and rejects junk factions', () => {
    const setup = { seed: 7, map: 'crossroads', factions: ['crystal', 'alien'] };
    expect(parseMessage({ t: 'welcome', v: NET_VERSION, to: 'u1', setup })).toEqual({ t: 'welcome', v: NET_VERSION, to: 'u1', setup });
    expect(parseMessage({ t: 'welcome', v: NET_VERSION, to: 'u1', setup: { ...setup, factions: ['human', 'crystal'] } })).not.toBeNull();
    for (const factions of [['crystal', 'zerg'], ['x', 'human'], ['crystal'], ['crystal', 'human', 'alien'], [1, 2]]) expect(parseMessage({ t: 'welcome', v: NET_VERSION, to: 'u1', setup: { ...setup, factions } })).toBeNull();
    expect(parseMessage({ t: 'hello', v: NET_VERSION, faction: 'crystal' })).toEqual({ t: 'hello', v: NET_VERSION, faction: 'crystal' });
    expect(parseMessage({ t: 'hello', v: NET_VERSION })).toEqual({ t: 'hello', v: NET_VERSION });
    expect(parseMessage({ t: 'hello', v: NET_VERSION, faction: 'zerg' })).toBeNull();
  });

  it('SHB-18: the network version went up past 15 (16 with heavy infantry, 17 with the Hornet, HRN-7; 18 with its unguided rockets, HRN-8)', () => {
    expect(NET_VERSION).toBeGreaterThanOrEqual(18); // 19 since round 10 (CMB-20, SHB-46, SHB-47)
  });

  it('SHB-18: the guest\'s own faction pick reaches the host\'s MatchSetup, and the host keeps its own', async () => {
    const [h, g] = pair();
    const host = hostRoom(h, 'ABC234', { seed: 1, map: 'riverbed', factions: ['human', 'alien'] });
    const guest = joinRoom(g, 'ABC234', timers, 'crystal');
    const [hm, gm] = await Promise.all([host.match, guest.match]);
    expect(hm.setup.factions).toEqual(['human', 'crystal']);
    expect(gm.setup.factions).toEqual(['human', 'crystal']);
    expect(g.sent[0]).toEqual({ t: 'hello', v: NET_VERSION, faction: 'crystal' });
  });

  it('SHB-18: a guest that picks nothing plays the host\'s default for its seat', async () => {
    const [h, g] = pair();
    const host = hostRoom(h, 'ABC234', { seed: 1, map: 'riverbed', factions: ['crystal', 'human'] });
    const guest = joinRoom(g, 'ABC234', timers);
    const [hm] = await Promise.all([host.match, guest.match]);
    expect(hm.setup.factions).toEqual(['crystal', 'human']);
  });
});
