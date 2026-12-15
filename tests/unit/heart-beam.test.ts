import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { HEART_BEAM_GAIN, soundFor, worldSoundFor, type SoundWho } from '../../src/audio/plan';
import { CRYSTAL_ONLY, recipeFor, type Recipe } from '../../src/audio/recipes';
import { unitDef } from '../../src/data/defs';
import { muzzleFor } from '../../src/render/gfx';
import { CombatFx, HEART_BEAM_MS, LOOKS, shotDuration } from '../../src/render3d/fx3d';
import { muzzleCount } from '../../src/render3d/rig';
import { planShot, type ShotEvent } from '../../src/render3d/shotPlan';
import { UNIT_RIGS } from '../../src/render3d/units3d';
import { FP, type SimEvent } from '../../src/sim';

const HEART = 'shb_heartstone';
/** A Heartstone's shot as the simulation now emits it (LSR-2): one beam, flight 1, no volley. */
const beamShot: ShotEvent = { t: 'shot', x: 2 * FP, y: 2 * FP, tx: 7 * FP, ty: 4 * FP, weapon: 'heartBeam', owner: 0, air: false, flight: 1, src: 7 };
const live = (f: CombatFx): { look: unknown; splash: number }[] => (f as unknown as { shots: { look: unknown; splash: number }[] }).shots;

describe('LSR-3: the Heartstone\'s massive beam is drawn as its own', () => {
  it('LSR-3: the shot is planned as the heartBeam look from its one muzzle, drawn or not, held about 0.3 to 0.5 s', () => {
    // The simulation gives the beam its look (WeaponDef.look), and the rig draws it.
    expect(unitDef(HEART).weapon!.look).toBe('heartBeam');
    const rig = UNIT_RIGS[HEART]!();
    expect(rig.weapon).toBe('heartBeam');
    expect(muzzleCount(rig)).toBe(1);
    for (const own of ['heartBeam', undefined] as const) {
      const plan = planShot(beamShot, own, 50);
      expect(plan.look, String(own)).toBe('heartBeam');
      expect(plan.muzzle).toBeUndefined();
      expect(plan.holdMs).toBeUndefined();
      expect(plan.delayMs).toBe(0);
    }
    expect(HEART_BEAM_MS).toBeGreaterThanOrEqual(300);
    expect(HEART_BEAM_MS).toBeLessThanOrEqual(500);
    expect(shotDuration('heartBeam', 6, 50)).toBe(HEART_BEAM_MS);
    // It charges at its snout first, larger than any other Shardborn charge.
    expect(rig.charge).toBeGreaterThan(0);
    expect(rig.chargeSize).toBeGreaterThan(UNIT_RIGS.shb_monolith!().chargeSize ?? 1);
  });

  it('LSR-3: the look is a held crystal beam, far thicker than the lance and the Lens laser, pink with a big flash, within the brightness cap', () => {
    const L = LOOKS.heartBeam;
    expect(L.beam).toBe(HEART_BEAM_MS);
    expect(L.hold).toBeFalsy();
    expect(L.crystal).toBe(true);
    expect(L.heavy).toBe(true);
    expect(L.width).toBeGreaterThanOrEqual(3 * LOOKS.lensBeam.width);
    expect(L.width).toBeGreaterThanOrEqual(5 * LOOKS.lance.width);
    expect(L.width).toBeGreaterThan(LOOKS.focusBeam.width);
    expect(L.intensity).toBeGreaterThan(LOOKS.lensBeam.intensity);
    expect(L.intensity).toBeGreaterThanOrEqual(LOOKS.lance.intensity);
    expect(L.intensity).toBeLessThanOrEqual(2.6);
    expect(L.flash).toBeGreaterThan(LOOKS.lance.flash);
    // Pink: red and blue well above green.
    const r = (L.color >> 16) & 255;
    const g = (L.color >> 8) & 255;
    const b = L.color & 255;
    expect(r).toBeGreaterThan(g + 80);
    expect(b).toBeGreaterThan(g + 80);
  });

  it('LSR-3: it flashes at the snout, holds its beam, and bursts once over its splash in crystal light, never a fireball', () => {
    const fx = new CombatFx();
    const from = new THREE.Vector3(2, 1.2, 2);
    const to = new THREE.Vector3(7, 0.3, 4);
    fx.muzzle('heartBeam', from, new THREE.Vector3(1, 0, 0), 0);
    fx.shot('heartBeam', from, to, 50, 0);
    fx.burst('heartBeam', to, 1.2, 0);
    fx.update(16, 0.016);
    expect(fx.particleCounts.glow).toBeGreaterThan(20);
    expect(fx.particleCounts.smoke).toBe(0);
    expect(live(fx).length).toBe(1);
    expect(live(fx)[0]!.splash).toBe(1.2);
    // The simulation's splash a tick later adds no fireball (it would bring smoke).
    fx.splash(to, 1.2, 60);
    fx.update(80, 0.016);
    expect(fx.particleCounts.smoke).toBe(0);
    // Held, then gone.
    fx.update(HEART_BEAM_MS - 40, 0.016);
    expect(live(fx).length).toBe(1);
    fx.update(HEART_BEAM_MS + 20, 0.016);
    expect(live(fx).length).toBe(0);
    // A beam drawn without the view's burst (its shooter out of sight) still bursts on the simulation's splash, once.
    const far = new CombatFx();
    far.shot('heartBeam', from, to, 50, 0);
    far.update(16, 0.016);
    const before = far.particleCounts.glow;
    far.splash(to, 1.2, 50);
    far.update(66, 0.016);
    expect(far.particleCounts.glow).toBeGreaterThan(before + 8);
    expect(far.particleCounts.smoke).toBe(0);
    expect(live(far)[0]!.splash).toBe(1.2);
  });

  it('LSR-3: the view bursts the beam over its splash as it lands and holds back the fireball while it charges', async () => {
    const { readFileSync } = await import('node:fs');
    const src = readFileSync('src/render3d/view3d.ts', 'utf8');
    expect(src).toContain('if (splash) this.fx.burst(look, p.to, splash, now);');
    expect(src).toContain('LOOKS[p.look].beam && LOOKS[p.look].crystal');
  });

  it('LSR-3: the classic view draws a charge, a thick held beam with a white core and a burst the size of the splash, no fireball', async () => {
    const { Effects, HEART_BEAM_2D, SHB_CHARGE_2D } = await import('../../src/render/effects');
    expect(HEART_BEAM_2D.ms).toBeGreaterThanOrEqual(300);
    expect(HEART_BEAM_2D.ms).toBeLessThanOrEqual(500);
    expect(HEART_BEAM_2D.width).toBeGreaterThan(5 * 2);
    expect(HEART_BEAM_2D.core).toBeGreaterThan(1.6);
    expect(muzzleFor('heartBeam').width).toBeGreaterThan(muzzleFor('lance').width);
    const charge = SHB_CHARGE_2D[HEART]!;
    expect(charge.r).toBeGreaterThan(SHB_CHARGE_2D.shb_monolith!.r);
    const fx = new Effects();
    const kindOf = (id: number): string | undefined => (id === 7 ? HEART : undefined);
    fx.spawn(beamShot, 0, kindOf);
    const shown = (): number => fx.layer.children.filter((c) => c.visible).length;
    // At first only the charge glow.
    fx.update(charge.ms / 2);
    expect(shown()).toBe(1);
    // Then the flash, the beam and its burst.
    fx.update(charge.ms + 30);
    expect(shown()).toBeGreaterThanOrEqual(3);
    // The simulation's splash a tick later is not drawn as a fireball as well.
    const before = fx.layer.children.length;
    const boom: SimEvent = { t: 'boom', x: beamShot.tx, y: beamShot.ty, r: 1.2 };
    fx.spawn(boom, 50, kindOf);
    expect(fx.layer.children.length).toBe(before);
    // The beam is still held a moment, then all of it is gone within a second.
    fx.update(charge.ms + HEART_BEAM_2D.ms - 50);
    expect(shown()).toBeGreaterThanOrEqual(2);
    fx.update(charge.ms + 1000);
    expect(fx.layer.children.length).toBe(0);
    // Any other splash still bursts.
    fx.spawn({ t: 'boom', x: 20 * FP, y: 20 * FP, r: 1 }, 2000);
    expect(fx.layer.children.length).toBeGreaterThan(0);
  });
});

