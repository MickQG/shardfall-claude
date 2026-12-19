import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, buildingDef, DAMAGE_PCT, UNIT_DEFS, unitDef } from '../../src/data/defs';
import { skirmishConfig } from '../../src/data/maps';
import { CASCADE_SEEDS, HIGH_FLYER, ROOT_MINE_TAKE, SHATTER_PCT } from '../../src/data/shardborn';
import {
  auraBonus,
  boostBonus,
  createGame,
  damageAgainst,
  FOCUS_HEAVY_PCT,
  FOCUS_PCT,
  FP,
  PLANT_TICKS,
  PRISM_BOUNCE_PCT,
  RESONANCE_BONUS,
  RESONANCE_BONUS_MAX,
  RESONANCE_SHARE_PCT,
  snapshot,
  submit,
  tick,
  UNPLANT_TICKS,
  type BuildingSpawn,
  type Game,
  type GameConfig,
  type MapDef,
  type SimEvent,
  type UnitSpawn,
} from '../../src/sim';
import { linkedAllies } from '../../src/sim/crystal';
import type { Unit } from '../../src/sim/state';

const W = 40;
const open = (shards?: (x: number, y: number) => number, blocked?: (x: number, y: number) => boolean): MapDef => ({
  width: W,
  height: W,
  heights: new Array<number>(W * W).fill(0),
  blocked: Array.from({ length: W * W }, (_, i) => (blocked?.(i % W, Math.floor(i / W)) ? 1 : 0)),
  shards: Array.from({ length: W * W }, (_, i) => shards?.(i % W, Math.floor(i / W)) ?? 0),
});
const game = (units: UnitSpawn[], o: { buildings?: BuildingSpawn[]; map?: MapDef; players?: GameConfig['players'] } = {}): Game =>
  createGame({ seed: 5, map: o.map ?? open(), units, buildings: o.buildings, players: o.players ?? [{ faction: 'crystal', credits: 0 }, { faction: 'human', credits: 0 }] });
const run = (g: Game, n: number): SimEvent[] => {
  const ev: SimEvent[] = [];
  for (let i = 0; i < n; i++) {
    tick(g);
    ev.push(...g.state.events);
  }
  return ev;
};
const all = (g: Game, kind: string, owner = 0): Unit[] => g.state.units.filter((u) => u.kind === kind && u.owner === owner);
const one = (g: Game, kind: string, owner = 0): Unit => all(g, kind, owner)[0]!;
const attack = (g: Game, units: Unit[], target: { id: number }): void => submit(g, { type: 'attack', player: units[0]!.owner, units: units.map((u) => u.id), target: target.id });
const shots = (ev: SimEvent[]): Extract<SimEvent, { t: 'shot' }>[] => ev.filter((e): e is Extract<SimEvent, { t: 'shot' }> => e.t === 'shot');
const tile = (g: Game, x: number, y: number): number => g.state.shards[y * W + x] as number;

describe('Refraction (SHB-8)', () => {
  it('SHB-8: prism does 100% to light and air armour, 70% to heavy and 60% to buildings; the Flicker and Refractor fire it; the Geode and Monolith fire rail, weak against infantry', () => {
    expect(DAMAGE_PCT.prism).toEqual({ light: 100, heavy: 70, air: 100, structure: 60 });
    const prism = ['shb_flicker'];
    for (const k of ['shb_geode', 'shb_monolith']) expect(unitDef(k).weapon?.type, k).toBe('rail');
    for (const k of prism) expect(unitDef(k).weapon?.type, k).toBe('prism');
    expect(buildingDef('shb_refractor').weapon?.type).toBe('prism');
    // No other kind fires prism: the Shardling fires shards now (SHB-12), the Geode and Monolith rail (owner, 2026-12-05 and 2026-12-06).
    for (const [k, d] of Object.entries(UNIT_DEFS)) if (!prism.includes(k)) expect(d.weapon?.type, k).not.toBe('prism');
  });

  it('SHB-8: a prism hit on a unit bounces once to the nearest other enemy unit within 2.5 tiles, for half damage, shown as a prism shot from the first to the second', () => {
    const g = game([
      { owner: 0, kind: 'shb_flicker', tx: 5, ty: 10 },
      { owner: 1, kind: 'hum_hauler', tx: 8, ty: 10 },
      { owner: 1, kind: 'hum_hauler', tx: 10, ty: 10 }, // 2 tiles from the first: the bounce
      { owner: 1, kind: 'hum_hauler', tx: 8, ty: 13 }, // 3 tiles away: out of reach
    ]);
    const [first, second, far] = all(g, 'hum_hauler', 1) as [Unit, Unit, Unit];
    attack(g, [one(g, 'shb_flicker')], first);
    let ev: SimEvent[] = [];
    for (let i = 0; i < 40 && first.hp === unitDef('hum_hauler').hp; i++) ev = run(g, 1);
    const w = unitDef('shb_flicker').weapon!;
    const full = damageAgainst(w, 'heavy');
    expect(full).toBeGreaterThan(0);
    expect(unitDef('hum_hauler').hp - first.hp).toBe(full);
    expect(unitDef('hum_hauler').hp - second.hp).toBe(Math.floor((full * PRISM_BOUNCE_PCT) / 100));
    expect(far.hp).toBe(unitDef('hum_hauler').hp);
    const b = shots(ev).filter((e) => e.bounce);
    expect(b).toHaveLength(1);
    expect(b[0]).toMatchObject({ weapon: 'prism', x: first.x, y: first.y, tx: second.x, ty: second.y, owner: 0 });
  });

  it('SHB-8: the bounce ties to the lower id, skips what the weapon cannot hit, and never touches buildings', () => {
    const setup = (): { g: Game; first: Unit; low: Unit; high: Unit; choir: Unit } => {
      const g = game(
        [
          { owner: 0, kind: 'shb_flicker', tx: 5, ty: 10 },
          { owner: 1, kind: 'hum_hauler', tx: 8, ty: 10 },
          { owner: 1, kind: 'shb_choir', tx: 9, ty: 10 }, // nearest, but in the air
          { owner: 1, kind: 'hum_hauler', tx: 8, ty: 12 }, // 2 tiles, lower id of the pair
          { owner: 1, kind: 'hum_hauler', tx: 8, ty: 8 }, // 2 tiles, higher id
        ],
        { buildings: [{ owner: 1, kind: 'hum_barracks', tx: 9, ty: 11 }] },
      );
      const [first, low, high] = all(g, 'hum_hauler', 1) as [Unit, Unit, Unit];
      return { g, first, low, high, choir: one(g, 'shb_choir', 1) };
    };
    const fire = ({ g, first }: { g: Game; first: Unit }): SimEvent[] => {
      attack(g, [one(g, 'shb_flicker')], first);
      let ev: SimEvent[] = [];
      for (let i = 0; i < 40 && first.hp === unitDef('hum_hauler').hp; i++) ev = run(g, 1);
      return ev;
    };
    // The Flicker hits air (owner, 2026-12-06), so the nearest enemy, the Choir in the air, takes the bounce, when nothing
    // else stops it. Every aircraft in the game is a Flicker or a Choir, which only rockets and heroes hit (SHB-40), so the
    // Choir's limit is lifted for this check.
    const choirDef = UNIT_DEFS.shb_choir!;
    const limit = choirDef.hitOnlyBy;
    delete choirDef.hitOnlyBy;
    try {
      const a = setup();
      expect(shots(fire(a)).filter((e) => e.bounce)).toHaveLength(1);
      expect(a.choir.hp).toBeLessThan(unitDef('shb_choir').hp);
      expect(a.low.hp).toBe(unitDef('hum_hauler').hp);
    } finally {
      choirDef.hitOnlyBy = limit;
    }
    // A prism weapon that cannot hit air skips the Choir: the bounce goes to the lower id of the two at 2 tiles. Neither
    // Shardborn prism weapon is ground-only any more, so the Flicker's is made so for this check.
    const w = UNIT_DEFS.shb_flicker!.weapon!;
    w.antiAir = false;
    try {
      const b = setup();
      const ev = fire(b);
      // The bounce goes to the lower id (the enemy Choir may already have regrown what it took).
      expect(shots(ev).filter((e) => e.bounce).map((e) => [e.tx, e.ty])).toEqual([[b.low.x, b.low.y]]);
      expect(b.high.hp).toBe(unitDef('hum_hauler').hp);
      expect(b.choir.hp).toBe(unitDef('shb_choir').hp);
      expect(b.g.state.buildings[0]!.hp).toBe(buildingDef('hum_barracks').hp);
      expect(shots(ev).filter((e) => e.bounce)).toHaveLength(1);
    } finally {
      w.antiAir = true;
    }

    // A prism hit on a building does not bounce, though an enemy unit stands beside it.
    const h = game(
      [
        { owner: 0, kind: 'shb_flicker', tx: 5, ty: 10 },
        { owner: 1, kind: 'hum_hauler', tx: 10, ty: 11 },
      ],
      { buildings: [{ owner: 1, kind: 'hum_barracks', tx: 8, ty: 10 }] },
    );
    attack(h, [one(h, 'shb_flicker')], h.state.buildings[0]!);
    const hev = run(h, 60);
    expect(shots(hev).some((e) => e.owner === 0)).toBe(true);
    expect(shots(hev).some((e) => e.bounce)).toBe(false);
    expect(one(h, 'hum_hauler', 1).hp).toBe(unitDef('hum_hauler').hp);
  });
});

