import { FACETGUARD_PCT, HVY_PCT, SHARDBORN_BUILDINGS, SHARDBORN_UNITS, WALKER_VS_INFANTRY } from './shardborn';

export { FACETGUARD_PCT, HVY_PCT };

export { WALKER_VS_INFANTRY };

/**
 * Static definitions for the three factions (the Shardborn's kinds come from ./shardborn, SHB-6). All lengths in tiles unless noted; times in ticks (20 per second);
 * speeds in fixed-point units per tick (256 = 1 tile). Balance lives here and is tuned through the AI harness.
 */

/** The factions (SHB-6): Aegis Union, Vrax Hive and the Shardborn. The one Faction type of the game. */
export type Faction = 'human' | 'alien' | 'crystal';
/** Every faction, in table order. */
export const FACTIONS: readonly Faction[] = ['human', 'alien', 'crystal'];
export type ArmorType = 'light' | 'heavy' | 'structure' | 'air';
// `lance` is gone since LSR-1 (owner, round 12): the Glare Skimmer's lance does `laser` damage, drawn and heard as before.
export type DamageType = 'pierce' | 'rocket' | 'blast' | 'claw' | 'bite' | 'beam' | 'rail' | 'prism' | 'laser';

export interface WeaponDef {
  damage: number;
  /** Range in tiles. */
  range: number;
  /** Ticks between shots. */
  cooldown: number;
  type: DamageType;
  antiAir: boolean;
  antiGround: boolean;
  /** Splash radius in tiles (0 = single target). */
  splash?: number;
  /** Ticks a projectile takes to land (0 = instant). */
  flight?: number;
  /** Lobbed: fires over buildings (CMB-14). */
  indirect?: boolean;
  /** Tiles within which it cannot fire (CMB-19): artillery cannot hit what is right beside it. */
  minRange?: number;
  /**
   * A salvo (HERO-7): `count` missiles per shot, one launched every `gap` ticks, each landing on its own. On a main weapon
   * it is a volley (SHB-12): `count` shots at the target, `gap` ticks apart, each dealing the weapon's damage.
   */
  salvo?: { count: number; gap: number };
  /**
   * Its damage against infantry squads (isInfantry), in percent of what its damage type does to their armour (WLK-17;
   * owner, round 11: "walker rail units should be weaker against infantry"). Applies to shots that hit at once.
   */
  vsInfantry?: number;
  /**
   * Its damage against these armour classes, in percent, in place of its damage type's (HVY-9; owner, round 14: "heavy
   * infantry should be strong against tier 1 and 2 units"). Carried by its projectiles.
   */
  pct?: Partial<Record<ArmorType, number>>;
  /**
   * How its shots are drawn and heard, in place of its damage type: the `weapon` of its shot events (LSR-1: the Glare
   * Skimmer's lance, `laser` damage since round 12, still drawn and heard as its held lance beam, SKM-4, SKM-5).
   */
  look?: string;
  /**
   * A channelled laser (SHB-13): it fires only once its unit has stood still for PLANT_TICKS, holds its beam while it
   * keeps firing, and joins nearby channelled lasers on the same target (Focus, SHB-14).
   */
  channel?: boolean;
  /** Half-width of the firing cone in facing steps for a slow turner (default FIRE_ARC); the Paladin pods fire in a wide cone (HERO-8). */
  arc?: number;
  /**
   * Reaches high flyers (SHB-40): passes a unit's `hitOnlyBy` limit when that limit takes `highReach` weapons. The Scout
   * Buggy's gun (owner, 2026-12-06, round 5: "Aegis scout buggy car can shoot up").
   */
  highReach?: boolean;
  /**
   * Unguided against infantry (HRN-8): fired at an infantry-class unit (`isInfantry`), each shot flies to the point where
   * the target stood when that shot launched and hurts only an enemy infantry-class unit standing there then
   * (UNGUIDED_HIT_RADIUS); against anything else its shots track the target as every other weapon's do. The Hornet's
   * rockets (owner, 2026-12-13, round 9).
   */
  unguidedVs?: 'infantry';
}

/**
 * How near the point an unguided shot lands on (HRN-8) an infantry-class unit's centre must be for the shot to hurt it,
 * fixed point: half a tile, a little more than the widest infantry's radius (88), less than the ground even the slowest
 * infantry covers at full speed in the Hornet's 6-tick rocket flight (26 * 6 = 156).
 */
export const UNGUIDED_HIT_RADIUS = 128;

