import { describe, expect, it } from 'vitest';
import { AI, ARTILLERY_IN_PRODUCTION, ARTILLERY_PER_ARMY, CHOIR_EVERY, DIFFICULTIES, artilleryInProduction, fastEvery, GROWTH_BANK, GROWTH_MAX, HORNET_EVERY, hornetOf, hornetOr, LAB_FROM, PERSONALITIES, QUEUE_DEEP, QUEUE_DEEP_BANK, QUEUE_SHALLOW, TURRETS_FROM, wantsHornet, type AiRules, type Personality } from '../../src/ai/ai';
import { fastAttacker, fastAttackerOf } from '../../src/ai/raid';
import { STEAMROLL_TUNING, SteamrollAI, TANKSPAM } from '../../src/ai/steamroll';
import { UNIT_DEFS, unitDef } from '../../src/data/defs';
import { skirmishConfig } from '../../src/data/maps';
import { createGame, snapshot, submit, tick, type Command, type Game } from '../../src/sim';

/**
 * Production first (AI-22): the build order, the growth rule, when turrets and the lab come, shallow queues and the
 * artillery cap, decided from a built-up human base on seed 6 (headquarters at 10,10 on a 96 by 96 map).
 */

interface Base {
  barracks?: number;
  factories?: number;
  refineries?: number;
  lab?: boolean;
  turrets?: number;
  haulers?: number;
  credits?: number;
  /** Every barracks and factory has a unit in production. */
  busy?: boolean;
  /** Game time (ticks); turrets are wanted from tick 3000 on. */
  tick?: number;
  /** Enemy tanks next to the base: an attack on it. */
  attacked?: boolean;
  /** Enemy rifle squads in sight, but away from the base, for the artillery floor (AI-19). */
  infantrySeen?: number;
  /** Power plants (eight unless given). */
  reactors?: number;
  /** Its own combat units, by kind, standing in the base. */
  army?: string[];
}

const HQ = { tx: 10, ty: 10 };

function base(o: Base = {}): Game {
  const cfg = skirmishConfig(6, { factions: ['human', 'alien'] });
  const spots = [...Array(40)].map((_, i) => ({ tx: 16 + (i % 8) * 4, ty: 4 + Math.floor(i / 8) * 4 }));
  let next = 0;
  const put = (kind: string, n: number) => [...Array(n)].map(() => ({ owner: 0, kind, ...spots[next++]! }));
  const buildings = [
    ...cfg.buildings!.filter((b) => b.owner !== 0),
    { owner: 0, kind: 'hum_hq', ...HQ },
    ...put('hum_reactor', o.reactors ?? 8),
    ...put('hum_refinery', o.refineries ?? 3),
    ...put('hum_barracks', o.barracks ?? 0),
    ...put('hum_factory', o.factories ?? 0),
    ...put('hum_lab', o.lab ? 1 : 0),
    ...put('hum_turret', o.turrets ?? 0),
  ];
  const units = [
    ...(cfg.units ?? []).filter((u) => u.owner !== 0),
    ...[...Array(o.haulers ?? 6)].map((_, i) => ({ owner: 0, kind: 'hum_hauler', tx: 12 + i, ty: 16 })),
    ...(o.army ?? []).map((kind, i) => ({ owner: 0, kind, tx: 8 + (i % 8), ty: 20 + Math.floor(i / 8) })),
    ...(o.attacked ? [0, 1, 2].map((i) => ({ owner: 1, kind: 'ali_brute', tx: 14 + i, ty: 14 })) : []),
    ...[...Array(o.infantrySeen ?? 0)].map((_, i) => ({ owner: 1, kind: 'ali_skitter', tx: 34 + (i % 4), ty: 36 + Math.floor(i / 4) })),
  ];
  const g = createGame({ ...cfg, players: [{ faction: 'human', credits: o.credits ?? 5000 }, cfg.players![1]!], buildings, units });
  g.state.tick = o.tick ?? 7000;
  if (o.busy) {
    for (const b of g.state.buildings) {
      if (b.owner !== 0 || (b.kind !== 'hum_barracks' && b.kind !== 'hum_factory')) continue;
      const kind = b.kind === 'hum_barracks' ? 'hum_rifleman' : 'hum_tank';
      b.queue.push({ kind, cost: unitDef(kind).cost, progress: 2, total: 1000, ready: false });
    }
  }
  return g;
}

