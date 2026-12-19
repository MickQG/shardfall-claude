import { buildingDef, counters, isInfantry, pctOf, mayHit, UNGUIDED_HIT_RADIUS, unitDef, type ArmorType, type DamageType, type UnitDef, type WeaponDef } from '../data/defs';
import { FP, isqrt, tileOf } from './fixed';
import { VISIBLE } from './fog';
import { clearOrder, orderMove } from './movement';
import { isLowPower } from './economy';
import { faces, facesPoint } from './facing';
import { removeBuilding } from './production';
import type { Building, GroupRoute, Projectile, State, Strike, Unit } from './state';
import { centreDist, FOCUS_HEAVY_PCT, FOCUS_MAX, FOCUS_PCT, FOCUS_RANGE, PLANT_TICKS, PRISM_BOUNCE_PCT, PRISM_BOUNCE_RANGE, resonanceBonus, seedPatch, shareOut, shatter } from './crystal';
import { ELITE_REPAIR, gainXp, MAX_RANK, maxHpOf, missileDamage, unitDamage } from './units';

type Entity = Unit | Building;
const isBuilding = (e: Entity): e is Building => 'tx' in e;

/** Ticks between launching a superweapon and its impact. */
export const SUPERWEAPON_DELAY = 60;
/** Ticks without damage before regeneration starts. */
export const REGEN_DELAY = 100;

const rangeFp = (w: WeaponDef): number => Math.round(w.range * FP);
/** Its minimum range (CMB-19), fixed point: 0 for most weapons. */
const minRangeFp = (w: WeaponDef): number => Math.round((w.minRange ?? 0) * FP);

function pos(e: Entity): { x: number; y: number } {
  if (!isBuilding(e)) return { x: e.x, y: e.y };
  const d = buildingDef(e.kind);
  return { x: (e.tx + d.w / 2) * FP, y: (e.ty + d.h / 2) * FP };
}

const armorOf = (e: Entity): ArmorType => (isBuilding(e) ? 'structure' : unitDef(e.kind).armor);

/** Distance from a point to the edge of an entity, in fixed-point units (0 if inside). */
function distTo(ax: number, ay: number, e: Entity): number {
  if (isBuilding(e)) {
    const d = buildingDef(e.kind);
    const dx = Math.max(e.tx * FP - ax, ax - (e.tx + d.w) * FP, 0);
    const dy = Math.max(e.ty * FP - ay, ay - (e.ty + d.h) * FP, 0);
    return isqrt(dx * dx + dy * dy);
  }
  const dx = e.x - ax;
  const dy = e.y - ay;
  return Math.max(0, isqrt(dx * dx + dy * dy) - unitDef(e.kind).radius);
}

/**
 * Whether weapon `w` can target `e`: its air or ground reach, and a unit's `hitOnlyBy` limit (SHB-40), which a `hero`'s
 * weapons may pass.
 */
export function canHit(w: Pick<WeaponDef, 'type' | 'antiAir' | 'antiGround' | 'highReach'>, e: Entity, hero = false): boolean {
  if (!(armorOf(e) === 'air' ? w.antiAir : w.antiGround)) return false;
  return isBuilding(e) || mayHit(w.type, hero, unitDef(e.kind).hitOnlyBy, !!w.highReach);
}

/**
 * What a hit came from, for the `hitOnlyBy` limit (SHB-40): its weapon's damage type, whether a hero fired it, and whether
 * the weapon reaches high flyers (`highReach`).
 */
type By = { type: DamageType; hero: boolean; high?: boolean };

/** Whether damage from `by` may land on `e` (SHB-40); damage with no `by` (a superweapon's strike) always may. */
const mayHurt = (e: Entity, by?: By): boolean => !by || isBuilding(e) || mayHit(by.type, by.hero, unitDef(e.kind).hitOnlyBy, !!by.high);

/** Whether unit `u` is a hero, whose weapons pass the `hitOnlyBy` limit (SHB-40). */
const heroic = (u?: Unit): boolean => !!u && !!unitDef(u.kind).hero;

/** Base damage scaled by the damage-type/armor matrix; at least 1 unless the matchup is immune. */
export function damageAgainst(w: Pick<WeaponDef, 'damage' | 'type' | 'vsInfantry' | 'pct'>, armor: ArmorType, infantry = false): number {
  const pct = pctOf(w, armor, infantry);
  if (pct === 0) return 0;
  // A weapon weaker against infantry squads (WLK-17: the walkers' rails).
  const inf = infantry && w.vsInfantry !== undefined ? w.vsInfantry : 100;
  return Math.max(1, Math.floor((w.damage * pct * inf) / 10000));
}

export function visibleTo(s: State, owner: number, e: Entity): boolean {
  const fog = s.fog[owner];
  if (!fog) return false;
  const W = s.grid.width;
  if (isBuilding(e)) {
    const d = buildingDef(e.kind);
    for (let y = e.ty; y < e.ty + d.h; y++) for (let x = e.tx; x < e.tx + d.w; x++) if ((fog[y * W + x] as number) & VISIBLE) return true;
    return false;
  }
  return ((fog[tileOf(e.y) * W + tileOf(e.x)] as number) & VISIBLE) !== 0;
}

/**
 * Deal `amount` damage to `e`. `attackerId` is who an idle victim may turn on; `credit` is the unit (if any) that earns the
 * damage as veterancy experience, ranking up with its maximum hit points scaled by the same share. `by` is the weapon it
 * came from: a unit whose `hitOnlyBy` limit refuses it takes none of it (SHB-40).
 */
