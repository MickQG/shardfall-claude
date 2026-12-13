import { appendFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Personality } from '../../src/ai/ai';
import { DIFFICULTIES } from './levels';
import { aiRules, rulesLine } from './aiRules';
import { playMatches } from './pool';

describe('AI artillery in full matches', () => {
  it('AI-19, HVY-7: against an infantry-heavy opponent artillery is a clearly larger share of the army value (sixteen games)', async () => {
    // Seeds 1 to 8, each played from both sides (round 6, issue #227): the old three games (seeds 1 and 2) were a lucky
    // draw. On these sixteen games the old regrowth scored 5 games at or below 0.08 itself, so one game lost early, before
    // its artillery tech, failed the old per-game mark however the AI chose its units.
    const sides = Array.from({ length: 8 }, (_, i) => i + 1).flatMap((seed) => [[seed, 'human', 'alien'], [seed, 'alien', 'human']] as const);
    // Balanced against Raider (infantry-heavy), Medium against Medium, fourteen minutes.
    const rs = await playMatches(sides.map(([seed, a, b]) => ({ seed, factions: [a, b] as ['human' | 'alien', 'human' | 'alien'], difficulties: [DIFFICULTIES.medium, DIFFICULTIES.medium] as [typeof DIFFICULTIES.medium, typeof DIFFICULTIES.medium], maxTicks: 20 * 60 * 14, personalities: ['balanced', 'raider'] as [Personality, Personality], rules: aiRules() })));
    const share = rs.map((r) => {
      const p = r.ai[0].produced;
      const v = [p.inf * 90, p.at * 235, p.tank * 815, p.art * 850, p.hero * 3000, p.scout * 235];
      return v[3]! / Math.max(1, v.reduce((a, b) => a + b, 0));
    });
    // The measurement, for balance work (HAR-6): each game's sides, artillery share and what each AI trained, by role.
    const lines = [
      `AI-19 artillery share, Balanced (player 0) against Raider, Medium, ${rulesLine()}`,
      ...rs.map((r, i) => {
        const [seed, a, b] = sides[i]!;
        return `seed ${seed} ${a} vs ${b}: share ${share[i]!.toFixed(3)}; produced ${JSON.stringify(r.ai[0].produced)} against ${JSON.stringify(r.ai[1].produced)}`;
      }),
    ];
    // Written straight to stdout: the runner holds back console.log output of a passing test.
    process.stdout.write(`${lines.join('\n')}\n`);
    if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `\`\`\`\n${lines.join('\n')}\n\`\`\`\n`);
    // Before AI-19 this was exactly 0 in every game (measured on main). Round 6: mean 0.126, 13 of 16 above 0.08 (the old
    // regrowth: 0.129, 11 of 16).
    expect(share.filter((s) => s > 0.08).length).toBeGreaterThanOrEqual(Math.ceil((share.length * 2) / 3));
    expect(share.reduce((a, b) => a + b, 0) / share.length).toBeGreaterThan(0.12);
  }, 1_500_000);
});
