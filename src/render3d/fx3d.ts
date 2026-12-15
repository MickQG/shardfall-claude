import * as THREE from 'three';
import { valueNoise } from '../render/terrainNext';
import { MISSILE_ARC } from './motion';
import { BUDGET, GpuParticleLayer, type HideUniforms } from './gpuParticles';
import type { CrystalDeathPlan } from './crystalDeath';
import type { RigStyle, WeaponLook } from './rig';

/**
 * Combat and ambient effects for the 3D view (R3D-6, R3D-9, R3D-12): pooled particles (glowing and smoky), tracer and
 * projectile streaks, muzzle flashes, explosions, pooled point lights, shockwaves and scorch marks. Everything is
 * pooled: no per-shot allocations of materials or geometry. Render-side randomness is a seeded generator.
 */

export type Vec = THREE.Vector3;

interface Look {
  /** Streak colour (linear, may exceed 1 for bloom). */
  color: number;
  intensity: number;
  /** Tiles per second for straight shots; 0 = uses the simulation's flight time. */
  speed: number;
  len: number;
  width: number;
  /** Arc height as a fraction of the distance. */
  arc: number;
  flash: number;
  flashColor: number;
  smokeTrail: boolean;
  /** Impact flavour. */
  hit: 'spark' | 'blast' | 'acid' | 'slash' | 'bone' | 'rail';
  shake: number;
  /** Vrax weapons: bioluminescent spit, drips and wakes instead of fire and smoke (R3D-12). */
  bio?: boolean;
  /** A held beam (SKM-4): drawn whole from muzzle to target for this long, ms, flashing where it hits from the start. */
  beam?: number;
  /** A rail shot (WLK-10): a dead-straight streak drawn whole at once that fades over this long, ms, hitting at once. */
  rail?: number;
  /** The Thresher's rail (WLK-10): a bone spike flung along the streak. */
  spike?: boolean;
  /** Shardborn weapons (spec 035): they strike in a spray of glowing crystal splinters of their own colour, no fire or smoke. */
  crystal?: boolean;
  /**
   * A continuous beam (the Lens Array's laser, spec 035): each new shot from the same muzzle while its beam is still
   * held renews that beam (new end, held longer) instead of starting another, so the beam stays on without pulsing.
   */
  hold?: boolean;
  /** A flying crystal (spec 035): the shot is drawn as a faceted, glowing shard this long, tiles, tumbling along its path. */
  shard?: number;
  /** A held beam that starts this far ahead of its muzzle, tiles, along the muzzle's aim: the Focus junction (SHB-14). */
  ahead?: number;
  /** A round glob (the Carapace's acid blob, HVY-5): drawn as a glowing ball of this radius, tiles, with no streak behind it. */
  blob?: number;
  /** An acid of its own colours (the Carapace's, HVY-5): its spit, drips, splash and ring; else the Vrax bioluminescence. */
  acid?: AcidTint;
  /** A laser bolt (the Bastion's, HVY-5): a white-hot core drawn down the middle of the tracer. */
  core?: boolean;
  /**
   * A small rocket (the Hornet's barrage, HRN-3): a thin, short-lived smoke trail instead of a launcher's thick one, a
   * flame at its tail, and a small burst where it lands.
   */
  thin?: boolean;
  /**
   * A massive held beam (the Heartstone's, LSR-3): a wide, pulsing halo round a thick beam with a white-hot core, a big
   * crystal flash and ring at the muzzle, and a target that keeps burning while the beam is held.
   */
  heavy?: boolean;
}

/** A Vrax acid's colours: its glow, the deep colour it fades to, and its pale heart. */
export interface AcidTint {
  hot: number;
  deep: number;
  pale: number;
}

/** Brightness of shell and rocket bursts from shots, against a death's full fireball (R3D-12). */
export const SHOT_BLAST_DIM = 0.6;
/** Vrax bioluminescence: body glow and the deep green it fades to. */
const BIO = 0xa8ff3c;
const BIO_DEEP = 0x3f8a10;
const VRAX_ACID: AcidTint = { hot: BIO, deep: BIO_DEEP, pale: 0xc8ff70 };
/**
 * The Carapace's acid (HVY-5; owner, round 8: "carapace shot should be slightly different colour to distinguish it"): an
 * emerald green, bluer than the lime of every other Vrax acid, so its blob reads apart from the Spitter's and Lobber's.
 */
export const CARAPACE_ACID: AcidTint = { hot: 0x38ff88, deep: 0x0c7a3e, pale: 0xbaffdc };
const acidOf = (L: Look): AcidTint => L.acid ?? VRAX_ACID;
/** The Bastion's arm lasers (HVY-5; owner, round 8): red bolts with a white-hot core, and their flash. */
export const BASTION_LASER = 0xff2a3c;
const BASTION_LASER_FLASH = 0xff6a5a;

/**
 * Superweapon palettes (R3D-16): the Aegis orbital lance burns blue-white, the Vrax rift green and violet, the Shardborn
 * Starfall Engine teal and pink crystal (SHB-19).
 */
const SW = {
  aegis: { core: 0xeef8ff, glow: 0x7fd0ff, deep: 0x2a5aff, fire: 0xffa040 },
  vrax: { core: 0xf0ffc0, glow: BIO, deep: 0x8a3cff, fire: 0x9dff3c },
  shardborn: { core: 0xf0fdff, glow: 0x5ff2e0, deep: 0xb98cff, fire: 0xff5fd0 },
} as const;
/** A faction style's superweapon palette (SHB-19). */
const swOf = (style: RigStyle): (typeof SW)[keyof typeof SW] => (style === 'crystal' ? SW.shardborn : style === 'organic' ? SW.vrax : SW.aegis);

/**
 * The colours a Shardborn body shatters into (SHB-19): pale crystal, teal and violet light, and the white core; the
 * team colour is added by the caller, so ownership still reads in the fragments.
 */
export const SHATTER_COLORS = [0xd6eef6, 0x5ff2e0, 0xb98cff, 0xf0fdff] as const;
/** Ms after a crystal superweapon strike that its later crystal bursts go off (SHB-19). */
const CASCADE_BURSTS = [60, 140, 230, 330, 440, 560] as const;
/**
 * The Starfall's falling crystal (SHB-19; owner, 2026-12-05: a dark crystal meteor coming in from the side, with no
 * column of light): how long it falls before the strike lands, ms (the last part of the launch's delay), and where it
 * starts: `CASCADE_SLANT` tiles off to one side of the target across the screen and `CASCADE_DROP` tiles up, a long,
 * shallow diagonal.
 */
export const CASCADE_FALL_MS = 2000;
export const CASCADE_DROP = 7;
export const CASCADE_SLANT = 18;
/** Across the screen: the camera looks along the isometric heading (from +X +Z), so this ground axis runs left to right. */
const CASCADE_SIDE = new THREE.Vector3(1, 0, -1).normalize();
/** The meteor's dark crystal: deep violet and dark teal, not bright white. */
export const METEOR_DARK = [0x2c1d63, 0x0f4f58, 0x3d2a85] as const;
/** Below this height over the target the falling crystal sheds glowing motes; higher up (near the camera) its trail is drawn only as streaks, which keep their size. */
const CASCADE_MOTES_BELOW = 8;
/** The Starfall's shockwave rings: when each starts after impact, ms, and its size in blast radii. */
const CASCADE_RINGS: readonly (readonly [number, number])[] = [[0, 1.8], [80, 2.8], [200, 3.9], [380, 5.2]];

/** Shots fired by top-rank (elite) units glow in this colour instead of their weapon's own (BAL-7). */
export const ELITE_SHOT = 0xd36bff;

/** How long a lance beam is held on its target, ms (SKM-4). */
export const LANCE_BEAM_MS = 420;
/** How long the Heartstone's massive beam is held on its target, ms (LSR-3). */
export const HEART_BEAM_MS = 450;
/** The Heartstone's beam (LSR-3): hot pink crystal light, and the pale pink-white of its flash and burning target. */
export const HEART_PINK = 0xff4fc8;
const HEART_HOT = 0xffd6f4;
/** The deep violet a massive beam's burning ground fades to (LSR-3). */
const SHARD_VIOLET_DEEP = 0x6a2a9a;
/**
 * A rail shot (WLK-10): the coils gather a glow for RAIL_CHARGE_MS before the streak is drawn (drawing only: the
 * simulation's shot is instant), then the streak fades over RAIL_FADE_MS; the Thresher's bone spike crosses it in SPIKE_FLY_MS.
 */
export const RAIL_CHARGE_MS = 140;
export const RAIL_FADE_MS = 500;
export const SPIKE_FLY_MS = 70;
/** The Sentinel's blue-white rail, and its white-hot core. */
const RAIL_BLUE = 0x8fd8ff;
const RAIL_WHITE = 0xe8f8ff;
/** When a dying walker bursts, ms after death: its legs have buckled and it has dropped onto its body (WLK-11). */
export const WALKER_BURST_MS = 650;

/**
 * How long a Shardborn prism beam is held on the target, and how long a Lens Array's continuous laser lasts after its
 * latest damage tick, ms (spec 035): longer than the 500 ms between ticks, so the beam stays on from tick to tick.
 */
export const PRISM_BEAM_MS = 280;
export const LENS_BEAM_MS = 700;
/**
 * The Focus junction (SHB-14, SHB-19): how far in front of the lead lens's face, toward its target, the feeding lenses'
 * beams meet and the joined beam starts, tiles; so no beam passes through the lead lens itself.
 */
export const FOCUS_AHEAD = 0.42;
const AXIS_X = new THREE.Vector3();
/** Where the Focus beams meet in front of the lead lens whose muzzle is `muzzle` (its world matrix current), into `out` (SHB-19). */
export function focusJunction(muzzle: THREE.Object3D, out: THREE.Vector3): THREE.Vector3 {
  muzzle.getWorldPosition(out);
  return out.addScaledVector(AXIS_X.setFromMatrixColumn(muzzle.matrixWorld, 0).normalize(), FOCUS_AHEAD);
}

/**
 * The Paladin's red (HERO-12; owner, round 7): its cannon shells and pod missiles, their flash and the burst where they
 * land, its own look so no other unit's shots change; and the hot red-orange of its flashes' edges.
 */
export const PALADIN_RED = 0xff3a2a;
export const PALADIN_FLASH = 0xff5a3c;

/** The green-blue of a repair drone's beam (DRN-2). */
export const REPAIR_COLOR = 0x4fffd0;
/**
 * Welding sparks a second where a drone's beam lands (half on lower quality: a few, DRN-2), and how fast they fall, tiles
 * per second squared.
 */
export const WELD_SPARKS_PER_S = 24;
export const WELD_G = 7;

/** The Hornet's rockets (HRN-3): the flame at their tails, how high they arc (a fraction of the distance, shallow), and how big each bursts where it lands, tiles. */
export const BARRAGE_FLAME = 0xffb048;
export const BARRAGE_ARC = 0.06;
export const BARRAGE_BURST = 0.2;

/** The Shardborn's pink prism beams (spec 035), and their white-pink core. */
export const PRISM_PINK = 0xff5fd0;
const PRISM_HOT = 0xffc2f0;
/**
 * The Choir's laser pulses (SHB-49): how fast each bolt crosses to its target, tiles per second (the damage is already done:
 * fast enough to read as instant, slow enough to see it leave the emitter), and how long the bolt is drawn, tiles.
 */
export const PULSE_SPEED = 60;
export const PULSE_LEN = 0.45;

export const LOOKS: Record<WeaponLook, Look> = {
  rifle: { color: 0xffe2a0, intensity: 1.3, speed: 38, len: 0.26, width: 0.0065, arc: 0, flash: 0.09, flashColor: 0xffd27a, smokeTrail: false, hit: 'spark', shake: 0 },
  mg: { color: 0xffcf80, intensity: 1.35, speed: 42, len: 0.29, width: 0.008, arc: 0, flash: 0.11, flashColor: 0xffc070, smokeTrail: false, hit: 'spark', shake: 0 },
  chaingun: { color: 0xffc070, intensity: 1.5, speed: 46, len: 0.34, width: 0.009, arc: 0, flash: 0.12, flashColor: 0xffb060, smokeTrail: false, hit: 'spark', shake: 0 },
  pulse: { color: 0x80e8ff, intensity: 1.8, speed: 30, len: 0.4, width: 0.018, arc: 0, flash: 0.17, flashColor: 0x9ff0ff, smokeTrail: false, hit: 'spark', shake: 0 },
  // Tank and hero shells fly flat and fast from the muzzle (BAL-4); only artillery lobs.
  cannon: { color: 0xffd090, intensity: 2.2, speed: 0, len: 0.32, width: 0.026, arc: 0, flash: 0.55, flashColor: 0xffc068, smokeTrail: false, hit: 'blast', shake: 0.04 },
  // The Paladin's twin heavy cannons (HERO-1, HERO-4): a slow, heavy shell lobbed on a visible arc with a smoke trail, a
  // huge flash with side jets from the muzzle brakes, a shock ring and a rolling cloud of gun smoke, and a great burst
  // with a shockwave and thrown earth where it lands. All of it red (HERO-12).
  heroCannon: { color: PALADIN_RED, intensity: 2.6, speed: 0, len: 0.7, width: 0.065, arc: 0, flash: 1.05, flashColor: PALADIN_FLASH, smokeTrail: true, hit: 'blast', shake: 0.1 },
  howitzer: { color: 0xffb060, intensity: 2.2, speed: 0, len: 0.22, width: 0.035, arc: 0.38, flash: 0.8, flashColor: 0xffb050, smokeTrail: true, hit: 'blast', shake: 0.08 },
  rocket: { color: 0xffa040, intensity: 2.6, speed: 0, len: 0.14, width: 0.03, arc: 0.12, flash: 0.22, flashColor: 0xffb060, smokeTrail: true, hit: 'blast', shake: 0.02 },
  // The Paladin's pod missiles (HERO-7): small, quick rockets lobbed on a steep arc with a smoke trail, red (HERO-12).
  // The Hornet's barrage (HRN-3): six small, fast rockets, one from each pod tube in turn, on a shallow arc, each with a
  // hot flame at its tail and a thin smoke trail, bursting small where it lands.
  barrage: { color: BARRAGE_FLAME, intensity: 2.5, speed: 0, len: 0.2, width: 0.016, arc: BARRAGE_ARC, flash: 0.15, flashColor: 0xffc070, smokeTrail: true, hit: 'blast', shake: 0.01, thin: true },
  missile: { color: PALADIN_RED, intensity: 2.4, speed: 0, len: 0.55, width: 0.028, arc: MISSILE_ARC, flash: 0.3, flashColor: PALADIN_FLASH, smokeTrail: true, hit: 'blast', shake: 0.02 },
  claw: { color: 0xd8ffb0, intensity: 2.5, speed: 0, len: 0, width: 0.02, arc: 0, flash: 0, flashColor: 0, smokeTrail: false, hit: 'slash', shake: 0, bio: true },
  acid: { color: 0xb8ff40, intensity: 2, speed: 0, len: 0.1, width: 0.05, arc: 0.28, flash: 0.16, flashColor: 0xc8ff4a, smokeTrail: false, hit: 'acid', shake: 0, bio: true },
  acidBig: { color: 0xb8ff40, intensity: 2.4, speed: 0, len: 0.16, width: 0.09, arc: 0.45, flash: 0.35, flashColor: 0xc8ff4a, smokeTrail: false, hit: 'acid', shake: 0.05, bio: true },
  // The Carapace's shot (HVY-5; owner, round 7: "a large green acid blob"): a big round glowing glob of acid, far larger
  // than the Spitter's spit, on a gentle arc, splattering green where it lands.
  // Emerald rather than lime (owner, round 8), so it reads apart from the other Vrax acids.
  acidBlob: { color: CARAPACE_ACID.hot, intensity: 1.7, speed: 0, len: 0.12, width: 0.07, arc: 0.18, flash: 0.32, flashColor: 0x8affbe, smokeTrail: false, hit: 'acid', shake: 0.02, bio: true, blob: 0.14, acid: CARAPACE_ACID },
  // The Bastion's arm lasers (HVY-5; owner, round 8): quick red bolts with a white-hot core, from each forearm in turn.
  armLaser: { color: BASTION_LASER, intensity: 2.2, speed: 34, len: 0.5, width: 0.02, arc: 0, flash: 0.2, flashColor: BASTION_LASER_FLASH, smokeTrail: false, hit: 'spark', shake: 0, core: true },
  // The Dreadstrider's acid cannon (HERO-2, HERO-4): a great glob of acid hurled on a high arc after a spray from the
  // maw, landing in a wide splash with a green shock ring and a burning pool.
  heroAcid: { color: 0xc8ff50, intensity: 2.6, speed: 0, len: 0.5, width: 0.12, arc: 0, flash: 0.75, flashColor: 0xc8ff4a, smokeTrail: false, hit: 'acid', shake: 0.09, bio: true },
  sting: { color: 0xe8ff70, intensity: 1.35, speed: 26, len: 0.2, width: 0.013, arc: 0, flash: 0.07, flashColor: 0xe0ff80, smokeTrail: false, hit: 'spark', shake: 0, bio: true },
  spine: { color: 0xf0e6cc, intensity: 1.1, speed: 22, len: 0.26, width: 0.017, arc: 0.04, flash: 0.09, flashColor: 0xb6ff5c, smokeTrail: false, hit: 'bone', shake: 0, bio: true },
  // The Glare Skimmer's lance (SKM-4): a continuous, flickering beam held on the target with a flash and sparks where it burns.
  lance: { color: 0xc6ff6a, intensity: 2.4, speed: 0, len: 0, width: 0.035, arc: 0, flash: 0.22, flashColor: 0xd8ff8a, smokeTrail: false, hit: 'spark', shake: 0, bio: true, beam: LANCE_BEAM_MS },
  // The walkers' rails (WLK-10): a dead-straight streak at once, fading over half a second, with a sharp spark burst where
  // it hits; the Sentinel's blue-white and electric, the Thresher's green ichor with a bone spike flung along it.
  rail: { color: RAIL_BLUE, intensity: 2.6, speed: 0, len: 0, width: 0.032, arc: 0, flash: 0.32, flashColor: RAIL_WHITE, smokeTrail: false, hit: 'rail', shake: 0.03, rail: RAIL_FADE_MS },
  railSpike: { color: 0x9dff3c, intensity: 2.6, speed: 0, len: 0.3, width: 0.036, arc: 0, flash: 0.3, flashColor: 0xc8ff70, smokeTrail: false, hit: 'rail', shake: 0.03, bio: true, rail: RAIL_FADE_MS, spike: true },
  // Shardborn weapons (spec 035). Prism: every Shardborn beam (units and the Refractor), a pink crystal beam held a moment
  // on the target, striking in a spray of pink splinters.
  prism: { color: PRISM_PINK, intensity: 2.4, speed: 0, len: 0, width: 0.03, arc: 0, flash: 0.2, flashColor: PRISM_HOT, smokeTrail: false, hit: 'spark', shake: 0, beam: PRISM_BEAM_MS, crystal: true },
  // The Lens Array's laser: a thick white-teal beam held longer, with a hard flash at the lens and where it burns.
  // Held for as long as it fires (a continuous laser): each damage tick renews it.
  // Kept well below the cap (owner, 2026-12-05: the laser was too bright), its white core dimmed too (HELD_CORE).
  lensBeam: { color: 0x5fd8cc, intensity: 1.15, speed: 0, len: 0, width: 0.055, arc: 0, flash: 0.28, flashColor: 0xc8f4ee, smokeTrail: false, hit: 'spark', shake: 0.03, beam: LENS_BEAM_MS, crystal: true, hold: true },
  // Focus (spec 035): the lead lens's joined beam, about twice as thick as one lens's and brighter, still well under the cap (R3D-12).
  focusBeam: { color: 0x86ece0, intensity: 1.55, speed: 0, len: 0, width: 0.12, arc: 0, flash: 0.4, flashColor: 0xe0fffa, smokeTrail: false, hit: 'spark', shake: 0.04, beam: LENS_BEAM_MS, crystal: true, hold: true, ahead: FOCUS_AHEAD },
  // The Splinter's shards: real crystal shards flung on a shallow arc, each landing on its own in a spray of splinters.
  // Each shard strikes on its own in a few crystal chips, with no area burst.
  shards: { color: 0xc8fff2, intensity: 2.2, speed: 0, len: 0.16, width: 0.022, arc: 0.07, flash: 0.14, flashColor: 0xff8ee0, smokeTrail: false, hit: 'spark', shake: 0, crystal: true, shard: 0.22 },
  // The Shardling's volleys (spec 035): three small, dull crystal chips, smaller and duller than the Splinter's shards,
  // with almost no glow: a faint wake and a few grey-teal chips where each strikes.
  shardlets: { color: 0x8fb3ae, intensity: 0.8, speed: 0, len: 0.08, width: 0.012, arc: 0.04, flash: 0.06, flashColor: 0xa8d0ca, smokeTrail: false, hit: 'spark', shake: 0, crystal: true, shard: 0.12 },
  // The Choir's laser pulses (SHB-49): a short, bright pink bolt with a white-hot core, one for each pulse of a burst,
  // crossing to the target in a blink, with a small pink flash at the emitter and a small spray of pink splinters where it hits.
  crystalPulse: { color: PRISM_PINK, intensity: 2.4, speed: PULSE_SPEED, len: PULSE_LEN, width: 0.02, arc: 0, flash: 0.14, flashColor: PRISM_HOT, smokeTrail: false, hit: 'spark', shake: 0, crystal: true, core: true },
  // The Heartstone's beam (LSR-3; owner, round 12: "a massive beam ... with laser damage type"): one massive pink beam
  // with a white-hot core, several times the Skimmer's lance and the Lens laser in width, held a moment with a pulsing
  // halo, after a great charge at its snout; it strikes in a burning crystal burst over its splash.
  heartBeam: { color: HEART_PINK, intensity: 2.6, speed: 0, len: 0, width: 0.2, arc: 0, flash: 0.75, flashColor: HEART_HOT, smokeTrail: false, hit: 'spark', shake: 0.07, beam: HEART_BEAM_MS, crystal: true, heavy: true },
};

