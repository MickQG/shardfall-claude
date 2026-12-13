import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS, UNIT_DEFS } from '../../src/data/defs';
import { bakeModel } from '../../src/render/voxel/bake';
import { BUILDING_MODELS } from '../../src/render/voxel/buildings';
import { UNIT_MODELS } from '../../src/render/voxel/models';
import { voxelCount } from '../../src/render/voxel/model';
import type { SimEvent } from '../../src/sim';

const FP = 256;
const shb = (o: Record<string, unknown>): string[] => Object.keys(o).filter((k) => k.startsWith('shb_'));

describe('Shardborn in the classic view', () => {
  it('SHB-20: every Shardborn unit and building kind has a voxel model in crystal colours that bakes with team colour showing', () => {
    expect(shb(UNIT_DEFS).length).toBe(10);
    expect(shb(BUILDING_DEFS).length).toBe(8);
    const models = [...shb(UNIT_DEFS).map((k) => UNIT_MODELS[k]!().hull), ...shb(BUILDING_DEFS).map((k) => BUILDING_MODELS[k]!())];
    for (const m of models) {
      expect(voxelCount(m)).toBeGreaterThan(60);
      expect(m.materials.some((x) => x.team)).toBe(true);
      expect(m.materials.some((x) => x.glow && (x.color >> 8 & 255) > 200)).toBe(true); // teal or pink glow
      const red = bakeModel(m, { team: 0xff0000, facing: 0, facings: 1 });
      const blue = bakeModel(m, { team: 0x0000ff, facing: 0, facings: 1 });
      expect(Buffer.from(red.pixels).equals(Buffer.from(blue.pixels))).toBe(false);
    }
  });

  it('SHB-20: effects draw prism and lens-feed shots, a Shardborn death and a shatter event without errors', async () => {
    const { Effects } = await import('../../src/render/effects');
    const base = { t: 'shot' as const, x: 2 * FP, y: 2 * FP, tx: 8 * FP, ty: 5 * FP, owner: 0, air: false, flight: 0, src: 7 };
    const events: SimEvent[] = [
      { ...base, weapon: 'prism' },
      { ...base, weapon: 'prism', bounce: true },
      { ...base, weapon: 'lensFeed' },
      { ...base, weapon: 'lance', flight: 5 },
      { ...base, weapon: 'someFutureWeapon' },
      { t: 'die', id: 7, kind: 'shb_geode', owner: 0, x: 3 * FP, y: 3 * FP, big: false } as SimEvent,
      { t: 'die', id: 8, kind: 'shb_monolith', owner: 0, x: 3 * FP, y: 3 * FP, big: true } as SimEvent,
      { t: 'shatter', x: 3 * FP, y: 3 * FP, owner: 0, amount: 400 },
    ];
    const fx = new Effects();
    for (const e of events) fx.spawn(e, 0, () => 'shb_lens');
    expect(fx.layer.children.length).toBeGreaterThan(events.length);
    fx.update(100);
    fx.update(20000);
    expect(fx.layer.children.length).toBe(0);
  });

  it("SHB-20: the Monolith's rail beams are drawn as pink crystal beams, not the walkers' rail streak", async () => {
    const { Effects } = await import('../../src/render/effects');
    const rail = { t: 'shot' as const, x: 2 * FP, y: 2 * FP, tx: 8 * FP, ty: 5 * FP, owner: 0, air: false, flight: 0, src: 7, weapon: 'rail' };
    const drawn = (kind: string): number => {
      const fx = new Effects();
      fx.spawn(rail, 0, () => kind);
      return fx.layer.children.length;
    };
    // A rail streak charges, streaks and throws a burst of sparks; a crystal beam is a flash and a beam, and a unit's
    // beam a small charge glow before them (SHB-45; the Refractor, a building, does not charge).
    expect(drawn('hum_sentinel')).toBeGreaterThan(5);
    expect(drawn('shb_monolith')).toBe(drawn('shb_refractor') + 1);
    expect(drawn('shb_monolith')).toBeLessThan(drawn('hum_sentinel'));
  });
});
