import { buildingDef, unitDef } from '../data/defs';
import { centerOf, FP, isqrt } from './fixed';
import { isBlocked } from './path';
import type { Player, State, Unit } from './state';

/**
 * The Shardborn's rules (spec 035, SHB-8 to SHB-16) that are not plain combat: Resonance links, Shatter, Rooted mining and
 * the Starfall Engine's shard patch, plus the constants of Refraction, the Lens Array's laser and Focus. Every rule keys
 * off a data field (`resonant`, `link`, `shatter`, `mines`, `seeds`, `channel`, prism damage), never a faction or kind
 * check, so Aegis and Vrax are untouched. Integer arithmetic and a fixed iteration order only.
 */

/** Refraction (SHB-8): a prism hit bounces to the nearest other enemy unit within this distance of the first, fixed point (2.5 tiles). */
export const PRISM_BOUNCE_RANGE = (5 * FP) / 2;
/** Refraction (SHB-8): the bounce deals this percent of what the weapon would deal the second unit. */
export const PRISM_BOUNCE_PCT = 50;

/** Resonance (SHB-9): units whose centres are within this many tiles are linked. */
export const RESONANCE_LINK = 3;
/** Resonance (SHB-9): percent of the damage a linked unit takes from an enemy that goes to its allies instead... */
export const RESONANCE_SHARE_PCT = 20;
/** ...spread over at most this many of them, nearest first. */
export const RESONANCE_SHARE_MAX = 4;
/** Resonance (SHB-9): percent more damage per linked ally, up to RESONANCE_BONUS_MAX. */
export const RESONANCE_BONUS = 3;
export const RESONANCE_BONUS_MAX = 12;

/** The Lens Array's laser (SHB-13): ticks it must stand still before it fires (planting), and stays put after a move order (unplanting). */
export const PLANT_TICKS = 10;
export const UNPLANT_TICKS = 10;
/** Focus (SHB-14): lenses within this many tiles of the group's lowest-id lens join, at most FOCUS_MAX of them... */
export const FOCUS_RANGE = 4;
export const FOCUS_MAX = 4;
/** ...and the joined beam deals the lenses' summed damage raised by this percent for each lens that joins the lead. */
export const FOCUS_PCT = 25;
/** ...and against heavy armour by this percent more for each lens that joins (owner, 2026-12-06: a joined beam burns armour). */
export const FOCUS_HEAVY_PCT = 25;

/** Shatter (SHB-11): how far (tiles, Chebyshev) shards look for open ground when a unit dies where none could stand. */
export const SHATTER_SPREAD = 2;
/** The most shards a tile holds (its store is 16 bits). */
export const TILE_MAX = 65535;

/** Each resonant unit's linked allies this tick, nearest first (ties to the lower id), worked out once per state and tick (SHB-9). */
const linkCache = new WeakMap<State, { tick: number; links: Map<number, Unit[]> }>();

const d2 = (a: Unit, b: Unit): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

/**
 * Resonance links (SHB-9): two living resonant units of the same owner are linked when their centres are within
 * RESONANCE_LINK tiles, or when both are within a Monolith's link reach of the same Monolith of that owner (SHB-47), the Monolith included.
 */
