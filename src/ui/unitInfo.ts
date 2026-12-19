import { BUILDING_DEFS, counters, isInfantry, mayHit, UNIT_DEFS, type ArmorType, type Faction, type UnitDef, type WeaponDef } from '../data/defs';
import { defaultEnemy } from './factionPick';

/** Plain-language summary of one unit kind for the main-menu info panel. */
export interface UnitCard {
  kind: string;
  name: string;
  cost: number;
  role: string;
  toughness: 'Fragile' | 'Sturdy' | 'Very tough';
  speed: 'Slow' | 'Average' | 'Fast';
  range: 'Melee' | 'Short' | 'Medium' | 'Long' | null;
  hitsAir: boolean;
  regenerates: boolean;
  canAttack: boolean;
  /** What an unarmed support unit does instead of fighting (an unarmed healer's healing; none since SHB-46), in plain words; null for others. */
  work: string | null;
  /** It keeps firing while it moves (SKM-3, WLK-5, HRN-2, HRN-6). */
  firesMoving: boolean;
  /** It fires over buildings (a walker, WLK-18). */
  firesOver: boolean;
  /** A hero's aura (HERO-9) in plain words, or null. */
  aura: string | null;
  /** An armed unit's healing and boosting aura (the Monolith, SHB-47, SHB-52) in plain words, or null. */
  mends: string | null;
  /** What a crusher runs over (BAL-1, BAL-10, WLK-4), in plain words, or null for a unit that crushes nothing. */
  crushes: string | null;
  /** Heavy infantry's footing against crushers (HVY-6) in plain words, or null for a unit that can be crushed as usual. */
  uncrushable: string | null;
  /** Armour classes the weapon deals full damage or more to, with the kinds of that class in the opposing faction. */
  strong: { armour: string; units: string[] }[];
  /** Enemy kinds that can hit this unit for full damage or more, but those it kites (fires on the move and out-ranges, hurting them). */
  weak: string[];
  /** Building that trains it, and the other buildings the player must own (INF-6). */
  trainedAt: string;
  needs: string[];
  /** Raw numbers behind the words, for the detail pane's bars (INF-7). */
  stats: UnitStats;
}

/** Health, speed (speed units), range (tiles) and firepower (damage per second of the whole unit or squad). */
export interface UnitStats {
  health: number;
  speed: number;
  range: number;
  firepower: number;
}

/** Damage per second of a unit kind: damage times squad figures and the shots of a volley, 20 ticks a second over the cooldown (INF-7). */
export function firepower(d: UnitDef): number {
  const w = d.weapon;
  return w ? Math.round(((w.damage * (d.squad ?? 1) * (w.salvo?.count ?? 1) * 20) / w.cooldown) * 10) / 10 : 0;
}

export function unitStats(d: UnitDef): UnitStats {
  return { health: d.hp, speed: d.speed, range: d.weapon?.range ?? 0, firepower: firepower(d) };
}

/** The largest value of each stat across every faction: the full length of a bar (INF-7). */
export function statMax(): UnitStats {
  const all = Object.values(UNIT_DEFS).map(unitStats);
  return { health: Math.max(...all.map((x) => x.health)), speed: Math.max(...all.map((x) => x.speed)), range: Math.max(...all.map((x) => x.range)), firepower: Math.max(...all.map((x) => x.firepower)) };
}

/** How full a bar is, 0..1: the square root of the share of the largest, so small units still show (INF-7). */
export const statFill = (value: number, max: number): number => (max > 0 ? Math.sqrt(Math.max(0, value) / max) : 0);

const ROLE: Record<UnitDef['role'], string> = { harvester: 'Harvester', infantry: 'Infantry', antiarmor: 'Anti-armour', scout: 'Scout', tank: 'Tank', artillery: 'Artillery', air: 'Air', raider: 'Raider', support: 'Support', walker: 'Anti-armour', heavyinf: 'Heavy infantry' };
const ARMOUR: readonly [ArmorType, string][] = [
  ['light', 'Light'],
  ['heavy', 'Heavy'],
  ['air', 'Air'],
  ['structure', 'Buildings'],
];

