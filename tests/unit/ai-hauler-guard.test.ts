import { describe, expect, it } from 'vitest';
import { AI, DIFFICULTIES, GUARD_LEASH, GUARD_RATIO, GUARD_RETURN, HAULER_FLEE_MAX, HAULER_SAFE, type AiRules } from '../../src/ai/ai';
import { counterCandidates, counterFloor, counterPick, COUNTER_MAX } from '../../src/ai/counter';
import { buildingDef, unitDef, type Faction } from '../../src/data/defs';
import { skirmishConfig } from '../../src/data/maps';
import { createGame, FP, snapshot, submit, tick, type BuildingSnap, type Command, type Game } from '../../src/sim';

/**
 * Raiders on its haulers (AI-52) and the counter to them (AI-53). Decided from a small human base on seed 6 (headquarters
 * at 10,10, the enemy's at 83,83 on a 96 by 96 map), its army standing at its staging point (about 19 to 21 tiles out
 * along the diagonal), and a hauler out at (40,12), more than 16 tiles from its buildings, so the base defence (AI-7,
 * AI-49) is not called. A big enemy army it has seen far off in the fog keeps it from attacking. Raiders are added to its
 * snapshot ("sightings") beside the hauler, which is hurt by hand.
 */

const LONG = 60_000;
const CFG = skirmishConfig(6, { factions: ['human', 'alien'] });
const MAP = CFG.map;
const HQ = { tx: 10, ty: 10 };
const FAR = { tx: 40, ty: 12 };

const atStage = (i: number): [number, number] => [19 + (i % 3), 19 + Math.floor(i / 3)];

function base(army: string[], credits = 0): Game {
  const own = (kind: string, [tx, ty]: [number, number]) => ({ owner: 0, kind, tx, ty });
  const buildings = [
    ...CFG.buildings!.filter((b) => b.owner !== 0),
    { owner: 0, kind: 'hum_hq', ...HQ },
    own('hum_reactor', [10, 14]),
    own('hum_refinery', [14, 10]),
    own('hum_barracks', [2, 8]),
    own('hum_factory', [14, 6]),
  ];
  const units = [
    ...(CFG.units ?? []).filter((u) => u.owner !== 0),
    ...army.map((kind, i) => ({ owner: 0, kind, tx: atStage(i)[0], ty: atStage(i)[1] })),
    { owner: 0, kind: 'hum_hauler', ...FAR },
  ];
  const g = createGame({ ...CFG, players: [{ faction: 'human', credits }, CFG.players![1]!], buildings, units });
  g.state.tick = 3000;
  return g;
}

/** AI-52's detachment is measured without AI-60's chase, which takes over raiders that fired at its haulers (ai-chase.test.ts). */
const ai = (rules?: Partial<AiRules>): AI => new AI(0, 'human', DIFFICULTIES.hard, MAP, 6, 'balanced', { rules: { chase: false, ...rules }, standingScout: false });
const many = (kind: string, n: number): string[] => [...Array(n)].map(() => kind);

interface Foe {
  kind: string;
  tx: number;
  ty: number;
}
type Sight = Foe[] | ((g: Game) => Foe[]);

const enemyHq = (g: Game): BuildingSnap[] => {
  const b = g.state.buildings.find((x) => x.owner === 1 && buildingDef(x.kind).hq);
  if (!b) return [];
  return [{ id: b.id, owner: 1, kind: b.kind, tx: b.tx, ty: b.ty, hp: b.hp, queue: [], repairing: false, rally: null, charge: 0 }];
};

function run(g: Game, who: AI, ticks: number, sight: Sight = []): Command[] {
  const log: Command[] = [];
  for (let i = 0; i < ticks; i++) {
    if (g.state.tick % who.diff.thinkEvery === 0) {
      const s = snapshot(g, 0);
      const foes = typeof sight === 'function' ? sight(g) : sight;
      s.units.push(...foes.map((f, j) => ({ id: 900000 + j, owner: 1, kind: f.kind, x: f.tx * FP + FP / 2, y: f.ty * FP + FP / 2, hp: unitDef(f.kind).hp, dest: null, load: 0, rank: 0, target: -1 })));
      if (!s.buildings.some((b) => b.owner === 1) && s.ghosts.length === 0) s.ghosts.push(...enemyHq(g));
      const cmds = who.think(s);
      for (const c of cmds) submit(g, c);
      log.push(...cmds);
    }
    tick(g);
  }
  return log;
}

/** A big enemy army seen far off in the fog: it keeps the AI from setting out on a wave. */
const FOG: Foe[] = [...Array(8)].map((_, i) => ({ kind: 'ali_brute', tx: 70 + (i % 4), ty: 40 + Math.floor(i / 4) }));
const with_ = (raiders: Foe[]): Foe[] => [...raiders, ...FOG];

