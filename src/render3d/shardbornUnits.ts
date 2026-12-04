import * as THREE from 'three';
import { hash3, Shape, type Paint, type V3 } from './kit';
import { crystalRigs, type RigDef, type RigNode } from './rig';
import { CORE, LILAC, SHARD, SHARD_DEEP, SHARD_LIGHT, TEAL, VIOLET } from './shardbornPalette';

/**
 * Shardborn unit models (SHB-2), milestone 0: shown only by the mockup page (`?mockup=shardborn`, SHB-5), never in a
 * match. Each model's own comment says what it looks like and how it moves.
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
 * - Colours: paint the crystal with the palette below, teal shards (SHARD, SHARD_DEEP, SHARD_LIGHT) dominant with violet
 *   accents (LILAC, VIOLET), and the BRIGHTEST facets with `'team'` (the owner's colour,
 *   owner 0 blue in the mockup), so team colour reads in the brightest facets (SHB-2). `glow: true` pieces are drawn
 *   unlit and bloom: cores, hearts and lens centres.
 * - Movement (`move`): 'hover' floats and banks (Shardling, Choir); 'air' flies (Flicker: its origin is its body's
 *   middle, lifted by the renderer); 'wheeled' with a `{ k: 'wheel', r }` node,
 *   which turns about its Z axis by the distance travelled over `r`, rolls (Tumbler, Geode: there is no rolling
 *   locomotion, so the shell is a wheel of its own radius); 'walker' walks (Splinter, Lens Array, Monolith, Heartstone),
 *   every one on three planted `stalk` legs a third of a circle apart (`tripodLegs`). `stride` is tiles per gait cycle, `turn` the hull's turn rate (rad/s). Other
 *   useful anims: `body` (takes pitch, roll and bob: put the hull under one), `turret` (turns toward the aim), `aim` or
 *   `elev` (pitch a gun or a lens), `spin` (a turning ring of pipes), `breathe` (a pulsing heart), `cargo` (shards shown
 *   with the load) and `tip` (unloading).
 * - Weapons: armed units need at least one `{ muzzle: true }` node where the shot leaves, its +X along the shot; `weapon`
 *   picks the shot's look (`WeaponLook` in rig.ts; prism weapons are drawn as 'pulse' until milestone 1 brings their own).
 *   The Choir has no weapon (it regrows units), and the Tumbler none (it gathers shards).
 * - Check your work: `npx tsx scripts/mockup-shot.ts --out <dir> shb_geode lineup scale` saves pictures of the mockup;
 *   `npx vitest run tests/unit/shardborn.test.ts` checks every model builds at a sensible size.
 */


const shape = (): Shape => new Shape();
const UP = new THREE.Vector3(0, 1, 0);

interface GemOpts {
  /** Sides of the prism: 4 to 6 read as cut crystal. */
  seg?: number;
  /** Length of the pointed end at `b`, and of the one at `a` (0 for a flat base), as fractions of the whole length. */
  tip?: number;
  base?: number;
  /** The far end's radius as a fraction of `r` (below 1 narrows it, above widens it). */
  taper?: number;
  glow?: boolean;
  shadow?: boolean;
}

/** A cut crystal from `a` to `b`: a prism of radius `r` with a pyramid point at `b` and, if `base` > 0, another at `a`. */
function gem(s: Shape, a: V3, b: V3, r: number, paint: Paint, o: GemOpts = {}): Shape {
  const dir = new THREE.Vector3(...b).sub(new THREE.Vector3(...a));
  const len = dir.length();
  const tip = (o.tip ?? 0.25) * len;
  const base = (o.base ?? 0) * len;
  const pts: [number, number][] = base > 0 ? [[0, 0], [r, base]] : [[0, 0], [r, 0]];
  pts.push([r * (o.taper ?? 1), len - tip], [0, len]);
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize()));
  return s.lathe(pts, paint, { at: a, rot: [e.x, e.y, e.z], seg: o.seg ?? 6, glow: o.glow, shadow: o.shadow });
}

/**
 * A rough, faceted geode shell of radius `r` (round, so it rolls true), its corners pushed in and out by `rough`; with
 * `hole`, the faces beyond `hole` of the radius toward +Z are left out, a jagged crack in its side. `inside` turns the
 * faces inward: the lining of a hollow, seen through its crack.
 */
function geodeShell(r: number, rough: number, seed: number, hole?: number, inside = false): THREE.BufferGeometry {
  const ico = new THREE.IcosahedronGeometry(r, 1);
  const src = ico.attributes.position!;
  const out: number[] = [];
  const v = new THREE.Vector3();
  for (let t = 0; t < src.count; t += 3) {
    let cz = 0;
    for (let k = 0; k < 3; k++) cz += src.getZ(t + k) / 3;
    if (hole !== undefined && cz > hole * r) continue;
    for (const k of inside ? [0, 2, 1] : [0, 1, 2]) {
      v.fromBufferAttribute(src, t + k);
      const f = 1 - rough / 2 + rough * hash3(Math.round(v.x * 1000) + seed * 7919, Math.round(v.y * 1000), Math.round(v.z * 1000));
      out.push(v.x * f, v.y * f, v.z * f);
    }
  }
  ico.dispose();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.computeVertexNormals();
  return g;
}

