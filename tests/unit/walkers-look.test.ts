import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FP, TICKS_PER_SECOND } from '../../src/sim';
import { unitDef } from '../../src/data/defs';
import { soundFor } from '../../src/audio/plan';
import { ACK_KINDS, ackRecipe, INHARMONIC, moveClass, recipeFor } from '../../src/audio/recipes';
import { UNIT_MODELS } from '../../src/render/voxel/models';
import { chargeDelay, CombatFx, LOOKS, RAIL_CHARGE_MS, RAIL_FADE_MS, shotDuration, WALKER_BURST_MS } from '../../src/render3d/fx3d';
import { bodyPose, gaitPhase, heroHeave, restingMotion, walkerSag, WALKER_SAG_MS, type MotionState } from '../../src/render3d/motion';
import { bodyTurnsToAim, poseRig, rigTree, stepPath, turretReach, walk, type AnimatedNode, type RigDef, type RigPose, type RigTree } from '../../src/render3d/rig';
import { SENTINEL_PITCH, THRESHER_HIP_Y, THRESHER_LEGS, THRESHER_PITCH, UNIT_RIGS } from '../../src/render3d/units3d';
import { topLayer } from '../../src/render/voxel/model';
import { buttonKinds, SCENE_CAST, sceneSlots } from '../../src/render/menuPlan';
import { fitPicture, project, viewDir } from '../../src/render3d/iconFit';
import { PREVIEW_FOV, PREVIEW_PITCH, restFitPoints } from '../../src/render3d/preview3d';

const STILL: RigPose = { turret: 0, kick: 0, lunge: 0, pitch: 0, roll: 0, bob: 0, phase: 0, stride: 0, dist: 0, turnRate: 0, time: 0, reach: 0, walker: true };
const SENTINEL = UNIT_RIGS.hum_sentinel!();
const THRESHER = UNIT_RIGS.ali_thresher!();

/** Ground speed of a kind, tiles per second. */
const speedOf = (kind: string): number => (unitDef(kind).speed * TICKS_PER_SECOND) / FP;

/** Pose a rig as the game does for a unit `dist` tiles along its way; the root moves with it. */
function pose(def: RigDef, t: RigTree, m: MotionState, extra: Partial<RigPose> = {}): void {
  const phase = gaitPhase(m.dist, def.stride ?? 1);
  const b = bodyPose('walker', m, phase, 0, 0, def.walk);
  poseRig(t, { ...STILL, phase, stride: m.stride, dist: m.dist, pitch: b.pitch, roll: b.roll, bob: b.bob, ...extra });
  t.root.position.x = m.dist / (def.scale ?? 1);
  t.root.updateMatrixWorld(true);
}
const walking = (kind: string, dist: number): MotionState => ({ ...restingMotion(), dist, speed: speedOf(kind), stride: 1 });
/** World position in tiles of a point given in a node's own frame. */
const world = (def: RigDef, o: THREE.Object3D, x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z).applyMatrix4(o.matrixWorld).multiplyScalar(def.scale ?? 1);

/** The drawn height of a rig standing still, tiles: the highest point of any drawn part. */
function height(def: RigDef): number {
  const t = rigTree(def);
  poseRig(t, { ...STILL, walker: def.move === 'walker' });
  t.root.updateMatrixWorld(true);
  let top = -Infinity;
  const v = new THREE.Vector3();
  for (const d of t.drawn) {
    for (const p of def.shapes[d.geo]!().pieces) {
      const pos = p.geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) top = Math.max(top, v.fromBufferAttribute(pos, i).applyMatrix4(d.obj.matrixWorld).y);
    }
  }
  return top * (def.scale ?? 1);
}

/** How far a rig standing still spreads from its middle across the ground, tiles: the farthest drawn point. */
function spread(def: RigDef): number {
  const t = rigTree(def);
  poseRig(t, { ...STILL, walker: def.move === 'walker' });
  t.root.updateMatrixWorld(true);
  let far = 0;
  const v = new THREE.Vector3();
  for (const d of t.drawn) {
    for (const p of def.shapes[d.geo]!().pieces) {
      const pos = p.geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        v.fromBufferAttribute(pos, i).applyMatrix4(d.obj.matrixWorld);
        far = Math.max(far, Math.hypot(v.x, v.z));
      }
    }
  }
  return far * (def.scale ?? 1);
}

const paints = (def: RigDef, geo: string) => def.shapes[geo]!().pieces;

