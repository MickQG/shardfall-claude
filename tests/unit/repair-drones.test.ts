import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, buildingDef, DRONE_COUNT, DRONE_RANGE, DRONE_RATE, isInfantry, unitDef } from '../../src/data/defs';
import { createGame, FP, hash, maxHpOf, REPAIR_EVERY, snapshot, tick, type BuildingSpawn, type Game, type MapDef, type SimEvent, type UnitSpawn } from '../../src/sim';
import type { Building, Unit } from '../../src/sim/state';

const W = 50;
const open = (): MapDef => ({ width: W, height: 40, heights: new Array<number>(W * 40).fill(0) });
/** Player 0's Motor Pool at tiles (10..12, 10..12) unless other buildings are given; player 1 keeps a far unit so the game goes on. */
const game = (units: UnitSpawn[], buildings: BuildingSpawn[] = [{ owner: 0, kind: 'hum_factory', tx: 10, ty: 10 }]): Game =>
  createGame({
    seed: 9,
    map: open(),
    units: [...units, { owner: 1, kind: 'hum_hauler', tx: 45, ty: 35 }],
    buildings,
    players: [{ faction: 'human', credits: 0 }, { faction: 'human', credits: 0 }],
  });
const run = (g: Game, n: number): SimEvent[] => {
  const ev: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    tick(g);
    ev.push(...g.state.events);
  }
  return ev;
};
const units = (g: Game, kind: string, owner = 0): Unit[] => g.state.units.filter((u) => u.kind === kind && u.owner === owner);
const pool = (g: Game, i = 0): Building => g.state.buildings.filter((b) => b.kind === 'hum_factory')[i]!;
const mends = (ev: SimEvent[]): Extract<SimEvent, { t: 'mend' }>[] => ev.filter((e): e is Extract<SimEvent, { t: 'mend' }> => e.t === 'mend');
/** Hold a unit still where it is: no harvesting, no orders. */
const still = (u: Unit): Unit => {
  u.auto = false;
  return u;
};

