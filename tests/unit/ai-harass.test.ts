import { describe, expect, it } from 'vitest';
import { DEFAULT_RULES, type AiRules } from '../../src/ai/ai';
import { DEFENCE_WEIGHT } from '../../src/ai/strength';
import { buildingDef } from '../../src/data/defs';
import { catchers, CHASE_RATIO, HARASS_LEASH, HARASS_PATIENCE, HARASS_R, harassAnswer, isHarasser, KITE_SUSTAIN, KITE_WINDOW, KiteWatch, leashed, mainUnits, provenHarasser, type Seen } from '../../src/ai/harass';
import { unitDef } from '../../src/data/defs';
import { FP, type Command } from '../../src/sim';
import { ai, base, LONG, many, run, teleport, tile, type Foe } from './aiWaveBench';

/**
 * Harassment (AI-39, AI-40): the pure rules in harass.ts, and the AI's standing army on the wave bench (aiWaveBench.ts:
 * a small human base on seed 6, its army at its staging point; what it sees is put into its snapshot).
 */

const seen = (id: number, kind: string, x: number, y: number, target = -1): Seen => ({ id, kind, x: x * FP, y: y * FP, hp: unitDef(kind).hp, target });
const own = (kind: string, n: number) => [...Array(n)].map(() => ({ kind, x: 0, y: 0, hp: unitDef(kind).hp }));

describe('harassers (AI-39)', () => {
  it('AI-39: a weaker enemy group that out-ranges the units making up most of the army is a harasser: Glare Skimmers against Bulwarks', () => {
    expect([HARASS_R, KITE_WINDOW]).toEqual([12, 60]);
    const skimmers = [seen(1, 'ali_skimmer', 10, 10), seen(2, 'ali_skimmer', 11, 10)];
    expect(isHarasser(skimmers, own('hum_tank', 6), () => false)).toBe(true);
    // As strong as the army or stronger: a real fight.
    expect(isHarasser(skimmers, own('hum_tank', 2), () => false)).toBe(false);
    // Out-ranging the army's few rifle squads does not count when Hammer artillery is most of its power.
    expect(mainUnits([...own('hum_artillery', 3), ...own('hum_rifleman', 3)]).every((u) => u.kind === 'hum_artillery')).toBe(true);
    expect(isHarasser(skimmers, [...own('hum_artillery', 3), ...own('hum_rifleman', 3)], () => false)).toBe(false);
  });

  it('AI-39: a faster group that moved away while firing in the last 3 seconds is a harasser (Bulwarks kiting Brutes); one merely turning away is not', () => {
    const watch = new KiteWatch();
    const army = [{ x: 10 * FP, y: 10 * FP }];
    // Bulwarks firing (they have a target) as they back off from the Brutes.
    watch.see(100, [seen(1, 'hum_tank', 15, 10, 77), seen(2, 'hum_tank', 15, 12)], army);
    watch.see(108, [seen(1, 'hum_tank', 15.5, 10, 77), seen(2, 'hum_tank', 15.5, 12)], army);
    expect(watch.kited(1, 108)).toBe(true);
    // The other drove away without firing: turning away, not kiting.
    expect(watch.kited(2, 108)).toBe(false);
    // Firing while closing in is not kiting either.
    watch.see(116, [seen(3, 'hum_tank', 15, 14, 77)], army);
    watch.see(124, [seen(3, 'hum_tank', 14, 14, 77)], army);
    expect(watch.kited(3, 124)).toBe(false);
    // It ages out after KITE_WINDOW ticks.
    expect(watch.kited(1, 108 + KITE_WINDOW + 1)).toBe(false);
    // A Vrax army whose power is mostly Skimmers (range 8, speed 38): the Bulwarks (range 5.5, speed 42) do not out-range
    // it, so they are harassers only while kiting.
    const vrax = [...own('ali_brute', 3), ...own('ali_skimmer', 3)];
    const tanks = [seen(1, 'hum_tank', 15, 10), seen(2, 'hum_tank', 15, 12)];
    expect(isHarasser(tanks, vrax, (id) => id === 1)).toBe(true);
    expect(isHarasser(tanks, vrax, () => false)).toBe(false);
  });
});