describe('Resonance (SHB-9)', () => {
  /** Tumblers carry no gun and stand still, so they make a quiet formation to hit. */
  const formation = (extra: UnitSpawn[] = []): Game =>
    game([
      { owner: 0, kind: 'shb_tumbler', tx: 10, ty: 10 }, // A, the one hit
      { owner: 0, kind: 'shb_tumbler', tx: 12, ty: 10 }, // B: 2 tiles
      { owner: 0, kind: 'shb_tumbler', tx: 11, ty: 12 }, // D: 2.24 tiles
      { owner: 0, kind: 'shb_tumbler', tx: 13, ty: 10 }, // C: 3 tiles, still linked
      { owner: 0, kind: 'shb_tumbler', tx: 14, ty: 10 }, // E: 4 tiles from A, linked to B and C only
      { owner: 1, kind: 'hum_tank', tx: 4, ty: 10 },
      ...extra,
    ]);

  it('SHB-9: units within 3 tiles are linked; 20% of enemy damage to one goes to up to four linked allies, nearest first, evenly, the remainder to the nearest; it is not shared again', () => {
    const g = formation();
    const [a, b, d, c, e] = all(g, 'shb_tumbler') as [Unit, Unit, Unit, Unit, Unit];
    expect(linkedAllies(g.state, a).map((u) => u.id)).toEqual([b.id, d.id, c.id]);
    attack(g, [one(g, 'hum_tank', 1)], a);
    const hp = unitDef('shb_tumbler').hp;
    for (let i = 0; i < 60 && a.hp === hp; i++) tick(g);
    const dmg = damageAgainst(unitDef('hum_tank').weapon!, 'heavy');
    const share = Math.floor((dmg * RESONANCE_SHARE_PCT) / 100);
    const each = Math.floor(share / 3);
    expect(hp - a.hp).toBe(dmg - share);
    expect(hp - b.hp).toBe(each + (share - 3 * each));
    expect(hp - d.hp).toBe(each);
    expect(hp - c.hp).toBe(each);
    // E is linked to B and C but not to A: shared damage is not passed on.
    expect(e.hp).toBe(hp);
  });

  it('SHB-9, SHB-47: a Monolith links every unit within 5 tiles of it, itself included (the Choir did until SHB-47); aircraft link too', () => {
    expect(unitDef('shb_monolith').link).toBe(5);
    expect(Object.entries(UNIT_DEFS).filter(([, d]) => d.link !== undefined).map(([k]) => k)).toEqual(['shb_monolith']);
    const g = game([
      { owner: 0, kind: 'shb_tumbler', tx: 6, ty: 10 },
      { owner: 0, kind: 'shb_monolith', tx: 10, ty: 10 },
      { owner: 0, kind: 'shb_tumbler', tx: 14, ty: 10 }, // 8 tiles from the first, 4 from the Monolith
      { owner: 0, kind: 'shb_tumbler', tx: 22, ty: 10 }, // out of every reach
      { owner: 1, kind: 'shb_tumbler', tx: 7, ty: 10 }, // another owner's: never linked
    ]);
    const [a, b, far] = all(g, 'shb_tumbler') as [Unit, Unit, Unit];
    const choir = one(g, 'shb_monolith');
    expect(linkedAllies(g.state, a).map((u) => u.id)).toEqual([choir.id, b.id]);
    expect(linkedAllies(g.state, choir).map((u) => u.id)).toEqual([a.id, b.id]);
    expect(linkedAllies(g.state, far)).toEqual([]);
    // A Flicker links like any other Shardborn unit; an Aegis unit never does.
    const h = game([
      { owner: 0, kind: 'shb_flicker', tx: 10, ty: 10 },
      { owner: 0, kind: 'shb_tumbler', tx: 11, ty: 10 },
      { owner: 0, kind: 'hum_tank', tx: 10, ty: 11 },
    ]);
    expect(linkedAllies(h.state, one(h, 'shb_flicker')).map((u) => u.kind)).toEqual(['shb_tumbler']);
    expect(linkedAllies(h.state, one(h, 'hum_tank'))).toEqual([]);
  });

  it('SHB-9: splash and superweapon strikes from an enemy are shared; an own strike and crushing are not', () => {
    const g = game([
      { owner: 0, kind: 'shb_tumbler', tx: 10, ty: 10 },
      { owner: 0, kind: 'shb_tumbler', tx: 10, ty: 16 },
    ]);
    const [a, b] = all(g, 'shb_tumbler') as [Unit, Unit];
    // Move B within 3 tiles of A but outside the strike's radius.
    b.y = a.y + Math.floor(2.9 * FP);
    const hp = unitDef('shb_tumbler').hp;
    g.state.strikes.push({ kind: 'hum_lance', hit: g.state.tick, x: a.x, y: a.y - 2 * FP, owner: 1, damage: 100, radius: Math.floor(2.5 * FP) });
    tick(g);
    expect(hp - b.hp).toBeGreaterThan(0);
    // The same strike fired by its own owner is not shared.
    const h = game([
      { owner: 0, kind: 'shb_tumbler', tx: 10, ty: 10 },
      { owner: 0, kind: 'shb_tumbler', tx: 10, ty: 12 },
    ]);
    const [p, q] = all(h, 'shb_tumbler') as [Unit, Unit];
    q.y = p.y + Math.floor(2.9 * FP);
    h.state.strikes.push({ kind: 'hum_lance', hit: h.state.tick, x: p.x, y: p.y - 2 * FP, owner: 0, damage: 100, radius: Math.floor(2.5 * FP) });
    tick(h);
    expect(p.hp).toBeLessThan(hp);
    expect(q.hp).toBe(hp);
    // Crushing kills a squad outright and hurts none of its allies.
    const c = game([
      { owner: 0, kind: 'shb_shardling', tx: 10, ty: 10 },
      { owner: 0, kind: 'shb_tumbler', tx: 11, ty: 11 },
      { owner: 1, kind: 'hum_tank', tx: 6, ty: 10 },
    ]);
    const sq = one(c, 'shb_shardling');
    sq.mode = 'move';
    submit(c, { type: 'move', player: 1, units: [one(c, 'hum_tank', 1).id], x: 14 * FP + 128, y: 10 * FP + 128 });
    const tank = one(c, 'hum_tank', 1);
    for (let i = 0; i < 200 && c.state.units.includes(sq); i++) {
      sq.mode = 'move';
      tank.cooldown = 99; // it only drives: no shots to share
      tick(c);
    }
    expect(c.state.units.includes(sq)).toBe(false);
    expect(one(c, 'shb_tumbler').hp).toBe(hp);
  });

  it('SHB-9: a unit deals 3% more damage per linked ally, up to 12%, added to a hero aura', () => {
    const dealt = (allies: number, hero = false): number => {
      const units: UnitSpawn[] = [
        { owner: 0, kind: 'shb_geode', tx: 10, ty: 10 },
        { owner: 1, kind: 'hum_hauler', tx: 13, ty: 10 },
      ];
      for (let i = 0; i < allies; i++) units.push({ owner: 0, kind: 'shb_tumbler', tx: 8 + (i % 3), ty: 8 + 4 * Math.floor(i / 3) });
      // A Heartstone 4 tiles off: inside its aura (5), outside the link (3).
      if (hero) units.push({ owner: 0, kind: 'shb_heartstone', tx: 10, ty: 14 });
      const g = game(units);
      const target = one(g, 'hum_hauler', 1);
      const geode = one(g, 'shb_geode');
      expect(linkedAllies(g.state, geode)).toHaveLength(allies);
      if (hero) one(g, 'shb_heartstone').mode = 'move';
      attack(g, [geode], target);
      for (let i = 0; i < 60 && target.hp === unitDef('hum_hauler').hp; i++) tick(g);
      return unitDef('hum_hauler').hp - target.hp;
    };
    const base = unitDef('shb_geode').weapon!.damage;
    // The raised damage, then the Geode's rail-against-heavy-armour scale of the hauler it hits.
    const onHeavy = (d: number): number => Math.floor((d * DAMAGE_PCT[unitDef('shb_geode').weapon!.type].heavy) / 100);
    expect(dealt(0)).toBe(onHeavy(base));
    expect(dealt(2)).toBe(onHeavy(Math.floor((base * (100 + 2 * RESONANCE_BONUS)) / 100)));
    expect(dealt(5)).toBe(onHeavy(Math.floor((base * (100 + RESONANCE_BONUS_MAX)) / 100)));
    expect(dealt(2, true)).toBe(onHeavy(Math.floor((base * (100 + 10 + 2 * RESONANCE_BONUS)) / 100)));
  });
});

