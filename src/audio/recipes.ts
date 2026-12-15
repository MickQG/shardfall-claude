import type { Faction } from '../data/defs';
import { Rng } from '../sim';

/**
 * Sound recipes (AUD-5, AUD-6): every effect is data describing layers (an oscillator or filtered noise, its pitch
 * sweep, filters, envelope and level), and the engine turns them into Web Audio nodes. Everything here is pure, so the
 * recipes, the variation, the voice budget, the pan and the mixes can be tested without any audio device.
 */

/** The world sounds every palette has (AUD-5, AUD-6). */
export type CommonName = 'zap' | 'rocket' | 'cannon' | 'slash' | 'laser' | 'lance' | 'rail' | 'boom' | 'pop' | 'bigboom' | 'crunch' | 'sw_launch' | 'sw_strike' | 'weld' | 'barrage';
/**
 * World sounds only the Shardborn make (SHB-32): a prism beam's bounce, the Lens Arrays' joined Focus beam, Shatter's shard
 * patch, a building growing out of the ground and a Root Spire drawing shards up; the Choir's laser pulse (SHB-50); and the
 * Heartstone's massive beam (LSR-3).
 */
export type CrystalName = 'bounce' | 'focus' | 'shatter' | 'grow' | 'mine' | 'colossus' | 'pulse' | 'heartBeam';
export type WorldName = CommonName | CrystalName;
export type UiName = 'hover' | 'click' | 'built' | 'ready' | 'alert' | 'deny' | 'ack' | 'ackAttack';
export type SoundName = WorldName | UiName;

export const WORLD_SOUNDS: readonly CommonName[] = ['zap', 'rocket', 'cannon', 'slash', 'laser', 'lance', 'rail', 'boom', 'pop', 'bigboom', 'crunch', 'sw_launch', 'sw_strike', 'weld', 'barrage'];
export const CRYSTAL_ONLY: readonly CrystalName[] = ['bounce', 'focus', 'shatter', 'grow', 'mine', 'colossus', 'pulse', 'heartBeam'];
/** Every world sound of the crystal palette (SHB-32). */
export const CRYSTAL_SOUNDS: readonly WorldName[] = [...WORLD_SOUNDS, ...CRYSTAL_ONLY];
export const UI_SOUNDS: readonly UiName[] = ['hover', 'click', 'built', 'ready', 'alert', 'deny', 'ack', 'ackAttack'];

export interface FilterSpec {
  type: 'bandpass' | 'lowpass' | 'highpass';
  f: number;
  /** End frequency of an exponential sweep over the layer's life. */
  to?: number;
  q: number;
}

export interface Layer {
  /** The sharp attack, the body, or the tail. */
  role: 'attack' | 'body' | 'tail';
  src: 'osc' | 'noise';
  wave?: 'sine' | 'square' | 'sawtooth' | 'triangle';
  /** Oscillator pitch, Hz, and where it slides to over the layer's life. */
  freq?: number;
  to?: number;
  /** Extra partials as ratios of `freq`: whole numbers are harmonic, others ring like metal. */
  ratios?: readonly number[];
  /** One filter, or several in parallel (formants for noise). */
  filters?: readonly FilterSpec[];
  /** Start (s after the sound's start), length (s), peak level. */
  at: number;
  dur: number;
  gain: number;
  attack?: number;
  /** Pitch wobble (a gurgle): rate Hz, depth Hz. */
  wobble?: { rate: number; depth: number };
  /** Amplitude trill (a chitter): rate Hz. */
  trill?: number;
}

export interface Recipe {
  layers: readonly Layer[];
}

/** Inharmonic partial ratios of a struck metal bar: the Aegis ring. */
export const INHARMONIC = [1, 2.76, 5.4, 8.93] as const;

const bp = (f: number, to: number | undefined, q: number): FilterSpec => (to === undefined ? { type: 'bandpass', f, q } : { type: 'bandpass', f, to, q });
const lp = (f: number, to?: number): FilterSpec => (to === undefined ? { type: 'lowpass', f, q: 0.7 } : { type: 'lowpass', f, to, q: 0.7 });
const hp = (f: number): FilterSpec => ({ type: 'highpass', f, q: 0.7 });

function osc(role: Layer['role'], wave: NonNullable<Layer['wave']>, freq: number, to: number | undefined, at: number, dur: number, gain: number, extra: Partial<Layer> = {}): Layer {
  const l: Layer = { role, src: 'osc', wave, freq, at, dur, gain, ...extra };
  if (to !== undefined) l.to = to;
  return l;
}
function noise(role: Layer['role'], filters: readonly FilterSpec[], at: number, dur: number, gain: number, extra: Partial<Layer> = {}): Layer {
  return { role, src: 'noise', filters, at, dur, gain, ...extra };
}
/** Two parallel formant bands that sweep down together: the wet, vocal quality of Vrax noise. */
const formants = (f1: number, f2: number, t1: number, t2: number, q = 5): FilterSpec[] => [bp(f1, t1, q), bp(f2, t2, q)];

// ---------------------------------------------------------------------------------------------------------------
// Aegis (human): metallic and mechanical. Inharmonic partials, ringing bandpass, servo whine, hard clicks.
// ---------------------------------------------------------------------------------------------------------------
const aClick = (gain: number, at = 0, f = 3500): Layer => noise('attack', [hp(f)], at, 0.012, gain, { attack: 0.001 });
const aRing = (f: number, to: number | undefined, dur: number, gain: number, at = 0, role: Layer['role'] = 'body'): Layer => osc(role, 'sine', f, to, at, dur, gain, { ratios: INHARMONIC });
const aMetal = (f: number, dur: number, gain: number, at = 0): Layer => noise('tail', [bp(f, f * 0.8, 12)], at, dur, gain);
const aWhine = (f: number, to: number, dur: number, gain: number, at = 0): Layer => osc('body', 'sawtooth', f, to, at, dur, gain, { filters: [lp(3200, 900)] });

