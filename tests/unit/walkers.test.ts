import { describe, expect, it } from 'vitest';
import { AI, crushOrders, DEFAULT_RULES, DIFFICULTIES, MOSTLY_HEAVY, roleOf, walkerOf, walkerOr, walkerShare, wantsWalker, type Personality } from '../../src/ai/ai';
import { provenHarasser } from '../../src/ai/harass';
import { crusherOf } from '../../src/ai/steamroll';
import { buildingDef, canCrush, DAMAGE_PCT, trainableAt, UNIT_DEFS, unitDef } from '../../src/data/defs';
import { skirmishConfig } from '../../src/data/maps';
import { createGame, damageAgainst, FP, snapshot, submit, tick, type Command, type Game, type SimEvent, type UnitSpawn } from '../../src/sim';
import { queueRefusal } from '../../src/ui/feedback';
import { trainKinds } from '../../src/ui/production';
import { unitCards } from '../../src/ui/unitInfo';
import { factsHtml } from '../../src/ui/unitSheet';
import { aiRules } from '../matches/aiRules';
import { mean, open, rounds, type Army } from './battle';

const SEN = 'hum_sentinel';
const THR = 'ali_thresher';
const WALKERS = [SEN, THR];
const game = (units: UnitSpawn[], buildings: { owner: number; kind: string; tx: number; ty: number }[] = []): Game => createGame({ seed: 1, map: open(30, 30), units, buildings });
const run = (g: Game, n: number, each?: (e: SimEvent) => void): void => {
  for (let i = 0; i < n; i++) {
    tick(g);
    if (each) for (const e of g.state.events) each(e);
  }
};
const unitAt = (g: Game, kind: string, owner = 0) => g.state.units.find((u) => u.kind === kind && u.owner === owner)!;
const moveTo = (g: Game, owner: number, kind: string, tx: number, ty: number): void => {
  submit(g, { type: 'move', player: owner, units: [unitAt(g, kind, owner).id], x: tx * FP + FP / 2, y: ty * FP + FP / 2 });
};

describe('the walkers in the data', () => {
  it('WLK-1: the Sentinel: an Aegis tier 3 walker from the Motor Pool once a Tech Lab stands, not a hero, heavy, over two Bulwark Tanks of health and cheaper than the hero, a ground-only rail cannon at range 8', () => {
    const d = unitDef(SEN);
    expect(d).toMatchObject({ faction: 'human', name: 'Sentinel', builtAt: 'hum_factory', requires: ['hum_lab'], armor: 'heavy', speed: 27, cost: 1500, buildTime: 700, vision: 8, role: 'walker', walker: true });
    expect(d.hp).toBe(1250);
    expect(d.hp).toBeGreaterThanOrEqual(2 * unitDef('hum_tank').hp);
    expect(d.cost).toBeLessThan(unitDef('hum_paladin').cost);
    expect(d.hero).toBeFalsy();
    expect(d.regen).toBeUndefined();
    expect(d.repair).toBeUndefined();
    expect(d.weapon).toMatchObject({ damage: 110, cooldown: 50, range: 8, type: 'rail', antiAir: false, antiGround: true });
    // Tier 3, like the Hammer Artillery.
    expect(d.requires).toEqual(unitDef('hum_artillery').requires);
    expect(trainableAt('hum_factory')).toContain(SEN);
  });

  it('WLK-2: the Thresher: a Vrax tier 3 walker from the Brood Pit once an Evolution Chamber stands, not a hero, heavy, regenerating, cheaper than the hero, a ground-only rail spine at range 8', () => {
    const d = unitDef(THR);
    expect(d).toMatchObject({ faction: 'alien', name: 'Thresher', builtAt: 'ali_pit', requires: ['ali_evolver'], armor: 'heavy', regen: 2, speed: 27, cost: 1500, buildTime: 700, vision: 8, role: 'walker', walker: true });
    expect(d.hp).toBe(1200);
    expect(d.hp).toBeGreaterThanOrEqual(2 * unitDef('hum_tank').hp);
    expect(d.cost).toBeLessThan(unitDef('ali_strider').cost);
    expect(d.hero).toBeFalsy();
    expect(d.weapon).toMatchObject({ damage: 110, cooldown: 50, range: 8, type: 'rail', antiAir: false, antiGround: true });
    expect(d.requires).toEqual(unitDef('ali_lobber').requires);
    expect(trainableAt('ali_pit')).toContain(THR);
  });

  it('WLK-3: rail does 140% to heavy armour, 60% to light, 80% to structures and nothing to aircraft; no flight time, no splash, direct fire', () => {
    expect(DAMAGE_PCT.rail).toEqual({ heavy: 140, light: 60, structure: 80, air: 0 });
    for (const k of WALKERS) {
      const w = unitDef(k).weapon!;
      expect(w.flight ?? 0, k).toBe(0);
      expect(w.splash ?? 0, k).toBe(0);
      expect(w.indirect ?? false, k).toBe(false);
      expect(damageAgainst(w, 'heavy')).toBe(Math.floor((w.damage * 140) / 100));
      expect(damageAgainst(w, 'air')).toBe(0);
    }
  });
});

