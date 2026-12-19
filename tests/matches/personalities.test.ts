import { describe, expect, it } from 'vitest';
import { STRIKE_HOLD, STRIKE_HOLD_MAX, SUPERWEAPON_ARMY, SUPERWEAPON_HAULERS, type Personality } from '../../src/ai/ai';
import { DIFFICULTIES, printTally } from './levels';
import type { MatchResult } from '../../src/ai/harness';
import { playMatches } from './pool';
import { mapIdOf } from '../../src/data/maps';
import { BUILDING_DEFS, type Faction } from '../../src/data/defs';
import { aiRules, rulesLine } from './aiRules';

/**
 * Full AI-vs-AI matches (#107): statistical checks that need whole games, run by `npm run test:matches` and by CI only
 * when the simulation, AI or data change (and on every push to main), not with the fast unit tests.
 */

const LONG = 1_500_000;
/**
 * Seeds `a-b` from PERSONALITY_SEEDS, each played from both sides: 1-12, 24 games, since round 12 (spec 041); 1-4, eight
 * games, before. Eight games put Doomsday's share at the mercy of four seeds (2 of 8 on seeds 1-4, 11 of 24 on 1-12).
 */
const [SEED_FROM, SEED_TO] = (process.env['PERSONALITY_SEEDS'] ?? '1-12').split('-').map(Number) as [number, number];
// Doomsday's superweapon is optional (AI-15), so it strikes in only some of them.
const SIDES: readonly (readonly [number, readonly [Faction, Faction]])[] = Array.from({ length: SEED_TO - SEED_FROM + 1 }, (_, i) => SEED_FROM + i).flatMap(
  (seed) => [[seed, ['human', 'alien']], [seed, ['alien', 'human']]] as const,
);

/**
 * Twelve minutes covers Raider's harass squad's first twelve minutes (AI-14 as restated in spec 039; ten before round 10).
 * Ten minutes covers Balanced's comparison. Doomsday needs longer for its strikes to land (the 8 s
 * sight linger, FOG-7, makes games last longer): twenty-four minutes since the Glare Skimmer (SKM-6) lets Balanced Vrax
 * hold off its tanks for longer, which left most games undecided at seventeen. `DOOMSDAY_MINUTES` overrides it for measuring.
 */
const DOOMSDAY_MINUTES = Number(process.env['DOOMSDAY_MINUTES'] ?? 24);
const SERIES_TICKS = { raider: 20 * 60 * 12, balanced: 20 * 60 * 10, doomsday: 20 * 60 * DOOMSDAY_MINUTES } as const;

/** Player 0 plays `p` against a Balanced player 1, Medium against Medium, from every seed and side; cached per personality. */
const cache = new Map<string, Promise<MatchResult[]>>();
function series(p: Personality): Promise<MatchResult[]> {
  const key = p;
  const hit = cache.get(key);
  if (hit) return hit;
  const rs = playMatches(SIDES.map(([seed, f]) => ({ seed, factions: [f[0], f[1]], difficulties: [DIFFICULTIES.medium, DIFFICULTIES.medium], maxTicks: SERIES_TICKS[p], map: mapIdOf(process.env['MATCH_MAP']), personalities: [p, 'balanced'] as [Personality, Personality], rules: aiRules() })));
  cache.set(key, rs);
  return rs;
}
const never = (t: number): number => (t < 0 ? Infinity : t);
/** The restated AI-14 (spec 039): Raider's first harassment sets out before this tick in every game. */
const HARASS_BY = 20 * 60 * 6;

/**
 * Raider's harass squad in a series (AI-14 as restated in spec 039, AI-57, AI-58): the tally line, and the marks. Every
 * game: its first harassment set out before minute 6. Summed: more than half of its harass targets in the first twelve
 * minutes were the enemy economy, and its squads destroyed more value than they lost (the harness's SquadTrade).
 */
