import { Container, Graphics } from 'pixi.js';
import type { SimEvent } from '../sim';
import { buildingDef, UNIT_DEFS } from '../data/defs';
import { OWNER_COLORS } from './colors';
import { muzzleFor, shadeCube, type Muzzle } from './gfx';
import { TILE_W, tileToScreen } from './iso';

interface Fx {
  g: Graphics;
  born: number;
  life: number;
  step: (k: number, g: Graphics) => void;
}

const TICK_MS = 50;
const toScreen = (x: number, y: number): { x: number; y: number } => tileToScreen(x / 256, y / 256);
const WEAPON_COLOR: Record<string, number> = { pierce: 0xfff1a8, rocket: 0xffb347, missile: 0xffd27a, blast: 0xff8c42, claw: 0xff5a8a, bite: 0xff7a9a, beam: 0x9ff0ff, laser: 0x9ff0ff, lance: 0xc6ff6a, rail: 0x8fd8ff, prism: 0xff7ad9, lensFeed: 0x5ff2e0, heartBeam: 0xff5fd0 };
/** The Shardborn's crystal look (SHB-20): fragments and flashes in pale, teal and violet crystal, shots in pink and teal. */
export const CRYSTAL_TEAL = 0x5ff2e0;
export const CRYSTAL_FRAGMENTS = [0xdff6ff, 0x5ff2e0, 0xb98cff];
const isCrystal = (kind: string | undefined): boolean => (kind ?? '').startsWith('shb_');
const CRYSTAL_SHOT: Record<string, number> = { prism: 0xff7ad9, rail: 0xff7ad9, lance: 0xff9ae6, rocket: 0xff9ae6, beam: 0x5ff2e0, laser: 0x5ff2e0, pierce: 0xa9c8c4, lensFeed: 0x5ff2e0, heartBeam: 0xff5fd0 };
/**
 * A rail shot in the classic view (WLK-10): the muzzle gathers a glow for RAIL_CHARGE_2D ms, then a dead-straight streak
 * fades over RAIL_FADE_2D ms with a spark burst at the target; blue-white for the Sentinel, green ichor with a bone spike
 * for the Thresher.
 */
export const RAIL_CHARGE_2D = 140;
export const RAIL_FADE_2D = 500;
const RAIL_VRAX = 0x9dff3c;
/** How long the classic view holds a lance beam, ms (SKM-4). */
const LANCE_MS = 420;
/**
 * The Heartstone's massive beam in the classic view (LSR-3): held `ms`, `width` px wide round a white core `core` px
 * wide, pulsing; its burst where it burns spreads over the weapon's splash, `tile` px across the ground per tile of it.
 */
export const HEART_BEAM_2D = { ms: 450, width: 14, core: 5, tile: TILE_W * 0.7 } as const;
/**
 * A Monolith's or Heartstone's death in the classic view (SHB-39): how long it cracks with light before it shatters, ms,
 * how many crystal cubes the Monolith throws and the Heartstone (the Monolith's was halved toward the owner's
 * round 5, 2026-12-06: "monolith explosion could be smaller"), and how long they last, ms, against the 600 to 870 of an
 * ordinary death's.
 */
export const COLOSSUS_CRACK_2D = 500;
export const COLOSSUS_FRAGMENTS_2D = 18;
export const HEARTSTONE_FRAGMENTS_2D = 38;
/** How big the Monolith's and Heartstone's classic shatter is drawn (a scale on the flash, rings and throw). */
export const COLOSSUS_SCALE_2D = { monolith: 1.7, heartstone: 3 } as const;
export const COLOSSUS_FRAGMENT_MS = 2200;
/** Shots fired by top-rank (elite) units, in both renderers (BAL-7). */
export const ELITE_SHOT_2D = 0xd36bff;
/** The Paladin's red (HERO-12; owner, round 7): its blast shells and pod missiles, and their muzzle flashes. */
export const PALADIN_SHOT_2D = 0xff3a2a;
export const PALADIN_MUZZLE_2D = 0xff5a3c;
/**
 * The Carapace's large acid blob (HVY-5; owner, round 7), its flash, and how big it is drawn, px (a shell is 3): emerald
 * rather than the other Vrax acids' lime (owner, round 8), as in the 3D view.
 */
export const CARAPACE_ACID_2D = 0x38ff88;
export const CARAPACE_FLASH_2D = 0x8affbe;
/** The Bastion's red arm-laser bolts (HVY-5; owner, round 8), how long one takes to cross, ms, and its length, px. */
export const BASTION_LASER_2D = 0xff2a3c;
export const LASER_BOLT_MS_2D = 140;
export const LASER_BOLT_LEN_2D = 16;
export const CARAPACE_BLOB_2D = 7;
/**
 * The Choir's laser pulses in the classic view (SHB-49, SHB-55): a short, bright pink bolt with a white core for each pulse
 * of a burst, crossing in `ms`, `len` px long, with a small pink flash of radius `flash` px where it hits. Each leaves the
 * emitter in the middle of the disc's underside, `rise` px above the unit's ground point (the voxel model's lowest layer).
 */
export const PULSE_2D = { color: 0xff7ad9, ms: 70, len: 12, flash: 4, rise: 1 } as const;
/** Whether a shot is a laser pulse (SHB-49): a `laser` shot that does not hold, as the Lens Array's channelled beam does (SHB-13). */
export const isPulse = (e: Pick<Extract<SimEvent, { t: 'shot' }>, 'weapon' | 'hold'>): boolean => e.weapon === 'laser' && !((e.hold ?? 0) > 0);
/**
 * The Shardborn beams' charge in the classic view (SHB-45; owner, round 7): a glow that swells at the muzzle for this
 * long, ms, to this radius, px, before the beam is drawn, as in the 3D view; small for small units. A held laser (the
 * Lens Array's) charges only as its beam starts: a shot from the same unit within CHARGE_HELD_2D ms of its last one
 * continues the beam.
 */