/** How long a weapon look gathers a charge before its shot is drawn, ms: only the rail does (WLK-10). */
export const chargeDelay = (look: WeaponLook | undefined): number => (look && LOOKS[look].rail ? RAIL_CHARGE_MS : 0);

/**
 * How long a shot is in the air (R3D-9), ms: tracers fly at their look's speed; shells, rockets and acid take exactly
 * the simulation's flight time, so they land when the damage does.
 */
export function shotDuration(look: WeaponLook, distance: number, flightMs: number): number {
  const L = LOOKS[look];
  if (L.beam) return L.beam;
  if (L.rail) return L.rail;
  return L.speed > 0 ? Math.max(30, (distance / L.speed) * 1000) : Math.max(80, flightMs);
}

/**
 * The shards locked round a falling Starfall meteor: offset from its middle (tiles, before its size), length, and colour
 * (0 dark teal, 1 deep violet, 2 a teal glow showing through a crack).
 */
const METEOR_SHARDS: readonly (readonly [number, number, number, number, 0 | 1 | 2])[] = [
  [0.3, 0.9, 0.2, 2.0, 0],
  [-0.4, -0.75, 0.6, 1.8, 1],
  [0.5, 0.1, -0.9, 1.9, 0],
  [-0.7, 0.4, -0.4, 1.5, 1],
  [0.8, -0.6, 0.5, 1.4, 0],
  [-0.2, 0.2, 0.95, 1.3, 1],
  [0.6, 0.55, -0.35, 1.1, 2],
  [-0.5, -0.3, -0.7, 1.0, 2],
];
/**
 * The crystal stump a fallen Heartstone leaves (SHB-39): offset from where it stood (in its size), how far each crystal
 * leans out, its length (in its size) and colour (an index into SHATTER_COLORS, 3 the team colour).
 */
const STUMP: readonly (readonly [number, number, number, number, 0 | 1 | 2 | 3])[] = [
  [0, 0, 0, 1.0, 0],
  [0.32, 0.1, 0.5, 0.75, 1],
  [-0.25, 0.28, 0.6, 0.65, 3],
  [-0.2, -0.3, 0.55, 0.7, 2],
  [0.15, -0.35, 0.7, 0.5, 1],
  [-0.4, -0.02, 0.8, 0.45, 3],
];
const METEOR_V = new THREE.Vector3();
const METEOR_T = new THREE.Vector3();

/** Seeded generator for effect scatter (render only). */
export class Rng {
  constructor(private s = 0x9e3779b9) {}
  next(): number {
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
}

export interface ParticleSpec {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  /** Lifetime, ms. */
  life: number;
  /** Size at birth and death, world units. */
  size0: number;
  size1: number;
  color0: number;
  color1?: number;
  /** Peak opacity (or brightness for glowing particles). */
  alpha: number;
  /** Velocity damping per second. */
  drag?: number;
  /** Downward acceleration, tiles per second squared (negative rises). */
  gravity?: number;
  /** Birth delay, ms. */
  delay?: number;
}

/**
 * A scorch mark: an uneven burnt blob that fades to nothing well inside its square (R3D-12). The value sits in every
 * channel because an alpha map reads green. `lobes` sets how uneven its edge is (acid puddles are rounder).
 */
export function scorchTexture(lobes = 0.16): THREE.DataTexture {
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = (x + 0.5) / N - 0.5;
      const v = (y + 0.5) / N - 0.5;
      // The outline wanders with 2D noise, so the blob is irregular without the spokes of an angular wave.
      const wobble = (valueNoise(u * 4.5 + 3, v * 4.5 + 7) - 0.5) * lobes * 1.6 + (valueNoise(u * 9 + 21, v * 9 + 5) - 0.5) * lobes * 0.5;
      const d = Math.hypot(u, v) + wobble;
      const a = Math.max(0, Math.min(1, (0.31 - d) / 0.17)) * (0.72 + 0.28 * valueNoise(u * 7 + 3, v * 7 + 11));
      const k = (y * N + x) * 4;
      const val = Math.round(Math.max(0, Math.min(1, a)) * 255);
      data[k] = data[k + 1] = data[k + 2] = data[k + 3] = val;
    }
  }
  const t = new THREE.DataTexture(data, N, N);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** A flat unit square lying on the ground, for scorch marks and puddles. */
let groundSquare: THREE.PlaneGeometry | null = null;
const scorchGeoFor = (): THREE.PlaneGeometry => {
  if (!groundSquare) {
    groundSquare = new THREE.PlaneGeometry(1, 1);
    groundSquare.rotateX(-Math.PI / 2);
  }
  return groundSquare;
};

/** Immediate-mode glowing streaks (tracers, projectile bodies, slashes): one instanced draw. */
class Streaks {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private mid = new THREE.Vector3();
  private dir = new THREE.Vector3();
  private c = new THREE.Color();
  private static X = new THREE.Vector3(1, 0, 0);

