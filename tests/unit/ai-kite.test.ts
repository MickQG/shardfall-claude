import { describe, expect, it } from 'vitest';
import type { AiRules } from '../../src/ai/ai';
import { HARASS_LEASH } from '../../src/ai/harass';
import { unitDef } from '../../src/data/defs';
import { cost } from './battle';
import { AEGIS_ARMY, AEGIS_HOLD, INFANTRY_HOLD, kiteBench, MELEE_WAVE, meleeOverwhelmBench, overwhelmBench, RANGED_WAVE, rangedRunBench, STRAGGLE, VRAX_ARMY, WAVE_ARMY, type BenchResult, type MeleeDance, type RunBack } from './kiteBench';

/**
 * The kite and overwhelm scenarios (HAR-9, HAR-10; spec 033) on open ground, with the real Hard AI deciding from fog-limited
 * snapshots (see kiteBench.ts). In the kite variants the AI's base has a power plant and two defences a few tiles in front
 * of its headquarters (kiteBase), as a Hard AI has by then. 90 s for the kite variants and 60 s for the overwhelm scenario.
 *
 * Without the harassment discipline (rules.harassCover and rules.sightRatio off: the AI as spec 033 shipped), the same on
 * seeds 1 to 3:
 *   skimmer (Aegis AI, 18 units, 4100 credits, vs 4 Glare Skimmers at 3800)
 *     aiLost 4100 (the whole army dies), harasserLost 0, maxStray 5.8 to 5.9.
 *   bulwark (Vrax AI, 13 units, 3850 credits, vs 4 Bulwarks at 3200 using kiteOrders)
 *     aiLost 3850 (the whole army dies), harasserLost 2400 (three of the four Bulwarks).
 *   overwhelm (Aegis wave of 14 units, 3400 credits, vs 22 Vrax units at 7380 holding the middle)
 *     the wave meets the army, retreats once in contact and is wiped out: survival 0, aiLost 3400.
 *
 * With it (seeds 1 / 2 / 3): skimmer aiLost 1400 / 1050 / 1050, all four Skimmers killed under the turrets (AI-45), maxStray
 * 10.4 / 9.0 / 9.0; bulwark aiLost 2280 on each seed, all four Bulwarks killed, maxStray 8.3 (with AI-47 since 2026-12-04:
 * aiLost 1150, maxStray 5.3); overwhelm: the wave turns on sight of the army (AI-46) and keeps 76%.
 *
 * The melee overwhelm scenario (HAR-12, AI-47): a Vrax wave of 3 Brutes, 10 Skitterers and 2 Stalkers (3730) meets 5 Bulwarks,
 * 14 Riflemen and 8 Rocketeers (7400) holding the middle. Without AI-47 (rules.meleeRun off), the same on seeds 1 to 3: one
 * fighting retreat, 21 decisions with melee units holding its concave, 12 attack-moves sending retreating melee units back,
 * melee units exposed (in enemy reach, nothing in their own) for 1141 unit-ticks, the wave's centre turning back 3 times, and
 * survival 0 (the whole wave dies, killing nothing). With it: no fighting retreat, none sent back, exposed 339 unit-ticks, 1
 * turn, survival 0.898 (it loses 380).
 *
 * The ranged run scenario (HAR-13, AI-48): 6 Glare Skimmers (5700, speed 38) meet 30 Riflemen and 30 Rocketeers (10600,
 * speeds 28 and 27) holding the middle; overwhelmed, the wave can outrun them and runs. Without AI-48 (rules.runClear off):
 * 8 / 5 / 8 attack-moves send running Skimmers back on seeds 1 / 2 / 3 and the whole wave dies (killing 400 / 300 / 400).
 * With it: none sent back, survival 0.889 / 0.833 / 0.889.
 *
 * Since the Glare Skimmer slowed from 40 to 38 (SKM-1, 2026-12-04) the HAR-9 Skimmer variant measures aiLost
 * 1850 / 2600 / 2600 with 4 / 3 / 3 Skimmers killed, still under the 4100 baseline.
 *
 * Since the Bulwark's range went from 6 to 5 (owner, 2026-12-06; BAL-18) the Skimmer variant's army has one more Rifleman
 * squad (11 Riflemen, 4200; see AEGIS_ARMY): with 4100 it lost everything on seeds 1 to 3, disciplined or not. Now: aiLost
 * 800 on each seed, all four Skimmers killed, maxStray 8.2 / 9.3 / 9.3; without the discipline it loses all 4200 and kills
 * none. Kiting Bulwarks (range 5): aiLost 460 on each seed, all four killed, maxStray 6.3.
 *
 * Owner's round 7 left the Bulwark at range 5.5 and the Glare Skimmer at range 8 (BAL-18, SKM-1). Before AI-50 and AI-51
 * the Skimmer variant measured aiLost 3300 / 3050 / 3050 with two Skimmers killed, maxStray 10.8 / 16.8 / 16.8 and 3 / 5 / 5
 * units straggled, and flipped to losing all 4200 with Skimmer range 8.5 or 9. With them (seeds 1 / 2 / 3, and 4 to 6 as
 * seed 2): aiLost 1150 / 1250 / 1250, 4 / 3 / 3 Skimmers killed, maxStray 8.7, none straggled; without the discipline it
 * still loses all 4200 and kills none. Kiting Bulwarks: aiLost 1230 on each seed, all four killed, maxStray 8.2.
 *
 * Owner's round 8 put the Bulwark back at range 6 (BAL-18), as far as the Spitter. With the old Vrax army (four Spitter
 * squads, 3850) seed 1 lost everything (two Bulwarks killed) while seeds 2 and 3 lost 900 and 1210; so the Vrax army has
 * one more Spitter squad (4070), as the Skimmer variant gained a Rifleman squad at range 5. Now: aiLost 540 / 1810 / 1370,
 * all four Bulwarks killed, maxStray 5.5 / 5.9 / 5.4; without the discipline it still loses all 4070.
 *
 * Owner's round 12 (issue #241) made the Skimmer's lance laser damage (LSR-1: 40% against light armour, 100% against heavy
 * armour and structures; it was 50%, 160% and 60%). Four Skimmers then burn the two Pulse Turrets down from beyond their
 * reach before the turrets kill any, and the Skimmer variant lost all 4200 and killed none on seeds 1 to 3, with the
 * discipline or without it (the Hornet's reach, HRN-10, plays no part: no Hornet is in the bench). So the Aegis base has a
 * third turret (KITE_THIRD_TURRET in kiteBench.ts). Now: aiLost 1850 on each seed, all four Skimmers killed, maxStray
 * 8.8 / 9.0 / 9.0, none straggled; without the discipline it loses all 4200 and kills none. Kiting Bulwarks unchanged.
 */

