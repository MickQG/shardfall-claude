import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Shape, type Paint, type V3 } from './kit';
import { crystalRigs, type RigDef, type RigNode } from './rig';

/**
 * Shardborn unit models (SHB-2), milestone 0: shown only by the mockup page (`?mockup=shardborn`, SHB-5), never in a
 * match. The units here are PLACEHOLDERS (a few faceted crystals at the right size, moving the right way) until the real
 * models replace them; the table's name, keys and shape stay as they are.
 *
 * How to write a model here (the same conventions as `units3d.ts`; see `rig.ts` for every field):
 * - Axes and scale: forward is +X, up is +Y, the model's right is +Z; one tile is one unit; the origin is the model's
 *   ground centre (feet, hull bottom or the lowest point of a hover's float height sit on or above y = 0).
 * - Size: the unit's map size is its definition's `radius` in `src/data/shardborn.ts`, fixed point (256 = one tile), e.g.
 *   the Geode's 108 is 0.42 tiles. Its counterparts' models are about 1.5 to 2.5 times that long (an Aegis tank is 1.48
 *   tiles long for a 0.41 radius); squad figures (Shardling, Lancer) are about one tile tall per three figures, like a
 *   Rifleman (0.5 tiles tall drawn). `RigDef.scale` scales the whole model (small figures are drawn a little larger),
 *   `radius` is the selection ring and `height` the health bar's height, both in tiles before `scale`. Compare in the
 *   mockup's scale row, which draws every Shardborn unit beside an Aegis and a Vrax counterpart at one scale.
 * - Shapes: `shapes` maps names to functions that build a `Shape` (`kit.ts`: box, cyl, cone, ball, lathe, ring, hull,
 *   slab, strut, rock). A node of `root` draws one shape (`geo`) at its `at`/`rot`, and may be animated (`anim`) and have
 *   `kids`. Shapes are built once per team colour, so a shape never changes; things move only through nodes.
 * - Material: the whole table goes through `crystalRigs`, which gives every rig the crystal style (SHB-4): flat-shaded
 *   facets, glossy, slightly transparent, each facet glowing faintly in its own colour (brighter colours glow more). Do
 *   not set `organic` or `style` yourself. Facets: prefer few-sided pieces (`seg` 3 to 6, `rock` with `detail: 0`), which
 *   read as cut crystal; round, many-sided pieces look like glass beads.
 * - Colours: paint the crystal with the palette below, and the BRIGHTEST facets with `'team'` (the owner's colour,
 *   owner 0 blue in the mockup), so team colour reads in the brightest facets (SHB-2). `glow: true` pieces are drawn
 *   unlit and bloom: cores, hearts and lens centres.
 * - Movement (`move`): 'hover' floats and banks (Shardling, Flicker, Choir); 'wheeled' with a `{ k: 'wheel', r }` node,
 *   which turns about its Z axis by the distance travelled over `r`, rolls (Tumbler, Geode: there is no rolling
 *   locomotion, so the shell is a wheel of its own radius); 'walker' with `gait`, `step` or `stalk` legs walks (Lancer,
 *   Lens Array, Monolith, Heartstone). `stride` is tiles per gait cycle, `turn` the hull's turn rate (rad/s). Other
 *   useful anims: `body` (takes pitch, roll and bob: put the hull under one), `turret` (turns toward the aim), `aim` or
 *   `elev` (pitch a gun or a lens), `spin` (a turning ring of pipes), `breathe` (a pulsing heart), `cargo` (shards shown
 *   with the load) and `tip` (unloading).
 * - Weapons: armed units need at least one `{ muzzle: true }` node where the shot leaves, its +X along the shot; `weapon`
 *   picks the shot's look (`WeaponLook` in rig.ts; prism weapons are drawn as 'pulse' until milestone 1 brings their own).
 *   The Choir has no weapon (it regrows units), and the Tumbler none (it gathers shards).
 * - Check your work: `npx tsx scripts/mockup-shot.ts --out <dir> shb_geode lineup scale` saves pictures of the mockup;
 *   `npx vitest run tests/unit/shardborn.test.ts` checks every model builds at a sensible size.
 */