describe('Rooted mining (SHB-10)', () => {
  /** Income over 3 minutes on Crossroads with player 0's refinery moved beside its home field (a one-tile gap to the west), as an Aegis refinery and one Shard Hauler, or as a Root Spire alone. */
  const crossroads = (faction: 'human' | 'crystal'): number => {
    const cfg = skirmishConfig(1, { factions: [faction, 'alien'] });
    const kind = faction === 'human' ? 'hum_refinery' : 'shb_root';
    cfg.buildings = (cfg.buildings ?? []).map((b) => (b.kind === kind && b.owner === 0 ? { ...b, tx: 16, ty: 11 } : b));
    cfg.units = (cfg.units ?? []).filter((u) => u.owner === 0 && u.kind === 'hum_hauler');
    const g = createGame(cfg);
    const c0 = g.state.players[0]!.credits;
    run(g, 20 * 180);
    return g.state.players[0]!.credits - c0;
  };

  // Measured 0.51 with take 10 (1.14 with the earlier take of 24, before 2026-12-06).
  it(`SHB-10, ECO-11: a Root Spire beside a field earns 0.4 to 0.65 times what one Shard Hauler earns there from a refinery, over 3 minutes on Crossroads (take ${ROOT_MINE_TAKE} every 10 ticks: 6 since round 10's faction tuning, 7 when haulers began to gather half as fast, ECO-11; measured 0.43)`, () => {
    const hauler = crossroads('human');
    const root = crossroads('crystal');
    expect(hauler).toBeGreaterThan(0);
    expect(root / hauler).toBeGreaterThanOrEqual(0.4);
    expect(root / hauler).toBeLessThanOrEqual(0.65);
  }, 60_000);

  it('SHB-10: every 10 ticks it takes from the first tile of its reach with shards, from the far end for player 1, and pays at the income bonus, exactly, as gathered shards', () => {
    const map = open((x, y) => ((x === 6 || x === 12) && y >= 8 && y <= 12 ? 120 : x === 30 && y === 30 ? 1000 : 0));
    const g = createGame({
      seed: 1,
      map,
      players: [
        { faction: 'crystal', credits: 0, bonus: 15 },
        { faction: 'crystal', credits: 0 },
      ],
      buildings: [
        { owner: 0, kind: 'shb_root', tx: 8, ty: 9 },
        { owner: 1, kind: 'shb_root', tx: 8, ty: 9 + 20 },
      ],
    });
    // Reach: x 5..13, y 6..13 for player 0. First in row-major order with shards: (6, 8). Player 1 scans from the far end.
    const take = buildingDef('shb_root').mines!.take;
    expect(take).toBe(ROOT_MINE_TAKE);
    expect(buildingDef('shb_root').mines!.every).toBe(10);
    tick(g); // tick 0 mines
    expect(tile(g, 6, 8)).toBe(120 - take);
    expect(tile(g, 12, 12)).toBe(120);
    run(g, 9);
    expect(tile(g, 6, 8)).toBe(120 - take); // nothing more until tick 10
    run(g, 200);
    // 21 takes so far (ticks 0..200): the first tile emptied (then took its regrowth), then the next in order. Paid
    // exactly over all of it at +15%, as one delivery would be (AI-28).
    const mined = g.state.buildings[0]!.mined;
    expect(mined).toBeGreaterThan(20 * take);
    expect(mined).toBeLessThanOrEqual(21 * take);
    expect(g.state.players[0]!.credits).toBe(Math.floor((mined * 115) / 100));
    expect(g.state.players[0]!.stats.shardsGathered).toBe(g.state.players[0]!.credits);
    expect(tile(g, 6, 8)).toBeLessThanOrEqual(10); // emptied; only its regrowth since
    // Player 1's Root has no shards in its reach ((30, 30) is out of it), so it earns nothing.
    expect(g.state.players[1]!.credits).toBe(0);
    expect(tile(g, 30, 30)).toBe(1000);
  });

  it('SHB-10: player 1 scans its reach from the far end; mining is data: only a building with a `mines` entry mines', () => {
    const map = open((x, y) => (y === 10 && (x === 6 || x === 12) ? 1000 : 0));
    const g = createGame({
      seed: 1,
      map,
      players: [
        { faction: 'human', credits: 0 },
        { faction: 'crystal', credits: 0 },
      ],
      buildings: [
        { owner: 1, kind: 'shb_root', tx: 8, ty: 9 },
        { owner: 0, kind: 'hum_refinery', tx: 8, ty: 20 },
      ],
    });
    tick(g);
    expect(tile(g, 12, 10)).toBe(1000 - ROOT_MINE_TAKE);
    expect(tile(g, 6, 10)).toBe(1000);
    expect(Object.entries(BUILDING_DEFS).filter(([, d]) => d.mines).map(([k]) => k)).toEqual(['shb_root']);
    expect(g.state.players[0]!.credits).toBe(0);
  });

  it('SHB-10: Tumblers deliver to a Root Spire under the refinery rules', () => {
    const map = open((x, y) => (x >= 26 && x <= 28 && y >= 10 && y <= 12 ? 2000 : 0));
    const g = createGame({ seed: 1, map, players: [{ faction: 'crystal', credits: 0 }, { faction: 'human', credits: 0 }], buildings: [{ owner: 0, kind: 'shb_root', tx: 8, ty: 10 }], units: [{ owner: 0, kind: 'shb_tumbler', tx: 12, ty: 12 }] });
    // The field lies well out of the Root's reach: whatever is earned, the Tumbler delivered.
    run(g, 1200);
    expect(g.state.players[0]!.credits).toBeGreaterThan(0);
    expect(g.state.players[0]!.credits % 10).toBe(0);
  });
});

describe('Shatter (SHB-11)', () => {
  it('SHB-11: only the Geode, Monolith and Heartstone carry shatter', () => {
    const kinds = Object.keys(UNIT_DEFS).filter((k) => k.startsWith('shb_'));
    expect(kinds.length).toBeGreaterThan(3);
    for (const k of kinds) expect(unitDef(k).shatter, k).toBe(['shb_geode', 'shb_monolith', 'shb_heartstone'].includes(k) ? SHATTER_PCT : undefined);
    // No other faction's unit shatters.
    for (const k of Object.keys(UNIT_DEFS).filter((k) => !k.startsWith('shb_'))) expect(unitDef(k).shatter, k).toBeUndefined();
  });

  it('SHB-11: a dying Geode, Monolith or Heartstone leaves 40% of its cost as shards on its tile, with a shatter event; they never regrow; other Shardborn units leave none', () => {
    const g = game([
      { owner: 0, kind: 'shb_geode', tx: 10, ty: 10 },
      { owner: 0, kind: 'shb_monolith', tx: 14, ty: 10 },
      { owner: 0, kind: 'shb_heartstone', tx: 18, ty: 10 },
      { owner: 0, kind: 'shb_shardling', tx: 10, ty: 20 },
      { owner: 0, kind: 'shb_lancer', tx: 14, ty: 20 },
      { owner: 0, kind: 'shb_flicker', tx: 18, ty: 20 },
      { owner: 0, kind: 'shb_choir', tx: 22, ty: 20 },
      { owner: 0, kind: 'shb_lens', tx: 26, ty: 20 },
      { owner: 0, kind: 'shb_tumbler', tx: 30, ty: 20 },
      { owner: 0, kind: 'hum_tank', tx: 30, ty: 10 },
    ]);
    for (const u of g.state.units) u.hp = 0;
    const ev = run(g, 1);
    const amount = (k: string): number => Math.floor((unitDef(k).cost * SHATTER_PCT) / 100);
    expect(SHATTER_PCT).toBe(40);
    expect(tile(g, 10, 10)).toBe(amount('shb_geode'));
    expect(tile(g, 14, 10)).toBe(amount('shb_monolith'));
    expect(tile(g, 18, 10)).toBe(amount('shb_heartstone'));
    expect(tile(g, 30, 10)).toBe(0); // an Aegis tank leaves nothing
    for (const x of [10, 14, 18, 22, 26, 30]) expect(tile(g, x, 20), `x ${x}`).toBe(0); // nor do the other Shardborn kinds
    expect(ev.filter((e) => e.t === 'shatter')).toEqual([
      { t: 'shatter', x: 10 * FP + 128, y: 10 * FP + 128, owner: 0, amount: amount('shb_geode') },
      { t: 'shatter', x: 14 * FP + 128, y: 10 * FP + 128, owner: 0, amount: amount('shb_monolith') },
      { t: 'shatter', x: 18 * FP + 128, y: 10 * FP + 128, owner: 0, amount: amount('shb_heartstone') },
    ]);
    expect(g.state.shardSeed[10 * W + 10]).toBe(0);
    run(g, 600);
    expect(tile(g, 10, 10)).toBe(amount('shb_geode'));
  });

  it('SHB-11: on ground no unit could stand on, the shards go to the nearest open tile within 2 tiles (mirrored scan for player 1), else they are lost; they add up to what a tile holds', () => {
    // A Geode dies on a 3x3 block that became impassable under it; the nearest open tiles are 2 tiles out.
    const wall = (g: Game, r: number): void => {
      for (let y = 10 - r; y <= 10 + r; y++) for (let x = 10 - r; x <= 10 + r; x++) g.state.grid.blocked[y * W + x] = 1;
    };
    const g = game([{ owner: 0, kind: 'shb_geode', tx: 10, ty: 10 }, { owner: 1, kind: 'shb_geode', tx: 10, ty: 10 }]);
    wall(g, 1);
    for (const u of g.state.units) u.hp = 0;
    run(g, 1);
    const amount = Math.floor((unitDef('shb_geode').cost * SHATTER_PCT) / 100);
    // Player 0 takes the first tile at distance 2 in row-major order, (10, 8); player 1 the mirror, (10, 12).
    expect(tile(g, 10, 8)).toBe(amount);
    expect(tile(g, 10, 12)).toBe(amount);
    // Walled in beyond 2 tiles: lost.
    const h = game([{ owner: 0, kind: 'shb_geode', tx: 10, ty: 10 }]);
    wall(h, 2);
    one(h, 'shb_geode').hp = 0;
    const ev = run(h, 1);
    expect(h.state.shards.reduce((a, b) => a + b, 0)).toBe(0);
    expect(ev.some((e) => e.t === 'shatter')).toBe(false);
    // On a shard tile it adds to the shards there, up to the most a tile holds.
    const k = game([{ owner: 0, kind: 'shb_geode', tx: 5, ty: 5 }, { owner: 0, kind: 'shb_geode', tx: 15, ty: 5 }], { map: open((x, y) => (y === 5 ? (x === 5 ? 500 : x === 15 ? 65500 : 0) : 0)) });
    for (const u of k.state.units) u.hp = 0;
    run(k, 1);
    expect(tile(k, 5, 5)).toBe(500 + Math.floor((unitDef('shb_geode').cost * 40) / 100));
    expect(tile(k, 15, 5)).toBe(65535);
    expect(k.state.shardSeed[5 * W + 5]).toBe(500);
  });

  it('SHB-11: a crushed Geode shatters too; a crushed Shardling squad leaves no shards', () => {
    const crushed = (kind: string, crusher: string): SimEvent[] => {
      const g = game([
        { owner: 0, kind, tx: 10, ty: 10 },
        { owner: 1, kind: crusher, tx: 6, ty: 10 },
      ]);
      const v = one(g, kind);
      submit(g, { type: 'move', player: 1, units: [one(g, crusher, 1).id], x: 14 * FP + 128, y: 10 * FP + 128 });
      const ev: SimEvent[] = [];
      for (let i = 0; i < 300 && g.state.units.includes(v); i++) {
        v.mode = 'move';
        ev.push(...run(g, 1));
      }
      expect(ev.some((e) => e.t === 'die' && e.crushed && e.kind === kind), kind).toBe(true);
      expect(g.state.shards.reduce((a, b) => a + b, 0)).toBe(ev.filter((e) => e.t === 'shatter').reduce((a, e) => a + (e.t === 'shatter' ? e.amount : 0), 0));
      return ev;
    };
    // A hero crushes any ground unit but a hero (BAL-10).
    expect(crushed('shb_geode', 'hum_paladin').find((e) => e.t === 'shatter')).toMatchObject({ owner: 0, amount: Math.floor((unitDef('shb_geode').cost * 40) / 100) });
    expect(crushed('shb_shardling', 'hum_tank').some((e) => e.t === 'shatter')).toBe(false);
  });
});

