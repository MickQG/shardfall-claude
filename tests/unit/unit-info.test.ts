import { describe, expect, it } from 'vitest';
import { UNIT_DEFS } from '../../src/data/defs';
import { unitCards, unitTier, type UnitCard } from '../../src/ui/unitInfo';

const card = (faction: 'human' | 'alien', name: string): UnitCard => {
  const c = unitCards(faction).find((x) => x.name === name);
  if (!c) throw new Error(`no card ${name}`);
  return c;
};

describe('unit info cards', () => {
  it('INF-1, INF-6, INF-9, WLK-13: one card per unit kind of the chosen faction: harvester, infantry squads with the heavy infantry after them, the rest by tier', () => {
    expect(unitCards('human').map((c) => c.name)).toEqual(['Shard Hauler', 'Rifleman', 'Rocketeer', 'Bastion', 'Armoured Buggy', 'Bulwark Tank', 'Hornet', 'Hammer Artillery', 'Sentinel', 'Paladin']);
    expect(unitCards('alien').map((c) => c.name)).toEqual(['Gorger', 'Skitterer', 'Spitter', 'Carapace', 'Stalker', 'Brute', 'Glare Skimmer', 'Lobber', 'Thresher', 'Dreadstrider']);
    // Past the infantry, the tier 2 units still come before tier 3 artillery (owner's request, 2026-12-04).
    expect(unitCards('human').slice(4).map((c) => unitTier(UNIT_DEFS[c.kind]!))).toEqual([2, 2, 2, 3, 3, 3]);
    expect(unitCards('alien').slice(4).map((c) => unitTier(UNIT_DEFS[c.kind]!))).toEqual([2, 2, 2, 3, 3, 3]);
  });

  it('INF-2: words, not numbers, for toughness, speed and range; cost, role, air and regeneration', () => {
    expect(card('human', 'Rocketeer')).toMatchObject({ cost: 250, role: 'Anti-armour', toughness: 'Fragile', speed: 'Slow', range: 'Medium', hitsAir: true, regenerates: false });
    expect(card('human', 'Paladin')).toMatchObject({ role: 'Hero tank', toughness: 'Very tough', speed: 'Slow', range: 'Medium', hitsAir: true, regenerates: true });
    expect(card('human', 'Hammer Artillery')).toMatchObject({ toughness: 'Sturdy', speed: 'Slow', range: 'Long', hitsAir: false });
    expect(card('alien', 'Brute')).toMatchObject({ role: 'Tank', toughness: 'Very tough', speed: 'Average', range: 'Melee', hitsAir: false, regenerates: true });
  });

  it('INF-3, BAL-19, HVY-10: strong against lists armour classes taking full damage or more, with the enemy kinds in each', () => {
    expect(card('human', 'Rocketeer').strong).toEqual([{ armour: 'Heavy', units: ['Gorger', 'Brute', 'Lobber', 'Glare Skimmer', 'Carapace', 'Thresher', 'Dreadstrider'] }]);
    // The heroes' cannons fire blast since HERO-11 (round 7): strong against infantry and buildings, not armour.
    // Since HVY-10 (owner's round 14) heavy infantry takes 140% from blast, so the blast units list it under Heavy.
    expect(card('human', 'Paladin').strong).toEqual([{ armour: 'Light', units: ['Skitterer', 'Spitter', 'Stalker'] }, { armour: 'Heavy', units: ['Carapace'] }, { armour: 'Buildings', units: [] }]);
    expect(card('alien', 'Dreadstrider').strong).toEqual([{ armour: 'Light', units: ['Rifleman', 'Rocketeer', 'Armoured Buggy', 'Hornet'] }, { armour: 'Heavy', units: ['Bastion'] }, { armour: 'Buildings', units: [] }]);
    expect(card('alien', 'Dreadstrider')).toMatchObject({ role: 'Hero tank', toughness: 'Very tough', hitsAir: true, regenerates: true });
    // Strong against light armour too since BAL-19 (round 6): blast does 110% to it.
    expect(card('human', 'Hammer Artillery').strong).toEqual([{ armour: 'Light', units: ['Skitterer', 'Spitter', 'Stalker'] }, { armour: 'Heavy', units: ['Carapace'] }, { armour: 'Buildings', units: [] }]);
    expect(card('alien', 'Brute').strong).toEqual([{ armour: 'Light', units: ['Rifleman', 'Rocketeer', 'Armoured Buggy', 'Hornet'] }]);
  });

  it('INF-3: a unit without a weapon says it cannot attack', () => {
    expect(card('human', 'Shard Hauler')).toMatchObject({ canAttack: false, strong: [] });
    expect(card('human', 'Rifleman').canAttack).toBe(true);
  });

  it('INF-3, SHB-15, SHB-52: an unarmed support unit would say what it does instead; since the Choir is armed (SHB-46) no card has such a line', () => {
    for (const f of ['human', 'alien', 'crystal'] as const) for (const c of unitCards(f)) expect(c.work, c.name).toBeNull();
  });

  it('SHB-52: the Choir\'s card says it fires on the move and hits air; the Monolith\'s says it heals and lifts the damage of friendly units near it and widens Resonance', () => {
    const choir = unitCards('crystal').find((x) => x.kind === 'shb_choir')!;
    expect(choir).toMatchObject({ canAttack: true, firesMoving: true, hitsAir: true, speed: 'Fast', mends: null });
    const mono = unitCards('crystal').find((x) => x.kind === 'shb_monolith')!;
    expect(mono.mends).toBe('Heals friendly units within 3 tiles by 4 hit points a second, lifts their damage by 5% and widens Resonance to every unit within 5 tiles');
    expect(card('human', 'Bulwark Tank').mends).toBeNull();
  });

  it('INF-4, BAL-19, HVY-9: weak against lists enemy kinds that can hit it for full damage or more', () => {
    // Since HERO-11 the heroes' blast cannons threaten infantry, not armour.
    // The Carapace's rockets do 110% to light armour since HVY-9 (owner's round 14).
    expect(card('human', 'Rocketeer').weak).toEqual(['Skitterer', 'Stalker', 'Brute', 'Lobber', 'Carapace', 'Dreadstrider']);
    expect(card('human', 'Paladin').weak).toEqual(['Spitter', 'Glare Skimmer', 'Carapace', 'Thresher']);
    expect(card('alien', 'Dreadstrider').weak).toEqual(['Rocketeer', 'Bulwark Tank', 'Hornet', 'Bastion', 'Sentinel']);
    expect(card('human', 'Shard Hauler').weak).toEqual(['Spitter', 'Glare Skimmer', 'Carapace', 'Thresher']);
    expect(card('alien', 'Brute').weak).toEqual(['Rocketeer', 'Bulwark Tank', 'Hornet', 'Bastion', 'Sentinel']);
  });

  it('SHB-40, INF-3, INF-4: against the Shardborn, only rockets and heroes list the Flicker and Choir among what they beat, and only they are its weakness', () => {
    const vs = (faction: 'human' | 'alien' | 'crystal', versus: 'human' | 'alien' | 'crystal', name: string): UnitCard => unitCards(faction, versus).find((x) => x.name === name)!;
    const air = (c: UnitCard): string[] => c.strong.find((x) => x.armour === 'Air')?.units ?? [];
    // The Rifleman's pierce does full damage to aircraft, but may not hit these: no air row.
    expect(air(vs('human', 'crystal', 'Rifleman'))).toEqual([]);
    expect(air(vs('human', 'crystal', 'Rocketeer'))).toEqual(['Flicker', 'Choir']);
    // The Armoured Buggy shoots up and reaches them (owner, 2026-12-06, round 5).
    expect(air(vs('human', 'crystal', 'Armoured Buggy'))).toEqual(['Flicker', 'Choir']);
    expect(vs('crystal', 'human', 'Flicker').weak).toEqual(expect.arrayContaining(['Armoured Buggy']));
    expect(air(vs('alien', 'crystal', 'Spitter'))).toEqual(['Flicker', 'Choir']);
    expect(vs('crystal', 'human', 'Flicker').weak).not.toContain('Rifleman');
    expect(vs('crystal', 'human', 'Flicker').weak).toEqual(expect.arrayContaining(['Rocketeer']));
    expect(vs('crystal', 'crystal', 'Flicker').weak).not.toContain('Flicker');
  });

  it('SKM-1, INF-2, INF-3, INF-4, LSR-1: the Glare Skimmer card: a very tough, long-range anti-armour unit, strong against heavy armour and (laser at 100%) buildings, ground only', () => {
    expect(card('alien', 'Glare Skimmer')).toMatchObject({ cost: 1000, role: 'Anti-armour', toughness: 'Very tough', speed: 'Average', range: 'Long', hitsAir: false, regenerates: true, canAttack: true });
    expect(card('alien', 'Glare Skimmer').strong).toEqual([
      { armour: 'Heavy', units: ['Shard Hauler', 'Bulwark Tank', 'Hammer Artillery', 'Bastion', 'Sentinel', 'Paladin'] },
      { armour: 'Buildings', units: [] },
    ]);
    // At range 8 (owner, round 7) it no longer out-ranges the Sentinel's range-8 rail gun, so cannot kite it; its lance
    // does not hurt the light Hornet, so it cannot kite that either (HRN-2).
    expect(card('alien', 'Glare Skimmer').weak).toEqual(['Rocketeer', 'Hornet', 'Sentinel']);
  });

  it('INF-4, SKM-4: a unit that fires on the move is not weak against an enemy it out-ranges and hurts: it kites it', () => {
    // The Skimmer's lance (range 8, 160% to heavy) out-ranges the Bulwark's rockets (5.5) while it skims away.
    expect(card('alien', 'Glare Skimmer').weak).not.toContain('Bulwark Tank');
    // Rocketeers are light: the lance barely hurts them. The Paladin's blast cannon (HERO-11) does 90% to armour: no longer a threat.
    expect(card('alien', 'Glare Skimmer').weak).toEqual(expect.arrayContaining(['Rocketeer']));
    expect(card('alien', 'Glare Skimmer').weak).not.toContain('Paladin');
    // Units that do not fire on the move keep the plain rule.
    expect(card('alien', 'Brute').weak).toContain('Bulwark Tank');
  });

  it('INF-5: cards are a pure function of the definitions', () => {
    expect(unitCards('human')).toEqual(unitCards('human'));
  });
});