export interface UnitDef {
  faction: Faction;
  name: string;
  speed: number;
  hp: number;
  /** Collision radius in fixed-point units. */
  radius: number;
  /** Vision radius in whole tiles. */
  vision: number;
  cost: number;
  buildTime: number;
  /** Building kind that trains this unit. */
  builtAt: string;
  /** Building kinds the player must own. */
  requires: string[];
  armor: ArmorType;
  weapon?: WeaponDef;
  /** A second weapon with its own cooldown and range (HERO-7). */
  weapon2?: WeaponDef;
  air?: boolean;
  /** Haulers: shards carried per trip. */
  capacity?: number;
  /** HP regained per second-tick interval of 20 ticks when out of combat (aliens). */
  regen?: number;
  /** Infantry squads: figures in the squad; damage scales with figures still standing (SQD-1). */
  squad?: number;
  /** A hero (HERO-1): one at a time per player, alive or in production. */
  hero?: boolean;
  /** A hero's aura (HERO-9): the owner's other units within `range` tiles of it deal `pct` percent more damage. */
  aura?: { range: number; pct: number };
  /** A heavy vehicle that crushes enemy infantry squads it drives over (BAL-1). */
  crusher?: boolean;
  /** A walker (WLK-4): a tier 3 legged battle unit that crushes every enemy ground unit but heroes and other walkers. */
  walker?: boolean;
  /** How far from its centre a crusher flattens, fixed-point (default its radius); a hero crushes all under its body (BAL-16). */
  crushRadius?: number;
  /** Keeps shooting at enemies in range while on a move order, without stopping (SKM-3); crushers do so too (BAL-11). */
  firesMoving?: boolean;
  /** Heavy infantry (HVY-2): tanks cannot crush it; walkers (WLK-16) and heroes still do. */
  uncrushable?: boolean;
  /**
   * Turns slowly (HERO-5): facing steps (of 256 a circle) a tick. Such a unit turns in place before it walks a new way,
   * fires only at what it faces, and is never shoved by smaller units.
   */
  turnRate?: number;
  /**
   * An area mender (the Monolith, SHB-47; the Choir's until round 10): once a second it regrows `rate` hit points on every
   * damaged unit of its owner whose centre is within `range` tiles of its own, every kind and itself included. `area` must
   * be set: no unit mends a single vehicle any more (HRN-7). `self` is unused (0).
   */
  repair?: { rate: number; range: number; self: number; area?: boolean };
  /** Units of its owner within `range` tiles of it deal `pct` percent more damage; several do not stack (the Monolith, SHB-47). */
  boost?: { range: number; pct: number };
  /** Links in Resonance with its owner's other resonant units (SHB-9). */
  resonant?: boolean;
  /** Widens Resonance (SHB-9): links every resonant unit of its owner within this many tiles of it (the Monolith, SHB-47). */
  link?: number;
  /** Shatter (SHB-11): on death, this percent of its cost forms as shards on its tile. */
  shatter?: number;
  /**
   * Only these may target or damage it (SHB-40): weapons of one of `types`; with `heroes`, any hero's weapons; and with
   * `highReach`, any weapon marked `highReach`. Every other weapon passes it over, its splash and bounces included;
   * superweapon strikes still hit it. Unset: no limit.
   */
  hitOnlyBy?: { types: readonly DamageType[]; heroes: boolean; highReach?: boolean };
  /** Role hint used by the AI for composition. */
  role: 'harvester' | 'infantry' | 'antiarmor' | 'scout' | 'tank' | 'artillery' | 'air' | 'raider' | 'support' | 'walker' | 'heavyinf';
}

/**
 * Whether a weapon of damage type `type`, fired by a hero or not, and reaching high or not (`highReach`), may target or
 * damage a unit under the `hitOnlyBy` limit `only` (SHB-40); no limit, it may. Air or ground is the weapon's own `antiAir`
 * and `antiGround`, checked apart from this.
 */
export const mayHit = (type: DamageType, hero: boolean, only: UnitDef['hitOnlyBy'], highReach = false): boolean =>
  !only || only.types.includes(type) || (only.heroes && hero) || (!!only.highReach && highReach);

export interface BuildingDef {
  faction: Faction;
  name: string;
  w: number;
  h: number;
  hp: number;
  cost: number;
  buildTime: number;
  requires: string[];
  /** Power output (+) or drain (-). */
  power: number;
  vision: number;
  /** Builds structures. */
  hq?: boolean;
  /** Accepts shard deliveries. */
  refinery?: boolean;
  weapon?: WeaponDef;
  /** Defences go offline when power is low. */
  needsPower?: boolean;
  /** Superweapon: charge time in ticks. */
  superweapon?: { charge: number; damage: number; radius: number; seeds?: { radius: number; amount: number } };
  /**
   * Mines by itself (SHB-10): every `every` ticks it takes up to `take` shards from one tile under its footprint or within
   * `reach` tiles of it (Chebyshev), and pays its owner for them.
   */
  mines?: { every: number; take: number; reach: number };
  /**
   * Repair drones (DRN-1, the Aegis Motor Pool): once a second it mends up to `count` of its owner's damaged units whose
   * centre is within `range` tiles of its footprint, `rate` hit points each, the most damaged first; never infantry-class
   * units (`isInfantry`; owner, 2026-12-13).
   */
  drones?: { count: number; range: number; rate: number };
  tier: 1 | 2 | 3;
}

