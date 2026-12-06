import * as THREE from 'three';
import { hash3, Shape, SHADE_ATTR, TINT2_ATTR, TINT_ATTR, type Mottle, type Paint, type V3 } from './kit';
import { crystalRigs, type RigDef, type RigNode } from './rig';
import { CORE, DEEP, LILAC, MID, PALE, TEAL, VIOLET } from './shardbornPalette';

/**
 * Shardborn building models (SHB-3), milestone 0: shown only by the mockup page (`?mockup=shardborn`, SHB-5), never in a
 * match. Every building is grown, not built: clusters of faceted crystal rising out of a rooted bed veined with light,
 * the team colour in the brightest facets, and a silhouette of its own per role.
 *
 * How to write a model here (the same conventions as `buildings3d.ts`; see `rig.ts` for every field):
 * - Axes and scale: forward is +X, up is +Y, +Z to the right; one tile is one unit; the origin is the footprint's ground
 *   centre. A building `w` by `h` tiles (`src/data/shardborn.ts`) spans x in [-w/2, w/2] and z in [-h/2, h/2]; fill it as
 *   the other factions' buildings do (theirs are about 0.06 inside the edges, Vrax hives spill a little over). Keep the
 *   tall parts toward the back (-X, -Z): the game camera looks from +X +Z and must see the front.
 * - Shapes: `shapes` maps names to functions that build a `Shape` (`kit.ts`: box, cyl, cone, ball, lathe, ring, hull,
 *   slab, strut, rock); `root` is a tree of nodes, each drawing one shape (`geo`) at its `at`/`rot`, optionally animated
 *   (`anim`) and with `kids`. `def(w, h, height, shapes, kids)` below makes the usual building rig: a static `body` shape
 *   plus any extra nodes (a turret, a turning prism, a spinning ring).
 * - Material: every table goes through `crystalRigs`, which gives each rig the crystal style (SHB-4): flat-shaded facets,
 *   satin (matte, not glossy), slightly transparent, each facet glowing faintly in its own colour. Do not set `organic` or `style`. Prefer
 *   few-sided pieces (`seg` 3 to 6, `rock` with `detail: 0`): they read as cut crystal. `crystal` below is the basic
 *   growth (a six-sided prism with a pointed tip), `ground` the rooted bed every building stands on.
 * - Colours: the palette below for the crystal, `'team'` (the owner's colour) on the brightest facets so each building
 *   shows its team colour (SHB-3); `glow: true` for lit seeds, wells and intakes.
 * - Animation: `spin` (a turning prism head or ring), `breathe` (a pulsing seed), `turret` (the Refractor's head turns
 *   to its target). Armed buildings (Refractor) need a `{ muzzle: true }` node, its +X along the shot, and a `weapon` look.
 * - The Root Spire's dock (ECO-7, R3D-22): in a match a refinery's dock is drawn as its own model on the pad tile beside
 *   the footprint. `SHB_DOCK_RIGS.shb_root` stands on the pad's centre with +X pointing away from the building, whose wall
 *   is at x = -0.5; `SHB_DOCK_INTAKE.shb_root` is how far in from the pad's centre the Tumbler unloads (the glowing intake
 *   at the spire's foot). The mockup draws the dock against the spire's +X side.
 * - Check your work: `npx tsx scripts/mockup-shot.ts --out <dir> shb_root lineup` saves pictures of the mockup;
 *   `npx vitest run tests/unit/shardborn.test.ts` checks every model builds and fills its footprint.
 */

/** The dark rooted ground the crystals grow from. */
const BED = 0x1c2a36;
/** Slate plates over the bed. */
const SLATE = 0x2a3550;
/** The pink of Shardborn beams (the `prism` shot look), on the Refractor's firing point. */
const PINK = 0xff7ad6;

const shape = (): Shape => new Shape();

/**
 * The rock the large Shardborn buildings grow from, mottled (owner, 2026-12-06, round 5): the dark bed in violet and
 * teal-black blotches, the slate plates and the geode shells veined lighter and darker. Vertex colour only.
 */
export const SHB_MOTTLE = {
  bed: { amount: 0.35, scale: 0.3, to: 0x3a2c78, toAmount: 0.7, seed: 17 },
  slate: { amount: 0.22, scale: 0.2, to: 0x1c3a48, toAmount: 0.45, seed: 19 },
  shell: { amount: 0.18, scale: 0.16, to: 0x3a2f7a, toAmount: 0.5, seed: 23 },
} as const satisfies Record<string, Mottle>;

const def = (w: number, h: number, height: number, shapes: RigDef['shapes'], kids: RigNode[] = [], o: Partial<RigDef> = {}): RigDef => ({
  shapes,
  root: { kids: [{ geo: 'body' }, ...kids] },
  move: 'static',
  radius: Math.max(w, h) / 2,
  height,
  ...o,
});

/** A repeatable pseudo-random number in [0, 1) for growth `i` of seed `seed` (models must look the same every time). */
function rnd(seed: number, i: number): number {
  const x = Math.sin(seed * 127.1 + i * 311.7) * 43758.5453;
  return x - Math.floor(x);
}

const Y = new THREE.Vector3(0, 1, 0);

/** The rotation (Euler XYZ) that turns +Y to point along `dir`. */
function toward(dir: V3): V3 {
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(Y, new THREE.Vector3(...dir).normalize()));
  return [e.x, e.y, e.z];
}

/** The point `d` along the +Y axis of a piece standing at `at` turned by `rot`. */
function along(at: V3, rot: V3, d: number): V3 {
  const v = new THREE.Vector3(0, d, 0).applyEuler(new THREE.Euler(...rot));
  return [at[0] + v.x, at[1] + v.y, at[2] + v.z];
}

/** A lean of `t` radians outward toward ground direction `a` (radians from +X toward +Z). */
const lean = (a: number, t: number): V3 => [Math.sin(a) * t, 0, -Math.cos(a) * t];

/**
 * A crystal: a six-sided prism of radius `r` rising `len` from its foot at `at`, leaning by `rot`, ending in a point
 * painted `tip` (the team colour on the brightest growths).
 */
function crystal(s: Shape, at: V3, len: number, r: number, paint: Paint, rot: V3 = [0, 0, 0], tip: Paint = paint, o: { seg?: number; glow?: boolean } = {}): Shape {
  const seg = o.seg ?? 6;
  const body = len * 0.7;
  s.lathe([[r * 0.75, 0], [r, len * 0.08], [r * 0.9, body]], paint, { at, rot, seg, glow: o.glow });
  return s.cone(r * 0.9, len - body, tip, { at: along(at, rot, body + (len - body) / 2), rot, seg, glow: o.glow });
}

/**
 * How a natural crystal is coloured (SHB-3, SHB-4; owner, 2026-12-06, round 5), as multipliers on its paint and blends
 * toward other colours: dark and violet at the root (`foot`, `footTint`), each long face darker in its middle and tinted
 * teal or violet there, like light caught inside (`core`, `inclusion`), its edges bright and paling toward white (`edge`,
 * `edgeTint`), and brightest at the point (`tip`, `tipTint`). Every facet is a little lighter or darker than its
 * neighbours (`facet`), so each face catches the light differently. Team-painted crystals pale less (`teamTint`), so the
 * team colour still reads in the brightest facets. Multipliers above 1 are clamped to full colour, never past it.
 */
