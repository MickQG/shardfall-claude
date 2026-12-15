import * as THREE from 'three';
import { hash3, Shape, type Paint, type V3 } from './kit';
import { crystalRigs, type RigDef, type RigNode } from './rig';
import { CORE, LILAC, PINK, SHARD, SHARD_DARK, SHARD_DEEP, SHARD_LIGHT, SHELL, SHELL_DARK, TEAL, VIOLET } from './shardbornPalette';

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
 *   facets, satin (matte, not glossy), slightly transparent, each facet glowing faintly in its own colour (brighter colours glow more). Do
 *   not set `organic` or `style` yourself. Facets: prefer few-sided pieces (`seg` 3 to 6, `rock` with `detail: 0`), which
 *   read as cut crystal; round, many-sided pieces look like glass beads.
 * - Colours: paint the crystal with the palette's unit colours, teal shards (SHARD, SHARD_LIGHT) dominant with deep
 *   violet bases (SHARD_DEEP), violet accents (LILAC, VIOLET), pink crystal (PINK) and deep-teal rolling shells (SHELL),
 *   and the BRIGHTEST facets with `'team'` (the owner's colour,
 *   owner 0 blue in the mockup), so team colour reads in the brightest facets (SHB-2). `glow: true` pieces are drawn
 *   unlit and bloom: cores, hearts and lens centres.
 * - Movement (`move`): 'hover' floats and banks (Shardling, Tumbler: the rig holds it off the ground); 'air' flies (Flicker, Choir: the origin is the body's
 *   middle, lifted by the renderer); 'wheeled' with a `{ k: 'wheel', r }` node,
 *   which turns about its Z axis by the distance travelled over `r`, rolls (Geode: there is no rolling
 *   locomotion, so the shell is a wheel of its own radius); 'walker' walks (Splinter, Lens Array, Monolith, Heartstone),
 *   every one on three planted `stalk` legs a third of a circle apart (`tripodLegs`). `stride` is tiles per gait cycle, `turn` the hull's turn rate (rad/s). Other
 *   useful anims: `body` (takes pitch, roll and bob: put the hull under one), `turret` (turns toward the aim), `aim` or
 *   `elev` (pitch a gun or a lens), `spin` (turning prisms), `flap` (beating wings), `breathe` (a pulsing core), `cargo` (shards shown
 *   with the load; `grow` grows a crystal out of its base) and `tip` (unloading).
 * - Weapons: armed units need at least one `{ muzzle: true }` node where the shot leaves, its +X along the shot; `weapon`
 *   picks the shot's look (`WeaponLook` in rig.ts, drawn by fx3d.ts): every Shardborn beam is 'prism' (pink), the Lens
 *   Array's laser 'lensBeam', the Shardling's small dull chips 'shardlets', the Splinter's flying shards 'shards' and the Heartstone's massive beam 'heartBeam' (LSR-3). A weapon with a `salvo` fires that many shots a
 *   gap apart, cycling through the muzzles (the Monolith's three spikes). Every beam (prism, lensBeam) also has a `charge`,
 *   `chargeSize` and `chargeLength`: a small glow gathers at its muzzle before each shot (SHB-45; `BEAM_CHARGE`).
 *   The Choir fires quick pink laser pulses from its emitter crystal ('crystalPulse', SHB-49); the Tumbler has no weapon (it gathers shards).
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

const CRACK_RAY = new THREE.Raycaster();
const CRACK_O = new THREE.Vector3();
const CRACK_D = new THREE.Vector3();
/** How finely a crack follows its shell's facets: sub-steps per jagged step. */
const CRACK_SUB = 4;
/** A crack's thickness, and how far it stands off the facet under it, so it lies on the shell without sinking into it. */
const CRACK_R = 0.011;
const CRACK_LIFT = 0.006;

/**
 * A glowing crack wandering over a rough `shell` (a `geodeShell`) about the Z axis: it starts at latitude `lat` (radians
 * from the XY plane toward +Z) and longitude `lon` (about Z) and runs `steps` jagged steps of `dLon`, zigzagging in
 * latitude. Every point is found on the shell's own facets (a ray out from the centre) and the crack is drawn just off
 * them in fine pieces, so it lies on the surface all along instead of sinking into some facets and floating over others.
 * Cracks are bright crystal, not `glow` pieces: the unlit glow pieces are drawn before the see-through crystal, so cracks
 * on the far side of a shell would show through it as faint streaks; lit, the shell in front hides them.
 */
function crack(s: Shape, shell: THREE.Mesh, lat: number, lon: number, steps: number, dLon: number, seed: number, paint: number): void {
  const onShell = (la: number, lo: number): V3 | null => {
    CRACK_D.set(Math.cos(la) * Math.cos(lo), Math.cos(la) * Math.sin(lo), Math.sin(la));
    CRACK_RAY.set(CRACK_O.set(0, 0, 0), CRACK_D);
    const hit = CRACK_RAY.intersectObject(shell, false)[0];
    if (!hit?.face) return null;
    const p = hit.point.addScaledVector(hit.face.normal, CRACK_LIFT + CRACK_R);
    return [p.x, p.y, p.z];
  };
  let p = onShell(lat, lon);
  for (let i = 0; i < steps; i++) {
    const dLat = (hash3(seed, i, 3) - 0.5) * 0.5;
    for (let j = 1; j <= CRACK_SUB; j++) {
      const q = onShell(lat + (dLat * j) / CRACK_SUB, lon + (dLon * j) / CRACK_SUB);
      if (p && q) s.strut(p, q, CRACK_R, paint, { seg: 3 });
      p = q;
    }
    lat += dLat;
    lon += dLon;
  }
}

/** A shell mesh to find crack points on (raycasting only; never drawn). */
function shellMesh(g: THREE.BufferGeometry): THREE.Mesh {
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  m.updateMatrixWorld(true);
  return m;
}

/** How a crystal leg's joints are shaped; the defaults suit thin legs, a heavy leg needs its joints kept clear (AIM-2). */
interface KneeOpts {
  /** The hip knot's radius, in beam radii. */
  hip?: number;
  /** How far along the thigh its beam runs before the knee knot takes over, 0..1. */
  beam?: number;
  /** How rough the hip and knee knots are, and how finely faceted (rounder knots turn in their sockets without catching). */
  rough?: number;
  detail?: number;
  /** Where the shin's team band starts, as a fraction of the shin below the knee. */
  band?: number;
  /** Dark violet and dark teal crystal, the Monolith's tones, instead of the light ones (the Splinter). */
  dark?: boolean;
}

/** A crystal thigh along +X from the hip to the knee, `len` long, for a planted (`stalk`) leg. */
function crystalThigh(len: number, r: number, k: KneeOpts = {}): () => Shape {
  return () => {
    const s = shape();
    const deep = k.dark ? SHARD_DARK : SHARD_DEEP;
    const lilac = k.dark ? SHELL_DARK : LILAC;
    s.rock(r * (k.hip ?? 1.5), deep, 5, { detail: k.detail ?? 0, rough: k.rough ?? 0.2 });
    gem(s, [0, 0, 0], [len * (k.beam ?? 1), 0, 0], r, deep, { base: 0.12, tip: 0.12, seg: 5 });
    gem(s, [len * 0.2, r * 0.5, 0], [len * 0.75, r * 0.5, 0], r * 0.55, lilac, { base: 0.25, tip: 0.25, seg: 4, shadow: false });
    s.rock(r * 1.25, lilac, 9, { at: [len, 0, 0], detail: k.detail ?? 0, rough: k.rough ?? 0.2 });
    s.ball(r * 0.5, TEAL, { at: [len, r * 1.05, 0], seg: 4, glow: true });
    return s;
  };
}

/** A crystal shin along +X from the knee to the point it stands on, `len` long, with a team-coloured band near the knee. */
function crystalShin(len: number, r: number, k: KneeOpts = {}): () => Shape {
  return () => {
    const s = shape();
    gem(s, [0, 0, 0], [len, 0, 0], r, k.dark ? SHELL_DARK : SHARD, { base: 0.05, tip: 0.3, taper: 0.75, seg: 5 });
    const b = k.band ?? 0.1;
    gem(s, [len * b, 0, 0], [len * (b + 0.3), 0, 0], r * 1.2, 'team', { base: 0.3, tip: 0.3, seg: 5 });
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
 * turn round it. Short facets behind the core balance it. Fires volleys of three small, dull crystal chips (the
 * `shardlets` look) from the longest prism's tip, one after another. A squad of three.
 */
function shardling(): RigDef {
  const H = 0.3;
  return {
    move: 'hover',
    scale: 1.25,
    turn: 10,
    radius: 0.5,
    height: 0.4,
    weapon: 'shardlets',
    shapes: {
      core: () => {
        const s = shape();
        s.ball(0.056, CORE, { seg: 5, glow: true });
        s.ring(0.075, 0.008, VIOLET, { at: [-0.015, 0, 0], rot: [0, 0, Math.PI / 2], seg: 10, glow: true });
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
 * along its back, carried low on three crystal legs. Its shell is dark violet and dark teal crystal, the Monolith's tones
 * (owner, 2026-12-05: told apart from the light teal Shardling at a glance), and dark shards rise behind it like a crest
 * round a glowing core. It flings volleys of three real crystal shards (the `shards` look) from the splinter's point, the splinter
 * jolting back with each. A squad of three.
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
    weapon: 'shards',
    shapes: {
      thigh: crystalThigh(SPLINTER.thigh, 0.017, { dark: true }),
      shin: crystalShin(SPLINTER.shin, 0.016, { dark: true }),
      body: () => {
        const s = shape();
        s.rock(0.06, SHARD_DARK, 3, { at: [-0.02, -0.005, 0], detail: 0, rough: 0.2 });
        s.ball(0.026, PINK, { at: [0.0, 0.045, 0], seg: 5, glow: true });
        gem(s, [0.02, 0.02, 0], [-0.2, 0.2, 0], 0.034, SHELL_DARK, { tip: 0.4, seg: 5 });
        for (const z of [1, -1]) {
          gem(s, [-0.02, 0.02, z * 0.03], [-0.19, 0.12, z * 0.1], 0.024, SHARD_DARK, { tip: 0.4, seg: 4 });
          gem(s, [0.03, 0.02, z * 0.03], [-0.04, 0.13, z * 0.07], 0.02, SHELL_DARK, { tip: 0.45, seg: 4 });
        }
        return s;
      },
      splinter: () => {
        const s = shape();
        gem(s, [-0.17, 0, 0], [0.33, 0, 0], 0.034, 'team', { base: 0.25, tip: 0.35, seg: 4 });
        gem(s, [-0.06, 0.026, 0], [0.2, 0.026, 0], 0.008, PINK, { base: 0.2, tip: 0.3, seg: 3, glow: true });
        for (const z of [1, -1]) gem(s, [0.14, 0, z * 0.02], [0.05, 0.005, z * 0.065], 0.012, SHELL_DARK, { tip: 0.5, seg: 4 });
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

/** The Tumbler's geode (SHB-2): how high its lowest point floats, its shell's radius, and its shell's middle. */
export const TUMBLER_FLOAT = 0.2;
const TUMBLER_R = 0.28;
const TUMBLER_MID = TUMBLER_FLOAT + TUMBLER_R;
/** How far up the shell (a fraction of its radius) the opening in its top begins. */
const TUMBLER_HOLE = 0.3;

/**
 * The crystals a Tumbler grows as it mines, in the order they sprout: [shape, base, lean (radians from upright), heading
 * (radians about Y from ahead), load range over which it grows]. The first sprout in the shell's opening, later ones
 * crowd round them and break out through its flanks, the tallest last; unloading, they shrink away in reverse.
 */
const TUMBLER_XTALS: readonly (readonly [string, V3, number, number, readonly [number, number]])[] = [
  ['xtalShort', [0.03, 0.5, 0.01], 0.15, 0.4, [0, 0.2]],
  ['xtalShort', [-0.07, 0.5, 0.07], 0.4, 2.4, [0.04, 0.24]],
  ['xtalShort', [0.06, 0.5, -0.08], 0.4, -1.1, [0.08, 0.28]],
  ['xtalMid', [-0.05, 0.5, -0.05], 0.25, 3.6, [0.14, 0.4]],
  ['xtalLilac', [0.11, 0.5, 0.06], 0.45, 0.5, [0.2, 0.46]],
  ['xtalMid', [-0.12, 0.5, -0.1], 0.5, 3.9, [0.26, 0.52]],
  ['xtalTall', [0, 0.48, 0], 0.05, 0, [0.32, 0.68]],
  ['xtalLilac', [-0.09, 0.5, 0.12], 0.5, 2.1, [0.4, 0.7]],
  ['xtalMid', [0.2, 0.5, -0.08], 0.85, -0.35, [0.48, 0.78]],
  ['xtalShort', [-0.19, 0.5, 0.13], 0.95, 2.5, [0.54, 0.82]],
  ['xtalMid', [-0.06, 0.5, -0.21], 0.9, -1.7, [0.6, 0.86]],
  ['xtalTall', [0.09, 0.5, 0.11], 0.35, 0.9, [0.68, 0.94]],
  ['xtalLilac', [0.13, 0.48, 0.19], 0.95, 1.0, [0.74, 1]],
  ['xtalMid', [-0.13, 0.5, 0.0], 0.4, 3.1, [0.8, 1]],
];

/**
 * Tumbler: a floating geode, hovering a little off the ground over a soft teal glow. Its shell is the Geode's: rough,
 * faceted deep-teal crystal split by glowing cracks and pitted with cavities of pink crystal, broken open on top, where
 * deep violet and pink crystal lines it. As it mines, crystals grow up out of the opening, rising and multiplying, and
 * at last break out through its flanks, as many and as tall as its load; team-coloured ones stand tallest. Unloading at
 * the Root Spire, it backs onto the intake and tilts back, and its crystals shrink away into it as it empties.
 */
function tumbler(): RigDef {
  const R = TUMBLER_R;
  const xtal = (len: number, r: number, paint: Paint) => (): Shape => gem(shape(), [0, 0, 0], [0, len, 0], r, paint, { base: 0.08, tip: 0.3, taper: 0.85, seg: 5 });
  return {
    move: 'hover',
    turn: 5,
    radius: 0.7,
    height: 1.0,
    shapes: {
      // The geode shell, in its own frame with Z up (the node turns it upright): open on top, lined inside.
      shell: () => {
        const s = shape();
        const outer = geodeShell(R, 0.07, 23, TUMBLER_HOLE);
        s.add(outer, SHELL);
        s.add(geodeShell(R * 0.94, 0.05, 24, TUMBLER_HOLE, true), SHARD_DEEP);
        // The bed of the opening: deep violet crystal, pink glowing up through its middle.
        s.ball(R * 0.75, SHARD_DEEP, { at: [0, 0, R * 0.05], scale: [1, 1, 0.3], seg: 5 });
        s.ball(R * 0.3, PINK, { at: [0, 0, R * 0.12], scale: [1, 1, 0.4], seg: 5 });
        const pits: [number, number][] = [[0.1, 0.5], [-0.3, 1.7], [0.2, 2.8], [-0.5, 3.9], [0.05, 5.0], [-0.75, 0.9], [-0.7, 3.0], [-0.2, 5.7]];
        pits.forEach(([la, lo], i) => cavity(s, R, la, lo, 50 + i, i % 3 === 0));
        const m = shellMesh(outer);
        crack(s, m, -0.1, 0.2, 5, 0.32, 8, TEAL);
        crack(s, m, 0.05, 2.2, 5, 0.32, 9, VIOLET);
        crack(s, m, -0.35, 4.3, 5, 0.32, 10, TEAL);
        // Jagged teeth of crystal round the opening's rim, team-coloured in turn.
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2 + 0.2;
          const c = Math.cos(a) * R * 0.8;
          const sn = Math.sin(a) * R * 0.8;
          gem(s, [c * 1.05, sn * 1.05, R * 0.2], [c * 1.15, sn * 1.15, R * (0.5 + 0.08 * (i % 2))], 0.035, i % 3 === 0 ? 'team' : i % 2 ? SHARD_LIGHT : SHARD_DEEP, { tip: 0.5, seg: 4 });
        }
        return s;
      },
      // The soft glow it floats on, well below the shell so the shell clears it as it tilts to unload.
      under: () => {
        const s = shape();
        s.ball(0.1, TEAL, { at: [0, TUMBLER_FLOAT - 0.065, 0], scale: [1, 0.25, 1], seg: 6, glow: true });
        return s;
      },
      xtalTall: xtal(0.62, 0.075, 'team'),
      xtalMid: xtal(0.44, 0.062, SHARD_LIGHT),
      xtalShort: xtal(0.3, 0.052, SHARD),
      xtalLilac: xtal(0.38, 0.05, LILAC),
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          kids: [
            {
              // Unloading, the whole geode tilts back about its lowest point over the intake as its crystals shrink.
              anim: { k: 'tip', pivot: [0, TUMBLER_FLOAT, 0], max: 0.35 },
              kids: [
                { geo: 'shell', at: [0, TUMBLER_MID, 0], rot: [-Math.PI / 2, 0, 0] },
                ...TUMBLER_XTALS.map(([geo, at, lean, head, grow]): RigNode => ({
                  geo,
                  at,
                  rot: [lean * Math.sin(head), 0, -lean * Math.cos(head)],
                  anim: { k: 'cargo', grow },
                })),
              ],
            },
            { geo: 'under', anim: { k: 'breathe', amp: 0.12, rate: 2.4 } },
          ],
        },
      ],
    },
  };
}

/** The Geode's shell radius and the radius of its face's visor, which stays clear of everything on the rolling shell. */
const GEODE_R = 0.47;
const GEODE_VISOR = GEODE_R * 1.1;

/**
 * A cavity in a geode shell of radius `r` in direction (`lat`, `lon`) about the Z axis: a dent of deep violet crystal
 * with pink crystal glowing in it, kept within 1.03 of the radius so nothing on the rolling shell reaches the visor.
 */
function cavity(s: Shape, r: number, lat: number, lon: number, seed: number, team: boolean): void {
  const d = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.cos(lat) * Math.sin(lon), Math.sin(lat));
  const at = (k: number): V3 => [d.x * r * k, d.y * r * k, d.z * r * k];
  s.rock(0.06, SHARD_DEEP, seed, { at: at(0.92), detail: 0, rough: 0.2 });
  s.ball(0.05, PINK, { at: at(0.94), seg: 4 });
  // Two small pink crystals growing in the cavity, leaning a little apart.
  const t = new THREE.Vector3(-d.y, d.x, 0).normalize().multiplyScalar(0.03);
  for (const k of [1, -1]) gem(s, at(0.9), [d.x * r * 1.03 + t.x * k, d.y * r * 1.03 + t.y * k, d.z * r * 1.03], 0.02, team && k > 0 ? 'team' : PINK, { tip: 0.4, seg: 4 });
}

/**
 * Geode: a large rolling geode, its faceted deep-teal shell split by glowing teal and violet cracks and pitted with small
 * dents and cavities where pink crystal glows inside; nothing rings or bands its outside. Over its front rides a crystal
 * cap that does not roll, its open face: a pink-lit crater bristling with crystal spikes round a long team-coloured one
 * that fires pink prism beams, turned toward the way it goes or its target. The cap sits just outside the shell, so
 * nothing on the rolling shell ever passes through it.
 */
function geode(): RigDef {
  const r = GEODE_R;
  const V = GEODE_VISOR;
  return {
    move: 'wheeled',
    turn: 5,
    radius: 0.8,
    height: 1.0,
    weapon: 'prism',
    ...beamCharge(BEAM_CHARGE.geode),
    shapes: {
      shell: () => {
        const s = shape();
        const outer = geodeShell(r, 0.04, 11);
        s.add(outer, SHELL);
        const pits: [number, number][] = [[0.2, 0.4], [-0.35, 1.5], [0.55, 2.4], [-0.1, 3.3], [0.35, 4.2], [-0.55, 5.0], [0.85, 1.0], [-0.85, 3.8], [0.9, 4.6], [-0.8, 0.2]];
        pits.forEach(([la, lo], i) => cavity(s, r, la, lo, 30 + i, i % 3 === 0));
        const m = shellMesh(outer);
        crack(s, m, -0.05, 0.9, 6, 0.3, 4, TEAL);
        crack(s, m, 0.15, 2.8, 6, 0.3, 5, VIOLET);
        crack(s, m, -0.25, 4.6, 6, 0.3, 6, TEAL);
        crack(s, m, 0.6, 5.6, 4, 0.3, 7, VIOLET);
        return s;
      },
      face: () => {
        const s = shape();
        // The cap: crystal over the front of the shell, its axis ahead. It is a thin shell laid as nine facets round its
        // axis, each a separate piece, so none of them spans the space under the cap where the rolling shell turns.
        const CAP = 0.68;
        const FACETS = 9;
        for (let i = 0; i < FACETS; i++) s.add(new THREE.SphereGeometry(V, 1, 4, (i / FACETS) * Math.PI * 2, (Math.PI * 2) / FACETS, 0, CAP).rotateZ(-Math.PI / 2), SHARD);
        // The crater in its middle, lit pink, ringed with jagged teeth, and its spikes.
        const cx = Math.sqrt(V * V - 0.19 * 0.19);
        s.cyl(0.17, 0.02, PINK, { at: [cx + 0.005, 0, 0], rot: [0, 0, Math.PI / 2], seg: 7, glow: true });
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          const y = Math.sin(a) * 0.19;
          const z = Math.cos(a) * 0.19;
          gem(s, [cx - 0.03, y, z], [cx + 0.07 + 0.03 * (i % 2), y * 1.15, z * 1.15], 0.035, i % 2 ? SHARD_LIGHT : SHARD_DEEP, { tip: 0.5, seg: 4 });
        }
        gem(s, [cx, 0, 0], [0.9, 0, 0], 0.065, 'team', { tip: 0.3, seg: 6 });
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.3;
          const y = Math.sin(a) * 0.1;
          const z = Math.cos(a) * 0.1;
          gem(s, [cx - 0.01, y, z], [cx + 0.2 + 0.04 * (i % 2), y * 1.7, z * 1.7], 0.034, i % 2 ? SHARD_LIGHT : 'team', { tip: 0.4, seg: 5 });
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
 * yoke; the yoke holds a large round lens, a team-coloured rim round clear crystal with a glowing centre, which tilts
 * toward its target and holds a continuous white-teal laser (the `lensBeam` look) on it from its centre, its legs
 * planted while the beam is on (spec 035). With other lenses it joins its beam into one (Focus, the mockup's demo).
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
    weapon: 'lensBeam',
    ...beamCharge(BEAM_CHARGE.lens),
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
        s.ring(0.235, 0.01, TEAL, { at: [0.035, 0, 0], rot: [0, 0, Math.PI / 2], seg: 14, glow: true });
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
          kids: [{ anim: { k: 'turret' }, geo: 'yoke', kids: [{ geo: 'lens', at: [0, PIVOT, 0], anim: { k: 'aim', lo: -0.35, hi: 0.5 }, kids: [{ muzzle: true, at: [0.066, 0, 0] }] }] }],
        },
        ...tripodLegs(LENS),
      ],
    },
  };
}

/** How much higher than other aircraft the Shardborn's fly, tiles (SHB-2; owner, 2026-12-05). */
export const SHB_FLY = 0.55;

/**
 * Flicker: a fast, elegant crystal flyer with a swept, sculpted form. A team-coloured keel runs down its middle under a pale
 * hood over its bright core; from the keel sweep two broad wings, each a fan of slender crystal shards laid side by side,
 * longest at the leading edge, bound into one form by a thin crystal web beneath them, with teal light at their roots.
 * The wings flex gently as it flies. It fires pink prism beams from the keel's point.
 */
function flicker(): RigDef {
  const wing = (z: 1 | -1): (() => Shape) => () => {
    const s = shape();
    const dir = new THREE.Vector3(-0.5, -0.06, 0.86 * z).normalize();
    for (let i = 0; i < 5; i++) {
      const root: V3 = [0.3 - 0.11 * i, 0, z * 0.07];
      const len = 0.66 - 0.09 * i;
      const tip: V3 = [root[0] + dir.x * len, root[1] + dir.y * len, root[2] + dir.z * len];
      gem(s, root, tip, 0.034, i === 0 ? 'team' : i % 2 ? SHARD : SHARD_LIGHT, { base: 0.05, tip: 0.18, seg: 6 });
      s.ball(0.02, TEAL, { at: [root[0] + dir.x * 0.08, 0.03, root[2] + dir.z * 0.08], seg: 4, glow: true });
    }
    // The web under the pipes, binding them into one wing.
    const tipOf = (i: number): [number, number] => [0.3 - 0.11 * i + dir.x * (0.66 - 0.09 * i), z * 0.07 + dir.z * (0.66 - 0.09 * i)];
    s.hull([[0.3, z * 0.06], tipOf(0), tipOf(4), [-0.14, z * 0.06]], 0.012, SHARD_DEEP, { at: [0, -0.05, 0], bevel: 0 });
    return s;
  };
  return {
    move: 'air',
    // It flies higher than the other factions' aircraft (owner, 2026-12-05), clear over the ground fight.
    fly: SHB_FLY,
    turn: 6,
    radius: 0.55,
    height: 0.3,
    weapon: 'prism',
    ...beamCharge(BEAM_CHARGE.flicker),
    shapes: {
      body: () => {
        const s = shape();
        gem(s, [-0.4, -0.01, 0], [0.48, -0.01, 0], 0.075, 'team', { base: 0.3, tip: 0.35, seg: 4 });
        gem(s, [-0.1, 0.04, 0], [0.34, 0.05, 0], 0.06, SHARD_LIGHT, { base: 0.2, tip: 0.4, seg: 5 });
        gem(s, [-0.2, 0.02, 0], [-0.42, 0.1, 0], 0.035, LILAC, { base: 0.2, tip: 0.4, seg: 4 });
        return s;
      },
      core: () => {
        const s = shape();
        s.ball(0.085, CORE, { seg: 6, glow: true });
        return s;
      },
      wingR: wing(1),
      wingL: wing(-1),
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'body',
          kids: [
            { geo: 'core', at: [0.06, 0.03, 0], anim: { k: 'breathe', amp: 0.1, rate: 2.4 } },
            { geo: 'wingR', anim: { k: 'flap', axis: 'x', amp: 0.05, rate: 2.4 } },
            { geo: 'wingL', anim: { k: 'flap', axis: 'x', amp: -0.05, rate: 2.4 } },
            { muzzle: true, at: [0.5, -0.01, 0] },
          ],
        },
      ],
    },
  };
}

/** The Choir's saucer (SHB-49): its rim's radius and its top and bottom faces' heights, tiles before scale. */
export const CHOIR_RIM = 0.46;
export const CHOIR_TOP = 0.1;
export const CHOIR_BOTTOM = -0.07;
/**
 * Where the Choir's emitter's lowest point is, tiles before scale: the middle of the disk's underside (SHB-55). Its laser
 * pulses leave here, straight down out of the saucer's belly and on to the target.
 */
export const CHOIR_EMITTER: V3 = [0, CHOIR_BOTTOM - 0.09, 0];
/** The radius of the white-hot bead at the emitter's point, tiles before scale: its bottom is CHOIR_EMITTER. */
const CHOIR_BEAD = 0.02;

/**
 * Choir (SHB-49, SHB-55; owner, round 10: "a laser shooting fast attack unit ufo"; round 11: "without the beak, but laser
 * comes straight out from the bottom of the disk"): a flat faceted crystal saucer, far wider than tall. Its top is a
 * shallow eight-sided cone of teal crystal with a low pale canopy over its core and a star of violet and pale facets round
 * it; its edge is a team-coloured band; its underside glows teal and breathes. In the middle of the underside hangs a
 * small glowing pink emitter, each laser pulse leaving from its lowest point; nothing sticks out past the rim. It hovers
 * high with a gentle bob and banks into its turns, as the other aircraft do.
 */
function choir(): RigDef {
  const [, ey] = CHOIR_EMITTER;
  return {
    move: 'air',
    fly: SHB_FLY,
    turn: 7,
    scale: 1.15,
    radius: 0.6,
    height: 0.2,
    weapon: 'crystalPulse',
    shapes: {
      hull: () => {
        const s = shape();
        // The saucer: a flat eight-sided disc, its widest at the rim, a shallow cone above and a flatter one below.
        s.lathe([[0, CHOIR_BOTTOM], [0.3, CHOIR_BOTTOM + 0.012], [CHOIR_RIM, -0.008], [CHOIR_RIM, 0.008], [0.3, 0.05], [0.13, 0.082], [0, 0.088]], SHARD, { seg: 8 });
        // The team band round the rim.
        s.ring(CHOIR_RIM, 0.022, 'team', { seg: 16 });
        // A low pale canopy over the core, and the core showing through it.
        s.lathe([[0.13, 0.078], [0.085, 0.098], [0, CHOIR_TOP]], SHARD_LIGHT, { seg: 6 });
        s.ball(0.05, CORE, { at: [0, 0.088, 0], seg: 5, glow: true });
        // A star of facets laid flat round the canopy, violet and pale in turn.
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
          gem(s, [Math.cos(a) * 0.14, 0.072, Math.sin(a) * 0.14], [Math.cos(a) * 0.36, 0.03, Math.sin(a) * 0.36], 0.026, i % 2 ? LILAC : SHARD_LIGHT, { base: 0.15, tip: 0.35, seg: 4 });
        }
        return s;
      },
      // The glowing underside: a soft teal disc and a ring of light round it.
      glow: () => {
        const s = shape();
        s.cyl(0.22, 0.012, TEAL, { seg: 8, glow: true });
        s.ring(0.32, 0.01, TEAL, { seg: 12, glow: true });
        return s;
      },
      // The emitter (SHB-55): a dark collar in the middle of the underside and a short glowing pink crystal hanging from it,
      // point down, ending in a white-hot bead whose bottom is where the pulses leave, the lowest point of the saucer.
      // Round, so it looks the same however its mount turns.
      emitter: () => {
        const s = shape();
        const bead = ey + CHOIR_BEAD;
        s.cyl(0.06, 0.02, SHARD_DEEP, { at: [0, CHOIR_BOTTOM - 0.008, 0], seg: 6 });
        gem(s, [0, CHOIR_BOTTOM - 0.01, 0], [0, bead - 0.004, 0], 0.045, PINK, { base: 0.2, tip: 0.5, seg: 6, glow: true });
        s.ball(CHOIR_BEAD, CORE, { at: [0, bead, 0], seg: 5, glow: true });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'hull',
          kids: [
            { geo: 'glow', at: [0, CHOIR_BOTTOM - 0.004, 0], anim: { k: 'breathe', amp: 0.12, rate: 2.2 } },
            // The emitter's mount turns to the target, so each pulse's flash points along its line (SHB-55).
            { geo: 'emitter', anim: { k: 'turret' }, kids: [{ muzzle: true, at: [0, ey, 0] }] },
          ],
        },
      ],
    },
  };
}