describe('Volleys (SHB-12)', () => {
  it('SHB-12: the Splinter fires three shards gap ticks apart, each landing and hurting on its own tick, each shot carrying its volley index', () => {
    const g = game([
      { owner: 0, kind: 'shb_lancer', tx: 5, ty: 10 },
      { owner: 1, kind: 'hum_hauler', tx: 10, ty: 10 },
    ]);
    const target = one(g, 'hum_hauler', 1);
    attack(g, [one(g, 'shb_lancer')], target);
    const w = unitDef('shb_lancer').weapon!;
    const hits: number[] = [];
    const fired: Extract<SimEvent, { t: 'shot' }>[] = [];
    let last = target.hp;
    for (let i = 0; i < 80 && hits.length < 3; i++) {
      tick(g);
      fired.push(...shots(g.state.events).filter((e) => e.owner === 0));
      if (target.hp < last) {
        expect(last - target.hp).toBe(damageAgainst(w, 'heavy'));
        hits.push(g.state.tick);
        last = target.hp;
      }
    }
    expect(fired.slice(0, 3).map((e) => [e.volley, e.delay])).toEqual([
      [0, 0],
      [1, w.salvo!.gap],
      [2, 2 * w.salvo!.gap],
    ]);
    expect(hits[1]! - hits[0]!).toBe(w.salvo!.gap);
    expect(hits[2]! - hits[1]!).toBe(w.salvo!.gap);
  });

  it('SHB-12: the Shardling fires a volley of three small pierce shards (5 each, every 30 ticks) at ground targets only, the same damage a second against infantry as its old prism beam (5 every 10), and they do not bounce', () => {
    const w = unitDef('shb_shardling').weapon!;
    expect(w).toMatchObject({ damage: 5, cooldown: 30, type: 'pierce', flight: 3, antiAir: false, antiGround: true, salvo: { count: 3, gap: 3 } });
    expect((w.damage * w.salvo!.count * 100) / w.cooldown).toBe((5 * 100) / 10);
    const g = game([
      { owner: 0, kind: 'shb_shardling', tx: 5, ty: 10 },
      { owner: 1, kind: 'hum_rifleman', tx: 8, ty: 10 },
      { owner: 1, kind: 'hum_rifleman', tx: 9, ty: 10 }, // within a prism bounce's reach: untouched
    ]);
    const [target, beside] = all(g, 'hum_rifleman', 1) as [Unit, Unit];
    const sh = one(g, 'shb_shardling');
    attack(g, [sh], target);
    const ev = run(g, 60);
    const vol = shots(ev).filter((e) => e.src === sh.id);
    expect(vol.slice(0, 3).map((e) => [e.weapon, e.volley, e.delay, e.flight])).toEqual([
      ['pierce', 0, 0, 3],
      ['pierce', 1, 3, 3],
      ['pierce', 2, 6, 3],
    ]);
    expect(shots(ev).some((e) => e.bounce)).toBe(false);
    expect(beside.hp).toBe(unitDef('hum_rifleman').hp);
    expect(target.hp).toBeLessThan(unitDef('hum_rifleman').hp);
  });

  it('SHB-12: the Monolith fires three beams, each at the weapon\'s damage (the Heartstone\'s three blasts became one beam, LSR-2)', () => {
    for (const kind of ['shb_monolith']) {
      const g = game([
        { owner: 0, kind, tx: 5, ty: 10 },
        { owner: 1, kind: 'hum_hauler', tx: 11, ty: 10 },
      ]);
      const target = one(g, 'hum_hauler', 1);
      const u = one(g, kind);
      attack(g, [u], target);
      const w = unitDef(kind).weapon!;
      expect(w.salvo!.count).toBe(3);
      const ev = run(g, 80);
      const vol = shots(ev).filter((e) => e.owner === 0 && e.src === u.id && !e.bounce);
      expect(vol.slice(0, 3).map((e) => e.volley)).toEqual([0, 1, 2]);
      expect(unitDef('hum_hauler').hp - target.hp).toBeGreaterThanOrEqual(3 * damageAgainst(w, 'heavy'));
    }
  });

  it('LSR-2: the Heartstone fires one massive laser beam of 240 every 60 ticks, range 7, ground and air, landing the next tick and burning over 1.5 tiles; drawn as its own beam', () => {
    const w = unitDef('shb_heartstone').weapon!;
    expect(w).toEqual({ damage: 240, range: 7, cooldown: 60, type: 'laser', flight: 1, antiAir: true, antiGround: true, splash: 1.5, look: 'heartBeam' });
    const g = game([
      { owner: 0, kind: 'shb_heartstone', tx: 5, ty: 10 },
      { owner: 1, kind: 'hum_hauler', tx: 11, ty: 10 },
    ]);
    const target = one(g, 'hum_hauler', 1);
    const u = one(g, 'shb_heartstone');
    attack(g, [u], target);
    const ev = run(g, 40);
    const beams = shots(ev).filter((e) => e.src === u.id);
    expect(beams.length).toBeGreaterThanOrEqual(1);
    expect(beams[0]).toMatchObject({ weapon: 'heartBeam', flight: 1 });
    expect(beams[0]!.volley).toBeUndefined();
    expect(unitDef('hum_hauler').hp - target.hp).toBeGreaterThanOrEqual(damageAgainst(w, 'heavy'));
  });
});