function hurt(s: State, e: Entity, amount: number, attackerId: number, credit?: Entity, from = -1, by?: By): void {
  if (amount <= 0 || !mayHurt(e, by)) return;
  // Resonance (SHB-9): a linked unit hurt by an enemy passes part of it to its allies, who do not pass it on again; never to
  // an ally the hit's weapon could not hit (SHB-40).
  if (from >= 0 && from !== e.owner && !isBuilding(e) && unitDef(e.kind).resonant) {
    const { keep, parts } = shareOut(s, e, amount, (a) => mayHurt(a, by));
    for (const [ally, part] of parts) take(s, ally, part, -1, credit);
    amount = keep;
  }
  take(s, e, amount, attackerId, credit);
}

/** Damage that lands on `e` itself, never shared on (SHB-9). */
function take(s: State, e: Entity, amount: number, attackerId: number, credit?: Entity): void {
  if (amount <= 0) return;
  const dealt = Math.min(amount, Math.max(0, e.hp));
  e.hp -= amount;
  if (credit && !isBuilding(credit) && credit.owner !== e.owner) gainXp(credit, dealt);
  if (isBuilding(e)) return;
  e.sinceHurt = 0;
  // Retaliate if idle.
  if (e.mode === 'idle' && e.target < 0 && attackerId >= 0 && unitDef(e.kind).weapon) e.target = attackerId;
}

/** The heroes with an aura alive this tick (HERO-9), worked out once per state and tick. */
const auraCache = new WeakMap<State, { tick: number; heroes: Unit[] }>();

/**
 * The damage bonus, percent, a unit of `owner` firing from (x, y) gets from a hero's aura (HERO-9): the best aura of a
 * living hero of its owner, other than itself, whose centre is within the aura's range of (x, y); 0 outside any.
 */
export function auraBonus(s: State, owner: number, x: number, y: number, self: number): number {
  let c = auraCache.get(s);
  if (!c || c.tick !== s.tick) {
    c = { tick: s.tick, heroes: s.units.filter((u) => unitDef(u.kind).aura !== undefined) };
    auraCache.set(s, c);
  }
  let best = 0;
  for (const h of c.heroes) {
    const a = unitDef(h.kind).aura;
    if (!a || h.owner !== owner || h.id === self || h.hp <= 0 || a.pct <= best) continue;
    const r = Math.round(a.range * FP);
    const dx = h.x - x;
    const dy = h.y - y;
    if (Math.abs(dx) <= r && Math.abs(dy) <= r && isqrt(dx * dx + dy * dy) <= r) best = a.pct;
  }
  return best;
}

/** The units with a damage boost alive this tick (the Monolith, SHB-47; the Choir's until round 10), worked out once per state and tick. */
const boostCache = new WeakMap<State, { tick: number; units: Unit[] }>();

/**
 * The damage bonus, percent, a unit of `owner` firing from (x, y) gets from a Monolith's boost (SHB-47): the best boost of a
 * living unit of its owner whose centre is within the boost's range of (x, y); several do not stack. 0 outside any.
 */
export function boostBonus(s: State, owner: number, x: number, y: number): number {
  let c = boostCache.get(s);
  if (!c || c.tick !== s.tick) {
    c = { tick: s.tick, units: s.units.filter((u) => unitDef(u.kind).boost !== undefined) };
    boostCache.set(s, c);
  }
  let best = 0;
  for (const h of c.units) {
    const a = unitDef(h.kind).boost;
    if (!a || h.owner !== owner || h.hp <= 0 || a.pct <= best) continue;
    const r = Math.round(a.range * FP);
    const dx = h.x - x;
    const dy = h.y - y;
    if (Math.abs(dx) <= r && Math.abs(dy) <= r && dx * dx + dy * dy <= r * r) best = a.pct;
  }
  return best;
}

/**
 * `damage` raised by the aura bonus a unit firing from (x, y) stands in (HERO-9), plus a Monolith's boost there (SHB-47),
 * plus its Resonance bonus when it is linked (SHB-9).
 */
const boosted = (s: State, owner: number, x: number, y: number, self: number, damage: number, unit?: Unit): number => {
  const pct = auraBonus(s, owner, x, y, self) + boostBonus(s, owner, x, y) + (unit ? resonanceBonus(s, unit) : 0);
  return pct > 0 ? Math.floor((damage * (100 + pct)) / 100) : damage;
};

/** A unit's own damage per shot now: squad, rank, aura and Resonance included (SHB-9, SHB-14). */
const ownDamage = (s: State, u: Unit): number => boosted(s, u.owner, u.x, u.y, u.id, unitDamage(u.kind, u.hp, u.rank), u);

/**
 * Refraction (SHB-8): a prism hit on unit `first` bounces once to the nearest other enemy unit within PRISM_BOUNCE_RANGE of
 * its centre that the weapon can hit and `owner` can see (ties to the lower id), for PRISM_BOUNCE_PCT of what the weapon
 * would deal it. Buildings neither bounce nor are bounced to.
 */
function bounce(s: State, first: Unit, owner: number, src: number, w: Pick<WeaponDef, 'damage' | 'type' | 'antiAir' | 'antiGround' | 'highReach'>, credit?: Entity, hero = false): void {
  let best: Unit | undefined;
  let bd = Infinity;
  for (const v of s.units) {
    if (v === first || v.owner === owner || v.hp <= 0 || !canHit(w, v, hero)) continue;
    const dx = v.x - first.x;
    const dy = v.y - first.y;
    if (Math.abs(dx) > PRISM_BOUNCE_RANGE || Math.abs(dy) > PRISM_BOUNCE_RANGE) continue;
    const d = dx * dx + dy * dy;
    if (d > PRISM_BOUNCE_RANGE * PRISM_BOUNCE_RANGE || d > bd || (d === bd && best && v.id > best.id) || !visibleTo(s, owner, v)) continue;
    best = v;
    bd = d;
  }
  if (!best) return;
  const air = armorOf(best) === 'air';
  s.events.push({ t: 'shot', x: first.x, y: first.y, tx: best.x, ty: best.y, weapon: 'prism', owner, air, flight: 0, src, bounce: true });
  hurt(s, best, Math.floor((damageAgainst(w, armorOf(best)) * PRISM_BOUNCE_PCT) / 100), -1, credit, owner, { type: w.type, hero, high: !!w.highReach });
}