const MAP = skirmishConfig(6, { factions: ['human', 'alien'] }).map;
const ai = (personality: Personality = 'balanced', rules?: Partial<AiRules>): AI => new AI(0, 'human', DIFFICULTIES.hard, MAP, 6, personality, { rules });

/** The structure the headquarters orders on one decision, or null. */
function hqOrder(g: Game, personality: Personality = 'balanced', rules?: Partial<AiRules>): string | null {
  const hq = g.state.buildings.find((b) => b.owner === 0 && b.kind === 'hum_hq')!;
  const c = ai(personality, rules)
    .think(snapshot(g, 0))
    .find((x): x is Extract<Command, { type: 'produce' }> => x.type === 'produce' && x.source === hq.id);
  return c?.kind ?? null;
}

/** Decisions in a row (the clock barely moves, so nothing finishes), with the bank refilled each time. */
function decide(g: Game, who: AI, rounds: number, credits: number): void {
  for (let i = 0; i < rounds; i++) {
    g.state.players[0]!.credits = credits;
    for (const c of who.think(snapshot(g, 0))) submit(g, c);
    tick(g);
  }
}

const unitQueue = (g: Game, kind: string): number[] => g.state.buildings.filter((b) => b.owner === 0 && b.kind === kind).map((b) => b.queue.length);

