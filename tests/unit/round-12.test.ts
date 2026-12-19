import { describe, expect, it } from 'vitest';
import { DAMAGE_PCT, unitDef } from '../../src/data/defs';
import { NET_VERSION } from '../../src/net/protocol';
import { createGame, damageAgainst, tick, type MapDef, type UnitSpawn } from '../../src/sim';

const W = 40;
const open = (): MapDef => ({ width: W, height: 30, heights: new Array<number>(W * 30).fill(0) });

/** One Hornet (player 0) against one Choir (player 1), `gap` tiles apart in the open, fought to the end. */
const duel = (gap: number): { hornet: number; choir: number } => {
  const units: UnitSpawn[] = [
    { owner: 0, kind: 'hum_hornet', tx: 10, ty: 10 },
    { owner: 1, kind: 'shb_choir', tx: 10 + gap, ty: 10 },
  ];
  const g = createGame({ seed: 5, map: open(), units });
  const hp = (owner: number): number => g.state.units.find((u) => u.owner === owner && u.hp > 0)?.hp ?? 0;
  for (let i = 0; i < 4000 && hp(0) > 0 && hp(1) > 0; i++) tick(g);
  return { hornet: hp(0), choir: hp(1) };
};

describe('Owner\'s round 12: ranges (HRN-10, SHB-56)', () => {
  it('HRN-10: the Hornet\'s rockets reach 7 tiles; the rest of its barrage is unchanged', () => {
    expect(unitDef('hum_hornet').weapon).toMatchObject({ damage: 16, range: 7, cooldown: 100, type: 'rocket', salvo: { count: 6, gap: 2 } });
    expect(NET_VERSION).toBeGreaterThanOrEqual(21); // 22 since round 13 (CMB-23, CMB-24)
  });

  it('SHB-56: the Choir\'s pulses reach 7.5 tiles, half a tile past the Hornet; the rest of its burst is unchanged', () => {
    const c = unitDef('shb_choir').weapon!;
    expect(c).toMatchObject({ damage: 22, range: 7.5, cooldown: 80, type: 'laser', salvo: { count: 4, gap: 3 } });
    expect(c.range - unitDef('hum_hornet').weapon!.range).toBe(0.5);
  });

  it('SHB-56, SHB-54: the Hornet still counters the Choir at the new ranges: 19 a rocket on air against 8 a pulse on light (SHB-58); it wins a duel from 4 or 8 tiles with more than a third of its hit points (SHB-57: the Choir has 500; SHB-58)', () => {
    expect(damageAgainst(unitDef('hum_hornet').weapon!, 'air')).toBe(Math.floor((16 * DAMAGE_PCT.rocket.air) / 100));
    expect(damageAgainst(unitDef('hum_hornet').weapon!, 'air')).toBe(19);
    expect(damageAgainst(unitDef('shb_choir').weapon!, 'light')).toBe(8);
    for (const gap of [4, 8]) {
      const r = duel(gap);
      expect(r.choir, `from ${gap}`).toBe(0);
      expect(r.hornet, `from ${gap}`).toBeGreaterThan(unitDef('hum_hornet').hp / 3);
    }
  });
});

describe('Owner\'s round 12: hit points and build times (SHB-57, HRN-11, SKM-8)', () => {
  it('SHB-57: the Choir has 500 hit points (was 300) and takes 600 ticks, 30 s, to build (was 420)', () => {
    expect(unitDef('shb_choir')).toMatchObject({ hp: 500, buildTime: 600 });
    expect(unitDef('shb_choir').buildTime / 20).toBe(30);
  });

  it('HRN-11: the Hornet takes 600 ticks, 30 s, to build (was 420)', () => {
    expect(unitDef('hum_hornet').buildTime).toBe(600);
  });

  it('SKM-8: the Glare Skimmer takes 600 ticks, 30 s, to build (was 520)', () => {
    expect(unitDef('ali_skimmer').buildTime).toBe(600);
  });
});

describe('Owner\'s round 12: reloads (HRN-12, SHB-58)', () => {
  it('HRN-12: the Hornet reloads for 100 ticks, 5 s (was 120), between barrages of six 16-damage rockets', () => {
    expect(unitDef('hum_hornet').weapon).toMatchObject({ damage: 16, cooldown: 100, salvo: { count: 6, gap: 2 } });
  });

  it('SHB-58: the Choir fires four 22-damage pulses (was 18) and reloads for 80 ticks, 4 s (was 90)', () => {
    expect(unitDef('shb_choir').weapon).toMatchObject({ damage: 22, cooldown: 80, salvo: { count: 4, gap: 3 } });
  });
});