/**
 * The Motor Pool's repair drones (DRN-1): units mended at once, reach in tiles from the footprint, hit points a second each.
 * Reach 2.5 (was 5) since DRN-5 (owner, round 10: "motor pool repair circle radius should be smaller like halved").
 */
export const DRONE_COUNT = 3;
export const DRONE_RANGE = 2.5;
export const DRONE_RATE = 5;

export const DAMAGE_PCT: Readonly<Record<DamageType, Readonly<Record<ArmorType, number>>>> = {
  pierce: { light: 100, heavy: 40, structure: 30, air: 100 },
  rocket: { light: 45, heavy: 150, structure: 80, air: 120 },
  // light 110 (was 80) since BAL-19 (owner, round 6): artillery counters massed infantry. air 100 (was 0) since HERO-11
  // (owner, round 7): the heroes' main guns fire blast shells and still hit the aircraft they aim at; artillery cannot aim
  // at aircraft (`antiAir: false`), so for it nothing changes.
  blast: { light: 110, heavy: 90, structure: 150, air: 100 },
  // air 100 (was 0) since CMB-22 (owner, round 11): the Spine Spire hits aircraft; claw-armed units cannot aim at them.
  claw: { light: 110, heavy: 80, structure: 60, air: 100 },
  // Small raiders' bites and slashes: deadly to infantry, little more than a nuisance to armour (BAL-3).
  bite: { light: 110, heavy: 40, structure: 50, air: 0 },
  beam: { light: 100, heavy: 100, structure: 100, air: 100 },
  // The walkers' rail (WLK-3): strong against armour, middling against infantry, cannot reach aircraft.
  rail: { light: 60, heavy: 140, structure: 80, air: 0 },
  // Refraction (SHB-8): the Shardborn prism beam, full damage to every unit, a little less to buildings; it bounces.
  prism: { light: 100, heavy: 70, structure: 60, air: 100 },
  // The Lens Array's laser (SHB-13), the Choir's pulses and the Glare Skimmer's lance (LSR-1): little use against
  // infantry. air 100 (was 0) since SHB-46 (owner, round 10): the Choir's laser pulses hit aircraft as the Hornet's rockets
  // do; the Lens Array and the Skimmer cannot aim at aircraft (`antiAir: false`). heavy 100 (was 110) and structure 100
  // (was 130) since LSR-1 (owner, round 12: "laser should be 100 against structure and 100% against heavy").
  laser: { light: 40, heavy: 100, structure: 100, air: 100 },
};

/**
 * What heavy-armoured infantry squads (the heavy infantry, HVY-1) take from these damage types, in percent, in place of
 * heavy armour's share (HVY-10; owner, round 14: heavy infantry "should still be weak against blast").
 */
export const HEAVY_INFANTRY_PCT: Readonly<Partial<Record<DamageType, number>>> = { blast: 140 };

/**
 * The percent of its damage weapon `w` does to `armor` (the damage table, DAMAGE_PCT): its own figure for that armour
 * if it has one (HVY-9), and what heavy-armoured `infantry` squads take from its damage type if that differs (HVY-10).
 */
export function pctOf(w: Pick<WeaponDef, 'type' | 'pct'>, armor: ArmorType, infantry = false): number {
  const hvy = infantry && armor === 'heavy' ? HEAVY_INFANTRY_PCT[w.type] : undefined;
  return hvy ?? w.pct?.[armor] ?? DAMAGE_PCT[w.type][armor];
}

/**
 * Whether weapon `w` counters `armor` (CMB-23, INF-3): it can aim at it (air or ground) and does full damage or more to
 * it (pctOf), after a weaker-against-infantry factor (`vsInfantry`, WLK-17) when the target is `infantry`. The unit sheet's
 * "Strong against" list and the units' own choice of target both go by it.
 */
export function counters(w: Pick<WeaponDef, 'type' | 'antiAir' | 'antiGround' | 'vsInfantry' | 'pct'>, armor: ArmorType, infantry = false): boolean {
  if (!(armor === 'air' ? w.antiAir : w.antiGround)) return false;
  const inf = infantry && w.vsInfantry !== undefined ? w.vsInfantry : 100;
  return pctOf(w, armor, infantry) * inf >= 100 * 100;
}

