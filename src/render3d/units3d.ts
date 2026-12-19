import { Shape, type V3 } from './kit';
import type { RigDef, RigNode } from './rig';
import { SHB_UNIT_RIGS } from './shardbornUnits';

/**
 * Procedural unit models (R3D-3) with their moving parts (R3D-10) and muzzle points (R3D-9). Original designs:
 * the Aegis Union fields painted steel war machines with team-coloured armour panels; the Vrax Hive grows chitin
 * creatures with team-coloured carapace and glowing bioluminescence.
 */

// Aegis Union palette.
const STEEL = 0x8b938d;
const STEEL2 = 0x646c68;
const GUN = 0x3b4248;
const DARK = 0x202428;
const TREAD = 0x2b2b2d;
const RUBBER = 0x1a1a1c;
const OLIVE = 0x5c6a4e;
/** Rocketeers' heavier gunmetal fatigues. */
const HEAVY_CLOTH = 0x4a4f58;
const HAZARD = 0xe0aa2c;
const SKIN = 0xb98a6a;
/** Vehicle colour schemes (R3D-23): the tank clean green, the buggy sand with a bold dark stripe, the artillery pale; solid panels, no camouflage. */
const TANK_GREEN = 0x5d7a4a;
const TANK_GREEN2 = 0x4a6339;
const TANK_DARK = 0x33432b;
const BUGGY_SAND = 0xcdb47c;
const BUGGY_SAND2 = 0xa88e58;
const BUGGY_STRIPE = 0x262b33;
const BUGGY_WHITE = 0xece6d4;
const ARTY_SLATE = 0x4b525c;
const ARTY_PALE = 0xb4bcc2;
const ARTY_PALE2 = 0x9ba6af;
const ARTY_LIGHT = 0xcfd5d9;
const CYAN = 0x6fe2ff;
const AMBER = 0xffb347;
const RED = 0xff4a3a;
// Vrax Hive palette.
const CHITIN = 0x4b2b45;
const CHITIN2 = 0x6e4062;
const BELLY = 0x2c1a28;
const BONE = 0xd9ccb2;
const FLESH = 0x8c4460;
const SAC = 0x7fb23a;
const GREEN = 0x9dff3c;
const ACID = 0xc8ff4a;

const shape = (): Shape => new Shape();

// ---------------------------------------------------------------- Aegis infantry

/**
 * A rifleman or rocketeer figure: helmet, armoured vest, pack and arms; legs are separate gait nodes. The two read apart
 * at a glance: riflemen are light olive troopers with a cyan visor and a rifle; rocketeers are heavier, in gunmetal grey
 * with broad team-coloured pauldrons, a red visor, a rocket rack on the back and a fat launcher on the shoulder.
 */
function soldier(s: Shape, rocket: boolean): Shape {
  const cloth = rocket ? HEAVY_CLOTH : OLIVE;
  s.box(0.07, 0.045, 0.095, cloth, { at: [0, 0.01, 0] }); // hips
  s.box(rocket ? 0.09 : 0.08, rocket ? 0.11 : 0.1, rocket ? 0.12 : 0.105, rocket ? STEEL2 : STEEL, { at: [0, 0.075, 0], bevel: 0.3 }); // vest
  s.box(0.06, 0.03, rocket ? 0.125 : 0.11, 'team', { at: [0.01, 0.06, 0], bevel: 0.3 }); // chest band
  const pad = rocket ? 0.04 : 0.03;
  s.ball(pad, 'team', { at: [0, 0.118, rocket ? 0.068 : 0.058], scale: [1, 0.8, 1], seg: 8 }); // pauldrons
  s.ball(pad, 'team', { at: [0, 0.118, rocket ? -0.068 : -0.058], scale: [1, 0.8, 1], seg: 8 });
  s.ball(0.03, SKIN, { at: [0.005, 0.15, 0], seg: 8 }); // head
  if (rocket) {
    // A closed heavy helmet with a red T-visor.
    s.ball(0.044, STEEL2, { at: [0, 0.156, 0], cut: 0.62, seg: 10 });
    s.box(0.012, 0.016, 0.05, RED, { at: [0.036, 0.152, 0], glow: true, bevel: 0 });
    s.box(0.012, 0.03, 0.012, RED, { at: [0.036, 0.142, 0], glow: true, bevel: 0 });
    // A rack of three rockets on the back, warheads up.
    s.box(0.04, 0.1, 0.09, GUN, { at: [-0.065, 0.09, 0], bevel: 0.2 });
    for (const z of [-0.028, 0, 0.028]) {
      s.tube(0.011, 0.07, STEEL, { at: [-0.07, 0.15, z], rot: [0, 0, Math.PI / 2], seg: 6 });
      s.cone(0.012, 0.03, RED, { at: [-0.07, 0.2, z], seg: 6, glow: true });
    }
    s.box(0.08, 0.03, 0.03, cloth, { at: [0.035, 0.085, 0.07], rot: [0, 0.25, -0.35] }); // arms
    s.box(0.08, 0.03, 0.03, cloth, { at: [0.035, 0.085, -0.06], rot: [0, -0.35, -0.35] });
    // A fat launcher on the right shoulder: team band, hazard stripe and a wide muzzle.
    s.tube(0.03, 0.26, GUN, { at: [0.02, 0.14, 0.07], seg: 10 });
    s.tube(0.033, 0.035, 'team', { at: [-0.05, 0.14, 0.07], seg: 10 });
    s.tube(0.032, 0.02, HAZARD, { at: [0.09, 0.14, 0.07], seg: 10 });
    s.tube(0.036, 0.02, DARK, { at: [0.155, 0.14, 0.07], seg: 10 });
    s.box(0.04, 0.03, 0.02, GUN, { at: [0.04, 0.1, 0.07] }); // grip
    s.box(0.03, 0.025, 0.02, STEEL, { at: [0.04, 0.17, 0.095] }); // sight
  } else {
    s.box(0.05, 0.085, 0.08, STEEL2, { at: [-0.06, 0.08, 0] }); // pack
    s.box(0.02, 0.03, 0.03, AMBER, { at: [-0.087, 0.1, 0.02], glow: true, bevel: 0 }); // pack lamp
    s.ball(0.04, STEEL2, { at: [0, 0.158, 0], cut: 0.55, seg: 10 }); // helmet
    s.box(0.014, 0.014, 0.05, CYAN, { at: [0.032, 0.15, 0], glow: true, bevel: 0 }); // visor
    // Arms forward, holding the rifle.
    s.box(0.08, 0.026, 0.026, cloth, { at: [0.035, 0.085, 0.058], rot: [0, 0.25, -0.35] });
    s.box(0.08, 0.026, 0.026, cloth, { at: [0.035, 0.085, -0.058], rot: [0, -0.35, -0.35] });
    s.box(0.13, 0.026, 0.02, GUN, { at: [0.09, 0.075, 0.025], bevel: 0.2 }); // rifle body
    s.tube(0.006, 0.07, DARK, { at: [0.19, 0.08, 0.025] });
    s.box(0.02, 0.04, 0.014, GUN, { at: [0.08, 0.05, 0.025], rot: [0, 0, 0.2] }); // magazine
    s.box(0.03, 0.01, 0.012, CYAN, { at: [0.08, 0.093, 0.025], glow: true, bevel: 0 }); // sight
  }
  return s;
}

function soldierLeg(rocket: boolean): Shape {
  const s = shape();
  const cloth = rocket ? HEAVY_CLOTH : OLIVE;
  s.box(rocket ? 0.048 : 0.042, 0.095, rocket ? 0.05 : 0.046, cloth, { at: [0, -0.045, 0], bevel: 0.3 }); // thigh, from the hip down
  s.box(0.04, 0.08, 0.042, cloth, { at: [0.006, -0.125, 0], bevel: 0.3 }); // shin
  s.box(rocket ? 0.05 : 0.045, rocket ? 0.04 : 0.03, rocket ? 0.05 : 0.044, rocket ? 'team' : STEEL2, { at: [0.012, -0.11, 0] }); // knee pad
  s.box(rocket ? 0.07 : 0.065, 0.028, rocket ? 0.05 : 0.046, DARK, { at: [0.016, -0.168, 0] }); // boot
  return s;
}

function infantry(rocket: boolean): RigDef {
  return {
    shapes: { body: () => soldier(shape(), rocket), leg: () => soldierLeg(rocket) },
    move: 'walker',
    scale: rocket ? 1.45 : 1.35,
    // Long, easy strides: the legs swing gently rather than scurry.
    stride: 0.46,
    turn: 9,
    radius: 0.5,
    height: 0.36,
    weapon: rocket ? 'rocket' : 'rifle',
    root: {
      kids: [
        // Firing crouch: the hips sink and the legs brace, one forward and one back, feet on the ground.
        { geo: 'leg', at: [0, 0.182, 0.026], anim: { k: 'gait', axis: 'z', amp: 0.3, phase: 0, kneel: 0.85, drop: 0.07, carry: true } },
        { geo: 'leg', at: [0, 0.182, -0.026], anim: { k: 'gait', axis: 'z', amp: 0.3, phase: Math.PI, kneel: -0.85, drop: 0.07, carry: true } },
        { geo: 'body', at: [0, 0.18, 0], anim: { k: 'body', drop: 0.07 }, kids: [{ muzzle: true, at: rocket ? [0.17, 0.14, 0.07] : [0.23, 0.08, 0.025] }] },
      ],
    },
  };
}

/**
 * The Bastion's armour (owner, round 8): polished chrome, bright and dark, over a gunmetal frame, so the pair reads apart
 * from olive riflemen at a glance; and the red of its scanning eye.
 */
export const CHROME = 0xd5dbe0;
export const CHROME2 = 0xa2abb2;
const CHROME_DARK = 0x4f575d;
export const BASTION_EYE = 0xff2a1a;
/**
 * Where the Bastion's arm blasters fire from, model units from its hips: the tip of each forearm, right and left (`z` is
 * ±). Forearm and blaster together reach a little over twice the upper arm's length (owner, round 9: the arms were too
 * long at 0.26).
 */
export const BASTION_ARM: V3 = [0.175, 0.075, 0.105];
/** The visor slot the Bastion's eye sweeps along: its centre's height over the hips, and how far either way the eye swings, radians. */
export const BASTION_EYE_AT: V3 = [0, 0.228, 0];
export const BASTION_EYE_SWEEP = 0.6;

/**
 * Bastion (HVY-1, HVY-5): Aegis heavy infantry, a chrome battle robot about a third bigger than a Rifleman (owner, round
 * 8). A tall rounded chrome helmet with a fin along its crown and a dark visor slot curving round its front, in which a
 * red eye sweeps from side to side (its own node, `eye`); a broad chrome chest with a team plate over a ribbed waist;
 * round chrome shoulders capped in team colour; arms bent forward, a blaster built into each forearm, ending in a red
 * emitter. Chrome legs with dark joints, team knee guards and heavy feet. A squad of two.
 */
function bastionBody(): Shape {
  const s = shape();
  // Hips and a ribbed waist: chrome hoops round a dark core.
  s.box(0.085, 0.045, 0.11, CHROME2, { at: [0, 0.01, 0], bevel: 0.3 });
  s.box(0.06, 0.07, 0.095, DARK, { at: [0, 0.05, 0] });
  for (const y of [0.05, 0.068]) s.box(0.072, 0.012, 0.104, CHROME2, { at: [0, y, 0], bevel: 0.4, shadow: false });
  // A broad chrome chest with a team plate, a dark rim under it, and a slim pack on the back.
  s.box(0.11, 0.085, 0.16, CHROME, { at: [0, 0.125, 0], bevel: 0.3 });
  s.box(0.112, 0.012, 0.162, CHROME_DARK, { at: [0, 0.086, 0], bevel: 0, shadow: false });
  s.box(0.02, 0.055, 0.085, 'team', { at: [0.054, 0.127, 0], bevel: 0.3, shadow: false });
  s.box(0.04, 0.08, 0.1, CHROME2, { at: [-0.07, 0.12, 0], bevel: 0.3 });
  // Neck and helmet: a tall rounded dome, a fin along its crown, and the visor slot round its front.
  s.box(0.045, 0.03, 0.055, CHROME_DARK, { at: [0.004, 0.178, 0] });
  s.ball(0.058, CHROME, { at: [0, BASTION_EYE_AT[1], 0], scale: [1, 1.15, 0.9], seg: 12 });
  s.ball(0.048, CHROME2, { at: [-0.006, 0.268, 0], scale: [1, 1, 0.16], seg: 12, shadow: false }); // the crest, its lower half inside the dome
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.25;
    s.box(0.014, 0.024, 0.026, DARK, { at: [0.056 * Math.cos(a), BASTION_EYE_AT[1], 0.05 * Math.sin(a)], rot: [0, -a, 0], bevel: 0, shadow: false });
  }
  for (const z of [1, -1]) {
    // Round chrome shoulders capped in team colour.
    s.ball(0.048, CHROME, { at: [0, 0.155, z * 0.1], scale: [1.1, 0.85, 1], seg: 10 });
    s.ball(0.04, 'team', { at: [0, 0.17, z * 0.108], scale: [1.15, 0.7, 1], seg: 8, cut: 0.5, shadow: false });
    // The upper arm down to a dark elbow, and the forearm held forward with its blaster.
    s.box(0.038, 0.075, 0.04, CHROME2, { at: [0, 0.11, z * 0.105], bevel: 0.3 });
    s.box(0.042, 0.03, 0.044, DARK, { at: [0.004, 0.072, z * 0.105] });
    s.box(0.085, 0.044, 0.048, CHROME, { at: [0.047, 0.075, z * 0.105], bevel: 0.3 });
    s.box(0.05, 0.018, 0.05, CHROME_DARK, { at: [0.055, 0.1, z * 0.105], bevel: 0.2, shadow: false });
    s.box(0.045, 0.036, 0.04, CHROME_DARK, { at: [0.11, BASTION_ARM[1], z * BASTION_ARM[2]], bevel: 0.3 }); // blaster housing
    s.tube(0.015, 0.035, GUN, { at: [0.1475, BASTION_ARM[1], z * BASTION_ARM[2]], seg: 8 });
    s.tube(0.018, 0.014, BASTION_EYE, { at: [BASTION_ARM[0] - 0.012, BASTION_ARM[1], z * BASTION_ARM[2]], seg: 8, glow: true });
  }
  return s;
}

/** The Bastion's eye: a red light on the visor slot, its node turning about Y so it sweeps along it. */
function bastionEye(): Shape {
  const s = shape();
  s.box(0.01, 0.016, 0.03, BASTION_EYE, { at: [0.063, 0, 0], glow: true, bevel: 0 });
  return s;
}

function bastionLeg(): Shape {
  const s = shape();
  s.box(0.058, 0.1, 0.06, CHROME, { at: [0, -0.05, 0], bevel: 0.35 }); // thigh
  s.box(0.05, 0.03, 0.054, DARK, { at: [0.004, -0.105, 0] }); // knee joint
  s.box(0.054, 0.09, 0.056, CHROME, { at: [0.008, -0.152, 0], bevel: 0.35 }); // shin
  s.box(0.058, 0.012, 0.06, CHROME_DARK, { at: [0.008, -0.16, 0], bevel: 0, shadow: false }); // shin band
  s.box(0.06, 0.042, 0.064, 'team', { at: [0.022, -0.11, 0], bevel: 0.3 }); // knee guard
  s.box(0.09, 0.034, 0.066, CHROME_DARK, { at: [0.02, -0.205, 0], bevel: 0.25 }); // heavy foot
  return s;
}

function bastion(): RigDef {
  return {
    shapes: { body: bastionBody, leg: bastionLeg, eye: bastionEye },
    move: 'walker',
    scale: 1.55,
    // Heavier, longer strides than a rifleman's.
    stride: 0.5,
    turn: 8,
    radius: 0.55,
    height: 0.54,
    weapon: 'armLaser',
    root: {
      kids: [
        { geo: 'leg', at: [0, 0.222, 0.036], anim: { k: 'gait', axis: 'z', amp: 0.28, phase: 0, kneel: 0.8, drop: 0.08, carry: true } },
        { geo: 'leg', at: [0, 0.222, -0.036], anim: { k: 'gait', axis: 'z', amp: 0.28, phase: Math.PI, kneel: -0.8, drop: 0.08, carry: true } },
        {
          geo: 'body',
          at: [0, 0.22, 0],
          anim: { k: 'body', drop: 0.08 },
          kids: [
            { geo: 'eye', at: BASTION_EYE_AT, anim: { k: 'flap', axis: 'y', amp: BASTION_EYE_SWEEP, rate: 3.2 } },
            // The blasters fire in turn, right arm then left.
            { muzzle: true, at: BASTION_ARM },
            { muzzle: true, at: [BASTION_ARM[0], BASTION_ARM[1], -BASTION_ARM[2]] },
          ],
        },
      ],
    },
  };
}

// ---------------------------------------------------------------- Aegis vehicles

/** Tracks with grousers; road wheels are separate spinning nodes. */
function trackShape(len: number, h: number, w: number): Shape {
  const s = shape();
  s.box(len, h, w, TREAD, { bevel: 0.45 });
  const n = Math.round(len / 0.06);
  for (let i = 0; i < n; i++) s.box(0.022, 0.012, w + 0.004, RUBBER, { at: [-len / 2 + (i + 0.5) * (len / n), h / 2, 0], bevel: 0 });
  return s;
}

function roadWheel(r: number, w: number): Shape {
  const s = shape();
  // Seen only below the skirts, in the hull's shadow: casts none of its own (PERF-4).
  s.cyl(r, w, GUN, { rot: [Math.PI / 2, 0, 0], seg: 12, shadow: false });
  s.cyl(r * 0.45, w + 0.01, STEEL2, { rot: [Math.PI / 2, 0, 0], seg: 6, shadow: false });
  return s;
}

function tire(r: number, w: number, rim: number): Shape {
  const s = shape();
  s.cyl(r, w, RUBBER, { rot: [Math.PI / 2, 0, 0], seg: 14 });
  s.cyl(r * 0.62, w + 0.012, rim, { rot: [Math.PI / 2, 0, 0], seg: 8 });
  s.cyl(r * 0.2, w + 0.02, DARK, { rot: [Math.PI / 2, 0, 0], seg: 6 });
  // Tread blocks so the spin reads.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    s.box(0.03, 0.022, w + 0.006, RUBBER, { at: [Math.cos(a) * r, Math.sin(a) * r, 0], rot: [0, 0, a], bevel: 0 });
  }
  return s;
}

/** Running gear on both sides: tracks plus road wheels (spinning). */
function runningGear(len: number, z: number, wheelR: number, count: number, y: number): RigNode[] {
  const nodes: RigNode[] = [
    { geo: 'track', at: [0, y, z] },
    { geo: 'track', at: [0, y, -z] },
  ];
  for (let i = 0; i < count; i++) {
    const x = -len / 2 + wheelR + 0.02 + (i * (len - wheelR * 2 - 0.04)) / (count - 1);
    for (const side of [1, -1]) nodes.push({ geo: 'roadwheel', at: [x, y - 0.01, side * (z + 0.07)], anim: { k: 'wheel', r: wheelR } });
  }
  return nodes;
}

/**
 * Bulwark Tank (R3D-36): a low, wide battle tank, an original design. Full-length armoured skirts hide the tracks but
 * for their lower run; a flat wedge-shaped turret with no hatches sits mid-hull under one heavy cannon in a ribbed
 * accelerator sleeve with a cyan-lit breech; a sensor blister and a blade antenna stand where a cupola would, and a lit
 * power vent sits at the rear. Green panels, team colour on the skirts and the turret plate.
 */