export const GROWTH_SHADE = { foot: 0.42, footTint: 0.6, low: 0.72, core: 0.55, inclusion: 0.5, edge: 1.05, edgeTint: 0.18, shoulder: 1.0, tip: 1.15, tipTint: 0.35, teamTint: 0.06, facet: [0.78, 1.12] as const } as const;

const linear = (hex: number): THREE.Color => new THREE.Color(hex);

/**
 * A natural crystal (SHB-3; owner, 2026-12-06, round 5: the large crystals looked like pencils and crayons): a prism of
 * five to seven uneven sides, `r` across on average and `len` long from its foot at `at`, leaning by `rot`. Its sides are
 * not regular: each is pushed in or out and turned a little, and the section is squashed, so no two growths match. It
 * widens just above its root and narrows a little toward the top, where it ends in a faceted termination rather than a
 * cone: an uneven crown of facets rising to a shoulder and then to a point set off the axis. Coloured per vertex (see
 * `GROWTH_SHADE`); `tip` paints the termination (the team colour on the brightest growths). The shape is fixed by its
 * place and size, so a model looks the same every time; its shadow comes from a plain stand-in (PERF-4).
 */
function growth(s: Shape, at: V3, len: number, r: number, paint: Paint, rot: V3 = [0, 0, 0], tip: Paint = paint, o: { seg?: number; glow?: boolean } = {}): Shape {
  const seed = Math.round(at[0] * 997 + at[1] * 389 + at[2] * 613 + len * 1931 + r * 7177);
  const h = (i: number, k: number): number => hash3(seed, i, k);
  const n = o.seg ?? (r < 0.07 ? 5 : 5 + Math.floor(h(0, 1) * 3));
  const squash = 0.78 + 0.22 * h(0, 2);
  const turn = h(0, 3) * Math.PI * 2;
  const ang: number[] = [];
  const rad: number[] = [];
  for (let i = 0; i < n; i++) {
    ang.push(turn + ((i + (h(i, 4) - 0.5) * 0.5) / n) * Math.PI * 2);
    rad.push(r * (0.74 + 0.42 * h(i, 5)));
  }
  const ringAt = (k: number, y: number, jitter = 0): THREE.Vector3[] => ang.map((a, i) => new THREE.Vector3(Math.cos(a) * rad[i]! * k, y + (jitter ? (h(i, 6) - 0.5) * jitter : 0), Math.sin(a) * rad[i]! * k * squash));
  const bodyY = len * (0.5 + 0.16 * h(0, 7));
  const taper = 0.82 + 0.12 * h(0, 8);
  const r0 = ringAt(0.8, 0);
  const r1 = ringAt(1, len * 0.1);
  const r2 = ringAt(taper, bodyY, (len - bodyY) * 0.35);
  // The shoulder: one point between each pair of sides, pulled in and up unevenly, so the termination breaks into facets.
  const tipLen = len - bodyY;
  const sh = ang.map((a, i) => {
    const b = i + 1 < n ? ang[i + 1]! : ang[0]! + Math.PI * 2;
    const m = (a + b) / 2;
    const k = taper * (0.4 + 0.25 * h(i, 10)) * (rad[i]! + rad[(i + 1) % n]!) / 2;
    return new THREE.Vector3(Math.cos(m) * k, bodyY + tipLen * (0.32 + 0.3 * h(i, 11)), Math.sin(m) * k * squash);
  });
  const off = h(0, 12) * Math.PI * 2;
  const apex = new THREE.Vector3(Math.cos(off) * r * 0.28, len, Math.sin(off) * r * 0.28 * squash);
  const G = GROWTH_SHADE;
  const deep = linear(DEEP);
  const white = linear(CORE);
  const inclusions = [linear(TEAL), linear(VIOLET)];
  // A crystal painted one colour at the root and another at the point (`paint`, `tip`) changes colour gradually up its
  // length, as zoned crystal does, rather than wearing a cap of another colour. The piece is painted the team colour if
  // either end is, and blended toward the other end's colour, so the team colour sits where it should.
  const zoned = tip !== paint;
  const topZone = zoned && tip !== 'team';
  const zoneTo = zoned ? linear((topZone ? tip : paint) as number) : null;
  const piecePaint: Paint = zoned ? (topZone ? paint : tip) : paint;
  const zoneAmt = (up: number): number => Math.min(1, Math.max(0, (up - 0.25) / 0.65)) ** 1.3;
  type Vx = { p: THREE.Vector3; shade: number; tint: THREE.Color | null; amt: number; up: number };
  const build = (tris: [Vx, Vx, Vx][], facets: number[]): THREE.BufferGeometry => {
    const pos: number[] = [];
    const shade: number[] = [];
    const tint: number[] = [];
    const zone: number[] = [];
    tris.forEach((t, j) => {
      const f = facets[j]!;
      // Listed bottom-up and turning from +X toward +Z; drawn the other way round so each face looks outward.
      for (const v of [t[0], t[2], t[1]]) {
        pos.push(v.p.x, v.p.y, v.p.z);
        shade.push(o.glow ? 1 : v.shade * f);
        const c = v.tint ?? white;
        tint.push(c.r, c.g, c.b, o.glow ? 0 : v.amt);
        // Colour zoning: from the root's colour to the point's, up the crystal.
        const zk = zoneTo ? (topZone ? zoneAmt(v.up) : 1 - zoneAmt(v.up)) : 0;
        zone.push(zoneTo?.r ?? 0, zoneTo?.g ?? 0, zoneTo?.b ?? 0, zk);
      }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute(SHADE_ATTR, new THREE.Float32BufferAttribute(shade, 1));
    g.setAttribute(TINT_ATTR, new THREE.Float32BufferAttribute(zone, 4));
    g.setAttribute(TINT2_ATTR, new THREE.Float32BufferAttribute(tint, 4));
    g.computeVertexNormals();
    return g;
  };
  const facet = (i: number): number => G.facet[0] + (G.facet[1] - G.facet[0]) * h(i, 14);
  const V = (p: THREE.Vector3, shade: number, tint: THREE.Color | null, amt: number): Vx => ({ p, shade, tint, amt, up: p.y / len });
  const team = tip === 'team' || paint === 'team';
  const edgeAmt = team ? G.teamTint : G.edgeTint;
  // The body: a short root band, then each long face drawn as four facets round a point in its middle, raised a little,
  // so the face is dark and tinted at its heart and bright at its edges.
  const body: [Vx, Vx, Vx][] = [];
  const bodyFacets: number[] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const f0 = V(r0[i]!, G.foot, deep, G.footTint);
    const f1 = V(r0[j]!, G.foot, deep, G.footTint);
    const a0 = V(r1[i]!, G.low, deep, G.footTint * 0.5);
    const a1 = V(r1[j]!, G.low, deep, G.footTint * 0.5);
    const b0 = V(r2[i]!, G.edge, white, edgeAmt);
    const b1 = V(r2[j]!, G.edge, white, edgeAmt);
    const mid = r1[i]!.clone().add(r1[j]!).add(r2[i]!).add(r2[j]!).multiplyScalar(0.25);
    const out = new THREE.Vector3(mid.x, 0, mid.z).normalize().multiplyScalar(r * (0.03 + 0.06 * h(i, 15)));
    mid.add(out).setY(mid.y + (h(i, 16) - 0.5) * (bodyY - len * 0.1) * 0.3);
    const c = V(mid, G.core, inclusions[Math.floor(h(i, 13) * 2)]!, G.inclusion);
    body.push([f0, f1, a1], [f0, a1, a0]);
    bodyFacets.push(facet(i), facet(i));
    body.push([a0, a1, c], [a1, b1, c], [b1, b0, c], [b0, a0, c]);
    bodyFacets.push(facet(i + 80), facet(i + 100), facet(i + 120), facet(i + 140));
  }
  // The termination: from the top ring up to the shoulder, then the shoulder to the point.
  const term: [Vx, Vx, Vx][] = [];
  const termFacets: number[] = [];
  const tipAmt = team ? G.teamTint : G.tipTint;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const b0 = V(r2[i]!, G.edge, white, edgeAmt);
    const b1 = V(r2[j]!, G.edge, white, edgeAmt);
    const s0 = V(sh[i]!, G.shoulder, white, tipAmt * 0.6);
    const s1 = V(sh[j]!, G.shoulder, white, tipAmt * 0.6);
    term.push([b0, b1, s0], [s0, b1, s1], [s0, s1, V(apex, G.tip, white, tipAmt)]);
    termFacets.push(facet(i + 20), facet(i + 40), facet(i + 60));
  }
  // The shadow's stand-in: a plain prism and point (PERF-4).
  const low = (): THREE.BufferGeometry => {
    const p: number[] = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      for (const v of [r0[i]!, r2[j]!, r0[j]!, r0[i]!, r2[i]!, r2[j]!, r2[i]!, apex, r2[j]!]) p.push(v.x, v.y, v.z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    return g;
  };
  const place = { at, rot, glow: o.glow };
  s.add(build(body, bodyFacets), piecePaint, place, low());
  // The termination casts no shadow of its own: the stand-in above already holds the point.
  s.add(build(term, termFacets), piecePaint, { ...place, shadow: false });
  return s;
}

/** A floating double-pointed prism (two pyramids base to base) of radius `r` and height `h`, centred on `at`. */
function prism(s: Shape, at: V3, r: number, h: number, top: Paint, bottom: Paint = top, o: { seg?: number; rot?: V3; glow?: boolean } = {}): Shape {
  const rot = o.rot ?? [0, 0, 0];
  s.cone(r, h * 0.62, top, { at: along(at, rot, h * 0.31), rot, seg: o.seg ?? 4, glow: o.glow });
  const down: V3 = [rot[0] + Math.PI, rot[1], rot[2]];
  return s.cone(r, h * 0.38, bottom, { at: along(at, rot, -h * 0.19), rot: down, seg: o.seg ?? 4, glow: o.glow });
}

/**
 * A cluster of `n` crystals bursting from one root at `at` (SHB-3; owner, round 5: natural clusters, not pencils): the
 * first stands tallest and nearly upright, the rest lean out around it at mixed angles and mixed sizes, a few short and
 * stout, and small ones crowd the shared base. `paints` cycles over the growths; every third one is tipped in the team colour.
 */
function cluster(s: Shape, at: V3, n: number, seed: number, len: number, r: number, paints: readonly Paint[], spread = 0.45): Shape {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rnd(seed, i) * 1.2;
    const t = i === 0 ? 0.06 + 0.08 * rnd(seed, 7) : spread * (0.45 + 0.9 * rnd(seed, i + 40));
    // Mixed sizes: now and then a short, stout one among the long ones.
    const stout = i > 0 && rnd(seed, i + 160) < 0.3;
    const l = i === 0 ? len : len * (stout ? 0.25 + 0.15 * rnd(seed, i + 80) : 0.4 + 0.5 * rnd(seed, i + 80));
    const foot: V3 = [at[0] + Math.cos(a) * r * 0.6 * (i ? 1 : 0), at[1], at[2] + Math.sin(a) * r * 0.6 * (i ? 1 : 0)];
    const w = r * (i === 0 ? 1 : (stout ? 0.85 : 0.55) + 0.3 * rnd(seed, i + 120));
    growth(s, foot, l, w, paints[i % paints.length]!, lean(a, t), i % 3 === 1 ? 'team' : paints[i % paints.length]!);
  }
  // Small crystals crowding the shared base.
  for (let i = 0; i < Math.max(2, Math.round(n / 2)); i++) {
    const a = rnd(seed, i + 200) * Math.PI * 2;
    const d = r * (0.7 + 0.6 * rnd(seed, i + 210));
    growth(s, [at[0] + Math.cos(a) * d, at[1], at[2] + Math.sin(a) * d], len * (0.12 + 0.1 * rnd(seed, i + 220)), r * 0.35, paints[(i + 1) % paints.length]!, lean(a, 0.7 + 0.4 * rnd(seed, i + 230)));
  }
  return s;
}

