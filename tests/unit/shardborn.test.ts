import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, UNIT_DEFS } from '../../src/data/defs';
import { SHARDBORN, SHARDBORN_BUILDINGS, SHARDBORN_UNITS, shardbornBuilding, shardbornUnit } from '../../src/data/shardborn';
import { FP } from '../../src/sim';
import { SCENE_CAST, sceneKinds } from '../../src/render/menuPlan';
import { BUILDING_RIGS, DOCK_RIGS } from '../../src/render3d/buildings3d';
import { muzzleCount, rigStyle, rigTree, type RigDef } from '../../src/render3d/rig';
import { SHB_BUILDING_RIGS, SHB_DOCK_INTAKE, SHB_DOCK_RIGS } from '../../src/render3d/shardbornBuildings';
import { SHB_UNIT_RIGS } from '../../src/render3d/shardbornUnits';
import { crystalChunk, CRYSTAL_KEY, CRYSTAL_OPACITY, crystalMaterial, modelMaterials } from '../../src/render3d/surface3d';
import { UNIT_RIGS } from '../../src/render3d/units3d';
import { trainKinds } from '../../src/ui/production';
import { COUNTERPARTS, mockupModels } from '../../src/ui/shardbornMockup';
import { CombatFx, LOOKS } from '../../src/render3d/fx3d';
import { focusLayout } from '../../src/render3d/preview3d';
import { unitCards } from '../../src/ui/unitInfo';

const UNITS = Object.keys(SHARDBORN_UNITS);
const BUILDINGS = Object.keys(SHARDBORN_BUILDINGS);

/** The model's drawn bounds at rest, tiles, after its scale: one figure, not a squad. */
function bounds(def: RigDef): THREE.Vector3 {
  const tree = rigTree(def);
  for (const d of tree.drawn) {
    const b = def.shapes[d.geo]?.().build(0x3fa0ff);
    for (const g of [b?.lit, b?.glow]) if (g) d.obj.add(new THREE.Mesh(g));
  }
  tree.root.scale.setScalar(def.scale ?? 1);
  tree.root.updateMatrixWorld(true);
  return new THREE.Box3().setFromObject(tree.root).getSize(new THREE.Vector3());
}

/** Every source file under `dir`. */
function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? sources(p) : p.endsWith('.ts') ? [p] : [];
  });
}