describe('LSR-3: the Heartstone\'s beam sounds deep and powerful in glass', () => {
  const who: SoundWho = { kindOf: (id) => (id === 7 ? HEART : undefined), factionOf: () => 'crystal', boomFaction: () => 'crystal' };
  const gains = (r: Recipe): number => r.layers.reduce((s, l) => s + l.gain, 0);
  const lowest = (r: Recipe): number => Math.min(...r.layers.filter((l) => l.src === 'osc').map((l) => Math.min(l.freq ?? Infinity, l.to ?? Infinity)));

  it('LSR-3: the heartBeam shot maps to its own crystal sound, louder than other shots', () => {
    const s = worldSoundFor(beamShot, 0, who);
    expect(s.name).toBe('heartBeam');
    expect(s.faction).toBe('crystal');
    expect(CRYSTAL_ONLY).toContain('heartBeam');
    expect(recipeFor('heartBeam', 'crystal')).toBeDefined();
    expect(recipeFor('heartBeam', 'human')).toBeUndefined();
    expect(HEART_BEAM_GAIN).toBeGreaterThan(1);
    expect(s.gain).toBeCloseTo(soundFor(beamShot, 0).gain * HEART_BEAM_GAIN);
    expect(s.gain).toBeLessThanOrEqual(1);
    // The Glare Skimmer keeps its lance.
    expect(worldSoundFor({ ...beamShot, weapon: 'lance', src: 9 }, 0, { ...who, kindOf: () => 'ali_skimmer', factionOf: () => 'alien' }).name).toBe('lance');
  });

  it('LSR-3: it is lower, heavier and longer than the held lasers, and stays in the glass palette', () => {
    const heart = recipeFor('heartBeam', 'crystal')!;
    for (const [name, other] of [['crystal lance', recipeFor('lance', 'crystal')!], ['skimmer lance', recipeFor('lance', 'alien')!]] as const) {
      expect(gains(heart), name).toBeGreaterThan(gains(other));
      expect(lowest(heart), name).toBeLessThan(lowest(other));
    }
    expect(lowest(heart)).toBeLessThanOrEqual(60);
    expect(Math.max(...heart.layers.map((l) => l.at + l.dur))).toBeGreaterThanOrEqual(0.45);
    // A deep weight under it, and glass partials that ring on (whole-number ratios only).
    expect(heart.layers.some((l) => l.src === 'osc' && l.role === 'body' && (l.freq ?? 0) <= 120)).toBe(true);
    expect(heart.layers.every((l) => (l.ratios ?? [1]).every((r) => Number.isInteger(r)))).toBe(true);
  });
});
