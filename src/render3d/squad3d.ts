/**
 * Living squads (R3D-15): render-only movement of each member of a squad around the squad's simulated position. The
 * simulation knows one unit; here every member walks on its own: a loose formation that shifts while marching, short
 * strolls and glances while idle, a firing line with sidesteps and kneeling in combat. Pure apart from mutating the
 * members passed in; randomness is a hash of the unit's seed, so the same squad behaves the same way every run.
 */
import { angleDiff, approach, restingMotion, stepMotion, turnToward, type MotionState } from './motion';

/** The furthest a member strays from the squad's position, tiles. */
export const SQUAD_SPREAD = 0.45;

/**
 * A figure's footprint (HVY-8): the box it covers on the ground in its own frame (x forward, z to its right), tiles, at
 * its drawn scale, over every pose it takes (standing, striding, kneeling, firing). Members keep their footprints apart.
 */
export interface Footprint {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** The clear gap kept between two figures' footprints, tiles (HVY-8). */
export const FIGURE_GAP = 0.03;

/** A squad as the crowding rule sees it: its members, how many still stand, and each one's footprint (HVY-8). */
export interface Crowd {
  members: readonly Member[];
  alive: number;
  fp: Footprint | null;
}

export interface Member {
  /** World position, tiles. */
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Where the member is heading, relative to the squad's position (world axes), tiles. */
  gx: number;
  gz: number;
  /** When (ms) the member picks a new spot, and how many it has picked. */
  next: number;
  picks: number;
  /** What the squad was doing when the spot was picked: a change picks a new one at once. */
  mode: Mode | '';
  motion: MotionState;
  /** Facing (world yaw) and where an idle member looks. */
  yaw: number;
  look: number;
  /** 0 standing, 1 kneeling. */
  crouch: number;
  /** The squad's velocity last frame, to feel it speed up or slow down. */
  svx: number;
  svz: number;
}

export interface SquadFrame {
  /** The squad's (smoothed) position and velocity, tiles and tiles per second. */
  x: number;
  z: number;
  vx: number;
  vz: number;
  heading: number;
  /** Firing at something, and the direction it is in. */
  aiming: boolean;
  aim: number;
  /** Standing members (the first `alive` of the list). */
  alive: number;
  /** Clock, ms, and frame time, s. */
  t: number;
  dt: number;
  seed: number;
  /** Whether a member may stand at a world point (same ground as the squad, not water). */
  free: (x: number, z: number) => boolean;
  /** Each member's footprint (HVY-8): the formation spaces them by it, and no two overlap. None: spaced as riflemen. */
  fp?: Footprint | null;
  /** Nearby squads whose members this squad's members step clear of (HVY-8); they are not moved. */
  others?: readonly Crowd[];
}

/** A hash of (seed, a, b) in [0, 1). */
export function rand(seed: number, a: number, b: number): number {
  let h = Math.imul(seed | 0, 374761393) ^ Math.imul(a | 0, 668265263) ^ Math.imul((b | 0) + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export type Mode = 'march' | 'idle' | 'fire';

/** How far apart side by side two figures with this footprint stand, at least `base` tiles (HVY-8). */
const across = (base: number, fp: Footprint | null | undefined): number => (fp ? Math.max(base, fp.z1 - fp.z0 + FIGURE_GAP * 2) : base);

/** The wedge's lateral offset of member `i`, before centring. */
const wedgeZ = (i: number, w: number): number => (i === 0 ? 0 : (i % 2 ? 1 : -1) * w * Math.ceil(i / 2));

/**
 * Formation slot of member `i` of `n`, in the squad's own frame (x forward, z right), tiles. Members side by side stand
 * at least a footprint's width apart (HVY-8), so bulky figures never stand in one another.
 */
export function slot(mode: Mode, i: number, n: number, fp?: Footprint | null): [number, number] {
  if (n <= 1) return [0, 0];
  if (mode === 'fire') {
    // A ragged firing line across the line of fire.
    const lateral = (i - (n - 1) / 2) * across(0.3, fp);
    return [i % 2 ? -0.08 : 0.04, lateral];
  }
  // A loose wedge: the first member leads, the others trail to either side, the whole wedge centred across the squad's
  // spot (a pair stands either side of it rather than one on it).
  const w = across(0.2, fp);
  let mean = 0;
  for (let k = 0; k < n; k++) mean += wedgeZ(k, w) / n;
  return [i === 0 ? 0.14 : 0.14 - Math.ceil(i / 2) * 0.24, wedgeZ(i, w) - mean];
}

const rotate = (x: number, z: number, yaw: number): [number, number] => [x * Math.cos(yaw) - z * Math.sin(yaw), x * Math.sin(yaw) + z * Math.cos(yaw)];

/** A new member standing at its marching slot. */
export function newMember(f: Pick<SquadFrame, 'x' | 'z' | 'heading' | 'seed'>, i: number, n: number, fp?: Footprint | null): Member {
  const [sx, sz] = rotate(...slot('march', i, n, fp), f.heading);
  return { x: f.x + sx, z: f.z + sz, vx: 0, vz: 0, gx: sx, gz: sz, next: 0, picks: 0, mode: '', motion: restingMotion(f.heading), yaw: f.heading, look: f.heading, crouch: 0, svx: 0, svz: 0 };
}

/** Whether member `i` of a squad kneels to fire (about half of them do). */
export const kneels = (seed: number, i: number): boolean => rand(seed, i, 977) < 0.5;

/** Advance the standing members one frame. */
export function stepSquad(members: Member[], f: SquadFrame): void {
  const speed = Math.hypot(f.vx, f.vz);
  const mode: Mode = speed > 0.15 ? 'march' : f.aiming ? 'fire' : 'idle';
  const n = Math.min(f.alive, members.length);
  // Firing lines face the target; formations face the way the squad goes.
  const frame = mode === 'fire' ? f.aim : f.heading;
  for (let i = 0; i < n; i++) {
    const m = members[i]!;
    const r = (k: number): number => rand(f.seed, i * 31 + k, m.picks);
    if (f.t >= m.next || m.mode !== mode) {
      // A new spot: the member's slot, nudged by an amount that suits what the squad is doing.
      m.mode = mode;
      const [sx, sz] = slot(mode, i, n, f.fp);
      // Kneeling riflemen hold their spot; the others sidestep between bursts.
      const holds = mode === 'fire' && kneels(f.seed, i);
      const wander = mode === 'idle' ? 0.1 : mode === 'fire' ? (holds ? 0.02 : 0.06) : 0.04;
      const a = r(1) * Math.PI * 2;
      const d = Math.sqrt(r(2)) * wander;
      let [gx, gz] = rotate(sx + Math.cos(a) * d, sz + Math.sin(a) * d, frame);
      const len = Math.hypot(gx, gz);
      // A bulky squad's formation may need more room than a rifle squad's: never squeeze it in below its own slots.
      const reach = Math.max(SQUAD_SPREAD, Math.hypot(sx, sz));
      if (len > reach) [gx, gz] = [(gx / len) * reach, (gz / len) * reach];
      // Never onto a cliff edge or into water: fall back toward the squad's own spot.
      if (!f.free(f.x + gx, f.z + gz)) [gx, gz] = f.free(f.x + gx * 0.4, f.z + gz * 0.4) ? [gx * 0.4, gz * 0.4] : [0, 0];
      m.gx = gx;
      m.gz = gz;
      m.look = f.heading + (r(3) - 0.5) * 2.4;
      const [lo, hi] = mode === 'idle' ? [4500, 9000] : mode === 'fire' ? (holds ? [5000, 9000] : [1800, 3600]) : [1200, 2400];
      m.next = f.t + lo + r(4) * (hi - lo);
      m.picks++;
    }
    // Steer to the spot, keeping up with the squad and running to catch up when left behind.
    const ex = f.x + m.gx - m.x;
    const ez = f.z + m.gz - m.z;
    const err = Math.hypot(ex, ez);
    if (err > 2) {
      // Far off (the squad jumped, or came out of the fog): appear at the spot.
      m.x += ex;
      m.z += ez;
      m.vx = m.vz = 0;
    } else {
      const gain = mode === 'idle' ? 1.4 : 3;
      const rate = 4 * gain;
      // Keep pace with the squad (its velocity, and its speeding up or slowing down, which would otherwise carry the
      // member past its spot when the squad stops) and close the gap to the spot.
      // Velocity follows the steering four times faster than the steering closes the gap: critically damped, so a
      // member slows into its spot and never sails past it and comes back.
      const k = 1 - Math.exp(-rate * f.dt);
      // The steering that brings this frame's velocity exactly to the squad's, whatever its last change.
      const px = k > 0 ? m.svx + (f.vx - m.svx) / k : f.vx;
      const pz = k > 0 ? m.svz + (f.vz - m.svz) / k : f.vz;
      let wx = px + ex * gain;
      let wz = pz + ez * gain;
      // The cap scales with what keeping pace asks for, so a squad that stops sharply (R3D-10) is still followed exactly.
      const top = Math.max(0.4, speed * 1.35, Math.hypot(px, pz) * 1.35);
      const w = Math.hypot(wx, wz);
      if (w > top) [wx, wz] = [(wx / w) * top, (wz / w) * top];
      if (err < 0.02 && speed < 0.05) [wx, wz] = [0, 0];
      m.vx += (wx - m.vx) * k;
      m.vz += (wz - m.vz) * k;
    }
    m.svx = f.vx;
    m.svz = f.vz;
    const dx = m.vx * f.dt;
    const dz = m.vz * f.dt;
    m.x += dx;
    m.z += dz;
    m.motion = stepMotion(m.motion, dx, dz, f.dt, 9);
    // Face the target when firing and nearly still, the way of travel when walking, else glance around.
    const still = m.motion.speed < 0.2;
    const want = f.aiming && still ? f.aim : !still ? m.motion.heading : m.look;
    m.yaw = turnToward(m.yaw, want, (f.aiming ? 9 : still ? 2.5 : 8) * f.dt);
    m.crouch = approach(m.crouch, f.aiming && still && kneels(f.seed, i) && Math.abs(angleDiff(m.yaw, f.aim)) < 0.5 ? 1 : 0, 7, f.dt);
  }
  if (f.fp) spaceOut(members, n, f.fp, f.others ?? []);
}

/** The push found by `overlap`, tiles (reused, so a frame allocates nothing). */
const PUSH = { x: 0, z: 0 };

/** One footprint's axes and centre in world axes. */
function frameOf(x: number, z: number, yaw: number, fp: Footprint, out: number[]): number[] {
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const mx = (fp.x0 + fp.x1) / 2;
  const mz = (fp.z0 + fp.z1) / 2;
  out[0] = x + c * mx - s * mz;
  out[1] = z + s * mx + c * mz;
  out[2] = c;
  out[3] = s;
  out[4] = (fp.x1 - fp.x0) / 2;
  out[5] = (fp.z1 - fp.z0) / 2;
  return out;
}
const FA: number[] = [0, 0, 0, 0, 0, 0];
const FB: number[] = [0, 0, 0, 0, 0, 0];

/**
 * Whether two figures' footprints (each at a ground point, facing `yaw`) come within `gap` of each other (HVY-8): if
 * so, the shortest push that moves the second clear of the first is left in `PUSH` and the result is true. Boxes on
 * the ground, tested on their four edge directions (separating axes).
 */
export function overlap(ax: number, az: number, ayaw: number, fa: Footprint, bx: number, bz: number, byaw: number, fb: Footprint, gap = 0): boolean {
  const A = frameOf(ax, az, ayaw, fa, FA);
  const B = frameOf(bx, bz, byaw, fb, FB);
  const dx = B[0]! - A[0]!;
  const dz = B[1]! - A[1]!;
  let best = Infinity;
  for (let k = 0; k < 4; k++) {
    // The axes: each box's forward and its right.
    const F = k < 2 ? A : B;
    const nx = k % 2 === 0 ? F[2]! : -F[3]!;
    const nz = k % 2 === 0 ? F[3]! : F[2]!;
    const ra = A[4]! * Math.abs(A[2]! * nx + A[3]! * nz) + A[5]! * Math.abs(-A[3]! * nx + A[2]! * nz);
    const rb = B[4]! * Math.abs(B[2]! * nx + B[3]! * nz) + B[5]! * Math.abs(-B[3]! * nx + B[2]! * nz);
    const d = dx * nx + dz * nz;
    const o = ra + rb + gap - Math.abs(d);
    if (o <= 0) return false;
    if (o < best) {
      best = o;
      const sign = d < 0 ? -1 : 1;
      PUSH.x = nx * sign * o;
      PUSH.z = nz * sign * o;
    }
  }
  return true;
}

/** Move a member by (px, pz) and stop it walking on into what it was pushed off. */
function shove(m: Member, px: number, pz: number): void {
  m.x += px;
  m.z += pz;
  const len = Math.hypot(px, pz);
  if (len < 1e-9) return;
  const nx = px / len;
  const nz = pz / len;
  const v = m.vx * nx + m.vz * nz;
  if (v < 0) {
    m.vx -= v * nx;
    m.vz -= v * nz;
  }
}

/**
 * Keep figures from standing in one another (HVY-8): members of the squad that overlap (with a small gap) are pushed
 * apart, half each, and a member standing in a nearby squad's figure steps clear of it on its own. A few passes, so a
 * push that crowds a third figure is settled too.
 */
function spaceOut(members: Member[], n: number, fp: Footprint, others: readonly Crowd[]): void {
  for (let pass = 0; pass < 12; pass++) {
    let moved = false;
    for (let i = 0; i < n; i++) {
      const a = members[i]!;
      for (let j = i + 1; j < n; j++) {
        const b = members[j]!;
        if (!overlap(a.x, a.z, a.yaw, fp, b.x, b.z, b.yaw, fp, FIGURE_GAP)) continue;
        const px = PUSH.x / 2;
        const pz = PUSH.z / 2;
        shove(b, px, pz);
        shove(a, -px, -pz);
        moved = true;
      }
      for (const o of others) {
        if (!o.fp) continue;
        const k = Math.min(o.alive, o.members.length);
        for (let j = 0; j < k; j++) {
          const b = o.members[j]!;
          if (!overlap(b.x, b.z, b.yaw, o.fp, a.x, a.z, a.yaw, fp, FIGURE_GAP)) continue;
          shove(a, PUSH.x, PUSH.z);
          moved = true;
        }
      }
    }
    if (!moved) break;
  }
}
