import { Shape, type V3 } from './kit';
import { REPAIR_COLOR } from './fx3d';

/**
 * The Aegis Motor Pool's repair drone model (DRN-2), an original design in the Aegis style; how it flies is in
 * src/render/drones.ts, shared with the classic view.
 */

/** The drone's drawn size against its modelled one. */
export const DRONE_SCALE = 1.5;
/** The tip of its arm, model frame: where the beam leaves. */
export const DRONE_TIP: V3 = [0.13, -0.06, 0];

const STEEL = 0x8b938d;
const STEEL2 = 0x646c68;
const GUN = 0x3b4248;
const CYAN = 0x6fe2ff;

/**
 * A repair drone (DRN-2): a rounded pale hull with a team stripe round its middle, a glowing cyan eye at the front, a small
 * arm under its chin ending in a green-blue emitter, and a soft glow beneath it that it floats on. Forward is +X.
 */
export function droneShape(): Shape {
  const s = new Shape();
  s.ball(0.085, STEEL, { scale: [1.25, 0.8, 1], seg: 12 });
  s.ring(0.088, 0.01, 'team', { scale: [1.25, 1, 1], seg: 16 });
  s.ball(0.05, STEEL2, { at: [-0.02, 0.05, 0], scale: [1.2, 0.6, 1], seg: 10, shadow: false });
  s.ball(0.022, CYAN, { at: [0.098, 0.012, 0], seg: 8, glow: true });
  s.box(0.08, 0.016, 0.02, GUN, { at: [0.07, -0.05, 0], rot: [0, 0, -0.35], bevel: 0 });
  s.ball(0.014, REPAIR_COLOR, { at: DRONE_TIP, seg: 6, glow: true });
  s.cyl(0.05, 0.006, REPAIR_COLOR, { at: [0, -0.072, 0], seg: 12, glow: true, shadow: false });
  return s;
}
