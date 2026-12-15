import { describe, expect, it } from 'vitest';
import { DIFFICULTIES, HOME_R, type AiRules } from '../../src/ai/ai';
import { HARASS_LEASH } from '../../src/ai/harass';
import { playMatch, type MatchOptions } from '../../src/ai/harness';
import { unitDef, type Faction } from '../../src/data/defs';
import { FP, snapshot, submit, tick, type Command, type Game } from '../../src/sim';
import { ai, base, LONG, many, tile } from './aiWaveBench';

/**
 * The AI commits to its defence (AI-54 to AI-56, HAR-14; owner, round 10: "protecting base and harvester fields enemy ai
 * hesitates to defend own base, it should commit to defence"). Decided on the wave bench's small human base (headquarters
 * at 10,10, its army standing at its staging point about 19 to 21 tiles out along the diagonal, within 16 tiles of its
 * buildings), with what it sees of the enemy added to its snapshot, firing at what each test says.
 */

interface Seen {
  kind: string;
  tx: number;
  ty: number;
  /** What it is firing at: the id of one of the AI's buildings or units, or -1. */
  target?: number;
}

/** A big enemy army seen far off in the fog: it keeps the AI from setting out on a wave. */
const FOG: Seen[] = [...Array(8)].map((_, i) => ({ kind: 'ali_brute', tx: 70 + (i % 4), ty: 40 + Math.floor(i / 4) }));

function run(g: Game, who: ReturnType<typeof ai>, ticks: number, sight: Seen[] | ((g: Game) => Seen[]) = FOG): Command[] {
  const log: Command[] = [];
  for (let i = 0; i < ticks; i++) {
    if (g.state.tick % who.diff.thinkEvery === 0) {
      const s = snapshot(g, 0);
      const foes = typeof sight === 'function' ? sight(g) : sight;
      s.units.push(...foes.map((f, j) => ({ id: 900000 + j, owner: 1, kind: f.kind, x: f.tx * FP + FP / 2, y: f.ty * FP + FP / 2, hp: unitDef(f.kind).hp, dest: null, load: 0, rank: 0, target: f.target ?? -1 })));
      const cmds = who.think(s);
      for (const c of cmds) submit(g, c);
      log.push(...cmds);
    }
    tick(g);
  }
  return log;
}

const armyIds = (g: Game): number[] => g.state.units.filter((u) => u.owner === 0 && unitDef(u.kind).weapon && unitDef(u.kind).capacity === undefined).map((u) => u.id);
const refinery = (g: Game): number => g.state.buildings.find((b) => b.owner === 0 && b.kind === 'hum_refinery')!.id;
const attackMoves = (log: readonly Command[]) => log.filter((c): c is Extract<Command, { type: 'attackmove' }> => c.type === 'attackmove');
const commanded = (log: readonly Command[]): Set<number> => new Set(attackMoves(log).flatMap((c) => c.units));
const withRules = (rules?: Partial<AiRules>) => ai('balanced', rules);

describe('the base defence commits (AI-54)', () => {
  it('AI-54: twelve Brutes by its refinery against six Bulwarks overwhelm it, yet it does not fall back: every standing unit attack-moves at them; with rules.commit off it falls back (AI-36)', () => {
    expect(HOME_R).toBe(16);
    const raid: Seen[] = [...Array(12)].map((_, i) => ({ kind: 'ali_brute', tx: 16 + (i % 4), ty: 13 + Math.floor(i / 4) }));
    const play = (rules?: Partial<AiRules>) => {
      const g = base({ army: many('hum_tank', 6) });
      const who = withRules(rules);
      run(g, who, 8);
      const log = run(g, who, 8, [...raid, ...FOG]);
      return { g, who, log };
    };
    const on = play();
    expect(on.who.stats.defends).toBeGreaterThanOrEqual(1);
    expect(on.who.retreatState).toEqual([]);
    expect(on.who.stats.homeRetreats).toBe(0);
    const ids = armyIds(on.g);
    // Every one but the unit it may have sent scouting (AI-17).
    expect(ids.filter((id) => commanded(on.log).has(id)).length).toBeGreaterThanOrEqual(ids.length - 1);
    const off = play({ commit: false });
    expect(off.who.retreatState.length).toBeGreaterThan(0);
    expect(off.who.stats.homeRetreats).toBeGreaterThan(0);
  }, LONG);

  it('AI-54: standing units hit at their staging point by a force that overwhelms them answer it together, no withdrawal; with rules.commit off they withdraw (AI-34, AI-36)', () => {
    const play = (rules?: Partial<AiRules>) => {
      const g = base({ army: many('hum_rifleman', 6) });
      const who = withRules({ proportionate: false, ...rules });
      run(g, who, 8);
      const ids = armyIds(g);
      g.state.units.find((u) => u.id === ids[2])!.hp -= 20;
      // Four Spitters (880) out of the base defence's reach (more than 16 tiles from every building's corner): the group answers.
      const spitters: Seen[] = [27, 28].flatMap((x) => [24, 25].map((y) => ({ kind: 'ali_spitter', tx: x, ty: y })));
      const log = run(g, who, 8, [...spitters, ...FOG]);
      return { who, log, ids };
    };
    const on = play();
    expect(on.who.stats.withdrawals).toBe(0);
    expect(on.who.retreatState).toEqual([]);
    expect(on.ids.some((id) => commanded(on.log).has(id))).toBe(true);
    const off = play({ commit: false });
    expect(off.who.stats.withdrawals).toBe(1);
  }, LONG);

  it('AI-54: once the threat can reach its buildings it goes straight at the threat, no concave stand-off', () => {
    const g = base({ army: many('hum_tank', 6) });
    const who = withRules();
    run(g, who, 8);
    // Four Spitters (range 6; more than a small threat, AI-49) by its refinery, firing at it.
    const ref = refinery(g);
    const raid: Seen[] = [0, 1, 2, 3].map((i) => ({ kind: 'ali_spitter', tx: 18 + (i % 2), ty: 11 + Math.floor(i / 2), target: ref }));
    const log = run(g, who, 2, [...raid, ...FOG]);
    const ids = armyIds(g);
    const cx = 19 * FP;
    const cy = 12 * FP;
    // One attack-move of the whole defence (but a unit it may have sent scouting, AI-17) to the threat's middle itself.
    const go = attackMoves(log).filter((c) => Math.hypot(c.x - cx, c.y - cy) < FP / 2);
    expect(go.length).toBe(1);
    expect(go[0]!.units.length).toBeGreaterThanOrEqual(ids.length - 1);
  }, LONG);
});

