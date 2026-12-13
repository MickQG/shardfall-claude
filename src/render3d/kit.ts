import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Procedural model kit (R3D-3): models are shaped from bevelled plates, cylinders, domes, lathed shells and extruded
 * hull outlines, each painted with a colour, the owner's team colour, or a glowing colour. A shape is built once per
 * team into two merged geometries: lit (shaded, shadow-casting) and glow (unlit, bright, picked up by bloom).
 * World axes: X forward, Y up, Z to the model's right; one tile is one unit.
 */

export type V3 = readonly [number, number, number];
/** A colour, the team colour, or the team colour sunk into dark chitin (large alien shells). */
export type Paint = number | 'team' | 'teamDark';

export interface PieceOpts {
  at?: V3;
  /** Euler rotation in radians (XYZ order). */
  rot?: V3;
  scale?: V3;
  /** Drawn unlit and bright (bloom picks it up). */
  glow?: boolean;
  /** False for a detail lying on a bigger part, whose own shadow already covers it: it casts none (PERF-4). */
  shadow?: boolean;
  /** A brightness multiplier on the whole piece (1 is its paint as given): plates of one colour that differ a little. */
  tone?: number;
  /** Colour mottling over the piece (R3D-34; owner, round 5): see `Mottle`. Free in triangles. */
  mottle?: Mottle;
}

/**
 * Colour mottling painted into a piece's vertex colours (R3D-34; owner, 2026-12-06): smooth value noise over the model's
 * own space, `scale` tiles across a blotch, darkening and lightening the paint by up to `amount` and, where the noise is
 * high, drifting toward the colour `to` by up to `toAmount` (and where it is low toward `light`, if given). It follows position only, so vertices that meet keep one colour
 * and nothing shimmers; it costs no triangles and no shader.
 */
export interface Mottle {
  amount: number;
  scale: number;
  to?: number;
  toAmount?: number;
  light?: number;
  seed?: number;
}

/**
 * Per-vertex colour that a piece's own geometry can carry (the Shardborn's natural crystals, SHB-3): a float attribute
 * `shade` multiplies the paint, and a four-float attribute `tint` (r, g, b, amount) blends it toward a colour first.
 * `Shape.build` reads them and then drops them, so the merged geometry is as before. `tint2` blends again on top.
 */
export const SHADE_ATTR = 'shade';
export const TINT_ATTR = 'tint';
/** A second blend, applied after `tint` (same layout): a crystal's colour zoning, then its light and shadow. */
export const TINT2_ATTR = 'tint2';

interface Piece {
  geo: THREE.BufferGeometry;
  paint: Paint;
  glow: boolean;
  tone?: number;
  mottle?: Mottle;
  /** A plainer version of the same piece (square edges, fewer sides), the one a shadow is cast from (PERF-4). */
  low?: THREE.BufferGeometry;
  /** The piece's own size when its world box overstates it (a slanted rod), for the small-part test (PERF-4). */
  size?: V3;
  /** Casts no shadow of its own (PERF-4). */
  noShadow?: boolean;
}

export interface Built {
  lit: THREE.BufferGeometry | null;
  glow: THREE.BufferGeometry | null;
  /** Top of the shape in local units. */
  top: number;
  triangles: number;
  /** Position-only stand-in for the whole shape's shadow (PERF-4): plainer pieces, and none for the small ones. */
  shadow?: THREE.BufferGeometry | null;
  /** Triangles of the shadow stand-in. */
  shadowTriangles?: number;
}

/** A piece whose longest side is under this (tiles) casts no shadow: it is a few pixels at play zoom (PERF-4). */
export const SHADOW_MIN_LONG = 0.1;
/** A piece whose second longest side is under this (tiles) is a rod too thin for its shadow to show (PERF-4). */
export const SHADOW_MIN_MID = 0.03;

/** Whether a piece of this bounding size (tiles) casts a shadow (PERF-4): small parts cast none. */
export function castsShadow(size: V3): boolean {
  const [a, b] = [...size].sort((x, y) => y - x) as [number, number, number];
  return a >= SHADOW_MIN_LONG && b >= SHADOW_MIN_MID;
}

