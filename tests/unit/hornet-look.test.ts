import { describe, expect, it } from 'vitest';
import { readFileSync, existsSync } from 'node:fs';
import * as THREE from 'three';
import { BUILDING_DEFS, UNIT_DEFS } from '../../src/data/defs';
import { ACK_KINDS, ackRecipe, MOVE_CLASSES, MOVE_LOOPS, moveClass, moveLoopSamples, recipeFor, WORLD_SOUNDS, DRONE_SOUND_KIND } from '../../src/audio/recipes';
import { DRONE_MEND_GAIN, SHOT_BY_KIND, soundFor, worldSoundFor, type SoundWho } from '../../src/audio/plan';
import { LaterStarts } from '../../src/audio/startQueue';
import { BARRAGE_2D, barrageOffset2D } from '../../src/render/effects';
import { assignDrones, DRONE_CLEAR, DRONE_NEAR, DRONE_SPEED, homeSpot, mendSpot, newDrones, stepDrone } from '../../src/render/drones';
import { buildingRings, MEND_RING, selectedRings } from '../../src/render/rings';
import { UNIT_MODELS } from '../../src/render/voxel/models';
import { voxelCount } from '../../src/render/voxel/model';
import { bakeModel } from '../../src/render/voxel/bake';
import { BARRAGE_ARC, BARRAGE_BURST, CombatFx, LOOKS, REPAIR_COLOR, WELD_SPARKS_PER_S } from '../../src/render3d/fx3d';
import { droneShape } from '../../src/render3d/drones3d';
import { planShot } from '../../src/render3d/shotPlan';
import { muzzleCount, rigTree, walk, type RigDef } from '../../src/render3d/rig';
import { HORNET_MUZZLES, UNIT_RIGS } from '../../src/render3d/units3d';
import { CONTROLS } from '../../src/ui/controlsHelp';
import { cursorFor } from '../../src/ui/cursor';
import { combatUnitIds } from '../../src/ui/controls';
import { FIRES_MOVING_TEXT, unitCards } from '../../src/ui/unitInfo';
import { factsHtml } from '../../src/ui/unitSheet';
import { buildTitle, dronesText } from '../../src/ui/sidebar';
import { droneSources } from '../../src/ui/soundscape';
import { FP, type SimEvent, type Snapshot } from '../../src/sim';

/** The size of a rig as drawn, tiles: every drawn part's built geometry, at the rig's scale (as in heavy-infantry-look). */
function bounds(def: RigDef): THREE.Vector3 {
  const tree = rigTree(def);
  for (const d of tree.drawn) {
    const b = def.shapes[d.geo]?.().build(0x3fa0ff);
    for (const g of [b?.lit, b?.glow]) if (g) d.obj.add(new THREE.Mesh(g));
  }
  tree.root.scale.setScalar(def.scale ?? 1);
  tree.root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(tree.root).getSize(new THREE.Vector3());
}

/** The loudness of a movement loop: its RMS times its level. */
const loud = (c: (typeof MOVE_CLASSES)[number]): number => {
  const d = moveLoopSamples(c, 22050);
  let s = 0;
  for (const v of d) s += v * v;
  return Math.sqrt(s / d.length) * MOVE_LOOPS[c].level;
};

/** The total level of a recipe's layers. */
const level = (name: Parameters<typeof recipeFor>[0], faction: 'human' | 'alien' | 'crystal'): number => recipeFor(name, faction)!.layers.reduce((n, l) => n + l.gain, 0);

