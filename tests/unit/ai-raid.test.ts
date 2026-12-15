import { describe, expect, it } from 'vitest';
import { AI, DIFFICULTIES } from '../../src/ai/ai';
import { HarassSquad, SQUAD_ALONE_FROM, SQUAD_DANGER_R, SQUAD_DANGER_RATIO, SQUAD_LATE_FROM, SQUAD_MEND, SQUAD_MENDED, SQUAD_PULL, SQUAD_SET_OUT, SQUAD_SIZE, SQUAD_SIZE_LATE, squadSize, type SquadTarget, type SquadView } from '../../src/ai/raid';
import { unitDef } from '../../src/data/defs';
import { skirmishConfig } from '../../src/data/maps';
import { createGame, FP, snapshot, submit, tick, type BuildingSnap, type Command, type UnitSnap } from '../../src/sim';

/**
 * Raider's harass squad (AI-57, AI-58): the squad module decided on small hand-made views (its members, what it sees, its
 * targets), then the AI training and keeping the squad in a game. Its measured marks (the restated AI-14: first harassment
 * before minute 6, mostly at the economy, more destroyed than lost) are the personality series' (tests/matches/personalities.test.ts).
 */

const unit = (id: number, owner: number, kind: string, tx: number, ty: number, extra: Partial<UnitSnap> = {}): UnitSnap => ({ id, owner, kind, x: tx * FP + FP / 2, y: ty * FP + FP / 2, hp: unitDef(kind).hp, dest: null, load: 0, rank: 0, target: -1, ...extra });
const building = (id: number, owner: number, kind: string, tx: number, ty: number): BuildingSnap => ({ id, owner, kind, tx, ty, hp: 1000, queue: [], repairing: false, rally: null, charge: 0 });

const STAGE = { tx: 20, ty: 20 };
const REFINERY: SquadTarget = { tx: 60, ty: 60, economy: true };
const MEND = { x: 12.5, y: 12.5 };

function view(members: UnitSnap[], o: Partial<SquadView> = {}): SquadView {
  return { player: 0, tick: 6000, mapW: 96, mapH: 96, members, foes: [], enemyBuildings: [], targets: [REFINERY], staging: STAGE, mendAt: () => MEND, ...o };
}

const hornets = (n: number, tx: number, ty: number, extra: Partial<UnitSnap> = {}): UnitSnap[] => [...Array(n)].map((_, i) => unit(1 + i, 0, 'hum_hornet', tx + i, ty, extra));
const squadOf = (members: UnitSnap[]): HarassSquad => {
  const s = new HarassSquad('hum_hornet');
  s.adopt(members, squadSize(0));
  return s;
};
const moves = (cmds: Command[]): Extract<Command, { type: 'move' | 'attackmove' }>[] => cmds.filter((c): c is Extract<Command, { type: 'move' | 'attackmove' }> => c.type === 'move' || c.type === 'attackmove');
const tileOf = (c: { x: number; y: number }): { tx: number; ty: number } => ({ tx: Math.floor(c.x / FP), ty: Math.floor(c.y / FP) });

describe("Raider's harass squad (AI-57)", () => {
  it('AI-57: the squad is three fast attackers, four from minute 8; it takes only its fast attacker, the lowest ids first, up to that size', () => {
    expect([SQUAD_SIZE, SQUAD_SIZE_LATE, SQUAD_LATE_FROM]).toEqual([3, 4, 20 * 60 * 8]);
    expect([squadSize(SQUAD_LATE_FROM - 1), squadSize(SQUAD_LATE_FROM)]).toEqual([3, 4]);
    const s = new HarassSquad('hum_hornet');
    const free = [unit(9, 0, 'hum_hornet', 1, 1), unit(3, 0, 'hum_tank', 1, 1), unit(5, 0, 'hum_hornet', 1, 1), unit(7, 0, 'hum_hornet', 1, 1), unit(4, 0, 'hum_hornet', 1, 1)];
    expect(s.adopt(free, 3)).toEqual([4, 5, 7]);
    expect(s.adopt(free, 3)).toEqual([]);
    expect(s.adopt(free, 4)).toEqual([9]);
  });

  it('AI-57: a Raider AI trains its fast attacker at its first factory ahead of its mix until the squad has three, alive and queued; a Balanced AI trains none ahead of its mix', () => {
    const cfg = skirmishConfig(6, { factions: ['human', 'alien'] });
    const own = (kind: string, tx: number, ty: number) => ({ owner: 0, kind, tx, ty });
    const buildings = [...cfg.buildings!.filter((b) => b.owner !== 0), own('hum_hq', 10, 10), own('hum_reactor', 10, 14), own('hum_reactor', 6, 14), own('hum_refinery', 14, 10), own('hum_barracks', 2, 8), own('hum_factory', 14, 6)];
    const g = createGame({ ...cfg, players: [{ faction: 'human', credits: 20000 }, cfg.players![1]!], buildings, units: (cfg.units ?? []).filter((u) => u.owner !== 0) });
    g.state.tick = 3000;
    const raider = new AI(0, 'human', DIFFICULTIES.hard, cfg.map, 6, 'raider', { standingScout: false });
    const fromFactory: string[] = [];
    // One order a building a decision; the bank refilled, the queues kept (queued Hornets count toward the squad).
    for (let i = 0; i < 12; i++) {
      g.state.players[0]!.credits = 20000;
      for (const c of raider.think(snapshot(g, 0))) {
        if (c.type === 'produce' && g.state.buildings.find((b) => b.id === c.source)?.kind === 'hum_factory') fromFactory.push(c.kind);
        submit(g, c);
      }
      tick(g);
    }
    // Haulers first (AI-43), then the squad's three Hornets ahead of anything else the mix would pick there.
    expect(fromFactory.filter((k) => k !== 'hum_hauler').slice(0, 3)).toEqual(['hum_hornet', 'hum_hornet', 'hum_hornet']);
    const balanced = new AI(0, 'human', DIFFICULTIES.hard, cfg.map, 6, 'balanced', { standingScout: false });
    const g2 = createGame({ ...cfg, players: [{ faction: 'human', credits: 20000 }, cfg.players![1]!], buildings, units: (cfg.units ?? []).filter((u) => u.owner !== 0) });
    g2.state.tick = 3000;
    const bal = balanced.think(snapshot(g2, 0)).filter((c) => c.type === 'produce' && c.kind === 'hum_hornet');
    expect(bal.length).toBe(0);
  });
});