const tile = (v: number): number => v / FP;
const hauler = (g: Game) => g.state.units.find((u) => u.owner === 0 && u.kind === 'hum_hauler')!;
const armyIds = (g: Game): number[] => g.state.units.filter((u) => u.owner === 0 && unitDef(u.kind).weapon).map((u) => u.id);
const orders = (log: readonly Command[], type: 'move' | 'attackmove', ids: readonly number[]) =>
  log.filter((c): c is Extract<Command, { type: 'move' | 'attackmove' }> => c.type === type && ids.every((id) => c.units.includes(id)));
const ordered = (log: readonly Command[]): Set<number> => new Set(log.flatMap((c) => (c.type === 'move' || c.type === 'attackmove' ? c.units : [])));

/** Two Skitterer squads beside the hauler, wherever it is now. */
const skitters = (dx = 2) => (g: Game): Foe[] => {
  const h = hauler(g);
  return with_([
    { kind: 'ali_skitter', tx: Math.floor(tile(h.x)) + dx, ty: Math.floor(tile(h.y)) },
    { kind: 'ali_skitter', tx: Math.floor(tile(h.x)) + dx, ty: Math.floor(tile(h.y)) + 1 },
  ]);
};

/** The hauler stops where it is, as one mining there would stand, rather than drive off to the field its economy chose. */
const idle = (g: Game): void => {
  submit(g, { type: 'stop', player: 0, units: [hauler(g).id] });
  tick(g);
};

const ARMY = [...many('hum_rifleman', 6), ...many('hum_rocketeer', 4), ...many('hum_tank', 3), 'hum_buggy'];

/** A base whose far hauler has just been hit by two Skitterer squads: one quiet decision, then the hit. */
function raided(rules?: Partial<AiRules>): { g: Game; who: AI; ids: number[]; log: Command[] } {
  const g = base(ARMY);
  const who = ai(rules);
  run(g, who, 8, FOG);
  expect(who.stats.waves).toBe(0);
  idle(g);
  hauler(g).hp -= 30;
  const log = run(g, who, 8, skitters());
  return { g, who, ids: armyIds(g), log };
}