/** The benches take a few seconds each, and several seconds more when the whole suite runs in parallel. */
const TIMEOUT = 120_000;
/** HAR-9's stray limit: HARASS_LEASH (AI-40) plus 4 tiles. */
const STRAY_LIMIT = HARASS_LEASH + 4;
const BASELINE = { skimmerAiLost: 4200, bulwarkAiLost: 4070 };
const SEEDS = [1, 2, 3];
/** The AI without the harassment discipline (AI-45, AI-46, AI-50, AI-51). */
const UNDISCIPLINED: Partial<AiRules> = { harassCover: false, sightRatio: 0, harassDefences: false, harassRecall: false };

const memo = new Map<string, BenchResult>();
const once = (key: string, f: () => BenchResult): BenchResult => {
  if (!memo.has(key)) memo.set(key, f());
  return memo.get(key)!;
};
const skimmer = (seed = 1): BenchResult => once(`skimmer${seed}`, () => kiteBench('skimmer', { seed }));
const bulwark = (seed = 1): BenchResult => once(`bulwark${seed}`, () => kiteBench('bulwark', { seed }));
const overwhelm = (): BenchResult => once('overwhelm', () => overwhelmBench());
const meleeMemo = new Map<string, BenchResult & MeleeDance>();
const melee = (meleeRun = true): BenchResult & MeleeDance => {
  const key = String(meleeRun);
  if (!meleeMemo.has(key)) meleeMemo.set(key, meleeOverwhelmBench({ rules: { meleeRun } }));
  return meleeMemo.get(key)!;
};