/** Whether `w` is strong against an armour class (INF-3): the counter rule units pick their targets by (CMB-23). */
const hurts = (w: WeaponDef, armour: ArmorType): boolean => counters(w, armour);
/** Whether `w` is strong against units of kind `e` (CMB-23): their armour, and whether they are infantry (WLK-17, HVY-10). */
const hurtsUnit = (w: WeaponDef, e: UnitDef): boolean => counters(w, e.armor, !e.air && (e.squad ?? 1) > 1);

/** The longest reach of any of a unit's weapons, tiles. */
const reachOf = (d: UnitDef): number => Math.max(d.weapon?.range ?? 0, d.weapon2?.range ?? 0);

/**
 * Whether unit `d` beats enemy `e` by kiting it (INF-4, SKM-4): it fires on the move, out-ranges every weapon of `e` and
 * hurts `e`'s armour, so it can wear `e` down while backing off. Such an enemy is no weakness of `d`'s.
 */
const kites = (d: UnitDef, e: UnitDef): boolean => !!d.firesMoving && !!d.weapon && hurtsUnit(d.weapon, e) && d.weapon.range > reachOf(e);

const toughness = (hp: number): UnitCard['toughness'] => (hp < 150 ? 'Fragile' : hp < 400 ? 'Sturdy' : 'Very tough');
const speed = (s: number): UnitCard['speed'] => (s < 30 ? 'Slow' : s < 50 ? 'Average' : 'Fast');
const range = (r: number): NonNullable<UnitCard['range']> => (r < 2 ? 'Melee' : r < 5 ? 'Short' : r < 8 ? 'Medium' : 'Long');

/** What an unarmed unit does in place of fighting (INF-3), in plain words, or null: an unarmed healer's healing (the Choir's until SHB-46; none since). */
export function workOf(d: UnitDef): string | null {
  if (d.weapon || !d.repair) return null;
  return `Heals friendly units within ${d.repair.range} tiles`;
}

/** A rocket tank (the Hornet, HRN-6): a tank whose weapon looses a volley of rockets. */
const ROCKET_TANK = 'Rocket tank';

/** What a fast skirmisher that fires on the move says of it (HRN-6). */
export const FIRES_MOVING_TEXT = 'Fires on the move';
/** The tag of a unit that fires over buildings (WLK-18). */
export const FIRES_OVER_TEXT = 'Fires over buildings';

/** A hero's aura (HERO-9) in plain words, or null. */
export const auraOf = (d: UnitDef): string | null => (d.aura ? `Boosts the firepower of friendly units within ${d.aura.range} tiles by ${d.aura.pct}%` : null);

/**
 * An armed unit's area heal, damage boost and Resonance widening (the Monolith since SHB-47) in plain words (SHB-52), or
 * null for a unit without them. An unarmed healer says what it does through `workOf` instead.
 */