const AEGIS: Record<CommonName, Recipe> = {
  zap: { layers: [aClick(0.05), aRing(1500, 900, 0.06, 0.035, 0.002), aMetal(2800, 0.06, 0.03, 0.01)] },
  laser: { layers: [aClick(0.04, 0, 5000), aWhine(1800, 500, 0.12, 0.03, 0.003), aRing(2400, 1200, 0.1, 0.02, 0.005)] },
  // A held beam whose tone rises as it burns in (SKM-5); only the Vrax field one, this is the Aegis palette's version.
  lance: { layers: [aClick(0.04, 0, 4000), aWhine(500, 1600, 0.4, 0.03, 0.004), aRing(900, 1800, 0.36, 0.02, 0.01, 'tail')] },
  // The Sentinel's rail (WLK-12): a charge whine rising over the charge (RAIL_CHARGE_MS), then a sharp crack, a low thump and
  // a metallic ring.
  rail: { layers: [aWhine(300, 2400, 0.14, 0.035), noise('attack', [hp(2200)], 0.14, 0.02, 0.16, { attack: 0.001 }), osc('body', 'sine', 150, 60, 0.14, 0.15, 0.12), aRing(1800, 1500, 0.4, 0.03, 0.145, 'tail')] },
  slash: { layers: [aClick(0.06, 0, 4500), aMetal(4000, 0.1, 0.07, 0.004), aRing(1900, 1500, 0.08, 0.02, 0.006)] },
  rocket: { layers: [aClick(0.06, 0, 2200), noise('body', [bp(2500, 300, 1.2)], 0.004, 0.25, 0.1), aWhine(300, 120, 0.2, 0.03, 0.01), aRing(600, 420, 0.18, 0.018, 0.01, 'tail')] },
  cannon: { layers: [noise('attack', [hp(1500)], 0, 0.02, 0.1, { attack: 0.001 }), osc('body', 'sine', 110, 45, 0, 0.25, 0.22), aMetal(900, 0.3, 0.05, 0.01), aRing(220, 200, 0.35, 0.03, 0.01, 'tail')] },
  boom: { layers: [noise('attack', [lp(5000)], 0, 0.03, 0.2, { attack: 0.001 }), osc('body', 'sine', 90, 35, 0, 0.45, 0.28), noise('tail', [bp(1800, 80, 0.9)], 0.01, 0.6, 0.22), aRing(140, 120, 0.5, 0.045, 0.02, 'tail')] },
  pop: { layers: [aClick(0.06, 0, 2500), noise('body', [bp(2500, 200, 1)], 0.002, 0.15, 0.12), aRing(700, 400, 0.12, 0.028, 0.004, 'tail')] },
  bigboom: {
    layers: [noise('attack', [lp(6000)], 0, 0.04, 0.3, { attack: 0.001 }), osc('body', 'sine', 70, 24, 0, 1.1, 0.5), noise('tail', [bp(1500, 90, 0.8)], 0.02, 1.2, 0.3), osc('tail', 'sawtooth', 55, 35, 0.05, 0.9, 0.05, { ratios: INHARMONIC, filters: [lp(700)] })],
  },
  crunch: { layers: [aClick(0.08, 0, 1800), noise('body', [bp(900, 120, 1)], 0, 0.16, 0.2), osc('body', 'triangle', 75, 40, 0, 0.12, 0.16), aRing(330, 260, 0.14, 0.03, 0.005, 'tail')] },
  sw_launch: { layers: [aClick(0.08, 0, 1500), aWhine(200, 1600, 1.2, 0.1, 0.01), noise('tail', [bp(300, 3000, 1.1)], 0.02, 1.2, 0.08), aRing(400, 1200, 1.1, 0.03, 0.02, 'tail')] },
  sw_strike: { layers: [noise('attack', [lp(5000)], 0, 0.05, 0.4, { attack: 0.001 }), osc('body', 'sine', 55, 20, 0, 1.6, 0.6), noise('tail', [bp(1200, 40, 0.8)], 0.02, 1.7, 0.5), aRing(90, 70, 1.4, 0.08, 0.03, 'tail')] },
  // The Motor Pool's repair drones at work (DRN-3): a quiet electric crackle, a run of small arc snaps over a short, low buzz.
  weld: { layers: [aClick(0.025, 0, 4200), aClick(0.02, 0.05, 3600), aClick(0.025, 0.11, 4600), aClick(0.018, 0.17, 3900), osc('body', 'sawtooth', 120, 118, 0, 0.24, 0.012, { filters: [lp(1600)], trill: 55 }), aRing(2100, 1900, 0.12, 0.006, 0.02, 'tail')] },
  // One rocket of the Hornet's barrage leaving its tube (HRN-4): a light, short launch, a sharp tick and a quick high
  // hiss that rises away, lighter and shorter than the Bulwark Tank's shot.
  barrage: { layers: [aClick(0.04, 0, 3200), noise('body', [bp(3600, 1400, 1.4)], 0.003, 0.12, 0.06), aWhine(520, 260, 0.1, 0.02, 0.004), aRing(900, 760, 0.08, 0.01, 0.008, 'tail')] },
};

// ---------------------------------------------------------------------------------------------------------------
// Vrax (alien): organic and wet. Noise through formant sweeps, low clicks, gurgles and chitter.
// ---------------------------------------------------------------------------------------------------------------
const vClick = (gain: number, f = 240, at = 0): Layer => osc('attack', 'sine', f, f * 0.4, at, 0.025, gain, { attack: 0.002 });
const vWet = (role: Layer['role'], f1: number, f2: number, t1: number, t2: number, at: number, dur: number, gain: number, q = 5): Layer => noise(role, formants(f1, f2, t1, t2, q), at, dur, gain);
const vGurgle = (f: number, to: number, dur: number, gain: number, at = 0, rate = 22): Layer => osc('tail', 'triangle', f, to, at, dur, gain, { wobble: { rate, depth: f * 0.18 } });

const VRAX: Record<CommonName, Recipe> = {
  zap: { layers: [vClick(0.06, 260), vWet('body', 900, 2200, 500, 1200, 0, 0.07, 0.08), vGurgle(300, 160, 0.09, 0.03, 0.01)] },
  laser: { layers: [vClick(0.05, 300), vWet('body', 1400, 3000, 700, 1600, 0.002, 0.14, 0.09), osc('tail', 'sine', 500, 250, 0.01, 0.12, 0.03, { wobble: { rate: 40, depth: 60 } })] },
  // The Glare Skimmer's lance (SKM-5): a wet crackle, then a beam tone that rises over the held beam, and a sizzle where it bites.
  lance: { layers: [vClick(0.06, 280), osc('body', 'triangle', 320, 1100, 0.01, 0.4, 0.06, { wobble: { rate: 26, depth: 30 } }), vWet('tail', 800, 2200, 1600, 3600, 0.05, 0.36, 0.06, 5)] },
  // The Thresher's rail spine (WLK-12): a gurgling whine rising over the charge, then a wet snap and the crack of bone.
  rail: { layers: [osc('body', 'triangle', 220, 1400, 0, 0.14, 0.04, { wobble: { rate: 30, depth: 25 } }), vClick(0.12, 180, 0.14), noise('attack', [hp(2600)], 0.14, 0.015, 0.08, { attack: 0.001 }), vWet('tail', 1800, 3800, 600, 1400, 0.142, 0.14, 0.16, 4)] },
  slash: { layers: [vClick(0.07, 200), vWet('body', 1500, 4000, 800, 2500, 0, 0.08, 0.16, 4), osc('tail', 'triangle', 900, 700, 0.01, 0.08, 0.03, { trill: 30 })] },
  rocket: { layers: [vClick(0.07, 180), vWet('body', 400, 1200, 200, 700, 0.003, 0.25, 0.14, 4), vGurgle(180, 90, 0.2, 0.04, 0.01)] },
  cannon: { layers: [vClick(0.1, 150), osc('body', 'sine', 90, 40, 0, 0.25, 0.25), vWet('tail', 250, 700, 120, 350, 0.005, 0.22, 0.16, 4)] },
  boom: { layers: [vClick(0.14, 130), osc('body', 'sine', 80, 30, 0, 0.45, 0.28), vWet('tail', 200, 600, 80, 250, 0.005, 0.5, 0.36, 3), vGurgle(140, 60, 0.4, 0.05, 0.03, 14)] },
  pop: { layers: [vClick(0.08, 200), vWet('body', 600, 1800, 250, 700, 0.002, 0.2, 0.2, 4), vGurgle(220, 110, 0.18, 0.04, 0.005)] },
  bigboom: { layers: [vClick(0.18, 110), osc('body', 'sine', 65, 24, 0, 1, 0.45), vWet('tail', 250, 800, 60, 200, 0.01, 1.1, 0.32, 3), vGurgle(120, 50, 0.9, 0.08, 0.04, 9)] },
  crunch: { layers: [vClick(0.1, 170), vWet('body', 500, 1500, 200, 600, 0, 0.17, 0.26, 3), osc('body', 'sine', 70, 35, 0, 0.12, 0.2)] },
  sw_launch: { layers: [vClick(0.08, 150), osc('body', 'triangle', 150, 900, 0.01, 1.2, 0.08, { wobble: { rate: 18, depth: 40 } }), vWet('tail', 300, 900, 1200, 3000, 0.02, 1.2, 0.1, 4)] },
  sw_strike: { layers: [vClick(0.22, 90), osc('body', 'sine', 55, 20, 0, 1.6, 0.6), vWet('tail', 200, 700, 40, 150, 0.01, 1.7, 0.5, 3), vGurgle(100, 40, 1.4, 0.08, 0.05, 7)] },
  // Only the Aegis drones mend with a crackle and only the Hornet looses a barrage; the Vrax palette keeps a wet version of each for completeness (AUD-6).
  weld: { layers: [vClick(0.05, 300), vWet('body', 1800, 3600, 1200, 2600, 0, 0.18, 0.06, 4), osc('tail', 'triangle', 600, 500, 0.02, 0.12, 0.02, { trill: 40 })] },
  barrage: { layers: [vClick(0.05, 220), vWet('body', 600, 1600, 300, 900, 0.003, 0.12, 0.08, 4)] },
};