function tank(): RigDef {
  return {
    move: 'tracked',
    turn: 6,
    radius: 0.72,
    height: 0.52,
    weapon: 'cannon',
    shapes: {
      // Only the lower run of the track shows under the skirt: a plain dark bed.
      track: () => {
        const s = shape();
        s.box(1.16, 0.15, 0.17, TREAD, { bevel: 0.45 });
        return s;
      },
      roadwheel: () => {
        const s = shape();
        // Seen only below the skirt, in the shadow of the hull: it casts none of its own (PERF-4).
        s.cyl(0.07, 0.04, GUN, { rot: [Math.PI / 2, 0, 0], seg: 8, shadow: false });
        s.cyl(0.032, 0.05, STEEL2, { rot: [Math.PI / 2, 0, 0], seg: 5, shadow: false });
        return s;
      },
      hull: () => {
        const s = shape();
        // A low faceted wedge: sloped glacis, flat deck, angled tail.
        s.slab([[-0.56, 0.1], [0.5, 0.1], [0.64, 0.17], [0.46, 0.27], [-0.5, 0.29], [-0.6, 0.2]], 0.6, TANK_GREEN, { bevel: 0.025 });
        // A lighter deck plate over the middle and a dark lower glacis.
        s.hull([[-0.4, -0.25], [0.36, -0.25], [0.44, -0.12], [0.44, 0.12], [0.36, 0.25], [-0.4, 0.25], [-0.46, 0.14], [-0.46, -0.14]], 0.02, TANK_GREEN2, { at: [0, 0.28, 0], bevel: 0.006 });
        s.slab([[0.5, 0.1], [0.64, 0.17], [0.58, 0.2], [0.5, 0.2]], 0.56, TANK_DARK, { bevel: 0 });
        // Full-length armoured skirts over the tracks, in team colour, with a faceted nose and tail and a dark lower edge.
        for (const z of [0.375, -0.375]) {
          s.slab([[-0.58, 0.1], [0.5, 0.1], [0.6, 0.17], [0.52, 0.27], [-0.5, 0.27], [-0.6, 0.2]], 0.04, 'team', { at: [0, 0, z], bevel: 0.008 });
          s.box(1.0, 0.014, 0.046, TANK_DARK, { at: [-0.02, 0.108, z], bevel: 0 });
          s.box(0.014, 0.05, 0.048, CYAN, { at: [0.58, 0.19, z], glow: true, bevel: 0 }); // running lights
        }
        // The rear power vent: a dark louvred housing with a lit core.
        s.box(0.14, 0.04, 0.3, DARK, { at: [-0.4, 0.3, 0], bevel: 0.2 });
        s.box(0.012, 0.022, 0.24, CYAN, { at: [-0.472, 0.3, 0], glow: true, bevel: 0 });
        for (let i = 0; i < 3; i++) s.box(0.012, 0.012, 0.28, GUN, { at: [-0.445 + i * 0.045, 0.325, 0], bevel: 0 });
        s.box(0.12, 0.004, 0.25, CYAN, { at: [-0.4, 0.3215, 0], glow: true, bevel: 0 }); // the lit core, seen between the louvres from above
        // Panel seams on the deck: across it ahead of the turret, and along it either side of the vent.
        s.box(0.01, 0.004, 0.44, TANK_DARK, { at: [0.38, 0.301, 0], bevel: 0 });
        for (const z of [0.17, -0.17]) s.box(0.3, 0.004, 0.01, TANK_DARK, { at: [-0.3, 0.301, z], bevel: 0 });
        return s;
      },
      turret: () => {
        const s = shape();
        // A flat wedge: a broad low base, then a roof that rises from the gun to the tail. No hatches.
        s.hull([[0.3, -0.13], [0.3, 0.13], [0.18, 0.23], [-0.22, 0.23], [-0.32, 0.15], [-0.32, -0.15], [-0.22, -0.23], [0.18, -0.23]], 0.09, TANK_GREEN, { bevel: 0.02 });
        s.hull([[0.27, -0.1], [0.27, 0.1], [0.16, 0.2], [-0.2, 0.2], [-0.29, 0.13], [-0.29, -0.13], [-0.2, -0.2], [0.16, -0.2]], 0.014, 'team', { at: [0, 0.09, 0], bevel: 0 });
        s.slab([[-0.28, 0], [0.26, 0], [0.12, 0.06], [-0.22, 0.1]], 0.3, TANK_GREEN2, { at: [0, 0.104, 0], bevel: 0.015 });
        // A sensor blister on the roof, a short blade antenna, and a small lit vent at the tail.
        s.ball(0.045, CANOPY, { at: [0.02, 0.17, -0.1], scale: [1.3, 0.8, 1], cut: 0.55, seg: 8 });
        s.box(0.012, 0.014, 0.05, CYAN, { at: [0.068, 0.178, -0.1], glow: true, bevel: 0 });
        s.box(0.02, 0.16, 0.012, DARK, { at: [-0.2, 0.26, 0.1], rot: [0, 0, 0.12], bevel: 0 });
        s.box(0.012, 0.02, 0.14, CYAN, { at: [-0.322, 0.13, 0], glow: true, bevel: 0 });
        return s;
      },
      barrel: () => {
        const s = shape();
        s.box(0.1, 0.1, 0.16, TANK_DARK, { at: [0.02, 0, 0], bevel: 0.3 }); // mantlet
        s.box(0.05, 0.018, 0.1, CYAN, { at: [0.0, 0.058, 0], glow: true, bevel: 0 }); // lit breech
        s.tube(0.036, 0.52, GUN, { at: [0.31, 0, 0], r2: 0.04 });
        // The ribbed accelerator sleeve: collars along the thick barrel with thin lit gaps.
        for (let i = 0; i < 4; i++) s.tube(0.052, 0.03, STEEL2, { at: [0.18 + i * 0.1, 0, 0], seg: 8, shadow: false });
        for (const x of [0.23, 0.33, 0.43]) s.tube(0.043, 0.012, CYAN, { at: [x, 0, 0], seg: 8, glow: true });
        s.tube(0.048, 0.06, DARK, { at: [0.585, 0, 0], seg: 8, shadow: false }); // muzzle collar
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          kids: [
            ...runningGear(1.16, 0.29, 0.07, 5, 0.085),
            { geo: 'hull' },
            {
              anim: { k: 'turret' },
              at: [-0.04, 0.29, 0],
              geo: 'turret',
              kids: [{ geo: 'barrel', at: [0.28, 0.07, 0], anim: { k: 'barrel', recoil: 0.1 }, kids: [{ muzzle: true, at: [0.62, 0, 0] }] }],
            },
          ],
        },
      ],
    },
  };
}

/**
 * Hornet (HRN-3): a fast hit-and-run rocket tank, an original design in the sealed, faceted Aegis style of R3D-35. A very
 * low, flat, wedge-shaped hull of sharp flat facets on two narrow tracks: a long, steeply raked glacis to a sharp nose,
 * side facets that lean in above the tracks and are undercut below them, a flat deck with a lit power vent and a small
 * sensor dome but no turret. Two big box rocket pods, one on each shoulder, angled nose up, each on its own swivel
 * mount, so both turn toward the target; three tubes across each pod's face, its rockets leaving one tube at a time,
 * the pods taking turns. Slate facets, team-coloured panels on the side facets, the pods and the glacis, cyan-lit
 * details. About the Bulwark Tank's length or a little less, and far lower (owner, round 9: "hornet length shorter and
 * missile pods larger. hornet unit should look more similar to nod stealth tank").
 */
/** The Hornet's paint (HRN-3): a cool slate with a darker trim, and the dark of its pods. */
const HORNET_SLATE = 0x5d6a74;
const HORNET_SLATE2 = 0x4a555e;
const HORNET_TRIM = 0x323a41;
/** Where each pod's swivel mount sits on the hull's shoulders, body frame, `z` either side (HRN-3). */
export const HORNET_MOUNT: V3 = [-0.1, 0.19, 0.245];
/** Where a pod sits on its mount, and how far its nose is raised, radians (HRN-3). */
export const HORNET_POD: V3 = [0, 0.15, 0];
export const HORNET_POD_PITCH = 0.18;
/** A pod's size, tiles: length, height and width (HRN-3; owner, round 9: "missile pods larger"). */
export const HORNET_POD_SIZE: V3 = [0.44, 0.14, 0.17];
/** The pod tubes' mouths, in a pod's frame: three side by side across its face (HRN-3). */
export const HORNET_TUBES: readonly V3[] = [
  [0.232, 0, 0.053],
  [0.232, 0, 0],
  [0.232, 0, -0.053],
];
/** The tubes' bore radius, tiles. */
export const HORNET_TUBE_R = 0.025;
/** Muzzle `i` of a barrage (HRN-3): its pod's side (+1 left, +z) and its tube. The sides take turns, outer tube first. */
export const hornetMuzzle = (i: number): { side: 1 | -1; tube: number } => {
  const side = i % 2 === 0 ? 1 : -1;
  const k = Math.floor(i / 2);
  return { side, tube: side > 0 ? k : 2 - k };
};
/** The six muzzles in volley order (HRN-3), body frame with the pods facing ahead: left, right, left... */
export const HORNET_MUZZLES: readonly V3[] = [0, 1, 2, 3, 4, 5].map((i): V3 => {
  const { side, tube } = hornetMuzzle(i);
  const [tx, ty, tz] = HORNET_TUBES[tube]!;
  const c = Math.cos(HORNET_POD_PITCH);
  const s = Math.sin(HORNET_POD_PITCH);
  return [HORNET_MOUNT[0] + HORNET_POD[0] + tx * c - ty * s, HORNET_MOUNT[1] + HORNET_POD[1] + tx * s + ty * c, side * HORNET_MOUNT[2] + tz];
});

/** The hull's facets (HRN-3): corner points of one convex, sharp-edged solid. Deck at 0.225, shoulders at 0.17. */
const HORNET_HULL: readonly V3[] = [
  // The belly between the tracks.
  ...([-0.54, 0.46] as const).flatMap((x): V3[] => [[x, 0.09, 0.14], [x, 0.09, -0.14]]),
  // The sharp nose.
  [0.64, 0.12, 0.07],
  [0.64, 0.12, -0.07],
  [0.6, 0.095, 0.08],
  [0.6, 0.095, -0.08],
  // The shoulders over the tracks, where the side facets meet.
  ...([-0.56, 0.36] as const).flatMap((x): V3[] => [[x, 0.17, 0.3], [x, 0.17, -0.3]]),
  // The flat deck.
  ...([-0.46, 0.14] as const).flatMap((x): V3[] => [[x, 0.225, 0.16], [x, 0.225, -0.16]]),
];
/** The slope of the upper side facets (shoulder up to the deck's edge), radians. */
const HORNET_SIDE = Math.atan2(0.225 - 0.17, 0.3 - 0.16);
/** The slope of the glacis (deck front down to the nose), radians. */
const HORNET_GLACIS = Math.atan2(0.225 - 0.12, 0.64 - 0.14);

function hornet(): RigDef {
  const [pl, ph, pw] = HORNET_POD_SIZE;
  return {
    move: 'tracked',
    // Light and quick: it swings round faster than the Bulwark Tank.
    turn: 7.5,
    radius: 0.62,
    height: 0.36,
    weapon: 'barrage',
    shapes: {
      track: () => trackShape(1.02, 0.11, 0.11),
      roadwheel: () => roadWheel(0.045, 0.035),
      hull: () => {
        const s = shape();
        s.facets(HORNET_HULL, HORNET_SLATE);
        // A darker chin under the nose.
        s.facets([[0.6, 0.095, 0.08], [0.6, 0.095, -0.08], [0.645, 0.12, 0.072], [0.645, 0.12, -0.072], [0.5, 0.093, 0.12], [0.5, 0.093, -0.12], [0.52, 0.12, 0.13], [0.52, 0.12, -0.13]], HORNET_TRIM);
        for (const z of [1, -1]) {
          // A faceted armour skirt down each flank over the tracks, leaning in, its lower run of track left showing.
          s.facets(
            [
              [-0.56, 0.17, z * 0.3],
              [0.4, 0.17, z * 0.3],
              [-0.56, 0.17, z * 0.272],
              [0.4, 0.17, z * 0.272],
              [-0.5, 0.075, z * 0.335],
              [0.46, 0.075, z * 0.335],
              [-0.5, 0.075, z * 0.31],
              [0.46, 0.075, z * 0.31],
            ],
            HORNET_SLATE2,
          );
          s.box(0.84, 0.01, 0.008, CYAN, { at: [-0.04, 0.1, z * 0.329], rot: [z * 0.35, 0, 0], glow: true, bevel: 0, shadow: false });
          // A team panel on each upper side facet, lying along its slope, and a dark seam along the shoulder.
          const mz = 0.235;
          const my = 0.225 - (mz - 0.16) * Math.tan(HORNET_SIDE);
          s.box(0.5, 0.006, 0.07, 'team', { at: [-0.15, my + 0.004 * Math.cos(HORNET_SIDE), z * (mz + 0.004 * Math.sin(HORNET_SIDE))], rot: [z * HORNET_SIDE, 0, 0], bevel: 0, shadow: false });
          s.box(0.9, 0.008, 0.012, HORNET_TRIM, { at: [-0.1, 0.171, z * 0.298], bevel: 0, shadow: false });
          // A team chevron on the glacis, lying along its slope.
          const cx = 0.36;
          s.box(0.18, 0.006, 0.04, 'team', { at: [cx, 0.225 - (cx - 0.14) * Math.tan(HORNET_GLACIS) + 0.004, z * 0.055], rot: [0, z * 0.45, -HORNET_GLACIS], bevel: 0, shadow: false });
          s.box(0.012, 0.014, 0.04, CYAN, { at: [0.62, 0.113, z * 0.05], glow: true, bevel: 0 }); // running lights in the nose
          s.box(0.012, 0.02, 0.05, RED, { at: [-0.555, 0.15, z * 0.2], glow: true, bevel: 0 }); // tail lights
        }
        // A driver's sensor slit across the glacis.
        s.box(0.05, 0.008, 0.14, CANOPY, { at: [0.2, 0.214, 0], rot: [0, 0, -HORNET_GLACIS], bevel: 0.2, shadow: false });
        s.box(0.01, 0.006, 0.1, CYAN, { at: [0.215, 0.215, 0], rot: [0, 0, -HORNET_GLACIS], glow: true, bevel: 0 });
        // A small sensor dome on the deck, where a turret would be: no turret.
        s.ball(0.04, CANOPY, { at: [0.06, 0.222, 0], scale: [1.4, 0.7, 1], cut: 0.5, seg: 8, shadow: false });
        s.box(0.012, 0.008, 0.03, CYAN, { at: [0.11, 0.236, 0], glow: true, bevel: 0 });
        // The rear power vent: a flush louvred plate with a lit core.
        s.box(0.14, 0.01, 0.2, HORNET_TRIM, { at: [-0.38, 0.229, 0], bevel: 0 });
        s.box(0.12, 0.003, 0.16, CYAN, { at: [-0.38, 0.2345, 0], glow: true, bevel: 0 });
        for (let i = 0; i < 3; i++) s.box(0.01, 0.006, 0.18, GUN, { at: [-0.43 + i * 0.05, 0.238, 0], bevel: 0 });
        return s;
      },
      mount: () => {
        const s = shape();
        // A swivel ring on the shoulder and a short faceted pylon up to the pod's belly, with a lit seam.
        s.cyl(0.07, 0.02, STEEL2, { at: [0, 0.01, 0], seg: 12 });
        s.facets([[-0.07, 0.02, 0.045], [-0.07, 0.02, -0.045], [0.07, 0.02, 0.045], [0.07, 0.02, -0.045], [-0.05, 0.1, 0.035], [-0.05, 0.1, -0.035], [0.05, 0.1, 0.035], [0.05, 0.1, -0.035]], HORNET_TRIM);
        s.box(0.09, 0.006, 0.006, CYAN, { at: [0, 0.06, 0.042], glow: true, bevel: 0 });
        s.box(0.09, 0.006, 0.006, CYAN, { at: [0, 0.06, -0.042], glow: true, bevel: 0 });
        return s;
      },
      pod: () => {
        const s = shape();
        const [h, w, x0, x1] = [ph / 2, pw / 2, -pl / 2, pl / 2];
        // A big faceted box pod: chamfered along its top edges, a little slimmer at the back.
        s.facets(
          [
            [x0, -h * 0.8, w * 0.85],
            [x0, -h * 0.8, -w * 0.85],
            [x0, h * 0.6, w * 0.6],
            [x0, h * 0.6, -w * 0.6],
            [x1, -h, w],
            [x1, -h, -w],
            [x1, h * 0.6, w],
            [x1, h * 0.6, -w],
            [x1, h, w * 0.65],
            [x1, h, -w * 0.65],
            [x0 + 0.02, h * 0.85, w * 0.5],
            [x0 + 0.02, h * 0.85, -w * 0.5],
          ],
          HORNET_SLATE2,
        );
        // Team panels on both sides and a team stripe along the top.
        for (const z of [1, -1]) s.box(pl * 0.7, ph * 0.45, 0.004, 'team', { at: [0.01, -0.01, z * (w + 0.002)], bevel: 0, shadow: false });
        s.box(pl * 0.65, 0.004, w * 0.5, 'team', { at: [0.02, h + 0.001, 0], bevel: 0, shadow: false });
        // The dark face plate and three big tubes across it, amber-rimmed.
        s.box(0.012, ph * 0.94, pw * 0.96, HORNET_TRIM, { at: [x1 + 0.004, 0, 0], bevel: 0 });
        for (const [x, y, z] of HORNET_TUBES) {
          s.tube(HORNET_TUBE_R, 0.03, GUN, { at: [x - 0.014, y, z], seg: 10 });
          s.tube(HORNET_TUBE_R * 0.7, 0.004, DARK, { at: [x + 0.001, y, z], seg: 8, shadow: false });
          s.ring(HORNET_TUBE_R + 0.001, 0.003, AMBER, { at: [x, y, z], rot: [0, 0, Math.PI / 2], seg: 10, glow: true });
        }
        s.box(0.04, 0.006, 0.03, CYAN, { at: [-0.13, h * 0.88, 0], glow: true, bevel: 0 });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          kids: [
            ...runningGear(1.02, 0.22, 0.045, 5, 0.06),
            { geo: 'hull' },
            // Each pod on its own swivel, both turning toward the target; the muzzles fire in volley order across both.
            ...([1, -1] as const).map(
              (side): RigNode => ({
                anim: { k: 'turret' },
                at: [HORNET_MOUNT[0], HORNET_MOUNT[1], side * HORNET_MOUNT[2]],
                geo: 'mount',
                kids: [
                  {
                    geo: 'pod',
                    at: HORNET_POD,
                    rot: [0, 0, HORNET_POD_PITCH],
                    kids: [0, 1, 2, 3, 4, 5].filter((i) => hornetMuzzle(i).side === side).map((i): RigNode => ({ muzzle: true, order: i, at: HORNET_TUBES[hornetMuzzle(i).tube]! })),
                  },
                ],
              }),
            ),
          ],
        },
      ],
    },
  };
}

/**
 * Hammer Artillery (R3D-32): a long-barrelled coil-gun artillery piece, an original design. A long, low tracked hull on
 * seven road wheels under armoured skirts carries a large, enclosed, faceted turret set toward the rear; the long, round
 * barrel, out of a rounded breech housing with a few cyan-lit coil rings along it, reaches out over the hull front and
 * rests in a travel lock on the glacis until the gun has a target. Sealed pale shells, no open deck, no outriggers, no crew. The barrel rides an
 * elevating cradle, so shots leave the muzzle at its current angle.
 */
/** Barrel elevation in the travel lock (nearly level) and fully raised, radians (R3D-32). */
export const HAMMER_LOCK = 0.035;
export const HAMMER_RAISED = 0.68;
/** Where the barrel hinges in the turret, and the muzzle's distance along the barrel from that hinge (R3D-32). */
export const HAMMER_TRUNNION: V3 = [0.44, 0.2, 0];
export const HAMMER_MUZZLE = 1.14;
/** Where along the barrel its lit coil rings stand: few and wide-spaced, unlike the tank's close-ribbed sleeve (R3D-32). */
const COILS = [0.54, 0.76, 0.98] as const;