/** Extra fields of a shot event (SHB-13, SHB-14). */
type ShotExtra = { hold?: number; focus?: number };

/** Whether `w`'s shots at `t` fly unguided (HRN-8): an `unguidedVs: 'infantry'` weapon fired at an infantry-class unit. */
const unguidedAt = (w: WeaponDef, t: Entity): boolean => w.unguidedVs === 'infantry' && !isBuilding(t) && isInfantry(t.kind);

/**
 * Fire `w` at `t`. A unit shooter fires its squad- and rank-adjusted damage, raised by a hero's aura it stands in
 * (HERO-9), and is credited with what it deals. Shots that fly unguided (HRN-8) land on a point, not on `t`: each takes
 * the point `t` stands on as it launches, a volley's later shots on their own launch ticks (`launch`).
 */
function fire(s: State, shooter: { x: number; y: number; owner: number; id: number }, w: WeaponDef, t: Entity, unit?: Unit, dmg?: number, extra?: ShotExtra): void {
  const tp = pos(t);
  const damage = dmg ?? (unit ? ownDamage(s, unit) : w.damage);
  const air = armorOf(t) === 'air';
  const elite = unit && unit.rank >= MAX_RANK ? { elite: true } : {};
  const prism = w.type === 'prism' ? { hits: { antiAir: w.antiAir, antiGround: w.antiGround } } : {};
  // A hero's shot, and a `highReach` weapon's, pass the `hitOnlyBy` limit wherever they land (SHB-40).
  const hero = { ...(heroic(unit) ? { hero: true } : {}), ...(w.highReach ? { high: true } : {}) };
  const ground = unguidedAt(w, t);
  // A volley (SHB-12): `count` shots `gap` ticks apart, each hitting or landing on its own tick.
  if (w.salvo) {
    const { count, gap } = w.salvo;
    for (let i = 0; i < count; i++) {
      const delay = i * gap;
      if (ground) {
        const p: Projectile = { hit: s.tick + delay + (w.flight ?? 0), x: tp.x, y: tp.y, targetId: t.id, owner: shooter.owner, damage, type: w.type, ...(w.pct ? { pct: w.pct } : {}), splash: w.splash ?? 0, air, shooter: unit ? unit.id : -1, ground: true, ...hero };
        if (delay === 0) s.events.push({ t: 'shot', x: shooter.x, y: shooter.y, tx: tp.x, ty: tp.y, weapon: w.look ?? w.type, owner: shooter.owner, air, flight: w.flight ?? 0, src: shooter.id, volley: i, ground: true, ...elite });
        else p.launch = { at: s.tick + delay, src: shooter.id, x: shooter.x, y: shooter.y, volley: i, ...elite };
        s.projectiles.push(p);
        continue;
      }
      s.events.push({ t: 'shot', x: shooter.x, y: shooter.y, tx: tp.x, ty: tp.y, weapon: w.look ?? w.type, owner: shooter.owner, air, flight: w.flight ?? 0, src: shooter.id, delay, volley: i, ...elite });
      if (delay === 0 && (w.flight ?? 0) === 0) strike(s, t, shooter, w, damage, unit);
      else s.projectiles.push({ hit: s.tick + delay + (w.flight ?? 0), x: tp.x, y: tp.y, targetId: t.id, owner: shooter.owner, damage, type: w.type, ...(w.pct ? { pct: w.pct } : {}), splash: w.splash ?? 0, air, shooter: unit ? unit.id : -1, ...prism, ...hero });
    }
    return;
  }
  const flies = (w.flight ?? 0) > 0;
  s.events.push({ t: 'shot', x: shooter.x, y: shooter.y, tx: tp.x, ty: tp.y, weapon: w.look ?? w.type, owner: shooter.owner, air, flight: w.flight ?? 0, src: shooter.id, ...elite, ...extra, ...(ground && flies ? { ground: true as const } : {}) });
  if (flies) {
    s.projectiles.push({ hit: s.tick + (w.flight as number), x: tp.x, y: tp.y, targetId: t.id, owner: shooter.owner, damage, type: w.type, ...(w.pct ? { pct: w.pct } : {}), splash: w.splash ?? 0, air, shooter: unit ? unit.id : -1, ...prism, ...hero, ...(ground ? { ground: true as const } : {}) });
  } else {
    strike(s, t, shooter, w, damage, unit);
  }
}

/**
 * Fire `w` at the ground point (x, y) (CMB-24, CMB-25): every shot of it, a volley's each on its own tick, lands on that
 * point, at the earliest the next tick, and hurts what its splash reaches, or else an enemy ground unit standing within
 * UNGUIDED_HIT_RADIUS of the point.
 */
function fireAt(s: State, u: Unit, w: WeaponDef, x: number, y: number, extra?: ShotExtra): void {
  const damage = ownDamage(s, u);
  const elite = u.rank >= MAX_RANK ? { elite: true } : {};
  const hero = { ...(heroic(u) ? { hero: true } : {}), ...(w.highReach ? { high: true } : {}) };
  const flight = Math.max(1, w.flight ?? 0);
  const { count, gap } = w.salvo ?? { count: 1, gap: 0 };
  for (let i = 0; i < count; i++) {
    const delay = i * gap;
    s.events.push({ t: 'shot', x: u.x, y: u.y, tx: x, ty: y, weapon: w.look ?? w.type, owner: u.owner, air: false, flight: w.flight ?? 0, src: u.id, delay, ...(w.salvo ? { volley: i } : {}), ground: true, ...elite, ...extra });
    s.projectiles.push({ hit: s.tick + delay + flight, x, y, targetId: -1, owner: u.owner, damage, type: w.type, ...(w.pct ? { pct: w.pct } : {}), splash: w.splash ?? 0, air: false, shooter: u.id, ground: true, forced: true, ...hero });
  }
}

