import { flyExtra, type RigDef } from './rig';
import { UNIT_RIGS } from './units3d';
import { PX_PER_UNIT } from './camera3d';

/** Air units fly this high (tiles). */
export const AIR_Y = 0.85;
/** How high an air unit of rig `def` flies (tiles): AIR_Y, and higher for the Shardborn's aircraft (SHB-2); 0 for the rest. */
export const airY = (def: RigDef): number => (def.move === 'air' ? AIR_Y + flyExtra(def) : 0);

const tops = new Map<string, number | null>();
/**
 * How high the top of an aircraft's body is drawn in the 3D view, isometric pixels at zoom 1 (the projector's lift
 * unit): its flying height (airY) plus its model height, so a click anywhere on the drawn body picks it (CTL-23).
 * Null for a ground unit or a kind with no rig.
 */
export function airBodyTop(kind: string): number | null {
  let top = tops.get(kind);
  if (top === undefined) {
    const make = UNIT_RIGS[kind];
    const def = make ? make() : null;
    top = def && def.move === 'air' ? (airY(def) + def.height * (def.scale ?? 1)) * PX_PER_UNIT : null;
    tops.set(kind, top);
  }
  return top;
}