describe('the walkers in the simulation', () => {
  it('WLK-3: a rail shot hits its target at once for its heavy damage and nothing else near it', () => {
    const g = game([
      { owner: 0, kind: SEN, tx: 5, ty: 10 },
      { owner: 1, kind: 'ali_brute', tx: 12, ty: 10 },
      { owner: 1, kind: 'ali_brute', tx: 12, ty: 11 },
    ]);
    const sen = unitAt(g, SEN);
    const [a, b] = g.state.units.filter((u) => u.owner === 1);
    const hp0 = [a!.hp, b!.hp];
    let shots = 0;
    for (let i = 0; i < 60 && shots === 0; i++) {
      for (const u of [a!, b!]) {
        u.path = [];
        u.target = -1;
        u.mode = 'idle';
      }
      sen.path = [];
      tick(g);
      for (const e of g.state.events) if (e.t === 'shot' && e.src === sen.id) shots++;
    }
    expect(shots).toBe(1);
    // The damage lands on the tick of the shot: one target, the full heavy damage (regeneration aside), no splash.
    const lost = [hp0[0]! - a!.hp, hp0[1]! - b!.hp].sort((x, y) => y - x);
    expect(lost[0]).toBeGreaterThanOrEqual(damageAgainst(unitDef(SEN).weapon!, 'heavy') - 2);
    expect(lost[1]).toBeLessThanOrEqual(0);
    expect(g.state.projectiles).toHaveLength(0);
  });

  // Owner's round 14 (WLK-18, spec 043): walkers fire over buildings, so a building between no longer blocks the rail.
  it('WLK-3, WLK-18: a building between a walker and its target no longer blocks the rail (CMB-14 as amended)', () => {
    const shotsAt = (wall: boolean): number => {
      const g = game([
        { owner: 0, kind: SEN, tx: 5, ty: 10 },
        { owner: 1, kind: 'ali_gorger', tx: 11, ty: 10 },
      ], wall ? [{ owner: 0, kind: 'hum_reactor', tx: 7, ty: 9 }] : []);
      let n = 0;
      run(g, 60, (e) => {
        if (e.t === 'shot' && e.owner === 0) n++;
      });
      return n;
    };
    expect(shotsAt(false)).toBeGreaterThan(0);
    expect(shotsAt(true)).toBeGreaterThan(0);
  });

  it('WLK-4, WLK-16: a walker crushes every enemy ground unit but heroes and other walkers, heavy infantry included; a hero crushes walkers; tanks still crush only squads', () => {
    const ground = Object.keys(UNIT_DEFS).filter((k) => !unitDef(k).air);
    for (const w of WALKERS)
      for (const v of ground) {
        if (unitDef(v).faction === unitDef(w).faction) continue;
        expect(canCrush(w, v), `${w} ${v}`).toBe(!unitDef(v).hero && !unitDef(v).walker);
      }
    expect(canCrush(SEN, THR)).toBe(false);
    expect(canCrush(THR, SEN)).toBe(false);
    expect(canCrush('hum_paladin', THR)).toBe(true);
    expect(canCrush('ali_strider', SEN)).toBe(true);
    expect(canCrush('hum_tank', THR)).toBe(false);
    expect(canCrush('ali_brute', SEN)).toBe(false);
  });

  it('WLK-4: a moving Sentinel runs over a Brute in its path, and a moving Thresher over a Bulwark Tank, killing it at once', () => {
    for (const [w, victim] of [
      [SEN, 'ali_brute'],
      [THR, 'hum_tank'],
    ] as const) {
      const g = game([
        { owner: 0, kind: w, tx: 5, ty: 10 },
        { owner: 1, kind: victim, tx: 9, ty: 10 },
      ]);
      const v = unitAt(g, victim, 1);
      moveTo(g, 0, w, 14, 10);
      const crushed: SimEvent[] = [];
      run(g, 200, (e) => {
        if (e.t === 'die' && e.crushed) crushed.push(e);
      });
      expect(crushed, w).toHaveLength(1);
      expect(crushed[0]).toMatchObject({ id: v.id, kind: victim, crushed: true });
    }
  });

  it('WLK-4: a walker standing still crushes nothing, and does not crush the other walker it drives into', () => {
    const still = game([
      { owner: 0, kind: SEN, tx: 10, ty: 10 },
      { owner: 1, kind: 'ali_skitter', tx: 10, ty: 10 },
    ]);
    let n = 0;
    run(still, 40, (e) => {
      if (e.t === 'die' && e.crushed) n++;
    });
    expect(n).toBe(0);
    const pair = game([
      { owner: 0, kind: SEN, tx: 5, ty: 10 },
      { owner: 1, kind: THR, tx: 9, ty: 10 },
    ]);
    moveTo(pair, 0, SEN, 14, 10);
    let m = 0;
    run(pair, 120, (e) => {
      if (e.t === 'die' && e.crushed) m++;
    });
    expect(m).toBe(0);
  });

  it('WLK-4, BAL-5: the AI crush orders drive a healthy walker through a nearby enemy tank, never through a walker or a hero', () => {
    const g = game([
      { owner: 0, kind: SEN, tx: 5, ty: 10 },
      { owner: 1, kind: 'ali_brute', tx: 9, ty: 10 },
      { owner: 1, kind: THR, tx: 5, ty: 14 },
      { owner: 1, kind: 'ali_strider', tx: 3, ty: 10 },
    ]);
    const s = snapshot(g, 0);
    const own = s.units.filter((u) => u.owner === 0);
    const orders = crushOrders(0, own, s.units.filter((u) => u.owner !== 0), 30, 30);
    expect(orders).toHaveLength(1);
    const o = orders[0] as Extract<Command, { type: 'move' }>;
    expect(o.type).toBe('move');
    // Through the Brute and a little past it (east), not toward the Thresher or the hero.
    expect(o.x).toBeGreaterThan(9 * FP + FP / 2);
    // The steamroll opponent's crusher stays its tank (HAR-5).
    expect(crusherOf('human')).toBe('hum_tank');
    expect(crusherOf('alien')).toBe('ali_brute');
  });

  it('WLK-5: a walker fires on the move, as the Skimmer does, and turns at once: it is no slow turner', () => {
    for (const w of WALKERS) {
      expect(unitDef(w).firesMoving, w).toBe(true);
      expect(unitDef(w).turnRate, w).toBeUndefined();
      const g = game([
        { owner: 0, kind: w, tx: 3, ty: 4 },
        { owner: 1, kind: 'hum_artillery', tx: 10, ty: 9 },
        { owner: 1, kind: 'ali_lobber', tx: 11, ty: 9 },
      ]);
      const u = unitAt(g, w);
      const x0 = u.x;
      submit(g, { type: 'move', player: 0, units: [u.id], x: 24 * FP + FP / 2, y: 4 * FP + FP / 2 });
      let shots = 0;
      run(g, 100, (e) => {
        if (e.t === 'shot' && e.owner === 0) shots++;
      });
      expect(shots, w).toBeGreaterThan(0);
      expect(unitAt(g, w).x, w).toBeGreaterThan(x0 + 5 * FP);
    }
  });
});