/**
 * A unit told to fire at the ground (CMB-24): it heads for the point until it is within its weapon's range (and past its
 * minimum range, CMB-19), then stands and fires at it whenever its weapon is ready and it faces it (HERO-5), until it is
 * given another order. A channelled laser plants first (SHB-13) and fires its own beam alone. A hero's missile pods keep
 * to units.
 */
function fireGround(s: State, u: Unit, w: WeaponDef): void {
  u.target = -1;
  const dx = u.gx - u.x;
  const dy = u.gy - u.y;
  const d = isqrt(dx * dx + dy * dy);
  if (d > rangeFp(w)) {
    // Out of reach: keep heading for it; asked again every 20 ticks once a route has run out (an unreachable point).
    if (u.path.length === 0 && !u.waiting && (s.tick + u.id) % 20 === 0) orderMove(s, u, tileOf(u.gy) * s.grid.width + tileOf(u.gx));
    return;
  }
  if (u.path.length > 0 || u.waiting) {
    u.path = [];
    u.waiting = false;
  }
  if (d < minRangeFp(w) || u.cooldown > 0 || !facesPoint(u, u.gx, u.gy)) return;
  if (w.channel) {
    if (u.plant < PLANT_TICKS) return;
    fireAt(s, u, w, u.gx, u.gy, { hold: w.cooldown });
    u.fired = s.tick;
  } else fireAt(s, u, w, u.gx, u.gy);
  u.cooldown = w.cooldown;
}

/** An instant hit of `damage` on `t`, and a prism's bounce off it (SHB-8). */
function strike(s: State, t: Entity, shooter: { owner: number; id: number }, w: WeaponDef, damage: number, unit?: Unit): void {
  const hero = heroic(unit);
  const infantry = !isBuilding(t) && isInfantry(t.kind);
  hurt(s, t, damageAgainst({ damage, type: w.type, vsInfantry: w.vsInfantry, pct: w.pct }, armorOf(t), infantry), shooter.id, unit, shooter.owner, { type: w.type, hero, high: !!w.highReach });
  if (w.type === 'prism' && !isBuilding(t)) bounce(s, t, shooter.owner, shooter.id, { ...w, damage }, unit, hero);
}

/**
 * The Lens Array's laser (SHB-13) and Focus (SHB-14), for a planted lens `u` ready to fire at `t`. Its group is the planted
 * lenses of its owner firing at `t` in range of it, within FOCUS_RANGE tiles of the lowest-id one of them, at most
 * FOCUS_MAX by id. Alone it fires its own beam. In a group the lowest-id lens leads: it fires the group's beam, the sum of
 * each lens's own damage raised by FOCUS_PCT for each lens that joins it (and FOCUS_HEAVY_PCT more against heavy armour), and the others feed it (a `lensFeed` beam each)
 * and restart their cooldowns with it. A feeder ready before its lead waits for it.
 */
function channelFire(s: State, u: Unit, w: WeaponDef, t: Entity): void {
  if (u.plant < PLANT_TICKS) return; // still planting
  const range = rangeFp(w);
  const planted = s.units.filter((o) => o.owner === u.owner && o.hp > 0 && o.target === t.id && o.mode !== 'move' && o.plant >= PLANT_TICKS && unitDef(o.kind).weapon?.channel && distTo(o.x, o.y, t) <= range);
  let group: Unit[] = [u];
  if (planted.length > 1) {
    const lead = planted.reduce((a, b) => (b.id < a.id ? b : a));
    const near = planted.filter((o) => centreDist(o, lead) <= FOCUS_RANGE * FP).sort((a, b) => a.id - b.id).slice(0, FOCUS_MAX);
    if (near.includes(u)) group = near;
  }
  const hold = { hold: w.cooldown };
  if (group.length === 1) {
    fire(s, u, w, t, u, undefined, hold);
    u.cooldown = w.cooldown;
    u.fired = s.tick;
    return;
  }
  if (group[0] !== u) return; // a feeder: the lead fires the joined beam
  let sum = 0;
  for (const g of group) sum += ownDamage(s, g);
  // Against heavy armour the joined beam gains FOCUS_HEAVY_PCT more for each lens that joins (owner, 2026-12-06).
  const pct = FOCUS_PCT + (armorOf(t) === 'heavy' ? FOCUS_HEAVY_PCT : 0);
  const damage = Math.floor((sum * (100 + pct * (group.length - 1))) / 100);
  fire(s, u, w, t, u, damage, { ...hold, focus: group.length });
  const at = s.units.indexOf(u);
  for (const g of group) {
    if (g !== u) s.events.push({ t: 'shot', x: g.x, y: g.y, tx: u.x, ty: u.y, weapon: 'lensFeed', owner: g.owner, air: false, flight: 0, src: g.id, hold: w.cooldown });
    // A feeder yet to take its turn this tick counts its cooldown down once more, so it ends the tick level with the lead.
    g.cooldown = w.cooldown + (s.units.indexOf(g) > at ? 1 : 0);
    g.fired = s.tick;
  }
}

/**
 * The second weapon (HERO-7): when its cooldown is up and the target is in its range and one it can hit, launch the
 * whole salvo. Missiles leave `gap` ticks apart and each lands, and hurts, on its own tick; like the cannon the pods fire only at what the hero faces (HERO-5), and
 * the missiles arc over buildings. Nothing random: tick counts and the hit list decide everything.
 */
