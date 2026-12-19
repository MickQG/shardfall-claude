import { box, createModel, cylinder, sphere, type Material, type VoxelModel } from './model';
import { CRYSTAL_UNIT_MODELS } from './crystal';

/** A unit is a hull plus an optional turret that turns independently about `pivot` (voxels from the hull's centre, z up). */
export interface UnitModel {
  hull: VoxelModel;
  turret?: { model: VoxelModel; pivot: { x: number; y: number; z: number } };
  /** Height in px at which an overlay (rotor, wings) sits above the ground centre. */
  overlayY?: number;
  /** Where hauled shards show, in voxels from the hull's centre. */
  loadPivot?: { x: number; y: number; z: number };
}

const mat = (color: number, o: Partial<Material> = {}): Material => ({ color, ...o });

// Human palette.
const STEEL = mat(0x8a97a6, { metal: true });
const STEEL_D = mat(0x4d5966, { metal: true });
const RUBBER = mat(0x222a33);
const TEAM = mat(0xffffff, { team: true });
const GLASS = mat(0x7fd6ff, { glow: true });
const WARM = mat(0xffb347, { glow: true });
const HELMET = mat(0xcdd8e4);
const GUN = mat(0x222c36);
const CARGO = mat(0x35e0a1, { glow: true });
// Alien palette.
const HIVE = mat(0x8a56b8);
const HIVE_D = mat(0x3d2552);
const HIVE_L = mat(0xb184dc);
const SAC = mat(0xb6ff5c, { glow: true });
const BONE = mat(0xe6dcc8);

/** Unit models are authored at half-size voxels (16 per tile) for finer detail. */
const unit = (sx: number, sy: number, sz: number, mats: readonly Material[]): VoxelModel => createModel(sx, sy, sz, mats, 0.5);

/** Forward is +x; y is the unit's left (screen left-down); z is up. */

function rifleman(rocket: boolean): UnitModel {
  const m = unit(10, 8, 13, [STEEL, STEEL_D, RUBBER, TEAM, HELMET, GLASS, GUN, WARM]);
  box(m, 3, 2, 0, 2, 2, 5, 3); // legs
  box(m, 3, 4, 0, 2, 2, 5, 3);
  box(m, 2, 2, 5, 4, 4, 4, 1); // torso
  box(m, 2, 2, 5, 4, 4, 1, 2); // belt
  box(m, 1, 3, 5, 1, 2, 3, 4); // team backpack
  box(m, 3, 1, 6, 2, 1, 3, 1); // arms
  box(m, 3, 6, 6, 2, 1, 3, 1);
  box(m, 3, 3, 9, 3, 3, 3, 5); // helmet
  box(m, 6, 3, 10, 1, 3, 1, 6); // visor
  if (rocket) {
    box(m, 0, 5, 8, 9, 2, 2, 2); // shoulder launcher
    box(m, 9, 5, 8, 1, 2, 2, 8);
  } else {
    box(m, 5, 6, 6, 5, 1, 1, 7); // rifle
    box(m, 4, 5, 6, 1, 1, 1, 7);
  }
  return { hull: m };
}

/** The Bastion's chrome (owner, round 8), and the red of its eye and arm emitters. */
const CHROME = mat(0xdde3e8, { metal: true });
const CHROME_D = mat(0x9aa3ab, { metal: true });
const RED_EYE = mat(0xff2a1a, { glow: true });

/**
 * Bastion (HVY-5) in the classic view: a chrome battle robot (owner, round 8), bulkier than the rifleman: a tall rounded
 * helmet with a crown fin and a dark visor slot holding a red eye, a chrome chest with a team plate over a ribbed waist,
 * team-capped shoulders, and both forearms held forward as blasters ending in red emitters.
 */
