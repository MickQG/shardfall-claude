import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { unitDef } from '../../src/data/defs';
import { worldSoundFor, type SoundWho } from '../../src/audio/plan';
import { CRYSTAL_ATTACK, CRYSTAL_ONLY, CRYSTAL_TOP, MOVE_LOOPS, moveClass, moveLoopSamples, recipeFor, type MoveClass } from '../../src/audio/recipes';
import { isPulse, PULSE_2D } from '../../src/render/effects';
import { AURA_PULSE_HIGH, AURA_PULSE_LOW, AURA_PULSE_MS, CRYSTAL_AURA_RING, ringLevel, selectedRings } from '../../src/render/rings';
import { UNIT_MODELS } from '../../src/render/voxel/models';
import { getVoxel, voxelCount } from '../../src/render/voxel/model';
import { bakeModel } from '../../src/render/voxel/bake';
import { CombatFx, LOOKS, PRISM_PINK, shotDuration } from '../../src/render3d/fx3d';
import { muzzleCount, poseRig, rigTree, walk, type RigDef, type RigNode, type RigPose } from '../../src/render3d/rig';
import { CHOIR_BOTTOM, CHOIR_EMITTER, CHOIR_RIM, SHB_FLY } from '../../src/render3d/shardbornUnits';
import { fallbackLook, planShot, type ShotEvent } from '../../src/render3d/shotPlan';
import { PINK } from '../../src/render3d/shardbornPalette';
import { UNIT_RIGS } from '../../src/render3d/units3d';
import { FP, type SimEvent } from '../../src/sim';

const STILL: RigPose = { turret: 0, kick: 0, lunge: 0, pitch: 0, roll: 0, bob: 0, phase: 0, stride: 0, dist: 0, turnRate: 0, time: 0, reach: 0, walker: false };
/** The old healing Choir's triangles (drawn model), measured before round 10 as `triangles` does. */
const OLD_CHOIR_TRIANGLES = 694;

/** The size of a rig as drawn, tiles: every drawn part's built geometry, at the rig's scale. */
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

/** The triangles of a rig's drawn model, each shape counted as often as it is drawn, and its distinct shapes (draw calls). */
function triangles(def: RigDef): { triangles: number; shapes: number } {
  let n = 0;
  const shapes = new Set<string>();
  for (const d of rigTree(def).drawn) {
    n += def.shapes[d.geo]!().build(0xff0000).triangles;
    shapes.add(d.geo);
  }
  return { triangles: n, shapes: shapes.size };
}

const pulse = (i: number, extra: Partial<ShotEvent> = {}): ShotEvent => ({ t: 'shot', x: 0, y: 0, tx: 4 * FP, ty: 0, weapon: 'laser', owner: 1, air: false, flight: 0, src: 100, volley: i, delay: i * 3, ...extra });