function links(s: State): Map<number, Unit[]> {
  const c = linkCache.get(s);
  if (c && c.tick === s.tick) return c.links;
  const out = new Map<number, Unit[]>();
  const res = s.units.filter((u) => u.hp > 0 && unitDef(u.kind).resonant);
  if (res.length > 1) {
    const near = new Map<number, Set<Unit>>();
    const link = (a: Unit, b: Unit): void => {
      let sa = near.get(a.id);
      if (!sa) near.set(a.id, (sa = new Set()));
      sa.add(b);
      let sb = near.get(b.id);
      if (!sb) near.set(b.id, (sb = new Set()));
      sb.add(a);
    };
    // Pairs within the link distance: bucket by cells as wide as it, and look only at the neighbouring cells.
    const cell = RESONANCE_LINK * FP;
    const r2 = cell * cell;
    const cols = Math.ceil((s.grid.width * FP) / cell) + 1;
    const buckets = new Map<number, Unit[]>();
    const key = (u: Unit): number => Math.floor(u.y / cell) * cols + Math.floor(u.x / cell);
    for (const u of res) {
      const k = key(u);
      const list = buckets.get(k);
      if (list) list.push(u);
      else buckets.set(k, [u]);
    }
    for (const a of res) {
      const cx = Math.floor(a.x / cell);
      const cy = Math.floor(a.y / cell);
      for (let y = cy - 1; y <= cy + 1; y++)
        for (let x = cx - 1; x <= cx + 1; x++) {
          for (const b of buckets.get(y * cols + x) ?? []) if (b.id > a.id && a.owner === b.owner && d2(a, b) <= r2) link(a, b);
        }
    }
    for (const ch of res) {
      const reach = unitDef(ch.kind).link;
      if (!reach) continue;
      const cr2 = (reach * FP) ** 2;
      const members = res.filter((u) => u.owner === ch.owner && d2(u, ch) <= cr2);
      for (let i = 0; i < members.length; i++) for (let j = i + 1; j < members.length; j++) link(members[i] as Unit, members[j] as Unit);
    }
    for (const u of res) {
      const set = near.get(u.id);
      if (set) out.set(u.id, [...set].sort((a, b) => d2(u, a) - d2(u, b) || a.id - b.id));
    }
  }
  linkCache.set(s, { tick: s.tick, links: out });
  return out;
}

/** The living allies a resonant unit is linked to this tick, nearest first (SHB-9). */
export function linkedAllies(s: State, u: Unit): Unit[] {
  if (!unitDef(u.kind).resonant) return [];
  return (links(s).get(u.id) ?? []).filter((a) => a.hp > 0);
}

/** The damage bonus, percent, a unit gets from Resonance (SHB-9): RESONANCE_BONUS per linked ally, up to RESONANCE_BONUS_MAX. */
export function resonanceBonus(s: State, u: Unit): number {
  if (!unitDef(u.kind).resonant) return 0;
  return Math.min(RESONANCE_BONUS_MAX, RESONANCE_BONUS * linkedAllies(s, u).length);
}

/**
 * How damage `amount` from an enemy to resonant unit `u` is shared (SHB-9): RESONANCE_SHARE_PCT of it, rounded down, goes
 * to up to RESONANCE_SHARE_MAX of its linked allies, nearest first, split evenly with the remainder to the nearest. Returns
 * what `u` keeps and each ally's part; no allies, nothing shared. Allies `may` refuses (one the damage's weapon could not hit,
 * SHB-40) take no part.
 */
export function shareOut(s: State, u: Unit, amount: number, may: (a: Unit) => boolean = () => true): { keep: number; parts: [Unit, number][] } {
  const allies = linkedAllies(s, u).filter(may).slice(0, RESONANCE_SHARE_MAX);
  const share = Math.floor((amount * RESONANCE_SHARE_PCT) / 100);
  if (allies.length === 0 || share <= 0) return { keep: amount, parts: [] };
  const each = Math.floor(share / allies.length);
  const rest = share - each * allies.length;
  return { keep: amount - share, parts: allies.map((a, i) => [a, each + (i === 0 ? rest : 0)] as [Unit, number]) };
}

/** Scan position `k` of `n`, from the far end for player 1, so mirrored bases act as mirror images (MAP-4). */
const scan = (owner: number, k: number, n: number): number => (owner % 2 === 1 ? n - 1 - k : k);

/** Add shards to a tile, up to TILE_MAX; returns how many it took. Its seed amount is unchanged, so they never regrow (SHB-11, SHB-16). */
function addShards(s: State, i: number, amount: number): number {
  const cur = s.shards[i] as number;
  const add = Math.max(0, Math.min(amount, TILE_MAX - cur));
  s.shards[i] = cur + add;
  return add;
}

/**
 * Shatter (SHB-11): a unit with a `shatter` share that dies leaves that percent of its cost, rounded down, as shards on its
 * tile, or, where no ground unit could stand, on the nearest tile within SHATTER_SPREAD tiles where one could (ties by a
 * scan mirrored for player 1); with none, they are lost. A `shatter` event marks where they formed.
 */