describe('The Lens Array\'s laser (SHB-13)', () => {
  it('SHB-13, LSR-1: the Lens Array fires laser, which does 40% to light armour, 100% to heavy and buildings since LSR-1 (was 110% and 130%) and, since SHB-46, full damage to aircraft, which the Lens Array cannot aim at; only it, the Choir (SHB-46), the Glare Skimmer and the Heartstone (LSR-1, LSR-2) fire it', () => {
    expect(DAMAGE_PCT.laser).toEqual({ light: 40, heavy: 100, structure: 100, air: 100 });
    expect(unitDef('shb_lens').weapon).toMatchObject({ type: 'laser', channel: true, antiAir: false });
    for (const [k, d] of Object.entries(UNIT_DEFS)) if (!['shb_lens', 'shb_choir', 'ali_skimmer', 'shb_heartstone'].includes(k)) expect(d.weapon?.type, k).not.toBe('laser');
    for (const [k, d] of Object.entries(BUILDING_DEFS)) expect(d.weapon?.type, k).not.toBe('laser');
  });

  it('SHB-13: a channelled laser fires only once it has stood still for 10 ticks, and each shot says how long the beam holds', () => {
    expect(unitDef('shb_lens').weapon!.channel).toBe(true);
    const g = game([
      { owner: 0, kind: 'shb_lens', tx: 5, ty: 10 },
      { owner: 1, kind: 'hum_hauler', tx: 11, ty: 10 }, // in its sight (8) as well as its range (11)
    ]);
    const lens = one(g, 'shb_lens');
    attack(g, [lens], one(g, 'hum_hauler', 1));
    const s: Extract<SimEvent, { t: 'shot' }>[] = [];
    let first = -1;
    for (let i = 0; i < 40; i++) {
      tick(g);
      const mine = shots(g.state.events).filter((e) => e.src === lens.id);
      if (mine.length > 0 && first < 0) first = g.state.tick;
      s.push(...mine);
    }
    expect(s.length).toBeGreaterThan(1);
    expect(s[0]!.hold).toBe(unitDef('shb_lens').weapon!.cooldown);
    // Spawned at tick 0, it may not fire before it has stood still PLANT_TICKS.
    expect(first).toBeGreaterThanOrEqual(PLANT_TICKS);
    expect(snapshot(g).units.find((u) => u.id === lens.id)?.planted).toBe(true);
  });

  it('SHB-13: planted, it does not chase a target still in range; after a move order it stays 10 ticks (unplanting) before it walks', () => {
    const g = game([
      { owner: 0, kind: 'shb_lens', tx: 5, ty: 10 },
      { owner: 1, kind: 'hum_hauler', tx: 11, ty: 10 },
    ]);
    const lens = one(g, 'shb_lens');
    const target = one(g, 'hum_hauler', 1);
    attack(g, [lens], target);
    run(g, 30);
    const x = lens.x;
    // The target backs off but stays in range: the lens holds its ground and keeps firing.
    submit(g, { type: 'move', player: 1, units: [target.id], x: 12 * FP + 128, y: 10 * FP + 128 });
    const ev = run(g, 40);
    expect(lens.x).toBe(x);
    expect(shots(ev).filter((e) => e.src === lens.id).length).toBeGreaterThan(2);
    // A move order: it stays where it is for UNPLANT_TICKS, then walks.
    submit(g, { type: 'move', player: 0, units: [lens.id], x: 5 * FP + 128, y: 20 * FP + 128 });
    let moved = -1;
    for (let i = 0; i < 40 && moved < 0; i++) {
      tick(g);
      if (lens.x !== x || lens.y !== 10 * FP + 128) moved = i;
    }
    expect(UNPLANT_TICKS).toBe(10);
    expect(moved).toBeGreaterThanOrEqual(UNPLANT_TICKS);
  });

  it('SHB-13: a lens that has not fired lately walks off at once', () => {
    const g = game([{ owner: 0, kind: 'shb_lens', tx: 5, ty: 10 }]);
    const lens = one(g, 'shb_lens');
    run(g, 30);
    submit(g, { type: 'move', player: 0, units: [lens.id], x: 5 * FP + 128, y: 20 * FP + 128 });
    const y = lens.y;
    run(g, PLANT_TICKS - 2);
    expect(lens.y).not.toBe(y);
  });
});

describe('Focus (SHB-14)', () => {
  const battery = (spots: [number, number][]): Game => game([...spots.map(([tx, ty]): UnitSpawn => ({ owner: 0, kind: 'shb_lens', tx, ty })), { owner: 1, kind: 'hum_hauler', tx: 11, ty: 10 }]);

  it('SHB-14: lenses within 4 tiles on one target join: the lowest id leads with the summed damage raised 25% for each that joins, 50% against heavy armour; the others feed it', () => {
    const g = battery([
      [5, 8],
      [5, 10],
      [5, 12],
    ]);
    const lenses = all(g, 'shb_lens');
    const target = one(g, 'hum_hauler', 1);
    attack(g, lenses, target);
    let ev: SimEvent[] = [];
    for (let i = 0; i < 60 && target.hp === unitDef('hum_hauler').hp; i++) ev = run(g, 1);
    const s = shots(ev);
    const lead = s.filter((e) => e.weapon === 'laser');
    expect(lead).toHaveLength(1);
    expect(lead[0]).toMatchObject({ src: lenses[0]!.id, focus: 3, hold: 10 });
    const feeds = s.filter((e) => e.weapon === 'lensFeed');
    expect(feeds.map((e) => e.src)).toEqual([lenses[1]!.id, lenses[2]!.id]);
    for (const f of feeds) expect([f.tx, f.ty]).toEqual([lenses[0]!.x, lenses[0]!.y]);
    // Each lens's own damage with its Resonance: the outer two have one linked ally, the middle one two.
    const base = unitDef('shb_lens').weapon!.damage;
    const own = [1, 2, 1].map((n) => Math.floor((base * (100 + n * RESONANCE_BONUS)) / 100));
    // The hauler is heavy armour: FOCUS_HEAVY_PCT more for each joining lens.
    const joined = Math.floor((own.reduce((a, b) => a + b, 0) * (100 + 2 * (FOCUS_PCT + FOCUS_HEAVY_PCT))) / 100);
    // The laser does 110% to the hauler's heavy armour (SHB-13).
    expect(unitDef('hum_hauler').hp - target.hp).toBe(damageAgainst({ damage: joined, type: 'laser' }, 'heavy'));
    // Their cooldowns restart with the lead's: the next beam is again one joined beam.
    for (const l of lenses) expect(l.cooldown).toBe(lenses[0]!.cooldown);
    const next = run(g, 12);
    expect(shots(next).filter((e) => e.weapon === 'laser')).toHaveLength(1);
    expect(shots(next).filter((e) => e.weapon === 'lensFeed')).toHaveLength(2);
  });

  it('SHB-14: a group has at most four lenses, by id; a lens farther than 4 tiles from the lead fires alone', () => {
    const g = battery([
      [5, 4],
      [5, 6],
      [5, 8],
      [6, 5],
      [6, 7], // a fifth within 4 tiles: fires alone
      [5, 16], // 12 tiles from the lead: fires alone
    ]);
    const lenses = all(g, 'shb_lens');
    const target = one(g, 'hum_hauler', 1);
    target.hp = 100000;
    attack(g, lenses, target);
    const ev = run(g, 60);
    const s = shots(ev);
    const leads = s.filter((e) => e.weapon === 'laser' && e.focus);
    expect(leads.length).toBeGreaterThan(0);
    for (const e of leads) expect(e).toMatchObject({ src: lenses[0]!.id, focus: 4 });
    const alone = s.filter((e) => e.weapon === 'laser' && !e.focus).map((e) => e.src);
    expect(new Set(alone)).toEqual(new Set([lenses[4]!.id, lenses[5]!.id]));
    expect(new Set(s.filter((e) => e.weapon === 'lensFeed').map((e) => e.src))).toEqual(new Set([lenses[1]!.id, lenses[2]!.id, lenses[3]!.id]));
  });
});

describe('Owner round 4 figures (SHB-12, SHB-13, SHB-14)', () => {
  it('SHB-12: the Monolith volley outguns the other walkers: three beams of 40, 120 a volley, against the Sentinel\'s and Thresher\'s 110 at the same cooldown, with the Sentinel\'s hit points', () => {
    const mono = unitDef('shb_monolith');
    const w = mono.weapon!;
    expect(w.damage).toBe(40);
    expect(w.salvo!.count).toBe(3);
    for (const k of ['hum_sentinel', 'ali_thresher']) {
      const o = unitDef(k);
      expect(w.cooldown, k).toBe(o.weapon!.cooldown);
      expect(w.damage * w.salvo!.count, k).toBeGreaterThan(o.weapon!.damage);
      expect(o.weapon!.salvo, k).toBeUndefined();
    }
    expect(mono.hp).toBe(unitDef('hum_sentinel').hp);
    expect(mono.regen).toBeUndefined();
  });

  it('SHB-13: the Lens Array walks at 29 (owner, 2026-12-06; it was 23), keeps range 13, and its laser is still weak against infantry and no use against aircraft', () => {
    const d = unitDef('shb_lens');
    expect(d.speed).toBe(29);
    expect(d.weapon).toMatchObject({ range: 13, type: 'laser', antiAir: false });
    expect(DAMAGE_PCT.laser.light).toBeLessThan(100);
  });

  it('SHB-14: against armour that is not heavy the joined beam gains only FOCUS_PCT for each lens that joins', () => {
    expect(FOCUS_HEAVY_PCT).toBeGreaterThan(0);
    const g = game([
      { owner: 0, kind: 'shb_lens', tx: 4, ty: 9 },
      { owner: 0, kind: 'shb_lens', tx: 4, ty: 11 },
      { owner: 1, kind: 'hum_rifleman', tx: 11, ty: 10 },
    ]);
    const lenses = all(g, 'shb_lens');
    const target = one(g, 'hum_rifleman', 1);
    target.hp = 100000;
    attack(g, lenses, target);
    let ev: SimEvent[] = [];
    for (let i = 0; i < 60 && target.hp === 100000; i++) ev = run(g, 1);
    expect(shots(ev).filter((e) => e.weapon === 'laser')).toHaveLength(1);
    const own = Math.floor((unitDef('shb_lens').weapon!.damage * (100 + RESONANCE_BONUS)) / 100);
    const joined = Math.floor((2 * own * (100 + FOCUS_PCT)) / 100);
    expect(100000 - target.hp).toBe(damageAgainst({ damage: joined, type: 'laser' }, 'light'));
  });
});