describe('SHB-49: the Choir\'s look', () => {
  const def = UNIT_RIGS.shb_choir!();

  it('SHB-49: a flying crystal saucer, far wider than tall, hovering high with a gentle bob and banking (air rig), within the old Choir\'s triangle budget', () => {
    expect(def.move).toBe('air');
    expect(def.fly).toBe(SHB_FLY);
    const size = bounds(def);
    // Wider than tall, both ways across.
    expect(size.x).toBeGreaterThan(3 * size.y);
    expect(size.z).toBeGreaterThan(3 * size.y);
    // Its hull is under a body node, which takes the air rig's bob, pitch and bank.
    expect(def.root.kids?.[0]?.anim?.k).toBe('body');
    expect(def.root.kids?.[0]?.geo).toBe('hull');
    // PERF-7 / PERF-8: no heavier than the healing Choir it replaces, three shapes, few animated parts.
    const t = triangles(def);
    expect(t.triangles).toBeLessThanOrEqual(OLD_CHOIR_TRIANGLES * 1.1);
    expect(t.shapes).toBeLessThanOrEqual(3);
    let animated = 0;
    walk(def.root, (n) => {
      if (n.anim) animated++;
    });
    expect(animated).toBeLessThanOrEqual(3);
  });

  it('SHB-49 SHB-55: crystal style with a team band round the rim, a glowing underside and a pink emitter', () => {
    const hull = def.shapes.hull!().pieces;
    expect(hull.some((p) => p.paint === 'team')).toBe(true);
    const glow = def.shapes.glow!().pieces;
    expect(glow.length).toBeGreaterThan(0);
    expect(glow.every((p) => p.glow)).toBe(true);
    // The team band sits at the rim, the widest point of the saucer.
    const band = new THREE.Box3();
    for (const p of hull.filter((x) => x.paint === 'team')) band.expandByObject(new THREE.Mesh(p.geo));
    expect(band.max.x).toBeGreaterThanOrEqual(CHOIR_RIM);
    expect(def.shapes.emitter!().pieces.some((p) => p.paint === PINK)).toBe(true);
  });

  it('SHB-55: no beak: nothing sticks out past the rim, the saucer is as wide to the front as to the back', () => {
    const tree = rigTree(def);
    for (const d of tree.drawn) {
      const b = def.shapes[d.geo]!().build(0x3fa0ff);
      for (const g of [b.lit, b.glow]) if (g) d.obj.add(new THREE.Mesh(g));
    }
    poseRig(tree, STILL);
    tree.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(tree.root);
    // The rim is the widest point every way round (its team band a little proud of it).
    expect(box.max.x).toBeLessThan(CHOIR_RIM + 0.05);
    expect(Math.abs(box.max.x + box.min.x)).toBeLessThan(0.02);
    expect(Math.abs(box.max.z + box.min.z)).toBeLessThan(0.02);
    // The emitter is small and round, under the middle of the disk.
    const em = new THREE.Box3();
    for (const p of def.shapes.emitter!().pieces) em.expandByObject(new THREE.Mesh(p.geo));
    expect(Math.max(em.max.x, -em.min.x, em.max.z, -em.min.z)).toBeLessThan(0.1);
    expect(em.max.y).toBeLessThanOrEqual(CHOIR_BOTTOM + 0.005);
  });

  it('SHB-55: one muzzle, at the lowest point of a glowing emitter in the middle of the disk\'s underside, wherever its mount turns', () => {
    expect(muzzleCount(def)).toBe(1);
    expect(def.weapon).toBe('crystalPulse');
    // The emitter glows: its crystal and its bead, pink and white-hot.
    const em = def.shapes.emitter!().pieces;
    expect(em.some((p) => p.paint === PINK && p.glow)).toBe(true);
    expect(em.filter((p) => p.glow).length).toBeGreaterThanOrEqual(2);
    const tree = rigTree(def);
    for (const turret of [0, Math.PI / 2, -2]) {
      poseRig(tree, { ...STILL, turret });
      tree.root.updateMatrixWorld(true);
      const at = tree.muzzles[0]!.getWorldPosition(new THREE.Vector3());
      expect(at.distanceTo(new THREE.Vector3(...CHOIR_EMITTER))).toBeLessThan(1e-6);
      // In the middle of the disk, below its underside.
      expect(Math.hypot(at.x, at.z)).toBeLessThan(1e-6);
      expect(at.y).toBeLessThan(CHOIR_BOTTOM);
    }
    // The lowest point of the whole saucer: the pulse comes straight out of the bottom.
    let low = Infinity;
    poseRig(tree, STILL);
    tree.root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    for (const d of tree.drawn) {
      for (const p of def.shapes[d.geo]!().pieces) {
        const pos = p.geo.getAttribute('position');
        for (let i = 0; i < pos.count; i++) low = Math.min(low, v.fromBufferAttribute(pos, i).applyMatrix4(d.obj.matrixWorld).y);
      }
    }
    expect(Math.abs(low - CHOIR_EMITTER[1])).toBeLessThan(1e-3);
    // The mount turns to the target, so each pulse's flash points along its line.
    let mount: RigNode | undefined;
    walk(def.root, (n) => {
      if (n.geo === 'emitter') mount = n;
    });
    expect(mount?.anim?.k).toBe('turret');
    poseRig(tree, { ...STILL, turret: Math.PI / 2 });
    tree.root.updateMatrixWorld(true);
    const dir = new THREE.Vector3().setFromMatrixColumn(tree.muzzles[0]!.matrixWorld, 0).normalize();
    expect(Math.abs(dir.z)).toBeGreaterThan(0.99);
  });

  it('SHB-55: each pulse is drawn from the emitter\'s point straight to its target: the match view starts every shot at its muzzle', () => {
    const view = readFileSync('src/render3d/view3d.ts', 'utf8');
    expect(view).toContain('else muzzle.getWorldPosition(this.v);');
    expect(view).toContain('this.fx.shot(look, this.v, p.to, flight, now, p.e.elite === true, muzzle, p.holdMs);');
    // A pulse bolt runs on a straight line (no arc) from where it starts to where it hits.
    expect(LOOKS.crystalPulse.arc).toBe(0);
  });

  it('SHB-49: each pulse of a burst is planned from the emitter as a pulse bolt, a few ticks after the last; the Lens Array\'s held laser stays a beam', () => {
    const plans = [0, 1, 2, 3].map((i) => planShot(pulse(i), def.weapon, 50));
    plans.forEach((p, i) => {
      expect(p.look).toBe('crystalPulse');
      expect(p.delayMs).toBe(i * 3 * 50);
      expect(p.holdMs).toBeUndefined();
      expect(p.bounce).toBe(false);
    });
    // A Choir out of sight: a laser shot that does not hold is still a pulse; one that holds is the Lens Array's beam.
    expect(planShot(pulse(0), undefined, 50).look).toBe('crystalPulse');
    expect(fallbackLook('laser', false)).toBe('crystalPulse');
    expect(planShot(pulse(0, { hold: 10 }), undefined, 50).look).toBe('lensBeam');
    expect(UNIT_RIGS.shb_lens!().weapon).toBe('lensBeam');
    expect(LOOKS.lensBeam.hold).toBe(true);
    // The weapon is data: a burst of laser pulses that do not channel.
    const w = unitDef('shb_choir').weapon!;
    expect(w.type).toBe('laser');
    expect(w.channel).toBeFalsy();
    expect(w.salvo?.count).toBeGreaterThan(1);
  });

  it('SHB-49: a pulse is a short, bright pink bolt with a white core crossing in a blink, with a small flash where it hits and no smoke', () => {
    const L = LOOKS.crystalPulse;
    expect(L.color).toBe(PRISM_PINK);
    expect(L.core).toBe(true);
    expect(L.crystal).toBe(true);
    expect(L.beam).toBeUndefined();
    expect(L.hold).toBeUndefined();
    expect(L.speed).toBeGreaterThan(LOOKS.armLaser.speed);
    expect(L.len).toBeLessThan(0.6);
    expect(L.intensity).toBeLessThanOrEqual(2.6);
    expect(shotDuration('crystalPulse', 5, 0)).toBeLessThan(120);
    const fx = new CombatFx();
    fx.muzzle('crystalPulse', new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(1, 0, 0), 0);
    fx.shot('crystalPulse', new THREE.Vector3(0, 1.4, 0), new THREE.Vector3(4, 0.3, 0), 0, 0);
    let glow = 0;
    for (let t = 16; t <= 200; t += 16) {
      fx.update(t, 0.016);
      glow = Math.max(glow, fx.particleCounts.glow);
      expect(fx.particleCounts.smoke).toBe(0);
    }
    expect(glow).toBeGreaterThan(0);
    // A small flash: fewer sparks than a big crystal blast.
    expect(glow).toBeLessThan(20);
  });

  it('SHB-49: the classic view has a flat crystal disc with a team-coloured rim, and draws each pulse as a pink bolt', () => {
    const m = UNIT_MODELS.shb_choir!();
    expect(m.hull.sx).toBeGreaterThan(2 * m.hull.sz);
    expect(m.hull.sy).toBeGreaterThan(2 * m.hull.sz);
    expect(voxelCount(m.hull)).toBeGreaterThan(100);
    const red = bakeModel(m.hull, { team: 0xff0000, facing: 0, facings: 1 });
    const blue = bakeModel(m.hull, { team: 0x0000ff, facing: 0, facings: 1 });
    expect(Buffer.from(red.pixels).equals(Buffer.from(blue.pixels))).toBe(false);
    expect(isPulse(pulse(0))).toBe(true);
    expect(isPulse(pulse(0, { hold: 10 }))).toBe(false);
    expect(isPulse(pulse(0, { weapon: 'prism' }))).toBe(false);
    expect(PULSE_2D.color).toBe(0xff7ad9);
    expect(PULSE_2D.ms).toBeLessThan(120);
    expect(readFileSync('src/render/effects.ts', 'utf8')).toContain('if (isPulse(e)) return this.pulseBolt(e, now);');
  });

  it('SHB-55: the classic view\'s Choir has no beak, a glowing pink emitter in the middle of its underside, and its pulses leave from there', () => {
    const m = UNIT_MODELS.shb_choir!().hull;
    // No beak: the model is the same to the front as to the back and side to side, every layer.
    for (let z = 0; z < m.sz; z++) {
      for (let y = 0; y < m.sy; y++) {
        for (let x = 0; x < m.sx; x++) {
          expect(getVoxel(m, x, y, z) !== 0, `${x} ${y} ${z}`).toBe(getVoxel(m, m.sx - 1 - x, y, z) !== 0);
          expect(getVoxel(m, x, y, z) !== 0, `${x} ${y} ${z}`).toBe(getVoxel(m, x, m.sy - 1 - y, z) !== 0);
        }
      }
    }
    // The lowest layer is the emitter: glowing pink, small, in the middle.
    const low: [number, number][] = [];
    for (let y = 0; y < m.sy; y++) for (let x = 0; x < m.sx; x++) if (getVoxel(m, x, y, 0)) low.push([x, y]);
    expect(low.length).toBeGreaterThan(0);
    expect(low.length).toBeLessThanOrEqual(16);
    for (const [x, y] of low) {
      const mat = m.materials[getVoxel(m, x, y, 0) - 1]!;
      expect(mat.color).toBe(PULSE_2D.color);
      expect(mat.glow).toBe(true);
      expect(Math.hypot(x + 0.5 - m.sx / 2, y + 0.5 - m.sy / 2)).toBeLessThan(2);
    }
    // A pulse leaves the middle of that layer: half a voxel up (4 px a layer at the model's scale).
    expect(PULSE_2D.rise).toBe(0.5 * 4 * m.scale);
    const fx = readFileSync('src/render/effects.ts', 'utf8');
    expect(fx).toContain('const aY = a.y - PULSE_2D.rise;');
  });
});