describe('walker balance (WLK-6)', () => {
  // As ROS-3's mixed armies: rifle infantry, anti-armour infantry and tanks or Brutes.
  const humanMixed: Army = { hum_tank: 3, hum_rocketeer: 4, hum_rifleman: 6 };
  const alienMixed: Army = { ali_brute: 3, ali_spitter: 4, ali_skitter: 8 };
  // Equal cost: one and two walkers' worth, both sides giving the AI's crush orders.
  const budgets = [unitDef(SEN).cost, 2 * unitDef(SEN).cost];
  const margin = (a: Army, b: Army): number => mean(rounds(a, b, true, budgets), 'margin');

  it('WLK-6: (a) a walker army beats the other faction\'s mixed pre-tech army by at least 25% of the army\'s value', () => {
    expect(unitDef(SEN).cost).toBe(unitDef(THR).cost);
    expect(margin({ [SEN]: 1 }, alienMixed)).toBeGreaterThanOrEqual(25);
    expect(margin({ [THR]: 1 }, humanMixed)).toBeGreaterThanOrEqual(25);
  }, 120_000);

  it('WLK-6: (b) the other faction\'s pure anti-armour infantry beats a walker army: Rocketeers against Threshers, Spitters against Sentinels', () => {
    expect(margin({ hum_rocketeer: 1 }, { [THR]: 1 })).toBeGreaterThan(0);
    expect(margin({ ali_spitter: 1 }, { [SEN]: 1 })).toBeGreaterThan(0);
  }, 120_000);

  it('WLK-6, ROS-3: (c) Sentinels against Threshers end within 20% of even', () => {
    expect(Math.abs(margin({ [SEN]: 1 }, { [THR]: 1 }))).toBeLessThan(20);
  }, 120_000);
});