describe('the Sentinel (WLK-8)', () => {
  const legs = (t: RigTree): AnimatedNode[] => t.anims.filter((a) => a.anim.k === 'step');
  const sole = (leg: AnimatedNode): THREE.Vector3 => world(SENTINEL, leg.links![1]!, 0, -(leg.anim as { sole: number }).sole, 0);
  const planted = (leg: AnimatedNode, dist: number): boolean => stepPath(gaitPhase(dist, SENTINEL.stride!) + (leg.anim as { phase: number }).phase).lift === 0;

  it('WLK-8: an upright two-legged walker, taller than a Bulwark Tank and clearly smaller than the Paladin', () => {
    expect(SENTINEL.move).toBe('walker');
    const h = height(SENTINEL);
    expect(h).toBeGreaterThan(1.5 * height(UNIT_RIGS.hum_tank!()));
    expect(h).toBeLessThan(0.8 * height(UNIT_RIGS.hum_paladin!()));
    expect(legs(rigTree(SENTINEL))).toHaveLength(2);
    // Taller than it is long: an upright biped, not a hull on legs.
    expect(h).toBeGreaterThan(SENTINEL.radius);
  });

  it("WLK-8: the Sentinel's planted foot slides less than 0.02 tiles over a step and lies flat on the ground; the other lifts and swings forward", () => {
    const t = rigTree(SENTINEL);
    let worst = 0;
    let steps = 0;
    let high = 0;
    const stride = SENTINEL.stride!;
    for (const leg of legs(t)) {
      let first: THREE.Vector3 | null = null;
      for (let d = 0; d < 3 * stride; d += stride / 200) {
        pose(SENTINEL, t, walking('hum_sentinel', d));
        const p = sole(leg);
        if (!planted(leg, d)) {
          if (first) steps++;
          first = null;
          high = Math.max(high, p.y);
          continue;
        }
        first ??= p;
        worst = Math.max(worst, Math.hypot(p.x - first.x, p.z - first.z));
        expect(Math.abs(p.y)).toBeLessThan(0.01);
        const up = new THREE.Vector3().setFromMatrixColumn(leg.links![1]!.matrixWorld, 1).normalize();
        expect(up.y).toBeGreaterThan(0.9999);
      }
    }
    expect(steps).toBeGreaterThanOrEqual(4);
    expect(worst).toBeLessThan(0.02);
    expect(high).toBeGreaterThan(0.08);
  });

  it('WLK-8: its legs are reverse-jointed (thigh, shin, foot), the knee always behind the line from hip to ankle', () => {
    const t = rigTree(SENTINEL);
    for (const leg of legs(t)) {
      const [shin, foot] = leg.links!;
      for (let d = 0; d < SENTINEL.stride!; d += SENTINEL.stride! / 50) {
        pose(SENTINEL, t, walking('hum_sentinel', d));
        const hip = world(SENTINEL, leg.obj);
        const knee = world(SENTINEL, shin!);
        const ankle = world(SENTINEL, foot!);
        const mid = hip.clone().lerp(ankle, (knee.y - hip.y) / (ankle.y - hip.y));
        expect(knee.x).toBeLessThan(mid.x);
      }
    }
  });

  it('WLK-8: the hull bobs gently and smoothly, in time with the distance walked, and stands still when it stops', () => {
    const t = rigTree(SENTINEL);
    const body = t.anims.find((a) => a.anim.k === 'body')!.obj;
    const ys: number[] = [];
    const N = 200;
    for (let i = 0; i <= N; i++) {
      pose(SENTINEL, t, walking('hum_sentinel', (i / N) * SENTINEL.stride!));
      ys.push(world(SENTINEL, body).y);
    }
    const range = Math.max(...ys) - Math.min(...ys);
    expect(range).toBeGreaterThan(0.005);
    expect(range).toBeLessThan(0.035);
    let kink = 0;
    for (let i = 1; i < N; i++) kink = Math.max(kink, Math.abs(ys[i + 1]! - 2 * ys[i]! + ys[i - 1]!));
    expect(kink).toBeLessThan(range * 0.02);
    // The same distance walked gives the same pose; standing, nothing moves.
    const still = bodyPose('walker', { ...restingMotion(), stride: 0 }, 1.3, 500, 0, SENTINEL.walk);
    for (const v of [still.pitch, still.roll, still.bob]) expect(v).toBeCloseTo(0, 12);
    // A heavy stride: well under two steps a second at its full speed.
    expect((2 * speedOf('hum_sentinel')) / SENTINEL.stride!).toBeLessThan(3.2);
  });

  it('WLK-8: a boxy torso with a sensor head and team plates turns all round on the hips while the legs keep to the path (WLK-5)', () => {
    expect(SENTINEL.torso).toBe(true);
    expect(bodyTurnsToAim(SENTINEL)).toBe(false);
    expect(bodyTurnsToAim(UNIT_RIGS.hum_paladin!())).toBe(true);
    expect(turretReach(SENTINEL)).toBe(Infinity);
    // The legs hang from the ground, not from the torso, so turning it never moves a foot.
    const torso = SENTINEL.root.kids![0]!.kids![0]!;
    expect(torso.anim?.k).toBe('turret');
    let legsUnder = 0;
    walk(torso, (n) => {
      if (n.anim?.k === 'step') legsUnder++;
    });
    expect(legsUnder).toBe(0);
    expect(paints(SENTINEL, 'torso').some((p) => p.paint === 'team')).toBe(true);
    expect(paints(SENTINEL, 'torso').some((p) => p.glow)).toBe(true);
    const t = rigTree(SENTINEL);
    const feet = legs(t).map((l) => l.links![1]!);
    poseRig(t, { ...STILL, turret: 0 });
    t.root.updateMatrixWorld(true);
    const at0 = feet.map((f) => world(SENTINEL, f).toArray());
    poseRig(t, { ...STILL, turret: 2.2 });
    t.root.updateMatrixWorld(true);
    expect(feet.map((f) => world(SENTINEL, f).toArray())).toEqual(at0);
    // The muzzle follows the torso all round: a yaw of a points the gun along (cos a, -sin a).
    const yaw = (): number => {
      const d = new THREE.Vector3().setFromMatrixColumn(t.muzzles[0]!.matrixWorld, 0);
      return Math.atan2(-d.z, d.x);
    };
    expect(yaw()).toBeCloseTo(-2.2, 5);
  });

  it('WLK-8: a long rail cannon along one side with glowing coils, pitching a little toward its target, clear of the body (AIM-2)', () => {
    const cannon = paints(SENTINEL, 'cannon');
    expect(cannon.filter((p) => p.glow).length).toBeGreaterThanOrEqual(4);
    expect(SENTINEL.coils!.length).toBe(4);
    const t = rigTree(SENTINEL);
    const pitchAt = (aim: number): number => {
      poseRig(t, { ...STILL, turret: 0.7, aim });
      t.root.updateMatrixWorld(true);
      return Math.asin(new THREE.Vector3().setFromMatrixColumn(t.muzzles[0]!.matrixWorld, 0).normalize().y);
    };
    expect(pitchAt(0.06)).toBeCloseTo(0.06, 5);
    expect(pitchAt(1)).toBeCloseTo(SENTINEL_PITCH.hi, 5);
    expect(pitchAt(-1)).toBeCloseTo(SENTINEL_PITCH.lo, 5);
    expect(SENTINEL_PITCH.hi).toBeLessThanOrEqual(0.2);
    // Along one side of the torso and long: the muzzle stands well out to the side and well ahead of the torso's pivot.
    poseRig(t, STILL);
    t.root.updateMatrixWorld(true);
    const tip = world(SENTINEL, t.muzzles[0]!);
    expect(Math.abs(tip.z)).toBeGreaterThan(0.25);
    expect(tip.x).toBeGreaterThan(0.8);
  });

  it('WLK-8: the classic view draws it as a voxel walker whose torso and cannon turn as a turret', () => {
    const m = UNIT_MODELS.hum_sentinel!();
    expect(m.turret).toBeDefined();
    expect(m.turret!.model.materials.some((x) => x.glow)).toBe(true);
    expect(m.hull.materials.some((x) => x.team)).toBe(true);
  });
});

