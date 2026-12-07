import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BUILDING_RIGS, VRAX_MOTTLE, PLATE_TONE } from '../../src/render3d/buildings3d';
import { GROWTH_SHADE, SHB_BUILDING_RIGS } from '../../src/render3d/shardbornBuildings';
import type { RigDef, RigNode } from '../../src/render3d/rig';
import { valueNoise } from '../../src/render3d/kit';

/**
 * The owner's round 5 (2026-12-06): the Vrax's and the Shardborn's large structures get a richer surface, and the
 * Shardborn's big crystals read as natural crystal clusters rather than pencils and crayons (SHB-3, SHB-4, R3D-34).
 * The baseline is each building as drawn before round 5 (commit 0d6f993): drawn and shadow triangles.
 */
const BEFORE: Record<string, { tris: number; shadow: number }> = {
  shb_core: { tris: 2180, shadow: 1372 },
  shb_forge: { tris: 2748, shadow: 1516 },
  shb_vault: { tris: 2080, shadow: 1144 },
  shb_cascade: { tris: 3720, shadow: 1900 },
  shb_root: { tris: 2572, shadow: 1520 },
  shb_garden: { tris: 1988, shadow: 1416 },
  ali_hq: { tris: 5704, shadow: 1942 },
  ali_extractor: { tris: 4746, shadow: 1786 },
  ali_pit: { tris: 4808, shadow: 1994 },
  ali_rift: { tris: 4606, shadow: 1914 },
};
const SHB_LARGE = ['shb_core', 'shb_forge', 'shb_vault', 'shb_cascade', 'shb_root', 'shb_garden'];
const VRAX_LARGE = ['ali_hq', 'ali_extractor', 'ali_pit', 'ali_rift'];
const TEAM = 0x3fa0ff;

function cost(def: RigDef): { tris: number; shadow: number } {
  let tris = 0;
  let shadow = 0;
  const visit = (n: RigNode): void => {
    if (n.geo) {
      const b = def.shapes[n.geo]!().build(TEAM);
      tris += b.triangles;
      shadow += b.shadowTriangles ?? 0;
    }
    for (const k of n.kids ?? []) visit(k);
  };
  visit(def.root);
  return { tris, shadow };
}

/** Distinct vertex colours (to 1/1000) of a model's lit body. */
function colours(def: RigDef, shape = 'body'): Set<string> {
  const c = def.shapes[shape]!().build(TEAM).lit!.attributes.color!;
  const set = new Set<string>();
  for (let i = 0; i < c.count; i++) set.add(`${Math.round(c.getX(i) * 1000)},${Math.round(c.getY(i) * 1000)},${Math.round(c.getZ(i) * 1000)}`);
  return set;
}