  constructor(private readonly cap: number) {
    const g = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    g.rotateZ(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.setColorAt(0, this.c.setRGB(1, 1, 1));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 7;
  }

  begin(): void {
    this.n = 0;
  }

  add(tail: Vec, head: Vec, width: number, color: number, intensity: number): void {
    if (this.n >= this.cap) return;
    this.dir.subVectors(head, tail);
    const len = this.dir.length();
    if (len < 1e-4) return;
    this.dir.divideScalar(len);
    this.q.setFromUnitVectors(Streaks.X, this.dir);
    this.mid.addVectors(head, tail).multiplyScalar(0.5);
    this.m.compose(this.mid, this.q, this.s.set(len, width, width));
    this.mesh.setMatrixAt(this.n, this.m);
    this.mesh.setColorAt(this.n, this.c.setHex(color).multiplyScalar(intensity));
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/**
 * A plain crystal shard, unit-long along +X: an elongated hexagonal bipyramid pointed alike at both ends (points at
 * -0.5 and +0.5), its girdle a little irregular (radius about 1, a touch off-centre), so it reads as a broken crystal and
 * never as an arrow. Flat-faceted: each face carries its own fixed brightness in its vertex colours, so the shard reads
 * cut and glowing without lights.
 */
function shardGeometry(): THREE.BufferGeometry {
  const ring: THREE.Vector3[] = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const k = [1, 0.82, 1.08, 0.9, 1.04, 0.86][i]!;
    ring.push(new THREE.Vector3([0.04, -0.03, 0.02, -0.05, 0.03, -0.01][i]!, Math.cos(a) * k, Math.sin(a) * k));
  }
  const tips = [new THREE.Vector3(0.5, 0.05, 0), new THREE.Vector3(-0.5, -0.04, 0.03)];
  const pos: number[] = [];
  const col: number[] = [];
  const light = new THREE.Vector3(0.35, 0.8, 0.45).normalize();
  const n = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  for (const [t, tip] of tips.entries()) {
    for (let i = 0; i < 6; i++) {
      const a = ring[i]!;
      const b = ring[(i + 1) % 6]!;
      const tri = t === 0 ? [tip, a, b] : [tip, b, a];
      n.crossVectors(e1.subVectors(tri[1]!, tri[0]!), e2.subVectors(tri[2]!, tri[0]!)).normalize();
      const k = 0.5 + 0.5 * Math.abs(n.dot(light));
      for (const v of tri) {
        pos.push(v.x, v.y, v.z);
        col.push(k, k, k);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** Flying crystals (spec 035): Shardborn shard shots and the fragments their bursts throw, drawn bright and unlit. */
class CrystalShards {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private r = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private c = new THREE.Color();
  private static X = new THREE.Vector3(1, 0, 0);

  constructor(private readonly cap: number) {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, toneMapped: false });
    this.mesh = new THREE.InstancedMesh(shardGeometry(), mat, cap);
    this.mesh.setColorAt(0, this.c.setRGB(1, 1, 1));
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.renderOrder = 6;
  }

  begin(): void {
    this.n = 0;
  }

  /** A crystal at `at` pointing along unit `dir`, `len` long and `thick` across, turned `roll` about its length. */
  add(at: Vec, dir: Vec, len: number, thick: number, roll: number, color: number, intensity: number): void {
    if (this.n >= this.cap) return;
    this.q.setFromUnitVectors(CrystalShards.X, dir);
    this.r.setFromAxisAngle(CrystalShards.X, roll);
    this.m.compose(at, this.q.multiply(this.r), this.s.set(len, thick, thick));
    this.mesh.setMatrixAt(this.n, this.m);
    this.mesh.setColorAt(this.n, this.c.setHex(color).multiplyScalar(intensity));
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}

/** Crystal fragments thrown by a Shardborn hit, falling under gravity and shrinking away. */
interface Fragment {
  at: Vec;
  vel: Vec;
  born: number;
  life: number;
  size: number;
  color: number;
  spin: number;
  /** Thickness against length (default 0.4): a Monolith's crown blade is slimmer. */
  thick?: number;
  /**
   * A colossus's shard (SHB-39): it lands on the ground at this height, lies there still, and shrinks away only over the
   * last part of its life, rather than sliding as it shrinks.
   */
  floor?: number;
  /** A standing crystal (the Heartstone's stump, SHB-39): it stays at `at` pointing along this, and sinks at the end. */
  stand?: Vec;
  /** How brightly it glows (default 1.6). */
  glow?: number;
}
const FRAGMENT_G = 9;
/** The most crystal fragments in flight at once (SHB-19): room for a Starfall strike's chunks and bursts together. */
const FRAGMENT_CAP = 150;
/** How brightly a flying crystal glows: enough to bloom at its brightest facets while its body keeps its colour. */
const CRYSTAL_SHOT_GLOW = 1.35;
/** How bright a held beam's white core is against its colour: lower for the Lens Array's laser (spec 035), which reads as one soft beam. */
const HELD_CORE = 0.45;
/** How strongly a look's glow shows, 0..1, by its intensity: dull shots (the Shardling's chips) glow faintly. */
const glowOf = (L: Look): number => Math.min(1, L.intensity / 2);

/** Whether `o` still hangs under a scene. */
function inScene(o: THREE.Object3D): boolean {
  let p: THREE.Object3D | null = o;
  while (p.parent) p = p.parent;
  return (p as THREE.Scene).isScene === true;
}

interface Shot {
  look: Look;
  from: Vec;
  to: Vec;
  born: number;
  dur: number;
  /** A straight shot: the impact plays when the tracer arrives. */
  straight: boolean;
  /** Set when the simulation's splash explosion is drawn by this projectile. */
  splash: number;
  lastTrail: number;
  /** Colour of the bolt and its trail: the look's own, or the elite colour (BAL-7). */
  color: number;
  /** A held beam (SKM-4): drawn whole, its hit flashed when it starts rather than when it ends. */
  beam?: boolean;
  /** The muzzle a held beam leaves from: the beam's start follows it while held, so it never comes away from the gun. */
  source?: THREE.Object3D;
  /** A rail streak (WLK-10): drawn whole at once and fading, its hit flashed when it starts. */
  rail?: boolean;
}

interface Flash {
  /** Where the mark lies and whether it shows: a slot of its pool's one instanced draw, never drawn itself (PERF-10). */
  mesh: THREE.Object3D;
  /** Its colour and opacity, written into the pool's instance at the end of each update. */
  color: THREE.Color;
  opacity: number;
  born: number;
  life: number;
  size: number;
  /** Brightens over its life instead of fading (a superweapon's marked ground). */
  grow?: boolean;
}

/**
 * A pool of ground marks or rings drawn as one instanced mesh (PERF-10): each mark is a slot with its own place, colour
 * and opacity; the visible ones are copied into the instances once a frame. The material's opacity is multiplied by each
 * instance's, so marks fade one by one exactly as separate meshes did.
 */
class FlashPool {
  readonly flashes: Flash[] = [];
  readonly mesh: THREE.InstancedMesh;
  private readonly alpha: THREE.InstancedBufferAttribute;
  private readonly tint = new THREE.Color();

  constructor(geo: THREE.BufferGeometry, mat: THREE.MeshBasicMaterial, size: number, order: number) {
    instanceOpacity(mat);
    this.mesh = new THREE.InstancedMesh(geo, mat, size);
    this.alpha = new THREE.InstancedBufferAttribute(new Float32Array(size), 1);
    this.alpha.setUsage(THREE.DynamicDrawUsage);
    this.mesh.geometry = geo.clone(); // its own copy, as the opacity attribute lives on the geometry
    this.mesh.geometry.setAttribute('instanceOpacity', this.alpha);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, this.tint.set(1, 1, 1));
    this.mesh.instanceColor!.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = order;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.count = 0;
    for (let i = 0; i < size; i++) {
      const slot = new THREE.Object3D();
      slot.visible = false;
      this.flashes.push({ mesh: slot, color: new THREE.Color(1, 1, 1), opacity: 0, born: -1e9, life: 1, size: 1 });
    }
  }

  /** The oldest mark, to reuse. */
  oldest(): Flash {
    return this.flashes.reduce((a, b) => (b.born < a.born ? b : a));
  }

  /** Copy the visible marks into the instances (all of them while warming, so the program compiles). */
  sync(warm = false): void {
    let n = 0;
    for (const f of this.flashes) {
      if (!f.mesh.visible && !warm) continue;
      f.mesh.updateMatrix();
      this.mesh.setMatrixAt(n, f.mesh.matrix);
      this.mesh.setColorAt(n, f.color);
      this.alpha.setX(n, f.opacity);
      n++;
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }
}

/** Let an instanced basic material take a per-instance opacity from the `instanceOpacity` attribute (PERF-10). */
function instanceOpacity(mat: THREE.MeshBasicMaterial): void {
  mat.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float instanceOpacity;\nvarying float vInstanceOpacity;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInstanceOpacity = instanceOpacity;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vInstanceOpacity;')
      .replace('vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity * vInstanceOpacity );');
  };
  mat.customProgramCacheKey = () => 'instanceOpacity';
}

/**
 * Muzzle and blast point lights (R3D-6): every one, lit or idle, is a loop iteration in every lit pixel, so the pool is
 * small; the brightest flashes keep theirs (PERF-5). Fixed for the match, so no program is rebuilt mid-match (R3D-13).
 */
export const LIGHT_POOL = 2;
/** Particle budgets: enough for a large battle; beyond them ambient effects thin out first (R3D-13). */

export interface FxQuality {
  /** Dust, debris and smoke density (0 = minimal). */
  rich: boolean;
}

export class CombatFx {
  readonly root = new THREE.Group();
  private glow: GpuParticleLayer;
  private smoke: GpuParticleLayer;
  private lastRich = true;
  /** The clock of the latest update, for the busy signal and counts. */
  private clock = 0;
  private streaks = new Streaks(512);
  private crystals = new CrystalShards(220);
  private fragments: Fragment[] = [];
  private shots: Shot[] = [];
  private lights: { light: THREE.PointLight; until: number; power: number; born: number }[] = [];
  private ringPool!: FlashPool;
  private scorchPool!: FlashPool;
  private puddlePool!: FlashPool;
  private get rings(): Flash[] {
    return this.ringPool.flashes;
  }
  private get scorches(): Flash[] {
    return this.scorchPool.flashes;
  }
  /** Glowing acid puddles, drawn additively over the ground. */
  get puddles(): Flash[] {
    return this.puddlePool.flashes;
  }
  /** Long-lived columns of light (superweapon beams). */
  private beams: { tail: Vec; head: Vec; born: number; life: number; width: number; color: number; intensity: number }[] = [];
  /** Falling Starfall meteors (SHB-19): each comes in from the side, from `from` to `to` between `start` and `end`. */
  meteors: { from: Vec; to: Vec; start: number; end: number; size: number; lastMote: number }[] = [];
  /** Superweapon targets, marked from launch until the strike lands (R3D-16). */
  /** Marked superweapon targets (R3D-16); `sky`: with a targeting beam from the sky (not the Starfall's, SHB-19). */
  warnings: { at: Vec; r: number; start: number; end: number; glow: number; core: number; lastRing: number; lastMote: number; lastLight: number; sky: boolean }[] = [];
  /** Effects scheduled for later. */
  private later: { at: number; fn: (now: number) => void }[] = [];
  /** When each repair drone (by key) last threw sparks, so the spray keeps its rate whatever the frame rate (DRN-2). */
  private welds = new Map<number, number>();
  /** Harvesters at work, by unit id (R3D-19): mining from a crystal or unloading into a refinery. */
  links = new Map<number, { from: Vec; to: Vec; until: number; organic: boolean; unload: boolean; last: number; seed: number }>();
  private rng = new Rng(12345);
  private v = new THREE.Vector3();
  private w = new THREE.Vector3();
  /** Current camera shake amplitude (tiles), decays. */
  shake = 0;
  quality: FxQuality = { rich: true };
  /** Muzzle and blast point lights: each visible one is a loop in every lit material's shader, so Low turns them all off (the count change rebuilds programs). */
  setLights(on: boolean): void {
    for (const l of this.lights) l.light.visible = on;
  }

  /** Ground height under a point, so scorch marks lie on plateaus too; the view sets it. */
  groundAt: (x: number, z: number) => number = () => 0;

  constructor() {
    this.glow = new GpuParticleLayer(BUDGET.high.glow, true);
    this.smoke = new GpuParticleLayer(BUDGET.high.smoke, false);
    this.root.add(this.smoke.points, this.glow.points, this.streaks.mesh, this.crystals.mesh);
    for (let i = 0; i < LIGHT_POOL; i++) {
      const light = new THREE.PointLight(0xffa050, 0, 7, 1.6);
      this.root.add(light);
      this.lights.push({ light, until: 0, power: 0, born: 0 });
    }
    const ringGeo = new THREE.RingGeometry(0.8, 1, 40);
    ringGeo.rotateX(-Math.PI / 2);
    // Shockwave rings, puddles and scorch marks: each pool is one instanced draw (PERF-10).
    this.ringPool = new FlashPool(ringGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), 12, 4);
    const scorchTex = scorchTexture();
    // Puddles are rounder than scorch marks.
    const puddleTex = scorchTexture(0.1);
    this.puddlePool = new FlashPool(scorchGeoFor(), new THREE.MeshBasicMaterial({ alphaMap: puddleTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 12, 3);
    this.scorchPool = new FlashPool(scorchGeoFor(), new THREE.MeshBasicMaterial({ alphaMap: scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 24, 2);
    for (const f of this.scorches) f.color.setHex(0x0a0806);
    this.root.add(this.ringPool.mesh, this.puddlePool.mesh, this.scorchPool.mesh);
  }

  /** Show every pooled effect mesh (for shader compilation before the first frame), or restore them. */
  warm(on: boolean): void {
    for (const p of [this.ringPool, this.scorchPool, this.puddlePool]) p.sync(on);
    this.glow.warm(on);
    this.smoke.warm(on);
    this.streaks.mesh.count = on ? 1 : 0;
    this.crystals.mesh.count = on ? 1 : 0;
  }

  /** Pixels per world unit at distance 1, for particle sizing. */
  setScale(pixelsAtUnitDistance: number): void {
    this.glow.material.uniforms.scale!.value = pixelsAtUnitDistance;
    this.smoke.material.uniforms.scale!.value = pixelsAtUnitDistance;
  }

  /** Particles alive now, per layer (an estimate from the emission log; the GPU keeps the real ones). */
  get particleCounts(): { smoke: number; glow: number } {
    return { smoke: this.smoke.live(this.clock), glow: this.glow.live(this.clock) };
  }

  /** Live particle total. */
  get particleCount(): number {
    return this.smoke.live(this.clock) + this.glow.live(this.clock);
  }

  /** Columns of light standing now (superweapon launch and strike beams, R3D-16); the Starfall draws none (SHB-19). */
  get beamCount(): number {
    return this.beams.length;
  }

  /** Crystal fragments in flight (Shardborn hits and shatters, SHB-19), and their colours. */
  get fragmentColors(): number[] {
    return this.fragments.map((f) => f.color);
  }

  /** Make the particle layers follow the map's fog texture, so they hide over unexplored tiles (R3D-17, R3D-26). */
  useHide(u: HideUniforms): void {
    this.smoke.useHide(u);
    this.glow.useHide(u);
  }

  /** True when the pools are nearly full: dust, steam and lingering smoke are skipped so combat effects keep room. */
  private get busy(): boolean {
    return this.smoke.live(this.clock) > this.smoke.capacity * 0.7 || this.glow.live(this.clock) > this.glow.capacity * 0.7;
  }

  /** Muzzle flash, light and (for heavy guns) a smoke puff at a muzzle pointing along `dir`. */
  muzzle(look: WeaponLook, at: Vec, dir: Vec, now: number): void {
    const L = LOOKS[look];
    if (L.flash <= 0) return;
    if (L.rail) {
      this.railMuzzle(L, at, dir, now);
      return;
    }
    if (L.heavy) {
      this.heavyMuzzle(L, at, dir, now);
      return;
    }
    const r = this.rng;
    if (L.bio) {
      this.spit(L, at, dir, now);
      if (look === 'heroAcid') this.heroSpit(at, dir, now);
      return;
    }
    // Small arms get a dimmer, warmer core than guns and launchers.
    const small = L.flash < 0.3;
    this.glow.emit({ x: at.x, y: at.y, z: at.z, life: small ? 55 : 70, size0: L.flash * 1.4, size1: L.flash * 0.6, color0: small ? L.flashColor : 0xffffff, color1: L.flashColor, alpha: small ? 0.9 : 1.25 }, now);
    for (let i = 0; i < (small ? 2 : 3); i++) {
      const s = r.range(0.4, 1.4);
      this.glow.emit({ x: at.x + dir.x * L.flash * 0.4 * s, y: at.y + dir.y * L.flash * 0.4 * s, z: at.z + dir.z * L.flash * 0.4 * s, vx: dir.x * 2 * s, vy: dir.y * 2 * s, vz: dir.z * 2 * s, life: 60 + i * 15, size0: L.flash * 0.7, size1: L.flash * 0.3, color0: L.flashColor, alpha: small ? 0.7 : 1.2 }, now);
    }
    this.light(at.x, at.y + 0.1, at.z, L.flashColor, L.flash * 9, 90 + L.flash * 120, now);
    if (L.flash >= 0.5 || look === 'rocket') {
      const n = this.quality.rich ? 6 : 2;
      for (let i = 0; i < n; i++) {
        const s = r.range(0.3, 1);
        this.smoke.emit({ x: at.x, y: at.y, z: at.z, vx: dir.x * s * 1.6 + r.range(-0.2, 0.2), vy: dir.y * s + r.range(0.1, 0.4), vz: dir.z * s * 1.6 + r.range(-0.2, 0.2), life: r.range(700, 1300), size0: 0.12, size1: L.flash * 1.1, color0: 0x9a958c, color1: 0x5c5a56, alpha: 0.45, drag: 2.2, gravity: -0.15 }, now);
      }
      this.shake = Math.max(this.shake, L.shake);
    }
    if (look === 'heroCannon') this.heroMuzzle(at, dir, now);
  }

  /**
   * A massive beam leaving (the Heartstone's, LSR-3): a hard white flash swelling into its pink, a ring of light thrown out
   * round the muzzle, crystal motes sprayed forward and a strong light; no smoke.
   */
  private heavyMuzzle(L: Look, at: Vec, dir: Vec, now: number): void {
    const r = this.rng;
    this.glow.emit({ x: at.x, y: at.y, z: at.z, life: 150, size0: L.flash * 1.6, size1: L.flash * 0.7, color0: 0xffffff, color1: L.flashColor, alpha: 1.6 }, now);
    this.glow.emit({ x: at.x, y: at.y, z: at.z, life: 260, size0: L.flash * 0.9, size1: L.flash * 2.2, color0: L.color, color1: L.color, alpha: 0.7 }, now);
    for (let i = 0; i < (this.quality.rich ? 10 : 5); i++) {
      const sp = r.range(1.5, 4);
      this.glow.emit({ x: at.x, y: at.y, z: at.z, vx: (dir.x + r.range(-0.5, 0.5)) * sp, vy: (dir.y + r.range(-0.2, 0.6)) * sp, vz: (dir.z + r.range(-0.5, 0.5)) * sp, life: r.range(120, 260), size0: 0.06, size1: 0.015, color0: L.flashColor, color1: L.color, alpha: 1.4, drag: 3 }, now);
    }
    this.ring(at, 1.1, 240, now, L.color);
    this.light(at.x, at.y + 0.1, at.z, L.color, 12, 320, now);
    this.shake = Math.max(this.shake, L.shake);
  }

  /**
   * The rail's discharge (WLK-10): a hard white flash at the muzzle, a ring of pressure, and a spray of sparks (blue-white
   * and electric for the Sentinel; green ichor and bone chips for the Thresher) thrown forward.
   */
  private railMuzzle(L: Look, at: Vec, dir: Vec, now: number): void {
    const r = this.rng;
    this.glow.emit({ x: at.x, y: at.y, z: at.z, life: 90, size0: L.flash * 1.5, size1: L.flash * 0.5, color0: 0xffffff, color1: L.flashColor, alpha: 1.5 }, now);
    for (let i = 0; i < (this.quality.rich ? 8 : 4); i++) {
      const sp = r.range(2, 5);
      this.glow.emit({ x: at.x, y: at.y, z: at.z, vx: (dir.x + r.range(-0.4, 0.4)) * sp, vy: (dir.y + r.range(-0.2, 0.5)) * sp, vz: (dir.z + r.range(-0.4, 0.4)) * sp, life: r.range(90, 200), size0: 0.035, size1: 0.01, color0: L.bio ? BIO : RAIL_WHITE, color1: L.bio ? BIO_DEEP : RAIL_BLUE, alpha: 1.4, drag: 4, gravity: L.bio ? 6 : 0 }, now);
    }
    if (L.spike) for (let i = 0; i < 3; i++) this.smoke.emit({ x: at.x, y: at.y, z: at.z, vx: (dir.x + r.range(-0.5, 0.5)) * 1.6, vy: r.range(0.6, 1.4), vz: (dir.z + r.range(-0.5, 0.5)) * 1.6, life: r.range(400, 650), size0: 0.03, size1: 0.025, color0: 0xd9ccb2, alpha: 0.95, gravity: 8 }, now);
    this.ring(at, 0.7, 180, now, L.flashColor);
    this.light(at.x, at.y + 0.1, at.z, L.bio ? BIO : RAIL_BLUE, 7, 160, now);
    this.shake = Math.max(this.shake, L.shake);
  }

  /**
   * A rail charging (WLK-10), `k` 0..1 of the way to the shot: the coils along the barrel light up, `coils` tiles behind the
   * muzzle at `at` (which points along `dir`), and a glow gathers at the muzzle, brighter as it nears the shot. Drawing only.
   */
  railCharge(look: WeaponLook, at: Vec, dir: Vec, coils: readonly number[], k: number, now: number): void {
    const L = LOOKS[look];
    const c = Math.max(0, Math.min(1, k));
    const hot = L.bio ? BIO : RAIL_WHITE;
    for (const d of coils) this.glow.emit({ x: at.x - dir.x * d, y: at.y - dir.y * d, z: at.z - dir.z * d, life: 60, size0: 0.05 + 0.07 * c, size1: 0.04, color0: hot, color1: L.color, alpha: 0.5 + 0.9 * c }, now);
    this.glow.emit({ x: at.x, y: at.y, z: at.z, life: 60, size0: 0.04 + 0.16 * c, size1: 0.05 + 0.1 * c, color0: hot, color1: L.color, alpha: 0.6 + 0.8 * c }, now);
  }

  /**
   * A shard charging to fire (the Monolith's, spec 035), `k` 0..1 of the way to its shot: a glow in the look's colour
   * gathers along the shard behind its point at `at` (pointing along `dir`) and swells at the point, brighter as it nears
   * the shot. `size` scales the glow against the Monolith's (1): every Shardborn beam charges so, small for small units
   * (SHB-45). Drawing only.
   */
  shardCharge(look: WeaponLook, at: Vec, dir: Vec, length: number, k: number, now: number, size = 1): void {
    const L = LOOKS[look];
    const c = Math.max(0, Math.min(1, k));
    for (const f of [0.25, 0.55, 0.85]) this.glow.emit({ x: at.x - dir.x * length * f, y: at.y - dir.y * length * f, z: at.z - dir.z * length * f, life: 60, size0: (0.08 + 0.14 * c) * size, size1: 0.06 * size, color0: L.flashColor, color1: L.color, alpha: 0.35 + 0.9 * c }, now);
    this.glow.emit({ x: at.x, y: at.y, z: at.z, life: 60, size0: (0.05 + 0.22 * c) * size, size1: (0.06 + 0.12 * c) * size, color0: 0xffffff, color1: L.color, alpha: 0.5 + 1.0 * c }, now);
    if (c > 0.6) this.light(at.x, at.y, at.z, L.color, 3 * c * Math.max(0.4, size), 60, now);
  }

  /**
   * Extra blast for the Paladin's cannons (HERO-1): jets of fire to both sides from the muzzle brake, a ring of
   * pressure thrown out from the muzzle, and a thick cloud of gun smoke that rolls forward and lingers.
   */
  private heroMuzzle(at: Vec, dir: Vec, now: number): void {
    const r = this.rng;
    const sx = -dir.z;
    const sz = dir.x;
    for (const side of [1, -1]) {
      for (let i = 0; i < 3; i++) {
        const sp = r.range(1.6, 3);
        this.glow.emit({ x: at.x, y: at.y, z: at.z, vx: (sx * side + dir.x * 0.3) * sp, vy: r.range(0, 0.4), vz: (sz * side + dir.z * 0.3) * sp, life: 90 + i * 25, size0: 0.32, size1: 0.12, color0: 0xffffff, color1: PALADIN_RED, alpha: 1.1, drag: 6 }, now);
      }
    }
    this.ring(at, 1.5, 300, now, PALADIN_FLASH);
    // Dust kicked up off the ground under the guns by the blast.
    const g = this.groundAt(at.x, at.z);
    for (let i = 0; i < (this.quality.rich && !this.busy ? 6 : 2); i++) {
      const a = r.range(0, Math.PI * 2);
      this.smoke.emit({ x: at.x + Math.cos(a) * 0.3, y: g + 0.05, z: at.z + Math.sin(a) * 0.3, vx: Math.cos(a) * r.range(0.8, 1.6), vy: r.range(0.1, 0.3), vz: Math.sin(a) * r.range(0.8, 1.6), life: r.range(900, 1500), size0: 0.2, size1: r.range(0.7, 1.1), color0: 0x9a8a70, color1: 0x6a5e4c, alpha: 0.35, drag: 2.4 }, now);
    }
    const n = this.quality.rich && !this.busy ? 10 : 3;
    for (let i = 0; i < n; i++) {
      const s = r.range(0.4, 1.2);
      this.smoke.emit({ x: at.x + dir.x * 0.2, y: at.y, z: at.z + dir.z * 0.2, vx: dir.x * s * 2.4 + r.range(-0.4, 0.4), vy: r.range(0.1, 0.5), vz: dir.z * s * 2.4 + r.range(-0.4, 0.4), life: r.range(1200, 2200), size0: 0.2, size1: r.range(0.9, 1.4), color0: 0xa8a298, color1: 0x5c5a56, alpha: 0.42, drag: 2.6, gravity: -0.12 }, now);
    }
  }

  /**
   * The Dreadstrider's discharge (HERO-4): a cone of acid spray thrown far forward from the maw, a green ring of
   * pressure and a cloud of hissing vapour that rolls out and lingers.
   */
  private heroSpit(at: Vec, dir: Vec, now: number): void {
    const r = this.rng;
    for (let i = 0; i < (this.quality.rich ? 14 : 6); i++) {
      const sp = r.range(2.5, 5);
      this.glow.emit({ x: at.x, y: at.y, z: at.z, vx: (dir.x + r.range(-0.35, 0.35)) * sp, vy: (dir.y + r.range(0.1, 0.6)) * sp, vz: (dir.z + r.range(-0.35, 0.35)) * sp, life: r.range(300, 600), size0: 0.09, size1: 0.03, color0: BIO, color1: BIO_DEEP, alpha: 1, drag: 1.5, gravity: 7 }, now);
    }
    this.ring(at, 1.3, 320, now, BIO);
    const n = this.quality.rich && !this.busy ? 8 : 3;
    for (let i = 0; i < n; i++) {
      const s = r.range(0.4, 1.2);
      this.smoke.emit({ x: at.x + dir.x * 0.3, y: at.y, z: at.z + dir.z * 0.3, vx: dir.x * s * 2 + r.range(-0.4, 0.4), vy: r.range(0.1, 0.4), vz: dir.z * s * 2 + r.range(-0.4, 0.4), life: r.range(1100, 1900), size0: 0.2, size1: r.range(0.8, 1.2), color0: 0x8ab050, color1: 0x3a4a2a, alpha: 0.32, drag: 2.4, gravity: -0.1 }, now);
    }
    this.light(at.x, at.y + 0.2, at.z, BIO, 9, 260, now);
    this.shake = Math.max(this.shake, LOOKS.heroAcid.shake);
  }

  /**
   * A Vrax weapon's discharge (R3D-12): a glowing spit burst fanning forward from the mouth or stinger, droplets that
   * arc and fall, a breath of green vapour and a green glow, in place of a fire flash.
   */
  private spit(L: Look, at: Vec, dir: Vec, now: number): void {
    const r = this.rng;
    const f = L.flash;
    const t = acidOf(L);
    this.glow.emit({ x: at.x, y: at.y, z: at.z, life: 90, size0: f * 1.3, size1: f * 0.5, color0: t.hot, color1: t.deep, alpha: 0.85 }, now);
    const n = this.quality.rich ? 7 : 3;
    for (let i = 0; i < n; i++) {
      const sp = r.range(1.2, 3.2);
      const sx = r.range(-0.6, 0.6);
      const sz = r.range(-0.6, 0.6);
      this.glow.emit({ x: at.x, y: at.y, z: at.z, vx: (dir.x + sx * 0.5) * sp, vy: (dir.y + r.range(0, 0.5)) * sp, vz: (dir.z + sz * 0.5) * sp, life: r.range(180, 380), size0: f * 0.4, size1: f * 0.12, color0: t.hot, color1: t.deep, alpha: 0.9, drag: 3, gravity: 5 }, now);
    }
    if (this.quality.rich && !this.busy) this.smoke.emit({ x: at.x + dir.x * f, y: at.y + dir.y * f, z: at.z + dir.z * f, vx: dir.x * 0.6, vy: 0.2, vz: dir.z * 0.6, life: 650, size0: f * 0.5, size1: f * 2, color0: 0x7aa04a, color1: 0x3a4a2a, alpha: 0.3, drag: 2 }, now);
    this.light(at.x, at.y + 0.1, at.z, t.hot, f * 6, 140 + f * 140, now);
    if (L.shake > 0) this.shake = Math.max(this.shake, L.shake);
  }

  /**
   * A shot from `from` to `to`: straight tracers fly at their look's speed; others take `flightMs` (from the sim). A held
   * beam given its `source` muzzle keeps its start on that muzzle as the shooter turns and moves while it is held.
   */
  shot(look: WeaponLook, from: Vec, to: Vec, flightMs: number, now: number, elite = false, source?: THREE.Object3D, holdMs?: number): void {
    const L = LOOKS[look];
    if (look === 'claw') {
      this.impact(L, to, now, 0);
      return;
    }
    if (L.rail) {
      // The rail hits at once (WLK-10): the spark burst flies as the streak appears, and the streak then fades.
      this.impact(L, to, now, 0);
      this.shots.push({ look: L, from: from.clone(), to: to.clone(), born: now, dur: L.rail, straight: true, splash: 0, lastTrail: now, color: elite ? ELITE_SHOT : L.color, rail: true });
      return;
    }
    if (L.beam) {
      // A continuous beam still held from this muzzle is renewed, not restarted: it now ends at `to` and stays on.
      // `holdMs`: how long the simulation says this beam holds from now (SHB-13), when it says so.
      const hold = holdMs !== undefined && L.hold ? Math.max(holdMs, PRISM_BEAM_MS) : L.beam;
      const held = L.hold && source ? this.heldBeam(source, L) : undefined;
      if (held) {
        held.to.copy(to);
        held.dur = now - held.born + hold;
        return;
      }
      // The lance burns at once (SKM-4): the hit flashes as the beam lands, and the beam is held for a moment.
      this.impact(L, to, now, 0);
      this.glow.emit({ x: to.x, y: to.y, z: to.z, life: 140, size0: 0.32, size1: 0.12, color0: 0xffffff, color1: L.flashColor, alpha: 1.4 * glowOf(L) }, now);
      this.shots.push({ look: L, from: from.clone(), to: to.clone(), born: now, dur: hold, straight: true, splash: 0, lastTrail: now, color: elite ? ELITE_SHOT : L.color, beam: true, source });
      return;
    }
    const straight = L.speed > 0;
    this.shots.push({ look: L, from: from.clone(), to: to.clone(), born: now, dur: shotDuration(look, from.distanceTo(to), flightMs), straight, splash: 0, lastTrail: now, color: elite ? ELITE_SHOT : L.color });
  }

  /** The continuous beam of look `L` that `source` is holding, if any. */
  private heldBeam(source: THREE.Object3D, L: Look): Shot | undefined {
    return this.shots.find((s) => s.beam && s.source === source && s.look === L && this.clock - s.born < s.dur);
  }

  /**
   * End the continuous beam of `look` that `source` is holding, if any (SHB-14): a lens whose beam joins a Focus drops its
   * own laser as the thicker joined beam takes over.
   */
  release(source: THREE.Object3D | undefined, look: WeaponLook): void {
    const held = source && LOOKS[look].hold ? this.heldBeam(source, LOOKS[look]) : undefined;
    if (held) held.dur = Math.max(0, this.clock - held.born);
  }

  /** Whether `source` is holding a continuous beam of `look` (spec 035), so its muzzle flash is not repeated each tick. */
  holding(source: THREE.Object3D | undefined, look: WeaponLook): boolean {
    return !!source && !!LOOKS[look].hold && this.heldBeam(source, LOOKS[look]) !== undefined;
  }

  /** The simulation's splash explosion at `at`: drawn by a projectile landing there, else on its own. */
  splash(at: Vec, r: number, now: number): void {
    // A held crystal beam with a splash (the Heartstone's, LSR-3) bursts once where it burns, in its own colours, not in fire.
    for (const s of this.shots) {
      if (s.beam && s.look.crystal && this.clock - s.born < s.dur && s.to.distanceTo(at) < 0.9) {
        if (s.splash === 0) {
          s.splash = Math.max(0.5, r);
          this.impact(s.look, at, now, s.splash);
        }
        return;
      }
    }
    // Frame timing can put the explosion a little before or after the projectile's own arrival.
    for (const s of this.shots) {
      if (!s.straight && s.splash === 0 && s.born + s.dur - now < 250 && s.to.distanceTo(at) < 0.9) {
        s.splash = Math.max(0.5, r);
        return;
      }
    }
    const landed = this.landed.find((l) => now - l.at < 250 && l.to.distanceTo(at) < 0.9);
    if (landed) this.impact(landed.look, at, now, Math.max(0.5, r));
    else this.explosion(at, 0.4 + r * 0.4, now, 0xffa040);
  }

  /** Have the projectile just fired at `to` burst over radius `r` where it lands (the preview's stand-in for the simulation's splash). */
  landSplash(to: Vec, r: number): void {
    const s = this.shots[this.shots.length - 1];
    if (s && !s.straight && !s.beam && !s.rail && s.to.distanceTo(to) < 1e-3) s.splash = Math.max(0.5, r);
  }

  /** Projectiles that landed without a splash in the last moments, so a late splash explosion can still match them. */
  private landed: { look: Look; to: Vec; at: number }[] = [];

  /** A fireball with smoke, sparks, debris, light, a shockwave and a scorch mark (`size` ~ radius in tiles). */
  /** A fireball with sparks and smoke; `dim` scales its brightness (shot impacts are dimmer than deaths, R3D-12). */
  explosion(at: Vec, size: number, now: number, tint = 0xffa040, dim = 1): void {
    const r = this.rng;
    const rich = this.quality.rich;
    this.glow.emit({ x: at.x, y: at.y + 0.1, z: at.z, life: 160, size0: size * 2.2, size1: size * 3, color0: 0xffffff, color1: 0xffe0a0, alpha: 1.8 * dim }, now);
    const fire = rich ? 9 : 5;
    for (let i = 0; i < fire; i++) {
      const a = r.range(0, Math.PI * 2);
      const out = r.range(0.4, 1.6) * size;
      this.glow.emit({ x: at.x + Math.cos(a) * size * 0.2, y: at.y + r.range(0.05, 0.3) * size, z: at.z + Math.sin(a) * size * 0.2, vx: Math.cos(a) * out, vy: r.range(0.4, 1.4) * size, vz: Math.sin(a) * out, life: r.range(380, 750) * (0.7 + size * 0.3), size0: size * r.range(0.6, 1.1), size1: size * r.range(1.2, 1.9), color0: 0xffe8b0, color1: tint === 0xffa040 ? 0xc02810 : tint, alpha: 1.3 * dim, drag: 3, gravity: -0.6, delay: r.range(0, 60) }, now);
    }
    const sparks = rich ? 12 : 5;
    for (let i = 0; i < sparks; i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(1.5, 4) * Math.sqrt(size);
      this.glow.emit({ x: at.x, y: at.y + 0.1, z: at.z, vx: Math.cos(a) * sp, vy: r.range(1.5, 4), vz: Math.sin(a) * sp, life: r.range(450, 1000), size0: 0.045, size1: 0.015, color0: 0xffe0a0, color1: 0xff5018, alpha: 1.3 * dim, gravity: 6, drag: 0.5 }, now);
    }
    // A dark column of smoke that billows up and spreads: puffs leave one after another, rise on their own heat and
    // swell, with a low skirt rolling outward along the ground (R3D-26).
    const column = rich ? 10 : 3;
    for (let i = 0; i < column; i++) {
      const a = r.range(0, Math.PI * 2);
      const k = i / column;
      this.smoke.emit({ x: at.x + Math.cos(a) * size * 0.25, y: at.y + (0.15 + k * 0.5) * size, z: at.z + Math.sin(a) * size * 0.25, vx: Math.cos(a) * 0.3 * size, vy: r.range(0.9, 1.7) * size, vz: Math.sin(a) * 0.3 * size, life: r.range(2000, 3200) * (0.7 + size * 0.3), size0: size * (0.5 + k * 0.3), size1: size * (1.5 + k * 1.1), color0: k < 0.4 ? 0x24211e : 0x33302c, color1: 0x5c5853, alpha: 0.92, drag: 1.3, gravity: -0.45, delay: 60 + k * 600 + r.range(0, 120) }, now);
    }
    if (rich) {
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + r.range(-0.4, 0.4);
        this.smoke.emit({ x: at.x, y: at.y + 0.08, z: at.z, vx: Math.cos(a) * 1.1 * size, vy: 0.12, vz: Math.sin(a) * 1.1 * size, life: r.range(1100, 1700), size0: size * 0.4, size1: size * 1.3, color0: 0x4a4540, color1: 0x6a655e, alpha: 0.6, drag: 1.8, delay: r.range(40, 160) }, now);
      }
    }
    if (rich) {
      for (let i = 0; i < 8; i++) {
        const a = r.range(0, Math.PI * 2);
        const sp = r.range(1, 3) * Math.sqrt(size);
        this.smoke.emit({ x: at.x, y: at.y + 0.1, z: at.z, vx: Math.cos(a) * sp, vy: r.range(2, 4.5), vz: Math.sin(a) * sp, life: r.range(600, 1100), size0: 0.06, size1: 0.05, color0: 0x1c1a18, alpha: 0.95, gravity: 9 }, now);
      }
    }
    this.light(at.x, at.y + 0.6, at.z, 0xff8a40, 10 * size * dim * dim, 420 + size * 300, now);
    if (size >= 0.55) {
      this.ring(at, size * 2.4, 450, now);
      this.scorch(at, size * 1.6, now);
      this.shake = Math.max(this.shake, 0.03 * size);
    }
  }

  /** Dust kicked up behind a moving vehicle. */
  dust(at: Vec, amount: number, now: number): void {
    if (!this.quality.rich || this.busy) return;
    const r = this.rng;
    this.smoke.emit({ x: at.x + r.range(-0.1, 0.1), y: 0.05, z: at.z + r.range(-0.1, 0.1), vx: r.range(-0.15, 0.15), vy: r.range(0.1, 0.3), vz: r.range(-0.15, 0.15), life: r.range(500, 850), size0: 0.1 * amount, size1: 0.5 * amount, color0: 0xb09a72, color1: 0x9c8a66, alpha: 0.3, drag: 1.8 }, now);
  }

  /** Smoke (and, when `fire`, flames) rising from a damaged building or wreck. */
  burn(at: Vec, fire: boolean, scale: number, now: number): void {
    if (this.busy && !fire) return;
    const r = this.rng;
    // A plume that climbs, widens and thins out.
    this.smoke.emit({ x: at.x + r.range(-0.08, 0.08) * scale, y: at.y, z: at.z + r.range(-0.08, 0.08) * scale, vx: 0.1 + r.range(-0.06, 0.06), vy: r.range(0.5, 0.8), vz: 0.05 + r.range(-0.06, 0.06), life: r.range(2400, 3800), size0: 0.16 * scale, size1: r.range(0.9, 1.3) * scale, color0: fire ? 0x1c1a19 : 0x2c2a28, color1: 0x5f5b56, alpha: 0.62, drag: 0.7, gravity: -0.2 }, now);
    if (fire) {
      // A tongue of flame and a hot core, so a burning building reads at a glance.
      this.glow.emit({ x: at.x + r.range(-0.12, 0.12) * scale, y: at.y, z: at.z + r.range(-0.12, 0.12) * scale, vy: r.range(0.5, 0.9), life: r.range(260, 640), size0: r.range(0.18, 0.3) * scale, size1: 0.05 * scale, color0: 0xffc060, color1: 0xff3a10, alpha: 1, drag: 1.2, gravity: -0.7 }, now);
      this.glow.emit({ x: at.x, y: at.y - 0.05, z: at.z, life: 160, size0: 0.16 * scale, size1: 0.12 * scale, color0: 0xffe0a0, color1: 0xff7020, alpha: 0.7 }, now);
    }
  }

  /**
   * A damaged building's plume (R3D-20): thick dark smoke that climbs well above the roof and, when `fire`, big flames
   * with embers and a flickering firelight. Heavier than `burn` (wrecks), so a struggling building reads from afar.
   */
  buildingDamage(at: Vec, fire: boolean, scale: number, now: number): void {
    const r = this.rng;
    for (let i = 0; i < 2; i++) {
      this.smoke.emit({ x: at.x + r.range(-0.12, 0.12) * scale, y: at.y + i * 0.1, z: at.z + r.range(-0.12, 0.12) * scale, vx: 0.18 + r.range(-0.06, 0.06), vy: r.range(0.6, 1.0), vz: 0.1 + r.range(-0.06, 0.06), life: r.range(3000, 4600), size0: 0.22 * scale, size1: 1.25 * scale, color0: fire ? 0x141211 : 0x262422, color1: 0x55514c, alpha: 0.85, drag: 0.5, gravity: -0.06 }, now);
    }
    if (!fire) return;
    for (let i = 0; i < 2; i++) this.glow.emit({ x: at.x + r.range(-0.15, 0.15) * scale, y: at.y - 0.05, z: at.z + r.range(-0.15, 0.15) * scale, vy: r.range(0.6, 1.1), life: r.range(450, 780), size0: 0.36 * scale, size1: 0.08 * scale, color0: 0xffc060, color1: 0xff3a10, alpha: 1.4, drag: 1, gravity: -0.6 }, now);
    this.glow.emit({ x: at.x, y: at.y - 0.08, z: at.z, life: 200, size0: 0.22 * scale, size1: 0.16 * scale, color0: 0xffe0a0, color1: 0xff7020, alpha: 1 }, now);
    if (r.next() < 0.35) this.glow.emit({ x: at.x, y: at.y, z: at.z, vx: r.range(-0.5, 0.5), vy: r.range(1.4, 2.4), vz: r.range(-0.5, 0.5), life: r.range(700, 1100), size0: 0.035, size1: 0.015, color0: 0xffd080, color1: 0xff5010, alpha: 1.4, drag: 0.6, gravity: -0.2 }, now);
    if (r.next() < 0.12) this.light(at.x, at.y + 0.3, at.z, 0xff8a40, 1.6 * scale, 260, now);
  }

  /**
   * A hero's death (HERO-3): internal blasts ripple through it for over a second, then a great final blast throws a
   * shockwave and debris, and the wreck burns and smokes for several seconds while the ground shakes. Vrax heroes burst
   * in acid and ichor instead of fire. `size` is the hero's drawn size in tiles.
   */
  heroDeath(at: Vec, organic: boolean, size: number, now: number): void {
    const r = this.rng;
    const tint = organic ? 0x80e020 : 0xffa040;
    const pop = (p: Vec, s: number, t: number): void => {
      if (organic) this.acidBurst(p, s, t);
      this.explosion(p, s, t, tint);
    };
    pop(at.clone().setY(at.y + size * 0.5), 0.7, now);
    for (let i = 0; i < 7; i++) {
      const a = r.range(0, Math.PI * 2);
      const p = new THREE.Vector3(at.x + Math.cos(a) * size * 0.35, at.y + r.range(0.2, 0.8) * size, at.z + Math.sin(a) * size * 0.35);
      this.after(now + 120 + i * 170, (t) => {
        pop(p, 0.55 + 0.1 * (i % 3), t);
        if (organic) this.splatter(p, true, t);
      });
    }
    this.after(now + 1350, (t) => {
      pop(at.clone().setY(at.y + size * 0.3), 1.6, t);
      this.ring(at, size * 2.6, 700, t, organic ? 0xc8ff70 : 0xffd8a0);
      this.ring(at, size * 1.6, 500, t);
      this.shake = Math.max(this.shake, 0.3);
      // Debris thrown out and falling back.
      for (let i = 0; i < (this.quality.rich ? 24 : 10); i++) {
        const a = r.range(0, Math.PI * 2);
        const sp = r.range(1.5, 4.5);
        this.smoke.emit({ x: at.x, y: at.y + size * 0.4, z: at.z, vx: Math.cos(a) * sp, vy: r.range(3, 6), vz: Math.sin(a) * sp, life: r.range(900, 1500), size0: 0.1, size1: 0.08, color0: organic ? 0x3a2034 : 0x222020, alpha: 0.95, gravity: 9 }, t);
      }
      // The wreck keeps burning and smoking.
      for (let k = 0; k < 14; k++) this.after(t + k * 450, (u) => this.buildingDamage(new THREE.Vector3(at.x + r.range(-0.3, 0.3) * size, at.y + 0.2, at.z + r.range(-0.3, 0.3) * size), !organic || k % 2 === 0, 1.4 + size * 0.3, u));
    });
    this.shake = Math.max(this.shake, 0.18);
  }

  /**
   * A walker's death (WLK-11): a spurt from its buckling joints at once, then, as it drops onto its body, a burst bigger
   * than a tank's and smaller than a hero's (HERO-3): one blast with a shock ring and thrown debris, and a wreck that
   * burns and smokes for a few seconds. A Vrax walker bursts in acid and ichor instead of fire. `size` is its drawn height.
   */
  walkerDeath(at: Vec, organic: boolean, size: number, now: number): void {
    const r = this.rng;
    const tint = organic ? 0x80e020 : 0xffa040;
    const mid = at.clone().setY(at.y + size * 0.45);
    if (organic) this.splatter(mid, true, now);
    else this.sparks(mid, 'metal', now);
    this.after(now + WALKER_BURST_MS, (t) => {
      const p = at.clone().setY(at.y + 0.2);
      if (organic) this.acidBurst(p, 0.7, t);
      this.explosion(p, 1.05, t, tint);
      this.ring(at, size * 1.7, 520, t, organic ? 0xc8ff70 : 0xffd8a0);
      this.shake = Math.max(this.shake, 0.14);
      for (let i = 0; i < (this.quality.rich ? 14 : 6); i++) {
        const a = r.range(0, Math.PI * 2);
        const sp = r.range(1.2, 3.5);
        this.smoke.emit({ x: at.x, y: at.y + 0.3, z: at.z, vx: Math.cos(a) * sp, vy: r.range(2.5, 5), vz: Math.sin(a) * sp, life: r.range(800, 1300), size0: 0.08, size1: 0.06, color0: organic ? 0x3a2034 : 0x222020, alpha: 0.95, gravity: 9 }, t);
      }
      for (let k = 0; k < 6; k++) this.after(t + 200 + k * 500, (u) => this.buildingDamage(new THREE.Vector3(at.x + r.range(-0.25, 0.25), at.y + 0.15, at.z + r.range(-0.25, 0.25)), !organic || k % 2 === 0, 1 + size * 0.2, u));
    });
  }

  /** Light steam from vents and cooling towers. */
  steam(at: Vec, now: number): void {
    if (this.busy) return;
    const r = this.rng;
    this.smoke.emit({ x: at.x + r.range(-0.05, 0.05), y: at.y, z: at.z + r.range(-0.05, 0.05), vx: 0.12, vy: r.range(0.35, 0.55), vz: 0.06, life: r.range(1800, 2600), size0: 0.15, size1: 0.6, color0: 0xd8dce0, color1: 0xb8bcc2, alpha: 0.28, drag: 0.4 }, now);
  }

  /**
   * A squad run over by a heavy vehicle (BAL-2): a puff of dirt and dust and a scuffed track mark for Aegis infantry, a
   * dark ichor splat and a fading pool for Vrax.
   */
  crushed(at: Vec, organic: boolean, now: number): void {
    const r = this.rng;
    const n = this.quality.rich ? 10 : 5;
    for (let i = 0; i < n; i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(0.3, 0.9);
      this.smoke.emit({ x: at.x, y: at.y + 0.05, z: at.z, vx: Math.cos(a) * sp, vy: r.range(0.15, 0.5), vz: Math.sin(a) * sp, life: r.range(700, 1200), size0: 0.12, size1: 0.5, color0: organic ? 0x3a4a2a : 0x8a7a5e, color1: organic ? 0x2a3020 : 0x9a8c72, alpha: 0.5, drag: 2 }, now);
    }
    if (organic) {
      this.splatter(at, true, now);
      this.puddle(at, 0.45, now, 0x5f9a20, 3200);
    } else this.scorch(at, 0.45, now);
  }

  /** Green ichor for dying aliens; dark oil and sparks for machines. */
  splatter(at: Vec, organic: boolean, now: number): void {
    const r = this.rng;
    for (let i = 0; i < 10; i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(0.6, 1.8);
      (organic ? this.glow : this.smoke).emit({ x: at.x, y: at.y + 0.1, z: at.z, vx: Math.cos(a) * sp, vy: r.range(0.8, 2), vz: Math.sin(a) * sp, life: r.range(400, 800), size0: 0.06, size1: 0.04, color0: organic ? 0x9dff3c : 0x18161a, alpha: organic ? 1 : 0.9, gravity: 6 }, now);
    }
  }

  private impact(L: Look, at: Vec, now: number, splash: number): void {
    const r = this.rng;
    if (L.crystal) {
      this.crystalBurst(L, at, splash, now);
      return;
    }
    if (L.hit === 'rail') {
      // A rail strike (WLK-10): a hard flash and a sharp burst of fast sparks, blue-white, or green ichor for the Thresher.
      this.glow.emit({ x: at.x, y: at.y, z: at.z, life: 110, size0: 0.42, size1: 0.14, color0: 0xffffff, color1: L.flashColor, alpha: 1.6 }, now);
      for (let i = 0; i < (this.quality.rich ? 16 : 8); i++) {
        const a = r.range(0, Math.PI * 2);
        const sp = r.range(2, 5.5);
        this.glow.emit({ x: at.x, y: at.y, z: at.z, vx: Math.cos(a) * sp, vy: r.range(0.5, 3.5), vz: Math.sin(a) * sp, life: r.range(160, 380), size0: 0.04, size1: 0.012, color0: L.bio ? BIO : RAIL_WHITE, color1: L.bio ? BIO_DEEP : RAIL_BLUE, alpha: 1.5, drag: 2, gravity: L.bio ? 8 : 5 }, now);
      }
      if (L.bio) this.splatter(at, true, now);
      this.light(at.x, at.y + 0.15, at.z, L.bio ? BIO : RAIL_BLUE, 4, 160, now);
      if (this.quality.rich) this.smoke.emit({ x: at.x, y: at.y, z: at.z, vy: 0.4, life: 600, size0: 0.08, size1: 0.35, color0: L.bio ? 0x6a8a30 : 0x8a8a90, alpha: 0.35, drag: 2 }, now);
      return;
    }
    if (L.hit === 'blast' || splash > 0) {
      if (L === LOOKS.heroAcid) {
        // A Dreadstrider glob lands in a wide splash with a green shock ring (HERO-4).
        this.acidBurst(at, 0.55 + splash * 0.45, now);
        this.ring(at, 1.6, 460, now, BIO);
        this.light(at.x, at.y + 0.3, at.z, BIO, 10, 320, now);
        this.shake = Math.max(this.shake, 0.06);
      } else if (L.hit === 'acid') this.acidBurst(at, 0.4 + splash * 0.35, now);
      // Aegis shells and rockets burst dimmer than a death, so a firefight does not flood the screen with light.
      else if (L === LOOKS.heroCannon) {
        // A Paladin shell lands hard (HERO-4): a great burst, a shockwave and thrown earth, still dimmer than a death.
        this.explosion(at, 0.95, now, PALADIN_RED, SHOT_BLAST_DIM);
        this.ring(at, 1.9, 480, now, PALADIN_FLASH);
        this.shake = Math.max(this.shake, 0.07);
        for (let i = 0; i < (this.quality.rich ? 12 : 4); i++) {
          const a = r.range(0, Math.PI * 2);
          const sp = r.range(1, 2.6);
          this.smoke.emit({ x: at.x, y: at.y + 0.05, z: at.z, vx: Math.cos(a) * sp, vy: r.range(2.2, 4), vz: Math.sin(a) * sp, life: r.range(600, 1000), size0: 0.07, size1: 0.05, color0: 0x3a3228, alpha: 0.9, gravity: 9 }, now);
        }
      } else if (L === LOOKS.barrage) this.explosion(at, BARRAGE_BURST, now, 0xffa040, SHOT_BLAST_DIM);
      else if (L === LOOKS.missile) this.explosion(at, splash > 0 ? 0.4 + splash * 0.4 : 0.32, now, PALADIN_RED, SHOT_BLAST_DIM);
      else this.explosion(at, splash > 0 ? 0.4 + splash * 0.4 : L === LOOKS.cannon ? 0.45 : 0.32, now, 0xffa040, SHOT_BLAST_DIM);
      return;
    }
    if (L.hit === 'acid') {
      if (L === LOOKS.acidBlob) {
        // The Carapace's blob splatters wide, with a ring, in its own emerald (HVY-5).
        this.acidBurst(at, 0.45, now, acidOf(L));
        this.ring(at, 0.8, 300, now, acidOf(L).hot);
      } else this.acidBurst(at, 0.25, now);
      return;
    }
    if (L.hit === 'slash') {
      // Three raking claw arcs that glow and fade, a spatter of ichor and a pulse of light (R3D-12).
      const a = r.range(0, Math.PI);
      for (let c = 0; c < 3; c++) {
        const off = (c - 1) * 0.05;
        const p = (t: number): Vec => {
          // A shallow downward arc across the target, each claw a little apart.
          const u = t * 2 - 1;
          return new THREE.Vector3(Math.cos(a) * u * 0.22 - Math.sin(a) * off, 0.16 - u * 0.12 - Math.abs(u) * 0.04, Math.sin(a) * u * 0.22 + Math.cos(a) * off).add(at);
        };
        for (let k = 0; k < 4; k++) this.streakFlash(p(k / 4), p((k + 1) / 4), now);
      }
      for (let i = 0; i < (this.quality.rich ? 8 : 4); i++) {
        const b = r.range(0, Math.PI * 2);
        this.glow.emit({ x: at.x, y: at.y + 0.1, z: at.z, vx: Math.cos(b) * r.range(0.4, 1.4), vy: r.range(0.6, 1.6), vz: Math.sin(b) * r.range(0.4, 1.4), life: r.range(300, 550), size0: 0.035, size1: 0.02, color0: BIO, color1: BIO_DEEP, alpha: 1, gravity: 7 }, now);
      }
      this.light(at.x, at.y + 0.2, at.z, BIO, 1.8, 140, now);
    }
    const n = L.hit === 'slash' ? 6 : 4;
    for (let i = 0; i < n; i++) {
      const a = r.range(0, Math.PI * 2);
      this.glow.emit({ x: at.x, y: at.y, z: at.z, vx: Math.cos(a) * r.range(0.6, 1.8), vy: r.range(0.5, 1.8), vz: Math.sin(a) * r.range(0.6, 1.8), life: r.range(140, 300), size0: 0.04, size1: 0.015, color0: L.hit === 'bone' ? 0xb6ff5c : L.color, alpha: L.bio ? 1.5 : 0.95, gravity: 6 }, now);
    }
    // Stings and spines burst in a small green puff with a glint of light.
    if (L.bio && L.hit !== 'slash') {
      this.glow.emit({ x: at.x, y: at.y, z: at.z, life: 160, size0: 0.08, size1: 0.18, color0: BIO, color1: BIO_DEEP, alpha: 0.65 }, now);
      this.light(at.x, at.y + 0.15, at.z, BIO, 1.2, 120, now);
    }
    if (this.quality.rich) this.smoke.emit({ x: at.x, y: at.y, z: at.z, vy: 0.3, life: 450, size0: 0.06, size1: 0.22, color0: 0x8a7a5e, alpha: 0.35, drag: 2 }, now);
  }

  /**
   * A Shardborn hit (spec 035): a flash and a spray of glowing crystal splinters in the weapon's own colours; with `splash`,
   * a wide burst over the area with a ring of light and a ring of splinters thrown out to its edge.
   */
  private crystalBurst(L: Look, at: Vec, splash: number, now: number): void {
    const r = this.rng;
    const big = splash > 0;
    const dim = glowOf(L);
    this.glow.emit({ x: at.x, y: at.y + 0.05, z: at.z, life: big ? 220 : 120, size0: big ? 0.5 + splash * 0.5 : 0.26 * dim, size1: big ? 0.9 + splash * 0.6 : 0.1, color0: dim < 1 ? L.flashColor : 0xffffff, color1: L.color, alpha: big ? 1.6 : 1.3 * dim }, now);
    const n = (big ? 14 : dim < 1 ? 3 : 6) * (this.quality.rich ? 1 : 0.5);
    for (let i = 0; i < n; i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = big ? r.range(1.5, 2.5) * splash : r.range(0.8, 2.2);
      this.glow.emit({ x: at.x, y: at.y + 0.05, z: at.z, vx: Math.cos(a) * sp, vy: r.range(0.8, 2.6), vz: Math.sin(a) * sp, life: r.range(220, 460), size0: 0.045, size1: 0.015, color0: i % 2 ? L.color : L.flashColor, color1: L.color, alpha: 1.3 * dim, gravity: 7, drag: 1 }, now);
    }
    if (big && L.heavy) {
      // A massive beam's burst (LSR-3): a ring of light rolling out to the edge of the splash, and the ground burning pink
      // in a ring of flames rising all round it while the white-hot heart fades.
      this.ring(at, splash, 420, now, L.color);
      this.ring(at, splash * 0.6, 300, now, L.flashColor);
      const m = this.quality.rich ? 16 : 8;
      for (let i = 0; i < m; i++) {
        const a = (i / m) * Math.PI * 2 + r.range(-0.15, 0.15);
        const d = splash * r.range(0.35, 0.95);
        this.glow.emit({ x: at.x + Math.cos(a) * d, y: at.y + 0.05, z: at.z + Math.sin(a) * d, vy: r.range(0.6, 1.6), life: r.range(380, 700), size0: 0.16, size1: 0.05, color0: i % 2 ? L.flashColor : L.color, color1: L.color, alpha: 1.1, drag: 1 }, now);
      }
      this.glow.emit({ x: at.x, y: at.y + 0.1, z: at.z, life: 520, size0: splash * 1.2, size1: splash * 0.4, color0: L.color, color1: SHARD_VIOLET_DEEP, alpha: 0.8 }, now);
      this.shake = Math.max(this.shake, L.shake);
    } else if (big) {
      this.ring(at, 1.2 + splash * 1.4, 460, now, L.color);
      this.shake = Math.max(this.shake, Math.max(0.04, L.shake));
    }
    if (L.shard) {
      // Real crystal fragments: a few small chips where a shard strikes, a wide spray of them where a blast bursts.
      const count = big ? (this.quality.rich ? 14 : 7) : 3;
      for (let i = 0; i < count; i++) {
        const a = r.range(0, Math.PI * 2);
        const sp = big ? r.range(1.2, 2.6) * Math.max(1, splash) : r.range(0.6, 1.4);
        this.fragments.push({
          at: at.clone().setY(at.y + 0.05),
          vel: new THREE.Vector3(Math.cos(a) * sp, r.range(1.5, big ? 4 : 2.4), Math.sin(a) * sp),
          born: now,
          life: r.range(big ? 500 : 260, big ? 850 : 420),
          size: big ? L.shard * r.range(0.18, 0.34) : L.shard * r.range(0.25, 0.4),
          color: i % 3 === 0 ? L.flashColor : L.color,
          spin: r.range(-12, 12),
        });
      }
      if (this.fragments.length > FRAGMENT_CAP) this.fragments.splice(0, this.fragments.length - FRAGMENT_CAP);
    }
    if (dim >= 1 || big) this.light(at.x, at.y + 0.2, at.z, L.color, big ? 6 + splash * 4 : 1.6, big ? 300 : 140, now);
  }

  /** A Shardborn shot's area burst at `at` (spec 035), drawn by the preview where the simulation would report the splash. */
  burst(look: WeaponLook, at: Vec, radius: number, now: number): void {
    this.impact(LOOKS[look], at, now, radius);
    // A beam that has burst so (the Heartstone's, LSR-3) does not burst again on the simulation's splash.
    const held = this.shots.find((s) => s.beam && s.look === LOOKS[look] && s.splash === 0 && s.to.distanceTo(at) < 0.9);
    if (held) held.splash = radius;
  }

  private flashes: { tail: Vec; head: Vec; born: number }[] = [];

  private streakFlash(tail: Vec, head: Vec, now: number): void {
    this.flashes.push({ tail: tail.clone(), head: head.clone(), born: now });
  }

  private acidBurst(at: Vec, size: number, now: number, t: AcidTint = VRAX_ACID): void {
    const r = this.rng;
    const vrax = t === VRAX_ACID;
    // A splash crown of glowing acid, then bubbles that keep rising and popping from the puddle (R3D-12).
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + r.range(-0.3, 0.3);
      this.glow.emit({ x: at.x, y: at.y + 0.04, z: at.z, vx: Math.cos(a) * size * 2.4, vy: r.range(1.6, 2.6), vz: Math.sin(a) * size * 2.4, life: r.range(380, 520), size0: 0.045, size1: 0.02, color0: t.hot, color1: t.deep, alpha: 1.05, drag: 1.5, gravity: 9 }, now);
    }
    for (let i = 0; i < (this.quality.rich ? 9 : 4); i++) {
      const a = r.range(0, Math.PI * 2);
      const d = Math.sqrt(r.next()) * size * 0.7;
      this.glow.emit({ x: at.x + Math.cos(a) * d, y: at.y + 0.02, z: at.z + Math.sin(a) * d, vy: r.range(0.15, 0.35), life: r.range(300, 500), size0: 0.02, size1: 0.05, color0: t.hot, color1: t.deep, alpha: 0.9, delay: r.range(150, 1600) }, now);
    }
    this.puddle(at, size, now, t.hot);
    this.glow.emit({ x: at.x, y: at.y + 0.05, z: at.z, life: 220, size0: size * 1.4, size1: size * 2, color0: t.pale, color1: vrax ? 0x60b018 : t.deep, alpha: 1.1 }, now);
    for (let i = 0; i < 10; i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(0.5, 2) * size * 2;
      this.glow.emit({ x: at.x, y: at.y + 0.05, z: at.z, vx: Math.cos(a) * sp, vy: r.range(0.6, 2), vz: Math.sin(a) * sp, life: r.range(300, 650), size0: 0.07, size1: 0.03, color0: vrax ? 0xc8ff4a : t.hot, color1: vrax ? 0x5a9a10 : t.deep, alpha: 1.3, gravity: 6 }, now);
    }
    for (let i = 0; i < (this.quality.rich ? 5 : 2); i++) this.smoke.emit({ x: at.x + r.range(-0.1, 0.1), y: at.y + 0.1, z: at.z + r.range(-0.1, 0.1), vy: r.range(0.2, 0.5), life: r.range(1000, 1700), size0: size * 0.5, size1: size * 1.6, color0: 0x6a8a30, color1: 0x3a4a2a, alpha: 0.45, drag: 1 }, now);
    this.light(at.x, at.y + 0.3, at.z, vrax ? 0xa0ff40 : t.hot, 4 * size, 260, now);
    if (size >= 0.5) {
      this.scorch(at, size * 1.4, now);
      this.ring(at, size * 2, 380, now, t.hot);
    }
  }

  /**
   * A harvester at work this frame (R3D-19): what it throws or drops comes from `from` (its cutter, maw or bed lip) and
   * goes toward `to` (its bed, or the intake below). Called every frame while it works; it stops a moment after.
   */
  harvest(id: number, from: Vec, to: Vec, organic: boolean, unload: boolean, now: number): void {
    let l = this.links.get(id);
    if (!l) {
      l = { from: from.clone(), to: to.clone(), until: 0, organic, unload, last: -1e9, seed: (id * 7919) % 97 };
      this.links.set(id, l);
    }
    l.from.copy(from);
    l.to.copy(to);
    l.organic = organic;
    l.unload = unload;
    l.until = now + 160;
  }

  /**
   * Draw the working harvesters (R3D-19). Mining: crystal chips and grit kicked up at the cutter (or the gorger's maw)
   * and thrown into the hopper (`to`). Unloading: crystals tumbling off the tipped bed's lip (or a glowing mass spilling
   * from the gorger) and dropping into the intake below. No beams: everything falls under gravity.
   */
  private drawLinks(now: number): void {
    const r = this.rng;
    for (const [id, l] of this.links) {
      if (now > l.until) {
        this.links.delete(id);
        continue;
      }
      const crystal = l.organic ? 0x7fc23a : 0x47e8c4;
      if (!l.unload) {
        if (now - l.last < 60) continue;
        l.last = now;
        // A chip thrown from the cutter into the hopper, on a ballistic arc.
        const T = 0.4;
        this.glow.emit({ x: l.from.x + r.range(-0.08, 0.08), y: l.from.y, z: l.from.z + r.range(-0.08, 0.08), vx: (l.to.x - l.from.x) / T, vy: (l.to.y - l.from.y) / T + 3 * T, vz: (l.to.z - l.from.z) / T, life: T * 1000, size0: 0.045, size1: 0.035, color0: crystal, alpha: 0.7, gravity: 6 }, now);
        // Grit and dust where it cuts.
        if (this.quality.rich && r.next() < 0.5) this.smoke.emit({ x: l.from.x, y: l.from.y, z: l.from.z, vx: r.range(-0.3, 0.3), vy: r.range(0.2, 0.5), vz: r.range(-0.3, 0.3), life: r.range(500, 800), size0: 0.06, size1: 0.2, color0: 0x8a8070, alpha: 0.3, drag: 2 }, now);
      } else {
        if (now - l.last < 45) continue;
        l.last = now;
        // Crystals tumble off the lip and drop into the intake.
        for (let i = 0; i < (l.organic ? 1 : 2); i++) {
          this.glow.emit({ x: l.from.x + r.range(-0.12, 0.12), y: l.from.y, z: l.from.z + r.range(-0.12, 0.12), vx: (l.to.x - l.from.x) * 1.6 + r.range(-0.15, 0.15), vy: r.range(0, 0.4), vz: (l.to.z - l.from.z) * 1.6 + r.range(-0.15, 0.15), life: r.range(380, 520), size0: l.organic ? 0.07 : 0.05, size1: 0.04, color0: crystal, alpha: 0.7, gravity: 7 }, now);
        }
        if (this.quality.rich && r.next() < 0.3) this.smoke.emit({ x: l.to.x, y: l.to.y, z: l.to.z, vx: r.range(-0.2, 0.2), vy: 0.3, vz: r.range(-0.2, 0.2), life: 600, size0: 0.1, size1: 0.3, color0: 0x9a9284, alpha: 0.25, drag: 2 }, now);
      }
    }
  }

  /**
   * A burst from a damaged building (R3D-18): electric sparks for Aegis, a spurt of glowing ichor for the Vrax, glinting
   * crystal splinters for the Shardborn (SHB-19).
   */
  sparks(at: Vec, style: RigStyle, now: number): void {
    if (style === 'crystal') {
      this.crystalBurst(LOOKS.shards, at, 0, now);
      return;
    }
    const organic = style === 'organic';
    const r = this.rng;
    const n = this.quality.rich ? 7 : 3;
    for (let i = 0; i < n; i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(0.8, 2.2);
      this.glow.emit({ x: at.x, y: at.y, z: at.z, vx: Math.cos(a) * sp, vy: r.range(0.6, 2), vz: Math.sin(a) * sp, life: r.range(250, 500), size0: organic ? 0.045 : 0.03, size1: 0.01, color0: organic ? BIO : 0xfff2b0, color1: organic ? BIO_DEEP : 0xff8a30, alpha: 1.4, gravity: 7 }, now);
    }
    this.glow.emit({ x: at.x, y: at.y, z: at.z, life: 90, size0: 0.12, size1: 0.2, color0: organic ? BIO : 0xcfe8ff, alpha: 1 }, now);
    this.light(at.x, at.y + 0.1, at.z, organic ? BIO : 0x9fd0ff, 1, 100, now);
  }

  /** A glowing pool on the ground: acid that fades over a few seconds (R3D-12), or a superweapon's mark that grows. */
  private puddle(at: Vec, size: number, now: number, color = BIO, life = 3800, grow = false): void {
    const f = this.puddlePool.oldest();
    f.mesh.position.set(at.x, this.groundAt(at.x, at.z) + 0.025, at.z);
    f.mesh.rotation.y = this.rng.range(0, Math.PI * 2);
    f.mesh.scale.setScalar(size * 1.5);
    f.color.setHex(color);
    f.born = now;
    f.life = life;
    f.size = size;
    f.grow = grow;
    f.mesh.visible = true;
  }

  /**
   * A repair drone's beam (DRN-2), called every frame it mends: a thin green-blue beam from the drone's arm to the unit,
   * flickering, with a mote drifting along it now and then, and a few welding sparks and a soft glow where it lands. No
   * lights (PERF-5): the glow is particles in the existing pools.
   */
  repairStream(from: Vec, to: Vec, now: number, key = 0): void {
    const r = this.rng;
    const flicker = 0.75 + 0.25 * Math.sin(now * 0.05 + key);
    this.beam(from, to, 0.012, REPAIR_COLOR, 1.4 * flicker, 45, now);
    this.beam(from, to, 0.004, 0xd8fff6, 2 * flicker, 45, now);
    if (r.next() < 0.15) {
      const k = r.range(0.2, 0.9);
      this.glow.emit({ x: from.x + (to.x - from.x) * k, y: from.y + (to.y - from.y) * k, z: from.z + (to.z - from.z) * k, vx: (to.x - from.x) * 0.8, vy: (to.y - from.y) * 0.8 + 0.2, vz: (to.z - from.z) * 0.8, life: 220, size0: 0.04, size1: 0.015, color0: REPAIR_COLOR, alpha: 0.9 }, now);
    }
    this.weld(to, from, now, key);
  }

  /**
   * Welding where a repair beam lands (DRN-2): a few bright sparks a second, whatever the frame rate, thrown back toward
   * the drone and out, falling under gravity, and a soft green-white glow on the point.
   */
  weld(at: Vec, toward: Vec, now: number, key: number): void {
    const r = this.rng;
    if (this.welds.size > 64) this.welds.clear();
    const last = this.welds.get(key) ?? now - 16;
    const rate = this.quality.rich ? WELD_SPARKS_PER_S : WELD_SPARKS_PER_S / 2;
    const due = Math.min(4, ((now - last) / 1000) * rate);
    const n = Math.floor(due) + (r.next() < due % 1 ? 1 : 0);
    this.welds.set(key, now);
    let ox = toward.x - at.x;
    let oz = toward.z - at.z;
    const ol = Math.hypot(ox, oz) || 1;
    ox /= ol;
    oz /= ol;
    for (let i = 0; i < n; i++) {
      const a = r.range(-1.3, 1.3);
      const sp = r.range(0.5, 1.6);
      const vx = (ox * Math.cos(a) - oz * Math.sin(a)) * sp;
      const vz = (oz * Math.cos(a) + ox * Math.sin(a)) * sp;
      this.glow.emit({ x: at.x, y: at.y, z: at.z, vx, vy: r.range(0.4, 1.8), vz, life: r.range(220, 420), size0: 0.05, size1: 0.018, color0: 0xfff2b8, color1: 0xff8a20, alpha: 2.2, gravity: WELD_G }, now);
    }
    this.glow.emit({ x: at.x, y: at.y, z: at.z, life: 70, size0: r.range(0.1, 0.16), size1: 0.06, color0: 0xffffff, color1: REPAIR_COLOR, alpha: 1.4 }, now);
  }

  /** A column of light drawn every frame for `life` ms, thinning and fading as it goes. */
  private beam(tail: Vec, head: Vec, width: number, color: number, intensity: number, life: number, now: number): void {
    this.beams.push({ tail: tail.clone(), head: head.clone(), born: now, life, width, color, intensity });
  }

  /** Run `fn` at time `at` (staggered shockwaves, lingering fires). */
  private after(at: number, fn: (now: number) => void): void {
    this.later.push({ at, fn });
  }

  /**
   * A superweapon launch (R3D-16): a blinding flash and a beam of light into the sky from the weapon, motes streaming
   * up it and a ring of dust, then, until the strike lands, the target marked for everyone: a glowing disc, a targeting
   * beam from the sky that thickens, pulses of light and shockwave rings that quicken, and motes drawn in to its centre.
   */
  superweaponLaunch(from: Vec | null, top: number, to: Vec, radius: number, delayMs: number, style: RigStyle, now: number): void {
    const P = swOf(style);
    const crystal = style === 'crystal';
    // A launch site out of the viewer's sight (SW-2) shows nothing there: only the target is marked. The Starfall
    // Engine sends no beam up (SHB-19): its needle flares and throws off a burst of crystal.
    if (from) this.launchFlare(from, top, P, now, !crystal);
    if (from && crystal) this.shatter(from.clone().setY(from.y + top * 0.8), 1.2, P.fire, now);
    this.mark(to, radius, delayMs, P, now, !crystal);
    // A great dark crystal meteor comes in from the side over the last moments before the strike (SHB-19): from well off
    // to the launch's side of the target across the screen, on a long, shallow diagonal down onto it.
    if (crystal) {
      const fall = Math.min(CASCADE_FALL_MS, delayMs);
      const side = from && (from.x - to.x) * CASCADE_SIDE.x + (from.z - to.z) * CASCADE_SIDE.z < 0 ? -1 : 1;
      const start = to.clone().addScaledVector(CASCADE_SIDE, side * CASCADE_SLANT).setY(to.y + CASCADE_DROP);
      this.meteors.push({ from: start, to: to.clone(), start: now + delayMs - fall, end: now + delayMs, size: Math.max(0.75, Math.min(1.2, radius / 3)), lastMote: -1e9 });
    }
  }

  /**
   * Draw the falling Starfall meteors (SHB-19): a great, dark faceted crystal mass, deep violet and dark teal with teal
   * light in its cracks, tumbling in from the side with a long violet and teal trail, speeding up as it comes.
   */
  private drawMeteors(now: number): void {
    const P = SW.shardborn;
    const r = this.rng;
    this.meteors = this.meteors.filter((m) => {
      if (now >= m.end + 60) return false;
      if (now < m.start) return true;
      const k = Math.min(1, (now - m.start) / (m.end - m.start));
      // It speeds up a little as it comes.
      const e = k * (0.7 + 0.3 * k);
      const at = this.v.lerpVectors(m.from, m.to, e);
      const dir = this.w.subVectors(m.to, m.from).normalize();
      const S = m.size;
      // The mass: a great dark crystal with dark teal and violet shards locked round it, all tumbling slowly.
      const roll = now / 300;
      this.crystals.add(at, dir, 3.2 * S, 1.7 * S, roll, METEOR_DARK[0], 1);
      METEOR_SHARDS.forEach(([ox, oy, oz, len, color], i) => {
        const p = METEOR_V.set(ox, oy, oz).multiplyScalar(S).applyAxisAngle(dir, roll).add(at);
        const glow = color === 2;
        this.crystals.add(p, dir, len * S, len * (glow ? 0.2 : 0.4) * S, roll + i, glow ? P.glow : METEOR_DARK[color === 0 ? 1 : 2], glow ? 0.9 : 1);
      });
      // Its trail: a long, soft violet wake with a teal glow inside, streaming back the way it came; no white-hot core.
      METEOR_T.copy(at).addScaledVector(dir, -11 * S);
      this.streaks.add(METEOR_T, at, 1.1 * S, P.deep, 0.35);
      METEOR_T.copy(at).addScaledVector(dir, -8 * S);
      this.streaks.add(METEOR_T, at, 0.55 * S, P.glow, 0.45);
      METEOR_T.copy(at).addScaledVector(dir, -4 * S);
      this.streaks.add(METEOR_T, at, 0.18 * S, P.glow, 0.7);
      if (now - m.lastMote > 30 && at.y - m.to.y < CASCADE_MOTES_BELOW) {
        m.lastMote = now;
        // A soft teal glow round its leading face, and motes and chips shed into its wake.
        METEOR_T.copy(at).addScaledVector(dir, 1.2 * S);
        this.glow.emit({ x: METEOR_T.x, y: METEOR_T.y, z: METEOR_T.z, life: 100, size0: 1.3 * S, size1: 1.0 * S, color0: P.glow, color1: P.deep, alpha: 0.35 }, now);
        for (let i = 0; i < (this.quality.rich ? 5 : 2); i++) {
          this.glow.emit({ x: at.x + r.range(-0.6, 0.6) * S, y: at.y + r.range(-0.6, 0.6) * S, z: at.z + r.range(-0.6, 0.6) * S, vx: -dir.x * 2 + r.range(-0.6, 0.6), vy: r.range(0, 0.6), vz: -dir.z * 2 + r.range(-0.6, 0.6), life: r.range(500, 900), size0: 0.26 * S, size1: 0.04, color0: i % 2 ? P.glow : P.deep, color1: P.deep, alpha: 0.7, drag: 1.5 }, now);
        }
        this.light(at.x, at.y, at.z, P.glow, 3 + 8 * k, 120, now, 5 + 5 * k);
      }
      this.shake = Math.max(this.shake, 0.05 * k);
      return true;
    });
  }

  /** The flash at a superweapon as it launches, and (`sky`) a beam of light into the sky with motes streaming up it (R3D-16). */
  private launchFlare(from: Vec, top: number, P: (typeof SW)[keyof typeof SW], now: number, sky = true): void {
    const r = this.rng;
    const base = from.clone().setY(from.y + top);
    this.glow.emit({ x: base.x, y: base.y, z: base.z, life: 280, size0: 1.2, size1: 2.6, color0: 0xffffff, color1: P.glow, alpha: 2 }, now);
    const up = base.clone().setY(base.y + 40);
    if (sky) this.beam(base, up, 0.24, P.glow, 3, 1100, now);
    if (sky) this.beam(base, up, 0.08, P.core, 7, 800, now);
    for (let i = 0; i < (sky ? (this.quality.rich ? 20 : 8) : 0); i++) {
      this.glow.emit({ x: base.x + r.range(-0.25, 0.25), y: base.y, z: base.z + r.range(-0.25, 0.25), vx: r.range(-0.3, 0.3), vy: r.range(4, 9), vz: r.range(-0.3, 0.3), life: r.range(700, 1100), size0: 0.09, size1: 0.02, color0: P.core, color1: P.glow, alpha: 1.4, drag: 0.4, delay: r.range(0, 300) }, now);
    }
    if (this.quality.rich) {
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        this.smoke.emit({ x: from.x, y: from.y + 0.1, z: from.z, vx: Math.cos(a) * 1.6, vy: 0.15, vz: Math.sin(a) * 1.6, life: r.range(1000, 1500), size0: 0.3, size1: 1.2, color0: 0x9a958c, color1: 0x5c5a56, alpha: 0.4, drag: 2 }, now);
      }
    }
    this.light(base.x, base.y, base.z, P.glow, 30, 900, now, 14);
    this.shake = Math.max(this.shake, 0.1);
  }

  /** A superweapon's target, marked until the strike lands (R3D-16); `sky`, with a targeting beam from the sky. */
  private mark(to: Vec, radius: number, delayMs: number, P: (typeof SW)[keyof typeof SW], now: number, sky = true): void {
    this.warnings.push({ at: to.clone(), r: radius, start: now, end: now + delayMs, glow: P.glow, core: P.core, lastRing: -1e9, lastMote: -1e9, lastLight: -1e9, sky });
    this.puddle(to, radius * 0.75, now, P.glow, delayMs + 300, true);
  }

  /**
   * A superweapon strike (R3D-16): a blinding flash and a pillar of light from the sky, three shockwaves, fireballs
   * across the whole blast, a rising mushroom of smoke, a storm of embers, a wide scorch, fires that keep burning and a
   * long camera shake; the Vrax rift adds an acid eruption and pools.
   */
  superweaponStrike(at: Vec, radius: number, style: RigStyle, now: number): void {
    if (style === 'crystal') {
      this.cascadeStrike(at, radius, now);
      return;
    }
    const aegis = style === 'metal';
    const P = swOf(style);
    const r = this.rng;
    const rich = this.quality.rich;
    const R = Math.max(1.5, radius);
    this.glow.emit({ x: at.x, y: at.y + 0.6, z: at.z, life: 320, size0: R * 2.5, size1: R * 4.5, color0: 0xffffff, color1: P.core, alpha: 2.4 }, now);
    this.glow.emit({ x: at.x, y: at.y + 0.3, z: at.z, life: 2400, size0: R * 3, size1: R * 5, color0: P.glow, color1: P.deep, alpha: 0.9 }, now);
    const sky = at.clone().setY(at.y + 40);
    this.beam(sky, at, R * 0.17, P.glow, 2.2, 2200, now);
    this.beam(sky, at, R * 0.06, P.core, 6, 1500, now);
    this.light(at.x, at.y + 1.5, at.z, P.core, 90, 3500, now, 10 + R * 3);
    // The crater keeps glowing, cooling over several seconds.
    this.puddle(at, R * 0.8, now, aegis ? 0xff7a30 : P.glow, 7000);
    [0, 140, 320].forEach((d, i) => this.after(now + d, (t) => this.ring(at, R * (1.6 + i * 0.9), 700 + i * 200, t, i === 0 ? 0xffffff : P.glow)));
    this.explosion(at, 2.2, now, P.fire);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + r.range(-0.3, 0.3);
      const d = R * r.range(0.35, 0.8);
      const p = new THREE.Vector3(at.x + Math.cos(a) * d, at.y, at.z + Math.sin(a) * d);
      this.after(now + 60 + i * 55, (t) => this.explosion(p, 0.9, t, P.fire));
    }
    // A mushroom of smoke: a column that rises, then a cap that spreads.
    for (let i = 0; i < (rich ? 26 : 10); i++) {
      this.smoke.emit({ x: at.x + r.range(-0.3, 0.3), y: at.y + 0.3, z: at.z + r.range(-0.3, 0.3), vx: r.range(-0.3, 0.3), vy: r.range(1.6, 3.2), vz: r.range(-0.3, 0.3), life: r.range(5000, 8000), size0: 0.5, size1: R * r.range(0.8, 1.3), color0: aegis ? 0x4a4440 : 0x3a4a30, color1: 0x6a6660, alpha: 0.55, drag: 0.9, gravity: -0.2, delay: r.range(0, 500) }, now);
    }
    for (let i = 0; i < (rich ? 14 : 6); i++) {
      const a = r.range(0, Math.PI * 2);
      this.smoke.emit({ x: at.x, y: at.y + 2.4, z: at.z, vx: Math.cos(a) * r.range(0.8, 1.4), vy: 0.35, vz: Math.sin(a) * r.range(0.8, 1.4), life: r.range(5000, 7500), size0: 0.8, size1: R * 1.3, color0: 0x5a5450, color1: 0x77736c, alpha: 0.5, drag: 1, delay: r.range(600, 1000) }, now);
    }
    for (let i = 0; i < (rich ? 36 : 14); i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(2, 6);
      this.glow.emit({ x: at.x, y: at.y + 0.3, z: at.z, vx: Math.cos(a) * sp, vy: r.range(3, 7), vz: Math.sin(a) * sp, life: r.range(900, 1600), size0: 0.08, size1: 0.02, color0: P.core, color1: aegis ? 0xff7020 : P.deep, alpha: 1.4, gravity: 7 }, now);
    }
    this.scorch(at, R * 2.4, now);
    // Fires keep burning across the blast for about eight seconds.
    for (let i = 0; i < (rich ? 26 : 8); i++) {
      const a = r.range(0, Math.PI * 2);
      const d = R * r.range(0.1, 0.7);
      const p = new THREE.Vector3(at.x + Math.cos(a) * d, at.y + 0.05, at.z + Math.sin(a) * d);
      this.after(now + 300 + i * (rich ? 300 : 900), (t) => this.burn(p, true, 0.6, t));
    }
    if (!aegis) {
      this.acidBurst(at, 1, now);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        const p = new THREE.Vector3(at.x + Math.cos(a) * R * 0.6, at.y, at.z + Math.sin(a) * R * 0.6);
        this.after(now + 200 + i * 60, (t) => this.puddle(p, 0.5, t));
      }
    }
    this.shake = Math.max(this.shake, 0.45);
  }

  /**
   * The Starfall Engine's strike (SHB-19): the dark crystal meteor lands from the side, in crystal, not fire. A heavy
   * white and teal impact flash, four shockwave rings rolling out wide, a wall of light along the ground, crystal bursts
   * across the whole blast, great chunks of dark and glowing crystal thrown high and on along the way it came, to tumble
   * down round the crater, and a glow that lingers for seconds, motes rising from it, where the shard patch forms. No
   * column of light, no smoke and no fires.
   */
  private cascadeStrike(at: Vec, radius: number, now: number): void {
    const P = SW.shardborn;
    const r = this.rng;
    const rich = this.quality.rich;
    const R = Math.max(1.5, radius);
    // The meteor has landed: it is gone into the blast, and its pieces fly on the way it came.
    const landed = this.meteors.find((m) => m.to.distanceTo(at) <= 2);
    const on = landed ? new THREE.Vector3().subVectors(landed.to, landed.from).setY(0).normalize() : new THREE.Vector3();
    this.meteors = this.meteors.filter((m) => m !== landed && m.to.distanceTo(at) > 2);
    // A heavy impact flash: a white core, a teal blast round it and a violet glow that lingers over the crater.
    this.glow.emit({ x: at.x, y: at.y + 0.6, z: at.z, life: 320, size0: R * 2.2, size1: R * 4, color0: 0xffffff, color1: P.core, alpha: 2 }, now);
    this.glow.emit({ x: at.x, y: at.y + 0.4, z: at.z, life: 650, size0: R * 1.3, size1: R * 3, color0: P.core, color1: P.glow, alpha: 1.3 }, now);
    this.glow.emit({ x: at.x, y: at.y + 0.3, z: at.z, life: 4200, size0: R * 1.6, size1: R * 2.4, color0: P.glow, color1: P.deep, alpha: 0.45 }, now);
    this.light(at.x, at.y + 1.5, at.z, P.glow, 110, 3500, now, 12 + R * 3);
    // The crater glows long after, cooling from teal to violet.
    this.puddle(at, R * 0.9, now, P.glow, 9000);
    this.after(now + 400, (t) => this.puddle(at, R * 0.5, t, P.deep, 8000));
    // Shockwaves: a white ring, then teal, violet and pink ones rolling out wider and wider.
    CASCADE_RINGS.forEach(([d, size], i) => this.after(now + d, (t) => this.ring(at, R * size, 650 + i * 220, t, i === 0 ? 0xffffff : i === 1 ? P.glow : i === 2 ? P.deep : P.fire)));
    // A wall of light thrown out low along the ground with the first shockwave.
    for (let i = 0; i < (rich ? 28 : 12); i++) {
      const a = (i / (rich ? 28 : 12)) * Math.PI * 2 + r.range(-0.1, 0.1);
      const sp = r.range(5, 8);
      this.glow.emit({ x: at.x, y: at.y + 0.15, z: at.z, vx: Math.cos(a) * sp, vy: r.range(0.1, 0.5), vz: Math.sin(a) * sp, life: r.range(380, 560), size0: 0.5, size1: 0.9, color0: P.core, color1: P.glow, alpha: 0.9, drag: 3 }, now);
    }
    this.shatter(at, 2.6, P.fire, now);
    CASCADE_BURSTS.forEach((d, i) => {
      const a = (i / CASCADE_BURSTS.length) * Math.PI * 2 + r.range(-0.3, 0.3);
      const dd = R * r.range(0.35, 0.8);
      const p = new THREE.Vector3(at.x + Math.cos(a) * dd, at.y, at.z + Math.sin(a) * dd);
      this.after(now + d, (t) => this.shatter(p, 0.9, i % 2 ? P.fire : P.deep, t));
    });
    // Great chunks of the meteor thrown high and wide, most of them on along the way it came, tumbling down round the crater.
    for (let i = 0; i < (rich ? 40 : 18); i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(2.5, 7);
      const push = r.range(2, 6);
      this.fragments.push({
        at: at.clone().setY(at.y + 0.3),
        vel: new THREE.Vector3(Math.cos(a) * sp + on.x * push, r.range(4, 10), Math.sin(a) * sp + on.z * push),
        born: now,
        life: r.range(1400, 2300),
        size: r.range(0.3, i % 3 === 0 ? 0.95 : 0.6),
        color: [METEOR_DARK[0], P.glow, METEOR_DARK[1], 0xd6eef6, METEOR_DARK[2], P.deep][i % 6]!,
        spin: r.range(-8, 8),
      });
    }
    if (this.fragments.length > FRAGMENT_CAP) this.fragments.splice(0, this.fragments.length - FRAGMENT_CAP);
    for (let i = 0; i < (rich ? 48 : 18); i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(2, 7);
      this.glow.emit({ x: at.x, y: at.y + 0.3, z: at.z, vx: Math.cos(a) * sp, vy: r.range(3, 9), vz: Math.sin(a) * sp, life: r.range(900, 1800), size0: 0.09, size1: 0.02, color0: P.core, color1: i % 2 ? P.glow : P.fire, alpha: 1.4, gravity: 7 }, now);
    }
    // Light keeps glinting off the new crystal for a few seconds, and motes drift up from the crater.
    for (let i = 0; i < (rich ? 20 : 8); i++) {
      const a = r.range(0, Math.PI * 2);
      const d = R * r.range(0.1, 0.8);
      const p = new THREE.Vector3(at.x + Math.cos(a) * d, at.y + 0.1, at.z + Math.sin(a) * d);
      this.after(now + 300 + i * (rich ? 220 : 600), (t) => this.glint(p, t));
    }
    for (let i = 0; i < (rich ? 30 : 10); i++) {
      this.glow.emit({ x: at.x + r.range(-R, R) * 0.6, y: at.y + 0.1, z: at.z + r.range(-R, R) * 0.6, vy: r.range(0.3, 0.8), life: r.range(1800, 3200), size0: 0.12, size1: 0.03, color0: P.glow, color1: P.deep, alpha: 0.8, drag: 0.6, delay: r.range(200, 2500) }, now);
    }
    this.shake = Math.max(this.shake, 0.6);
  }

  /**
   * A Shardborn body bursting into crystal (SHB-19), `size` about its radius in tiles: a white-teal flash, a ring of
   * light, glowing splinters, and real faceted crystal fragments in its pale, teal and violet colours (a few in `team`)
   * thrown out to fall and shrink away. No fire, smoke, gore or metal.
   */
  shatter(at: Vec, size: number, team: number, now: number): void {
    const r = this.rng;
    const rich = this.quality.rich;
    const s = Math.max(0.3, size);
    this.glow.emit({ x: at.x, y: at.y + 0.15 * s, z: at.z, life: 180, size0: 0.5 * s, size1: 1.1 * s, color0: 0xffffff, color1: SHATTER_COLORS[1], alpha: 1.5 }, now);
    const sparks = Math.round((rich ? 12 : 6) * Math.min(2, s));
    for (let i = 0; i < sparks; i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(1, 2.6) * Math.min(1.6, s + 0.4);
      this.glow.emit({ x: at.x, y: at.y + 0.2 * s, z: at.z, vx: Math.cos(a) * sp, vy: r.range(1, 3), vz: Math.sin(a) * sp, life: r.range(260, 520), size0: 0.05, size1: 0.015, color0: SHATTER_COLORS[i % 4]!, color1: SHATTER_COLORS[1], alpha: 1.3, gravity: 7, drag: 1 }, now);
    }
    const count = Math.round((rich ? 10 : 5) * Math.min(2.2, 0.6 + s));
    for (let i = 0; i < count; i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(0.9, 2.4) * Math.min(1.8, 0.6 + s * 0.6);
      this.fragments.push({
        at: at.clone().setY(at.y + 0.25 * s),
        vel: new THREE.Vector3(Math.cos(a) * sp, r.range(1.6, 3.6), Math.sin(a) * sp),
        born: now,
        life: r.range(600, 1100),
        size: r.range(0.08, 0.16) * Math.min(2.5, 0.6 + s),
        color: i % 5 === 0 ? team : SHATTER_COLORS[i % 4]!,
        spin: r.range(-12, 12),
      });
    }
    if (this.fragments.length > FRAGMENT_CAP) this.fragments.splice(0, this.fragments.length - FRAGMENT_CAP);
    this.ring(at, 0.8 + s * 1.2, 380, now, SHATTER_COLORS[1]);
    this.light(at.x, at.y + 0.3, at.z, SHATTER_COLORS[1], 3 + s * 4, 260, now);
    this.shake = Math.max(this.shake, Math.min(0.12, 0.02 + s * 0.04));
  }

  /**
   * A crystal colossus cracking with light before it shatters (SHB-39): over `plan.crackMs` its inner glow flares through
   * the facets, brighter and quicker as the shatter nears: flares on the body's faces in teal, violet, white and the team
   * colour, a few rays of light leaking out of the cracks, a core that swells, and a light that climbs. `mid` is the
   * body's middle, `size` about its radius. Particles only, all emitted now with delays; no smoke or fire.
   */
  colossusCrack(mid: Vec, size: number, team: number, plan: CrystalDeathPlan, now: number): void {
    const r = this.rng;
    const rich = this.quality.rich;
    const s = Math.max(0.5, size);
    const crack = Math.max(1, plan.crackMs);
    const colors = [SHATTER_COLORS[1], SHATTER_COLORS[2], SHATTER_COLORS[3], team] as const;
    // The core swells: a run of glows, each bigger and brighter than the last.
    for (let i = 0; i < 6; i++) {
      const k = i / 5;
      this.glow.emit({ x: mid.x, y: mid.y, z: mid.z, life: crack / 5 + 120, size0: (0.35 + 0.9 * k) * s, size1: (0.5 + 1.1 * k) * s, color0: 0xffffff, color1: SHATTER_COLORS[1], alpha: 0.35 + 0.75 * k, delay: (crack * i) / 6 }, now);
    }
    // Light flaring through the facets, more of it as the shatter nears.
    const flares = Math.round((rich ? 30 : 12) * (plan.hero ? 1.3 : 1));
    for (let i = 0; i < flares; i++) {
      const a = r.range(0, Math.PI * 2);
      const d = r.range(0.25, 0.85) * s;
      this.glow.emit({ x: mid.x + Math.cos(a) * d, y: mid.y + r.range(-0.55, 0.75) * s, z: mid.z + Math.sin(a) * d, life: r.range(110, 220), size0: r.range(0.1, 0.28) * s, size1: 0.05 * s, color0: colors[i % 4]!, color1: SHATTER_COLORS[1], alpha: 1.3, delay: crack * Math.sqrt(r.next()) }, now);
    }
    // Rays of light leaking out of the cracks.
    for (let i = 0; i < (rich ? 10 : 4); i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(3, 6);
      this.glow.emit({ x: mid.x, y: mid.y, z: mid.z, vx: Math.cos(a) * sp, vy: r.range(-0.5, 2.5), vz: Math.sin(a) * sp, life: r.range(120, 200), size0: 0.12 * s, size1: 0.04, color0: 0xffffff, color1: i % 2 ? SHATTER_COLORS[1] : SHATTER_COLORS[2], alpha: 1.2, drag: 2, delay: crack * (0.35 + 0.65 * r.next()) }, now);
    }
    // A light that climbs as the glow builds.
    for (let i = 0; i < 4; i++) this.after(now + (crack * i) / 4, (t) => this.light(mid.x, mid.y, mid.z, SHATTER_COLORS[1], 4 + 7 * i, crack / 4 + 80, t, 5 + s * 2));
  }

  /**
   * A crystal colossus shattering (SHB-39), when its crack has built up: a white flash and a teal blast that lingers in
   * violet, shockwave rings rolling out over the ground and a low wall of light, a burst of crystal at its heart, large
   * shards in its colours and the team colour thrown out on arcs to tumble, land and lie a while before they shrink away,
   * glitter drifting down, and the ground glowing where it stood. A Monolith's three crown blades (`crown`, their middles)
   * fly off and topple; the Heartstone, a hero falling, adds a slow pulse of light rolling outward and a crystal stump
   * that lingers. `at` is the ground under it, `mid` its middle; the camera shakes only when `onScreen`.
   */
  colossusBurst(at: Vec, mid: Vec, size: number, team: number, plan: CrystalDeathPlan, crown: readonly Vec[], now: number, onScreen: boolean): void {
    const r = this.rng;
    const rich = this.quality.rich;
    const s = Math.max(0.6, size);
    // The size of the blast round the body: the Heartstone's in full, the Monolith's smaller (plan.burst).
    const b = s * plan.burst;
    const shake = this.shake;
    const hero = plan.hero;
    const floor = this.groundAt(at.x, at.z);
    // The flash: a white core, a teal blast round it, and a violet glow that hangs over the place.
    this.glow.emit({ x: mid.x, y: mid.y, z: mid.z, life: plan.flashMs, size0: 2 * b, size1: 4.2 * b, color0: 0xffffff, color1: SHATTER_COLORS[3], alpha: 2 }, now);
    this.glow.emit({ x: mid.x, y: mid.y, z: mid.z, life: 700 * plan.burst, size0: 1.4 * b, size1: 3.2 * b, color0: SHATTER_COLORS[3], color1: SHATTER_COLORS[1], alpha: 1.2 }, now);
    this.glow.emit({ x: at.x, y: at.y + 0.4 * b, z: at.z, life: hero ? 4200 : 2000, size0: 1.8 * b, size1: 2.6 * b, color0: SHATTER_COLORS[1], color1: SHATTER_COLORS[2], alpha: 0.4 }, now);
    this.light(mid.x, mid.y + 0.5, mid.z, SHATTER_COLORS[1], 80 * plan.burst, hero ? 1400 : 700, now, 8 * plan.burst + b * 3);
    // Shockwaves: white, then teal, violet and pink, rolling out wider and wider.
    const ringColors = [0xffffff, SHATTER_COLORS[1], SHATTER_COLORS[2], PRISM_PINK] as const;
    for (let i = 0; i < plan.rings; i++) this.after(now + i * 90, (t) => this.ring(at, b * (2 + i * 1.1), (520 + i * 160) * (0.5 + 0.5 * plan.burst), t, ringColors[i % 4]!));
    // A low wall of light thrown out along the ground with the first ring.
    const wall = Math.round((rich ? 22 : 10) * plan.burst);
    for (let i = 0; i < wall; i++) {
      const a = (i / wall) * Math.PI * 2 + r.range(-0.12, 0.12);
      const sp = r.range(3.5, 5.5) * (hero ? 1.25 : 0.8);
      this.glow.emit({ x: at.x, y: at.y + 0.12, z: at.z, vx: Math.cos(a) * sp, vy: r.range(0.05, 0.4), vz: Math.sin(a) * sp, life: r.range(320, 480), size0: 0.35 * b, size1: 0.6 * b, color0: SHATTER_COLORS[3], color1: SHATTER_COLORS[1], alpha: 0.8, drag: 3 }, now);
    }
    // The heart of it bursts, and a second burst higher up.
    this.shatter(mid, Math.max(s, b * 1.5), team, now);
    if (hero) this.shatter(this.v.copy(mid).setY(mid.y + s * 0.6), s * 0.9, team, now);
    // Large shards thrown out on arcs, to tumble, land and lie a while.
    const n = rich ? plan.shards : Math.round(plan.shards * 0.45);
    const [z0, z1] = plan.shardSize;
    for (let i = 0; i < n; i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(1.4, 4.2) * (hero ? 1.15 : 0.8);
      const len = r.range(z0, i % 4 === 0 ? z1 : (z0 + z1) / 2);
      this.fragments.push({
        at: new THREE.Vector3(mid.x + Math.cos(a) * s * 0.3, mid.y + r.range(-0.2, 0.4) * s, mid.z + Math.sin(a) * s * 0.3),
        vel: new THREE.Vector3(Math.cos(a) * sp, r.range(2.8, 6.5), Math.sin(a) * sp),
        born: now,
        life: r.range(plan.shardLife[0], plan.shardLife[1]),
        size: len,
        color: i % 4 === 3 ? team : SHATTER_COLORS[i % 3]!,
        spin: r.range(-7, 7),
        floor: floor + len * 0.12,
      });
    }
    // The Monolith's crown blades fly off and topple, end over end.
    crown.forEach((c, i) => {
      const a = Math.atan2(c.z - mid.z, c.x - mid.x) + r.range(-0.4, 0.4);
      const sp = r.range(1.6, 2.6);
      const len = 0.6 * s;
      this.fragments.push({ at: c.clone(), vel: new THREE.Vector3(Math.cos(a) * sp, r.range(3.2, 4.6), Math.sin(a) * sp), born: now, life: r.range(plan.shardLife[0], plan.shardLife[1]) + 400, size: len, color: team, spin: (i % 2 ? 1 : -1) * r.range(3, 5), thick: 0.2, floor: floor + len * 0.06, glow: 1.8 });
    });
    // Glitter drifting down over the place, and new crystal glinting where it fell.
    for (let i = 0; i < (rich ? 34 : 12) * (hero ? 1.4 : 0.6); i++) {
      const a = r.range(0, Math.PI * 2);
      const sp = r.range(0.5, 2.6);
      this.glow.emit({ x: mid.x, y: mid.y + r.range(0, 0.6) * s, z: mid.z, vx: Math.cos(a) * sp, vy: r.range(1.5, 4), vz: Math.sin(a) * sp, life: r.range(1200, 2200), size0: 0.06, size1: 0.02, color0: SHATTER_COLORS[i % 4]!, color1: SHATTER_COLORS[1], alpha: 1.1, gravity: 1.6, drag: 1.4, delay: r.range(0, 250) }, now);
    }
    for (let i = 0; i < (rich ? (hero ? 8 : 5) : 3); i++) {
      const a = r.range(0, Math.PI * 2);
      const d = r.range(0.3, 1.6) * b;
      const p = new THREE.Vector3(at.x + Math.cos(a) * d, at.y + 0.05, at.z + Math.sin(a) * d);
      this.after(now + 250 + i * 260, (t) => this.glint(p, t));
    }
    this.puddle(at, b * 1.3, now, SHATTER_COLORS[1], hero ? 6500 : 2600);
    if (hero) {
      // A hero falling: a slow pulse of light rolling outward, a second after it, and a crystal stump left standing.
      this.after(now + 260, (t) => this.ring(at, s * 7, plan.pulseMs, t, SHATTER_COLORS[1]));
      this.after(now + 900, (t) => this.ring(at, s * 5, plan.pulseMs, t, SHATTER_COLORS[2]));
      this.after(now + 260, (t) => this.glow.emit({ x: at.x, y: at.y + 0.2, z: at.z, life: plan.pulseMs, size0: 1.5 * s, size1: 6 * s, color0: SHATTER_COLORS[1], color1: SHATTER_COLORS[2], alpha: 0.35 }, t));
      this.puddle(at, s * 0.7, now, SHATTER_COLORS[2], plan.stumpMs);
      STUMP.forEach(([ox, oz, lean, len, c], i) => {
        const dir = new THREE.Vector3(ox * lean, 1, oz * lean).normalize();
        const L = len * s;
        this.fragments.push({ at: new THREE.Vector3(at.x + ox * s, floor + L * 0.4, at.z + oz * s), vel: new THREE.Vector3(), born: now, life: plan.stumpMs + i * 120, size: L, color: c === 3 ? team : SHATTER_COLORS[c], spin: i * 1.3, thick: 0.32, stand: dir, glow: c === 3 ? 1.3 : 1.1 });
      });
      for (let i = 0; i < (rich ? 10 : 4); i++) {
        const a = r.range(0, Math.PI * 2);
        const p = new THREE.Vector3(at.x + Math.cos(a) * 0.4 * s, at.y + 0.3, at.z + Math.sin(a) * 0.4 * s);
        this.after(now + 1200 + i * ((plan.stumpMs - 2000) / 10), (t) => this.glint(p, t));
      }
    }
    if (this.fragments.length > FRAGMENT_CAP) this.fragments.splice(0, this.fragments.length - FRAGMENT_CAP);
    // A mild shake, only when the death is on screen.
    this.shake = onScreen ? Math.max(shake, plan.shake) : shake;
  }

  /**
   * A unit healed by a Monolith's regrowing light (SHB-51, SHB-19), at its middle `at`, `size` about its radius: a soft teal
   * glow over it and two or three crystal motes rising off it. Cheap (three or four particles, no light), as a Monolith heals
   * many at once.
   */
  regrow(at: Vec, size: number, now: number): void {
    const r = this.rng;
    const s = Math.max(0.3, size);
    this.glow.emit({ x: at.x, y: at.y, z: at.z, life: 420, size0: 0.25 * s, size1: 0.6 * s, color0: SHATTER_COLORS[1], color1: SHATTER_COLORS[2], alpha: 0.55 }, now);
    for (let i = 0; i < (this.quality.rich ? 3 : 2); i++) {
      this.glow.emit({ x: at.x + r.range(-0.4, 0.4) * s, y: at.y + r.range(-0.2, 0.2) * s, z: at.z + r.range(-0.4, 0.4) * s, vy: r.range(0.5, 1), life: r.range(500, 800), size0: 0.05, size1: 0.015, color0: SHATTER_COLORS[i % 4]!, color1: SHATTER_COLORS[1], alpha: 0.9, drag: 1 }, now);
    }
  }

  /** New shards glinting where a Shardborn unit shattered or a Starfall landed (SHB-16, SHB-19): a few teal motes and a soft flash. */
  glint(at: Vec, now: number): void {
    const r = this.rng;
    this.glow.emit({ x: at.x, y: at.y + 0.1, z: at.z, life: 260, size0: 0.15, size1: 0.35, color0: 0xffffff, color1: SHATTER_COLORS[1], alpha: 0.9 }, now);
    for (let i = 0; i < (this.quality.rich ? 5 : 2); i++) {
      this.glow.emit({ x: at.x + r.range(-0.3, 0.3), y: at.y + 0.05, z: at.z + r.range(-0.3, 0.3), vy: r.range(0.4, 0.9), life: r.range(500, 900), size0: 0.05, size1: 0.01, color0: SHATTER_COLORS[i % 4]!, alpha: 1, drag: 1 }, now);
    }
  }

  private light(x: number, y: number, z: number, color: number, power: number, life: number, now: number, reach = 7): void {
    const slot = this.lights.reduce((a, b) => (b.until < a.until ? b : a));
    // Keep a brighter light that is still burning rather than replace it with a dimmer one.
    if (slot.until > now && slot.power > power) return;
    slot.light.position.set(x, y, z);
    slot.light.distance = reach;
    slot.light.color.setHex(color);
    slot.power = power;
    slot.born = now;
    slot.until = now + life;
  }

  private ring(at: Vec, size: number, life: number, now: number, color = 0xffd8a0): void {
    const f = this.ringPool.oldest();
    f.mesh.position.set(at.x, this.groundAt(at.x, at.z) + 0.06, at.z);
    f.color.setHex(color);
    f.born = now;
    f.life = life;
    f.size = size;
    f.mesh.visible = true;
  }

  private scorch(at: Vec, size: number, now: number): void {
    const f = this.scorchPool.oldest();
    f.mesh.position.set(at.x, this.groundAt(at.x, at.z) + 0.02, at.z);
    f.mesh.rotation.y = this.rng.range(0, Math.PI * 2);
    f.mesh.scale.setScalar(size);
    f.born = now;
    f.life = 14000;
    f.size = size;
    f.mesh.visible = true;
  }

  update(now: number, dt: number): void {
    this.clock = now;
    if (this.quality.rich !== this.lastRich) {
      this.lastRich = this.quality.rich;
      const b = this.lastRich ? BUDGET.high : BUDGET.low;
      this.smoke.setCapacity(b.smoke);
      this.glow.setCapacity(b.glow);
    }
    if (this.later.length) {
      const due = this.later.filter((l) => l.at <= now);
      this.later = this.later.filter((l) => l.at > now);
      for (const l of due) l.fn(now);
    }
    this.streaks.begin();
    this.crystals.begin();
    this.fragments = this.fragments.filter((f) => {
      let t = (now - f.born) / 1000;
      const k = (now - f.born) / f.life;
      if (k >= 1) return false;
      if (k < 0) return true;
      const thick = f.thick ?? 0.4;
      if (f.stand) {
        // A standing crystal: still, glowing, sinking into the ground over the last quarter of its life.
        const sink = k > 0.75 ? (k - 0.75) / 0.25 : 0;
        this.v.copy(f.at).setY(f.at.y - sink * sink * f.size * 0.6);
        this.crystals.add(this.v, f.stand, f.size, f.size * thick, f.spin, f.color, (f.glow ?? 1.6) * (1 - 0.4 * sink));
        return true;
      }
      if (f.floor !== undefined) {
        // A colossus's shard flies, lands and lies still on its side, then shrinks away over the last 30% of its life.
        const drop = Math.max(0, f.at.y - f.floor);
        const land = (f.vel.y + Math.sqrt(f.vel.y * f.vel.y + 2 * FRAGMENT_G * drop)) / FRAGMENT_G;
        const lying = t >= land;
        if (lying) t = land;
        this.v.copy(f.at).addScaledVector(f.vel, t);
        this.v.y = lying ? f.floor : f.at.y + f.vel.y * t - 0.5 * FRAGMENT_G * t * t;
        this.w.copy(f.vel).setY(f.vel.y - FRAGMENT_G * t);
        if (lying) this.w.y *= 0.12;
        this.w.normalize();
        const fade = k < 0.7 ? 1 : 1 - ((k - 0.7) / 0.3) ** 2;
        const size = f.size * fade;
        this.crystals.add(this.v, this.w, size, size * thick, f.spin * t, f.color, (f.glow ?? 1.6) * (lying ? 0.75 : 1));
        return true;
      }
      this.v.copy(f.at).addScaledVector(f.vel, t);
      this.v.y = Math.max(this.groundAt(this.v.x, this.v.z) + 0.02, this.v.y - 0.5 * FRAGMENT_G * t * t);
      this.w.copy(f.vel).setY(f.vel.y - FRAGMENT_G * t).normalize();
      const size = f.size * (1 - k * k);
      this.crystals.add(this.v, this.w, size, size * thick, f.spin * t, f.color, f.glow ?? 1.6);
      return true;
    });
    this.beams = this.beams.filter((b) => {
      const k = (now - b.born) / b.life;
      if (k >= 1) return false;
      this.streaks.add(b.tail, b.head, b.width * (1 - k) ** 0.7, b.color, b.intensity * (1 - k) ** 1.5);
      return true;
    });
    this.drawMeteors(now);
    this.warnings = this.warnings.filter((w) => {
      if (now >= w.end) return false;
      const k = Math.max(0, (now - w.start) / Math.max(1, w.end - w.start));
      // The targeting beam from the sky thickens and brightens as the strike nears; the Starfall's target is marked only
      // on the ground (SHB-19).
      if (w.sky) {
        this.w.copy(w.at).setY(w.at.y + 40);
        this.streaks.add(this.w, w.at, 0.012 + 0.05 * k * k, w.glow, 1.5 + 4 * k);
      }
      if (now - w.lastRing > 520 - 380 * k) {
        w.lastRing = now;
        this.ring(w.at, w.r * 1.15, 420, now, w.glow);
      }
      if (now - w.lastMote > 35) {
        w.lastMote = now;
        const r = this.rng;
        for (let i = 0; i < 2; i++) {
          const a = r.range(0, Math.PI * 2);
          const d = w.r * r.range(0.85, 1.1);
          const sp = 2.5 + 3 * k;
          this.glow.emit({ x: w.at.x + Math.cos(a) * d, y: w.at.y + 0.1, z: w.at.z + Math.sin(a) * d, vx: -Math.cos(a) * sp, vy: 0.3, vz: -Math.sin(a) * sp, life: (d / sp) * 900, size0: 0.05, size1: 0.1, color0: w.glow, color1: w.core, alpha: 1 }, now);
        }
      }
      if (now - w.lastLight > 150) {
        w.lastLight = now;
        this.light(w.at.x, w.at.y + 0.6, w.at.z, w.glow, 4 + 14 * k, 220, now, 4 + w.r);
      }
      return true;
    });
    const keep: Shot[] = [];
    for (const s of this.shots) {
      const k = (now - s.born) / s.dur;
      if (k >= 1) {
        if (s.beam || s.rail) continue;
        this.impact(s.look, s.to, now, s.splash);
        if (!s.straight && s.splash === 0) this.landed.push({ look: s.look, to: s.to, at: now });
        continue;
      }
      keep.push(s);
      this.pathAt(s, Math.max(0, k), this.v);
      const L = s.look;
      if (s.rail) {
        // A rail streak (WLK-10): dead straight from muzzle to target, fading and thinning; the Sentinel's has a white-hot
        // core and crackles with sparks along it at first, the Thresher's drips ichor and carries a bone spike across.
        const age = now - s.born;
        const fade = (1 - k) * (1 - k);
        this.streaks.add(s.from, s.to, L.width * (0.35 + 0.65 * fade), s.color, L.intensity * fade);
        if (!L.bio) this.streaks.add(s.from, s.to, L.width * 0.3 * fade, 0xffffff, L.intensity * fade);
        if (L.spike && age < SPIKE_FLY_MS) {
          this.w.subVectors(s.to, s.from);
          const len = this.w.length();
          this.v.copy(s.from).addScaledVector(this.w, age / SPIKE_FLY_MS);
          this.w.multiplyScalar(-Math.min(L.len, len * (age / SPIKE_FLY_MS)) / Math.max(1e-6, len)).add(this.v);
          this.streaks.add(this.w, this.v, 0.022, 0xf0e6cc, 1.6);
        }
        if (age < 220 && now - s.lastTrail > 35) {
          s.lastTrail = now;
          const r = this.rng;
          for (let i = 0; i < 2; i++) {
            this.v.lerpVectors(s.from, s.to, r.next());
            this.glow.emit({ x: this.v.x, y: this.v.y, z: this.v.z, vx: r.range(-0.6, 0.6), vy: r.range(-0.2, 0.6), vz: r.range(-0.6, 0.6), life: r.range(90, 180), size0: 0.04, size1: 0.01, color0: L.bio ? BIO : RAIL_WHITE, color1: L.bio ? BIO_DEEP : RAIL_BLUE, alpha: 1.2, gravity: L.bio ? 5 : 0 }, now);
          }
        }
        continue;
      }
      if (s.beam) {
        // A held lance beam (SKM-4): a flickering glow along its whole length with a white-hot core, fading at the end,
        // and motes thrown off where it burns into the target.
        const fade = k < 0.7 ? 1 : (1 - k) / 0.3;
        // Only while the shooter is still on the map: a removed one's matrices no longer place it in the world.
        if (s.source && inScene(s.source)) {
          if (L.ahead) focusJunction(s.source, s.from);
          else s.source.getWorldPosition(s.from);
        }
        const flicker = 0.85 + 0.15 * Math.sin(now / 18 + s.born);
        if (L.heavy) {
          // A massive beam (LSR-3): a wide halo pulsing round it, swelling as it lands, and the target burning while held.
          const pulse = 0.75 + 0.25 * Math.sin((now - s.born) / 38);
          const swell = Math.min(1, (now - s.born) / 60);
          this.streaks.add(s.from, s.to, L.width * 2.4 * pulse * fade * swell, s.color, L.intensity * 0.3 * fade);
          if (now - s.lastTrail > 45) {
            const r = this.rng;
            this.glow.emit({ x: s.to.x, y: s.to.y + 0.05, z: s.to.z, life: 120, size0: 0.5 * pulse, size1: 0.3, color0: 0xffffff, color1: L.color, alpha: 1.2 * fade }, now);
            this.v.lerpVectors(s.from, s.to, r.next());
            this.glow.emit({ x: this.v.x, y: this.v.y, z: this.v.z, vx: r.range(-0.4, 0.4), vy: r.range(0.2, 0.8), vz: r.range(-0.4, 0.4), life: r.range(140, 260), size0: 0.08, size1: 0.02, color0: L.flashColor, color1: L.color, alpha: 1.2 * fade }, now);
            if (now - s.born < 60 || Math.floor((now - s.born) / 120) !== Math.floor((s.lastTrail - s.born) / 120)) this.light(s.to.x, s.to.y + 0.3, s.to.z, L.color, 8 * fade, 160, now);
          }
        }
        this.streaks.add(s.from, s.to, L.width * flicker * fade, s.color, L.intensity * fade);
        this.streaks.add(s.from, s.to, L.width * (L.heavy ? 0.45 : 0.35) * fade, 0xffffff, L.intensity * fade * (L.hold ? HELD_CORE : 1));
        if (now - s.lastTrail > 45) {
          s.lastTrail = now;
          const r = this.rng;
          this.glow.emit({ x: s.to.x, y: s.to.y, z: s.to.z, vx: r.range(-0.8, 0.8), vy: r.range(0.4, 1.4), vz: r.range(-0.8, 0.8), life: r.range(160, 300), size0: 0.06, size1: 0.02, color0: L.flashColor, color1: L.bio ? BIO_DEEP : L.color, alpha: 1.2 * fade, gravity: 5 }, now);
        }
      } else if (s.straight) {
        // Tracer: a bright bolt whose tail never starts behind the muzzle.
        const back = Math.min(L.len, s.from.distanceTo(this.v));
        this.w.subVectors(s.to, s.from).normalize().multiplyScalar(-back).add(this.v);
        this.streaks.add(this.w, this.v, L.width, s.color, L.intensity);
        // A laser bolt's white-hot core (the Bastion's, HVY-5).
        if (L.core) this.streaks.add(this.w, this.v, L.width * 0.35, 0xffffff, L.intensity);
        // Stings and spines leave a short glowing wake of motes that drift and fade (R3D-12).
        if (L.bio && now - s.lastTrail > 22) {
          s.lastTrail = now;
          this.glow.emit({ x: this.w.x, y: this.w.y, z: this.w.z, vy: 0.15, life: 260, size0: L.width * 4, size1: L.width, color0: BIO, color1: BIO_DEEP, alpha: 0.8 }, now);
        }
      } else {
        if (L.shard) {
          // The crystal itself, pointing along its path and turning slowly about its length as it flies (spec 035).
          this.pathAt(s, Math.max(0, k - 0.02), this.w);
          this.w.subVectors(this.v, this.w);
          if (this.w.lengthSq() < 1e-10) this.w.subVectors(s.to, s.from);
          this.w.normalize();
          this.crystals.add(this.v, this.w, L.shard, L.shard * 0.3, (now - s.born) / 90, s.color, Math.min(CRYSTAL_SHOT_GLOW, L.intensity));
        }
        this.pathAt(s, Math.max(0, k - 0.04), this.w);
        const d = this.v.distanceTo(this.w);
        if (d > 1e-4) this.w.sub(this.v).multiplyScalar(L.len / d).add(this.v);
        // A flying crystal leaves only its glowing motes: no streak behind it, so it never reads as an arrow's shaft.
        if (L.blob) {
          // A round glob: a glowing ball of acid, a bright heart in a green body, every frame where it is (HVY-5).
          this.glow.emit({ x: this.v.x, y: this.v.y, z: this.v.z, life: 40, size0: L.blob * 2, size1: L.blob * 1.8, color0: s.color, alpha: 1.4 }, now);
          this.glow.emit({ x: this.v.x, y: this.v.y, z: this.v.z, life: 40, size0: L.blob * 0.8, size1: L.blob * 0.7, color0: L.acid ? L.acid.pale : 0xd8ff98, alpha: 0.8 }, now);
        } else if (!L.shard) this.streaks.add(this.w, this.v, L.width, s.color, L.intensity);
        if (now - s.lastTrail > 16) {
          s.lastTrail = now;
          if (L.thin) {
            // A small rocket (HRN-3): a thin wisp of smoke that thins out quickly, and a hot flame at its tail.
            this.smoke.emit({ x: this.w.x, y: this.w.y, z: this.w.z, vy: 0.06, life: this.quality.rich ? 520 : 260, size0: 0.03, size1: 0.11, color0: 0xc4beb4, color1: 0x86827a, alpha: 0.38, drag: 1 }, now);
            this.glow.emit({ x: this.w.x, y: this.w.y, z: this.w.z, life: 60, size0: L.width * 5, size1: L.width * 1.5, color0: 0xffffff, color1: L.color, alpha: 1.3 }, now);
          } else if (L.smokeTrail) this.smoke.emit({ x: this.v.x, y: this.v.y, z: this.v.z, vy: 0.1, life: this.quality.rich ? 900 : 400, size0: 0.05, size1: 0.28, color0: 0xb8b2a8, color1: 0x77736c, alpha: 0.42, drag: 1 }, now);
          this.glow.emit({ x: this.v.x, y: this.v.y, z: this.v.z, life: L.bio ? 220 : 90, size0: L.width * (L.bio ? 6 : 5), size1: L.width * 2, color0: s.color, color1: L.bio && s.color === L.color ? acidOf(L).deep : s.color, alpha: 1.1 * glowOf(L) }, now);
          if (L.bio) {
            // An acid glob drips glowing droplets and trails a wisp of green vapour (R3D-12).
            const r = this.rng;
            if (r.next() < 0.45) this.glow.emit({ x: this.v.x, y: this.v.y, z: this.v.z, vx: r.range(-0.2, 0.2), vz: r.range(-0.2, 0.2), life: r.range(350, 600), size0: L.width * 1.6, size1: L.width * 0.8, color0: acidOf(L).hot, color1: acidOf(L).deep, alpha: 1, gravity: 7 }, now);
            if (this.quality.rich && !this.busy && r.next() < 0.5) this.smoke.emit({ x: this.v.x, y: this.v.y, z: this.v.z, vy: 0.1, life: 700, size0: L.width * 1.5, size1: L.width * 5, color0: 0x8ab050, color1: 0x3a4a2a, alpha: 0.28, drag: 1 }, now);
          }
        }
      }
    }
    this.shots = keep;
    this.landed = this.landed.filter((l) => now - l.at < 250);
    this.drawLinks(now);
    this.flashes = this.flashes.filter((f) => {
      const k = (now - f.born) / 140;
      if (k >= 1) return false;
      this.streaks.add(f.tail, f.head, 0.012 * (1 - k), 0xc8f0a0, 1.6);
      return true;
    });
    this.streaks.end();
    this.crystals.end();
    this.glow.update(now);
    this.smoke.update(now);
    for (const l of this.lights) l.light.intensity = now < l.until ? l.power * (1 - (now - l.born) / Math.max(1, l.until - l.born)) ** 1.5 : 0;
    for (const f of this.rings) {
      const k = (now - f.born) / f.life;
      if (k >= 1) {
        f.mesh.visible = false;
        continue;
      }
      f.mesh.scale.setScalar(f.size * (0.15 + k));
      f.opacity = (1 - k) ** 2;
    }
    for (const f of this.puddles) {
      const k = (now - f.born) / f.life;
      if (k >= 1) {
        f.mesh.visible = false;
        continue;
      }
      // Glows brightest just after the splash, with a slow shimmer, then fades away; a superweapon's mark grows instead.
      const shimmer = 0.85 + 0.15 * Math.sin(now / 90 + f.size * 7);
      f.opacity = (f.grow ? 0.15 + 0.5 * k * k : 0.8 * (1 - k) ** 1.5) * shimmer;
    }
    for (const f of this.scorches) {
      const k = (now - f.born) / f.life;
      if (k >= 1) {
        f.mesh.visible = false;
        continue;
      }
      f.opacity = 0.75 * Math.min(1, (1 - k) * 3);
    }
    for (const p of [this.ringPool, this.scorchPool, this.puddlePool]) p.sync();
    this.shake *= Math.exp(-dt * 9);
    if (this.shake < 0.001) this.shake = 0;
  }

  /** Position along a shot's path at progress `k`: a straight line plus a parabolic arc. */
  private pathAt(s: Shot, k: number, out: Vec): Vec {
    out.lerpVectors(s.from, s.to, k);
    out.y += 4 * s.look.arc * s.from.distanceTo(s.to) * k * (1 - k);
    return out;
  }
}
