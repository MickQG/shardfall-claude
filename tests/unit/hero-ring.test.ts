import { describe, expect, it } from 'vitest';
import { UNIT_DEFS } from '../../src/data/defs';
import { centerOnTile, mapBounds, MAX_ZOOM, MIN_ZOOM, type Camera } from '../../src/render/camera';
import type { RenderUnit } from '../../src/render/interp';
import { isoProjector, type Projector } from '../../src/render/projector';
import { heroRingLevel, heroRingRadius, HERO_RING_DIM, HERO_RING_SCALE } from '../../src/render/rings';
import { poseProjector } from '../../src/render3d/projector3d';
import { pickUnit, toScreenUnits } from '../../src/ui/selection';
import { FP } from '../../src/sim';

const HEROES = Object.keys(UNIT_DEFS).filter((k) => UNIT_DEFS[k]!.hero);
const VP = { width: 1280, height: 720 };
const BOUNDS = mapBounds(96, 96);
const ru = (id: number, kind: string, tx: number, ty: number, owner = 0): RenderUnit => ({ id, owner, kind, tx, ty, hp: 1, load: 0, rank: 0, target: -1 }) as RenderUnit;

describe('HERO-10: a hero stands in a ring', () => {
  it('HERO-10: the three heroes (Paladin, Dreadstrider, Heartstone) each have a ring, a little wider than their radius; no other unit has one', () => {
    expect(HEROES.sort()).toEqual(['ali_strider', 'hum_paladin', 'shb_heartstone']);
    for (const k of HEROES) {
      const r = heroRingRadius(k)!;
      expect(r).toBeCloseTo((UNIT_DEFS[k]!.radius / FP) * HERO_RING_SCALE, 6);
      expect(r).toBeGreaterThan(UNIT_DEFS[k]!.radius / FP);
    }
    for (const k of Object.keys(UNIT_DEFS).filter((k) => !UNIT_DEFS[k]!.hero)) expect(heroRingRadius(k)).toBeNull();
  });

  it('HERO-10: the ring is subtle when unselected and brighter, at the full team colour, when selected (never above it)', () => {
    expect(heroRingLevel(true)).toBe(1);
    expect(heroRingLevel(false)).toBe(HERO_RING_DIM);
    expect(heroRingLevel(false)).toBeLessThan(heroRingLevel(true));
    expect(heroRingLevel(false)).toBeGreaterThan(0);
  });

  it('HERO-10: both views draw it: the 3D view with the team colour at that level, the classic view with a team-coloured ellipse', async () => {
    const fs = await import('node:fs');
    const v3 = fs.readFileSync('src/render3d/view3d.ts', 'utf8');
    expect(v3).toMatch(/heroR !== null\) this\.ringAt\([^;]*o\.team[^;]*heroRingLevel\(sel\)/);
    const v2 = fs.readFileSync('src/render/gameView.ts', 'utf8');
    expect(v2).toMatch(/heroRingRadius\(u\.kind\)/);
    expect(v2).toMatch(/stroke\(\{ color: bc, width: 3 \}\)/);
    expect(v2).toMatch(/heroRingLevel\(sel\)/);
  });

  const views: [string, (c: Camera) => Projector][] = [
    ['3D view', (c) => poseProjector(c, VP)],
    ['classic view', (c) => isoProjector(c, VP)],
  ];
  for (const [name, make] of views) {
    for (const kind of HEROES) {
      for (const zoom of [MIN_ZOOM, 1, MAX_ZOOM]) {
        it(`HERO-10: ${name}, ${kind}, zoom ${zoom}: a click anywhere on the ring's edge or inside it selects the hero`, () => {
          const cam = centerOnTile({ x: 0, y: 0, zoom }, 40, 40, BOUNDS);
          const proj = make(cam);
          const r = heroRingRadius(kind)!;
          const units = toScreenUnits([ru(1, kind, 40, 40)], proj);
          expect(units).toHaveLength(1);
          const c = proj.toScreen(40, 40);
          expect(pickUnit(units, c.x, c.y, 0)).toBe(1);
          for (let i = 0; i < 24; i++) {
            const a = (i * Math.PI) / 12;
            for (const k of [1, 0.5]) {
              const p = proj.toScreen(40 + r * k * Math.cos(a), 40 + r * k * Math.sin(a));
              expect(pickUnit(units, p.x, p.y, 0)).toBe(1);
            }
          }
        });
      }
    }
  }

  it('HERO-10 / CTL-23: a hero off the screen is not picked: it is left out of the projected units', () => {
    const cam = centerOnTile({ x: 0, y: 0, zoom: 1 }, 10, 10, BOUNDS);
    const proj = poseProjector(cam, VP);
    expect(toScreenUnits([ru(1, 'hum_paladin', 90, 90)], proj)).toHaveLength(0);
  });
});