// Every building has half again the hit points it had (BLD-1; owner, round 14: "buildings should have 50% more health").
export const BUILDING_DEFS: Readonly<Record<string, BuildingDef>> = {
  // ---- Humans (Aegis Union): armoured, structured, combined arms ----
  hum_hq: { faction: 'human', name: 'Command Hub', w: 3, h: 3, hp: 2250, cost: 0, buildTime: 0, requires: [], power: 20, vision: 12, hq: true, tier: 1 },
  hum_reactor: { faction: 'human', name: 'Fusion Reactor', w: 2, h: 2, hp: 900, cost: 300, buildTime: 300, requires: ['hum_hq'], power: 70, vision: 8, tier: 1 },
  hum_refinery: { faction: 'human', name: 'Shard Refinery', w: 3, h: 2, hp: 1350, cost: 600, buildTime: 500, requires: ['hum_reactor'], power: -15, vision: 9, refinery: true, tier: 1 },
  hum_barracks: { faction: 'human', name: 'Garrison', w: 2, h: 2, hp: 1050, cost: 400, buildTime: 400, requires: ['hum_reactor'], power: -10, vision: 9, tier: 1 },
  // Repair drones mend up to three of its owner's units near it (DRN-1; owner, round 8).
  hum_factory: { faction: 'human', name: 'Motor Pool', w: 3, h: 3, hp: 1650, cost: 900, buildTime: 700, requires: ['hum_refinery', 'hum_barracks'], power: -25, vision: 9, tier: 2, drones: { count: DRONE_COUNT, range: DRONE_RANGE, rate: DRONE_RATE } },
  hum_turret: {
    faction: 'human', name: 'Pulse Turret', w: 1, h: 1, hp: 1350, cost: 450, buildTime: 350, requires: ['hum_barracks'], power: -15, vision: 11, needsPower: true, tier: 1,
    // A pulse beam: full damage to every armour, so armour cannot simply walk through the line (BAL-13).
    // Reaches high flyers since CMB-22 (owner, round 11: "base defences should be able to shoot air").
    weapon: { damage: 26, range: 7, cooldown: 14, type: 'beam', antiAir: true, antiGround: true, highReach: true },
  },
  hum_lab: { faction: 'human', name: 'Tech Lab', w: 2, h: 2, hp: 1050, cost: 1100, buildTime: 800, requires: ['hum_factory'], power: -40, vision: 9, tier: 3 },
  hum_lance: {
    faction: 'human', name: 'Orbital Lance', w: 3, h: 3, hp: 1500, cost: 3000, buildTime: 1500, requires: ['hum_lab'], power: -90, vision: 9, needsPower: true, tier: 3,
    superweapon: { charge: 20 * 240, damage: 900, radius: 4 },
  },

  // ---- Aliens (Vrax Hive): fast, organic, regenerating ----
  ali_hq: { faction: 'alien', name: 'Hive Heart', w: 3, h: 3, hp: 2100, cost: 0, buildTime: 0, requires: [], power: 20, vision: 12, hq: true, tier: 1 },
  ali_generator: { faction: 'alien', name: 'Bio-Generator', w: 2, h: 2, hp: 750, cost: 250, buildTime: 300, requires: ['ali_hq'], power: 60, vision: 8, tier: 1 },
  ali_extractor: { faction: 'alien', name: 'Shard Extractor', w: 3, h: 2, hp: 1200, cost: 550, buildTime: 500, requires: ['ali_generator'], power: -12, vision: 9, refinery: true, tier: 1 },
  ali_nest: { faction: 'alien', name: 'Spawn Nest', w: 2, h: 2, hp: 900, cost: 350, buildTime: 400, requires: ['ali_generator'], power: -8, vision: 9, tier: 1 },
  ali_pit: { faction: 'alien', name: 'Brood Pit', w: 3, h: 3, hp: 1500, cost: 850, buildTime: 700, requires: ['ali_extractor', 'ali_nest'], power: -22, vision: 9, tier: 2 },
  ali_spire: {
    faction: 'alien', name: 'Spine Spire', w: 1, h: 1, hp: 1050, cost: 400, buildTime: 320, requires: ['ali_nest'], power: -12, vision: 11, needsPower: true, tier: 1,
    // Aims at aircraft, high flyers included, since CMB-22 (owner, round 11).
    weapon: { damage: 32, range: 6.8, cooldown: 18, type: 'claw', antiAir: true, antiGround: true, highReach: true },
  },
  ali_evolver: { faction: 'alien', name: 'Evolution Chamber', w: 2, h: 2, hp: 975, cost: 1000, buildTime: 750, requires: ['ali_pit'], power: -35, vision: 9, tier: 3 },
  ali_rift: {
    faction: 'alien', name: 'Rift Maw', w: 3, h: 3, hp: 1350, cost: 2800, buildTime: 1400, requires: ['ali_evolver'], power: -80, vision: 9, needsPower: true, tier: 3,
    superweapon: { charge: 20 * 220, damage: 800, radius: 5 },
  },

  // ---- Shardborn (spec 035): after the Aegis and Vrax kinds, which keep their order (SHB-6) ----
  ...SHARDBORN_BUILDINGS,
};

/**
 * Ticks an artillery shell is in the air (CMB-18): it lands where its target stood when it was fired, so a target on the move
 * can get clear. 25 (1.25 s) since the owner's round 8 ("revert artillery shot to take slightly longer in air to hit");
 * 20 (1 s) in round 6 (issue #227), 30 before that.
 */
export const ARTILLERY_FLIGHT = 25;
/** Artillery cannot fire at anything within this many tiles of it (CMB-19). */
export const ARTILLERY_MIN_RANGE = 4;

