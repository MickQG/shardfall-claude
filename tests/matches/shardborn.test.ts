import { describe, expect, it } from 'vitest';
import type { Difficulty, Personality } from '../../src/ai/ai';
import { roleOf } from '../../src/ai/ai';
import type { MatchOptions, MatchResult } from '../../src/ai/harness';
import { UNIT_DEFS, type Faction, type UnitDef } from '../../src/data/defs';
import { aiRules } from './aiRules';
import { playMatches } from './pool';

/**
 * The AI plays the Shardborn (SHB-21, and milestone 2's SHB-23 to SHB-31): full Hard AI matches with a Shardborn side
 * against each other faction, on every map, from both sides. Run by `npm run test:matches` (on the Balance workflow).
 * FACTION_SEEDS and MATCH_SHARD work as in faction-balance.test.ts; a shard prints its tally and checks nothing, so a
 * sharded run's lines are summed by hand. Each per-game line reports what SHB-23 to SHB-28 measure; the summary line
 * carries the raw counts to sum.
 */

const env = (k: string): string => (typeof process !== 'undefined' ? (process.env[k] ?? '') : '');
const seeds = (): number[] => {
  const [a, b] = (env('FACTION_SEEDS') || '1-2').split('-').map(Number) as [number, number];
  return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i);
};
const shard = (): [number, number] => (env('MATCH_SHARD') || '1/1').split('/').map(Number) as [number, number];

/**
 * The AI's production tally counts units by role (`roleOf`, heroes apart), so tiers are told by role: tier 3 roles are
 * those of the units that need the Resonance Vault; tier 2 those of the rest of the Geode Forge's (not the hauler).
 */
const role = (d: UnitDef): string => (d.hero ? 'hero' : roleOf(d));
const shb = Object.values(UNIT_DEFS).filter((d) => d.faction === 'crystal' && d.capacity === undefined);
const TIER3 = new Set(shb.filter((d) => d.requires.includes('shb_vault')).map(role));
const TIER2 = new Set(shb.filter((d) => d.builtAt === 'shb_forge' && !d.requires.includes('shb_vault')).map(role).filter((r) => !TIER3.has(r)));
const NAME: Record<Faction, string> = { human: 'Aegis', alien: 'Vrax', crystal: 'Shardborn' };
/** The Shardborn kinds the milestone 2 measures look for, by their data (SHB-25, SHB-26, SHB-28). */
const kindsWhere = (f: (d: UnitDef) => boolean): string[] => Object.entries(UNIT_DEFS).filter(([, d]) => d.faction === 'crystal' && f(d)).map(([k]) => k);
const HERO = kindsWhere((d) => !!d.hero);
const LENS = kindsWhere((d) => !!d.weapon?.channel);
const CHOIR = ['shb_choir'];
const count = (r: MatchResult, p: number, kinds: readonly string[]): number => kinds.reduce((s, k) => s + (r.play[p]!.trained[k] ?? 0), 0);
const MINUTE = 20 * 60;
const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  if (s.length === 0) return 0;
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

type Game = MatchOptions & { factions: [Faction, Faction] };
const PAIRS: [Faction, Faction][] = [['crystal', 'human'], ['human', 'crystal'], ['crystal', 'alien'], ['alien', 'crystal']];

/** The SHB-21 series, played once for every test of this file. */
let played: Promise<{ games: Game[]; results: MatchResult[] }> | null = null;
function series(): Promise<{ games: Game[]; results: MatchResult[] }> {
  if (played) return played;
  played = (async () => {
    const { DIFFICULTIES } = await import('./levels');
    const { MAPS } = await import('../../src/data/maps');
    const [k, n] = shard();
    const games: Game[] = MAPS.flatMap(({ id: map }) => seeds().flatMap((seed) => PAIRS.map((factions) => ({ seed, map, factions: [...factions] as [Faction, Faction], difficulties: [DIFFICULTIES.hard, DIFFICULTIES.hard] as [Difficulty, Difficulty], maxTicks: 20000, rules: aiRules() })))).filter((_, i) => i % n === k - 1);
    return { games, results: await playMatches(games) };
  })();
  return played;
}

/** What the series measured (SHB-21, SHB-23 to SHB-28, SHB-31), from the Shardborn side `p` of each game. */
interface Measures {
  tally: Record<string, number>;
  tier2: number;
  tier3: number;
  earning: number;
  /** Games still running at minute 10 and 12, and of those the ones meeting each mark. */
  at10: number;
  at12: number;
  roots3: number;
  hero: number;
  choir: number;
  /** Choirs trained in every game, summed, and the games (AI-59; SHB-28 until round 10). */
  choirsTrained: number;
  games: number;
  /** Hauler counts at minute 5, the Shardborn's and their opponent's, of the games that reached it. */
  h5: [number, number][];
  /** Channelled laser firings and those in a Focus group, over games where the Shardborn had at least two lenses. */
  lensShots: number;
  focusShots: number;
  /** Samples of fighting Shardborn units and their linked allies, summed. */
  fightSamples: number;
  fightLinks: number;
  detail: string[];
}

