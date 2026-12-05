import type { Faction } from '../data/defs';
import { MAX_RANK } from '../sim';

/**
 * The veterancy badge over a unit (VET-3): none, one or two marks below the top rank, and a top-rank emblem. Aegis
 * units wear gold chevrons and a gold star; Vrax units acid-green thorns and a slit-pupilled eye; Shardborn units teal
 * faceted crystal diamonds and a teal cut crystal.
 */
export type RankBadge = { kind: 'chevrons' | 'thorns' | 'diamonds'; count: number; color: number } | { kind: 'star' | 'eye' | 'gem'; color: number } | null;

/** Badge colours per faction, and the dark outline (and the eye's pupil), both views. */
export const BADGE_GOLD = 0xffd34a;
export const BADGE_ACID = 0xb6ff5c;
export const BADGE_TEAL = 0x5ff2e0;
export const BADGE_EDGE = 0x04130d;
/** The light facets on the Shardborn's crystal marks, so each reads cut, not flat (VET-3). */
export const BADGE_FACET = 0xd4fff8;

/** How far the badge floats up and down, tiles (3D) and pixels (classic), and how long one bob takes, ms (VET-3). */
export const BADGE_BOB_TILES = 0.05;
export const BADGE_BOB_PX = 2;
export const BADGE_BOB_MS = 1800;

/**
 * Which badge a unit of `faction` and `rank` shows (VET-3): none at rank 0; below the top rank a chevron (Aegis), a
 * thorn (Vrax) or a crystal diamond (Shardborn) per rank; at the top rank a star (Aegis), an eye (Vrax) or a cut
 * crystal (Shardborn).
 */
export function rankBadge(rank: number, faction: Faction): RankBadge {
  if (rank <= 0) return null;
  const top = rank >= MAX_RANK;
  if (faction === 'alien') return top ? { kind: 'eye', color: BADGE_ACID } : { kind: 'thorns', count: rank, color: BADGE_ACID };
  if (faction === 'crystal') return top ? { kind: 'gem', color: BADGE_TEAL } : { kind: 'diamonds', count: rank, color: BADGE_TEAL };
  return top ? { kind: 'star', color: BADGE_GOLD } : { kind: 'chevrons', count: rank, color: BADGE_GOLD };
}

/**
 * The badge's float, -1..1 (VET-3): a slow sine bob, offset per unit so a ranked group does not bob in step; 0 when
 * motion is reduced.
 */
export function badgeBob(timeMs: number, id: number, motion: boolean): number {
  if (!motion) return 0;
  return Math.sin(((timeMs + id * 397) / BADGE_BOB_MS) * Math.PI * 2);
}

/** One chevron pointing up, one unit wide, its tip at y = +0.5 and its arms down to y = -0.1, as a closed outline. */
export const CHEVRON: readonly (readonly [number, number])[] = [
  [-0.5, -0.1],
  [0, 0.32],
  [0.5, -0.1],
  [0.5, 0.14],
  [0, 0.56],
  [-0.5, 0.14],
];

/** A five-pointed star one unit across (outer radius 0.5), point up, as a closed outline. */
export const STAR: readonly (readonly [number, number])[] = Array.from({ length: 10 }, (_, i) => {
  const r = i % 2 === 0 ? 0.5 : 0.21;
  const a = Math.PI / 2 + (i * Math.PI) / 5;
  return [Math.cos(a) * r, Math.sin(a) * r] as const;
});

/** Vertical gap between stacked chevrons, in chevron widths. */
export const CHEVRON_STEP = 0.36;

/** One curved thorn, point up and leaning right, about 0.45 of a unit wide and 0.75 tall, centred, as a closed outline. */
export const THORN: readonly (readonly [number, number])[] = [
  [-0.22, -0.32],
  [0.22, -0.32],
  [0.1, -0.02],
  [0.18, 0.43],
  [-0.05, 0.06],
];

/** Gap between side-by-side thorns, in units. */
export const THORN_STEP = 0.44;

/** An almond eye one unit wide and half a unit tall, centred, as a closed outline; with its slit pupil (drawn on top). */
export const EYE: readonly (readonly [number, number])[] = Array.from({ length: 16 }, (_, i) => {
  const a = (i / 16) * Math.PI * 2;
  // A lens: the corners pinch to points, the middle bulges.
  return [0.5 * Math.cos(a), 0.25 * Math.sin(a) * Math.abs(Math.sin(a)) ** 0.2] as const;
});
export const PUPIL: readonly (readonly [number, number])[] = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2;
  return [0.07 * Math.cos(a) * Math.abs(Math.cos(a)) ** 0.3, 0.22 * Math.sin(a)] as const;
});

