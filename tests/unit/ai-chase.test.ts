import { describe, expect, it } from 'vitest';
import { AI, CHASE_BLIND, CHASE_BLIND_WORTH, CHASE_RATIO, DIFFICULTIES, GUARD_LEASH, GUARD_RETURN, type AiRules } from '../../src/ai/ai';
import { buildingDef, mayHit, unitDef, type Faction } from '../../src/data/defs';
import { skirmishConfig } from '../../src/data/maps';
import { createGame, FP, snapshot, submit, tick, type BuildingSnap, type Command, type Game, type UnitSnap } from '../../src/sim';
import { addUnit } from '../../src/sim/state';
import { armyPower, edgeDist } from '../../src/ai/strength';

/**
 * Raiders on its economy are chased away (AI-60; owner, round 11: "ai still not fully responding to harassing units. it's
 * not chasing them away and just pulling harvesters"). A small base of the AI's faction on seed 6 (headquarters at 10,10,
 * the enemy's at 83,83 on a 96 by 96 map) with no credits, its army standing at its staging point (about 19 to 21 tiles out
 * along the diagonal) and a hauler standing at (40,12), more than 16 tiles from its buildings, or its refinery as the
 * target. The raiders are real units of the other player, scripted to attack the hauler or the refinery, so they can die or
 * be driven off; the AI decides from its own fogged snapshot. A big enemy army it has seen far off in the fog keeps it from
 * setting out on a wave.
 */

const LONG = 120_000;
const SEED = 6;
const FAR = { tx: 40, ty: 12 };
const atStage = (i: number): [number, number] => [19 + (i % 3), 19 + Math.floor(i / 3)];
const many = (kind: string, n: number): string[] => [...Array(n)].map(() => kind);

const KINDS: Record<Faction, { hq: string; power: string; refinery: string; hauler: string }> = {
  human: { hq: 'hum_hq', power: 'hum_reactor', refinery: 'hum_refinery', hauler: 'hum_hauler' },
  alien: { hq: 'ali_hq', power: 'ali_generator', refinery: 'ali_extractor', hauler: 'ali_gorger' },
  crystal: { hq: 'shb_core', power: 'shb_well', refinery: 'shb_root', hauler: 'shb_tumbler' },
};

interface Bench {
  g: Game;
  who: AI;
  army: number[];
  raiders: number[];
  hauler: number;
  refinery: number;
}

function bench(faction: Faction, foe: Faction, army: string[], raider: string, n: number, at: { tx: number; ty: number }, rules?: Partial<AiRules>): Bench {
  const cfg = skirmishConfig(SEED, { factions: [faction, foe] });
  const k = KINDS[faction];
  const own = (kind: string, tx: number, ty: number) => ({ owner: 0, kind, tx, ty });
  const g = createGame({
    ...cfg,
    players: [{ faction, credits: 0 }, { ...cfg.players![1]!, credits: 0 }],
    buildings: [...cfg.buildings!.filter((b) => b.owner !== 0), own(k.hq, 10, 10), own(k.power, 10, 14), own(k.refinery, 14, 10)],
    units: [...army.map((kind, i) => ({ owner: 0, kind, tx: atStage(i)[0], ty: atStage(i)[1] })), { owner: 0, kind: k.hauler, ...FAR }],
  });
  g.state.tick = 3000;
  const raiders = [...Array(n)].map((_, i) => addUnit(g.state, 1, raider, (at.tx + 0.5 + (i % 2)) * FP, (at.ty + 0.5 + Math.floor(i / 2)) * FP).id);
  const who = new AI(0, faction, DIFFICULTIES.hard, cfg.map, SEED, 'balanced', { rules: { twoScouts: false, harassSquad: false, ...rules }, standingScout: false });
  const mine = g.state.units.filter((u) => u.owner === 0);
  return {
    g,
    who,
    army: mine.filter((u) => unitDef(u.kind).weapon).map((u) => u.id),
    raiders,
    hauler: mine.find((u) => u.kind === k.hauler)!.id,
    refinery: g.state.buildings.find((b) => b.owner === 0 && b.kind === k.refinery)!.id,
  };
}

/** A big enemy army seen far off in the fog: it keeps the AI from setting out on a wave. */
const FOG = [...Array(8)].map((_, i): UnitSnap => ({ id: 900000 + i, owner: 1, kind: 'ali_brute', x: (70 + (i % 4)) * FP + FP / 2, y: (40 + Math.floor(i / 4)) * FP + FP / 2, hp: unitDef('ali_brute').hp, dest: null, load: 0, rank: 0, target: -1 }));

