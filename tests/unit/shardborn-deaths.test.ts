import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { UNIT_DEFS } from '../../src/data/defs';
import { worldSoundFor, type SoundWho } from '../../src/audio/plan';
import { COLOSSUS_BURST, CRYSTAL_ONLY, recipeFor, WORLD_SOUNDS, type Recipe } from '../../src/audio/recipes';
import { COLOSSUS_CRACK_MS, crystalDeathPlan, isCrystalColossus } from '../../src/render3d/crystalDeath';
import { chunkCount, chunkScale, Debris } from '../../src/render3d/debris3d';
import { CombatFx } from '../../src/render3d/fx3d';
import { FP, type SimEvent } from '../../src/sim';

const SHB_UNITS = Object.keys(UNIT_DEFS).filter((k) => UNIT_DEFS[k]!.faction === 'crystal');
const TEAM = 0x3fa0ff;
const die = (kind: string, extra: Partial<Extract<SimEvent, { t: 'die' }>> = {}): SimEvent => ({ t: 'die', x: 3 * FP, y: 3 * FP, big: true, owner: 0, id: 8, kind, ...extra });

/** A colossus dying through CombatFx as the view drives it: the crack at 0, the burst when it ends. */
function colossusFx(kind: string, onScreen = true): CombatFx {
  const fx = new CombatFx();
  const plan = crystalDeathPlan(kind);
  const at = new THREE.Vector3(5, 0, 5);
  const mid = new THREE.Vector3(5, 0.8, 5);
  fx.colossusCrack(mid, 1, TEAM, plan, 0);
  for (let t = 16; t < plan.crackMs; t += 16) fx.update(t, 0.016);
  const crown = plan.hero ? [] : [new THREE.Vector3(5.2, 1.6, 5), new THREE.Vector3(5, 1.6, 5.2), new THREE.Vector3(4.8, 1.6, 4.8)];
  fx.colossusBurst(at, mid, 1, TEAM, plan, crown, plan.crackMs, onScreen);
  fx.update(plan.crackMs + 16, 0.016);
  return fx;
}
const runTo = (fx: CombatFx, from: number, to: number): void => {
  for (let t = from; t <= to; t += 50) fx.update(t, 0.05);
};
const length = (r: Recipe): number => Math.max(...r.layers.map((l) => l.at + l.dur));
const gains = (r: Recipe): number => r.layers.reduce((s, l) => s + l.gain, 0);
const lowest = (r: Recipe): number => Math.min(...r.layers.filter((l) => l.src === 'osc').map((l) => Math.min(l.freq ?? 1e9, l.to ?? 1e9)));