function measure(games: readonly Game[], results: readonly MatchResult[]): Measures {
  const m: Measures = { tally: {}, tier2: 0, tier3: 0, earning: 0, at10: 0, at12: 0, roots3: 0, hero: 0, choir: 0, choirsTrained: 0, games: 0, h5: [], lensShots: 0, focusShots: 0, fightSamples: 0, fightLinks: 0, detail: [] };
  results.forEach((r, i) => {
    const g = games[i]!;
    const p: 0 | 1 = g.factions[0] === 'crystal' ? 0 : 1;
    const q: 0 | 1 = p === 0 ? 1 : 0;
    const foe = g.factions[q];
    const key = `vs ${NAME[foe]}`;
    m.tally[`${key} won`] = (m.tally[`${key} won`] ?? 0) + (r.winner === p ? 1 : 0);
    m.tally[`${key} lost`] = (m.tally[`${key} lost`] ?? 0) + (r.winner === q ? 1 : 0);
    m.tally[`${key} undecided`] = (m.tally[`${key} undecided`] ?? 0) + (r.winner === null ? 1 : 0);
    const produced = Object.entries(r.ai[p].produced).filter(([, v]) => v > 0);
    if (produced.some(([kind]) => TIER2.has(kind))) m.tier2++;
    if (produced.some(([kind]) => TIER3.has(kind))) m.tier3++;
    const eco = r.economy[p].at;
    if ((eco.find((e) => e.minute === 3)?.gathered ?? 0) > 0) m.earning++;
    const at = (who: 0 | 1, minute: number): MatchResult['economy'][0]['at'][number] | undefined => r.economy[who].at.find((e) => e.minute === minute);
    const roots12 = at(p, 12)?.refineries;
    const heroes = count(r, p, HERO);
    const choirs = count(r, p, CHOIR);
    m.choirsTrained += choirs;
    m.games++;
    const lenses = count(r, p, LENS);
    if (r.ticks >= 12 * MINUTE) {
      m.at12++;
      if ((roots12 ?? 0) >= 3) m.roots3++;
      if (heroes > 0) m.hero++;
    }
    if (r.ticks >= 10 * MINUTE) {
      m.at10++;
      if (choirs > 0) m.choir++;
    }
    const h5 = [at(p, 5)?.haulers, at(q, 5)?.haulers];
    if (h5[0] !== undefined && h5[1] !== undefined) m.h5.push([h5[0], h5[1]]);
    const play = r.play[p];
    if (lenses >= 2) {
      m.lensShots += play.channelShots;
      m.focusShots += play.focusShots;
    }
    m.fightSamples += play.fightSamples;
    m.fightLinks += play.fightLinks;
    const gathered = (who: 0 | 1): string => r.economy[who].at.map((e) => `m${e.minute}:g${e.gathered}/h${e.haulers}/r${e.refineries}`).join(',');
    const who = r.winner === null ? 'undecided' : `${NAME[g.factions[r.winner === 0 ? 0 : 1]]} won`;
    const shares = `roots12 ${roots12 ?? '-'}/${at(q, 12)?.refineries ?? '-'} h5 ${h5[0] ?? '-'}/${h5[1] ?? '-'} hero ${heroes} choirs ${choirs} lenses ${lenses} focus ${play.focusShots}/${play.channelShots} links ${play.fightSamples > 0 ? (play.fightLinks / play.fightSamples).toFixed(2) : '-'}`;
    m.detail.push(`  ${g.map} seed ${g.seed} ${NAME[g.factions[0]]} v ${NAME[g.factions[1]]}: ${who} at ${(r.ticks / MINUTE).toFixed(1)} min; ${shares}; Shardborn produced ${produced.map(([kind, v]) => `${kind}${v}`).join(' ')} eco ${gathered(p)}; ${NAME[foe]} eco ${gathered(q)}`);
  });
  return m;
}

