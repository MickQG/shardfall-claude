import { describe, expect, it } from 'vitest';
import { buildingDef } from '../../src/data/defs';
import { NET_VERSION } from '../../src/net/protocol';
import { createGame, FP, hash, submit, tick, type BuildingSpawn, type Game, type SimEvent, type UnitSpawn } from '../../src/sim';
import type { Building, Unit } from '../../src/sim/state';
import { open } from './battle';

/**
 * Buildings are left alone unless attack-moving (spec 039, CMB-20, CMB-21): a unit picks an unarmed enemy building as a
 * target on its own only while it is sieging (from an attack-move until its next other order); defences stay targets.
 */
const game = (units: UnitSpawn[], buildings: BuildingSpawn[]): Game =>
  createGame({
    seed: 3,
    map: open(40, 30),
    units,
    // Player 1 keeps a far HQ so the game goes on when the building under test falls.
    buildings: [...buildings, { owner: 1, kind: 'hum_hq', tx: 35, ty: 25 }],
    players: [
      { faction: 'human', credits: 0 },
      { faction: 'human', credits: 0 },
    ],
  });
const run = (g: Game, n: number): SimEvent[] => {
  const ev: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    tick(g);
    ev.push(...g.state.events);
  }
  return ev;
};
const unit = (g: Game, kind: string, owner = 0): Unit => g.state.units.find((u) => u.kind === kind && u.owner === owner)!;
const building = (g: Game, kind: string, owner = 1): Building => g.state.buildings.find((b) => b.kind === kind && b.owner === owner)!;
const centre = (t: number): number => t * FP + FP / 2;
const shotAt = (ev: SimEvent[], src: number, b: Building): boolean => {
  const d = buildingDef(b.kind);
  const cx = b.tx * FP + (d.w * FP) / 2;
  const cy = b.ty * FP + (d.h * FP) / 2;
  return ev.some((e) => e.t === 'shot' && e.src === src && e.tx === cx && e.ty === cy);
};
/** A Bulwark tank beside an enemy Garrison (unarmed), within its range. */
const besideBarracks = (): { g: Game; tank: Unit; barracks: Building } => {
  const g = game([{ owner: 0, kind: 'hum_tank', tx: 6, ty: 10 }], [{ owner: 1, kind: 'hum_barracks', tx: 9, ty: 10 }]);
  return { g, tank: unit(g, 'hum_tank'), barracks: building(g, 'hum_barracks') };
};