export const SHB_CHARGE_2D: Readonly<Record<string, { ms: number; r: number }>> = {
  shb_flicker: { ms: 150, r: 3 },
  shb_facetguard: { ms: 260, r: 4 },
  shb_geode: { ms: 280, r: 5 },
  shb_lens: { ms: 320, r: 5 },
  shb_monolith: { ms: 380, r: 7 },
  shb_heartstone: { ms: 320, r: 11 },
};
export const CHARGE_HELD_2D = 800;

/**
 * The Hornet's barrage in the classic view (HRN-3): each small rocket rises this high on its shallow arc, px, is drawn this
 * big, px, and bursts this big where it lands, px (a tank shell's burst grows to 16).
 */
export const BARRAGE_2D = { lift: 9, rocket: 2, burst: 7 } as const;

/**
 * Where rocket `volley` (0..5) of a Hornet's barrage leaves and lands, px from the unit's and the target's centre
 * (HRN-3): from the left and right pods in turn, across the line of fire (`ang`, radians on screen), and spread over
 * the target so the six bursts do not stack.
 */
export function barrageOffset2D(volley: number, ang: number): { from: { x: number; y: number }; to: { x: number; y: number } } {
  const side = volley % 2 === 0 ? 1 : -1;
  const across = { x: -Math.sin(ang), y: Math.cos(ang) };
  const spread = ((volley * 5) % 6) / 5 - 0.5;
  return {
    from: { x: across.x * side * 4, y: across.y * side * 4 },
    to: { x: across.x * spread * 14 + Math.cos(ang) * (volley % 3 - 1) * 3, y: across.y * spread * 14 + Math.sin(ang) * (volley % 3 - 1) * 3 },
  };
}

/**
 * Where a Hornet's rocket (HRN-3, HRN-8) leaves and lands in the classic view, screen px: from its own pod; at a tracked
 * target spread over it (`barrageOffset2D`), but an unguided rocket (`ground`, HRN-8) exactly at its point on the
 * ground, hit or miss.
 */
export function barrageEnds2D(e: Pick<Extract<SimEvent, { t: 'shot' }>, 'x' | 'y' | 'tx' | 'ty' | 'volley' | 'ground'>): { from: { x: number; y: number }; to: { x: number; y: number } } {
  const a = toScreen(e.x, e.y);
  const b = toScreen(e.tx, e.ty);
  const v = barrageOffset2D(e.volley ?? 0, Math.atan2(b.y - a.y, b.x - a.x));
  a.x += v.from.x;
  a.y += v.from.y;
  if (!e.ground) {
    b.x += v.to.x;
    b.y += v.to.y;
  }
  return { from: a, to: b };
}

/**
 * The colour of a shot of `weapon` fired by a unit of `kind` in the classic view: the elite colour (BAL-7), the Paladin's
 * red (HERO-12), the Shardborn's crystal colours (SHB-20), else the weapon's own.
 */
export function shotColor2D(weapon: string, kind: string | undefined, elite = false): number {
  if (elite) return ELITE_SHOT_2D;
  if (kind === 'hum_paladin') return PALADIN_SHOT_2D;
  if (kind === 'ali_carapace') return CARAPACE_ACID_2D;
  if (kind === 'hum_bastion') return BASTION_LASER_2D;
  return (isCrystal(kind) ? CRYSTAL_SHOT[weapon] : undefined) ?? WEAPON_COLOR[weapon] ?? 0xffffff;
}

/** The muzzle flash of `weapon` fired by a unit of `kind`: the weapon's own, red for the Paladin (HERO-12), green for the Carapace (HVY-5). */
export const muzzleOf = (weapon: string, kind: string | undefined): Muzzle =>
  kind === 'hum_paladin' ? { ...muzzleFor(weapon), color: PALADIN_MUZZLE_2D } : kind === 'ali_carapace' ? { ...muzzleFor(weapon), color: CARAPACE_FLASH_2D } : muzzleFor(weapon);

/** Short-lived procedural effects driven by simulation events. Positions are iso screen pixels. */
export class Effects {
  readonly layer = new Container();
  private list: Fx[] = [];
  /** Where Heartstone beams burn (sim units) and until when, ms: their own burst stands for the simulation's splash (LSR-3). */
  private heartHits: { x: number; y: number; until: number }[] = [];
  /** When each unit last fired a held laser, ms (SHB-45: only a new beam charges). */
  private laserAt = new Map<number, number>();
  /** Screen shake amplitude in pixels, decays each frame. */
  shake = 0;
  /** Decorative extras (scorch decals, lingering smoke) allowed by the quality settings. */
  decor = true;

  private add(life: number, now: number, step: Fx['step'], z = 0): Graphics {
    const g = new Graphics();
    g.zIndex = 1e6 + z;
    this.layer.addChild(g);
    this.list.push({ g, born: now, life, step });
    return g;
  }

  /** Draw a simulation event; `kindOf` names the kind of a unit by id, where the view knows it (a rail's look, WLK-10). */
  spawn(e: SimEvent, now: number, kindOf?: (id: number) => string | undefined): void {
    switch (e.t) {
      case 'shot':
      {
        const kind = kindOf?.(e.src);
        // The Monolith's and Geode's beams deal rail damage but keep their pink beam look (SHB-19): the look goes by kind.
        // The Bastion's rail damage is drawn as its red arm-laser bolts (HVY-5; owner, round 8).
        if (kind === 'hum_bastion') return this.laserBolt(e, now);
        // The Choir's laser pulses (SHB-49): one short pink bolt for each pulse of its burst.
        if (isPulse(e)) return this.pulseBolt(e, now);
        if (e.weapon === 'rail' && !isCrystal(kind)) return this.rail(e, now, (kind ?? '').startsWith('ali_'));
        return this.shot(e, now, kind);
      }
      case 'shatter':
        return this.shatter(e, now);
      case 'boom':
        return this.boom(e.x, e.y, e.r, now);
      case 'die':
        return this.die(e, now);
      case 'launch':
        return this.launch(e, now);
      case 'strike':
        return this.strike(e, now);
    }
  }