/** A vein of light along the ground from `a` to `b`, kinked once on the way. */
function vein(s: Shape, a: V3, b: V3, color: number, seed: number, thick = 0.018): void {
  const k = (rnd(seed, 3) - 0.5) * 0.25;
  const m: V3 = [(a[0] + b[0]) / 2 + (b[2] - a[2]) * k, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2 - (b[0] - a[0]) * k];
  s.strut(a, m, thick, color, { glow: true, seg: 4, shadow: false });
  s.strut(m, b, thick, color, { r2: thick * 0.5, glow: true, seg: 4, shadow: false });
}

/**
 * The rooted bed every building grows from, filling a `w` by `h` footprint: a low rounded slab of dark rock with faceted
 * outcrops at its rim, small shards along the edge, and veins of teal and violet light running out from `heart`.
 */
function ground(s: Shape, w: number, h: number, seed: number, heart: readonly [number, number] = [0, 0], veins = 7, natural = true): Shape {
  const n = 16;
  const pts: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const k = 1 - rnd(seed, i) * 0.07;
    pts.push([Math.sign(c) * Math.abs(c) ** 0.35 * (w / 2 - 0.05) * k, Math.sign(sn) * Math.abs(sn) ** 0.35 * (h / 2 - 0.05) * k]);
  }
  s.hull(pts, 0.05, BED, { bevel: 0.02, mottle: natural ? SHB_MOTTLE.bed : undefined });
  // Flat faceted plates of rock over the bed, so its top breaks into facets instead of one glossy sheet.
  const plates = Math.round(w * h * 1.6) + 2;
  for (let i = 0; i < plates; i++) {
    const x = (rnd(seed, i + 200) - 0.5) * (w - 0.6);
    const z = (rnd(seed, i + 220) - 0.5) * (h - 0.6);
    s.rock(0.32 + rnd(seed, i + 240) * 0.18, SLATE, seed + 300 + i, { at: [x, 0.05, z], scale: [1.4, 0.12, 1.4], rough: 0.5, shadow: false, tone: natural ? 0.8 + 0.4 * rnd(seed, i + 260) : undefined, mottle: natural ? SHB_MOTTLE.slate : undefined });
  }
  // Outcrops of dark rock at the rim, and small pale shards breaking through beside them.
  const rim = Math.round((w + h) * 1.6);
  for (let i = 0; i < rim; i++) {
    const a = (i / rim) * Math.PI * 2 + rnd(seed, i + 20) * 0.4;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const x = Math.sign(c) * Math.abs(c) ** 0.35 * (w / 2 - 0.2);
    const z = Math.sign(sn) * Math.abs(sn) ** 0.35 * (h / 2 - 0.2);
    s.rock(0.11 + rnd(seed, i + 30) * 0.07, DEEP, seed + i, { at: [x, 0.07, z], rough: 0.4, scale: [1.2, 0.7, 1.2], tone: natural ? 0.75 + 0.4 * rnd(seed, i + 270) : undefined });
    if (i % 2 === 0) (natural ? growth : crystal)(s, [x * 0.97, 0.05, z * 0.97], 0.16 + rnd(seed, i + 50) * 0.16, 0.04, i % 4 ? MID : PALE, lean(a, 0.5));
  }
  // Veins of light from the heart of the growth out toward the rim.
  for (let i = 0; i < veins; i++) {
    const a = (i / veins) * Math.PI * 2 + rnd(seed, i + 60) * 0.5;
    const c = Math.cos(a);
    const sn = Math.sin(a);
    const end: V3 = [Math.sign(c) * Math.abs(c) ** 0.5 * (w / 2 - 0.12), 0.075, Math.sign(sn) * Math.abs(sn) ** 0.5 * (h / 2 - 0.12)];
    vein(s, [heart[0], 0.075, heart[1]], end, i % 3 === 2 ? VIOLET : TEAL, seed + i);
  }
  return s;
}

