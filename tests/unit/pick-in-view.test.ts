import { describe, expect, it } from 'vitest';
import { buildingDef } from '../../src/data/defs';
import { centerOnTile, mapBounds, MAX_ZOOM, MIN_ZOOM, type Camera } from '../../src/render/camera';
import type { RenderUnit } from '../../src/render/interp';
import { isoProjector, type Projector } from '../../src/render/projector';
import { tileToScreen } from '../../src/render/iso';
import { cameraPose } from '../../src/render3d/camera3d';
import { poseProjector } from '../../src/render3d/projector3d';
import { AIR_Y, airBodyTop, airY } from '../../src/render3d/air3d';
import { SHB_UNIT_RIGS } from '../../src/render3d/shardbornUnits';
import { hitTest, type HitContext } from '../../src/ui/hit';
import { bodyLift, boxSelect, pickScore, pickUnit, PICK_RADIUS, toScreenUnits } from '../../src/ui/selection';

const VP = { width: 1280, height: 720 };
const MAP = 96;
const BOUNDS = mapBounds(MAP, MAP);
const ru = (id: number, kind: string, tx: number, ty: number, owner = 0): RenderUnit => ({ id, owner, kind, tx, ty, hp: 1, load: 0, rank: 0, target: -1 }) as RenderUnit;

/** The hit-test context game.ts builds, for a projector and a scene. */
function ctx(proj: Projector, units: readonly RenderUnit[], buildings: HitContext['buildings']): HitContext {
  return {
    player: 0,
    units: toScreenUnits(units, proj),
    buildings,
    toWorld: (sx, sy) => {
      const g = proj.toGround(sx, sy);
      return tileToScreen(g.x, g.y);
    },
    blocked: () => false,
    shardAt: () => false,
  };
}

/** Every own unit on every tile of the map: whatever a click lands on, an own unit is somewhere on the map. */
const everywhere = (kind: string): RenderUnit[] => {
  const out: RenderUnit[] = [];
  for (let y = 0; y < MAP; y++) for (let x = 0; x < MAP; x++) out.push(ru(y * MAP + x + 1, kind, x + 0.5, y + 0.5));
  return out;
};