export function shatter(s: State, u: Unit): void {
  const pct = unitDef(u.kind).shatter;
  if (!pct) return;
  const amount = Math.floor((unitDef(u.kind).cost * pct) / 100);
  if (amount <= 0) return;
  const g = s.grid;
  const tx = Math.max(0, Math.min(g.width - 1, Math.floor(u.x / FP)));
  const ty = Math.max(0, Math.min(g.height - 1, Math.floor(u.y / FP)));
  let at = -1;
  if (!isBlocked(g, tx, ty)) at = ty * g.width + tx;
  else {
    const side = 2 * SHATTER_SPREAD + 1;
    let best = Infinity;
    for (let k = 0; k < side * side; k++) {
      const j = scan(u.owner, k, side * side);
      const dx = (j % side) - SHATTER_SPREAD;
      const dy = Math.floor(j / side) - SHATTER_SPREAD;
      if (isBlocked(g, tx + dx, ty + dy)) continue;
      const d = dx * dx + dy * dy;
      if (d < best) {
        best = d;
        at = (ty + dy) * g.width + tx + dx;
      }
    }
  }
  if (at < 0) return;
  const added = addShards(s, at, amount);
  if (added > 0) s.events.push({ t: 'shatter', x: centerOf(at % g.width), y: centerOf(Math.floor(at / g.width)), owner: u.owner, amount: added });
}

/**
 * Rooted mining (SHB-10): every `mines.every` ticks each building with a `mines` entry takes up to `mines.take` shards from
 * the first tile of its reach (its footprint and `mines.reach` tiles round it, Chebyshev) that still has shards, in a scan
 * order run from the far end for player 1. It pays its owner at the owner's income bonus, exact over all it has mined as a
 * delivery is over its load (AI-28), and the shards count as gathered.
 */
export function mineRoots(s: State): void {
  const g = s.grid;
  for (const b of s.buildings) {
    const m = buildingDef(b.kind).mines;
    if (!m || s.tick % m.every !== 0 || b.hp <= 0) continue;
    const d = buildingDef(b.kind);
    const x0 = Math.max(0, b.tx - m.reach);
    const y0 = Math.max(0, b.ty - m.reach);
    const x1 = Math.min(g.width - 1, b.tx + d.w - 1 + m.reach);
    const y1 = Math.min(g.height - 1, b.ty + d.h - 1 + m.reach);
    const cols = x1 - x0 + 1;
    const n = cols * (y1 - y0 + 1);
    for (let k = 0; k < n; k++) {
      const j = scan(b.owner, k, n);
      const i = (y0 + Math.floor(j / cols)) * g.width + x0 + (j % cols);
      const have = s.shards[i] as number;
      if (have === 0) continue;
      const take = Math.min(m.take, have);
      s.shards[i] = have - take;
      const pl = s.players[b.owner] as Player | undefined;
      if (pl) {
        const worth = (v: number): number => Math.floor((v * (100 + pl.bonus)) / 100);
        const earned = worth(b.mined + take) - worth(b.mined);
        pl.credits += earned;
        pl.stats.shardsGathered += earned;
      }
      b.mined += take;
      s.events.push({ t: 'mine', x: (b.tx * 2 + d.w) * (FP / 2), y: (b.ty * 2 + d.h) * (FP / 2), owner: b.owner, id: b.id, amount: take });
      break;
    }
  }
}

/**
 * The Starfall Engine's shard patch (SHB-16): each tile whose centre lies within `seeds.radius` tiles of the impact (x, y),
 * fixed point, and where a ground unit could stand gains `seeds.amount` shards, which never regrow.
 */
export function seedPatch(s: State, x: number, y: number, seeds: { radius: number; amount: number }): void {
  const g = s.grid;
  const r = Math.round(seeds.radius * FP);
  const reach = Math.ceil(seeds.radius) + 1;
  const cx = Math.floor(x / FP);
  const cy = Math.floor(y / FP);
  for (let ty = cy - reach; ty <= cy + reach; ty++)
    for (let tx = cx - reach; tx <= cx + reach; tx++) {
      if (isBlocked(g, tx, ty)) continue;
      const dx = centerOf(tx) - x;
      const dy = centerOf(ty) - y;
      if (dx * dx + dy * dy > r * r) continue;
      addShards(s, ty * g.width + tx, seeds.amount);
    }
}

/** Integer distance between two units' centres, fixed point. */
export const centreDist = (a: { x: number; y: number }, b: { x: number; y: number }): number => isqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