describe('the harass squad hits and runs (AI-58)', () => {
  it('AI-58: from its staging point it sets out with two healthy members (one from minute 4) at its first target, by attack-move, and counts the harassment', () => {
    expect([SQUAD_SET_OUT, SQUAD_ALONE_FROM]).toEqual([2, 20 * 60 * 4]);
    const lone = squadOf(hornets(1, 20, 20));
    expect(moves(lone.turn(view(hornets(1, 20, 20), { tick: SQUAD_ALONE_FROM - 22 }))).some((c) => c.type === 'attackmove')).toBe(false);
    expect(lone.mode).toBe('home');
    const two = hornets(2, 20, 20);
    const s = squadOf(two);
    const cmds = moves(s.turn(view(two, { tick: 3000 })));
    expect(s.mode).toBe('out');
    expect(cmds).toHaveLength(1);
    expect(cmds[0]!.type).toBe('attackmove');
    expect(tileOf(cmds[0]!)).toEqual({ tx: REFINERY.tx, ty: REFINERY.ty });
    expect(cmds[0]!.units.sort()).toEqual([1, 2]);
    expect(s.stats).toMatchObject({ sorties: 1, firstAt: 3000, targets: 1, economy: 1 });
    // With no target it may go for (all guarded, AI-14's rule), it waits at home.
    const idle = squadOf(hornets(3, 20, 20));
    expect(moves(idle.turn(view(hornets(3, 20, 20), { targets: [] })))).toHaveLength(0);
    expect(idle.mode).toBe('home');
  });

  it('AI-58: out, it pulls the whole squad back to its staging point when the armed enemies it sees within 10 tiles are worth 0.75 times it, not for fewer, nor for units that cannot hit it', () => {
    expect([SQUAD_DANGER_R, SQUAD_DANGER_RATIO]).toEqual([10, 0.75]);
    const out = (foes: UnitSnap[]): { s: HarassSquad; cmds: ReturnType<typeof moves> } => {
      const m = hornets(3, 50, 50);
      const s = squadOf(m);
      s.turn(view(hornets(3, 20, 20)));
      expect(s.mode).toBe('out');
      return { s, cmds: moves(s.turn(view(m, { tick: 6100, foes }))) };
    };
    // Three Hornets (3300): four Bulwark Tanks near them (3200) are too many; one is not.
    const many = out([...Array(4)].map((_, i) => unit(100 + i, 1, 'hum_tank', 55, 50 + i)));
    expect(many.s.mode).toBe('back');
    expect(many.cmds.map((c) => [c.type, tileOf(c)])).toEqual([['move', STAGE]]);
    expect(many.s.stats.pullbacks).toBe(1);
    const one = out([unit(100, 1, 'hum_tank', 55, 50)]);
    expect(one.s.mode).toBe('out');
    // Far off (beyond 10 tiles) they do not count.
    expect(out([...Array(4)].map((_, i) => unit(100 + i, 1, 'hum_tank', 50 + SQUAD_DANGER_R + 3, 50 + i))).s.mode).toBe('out');
    // Choirs fly high (SHB-40): Bulwark Tanks cannot hit them, so they are no danger to a Choir squad.
    const choirs = [...Array(3)].map((_, i) => unit(1 + i, 0, 'shb_choir', 50 + i, 50));
    const c = new HarassSquad('shb_choir');
    c.adopt(choirs, 3);
    c.turn(view(choirs.map((u) => ({ ...u, x: 20 * FP, y: 20 * FP }))));
    c.turn(view(choirs, { tick: 6100, foes: [...Array(6)].map((_, i) => unit(100 + i, 1, 'hum_tank', 55, 50 + i)) }));
    expect(c.mode).toBe('out');
  });

  it('AI-58, CMB-22: out, it pulls back when an enemy defence can reach a member; since CMB-22 every defence reaches the high-flying Choir too', () => {
    const m = hornets(3, 50, 50);
    const s = squadOf(m);
    s.turn(view(hornets(3, 20, 20)));
    s.turn(view(m, { tick: 6100, enemyBuildings: [building(500, 1, 'hum_turret', 54, 50)] }));
    expect(s.mode).toBe('back');
    const choirs = [...Array(3)].map((_, i) => unit(1 + i, 0, 'shb_choir', 50 + i, 50));
    const c = new HarassSquad('shb_choir');
    c.adopt(choirs, 3);
    c.turn(view(choirs.map((u) => ({ ...u, x: 20 * FP, y: 20 * FP }))));
    c.turn(view(choirs, { tick: 6100, enemyBuildings: [building(500, 1, 'hum_turret', 54, 50)] }));
    expect(c.mode).toBe('back');
  });

  it('AI-58: it hits and runs: a member whose target is within reach has fired, so it pulls a few tiles back away from the target while reloading, then dives again', () => {
    const at = { tx: 58, ty: 60 };
    const s = squadOf(hornets(2, at.tx, at.ty));
    s.turn(view(hornets(2, 20, 20), { tick: 1000 }));
    const victim = unit(300, 1, 'hum_hauler', 60, 60);
    const firing = hornets(2, at.tx, at.ty, { target: 300 });
    const back = moves(s.turn(view(firing, { tick: 1022, foes: [victim] })));
    expect(back).toHaveLength(1);
    expect(back[0]!.type).toBe('move');
    const to = tileOf(back[0]!);
    // Pulled SQUAD_PULL tiles away from the target, so farther from it than the squad stood.
    expect(Math.hypot(to.tx - 60, to.ty - 60)).toBeGreaterThan(Math.hypot(at.tx + 0.5 - 60, at.ty - 60));
    expect(Math.hypot(to.tx - (at.tx + 0.5), to.ty - at.ty)).toBeLessThanOrEqual(SQUAD_PULL + 1);
    // Reloaded (the Hornet's 6 s barrage, HRN-9, less a second's lead): it dives again.
    const again = moves(s.turn(view(hornets(2, to.tx, to.ty), { tick: 1022 + unitDef('hum_hornet').weapon!.cooldown, foes: [victim] })));
    expect(again.map((c) => c.type)).toEqual(['attackmove']);
  });

  it('AI-58: a member under half health goes home to mend and is out of the squad\'s orders until it is back at 90%', () => {
    expect([SQUAD_MEND, SQUAD_MENDED]).toEqual([0.5, 0.9]);
    const hp = unitDef('hum_hornet').hp;
    const m = hornets(3, 50, 50);
    const s = squadOf(m);
    s.turn(view(hornets(3, 20, 20)));
    const hurt = m.map((u) => (u.id === 1 ? { ...u, hp: Math.floor(hp * 0.4) } : u));
    const cmds = moves(s.turn(view(hurt, { tick: 6100 })));
    const home = cmds.find((c) => c.units.includes(1));
    expect(home?.type).toBe('move');
    expect(home?.units).toEqual([1]);
    expect(tileOf(home!)).toEqual({ tx: Math.floor(MEND.x), ty: Math.floor(MEND.y) });
    expect(s.mending.has(1)).toBe(true);
    // At 80% it is still mending; at 90% it rejoins.
    s.turn(view(m.map((u) => (u.id === 1 ? { ...u, hp: Math.floor(hp * 0.8) } : u)), { tick: 6200 }));
    expect(s.mending.has(1)).toBe(true);
    s.turn(view(m.map((u) => (u.id === 1 ? { ...u, hp: Math.ceil(hp * 0.9) } : u)), { tick: 6300 }));
    expect(s.mending.has(1)).toBe(false);
  });

  it('AI-58: a dead member leaves the squad, and the squad takes a new fast attacker in its place (refilling losses, AI-57)', () => {
    const m = hornets(3, 50, 50);
    const s = squadOf(m);
    s.turn(view(m.slice(1)));
    expect([...s.ids].sort()).toEqual([2, 3]);
    expect(s.adopt([unit(40, 0, 'hum_hornet', 20, 20)], 3)).toEqual([40]);
  });
});