/** Seed Core (HQ): a great crown of crystal cupped around a glowing seed that pulses, open to the front. */
function core(): RigDef {
  const c: V3 = [-0.2, 0.06, -0.2];
  return def(3, 3, 2.5, {
    body: () => {
      const s = ground(shape(), 3, 3, 11, [c[0], c[2]], 9);
      // A rocky cradle the seed rests in.
      s.rock(0.55, DEEP, 13, { at: [c[0], 0.2, c[2]], scale: [1.3, 0.6, 1.3], rough: 0.3, mottle: SHB_MOTTLE.shell });
      s.lathe([[0.5, 0], [0.62, 0.12], [0.55, 0.3]], MID, { at: [c[0], 0.2, c[2]], seg: 6 });
      // The crown: great crystals around the seed, tallest at the back, lower toward the front so the seed shows.
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2 + 0.2;
        // Facing the camera (+X +Z, a = PI / 4) the crystals stay short.
        const front = (1 + Math.cos(a - Math.PI / 4)) / 2;
        const len = 2.2 - front * 1.5 + rnd(5, i) * 0.25;
        const paint = i % 3 === 0 ? 'team' : i % 3 === 1 ? PALE : i % 2 ? TEAL : VIOLET;
        const foot: V3 = [c[0] + Math.cos(a) * 0.55, 0.15, c[2] + Math.sin(a) * 0.55];
        growth(s, foot, len, 0.27 - front * 0.08, paint, lean(a, 0.22 + front * 0.25), i % 3 === 1 ? 'team' : paint);
        // A younger crystal grown from the same root, shorter and leaning its own way, so the crown reads as clusters.
        const b = a + (rnd(6, i) - 0.5) * 1.2;
        growth(s, [foot[0] + Math.cos(b) * 0.12, 0.12, foot[2] + Math.sin(b) * 0.12], len * (0.35 + 0.25 * rnd(7, i)), 0.16 - front * 0.04, i % 2 ? MID : LILAC, lean(b, 0.45 + 0.3 * rnd(8, i)));
      }
      // Smaller daughter clusters at three corners, the front corner left open.
      cluster(s, [-1.0, 0.05, -1.0], 5, 17, 1.2, 0.17, [PALE, MID, VIOLET]);
      cluster(s, [0.95, 0.05, -0.95], 4, 19, 0.75, 0.14, [MID, PALE, TEAL]);
      cluster(s, [-0.95, 0.05, 0.95], 4, 23, 0.75, 0.14, [PALE, TEAL, MID]);
      cluster(s, [0.85, 0.05, 0.85], 3, 29, 0.4, 0.1, [PALE, VIOLET]);
      return s;
    },
    seed: () => {
      const s = shape();
      s.rock(0.3, CORE, 31, { rough: 0.15, glow: true, scale: [1, 1.25, 1] });
      prism(s, [0, 0.42, 0], 0.08, 0.26, TEAL, TEAL, { glow: true, seg: 6 });
      return s;
    },
    motes: () => {
      const s = shape();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        prism(s, [Math.cos(a) * 0.62, (i % 2) * 0.18, Math.sin(a) * 0.62], 0.05, 0.18, i % 2 ? VIOLET : 'team', i % 2 ? VIOLET : 'team', { glow: i % 2 === 1 });
      }
      return s;
    },
  }, [
    { geo: 'seed', at: [c[0], 0.82, c[2]], anim: { k: 'breathe', amp: 0.08, rate: 2 } },
    { geo: 'motes', at: [c[0], 1.35, c[2]], anim: { k: 'spin', axis: 'y', rate: 0.5 } },
  ]);
}

/** How far to the side the Prism Well's shard hangs from the pivot it bobs about: a small swing there lifts and drops it. */
const BOB_ARM = 4;

/**
 * Prism Well (power): a great faceted shard floating over a well of light, the building's centrepiece, slowly turning and
 * bobbing, with smaller crystals ringing the well. The rig has no translating animation, so the shard hangs `BOB_ARM`
 * tiles to the side of a pivot that swings it by a few hundredths of a radian: up and down by a few hundredths of a tile.
 */
