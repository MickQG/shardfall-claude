import { buildingDef, mayHit, UNIT_DEFS, unitDef, type Faction } from '../data/defs';
import { FP, maxHpOf, type BuildingSnap, type Command, type UnitSnap } from '../sim';
import { armyPower, edgeDist } from './strength';

/**
 * Raider's harass squad (AI-57, AI-58; owner, round 10: "Raider personality would be building these fast attacking units to
 * harras base and harvesters while trying to minimize their losses and building army in the background"). A small squad of
 * its faction's fast attackers that hits and runs at the enemy economy all game, apart from its army: it never joins a
 * wave and no threat to the base calls it home. The AI picks its targets (AI-14's economy targets, passing over guarded
 * ones) and where its members mend; this module decides the squad's moves. Plain data in, ordinary commands out;
 * deterministic (no clock, no randomness).
 */

/** The squad Raider keeps: SQUAD_SIZE fast attackers, SQUAD_SIZE_LATE from SQUAD_LATE_FROM on (AI-57). */
export const SQUAD_SIZE = 3;
export const SQUAD_SIZE_LATE = 4;
export const SQUAD_LATE_FROM = 20 * 60 * 8;
/** It sets out with SQUAD_SET_OUT healthy members, or with one from SQUAD_ALONE_FROM on, so its first harassment comes early (AI-14 as restated in spec 039). */
export const SQUAD_SET_OUT = 2;
export const SQUAD_ALONE_FROM = 20 * 60 * 4;
/** It pulls back to its staging point when the armed enemy units it sees within SQUAD_DANGER_R tiles are worth SQUAD_DANGER_RATIO times it or more (AI-58). */
export const SQUAD_DANGER_R = 10;
export const SQUAD_DANGER_RATIO = 0.75;
/** ... or when an enemy defence reaches within SQUAD_DEFENCE_SLACK tiles of a member (AI-58). */
export const SQUAD_DEFENCE_SLACK = 1;
/** After pulling back it waits at least SQUAD_BACK_HOLD ticks before it sets out again, and passes over targets within SQUAD_AVOID_R tiles of where it pulled back from for SQUAD_AVOID ticks. */
export const SQUAD_BACK_HOLD = 20 * 8;
export const SQUAD_AVOID_R = 8;
export const SQUAD_AVOID = 20 * 60;
/** Between dives it pulls SQUAD_PULL tiles back while its weapons reload, diving again SQUAD_RELOAD_LEAD ticks before they are ready (AI-58). */
export const SQUAD_PULL = 4;
export const SQUAD_RELOAD_LEAD = 20;
/** A member under SQUAD_MEND of its health goes home to mend and rejoins at SQUAD_MENDED (AI-58). */
export const SQUAD_MEND = 0.5;
export const SQUAD_MENDED = 0.9;
/** Its orders are renewed at most every SQUAD_STEP ticks unless what it does changes. */
export const SQUAD_STEP = 40;
/** A target is done once the squad is within SQUAD_DONE_R tiles of it and sees nothing of the enemy within SQUAD_SEE_R tiles. */
export const SQUAD_DONE_R = 3;
export const SQUAD_SEE_R = 6;
/** Harass targets chosen before this tick count for the restated AI-14 (more than half of them on the economy). */
export const SQUAD_EARLY = 20 * 60 * 12;

/** The squad it wants now (AI-57). */
export const squadSize = (tick: number): number => (tick >= SQUAD_LATE_FROM ? SQUAD_SIZE_LATE : SQUAD_SIZE);

/**
 * A faction's fast attacker (AI-57, AI-59), or null: of the kinds `trainable`, the non-crushing, non-hero tank (the Aegis
 * Hornet, the Shardborn Choir), else the hover tank that fires its lance on the move (the Vrax Glare Skimmer).
 */
export function fastAttackerOf(trainable: readonly string[]): string | null {
  const tank = trainable.find((u) => unitDef(u).role === 'tank' && !unitDef(u).hero && !unitDef(u).crusher);
  return tank ?? trainable.find((u) => unitDef(u).firesMoving && unitDef(u).weapon?.type === 'lance') ?? null;
}

/** A faction's fast attacker, from every kind it has (AI-57). */
export const fastAttacker = (faction: Faction): string | null => fastAttackerOf(Object.keys(UNIT_DEFS).filter((k) => unitDef(k).faction === faction));

