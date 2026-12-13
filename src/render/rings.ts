import { buildingDef, unitDef } from '../data/defs';
import { FP } from '../sim';

/** A healer's reach ring (the Shardborn Choir's area heal, SHB-15; a Motor Pool's repair drones, DRN-2): green-blue. */
export const MEND_RING = 0x4fffd0;
/** A hero's aura ring (HERO-9): gold. */
export const AURA_RING = 0xffd34a;

/**
 * The rings a selected unit of `kind` shows on the ground around it, both views: a healer's reach (the Choir's area
 * heal, SHB-15) and a hero's aura (HERO-9), each with its radius in tiles from the unit's centre. Empty for other units.
 */
export function selectedRings(kind: string): { range: number; color: number }[] {
  const d = unitDef(kind);
  const out: { range: number; color: number }[] = [];
  if (d.repair) out.push({ range: d.repair.range, color: MEND_RING });
  if (d.aura) out.push({ range: d.aura.range, color: AURA_RING });
  return out;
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
