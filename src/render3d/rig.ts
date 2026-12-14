import * as THREE from 'three';
import type { Shape, V3 } from './kit';
import type { WalkStyle } from './motion';

/**
 * A rig is a model split into named, separately moving parts (R3D-3, R3D-10): a tree of nodes, each optionally drawn
 * with one of the model's shapes and optionally animated. Muzzle nodes mark where shots leave the weapon (R3D-9).
 * Forward is +X, up is +Y; one tile is one unit; the origin is the model's ground centre.
 */

export type Axis = 'x' | 'y' | 'z';

export type Anim =
  /** Takes the hull's pitch, roll, bob and lunge; sinks by `drop` when kneeling. `still` ignores the lunge (a hip girdle
   * that a striking creature's legs hang from, R3D-37). */
  | { k: 'body'; drop?: number; level?: boolean; sway?: number; still?: boolean }
  /**
   * A bending limb joint (R3D-37): swings about `axis` with the gait phase by `swing`, and flexes by up to `flex` with the
   * same stride, `lag` radians of gait behind, so knees and elbows bend through the step. On the striking side (`side`)
   * the claw blow takes over: the joint turns by `wind` at the wind-up and by `hit` at contact (AIM-4).
   */
  | { k: 'limb'; axis: Axis; swing: number; phase: number; flex?: number; lag?: number; side?: 1 | -1; wind?: number; hit?: number }
  /** A torso that twists about Y toward the striking side and leans forward about its hips into a claw blow (R3D-37). */
  | { k: 'torso'; twist: number; lean: number; windTwist: number; windLean: number }
  /** Turns toward the aim, relative to the hull; a swivel mount turns at most `max` radians either way (AIM-2). */
  | { k: 'turret'; max?: number }
  /** Recoils backwards along its own -X when firing. */
  | { k: 'barrel'; recoil: number }
  /** Rolls with the distance travelled (axle along Z). */
  | { k: 'wheel'; r: number }
  /** Front wheels: yaw with the hull's turning. */
  | { k: 'steer' }
  /** Legs: swing about `axis` with the gait phase, lifting by `lift` on the forward stroke; kneeling turns the leg by
   * `kneel` and lowers its hip by `drop`. A `carry` leg is hung from a body that lunges but is not its child, and moves forward with it, so the hip stays joined (AIM-4). */
  | { k: 'gait'; axis: Axis; amp: number; phase: number; lift?: number; kneel?: number; drop?: number; ease?: boolean; carry?: boolean }
  /**
   * A jointed leg that plants its foot (HERO-6): the node is the hip and draws the thigh, its first kid (at the knee)
   * the shin, and that kid's first kid (at the ankle) the foot. `knee` is the knee's rest offset from the hip and `ankle`
   * the ankle's from the knee, in the leg's own X-Y plane; `sole` is how far the foot reaches below the ankle. The foot
   * is planted for half the cycle, moving back `reach` either side of its stance (`fore` ahead of the ankle's rest) exactly as fast as the walker travels,
   * then swings forward lifted by `lift`; two-bone IK poses thigh and shin, and the foot stays level. The hip rides up
   * and down with the hull. The node may splay about X; its rest turn about Z is not used.
   */
  | { k: 'step'; carry?: boolean; phase: number; fore?: number; reach: number; lift: number; knee: readonly [number, number]; ankle: readonly [number, number]; sole: number; duty?: number }
  /**
   * A long jointed leg that plants its tip (WLK-9), the same gait as `step` with the IK turned to face the foot: the node is
   * the hip and draws the thigh along its own +X, its first kid (the knee, `thigh` along) draws the shin along +X to the
   * tip, `shin` long. The tip rests at `foot` ([x, z] from the hip, in the body's frame) on the ground and, planted for
   * `duty` of the cycle, moves back along the body's X by `reach` either side of it, exactly as fast as the walker travels;
   * then it swings forward lifted by `lift`. The knee bends away from the line from hip to tip toward the leg's outward
   * direction (the way its tip rests from the hip), so it points out wherever the tip is. The hip rides up and down with
   * the hull.
   */
  | { k: 'stalk'; carry?: boolean; phase: number; duty: number; reach: number; lift: number; foot: readonly [number, number]; thigh: number; shin: number }
  /** A missile pod: tilts its mouth up by `open` radians as the pod opens (HERO-7). */
  | { k: 'pod'; open: number }
  /** Rotors, radar dishes: spin with time. */
  | { k: 'spin'; axis: Axis; rate: number }
  /** Wings: beat with time. */
  | { k: 'flap'; axis: Axis; amp: number; rate: number; phase?: number }
  /** Organic structures: breathe (scale) with time. */
  | { k: 'breathe'; amp: number; rate: number }
  /** Shown only while the unit carries shards. */
  /**
   * Carried shards: a pile that rises from `pivot` (or, `swell`, a belly that swells) with the load (R3D-19). With
   * `grow: [from, to]` a crystal grows out of its own base (the node's origin) as the load goes from `from` to `to`, so
   * crystals sprout one after another and shrink away as it empties (the Tumbler, SHB-2).
   */
  | { k: 'cargo'; pivot?: [number, number, number]; swell?: boolean; slide?: number; grow?: readonly [number, number] }
  /** A tipping bed: raised about the hinge at `pivot` by up to `max` radians while unloading (R3D-19). */
  | { k: 'tip'; pivot: [number, number, number]; max: number }
  /** A sliding hatch on a tipping bed: it slides `travel` along `along` (a unit direction in the bed's frame) and is fully open once the bed's tip reaches `by` of its way (R3D-30). */
  | { k: 'gate'; along: [number, number]; travel: number; by: number }
  /** A cutter drum: turns while mining (R3D-19). */
  | { k: 'drum' }
  /** A hydraulic arm: raised by `up` radians clear of the ground while driving, lowered as `head` goes to 1; `bob` nods it while it chews (R3D-30). */
  | { k: 'arm'; up: number; bob?: number }
  /** A gun cradle: elevated from `lo` to `hi` radians as `elev` goes 0..1 (R3D-32). */
  | { k: 'elev'; lo: number; hi: number }
  /** A gun that pitches toward what it aims at (`RigPose.aim`, radians up), held within `lo`..`hi` radians (SKM-4). */
  | { k: 'aim'; lo: number; hi: number }
  /** Feeding limbs (mandibles, tendrils): swing about `axis` by up to `amp` in a cycle of `rate` rad/s while feeding (R3D-31). */
  | { k: 'feed'; axis: Axis; amp: number; rate: number; phase: number }
  /** A segment or throat that pulses in scale: with each swallow while feeding (`swallow`), in a wave front to back while unloading (`wave`) (R3D-31). */
  | { k: 'pulse'; rate: number; phase: number; swallow?: number; wave?: number }
  /** A belt that carries cleats along its own X (rotated by its rest turn) as the drum turns, wrapping every `pitch` (R3D-30). */
  | { k: 'scroll'; pitch: number; per: number };