const enemyHq = (g: Game): BuildingSnap[] => {
  const b = g.state.buildings.find((x) => x.owner === 1 && buildingDef(x.kind).hq);
  return b ? [{ id: b.id, owner: 1, kind: b.kind, tx: b.tx, ty: b.ty, hp: b.hp, queue: [], repairing: false, rally: null, charge: 0 }] : [];
};

/** The raiders' script, every 10 ticks: 'hauler' or 'refinery' attacks that; 'leave' drives off to the far corner. */
type Script = 'hauler' | 'refinery' | 'leave';

interface Played {
  log: { tick: number; cmd: Command }[];
  /** Ticks from the start to the first attack-move of its army at the raiders (within 8 tiles of one: a blind chase goes to the hurt hauler or building, AI-60), or -1. */
  firstAt: number;
  /** Its army units ordered to attack-move at the raiders. */
  sent: Set<number>;
  /** The kind of each unit in `sent`, read when it was sent (it may have died since: HRN-12's faster Hornet). */
  kinds: Map<number, string>;
  /** Ticks from the start to the first hit on its hauler or refinery, or -1. */
  hitAt: number;
  /** Ticks from that first hit to the first attack-move at the raiders, or -1. */
  answer: number;
}

function play(b: Bench, ticks: number, script: Script | ((t: number) => Script), from = b.g.state.tick): Played {
  const { g, who } = b;
  const s = g.state;
  const log: Played['log'] = [];
  let firstAt = -1;
  let hitAt = -1;
  const sent = new Set<number>();
  const kinds = new Map<number, string>();
  const hp = (): number => (s.units.find((u) => u.id === b.hauler)?.hp ?? 0) + (s.buildings.find((x) => x.id === b.refinery)?.hp ?? 0);
  let was = hp();
  for (let i = 0; i < ticks; i++) {
    if (s.tick % 10 === 0) {
      const live = s.units.filter((u) => b.raiders.includes(u.id)).map((u) => u.id);
      const now = typeof script === 'function' ? script(s.tick - from) : script;
      const target = now === 'hauler' ? b.hauler : b.refinery;
      if (live.length > 0) {
        if (now === 'leave') submit(g, { type: 'move', player: 1, units: live, x: 90 * FP, y: 60 * FP });
        else if (s.units.some((u) => u.id === target) || s.buildings.some((x) => x.id === target)) submit(g, { type: 'attack', player: 1, units: live, target });
      }
    }
    if (s.tick % who.diff.thinkEvery === 0) {
      const snap = snapshot(g, 0);
      snap.units.push(...FOG);
      if (!snap.buildings.some((x) => x.owner === 1) && snap.ghosts.length === 0) snap.ghosts.push(...enemyHq(g));
      const raiders = s.units.filter((u) => b.raiders.includes(u.id));
      for (const c of who.think(snap)) {
        submit(g, c);
        log.push({ tick: s.tick, cmd: c });
        // Sent at the raiders, or at the hurt hauler or building they fire at from out of sight (a blind chase): within
        // 10 tiles of them, past a Hornet's reach of 7 (HRN-10) from a building's middle.
        if (c.type !== 'attackmove' || !raiders.some((r) => Math.hypot(c.x - r.x, c.y - r.y) <= 10 * FP)) continue;
        const ids = c.units.filter((id) => b.army.includes(id));
        if (ids.length === 0) continue;
        if (firstAt < 0) firstAt = s.tick - from;
        for (const id of ids) {
          sent.add(id);
          const kind = s.units.find((u) => u.id === id)?.kind;
          if (kind !== undefined) kinds.set(id, kind);
        }
      }
    }
    tick(g);
    if (hitAt < 0 && hp() < was) hitAt = s.tick - from;
    was = hp();
  }
  return { log, firstAt, sent, kinds, hitAt, answer: firstAt >= 0 && hitAt >= 0 ? Math.max(0, firstAt - hitAt) : -1 };
}

/** Raiders still alive within GUARD_LEASH tiles of the AI's economy (its buildings' footprints and haulers). */
function stillRaiding(b: Bench): number {
  const s = b.g.state;
  const econ = (x: number, y: number): number =>
    Math.min(...s.buildings.filter((x2) => x2.owner === 0).map((x2) => edgeDist(x2, x, y)), ...s.units.filter((u) => u.owner === 0 && unitDef(u.kind).capacity !== undefined).map((u) => Math.hypot(u.x / FP - x, u.y / FP - y)));
  return s.units.filter((u) => b.raiders.includes(u.id) && econ(u.x / FP, u.y / FP) <= GUARD_LEASH).length;
}

