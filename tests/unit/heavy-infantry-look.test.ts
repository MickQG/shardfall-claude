import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { UNIT_DEFS } from '../../src/data/defs';
import { ackRecipe, moveClass } from '../../src/audio/recipes';
import { bakeModel } from '../../src/render/voxel/bake';
import { UNIT_MODELS } from '../../src/render/voxel/models';
import { getVoxel, voxelCount } from '../../src/render/voxel/model';
import { BASTION_LASER_2D, CARAPACE_ACID_2D, CARAPACE_BLOB_2D, ELITE_SHOT_2D, muzzleOf, shotColor2D } from '../../src/render/effects';
import { BASTION_LASER, CARAPACE_ACID, chargeDelay, LOOKS, PRISM_PINK, REPAIR_COLOR } from '../../src/render3d/fx3d';
import { muzzleCount, rigStyle, rigTree, type RigDef } from '../../src/render3d/rig';
import { planShot } from '../../src/render3d/shotPlan';
import { BASTION_ARM, BASTION_EYE, BASTION_EYE_SWEEP, CHROME, CHROME2, UNIT_RIGS } from '../../src/render3d/units3d';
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

  it('HVY-5: each has a 3D model with a muzzle, about a third bigger than its faction\'s light infantry, in its faction\'s style; the Bastion and Carapace walk on two legs', () => {
    const style = { hum: 'metal', ali: 'organic', shb: 'crystal' } as const;
    for (const [k, light] of HEAVY) {
      const def = UNIT_RIGS[k]!();
      expect(muzzleCount(def), k).toBeGreaterThan(0);
      if (k !== 'shb_facetguard') {
        expect(def.move, k).toBe('walker');
        expect(rigTree(def).anims.filter((a) => a.anim.k === 'gait').length, `${k} walks on two legs`).toBe(2);
      }
      expect(rigStyle(def), k).toBe(style[k.slice(0, 3) as keyof typeof style]);
      const h = bounds(def);
      const l = bounds(UNIT_RIGS[light]!());
      expect(h.y, `${k} stands taller than ${light}`).toBeGreaterThan(l.y * 1.15);
      expect(h.y, `${k} is no giant`).toBeLessThan(1.2);
    }
  });

  it('HVY-5: the Facetguard is a hovering crystal formation, not a humanoid: no legs, its plates and shards turning, bulkier than the Shardling and Splinter (owner, round 7)', () => {
    const def = UNIT_RIGS.shb_facetguard!();
    expect(def.move).toBe('hover');
    const tree = rigTree(def);
    const anims = tree.anims.map((a) => a.anim.k);
    for (const leg of ['gait', 'step', 'stalk'] as const) expect(anims, leg).not.toContain(leg);
    expect(anims).toContain('spin');
    expect(anims).toContain('flap');
    // Its lowest point floats clear of the ground, as every Shardborn float's does (SHB-2).
    tree.root.updateMatrixWorld(true);
    let low = Infinity;
    const v = new THREE.Vector3();
    for (const d of tree.drawn) {
      for (const p of def.shapes[d.geo]!().pieces) {
        const pos = p.geo.getAttribute('position');
        for (let i = 0; i < pos.count; i++) low = Math.min(low, v.fromBufferAttribute(pos, i).applyMatrix4(d.obj.matrixWorld).y);
      }
    }
    expect(low * (def.scale ?? 1)).toBeGreaterThan(0.1);
    // Bulkier: taller than either of the faction's squad units, and wider than the floating Shardling (the Splinter's
    // width is its splayed legs).
    const f = bounds(def);
    for (const k of ['shb_shardling', 'shb_lancer']) expect(f.y, k).toBeGreaterThan(bounds(UNIT_RIGS[k]!()).y * 1.15);
    expect(f.z).toBeGreaterThan(bounds(UNIT_RIGS.shb_shardling!()).z * 1.2);
  });

  it('HVY-5: the Facetguard has no tail, dark crystal and a short lance firing from its tip (owner, round 7: "Remove faceguard tail, make the crystal colour darker also the cannon length shorter")', () => {
    const def = UNIT_RIGS.shb_facetguard!();
    const tree = rigTree(def);
    tree.root.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    /** The extent along X (forward) of a drawn shape, in the rig's frame, and its lit pieces' paints. */
    const extent = (geo: string): { min: number; max: number; lit: number[] } => {
      const d = tree.drawn.find((n) => n.geo === geo)!;
      let min = Infinity;
      let max = -Infinity;
      const lit: number[] = [];
      for (const p of def.shapes[geo]!().pieces) {
        if (!p.glow && typeof p.paint === 'number') lit.push(p.paint);
        const pos = p.geo.getAttribute('position');
        for (let i = 0; i < pos.count; i++) {
          const x = v.fromBufferAttribute(pos, i).applyMatrix4(d.obj.matrixWorld).x;
          min = Math.min(min, x);
          max = Math.max(max, x);
        }
      }
      return { min, max, lit };
    };
    const light = (c: number): number => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }).l;
    const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
    // No tail: nothing on its core juts out behind it, past the obelisk's own girth (the dark crystal that did reached 0.21).
    const body = extent('body');
    expect(body.min).toBeGreaterThan(-0.12);
    // Dark crystal: its core is dark violet and dark teal, and no pale crystal is left on it, its plates or its lance.
    expect(mean(body.lit.map(light))).toBeLessThan(0.35);
    for (const g of ['body', 'plates', 'barrel']) for (const c of extent(g).lit) expect(light(c), `${g} ${c.toString(16)}`).toBeLessThan(0.6);
    // A short lance, about 60% of its first (it reached 0.4 past the heart), and the muzzle still at its point.
    const lance = extent('barrel');
    const root = tree.drawn.find((n) => n.geo === 'barrel')!.obj.getWorldPosition(new THREE.Vector3()).x;
    expect(lance.max - root).toBeLessThan(0.26);
    expect(lance.max - root).toBeGreaterThan(0.15);
    expect(tree.muzzles).toHaveLength(1);
    expect(Math.abs(tree.muzzles[0]!.getWorldPosition(new THREE.Vector3()).x - lance.max)).toBeLessThan(0.02);
    // The classic voxel model as well: nothing behind the obelisk (x 3 to 11), and its lance ends by x 15.
    const m = UNIT_MODELS.shb_facetguard!().hull;
    let back = Infinity;
    let front = 0;
    for (let x = 0; x < m.sx; x++) for (let y = 0; y < m.sy; y++) for (let z = 0; z < m.sz; z++) if (getVoxel(m, x, y, z)) {
      back = Math.min(back, x);
      if (z >= 8 && z <= 9 && y === 7) front = Math.max(front, x);
    }
    expect(back).toBeGreaterThanOrEqual(3);
    expect(front).toBeLessThanOrEqual(15);
  });

  it('HVY-5: the Bastion fires red laser bolts from both forearms in turn (owner, round 8), the Carapace a large green acid blob (owner, round 7), the Facetguard the Shardborn pink prism beam (SHB-19)', () => {
    const bastion = UNIT_RIGS.hum_bastion!();
    expect(bastion.weapon).toBe('armLaser');
    expect(bastion.coils).toBeUndefined();
    expect(chargeDelay('armLaser')).toBe(0);
    const laser = LOOKS.armLaser;
    expect(laser.color).toBe(BASTION_LASER);
    expect(new THREE.Color(laser.color).getHSL({ h: 0, s: 0, l: 0 }).h * 360 > 340 || new THREE.Color(laser.color).getHSL({ h: 0, s: 0, l: 0 }).h * 360 < 15).toBe(true);
    expect(laser.speed).toBeGreaterThan(0);
    expect(laser.core).toBe(true);
    // Its rail damage is drawn as the laser.
    const railShot = { t: 'shot' as const, x: 0, y: 0, tx: 1000, ty: 0, weapon: 'rail', owner: 0, air: false, flight: 0, src: 7 };
    expect(planShot(railShot, bastion.weapon, 50).look).toBe('armLaser');
    // Two muzzles, one at the tip of each forearm, mirrored right and left, ahead of the body.
    const tree = rigTree(bastion);
    tree.root.updateMatrixWorld(true);
    expect(tree.muzzles).toHaveLength(2);
    const [r, l] = tree.muzzles.map((m) => m.getWorldPosition(new THREE.Vector3()));
    expect(r!.x).toBeCloseTo(l!.x, 6);
    expect(r!.z).toBeCloseTo(-l!.z, 6);
    expect(Math.abs(r!.z)).toBeGreaterThan(0.1);
    expect(r!.x).toBeGreaterThan(0.15);
    // Forearms in proportion (owner, round 9: "arms are to long"): the blaster tips reach under 0.2 model units ahead of
    // the hips (they reached 0.26), and each muzzle sits at its blaster's end, the furthest point forward on that arm.
    expect(r!.x).toBeLessThan(0.2);
    let tip = -Infinity;
    for (const p of bastion.shapes.body!().pieces) {
      const pos = p.geo.getAttribute('position');
      for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getZ(i) - BASTION_ARM[2]) < 0.03) tip = Math.max(tip, pos.getX(i));
    }
    expect(Math.abs(tip - BASTION_ARM[0])).toBeLessThan(0.012);
    expect(r!.x).toBeCloseTo(BASTION_ARM[0], 6); // the body node stands at x 0
    // Classic view: red bolts, the Carapace and others as before.
    expect(shotColor2D('rail', 'hum_bastion')).toBe(BASTION_LASER_2D);
    expect(shotColor2D('rail', 'hum_bastion', true)).toBe(ELITE_SHOT_2D);
    const facet = UNIT_RIGS.shb_facetguard!();
    expect(UNIT_DEFS.shb_facetguard!.weapon!.type).toBe('rail');
    expect(facet.weapon).toBe('prism');
    expect(LOOKS.prism.color).toBe(PRISM_PINK);
    // The shot takes the rig's look, so its rail damage is drawn as the pink beam, as the Monolith's.
    const shot = { t: 'shot' as const, x: 0, y: 0, tx: 1000, ty: 0, weapon: 'rail', owner: 0, air: false, flight: 0, src: 7 };
    expect(planShot(shot, facet.weapon, 50).look).toBe('prism');
    expect(planShot(shot, UNIT_RIGS.shb_monolith!().weapon, 50).look).toBe('prism');
  });

  it('HVY-5: the Bastion is a chrome battle robot with a red eye sweeping along its visor slot (owner, round 8), in both views', () => {
    const def = UNIT_RIGS.hum_bastion!();
    // Lightness and saturation as painted (sRGB), not in linear light.
    const light = (c: number): number => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).l;
    const sat = (c: number): number => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).s;
    // Chrome: over half its lit surface is bright, unsaturated metal; team colour still shows.
    const pieces = [...def.shapes.body!().pieces, ...def.shapes.leg!().pieces].filter((p) => !p.glow);
    const area = (g: THREE.BufferGeometry): number => {
      const pos = g.getAttribute('position');
      const idx = g.getIndex();
      const n = idx ? idx.count : pos.count;
      const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
      let s = 0;
      for (let i = 0; i < n; i += 3) {
        const at = (k: number): number => (idx ? idx.getX(i + k) : i + k);
        a.fromBufferAttribute(pos, at(0));
        b.fromBufferAttribute(pos, at(1));
        c.fromBufferAttribute(pos, at(2));
        s += b.sub(a).cross(c.sub(a)).length() / 2;
      }
      return s;
    };
    // Bright chrome covers more of it than the team colour and more than every dark part together.
    const by = (f: (paint: (typeof pieces)[number]['paint']) => boolean): number => pieces.filter((p) => f(p.paint)).reduce((s, p) => s + area(p.geo), 0);
    const chrome = by((c) => typeof c === 'number' && light(c) > 0.6 && sat(c) < 0.2);
    expect(chrome).toBeGreaterThan(by((c) => c === 'team'));
    expect(chrome).toBeGreaterThan(by((c) => typeof c === 'number' && light(c) <= 0.6));
    expect(pieces.some((p) => p.paint === 'team')).toBe(true);
    expect(light(CHROME)).toBeGreaterThan(light(CHROME2));
    // The eye: a red glowing part on its own node in the head, swinging about Y within the visor slot.
    const tree = rigTree(def);
    const eye = tree.anims.find((a) => a.anim.k === 'flap')!;
    expect(eye.anim).toMatchObject({ k: 'flap', axis: 'y', amp: BASTION_EYE_SWEEP });
    expect(BASTION_EYE_SWEEP).toBeGreaterThan(0.3);
    expect(BASTION_EYE_SWEEP).toBeLessThan(0.75);
    expect(tree.drawn.some((d) => d.geo === 'eye')).toBe(true);
    const eyePieces = def.shapes.eye!().pieces;
    expect(eyePieces.every((p) => p.glow && p.paint === BASTION_EYE)).toBe(true);
    // The classic model: chrome, a red eye in its visor and red emitters on its arms.
    const m = UNIT_MODELS.hum_bastion!().hull;
    const colours = new Set<number>();
    for (let x = 0; x < m.sx; x++) for (let y = 0; y < m.sy; y++) for (let z = 0; z < m.sz; z++) {
      const v = getVoxel(m, x, y, z);
      if (v) colours.add(m.materials[v - 1]!.color);
    }
    expect([...colours].some((c) => light(c) > 0.8 && sat(c) < 0.25)).toBe(true);
    expect([...colours].some((c) => c === 0xff2a1a)).toBe(true);
  });

  it('HVY-5: the Carapace shot is a large green acid blob on a gentle arc, bigger than the Spitter spit, in both views, emerald so it reads apart from the other Vrax acids (owner, round 8); the Spitter keeps its own', () => {
    const hue = (c: number): number => new THREE.Color(c).getHSL({ h: 0, s: 0, l: 0 }, THREE.SRGBColorSpace).h * 360;
    const green = (c: number): boolean => {
      const hsl = { h: 0, s: 0, l: 0 };
      new THREE.Color(c).getHSL(hsl);
      return hsl.h * 360 > 75 && hsl.h * 360 < 160 && hsl.s > 0.6;
    };
    // Its own colour: at least 30 degrees of hue from every other Vrax acid, in both views, and short of the drones' repair teal.
    for (const c of [LOOKS.acidBlob.color, CARAPACE_ACID_2D]) {
      for (const other of [LOOKS.acid.color, LOOKS.acidBig.color, LOOKS.heroAcid.color, LOOKS.railSpike.color, 0x9dff3c]) expect(Math.abs(hue(c) - hue(other)), other.toString(16)).toBeGreaterThan(30);
      expect(hue(REPAIR_COLOR) - hue(c)).toBeGreaterThan(15);
    }
    expect(LOOKS.acidBlob.acid).toBe(CARAPACE_ACID);
    expect(CARAPACE_ACID.hot).toBe(LOOKS.acidBlob.color);
    expect(UNIT_RIGS.ali_carapace!().weapon).toBe('acidBlob');
    expect(UNIT_RIGS.ali_spitter!().weapon).toBe('acid');
    const blob = LOOKS.acidBlob;
    expect(blob.hit).toBe('acid');
    expect(green(blob.color)).toBe(true);
    expect(green(blob.flashColor)).toBe(true);
    // Large and round: drawn as a ball, far wider than the Spitter's spit and the Lobber's glob.
    const d = (blob.blob ?? 0) * 2;
    expect(d).toBeGreaterThan(LOOKS.acid.width * 3);
    expect(d).toBeGreaterThan(LOOKS.acidBig.width * 2);
    expect(LOOKS.acid.blob).toBeUndefined();
    // A gentle arc, flatter than the Spitter's.
    expect(blob.arc).toBeGreaterThan(0);
    expect(blob.arc).toBeLessThan(LOOKS.acid.arc);
    // Its rocket damage is drawn with the rig's look.
    const shot = { t: 'shot' as const, x: 0, y: 0, tx: 1000, ty: 0, weapon: 'rocket', owner: 0, air: false, flight: 6, src: 7 };
    expect(planShot(shot, 'acidBlob', 50).look).toBe('acidBlob');
    // Classic view: a green blob with a green flash, bigger than a shell; the Spitter's shots are as before.
    expect(shotColor2D('rocket', 'ali_carapace')).toBe(CARAPACE_ACID_2D);
    expect(green(CARAPACE_ACID_2D)).toBe(true);
    expect(green(muzzleOf('rocket', 'ali_carapace').color)).toBe(true);
    expect(CARAPACE_BLOB_2D).toBeGreaterThan(4);
    expect(shotColor2D('rocket', 'ali_spitter')).toBe(shotColor2D('rocket', undefined));
    expect(muzzleOf('rocket', 'ali_spitter')).toEqual(muzzleOf('rocket', undefined));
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

  it('HVY-5: each answers lower than its faction\'s light infantry, the Facetguard under 1.6 kHz (SHB-42), and has a movement sound, the floating Facetguard a hover hum', () => {
    for (const [k, light] of HEAVY) {
      expect(ackRecipe(k, 'select'), k).toBeDefined();
      expect(ackRecipe(k, 'select')).not.toEqual(ackRecipe(light, 'select'));
      expect(topPartial(k), k).toBeLessThan(topPartial(light));
    }
    expect(topPartial('shb_facetguard')).toBeLessThanOrEqual(1600);
    expect(moveClass('hum_bastion')).toBe('infantry');
    expect(moveClass('ali_carapace')).toBe('swarm');
    expect(moveClass('shb_facetguard')).toBe('glassHum');
  });
});