function bastion(): UnitModel {
  const m = unit(13, 12, 18, [CHROME, CHROME_D, RUBBER, TEAM, GUN, RED_EYE]);
  box(m, 4, 3, 0, 4, 2, 2, 2); // heavy feet
  box(m, 4, 7, 0, 4, 2, 2, 2);
  box(m, 4, 3, 2, 3, 2, 5, 1); // chrome legs
  box(m, 4, 7, 2, 3, 2, 5, 1);
  box(m, 6, 3, 4, 1, 2, 1, 4); // team knee guards
  box(m, 6, 7, 4, 1, 2, 1, 4);
  box(m, 3, 3, 7, 5, 6, 1, 5); // hips
  box(m, 4, 3, 8, 4, 6, 1, 2); // ribbed waist
  box(m, 4, 3, 9, 4, 6, 1, 5);
  box(m, 3, 2, 10, 5, 8, 3, 1); // chest
  box(m, 8, 4, 10, 1, 4, 2, 4); // team chest plate
  box(m, 3, 0, 12, 5, 3, 1, 1); // shoulders, capped in team colour
  box(m, 3, 9, 12, 5, 3, 1, 1);
  box(m, 3, 0, 13, 5, 3, 1, 4);
  box(m, 3, 9, 13, 5, 3, 1, 4);
  box(m, 4, 0, 9, 2, 2, 3, 2); // upper arms
  box(m, 4, 10, 9, 2, 2, 3, 2);
  box(m, 6, 0, 9, 4, 2, 2, 1); // forearm blasters, held forward, about as long as the upper arms are tall (owner, round 9)
  box(m, 6, 10, 9, 4, 2, 2, 1);
  box(m, 10, 0, 9, 1, 2, 2, 6); // their red emitters
  box(m, 10, 10, 9, 1, 2, 2, 6);
  box(m, 4, 4, 13, 5, 4, 4, 1); // helmet
  box(m, 5, 5, 17, 3, 2, 1, 2); // crown fin
  box(m, 9, 4, 14, 1, 4, 1, 5); // dark visor slot
  box(m, 9, 5, 14, 1, 2, 1, 6); // the red eye in it
  return { hull: m };
}

function buggy(): UnitModel {
  const m = unit(16, 10, 9, [STEEL, STEEL_D, RUBBER, TEAM, GLASS, GUN]);
  for (const x of [2, 10]) for (const y of [0, 8]) box(m, x, y, 0, 4, 2, 4, 3); // wheels
  box(m, 2, 2, 2, 12, 6, 2, 1); // chassis
  box(m, 11, 2, 4, 4, 6, 1, 4); // team hood
  box(m, 5, 2, 4, 1, 1, 3, 2); // roll cage
  box(m, 5, 7, 4, 1, 1, 3, 2);
  box(m, 9, 2, 4, 1, 1, 3, 2);
  box(m, 9, 7, 4, 1, 1, 3, 2);
  box(m, 5, 2, 7, 5, 1, 1, 2);
  box(m, 5, 7, 7, 5, 1, 1, 2);
  box(m, 6, 3, 4, 3, 4, 1, 5); // seat
  box(m, 3, 4, 4, 2, 2, 3, 2); // gun mount
  box(m, 5, 4, 6, 7, 1, 1, 6);
  box(m, 5, 5, 6, 7, 1, 1, 6);
  // Armour (BUG-2): skirt plates between the wheels, a ram plate across the nose and a plate on the cage.
  box(m, 6, 1, 1, 4, 1, 3, 2);
  box(m, 6, 8, 1, 4, 1, 3, 2);
  box(m, 15, 2, 1, 1, 6, 3, 2);
  box(m, 5, 2, 8, 5, 6, 1, 1);
  return { hull: m };
}