/** The crystal palette: pale body, mid facets, deep base, and the glowing core. */
const PALE = 0xbfe3ee;
const MID = 0x7fb4c8;
const DEEP = 0x35566e;
const CORE = 0xd6fbff;

const shape = (): Shape => new Shape();

/** A hexagonal prism of radius `r` and length `len` along its own +Y with a pointed tip, its base at `at`, turned by `rot` about its base. */
function prism(s: Shape, at: V3, len: number, r: number, paint: Paint, rot: V3 = [0, 0, 0]): Shape {
  const body = len * 0.75;
  const tip = len - body;
  const shaft = new THREE.CylinderGeometry(r, r, body, 6).translate(0, body / 2, 0);
  const point = new THREE.ConeGeometry(r, tip, 6).translate(0, body + tip / 2, 0);
  const geo = mergeGeometries([shaft, point], false);
  shaft.dispose();
  point.dispose();
  return s.add(geo, paint, { at, rot });
}

/** A plain two-segment crystal leg from the hip (origin) down to the ground `h` below. */
function leg(h: number, r: number): () => Shape {
  return () => {
    const s = shape();
    s.strut([0, 0, 0], [0.02, -h * 0.55, 0], r, MID, { r2: r * 0.8, seg: 5 });
    s.strut([0.02, -h * 0.55, 0], [0, -h, 0], r * 0.8, DEEP, { r2: r * 0.3, seg: 5 });
    return s;
  };
}

/** Shardling: three prisms floating round a glowing core, firing from the longest; a squad of three. */
function shardling(): RigDef {
  return {
    move: 'hover',
    scale: 1.3,
    turn: 10,
    radius: 0.5,
    height: 0.42,
    weapon: 'pulse',
    shapes: {
      body: () => {
        const s = shape();
        s.ball(0.05, CORE, { seg: 6, glow: true });
        prism(s, [0.02, -0.02, 0], 0.26, 0.035, 'team', [0, 0, -Math.PI / 2 + 0.2]);
        prism(s, [-0.02, 0, 0.04], 0.16, 0.03, PALE, [0.9, 0, 0.5]);
        prism(s, [-0.02, 0, -0.04], 0.16, 0.03, MID, [-0.9, 0, 0.5]);
        s.rock(0.04, DEEP, 3, { at: [-0.05, -0.05, 0] });
        return s;
      },
    },
    root: { kids: [{ anim: { k: 'body' }, geo: 'body', at: [0, 0.2, 0], kids: [{ muzzle: true, at: [0.27, 0.03, 0] }] }] },
  };
}

/** Splinter Lancer: a tall, narrow figure on two faceted legs, a long splinter along its body; a squad of three. */
function lancer(): RigDef {
  return {
    move: 'walker',
    scale: 1.3,
    stride: 0.28,
    turn: 10,
    radius: 0.5,
    height: 0.44,
    weapon: 'lance',
    shapes: {
      leg: leg(0.17, 0.018),
      body: () => {
        const s = shape();
        prism(s, [0, 0, 0], 0.2, 0.045, PALE);
        s.rock(0.05, MID, 5, { at: [0, 0.2, 0] });
        s.cone(0.03, 0.08, 'team', { at: [0, 0.27, 0], seg: 4 });
        s.ball(0.02, CORE, { at: [0.035, 0.1, 0], seg: 5, glow: true });
        // The splinter lance, carried along the body.
        prism(s, [-0.1, 0.06, 0.06], 0.36, 0.014, 'team', [0, 0, -Math.PI / 2 + 0.15]);
        return s;
      },
    },
    root: {
      kids: [
        { anim: { k: 'body' }, geo: 'body', at: [0, 0.17, 0], kids: [{ muzzle: true, at: [0.25, 0.1, 0.06] }] },
        { geo: 'leg', at: [0, 0.17, 0.04], anim: { k: 'gait', axis: 'z', amp: 0.45, phase: 0, lift: 0.02 } },
        { geo: 'leg', at: [0, 0.17, -0.04], anim: { k: 'gait', axis: 'z', amp: 0.45, phase: Math.PI, lift: 0.02 } },
      ],
    },
  };
}