/**
 * A glowing crack wandering over a sphere of radius `r` about the Z axis: it starts at latitude `lat` (radians from the
 * XY plane toward +Z) and longitude `lon` (about Z) and runs `steps` jagged steps of `dLon`, zigzagging in latitude.
 */
function crack(s: Shape, r: number, lat: number, lon: number, steps: number, dLon: number, seed: number, paint: number): void {
  const at = (la: number, lo: number): V3 => [r * Math.cos(la) * Math.cos(lo), r * Math.cos(la) * Math.sin(lo), r * Math.sin(la)];
  let p = at(lat, lon);
  for (let i = 0; i < steps; i++) {
    lat += (hash3(seed, i, 3) - 0.5) * 0.5;
    lon += dLon;
    const q = at(lat, lon);
    s.strut(p, q, 0.013, paint, { r2: 0.01, seg: 3, glow: true });
    p = q;
  }
}

/** A crystal thigh along +X from the hip to the knee, `len` long, for a planted (`stalk`) leg. */
function crystalThigh(len: number, r: number): () => Shape {
  return () => {
    const s = shape();
    s.rock(r * 1.5, SHARD_DEEP, 5, { detail: 0, rough: 0.2 });
    gem(s, [0, 0, 0], [len, 0, 0], r, SHARD_DEEP, { base: 0.12, tip: 0.12, seg: 5 });
    gem(s, [len * 0.2, r * 0.5, 0], [len * 0.75, r * 0.5, 0], r * 0.55, LILAC, { base: 0.25, tip: 0.25, seg: 4, shadow: false });
    s.rock(r * 1.25, LILAC, 9, { at: [len, 0, 0], detail: 0, rough: 0.2 });
    s.ball(r * 0.5, TEAL, { at: [len, r * 1.05, 0], seg: 4, glow: true });
    return s;
  };
}

/** A crystal shin along +X from the knee to the point it stands on, `len` long, with a team-coloured band near the knee. */
function crystalShin(len: number, r: number): () => Shape {
  return () => {
    const s = shape();
    gem(s, [0, 0, 0], [len, 0, 0], r, SHARD, { base: 0.05, tip: 0.3, taper: 0.75, seg: 5 });
    gem(s, [len * 0.1, 0, 0], [len * 0.4, 0, 0], r * 1.2, 'team', { base: 0.3, tip: 0.3, seg: 5 });
    return s;
  };
}

/** A tripod's leg directions (radians from ahead, toward +Z) and gait phases: two ahead, one behind, a third of a circle apart, each stepping in turn. */
const TRIPOD: readonly (readonly [number, number])[] = [
  [Math.PI / 3, 0],
  [-Math.PI / 3, (Math.PI * 2) / 3],
  [Math.PI, (Math.PI * 4) / 3],
];
/** A tripod's feet are each planted two thirds of the cycle, so only one is ever in the air (as the Thresher's, WLK-9). */
const TRIPOD_DUTY = 2 / 3;

interface LegSpec {
  hipY: number;
  hipR: number;
  footR: number;
  thigh: number;
  shin: number;
  stride: number;
  lift: number;
  scale?: number;
}

/**
 * The three planted crystal legs every walking Shardborn unit stands on (`stalk`, as the Thresher's): hips `hipR` out
 * from the middle, points resting `footR` out on the ground. The rest pose (before the gait poses it) hangs each leg
 * down and out.
 */
function tripodLegs(o: LegSpec): RigNode[] {
  return TRIPOD.map(([angle, phase]): RigNode => {
    const c = Math.cos(angle);
    const sn = Math.sin(angle);
    const out = o.footR - o.hipR;
    return {
      geo: 'thigh',
      at: [o.hipR * c, o.hipY, o.hipR * sn],
      rot: [0, -angle, 0.4],
      anim: { k: 'stalk', carry: true, phase, duty: TRIPOD_DUTY, reach: (o.stride * TRIPOD_DUTY) / (2 * (o.scale ?? 1)), lift: o.lift, foot: [out * c, out * sn], thigh: o.thigh, shin: o.shin },
      kids: [{ geo: 'shin', at: [o.thigh, 0, 0], rot: [0, 0, -1.6] }],
    };
  });
}

/**
 * Shardling: a small floating cluster of three prisms round a glowing core, all pointing ahead like a drone's barrels: the
 * longest, team-coloured, through the core along the line of fire, and two shorter ones flanking it above, which slowly
 * turn round it. Short facets behind the core balance it. Fires from the longest. A squad of three.
 */