/** Whether a weapon (on a unit or building) can hit a unit of this kind. */
function hits(w: { type: Parameters<typeof mayHit>[0]; antiAir: boolean; antiGround: boolean; highReach?: boolean } | undefined, hero: boolean, kind: string): boolean {
  if (!w) return false;
  const d = unitDef(kind);
  return (d.armor === 'air' ? w.antiAir : w.antiGround) && mayHit(w.type, hero, d.hitOnlyBy, !!w.highReach);
}

/** Whether an enemy unit of kind `foe` can hit a unit of kind `kind`. */
export const unitHits = (foe: string, kind: string): boolean => {
  const d = unitDef(foe);
  return hits(d.weapon, !!d.hero, kind) || hits(d.weapon2, !!d.hero, kind);
};

/** Ticks from one shot of a burst to the next burst being ready. */
const reload = (kind: string): number => {
  const w = unitDef(kind).weapon;
  if (!w) return 0;
  return w.cooldown + (w.salvo ? (w.salvo.count - 1) * w.salvo.gap : 0);
};

/** A harass target (AI-58): a point, and whether it is on the enemy economy. */
export interface SquadTarget {
  tx: number;
  ty: number;
  economy: boolean;
}

/** What the squad sees and may go for at one decision. */
export interface SquadView {
  player: number;
  tick: number;
  /** The map's size (tiles): its orders stay on it. */
  mapW: number;
  mapH: number;
  /** Its members alive now (the AI's units whose ids it holds). */
  members: readonly UnitSnap[];
  /** The enemy units it sees. */
  foes: readonly UnitSnap[];
  /** The enemy buildings it knows: seen now or remembered. */
  enemyBuildings: readonly BuildingSnap[];
  /** Its targets, the first preferred, already passing over guarded ones (AI-14's raid target rule). */
  targets: readonly SquadTarget[];
  /** Where it gathers and pulls back to (tiles). */
  staging: { tx: number; ty: number };
  /** Where a member mends (tiles): a Motor Pool for a Hornet, a Monolith or home for a Choir, home for a Skimmer. */
  mendAt: (u: UnitSnap) => { x: number; y: number };
}

/** What the squad has done (restated AI-14): set-outs, the first one's tick, and its targets chosen before SQUAD_EARLY and how many were economy. */
export interface SquadStats {
  sorties: number;
  firstAt: number;
  targets: number;
  economy: number;
  pullbacks: number;
}

export class HarassSquad {
  readonly ids = new Set<number>();
  /** Members going home to mend (AI-58). */
  readonly mending = new Set<number>();
  /** 'home': gathering at its staging point; 'out': harassing; 'back': pulled back to its staging point. */
  mode: 'home' | 'out' | 'back' = 'home';
  target: SquadTarget | null = null;
  readonly stats: SquadStats = { sorties: 0, firstAt: -1, targets: 0, economy: 0, pullbacks: 0 };
  /** When each member last fired, as far as the AI can tell (its target within reach at a decision). */
  private fired = new Map<number, number>();
  private backUntil = -1;
  private avoid: { x: number; y: number; until: number }[] = [];
  private last = { tick: -Infinity, kind: '', x: 0, y: 0 };
  private mendOrder = new Map<number, number>();

  constructor(private readonly kind: string | null) {}

  /** Takes free fast attackers into the squad until it has `size` members (AI-57); returns those taken. */
  adopt(free: readonly UnitSnap[], size: number): number[] {
    const taken: number[] = [];
    for (const u of [...free].sort((a, b) => a.id - b.id)) {
      if (this.ids.size >= size) break;
      if (u.kind !== this.kind || this.ids.has(u.id)) continue;
      this.ids.add(u.id);
      taken.push(u.id);
    }
    return taken;
  }

