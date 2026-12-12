import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../src/ai/ai';
import type { MatchOptions, MatchResult } from '../../src/ai/harness';
import { unitDef, type Faction } from '../../src/data/defs';
import { aiRules } from './aiRules';
import { playMatches } from './pool';

/**
 * Full AI-vs-AI matches (#107): statistical checks that need whole games, run by `npm run test:matches` and by CI only
 * when the simulation, AI or data change (and on every push to main), not with the fast unit tests.
 *
 * For balance work (HAR-6) a bigger series: FACTION_SEEDS, a seed range such as `1-8` (default `1-2`, the CI series), and
 * MATCH_SHARD `k/n` to play only game i with i mod n equal to k - 1. A shard prints its tally and checks nothing.
 *
 * One series serves both tests: every ordered pairing of two different factions (SHB-34), Aegis against Vrax among them
 * (ROS-4), on every map and seed. The CI job `faction balance` plays it whole.
 */

const env = (k: string): string => (typeof process !== 'undefined' ? (process.env[k] ?? '') : '');
const seeds = (): number[] => {
  const [a, b] = (env('FACTION_SEEDS') || '1-2').split('-').map(Number) as [number, number];
  return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i);
};
const NAME: Record<Faction, string> = { human: 'Aegis', alien: 'Vrax', crystal: 'Shardborn' };
const FACTIONS: readonly Faction[] = ['human', 'alien', 'crystal'];
/** Every ordered pairing of two different factions, Aegis against Vrax first (ROS-4's two). */
const PAIRS: readonly [Faction, Faction][] = [['human', 'alien'], ['alien', 'human'], ['human', 'crystal'], ['crystal', 'human'], ['alien', 'crystal'], ['crystal', 'alien']];
type Game = MatchOptions & { factions: [Faction, Faction] };

let played: Promise<{ games: Game[]; results: MatchResult[] }> | null = null;
/** The series, played once for both tests. */
function series(): Promise<{ games: Game[]; results: MatchResult[] }> {
  if (played) return played;
  played = (async () => {
    const { DIFFICULTIES } = await import('./levels');
    const { MAPS } = await import('../../src/data/maps');
    const [k, n] = (env('MATCH_SHARD') || '1/1').split('/').map(Number) as [number, number];
    const games: Game[] = MAPS.flatMap(({ id: map }) => seeds().flatMap((seed) => PAIRS.map((factions) => ({ seed, map, factions: [...factions] as [Faction, Faction], difficulties: [DIFFICULTIES.hard, DIFFICULTIES.hard] as [Difficulty, Difficulty], maxTicks: 20000, rules: aiRules() })))).filter((_, i) => i % n === k - 1);
    return { games, results: await playMatches(games) };
  })();
  return played;
}

/** Wins of each faction in the games between `a` and `b` (either order), and how many of them were undecided. */
function pairing(games: readonly Game[], results: readonly MatchResult[], a: Faction, b: Faction): { wins: Record<Faction, number>; games: number; undecided: number } {
  const out = { wins: { human: 0, alien: 0, crystal: 0 } as Record<Faction, number>, games: 0, undecided: 0 };
  results.forEach((r, i) => {
    const f = games[i]!.factions;
    if (!f.includes(a) || !f.includes(b)) return;
    out.games++;
    if (r.winner === null) out.undecided++;
    else out.wins[f[r.winner as 0 | 1]]++;
  });
  return out;
}

/** Per game (HAR-8): the winner, and each side's answers to harassers (AI-40, AI-45) and turns on sight (AI-46). */
function detail(g: Game, r: MatchResult): string {
  const side = (p: 0 | 1): string => { const a = r.ai[p]; return `${NAME[g.factions[p]]} hold ${a.harassResponses.hold} fallBack ${a.harassResponses.fallBack} chase ${a.harassResponses.chase} push ${a.harassResponses.push} sight ${a.sightTurns} cover ${a.cover.chase}/${a.cover.run}/${a.cover.hold} lab ${a.labAt < 0 ? '-' : (a.labAt / 1200).toFixed(1)} armouredPasses ${a.walkerPasses.armoured}/${a.walkerPasses.lab} walkerWanted ${a.walkerPasses.wanted} short ${a.walkerPasses.short} menders ${a.walkerPasses.menders} peakBuildings ${r.peak.buildings[p]} factory2 ${(r.economy[p].factory2At / 1200).toFixed(1)} factory3 ${(r.economy[p].factory3At / 1200).toFixed(1)} eco ${r.economy[p].at.map((e) => `m${e.minute}:g${e.gathered}/a${Math.round(e.army)}/f${e.factories}/b${e.barracks}/h${e.haulers}/r${e.refineries}`).join(',')} instead ${Object.entries(a.walkerPasses.instead).map(([k, v]) => `${k}:${v}`).join(',') || '-'} produced ${Object.entries(a.produced).filter(([, v]) => v > 0).map(([k, v]) => `${k}${v}`).join(' ')} lost ${r.traded[p].lostUnits}`; };
  return `  ${g.map} seed ${g.seed}: ${r.winner === null ? 'undecided' : `${NAME[g.factions[r.winner as 0 | 1]]} won`} at ${(r.ticks / 1200).toFixed(1)} min; ${side(0)}; ${side(1)}`;
}