/** Sides of a round piece in its shadow stand-in. */
const LOW_SEG = 6;

/** Pieces smaller than this (tiles) get less geometric detail. */
const SMALL = 0.1;
/** Round segments for a piece of radius `r`: tiny pins and barrels need only five or six sides. */
const segs = (wanted: number, r: number): number => (r < 0.02 ? Math.min(wanted, 5) : r < 0.05 ? Math.min(wanted, 7) : wanted);

const tmpColor = new THREE.Color();
const tmpTint = new THREE.Color();
const SHADE = new THREE.Color(0x2e1a2a);

const smooth = (t: number): number => t * t * (3 - 2 * t);
/** Smooth 3D value noise in [0, 1) from `hash3` at integer lattice points (render-side only; deterministic). */
export function valueNoise(x: number, y: number, z: number, seed = 0): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const fx = smooth(x - x0);
  const fy = smooth(y - y0);
  const fz = smooth(z - z0);
  const h = (i: number, j: number, k: number): number => hash3(x0 + i + seed * 131, y0 + j, z0 + k);
  const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
  return lerp(
    lerp(lerp(h(0, 0, 0), h(1, 0, 0), fx), lerp(h(0, 1, 0), h(1, 1, 0), fx), fy),
    lerp(lerp(h(0, 0, 1), h(1, 0, 1), fx), lerp(h(0, 1, 1), h(1, 1, 1), fx), fy),
    fz,
  );
}

function paintColor(p: Paint, team: number): THREE.Color {
  if (p === 'team') return tmpColor.setHex(team);
  if (p === 'teamDark') return tmpColor.setHex(team).lerp(SHADE, 0.62);
  return tmpColor.setHex(p);
}

/** Collects pieces; `build` merges them per material. Pure apart from three.js allocations. */
export class Shape {
  readonly pieces: Piece[] = [];