describe('picking only what is in view (CTL-23)', () => {
  /** Zoomed in at the lowest pitch over (30, 30), and a ground point where the camera plane meets the ground: just past the eye. */
  const closeUp = () => {
    const cam: Camera = centerOnTile({ x: 0, y: 0, zoom: MAX_ZOOM }, 30, 30, BOUNDS);
    const eye = cameraPose(cam).position;
    return { cam, proj: poseProjector(cam, VP), plane: { x: eye[0] + 1.2, y: eye[2] + 1.2 } };
  };

  it('CTL-23: an own unit where the camera plane meets the ground gets a pick reach bigger than the screen, and the projector says it is out of view', () => {
    const { proj, plane } = closeUp();
    const centre = proj.toScreen(30.5, 30.5);
    // The hazard: projected without the in-view test, its reach covers the whole screen, so it would win a click anywhere.
    const raw = toScreenUnits([ru(1, 'shb_shardling', plane.x, plane.y)], { toScreen: proj.toScreen, toGround: proj.toGround })[0]!;
    expect(raw.r!).toBeGreaterThan(VP.width * 10);
    expect(pickScore(raw, centre.x, centre.y, PICK_RADIUS)).toBeLessThan(1);
    expect(proj.inView!(plane.x, plane.y)).toBe(false);
    expect(proj.inView!(30, 30)).toBe(true);
    expect(toScreenUnits([ru(1, 'shb_shardling', plane.x, plane.y)], proj)).toEqual([]);
  });

  it('CTL-23: clicking an own building near the base, zoomed in, selects the building, not an own unit out of sight', () => {
    const { proj, plane } = closeUp();
    // The Seed Core under the screen centre; own units around the camera plane, out of sight below and behind the view.
    const core = { id: 100, owner: 0, kind: 'shb_core', tx: 29, ty: 29 };
    const units = [ru(1, 'shb_shardling', plane.x, plane.y), ru(2, 'shb_monolith', plane.x - 0.2, plane.y - 0.2), ru(3, 'shb_choir', plane.x + 0.3, plane.y + 0.3), ru(4, 'shb_tumbler', plane.x + 0.2, plane.y)];
    const d = buildingDef('shb_core');
    const c = proj.toScreen(core.tx + d.w / 2, core.ty + d.h / 2);
    const h = hitTest(ctx(proj, units, [core]), c.x, c.y);
    expect(h.ownUnit).toBeNull();
    expect(h.ownBuilding).toBe(100);
    // Empty ground beside it selects no unit either (so the click clears the selection, CTL-1).
    const g = proj.toScreen(36, 24);
    expect(hitTest(ctx(proj, units, [core]), g.x, g.y).ownUnit).toBeNull();
  });

  it('CTL-23: at every zoom and wherever the camera is, a click only ever lands on a unit drawn within its reach on screen', () => {
    for (const zoom of [MIN_ZOOM, 1, 1.8, MAX_ZOOM]) {
      for (const [tx, ty] of [[30, 30], [4, 4], [92, 92], [4, 92], [48, 48]] as const) {
        const proj = poseProjector(centerOnTile({ x: 0, y: 0, zoom }, tx, ty, BOUNDS), VP);
        const all = everywhere('shb_monolith');
        const byId = new Map(all.map((u) => [u.id, u]));
        const su = toScreenUnits(all, proj);
        for (const u of su) {
          // Nothing out of view, and no reach bigger than the largest unit drawn at the closest zoom.
          const w = byId.get(u.id)!;
          expect(proj.inView!(w.tx, w.ty)).toBe(true);
          expect(u.r!).toBeLessThan(VP.height / 2);
        }
        for (let sx = 0; sx <= VP.width; sx += 160) {
          for (let sy = 0; sy <= VP.height; sy += 120) {
            const h = hitTest({ ...ctx(proj, [], []), units: su }, sx, sy);
            if (h.ownUnit === null) continue;
            const u = su.find((q) => q.id === h.ownUnit)!;
            expect(pickScore(u, sx, sy, PICK_RADIUS)).toBeLessThanOrEqual(1);
          }
        }
      }
    }
  }, 30_000); // every tile of the map at 20 camera poses: slow under a loaded parallel run

  it('CTL-23: a box over the whole screen takes in every unit on it, up to the far edge, and none out of sight', () => {
    const { proj, cam, plane } = closeUp();
    const eye = cameraPose(cam).position;
    // On screen at the centre and near the top edge; behind the camera; on the camera plane.
    const units = [ru(1, 'shb_shardling', 30, 30), ru(2, 'shb_shardling', eye[0] + 6, eye[2] + 6), ru(3, 'shb_shardling', 18, 18), ru(4, 'shb_shardling', plane.x, plane.y)];
    expect(boxSelect(toScreenUnits(units, proj), 0, 0, VP.width, VP.height, 0)).toEqual([1, 3]);
  });

  it('CTL-23: the classic view has no out-of-view units to drop: every unit is projected as before', () => {
    const proj = isoProjector({ x: 0, y: 0, zoom: 1 }, VP);
    expect(proj.inView).toBeUndefined();
    expect(toScreenUnits([ru(1, 'hum_tank', 5, 5), ru(2, 'hum_tank', 90, 90)], proj).map((u) => u.id)).toEqual([1, 2]);
  });

  it('CTL-23 CTL-1: a click anywhere up the body of a Shardborn aircraft, drawn at its own flying height in the 3D view, selects it', () => {
    for (const kind of ['shb_flicker', 'shb_choir']) {
      // The top of the body comes from the same lift the 3D view flies it at (airY), above the old default for aircraft.
      const def = SHB_UNIT_RIGS[kind]!();
      expect(airY(def)).toBeGreaterThan(AIR_Y);
      const top = airBodyTop(kind)!;
      expect(top).toBeCloseTo((airY(def) + def.height * (def.scale ?? 1)) * 45, 6);
      expect(top).toBeGreaterThan(bodyLift(kind) + 15);
      for (const zoom of [1, MAX_ZOOM]) {
        const proj = poseProjector(centerOnTile({ x: 0, y: 0, zoom }, 30, 30, BOUNDS), VP);
        const su = toScreenUnits([ru(1, kind, 30, 30)], proj);
        // Bottom of the hull, middle, and just under the top of the body, where it is drawn: each selects it.
        for (const lift of [airY(def) * 45, (airY(def) + def.height * (def.scale ?? 1) * 0.5) * 45, top * 0.98]) {
          const p = proj.toScreen(30, 30, lift);
          expect(pickUnit(su, p.x, p.y, 0), `${kind} at zoom ${zoom}, lift ${lift.toFixed(0)}`).toBe(1);
        }
        // Picked as before with the old height, the top of the body at the closest zoom was out of reach (the Flicker; the
        // flat Choir saucer of SHB-49 is low enough that its top was always in reach).
        if (zoom === MAX_ZOOM && kind === 'shb_flicker') {
          const old = toScreenUnits([ru(1, kind, 30, 30)], { toScreen: proj.toScreen, toGround: proj.toGround });
          const p = proj.toScreen(30, 30, top * 0.98);
          expect(pickUnit(old, p.x, p.y, 0)).toBeNull();
        }
      }
    }
    // Ground units keep the default body height.
    expect(airBodyTop('shb_shardling')).toBeNull();
    expect(airBodyTop('hum_tank')).toBeNull();
  });
});
