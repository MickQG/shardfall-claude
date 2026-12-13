import { unitDef } from '../data/defs';
import { FP } from '../sim';
import { armyPower } from './strength';

/**
 * Harassment (AI-39, AI-40): telling a harasser from a real fight, and who may chase it. Pure, but for KiteWatch, which
 * remembers what it saw at earlier decisions.
 */

/** An enemy group within HARASS_R tiles of an AI army may be a harasser (AI-39). */
export const HARASS_R = 12;
/** It kited when it moved away from the army while firing within the last KITE_WINDOW ticks (AI-39: 3 seconds). */
export const KITE_WINDOW = 60;
/** It out-ranges the army when its longest gun reaches at least OUTRANGE tiles farther than theirs: a tile's difference is no harassment. */
export const OUTRANGE = 1.5;
/** Chasers need CHASE_RATIO times the harassers' power (AI-40). */
export const CHASE_RATIO = 1.5;
/** A standing or gathering army answering harassers goes no farther than HARASS_LEASH tiles from where it stood (AI-40). */
export const HARASS_LEASH = 8;
/** Harassers not pushed off within HARASS_PATIENCE ticks while the army still loses value: it falls back (AI-40: 10 seconds). */
export const HARASS_PATIENCE = 200;

export interface Seen {
  id: number;
  kind: string;
  /** Fixed-point position, health and rank, as in a snapshot. */
  x: number;
  y: number;
  hp: number;
  rank?: number;
  /** What it is firing at, or -1. */
  target: number;
}

interface Pos {
  kind: string;
  x: number;
  y: number;
  hp: number;
  rank?: number;
}

const range = (kind: string): number => Math.max(unitDef(kind).weapon?.range ?? 0, unitDef(kind).weapon2?.range ?? 0);
const speed = (kind: string): number => unitDef(kind).speed;
/** A unit's longest gun (tiles). */
export const reachOf = range;
/** A proven harasser (AI-45) kited at KITE_SUSTAIN or more of the AI's decisions within KITE_WINDOW ticks, by its own move. */
export const KITE_SUSTAIN = 5;

/**
 * Whether an enemy unit stands beyond the reach of every one of the AI's units (fixed point; one of unknown kind reaches
 * nothing): it hits them, if it fires, without being hit (AI-45).
 */
function outOfReach(f: { x: number; y: number }, own: readonly { x: number; y: number; kind?: string }[]): boolean {
  return own.every((u) => Math.hypot(u.x - f.x, u.y - f.y) > (u.kind ? range(u.kind) : 0) * FP);
}

/**
 * Which enemy units kited lately (AI-39): at each decision, an enemy unit that is firing (it has a target) and is farther
 * from the nearest of the AI's armed units than at the previous decision moved away while firing.
 */
export class KiteWatch {
  private last = new Map<number, number>();
  private kitedAt = new Map<number, number>();
  /** Where each enemy unit stood at the last decision, and the ticks at which it kited by its own move (AI-45). */
  private lastAt = new Map<number, { x: number; y: number }>();
  private ownMoves = new Map<number, number[]>();

  /** Record one decision: the enemy units it sees and its own armed units (fixed point). */
  see(tick: number, foes: readonly Seen[], own: readonly { x: number; y: number; kind?: string }[]): void {
    const now = new Map<number, number>();
    const at = new Map<number, { x: number; y: number }>();
    const nearest = (x: number, y: number): number => {
      let d = Infinity;
      for (const u of own) d = Math.min(d, Math.hypot(u.x - x, u.y - y));
      return d;
    };
    for (const f of foes) {
      if (!unitDef(f.kind).weapon) continue;
      const d = nearest(f.x, f.y);
      if (d === Infinity) continue;
      now.set(f.id, d);
      at.set(f.id, { x: f.x, y: f.y });
      const was = this.last.get(f.id);
      if (was !== undefined && f.target >= 0 && d > was + FP / 16) this.kitedAt.set(f.id, tick);
      // Its own move took it away from the AI's units where they stand now, while firing: the AI backing off is no
      // kiting (AI-45).
      const from = this.lastAt.get(f.id);
      if (from !== undefined && f.target >= 0 && d > nearest(from.x, from.y) + FP / 16 && outOfReach(f, own)) this.ownMoves.set(f.id, [...(this.ownMoves.get(f.id) ?? []), tick]);
    }
    this.last = now;
    this.lastAt = at;
    for (const [id, t] of this.kitedAt) if (tick - t > KITE_WINDOW) this.kitedAt.delete(id);
    for (const [id, ts] of this.ownMoves) {
      const keep = ts.filter((t) => tick - t <= KITE_WINDOW);
      if (keep.length === 0) this.ownMoves.delete(id);
      else this.ownMoves.set(id, keep);
    }
  }

