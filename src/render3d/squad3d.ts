/**
 * Living squads (R3D-15): render-only movement of each member of a squad around the squad's simulated position. The
 * simulation knows one unit; here every member walks on its own: a loose formation that shifts while marching, short
 * strolls and glances while idle, a firing line with sidesteps and kneeling in combat. Pure apart from mutating the
 * members passed in; randomness is a hash of the unit's seed, so the same squad behaves the same way every run.
 *
 * One squad step serves the match view, the unit sheet's preview and the menu scene (SQD-12): `stepSquad` moves the
 * members, `squadFigure` gives each figure its gait, `squadFootprint` the footprint the formation is spaced by.
 */
import { angleDiff, approach, bodyPose, gaitPhase, restingMotion, stepMotion, turnToward, type MotionState } from './motion';
import { rigBodyFootprint, type RigDef } from './rig';

/** The furthest a member of a squad without a footprint strays from the squad's position, tiles. */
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
  /** The radius of the circle round it, centred where the figure stands, if measured from its points (SQD-9). */
  r?: number;
  /** How far the body reaches from there kneeling (it kneels facing the squad's aim, beside its squadmates). */
  rk?: number;
}

/**
 * The clear gap kept between two figures' footprint circles, tiles (HVY-8, SQD-9). Smaller since round 11 (SQD-14: 0.03
 * before), so figures stand shoulder to shoulder, still with room between their bodies.
 */
export const FIGURE_GAP = 0.02;

/** How far a figure may wander from its formation slot, tiles: the room it has inside its own cell (SQD-9; 0.03 before SQD-14). */
export const CELL = 0.01;

/** Side-by-side spacing of a squad whose figures have no footprint (tests, riflemen of old), tiles. */
const BASE_SPACING = 0.3;

/** The soft push (SQD-9): tiles per second per tile two figures' circles come inside each other, and its top speed. */
const SEP_GAIN = 30;
const SEP_TOP = 2;

/** The squad starts marching above this speed and stops below the lower one, tiles per second (SQD-10). */
export const MARCH_START = 0.2;
export const MARCH_STOP = 0.1;

/** A figure counts as walking (faces its way of travel when idle) above this speed and stops below the lower one. */
const WALK_START = 0.25;
const WALK_STOP = 0.12;

/** The largest fixed offset of a figure's facing from the squad's heading while not firing, radians (SQD-11: 20°). */
export const MAX_FACING_OFFSET = (20 * Math.PI) / 180;

/** A squad as the crowding rule sees it: its members, how many still stand, and each one's footprint (HVY-8, SQD-9). */
export interface Crowd {
  members: readonly Member[];
  alive: number;
  fp: Footprint | null;
}

export interface Member {
  /** World position, tiles. */
  x: number;
  z: number;
  /** Steering velocity, tiles per second (the soft push of SQD-9 comes on top). */
  vx: number;
  vz: number;
  /** Where the member is heading, relative to the squad's position (world axes, this frame), tiles. */
  gx: number;
  gz: number;
  /** The same spot in the formation's own frame (x forward, z right): it turns with the formation. */
  lx: number;
  lz: number;
  /** This frame's soft push away from other figures (SQD-9), tiles per second. */
  px: number;
  pz: number;
  /** When (ms) the member picks a new spot, and how many it has picked. */
  next: number;
  picks: number;
  /** What the squad was doing when the spot was picked: a change of formation picks a new one at once (SQD-10). */
  mode: Mode | '';
  /**
   * The formation slot the member holds, and the squad size and formation direction when slots were last handed out:
   * slots go by where the members stand, so a re-forming squad's figures do not cross through one another (SQD-9).
   */
  slot: number;
  count: number;
  frame: number;
  motion: MotionState;
  /** Facing (world yaw) and where an idle member looks. */
  yaw: number;
  look: number;
  /** Walking on its own (with hysteresis, so its facing does not flicker). */
  walking: boolean;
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
  /** Each member's footprint (HVY-8, SQD-9): the formation spaces them by it, and no two touch. None: rifle spacing. */
  fp?: Footprint | null;
  /** Nearby squads: this squad's members and theirs push each other apart, each taking half (SQD-9). */
  others?: readonly Crowd[];
}