describe('the Thresher (WLK-9)', () => {
  const legs = (t: RigTree): AnimatedNode[] => t.anims.filter((a) => a.anim.k === 'stalk');
  const tip = (leg: AnimatedNode): THREE.Vector3 => world(THRESHER, leg.links![0]!, (leg.anim as { shin: number }).shin, 0, 0);

  it('WLK-9: a tall, upright tripod: a carapace carried high on three long legs a third of a circle apart, its feet planted close under it', () => {
    const t = rigTree(THRESHER);
    expect(legs(t)).toHaveLength(3);
    const angles = THRESHER_LEGS.map(([a]) => a).sort((a, b) => a - b);
    for (let i = 0; i < 3; i++) expect(Math.abs(((angles[(i + 1) % 3]! - angles[i]! + Math.PI * 4) % (Math.PI * 2)) - (Math.PI * 2) / 3)).toBeLessThan(1e-9);
    poseRig(t, STILL);
    t.root.updateMatrixWorld(true);
    // The carapace rides high: its underside is well above a tank's top.
    const body = t.drawn.find((d) => d.geo === 'body')!;
    let low = Infinity;
    const v = new THREE.Vector3();
    for (const p of paints(THRESHER, 'body')) {
      const pos = p.geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) low = Math.min(low, v.fromBufferAttribute(pos, i).applyMatrix4(body.obj.matrixWorld).y);
    }
    expect(low * THRESHER.scale!).toBeGreaterThan(1.2 * height(UNIT_RIGS.hum_tank!()));
    // A compact stance: each foot stands a little outside the unit's half-tile body, well within 0.7 tiles of its middle.
    const r = unitDef('ali_thresher').radius / FP;
    let reach = 0;
    for (const leg of legs(t)) {
      const foot = Math.hypot(tip(leg).x, tip(leg).z);
      expect(foot).toBeGreaterThan(r);
      expect(foot).toBeLessThan(0.65);
      expect(Math.abs(tip(leg).y)).toBeLessThan(0.02);
      reach = Math.max(reach, foot);
    }
    // Upright: clearly taller than its footprint is wide, in the Sentinel's height class, and far less spread than the Dreadstrider.
    const h = height(THRESHER);
    expect(h).toBeGreaterThan(1.25 * 2 * reach);
    expect(h).toBeGreaterThan(0.95 * height(SENTINEL));
    expect(h).toBeLessThan(1.1 * height(SENTINEL));
    expect(spread(THRESHER)).toBeLessThan(0.5 * spread(UNIT_RIGS.ali_strider!()));
    expect(paints(THRESHER, 'body').some((p) => p.paint === 'team')).toBe(true);
    expect(paints(THRESHER, 'body').some((p) => p.glow)).toBe(true);
  });

  it('WLK-9: two of its three feet are planted at any time, and a planted foot slides less than 0.02 tiles', () => {
    const t = rigTree(THRESHER);
    const stride = THRESHER.stride!;
    const first = new Map<AnimatedNode, THREE.Vector3 | null>();
    let worst = 0;
    let swings = 0;
    let high = 0;
    for (let d = 0; d < 3 * stride; d += stride / 300) {
      pose(THRESHER, t, walking('ali_thresher', d));
      let down = 0;
      for (const leg of legs(t)) {
        const p = tip(leg);
        if (stepPath(gaitPhase(d, stride) + (leg.anim as { phase: number }).phase, THRESHER.walk!.duty).lift === 0) {
          down++;
          expect(Math.abs(p.y)).toBeLessThan(0.01);
          const f = first.get(leg) ?? p;
          first.set(leg, f);
          worst = Math.max(worst, Math.hypot(p.x - f.x, p.z - f.z));
        } else {
          if (first.get(leg)) swings++;
          first.set(leg, null);
          high = Math.max(high, p.y);
        }
      }
      expect(down).toBeGreaterThanOrEqual(2);
    }
    expect(swings).toBeGreaterThanOrEqual(6);
    expect(worst).toBeLessThan(0.02);
    expect(high).toBeGreaterThan(0.1);
  });

  it('WLK-9: one leg swings at a time and the body leans toward the planted pair; its legs stand near upright, each knee bent a little outward', () => {
    const t = rigTree(THRESHER);
    const stride = THRESHER.stride!;
    let leaned = 0;
    for (let d = 0; d < stride; d += stride / 120) {
      const m = walking('ali_thresher', d);
      const phase = gaitPhase(d, stride);
      const lifts = THRESHER_LEGS.map(([, ph]) => stepPath(phase + ph, THRESHER.walk!.duty).lift);
      expect(lifts.filter((l) => l > 0).length).toBeLessThanOrEqual(1);
      const i = lifts.findIndex((l) => l > 0.5);
      if (i >= 0) {
        const b = bodyPose('walker', m, phase, 0, 0, THRESHER.walk);
        // Leaning toward +X pitches the nose down; toward +Z rolls positive.
        const lean = new THREE.Vector2(-b.pitch, b.roll);
        const [a] = THRESHER_LEGS[i]!;
        expect(lean.length()).toBeGreaterThan(0.01);
        expect(lean.dot(new THREE.Vector2(Math.cos(a), Math.sin(a)))).toBeLessThan(0);
        leaned++;
      }
      pose(THRESHER, t, m);
      for (const [k, leg] of legs(t).entries()) {
        const hip = world(THRESHER, leg.obj);
        const knee = world(THRESHER, leg.links![0]!);
        const foot = tip(leg);
        // The knee sits about level with the hip or below it (no high harvestman's knee), high above the ground, and bends
        // out from the line from hip to foot, away from the body.
        expect(knee.y).toBeLessThan(hip.y + 0.05);
        expect(knee.y).toBeGreaterThan(0.6 * hip.y);
        const u = foot.clone().sub(hip).normalize();
        const off = knee.clone().sub(hip);
        off.addScaledVector(u, -off.dot(u));
        const [a] = THRESHER_LEGS[k]!;
        expect(off.x * Math.cos(a) + off.z * Math.sin(a)).toBeGreaterThan(0.05);
        // A modest knee: on a planted leg the shin turns less than a right angle from the thigh (a swinging leg folds more).
        if (lifts[k] === 0) expect(knee.clone().sub(hip).angleTo(foot.clone().sub(knee))).toBeLessThan(Math.PI / 2);
      }
    }
    expect(leaned).toBeGreaterThan(10);
    // Standing, each leg's line from hip to foot is within 20 degrees of upright.
    poseRig(t, STILL);
    t.root.updateMatrixWorld(true);
    for (const leg of legs(t)) {
      const d = tip(leg).sub(world(THRESHER, leg.obj));
      expect(Math.atan2(Math.hypot(d.x, d.z), -d.y)).toBeLessThan((20 * Math.PI) / 180);
    }
  });

  it('WLK-9: its stride suits its long legs: each step is most of a hip height long, about two steps a leg a second at full speed', () => {
    const step = THRESHER.stride! * THRESHER.walk!.duty!;
    expect(step).toBeGreaterThan(0.6 * THRESHER_HIP_Y * THRESHER.scale!);
    expect(step).toBeLessThan(1.0 * THRESHER_HIP_Y * THRESHER.scale!);
    expect(speedOf('ali_thresher') / THRESHER.stride!).toBeLessThan(2.2);
  });

  it('WLK-9: the rail spine is slung beneath the body on a mount that turns all round, pitching a little, its coils glowing', () => {
    expect(THRESHER.torso).toBe(true);
    expect(turretReach(THRESHER)).toBe(Infinity);
    const spine = paints(THRESHER, 'spine');
    expect(spine.filter((p) => p.glow).length).toBeGreaterThanOrEqual(4);
    const t = rigTree(THRESHER);
    poseRig(t, { ...STILL, turret: 1.1, aim: 1 });
    t.root.updateMatrixWorld(true);
    const body = t.drawn.find((d) => d.geo === 'body')!;
    const muzzle = world(THRESHER, t.muzzles[0]!);
    // Beneath the body's middle, and pitched no further than its limit.
    expect(muzzle.y).toBeLessThan(world(THRESHER, body.obj).y);
    const d = new THREE.Vector3().setFromMatrixColumn(t.muzzles[0]!.matrixWorld, 0).normalize();
    expect(Math.asin(d.y)).toBeCloseTo(THRESHER_PITCH.hi, 5);
    expect(Math.atan2(-d.z, d.x)).toBeCloseTo(-1.1, 5);
  });

  it('WLK-9: the rail spine is big and lit enough to read: it hangs low, reaches out past the carapace, and its thick coils glow', () => {
    const t = rigTree(THRESHER);
    poseRig(t, STILL);
    t.root.updateMatrixWorld(true);
    const muzzle = world(THRESHER, t.muzzles[0]!);
    // Well below the body, about two thirds of a hip height up, and its tip out past the carapace's front.
    expect(muzzle.y).toBeLessThan(0.75 * THRESHER_HIP_Y * THRESHER.scale!);
    const body = t.drawn.find((d) => d.geo === 'body')!;
    const v = new THREE.Vector3();
    let front = -Infinity;
    for (const p of paints(THRESHER, 'body')) {
      const pos = p.geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) front = Math.max(front, v.fromBufferAttribute(pos, i).applyMatrix4(body.obj.matrixWorld).x);
    }
    expect(muzzle.x).toBeGreaterThan(front * THRESHER.scale!);
    // At least four coils and a lit sinew, the coils as thick as the barrel's ribs and wider than it.
    const lit = paints(THRESHER, 'spine').filter((p) => p.glow);
    expect(lit.length).toBeGreaterThanOrEqual(5);
    const box = new THREE.Box3();
    const widths = lit.map((p) => box.setFromBufferAttribute(p.geo.getAttribute('position') as THREE.BufferAttribute).getSize(v).y);
    expect(widths.filter((w) => w >= 0.1).length).toBeGreaterThanOrEqual(4);
  });

  it('WLK-9: the classic view draws it as a tall voxel tripod, its feet close in and its body high', () => {
    const m = UNIT_MODELS.ali_thresher!().hull;
    // Its body sits high above the ground in the middle, and the rail spine hangs below it.
    let lowMid = Infinity;
    for (let z = 0; z < m.sz; z++) if (m.cells[(z * m.sy + (m.sy >> 1)) * m.sx + (m.sx >> 1)]) lowMid = Math.min(lowMid, z);
    expect(lowMid).toBeGreaterThan(6);
    // Its feet (the cells on the ground) spread less wide than the model stands tall.
    const xs: number[] = [];
    const ys: number[] = [];
    for (let y = 0; y < m.sy; y++)
      for (let x = 0; x < m.sx; x++)
        if (m.cells[y * m.sx + x]) {
          xs.push(x);
          ys.push(y);
        }
    const wide = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) + 1;
    expect(topLayer(m) + 1).toBeGreaterThan(1.25 * wide);
  });
});