describe('Shardborn roster (spec 035)', () => {
  it('SHB-1: the draft roster has 9 unit and 8 building kinds, prefixed shb_, with names, and fills every slot the AI kit needs', () => {
    expect(UNITS).toHaveLength(9);
    expect(BUILDINGS).toHaveLength(8);
    for (const [k, d] of [...Object.entries(SHARDBORN_UNITS), ...Object.entries(SHARDBORN_BUILDINGS)]) {
      expect(k).toMatch(/^shb_/);
      expect(d.faction).toBe(SHARDBORN);
      expect(d.name.length).toBeGreaterThan(0);
    }
    expect(shardbornUnit('shb_geode')?.name).toBe('Geode');
    expect(shardbornBuilding('shb_core')?.hq).toBe(true);
    expect(shardbornUnit('hum_tank')).toBeUndefined();

    // The buildings the AI's kit looks for, found the way kitOf finds them (src/ai/kit.ts).
    const b = Object.values(SHARDBORN_BUILDINGS);
    expect(b.filter((d) => d.hq)).toHaveLength(1);
    expect(b.some((d) => d.power > 0 && !d.hq)).toBe(true);
    expect(b.some((d) => d.refinery)).toBe(true);
    expect(b.some((d) => d.tier === 3 && !d.weapon && !d.superweapon)).toBe(true);
    expect(b.some((d) => d.weapon)).toBe(true);
    expect(b.some((d) => d.superweapon)).toBe(true);
    const u = Object.values(SHARDBORN_UNITS);
    const hauler = u.find((d) => d.capacity !== undefined);
    const infantry = u.find((d) => d.role === 'infantry' || d.role === 'raider');
    expect(hauler && SHARDBORN_BUILDINGS[hauler.builtAt], 'a factory').toBeDefined();
    expect(infantry && SHARDBORN_BUILDINGS[infantry.builtAt], 'a barracks').toBeDefined();
    expect(infantry!.builtAt).not.toBe(hauler!.builtAt);
    for (const role of ['harvester', 'infantry', 'antiarmor', 'scout', 'tank', 'artillery', 'support', 'walker'] as const) expect(u.some((d) => d.role === role), role).toBe(true);
    expect(u.some((d) => d.hero)).toBe(true);
    for (const d of u) {
      expect(SHARDBORN_BUILDINGS[d.builtAt], `${d.name} is trained at a Shardborn building`).toBeDefined();
      for (const r of d.requires) expect(SHARDBORN_BUILDINGS[r], r).toBeDefined();
    }
  });

  it('SHB-1: until milestone 1 the Shardborn are not in the game: not in UNIT_DEFS or BUILDING_DEFS, menus, sheets, the sim or the AI', () => {
    for (const k of [...Object.keys(UNIT_DEFS), ...Object.keys(BUILDING_DEFS)]) expect(k).not.toMatch(/^shb_/);
    for (const f of ['human', 'alien'] as const) {
      for (const k of trainKinds(f)) expect(k).not.toMatch(/^shb_/);
      for (const c of unitCards(f)) expect(c.kind).not.toMatch(/^shb_/);
      for (const k of sceneKinds(f)) expect(k).not.toMatch(/^shb_/);
    }
    expect(Object.keys(SCENE_CAST)).toEqual(['human', 'alien']);
    // Nothing in the simulation or the AI reads the roster or the faction id.
    for (const file of [...sources('src/sim'), ...sources('src/ai')]) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toMatch(/shardborn|shb_|'crystal'/i);
    }
    // Only the mockup reads the rigs; the game's tables do not hold them.
    for (const k of [...UNITS, ...BUILDINGS]) {
      expect(UNIT_RIGS[k]).toBeUndefined();
      expect(BUILDING_RIGS[k]).toBeUndefined();
    }
  });
});