/**
 * The Monolith's legs. A long stride (fewer steps for the ground it covers) and a low lift give it a heavy, steady walk
 * with planted feet (owner, 2026-12-05: it was too jittery).
 */
const MONO: LegSpec = { hipY: 0.55, hipR: 0.28, footR: 0.95, thigh: 0.42, shin: 0.62, stride: 1.25, lift: 0.08 };
/**
 * The Monolith's three great blade shards, [base, tip] in its crown's frame: centre, left and right, standing nearly
 * upright, leaning a little forward and splayed a little apart (each fires along its own line, so not too far apart).
 */
const MONO_SHARDS: readonly (readonly [V3, V3])[] = [
  [[-0.06, 0.0, 0], [0.2, 0.9, 0]],
  [[-0.1, -0.02, 0.15], [0.12, 0.74, 0.27]],
  [[-0.1, -0.02, -0.15], [0.12, 0.74, -0.27]],
];
/** How long each of the Monolith's shards charges before it fires, ms. */
const MONO_CHARGE = 380;
/**
 * Every other Shardborn beam charges too, a small glow gathering at its muzzle in the moments before each shot (SHB-45,
 * owner, round 7: "a small charging glow animation like in the monolith"): [ms, size against the Monolith's, how far
 * back along the crystal behind the muzzle it gathers (tiles before scale)]. Short for the quick-firing Flicker, so its
 * glow never runs into its next shot; the Lens Array's is wide and sits just in front of its lens (its bright lens
 * would hide a small one), so the whole lens fills with light.
 */