describe('rail shots (WLK-10)', () => {
  it('WLK-10: the walkers fire the rail look: blue-white for the Sentinel, green ichor with a bone spike for the Thresher', () => {
    expect(SENTINEL.weapon).toBe('rail');
    expect(THRESHER.weapon).toBe('railSpike');
    expect(LOOKS.rail.bio).toBeFalsy();
    expect(LOOKS.railSpike.bio).toBe(true);
    expect(LOOKS.railSpike.spike).toBe(true);
    const blue = new THREE.Color(LOOKS.rail.color);
    expect(blue.b).toBeGreaterThan(blue.r);
    const green = new THREE.Color(LOOKS.railSpike.color);
    expect(green.g).toBeGreaterThan(green.r);
    expect(green.g).toBeGreaterThan(green.b);
  });

  it('WLK-10: a short charge glow lights the coils before the streak is drawn; it delays only the drawing', () => {
    expect(chargeDelay('rail')).toBe(RAIL_CHARGE_MS);
    expect(chargeDelay('railSpike')).toBe(RAIL_CHARGE_MS);
    for (const look of ['cannon', 'lance', 'rifle', 'heroCannon'] as const) expect(chargeDelay(look)).toBe(0);
    expect(RAIL_CHARGE_MS).toBeGreaterThan(60);
    expect(RAIL_CHARGE_MS).toBeLessThan(250);
    // Each coil glows, and the muzzle gathers a glow brighter as the shot nears.
    const fx = new CombatFx();
    const at = new THREE.Vector3(2, 1, 2);
    const dir = new THREE.Vector3(1, 0, 0);
    fx.railCharge('rail', at, dir, SENTINEL.coils!.map((c) => c * SENTINEL.scale!), 0.2, 0);
    expect(fx.particleCount).toBe(SENTINEL.coils!.length + 1);
  });

  it('WLK-10: the streak is drawn dead straight from muzzle to target at once, hits at once with a spark burst, and fades over about half a second', () => {
    expect(RAIL_FADE_MS).toBeGreaterThanOrEqual(400);
    expect(RAIL_FADE_MS).toBeLessThanOrEqual(600);
    expect(shotDuration('rail', 8, 0)).toBe(RAIL_FADE_MS);
    for (const look of ['rail', 'railSpike'] as const) {
      const fx = new CombatFx();
      const from = new THREE.Vector3(2, 0.9, 2);
      const to = new THREE.Vector3(9, 0.3, 4);
      fx.shot(look, from, to, 0, 0);
      fx.update(16, 0.016);
      // The burst at the target is there at once: a dozen sparks and more, where a rifle round has not yet arrived.
      expect(fx.particleCount).toBeGreaterThanOrEqual(8);
      const shots = (fx as unknown as { shots: { from: THREE.Vector3; to: THREE.Vector3; rail?: boolean }[] }).shots;
      expect(shots).toHaveLength(1);
      expect(shots[0]!.rail).toBe(true);
      expect(shots[0]!.from.toArray()).toEqual(from.toArray());
      expect(shots[0]!.to.toArray()).toEqual(to.toArray());
      fx.update(RAIL_FADE_MS - 40, 0.016);
      expect(shots).toHaveLength(1);
      fx.update(RAIL_FADE_MS + 20, 0.016);
      expect((fx as unknown as { shots: unknown[] }).shots).toHaveLength(0);
    }
  });

  it('WLK-10: the classic view draws a rail too: a charge glow at the muzzle, then a streak and sparks, its colour by the shooter', async () => {
    const { Effects, RAIL_CHARGE_2D, RAIL_FADE_2D } = await import('../../src/render/effects');
    const shot = { t: 'shot' as const, x: 2 * FP, y: 2 * FP, tx: 8 * FP, ty: 5 * FP, weapon: 'rail', owner: 0, air: false, flight: 0, src: 7 };
    for (const kind of ['hum_sentinel', 'ali_thresher']) {
      const fx = new Effects();
      fx.spawn(shot, 0, (id) => (id === 7 ? kind : undefined));
      // At first only the charge glow shows; the streak and sparks wait for it.
      fx.update(RAIL_CHARGE_2D / 2);
      const shown = (): number => fx.layer.children.filter((c) => c.visible).length;
      expect(shown()).toBe(1);
      fx.update(RAIL_CHARGE_2D + 20);
      expect(shown()).toBeGreaterThan(5);
      fx.update(RAIL_CHARGE_2D + RAIL_FADE_2D + 50);
      expect(fx.layer.children.length).toBe(0);
    }
  });

  it('WLK-10: the walker jolts back with the recoil, sharply, and settles within a second', () => {
    for (const look of ['rail', 'railSpike']) {
      const peak = heroHeave(look, 40);
      expect(peak.pitch).toBeGreaterThan(0.04);
      expect(peak.bob).toBeLessThan(0);
      expect(heroHeave(look, 0).pitch).toBe(0);
      expect(Math.abs(heroHeave(look, 1000).pitch)).toBeLessThan(peak.pitch * 0.05);
      // Smaller than a hero's heave.
      expect(peak.pitch).toBeLessThan(heroHeave('heroCannon', 90).pitch);
    }
    expect(heroHeave('cannon', 40)).toEqual({ pitch: 0, roll: 0, bob: 0 });
  });
});