export function mendsOf(d: UnitDef): string | null {
  if (!d.weapon || !d.repair) return null;
  const parts = [`Heals friendly units within ${d.repair.range} tiles by ${d.repair.rate} hit points a second`];
  if (d.boost) parts.push(`lifts their damage by ${d.boost.pct}%`);
  if (d.link) parts.push(`widens Resonance to every unit within ${d.link} tiles`);
  return parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}` : parts[0]!;
}

/** What a crusher runs over (BAL-1, BAL-10, WLK-4) in plain words, or null. */
export function crushesOf(d: UnitDef): string | null {
  if (!d.crusher) return null;
  if (d.hero) return 'Every ground unit but a hero';
  // Heavy infantry stands its ground against tanks (HVY-2, HVY-6); walkers crush it (WLK-16, round 11).
  if (d.walker) return 'All infantry and smaller vehicles (not heroes or other walkers)';
  return 'Infantry squads (not heavy infantry)';
}

/** What heavy infantry says of crushers (HVY-2, HVY-6). */
export const UNCRUSHABLE_TEXT = 'Cannot be crushed by tanks (walkers still crush it)';

/** A unit kind's tech tier (INF-6): the highest tier of the building that trains it and the buildings it requires. */
export const unitTier = (d: UnitDef): number => Math.max(...[d.builtAt, ...d.requires].map((b) => BUILDING_DEFS[b]?.tier ?? 1));

/**
 * Where a unit kind goes in every unit list, the build sidebar and the unit sheet alike (INF-9): the harvester, then the
 * infantry squads with the heavy infantry right after them, then the other units by tier, the hero last. Within a group,
 * definition order. In the two-column sidebar this puts the heavy infantry right of the anti-armour squad and the scout
 * and main tank in one row (Buggy | Bulwark, Stalker | Brute, Flicker | Geode).
 */
const listGroup = (kind: string): number => {
  const d = UNIT_DEFS[kind] as UnitDef;
  if (d.capacity !== undefined) return 0;
  if (isInfantry(kind)) return 1;
  if (d.hero) return 9;
  return 1 + unitTier(d);
};

/** The units of `faction` in list order (INF-9). */
export const unitOrder = (faction: Faction): string[] =>
  Object.keys(UNIT_DEFS)
    .filter((k) => UNIT_DEFS[k]?.faction === faction)
    .sort((a, b) => listGroup(a) - listGroup(b));

/**
 * One card per unit kind of `faction`, in list order (INF-9). With three factions a card's
 * strengths and weaknesses are written against one opposing faction, `versus`: by default the one `faction` faces unless
 * another is picked (`defaultEnemy`); the unit sheet lets the player switch it.
 */
export function unitCards(faction: Faction, versus: Faction = defaultEnemy(faction)): UnitCard[] {
  const enemies = Object.values(UNIT_DEFS).filter((d) => d.faction === versus);
  return unitOrder(faction)
    .map((kind) => [kind, UNIT_DEFS[kind] as UnitDef] as const)
    .map(([kind, d]) => {
      const w = d.weapon;
      return {
        kind,
        name: d.name,
        cost: d.cost,
        role: d.hero ? 'Hero tank' : d.role === 'tank' && w?.type === 'rocket' && w.salvo ? ROCKET_TANK : ROLE[d.role],
        toughness: toughness(d.hp),
        speed: speed(d.speed),
        range: w ? range(w.range) : null,
        hitsAir: !!w?.antiAir,
        regenerates: d.regen !== undefined,
        canAttack: !!w,
        work: workOf(d),
        firesMoving: !!d.firesMoving && !!w,
        firesOver: !!d.walker && !!w,
        aura: auraOf(d),
        mends: mendsOf(d),
        crushes: crushesOf(d),
        uncrushable: d.uncrushable ? UNCRUSHABLE_TEXT : null,
        // Unit armour classes the enemy fields no unit of (no aircraft, since the heroes replaced them) are left out.
        // A class is listed with the enemy kinds of it the weapon is strong against (heavy infantry take more from blast,
        // HVY-10; walkers' rails do less to squads, WLK-17); structures when it is strong against them.
        strong: w
          ? ARMOUR.map(([a, label]) => ({ armour: label, units: enemies.filter((e) => e.armor === a && hurtsUnit(w, e) && mayHit(w.type, !!d.hero, e.hitOnlyBy, !!w.highReach)).map((e) => e.name), structure: a === 'structure' }))
              .filter((x) => (x.structure ? hurts(w, 'structure') : x.units.length > 0))
              .map(({ armour, units }) => ({ armour, units }))
          : [],
        trainedAt: BUILDING_DEFS[d.builtAt]?.name ?? d.builtAt,
        needs: d.requires.map((r) => BUILDING_DEFS[r]?.name ?? r),
        stats: unitStats(d),
        weak: enemies.filter((e) => e.weapon && hurtsUnit(e.weapon, d) && mayHit(e.weapon.type, !!e.hero, d.hitOnlyBy, !!e.weapon.highReach) && !kites(d, e)).map((e) => e.name),
      };
    });
}