function firePod(s: State, u: Unit, w: WeaponDef, t: Entity): void {
  if (u.cooldown2 > 0 || t.owner === u.owner || !canHit(w, t, heroic(u)) || distTo(u.x, u.y, t) > rangeFp(w) || !faces(u, t, w.arc)) return;
  const tp = pos(t);
  const { count, gap } = w.salvo ?? { count: 1, gap: 0 };
  const air = armorOf(t) === 'air';
  const damage = boosted(s, u.owner, u.x, u.y, u.id, missileDamage(u.kind, u.rank));
  for (let i = 0; i < count; i++) {
    const delay = i * gap;
    s.events.push({ t: 'shot', x: u.x, y: u.y, tx: tp.x, ty: tp.y, weapon: 'missile', owner: u.owner, air, flight: w.flight ?? 0, src: u.id, delay, ...(u.rank >= MAX_RANK ? { elite: true } : {}) });
    s.projectiles.push({ hit: s.tick + delay + Math.max(1, w.flight ?? 1), x: tp.x, y: tp.y, targetId: t.id, owner: u.owner, damage, type: w.type, ...(w.pct ? { pct: w.pct } : {}), splash: w.splash ?? 0, air, shooter: u.id, ...(heroic(u) ? { hero: true } : {}) });
  }
  u.cooldown2 = w.cooldown;
}

/**
 * An unguided volley shot launching now (HRN-8): it takes the point its target stands on now (where it was last aimed, if
 * the target is gone), and its `shot` event goes out, from its shooter where it stands now.
 */
function launchShot(s: State, p: Projectile, l: NonNullable<Projectile['launch']>, byId: Map<number, Entity>): void {
  const t = byId.get(p.targetId);
  if (t && t.hp > 0) {
    const tp = pos(t);
    p.x = tp.x;
    p.y = tp.y;
  }
  const src = byId.get(l.src);
  const from = src ? pos(src) : l;
  s.events.push({ t: 'shot', x: from.x, y: from.y, tx: p.x, ty: p.y, weapon: p.type, owner: p.owner, air: p.air, flight: p.hit - s.tick, src: l.src, volley: l.volley, ground: true, ...(l.elite ? { elite: true } : {}) });
  delete p.launch;
}

/**
 * Where an unguided shot lands (HRN-8): the enemy infantry-class unit it hurts, if any, of those alive whose centre is
 * within UNGUIDED_HIT_RADIUS of its point and that its weapon may hurt (SHB-40): its own target when that is one of them,
 * else the nearest, ties to the lowest id. A shot fired at the ground (CMB-25) takes any enemy ground unit there.
 */
function groundHit(p: Projectile, byId: Map<number, Entity>, by: By): Unit | undefined {
  const R = UNGUIDED_HIT_RADIUS;
  let best: Unit | undefined;
  let bd = Infinity;
  for (const e of byId.values()) {
    // A shot fired at the ground (CMB-25) hurts any enemy ground unit there; an unguided one at a unit, only infantry (HRN-8).
    if (isBuilding(e) || e.owner === p.owner || e.hp <= 0 || !(p.forced ? armorOf(e) !== 'air' : isInfantry(e.kind)) || !mayHurt(e, by)) continue;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    if (Math.abs(dx) > R || Math.abs(dy) > R) continue;
    const d = dx * dx + dy * dy;
    if (d > R * R) continue;
    if (e.id === p.targetId) return e;
    if (d < bd || (d === bd && best && e.id < best.id)) {
      best = e;
      bd = d;
    }
  }
  return best;
}

function land(s: State, p: Projectile, byId: Map<number, Entity>): void {
  const credit = p.shooter >= 0 ? byId.get(p.shooter) : undefined;
  const w = { damage: p.damage, type: p.type as WeaponDef['type'], pct: p.pct };
  const inf = (e: Entity): boolean => !isBuilding(e) && isInfantry(e.kind);
  // The `hitOnlyBy` limit (SHB-40) holds for the blast, the aimed hit and the bounce alike.
  const by: By = { type: w.type, hero: !!p.hero, high: !!p.high };
  if (p.splash > 0) {
    s.events.push({ t: 'boom', x: p.x, y: p.y, r: p.splash });
    const R = Math.round(p.splash * FP);
    for (const e of byId.values()) {
      if (e.owner === p.owner || armorOf(e) === 'air') continue;
      const d = distTo(p.x, p.y, e);
      if (d > R) continue;
      const fall = 100 - Math.floor((50 * d) / R);
      hurt(s, e, Math.max(1, Math.floor((damageAgainst(w, armorOf(e), inf(e)) * fall) / 100)), -1, credit, p.owner, by);
    }
    // The blast spares aircraft, but a shot aimed at one still hits it (HERO-4: hero shots burst and stay anti-air).
    const aimed = byId.get(p.targetId);
    if (aimed && armorOf(aimed) === 'air') hurt(s, aimed, damageAgainst(w, 'air'), -1, credit, p.owner, by);
    return;
  }
  // An unguided shot hurts only infantry standing where it lands (HRN-8), with no splash and no falloff.
  const t = p.ground ? groundHit(p, byId, by) : byId.get(p.targetId);
  if (!t) return;
  hurt(s, t, damageAgainst(w, armorOf(t), inf(t)), -1, credit, p.owner, by);
  // A prism shot landing on a unit bounces (SHB-8).
  if (p.hits && !isBuilding(t)) bounce(s, t, p.owner, p.shooter, { ...w, ...p.hits, highReach: by.high }, credit, by.hero);
}

/** Which building stands on each tile this tick (its id), or -1: what blocks a line of fire (CMB-14). */
function buildingTiles(s: State): Int32Array {
  const { width, height } = s.grid;
  const occ = new Int32Array(width * height).fill(-1);
  for (const b of s.buildings) {
    const d = buildingDef(b.kind);
    for (let y = b.ty; y < b.ty + d.h; y++) for (let x = b.tx; x < b.tx + d.w; x++) if (x >= 0 && y >= 0 && x < width && y < height) occ[y * width + x] = b.id;
  }
  return occ;
}

