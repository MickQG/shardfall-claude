import { UNIT_DEFS, unitDef, type Faction } from '../data/defs';
import { FP, maxHpOf, type Command, type UnitSnap } from '../sim';

/**
 * How the AI uses its support unit, the Shardborn Choir (an area healer, `repair.area`; SHB-15, SHB-28): it trains one
 * for every CHOIR_PER of its armed heavy-armour units, at most CHOIR_MAX, outside the fighting mix; each follows the group
 * of tanks nearest it and, with that group fighting, escorts it (SHB-15); a badly damaged tank falls back to its nearest
 * Choir until healed, and Choirs near a retreating group go back with it. The Aegis and Vrax have no support unit (the
 * Field Mender, AI-29, was retired with HRN-7). Plain data in, ordinary commands out; deterministic (no clock, no randomness).
 */

/**
 * Armed armour per Choir, and the most Choirs, alive and queued, an AI keeps (SHB-28; owner, 2026-12-06, round 5: "Shardborn
 * ai is building too many choirs more effort on attacking units"). It counts its armed heavy-armour units, heroes aside.
 */
export const CHOIR_PER = 7;
export const CHOIR_MAX = 2;
/** A tank below this share of its health falls back to its nearest support unit, and rejoins at SUPPORT_DONE. */
export const SUPPORT_FALLBACK = 0.5;
export const SUPPORT_DONE = 0.9;
/** A support unit's tank group: the tanks within this many tiles of the tank nearest it. */
export const TANK_GROUP_R = 6;
/** A support unit follows when it is this many tiles from its group's middle. */
export const SUPPORT_LEASH = 3;
/** An escort with its group fighting is ordered at the enemy again only when its order and place are this many tiles from the fighting unit (SHB-15). */
export const ESCORT_ORDER_R = 6;

/** The faction's support kind (the Shardborn Choir, an area healer), or null (the Aegis and Vrax have none). */
export const supportOf = (faction: Faction): string | null => Object.keys(UNIT_DEFS).find((k) => unitDef(k).faction === faction && unitDef(k).repair !== undefined) ?? null;

const d2 = (a: { x: number; y: number }, b: { x: number; y: number }): number => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
const frac = (u: UnitSnap): number => u.hp / maxHpOf(u.kind, u.rank);
const tile = (v: number): number => Math.floor(v / FP);

/** Whether a unit counts as a tank for following and the fallback: a tank that is not a hero. */
export const isTank = (kind: string): boolean => unitDef(kind).role === 'tank' && !unitDef(kind).hero;

/** Whether a unit counts toward the Choirs an AI wants (SHB-28): armed heavy armour, walkers included, heroes aside. */
export const countsForChoir = (kind: string): boolean => !!unitDef(kind).weapon && unitDef(kind).armor === 'heavy' && !unitDef(kind).hero;

/** How many more Choirs an AI wants (SHB-28): one per CHOIR_PER counted units, alive and queued, at most CHOIR_MAX, less those it has or has queued. */
export function choirsWanted(counted: number, choirs: number): number {
  return Math.max(0, Math.min(CHOIR_MAX, Math.floor(counted / CHOIR_PER)) - choirs);
}

export interface SupportTurn {
  /** Orders: fallbacks, then following and escorting. */
  orders: Command[];
  /** Units taken out of the army for this turn: tanks falling back to be healed. */
  busy: Set<number>;
}

/** The AI's memory of its support units between turns. */
export class SupportPlan {
  /** Tanks falling back to be healed. */
  private mending = new Set<number>();

  constructor(
    private readonly player: number,
    readonly kind: string | null,
  ) {}