// ---------------------------------------------------------------------------------------------------------------
// Shardborn (crystal, SHB-32, SHB-42): glass, soft and low. Sine partials on whole-number ratios (a glass rings sweet,
// where a metal bar clangs inharmonic), and a slow beat between two glasses tuned a hair apart. Since round 6 (SHB-42) the
// palette sits with the main score's warmth: no partial above CRYSTAL_TOP, nothing that swells in faster than
// CRYSTAL_ATTACK, and no ring longer than CRYSTAL_RING. Sounds tell apart by pitch, length, weight and soft noise rather
// than high pings. No formant noise, no gurgles, no hard clicks: never the Aegis metal or the Vrax wet noise.
// ---------------------------------------------------------------------------------------------------------------
/** The partials of a ringing glass, as ratios of its fundamental: whole numbers only. */
export const GLASS = [1, 2, 3] as const;
/** The highest any partial of a crystal sound, acknowledgement or building cue reaches, Hz (SHB-42). */
export const CRYSTAL_TOP = 1600;
/** The fastest any crystal layer swells in, s (SHB-42): no struck, pinging start. */
export const CRYSTAL_ATTACK = 0.015;
/** The longest any crystal ring lasts, s (SHB-42). Only a deep fall under 80 Hz may run longer. */
export const CRYSTAL_RING = 1.2;
/** The soft touch of a glass: a low sine that swells in over a breath instead of a click or a ping. */
const cTap = (f: number, gain: number, at = 0, dur = 0.07): Layer => osc('attack', 'sine', f, undefined, at, dur, gain, { attack: 0.018 });
/** A glass ringing on after it is touched; `cBeat` adds a second glass a hair sharp, so the two shimmer against each other. */
const cRing = (f: number, to: number | undefined, dur: number, gain: number, at = 0, role: Layer['role'] = 'tail'): Layer => osc(role, 'sine', f, to, at, dur, gain, { ratios: GLASS, attack: 0.02 });
const cBeat = (f: number, dur: number, gain: number, at = 0): Layer[] => [cRing(f, undefined, dur, gain, at), cRing(f * 1.006, undefined, dur, gain * 0.8, at)];
/** Bowed glass: a soft sine and its octave that swell in slowly and sing, under a warm low-pass. */
const cBow = (f: number, to: number | undefined, dur: number, gain: number, at = 0, role: Layer['role'] = 'body', swell = 0.3): Layer =>
  osc(role, 'sine', f, to, at, dur, gain, { ratios: [1, 2], attack: Math.max(0.03, dur * swell), filters: [lp(1400)] });
/** The low weight of a crystal mass landing or bursting: a falling sine, rounded at the start. */
const cThump = (f: number, to: number, dur: number, gain: number, at = 0): Layer => osc('body', 'sine', f, to, at, dur, gain, { attack: CRYSTAL_ATTACK });
/** A shatter: a few low glass touches scattered over a moment, each a little softer than the last. */
const cShards = (fs: readonly number[], gain: number, at = 0, gap = 0.03): Layer[] => fs.map((f, i) => cTap(f, gain * (1 - i * 0.15), at + i * gap, 0.08));
/** Fine fragments settling: a soft, dark rustle of noise through one low-pass (no formants, no click). */
const cDust = (at: number, dur: number, gain: number): Layer => noise('tail', [lp(1400, 500)], at, dur, gain, { attack: 0.02 });

/**
 * When a colossus's death sound shatters, s after it starts: the end of its crack, as the 3D view's COLOSSUS_CRACK_MS
 * (SHB-39).
 */
export const COLOSSUS_BURST = 0.5;

