import { describe, expect, it } from 'vitest';
import { AI, CRUSHER_HEAVY, DEFAULT_RULES, DIFFICULTIES, HEAVY_INFANTRY_FLOOR, heavyInfantryShare, heavyOf, roleOf, wantsHeavy, type Intel } from '../../src/ai/ai';
import { kitOf } from '../../src/ai/kit';
import { rifleOf } from '../../src/ai/steamroll';
import { canCrush, pctOf, trainableAt, UNIT_DEFS, unitDef, type Faction } from '../../src/data/defs';
import { skirmishConfig } from '../../src/data/maps';
import { createGame, FP, snapshot, submit, tick, type Command, type Game, type SimEvent, type UnitSpawn } from '../../src/sim';
import { aiRules } from '../matches/aiRules';
import { open } from './battle';

/** Heavy infantry by faction (spec 036). */
const HEAVY: Record<Faction, string> = { human: 'hum_bastion', alien: 'ali_carapace', crystal: 'shb_facetguard' };
const FACTIONS = Object.keys(HEAVY) as Faction[];
const kinds = Object.keys(UNIT_DEFS);

const game = (units: UnitSpawn[]): Game => createGame({ seed: 1, map: open(30, 30), units });
const unitAt = (g: Game, kind: string, owner: number) => g.state.units.find((u) => u.kind === kind && u.owner === owner);

describe('heavy infantry in the data (spec 036)', () => {
  it('HVY-1: one heavy infantry squad per faction, a pair trained at the barracks once the lab stands, heavy armour, range 7, ground only, faster than its rifle and anti-armour infantry', () => {
    for (const f of FACTIONS) {
      const k = HEAVY[f];
      const d = unitDef(k);
      const kit = kitOf(f);
      expect(kinds.filter((x) => unitDef(x).faction === f && unitDef(x).role === 'heavyinf'), f).toEqual([k]);
      expect(d).toMatchObject({ faction: f, role: 'heavyinf', builtAt: kit.barracks, requires: [kit.lab], armor: 'heavy', squad: 2, uncrushable: true });
      expect(d.hero).toBeFalsy();
      expect(d.walker).toBeFalsy();
      expect(d.crusher).toBeFalsy();
      expect(d.air).toBeFalsy();
      expect(d.weapon).toMatchObject({ range: 7, antiAir: false, antiGround: true });
      expect(trainableAt(kit.barracks)).toContain(k);
      // Faster than every slower squad of its faction: its rifles and anti-armour (the Vrax Skitterer, a raider, stays fastest).
      const plain = kinds.filter((x) => unitDef(x).faction === f && (unitDef(x).role === 'infantry' || unitDef(x).role === 'antiarmor') && (unitDef(x).squad ?? 1) > 1);
      expect(plain.length, f).toBeGreaterThan(0);
      for (const x of plain) expect(d.speed, `${k} vs ${x}`).toBeGreaterThan(unitDef(x).speed);
      // The AI's basic infantry is still the rifle squad, not the heavy one.
      expect(rifleOf(f)).not.toBe(k);
    }
    expect(rifleOf('human')).toBe('hum_rifleman');
    expect(rifleOf('alien')).toBe('ali_skitter');
    expect(rifleOf('crystal')).toBe('shb_shardling');
  });

  // Owner's round 14 (HVY-9, spec 043): strong against light armour too, 110% (the Facetguard 100%; was at most 60%).
  it('HVY-3, HVY-9: a tank-stopper: its weapon does 140% or more to heavy armour and 100% or more to light; tougher than any tier 1 or 2 infantry squad', () => {
    const squads = kinds.filter((x) => (unitDef(x).squad ?? 1) > 1 && unitDef(x).role !== 'heavyinf');
    expect(squads.length).toBeGreaterThan(3);
    for (const f of FACTIONS) {
      const w = unitDef(HEAVY[f]).weapon!;
      const d = unitDef(HEAVY[f]);
      expect(pctOf(w, 'heavy'), f).toBeGreaterThanOrEqual(140);
      expect(pctOf(w, 'light'), f).toBeGreaterThanOrEqual(100);
      for (const s of squads) expect(d.hp, `${HEAVY[f]} vs ${s}`).toBeGreaterThan(unitDef(s).hp);
    }
  });
});