const BEAM_CHARGE = {
  flicker: [150, 0.7, 0.3],
  facetguard: [260, 0.9, 0.25],
  geode: [280, 0.9, 0.3],
  lens: [320, 2.6, -0.06],
} as const;
/** A beam's `charge`, `chargeSize` and `chargeLength` (SHB-45). */
const beamCharge = ([charge, chargeSize, chargeLength]: readonly [number, number, number]): Pick<RigDef, 'charge' | 'chargeSize' | 'chargeLength'> => ({ charge, chargeSize, chargeLength });

/** The Monolith's thigh: a dark armoured crystal beam with a sharp spur rising off the knee. */
function monoThigh(len: number, r: number): () => Shape {
  return () => {
    const s = shape();
    s.rock(r * 1.25, SHARD_DARK, 5, { detail: 0, rough: 0.12 });
    gem(s, [0, 0, 0], [len * 0.75, 0, 0], r, SHARD_DARK, { base: 0.12, tip: 0.12, seg: 4 });
    s.rock(r * 1.25, SHARD_DARK, 9, { at: [len, 0, 0], detail: 0, rough: 0.3 });
    gem(s, [len * 0.8, r * 0.4, 0], [len * 1.2, r * 3.4, 0], r * 0.55, SHELL_DARK, { tip: 0.65, seg: 4 });
    return s;
  };
}