describe('SHB-50: the Choir\'s sound', () => {
  const who: SoundWho = { kindOf: (id) => (id === 100 ? 'shb_choir' : id === 101 ? 'shb_lens' : id === 102 ? 'shb_monolith' : undefined), factionOf: () => 'crystal', boomFaction: () => 'crystal' };

  it('SHB-50: one short, bright crystal laser pulse for each pulse of a burst, each heard as its pulse leaves; the Lens Array keeps its held laser', () => {
    for (let i = 0; i < 4; i++) {
      const s = worldSoundFor(pulse(i) as SimEvent, 1, who);
      expect(s.name).toBe('pulse');
      expect(s.faction).toBe('crystal');
    }
    expect(worldSoundFor(pulse(0, { src: 101, hold: 10 }) as SimEvent, 1, who).name).toBe('lance');
    expect(CRYSTAL_ONLY).toContain('pulse');
    expect(recipeFor('pulse', 'human')).toBeUndefined();
    const r = recipeFor('pulse', 'crystal')!;
    // Short: shorter than the prism beam's tone; bright: its touch higher than any other crystal shot's.
    const length = (x: typeof r): number => Math.max(...x.layers.map((l) => l.at + l.dur));
    expect(length(r)).toBeLessThan(0.15);
    expect(length(r)).toBeLessThan(length(recipeFor('laser', 'crystal')!));
    const touch = (n: Parameters<typeof recipeFor>[0]): number => recipeFor(n, 'crystal')!.layers.find((l) => l.role === 'attack')!.freq!;
    for (const n of ['zap', 'laser', 'lance', 'rail', 'rocket', 'cannon', 'bounce'] as const) expect(touch('pulse'), n).toBeGreaterThan(touch(n));
    // The Shardborn palette's rules (SHB-42): soft attacks, nothing above 1.6 kHz; no louder than the prism beam.
    for (const l of r.layers) {
      expect(Math.min(l.attack ?? 0.004, l.dur / 3)).toBeGreaterThanOrEqual(CRYSTAL_ATTACK);
      expect(Math.max(l.freq ?? 0, l.to ?? 0) * Math.max(...(l.ratios ?? [1]))).toBeLessThanOrEqual(CRYSTAL_TOP);
    }
    const gains = (n: Parameters<typeof recipeFor>[0]): number => recipeFor(n, 'crystal')!.layers.reduce((s, l) => s + l.gain, 0);
    expect(gains('pulse')).toBeLessThanOrEqual(gains('laser'));
  });

  it('SHB-50: an airy hover hum while it flies, its own loop, low and soft as every movement sound (AUD-8)', () => {
    expect(moveClass('shb_choir')).toBe('glassHover');
    const loud = (c: MoveClass): number => {
      const d = moveLoopSamples(c, 22050);
      let s = 0;
      for (const v of d) s += v * v;
      return Math.sqrt(s / d.length) * MOVE_LOOPS[c].level;
    };
    expect(MOVE_LOOPS.glassHover.filter.f).toBeLessThanOrEqual(800);
    expect(loud('glassHover')).toBeLessThan(loud('walker'));
    expect(loud('glassHover')).toBeGreaterThanOrEqual(loud('infantry'));
    const hover = moveLoopSamples('glassHover', 22050);
    const hum = moveLoopSamples('glassHum', 22050);
    expect(hover.some((v, i) => Math.abs(v - hum[i]!) > 0.05)).toBe(true);
    // Seamless: the loop's ends meet.
    expect(Math.abs(hover[0]! - hover[hover.length - 1]!)).toBeLessThan(0.1);
  });

  it('SHB-50: the Monolith\'s heal plays the sound the Choir\'s heal played', () => {
    const s = worldSoundFor({ t: 'mend', x: 0, y: 0, owner: 1, id: 102, to: 101, area: true }, 1, who);
    expect(s.name).toBe('weld');
    expect(s.faction).toBe('crystal');
    expect(s.gain).toBe(0.45);
    expect(unitDef('shb_monolith').repair?.area).toBe(true);
  });
});

