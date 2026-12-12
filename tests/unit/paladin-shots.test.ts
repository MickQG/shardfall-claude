import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ELITE_SHOT_2D, muzzleOf, shotColor2D } from '../../src/render/effects';
import { muzzleFor } from '../../src/render/gfx';
import { LOOKS } from '../../src/render3d/fx3d';
import { UNIT_RIGS } from '../../src/render3d/units3d';

/** A colour's hue, degrees from red (0..180 either way round the wheel). */
function hueFromRed(c: number): number {
  const hsl = { h: 0, s: 0, l: 0 };
  new THREE.Color(c).getHSL(hsl);
  const h = hsl.h * 360;
  return Math.min(h, 360 - h);
}

describe('the Paladin\'s red shots (HERO-12)', () => {
  it('HERO-12: in the 3D view the Paladin\'s cannon and missiles are red, shot and flash, and their looks are its own', () => {
    const paladin = UNIT_RIGS.hum_paladin!();
    expect(paladin.weapon).toBe('heroCannon');
    for (const look of ['heroCannon', 'missile'] as const) {
      expect(hueFromRed(LOOKS[look].color), look).toBeLessThan(12);
      expect(hueFromRed(LOOKS[look].flashColor), look).toBeLessThan(15);
    }
    // No other unit draws its shots with the Paladin's looks.
    for (const [k, make] of Object.entries(UNIT_RIGS)) {
      if (k === 'hum_paladin') continue;
      expect(['heroCannon', 'missile'], k).not.toContain(make().weapon);
    }
  });

  it('HERO-12: the Dreadstrider keeps its own green acid, unlike the Paladin\'s red', () => {
    const strider = UNIT_RIGS.ali_strider!();
    expect(strider.weapon).toBe('heroAcid');
    expect(LOOKS.heroAcid.color).not.toBe(LOOKS.heroCannon.color);
    expect(hueFromRed(LOOKS.heroAcid.color)).toBeGreaterThan(60);
    expect(hueFromRed(LOOKS.heroAcid.flashColor)).toBeGreaterThan(60);
  });

  it('HERO-12: in the classic view the Paladin\'s shells and missiles and their flashes are red; other units keep their colours', () => {
    for (const w of ['blast', 'missile']) {
      expect(hueFromRed(shotColor2D(w, 'hum_paladin')), w).toBeLessThan(12);
      expect(hueFromRed(muzzleOf(w, 'hum_paladin').color), w).toBeLessThan(15);
    }
    // The Dreadstrider's and the artillery's blast shells are not the Paladin's colour.
    expect(shotColor2D('blast', 'ali_strider')).not.toBe(shotColor2D('blast', 'hum_paladin'));
    expect(shotColor2D('blast', 'hum_artillery')).not.toBe(shotColor2D('blast', 'hum_paladin'));
    expect(muzzleOf('blast', 'hum_artillery')).toEqual(muzzleFor('blast'));
    // Elite shots glow in the elite colour, the Paladin's too (BAL-7).
    expect(shotColor2D('blast', 'hum_paladin', true)).toBe(ELITE_SHOT_2D);
  });
});