describe('walker deaths (WLK-11)', () => {
  it('WLK-11: the legs buckle and it drops onto its body before it bursts, throwing out a leg and its gun', () => {
    expect(walkerSag(0)).toBe(0);
    expect(walkerSag(WALKER_SAG_MS)).toBe(1);
    // It sags slowly, then drops: faster at the end than at the start.
    expect(walkerSag(WALKER_SAG_MS * 0.25)).toBeLessThan(0.25);
    expect(WALKER_SAG_MS).toBeLessThanOrEqual(WALKER_BURST_MS);
    for (const [def, gun] of [[SENTINEL, 'cannon'], [THRESHER, 'spine']] as const) {
      expect(def.thrown).toContain(gun);
      expect(def.thrown).toContain('shin');
      // The gun thrown is the one that carries the muzzle.
      const t = rigTree(def);
      const node = t.drawn.find((d) => d.geo === gun)!.obj;
      let carries = false;
      node.traverse((o) => {
        if (t.muzzles.includes(o)) carries = true;
      });
      expect(carries).toBe(true);
    }
    // Buckling lowers the hips: the knees fold as the body sinks.
    const t = rigTree(SENTINEL);
    const leg = t.anims.find((a) => a.anim.k === 'step')!;
    poseRig(t, STILL);
    t.root.updateMatrixWorld(true);
    const bend = (): number => {
      const hip = world(SENTINEL, leg.obj);
      const knee = world(SENTINEL, leg.links![0]!);
      const ankle = world(SENTINEL, leg.links![1]!);
      return knee.clone().sub(hip).normalize().angleTo(ankle.clone().sub(knee).normalize());
    };
    const standing = bend();
    poseRig(t, { ...STILL, bob: -0.3 });
    t.root.updateMatrixWorld(true);
    expect(bend()).toBeGreaterThan(standing + 0.5);
  });

  it("WLK-11: its burst is bigger than a tank's death and smaller than a hero's", () => {
    const at = new THREE.Vector3(5, 0, 5);
    /** The peak particle count and camera shake over a death's first three seconds. */
    const run = (die: (fx: CombatFx) => void): { particles: number; shake: number } => {
      const fx = new CombatFx();
      die(fx);
      let particles = 0;
      let shake = 0;
      for (let t = 0; t <= 3000; t += 20) {
        shake = Math.max(shake, fx.shake);
        fx.update(t, 0.02);
        particles = Math.max(particles, fx.particleCount);
      }
      return { particles, shake };
    };
    const tank = run((fx) => fx.explosion(at.clone().setY(0.2), 0.75, 0));
    for (const organic of [false, true]) {
      const walker = run((fx) => fx.walkerDeath(at, organic, 1.3, 0));
      const hero = run((fx) => fx.heroDeath(at, organic, 1.8, 0));
      expect(walker.particles).toBeGreaterThan(tank.particles);
      expect(walker.particles).toBeLessThan(hero.particles);
      expect(walker.shake).toBeGreaterThan(tank.shake);
      expect(walker.shake).toBeLessThan(hero.shake);
    }
  });
});

