import { describe, expect, it } from 'vitest';
import { AI, chooseUnitKind, DIFFICULTIES, roleOf, walkerShare, type Intel, type Role } from '../../src/ai/ai';
import { kitOf } from '../../src/ai/kit';
import { buildingDef, UNIT_DEFS, unitDef, type Faction } from '../../src/data/defs';
import { skirmishConfig } from '../../src/data/maps';
import { HIGH_FLYER } from '../../src/data/shardborn';
import { createGame, FP, snapshot, submit, tick } from '../../src/sim';

/**
 * The AI plays the Shardborn its own way (spec 035, milestone 2): the rules read from the data (a refinery that mines, a
 * unit that links, a channelled laser), checked on small cases. The measured marks are the match series' (SHB-21 series,
 * tests/matches/shardborn.test.ts).
 */

/** The Shardborn kinds a Geode Forge and a Facet Garden train for the mix (not the hauler, hero, walker or heavy infantry, HVY-4). */
const MIX = Object.entries(UNIT_DEFS)
  .filter(([, d]) => d.faction === 'crystal' && d.capacity === undefined && !d.hero && d.role !== 'support' && !d.walker && d.role !== 'heavyinf')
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

describe('The AI has no support unit any more (SHB-48)', () => {
  it('SHB-48: the AI support rules (SHB-28) and the escort (SHB-15) are retired: no kind has the support role, the Monolith with its aura is a walker, and a damaged Shardborn tank never falls back to a Choir', () => {
    expect(Object.values(UNIT_DEFS).some((d) => d.role === 'support')).toBe(false);
    expect(unitDef('shb_monolith').role).toBe('walker');
    expect(unitDef('shb_choir').role).toBe('tank');
    // A Balanced Shardborn AI with a badly hurt Geode beside a Choir: no order sends the Geode to the Choir.
    const cfg = skirmishConfig(6, { factions: ['crystal', 'human'] });
    const hq = cfg.buildings!.find((b) => b.owner === 0)!;
    const units = [...(cfg.units ?? []).filter((u) => u.owner !== 0), { owner: 0, kind: 'shb_choir', tx: hq.tx + 8, ty: hq.ty + 8 }, { owner: 0, kind: 'shb_geode', tx: hq.tx + 12, ty: hq.ty + 8 }];
    const g = createGame({ ...cfg, units });
    const geode = g.state.units.find((u) => u.kind === 'shb_geode')!;
    geode.hp = 10;
    const who = new AI(0, 'crystal', DIFFICULTIES.hard, cfg.map, 6, 'balanced', { standingScout: false });
    const choir = g.state.units.find((u) => u.kind === 'shb_choir')!;
    for (let i = 0; i < 5; i++) {
      for (const c of who.think(snapshot(g, 0))) {
        if ((c.type === 'move' || c.type === 'attackmove') && c.units.includes(geode.id)) expect(Math.hypot(c.x - choir.x, c.y - choir.y) / FP, 'geode sent to the choir').toBeGreaterThan(3);
        submit(g, c);
      }
      for (let t = 0; t < 8; t++) tick(g);
    }
  });
});
