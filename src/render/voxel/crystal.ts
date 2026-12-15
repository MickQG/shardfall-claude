import { box, createModel, cylinder, sphere, type Material, type VoxelModel } from './model';
import type { UnitModel } from './models';

/**
 * The Shardborn (SHB-20) in the classic view: simplified voxel versions of the 3D models, in the crystal palette
 * (teal glow, violet, pale crystal, dusky violet) with the owner's team colour on bands and plates.
 */
const mat = (color: number, o: Partial<Material> = {}): Material => ({ color, ...o });

// Palette indices: 1 pale, 2 violet, 3 dusk, 4 teal glow, 5 team, 6 deep, 7 pink glow, 8 dark violet, 9 dark teal, 10 mid teal.
const C: readonly Material[] = [
  mat(0xdff6ff, { metal: true }),
  mat(0xb98cff),
  mat(0x6a6fb4),
  mat(0x5ff2e0, { glow: true }),
  mat(0xffffff, { team: true }),
  mat(0x363a74),
  mat(0xff7ad9, { glow: true }),
  mat(0x2a2460),
  mat(0x2f8486),
  mat(0x52c4c4),
];
const [PALE, VIO, DUSK, TEAL, TEAM, DEEP, PINK, DARK, DARK_TEAL, MID_TEAL] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

const unit = (sx: number, sy: number, sz: number): VoxelModel => createModel(sx, sy, sz, C, 0.5);
const bld = (tw: number, th: number, sz: number): VoxelModel => createModel(tw * 16, th * 16, sz, C, 0.5);

/** A cone of crystal: radius r at layer z shrinking to a point after h layers. */
function spike(m: VoxelModel, cx: number, cy: number, z: number, r: number, h: number, mat_: number): void {
  for (let k = 0; k < h; k++) cylinder(m, cx, cy, z + k, Math.max(0.6, r * (1 - k / h)), 1, mat_);
}

/** A diamond: widening to radius r at the middle, then narrowing again. */
function diamond(m: VoxelModel, cx: number, cy: number, z: number, r: number, h: number, mat_: number): void {
  for (let k = 0; k < h; k++) {
    const t = 1 - Math.abs((k + 0.5) / h - 0.5) * 2;
    cylinder(m, cx, cy, z + k, Math.max(0.6, r * t), 1, mat_);
  }
}

/** A line of voxels from one point to another, `t` thick. */
function line(m: VoxelModel, a: readonly [number, number, number], b: readonly [number, number, number], mat_: number, t = 1): void {
  const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]))) * 2 + 1;
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    box(m, Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k), t, t, t, mat_);
  }
}

/** A disc standing upright (axis along x) at layer x, centred on (cy, cz), radius r, `d` voxels thick. */
function lensDisc(m: VoxelModel, x: number, cy: number, cz: number, r: number, d: number, mat_: number): void {
  for (let k = Math.floor(cz - r); k <= Math.ceil(cz + r); k++) {
    for (let j = Math.floor(cy - r); j <= Math.ceil(cy + r); j++) {
      if ((j + 0.5 - cy) ** 2 + (k + 0.5 - cz) ** 2 <= r * r) box(m, x, j, k, d, 1, 1, mat_);
    }
  }
}

// ---------------------------------------------------------------- Units

/** Shardling and Splinter: a floating prism with orbiting shards; the Splinter is taller with a long forward lance. */
function shardling(): UnitModel {
  const m = unit(10, 10, 16);
  diamond(m, 5, 5, 5, 3.6, 9, VIO);
  diamond(m, 5, 5, 6, 2, 7, PALE);
  cylinder(m, 5, 5, 9, 3.9, 1, TEAM); // team band
  box(m, 7, 4, 10, 2, 2, 1, TEAL); // glowing core facet
  box(m, 1, 1, 8, 1, 1, 3, DUSK); // orbiting shards
  box(m, 8, 8, 11, 1, 1, 3, DUSK);
  box(m, 1, 8, 6, 1, 1, 2, TEAL);
  spike(m, 5, 5, 2, 1.5, 3, DUSK); // tip beneath
  return { hull: m };
}

