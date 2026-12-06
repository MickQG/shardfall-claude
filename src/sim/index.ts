import { buildingDef, unitDef } from '../data/defs';
import { boardUnits, tickCarriers, unloadUnits } from './carrier';
import { chase, chaseTile, fireSuperweapon, tickCombat } from './combat';
import { crush, isCrusher } from './crush';
import { mineRoots, PLANT_TICKS, UNPLANT_TICKS } from './crystal';
import { dirOf, dirVec, mayWalk, turnUnit } from './facing';
import { isLowPower, regrow, tickHaulers, updatePower } from './economy';
import { centerOf, FP, tileOf } from './fixed';
import { recomputeVisible, SIGHT_LINGER, VISIBLE, type VisionSource } from './fog';
import { Hasher } from './hash';
import { clearOrder, groupRoute, orderMove, ringTiles, separate, separateAir, servePathQueue, stepUnit } from './movement';
import { cancel, enqueue, place, sell, setRally, setRepair, tickProduction } from './production';
import { createState, Hv, STATS_EVERY, type Building, type State } from './state';
import type { BuildingSnap, Command, GameConfig, SimEvent, Snapshot, SuperweaponTimer } from './types';

export type { BuildingSnap, BuildingSpawn, Command, GameConfig, MapDef, PlayerSetup, PlayerSnap, PlayerStats, QueueSnap, SimEvent, Snapshot, StrikeTimer, SuperweaponTimer, UnitSnap, UnitSpawn } from './types';
export { auraBonus, boostBonus, damageAgainst } from './combat';
export { FOCUS_HEAVY_PCT, FOCUS_MAX, FOCUS_PCT, FOCUS_RANGE, PLANT_TICKS, PRISM_BOUNCE_PCT, PRISM_BOUNCE_RANGE, RESONANCE_BONUS, RESONANCE_BONUS_MAX, RESONANCE_LINK, RESONANCE_SHARE_MAX, RESONANCE_SHARE_PCT, UNPLANT_TICKS } from './crystal';
export { isMender, isVehicle, mayCarry, REPAIR_EVERY } from './carrier';
export { Rng } from './rng';
export { FP } from './fixed';
export { EXPLORED, VISIBLE } from './fog';
export { BUILD_RANGE, canPlace, type Footprint, type PlacementContext } from './placement';
export { canQueue } from './production';
export { QUEUE_MAX, STATS_EVERY } from './state';
export { maxHpOf, MAX_RANK, RANK_BONUS, rankFor, RANK_XP, squadAlive, unitDamage } from './units';
export { FIELDS_PER_TICK, GROUP_NEAR, GROUP_WORK, ORDERS_PER_TICK, PATH_WORK, PATHS_MAX, PATHS_PER_TICK } from './movement';

export const TICKS_PER_SECOND = 20;

export interface Game {
  readonly state: State;
}

export function createGame(cfg: GameConfig): Game {
  const state = createState(cfg);
  updatePower(state);
  updateFog(state);
  return { state };
}

export function submit(game: Game, cmd: Command): void {
  game.state.pending.push(cmd);
}

const isBuildingVisible = (s: State, fog: Uint8Array, b: Building): boolean => {
  const d = buildingDef(b.kind);
  for (let y = b.ty; y < b.ty + d.h; y++) for (let x = b.tx; x < b.tx + d.w; x++) if ((fog[y * s.grid.width + x] as number) & VISIBLE) return true;
  return false;
};

function buildingSnap(b: Building, detail: boolean): BuildingSnap {
  const d = buildingDef(b.kind);
  return {
    id: b.id,
    owner: b.owner,
    kind: b.kind,
    tx: b.tx,
    ty: b.ty,
    hp: b.hp,
    queue: detail ? b.queue.map((q) => ({ kind: q.kind, pct: Math.min(100, Math.floor((q.progress * 100) / Math.max(1, q.total))), ready: q.ready })) : [],
    repairing: b.repairing,
    rally: detail ? b.rally : null,
    charge: detail && d.superweapon ? Math.min(100, Math.floor((b.charge * 100) / d.superweapon.charge)) : 0,
    ...(b.pad ? { pad: [b.pad[0], b.pad[1]] as [number, number] } : {}),
  };
}