function tank(): UnitModel {
  const h = unit(20, 12, 5, [STEEL, STEEL_D, RUBBER, TEAM, WARM]);
  for (const y of [0, 9]) {
    box(h, 1, y, 0, 18, 3, 3, 3); // tracks
    box(h, 0, y, 0, 1, 3, 2, 3);
    box(h, 19, y, 0, 1, 3, 2, 3);
    box(h, 1, y, 3, 18, 3, 1, 2); // track guards
  }
  box(h, 2, 3, 1, 16, 6, 3, 1); // hull
  box(h, 15, 3, 4, 3, 6, 1, 1); // glacis
  box(h, 17, 3, 3, 2, 6, 1, 1);
  box(h, 2, 4, 4, 5, 4, 1, 2); // engine deck
  box(h, 1, 4, 3, 1, 1, 1, 5); // exhaust
  box(h, 1, 7, 3, 1, 1, 1, 5);
  box(h, 4, 3, 2, 10, 1, 1, 4); // team stripes
  box(h, 4, 8, 2, 10, 1, 1, 4);
  const t = unit(14, 10, 6, [STEEL, STEEL_D, TEAM, WARM]);
  cylinder(t, 7, 5, 0, 4.2, 2, 1);
  cylinder(t, 7, 5, 2, 3, 1, 1);
  cylinder(t, 5.5, 5, 3, 1.2, 1, 2);
  box(t, 8, 3, 0, 1, 4, 3, 1); // mantlet
  box(t, 9, 4, 1, 5, 2, 2, 2); // barrel
  box(t, 13, 4, 1, 1, 2, 2, 4); // muzzle
  box(t, 5, 1, 1, 3, 1, 1, 3); // team band
  box(t, 5, 8, 1, 3, 1, 1, 3);
  return { hull: h, turret: { model: t, pivot: { x: -1, y: 0, z: 4 } } };
}

/** The Paladin hero (HERO-1): bigger than the tank, with twin barrels and a missile pod each side of its turret. */
function paladin(): UnitModel {
  const h = unit(24, 14, 6, [STEEL, STEEL_D, RUBBER, TEAM, WARM]);
  for (const y of [0, 11]) {
    box(h, 1, y, 0, 22, 3, 3, 3); // tracks
    box(h, 0, y, 0, 1, 3, 2, 3);
    box(h, 23, y, 0, 1, 3, 2, 3);
    box(h, 1, y, 3, 22, 3, 1, 2); // track guards
  }
  box(h, 2, 3, 1, 20, 8, 4, 1); // hull
  box(h, 18, 3, 5, 4, 8, 1, 2); // glacis armour
  box(h, 2, 4, 5, 6, 6, 1, 2); // engine deck
  box(h, 4, 3, 3, 14, 1, 1, 4); // team stripes
  box(h, 4, 10, 3, 14, 1, 1, 4);
  const t = unit(18, 14, 7, [STEEL, STEEL_D, TEAM, WARM]);
  cylinder(t, 8, 7, 0, 5, 3, 1);
  cylinder(t, 8, 7, 3, 3.6, 1, 3);
  box(t, 3, 1, 0, 8, 2, 3, 2); // missile pods
  box(t, 3, 11, 0, 8, 2, 3, 2);
  box(t, 10, 5, 1, 2, 4, 3, 1); // twin mantlet
  box(t, 12, 5, 1, 6, 1, 2, 2); // twin barrels
  box(t, 12, 8, 1, 6, 1, 2, 2);
  box(t, 17, 5, 1, 1, 4, 2, 4); // muzzles
  return { hull: h, turret: { model: t, pivot: { x: -1, y: 0, z: 5 } } };
}

function artillery(): UnitModel {
  const h = unit(22, 12, 5, [STEEL, STEEL_D, RUBBER, TEAM, WARM]);
  for (const y of [0, 9]) {
    box(h, 1, y, 0, 20, 3, 3, 3);
    box(h, 1, y, 3, 20, 3, 1, 2);
  }
  box(h, 2, 3, 1, 18, 6, 3, 1);
  box(h, 0, 2, 1, 2, 8, 2, 2); // rear spade
  box(h, 4, 3, 2, 11, 1, 1, 4);
  box(h, 4, 8, 2, 11, 1, 1, 4);
  box(h, 16, 4, 4, 3, 4, 1, 2);
  const t = unit(22, 10, 12, [STEEL, STEEL_D, TEAM, WARM]);
  cylinder(t, 8, 5, 0, 3.8, 3, 1);
  box(t, 5, 2, 3, 6, 6, 3, 2); // breech housing
  box(t, 6, 2, 3, 4, 1, 1, 3);
  for (let i = 0; i < 4; i++) box(t, 9 + i * 3, 4, 4 + i, 3, 2, 1, 2); // rising barrel
  box(t, 21, 3, 8, 1, 4, 2, 4);
  return { hull: h, turret: { model: t, pivot: { x: -2, y: 0, z: 4 } } };
}