function splinter(): UnitModel {
  const m = unit(18, 10, 18);
  // Dark violet and teal, the Monolith's tones (SHB-2), unlike the light Shardling.
  diamond(m, 6, 5, 5, 3, 12, DEEP);
  diamond(m, 6, 5, 7, 2, 8, DUSK);
  cylinder(m, 6, 5, 10, 3.2, 1, TEAM);
  box(m, 9, 4, 11, 8, 2, 1, PALE); // long lance
  box(m, 9, 4, 12, 6, 2, 1, TEAL);
  box(m, 17, 5, 11, 1, 1, 1, PINK);
  box(m, 1, 1, 9, 1, 1, 4, DEEP);
  box(m, 1, 8, 8, 1, 1, 3, DEEP);
  spike(m, 6, 5, 2, 1.5, 3, DEEP);
  return { hull: m };
}

/**
 * Facetguard (HVY-5): not a figure but a heavy crystal formation floating low (owner, round 7): a squat dark violet
 * obelisk with dark crystals grown up against its flanks and a team-coloured crown point, three tall dusky plates with
 * team facets guarding its front (two angled at its flanks, a low one under the lance), and a short teal crystal lance
 * with a pink heart at its root and a pink point jutting forward. Owner, round 7: nothing trails out behind it (no
 * tail), its crystal is darker and its lance shorter.
 */
function facetguard(): UnitModel {
  const m = unit(20, 16, 20);
  const c = 8;
  diamond(m, 7, c, 3, 3.8, 13, DARK); // the obelisk, floating
  diamond(m, 7, c, 5, 2.4, 9, DEEP);
  line(m, [6, c - 2, 5], [5, c - 5, 12], DARK_TEAL, 2); // crystals grown up against its flanks
  line(m, [6, c + 2, 5], [5, c + 5, 11], DARK_TEAL, 2);
  spike(m, 7, c, 14, 1.8, 6, TEAM); // crown point
  box(m, 9, c - 1, 7, 2, 2, 2, PINK); // the heart
  box(m, 9, c - 3, 4, 1, 1, 6, TEAL); // teal light in its seams
  box(m, 9, c + 2, 4, 1, 1, 6, TEAL);
  box(m, 10, c - 1, 8, 5, 1, 1, MID_TEAL); // the lance
  box(m, 11, c - 1, 9, 3, 1, 1, MID_TEAL);
  box(m, 11, c - 2, 8, 2, 3, 2, TEAM); // its collar
  box(m, 15, c - 1, 8, 1, 1, 2, PINK); // its pink point
  for (const side of [-1, 1]) {
    // A guarding plate at each front flank, angled out, a team facet in its face.
    for (let i = 0; i < 3; i++) box(m, 9 + i, c + side * (6 - i), 3, 1, 1, 9, DUSK);
    box(m, 10, c + side * 5, 5, 1, 1, 4, TEAM);
  }
  box(m, 13, c - 2, 2, 1, 4, 5, DUSK); // the low plate under the lance
  box(m, 14, c - 1, 3, 1, 2, 2, TEAM);
  return { hull: m };
}

/** Flicker: a swept delta flyer, nose forward, hovering. */
function flicker(): UnitModel {
  const m = unit(22, 18, 12);
  for (let i = 0; i < 12; i++) box(m, 3 + i, 8 - Math.floor(i * 0.6) - 1, 6, 1, 2 * Math.floor(i * 0.6) + 3, 1, i % 4 === 0 ? TEAM : VIO); // swept wings
  box(m, 3, 7, 7, 14, 4, 2, PALE); // spine
  box(m, 15, 8, 7, 5, 2, 1, TEAL); // nose
  box(m, 20, 8, 7, 1, 2, 1, PINK);
  box(m, 3, 8, 9, 6, 2, 1, TEAL); // dorsal fin glow
  box(m, 0, 2, 6, 5, 1, 2, DUSK); // trailing wing tips
  box(m, 0, 15, 6, 5, 1, 2, DUSK);
  box(m, 6, 4, 4, 2, 1, 2, DEEP);
  return { hull: m };
}