  private shot(e: Extract<SimEvent, { t: 'shot' }>, launched: number, kind?: string): void {
    // Later missiles of a salvo leave a few ticks after the first (HERO-7).
    let now = launched + (e.delay ?? 0) * TICK_MS;
    // The Hornet's barrage (HRN-3): each rocket leaves its own pod, the sides in turn, and lands a little apart from the
    // rest; an unguided one (HRN-8) exactly where it falls on the ground.
    const barrage = kind === 'hum_hornet';
    const ends = barrage ? barrageEnds2D(e) : null;
    const a = ends ? ends.from : toScreen(e.x, e.y);
    const b = ends ? ends.to : toScreen(e.tx, e.ty);
    // An unguided shot (HRN-8) bursts on the ground, not at a body's height.
    const burstUp = e.ground ? 0 : 6;
    const color = shotColor2D(e.weapon, kind, e.elite === true);
    const aY = a.y - (e.air ? 0 : 10);
    // A Shardborn beam gathers a glow at its muzzle first (SHB-45); the flash and beam follow when it is full.
    const charge = kind ? SHB_CHARGE_2D[kind] : undefined;
    const held = e.weapon === 'laser' && now - (this.laserAt.get(e.src) ?? -Infinity) < CHARGE_HELD_2D;
    if (e.weapon === 'laser') this.laserAt.set(e.src, now);
    if (charge && !held) {
      const { ms, r } = charge;
      this.add(ms, now, (k, g) => {
        g.clear().circle(a.x, aY, 1 + r * k).fill({ color, alpha: 0.3 + 0.6 * k });
        g.circle(a.x, aY, 0.5 + r * 0.45 * k).fill({ color: 0xffffff, alpha: 0.4 + 0.6 * k });
      }, a.y);
      now += ms;
    }
    // Muzzle flash: a directional burst whose length, width and colour depend on the weapon.
    const mz = muzzleOf(e.weapon, kind);
    const ang = Math.atan2(b.y - aY, b.x - a.x);
    this.add(110, now, (k, g) => {
      const len = mz.len * (1 - k * 0.5);
      const w = mz.width * (1 - k);
      g.clear();
      const px = -Math.sin(ang) * w;
      const py = Math.cos(ang) * w;
      g.poly([a.x + px, aY + py, a.x + Math.cos(ang) * len, aY + Math.sin(ang) * len, a.x - px, aY - py]).fill({ color: mz.color, alpha: 1 - k });
      g.circle(a.x, aY, mz.width * 0.9 * (1 - k) + 1).fill({ color: 0xffffff, alpha: (1 - k) * 0.8 });
    }, a.y);
    if (e.weapon === 'heartBeam') {
      this.heartHits.push({ x: e.tx, y: e.ty, until: launched + 1000 });
      this.heartBeam(a.x, aY, b.x, b.y - (e.air ? 0 : 8), b.y, color, UNIT_DEFS[kind ?? '']?.weapon?.splash ?? 1, now);
    } else if (e.flight > 0) {
      const life = e.flight * TICK_MS;
      // Artillery lobs its blast shells; a hero's blast cannon (HERO-11, flight 5) fires flat.
      const arc = e.weapon === 'blast' && e.flight > 10;
      // The Carapace hurls a large green acid blob on a gentle arc, dripping as it flies, splattering where it lands (HVY-5).
      const blob = kind === 'ali_carapace';
      const lift = arc ? 60 : blob ? 18 : barrage ? BARRAGE_2D.lift : 0;
      this.add(life, now, (k, g) => {
        const x = a.x + (b.x - a.x) * k;
        const y = aY + (b.y - aY) * k - Math.sin(k * Math.PI) * lift;
        g.clear();
        if (blob) g.circle(x, y, CARAPACE_BLOB_2D + 3).fill({ color, alpha: 0.3 });
        g.circle(x, y, blob ? CARAPACE_BLOB_2D : arc ? 4 : barrage ? BARRAGE_2D.rocket : 3).fill(color);
        if (blob) g.circle(x - 2, y - 2, 2.5).fill({ color: 0xdcfff0, alpha: 0.85 });
        // Smoke trail; a blob drips green instead.
        for (let i = 1; i <= 4; i++) {
          const kk = Math.max(0, k - i * 0.04);
          const tx = a.x + (b.x - a.x) * kk;
          const ty = aY + (b.y - aY) * kk - Math.sin(kk * Math.PI) * lift;
          if (blob) g.circle(tx, ty + i * 2, 3.5 - i * 0.6).fill({ color, alpha: 0.6 - i * 0.12 });
          else g.circle(tx, ty, 3 - i * 0.5).fill({ color: 0xcccccc, alpha: 0.35 - i * 0.07 });
        }
      }, b.y);
      const splat = blob ? 300 : 160;
      this.add(life + splat, now, (k, g) => {
        const t = Math.max(0, (k * (life + splat) - life) / splat);
        g.clear();
        if (t <= 0) return;
        if (!blob) {
          g.circle(b.x, b.y - burstUp, barrage ? BARRAGE_2D.burst * (0.5 + t) : 6 + t * 10).fill({ color, alpha: (1 - t) * 0.8 });
          // A ground burst (HRN-8): a puff of dirt spreading low on the ground.
          if (e.ground) g.ellipse(b.x, b.y, 4 + t * 8, 2 + t * 4).fill({ color: 0x8a7a62, alpha: (1 - t) * 0.6 });
          return;
        }
        // A green splat: a spreading pool and droplets thrown out round it.
        g.ellipse(b.x, b.y, 10 + t * 14, 5 + t * 7).fill({ color, alpha: (1 - t) * 0.6 });
        g.circle(b.x, b.y - 6, 8 + t * 8).fill({ color, alpha: (1 - t) * 0.7 });
        for (let i = 0; i < 6; i++) {
          const ang = (i / 6) * Math.PI * 2 + 0.4;
          g.circle(b.x + Math.cos(ang) * (8 + t * 18), b.y - 6 + Math.sin(ang) * (4 + t * 9) - Math.sin(t * Math.PI) * 8, 2.4 * (1 - t) + 0.6).fill({ color, alpha: 1 - t });
        }
      }, b.y);
    } else if (e.weapon === 'claw' || e.weapon === 'bite') {
      this.add(160, now, (k, g) => {
        g.clear();
        g.moveTo(b.x - 8, b.y - 18 + k * 10).lineTo(b.x + 8, b.y - 4 + k * 10).stroke({ color, width: 3 * (1 - k) + 1, alpha: 1 - k });
        g.moveTo(b.x - 2, b.y - 20 + k * 10).lineTo(b.x + 12, b.y - 8 + k * 10).stroke({ color, width: 2 * (1 - k) + 1, alpha: 1 - k });
      }, b.y);
    } else if (e.weapon === 'lance' || e.weapon === 'lensFeed') {
      // The Glare Skimmer's lance (SKM-4): a held beam with a white core and a flash where it bites.
      const bY = b.y - 8;
      this.add(LANCE_MS, now, (k, g) => {
        const fade = k < 0.75 ? 1 : (1 - k) / 0.25;
        g.clear().moveTo(a.x, aY).lineTo(b.x, bY).stroke({ color, width: 5, alpha: 0.45 * fade });
        g.moveTo(a.x, aY).lineTo(b.x, bY).stroke({ color: 0xffffff, width: 1.6, alpha: 0.9 * fade });
        g.circle(b.x, bY, 5 + 3 * Math.sin(k * Math.PI * 6) ** 2).fill({ color, alpha: 0.8 * fade });
      }, b.y);
    } else {
      this.add(110, now, (k, g) => {
        g.clear().moveTo(a.x, aY).lineTo(b.x, b.y - 8).stroke({ color, width: 2.4 * (1 - k) + 0.6, alpha: 1 - k * 0.7 });
        g.circle(b.x, b.y - 8, 4 * (1 - k) + 1).fill({ color, alpha: 1 - k });
      }, b.y);
    }
  }

