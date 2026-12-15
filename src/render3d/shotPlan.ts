import { FP, type SimEvent } from '../sim';
import type { WeaponLook } from './rig';

/** A shot event from the simulation. */
export type ShotEvent = Extract<SimEvent, { t: 'shot' }>;

/** How long after the first hit a prism bounce is drawn, ms (SHB-19): a beat later, so the eye follows it to the second unit. */
export const BOUNCE_MS = 70;
/** How long a held laser stays on after the simulation's hold runs out, ms (SHB-13): it fades rather than cuts off. */
export const HOLD_TAIL_MS = 200;

/**
 * How the 3D view draws one shot event (SHB-19), worked out from the event alone so it can be tested without a view:
 * - `look`: the shooter's own look; else the joined Focus beam, a feeding lens's beam or a prism bounce; else one
 *   picked from the simulation's weapon type (a shooter out of sight).
 * - `muzzle`: the muzzle a volley's shot leaves from (the Monolith's crown shards in turn), else the next in turn.
 * - `holdMs`: how long a held laser stays on from now.
 * - `bounce`: drawn from the first unit hit (the event's x, y) to the second, not from the shooter.
 * - `feed`: a feeding lens's beam into the lead lens (at tx, ty), not at a target.
 * - `delayMs`: how long after the event the shot is drawn: a volley's own delay, a bounce's beat.
 */
export interface ShotPlan {
  look: WeaponLook;
  muzzle?: number;
  holdMs?: number;
  bounce: boolean;
  feed: boolean;
  delayMs: number;
}

/**
 * The look for a simulation weapon type (or a weapon's own `look`) when the shooter is not drawn. A `laser` shot that holds (`held`) is the Lens
 * Array's channelled beam; one that does not is a laser pulse (the Choir's, SHB-49).
 */
export function fallbackLook(weapon: string, held = true): WeaponLook {
  switch (weapon) {
    case 'claw':
    case 'bite':
      return 'claw';
    case 'rocket':
      return 'rocket';
    case 'blast':
      return 'howitzer';
    case 'prism':
      return 'prism';
    case 'laser':
      return held ? 'lensBeam' : 'crystalPulse';
    case 'lensFeed':
      return 'lensBeam';
    // The Heartstone's massive beam (LSR-3) keeps its own look wherever it is fired from.
    case 'heartBeam':
      return 'heartBeam';
    default:
      return 'rifle';
  }
}

/** Plan the drawing of shot `e` (SHB-19); `own` is the shooter's model's look, if it is drawn. */
export function planShot(e: ShotEvent, own: WeaponLook | undefined, msPerTick: number): ShotPlan {
  const feed = e.weapon === 'lensFeed';
  const bounce = e.bounce === true;
  const look: WeaponLook = feed ? 'lensBeam' : (e.focus ?? 0) > 1 ? 'focusBeam' : bounce ? 'prism' : (own ?? fallbackLook(e.weapon, (e.hold ?? 0) > 0));
  const plan: ShotPlan = { look, bounce, feed, delayMs: (e.delay ?? 0) * msPerTick + (bounce ? BOUNCE_MS : 0) };
  if (e.volley !== undefined) plan.muzzle = e.volley;
  if (e.hold !== undefined && e.hold > 0) plan.holdMs = e.hold * msPerTick + HOLD_TAIL_MS;
  return plan;
}

/**
 * Where an unguided shot (HRN-8, `ground`) lands, tiles on the ground (x, z): exactly its target point, never scattered
 * over a body or snapped onto one standing near it, hit or miss. Null for a shot that tracks its target.
 */
export function groundLanding(e: Pick<ShotEvent, 'tx' | 'ty' | 'ground'>): { x: number; z: number } | null {
  return e.ground ? { x: e.tx / FP, z: e.ty / FP } : null;
}