/** The Monolith's shin: a thick dark blade tapering to the point it stands on, a team band under the knee and a spur behind. */
function monoShin(len: number, r: number): () => Shape {
  return () => {
    const s = shape();
    gem(s, [0, 0, 0], [len, 0, 0], r, SHELL_DARK, { base: 0.05, tip: 0.4, taper: 0.6, seg: 4 });
    gem(s, [len * 0.24, 0, 0], [len * 0.42, 0, 0], r * 1.18, 'team', { base: 0.3, tip: 0.3, seg: 4 });
    gem(s, [len * 0.35, -r * 0.4, 0], [len * 0.6, -r * 2.4, 0], r * 0.45, SHARD_DARK, { tip: 0.6, seg: 4 });
    return s;
  };
}

/**
 * Monolith: a crystal war machine, hunched, broad and low. A heavy carapace of dark violet crystal is armoured with dark
 * teal plates that sweep out and back from its low shoulders, a great spine rakes back off its back, and pink light burns
 * in a slit down its front plate and in seams down its flanks; it strides on three thick, sharp legs planted wide, each
 * knee spurred. From its hunched front rise three tall team-coloured crystal blades, nearly upright and a little splayed,
 * on a mount that turns to aim, so it fires on the move: each blade in turn glows hotter as it charges, then fires its own
 * pink prism beam from its point.
 */