export interface RigNode {
  /** Shape key drawn at this node. */
  geo?: string;
  at?: V3;
  rot?: V3;
  anim?: Anim;
  /** A muzzle point: where shots leave (no geometry). */
  muzzle?: boolean;
  /**
   * A muzzle's place in firing order, when the order is not the tree's (the Hornet's two pods take turns, HRN-3):
   * muzzles with an order come first, lowest first; the rest keep the tree's order after them.
   */
  order?: number;
  kids?: RigNode[];
}

/** `hover`: a hull that floats a little above the ground (SKM-4), drawn by its own rig, banking gently. */
export type Locomotion = 'tracked' | 'wheeled' | 'walker' | 'hover' | 'air' | 'static';

/** How a weapon looks when it fires (chosen by the shooter's kind). */
export type WeaponLook = 'rifle' | 'mg' | 'cannon' | 'heroCannon' | 'rocket' | 'howitzer' | 'chaingun' | 'pulse' | 'claw' | 'acid' | 'acidBig' | 'acidBlob' | 'heroAcid' | 'armLaser' | 'missile' | 'barrage' | 'sting' | 'spine' | 'lance' | 'rail' | 'railSpike' | 'prism' | 'lensBeam' | 'focusBeam' | 'shards' | 'shardlets' | 'crystalBlast' | 'crystalPulse';

export interface RigDef {
  shapes: Record<string, () => Shape>;
  root: RigNode;
  move: Locomotion;
  /** Uniform model scale (small units are drawn a little larger so they read at RTS zoom). */
  scale?: number;
  /** Selection ring radius, tiles. */
  radius: number;
  /** Model height for health bars, tiles (before `scale`). */
  height: number;
  /** An aircraft that flies this much higher than the others, tiles (the Shardborn's, SHB-2): the match view and previews add it to their flying height. */
  fly?: number;
  /** Tiles per full gait cycle (walkers). */
  stride?: number;
  /** Hull turn rate, radians per second. */
  turn?: number;
  /** A walker's own hull bob and sway with its steps and how gently its walk starts and stops (HERO-6). */
  walk?: WalkStyle;
  /** Shiny chitin instead of painted metal. */
  organic?: boolean;
  /** The material style (SHB-4): painted metal (Aegis), chitin (Vrax; also what `organic` means) or crystal (Shardborn). */
  style?: RigStyle;
  weapon?: WeaponLook;
  /** A fast ride: how much the body bobs, pitches and rolls at speed (R3D-33). */
  ride?: number;
  /** Smoke and steam vents (buildings), local positions. */
  vents?: readonly V3[];
  /**
   * A walker whose legs keep to its path while only its torso turns to aim, as a tank's turret does (WLK-5): its body faces
   * the way it walks, never its target, so its planted feet stay put.
   */
  torso?: boolean;
  /** Parts a dying walker throws out as it bursts (WLK-11): the first drawn node of each of these shapes. */
  thrown?: readonly string[];
  /**
   * How long each shot charges before it leaves, ms (the Monolith's shards, spec 035; every Shardborn beam, SHB-45): a glow
   * gathers at its muzzle, brighter and brighter, then the shot fires; a salvo charges and fires its muzzles one after
   * another. A held beam charges only as it starts, not while it is held.
   */
  charge?: number;
  /** How big that charge glow is drawn, against the Monolith's (1): small for small units (SHB-45). */
  chargeSize?: number;
  /** How far back along the crystal behind its muzzle the charge glow gathers, tiles before `scale` (default 0.5, the Monolith's blades). */
  chargeLength?: number;
  /** Where a rail's coils sit along its barrel, model units behind the muzzle: they light up as it charges (WLK-10). */
  coils?: readonly number[];
}

/** The factions' three material styles (SHB-4). */
export type RigStyle = 'metal' | 'organic' | 'crystal';

/** A rig's material style: its own `style`, else chitin for an `organic` rig, else painted metal (SHB-4). */
export const rigStyle = (def: RigDef): RigStyle => def.style ?? (def.organic ? 'organic' : 'metal');

