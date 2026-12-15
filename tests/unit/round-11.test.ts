import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, DAMAGE_PCT, isInfantry, UNIT_DEFS, unitDef, WALKER_VS_INFANTRY } from '../../src/data/defs';
import { NET_VERSION } from '../../src/net/protocol';
import { createGame, damageAgainst, FP, submit, tick, type Game, type MapDef, type UnitSpawn } from '../../src/sim';
import type { Unit } from '../../src/sim/state';

const W = 40;
const open = (): MapDef => ({ width: W, height: 30, heights: new Array<number>(W * 30).fill(0) });
const game = (units: UnitSpawn[], buildings?: { owner: number; kind: string; tx: number; ty: number }[]): Game =>
  createGame({ seed: 5, map: open(), units, ...(buildings ? { buildings } : {}) });
const alive = (g: Game, kind: string, owner: number): Unit[] => g.state.units.filter((u) => u.kind === kind && u.owner === owner && u.hp > 0);

/** Raw damage per second of a unit's main weapon: a salvo's shots each deal the weapon's damage, once a cooldown. */
const dps = (kind: string): number => {
  const w = unitDef(kind).weapon!;
  return (w.damage * (w.salvo?.count ?? 1) * 20) / w.cooldown;
};

/** `n` Hornets (player 0) against `n` Choirs (player 1), 4 tiles apart in the open, fought to the end. */
const brawl = (n: number): { hornets: Unit[]; choirs: Unit[] } => {
  const units: UnitSpawn[] = [];
  for (let i = 0; i < n; i++) {
    units.push({ owner: 0, kind: 'hum_hornet', tx: 10, ty: 10 + i * 2 });
    units.push({ owner: 1, kind: 'shb_choir', tx: 14, ty: 10 + i * 2 });
  }
  const g = game(units);
  for (let i = 0; i < 4000; i++) {
    tick(g);
    if (!alive(g, 'hum_hornet', 0).length || !alive(g, 'shb_choir', 1).length) break;
  }
  return { hornets: alive(g, 'hum_hornet', 0), choirs: alive(g, 'shb_choir', 1) };
};

describe('The Choir in round 11 (SHB-53, SHB-54)', () => {
  it('SHB-53, SHB-58, HRN-12: the Choir costs 1100; since round 12 its four 22-damage pulses every 80 ticks deal 22 a second, the Hornet\'s six 16-damage rockets every 100 ticks 19.2 (both 16 in round 11)', () => {
    expect(unitDef('shb_choir').cost).toBe(1100);
    expect(unitDef('shb_choir').weapon).toMatchObject({ damage: 22, cooldown: 80, salvo: { count: 4, gap: 3 } });
    expect(dps('shb_choir')).toBe(22);
    expect(dps('hum_hornet')).toBeCloseTo(19.2, 6);
    expect(NET_VERSION).toBeGreaterThanOrEqual(20);
  });

  it('SHB-54: the Hornet counters the Choir: its rockets do 120% to air armour and reach a high flyer; the laser does 40% to the Hornet', () => {
    expect(unitDef('hum_hornet').armor).toBe('light');
    expect(DAMAGE_PCT.rocket.air).toBe(120);
    expect(DAMAGE_PCT.laser.light).toBe(40);
    expect(unitDef('shb_choir').hitOnlyBy?.types).toContain('rocket');
  });

  // Restated for round 12: with the Choir's 500 hit points (SHB-57) the Hornet wins with 152 of its 320 left, not more
  // than half; more than two fifths, then (SHB-58, HRN-12) exactly two fifths: more than a third.
  it('SHB-54, SHB-57: one Hornet beats one Choir with more than a third of its hit points left (more than half before SHB-57, two fifths before SHB-58)', () => {
    const { hornets, choirs } = brawl(1);
    expect(choirs).toHaveLength(0);
    expect(hornets).toHaveLength(1);
    expect(hornets[0]!.hp).toBeGreaterThan(unitDef('hum_hornet').hp / 3);
  });

  it('SHB-54: three Hornets beat three Choirs losing at most one', () => {
    const { hornets, choirs } = brawl(3);
    expect(choirs).toHaveLength(0);
    expect(hornets.length).toBeGreaterThanOrEqual(2);
  });
});