const CRYSTAL: Record<WorldName, Recipe> = {
  // The Shardling's shard volley (SHB-12): a flicked chip of glass.
  zap: { layers: [cTap(1100, 0.035), osc('body', 'sine', 520, 400, 0.004, 0.06, 0.03, { ratios: [1, 2], attack: CRYSTAL_ATTACK }), cRing(420, undefined, 0.12, 0.016, 0.006)] },
  // The prism beam (SHB-8): a glass tone that sings for the beam's moment.
  laser: { layers: [cTap(1200, 0.03), osc('body', 'sine', 500, 495, 0.003, 0.13, 0.035, { ratios: GLASS, attack: 0.02 }), ...cBeat(375, 0.18, 0.014, 0.01)] },
  // The Lens Array's held laser (SHB-13): a bowed glass that swells and holds over the beam's half second, rising a little.
  lance: { layers: [cTap(900, 0.022), cBow(330, 350, 0.5, 0.035, 0.004), cBow(331.5, 351.5, 0.5, 0.028, 0.004), cRing(440, 466, 0.45, 0.012, 0.05)] },
  // The Geode's and Monolith's rail beams (SHB-19): a short swell of glass, then a firm touch, a deep weight and a ring.
  rail: { layers: [cBow(200, 600, 0.06, 0.03, 0, 'body', 0.6), cTap(1000, 0.07, 0.045, 0.06), cThump(160, 70, 0.15, 0.1, 0.045), ...cBeat(400, 0.4, 0.02, 0.05)] },
  // Only the Vrax claw and bite; the crystal palette keeps a glass version for completeness (AUD-6).
  slash: { layers: [cTap(1300, 0.04), osc('body', 'sine', 600, 450, 0, 0.07, 0.03, { ratios: [1, 2], attack: CRYSTAL_ATTACK }), cRing(480, undefined, 0.12, 0.014, 0.008)] },
  // The Splinter's shard volley: a heavier spinning shard that whirs away and rings.
  rocket: { layers: [cTap(800, 0.045), osc('body', 'sine', 450, 250, 0.004, 0.2, 0.04, { ratios: [1, 2], attack: 0.02 }), ...cBeat(350, 0.25, 0.016, 0.01)] },
  // A crystal cannon (AUD-6: every palette has every shared name; no Shardborn unit fires one since the Heartstone's beam,
  // LSR-3): a deep resonant thump under a sung glass.
  cannon: { layers: [cTap(600, 0.06), cThump(120, 55, 0.25, 0.2), cBow(330, 220, 0.3, 0.04, 0.005, 'body', 0.1), ...cBeat(330, 0.5, 0.025, 0.01)] },
  // The Heartstone's massive beam (LSR-3): a deep, powerful crystal beam, lower and louder than the Lens Array's held
  // laser. A soft glass touch, a heavy low weight, a low glass and its fifth bowed and falling a little over the beam's
  // half second, a dark low roar of light under them, and a low pair of glasses shimmering on as it fades.
  heartBeam: {
    layers: [
      cTap(500, 0.06),
      cThump(110, 45, 0.5, 0.22),
      cBow(110, 98, 0.55, 0.07, 0.01, 'body', 0.15),
      cBow(165, 147, 0.55, 0.05, 0.01, 'body', 0.15),
      cBow(330, 294, 0.5, 0.025, 0.03, 'body', 0.2),
      noise('body', [lp(900, 300)], 0.01, 0.5, 0.05, { attack: 0.03 }),
      ...cBeat(220, 0.9, 0.03, 0.15),
    ],
  },
  // A Monolith or Heartstone falling (SHB-39): the body cracks with light, a bowed glass swelling and rising, then, as it
  // shatters (COLOSSUS_BURST), a great shatter, deeper and longer than any other death: a deep fall, a dark rush of
  // fragments a long while, and two low glasses ringing on.
  colossus: {
    layers: [
      cTap(700, 0.03),
      cBow(110, 196, COLOSSUS_BURST, 0.05, 0, 'body', 0.9),
      cBow(440, 660, COLOSSUS_BURST, 0.02, 0.05, 'body', 0.9),
      cTap(500, 0.14, COLOSSUS_BURST, 0.1),
      cThump(55, 18, 1.8, 0.5, COLOSSUS_BURST),
      noise('tail', [lp(1500, 200)], COLOSSUS_BURST + 0.02, 2, 0.18, { attack: 0.02 }),
      ...cShards([1300, 1000, 1450, 1150], 0.06, COLOSSUS_BURST + 0.02, 0.08),
      ...cBeat(220, CRYSTAL_RING, 0.05, COLOSSUS_BURST + 0.04),
    ],
  },
  // A crystal blast bursting: a low thump, a few glass fragments, a dark rustle and a ring.
  boom: { layers: [cTap(800, 0.08), cThump(90, 35, 0.45, 0.26), ...cShards([1200, 950, 1400], 0.045, 0.01), cDust(0.005, 0.25, 0.04), ...cBeat(294, 0.6, 0.03, 0.02)] },
  // A small death: the unit shatters.
  pop: { layers: [cTap(1000, 0.06), ...cShards([1300, 900], 0.04, 0.02), cThump(300, 150, 0.1, 0.08), cDust(0.005, 0.14, 0.03), cRing(440, undefined, 0.3, 0.025, 0.006)] },
  // A big death: a great crystal shatters, deep and long, its fragments raining down.
  bigboom: {
    layers: [cTap(700, 0.12), cThump(70, 24, 1.1, 0.48), noise('tail', [lp(1500, 250)], 0.02, 1.2, 0.18, { attack: 0.02 }), ...cShards([1250, 950, 1450], 0.06, 0.02, 0.06), ...cBeat(220, CRYSTAL_RING, 0.05, 0.03)],
  },
  // A squad crushed (BAL-2): a quick crunch of glass under weight.
  crunch: { layers: [cTap(900, 0.07), cThump(75, 40, 0.12, 0.16), ...cShards([1200, 850], 0.05, 0.005, 0.02), cRing(370, undefined, 0.16, 0.025, 0.006)] },
  // The Starfall Engine charging (SHB-16): two bowed glasses rising two octaves, swelling slowly.
  sw_launch: { layers: [cTap(660, 0.05), cBow(110, 440, 1.2, 0.08, 0.01, 'body', 0.5), cBow(165, 660, 1.2, 0.05, 0.05, 'body', 0.5), ...cBeat(440, 1.1, 0.025, 0.1)] },
  // The Starfall strike: a huge shatter, a deep fall and fragments raining a long while.
  sw_strike: {
    layers: [cTap(600, 0.2), cThump(55, 20, 1.6, 0.6), noise('tail', [lp(1500, 60)], 0.02, 1.7, 0.4, { attack: 0.02 }), ...cShards([1300, 1000, 1450, 1150], 0.08, 0.02, 0.07), ...cBeat(165, CRYSTAL_RING, 0.08, 0.03)],
  },
  // The Monolith regrowing the army round it (SHB-47, SHB-50; the Choir's heal before round 10): a soft, rising glassy shimmer.
  weld: { layers: [osc('attack', 'sine', 880, undefined, 0, 0.08, 0.015, { attack: 0.025 }), cBow(440, 495, 0.25, 0.02, 0, 'body', 0.35), ...cBeat(440, 0.3, 0.01, 0.03)] },
  // Only the Aegis Hornet looses a barrage; a glass version for completeness (AUD-6).
  barrage: { layers: [cTap(900, 0.03), osc('body', 'sine', 500, 320, 0.004, 0.1, 0.025, { ratios: [1, 2], attack: 0.02 }), cRing(400, undefined, 0.12, 0.012, 0.01)] },
  // A prism beam bouncing on to a second unit (SHB-8): a shorter, lighter glint, rising.
  bounce: { layers: [cTap(1400, 0.025), osc('body', 'sine', 520, 600, 0.002, 0.06, 0.022, { ratios: [1, 2], attack: CRYSTAL_ATTACK }), cRing(500, undefined, 0.1, 0.012, 0.006)] },
  // Lens Arrays joining their beams (SHB-14): a bowed glass chord, root, fifth and octave, fuller than one lens.
  focus: { layers: [cTap(880, 0.03), cBow(220, 230, 0.55, 0.04), cBow(330, 345, 0.55, 0.03, 0.01), cBow(440, 460, 0.55, 0.025, 0.02), cRing(440, undefined, 0.5, 0.012, 0.05)] },
  // One pulse of the Choir's laser burst (SHB-50): the brightest, quickest crystal shot, a high glass flick falling a
  // little, a short sung octave under it and a brief ring; four in a row a few ticks apart read as one quick burst.
  pulse: { layers: [osc('attack', 'sine', 1500, 1150, 0, 0.05, 0.02, { attack: CRYSTAL_ATTACK }), osc('body', 'sine', 760, 560, 0.004, 0.07, 0.026, { ratios: [1, 2], attack: CRYSTAL_ATTACK }), cRing(520, undefined, 0.1, 0.01, 0.008)] },
  // Shatter's shard patch forming where a unit died (SHB-11): a little glass settling.
  shatter: { layers: [cTap(1100, 0.02), ...cShards([1350], 0.016, 0.03), cRing(500, undefined, 0.25, 0.014, 0.01, 'body')] },
  // A building growing out of the ground (SHB-3): a low swell of bowed glass rising an octave, a soft weight and a ring.
  grow: { layers: [osc('attack', 'sine', 450, undefined, 0, 0.1, 0.025, { attack: 0.025 }), cBow(110, 220, 0.9, 0.06, 0, 'body', 0.5), cBow(165, 330, 0.9, 0.04, 0.05, 'body', 0.5), cThump(60, 45, 0.4, 0.08), ...cBeat(330, 0.8, 0.018, 0.3)] },
  // A Root Spire drawing shards up (SHB-10): a faint, short glassy draw, quiet enough to sit under everything.
  mine: { layers: [cTap(800, 0.012), cBow(260, 300, 0.2, 0.012, 0, 'body', 0.4), cRing(390, undefined, 0.2, 0.008, 0.03)] },
};

