import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { UNIT_DEFS } from '../../src/data/defs';
import { ackRecipe, moveClass } from '../../src/audio/recipes';
import { bakeModel } from '../../src/render/voxel/bake';
import { UNIT_MODELS } from '../../src/render/voxel/models';
import { voxelCount } from '../../src/render/voxel/model';
import { LOOKS, PRISM_PINK } from '../../src/render3d/fx3d';
import { muzzleCount, rigStyle, rigTree, type RigDef } from '../../src/render3d/rig';
import { planShot } from '../../src/render3d/shotPlan';
import { UNIT_RIGS } from '../../src/render3d/units3d';
import { factsHtml } from '../../src/ui/unitSheet';
import { UNCRUSHABLE_TEXT, unitCards } from '../../src/ui/unitInfo';

/** Each faction's heavy infantry and the light infantry it is measured against. */
const HEAVY: readonly (readonly [string, string])[] = [
  ['hum_bastion', 'hum_rifleman'],
  ['ali_carapace', 'ali_spitter'],
  ['shb_facetguard', 'shb_lancer'],
];

/** A model's drawn bounds at rest, tiles, after its scale: one figure, not a squad. */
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

/** The highest partial of an acknowledgement, Hz. */
const topPartial = (kind: string): number =>
  Math.max(...(['select', 'command'] as const).flatMap((m) => ackRecipe(kind, m)!.layers.map((l) => (l.freq ?? 0) * Math.max(1, ...(l.ratios ?? [1])))));

describe('heavy infantry look and sound (HVY-5)', () => {
  it('HVY-5: every heavy infantry kind is defined as an uncrushable squad of two', () => {
    for (const [k] of HEAVY) expect(UNIT_DEFS[k], k).toMatchObject({ squad: 2, uncrushable: true, role: 'heavyinf' });
  });

  it('HVY-5: each has a walking 3D figure with a muzzle, about a third bigger than its faction\'s light infantry, in its faction\'s style', () => {
    const style = { hum: 'metal', ali: 'organic', shb: 'crystal' } as const;
    for (const [k, light] of HEAVY) {
      const def = UNIT_RIGS[k]!();
      expect(def.move, k).toBe('walker');
      expect(muzzleCount(def), k).toBeGreaterThan(0);
      expect(rigTree(def).anims.filter((a) => a.anim.k === 'gait').length, `${k} walks on two legs`).toBe(2);
      expect(rigStyle(def), k).toBe(style[k.slice(0, 3) as keyof typeof style]);
      const h = bounds(def);
      const l = bounds(UNIT_RIGS[light]!());
      expect(h.y, `${k} stands taller than ${light}`).toBeGreaterThan(l.y * 1.15);
      expect(h.y, `${k} is no giant`).toBeLessThan(1.2);
    }
  });

  it('HVY-5: the Bastion fires a charged gauss rail, the Carapace acid spines, the Facetguard the Shardborn pink prism beam (SHB-19)', () => {
    const bastion = UNIT_RIGS.hum_bastion!();
    expect(bastion.weapon).toBe('rail');
    expect(bastion.coils?.length).toBeGreaterThan(0);
    expect(UNIT_RIGS.ali_carapace!().weapon).toBe('spine');
    const facet = UNIT_RIGS.shb_facetguard!();
    expect(UNIT_DEFS.shb_facetguard!.weapon!.type).toBe('rail');
    expect(facet.weapon).toBe('prism');
    expect(LOOKS.prism.color).toBe(PRISM_PINK);
    // The shot takes the rig's look, so its rail damage is drawn as the pink beam, as the Monolith's.
    const shot = { t: 'shot' as const, x: 0, y: 0, tx: 1000, ty: 0, weapon: 'rail', owner: 0, air: false, flight: 0, src: 7 };
    expect(planShot(shot, facet.weapon, 50).look).toBe('prism');
    expect(planShot(shot, UNIT_RIGS.shb_monolith!().weapon, 50).look).toBe('prism');
  });

  it('HVY-5: each has a classic voxel model that bakes with team colour, unlike its light infantry', () => {
    for (const [k, light] of HEAVY) {
      const m = UNIT_MODELS[k]!().hull;
      expect(voxelCount(m), k).toBeGreaterThan(voxelCount(UNIT_MODELS[light]!().hull));
      const red = bakeModel(m, { team: 0xff0000, facing: 0, facings: 1 });
      const blue = bakeModel(m, { team: 0x0000ff, facing: 0, facings: 1 });
      expect(Buffer.from(red.pixels).equals(Buffer.from(blue.pixels)), k).toBe(false);
    }
  });

  it('HVY-5: each answers lower than its faction\'s light infantry, the Facetguard under 1.6 kHz (SHB-42), and has a movement sound', () => {
    for (const [k, light] of HEAVY) {
      expect(ackRecipe(k, 'select'), k).toBeDefined();
      expect(ackRecipe(k, 'select')).not.toEqual(ackRecipe(light, 'select'));
      expect(topPartial(k), k).toBeLessThan(topPartial(light));
    }
    expect(topPartial('shb_facetguard')).toBeLessThanOrEqual(1600);
    expect(moveClass('hum_bastion')).toBe('infantry');
    expect(moveClass('ali_carapace')).toBe('swarm');
    expect(moveClass('shb_facetguard')).toBe('glassStep');
  });
});

describe('heavy infantry on the unit sheet (HVY-6)', () => {
  it('HVY-6: heavy infantry is labelled Heavy infantry and says it cannot be crushed by tanks or walkers; others do not', () => {
    expect(UNCRUSHABLE_TEXT).toBe('Cannot be crushed by tanks or walkers');
    for (const f of ['human', 'alien', 'crystal'] as const) {
      for (const c of unitCards(f)) {
        const heavy = !!UNIT_DEFS[c.kind]!.uncrushable;
        expect(c.uncrushable, c.kind).toBe(heavy ? UNCRUSHABLE_TEXT : null);
        expect(factsHtml(c).includes(UNCRUSHABLE_TEXT), c.kind).toBe(heavy);
        if (heavy) expect(c.role).toBe('Heavy infantry');
      }
    }
  });

  it('HVY-6: crushers no longer claim heavy infantry', () => {
    const crushes = (f: 'human' | 'alien', name: string): string | null => unitCards(f).find((c) => c.name === name)!.crushes;
    expect(crushes('human', 'Bulwark Tank')).toContain('not heavy infantry');
    expect(crushes('human', 'Sentinel')).toContain('not heavy infantry');
    expect(crushes('alien', 'Thresher')).toContain('not heavy infantry');
  });
});
