import type { BuildingDef, UnitDef } from './defs';

/**
 * The walkers' rails do half their damage to infantry squads (WLK-17; owner, round 11: "walker rail units should be
 * weaker against infantry"): 30% against light infantry (rail does 60%), 70% against heavy infantry (rail does 140%).
 * Defined here, and re-exported by defs.ts, so both files use it without an import cycle.
 */
export const WALKER_VS_INFANTRY = 50;
/**
 * The heavy infantry's weapons against light armour, in percent (HVY-9; owner, round 14: "heavy infantry should be strong
 * against tier 1 and 2 units"): full damage and more to the light infantry, scouts and light vehicles of tiers 1 and 2, as
 * their rail or rockets already do to heavy armour. Was 60% (rail) and 45% (rocket). Here, with WALKER_VS_INFANTRY, because
 * this table loads before defs.ts.
 */
export const HVY_PCT: Readonly<{ light: number }> = { light: 110 };
/**
 * The Facetguard's rail against light armour (HVY-9): 100%, not HVY_PCT's 110%, to hold SHB-34 (owner's choice, round 14:
 * at 110% the Shardborn won 15 of 24 decided games, over 60%; its Resonance link shares its damage, so it did better in
 * large fights than the other heavy infantry).
 */
export const FACETGUARD_PCT: Readonly<{ light: number }> = { light: 100 };

/**
 * The Shardborn, a third faction (spec 035): the roster as data (SHB-1). Since milestone 1 these kinds are part of
 * UNIT_DEFS and BUILDING_DEFS, after the Aegis and Vrax kinds (SHB-6); the mockup (`?mockup=shardborn`, SHB-5) still
 * reads them from here.
 */

/** The Shardborn's faction id (SHB-6). */
export const SHARDBORN = 'crystal' as const;

export type ShardbornUnitDef = UnitDef & { faction: typeof SHARDBORN };
export type ShardbornBuildingDef = BuildingDef & { faction: typeof SHARDBORN };

const f = SHARDBORN;

/** Shatter (SHB-11): the percent of a Geode's, Monolith's or Heartstone's cost that forms as shards where it dies. */
export const SHATTER_PCT = 40;
/** Rooted mining (SHB-10): a Root Spire takes shards every this many ticks... */
export const ROOT_MINE_EVERY = 10;
/** ...this many at a time: about half a Shard Hauler's income beside a field (measured on Crossroads: see tests/unit/shardborn-sim.test.ts, SHB-10; 24 until 2026-12-06, 10 until haulers gathered half as fast in round 10, ECO-11; 7 until round 10's faction tuning: measured 0.43)... */
export const ROOT_MINE_TAKE = 6;
/** ...from one tile under it or within this many tiles of its footprint (Chebyshev). */
export const ROOT_MINE_REACH = 3;
/** Resonance (SHB-9): how far a Monolith widens the link, tiles (the Choir's until SHB-47, round 10). */
export const MONOLITH_LINK = 5;
// History: the Choir's heal was 2 hit points a second in rounds 5 and 6 (SHB-15, SHB-28), 4 again since SHB-44 (round 7).
// Since SHB-47 (owner, round 10: "Monolith should inherit choirs aura") the Monolith carries the heal, boost and link.
/** The Monolith (SHB-47): every second, each damaged unit of its owner within `range` tiles of it regrows `rate` hit points... */
export const MONOLITH_HEAL = { rate: 4, range: 3 } as const;
/** ...and units of its owner within `range` tiles of it deal `pct` percent more damage (several Monoliths: one boost at most). */
export const MONOLITH_BOOST = { range: 3, pct: 5 } as const;
/** The Starfall Engine's strike (SHB-16): shards each tile within this many tiles of the impact gains. */
export const CASCADE_SEEDS = { radius: 1.5, amount: 120 } as const;

/**
 * The Shardborn aircraft, the Flicker and the Choir, fly high (SHB-2): only rocket weapons, heroes' weapons (owner,
 * 2026-12-06; SHB-40) and weapons marked `highReach`, the Armoured Buggy's (the Scout Buggy's until round 13; owner, 2026-12-06, round 5), can hit them.
 */
export const HIGH_FLYER = { types: ['rocket'], heroes: true, highReach: true } as const;