function hauler(): UnitModel {
  const m = unit(24, 12, 10, [STEEL, STEEL_D, RUBBER, TEAM, GLASS, CARGO, WARM]);
  for (const x of [3, 9, 18]) for (const y of [0, 10]) box(m, x, y, 0, 4, 2, 4, 3);
  box(m, 2, 2, 2, 20, 8, 2, 2); // chassis
  box(m, 15, 2, 4, 7, 8, 4, 1); // cab
  box(m, 21, 3, 6, 1, 6, 2, 5); // windshield
  box(m, 15, 2, 8, 7, 8, 1, 4); // team roof
  box(m, 2, 2, 4, 13, 8, 1, 1); // bed
  box(m, 2, 2, 5, 13, 1, 3, 1);
  box(m, 2, 9, 5, 13, 1, 3, 1);
  box(m, 2, 2, 5, 1, 8, 3, 1);
  box(m, 14, 2, 5, 1, 8, 3, 1);
  box(m, 3, 3, 5, 11, 6, 1, 7); // load bay light
  box(m, 22, 3, 2, 1, 1, 1, 7); // headlights
  box(m, 22, 8, 2, 1, 1, 1, 7);
  return { hull: m, loadPivot: { x: -4, y: 0, z: 6 } };
}

/** The Hornet's slate panels (HRN-3), as in the 3D view. */
const SLATE = mat(0x6a7883, { metal: true });
const SLATE_D = mat(0x404b54, { metal: true });

/**
 * The Hornet in the classic view (HRN-3): a very low, flat wedge on two tracks, no longer than the tank and far flatter
 * (owner, round 9), with team-coloured side plates and a team chevron on its raked glacis; no turret, but two big rocket
 * pods on its shoulders, nose up, that swing together toward the target, each with dark tube mouths across its face.
 */
function hornet(): UnitModel {
  const h = unit(19, 12, 3, [SLATE, SLATE_D, RUBBER, TEAM, GLASS, WARM]);
  for (const y of [0, 10]) {
    box(h, 1, y, 0, 16, 2, 2, 2); // tracks
    box(h, 0, y, 0, 1, 2, 1, 2);
    box(h, 17, y, 0, 1, 2, 1, 2);
  }
  box(h, 0, 2, 0, 18, 8, 2, 1); // lower hull
  box(h, 18, 3, 1, 1, 6, 1, 1); // the sharp nose
  box(h, 1, 1, 2, 14, 10, 1, 0); // the flat deck
  box(h, 3, 0, 2, 10, 1, 1, 3); // team side plates over the tracks
  box(h, 3, 11, 2, 10, 1, 1, 3);
  box(h, 15, 2, 1, 3, 8, 1, 0); // the raked glacis
  box(h, 15, 4, 1, 2, 1, 1, 3); // team chevron on the glacis
  box(h, 15, 7, 1, 2, 1, 1, 3);
  box(h, 16, 5, 1, 2, 2, 1, 3);
  box(h, 12, 5, 2, 2, 2, 1, 4); // sensor dome
  box(h, 2, 4, 2, 3, 4, 1, 1); // power vent at the tail
  box(h, 0, 4, 1, 1, 4, 1, 5); // its lit slot
  box(h, 18, 3, 0, 1, 1, 1, 4); // running lights
  box(h, 18, 8, 0, 1, 1, 1, 4);
  const t = unit(12, 14, 4, [SLATE, SLATE_D, TEAM, GUN, GLASS]);
  box(t, 3, 4, 0, 4, 6, 1, 1); // the low swivel frame between the pods
  for (const y of [0, 10]) {
    box(t, 1, y, 0, 9, 4, 2, 1); // a big rocket pod
    box(t, 5, y, 2, 5, 4, 1, 1); // its raised front, nose up
    box(t, 10, y, 0, 1, 4, 3, 3); // its face, the tube mouths
    box(t, 2, y === 0 ? 0 : 13, 1, 7, 1, 1, 2); // team stripe along its outer side
    box(t, 6, y + 1, 3, 3, 2, 1, 2); // team panel on top
    box(t, 2, y + 1, 2, 1, 2, 1, 4); // a lit tab
  }
  return { hull: h, turret: { model: t, pivot: { x: -2, y: 0, z: 3 } } };
}