function artillery(): RigDef {
  const LEN = 1.5;
  return {
    move: 'tracked',
    turn: 5,
    radius: 0.78,
    height: 0.7,
    weapon: 'howitzer',
    shapes: {
      track: () => trackShape(LEN, 0.14, 0.16),
      roadwheel: () => roadWheel(0.058, 0.04),
      hull: () => {
        const s = shape();
        s.box(1.42, 0.08, 0.42, GUN, { at: [0, 0.12, 0], bevel: 0.2 }); // belly between the tracks
        // The faceted hull: a low pale wedge with a shallow glacis, wide enough to roof the tracks.
        s.slab([[-0.74, 0.15], [0.7, 0.15], [0.8, 0.2], [0.46, 0.3], [-0.7, 0.3], [-0.76, 0.24]], 0.74, ARTY_PALE2, { bevel: 0.03 });
        // A lighter, chamfered deck plate, and the dark lower glacis.
        s.hull([[-0.68, -0.3], [0.4, -0.3], [0.48, -0.2], [0.48, 0.2], [0.4, 0.3], [-0.68, 0.3], [-0.73, 0.2], [-0.73, -0.2]], 0.02, ARTY_LIGHT, { at: [0, 0.3, 0], bevel: 0.005 });
        s.slab([[0.7, 0.15], [0.8, 0.2], [0.74, 0.23], [0.7, 0.23]], 0.7, ARTY_SLATE, { bevel: 0 });
        // Armoured skirts over the tracks with a team stripe; the road wheels show below them.
        for (const z of [0.385, -0.385]) {
          s.slab([[-0.74, 0.1], [0.72, 0.1], [0.78, 0.17], [0.7, 0.28], [-0.72, 0.28], [-0.78, 0.2]], 0.04, ARTY_PALE, { at: [0, 0, z], bevel: 0.008 });
          s.box(1.0, 0.03, 0.046, 'team', { at: [-0.04, 0.2, z], bevel: 0 });
          s.box(1.0, 0.012, 0.046, ARTY_SLATE, { at: [-0.04, 0.108, z], bevel: 0 });
          s.box(0.014, 0.04, 0.046, CYAN, { at: [0.775, 0.19, z], glow: true, bevel: 0 }); // running lights
        }
        // The travel lock on the glacis: two posts and a saddle the barrel rests on.
        for (const z of [0.07, -0.07]) s.box(0.07, 0.15, 0.035, GUN, { at: [0.52, 0.375, z], bevel: 0.2 });
        s.box(0.1, 0.025, 0.2, DARK, { at: [0.52, 0.4625, 0], bevel: 0.2 });
        // A driver's sensor blister on the glacis and a sealed, lit power vent at the stern.
        s.ball(0.05, CANOPY, { at: [0.36, 0.31, 0.2], scale: [1.4, 0.7, 1.2], cut: 0.55, seg: 8 });
        s.box(0.012, 0.016, 0.07, CYAN, { at: [0.41, 0.322, 0.2], glow: true, bevel: 0 });
        s.box(0.3, 0.025, 0.34, DARK, { at: [-0.5, 0.32, 0], bevel: 0.2 });
        s.box(0.012, 0.016, 0.28, CYAN, { at: [-0.652, 0.32, 0], glow: true, bevel: 0 });
        for (const x of [-0.6, -0.5, -0.4]) s.box(0.03, 0.006, 0.26, CYAN, { at: [x, 0.334, 0], glow: true, bevel: 0 }); // its lit slots, seen from above
        // Faceting: raised wedge plates on the glacis either side of the lock, and dark seams where deck and glacis meet
        // and along the deck.
        for (const z of [0.2, -0.2]) s.slab([[0.44, 0.3], [0.5, 0.3], [0.76, 0.212], [0.76, 0.228], [0.58, 0.322], [0.44, 0.322]], 0.16, ARTY_PALE, { at: [0, 0, z], bevel: 0.01 });
        s.box(0.012, 0.006, 0.6, ARTY_SLATE, { at: [0.48, 0.322, 0], bevel: 0 });
        for (const z of [0.12, -0.12]) s.box(0.5, 0.005, 0.01, ARTY_SLATE, { at: [0.1, 0.322, z], bevel: 0 });
        for (const z of [0.18, -0.18]) s.box(0.016, 0.02, 0.04, CYAN, { at: [0.8, 0.2, z], glow: true, bevel: 0 });
        s.box(0.012, 0.03, 0.1, RED, { at: [-0.762, 0.22, 0.14], glow: true, bevel: 0 });
        s.box(0.012, 0.03, 0.1, RED, { at: [-0.762, 0.22, -0.14], glow: true, bevel: 0 });
        return s;
      },
      turret: () => {
        // Large, enclosed and angular: a chamfered plan block with a sloped roof wedge, a sensor array and a capacitor housing.
        const s = shape();
        s.cyl(0.3, 0.04, STEEL2, { at: [0, 0.02, 0], seg: 16 });
        s.hull([[-0.38, -0.18], [-0.3, -0.26], [0.26, -0.26], [0.36, -0.14], [0.36, 0.14], [0.26, 0.26], [-0.3, 0.26], [-0.38, 0.18]], 0.26, ARTY_PALE, { at: [0, 0.04, 0], bevel: 0.02 });
        s.slab([[-0.32, 0], [0.3, 0], [0.12, 0.09], [-0.26, 0.09]], 0.36, ARTY_PALE2, { at: [0, 0.29, 0], bevel: 0.015 });
        s.box(0.4, 0.012, 0.08, 'team', { at: [-0.04, 0.385, 0], bevel: 0 });
        // The capacitor housing at the rear: a boxed bank of three cells with lit faces at the back and lit tops, seen from above.
        s.box(0.1, 0.26, 0.38, ARTY_SLATE, { at: [-0.42, 0.2, 0], bevel: 0.15 });
        for (const z of [-0.11, 0, 0.11]) {
          s.box(0.012, 0.13, 0.05, CYAN, { at: [-0.472, 0.18, z], glow: true, bevel: 0 });
          s.box(0.06, 0.006, 0.07, CYAN, { at: [-0.43, 0.333, z], glow: true, bevel: 0 });
        }
        s.box(0.012, 0.016, 0.32, CYAN, { at: [-0.472, 0.3, 0], glow: true, bevel: 0 });
        // A dark seam across the roof wedge where its sloped front meets the top.
        s.box(0.01, 0.006, 0.34, ARTY_SLATE, { at: [0.11, 0.384, 0], bevel: 0 });
        // The sensor array on the roof: a dark mount carrying a tilted panel with three lenses, and a small lit dome beside it.
        s.box(0.12, 0.03, 0.2, ARTY_SLATE, { at: [0.0, 0.395, 0.08], bevel: 0.2 });
        s.box(0.13, 0.018, 0.22, GUN, { at: [0.06, 0.42, 0.08], rot: [0, 0, -0.4], bevel: 0.3 });
        for (const z of [0.0, 0.08, 0.16]) s.box(0.014, 0.024, 0.05, CYAN, { at: [0.122, 0.425, z], rot: [0, 0, -0.4], glow: true, bevel: 0 });
        s.ball(0.04, CANOPY, { at: [-0.14, 0.39, -0.12], scale: [1.2, 0.8, 1.2], cut: 0.55, seg: 8 });
        s.box(0.01, 0.014, 0.05, CYAN, { at: [-0.1, 0.396, -0.12], glow: true, bevel: 0 });
        s.box(0.02, 0.16, 0.012, DARK, { at: [-0.3, 0.46, 0.2], rot: [0, 0, 0.1], bevel: 0 }); // short blade antenna
        // Faceted cheek plates on the flanks, each with a light strip.
        for (const z of [0.272, -0.272]) {
          s.slab([[-0.26, 0.07], [0.2, 0.07], [0.28, 0.15], [0.2, 0.26], [-0.26, 0.26]], 0.03, ARTY_PALE2, { at: [0, 0, z], bevel: 0.008 });
          s.box(0.3, 0.012, 0.006, CYAN, { at: [-0.04, 0.2, z + Math.sign(z) * 0.016], glow: true, bevel: 0 });
        }
        return s;
      },
      cradle: () => {
        const s = shape();
        s.box(0.22, 0.12, 0.14, STEEL2, { at: [0.01, 0, 0], bevel: 0.25 });
        for (const z of [0.07, -0.07]) s.box(0.1, 0.09, 0.015, GUN, { at: [0.01, 0, z] }); // trunnion cheeks
        return s;
      },
      barrel: () => {
        // The coil gun: a long, round barrel of moderate thickness, slimmer and longer than the tank's cannon, out of a rounded
        // breech housing; three wide-spaced collars carry its lit coil rings, and a plain collar defines the muzzle.
        const s = shape();
        s.tube(0.038, 0.88, GUN, { at: [0.71, 0, 0], r2: 0.033, seg: 12 });
        s.tube(0.068, 0.26, ARTY_SLATE, { at: [0.15, 0, 0], r2: 0.064, seg: 14 }); // the breech housing
        s.ball(0.064, ARTY_SLATE, { at: [0.28, 0, 0], scale: [0.7, 1, 1], seg: 12 }); // its rounded nose
        s.tube(0.07, 0.016, CYAN, { at: [0.1, 0, 0], seg: 14, glow: true }); // a lit band round it
        for (const x of COILS) {
          s.tube(0.054, 0.08, ARTY_SLATE, { at: [x, 0, 0], seg: 12 });
          s.tube(0.057, 0.024, CYAN, { at: [x, 0, 0], seg: 12, glow: true });
        }
        s.tube(0.042, 0.065, DARK, { at: [1.112, 0, 0], r2: 0.046, seg: 12 }); // the muzzle collar
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          kids: [
            ...runningGear(LEN, 0.29, 0.058, 7, 0.08),
            { geo: 'hull' },
            {
              anim: { k: 'turret' },
              at: [-0.34, 0.3, 0],
              geo: 'turret',
              // The cradle elevates the barrel from the travel lock; the barrel recoils along itself inside it.
              kids: [
                {
                  geo: 'cradle',
                  at: HAMMER_TRUNNION,
                  anim: { k: 'elev', lo: HAMMER_LOCK, hi: HAMMER_RAISED },
                  kids: [{ geo: 'barrel', anim: { k: 'barrel', recoil: 0.1 }, kids: [{ muzzle: true, at: [HAMMER_MUZZLE, 0, 0] }] }],
                },
              ],
            },
          ],
        },
      ],
    },
  };
}

/**
 * Armoured Buggy (R3D-33, BUG-2): a fast, high-tech car, an original design. A low wedge of armour on four long-travel
 * wheels with visible suspension arms, a closed cab under a tinted canopy, a sensor mast at the back and a small remote
 * weapon station with twin barrels. Since round 13 it is armoured up to soak up fire: bolted skirt plates along its
 * sides over the suspension, a steel ram plate across the nose, armour slats over the windscreen, a thick plate on the
 * roof and a broader gun shield. No driver or crew figure.
 */
const CANOPY = 0x2c3a48;
/** The buggy is drawn at about three quarters of the tank's footprint: it is the light scout. Wheels roll by the scaled radius. */
const BUGGY_SCALE = 0.78;

function buggy(): RigDef {
  const R = 0.125;
  const wheel = (x: number, z: number, front: boolean): RigNode =>
    front ? { anim: { k: 'steer' }, at: [x, R, z], kids: [{ geo: 'wheel', anim: { k: 'wheel', r: R * BUGGY_SCALE } }] } : { geo: 'wheel', at: [x, R, z], anim: { k: 'wheel', r: R * BUGGY_SCALE } };
  return {
    move: 'wheeled',
    turn: 7.5,
    scale: BUGGY_SCALE,
    radius: 0.47,
    height: 0.62,
    weapon: 'mg',
    ride: 0.05,
    shapes: {
      wheel: () => tire(R, 0.1, STEEL2),
      body: () => {
        const s = shape();
        s.slab([[-0.46, 0.16], [0.46, 0.16], [0.58, 0.22], [0.3, 0.31], [-0.32, 0.33], [-0.46, 0.27]], 0.34, BUGGY_SAND, { bevel: 0.02 });
        // A bold dark racing stripe down the hood and roof, sand-brown arch panels.
        s.box(0.62, 0.012, 0.09, BUGGY_STRIPE, { at: [0.2, 0.298, 0.0], bevel: 0 });
        s.box(0.4, 0.012, 0.09, BUGGY_STRIPE, { at: [-0.18, 0.338, 0.0], bevel: 0 });
        for (const z of [0.1, -0.1]) s.box(0.5, 0.01, 0.025, BUGGY_WHITE, { at: [0.2, 0.3, z * 1.1], bevel: 0 });
        for (const z of [0.172, -0.172]) s.slab([[-0.4, 0.19], [0.44, 0.19], [0.5, 0.22], [0.3, 0.27], [-0.4, 0.27]], 0.02, 'team', { at: [0, 0, z], bevel: 0.005 });
        s.box(0.9, 0.03, 0.3, DARK, { at: [0, 0.15, 0], bevel: 0.2 }); // skid plate
        s.box(0.1, 0.02, 0.4, GUN, { at: [0.6, 0.17, 0], bevel: 0.3 }); // splitter
        // Long-travel suspension: an upper and a lower arm and a sprung shock to each wheel hub.
        for (const x of [0.36, -0.36]) {
          for (const z of [1, -1]) {
            s.strut([x * 0.55, 0.27, z * 0.15], [x, 0.24, z * 0.25], 0.011, DARK);
            s.strut([x * 0.5, 0.17, z * 0.14], [x, 0.14, z * 0.25], 0.011, DARK);
            s.strut([x * 0.8, 0.31, z * 0.15], [x, 0.17, z * 0.25], 0.016, 'team');
            s.box(0.28, 0.02, 0.12, BUGGY_SAND2, { at: [x, 0.292, z * 0.3], bevel: 0.3 }); // fender flares
            s.box(0.05, 0.03, 0.1, STEEL2, { at: [x, 0.292, z * 0.22], bevel: 0.2 }); // and the stay that holds each to the body
          }
        }
        // Armour (BUG-2): bolted skirt plates along each side, between the wheel arches and over the suspension arms.
        for (const z of [1, -1]) {
          s.box(0.36, 0.12, 0.03, BUGGY_SAND2, { at: [0, 0.215, z * 0.235], bevel: 0.2 });
          s.box(0.36, 0.02, 0.034, STEEL2, { at: [0, 0.28, z * 0.235], bevel: 0 }); // the plate's top edge
          for (const x of [-0.14, 0, 0.14]) s.box(0.018, 0.018, 0.01, DARK, { at: [x, 0.215, z * 0.252], bevel: 0 }); // bolts
        }
        // A steel ram plate across the nose, on two stays.
        s.box(0.04, 0.1, 0.46, STEEL2, { at: [0.62, 0.22, 0], bevel: 0.25 });
        for (const z of [0.12, -0.12]) s.box(0.08, 0.03, 0.03, DARK, { at: [0.57, 0.2, z], bevel: 0 });
        // The tinted canopy over a closed cab, slats of armour across its windscreen and a thick plate on its roof.
        s.slab([[-0.22, 0.31], [0.26, 0.31], [0.1, 0.44], [-0.14, 0.45], [-0.22, 0.4]], 0.28, CANOPY, { bevel: 0.015 });
        for (const t of [0.3, 0.55, 0.8]) s.box(0.024, 0.014, 0.29, DARK, { at: [0.262 - 0.16 * t, 0.312 + 0.13 * t, 0], bevel: 0 });
        s.box(0.3, 0.035, 0.29, BUGGY_SAND2, { at: [-0.02, 0.462, 0], bevel: 0.2 });
        s.box(0.32, 0.018, 0.07, BUGGY_STRIPE, { at: [-0.02, 0.482, 0], bevel: 0 });
        // Sensor mast at the back, with a small cyan lens.
        s.cyl(0.012, 0.3, DARK, { at: [-0.38, 0.45, 0], seg: 6 });
        s.box(0.06, 0.03, 0.08, GUN, { at: [-0.38, 0.61, 0], bevel: 0.3 });
        s.box(0.012, 0.014, 0.03, CYAN, { at: [-0.347, 0.61, 0], glow: true, bevel: 0 });
        for (const z of [0.1, -0.1]) {
          s.box(0.012, 0.02, 0.07, AMBER, { at: [0.555, 0.238, z], glow: true, bevel: 0 });
          s.box(0.012, 0.02, 0.06, RED, { at: [-0.465, 0.24, z * 1.2], glow: true, bevel: 0 });
        }
        return s;
      },
      turret: () => {
        const s = shape();
        s.box(0.12, 0.07, 0.12, GUN, { at: [0, 0.03, 0] });
        s.box(0.035, 0.11, 0.2, STEEL2, { at: [0.075, 0.055, 0], bevel: 0.3 }); // a broad gun shield (BUG-2)
        return s;
      },
      barrel: () => {
        const s = shape();
        s.tube(0.009, 0.2, DARK, { at: [0.1, 0, 0.022] });
        s.tube(0.009, 0.2, DARK, { at: [0.1, 0, -0.022] });
        s.box(0.06, 0.04, 0.07, GUN, { at: [0, 0, 0] });
        return s;
      },
    },
    root: {
      kids: [
        wheel(0.36, 0.3, true),
        wheel(0.36, -0.3, true),
        wheel(-0.36, 0.3, false),
        wheel(-0.36, -0.3, false),
        {
          anim: { k: 'body' },
          geo: 'body',
          kids: [
            {
              anim: { k: 'turret' },
              geo: 'turret',
              at: [0.0, 0.465, 0],
              kids: [{ geo: 'barrel', at: [0.06, 0.05, 0], anim: { k: 'barrel', recoil: 0.025 }, kids: [{ muzzle: true, at: [0.21, 0, 0.022] }, { muzzle: true, at: [0.21, 0, -0.022] }] }],
            },
          ],
        },
      ],
    },
  };
}

/**
 * Where the hauler's hopper hinges to tip and how far it tips up at the front to unload, radians: about 45 degrees, the
 * hinge at the hopper's rear floor edge (R3D-30). The hopper's back is raked forward, so as it tips the top of that back
 * comes up over the hinge rather than swinging out behind the hauler into the refinery (R3D-22).
 */
export const HAULER_HOPPER: [number, number, number] = [-0.42, 0.33, 0];
export const HAULER_TIP = 0.785;
/** The top of the hopper's raked back, where the closed hatch's upper edge sits; the head's arms pivot at HAULER_ARM: body-frame points (R3D-30). */
export const HAULER_HATCH: [number, number, number] = [-0.155, 0.675, 0];
/** The top of the hopper's walls, body frame: above the cab roof, so the bin and its glowing load read as the hauler's biggest part. */
const HOPPER_TOP = 0.675;
/**
 * The raked back: its length from the hinge to its top, and how much of it at the bottom is fixed. The upper half is the
 * opening, closed by the hatch: a gate on the outside of the back that slides down over the fixed lower half.
 */
const RAKE_DIR: [number, number] = [HAULER_HATCH[0] - HAULER_HOPPER[0], HAULER_HATCH[1] - HAULER_HOPPER[1]];
const RAKE_LEN = Math.hypot(...RAKE_DIR);
const BACK_LOW = RAKE_LEN / 2;
/** How far outside the back's middle the hatch's own middle rides, so it passes over the fixed lower half without touching it. */
const HATCH_OUT = 0.027;
/** A body-frame point on the raked back, `along` it from the hinge and `out` from its middle toward its outer (rear) face. */
const rakeAt = (along: number, out = 0): V3 => {
  const [dx, dy] = [RAKE_DIR[0] / RAKE_LEN, RAKE_DIR[1] / RAKE_LEN];
  return [HAULER_HOPPER[0] + dx * along - dy * out, HAULER_HOPPER[1] + dy * along + dx * out, 0];
};
/**
 * The rear hatch slides down the outside of the raked back to open (R3D-30): how far, and the share of the hopper's tip by
 * which it is fully down. It stops with its lower edge just above the hopper's hinge, so it never reaches below the hopper
 * or out behind the hauler into the refinery (R3D-22).
 */
export const HAULER_HATCH_SLIDE = BACK_LOW - 0.01;
export const HAULER_HATCH_BY = 0.3;
export const HAULER_ARM: V3 = [0.84, 0.27, 0];
/** Where the cooling vent breathes its vapour on throttle (R3D-30): a body-frame point on the cab's rear deck. */
export const HAULER_VENT: V3 = [0.27, 0.56, 0.165];
/** How far a lowered head's arms turn down from level, and how far the arms rise to clear the ground, radians (R3D-30). */
const HEAD_DOWN = -0.445;
const HEAD_UP = 0.645;
/** The shard colours of the load and the lit rims: the same glowing colours the crystals themselves wear. */
const LOAD = 0x47e8c4;
const LOAD2 = 0x7ff0dc;

/** A tyre in an armoured hub: a guard ring and cap over the rim with a small lit core (R3D-30). */
function hubTire(r: number, w: number): Shape {
  const s = shape();
  s.cyl(r, w, RUBBER, { rot: [Math.PI / 2, 0, 0], seg: 14 });
  s.cyl(r * 0.68, w + 0.014, STEEL2, { rot: [Math.PI / 2, 0, 0], seg: 8 });
  s.cyl(r * 0.46, w + 0.03, STEEL, { rot: [Math.PI / 2, 0, 0], seg: 8 });
  s.cyl(r * 0.16, w + 0.04, CYAN, { rot: [Math.PI / 2, 0, 0], seg: 6, glow: true });
  // Tread blocks so the spin reads.
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    s.box(0.03, 0.022, w + 0.006, RUBBER, { at: [Math.cos(a) * r, Math.sin(a) * r, 0], rot: [0, 0, a], bevel: 0 });
  }
  return s;
}