/** A table of rigs, each given the crystal style (SHB-4): the Shardborn's style comes with the faction, not with each model. */
export const crystalRigs = (rigs: Readonly<Record<string, () => RigDef>>): Readonly<Record<string, () => RigDef>> =>
  Object.fromEntries(Object.entries(rigs).map(([kind, make]) => [kind, (): RigDef => ({ ...make(), style: 'crystal' })]));

/** How much higher than the usual flying height an aircraft flies, tiles (SHB-2): 0 for all but those that set `fly`. */
export const flyExtra = (def: RigDef): number => (def.move === 'air' ? (def.fly ?? 0) : 0);

/** Whether a unit's whole body turns to face what it shoots (AIM-1): a lone walker does, but not one that aims with its torso (WLK-5). */
export const bodyTurnsToAim = (def: RigDef): boolean => def.move === 'walker' && !def.torso;

/** Every node of a rig, depth first. */
export function walk(n: RigNode, f: (n: RigNode) => void): void {
  f(n);
  for (const k of n.kids ?? []) walk(k, f);
}

/** Muzzle count of a rig. */
export function muzzleCount(def: RigDef): number {
  let n = 0;
  walk(def.root, (x) => {
    if (x.muzzle) n++;
  });
  return n;
}

/** A node of a live rig that is drawn with one of the model's shapes. */
export interface DrawnNode {
  obj: THREE.Object3D;
  geo: string;
  /** Under a cargo node: drawn only while carrying. */
  cargo: boolean;
}

/** An animated node with its rest position and rotation. */
export interface AnimatedNode {
  obj: THREE.Object3D;
  anim: Anim;
  pos: THREE.Vector3;
  rot: THREE.Euler;
  /** A stepping leg's shin and foot (HERO-6), or a stalking leg's shin (WLK-9). */
  links?: readonly THREE.Object3D[];
}

/** A live copy of a rig: plain groups (never added to a scene) whose world matrices place the drawn parts. */
export interface RigTree {
  root: THREE.Group;
  drawn: DrawnNode[];
  anims: AnimatedNode[];
  muzzles: THREE.Object3D[];
}

/** How far a rig's turret can swivel either way, radians: Infinity for a full turret, 0 for none (AIM-1). */
export function turretReach(def: RigDef): number {
  let reach = 0;
  walk(def.root, (n) => {
    if (n.anim?.k === 'turret') reach = Math.max(reach, n.anim.max ?? Infinity);
  });
  return reach;
}

export function rigTree(def: RigDef): RigTree {
  const drawn: DrawnNode[] = [];
  const anims: AnimatedNode[] = [];
  const muzzles: THREE.Object3D[] = [];
  const order = new Map<THREE.Object3D, number>();
  const make = (n: RigNode, cargo: boolean): THREE.Object3D => {
    const o = new THREE.Group();
    if (n.at) o.position.set(...n.at);
    if (n.rot) o.rotation.set(...n.rot);
    const inCargo = cargo || n.anim?.k === 'cargo';
    if (n.geo) drawn.push({ obj: o, geo: n.geo, cargo: inCargo });
    const animated: AnimatedNode | null = n.anim ? { obj: o, anim: n.anim, pos: o.position.clone(), rot: o.rotation.clone() } : null;
    if (animated) anims.push(animated);
    if (n.muzzle) {
      muzzles.push(o);
      order.set(o, n.order ?? Infinity);
    }
    for (const k of n.kids ?? []) o.add(make(k, inCargo));
    if (animated?.anim.k === 'step') {
      const shin = o.children[0]!;
      const foot = shin.children[0]!;
      // The foot turns back by the leg's splay last, so it can sit level whatever the leg does.
      foot.rotation.order = 'ZYX';
      animated.links = [shin, foot];
    }
    if (animated?.anim.k === 'stalk') {
      // The hip turns toward the knee first, then the thigh pitches up or down to it; the shin likewise toward the tip (WLK-9).
      o.rotation.order = 'YZX';
      o.children[0]!.rotation.order = 'YZX';
      animated.links = [o.children[0]!];
    }
    return o;
  };
  const root = make(def.root, false) as THREE.Group;
  // Stable: muzzles of equal order keep the tree's order.
  muzzles.sort((a, b) => order.get(a)! - order.get(b)! || 0);
  freezeStatic(root, anims);
  return { root, drawn, anims, muzzles };
}

/**
 * Nodes that never move against their parent keep the local matrix they were built with (PERF-8): only the root (which the
 * view places), animated nodes and the links an animated leg poses are recomposed each frame. A frozen node still follows
 * its parent, as its world matrix is rebuilt from the parent's. Code that moves a frozen node must thaw it first.
 */
export function freezeStatic(root: THREE.Object3D, anims: readonly AnimatedNode[]): void {
  const moving = new Set<THREE.Object3D>([root]);
  for (const a of anims) {
    moving.add(a.obj);
    for (const l of a.links ?? []) moving.add(l);
  }
  root.traverse((o) => {
    if (moving.has(o)) return;
    o.updateMatrix();
    o.matrixAutoUpdate = false;
  });
}