function gorger(): UnitModel {
  const m = unit(24, 16, 12, [HIVE, HIVE_D, HIVE_L, SAC, TEAM, BONE]);
  sphere(m, 6, 8, 5, 4.6, 1);
  sphere(m, 12, 8, 5, 5, 1);
  sphere(m, 18, 8, 5, 3.4, 3);
  sphere(m, 8, 8, 9, 3, 4); // glowing sac
  for (const x of [6, 10, 14]) {
    box(m, x, 1, 0, 1, 3, 3, 2);
    box(m, x, 12, 0, 1, 3, 3, 2);
    box(m, x, 0, 0, 2, 1, 1, 2);
    box(m, x, 15, 0, 2, 1, 1, 2);
  }
  box(m, 20, 5, 3, 3, 1, 1, 6); // mandibles
  box(m, 20, 10, 3, 3, 1, 1, 6);
  box(m, 20, 6, 6, 1, 1, 1, 5); // team eyes
  box(m, 20, 9, 6, 1, 1, 1, 5);
  return { hull: m };
}

function skitter(): UnitModel {
  const m = unit(14, 12, 8, [HIVE, HIVE_D, TEAM, SAC, HIVE_L]);
  sphere(m, 6, 6, 4, 3.2, 1);
  sphere(m, 10, 6, 4, 2.2, 5);
  for (const x of [4, 6, 8]) {
    box(m, x, 0, 0, 1, 1, 3, 2);
    box(m, x, 11, 0, 1, 1, 3, 2);
    box(m, x, 1, 2, 1, 2, 1, 2);
    box(m, x, 9, 2, 1, 2, 1, 2);
  }
  box(m, 12, 4, 3, 2, 1, 1, 4); // claws
  box(m, 12, 7, 3, 2, 1, 1, 4);
  box(m, 11, 5, 5, 1, 1, 1, 3); // team eyes
  box(m, 11, 6, 5, 1, 1, 1, 3);
  box(m, 5, 6, 7, 1, 1, 1, 2); // spines
  box(m, 7, 6, 7, 1, 1, 1, 2);
  return { hull: m };
}

function spitter(): UnitModel {
  const m = unit(12, 10, 13, [HIVE, HIVE_D, HIVE_L, SAC, TEAM]);
  sphere(m, 5, 5, 5, 3.4, 1);
  box(m, 6, 4, 7, 2, 2, 3, 3); // neck
  sphere(m, 9, 5, 10, 2.2, 3);
  box(m, 10, 4, 8, 2, 2, 1, 4); // glowing mouth
  sphere(m, 3, 5, 9, 2.6, 4); // acid sac
  for (const [x, y] of [[3, 2], [3, 7], [7, 2], [7, 7]] as const) box(m, x, y, 0, 1, 1, 4, 2);
  box(m, 10, 4, 11, 1, 1, 1, 5);
  box(m, 10, 6, 11, 1, 1, 1, 5);
  return { hull: m };
}

/**
 * Carapace (HVY-5) in the classic view: an upright, hulking Vrax with a domed team shell over its back, bone spines
 * rising from it, a low head and a bone spine launcher with a glowing throat on its right arm.
 */