/**
 * Shard Hauler (R3D-30): a heavy, sealed mining machine, an original design. Six large wheels in armoured hubs carry a
 * long sealed chassis; a wedge cab under a tinted canopy sits at the front-left like the Scout Buggy's, behind it a
 * smooth-sided hopper with a lit rim. Across the front, an enclosed drum housing hangs on two sealed arms: raised clear
 * while driving, lowered onto the ground to mine, feeding a covered conveyor with an open window strip that carries the
 * crystals up into the hopper. To unload the whole hopper tips up at the front about its rear hinge and the hatch slides
 * down its back. No exhaust stack, no exposed hydraulics.
 */
function hauler(): RigDef {
  const R = 0.14;
  const wheel = (x: number, z: number, front: boolean): RigNode =>
    front ? { anim: { k: 'steer' }, at: [x, R, z], kids: [{ geo: 'wheel', anim: { k: 'wheel', r: R } }] } : { geo: 'wheel', at: [x, R, z], anim: { k: 'wheel', r: R } };
  const BELT = -0.4636;
  const CZ = -0.13;
  /** A point on the conveyor in its own frame (u along the belt, v up from it), as a body-frame position. */
  const bp = (u: number, v: number, w: number): V3 => [0.62 + u * Math.cos(BELT) - v * Math.sin(BELT), 0.5 + u * Math.sin(BELT) + v * Math.cos(BELT), w];
  // The raked back of the hopper runs from the hinge up and forward to the hatch's hinge.
  const RAKE = -Math.atan2(HAULER_HATCH[0] - HAULER_HOPPER[0], HAULER_HATCH[1] - HAULER_HOPPER[1]);
  return {
    move: 'wheeled',
    turn: 5,
    radius: 0.85,
    height: 0.78,
    shapes: {
      wheel: () => hubTire(R, 0.12),
      body: () => {
        const s = shape();
        s.box(1.26, 0.12, 0.54, GUN, { at: [0.2, 0.27, 0], bevel: 0.15 }); // the sealed chassis between the wheels
        s.box(0.1, 0.12, 0.6, GUN, { at: [0.88, 0.27, 0], bevel: 0.2 }); // nose and arm mounts
        // A continuous armoured belt along each flank, over the wheels, with a team stripe and a lit seam.
        for (const z of [0.32, -0.32]) {
          s.slab([[-0.43, 0.315], [0.82, 0.315], [0.88, 0.36], [0.82, 0.415], [-0.4, 0.415], [-0.43, 0.38]], 0.07, STEEL, { at: [0, 0, z], bevel: 0.01 });
          s.box(1.0, 0.03, 0.074, 'team', { at: [0.18, 0.375, z], bevel: 0 });
          s.box(1.0, 0.008, 0.074, CYAN, { at: [0.18, 0.324, z], glow: true, bevel: 0 });
        }
        // The fixed bulkhead in front of the hopper.
        s.box(0.04, 0.3, 0.6, STEEL, { at: [0.2, 0.47, 0], bevel: 0.2 });
        // The wedge cab, front-left: a faceted nose under a tinted canopy, a team roof plate and a lit strip.
        s.slab([[0.24, 0.33], [0.8, 0.33], [0.86, 0.38], [0.78, 0.5], [0.24, 0.5]], 0.27, STEEL, { at: [0, 0, 0.165], bevel: 0.02 });
        s.slab([[0.32, 0.5], [0.7, 0.5], [0.54, 0.66], [0.36, 0.67], [0.32, 0.62]], 0.25, CANOPY, { at: [0, 0, 0.165], bevel: 0.015 });
        s.box(0.24, 0.015, 0.25, 'team', { at: [0.43, 0.675, 0.165], bevel: 0.2 });
        s.box(0.2, 0.01, 0.02, CYAN, { at: [0.43, 0.684, 0.165], glow: true, bevel: 0 });
        for (const z of [0.09, 0.24]) s.box(0.014, 0.03, 0.05, AMBER, { at: [0.86, 0.4, z], glow: true, bevel: 0 });
        // The cooling vent on the cab's rear deck: a louvred housing with a lit slot.
        s.box(0.06, 0.05, 0.2, DARK, { at: [HAULER_VENT[0], 0.525, 0.165], bevel: 0.2 });
        s.box(0.012, 0.012, 0.16, CYAN, { at: [0.3, 0.55, 0.165], glow: true, bevel: 0 });
        // The covered conveyor from the head up into the hopper: a slim closed duct on the far side of the cab, its roof split
        // along the middle by an open window strip, lit at its edges, through which the crystals are seen riding up from
        // above. Its cleats are a separate scrolling part.
        const belt = (len: number, h: number, d: number, paint: number | 'team', u: number, v: number, w: number, glow = false): void => {
          s.box(len, h, d, paint, { at: bp(u, v, w), rot: [0, 0, BELT], bevel: glow ? 0 : 0.15, glow });
        };
        belt(1.0, 0.025, 0.14, DARK, 0, 0, CZ); // the bed
        for (const w of [0.062, -0.062]) belt(1.0, 0.1, 0.016, STEEL2, 0, 0.055, CZ + w); // the closed sides
        for (const w of [0.047, -0.047]) {
          belt(1.0, 0.016, 0.045, STEEL, 0, 0.11, CZ + w); // the roof either side of the window
          belt(0.96, 0.006, 0.006, LOAD, 0, 0.12, CZ + Math.sign(w) * 0.027, true); // a lit sill along each edge of the window
        }
        belt(0.06, 0.13, 0.17, STEEL2, -0.47, 0.055, CZ); // the hood over its top end, spilling into the hopper
        for (const x of [0.46, 0.8]) {
          const top = 0.5 - (x - 0.62) * 0.5 - 0.03; // up to just under the bed
          s.box(0.03, top - 0.33, 0.03, GUN, { at: [x, (top + 0.33) / 2, CZ], bevel: 0.2 });
        }
        for (const z of [0.14, -0.14]) s.box(0.012, 0.025, 0.05, RED, { at: [-0.435, 0.27, z], glow: true, bevel: 0 }); // tail lights
        return s;
      },
      hopper: () => {
        // The hopper: a smooth-sided bin with a floor, team bands and a lit rim. It tips up at the front about a hinge at its
        // rear to unload; its back is raked forward and the lower part of it is fixed, the upper part being the hatch.
        // It is the biggest thing on the chassis: as wide as the hull belts, standing above the cab roof at the front.
        const s = shape();
        const top = HOPPER_TOP;
        s.box(0.58, 0.03, 0.62, STEEL, { at: [-0.13, 0.335, 0], bevel: 0.2 });
        for (const z of [0.31, -0.31]) {
          s.slab([[-0.42, 0.32], [0.16, 0.32], [0.16, top], [HAULER_HATCH[0], top], [HAULER_HATCH[0] - 0.02, top - 0.03]], 0.04, STEEL, { at: [0, 0, z], bevel: 0.01 });
          s.box(0.5, 0.08, 0.046, 'team', { at: [-0.1, 0.45, z], bevel: 0.2 });
          s.box(0.34, 0.016, 0.052, LOAD, { at: [0.0, top - 0.004, z], glow: true, bevel: 0 }); // the lit rim
        }
        s.box(0.04, top - 0.32, 0.62, STEEL, { at: [0.14, (top + 0.32) / 2, 0], bevel: 0.1 }); // the hopper's front wall
        s.box(0.012, 0.014, 0.64, LOAD, { at: [0.16, top - 0.012, 0], glow: true, bevel: 0 });
        // The fixed lower half of the raked back, from the hinge up along the rake, and the two guide rails the hatch slides on.
        s.box(0.03, BACK_LOW, 0.62, STEEL, { at: rakeAt(BACK_LOW / 2), rot: [0, 0, RAKE], bevel: 0.15 });
        for (const z of [0.312, -0.312]) s.box(0.02, RAKE_LEN, 0.018, GUN, { at: [rakeAt(RAKE_LEN / 2, HATCH_OUT)[0], rakeAt(RAKE_LEN / 2, HATCH_OUT)[1], z], rot: [0, 0, RAKE], bevel: 0 });
        return s;
      },
      hatch: () => {
        // The rear hatch: a gate over the upper half of the raked back, riding just outside it; it slides down over the
        // fixed lower half to open (the node moves it), never inward over the bed and never out behind the hauler.
        const s = shape();
        s.box(0.02, RAKE_LEN - BACK_LOW - 0.005, 0.6, STEEL2, { at: rakeAt((RAKE_LEN + BACK_LOW) / 2, HATCH_OUT), rot: [0, 0, RAKE], bevel: 0.15 });
        s.box(0.012, 0.012, 0.54, LOAD, { at: rakeAt(RAKE_LEN - 0.035, HATCH_OUT + 0.012), rot: [0, 0, RAKE], glow: true, bevel: 0 });
        return s;
      },
      head: () => {
        // The harvesting head, in the arms' own frame (X along the arms, pivot at the origin): two sealed arms and an
        // enclosed housing over the back and sides of the drum at the far end.
        const s = shape();
        for (const z of [0.27, -0.27]) {
          s.box(0.36, 0.08, 0.06, STEEL2, { at: [0.18, 0, z], bevel: 0.3 });
          s.cyl(0.052, 0.07, STEEL, { at: [0, 0, z], rot: [Math.PI / 2, 0, 0], seg: 8 });
          s.cyl(0.15, 0.025, STEEL2, { at: [0.36, 0.04, z * 1.1], rot: [Math.PI / 2, 0, 0], seg: 10 }); // the housing's side plate
          s.cyl(0.04, 0.03, CYAN, { at: [0.36, 0.04, z * 1.1 + Math.sign(z) * 0.012], rot: [Math.PI / 2, 0, 0], seg: 6, glow: true });
        }
        s.box(0.2, 0.03, 0.56, 'team', { at: [0.27, 0.17, 0], bevel: 0.2 }); // the roof of the housing
        s.box(0.16, 0.025, 0.56, STEEL2, { at: [0.43, 0.14, 0], rot: [0, 0, -0.55], bevel: 0.2 }); // its sloped front visor
        s.box(0.025, 0.3, 0.56, STEEL2, { at: [0.2, 0.03, 0], bevel: 0.2 }); // its closed back
        // A low lip across the front, carried on two brackets that run forward from the housing's side plates.
        s.box(0.03, 0.04, 0.6, GUN, { at: [0.54, -0.07, 0], bevel: 0.2 });
        for (const z of [0.29, -0.29]) s.box(0.14, 0.04, 0.03, GUN, { at: [0.485, -0.07, z], bevel: 0.2 });
        s.box(0.06, 0.14, 0.24, DARK, { at: [0.22, 0.1, -0.13], bevel: 0.2 }); // the throat toward the conveyor
        return s;
      },
      drum: () => {
        // A toothed cutter drum across the front that chews crystals off the ground.
        const s = shape();
        s.cyl(0.085, 0.5, STEEL2, { rot: [Math.PI / 2, 0, 0], seg: 10 });
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          s.box(0.05, 0.045, 0.46, i % 2 ? STEEL : GUN, { at: [Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0], rot: [0, 0, a], bevel: 0 });
        }
        return s;
      },
      cleats: () => {
        // The conveyor's cleats, with crystals riding on them; the node slides them along the bed. The crystals glow.
        const s = shape();
        for (let i = 0; i < 10; i++) {
          const x = -0.45 + i * 0.1;
          s.box(0.02, 0.035, 0.1, GUN, { at: [x, 0.03, 0], bevel: 0 });
          // Each crystal rides up the middle, its tip in the roof's open window.
          s.cone(0.026, 0.07, i % 2 ? LOAD : LOAD2, { at: [x + 0.05, 0.055, ((i % 3) - 1) * 0.008], seg: 5, glow: true });
        }
        return s;
      },
      cargo: () => {
        const s = shape();
        // A heap of glowing crystals mounded well above the hopper's rim when full, filling its open top (it rises from the
        // floor with the load).
        for (let i = 0; i < 12; i++) {
          const cx = i % 4;
          const cz = Math.floor(i / 4);
          const x = -0.13 + cx * 0.075 + (cz % 2) * 0.03;
          const z = (cz - 1) * 0.19;
          const h = 0.3 + 0.17 * (1 - Math.abs(cx - 1.5) / 1.5) * (1 - Math.abs(cz - 1) * 0.5);
          const tilt: [number, number, number] = [0.3 * (i % 2 ? 1 : -1), 0, 0.22 * ((i % 3) - 1)];
          s.cyl(0.058, h, LOAD, { at: [x, 0.35 + h / 2, z], rot: tilt, seg: 6, glow: true });
          s.cone(0.058, 0.1, LOAD2, { at: [x, 0.35 + h + 0.035, z], rot: tilt, seg: 6, glow: true });
        }
        return s;
      },
    },
    root: {
      kids: [
        wheel(0.7, 0.34, true),
        wheel(0.7, -0.34, true),
        wheel(0.2, 0.34, false),
        wheel(0.2, -0.34, false),
        wheel(-0.3, 0.34, false),
        wheel(-0.3, -0.34, false),
        {
          anim: { k: 'body' },
          geo: 'body',
          kids: [
            // The head hangs lowered at rest and lifts clear on its arms while driving; the drum turns at its far end.
            { geo: 'head', at: HAULER_ARM, rot: [0, 0, HEAD_DOWN], anim: { k: 'arm', up: HEAD_UP, bob: 0.025 }, kids: [{ geo: 'drum', at: [0.36, 0, 0], anim: { k: 'drum' } }] },
            { geo: 'cleats', at: bp(0, 0.025, CZ), rot: [0, 0, BELT], anim: { k: 'scroll', pitch: 0.1, per: -0.045 } },
            // Unloading, the hopper tips up at the front about its rear hinge and its hatch folds up and forward, so the load
            // slides out of the back; the crystal heap sits in the hopper, rises as it fills, slides rearward as it empties and tips with it.
            {
              geo: 'hopper',
              anim: { k: 'tip', pivot: HAULER_HOPPER, max: HAULER_TIP },
              kids: [
                { geo: 'hatch', anim: { k: 'gate', along: [-RAKE_DIR[0] / RAKE_LEN, -RAKE_DIR[1] / RAKE_LEN], travel: HAULER_HATCH_SLIDE, by: HAULER_HATCH_BY } },
                { geo: 'cargo', anim: { k: 'cargo', pivot: [-0.15, 0.35, 0], slide: 0.3 } },
              ],
            },
          ],
        },
      ],
    },
  };
}

/**
 * Paladin, the Aegis hero (HERO-1): a giant four-legged assault walker, twice the size of the old tank. Four thick
 * reverse-jointed legs stride under a long, low armoured hull that turns to face its target; a missile pod rides on each
 * shoulder for aircraft and twin heavy cannons hang beneath; gold trim and a glowing visor mark it as the hero.
 */
/** How far the Paladin's cannon cradle swivels under its hull either way, radians: clear of the front legs (AIM-2). */
export const PALADIN_SWIVEL = 0.2;
/** How steeply the Paladin's pods are cocked up at rest, radians: mortar tubes, mouths up and forward (HERO-8). */
export const PALADIN_POD_TILT = 1.0;
/** How far out the Paladin's hips sit from the hull's centre line: beside the hull, not under it (AIM-2). */
const PALADIN_HIP = 0.38;

/** The Paladin's leg joints, in the leg's plane: the knee from the hip, the ankle from the knee (HERO-6). */
const PALADIN_KNEE = [-0.17, -0.24] as const;
const PALADIN_ANKLE = [0.2, -0.22] as const;
const PALADIN_KNEE3: V3 = [...PALADIN_KNEE, 0];
const PALADIN_ANKLE3: V3 = [...PALADIN_ANKLE, 0];
/** How far the Paladin's soles reach below its ankles. */
const PALADIN_SOLE = 0.06;
/** Tiles per full gait cycle and model scale: together they set how far a planted foot travels back. */
const PALADIN_STRIDE = 2.0;
const PALADIN_SCALE = 2.2;

/**
 * One of the Paladin's legs at hip `x` on side `side` (+1 or -1 in Z), its foot standing `fore` ahead of the hip: a thigh, a shin and a foot posed by IK so the
 * foot plants (HERO-6). A planted foot moves back half a stride's length (in model units) over its half of the cycle,
 * exactly as far as the hull moves forward.
 */
function paladinLeg(x: number, side: 1 | -1, phase: number, fore: number): RigNode {
  return {
    geo: 'thigh',
    at: [x, 0.53, side * PALADIN_HIP],
    rot: [-side * 0.16, 0, 0],
    anim: { k: 'step', carry: true, phase, fore, reach: PALADIN_STRIDE / (4 * PALADIN_SCALE), lift: 0.06, knee: PALADIN_KNEE, ankle: PALADIN_ANKLE, sole: PALADIN_SOLE },
    kids: [{ geo: 'shin', at: PALADIN_KNEE3, kids: [{ geo: 'foot', at: PALADIN_ANKLE3 }] }],
  };
}