describe('walker sounds (WLK-12)', () => {
  it('WLK-12: moving walkers use the walker movement class of heavy, slow footfalls', () => {
    expect(moveClass('hum_sentinel')).toBe('walker');
    expect(moveClass('ali_thresher')).toBe('walker');
  });

  it('WLK-12: a rail shot is a rising charge whine, then a sharp crack: a metallic ring for the Sentinel, a wet snap for the Thresher', () => {
    expect(soundFor({ t: 'shot', x: 0, y: 0, tx: 0, ty: 0, weapon: 'rail', owner: 0, air: false, flight: 0, src: 1 }, 0).name).toBe('rail');
    for (const f of ['human', 'alien'] as const) {
      const r = recipeFor('rail', f)!;
      const whine = r.layers.find((l) => l.src === 'osc' && l.at === 0 && (l.to ?? 0) > (l.freq ?? Infinity));
      expect(whine, f).toBeDefined();
      // The crack comes as the whine ends, with the streak (WLK-10's charge).
      const crack = r.layers.find((l) => l.role === 'attack' && l.at >= whine!.dur - 0.01);
      expect(crack, f).toBeDefined();
      expect(Math.abs(crack!.at - RAIL_CHARGE_MS / 1000)).toBeLessThan(0.02);
    }
    const aegis = recipeFor('rail', 'human')!;
    expect(aegis.layers.some((l) => l.role === 'tail' && l.ratios?.some((x) => (INHARMONIC as readonly number[]).includes(x) && !Number.isInteger(x)))).toBe(true);
    const vrax = recipeFor('rail', 'alien')!;
    expect(vrax.layers.some((l) => l.src === 'noise' && (l.filters?.filter((x) => x.type === 'bandpass').length ?? 0) >= 2 && l.at >= 0.13)).toBe(true);
  });

  it('WLK-12: each walker has its own acknowledgement sound', () => {
    expect(ACK_KINDS).toContain('hum_sentinel');
    expect(ACK_KINDS).toContain('ali_thresher');
    const keys = ACK_KINDS.map((k) => JSON.stringify(ackRecipe(k, 'select')));
    expect(new Set(keys).size).toBe(ACK_KINDS.length);
  });
});