  /** Add any geometry (it is owned by the shape afterwards). */
  add(geo: THREE.BufferGeometry, paint: Paint, o: PieceOpts = {}, low?: THREE.BufferGeometry): this {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(...(o.at ?? [0, 0, 0])),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(...(o.rot ?? [0, 0, 0]))),
      new THREE.Vector3(...(o.scale ?? [1, 1, 1])),
    );
    geo.applyMatrix4(m);
    low?.applyMatrix4(m);
    this.pieces.push({ geo, paint, glow: !!o.glow, low, noShadow: o.shadow === false, tone: o.tone, mottle: o.mottle });
    return this;
  }

  /**
   * A box with chamfered edges (bevel as a fraction of the smallest side, 0 for sharp), centred on `at`. Detail follows
   * size: pieces under a tenth of a tile are a few pixels at RTS zoom, so they stay plain boxes (12 triangles, not 108).
   */
  box(w: number, h: number, d: number, paint: Paint, o: PieceOpts & { bevel?: number } = {}): this {
    const bevel = o.bevel ?? 0.18;
    const r = Math.min(w, h, d) * Math.min(0.45, bevel);
    const rounded = r > 0.0015 && Math.max(w, h, d) >= SMALL;
    const geo = rounded ? new RoundedBoxGeometry(w, h, d, 1, r) : new THREE.BoxGeometry(w, h, d);
    return this.add(geo, paint, o, rounded ? new THREE.BoxGeometry(w, h, d) : undefined);
  }

  /** A cylinder along Y (top radius r, bottom radius r2), centred on `at`. */
  cyl(r: number, h: number, paint: Paint, o: PieceOpts & { r2?: number; seg?: number; open?: boolean } = {}): this {
    const seg = segs(o.seg ?? 10, Math.max(r, o.r2 ?? r));
    return this.add(new THREE.CylinderGeometry(r, o.r2 ?? r, h, seg, 1, !!o.open), paint, o, seg > LOW_SEG ? new THREE.CylinderGeometry(r, o.r2 ?? r, h, LOW_SEG, 1, !!o.open) : undefined);
  }

  /** A limb from point `a` to point `b` (a tapered cylinder, `r` at a and `r2` at b), so joints always meet. */
  strut(a: V3, b: V3, r: number, paint: Paint, o: { r2?: number; seg?: number; glow?: boolean; shadow?: boolean } = {}): this {
    const from = new THREE.Vector3(...a);
    const dir = new THREE.Vector3(...b).sub(from);
    const len = dir.length();
    const seg = segs(o.seg ?? 6, Math.max(r, o.r2 ?? r));
    const geo = new THREE.CylinderGeometry(o.r2 ?? r, r, len, seg);
    const low = seg > 4 ? new THREE.CylinderGeometry(o.r2 ?? r, r, len, 4) : undefined;
    const m = new THREE.Matrix4().compose(from.addScaledVector(dir, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize()), new THREE.Vector3(1, 1, 1));
    geo.applyMatrix4(m);
    low?.applyMatrix4(m);
    // A slanted rod's box is much wider than the rod: judge its shadow by its own length and thickness (PERF-4).
    const thick = 2 * Math.max(r, o.r2 ?? r);
    this.pieces.push({ geo, paint, glow: !!o.glow, low, size: [thick, len, thick], noShadow: o.shadow === false });
    return this;
  }

  /** A cylinder lying along X (barrels, axles), centred on `at`. */
  tube(r: number, len: number, paint: Paint, o: PieceOpts & { r2?: number; seg?: number } = {}): this {
    const seg = segs(o.seg ?? 8, Math.max(r, o.r2 ?? r));
    const geo = new THREE.CylinderGeometry(o.r2 ?? r, r, len, seg);
    geo.rotateZ(-Math.PI / 2);
    const low = seg > LOW_SEG ? new THREE.CylinderGeometry(o.r2 ?? r, r, len, LOW_SEG) : undefined;
    low?.rotateZ(-Math.PI / 2);
    return this.add(geo, paint, o, low);
  }

  /** A sphere (use `scale` for ellipsoids), optionally cut to its upper part (`cut` 0..1 of the height kept). */
  ball(r: number, paint: Paint, o: PieceOpts & { seg?: number; cut?: number } = {}): this {
    const seg = segs(o.seg ?? 10, r * Math.max(...(o.scale ?? [1, 1, 1])));
    const theta = o.cut ? Math.PI * o.cut : Math.PI;
    const low = seg > LOW_SEG ? new THREE.SphereGeometry(r, LOW_SEG, 4, 0, Math.PI * 2, 0, theta) : undefined;
    return this.add(new THREE.SphereGeometry(r, seg, Math.max(4, Math.round(seg * 0.7)), 0, Math.PI * 2, 0, theta), paint, o, low);
  }

  cone(r: number, h: number, paint: Paint, o: PieceOpts & { seg?: number } = {}): this {
    const seg = o.seg ?? 8;
    return this.add(new THREE.ConeGeometry(r, h, seg), paint, o, seg > LOW_SEG ? new THREE.ConeGeometry(r, h, LOW_SEG) : undefined);
  }

  /** A shell of revolution around Y from (radius, height) points, bottom to top. */
  lathe(points: readonly (readonly [number, number])[], paint: Paint, o: PieceOpts & { seg?: number } = {}): this {
    const pts = points.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y));
    const seg = o.seg ?? 12;
    return this.add(new THREE.LatheGeometry(pts, seg), paint, o, seg > LOW_SEG + 2 ? new THREE.LatheGeometry(pts, LOW_SEG + 2) : undefined);
  }

  /** A ring (torus) lying flat in XZ. */
  ring(r: number, tube: number, paint: Paint, o: PieceOpts & { seg?: number } = {}): this {
    const geo = new THREE.TorusGeometry(r, tube, 5, o.seg ?? 16);
    geo.rotateX(Math.PI / 2);
    const low = new THREE.TorusGeometry(r, tube, 3, Math.min(o.seg ?? 16, 10));
    low.rotateX(Math.PI / 2);
    return this.add(geo, paint, o, low);
  }

  /**
   * An outline in the ground plane (x forward, z right) extruded up by `h`, with bevelled edges, standing on `at`.
   * The workhorse for hulls, turrets and armour plates.
   */
  hull(outline: readonly (readonly [number, number])[], h: number, paint: Paint, o: PieceOpts & { bevel?: number } = {}): this {
    const bevel = Math.min(o.bevel ?? 0.02, h / 3);
    const shape = new THREE.Shape(outline.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, h - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4 });
    // Extrusion runs along +Z from the XY shape; turn it to run up +Y with the outline's z kept.
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, bevel, 0);
    // The shadow's version is the same outline without the bevel (square edges, a third of the triangles).
    const low = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, h), bevelEnabled: false, curveSegments: 1 });
    low.rotateX(-Math.PI / 2);
    return this.add(geo, paint, o, low);
  }

  /**
   * A side profile (x forward, y up) extruded across the model's width (z), with bevelled edges, centred on `at`.
   * Used for sloped hulls, roofs and wedges.
   */
  slab(profile: readonly (readonly [number, number])[], width: number, paint: Paint, o: PieceOpts & { bevel?: number } = {}): this {
    const bevel = Math.min(o.bevel ?? 0.02, width / 3);
    const shape = new THREE.Shape(profile.map(([x, y]) => new THREE.Vector2(x, y)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, width - bevel * 2), bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, curveSegments: 4 });
    geo.translate(0, 0, -width / 2 + bevel);
    const low = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.001, width), bevelEnabled: false, curveSegments: 1 });
    low.translate(0, 0, -width / 2);
    return this.add(geo, paint, o, low);
  }

  /**
   * A faceted solid: the convex hull of the given corner points, every face flat and sharp-edged (the Hornet's sealed
   * stealth hull, HRN-3). Its shadow is the same few triangles.
   */
  facets(points: readonly V3[], paint: Paint, o: PieceOpts = {}): this {
    const pts = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
    return this.add(new ConvexGeometry(pts), paint, o, new ConvexGeometry(pts));
  }

  /** A half cylinder lying along X with its flat side down (hangar roofs, arches). */
  arch(r: number, len: number, paint: Paint, o: PieceOpts & { seg?: number } = {}): this {
    const geo = new THREE.CylinderGeometry(r, r, len, o.seg ?? 14, 1, false, 0, Math.PI);
    geo.rotateZ(Math.PI / 2);
    const seg = o.seg ?? 14;
    const low = seg > 8 ? new THREE.CylinderGeometry(r, r, len, 8, 1, false, 0, Math.PI) : undefined;
    low?.rotateZ(Math.PI / 2);
    return this.add(geo, paint, o, low);
  }

  /** A faceted rock: an icosahedron with its corners pushed in and out by a deterministic hash of `seed`. */
  rock(r: number, paint: Paint, seed: number, o: PieceOpts & { detail?: number; rough?: number } = {}): this {
    const geo = new THREE.IcosahedronGeometry(r, o.detail ?? 0);
    const pos = geo.attributes.position!;
    const rough = o.rough ?? 0.35;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      // Copies of one corner share a position, so they move together and the rock stays closed.
      const k = 1 - rough / 2 + rough * hash3(Math.round(x * 1000) + seed * 7919, Math.round(y * 1000), Math.round(z * 1000));
      pos.setXYZ(i, x * k, y * k * 0.8, z * k);
    }
    geo.computeVertexNormals();
    return this.add(geo, paint, o);
  }

  /** Build merged lit and glow geometry in a team colour. */
  build(team: number): Built {
    const lit: THREE.BufferGeometry[] = [];
    const glow: THREE.BufferGeometry[] = [];
    const shade: THREE.BufferGeometry[] = [];
    let top = 0;
    let triangles = 0;
    for (const p of this.pieces) {
      const g = p.geo.index ? p.geo.toNonIndexed() : p.geo.clone();
      const shadeAt = g.attributes[SHADE_ATTR];
      const tintAt = g.attributes[TINT_ATTR];
      const tint2At = g.attributes[TINT2_ATTR];
      const keep = new Set(['position', 'normal', SHADE_ATTR, TINT_ATTR, TINT2_ATTR]);
      for (const name of Object.keys(g.attributes)) if (!keep.has(name)) g.deleteAttribute(name);
      if (!g.attributes.normal) g.computeVertexNormals();
      const n = g.attributes.position!.count;
      const c = paintColor(p.paint, team).clone();
      const cols = new Float32Array(n * 3);
      const plain = !shadeAt && !tintAt && !tint2At && !p.mottle && (p.tone ?? 1) === 1;
      const mt = p.mottle;
      const to = mt?.to !== undefined ? new THREE.Color(mt.to) : null;
      const light = mt?.light !== undefined ? new THREE.Color(mt.light) : null;
      const pos = g.attributes.position!;
      for (let i = 0; i < n; i++) {
        if (plain) {
          cols[i * 3] = c.r;
          cols[i * 3 + 1] = c.g;
          cols[i * 3 + 2] = c.b;
          continue;
        }
        tmpColor.copy(c);
        if (tintAt) {
          // The tint is stored in the working (linear) colour space, as THREE.Color holds it.
          tmpTint.r = tintAt.getX(i);
          tmpTint.g = tintAt.getY(i);
          tmpTint.b = tintAt.getZ(i);
          tmpColor.lerp(tmpTint, tintAt.getW(i));
        }
        if (tint2At) {
          tmpTint.r = tint2At.getX(i);
          tmpTint.g = tint2At.getY(i);
          tmpTint.b = tint2At.getZ(i);
          tmpColor.lerp(tmpTint, tint2At.getW(i));
        }
        let k = (p.tone ?? 1) * (shadeAt ? shadeAt.getX(i) : 1);
        if (mt) {
          // Value noise gathers round its middle; stretched, so blotches reach both ends (-1 dark .. 1 light).
          const v = valueNoise(pos.getX(i) / mt.scale, pos.getY(i) / mt.scale, pos.getZ(i) / mt.scale, mt.seed ?? 0);
          const d = Math.max(-1, Math.min(1, 2.6 * (v - 0.5)));
          k *= 1 + mt.amount * d;
          if (to) tmpColor.lerp(to, (mt.toAmount ?? 0.4) * Math.max(0, -d));
          if (light) tmpColor.lerp(light, (mt.toAmount ?? 0.4) * Math.max(0, d));
        }
        cols[i * 3] = Math.min(1, tmpColor.r * k);
        cols[i * 3 + 1] = Math.min(1, tmpColor.g * k);
        cols[i * 3 + 2] = Math.min(1, tmpColor.b * k);
      }
      if (shadeAt) g.deleteAttribute(SHADE_ATTR);
      if (tintAt) g.deleteAttribute(TINT_ATTR);
      if (tint2At) g.deleteAttribute(TINT2_ATTR);
      g.setAttribute('color', new THREE.BufferAttribute(cols, 3));
      g.computeBoundingBox();
      top = Math.max(top, g.boundingBox!.max.y);
      triangles += n / 3;
      (p.glow ? glow : lit).push(g);
      if (!p.glow && !p.noShadow) {
        const size = g.boundingBox!.getSize(new THREE.Vector3());
        if (castsShadow(p.size ?? [size.x, size.y, size.z])) {
          const sg = (p.low ?? p.geo).toNonIndexed();
          for (const name of Object.keys(sg.attributes)) if (name !== 'position') sg.deleteAttribute(name);
          shade.push(sg);
        }
      }
    }
    const merge = (list: THREE.BufferGeometry[]): THREE.BufferGeometry | null => {
      if (list.length === 0) return null;
      const m = mergeGeometries(list, false);
      for (const g of list) g.dispose();
      if (!m) throw new Error('model pieces could not be merged');
      m.computeBoundingSphere();
      return m;
    };
    const shadow = merge(shade);
    return { lit: merge(lit), glow: merge(glow), top, triangles, shadow, shadowTriangles: shadow ? shadow.attributes.position!.count / 3 : 0 };
  }
}

/** Deterministic hash in [0, 1) of integer-ish inputs (render-side only; no Math.random). */
export function hash3(x: number, y: number, z = 0): number {
  let h = Math.imul(Math.floor(x) | 0, 374761393) ^ Math.imul(Math.floor(y) | 0, 668265263) ^ Math.imul(Math.floor(z) | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