function updateFog(s: State): void {
  const { width, height } = s.grid;
  s.fog.forEach((fog, player) => {
    const sources: VisionSource[] = [];
    for (const u of s.units) if (u.owner === player) sources.push({ tx: tileOf(u.x), ty: tileOf(u.y), r: unitDef(u.kind).vision });
    for (const b of s.buildings) {
      if (b.owner !== player) continue;
      const d = buildingDef(b.kind);
      sources.push({ tx: b.tx + (d.w >> 1), ty: b.ty + (d.h >> 1), r: d.vision });
    }
    recomputeVisible(fog, width, height, sources, { until: s.sightUntil[player]!, tick: s.tick, linger: SIGHT_LINGER });

    // Remember enemy buildings that have been seen; forget ghosts whose tiles are in view and empty.
    const ghosts = s.players[player]?.ghosts;
    if (!ghosts) return;
    const live = new Set<number>();
    for (const b of s.buildings) {
      live.add(b.id);
      if (b.owner !== player && isBuildingVisible(s, fog, b)) ghosts.set(b.id, buildingSnap(b, false));
    }
    for (const [id, g] of ghosts) {
      if (live.has(id)) continue;
      const d = buildingDef(g.kind);
      let seen = false;
      for (let y = g.ty; y < g.ty + d.h && !seen; y++) for (let x = g.tx; x < g.tx + d.w; x++) if ((fog[y * width + x] as number) & VISIBLE) seen = true;
      if (seen) ghosts.delete(id);
    }
  });
}

function applyCommand(s: State, cmd: Command): void {
  // Any other order to a squad on its way to board replaces that (SQD-3).
  if ('units' in cmd && cmd.type !== 'board') for (const u of s.units) if (u.ride >= 0 && u.owner === cmd.player && cmd.units.includes(u.id)) u.ride = -1;
  switch (cmd.type) {
    case 'stop':
      for (const u of s.units) {
        if (u.owner !== cmd.player || !cmd.units.includes(u.id)) continue;
        clearOrder(u);
        u.target = -1;
        u.mode = 'idle';
        u.amove = -1;
        if (unitDef(u.kind).capacity !== undefined) {
          u.auto = false;
          u.dock = -1; // gives up its place at the pad (ECO-9)
        }
      }
      return;
    case 'scatter':
      return scatterUnits(s, cmd.player, cmd.units);
    case 'move':
      return moveUnits(s, cmd.player, cmd.units, cmd.x, cmd.y, 'move');
    case 'attackmove':
      return moveUnits(s, cmd.player, cmd.units, cmd.x, cmd.y, 'amove');
    case 'attack': {
      const target = s.units.find((q) => q.id === cmd.target && q.owner !== cmd.player) ?? s.buildings.find((q) => q.id === cmd.target && q.owner !== cmd.player);
      if (!target) return;
      // Carriers (the Field Mender) take attack orders too, fought through their passenger (SQD-8); an escort (the Choir)
      // follows the target at its own range (SHB-15).
      const attackers = s.units.filter((u) => u.owner === cmd.player && cmd.units.includes(u.id) && (unitDef(u.kind).weapon || unitDef(u.kind).carries || unitDef(u.kind).escort !== undefined));
      const group = groupRoute(s, attackers, chaseTile(s, target));
      for (const u of attackers) {
        u.auto = false;
        u.mode = 'attack';
        u.target = cmd.target;
        u.amove = -1;
        // Head for the target at once; a unit on the move keeps going until its new route is ready (SIM-10).
        chase(s, u, target, true, group);
      }
      return;
    }
    case 'superweapon':
      return fireSuperweapon(s, cmd.player, cmd.building, cmd.x, cmd.y);
    case 'harvest': {
      for (const u of s.units) {
        if (u.owner !== cmd.player || !cmd.units.includes(u.id) || unitDef(u.kind).capacity === undefined) continue;
        u.auto = true;
        u.hv = Hv.Idle;
        u.dock = -1;
        const i = tileOf(cmd.y) * s.grid.width + tileOf(cmd.x);
        if ((s.shards[i] as number) > 0) {
          orderMove(s, u, i, true); // keeps rolling until its new route is ready (SIM-10)
          u.hv = Hv.ToField;
          u.home = i; // this is its field now (ECO-8)
        } else clearOrder(u);
      }
      return;
    }
    case 'produce':
      return enqueue(s, cmd.player, cmd.source, cmd.kind);
    case 'cancel':
      return cancel(s, cmd.player, cmd.source, cmd.index);
    case 'place':
      return place(s, cmd.player, cmd.source, cmd.tx, cmd.ty);
    case 'sell':
      return sell(s, cmd.player, cmd.building);
    case 'repair':
      return setRepair(s, cmd.player, cmd.building, cmd.on);
    case 'rally':
      return setRally(s, cmd.player, cmd.building, cmd.x, cmd.y);
    case 'board':
      return boardUnits(s, cmd.player, cmd.units, cmd.carrier);
    case 'unload':
      return unloadUnits(s, cmd.player, cmd.units);
    default:
      return;
  }
}