export const UNIT_DEFS: Readonly<Record<string, UnitDef>> = {
  // ---- Humans ----
  hum_hauler: { faction: 'human', name: 'Shard Hauler', speed: 30, hp: 400, radius: 96, vision: 6, cost: 400, buildTime: 450, builtAt: 'hum_factory', requires: ['hum_refinery'], armor: 'heavy', capacity: 200, role: 'harvester' },
  hum_rifleman: {
    faction: 'human', name: 'Rifleman', speed: 28, hp: 100, radius: 80, vision: 7, cost: 100, buildTime: 120, builtAt: 'hum_barracks', requires: [], armor: 'light', squad: 3, role: 'infantry',
    weapon: { damage: 7, range: 5, cooldown: 10, type: 'pierce', antiAir: true, antiGround: true },
  },
  hum_rocketeer: {
    faction: 'human', name: 'Rocketeer', speed: 27, hp: 100, radius: 80, vision: 7, cost: 250, buildTime: 200, builtAt: 'hum_barracks', requires: ['hum_factory'], armor: 'light', squad: 3, role: 'antiarmor',
    weapon: { damage: 38, range: 6, cooldown: 30, type: 'rocket', antiAir: true, antiGround: true, flight: 6 },
  },
  // The Armoured Buggy (BUG-1; owner, round 13: "an armored buggy so 400 health costing 350 credits ... a buggy unit that
  // can soak up damage"): the Scout Buggy armoured up, 400 hit points (was 160) for 350 credits (was 250), the rest as before.
  // It fires on the move (BUG-3; owner, round 14), as the Hornet and the Glare Skimmer do.
  hum_buggy: {
    faction: 'human', name: 'Armoured Buggy', speed: 70, hp: 400, radius: 80, vision: 11, cost: 350, buildTime: 220, builtAt: 'hum_factory', requires: [], armor: 'light', firesMoving: true, role: 'scout',
    // Shoots up, and reaches the Shardborn's high flyers (owner, 2026-12-06, round 5; SHB-40), as the Flicker, a scout, hits air.
    weapon: { damage: 7, range: 4.5, cooldown: 8, type: 'pierce', antiAir: true, antiGround: true, highReach: true },
  },
  hum_tank: {
    faction: 'human', name: 'Bulwark Tank', speed: 42, hp: 550, radius: 104, vision: 7, cost: 800, buildTime: 450, builtAt: 'hum_factory', requires: [], armor: 'heavy', crusher: true, role: 'tank',
    // Range 6 since the owner's round 8 (BAL-18; 6 before 2026-12-06, then 5, briefly 6 again in round 7, then 5.5).
    weapon: { damage: 38, range: 6, cooldown: 25, type: 'rocket', antiAir: false, antiGround: true, flight: 3 },
  },
  hum_artillery: {
    faction: 'human', name: 'Hammer Artillery', speed: 26, hp: 250, radius: 100, vision: 8, cost: 900, buildTime: 520, builtAt: 'hum_factory', requires: ['hum_lab'], armor: 'heavy', role: 'artillery',
    weapon: { damage: 64, range: 13, cooldown: 60, type: 'blast', antiAir: false, antiGround: true, splash: 1.75, flight: ARTILLERY_FLIGHT, indirect: true, minRange: ARTILLERY_MIN_RANGE },
  },
  // A fast hit-and-run rocket tank (HRN-1; owner, round 8, in the Field Mender's place): it looses a barrage of six
  // rockets, keeps firing on the move (HRN-2) and pulls back while it reloads. Light armour, no crushing. Cost 1100 (was
  // 750) and a 6 s reload (120 ticks, was 80) since HRN-9 (owner, round 10). 30 s to build (was 420 ticks) since HRN-11
  // (owner, round 12).
  hum_hornet: {
    faction: 'human', name: 'Hornet', speed: 58, hp: 320, radius: 100, vision: 8, cost: 1100, buildTime: 600, builtAt: 'hum_factory', requires: [], armor: 'light', firesMoving: true, role: 'tank',
    // Its rockets track vehicles but fly unguided at infantry (HRN-8; owner, round 9).
    // Range 7 (was 6) since HRN-10 (owner, round 12).
    weapon: { damage: 16, range: 7, cooldown: 100, type: 'rocket', antiAir: true, antiGround: true, flight: 6, salvo: { count: 6, gap: 2 }, unguidedVs: 'infantry' },
  },
  // Aegis heavy infantry (HVY-1; owner, round 7): a pair of chrome battle robots with blaster arms (round 8), trained at the Garrison once a
  // Tech Lab stands. Tanks and walkers cannot crush it (HVY-2); its rail stops armour (HVY-3).
  hum_bastion: {
    faction: 'human', name: 'Bastion', speed: 32, hp: 360, radius: 88, vision: 8, cost: 450, buildTime: 300, builtAt: 'hum_barracks', requires: ['hum_lab'], armor: 'heavy', squad: 2, uncrushable: true, role: 'heavyinf',
    weapon: { damage: 34, range: 7, cooldown: 30, type: 'rail', antiAir: false, antiGround: true, pct: HVY_PCT },
  },
  // The Aegis walker (WLK-1): a two-legged rail-cannon walker built in any number once a Tech Lab stands; crushes every
  // smaller ground unit (WLK-4) and fires on the move (WLK-5).
  hum_sentinel: {
    faction: 'human', name: 'Sentinel', speed: 27, hp: 1250, radius: 128, vision: 8, cost: 1500, buildTime: 700, builtAt: 'hum_factory', requires: ['hum_lab'], armor: 'heavy', crusher: true, walker: true, firesMoving: true, role: 'walker',
    weapon: { damage: 110, range: 8, cooldown: 50, type: 'rail', antiAir: false, antiGround: true, vsInfantry: WALKER_VS_INFANTRY },
  },

  // The Aegis hero (HERO-1): a giant four-legged assault walker whose cannons and missile pods engage ground and air alike; one at a
  // time, and it slowly repairs itself. Heroes fire slow, heavy shots that burst over an area (HERO-4). Every hero has
  // 9000 hit points (was 6000) and costs 4000 (was 3000) (HERO-13; owner, round 14).
  hum_paladin: {
    faction: 'human', name: 'Paladin', speed: 20, hp: 9000, radius: 180, vision: 9, cost: 4000, buildTime: 900, builtAt: 'hum_factory', requires: ['hum_lab'], armor: 'heavy', regen: 2, hero: true, aura: { range: 5, pct: 10 }, crusher: true, crushRadius: 256, turnRate: 4, role: 'tank',
    // Blast shells (HERO-11; owner, round 7: it was rocket).
    weapon: { damage: 105, range: 7, cooldown: 36, type: 'blast', antiAir: true, antiGround: true, flight: 5, splash: 0.9 },
    // The shoulder missile pods (HERO-7): a salvo of four every 4 s at range 9, ground and air.
    weapon2: { damage: 18, range: 9, cooldown: 80, type: 'rocket', antiAir: true, antiGround: true, flight: 12, splash: 1, indirect: true, arc: 43, salvo: { count: 4, gap: 3 } },
  },

  // ---- Aliens ----
  ali_gorger: { faction: 'alien', name: 'Gorger', speed: 34, hp: 350, radius: 96, vision: 6, cost: 350, buildTime: 420, builtAt: 'ali_pit', requires: ['ali_extractor'], armor: 'heavy', capacity: 200, regen: 2, role: 'harvester' },
  ali_skitter: {
    faction: 'alien', name: 'Skitterer', speed: 47, hp: 77, radius: 70, vision: 7, cost: 80, buildTime: 100, builtAt: 'ali_nest', requires: [], armor: 'light', regen: 1, squad: 3, role: 'raider',
    weapon: { damage: 7, range: 1.5, cooldown: 8, type: 'bite', antiAir: false, antiGround: true },
  },
  ali_spitter: {
    faction: 'alien', name: 'Spitter', speed: 29, hp: 82, radius: 76, vision: 7, cost: 220, buildTime: 200, builtAt: 'ali_nest', requires: ['ali_pit'], armor: 'light', regen: 1, squad: 3, role: 'antiarmor',
    // 33 damage (was 30) since BAL-20 (round 13): mixed Aegis and Vrax armies even again under CMB-23.
    weapon: { damage: 33, range: 6, cooldown: 26, type: 'rocket', antiAir: true, antiGround: true, flight: 6 },
  },
  // 150 hit points (was 110) since BAL-20 (round 13): an equal match for the Armoured Buggy (BUG-1) at equal cost.
  ali_stalker: {
    faction: 'alien', name: 'Stalker', speed: 86, hp: 150, radius: 76, vision: 11, cost: 220, buildTime: 200, builtAt: 'ali_pit', requires: [], armor: 'light', regen: 2, role: 'scout',
    weapon: { damage: 8, range: 1.6, cooldown: 7, type: 'bite', antiAir: false, antiGround: true },
  },
  // 660 hit points (was 620) since BAL-20 (round 13): with units firing at what they counter (CMB-23) the Aegis rockets
  // all go for the Brutes.
  ali_brute: {
    faction: 'alien', name: 'Brute', speed: 38, hp: 660, radius: 112, vision: 6, cost: 830, buildTime: 500, builtAt: 'ali_pit', requires: [], armor: 'heavy', regen: 2, crusher: true, role: 'tank',
    weapon: { damage: 58, range: 1.9, cooldown: 20, type: 'claw', antiAir: false, antiGround: true },
  },
  ali_lobber: {
    faction: 'alien', name: 'Lobber', speed: 26, hp: 240, radius: 100, vision: 8, cost: 800, buildTime: 500, builtAt: 'ali_pit', requires: ['ali_evolver'], armor: 'heavy', regen: 2, role: 'artillery',
    weapon: { damage: 68, range: 13, cooldown: 56, type: 'blast', antiAir: false, antiGround: true, splash: 1.75, flight: ARTILLERY_FLIGHT, indirect: true, minRange: ARTILLERY_MIN_RANGE },
  },
  // A hovering anti-armour skimmer (SKM-1): out-ranges tanks with a lance beam it fires on the move (SKM-3); crushes nothing.
  // Cost 1000 (was 950) since SKM-7 (owner, round 10). Its lance does `laser` damage since LSR-1 (owner, round 12: "remove
  // lance damage type and change it to laser for glare skimmer"); its shots still look and sound like the lance (`look`).
  // 30 s to build (was 520 ticks) since SKM-8 (owner, round 12).
  ali_skimmer: {
    faction: 'alien', name: 'Glare Skimmer', speed: 38, hp: 400, radius: 104, vision: 9, cost: 1000, buildTime: 600, builtAt: 'ali_pit', requires: [], armor: 'heavy', regen: 2, firesMoving: true, role: 'antiarmor',
    weapon: { damage: 60, range: 8, cooldown: 40, type: 'laser', antiAir: false, antiGround: true, look: 'lance' },
  },
  // Vrax heavy infantry (HVY-1; owner, round 7): a chitin-plated pair hurling large acid blobs, trained at the Spawn Nest once an
  // Evolution Chamber stands. Tanks and walkers cannot crush it (HVY-2); it regenerates as every Vrax unit does.
  ali_carapace: {
    faction: 'alien', name: 'Carapace', speed: 36, hp: 330, radius: 88, vision: 8, cost: 430, buildTime: 300, builtAt: 'ali_nest', requires: ['ali_evolver'], armor: 'heavy', regen: 2, squad: 2, uncrushable: true, role: 'heavyinf',
    weapon: { damage: 30, range: 7, cooldown: 28, type: 'rocket', antiAir: false, antiGround: true, flight: 6, pct: HVY_PCT },
  },
  // The Vrax walker (WLK-2): a three-legged rail-spine walker built in any number once an Evolution Chamber stands; crushes
  // every smaller ground unit (WLK-4), fires on the move (WLK-5) and regenerates.
  ali_thresher: {
    faction: 'alien', name: 'Thresher', speed: 27, hp: 1200, radius: 128, vision: 8, cost: 1500, buildTime: 700, builtAt: 'ali_pit', requires: ['ali_evolver'], armor: 'heavy', regen: 2, crusher: true, walker: true, firesMoving: true, role: 'walker',
    weapon: { damage: 110, range: 8, cooldown: 50, type: 'rail', antiAir: false, antiGround: true, vsInfantry: WALKER_VS_INFANTRY },
  },
  // The Vrax hero (HERO-2): a towering six-legged bio-walker whose acid cannon hits ground and air; one at a time, and
  // it regenerates. 9000 hit points for 4000 (HERO-13).
  ali_strider: {
    faction: 'alien', name: 'Dreadstrider', speed: 20, hp: 9000, radius: 150, vision: 10, cost: 4000, buildTime: 900, builtAt: 'ali_pit', requires: ['ali_evolver'], armor: 'heavy', regen: 3, hero: true, aura: { range: 5, pct: 10 }, crusher: true, crushRadius: 224, turnRate: 4, role: 'tank',
    // Blast shells (HERO-11; owner, round 7: it was rocket).
    weapon: { damage: 120, range: 7, cooldown: 36, type: 'blast', antiAir: true, antiGround: true, flight: 5, splash: 0.9 },
  },

  // ---- Shardborn (spec 035): after the Aegis and Vrax kinds, which keep their order (SHB-6) ----
  ...SHARDBORN_UNITS,
};

