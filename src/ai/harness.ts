import { buildingDef, UNIT_DEFS, unitDef, type Faction } from '../data/defs';
import { skirmishConfig, type MapId } from '../data/maps';
import { createGame, FP, hash, RESONANCE_LINK, Rng, snapshot, submit, tick, type Game } from '../sim';
import { Hv } from '../sim/state';
import { AI, type AiRules, type AiStats, type Difficulty, type Personality } from './ai';
import { kitOf, type Kit } from './kit';
import { STEAMROLL_DIFFICULTY, STEAMROLL_TUNING, SteamrollAI, type SteamrollTuning } from './steamroll';

export interface Violations {
  /** Haulers left idle (or switched off) for ten seconds while shards and a refinery exist. */
  idleHauler: number;
  /** Units with an order that did not move for fifteen seconds. */
  stuck: number;
  /** Low power left unfixed for 45 seconds. */
  powerOutage: number;
  /** Over 3500 unspent shards for 75 seconds. */
  hoard: number;
  /** Enemy armed units at the base for 15 seconds with no army nearby. */
  undefended: number;
  /** Attack waves launched into clearly stronger opposition. */
  suicide: number;
  /** Attack waves with fewer than five units. */
  lone: number;
  /** Times a group of its units retreated from a fight within 16 tiles of its buildings (HAR-14; the AI counts them, AiStats.homeRetreats). */
  homeRetreat: number;
}

export interface MatchOptions {
  seed: number;
  factions: [Faction, Faction];
  difficulties: [Difficulty, Difficulty];
  maxTicks: number;
  /** The skirmish map (MAP-4); Crossroads by default. */
  map?: MapId;
  /** The map seed when `map` is 'generated' (MAP-7). */
  mapSeed?: number;
  /** Each AI's personality (AI-12); Balanced by default. */
  personalities?: [Personality, Personality];
  /**
   * Which player is the ordinary AI and which the steamroll opponent (HAR-5); both the AI by default. A steamroll seat
   * plays at STEAMROLL_DIFFICULTY (with the tuning's bonus) whatever `difficulties` says for it, and ignores its personality.
   */
  opponents?: [Opponent, Opponent];
  /** Parts of the steamroll opponent to change, for measuring each one (HAR-5); STEAMROLL_TUNING by default. */
  steamroll?: Partial<SteamrollTuning>;
  /** Test only: false turns the AIs' standing scout off (AI-21), to measure the old scouting; on by default. */
  standingScout?: boolean;
  /** Measurement only: changes to the rules of every ordinary AI in the match (AiRules); the steamroll opponent ignores them. */
  rules?: Partial<AiRules>;
}

/**
 * How well an AI watches the enemy (AI-21), sampled by the harness every SCOUT_SAMPLE ticks from SCOUT_SAMPLE_FROM on.
 * The harness may read true state; the AI's side is only what it remembers seeing.
 */
export interface ScoutWatch {
  /** Samples taken. */
  samples: number;
  /** Mean over the samples with enemy armed units alive: the value of those it has a sighting of at most 60 s old, over the value of all of them. */
  coverage: number;
  /** Share of samples with its standing scout alive. */
  alive: number;
}
export const SCOUT_SAMPLE = 20 * 10;
export const SCOUT_SAMPLE_FROM = 20 * 60 * 4;
export const SCOUT_SIGHTING_AGE = 20 * 60;

/** Who plays a seat in a headless match: the AI, or the steamroll opponent used to measure it (HAR-5). */
export type Opponent = 'ai' | 'steamroll';

