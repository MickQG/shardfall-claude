/**
 * The Shardborn crystal palette (spec 035, Identity; SHB-2..4), shared by the unit and building models so the faction
 * reads as one material: pale faceted crystal glowing from inside, teal and violet light in the facets, a white core,
 * and the team colour (`'team'` paint) in the brightest facets. The crystal material (`crystalMaterial`, surface3d.ts)
 * adds teal and violet light to the pale facets on its own; TEAL and VIOLET pieces (best with `glow: true`) add more.
 */

/** Pale crystal: the main body of most pieces. */
export const PALE = 0xd6eef6;
/** Mid facets: the shaded sides of a crystal, a cool blue-teal. */
export const MID = 0x9ccbe0;
/** Deep base: roots, undersides, the darkest facets; a dusky violet, never steel. */
export const DEEP = 0x6a6fb4;
/** The glowing core: hearts, lens centres, seed lights (use with `glow: true`). */
export const CORE = 0xf0fdff;
/** Teal light in the facets. */
export const TEAL = 0x5ff2e0;
/** Violet light in the facets. */
export const VIOLET = 0xb98cff;
/** Pale lilac crystal: violet-tinted facets beside the pale ones. */
export const LILAC = 0xcbbcf6;

/**
 * Teal crystal, the units' dominant tint (owner's call after the first mockup): their bodies are teal shards with pale
 * highlights and violet accents. Buildings may use these too; the colours above are unchanged.
 */
export const SHARD = 0x45d1bd;
/** Deep teal: the units' bases, shells and shaded crystals. */
export const SHARD_DEEP = 0x22857c;
/** Light teal: highlights on the units' crystals. */
export const SHARD_LIGHT = 0xa4efe4;