const canHit = (unit: string, target: string): boolean => {
  const d = unitDef(unit);
  const w = d.weapon;
  const t = unitDef(target);
  return !!w && (t.armor === 'air' ? w.antiAir : w.antiGround) && mayHit(w.type, !!d.hero, t.hitOnlyBy, !!w.highReach);
};

const SECONDS = 20;

describe('raiders on its economy are chased away (AI-60)', () => {
  it('AI-60: three Hornets hitting a Vrax hauler far from its base draw an attack-move of its standing units within 3 seconds of the first hit, slow Spitters among them, and are killed or driven off', () => {
    const army = [...many('ali_spitter', 4), ...many('ali_brute', 2), ...many('ali_skitter', 4)];
    const b = bench('alien', 'human', army, 'hum_hornet', 3, { tx: 44, ty: 12 });
    const p = play(b, 20 * 60, 'hauler');
    expect(p.answer).toBeGreaterThanOrEqual(0);
    expect(p.answer).toBeLessThanOrEqual(3 * SECONDS);
    // Units slower than the Hornets (58) went too: a raider that keeps firing has to stand within their reach.
    const kinds = [...p.kinds.values()];
    expect(p.sent.size).toBeGreaterThanOrEqual(3);
    expect(b.who.stats.chases).toBeGreaterThanOrEqual(1);
    expect(kinds.some((k) => unitDef(k).speed < unitDef('hum_hornet').speed)).toBe(true);
    expect(stillRaiding(b)).toBe(0);
  }, LONG);

  it('AI-60: three Hornets hitting a Shardborn refinery draw its standing units that can hit them within 3 seconds, and are killed or driven off; the haulers pulled back never stand in for that', () => {
    const army = [...many('shb_lancer', 4), ...many('shb_shardling', 4), ...many('shb_geode', 2)];
    const b = bench('crystal', 'human', army, 'hum_hornet', 3, { tx: 22, ty: 4 });
    const p = play(b, 20 * 60, 'refinery');
    expect(p.answer).toBeGreaterThanOrEqual(0);
    expect(p.answer).toBeLessThanOrEqual(3 * SECONDS);
    expect(p.sent.size).toBeGreaterThanOrEqual(3);
    expect(stillRaiding(b)).toBe(0);
  }, LONG);

  it('AI-60: three Choirs (high flyers) hitting an Aegis hauler draw only units that can hit them (Rocketeers), never Riflemen or Bulwarks, and are killed or driven off', () => {
    const army = [...many('hum_rifleman', 6), ...many('hum_rocketeer', 6), ...many('hum_tank', 2)];
    const b = bench('human', 'crystal', army, 'shb_choir', 3, { tx: 44, ty: 12 });
    const p = play(b, 20 * 60, 'hauler');
    expect(p.answer).toBeGreaterThanOrEqual(0);
    expect(p.answer).toBeLessThanOrEqual(3 * SECONDS);
    const kinds = [...p.sent].map((id) => b.g.state.units.find((u) => u.id === id)?.kind).filter((k): k is string => k !== undefined);
    expect(p.sent.size).toBeGreaterThanOrEqual(3);
    for (const k of kinds) expect(canHit(k, 'shb_choir'), k).toBe(true);
    for (const id of b.who.chasers) expect(canHit(b.g.state.units.find((u) => u.id === id)!.kind, 'shb_choir')).toBe(true);
    expect(stillRaiding(b)).toBe(0);
  }, LONG);

  it('AI-60: three Glare Skimmers hitting an Aegis hauler from beyond its sight are chased within 3 seconds of the first hit (a blind chase to the hurt hauler finds them); with rules.chase off nothing goes for longer', () => {
    // Range 8 against the hauler's sight of 6: the Skimmers are out of its sight while they fire.
    expect(unitDef('ali_skimmer').weapon!.range).toBeGreaterThan(unitDef('hum_hauler').vision);
    const army = [...many('hum_rifleman', 6), ...many('hum_rocketeer', 4), ...many('hum_tank', 3)];
    const on = bench('human', 'alien', army, 'ali_skimmer', 3, { tx: 47, ty: 12 });
    const p = play(on, 20 * 60, 'hauler');
    expect(on.who.stats.blindChases).toBeGreaterThanOrEqual(1);
    const firstMove = on.who.stats.chases > 0 ? p.log.find((l) => (l.cmd.type === 'attackmove' || l.cmd.type === 'move') && l.cmd.units.some((id) => on.army.includes(id))) : undefined;
    expect(firstMove).toBeDefined();
    expect(p.hitAt).toBeGreaterThanOrEqual(0);
    expect(firstMove!.tick - 3000 - p.hitAt).toBeLessThanOrEqual(3 * SECONDS);
    expect(CHASE_BLIND).toBe(100);
    expect(stillRaiding(on)).toBe(0);
    // With rules.chase off nothing goes while the Skimmers fire from out of sight: the first attack-move of its army comes
    // later than the blind chase's. Owner's round 12 (issue #241): this said nothing goes at all for 10 seconds. With the lance
    // now laser damage (LSR-1: 100% against the hauler's heavy armour, was 160%) the hauler lives through a third volley, by
    // which time the Skimmers have closed into sight, so AI-52's hauler guard (not part of AI-60) answers them, about 2.4 s
    // after the first hit; before, the hauler died in two volleys, unseen, and nothing was left to guard.
    const off = bench('human', 'alien', army, 'ali_skimmer', 3, { tx: 47, ty: 12 }, { chase: false });
    const q = play(off, 10 * SECONDS, 'hauler');
    const offFirst = q.log.find((l) => l.cmd.type === 'attackmove' && l.cmd.units.some((id) => off.army.includes(id)));
    expect(off.who.stats.blindChases).toBe(0);
    if (offFirst) expect(offFirst.tick).toBeGreaterThan(firstMove!.tick);
  }, LONG);

  it('AI-60: a blind chase sends a few units to look, worth no more than twice CHASE_BLIND_WORTH and one unit more, however big the standing army; the chase grows once the shooters are seen', () => {
    // A big army, mostly tanks, the quickest to reach the hauler.
    const army = [...many('hum_tank', 10), ...many('hum_rocketeer', 6)];
    const b = bench('human', 'alien', army, 'ali_skimmer', 3, { tx: 47, ty: 12 });
    expect(CHASE_BLIND_WORTH).toBe(500);
    const step = b.who.diff.thinkEvery;
    let blindSent = -1;
    for (let t = 0; t < 20 * 20 && blindSent < 0; t += step) {
      play(b, step, 'hauler');
      if (b.who.stats.blindChases > 0) blindSent = armyPower(b.g.state.units.filter((u) => b.who.chasers.includes(u.id)));
    }
    expect(blindSent).toBeGreaterThan(0);
    // Two tanks (1600) at most: twice 500, and the one that took it past that. The old sizing sent four (3200).
    expect(blindSent).toBeLessThanOrEqual(CHASE_RATIO * 500 + unitDef('hum_tank').cost);
    // Once the Skimmers are seen, more go: twice their worth (all it has when fewer).
    play(b, 20 * 20, 'hauler');
    expect(b.who.stats.chasers).toBeGreaterThan(2);
    expect(stillRaiding(b)).toBe(0);
  }, LONG);

  it('AI-60: raiders that drive off are chased no farther than the guard leash, and the chasers come home once nothing is left to chase', () => {
    const army = [...many('ali_spitter', 4), ...many('ali_brute', 2), ...many('ali_skitter', 4)];
    const b = bench('alien', 'human', army, 'hum_hornet', 2, { tx: 44, ty: 12 });
    // They hit the hauler for 6 seconds, then leave for the far corner.
    const p = play(b, 20 * 45, (t) => (t < 6 * SECONDS ? 'hauler' : 'leave'));
    expect(p.sent.size).toBeGreaterThan(0);
    expect(b.who.chasers).toEqual([]);
    // Every chaser was sent home with a plain move, and none stands far beyond the leash now.
    const homes = p.log.filter((l) => l.cmd.type === 'move' && l.cmd.units.some((id) => p.sent.has(id)));
    expect(homes.length).toBeGreaterThan(0);
    expect(GUARD_RETURN).toBe(80);
    const s = b.g.state;
    for (const u of s.units.filter((x) => p.sent.has(x.id))) {
      const d = Math.min(...s.buildings.filter((x) => x.owner === 0).map((x) => edgeDist(x, u.x / FP, u.y / FP)), ...s.units.filter((h) => h.id === b.hauler).map((h) => Math.hypot(h.x / FP - u.x / FP, h.y / FP - u.y / FP)));
      expect(d).toBeLessThanOrEqual(GUARD_LEASH + 4);
    }
  }, LONG);
});