// ---------------------------------------------------------------------------------------------------------------
// UI sounds (AUD-11): quiet and short, so they do not tire the ear. The same for both factions.
// ---------------------------------------------------------------------------------------------------------------
const UI: Record<UiName, Recipe> = {
  hover: { layers: [noise('attack', [hp(5000)], 0, 0.008, 0.012, { attack: 0.001 }), osc('body', 'sine', 1900, 1700, 0, 0.03, 0.018)] },
  click: { layers: [noise('attack', [hp(3000)], 0, 0.01, 0.03, { attack: 0.001 }), osc('body', 'triangle', 700, 480, 0, 0.05, 0.05)] },
  built: { layers: [noise('attack', [hp(2500)], 0, 0.012, 0.03), osc('body', 'triangle', 520, undefined, 0, 0.14, 0.09), osc('tail', 'triangle', 780, undefined, 0.09, 0.22, 0.09)] },
  ready: { layers: [osc('attack', 'triangle', 660, undefined, 0, 0.1, 0.1), osc('body', 'triangle', 990, undefined, 0.1, 0.16, 0.1)] },
  alert: { layers: [osc('attack', 'square', 880, undefined, 0, 0.14, 0.09), osc('body', 'square', 660, undefined, 0.16, 0.18, 0.09)] },
  deny: { layers: [osc('attack', 'square', 220, 180, 0, 0.09, 0.07), osc('body', 'square', 165, 130, 0.1, 0.14, 0.07)] },
  ack: { layers: [osc('attack', 'triangle', 740, undefined, 0, 0.05, 0.08), osc('body', 'triangle', 1110, undefined, 0.045, 0.07, 0.07)] },
  ackAttack: { layers: [osc('attack', 'square', 440, 330, 0, 0.05, 0.05), osc('body', 'square', 660, undefined, 0.05, 0.08, 0.05)] },
};

/**
 * A building of the Shardborn's finishing (SHB-32, SHB-42): the construction-finished cue in glass, one soft low tone (a
 * glass on A3 and its twin a hair sharp, swelling in and ringing on). Every other UI sound is the same for all factions.
 */
const CRYSTAL_BUILT: Recipe = { layers: [osc('body', 'sine', 220, undefined, 0, 0.42, 0.08, { ratios: GLASS, attack: 0.03 }), osc('tail', 'sine', 220 * 1.004, undefined, 0.01, 0.42, 0.05, { ratios: GLASS, attack: 0.04 })] };

/** The world palette of a faction (AUD-6, SHB-32). */
const palette = (faction: Faction): Partial<Record<WorldName, Recipe>> => (faction === 'alien' ? VRAX : faction === 'crystal' ? CRYSTAL : AEGIS);

/** The recipe for a sound name; world sounds are faction palettes (AUD-6). Aegis and Vrax have none for the Shardborn's own sounds. */
export function recipeFor(name: SoundName, faction: Faction = 'human'): Recipe | undefined {
  if (name === 'built' && faction === 'crystal') return CRYSTAL_BUILT;
  if ((UI_SOUNDS as readonly string[]).includes(name)) return UI[name as UiName];
  return palette(faction)[name as WorldName];
}

