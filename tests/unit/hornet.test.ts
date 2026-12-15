import { describe, expect, it } from 'vitest';
import { buildingDef, canCrush, DAMAGE_PCT, isInfantry, UNGUIDED_HIT_RADIUS, UNIT_DEFS, unitDef, type UnitDef } from '../../src/data/defs';
import { NET_VERSION, sanitizeCommand } from '../../src/net/protocol';
import { createGame, damageAgainst, FP, submit, tick, type Game, type MapDef, type SimEvent, type UnitSpawn } from '../../src/sim';
import type { Unit } from '../../src/sim/state';

const W = 40;
const open = (): MapDef => ({ width: W, height: 30, heights: new Array<number>(W * 30).fill(0) });
const game = (units: UnitSpawn[]): Game => createGame({ seed: 5, map: open(), units });
const one = (g: Game, kind: string, owner = 0): Unit => g.state.units.find((u) => u.kind === kind && u.owner === owner)!;
const centre = (t: number): number => t * FP + FP / 2;
/** A target that stands still, never fights back and does not die. */
const bag = (u: Unit): Unit => {
  u.hp = 1_000_000;
  u.auto = false;
  return u;
};
const hornet = unitDef('hum_hornet');
const rockets = hornet.weapon!;

describe('HRN-1: the Hornet', () => {
  it('HRN-1: an Aegis Motor Pool vehicle needing nothing else, in the Field Mender\'s place in the unit list, with its stats (cost 1100 since HRN-9, 600 ticks to build since HRN-11)', () => {
    expect(hornet).toMatchObject({ faction: 'human', name: 'Hornet', armor: 'light', hp: 320, speed: 58, vision: 8, cost: 1100, buildTime: 600, builtAt: 'hum_factory', requires: [], role: 'tank' });
    expect(buildingDef('hum_factory').name).toBe('Motor Pool');
    expect(hornet.squad ?? 1).toBe(1);
    expect(hornet.air).toBeFalsy();
    expect(hornet.hero).toBeFalsy();
    const kinds = Object.keys(UNIT_DEFS);
    const at = kinds.indexOf('hum_hornet');
    expect(kinds[at - 1]).toBe('hum_artillery');
    expect(kinds[at + 1]).toBe('hum_bastion');
    expect(kinds).not.toContain('hum_mender');
  });

  it('HRN-1: its weapon is a barrage of six rockets, 16 damage each, range 7 since HRN-10 (was 6), ground and air, 2 ticks apart, each landing 6 ticks after launch, then 100 ticks to reload since HRN-12 (120 since HRN-9, 80 before)', () => {
    expect(rockets).toMatchObject({ damage: 16, range: 7, cooldown: 100, type: 'rocket', antiAir: true, antiGround: true, flight: 6, salvo: { count: 6, gap: 2 } });
    const g = game([
      { owner: 0, kind: 'hum_hornet', tx: 10, ty: 10 },
      { owner: 1, kind: 'hum_hauler', tx: 14, ty: 10 },
    ]);
    const h = one(g, 'hum_hornet');
    const target = bag(one(g, 'hum_hauler', 1));
    submit(g, { type: 'attack', player: 0, units: [h.id], target: target.id });
    const launches: { tick: number; delay: number; flight: number }[] = [];
    const hits: { tick: number; dealt: number }[] = [];
    for (let i = 0; i < 180; i++) {
      const t = g.state.tick;
      const before = target.hp;
      tick(g);
      for (const e of g.state.events) if (e.t === 'shot' && e.src === h.id) launches.push({ tick: t + (e.delay ?? 0), delay: e.delay ?? 0, flight: e.flight });
      if (target.hp < before) hits.push({ tick: t, dealt: before - target.hp });
    }
    // Two barrages in 180 ticks, 100 ticks apart (HRN-12).
    expect(launches).toHaveLength(12);
    const first = launches[0]!.tick;
    expect(launches.slice(0, 6).map((l) => l.tick - first)).toEqual([0, 2, 4, 6, 8, 10]);
    expect(launches[6]!.tick - first).toBe(100);
    expect(launches.every((l) => l.flight === 6)).toBe(true);
    // Each rocket lands, and hurts, on its own tick 6 ticks after its launch.
    const per = damageAgainst(rockets, unitDef('hum_hauler').armor);
    expect(hits.slice(0, 6)).toEqual(launches.slice(0, 6).map((l) => ({ tick: l.tick + 6, dealt: per })));
  });

  it('HRN-1: it never crushes anything, even driving through an enemy squad', () => {
    expect(hornet.crusher).toBeFalsy();
    for (const k of Object.keys(UNIT_DEFS)) expect(canCrush('hum_hornet', k), k).toBe(false);
    const g = game([
      { owner: 0, kind: 'hum_hornet', tx: 6, ty: 10 },
      { owner: 1, kind: 'hum_rifleman', tx: 12, ty: 10 },
    ]);
    bag(one(g, 'hum_rifleman', 1));
    submit(g, { type: 'move', player: 0, units: [one(g, 'hum_hornet').id], x: centre(20), y: centre(10) });
    const ev: SimEvent[] = [];
    for (let i = 0; i < 200; i++) {
      tick(g);
      ev.push(...g.state.events);
    }
    expect(ev.some((e) => e.t === 'die' && e.crushed)).toBe(false);
    expect(one(g, 'hum_rifleman', 1)).toBeDefined();
  });
});