/** Flicker: a flat, kite-shaped glider hovering low, with trailing facets. */
function flicker(): RigDef {
  return {
    move: 'hover',
    turn: 7,
    radius: 0.55,
    height: 0.3,
    weapon: 'pulse',
    ride: 0.6,
    shapes: {
      body: () => {
        const s = shape();
        s.hull([[0.45, 0], [0, 0.3], [-0.3, 0], [0, -0.3]], 0.05, PALE, { bevel: 0.015 });
        s.hull([[0.3, 0], [0, 0.18], [-0.15, 0], [0, -0.18]], 0.04, 'team', { at: [0, 0.04, 0], bevel: 0.01 });
        s.ball(0.04, CORE, { at: [0.05, 0.09, 0], seg: 6, glow: true });
        for (const z of [0.12, -0.12]) prism(s, [-0.25, 0.03, z], 0.25, 0.02, MID, [0, 0, Math.PI / 2]);
        return s;
      },
    },
    root: { kids: [{ anim: { k: 'body' }, geo: 'body', at: [0, 0.12, 0], kids: [{ muzzle: true, at: [0.47, 0.03, 0] }] }] },
  };
}

/** Tumbler: a rough geode sphere that rolls, cracked open on top to show the shards it has gathered. */
function tumbler(): RigDef {
  const r = 0.4;
  return {
    move: 'wheeled',
    turn: 4,
    radius: 0.8,
    height: 0.85,
    shapes: {
      shell: () => {
        const s = shape();
        s.rock(r, DEEP, 7, { rough: 0.25 });
        for (let i = 0; i < 6; i++) s.box(0.05, 0.05, 0.05, MID, { at: [Math.cos(i) * r * 0.95, Math.sin(i * 2.1) * r * 0.6, Math.sin(i) * r * 0.9], rot: [i, i * 0.5, 0], bevel: 0 });
        return s;
      },
      shards: () => {
        const s = shape();
        for (let i = 0; i < 5; i++) prism(s, [Math.cos(i * 1.3) * 0.12, 0, Math.sin(i * 1.3) * 0.12], 0.18 + (i % 2) * 0.06, 0.035, i % 2 ? 'team' : PALE, [Math.sin(i) * 0.4, 0, Math.cos(i) * 0.4]);
        return s;
      },
    },
    root: {
      kids: [
        { geo: 'shell', at: [0, r, 0], anim: { k: 'wheel', r } },
        { anim: { k: 'body' }, at: [0, r * 1.45, 0], kids: [{ geo: 'shards', anim: { k: 'cargo' } }] },
      ],
    },
  };
}

/** Geode: a large banded rolling geode with crystal spikes in its open face that fire. */
function geode(): RigDef {
  const r = 0.46;
  return {
    move: 'wheeled',
    turn: 3,
    radius: 0.8,
    height: 1.0,
    weapon: 'pulse',
    shapes: {
      shell: () => {
        const s = shape();
        s.rock(r, DEEP, 11, { rough: 0.2 });
        s.ring(r * 0.98, 0.03, MID, { rot: [Math.PI / 2, 0, 0], seg: 10 });
        s.ring(r * 0.86, 0.025, 'team', { at: [0, 0, 0.2], rot: [Math.PI / 2, 0, 0], seg: 10 });
        s.ring(r * 0.86, 0.025, 'team', { at: [0, 0, -0.2], rot: [Math.PI / 2, 0, 0], seg: 10 });
        return s;
      },
      spikes: () => {
        const s = shape();
        s.ball(0.07, CORE, { seg: 6, glow: true });
        prism(s, [0, 0, 0], 0.34, 0.05, 'team', [0, 0, -Math.PI / 2]);
        prism(s, [0, 0.02, 0.08], 0.22, 0.035, PALE, [0.4, 0, -1.2]);
        prism(s, [0, 0.02, -0.08], 0.22, 0.035, PALE, [-0.4, 0, -1.2]);
        prism(s, [-0.05, 0, 0], 0.2, 0.04, MID, [0, 0, 0.3]);
        return s;
      },
    },
    root: {
      kids: [
        { geo: 'shell', at: [0, r, 0], anim: { k: 'wheel', r } },
        { anim: { k: 'body' }, at: [0, r * 1.75, 0], kids: [{ anim: { k: 'turret' }, geo: 'spikes', kids: [{ muzzle: true, at: [0.36, 0, 0] }] }] },
      ],
    },
  };
}