function monolith(): RigDef {
  return {
    move: 'walker',
    torso: true,
    stride: MONO.stride,
    // Barely a bob or a sway with its steps, and a slow, gentle start and stop: it moves as one heavy mass.
    walk: { bob: 0.004, sway: 0.006, blend: 2, feet: TRIPOD, duty: TRIPOD_DUTY },
    turn: 3,
    radius: 0.9,
    height: 1.8,
    weapon: 'prism',
    charge: MONO_CHARGE,
    shapes: {
      thigh: monoThigh(MONO.thigh, 0.13),
      shin: monoShin(MONO.shin, 0.12),
      body: () => {
        const s = shape();
        // The carapace: broad, low and hunched forward, a great dark plate over it.
        s.rock(0.42, SHARD_DARK, 21, { at: [0, 0.1, 0], scale: [1.25, 0.7, 1.1], detail: 0, rough: 0.3 });
        gem(s, [-0.32, 0.05, 0], [0.3, 0.55, 0], 0.28, SHELL_DARK, { base: 0.1, tip: 0.3, seg: 4 });
        gem(s, [0, -0.05, 0], [0, -0.32, 0], 0.13, SHARD_DARK, { tip: 0.6, seg: 4 });
        for (const z of [1, -1]) {
          // A heavy shoulder plate sweeping out and back, and a blade jutting down off each flank.
          gem(s, [0.12, 0.25, z * 0.26], [-0.25, 0.6, z * 0.64], 0.15, SHELL_DARK, { tip: 0.55, seg: 4 });
          gem(s, [0.15, 0.05, z * 0.33], [0.36, -0.3, z * 0.48], 0.08, SHARD_DARK, { tip: 0.6, seg: 4 });
          // A pink seam burning down each flank.
          gem(s, [0.05, -0.02, z * 0.42], [-0.12, 0.34, z * 0.42], 0.016, PINK, { base: 0.15, tip: 0.15, seg: 3, glow: true });
        }
        // A slit of light down the middle of its front: on the ridge where the front plate's two facets meet, so it
        // touches both and lies flat on neither.
        gem(s, [0.312, 0.33, 0], [0.318, 0.53, 0], 0.013, PINK, { base: 0.2, tip: 0.2, seg: 4, glow: true });
        // A great spine raking back off its back.
        gem(s, [-0.25, 0.3, 0], [-0.78, 0.8, 0], 0.13, SHARD_DARK, { tip: 0.55, seg: 4 });
        return s;
      },
      crown: () => {
        const s = shape();
        s.rock(0.21, SHARD_DARK, 8, { detail: 0, rough: 0.2 });
        for (const [a, b] of MONO_SHARDS) {
          // A tall team-coloured blade, a dark serrated edge behind it, and the pink charge burning at its root.
          gem(s, a, b, 0.085, 'team', { tip: 0.42, seg: 4 });
          const e: V3 = [a[0] + (b[0] - a[0]) * 0.62 - 0.07, a[1] + (b[1] - a[1]) * 0.62, a[2] + (b[2] - a[2]) * 0.62];
          gem(s, [a[0] - 0.04, a[1], a[2]], e, 0.06, SHARD_DARK, { tip: 0.5, seg: 4 });
          s.ball(0.065, PINK, { at: [a[0] + (b[0] - a[0]) * 0.14, a[1] + (b[1] - a[1]) * 0.14, a[2] + (b[2] - a[2]) * 0.14], seg: 4, glow: true });
        }
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'body',
          at: [0, MONO.hipY, 0],
          kids: [
            {
              geo: 'crown',
              at: [0.08, 0.6, 0],
              anim: { k: 'turret' },
              // A muzzle at each blade's point, its +X along the blade.
              kids: MONO_SHARDS.map(([a, b]): RigNode => {
                const dx = b[0] - a[0];
                const dy = b[1] - a[1];
                const dz = b[2] - a[2];
                return { muzzle: true, at: [b[0] + dx * 0.02, b[1] + dy * 0.02, b[2] + dz * 0.02], rot: [0, -Math.atan2(dz, dx), Math.atan2(dy, Math.hypot(dx, dz))] };
              }),
            },
          ],
        },
        ...tripodLegs(MONO),
      ],
    },
  };
}