export const unitDef = (kind: string): UnitDef => {
  const d = UNIT_DEFS[kind];
  if (!d) throw new Error(`unknown unit kind: ${kind}`);
  return d;
};

/**
 * Whether a unit of kind `crusher` runs over an enemy unit of kind `victim` (BAL-1, BAL-10, WLK-4): every crusher
 * flattens infantry squads, a walker flattens any ground unit but a hero or another walker, and a hero flattens any
 * ground unit but another hero. Aircraft are never crushed.
 */
/**
 * Whether a unit of kind `kind` is infantry-class (HRN-8, DRN-1): a ground unit of more than one figure, that is the
 * infantry squads of every faction (the Vrax swarm squads among them) and the heavy infantry pairs. Single-figure ground
 * units (vehicles, beasts, walkers, heroes) and aircraft are not.
 */
export function isInfantry(kind: string): boolean {
  const d = unitDef(kind);
  return !d.air && (d.squad ?? 1) > 1;
}

export function canCrush(crusher: string, victim: string): boolean {
  const c = unitDef(crusher);
  const v = unitDef(victim);
  if (!c.crusher || v.air || v.hero) return false;
  if (c.hero) return true;
  // A walker crushes every infantry squad, heavy infantry included (WLK-16; owner, round 11: "walkers can crush all infantry").
  if (c.walker) return !v.walker;
  // Heavy infantry stands its ground against tanks (HVY-2; owner, round 7).
  if (v.uncrushable) return false;
  return (v.squad ?? 1) > 1;
}