describe('raiders on its haulers draw a leashed detachment (AI-52)', () => {
  it('AI-52: Skitterers hitting a hauler far from its base draw a detachment worth twice them, the rest of the army stays put', () => {
    const { g, who, ids, log } = raided();
    const raid = who.raidState!;
    expect(raid).not.toBeNull();
    const sent = raid.guards;
    expect(sent.length).toBeGreaterThan(0);
    const worth = sent.reduce((s, id) => s + unitDef(g.state.units.find((u) => u.id === id)!.kind).cost, 0);
    expect(worth).toBeGreaterThanOrEqual(GUARD_RATIO * 2 * unitDef('ali_skitter').cost);
    expect(sent.length).toBeLessThan(ids.length / 2);
    // The detachment attack-moves at the raiders, within its leash of where the hauler was hit.
    const go = orders(log, 'attackmove', sent)[0]!;
    expect(go).toBeDefined();
    expect(Math.hypot(tile(go.x) - raid.at.x, tile(go.y) - raid.at.y)).toBeLessThanOrEqual(GUARD_LEASH + 1);
    // No other unit of its army was ordered.
    const moved = ordered(log);
    expect(ids.filter((id) => moved.has(id) && !sent.includes(id))).toEqual([]);
    expect(who.stats.haulerGuards).toBe(1);
    expect(who.raiderKinds).toContain('ali_skitter');
  }, LONG);

  it('AI-52: the endangered hauler moves away from the raiders, somewhere at least HAULER_SAFE tiles from them', () => {
    const { g, who, log } = raided();
    const h = hauler(g);
    expect(who.raidState!.fled).toContain(h.id);
    const away = log.filter((c): c is Extract<Command, { type: 'move' | 'harvest' }> => (c.type === 'move' || c.type === 'harvest') && c.units.includes(h.id));
    expect(away.length).toBeGreaterThan(0);
    const raiders = skitters()(g).slice(0, 2);
    const to = away[away.length - 1]!;
    for (const r of raiders) expect(Math.hypot(tile(to.x) - (r.tx + 0.5), tile(to.y) - (r.ty + 0.5))).toBeGreaterThanOrEqual(HAULER_SAFE - 3);
    expect(who.stats.haulerFlights).toBeGreaterThan(0);
  }, LONG);

  it('AI-52: a hauler runs only while threatened: once the raider has gone it goes straight back to work, not when the raid is over', () => {
    const { g, who } = raided();
    const id = hauler(g).id;
    expect(who.fledHaulers).toContain(id);
    // The raiders are gone: at its next decisions the hauler is let go and sent back to harvest.
    const log = run(g, who, 24, FOG);
    expect(who.fledHaulers).not.toContain(id);
    expect(log.some((c) => c.type === 'harvest' && c.units.includes(id))).toBe(true);
  }, LONG);

  it('AI-52: a hauler runs for HAULER_FLEE_MAX ticks at most, even with a raider still lingering where it was hit', () => {
    const { g, who } = raided();
    const id = hauler(g).id;
    const stay = skitters()(g).slice(0, 1);
    // One Skitterer stays where the raid was, hitting nothing more.
    run(g, who, HAULER_FLEE_MAX - 40, () => with_(stay));
    expect(who.fledHaulers).toContain(id);
    run(g, who, 60, () => with_(stay));
    expect(who.fledHaulers).not.toContain(id);
  }, LONG);

  it('AI-52: it does not chase beyond the leash: raiders past it are attack-moved at only up to the leash, and a straying guard is called back', () => {
    const { g, who } = raided();
    const raid = who.raidState!;
    // The raiders step back to GUARD_LEASH + 3 tiles from where the hauler was hit, still in view of it.
    const back = (): Foe[] => with_([{ kind: 'ali_skitter', tx: Math.floor(raid.at.x) + GUARD_LEASH + 3, ty: Math.floor(raid.at.y) }]);
    const log = run(g, who, 48, back);
    const go = orders(log, 'attackmove', who.raidState!.guards);
    expect(go.length).toBeGreaterThan(0);
    for (const o of go) expect(Math.hypot(tile(o.x) - raid.at.x, tile(o.y) - raid.at.y)).toBeLessThanOrEqual(GUARD_LEASH + 1);
    // One guard has chased off GUARD_LEASH + 6 tiles past where the hauler was hit and stands there: it is called back with a plain move.
    const id = who.raidState!.guards[0]!;
    const u = g.state.units.find((x) => x.id === id)!;
    u.x = Math.floor((raid.at.x + GUARD_LEASH + 6) * FP);
    u.y = Math.floor(raid.at.y * FP);
    u.goal = -1;
    u.path.length = 0;
    u.mode = 'idle';
    u.amove = -1;
    const recall = orders(run(g, who, 8, back), 'move', [id]);
    expect(recall.length).toBe(1);
    expect(Math.hypot(tile(recall[0]!.x) - raid.at.x, tile(recall[0]!.y) - raid.at.y)).toBeLessThanOrEqual(1);
  }, LONG);

  it('AI-52: once the raiders are gone, the detachment comes back to where its army stands, and the hauler goes back to work', () => {
    const { g, who } = raided();
    const sent = who.raidState!.guards;
    const log = run(g, who, GUARD_RETURN + 24, FOG);
    expect(who.raidState).toBeNull();
    const home = orders(log, 'move', sent);
    expect(home.length).toBe(1);
    // Back toward its staging point, about 19 to 21 tiles out along the diagonal.
    expect(Math.hypot(tile(home[0]!.x) - 20, tile(home[0]!.y) - 20)).toBeLessThanOrEqual(6);
  }, LONG);

  it('AI-52: with rules.commit off, an army raiding its haulers draws no detachment it cannot back twice over: the haulers still move away', () => {
    const g = base(ARMY);
    const who = ai({ commit: false });
    run(g, who, 8, FOG);
    idle(g);
    hauler(g).hp -= 30;
    const h = hauler(g);
    const army = (): Foe[] => with_([...Array(8)].map((_, i) => ({ kind: 'ali_brute', tx: Math.floor(tile(h.x)) + 3 + (i % 3), ty: Math.floor(tile(h.y)) + Math.floor(i / 3) })));
    run(g, who, 8, army);
    expect(who.raidState!.guards).toEqual([]);
    expect(who.raidState!.fled).toContain(h.id);
  }, LONG);

  it('AI-56: committed, the same raiding army still draws its best detachment of standing units that can hit it, aiming at twice its worth, whatever enemy power is near; the leash is 14 tiles', () => {
    expect(GUARD_LEASH).toBe(14);
    const g = base(ARMY);
    const who = ai();
    run(g, who, 8, FOG);
    idle(g);
    hauler(g).hp -= 30;
    const h = hauler(g);
    const army = (): Foe[] => with_([...Array(8)].map((_, i) => ({ kind: 'ali_brute', tx: Math.floor(tile(h.x)) + 3 + (i % 3), ty: Math.floor(tile(h.y)) + Math.floor(i / 3) })));
    const log = run(g, who, 8, army);
    const guards = who.raidState!.guards;
    expect(guards.length).toBeGreaterThan(0);
    // Its whole standing army that can hit Brutes is not worth twice eight of them: it sends all it can.
    const hitters = armyIds(g).filter((id) => unitDef(g.state.units.find((u) => u.id === id)!.kind).weapon!.antiGround);
    expect(guards.slice().sort()).toEqual(hitters.slice().sort());
    expect(orders(log, 'attackmove', guards).length).toBeGreaterThan(0);
    expect(who.raidState!.fled).toContain(h.id);
  }, LONG);

  it('AI-52: switched off, raiders on its haulers draw nothing (the old play)', () => {
    const { who, ids, log } = raided({ haulerGuard: false });
    expect(who.raidState).toBeNull();
    expect(ids.some((id) => ordered(log).has(id))).toBe(false);
  }, LONG);
});