describe('proven harassers (AI-45)', () => {
  it('AI-45: a unit kites on purpose when, at five decisions within 3 s, its own move took it away from the AI units while firing from beyond all their reach', () => {
    expect(KITE_SUSTAIN).toBe(5);
    const watch = new KiteWatch();
    // Brutes (reach 1.9) at 10,10; a Bulwark firing as it backs off a tile a decision from 15 tiles along x.
    const brutes = [{ x: 10 * FP, y: 10 * FP, kind: 'ali_brute' }];
    for (let k = 0; k <= 4; k++) watch.see(100 + 8 * k, [seen(1, 'hum_tank', 15 + k, 10, 77)], brutes);
    // Four times is not on purpose yet: a tank firing on the move while it repositions does that.
    expect(watch.kiting(1, 132)).toBe(false);
    watch.see(140, [seen(1, 'hum_tank', 20, 10, 77)], brutes);
    expect(watch.kiting(1, 140)).toBe(true);
    expect(watch.kiting(1, 140 + KITE_WINDOW)).toBe(false);
    // The AI's units backing off is no kiting: the Bulwark stands still while the Brutes draw back.
    const w2 = new KiteWatch();
    for (let k = 0; k <= 5; k++) w2.see(100 + 8 * k, [seen(1, 'hum_tank', 15, 10, 77)], [{ x: (10 - k) * FP, y: 10 * FP, kind: 'ali_brute' }]);
    expect(w2.kiting(1, 140)).toBe(false);
    // Moving away while within an AI unit's reach (rifle squads, reach 5) is no kiting either: it is being hit.
    const w3 = new KiteWatch();
    const rifles = [{ x: 10 * FP, y: 10 * FP, kind: 'hum_rifleman' }];
    for (let k = 0; k <= 5; k++) w3.see(100 + 8 * k, [seen(1, 'ali_brute', 12 + 0.5 * k, 10, 77)], rifles);
    expect(w3.kiting(1, 140)).toBe(false);
  });

  it('AI-45: a group is a proven harasser when the units making up most of its power fire on the move, or at least half of them kite on purpose; out-ranging alone is not enough', () => {
    const skimmers = [seen(1, 'ali_skimmer', 10, 10), seen(2, 'ali_skimmer', 11, 10)];
    expect(provenHarasser(skimmers, () => false)).toBe(true);
    const tanks = [seen(1, 'hum_tank', 15, 10), seen(2, 'hum_tank', 15, 12)];
    // Bulwarks out-range Brutes, but standing their ground they are no proven harassers.
    expect(isHarasser(tanks, own('ali_brute', 4), () => false)).toBe(true);
    expect(provenHarasser(tanks, () => false)).toBe(false);
    expect(provenHarasser(tanks, (id) => id === 1)).toBe(true);
    expect(provenHarasser([], () => true)).toBe(false);
    expect(DEFAULT_RULES.harassCover).toBe(true);
  });
});