function shardling(): RigDef {
  const H = 0.3;
  return {
    move: 'hover',
    scale: 1.25,
    turn: 10,
    radius: 0.5,
    height: 0.4,
    weapon: 'pulse',
    shapes: {
      core: () => {
        const s = shape();
        s.ball(0.056, CORE, { seg: 5, glow: true });
        s.ring(0.075, 0.008, TEAL, { at: [-0.015, 0, 0], rot: [0, 0, Math.PI / 2], seg: 10, glow: true });
        gem(s, [-0.03, 0, 0], [-0.17, 0.03, 0], 0.036, SHARD_DEEP, { base: 0.2, tip: 0.5, seg: 4 });
        gem(s, [-0.03, -0.01, 0.02], [-0.13, -0.05, 0.05], 0.024, LILAC, { base: 0.2, tip: 0.5, seg: 4 });
        gem(s, [-0.03, -0.01, -0.02], [-0.13, -0.05, -0.05], 0.024, SHARD_LIGHT, { base: 0.2, tip: 0.5, seg: 4 });
        return s;
      },
      gun: () => {
        const s = shape();
        gem(s, [-0.07, 0, 0], [0.28, 0, 0], 0.042, 'team', { base: 0.15, tip: 0.25, seg: 6 });
        return s;
      },
      flank: () => {
        const s = shape();
        gem(s, [-0.03, 0.035, 0.03], [0.17, 0.075, 0.075], 0.03, SHARD, { base: 0.2, tip: 0.3, seg: 5 });
        gem(s, [-0.03, 0.035, -0.03], [0.17, 0.075, -0.075], 0.03, LILAC, { base: 0.2, tip: 0.3, seg: 5 });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          at: [0, H, 0],
          kids: [
            { geo: 'core', anim: { k: 'breathe', amp: 0.12, rate: 5 } },
            { geo: 'gun', kids: [{ muzzle: true, at: [0.29, 0, 0] }] },
            { geo: 'flank', anim: { k: 'spin', axis: 'x', rate: 1.2 } },
          ],
        },
      ],
    },
  };
}

const SPLINTER: LegSpec = { hipY: 0.2, hipR: 0.05, footR: 0.2, thigh: 0.1, shin: 0.2, stride: 0.42, lift: 0.04, scale: 1.15 };

/**
 * Splinter (`shb_lancer`): a crystalline construct whose body is its weapon, a long jagged team-coloured splinter laid
 * along its back, carried low on three crystal legs. Lilac and pale shards rise behind it like a crest round a glowing
 * core; the splinter jolts back as it launches its shot from the point. A squad of three.
 */
function lancer(): RigDef {
  return {
    move: 'walker',
    scale: SPLINTER.scale,
    stride: SPLINTER.stride,
    walk: { bob: 0.006, sway: 0.01, blend: 6, feet: TRIPOD, duty: TRIPOD_DUTY },
    turn: 10,
    radius: 0.5,
    height: 0.42,
    weapon: 'lance',
    shapes: {
      thigh: crystalThigh(SPLINTER.thigh, 0.017),
      shin: crystalShin(SPLINTER.shin, 0.016),
      body: () => {
        const s = shape();
        s.rock(0.06, SHARD_DEEP, 3, { at: [-0.02, -0.005, 0], detail: 0, rough: 0.2 });
        s.ball(0.026, CORE, { at: [0.0, 0.045, 0], seg: 5, glow: true });
        gem(s, [0.02, 0.02, 0], [-0.2, 0.2, 0], 0.034, LILAC, { tip: 0.4, seg: 5 });
        for (const z of [1, -1]) {
          gem(s, [-0.02, 0.02, z * 0.03], [-0.19, 0.12, z * 0.1], 0.024, SHARD_LIGHT, { tip: 0.4, seg: 4 });
          gem(s, [0.03, 0.02, z * 0.03], [-0.04, 0.13, z * 0.07], 0.02, SHARD_DEEP, { tip: 0.45, seg: 4 });
        }
        return s;
      },
      splinter: () => {
        const s = shape();
        gem(s, [-0.17, 0, 0], [0.33, 0, 0], 0.034, 'team', { base: 0.25, tip: 0.35, seg: 4 });
        gem(s, [-0.06, 0.026, 0], [0.2, 0.026, 0], 0.008, TEAL, { base: 0.2, tip: 0.3, seg: 3, glow: true });
        for (const z of [1, -1]) gem(s, [0.14, 0, z * 0.02], [0.05, 0.005, z * 0.065], 0.012, SHARD_LIGHT, { tip: 0.5, seg: 4 });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'body',
          at: [0, SPLINTER.hipY, 0],
          kids: [{ at: [0, 0.075, 0], rot: [0, 0, 0.06], kids: [{ geo: 'splinter', anim: { k: 'barrel', recoil: 0.07 }, kids: [{ muzzle: true, at: [0.34, 0, 0] }] }] }],
        },
        ...tripodLegs(SPLINTER),
      ],
    },
  };
}