describe('HRN-2: a hit-and-run unit', () => {
  it('HRN-2: faster than every other non-hero tank of every faction but the Shardborn Choir, the other fast attacker (SHB-46), slower than every scout', () => {
    const defs = Object.entries(UNIT_DEFS) as [string, UnitDef][];
    const tanks = defs.filter(([k, d]) => d.role === 'tank' && !d.hero && k !== 'hum_hornet' && k !== 'shb_choir');
    const scouts = defs.filter(([, d]) => d.role === 'scout');
    expect(new Set(tanks.map(([, d]) => d.faction))).toEqual(new Set(['human', 'alien', 'crystal']));
    expect(scouts.length).toBeGreaterThanOrEqual(3);
    for (const [k, d] of tanks) expect(hornet.speed, k).toBeGreaterThan(d.speed);
    for (const [k, d] of scouts) expect(hornet.speed, k).toBeLessThan(d.speed);
  });

  it('HRN-2: on a move order it fires at an enemy in range without stopping', () => {
    const drive = (withEnemy: boolean): { arrived: number; dealt: number } => {
      const g = game([{ owner: 0, kind: 'hum_hornet', tx: 4, ty: 10 }, ...(withEnemy ? [{ owner: 1, kind: 'hum_hauler', tx: 16, ty: 13 }] : [])]);
      const h = one(g, 'hum_hornet');
      const foe = withEnemy ? bag(one(g, 'hum_hauler', 1)) : undefined;
      const start = foe?.hp ?? 0;
      submit(g, { type: 'move', player: 0, units: [h.id], x: centre(30), y: centre(10) });
      let arrived = -1;
      for (let i = 0; i < 600 && arrived < 0; i++) {
        tick(g);
        if (Math.floor(h.x / FP) === 30 && Math.floor(h.y / FP) === 10 && h.path.length === 0) arrived = g.state.tick;
      }
      return { arrived, dealt: foe ? start - foe.hp : 0 };
    };
    const alone = drive(false);
    const past = drive(true);
    expect(alone.arrived).toBeGreaterThan(0);
    expect(past.dealt).toBeGreaterThan(0);
    // It never slowed down for the fight: it arrives on the very same tick as with no enemy about.
    expect(past.arrived).toBe(alone.arrived);
  });

  it('HRN-2: a barrage does more than twice a Bulwark shell to heavy armour, but less over its reload than a Bulwark firing all that time; rockets do less to light than to heavy', () => {
    const shell = unitDef('hum_tank').weapon!;
    const barrage = (armor: 'light' | 'heavy'): number => rockets.salvo!.count * damageAgainst(rockets, armor);
    expect(barrage('heavy')).toBeGreaterThan(2 * damageAgainst(shell, 'heavy'));
    // Over the Hornet's 120-tick reload (HRN-9) the Bulwark deals 120 / 25 shells' worth.
    expect(barrage('heavy') * shell.cooldown).toBeLessThan(damageAgainst(shell, 'heavy') * rockets.cooldown);
    expect(DAMAGE_PCT.rocket.light).toBeLessThan(DAMAGE_PCT.rocket.heavy);
    expect(damageAgainst(rockets, 'light')).toBeLessThan(damageAgainst(rockets, 'heavy'));
  });
});

