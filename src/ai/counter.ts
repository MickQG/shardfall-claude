import { canCrush, mayHit, pctOf, UNIT_DEFS, unitDef, type Faction } from '../data/defs';
import { catchers } from './harass';

/**
 * The right counter (AI-53; owner, round 9: "Ai should chase away units attacking it's harvesters and perpare the right
 * counter"). Pure: what beats the enemy units that hit its haulers, read from the data (damage table, armour, ranges,
 * speeds), never from a table of kinds.
 */

/** How long (ticks) an enemy unit that hit its haulers is remembered for the counter (AI-53: two minutes). */
export const COUNTER_MEMORY = 20 * 120;
/** The counter is kept at least this many times the cost of the raiders remembered (AI-53)... */
export const COUNTER_RATIO = 2;
/** ...but never more than this many units of it (alive and queued) are trained for it (AI-53). */
export const COUNTER_MAX = 4;

/**
 * Damage a second that a full-health unit of kind `kind` deals to a unit of kind `target`: its weapon's damage (times its
 * squad's figures, SQD-1) times the damage table's percentage for the target's armour, over its cooldown; 0 when its
 * weapon may not hit the target (air or ground, and a `hitOnlyBy` limit, SHB-40).
 */
export function dpsAgainst(kind: string, target: string): number {
  const d = unitDef(kind);
  const w = d.weapon;
  if (!w) return 0;
  const t = unitDef(target);
  if (!(t.armor === 'air' || t.air ? w.antiAir : w.antiGround)) return 0;
  if (!mayHit(w.type, !!d.hero, t.hitOnlyBy, !!w.highReach)) return 0;
  // The walkers' rails do less to infantry squads (WLK-17).
  const inf = w.vsInfantry !== undefined && !t.air && (t.squad ?? 1) > 1 ? w.vsInfantry / 100 : 1;
  return (w.damage * (d.squad ?? 1) * pctOf(w, t.armor, !t.air && (t.squad ?? 1) > 1) * inf * 20) / (100 * w.cooldown);
}

/**
 * The power of the cost in counterScore (AI-53): 2 would be Lanchester's square law for massed fights, where the cheapest
 * swarm always wins; 1 a duel. Between the two, a few units against a raiding party.
 */
export const COUNTER_MASS = 1.5;
/** Against an attacker that crushes it, a kind counts for this share of its score (AI-53): its squads scatter (AI-24), but lose. */
export const COUNTER_CRUSHED = 0.5;
/** An attacker that cannot hit a kind at all counts as dealing it this share of its damage (AI-53): its health is not infinite. */
export const COUNTER_UNHIT = 0.25;

/**
 * The share of its damage an attacker of kind `attacker` deals to a unit of kind `kind` (AI-53): the damage table's
 * percentage for that armour, as a fraction; COUNTER_UNHIT when it may not hit it at all.
 */
export function damageShare(attacker: string, kind: string): number {
  const a = unitDef(attacker);
  const w = a.weapon;
  const t = unitDef(kind);
  if (!w || !(t.armor === 'air' || t.air ? w.antiAir : w.antiGround) || !mayHit(w.type, !!a.hero, t.hitOnlyBy, !!w.highReach)) return COUNTER_UNHIT;
  return Math.max(COUNTER_UNHIT, pctOf(w, t.armor, !t.air && (t.squad ?? 1) > 1) / 100);
}

/**
 * How well a kind answers a group of attackers, for its price (AI-53): for each attacker, the damage a second it deals to
 * it times its own health over the share of the attacker's damage it takes (its armour), over its cost to the power
 * COUNTER_MASS; the attackers weighted by their cost. Against an attacker that drives over it (canCrush: BAL-1, WLK-4, HVY-2), COUNTER_CRUSHED of that.
 */
export function counterScore(kind: string, attackers: readonly string[]): number {
  const d = unitDef(kind);
  let s = 0;
  for (const a of attackers) s += ((dpsAgainst(kind, a) * d.hp) / damageShare(a, kind)) * unitDef(a).cost * (canCrush(a, kind) ? COUNTER_CRUSHED : 1);
  return s / d.cost ** COUNTER_MASS;
}

/**
 * The counter to these attackers (AI-53), of the kinds `cands`: the one with the best counterScore among those that can
 * catch or reach them (as fast as the fastest, or with at least the longest gun: the catchers of AI-40); when none can,
 * the best of all. Ties go to the cheaper, then the first in `cands`. Null when no kind can hit them.
 */
export function counterPick(cands: readonly string[], attackers: readonly string[]): string | null {
  if (attackers.length === 0) return null;
  const pos = (k: string): { kind: string; x: number; y: number; hp: number } => ({ kind: k, x: 0, y: 0, hp: unitDef(k).hp });
  const quick = catchers(cands.map(pos), attackers.map(pos)).map((u) => u.kind);
  const best = (ks: readonly string[]): string | null => {
    let pick: string | null = null;
    let bs = 0;
    for (const k of ks) {
      const s = counterScore(k, attackers);
      if (s > bs + 1e-12 || (pick !== null && Math.abs(s - bs) <= 1e-12 && unitDef(k).cost < unitDef(pick).cost)) {
        pick = k;
        bs = s;
      }
    }
    return pick;
  };
  return best(quick) ?? best(cands);
}

/**
 * How many units of `counter` it keeps, alive and queued, while raiders are remembered (AI-53): enough to be worth
 * COUNTER_RATIO times their cost, at most COUNTER_MAX.
 */
export function counterFloor(attackers: readonly string[], counter: string): number {
  const cost = attackers.reduce((s, a) => s + unitDef(a).cost, 0);
  return Math.min(COUNTER_MAX, Math.ceil((COUNTER_RATIO * cost) / unitDef(counter).cost));
}

/**
 * The kinds a player of `faction` may train now as a counter (AI-53): its armed kinds whose building and requirements it
 * has (`has`) and that `trains` allows; heroes, haulers, support units and weapons with a minimum range apart (artillery
 * cannot hit what is beside it, CMB-19).
 */
export function counterCandidates(faction: Faction, has: (building: string) => boolean, trains: (kind: string) => boolean = () => true): string[] {
  return Object.keys(UNIT_DEFS).filter((k) => {
    const d = unitDef(k);
    return d.faction === faction && !!d.weapon && !d.weapon.minRange && !d.hero && d.capacity === undefined && d.role !== 'support' && has(d.builtAt) && d.requires.every(has) && trains(k);
  });
}