/**
 * The Heartstone's heavy joints, shaped so its thick legs fold without passing through themselves or its body (SHB-2,
 * AIM-2): a hip knot no wider than the beam's own sweep, smooth rounded joints, the thigh's beam ending inside its knee
 * knot and the shin's band a little below the knee.
 */
const HEART_KNEE: KneeOpts = { hip: 1.0, beam: 0.7, rough: 0.1, detail: 1, band: 0.15 };
const HEART: LegSpec = { hipY: 1.0, hipR: 0.45, footR: 1.1, thigh: 0.62, shin: 1.05, stride: 1.5, lift: 0.18, scale: 1.15 };

/**
 * Heartstone, the hero: a colossus of great jagged shards joined into one body. From a hulking violet base rises a crest of
 * towering crystals swept up and back, teal, pale, violet and team-coloured; in front juts a jagged crystal head, a long
 * snout under a team-coloured horn with cheek shards and tusks below, and nested under the snout between the jaws its
 * white core glows and slowly pulses. It hurls three great glowing crystals in a row from the snout's point, each bursting
 * over an area in a spray of crystal fragments, and strides on three great crystal legs. Every shard grows out of the base, so nothing floats.
 */
function heartstone(): RigDef {
  return {
    move: 'walker',
    stride: HEART.stride,
    scale: HEART.scale,
    walk: { bob: 0.025, sway: 0.04, blend: 3.5, feet: TRIPOD, duty: TRIPOD_DUTY },
    turn: 3,
    radius: 1.1,
    height: 2.8,
    // One massive beam from its snout (LSR-3), after a great charge gathers along the snout.
    weapon: 'heartBeam',
    charge: 320,
    chargeSize: 2.4,
    chargeLength: 0.7,
    shapes: {
      thigh: crystalThigh(HEART.thigh, 0.19, HEART_KNEE),
      shin: crystalShin(HEART.shin, 0.18, HEART_KNEE),
      body: () => {
        const s = shape();
        s.rock(0.55, SHARD_DEEP, 19, { scale: [1.3, 1, 1.15], rough: 0.25, detail: 0 });
        gem(s, [0, -0.15, 0], [0, -0.6, 0], 0.22, LILAC, { tip: 0.6, seg: 5 });
        const great: [V3, V3, number, Paint][] = [
          [[0.0, 0.1, 0], [-0.25, 1.95, 0], 0.27, SHARD],
          [[-0.22, 0.18, 0], [-0.8, 1.5, 0], 0.22, LILAC],
          [[-0.4, 0.25, 0], [-1.1, 1.1, 0], 0.16, SHARD_LIGHT],
          [[-0.1, 0.1, 0.3], [-0.35, 1.4, 0.85], 0.2, 'team'],
          [[-0.1, 0.1, -0.3], [-0.35, 1.4, -0.85], 0.2, 'team'],
          [[-0.4, 0.05, 0.25], [-0.85, 0.9, 0.75], 0.14, SHARD],
          [[-0.4, 0.05, -0.25], [-0.85, 0.9, -0.75], 0.14, SHARD],
          [[0.15, 0.25, 0.2], [0.3, 1.05, 0.6], 0.12, SHARD_LIGHT],
          [[0.15, 0.25, -0.2], [0.3, 1.05, -0.6], 0.12, LILAC],
        ];
        for (const [a, b, r, p] of great) gem(s, a, b, r, p, { tip: 0.24, seg: 5 });
        for (const [x, z] of [[0.1, 0.34], [0.1, -0.34], [-0.35, 0.14], [-0.35, -0.14]] as const) gem(s, [x, 0.15, z], [x * 1.3 - 0.05, 0.62, z * 1.3], 0.035, TEAL, { tip: 0.3, seg: 3, glow: true });
        // The head: a long snout, a team-coloured horn over it, cheek shards and tusks below; all grow from the base.
        gem(s, [0.35, 0.25, 0], [1.42, 0.2, 0], 0.19, SHARD, { tip: 0.35, seg: 5 });
        gem(s, [0.3, 0.48, 0], [1.22, 0.62, 0], 0.12, 'team', { tip: 0.4, seg: 5 });
        for (const z of [1, -1]) {
          gem(s, [0.3, 0.32, z * 0.2], [1.0, 0.45, z * 0.36], 0.09, SHARD_DEEP, { tip: 0.45, seg: 5 });
          gem(s, [0.4, -0.22, z * 0.14], [1.15, -0.32, z * 0.22], 0.1, SHARD_LIGHT, { tip: 0.45, seg: 5 });
          gem(s, [0.35, -0.12, z * 0.32], [1.28, -0.5, z * 0.5], 0.09, LILAC, { tip: 0.5, seg: 5 });
        }
        return s;
      },
      core: () => {
        const s = shape();
        s.ball(0.17, CORE, { seg: 6, glow: true });
        s.ball(0.21, PINK, { seg: 5, glow: true, scale: [0.5, 0.9, 0.9], at: [-0.04, 0, 0] });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'body',
          at: [0, HEART.hipY, 0],
          kids: [{ geo: 'core', at: [0.66, -0.05, 0], anim: { k: 'breathe', amp: 0.08, rate: 2.5 } }, { muzzle: true, at: [1.45, 0.2, 0] }],
        },
        ...tripodLegs(HEART),
      ],
    },
  };
}