/**
 * Every Shardborn unit links in Resonance (SHB-9). Only the Geode, Monolith and Heartstone carry crystal enough to shatter
 * when they die (SHB-11; owner, round 6: every Shardborn unit did before).
 */
const r = { resonant: true } as const;
const shatters = { shatter: SHATTER_PCT } as const;

// Half again the hit points (BLD-1, owner's round 14).
export const SHARDBORN_BUILDINGS: Readonly<Record<string, ShardbornBuildingDef>> = {
  shb_core: { faction: f, name: 'Seed Core', w: 3, h: 3, hp: 2175, cost: 0, buildTime: 0, requires: [], power: 20, vision: 12, hq: true, tier: 1 },
  shb_well: { faction: f, name: 'Prism Well', w: 2, h: 2, hp: 825, cost: 275, buildTime: 300, requires: ['shb_core'], power: 65, vision: 8, tier: 1 },
  // Rooted economy (spec 035): mines the shard tiles under it and within 3 tiles of it, and docks Tumblers.
  shb_root: { faction: f, name: 'Root Spire', w: 3, h: 2, hp: 1275, cost: 600, buildTime: 500, requires: ['shb_well'], power: -14, vision: 9, refinery: true, tier: 1, mines: { every: ROOT_MINE_EVERY, take: ROOT_MINE_TAKE, reach: ROOT_MINE_REACH } },
  shb_garden: { faction: f, name: 'Facet Garden', w: 2, h: 2, hp: 975, cost: 375, buildTime: 400, requires: ['shb_well'], power: -9, vision: 9, tier: 1 },
  shb_forge: { faction: f, name: 'Geode Forge', w: 3, h: 3, hp: 1575, cost: 875, buildTime: 700, requires: ['shb_root', 'shb_garden'], power: -23, vision: 9, tier: 2 },
  shb_refractor: {
    faction: f, name: 'Refractor', w: 1, h: 1, hp: 1200, cost: 425, buildTime: 340, requires: ['shb_garden'], power: -14, vision: 11, needsPower: true, tier: 1,
    // Reaches high flyers since CMB-22 (owner, round 11: "base defences should be able to shoot air").
    weapon: { damage: 40, range: 7, cooldown: 24, type: 'prism', antiAir: true, antiGround: true, highReach: true },
  },
  shb_vault: { faction: f, name: 'Resonance Vault', w: 2, h: 2, hp: 1020, cost: 1050, buildTime: 780, requires: ['shb_forge'], power: -38, vision: 9, tier: 3 },
  shb_cascade: {
    faction: f, name: 'Starfall Engine', w: 3, h: 3, hp: 1425, cost: 2900, buildTime: 1450, requires: ['shb_vault'], power: -85, vision: 9, needsPower: true, tier: 3,
    superweapon: { charge: 20 * 230, damage: 850, radius: 4.5, seeds: CASCADE_SEEDS },
  },
};

