import { describe, expect, it } from 'vitest';
import { AI, chooseUnitKind, DIFFICULTIES, roleOf, walkerShare, type Intel, type Role } from '../../src/ai/ai';
import { kitOf } from '../../src/ai/kit';
import { CHOIR_MAX, CHOIR_PER, MenderPlan, menderOf, mendersWanted, supportRule } from '../../src/ai/menders';
import { buildingDef, UNIT_DEFS, unitDef, type Faction } from '../../src/data/defs';
import { skirmishConfig } from '../../src/data/maps';
import { HIGH_FLYER } from '../../src/data/shardborn';
import { createGame, FP, snapshot, submit, tick, type UnitSnap } from '../../src/sim';

/**
 * The AI plays the Shardborn its own way (spec 035, milestone 2): the rules read from the data (a refinery that mines, a
 * unit that links, a channelled laser), checked on small cases. The measured marks are the match series' (SHB-21 series,
 * tests/matches/shardborn.test.ts).
 */

/** The Shardborn kinds a Geode Forge and a Facet Garden train for the mix (not the hauler, hero, Choir, walker or heavy infantry, HVY-4). */
const MIX = Object.entries(UNIT_DEFS)
  .filter(([, d]) => d.faction === 'crystal' && d.capacity === undefined && !d.hero && !d.repair && !d.walker && d.role !== 'heavyinf')
  .map(([k]) => k);

/** Twenty picks in a row from the Shardborn mix against what was seen: how many of each kind. */
function picks(intel: Intel, n = 20): Record<string, number> {
  const counts: Record<Role, number> = { inf: 0, at: 0, tank: 0, art: 0, air: 0, scout: 1, walker: 0, hvy: 0 };
  const out: Record<string, number> = {};
  for (let i = 0; i < n; i++) {
    const k = chooseUnitKind(MIX, counts, intel, undefined, 2) as string;
    out[k] = (out[k] ?? 0) + 1;
    counts[roleOf(unitDef(k))]++;
  }
  return out;
}
const none: Intel = { air: 0, heavy: 0, light: 0, squads: 0, total: 0 };
const share = (p: Record<string, number>, kinds: readonly string[]): number => kinds.reduce((s, k) => s + (p[k] ?? 0), 0);