/**
 * Whether a shot from (x, y) can reach `t` (CMB-14): direct fire is blocked by any building between them other than
 * the target itself; lobbed weapons (artillery), shooters that fire over buildings (`over`: aircraft, and walkers, WLK-18),
 * and shots at aircraft go over buildings. Walks the line in quarter-tile steps, in fixed point, so it is deterministic.
 */
/** Whether a unit of this kind fires over buildings (CMB-14, WLK-18): aircraft, and walkers (owner, round 14: "all walker
 * units can shoot over buildings so they are good for defence"). */
export const firesOver = (d: UnitDef): boolean => !!d.air || !!d.walker;

export function lineOfFire(s: State, occ: Int32Array, x: number, y: number, t: Entity, w: WeaponDef, over: boolean): boolean {
  if (w.indirect || over || armorOf(t) === 'air') return true;
  const p = pos(t);
  const dx = p.x - x;
  const dy = p.y - y;
  const steps = Math.max(1, Math.ceil((Math.max(Math.abs(dx), Math.abs(dy)) * 4) / FP));
  const W = s.grid.width;
  for (let i = 1; i < steps; i++) {
    const tx = tileOf(x + Math.trunc((dx * i) / steps));
    const ty = tileOf(y + Math.trunc((dy * i) / steps));
    if (tx < 0 || ty < 0 || tx >= W || ty >= s.grid.height) continue;
    const id = occ[ty * W + tx] as number;
    if (id === t.id) return true; // reached the target building
    if (id >= 0) return false;
  }
  return true;
}

/**
 * Whether a unit may pick `t` as a target on its own (CMB-20, CMB-21): any unit and any armed building (a defence) always;
 * an unarmed building only while it is sieging (from an attack-move until its next other order).
 */
const mayPick = (u: Unit, t: Entity): boolean => u.siege || !isBuilding(t) || !!buildingDef(t.kind).weapon;

/** Whether `w` counters enemy `t` (CMB-23): a unit, not a building, whose armour it does full damage or more to. */
const countered = (w: WeaponDef, t: Entity): boolean => !isBuilding(t) && counters(w, armorOf(t), isInfantry(t.kind));

/**
 * How a unit picks a target for itself (CMB-23): `counter` takes the nearest enemy unit its weapon counters and, failing
 * one, the usual pick; `only` takes a countered unit or nothing; `plain` is the usual pick alone (turrets).
 */
type Prefer = 'plain' | 'counter' | 'only';

/**
 * Best visible enemy this weapon (a `hero`'s or not, SHB-40) can hit within `reach` (fixed-point). With `prefer`, the
 * nearest enemy unit it counters (CMB-23); otherwise, or with none, armed targets first, then nearest. With
 * `armedBuildingsOnly`, unarmed buildings are passed over (a unit not sieging, CMB-20). Ties go to the lower id.
 */
function acquire(s: State, owner: number, x: number, y: number, w: WeaponDef, reach: number, clear: (e: Entity) => boolean = () => true, hero = false, armedBuildingsOnly = false, prefer: Prefer = 'plain'): number {
  let best = -1;
  let bs = Infinity;
  let pick = -1;
  let pd = Infinity;
  const consider = (e: Entity, armed: boolean): void => {
    if (e.owner === owner || !canHit(w, e, hero)) return;
    if (armedBuildingsOnly && !armed && isBuilding(e)) return;
    const d = distTo(x, y, e);
    // Nothing inside its minimum range (CMB-19).
    if (d > reach || d < minRangeFp(w) || !visibleTo(s, owner, e) || !clear(e)) return;
    if (prefer !== 'plain' && countered(w, e) && (d < pd || (d === pd && e.id < pick))) {
      pd = d;
      pick = e.id;
    }
    const score = d + (armed ? 0 : isBuilding(e) ? 6 * FP : 3 * FP);
    if (score < bs || (score === bs && e.id < best)) {
      bs = score;
      best = e.id;
    }
  };
  for (const u of s.units) consider(u, !!unitDef(u.kind).weapon);
  for (const b of s.buildings) consider(b, !!buildingDef(b.kind).weapon);
  if (pick >= 0 || prefer === 'only') return pick;
  return best;
}

/**
 * A unit shooting at a target it picked itself that its weapon does not counter looks, every 5 ticks, for one it does
 * within its range and with a clear shot, and turns to it (CMB-23). It never leaves one countered target for another.
 */
function counterSwitch(s: State, u: Unit, w: WeaponDef, t: Entity | undefined, byId: Map<number, Entity>, occ: Int32Array, hero: boolean): Entity | undefined {
  if (!t || countered(w, t) || (s.tick + u.id) % 5 !== 0) return t;
  const over = firesOver(unitDef(u.kind));
  const id = acquire(s, u.owner, u.x, u.y, w, rangeFp(w), (e) => lineOfFire(s, occ, u.x, u.y, e, w, over), hero, !u.siege, 'only');
  return id >= 0 ? byId.get(id) : t;
}

/** The tile a unit chasing `t` heads for: the one it stands on (a building's, its middle). */
export function chaseTile(s: State, t: Entity): number {
  const p = pos(t);
  const tx = Math.max(0, Math.min(s.grid.width - 1, tileOf(p.x)));
  const ty = Math.max(0, Math.min(s.grid.height - 1, tileOf(p.y)));
  return ty * s.grid.width + tx;
}

/** Ask for a route toward `t`; `urgent` when an attack order sends it (SIM-10). */
export function chase(s: State, u: Unit, t: Entity, urgent = false, group: GroupRoute | null = null): void {
  orderMove(s, u, chaseTile(s, t), urgent, group);
}

/**
 * Whether a chasing unit should ask for a new route (SIM-10): when its path ran out, or, checked every 10 ticks, when the
 * target has moved to another tile than the one it is routed (or waiting to be routed) to.
 */
const rechase = (s: State, u: Unit, t: Entity): boolean => (u.path.length === 0 && !u.waiting) || ((s.tick + u.id) % 10 === 0 && u.goal !== chaseTile(s, t));