let printed: Promise<Measures> | null = null;
/** The series measured and printed once: the SHB-21 tally line, the SHB-23..28 summary line (raw counts, to sum over shards) and a line per game. */
function measured(): Promise<Measures> {
  if (printed) return printed;
  printed = (async () => {
    const { printTally } = await import('./levels');
    const { games, results } = await series();
    const m = measure(games, results);
    const h5 = m.h5.map(([a, b]) => `${a}-${b}`).join(',');
    await printTally([
      `SHB-21: Shardborn ${Object.entries(m.tally).map(([t, v]) => `${t} ${v}`).join(', ')}; tier 2 in ${m.tier2}, tier 3 in ${m.tier3}, earning by minute 3 in ${m.earning} of ${results.length} (FACTION_SEEDS=${env('FACTION_SEEDS') || '-'} MATCH_SHARD=${env('MATCH_SHARD') || '-'})`,
      `SHB-23..28: roots>=3 at m12 in ${m.roots3} of ${m.at12}; hero in ${m.hero} of ${m.at12}; choir in ${m.choir} of ${m.at10} at m10, ${m.choirsTrained} choirs trained in ${m.games} games; focus ${m.focusShots} of ${m.lensShots} lens shots; links ${m.fightLinks} over ${m.fightSamples} fight samples; h5 ${h5 || '-'}`,
      ...m.detail,
    ]);
    return m;
  })();
  return printed;
}
const sharded = (): boolean => env('MATCH_SHARD') !== '';
const LONG = 1_800_000;

