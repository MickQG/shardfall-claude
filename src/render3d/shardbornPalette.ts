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
 * The units' own crystal colours (owner's calls after the mockups): teal shards, a little violet in them, with deep violet
 * bases and joints, pale highlights and pink crystal showing inside. Only the unit models use these, so the buildings
 * keep the colours above.
 */
export const SHARD = 0x52c4c4;
/** Deep violet crystal: the units' bases, joints and shaded shards. */
export const SHARD_DEEP = 0x6a60b8;
/** Light lavender-teal: highlights on the units' crystals. */
export const SHARD_LIGHT = 0xb8e6f2;
/** Deep teal: the rolling geode shells (Tumbler, Geode). */
export const SHELL = 0x2f8486;
/** Dark violet and dark teal crystal: the Monolith's war-machine armour, its edges lit by the crystal's rim glow. */
export const SHARD_DARK = 0x2e2766;
export const SHELL_DARK = 0x175257;
/** Pink crystal, the colour of the Shardborn's beams: inside the Geode's cavities and other glowing hearts. */
export const PINK = 0xff6fd2;