describe('High flyers (SHB-40)', () => {
  const HIGH = ['shb_flicker', 'shb_choir'];
  const armed = [...Object.entries(UNIT_DEFS), ...Object.entries(BUILDING_DEFS)].filter(([, d]) => d.weapon?.antiAir);
  const hero = (k: string): boolean => !!UNIT_DEFS[k]?.hero;
  const excluded = armed.filter(([k, d]) => d.weapon!.type !== 'rocket' && !hero(k) && !d.weapon!.highReach).map(([k]) => k);
  const allowed = armed.filter(([k, d]) => d.weapon!.type === 'rocket' || hero(k) || !!d.weapon!.highReach).map(([k]) => k);

  /** `shooter` (a unit, or a powered building) of player 0 against `target` of player 1, 3 to 4 tiles off, for `n` ticks. */
  const duel = (shooter: string, target: string, order: boolean, n = 200): { lost: number; aimed: boolean } => {
    const building = shooter in BUILDING_DEFS;
    const g = game(building ? [{ owner: 1, kind: target, tx: 9, ty: 10 }] : [{ owner: 0, kind: shooter, tx: 5, ty: 10 }, { owner: 1, kind: target, tx: 8, ty: 10 }], {
      buildings: building
        ? [
            { owner: 0, kind: shooter, tx: 5, ty: 10 },
            { owner: 0, kind: 'shb_well', tx: 1, ty: 1 },
            { owner: 0, kind: 'hum_reactor', tx: 1, ty: 4 },
          ]
        : undefined,
    });
    const foe = one(g, target, 1);
    const me = building ? g.state.buildings[0]! : one(g, shooter);
    if (order && !building) attack(g, [me as Unit], foe);
    let aimed = false;
    for (let i = 0; i < n; i++) {
      foe.cooldown = 99; // it does not shoot back
      tick(g);
      if (me.target === foe.id) aimed = true;
    }
    return { lost: unitDef(target).hp - foe.hp, aimed };
  };

  it('SHB-40: the Flicker and Choir are hit only by rocket weapons, heroes and `highReach` weapons (the Armoured Buggy weapon), as data; no Aegis or Vrax kind has such a limit', () => {
    for (const k of HIGH) expect(unitDef(k).hitOnlyBy, k).toEqual({ types: ['rocket'], heroes: true, highReach: true });
    // The owner's round 5 (2026-12-06): the Armoured Buggy shoots up; since round 10 (SHB-46: "hornet can shoot air") the
    // Choir's laser does too; since round 11 (CMB-22: "base defences should be able to shoot air") every base defence.
    expect(unitDef('hum_buggy').weapon).toMatchObject({ type: 'pierce', antiAir: true, antiGround: true, highReach: true });
    expect([...Object.entries(UNIT_DEFS), ...Object.entries(BUILDING_DEFS)].filter(([, d]) => d.weapon?.highReach).map(([k]) => k)).toEqual(['hum_buggy', 'shb_choir', 'hum_turret', 'ali_spire', 'shb_refractor']);
    for (const [k, d] of Object.entries(UNIT_DEFS)) if (!HIGH.includes(k)) expect(d.hitOnlyBy, k).toBeUndefined();
    // The anti-air weapons this leaves out, and those it allows.
    // The Choir's laser (SHB-46) is not a rocket but reaches high flyers (`highReach`), as the Hornet's rockets do.
    expect(new Set(excluded)).toEqual(new Set(['hum_rifleman', 'shb_flicker']));
    expect(new Set(allowed)).toEqual(new Set(['hum_rocketeer', 'ali_spitter', 'shb_lancer', 'hum_paladin', 'ali_strider', 'shb_heartstone', 'hum_buggy', 'hum_hornet', 'shb_choir', 'hum_turret', 'ali_spire', 'shb_refractor']));
  });

  it('SHB-40: every other anti-air weapon (the Rifleman and Flicker; the defences reach them since CMB-22) neither targets nor damages a Flicker or Choir, on an attack order or on its own', () => {
    for (const k of excluded) {
      // The control: an enemy Flicker or Choir with the limit lifted is hit, so the shooter is armed, powered and in range.
      const choirDef = UNIT_DEFS.shb_choir!;
      const limit = choirDef.hitOnlyBy;
      delete choirDef.hitOnlyBy;
      try {
        expect(duel(k, 'shb_choir', true).lost, `${k} without the limit`).toBeGreaterThan(0);
      } finally {
        choirDef.hitOnlyBy = limit;
      }
      for (const t of HIGH) {
        for (const order of [true, false]) {
          const r = duel(k, t, order);
          expect(r.lost, `${k} on ${t}`).toBe(0);
          expect(r.aimed, `${k} on ${t}`).toBe(false);
        }
      }
    }
  });

  it('SHB-40, CMB-22: rocket weapons, heroes, the Armoured Buggy and every base defence target and damage them (the Rocketeer, Spitter, Splinter, Paladin, Dreadstrider, Heartstone and Armoured Buggy)', () => {
    for (const k of allowed) {
      for (const t of HIGH) {
        expect(duel(k, t, true).lost, `${k} on ${t}, ordered`).toBeGreaterThan(0);
        expect(duel(k, t, false).lost, `${k} on ${t}, on its own`).toBeGreaterThan(0);
      }
    }
  });

  it('SHB-40: a prism bounce skips them', () => {
    const g = game([
      { owner: 0, kind: 'shb_flicker', tx: 5, ty: 10 },
      { owner: 1, kind: 'hum_hauler', tx: 8, ty: 10 },
      { owner: 1, kind: 'shb_choir', tx: 9, ty: 10 },
      { owner: 1, kind: 'shb_flicker', tx: 8, ty: 11 },
    ]);
    const first = one(g, 'hum_hauler', 1);
    const foe = one(g, 'shb_flicker', 1);
    attack(g, [one(g, 'shb_flicker')], first);
    const ev: SimEvent[] = [];
    for (let i = 0; i < 40 && first.hp === unitDef('hum_hauler').hp; i++) {
      foe.cooldown = 99;
      ev.push(...run(g, 1));
    }
    expect(first.hp).toBeLessThan(unitDef('hum_hauler').hp);
    expect(shots(ev).some((e) => e.bounce)).toBe(false);
    expect(one(g, 'shb_choir', 1).hp).toBe(unitDef('shb_choir').hp);
    expect(foe.hp).toBe(unitDef('shb_flicker').hp);
  });

  it('SHB-40: splash spares them, and a shot that may not hit them lands nothing; a rocket\'s or a hero\'s shot aimed at one hits it', () => {
    const land = (type: string, hero: boolean, target: string): number => {
      const g = game([
        { owner: 0, kind: 'shb_tumbler', tx: 3, ty: 3 },
        { owner: 1, kind: target, tx: 10, ty: 10 },
      ]);
      const t = one(g, target, 1);
      g.state.projectiles.push({ hit: g.state.tick + 1, x: t.x, y: t.y, targetId: t.id, owner: 0, damage: 60, type, splash: 1.5, air: true, shooter: -1, ...(hero ? { hero: true } : {}) });
      run(g, 2);
      return unitDef(target).hp - t.hp;
    };
    for (const t of HIGH) {
      expect(land('blast', false, t), t).toBe(0);
      expect(land('beam', false, t), t).toBe(0);
      expect(land('rocket', false, t), t).toBeGreaterThan(0);
      expect(land('beam', true, t), t).toBeGreaterThan(0);
    }
    // The blast of a shot aimed at the ground beside one spares it.
    const g = game([
      { owner: 0, kind: 'shb_tumbler', tx: 3, ty: 3 },
      { owner: 1, kind: 'hum_hauler', tx: 10, ty: 10 },
      { owner: 1, kind: 'shb_flicker', tx: 10, ty: 10 },
    ]);
    const h = one(g, 'hum_hauler', 1);
    g.state.projectiles.push({ hit: g.state.tick + 1, x: h.x, y: h.y, targetId: h.id, owner: 0, damage: 60, type: 'rocket', splash: 1.5, air: false, shooter: -1, hero: true });
    run(g, 2);
    expect(h.hp).toBeLessThan(unitDef('hum_hauler').hp);
    expect(one(g, 'shb_flicker', 1).hp).toBe(unitDef('shb_flicker').hp);
  });

  it('SHB-40: Resonance passes them no share of a hit from a weapon that may not hit them; a rocket\'s share reaches them', () => {
    const shared = (attacker: string): number => {
      const g = game([
        { owner: 0, kind: 'shb_geode', tx: 10, ty: 10 },
        { owner: 0, kind: 'shb_choir', tx: 11, ty: 10 },
        { owner: 0, kind: 'shb_tumbler', tx: 10, ty: 12 },
        { owner: 1, kind: attacker, tx: 5, ty: 10 },
      ]);
      const geode = one(g, 'shb_geode');
      geode.cooldown = 1e9;
      expect(linkedAllies(g.state, geode).map((u) => u.kind).sort()).toEqual(['shb_choir', 'shb_tumbler']);
      attack(g, [one(g, attacker, 1)], geode);
      for (let i = 0; i < 80 && geode.hp === unitDef('shb_geode').hp; i++) {
        geode.cooldown = 99;
        tick(g);
      }
      expect(geode.hp).toBeLessThan(unitDef('shb_geode').hp);
      expect(one(g, 'shb_tumbler').hp).toBeLessThan(unitDef('shb_tumbler').hp);
      return unitDef('shb_choir').hp - one(g, 'shb_choir').hp;
    };
    expect(shared('hum_sentinel')).toBe(0);
    expect(shared('hum_tank')).toBeGreaterThan(0);
  });

  it('SHB-40: a superweapon strike still hits them, as it hits every unit in its radius', () => {
    for (const t of HIGH) {
      const g = game([{ owner: 1, kind: t, tx: 10, ty: 10 }]);
      const u = one(g, t, 1);
      g.state.strikes.push({ kind: 'hum_lance', hit: g.state.tick, x: u.x, y: u.y, owner: 0, damage: 100, radius: Math.floor(2 * FP) });
      tick(g);
      expect(u.hp, t).toBeLessThan(unitDef(t).hp);
    }
  });
});