describe('SHB-29: the Shardborn mix answers what the AI has seen', () => {
  it('SHB-29: enemy aircraft bring Splinters and Flickers, the anti-air kinds', () => {
    const base = picks({ ...none, light: 0.5, total: 10 });
    const air = picks({ ...none, air: 0.5, light: 0.5, total: 10 });
    expect(share(air, ['shb_lancer', 'shb_flicker'])).toBeGreaterThan(share(base, ['shb_lancer', 'shb_flicker']));
    for (const k of ['shb_lancer', 'shb_flicker']) expect(unitDef(k).weapon?.antiAir).toBe(true);
  });

  it('SHB-40: aircraft only rockets and heroes hit (the Flicker) bring the Splinter, not the Flicker, whose prism cannot touch them; an Aegis AI answers them with Rocketeers, not Riflemen', () => {
    const base = picks({ ...none, light: 0.5, total: 10 });
    const warded = picks({ ...none, air: 0.5, light: 0.5, total: 10, warded: { share: 0.5, limit: HIGH_FLYER } });
    expect(warded['shb_lancer'] ?? 0).toBeGreaterThan(base['shb_lancer'] ?? 0);
    expect(warded['shb_flicker'] ?? 0).toBeLessThanOrEqual(base['shb_flicker'] ?? 0);
    // The Aegis barracks: against aircraft anyone may hit both earn the anti-air premium; against the Flicker only the Rocketeer.
    const counts: Record<Role, number> = { inf: 0, at: 0, tank: 0, art: 0, air: 0, scout: 0, walker: 0, hvy: 0 };
    const intel: Intel = { ...none, air: 1, total: 10 };
    expect(chooseUnitKind(['hum_rifleman', 'hum_rocketeer'], counts, intel)).toBe('hum_rifleman');
    expect(chooseUnitKind(['hum_rifleman', 'hum_rocketeer'], counts, { ...intel, warded: { share: 1, limit: HIGH_FLYER } })).toBe('hum_rocketeer');
  });

  it('SHB-29: enemy armour brings Splinters and Lens Arrays, beside the Geodes the mix leans on', () => {
    const base = picks({ ...none, light: 0.6, total: 10 });
    const armour = picks({ ...none, heavy: 0.8, total: 10 });
    expect(share(armour, ['shb_lancer', 'shb_lens'])).toBeGreaterThan(share(base, ['shb_lancer', 'shb_lens']));
    expect(armour['shb_geode'] ?? 0).toBeGreaterThanOrEqual(4);
    // Against armour the walker share (the Monolith) rises too (WLK-7).
    expect(walkerShare('doomsday', true)).toBeGreaterThan(walkerShare('doomsday', false));
  });

  it('SHB-29: enemy infantry brings Shardlings and Geodes, the crushers', () => {
    const base = picks({ ...none, heavy: 0.6, total: 10 });
    const inf = picks({ ...none, light: 0.9, squads: 0.9, total: 10 });
    expect(share(inf, ['shb_shardling', 'shb_geode'])).toBeGreaterThan(share(base, ['shb_shardling', 'shb_geode']));
    expect(unitDef('shb_geode').crusher).toBe(true);
  });

  it('SHB-29: a resonant Balanced AI keeps the walker share Doomsday keeps (the Monolith), higher against armour', () => {
    expect(walkerShare('doomsday', false)).toBeGreaterThan(walkerShare('balanced', false));
    expect(walkerShare('doomsday', true)).toBeGreaterThan(walkerShare('doomsday', false));
  });
});

/** Plays an AI for player 0 with player 1 idle, on Crossroads, and returns the game and the map's starting shards. */
function solo(faction: Faction, ticks: number): { game: ReturnType<typeof createGame>; seed: readonly number[] } {
  const cfg = skirmishConfig(1, { factions: [faction, 'human'], bonuses: [15, 0], map: 'crossroads' });
  const game = createGame(cfg);
  const ai = new AI(0, faction, DIFFICULTIES.hard, cfg.map, 1);
  while (game.state.tick < ticks) {
    if (game.state.tick % 8 === 0) for (const c of ai.think(snapshot(game, 0))) submit(game, c);
    tick(game);
  }
  return { game, seed: cfg.map.shards ?? [] };
}

describe('SHB-23: rooted expansion', () => {
  it('SHB-23: the AI reads from the data that the Shardborn refinery mines and their units link; the Aegis and Vrax have neither', () => {
    const a = new AI(0, 'crystal', DIFFICULTIES.hard, skirmishConfig(1).map, 1);
    expect(a.rooted && a.resonant).toBe(true);
    for (const f of ['human', 'alien'] as Faction[]) {
      const o = new AI(0, f, DIFFICULTIES.hard, skirmishConfig(1).map, 1);
      expect(o.rooted || o.resonant).toBe(false);
    }
    expect(buildingDef(kitOf('crystal').refinery).mines).toBeDefined();
  });

  it('SHB-23: the Shardborn AI places its Root Spires over fields, the shards under them or in their reach', () => {
    const { game, seed } = solo('crystal', 20 * 60 * 6);
    const s = game.state;
    const W = s.grid.width;
    const roots = s.buildings.filter((b) => b.owner === 0 && buildingDef(b.kind).mines);
    expect(roots.length).toBeGreaterThanOrEqual(2);
    // Every Root Spire it placed (all but the starting one) stands over shard tiles of the map, or had them in its reach.
    const seeded = (x: number, y: number): boolean => (seed[y * W + x] ?? 0) > 0;
    const placed = roots.slice(1);
    for (const b of placed) {
      const d = buildingDef(b.kind);
      const r = d.mines!.reach;
      let inReach = 0;
      for (let y = b.ty - r; y < b.ty + d.h + r; y++) for (let x = b.tx - r; x < b.tx + d.w + r; x++) if (x >= 0 && y >= 0 && x < W && seeded(x, y)) inReach++;
      let under = 0;
      for (let y = b.ty; y < b.ty + d.h; y++) for (let x = b.tx; x < b.tx + d.w; x++) if (seeded(x, y)) under++;
      expect(inReach).toBeGreaterThanOrEqual(6);
      expect(under).toBeGreaterThan(0);
    }
  }, 120_000);
});