/** How far a scattering unit runs from the group's centre, in tiles (CTL-9). */
export const SCATTER_TILES = 3;

/**
 * Scatter (CTL-9): each of the player's listed units is sent SCATTER_TILES straight away from the group's centre, so a
 * bunched army spreads out (against splash and artillery). A unit at the centre runs off in a direction picked from its id.
 * Integer only, so every browser agrees.
 */
function scatterUnits(s: State, player: number, ids: number[]): void {
  const mine = s.units.filter((u) => u.owner === player && ids.includes(u.id) && u.hp > 0);
  if (mine.length === 0) return;
  let cx = 0;
  let cy = 0;
  for (const u of mine) {
    cx += u.x;
    cy += u.y;
  }
  cx = Math.floor(cx / mine.length);
  cy = Math.floor(cy / mine.length);
  const g = s.grid;
  for (const u of mine) {
    const d = dirOf(u.x - cx, u.y - cy);
    const [vx, vy] = dirVec(d < 0 || Math.abs(u.x - cx) + Math.abs(u.y - cy) < FP / 4 ? (u.id * 61) % 256 : d);
    const x = Math.max(FP / 2, Math.min(g.width * FP - FP / 2, u.x + Math.trunc((vx * SCATTER_TILES * FP) / 4096)));
    const y = Math.max(FP / 2, Math.min(g.height * FP - FP / 2, u.y + Math.trunc((vy * SCATTER_TILES * FP) / 4096)));
    moveUnits(s, player, [u.id], x, y, 'move');
  }
}

function moveUnits(s: State, player: number, ids: number[], x: number, y: number, mode: 'move' | 'amove'): void {
  const mine = s.units.filter((u) => u.owner === player && ids.includes(u.id));
  if (mine.length === 0) return;
  // A channelled laser that fired within its last cooldown unplants before it walks (SHB-13).
  for (const u of mine) {
    const w = unitDef(u.kind).weapon;
    if (!w?.channel) continue;
    if (u.fired >= 0 && s.tick - u.fired <= w.cooldown) u.unplant = UNPLANT_TICKS;
    u.plant = 0;
  }
  const g = s.grid;
  const air = mine.filter((u) => unitDef(u.kind).air);
  const ground = mine.filter((u) => !unitDef(u.kind).air);
  for (const u of air) {
    const i = Math.max(0, Math.min(g.height - 1, tileOf(y))) * g.width + Math.max(0, Math.min(g.width - 1, tileOf(x)));
    u.auto = false;
    u.mode = mode;
    u.target = -1;
    u.amove = mode === 'amove' ? i : -1;
    orderMove(s, u, i, true);
  }
  const free = ringTiles(g, tileOf(x), tileOf(y), ground.length);
  const group = groupRoute(s, ground, free[0]);
  for (const u of ground) {
    u.auto = false;
    u.hv = Hv.Idle;
    u.dock = -1;
    u.mode = mode;
    u.target = -1;
    let bi = 0;
    let bd = Infinity;
    for (let i = 0; i < free.length; i++) {
      const gi = free[i] as number;
      const d = Math.abs(centerOf(gi % g.width) - u.x) + Math.abs(centerOf(Math.floor(gi / g.width)) - u.y);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    }
    const goal = free.splice(bi, 1)[0];
    if (goal === undefined) {
      clearOrder(u);
      continue;
    }
    u.amove = mode === 'amove' ? goal : -1;
    orderMove(s, u, goal, true, group);
  }
}