describe('The Monolith carries the old Choir\'s aura (SHB-47)', () => {
  /** A Monolith that never fires, so only its aura counts. */
  const quiet = (u: Unit): Unit => {
    u.cooldown = 1_000_000;
    return u;
  };

  it('SHB-47, SHB-15, SHB-44: every second, each damaged unit of its owner within 3 tiles of the Monolith, every kind and itself included, regrows 4 hit points, each with a mend event from the Monolith', () => {
    const d = unitDef('shb_monolith');
    expect(d.repair).toEqual({ rate: 4, range: 3, self: 0, area: true });
    const g = game([
      { owner: 0, kind: 'shb_monolith', tx: 10, ty: 10 },
      { owner: 0, kind: 'shb_shardling', tx: 11, ty: 10 },
      { owner: 0, kind: 'shb_flicker', tx: 10, ty: 12 },
      { owner: 0, kind: 'shb_geode', tx: 8, ty: 10 },
      { owner: 0, kind: 'shb_heartstone', tx: 12, ty: 12 },
      { owner: 0, kind: 'shb_choir', tx: 9, ty: 8 }, // the Choir is mended like any unit
      { owner: 0, kind: 'shb_geode', tx: 15, ty: 10 }, // 5 tiles away: out of reach
      { owner: 1, kind: 'hum_hauler', tx: 11, ty: 11 }, // an enemy, unarmed: never mended
    ]);
    const mono = quiet(one(g, 'shb_monolith'));
    const near = [mono, one(g, 'shb_shardling'), one(g, 'shb_flicker'), all(g, 'shb_geode')[0]!, one(g, 'shb_heartstone'), one(g, 'shb_choir')];
    const far = all(g, 'shb_geode')[1]!;
    const foe = one(g, 'hum_hauler', 1);
    foe.auto = false;
    for (const u of [...near, far, foe]) u.hp = 30;
    run(g, 1);
    const at = near.map((u) => u.hp);
    const ev = run(g, 200);
    near.forEach((u, i) => expect(u.hp - at[i]!, u.kind).toBe(10 * d.repair!.rate));
    expect(far.hp).toBe(30);
    expect(ev.some((e) => e.t === 'mend' && e.to === foe.id)).toBe(false);
    const mends = ev.filter((e): e is Extract<SimEvent, { t: 'mend' }> => e.t === 'mend' && e.id === mono.id);
    expect(new Set(mends.map((e) => e.to))).toEqual(new Set(near.map((u) => u.id)));
    expect(mends.every((e) => e.area)).toBe(true);
    expect(mends.filter((e) => e.to === near[1]!.id)).toHaveLength(10);
  });

  it('SHB-47, SHB-15: units of its owner within 3 tiles of a Monolith deal 5% more damage, added to a hero aura and Resonance; several Monoliths give one 5% at most', () => {
    expect(unitDef('shb_monolith').boost).toEqual({ range: 3, pct: 5 });
    const hit = (monoliths: [number, number][]): number => {
      const g = game(
        [
          { owner: 0, kind: 'hum_tank', tx: 5, ty: 10 },
          ...monoliths.map(([tx, ty]): UnitSpawn => ({ owner: 0, kind: 'shb_monolith', tx, ty })),
          { owner: 1, kind: 'hum_hauler', tx: 8, ty: 10 },
        ],
        { players: [{ faction: 'human', credits: 0 }, { faction: 'human', credits: 0 }] },
      );
      for (const m of all(g, 'shb_monolith')) quiet(m);
      const target = one(g, 'hum_hauler', 1);
      attack(g, [one(g, 'hum_tank')], target);
      for (let i = 0; i < 60 && target.hp === unitDef('hum_hauler').hp; i++) run(g, 1);
      return unitDef('hum_hauler').hp - target.hp;
    };
    const w = unitDef('hum_tank').weapon!;
    const raised = (pct: number): number => damageAgainst({ damage: Math.floor((w.damage * (100 + pct)) / 100), type: w.type }, 'heavy');
    expect(hit([])).toBe(damageAgainst(w, 'heavy'));
    expect(hit([[5, 8]])).toBe(raised(5));
    expect(hit([[5, 8], [3, 11], [6, 12]])).toBe(raised(5));
    expect(hit([[5, 16]])).toBe(damageAgainst(w, 'heavy')); // 6 tiles off: out of reach
    const g = game([
      { owner: 0, kind: 'shb_geode', tx: 10, ty: 10 },
      { owner: 0, kind: 'shb_geode', tx: 12, ty: 10 },
      { owner: 0, kind: 'shb_heartstone', tx: 10, ty: 13 },
      { owner: 0, kind: 'shb_monolith', tx: 9, ty: 10 },
    ]);
    const geode = all(g, 'shb_geode')[0]!;
    run(g, 1);
    expect(boostBonus(g.state, 0, geode.x, geode.y)).toBe(5);
    expect(boostBonus(g.state, 1, geode.x, geode.y)).toBe(0);
    expect(auraBonus(g.state, 0, geode.x, geode.y, geode.id)).toBe(unitDef('shb_heartstone').aura!.pct);
    expect(linkedAllies(g.state, geode).length).toBe(3);
  });
});