/** How high the Facetguard's crystal core floats: the middle of its body, over the ground (SHB-2, HVY-5). */
const FACET_FLOAT = 0.25;
/** Where its lance's root sits on the core, and the lance's tip from there (the pink beam leaves here). */
const FACET_LANCE: V3 = [0.07, 0.04, 0];
const FACET_TIP = 0.22;
/** Its guarding plates: [angle about the core from ahead (radians, toward +Z), height, size], round the front. */
const FACET_PLATES: readonly (readonly [number, number, number])[] = [
  [1.05, 0.0, 1],
  [-1.05, 0.0, 1],
  [0, -0.085, 0.62],
];

/**
 * One guarding plate of the Facetguard: a tall, thin, faceted crystal plate standing `r` out from the core at `angle`,
 * its broad face turned outward and leaning back a little, a team-coloured facet set in its face.
 */
function guardPlate(s: Shape, angle: number, y: number, k: number): void {
  const r = 0.13;
  const at: V3 = [Math.cos(angle) * r, y, Math.sin(angle) * r];
  const out: V3 = [Math.cos(angle) * (r + 0.016), y + 0.01 * k, Math.sin(angle) * (r + 0.016)];
  const rot: V3 = [0, -angle, 0.18];
  const h = 0.13 * k;
  const w = 0.062 * k;
  s.lathe([[0, -h], [w, -h * 0.25], [w * 0.85, h * 0.45], [0, h]], SHARD_DEEP, { at, rot, scale: [0.32, 1, 1], seg: 4 });
  s.lathe([[0, -h * 0.55], [w * 0.55, -h * 0.1], [w * 0.45, h * 0.35], [0, h * 0.6]], 'team', { at: out, rot, scale: [0.3, 1, 1], seg: 4, shadow: false });
}