function paladin(): RigDef {
  const GOLD = 0xd8b24a;
  return {
    move: 'walker',
    // A long, unhurried stride: the cycle is slow, so the walk reads heavy and smooth.
    stride: PALADIN_STRIDE,
    // The hull bobs and sways gently with each step, and the walk takes about a second to build up or settle (HERO-6).
    walk: { bob: 0.012, sway: 0.016, blend: 3.5 },
    turn: 4,
    radius: 0.72,
    height: 0.86,
    scale: PALADIN_SCALE,
    weapon: 'heroCannon',
    shapes: {
      // A reverse-jointed leg in three parts, so its knee bends and its foot plants (HERO-6): a thick thigh back and down
      // from the hip to the knee, a stout shin forward and down to the ankle, and a broad armoured foot that stays level.
      // Together at rest they make the leg as it always was. Shorter than before, so the hull rides low.
      thigh: () => {
        const s = shape();
        s.cyl(0.1, 0.15, STEEL2, { rot: [Math.PI / 2, 0, 0], seg: 14 });
        // A hip pin through the joint, reaching in to the hull's side so the leg stays joined to it (AIM-4) and out to a cap.
        s.cyl(0.055, 0.25, GUN, { rot: [Math.PI / 2, 0, 0], seg: 10 });
        s.strut([0, 0, 0], PALADIN_KNEE3, 0.095, STEEL, { r2: 0.082 });
        s.box(0.2, 0.2, 0.13, 'team', { at: [-0.085, -0.12, 0], rot: [0, 0, 0.62], bevel: 0.2 });
        s.cyl(0.082, 0.14, GUN, { at: PALADIN_KNEE3, rot: [Math.PI / 2, 0, 0], seg: 12 });
        return s;
      },
      shin: () => {
        // From the knee (origin) to the ankle.
        const s = shape();
        s.strut([0, 0, 0], PALADIN_ANKLE3, 0.075, STEEL, { r2: 0.062 });
        s.box(0.11, 0.16, 0.1, STEEL2, { at: [0.1, -0.11, 0], rot: [0, 0, 0.83], bevel: 0.2 }); // shin guard
        s.tube(0.026, 0.22, GUN, { at: [0.08, -0.12, 0.07], rot: [0, 0, 0.9] }); // piston
        return s;
      },
      foot: () => {
        // From the ankle (origin): its sole lies PALADIN_SOLE below it.
        const s = shape();
        s.cyl(0.06, 0.12, GUN, { rot: [Math.PI / 2, 0, 0], seg: 10 }); // ankle joint
        s.box(0.28, 0.065, 0.21, STEEL2, { at: [0.03, -0.0275, 0], bevel: 0.2 }); // foot
        s.box(0.09, 0.05, 0.22, GUN, { at: [0.17, -0.035, 0], bevel: 0.2 }); // toe
        s.box(0.07, 0.05, 0.15, GUN, { at: [-0.11, -0.035, 0], bevel: 0.2 }); // heel spur
        return s;
      },
      hull: () => {
        const s = shape();
        // A long, low armoured hull: sloped glacis, flat roof, team panels and gold trim down its length.
        s.slab([[-0.46, -0.11], [0.32, -0.11], [0.48, -0.02], [0.36, 0.13], [-0.4, 0.14], [-0.5, 0.03]], 0.54, STEEL, { bevel: 0.03 });
        s.slab([[-0.32, 0.14], [0.24, 0.14], [0.19, 0.19], [-0.27, 0.19]], 0.38, 'team', { bevel: 0.02 });
        s.box(0.22, 0.05, 0.3, STEEL2, { at: [-0.08, 0.215, 0], bevel: 0.2 }); // command cupola
        s.box(0.012, 0.025, 0.2, CYAN, { at: [0.03, 0.225, 0], glow: true, bevel: 0 }); // cupola vision slit
        for (const z of [0.275, -0.275]) s.box(0.78, 0.014, 0.012, GOLD, { at: [-0.04, 0.08, z], bevel: 0 });
        for (const z of [0.275, -0.275]) for (const x of [-0.3, -0.1, 0.1]) s.box(0.16, 0.12, 0.015, 'team', { at: [x, -0.01, z], bevel: 0.2 }); // side skirts
        s.box(0.012, 0.035, 0.34, CYAN, { at: [0.43, 0.06, 0], rot: [0, 0, -0.9], glow: true, bevel: 0 }); // visor
        s.box(0.04, 0.03, 0.05, AMBER, { at: [0.47, -0.04, 0.18], glow: true, bevel: 0 }); // searchlights
        s.box(0.04, 0.03, 0.05, AMBER, { at: [0.47, -0.04, -0.18], glow: true, bevel: 0 });
        s.box(0.16, 0.13, 0.42, STEEL2, { at: [-0.5, 0.02, 0], bevel: 0.15 }); // engine block
        for (let i = 0; i < 3; i++) s.box(0.012, 0.09, 0.38, GUN, { at: [-0.59, 0.02 + (i - 1) * 0.032, 0], bevel: 0 });
        s.cyl(0.006, 0.34, DARK, { at: [-0.36, 0.33, 0.14], seg: 4 }); // antenna with a gold pennant
        s.box(0.06, 0.035, 0.004, GOLD, { at: [-0.33, 0.48, 0.14], bevel: 0 });
        return s;
      },
      pod: () => {
        // A shoulder mortar-style missile pod: a cluster of four long launch tubes in a gold-banded frame, cocked up so
        // the mouths point skyward and forward (HERO-8); a part of its own, so it is blown off when the Paladin dies (HERO-3).
        const s = shape();
        s.box(0.34, 0.15, 0.15, GUN, { bevel: 0.15 });
        for (const x of [-0.1, 0.06]) s.box(0.03, 0.17, 0.17, GOLD, { at: [x, 0, 0], bevel: 0 });
        for (const dy of [0.034, -0.034])
          for (const dz of [0.036, -0.036]) {
            s.tube(0.03, 0.12, DARK, { at: [0.23, dy, dz], seg: 8 }); // centred: spans 0.17 to 0.29, flush with the frame
            s.cyl(0.022, 0.012, RED, { at: [0.286, dy, dz], rot: [0, 0, Math.PI / 2], seg: 6, glow: true });
          }
        return s;
      },
      cradle: () => {
        // The cannons' cradle under the hull's nose: it swivels but does not recoil, so it never slides into the hull.
        const s = shape();
        s.box(0.18, 0.11, 0.38, STEEL2, { at: [0, 0, 0], bevel: 0.15 });
        s.cyl(0.06, 0.05, GUN, { at: [0, 0.075, 0], seg: 14 }); // swivel pin up into the hull
        return s;
      },
      barrel: () => {
        // Twin heavy cannons with muzzle brakes: they recoil through the cradle.
        const s = shape();
        for (const z of [0.13, -0.13]) {
          s.tube(0.036, 0.58, GUN, { at: [0.34, 0, z], r2: 0.04, seg: 12 });
          s.tube(0.05, 0.12, GUN, { at: [0.3, 0, z], seg: 12 });
          s.box(0.08, 0.075, 0.085, DARK, { at: [0.64, 0, z], bevel: 0.2 }); // muzzle brake
          s.box(0.02, 0.08, 0.1, GUN, { at: [0.61, 0, z], bevel: 0 });
        }
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          at: [0, 0.57, 0], // high enough that the feet stand on the ground, not in it
          kids: [
            {
              // The hull rides rigidly on its legs and never twists over them (AIM-2): the whole walker turns to face its
              // target, and only the cannon cradle under the nose swivels a little to finish the aim.
              geo: 'hull',
              kids: [
                { geo: 'pod', at: [-0.12, 0.2, 0.35], rot: [0, 0, PALADIN_POD_TILT], anim: { k: 'pod', open: 0.25 } },
                { geo: 'pod', at: [-0.12, 0.2, -0.35], rot: [0, 0, PALADIN_POD_TILT], anim: { k: 'pod', open: 0.25 } },
                {
                  geo: 'cradle',
                  at: [0.24, -0.18, 0],
                  anim: { k: 'turret', max: PALADIN_SWIVEL },
                  kids: [
                    {
                      geo: 'barrel',
                      anim: { k: 'barrel', recoil: 0.12 },
                      kids: [
                        { muzzle: true, at: [0.69, 0, 0.13] },
                        { muzzle: true, at: [0.69, 0, -0.13] },
                      ],
                    },
                  ],
                },
              ],
            },
          ],
        },
        // Four legs beside the long hull's corners, their thighs just clear of its sides, splayed a little outward, stepping
        // in a smooth diagonal trot. They hang clear of the hull's sides, so the hull can rock with a shot without cutting
        // into them (AIM-2). Each foot stays planted while the hull passes over it (HERO-6).
        // The front feet stand a little ahead of their hips and the hind feet a little behind, so a hind foot swinging
        // forward never treads on the front foot on its side as that one leaves the ground.
        paladinLeg(0.38, 1, 0, 0.03),
        paladinLeg(0.38, -1, Math.PI, 0.03),
        paladinLeg(-0.42, 1, Math.PI, -0.03),
        paladinLeg(-0.42, -1, 0, -0.03),
      ],
    },
  };
}

function insectLeg(side: number, reach: number, drop: number, rise: number, thick: number, color: number): Shape {
  const s = shape();
  const knee = [0, rise, side * reach * 0.48] as const;
  const shin = [0, -drop * 0.72, side * reach * 0.9] as const;
  const foot = [0, -drop, side * reach] as const;
  s.ball(thick * 1.1, color, { seg: 6 });
  s.strut([0, 0, 0], knee, thick, color, { r2: thick * 0.85 });
  s.ball(thick * 0.95, color, { at: knee, seg: 6 });
  s.strut(knee, shin, thick * 0.85, color, { r2: thick * 0.6 });
  s.strut(shin, foot, thick * 0.6, BONE, { r2: thick * 0.15 });
  return s;
}

/** A bird-like hind leg hanging from the hip, `len` down to the ground: thigh forward, shin back, foot with claws. */
function digitigrade(len: number, thick: number, color: number): Shape {
  const s = shape();
  const knee = [len * 0.12, -len * 0.42, 0] as const;
  const hock = [-len * 0.12, -len * 0.78, 0] as const;
  const foot = [len * 0.02, -len * 0.97, 0] as const;
  s.ball(thick * 1.5, color, { scale: [1.2, 1.3, 1], seg: 8 });
  s.strut([0, 0, 0], knee, thick * 1.35, color, { r2: thick });
  s.ball(thick, color, { at: knee, seg: 6 });
  s.strut(knee, hock, thick, color, { r2: thick * 0.75 });
  s.strut(hock, foot, thick * 0.75, color, { r2: thick * 0.6 });
  for (const z of [-thick * 0.8, 0, thick * 0.8]) s.strut(foot, [foot[0] + len * 0.16, -len, z], thick * 0.4, BONE, { r2: thick * 0.1 });
  return s;
}

/** Six insect legs in a tripod gait (alternate legs share a phase). */
function sixLegs(xs: readonly number[], y: number, z: number | readonly number[], amp: number, lift: number): RigNode[] {
  const out: RigNode[] = [];
  xs.forEach((x, i) => {
    const zi = typeof z === 'number' ? z : (z[i] as number);
    out.push({ geo: 'legR', at: [x, y, zi], anim: { k: 'gait', axis: 'y', amp, phase: i % 2 ? Math.PI : 0, lift } });
    out.push({ geo: 'legL', at: [x, y, -zi], anim: { k: 'gait', axis: 'y', amp: -amp, phase: i % 2 ? 0 : Math.PI, lift } });
  });
  return out;
}

function skitterer(): RigDef {
  return {
    move: 'walker',
    organic: true,
    scale: 1.35,
    stride: 0.26,
    turn: 10,
    radius: 0.52,
    height: 0.24,
    weapon: 'claw',
    shapes: {
      legR: () => insectLeg(1, 0.13, 0.11, 0.05, 0.012, CHITIN),
      legL: () => insectLeg(-1, 0.13, 0.11, 0.05, 0.012, CHITIN),
      body: () => {
        const s = shape();
        s.ball(0.085, CHITIN, { at: [-0.1, 0.0, 0], scale: [1.4, 0.75, 1], seg: 10 }); // abdomen
        s.ball(0.088, 'teamDark', { at: [-0.1, 0.012, 0], scale: [1.38, 0.72, 0.9], seg: 10, cut: 0.45 }); // carapace
        s.ball(0.022, 'team', { at: [-0.13, 0.072, 0], scale: [2.2, 0.5, 1], seg: 8 }); // team blaze
        for (let i = 0; i < 3; i++) s.box(0.012, 0.012, 0.13, BELLY, { at: [-0.16 + i * 0.05, 0.05, 0], rot: [0, 0, 0.3], bevel: 0 }); // segments
        s.ball(0.06, CHITIN2, { at: [0.02, 0.01, 0], seg: 10 }); // thorax
        s.ball(0.045, CHITIN, { at: [0.09, 0.0, 0], scale: [1.2, 0.85, 1], seg: 8 }); // head
        s.ball(0.012, GREEN, { at: [0.12, 0.022, 0.025], seg: 6, glow: true });
        s.ball(0.012, GREEN, { at: [0.12, 0.022, -0.025], seg: 6, glow: true });
        for (const z of [0.022, -0.022]) s.cone(0.012, 0.07, BONE, { at: [0.15, -0.01, z], rot: [0, 0, -Math.PI / 2 - 0.2], seg: 5 }); // mandibles
        for (const z of [0.05, -0.05]) s.cone(0.014, 0.12, BONE, { at: [0.08, 0.05, z], rot: [z > 0 ? 0.4 : -0.4, 0, -1.1], seg: 5 }); // claws
        return s;
      },
    },
    root: { kids: [{ anim: { k: 'body' }, geo: 'body', at: [0, 0.12, 0], kids: [...sixLegs([0.05, -0.02, -0.09], -0.01, 0.04, 0.35, 0.03), { muzzle: true, at: [0.18, 0, 0] }] }] },
  };
}

function spitter(): RigDef {
  return {
    move: 'walker',
    organic: true,
    scale: 1.3,
    stride: 0.3,
    turn: 9,
    radius: 0.52,
    height: 0.4,
    weapon: 'acid',
    shapes: {
      leg: () => digitigrade(0.2, 0.026, CHITIN),
      body: () => {
        const s = shape();
        s.ball(0.07, CHITIN, { at: [0, 0.04, 0], scale: [1.3, 1, 1], seg: 10 }); // torso
        s.ball(0.072, 'team', { at: [-0.01, 0.05, 0], scale: [1.25, 0.95, 0.85], seg: 10, cut: 0.42 }); // back plate
        s.ball(0.065, SAC, { at: [-0.06, 0.12, 0], scale: [1, 1.15, 1], seg: 10 }); // acid sac
        s.ring(0.058, 0.008, ACID, { at: [-0.06, 0.14, 0], seg: 12, glow: true });
        s.ring(0.045, 0.007, ACID, { at: [-0.06, 0.18, 0], seg: 12, glow: true });
        s.ring(0.05, 0.01, CHITIN2, { at: [-0.06, 0.1, 0], seg: 10 });
        s.cyl(0.025, 0.08, CHITIN2, { at: [0.07, 0.1, 0], rot: [0, 0, -0.8], seg: 8 }); // neck
        s.ball(0.04, CHITIN, { at: [0.12, 0.13, 0], scale: [1.4, 0.8, 0.9], seg: 8 }); // head
        s.cone(0.018, 0.05, BONE, { at: [0.16, 0.115, 0], rot: [0, 0, -Math.PI / 2], seg: 5 }); // spout
        s.ball(0.01, GREEN, { at: [0.14, 0.145, 0.02], seg: 6, glow: true });
        s.ball(0.01, GREEN, { at: [0.14, 0.145, -0.02], seg: 6, glow: true });
        for (const z of [0.055, -0.055]) s.cone(0.012, 0.08, BONE, { at: [0.06, 0.02, z], rot: [0, 0, -2.2], seg: 5 }); // forearm hooks
        return s;
      },
    },
    root: {
      kids: [
        { geo: 'leg', at: [-0.01, 0.2, 0.04], anim: { k: 'gait', axis: 'z', amp: 0.5, phase: 0, carry: true } },
        { geo: 'leg', at: [-0.01, 0.2, -0.04], anim: { k: 'gait', axis: 'z', amp: 0.5, phase: Math.PI, carry: true } },
        { anim: { k: 'body' }, geo: 'body', at: [0, 0.2, 0], kids: [{ muzzle: true, at: [0.19, 0.115, 0] }] },
      ],
    },
  };
}

/** The emerald of the Carapace's acid (HVY-5, owner, round 8), as its shot's (CARAPACE_ACID in fx3d). */
const CARAPACE_GLOW = 0x38ff88;
/** Where the Carapace's spine launcher fires from, on its right forearm (model units from the hips). */
const CARAPACE_MUZZLE: V3 = [0.25, 0.075, 0.085];

/**
 * Carapace (HVY-1, HVY-5): Vrax heavy infantry, a hulking upright biped a third bigger than a Spitter. A domed,
 * team-coloured chitin shell of three overlapping plates covers its back and hunched shoulders, ridged with bone; a low
 * armoured head with a bone crest and green eyes juts from under it; a quiver of acid-tipped spines rises from the shell;
 * the right forearm is a bone spine launcher with a glowing acid throat, the left a heavy bone blade. Thick digitigrade
 * legs. It hurls a large, glowing green blob of acid from its launcher's throat on a gentle arc (the `acidBlob` look;
 * owner, round 7), which splatters where it lands. A squad of two.
 */
function carapace(): RigDef {
  return {
    move: 'walker',
    organic: true,
    scale: 1.55,
    stride: 0.4,
    turn: 8,
    radius: 0.55,
    height: 0.5,
    weapon: 'acidBlob',
    shapes: {
      leg: () => digitigrade(0.24, 0.034, CHITIN2),
      body: () => {
        const s = shape();
        s.ball(0.085, CHITIN, { at: [0.005, 0.07, 0], scale: [1.05, 1.15, 1.15], seg: 10 }); // torso
        s.ball(0.06, BELLY, { at: [0.035, 0.03, 0], scale: [1, 1, 1.2], seg: 8 }); // belly
        // The shell: three overlapping domed plates down the back, tipped back, the top one widest over the shoulders.
        // Team plates banded with dark chitin, so the shell reads as segments.
        for (const [x, y, r, tilt, team] of [[-0.01, 0.12, 0.1, 0.5, true], [-0.05, 0.07, 0.09, 0.9, false], [-0.07, 0.02, 0.075, 1.2, true]] as const) {
          s.ball(r, team ? 'team' : CHITIN2, { at: [x, y, 0], rot: [0, 0, tilt], scale: [1, 0.8, 1.25], cut: 0.45, seg: 10 });
          s.ring(r * 0.95, 0.007, BONE, { at: [x, y, 0], rot: [0, 0, tilt], scale: [1, 1, 1.25], seg: 12, shadow: false }); // bone rim
        }
        for (let i = 0; i < 3; i++) s.cone(0.014, 0.05, BONE, { at: [-0.03 - i * 0.035, 0.2 - i * 0.05, 0], rot: [0, 0, 0.6 + i * 0.3], seg: 5 }); // dorsal ridge
        // Hunched shoulder plates with bone spurs out to the sides.
        for (const z of [1, -1]) {
          s.ball(0.05, CHITIN2, { at: [0.01, 0.135, z * 0.085], scale: [1.2, 0.7, 1], seg: 8 });
          s.cone(0.013, 0.06, BONE, { at: [0.0, 0.16, z * 0.125], rot: [z * -1.1, 0, 0], seg: 5 });
        }
        // The quiver of acid spines on the shell, tips glowing.
        for (const [z, lean] of [[0.035, 0.25], [0, 0.4], [-0.035, 0.25]] as const) {
          s.cone(0.012, 0.1, BONE, { at: [-0.06, 0.2, z], rot: [z * 4, 0, lean], seg: 5 });
          s.ball(0.009, GREEN, { at: [-0.06 - Math.sin(lean) * 0.05, 0.25, z * 1.5], seg: 5, glow: true });
        }
        // A low armoured head under the front of the shell.
        s.ball(0.042, CHITIN, { at: [0.09, 0.13, 0], scale: [1.35, 0.8, 1], seg: 8 });
        s.cone(0.02, 0.07, BONE, { at: [0.1, 0.165, 0], rot: [0, 0, -1.2], seg: 4 }); // crest
        for (const z of [0.022, -0.022]) {
          s.ball(0.01, GREEN, { at: [0.135, 0.14, z], seg: 6, glow: true });
          s.cone(0.009, 0.04, BONE, { at: [0.14, 0.11, z], rot: [0, 0, -2], seg: 4 }); // mandibles
        }
        // Right forearm: the spine launcher, a bone tube with a glowing acid throat and a ring of barbs.
        s.cyl(0.025, 0.09, CHITIN2, { at: [0.05, 0.1, 0.09], rot: [0, 0, -0.9], seg: 8 }); // upper arm
        s.tube(0.026, 0.17, BONE, { at: [0.16, CARAPACE_MUZZLE[1], CARAPACE_MUZZLE[2]], r2: 0.02, seg: 8 });
        s.ring(0.026, 0.007, CHITIN, { at: [0.12, CARAPACE_MUZZLE[1], CARAPACE_MUZZLE[2]], rot: [0, 0, Math.PI / 2], seg: 10 });
        s.ring(0.022, 0.006, CARAPACE_GLOW, { at: [0.24, CARAPACE_MUZZLE[1], CARAPACE_MUZZLE[2]], rot: [0, 0, Math.PI / 2], seg: 10, glow: true }); // its throat glows the shot's emerald (owner, round 8)
        s.ball(0.022, SAC, { at: [0.1, 0.1, 0.1], scale: [1.3, 1, 1], seg: 8 }); // acid gland
        for (const a of [0, 2.1, 4.2]) s.cone(0.007, 0.03, BONE, { at: [0.2, CARAPACE_MUZZLE[1] + Math.cos(a) * 0.024, CARAPACE_MUZZLE[2] + Math.sin(a) * 0.024], rot: [0, 0, -Math.PI / 2], seg: 4 });
        // Left forearm: a heavy bone blade held forward.
        s.cyl(0.024, 0.09, CHITIN2, { at: [0.05, 0.1, -0.09], rot: [0, 0, -0.9], seg: 8 });
        s.cone(0.024, 0.16, BONE, { at: [0.15, 0.06, -0.09], rot: [0, 0, -1.9], scale: [1, 1, 0.5], seg: 5 });
        return s;
      },
    },
    root: {
      kids: [
        { geo: 'leg', at: [-0.01, 0.24, 0.05], anim: { k: 'gait', axis: 'z', amp: 0.45, phase: 0, carry: true } },
        { geo: 'leg', at: [-0.01, 0.24, -0.05], anim: { k: 'gait', axis: 'z', amp: 0.45, phase: Math.PI, carry: true } },
        { anim: { k: 'body' }, geo: 'body', at: [0, 0.24, 0], kids: [{ muzzle: true, at: CARAPACE_MUZZLE }] },
      ],
    },
  };
}