/** What marks a faction's timbre, counted over its world recipes (AUD-6, SHB-32). */
export function paletteOf(faction: Faction): { inharmonic: number; ringing: number; formantNoise: number; lowClicks: number; wet: number; hardClicks: number; glass: number; layers: number } {
  const recipes = Object.values(palette(faction));
  const layers = recipes.flatMap((r) => r.layers);
  return {
    inharmonic: layers.filter((l) => l.ratios?.some((r) => !Number.isInteger(r))).length,
    ringing: layers.filter((l) => l.filters?.some((f) => f.type === 'bandpass' && f.q >= 10)).length,
    formantNoise: layers.filter((l) => l.src === 'noise' && (l.filters?.filter((f) => f.type === 'bandpass').length ?? 0) >= 2).length,
    lowClicks: layers.filter((l) => l.role === 'attack' && l.src === 'osc' && l.dur <= 0.03 && (l.freq ?? 1e9) < 400).length,
    // Gurgles and chitters: a wobbling pitch or a trilled level.
    wet: layers.filter((l) => l.wobble !== undefined || l.trill !== undefined).length,
    // Hard clicks: noise bursts of a few milliseconds with an instant attack.
    hardClicks: layers.filter((l) => l.src === 'noise' && l.dur <= 0.03 && (l.attack ?? 0.004) <= 0.002).length,
    // Ringing glass: sine partials on whole-number ratios, sounding a tenth of a second or more.
    glass: layers.filter((l) => l.src === 'osc' && l.wave === 'sine' && (l.ratios ?? [1]).every((r) => Number.isInteger(r)) && (l.ratios?.length ?? 1) >= 3 && l.dur >= 0.1).length,
    layers: layers.length,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Acknowledgement sounds (AUD-7): one short "select" and one different "command" per unit kind, never a voice.
// ---------------------------------------------------------------------------------------------------------------
/** Base pitch of each unit kind's acknowledgement: light units chirp high, heavy ones speak low. */
const ACK_PITCH: Readonly<Record<string, number>> = {
  hum_hauler: 300, hum_rifleman: 880, hum_rocketeer: 760, hum_buggy: 1040, hum_tank: 420, hum_artillery: 340, hum_paladin: 200, hum_hornet: 580, hum_sentinel: 250,
  // Heavy infantry (HVY-5): each a step below its faction's light infantry, a heavier voice from the same squad.
  hum_bastion: 640, ali_carapace: 620, shb_facetguard: 335,
  ali_gorger: 180, ali_skitter: 1200, ali_spitter: 900, ali_stalker: 1400, ali_brute: 150, ali_lobber: 260, ali_skimmer: 340, ali_thresher: 220, ali_strider: 120,
  // Shardborn (SHB-32): a glass tone, pitched by kind as the others are; an octave below the others (SHB-42), so even the
  // highest kind's glass partials stay under CRYSTAL_TOP.
  shb_tumbler: 155, shb_shardling: 450, shb_lancer: 390, shb_flicker: 495, shb_geode: 215, shb_lens: 175, shb_choir: 290, shb_monolith: 132, shb_heartstone: 105,
};
export const ACK_KINDS: readonly string[] = Object.keys(ACK_PITCH);

/** Aegis: radio blips, servo whirs and relay clicks. */
function aegisAck(f: number, mode: 'select' | 'command'): Recipe {
  const heavy = f < 500;
  const click = noise('attack', [hp(3000)], 0, 0.012, 0.045, { attack: 0.001 });
  if (mode === 'select') {
    const l = [click, osc('body', 'sine', f, undefined, 0.005, 0.07, 0.06, { ratios: [1, 2.76] })];
    if (heavy) l.push(osc('tail', 'sawtooth', f * 0.6, f, 0.02, 0.12, 0.03, { filters: [lp(1400)] }));
    return { layers: l };
  }
  const l = [click, osc('body', 'sine', f, undefined, 0.005, 0.06, 0.06, { ratios: [1, 2.76] }), osc('body', 'sine', f * 1.5, undefined, 0.07, 0.07, 0.06, { ratios: [1, 2.76] }), noise('tail', [hp(2500)], 0.15, 0.012, 0.035)];
  l.push(osc('tail', 'sawtooth', f * 0.5, f * (heavy ? 1.1 : 1.6), 0.03, 0.14, 0.03, { filters: [lp(1800)] }));
  return { layers: l };
}

/** Vrax: clicks, chitters and wet trills. */
function vraxAck(f: number, mode: 'select' | 'command'): Recipe {
  if (mode === 'select') {
    return { layers: [vClick(0.07, f * 0.5), noise('body', formants(f * 1.2, f * 2.8, f * 0.9, f * 2, 6), 0.01, 0.07, 0.07), osc('tail', 'triangle', f, f * 0.8, 0.015, 0.06, 0.025, { trill: 30 })] };
  }
  return { layers: [vClick(0.06, f * 0.6), osc('body', 'triangle', f, f * 1.4, 0.02, 0.16, 0.05, { wobble: { rate: 30, depth: f * 0.12 } }), noise('tail', formants(f * 1.5, f * 3, f * 2, f * 3.5, 5), 0.03, 0.12, 0.05)] };
}

/**
 * Shardborn (SHB-32, SHB-42): a crystal voice, one soft glass tone (a ring of whole-number partials) with its twin a hair
 * sharp, so the two shimmer as one. No struck interval and no ping over it. Select rings briefly on the kind's pitch;
 * command swells in a little slower and leans up a semitone as it rings, longer.
 */
function crystalAck(f: number, mode: 'select' | 'command'): Recipe {
  if (mode === 'select') {
    return { layers: [osc('body', 'sine', f, undefined, 0, 0.2, 0.07, { ratios: GLASS, attack: 0.02 }), osc('tail', 'sine', f * 1.004, undefined, 0.005, 0.2, 0.04, { ratios: GLASS, attack: 0.025 })] };
  }
  return {
    layers: [
      osc('body', 'sine', f, f * 1.06, 0, 0.28, 0.065, { ratios: GLASS, attack: 0.03 }),
      osc('tail', 'sine', f * 1.004, f * 1.064, 0.01, 0.28, 0.04, { ratios: GLASS, attack: 0.035 }),
    ],
  };
}

/** The acknowledgement sound for a unit kind: undefined for kinds with none. */
export function ackRecipe(kind: string, mode: 'select' | 'command'): Recipe | undefined {
  const f = ACK_PITCH[kind];
  if (f === undefined) return undefined;
  const voice = factionOfKind(kind);
  return voice === 'alien' ? vraxAck(f, mode) : voice === 'crystal' ? crystalAck(f, mode) : aegisAck(f, mode);
}

/** The kind with the most units in a selection (ties go to the kind met first); null for an empty selection. */
export function mostNumerousKind(kinds: readonly string[]): string | null {
  const n = new Map<string, number>();
  for (const k of kinds) n.set(k, (n.get(k) ?? 0) + 1);
  let best: string | null = null;
  let bn = 0;
  for (const [k, c] of n)
    if (c > bn) {
      best = k;
      bn = c;
    }
  return best;
}

/** At most one acknowledgement sound every `gapMs` (AUD-7). */
export class AckGate {
  private last = -Infinity;
  constructor(private gapMs = 150) {}
  allow(nowMs: number): boolean {
    if (nowMs - this.last < this.gapMs) return false;
    this.last = nowMs;
    return true;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Variation (AUD-5)
// ---------------------------------------------------------------------------------------------------------------
export interface Vary {
  /** Pitch multiplier, within 8% of 1. */
  pitch: number;
  /** Start delay, s. */
  delay: number;
  /** Level multiplier. */
  gain: number;
}

/** Seeded render-side variation: each play of a sound differs from the last in pitch, timing and level. */
export class Variation {
  private rng: Rng;
  private last = new Map<string, number>();
  constructor(seed: number) {
    this.rng = new Rng(seed);
  }
  /** A number in [0, 1). */
  float(): number {
    return this.rng.int(1_000_000) / 1_000_000;
  }
  next(key: string): Vary {
    let pitch = 1 + (this.float() * 2 - 1) * 0.07;
    const prev = this.last.get(key);
    // Never the same pitch twice in a row: a near repeat is pushed back toward 1.
    if (prev !== undefined && Math.abs(pitch - prev) < 0.012) pitch += pitch > 1 ? -0.03 : 0.03;
    this.last.set(key, pitch);
    return { pitch, delay: this.float() * 0.012, gain: 0.9 + this.float() * 0.2 };
  }
}

/** How an explosion of relative size `size` (1 = a normal shell) changes its sound: longer, lower and louder when big. */
export function sizeMods(size: number): { time: number; pitch: number; gain: number } {
  const s = Math.max(0.5, Math.min(3, size));
  return { time: s ** 0.6, pitch: s ** -0.4, gain: Math.min(1.4, 0.75 + 0.25 * s) };
}

/** Relative size of an explosion of blast radius `r` tiles. */
export const explosionSize = (r: number): number => Math.max(0.6, Math.min(2.5, r / 1.5));

// ---------------------------------------------------------------------------------------------------------------
// The voice budget (AUD-12)
// ---------------------------------------------------------------------------------------------------------------
export const MAX_VOICES = 24;

export interface VoiceInfo {
  /** When it ends, in context time. */
  end: number;
  /** How loud it is at the listener: its level times its distance falloff. */
  loud: number;
}
export type Allocation = { kind: 'play' } | { kind: 'drop' } | { kind: 'steal'; index: number };

/**
 * Whether a new sound of loudness `loud` may start: yes while fewer than `cap` are playing; when full it is dropped if
 * it is no louder than every playing one, otherwise it takes the place of the quietest.
 */
export function allocateVoice(active: readonly VoiceInfo[], loud: number, now: number, cap = MAX_VOICES): Allocation {
  let live = 0;
  let quiet = -1;
  active.forEach((v, i) => {
    if (v.end <= now) return;
    live++;
    if (quiet < 0 || v.loud < (active[quiet] as VoiceInfo).loud) quiet = i;
  });
  if (live < cap) return { kind: 'play' };
  if (quiet < 0 || loud <= (active[quiet] as VoiceInfo).loud) return { kind: 'drop' };
  return { kind: 'steal', index: quiet };
}

// ---------------------------------------------------------------------------------------------------------------
// Position on screen (AUD-9)
// ---------------------------------------------------------------------------------------------------------------
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Stereo pan (-1 at the left edge, +1 at the right) and distance falloff (1 in the middle) of a screen point. */
export function panGain(sx: number, sy: number, vw: number, vh: number): { pan: number; gain: number } {
  const nx = vw > 0 ? (sx - vw / 2) / (vw / 2) : 0;
  const ny = vh > 0 ? (sy - vh / 2) / (vh / 2) : 0;
  const d = Math.hypot(nx, ny) / Math.SQRT2;
  return { pan: clamp(nx, -1, 1), gain: clamp(1 - 0.6 * d, 0.2, 1) };
}

// ---------------------------------------------------------------------------------------------------------------
// Movement loops (AUD-8)
// ---------------------------------------------------------------------------------------------------------------
/**
 * The Shardborn's own classes (SHB-32): a glassy hover hum, glassy footfalls, a rolling grind and a soft crystal patter;
 * and the Choir's airy hover hum (SHB-50).
 */
export type CrystalMoveClass = 'glassHum' | 'glassStep' | 'glassRoll' | 'glassPatter' | 'glassHover';
/** `lightTrack`: the Hornet's lighter, higher tracks (HRN-4); `whir`: the Motor Pool's repair drones in flight (DRN-3). */
export type MoveClass = 'vehicle' | 'lightTrack' | 'walker' | 'infantry' | 'swarm' | 'skim' | 'whir' | CrystalMoveClass;
export const MOVE_CLASSES: readonly MoveClass[] = ['vehicle', 'lightTrack', 'walker', 'infantry', 'swarm', 'skim', 'whir', 'glassHum', 'glassStep', 'glassRoll', 'glassPatter', 'glassHover'];
/** The kind name the soundscape gives a repair drone in flight (DRN-3): drones are not units, but whir like a moving one. */
export const DRONE_SOUND_KIND = 'hum_drone';
/** Every class at level 0: what a mix starts from. */
export const silentMovement = (): Record<MoveClass, number> => Object.fromEntries(MOVE_CLASSES.map((c) => [c, 0])) as Record<MoveClass, number>;

const MOVE_CLASS: Readonly<Record<string, MoveClass>> = {
  hum_hauler: 'vehicle', hum_buggy: 'vehicle', hum_tank: 'vehicle', hum_artillery: 'vehicle', hum_paladin: 'walker', hum_sentinel: 'walker', hum_rifleman: 'infantry', hum_rocketeer: 'infantry', hum_hornet: 'lightTrack', [DRONE_SOUND_KIND]: 'whir',
  ali_gorger: 'walker', ali_brute: 'walker', ali_lobber: 'walker', ali_strider: 'walker', ali_thresher: 'walker', ali_skitter: 'swarm', ali_spitter: 'swarm', ali_stalker: 'swarm', ali_skimmer: 'skim',
  // Shardborn (SHB-32): floaters and flyers hum, legged crystals step on glass, the Geode rolls and grinds, squads patter;
  // the Choir's saucer hovers with an airy hum of its own (SHB-50).
  shb_tumbler: 'glassHum', shb_flicker: 'glassHum', shb_choir: 'glassHover', shb_monolith: 'glassStep', shb_lens: 'glassStep', shb_heartstone: 'glassStep', shb_geode: 'glassRoll', shb_shardling: 'glassPatter', shb_lancer: 'glassPatter',
  // Heavy infantry (HVY-5): Aegis power armour marches, Vrax chitin scuttles, the Facetguard hums as it floats (owner, round 7).
  hum_bastion: 'infantry', ali_carapace: 'swarm', shb_facetguard: 'glassHum',
};
/** The movement sound class of a unit kind, or null for kinds that make none. */
export const moveClass = (kind: string): MoveClass | null => MOVE_CLASS[kind] ?? null;

/**
 * How one class's loop sounds (AUD-8): a short generated sample that repeats, never noise. Movement is low and soft: a rumble for
 * vehicles, discrete footfall thumps for walkers and heroes, soft low-mid steps for infantry, sparse low patters for swarms,
 * a low, slowly throbbing hum for hovering skimmers (SKM-5), and the Shardborn's glassy versions of these (SHB-32).
 * `filter` is a final low-pass that keeps every class well below the hiss band; `period` is the sample's length in seconds.
 */
export const MOVE_LOOPS: Readonly<Record<MoveClass, { filter: FilterSpec; period: number; level: number }>> = {
  vehicle: { filter: { type: 'lowpass', f: 300, q: 0.7 }, period: 1, level: 0.05 },
  lightTrack: { filter: { type: 'lowpass', f: 520, q: 0.7 }, period: 1, level: 0.04 },
  whir: { filter: { type: 'lowpass', f: 700, q: 0.7 }, period: 1, level: 0.02 },
  walker: { filter: { type: 'lowpass', f: 220, q: 0.7 }, period: 1.2, level: 0.1 },
  infantry: { filter: { type: 'lowpass', f: 700, q: 0.7 }, period: 1.6, level: 0.025 },
  swarm: { filter: { type: 'lowpass', f: 800, q: 0.7 }, period: 1.4, level: 0.04 },
  skim: { filter: { type: 'lowpass', f: 400, q: 0.7 }, period: 1, level: 0.05 },
  glassHum: { filter: { type: 'lowpass', f: 600, q: 0.7 }, period: 1, level: 0.025 },
  glassStep: { filter: { type: 'lowpass', f: 700, q: 0.7 }, period: 1.2, level: 0.05 },
  glassRoll: { filter: { type: 'lowpass', f: 450, q: 0.7 }, period: 1, level: 0.03 },
  glassPatter: { filter: { type: 'lowpass', f: 800, q: 0.7 }, period: 1.6, level: 0.033 },
  glassHover: { filter: { type: 'lowpass', f: 750, q: 0.7 }, period: 1, level: 0.022 },
};

/** A decaying sine thump added into `d` at time `at` s: its pitch falls from `f0` to `f1`, it dies over `dur` s. */
function thump(d: Float32Array, rate: number, at: number, f0: number, f1: number, dur: number, gain: number): void {
  const n = Math.min(d.length, Math.floor(dur * rate * 1.5));
  const start = Math.floor(at * rate);
  let ph = 0;
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const f = f1 + (f0 - f1) * Math.exp(-t / (dur * 0.25));
    ph += (2 * Math.PI * f) / rate;
    const atk = Math.min(1, t / 0.004);
    const idx = (start + i) % d.length;
    d[idx] = (d[idx] as number) + Math.sin(ph) * Math.exp(-t / (dur * 0.35)) * atk * gain;
  }
}

/**
 * The samples of one class's movement loop (AUD-8), mono, `MOVE_LOOPS[cls].period` seconds long, seamless. No noise, all
 * thumps, rumble and patters well below 1 kHz. Pure and deterministic, so a test can look at it without any audio device.
 */
export function moveLoopSamples(cls: MoveClass, rate: number): Float32Array {
  const period = MOVE_LOOPS[cls].period;
  const d = new Float32Array(Math.round(period * rate));
  switch (cls) {
    case 'vehicle': {
      // An engine and track rumble: low harmonics of 40 Hz (whole cycles per loop), chugging at 6 Hz.
      for (let i = 0; i < d.length; i++) {
        const t = i / rate;
        const chug = 0.65 + 0.35 * Math.sin(2 * Math.PI * 6 * t);
        const v = Math.sin(2 * Math.PI * 40 * t) + 0.6 * Math.sin(2 * Math.PI * 80 * t + 0.7) + 0.35 * Math.sin(2 * Math.PI * 120 * t + 1.9) + 0.2 * Math.sin(2 * Math.PI * 160 * t + 0.3);
        d[i] = v * chug * 0.5;
      }
      break;
    }
    case 'lightTrack':
      // The Hornet's light tracks (HRN-4): a higher, lighter engine on 60 Hz harmonics, chugging faster (9 Hz) than the
      // Bulwark's, with a quick patter of track links over it.
      for (let i = 0; i < d.length; i++) {
        const t = i / rate;
        const chug = 0.7 + 0.3 * Math.sin(2 * Math.PI * 9 * t);
        const v = Math.sin(2 * Math.PI * 60 * t) + 0.7 * Math.sin(2 * Math.PI * 120 * t + 0.5) + 0.45 * Math.sin(2 * Math.PI * 180 * t + 1.3) + 0.3 * Math.sin(2 * Math.PI * 240 * t + 2.2);
        d[i] = v * chug * 0.4;
      }
      for (let k = 0; k < 12; k++) thump(d, rate, k / 12, 320, 200, 0.03, 0.12);
      break;
    case 'whir':
      // Repair drones in flight (DRN-3): a soft rotor whir, 110 Hz and its octave and twelfth, fluttering at 18 Hz.
      for (let i = 0; i < d.length; i++) {
        const t = i / rate;
        const flutter = 0.75 + 0.25 * Math.sin(2 * Math.PI * 18 * t);
        d[i] = (Math.sin(2 * Math.PI * 110 * t) + 0.45 * Math.sin(2 * Math.PI * 220 * t + 0.8) + 0.2 * Math.sin(2 * Math.PI * 330 * t + 1.7)) * flutter * 0.5;
      }
      break;
    case 'walker':
      // Heavy footfalls: two low thumps a loop, the second a little lighter and lower.
      thump(d, rate, 0, 78, 42, 0.22, 1);
      thump(d, rate, 0.6, 70, 38, 0.22, 0.8);
      break;
    case 'infantry':
      // Soft low-mid steps, short and sparse: alternating feet.
      for (let k = 0; k < 4; k++) thump(d, rate, k * 0.4, k % 2 ? 230 : 280, 130, 0.07, k % 2 ? 0.55 : 0.7);
      break;
    case 'swarm':
      // Soft low patters: little clusters of clicks with gaps between.
      for (const at of [0, 0.07, 0.15, 0.7, 0.78, 0.84, 0.92]) thump(d, rate, at, 330, 190, 0.035, 0.5);
      break;
    case 'skim':
      // A hovering hull's hum (SKM-5): a 55 Hz drone with its octave and twelfth (whole cycles per loop), throbbing at 3 Hz.
      for (let i = 0; i < d.length; i++) {
        const t = i / rate;
        const throb = 0.75 + 0.25 * Math.sin(2 * Math.PI * 3 * t);
        d[i] = (Math.sin(2 * Math.PI * 55 * t) + 0.5 * Math.sin(2 * Math.PI * 110 * t + 0.4) + 0.3 * Math.sin(2 * Math.PI * 165 * t + 1.1)) * throb * 0.45;
      }
      break;
    default:
      crystalLoop(cls, d, rate);
  }
  return d;
}

/** A decaying sine ring added into `d` at `at` s: glass singing after a step, soft attack, whole cycles not needed (it dies). */
function ring(d: Float32Array, rate: number, at: number, f: number, dur: number, gain: number): void {
  const n = Math.min(d.length, Math.floor(dur * rate * 1.5));
  const start = Math.floor(at * rate);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const atk = Math.min(1, t / 0.01);
    const idx = (start + i) % d.length;
    d[idx] = (d[idx] as number) + (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(2 * Math.PI * 2 * f * t)) * Math.exp(-t / (dur * 0.35)) * atk * gain;
  }
}

/** The Shardborn's movement loops (SHB-32): low and soft like the rest (AUD-8), with glass in them. */
function crystalLoop(cls: CrystalMoveClass, d: Float32Array, rate: number): void {
  switch (cls) {
    case 'glassHum':
      // A hovering crystal's hum: a 60 Hz drone with its octave, and a soft glassy fifth above that beats slowly against a
      // second a hair sharp (whole cycles per loop), swelling at 2 Hz.
      for (let i = 0; i < d.length; i++) {
        const t = i / rate;
        const swell = 0.8 + 0.2 * Math.sin(2 * Math.PI * 2 * t);
        d[i] = (Math.sin(2 * Math.PI * 60 * t) + 0.45 * Math.sin(2 * Math.PI * 120 * t + 0.6) + 0.18 * Math.sin(2 * Math.PI * 360 * t) + 0.18 * Math.sin(2 * Math.PI * 362 * t + 1.3)) * swell * 0.42;
      }
      break;
    case 'glassStep':
      // Glassy footfalls: two low thumps a loop, each with a short glass ring over it.
      thump(d, rate, 0, 82, 44, 0.22, 0.85);
      ring(d, rate, 0.005, 330, 0.25, 0.12);
      thump(d, rate, 0.6, 74, 40, 0.22, 0.7);
      ring(d, rate, 0.605, 294, 0.25, 0.1);
      break;
    case 'glassRoll':
      // A crystal ball rolling and grinding: a low rumble (whole cycles per loop) under uneven little crunches.
      for (let i = 0; i < d.length; i++) {
        const t = i / rate;
        const roll = 0.7 + 0.3 * Math.sin(2 * Math.PI * 3 * t);
        d[i] = (Math.sin(2 * Math.PI * 45 * t) + 0.5 * Math.sin(2 * Math.PI * 90 * t + 0.9) + 0.25 * Math.sin(2 * Math.PI * 135 * t + 2.1)) * roll * 0.4;
      }
      for (const [at, f] of [[0.05, 260], [0.21, 220], [0.33, 300], [0.52, 240], [0.71, 280], [0.86, 210]] as const) thump(d, rate, at, f, 140, 0.05, 0.25);
      break;
    case 'glassHover':
      // The Choir's saucer hovering (SHB-50): airier and higher than the glassy hum, a soft 90 Hz drone with its octave, and
      // two glass fifths a hair apart (270 and 273 Hz, whole cycles per loop) shimmering over it, swelling slowly once a loop.
      for (let i = 0; i < d.length; i++) {
        const t = i / rate;
        const swell = 0.75 + 0.25 * Math.sin(2 * Math.PI * t);
        d[i] = (0.7 * Math.sin(2 * Math.PI * 90 * t) + 0.35 * Math.sin(2 * Math.PI * 180 * t + 0.4) + 0.3 * Math.sin(2 * Math.PI * 270 * t) + 0.3 * Math.sin(2 * Math.PI * 273 * t + 1.1) + 0.12 * Math.sin(2 * Math.PI * 540 * t + 0.7)) * swell * 0.45;
      }
      break;
    case 'glassPatter':
      // Soft crystal patter: light little steps, each with a faint ring.
      for (let k = 0; k < 4; k++) {
        thump(d, rate, k * 0.4, k % 2 ? 250 : 300, 150, 0.06, k % 2 ? 0.5 : 0.6);
        ring(d, rate, k * 0.4 + 0.003, k % 2 ? 520 : 580, 0.12, 0.06);
      }
      break;
  }
}

export interface MovingUnit {
  kind: string;
  /** Screen position, px. */
  sx: number;
  sy: number;
}

/**
 * The gain (0..1) of each class's loop from the units moving on screen: each counts by how near the middle it is, and
 * the level rises with the total toward 1. Zero when none move.
 */
export function movementMix(moving: readonly MovingUnit[], vw: number, vh: number): Record<MoveClass, number> {
  const w = silentMovement();
  for (const u of moving) {
    const c = moveClass(u.kind);
    if (!c || u.sx < 0 || u.sy < 0 || u.sx > vw || u.sy > vh) continue;
    w[c] += panGain(u.sx, u.sy, vw, vh).gain;
  }
  const out = { ...w };
  for (const c of MOVE_CLASSES) out[c] = w[c] <= 0 ? 0 : 1 - Math.exp(-w[c] / 4);
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// Ambience (AUD-10)
// ---------------------------------------------------------------------------------------------------------------
export interface AmbienceMix {
  water: number;
  rumble: number;
}

/** Water sample points on screen at which lapping reaches full level. */
export const WATER_FULL = 24;

/** Ambience levels (0..1): lapping water by how much is on screen, a distant rumble by the off-screen fight level. No wind (AUD-10). */
export function ambienceMix(waterOnScreen: number, fight: number): AmbienceMix {
  return { water: clamp(waterOnScreen / WATER_FULL, 0, 1), rumble: clamp(fight, 0, 1) };
}

/** The off-screen fight level after `dtSec` with `n` of the player's units shooting or dying off-screen: it dies away in a few seconds. */
export const stepFight = (level: number, dtSec: number, n: number): number => Math.min(1, level * Math.exp(-Math.max(0, dtSec) / 2.5) + 0.25 * Math.min(n, 4));

// ---------------------------------------------------------------------------------------------------------------
// Which faction a sound belongs to (AUD-6)
// ---------------------------------------------------------------------------------------------------------------
/** The palette each kind prefix sounds in (SHB-6, SHB-32): Aegis metal, Vrax wet, Shardborn crystal. */
const SOUND_FACTION: Readonly<Record<string, Faction>> = { hum_: 'human', ali_: 'alien', shb_: 'crystal' };
export function factionOfKind(kind: string): Faction {
  return SOUND_FACTION[kind.slice(0, 4)] ?? 'human';
}

/** Remembers where recent shells were aimed, so an explosion (which carries no faction) sounds like the side that fired it. */
export class ShotTagger {
  private shots: { x: number; y: number; faction: Faction }[] = [];
  note(tx: number, ty: number, faction: Faction): void {
    this.shots.push({ x: tx, y: ty, faction });
    if (this.shots.length > 24) this.shots.shift();
  }
  /** The faction of the shell aimed nearest this point, or `fallback` when none was near. */
  near(x: number, y: number, fallback: Faction = 'human'): Faction {
    let best = fallback;
    let bd = 9;
    for (const s of this.shots) {
      const d = (s.x - x) ** 2 + (s.y - y) ** 2;
      if (d <= bd) {
        bd = d;
        best = s.faction;
      }
    }
    return best;
  }
}