/** Geode: a rolling faceted sphere with a team belt and a crystal-lined crack. */
function geode(): UnitModel {
  const m = unit(14, 14, 14);
  sphere(m, 7, 7, 7, 6.5, DUSK);
  sphere(m, 7, 7, 8, 5, VIO);
  cylinder(m, 7, 7, 6, 6.6, 2, TEAM); // belt
  box(m, 11, 5, 5, 3, 4, 5, TEAL); // front crack
  box(m, 11, 6, 9, 2, 2, 3, PALE);
  box(m, 5, 5, 12, 3, 3, 2, PALE); // crown facets
  box(m, 6, 6, 13, 1, 1, 1, TEAL);
  return { hull: m };
}

/** Tumbler: a geode hovering off the ground, broken open on top, crystals of its load growing up out of it. */
function tumbler(): UnitModel {
  const m = unit(14, 14, 20);
  const c = 7;
  // The geode shell (SHB-2): rough dusky crystal, its lining showing violet in the opening on top.
  sphere(m, c, c, 7, 4.8, DUSK);
  cylinder(m, c, c, 10, 3.4, 1, VIO);
  cylinder(m, c, c, 9, 4.7, 1, TEAM); // the rim's team-coloured teeth
  box(m, 11, 5, 5, 1, 2, 2, PINK); // pink cavities in its flanks
  box(m, 3, 8, 6, 1, 2, 1, PINK);
  box(m, 6, 11, 4, 2, 1, 1, TEAL); // a glowing crack
  // The crystals it has gathered, rising out of the opening and breaking out through the flanks.
  spike(m, c, c, 10, 1.6, 8, TEAM);
  spike(m, c - 2, c + 1, 10, 1.2, 5, PALE);
  spike(m, c + 2, c - 1, 10, 1.2, 6, TEAL);
  spike(m, c + 1, c + 2, 10, 1, 4, VIO);
  line(m, [c + 3, c - 2, 9], [c + 5, c - 3, 13], PALE);
  line(m, [c - 3, c + 2, 9], [c - 5, c + 4, 12], TEAL);
  return { hull: m };
}

/** Lens Array: a tripod with a big round lens held up front. */
function lens(): UnitModel {
  const m = unit(20, 20, 24);
  const c = 9;
  for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    const at = (r: number, z: number): [number, number, number] => [Math.round(c + Math.cos(a) * r), Math.round(c + Math.sin(a) * r), z];
    line(m, at(2, 11), at(8, 0), DUSK, 2);
    box(m, ...at(8, 0), 2, 2, 1, PALE);
  }
  cylinder(m, c, c, 10, 3.5, 3, DUSK); // hub
  cylinder(m, c, c, 12, 3.7, 1, TEAM);
  lensDisc(m, c + 2, c, 17, 6.5, 3, PALE); // the lens frame
  lensDisc(m, c + 4, c, 17, 5, 1, TEAL); // glass
  lensDisc(m, c + 5, c, 17, 2, 1, PINK);
  box(m, c + 2, c - 1, 10, 2, 2, 4, VIO); // lens mount
  return { hull: m };
}

/**
 * Choir (SHB-49, SHB-55): a flat crystal disc, far wider than tall, with a team-coloured rim at its widest, a glowing teal
 * underside, a low pale canopy, and a small glowing pink emitter in the middle of the underside, where its pulses leave
 * (PULSE_2D.rise). No beak: the model is round, nothing sticks out to the front.
 */