export const buildingDef = (kind: string): BuildingDef => {
  const d = BUILDING_DEFS[kind];
  if (!d) throw new Error(`unknown building kind: ${kind}`);
  return d;
};

export const isBuildingKind = (kind: string): boolean => kind in BUILDING_DEFS;

/** Unit kinds a building kind can train. */
export const trainableAt = (buildingKind: string): string[] => Object.keys(UNIT_DEFS).filter((k) => (UNIT_DEFS[k] as UnitDef).builtAt === buildingKind);

/** Structure kinds a faction can build with its headquarters. */
export const structuresOf = (faction: Faction): string[] => Object.keys(BUILDING_DEFS).filter((k) => (BUILDING_DEFS[k] as BuildingDef).faction === faction && !(BUILDING_DEFS[k] as BuildingDef).hq);

const firstBuilding = (faction: Faction, f: (d: BuildingDef) => boolean | undefined): string => {
  const k = Object.keys(BUILDING_DEFS).find((k) => (BUILDING_DEFS[k] as BuildingDef).faction === faction && f(BUILDING_DEFS[k] as BuildingDef));
  if (k === undefined) throw new Error(`no such building for ${faction}`);
  return k;
};
/** A faction's headquarters kind (SHB-6), from the table. */
export const hqOf = (faction: Faction): string => firstBuilding(faction, (d) => d.hq);
/** A faction's refinery kind (SHB-6), from the table: its first building that takes deliveries. */
export const refineryOf = (faction: Faction): string => firstBuilding(faction, (d) => d.refinery);
/** A faction's hauler kind (SHB-6), from the table: its first unit that carries shards. */
export const haulerOf = (faction: Faction): string => {
  const k = Object.keys(UNIT_DEFS).find((k) => (UNIT_DEFS[k] as UnitDef).faction === faction && (UNIT_DEFS[k] as UnitDef).capacity !== undefined);
  if (k === undefined) throw new Error(`no hauler for ${faction}`);
  return k;
};