  /**
   * One turn: `own` are the AI's units in its snapshot, `foes` the enemies it sees, `army` its army (units that can
   * fight, scouts excluded), `fallback` whether its tanks fall back to be healed (not for the steamroll opponent, HAR-5).
   */
  turn(tick: number, own: readonly UnitSnap[], foes: readonly UnitSnap[], army: readonly UnitSnap[], fallback: boolean): SupportTurn {
    const orders: Command[] = [];
    const busy = new Set<number>();
    const helpers = own.filter((u) => u.kind === this.kind);
    if (!this.kind || helpers.length === 0) {
      this.mending.clear();
      return { orders, busy };
    }
    const nearest = (t: UnitSnap): UnitSnap => helpers.slice().sort((a, b) => d2(a, t) - d2(b, t) || a.id - b.id)[0] as UnitSnap;

    const tanks = army.filter((u) => isTank(u.kind));
    // Fallback: a badly damaged tank goes to its nearest support unit and stays out of the army until healed.
    for (const id of [...this.mending]) {
      const t = tanks.find((u) => u.id === id);
      if (!t || !fallback || frac(t) >= SUPPORT_DONE) this.mending.delete(id);
    }
    if (fallback) {
      for (const t of tanks) {
        const near = nearest(t);
        if (this.mending.has(t.id)) {
          busy.add(t.id);
          // Keep close to it as it moves.
          if (d2(near, t) > (2.5 * FP) ** 2 && (tick + t.id) % 40 < 20) orders.push(this.move([t.id], near));
          continue;
        }
        if (frac(t) >= SUPPORT_FALLBACK) continue;
        this.mending.add(t.id);
        busy.add(t.id);
        orders.push(this.move([t.id], near));
      }
    }

    // Follow: each support unit sticks with the group of tanks nearest it (the tanks still fighting within TANK_GROUP_R
    // tiles of the nearest one), within SUPPORT_LEASH tiles of its middle; with no tank fighting, with the army's middle.
    const lead = tanks.filter((u) => !busy.has(u.id));
    const rest = lead.length > 0 ? lead : army.filter((u) => !busy.has(u.id));
    if (rest.length > 0) {
      // A support unit with tanks falling back to it waits for them.
      const waited = new Set([...this.mending].map((id) => tanks.find((u) => u.id === id)).filter((u): u is UnitSnap => !!u).map((t) => nearest(t).id));
      for (const m of helpers) {
        if (waited.has(m.id) || (tick + m.id) % 20 >= 10) continue;
        const near = rest.slice().sort((a, b) => d2(a, m) - d2(b, m) || a.id - b.id)[0]!;
        const group = lead.length > 0 ? rest.filter((u) => d2(u, near) <= (TANK_GROUP_R * FP) ** 2) : rest;
        // An escort (the Choir, SHB-15) with a unit of its group fighting attack-moves at that unit's target, so the
        // simulation's escort keeps it 2 tiles behind the front of the fight; it is given the order again only once it
        // has neither such an order nor a place near the fighting unit.
        const fighting = unitDef(m.kind).escort ? group.find((u) => u.target >= 0 && foes.some((f) => f.id === u.target)) : undefined;
        if (fighting) {
          const foe = foes.find((f) => f.id === fighting.target)!;
          const placed = m.dest !== null ? Math.hypot(m.dest[0] - tile(fighting.x), m.dest[1] - tile(fighting.y)) <= ESCORT_ORDER_R : d2(m, fighting) <= (ESCORT_ORDER_R * FP) ** 2;
          if (!placed) orders.push({ type: 'attackmove', player: this.player, units: [m.id], x: foe.x, y: foe.y });
          continue;
        }
        const centre = { x: Math.round(group.reduce((s, u) => s + u.x, 0) / group.length), y: Math.round(group.reduce((s, u) => s + u.y, 0) / group.length) };
        if (d2(m, centre) > (SUPPORT_LEASH * FP) ** 2) orders.push(this.move([m.id], centre));
      }
    }
    return { orders, busy };
  }

  private move(ids: number[], to: { x: number; y: number }): Command {
    return { type: 'move', player: this.player, units: ids, x: Math.round(to.x), y: Math.round(to.y) };
  }

  /** Tanks falling back to be healed now: for tests. */
  get fallingBack(): readonly number[] {
    return [...this.mending];
  }
}
