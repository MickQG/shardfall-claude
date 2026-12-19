import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BUILDING_DEFS, counters, UNIT_DEFS, unitDef } from '../../src/data/defs';
import { NET_VERSION, sanitizeCommand } from '../../src/net/protocol';
import { createGame, FP, submit, tick, VISIBLE, type Game, type SimEvent, type UnitSpawn } from '../../src/sim';
import type { Unit } from '../../src/sim/state';
import { getVoxel } from '../../src/render/voxel/model';
import { UNIT_MODELS } from '../../src/render/voxel/models';
import { rigTree } from '../../src/render3d/rig';
import { UNIT_RIGS } from '../../src/render3d/units3d';
import { groundFireClick, groundFireIds, orderKey } from '../../src/ui/controls';
import { cursorFor } from '../../src/ui/cursor';
import { blockedBrowserKey } from '../../src/ui/leaveGuard';
import { trainKinds } from '../../src/ui/production';
import { unitCards } from '../../src/ui/unitInfo';
import { open } from './battle';

/** Owner's round 13 (spec 042, issue #243). */
const game = (units: UnitSpawn[], buildings: { owner: number; kind: string; tx: number; ty: number }[] = []): Game =>
  createGame({
    seed: 3,
    map: open(40, 30),
    units,
    // Far HQs so neither side has lost.
    buildings: [...buildings, { owner: 0, kind: 'hum_hq', tx: 1, ty: 26 }, { owner: 1, kind: 'hum_hq', tx: 36, ty: 26 }],
    players: [
      { faction: 'human', credits: 0 },
      { faction: 'alien', credits: 0 },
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
const unit = (g: Game, kind: string, owner: number): Unit => g.state.units.find((u) => u.kind === kind && u.owner === owner)!;
const centre = (t: number): number => t * FP + FP / 2;
const firstTarget = (g: Game, u: Unit, n: number): number => {
  for (let i = 0; i < n; i++) {
    tick(g);
    if (u.target >= 0 && g.state.events.some((e) => e.t === 'shot' && e.src === u.id)) return u.target;
  }
  return -1;
};

describe("Owner's round 13: building vision (FOG-8)", () => {
  it('FOG-8: every building sees 3 tiles further: headquarters 12, defences 11, power 8, every other building 9', () => {
    for (const [kind, d] of Object.entries(BUILDING_DEFS)) {
      const want = d.hq ? 12 : d.weapon ? 11 : d.power > 0 ? 8 : 9;
      expect(d.vision, kind).toBe(want);
    }
  });

  it('FOG-8: a lone headquarters lights up a tile 11 tiles from its centre, and not one 13 tiles away', () => {
    const g = createGame({ seed: 1, map: open(40, 30), units: [], buildings: [{ owner: 0, kind: 'hum_hq', tx: 2, ty: 13 }, { owner: 1, kind: 'ali_hq', tx: 36, ty: 13 }], players: [{ faction: 'human', credits: 0 }, { faction: 'alien', credits: 0 }] });
    tick(g);
    const fog = g.state.fog[0]!;
    // The HQ's centre tile is (3, 14).
    expect(fog[14 * 40 + 14]! & VISIBLE).toBeTruthy();
    expect(fog[14 * 40 + 16]! & VISIBLE).toBeFalsy();
  });
});

describe("Owner's round 13: one unit order (INF-9)", () => {
  const names = (f: 'human' | 'alien' | 'crystal'): string[] => trainKinds(f).map((k) => unitDef(k).name);

  it('INF-9: the build sidebar lists harvester, infantry squads with the heavy infantry right after them, the other units by tier, the hero last', () => {
    expect(names('human')).toEqual(['Shard Hauler', 'Rifleman', 'Rocketeer', 'Bastion', 'Armoured Buggy', 'Bulwark Tank', 'Hornet', 'Hammer Artillery', 'Sentinel', 'Paladin']);
    expect(names('alien')).toEqual(['Gorger', 'Skitterer', 'Spitter', 'Carapace', 'Stalker', 'Brute', 'Glare Skimmer', 'Lobber', 'Thresher', 'Dreadstrider']);
    expect(names('crystal')).toEqual(['Tumbler', 'Shardling', 'Splinter', 'Facetguard', 'Flicker', 'Geode', 'Choir', 'Lens Array', 'Monolith', 'Heartstone']);
  });

  it('INF-9: the main-menu unit sheet lists the units in the same order', () => {
    for (const f of ['human', 'alien', 'crystal'] as const) expect(unitCards(f).map((c) => c.kind)).toEqual(trainKinds(f));
  });

  it('INF-9: in the two-column sidebar the heavy infantry sits right of the anti-armour squad, and the main tank right of the scout in the same row', () => {
    const row = (list: string[], left: string, right: string): void => {
      const i = list.indexOf(left);
      expect(i % 2, left).toBe(0);
      expect(list[i + 1]).toBe(right);
    };
    row(trainKinds('human'), 'hum_rocketeer', 'hum_bastion');
    row(trainKinds('human'), 'hum_buggy', 'hum_tank');
    row(trainKinds('alien'), 'ali_spitter', 'ali_carapace');
    row(trainKinds('alien'), 'ali_stalker', 'ali_brute');
    row(trainKinds('crystal'), 'shb_lancer', 'shb_facetguard');
    row(trainKinds('crystal'), 'shb_flicker', 'shb_geode');
  });
});

describe("Owner's round 13: units fire at what they counter (CMB-23)", () => {
  it('CMB-23: the counter rule is "Strong against": full damage or more to the armour, after a weaker-against-infantry factor', () => {
    const rocket = unitDef('hum_rocketeer').weapon!;
    expect(counters(rocket, 'heavy')).toBe(true);
    expect(counters(rocket, 'light')).toBe(false);
    expect(counters(unitDef('hum_rifleman').weapon!, 'light')).toBe(true);
    // A walker's rail does 140% to heavy armour but half that to heavy infantry (WLK-17).
    const rail = unitDef('hum_sentinel').weapon!;
    expect(counters(rail, 'heavy')).toBe(true);
    expect(counters(rail, 'heavy', true)).toBe(false);
    // A weapon that cannot aim at aircraft counters none.
    expect(counters(unitDef('hum_tank').weapon!, 'air')).toBe(false);
  });

  it('CMB-23: an idle Rocketeer with a Rifleman nearer and a Bulwark further away, both in reach, fires at the Bulwark', () => {
    const g = game([
      { owner: 0, kind: 'hum_rocketeer', tx: 5, ty: 10 },
      { owner: 1, kind: 'ali_skitter', tx: 8, ty: 10 },
      { owner: 1, kind: 'ali_brute', tx: 10, ty: 10 },
    ]);
    const r = unit(g, 'hum_rocketeer', 0);
    expect(firstTarget(g, r, 60)).toBe(unit(g, 'ali_brute', 1).id);
  });

  it('CMB-23: with nothing it counters in reach it fires at what is there, as before', () => {
    const g = game([
      { owner: 0, kind: 'hum_rocketeer', tx: 5, ty: 10 },
      { owner: 1, kind: 'ali_spitter', tx: 9, ty: 10 },
    ]);
    const r = unit(g, 'hum_rocketeer', 0);
    expect(firstTarget(g, r, 60)).toBe(unit(g, 'ali_spitter', 1).id);
  });

  it('CMB-23: a unit shooting at something it does not counter turns to a countered unit that comes into range', () => {
    const g = game([
      { owner: 0, kind: 'hum_rocketeer', tx: 5, ty: 10 },
      { owner: 1, kind: 'ali_spitter', tx: 9, ty: 10 },
      { owner: 1, kind: 'ali_brute', tx: 25, ty: 10 },
    ]);
    const r = unit(g, 'hum_rocketeer', 0);
    const spitter = unit(g, 'ali_spitter', 1);
    const brute = unit(g, 'ali_brute', 1);
    expect(firstTarget(g, r, 60)).toBe(spitter.id);
    submit(g, { type: 'move', player: 1, units: [brute.id], x: centre(9), y: centre(12) });
    let switched = false;
    for (let i = 0; i < 400 && !switched && r.hp > 0; i++) {
      tick(g);
      switched = r.target === brute.id;
    }
    expect(switched).toBe(true);
  });

  it('CMB-23: an attack order is kept: a Rocketeer told to attack the Spitter does not turn to the Brute', () => {
    const g = game([
      { owner: 0, kind: 'hum_rocketeer', tx: 5, ty: 10 },
      { owner: 1, kind: 'ali_spitter', tx: 8, ty: 10 },
      { owner: 1, kind: 'ali_brute', tx: 10, ty: 10 },
    ]);
    const r = unit(g, 'hum_rocketeer', 0);
    const spitter = unit(g, 'ali_spitter', 1);
    submit(g, { type: 'attack', player: 0, units: [r.id], target: spitter.id });
    for (let i = 0; i < 60; i++) {
      tick(g);
      if (spitter.hp > 0 && r.hp > 0) expect(r.target).toBe(spitter.id);
    }
  });
});

describe("Owner's round 13: fire at the ground (CMB-24, CMB-25)", () => {
  it('CMB-24: Hammer Artillery told to fire at an empty point shells it, again and again, until told to stop', () => {
    const g = game([{ owner: 0, kind: 'hum_artillery', tx: 5, ty: 10 }]);
    const a = unit(g, 'hum_artillery', 0);
    submit(g, { type: 'attackground', player: 0, units: [a.id], x: centre(14), y: centre(10) });
    const ev = run(g, 200);
    const shots = ev.filter((e) => e.t === 'shot' && e.src === a.id);
    expect(shots.length).toBeGreaterThanOrEqual(3);
    for (const s of shots) expect(s).toMatchObject({ tx: centre(14), ty: centre(10), ground: true });
    expect(ev.filter((e) => e.t === 'boom').length).toBeGreaterThanOrEqual(2);
    expect(a.mode).toBe('fireground');
    expect(a.x).toBe(centre(5)); // in range: it never moved
    submit(g, { type: 'stop', player: 0, units: [a.id] });
    run(g, 1);
    expect(a.mode).toBe('idle');
    expect(run(g, 120).some((e) => e.t === 'shot' && e.src === a.id)).toBe(false);
  });

  it('CMB-25: its splash hurts the enemies round the point', () => {
    const g = game([
      { owner: 0, kind: 'hum_artillery', tx: 5, ty: 10 },
      { owner: 1, kind: 'ali_lobber', tx: 15, ty: 10 },
    ]);
    const a = unit(g, 'hum_artillery', 0);
    const lobber = unit(g, 'ali_lobber', 1);
    // The point is a tile beside the Lobber, not on it.
    submit(g, { type: 'attackground', player: 0, units: [a.id], x: centre(14), y: centre(10) });
    run(g, 80);
    expect(lobber.hp).toBeLessThan(unitDef('ali_lobber').hp);
  });

  it('CMB-25: a direct shot at the ground hurts any enemy ground unit standing on the point, a Brute as well as infantry', () => {
    const g = game([
      { owner: 0, kind: 'hum_tank', tx: 5, ty: 10 },
      { owner: 1, kind: 'ali_lobber', tx: 9, ty: 10 },
    ]);
    const tank = unit(g, 'hum_tank', 0);
    const lobber = unit(g, 'ali_lobber', 1);
    submit(g, { type: 'attackground', player: 0, units: [tank.id], x: lobber.x, y: lobber.y });
    const ev = run(g, 40);
    expect(ev.some((e) => e.t === 'shot' && e.src === tank.id && e.ground)).toBe(true);
    expect(lobber.hp).toBeLessThan(unitDef('ali_lobber').hp);
  });

  it('CMB-24: a unit out of range walks up to the point first, then stops and fires', () => {
    const g = game([{ owner: 0, kind: 'hum_tank', tx: 3, ty: 10 }]);
    const tank = unit(g, 'hum_tank', 0);
    submit(g, { type: 'attackground', player: 0, units: [tank.id], x: centre(20), y: centre(10) });
    const ev = run(g, 400);
    expect(tank.x).toBeGreaterThan(centre(12));
    expect(Math.abs(tank.x - centre(20))).toBeLessThanOrEqual(unitDef('hum_tank').weapon!.range * FP);
    expect(ev.some((e) => e.t === 'shot' && e.src === tank.id && e.tx === centre(20))).toBe(true);
  });

  it('CMB-24: units that cannot fire at the ground (the unarmed) do not take the order', () => {
    const g = game([{ owner: 0, kind: 'hum_hauler', tx: 5, ty: 10 }]);
    const h = unit(g, 'hum_hauler', 0);
    submit(g, { type: 'attackground', player: 0, units: [h.id], x: centre(10), y: centre(10) });
    run(g, 2);
    expect(h.mode).not.toBe('fireground');
    expect(groundFireIds(g.state.units, [h.id], 0)).toEqual([]);
  });

  it('CMB-24: the order goes over the network: NET_VERSION 22, and only well-formed commands pass', () => {
    expect(NET_VERSION).toBeGreaterThanOrEqual(22);
    expect(sanitizeCommand({ type: 'attackground', units: [4, 5], x: 1000, y: 2000 }, 1)).toEqual({ type: 'attackground', player: 1, units: [4, 5], x: 1000, y: 2000 });
    expect(sanitizeCommand({ type: 'attackground', units: [4], x: 'a', y: 2 }, 1)).toBeNull();
    expect(sanitizeCommand({ type: 'attackground', x: 1, y: 2 }, 1)).toBeNull();
  });

  it('CMB-24: Ctrl + right-click fires at the ground; with such units selected, holding Ctrl shows the attack cursor', () => {
    expect(groundFireClick(2, true)).toBe(true);
    expect(groundFireClick(2, false)).toBe(false);
    expect(groundFireClick(0, true)).toBe(false);
    expect(cursorFor({ mode: 'ground', combatSelected: true, harvesterSelected: false, anySelected: true, hover: 'ground' })).toBe('attack');
  });
});

describe("Owner's round 13: Ctrl+C stops, Ctrl+X scatters (CTL-24)", () => {
  it('CTL-24: Ctrl+C or Z stops the selected units, Ctrl+X or X scatters them, and the browser does not copy or cut', () => {
    expect(orderKey('c', true)).toBe('stop');
    expect(orderKey('z', false)).toBe('stop');
    expect(orderKey('x', true)).toBe('scatter');
    expect(orderKey('x', false)).toBe('scatter');
    expect(orderKey('c', false)).toBeNull();
    expect(blockedBrowserKey({ ctrlKey: true, key: 'c' }, false)).toBe(true);
    expect(blockedBrowserKey({ ctrlKey: true, key: 'x' }, false)).toBe(true);
    expect(blockedBrowserKey({ ctrlKey: false, key: 'c' }, false)).toBe(false);
  });

  it('CTL-24: a stop ends firing at the ground', () => {
    const g = game([{ owner: 0, kind: 'hum_tank', tx: 5, ty: 10 }]);
    const tank = unit(g, 'hum_tank', 0);
    submit(g, { type: 'attackground', player: 0, units: [tank.id], x: centre(8), y: centre(10) });
    run(g, 5);
    expect(tank.mode).toBe('fireground');
    submit(g, { type: 'stop', player: 0, units: [tank.id] });
    run(g, 1);
    expect(tank).toMatchObject({ mode: 'idle', gx: -1, gy: -1 });
  });
});

// Keep the roster import used: every unit kind is listed exactly once (INF-9).
describe('INF-9 lists every unit', () => {
  it('INF-9: each faction\'s list holds each of its units once', () => {
    for (const f of ['human', 'alien', 'crystal'] as const) expect([...trainKinds(f)].sort()).toEqual(Object.keys(UNIT_DEFS).filter((k) => UNIT_DEFS[k]!.faction === f).sort());
  });
});

describe("Owner's round 13: the Armoured Buggy (BUG-1, BUG-2)", () => {
  it('BUG-1: the Scout Buggy is the Armoured Buggy: 400 hit points for 350 credits, the rest unchanged', () => {
    expect(unitDef('hum_buggy')).toMatchObject({ name: 'Armoured Buggy', hp: 400, cost: 350, speed: 70, vision: 11, buildTime: 220, builtAt: 'hum_factory', requires: [], armor: 'light', role: 'scout' });
    expect(unitDef('hum_buggy').weapon).toEqual({ damage: 7, range: 4.5, cooldown: 8, type: 'pierce', antiAir: true, antiGround: true, highReach: true });
    expect(unitCards('human').find((c) => c.kind === 'hum_buggy')).toMatchObject({ name: 'Armoured Buggy', cost: 350, toughness: 'Very tough' });
  });

  it('BUG-2: its 3D and classic models carry more armour than before, at the same footprint', () => {
    const def = UNIT_RIGS.hum_buggy!();
    const vertices = (geo: string): number => def.shapes[geo]!().build(0x3fa0ff).lit!.attributes.position!.count;
    // Skirt plates, ram plate, windscreen slats and roof plate: the body had 5016 vertices before them; the gun shield broadened.
    expect(vertices('body')).toBeGreaterThan(6000);
    const tree = rigTree(def);
    for (const d of tree.drawn) {
      const g = def.shapes[d.geo]?.().build(0x3fa0ff);
      for (const m of [g?.lit, g?.glow]) if (m) d.obj.add(new THREE.Mesh(m));
    }
    tree.root.scale.setScalar(def.scale ?? 1);
    tree.root.updateMatrixWorld(true);
    const size = new THREE.Box3().setFromObject(tree.root).getSize(new THREE.Vector3());
    // The footprint as before (0.897 x 0.499 x 0.562 tiles): picking, build pictures and muzzle points are unchanged.
    expect([size.x, size.y, size.z].map((v) => v.toFixed(2))).toEqual(['0.90', '0.50', '0.56']);
    // The classic voxel car: skirt plates between the wheels on both sides, a ram plate on the nose, a plate over the cage.
    const m = UNIT_MODELS.hum_buggy!().hull;
    for (const [x, y, z] of [[7, 1, 2], [7, 8, 2], [15, 4, 2], [7, 4, 8]] as const) expect(getVoxel(m, x, y, z), `${x},${y},${z}`).toBeGreaterThan(0);
  });
});

describe("Owner's round 13: the Vrax rebalanced for counter targeting (BAL-20)", () => {
  it('BAL-20: the Brute has 660 hit points (speed 38 as before), the Spitter hits for 33, the Stalker has 150 hit points', () => {
    expect(unitDef('ali_brute')).toMatchObject({ hp: 660, speed: 38, cost: 830 });
    expect(unitDef('ali_spitter').weapon).toMatchObject({ damage: 33, range: 6, cooldown: 26, type: 'rocket' });
    expect(unitDef('ali_stalker')).toMatchObject({ hp: 150, speed: 86, cost: 220 });
  });
});