export function tick(game: Game): void {
  const s = game.state;
  s.events.length = 0;
  for (const cmd of s.pending) applyCommand(s, cmd);
  s.pending.length = 0;
  updatePower(s);
  tickProduction(s);
  tickCombat(s);
  tickCarriers(s);
  servePathQueue(s);
  tickHaulers(s);
  mineRoots(s);
  const moved = new Set<number>();
  for (const u of s.units) {
    const x = u.x;
    const y = u.y;
    // Slow turners turn first and walk only once they face their way (HERO-5).
    turnUnit(s, u);
    // An unplanting laser stays put until it is done (SHB-13).
    if (u.unplant > 0) u.unplant--;
    else if (mayWalk(s, u)) stepUnit(s, u);
    if (isCrusher(u) && (u.x !== x || u.y !== y)) moved.add(u.id);
    // A channelled laser plants once it has stood still long enough (SHB-13).
    if (unitDef(u.kind).weapon?.channel) u.plant = u.x !== x || u.y !== y ? 0 : Math.min(PLANT_TICKS, u.plant + 1);
  }
  crush(s, moved);
  separate(s);
  separateAir(s);
  regrow(s);
  updateFog(s);
  if (s.tick % STATS_EVERY === 0 && !s.over) sampleArmy(s);
  s.rng.nextU32();
  s.tick += 1;
}

/** Record each player's army value (unit cost scaled by health) for the score graph. */
function sampleArmy(s: State): void {
  s.players.forEach((p, i) => {
    let v = 0;
    for (const u of s.units) {
      if (u.owner !== i) continue;
      v += Math.floor((unitDef(u.kind).cost * u.hp) / unitDef(u.kind).hp);
      if (u.cargo) v += Math.floor((unitDef(u.cargo.kind).cost * u.cargo.hp) / unitDef(u.cargo.kind).hp);
    }
    p.stats.army.push(v);
  });
}

/**
 * Snapshot of the game. With a `viewer`, it is limited to what that player may see
 * (own entities always, enemies only on visible tiles) and carries their fog grid.
 * Without one it is the god view (tests, replays).
 */
export function snapshot(game: Game, viewer?: number): Snapshot {
  const s = game.state;
  const { cfg, units, buildings, fog } = s;
  const w = cfg.map.width;
  const god = viewer === undefined;
  const vf = god ? null : (fog[viewer] as Uint8Array);
  const visibleUnits = units.filter((u) => vf === null || u.owner === viewer || ((vf[tileOf(u.y) * w + tileOf(u.x)] as number) & VISIBLE) !== 0);
  const visibleBuildings = buildings.filter((b) => vf === null || b.owner === viewer || isBuildingVisible(s, vf, b));
  const shown = new Set(visibleBuildings.map((b) => b.id));
  const shards = new Uint16Array(s.shards.length);
  for (let i = 0; i < shards.length; i++) if (vf === null || (vf[i] as number) !== 0) shards[i] = s.shards[i] as number;
  return {
    tick: s.tick,
    mapWidth: w,
    mapHeight: cfg.map.height,
    heights: cfg.map.heights,
    units: visibleUnits.map((u) => ({
      id: u.id, owner: u.owner, kind: u.kind, x: u.x, y: u.y, hp: u.hp, load: u.load, rank: u.rank, target: u.target,
      dest: u.goal >= 0 ? [u.goal % w, Math.floor(u.goal / w)] : null,
      ...(unitDef(u.kind).turnRate ? { facing: u.facing } : {}),
      ...(u.hv === Hv.Unload && u.auto ? { dock: u.dock } : {}),
      ...(u.cargo ? { cargo: { id: u.cargo.id, kind: u.cargo.kind, hp: u.cargo.hp, rank: u.cargo.rank } } : {}),
      ...(u.mend >= 0 ? { mend: u.mend } : {}),
      ...(u.plant >= PLANT_TICKS && unitDef(u.kind).weapon?.channel ? { planted: true as const } : {}),
    })),
    buildings: visibleBuildings.map((b) => buildingSnap(b, god || b.owner === viewer)),
    ghosts: god ? [] : [...(s.players[viewer]?.ghosts.values() ?? [])].filter((g) => !shown.has(g.id)),
    shards,
    events: viewerEvents(s, vf),
    over: s.over,
    winner: s.winner,
    players: s.players.map((p, i) => (god || i === viewer ? { faction: p.faction, credits: p.credits, powerOut: p.powerOut, powerIn: p.powerIn } : { faction: p.faction, credits: 0, powerOut: 0, powerIn: 0 })),
    stats: god || s.over ? s.players.map((p) => ({ ...p.stats, army: [...p.stats.army] })) : null,
    superweapons: superweaponTimers(s),
    strikes: s.strikes.map((k) => ({ owner: k.owner, kind: k.kind, left: Math.max(0, k.hit - s.tick), x: k.x, y: k.y, r: k.radius / FP })),
    viewer: viewer ?? null,
    fog: vf ? vf.slice() : null,
  };
}