/** Lens Array: a tripod of crystal legs holding a large round lens that tilts toward its target. */
function lens(): RigDef {
  const hip = 0.55;
  return {
    move: 'walker',
    stride: 0.5,
    turn: 3,
    radius: 0.8,
    height: 1.05,
    weapon: 'howitzer',
    shapes: {
      leg: leg(hip, 0.035),
      hub: () => {
        const s = shape();
        s.rock(0.12, MID, 13);
        s.cone(0.07, 0.14, 'team', { at: [0, 0.13, 0], seg: 5 });
        return s;
      },
      lens: () => {
        const s = shape();
        s.cyl(0.3, 0.05, PALE, { rot: [0, 0, Math.PI / 2], seg: 8 });
        s.cyl(0.2, 0.06, CORE, { rot: [0, 0, Math.PI / 2], seg: 8, glow: true });
        s.ring(0.31, 0.03, 'team', { rot: [0, 0, Math.PI / 2], seg: 8 });
        for (const z of [0.3, -0.3]) s.box(0.06, 0.08, 0.06, DEEP, { at: [0, 0, z], bevel: 0 });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'hub',
          at: [0, hip, 0],
          kids: [{ anim: { k: 'turret' }, at: [0, 0.32, 0], kids: [{ anim: { k: 'elev', lo: 0, hi: 0.6 }, geo: 'lens', kids: [{ muzzle: true, at: [0.06, 0, 0] }] }] }],
        },
        ...[0, 1, 2].map((i): RigNode => {
          const a = (i / 3) * Math.PI * 2;
          return { geo: 'leg', at: [Math.cos(a) * 0.12, hip, Math.sin(a) * 0.12], rot: [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25], anim: { k: 'gait', axis: 'z', amp: 0.25, phase: (i * Math.PI * 2) / 3, lift: 0.03 } };
        }),
      ],
    },
  };
}

/** Choir: a ring of slender floating crystal pipes around a bright core, slowly turning. */
function choir(): RigDef {
  return {
    move: 'hover',
    turn: 4,
    radius: 0.7,
    height: 0.9,
    shapes: {
      core: () => {
        const s = shape();
        s.ball(0.13, CORE, { seg: 6, glow: true });
        s.rock(0.16, 'team', 17, { rough: 0.15 });
        return s;
      },
      pipes: () => {
        const s = shape();
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          const len = 0.5 + (i % 2) * 0.18;
          s.cyl(0.035, len, i % 2 ? PALE : MID, { at: [Math.cos(a) * 0.36, len / 2 - 0.25, Math.sin(a) * 0.36], seg: 6 });
        }
        s.ring(0.36, 0.015, 'team', { at: [0, -0.2, 0], seg: 12 });
        return s;
      },
    },
    root: { kids: [{ anim: { k: 'body' }, at: [0, 0.4, 0], kids: [{ geo: 'core', anim: { k: 'breathe', amp: 0.06, rate: 2.4 } }, { geo: 'pipes', anim: { k: 'spin', axis: 'y', rate: 0.5 } }] }] },
  };
}