/**
 * A Shardborn rank mark (VET-3): a faceted crystal diamond, point up and point down, its upper point shorter, half a unit
 * wide and 0.8 tall, centred; its left half is a lighter facet (DIAMOND_FACET), so it reads as cut crystal.
 */
export const DIAMOND: readonly (readonly [number, number])[] = [
  [0, 0.4],
  [0.25, 0.1],
  [0, -0.4],
  [-0.25, 0.1],
];
export const DIAMOND_FACET: readonly (readonly [number, number])[] = [
  [0, 0.4],
  [-0.25, 0.1],
  [0, -0.4],
];
/** Gap between side-by-side diamonds, in units. */
export const DIAMOND_STEP = 0.34;

/**
 * The Shardborn's top-rank emblem (VET-3): a cut crystal seen from the side, one unit wide, a flat table on a sloping
 * crown over a pointed pavilion; its crown and a middle facet of the pavilion are lighter (GEM_CROWN, GEM_FACET).
 */
export const GEM: readonly (readonly [number, number])[] = [
  [-0.24, 0.34],
  [0.24, 0.34],
  [0.5, 0.08],
  [0, -0.46],
  [-0.5, 0.08],
];
export const GEM_CROWN: readonly (readonly [number, number])[] = [
  [-0.24, 0.34],
  [0.24, 0.34],
  [0.12, 0.08],
  [-0.12, 0.08],
];
export const GEM_FACET: readonly (readonly [number, number])[] = [
  [-0.12, 0.08],
  [0.12, 0.08],
  [0, -0.46],
];

/** The outline shapes a badge is built from. */
export type BadgeShape = 'chevron' | 'star' | 'thorn' | 'eye' | 'pupil' | 'diamond' | 'diamondFacet' | 'gem' | 'gemCrown' | 'gemFacet';
export const BADGE_SHAPES: Record<BadgeShape, readonly (readonly [number, number])[]> = {
  chevron: CHEVRON,
  star: STAR,
  thorn: THORN,
  eye: EYE,
  pupil: PUPIL,
  diamond: DIAMOND,
  diamondFacet: DIAMOND_FACET,
  gem: GEM,
  gemCrown: GEM_CROWN,
  gemFacet: GEM_FACET,
};

/** One piece of a badge: a shape at an offset (in badge widths, y up) and its colour; `edge` pieces get a dark outline. */
export interface BadgePiece {
  shape: BadgeShape;
  x: number;
  y: number;
  color: number;
  edge: boolean;
}

/**
 * The pieces a badge is drawn from, both views (VET-3): chevrons stacked upward, thorns or crystal diamonds side by side
 * (each diamond with its light facet on top), a star, an eye with its dark slit pupil on top, or a cut crystal with its
 * light crown and facet on top. Pieces without an edge are drawn over the edged ones. Empty for no badge.
 */
export function badgePieces(b: RankBadge): BadgePiece[] {
  if (!b) return [];
  switch (b.kind) {
    case 'chevrons':
      return Array.from({ length: b.count }, (_, i) => ({ shape: 'chevron' as const, x: 0, y: i * CHEVRON_STEP, color: b.color, edge: true }));
    case 'thorns':
      return Array.from({ length: b.count }, (_, i) => ({ shape: 'thorn' as const, x: (i - (b.count - 1) / 2) * THORN_STEP, y: 0, color: b.color, edge: true }));
    case 'diamonds':
      return Array.from({ length: b.count }, (_, i) => {
        const x = (i - (b.count - 1) / 2) * DIAMOND_STEP;
        return [
          { shape: 'diamond' as const, x, y: 0, color: b.color, edge: true },
          { shape: 'diamondFacet' as const, x, y: 0, color: BADGE_FACET, edge: false },
        ];
      }).flat();
    case 'gem':
      return [
        { shape: 'gem', x: 0, y: 0, color: b.color, edge: true },
        { shape: 'gemCrown', x: 0, y: 0, color: BADGE_FACET, edge: false },
        { shape: 'gemFacet', x: 0, y: 0, color: BADGE_FACET, edge: false },
      ];
    case 'star':
      return [{ shape: 'star', x: 0, y: 0, color: b.color, edge: true }];
    case 'eye':
      return [
        { shape: 'eye', x: 0, y: 0, color: b.color, edge: true },
        { shape: 'pupil', x: 0, y: 0, color: BADGE_EDGE, edge: false },
      ];
  }
}
