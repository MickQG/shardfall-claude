# 035 The Shardborn, a third faction (milestone 35)

Agreed with the owner on 2026-12-04 (issue #217). The game gains a third faction, the **Shardborn**. The shards that fell on this world were never ore: they are seeds. Where Aegis and Vrax strip-mine the fields, a crystalline intelligence has begun to grow out of them, and it treats both species as a blight on its garden. It is an original design and owes nothing to any other game.

The faction comes in four milestones, each with its own issue, branch and pull request, and each tested by the owner:

| Milestone | What | Gate |
|---|---|---|
| 0 (this file's requirements) | This spec, the draft roster as data, and a 3D model of every Shardborn unit and building on a mockup page | owner pass/fail on each model and on the overall look |
| 1 | Playable: the four mechanics in the simulation, menus, unit sheet, skin, online play, classic-view models | owner plays it against the AI |
| 2 | The AI plays the Shardborn well; its sound palette, acknowledgements and theme | owner plays it |
| 3 | Three-way balance on the Balance workflow | the pass marks below |

Some things stay as they are:
- Matches stay one against one, on two seats. Any pairing of the three factions may meet, a faction against itself included. A third seat (three-player maps) is out of scope.
- Aegis and Vrax are unchanged by this milestone.

Terms used below (see GLOSSARY.md): Shardborn, Resonance, Rooted, Refraction, Focus, Shatter.

## Identity

- **Look**: pale, faceted crystal that glows from inside. Units are tinted mainly teal, the colour of the shards, with a little more violet in them than the buildings (owner's choices, 2026-12-05). Teal and violet light in the facets, a white core, and the team colour in the brightest facets (ownership must stay readable at a glance, as for the other factions). Hard, angular forms: shards, prisms, geodes, spires. No metal panels and no flesh. Units float, roll or walk on crystal legs. Buildings grow out of the ground in clusters, not built from parts.
- **Sound** (milestone 2): glassy chimes, resonant hums and bowed-glass tones. Shots ring; deaths shatter.
- **Playstyle**: slow and territorial. Strong where it has rooted and where its units stand together (Resonance), weak when it is caught spread out in the open. It is the only faction whose buildings mine.

## Mechanics (first draft; the exact rules are SHB-8 to SHB-16 below)

These four rules are what make the Shardborn play differently. Their numbers are a first draft, measured and tuned in milestones 1 and 3.

- **Resonance**: a Shardborn unit within 3 tiles of other Shardborn units is *linked* to them (a Choir widens the link to 5 tiles around itself).
  - When a linked unit is hit, 30% of the damage is spread evenly over up to four of its nearest linked allies instead of landing on it. A formation shares its wounds; a lone unit takes them all.
  - Each linked ally adds 5% to a unit's damage, up to 20%.
  - Counterplay: splash damage (artillery, heroes) and crushers hit a tight formation hard, and a unit picked off alone gets no help.
- **Rooted economy**: the Root Spire is the Shardborn refinery, and it mines by itself.
  - It may be placed over shard tiles, which no other building may. It slowly mines the shard tiles under it and within 3 tiles of its footprint, with no hauler, at roughly the income of three haulers on a near field (to be measured in milestone 1).
  - The faction expands by building on fields. Tumblers (tier 2 haulers) bring in shards from fields out of a Root Spire's reach and unload at any Root Spire.
  - Counterplay: a Root Spire is a fixed target in the middle of a field; raiding it stops that field's income at once.
- **Refraction**: Shardborn guns fire `prism` beams. A prism beam hits its target, then bounces to the nearest other enemy within 2.5 tiles of it for half damage. Clumped infantry and swarms suffer most.
- **Continuous laser**: the Lens Array fires one continuous laser rather than separate shots.
  - It plants itself and holds the beam on its target for as long as the target stays alive and in range, dealing damage in short ticks.
  - It cannot move while it fires: a move order ends the beam first, then it walks.
  - Its damage per second is unchanged: 13 damage every 10 ticks (26 a second, as the earlier 70 every 54 ticks).
- **Focus**: Lens Arrays within 4 tiles of each other that fire at the same target join their beams into one.
  - The feeding lenses hold continuous beams of light into the lead lens, and the lead lens fires one thicker, brighter continuous beam at the target.
  - The joined beam deals the lenses' combined damage plus 25% for each lens that joins, up to three.
  - A massed lens battery is the Shardborn answer to fortified positions; spread out, each lens fires alone.
- **Shatter**: when a Shardborn unit dies, a small shard patch worth 40% of its cost forms on its tile (on free ground; on a shard tile it adds to the shards there). Anyone can mine it. A lost Shardborn army leaves a field behind it, for whoever holds the ground.

## Roster (first draft)

The same slots as Aegis and Vrax, so that every system and the AI's kit (`kitOf`) find each role. Stats are a first draft for milestones 1 and 3 to tune. *prism* is the new damage type of Refraction (milestone 1; until then the mockup shows prism weapons with the `beam` effect).

Buildings:

| Kind | Name | Role | Size | HP | Cost | Build | Power | Tier | Notes |
|---|---|---|---|---|---|---|---|---|---|
| `shb_core` | Seed Core | headquarters | 3×3 | 1450 | — | — | +20 | 1 | |
| `shb_well` | Prism Well | power | 2×2 | 550 | 275 | 300 | +65 | 1 | |
| `shb_root` | Root Spire | refinery | 3×2 | 850 | 600 | 500 | −14 | 1 | Rooted economy; docks Tumblers |
| `shb_garden` | Facet Garden | barracks | 2×2 | 650 | 375 | 400 | −9 | 1 | |
| `shb_forge` | Geode Forge | factory | 3×3 | 1050 | 875 | 700 | −23 | 2 | needs Root Spire and Facet Garden |
| `shb_refractor` | Refractor | defence | 1×1 | 800 | 425 | 340 | −14 | 1 | prism, range 7; needs power |
| `shb_vault` | Resonance Vault | lab | 2×2 | 680 | 1050 | 780 | −38 | 3 | |
| `shb_cascade` | Cascade Engine | superweapon | 3×3 | 950 | 2900 | 1450 | −85 | 3 | a burst of crystal that leaves a shard patch where it lands |

Units:

| Kind | Name | Role | HP | Speed | Cost | From | Weapon | Notes |
|---|---|---|---|---|---|---|---|---|
| `shb_tumbler` | Tumbler | hauler | 380 | 32 | 400 | Geode Forge | — | tier 2; rolls; heavy |
| `shb_shardling` | Shardling | infantry (squad of 3) | 90 | 27 | 110 | Facet Garden | prism 6, range 4.5 | light |
| `shb_lancer` | Splinter | anti-armour (squad of 3) | 95 | 26 | 240 | Facet Garden | a volley of 3 crystal shards (lance 12 each), range 6, short cooldown (24) | needs Geode Forge |
| `shb_flicker` | Flicker | scout (air) | 130 | 78 | 230 | Geode Forge | prism 7, range 3.5 | flies (air armour: only anti-air weapons can hit it); vision 11 |
| `shb_geode` | Geode | tank | 640 | 36 | 820 | Geode Forge | prism 48, range 4 | rolls; crusher |
| `shb_lens` | Lens Array | artillery | 230 | 23 | 880 | Geode Forge | continuous laser 13 every 10 ticks, range 11, direct fire; cannot move while firing | needs Resonance Vault; Focus |
| `shb_choir` | Choir | support (air) | 320 | 36 | 700 | Geode Forge | — | flies; regrows Shardborn units (like the Field Mender, CMB-16); widens Resonance |
| `shb_monolith` | Monolith | walker | 1250 | 26 | 1500 | Geode Forge | 3 pink prism beams (34 each, one from each shard spike on its top), range 8 | needs Resonance Vault; crusher; fires on the move |
| `shb_heartstone` | Heartstone | hero | 6000 | 19 | 3000 | Geode Forge | 3 crystal blasts in a row (65 each, splash 1.2), then a cooldown (60); range 7, hits air | needs Resonance Vault; aura +10% |

## Faction plumbing (milestone 1)

- The main menu shows three faction cards and lets the player pick the opponent's faction (default: a different faction from their own).
- The unit sheet has three tabs.
- The HUD has a third skin.
- Online, the guest picks a faction too.
- The network version goes up.
- Aegis and Vrax code that tells the factions apart by the `ali_` prefix (organic or not) learns a third style, crystal.

## Pass marks (milestone 3)

- **Faction balance** (ROS-4, extended): equal Hard AIs, every map, both sides, every ordered pairing of different factions. No faction wins more than three quarters of the decided games of any pairing, and none more than 60% over all its games.
- **The steamroll, tank-spam and personality series** (AI-25, AI-32, AI-15) hold for Aegis and Vrax as now, with a Shardborn series added at marks set from its first measurement.

## Milestone 0 requirements

- **SHB-1**: The draft roster above exists as data in `src/data/shardborn.ts`: 9 unit kinds and 8 building kinds, ids prefixed `shb_`, with the names, roles, tiers, sizes and stats of the tables. It fills every slot the AI's kit needs: a headquarters, a power plant, a refinery, a barracks, a factory, a tier 3 lab, a defence and a superweapon among the buildings; a hauler, infantry, anti-armour, scout, tank, artillery, support, walker and hero among the units. Until milestone 1 these kinds are not part of the game: they are not in `UNIT_DEFS` or `BUILDING_DEFS`, no menu, sidebar, unit sheet or match offers them, and nothing in the simulation or the AI reads them.
- **SHB-2**: Every Shardborn unit has a 3D model in the style of Identity, each an original design (revised by the owner on 2026-12-05 after seeing the first mockup):
  - Shardling: a small floating cluster of three prisms around a glowing core, firing from its longest prism; a squad of three.
  - Splinter: not a humanoid figure. A crystalline construct whose own body is its weapon: a long, jagged shard carried low on three crystal legs. It fires volleys of three crystal shards (real flying shards, not beams), each striking only its target, with no burst; a squad of three.
  - Flicker: an air unit, an elegant, swept crystal flyer: slender crystal blades worked into one flowing, sculpted form around a bright core, firing from its front (not a kite, a glider or an airplane).
  - Tumbler: a rough geode sphere that rolls, cracked open on one side to show the shards it has gathered.
  - Geode: a large rolling geode, its shell split by glowing cracks and pitted with small dents and cavities that show its pink crystal inside, with crystal spikes in its open face that fire. Nothing rings or bands the outside of the shell.
  - Lens Array: a tripod of crystal legs holding a large round lens that tilts toward its target. It plants its legs and holds a continuous laser on the target from the lens face; it does not walk while the beam is on. When lenses join their beams (Focus) the feeding lenses hold beams of light into the lead lens, which fires one thicker, brighter continuous beam.
  - Choir: an air unit, a crystal flying saucer: a faceted crystal disc around a glowing core with a slowly turning rim, regrowing units from a soft glow beneath it (owner, 2026-12-05; not a floating chandelier).
  - Monolith: a medium-sized walking shard, a great faceted crystal shard, angled and jagged (not an upright box), carried on three crystal legs, heavy and grounded (nothing bird-like). Three big shards crown its top; each charges up, glowing brighter, and fires its own pink beam, one shard after another.
  - Heartstone: the hero, a colossus shard monster, a towering crystal beast built of great jagged shards joined into one body (no loose or floating pieces) on three great crystal legs, its front a jagged crystal head or prow (not a heart shape). It fires three crystal blasts in a row: big flying crystals, like the Splinter's shards but much larger, each bursting over an area where it lands. It is the biggest Shardborn unit, as big as the other factions' heroes.

  Shardborn beams are pink (the `prism` look): the Shardling's, Flicker's, Geode's, Monolith's and Refractor's. The Lens Array's laser has a look of its own. The Splinter's and the Heartstone's shots are flying crystals, drawn as plain faceted shards (not arrows). Every shot leaves from the tip it is fired from, with no gap.

  Every Shardborn unit that walks has three legs, set a third of a circle apart (owner's rule, 2026-12-05), so the faction reads as one family. Every unit looks like a credible war unit at the game's zoom (purposeful silhouette, consistent proportions, nothing toy-like), and no part of a model passes through another or into the ground as it moves, as AIM-2 requires of the other factions.  Each moves in its own way in the 3D preview (floats, rolls, glides or walks), at the same sizes on the map as its counterparts in the other factions (radius from SHB-1), and shows its team colour in its brightest facets.
- **SHB-3**: Every Shardborn building has a 3D model grown, not built, in the style of Identity:
  - Seed Core: a great crystal cluster around a glowing seed.
  - Prism Well: a great faceted shard floating over a glowing well, the centrepiece of the building, with smaller crystals ringing the well (owner, 2026-12-05). An original design, not a copy of any other game's power structure.
  - Root Spire: a spire whose crystal roots spread into the ground around it, with a glowing intake at its foot where Tumblers unload.
  - Facet Garden: low crystal growths in rows.
  - Geode Forge: a big split geode with a glowing interior.
  - Refractor: a short pillar with a turning prism head that fires pink beams.
  - Resonance Vault: a glowing column wrapped by one floating, twisted crystal Möbius band that winds around it twice before joining itself, slowly turning (owner, 2026-12-05).
  - Cascade Engine: a tall crystal needle over a cracked base, charged with light.

  Each fills its footprint as the other factions' buildings do, and shows its team colour.
- **SHB-4**: Shardborn models use a third material style, crystal, alongside metal (Aegis) and organic (Vrax): faceted flat shading, a faint inner glow, and slight transparency in the facets. It is chosen by faction, not by the `ali_` prefix, wherever the mockup draws a Shardborn model.
- **SHB-5**: The mockup page at `?mockup=shardborn` (three.js view only) shows the Shardborn models for the owner to judge:
  - a lineup of every unit and building in the owner's team colour, labelled with its name;
  - a detail view for each model, turning on a plinth and moving as in the unit sheet's preview (INF-6): it travels, stops, then works (fires, regrows or unloads);
  - a scale row with one Aegis and one Vrax counterpart beside each Shardborn unit.

  It loads no game, and the rest of the game does not load its code.
