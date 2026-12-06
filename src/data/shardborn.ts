import type { BuildingDef, UnitDef } from './defs';

/**
 * The Shardborn, a third faction (spec 035): the draft roster as data (SHB-1). Milestone 0 only: these kinds are NOT in
 * UNIT_DEFS or BUILDING_DEFS, and nothing in the simulation, the AI or the menus reads them. The 3D mockup
 * (`?mockup=shardborn`, SHB-5) and its tests are the only readers until milestone 1 makes the faction playable.
 *
 * Prism weapons (Refraction) arrive with the `prism` damage type in milestone 1; until then they are drawn as `beam`.
 */

/** The faction id the Shardborn will have once `Faction` gains it (milestone 1). */
export const SHARDBORN = 'crystal' as const;

export type ShardbornUnitDef = Omit<UnitDef, 'faction'> & { faction: typeof SHARDBORN };
export type ShardbornBuildingDef = Omit<BuildingDef, 'faction'> & { faction: typeof SHARDBORN };

const f = SHARDBORN;

export const SHARDBORN_BUILDINGS: Readonly<Record<string, ShardbornBuildingDef>> = {
  shb_core: { faction: f, name: 'Seed Core', w: 3, h: 3, hp: 1450, cost: 0, buildTime: 0, requires: [], power: 20, vision: 9, hq: true, tier: 1 },
  shb_well: { faction: f, name: 'Prism Well', w: 2, h: 2, hp: 550, cost: 275, buildTime: 300, requires: ['shb_core'], power: 65, vision: 5, tier: 1 },
  // Rooted economy (spec 035): mines the shard tiles under it and within 3 tiles of it, and docks Tumblers.
  shb_root: { faction: f, name: 'Root Spire', w: 3, h: 2, hp: 850, cost: 600, buildTime: 500, requires: ['shb_well'], power: -14, vision: 6, refinery: true, tier: 1 },
  shb_garden: { faction: f, name: 'Facet Garden', w: 2, h: 2, hp: 650, cost: 375, buildTime: 400, requires: ['shb_well'], power: -9, vision: 6, tier: 1 },
  shb_forge: { faction: f, name: 'Geode Forge', w: 3, h: 3, hp: 1050, cost: 875, buildTime: 700, requires: ['shb_root', 'shb_garden'], power: -23, vision: 6, tier: 2 },
  shb_refractor: {
    faction: f, name: 'Refractor', w: 1, h: 1, hp: 800, cost: 425, buildTime: 340, requires: ['shb_garden'], power: -14, vision: 8, needsPower: true, tier: 1,
    weapon: { damage: 40, range: 7, cooldown: 24, type: 'beam', antiAir: true, antiGround: true },
  },
  shb_vault: { faction: f, name: 'Resonance Vault', w: 2, h: 2, hp: 680, cost: 1050, buildTime: 780, requires: ['shb_forge'], power: -38, vision: 6, tier: 3 },
  shb_cascade: {
    faction: f, name: 'Cascade Engine', w: 3, h: 3, hp: 950, cost: 2900, buildTime: 1450, requires: ['shb_vault'], power: -85, vision: 6, needsPower: true, tier: 3,
    superweapon: { charge: 20 * 230, damage: 850, radius: 4.5 },
  },
};