  /**
   * The Heartstone's massive beam (LSR-3): a thick pink beam with a white core from its snout to the target, held a moment
   * and pulsing, and a burning burst over its splash where it lands: a white-hot flash, a pink fireball and a ring rolling
   * out to the splash's edge, the ground glowing pink under it.
   */
  private heartBeam(ax: number, ay: number, bx: number, by: number, ground: number, color: number, splash: number, now: number): void {
    const H = HEART_BEAM_2D;
    this.add(H.ms, now, (k, g) => {
      const fade = k < 0.7 ? 1 : (1 - k) / 0.3;
      const pulse = 0.8 + 0.2 * Math.sin(k * Math.PI * 10);
      g.clear().moveTo(ax, ay).lineTo(bx, by).stroke({ color, width: H.width * 2 * pulse * fade, alpha: 0.25 * fade });
      g.moveTo(ax, ay).lineTo(bx, by).stroke({ color, width: H.width * pulse * fade, alpha: 0.8 * fade });
      g.moveTo(ax, ay).lineTo(bx, by).stroke({ color: 0xffffff, width: H.core * fade, alpha: fade });
      g.circle(ax, ay, (H.width * 0.8 + 3 * pulse) * fade).fill({ color: 0xffffff, alpha: 0.8 * fade });
      g.circle(bx, by, (H.width + 4 * pulse) * fade).fill({ color, alpha: 0.85 * fade });
      g.circle(bx, by, H.width * 0.5 * fade).fill({ color: 0xffffff, alpha: fade });
    }, ground);
    const rx = splash * H.tile;
    this.add(700, now, (k, g) => {
      g.clear().ellipse(bx, ground, rx * (0.4 + 0.6 * k), rx * 0.5 * (0.4 + 0.6 * k)).fill({ color, alpha: 0.35 * (1 - k) });
      g.ellipse(bx, ground, rx * (0.3 + 0.75 * k), rx * 0.5 * (0.3 + 0.75 * k)).stroke({ color: 0xffd6f4, width: 3 * (1 - k) + 1, alpha: 1 - k });
      g.circle(bx, by, rx * 0.45 * (0.5 + k)).fill({ color, alpha: 0.6 * (1 - k) });
      g.circle(bx, by, rx * 0.25 * (1 - k)).fill({ color: 0xffffff, alpha: 1 - k });
    }, ground);
    this.shake = Math.max(this.shake, 3);
  }

  /** A laser bolt (the Bastion's, HVY-5): a red flash at the arm, a short red bolt with a white core crossing to the target, and a spark where it hits. */
  private laserBolt(e: Extract<SimEvent, { t: 'shot' }>, now: number): void {
    const a = toScreen(e.x, e.y);
    const b = toScreen(e.tx, e.ty);
    const aY = a.y - 12;
    const bY = b.y - 8;
    const color = shotColor2D(e.weapon, 'hum_bastion', e.elite === true);
    this.add(90, now, (k, g) => g.clear().circle(a.x, aY, 4 * (1 - k) + 1).fill({ color, alpha: 1 - k }), a.y);
    const len = Math.hypot(b.x - a.x, bY - aY) || 1;
    const ux = (b.x - a.x) / len;
    const uy = (bY - aY) / len;
    this.add(LASER_BOLT_MS_2D, now, (k, g) => {
      const hx = a.x + (b.x - a.x) * k;
      const hy = aY + (bY - aY) * k;
      const back = Math.min(LASER_BOLT_LEN_2D, len * k);
      g.clear().moveTo(hx - ux * back, hy - uy * back).lineTo(hx, hy).stroke({ color, width: 3.2 });
      g.moveTo(hx - ux * back, hy - uy * back).lineTo(hx, hy).stroke({ color: 0xffffff, width: 1.1 });
    }, b.y);
    this.add(130, now + LASER_BOLT_MS_2D, (k, g) => g.clear().circle(b.x, bY, 5 * (1 - k) + 1).fill({ color, alpha: 1 - k }), b.y);
  }