/**
 * A crusher on the move keeps shooting at whatever comes into range without stopping (BAL-11): it guns enemies down on
 * its way in and runs over those that get close. A unit that fires on the move (`firesMoving`, the Glare Skimmer, SKM-3)
 * does the same without crushing.
 */
function fireOnTheMove(s: State, u: Unit, w: WeaponDef, byId: Map<number, Entity>, occ: Int32Array): void {
  let t = u.target >= 0 ? byId.get(u.target) : undefined;
  const over = firesOver(unitDef(u.kind));
  const hero = heroic(u);
  if (t && (t.owner === u.owner || !canHit(w, t, hero) || !visibleTo(s, u.owner, t) || distTo(u.x, u.y, t) > rangeFp(w) || !mayPick(u, t))) t = undefined;
  if (!t && (s.tick + u.id) % 5 === 0) {
    const id = acquire(s, u.owner, u.x, u.y, w, rangeFp(w), (e) => lineOfFire(s, occ, u.x, u.y, e, w, over), hero, !u.siege, 'counter');
    t = id >= 0 ? byId.get(id) : undefined;
  } else t = counterSwitch(s, u, w, t, byId, occ, hero);
  u.target = t ? t.id : -1;
  const pod = unitDef(u.kind).weapon2;
  if (t && pod) firePod(s, u, pod, t);
  if (t && u.cooldown === 0 && faces(u, t) && lineOfFire(s, occ, u.x, u.y, t, w, over)) {
    fire(s, { x: u.x, y: u.y, owner: u.owner, id: u.id }, w, t, u);
    u.cooldown = w.cooldown;
  }
}

function tickUnit(s: State, u: Unit, byId: Map<number, Entity>, occ: Int32Array): void {
  const def = unitDef(u.kind);
  if (u.cooldown > 0) u.cooldown--;
  if (u.cooldown2 > 0) u.cooldown2--;
  u.sinceHurt = Math.min(u.sinceHurt + 1, 100000);
  if (u.mode === 'move' && u.path.length === 0 && !u.waiting) u.mode = 'idle';
  const own = def.weapon;
  if (own && u.mode === 'move' && (def.crusher || def.firesMoving)) return fireOnTheMove(s, u, own, byId, occ);
  const w = own;
  // An unarmed unit on an attack-move just travels to the point.
  if (!w && u.mode === 'amove') u.mode = 'move';
  if (!w || u.mode === 'move') {
    if (u.mode === 'move') u.target = -1;
    return;
  }
  if (u.mode === 'fireground') return fireGround(s, u, w);

  // A hero's weapons pass the `hitOnlyBy` limit (SHB-40).
  const pass = !!def.hero;
  let t = u.target >= 0 ? byId.get(u.target) : undefined;
  // An unarmed building it picked itself is let go unless it is sieging (CMB-20); an attack order on one it carries out.
  if (t && (t.owner === u.owner || !canHit(w, t, pass) || !visibleTo(s, u.owner, t) || (u.mode !== 'attack' && !mayPick(u, t)))) {
    t = undefined;
    u.target = -1;
  }
  if (!t && u.target >= 0) u.target = -1;
  if (!t && u.mode === 'attack') {
    u.mode = 'idle';
    clearOrder(u);
  }

  if (!t && (u.mode === 'idle' || u.mode === 'amove') && (s.tick + u.id) % 5 === 0) {
    const bonus = u.mode === 'amove' ? 4 : 2;
    // Targets behind a building are passed over while a clear one is in reach (CMB-14).
    const over = firesOver(def);
    const id = acquire(s, u.owner, u.x, u.y, w, rangeFp(w) + bonus * FP, (e) => distTo(u.x, u.y, e) > rangeFp(w) || lineOfFire(s, occ, u.x, u.y, e, w, over), pass, !u.siege, 'counter');
    if (id >= 0) {
      u.target = id;
      t = byId.get(id);
    }
  } else if (u.mode === 'idle' || u.mode === 'amove') {
    // A target it picked itself gives way to one it counters (CMB-23); an attack order's target never does.
    t = counterSwitch(s, u, w, t, byId, occ, pass);
    u.target = t ? t.id : -1;
  }

  if (!t) {
    if (u.mode === 'amove' && u.path.length === 0 && !u.waiting) {
      const goalX = u.amove % s.grid.width;
      const goalY = Math.floor(u.amove / s.grid.width);
      if (Math.abs(tileOf(u.x) - goalX) + Math.abs(tileOf(u.y) - goalY) <= 1) {
        u.mode = 'idle';
        u.amove = -1;
      } else orderMove(s, u, u.amove);
    }
    return;
  }

  const d = distTo(u.x, u.y, t);
  if (def.weapon2) firePod(s, u, def.weapon2, t);
  // In range but behind a building: move for a clear shot instead of firing through it (CMB-14).
  if (d <= rangeFp(w) && !lineOfFire(s, occ, u.x, u.y, t, w, firesOver(def))) {
    if (rechase(s, u, t)) chase(s, u, t);
    return;
  }
  // Too close for it to fire (CMB-19): it lets go of a target it picked itself and looks for another; an ordered target it holds.
  if (d < minRangeFp(w)) {
    if (u.mode !== 'attack') u.target = -1;
    return;
  }
  if (d <= rangeFp(w)) {
    if (u.path.length > 0 || u.waiting) {
      u.path = [];
      u.waiting = false;
    }
    // A slow turner fires only once it faces its target (HERO-5).
    if (u.cooldown === 0 && faces(u, t)) {
      if (w.channel) channelFire(s, u, w, t);
      else {
        fire(s, { x: u.x, y: u.y, owner: u.owner, id: u.id }, w, t, u);
        u.cooldown = w.cooldown;
      }
    }
  } else if (u.mode === 'idle' && d > rangeFp(w) + 6 * FP) {
    u.target = -1;
    clearOrder(u);
  } else if (rechase(s, u, t)) {
    chase(s, u, t);
  }
}