/** Everything that moves a rig's parts in one frame (R3D-9, R3D-10). Angles in radians, times in ms. */
export interface RigPose {
  /** Turret yaw relative to the hull. */
  turret: number;
  /** Recoil 0..1 (1 = fully back). */
  kick: number;
  /** Melee lunge 0..1. */
  lunge: number;
  /** A claw blow in progress (R3D-37): how far through it, 0..1 (see `strikeWeights`); absent or 0 when none. */
  strike?: number;
  /** Which arm strikes: +1 the right (+Z) arm, -1 the left. */
  strikeSide?: 1 | -1;
  /** Body pitch, roll and lift from the motion model. */
  pitch: number;
  roll: number;
  bob: number;
  /** Gait phase, how far into a stride (0 standing, 1 walking), distance travelled (tiles) and turn rate. */
  phase: number;
  stride: number;
  dist: number;
  turnRate: number;
  /** Clock for rotors, wings and breathing. */
  time: number;
  /** How far a lunge throws the body forward, tiles. */
  reach: number;
  walker: boolean;
  /** Kneeling, 0..1 (squad members firing, R3D-15). */
  crouch?: number;
  /** Total turning of the hull, radians, for the wheels on each side. */
  turned?: number;
  /** How full a harvester is, 0..1 (R3D-19); full when absent. */
  load?: number;
  /** Unloading, 0..1: how far the bed is tipped, or how hard a belly squeezes (R3D-19). */
  tip?: number;
  /** The cutter drum's angle, radians (R3D-19). */
  drum?: number;
  /** How far the missile pods are open, 0..1 (HERO-7). */
  pod?: number;
  /** The harvesting head, 0 raised clear for driving .. 1 lowered onto the ground while mining (R3D-30). */
  head?: number;
  /** How hard a creature is feeding, 0..1: mandibles and tendrils reach and the throat swallows (R3D-31). */
  feed?: number;
  /** Gun elevation, 0 resting in the travel lock .. 1 raised to fire (R3D-32). */
  elev?: number;
  /** How far up toward its target a pitching gun points, radians (negative down; SKM-4). */
  aim?: number;
}

/** Pose every animated node of a rig. Pure apart from writing the nodes' transforms. */
/**
 * Set one rotation axis only when it changes (PERF-1): every write makes three.js rebuild the node's quaternion, and many
 * parts (idle legs, parked turrets) hold still from frame to frame.
 */
/** Scratch for a stalking leg's IK (WLK-9): the tip, then the shin; the knee; the outward pole; the thigh's turn undone. */
const STALK_T = new THREE.Vector3();
const STALK_K = new THREE.Vector3();
const STALK_P = new THREE.Vector3();
const STALK_Q = new THREE.Quaternion();

function turn(obj: THREE.Object3D, axis: 'x' | 'y' | 'z', v: number): void {
  if (obj.rotation[axis] !== v) obj.rotation[axis] = v;
}

/**
 * How high a foot is lifted through its stride, 0..1: up on the forward swing, planted on the back stroke. Eased lifts
 * rise and set down gently (the square of the plain curve), so a heavy walker never jerks at touch-down (HERO-1).
 */
export function footLift(phase: number, ease: boolean): number {
  const up = Math.max(0, Math.cos(phase));
  return ease ? up * up : up;
}

/** 0 to 1 with zero slope at both ends: a walk fades in and out gently rather than at a constant rate (HERO-6). */
export const smoothstep = (x: number): number => {
  const c = Math.max(0, Math.min(1, x));
  return c * c * (3 - 2 * c);
};

/**
 * Where a stepping foot is through its cycle at phase `u` (HERO-6): `fore` from the hip, in units of the leg's reach
 * (+1 front, -1 back), and `lift` 0..1. Planted for `duty` of the cycle (half by default: while cos(u) <= 0), it moves
 * back from +1 to -1 at a constant rate, so it stays put on the ground as the body passes over it; then it swings forward
 * on a curve whose speed matches the stance at both ends (a cubic Hermite), lifting smoothly (sin^2 over the swing, at
 * half duty the eased `footLift`), so it leaves and meets the ground smoothly. A longer `duty` (two thirds for a
 * three-legged walker, WLK-9) shortens the swing, so only one of its feet is ever in the air.
 */
export function stepPath(u: number, duty = 0.5): { fore: number; lift: number } {
  const TAU = Math.PI * 2;
  const swing = 1 - duty;
  // c runs 0..1 over the whole cycle: the swing first (0..swing, centred on u = 0), then the stance.
  const c = ((((u + Math.PI * swing) % TAU) + TAU) % TAU) / TAU;
  if (c >= swing) return { fore: 1 - (2 * (c - swing)) / duty, lift: 0 };
  // Positions -1 and +1, both end slopes the stance's own speed in units of the swing.
  const s = c / swing;
  const m = (-2 * swing) / duty;
  const fore = -4 * s ** 3 + 6 * s ** 2 - 1 + m * (2 * s ** 3 - 3 * s ** 2 + s);
  return { fore, lift: Math.sin(Math.PI * s) ** 2 };
}

/**
 * Two-bone IK in a plane (HERO-6): with the hip at the origin, the knee of a thigh `l1` long and a shin `l2` long that
 * puts the ankle at (`tx`, `ty`), bending back (the knee behind the line from hip to ankle, to -X when the foot hangs
 * below). An ankle out of reach is drawn in to it.
 */
export function kneeFor(l1: number, l2: number, tx: number, ty: number): [number, number] {
  const d = Math.max(Math.abs(l1 - l2) + 1e-6, Math.min(l1 + l2 - 1e-6, Math.hypot(tx, ty)));
  const a = Math.acos(Math.max(-1, Math.min(1, (l1 * l1 + d * d - l2 * l2) / (2 * l1 * d))));
  const th = Math.atan2(ty, tx) - a;
  return [l1 * Math.cos(th), l1 * Math.sin(th)];
}

/** How far front wheels steer either way, radians: clear of the body and mudguards (AIM-2). */
export const MAX_STEER = 0.3;

