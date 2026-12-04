/**
 * The Shardborn crystal palette (spec 035, Identity; SHB-2..4), shared by the unit and building models so the faction
 * reads as one material: pale faceted crystal glowing from inside, teal and violet light in the facets, a white core,
 * and the team colour (`'team'` paint) in the brightest facets.
 */

/** Pale crystal: the main body of most pieces. */
export const PALE = 0xbfe3ee;
/** Mid facets: the shaded sides of a crystal. */
export const MID = 0x7fb4c8;
/** Deep base: roots, undersides, the darkest facets. */
export const DEEP = 0x35566e;
/** The glowing core: hearts, lens centres, seed lights (use with `glow: true`). */
export const CORE = 0xd6fbff;
/** Teal light in the facets. */
export const TEAL = 0x5ff2e0;
/** Violet light in the facets. */
export const VIOLET = 0xb98cff;
