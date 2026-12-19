import { describe, expect, it } from 'vitest';
import { DIFFICULTIES } from '../../src/ai/ai';
import { playMatch } from '../../src/ai/harness';
import { kitOf } from '../../src/ai/kit';
import { factionOfKind } from '../../src/audio/recipes';
import { BUILDING_DEFS, FACTIONS, haulerOf, hqOf, refineryOf, UNIT_DEFS, unitDef } from '../../src/data/defs';
import { IDEAL_HAULERS, isHaulerKind } from '../../src/data/haulers';
import { skirmishConfig } from '../../src/data/maps';
import { createGame, snapshot } from '../../src/sim';

/**
 * The final state hash of a fixed-seed Aegis-against-Vrax AI match, recorded on the commit before milestone 1 of the
 * Shardborn (9526300; 2601968103). Adding a third faction must not change how the other two play (SHB-6); only an
 * owner-requested change to Aegis or Vrax may, and the hash is re-recorded with it: the Bulwark Tank's range 6 to 5
 * (owner, 2026-12-06), and the proportionate base defence, AI-49 (owner, 2026-12-06, round 5: "Ai should not move all its
 * army against one attacking scout"; 1684311258 before it, 1489038820 with its first version, which also took a worn-down
 * group of harassers or an early raid for a scout, and 945232785 with the second, which let a small threat leave the next
 * wave free). The round's Armoured Buggy that shoots up (SHB-40) left it as it was. Round 6 (issue #227): slower regrowth
 * (ECO-4) and the artillery buff (CMB-18, BAL-19); 2929092244 before it, 3516595084 with it until the AI's field plan
 * stopped counting tiles holding only a few regrown shards (AI-43, ECO-8), 841724803 from then until the AI's answer to
 * slow regrowth: the crawl from half a field and its push, with the lab ahead of attack turrets (AI-44, round 6).
 * Owner's round 7: Aegis and Vrax heavy infantry, HVY-1 (the Bastion and Carapace, which the AI trains, HVY-4); 894679710
 * before it; 3171344458 with it until the Bulwark Tank's range went back to 6 (BAL-18, round 7); 1238651135 from then until the
 * round's last word: the Bulwark at range 5.5 (BAL-18) and the Glare Skimmer at range 8 (SKM-1); 3899629100 from then until
 * the AI counted its defences when judging harassers and held its units to the leash while answering them (AI-50, AI-51),
 * which HAR-9's pass mark needed with those ranges. Owner's round 8 (issue #233): 1225611170 until the Field Mender gave way to the
 * Hornet (HRN-1, HRN-5), the Motor Pool's repair drones (DRN-1) and the Bulwark Tank's range 6 (BAL-18); the round's 1.25 s
 * artillery shells (CMB-18) left it as it was. Owner's round 9 (issue #235): 3335252105 until the Hornet's unguided rockets at
 * infantry (HRN-8), drones that skip infantry (DRN-1) and the AI's hauler guard and counter (AI-52, AI-53); 3954687389 once AI-52's
 * haulers flee only while threatened, for 15 s at most (the economy series, AI-18). Owner's round 10 (issue #237): 3954687389
 * until the Hornet's price and reload (HRN-9), the Skimmer's price (SKM-7), the drones' shorter reach (DRN-5), buildings
 * left alone unless sieging (CMB-20; the siege flag joins the hash) and slower gathering with its re-measured hauler
 * table (ECO-11, ECO-10), with the AI sending a hauler parked at the end of a plain move back to work (AI-18); 608931648 until
 * the round's AI: the base defence that commits (AI-54 to AI-56), every third tank a Hornet for every personality (AI-59) and
 * no Choir support code; 954297051 until the AI topped every field it mines up to two haulers by its rebalance (AI-18,
 * FIELD_FLOOR); 3471208870 until the round's faction tuning made every fourth Aegis tank a Hornet (AI-59, HORNET_EVERY).
 * Owner's round 11 (issue #239): 1761499558, running all 9000 ticks, until defences hit air (CMB-22), walkers crush all
 * infantry and do half damage to it (WLK-16, WLK-17) and the AI chases raiders away (AI-60); 3076243761, an Aegis win at
 * tick 8192, until AI-60's blind chase was sized for 500 at most and none starts in a siege; 383180539, an Aegis win at
 * tick 8259. Owner's round 12 (issue #241): since the Hornet's reach of 7 (HRN-10), the Choir's of 7.5 (SHB-56), laser at
 * 100% against heavy armour and structures with the Glare Skimmer's lance doing laser damage (LSR-1) and the Heartstone's
 * single beam (LSR-2), 84928335, the Aegis win at tick 8102; since the Hornet and the Glare Skimmer take 30 s to build
 * (HRN-11, SKM-8; owner's round 12, issue #241), 1090838502, the Aegis win at tick 8322; since the Hornet reloads in 5 s
 * (HRN-12) and the Choir fires 22 x 4 every 4 s (SHB-58; owner's round 12, issue #241), running all 9000 ticks (AEGIS_VRAX_TICKS)
 * with Aegis ahead at the cut-off (winner 0), 2589186157; since owner's round 13 (issue #243: buildings see 3 tiles further,
 * FOG-8; units fire at what they counter, CMB-23; the Armoured Buggy, BUG-1), 4227861816, the Aegis win at tick 6349;
 * with the Vrax rebalanced for it (BAL-20: Brute 660 hit points, Spitter 33 damage, Stalker 150 hit points), 881037139,
 * running all 9000 ticks; since owner's round 14 (issue #245: buildings have half again the hit points, BLD-1; the
 * Armoured Buggy fires on the move, BUG-3; walkers fire over buildings, WLK-18; heroes 9000 hit points for 4000,
 * HERO-13; heavy infantry strong against light armour and weak against blast, HVY-9, HVY-10), 1228115481, running all
 * 9000 ticks.
 */