/** The Gorger's slow side-to-side sway, rad/s (about 2.2 s a roll), and how fast a harvesting head nods while it chews (R3D-30, R3D-31). */
export const SWAY_RATE = 2.9;
export const CHEW_RATE = 9;

/** A feeding limb's reach through its cycle, 0 curled in .. 1 fully out; it grips at the far end, then draws back toward the maw (R3D-31). */
export const feedCycle = (timeMs: number, rate: number, phase: number): number => 0.5 - 0.5 * Math.cos((timeMs / 1000) * rate + phase);

/** The throat's swallow, 0..1, once per cycle as the limbs draw back (R3D-31). */
export const swallowBeat = (timeMs: number, rate: number, phase: number): number => Math.max(0, Math.sin((timeMs / 1000) * rate + phase)) ** 2;

export function poseRig(tree: RigTree, p: RigPose): void {
  for (const a of tree.anims) {
    const an = a.anim;
    const obj = a.obj;
    switch (an.k) {
      case 'body':
        // A level body (the Gorger, R3D-31) never lunges, pitches or bows: it only sways slowly from side to side.
        obj.position.set(a.pos.x + (an.level || an.still ? 0 : p.lunge * p.reach) - p.kick * 0.01, a.pos.y + p.bob - (p.crouch ?? 0) * (an.drop ?? 0), a.pos.z);
        {
          const rx = a.rot.x + p.roll + (an.sway ? an.sway * Math.sin((p.time / 1000) * SWAY_RATE) : 0);
          const rz = an.level ? a.rot.z : a.rot.z + p.pitch - p.kick * (p.walker ? 0 : 0.03) - (an.still ? 0 : p.lunge * 0.15);
          const r = obj.rotation;
          if (r.x !== rx || r.y !== a.rot.y || r.z !== rz) r.set(rx, a.rot.y, rz);
        }
        break;
      case 'turret':
        turn(obj, 'y', a.rot.y - (an.max === undefined ? p.turret : Math.max(-an.max, Math.min(an.max, p.turret))));
        break;
      case 'pod':
        turn(obj, 'z', a.rot.z + an.open * (p.pod ?? 0));
        break;
      case 'barrel':
        obj.position.x = a.pos.x - an.recoil * p.kick;
        break;
      case 'wheel':
        // Each side rolls its own distance: turning on the spot, the inside wheels run backwards (R3D-10).
        turn(obj, 'z', a.rot.z - (p.dist - (p.turned ?? 0) * a.pos.z) / an.r);
        break;
      case 'steer':
        turn(obj, 'y', a.rot.y - Math.max(-MAX_STEER, Math.min(MAX_STEER, p.turnRate * 0.3)));
        break;
      case 'gait': {
        const c = p.crouch ?? 0;
        turn(obj, an.axis, a.rot[an.axis] + Math.sin(p.phase + an.phase) * an.amp * p.stride + c * (an.kneel ?? 0));
        if (an.carry) obj.position.x = a.pos.x + p.lunge * p.reach;
        if (an.lift || an.drop) obj.position.y = a.pos.y + (an.lift ?? 0) * footLift(p.phase + an.phase, !!an.ease) * p.stride - c * (an.drop ?? 0);
        break;
      }
      case 'limb': {
        const [w, h] = an.side !== undefined && p.strikeSide === an.side ? strikeWeights(p.strike ?? 0) : [0, 0];
        // The blow takes the limb over from the gait as it comes on.
        const gait = p.stride * (Math.sin(p.phase + an.phase) * an.swing + (an.flex ? an.flex * (0.5 + 0.5 * Math.sin(p.phase + an.phase + (an.lag ?? 0))) : 0));
        turn(obj, an.axis, a.rot[an.axis] + gait * (1 - Math.min(1, w + h)) + w * (an.wind ?? 0) + h * (an.hit ?? 0));
        break;
      }
      case 'torso': {
        const [w, h] = strikeWeights(p.strike ?? 0);
        const side = p.strikeSide ?? 1;
        turn(obj, 'y', a.rot.y + side * (w * an.windTwist + h * an.twist));
        turn(obj, 'z', a.rot.z - (w * an.windLean + h * an.lean));
        break;
      }
      case 'step': {
        const [shin, foot] = a.links!;
        const e = smoothstep(p.stride);
        const { fore, lift } = stepPath(p.phase + an.phase, an.duty);
        const hipY = a.pos.y + p.bob;
        const splay = a.rot.x;
        // The ankle's target in the leg's plane: under the hip, moved fore and aft, at the height that sets the sole on
        // the ground (or lifted); the plane is tilted by the splay, so heights stretch by 1 / cos(splay).
        const rx = an.knee[0] + an.ankle[0] + (an.fore ?? 0);
        const tx = rx + an.reach * fore * e;
        const ty = -(hipY - an.sole - an.lift * lift * e) / Math.cos(splay);
        const l1 = Math.hypot(an.knee[0], an.knee[1]);
        const l2 = Math.hypot(an.ankle[0], an.ankle[1]);
        const [kx, ky] = kneeFor(l1, l2, tx, ty);
        const thigh = Math.atan2(ky, kx) - Math.atan2(an.knee[1], an.knee[0]);
        const total = Math.atan2(ty - ky, tx - kx) - Math.atan2(an.ankle[1], an.ankle[0]);
        obj.position.y = hipY;
        if (an.carry) obj.position.x = a.pos.x + p.lunge * p.reach;
        turn(obj, 'z', thigh);
        turn(shin!, 'z', total - thigh);
        // Level: undo the leg's swing and its splay.
        const fr = foot!.rotation;
        if (fr.x !== -splay || fr.z !== -total) fr.set(-splay, 0, -total);
        break;
      }
      case 'stalk': {
        const [shin] = a.links!;
        const e = smoothstep(p.stride);
        const { fore, lift } = stepPath(p.phase + an.phase, an.duty);
        const hipY = a.pos.y + p.bob;
        // The tip's target from the hip, in the body's frame: moved fore and aft along X, on the ground or lifted.
        STALK_T.set(an.foot[0] + an.reach * fore * e, -(hipY - an.lift * lift * e), an.foot[1]);
        // Two-bone IK in 3D: the knee bends away from the line from hip to tip toward the leg's own outward direction
        // (where its tip rests), so it keeps pointing out however far the tip moves fore or aft.
        const d = Math.max(Math.abs(an.thigh - an.shin) + 1e-6, Math.min(an.thigh + an.shin - 1e-6, STALK_T.length()));
        const along = (an.thigh * an.thigh + d * d - an.shin * an.shin) / (2 * d);
        const out = Math.sqrt(Math.max(0, an.thigh * an.thigh - along * along));
        STALK_T.normalize();
        STALK_P.set(an.foot[0], 0, an.foot[1]).normalize();
        STALK_P.addScaledVector(STALK_T, -STALK_P.dot(STALK_T)).normalize();
        STALK_K.copy(STALK_T).multiplyScalar(along).addScaledVector(STALK_P, out);
        STALK_T.multiplyScalar(d).sub(STALK_K); // now the shin, knee to tip
        obj.position.y = hipY;
        if (an.carry) obj.position.x = a.pos.x + p.lunge * p.reach;
        // Turn to face the knee (a yaw of a about Y sends +X to (cos a, -sin a) in x and z), then pitch the thigh up to it.
        const yaw = Math.atan2(-STALK_K.z, STALK_K.x);
        const pitch = Math.atan2(STALK_K.y, Math.hypot(STALK_K.x, STALK_K.z));
        const r = obj.rotation;
        if (r.y !== yaw || r.z !== pitch) r.set(0, yaw, pitch);
        // The shin, in the thigh's own frame, turned and pitched the same way.
        STALK_Q.setFromEuler(r).invert();
        STALK_T.applyQuaternion(STALK_Q);
        const sy = Math.atan2(-STALK_T.z, STALK_T.x);
        const sz = Math.atan2(STALK_T.y, Math.hypot(STALK_T.x, STALK_T.z));
        const sr = shin!.rotation;
        if (sr.y !== sy || sr.z !== sz) sr.set(0, sy, sz);
        break;
      }
      case 'tip': {
        // Rotate about the hinge: the node turns by the angle and shifts so the hinge stays put.
        const ang = (p.tip ?? 0) * an.max;
        const [hx, hy] = an.pivot;
        const c = Math.cos(ang);
        const sn = Math.sin(ang);
        turn(obj, 'z', a.rot.z + ang);
        obj.position.set(a.pos.x + hx - (hx * c - hy * sn), a.pos.y + hy - (hx * sn + hy * c), a.pos.z);
        break;
      }
      case 'gate': {
        // Slide along the bed's back, quickly: fully open early in the tip.
        const f = Math.min(1, Math.max(0, (p.tip ?? 0) / an.by)) * an.travel;
        obj.position.set(a.pos.x + an.along[0] * f, a.pos.y + an.along[1] * f, a.pos.z);
        break;
      }
      case 'drum':
        turn(obj, 'z', a.rot.z - (p.drum ?? 0));
        break;
      case 'arm': {
        const h = smoothstep(p.head ?? 0);
        turn(obj, 'z', a.rot.z + an.up * (1 - h) + (an.bob ? an.bob * h * Math.sin((p.time / 1000) * CHEW_RATE) : 0));
        break;
      }
      case 'elev':
        turn(obj, 'z', a.rot.z + an.lo + (an.hi - an.lo) * smoothstep(p.elev ?? 0));
        break;
      case 'aim':
        turn(obj, 'z', a.rot.z + Math.max(an.lo, Math.min(an.hi, p.aim ?? 0)));
        break;
      case 'feed': {
        const f = Math.max(0, Math.min(1, p.feed ?? 0));
        turn(obj, an.axis, a.rot[an.axis] + an.amp * f * feedCycle(p.time, an.rate, an.phase));
        break;
      }
      case 'pulse': {
        const f = Math.max(0, Math.min(1, p.feed ?? 0));
        const sw = an.swallow ? an.swallow * f * swallowBeat(p.time, an.rate, an.phase) : 0;
        const wv = an.wave ? an.wave * (p.tip ?? 0) * Math.max(0, Math.sin((p.time / 1000) * an.rate - an.phase)) : 0;
        const sc = 1 + sw + wv;
        if (obj.scale.x !== sc) obj.scale.setScalar(sc);
        break;
      }
      case 'scroll': {
        const d = ((((p.drum ?? 0) * an.per) % an.pitch) + an.pitch) % an.pitch;
        obj.position.set(a.pos.x + d * Math.cos(a.rot.z), a.pos.y + d * Math.sin(a.rot.z), a.pos.z);
        break;
      }
      case 'spin':
        obj.rotation[an.axis] = a.rot[an.axis] + ((an.rate * p.time) / 1000) % (Math.PI * 2);
        break;
      case 'flap':
        obj.rotation[an.axis] = a.rot[an.axis] + an.amp * Math.sin((an.rate * p.time) / 1000 + (an.phase ?? 0));
        break;
      case 'breathe':
        obj.scale.setScalar(1 + an.amp * Math.sin((an.rate * p.time) / 1000));
        break;
      case 'cargo': {
        const f = Math.max(0, Math.min(1, p.load ?? 1));
        if (an.grow) {
          const g = cargoGrow(f, an.grow);
          obj.scale.setScalar(Math.max(1e-3, g));
          obj.position.copy(a.pos);
          break;
        }
        const [px, py, pz] = an.pivot ?? [0, 0, 0];
        // A belly squeezes rhythmically while it empties.
        const squeeze = an.swell ? 1 - 0.12 * (p.tip ?? 0) * Math.max(0, Math.sin(p.time * 0.012)) : 1;
        const sxz = (an.swell ? 0.55 + 0.45 * f : 0.7 + 0.3 * f) * squeeze;
        const sy = an.swell ? sxz : 0.15 + 0.85 * f;
        obj.scale.set(sxz, sy, sxz);
        // A tipped bed's load slides toward its low end (the rear, -X in the bed's frame) as it empties (R3D-30).
        const slide = an.slide ? -an.slide * (1 - f) * (p.tip ?? 0) : 0;
        obj.position.set(a.pos.x + px * (1 - sxz) + slide, a.pos.y + py * (1 - sy), a.pos.z + pz * (1 - sxz));
        break;
      }
    }
  }
}