describe('production first (AI-22)', () => {
  it('AI-22: after its first barracks, refineries and factory it builds a second factory, a second barracks and a third factory before the lab, any turret or the superweapon', () => {
    // Rich, late enough for turrets, with a lab already: production still comes first.
    expect(hqOrder(base({ barracks: 1, factories: 1, lab: true, credits: 20000 }))).toBe('hum_factory');
    expect(hqOrder(base({ barracks: 1, factories: 2, lab: true, credits: 20000 }))).toBe('hum_barracks');
    expect(hqOrder(base({ barracks: 2, factories: 2, lab: true, credits: 20000 }))).toBe('hum_factory');
    // Without a lab: no lab, turret or superweapon before the third factory either.
    for (const [b, f] of [
      [1, 1],
      [1, 2],
      [2, 2],
    ] as const) {
      expect(['hum_lab', 'hum_turret', 'hum_lance']).not.toContain(hqOrder(base({ barracks: b, factories: f, credits: 5000 })));
    }
    // With the five buildings, the lab comes.
    expect(hqOrder(base({ barracks: 2, factories: 3, credits: 2500 }))).toBe('hum_lab');
  });

  it('AI-22: the growth rule fires only when every barracks and factory is busy and more than 1 500 is banked, takes whichever it has fewer of (a factory on a tie), and stops at five of each', () => {
    expect(GROWTH_BANK).toBe(1500);
    expect(GROWTH_MAX).toBe(5);
    const grown = (o: Base): string | null => hqOrder(base({ lab: true, turrets: 6, ...o }));
    expect(grown({ barracks: 2, factories: 3, busy: true, credits: 2000 })).toBe('hum_barracks');
    expect(grown({ barracks: 3, factories: 3, busy: true, credits: 2000 })).toBe('hum_factory');
    expect(grown({ barracks: 4, factories: 3, busy: true, credits: 2000 })).toBe('hum_factory');
    expect(grown({ barracks: 5, factories: 4, busy: true, credits: 2000 })).toBe('hum_factory');
    expect(grown({ barracks: 3, factories: 5, busy: true, credits: 2000 })).toBe('hum_barracks');
    // Not with 1 500 banked or less, not with any one idle, not beyond five of each.
    const production = ['hum_barracks', 'hum_factory'];
    expect(production).not.toContain(grown({ barracks: 3, factories: 3, busy: true, credits: 1500 }));
    expect(production).not.toContain(grown({ barracks: 3, factories: 3, busy: false, credits: 2000 }));
    expect(production).not.toContain(grown({ barracks: 5, factories: 5, busy: true, credits: 2000 }));
    // Ahead of turrets, even after an attack on the base.
    expect(hqOrder(base({ barracks: 2, factories: 3, lab: true, busy: true, credits: 2000, attacked: true }))).toBe('hum_barracks');
  });

  it('AI-22: with rules.doomGrowth on (for measurement) Doomsday grows by factories alone, whenever every factory is busy, and idle barracks do not hold it back; by default it grows by factories first, up to five, then by barracks', () => {
    const grown = (o: Base, rules: Partial<AiRules> = { doomGrowth: true }): string | null => hqOrder(base({ lab: true, turrets: 6, ...o }), 'doomsday', rules);
    // Factories busy, barracks idle: another factory, up to five; never a third barracks.
    const idleBarracks = (o: Base): Game => {
      const g = base({ lab: true, turrets: 6, busy: true, ...o });
      for (const b of g.state.buildings) if (b.owner === 0 && b.kind === 'hum_barracks') b.queue.length = 0;
      return g;
    };
    expect(hqOrder(idleBarracks({ barracks: 2, factories: 3, credits: 2000 }), 'doomsday', { doomGrowth: true })).toBe('hum_factory');
    expect(grown({ barracks: 2, factories: 4, busy: true, credits: 2000 })).toBe('hum_factory');
    expect(['hum_barracks', 'hum_factory']).not.toContain(grown({ barracks: 2, factories: 5, busy: true, credits: 2000 }));
    // Not with an idle factory, and not with 1 500 banked or less.
    expect(['hum_barracks', 'hum_factory']).not.toContain(grown({ barracks: 2, factories: 3, busy: false, credits: 2000 }));
    expect(['hum_barracks', 'hum_factory']).not.toContain(grown({ barracks: 2, factories: 3, busy: true, credits: 1500 }));
    // Balanced with the same base takes a barracks; Doomsday with the rule off (the default) takes a factory first, and a
    // barracks once it has five factories, all busy with its barracks too.
    expect(hqOrder(base({ lab: true, turrets: 6, barracks: 2, factories: 3, busy: true, credits: 2000 }))).toBe('hum_barracks');
    expect(grown({ barracks: 2, factories: 3, busy: true, credits: 2000 }, { doomGrowth: false })).toBe('hum_factory');
    expect(grown({ barracks: 2, factories: 5, busy: true, credits: 2000 }, { doomGrowth: false })).toBe('hum_barracks');
  });

  it('AI-22: turrets wait until it has six production buildings or its base has been attacked', () => {
    expect(TURRETS_FROM).toBe(6);
    // Five production buildings, a lab, late in the game, with money: no turret.
    expect(hqOrder(base({ barracks: 2, factories: 3, lab: true, credits: 2500 }))).not.toBe('hum_turret');
    expect(hqOrder(base({ barracks: 3, factories: 3, lab: true, credits: 2500 }))).toBe('hum_turret');
    expect(hqOrder(base({ barracks: 2, factories: 3, lab: true, credits: 2500, attacked: true }))).toBe('hum_turret');
  });

  it('AI-22: its lab comes once it has five production buildings and the growth rule has nothing to build', () => {
    expect(LAB_FROM).toBe(5);
    expect(hqOrder(base({ barracks: 2, factories: 2, credits: 2500 }))).toBe('hum_factory');
    expect(hqOrder(base({ barracks: 2, factories: 3, credits: 2500 }))).toBe('hum_lab');
    // Every building busy with the bank full: the growth rule adds a barracks or factory first.
    expect(hqOrder(base({ barracks: 2, factories: 3, busy: true, credits: 2500 }))).toBe('hum_barracks');
    expect(hqOrder(base({ barracks: 4, factories: 4, busy: true, credits: 2500 }))).toBe('hum_factory');
    // Power as needed first: short of power, the lab asks for a power plant.
    expect(hqOrder(base({ barracks: 2, factories: 3, credits: 2500, reactors: 2 }))).toBe('hum_reactor');
  });

  it("AI-22: Doomsday builds its lab straight after its second factory, ahead of Balanced's", () => {
    expect(hqOrder(base({ barracks: 1, factories: 1, credits: 5000 }), 'doomsday')).toBe('hum_factory');
    expect(hqOrder(base({ barracks: 1, factories: 2, credits: 5000 }), 'doomsday')).toBe('hum_lab');
    expect(hqOrder(base({ barracks: 1, factories: 2, credits: 5000 }), 'balanced')).toBe('hum_barracks');
  });

  it('AI-22: Raider builds no lab, turret or superweapon in its opening', () => {
    for (const o of [
      { barracks: 2, factories: 3 },
      { barracks: 3, factories: 3, attacked: true },
      { barracks: 5, factories: 5, lab: true },
    ]) {
      expect(['hum_lab', 'hum_turret', 'hum_lance']).not.toContain(hqOrder(base({ ...o, credits: 20000 }), 'raider'));
    }
  });

  it("AI-22: a building's queue is at most three units deep, five with more than 3 000 banked", () => {
    expect([QUEUE_SHALLOW, QUEUE_DEEP, QUEUE_DEEP_BANK]).toEqual([3, 5, 3000]);
    const shallow = base({ barracks: 2, factories: 3, lab: true, turrets: 6 });
    decide(shallow, ai(), 8, 2900);
    for (const n of unitQueue(shallow, 'hum_barracks')) expect(n).toBe(3);
    const deep = base({ barracks: 2, factories: 3, lab: true, turrets: 6 });
    decide(deep, ai(), 8, 20000);
    for (const n of unitQueue(deep, 'hum_barracks')) expect(n).toBe(5);
  });

  it('AI-19, AI-22: the artillery cap grows by one for every fifteen armed units in the army', () => {
    expect(ARTILLERY_PER_ARMY).toBe(15);
    expect(artilleryInProduction(ARTILLERY_IN_PRODUCTION, 0)).toBe(4);
    expect(artilleryInProduction(ARTILLERY_IN_PRODUCTION, 14)).toBe(4);
    expect(artilleryInProduction(ARTILLERY_IN_PRODUCTION, 15)).toBe(5);
    expect(artilleryInProduction(ARTILLERY_IN_PRODUCTION, 90)).toBe(10);
  });

  it('AI-22: at most four artillery pieces are in production at once with a small army', () => {
    expect(ARTILLERY_IN_PRODUCTION).toBe(4);
    const g = base({ barracks: 2, factories: 5, lab: true, turrets: 6, haulers: 8, infantrySeen: 24 });
    decide(g, ai(), 10, 20000);
    const art = g.state.buildings.filter((b) => b.owner === 0).flatMap((b) => b.queue.filter((q) => q.kind === 'hum_artillery')).length;
    expect(art).toBeGreaterThan(0); // the floor asks for artillery (AI-19) ...
    expect(art).toBeLessThanOrEqual(ARTILLERY_IN_PRODUCTION); // ... but no more than four at once
  });

  it('AI-22: with rules.expand off (AI-43, AI-44) fields and haulers are as AI-22 left them: a third refinery, never a fourth, and eight haulers at most', () => {
    const off = { expand: false };
    expect(hqOrder(base({ barracks: 2, factories: 3, lab: true, refineries: 2, haulers: 4 }), 'balanced', off)).toBe('hum_refinery');
    expect(hqOrder(base({ barracks: 5, factories: 5, lab: true, turrets: 6, refineries: 3, credits: 20000 }), 'balanced', off)).not.toBe('hum_refinery');
    const haulersOrdered = (haulers: number): number => {
      const g = base({ barracks: 2, factories: 3, lab: true, turrets: 6, haulers });
      return ai('balanced', off)
        .think(snapshot(g, 0))
        .filter((c) => c.type === 'produce' && c.kind === 'hum_hauler').length;
    };
    expect(haulersOrdered(8)).toBe(0);
    expect(haulersOrdered(7)).toBeGreaterThan(0);
  });

  it('AI-22: the steamroll opponent keeps its own build and its own queue depths (HAR-5)', () => {
    // With one barracks and one factory and 2 500 banked: the ordinary AI queues three deep; the steamroll opponent
    // follows its own order, and its queues go deeper.
    const g = base({ barracks: 1, factories: 1, haulers: 8 });
    const sr = new SteamrollAI(0, 'human', MAP, 6);
    decide(g, sr, 8, 2500);
    expect(Math.max(...unitQueue(g, 'hum_barracks'), ...unitQueue(g, 'hum_factory'))).toBeGreaterThan(QUEUE_SHALLOW);
  });

  describe('each rule switched off restores the behaviour before it (measurement only)', () => {
    it('AI-22: queueDepth, queueDepthRich and artilleryCap set the queue depths and the artillery cap', () => {
      const g = base({ barracks: 2, factories: 3, lab: true, turrets: 6 });
      decide(g, ai('balanced', { queueDepth: 4 }), 10, 2900);
      for (const n of unitQueue(g, 'hum_barracks')) expect(n).toBe(4);
      const rich = base({ barracks: 2, factories: 3, lab: true, turrets: 6 });
      decide(rich, ai('balanced', { queueDepthRich: 1 }), 8, 20000);
      for (const n of unitQueue(rich, 'hum_barracks')) expect(n).toBe(1);
      const guns = base({ barracks: 2, factories: 5, lab: true, turrets: 6, haulers: 8, infantrySeen: 24 });
      decide(guns, ai('balanced', { artilleryCap: 0 }), 10, 20000);
      expect(guns.state.buildings.filter((b) => b.owner === 0).flatMap((b) => b.queue.filter((q) => q.kind === 'hum_artillery'))).toHaveLength(0);
    });
  });
});