describe('Choirs (SHB-28)', () => {
  it('SHB-28: the AI wants one Choir per seven armed heavy-armour units, at most two alive and queued, so its money goes to fighting units (owner, round 5); the Field Mender keeps one per three tanks', () => {
    expect(menderOf('crystal')).toBe('shb_choir');
    const choir = supportRule('shb_choir');
    expect([choir.per, choir.max]).toEqual([CHOIR_PER, CHOIR_MAX]);
    expect([CHOIR_PER, CHOIR_MAX]).toEqual([7, 2]);
    // What counts: the Geode, Lens Array and Monolith; not the Tumbler, the Shardling, the Choir or the hero.
    expect(['shb_geode', 'shb_lens', 'shb_monolith'].every(choir.counts)).toBe(true);
    expect(['shb_tumbler', 'shb_shardling', 'shb_lancer', 'shb_choir', 'shb_heartstone'].some(choir.counts)).toBe(false);
    expect([3, 6, 7, 13, 14, 21, 40].map((t) => mendersWanted(t, 0, choir.per, choir.max))).toEqual([0, 0, 1, 1, 2, 2, 2]);
    expect(mendersWanted(40, 2, choir.per, choir.max)).toBe(0);
    // The Aegis Field Mender is unchanged (AI-29).
    const mender = supportRule('hum_mender');
    expect([mender.per, mender.max]).toEqual([3, Infinity]);
    expect([3, 9].map((t) => mendersWanted(t, 0, mender.per, mender.max))).toEqual([1, 3]);
  });
});

describe('The Choir of the AI escorts its fighting army (SHB-15)', () => {
  const snap = (id: number, owner: number, kind: string, x: number, y: number, extra: Partial<UnitSnap> = {}): UnitSnap => ({ id, owner, kind, x: x * FP + FP / 2, y: y * FP + FP / 2, hp: unitDef(kind).hp, dest: null, load: 0, rank: 0, target: -1, ...extra });

  it('SHB-15: with a Geode of its group fighting, the AI attack-moves its Choir at the target of that Geode, so the escort rule brings it up behind the front; with none fighting it follows the middle of the group', () => {
    const plan = new MenderPlan(0, 'shb_choir');
    const choir = snap(2, 0, 'shb_choir', 5, 10);
    const foe = snap(50, 1, 'hum_tank', 22, 10);
    const geode = snap(3, 0, 'shb_geode', 18, 10, { target: 50 });
    const t = plan.turn(0, [choir, geode], [foe], [geode], 40, true);
    expect(t.orders).toEqual([{ type: 'attackmove', player: 0, units: [2], x: foe.x, y: foe.y }]);
    // Already on its way there, or already near the fighting Geode: no new order.
    expect(plan.turn(0, [{ ...choir, dest: [21, 10] }, geode], [foe], [geode], 40, true).orders).toEqual([]);
    expect(plan.turn(0, [{ ...choir, x: 16 * FP }, geode], [foe], [geode], 40, true).orders).toEqual([]);
    // Nobody fighting: it moves to the group's middle, as a Field Mender does (AI-29).
    const calm = plan.turn(0, [choir, { ...geode, target: -1 }], [], [{ ...geode, target: -1 }], 40, true);
    expect(calm.orders).toEqual([{ type: 'move', player: 0, units: [2], x: geode.x, y: geode.y }]);
  });
});