function well(): RigDef {
  return def(2, 2, 2.4, {
    body: () => {
      const s = ground(shape(), 2, 2, 41, [0, 0], 8, false);
      // The well: a faceted crystal rim around a deep pool of light, rings of teal and violet light in it.
      s.lathe([[0.6, 0], [0.62, 0.1], [0.52, 0.2], [0.44, 0.16]], MID, { seg: 7 });
      s.cyl(0.45, 0.04, CORE, { at: [0, 0.15, 0], seg: 7, glow: true });
      s.ring(0.36, 0.025, TEAL, { at: [0, 0.18, 0], seg: 7, glow: true });
      s.ring(0.22, 0.022, VIOLET, { at: [0, 0.18, 0], seg: 7, glow: true });
      // A thread of light rising from the pool to the shard's point.
      s.cyl(0.025, 0.44, TEAL, { at: [0, 0.39, 0], r2: 0.05, seg: 5, glow: true, shadow: false });
      // The ring of crystals around the well, rooted in the rim and leaning out, taller at the back.
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + 0.2;
        const front = (1 + Math.cos(a - Math.PI / 4)) / 2;
        const paint = i % 4 === 0 ? 'team' : i % 4 === 1 ? PALE : i % 4 === 2 ? TEAL : VIOLET;
        crystal(s, [Math.cos(a) * 0.62, 0.08, Math.sin(a) * 0.62], 0.62 - front * 0.32 + rnd(43, i) * 0.1, 0.08, paint, lean(a, 0.45), i % 4 === 1 ? 'team' : paint);
        crystal(s, [Math.cos(a + 0.35) * 0.7, 0.06, Math.sin(a + 0.35) * 0.7], 0.2 + rnd(44, i) * 0.12, 0.045, i % 2 ? PALE : MID, lean(a + 0.35, 0.7));
      }
      return s;
    },
    shard: () => {
      const s = shape();
      // The great shard: a long five-sided double point, longer above than below, its lit heart showing through the
      // facets, and lesser shards grown onto its flanks, the brightest of them in the team colour.
      s.lathe([[0, -0.6], [0.29, -0.14], [0.36, 0.14], [0.27, 0.66], [0, 1.14]], PALE, { seg: 5 });
      s.lathe([[0, -0.42], [0.17, -0.06], [0.17, 0.36], [0, 0.8]], CORE, { seg: 5, glow: true });
      crystal(s, [0.15, 0.3, 0.12], 0.5, 0.085, 'team', [0.5, 0, -0.55], CORE);
      crystal(s, [-0.12, 0.06, -0.17], 0.44, 0.08, VIOLET, [-0.6, 0, 0.5], 'team');
      crystal(s, [-0.15, 0.42, 0.14], 0.36, 0.06, TEAL, [0.6, 0, 0.45]);
      crystal(s, [0.1, -0.18, -0.14], 0.3, 0.06, TEAL, [-2.4, 0, -0.7], 'team');
      return s;
    },
    motes: () => {
      const s = shape();
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * Math.PI * 2;
        prism(s, [Math.cos(a) * 0.5, (i % 2) * 0.12, Math.sin(a) * 0.5], 0.035, 0.13, i % 2 ? VIOLET : TEAL, i % 2 ? VIOLET : TEAL, { glow: true });
      }
      return s;
    },
  }, [
    {
      at: [0, 1.25, -BOB_ARM],
      anim: { k: 'flap', axis: 'x', amp: 0.012, rate: 1.3 },
      kids: [{ at: [0, 0, BOB_ARM], rot: [0.06, 0, 0.08], kids: [{ geo: 'shard', anim: { k: 'spin', axis: 'y', rate: 0.3 } }] }],
    },
    { geo: 'motes', at: [0, 0.75, 0], anim: { k: 'spin', axis: 'y', rate: -0.6 } },
  ]);
}

/**
 * Root Spire (refinery): a tall spire at the back, ringed by the crystals that grew up beside it, whose thick crystal
 * roots spread over the ground to every edge, lit along their backs. High on the spire floats a crystal Möbius band, a
 * single coil turning slowly, as the Resonance Vault's.
 */
function root(): RigDef {
  const foot: V3 = [-0.55, 0.05, -0.15];
  return def(3, 2, 2.7, {
    body: () => {
      const s = ground(shape(), 3, 2, 53, [foot[0], foot[2]], 0);
      // Roots: thick angular crystal runners from the spire's foot out to the edges, each lit along its back and sprouting
      // a crystal where it bends.
      const ends: [number, number][] = [[1.42, 0.55], [1.42, -0.5], [0.55, 0.88], [0.35, -0.88], [-0.45, 0.9], [-1.42, 0.6], [-1.42, -0.65], [-0.75, -0.9]];
      for (const [i, [x, z]] of ends.entries()) {
        const m: V3 = [(foot[0] + x) / 2 + (rnd(61, i) - 0.5) * 0.3, 0.12, (foot[2] + z) / 2 + (rnd(62, i) - 0.5) * 0.3];
        const a: V3 = [foot[0], 0.2, foot[2]];
        const b: V3 = [x, 0.05, z];
        const paint = i % 2 ? MID : DEEP;
        s.strut(a, m, 0.14, paint, { r2: 0.1, seg: 4 });
        s.strut(m, b, 0.1, paint, { r2: 0.03, seg: 4 });
        s.ball(0.1, paint, { at: m, seg: 4 });
        const light = i % 3 ? TEAL : VIOLET;
        s.strut([a[0], a[1] + 0.12, a[2]], [m[0], m[1] + 0.09, m[2]], 0.022, light, { glow: true, seg: 3, shadow: false });
        s.strut([m[0], m[1] + 0.09, m[2]], [b[0], b[1] + 0.03, b[2]], 0.018, light, { r2: 0.008, glow: true, seg: 3, shadow: false });
        const ang = Math.atan2(m[2] - foot[2], m[0] - foot[0]);
        if (i % 2 === 0) growth(s, m, 0.3 + rnd(63, i) * 0.2, 0.06, i % 4 ? PALE : 'team', lean(ang, 0.4));
      }
      // The mound the spire rises from.
      s.rock(0.5, DEEP, 57, { at: [foot[0], 0.2, foot[2]], scale: [1.2, 0.6, 1.2], rough: 0.3, mottle: SHB_MOTTLE.shell });
      // The spire and the crystals that grew up beside it.
      growth(s, foot, 2.55, 0.3, PALE, [0.03, 0, 0.02], 'team');
      growth(s, [foot[0] + 0.2, 0.1, foot[2] + 0.2], 1.5, 0.19, TEAL, lean(0.8, 0.16), 'team');
      growth(s, [foot[0] - 0.25, 0.1, foot[2] + 0.12], 1.25, 0.17, MID, lean(2.6, 0.2));
      growth(s, [foot[0] + 0.08, 0.1, foot[2] - 0.27], 1.1, 0.16, VIOLET, lean(-1.4, 0.22));
      growth(s, [foot[0] - 0.18, 0.1, foot[2] - 0.18], 0.85, 0.14, 'team', lean(-2.4, 0.3));
      growth(s, [foot[0] + 0.3, 0.1, foot[2] - 0.08], 0.7, 0.12, PALE, lean(-0.2, 0.4), 'team');
      s.ring(0.34, 0.03, TEAL, { at: [foot[0], 0.62, foot[2]], seg: 6, glow: true });
      return s;
    },
    band: () => mobiusBand(ROOT_BAND, 0.25),
  }, [{ at: [foot[0], 1.85, foot[2]], rot: [0.1, 0, 0.07], kids: [{ geo: 'band', anim: { k: 'spin', axis: 'y', rate: 0.35 } }] }]);
}