describe('the AI trains walkers (WLK-7)', () => {
  it('WLK-7: a walker has its own AI role; the walker share is a third, a half against armour; Doomsday a half and two thirds; Raider a fifth and a third; a walker due comes ahead of the mix, artillery too', () => {
    expect(roleOf(unitDef(SEN))).toBe('walker');
    expect(roleOf(unitDef(THR))).toBe('walker');
    expect(walkerOf(trainableAt('hum_factory'))).toBe(SEN);
    expect(walkerOf(trainableAt('ali_pit'))).toBe(THR);
    expect(walkerOf(trainableAt('hum_barracks'))).toBeNull();
    expect(walkerShare('balanced', false)).toBeCloseTo(1 / 3);
    expect(walkerShare('balanced', true)).toBeCloseTo(1 / 2);
    expect(walkerShare('doomsday', false)).toBeCloseTo(1 / 2);
    expect(walkerShare('doomsday', true)).toBeCloseTo(2 / 3);
    expect(walkerShare('raider', false)).toBeCloseTo(1 / 5);
    expect(walkerShare('raider', true)).toBeCloseTo(1 / 3);
    expect(MOSTLY_HEAVY).toBe(0.5);
    // The first combat unit from the factory is a walker; then walkers keep about their share of the value.
    const c = unitDef(SEN).cost;
    expect(wantsWalker(0, 0, 1 / 3, SEN)).toBe(true);
    expect(wantsWalker(c, c, 1 / 3, SEN)).toBe(false);
    expect(wantsWalker(c, 4 * c, 1 / 3, SEN)).toBe(true);
    // A walker that is due comes ahead of the whole mix, artillery the mix wants too (the artillery floor still comes first).
    expect(walkerOr(SEN, null, 'hum_artillery')).toBe(SEN);
    expect(walkerOr(SEN, null, 'hum_tank')).toBe(SEN);
    expect(walkerOr(THR, 'ali_skimmer', 'ali_lobber')).toBe(THR);
    expect(walkerOr(null, null, 'hum_artillery')).toBe('hum_artillery');
    expect(walkerOr(null, 'ali_skimmer', 'ali_lobber')).toBe('ali_lobber');
    expect(walkerOr(null, 'ali_skimmer', 'ali_brute')).toBe('ali_skimmer');
    // While artillery is under a fifth of the army's value, artillery the mix wants comes ahead of a due walker (AI-19).
    expect(DEFAULT_RULES.walkerArt).toBe(0.2);
    expect(walkerOr(SEN, null, 'hum_artillery', true)).toBe('hum_artillery');
    expect(walkerOr(SEN, null, 'hum_tank', true)).toBe(SEN);
    expect(walkerOr(THR, 'ali_skimmer', 'ali_lobber', true)).toBe('ali_lobber');
  });

  it('WLK-15: each Vrax building takes as long to build as its Aegis counterpart; the Vrax keep their cheaper buildings and faster Gorger', () => {
    const pairs: [string, string][] = [['ali_generator', 'hum_reactor'], ['ali_extractor', 'hum_refinery'], ['ali_nest', 'hum_barracks'], ['ali_pit', 'hum_factory']];
    for (const [v, a] of pairs) {
      expect(buildingDef(v).buildTime, v).toBe(buildingDef(a).buildTime);
      expect(buildingDef(v).cost, v).toBe(buildingDef(a).cost - 50);
    }
    expect(unitDef('ali_gorger').speed).toBeGreaterThan(unitDef('hum_hauler').speed);
  });

  it('WLK-7, HAR-6: the AI rule `walkers` is on by default and can be switched off for measurement', () => {
    expect(DEFAULT_RULES.walkers).toBe(true);
    expect(aiRules('walkers:0')).toEqual({ walkers: false });
  });

  it('WLK-7, AI-45: a walker army fires on the move but is no proven harasser by that alone; Skimmers still are', () => {
    const at = (kind: string, id: number) => ({ id, kind, hp: unitDef(kind).hp, x: 10 * FP, y: 10 * FP });
    expect(provenHarasser([at(SEN, 1), at(SEN, 2)], () => false)).toBe(false);
    expect(provenHarasser([at('ali_skimmer', 1), at('ali_skimmer', 2)], () => false)).toBe(true);
  });

  /** A built-up base with its lab for `faction` (player 0) on seed 6, with enemies `foes` in sight of it. */
  function base(faction: 'human' | 'alien', foes: string[]): Game {
    const cfg = skirmishConfig(6, { factions: [faction, faction === 'human' ? 'alien' : 'human'] });
    const spots = [...Array(24)].map((_, i) => ({ tx: 16 + (i % 6) * 4, ty: 4 + Math.floor(i / 6) * 4 }));
    let next = 0;
    const put = (kind: string, n: number) => [...Array(n)].map(() => ({ owner: 0, kind, ...spots[next++]! }));
    const k =
      faction === 'human'
        ? { hq: 'hum_hq', power: 'hum_reactor', ref: 'hum_refinery', bar: 'hum_barracks', fac: 'hum_factory', lab: 'hum_lab', hauler: 'hum_hauler', army: ['hum_buggy', 'hum_tank', 'hum_tank', 'hum_rifleman', 'hum_rocketeer'] }
        : { hq: 'ali_hq', power: 'ali_generator', ref: 'ali_extractor', bar: 'ali_nest', fac: 'ali_pit', lab: 'ali_evolver', hauler: 'ali_gorger', army: ['ali_stalker', 'ali_brute', 'ali_brute', 'ali_skitter', 'ali_spitter'] };
    const buildings = [...cfg.buildings!.filter((b) => b.owner !== 0), { owner: 0, kind: k.hq, tx: 10, ty: 10 }, ...put(k.power, 8), ...put(k.ref, 3), ...put(k.bar, 2), ...put(k.fac, 2), ...put(k.lab, 1)];
    const units = [
      ...(cfg.units ?? []).filter((u) => u.owner !== 0),
      ...[...Array(8)].map((_, i) => ({ owner: 0, kind: k.hauler, tx: 12 + i, ty: 16 })),
      ...k.army.map((kind, i) => ({ owner: 0, kind, tx: 22 + i, ty: 20 })),
      ...foes.map((kind, i) => ({ owner: 1, kind, tx: 22 + (i % 5), ty: 24 + Math.floor(i / 5) })),
    ];
    const g = createGame({ ...cfg, players: [{ faction, credits: 20000 }, cfg.players![1]!], buildings, units });
    g.state.tick = 7000;
    return g;
  }

  /** Every combat unit kind it orders over some decisions, with the bank refilled each time. */
  function orders(faction: 'human' | 'alien', foes: string[], difficulty: keyof typeof DIFFICULTIES, personality: Personality, rules = {}): string[] {
    const g = base(faction, foes);
    const ai = new AI(0, faction, DIFFICULTIES[difficulty], g.state.cfg.map, 6, personality, { rules });
    const out: string[] = [];
    for (let i = 0; i < 400; i++) {
      g.state.players[0]!.credits = 20000;
      for (const c of ai.think(snapshot(g, 0))) {
        if (c.type === 'produce' && UNIT_DEFS[c.kind] && unitDef(c.kind).weapon && unitDef(c.kind).capacity === undefined) out.push(c.kind);
        submit(g, c as Command);
      }
      for (const u of g.state.units) if (u.owner === 1) u.path = [];
      tick(g);
    }
    return out;
  }
  const walkerValueShare = (kinds: string[]): number => {
    const v = (f: (k: string) => boolean): number => kinds.filter(f).reduce((s, k) => s + unitDef(k).cost, 0);
    return v((k) => !!unitDef(k).walker) / v(() => true);
  };

  it('WLK-7: once its lab stands every AI keeps about its share of the army value it orders in walkers, at every difficulty, each faction', () => {
    const mixed = ['hum_rifleman', 'hum_rifleman', 'hum_rocketeer', 'hum_rocketeer', 'hum_buggy'];
    const alienMixed = ['ali_skitter', 'ali_skitter', 'ali_spitter', 'ali_spitter', 'ali_stalker'];
    for (const faction of ['human', 'alien'] as const)
      for (const difficulty of ['easy', 'hard'] as const)
        for (const personality of ['balanced', 'raider', 'doomsday'] as const) {
          const o = orders(faction, faction === 'human' ? alienMixed : mixed, difficulty, personality);
          const share = walkerValueShare(o);
          const want = walkerShare(personality, false);
          // Its starting army is counted too, so of what it orders the walkers' share runs a little over the target.
          expect(share, `${faction} ${difficulty} ${personality}: ${o.join(',')}`).toBeGreaterThan(want - 0.05);
          expect(share, `${faction} ${difficulty} ${personality}: ${o.join(',')}`).toBeLessThan(want + 0.15);
        }
  }, 120_000);

  it('WLK-7: against an armour-heavy enemy the walker share rises', () => {
    const armour = ['hum_tank', 'hum_tank', 'hum_tank', 'hum_tank', 'hum_rifleman'];
    const plain = ['hum_rifleman', 'hum_rifleman', 'hum_rocketeer', 'hum_rocketeer', 'hum_buggy'];
    expect(walkerValueShare(orders('alien', armour, 'hard', 'balanced'))).toBeGreaterThan(walkerValueShare(orders('alien', plain, 'hard', 'balanced')));
  }, 60_000);

  it('WLK-7, HAR-6: with the rule `walkers` off it trains none', () => {
    for (const faction of ['human', 'alien'] as const) expect(orders(faction, [], 'hard', 'balanced', { walkers: false }).filter((k) => unitDef(k).walker)).toEqual([]);
  }, 60_000);

  it('WLK-7: without its lab it trains no walkers', () => {
    const g = base('human', []);
    g.state.buildings = g.state.buildings.filter((b) => b.kind !== 'hum_lab');
    const ai = new AI(0, 'human', DIFFICULTIES.hard, g.state.cfg.map, 6, 'balanced');
    for (let i = 0; i < 100; i++) {
      g.state.players[0]!.credits = 20000;
      for (const c of ai.think(snapshot(g, 0))) {
        expect(c.type === 'produce' && c.kind === SEN).toBe(false);
        // Keep the lab unbuilt: drop any structure it orders.
        if (c.type !== 'produce' || UNIT_DEFS[c.kind]) submit(g, c as Command);
      }
      tick(g);
    }
  }, 60_000);
});