function stalker(): RigDef {
  return {
    move: 'walker',
    organic: true,
    stride: 0.9,
    turn: 7,
    radius: 0.62,
    height: 0.46,
    weapon: 'claw',
    shapes: {
      leg: () => digitigrade(0.3, 0.035, CHITIN),
      body: () => {
        const s = shape();
        s.ball(0.2, CHITIN, { at: [0, 0, 0], scale: [1.8, 0.55, 0.65], seg: 14 }); // torso
        s.ball(0.2, 'team', { at: [0, 0.015, 0], scale: [1.7, 0.52, 0.5], seg: 12, cut: 0.42 }); // back stripe
        for (let i = 0; i < 5; i++) s.cone(0.02, 0.09 - i * 0.008, BONE, { at: [0.18 - i * 0.1, 0.11, 0], rot: [0, 0, 0.5], seg: 5 }); // dorsal spines
        s.cyl(0.06, 0.18, CHITIN2, { at: [0.36, 0.05, 0], rot: [0, 0, -1.2], seg: 10 }); // neck
        s.ball(0.07, CHITIN, { at: [0.48, 0.09, 0], scale: [1.7, 0.7, 0.8], seg: 10 }); // head
        s.cone(0.03, 0.12, BONE, { at: [0.6, 0.06, 0.03], rot: [0, 0, -Math.PI / 2 - 0.15], seg: 5 }); // jaw blades
        s.cone(0.03, 0.12, BONE, { at: [0.6, 0.06, -0.03], rot: [0, 0, -Math.PI / 2 - 0.15], seg: 5 });
        for (const z of [0.035, -0.035]) {
          s.ball(0.014, GREEN, { at: [0.53, 0.12, z], seg: 6, glow: true });
          s.ball(0.01, GREEN, { at: [0.5, 0.12, z * 1.2], seg: 6, glow: true });
        }
        s.tube(0.05, 0.42, CHITIN, { at: [-0.5, 0.02, 0], r2: 0.012, rot: [0, 0, 0.12], seg: 8 }); // tail
        s.cone(0.03, 0.12, BONE, { at: [-0.76, 0.05, 0], rot: [0, 0, Math.PI / 2 + 0.2], seg: 5 });
        // Scythe arms folded forward.
        for (const z of [0.1, -0.1]) {
          s.box(0.2, 0.03, 0.03, CHITIN2, { at: [0.28, -0.04, z], rot: [0, 0, 0.6], bevel: 0.35 });
          s.cone(0.025, 0.24, BONE, { at: [0.42, -0.1, z], rot: [0, 0, -2.4], seg: 5 });
        }
        return s;
      },
    },
    root: {
      kids: [
        { anim: { k: 'body' }, geo: 'body', at: [0, 0.32, 0], kids: [{ muzzle: true, at: [0.65, -0.05, 0] }] },
        { geo: 'leg', at: [0.18, 0.31, 0.1], anim: { k: 'gait', axis: 'z', amp: 0.75, phase: 0, carry: true } },
        { geo: 'leg', at: [0.18, 0.31, -0.1], anim: { k: 'gait', axis: 'z', amp: 0.75, phase: Math.PI, carry: true } },
        { geo: 'leg', at: [-0.22, 0.31, 0.11], anim: { k: 'gait', axis: 'z', amp: 0.75, phase: Math.PI, carry: true } },
        { geo: 'leg', at: [-0.22, 0.31, -0.11], anim: { k: 'gait', axis: 'z', amp: 0.75, phase: 0, carry: true } },
      ],
    },
  };
}

/**
 * The Brute (R3D-37): a hulking, hunched Vrax bruiser, an original design. A heavy torso under a team-coloured armoured
 * back with a hump of bone spikes, a low tusked head between massive shoulders and two long, heavy arms; it walks upright
 * on two thick legs. Every limb is a chain of rig nodes (shoulder, elbow, wrist; hip, knee, ankle) with a rounded knuckle at
 * each joint that the segments sink into, so it bends without ever coming apart (AIM-4). The legs hang from a hips node and
 * the torso sits on it, so the claw blow twists the torso over legs that stay planted and attached.
 */
/** Brute joints, each in the frame of the limb above it: elbow and wrist from the shoulder, knee and ankle from the hip. */
const BRUTE_SHOULDER: V3 = [0.2, 0.14, 0.31];
const BRUTE_ELBOW: V3 = [0.07, -0.26, 0];
const BRUTE_WRIST: V3 = [0.06, -0.25, 0];
const BRUTE_HIP: V3 = [-0.22, -0.04, 0.17];
const BRUTE_KNEE: V3 = [0.05, -0.17, 0];
const BRUTE_ANKLE: V3 = [-0.05, -0.12, 0];

function brute(): RigDef {
  /** One arm: shoulder, elbow and wrist nodes, with the blow's key angles on the striking side. */
  const arm = (side: 1 | -1, phase: number): RigNode => ({
    geo: 'uarm',
    at: [BRUTE_SHOULDER[0], BRUTE_SHOULDER[1], BRUTE_SHOULDER[2] * side],
    anim: { k: 'limb', axis: 'z', swing: 0.4, phase, side, wind: 1.9, hit: 0.75 },
    kids: [
      {
        geo: 'farm',
        at: BRUTE_ELBOW,
        anim: { k: 'limb', axis: 'z', swing: 0, phase, flex: 0.5, lag: Math.PI / 2, side, wind: 1.5, hit: 0.15 },
        kids: [{ geo: 'paw', at: [BRUTE_WRIST[0], BRUTE_WRIST[1] - 0.04, 0], anim: { k: 'limb', axis: 'z', swing: 0, phase, flex: 0.25, lag: Math.PI / 2, side, wind: 0.2, hit: -0.3 } }],
      },
    ],
  });
  /** One leg: hip, knee and ankle nodes; the knee folds back and the foot tips up as the leg swings forward. */
  const leg = (side: 1 | -1, phase: number): RigNode => ({
    geo: 'thigh',
    at: [BRUTE_HIP[0], BRUTE_HIP[1], BRUTE_HIP[2] * side],
    anim: { k: 'limb', axis: 'z', swing: 0.32, phase },
    kids: [
      {
        geo: 'shin',
        at: BRUTE_KNEE,
        anim: { k: 'limb', axis: 'z', swing: 0, phase, flex: -0.8, lag: Math.PI / 2 },
        kids: [{ geo: 'paw', at: BRUTE_ANKLE, anim: { k: 'limb', axis: 'z', swing: -0.15, phase, flex: 0.35, lag: Math.PI / 2 } }],
      },
    ],
  });
  return {
    move: 'walker',
    organic: true,
    stride: 0.75,
    turn: 5,
    radius: 0.8,
    height: 0.95,
    weapon: 'claw',
    shapes: {
      // Upper arm: a heavy strut from the shoulder sinking into the elbow knuckle, under a team-coloured shoulder plate.
      uarm: () => {
        const s = shape();
        s.strut([0, 0, 0], [BRUTE_ELBOW[0] * 0.9, BRUTE_ELBOW[1] * 0.9, 0], 0.1, CHITIN, { r2: 0.085, seg: 6 });
        s.ball(0.088, CHITIN2, { at: BRUTE_ELBOW, seg: 7, shadow: false });
        s.ball(0.15, CHITIN2, { seg: 8 }); // shoulder knuckle, concentric with the arm's turning point
        s.cyl(0.152, 0.1, 'team', { rot: [Math.PI / 2, 0, 0], seg: 10, shadow: false }); // a team-coloured shoulder plate, turning with the arm about its own axis // pauldron
        return s;
      },
      farm: () => {
        const s = shape();
        s.strut([BRUTE_WRIST[0] * 0.1, BRUTE_WRIST[1] * 0.1, 0], [BRUTE_WRIST[0] * 0.9, BRUTE_WRIST[1] * 0.9, 0], 0.082, CHITIN2, { r2: 0.07, seg: 6 });
        s.ball(0.076, CHITIN, { at: BRUTE_WRIST, seg: 7, shadow: false });
        return s;
      },
      thigh: () => {
        const s = shape();
        s.ball(0.09, CHITIN2, { seg: 8, shadow: false }); // the hip knuckle, turning about its own centre
        s.strut([0, 0, 0], BRUTE_KNEE, 0.085, CHITIN, { r2: 0.077, seg: 6 });
        s.ball(0.085, CHITIN2, { at: BRUTE_KNEE, seg: 7, shadow: false });
        return s;
      },
      shin: () => {
        const s = shape();
        s.strut([0, 0, 0], BRUTE_ANKLE, 0.07, CHITIN2, { r2: 0.056, seg: 6 });
        s.ball(0.058, CHITIN, { at: BRUTE_ANKLE, seg: 7, shadow: false });
        return s;
      },
      // A broad, three-clawed paw: the fist on each arm and the foot on each leg are this one shape (one draw call, R3D-13).
      paw: () => {
        const s = shape();
        s.ball(0.075, BELLY, { at: [0.06, -0.0085, 0], scale: [1.7, 0.65, 1.2], seg: 8 });
        for (const z of [-0.05, 0, 0.05]) s.cone(0.018, 0.08, BONE, { at: [0.17, -0.04, z], rot: [0, 0, -Math.PI / 2], seg: 5, shadow: false });
        return s;
      },
      body: () => {
        const s = shape();
        // A belly ball centred on the torso's own turning point, so the torso can turn and lean over the hips without ever
        // cutting into them, and reaching down to the hip knuckles of the thighs.
        s.ball(0.26, BELLY, { seg: 10 });
        s.ball(0.32, CHITIN, { at: [0, 0, 0], scale: [1.05, 0.8, 0.95], seg: 12, cut: 0.525 }); // torso, its underside left to the belly ball
        s.ball(0.32, 'teamDark', { at: [-0.04, 0.03, 0], scale: [1.0, 0.8, 0.82], seg: 10, cut: 0.38, shadow: false }); // back armour
        for (let i = 0; i < 4; i++) s.cone(0.05, 0.2 - i * 0.025, BONE, { at: [0.08 - i * 0.12, 0.28 - i * 0.02, 0], rot: [0, 0, 0.5], seg: 6, shadow: false }); // hump spikes
        for (const z of [0.18, -0.18]) s.cone(0.04, 0.16, BONE, { at: [0.06, 0.2, z], rot: [z > 0 ? 0.7 : -0.7, 0, 0.2], seg: 6, shadow: false });
                s.ball(0.12, CHITIN2, { at: [0.3, -0.06, 0], scale: [1.2, 0.85, 1], seg: 10 }); // head, low between the shoulders
        for (const z of [0.07, -0.07]) {
          s.cone(0.03, 0.18, BONE, { at: [0.42, -0.08, z], rot: [z > 0 ? 0.6 : -0.6, 0, -1.4], seg: 6, shadow: false }); // tusks
          s.ball(0.02, GREEN, { at: [0.42, -0.0, z * 0.6], seg: 6, glow: true });
        }
        // Glowing veins along the flanks.
        for (const z of [0.29, -0.29]) for (let i = 0; i < 3; i++) s.tube(0.012, 0.22, GREEN, { at: [-0.1 + i * 0.1, -0.05 + i * 0.03, z * (0.95 - i * 0.05)], rot: [0, 0, 0.5 - i * 0.3], glow: true, seg: 5 });
        return s;
      },
    },
    root: {
      kids: [
        {
          // The hips carry the legs and the torso; they ignore the lunge, so the legs stay put in a blow.
          anim: { k: 'body', still: true },
          at: [0, 0.38, 0],
          kids: [
            leg(1, Math.PI),
            leg(-1, 0),
            {
              // The torso twists and leans into each claw blow; the arms hang from it, swinging against the legs.
              anim: { k: 'torso', twist: 0.2, lean: 0.11, windTwist: -0.1, windLean: 0 },
              geo: 'body',
              at: [0, 0.12, 0],
              kids: [arm(1, 0), arm(-1, Math.PI), { muzzle: true, at: [0.5, -0.4, 0] }],
            },
          ],
        },
      ],
    },
  };
}

function lobber(): RigDef {
  return {
    move: 'walker',
    organic: true,
    stride: 0.55,
    turn: 4,
    radius: 0.8,
    height: 0.8,
    weapon: 'acidBig',
    shapes: {
      legR: () => insectLeg(1, 0.44, 0.27, 0.17, 0.045, CHITIN),
      legL: () => insectLeg(-1, 0.44, 0.27, 0.17, 0.045, CHITIN),
      body: () => {
        const s = shape();
        s.ball(0.3, CHITIN, { at: [0, 0, 0], scale: [1.5, 0.6, 1.05], seg: 14 }); // carapace
        s.ball(0.3, 'teamDark', { at: [0, 0.02, 0], scale: [1.45, 0.58, 0.95], seg: 14, cut: 0.4 });
        for (const z of [0.2, -0.2]) s.ball(0.05, 'team', { at: [0.18, 0.12, z], scale: [2.4, 0.5, 0.8], seg: 8 }); // team blazes
        s.ball(0.12, CHITIN2, { at: [0.44, -0.02, 0], scale: [1.1, 0.8, 1], seg: 10 }); // head
        for (const z of [0.05, -0.05]) s.ball(0.02, GREEN, { at: [0.54, 0.02, z], seg: 6, glow: true });
        // The acid sac swells on the back, ribbed with bone.
        s.lathe([[0.0, 0], [0.2, 0.04], [0.26, 0.16], [0.22, 0.3], [0.1, 0.38], [0.0, 0.4]], SAC, { at: [-0.12, 0.12, 0], seg: 14 });
        for (let i = 0; i < 3; i++) s.ring(0.235 - Math.abs(i - 1) * 0.035, 0.012, ACID, { at: [-0.12, 0.2 + i * 0.08, 0], seg: 16, glow: true });
        for (let i = 0; i < 4; i++) {
          const a = (i / 4) * Math.PI * 2;
          s.box(0.03, 0.34, 0.03, BONE, { at: [-0.12 + Math.cos(a) * 0.2, 0.3, Math.sin(a) * 0.2], rot: [Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5], bevel: 0.3 });
        }
        return s;
      },
      barrel: () => {
        const s = shape();
        s.tube(0.07, 0.26, CHITIN2, { at: [0.08, 0, 0], r2: 0.1, seg: 10 }); // spout
        s.ring(0.065, 0.02, BONE, { at: [0.2, 0, 0], rot: [0, 0, Math.PI / 2], seg: 12 });
        s.cyl(0.05, 0.02, ACID, { at: [0.215, 0, 0], rot: [0, 0, Math.PI / 2], seg: 10, glow: true });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'body',
          at: [0, 0.3, 0],
          kids: [
            ...sixLegs([0.25, 0.0, -0.25], -0.03, 0.18, 0.3, 0.06),
            { geo: 'barrel', at: [0.0, 0.5, 0], rot: [0, 0, 1.05], anim: { k: 'barrel', recoil: 0.09 }, kids: [{ muzzle: true, at: [0.26, 0, 0] }] },
          ],
        },
      ],
    },
  };
}

/** How high the Glare Skimmer's hull floats: the underside's lowest point above the ground, tiles (SKM-4). */
export const SKIMMER_HOVER = 0.3;
/** The lance's swivel on the hull's back, hull frame (SKM-4). */
export const LANCE_MOUNT: V3 = [-0.06, 0.25, 0];
/** How high the lance's axis lies above its swivel, tiles: just over the carapace, clear of it as it turns all round (AIM-2). */
export const LANCE_AXIS = 0.09;
/** How far the lance pitches toward its target, radians: a little down, a little more up, never into the hull (SKM-4, AIM-2). */
export const LANCE_PITCH = { lo: -0.03, hi: 0.16 } as const;
/** The lance's tip, where the beam leaves, along its axis from the pivot, tiles (SKM-4). */
export const LANCE_TIP = 0.86;
/** The lance's ribs: an older, darker bone than its shaft, so it reads as one long barrel rather than a striped pole. */
const LANCE_RIB = 0xa39274;

/**
 * The Glare Skimmer (SKM-4): a Vrax hover tank, an original design. A long, flattened, organic hull like a ray's body
 * floats about 0.3 tiles above the ground (its shadow lies apart from it on the ground), its underside glowing with the
 * acid that holds it up; team-coloured carapace over the back, finned flanks, a blunt head with glowing eyes and a bone
 * tail. A fleshy collar on its back carries the lance like a gun barrel: a long, tapering bone emitter lying forward along
 * the back and out past the head, ribbed with chitin, fed by glowing veins from a sac at its breech under a team-coloured
 * hood, and ending in two bone prongs round a glowing core. It swivels all round to its target and pitches a little
 * toward it as the hull skims on, and fires a held beam from the tip.
 */
function skimmer(): RigDef {
  return {
    move: 'hover',
    organic: true,
    turn: 5,
    radius: 0.66,
    height: 0.62,
    weapon: 'lance',
    shapes: {
      hull: () => {
        const s = shape();
        s.ball(0.3, CHITIN, { at: [0, 0.13, 0], scale: [1.9, 0.42, 1.1], seg: 16 }); // the flattened hull
        s.ball(0.3, 'team', { at: [0, 0.145, 0], scale: [1.8, 0.42, 1.0], seg: 14, cut: 0.42 }); // carapace
        s.ball(0.3, 'teamDark', { at: [-0.05, 0.16, 0], scale: [1.2, 0.36, 0.6], seg: 12, cut: 0.4 }); // spine ridge
        // The glowing underside that holds it up, ringed with vents.
        s.ball(0.26, GREEN, { at: [0, 0.036, 0], scale: [1.7, 0.12, 0.9], seg: 14, glow: true });
        s.ring(0.2, 0.012, ACID, { at: [0.02, 0.03, 0], scale: [1.6, 1, 1], seg: 16, glow: true });
        for (const z of [0.31, -0.31]) {
          s.ball(0.1, CHITIN2, { at: [-0.06, 0.11, z], scale: [2.4, 0.35, 0.9], seg: 10 }); // flank fins
          s.ball(0.02, ACID, { at: [-0.06, 0.08, z * 1.08], scale: [5, 1, 1], seg: 6, glow: true });
        }
        s.ball(0.13, CHITIN2, { at: [0.5, 0.11, 0], scale: [1.3, 0.7, 1.1], seg: 10 }); // head
        for (const z of [0.065, -0.065]) s.ball(0.02, GREEN, { at: [0.62, 0.14, z], seg: 6, glow: true }); // eyes
        s.cone(0.05, 0.22, BONE, { at: [-0.66, 0.13, 0], rot: [0, 0, Math.PI / 2], seg: 6 }); // tail spike
        for (const z of [0.12, -0.12]) s.cone(0.025, 0.12, BONE, { at: [0.36, 0.2, z], rot: [0, 0, -1.2], seg: 5 }); // brow horns
        return s;
      },
      // The fleshy collar the lance swivels on, low on the carapace.
      mount: () => {
        const s = shape();
        s.ball(0.12, CHITIN2, { scale: [1.3, 0.45, 1.1], seg: 12 });
        s.ring(0.105, 0.012, ACID, { at: [0, 0.03, 0], scale: [1.2, 1, 1], seg: 14, glow: true });
        return s;
      },
      // The lance, along +X from its pivot: the breech sac under its hood, the ribbed barrel with its veins, the pronged tip.
      lance: () => {
        const s = shape();
        s.ball(0.068, SAC, { at: [-0.05, 0, 0], scale: [1.35, 0.85, 0.95], seg: 10 }); // the feeding sac at the breech
        s.ball(0.075, 'team', { at: [-0.03, 0.005, 0], scale: [1.7, 0.85, 1.05], seg: 12, cut: 0.5 }); // its hood
        s.tube(0.05, 0.72, BONE, { at: [0.38, 0, 0], r2: 0.03, seg: 10 }); // the barrel, tapering forward
        // Ribs of darker bone round it, smaller toward the tip, and a glowing vein along each side.
        for (const [x, r] of [[0.2, 0.055], [0.4, 0.05], [0.6, 0.044]] as const) s.tube(r, 0.03, LANCE_RIB, { at: [x, 0, 0], seg: 10, shadow: false });
        for (const z of [0.041, -0.041]) s.tube(0.008, 0.56, ACID, { at: [0.36, 0.006, z], r2: 0.006, seg: 5, glow: true, shadow: false });
        // The emitter head: a chitin bulb, two bone prongs reaching forward and a glowing core between them.
        s.ball(0.045, CHITIN2, { at: [0.74, 0, 0], scale: [1.4, 0.9, 1.05], seg: 10 });
        for (const z of [1, -1]) s.cone(0.016, 0.13, BONE, { at: [0.81, 0, z * 0.032], rot: [z * 0.18, 0, -Math.PI / 2], seg: 5 });
        s.ball(0.03, GREEN, { at: [0.8, 0, 0], seg: 8, glow: true });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          at: [0, SKIMMER_HOVER, 0],
          kids: [
            { geo: 'hull' },
            {
              geo: 'mount',
              at: LANCE_MOUNT,
              anim: { k: 'turret' },
              kids: [{ geo: 'lance', at: [0, LANCE_AXIS, 0], anim: { k: 'aim', ...LANCE_PITCH }, kids: [{ muzzle: true, at: [LANCE_TIP, 0, 0] }] }],
            },
          ],
        },
      ],
    },
  };
}