function choir(): UnitModel {
  const m = unit(22, 22, 9);
  const c = 11;
  cylinder(m, c, c, 0, 1, 1, PINK); // the emitter's point, in the middle of the underside
  cylinder(m, c, c, 1, 1.6, 1, PINK); // the emitter
  cylinder(m, c, c, 2, 4.5, 1, TEAL); // the glowing underside
  cylinder(m, c, c, 3, 8.5, 1, DUSK);
  cylinder(m, c, c, 4, 10.5, 1, TEAM); // the team rim
  cylinder(m, c, c, 5, 8.5, 1, MID_TEAL);
  cylinder(m, c, c, 6, 5.5, 1, VIO);
  cylinder(m, c, c, 7, 3, 1, PALE); // canopy
  return { hull: m };
}

/** Monolith: a three-legged walker under a slab body with three crown shards. */
function monolith(): UnitModel {
  const m = unit(24, 24, 32);
  const c = 11;
  for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
    const at = (r: number, z: number): [number, number, number] => [Math.round(c + Math.cos(a) * r), Math.round(c + Math.sin(a) * r), z];
    line(m, at(3, 14), at(7, 11), DUSK, 3);
    line(m, at(7, 11), at(9, 0), DUSK, 3);
    box(m, ...at(9, 0), 3, 3, 1, PALE);
  }
  box(m, c - 4, c - 4, 14, 9, 9, 7, DEEP); // slab body
  box(m, c - 4, c - 4, 21, 9, 9, 1, TEAM); // team band
  box(m, c + 5, c - 1, 16, 1, 3, 4, TEAL); // front light slit
  for (const [x, y, h] of [[c - 2, c - 3, 8], [c + 1, c + 1, 10], [c - 3, c + 2, 7]] as const) {
    spike(m, x, y, 22, 2.2, h, VIO); // crown shards
    box(m, x, y, 22, 1, 1, h - 1, PALE);
  }
  box(m, c + 3, c - 5, 17, 5, 1, 1, TEAL); // beam blades
  box(m, c + 3, c + 5, 17, 5, 1, 1, TEAL);
  return { hull: m };
}

/** Heartstone: a colossus on thick legs, broad shoulders and a glowing heart crystal. */
function heartstone(): UnitModel {
  const m = unit(32, 28, 36);
  for (const y of [5, 17]) {
    box(m, 11, y, 0, 8, 6, 4, DEEP); // feet
    box(m, 12, y + 1, 4, 6, 4, 10, DUSK); // legs
  }
  box(m, 8, 5, 14, 16, 18, 8, DUSK); // hips and belly
  box(m, 6, 4, 22, 20, 20, 8, VIO); // chest
  box(m, 6, 4, 22, 20, 20, 1, TEAM); // team belt
  sphere(m, 26, 14, 26, 4, TEAL); // heart, glowing
  sphere(m, 26, 14, 26, 2, PALE);
  for (const y of [0, 24]) {
    box(m, 8, y, 24, 8, 4, 8, DUSK); // shoulder blocks
    spike(m, 12, y + 2, 32, 2.5, 4, PALE);
    box(m, 14, y, 18, 4, 4, 8, VIO); // arms
    box(m, 18, y, 16, 6, 4, 4, PALE); // fists
  }
  box(m, 8, 10, 30, 8, 8, 4, DUSK); // head
  spike(m, 12, 14, 34, 3, 2, PALE);
  box(m, 16, 11, 31, 1, 6, 1, PINK); // eye band
  for (const [x, y, h] of [[10, 7, 6], [10, 14, 8], [10, 21, 6]] as const) spike(m, x, y, 30, 2, h, TEAL); // back crystals
  return { hull: m };
}

export const CRYSTAL_UNIT_MODELS: Readonly<Record<string, () => UnitModel>> = {
  shb_shardling: shardling,
  shb_lancer: splinter,
  shb_facetguard: facetguard,
  shb_flicker: flicker,
  shb_geode: geode,
  shb_tumbler: tumbler,
  shb_lens: lens,
  shb_choir: choir,
  shb_monolith: monolith,
  shb_heartstone: heartstone,
};