describe('the AI plays the Shardborn', () => {
  it('SHB-21: Hard AI matches with a Shardborn side, against each faction on every map from both sides, finish without errors; the Shardborn earn and train tier 2 and tier 3 units', async () => {
    const { games, results } = await series();
    const m = await measured();
    if (sharded()) return;
    expect(results.length).toBe(games.length);
    expect(m.earning).toBe(results.length);
    expect(m.tier2).toBe(results.length);
    expect(m.tier3).toBeGreaterThanOrEqual(Math.ceil(results.length / 2));
  }, LONG);

  it('SHB-23: at minute 12 the Shardborn AI has at least three Root Spires standing in at least half of the games still running', async () => {
    const m = await measured();
    if (sharded()) return;
    expect(m.roots3 * 2).toBeGreaterThanOrEqual(m.at12);
  }, LONG);

  it("SHB-24: the Shardborn AI's median hauler count at minute 5 is at least its opponents' less one", async () => {
    const m = await measured();
    if (sharded()) return;
    expect(median(m.h5.map(([a]) => a))).toBeGreaterThanOrEqual(median(m.h5.map(([, b]) => b)) - 1);
  }, LONG);

  it('SHB-25: the Shardborn AI trains its Heartstone in at least half of the games still running at minute 12', async () => {
    const m = await measured();
    if (sharded()) return;
    expect(m.hero * 2).toBeGreaterThanOrEqual(m.at12);
  }, LONG);

  it('SHB-26: at least 40% of Lens Array firings are part of a Focus group, over the games with at least two lenses', async () => {
    const m = await measured();
    if (sharded()) return;
    expect(m.lensShots).toBeGreaterThan(0);
    expect(m.focusShots / m.lensShots).toBeGreaterThanOrEqual(0.4);
  }, LONG);

  it('SHB-27: fighting Shardborn units have on average at least two linked allies', async () => {
    const m = await measured();
    if (sharded()) return;
    expect(m.fightLinks / Math.max(1, m.fightSamples)).toBeGreaterThanOrEqual(2);
  }, LONG);

  // SHB-28's support rule is retired (SHB-48, round 10): the Choir is the Shardborn's fast attacker, a third of its tanks (AI-59).
  it('AI-59, SHB-48: the Shardborn AI trains Choirs as its fast attacker in at least half of the games still running at minute 10', async () => {
    const m = await measured();
    if (sharded()) return;
    expect(m.choir * 2).toBeGreaterThanOrEqual(m.at10);
  }, LONG);

  it('SHB-31: the Shardborn win at least 35% of the decided games over both opponents and a quarter against each', async () => {
    const m = await measured();
    if (sharded()) return;
    let won = 0;
    let decided = 0;
    for (const foe of ['Aegis', 'Vrax']) {
      const w = m.tally[`vs ${foe} won`] ?? 0;
      const l = m.tally[`vs ${foe} lost`] ?? 0;
      expect(w / Math.max(1, w + l)).toBeGreaterThanOrEqual(0.25);
      won += w;
      decided += w + l;
    }
    expect(won / Math.max(1, decided)).toBeGreaterThanOrEqual(0.35);
  }, LONG);

  it('SHB-35, HVY-7: the Shardborn win at least 35% of the decided games against each opponent', async () => {
    const m = await measured();
    if (sharded()) return;
    for (const foe of ['Aegis', 'Vrax']) {
      const w = m.tally[`vs ${foe} won`] ?? 0;
      const l = m.tally[`vs ${foe} lost`] ?? 0;
      expect(w / Math.max(1, w + l), foe).toBeGreaterThanOrEqual(0.35);
    }
  }, LONG);

  it('SHB-30: Hard beats Medium and Medium beats Easy more often than not with a Shardborn side; each personality plays the Shardborn in character', async () => {
    const { DIFFICULTIES, printTally } = await import('./levels');
    const [k, n] = shard();
    const D = DIFFICULTIES;
    // Difficulty: the Shardborn at one level against each faction at the level below, and the other way round, on Crossroads from both sides.
    const ladder: { up: 0 | 1; game: MatchOptions }[] = [];
    for (const [hi, lo] of [[D.hard, D.medium], [D.medium, D.easy]] as [Difficulty, Difficulty][])
      for (const foe of ['human', 'alien', 'crystal'] as Faction[])
        for (const seed of seeds())
          for (const crystalHigh of [true, false])
            for (const side of [0, 1] as const) {
              const f: [Faction, Faction] = side === 0 ? ['crystal', foe] : [foe, 'crystal'];
              const crystalSeat = side;
              const highSeat = (crystalHigh ? crystalSeat : 1 - crystalSeat) as 0 | 1;
              const diffs: [Difficulty, Difficulty] = highSeat === 0 ? [hi, lo] : [lo, hi];
              if (foe === 'crystal' && !crystalHigh) continue;
              ladder.push({ up: highSeat, game: { seed, factions: f, difficulties: diffs, maxTicks: 20000, rules: aiRules() } });
            }
    // Personalities: each against a Balanced Aegis and Vrax, Medium against Medium (as AI-14 to AI-16 measure).
    const pers: { p: Personality; game: MatchOptions }[] = [];
    for (const p of ['raider', 'balanced', 'doomsday'] as Personality[])
      for (const foe of ['human', 'alien'] as Faction[])
        for (const seed of seeds()) pers.push({ p, game: { seed, factions: ['crystal', foe], difficulties: [D.medium, D.medium], maxTicks: p === 'doomsday' ? 20 * 60 * 20 : 20 * 60 * 10, personalities: [p, 'balanced'], rules: aiRules() } });
    const lad = ladder.filter((_, i) => i % n === k - 1);
    const per = pers.filter((_, i) => i % n === k - 1);
    const rs = await playMatches([...lad.map((l) => l.game), ...per.map((l) => l.game)]);
    const lr = rs.slice(0, lad.length);
    const pr = rs.slice(lad.length);
    const up = lr.filter((r, i) => r.winner === lad[i]!.up).length;
    const down = lr.filter((r, i) => r.winner !== null && r.winner !== lad[i]!.up).length;
    const tech = (r: MatchResult): number => {
      const v = r.ai[0].produced;
      return (v.tank * 820 + v.art * 880 + v.walker * 1500 + v.hero * 3000) / Math.max(1, v.inf * 110 + v.at * 240 + v.scout * 230 + v.tank * 820 + v.art * 880 + v.walker * 1500 + v.hero * 3000);
    };
    const byP = (p: Personality): MatchResult[] => pr.filter((_, i) => per[i]!.p === p);
    const firstWave = (p: Personality): number[] => byP(p).map((r) => r.ai[0].firstWaveAt);
    // Raider's first harassment (AI-14 as restated in spec 039): its harass squad, not its waves, sets out early since round 10.
    const firstHarass = (p: Personality): number[] => byP(p).map((r) => r.ai[0].harass.firstAt);
    const techShare = (p: Personality): number => byP(p).reduce((s, r) => s + tech(r), 0) / Math.max(1, byP(p).length);
    await printTally([
      `SHB-30: higher level won ${up}, lost ${down}, undecided ${lr.length - up - down} of ${lr.length}; first harassment raider ${firstHarass('raider').join(',')}; first waves raider ${firstWave('raider').join(',')} balanced ${firstWave('balanced').join(',')}; tech share raider ${techShare('raider').toFixed(3)} balanced ${techShare('balanced').toFixed(3)} doomsday ${techShare('doomsday').toFixed(3)}; doomsday strikes ${byP('doomsday').filter((r) => r.ai[0].superweaponShots > 0).length} of ${byP('doomsday').length}; doomsday labs ${byP('doomsday').map((r) => r.ai[0].labAt).join(',')} balanced labs ${byP('balanced').map((r) => r.ai[0].labAt).join(',')} (MATCH_SHARD=${env('MATCH_SHARD') || '-'})`,
    ]);
    if (sharded()) return;
    expect(up).toBeGreaterThan(down);
    // Raider's harass squad sets out before minute 6 (AI-14 as restated in spec 039); Doomsday's tech share is above Balanced's, Raider's below it.
    for (const t of firstHarass('raider')) {
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(20 * 60 * 6);
    }
    expect(techShare('doomsday')).toBeGreaterThan(techShare('balanced'));
    expect(techShare('raider')).toBeLessThan(techShare('balanced'));
  }, LONG);
});