describe('heavy infantry cannot be crushed by tanks (HVY-2), walkers crush it (WLK-16)', () => {
  it('HVY-2, WLK-16: no tank crushes heavy infantry; every walker and every hero does; tanks and walkers still crush the other squads', () => {
    const crushers = kinds.filter((k) => unitDef(k).crusher);
    for (const f of FACTIONS)
      for (const c of crushers) {
        if (unitDef(c).faction === f) continue;
        expect(canCrush(c, HEAVY[f]), `${c} ${HEAVY[f]}`).toBe(!!unitDef(c).hero || !!unitDef(c).walker);
      }
    expect(canCrush('hum_tank', 'ali_skitter')).toBe(true);
    expect(canCrush('ali_thresher', 'hum_rifleman')).toBe(true);
    expect(canCrush('hum_paladin', 'ali_carapace')).toBe(true);
    expect(canCrush('ali_strider', 'hum_bastion')).toBe(true);
  });

  /** Drive enemy `crusher` (player 1) straight through a `victim` squad (player 0): crushed deaths and whether the victim lives. */
  function driveThrough(crusher: string, victim: string): { crushed: number; alive: boolean; passed: boolean } {
    const g = game([
      { owner: 1, kind: crusher, tx: 5, ty: 10 },
      { owner: 0, kind: victim, tx: 9, ty: 10 },
    ]);
    const v = unitAt(g, victim, 0)!;
    submit(g, { type: 'move', player: 1, units: [unitAt(g, crusher, 1)!.id], x: 14 * FP + FP / 2, y: 10 * FP + FP / 2 });
    let crushed = 0;
    for (let i = 0; i < 60; i++) {
      tick(g);
      for (const e of g.state.events as SimEvent[]) if (e.t === 'die' && e.crushed) crushed++;
    }
    const c = unitAt(g, crusher, 1);
    return { crushed, alive: unitAt(g, victim, 0) !== undefined, passed: c !== undefined && c.x > v.x };
  }

  it('HVY-2: a Bulwark Tank driving through a Bastion squad crushes no one; through a Rifleman squad it does', () => {
    expect(driveThrough('hum_tank', 'hum_bastion')).toMatchObject({ crushed: 0, alive: true, passed: true });
    expect(driveThrough('hum_tank', 'hum_rifleman')).toMatchObject({ crushed: 1, alive: false });
  });

  it('HVY-2, WLK-16: a tank cannot crush heavy infantry; a walker and a hero can', () => {
    expect(driveThrough('ali_thresher', 'shb_facetguard').crushed).toBe(1);
    expect(driveThrough('ali_brute', 'hum_bastion').crushed).toBe(0);
    expect(driveThrough('hum_paladin', 'ali_carapace').crushed).toBe(1);
  });
});

