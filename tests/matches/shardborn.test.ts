import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../src/ai/ai';
import { roleOf } from '../../src/ai/ai';
import { UNIT_DEFS, type Faction, type UnitDef } from '../../src/data/defs';
import { aiRules } from './aiRules';
import { playMatches } from './pool';

/**
 * The AI plays the Shardborn (SHB-21): full Hard AI matches with a Shardborn side against each other faction, on every
 * map, from both sides. Run by `npm run test:matches` (on the Balance workflow). FACTION_SEEDS and MATCH_SHARD work as in
 * faction-balance.test.ts; a shard prints its tally and checks nothing. Playing the Shardborn well is milestone 2, and
 * their balance milestone 3: the win tally is printed, not checked.
 */

const env = (k: string): string => (typeof process !== 'undefined' ? (process.env[k] ?? '') : '');
const seeds = (): number[] => {
  const [a, b] = (env('FACTION_SEEDS') || '1-2').split('-').map(Number) as [number, number];
  return Array.from({ length: (b ?? a) - a + 1 }, (_, i) => a + i);
};

/**
 * The AI's production tally counts units by role (`roleOf`, heroes apart), so tiers are told by role: tier 3 roles are
 * those of the units that need the Resonance Vault; tier 2 those of the rest of the Geode Forge's (not the hauler).
 */
const role = (d: UnitDef): string => (d.hero ? 'hero' : roleOf(d));
const shb = Object.values(UNIT_DEFS).filter((d) => d.faction === 'crystal' && d.capacity === undefined);
const TIER3 = new Set(shb.filter((d) => d.requires.includes('shb_vault')).map(role));
const TIER2 = new Set(shb.filter((d) => d.builtAt === 'shb_forge' && !d.requires.includes('shb_vault')).map(role).filter((r) => !TIER3.has(r)));
const NAME: Record<Faction, string> = { human: 'Aegis', alien: 'Vrax', crystal: 'Shardborn' };

describe('the AI plays the Shardborn', () => {
  it('SHB-21: Hard AI matches with a Shardborn side, against each faction on every map from both sides, finish without errors; the Shardborn earn and train tier 2 and tier 3 units', async () => {
    const { DIFFICULTIES, printTally } = await import('./levels');
    const { MAPS } = await import('../../src/data/maps');
    const [k, n] = (env('MATCH_SHARD') || '1/1').split('/').map(Number) as [number, number];
    const pairs: [Faction, Faction][] = [['crystal', 'human'], ['human', 'crystal'], ['crystal', 'alien'], ['alien', 'crystal']];
    const games = MAPS.flatMap(({ id: map }) => seeds().flatMap((seed) => pairs.map((factions) => ({ seed, map, factions: [...factions] as [Faction, Faction], difficulties: [DIFFICULTIES.hard, DIFFICULTIES.hard] as [Difficulty, Difficulty], maxTicks: 20000, rules: aiRules() })))).filter((_, i) => i % n === k - 1);
    const results = await playMatches(games);
    const tally: Record<string, number> = {};
    let tier2Games = 0;
    let tier3Games = 0;
    let earning = 0;
    const detail = results.map((r, i) => {
      const g = games[i]!;
      const p: 0 | 1 = g.factions[0] === 'crystal' ? 0 : 1;
      const foe = g.factions[1 - p] as Faction;
      const key = `vs ${NAME[foe]}`;
      tally[`${key} won`] = (tally[`${key} won`] ?? 0) + (r.winner === p ? 1 : 0);
      tally[`${key} lost`] = (tally[`${key} lost`] ?? 0) + (r.winner === 1 - p ? 1 : 0);
      tally[`${key} undecided`] = (tally[`${key} undecided`] ?? 0) + (r.winner === null ? 1 : 0);
      const produced = Object.entries(r.ai[p].produced).filter(([, v]) => v > 0);
      if (produced.some(([kind]) => TIER2.has(kind))) tier2Games++;
      if (produced.some(([kind]) => TIER3.has(kind))) tier3Games++;
      const eco = r.economy[p].at;
      const m3 = eco.find((e) => e.minute === 3);
      if ((m3?.gathered ?? 0) > 0) earning++;
      const gathered = (q: 0 | 1): string => r.economy[q].at.map((e) => `m${e.minute}:g${e.gathered}/h${e.haulers}/r${e.refineries}`).join(',');
      const who = r.winner === null ? 'undecided' : `${NAME[g.factions[r.winner] as Faction]} won`;
      return `  ${g.map} seed ${g.seed} ${NAME[g.factions[0]]} v ${NAME[g.factions[1]]}: ${who} at ${(r.ticks / 1200).toFixed(1)} min; Shardborn produced ${produced.map(([kind, v]) => `${kind}${v}`).join(' ')} eco ${gathered(p)}; ${NAME[foe]} eco ${gathered(p === 0 ? 1 : 0)}`;
    });
    await printTally([`SHB-21: Shardborn ${Object.entries(tally).map(([t, v]) => `${t} ${v}`).join(', ')}; tier 2 in ${tier2Games}, tier 3 in ${tier3Games}, earning by minute 3 in ${earning} of ${results.length} (FACTION_SEEDS=${env('FACTION_SEEDS') || '-'} MATCH_SHARD=${env('MATCH_SHARD') || '-'})`, ...detail]);
    if (env('MATCH_SHARD')) return;
    expect(results.length).toBe(games.length);
    expect(earning).toBe(results.length);
    expect(tier2Games).toBe(results.length);
    expect(tier3Games).toBeGreaterThanOrEqual(Math.ceil(results.length / 2));
  }, 1_800_000);
});