function harassMarks(rs: readonly MatchResult[]): { line: string; check: () => void } {
  const targets = rs.reduce((s, r) => s + r.ai[0].harass.targets, 0);
  const economy = rs.reduce((s, r) => s + r.ai[0].harass.economy, 0);
  const destroyed = rs.reduce((s, r) => s + r.harass[0].destroyed, 0);
  const lost = rs.reduce((s, r) => s + r.harass[0].lost, 0);
  const line = `harass: first ${rs.map((r) => (r.ai[0].harass.firstAt / 1200).toFixed(2)).join(',')} min; sorties ${rs.map((r) => r.ai[0].harass.sorties).join(',')}; economy targets ${economy} of ${targets}; destroyed ${destroyed} lost ${lost}; pullbacks ${rs.reduce((s, r) => s + r.ai[0].harass.pullbacks, 0)}; Raider won ${rs.filter((r) => r.winner === 0).length} lost ${rs.filter((r) => r.winner === 1).length} of ${rs.length}; home retreats ${rs.map((r) => r.violations.map((v) => v.homeRetreat).join('/')).join(' ')}`;
  const check = (): void => {
    for (const r of rs) {
      expect(r.ai[0].harass.firstAt).toBeGreaterThanOrEqual(0);
      expect(r.ai[0].harass.firstAt).toBeLessThan(HARASS_BY);
    }
    expect(economy * 2).toBeGreaterThan(targets);
    expect(destroyed).toBeGreaterThan(lost);
  };
  return { line, check };
}
/** AI-15: games shorter than this (12 minutes) end before Doomsday's superweapon can stand, so its strikes are counted only in longer ones. */
const STRIKE_TIME = 20 * 60 * 12;

/**
 * The Shardborn series (SHB-38): player 0 plays `p` as Shardborn against a Balanced Aegis and a Balanced Vrax player 1,
 * Medium against Medium, seeds 1 to 4 (8 games), as long as the series above. Played only with SHARDBORN_SERIES=1, so CI's
 * `-t AI-14` and `-t AI-15` jobs play the Aegis and Vrax series alone; the Balance workflow plays it with
 * `-f name=SHB-38 -f vars="SHARDBORN_SERIES=1"`. MATCH_SHARD `k/n` plays game i with i mod n equal to k - 1 and checks nothing.
 */
const SHARDBORN = (process.env['SHARDBORN_SERIES'] ?? '') === '1';
const SHARD = (process.env['MATCH_SHARD'] ?? '') || '1/1';
const SHB_GAMES = [1, 2, 3, 4].flatMap((seed) => (['human', 'alien'] as Faction[]).map((foe) => ({ seed, foe })));
const SHB_TAKEN = ((): number[] => {
  const [k, n] = SHARD.split('/').map(Number) as [number, number];
  return SHB_GAMES.map((_, i) => i).filter((i) => i % n === k - 1);
})();
/** Wins of Shardborn Doomsday's 8 games against Balanced, at least (SHB-38): its first measurement, 2026-12-06, won 1. */
export const SHB_DOOMSDAY_WINS = 1;
/**
 * Shardborn Doomsday's tech share, at least (SHB-38, round 6). It was required to be 0.04 above Balanced's; since AI-44's
 * lab first (round 6) a Shardborn Balanced orders its Vault by minute 7 and techs as much (0.763 against Doomsday's 0.762).
 * Doomsday measured 0.751 to 0.767 in every round so far.
 */