  /**
   * A laser pulse (the Choir's, SHB-49, SHB-55): a small pink flash at the emitter under the middle of the disc, a short,
   * bright pink bolt with a white core crossing straight from there to the target in a blink, and a small pink flash where
   * it hits; a burst's later pulses a few ticks after the first.
   */
  private pulseBolt(e: Extract<SimEvent, { t: 'shot' }>, launched: number): void {
    const now = launched + (e.delay ?? 0) * TICK_MS;
    const a = toScreen(e.x, e.y);
    const b = toScreen(e.tx, e.ty);
    const aY = a.y - PULSE_2D.rise;
    const bY = b.y - (e.air ? 0 : 8);
    const color = e.elite ? ELITE_SHOT_2D : PULSE_2D.color;
    this.add(70, now, (k, g) => g.clear().circle(a.x, aY, 3 * (1 - k) + 1).fill({ color, alpha: 1 - k }), a.y);
    const len = Math.hypot(b.x - a.x, bY - aY) || 1;
    const ux = (b.x - a.x) / len;
    const uy = (bY - aY) / len;
    this.add(PULSE_2D.ms, now, (k, g) => {
      const hx = a.x + (b.x - a.x) * k;
      const hy = aY + (bY - aY) * k;
      const back = Math.min(PULSE_2D.len, len * k);
      g.clear().moveTo(hx - ux * back, hy - uy * back).lineTo(hx, hy).stroke({ color, width: 3 });
      g.moveTo(hx - ux * back, hy - uy * back).lineTo(hx, hy).stroke({ color: 0xffffff, width: 1 });
    }, b.y);
    this.add(110, now + PULSE_2D.ms, (k, g) => g.clear().circle(b.x, bY, PULSE_2D.flash * (1 - k) + 1).fill({ color, alpha: 1 - k }), b.y);
  }