describe('heavy infantry on the unit sheet (HVY-6)', () => {
  it('HVY-6, WLK-16: heavy infantry is labelled Heavy infantry and says it cannot be crushed by tanks, though walkers crush it; others do not', () => {
    expect(UNCRUSHABLE_TEXT).toBe('Cannot be crushed by tanks (walkers still crush it)');
    for (const f of ['human', 'alien', 'crystal'] as const) {
      for (const c of unitCards(f)) {
        const heavy = !!UNIT_DEFS[c.kind]!.uncrushable;
        expect(c.uncrushable, c.kind).toBe(heavy ? UNCRUSHABLE_TEXT : null);
        expect(factsHtml(c).includes(UNCRUSHABLE_TEXT), c.kind).toBe(heavy);
        if (heavy) expect(c.role).toBe('Heavy infantry');
      }
    }
  });

  it('HVY-6, WLK-16: tanks do not claim heavy infantry; walkers claim all infantry', () => {
    const crushes = (f: 'human' | 'alien', name: string): string | null => unitCards(f).find((c) => c.name === name)!.crushes;
    expect(crushes('human', 'Bulwark Tank')).toContain('not heavy infantry');
    expect(crushes('human', 'Sentinel')).toContain('All infantry');
    expect(crushes('alien', 'Thresher')).toContain('All infantry');
  });
});