export interface MatchResult {
  winner: number | null;
  reason: 'elimination' | 'material' | 'draw';
  ticks: number;
  material: [number, number];
  hash: number;
  violations: [Violations, Violations];
  ai: [AiStats, AiStats];
  /** Peak counts, for sanity checks on the economy, and the largest army value (credits, by health) each side had. */
  peak: { haulers: [number, number]; army: [number, number]; buildings: [number, number]; armyValue: [number, number] };
  /** Orders each AI issued, for determinism checks. */
  orders: [number, number];
  /** How well each AI watched the enemy (AI-21). */
  watch: [ScoutWatch, ScoutWatch];
  /** How each player's economy and production grew (AI-22): read off the game state, which the harness may see. */
  economy: [EconomyLog, EconomyLog];
  /** Value traded (HAR-8): what each side lost, and so what it destroyed of the other's. */
  traded: [Traded, Traded];
  /** How each player played its faction's own mechanics (SHB-23 to SHB-28), read off the game state and its events. */
  play: [PlayLog, PlayLog];
  /** What each player's harass squad (AI-57, AI-58; Raider's only) traded, read off the game state and its events. */
  harass: [SquadTrade, SquadTrade];
  /** Both players' stock (AI-22) at the first attack a steamroll opponent (HAR-5) launched, or null if none did. */
  atLaunch: { tick: number; by: number; at: [EconomyAt, EconomyAt]; army: [ArmyAt, ArmyAt] } | null;
}

/**
 * One player's trade over a match (HAR-8): the full cost (credits) of the units and buildings of its that died, and of the
 * enemy's that it destroyed. Every unit counts (haulers and scouts too), a building sold or never finished does not.
 */
export interface Traded {
  lostUnits: number;
  lostBuildings: number;
  /** lostUnits + lostBuildings. */
  lost: number;
  /** Cost of the other player's units and buildings that died (the other's `lost`). */
  destroyed: number;
}

/**
 * A harass squad's trade (restated AI-14, spec 039): the full cost of its members that died, and of the enemy units and
 * buildings that died while one of its members was firing at them (it had them as its target the tick before).
 */
export interface SquadTrade {
  lost: number;
  destroyed: number;
}

/** One player's army at the steamroll opponent's first attack (AI-23), read from the true state. */
export interface ArmyAt {
  /** Value (credits, full cost) of its armed units lost so far. */
  lost: number;
  /** Share (0..1) of its army value (by health) within HOME_RANGE tiles of its own buildings; 0 with no army. */
  home: number;
  /** Artillery pieces and heroes it has in the field. */
  artillery: number;
  heroes: number;
}

/**
 * One player's use of the Shardborn mechanics over a match (SHB-23 to SHB-28), for any faction whose data has them: what
 * it trained, its channelled lasers' firings and Focus, and how linked (Resonance, SHB-9) its fighting units stood.
 */
export interface PlayLog {
  /** Units of each kind it had at some point (sampled every 10 ticks), each counted once. */
  trained: Record<string, number>;
  /** Firings of its channelled lasers (SHB-13): each lead's or lone lens's beam and each feeder's, and of those the ones in a Focus group of two or more (SHB-14). */
  channelShots: number;
  focusShots: number;
  /** Samples (every LINK_SAMPLE ticks) of its armed resonant units fighting (with a target), and the linked allies they had, summed (SHB-9, SHB-27). */
  fightSamples: number;
  fightLinks: number;
}
/** How often (ticks) the harness counts the linked allies of fighting resonant units (SHB-27). */
export const LINK_SAMPLE = 40;

/** How near (tiles, to a building's footprint) its own buildings a unit counts as at home (AI-23 measurement). */
export const HOME_RANGE = 12;

/** The minutes of game time at which the harness takes stock of each player's economy (AI-22). */
export const ECONOMY_MINUTES = [3, 4, 5, 6, 8, 10, 12] as const;

/** One player's economy at one minute of game time (AI-22). */
export interface EconomyAt {
  minute: number;
  refineries: number;
  haulers: number;
  barracks: number;
  factories: number;
  /** Turrets (any defence building with a gun) standing, and whether a lab stands. */
  turrets: number;
  lab: boolean;
  /** Credits banked, and credits paid into production queues for items not started yet. */
  credits: number;
  queued: number;
  /** Value of its armed units alive (credits, by health). */
  army: number;
  /** Credits earned from delivered shards so far, bonus included. */
  gathered: number;
}