describe('HRN-3: the Hornet\'s look', () => {
  it('HRN-3: a tracked 3D model with a turret carrying two pods, six muzzles three to a side, taking turns left and right', () => {
    const def = UNIT_RIGS.hum_hornet!();
    expect(def.move).toBe('tracked');
    expect(muzzleCount(def)).toBe(6);
    expect(def.shapes.pod).toBeDefined();
    // Both pods and every muzzle hang from the turret, so they turn with it.
    let turret: { kids?: unknown[] } | null = null;
    walk(def.root, (n) => {
      if (n.anim?.k === 'turret') turret = n;
    });
    const kids = ((turret as { kids?: { geo?: string; muzzle?: boolean }[] } | null)?.kids ?? []);
    expect(kids.filter((k) => k.geo === 'pod')).toHaveLength(2);
    expect(kids.filter((k) => k.muzzle)).toHaveLength(6);
    // Three tubes a side, and shot i of a barrage (planShot sends it to muzzle i) alternates sides.
    expect(HORNET_MUZZLES.filter((m) => m[2] > 0)).toHaveLength(3);
    expect(HORNET_MUZZLES.filter((m) => m[2] < 0)).toHaveLength(3);
    HORNET_MUZZLES.forEach((m, i) => expect(Math.sign(m[2]), `muzzle ${i}`).toBe(i % 2 === 0 ? 1 : -1));
    const shot = (i: number): Extract<SimEvent, { t: 'shot' }> => ({ t: 'shot', x: 0, y: 0, tx: FP, ty: 0, weapon: 'rocket', owner: 0, air: false, flight: 6, src: 1, delay: i * 2, volley: i });
    expect([0, 1, 2, 3, 4, 5].map((i) => planShot(shot(i), 'barrage', 50).muzzle)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(planShot(shot(5), 'barrage', 50).delayMs).toBe(500);
  });

  it('HRN-3: drawn longer and lower than the Bulwark Tank', () => {
    const hornet = bounds(UNIT_RIGS.hum_hornet!());
    const tank = bounds(UNIT_RIGS.hum_tank!());
    expect(hornet.x).toBeGreaterThan(tank.x);
    expect(hornet.y).toBeLessThan(tank.y * 0.75);
  });

  it('HRN-3: Aegis style (R3D-35): team-coloured panels, cyan-lit details, no crew colours', () => {
    const def = UNIT_RIGS.hum_hornet!();
    const pieces = Object.values(def.shapes).flatMap((make) => make().pieces);
    expect(pieces.filter((p) => p.paint === 'team').length).toBeGreaterThanOrEqual(4);
    expect(pieces.filter((p) => p.glow && p.paint === 0x6fe2ff).length).toBeGreaterThanOrEqual(3);
    for (const crew of [0xb98a6a, 0x5c6a4e, 0x4a4f58]) expect(pieces.some((p) => p.paint === crew)).toBe(false);
    for (const p of pieces) expect(p.size, 'no slanted rods').toBeUndefined();
  });

  it('HRN-3: its own weapon look: small fast rockets with a flame, a thin smoke trail and a small burst, on a shallow arc', () => {
    expect(UNIT_RIGS.hum_hornet!().weapon).toBe('barrage');
    const L = LOOKS.barrage;
    expect(L.smokeTrail).toBe(true);
    expect(L.thin).toBe(true);
    expect(L.hit).toBe('blast');
    expect(L.arc).toBe(BARRAGE_ARC);
    expect(L.arc).toBeGreaterThan(0);
    expect(L.arc).toBeLessThan(LOOKS.rocket.arc);
    expect(L.arc).toBeLessThan(LOOKS.missile.arc);
    expect(L.width).toBeLessThan(LOOKS.rocket.width);
    expect(BARRAGE_BURST).toBeLessThan(0.32);
    // A thin trail: fewer smoke particles in the air than a launcher's rocket over the same flight.
    const smoke = (look: 'barrage' | 'rocket'): number => {
      const fx = new CombatFx();
      fx.shot(look, new THREE.Vector3(0, 0.3, 0), new THREE.Vector3(5, 0.3, 0), 300, 0);
      let n = 0;
      for (let t = 16; t <= 240; t += 16) {
        fx.update(t, 0.016);
        n = Math.max(n, fx.particleCounts.smoke);
      }
      return n;
    };
    expect(smoke('barrage')).toBeGreaterThan(0);
    expect(smoke('barrage')).toBeLessThanOrEqual(smoke('rocket'));
  });

  it('HRN-3: the classic view has a voxel model (a low wedge with two pods as a turret) that bakes with team colour, longer and flatter than the tank\'s', () => {
    const m = UNIT_MODELS.hum_hornet!();
    const tank = UNIT_MODELS.hum_tank!();
    expect(m.turret).toBeDefined();
    expect(m.hull.sx).toBeGreaterThan(tank.hull.sx);
    expect(m.hull.sz + m.turret!.model.sz).toBeLessThan(tank.hull.sz + tank.turret!.model.sz);
    expect(voxelCount(m.hull)).toBeGreaterThan(100);
    const red = bakeModel(m.hull, { team: 0xff0000, facing: 0, facings: 1 });
    const blue = bakeModel(m.hull, { team: 0x0000ff, facing: 0, facings: 1 });
    expect(Buffer.from(red.pixels).equals(Buffer.from(blue.pixels))).toBe(false);
  });

  it('HRN-3: the classic view draws each rocket from alternating pods, landing apart, on a small arc with a small burst', () => {
    const from = [0, 1, 2, 3, 4, 5].map((i) => barrageOffset2D(i, 0));
    // Looking along +x the pods are either side (y), taking turns.
    from.forEach((o, i) => expect(Math.sign(o.from.y), `rocket ${i}`).toBe(i % 2 === 0 ? 1 : -1));
    const ends = new Set(from.map((o) => `${o.to.x.toFixed(1)},${o.to.y.toFixed(1)}`));
    expect(ends.size).toBe(6);
    for (const o of from) expect(Math.hypot(o.to.x, o.to.y)).toBeLessThan(12);
    expect(BARRAGE_2D.lift).toBeGreaterThan(0);
    expect(BARRAGE_2D.lift).toBeLessThan(18);
    expect(BARRAGE_2D.burst).toBeLessThan(16);
  });
});

describe('HRN-4: the Hornet\'s sound', () => {
  it('HRN-4: its own acknowledgement, a lighter voice than the Bulwark Tank\'s', () => {
    expect(ACK_KINDS).toContain('hum_hornet');
    for (const mode of ['select', 'command'] as const) expect(ackRecipe('hum_hornet', mode)).not.toEqual(ackRecipe('hum_tank', mode));
    const base = (kind: string): number => ackRecipe(kind, 'select')!.layers.find((l) => l.role === 'body')!.freq!;
    expect(base('hum_hornet')).toBeGreaterThan(base('hum_tank'));
  });

  it('HRN-4: a lighter, higher tracked movement sound than the Bulwark Tank\'s, still low and soft (AUD-8)', () => {
    expect(moveClass('hum_hornet')).toBe('lightTrack');
    expect(moveClass('hum_tank')).toBe('vehicle');
    expect(MOVE_LOOPS.lightTrack.filter.f).toBeGreaterThan(MOVE_LOOPS.vehicle.filter.f);
    expect(MOVE_LOOPS.lightTrack.filter.f).toBeLessThanOrEqual(800);
    expect(loud('lightTrack')).toBeLessThan(loud('vehicle'));
    // Higher: more of its energy sits in fast changes (a first difference) than the Bulwark's rumble.
    const bright = (c: 'lightTrack' | 'vehicle'): number => {
      const d = moveLoopSamples(c, 22050);
      let s = 0;
      let diff = 0;
      for (let i = 1; i < d.length; i++) {
        s += d[i]! * d[i]!;
        diff += (d[i]! - d[i - 1]!) ** 2;
      }
      return diff / s;
    };
    expect(bright('lightTrack')).toBeGreaterThan(bright('vehicle'));
  });

  it('HRN-4: a short rocket launch for each rocket, in every palette, each heard as its rocket leaves', () => {
    expect(SHOT_BY_KIND.hum_hornet).toBe('barrage');
    expect(WORLD_SOUNDS).toContain('barrage');
    for (const f of ['human', 'alien', 'crystal'] as const) expect(recipeFor('barrage', f), f).toBeDefined();
    const dur = (name: 'barrage' | 'rocket'): number => Math.max(...recipeFor(name, 'human')!.layers.map((l) => l.at + l.dur));
    expect(dur('barrage')).toBeLessThan(dur('rocket'));
    const who: SoundWho = { kindOf: () => 'hum_hornet', factionOf: () => 'human', boomFaction: () => 'human' };
    const shot: SimEvent = { t: 'shot', x: 0, y: 0, tx: FP, ty: 0, weapon: 'rocket', owner: 0, air: false, flight: 6, src: 1, delay: 4, volley: 2 };
    expect(worldSoundFor(shot, 0, who).name).toBe('barrage');
    // Later rockets wait for their own launch.
    const later = new LaterStarts<number>();
    for (let i = 0; i < 6; i++) later.push(i, i * 100);
    const out: number[] = [];
    later.release(250, (x) => out.push(x));
    expect(out).toEqual([0, 1, 2]);
    later.release(1000, (x) => out.push(x));
    expect(out).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe('HRN-6: the Hornet on the unit sheet', () => {
  it('HRN-6: listed in the Field Mender\'s place among tier 2, a rocket tank that fires on the move', () => {
    const names = unitCards('human').map((c) => c.name);
    expect(names.indexOf('Hornet')).toBe(names.indexOf('Bulwark Tank') + 1);
    expect(names).not.toContain('Field Mender');
    const card = unitCards('human').find((c) => c.kind === 'hum_hornet')!;
    expect(card).toMatchObject({ role: 'Rocket tank', speed: 'Fast', canAttack: true, firesMoving: true, work: null });
    // Firepower counts the whole barrage: six rockets every reload.
    const w = UNIT_DEFS.hum_hornet!.weapon!;
    expect(card.stats.firepower).toBeCloseTo((w.damage * 6 * 20) / w.cooldown, 1);
    const html = factsHtml(card);
    expect(html).toContain(FIRES_MOVING_TEXT);
    expect(html).toContain('Rocket tank');
    expect(factsHtml(unitCards('human').find((c) => c.kind === 'hum_tank')!)).not.toContain(FIRES_MOVING_TEXT);
  });
});

describe('HRN-7: the Field Mender is gone from the views, sounds and controls', () => {
  it('HRN-7: no Mender model, voxel model, sound, ring, cursor, hotkey or help line remains', () => {
    expect(UNIT_RIGS.hum_mender).toBeUndefined();
    expect(UNIT_MODELS.hum_mender).toBeUndefined();
    expect(ACK_KINDS).not.toContain('hum_mender');
    expect(moveClass('hum_mender')).toBeNull();
    expect(WORLD_SOUNDS as readonly string[]).not.toContain('clunk');
    expect(selectedRings('hum_hornet')).toEqual([]);
    expect(existsSync('src/render3d/mender3d.ts')).toBe(false);
    expect(existsSync('src/ui/carrier.ts')).toBe(false);
    const help = JSON.stringify(CONTROLS);
    expect(help).not.toMatch(/Mender|Unload|board/i);
    expect(cursorFor({ mode: 'normal', combatSelected: true, harvesterSelected: false, anySelected: true, hover: 'ownUnit' })).toBe('select');
    for (const f of ['src/game.ts', 'src/ui/hud.ts', 'src/ui/acknowledge.ts', 'src/ui/cursor.ts', 'src/render3d/view3d.ts', 'src/audio/plan.ts']) {
      const src = readFileSync(f, 'utf8');
      expect(src, f).not.toMatch(/'board'|'unload'|u\.cargo|riders|MENDER|hum_mender/);
    }
  });

  it('HRN-7: the Choir still counts as a combat unit for the controls (CTL-6) and keeps its heal ring and sound', () => {
    expect(combatUnitIds([{ id: 1, owner: 0, kind: 'shb_choir' }, { id: 2, owner: 0, kind: 'hum_hauler' }], 0)).toEqual([1]);
    expect(selectedRings('shb_choir')).toHaveLength(1);
    expect(soundFor({ t: 'mend', x: 0, y: 0, owner: 0, id: 1, to: 2, area: true }, 0).name).toBe('weld');
  });
});

describe('DRN-2: repair drones look', () => {
  const ground = (): number => 0;

  it('DRN-2: three per Motor Pool, idle in a ring just above its roof, each in its own place', () => {
    expect(BUILDING_DEFS.hum_factory!.drones!.count).toBe(3);
    const ds = newDrones(10, 10, 1.2, 0);
    expect(ds).toHaveLength(3);
    for (const d of ds) {
      expect(d.y).toBeGreaterThan(1.2);
      expect(d.y).toBeLessThan(1.8);
      expect(Math.hypot(d.x - 10, d.z - 10)).toBeLessThan(1.2);
    }
    expect(new Set(ds.map((d) => `${d.x.toFixed(2)},${d.z.toFixed(2)}`)).size).toBe(3);
  });

  it('DRN-2: each mended unit gets a drone, which keeps it while it is mended and flies home after', () => {
    const ds = newDrones(0, 0, 1, 0);
    assignDrones(ds, [7, 9]);
    expect(ds.map((d) => d.target)).toEqual([7, 9, null]);
    assignDrones(ds, [9, 4, 7]);
    expect(ds.map((d) => d.target)).toEqual([7, 9, 4]);
    assignDrones(ds, [4]);
    expect(ds.map((d) => d.target)).toEqual([null, null, 4]);
  });

  it('DRN-2: a drone flies at a fixed speed, never through the ground, hovers beside its unit facing it, and only then mends', () => {
    const [d] = newDrones(0, 0, 1, 0);
    const goal = mendSpot(6, 0, 0, 0.5, 0.4, 0, 0, 1);
    // Beside the unit, above its top, on the side toward the Motor Pool.
    expect(goal.x).toBeLessThan(6);
    expect(goal.y).toBeGreaterThan(0.5);
    const hill = (x: number): number => (x > 2 && x < 4 ? 1.5 : 0);
    let left = Infinity;
    let px = d!.x;
    for (let i = 0; i < 400 && left > 0; i++) {
      left = stepDrone(d!, goal, 1 / 60, (x) => hill(x), { x: 6, z: 0 });
      expect(Math.hypot(d!.x - px, 0)).toBeLessThanOrEqual((DRONE_SPEED / 60) * 1.0001);
      px = d!.x;
      expect(d!.y).toBeGreaterThanOrEqual(hill(d!.x) + DRONE_CLEAR - 1e-9);
    }
    expect(left).toBeLessThan(DRONE_NEAR);
    expect(Math.cos(d!.yaw)).toBeGreaterThan(0.95); // facing the unit, at +x
    // Home again: it flies back to its place on the roof ring.
    const home = homeSpot(0, 0, 1, 0, 0);
    for (let i = 0; i < 400; i++) stepDrone(d!, home, 1 / 60, ground);
    expect(Math.hypot(d!.x - home.x, d!.y - home.y, d!.z - home.z)).toBeLessThan(1e-6);
  });

  it('DRN-2: an original rounded robot with a team stripe, a glowing eye and arm tip, a soft glow under it; a thin green-blue beam with a few sparks', () => {
    const pieces = droneShape().pieces;
    expect(pieces.some((p) => p.paint === 'team')).toBe(true);
    expect(pieces.filter((p) => p.glow).length).toBeGreaterThanOrEqual(3);
    expect(pieces.some((p) => p.glow && p.paint === REPAIR_COLOR)).toBe(true);
    expect(droneShape().build(0xff0000).lit).not.toBeNull();
    expect(WELD_SPARKS_PER_S).toBeLessThanOrEqual(30);
    // The beam and sparks use the particle pools: no new lights (PERF-5).
    const fx = new CombatFx();
    const lights = fx.root.children.filter((c) => c instanceof THREE.Light).length;
    for (let t = 0; t < 1000; t += 16) fx.repairStream(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.5, 0.3, 0), t, 3);
    fx.update(1000, 0.016);
    expect(fx.root.children.filter((c) => c instanceof THREE.Light).length).toBe(lights);
    expect(fx.particleCounts.glow).toBeGreaterThan(0);
  });

  it('DRN-2: a selected Motor Pool shows its drones\' reach as a green-blue ring, both views; other buildings none', () => {
    const d = BUILDING_DEFS.hum_factory!;
    expect(buildingRings('hum_factory')).toEqual([{ range: d.drones!.range + Math.max(d.w, d.h) / 2, color: MEND_RING }]);
    expect(buildingRings('ali_pit')).toEqual([]);
    expect(buildingRings('hum_barracks')).toEqual([]);
    for (const f of ['src/render3d/view3d.ts', 'src/render/gameView.ts']) expect(readFileSync(f, 'utf8'), f).toContain('buildingRings(');
  });
});

describe('DRN-3: repair drones sound', () => {
  it('DRN-3: a soft whir while they fly, at the units they mend, quieter than any vehicle', () => {
    expect(moveClass(DRONE_SOUND_KIND)).toBe('whir');
    expect(loud('whir')).toBeLessThan(loud('vehicle'));
    expect(loud('whir')).toBeGreaterThan(loud('infantry'));
    const snap = { buildings: [{ id: 1, owner: 0, kind: 'hum_factory', tx: 0, ty: 0, hp: 1, queue: [], repairing: false, rally: null, charge: 0, drones: [5] }], units: [{ id: 5, owner: 0, kind: 'hum_tank', x: 3 * FP, y: 4 * FP, hp: 1, rank: 0, target: -1, dest: null, load: 0 }] } as unknown as Snapshot;
    expect(droneSources(snap)).toEqual([{ kind: DRONE_SOUND_KIND, x: 3 * FP, y: 4 * FP }]);
  });

  it('DRN-3: a quiet Aegis electric crackle with each repair, no louder than the Choir\'s heal', () => {
    const who: SoundWho = { kindOf: () => 'hum_factory', factionOf: (o) => (o === 0 ? 'human' : 'crystal'), boomFaction: () => 'human' };
    // Seen by a third player, so neither is the viewer's own.
    const drone = worldSoundFor({ t: 'mend', x: 0, y: 0, owner: 0, id: 1, to: 2 }, 2, who);
    const choir = worldSoundFor({ t: 'mend', x: 0, y: 0, owner: 1, id: 3, to: 4, area: true }, 2, who);
    expect(drone).toMatchObject({ name: 'weld', faction: 'human' });
    expect(DRONE_MEND_GAIN).toBeLessThan(1);
    expect(drone.gain * level('weld', 'human')).toBeLessThanOrEqual(choir.gain * level('weld', 'crystal'));
    // A crackle: a run of small sharp snaps.
    expect(recipeFor('weld', 'human')!.layers.filter((l) => l.role === 'attack').length).toBeGreaterThanOrEqual(3);
  });
});

describe('DRN-4: repair drones described', () => {
  it('DRN-4: the Motor Pool\'s build tooltip and selection panel say its drones repair up to three units within 5 tiles', () => {
    expect(dronesText('hum_factory')).toBe('Its repair drones mend up to three of your units within 5 tiles');
    expect(buildTitle('hum_factory', [])).toContain(dronesText('hum_factory')!);
    expect(buildTitle('hum_factory', ['Refinery'])).toBe('Requires Refinery');
    expect(dronesText('ali_pit')).toBeNull();
    expect(buildTitle('hum_barracks', [])).not.toContain('drones');
    expect(readFileSync('src/game.ts', 'utf8')).toContain('dronesText(sb.kind)');
  });
});