/** How far grown (0..1) a crystal is that grows between loads `range[0]` and `range[1]`, at a load `f` 0..1 (SHB-2). */
export function cargoGrow(f: number, range: readonly [number, number]): number {
  const k = Math.max(0, Math.min(1, (f - range[0]) / Math.max(1e-6, range[1] - range[0])));
  return k * k * (3 - 2 * k);
}

/** How long a claw blow takes, ms, and how far through it the contact is (R3D-37): the claws land 128 ms after the shot, as the lunge peaked. */
export const STRIKE_MS = 320;
export const STRIKE_HIT = 0.4;

/** How far through a claw blow (0..1, `RigPose.strike`) a unit is `sinceMs` after its shot; 0 when none is under way. */
export const strikeAfter = (sinceMs: number): number => (sinceMs > 0 && sinceMs < STRIKE_MS ? sinceMs / STRIKE_MS : 0);

/** Which arm throws the `n`th blow (1, 2, 3...): the right (+Z) arm and the left alternate, starting with the right (R3D-37). */
export const strikeSideOf = (n: number): 1 | -1 => (n % 2 ? 1 : -1);

/**
 * The blow's two key poses and how much of each applies at `t` (0..1) through it: [wind-up, contact]. The arm rises to the
 * wind-up (eased), slams from it to the contact at STRIKE_HIT (accelerating), then eases back to rest. Both are zero at
 * the ends, so a unit not striking stands in its normal pose.
 */
