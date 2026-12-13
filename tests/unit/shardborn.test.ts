import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, UNIT_DEFS } from '../../src/data/defs';
import { SHARDBORN, SHARDBORN_BUILDINGS, SHARDBORN_UNITS, shardbornBuilding, shardbornUnit } from '../../src/data/shardborn';
import { FP } from '../../src/sim';
import { SCENE_CAST, sceneKinds } from '../../src/render/menuPlan';
import { BUILDING_RIGS, DOCK_RIGS } from '../../src/render3d/buildings3d';
import { kindStyle } from '../../src/render3d/factionStyle';
import { cargoGrow, flyExtra, muzzleCount, poseRig, rigStyle, rigTree, type RigDef, type RigPose } from '../../src/render3d/rig';
import { AIR_Y, airY } from '../../src/render3d/view3d';
import { ROOT_BAND, SHB_BUILDING_RIGS, SHB_DOCK_INTAKE, SHB_DOCK_RIGS, STARFALL_BAND, VAULT_BAND } from '../../src/render3d/shardbornBuildings';
import { SHB_FLY, SHB_UNIT_RIGS, TUMBLER_FLOAT } from '../../src/render3d/shardbornUnits';
import { crystalChunk, CRYSTAL_KEY, CRYSTAL_OPACITY, crystalMaterial, modelMaterials } from '../../src/render3d/surface3d';
import { UNIT_RIGS } from '../../src/render3d/units3d';
import { COUNTERPARTS, mockupModels } from '../../src/ui/shardbornMockup';
import { CombatFx, LOOKS } from '../../src/render3d/fx3d';
import { focusLayout } from '../../src/render3d/preview3d';

const UNITS = Object.keys(SHARDBORN_UNITS);
const REST: RigPose = { turret: 0, kick: 0, lunge: 0, pitch: 0, roll: 0, bob: 0, phase: 0, stride: 0, dist: 0, turnRate: 0, time: 0, reach: 0, walker: false };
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

describe('Shardborn roster (spec 035)', () => {
  it('SHB-1, HVY-1: the roster has 10 unit and 8 building kinds, prefixed shb_, with names, and fills every slot the AI kit needs', () => {
    expect(UNITS).toHaveLength(10);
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
    for (const role of ['harvester', 'infantry', 'antiarmor', 'scout', 'tank', 'artillery', 'support', 'walker', 'heavyinf'] as const) expect(u.some((d) => d.role === role), role).toBe(true);
    expect(u.some((d) => d.hero)).toBe(true);
    for (const d of u) {
      expect(SHARDBORN_BUILDINGS[d.builtAt], `${d.name} is trained at a Shardborn building`).toBeDefined();
      for (const r of d.requires) expect(SHARDBORN_BUILDINGS[r], r).toBeDefined();
    }
  });

  it('SHB-1: since milestone 1 the Shardborn are in the game: their kinds are in UNIT_DEFS and BUILDING_DEFS, after the Aegis and Vrax kinds', () => {
    for (const k of UNITS) expect(UNIT_DEFS[k], k).toBe(SHARDBORN_UNITS[k]);
    for (const k of BUILDINGS) expect(BUILDING_DEFS[k], k).toBe(SHARDBORN_BUILDINGS[k]);
    const units = Object.keys(UNIT_DEFS);
    const buildings = Object.keys(BUILDING_DEFS);
    expect(units.slice(-UNITS.length)).toEqual(UNITS);
    expect(buildings.slice(-BUILDINGS.length)).toEqual(BUILDINGS);
    for (const k of [...units.slice(0, -UNITS.length), ...buildings.slice(0, -BUILDINGS.length)]) expect(k).toMatch(/^(hum|ali)_/);
    expect(Object.keys(SCENE_CAST)).toEqual(['human', 'alien', 'crystal']);
    expect(sceneKinds('crystal').every((k) => k.startsWith('shb_'))).toBe(true);
  });
});