/** One player's economy over a match (AI-22): a record for each of ECONOMY_MINUTES the match reached, and the tick it first lost a refinery (destroyed or sold), or -1. */
export interface EconomyLog {
  at: EconomyAt[];
  refineryLostAt: number;
  /** Ticks its second and third factory (Vehicle Factory or Brood Pit) first stood, or -1. */
  factory2At: number;
  factory3At: number;
}

const zero = (): Violations => ({ idleHauler: 0, stuck: 0, powerOutage: 0, hoard: 0, undefended: 0, suicide: 0, lone: 0, homeRetreat: 0 });

const material = (g: Game, p: number): number => {
  let m = 0;
  for (const u of g.state.units) if (u.owner === p) m += (unitDef(u.kind).cost * u.hp) / unitDef(u.kind).hp;
  for (const b of g.state.buildings) if (b.owner === p) m += (buildingDef(b.kind).cost * b.hp) / buildingDef(b.kind).hp;
  return m;
};

/** Plays one complete AI-vs-AI match headlessly and reports the result plus any bad behaviour observed. */
export function playMatch(o: MatchOptions): MatchResult {
  const steam = (p: number): boolean => o.opponents?.[p] === 'steamroll';
  const tuning: SteamrollTuning = { ...STEAMROLL_TUNING, ...o.steamroll };
  const diffs = [0, 1].map((p) => (steam(p) ? { ...STEAMROLL_DIFFICULTY, bonus: tuning.bonus } : o.difficulties[p])) as [Difficulty, Difficulty];
  const cfg = skirmishConfig(o.seed, { factions: o.factions, bonuses: [diffs[0].bonus, diffs[1].bonus], map: o.map, mapSeed: o.mapSeed });
  const game = createGame(cfg);
  const ais = [0, 1].map((p) =>
    steam(p) ? new SteamrollAI(p, o.factions[p] as Faction, cfg.map, o.seed, tuning) : new AI(p, o.factions[p] as Faction, diffs[p] as Difficulty, cfg.map, o.seed, o.personalities?.[p] ?? 'balanced', { standingScout: o.standingScout ?? true, rules: o.rules }),
  ) as [AI, AI];
  // Random think phases per match: when mirrored armies meet, a few ticks of timing decide the fight, so a fixed offset would hand one side every game.
  const pr = new Rng(o.seed * 31 + 7);
  const phase = [pr.int(diffs[0].thinkEvery), pr.int(diffs[1].thinkEvery)];
  const viol: [Violations, Violations] = [zero(), zero()];
  const peak = { haulers: [0, 0] as [number, number], army: [0, 0] as [number, number], buildings: [0, 0] as [number, number], armyValue: [0, 0] as [number, number] };
  const orders: [number, number] = [0, 0];
  const watch = [0, 1].map(() => ({ samples: 0, covered: 0, counted: 0, alive: 0 }));
  const economy: [EconomyLog, EconomyLog] = [
    { at: [], refineryLostAt: -1, factory2At: -1, factory3At: -1 },
    { at: [], refineryLostAt: -1, factory2At: -1, factory3At: -1 },
  ];
  const kits = [kitOf(o.factions[0]), kitOf(o.factions[1])];
  const play: [PlayLog, PlayLog] = [0, 1].map(() => ({ trained: {}, channelShots: 0, focusShots: 0, fightSamples: 0, fightLinks: 0 })) as [PlayLog, PlayLog];
  const seenUnits = new Set<number>();
  const harass: [SquadTrade, SquadTrade] = [
    { lost: 0, destroyed: 0 },
    { lost: 0, destroyed: 0 },
  ];
  const aimed = [new Set<number>(), new Set<number>()];
  /** Resonance links (SHB-9) of a player's fighting armed units, counted as the simulation links them: centres within RESONANCE_LINK tiles, or both near the same Monolith (SHB-47). */
  const sampleLinks = (): void => {
    const res = s.units.filter((u) => u.hp > 0 && unitDef(u.kind).resonant);
    if (res.length === 0) return;
    const r2 = (RESONANCE_LINK * FP) ** 2;
    const d2 = (a: { x: number; y: number }, b: { x: number; y: number }): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
    const widen = res.filter((u) => unitDef(u.kind).link);
    for (const u of res) {
      if (u.target < 0 || !unitDef(u.kind).weapon) continue;
      const near = (c: (typeof res)[number]): boolean => d2(u, c) <= (((unitDef(c.kind).link ?? 0) * FP) ** 2);
      const mine = widen.filter((c) => c.owner === u.owner && near(c));
      let n = 0;
      for (const a of res) {
        if (a === u || a.owner !== u.owner) continue;
        if (d2(u, a) <= r2 || mine.some((c) => a === c || d2(a, c) <= (((unitDef(c.kind).link ?? 0) * FP) ** 2))) n++;
      }
      const log = play[u.owner] as PlayLog;
      log.fightSamples++;
      log.fightLinks += n;
    }
  };
  const refineriesSeen = [new Set<number>(), new Set<number>()];
  const s = game.state;
  let atLaunch: MatchResult['atLaunch'] = null;
  // Armed units alive at the last look, by id, with owner and cost; their cost is counted lost when they are gone (AI-23).
  const alive = new Map<number, { owner: number; cost: number }>();
  const lost = [0, 0];
  const tradeUnits = [0, 0];
  const tradeBuildings = [0, 0];
  const sweep = (): void => {
    const now = new Set<number>();
    for (const u of s.units) {
      const d = unitDef(u.kind);
      if (!d.weapon || d.capacity !== undefined) continue;
      now.add(u.id);
      if (!alive.has(u.id)) alive.set(u.id, { owner: u.owner, cost: d.cost });
    }
    for (const [id, a] of alive) {
      if (now.has(id)) continue;
      lost[a.owner] = (lost[a.owner] as number) + a.cost;
      alive.delete(id);
    }
  };
  /** One player's army now (AI-23). */
  const armyAt = (p: number): ArmyAt => {
    const mine = s.buildings.filter((b) => b.owner === p);
    let all = 0;
    let home = 0;
    let artillery = 0;
    let heroes = 0;
    for (const u of s.units) {
      const d = unitDef(u.kind);
      if (u.owner !== p || !d.weapon || d.capacity !== undefined) continue;
      const v = (d.cost * u.hp) / d.hp;
      all += v;
      const x = u.x / FP;
      const y = u.y / FP;
      if (
        mine.some((b) => {
          const bd = buildingDef(b.kind);
          return Math.hypot(Math.max(b.tx - x, 0, x - (b.tx + bd.w)), Math.max(b.ty - y, 0, y - (b.ty + bd.h))) <= HOME_RANGE;
        })
      )
        home += v;
      if (d.role === 'artillery') artillery++;
      if (d.hero) heroes++;
    }
    return { lost: lost[p] as number, home: all > 0 ? home / all : 0, artillery, heroes };
  };
  /** One player's stock now (AI-22). */
  const stock = (p: number, minute: number): EconomyAt => {
    const kit = kits[p] as Kit;
    const mine = s.buildings.filter((b) => b.owner === p);
    const own = (kind: string): number => mine.filter((b) => b.kind === kind).length;
    let army = 0;
    let haulers = 0;
    for (const u of s.units) {
      if (u.owner !== p) continue;
      const d = unitDef(u.kind);
      if (d.capacity !== undefined) haulers++;
      else if (d.weapon) army += (d.cost * u.hp) / d.hp;
    }
    const queued = mine.reduce((sum, b) => sum + b.queue.reduce((q, i) => q + (i.progress === 0 && !i.ready ? i.cost : 0), 0), 0);
    const pl = s.players[p]!;
    return {
      minute,
      refineries: mine.filter((b) => buildingDef(b.kind).refinery).length,
      haulers,
      barracks: own(kit.barracks),
      factories: own(kit.factory),
      turrets: mine.filter((b) => buildingDef(b.kind).weapon).length,
      lab: own(kit.lab) > 0,
      credits: Math.round(pl.credits),
      queued,
      army: Math.round(army),
      gathered: pl.stats.shardsGathered,
    };
  };

  // Per-entity episode trackers: key -> first tick of the current bad streak.
  const since = new Map<string, number>();
  const counted = new Set<string>();
  const lastPos = new Map<number, { x: number; y: number; t: number }>();
  const episode = (key: string, bad: boolean, tickNow: number, limit: number, onHit: () => void): void => {
    if (!bad) {
      since.delete(key);
      counted.delete(key);
      return;
    }
    const s = since.get(key) ?? tickNow;
    since.set(key, s);
    if (tickNow - s >= limit && !counted.has(key)) {
      counted.add(key);
      onHit();
    }
  };

  while (s.tick < o.maxTicks && !s.over) {
    for (const p of [0, 1] as const) {
      const ai = ais[p];
      if ((s.tick + (phase[p] as number)) % ai.diff.thinkEvery !== 0) continue;
      const launched = ai.stats.steamroll?.launches.length ?? 0;
      for (const c of ai.think(snapshot(game, p))) {
        submit(game, c);
        orders[p]++;
      }
      // The steamroll opponent's first attack (HAR-5): both players' stock as it sets out (AI-22).
      if (atLaunch === null && launched === 0 && (ai.stats.steamroll?.launches.length ?? 0) > 0) {
        sweep();
        atLaunch = { tick: s.tick, by: p, at: [stock(0, s.tick / 1200), stock(1, s.tick / 1200)], army: [armyAt(0), armyAt(1)] };
      }
    }
    // What each harass squad fires at as this tick starts (AI-58): a kill of one of those counts as its (SquadTrade).
    for (const p of [0, 1] as const) {
      const ids = ais[p].squadIds;
      const set = aimed[p] as Set<number>;
      set.clear();
      if (ids.size > 0) for (const u of s.units) if (u.target >= 0 && ids.has(u.id)) set.add(u.target);
    }
    tick(game);
    for (const e of s.events) {
      if (e.t === 'shot' && (e.weapon === 'lensFeed' || (e.hold !== undefined && UNIT_DEFS[s.units.find((u) => u.id === e.src)?.kind ?? '']?.weapon?.channel))) {
        const log = play[e.owner] as PlayLog;
        log.channelShots++;
        if (e.weapon === 'lensFeed' || (e.focus ?? 1) >= 2) log.focusShots++;
      }
      if (e.t !== 'die') continue;
      const d = UNIT_DEFS[e.kind];
      const cost = d ? d.cost : buildingDef(e.kind).cost;
      for (const p of [0, 1] as const) {
        const h = harass[p] as SquadTrade;
        if (e.owner === p && d && ais[p].squadIds.has(e.id)) h.lost += cost;
        else if (e.owner !== p && (aimed[p] as Set<number>).has(e.id)) h.destroyed += cost;
      }
      if (d) tradeUnits[e.owner] = (tradeUnits[e.owner] as number) + d.cost;
      else tradeBuildings[e.owner] = (tradeBuildings[e.owner] as number) + buildingDef(e.kind).cost;
    }
    if (s.tick % 10 !== 0) continue;
    if (atLaunch === null) sweep();
    for (const u of s.units) {
      if (seenUnits.has(u.id)) continue;
      seenUnits.add(u.id);
      const log = play[u.owner] as PlayLog;
      log.trained[u.kind] = (log.trained[u.kind] ?? 0) + 1;
    }
    if (s.tick % LINK_SAMPLE === 0) sampleLinks();

    const t = s.tick;
    if (t >= SCOUT_SAMPLE_FROM && t % SCOUT_SAMPLE === 0) {
      for (const p of [0, 1] as const) {
        const ai = ais[p];
        const w = watch[p]!;
        w.samples++;
        if (ai.standingScout >= 0 && s.units.some((u) => u.id === ai.standingScout)) w.alive++;
        let all = 0;
        let seen = 0;
        for (const u of s.units) {
          const d = unitDef(u.kind);
          if (u.owner === p || !d.weapon) continue;
          all += d.cost;
          const e = ai.sightings.get(u.id);
          if (e && t - e.t <= SCOUT_SIGHTING_AGE) seen += d.cost;
        }
        if (all > 0) {
          w.covered += seen / all;
          w.counted++;
        }
      }
    }
    const anyShards = s.shards.some((v) => v > 0);
    for (const p of [0, 1]) {
      const v = viol[p] as Violations;
      const refineries = s.buildings.filter((b) => b.owner === p && buildingDef(b.kind).refinery).length;
      const haulers = s.units.filter((u) => u.owner === p && unitDef(u.kind).capacity !== undefined);
      peak.haulers[p] = Math.max(peak.haulers[p] as number, haulers.length);
      const army = s.units.filter((u) => u.owner === p && unitDef(u.kind).weapon);
      peak.army[p] = Math.max(peak.army[p] as number, army.length);
      peak.armyValue[p] = Math.max(peak.armyValue[p] as number, Math.round(army.reduce((m, u) => m + (unitDef(u.kind).cost * u.hp) / unitDef(u.kind).hp, 0)));
      peak.buildings[p] = Math.max(peak.buildings[p] as number, s.buildings.filter((b) => b.owner === p).length);
      for (const h of haulers) {
        const idle = (h.hv === Hv.Idle || !h.auto) && h.path.length === 0 && !h.waiting && h.load === 0;
        episode(`h${h.id}`, idle && refineries > 0 && anyShards, t, 600, () => v.idleHauler++);
      }
      const pl = s.players[p]!;
      // Economy statistics (AI-22): refineries lost, and a record at each of ECONOMY_MINUTES.
      const log = economy[p] as EconomyLog;
      const refIds = new Set(s.buildings.filter((b) => b.owner === p && buildingDef(b.kind).refinery).map((b) => b.id));
      const seen = refineriesSeen[p] as Set<number>;
      if (log.refineryLostAt < 0 && [...seen].some((id) => !refIds.has(id))) log.refineryLostAt = t;
      refineriesSeen[p] = refIds;
      const minute = ECONOMY_MINUTES.find((m) => m * 20 * 60 === t);
      if (minute !== undefined) log.at.push(stock(p, minute));
      const factories = s.buildings.filter((b) => b.owner === p && b.kind === (kits[p] as Kit).factory).length;
      if (log.factory2At < 0 && factories >= 2) log.factory2At = t;
      if (log.factory3At < 0 && factories >= 3) log.factory3At = t;
      episode(`pw${p}`, pl.powerIn > pl.powerOut, t, 900, () => v.powerOutage++);
      episode(`hd${p}`, pl.credits > 3500, t, 1500, () => v.hoard++);

      // Undefended: enemy gunmen at one of our buildings and none of our own within reach.
      if (t > 3000) {
        const mine = s.buildings.filter((b) => b.owner === p);
        const attackers = s.units.filter((u) => u.owner !== p && unitDef(u.kind).weapon && mine.some((b) => Math.hypot(u.x / FP - b.tx, u.y / FP - b.ty) < 10));
        const defenders = s.units.filter((u) => u.owner === p && unitDef(u.kind).weapon && unitDef(u.kind).capacity === undefined);
        const covered = attackers.length > 0 && defenders.some((d) => attackers.some((a) => Math.hypot(a.x - d.x, a.y - d.y) / FP < 22));
        const turrets = mine.some((b) => buildingDef(b.kind).weapon);
        episode(`ud${p}`, attackers.length >= 2 && !covered && !turrets, t, 300, () => v.undefended++);
      }
    }
    // Stuck units: ordered somewhere, but not moving for 15 s, and not fighting.
    for (const u of s.units) {
      if (u.goal < 0 || u.waiting || u.path.length === 0 || u.target >= 0 || unitDef(u.kind).air) {
        lastPos.delete(u.id);
        continue;
      }
      const lp = lastPos.get(u.id);
      if (!lp || Math.abs(lp.x - u.x) + Math.abs(lp.y - u.y) > FP / 2) lastPos.set(u.id, { x: u.x, y: u.y, t });
      else if (t - lp.t >= 300 && !counted.has(`s${u.id}:${lp.t}`)) {
        counted.add(`s${u.id}:${lp.t}`);
        (viol[u.owner] as Violations).stuck++;
      }
    }
  }

  const m: [number, number] = [material(game, 0), material(game, 1)];
  let winner: number | null = null;
  let reason: MatchResult['reason'] = 'draw';
  if (s.over) {
    winner = s.winner;
    reason = winner === null ? 'draw' : 'elimination';
  } else if (m[0] >= 1.35 * m[1]) {
    winner = 0;
    reason = 'material';
  } else if (m[1] >= 1.35 * m[0]) {
    winner = 1;
    reason = 'material';
  }
  for (const p of [0, 1]) {
    (viol[p] as Violations).suicide = (ais[p] as AI).stats.suicides;
    (viol[p] as Violations).lone = (ais[p] as AI).stats.lone;
    (viol[p] as Violations).homeRetreat = (ais[p] as AI).stats.homeRetreats;
  }
  const watched = watch.map((w): ScoutWatch => ({ samples: w.samples, coverage: w.counted > 0 ? w.covered / w.counted : 0, alive: w.samples > 0 ? w.alive / w.samples : 0 })) as [ScoutWatch, ScoutWatch];
  const traded = [0, 1].map((p): Traded => {
    const own = (tradeUnits[p] as number) + (tradeBuildings[p] as number);
    return { lostUnits: tradeUnits[p] as number, lostBuildings: tradeBuildings[p] as number, lost: own, destroyed: (tradeUnits[1 - p] as number) + (tradeBuildings[1 - p] as number) };
  }) as [Traded, Traded];
  return { winner, reason, ticks: s.tick, material: m, hash: hash(game), violations: viol, ai: [ais[0].stats, ais[1].stats], peak, orders, watch: watched, economy, traded, play, harass, atLaunch };
}

/** Shared by tests and the CLI: sum of every violation counter. */
export const totalViolations = (v: Violations): number => v.idleHauler + v.stuck + v.powerOutage + v.hoard + v.undefended + v.suicide + v.lone + v.homeRetreat;

export const unitKinds = Object.keys(UNIT_DEFS);

/** Median, shortest and longest match length in minutes, from match lengths in ticks (HAR-4). */
export function lengthReport(ticks: readonly number[]): { median: number; min: number; max: number; n: number } {
  const m = [...ticks].map((t) => t / (20 * 60)).sort((a, b) => a - b);
  if (m.length === 0) return { median: 0, min: 0, max: 0, n: 0 };
  const mid = m.length >> 1;
  const median = m.length % 2 ? (m[mid] as number) : ((m[mid - 1] as number) + (m[mid] as number)) / 2;
  return { median, min: m[0] as number, max: m[m.length - 1] as number, n: m.length };
}

/** Whether a median match length lands in the 12 to 20 minute target (HAR-4). */
export const inLengthTarget = (medianMinutes: number): boolean => medianMinutes >= 12 && medianMinutes <= 20;