describe('the AI trains heavy infantry (HVY-4)', () => {
  const intel = (crushers: number): Intel => ({ air: 0, heavy: crushers, light: 1 - crushers, squads: 1 - crushers, crushers, total: 10 });

  it('HVY-4: its own AI role; the share is about an eighth of the army value, a fifth against a crusher-heavy enemy; never before the cheap squads have their floor', () => {
    for (const f of FACTIONS) expect(roleOf(unitDef(HEAVY[f]))).toBe('hvy');
    expect(heavyOf(trainableAt('hum_barracks'))).toBe('hum_bastion');
    expect(heavyOf(trainableAt('ali_nest'))).toBe('ali_carapace');
    expect(heavyOf(trainableAt('shb_garden'))).toBe('shb_facetguard');
    expect(heavyOf(trainableAt('hum_factory'))).toBeNull();
    expect(CRUSHER_HEAVY).toBe(0.3);
    expect(heavyInfantryShare(intel(0))).toBe(0.12);
    expect(heavyInfantryShare(intel(0.29))).toBe(0.12);
    expect(heavyInfantryShare(intel(0.3))).toBe(0.2);
    expect(heavyInfantryShare({ air: 0, heavy: 0, light: 0, total: 0 })).toBe(0.12);
    const B = 'hum_bastion';
    const cost = unitDef(B).cost;
    // Due while its heavy infantry is under the share of the army's value with this one added.
    expect(wantsHeavy(0, 3000, 0.12, B, HEAVY_INFANTRY_FLOOR)).toBe(true);
    expect(wantsHeavy(cost, 3000, 0.12, B, HEAVY_INFANTRY_FLOOR)).toBe(false);
    expect(wantsHeavy(cost, 3000, 0.2, B, HEAVY_INFANTRY_FLOOR)).toBe(true);
    // Not before the cheap squads' floor.
    expect(wantsHeavy(0, 3000, 0.12, B, HEAVY_INFANTRY_FLOOR - 1)).toBe(false);
  });

  it('HVY-4, HAR-6: the AI rule `heavies` is on by default and can be switched off for measurement', () => {
    expect(DEFAULT_RULES.heavies).toBe(true);
    expect(aiRules('heavies:0')).toEqual({ heavies: false });
  });

  /** A built-up base with its lab for `faction` (player 0) on seed 6, with enemies `foes` in sight of it. */
  function base(faction: 'human' | 'alien', foes: string[], lab = true): Game {
    const cfg = skirmishConfig(6, { factions: [faction, faction === 'human' ? 'alien' : 'human'] });
    const spots = [...Array(24)].map((_, i) => ({ tx: 16 + (i % 6) * 4, ty: 4 + Math.floor(i / 6) * 4 }));
    let next = 0;
    const put = (kind: string, n: number) => [...Array(n)].map(() => ({ owner: 0, kind, ...spots[next++]! }));
    const k = kitOf(faction);
    const army = faction === 'human' ? ['hum_buggy', 'hum_tank', 'hum_tank', 'hum_rifleman', 'hum_rocketeer'] : ['ali_stalker', 'ali_brute', 'ali_brute', 'ali_skitter', 'ali_spitter'];
    const buildings = [...cfg.buildings!.filter((b) => b.owner !== 0), { owner: 0, kind: k.hq, tx: 10, ty: 10 }, ...put(k.power, 8), ...put(k.refinery, 3), ...put(k.barracks, 2), ...put(k.factory, 2), ...(lab ? put(k.lab, 1) : [])];
    const units = [
      ...(cfg.units ?? []).filter((u) => u.owner !== 0),
      ...[...Array(8)].map((_, i) => ({ owner: 0, kind: k.hauler, tx: 12 + i, ty: 16 })),
      ...army.map((kind, i) => ({ owner: 0, kind, tx: 22 + i, ty: 20 })),
      ...foes.map((kind, i) => ({ owner: 1, kind, tx: 22 + (i % 5), ty: 24 + Math.floor(i / 5) })),
    ];
    const g = createGame({ ...cfg, players: [{ faction, credits: 20000 }, cfg.players![1]!], buildings, units });
    g.state.tick = 7000;
    return g;
  }

  /** Every combat unit kind a hard Balanced AI orders over some decisions, with the bank refilled each time. */
  function orders(faction: 'human' | 'alien', foes: string[], lab = true, rules = {}): string[] {
    const g = base(faction, foes, lab);
    const ai = new AI(0, faction, DIFFICULTIES.hard, g.state.cfg.map, 6, 'balanced', { rules });
    const out: string[] = [];
    for (let i = 0; i < 300; i++) {
      g.state.players[0]!.credits = 20000;
      for (const c of ai.think(snapshot(g, 0))) {
        if (c.type === 'produce' && UNIT_DEFS[c.kind] && unitDef(c.kind).weapon && unitDef(c.kind).capacity === undefined) out.push(c.kind);
        // Keep the lab unbuilt when asked: drop the structures it orders.
        if (lab || c.type !== 'produce' || UNIT_DEFS[c.kind]) submit(g, c as Command);
      }
      for (const u of g.state.units) if (u.owner === 1) u.path = [];
      tick(g);
    }
    return out;
  }
  const heavyValueShare = (list: string[]): number => {
    const v = (f: (k: string) => boolean): number => list.filter(f).reduce((s, k) => s + unitDef(k).cost, 0);
    return v((k) => unitDef(k).role === 'heavyinf') / v(() => true);
  };

  it('HVY-4: a hard AI with its lab trains heavy infantry, about its share of what it orders, and more against crushers', () => {
    const plain = { human: ['ali_skitter', 'ali_skitter', 'ali_spitter', 'ali_spitter', 'ali_stalker'], alien: ['hum_rifleman', 'hum_rifleman', 'hum_rocketeer', 'hum_rocketeer', 'hum_buggy'] };
    const crushers = { human: ['ali_brute', 'ali_brute', 'ali_brute', 'ali_skitter', 'ali_spitter'], alien: ['hum_tank', 'hum_tank', 'hum_tank', 'hum_rifleman', 'hum_rocketeer'] };
    for (const f of ['human', 'alien'] as const) {
      const o = orders(f, plain[f]);
      expect(o, f).toContain(HEAVY[f]);
      const share = heavyValueShare(o);
      expect(share, `${f}: ${o.join(',')}`).toBeGreaterThan(0.06);
      expect(share, `${f}: ${o.join(',')}`).toBeLessThan(0.2);
      const more = heavyValueShare(orders(f, crushers[f]));
      expect(more, f).toBeGreaterThan(share);
    }
  }, 120_000);

  it('HVY-4: without its lab, or with the rule `heavies` off, it trains none', () => {
    expect(orders('human', ['ali_skitter'], false)).not.toContain('hum_bastion');
    expect(orders('alien', ['hum_rifleman'], true, { heavies: false })).not.toContain('ali_carapace');
  }, 120_000);
});