  /** A rail shot (WLK-10): a charge glow at the muzzle, then a streak drawn whole at once that fades, and sparks at the target. */
  private rail(e: Extract<SimEvent, { t: 'shot' }>, now: number, vrax: boolean): void {
    const a = toScreen(e.x, e.y);
    const b = toScreen(e.tx, e.ty);
    const aY = a.y - 14;
    const bY = b.y - 8;
    const color = e.elite ? ELITE_SHOT_2D : vrax ? RAIL_VRAX : WEAPON_COLOR.rail!;
    const core = vrax ? 0xf0e6cc : 0xffffff;
    this.add(RAIL_CHARGE_2D, now, (k, g) => g.clear().circle(a.x, aY, 2 + 6 * k).fill({ color, alpha: 0.4 + 0.6 * k }), a.y);
    const fired = now + RAIL_CHARGE_2D;
    this.add(RAIL_FADE_2D, fired, (k, g) => {
      const fade = (1 - k) * (1 - k);
      g.clear().moveTo(a.x, aY).lineTo(b.x, bY).stroke({ color, width: 2 + 4 * fade, alpha: fade });
      g.moveTo(a.x, aY).lineTo(b.x, bY).stroke({ color: core, width: 1.4 * fade + 0.4, alpha: fade });
      // The Thresher's bone spike crosses the streak in a blink.
      if (vrax && k < 0.14) {
        const f = k / 0.14;
        const sx = a.x + (b.x - a.x) * f;
        const sy = aY + (bY - aY) * f;
        const ang = Math.atan2(bY - aY, b.x - a.x);
        g.moveTo(sx - Math.cos(ang) * 10, sy - Math.sin(ang) * 10).lineTo(sx, sy).stroke({ color: 0xf0e6cc, width: 3 });
      }
    }, b.y);
    // A sharp burst of sparks at the target.
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * Math.PI * 2 + (e.x % 5);
      const sp = 14 + ((i * 29 + e.tx) % 16);
      this.add(260 + (i % 3) * 60, fired, (k, g) => {
        const x = b.x + Math.cos(ang) * sp * k;
        const y = bY + Math.sin(ang) * sp * 0.6 * k + 18 * k * k;
        g.clear().circle(x, y, 1.6 * (1 - k) + 0.6).fill({ color: i % 2 ? core : color, alpha: 1 - k });
      }, b.y);
    }
    this.add(140, fired, (k, g) => g.clear().circle(b.x, bY, 9 * (1 - k) + 2).fill({ color: core, alpha: 1 - k }), b.y);
    this.shake = Math.max(this.shake, 1.5);
  }

  private boom(x: number, y: number, r: number, now: number): void {
    // A Heartstone beam draws its own burning burst over its splash (LSR-3): no fireball as well.
    this.heartHits = this.heartHits.filter((h) => h.until > now);
    if (this.heartHits.some((h) => Math.hypot(h.x - x, h.y - y) < 384)) return;
    const p = toScreen(x, y);
    const size = 26 + r * 22;
    this.add(520, now, (k, g) => {
      g.clear();
      g.circle(p.x, p.y - 6, size * (0.3 + k * 0.9)).stroke({ color: 0xffd28a, width: 3 * (1 - k), alpha: (1 - k) * 0.8 });
      g.circle(p.x, p.y - 6, size * (0.2 + k * 0.5)).fill({ color: 0xff8c2a, alpha: (1 - k) * 0.7 });
      g.circle(p.x, p.y - 8, size * 0.28 * (1 - k)).fill({ color: 0xfff3c4, alpha: 1 - k });
    }, p.y);
    if (this.decor) this.add(9000, now, (k, g) => g.clear().ellipse(p.x, p.y + 2, size * 0.55, size * 0.27).fill({ color: 0x000000, alpha: 0.36 * (1 - k) }), -1e6);
    this.shake = Math.max(this.shake, 2 + r * 2);
  }

  private die(e: Extract<SimEvent, { t: 'die' }>, now: number): void {
    const p = toScreen(e.x, e.y);
    if (e.crushed) return this.crushed(p, e.kind.startsWith('ali_'), now, isCrystal(e.kind));
    // A walker (WLK-11) goes up bigger than a tank and throws out a leg and its gun.
    const crystal = isCrystal(e.kind);
    const walker = !!UNIT_DEFS[e.kind]?.walker;
    if (crystal && (walker || UNIT_DEFS[e.kind]?.hero)) return this.colossus(e, p, now);
    if (walker) this.walkerParts(e, p, now);
    const n = walker ? 20 : e.big ? 16 : 7;
    const sc = walker ? 2.3 : e.big ? 1.8 : 1;
    // Fireball and shockwave.
    this.add(e.big ? 700 : 420, now, (k, g) => {
      g.clear();
      g.circle(p.x, p.y - 8, 18 * sc * (0.4 + k)).fill({ color: crystal ? CRYSTAL_TEAL : walker && e.kind.startsWith('ali_') ? 0x9dff3c : 0xff9a3c, alpha: (1 - k) * 0.85 });
      g.circle(p.x, p.y - 8, 9 * sc * (1 - k)).fill({ color: 0xffffff, alpha: 1 - k });
      g.ellipse(p.x, p.y + 2, 34 * sc * k, 14 * sc * k).stroke({ color: 0xffe0a0, width: 2, alpha: (1 - k) * 0.7 });
    }, p.y);
    // Debris and smoke particles.
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + (e.x % 7);
      const sp = (20 + ((i * 37 + e.x) % 30)) * sc;
      const col = crystal ? CRYSTAL_FRAGMENTS[i % 3]! : i % 3 === 0 ? 0x5a5a5a : i % 3 === 1 ? (OWNER_COLORS[e.owner] ?? 0xffffff) : 0xffb347;
      this.add(600 + (i % 4) * 90, now, (k, g) => {
        // A small lit cube: bright top, mid left face, dark right face.
        const cx = p.x + Math.cos(ang) * sp * k;
        const cy = p.y - 10 + Math.sin(ang) * sp * 0.5 * k - 30 * k * (1 - k);
        const s = 3 * (1 - k) + 1.5;
        const c = shadeCube(col);
        g.clear();
        g.poly([cx, cy - s, cx + s, cy - s / 2, cx, cy, cx - s, cy - s / 2]).fill({ color: c.top, alpha: 1 - k });
        g.poly([cx - s, cy - s / 2, cx, cy, cx, cy + s, cx - s, cy + s / 2]).fill({ color: c.left, alpha: 1 - k });
        g.poly([cx + s, cy - s / 2, cx, cy, cx, cy + s, cx + s, cy + s / 2]).fill({ color: c.right, alpha: 1 - k });
      }, p.y);
    }
    // Scorch mark.
    this.add(this.decor ? 9000 : 3500, now, (k, g) => g.clear().ellipse(p.x, p.y + 2, 16 * sc, 7 * sc).fill({ color: 0x000000, alpha: 0.4 * (1 - k) }), -1e6);
    if (e.big && this.decor) {
      for (let i = 0; i < 5; i++) {
        const ox = (i - 2) * 9;
        this.add(2600 + i * 250, now, (k, g) => g.clear().circle(p.x + ox + Math.sin(k * 5 + i) * 4, p.y - 14 - k * 60, 7 + k * 12).fill({ color: 0x3a3a3a, alpha: (1 - k) * 0.5 }), p.y + 1);
      }
    }
    this.shake = Math.max(this.shake, e.big ? 6 : 1.5);
  }

  /**
   * A Monolith or Heartstone falling (SHB-39): its body cracks with light, a teal glow swelling with a white core and
   * flickering facets, for COLOSSUS_CRACK_2D ms; then a great voxel shatter, bigger and longer than any other death: a
   * flash, two shockwave rings, a spray of crystal cubes in its colours and the team colour that fly on arcs, land and lie
   * a while before they fade, glitter, and the ground glowing where it stood. The Heartstone's is the biggest, with a
   * slow ring of light rolling out and a crystal stump left glowing.
   */
  private colossus(e: Extract<SimEvent, { t: 'die' }>, p: { x: number; y: number }, now: number): void {
    const hero = !!UNIT_DEFS[e.kind]?.hero;
    const sc = hero ? COLOSSUS_SCALE_2D.heartstone : COLOSSUS_SCALE_2D.monolith;
    const team = OWNER_COLORS[e.owner] ?? 0xffffff;
    const burst = now + COLOSSUS_CRACK_2D;
    // The crack: an inner glow swelling, its facets flickering, until it bursts.
    this.add(COLOSSUS_CRACK_2D, now, (k, g) => {
      g.clear();
      g.circle(p.x, p.y - 14 * sc, 6 * sc * (0.4 + k)).fill({ color: CRYSTAL_TEAL, alpha: 0.25 + 0.5 * k });
      g.circle(p.x, p.y - 14 * sc, 3 * sc * (0.3 + k)).fill({ color: 0xffffff, alpha: 0.4 + 0.6 * k });
      for (let i = 0; i < 6; i++) {
        const a = i * 1.05 + k * 3;
        const r = 8 * sc * (0.5 + 0.5 * ((i * 0.37 + k * 5) % 1));
        g.circle(p.x + Math.cos(a) * r, p.y - 14 * sc + Math.sin(a) * r * 0.7, 1.5 + 2.5 * k).fill({ color: i % 3 === 2 ? team : CRYSTAL_FRAGMENTS[i % 3]!, alpha: k });
      }
    }, p.y);
    // The flash and two shockwave rings.
    this.add(hero ? 900 : 600, burst, (k, g) => {
      g.clear();
      g.circle(p.x, p.y - 12 * sc, 22 * sc * (0.4 + k)).fill({ color: CRYSTAL_TEAL, alpha: (1 - k) * 0.8 });
      g.circle(p.x, p.y - 12 * sc, 11 * sc * (1 - k)).fill({ color: 0xffffff, alpha: 1 - k });
      g.ellipse(p.x, p.y + 2, 40 * sc * k, 17 * sc * k).stroke({ color: 0xffffff, width: 3, alpha: (1 - k) * 0.85 });
    }, p.y);
    this.add(1200, burst + 120, (k, g) => g.clear().ellipse(p.x, p.y + 2, 56 * sc * k, 24 * sc * k).stroke({ color: CRYSTAL_FRAGMENTS[2]!, width: 3, alpha: (1 - k) * 0.7 }), p.y);
    if (hero) this.add(2600, burst + 250, (k, g) => g.clear().ellipse(p.x, p.y + 2, 90 * sc * k, 38 * sc * k).stroke({ color: CRYSTAL_TEAL, width: 6 * (1 - k) + 1, alpha: (1 - k) * 0.55 }), p.y);
    // Crystal cubes thrown out on arcs; they land, lie a while and fade.
    const n = hero ? HEARTSTONE_FRAGMENTS_2D : COLOSSUS_FRAGMENTS_2D;
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + (e.x % 7);
      const sp = (24 + ((i * 37 + e.x) % 34)) * sc;
      const up = (30 + ((i * 53 + e.y) % 30)) * sc * 0.5;
      const col = i % 4 === 3 ? team : CRYSTAL_FRAGMENTS[i % 3]!;
      const big = i % 3 === 0 ? 1.6 : 1;
      this.add(COLOSSUS_FRAGMENT_MS + (i % 5) * 120, burst, (k, g) => {
        // Flight over the first third of its life, then it lies where it landed, fading at the end.
        const f = Math.min(1, k * 3);
        const cx = p.x + Math.cos(ang) * sp * f;
        const cy = p.y - 10 + Math.sin(ang) * sp * 0.5 * f - up * 4 * f * (1 - f);
        const s = (2.5 + 1.5 * big) * (k < 0.75 ? 1 : 1 - (k - 0.75) / 0.25) + 0.5;
        const c = shadeCube(col);
        g.clear();
        g.poly([cx, cy - s, cx + s, cy - s / 2, cx, cy, cx - s, cy - s / 2]).fill({ color: c.top, alpha: 1 });
        g.poly([cx - s, cy - s / 2, cx, cy, cx, cy + s, cx - s, cy + s / 2]).fill({ color: c.left, alpha: 1 });
        g.poly([cx + s, cy - s / 2, cx, cy, cx, cy + s, cx + s, cy + s / 2]).fill({ color: c.right, alpha: 1 });
      }, p.y);
    }
    // Glitter drifting down.
    for (let i = 0; i < (hero ? 12 : 8); i++) {
      const ox = (((i * 29 + e.x) % 41) - 20) * sc;
      this.add(1400, burst + (i % 4) * 60, (k, g) => g.clear().circle(p.x + ox, p.y - 40 * sc * (1 - k) - 6, 1.6).fill({ color: CRYSTAL_FRAGMENTS[i % 3]!, alpha: 1 - k }), p.y + 1);
    }
    // The ground glows where it stood; the Heartstone leaves a crystal stump glowing a while.
    this.add(this.decor ? 6000 : 3000, burst, (k, g) => g.clear().ellipse(p.x, p.y + 2, 18 * sc, 8 * sc).fill({ color: 0x3b4a7a, alpha: 0.5 * (1 - k) }), -1e6);
    if (hero)
      this.add(7000, burst, (k, g) => {
        const a = k < 0.8 ? 1 : 1 - (k - 0.8) / 0.2;
        g.clear();
        g.ellipse(p.x, p.y, 16, 7).fill({ color: CRYSTAL_TEAL, alpha: 0.35 * a });
        for (const [dx, h, w, c] of [[0, 30, 7, 0], [-9, 20, 5, 2], [9, 22, 5, 1], [4, 14, 4, 3]] as const) {
          const col = c === 3 ? team : CRYSTAL_FRAGMENTS[c]!;
          g.poly([p.x + dx - w, p.y, p.x + dx, p.y - h, p.x + dx + w, p.y, p.x + dx, p.y + w * 0.4]).fill({ color: col, alpha: a });
        }
      }, p.y);
    this.shake = Math.max(this.shake, hero ? 10 : 5);
  }

  /** A dying walker's thrown parts (WLK-11): a leg and its gun tumble out, trailing smoke (Aegis) or ichor (Vrax). */
  private walkerParts(e: Extract<SimEvent, { t: 'die' }>, p: { x: number; y: number }, now: number): void {
    const vrax = e.kind.startsWith('ali_');
    const trail = vrax ? 0x9dff3c : 0x4a4a4a;
    const parts: [number, number, number][] = [[-0.6 + (e.id % 3) * 0.2, 30, 3], [2.4 + (e.id % 2) * 0.3, 38, 2]];
    for (const [ang, sp, w] of parts) {
      this.add(900, now, (k, g) => {
        const x = p.x + Math.cos(ang) * sp * k;
        const y = p.y - 14 + Math.sin(ang) * sp * 0.5 * k - 46 * k * (1 - k);
        const spin = k * 7 + ang;
        g.clear().moveTo(x - Math.cos(spin) * 7, y - Math.sin(spin) * 7).lineTo(x + Math.cos(spin) * 7, y + Math.sin(spin) * 7).stroke({ color: vrax ? 0x6a3f8a : 0x5c6470, width: w + 1 });
        g.circle(x - Math.cos(ang) * 4, y + 3, 3 * (1 - k) + 1).fill({ color: trail, alpha: 0.6 * (1 - k) });
      }, p.y + 1);
    }
  }

  /** A squad run over by a heavy vehicle (BAL-2): a flat puff of dust (Aegis) or ichor (Vrax) and a lasting mark. */
  private crushed(p: { x: number; y: number }, organic: boolean, now: number, crystal = false): void {
    const dust = crystal ? 0xb7e8f0 : organic ? 0x4a6a2a : 0x9a8c72;
    this.add(520, now, (k, g) => g.clear().ellipse(p.x, p.y - 2, 10 + 16 * k, 4 + 6 * k).fill({ color: dust, alpha: (1 - k) * 0.7 }), p.y);
    this.add(this.decor ? 9000 : 3500, now, (k, g) => g.clear().ellipse(p.x, p.y + 2, 13, 5).fill({ color: crystal ? 0x3b4a7a : organic ? 0x3f8a10 : 0x2a2420, alpha: 0.45 * (1 - k) }), -1e6);
    this.shake = Math.max(this.shake, 1);
  }

  /** Crystal shattering (SHB-20): a ring of pale, teal and violet shards flies out and a faint flash fades; `amount` sizes it. */
  private shatter(e: Extract<SimEvent, { t: 'shatter' }>, now: number): void {
    const p = toScreen(e.x, e.y);
    const n = Math.min(14, 5 + Math.floor(e.amount / 40));
    this.add(260, now, (k, g) => g.clear().circle(p.x, p.y - 8, 10 + 14 * k).fill({ color: CRYSTAL_TEAL, alpha: (1 - k) * 0.45 }), p.y);
    for (let i = 0; i < n; i++) {
      const ang = (i / n) * Math.PI * 2 + (e.x % 5);
      const sp = 14 + ((i * 31 + e.y) % 16);
      const col = CRYSTAL_FRAGMENTS[i % 3]!;
      this.add(420 + (i % 3) * 80, now, (k, g) => {
        const x = p.x + Math.cos(ang) * sp * k;
        const y = p.y - 8 + Math.sin(ang) * sp * 0.5 * k - 18 * k * (1 - k);
        const s = 3 * (1 - k) + 1;
        g.clear().poly([x, y - s * 1.6, x + s, y, x, y + s * 1.6, x - s, y]).fill({ color: col, alpha: 1 - k });
      }, p.y);
    }
  }

  private launch(e: Extract<SimEvent, { t: 'launch' }>, now: number): void {
    const p = toScreen(e.x, e.y);
    // A launch site out of sight (SW-2) is not shown: only the target is marked.
    if (!e.unseen)
      this.add(e.delay * TICK_MS, now, (k, g) => {
        g.clear().rect(p.x - 3, p.y - 400 * k - 40, 6, 400 * k).fill({ color: 0xffffff, alpha: 1 - k * 0.4 });
        g.circle(p.x, p.y - 40, 14 * (1 - k) + 4).fill({ color: 0x9ff0ff, alpha: 0.7 });
      }, p.y);
    // The target is marked until the strike lands: a glowing disc and rings pulsing faster as it nears (R3D-16).
    const t = toScreen(e.tx, e.ty);
    const r = (buildingDef(e.kind).superweapon?.radius ?? 3) * 34;
    const color = e.kind.startsWith('ali_') ? 0xb6ff5c : isCrystal(e.kind) ? CRYSTAL_TEAL : 0x8fd8ff;
    this.add(e.delay * TICK_MS, now, (k, g) => {
      const pulse = (k * (3 + 6 * k)) % 1;
      g.clear().ellipse(t.x, t.y, r, r * 0.5).fill({ color, alpha: 0.08 + 0.25 * k });
      g.ellipse(t.x, t.y, r * (1.1 - 0.8 * pulse), r * (1.1 - 0.8 * pulse) * 0.5).stroke({ color, width: 3, alpha: 0.9 - 0.5 * pulse });
      g.rect(t.x - 1 - 3 * k, t.y - 900, 2 + 6 * k, 900).fill({ color: 0xffffff, alpha: 0.15 + 0.5 * k });
    }, t.y);
  }

  private strike(e: Extract<SimEvent, { t: 'strike' }>, now: number): void {
    const p = toScreen(e.x, e.y);
    const r = Math.max(2, e.r) * 34;
    this.add(1100, now, (k, g) => {
      g.clear();
      g.rect(p.x - 10 * (1 - k), p.y - 900, 20 * (1 - k), 900).fill({ color: 0xffffff, alpha: (1 - k) * 0.9 });
      g.ellipse(p.x, p.y, r * (0.2 + k), r * (0.2 + k) * 0.5).fill({ color: 0xffb060, alpha: (1 - k) * 0.55 });
      g.ellipse(p.x, p.y, r * (0.3 + 1.1 * k), r * (0.3 + 1.1 * k) * 0.5).stroke({ color: 0xffffff, width: 4 * (1 - k), alpha: 1 - k });
    }, p.y);
    this.shake = Math.max(this.shake, 14);
  }

  /** Advance and cull effects; returns the current shake offset to apply to the camera. */
  update(now: number): { x: number; y: number } {
    const keep: Fx[] = [];
    for (const f of this.list) {
      const k = (now - f.born) / f.life;
      // A missile of a salvo not yet launched (HERO-7) stays hidden.
      if (f.g.visible !== k >= 0) f.g.visible = k >= 0;
      if (k >= 1) {
        f.g.destroy();
        continue;
      }
      f.step(Math.max(0, k), f.g);
      keep.push(f);
    }
    this.list = keep;
    this.shake *= 0.9;
    if (this.shake < 0.2) this.shake = 0;
    return { x: (Math.sin(now * 0.09) * this.shake) | 0, y: (Math.cos(now * 0.11) * this.shake) | 0 };
  }
}