/** Facet Garden (barracks): rows of low crystal growths in lit furrows, a bud in each row pulsing as the next squad grows. */
function garden(): RigDef {
  const rows = [-0.55, 0, 0.55];
  return def(2, 2, 1.0, {
    body: () => {
      const s = ground(shape(), 2, 2, 71, [-0.75, 0], 0);
      // Lit furrows between the rows.
      for (const z of [-0.28, 0.28]) {
        s.box(1.55, 0.02, 0.06, TEAL, { at: [0, 0.08, z], bevel: 0, glow: true });
        s.box(1.5, 0.03, 0.12, BED, { at: [0, 0.065, z], bevel: 0 });
      }
      // The rows: low ridges of rock planted with crystals, tallest at the back (-X) of each row.
      for (const [r, z] of rows.entries()) {
        s.hull([[-0.75, z - 0.12], [0.75, z - 0.1], [0.8, z], [0.75, z + 0.1], [-0.75, z + 0.12], [-0.8, z]], 0.12, DEEP, { bevel: 0.03, mottle: SHB_MOTTLE.shell });
        for (let i = 0; i < 5; i++) {
          const x = -0.62 + i * 0.31 + (rnd(73, r * 5 + i) - 0.5) * 0.06;
          const len = 0.6 - i * 0.07 - (r === 2 ? 0.1 : 0) + rnd(74, r * 5 + i) * 0.12;
          const paint = (r + i) % 4 === 0 ? VIOLET : (r + i) % 2 ? PALE : TEAL;
          const ang = Math.PI / 2 + (z < 0 ? Math.PI : 0) + (rnd(75, r * 5 + i) - 0.5);
          growth(s, [x, 0.1, z], len, 0.07, paint, lean(ang, 0.15), i === 1 ? 'team' : paint);
          growth(s, [x + 0.08, 0.1, z + (i % 2 ? 0.07 : -0.07)], len * 0.55, 0.045, i % 2 ? MID : PALE, lean(ang + 0.6, 0.45));
        }
      }
      // A taller mother crystal at the back corner.
      cluster(s, [-0.75, 0.05, -0.8], 4, 77, 0.95, 0.12, [PALE, 'team', TEAL]);
      return s;
    },
    bud: () => prism(shape(), [0, 0, 0], 0.07, 0.24, CORE, CORE, { glow: true, seg: 6 }),
  }, rows.map((z, i) => ({ geo: 'bud', at: [0.62, 0.32, z] as V3, anim: { k: 'breathe' as const, amp: 0.22, rate: 2.2 + i * 0.5 } })));
}

/** Half a geode at `c` split open toward `n`: a faceted rock shell, a lit face, and a ring of crystal teeth around a glowing heart. */
function geodeHalf(s: Shape, c: V3, r: number, n: V3, seed: number, face: number): void {
  const nn = new THREE.Vector3(...n).normalize();
  const shell = toward([-nn.x, -nn.y, -nn.z]);
  s.ball(r, DEEP, { at: c, rot: shell, cut: 0.5, seg: 7, mottle: SHB_MOTTLE.shell });
  s.ball(r * 1.02, MID, { at: c, rot: shell, cut: 0.22, seg: 7, mottle: SHB_MOTTLE.shell });
  const rot = toward(n);
  // The split face: a pale crystal rim, a band of violet, and the lit heart.
  s.cyl(r * 0.98, 0.05, PALE, { at: c, rot, seg: 7 });
  s.cyl(r * 0.78, 0.03, face, { at: along(c, rot, 0.03), rot, seg: 7, glow: true });
  s.cyl(r * 0.42, 0.03, CORE, { at: along(c, rot, 0.045), rot, seg: 7, glow: true });
  // Teeth: crystals growing out of the lit face from its rim, leaning in toward the heart.
  const u = new THREE.Vector3(1, 0, 0).applyEuler(new THREE.Euler(...rot));
  const v = new THREE.Vector3(0, 0, 1).applyEuler(new THREE.Euler(...rot));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rnd(seed, i) * 0.3;
    const radial = u.clone().multiplyScalar(Math.cos(a)).addScaledVector(v, Math.sin(a));
    const at = new THREE.Vector3(...c).addScaledVector(radial, r * 0.72).addScaledVector(nn, 0.03);
    const dir = nn.clone().addScaledVector(radial, -0.55);
    const paint = i % 3 === 0 ? 'team' : i % 3 === 1 ? PALE : VIOLET;
    growth(s, [at.x, at.y, at.z], r * (0.35 + rnd(seed, i + 9) * 0.25), r * 0.09, paint, toward([dir.x, dir.y, dir.z]));
  }
}

/** Geode Forge (factory): a huge geode split in two, its halves open toward the front, a molten heart hanging between them. */
function forge(): RigDef {
  return def(3, 3, 2.0, {
    body: () => {
      const s = ground(shape(), 3, 3, 83, [0.1, 0.1], 9);
      // The back half stands, its split face turned to the camera; the front half has fallen open like a bowl.
      geodeHalf(s, [-0.45, 0.85, -0.45], 0.9, [1, 0.35, 1], 85, VIOLET);
      geodeHalf(s, [0.6, 0.22, 0.6], 0.55, [-0.35, 1, -0.35], 87, TEAL);
      // Shards thrown off by the split, and crystals growing around the base.
      cluster(s, [0.95, 0.05, -0.85], 4, 89, 0.7, 0.12, [PALE, TEAL, MID]);
      cluster(s, [-0.9, 0.05, 0.9], 4, 91, 0.7, 0.12, [MID, PALE, VIOLET]);
      for (let i = 0; i < 4; i++) s.rock(0.12, MID, 93 + i, { at: [0.2 + i * 0.25, 0.1, -0.2 - i * 0.12], rough: 0.5 });
      return s;
    },
    heart: () => {
      const s = shape();
      s.rock(0.2, CORE, 97, { rough: 0.2, glow: true });
      for (let i = 0; i < 3; i++) s.ring(0.28 + i * 0.05, 0.012, i === 1 ? VIOLET : TEAL, { rot: [0.5 * i, 0, 0.4], seg: 6, glow: true });
      return s;
    },
  }, [{ geo: 'heart', at: [0.15, 0.85, 0.15], anim: { k: 'breathe', amp: 0.1, rate: 3.2 } }]);
}

/** Refractor (defence): a short crystal pillar with a prism head that turns to its target and fires light from its point. */
function refractor(): RigDef {
  return def(1, 1, 1.05, {
    body: () => {
      const s = shape();
      s.cyl(0.46, 0.07, BED, { at: [0, 0.035, 0], seg: 6 });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + 0.3;
        s.rock(0.09, DEEP, 101 + i, { at: [Math.cos(a) * 0.36, 0.07, Math.sin(a) * 0.36], rough: 0.4 });
        crystal(s, [Math.cos(a) * 0.3, 0.05, Math.sin(a) * 0.3], 0.18 + (i % 2) * 0.12, 0.05, i % 2 ? PALE : TEAL, lean(a, 0.55));
      }
      // The pillar: a slim hexagonal crystal bound by three leaning ones, a team band round it.
      s.lathe([[0.15, 0], [0.17, 0.08], [0.13, 0.55], [0.08, 0.6]], MID, { at: [0, 0.05, 0], seg: 6 });
      s.lathe([[0.165, 0.14], [0.16, 0.22]], 'team', { at: [0, 0.05, 0], seg: 6 });
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.5;
        crystal(s, [Math.cos(a) * 0.16, 0.05, Math.sin(a) * 0.16], 0.55, 0.07, i === 0 ? 'team' : PALE, lean(a, 0.18), PALE);
      }
      s.ring(0.12, 0.018, TEAL, { at: [0, 0.6, 0], seg: 6, glow: true });
      return s;
    },
    head: () => {
      const s = shape();
      // A long three-sided prism along +X, pointed at both ends: a lit lens at the front, the team colour at the back.
      s.tube(0.14, 0.4, PALE, { seg: 3, rot: [Math.PI / 6, 0, 0] });
      s.cone(0.14, 0.22, PINK, { at: [0.31, 0, 0], rot: [Math.PI / 6, 0, -Math.PI / 2], seg: 3 });
      s.cone(0.14, 0.16, 'team', { at: [-0.28, 0, 0], rot: [Math.PI / 6, 0, Math.PI / 2], seg: 3 });
      s.ball(0.08, CORE, { at: [0.1, 0, 0], seg: 6, glow: true });
      s.cone(0.035, 0.09, PINK, { at: [0.44, 0, 0], rot: [0, 0, -Math.PI / 2], seg: 4, glow: true });
      for (const z of [0.12, -0.12]) s.cone(0.05, 0.26, VIOLET, { at: [-0.08, 0.08, z], rot: [z > 0 ? 0.7 : -0.7, 0, 0.6], seg: 4 });
      return s;
    },
    halo: () => {
      const s = shape();
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2;
        prism(s, [Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25], 0.03, 0.12, VIOLET, VIOLET, { glow: true });
      }
      return s;
    },
  }, [
    { geo: 'halo', at: [0, 0.62, 0], anim: { k: 'spin', axis: 'y', rate: 1.2 } },
    { anim: { k: 'turret' }, at: [0, 0.8, 0], geo: 'head', kids: [{ muzzle: true, at: [0.48, 0, 0] }] },
  ], { weapon: 'prism' });
}

