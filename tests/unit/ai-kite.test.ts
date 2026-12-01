import { describe, expect, it } from 'vitest';
import type { AiRules } from '../../src/ai/ai';
import { HARASS_LEASH } from '../../src/ai/harass';
import { cost } from './battle';
import { AEGIS_ARMY, kiteBench, overwhelmBench, STRAGGLE, VRAX_ARMY, WAVE_ARMY, type BenchResult } from './kiteBench';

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
 * 10.4 / 9.0 / 9.0; bulwark aiLost 2280 on each seed, all four Bulwarks killed, maxStray 8.3; overwhelm: the wave turns on
 * sight of the army (AI-46) and keeps 76%.
 */

/** The benches take a few seconds each, and several seconds more when the whole suite runs in parallel. */
const TIMEOUT = 120_000;
/** HAR-9's stray limit: HARASS_LEASH (AI-40) plus 4 tiles. */
const STRAY_LIMIT = HARASS_LEASH + 4;
const BASELINE = { skimmerAiLost: 4100, bulwarkAiLost: 3850 };
const SEEDS = [1, 2, 3];
/** The AI without the harassment discipline (AI-45, AI-46). */
const UNDISCIPLINED: Partial<AiRules> = { harassCover: false, sightRatio: 0 };

const memo = new Map<string, BenchResult>();
const once = (key: string, f: () => BenchResult): BenchResult => {
  if (!memo.has(key)) memo.set(key, f());
  return memo.get(key)!;
};
const skimmer = (seed = 1): BenchResult => once(`skimmer${seed}`, () => kiteBench('skimmer', { seed }));
const bulwark = (seed = 1): BenchResult => once(`bulwark${seed}`, () => kiteBench('bulwark', { seed }));
const overwhelm = (): BenchResult => once('overwhelm', () => overwhelmBench());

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
    sane(r, army(AEGIS_ARMY), 4 * 950);
    expect(r.aiUnitsStart).toBe(AEGIS_ARMY.length);
    expect(army(AEGIS_ARMY)).toBeGreaterThanOrEqual(4 * 950);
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

  it('HAR-9: without the harassment discipline the harassers win: the Aegis army loses most of its value to Skimmers that lose none, and the Vrax army is wiped out by kiting Bulwarks', () => {
    const s = once('skimmerOff', () => kiteBench('skimmer', { rules: UNDISCIPLINED }));
    expect(s.aiLost).toBeGreaterThan(0.5 * s.aiValueStart);
    expect(s.foeLost).toBeLessThan(0.5 * 4 * 950);
    const b = once('bulwarkOff', () => kiteBench('bulwark', { rules: UNDISCIPLINED }));
    expect(b.aiLost).toBe(BASELINE.bulwarkAiLost);
    expect(s.aiLost).toBe(BASELINE.skimmerAiLost);
  }, TIMEOUT);

  // The pass marks of spec 033 (HAR-9), on seeds 1 to 3.
  it('HAR-9 pass mark, AI-45: against Glare Skimmers the AI loses less value than the baseline (4100) and strays at most HARASS_LEASH + 4 tiles from its army centre', () => {
    for (const seed of SEEDS) {
      const r = skimmer(seed);
      expect(r.aiLost, `seed ${seed}`).toBeLessThan(BASELINE.skimmerAiLost);
      expect(r.maxStray, `seed ${seed}`).toBeLessThanOrEqual(STRAY_LIMIT);
      expect(r.straggled, `seed ${seed}`).toBe(0);
    }
  }, 3 * TIMEOUT);

  it('HAR-9 pass mark, AI-45: against kiting Bulwarks the AI loses less value than the baseline (3850) and strays at most HARASS_LEASH + 4 tiles from its army centre', () => {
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