/** A hash of (seed, a, b) in [0, 1). */
export function rand(seed: number, a: number, b: number): number {
  let h = Math.imul(seed | 0, 374761393) ^ Math.imul(a | 0, 668265263) ^ Math.imul((b | 0) + 1, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

export type Mode = 'march' | 'idle' | 'fire';

/**
 * The radius of the circle round a figure's footprint, centred where the figure stands (SQD-9): the figure turns about
 * that point, so whichever way it faces its drawn parts stay inside it. 0 without a footprint.
 */
export function figureRadius(fp: Footprint | null | undefined): number {
  if (!fp) return 0;
  if (fp.r !== undefined) return fp.r;
  const x = Math.max(Math.abs(fp.x0), Math.abs(fp.x1));
  const z = Math.max(Math.abs(fp.z0), Math.abs(fp.z1));
  return Math.hypot(x, z);
}

/**
 * How far apart neighbouring slots of the formation stand (SQD-9, SQD-14): two circles round the body at its drawn size
 * (SQD-13), the gap and both cells' wander room. The circle is the tightest measure that holds whichever way each of two
 * figures turns: both may face anywhere when idle, and turned so their farthest points meet they touch at two radii.
 */
export function spacing(fp: Footprint | null | undefined): number {
  return Math.max(BASE_SPACING, 2 * figureRadius(fp) + FIGURE_GAP + 2 * CELL);
}

/** How far a figure may wander from its slot and stay inside its own cell (SQD-9). */
const cellRoom = (fp: Footprint | null | undefined): number => (spacing(fp) - 2 * figureRadius(fp) - FIGURE_GAP) / 2;

/** The wedge's offset of member `i` in units of the spacing, before centring: rows back, alternating sides. */
const wedgeX = (i: number): number => -0.6 * Math.ceil(i / 2);
const wedgeZ = (i: number): number => (i === 0 ? 0 : (i % 2 ? 1 : -1) * 0.8 * Math.ceil(i / 2));

/**
 * Formation slot of member `i` of `n`, in the squad's own frame (x forward, z right), tiles. Neighbouring slots stand at
 * least `spacing(fp)` apart (SQD-9), so figures wandering inside their own cells never touch, whichever way they face.
 */
export function slot(mode: Mode, i: number, n: number, fp?: Footprint | null): [number, number] {
  if (n <= 1) return [0, 0];
  const s = spacing(fp);
  if (mode === 'fire') {
    // A ragged firing line across the line of fire.
    return [i % 2 ? -0.08 : 0.04, (i - (n - 1) / 2) * s];
  }
  // A loose wedge: the first member leads, the others trail to either side (each a spacing from the one ahead), the
  // whole wedge centred on the squad's spot.
  let mx = 0;
  let mz = 0;
  for (let k = 0; k < n; k++) {
    mx += wedgeX(k) / n;
    mz += wedgeZ(k) / n;
  }
  return [(wedgeX(i) - mx) * s, (wedgeZ(i) - mz) * s];
}

const rotate = (x: number, z: number, yaw: number): [number, number] => [x * Math.cos(yaw) - z * Math.sin(yaw), x * Math.sin(yaw) + z * Math.cos(yaw)];

/** A new member standing at its marching slot. */
export function newMember(f: Pick<SquadFrame, 'x' | 'z' | 'heading' | 'seed'>, i: number, n: number, fp?: Footprint | null): Member {
  const [lx, lz] = slot('march', i, n, fp);
  const [sx, sz] = rotate(lx, lz, f.heading);
  const yaw = f.heading + facingOffset(f.seed, i);
  return { x: f.x + sx, z: f.z + sz, vx: 0, vz: 0, gx: sx, gz: sz, lx, lz, px: 0, pz: 0, next: 0, picks: 0, mode: '', motion: restingMotion(f.heading), yaw, look: yaw, walking: false, crouch: 0, svx: 0, svz: 0, slot: i, count: n, frame: f.heading };
}

/** Whether member `i` of a squad kneels to fire (about half of them do). */
export const kneels = (seed: number, i: number): boolean => rand(seed, i, 977) < 0.5;

/** Member `i`'s own fixed offset from the squad's heading while not firing, radians, within ±20°, sides alternating (SQD-11). */
export const facingOffset = (seed: number, i: number): number => (i % 2 ? 1 : -1) * (0.3 + 0.7 * rand(seed, i, 4242)) * MAX_FACING_OFFSET;

/** The formation a squad keeps this frame (SQD-10): it starts marching only above MARCH_START, stops below MARCH_STOP. */
export function squadMode(prev: Mode | '', speed: number, aiming: boolean): Mode {
  const marching = prev === 'march' ? speed > MARCH_STOP : speed > MARCH_START;
  return marching ? 'march' : aiming ? 'fire' : 'idle';
}

/**
 * Add to `m.px, m.pz` the soft push away from a figure at (bx, bz) whose circle comes within `dmin` of `m` (SQD-9),
 * `share` of it (1 for a squadmate, who is pushed the other way too; half against another squad, which does the same).
 */
function pushFrom(m: Member, bx: number, bz: number, dmin: number, share: number, k: number): void {
  let dx = m.x - bx;
  let dz = m.z - bz;
  const d = Math.hypot(dx, dz);
  if (d >= dmin) return;
  if (d < 1e-6) {
    // Standing on the same point: part along a direction of its own.
    dx = Math.cos(k * 2.39996);
    dz = Math.sin(k * 2.39996);
  } else {
    dx /= d;
    dz /= d;
  }
  const mag = Math.min(SEP_TOP, SEP_GAIN * (dmin - d)) * share;
  m.px += dx * mag;
  m.pz += dz * mag;
}

/** Scratch for handing out slots (squads have at most a handful of members), so a frame allocates nothing. */
const BY_SIDE: number[] = [];
const SLOT_SIDE: number[] = [];
const SIDE_OF: number[] = [];

/**
 * Hand out the formation's slots by where the members stand (SQD-9): from left to right across the formation's
 * direction, the members take the slots from left to right, so nobody walks through a squadmate to reach its spot.
 * Returns whether any member's slot changed.
 */
function assignSlots(members: Member[], n: number, f: SquadFrame, mode: Mode, cs: number, sn: number, fp: Footprint | null): boolean {
  BY_SIDE.length = 0;
  SLOT_SIDE.length = 0;
  for (let i = 0; i < n; i++) {
    const m = members[i]!;
    SIDE_OF[i] = -(m.x - f.x) * sn + (m.z - f.z) * cs;
    BY_SIDE.push(i);
    SLOT_SIDE.push(i);
  }
  const lateral = (k: number): number => slot(mode, k, n, fp)[1] - slot(mode, k, n, fp)[0] * 1e-3;
  BY_SIDE.sort((a, b) => SIDE_OF[a]! - SIDE_OF[b]! || a - b);
  SLOT_SIDE.sort((a, b) => lateral(a) - lateral(b) || a - b);
  let changed = false;
  for (let k = 0; k < n; k++) {
    const m = members[BY_SIDE[k]!]!;
    if (m.slot !== SLOT_SIDE[k]) changed = true;
    m.slot = SLOT_SIDE[k]!;
  }
  return changed;
}

const NO_CROWDS: readonly Crowd[] = [];

/** Advance the standing members one frame. */
export function stepSquad(members: Member[], f: SquadFrame): void {
  const speed = Math.hypot(f.vx, f.vz);
  const n = Math.min(f.alive, members.length);
  if (n <= 0) return;
  const mode = squadMode(members[0]!.mode, speed, f.aiming);
  // Firing lines face the target; formations face the way the squad goes.
  const frame = mode === 'fire' ? f.aim : f.heading;
  const cs = Math.cos(frame);
  const sn = Math.sin(frame);
  const fp = f.fp ?? null;
  const ra = figureRadius(fp);
  const room = cellRoom(fp);
  // A real change of formation (SQD-10): what the squad does, how many stand, or a sharp swing of its direction. Slots
  // are handed out anew by where the members stand; a member whose slot changed picks its new spot at once.
  const lead = members[0]!;
  if (lead.mode !== mode || lead.count !== n || Math.abs(angleDiff(lead.frame, frame)) > 1) {
    const before = lead.mode;
    const changed = assignSlots(members, n, f, mode, cs, sn, fp);
    for (let i = 0; i < n; i++) {
      const m = members[i]!;
      if (changed && before === mode) m.next = 0;
      m.count = n;
      m.frame = frame;
    }
  }
  // The soft push (SQD-9), from where every figure stands at the start of the frame.
  for (let i = 0; i < n; i++) {
    const m = members[i]!;
    m.px = 0;
    m.pz = 0;
    for (let j = 0; j < n; j++) if (j !== i) pushFrom(m, members[j]!.x, members[j]!.z, 2 * ra + FIGURE_GAP, 1, i - j);
    for (const o of f.others ?? NO_CROWDS) {
      // Another squad's figures face their own way: a kneeling figure's braced leg counts, as far as it kneels.
      const rb = figureRadius(o.fp);
      const rbk = o.fp?.rk ?? rb;
      const reach = ra + ((fp?.rk ?? ra) - ra) * m.crouch + FIGURE_GAP;
      const k = Math.min(o.alive, o.members.length);
      for (let j = 0; j < k; j++) {
        const b = o.members[j]!;
        pushFrom(m, b.x, b.z, reach + rb + (rbk - rb) * b.crouch, 0.5, i + j + 7);
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const m = members[i]!;
    const r = (k: number): number => rand(f.seed, i * 31 + k, m.picks);
    if (f.t >= m.next || m.mode !== mode) {
      // A new spot: the member's slot, nudged by an amount that suits what the squad is doing, inside its own cell.
      m.mode = mode;
      const [sx, sz] = slot(mode, m.slot, n, fp);
      // Kneeling riflemen hold their spot; the others sidestep between bursts.
      const holds = mode === 'fire' && kneels(f.seed, i);
      const wander = Math.min(room, mode === 'idle' ? 0.1 : mode === 'fire' ? (holds ? 0.02 : 0.06) : 0.04);
      const a = r(1) * Math.PI * 2;
      const d = Math.sqrt(r(2)) * wander;
      let lx = sx + Math.cos(a) * d;
      let lz = sz + Math.sin(a) * d;
      // Never onto a cliff edge or into water: fall back toward the squad's own spot.
      const wx = lx * cs - lz * sn;
      const wz = lx * sn + lz * cs;
      if (!f.free(f.x + wx, f.z + wz)) [lx, lz] = f.free(f.x + wx * 0.4, f.z + wz * 0.4) ? [lx * 0.4, lz * 0.4] : [0, 0];
      m.lx = lx;
      m.lz = lz;
      m.look = f.heading + facingOffset(f.seed, i) + (r(3) - 0.5) * 2.4;
      const [lo, hi] = mode === 'idle' ? [4500, 9000] : mode === 'fire' ? (holds ? [5000, 9000] : [1800, 3600]) : [1200, 2400];
      m.next = f.t + lo + r(4) * (hi - lo);
      m.picks++;
    }
    // The spot turns with the formation (the squad's heading, or its aim in a firing line).
    m.gx = m.lx * cs - m.lz * sn;
    m.gz = m.lx * sn + m.lz * cs;
    // Steer to the spot, keeping up with the squad and running to catch up when left behind.
    const ex = f.x + m.gx - m.x;
    const ez = f.z + m.gz - m.z;
    const err = Math.hypot(ex, ez);
    if (err > 2) {
      // Far off (the squad jumped, or came out of the fog): appear at the spot.
      m.x += ex;
      m.z += ez;
      m.vx = m.vz = 0;
      m.px = m.pz = 0;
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
      // The cap scales with what keeping pace asks for, so a squad that stops sharply (R3D-10) is still followed exactly,
      // and, beyond a tile from its spot, with how far off it is: a figure crowded out by a neighbouring squad's figures
      // (larger since SQD-13) walks back against their push rather than drifting off until it would have to jump. Within
      // a tile (every change of formation) it keeps its calm pace.
      const top = Math.max(0.4, 2 * (err - 1), speed * 1.35, Math.hypot(px, pz) * 1.35);
      const w = Math.hypot(wx, wz);
      if (w > top) [wx, wz] = [(wx / w) * top, (wz / w) * top];
      if (err < 0.02 && speed < 0.05) [wx, wz] = [0, 0];
      m.vx += (wx - m.vx) * k;
      m.vz += (wz - m.vz) * k;
    }
    m.svx = f.vx;
    m.svz = f.vz;
    // The soft push rides on the steering: figures ease apart, never jump (SQD-9).
    const dx = (m.vx + m.px) * f.dt;
    const dz = (m.vz + m.pz) * f.dt;
    m.x += dx;
    m.z += dz;
    m.motion = stepMotion(m.motion, dx, dz, f.dt, 9);
    m.walking = m.walking ? m.motion.speed > WALK_STOP : m.motion.speed > WALK_START;
    // Firing, every figure faces the squad's aim, so the squad fires one way (SQD-11). Otherwise each faces a little its
    // own way: marching, the squad's heading plus its own offset; idle, its way of travel when strolling, else its glance.
    const want = f.aiming ? f.aim : mode === 'march' ? f.heading + facingOffset(f.seed, i) : m.walking ? m.motion.heading : m.look;
    m.yaw = turnToward(m.yaw, want, (f.aiming ? 9 : mode === 'march' || m.walking ? 6 : 2.5) * f.dt);
    m.crouch = approach(m.crouch, f.aiming && !m.walking && kneels(f.seed, i) && Math.abs(angleDiff(m.yaw, f.aim)) < 0.5 ? 1 : 0, 7, f.dt);
  }
}

/** A figure's gait for the frame (SQD-12): the walk cycle its own travel drives, its body sway, and whether it kneels. */
export interface FigureGait {
  phase: number;
  stride: number;
  dist: number;
  turnRate: number;
  pitch: number;
  roll: number;
  bob: number;
  crouch: number;
}

/**
 * Figure `i`'s gait, posed from its own movement exactly as a match poses it (SQD-12): the walk cycle follows the
 * distance it walked (no sliding), and it stands still when it stops (R3D-10).
 */
export function squadFigure(def: Pick<RigDef, 'move' | 'stride'>, m: Member, i: number, seed: number, t: number): FigureGait {
  const phase = gaitPhase(m.motion.dist, def.stride ?? 1) + i * 1.7 + seed;
  const pose = bodyPose(def.move, m.motion, phase, t, seed + i);
  return { phase, stride: m.motion.stride, dist: m.motion.dist, turnRate: m.motion.turnRate, pitch: pose.pitch, roll: pose.roll, bob: pose.bob, crouch: m.crouch };
}

/** Each squad kind's figure footprint, measured from its model once. */
const FOOTPRINTS = new Map<string, Footprint>();

/**
 * The footprint a squad kind's figures are spaced by (HVY-8, SQD-9: every squad, light or heavy), measured once: its
 * body's, so weapons may brush past each other but bodies never touch.
 */
export function squadFootprint(kind: string, def: RigDef): Footprint {
  let fp = FOOTPRINTS.get(kind);
  if (!fp) {
    fp = rigBodyFootprint(def);
    FOOTPRINTS.set(kind, fp);
  }
  return fp;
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