/**
 * Flicker: a sleek crystal flyer, a long flat kite of pale crystal on a team-coloured splinter keel, with swept crystal
 * blade wings tipped in team colour, a glowing core over the keel and a teal under-light. A line of three loose facets,
 * smaller and brighter toward the end and tied by a thread of light, trails behind it and sways as it flies.
 */
function flicker(): RigDef {
  return {
    move: 'air',
    turn: 6,
    radius: 0.55,
    height: 0.25,
    weapon: 'pulse',
    shapes: {
      body: () => {
        const s = shape();
        s.hull([[0.55, 0], [0.0, 0.17], [-0.3, 0], [0.0, -0.17]], 0.05, SHARD, { at: [0, -0.025, 0], bevel: 0.015 });
        s.hull([[0.4, 0], [0.0, 0.12], [-0.2, 0], [0.0, -0.12]], 0.01, TEAL, { at: [0, -0.034, 0], glow: true, bevel: 0 });
        gem(s, [-0.34, 0.02, 0], [0.62, 0.02, 0], 0.055, 'team', { base: 0.2, tip: 0.3, seg: 4 });
        s.ball(0.04, CORE, { at: [0.14, 0.065, 0], seg: 5, glow: true });
        for (const z of [1, -1]) {
          s.hull([[0.16, z * 0.05], [-0.14, z * 0.5], [-0.24, z * 0.46], [-0.12, z * 0.1]], 0.022, SHARD, { at: [0, -0.012, 0], bevel: 0.008 });
          gem(s, [0.18, 0.0, z * 0.04], [-0.15, -0.005, z * 0.52], 0.022, LILAC, { base: 0.1, tip: 0.2, seg: 4 });
          gem(s, [-0.13, 0.0, z * 0.48], [-0.34, -0.01, z * 0.56], 0.018, 'team', { base: 0.2, tip: 0.45, seg: 4 });
        }
        return s;
      },
      tail: () => {
        const s = shape();
        gem(s, [0, 0, 0], [-0.4, 0, 0], 0.006, TEAL, { seg: 3, tip: 0.1, glow: true });
        gem(s, [-0.02, 0, 0], [-0.15, 0, 0], 0.03, SHARD, { base: 0.4, tip: 0.4, seg: 4 });
        gem(s, [-0.2, 0, 0], [-0.3, 0, 0], 0.022, LILAC, { base: 0.4, tip: 0.4, seg: 4 });
        gem(s, [-0.35, 0, 0], [-0.42, 0, 0], 0.016, TEAL, { base: 0.4, tip: 0.4, seg: 4, glow: true });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'body',
          kids: [{ geo: 'tail', at: [-0.36, 0.02, 0], anim: { k: 'flap', axis: 'y', amp: 0.2, rate: 4 } }, { muzzle: true, at: [0.63, 0.02, 0] }],
        },
      ],
    },
  };
}

/**
 * Tumbler: a rough violet geode sphere that rolls, glowing cracks across its shell and a jagged hole broken in its right
 * side, ringed with crystal teeth; inside, a crystal-lined hollow glows violet, and the shards it has gathered stand out
 * of the hole, more the fuller it is. Unloading, the shards tilt back and pour out behind it as the load runs out.
 */