/**
 * The events a viewer gets: those on tiles they can see. A superweapon launch also reaches whoever can see its target,
 * marked `unseen` when its launch site is out of their sight (SW-2).
 */
function viewerEvents(s: State, vf: Uint8Array | null): SimEvent[] {
  if (vf === null) return s.events;
  const w = s.cfg.map.width;
  const h = s.cfg.map.height;
  const sees = (x: number, y: number): boolean => ((vf[Math.max(0, Math.min(h - 1, tileOf(y))) * w + Math.max(0, Math.min(w - 1, tileOf(x)))] as number) & VISIBLE) !== 0;
  const out: SimEvent[] = [];
  for (const e of s.events) {
    if (sees(e.x, e.y)) out.push(e);
    else if (e.t === 'launch' && sees(e.tx, e.ty)) out.push({ ...e, unseen: true });
  }
  return out;
}

/** Every finished superweapon's countdown (SW-1), in building order. */
function superweaponTimers(s: State): SuperweaponTimer[] {
  const out: SuperweaponTimer[] = [];
  for (const b of s.buildings) {
    const sw = buildingDef(b.kind).superweapon;
    if (!sw) continue;
    const left = Math.max(0, sw.charge - b.charge);
    out.push({ id: b.id, owner: b.owner, kind: b.kind, left, paused: left > 0 && isLowPower(s, b.owner) });
  }
  return out;
}

export function hash(game: Game): number {
  const s = game.state;
  const h = new Hasher().int(s.tick).int(s.rng.state).int(s.cfg.map.width).int(s.cfg.map.height);
  for (const v of s.cfg.map.heights) h.int(v);
  for (const v of s.grid.blocked) h.int(v);
  for (const u of s.units) h.int(u.id).int(u.owner).int(u.x).int(u.y).int(u.hp).int(u.path.length).int(u.goal).int(u.waiting ? 1 : 0).int(u.load).int(u.hv).int(u.dock).int(u.queuedAt).int(u.dockTries).int(u.home).int(u.auto ? 1 : 0).int(u.target).int(u.cooldown).int(u.cooldown2).int(u.amove).int(u.sinceHurt > 100 ? 100 : u.sinceHurt).int(u.mode.length).int(u.xp).int(u.rank).int(u.facing);
  // Carriers and their passengers (SQD-3, NET-7): who rides where, in what state, and what each mender mends.
  // Only units that take part add to the hash, so games without them hash as before.
  for (const u of s.units) {
    if (u.ride < 0 && u.mend < 0 && !u.cargo) continue;
    h.int(u.id).int(u.ride).int(u.mend);
    const r = u.cargo;
    if (r) h.int(r.id).int(r.hp).int(r.target).int(r.cooldown).int(r.xp).int(r.rank);
    else h.int(-1);
  }
  // Shardborn state (SHB-10, SHB-13): only kinds that have it add to the hash, so games without them hash as before.
  for (const u of s.units) if (u.plant > 0 || u.unplant > 0 || u.fired >= 0) h.int(u.id).int(u.plant).int(u.unplant).int(u.fired);
  for (const b of s.buildings) if (b.mined > 0) h.int(b.id).int(b.mined);
  for (const b of s.buildings) {
    h.int(b.id).int(b.owner).int(b.tx).int(b.ty).int(b.hp).int(b.pad ? b.pad[1] * s.grid.width + b.pad[0] : -1).int(b.queue.length).int(b.charge).int(b.cooldown).int(b.target);
    for (const q of b.queue) h.int(q.progress).int(q.ready ? 1 : 0);
  }
  for (const p of s.players) {
    h.int(p.credits).int(p.powerOut).int(p.powerIn);
    const st = p.stats;
    h.int(st.unitsBuilt).int(st.unitsLost).int(st.buildingsBuilt).int(st.buildingsLost).int(st.shardsGathered).int(st.army.length).int(st.army[st.army.length - 1] ?? 0);
  }
  for (const f of s.fog) for (const v of f) h.int(v);
  for (const v of s.shards) h.int(v);
  for (const p of s.projectiles) h.int(p.hit).int(p.targetId).int(p.damage);
  for (const k of s.strikes) h.int(k.hit).int(k.x).int(k.y);
  for (const u of s.sightUntil) for (const v of u) h.int(v);
  h.int(s.over ? 1 : 0).int(s.winner ?? -1);
  return h.value;
}
