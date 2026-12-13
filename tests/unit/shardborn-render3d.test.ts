import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, buildingDef, UNIT_DEFS, unitDef } from '../../src/data/defs';
import type { SimEvent } from '../../src/sim';
import { worldSoundFor, type SoundWho } from '../../src/audio/plan';
import { CHARGE_HELD_2D, SHB_CHARGE_2D } from '../../src/render/effects';
import { BUILDING_RIGS, DOCK_RIGS, dockFrame, dockIntake, dockYaw } from '../../src/render3d/buildings3d';
import { CRYSTAL_DEBRIS, Debris } from '../../src/render3d/debris3d';
import { FACTION_STYLE, kindFaction, kindStyle } from '../../src/render3d/factionStyle';
import { CASCADE_FALL_MS, CombatFx, FOCUS_AHEAD, focusJunction, LOOKS, METEOR_DARK, PRISM_PINK, SHATTER_COLORS } from '../../src/render3d/fx3d';
import { muzzleCount, rigStyle } from '../../src/render3d/rig';
import { BOUNCE_MS, fallbackLook, HOLD_TAIL_MS, planShot, type ShotEvent } from '../../src/render3d/shotPlan';
import { UNIT_RIGS } from '../../src/render3d/units3d';
import { shardSyncDue } from '../../src/render3d/view3d';

const SHB_UNITS = Object.keys(UNIT_DEFS).filter((k) => UNIT_DEFS[k]!.faction === 'crystal');
const SHB_BUILDINGS = Object.keys(BUILDING_DEFS).filter((k) => BUILDING_DEFS[k]!.faction === 'crystal');
const shot = (o: Partial<ShotEvent> = {}): ShotEvent => ({ t: 'shot', x: 0, y: 0, tx: 1000, ty: 0, weapon: 'prism', owner: 0, air: false, flight: 0, src: 7, ...o });
const MS = 50;