let printed: Promise<void> | null = null;
/** Prints the series once: a line per pairing (raw counts, to sum over shards), each faction's total, and a line per game. */
function report(): Promise<void> {
  if (printed) return printed;
  printed = (async () => {
    const { printTally } = await import('./levels');
    const { games, results } = await series();
    const ah = pairing(games, results, 'human', 'alien');
    const pairs = ([['human', 'crystal'], ['alien', 'crystal']] as [Faction, Faction][]).map(([a, b]) => {
      const t = pairing(games, results, a, b);
      return `SHB-34: ${NAME[a]} ${t.wins[a]} - ${NAME[b]} ${t.wins[b]}, ${t.undecided} undecided of ${t.games}`;
    });
    const totals = FACTIONS.map((f) => {
      const t = totalOf(games, results, f);
      return `${NAME[f]} won ${t.won} of ${t.decided} decided (${t.games} games)`;
    });
    await printTally([
      `ROS-4: Aegis ${ah.wins.human} - Vrax ${ah.wins.alien}, ${ah.undecided} undecided of ${ah.games} (FACTION_SEEDS=${env('FACTION_SEEDS') || '-'} MATCH_SHARD=${env('MATCH_SHARD') || '-'})`,
      ...pairs,
      `SHB-34 totals: ${totals.join('; ')}`,
      ...results.map((r, i) => detail(games[i]!, r)),
    ]);
  })();
  return printed;
}

/** A faction's wins over all its games, and its decided games. */
function totalOf(games: readonly Game[], results: readonly MatchResult[], f: Faction): { won: number; decided: number; games: number } {
  const t = { won: 0, decided: 0, games: 0 };
  results.forEach((r, i) => {
    const fs = games[i]!.factions;
    if (!fs.includes(f)) return;
    t.games++;
    if (r.winner === null) return;
    t.decided++;
    if (fs[r.winner as 0 | 1] === f) t.won++;
  });
  return t;
}

const LONG = 1_800_000;

describe('faction balance in full matches', () => {
  it('ROS-4, HAR-11, HVY-7: equal hard AIs on every map, from both sides, and neither faction wins more than three quarters', async () => {
    const { games, results } = await series();
    await report();
    if (env('MATCH_SHARD')) return;
    const t = pairing(games, results, 'human', 'alien');
    const decided = t.games - t.undecided;
    expect(decided).toBeGreaterThanOrEqual(8);
    expect(Math.max(t.wins.human, t.wins.alien)).toBeLessThanOrEqual(decided * 0.75);
    // The Vrax anti-armour infantry no longer outranges the Aegis army.
    expect(unitDef('ali_spitter').weapon!.range).toBe(unitDef('hum_rocketeer').weapon!.range);
    expect(unitDef('ali_spitter').buildTime).toBe(unitDef('hum_rocketeer').buildTime);
  }, LONG);

  it('SHB-34, HVY-7: in every pairing of different factions no faction wins more than three quarters of the decided games, and none more than 60% of all its decided games', async () => {
    const { games, results } = await series();
    await report();
    if (env('MATCH_SHARD')) return;
    for (const [a, b] of [['human', 'alien'], ['human', 'crystal'], ['alien', 'crystal']] as [Faction, Faction][]) {
      const t = pairing(games, results, a, b);
      const decided = t.games - t.undecided;
      expect(decided, `${NAME[a]} v ${NAME[b]}`).toBeGreaterThanOrEqual(8);
      expect(Math.max(t.wins[a], t.wins[b]), `${NAME[a]} v ${NAME[b]}`).toBeLessThanOrEqual(decided * 0.75);
    }
    for (const f of FACTIONS) {
      const t = totalOf(games, results, f);
      expect(t.won, NAME[f]).toBeLessThanOrEqual(t.decided * 0.6);
    }
  }, LONG);
});