const runMemo = new Map<string, BenchResult & RunBack>();
const ranged = (runClear = true): BenchResult & RunBack => {
  const key = String(runClear);
  if (!runMemo.has(key)) runMemo.set(key, rangedRunBench({ rules: { runClear } }));
  return runMemo.get(key)!;
};

const army = (kinds: string[]): number => cost(kinds.reduce<Record<string, number>>((m, k) => ({ ...m, [k]: (m[k] ?? 0) + 1 }), {}));

/** The numbers that must be finite and in range whatever the AI does. */
const sane = (r: BenchResult, startCost: number, foeCost: number): void => {
  for (const v of [r.aiLost, r.foeLost, r.aiValueLeft, r.aiValueStart, r.maxStray, r.drift, r.survival, r.straggled, r.everStraggled]) expect(Number.isFinite(v)).toBe(true);
  expect(r.aiValueStart).toBeCloseTo(startCost, 6);
  expect(r.aiLost).toBeGreaterThanOrEqual(0);
  expect(r.aiLost).toBeLessThanOrEqual(startCost);
  expect(r.foeLost).toBeGreaterThanOrEqual(0);
  expect(r.foeLost).toBeLessThanOrEqual(foeCost);
  expect(r.survival).toBeGreaterThanOrEqual(0);
  expect(r.survival).toBeLessThanOrEqual(1);
  expect(r.aiUnitsEnd).toBeLessThanOrEqual(r.aiUnitsStart);
  expect(r.everStraggled).toBeLessThanOrEqual(r.aiUnitsStart);
};

describe('the kite scenario (HAR-9)', () => {
  it('HAR-9: Glare Skimmers harass an Aegis army on open ground: the bench runs, is deterministic, and reports value traded and stray', () => {
    const r = skimmer();
    sane(r, army(AEGIS_ARMY), 4 * unitDef('ali_skimmer').cost);
    expect(r.aiUnitsStart).toBe(AEGIS_ARMY.length);
    expect(army(AEGIS_ARMY)).toBeGreaterThanOrEqual(4 * unitDef('ali_skimmer').cost);
    // Same numbers twice.
    const again = kiteBench('skimmer');
    expect(again.hash).toBe(r.hash);
    expect({ ...again, stats: undefined }).toEqual({ ...r, stats: undefined });
    // The harassers did something: either side lost value, or the army moved.
    expect(r.aiLost + r.foeLost + r.drift).toBeGreaterThan(0);
  }, TIMEOUT);

  it('HAR-9: Bulwark Tanks kite a Vrax army with HAR-7 kiteOrders: the bench runs, is deterministic, and reports value traded and stray', () => {
    const r = bulwark();
    sane(r, army(VRAX_ARMY), 4 * 800);
    expect(r.aiUnitsStart).toBe(VRAX_ARMY.length);
    expect(army(VRAX_ARMY)).toBeGreaterThanOrEqual(4 * 800);
    const again = kiteBench('bulwark');
    expect(again.hash).toBe(r.hash);
    expect({ ...again, stats: undefined }).toEqual({ ...r, stats: undefined });
    expect(r.aiLost + r.foeLost + r.drift).toBeGreaterThan(0);
  }, TIMEOUT);

  it('HAR-9: without the harassment discipline the Aegis army loses most of its value to Skimmers that lose none; the Vrax army loses 2730 of 4070 to kiting Bulwarks (all of it before CMB-23)', () => {
    const s = once('skimmerOff', () => kiteBench('skimmer', { rules: UNDISCIPLINED }));
    expect(s.aiLost).toBeGreaterThan(0.5 * s.aiValueStart);
    expect(s.foeLost).toBeLessThan(0.5 * 4 * unitDef('ali_skimmer').cost);
    const b = once('bulwarkOff', () => kiteBench('bulwark', { rules: UNDISCIPLINED }));
    // Round 13: its Spitters aim at the Bulwarks they counter (CMB-23) and kill all four, losing 2730 (it lost all 4070).
    expect(b.aiLost).toBe(2730);
    expect(s.aiLost).toBe(BASELINE.skimmerAiLost);
  }, TIMEOUT);

  // The pass marks of spec 033 (HAR-9), on seeds 1 to 3.
  it('HAR-9 pass mark, AI-45, AI-50, AI-51: against Glare Skimmers the AI loses less value than the baseline (4200) and strays at most HARASS_LEASH + 4 tiles from its army centre', () => {
    for (const seed of SEEDS) {
      const r = skimmer(seed);
      expect(r.aiLost, `seed ${seed}`).toBeLessThan(BASELINE.skimmerAiLost);
      expect(r.maxStray, `seed ${seed}`).toBeLessThanOrEqual(STRAY_LIMIT);
      expect(r.straggled, `seed ${seed}`).toBe(0);
    }
  }, 3 * TIMEOUT);

  it('HAR-9 pass mark, AI-45: against kiting Bulwarks the AI loses less value than the baseline (4070) and strays at most HARASS_LEASH + 4 tiles from its army centre', () => {
    for (const seed of SEEDS) {
      const r = bulwark(seed);
      expect(r.aiLost, `seed ${seed}`).toBeLessThan(BASELINE.bulwarkAiLost);
      expect(r.maxStray, `seed ${seed}`).toBeLessThanOrEqual(STRAY_LIMIT);
      expect(r.straggled, `seed ${seed}`).toBe(0);
    }
  }, 3 * TIMEOUT);
});