  /** One decision: the squad's orders (AI-58). */
  turn(v: SquadView): Command[] {
    const out: Command[] = [];
    const alive = new Set(v.members.map((u) => u.id));
    for (const id of [...this.ids]) if (!alive.has(id)) this.forget(id);
    this.avoid = this.avoid.filter((a) => a.until > v.tick);
    const move = (type: 'move' | 'attackmove', units: readonly UnitSnap[], x: number, y: number): void => {
      const tx = Math.max(0, Math.min(v.mapW - 1, Math.floor(x)));
      const ty = Math.max(0, Math.min(v.mapH - 1, Math.floor(y)));
      if (units.length > 0) out.push({ type, player: v.player, units: units.map((u) => u.id), x: tx * FP + FP / 2, y: ty * FP + FP / 2 });
    };
    // Members under half health go home to mend, and rejoin at 90%.
    for (const u of v.members) {
      const f = u.hp / maxHpOf(u.kind, u.rank);
      if (f < SQUAD_MEND) this.mending.add(u.id);
      else if (f >= SQUAD_MENDED) this.mending.delete(u.id);
      if (!this.mending.has(u.id)) {
        this.mendOrder.delete(u.id);
        continue;
      }
      const at = v.mendAt(u);
      const there = u.dest !== null && Math.hypot(u.dest[0] + 0.5 - at.x, u.dest[1] + 0.5 - at.y) <= 1.5;
      if (!there && v.tick - (this.mendOrder.get(u.id) ?? -Infinity) >= SQUAD_STEP) {
        this.mendOrder.set(u.id, v.tick);
        move('move', [u], at.x, at.y);
      }
    }
    const active = v.members.filter((u) => !this.mending.has(u.id));
    const stage = { x: v.staging.tx + 0.5, y: v.staging.ty + 0.5 };
    if (active.length === 0) {
      this.mode = 'home';
      return out;
    }
    const cx = active.reduce((s, u) => s + u.x, 0) / active.length / FP;
    const cy = active.reduce((s, u) => s + u.y, 0) / active.length / FP;
    // What it may run into: armed enemy units that can hit a member, and enemy defences in reach of one.
    const armed = v.foes.filter((f) => active.some((u) => unitHits(f.kind, u.kind)) && unitDef(f.kind).capacity === undefined);
    const near = armed.filter((f) => Math.hypot(f.x / FP - cx, f.y / FP - cy) <= SQUAD_DANGER_R);
    const power = armyPower(active);
    const defended = v.enemyBuildings.some((b) => {
      const w = buildingDef(b.kind).weapon;
      return !!w && active.some((u) => hits(w, false, u.kind) && edgeDist(b, u.x / FP, u.y / FP) <= w.range + SQUAD_DEFENCE_SLACK);
    });
    const order = (kind: 'move' | 'attackmove', x: number, y: number, force = false): void => {
      const same = this.last.kind === kind && Math.hypot(this.last.x - x, this.last.y - y) <= 1.5;
      if (!force && same && v.tick - this.last.tick < SQUAD_STEP) return;
      this.last = { tick: v.tick, kind, x, y };
      move(kind, active, x, y);
    };
    if (this.mode === 'out' && (defended || (near.length > 0 && armyPower(near) >= SQUAD_DANGER_RATIO * power))) {
      // Too much for it, or under a defence's guns: the whole squad pulls back to its staging point (AI-58).
      this.mode = 'back';
      this.stats.pullbacks++;
      this.backUntil = v.tick + SQUAD_BACK_HOLD;
      this.avoid.push({ x: cx, y: cy, until: v.tick + SQUAD_AVOID });
      if (this.target) this.avoid.push({ x: this.target.tx, y: this.target.ty, until: v.tick + SQUAD_AVOID });
      this.target = null;
      order('move', stage.x, stage.y, true);
      return out;
    }
    if (this.mode === 'back') {
      if (v.tick < this.backUntil || Math.hypot(cx - stage.x, cy - stage.y) > SQUAD_PULL + 2) {
        order('move', stage.x, stage.y);
        return out;
      }
      this.mode = 'home';
    }
    const open = v.targets.filter((t) => !this.avoid.some((a) => Math.hypot(a.x - t.tx, a.y - t.ty) <= SQUAD_AVOID_R));
    const choose = (t: SquadTarget): void => {
      this.target = t;
      this.stats.targets += v.tick < SQUAD_EARLY ? 1 : 0;
      if (v.tick < SQUAD_EARLY && t.economy) this.stats.economy++;
    };
    if (this.mode === 'home') {
      const ready = active.length >= SQUAD_SET_OUT || v.tick >= SQUAD_ALONE_FROM;
      const t = open[0];
      if (!ready || !t) {
        if (Math.hypot(cx - stage.x, cy - stage.y) > SQUAD_PULL) order('move', stage.x, stage.y);
        return out;
      }
      this.mode = 'out';
      this.stats.sorties++;
      if (this.stats.firstAt < 0) this.stats.firstAt = v.tick;
      choose(t);
      order('attackmove', t.tx + 0.5, t.ty + 0.5, true);
      return out;
    }
    // Out: keep to its target while it is still one of its targets (a hauler moves: follow the nearest); else the next.
    const cur = this.target;
    const still = cur ? open.find((t) => Math.hypot(t.tx - cur.tx, t.ty - cur.ty) <= SQUAD_AVOID_R / 2) : undefined;
    const quiet = v.foes.every((f) => Math.hypot(f.x / FP - cx, f.y / FP - cy) > SQUAD_SEE_R) && !v.enemyBuildings.some((b) => edgeDist(b, cx, cy) <= SQUAD_SEE_R && !buildingDef(b.kind).weapon);
    const done = cur !== null && Math.hypot(cx - cur.tx - 0.5, cy - cur.ty - 0.5) <= SQUAD_DONE_R && quiet;
    if (done && cur) this.avoid.push({ x: cur.tx, y: cur.ty, until: v.tick + SQUAD_AVOID });
    if (!still || done) {
      const next = open.find((t) => !cur || Math.hypot(t.tx - cur.tx, t.ty - cur.ty) > SQUAD_DONE_R || !done);
      if (!next) {
        this.mode = 'back';
        this.backUntil = v.tick;
        this.target = null;
        order('move', stage.x, stage.y, true);
        return out;
      }
      if (!cur || Math.hypot(next.tx - cur.tx, next.ty - cur.ty) > SQUAD_AVOID_R / 2) choose(next);
      else this.target = next;
    } else this.target = still;
    const t = this.target as SquadTarget;
    // Hit and run: a member whose target is within reach has fired; while most of the squad reloads it pulls back a few
    // tiles, away from what it fights, then dives again.
    const byId = new Map([...v.foes.map((f) => [f.id, { x: f.x / FP, y: f.y / FP }] as const), ...v.enemyBuildings.map((b) => [b.id, { x: b.tx + buildingDef(b.kind).w / 2, y: b.ty + buildingDef(b.kind).h / 2 }] as const)]);
    for (const u of active) {
      const at = u.target >= 0 ? byId.get(u.target) : undefined;
      const r = unitDef(u.kind).weapon?.range ?? 0;
      const was = this.fired.get(u.id) ?? -Infinity;
      if (at && Math.hypot(at.x - u.x / FP, at.y - u.y / FP) <= r + 1 && v.tick - was >= reload(u.kind)) this.fired.set(u.id, v.tick);
    }
    const reloading = active.filter((u) => v.tick - (this.fired.get(u.id) ?? -Infinity) < reload(u.kind) - SQUAD_RELOAD_LEAD);
    if (reloading.length * 2 > active.length) {
      const from = near.length > 0 ? { x: near.reduce((s, f) => s + f.x, 0) / near.length / FP, y: near.reduce((s, f) => s + f.y, 0) / near.length / FP } : { x: t.tx + 0.5, y: t.ty + 0.5 };
      const dx = cx - from.x;
      const dy = cy - from.y;
      const l = Math.hypot(dx, dy);
      // Straight away from what it fights, or toward its staging point when it stands on it.
      const away = l > 0.5 ? { x: dx / l, y: dy / l } : { x: (stage.x - cx) / (Math.hypot(stage.x - cx, stage.y - cy) || 1), y: (stage.y - cy) / (Math.hypot(stage.x - cx, stage.y - cy) || 1) };
      order('move', cx + away.x * SQUAD_PULL, cy + away.y * SQUAD_PULL, this.last.kind !== 'move');
      return out;
    }
    order('attackmove', t.tx + 0.5, t.ty + 0.5, this.last.kind !== 'attackmove');
    return out;
  }

  private forget(id: number): void {
    this.ids.delete(id);
    this.mending.delete(id);
    this.fired.delete(id);
    this.mendOrder.delete(id);
  }
}
