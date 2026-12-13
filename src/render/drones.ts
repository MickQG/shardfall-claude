/**
 * The Aegis Motor Pool's repair drones (DRN-2), both views: three small floating repair robots per Motor Pool. Drawing
 * only: the simulation says which units a Motor Pool's drones mend (DRN-1); the views fly them there and back. Pure, so
 * the flight can be tested without a view. Tiles throughout; y is height.
 */

/** How fast a drone flies, tiles a second, and how fast it turns, radians a second. */
export const DRONE_SPEED = 3.2;
export const DRONE_TURN = 6;
/** Idle, the drones circle this far from the Motor Pool's centre, this high above its roof, tiles, turning this fast, radians a second. */
export const DRONE_RING = 0.75;
export const DRONE_IDLE_LIFT = 0.3;
export const DRONE_RING_SPIN = 0.35;
/** Mending, a drone hovers this far above the unit's top and this far beyond its side, tiles. */
export const DRONE_HOVER = 0.22;
export const DRONE_BESIDE = 0.3;
/** It never flies lower than this over the ground, tiles: never through it. */
export const DRONE_CLEAR = 0.3;
/** Within this of its hover spot, its beam plays, tiles. */
export const DRONE_NEAR = 0.35;
/** How far apart, radians, the drones mending one unit spread round it. */
const SPREAD = 1.1;
/** How the drones bob on their glow: height, tiles, and rate, radians a second. */
export const DRONE_BOB = 0.035;
export const DRONE_BOB_RATE = 3.4;

export interface Drone {
  x: number;
  y: number;
  z: number;
  /** Facing, radians in the ground plane (0 along +x, toward +z). */
  yaw: number;
  /** The unit it mends, or null. */
  target: number | null;
  /** Close enough to its unit to mend it: its beam plays. */
  mending: boolean;
}

export interface Spot {
  x: number;
  y: number;
  z: number;
}

/** Where idle drone `slot` (0..2) of a Motor Pool centred on (`cx`, `cz`) with its roof at `roof` hovers at time `t`, ms. */
export function homeSpot(cx: number, cz: number, roof: number, slot: number, t: number): Spot {
  const a = (slot * Math.PI * 2) / 3 + (t / 1000) * DRONE_RING_SPIN;
  return { x: cx + Math.cos(a) * DRONE_RING, y: roof + DRONE_IDLE_LIFT, z: cz + Math.sin(a) * DRONE_RING };
}

/**
 * Where a drone hovers to mend a unit at (`ux`, `uz`) standing on `ground`, `top` high and `radius` wide: beside it on
 * the side toward (`fromX`, `fromZ`) (where the drone comes from), turned by its `nth` place among the drones on that
 * unit so two never share a spot, and a little above its top.
 */
export function mendSpot(ux: number, uz: number, ground: number, top: number, radius: number, fromX: number, fromZ: number, nth: number): Spot {
  const a = Math.atan2(fromZ - uz, fromX - ux) + (nth - 1) * SPREAD;
  const r = radius + DRONE_BESIDE;
  return { x: ux + Math.cos(a) * r, y: ground + top + DRONE_HOVER, z: uz + Math.sin(a) * r };
}

/** Turn `from` toward `to` by at most `max` radians, the short way. */
function turn(from: number, to: number, max: number): number {
  const d = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-max, Math.min(max, d));
}

/**
 * Fly drone `d` toward `goal` for `dt` seconds at DRONE_SPEED, never below DRONE_CLEAR over the ground (`groundAt`), and
 * turn it: toward `face` (the unit it mends) when given, else the way it flies. Returns how far it still is from the goal.
 */
export function stepDrone(d: Drone, goal: Spot, dt: number, groundAt: (x: number, z: number) => number, face?: { x: number; z: number }): number {
  const dx = goal.x - d.x;
  const dy = goal.y - d.y;
  const dz = goal.z - d.z;
  const dist = Math.hypot(dx, dy, dz);
  const step = DRONE_SPEED * dt;
  if (dist <= step) {
    d.x = goal.x;
    d.y = goal.y;
    d.z = goal.z;
  } else {
    d.x += (dx / dist) * step;
    d.y += (dy / dist) * step;
    d.z += (dz / dist) * step;
  }
  d.y = Math.max(d.y, groundAt(d.x, d.z) + DRONE_CLEAR);
  const want = face ? Math.atan2(face.z - d.z, face.x - d.x) : Math.hypot(dx, dz) > 0.05 ? Math.atan2(dz, dx) : d.yaw;
  d.yaw = turn(d.yaw, want, DRONE_TURN * dt);
  return Math.max(0, dist - step);
}

/**
 * Hand the units a Motor Pool's drones mend (`mending`, from the snapshot) to its drones: a drone keeps the unit it
 * already mends while it is still mended; each newly mended unit goes to a free drone; a drone whose unit is no longer
 * mended is freed and flies home.
 */
export function assignDrones(drones: Drone[], mending: readonly number[]): void {
  for (const d of drones) if (d.target !== null && !mending.includes(d.target)) d.target = null;
  for (const u of mending) {
    if (drones.some((d) => d.target === u)) continue;
    const free = drones.find((d) => d.target === null);
    if (free) free.target = u;
  }
}

/** A Motor Pool's three drones, made idle in their places on its roof ring at time `t`, ms. */
export const newDrones = (cx: number, cz: number, roof: number, t: number): Drone[] => [0, 1, 2].map((i) => ({ ...homeSpot(cx, cz, roof, i, t), yaw: 0, target: null, mending: false }));