/**
 * Facetguard (`shb_facetguard`, HVY-1, HVY-5): Shardborn heavy infantry, not a figure but a heavy crystal formation
 * (owner, round 7: "more crystal like and not like humanoids"). A squat cluster of dark violet and dark teal prisms
 * (owner, round 7: "make the crystal colour darker"), an obelisk with shorter crystals grown up against its flanks and a
 * team-coloured crown point, floats low over a soft teal glow, clearly bulkier than the Shardling and the Splinter;
 * nothing trails out behind it (owner, round 7: "remove the tail"). Three tall, thin violet crystal plates with
 * team-coloured facets stand guard round its front and slowly sway about it, and three small shards turn round its
 * crown. From a pink-lit heart in its front a short teal crystal lance juts forward (owner, round 7: "the cannon length
 * shorter"), a pink seam glowing down it, and from its point, after a small pink charging glow (SHB-45), it fires the
 * pink prism beam (SHB-19: its rail is drawn as the Monolith's are), jolting back with each shot. It hovers and
 * banks like the Shardling, bobbing gently; it does not walk. A squad of two.
 */
function facetguard(): RigDef {
  return {
    move: 'hover',
    scale: 1.4,
    turn: 6,
    radius: 0.55,
    height: 0.62,
    weapon: 'prism',
    ...beamCharge(BEAM_CHARGE.facetguard),
    shapes: {
      // The core (named body, the mount its lance recoils into, AIM-2).
      body: () => {
        const s = shape();
        // The obelisk, pointed below and above, in dark crystal (owner, round 7: "make the crystal colour darker"), and
        // shorter crystals grown up against its flanks. Nothing trails out behind it (owner, round 7: "remove the tail").
        gem(s, [0, -0.13, 0], [0, 0.25, 0], 0.09, SHARD_DARK, { base: 0.2, tip: 0.28, seg: 6 });
        gem(s, [-0.02, -0.09, 0.045], [-0.045, 0.18, 0.1], 0.056, SHELL_DARK, { base: 0.2, tip: 0.35, seg: 5 });
        gem(s, [-0.02, -0.09, -0.045], [-0.04, 0.15, -0.1], 0.052, SHELL_DARK, { base: 0.2, tip: 0.35, seg: 5 });
        gem(s, [-0.02, 0.0, 0.06], [-0.05, 0.03, 0.13], 0.033, SHARD_DEEP, { base: 0.2, tip: 0.45, seg: 4 });
        gem(s, [-0.02, 0.0, -0.06], [-0.05, 0.03, -0.13], 0.033, SHARD_DEEP, { base: 0.2, tip: 0.45, seg: 4 });
        // The crown point, team-coloured, and teal light in the seams.
        gem(s, [0, 0.16, 0], [0.015, 0.34, 0], 0.05, 'team', { base: 0.25, tip: 0.4, seg: 5 });
        for (const z of [1, -1]) gem(s, [0.07, -0.06, z * 0.04], [0.04, 0.16, z * 0.065], 0.012, TEAL, { base: 0.2, tip: 0.2, seg: 3, glow: true });
        // The pink heart the lance grows from.
        s.ball(0.045, PINK, { at: [FACET_LANCE[0], FACET_LANCE[1], 0], seg: 5, glow: true });
        return s;
      },
      // The lance (named barrel: it recoils into the core as it fires).
      barrel: () => {
        const s = shape();
        gem(s, [-0.08, 0, 0], [FACET_TIP, 0, 0], 0.034, SHARD, { base: 0.2, tip: 0.3, seg: 4 });
        gem(s, [0.0, 0.026, 0], [FACET_TIP - 0.05, 0.026, 0], 0.009, PINK, { base: 0.15, tip: 0.3, seg: 3, glow: true });
        gem(s, [0.02, 0, 0], [0.1, 0, 0], 0.046, 'team', { base: 0.3, tip: 0.3, seg: 4 });
        for (const z of [1, -1]) gem(s, [0.15, 0, z * 0.02], [0.09, 0.005, z * 0.055], 0.012, SHARD_DARK, { tip: 0.5, seg: 4 });
        return s;
      },
      plates: () => {
        const s = shape();
        for (const [a, y, k] of FACET_PLATES) guardPlate(s, a, y, k);
        return s;
      },
      halo: () => {
        const s = shape();
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * Math.PI * 2;
          const c = Math.cos(a);
          const sn = Math.sin(a);
          gem(s, [c * 0.1, -0.02, sn * 0.1], [c * 0.11 - sn * 0.04, 0.08, sn * 0.11 + c * 0.04], 0.022, i === 0 ? SHELL : SHARD_DEEP, { base: 0.3, tip: 0.35, seg: 4, shadow: false });
        }
        return s;
      },
      // The soft glow it floats on.
      under: () => {
        const s = shape();
        s.ball(0.085, TEAL, { at: [0, 0.1, 0], scale: [1, 0.22, 1], seg: 6, glow: true });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body', drop: 0.03 },
          at: [0, FACET_FLOAT, 0],
          kids: [
            { geo: 'body', anim: { k: 'breathe', amp: 0.03, rate: 1.6 } },
            { geo: 'plates', anim: { k: 'flap', axis: 'y', amp: 0.18, rate: 0.7 } },
            { geo: 'halo', at: [0, 0.22, 0], anim: { k: 'spin', axis: 'y', rate: 0.6 } },
            { at: FACET_LANCE, kids: [{ geo: 'barrel', anim: { k: 'barrel', recoil: 0.05 }, kids: [{ muzzle: true, at: [FACET_TIP + 0.01, 0, 0] }] }] },
          ],
        },
        { geo: 'under', anim: { k: 'breathe', amp: 0.12, rate: 2.2 } },
      ],
    },
  };
}

/** Shardborn unit models by kind (SHB-2), every one in the crystal style (SHB-4). Same shape as `UNIT_RIGS`. */
export const SHB_UNIT_RIGS: Readonly<Record<string, () => RigDef>> = crystalRigs({
  shb_tumbler: tumbler,
  shb_shardling: shardling,
  shb_lancer: lancer,
  shb_facetguard: facetguard,
  shb_flicker: flicker,
  shb_geode: geode,
  shb_lens: lens,
  shb_choir: choir,
  shb_monolith: monolith,
  shb_heartstone: heartstone,
});