describe('Shardborn models (spec 035)', () => {
  it('SHB-2: every Shardborn unit has a model that builds, sized like its counterparts, armed ones with a muzzle', () => {
    for (const kind of UNITS) {
      const d = SHARDBORN_UNITS[kind]!;
      const make = SHB_UNIT_RIGS[kind];
      expect(make, kind).toBeDefined();
      const def = make!();
      for (const [name, shape] of Object.entries(def.shapes)) {
        const b = shape().build(0x3fa0ff);
        expect(b.lit ?? b.glow, `${kind}/${name} builds`).not.toBeNull();
      }
      expect(def.radius).toBeGreaterThan(0);
      expect(def.height).toBeGreaterThan(0);
      if (d.weapon) expect(muzzleCount(def), `${kind} has a muzzle`).toBeGreaterThan(0);
      // Half its longest side is from half to about three times its radius on the map, as for the other factions' units.
      const size = bounds(def);
      const r = d.radius / FP;
      expect(Math.max(size.x, size.z) / 2, `${kind} size`).toBeGreaterThan(0.5 * r);
      expect(Math.max(size.x, size.z) / 2, `${kind} size`).toBeLessThan(3.2 * r);
    }
  }, 30_000);

  it('SHB-2: each unit moves its own way (floats, flies, rolls or walks on three legs); the Monolith stands taller than a Geode, the Heartstone biggest of all', () => {
    const rig = (k: string): RigDef => SHB_UNIT_RIGS[k]!();
    expect(rig('shb_shardling').move).toBe('hover');
    // The Flicker and the Choir are aircraft (owner's calls after the mockups).
    for (const k of ['shb_flicker', 'shb_choir']) expect(rig(k).move, k).toBe('air');
    for (const k of ['shb_tumbler', 'shb_geode']) expect(rigTree(rig(k)).anims.some((a) => a.anim.k === 'wheel'), `${k} rolls`).toBe(true);
    for (const k of ['shb_lancer', 'shb_lens', 'shb_monolith', 'shb_heartstone']) {
      expect(rig(k).move, k).toBe('walker');
      // Every Shardborn walker stands on three planted legs, a third of a circle apart.
      expect(rigTree(rig(k)).anims.filter((a) => a.anim.k === 'stalk'), `${k} legs`).toHaveLength(3);
    }
    const size = Object.fromEntries(UNITS.map((k) => [k, bounds(rig(k))]));
    expect(size.shb_monolith!.y).toBeGreaterThan(size.shb_geode!.y);
    for (const k of UNITS.filter((k) => k !== 'shb_heartstone')) {
      expect(size.shb_heartstone!.y, k).toBeGreaterThan(size[k]!.y);
      expect(SHARDBORN_UNITS.shb_heartstone!.radius, k).toBeGreaterThanOrEqual(SHARDBORN_UNITS[k]!.radius);
    }
  }, 30_000);

  it('SHB-3: every Shardborn building has a model that builds and fills its footprint; the Root Spire has a dock with an intake', () => {
    for (const kind of BUILDINGS) {
      const d = SHARDBORN_BUILDINGS[kind]!;
      const make = SHB_BUILDING_RIGS[kind];
      expect(make, kind).toBeDefined();
      const def = make!();
      expect(def.move).toBe('static');
      for (const [name, shape] of Object.entries(def.shapes)) {
        const b = shape().build(0x3fa0ff);
        expect(b.lit ?? b.glow, `${kind}/${name} builds`).not.toBeNull();
      }
      if (d.weapon) expect(muzzleCount(def), `${kind} has a muzzle`).toBeGreaterThan(0);
      const size = bounds(def);
      // x spans the footprint's w, z its h (as for the other factions' buildings).
      expect(size.x, `${kind} width`).toBeGreaterThan(0.8 * d.w);
      expect(size.x, `${kind} width`).toBeLessThan(d.w + 0.8);
      expect(size.z, `${kind} depth`).toBeGreaterThan(0.8 * d.h);
      expect(size.z, `${kind} depth`).toBeLessThan(d.h + 0.8);
      expect(size.y, `${kind} height`).toBeGreaterThan(0.3);
    }
    for (const kind of BUILDINGS.filter((k) => SHARDBORN_BUILDINGS[k]!.refinery)) {
      expect(SHB_DOCK_RIGS[kind], kind).toBeDefined();
      expect(SHB_DOCK_INTAKE[kind]).toBeGreaterThan(0);
      expect(SHB_DOCK_INTAKE[kind]).toBeLessThan(0.5);
      const b = SHB_DOCK_RIGS[kind]!().shapes.body!().build(0x3fa0ff);
      expect(b.glow, 'a glowing intake').not.toBeNull();
    }
  }, 30_000);

  it('SHB-4: Shardborn models take the crystal style by faction; Aegis and Vrax keep metal and chitin', () => {
    for (const make of [...Object.values(SHB_UNIT_RIGS), ...Object.values(SHB_BUILDING_RIGS), ...Object.values(SHB_DOCK_RIGS)]) expect(rigStyle(make())).toBe('crystal');
    for (const [kind, make] of [...Object.entries(UNIT_RIGS), ...Object.entries(BUILDING_RIGS), ...Object.entries(DOCK_RIGS)]) {
      const def = make();
      expect(def.style, kind).toBeUndefined();
      expect(rigStyle(def), kind).toBe(def.organic ? 'organic' : 'metal');
    }
    // Every model the mockup draws for the Shardborn is crystal, the Root Spire with its dock included.
    const shown = mockupModels();
    for (const k of [...UNITS, ...BUILDINGS]) expect(rigStyle(shown.rigs[k]!()), k).toBe('crystal');
    // Crystal: faceted (flat shading), slightly see-through, with a faint glow in each facet's own colour.
    const m = crystalMaterial();
    expect(m.flatShading).toBe(true);
    expect(m.transparent).toBe(true);
    expect(m.opacity).toBe(CRYSTAL_OPACITY);
    expect(CRYSTAL_OPACITY).toBeGreaterThan(0.7);
    expect(CRYSTAL_OPACITY).toBeLessThan(1);
    expect(crystalChunk()).toContain('totalEmissiveRadiance += diffuseColor.rgb');
    const shader = { fragmentShader: '#include <emissivemap_fragment>', vertexShader: '', uniforms: {} };
    m.onBeforeCompile(shader as never, null as never);
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance');
    expect(m.customProgramCacheKey()).toBe(CRYSTAL_KEY);
    // The metal and organic materials are unchanged: opaque and smooth-shaded.
    const { metal, organic } = modelMaterials();
    for (const x of [metal, organic]) {
      expect(x.transparent).toBe(false);
      expect(x.flatShading).toBe(false);
      expect(x.customProgramCacheKey()).not.toBe(CRYSTAL_KEY);
    }
  });
});