function tickBuilding(s: State, b: Building, byId: Map<number, Entity>): void {
  const d = buildingDef(b.kind);
  const low = isLowPower(s, b.owner);
  if (d.superweapon && !low && b.charge < d.superweapon.charge) b.charge++;
  const w = d.weapon;
  if (!w) return;
  if (b.cooldown > 0) b.cooldown--;
  if (d.needsPower && low) return;
  let t = b.target >= 0 ? byId.get(b.target) : undefined;
  const c = pos(b);
  if (t && (t.owner === b.owner || !canHit(w, t) || !visibleTo(s, b.owner, t) || distTo(c.x, c.y, t) > rangeFp(w))) {
    t = undefined;
    b.target = -1;
  }
  if (!t && (s.tick + b.id) % 5 === 0) {
    const id = acquire(s, b.owner, c.x, c.y, w, rangeFp(w));
    if (id >= 0) {
      b.target = id;
      t = byId.get(id);
    }
  }
  if (t && b.cooldown === 0) {
    fire(s, { x: c.x, y: c.y, owner: b.owner, id: b.id }, w, t);
    b.cooldown = w.cooldown;
  }
}

export function fireSuperweapon(s: State, player: number, buildingId: number, x: number, y: number): void {
  const b = s.buildings.find((q) => q.id === buildingId);
  if (!b || b.owner !== player) return;
  const sw = buildingDef(b.kind).superweapon;
  if (!sw || b.charge < sw.charge || isLowPower(s, player)) return;
  b.charge = 0;
  const c = pos(b);
  s.events.push({ t: 'launch', x: c.x, y: c.y, tx: x, ty: y, owner: player, kind: b.kind, delay: SUPERWEAPON_DELAY });
  s.strikes.push({ kind: b.kind, hit: s.tick + SUPERWEAPON_DELAY, x, y, owner: player, damage: sw.damage, radius: Math.round(sw.radius * FP) });
}

/** One tick of combat: targeting, firing, projectiles, superweapons, regeneration, deaths and the win check. */
export function tickCombat(s: State): void {
  const byId = new Map<number, Entity>();
  for (const u of s.units) byId.set(u.id, u);
  for (const b of s.buildings) byId.set(b.id, b);

  // Unguided volley shots launching this tick take their aim first (HRN-8).
  for (const p of s.projectiles) if (p.launch && p.launch.at <= s.tick) launchShot(s, p, p.launch, byId);
  const occ = buildingTiles(s);
  for (const u of s.units) tickUnit(s, u, byId, occ);
  for (const b of s.buildings) tickBuilding(s, b, byId);

  if (s.projectiles.length > 0) {
    const due = s.projectiles.filter((p) => p.hit <= s.tick + 0);
    s.projectiles = s.projectiles.filter((p) => p.hit > s.tick);
    for (const p of due) land(s, p, byId);
  }
  const landed: Strike[] = [];
  if (s.strikes.length > 0) {
    const due = s.strikes.filter((k) => k.hit <= s.tick);
    landed.push(...due);
    s.strikes = s.strikes.filter((k) => k.hit > s.tick);
    for (const k of due) {
      s.events.push({ t: 'strike', x: k.x, y: k.y, owner: k.owner, kind: k.kind, r: k.radius / FP });
      for (const e of byId.values()) {
        const d = distTo(k.x, k.y, e);
        if (d > k.radius) continue;
        hurt(s, e, Math.max(1, Math.floor((k.damage * (100 - Math.floor((70 * d) / k.radius))) / 100)), -1, undefined, k.owner);
      }
    }
  }

  // Deaths.
  const deadUnits = s.units.filter((u) => u.hp <= 0);
  if (deadUnits.length > 0) {
    for (const u of deadUnits) {
      s.events.push({ t: 'die', x: u.x, y: u.y, big: unitDef(u.kind).armor === 'heavy', owner: u.owner, id: u.id, kind: u.kind });
      const p = s.players[u.owner];
      if (p) p.stats.unitsLost++;
      shatter(s, u);
    }
    s.units = s.units.filter((u) => u.hp > 0);
  }
  for (const b of s.buildings.filter((q) => q.hp <= 0)) {
    const c = pos(b);
    s.events.push({ t: 'die', x: c.x, y: c.y, big: true, owner: b.owner, id: b.id, kind: b.kind });
    const p = s.players[b.owner];
    if (p) p.stats.buildingsLost++;
    removeBuilding(s, b);
  }
  // The Starfall Engine's strike leaves a shard patch on the ground it cleared (SHB-16).
  for (const k of landed) {
    const seeds = buildingDef(k.kind).superweapon?.seeds;
    if (seeds) seedPatch(s, k.x, k.y, seeds);
  }

  // Regeneration.
  if (s.tick % 20 === 0) {
    for (const u of s.units) {
      const d = unitDef(u.kind);
      const max = maxHpOf(u.kind, u.rank);
      // Top-rank units repair themselves; regenerating kinds keep the faster of the two.
      const heal = Math.max(d.regen ?? 0, u.rank >= MAX_RANK ? Math.ceil((max * ELITE_REPAIR) / 100) : 0);
      if (heal > 0 && u.sinceHurt >= REGEN_DELAY && u.hp < max) u.hp = Math.min(max, u.hp + heal);
    }
  }

  checkWin(s);
}

function checkWin(s: State): void {
  if (s.over || (s.cfg.buildings?.length ?? 0) === 0) return;
  const alive = s.players.map((_, i) => s.buildings.some((b) => b.owner === i));
  const n = alive.filter(Boolean).length;
  if (n <= 1 && s.players.length >= 2) {
    s.over = true;
    s.winner = n === 1 ? alive.indexOf(true) : null;
  }
}