/** Where the gorger's head hinges on its body, and how far it nods to disgorge, radians: a small nod, the body stays level (R3D-22, R3D-31). */
export const GORGER_NECK = 0.4;
export const GORGER_BOW = 0.28;

/** Swollen chitin segments along the gorger's back, [x, radius] each, with team plates on top. */
function gorgerSegments(s: Shape, seg: readonly (readonly [number, number])[]): Shape {
  for (const [x, r] of seg) {
    s.ball(r, CHITIN, { at: [x, 0, 0], scale: [1, 0.78, 1], seg: 12 });
    s.ball(r * 0.98, 'teamDark', { at: [x, 0.02, 0], scale: [0.85, 0.76, 0.85], seg: 12, cut: 0.35 });
    s.ball(r * 0.25, 'team', { at: [x, r * 0.76, 0], scale: [1.6, 0.4, 1], seg: 8 });
  }
  return s;
}

/** Shard finish for the gorger's claw rakes: darker and glossier than the chitin, a blue-violet gunmetal that still sits in its family. */
const SHARD = 0x2e3156;
const SHARD2 = 0x3a4670;
/** The lustrous facet on a rake's upper face. */
const SHARD_LUST = 0x6a7fb0;
/** The colour between chitin and shard, worn at the wrist where the two blend. */
const SHARD_JOINT = 0x3b2b55;
/** Faint crystal-teal edge light on the rakes; deliberately dim. */
const SHARD_GLOW = 0x22918a;

/** A claw's upper limb or forearm: a thick tapered chitin link along +X, with a jointed knob at the far end (the same language as `insectLeg`). */
function clawLink(len: number, r: number, color: number, knob: number): Shape {
  const s = shape();
  s.ball(r * 1.15, color, { seg: 6 });
  s.strut([0, 0, 0], [len, 0, 0], r, color, { r2: r * 0.72 });
  s.ball(r * 0.95, knob, { at: [len, 0, 0], seg: 6 });
  return s;
}

/** The end of a claw: a broad, flat, faceted rake of three shard tines fanned sideways, in three tones, with dim teal edge lights. Points along +X. */
function clawBlade(): Shape {
  const s = shape();
  const k = CLAW_SCALE;
  s.ball(0.07 * k, SHARD_JOINT, { at: [0.03 * k, 0, 0], scale: [1.2, 0.9, 1.1], seg: 6 });
  s.ball(0.085 * k, SHARD, { at: [0.11 * k, 0, 0], scale: [1.3, 0.55, 2.0], seg: 5 });
  for (const [yaw, len0, w0] of [[0, 0.38, 0.075], [0.42, 0.3, 0.065], [-0.42, 0.3, 0.065]] as const) {
    const len = len0 * k;
    const w = w0 * k;
    const cx = (0.1 + len0 / 2 * Math.cos(yaw)) * k;
    const cz = ((len0 / 2) * Math.sin(yaw) + yaw * 0.12) * k;
    const rot: [number, number, number] = [0, -yaw, -Math.PI / 2];
    // Wide, flat, four-sided: a dark body, a lustrous plate on the upper face, and a keel below.
    s.cone(w, len, yaw === 0 ? SHARD : SHARD2, { at: [cx, 0, cz], rot, scale: [1, 1, 0.4], seg: 4 });
    s.cone(w * 0.8, len * 0.92, SHARD_LUST, { at: [cx, 0.022 * k, cz], rot, scale: [1, 1, 0.3], seg: 4 });
    s.strut([0.14 * k, 0.012 * k, cz * 0.4], [(0.1 + len0 * 0.9 * Math.cos(yaw)) * k, 0.012 * k, ((len0 * 0.9) * Math.sin(yaw) + yaw * 0.12) * k], 0.0075 * k, SHARD_GLOW, { r2: 0.004 * k, seg: 4, glow: true });
  }
  return s;
}

/** Where a claw is rooted on the body: just behind the head, on the flank. */
export const CLAW_ROOT_X = 0.44;
export const CLAW_ROOT_Z = 0.2;
const CLAW_SWEEP = -1.2;
/** Start of the scoop: the limb points out to the side and a little back (rad from forward); it swings through CLAW_ARC to end pointing forward beside the mouth. */
const CLAW_OUT = 1.55;
const CLAW_ARC = 1.58;
/** The shoulder lowers by CLAW_LOWER and the elbow opens by CLAW_OPEN over the inward stroke; the dip trails the yaw by CLAW_DIP_LEAD rad so the rake is lowest as it closes. */
const CLAW_LOWER = 0.35;
const CLAW_OPEN = 0.12;
const CLAW_DIP_LEAD = Math.PI / 4;
const CLAW_RATE = 7.4;
/** The claws are drawn at this fraction of their first size. */
const CLAW_SCALE = 0.78;
const CLAW_UPPER = 0.23 * CLAW_SCALE;
const CLAW_FORE = 0.23 * CLAW_SCALE;

/**
 * One feeding claw (R3D-31): the gorger's front limb evolved to gather shards. Local X runs along the limb, so the root's
 * yaw points it sideways (+Z for `side` +1, -Z for -1). It stays on its own side of the body: held up and folded against
 * the flank at rest; feeding, it sweeps in from the side toward the mouth, a small dip
 * putting the rake on the crystals, then swings back out. The yaw only swings the limb fore and aft, never across the centre plane.
 */
function clawNode(side: number, phase: number): RigNode {
  const feed = (axis: 'y' | 'z', amp: number, ph: number): { k: 'feed'; axis: 'y' | 'z'; amp: number; rate: number; phase: number } => ({ k: 'feed', axis, amp, rate: CLAW_RATE, phase: ph });
  return {
    at: [CLAW_ROOT_X, -0.02, side * CLAW_ROOT_Z],
    // Out to the side and a little forward at rest; the sweep turns it further forward, in toward the mouth.
    rot: [0, -side * CLAW_OUT, 0],
    anim: feed('y', side * CLAW_ARC, phase + CLAW_SWEEP),
    kids: [
      {
        // Shoulder: the limb is held up at rest and lowered onto the crystals as it reaches.
        rot: [0, 0, 1.25],
        anim: feed('z', -CLAW_LOWER, phase + CLAW_SWEEP + CLAW_DIP_LEAD),
        kids: [
          {
            geo: 'clawUpper',
            kids: [
              {
                // Elbow: folded at rest, opens to reach.
                at: [CLAW_UPPER, 0, 0],
                rot: [0, 0, -1.95],
                anim: feed('z', CLAW_OPEN, phase + CLAW_SWEEP + CLAW_DIP_LEAD + 0.3),
                kids: [{ geo: 'clawFore', kids: [{ geo: 'clawBlade', at: [CLAW_FORE, 0, 0], rot: [0, 0, 0.6] }] }],
              },
            ],
          },
        ],
      },
    ],
  };
}

function gorger(): RigDef {
  const WAVE = 5.7;
  return {
    move: 'walker',
    organic: true,
    stride: 0.4,
    turn: 4.5,
    radius: 0.8,
    height: 0.66,
    shapes: {
      legR: () => insectLeg(1, 0.3, 0.24, 0.1, 0.04, CHITIN),
      legL: () => insectLeg(-1, 0.3, 0.24, 0.1, 0.04, CHITIN),
      // Three swollen segments, team plates on top; each is its own part so a wave can run through them (R3D-31).
      seg2: () => gorgerSegments(shape(), [[0, 0.24]]),
      seg1: () => gorgerSegments(shape(), [[0, 0.28]]),
      seg0: () => gorgerSegments(shape(), [[0, 0.2]]),
      head: () => {
        // The maw; it nods a little into a refinery's feeding maw to disgorge (R3D-22).
        const s = shape();
        s.ring(0.12, 0.035, BONE, { at: [0.6, -0.02, 0], rot: [0, 0, Math.PI / 2], seg: 12 }); // maw
        s.cyl(0.1, 0.02, FLESH, { at: [0.62, -0.02, 0], rot: [0, 0, Math.PI / 2], seg: 10 });
        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          s.cone(0.02, 0.07, BONE, { at: [0.64, -0.02 + Math.sin(a) * 0.09, Math.cos(a) * 0.09], rot: [0, 0, -Math.PI / 2], seg: 4 });
        }
        for (const z of [0.12, -0.12]) s.ball(0.022, GREEN, { at: [0.52, 0.1, z], seg: 6, glow: true });
        return s;
      },
      throat: () => {
        // A muscular collar behind the maw that pulses with each swallow.
        const s = shape();
        s.ring(0.15, 0.04, FLESH, { rot: [0, 0, Math.PI / 2], seg: 14 });
        return s;
      },
      clawUpper: () => clawLink(CLAW_UPPER, 0.056 * CLAW_SCALE, CHITIN2, CHITIN),
      clawFore: () => clawLink(CLAW_FORE, 0.052 * CLAW_SCALE, CHITIN, SHARD_JOINT),
      clawBlade,
      cargo: () => {
        const s = shape();
        s.ball(0.17, SAC, { at: [0.05, 0.2, 0], scale: [1.2, 0.7, 0.9], seg: 12 });
        s.ring(0.15, 0.014, ACID, { at: [0.05, 0.25, 0], scale: [1.2, 1, 0.9], seg: 14, glow: true });
        s.ball(0.05, ACID, { at: [0.05, 0.32, 0], seg: 8, glow: true });
        return s;
      },
    },
    root: {
      kids: [
        {
          // Level, always: it only sways slowly from side to side (R3D-31).
          anim: { k: 'body', level: true, sway: 0.05 },
          at: [0, 0.3, 0],
          kids: [
            ...sixLegs([0.35, 0.02, -0.32], -0.06, 0.16, 0.3, 0.04),
            // The belly sac swells as the gorger feeds; its segments pulse in a wave front to back as it empties.
            { geo: 'cargo', anim: { k: 'cargo', pivot: [0.05, 0.2, 0], swell: true } },
            { geo: 'seg2', at: [-0.38, 0, 0], anim: { k: 'pulse', rate: WAVE, phase: 2, wave: 0.08 } },
            { geo: 'seg1', at: [0.05, 0, 0], anim: { k: 'pulse', rate: WAVE, phase: 1, wave: 0.08 } },
            { geo: 'seg0', at: [0.4, 0, 0], anim: { k: 'pulse', rate: WAVE, phase: 0, wave: 0.08, swallow: 0.05 } },
            // Unloading, the head nods a little about its neck into the maw (R3D-22); the body never bows.
            {
              geo: 'head',
              anim: { k: 'tip', pivot: [GORGER_NECK, 0, 0], max: -GORGER_BOW },
              kids: [
                { geo: 'throat', at: [0.55, -0.02, 0], anim: { k: 'pulse', rate: 7.4, phase: -0.6, swallow: 0.28 } },
              ],
            },
            // The claws are the front limb pair, rooted on the body's flanks just behind the head, so they stay put when the head nods.
            clawNode(1, 0),
            clawNode(-1, 0.18),
          ],
        },
      ],
    },
  };
}

/**
 * Dreadstrider, the Vrax hero (HERO-2): a towering six-legged bio-walker. Its armoured carapace rides high on long,
 * jointed legs that plant far out to the sides; bone plates and spines crown its back over glowing acid vents, and an
 * underslung acid cannon on a swivelling mount sweeps beneath its head.
 */
function strider(): RigDef {
  const LEG = (side: number): Shape => insectLeg(side, 0.85, 0.86, 0.38, 0.075, CHITIN);
  return {
    move: 'walker',
    organic: true,
    stride: 0.85,
    turn: 4,
    radius: 0.95,
    height: 1.25,
    scale: 1.1,
    weapon: 'heroAcid',
    shapes: {
      legR: () => LEG(1),
      legL: () => LEG(-1),
      body: () => {
        const s = shape();
        // The carapace: a broad, layered shell with a pale belly and team-coloured blazes.
        s.ball(0.42, CHITIN, { at: [0, 0, 0], scale: [1.45, 0.55, 1.05], seg: 16 });
        s.ball(0.42, 'teamDark', { at: [0, 0.03, 0], scale: [1.38, 0.52, 0.98], seg: 16, cut: 0.4 });
        s.ball(0.38, BELLY, { at: [0, -0.06, 0], scale: [1.35, 0.4, 0.9], seg: 14 });
        for (const z of [0.3, -0.3]) s.ball(0.07, 'team', { at: [0.1, 0.16, z], scale: [3, 0.45, 0.8], seg: 8 });
        // Overlapping bone plates down the spine, each with a spike, and glowing acid vents between them.
        for (let i = 0; i < 4; i++) {
          const x = 0.36 - i * 0.24;
          s.ball(0.15, BONE, { at: [x, 0.2, 0], scale: [1.1, 0.35, 1.6], seg: 10 });
          s.cone(0.05, 0.26, BONE, { at: [x - 0.03, 0.34, 0], rot: [0, 0, 0.35], seg: 6 });
          if (i < 3) for (const z of [0.12, -0.12]) s.ball(0.035, ACID, { at: [x - 0.12, 0.2, z], seg: 6, glow: true });
        }
        // The head: low and armoured, with a ring of glowing eyes and mandibles.
        s.ball(0.17, CHITIN2, { at: [0.62, -0.06, 0], scale: [1.2, 0.8, 1.1], seg: 12 });
        for (const z of [0.07, 0.03, -0.03, -0.07]) s.ball(0.022, GREEN, { at: [0.78, -0.02 + Math.abs(z) * 0.4, z], seg: 6, glow: true });
        for (const z of [0.08, -0.08]) s.cone(0.03, 0.16, BONE, { at: [0.8, -0.16, z], rot: [0, 0, -2.2], seg: 6 });
        // A sac of acid under the tail.
        s.ball(0.16, SAC, { at: [-0.6, -0.08, 0], scale: [1.2, 0.9, 1], seg: 12 });
        s.ring(0.13, 0.012, ACID, { at: [-0.6, -0.04, 0], rot: [0, 0, Math.PI / 2], seg: 14, glow: true });
        return s;
      },
      turret: () => {
        // The cannon's mount: a fleshy swivel under the chest.
        const s = shape();
        s.ball(0.12, FLESH, { scale: [1.2, 0.8, 1.2], seg: 10 });
        s.ring(0.12, 0.015, BONE, { seg: 14 });
        return s;
      },
      barrel: () => {
        const s = shape();
        s.tube(0.07, 0.42, CHITIN2, { at: [0.2, 0, 0], r2: 0.09, seg: 10 });
        for (let i = 0; i < 3; i++) s.ring(0.085 - i * 0.006, 0.014, BONE, { at: [0.08 + i * 0.12, 0, 0], rot: [0, 0, Math.PI / 2], seg: 12 });
        s.cyl(0.06, 0.02, ACID, { at: [0.415, 0, 0], rot: [0, 0, Math.PI / 2], seg: 10, glow: true });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          geo: 'body',
          at: [0, 0.885, 0], // feet on the ground, not in it
          kids: [
            // Hips at the shell's rim, spaced so neighbouring legs never cross; a short swing and a matching stride (AIM-2).
            ...sixLegs([0.48, 0.0, -0.48], -0.02, [0.3, 0.46, 0.3], 0.22, 0.12),
            {
              // A swivel under the head: the Dreadstrider turns its whole body to its target, so the cannon only finishes
              // the aim and never swings back through its own legs (AIM-2).
              anim: { k: 'turret', max: 0.5 },
              at: [0.42, -0.22, 0],
              geo: 'turret',
              kids: [{ geo: 'barrel', at: [0.05, -0.02, 0], rot: [0, 0, -0.12], anim: { k: 'barrel', recoil: 0.08 }, kids: [{ muzzle: true, at: [0.44, 0, 0] }] }],
            },
          ],
        },
      ],
    },
  };
}

// ---------------------------------------------------------------- Walkers (WLK-8, WLK-9)

/** The Sentinel's model scale, its hips' height (and its body's) and how far out they sit, model units (WLK-8). */
export const SENTINEL_SCALE = 1.45;
export const SENTINEL_HIP_Y = 0.48;
const SENTINEL_HIP_Z = 0.17;
/** The Sentinel's leg joints in the leg's plane, the knee from the hip and the ankle from the knee, and its soles below the ankles. */
const SENTINEL_KNEE = [-0.19, -0.2] as const;
const SENTINEL_ANKLE = [0.21, -0.235] as const;
const SENTINEL_KNEE3: V3 = [...SENTINEL_KNEE, 0];
const SENTINEL_ANKLE3: V3 = [...SENTINEL_ANKLE, 0];
const SENTINEL_SOLE = 0.045;
/** Tiles per full gait cycle (two steps): a long stride for its height, so the walk reads heavy rather than busy. */
export const SENTINEL_STRIDE = 1.86;
/** Where the rail cannon pivots on the torso's right side, torso frame, and how far it pitches toward a target, radians (AIM-2). */
export const SENTINEL_GUN: V3 = [0, 0.2, 0.235];
export const SENTINEL_PITCH = { lo: -0.05, hi: 0.14 } as const;
/** The cannon's muzzle, along it from the pivot, and the coils along the barrel (WLK-10: they light up as it charges). */
export const SENTINEL_MUZZLE = 0.62;
export const SENTINEL_COILS: readonly number[] = [0.14, 0.24, 0.34, 0.44];
/** The rail coils' blue-white glow. */
const RAIL_COIL = 0xa8ecff;

/** One of the Sentinel's legs on side `side`, stepping at gait phase `phase`: the Paladin's planted-foot walk (HERO-6) on two legs. */
function sentinelLeg(side: 1 | -1, phase: number): RigNode {
  return {
    geo: 'thigh',
    at: [0, SENTINEL_HIP_Y, side * SENTINEL_HIP_Z],
    anim: { k: 'step', carry: true, phase, fore: -0.02, reach: SENTINEL_STRIDE / (4 * SENTINEL_SCALE), lift: 0.08, knee: SENTINEL_KNEE, ankle: SENTINEL_ANKLE, sole: SENTINEL_SOLE },
    kids: [{ geo: 'shin', at: SENTINEL_KNEE3, kids: [{ geo: 'foot', at: SENTINEL_ANKLE3 }] }],
  };
}

/**
 * The Sentinel (WLK-8): the Aegis walker, an original design in the grounded science fiction of the other Aegis vehicles
 * (R3D-35). Two reverse-jointed legs (thigh, shin and a broad armoured foot) plant their feet and stride under a compact
 * hip block; on it a boxy armoured torso with a sloped, team-plated chest, a low sensor head with a cyan visor and a sealed
 * power pack swivels all round, as a tank's turret does, while the legs keep to their path (WLK-5). A long rail cannon rides
 * on the torso's right side: two rails through four glowing coils, a breech with its capacitor; it pitches a little toward
 * its target, clear of the body (AIM-2). Taller than a Bulwark Tank, clearly smaller than the Paladin.
 */