function carapace(): UnitModel {
  const m = unit(16, 14, 17, [HIVE, HIVE_D, HIVE_L, SAC, TEAM, BONE]);
  for (const y of [3, 9]) {
    box(m, 6, y, 0, 3, 2, 1, 6); // bone toes
    box(m, 5, y, 1, 2, 2, 3, 2); // shins
    box(m, 4, y, 4, 2, 2, 3, 1); // thighs
  }
  sphere(m, 6, 7, 9, 4, 1); // torso
  sphere(m, 5, 7, 11, 4.6, 5); // domed team shell
  sphere(m, 6, 7, 10, 3.6, 1);
  box(m, 1, 6, 8, 2, 2, 4, 2); // shell rim
  for (const [x, y] of [[3, 5], [4, 7], [3, 9]] as const) box(m, x, y, 15, 1, 1, 2, 6); // bone spines on the shell
  for (const y of [5, 9]) box(m, 3, y, 16, 1, 1, 1, 4); // glowing acid tips
  sphere(m, 10, 7, 9, 2, 3); // head
  box(m, 12, 6, 9, 1, 1, 1, 4); // eyes
  box(m, 12, 8, 9, 1, 1, 1, 4);
  box(m, 7, 11, 7, 8, 2, 2, 6); // spine launcher on the right arm
  box(m, 15, 11, 7, 1, 2, 2, 4); // its glowing throat
  box(m, 8, 1, 6, 6, 1, 2, 6); // bone blade on the left arm
  return { hull: m };
}

function stalker(): UnitModel {
  const m = unit(24, 10, 10, [HIVE, HIVE_D, HIVE_L, TEAM, BONE]);
  sphere(m, 6, 5, 4, 2.8, 1);
  sphere(m, 11, 5, 4, 3.1, 1);
  sphere(m, 16, 5, 4, 2.5, 1);
  sphere(m, 20, 5, 5, 2.2, 3);
  for (const x of [8, 12, 16]) {
    box(m, x, 1, 0, 1, 1, 5, 2);
    box(m, x, 8, 0, 1, 1, 5, 2);
  }
  box(m, 22, 3, 3, 2, 1, 1, 5); // blades
  box(m, 22, 6, 3, 2, 1, 1, 5);
  box(m, 0, 5, 3, 5, 1, 1, 2); // tail
  box(m, 21, 4, 6, 1, 1, 1, 4);
  box(m, 21, 6, 6, 1, 1, 1, 4);
  return { hull: m };
}

function brute(): UnitModel {
  const m = unit(20, 18, 19, [HIVE, HIVE_D, HIVE_L, TEAM, BONE]);
  sphere(m, 9, 9, 10, 6, 1);
  sphere(m, 9, 3, 14, 3.2, 3);
  sphere(m, 9, 15, 14, 3.2, 3);
  sphere(m, 14, 9, 15, 3, 3);
  box(m, 8, 1, 4, 3, 3, 9, 1); // arms
  box(m, 8, 14, 4, 3, 3, 9, 1);
  sphere(m, 9, 2, 3, 2.4, 2);
  sphere(m, 9, 16, 3, 2.4, 2);
  box(m, 6, 5, 0, 4, 3, 6, 2); // legs
  box(m, 6, 10, 0, 4, 3, 6, 2);
  for (const [x, z] of [[4, 15], [6, 17], [8, 18]] as const) box(m, x, 9, z, 1, 1, 3, 5); // back spikes
  box(m, 13, 6, 17, 1, 1, 3, 5); // horns
  box(m, 13, 11, 17, 1, 1, 3, 5);
  box(m, 16, 8, 15, 1, 2, 1, 4); // team eyes
  return { hull: m };
}

function lobber(): UnitModel {
  const m = unit(22, 16, 17, [HIVE, HIVE_D, HIVE_L, SAC, TEAM]);
  sphere(m, 8, 8, 5, 5, 1);
  sphere(m, 8, 8, 11, 5, 4); // bulging acid sac
  sphere(m, 15, 8, 5, 2.5, 3);
  for (const x of [5, 8, 11]) {
    box(m, x, 1, 0, 1, 3, 3, 2);
    box(m, x, 12, 0, 1, 3, 3, 2);
  }
  box(m, 17, 7, 6, 4, 2, 2, 2); // spout
  box(m, 17, 7, 7, 1, 2, 1, 5);
  return { hull: m };
}

