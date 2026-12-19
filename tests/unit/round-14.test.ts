import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, UNIT_DEFS, unitDef } from '../../src/data/defs';
import { NET_VERSION } from '../../src/net/protocol';
import { createGame, FP, submit, tick, type Game, type SimEvent, type UnitSpawn } from '../../src/sim';
import { firesOver } from '../../src/sim/combat';
import { factsHtml } from '../../src/ui/unitSheet';
import { FIRES_MOVING_TEXT, FIRES_OVER_TEXT, unitCards } from '../../src/ui/unitInfo';
import { open } from './battle';

/** Owner's round 14 (spec 043, issue #245). */
const game = (units: UnitSpawn[], buildings: { owner: number; kind: string; tx: number; ty: number }[] = []): Game =>
  createGame({
    seed: 3,
    map: open(40, 30),
    units,
    // Far HQs so neither side has lost.
    buildings: [...buildings, { owner: 0, kind: 'hum_hq', tx: 1, ty: 26 }, { owner: 1, kind: 'ali_hq', tx: 36, ty: 26 }],
    players: [
      { faction: 'human', credits: 0 },
      { faction: 'alien', credits: 0 },
    ],
  });
const run = (g: Game, n: number, on: (e: SimEvent) => void): void => {
  for (let i = 0; i < n; i++) {
    tick(g);
    for (const e of g.state.events) on(e);
  }
};

describe("Owner's round 14: buildings (BLD-1)", () => {
  it('BLD-1: every building of all three factions has half again the hit points it had', () => {
    const was: Record<string, number> = {
      hum_hq: 1500, hum_reactor: 600, hum_refinery: 900, hum_barracks: 700, hum_factory: 1100, hum_turret: 900, hum_lab: 700, hum_lance: 1000,
      ali_hq: 1400, ali_generator: 500, ali_extractor: 800, ali_nest: 600, ali_pit: 1000, ali_spire: 700, ali_evolver: 650, ali_rift: 900,
      shb_core: 1450, shb_well: 550, shb_root: 850, shb_garden: 650, shb_forge: 1050, shb_refractor: 800, shb_vault: 680, shb_cascade: 950,
    };
    expect(Object.keys(BUILDING_DEFS).sort()).toEqual(Object.keys(was).sort());
    for (const [kind, hp] of Object.entries(was)) expect(BUILDING_DEFS[kind]!.hp, kind).toBe((hp * 3) / 2);
    expect(BUILDING_DEFS['hum_hq']!.hp).toBe(2250);
  });

  it('BLD-1: a building is placed at its new full hit points', () => {
    const g = game([]);
    const hq = g.state.buildings.find((b) => b.kind === 'hum_hq')!;
    expect(hq.hp).toBe(2250);
  });
});

describe("Owner's round 14: the Armoured Buggy fires on the move (BUG-3)", () => {
  it('BUG-3: the Armoured Buggy fires on the move; the unit sheet says so', () => {
    expect(unitDef('hum_buggy').firesMoving).toBe(true);
    const card = unitCards('human').find((c) => c.kind === 'hum_buggy')!;
    expect(card.firesMoving).toBe(true);
    expect(factsHtml(card)).toContain(FIRES_MOVING_TEXT);
  });

  it('BUG-3: on a move order past an enemy it keeps driving and shoots at it on the way; a Rifleman squad does not', () => {
    const drive = (kind: string): { shots: number; x: number } => {
      const g = game([
        { owner: 0, kind, tx: 4, ty: 10 },
        { owner: 1, kind: 'ali_gorger', tx: 14, ty: 13 },
      ]);
      const u = g.state.units.find((v) => v.kind === kind)!;
      submit(g, { type: 'move', player: 0, units: [u.id], x: 30 * FP + FP / 2, y: 10 * FP + FP / 2 });
      let shots = 0;
      run(g, 200, (e) => {
        if (e.t === 'shot' && e.owner === 0) shots++;
      });
      return { shots, x: u.x };
    };
    const buggy = drive('hum_buggy');
    expect(buggy.shots).toBeGreaterThan(0);
    // It went on to the far side of the gorger without stopping to fight.
    expect(buggy.x).toBeGreaterThan(25 * FP);
    expect(drive('hum_rifleman').shots).toBe(0);
  });
});

describe("Owner's round 14: walkers fire over buildings (WLK-18)", () => {
  const WALKERS = Object.keys(UNIT_DEFS).filter((k) => unitDef(k).walker);

  it('WLK-18: the walkers, and only they and the aircraft, fire over buildings; the heroes do not', () => {
    expect(WALKERS.sort()).toEqual(['ali_thresher', 'hum_sentinel', 'shb_monolith']);
    for (const k of Object.keys(UNIT_DEFS)) expect(firesOver(unitDef(k)), k).toBe(!!unitDef(k).walker || !!unitDef(k).air);
    for (const k of ['hum_paladin', 'ali_strider', 'shb_heartstone']) expect(firesOver(unitDef(k)), k).toBe(false);
  });

  it('WLK-18: a building between a walker and its target does not block its rail; a tank behind it still holds fire (CMB-14)', () => {
    const shotsAt = (kind: string): number => {
      const g = game([
        { owner: 0, kind, tx: 5, ty: 10 },
        { owner: 1, kind: 'ali_gorger', tx: 11, ty: 10 },
      ], [{ owner: 0, kind: 'hum_reactor', tx: 7, ty: 9 }]);
      let n = 0;
      run(g, 80, (e) => {
        if (e.t === 'shot' && e.owner === 0) n++;
      });
      return n;
    };
    for (const k of WALKERS) expect(shotsAt(k), k).toBeGreaterThan(0);
    expect(shotsAt('hum_tank')).toBe(0);
  });

  it('WLK-18: the unit sheet tags every walker "Fires over buildings", and no other unit', () => {
    for (const f of ['human', 'alien', 'crystal'] as const)
      for (const c of unitCards(f)) {
        expect(c.firesOver, c.kind).toBe(!!unitDef(c.kind).walker);
        expect(factsHtml(c).includes(FIRES_OVER_TEXT), c.kind).toBe(!!unitDef(c.kind).walker);
      }
  });
});

describe("Owner's round 14: heroes and the Monolith (HERO-13, SHB-59)", () => {
  it('HERO-13: every hero has 9000 hit points and costs 4000', () => {
    const heroes = Object.keys(UNIT_DEFS).filter((k) => unitDef(k).hero);
    expect(heroes.sort()).toEqual(['ali_strider', 'hum_paladin', 'shb_heartstone']);
    for (const k of heroes) expect(unitDef(k), k).toMatchObject({ hp: 9000, cost: 4000, buildTime: 900 });
  });

  it('SHB-59: the Monolith costs 1500; its hit points are unchanged', () => {
    expect(unitDef('shb_monolith')).toMatchObject({ cost: 1500, hp: 1250 });
  });

  it('BLD-1, BUG-3, WLK-18, HERO-13, SHB-59: the network version is at least 23, since the simulation changed', () => {
    expect(NET_VERSION).toBeGreaterThanOrEqual(23);
  });
});