describe('Buildings are left alone unless sieging (CMB-20)', () => {
  it('CMB-20: a scenario may spawn a unit already sieging (the rush test scenario does), and it fires at an unarmed building on its own', () => {
    const g = game([{ owner: 0, kind: 'hum_tank', tx: 6, ty: 10, siege: true }], [{ owner: 1, kind: 'hum_barracks', tx: 9, ty: 10 }]);
    const tank = unit(g, 'hum_tank');
    expect(tank.siege).toBe(true);
    expect(shotAt(run(g, 100), tank.id, building(g, 'hum_barracks'))).toBe(true);
  });

  it('CMB-20: units start not sieging; an idle unit beside an unarmed enemy building leaves it alone', () => {
    const { g, tank, barracks } = besideBarracks();
    expect(tank.siege).toBe(false);
    const ev = run(g, 200);
    expect(tank.target).toBe(-1);
    expect(shotAt(ev, tank.id, barracks)).toBe(false);
    expect(barracks.hp).toBe(buildingDef('hum_barracks').hp);
  });

  it('CMB-20: an attack-move sieges: the unit fires at unarmed buildings on its way and keeps at them after it reaches the point', () => {
    const { g, tank, barracks } = besideBarracks();
    // The point is where it stands: it arrives at once and goes idle, still sieging.
    submit(g, { type: 'attackmove', player: 0, units: [tank.id], x: centre(6), y: centre(10) });
    run(g, 1);
    expect(tank.siege).toBe(true);
    const ev = run(g, 200);
    expect(tank.mode).not.toBe('amove');
    expect(tank.siege).toBe(true);
    expect(shotAt(ev, tank.id, barracks)).toBe(true);
    expect(barracks.hp).toBeLessThan(buildingDef('hum_barracks').hp);
    // On the way: an attack-move past a building stops for it.
    const h = game([{ owner: 0, kind: 'hum_tank', tx: 3, ty: 10 }], [{ owner: 1, kind: 'hum_barracks', tx: 12, ty: 7 }]);
    const t2 = unit(h, 'hum_tank');
    submit(h, { type: 'attackmove', player: 0, units: [t2.id], x: centre(30), y: centre(10) });
    const ev2 = run(h, 300);
    expect(shotAt(ev2, t2.id, building(h, 'hum_barracks'))).toBe(true);
  });

  it('CMB-20: a move, stop, scatter or harvest order ends the siege, and a building it picked itself is let go; an attack order leaves the siege as it was', () => {
    for (const order of ['move', 'stop', 'scatter'] as const) {
      const { g, tank, barracks } = besideBarracks();
      submit(g, { type: 'attackmove', player: 0, units: [tank.id], x: centre(6), y: centre(10) });
      run(g, 30);
      expect(tank.target, order).toBe(barracks.id);
      if (order === 'move') submit(g, { type: 'move', player: 0, units: [tank.id], x: centre(6), y: centre(11) });
      else if (order === 'stop') submit(g, { type: 'stop', player: 0, units: [tank.id] });
      else submit(g, { type: 'scatter', player: 0, units: [tank.id] });
      run(g, 1);
      expect(tank.siege, order).toBe(false);
      const hp = barracks.hp;
      const ev = run(g, 200);
      expect(tank.target, order).toBe(-1);
      expect(shotAt(ev, tank.id, barracks), order).toBe(false);
      expect(barracks.hp, order).toBe(hp);
    }
    // Harvest ends it for a hauler.
    const g = game([{ owner: 0, kind: 'hum_hauler', tx: 6, ty: 10 }], []);
    const hauler = unit(g, 'hum_hauler');
    hauler.siege = true;
    submit(g, { type: 'harvest', player: 0, units: [hauler.id], x: centre(6), y: centre(10) });
    run(g, 1);
    expect(hauler.siege).toBe(false);
    // An attack order keeps whatever it was.
    const h = game(
      [
        { owner: 0, kind: 'hum_tank', tx: 6, ty: 10 },
        { owner: 1, kind: 'hum_hauler', tx: 8, ty: 13 },
      ],
      [],
    );
    const tank = unit(h, 'hum_tank');
    const foe = unit(h, 'hum_hauler', 1);
    foe.auto = false;
    submit(h, { type: 'attackmove', player: 0, units: [tank.id], x: centre(6), y: centre(10) });
    run(h, 1);
    submit(h, { type: 'attack', player: 0, units: [tank.id], target: foe.id });
    run(h, 1);
    expect(tank.siege).toBe(true);
    tank.siege = false;
    submit(h, { type: 'attack', player: 0, units: [tank.id], target: foe.id });
    run(h, 1);
    expect(tank.siege).toBe(false);
  });

  it('CMB-20: an attack order on an unarmed building is always carried out, sieging or not', () => {
    const { g, tank, barracks } = besideBarracks();
    submit(g, { type: 'attack', player: 0, units: [tank.id], target: barracks.id });
    const ev = run(g, 100);
    expect(tank.siege).toBe(false);
    expect(tank.target).toBe(barracks.id);
    expect(shotAt(ev, tank.id, barracks)).toBe(true);
    expect(barracks.hp).toBeLessThan(buildingDef('hum_barracks').hp);
  });

  it('CMB-20: a unit firing on the move (the Hornet, SKM-3) passes unarmed buildings by', () => {
    const g = game([{ owner: 0, kind: 'hum_hornet', tx: 3, ty: 10 }], [{ owner: 1, kind: 'hum_barracks', tx: 10, ty: 11 }]);
    const h = unit(g, 'hum_hornet');
    submit(g, { type: 'move', player: 0, units: [h.id], x: centre(25), y: centre(10) });
    const ev = run(g, 300);
    expect(shotAt(ev, h.id, building(g, 'hum_barracks'))).toBe(false);
    expect(building(g, 'hum_barracks').hp).toBe(buildingDef('hum_barracks').hp);
  });

  it('CMB-20: whether a unit is sieging is part of the state hash; the network version went up to 19 for it (20 since round 11)', () => {
    const a = besideBarracks();
    const b = besideBarracks();
    expect(hash(a.g)).toBe(hash(b.g));
    b.tank.siege = true;
    expect(hash(a.g)).not.toBe(hash(b.g));
    expect(NET_VERSION).toBeGreaterThanOrEqual(19);
  });
});

describe('Defences stay targets (CMB-21)', () => {
  it('CMB-21: an idle unit, not sieging, shoots an enemy defence in reach, and a unit on the move that fires on the move does too', () => {
    expect(buildingDef('hum_turret').weapon).toBeDefined();
    const g = game([{ owner: 0, kind: 'hum_tank', tx: 6, ty: 10 }], [{ owner: 1, kind: 'hum_turret', tx: 10, ty: 10 }]);
    const tank = unit(g, 'hum_tank');
    tank.hp = 100_000;
    const turret = building(g, 'hum_turret');
    const ev = run(g, 100);
    expect(tank.siege).toBe(false);
    expect(tank.target).toBe(turret.id);
    expect(shotAt(ev, tank.id, turret)).toBe(true);
    // The defence's own targeting is unchanged: it shoots back.
    expect(ev.some((e) => e.t === 'shot' && e.src === turret.id)).toBe(true);

    const h = game([{ owner: 0, kind: 'hum_hornet', tx: 3, ty: 10 }], [{ owner: 1, kind: 'hum_turret', tx: 10, ty: 11 }]);
    const hornet = unit(h, 'hum_hornet');
    hornet.hp = 100_000;
    submit(h, { type: 'move', player: 0, units: [hornet.id], x: centre(25), y: centre(10) });
    const ev2 = run(h, 300);
    expect(shotAt(ev2, hornet.id, building(h, 'hum_turret'))).toBe(true);
  });
});