/**
 * The Glare Skimmer (SKM-4): an organic hull floating about 0.3 tiles (5 half-voxels) above the ground, so it casts a
 * detached shadow (VOX-8), with a glowing underside and a long lance along its back.
 */
function skimmer(): UnitModel {
  const m = unit(24, 14, 16, [HIVE, HIVE_D, HIVE_L, SAC, TEAM, BONE]);
  sphere(m, 11, 7, 9, 4.4, 1); // hull
  sphere(m, 6, 7, 9, 3.4, 1);
  sphere(m, 16, 7, 9, 3.1, 3); // head lobe
  box(m, 5, 4, 5, 12, 6, 1, 4); // glowing underside
  box(m, 6, 2, 10, 10, 1, 2, 5); // team flanks
  box(m, 6, 11, 10, 10, 1, 2, 5);
  box(m, 5, 6, 13, 16, 2, 2, 6); // lance along the back
  box(m, 21, 6, 13, 2, 2, 2, 4); // lance tip
  return { hull: m };
}

/** A line of voxels from one point to another, `t` thick (a leg or a strut). */
function line(m: VoxelModel, a: readonly [number, number, number], b: readonly [number, number, number], mat: number, t = 1): void {
  const n = Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1]), Math.abs(b[2] - a[2]))) * 2 + 1;
  for (let i = 0; i <= n; i++) {
    const k = i / n;
    box(m, Math.round(a[0] + (b[0] - a[0]) * k), Math.round(a[1] + (b[1] - a[1]) * k), Math.round(a[2] + (b[2] - a[2]) * k), t, t, t, mat);
  }
}

/** The rail coils' blue-white glow (WLK-8). */
const RAIL = mat(0xa8ecff, { glow: true });

/**
 * The Sentinel (WLK-8) in the classic view: two reverse-jointed legs under a hip block, and, as a turret that turns to
 * aim, a boxy torso with a sensor head, a team chest plate and a long rail cannon with glowing coils on its right side.
 */
function sentinel(): UnitModel {
  const h = unit(14, 12, 10, [STEEL, STEEL_D, GUN, TEAM]);
  for (const y of [1, 8]) {
    box(h, 3, y, 0, 7, 3, 1, 3); // foot
    line(h, [7, y, 1], [4, y, 5], 1, 2); // shin, forward and down from the knee
    line(h, [4, y, 5], [6, y, 8], 4, 2); // team thigh, back and down from the hip
  }
  box(h, 4, 3, 7, 5, 6, 3, 2); // hip block
  const t = unit(16, 12, 9, [STEEL, STEEL_D, GUN, TEAM, GLASS, RAIL]);
  box(t, 2, 3, 0, 8, 7, 6, 1); // torso
  box(t, 10, 4, 1, 1, 5, 4, 4); // team chest plate
  box(t, 3, 3, 6, 5, 2, 1, 4); // team shoulders
  box(t, 4, 5, 6, 4, 4, 2, 2); // sensor head
  box(t, 8, 6, 7, 1, 2, 1, 5); // visor
  box(t, 0, 4, 1, 2, 5, 4, 2); // power pack
  box(t, 4, 0, 3, 11, 2, 2, 3); // rail cannon on the right
  for (const x of [7, 9, 11, 13]) box(t, x, 0, 2, 1, 3, 4, 6); // coils
  box(t, 15, 0, 3, 1, 2, 2, 6); // muzzle
  return { hull: h, turret: { model: t, pivot: { x: 0, y: 0, z: 10 } } };
}

/**
 * The Thresher (WLK-9) in the classic view: a tall, upright tripod. An egg-shaped carapace with team plates and tall
 * glowing vents rides high on three long legs a third of a circle apart, each out to a modest knee and down, near
 * upright, to a foot close under the body; the rail spine hangs low beneath it, ringed with glowing coils.
 */