export function strikeWeights(t: number): [number, number] {
  if (!(t > 0 && t < 1)) return [0, 0];
  if (t < 0.2) return [smoothstep(t / 0.2), 0];
  if (t < STRIKE_HIT) {
    const u = ((t - 0.2) / (STRIKE_HIT - 0.2)) ** 2;
    return [1 - u, u];
  }
  return [0, 1 - smoothstep((t - STRIKE_HIT) / (1 - STRIKE_HIT))];
}

/** Recoil over time since a shot: snaps back within 40 ms, then eases out. */
export const recoil = (sinceMs: number): number => (sinceMs < 0 ? 0 : sinceMs < 40 ? sinceMs / 40 : Math.exp(-(sinceMs - 40) / 110));

/**
 * A squad figure's footprint (HVY-8): the box its drawn parts cover on the ground, in its own frame (x forward, z to its
 * right), tiles at its scale, over every pose a squad member takes: standing, through a full stride, kneeling, firing,
 * and a floating figure's plates swaying and turning over a few seconds. Builds the shapes; call once per kind.
 */
export function rigFootprint(def: RigDef): { x0: number; x1: number; z0: number; z1: number } {
  const tree = rigTree(def);
  const pts = tree.drawn.map((d) => {
    const out: THREE.Vector3[] = [];
    for (const p of def.shapes[d.geo]!().pieces) {
      const pos = p.geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i));
    }
    return out;
  });
  const walker = def.move === 'walker';
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  // Standing, striding and kneeling, and half-way between (a figure kneels as it stops), leaning with its walk.
  for (const [crouch, stride] of [[0, 0], [0, 1], [0.5, 0.5], [1, 0], [1, 0.5]] as const) {
    for (let k = 0; k < 16; k++) {
      const lean = (k % 3) - 1;
      poseRig(tree, { turret: 0, kick: k % 4 === 0 ? 1 : 0, lunge: 0, pitch: 0.04 * lean, roll: 0.012 * lean, bob: 0, phase: (k * Math.PI) / 8, stride, dist: k * 0.1, turnRate: 0, time: k * 311, reach: 0, walker, crouch });
      tree.root.updateMatrixWorld(true);
      tree.drawn.forEach((d, i) => {
        for (const p of pts[i]!) box.expandByPoint(v.copy(p).applyMatrix4(d.obj.matrixWorld));
      });
    }
  }
  const s = def.scale ?? 1;
  return { x0: box.min.x * s, x1: box.max.x * s, z0: box.min.z * s, z1: box.max.z * s };
}

/** How close to a barrel's line a point of a figure's shape counts as the barrel, model units (SQD-9). */
export const BARREL_TUBE = 0.045;