/** Monolith: a tall upright slab walking on four short crystal legs, with a prism set into its face. */
function monolith(): RigDef {
  const hip = 0.32;
  return {
    move: 'walker',
    stride: 0.6,
    turn: 2.5,
    radius: 0.9,
    height: 1.7,
    weapon: 'pulse',
    shapes: {
      leg: leg(hip, 0.05),
      slab: () => {
        const s = shape();
        s.box(0.34, 1.3, 0.7, DEEP, { at: [0, 0.65, 0], bevel: 0.08 });
        s.box(0.3, 1.1, 0.6, PALE, { at: [0.03, 0.62, 0], bevel: 0.1 });
        s.cone(0.32, 0.3, MID, { at: [0, 1.42, 0], seg: 4 });
        prism(s, [0.14, 0.75, 0], 0.25, 0.07, 'team', [0, 0, -Math.PI / 2]);
        s.ball(0.06, CORE, { at: [0.2, 0.75, 0], seg: 6, glow: true });
        return s;
      },
    },
    root: {
      kids: [
        { anim: { k: 'body' }, geo: 'slab', at: [0, hip, 0], kids: [{ muzzle: true, at: [0.42, 0.75, 0] }] },
        ...([[0.15, 0.3, 0], [0.15, -0.3, Math.PI], [-0.15, 0.3, Math.PI], [-0.15, -0.3, 0]] as const).map(([x, z, ph]): RigNode => ({ geo: 'leg', at: [x, hip, z], anim: { k: 'gait', axis: 'z', amp: 0.35, phase: ph, lift: 0.04 } })),
      ],
    },
  };
}

/** Heartstone: the hero, a towering cluster of great crystals over a pulsing heart, walking on six crystal legs. */
function heartstone(): RigDef {
  const hip = 0.55;
  return {
    move: 'walker',
    stride: 0.8,
    turn: 2,
    radius: 1.1,
    height: 2.6,
    weapon: 'pulse',
    shapes: {
      leg: leg(hip, 0.07),
      cluster: () => {
        const s = shape();
        s.rock(0.55, DEEP, 19, { at: [0, 0.3, 0], rough: 0.25 });
        prism(s, [0, 0.4, 0], 1.7, 0.2, PALE);
        prism(s, [0.2, 0.4, 0.3], 1.2, 0.15, MID, [0.35, 0, -0.2]);
        prism(s, [0.2, 0.4, -0.3], 1.2, 0.15, MID, [-0.35, 0, -0.2]);
        prism(s, [-0.3, 0.4, 0.2], 1.0, 0.14, 'team', [0.3, 0, 0.35]);
        prism(s, [-0.3, 0.4, -0.2], 1.0, 0.14, 'team', [-0.3, 0, 0.35]);
        prism(s, [0.35, 0.35, 0], 0.7, 0.1, 'team', [0, 0, -0.6]);
        return s;
      },
      heart: () => {
        const s = shape();
        s.ball(0.2, CORE, { seg: 6, glow: true, scale: [1, 1.1, 1] });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'cluster',
          at: [0, hip, 0],
          kids: [{ geo: 'heart', at: [0.42, 0.35, 0], anim: { k: 'breathe', amp: 0.12, rate: 3 } }, { muzzle: true, at: [0.75, 0.9, 0] }],
        },
        ...[0, 1, 2, 3, 4, 5].map((i): RigNode => {
          const a = ((i + 0.5) / 6) * Math.PI * 2;
          return { geo: 'leg', at: [Math.cos(a) * 0.45, hip, Math.sin(a) * 0.45], rot: [Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3], anim: { k: 'gait', axis: 'z', amp: 0.3, phase: (i % 2) * Math.PI, lift: 0.05 } };
        }),
      ],
    },
  };
}

/** Shardborn unit models by kind (SHB-2), every one in the crystal style (SHB-4). Same shape as `UNIT_RIGS`. */
export const SHB_UNIT_RIGS: Readonly<Record<string, () => RigDef>> = crystalRigs({
  shb_tumbler: tumbler,
  shb_shardling: shardling,
  shb_lancer: lancer,
  shb_flicker: flicker,
  shb_geode: geode,
  shb_lens: lens,
  shb_choir: choir,
  shb_monolith: monolith,
  shb_heartstone: heartstone,
});