describe('walkers on the unit sheet and the build sidebar (WLK-13)', () => {
  const card = (faction: 'human' | 'alien', name: string) => unitCards(faction).find((c) => c.name === name)!;

  it('WLK-13: the unit sheet calls a walker Anti-armour, Very tough, Slow, Long range, ground only, a crusher of smaller vehicles; the Thresher regenerates', () => {
    for (const [faction, name, regen] of [
      ['human', 'Sentinel', false],
      ['alien', 'Thresher', true],
    ] as const) {
      const c = card(faction, name);
      expect(c, name).toMatchObject({ role: 'Anti-armour', toughness: 'Very tough', speed: 'Slow', range: 'Long', hitsAir: false, regenerates: regen, canAttack: true, crushes: 'All infantry and smaller vehicles (not heroes or other walkers)' });
      expect(factsHtml(c)).toContain('<b>Crushes:</b> All infantry and smaller vehicles');
      expect(factsHtml(c)).toContain('Ground only');
    }
    // Other crushers say what they crush; units that crush nothing say nothing.
    expect(card('human', 'Bulwark Tank').crushes).toBe('Infantry squads (not heavy infantry)');
    expect(card('human', 'Paladin').crushes).toBe('Every ground unit but a hero');
    expect(card('alien', 'Glare Skimmer').crushes).toBeNull();
    expect(factsHtml(card('alien', 'Glare Skimmer'))).not.toContain('Crushes');
  });

  // The rail does half to infantry squads (WLK-17), 70% to heavy infantry: since round 14 the sheet counts that (HVY-9), so
  // the heavy infantry is no longer listed, and is listed among what the walker is weak against.
  it('WLK-13, HVY-9: strong against tanks (heavy armour), weak against the anti-armour infantry', () => {
    expect(card('human', 'Sentinel').strong).toEqual([{ armour: 'Heavy', units: ['Gorger', 'Brute', 'Lobber', 'Glare Skimmer', 'Thresher', 'Dreadstrider'] }]);
    expect(card('alien', 'Thresher').strong).toEqual([{ armour: 'Heavy', units: ['Shard Hauler', 'Bulwark Tank', 'Hammer Artillery', 'Sentinel', 'Paladin'] }]);
    expect(card('human', 'Sentinel').weak).toContain('Carapace');
    expect(card('alien', 'Thresher').weak).toContain('Bastion');
    expect(card('human', 'Sentinel').weak).toContain('Spitter');
    expect(card('alien', 'Thresher').weak).toContain('Rocketeer');
    expect(card('human', 'Sentinel').weak).not.toContain('Brute');
  });

  it('WLK-13: the build sidebar offers each walker at its producer, locked with the lab named until the lab stands', () => {
    expect(queueRefusal(SEN, ['hum_hq', 'hum_factory'], 20000, true)).toBe('Requires Tech Lab');
    expect(queueRefusal(SEN, ['hum_hq', 'hum_factory', 'hum_lab'], 20000, true)).toBeNull();
    expect(queueRefusal(THR, ['ali_hq', 'ali_pit'], 20000, true)).toBe('Requires Evolution Chamber');
    expect(queueRefusal(THR, ['ali_hq', 'ali_pit', 'ali_evolver'], 20000, true)).toBeNull();
    // Any number may be had: a second is not refused as a hero would be.
    expect(queueRefusal(THR, ['ali_hq', 'ali_pit', 'ali_evolver'], 20000, true, false)).toBeNull();
  });
});

describe('the hero comes last in the unit lists (WLK-14)', () => {
  it('WLK-14: in the main-menu Units list and the build sidebar the walker comes before the hero, and the hero is the last unit of each faction', () => {
    for (const [faction, walker, hero] of [['human', SEN, 'hum_paladin'], ['alien', THR, 'ali_strider']] as const) {
      const sheet = unitCards(faction).map((c) => c.kind);
      const sidebar = trainKinds(faction);
      for (const list of [sheet, sidebar]) {
        expect(list.at(-1), faction).toBe(hero);
        expect(list.filter((k) => unitDef(k).hero), faction).toEqual([hero]);
        expect(list.indexOf(walker), faction).toBe(list.length - 2);
      }
      // The sheet and the sidebar share one order since INF-9 (round 13).
      expect([...sidebar].sort()).toEqual([...sheet].sort());
    }
  });
});