describe('The Choir, a fast attacker (SHB-46, SHB-48)', () => {
  const choirDef = unitDef('shb_choir');

  it('SHB-46, SHB-57: a high-flying Shardborn aircraft from the Geode Forge: 500 hit points since SHB-57 (was 300), speed 60, vision 8, cost 1100 since SHB-53 (800 in round 10, 900 in the first draft), 600 ticks since SHB-57 (was 420), AI role tank, resonant, no shatter; four laser pulses 3 ticks apart (22 damage since SHB-58, 18 before), range 7.5 since SHB-56 (was 5), ground and air, 90 ticks to reload since SHB-53 (was 60); it fires on the move', () => {
    expect(choirDef).toMatchObject({ faction: 'crystal', name: 'Choir', speed: 60, hp: 500, vision: 8, cost: 1100, buildTime: 600, builtAt: 'shb_forge', requires: [], armor: 'air', air: true, firesMoving: true, role: 'tank', resonant: true });
    expect(choirDef.hitOnlyBy).toEqual(HIGH_FLYER);
    expect(choirDef.shatter).toBeUndefined();
    expect(choirDef.weapon).toEqual({ damage: 22, range: 7.5, cooldown: 80, type: 'laser', antiAir: true, antiGround: true, highReach: true, salvo: { count: 4, gap: 3 } });
    expect(choirDef.weapon!.flight).toBeUndefined();
    // No heal, no boost, no link widening: those are the Monolith's now (SHB-47).
    expect(choirDef.repair).toBeUndefined();
    expect(choirDef.boost).toBeUndefined();
    expect(choirDef.link).toBeUndefined();
    // Laser hurts aircraft now (it did nothing to them before), so the Choir's pulses hit air as the Hornet's rockets do.
    expect(DAMAGE_PCT.laser.air).toBe(100);
  });

  it('SHB-46, SHB-53: its burst is four pulses, one every 3 ticks, each hitting on its own tick with no flight, then 90 ticks to reload', () => {
    const g = game([
      { owner: 0, kind: 'shb_choir', tx: 10, ty: 10 },
      { owner: 1, kind: 'hum_tank', tx: 13, ty: 10 },
    ]);
    const c = one(g, 'shb_choir');
    const t = one(g, 'hum_tank', 1);
    t.hp = 1_000_000;
    t.cooldown = 1_000_000;
    attack(g, [c], t);
    const hits: number[] = [];
    const fired: number[] = [];
    for (let i = 0; i < 100; i++) {
      const before = t.hp;
      const now = g.state.tick;
      tick(g);
      for (const e of g.state.events) if (e.t === 'shot' && e.src === c.id) fired.push(now + (e.delay ?? 0));
      if (t.hp < before) hits.push(now);
      // keep it still so the reload is all that times it
      t.cooldown = 1_000_000;
    }
    const per = damageAgainst(choirDef.weapon!, 'heavy');
    expect(per).toBe(Math.floor((22 * DAMAGE_PCT.laser.heavy) / 100));
    const first = fired[0]!;
    expect(fired.slice(0, 4).map((x) => x - first)).toEqual([0, 3, 6, 9]);
    expect(fired[4]! - first).toBe(80);
    // Each pulse hurts on its own launch tick (no flight).
    expect(hits.slice(0, 4)).toEqual(fired.slice(0, 4));
  });

  it('SHB-46: it hits aircraft at full laser damage (aircraft limits aside) and ground units; on a move order it fires at an enemy in range without stopping', () => {
    // Every aircraft in the game flies high (SHB-40), which only rockets, heroes and highReach weapons reach; the limit is
    // lifted here to show the laser's own damage to air armour.
    const flickerDef = UNIT_DEFS.shb_flicker!;
    const limit = flickerDef.hitOnlyBy;
    delete flickerDef.hitOnlyBy;
    try {
      const g = game(
        [
          { owner: 0, kind: 'shb_choir', tx: 10, ty: 10 },
          { owner: 1, kind: 'shb_flicker', tx: 13, ty: 10 },
        ],
        { players: [{ faction: 'crystal', credits: 0 }, { faction: 'crystal', credits: 0 }] },
      );
      const f = one(g, 'shb_flicker', 1);
      f.hp = 1_000_000;
      f.cooldown = 1_000_000;
      attack(g, [one(g, 'shb_choir')], f);
      for (let i = 0; i < 40 && f.hp === 1_000_000; i++) run(g, 1);
      expect(1_000_000 - f.hp).toBe(damageAgainst(choirDef.weapon!, 'air'));
      expect(damageAgainst(choirDef.weapon!, 'air')).toBe(22);
    } finally {
      flickerDef.hitOnlyBy = limit;
    }
    const g = game([
      { owner: 0, kind: 'shb_choir', tx: 5, ty: 10 },
      { owner: 1, kind: 'hum_tank', tx: 15, ty: 12 },
    ]);
    const c = one(g, 'shb_choir');
    const t = one(g, 'hum_tank', 1);
    t.hp = 1_000_000;
    submit(g, { type: 'move', player: 0, units: [c.id], x: 30 * FP + 128, y: 10 * FP + 128 });
    let shotsMoving = 0;
    for (let i = 0; i < 200; i++) {
      t.cooldown = 1_000_000;
      tick(g);
      if (g.state.events.some((e) => e.t === 'shot' && e.src === c.id) && c.mode === 'move') shotsMoving++;
    }
    expect(shotsMoving).toBeGreaterThan(0);
    expect(Math.floor(c.x / FP)).toBeGreaterThanOrEqual(29);
  });

  it('SHB-48: the escort is retired: no unit is unarmed and following attack-moves; a Choir on an attack-move fights the enemies it meets like any armed unit', () => {
    for (const [k, d] of Object.entries(UNIT_DEFS)) expect('escort' in d, k).toBe(false);
    const g = game([
      { owner: 0, kind: 'shb_choir', tx: 3, ty: 10 },
      { owner: 1, kind: 'hum_tank', tx: 20, ty: 10 },
    ]);
    const c = one(g, 'shb_choir');
    const t = one(g, 'hum_tank', 1);
    t.hp = 1_000_000;
    submit(g, { type: 'attackmove', player: 0, units: [c.id], x: 30 * FP + 128, y: 10 * FP + 128 });
    let fired = false;
    for (let i = 0; i < 400 && !fired; i++) {
      t.cooldown = 1_000_000;
      tick(g);
      fired = g.state.events.some((e) => e.t === 'shot' && e.src === c.id);
    }
    expect(fired).toBe(true);
    expect(c.target).toBe(t.id);
  });
});

describe('Air units keep apart (SHB-22)', () => {
  it('SHB-22: two air units closer than the sum of their radii are pushed apart until they are not, the same way every run', () => {
    const setup = (): Game =>
      game([
        { owner: 0, kind: 'shb_flicker', tx: 10, ty: 10 },
        { owner: 0, kind: 'shb_flicker', tx: 10, ty: 10 },
        { owner: 0, kind: 'shb_choir', tx: 10, ty: 10 },
        { owner: 1, kind: 'shb_flicker', tx: 10, ty: 10 }, // an enemy aircraft keeps apart too
      ]);
    const g = setup();
    const air = g.state.units.slice();
    run(g, 100);
    for (let i = 0; i < air.length; i++)
      for (let j = i + 1; j < air.length; j++) {
        const a = air[i]!;
        const b = air[j]!;
        expect(Math.hypot(a.x - b.x, a.y - b.y), `${a.id}-${b.id}`).toBeGreaterThanOrEqual(unitDef(a.kind).radius + unitDef(b.kind).radius - 2);
      }
    const h = setup();
    run(h, 100);
    expect(h.state.units.map((u) => [u.x, u.y])).toEqual(g.state.units.map((u) => [u.x, u.y]));
  });

  it('SHB-22: the push never stops an aircraft on its way, and ground units are not pushed by aircraft', () => {
    const g = game([
      { owner: 0, kind: 'shb_flicker', tx: 5, ty: 10 },
      { owner: 0, kind: 'shb_flicker', tx: 5, ty: 10 },
      { owner: 0, kind: 'shb_tumbler', tx: 20, ty: 10 },
    ]);
    const [a, b] = all(g, 'shb_flicker') as [Unit, Unit];
    const t = one(g, 'shb_tumbler');
    const tx = t.x;
    const ty = t.y;
    submit(g, { type: 'move', player: 0, units: [a.id, b.id], x: 30 * FP + 128, y: 10 * FP + 128 });
    run(g, 200);
    for (const u of [a, b]) expect(Math.floor(u.x / FP)).toBeGreaterThanOrEqual(29);
    expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(2 * unitDef('shb_flicker').radius - 2);
    expect([t.x, t.y]).toEqual([tx, ty]);
  });

  it('SHB-22: Aegis and Vrax have no aircraft, so the rule never touches them', () => {
    for (const d of Object.values(UNIT_DEFS)) if (d.faction !== 'crystal') expect(d.air, d.name).toBeFalsy();
  });
});

describe('The Starfall Engine (SHB-16)', () => {
  it('SHB-16: its strike adds 120 shards, which never regrow, to every open tile within 1.5 tiles of the impact', () => {
    expect(buildingDef('shb_cascade').superweapon!.seeds).toEqual(CASCADE_SEEDS);
    expect(CASCADE_SEEDS).toEqual({ radius: 1.5, amount: 120 });
    const map = open((x, y) => (x === 21 && y === 20 ? 300 : 0), (x, y) => x === 19 && y === 19);
    const g = game([], {
      map,
      buildings: [
        { owner: 0, kind: 'shb_cascade', tx: 2, ty: 2 },
        { owner: 0, kind: 'shb_well', tx: 6, ty: 2 },
        { owner: 0, kind: 'shb_well', tx: 9, ty: 2 },
        { owner: 1, kind: 'hum_hq', tx: 34, ty: 34 },
      ],
    });
    const cascade = g.state.buildings[0]!;
    cascade.charge = buildingDef('shb_cascade').superweapon!.charge;
    submit(g, { type: 'superweapon', player: 0, building: cascade.id, x: 20 * FP + 128, y: 20 * FP + 128 });
    run(g, 80);
    // The impact tile and its eight neighbours (centres within 1.41 tiles); the next ring is 2 tiles out.
    for (let y = 18; y <= 22; y++)
      for (let x = 18; x <= 22; x++) {
        const inside = Math.abs(x - 20) <= 1 && Math.abs(y - 20) <= 1;
        const want = x === 19 && y === 19 ? 0 : (x === 21 && y === 20 ? 300 : 0) + (inside ? 120 : 0);
        expect(tile(g, x, y), `${x},${y}`).toBe(want);
      }
    expect(g.state.shardSeed[20 * W + 20]).toBe(0);
    run(g, 300);
    expect(tile(g, 20, 20)).toBe(120);
  });
});