describe('walkers in the menu (WLK-13)', () => {
  it("WLK-13: each walker stands in its faction's main-menu preview scene, clear of its neighbours, and its build picture frames it within the margins", () => {
    for (const [f, kind] of [['human', 'hum_sentinel'], ['alien', 'ali_thresher']] as const) {
      expect(SCENE_CAST[f].others).toContain(kind);
      const slots = sceneSlots(f);
      const me = slots[kind]!;
      // The walker's legs reach about a tile out; no other member of the ring stands within two tiles of it.
      for (const [k, o] of Object.entries(slots)) if (k !== kind) expect(Math.hypot(o.x - me.x, o.z - me.z), k).toBeGreaterThan(2);
      expect(buttonKinds(f)).toContain(kind);
      const pts = restFitPoints(kind);
      const { target, dist } = fitPicture(pts, viewDir(PREVIEW_PITCH), PREVIEW_FOV, 1);
      const q = project(pts, target, viewDir(PREVIEW_PITCH), dist, PREVIEW_FOV, 1);
      const edge = Math.max(...q.flatMap((a) => [Math.abs(a[0]), Math.abs(a[1])]));
      expect((1 - edge) / 2).toBeGreaterThanOrEqual(0.03);
      expect((1 - edge) / 2).toBeLessThanOrEqual(0.09);
    }
  });
});

describe('walker turning (WLK-5)', () => {
  it("WLK-5: in the 3D view a walker's body turns slower than a tank's hull, 3 radians a second, for weight", () => {
    const tank = UNIT_RIGS.hum_tank!().turn ?? 4;
    for (const k of ['hum_sentinel', 'ali_thresher']) {
      const turn = UNIT_RIGS[k]!().turn ?? 4;
      expect(turn).toBeLessThan(tank);
      expect(turn).toBe(3);
    }
  });
});