/**
 * A floating Möbius band's centre line (SHB-3): it circles its axis `loops` times (one coil, or two at different radii
 * and heights) at radius `r`, the loops `dr` apart in radius, rising and falling by `dy`.
 */
interface Mobius {
  loops: 1 | 2;
  r: number;
  dr: number;
  dy: number;
}

/** A point on a band's centre line at `t` (0..1 over all its loops). */
function mobiusAt(m: Mobius, t: number): THREE.Vector3 {
  const th = t * Math.PI * 2 * m.loops;
  const r = m.r + m.dr * Math.cos(t * Math.PI * 2);
  return new THREE.Vector3(Math.cos(th) * r, m.dy * Math.sin(t * Math.PI * 2 * (m.loops === 1 ? 2 : 1)), Math.sin(th) * r);
}

/**
 * A sweep of the cross-section `section` (points across the band's width `s` and through its thickness `p`) along the
 * band's centre line from `t0` to `t1` in `n` steps. The section turns by half a turn over the whole length (t 0..1),
 * so the band joins itself flipped: one Möbius surface with a single edge.
 */
function mobiusSweep(m: Mobius, t0: number, t1: number, n: number, section: readonly (readonly [number, number])[]): THREE.BufferGeometry {
  const rings: THREE.Vector3[][] = [];
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    const c = mobiusAt(m, t);
    const tan = mobiusAt(m, t + 1e-4).sub(mobiusAt(m, t - 1e-4)).normalize();
    const u = Y.clone().addScaledVector(tan, -Y.dot(tan)).normalize();
    const v = new THREE.Vector3().crossVectors(tan, u);
    const phi = Math.PI * t;
    const sAxis = u.clone().multiplyScalar(Math.cos(phi)).addScaledVector(v, Math.sin(phi));
    const pAxis = u.clone().multiplyScalar(-Math.sin(phi)).addScaledVector(v, Math.cos(phi));
    rings.push(section.map(([sv, pv]) => c.clone().addScaledVector(sAxis, sv).addScaledVector(pAxis, pv)));
  }
  const pos: number[] = [];
  const k = section.length;
  const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, d: THREE.Vector3): void => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
  };
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) quad(rings[i]![j]!, rings[i + 1]![j]!, rings[i + 1]![(j + 1) % k]!, rings[i]![(j + 1) % k]!);
  // A piece that does not run the whole length is capped at both ends.
  if (t1 - t0 < 1) for (const [r, flip] of [[rings[0]!, true], [rings[n]!, false]] as const) for (let j = 1; j < k - 1; j++) {
    const [a, b, c] = flip ? [r[0]!, r[j + 1]!, r[j]!] : [r[0]!, r[j]!, r[j + 1]!];
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

/** A flat section `w` wide and `th` thick, centred `s0` across the band, with a faceted crown on each face. */
const band = (w: number, th: number, s0 = 0): [number, number][] => [[s0 - w / 2, 0], [s0, -th / 2], [s0 + w / 2, 0], [s0, th / 2]];

/**
 * A floating crystal Möbius band (SHB-3), as the Resonance Vault, the Root Spire and the Starfall Engine wear: pale
 * crystal `w` wide, light along its single edge (teal on one pass, violet on the other, where the half twist hands it
 * over), and the team colour on a stretch of each pass. Hung on a node that turns it slowly about Y.
 */
function mobiusBand(m: Mobius, w: number, th = 0.06): Shape {
  const s = shape();
  const n = 28 * m.loops;
  s.add(mobiusSweep(m, 0, 1, n, band(w, th)), PALE);
  s.add(mobiusSweep(m, 0, 1, n, band(0.04, 0.04, w / 2)), TEAL, { glow: true });
  s.add(mobiusSweep(m, 0, 1, n, band(0.04, 0.04, -w / 2)), VIOLET, { glow: true });
  for (const t of m.loops === 2 ? [0.18, 0.68] : [0.1, 0.6]) s.add(mobiusSweep(m, t, t + 0.16 / m.loops + 0.04, 9, band(w * 0.85, th + 0.04)), 'team');
  return s;
}

/** The bands: the Root Spire's single coil high on its spire, the Vault's single coil, the Starfall Engine's double coil. */
export const ROOT_BAND: Mobius = { loops: 1, r: 0.54, dr: 0, dy: 0.06 };
export const VAULT_BAND: Mobius = { loops: 1, r: 0.52, dr: 0, dy: 0.07 };
export const STARFALL_BAND: Mobius = { loops: 2, r: 0.64, dr: 0.15, dy: 0.34 };

/**
 * Resonance Vault (lab): a glowing column on a stepped plinth, ringed by one floating crystal Möbius band, a single
 * coil with its half twist, turning slowly, clear of the column and the plinth.
 */
function vault(): RigDef {
  const c: V3 = [-0.08, 0, -0.08];
  return def(2, 2, 1.9, {
    body: () => {
      const s = ground(shape(), 2, 2, 111, [c[0], c[2]], 6);
      // A stepped crystal plinth.
      s.lathe([[0.55, 0], [0.58, 0.1], [0.45, 0.2], [0.42, 0.26], [0.3, 0.3]], MID, { at: [c[0], 0.06, c[2]], seg: 6, mottle: SHB_MOTTLE.shell });
      // The resonating column the rings hang around.
      growth(s, [c[0], 0.3, c[2]], 1.55, 0.11, CORE, [0, 0, 0], CORE, { glow: true });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        growth(s, [c[0] + Math.cos(a) * 0.35, 0.25, c[2] + Math.sin(a) * 0.35], 0.4, 0.07, i % 2 ? PALE : 'team', lean(a, 0.4));
      }
      // Crystals at the corners keep the footprint.
      cluster(s, [-0.75, 0.05, -0.75], 3, 113, 0.75, 0.11, [PALE, VIOLET, MID]);
      cluster(s, [0.72, 0.05, -0.72], 3, 115, 0.45, 0.09, [MID, TEAL]);
      cluster(s, [-0.72, 0.05, 0.72], 3, 117, 0.45, 0.09, [TEAL, PALE]);
      return s;
    },
    band: () => mobiusBand(VAULT_BAND, 0.3),
  }, [
    { at: [c[0], 1.12, c[2]], rot: [0.05, 0, -0.04], kids: [{ geo: 'band', anim: { k: 'spin', axis: 'y', rate: 0.35 } }] },
  ]);
}