describe('the overwhelm scenario (HAR-10)', () => {
  it('HAR-10: an Aegis wave meets a Vrax army of about twice its power: the bench runs, is deterministic, and reports survival and retreats', () => {
    const r = overwhelm();
    sane(r, army(WAVE_ARMY), 7380);
    expect(r.aiValueStart / 7380).toBeLessThan(0.55);
    expect(r.aiValueStart / 7380).toBeGreaterThan(0.4);
    expect(r.stats.waves).toBeGreaterThanOrEqual(1);
    const again = overwhelmBench();
    expect(again.hash).toBe(r.hash);
    expect(again.survival).toBe(r.survival);
    expect(again.stats.retreats).toBe(r.stats.retreats);
  }, TIMEOUT);

  it('HAR-10: without turning on sight the wave is wiped out: it retreats only once in contact, and less than 40% survives after 60 s', () => {
    const r = once('overwhelmOff', () => overwhelmBench({ rules: UNDISCIPLINED }));
    expect(r.stats.retreats).toBeGreaterThanOrEqual(1);
    expect(r.survival).toBeLessThan(0.4);
    expect(STRAGGLE).toBe(12);
  }, TIMEOUT);

  // The pass mark of spec 033 (HAR-10).
  it('HAR-10 pass mark, AI-46: the wave turns on sight of the army, retreats and keeps at least 40% of its value after 60 s', () => {
    const r = overwhelm();
    expect(r.stats.retreats).toBeGreaterThanOrEqual(1);
    expect(r.stats.sightTurns).toBeGreaterThanOrEqual(1);
    expect(r.survival).toBeGreaterThanOrEqual(0.4);
    expect(STRAGGLE).toBe(12);
  }, TIMEOUT);
});