describe('SHB-51: the Monolith shows its aura', () => {
  it('SHB-51: selected, the Monolith shows a crystal ring at its 3-tile reach that pulses slowly and faintly; the Choir shows none', () => {
    expect(unitDef('shb_monolith').repair!.range).toBe(3);
    expect(selectedRings('shb_monolith')).toEqual([{ range: 3, color: CRYSTAL_AURA_RING, pulse: true }]);
    expect(selectedRings('shb_choir')).toEqual([]);
    const ring = selectedRings('shb_monolith')[0]!;
    const levels = Array.from({ length: 53 }, (_, i) => ringLevel(ring, (i * AURA_PULSE_MS) / 52));
    expect(Math.min(...levels)).toBeCloseTo(AURA_PULSE_LOW, 6);
    expect(Math.max(...levels)).toBeGreaterThan(AURA_PULSE_HIGH - 0.01);
    // Faint and slow: never full brightness, one swell every couple of seconds, smooth from step to step.
    expect(AURA_PULSE_HIGH).toBeLessThanOrEqual(0.7);
    expect(AURA_PULSE_MS).toBeGreaterThanOrEqual(2000);
    for (let i = 1; i < levels.length; i++) expect(Math.abs(levels[i]! - levels[i - 1]!)).toBeLessThan(0.05);
    // Other rings (a hero's aura) stay steady.
    expect(ringLevel(selectedRings('hum_paladin')[0]!, 1234)).toBe(1);
    // Both views draw the rings at that level.
    expect(readFileSync('src/render3d/view3d.ts', 'utf8')).toContain('multiplyScalar(0.75 * ringLevel(r, t))');
    expect(readFileSync('src/render/gameView.ts', 'utf8')).toContain('alpha: 0.6 * ringLevel(r, vs.time)');
  });

  it('SHB-51: the regrowth glint shows on each unit an area mender mends, keyed on the mend event (the Monolith\'s), not on the Choir', () => {
    const view = readFileSync('src/render3d/view3d.ts', 'utf8');
    expect(view).toContain('if (e.area) {');
    expect(view).not.toContain('shb_choir');
    const fx = new CombatFx();
    fx.regrow(new THREE.Vector3(0, 0.5, 0), 0.5, 0);
    fx.update(16, 0.016);
    expect(fx.particleCounts.glow).toBeGreaterThan(0);
  });
});