// ---------------------------------------------------------------- Buildings

/** Seed Core: a broad platform with a tall central crystal spire ringed by four lesser ones. */
function core(): VoxelModel {
  const m = bld(3, 3, 44);
  cylinder(m, 24, 24, 0, 22, 3, DEEP);
  cylinder(m, 24, 24, 3, 18, 3, DUSK);
  cylinder(m, 24, 24, 5, 18.3, 1, TEAM);
  diamond(m, 24, 24, 6, 8, 34, VIO);
  diamond(m, 24, 24, 10, 4, 24, TEAL);
  for (const [x, y] of [[12, 12], [36, 12], [12, 36], [36, 36]] as const) spike(m, x, y, 6, 4, 14, PALE);
  return m;
}

/** Prism Well: a basin with a glowing pool and a floating prism over it. */
function well(): VoxelModel {
  const m = bld(2, 2, 26);
  cylinder(m, 16, 16, 0, 14, 4, DEEP);
  cylinder(m, 16, 16, 4, 14.3, 1, TEAM);
  cylinder(m, 16, 16, 4, 10, 1, TEAL);
  for (let k = 0; k < 4; k++) around(m, 16, 16, 12, 4, 5, 2, 2, 8 + k, DUSK, k * 0.7 + 0.2);
  diamond(m, 16, 16, 14, 5, 11, VIO);
  diamond(m, 16, 16, 16, 2.4, 7, PALE);
  return m;
}

/** Root Spire: a low domed hall with root tendrils and a tall tapping spike. */
function root(): VoxelModel {
  const m = bld(3, 2, 34);
  box(m, 2, 2, 0, 44, 28, 2, DEEP);
  sphere(m, 24, 16, 3, 12, DUSK);
  cylinder(m, 24, 16, 3, 12, 1, TEAM);
  spike(m, 24, 16, 8, 5, 26, VIO);
  box(m, 24, 14, 8, 1, 4, 20, PALE);
  for (const [x, y, dx, dy] of [[8, 6, 1, 0], [40, 8, -1, 0], [10, 26, 1, 0], [38, 25, -1, 0]] as const) {
    line(m, [x, y, 1], [x + dx * 8, y + (dy ? dy : 5), 1], TEAL, 2); // roots
    box(m, x, y, 1, 2, 2, 5, VIO);
  }
  box(m, 36, 14, 3, 5, 4, 1, TEAL);
  return m;
}

/** Facet Garden: a ring of small crystals around a glowing bed. */
function garden(): VoxelModel {
  const m = bld(2, 2, 22);
  box(m, 2, 2, 0, 28, 28, 2, DEEP);
  box(m, 4, 4, 2, 24, 24, 1, DUSK);
  box(m, 4, 4, 2, 24, 1, 1, TEAM);
  box(m, 4, 4, 2, 1, 24, 1, TEAM);
  box(m, 8, 8, 3, 16, 16, 1, TEAL);
  for (const [i, h] of [[0, 14], [1, 9], [2, 16], [3, 10], [4, 13], [5, 8], [6, 15], [7, 11]] as const) {
    const a = (i / 8) * Math.PI * 2;
    spike(m, Math.round(16 + Math.cos(a) * 10), Math.round(16 + Math.sin(a) * 10), 3, 2.6, h, i % 2 ? PALE : VIO);
  }
  diamond(m, 16, 16, 4, 3, 10, TEAL);
  return m;
}