function tumbler(): RigDef {
  const r = 0.44;
  const HOLE = 0.45;
  return {
    move: 'wheeled',
    turn: 4,
    radius: 0.78,
    height: 0.95,
    shapes: {
      shell: () => {
        const s = shape();
        s.add(geodeShell(r, 0.05, 7, HOLE), SHARD_DEEP);
        s.add(geodeShell(r * 0.93, 0.05, 7, HOLE, true), LILAC);
        s.ball(0.1, VIOLET, { seg: 5, glow: true });
        // The hole's rim: crystal teeth all round it, growing out of the broken edge.
        const rho = r * Math.sqrt(1 - HOLE * HOLE);
        for (let i = 0; i < 9; i++) {
          const a = (i / 9) * Math.PI * 2 + 0.2;
          const p: V3 = [rho * 0.9 * Math.cos(a), rho * 0.9 * Math.sin(a), HOLE * r * 0.85];
          const q: V3 = [rho * 1.05 * Math.cos(a), rho * 1.05 * Math.sin(a), HOLE * r + 0.06 + 0.03 * (i % 3)];
          gem(s, p, q, 0.04, i % 3 === 0 ? 'team' : i % 2 ? SHARD_LIGHT : SHARD, { tip: 0.45, seg: 4 });
        }
        crack(s, r * 0.995, -0.3, 0.3, 7, 0.32, 1, TEAL);
        crack(s, r * 0.995, 0.05, 2.6, 6, 0.3, 2, VIOLET);
        crack(s, r * 0.995, -0.5, 4.4, 6, 0.3, 3, TEAL);
        return s;
      },
      shards: () => {
        const s = shape();
        const spikes: [V3, V3, Paint][] = [
          [[0, -0.05, 0.1], [0.02, 0.1, 0.5], 'team'],
          [[0.06, -0.02, 0.1], [0.2, 0.12, 0.42], SHARD_LIGHT],
          [[-0.06, -0.02, 0.1], [-0.18, 0.16, 0.44], LILAC],
          [[0.02, 0.02, 0.1], [0.07, 0.28, 0.36], 'team'],
          [[-0.04, -0.06, 0.1], [-0.12, -0.06, 0.46], SHARD],
          [[0.05, -0.07, 0.1], [0.18, -0.04, 0.4], TEAL],
        ];
        for (const [a, b, p] of spikes) gem(s, a, b, 0.045, p, { tip: 0.35, seg: 5, glow: p === TEAL });
        return s;
      },
    },
    root: {
      kids: [
        { geo: 'shell', at: [0, r, 0], anim: { k: 'wheel', r } },
        {
          anim: { k: 'body' },
          at: [0, r, 0],
          kids: [{ anim: { k: 'tip', pivot: [0, -0.05, 0], max: 0.75 }, kids: [{ geo: 'shards', anim: { k: 'cargo', pivot: [0, 0, 0.12] } }] }],
        },
      ],
    },
  };
}

/** The Geode's shell radius and the radius of its face's visor, which stays clear of everything on the rolling shell. */
const GEODE_R = 0.47;
const GEODE_VISOR = GEODE_R * 1.1;

/**
 * Geode: a large rolling geode, its faceted violet shell banded in team colour and pale crystal, split by glowing teal
 * and violet cracks, with a polished agate window of nested bands on each flank. Over its front rides a crystal visor
 * that does not roll: a team-rimmed cap with a glowing violet crater bristling with crystal spikes round a long
 * team-coloured one that fires, turned toward the way it goes or its target. The visor sits just outside the shell, so
 * nothing on the shell ever passes through it.
 */
function geode(): RigDef {
  const r = GEODE_R;
  const V = GEODE_VISOR;
  return {
    move: 'wheeled',
    turn: 3,
    radius: 0.8,
    height: 1.0,
    weapon: 'pulse',
    shapes: {
      shell: () => {
        const s = shape();
        s.add(geodeShell(r, 0.04, 11), SHARD_DEEP);
        for (const z of [1, -1]) {
          s.ring(r * 0.93, 0.028, 'team', { at: [0, 0, z * 0.17], rot: [Math.PI / 2, 0, 0], seg: 12 });
          s.ring(0.35, 0.022, SHARD_LIGHT, { at: [0, 0, z * 0.31], rot: [Math.PI / 2, 0, 0], seg: 12 });
          // The agate window: nested bands, pale to violet to the glowing heart.
          const band = (rad: number, paint: Paint, dz: number, glow = false): void => {
            s.cyl(rad, 0.04, paint, { at: [0, 0, z * (r - 0.07 + dz)], rot: [Math.PI / 2, 0, 0], seg: 8, glow });
          };
          band(0.2, SHARD_LIGHT, 0);
          band(0.145, LILAC, 0.012);
          band(0.09, VIOLET, 0.024, true);
          band(0.04, CORE, 0.036, true);
        }
        // Glowing cracks across the tread, so its roll shows.
        crack(s, r * 0.995, -0.05, 0.2, 6, 0.3, 4, TEAL);
        crack(s, r * 0.995, 0.1, 2.3, 6, 0.3, 5, VIOLET);
        crack(s, r * 0.995, -0.1, 4.3, 6, 0.3, 6, TEAL);
        return s;
      },
      face: () => {
        const s = shape();
        // The visor: a cap of crystal over the front of the shell, its axis ahead.
        const CAP = 0.68;
        s.add(new THREE.SphereGeometry(V, 9, 4, 0, Math.PI * 2, 0, CAP).rotateZ(-Math.PI / 2), SHARD);
        s.ring(V * Math.sin(CAP), 0.026, 'team', { at: [V * Math.cos(CAP) + 0.01, 0, 0], rot: [0, 0, Math.PI / 2], seg: 9 });
        // The crater in its middle, lit violet, and its spikes.
        const cx = Math.sqrt(V * V - 0.19 * 0.19);
        s.ring(0.19, 0.035, LILAC, { at: [cx + 0.01, 0, 0], rot: [0, 0, Math.PI / 2], seg: 9 });
        s.cyl(0.165, 0.02, VIOLET, { at: [cx + 0.02, 0, 0], rot: [0, 0, Math.PI / 2], seg: 9, glow: true });
        gem(s, [cx - 0.02, 0, 0], [0.9, 0, 0], 0.065, 'team', { tip: 0.3, seg: 6 });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.3;
          const y = Math.sin(a) * 0.11;
          const z = Math.cos(a) * 0.11;
          gem(s, [cx - 0.01, y, z], [cx + 0.2 + 0.04 * (i % 2), y * 1.8, z * 1.8], 0.036, i % 2 ? SHARD_LIGHT : LILAC, { tip: 0.4, seg: 5 });
        }
        return s;
      },
    },
    root: {
      kids: [
        { geo: 'shell', at: [0, r, 0], anim: { k: 'wheel', r } },
        { anim: { k: 'body' }, at: [0, r, 0], kids: [{ anim: { k: 'turret' }, geo: 'face', kids: [{ muzzle: true, at: [0.92, 0, 0] }] }] },
      ],
    },
  };
}