describe('harassers at the base are chased (AI-55)', () => {
  it('AI-55: Glare Skimmers (proven harassers: they fire on the move) firing at its buildings are chased up to 16 tiles from them, past the 8-tile leash of AI-45; not firing at them, the leash holds', () => {
    // Six Bulwarks (range 6, speed 42): the Skimmers (range 8, speed 38) out-range them by more than OUTRANGE, so they are
    // harassers (AI-39), and the Bulwarks can catch them (AI-40). Owner's round 12 (issue #241): the army was 4 Bulwarks and
    // 2 Hornets; with the Hornet's reach at 7 (HRN-10) the Hornets, the costliest units and so among the army's main units,
    // reach within OUTRANGE of the Skimmers' 8, so the Skimmers are no harassers of that army and the whole base defence goes
    // at them instead (AI-54), which says nothing about AI-55.
    const army = many('hum_tank', 6);
    // Within 16 tiles of its headquarters' corner, more than HARASS_LEASH tiles from where its army stands.
    const at = { tx: 4, ty: 24 };
    // With AI-60 on, harassers that fired at its economy are chased by its chase (ai-chase.test.ts); AI-55 is measured without it.
    const play = (firing: boolean) => {
      const g = base({ army });
      const who = withRules({ chase: false });
      run(g, who, 8);
      const ref = refinery(g);
      const skim: Seen[] = [0, 1].map((i) => ({ kind: 'ali_skimmer', tx: at.tx, ty: at.ty + i, target: firing ? ref : -1 }));
      const log = run(g, who, 2, [...skim, ...FOG]);
      return { g, who, log };
    };
    const firing = play(true);
    const t = { x: at.tx + 0.5, y: at.ty + 1 };
    const go = attackMoves(firing.log).filter((c) => c.units.some((id) => armyIds(firing.g).includes(id)));
    expect(go.length).toBeGreaterThan(0);
    expect(go.some((c) => Math.hypot(tile(c.x) - t.x, tile(c.y) - t.y) <= 1.5)).toBe(true);
    expect(firing.who.stats.cover.chase).toBeGreaterThanOrEqual(1);
    const idle = play(false);
    const stage = idle.who.stagingPoint!;
    for (const c of attackMoves(idle.log).filter((x) => x.units.some((id) => armyIds(idle.g).includes(id)))) expect(Math.hypot(tile(c.x) - stage.tx - 0.5, tile(c.y) - stage.ty - 0.5)).toBeLessThanOrEqual(HARASS_LEASH + 1.5);
  }, LONG);
});

describe('hauler fields and lone raiders (AI-56)', () => {
  it('AI-56: a lone raider of any price (a Skitterer squad, 80) firing at a building is answered; one that fires at nothing of its own is left to the answer of AI-34', () => {
    const play = (firing: boolean) => {
      const g = base({ army: many('hum_rifleman', 6) });
      const who = withRules();
      run(g, who, 8);
      const raid: Seen[] = [{ kind: 'ali_skitter', tx: 18, ty: 11, target: firing ? refinery(g) : -1 }];
      run(g, who, 8, [...raid, ...FOG]);
      return who;
    };
    expect(unitDef('ali_skitter').cost).toBeLessThan(180);
    const answered = play(true);
    expect(answered.stats.detachments + answered.stats.defends).toBeGreaterThanOrEqual(1);
    const ignored = play(false);
    expect(ignored.stats.detachments + ignored.stats.defends).toBe(0);
  }, LONG);
});

describe('no retreat at home, measured (HAR-14)', () => {
  const game = (seed: number, factions: [Faction, Faction], rules?: Partial<AiRules>, personalities: MatchOptions['personalities'] = ['balanced', 'balanced']): MatchOptions => ({ seed, factions, difficulties: [DIFFICULTIES.medium, DIFFICULTIES.medium], maxTicks: 9000, personalities, rules });

  it('HAR-14: across a few harness games (Medium against Medium, seven and a half minutes) no group of either AI retreats from a fight within 16 tiles of its buildings; with rules.commit off they do', () => {
    const games = [game(1, ['human', 'alien']), game(2, ['alien', 'human']), game(3, ['crystal', 'human'], undefined, ['raider', 'balanced'])];
    for (const o of games) {
      const r = playMatch(o);
      expect(r.violations.map((v) => v.homeRetreat), `seed ${o.seed} ${o.factions.join('-')}`).toEqual([0, 0]);
    }
    const old = playMatch(game(1, ['human', 'alien'], { commit: false }));
    expect(old.violations[0].homeRetreat + old.violations[1].homeRetreat).toBeGreaterThan(0);
  }, 240_000);
});