/** Geode Forge: a heavy block with a stack and a cracked geode on the roof. */
function forge(): VoxelModel {
  const m = bld(3, 3, 36);
  box(m, 2, 2, 0, 44, 44, 3, DEEP);
  box(m, 5, 5, 3, 38, 38, 12, DUSK);
  box(m, 5, 5, 14, 38, 38, 1, TEAM);
  box(m, 42, 18, 3, 1, 12, 7, TEAL); // furnace mouth
  box(m, 18, 42, 3, 12, 1, 7, TEAL);
  box(m, 9, 9, 15, 30, 30, 3, VIO);
  sphere(m, 24, 24, 21, 8, VIO);
  box(m, 20, 20, 24, 8, 8, 6, TEAL);
  spike(m, 22, 22, 28, 3, 7, PALE);
  cylinder(m, 11, 11, 15, 3, 14, DEEP); // stack
  cylinder(m, 11, 11, 28, 2.2, 1, PINK);
  return m;
}

/** Refractor: a slim pillar with a lens ball on top. */
function refractor(): VoxelModel {
  const m = bld(1, 1, 30);
  cylinder(m, 8, 8, 0, 7, 3, DEEP);
  cylinder(m, 8, 8, 3, 7.3, 1, TEAM);
  cylinder(m, 8, 8, 3, 3.5, 12, DUSK);
  cylinder(m, 8, 8, 14, 5, 2, VIO);
  sphere(m, 8, 8, 20, 5, PALE);
  sphere(m, 8, 8, 20, 3, TEAL);
  box(m, 11, 7, 19, 2, 2, 2, PINK);
  spike(m, 8, 8, 25, 2, 4, PALE);
  return m;
}

/** Resonance Vault: a stepped pyramid with a glowing door and a humming crystal on top. */
function vault(): VoxelModel {
  const m = bld(2, 2, 34);
  box(m, 2, 2, 0, 28, 28, 3, DEEP);
  box(m, 3, 3, 3, 26, 26, 6, DUSK);
  box(m, 3, 3, 8, 26, 26, 1, TEAM);
  box(m, 7, 7, 9, 18, 18, 5, VIO);
  box(m, 11, 11, 14, 10, 10, 5, DUSK);
  box(m, 29, 12, 3, 1, 8, 5, TEAL);
  box(m, 12, 29, 3, 8, 1, 5, TEAL);
  diamond(m, 16, 16, 19, 4, 14, PALE);
  diamond(m, 16, 16, 22, 2, 8, PINK);
  return m;
}

/** Starfall Engine: a ring of arches around a tall column that holds a floating sphere. */
function cascade(): VoxelModel {
  const m = bld(3, 3, 54);
  cylinder(m, 24, 24, 0, 22, 4, DEEP);
  cylinder(m, 24, 24, 4, 22.3, 1, TEAM);
  cylinder(m, 24, 24, 4, 17, 1, DUSK);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    const x = Math.round(24 + Math.cos(a) * 17);
    const y = Math.round(24 + Math.sin(a) * 17);
    box(m, x - 1, y - 1, 5, 3, 3, 22, VIO);
    line(m, [x, y, 27], [24, 24, 38], TEAL, 2);
  }
  cylinder(m, 24, 24, 5, 4, 30, DUSK);
  cylinder(m, 24, 24, 5, 2, 32, TEAL);
  sphere(m, 24, 24, 42, 7, PALE);
  sphere(m, 24, 24, 42, 4.5, PINK);
  spike(m, 24, 24, 47, 3, 6, VIO);
  return m;
}

/** Spaces model-making helper `around`: n small boxes spaced evenly on a circle. */
function around(m: VoxelModel, cx: number, cy: number, r: number, n: number, z: number, w: number, d: number, h: number, mat_: number, phase = 0): void {
  for (let k = 0; k < n; k++) {
    const a = phase + (k / n) * Math.PI * 2;
    box(m, Math.round(cx + Math.cos(a) * r - w / 2), Math.round(cy + Math.sin(a) * r - d / 2), z, w, d, h, mat_);
  }
}

export const CRYSTAL_BUILDING_MODELS: Readonly<Record<string, () => VoxelModel>> = {
  shb_core: core,
  shb_well: well,
  shb_root: root,
  shb_garden: garden,
  shb_forge: forge,
  shb_refractor: refractor,
  shb_vault: vault,
  shb_cascade: cascade,
};