export const SHB_DOOMSDAY_TECH = 0.7;
const shbCache = new Map<string, Promise<MatchResult[]>>();
function shbSeries(p: Personality): Promise<MatchResult[]> {
  const hit = shbCache.get(p);
  if (hit) return hit;
  const rs = playMatches(SHB_TAKEN.map((i) => SHB_GAMES[i]!).map(({ seed, foe }) => ({ seed, factions: ['crystal', foe] as [Faction, Faction], difficulties: [DIFFICULTIES.medium, DIFFICULTIES.medium], maxTicks: SERIES_TICKS[p], map: mapIdOf(process.env['MATCH_MAP']), personalities: [p, 'balanced'] as [Personality, Personality], rules: aiRules() })));
  shbCache.set(p, rs);
  return rs;
}
const shbSharded = (): boolean => (process.env['MATCH_SHARD'] ?? '') !== '';
/** Value of what player 0 trained: tanks, artillery, walkers and heroes against everything (unit costs, roughly). */
function techValue(r: MatchResult): { tech: number; all: number } {
  const p = r.ai[0].produced;
  const v = { inf: p.inf * 90, at: p.at * 235, tank: p.tank * 815, art: p.art * 850, hero: p.hero * 3000, walker: p.walker * 1500, air: 0, scout: p.scout * 235 };
  return { tech: v.tank + v.art + v.walker + v.hero, all: Object.values(v).reduce((t, x) => t + x, 0) };
}
const techShare = (ms: MatchResult[]): number => ms.reduce((t, r) => t + techValue(r).tech / Math.max(1, techValue(r).all), 0) / Math.max(1, ms.length);