describe('HRN-9: the Hornet\'s price and reload (round 10)', () => {
  it('HRN-9, HRN-12: the Hornet costs 1100 (was 750) and reloads for 100 ticks, 5 s (6 s from HRN-9, 4 s before), between barrages; the barrage itself is unchanged', () => {
    expect(hornet.cost).toBe(1100);
    expect(rockets.cooldown).toBe(100);
    expect(rockets.cooldown / 20).toBe(5);
    expect(rockets).toMatchObject({ damage: 16, range: 7, flight: 6, salvo: { count: 6, gap: 2 }, unguidedVs: 'infantry' });
    // HRN-2's comparison with the Bulwark still holds over the longer reload.
    const shell = unitDef('hum_tank').weapon!;
    expect(rockets.salvo!.count * damageAgainst(rockets, 'heavy') * shell.cooldown).toBeLessThan(damageAgainst(shell, 'heavy') * rockets.cooldown);
  });
});

describe('HRN-7: the Field Mender is gone from the simulation', () => {
  it('HRN-7: no unit carries a squad or repairs a single vehicle; the network refuses board and unload; the network version went up', () => {
    for (const [k, d] of Object.entries(UNIT_DEFS)) {
      expect('carries' in d, k).toBe(false);
      if (d.repair) expect(d.repair.area, k).toBe(true);
    }
    expect(sanitizeCommand({ type: 'board', units: [1], carrier: 2 }, 0)).toBeNull();
    expect(sanitizeCommand({ type: 'unload', units: [1] }, 0)).toBeNull();
    expect(NET_VERSION).toBeGreaterThanOrEqual(18);
  });
});