describe('Hornets in the Aegis tank share (HRN-5, AI-59)', () => {
  it('HRN-5, AI-59: one tank in four is the Aegis fast attacker for every personality (one in three until the Hornet cost 1100, round 10; Raider\'s one in two went with its harass squad, AI-57): the Bulwark Tanks first, then the Hornet, in a fixed pattern', () => {
    expect(HORNET_EVERY).toBe(4);
    for (const every of [HORNET_EVERY]) {
      let tanks = 0;
      let hornets = 0;
      const seq: string[] = [];
      for (let i = 0; i < 32; i++) {
        const h = wantsHornet(tanks, hornets, every);
        seq.push(h ? 'H' : 'B');
        tanks++;
        if (h) hornets++;
      }
      expect(hornets).toBe(32 / every);
      expect(seq.slice(0, 2 * every).join('')).toBe('BBBHBBBH');
    }
  });

  it('AI-59: the Shardborn AI trains its Choir as one tank in eight, the Aegis its Hornet as one in four (round 10\'s faction tuning): the Geodes first, then the Choir', () => {
    expect(CHOIR_EVERY).toBe(8);
    expect([fastEvery('human'), fastEvery('crystal'), fastEvery('alien')]).toEqual([HORNET_EVERY, CHOIR_EVERY, HORNET_EVERY]);
    let tanks = 0;
    let choirs = 0;
    const seq: string[] = [];
    for (let i = 0; i < 32; i++) {
      const c = wantsHornet(tanks, choirs, fastEvery('crystal'));
      seq.push(c ? 'C' : 'G');
      tanks++;
      if (c) choirs++;
    }
    expect(choirs).toBe(4);
    expect(seq.slice(0, 8).join('')).toBe('GGGGGGGC');
  });

  it('HRN-5: the Hornet is the Motor Pool tank that does not crush, and it takes the place only of a tank the mix picked, never of a hero, artillery or anything else', () => {
    const pool = Object.keys(UNIT_DEFS).filter((k) => unitDef(k).builtAt === 'hum_factory');
    expect(hornetOf(pool)).toBe('hum_hornet');
    expect(unitDef('hum_hornet').crusher).toBeFalsy();
    expect(hornetOf(Object.keys(UNIT_DEFS).filter((k) => unitDef(k).builtAt === 'ali_pit'))).toBeNull();
    // The Shardborn Choir is a non-crushing tank since SHB-46, so the same rule picks it at the Geode Forge.
    expect(hornetOf(Object.keys(UNIT_DEFS).filter((k) => unitDef(k).builtAt === 'shb_forge'))).toBe('shb_choir');
    expect(hornetOr('hum_hornet', 'hum_tank')).toBe('hum_hornet');
    expect(hornetOr(null, 'hum_tank')).toBe('hum_tank');
    for (const k of ['hum_artillery', 'hum_paladin', 'hum_buggy', null]) expect(hornetOr('hum_hornet', k)).toBe(k);
  });

  it('AI-59: the fast attacker is the Aegis Hornet and the Shardborn Choir in the tank share, never a crusher; the Vrax have none in it, and the Glare Skimmer is their harass squad\'s (AI-57)', () => {
    const at = (b: string): string[] => Object.keys(UNIT_DEFS).filter((k) => unitDef(k).builtAt === b);
    expect([hornetOf(at('hum_factory')), hornetOf(at('shb_forge')), hornetOf(at('ali_pit'))]).toEqual(['hum_hornet', 'shb_choir', null]);
    for (const k of ['hum_hornet', 'shb_choir']) {
      expect(unitDef(k).crusher, k).toBeFalsy();
      expect(unitDef(k).role, k).toBe('tank');
    }
    expect([fastAttacker('human'), fastAttacker('crystal'), fastAttacker('alien')]).toEqual(['hum_hornet', 'shb_choir', 'ali_skimmer']);
    expect(fastAttackerOf(at('ali_pit'))).toBe('ali_skimmer');
  });

  /** Tank-role units its factories order over `rounds` decisions `every` ticks apart, with the bank refilled and the queues emptied each time. */
  function tanksOrdered(who: AI, rounds: number, every = 1): string[] {
    const g = base({ factories: 5, haulers: 9 });
    const out: string[] = [];
    for (let i = 0; i < rounds; i++) {
      g.state.players[0]!.credits = 20000;
      for (const b of g.state.buildings) if (b.owner === 0 && b.kind === 'hum_factory') b.queue.length = 0;
      for (const c of who.think(snapshot(g, 0))) {
        if (c.type === 'produce' && UNIT_DEFS[c.kind]?.role === 'tank' && !unitDef(c.kind).hero) out.push(c.kind);
        submit(g, c);
      }
      for (let t = 0; t < every; t++) tick(g);
    }
    return out;
  }

  it('HRN-5, AI-59: the Aegis AI trains Hornets at its factories on every difficulty and personality, about one tank in four; its stats count them', () => {
    const cases: [keyof typeof DIFFICULTIES, Personality][] = [...PERSONALITIES.map((p): [keyof typeof DIFFICULTIES, Personality] => ['hard', p]), ['medium', 'balanced'], ['easy', 'doomsday']];
    for (const [d, p] of cases) {
      // Raider's harass squad (AI-57) is trained ahead of the mix, and these rounds empty the queues before it stands, so it is off here.
      const who = new AI(0, 'human', DIFFICULTIES[d], MAP, 6, p, p === 'raider' ? { rules: { harassSquad: false } } : {});
      const tanks = tanksOrdered(who, 40, DIFFICULTIES[d].thinkEvery);
      const hornets = tanks.filter((k) => k === 'hum_hornet').length;
      const where = `${d} ${p}`;
      expect(tanks.length, where).toBeGreaterThanOrEqual(12);
      expect(new Set(tanks), where).toEqual(new Set(['hum_tank', 'hum_hornet']));
      expect(hornets / tanks.length, where).toBeCloseTo(1 / HORNET_EVERY, 1);
      expect(who.stats.hornets, where).toBe(hornets);
    }
  }, 120_000);

  it('HRN-5, AI-59: the steamroll opponent (HAR-5) and its tank-spam variant (HAR-7) train no Hornets', () => {
    for (const tuning of [STEAMROLL_TUNING, { ...STEAMROLL_TUNING, ...TANKSPAM }]) {
      const sr = new SteamrollAI(0, 'human', MAP, 6, tuning);
      const tanks = tanksOrdered(sr, 40);
      expect(tanks.length).toBeGreaterThan(5);
      expect(tanks.every((k) => k === 'hum_tank')).toBe(true);
      expect(sr.stats.hornets).toBe(0);
    }
  }, 60_000);
});