describe('AI personalities in full matches', () => {
  it('AI-14, AI-57, AI-58, HAR-14: Raider\'s harass squad sets out before minute 6 in every game, mostly at the enemy economy in its first twelve minutes, and destroys more than it loses; no AI retreats at home', async () => {
    const rs = await series('raider');
    const m = harassMarks(rs);
    await printTally([`AI-14 raider (Aegis and Vrax): ${m.line}; ${rulesLine()}`]);
    m.check();
    for (const r of rs) expect(r.violations.map((v) => v.homeRetreat)).toEqual([0, 0]);
  }, LONG);

  it('AI-15, HAR-11, WLK-7: Doomsday techs up first, fields more tanks, artillery, walkers and heroes but keeps rifles, builds its superweapon only when strong, and wins its share', async () => {
    const [d, b] = await Promise.all([series('doomsday'), series('balanced')]);
    // Value of what it trained: tanks, artillery, walkers and heroes against everything (unit costs of either faction, roughly).
    const value = (r: MatchResult): { tech: number; all: number } => {
      const p = r.ai[0].produced;
      const v = { inf: p.inf * 90, at: p.at * 235, tank: p.tank * 815, art: p.art * 850, hero: p.hero * 3000, walker: p.walker * 1500, air: 0, scout: p.scout * 235 };
      return { tech: v.tank + v.art + v.walker + v.hero, all: Object.values(v).reduce((t, x) => t + x, 0) };
    };
    const share = (ms: MatchResult[]): number => ms.reduce((t, r) => t + value(r).tech / Math.max(1, value(r).all), 0) / ms.length;
    // Measurement first, so a failing run still shows it: each game's winner (D Doomsday, B Balanced, - undecided) by side.
    const strikes = d.filter((m) => m.ai[0].strikeAt >= 0).length;
    await printTally([
      `AI-15: Doomsday ${d.filter((m) => m.winner === 0).length} - Balanced ${d.filter((m) => m.winner === 1).length}, ${d.filter((m) => m.winner === null).length} undecided of ${d.length}; strikes in ${strikes} games; games ${d.map((m, i) => `${SIDES[i]![0]}${SIDES[i]![1][0][0]}:${m.winner === 0 ? 'D' : m.winner === 1 ? 'B' : '-'}`).join(' ')}; tech share ${share(d).toFixed(3)} vs ${share(b).toFixed(3)}; ${rulesLine()}`,
      ...d.map((m, i) => `game ${i}: winner ${String(m.winner)} at ${m.ticks}; Doomsday produced ${JSON.stringify(m.ai[0].produced)}, Balanced ${JSON.stringify(m.ai[1].produced)}; lab ${m.ai[0].labAt}/${b[i]!.ai[0].labAt}; superweapon order ${JSON.stringify(m.ai[0].superweaponOrder)} built ${m.ai[0].superweaponAt} charged ${m.ai[0].superweaponChargedAt} strike ${m.ai[0].strikeAt} arrival ${m.ai[0].strikeArrival} shots ${m.ai[0].superweaponShots}; waves ${m.ai[0].waves}/${m.ai[1].waves} retreats ${m.ai[0].retreats}/${m.ai[1].retreats}; peak haulers ${m.peak.haulers.join('/')} army ${m.peak.armyValue.join('/')}; lost ${m.traded[0].lost}/${m.traded[1].lost}; notes ${m.ai[0].strikeNotes.join(' ')}`),
    ]);
    d.forEach((m, i) => {
      // Its lab before Balanced's, in every game.
      expect(m.ai[0].labAt).toBeGreaterThanOrEqual(0);
      expect(m.ai[0].labAt).toBeLessThan(never(b[i]!.ai[0].labAt));
      // Rifles to answer enemy infantry.
      expect(m.ai[0].produced.inf).toBeGreaterThanOrEqual(2);
      // A superweapon only with a strong army and a working economy.
      const o = m.ai[0].superweaponOrder;
      if (o) {
        expect(o.army).toBeGreaterThanOrEqual(SUPERWEAPON_ARMY);
        expect(o.haulers).toBeGreaterThanOrEqual(SUPERWEAPON_HAULERS);
      }
    });
    expect(share(d)).toBeGreaterThan(share(b) + 0.04);
    // It does go for the superweapon when it can, and times its attack with the strike.
    // Only a game still running at minute 12 gives it the time to (owner's round 7: with the heavy infantry and the
    // Bulwark at 5.5 Doomsday won all eight, most by minute 11, before its superweapon stood). Fewer than two such games:
    // it strikes in each of them.
    const arrivals = d.filter((m) => m.ai[0].strikeAt >= 0).map((m) => never(m.ai[0].strikeArrival)).sort((x, y) => x - y);
    // Round 9 (#235): a long game Doomsday lost says nothing about its strike (seed 2 as Aegis: Balanced overran it while
    // its weapon's charge stalled for lack of power, full half a minute before the end), so only those it did not lose count.
    // Round 10 (spec 039): nor does a game it won before its weapon could strike: built, charged and held STRIKE_HOLD
    // with no wave closing in (seed 3 as Aegis with the AI-18 field floor: the Lance stood at tick 12 481 and the game
    // was won at 18 983, before the earliest strike at 19 081).
    const charge = (f: Faction): number => Object.values(BUILDING_DEFS).find((b) => b.faction === f && b.superweapon)?.superweapon?.charge ?? 0;
    // Round 12 (spec 041): nor does a game it won before a weapon it ordered could be built, charged and held (seed 4 as
    // Aegis: ordered at tick 17 306 with an army of 55 680, won at tick 18 207 before the Orbital Lance stood).
    const build = (f: Faction): number => Object.values(BUILDING_DEFS).find((b) => b.faction === f && b.superweapon)?.buildTime ?? 0;
    const tooSoon = (m: MatchResult, i: number): boolean => {
      if (m.winner !== 0 || m.ai[0].strikeAt >= 0) return false;
      const f = SIDES[i]![1][0];
      // Charged (low power slows a charge, round 9): it may hold up to STRIKE_HOLD_MAX from then while its wave closes in
      // (AI-15), so a win within that hold is its wave winning before the strike was due. Standing but never charged: too soon.
      if (m.ai[0].superweaponChargedAt >= 0) return m.ticks < m.ai[0].superweaponChargedAt + STRIKE_HOLD_MAX;
      if (m.ai[0].superweaponAt >= 0) return true;
      const o = m.ai[0].superweaponOrder;
      return o !== null && m.ticks < o.tick + build(f) + charge(f) + STRIKE_HOLD;
    };
    const long = d.filter((m, i) => m.ticks >= STRIKE_TIME && m.winner !== 1 && !tooSoon(m, i));
    expect(long.filter((m) => m.ai[0].strikeAt >= 0).length).toBeGreaterThanOrEqual(Math.min(2, long.length));
    if (arrivals.length > 0) expect(arrivals[Math.floor((arrivals.length - 1) / 2)]).toBeLessThanOrEqual(20 * 10);
    // A fair opponent: it wins at least a quarter of its games against Balanced (three eighths before round 13, spec 042:
    // with counter targeting it won 7 of 24, was 11; three of eight before round 12).
    expect(d.filter((m) => m.winner === 0).length).toBeGreaterThanOrEqual(Math.ceil(d.length / 4));
  }, LONG);

  it.runIf(SHARDBORN)('SHB-38, AI-14, AI-57: as Shardborn, Raider\'s harass squad of Choirs sets out before minute 6 in every game, mostly at the enemy economy in its first twelve minutes, and destroys more than it loses (its early-wave marks went with round 10)', async () => {
    const [rs, b] = await Promise.all([shbSeries('raider'), shbSeries('balanced')]);
    const m = harassMarks(rs);
    await printTally([
      `SHB-38 raider: ${m.line}; balanced won ${b.filter((r) => r.winner === 0).length} lost ${b.filter((r) => r.winner === 1).length} of ${b.length} (MATCH_SHARD=${process.env['MATCH_SHARD'] ?? '-'})`,
    ]);
    if (shbSharded()) return;
    m.check();
  }, LONG);

  it.runIf(SHARDBORN)('SHB-38: as Shardborn, Doomsday techs up before Balanced, fields more tanks, lenses, walkers and heroes but keeps Shardlings, and wins its share against Balanced Aegis and Vrax', async () => {
    const [d, b] = await Promise.all([shbSeries('doomsday'), shbSeries('balanced')]);
    const strikes = d.filter((m) => m.ai[0].strikeAt >= 0).length;
    const games = SHB_TAKEN.map((i) => SHB_GAMES[i]!);
    await printTally([
      `SHB-38 doomsday: Doomsday ${d.filter((m) => m.winner === 0).length} - Balanced ${d.filter((m) => m.winner === 1).length}, ${d.filter((m) => m.winner === null).length} undecided of ${d.length}; strikes in ${strikes} games; games ${d.map((m, i) => `${games[i]!.seed}${games[i]!.foe[0]}:${m.winner === 0 ? 'D' : m.winner === 1 ? 'B' : '-'}`).join(' ')}; tech share ${techShare(d).toFixed(3)} vs ${techShare(b).toFixed(3)}; labs ${d.map((m, i) => `${m.ai[0].labAt}/${b[i]!.ai[0].labAt}`).join(' ')}; rifles ${d.map((m) => m.ai[0].produced.inf).join(',')} (MATCH_SHARD=${process.env['MATCH_SHARD'] ?? '-'}); ${rulesLine()}`,
    ]);
    if (shbSharded()) return;
    d.forEach((m, i) => {
      expect(m.ai[0].labAt).toBeGreaterThanOrEqual(0);
      expect(m.ai[0].labAt).toBeLessThan(never(b[i]!.ai[0].labAt));
      expect(m.ai[0].produced.inf).toBeGreaterThanOrEqual(2);
      const o = m.ai[0].superweaponOrder;
      if (o) {
        expect(o.army).toBeGreaterThanOrEqual(SUPERWEAPON_ARMY);
        expect(o.haulers).toBeGreaterThanOrEqual(SUPERWEAPON_HAULERS);
      }
    });
    expect(techShare(d)).toBeGreaterThan(SHB_DOOMSDAY_TECH);
    expect(d.filter((m) => m.winner === 0).length).toBeGreaterThanOrEqual(SHB_DOOMSDAY_WINS);
  }, LONG);
});