describe('the melee overwhelm scenario (HAR-12)', () => {
  it('HAR-12: a Vrax melee wave meets an Aegis army of about twice its power: the bench runs, is deterministic, and reports survival, fighting retreats and the dance', () => {
    const r = melee();
    sane(r, army(MELEE_WAVE), army(AEGIS_HOLD));
    expect(r.aiValueStart / army(AEGIS_HOLD)).toBeGreaterThan(0.45);
    expect(r.aiValueStart / army(AEGIS_HOLD)).toBeLessThan(0.55);
    expect(r.stats.waves).toBeGreaterThanOrEqual(1);
    for (const v of [r.exposed, r.reversals, r.meleeFighting, r.pulledBack]) expect(Number.isInteger(v) && v >= 0).toBe(true);
    const again = meleeOverwhelmBench();
    expect(again.hash).toBe(r.hash);
    expect({ ...again, stats: undefined }).toEqual({ ...r, stats: undefined });
  }, TIMEOUT);

  it('HAR-12: without AI-47 the melee wave dances: it makes a fighting retreat, holds its concave in front of the enemy, is sent back into it, and is wiped out', () => {
    const r = melee(false);
    expect(r.stats.retreats).toBeGreaterThanOrEqual(1);
    expect(r.stats.fightingRetreats).toBeGreaterThanOrEqual(1);
    expect(r.meleeFighting).toBeGreaterThan(0);
    expect(r.pulledBack).toBeGreaterThan(0);
    expect(r.survival).toBeLessThan(0.2);
  }, TIMEOUT);

  // The pass mark of HAR-12.
  it('HAR-12 pass mark, AI-47: the melee wave retreats with no fighting retreat and no unit sent back, and keeps clearly more value after 60 s than without AI-47 (at least 50%, and 0.3 more)', () => {
    const on = melee();
    const off = melee(false);
    expect(on.stats.retreats).toBeGreaterThanOrEqual(1);
    expect(on.stats.fightingRetreats).toBe(0);
    expect(on.meleeFighting).toBe(0);
    expect(on.pulledBack).toBe(0);
    expect(on.survival).toBeGreaterThanOrEqual(0.5);
    expect(on.survival).toBeGreaterThanOrEqual(off.survival + 0.3);
    expect(on.exposed).toBeLessThan(off.exposed);
  }, 2 * TIMEOUT);
});

describe('the ranged run scenario (HAR-13)', () => {
  it('HAR-13: a Vrax Skimmer wave meets an Aegis infantry army of about twice its power: the bench runs, is deterministic, and the wave can outrun it', () => {
    const r = ranged();
    sane(r, army(RANGED_WAVE), army(INFANTRY_HOLD));
    expect(r.aiValueStart / army(INFANTRY_HOLD)).toBeGreaterThan(0.45);
    expect(r.aiValueStart / army(INFANTRY_HOLD)).toBeLessThan(0.6);
    expect(Number.isInteger(r.pulledBack) && r.pulledBack >= 0).toBe(true);
    const again = rangedRunBench();
    expect(again.hash).toBe(r.hash);
  }, TIMEOUT);

  it('HAR-13: without AI-48 the running wave is sent back into the enemy by its stale concave and is wiped out', () => {
    const r = ranged(false);
    expect(r.stats.retreats).toBeGreaterThanOrEqual(1);
    expect(r.stats.fightingRetreats).toBe(0);
    expect(r.pulledBack).toBeGreaterThan(0);
    expect(r.survival).toBeLessThan(0.2);
  }, TIMEOUT);

  // The pass mark of HAR-13.
  it('HAR-13 pass mark, AI-48: ranged units that can outrun the overwhelming army run clear, none is sent back, and the wave keeps at least 60% of its value after 60 s', () => {
    const on = ranged();
    expect(on.stats.retreats).toBeGreaterThanOrEqual(1);
    expect(on.stats.fightingRetreats).toBe(0);
    expect(on.pulledBack).toBe(0);
    expect(on.survival).toBeGreaterThanOrEqual(0.6);
    // Units that cannot outrun still fight their way back (AI-37): HAR-10's Aegis wave makes a fighting retreat.
    expect(overwhelm().stats.fightingRetreats).toBeGreaterThanOrEqual(1);
  }, 2 * TIMEOUT);
});