describe('the right counter to its haulers\' raiders (AI-53)', () => {
  /** What a faction may train with these buildings. */
  const kinds = (faction: Faction, buildings: string[]): string[] => counterCandidates(faction, (b) => buildings.includes(b));
  const HUMAN = ['hum_hq', 'hum_reactor', 'hum_refinery', 'hum_barracks', 'hum_factory'];
  const ALIEN = ['ali_hq', 'ali_generator', 'ali_extractor', 'ali_nest', 'ali_pit'];
  const CRYSTAL = ['shb_root', 'shb_garden', 'shb_forge'];

  it('AI-53, HRN-10: Aegis: rifles against Skitterers and Shardlings (anti-infantry), Scout Buggies against the Hornet (since its range 7 outreaches Rocketeers, only the Buggy catches it), Rocketeers against the Flicker (anti-air)', () => {
    const c = kinds('human', HUMAN);
    expect(counterPick(c, ['ali_skitter'])).toBe('hum_rifleman');
    expect(counterPick(c, ['shb_shardling'])).toBe('hum_rifleman');
    expect(counterPick(c, ['hum_hornet'])).toBe('hum_buggy');
    expect(counterPick(c, ['shb_flicker'])).toBe('hum_rocketeer');
  });

  it('AI-53: Vrax: Stalkers against the Hornet and the Armoured Buggy (fast enough to catch them), Spitters against the Flicker (anti-air), Skitterers against infantry', () => {
    const c = kinds('alien', ALIEN);
    expect(counterPick(c, ['hum_hornet'])).toBe('ali_stalker');
    expect(counterPick(c, ['hum_buggy'])).toBe('ali_stalker');
    expect(counterPick(c, ['shb_flicker'])).toBe('ali_spitter');
    expect(counterPick(c, ['hum_rifleman'])).toBe('ali_skitter');
    // With its Evolution Chamber, the Carapace's rockets reach the Buggy and outlast it.
    expect(counterPick(kinds('alien', [...ALIEN, 'ali_evolver']), ['hum_buggy'])).toBe('ali_carapace');
  });

  it('AI-53, HRN-10: Shardborn: Flickers against the Hornet (since its range 7 outreaches Lancers, the fast Flicker catches it), Lancers against the Flicker (rockets), Geodes against the Armoured Buggy, Flickers against Skitterers (which cannot hit them)', () => {
    const c = kinds('crystal', CRYSTAL);
    expect(counterPick(c, ['hum_hornet'])).toBe('shb_flicker');
    expect(counterPick(c, ['shb_flicker'])).toBe('shb_lancer');
    // Its heavy armour shrugs off the Buggy's gun, and its rail reaches as far.
    expect(counterPick(c, ['hum_buggy'])).toBe('shb_geode');
    expect(counterPick(c, ['ali_skitter'])).toBe('shb_flicker');
  });

  it('AI-53: the floor is enough of the counter to be worth twice the raiders, at most COUNTER_MAX', () => {
    expect(counterFloor(['shb_flicker'], 'hum_rocketeer')).toBe(2);
    expect(counterFloor(['ali_skitter', 'ali_skitter'], 'hum_rifleman')).toBe(4);
    expect(counterFloor([...many('hum_hornet', 3)], 'ali_stalker')).toBe(COUNTER_MAX);
  });

  it('AI-53: after Flickers hit its haulers, its barracks trains Rocketeers up to the floor, ahead of its usual mix; switched off, it does not', () => {
    const play = (rules?: Partial<AiRules>): { who: AI; rockets: number } => {
      const g = base(many('hum_rifleman', 4), 3000);
      const who = ai(rules);
      run(g, who, 8, FOG);
      hauler(g).hp -= 30;
      const h = hauler(g);
      const log = run(g, who, 8, () => with_([{ kind: 'shb_flicker', tx: Math.floor(tile(h.x)) + 2, ty: Math.floor(tile(h.y)) }]));
      const rockets = log.filter((c) => c.type === 'produce' && c.kind === 'hum_rocketeer').length;
      return { who, rockets };
    };
    const on = play();
    expect(on.who.raiderKinds).toContain('shb_flicker');
    expect(on.who.stats.counterOrders).toBeGreaterThanOrEqual(1);
    expect(on.rockets).toBeGreaterThanOrEqual(1);
    const off = play({ haulerCounter: false });
    expect(off.who.stats.counterOrders).toBe(0);
  }, LONG);
});