/**
 * Which drawn parts of a figure are its weapon (SQD-9): a part that carries a muzzle, unless it is the figure's main
 * part (the one with the most points, where a rifle is built into the soldier's body). `pts` are each part's points.
 */
export function weaponParts(tree: RigTree, pts: readonly (readonly THREE.Vector3[])[]): boolean[] {
  let main = 0;
  pts.forEach((p, i) => {
    if (p.length > pts[main]!.length) main = i;
  });
  return tree.drawn.map((d, i) => i !== main && tree.muzzles.some((m) => m.parent === d.obj));
}

const BODY_V = new THREE.Vector3();
const BODY_R = new THREE.Vector3();
/** Each muzzle's point and aim, gathered once per call: [x, y, z, ax, ay, az, reach back]. */
const BARRELS: number[][] = [];

/**
 * Call `each` with every point of a posed figure's body (SQD-9), in its root's frame (matrices up to date, root
 * unturned): its drawn parts but its weapon parts, and no point within BARREL_TUBE of a barrel, the line running back
 * from each muzzle along its aim to the figure's middle. Barrels may brush past each other; bodies may not.
 */
export function eachBodyPoint(tree: RigTree, pts: readonly (readonly THREE.Vector3[])[], weapon: readonly boolean[], each: (v: THREE.Vector3) => void): void {
  const n = tree.muzzles.length;
  for (let k = 0; k < n; k++) {
    const m = tree.muzzles[k]!;
    const b = (BARRELS[k] ??= [0, 0, 0, 0, 0, 0, 0]);
    m.getWorldPosition(BODY_V);
    b[0] = BODY_V.x;
    b[1] = BODY_V.y;
    b[2] = BODY_V.z;
    b[6] = Math.hypot(BODY_V.x, BODY_V.z);
    BODY_V.setFromMatrixColumn(m.matrixWorld, 0).normalize();
    b[3] = BODY_V.x;
    b[4] = BODY_V.y;
    b[5] = BODY_V.z;
  }
  tree.drawn.forEach((d, i) => {
    if (weapon[i]) return;
    for (const p of pts[i]!) {
      const v = BODY_V.copy(p).applyMatrix4(d.obj.matrixWorld);
      let barrel = false;
      for (let k = 0; k < n && !barrel; k++) {
        const b = BARRELS[k]!;
        BODY_R.set(v.x - b[0]!, v.y - b[1]!, v.z - b[2]!);
        const along = BODY_R.x * b[3]! + BODY_R.y * b[4]! + BODY_R.z * b[5]!;
        const off = Math.sqrt(Math.max(0, BODY_R.lengthSq() - along * along));
        barrel = along <= 0.02 && along >= -b[6]! && off < BARREL_TUBE;
      }
      if (!barrel) each(v);
    }
  });
}

/** Each drawn part's points of a rig, in the part's own frame. Builds the shapes. */
export function rigPoints(def: RigDef, tree: RigTree): THREE.Vector3[][] {
  return tree.drawn.map((d) => {
    const out: THREE.Vector3[] = [];
    for (const p of def.shapes[d.geo]!().pieces) {
      const pos = p.geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) out.push(new THREE.Vector3().fromBufferAttribute(pos, i));
    }
    return out;
  });
}

/**
 * A squad figure's body footprint (SQD-9): the box its body (not its weapon, see `eachBodyPoint`) covers on the
 * ground in its own frame, tiles at its scale, over the same poses as `rigFootprint`, and `r`, the radius of the circle
 * round it centred where the figure stands: the farthest any body point reaches from there, whichever way it turns,
 * standing or walking. A kneeling figure counts only by its width: it kneels only in a firing line, facing the squad's
 * aim like its neighbours beside it (SQD-11), so its braced leg reaches forward, never into them; `rk` is how far it
 * reaches kneeling (to the corners of its kneeling box), which a figure of another squad keeps clear of.
 */
export function rigBodyFootprint(def: RigDef): { x0: number; x1: number; z0: number; z1: number; r: number; rk: number } {
  const tree = rigTree(def);
  const pts = rigPoints(def, tree);
  const weapon = weaponParts(tree, pts);
  const walker = def.move === 'walker';
  const box = new THREE.Box3();
  let r = 0;
  let kx = 0;
  let kz = 0;
  // Standing, striding and kneeling, and half-way between (a figure kneels as it stops), leaning with its walk.
  for (const [crouch, stride] of [[0, 0], [0, 1], [0.5, 0.5], [1, 0], [1, 0.5]] as const) {
    for (let k = 0; k < 16; k++) {
      const lean = (k % 3) - 1;
      poseRig(tree, { turret: 0, kick: k % 4 === 0 ? 1 : 0, lunge: 0, pitch: 0.04 * lean, roll: 0.012 * lean, bob: 0, phase: (k * Math.PI) / 8, stride, dist: k * 0.1, turnRate: 0, time: k * 311, reach: 0, walker, crouch });
      tree.root.updateMatrixWorld(true);
      eachBodyPoint(tree, pts, weapon, (v) => {
        box.expandByPoint(v);
        r = Math.max(r, crouch ? Math.abs(v.z) : Math.hypot(v.x, v.z));
        if (crouch) {
          kx = Math.max(kx, Math.abs(v.x));
          kz = Math.max(kz, Math.abs(v.z));
        }
      });
    }
  }
  const s = def.scale ?? 1;
  return { x0: box.min.x * s, x1: box.max.x * s, z0: box.min.z * s, z1: box.max.z * s, r: r * s, rk: Math.max(r, Math.hypot(kx, kz)) * s };
}