const AEGIS_VRAX_HASH = 1228115481;
const AEGIS_VRAX_TICKS = 9000;

describe('the Shardborn are a third faction (SHB-6)', () => {
  it('SHB-6: a fixed-seed Aegis-against-Vrax AI match ends in the same state hash as before the Shardborn joined, re-recorded only with owner-requested changes', () => {
    const r = playMatch({ seed: 3, factions: ['human', 'alien'], difficulties: [DIFFICULTIES.hard, DIFFICULTIES.hard], maxTicks: 9000 });
    expect(r.ticks).toBe(AEGIS_VRAX_TICKS);
    expect(r.hash).toBe(AEGIS_VRAX_HASH);
  }, 120_000);

  it('SHB-6: every faction has its headquarters, refinery, hauler, AI kit, ideal hauler counts and a sound, all from the tables', () => {
    expect(FACTIONS).toEqual(['human', 'alien', 'crystal']);
    expect([hqOf('human'), refineryOf('human'), haulerOf('human')]).toEqual(['hum_hq', 'hum_refinery', 'hum_hauler']);
    expect([hqOf('alien'), refineryOf('alien'), haulerOf('alien')]).toEqual(['ali_hq', 'ali_extractor', 'ali_gorger']);
    expect([hqOf('crystal'), refineryOf('crystal'), haulerOf('crystal')]).toEqual(['shb_core', 'shb_root', 'shb_tumbler']);
    expect(kitOf('crystal')).toEqual({
      faction: 'crystal',
      hq: 'shb_core',
      power: 'shb_well',
      refinery: 'shb_root',
      barracks: 'shb_garden',
      factory: 'shb_forge',
      lab: 'shb_vault',
      turret: 'shb_refractor',
      superweapon: 'shb_cascade',
      hauler: 'shb_tumbler',
    });
    expect(Object.values(UNIT_DEFS).some((d) => d.role === 'support')).toBe(false); // no support kind since SHB-48
    for (const f of FACTIONS) {
      const kit = kitOf(f);
      for (const k of [kit.hq, kit.power, kit.refinery, kit.barracks, kit.factory, kit.lab, kit.turret, kit.superweapon]) expect(BUILDING_DEFS[k]?.faction, k).toBe(f);
      expect(isHaulerKind(kit.hauler), kit.hauler).toBe(true);
    }
    // Every hauler kind in the game has an ideal-count table (ECO-10).
    for (const [k, d] of Object.entries(UNIT_DEFS)) if (d.capacity !== undefined) expect(IDEAL_HAULERS[k as keyof typeof IDEAL_HAULERS], k).toBeDefined();
    // Sounds: Aegis and Vrax keep their palettes; the Shardborn have their own crystal one (SHB-32).
    expect(factionOfKind('hum_tank')).toBe('human');
    expect(factionOfKind('ali_brute')).toBe('alien');
    for (const k of [...Object.keys(UNIT_DEFS), ...Object.keys(BUILDING_DEFS)].filter((k) => k.startsWith('shb_'))) expect(factionOfKind(k)).toBe('crystal');
  });

  it('SHB-6: a match may pair any two factions, the Shardborn against themselves included', () => {
    for (const factions of [['crystal', 'human'], ['alien', 'crystal'], ['crystal', 'crystal']] as const) {
      const g = createGame(skirmishConfig(1, { factions: [...factions] }));
      const snap = snapshot(g);
      expect(snap.players.map((p) => p.faction)).toEqual([...factions]);
      for (const u of snap.units) expect(unitDef(u.kind).faction).toBe(factions[u.owner]);
      for (const b of snap.buildings) expect(BUILDING_DEFS[b.kind]?.faction).toBe(factions[b.owner]);
    }
  });
});

describe('the Shardborn start (SHB-7)', () => {
  it('SHB-7: a Shardborn player starts with a Seed Core, Prism Well, Root Spire, a Tumbler and three Shardling squads, where the others stand', () => {
    const g = createGame(skirmishConfig(1, { factions: ['crystal', 'human'] }));
    const ref = createGame(skirmishConfig(1, { factions: ['human', 'crystal'] }));
    const s = snapshot(g);
    const r = snapshot(ref);
    const of = (snap: typeof s, p: number): { b: string[]; u: string[] } => ({
      b: snap.buildings.filter((b) => b.owner === p).map((b) => b.kind),
      u: snap.units.filter((u) => u.owner === p).map((u) => u.kind),
    });
    expect(of(s, 0)).toEqual({ b: ['shb_core', 'shb_well', 'shb_root'], u: ['shb_tumbler', 'shb_shardling', 'shb_shardling', 'shb_shardling'] });
    expect(of(r, 1)).toEqual({ b: ['shb_core', 'shb_well', 'shb_root'], u: ['shb_tumbler', 'shb_shardling', 'shb_shardling', 'shb_shardling'] });
    // The same places as an Aegis player's headquarters, power plant, refinery, hauler and infantry.
    const hum = snapshot(createGame(skirmishConfig(1, { factions: ['human', 'alien'] })));
    const at = (snap: typeof s, p: number): number[][] => [
      ...snap.buildings.filter((b) => b.owner === p).map((b) => [b.tx, b.ty]),
      ...snap.units.filter((u) => u.owner === p).map((u) => [u.x, u.y]),
    ];
    expect(at(s, 0)).toEqual(at(hum, 0));
    // The Shardborn player can build and train from the start, as anyone can.
    expect(s.players[0]!.credits).toBe(hum.players[0]!.credits);
  });
});
