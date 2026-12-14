import { buildingDef, unitDef } from '../data/defs';
import { FP } from '../sim';

/** A healer's reach ring (a mender that is not an area aura; a Motor Pool's repair drones, DRN-2): green-blue. */
export const MEND_RING = 0x4fffd0;
/** A hero's aura ring (HERO-9): gold. */
export const AURA_RING = 0xffd34a;
/** An area mender's aura ring (the Monolith's, SHB-51): crystal teal, faint and slowly pulsing. */
export const CRYSTAL_AURA_RING = 0x5ff2e0;
/** How long one pulse of a crystal aura ring takes, ms, and its faintest and brightest level, 0..1 (SHB-51). */
export const AURA_PULSE_MS = 2600;
export const AURA_PULSE_LOW = 0.3;
export const AURA_PULSE_HIGH = 0.65;

/** A ring on the ground round a selected unit: its radius in tiles from the unit's centre, its colour, and whether it pulses. */
export interface GroundRing {
  range: number;
  color: number;
  pulse?: true;
}

/**
 * The rings a selected unit of `kind` shows on the ground around it, both views: an area mender's aura (the Monolith's
 * heal and boost, SHB-47, SHB-51: a faint, pulsing crystal ring at its reach), another mender's reach, and a hero's aura
 * (HERO-9). Empty for other units.
 */
export function selectedRings(kind: string): GroundRing[] {
  const d = unitDef(kind);
  const out: GroundRing[] = [];
  if (d.repair?.area) out.push({ range: d.repair.range, color: CRYSTAL_AURA_RING, pulse: true });
  else if (d.repair) out.push({ range: d.repair.range, color: MEND_RING });
  if (d.aura) out.push({ range: d.aura.range, color: AURA_RING });
  return out;
}

/**
 * How bright a ring is drawn at time `ms`, 0..1: a pulsing ring (SHB-51) swells slowly between AURA_PULSE_LOW and
 * AURA_PULSE_HIGH once every AURA_PULSE_MS; any other is steady at 1.
 */
export function ringLevel(ring: Pick<GroundRing, 'pulse'>, ms: number): number {
  if (!ring.pulse) return 1;
  const k = 0.5 - 0.5 * Math.cos((2 * Math.PI * (((ms % AURA_PULSE_MS) + AURA_PULSE_MS) % AURA_PULSE_MS)) / AURA_PULSE_MS);
  return AURA_PULSE_LOW + (AURA_PULSE_HIGH - AURA_PULSE_LOW) * k;
}

/**
 * The rings a selected building of `kind` shows on the ground, both views: a Motor Pool's repair drones' reach (DRN-2),
 * a circle round its centre out to its reach past the footprint's edge (half the footprint's width plus the reach), tiles.
 */
export function buildingRings(kind: string): { range: number; color: number }[] {
  const d = buildingDef(kind);
  return d.drones ? [{ range: d.drones.range + Math.max(d.w, d.h) / 2, color: MEND_RING }] : [];
}

/** A hero's ring is this much wider than its collision radius (HERO-10). */
export const HERO_RING_SCALE = 1.3;
/** How bright a hero's ring is, 0..1 of its team colour: subtle at rest, full when selected (HERO-10). */
export const HERO_RING_DIM = 0.45;

/** The radius, in tiles, of the ring under a hero (HERO-10), or null for a unit that is not a hero. */
export function heroRingRadius(kind: string): number | null {
  const d = unitDef(kind);
  return d.hero ? (d.radius / FP) * HERO_RING_SCALE : null;
}

/** How bright a hero's ring is drawn: full when selected, dim otherwise (HERO-10). */
export const heroRingLevel = (selected: boolean): number => (selected ? 1 : HERO_RING_DIM);