const LENS: LegSpec = { hipY: 0.62, hipR: 0.13, footR: 0.52, thigh: 0.36, shin: 0.62, stride: 0.9, lift: 0.12 };

/**
 * Lens Array: a tripod of long crystal legs, each planting its point and stepping in turn, carrying a hub with a turning
 * yoke; the yoke holds a large round lens, a team-coloured rim round clear crystal with a glowing centre, which tilts up
 * toward its target to fire.
 */
function lens(): RigDef {
  const PIVOT = 0.4;
  return {
    move: 'walker',
    torso: true,
    stride: LENS.stride,
    walk: { bob: 0.015, sway: 0.03, blend: 3, feet: TRIPOD, duty: TRIPOD_DUTY },
    turn: 3,
    radius: 0.8,
    height: 1.3,
    weapon: 'howitzer',
    shapes: {
      thigh: crystalThigh(LENS.thigh, 0.05),
      shin: crystalShin(LENS.shin, 0.045),
      hub: () => {
        const s = shape();
        s.rock(0.15, SHARD_DEEP, 13, { detail: 0, rough: 0.25 });
        gem(s, [0, 0, 0], [0, -0.24, 0], 0.08, LILAC, { tip: 0.5, seg: 5 });
        s.ball(0.04, TEAL, { at: [0.13, 0.0, 0], seg: 5, glow: true });
        return s;
      },
      yoke: () => {
        const s = shape();
        s.cyl(0.12, 0.06, SHARD_DEEP, { at: [0, 0.12, 0], seg: 6 });
        for (const z of [1, -1]) {
          gem(s, [0, 0.12, z * 0.08], [0, PIVOT, z * 0.36], 0.034, SHARD, { base: 0.1, tip: 0.1, seg: 4 });
          s.rock(0.045, LILAC, 4, { at: [0, PIVOT, z * 0.36], detail: 0 });
        }
        return s;
      },
      lens: () => {
        const s = shape();
        // The lens itself, its axis along X: thick in the middle, thin at the rim.
        s.lathe([[0, -0.06], [0.18, -0.048], [0.31, -0.012], [0.31, 0.012], [0.18, 0.048], [0, 0.06]], SHARD_LIGHT, { rot: [0, 0, -Math.PI / 2], seg: 10 });
        s.cyl(0.14, 0.13, CORE, { rot: [0, 0, Math.PI / 2], seg: 10, glow: true });
        s.ring(0.235, 0.01, VIOLET, { at: [0.035, 0, 0], rot: [0, 0, Math.PI / 2], seg: 14, glow: true });
        s.ring(0.32, 0.03, 'team', { rot: [0, 0, Math.PI / 2], seg: 10 });
        for (const z of [1, -1]) gem(s, [0, 0, z * 0.3], [0, 0, z * 0.35], 0.03, SHARD_DEEP, { seg: 5, tip: 0 });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'hub',
          at: [0, LENS.hipY, 0],
          kids: [{ anim: { k: 'turret' }, geo: 'yoke', kids: [{ geo: 'lens', at: [0, PIVOT, 0], anim: { k: 'elev', lo: 0.15, hi: 0.75 }, kids: [{ muzzle: true, at: [0.08, 0, 0] }] }] }],
        },
        ...tripodLegs(LENS),
      ],
    },
  };
}

/**
 * Choir: a ring of slender crystal pipes, pale, lilac and team-coloured and of differing lengths, each with a teal light
 * at its mouth, floating round a bright pulsing core held in lilac points; the ring turns slowly one way and a violet halo
 * round the core the other.
 */