describe('harassment discipline (AI-40)', () => {
  it('AI-40: it chases only with the units that can catch or reach the harassers, and only when they have 1.5 times their power', () => {
    expect([CHASE_RATIO, HARASS_LEASH, HARASS_PATIENCE]).toEqual([1.5, 8, 200]);
    const skim = [seen(1, 'ali_skimmer', 0, 0)];
    // Bulwarks are faster than a Skimmer: they catch it; rifle squads neither catch nor reach it.
    const army = [...own('hum_tank', 2), ...own('hum_rifleman', 6)];
    expect(catchers(army, skim).map((u) => u.kind)).toEqual(['hum_tank', 'hum_tank']);
    // Two Bulwarks (1600) against one Skimmer (950): chase, the Bulwarks alone.
    const a = harassAnswer(army, skim);
    expect(a.mode).toBe('chase');
    if (a.mode === 'chase') expect(a.chasers.every((u) => u.kind === 'hum_tank')).toBe(true);
    // One Bulwark (800) is not 1.5 times as strong: push as one body.
    expect(harassAnswer([...own('hum_tank', 1), ...own('hum_rifleman', 9)], skim).mode).toBe('push');
    // Against kiting Bulwarks, Vrax's Skimmers reach them (range 8 against 5.5); Brutes neither catch nor reach.
    expect(catchers([...own('ali_brute', 3), ...own('ali_skimmer', 2)], [seen(1, 'hum_tank', 0, 0)]).map((u) => u.kind)).toEqual(['ali_skimmer', 'ali_skimmer']);
    expect(catchers(own('hum_rifleman', 3), [seen(1, 'ali_skimmer', 0, 0)])).toEqual([]);
    // The leash.
    expect(leashed({ x: 0, y: 0 }, { x: 20, y: 0 })).toEqual({ x: HARASS_LEASH, y: 0 });
    expect(leashed({ x: 0, y: 0 }, { x: 5, y: 0 })).toEqual({ x: 5, y: 0 });
    expect(DEFAULT_RULES.harass).toBe(true);
  });

  /** Standing units at the staging point, one hit, with these enemy units seen; the orders over `ticks`. */
  const standing = (army: string[], foes: Foe[], ticks = 16, rules?: Partial<AiRules>) => {
    const g = base({ army });
    const who = ai('balanced', rules);
    const fog: Foe[] = [...Array(8)].map((_, i) => ({ kind: 'ali_brute', tx: 70 + (i % 4), ty: 40 + Math.floor(i / 4) }));
    run(g, who, 8, fog);
    const ids = g.state.units.filter((u) => u.owner === 0 && unitDef(u.kind).weapon).map((u) => u.id);
    const home = { x: g.state.units.filter((u) => ids.includes(u.id)).reduce((s, u) => s + u.x, 0) / ids.length / FP, y: g.state.units.filter((u) => ids.includes(u.id)).reduce((s, u) => s + u.y, 0) / ids.length / FP };
    g.state.units.find((u) => u.id === ids[0])!.hp -= 20;
    const log = run(g, who, ticks, [...foes, ...fog]);
    return { g, who, ids, log, home, fog };
  };
  const moves = (log: readonly Command[]) => log.filter((c): c is Extract<Command, { type: 'move' | 'attackmove' }> => c.type === 'move' || c.type === 'attackmove');

  it('AI-40: a standing army that can catch the harassers chases with those units only, no farther than HARASS_LEASH tiles', () => {
    // Four Bulwarks and four rifle squads (3600) against a Skimmer (950) out-ranging the Bulwarks, by the hit one.
    const army = [...many('hum_tank', 4), ...many('hum_rifleman', 4)];
    const { g, who, ids, log, home } = standing(army, [{ kind: 'ali_skimmer', tx: 25, ty: 25 }]);
    expect(who.stats.harassResponses.chase).toBe(1);
    const tanks = ids.filter((id) => g.state.units.find((u) => u.id === id)!.kind === 'hum_tank');
    const chase = moves(log).filter((c) => c.type === 'attackmove');
    expect(chase.length).toBeGreaterThan(0);
    for (const c of chase) {
      expect(c.units.every((id) => tanks.includes(id))).toBe(true);
      expect(Math.hypot(tile(c.x) - home.x, tile(c.y) - home.y)).toBeLessThanOrEqual(HARASS_LEASH + 1);
    }
  }, LONG);

  it('AI-40: one that cannot catch them pushes toward them as one body, never past the leash, and falls back after 10 s if it keeps losing value (rules.commit off)', () => {
    // Twelve rifle squads (1200) against a Skimmer (950) by the hit one: weaker, out-ranging, and nothing catches it.
    const skim: Foe[] = [{ kind: 'ali_skimmer', tx: 26, ty: 24 }];
    // Away from its base it still falls back; the bench stands within 16 tiles of its buildings, where it now commits (AI-54).
    const { g, who, ids, log, home, fog } = standing(many('hum_rifleman', 12), skim, 16, { commit: false });
    expect(who.stats.harassResponses.push).toBe(1);
    expect(who.stats.harassResponses.chase).toBe(0);
    // All of them go, in one body (a concave) whose middle stays within the leash, no unit sent farther than
    // HARASS_LEASH + 4 tiles from that middle (the kite scenario's mark for straying).
    const ms = moves(log);
    expect(ids.every((id) => ms.some((c) => c.units.includes(id)))).toBe(true);
    const mid = { x: ms.reduce((t, c) => t + tile(c.x), 0) / ms.length, y: ms.reduce((t, c) => t + tile(c.y), 0) / ms.length };
    expect(Math.hypot(mid.x - home.x, mid.y - home.y)).toBeLessThanOrEqual(HARASS_LEASH + 1.5);
    for (const c of ms) expect(Math.hypot(tile(c.x) - mid.x, tile(c.y) - mid.y)).toBeLessThanOrEqual(HARASS_LEASH + 4);
    // The Skimmer keeps hurting them and is not pushed off: after HARASS_PATIENCE ticks they fall back onto friendly strength.
    for (let k = 0; k < HARASS_PATIENCE / 8 + 2; k++) {
      const u = g.state.units.find((x) => ids.includes(x.id));
      if (u) u.hp -= 1;
      run(g, who, 8, [...skim, ...fog]);
    }
    expect(who.stats.harassResponses.fallBack).toBe(1);
    expect(who.retreatState.length).toBe(1);
  }, LONG);

  it('AI-51: while it answers harassers, a standing unit that an attack-move or its own fire carried beyond HARASS_LEASH tiles of where the army belongs is called back with a plain move; with rules.harassRecall off it is not', () => {
    expect(DEFAULT_RULES.harassRecall).toBe(true);
    const skim: Foe[] = [{ kind: 'ali_skimmer', tx: 26, ty: 24 }];
    for (const harassRecall of [true, false]) {
      // Twelve rifle squads push toward a Skimmer that out-ranges them (AI-40); one of them has run off after it, 13 tiles out.
      const { g, who, ids, home, fog } = standing(many('hum_rifleman', 12), skim, 16, { harassRecall });
      expect(who.stats.harassResponses.push).toBe(1);
      const stray = ids[ids.length - 1]!;
      teleport(g, [stray], Math.floor(home.x), Math.floor(home.y) + 13);
      const log = run(g, who, 16, [...skim, ...fog]);
      const back = moves(log).filter((c) => c.type === 'move' && c.units.includes(stray));
      if (harassRecall) {
        expect(back.length).toBeGreaterThan(0);
        // Back to where its army belongs: its staging point, by the army's middle.
        for (const c of back) expect(Math.hypot(tile(c.x) - home.x, tile(c.y) - home.y)).toBeLessThanOrEqual(3);
      } else expect(back).toEqual([]);
    }
  }, LONG);
});

describe('harassers by the base (AI-50)', () => {
  it('AI-50: judging whether harassers are weaker than its army counts its defences near the army as AI-36 does: four Glare Skimmers against four Bulwarks by two Pulse Turrets are harassers', () => {
    expect(DEFAULT_RULES.harassDefences).toBe(true);
    const skimmers = [1, 2, 3, 4].map((i) => seen(i, 'ali_skimmer', 10 + i, 10));
    // Four Skimmers (3800) are as strong as four Bulwarks (3200) and more: a real fight in the open.
    expect(isHarasser(skimmers, own('hum_tank', 4), () => false)).toBe(false);
    // By two Pulse Turrets (each its cost times DEFENCE_WEIGHT), the army is the stronger: they harass it.
    const turrets = 2 * buildingDef('hum_turret').cost * DEFENCE_WEIGHT;
    expect(isHarasser(skimmers, own('hum_tank', 4), () => false, turrets)).toBe(true);
    // Defences do not make out-matched units harassers by themselves: the group must still out-range or kite.
    expect(isHarasser([1, 2, 3, 4].map((i) => seen(i, 'ali_brute', 10 + i, 10)), own('hum_tank', 2), () => false, turrets)).toBe(false);
  });
});