/**
 * The tiles where a refinery standing at (tx, ty) may have its dock pad (ECO-7): every tile just outside its footprint
 * that touches a side (not the diagonal corners). The set is closed under the half turn of a point-symmetric map: the
 * mirror image of each spot is a spot of the mirrored footprint. Empty for other buildings.
 */
export function padSpots(kind: string, tx: number, ty: number): [number, number][] {
  const d = BUILDING_DEFS[kind] as BuildingDef | undefined;
  if (!d?.refinery) return [];
  const out: [number, number][] = [];
  for (let x = 0; x < d.w; x++) out.push([tx + x, ty - 1], [tx + x, ty + d.h]);
  for (let y = 0; y < d.h; y++) out.push([tx - 1, ty + y], [tx + d.w, ty + y]);
  return out;
}

/**
 * The dock pad of a refinery placed at (tx, ty) (ECO-7): of its pad spots that are open ground (`open`), the one nearest
 * the nearest shards (`shardDist2` gives the squared distance from a tile to them, Infinity if none). Ties go by how far
 * the spot is from the map centre along each axis and on which diagonal side of it, all unchanged by the half turn, so
 * on a point-symmetric map the mirror image of a refinery always gets the mirror image of its pad. If no spot is open,
 * the best spot is taken anyway (haulers then unload beside the refinery, ECO-9).
 */
export function choosePad(
  kind: string,
  tx: number,
  ty: number,
  width: number,
  height: number,
  open: (x: number, y: number) => boolean,
  shardDist2: (x: number, y: number) => number,
): [number, number] | undefined {
  const spots = padSpots(kind, tx, ty);
  if (spots.length === 0) return undefined;
  const key = ([x, y]: [number, number]): number[] => {
    const cx = 2 * x + 1 - width;
    const cy = 2 * y + 1 - height;
    return [open(x, y) ? 0 : 1, shardDist2(x, y), Math.abs(cx), Math.abs(cy), Math.sign(cx * cy)];
  };
  let best = spots[0] as [number, number];
  let bk = key(best);
  for (const p of spots.slice(1)) {
    const k = key(p);
    const i = k.findIndex((v, j) => v !== bk[j]);
    if (i >= 0 && (k[i] as number) < (bk[i] as number)) {
      best = p;
      bk = k;
    }
  }
  return best;
}

/** Squared distance from (x, y) to the nearest tile with shards in a row-major grid, or Infinity if there are none. */
export function nearestShard2(shards: ArrayLike<number>, width: number, x: number, y: number): number {
  let best = Infinity;
  for (let i = 0; i < shards.length; i++) {
    if (!shards[i]) continue;
    const dx = (i % width) - x;
    const dy = Math.floor(i / width) - y;
    const d = dx * dx + dy * dy;
    if (d < best) best = d;
  }
  return best;
}