function choir(): RigDef {
  const H = 0.36;
  const RING = 0.4;
  return {
    move: 'hover',
    turn: 4,
    radius: 0.7,
    height: 0.82,
    shapes: {
      core: () => {
        const s = shape();
        s.ball(0.1, CORE, { seg: 6, glow: true });
        gem(s, [0, 0.06, 0], [0, 0.26, 0], 0.05, LILAC, { tip: 0.5, seg: 4 });
        gem(s, [0, -0.06, 0], [0, -0.24, 0], 0.05, LILAC, { tip: 0.5, seg: 4 });
        return s;
      },
      halo: () => {
        const s = shape();
        s.ring(0.18, 0.01, VIOLET, { rot: [0.4, 0, 0], seg: 14, glow: true });
        return s;
      },
      pipes: () => {
        const s = shape();
        const n = 7;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          const len = [0.6, 0.46, 0.54, 0.42, 0.58, 0.48, 0.52][i]!;
          const x = Math.cos(a) * RING;
          const z = Math.sin(a) * RING;
          const paint: Paint = i % 3 === 0 ? 'team' : i % 3 === 1 ? SHARD : SHARD_LIGHT;
          gem(s, [x, -0.26, z], [x, -0.26 + len, z], 0.042, paint, { base: 0.08, tip: 0.12, seg: 6 });
          s.ball(0.022, TEAL, { at: [x * 0.92, -0.26 + len * 0.82, z * 0.92], seg: 4, glow: true });
          // A spoke of light from the core to each pipe, so the ring is held, not loose.
          s.strut([Math.cos(a) * 0.1, -0.02, Math.sin(a) * 0.1], [x * 0.92, -0.05, z * 0.92], 0.006, TEAL, { seg: 3, glow: true });
        }
        s.ring(RING, 0.016, SHARD_DEEP, { at: [0, -0.16, 0], seg: 14 });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          at: [0, H, 0],
          kids: [
            { geo: 'core', anim: { k: 'breathe', amp: 0.08, rate: 2.4 } },
            { geo: 'halo', anim: { k: 'spin', axis: 'y', rate: -1.3 } },
            { geo: 'pipes', anim: { k: 'spin', axis: 'y', rate: 0.5 } },
          ],
        },
      ],
    },
  };
}

const MONO: LegSpec = { hipY: 0.5, hipR: 0.2, footR: 0.62, thigh: 0.34, shin: 0.52, stride: 1.0, lift: 0.1 };

/**
 * Monolith: a great jagged shard of pale crystal, leaning forward, with lilac, pale and team-coloured shards breaking
 * out of its flanks and back, set on a rough base that strides on three crystal legs. A team-coloured prism juts from
 * its face out of a glowing violet socket; the shard turns on its base to aim, so it fires on the move.
 */
function monolith(): RigDef {
  const EYE = 0.62;
  return {
    move: 'walker',
    torso: true,
    stride: MONO.stride,
    walk: { bob: 0.015, sway: 0.03, blend: 3, feet: TRIPOD, duty: TRIPOD_DUTY },
    turn: 2.5,
    radius: 0.9,
    height: 1.85,
    weapon: 'pulse',
    shapes: {
      thigh: crystalThigh(MONO.thigh, 0.08),
      shin: crystalShin(MONO.shin, 0.075),
      base: () => {
        const s = shape();
        s.rock(0.26, SHARD_DEEP, 21, { detail: 0, rough: 0.2 });
        gem(s, [0, -0.05, 0], [0, -0.3, 0], 0.11, LILAC, { tip: 0.6, seg: 5 });
        return s;
      },
      shard: () => {
        const s = shape();
        gem(s, [-0.1, 0, 0], [0.22, 1.32, 0], 0.22, SHARD, { tip: 0.38, taper: 0.8, seg: 5 });
        gem(s, [-0.08, 0.1, 0.1], [-0.3, 0.98, 0.34], 0.11, LILAC, { tip: 0.4, seg: 5 });
        gem(s, [-0.05, 0.08, -0.12], [-0.22, 0.82, -0.36], 0.1, SHARD_DEEP, { tip: 0.4, seg: 5 });
        gem(s, [-0.14, 0.05, 0], [-0.46, 0.62, 0.02], 0.09, 'team', { tip: 0.45, seg: 5 });
        gem(s, [0.04, 0.3, 0.14], [0.16, 0.74, 0.34], 0.065, 'team', { tip: 0.45, seg: 5 });
        gem(s, [0.04, 0.3, -0.14], [0.1, 0.62, -0.32], 0.055, SHARD_LIGHT, { tip: 0.45, seg: 5 });
        // The prism in its face, in a glowing socket, with a teal vein of light below it.
        s.cyl(0.1, 0.07, VIOLET, { at: [0.2, EYE, 0], rot: [0, 0, Math.PI / 2], seg: 6, glow: true });
        gem(s, [0.1, EYE, 0], [0.56, EYE, 0], 0.085, 'team', { tip: 0.3, seg: 6 });
        gem(s, [0.17, 0.12, 0], [0.235, EYE - 0.1, 0], 0.014, TEAL, { base: 0.2, tip: 0.2, seg: 3, glow: true });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'base',
          at: [0, MONO.hipY, 0],
          kids: [{ geo: 'shard', at: [0, 0.08, 0], anim: { k: 'turret' }, kids: [{ muzzle: true, at: [0.58, EYE, 0] }] }],
        },
        ...tripodLegs(MONO),
      ],
    },
  };
}