describe('SHB-19: the Shardborn in the 3D match view', () => {
  it('SHB-19: every Shardborn unit and building, and the Root Spire dock, has a match model in the crystal style', () => {
    expect(SHB_UNITS).toHaveLength(10);
    expect(SHB_BUILDINGS).toHaveLength(8);
    for (const k of SHB_UNITS) {
      const def = UNIT_RIGS[k]!();
      expect(rigStyle(def), k).toBe('crystal');
      if (unitDef(k).weapon) expect(muzzleCount(def), k).toBeGreaterThan(0);
    }
    for (const k of SHB_BUILDINGS) {
      const def = BUILDING_RIGS[k]!();
      expect(rigStyle(def), k).toBe('crystal');
      if (buildingDef(k).weapon) expect(muzzleCount(def), k).toBeGreaterThan(0);
    }
    // Every refinery has its dock: the Root Spire's, where Tumblers unload, crystal too.
    for (const [k, d] of Object.entries(BUILDING_DEFS)) if (d.refinery) expect(DOCK_RIGS[k], k).toBeDefined();
    expect(rigStyle(DOCK_RIGS.shb_root!())).toBe('crystal');
    // Team colour shows in the brightest facets: a model built in two team colours differs.
    const body = Object.values(UNIT_RIGS.shb_geode!().shapes);
    const colours = (team: number): number[] => body.flatMap((s) => Array.from(s().build(team).lit?.attributes.color?.array ?? []));
    expect(colours(0x3fa0ff)).not.toEqual(colours(0xff4040));
  });

  it('SHB-19: kinds are told apart by faction, never by the ali_ prefix or an organic flag, so crystal never falls through to metal or chitin', () => {
    expect(FACTION_STYLE).toEqual({ human: 'metal', alien: 'organic', crystal: 'crystal' });
    for (const k of [...Object.keys(UNIT_DEFS), ...Object.keys(BUILDING_DEFS)]) expect(kindStyle(k), k).toBe(FACTION_STYLE[kindFaction(k)!]);
    for (const k of [...SHB_UNITS, ...SHB_BUILDINGS, 'shb_root_dock']) expect(kindStyle(k), k).toBe('crystal');
    expect(kindStyle('prop/rock')).toBeUndefined();
    // The match view, the dock layout and the unit sheet's preview look the style up; no prefix or flag checks are left.
    for (const file of ['view3d', 'buildings3d', 'preview3d', 'fx3d', 'units3d']) {
      const src = readFileSync(`src/render3d/${file}.ts`, 'utf8');
      expect(src, file).not.toMatch(/startsWith\('ali_'\)/);
      expect(src, file).not.toMatch(/startsWith\('hum_'\)/);
      expect(src, file).not.toMatch(/def\.organic\b/);
    }
    const view = readFileSync('src/render3d/view3d.ts', 'utf8');
    expect(view).toContain('this.litMat(rigStyle(def))');
    expect(view).toContain("style === 'crystal' ? this.facetMat");
  });

  it('SHB-19: a Tumbler backs up to the Root Spire intake to pour its shards out behind it', () => {
    const d = buildingDef('shb_root');
    for (const pad of [[13, 21], [9, 20], [11, 22], [11, 19]] as [number, number][]) {
      const f = dockFrame({ kind: 'shb_root', tx: 10, ty: 20, pad }, d.w, d.h)!;
      const [ix, iz] = dockIntake('shb_root', f);
      const yaw = dockYaw('shb_tumbler', 'shb_root', f, f.x, f.z)!;
      const ahead = Math.hypot(f.x + Math.cos(yaw) * 0.5 - ix, f.z + Math.sin(yaw) * 0.5 - iz);
      const behind = Math.hypot(f.x - Math.cos(yaw) * 0.5 - ix, f.z - Math.sin(yaw) * 0.5 - iz);
      expect(behind).toBeLessThan(ahead);
    }
  });

  it('SHB-19: each Shardborn shot event is planned into its own look: prism, bounce, held laser, Focus, feed and volleys', () => {
    // A prism beam from a drawn shooter takes its model's look; out of sight, prism is still the pink prism beam.
    expect(planShot(shot(), 'prism', MS).look).toBe('prism');
    expect(planShot(shot(), undefined, MS).look).toBe('prism');
    expect(LOOKS.prism.color).toBe(PRISM_PINK);
    expect(fallbackLook('lensFeed')).toBe('lensBeam');
    // A bounce is drawn from the first unit hit, a beat after the hit, in the prism look.
    const b = planShot(shot({ bounce: true }), 'prism', MS);
    expect(b).toMatchObject({ look: 'prism', bounce: true, feed: false, delayMs: BOUNCE_MS });
    // The Lens laser holds for the ticks the simulation says, and a little longer, so it never flickers between ticks.
    const h = planShot(shot({ weapon: 'laser', hold: 10 }), 'lensBeam', MS);
    expect(h.look).toBe('lensBeam');
    expect(h.holdMs).toBe(10 * MS + HOLD_TAIL_MS);
    // Focus: the lead draws the joined, thicker beam; each feeder beams into the lead.
    expect(planShot(shot({ weapon: 'laser', focus: 3, hold: 10 }), 'lensBeam', MS).look).toBe('focusBeam');
    // The Lens Array's damage type is 'laser' (spec 035): out of sight it is still drawn as the Lens laser.
    expect(planShot(shot({ weapon: 'laser', hold: 10 }), undefined, MS).look).toBe('lensBeam');
    expect(fallbackLook('laser')).toBe('lensBeam');
    // The Shardling's volley: three small dull chips from its prism tip, each shot when its own delay comes.
    for (const v of [0, 1, 2]) expect(planShot(shot({ weapon: 'pierce', volley: v, delay: v * 3, flight: 3 }), 'shardlets', MS)).toMatchObject({ look: 'shardlets', muzzle: v, delayMs: v * 3 * MS });
    expect(UNIT_RIGS.shb_shardling!().weapon).toBe('shardlets');
    expect(muzzleCount(UNIT_RIGS.shb_shardling!())).toBe(1);
    expect(planShot(shot({ weapon: 'lensFeed', hold: 10 }), 'lensBeam', MS)).toMatchObject({ look: 'lensBeam', feed: true });
    expect(LOOKS.focusBeam.width).toBeGreaterThan(LOOKS.lensBeam.width);
    // Volleys: each shot leaves its own muzzle (the Monolith's crown shards in turn) when its own delay comes.
    for (const v of [0, 1, 2]) expect(planShot(shot({ volley: v, delay: v * 2 }), 'prism', MS)).toMatchObject({ muzzle: v, delayMs: v * 2 * MS });
    expect(planShot(shot({ weapon: 'lance', volley: 1 }), 'shards', MS)).toMatchObject({ look: 'shards', muzzle: 1 });
    // Other factions' shots are unchanged.
    expect(planShot(shot({ weapon: 'pierce' }), undefined, MS)).toEqual({ look: 'rifle', bounce: false, feed: false, delayMs: 0 });
    expect(planShot(shot({ weapon: 'blast' }), 'howitzer', MS).look).toBe('howitzer');
  });

  it('SHB-19: the Monolith fires its three crown shards in turn, each beam from its own tip', () => {
    const def = UNIT_RIGS.shb_monolith!();
    expect(muzzleCount(def)).toBe(3);
    expect(def.charge).toBeGreaterThan(0);
    // Its beams deal rail damage (spec 035) but keep their pink prism look, chosen by its model, not the Aegis or Vrax rail.
    expect(unitDef('shb_monolith').weapon?.type).toBe('rail');
    expect(def.weapon).toBe('prism');
    for (const v of [0, 1, 2]) expect(planShot(shot({ weapon: 'rail', volley: v, delay: v * 4 }), def.weapon, MS)).toMatchObject({ look: 'prism', muzzle: v });
    // And they sound as crystal beams (SHB-32), not as the Aegis or Vrax rail.
    const who: SoundWho = { kindOf: (id) => (id === 7 ? 'shb_monolith' : 'hum_sentinel'), factionOf: () => 'crystal', boomFaction: () => 'crystal' };
    expect(worldSoundFor(shot({ weapon: 'rail' }), 0, who)).toMatchObject({ name: 'rail', faction: 'crystal' });
    expect(worldSoundFor(shot({ weapon: 'rail', src: 8 }), 0, who)).toMatchObject({ name: 'rail', faction: 'human' });
    const view = readFileSync('src/render3d/view3d.ts', 'utf8');
    expect(view).toContain('if (index !== undefined) return rig.muzzles[index % rig.muzzles.length]');
    // The shot starts at the muzzle's own world position: no gap between the tip and the shot.
    expect(view).toContain('muzzle.getWorldPosition(this.v);');
  });

  it('SHB-19: a held laser stays on for as long as the simulation holds it, and a Focus lead drops its own beam for the joined one', () => {
    const fx = new CombatFx();
    const lens = new THREE.Object3D();
    const from = new THREE.Vector3(0, 0.5, 0);
    const to = new THREE.Vector3(8, 0.3, 0);
    fx.shot('lensBeam', from, to, 0, 0, false, lens, 1500);
    for (let t = 16; t < 1400; t += 16) fx.update(t, 0.016);
    expect(fx.holding(lens, 'lensBeam')).toBe(true);
    // Renewed by the next tick's shot, it is still one beam, held on.
    fx.shot('lensBeam', from, to, 0, 1400, false, lens, 1500);
    for (let t = 1416; t < 2800; t += 16) fx.update(t, 0.016);
    expect(fx.holding(lens, 'lensBeam')).toBe(true);
    // The Focus takes over: the lead's own laser ends and the joined beam holds.
    fx.release(lens, 'lensBeam');
    fx.shot('focusBeam', from, to, 0, 2800, false, lens, 1500);
    fx.update(2816, 0.016);
    expect(fx.holding(lens, 'lensBeam')).toBe(false);
    expect(fx.holding(lens, 'focusBeam')).toBe(true);
    // A planted lens (the snapshot's `planted`) stands still in the match view while it fires.
    expect(readFileSync('src/render3d/view3d.ts', 'utf8')).toContain('if (planted.has(u.id)) {');
    // Without a hold the beam ends on its own.
    for (let t = 2832; t < 5000; t += 16) fx.update(t, 0.016);
    expect(fx.holding(lens, 'focusBeam')).toBe(false);
  });

  it('SHB-19: Focus feeders beam into a junction just in front of the lead lens, where the joined beam starts', () => {
    const lead = new THREE.Object3D();
    lead.position.set(2, 1, 3);
    lead.rotation.y = -Math.PI / 2; // its +X now points along +Z, toward its target
    lead.updateMatrixWorld(true);
    const j = focusJunction(lead, new THREE.Vector3());
    expect(j.x).toBeCloseTo(2, 5);
    expect(j.z).toBeCloseTo(3 + FOCUS_AHEAD, 5);
    expect(FOCUS_AHEAD).toBeGreaterThan(0.3);
    expect(LOOKS.focusBeam.ahead).toBe(FOCUS_AHEAD);
    // The joined beam held by the lead follows the junction, not the lens face.
    const fx = new CombatFx();
    const target = new THREE.Vector3(2, 0.5, 10);
    fx.shot('focusBeam', j, target, 0, 0, false, lead, 1000);
    fx.update(16, 0.016);
    expect(fx.holding(lead, 'focusBeam')).toBe(true);
    const view = readFileSync('src/render3d/view3d.ts', 'utf8');
    expect(view).toContain('focusJunction(leadLens, p.to);');
    expect(readFileSync('src/render3d/preview3d.ts', 'utf8')).toContain('focusJunction(m, leadAt);');
  });

  it('SHB-19: a Shardborn death bursts into crystal fragments in its colours and the team colour, with no smoke or fire', () => {
    const fx = new CombatFx();
    fx.shatter(new THREE.Vector3(5, 0.3, 5), 0.6, 0x3fa0ff, 0);
    fx.update(16, 0.016);
    const colours = fx.fragmentColors;
    expect(colours.length).toBeGreaterThanOrEqual(5);
    expect(colours).toContain(0x3fa0ff);
    for (const c of colours) expect([...SHATTER_COLORS, 0x3fa0ff]).toContain(c);
    expect(fx.particleCounts.smoke).toBe(0);
    expect(fx.particleCounts.glow).toBeGreaterThan(5);
    // The thrown pieces are crystal shards, pale, teal, violet and the team colour, not metal or chitin.
    const debris = new Debris();
    debris.spawn('crystal', { x: 5, y: 0, z: 5 }, 11, 0.5, 0x3fa0ff, 0);
    const thrown = debris.activeColors;
    expect(thrown.length).toBeGreaterThanOrEqual(4);
    for (const c of thrown) expect([...CRYSTAL_DEBRIS, 0x3fa0ff]).toContain(c);
    // The view routes every Shardborn death, building deaths included, through the shatter.
    const view = readFileSync('src/render3d/view3d.ts', 'utf8');
    expect(view).toContain("mode: 'shatter'");
    expect(view).toContain("this.debris.spawn('crystalBuilding'");
  });

  it('SHB-19: the Starfall Engine strikes from the side, a dark crystal meteor, in a burst of crystal with no column of light, fire or smoke', () => {
    const fx = new CombatFx();
    const to = new THREE.Vector3(14, 0, 9);
    fx.superweaponLaunch(new THREE.Vector3(2, 0, 2), 3, to, 1.5, 3000, 'crystal', 0);
    fx.update(16, 0.016);
    expect(fx.fragmentColors.length).toBeGreaterThan(0);
    // The target is marked on the ground only: no targeting beam from the sky, and no launch beam into it.
    expect(fx.warnings).toHaveLength(1);
    expect(fx.warnings[0]!.sky).toBe(false);
    expect(fx.beamCount).toBe(0);
    // A dark crystal meteor comes in from the side over the last moments before the strike, landing on the target: it
    // starts well off to one side, on a long, shallow diagonal (much further across than down).
    expect(fx.meteors).toHaveLength(1);
    const m = fx.meteors[0]!;
    expect(m.end).toBe(3000);
    expect(m.end - m.start).toBe(CASCADE_FALL_MS);
    const across = Math.hypot(m.from.x - m.to.x, m.from.z - m.to.z);
    expect(m.from.y - m.to.y).toBeGreaterThan(4);
    expect(across).toBeGreaterThan(12);
    expect(across).toBeGreaterThan(2 * (m.from.y - m.to.y));
    expect(m.to.distanceTo(to)).toBeLessThan(1e-6);
    // Dark crystal: deep violet and dark teal, not bright white.
    for (const c of METEOR_DARK) expect(Math.max(...new THREE.Color(c).toArray())).toBeLessThan(0.6);
    for (let t = 32; t < 2990; t += 16) fx.update(t, 0.016);
    expect(fx.meteors).toHaveLength(1);
    expect(fx.particleCounts.smoke).toBe(0);
    expect(fx.beamCount).toBe(0);
    const strike = new CombatFx();
    strike.superweaponStrike(to, 1.5, 'crystal', 0);
    // The strike ends the fall where it lands.
    fx.superweaponStrike(to, 1.5, 'crystal', 3000);
    expect(fx.meteors).toHaveLength(0);
    expect(fx.beamCount).toBe(0);
    expect(strike.beamCount).toBe(0);
    expect(strike.shake).toBeGreaterThan(0.2);
    for (let t = 16; t < 700; t += 16) strike.update(t, 0.016);
    expect(strike.fragmentColors.length).toBeGreaterThan(40);
    expect(strike.fragmentColors.some((c) => (METEOR_DARK as readonly number[]).includes(c))).toBe(true);
    expect(strike.particleCounts.smoke).toBe(0);
    expect(strike.puddles.some((p) => p.mesh.visible)).toBe(true);
    // Aegis and Vrax strikes still smoke.
    const lance = new CombatFx();
    lance.superweaponStrike(to, 4, 'metal', 0);
    lance.update(700, 0.016);
    expect(lance.particleCounts.smoke).toBeGreaterThan(0);
    // The Aegis lance keeps its pillar of light.
    expect(lance.beamCount).toBeGreaterThan(0);
  });

  it('SHB-19: a Shatter glints where it forms, and new shard tiles are redrawn within a few ticks however ticks fall between frames', () => {
    const fx = new CombatFx();
    fx.glint(new THREE.Vector3(3, 0, 3), 0);
    fx.update(16, 0.016);
    expect(fx.particleCount).toBeGreaterThan(0);
    const ev: SimEvent = { t: 'shatter', x: 0, y: 0, owner: 0, amount: 44 };
    expect(ev.t).toBe('shatter');
    expect(readFileSync('src/render3d/view3d.ts', 'utf8')).toContain("if (e.t === 'shatter') {");
    // Seen only on odd ticks (two ticks a frame), the fields are still redrawn every 4 ticks.
    let last = -1;
    const synced: number[] = [];
    for (let tick = 1; tick < 30; tick += 2) {
      if (shardSyncDue(tick, last)) {
        synced.push(tick);
        last = tick;
      }
    }
    expect(synced.length).toBeGreaterThanOrEqual(6);
    expect(shardSyncDue(10, 10)).toBe(false);
    expect(shardSyncDue(3, 40)).toBe(true); // a new match
  });

  it('SHB-19: the Choir regrows in crystal glints and damaged crystal buildings glint rather than spark (R3D-12 caps kept)', () => {
    const fx = new CombatFx();
    fx.sparks(new THREE.Vector3(1, 1, 1), 'crystal', 0);
    fx.update(16, 0.016);
    expect(fx.particleCounts.glow).toBeGreaterThan(0);
    expect(fx.particleCounts.smoke).toBe(0);
    // Every Shardborn look stays within the brightest any shot may be (R3D-12).
    for (const k of ['prism', 'lensBeam', 'focusBeam', 'shards', 'shardlets', 'crystalBlast'] as const) expect(LOOKS[k].intensity, k).toBeLessThanOrEqual(2.6);
    // The Lens laser is soft (owner, 2026-12-05): dimmer than the pink prism beams, and the joined Focus beam still under the cap.
    expect(LOOKS.lensBeam.intensity).toBeLessThanOrEqual(1.2);
    expect(LOOKS.focusBeam.intensity).toBeLessThanOrEqual(1.6);
    // A Choir's area heal glints softly on each unit it heals, cheaply: a few particles and no smoke.
    const heal = new CombatFx();
    for (let i = 0; i < 8; i++) heal.regrow(new THREE.Vector3(i, 0.5, 0), 0.4, 0);
    heal.update(16, 0.016);
    expect(heal.particleCounts.glow).toBeGreaterThan(8);
    expect(heal.particleCounts.glow).toBeLessThanOrEqual(8 * 4);
    expect(heal.particleCounts.smoke).toBe(0);
    expect(readFileSync('src/render3d/view3d.ts', 'utf8')).toContain('if (e.area) {');
  });
});

