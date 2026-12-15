import { buildingDef, isInfantry, unitDef } from '../data/defs';
import { FP } from './fixed';
import type { Building, State, Unit } from './state';
import { maxHpOf } from './units';

/**
 * Mending units in the field: the Shardborn Monolith regrows its owner's damaged units around it (SHB-47; the Choir did until round 10), and the Aegis
 * Motor Pool's repair drones mend up to three of its owner's non-infantry units near it (DRN-1), once a second. Integer arithmetic and
 * a fixed iteration order only.
 */

/** Ticks between repairs: the hit points a second are applied once a second (SHB-15, DRN-1). */
export const REPAIR_EVERY = 20;

/**
 * An area mender (the Monolith, SHB-47): once a second (REPAIR_EVERY), every damaged unit of its owner whose centre is within
 * `range` tiles of its centre, every kind and itself included, regrows `rate` hit points, in unit-list order. Each one
 * mended has a `mend` event marked `area`.
 */
function regrowArea(s: State, u: Unit, rate: number, range: number): void {
  if (u.hp <= 0) return;
  const reach = Math.round(range * FP);
  for (const v of s.units) {
    if (v.owner !== u.owner || v.hp <= 0) continue;
    const dx = v.x - u.x;
    const dy = v.y - u.y;
    if (Math.abs(dx) > reach || Math.abs(dy) > reach || dx * dx + dy * dy > reach * reach) continue;
    const max = maxHpOf(v.kind, v.rank);
    if (v.hp >= max) continue;
    v.hp = Math.min(max, v.hp + rate);
    s.events.push({ t: 'mend', x: v.x, y: v.y, owner: u.owner, id: u.id, to: v.id, area: true });
  }
}

/** Whether unit `v`'s centre is within `reach` (fixed-point) of building `b`'s footprint, measured from its nearest edge (DRN-1). */
function nearFootprint(b: Building, v: Unit, reach: number): boolean {
  const d = buildingDef(b.kind);
  const x0 = b.tx * FP;
  const y0 = b.ty * FP;
  const dx = Math.max(0, x0 - v.x, v.x - (x0 + d.w * FP));
  const dy = Math.max(0, y0 - v.y, v.y - (y0 + d.h * FP));
  return dx <= reach && dy <= reach && dx * dx + dy * dy <= reach * reach;
}

/**
 * Whether `v` is a unit building `b`'s drones may mend now (DRN-1): its owner's, alive, damaged and in reach, and not
 * infantry-class (`isInfantry`: the drones do not fix infantry squads or heavy infantry; owner, 2026-12-13).
 */
function droneMay(b: Building, v: Unit | undefined, reach: number): v is Unit {
  return !!v && v.owner === b.owner && v.hp > 0 && v.hp < maxHpOf(v.kind, v.rank) && !isInfantry(v.kind) && nearFootprint(b, v, reach);
}

/**
 * Repair drones (DRN-1). Between repairs a building keeps its picks, less those that died, left its reach or are whole.
 * Once a second it picks again: up to `count` of its owner's damaged units in reach, the smallest share of maximum health
 * first, then the most hit points missing, then the lowest id; each regains `rate` hit points, up to its maximum, with a
 * `mend` event from the building.
 */
function tickDrones(s: State, byId: ReadonlyMap<number, Unit>): void {
  const due = s.tick % REPAIR_EVERY === 0;
  for (const b of s.buildings) {
    const dr = buildingDef(b.kind).drones;
    if (!dr) continue;
    if (b.hp <= 0) {
      b.drones = [];
      continue;
    }
    const reach = Math.round(dr.range * FP);
    if (!due) {
      if (b.drones.length > 0) b.drones = b.drones.filter((id) => droneMay(b, byId.get(id), reach));
      continue;
    }
    const picks: { u: Unit; max: number }[] = [];
    for (const v of s.units) if (droneMay(b, v, reach)) picks.push({ u: v, max: maxHpOf(v.kind, v.rank) });
    // Share of health left compared as cross products, in integers.
    picks.sort((p, q) => p.u.hp * q.max - q.u.hp * p.max || q.max - q.u.hp - (p.max - p.u.hp) || p.u.id - q.u.id);
    const chosen = picks.slice(0, dr.count);
    for (const { u, max } of chosen) {
      u.hp = Math.min(max, u.hp + dr.rate);
      s.events.push({ t: 'mend', x: u.x, y: u.y, owner: b.owner, id: b.id, to: u.id });
    }
    b.drones = chosen.filter(({ u, max }) => u.hp < max).map(({ u }) => u.id);
  }
}

/**
 * One tick of menders, after combat: once a second, every area mender regrows the units around it (SHB-15); repair
 * drones keep or drop their picks every tick and mend once a second (DRN-1).
 */
export function tickMenders(s: State): void {
  if (s.tick % REPAIR_EVERY === 0) {
    for (const u of s.units) {
      const r = unitDef(u.kind).repair;
      if (r?.area) regrowArea(s, u, r.rate, r.range);
    }
  }
  if (!s.buildings.some((b) => buildingDef(b.kind).drones)) return;
  const byId = new Map<number, Unit>();
  for (const u of s.units) byId.set(u.id, u);
  tickDrones(s, byId);
}