describe('DRN-1: the Motor Pool\'s repair drones', () => {
  it('DRN-1: only the Aegis Motor Pool has drones: three, 2.5 tiles (5 until DRN-5), 5 hp a second, once a second', () => {
    expect([DRONE_COUNT, DRONE_RANGE, DRONE_RATE]).toEqual([3, 2.5, 5]);
    expect(REPAIR_EVERY).toBe(20);
    for (const [k, d] of Object.entries(BUILDING_DEFS)) {
      if (k === 'hum_factory') expect(d.drones, k).toEqual({ count: 3, range: 2.5, rate: 5 });
      else expect(d.drones, k).toBeUndefined();
    }
    expect(buildingDef('hum_factory').faction).toBe('human');
  });

  it('DRN-1: it mends the three most damaged of its owner\'s units in reach, not a fourth, 5 hp a second each, with a mend event from the Motor Pool each', () => {
    const g = game([
      { owner: 0, kind: 'hum_tank', tx: 14, ty: 8 },
      { owner: 0, kind: 'hum_tank', tx: 14, ty: 10 },
      { owner: 0, kind: 'hum_tank', tx: 14, ty: 12 },
      { owner: 0, kind: 'hum_tank', tx: 14, ty: 14 },
    ]);
    const tanks = units(g, 'hum_tank');
    // By share of health: 100, 200, 300 of 550 are picked, 400 is not.
    [400, 100, 300, 200].forEach((hp, i) => (tanks[i]!.hp = hp));
    const ev = run(g, 1);
    expect(tanks.map((u) => u.hp)).toEqual([400, 105, 305, 205]);
    const m = mends(ev);
    expect(m.map((e) => e.to)).toEqual([tanks[1]!.id, tanks[3]!.id, tanks[2]!.id]);
    for (const e of m) expect(e).toMatchObject({ id: pool(g).id, owner: 0 });
    expect(m.every((e) => e.area === undefined)).toBe(true);
    expect(pool(g).drones).toEqual([tanks[1]!.id, tanks[3]!.id, tanks[2]!.id]);
    run(g, REPAIR_EVERY * 3);
    expect(tanks.map((u) => u.hp)).toEqual([400, 120, 320, 220]);
  });

  it('DRN-1: a tie on share of health goes to the most hit points missing, then the lowest id', () => {
    const g = game([
      { owner: 0, kind: 'hum_tank', tx: 14, ty: 8 },
      { owner: 0, kind: 'hum_buggy', tx: 14, ty: 10 },
      { owner: 0, kind: 'hum_tank', tx: 14, ty: 12 },
      { owner: 0, kind: 'hum_tank', tx: 14, ty: 14 },
    ]);
    const [a, b, c] = units(g, 'hum_tank') as [Unit, Unit, Unit];
    const buggy = units(g, 'hum_buggy')[0]!;
    // All at half health: the tanks miss 275, the buggy 200 (BUG-1); among the tanks the lowest ids win.
    for (const u of [a, b, c, buggy]) u.hp = maxHpOf(u.kind, 0) / 2;
    run(g, 1);
    expect(pool(g).drones).toEqual([a.id, b.id, c.id]);
    expect(buggy.hp).toBe(200);
  });

  it('DRN-1: never above maximum health; a unit made whole is let go, and the drones clear when nothing needs mending', () => {
    const g = game([{ owner: 0, kind: 'hum_tank', tx: 14, ty: 10 }]);
    const t = units(g, 'hum_tank')[0]!;
    const max = maxHpOf(t.kind, t.rank);
    t.hp = max - 7;
    run(g, 1);
    expect(t.hp).toBe(max - 2);
    expect(pool(g).drones).toEqual([t.id]);
    expect(snapshot(g, 0).buildings.find((b) => b.id === pool(g).id)!.drones).toEqual([t.id]);
    run(g, REPAIR_EVERY);
    expect(t.hp).toBe(max);
    expect(pool(g).drones).toEqual([]);
    expect(snapshot(g, 0).buildings.find((b) => b.id === pool(g).id)!.drones).toBeUndefined();
  });

  it('DRN-1, DRN-5: reach is 2.5 tiles (DRN-5; 5 before) from the nearest footprint edge, boundary included', () => {
    // The footprint spans x 10..13 and y 10..13 tiles; each tank is placed exactly.
    const g = game([
      { owner: 0, kind: 'hum_tank', tx: 20, ty: 20 },
      { owner: 0, kind: 'hum_tank', tx: 24, ty: 24 },
      { owner: 0, kind: 'hum_tank', tx: 28, ty: 28 },
      { owner: 0, kind: 'hum_tank', tx: 32, ty: 32 },
    ]);
    const [edge, beyond, diagIn, diagOut] = units(g, 'hum_tank') as [Unit, Unit, Unit, Unit];
    const at = (u: Unit, x: number, y: number): void => {
      u.x = x;
      u.y = y;
      u.hp = 100;
    };
    at(edge, 13 * FP + 2.5 * FP, 11 * FP); // exactly 2.5 tiles right of the edge
    at(beyond, 10 * FP - 2.5 * FP - 1, 11 * FP); // just over 2.5 tiles left of it
    at(diagIn, 13 * FP + 1.75 * FP, 13 * FP + 1.75 * FP); // 2.47 tiles off the corner
    at(diagOut, 10 * FP - Math.round(1.8 * FP), 10 * FP - Math.round(1.8 * FP)); // 2.55 tiles off the other corner
    run(g, 1);
    expect([edge.hp, beyond.hp, diagIn.hp, diagOut.hp]).toEqual([105, 100, 105, 100]);
  });

  it('DRN-1: walkers and heroes are mended, but no infantry squad or heavy infantry, even the most damaged, and they take no pick from a vehicle', () => {
    expect(['hum_rifleman', 'hum_rocketeer', 'hum_bastion'].every(isInfantry)).toBe(true);
    expect(['hum_tank', 'hum_hornet', 'hum_buggy', 'hum_sentinel', 'hum_paladin', 'hum_hauler'].some(isInfantry)).toBe(false);
    const g = game([
      { owner: 0, kind: 'hum_rifleman', tx: 14, ty: 8 },
      { owner: 0, kind: 'hum_rocketeer', tx: 14, ty: 10 },
      { owner: 0, kind: 'hum_paladin', tx: 7, ty: 12 },
      { owner: 0, kind: 'hum_bastion', tx: 14, ty: 13 },
      { owner: 0, kind: 'hum_tank', tx: 9, ty: 14 },
    ]);
    const squad = units(g, 'hum_rifleman')[0]!;
    const rockets = units(g, 'hum_rocketeer')[0]!;
    const hero = units(g, 'hum_paladin')[0]!;
    const heavy = units(g, 'hum_bastion')[0]!;
    const tank = units(g, 'hum_tank')[0]!;
    // The infantry are the worst hurt; the hero and the tank only lightly.
    for (const u of [squad, rockets, heavy]) u.hp = Math.floor(unitDef(u.kind).hp / 4);
    hero.hp = unitDef('hum_paladin').hp - 100;
    tank.hp = unitDef('hum_tank').hp - 100;
    const ev = run(g, 60);
    expect(new Set(mends(ev).map((e) => e.to))).toEqual(new Set([hero.id, tank.id]));
    for (const u of [squad, rockets, heavy]) expect(u.hp, u.kind).toBe(Math.floor(unitDef(u.kind).hp / 4));
    expect(pool(g).drones.every((id) => id === hero.id || id === tank.id)).toBe(true);

    const w = game([{ owner: 0, kind: 'hum_sentinel', tx: 14, ty: 11 }]);
    const walker = units(w, 'hum_sentinel')[0]!;
    walker.hp = 500;
    run(w, 1);
    expect(walker.hp).toBe(505);
  });

  it('DRN-1: never an enemy unit and never a building', () => {
    const g = game([{ owner: 1, kind: 'hum_hauler', tx: 14, ty: 11 }], [
      { owner: 0, kind: 'hum_factory', tx: 10, ty: 10 },
      { owner: 0, kind: 'hum_barracks', tx: 14, ty: 6 },
    ]);
    const foe = still(units(g, 'hum_hauler', 1).find((u) => u.x < 20 * FP)!);
    foe.hp = 100;
    const barracks = g.state.buildings.find((b) => b.kind === 'hum_barracks')!;
    barracks.hp = 100;
    const ev = run(g, REPAIR_EVERY + 1);
    expect(foe.hp).toBe(100);
    expect(barracks.hp).toBe(100);
    expect(mends(ev)).toHaveLength(0);
    expect(pool(g).drones).toEqual([]);
  });

  it('DRN-1: a unit in reach of two Motor Pools is mended by both', () => {
    const g = game([{ owner: 0, kind: 'hum_tank', tx: 15, ty: 11 }], [
      { owner: 0, kind: 'hum_factory', tx: 10, ty: 10 },
      { owner: 0, kind: 'hum_factory', tx: 18, ty: 10 },
    ]);
    const t = units(g, 'hum_tank')[0]!;
    t.hp = 100;
    const ev = run(g, 1);
    expect(t.hp).toBe(110);
    expect(new Set(mends(ev).map((e) => e.id))).toEqual(new Set([pool(g, 0).id, pool(g, 1).id]));
    expect(pool(g, 0).drones).toEqual([t.id]);
    expect(pool(g, 1).drones).toEqual([t.id]);
  });

  it('DRN-1: between repairs the picks are kept, less a unit that left reach; the enemy sees the drones too', () => {
    const g = game([
      { owner: 0, kind: 'hum_tank', tx: 14, ty: 8 },
      { owner: 0, kind: 'hum_tank', tx: 14, ty: 13 },
    ]);
    const [a, b] = units(g, 'hum_tank') as [Unit, Unit];
    a.hp = 100;
    b.hp = 100;
    run(g, 1);
    expect(pool(g).drones).toEqual([a.id, b.id]);
    b.x = 40 * FP;
    run(g, 1);
    expect(pool(g).drones).toEqual([a.id]);
    // Like `repairing`, the drones show on every snapshot that shows the building.
    expect(snapshot(g).buildings.find((q) => q.id === pool(g).id)!.drones).toEqual([a.id]);
  });

  it('DRN-1: the same game gives the same hash, and the drones\' picks are in it', () => {
    const play = (hp: number): number => {
      const g = game([
        { owner: 0, kind: 'hum_tank', tx: 14, ty: 8 },
        { owner: 0, kind: 'hum_tank', tx: 14, ty: 13 },
      ]);
      const [a, b] = units(g, 'hum_tank') as [Unit, Unit];
      a.hp = 100;
      b.hp = hp;
      run(g, 3);
      return hash(g);
    };
    expect(play(200)).toBe(play(200));
    // Same health sums after mending, different picks: the hash tells them apart.
    const g1 = game([{ owner: 0, kind: 'hum_tank', tx: 14, ty: 8 }]);
    const g2 = game([{ owner: 0, kind: 'hum_tank', tx: 14, ty: 8 }]);
    units(g1, 'hum_tank')[0]!.hp = 100;
    run(g1, 1);
    run(g2, 1);
    units(g2, 'hum_tank')[0]!.hp = 105;
    expect(pool(g1).drones).toHaveLength(1);
    expect(pool(g2).drones).toHaveLength(0);
    expect(hash(g1)).not.toBe(hash(g2));
  });
});