export const SHARDBORN_UNITS: Readonly<Record<string, ShardbornUnitDef>> = {
  shb_tumbler: { faction: f, name: 'Tumbler', speed: 32, hp: 380, radius: 96, vision: 6, cost: 400, buildTime: 450, builtAt: 'shb_forge', requires: ['shb_root'], armor: 'heavy', capacity: 200, role: 'harvester' },
  shb_shardling: {
    faction: f, name: 'Shardling', speed: 27, hp: 90, radius: 80, vision: 7, cost: 110, buildTime: 130, builtAt: 'shb_garden', requires: [], armor: 'light', squad: 3, role: 'infantry',
    weapon: { damage: 6, range: 4.5, cooldown: 10, type: 'beam', antiAir: true, antiGround: true },
  },
  shb_lancer: {
    faction: f, name: 'Splinter', speed: 26, hp: 95, radius: 80, vision: 7, cost: 240, buildTime: 200, builtAt: 'shb_garden', requires: ['shb_forge'], armor: 'light', squad: 3, role: 'antiarmor',
    // Fires a volley of three crystal shards, not a beam (owner, 2026-12-05).
    weapon: { damage: 12, range: 6, cooldown: 24, type: 'lance', antiAir: false, antiGround: true, flight: 5, salvo: { count: 3, gap: 3 } },
  },
  shb_flicker: {
    faction: f, name: 'Flicker', speed: 78, hp: 130, radius: 80, vision: 11, cost: 230, buildTime: 210, builtAt: 'shb_forge', requires: [], armor: 'air', air: true, role: 'scout',
    weapon: { damage: 7, range: 3.5, cooldown: 8, type: 'beam', antiAir: false, antiGround: true },
  },
  shb_geode: {
    faction: f, name: 'Geode', speed: 36, hp: 640, radius: 108, vision: 7, cost: 820, buildTime: 460, builtAt: 'shb_forge', requires: [], armor: 'heavy', crusher: true, role: 'tank',
    weapon: { damage: 48, range: 4, cooldown: 22, type: 'beam', antiAir: false, antiGround: true },
  },
  shb_lens: {
    faction: f, name: 'Lens Array', speed: 23, hp: 230, radius: 100, vision: 8, cost: 880, buildTime: 510, builtAt: 'shb_forge', requires: ['shb_vault'], armor: 'heavy', role: 'artillery',
    // A continuous laser, direct fire, held on its target in damage ticks: 13 every 10 ticks, the same damage per second
    // as before (spec 035, Continuous laser). It cannot move while firing, and nearby Lens Arrays join their beams
    // (Focus); both arrive with the simulation in milestone 1.
    weapon: { damage: 13, range: 11, cooldown: 10, type: 'beam', antiAir: false, antiGround: true },
  },
  // The Shardborn's Field Mender (CMB-15): no gun; regrows damaged Shardborn units and widens Resonance (spec 035).
  shb_choir: {
    faction: f, name: 'Choir', speed: 36, hp: 320, radius: 100, vision: 7, cost: 700, buildTime: 450, builtAt: 'shb_forge', requires: [], armor: 'air', air: true, role: 'support',
    repair: { rate: 6, range: 3, self: 3 },
  },
  shb_monolith: {
    faction: f, name: 'Monolith', speed: 26, hp: 1250, radius: 128, vision: 8, cost: 1500, buildTime: 700, builtAt: 'shb_forge', requires: ['shb_vault'], armor: 'heavy', crusher: true, walker: true, firesMoving: true, role: 'walker',
    // Three pink beams, one from each shard spike on its top (owner, 2026-12-05).
    weapon: { damage: 34, range: 8, cooldown: 50, type: 'beam', antiAir: false, antiGround: true, salvo: { count: 3, gap: 2 } },
  },
  shb_heartstone: {
    faction: f, name: 'Heartstone', speed: 19, hp: 6000, radius: 160, vision: 10, cost: 3000, buildTime: 900, builtAt: 'shb_forge', requires: ['shb_vault'], armor: 'heavy', hero: true, aura: { range: 5, pct: 10 }, crusher: true, crushRadius: 232, turnRate: 4, role: 'tank',
    // Three crystal blasts in a row, then a cooldown; each bursts over an area (owner, 2026-12-05).
    weapon: { damage: 65, range: 7, cooldown: 60, type: 'beam', flight: 8, antiAir: true, antiGround: true, splash: 1.2, salvo: { count: 3, gap: 6 } },
  },
};

/** A Shardborn unit kind's definition, or undefined for any other kind. */
export const shardbornUnit = (kind: string): ShardbornUnitDef | undefined => SHARDBORN_UNITS[kind];
/** A Shardborn building kind's definition, or undefined for any other kind. */
export const shardbornBuilding = (kind: string): ShardbornBuildingDef | undefined => SHARDBORN_BUILDINGS[kind];