describe('round 5: richer large structures', () => {
  it('R3D-34, SHB-3: no large structure is drawn with more than twice its earlier triangles or more than 6,000, and shadows still come from a stand-in that does not grow past 10%', () => {
    for (const kind of [...SHB_LARGE, ...VRAX_LARGE]) {
      const m = cost(BUILDING_RIGS[kind]!());
      const b = BEFORE[kind]!;
      expect(m.tris, kind).toBeLessThanOrEqual(Math.min(2 * b.tris, 6000));
      expect(m.shadow, kind).toBeLessThanOrEqual(b.shadow * 1.1);
    }
  }, 30_000);

  it('SHB-3, SHB-4: the large Shardborn structures grow natural crystal: uneven sides, faceted points set off the axis, and colour that changes along and across each crystal', () => {
    // A big crystal of the Seed Core's crown, as its own piece: the first growth with a long body.
    const def = SHB_BUILDING_RIGS.shb_core!();
    const pieces = def.shapes.body!().pieces;
    const big = pieces.map((p) => p.geo).find((g) => {
      g.computeBoundingBox();
      return g.boundingBox!.max.y - g.boundingBox!.min.y > 1.0 && !!g.attributes.shade;
    });
    expect(big, 'a tall natural crystal').toBeDefined();
    const shade = big!.attributes.shade!;
    const values = new Set<number>();
    for (let i = 0; i < shade.count; i++) values.add(Math.round(shade.getX(i) * 100));
    // Not one flat colour: many shades over its faces (root dark, faces dark at heart and bright at their edges).
    expect(values.size).toBeGreaterThan(12);
    expect(Math.min(...values) / 100).toBeLessThan(GROWTH_SHADE.core);
    expect(Math.max(...values) / 100).toBeGreaterThan(GROWTH_SHADE.edge * GROWTH_SHADE.facet[0]);
    // Each built building has far more distinct vertex colours than painted pieces: colour varies within each crystal.
    for (const kind of SHB_LARGE) {
      const d = SHB_BUILDING_RIGS[kind]!();
      expect(colours(d).size, kind).toBeGreaterThan(d.shapes.body!().pieces.length * 2);
    }
  }, 30_000);

  it('SHB-3: a natural crystal is not a regular prism: its sides differ in width and its section is squashed', () => {
    const def = SHB_BUILDING_RIGS.shb_cascade!();
    const body = def.shapes.body!();
    let checked = 0;
    for (const p of body.pieces) {
      if (!p.geo.attributes.shade) continue;
      const pos = p.geo.attributes.position!;
      // Its distinct vertex positions, as distances from its own centre line: an even hexagon would give one or two.
      p.geo.computeBoundingBox();
      const c = p.geo.boundingBox!.getCenter(new THREE.Vector3());
      const radii = new Set<number>();
      for (let i = 0; i < pos.count; i++) radii.add(Math.round(Math.hypot(pos.getX(i) - c.x, pos.getZ(i) - c.z) * 1000));
      expect(radii.size).toBeGreaterThan(6);
      checked++;
    }
    expect(checked).toBeGreaterThan(10);
  });

  it('SHB-4: ownership still reads: the large Shardborn structures keep team-coloured crystal, brightest at the points', () => {
    const team = new THREE.Color(TEAM);
    for (const kind of SHB_LARGE) {
      const d = SHB_BUILDING_RIGS[kind]!();
      const c = d.shapes.body!().build(TEAM).lit!.attributes.color!;
      let near = 0;
      for (let i = 0; i < c.count; i++) if (Math.abs(c.getX(i) - team.r) + Math.abs(c.getY(i) - team.g) + Math.abs(c.getZ(i) - team.b) < 0.12) near++;
      expect(near, kind).toBeGreaterThan(20);
      // Each piece painted the team colour is still there.
      expect(d.shapes.body!().pieces.filter((p) => p.paint === 'team').length, kind).toBeGreaterThan(2);
    }
  }, 30_000);

  it('R3D-34: the large Vrax structures are mottled: chitin, flesh, bone and the dyed carapace vary in blotches, and their plates differ in shade, at no cost in triangles', () => {
    for (const kind of VRAX_LARGE) {
      const d = BUILDING_RIGS[kind]!();
      const pieces = d.shapes.body!().pieces;
      expect(pieces.filter((p) => p.mottle).length, kind).toBeGreaterThan(3);
      expect(pieces.filter((p) => p.tone !== undefined && p.tone !== 1).length, kind).toBeGreaterThan(10);
      expect(colours(d).size, kind).toBeGreaterThan(400);
    }
    // The smaller Vrax buildings are as they were: one colour per painted piece.
    for (const kind of ['ali_generator', 'ali_nest', 'ali_spire', 'ali_evolver']) {
      const pieces = BUILDING_RIGS[kind]!().shapes.body!().pieces;
      expect(pieces.filter((p) => p.mottle || p.tone !== undefined).length, kind).toBe(0);
    }
    // The blotches are smooth, repeatable noise, subtle rather than loud, and plate shades stay near the paint.
    expect(valueNoise(1.3, 2.7, 0.4, 3)).toBe(valueNoise(1.3, 2.7, 0.4, 3));
    for (const m of Object.values(VRAX_MOTTLE)) {
      expect(m.amount).toBeLessThanOrEqual(0.4);
      expect(m.scale).toBeGreaterThan(0.1);
    }
    expect(PLATE_TONE).toBeLessThanOrEqual(0.2);
  }, 30_000);
});