/**
 * Starfall Engine (superweapon): a tall crystal needle rising from a cracked, light-filled base, wound round by a
 * floating crystal Möbius band that circles it twice before joining itself, turning slowly.
 */
function cascade(): RigDef {
  const c: V3 = [-0.25, 0, -0.25];
  return def(3, 3, 3.4, {
    body: () => {
      const s = ground(shape(), 3, 3, 121, [c[0], c[2]], 10);
      // The cracked base: broken slabs of crystal heaved up around a pit of light.
      s.cyl(0.6, 0.04, CORE, { at: [c[0], 0.09, c[2]], seg: 7, glow: true });
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + 0.2;
        const x = c[0] + Math.cos(a) * 0.78;
        const z = c[2] + Math.sin(a) * 0.78;
        s.rock(0.34, i % 2 ? DEEP : MID, 123 + i, { at: [x, 0.18, z], rot: [lean(a, 0.35)[0], -a, lean(a, 0.35)[2]], scale: [0.7, 1.3 + rnd(123, i) * 0.5, 1.2], rough: 0.45, mottle: SHB_MOTTLE.shell });
        // Light pouring up through the cracks between the slabs.
        const b = a + Math.PI / 7;
        s.box(0.32, 0.02, 0.05, i % 2 ? VIOLET : TEAL, { at: [c[0] + Math.cos(b) * 0.85, 0.1, c[2] + Math.sin(b) * 0.85], rot: [0, -b, 0], bevel: 0, glow: true });
        growth(s, [c[0] + Math.cos(b) * 0.66, 0.06, c[2] + Math.sin(b) * 0.66], 0.5 + rnd(124, i) * 0.3, 0.08, i % 3 === 0 ? 'team' : i % 2 ? PALE : VIOLET, lean(b, 0.4));
      }
      // The needle: a long, slender crystal held by four buttress crystals.
      growth(s, [c[0], 0.05, c[2]], 3.2, 0.2, PALE, [0, 0, 0], CORE);
      // The charge, seen through the needle's facets.
      s.cyl(0.07, 2.4, TEAL, { at: [c[0], 1.35, c[2]], r2: 0.11, seg: 6, glow: true });
      s.lathe([[0.205, 1.0], [0.215, 1.12]], 'team', { at: [c[0], 0.05, c[2]], seg: 6 });
      s.lathe([[0.19, 1.9], [0.2, 2.0]], 'team', { at: [c[0], 0.05, c[2]], seg: 6 });
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        growth(s, [c[0] + Math.cos(a) * 0.32, 0.05, c[2] + Math.sin(a) * 0.32], 1.3, 0.15, i % 2 ? MID : TEAL, lean(a + Math.PI, 0.12), 'team');
      }
      // Lesser needles at the far corners.
      cluster(s, [1.0, 0.05, -1.0], 3, 127, 0.8, 0.12, [PALE, VIOLET, MID]);
      cluster(s, [-1.0, 0.05, 1.0], 3, 129, 0.8, 0.12, [MID, TEAL, PALE]);
      cluster(s, [0.95, 0.05, 0.95], 3, 131, 0.4, 0.09, [PALE, TEAL]);
      return s;
    },
    band: () => mobiusBand(STARFALL_BAND, 0.26),
    tip: () => prism(shape(), [0, 0, 0], 0.12, 0.42, CORE, TEAL, { glow: true, seg: 6 }),
  }, [
    { at: [c[0], 1.8, c[2]], rot: [0.04, 0, 0.05], kids: [{ geo: 'band', anim: { k: 'spin', axis: 'y', rate: 0.3 } }] },
    { geo: 'tip', at: [c[0], 3.45, c[2]], anim: { k: 'breathe', amp: 0.2, rate: 3.5 } },
  ]);
}

/**
 * The Root Spire's dock (ECO-7, R3D-22): roots from the spire's wall reach across the pad to a glowing hexagonal pool at
 * its foot, ringed by low crystals (low enough for a Tumbler to roll over), where Tumblers unload.
 */
function rootDock(): RigDef {
  return def(1, 1, 0.4, {
    body: () => {
      const s = shape();
      const mx = -SHB_DOCK_INTAKE.shb_root!;
      s.cyl(0.47, 0.04, SLATE, { at: [0, 0.02, 0], seg: 6 });
      for (let i = 0; i < 3; i++) s.rock(0.2, SLATE, 141 + i, { at: [0.15, 0.04, -0.25 + i * 0.25], scale: [1.4, 0.12, 1.4], rough: 0.5, shadow: false });
      // Two guide crystals at the wall's corners, clear of the Tumbler's sides, tipped in the team colour.
      for (const z of [0.42, -0.42]) {
        crystal(s, [-0.4, 0.03, z], 0.5, 0.07, PALE, [z > 0 ? 0.3 : -0.3, 0, 0.15], 'team');
        crystal(s, [-0.3, 0.03, z * 0.95], 0.26, 0.05, TEAL, [z > 0 ? 0.6 : -0.6, 0, -0.2]);
      }
      // The intake: a pool of light in a crystal lip at the wall.
      s.lathe([[0.3, 0], [0.31, 0.05], [0.25, 0.08]], MID, { at: [mx + 0.05, 0.03, 0], seg: 6 });
      s.cyl(0.25, 0.03, CORE, { at: [mx + 0.05, 0.08, 0], seg: 6, glow: true });
      s.ring(0.17, 0.018, TEAL, { at: [mx + 0.05, 0.1, 0], seg: 6, glow: true });
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
        if (Math.cos(a) > 0.6) continue; // the side the Tumbler rolls in from stays open
        crystal(s, [mx + 0.05 + Math.cos(a) * 0.3, 0.03, Math.sin(a) * 0.3], 0.16 + (i % 2) * 0.06, 0.04, i % 2 ? 'team' : PALE, lean(a, 0.6));
      }
      // Roots from the wall across the pad, lit along their backs.
      for (const z of [0.36, -0.36]) {
        s.strut([-0.5, 0.08, z * 0.6], [0.35, 0.03, z], 0.05, MID, { r2: 0.02, seg: 4 });
        s.strut([-0.5, 0.12, z * 0.6], [0.3, 0.05, z], 0.012, TEAL, { glow: true, seg: 3, shadow: false });
      }
      return s;
    },
  });
}

/** How far in from the pad's centre the Root Spire's intake takes the load (as `DOCK_INTAKE` in buildings3d.ts). */
export const SHB_DOCK_INTAKE: Readonly<Record<string, number>> = { shb_root: 0.45 };

/** The Root Spire's dock model (as `DOCK_RIGS` in buildings3d.ts), in the crystal style (SHB-4). */
export const SHB_DOCK_RIGS: Readonly<Record<string, () => RigDef>> = crystalRigs({ shb_root: rootDock });

/** Shardborn building models by kind (SHB-3), every one in the crystal style (SHB-4). Same shape as `BUILDING_RIGS`. */
export const SHB_BUILDING_RIGS: Readonly<Record<string, () => RigDef>> = crystalRigs({
  shb_core: core,
  shb_well: well,
  shb_root: root,
  shb_garden: garden,
  shb_forge: forge,
  shb_refractor: refractor,
  shb_vault: vault,
  shb_cascade: cascade,
});