describe('Defences hit air (CMB-22)', () => {
  const DEFENCES = ['hum_turret', 'ali_spire', 'shb_refractor'];

  it('CMB-22: every base defence aims at aircraft and reaches high flyers; the claw does full damage to air', () => {
    const armed = Object.entries(BUILDING_DEFS).filter(([, d]) => d.weapon).map(([k]) => k);
    expect(new Set(armed)).toEqual(new Set(DEFENCES));
    for (const k of DEFENCES) expect(BUILDING_DEFS[k]!.weapon, k).toMatchObject({ antiAir: true, antiGround: true, highReach: true });
    expect(DAMAGE_PCT.claw.air).toBe(100);
    // Claw-armed units still cannot aim at aircraft.
    for (const d of Object.values(UNIT_DEFS)) if (d.weapon?.type === 'claw') expect(d.weapon.antiAir, d.name).toBe(false);
  });

  it('CMB-22: each defence, powered, shoots down an enemy Choir and Flicker hovering in its reach', () => {
    for (const def of DEFENCES)
      for (const target of ['shb_choir', 'shb_flicker']) {
        const g = game(
          [{ owner: 1, kind: target, tx: 9, ty: 10 }],
          [
            { owner: 0, kind: def, tx: 5, ty: 10 },
            { owner: 0, kind: 'shb_well', tx: 1, ty: 1 },
            { owner: 0, kind: 'hum_reactor', tx: 1, ty: 4 },
            { owner: 0, kind: 'ali_generator', tx: 1, ty: 7 },
          ],
        );
        const foe = alive(g, target, 1)[0]!;
        const hp = foe.hp;
        for (let i = 0; i < 200; i++) {
          foe.cooldown = 99; // it does not shoot back
          tick(g);
        }
        expect(foe.hp, `${def} on ${target}`).toBeLessThan(hp);
      }
  });
});

describe('Walkers against infantry (WLK-16, WLK-17)', () => {
  const WALKERS = Object.entries(UNIT_DEFS).filter(([, d]) => d.walker).map(([k]) => k);

  it('WLK-17: the walkers\' rails do half their damage to infantry squads; vehicles, walkers and the heavy infantry\'s own rails are unchanged', () => {
    expect(new Set(WALKERS)).toEqual(new Set(['hum_sentinel', 'ali_thresher', 'shb_monolith']));
    expect(WALKER_VS_INFANTRY).toBe(50);
    for (const k of WALKERS) {
      const w = unitDef(k).weapon!;
      expect(w, k).toMatchObject({ type: 'rail', vsInfantry: 50 });
      expect(damageAgainst(w, 'light', true), k).toBe(Math.floor((w.damage * DAMAGE_PCT.rail.light) / 200));
      expect(damageAgainst(w, 'heavy', true), k).toBe(Math.floor((w.damage * DAMAGE_PCT.rail.heavy) / 200));
      expect(damageAgainst(w, 'heavy'), k).toBe(Math.floor((w.damage * DAMAGE_PCT.rail.heavy) / 100));
    }
    for (const [k, d] of Object.entries(UNIT_DEFS)) if (!d.walker) expect(d.weapon?.vsInfantry, k).toBeUndefined();
  });

  it('WLK-17: a Sentinel\'s shot takes half as much from a Rifleman squad and a Bastion as before, and as much from a Bulwark Tank', () => {
    const hit = (victim: string): number => {
      const g = game([
        { owner: 0, kind: 'hum_sentinel', tx: 10, ty: 10 },
        { owner: 1, kind: victim, tx: 15, ty: 10 },
      ]);
      const s = alive(g, 'hum_sentinel', 0)[0]!;
      const v = alive(g, victim, 1)[0]!;
      v.hp = 1_000_000;
      submit(g, { type: 'attack', player: 0, units: [s.id], target: v.id });
      for (let i = 0; i < 80 && v.hp === 1_000_000; i++) {
        v.cooldown = 99;
        tick(g);
      }
      return 1_000_000 - v.hp;
    };
    const w = unitDef('hum_sentinel').weapon!;
    expect(isInfantry('hum_rifleman') && isInfantry('ali_carapace')).toBe(true);
    expect(hit('ali_skitter')).toBe(Math.floor((w.damage * DAMAGE_PCT.rail.light) / 200));
    expect(hit('ali_carapace')).toBe(Math.floor((w.damage * DAMAGE_PCT.rail.heavy) / 200));
    expect(hit('ali_brute')).toBe(Math.floor((w.damage * DAMAGE_PCT.rail.heavy) / 100));
  });

  it('WLK-16: a walker driving through heavy infantry crushes it', () => {
    const g = game([
      { owner: 1, kind: 'hum_sentinel', tx: 5, ty: 10 },
      { owner: 0, kind: 'ali_carapace', tx: 9, ty: 10 },
    ]);
    const s = alive(g, 'hum_sentinel', 1)[0]!;
    s.auto = false;
    submit(g, { type: 'move', player: 1, units: [s.id], x: 14 * FP + FP / 2, y: 10 * FP + FP / 2 });
    let crushed = false;
    for (let i = 0; i < 200 && !crushed; i++) {
      tick(g);
      crushed = g.state.events.some((e) => e.t === 'die' && e.crushed === true && e.kind === 'ali_carapace');
    }
    expect(crushed).toBe(true);
  });
});