describe('HRN-8: rockets track vehicles, fly unguided at infantry', () => {
  type Shot = Extract<SimEvent, { t: 'shot' }>;
  /**
   * The Hornet at (10, 14) attacks a still-standing, unkillable `kind` of player 1 at (tx, ty); when `to` is given the
   * target starts moving there `lead` ticks before the order, at full speed. Counts the Hornet's first barrage: its shot
   * events (with the tick each went out) and the rockets that hurt the target.
   */
  const barrage = (kind: string, tx: number, ty: number, to?: [number, number], lead = 10): { hits: number; shots: { tick: number; e: Shot }[]; per: number } => {
    const g = game([
      { owner: 0, kind: 'hum_hornet', tx: 10, ty: 14 },
      { owner: 1, kind, tx, ty },
    ]);
    const h = one(g, 'hum_hornet');
    const target = bag(one(g, kind, 1));
    if (to) {
      // The Hornet holds its fire while the target gets going.
      h.cooldown = lead + 1;
      submit(g, { type: 'move', player: 1, units: [target.id], x: centre(to[0]), y: centre(to[1]) });
      for (let i = 0; i < lead; i++) tick(g);
    }
    submit(g, { type: 'attack', player: 0, units: [h.id], target: target.id });
    const shots: { tick: number; e: Shot }[] = [];
    let hits = 0;
    for (let i = 0; i < 60; i++) {
      const before = target.hp;
      tick(g);
      for (const e of g.state.events) if (e.t === 'shot' && e.src === h.id && shots.length < 6) shots.push({ tick: g.state.tick, e });
      if (shots.length > 0 && target.hp < before && g.state.tick <= shots[0]!.tick + 6 + 10) hits++;
    }
    return { hits, shots, per: damageAgainst(rockets, unitDef(kind).armor) };
  };

  it('HRN-8: the Hornet\'s weapon is unguided against infantry only; infantry-class means a ground unit of several figures, squads and heavy infantry of every faction', () => {
    expect(rockets.unguidedVs).toBe('infantry');
    for (const [k, d] of Object.entries(UNIT_DEFS) as [string, UnitDef][]) {
      if (k !== 'hum_hornet') expect(d.weapon?.unguidedVs, k).toBeUndefined();
      expect(isInfantry(k), k).toBe(!d.air && (d.squad ?? 1) > 1);
    }
    for (const k of ['hum_rifleman', 'hum_rocketeer', 'hum_bastion', 'ali_skitter', 'ali_spitter', 'ali_carapace', 'shb_shardling', 'shb_lancer', 'shb_facetguard']) expect(isInfantry(k), k).toBe(true);
    for (const k of ['hum_tank', 'hum_buggy', 'hum_sentinel', 'hum_paladin', 'ali_stalker', 'ali_brute', 'ali_thresher', 'ali_strider', 'shb_flicker', 'shb_choir']) expect(isInfantry(k), k).toBe(false);
    // The hit radius: more than the widest infantry, less than the slowest infantry covers in one rocket's flight.
    const inf = (Object.entries(UNIT_DEFS) as [string, UnitDef][]).filter(([k]) => isInfantry(k)).map(([, d]) => d);
    expect(UNGUIDED_HIT_RADIUS).toBe(128);
    expect(UNGUIDED_HIT_RADIUS).toBeGreaterThan(Math.max(...inf.map((d) => d.radius)));
    expect(UNGUIDED_HIT_RADIUS).toBeLessThan(Math.min(...inf.map((d) => d.speed)) * rockets.flight!);
  });

  it('HRN-8: a squad standing still is hit by all six rockets; each goes out on its own launch tick, aimed at the ground under it', () => {
    const { hits, shots } = barrage('hum_rifleman', 14, 14);
    expect(hits).toBe(6);
    expect(shots).toHaveLength(6);
    expect(shots.map((s) => s.tick - shots[0]!.tick)).toEqual([0, 2, 4, 6, 8, 10]);
    for (const [i, { e }] of shots.entries()) {
      expect(e).toMatchObject({ ground: true, volley: i, flight: 6, tx: centre(14), ty: centre(14) });
      expect(e.delay).toBeUndefined();
    }
  });

  it('HRN-8: a squad crossing at full speed is missed by most of a barrage: each rocket lands where the squad stood as it launched', () => {
    const { hits, shots } = barrage('hum_rifleman', 14, 8, [14, 28]);
    expect(shots).toHaveLength(6);
    // Measured: 0 of 6 rockets hit a Rifleman squad (speed 28) crossing in front of the Hornet.
    expect(hits).toBe(0);
    // Each rocket aims where the squad was on its own launch tick: 2 ticks of walking apart.
    for (let i = 1; i < 6; i++) {
      const a = shots[i - 1]!.e;
      const b = shots[i]!.e;
      expect(b.tx).toBe(a.tx);
      expect(b.ty - a.ty).toBe(2 * unitDef('hum_rifleman').speed);
    }
    // Every infantry-class kind crossing at full speed is missed by every rocket, from the slowest (Splinter, 26) to the
    // fastest (Skitterer swarm, 47); walking straight at the Hornet or away from it, too.
    for (const k of Object.keys(UNIT_DEFS).filter(isInfantry)) expect(barrage(k, 14, 8, [14, 28]).hits, k).toBe(0);
    expect(barrage('hum_rifleman', 16, 14, [2, 14]).hits).toBe(0);
    expect(barrage('hum_rifleman', 14, 14, [28, 14]).hits).toBe(0);
  });

  it('HRN-8: a missed rocket hurts another enemy infantry squad standing where it lands, but never a vehicle there', () => {
    const g = game([
      { owner: 0, kind: 'hum_hornet', tx: 10, ty: 14 },
      { owner: 1, kind: 'hum_rifleman', tx: 14, ty: 14 },
      { owner: 1, kind: 'hum_rifleman', tx: 14, ty: 18 },
    ]);
    const h = one(g, 'hum_hornet');
    const [a, b] = g.state.units.filter((u) => u.kind === 'hum_rifleman').map(bag);
    submit(g, { type: 'attack', player: 0, units: [h.id], target: a!.id });
    // The first rocket is aimed at a's spot; then a steps away and b steps in.
    let launched = false;
    for (let i = 0; i < 40 && !launched; i++) {
      tick(g);
      launched = g.state.events.some((e) => e.t === 'shot' && e.src === h.id);
    }
    expect(launched).toBe(true);
    const spot = { x: a!.x, y: a!.y };
    a!.y -= 2 * FP;
    b!.x = spot.x + 40;
    b!.y = spot.y;
    const before = b!.hp;
    for (let i = 0; i < 7; i++) tick(g);
    expect(before - b!.hp).toBe(damageAgainst(rockets, 'light'));
  });

  it('HRN-8: a tank driving across is hit by all six rockets: they track it', () => {
    const { hits, shots, per } = barrage('hum_tank', 14, 8, [14, 28]);
    expect(per).toBeGreaterThan(0);
    expect(shots).toHaveLength(6);
    expect(shots.every((s) => s.e.ground === undefined)).toBe(true);
    expect(hits).toBe(6);
  });

  it('HRN-8: an aircraft flying across is hit by all six rockets: they track it', () => {
    const { hits, shots } = barrage('shb_flicker', 14, 8, [14, 28]);
    expect(shots).toHaveLength(6);
    expect(shots.every((s) => s.e.ground === undefined && s.e.air)).toBe(true);
    expect(hits).toBe(6);
  });
});