describe('Shardborn mockup (spec 035)', () => {
  it('SHB-5: the scale row pairs every Shardborn unit with an Aegis and a Vrax unit of the game', () => {
    expect(Object.keys(COUNTERPARTS).sort()).toEqual([...UNITS].sort());
    for (const [k, [hum, ali]] of Object.entries(COUNTERPARTS)) {
      expect(UNIT_DEFS[hum]?.faction, k).toBe('human');
      expect(UNIT_DEFS[ali]?.faction, k).toBe('alien');
    }
    const shown = mockupModels();
    for (const k of UNITS) expect(shown.units?.[k], k).toBe(SHARDBORN_UNITS[k]);
  });

  it('SHB-5: the Lens Array holds one continuous laser, renewed by each damage tick, at the damage per second it had', () => {
    const w = SHARDBORN_UNITS.shb_lens!.weapon!;
    // 13 every 10 ticks: the same damage per second as the earlier 70 every 54 ticks (spec 035).
    expect(w.damage / w.cooldown).toBeCloseTo(70 / 54, 1);
    expect(SHB_UNIT_RIGS.shb_lens!().weapon).toBe('lensBeam');
    expect(LOOKS.lensBeam.hold).toBe(true);
    // A tick while the beam is held renews it rather than starting a new one: it is still on after a lone beam would end.
    const fx = new CombatFx();
    const lens = new THREE.Object3D();
    const from = new THREE.Vector3(0, 1, 0);
    fx.update(0, 0);
    fx.shot('lensBeam', from, new THREE.Vector3(8, 0, 0), 0, 0, false, lens);
    expect(fx.holding(lens, 'lensBeam')).toBe(true);
    fx.update(500, 0.5);
    fx.shot('lensBeam', from, new THREE.Vector3(8, 0, 1), 0, 500, false, lens);
    fx.update(LOOKS.lensBeam.beam! + 100, 0.3);
    expect(fx.holding(lens, 'lensBeam')).toBe(true);
    fx.update(500 + LOOKS.lensBeam.beam! + 50, 0.3);
    expect(fx.holding(lens, 'lensBeam')).toBe(false);
  });

  it('SHB-5: the Focus demo stands three Lens Arrays within Focus range, the lead beam thicker than a feeding lens beam and within the brightness cap (R3D-12)', () => {
    const at = focusLayout();
    expect(at.feeders).toHaveLength(2);
    for (const [x, z] of at.feeders) expect(Math.hypot(x - at.lead[0], z - at.lead[1])).toBeLessThanOrEqual(4);
    expect(at.target[0]).toBeGreaterThan(at.lead[0]);
    expect(LOOKS.focusBeam.width).toBeGreaterThan(LOOKS.lensBeam.width);
    expect(LOOKS.focusBeam.intensity).toBeGreaterThan(LOOKS.lensBeam.intensity);
    expect(LOOKS.focusBeam.intensity).toBeLessThanOrEqual(2.6);
    expect(LOOKS.focusBeam.hold).toBe(true);
  });
});