describe('Owner round 6 (spec 035)', () => {
  it('SHB-41: the Shardling and Splinter are tougher than the Aegis Rifleman and Rocketeer, and cost more', () => {
    expect(UNIT_DEFS.shb_shardling!.hp).toBe(120); // was 90
    expect(UNIT_DEFS.shb_lancer!.hp).toBe(125); // was 95
    for (const k of ['shb_shardling', 'shb_lancer']) {
      for (const a of ['hum_rifleman', 'hum_rocketeer']) expect(UNIT_DEFS[k]!.hp, `${k} > ${a}`).toBeGreaterThan(UNIT_DEFS[a]!.hp);
    }
    // They cost more to pay for it (110 and 240 before).
    expect(UNIT_DEFS.shb_shardling!.cost).toBe(120);
    expect(UNIT_DEFS.shb_lancer!.cost).toBe(250);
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
    // The Shardling and the Tumbler float; the Tumbler no longer rolls (owner, 2026-12-05).
    for (const k of ['shb_shardling', 'shb_tumbler']) expect(rig(k).move, k).toBe('hover');
    expect(rigTree(rig('shb_tumbler')).anims.some((a) => a.anim.k === 'wheel')).toBe(false);
    // The Flicker and the Choir are aircraft (owner's calls after the mockups).
    for (const k of ['shb_flicker', 'shb_choir']) expect(rig(k).move, k).toBe('air');
    expect(rigTree(rig('shb_geode')).anims.some((a) => a.anim.k === 'wheel'), 'the Geode rolls').toBe(true);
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

  it('SHB-2: the Tumbler is a hovering geode whose crystals grow up out of it and multiply with its load, shrinking away as it unloads', () => {
    const def = SHB_UNIT_RIGS.shb_tumbler!();
    // It floats: its lowest point is off the ground (measured at rest, cargo and all).
    const tree = rigTree(def);
    tree.root.updateMatrixWorld(true);
    let low = Infinity;
    for (const d of tree.drawn) {
      const b = def.shapes[d.geo]!().build(0x3fa0ff);
      for (const g of [b.lit, b.glow]) {
        if (!g) continue;
        const w = g.clone().applyMatrix4(d.obj.matrixWorld);
        w.computeBoundingBox();
        low = Math.min(low, w.boundingBox!.min.y);
      }
    }
    expect(low).toBeGreaterThan(0.1);
    expect(TUMBLER_FLOAT).toBeGreaterThan(0.1);
    // Its body is a rough geode shell, as the Geode's: a faceted, many-sided piece, wider than it is tall above its float.
    const shell = def.shapes.shell!().build(0x3fa0ff).lit!;
    expect(shell.attributes.position!.count).toBeGreaterThan(200);
    // The crystals grow out of their own bases with the load: more of them, and taller, the fuller it is; none when empty.
    const crystals = tree.anims.filter((a) => a.anim.k === 'cargo');
    expect(crystals.length).toBeGreaterThanOrEqual(10);
    for (const c of crystals) expect(c.anim).toMatchObject({ grow: expect.any(Array) });
    const grown = (load: number): { n: number; top: number } => {
      poseRig(tree, { ...REST, load });
      tree.root.updateMatrixWorld(true);
      let n = 0;
      let top = 0;
      for (const c of crystals) {
        if (c.obj.scale.x < 0.05) continue;
        n++;
        const d = tree.drawn.find((x) => x.obj === c.obj)!;
        const g = def.shapes[d.geo]!().build(0x3fa0ff).lit!.clone().applyMatrix4(c.obj.matrixWorld);
        g.computeBoundingBox();
        top = Math.max(top, g.boundingBox!.max.y);
      }
      return { n, top };
    };
    const a = grown(0.15);
    const h = grown(0.5);
    const f = grown(1);
    expect(grown(0).n).toBe(0);
    expect(a.n).toBeGreaterThan(0);
    expect(h.n).toBeGreaterThan(a.n);
    expect(f.n).toBe(crystals.length);
    expect(h.top).toBeGreaterThan(a.top);
    expect(f.top).toBeGreaterThan(h.top);
    // A crystal grows about its own base: its node stays put while it scales.
    poseRig(tree, { ...REST, load: 0.3 });
    const p1 = crystals[3]!.obj.position.clone();
    poseRig(tree, { ...REST, load: 1 });
    expect(crystals[3]!.obj.position.distanceTo(p1)).toBeLessThan(1e-9);
    expect(cargoGrow(0, [0.2, 0.5])).toBe(0);
    expect(cargoGrow(1, [0.2, 0.5])).toBe(1);
    // It unloads by tilting back over the intake.
    expect(tree.anims.some((a) => a.anim.k === 'tip')).toBe(true);
  });

  it('SHB-2: the Shardling fires small, dull crystal chips; the Splinter wears the dark violet and teal, unlike the Shardling', () => {
    expect(SHB_UNIT_RIGS.shb_shardling!().weapon).toBe('shardlets');
    expect(LOOKS.shardlets.shard!).toBeLessThan(LOOKS.shards.shard!);
    expect(LOOKS.shardlets.intensity).toBeLessThan(LOOKS.shards.intensity / 2);
    expect(LOOKS.shardlets.flash).toBeLessThan(LOOKS.shards.flash);
    // Colours: the share of each model's facets in the dark tones (excluding the team colour and glowing pieces).
    const dark = (kind: string): number => {
      const def = SHB_UNIT_RIGS[kind]!();
      let darkN = 0;
      let all = 0;
      for (const make of Object.values(def.shapes)) {
        const c = make().build(0x3fa0ff).lit?.attributes.color;
        if (!c) continue;
        for (let i = 0; i < c.count; i++) {
          const l = Math.max(c.getX(i), c.getY(i), c.getZ(i));
          all++;
          if (l < 0.35) darkN++;
        }
      }
      return darkN / all;
    };
    expect(dark('shb_lancer')).toBeGreaterThan(0.5);
    expect(dark('shb_shardling')).toBeLessThan(0.2);
  });

  it('SHB-2: the Flicker and the Choir fly higher than other aircraft, in the match and the preview', () => {
    for (const k of ['shb_flicker', 'shb_choir']) {
      const def = SHB_UNIT_RIGS[k]!();
      expect(flyExtra(def), k).toBe(SHB_FLY);
      expect(airY(def), k).toBeGreaterThan(AIR_Y + 0.4);
    }
    // Any other aircraft flies at the usual height.
    expect(airY({ ...SHB_UNIT_RIGS.shb_flicker!(), fly: undefined })).toBe(AIR_Y);
    expect(airY(SHB_UNIT_RIGS.shb_geode!())).toBe(0);
  });

  it('SHB-2: the Monolith walks heavily and steadily: a long stride and barely a bob or sway', () => {
    const mono = SHB_UNIT_RIGS.shb_monolith!();
    const heart = SHB_UNIT_RIGS.shb_heartstone!();
    expect(mono.stride!).toBeGreaterThanOrEqual(1.2);
    expect(mono.walk!.bob).toBeLessThanOrEqual(0.005);
    expect(mono.walk!.sway).toBeLessThanOrEqual(0.01);
    expect(mono.walk!.blend).toBeLessThan(heart.walk!.blend);
  });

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

  it('SHB-3: the Root Spire and the Resonance Vault wear a single-coil Möbius band and the Starfall Engine a two-coil one, each floating and turning slowly', () => {
    expect(ROOT_BAND.loops).toBe(1);
    expect(VAULT_BAND.loops).toBe(1);
    expect(STARFALL_BAND.loops).toBe(2);
    // Sized to its building: the Starfall Engine's band is the widest.
    expect(STARFALL_BAND.r).toBeGreaterThan(VAULT_BAND.r);
    for (const kind of ['shb_root', 'shb_vault', 'shb_cascade']) {
      const def = SHB_BUILDING_RIGS[kind]!();
      expect(def.shapes.band, kind).toBeDefined();
      const tree = rigTree(def);
      const node = tree.drawn.find((d) => d.geo === 'band')!;
      // It turns slowly about the upright, and floats: its lowest point is well off the ground.
      const spin = tree.anims.find((a) => a.obj === node.obj)!;
      expect(spin.anim, kind).toMatchObject({ k: 'spin', axis: 'y' });
      expect(spin.anim.k === 'spin' ? Math.abs(spin.anim.rate) : 9, kind).toBeLessThan(0.6);
      tree.root.updateMatrixWorld(true);
      const g = def.shapes.band!().build(0x3fa0ff).lit!.clone().applyMatrix4(node.obj.matrixWorld);
      g.computeBoundingBox();
      expect(g.boundingBox!.min.y, kind).toBeGreaterThan(0.8);
    }
  });

  it('SHB-4: Shardborn models take the crystal style by faction; Aegis and Vrax keep metal and chitin', () => {
    for (const make of [...Object.values(SHB_UNIT_RIGS), ...Object.values(SHB_BUILDING_RIGS), ...Object.values(SHB_DOCK_RIGS)]) expect(rigStyle(make())).toBe('crystal');
    // In the game's tables (SHB-19) a model is crystal exactly when its faction is the Shardborn; Aegis and Vrax keep
    // their own metal or chitin (Vrax buildings are drawn in their glowing hive paint over the metal material).
    for (const [kind, make] of [...Object.entries(UNIT_RIGS), ...Object.entries(BUILDING_RIGS), ...Object.entries(DOCK_RIGS).map(([k, m]) => [`${k}_dock`, m] as const)]) {
      const def = make();
      expect(rigStyle(def) === 'crystal', kind).toBe(kindStyle(kind) === 'crystal');
      if (kindStyle(kind) !== 'crystal') {
        expect(def.style, kind).toBeUndefined();
        expect(rigStyle(def), kind).toBe(def.organic ? 'organic' : 'metal');
      }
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
    // Matte rather than glossy (owner, 2026-12-05), so the team colour reads: a satin roughness, no metal, dim reflections.
    expect(m.roughness).toBeGreaterThanOrEqual(0.55);
    expect(m.metalness).toBe(0);
    expect(m.envMapIntensity).toBeLessThanOrEqual(0.5);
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