const HEART: LegSpec = { hipY: 1.0, hipR: 0.45, footR: 1.1, thigh: 0.62, shin: 1.05, stride: 1.5, lift: 0.18, scale: 1.15 };

/**
 * Heartstone, the hero: a colossus of great jagged shards. A hulking rough base bristles with towering crystals swept up
 * and back like a crest, pale, lilac and team-coloured; in front, under a team-coloured horn and between two crystal
 * tusks, its heart-shaped core glows white in a violet halo, caged by lilac ribs, and slowly pulses; it fires from the
 * heart. It strides on three great crystal legs.
 */
function heartstone(): RigDef {
  return {
    move: 'walker',
    stride: HEART.stride,
    scale: HEART.scale,
    walk: { bob: 0.025, sway: 0.04, blend: 3.5, feet: TRIPOD, duty: TRIPOD_DUTY },
    turn: 2,
    radius: 1.1,
    height: 2.8,
    weapon: 'pulse',
    shapes: {
      thigh: crystalThigh(HEART.thigh, 0.19),
      shin: crystalShin(HEART.shin, 0.18),
      body: () => {
        const s = shape();
        s.rock(0.55, SHARD_DEEP, 19, { scale: [1.3, 1, 1.15], rough: 0.25, detail: 0 });
        gem(s, [0, -0.15, 0], [0, -0.6, 0], 0.22, LILAC, { tip: 0.6, seg: 5 });
        const great: [V3, V3, number, Paint][] = [
          [[0.2, 0.1, 0], [-0.1, 1.95, 0], 0.27, SHARD],
          [[-0.2, 0.1, 0], [-0.75, 1.55, 0], 0.22, LILAC],
          [[-0.5, 0.05, 0], [-1.15, 0.95, 0], 0.16, SHARD_LIGHT],
          [[0.05, 0.1, 0.3], [-0.25, 1.4, 0.85], 0.2, 'team'],
          [[0.05, 0.1, -0.3], [-0.25, 1.4, -0.85], 0.2, 'team'],
          [[-0.4, 0.05, 0.25], [-0.85, 0.9, 0.75], 0.14, SHARD_DEEP],
          [[-0.4, 0.05, -0.25], [-0.85, 0.9, -0.75], 0.14, SHARD_DEEP],
          [[0.35, 0.2, 0.22], [0.5, 1.05, 0.58], 0.12, LILAC],
          [[0.35, 0.2, -0.22], [0.5, 1.05, -0.58], 0.12, LILAC],
        ];
        for (const [a, b, r, p] of great) gem(s, a, b, r, p, { tip: 0.24, seg: 5 });
        for (const [x, z] of [[0.2, 0.32], [0.2, -0.32], [-0.35, 0.14], [-0.35, -0.14]] as const) gem(s, [x, 0.15, z], [x * 1.3, 0.62, z * 1.3], 0.035, TEAL, { tip: 0.3, seg: 3, glow: true });
        // The horn over the heart, the tusks either side of it and the ribs that cage it.
        gem(s, [0.45, 0.32, 0], [1.3, 0.58, 0], 0.15, 'team', { tip: 0.4, seg: 5 });
        for (const z of [1, -1]) {
          gem(s, [0.6, -0.05, z * 0.34], [1.38, -0.45, z * 0.46], 0.1, SHARD_LIGHT, { tip: 0.45, seg: 5 });
          gem(s, [0.6, 0.32, z * 0.3], [1.02, -0.22, z * 0.36], 0.04, LILAC, { tip: 0.3, seg: 4 });
        }
        return s;
      },
      heart: () => {
        const s = shape();
        // A heart, seen from the front: two lobes over a point.
        for (const z of [1, -1]) s.ball(0.15, CORE, { at: [0, 0.08, z * 0.1], seg: 6, glow: true });
        s.cone(0.2, 0.3, CORE, { at: [0, -0.11, 0], rot: [Math.PI, 0, 0], seg: 6, glow: true, scale: [0.75, 1, 1.1] });
        s.ring(0.33, 0.016, VIOLET, { rot: [0, 0, Math.PI / 2], seg: 14, glow: true });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'body',
          at: [0, HEART.hipY, 0],
          kids: [{ geo: 'heart', at: [0.95, 0, 0], anim: { k: 'breathe', amp: 0.1, rate: 2.5 } }, { muzzle: true, at: [1.18, 0, 0] }],
        },
        ...tripodLegs(HEART),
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