export const SHARDBORN_UNITS: Readonly<Record<string, ShardbornUnitDef>> = {
  shb_tumbler: { faction: f, name: 'Tumbler', speed: 32, hp: 380, radius: 96, vision: 6, cost: 400, buildTime: 450, builtAt: 'shb_forge', requires: ['shb_root'], armor: 'heavy', capacity: 200, role: 'harvester', ...r },
  // hp 120 (was 90) and the Splinter's 125 (was 95) since SHB-41 (round 6): tougher, now they leave no shards. They cost
  // more to match (120, was 110; the Splinter 250, was 240): at the old costs the Shardborn won 71% of decided games,
  // and once the AI pushed its expansions (AI-44) 130 and 280 left them at 33%.
  shb_shardling: {
    faction: f, name: 'Shardling', speed: 27, hp: 120, radius: 80, vision: 7, cost: 120, buildTime: 130, builtAt: 'shb_garden', requires: [], armor: 'light', squad: 3, role: 'infantry', ...r,
    // Fires a volley of three small crystal shards, not a beam (owner, 2026-12-05): the same damage a second against
    // infantry as the old prism beam (5 every 10 ticks), through the volley rules (SHB-12).
    weapon: { damage: 5, range: 4.5, cooldown: 30, type: 'pierce', antiAir: false, antiGround: true, flight: 3, salvo: { count: 3, gap: 3 } },
  },
  shb_lancer: {
    faction: f, name: 'Splinter', speed: 26, hp: 125, radius: 80, vision: 7, cost: 250, buildTime: 200, builtAt: 'shb_garden', requires: ['shb_forge'], armor: 'light', squad: 3, role: 'antiarmor', ...r,
    // Fires a volley of three crystal shards, not a beam (owner, 2026-12-05).
    weapon: { damage: 12, range: 6, cooldown: 24, type: 'rocket', antiAir: true, antiGround: true, flight: 5, salvo: { count: 3, gap: 3 } },
  },
  shb_flicker: {
    faction: f, name: 'Flicker', speed: 78, hp: 130, radius: 80, vision: 11, cost: 230, buildTime: 210, builtAt: 'shb_forge', requires: [], armor: 'air', air: true, hitOnlyBy: HIGH_FLYER, role: 'scout', ...r,
    weapon: { damage: 7, range: 3.5, cooldown: 8, type: 'prism', antiAir: true, antiGround: true },
  },
  // Cost 790 (was 820) since the owner's round 5 (2026-12-06): once AI-49 held back the next wave against a small threat,
  // the Shardborn with the Choir's heal at 2 won 4 of 12 against Vrax on the CI series (SHB-35: 35%).
  shb_geode: {
    faction: f, name: 'Geode', speed: 36, hp: 640, radius: 108, vision: 7, cost: 790, buildTime: 460, builtAt: 'shb_forge', requires: [], armor: 'heavy', crusher: true, role: 'tank', ...r, ...shatters,
    weapon: { damage: 36, range: 4.5, cooldown: 22, type: 'rail', antiAir: false, antiGround: true },
  },
  shb_lens: {
    faction: f, name: 'Lens Array', speed: 29, hp: 230, radius: 100, vision: 8, cost: 940, buildTime: 510, builtAt: 'shb_forge', requires: ['shb_vault'], armor: 'heavy', role: 'artillery', ...r,
    // A continuous laser, direct fire, held on its target in damage ticks: 13 every 10 ticks, the same damage per second
    // as before (spec 035, Continuous laser). It cannot move while firing, and nearby Lens Arrays join their beams
    // (Focus): a channelled laser (SHB-13, SHB-14). Its `laser` damage burns armour and buildings, little use against
    // infantry (owner, 2026-12-05). Cost 940 (was 880) pays for the owner's round 4 (2026-12-06): speed 29 (was 23) and a
    // Focus that burns heavy armour; at 880 the Shardborn won 61% of their decided games over seeds 1-8 (SHB-34's mark: 60%).
    weapon: { damage: 13, range: 13, cooldown: 10, type: 'laser', antiAir: false, antiGround: true, channel: true },
  },
  // The Shardborn's fast attacker (SHB-46; owner, round 10: "Turn choir into a laser shooting fast attack unit ufo like the
  // hornet"): a high-flying crystal saucer that looses a burst of four laser pulses on the move, at ground and air, high
  // flyers included (`highReach`; owner, 2026-12-14: "hornet can shoot air").
  // Its old heal, boost and link moved to the Monolith (SHB-47); its escort is retired (SHB-48). Cost 800 (first draft
  // 900; SHB-46, round 10's faction tuning) became 1100 with a 90-tick reload (was 60) in round 11 (SHB-53): the same
  // damage per second as the Hornet, which counters it (SHB-54).
  // Range 7.5 (was 5) since SHB-56 (owner, round 12); 500 hit points (was 300) and 30 s to build (was 420 ticks) since
  // SHB-57 (owner, round 12: "change choir hp to 500. choir, skimmer and hornet takes 30 seconds to build").
  shb_choir: { faction: f, name: 'Choir', speed: 60, hp: 500, radius: 100, vision: 8, cost: 1100, buildTime: 600, builtAt: 'shb_forge', requires: [], armor: 'air', air: true, hitOnlyBy: HIGH_FLYER, firesMoving: true, role: 'tank', ...r, weapon: { damage: 22, range: 7.5, cooldown: 80, type: 'laser', antiAir: true, antiGround: true, highReach: true, salvo: { count: 4, gap: 3 } } },
  // Shardborn heavy infantry (HVY-1; owner, round 7): a crystal-clad pair with crystal lances, trained at the Facet Garden
  // once a Resonance Vault stands. Tanks and walkers cannot crush it (HVY-2). Rail, not prism: it stops armour (HVY-3).
  // Too small to shatter (SHB-11).
  shb_facetguard: {
    faction: f, name: 'Facetguard', speed: 33, hp: 340, radius: 88, vision: 8, cost: 460, buildTime: 300, builtAt: 'shb_garden', requires: ['shb_vault'], armor: 'heavy', squad: 2, uncrushable: true, role: 'heavyinf', ...r,
    weapon: { damage: 34, range: 7, cooldown: 30, type: 'rail', antiAir: false, antiGround: true, pct: FACETGUARD_PCT },
  },
  shb_monolith: {
    faction: f, name: 'Monolith', speed: 26, hp: 1250, radius: 128, vision: 8, cost: 1700, buildTime: 700, builtAt: 'shb_forge', requires: ['shb_vault'], armor: 'heavy', crusher: true, walker: true, firesMoving: true, role: 'walker', ...r, ...shatters,
    // Three pink beams, one from each shard spike on its top (owner, 2026-12-05). Rail, as the other walkers: weak against
    // infantry (owner, 2026-12-05); still drawn as pink beams (SHB-19). 40 a beam, 120 a volley: more than the Aegis
    // Sentinel's and Vrax Thresher's 110 at the same cooldown, with the Sentinel's hit points and no regeneration (owner,
    // 2026-12-06: the Monolith's firepower should lead the walkers'; it was 34, 102 a volley).
    weapon: { damage: 40, range: 8, cooldown: 50, type: 'rail', antiAir: false, antiGround: true, salvo: { count: 3, gap: 2 }, vsInfantry: WALKER_VS_INFANTRY },
    // Cost 1700 (SHB-59; owner, round 14: "monolith costs 1500", then 1700 after SHB-34's run); round 10 had raised it to
    // 2000 for the old Choir's aura (SHB-47).
    // The old Choir's aura (SHB-47; owner, round 10): it regrows and lifts the damage of its owner's units near it, itself
    // included, and widens Resonance (SHB-9).
    repair: { rate: MONOLITH_HEAL.rate, range: MONOLITH_HEAL.range, self: 0, area: true }, boost: MONOLITH_BOOST, link: MONOLITH_LINK,
  },
  // The Shardborn hero: 9000 hit points for 4000 (HERO-13; owner, round 14).
  shb_heartstone: {
    faction: f, name: 'Heartstone', speed: 19, hp: 9000, radius: 160, vision: 10, cost: 4000, buildTime: 900, builtAt: 'shb_forge', requires: ['shb_vault'], armor: 'heavy', hero: true, aura: { range: 5, pct: 10 }, crusher: true, crushRadius: 232, turnRate: 4, role: 'tank', ...r, ...shatters,
    // One massive laser beam every 3 s (LSR-2; owner, round 12: "heartsone shoots a massive beam instead and with laser
    // damage type"; it was three crystal blasts of 65 of the beam type, 100% against every armour): one shot, burning over an area where it
    // lands (it lands the next tick, so the splash rule applies). Drawn and heard as its own beam (`look`). 240 (was 195,
    // round 12's balance pass, SHB-34): at laser's 40% against light armour the beam fells a Skitterer or a Spitter near
    // its centre in one shot, as the old volley did, though still not a Rifleman (96 at the centre, against 100); and its
    // splash is 1.5 tiles (was 1.2), so a beam into a swarm fells more of it.
    weapon: { damage: 240, range: 7, cooldown: 60, type: 'laser', flight: 1, antiAir: true, antiGround: true, splash: 1.5, look: 'heartBeam' },
  },
};

/** A Shardborn unit kind's definition, or undefined for any other kind. */
export const shardbornUnit = (kind: string): ShardbornUnitDef | undefined => SHARDBORN_UNITS[kind];
/** A Shardborn building kind's definition, or undefined for any other kind. */
export const shardbornBuilding = (kind: string): ShardbornBuildingDef | undefined => SHARDBORN_BUILDINGS[kind];
