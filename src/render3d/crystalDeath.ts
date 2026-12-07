import { UNIT_DEFS } from '../data/defs';
import type { DebrisKind } from './debris3d';

/**
 * How a Shardborn unit dies in the 3D view (SHB-19, SHB-39). Most burst into crystal at once. A colossus, the Monolith
 * (a walker) or the Heartstone (the hero), dies in a moment of its own: the body cracks with light for a few tenths of a
 * second, then shatters in a great burst, throwing large shards that tumble and lie on the ground a while; the Heartstone,
 * a hero falling, adds a slow pulse of light and a crystal stump that lingers where it stood. Pure data, render only.
 */
export interface CrystalDeathPlan {
  /** A Monolith or Heartstone: the long, dramatic death. */
  colossus: boolean;
  /** The Heartstone: the biggest of all. */
  hero: boolean;
  /** How long the body cracks with light before it shatters, ms (0: at once). */
  crackMs: number;
  /** Large crystal shards thrown at the shatter, on High (Low throws fewer), and their length range, tiles. */
  shards: number;
  shardSize: readonly [number, number];
  /** How long a thrown shard lasts, ms: it flies, lies on the ground, then shrinks away. */
  shardLife: readonly [number, number];
  /** Shockwave rings on the ground. */
  rings: number;
  /** The pooled debris it throws (R3D-27). */
  debris: DebrisKind;
  /** Camera shake when the death is on screen (tiles). */
  shake: number;
  /** A crystal stump that stays where it fell, ms (0: none). */
  stumpMs: number;
  /** A slow ring of light rolling outward after the shatter, ms (0: none). */
  pulseMs: number;
  /**
   * How big the shatter is drawn, as a share of the Heartstone's: its flash, blast, light, shockwave rings, wall of light,
   * glitter and glowing ground all scale by it (SHB-39; owner, 2026-12-06: the Monolith's could be smaller).
   */
  burst: number;
  /** How long the white flash at the shatter lasts, ms. */
  flashMs: number;
}

/** How long a colossus's body cracks with light before it shatters, ms; the crystal `colossus` sound bursts on it (SHB-39). */
export const COLOSSUS_CRACK_MS = 500;

/** An ordinary Shardborn death: an instant burst (SHB-19). */
const ORDINARY: CrystalDeathPlan = { colossus: false, hero: false, crackMs: 0, shards: 0, shardSize: [0, 0], shardLife: [0, 0], rings: 1, debris: 'crystal', shake: 0.04, stumpMs: 0, pulseMs: 0, burst: 0, flashMs: 0 };
/**
 * The Monolith's, scaled down to about 60% of the Heartstone's by the owner's word (2026-12-06, round 5): fewer and
 * smaller shards, two rings, a smaller and shorter flash and a lighter shake. Still well above an ordinary death.
 */
const MONOLITH: CrystalDeathPlan = { colossus: true, hero: false, crackMs: COLOSSUS_CRACK_MS, shards: 14, shardSize: [0.22, 0.55], shardLife: [2600, 3600], rings: 2, debris: 'crystalColossus', shake: 0.07, stumpMs: 0, pulseMs: 0, burst: 0.62, flashMs: 190 };
const HEARTSTONE: CrystalDeathPlan = { colossus: true, hero: true, crackMs: COLOSSUS_CRACK_MS, shards: 34, shardSize: [0.4, 1.1], shardLife: [3200, 4400], rings: 4, debris: 'crystalColossus', shake: 0.18, stumpMs: 7000, pulseMs: 2600, burst: 1, flashMs: 300 };

/** Whether a kind dies as a crystal colossus (SHB-39): a Shardborn walker or hero. */
export function isCrystalColossus(kind: string | undefined): boolean {
  const d = kind ? UNIT_DEFS[kind] : undefined;
  return !!d && d.faction === 'crystal' && !!(d.walker || d.hero);
}

/** The death of a Shardborn unit kind (SHB-19, SHB-39). */
export function crystalDeathPlan(kind: string | undefined): CrystalDeathPlan {
  if (!isCrystalColossus(kind)) return ORDINARY;
  return UNIT_DEFS[kind!]!.hero ? HEARTSTONE : MONOLITH;
}