function thresher(): UnitModel {
  const m = unit(22, 22, 26, [HIVE, HIVE_D, HIVE_L, TEAM, BONE, SAC]);
  const c = 11;
  for (const a of [Math.PI / 3, -Math.PI / 3, Math.PI]) {
    const at = (r: number, z: number): [number, number, number] => [Math.round(c + Math.cos(a) * r), Math.round(c - Math.sin(a) * r), z];
    line(m, at(3, 16), at(8, 13), 2); // thigh out to the knee
    line(m, at(8, 13), at(9, 1), 2); // shin down, near upright, to the foot
    box(m, ...at(9, 0), 1, 1, 1, 5); // bone foot spike
  }
  sphere(m, c, c, 18, 4.8, 1); // carapace, an upright egg
  sphere(m, c, c, 21, 4.2, 1);
  sphere(m, c, c, 15, 3.6, 2); // belly
  box(m, c - 3, c - 1, 24, 6, 3, 1, 4); // team plates
  box(m, c - 2, c - 2, 23, 4, 5, 1, 4);
  for (const y of [c - 5, c + 4]) for (const x of [c - 2, c + 1]) box(m, x, y, 17, 1, 1, 4, 6); // tall glowing vents
  sphere(m, c + 5, c, 17, 2, 3); // head
  box(m, c, c, 11, 1, 1, 3, 2); // the stalk the spine hangs from
  box(m, c - 3, c, 10, 11, 1, 2, 5); // the rail spine, low beneath
  for (const x of [c, c + 2, c + 4, c + 6]) box(m, x, c - 1, 9, 1, 3, 4, 6); // its glowing coils
  box(m, c + 8, c, 10, 1, 1, 2, 6); // the glowing tip
  return { hull: m };
}

/** The Dreadstrider (HERO-2): a carapace raised high on six long, splayed legs, with bone plates and an acid sac. */
function strider(): UnitModel {
  const m = unit(26, 22, 24, [HIVE, HIVE_D, HIVE_L, TEAM, BONE, SAC]);
  for (const x of [5, 13, 21]) {
    for (const y of [1, 20]) box(m, x, y, 0, 1, 1, 12, 2); // legs to the ground
    box(m, x, 2, 11, 1, 5, 1, 2); // upper legs out to the knees
    box(m, x, 15, 11, 1, 5, 1, 2);
  }
  sphere(m, 13, 11, 15, 7, 1); // carapace
  sphere(m, 13, 11, 13, 6, 2); // belly
  sphere(m, 22, 11, 13, 3, 3); // head
  box(m, 24, 9, 12, 1, 1, 1, 6); // eyes
  box(m, 24, 12, 12, 1, 1, 1, 6);
  for (const x of [8, 12, 16]) box(m, x, 10, 20, 2, 3, 2, 5); // bone plates
  box(m, 10, 6, 17, 6, 1, 1, 4); // team blazes
  box(m, 10, 15, 17, 6, 1, 1, 4);
  sphere(m, 4, 11, 13, 2.5, 6); // acid sac
  box(m, 19, 10, 8, 5, 2, 2, 3); // acid cannon
  return { hull: m };
}

export const UNIT_MODELS: Readonly<Record<string, () => UnitModel>> = {
  hum_rifleman: () => rifleman(false),
  hum_rocketeer: () => rifleman(true),
  hum_bastion: bastion,
  hum_buggy: buggy,
  hum_tank: tank,
  hum_artillery: artillery,
  hum_hauler: hauler,
  hum_paladin: paladin,
  hum_sentinel: sentinel,
  hum_hornet: hornet,
  ali_gorger: gorger,
  ali_skitter: skitter,
  ali_spitter: spitter,
  ali_carapace: carapace,
  ali_stalker: stalker,
  ali_brute: brute,
  ali_lobber: lobber,
  ali_skimmer: skimmer,
  ali_thresher: thresher,
  ali_strider: strider,
  ...CRYSTAL_UNIT_MODELS,
};