describe('SHB-45: the Shardborn beams charge before they fire', () => {
  /** Each Shardborn unit's rig, and whether its shot is drawn as a beam. */
  const rigs = SHB_UNITS.map((k) => {
    const def = UNIT_RIGS[k]!();
    return { k, def, beam: !!def.weapon && LOOKS[def.weapon].beam !== undefined };
  });

  it('SHB-45: every Shardborn unit whose shot is a beam charges a small glow at its muzzle before each shot, sized to the unit and shorter than its reload', () => {
    const beams = rigs.filter((r) => r.beam).map((r) => r.k).sort();
    expect(beams).toEqual(['shb_facetguard', 'shb_flicker', 'shb_geode', 'shb_lens', 'shb_monolith']);
    for (const { k, def, beam } of rigs) {
      if (!beam) {
        // The Heartstone hurls crystals, the Shardling and Splinter throw shards: no charge.
        expect(def.charge, k).toBeUndefined();
        continue;
      }
      expect(def.charge, k).toBeGreaterThan(0);
      expect(def.charge!, k).toBeLessThanOrEqual(400);
      // It charges within its reload, so the glow never runs into the next shot.
      expect(def.charge!, k).toBeLessThan(unitDef(k).weapon!.cooldown * MS);
    }
    // Sized to the unit: the quick little Flicker's is the smallest, the Facetguard's and Geode's below the Monolith's.
    const size = (k: string): number => UNIT_RIGS[k]!().chargeSize ?? 1;
    expect(size('shb_monolith')).toBe(1);
    expect(size('shb_flicker')).toBeLessThan(size('shb_facetguard'));
    for (const k of ['shb_flicker', 'shb_facetguard', 'shb_geode']) expect(size(k), k).toBeLessThan(1);
    // The Lens Array's gathers on its lens, not behind it.
    expect(Math.abs(UNIT_RIGS.shb_lens!().chargeLength ?? 0.5)).toBeLessThan(0.1);
  });

  it('SHB-45: the glow is drawn in the beam colour at the muzzle, smaller for a smaller size, and in both views', () => {
    const glowAt = (size: number): number => {
      const fx = new CombatFx();
      fx.shardCharge('prism', new THREE.Vector3(0, 0.5, 0), new THREE.Vector3(1, 0, 0), 0.2, 0.8, 1000, size);
      return fx.particleCounts.glow;
    };
    expect(glowAt(0.5)).toBeGreaterThan(0);
    expect(glowAt(0.5)).toBe(glowAt(1));
    const fx = readFileSync('src/render3d/fx3d.ts', 'utf8');
    expect(fx).toContain('size0: (0.05 + 0.22 * c) * size');
    // The match view charges any rig with a charge, at its muzzle (the Monolith's volley muzzle in turn), but a held
    // laser only as its beam starts.
    const view = readFileSync('src/render3d/view3d.ts', 'utf8');
    expect(view).toContain('const shard = src.def.charge && !this.fx.holding(');
    expect(view).toContain('this.shardCharge(p.src, p.figure, p.muzzle ?? 0,');
    const preview = readFileSync('src/render3d/preview3d.ts', 'utf8');
    expect(preview).toContain('const charge = def.charge && !this.fx.holding(');
    // The classic view: the same units charge for the same time before their flash and beam.
    for (const { k, def, beam } of rigs) {
      if (beam) expect(SHB_CHARGE_2D[k]?.ms, k).toBe(def.charge);
      else expect(SHB_CHARGE_2D[k], k).toBeUndefined();
    }
    expect(SHB_CHARGE_2D.shb_flicker!.r).toBeLessThan(SHB_CHARGE_2D.shb_monolith!.r);
    expect(CHARGE_HELD_2D).toBeGreaterThan(unitDef('shb_lens').weapon!.cooldown * MS);
  });
});