function sentinel(): RigDef {
  return {
    move: 'walker',
    torso: true,
    stride: SENTINEL_STRIDE,
    // Two feet, right then left (WLK-8): the hull dips a little while a foot swings and leans over the planted one.
    walk: { bob: 0.012, sway: 0.02, blend: 3.5, feet: [[Math.PI / 2, 0], [-Math.PI / 2, Math.PI]], duty: 0.5 },
    // The body turns slower than a tank's hull, for weight (WLK-5).
    turn: 3,
    radius: 0.9,
    height: 0.88,
    scale: SENTINEL_SCALE,
    weapon: 'rail',
    coils: SENTINEL_COILS.map((x) => SENTINEL_MUZZLE - x),
    thrown: ['cannon', 'shin', 'foot'],
    shapes: {
      // The hip block the legs hang from and the torso turns on.
      hull: () => {
        const s = shape();
        s.box(0.22, 0.13, 0.2, STEEL2, { bevel: 0.2 });
        s.box(0.06, 0.09, 0.16, GUN, { at: [0.12, -0.01, 0], bevel: 0.25 }); // front guard
        s.box(0.05, 0.09, 0.16, GUN, { at: [-0.12, -0.01, 0], bevel: 0.25 }); // rear guard
        s.box(0.012, 0.02, 0.1, CYAN, { at: [0.15, 0.01, 0], glow: true, bevel: 0 }); // status light
        return s;
      },
      // A reverse-jointed leg (WLK-8), as the Paladin's (HERO-6): a thigh back and down from the hip to the knee, a shin
      // forward and down to the ankle, and a foot that stays level. The hip hub is coaxial with the joint, so it turns in place.
      thigh: () => {
        const s = shape();
        s.cyl(0.06, 0.14, GUN, { rot: [Math.PI / 2, 0, 0], seg: 14 }); // hip hub, reaching in to the hip block
        s.strut([0, 0, 0], SENTINEL_KNEE3, 0.05, STEEL, { r2: 0.042 });
        s.box(0.2, 0.14, 0.11, 'team', { at: [-0.1, -0.105, 0], rot: [0, 0, 0.81], bevel: 0.2 });
        s.cyl(0.048, 0.12, GUN, { at: SENTINEL_KNEE3, rot: [Math.PI / 2, 0, 0], seg: 12 });
        return s;
      },
      shin: () => {
        const s = shape();
        s.strut([0, 0, 0], SENTINEL_ANKLE3, 0.042, STEEL, { r2: 0.034 });
        s.box(0.1, 0.17, 0.09, STEEL2, { at: [0.11, -0.12, 0], rot: [0, 0, 0.73], bevel: 0.2 }); // shin guard
        s.tube(0.02, 0.24, GUN, { at: [0.09, -0.12, 0.06], rot: [0, 0, 0.84] }); // actuator
        s.box(0.012, 0.03, 0.012, CYAN, { at: [0.15, -0.155, 0.05], glow: true, bevel: 0 });
        return s;
      },
      foot: () => {
        // From the ankle: the sole lies SENTINEL_SOLE below it; a broad plate with a toe and a heel spur.
        const s = shape();
        s.cyl(0.045, 0.1, GUN, { rot: [Math.PI / 2, 0, 0], seg: 10 });
        s.box(0.26, 0.05, 0.15, STEEL2, { at: [0.03, -0.02, 0], bevel: 0.2 });
        s.box(0.08, 0.045, 0.17, GUN, { at: [0.15, -0.0225, 0], bevel: 0.2 });
        s.box(0.07, 0.045, 0.11, GUN, { at: [-0.11, -0.0225, 0], bevel: 0.2 });
        return s;
      },
      torso: () => {
        const s = shape();
        s.cyl(0.075, 0.05, GUN, { at: [0, 0.025, 0], seg: 14 }); // the swivel ring on the hip block
        // A boxy armoured torso with a sloped chest, team plates over the chest and shoulders.
        s.slab([[-0.15, 0.05], [0.11, 0.05], [0.17, 0.13], [0.14, 0.27], [-0.12, 0.28], [-0.17, 0.17]], 0.28, STEEL, { bevel: 0.025 });
        s.box(0.02, 0.11, 0.22, 'team', { at: [0.162, 0.2, 0], rot: [0, 0, 0.21], bevel: 0.2 });
        for (const z of [0.1, -0.1]) s.box(0.2, 0.03, 0.07, 'team', { at: [-0.01, 0.285, z], bevel: 0.25 });
        s.box(0.18, 0.1, 0.012, 'team', { at: [-0.01, 0.17, -0.146], bevel: 0 }); // left flank panel
        s.box(0.012, 0.018, 0.16, CYAN, { at: [0.168, 0.11, 0], glow: true, bevel: 0 }); // chest vent light
        // A low sensor head with a cyan visor, a sensor dome and an antenna.
        s.box(0.13, 0.075, 0.13, STEEL2, { at: [0.03, 0.315, -0.03], bevel: 0.25 });
        s.box(0.012, 0.022, 0.1, CYAN, { at: [0.097, 0.32, -0.03], glow: true, bevel: 0 });
        s.ball(0.028, DARK, { at: [-0.01, 0.352, -0.06], seg: 8, cut: 0.55 });
        s.cyl(0.005, 0.14, DARK, { at: [-0.05, 0.42, -0.08], seg: 4 });
        // A sealed power pack on the back with vent slats and a cyan core light.
        s.box(0.07, 0.16, 0.2, STEEL2, { at: [-0.19, 0.17, 0], bevel: 0.2 });
        for (let i = 0; i < 3; i++) s.box(0.012, 0.012, 0.16, GUN, { at: [-0.228, 0.12 + i * 0.04, 0], bevel: 0 });
        s.box(0.012, 0.02, 0.06, CYAN, { at: [-0.228, 0.235, 0], glow: true, bevel: 0 });
        // A countermeasure box on the left shoulder; the cannon's bracket on the right.
        s.box(0.12, 0.08, 0.05, STEEL2, { at: [-0.02, 0.22, -0.165], bevel: 0.2 });
        s.box(0.1, 0.09, 0.05, GUN, { at: [0, 0.2, 0.16], bevel: 0.2 });
        return s;
      },
      // The rail cannon, along +X from its trunnion: breech and capacitor, two rails through glowing coils, a muzzle block.
      cannon: () => {
        const s = shape();
        s.cyl(0.028, 0.05, GUN, { at: [0, 0, -0.045], rot: [Math.PI / 2, 0, 0], seg: 10 }); // trunnion into the bracket
        s.box(0.2, 0.085, 0.085, GUN, { at: [-0.03, 0, 0], bevel: 0.2 });
        s.box(0.06, 0.092, 0.092, 'team', { at: [-0.075, 0, 0], bevel: 0.2 });
        s.box(0.12, 0.03, 0.05, STEEL2, { at: [-0.04, 0.055, 0], bevel: 0.2 }); // capacitor
        s.box(0.02, 0.012, 0.03, CYAN, { at: [0.025, 0.072, 0], glow: true, bevel: 0 });
        for (const y of [0.026, -0.026]) s.box(0.5, 0.022, 0.05, STEEL, { at: [0.32, y, 0], bevel: 0.2 }); // the rails
        s.tube(0.016, 0.5, DARK, { at: [0.32, 0, 0], seg: 8, shadow: false });
        for (const x of SENTINEL_COILS) s.ring(0.042, 0.011, RAIL_COIL, { at: [x, 0, 0], rot: [0, 0, Math.PI / 2], seg: 14, glow: true });
        s.box(0.05, 0.075, 0.065, GUN, { at: [0.585, 0, 0], bevel: 0.2 });
        s.box(0.006, 0.03, 0.03, RAIL_COIL, { at: [0.612, 0, 0], glow: true, bevel: 0 });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          at: [0, SENTINEL_HIP_Y, 0],
          geo: 'hull',
          kids: [
            {
              // The torso turns all round on the hip block (WLK-5), its underside well clear of the hip hubs.
              geo: 'torso',
              at: [0, 0.065, 0],
              anim: { k: 'turret' },
              kids: [{ geo: 'cannon', at: SENTINEL_GUN, anim: { k: 'aim', ...SENTINEL_PITCH }, kids: [{ muzzle: true, at: [SENTINEL_MUZZLE, 0, 0] }] }],
            },
          ],
        },
        // Hung from the ground, not the hip block, so the feet plant while the body bobs and sways above them (HERO-6).
        sentinelLeg(1, 0),
        sentinelLeg(-1, Math.PI),
      ],
    },
  };
}

/** The Thresher's model scale, its hips' height (and its body's) and how far out from the middle they sit, model units (WLK-9). */
export const THRESHER_SCALE = 1;
export const THRESHER_HIP_Y = 1.0;
const THRESHER_HIP_R = 0.24;
/**
 * Where each foot rests from the body's middle (a compact stance, a little over the unit's half-tile body radius), and
 * its leg bones: a thigh down and out to a modest knee, and a long, near-upright shin (WLK-9).
 */
export const THRESHER_FOOT_R = 0.58;
const THRESHER_THIGH = 0.44;
const THRESHER_SHIN = 0.88;
/** The three legs, a third of a circle apart (radians from ahead, toward +Z): two forward, one behind; each swings in turn. */
export const THRESHER_LEGS: readonly (readonly [number, number])[] = [
  [Math.PI / 3, 0],
  [-Math.PI / 3, (Math.PI * 2) / 3],
  [Math.PI, (Math.PI * 4) / 3],
];
/** Each foot is planted two thirds of the cycle, so only one is ever in the air (WLK-9). */
export const THRESHER_DUTY = 2 / 3;
/** Tiles per full gait cycle (each leg steps once): each foot steps 0.9 tiles, in proportion to its long legs. */
export const THRESHER_STRIDE = 1.35;
/**
 * The spine's mount under the belly (body frame), the spine's pivot hung below it on a fleshy stalk, and how far it
 * pitches, radians (AIM-2). It hangs low between the legs, inside their shins, so it turns all round clear of them.
 */
export const THRESHER_MOUNT: V3 = [0, -0.12, 0];
export const THRESHER_SPINE_DROP = 0.19;
export const THRESHER_PITCH = { lo: -0.04, hi: 0.12 } as const;
/** The spine's tip, where the spike leaves, and its sinew coils along it (WLK-10). */
export const THRESHER_MUZZLE = 0.46;
export const THRESHER_COILS: readonly number[] = [0.05, 0.14, 0.23, 0.32];
/** Darker, older bone for the spine's ribs. */
const RIB = 0xa39274;

/** One of the Thresher's legs at direction `angle` from the body's middle, stepping at gait phase `phase` (WLK-9). */
function thresherLeg(angle: number, phase: number): RigNode {
  const c = Math.cos(angle);
  const sn = Math.sin(angle);
  const out = THRESHER_FOOT_R - THRESHER_HIP_R;
  return {
    geo: 'thigh',
    at: [THRESHER_HIP_R * c, THRESHER_HIP_Y, THRESHER_HIP_R * sn],
    anim: { k: 'stalk', carry: true, phase, duty: THRESHER_DUTY, reach: (THRESHER_STRIDE * THRESHER_DUTY) / (2 * THRESHER_SCALE), lift: 0.16, foot: [out * c, out * sn], thigh: THRESHER_THIGH, shin: THRESHER_SHIN },
    kids: [{ geo: 'shin', at: [THRESHER_THIGH, 0, 0] }],
  };
}

/**
 * The Thresher (WLK-9): the Vrax walker, an original design in the style of the other Vrax creatures. A tall, upright
 * tripod: an egg-shaped carapace (team-coloured plates over dark chitin, rows of glowing vents, a crest of bone spikes
 * and a small eyed head) carried high on three long legs set a third of a circle apart, each a short thigh out to a
 * modest knee and a long, near-upright shin angled a little outward to a bone-tipped foot planted close under the body.
 * Slung low beneath the belly on a fleshy stalk that turns all round, inside the shins, the rail spine: a ribbed bone
 * barrel ringed with bright sinew coils, fed from a sac at its breech, ending in bone prongs round a glowing core. It
 * walks one leg at a time, the body leaning toward the planted pair.
 */
function thresher(): RigDef {
  return {
    move: 'walker',
    torso: true,
    organic: true,
    stride: THRESHER_STRIDE,
    walk: { bob: 0.02, sway: 0.035, blend: 3.5, feet: THRESHER_LEGS, duty: THRESHER_DUTY },
    // The body turns slower than a tank's hull, for weight (WLK-5).
    turn: 3,
    radius: 0.72,
    height: 1.5,
    scale: THRESHER_SCALE,
    weapon: 'railSpike',
    coils: THRESHER_COILS.map((x) => THRESHER_MUZZLE - x),
    thrown: ['spine', 'shin', 'thigh'],
    shapes: {
      body: () => {
        const s = shape();
        // An upright egg of a carapace, a little taller than it is long and wide: dark chitin, a team-dark shell over its
        // upper half, a pale belly, and two team-coloured plates over the back.
        s.ball(0.27, CHITIN, { at: [0, 0.17, 0], scale: [1.08, 1.12, 0.98], seg: 18 });
        s.ball(0.27, 'teamDark', { at: [0, 0.19, 0], scale: [1.06, 1.09, 0.96], seg: 18, cut: 0.42 });
        s.ball(0.2, BELLY, { at: [0, -0.04, 0], scale: [1.15, 0.6, 1.1], seg: 14 });
        for (const x of [0.1, -0.1]) s.ball(0.12, 'team', { at: [x, 0.44, 0], scale: [1.1, 0.32, 1.4], seg: 12 });
        // A crest of bone spikes down the back, rising from the shell.
        const top = (x: number): number => 0.17 + 0.3 * Math.sqrt(1 - (x / 0.29) ** 2);
        for (const [x, h] of [[0.14, 0.07], [0, 0.1], [-0.14, 0.08]] as const) s.cone(0.026, h, BONE, { at: [x, top(x) - 0.015 + h / 2, 0], rot: [0, 0, 0.3], seg: 6 });
        // Tall glowing gill vents down each flank, and pores over the rump.
        for (const side of [1, -1])
          for (const x of [-0.13, 0, 0.13]) s.ball(0.02, ACID, { at: [x, 0.2, side * 0.262 * Math.sqrt(1 - (x / 0.29) ** 2 - 0.01)], scale: [0.7, 4, 0.6], seg: 6, glow: true });
        for (const [x, z] of [[-0.27, 0.06], [-0.28, -0.06], [-0.25, 0]] as const) s.ball(0.018, ACID, { at: [x, 0.3, z], seg: 6, glow: true });
        // A small head at the front with glowing eyes and bone mandibles.
        s.ball(0.09, CHITIN2, { at: [0.3, 0.15, 0], scale: [1.15, 0.9, 1.05], seg: 10 });
        for (const z of [0.042, -0.042]) s.ball(0.017, GREEN, { at: [0.39, 0.18, z], seg: 6, glow: true });
        for (const z of [0.045, -0.045]) s.cone(0.017, 0.09, BONE, { at: [0.39, 0.08, z], rot: [0, 0, -2.4], seg: 5 });
        return s;
      },
      // The upper leg along +X from the hip socket to the knee, chitin with a team-dark plate.
      thigh: () => {
        const s = shape();
        s.ball(0.058, CHITIN2, { seg: 10 }); // the hip socket
        s.strut([0, 0, 0], [THRESHER_THIGH, 0, 0], 0.05, CHITIN, { r2: 0.042 });
        s.ball(0.046, 'teamDark', { at: [THRESHER_THIGH * 0.5, 0.024, 0], scale: [3.2, 0.6, 0.95], seg: 8 });
        s.ball(0.048, CHITIN2, { at: [THRESHER_THIGH, 0, 0], seg: 8 }); // the knee
        s.ball(0.013, ACID, { at: [THRESHER_THIGH, 0.045, 0], seg: 5, glow: true });
        return s;
      },
      // The long lower leg along +X from the knee to the bone spike it stands on: a team-dark plate high on it, ridged chitin below.
      shin: () => {
        const s = shape();
        s.strut([0, 0, 0], [THRESHER_SHIN * 0.86, 0, 0], 0.042, CHITIN, { r2: 0.022 });
        s.ball(0.044, 'teamDark', { at: [0.14, 0, 0], scale: [2.6, 0.85, 0.85], seg: 8 });
        for (const x of [0.33, 0.5]) s.ball(0.033, CHITIN2, { at: [x, 0, 0], scale: [1.8, 0.8, 0.8], seg: 6 });
        s.cone(0.022, THRESHER_SHIN * 0.14, BONE, { at: [THRESHER_SHIN * 0.93, 0, 0], rot: [0, 0, -Math.PI / 2], seg: 6 });
        return s;
      },
      // The fleshy mount under the belly that the spine turns on, and the stalk the spine hangs from.
      mount: () => {
        const s = shape();
        s.ball(0.1, FLESH, { scale: [1.15, 0.65, 1.15], seg: 12 });
        s.ring(0.1, 0.012, BONE, { at: [0, -0.01, 0], seg: 14 });
        s.cyl(0.04, THRESHER_SPINE_DROP, FLESH, { at: [0, -THRESHER_SPINE_DROP / 2, 0], r2: 0.05, seg: 10 });
        return s;
      },
      // The rail spine, along +X from its pivot: the breech sac, the ribbed bone barrel ringed with bright sinew coils, the
      // pronged tip. Thick and lit, so it reads under the body.
      spine: () => {
        const s = shape();
        s.ball(0.07, SAC, { at: [-0.07, 0, 0], scale: [1.3, 0.9, 0.95], seg: 10 });
        s.ball(0.074, 'team', { at: [-0.05, 0.014, 0], scale: [1.35, 0.85, 1.0], seg: 10, cut: 0.5 });
        s.ball(0.05, FLESH, { at: [0, 0.035, 0], seg: 8 }); // the knuckle it hangs from
        s.tube(0.048, 0.4, RIB, { at: [0.19, 0, 0], r2: 0.032, seg: 12 });
        for (const x of [0.0, 0.09, 0.18, 0.27, 0.36]) s.ring(0.058 - x * 0.05, 0.01, BONE, { at: [x, 0, 0], rot: [0, 0, Math.PI / 2], seg: 12 });
        for (const x of THRESHER_COILS) s.ring(0.065 - x * 0.05, 0.015, ACID, { at: [x, 0, 0], rot: [0, 0, Math.PI / 2], seg: 14, glow: true });
        s.tube(0.009, 0.34, GREEN, { at: [0.18, 0.046, 0], r2: 0.006, seg: 6, glow: true }); // a lit sinew along its back
        s.ball(0.042, CHITIN2, { at: [0.4, 0, 0], scale: [1.3, 0.9, 1], seg: 8 });
        for (const z of [1, -1]) s.cone(0.015, 0.09, BONE, { at: [0.44, 0, z * 0.027], rot: [z * 0.2, 0, -Math.PI / 2], seg: 5 });
        s.ball(0.026, GREEN, { at: [THRESHER_MUZZLE - 0.02, 0, 0], seg: 8, glow: true });
        return s;
      },
    },
    root: {
      kids: [
        {
          anim: { k: 'body' },
          at: [0, THRESHER_HIP_Y, 0],
          geo: 'body',
          kids: [
            {
              geo: 'mount',
              at: THRESHER_MOUNT,
              anim: { k: 'turret' },
              kids: [{ geo: 'spine', at: [0, -THRESHER_SPINE_DROP, 0], anim: { k: 'aim', ...THRESHER_PITCH }, kids: [{ muzzle: true, at: [THRESHER_MUZZLE, 0, 0] }] }],
            },
          ],
        },
        // Hung from the ground, not the body, so the feet plant while the body sways above them.
        ...THRESHER_LEGS.map(([a, ph]) => thresherLeg(a, ph)),
      ],
    },
  };
}

/** How much larger every infantry figure is drawn than before round 11 (SQD-13; owner: "unit icons larger"). */
export const INFANTRY_FIGURE_SCALE = 1.3;

/** The infantry squads' kinds, light and heavy, of every faction: their figures are drawn INFANTRY_FIGURE_SCALE larger (SQD-13). */
export const INFANTRY_KINDS: readonly string[] = ['hum_rifleman', 'hum_rocketeer', 'hum_bastion', 'ali_skitter', 'ali_spitter', 'ali_carapace', 'shb_shardling', 'shb_lancer', 'shb_facetguard'];

/**
 * An infantry figure drawn INFANTRY_FIGURE_SCALE larger (SQD-13): its whole model, and its stride with it, so its feet
 * still plant as it walks (tiles per gait cycle grow as its legs do). Its selection ring and its footprint in the
 * simulation stay as they were; its body footprint (SQD-9) is measured at the drawn size, so the formation spaces it so.
 */
export function largerFigure(make: () => RigDef): () => RigDef {
  return () => {
    const def = make();
    return { ...def, scale: (def.scale ?? 1) * INFANTRY_FIGURE_SCALE, ...(def.stride !== undefined ? { stride: def.stride * INFANTRY_FIGURE_SCALE } : {}) };
  };
}

const RIGS: Readonly<Record<string, () => RigDef>> = {
  hum_rifleman: () => infantry(false),
  hum_rocketeer: () => infantry(true),
  hum_bastion: bastion,
  hum_buggy: buggy,
  hum_tank: tank,
  hum_artillery: artillery,
  hum_hauler: hauler,
  hum_paladin: paladin,
  hum_sentinel: sentinel,
  hum_hornet: hornet,
  ali_skitter: skitterer,
  ali_spitter: spitter,
  ali_carapace: carapace,
  ali_stalker: stalker,
  ali_brute: brute,
  ali_lobber: lobber,
  ali_skimmer: skimmer,
  ali_gorger: gorger,
  ali_thresher: thresher,
  ali_strider: strider,
  // The Shardborn (SHB-2, SHB-19), in the crystal style.
  ...SHB_UNIT_RIGS,
};

/** Every unit's 3D model, the infantry figures drawn larger (SQD-13). */
export const UNIT_RIGS: Readonly<Record<string, () => RigDef>> = Object.fromEntries(Object.entries(RIGS).map(([k, make]) => [k, INFANTRY_KINDS.includes(k) ? largerFigure(make) : make]));