  /**
   * Whether this enemy unit kites on purpose (AI-45): within KITE_WINDOW ticks of `tick`, at KITE_SUSTAIN or more of the AI's
   * decisions, it moved away from the AI's units by its own move while firing, and stood beyond the reach of all of them.
   */
  kiting(id: number, tick: number): boolean {
    return (this.ownMoves.get(id) ?? []).filter((t) => tick - t <= KITE_WINDOW).length >= KITE_SUSTAIN;
  }

  /** Whether this enemy unit kited within KITE_WINDOW ticks of `tick`. */
  kited(id: number, tick: number): boolean {
    const t = this.kitedAt.get(id);
    return t !== undefined && tick - t <= KITE_WINDOW;
  }
}

/**
 * The units that make up most of an army's power (AI-39): its units from the most powerful down, until they hold more
 * than half its power.
 */
export function mainUnits<T extends Pos>(army: readonly T[]): T[] {
  const total = armyPower(army);
  const sorted = [...army].sort((a, b) => armyPower([b]) - armyPower([a]));
  const out: T[] = [];
  let p = 0;
  for (const u of sorted) {
    out.push(u);
    p += armyPower([u]);
    if (p > total / 2) break;
  }
  return out;
}

/**
 * Whether an enemy group is a harasser of an army (AI-39): it is weaker than the army, and it out-ranges (by OUTRANGE tiles) the units that
 * make up most of the army's power, or it is faster than them and one of it kited lately. An empty group is not.
 * `ownDefences`: the power of the AI's defences by the army, counted with it (AI-50).
 */
export function isHarasser(group: readonly Seen[], army: readonly Pos[], kited: (id: number) => boolean, ownDefences = 0): boolean {
  if (group.length === 0 || army.length === 0 || armyPower(group) >= armyPower(army) + ownDefences) return false;
  const main = mainUnits(army);
  const theirRange = Math.max(...group.map((f) => range(f.kind)));
  const theirSpeed = Math.max(...group.map((f) => speed(f.kind)));
  if (theirRange >= Math.max(...main.map((u) => range(u.kind))) + OUTRANGE) return true;
  return theirSpeed > Math.max(...main.map((u) => speed(u.kind))) && group.some((f) => kited(f.id));
}

/**
 * Whether an enemy group is a **proven harasser** (AI-45): the units making up most of its power fire on the move (SKM-3), or
 * at least half of them kite on purpose (KiteWatch.kiting). Out-ranging alone does not make one: an army that merely has
 * the longer guns and stands its ground is no proven harasser.
 */
export function provenHarasser(group: readonly { id: number; kind: string; hp: number; rank?: number; x: number; y: number }[], kiting: (id: number) => boolean): boolean {
  if (group.length === 0) return false;
  const main = mainUnits(group);
  // Walkers fire on the move too (WLK-5), but slowly come to fight: they are no harassers by that alone.
  if (main.every((f) => unitDef(f.kind).firesMoving && !unitDef(f.kind).walker)) return true;
  return main.filter((f) => kiting(f.id)).length * 2 >= main.length;
}

/** The units of an army that can catch or reach a group (AI-40): as fast as its fastest, or with at least its longest range. */
export function catchers<T extends Pos>(army: readonly T[], group: readonly { kind: string }[]): T[] {
  if (group.length === 0) return [];
  const s = Math.max(...group.map((f) => speed(f.kind)));
  const r = Math.max(...group.map((f) => range(f.kind)));
  return army.filter((u) => speed(u.kind) >= s || range(u.kind) >= r);
}

/** How an army answers harassers (AI-40): chase with its catchers when they have CHASE_RATIO times the harassers' power, else push as one body. */
export function harassAnswer<T extends Pos>(army: readonly T[], group: readonly Pos[]): { mode: 'chase'; chasers: T[] } | { mode: 'push' } {
  const ch = catchers(army, group);
  return ch.length > 0 && armyPower(ch) >= CHASE_RATIO * armyPower(group) ? { mode: 'chase', chasers: ch } : { mode: 'push' };
}

/** A point at most `leash` tiles from `home` toward `p` (tiles). */
export function leashed(home: { x: number; y: number }, p: { x: number; y: number }, leash = HARASS_LEASH): { x: number; y: number } {
  const d = Math.hypot(p.x - home.x, p.y - home.y);
  const k = d > leash ? leash / d : 1;
  return { x: home.x + (p.x - home.x) * k, y: home.y + (p.y - home.y) * k };
}