describe('SHB-39: a Monolith or Heartstone dies in a moment of its own', () => {
  it('SHB-39: only the Monolith and Heartstone die as a colossus, and their death plan cracks first and throws more and larger debris than any other crystal death', () => {
    expect(SHB_UNITS.filter(isCrystalColossus).sort()).toEqual(['shb_heartstone', 'shb_monolith']);
    // No Aegis or Vrax walker or hero takes the crystal death.
    for (const k of ['hum_sentinel', 'ali_thresher', 'hum_paladin', 'ali_strider']) if (UNIT_DEFS[k]) expect(isCrystalColossus(k), k).toBe(false);
    const ordinary = crystalDeathPlan('shb_geode');
    const mono = crystalDeathPlan('shb_monolith');
    const heart = crystalDeathPlan('shb_heartstone');
    expect(ordinary.colossus).toBe(false);
    expect(ordinary.crackMs).toBe(0);
    for (const p of [mono, heart]) {
      expect(p.colossus).toBe(true);
      expect(p.crackMs).toBe(COLOSSUS_CRACK_MS);
      expect(p.crackMs).toBeGreaterThanOrEqual(300);
      expect(p.shards).toBeGreaterThan(ordinary.shards);
      expect(p.rings).toBeGreaterThan(ordinary.rings);
      expect(p.debris).toBe('crystalColossus');
      // A mild shake, below a hero's metal death (0.3) and the Starfall's (0.6).
      expect(p.shake).toBeGreaterThan(ordinary.shake);
      expect(p.shake).toBeLessThan(0.3);
    }
    // The Heartstone, a hero falling, is the biggest of all, with a pulse of light and a lingering stump.
    expect(heart.shards).toBeGreaterThan(mono.shards);
    expect(heart.shardSize[1]).toBeGreaterThan(mono.shardSize[1]);
    expect(heart.rings).toBeGreaterThan(mono.rings);
    expect(heart.stumpMs).toBeGreaterThan(5000);
    expect(heart.pulseMs).toBeGreaterThan(1500);
    expect(mono.stumpMs).toBe(0);
    // Pooled debris: more chunks, and larger, than an ordinary crystal death or even a building.
    for (let seed = 1; seed < 60; seed++) {
      expect(chunkCount('crystalColossus', seed, 1)).toBeGreaterThan(chunkCount('crystal', seed, 1));
      expect(chunkCount('crystalColossus', seed, 1)).toBeLessThanOrEqual(15);
    }
    expect(chunkScale('crystalColossus')[0]).toBeGreaterThan(chunkScale('crystal')[0]);
    expect(chunkScale('crystalColossus')[1]).toBeGreaterThan(chunkScale('crystalBuilding')[1]);
    const a = new Debris();
    a.spawn('crystal', { x: 0, y: 0, z: 0 }, 11, 1, TEAM, 0);
    const b = new Debris();
    b.spawn('crystalColossus', { x: 0, y: 0, z: 0 }, 11, 1, TEAM, 0);
    b.update(16, 0.016);
    a.update(16, 0.016);
    expect(b.active).toBeGreaterThan(a.active);
    // Its shards lie on the ground longer than an ordinary death's.
    a.update(3700, 0.016);
    b.update(3700, 0.016);
    expect(a.active).toBe(0);
    expect(b.active).toBeGreaterThan(0);
    expect(b.activeColors).toContain(TEAM);
  });

  it('SHB-39: in the 3D view the body cracks with light, then shatters into large shards that land and lie still, crown blades and all, with no smoke', () => {
    // The crack: glows are in flight before the burst, and no shards yet.
    const crack = new CombatFx();
    crack.colossusCrack(new THREE.Vector3(5, 0.8, 5), 1, TEAM, crystalDeathPlan('shb_monolith'), 0);
    runTo(crack, 16, 400);
    expect(crack.particleCounts.glow).toBeGreaterThan(10);
    expect(crack.fragmentColors).toHaveLength(0);
    // The burst throws far more crystal than an ordinary death's shatter, the team colour among it.
    const ordinary = new CombatFx();
    ordinary.shatter(new THREE.Vector3(5, 0.8, 5), 0.6, TEAM, 0);
    ordinary.update(16, 0.016);
    const mono = colossusFx('shb_monolith');
    expect(mono.fragmentColors.length).toBeGreaterThan(2 * ordinary.fragmentColors.length);
    expect(mono.fragmentColors.filter((c) => c === TEAM).length).toBeGreaterThanOrEqual(3 + 3);
    // The ordinary death's fragments are gone within a second and a bit; the colossus's shards lie on for seconds.
    runTo(ordinary, 50, 1500);
    expect(ordinary.fragmentColors).toHaveLength(0);
    runTo(mono, 550, 2800);
    expect(mono.fragmentColors.length).toBeGreaterThan(10);
    runTo(mono, 2850, 5000);
    expect(mono.fragmentColors).toHaveLength(0);
    // Crystal only: no smoke or fire.
    expect(mono.particleCounts.smoke).toBe(0);
    const view = readFileSync('src/render3d/view3d.ts', 'utf8');
    expect(view).toContain("mode: 'colossus'");
    expect(view).toContain('this.fx.colossusBurst(');
    expect(view).toContain('this.debris.spawn(plan.debris');
  });

  it('SHB-39: the Heartstone falls biggest of all and leaves a crystal stump glowing for seconds; the camera shakes only when the death is on screen', () => {
    const mono = colossusFx('shb_monolith');
    const heart = colossusFx('shb_heartstone');
    expect(heart.fragmentColors.length).toBeGreaterThan(mono.fragmentColors.length);
    expect(heart.shake).toBeGreaterThan(mono.shake);
    // Long after every thrown shard has gone, the stump still stands.
    runTo(heart, 600, 5500);
    runTo(mono, 600, 5500);
    expect(mono.fragmentColors).toHaveLength(0);
    expect(heart.fragmentColors.length).toBeGreaterThanOrEqual(4);
    expect(heart.fragmentColors).toContain(TEAM);
    runTo(heart, 5550, 8500);
    expect(heart.fragmentColors).toHaveLength(0);
    expect(heart.particleCounts.smoke).toBe(0);
    // Off screen: the same burst, but no shake.
    const off = colossusFx('shb_heartstone', false);
    expect(off.shake).toBe(0);
    expect(heart.shake).toBe(0);
  });

  it('SHB-39: the Monolith shatters at about half to two-thirds the size of the Heartstone, fewer and smaller shards, fewer rings, a shorter flash and a lighter shake, yet still bigger than an ordinary crystal death (owner, round 5)', () => {
    const ordinary = crystalDeathPlan('shb_geode');
    const mono = crystalDeathPlan('shb_monolith');
    const heart = crystalDeathPlan('shb_heartstone');
    expect(heart.burst).toBe(1);
    expect(mono.burst).toBeGreaterThanOrEqual(0.5);
    expect(mono.burst).toBeLessThanOrEqual(0.67);
    expect(mono.shards / heart.shards).toBeLessThanOrEqual(0.67);
    expect(mono.shardSize[1] / heart.shardSize[1]).toBeLessThanOrEqual(0.67);
    expect(mono.shardSize[0]).toBeLessThan(heart.shardSize[0]);
    expect(mono.rings).toBeLessThan(heart.rings);
    expect(mono.rings).toBeGreaterThan(ordinary.rings);
    expect(mono.flashMs).toBeLessThan(heart.flashMs);
    expect(mono.shake / heart.shake).toBeLessThanOrEqual(0.67);
    expect(mono.shake).toBeGreaterThan(ordinary.shake);
    // As drawn: fewer shards, a lighter shake, and a smaller and briefer flash than the Heartstone's; more than an ordinary death.
    const m = colossusFx('shb_monolith');
    const h = colossusFx('shb_heartstone');
    expect(m.fragmentColors.length).toBeLessThan(0.67 * h.fragmentColors.length);
    expect(m.shake).toBeLessThanOrEqual(0.67 * h.shake);
    expect(m.particleCounts.glow).toBeLessThan(h.particleCounts.glow);
    const ordinaryFx = new CombatFx();
    ordinaryFx.shatter(new THREE.Vector3(5, 0.8, 5), 0.6, TEAM, 0);
    ordinaryFx.update(16, 0.016);
    expect(m.fragmentColors.length).toBeGreaterThan(ordinaryFx.fragmentColors.length);
    expect(m.particleCounts.glow).toBeGreaterThan(ordinaryFx.particleCounts.glow);
  });

  it('SHB-39: a brawl of colossus deaths stays inside the effect pools', () => {
    const fx = new CombatFx();
    for (let i = 0; i < 30; i++) {
      const kind = i % 2 ? 'shb_heartstone' : 'shb_monolith';
      const plan = crystalDeathPlan(kind);
      const p = new THREE.Vector3(i, 0.8, i);
      fx.colossusCrack(p, 1.2, TEAM, plan, i * 40);
      fx.colossusBurst(new THREE.Vector3(i, 0, i), p, 1.2, TEAM, plan, [p, p, p], i * 40 + plan.crackMs, true);
      fx.update(i * 40 + plan.crackMs, 0.016);
    }
    // The crystal fragments keep to their cap (FRAGMENT_CAP), and the glow layer to its budget.
    expect(fx.fragmentColors.length).toBeLessThanOrEqual(150);
    expect(fx.particleCounts.glow).toBeLessThanOrEqual(4096);
    const debris = new Debris();
    for (let i = 0; i < 30; i++) debris.spawn('crystalColossus', { x: i, y: 0, z: i }, i, 1.2, TEAM, 0);
    debris.update(16, 0.016);
    expect(debris.active).toBeLessThanOrEqual(debris.capacity);
  });

  it('SHB-39: the classic view gives them a larger, longer voxel shatter after a crack of light', async () => {
    const { Effects, COLOSSUS_CRACK_2D, COLOSSUS_FRAGMENTS_2D, HEARTSTONE_FRAGMENTS_2D, COLOSSUS_SCALE_2D } = await import('../../src/render/effects');
    // The Monolith's is the smaller (round 5): about 60% of the Heartstone's cubes and scale, well above an ordinary death's.
    expect(HEARTSTONE_FRAGMENTS_2D).toBeGreaterThanOrEqual(38);
    expect(COLOSSUS_FRAGMENTS_2D).toBeGreaterThanOrEqual(16);
    expect(COLOSSUS_FRAGMENTS_2D / HEARTSTONE_FRAGMENTS_2D).toBeLessThanOrEqual(0.67);
    expect(COLOSSUS_SCALE_2D.monolith / COLOSSUS_SCALE_2D.heartstone).toBeGreaterThanOrEqual(0.5);
    expect(COLOSSUS_SCALE_2D.monolith / COLOSSUS_SCALE_2D.heartstone).toBeLessThanOrEqual(0.67);
    const drawn = (e: SimEvent, at: number): number => {
      const fx = new Effects();
      fx.spawn(e, 0);
      fx.update(at);
      return fx.layer.children.length;
    };
    const geode = drawn(die('shb_geode'), 16);
    const mono = drawn(die('shb_monolith'), 16);
    const heart = drawn(die('shb_heartstone'), 16);
    expect(mono).toBeGreaterThan(geode + 5);
    expect(heart).toBeGreaterThan(mono);
    // An ordinary big death is over by 1.5 s; a colossus's cubes still lie there, and are gone in the end.
    expect(drawn(die('shb_geode'), 1500)).toBeLessThan(10);
    expect(drawn(die('shb_monolith'), COLOSSUS_CRACK_2D + 1800)).toBeGreaterThan(14);
    expect(drawn(die('shb_heartstone'), 20000)).toBe(0);
    // Its crack and the sound's are the 3D view's.
    expect(COLOSSUS_CRACK_2D).toBe(COLOSSUS_CRACK_MS);
    expect(COLOSSUS_BURST * 1000).toBe(COLOSSUS_CRACK_MS);
  });

  it('SHB-39: they sound the crystal colossus, a longer, deeper shatter than bigboom, within the loudness marks', () => {
    const who: SoundWho = { kindOf: () => undefined, factionOf: () => 'crystal', boomFaction: () => 'crystal' };
    for (const k of ['shb_monolith', 'shb_heartstone']) {
      expect(worldSoundFor(die(k), 0, who), k).toMatchObject({ name: 'colossus', faction: 'crystal' });
      expect(worldSoundFor(die(k, { big: false }), 0, who).name, k).toBe('colossus');
      // One run over still crunches.
      expect(worldSoundFor(die(k, { crushed: true }), 0, who).name, k).toBe('crunch');
    }
    expect(worldSoundFor(die('shb_geode'), 0, who).name).toBe('bigboom');
    expect(worldSoundFor(die('shb_geode', { big: false }), 0, who).name).toBe('pop');
    // Other factions' walkers and heroes keep their own.
    for (const k of ['hum_sentinel', 'hum_paladin', 'ali_thresher', 'ali_strider']) if (UNIT_DEFS[k]) expect(worldSoundFor(die(k), 0, who).name, k).toBe('bigboom');
    expect(CRYSTAL_ONLY).toContain('colossus');
    for (const f of ['human', 'alien'] as const) expect(recipeFor('colossus', f)).toBeUndefined();
    const c = recipeFor('colossus', 'crystal')!;
    const big = recipeFor('bigboom', 'crystal')!;
    expect(length(c)).toBeGreaterThan(length(big) + 0.8);
    expect(lowest(c)).toBeLessThan(lowest(big));
    // The shatter lands with the burst: its loudest layer starts at the end of the crack.
    const loudest = c.layers.reduce((a, l) => (l.gain > a.gain ? l : a));
    expect(loudest.at).toBe(COLOSSUS_BURST);
    // Loudness: louder in sum than bigboom, but below the loudest Aegis or Vrax sound, and no layer hotter than the
    // Starfall strike's.
    const biggest = Math.max(...WORLD_SOUNDS.map((n) => gains(recipeFor(n, 'human')!)));
    expect(gains(c)).toBeGreaterThan(gains(big));
    expect(gains(c)).toBeLessThan(biggest);
    const peak = (r: Recipe): number => Math.max(...r.layers.map((l) => l.gain));
    expect(peak(c)).toBeLessThanOrEqual(peak(recipeFor('sw_strike', 'crystal')!));
  });
});
