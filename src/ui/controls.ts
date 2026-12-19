import { unitDef } from '../data/defs';
import { FP } from '../sim';

/**
 * Ids of the player's living combat units: units with a weapon (CTL-6; since SHB-52 the Shardborn Choir is armed and counts
 * as any armed unit). Harvesters are not combat units.
 */
export function combatUnitIds(units: readonly { id: number; owner: number; kind: string }[], player: number): number[] {
  return units.filter((u) => u.owner === player && unitDef(u.kind).weapon !== undefined).map((u) => u.id);
}

/** The combat units among `selected`: the only ones an attack-move is given to. */
export function attackMoveIds(units: readonly { id: number; owner: number; kind: string }[], selected: readonly number[], player: number): number[] {
  return combatUnitIds(units.filter((u) => selected.includes(u.id)), player);
}

/** The units among `selected` a ground-fire order goes to (CMB-24): the player's own whose weapon reaches the ground. */
export function groundFireIds(units: readonly { id: number; owner: number; kind: string }[], selected: readonly number[], player: number): number[] {
  return units.filter((u) => u.owner === player && selected.includes(u.id) && unitDef(u.kind).weapon?.antiGround).map((u) => u.id);
}

/** Whether a click on the map fires at the ground there (CMB-24): a right-click (button 2) with Ctrl held. */
export const groundFireClick = (button: number, ctrl: boolean): boolean => button === 2 && ctrl;

/** The order a key gives the selected units (CTL-24): Ctrl+C or Z stops them, Ctrl+X or X scatters them; else null. */
export function orderKey(key: string, ctrl: boolean): 'stop' | 'scatter' | null {
  if (key === 'z' || (ctrl && key === 'c')) return 'stop';
  if (key === 'x') return 'scatter';
  return null;
}

/** With attack-move armed, a right-click (button 2) orders it; a left-click disarms and then acts as a normal left-click. */
export function amoveClick(button: number): 'order' | 'disarm' {
  return button === 2 ? 'order' : 'disarm';
}

/**
 * What a minimap click does, with the same buttons as the main view: superweapon targeting fires on left and cancels on
 * right; attack-move fires on right and disarms on left (which then moves the camera); otherwise left moves the camera and
 * right gives an order.
 */
export function minimapClick(button: number, modes: { amove: boolean; targeting: boolean }): 'attackmove' | 'superweapon' | 'cancel' | 'disarm' | 'camera' | 'order' {
  if (modes.targeting) return button === 2 ? 'cancel' : 'superweapon';
  if (modes.amove) return button === 2 ? 'attackmove' : 'disarm';
  return button === 2 ? 'order' : 'camera';
}

const PAUSED_INPUT = new Set(['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' ', 'h', 'wheel', 'minimap-camera', 'escape', 'p']);

/**
 * Whether an input reaches the game: a lower-case key name, or 'click', 'wheel', 'sidebar', 'minimap-camera', 'minimap-order'.
 * Paused, only camera input, Escape and P work; once the game is over, nothing does (the result screen has its own buttons).
 */
export function inputAllowed(input: string, s: { paused: boolean; over: boolean }): boolean {
  if (s.over) return false;
  return !s.paused || PAUSED_INPUT.has(input);
}

/** Tile at the middle of some units (fixed-point positions), or null for none. */
export function centroid(units: readonly { x: number; y: number }[]): { x: number; y: number } | null {
  if (units.length === 0) return null;
  return { x: units.reduce((a, u) => a + u.x, 0) / units.length / FP, y: units.reduce((a, u) => a + u.y, 0) / units.length / FP };
}

/** Detects a second press of the same key within `windowMs`. */
export class KeyTap {
  private last = { key: '', at: -Infinity };

  constructor(private windowMs: number) {}

  press(key: string, now: number): boolean {
    const hit = key === this.last.key && now - this.last.at <= this.windowMs;
    this.last = hit ? { key: '', at: -Infinity } : { key, at: now };
    return hit;
  }
}

/** Detects a second press within `windowMs` of the previous one. */
export class DoubleTap {
  private last = -Infinity;

  constructor(private windowMs: number) {}

  press(now: number): boolean {
    const hit = now - this.last <= this.windowMs;
    this.last = hit ? -Infinity : now;
    return hit;
  }
}
