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
  - When a linked unit is hit, 20% of the damage is spread evenly over up to four of its nearest linked allies instead of landing on it. A formation shares its wounds; a lone unit takes them all.
  - Each linked ally adds 3% to a unit's damage, up to 12%.
  - Counterplay: splash damage (artillery, heroes) and crushers hit a tight formation hard, and a unit picked off alone gets no help.
- **Rooted economy**: the Root Spire is the Shardborn refinery, and it mines by itself.
  - It may be placed over shard tiles, which no other building may. It slowly mines the shard tiles under it and within 3 tiles of its footprint, with no hauler, at about half the income of one hauler on a near field (SHB-10; one hauler's worth until 2026-12-06).
  - The faction expands by building on fields. Tumblers (tier 2 haulers) bring in shards from fields out of a Root Spire's reach and unload at any Root Spire.
  - Counterplay: a Root Spire is a fixed target in the middle of a field; raiding it stops that field's income at once.
- **Refraction**: the Flicker's and Refractor's beams are `prism` beams. A prism beam hits its target, then bounces to the nearest other enemy within 2.5 tiles of it for half damage. Clumped infantry and swarms suffer most.
- **Continuous laser**: the Lens Array fires one continuous laser rather than separate shots.
  - It plants itself and holds the beam on its target for as long as the target stays alive and in range, dealing damage in short ticks.
  - It cannot move while it fires: a move order ends the beam first, then it walks.
  - Its damage per second is unchanged: 13 damage every 10 ticks (26 a second, as the earlier 70 every 54 ticks).
  - Its damage is `laser`: strong against armour and buildings, weak against infantry, no use against aircraft (owner, 2026-12-05).
- **Focus**: Lens Arrays within 4 tiles of each other that fire at the same target join their beams into one.
  - The feeding lenses hold continuous beams of light to a point just in front of the lead lens, and from there the lead lens fires one thicker, brighter continuous beam at the target.
  - The joined beam deals the lenses' combined damage plus 25% for each lens that joins, up to three, and 50% for each against heavy armour (owner, 2026-12-06: Focus should be quite powerful against heavies).
  - A massed lens battery is the Shardborn answer to fortified positions; spread out, each lens fires alone.
- **Shatter**: when a Shardborn Geode, Monolith or Heartstone dies, a small shard patch worth 40% of its cost forms on its tile (on free ground; on a shard tile it adds to the shards there). Anyone can mine it. A lost Shardborn heavy army leaves a field behind it, for whoever holds the ground. Since round 6 (SHB-11) only these three carry crystal enough to leave shards.

## Roster (first draft)

The same slots as Aegis and Vrax, so that every system and the AI's kit (`kitOf`) find each role. Stats are a first draft for milestones 1 and 3 to tune. *prism* is the new damage type of Refraction and *laser* the Lens Array's (milestone 1; until then the mockup shows prism weapons with the `beam` effect).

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
| `shb_cascade` | Starfall Engine | superweapon | 3×3 | 950 | 2900 | 1450 | −85 | 3 | a burst of crystal that leaves a shard patch where it lands |

Units:

| Kind | Name | Role | HP | Speed | Cost | From | Weapon | Notes |
|---|---|---|---|---|---|---|---|---|
| `shb_tumbler` | Tumbler | hauler | 380 | 32 | 400 | Geode Forge | — | tier 2; hovers; heavy |
| `shb_shardling` | Shardling | infantry (squad of 3) | 120 (was 90; SHB-41) | 27 | 120 (was 110; SHB-41) | Facet Garden | a volley of 3 small crystal shards (pierce 5 each), range 4.5, cooldown 30 | light; ground only (owner, 2026-12-06) |
| `shb_lancer` | Splinter | anti-armour (squad of 3) | 125 (was 95; SHB-41) | 26 | 250 (was 240; SHB-41) | Facet Garden | a volley of 3 crystal shards (rocket 12 each, as the other factions' anti-armour squads), range 6, short cooldown (24); hits air | needs Geode Forge; with the Heartstone, Flicker and Refractor the Shardborn's answer to aircraft (owner, 2026-12-06) |
| `shb_flicker` | Flicker | scout (air) | 130 | 78 | 230 | Geode Forge | prism 7, range 3.5; hits air (owner, 2026-12-06), though every aircraft so far is a Flicker or Choir, which it may not hit (SHB-40) | flies high: only rocket weapons, heroes and the Scout Buggy can hit it (owner, 2026-12-06, rounds 4 and 5; SHB-40); vision 11 |
| `shb_geode` | Geode | tank | 640 | 36 | 790 (round 5; was 820) | Geode Forge | rail 36, range 4.5 (milestone 3; was 4), drawn as a pink beam (weak against infantry, owner 2026-12-06) | rolls; crusher |
| `shb_lens` | Lens Array | artillery | 230 | 29 | 940 | Geode Forge | continuous laser (laser 13 every 10 ticks), range 13 (owner, 2026-12-06; was 11), direct fire; cannot move while firing | needs Resonance Vault; Focus, strongest against heavy armour (SHB-14); speed 29 (owner, 2026-12-06; was 23); cost 940 (was 880) to hold SHB-34 after round 4 |
| `shb_choir` | Choir | support (air) | 320 | 36 | 700 | Geode Forge | — | flies high: only rocket weapons, heroes and the Scout Buggy can hit it (owner, 2026-12-06, rounds 4 and 5; SHB-40); regrows every damaged unit of its owner within 3 tiles; +5% damage within 3 tiles; escorts an army 2 tiles behind its front line (owner, round 5); widens Resonance |
| `shb_facetguard` | Facetguard | heavy infantry (squad of 2) | 340 | 33 | 460 | Facet Garden | crystal lances (rail 34), range 7, cooldown 30; ground only | needs Resonance Vault; heavy; tanks and walkers cannot crush it (HVY-1, HVY-2; owner, round 7); too small to shatter |
| `shb_monolith` | Monolith | walker | 1250 | 26 | 2000 | Geode Forge | 3 pink beams (rail 40 each, one from each shard spike on its top: strong against armour, weak against infantry, as the other walkers' rail), 120 a volley, the most of any walker (owner, 2026-12-06; was 34 each), range 8 | needs Resonance Vault; crusher; fires on the move |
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

- **SHB-1**: The draft roster above exists as data in `src/data/shardborn.ts`: 10 unit kinds (9 until the Facetguard, HVY-1, round 7) and 8 building kinds, ids prefixed `shb_`, with the names, roles, tiers, sizes and stats of the tables. It fills every slot the AI's kit needs: a headquarters, a power plant, a refinery, a barracks, a factory, a tier 3 lab, a defence and a superweapon among the buildings; a hauler, infantry, anti-armour, scout, tank, artillery, support, walker and hero among the units, and since round 7 heavy infantry (HVY-1). In milestone 0 these kinds were not part of the game; milestone 1 makes them so (SHB-6).
- **SHB-2**: Every Shardborn unit has a 3D model in the style of Identity, each an original design (revised by the owner on 2026-12-05 after seeing the first mockup):
  - Shardling: a small floating cluster of three prisms around a glowing core, firing volleys of three small, dull crystal chips from its longest prism's tip, one after another (owner, 2026-12-05; not a beam); a squad of three.
  - Splinter: not a humanoid figure. A crystalline construct whose own body is its weapon: a long, jagged shard carried low on three crystal legs. Its shell is dark violet and dark teal, the Monolith's darker tones, so it is told apart from the light teal Shardling at a glance (owner, 2026-12-05). It fires volleys of three crystal shards (real flying shards, not beams), each striking only its target, with no burst; a squad of three.
  - Flicker: an air unit, an elegant, swept crystal flyer: slender crystal blades worked into one flowing, sculpted form around a bright core, firing from its front (not a kite, a glider or an airplane). Like the Choir it flies noticeably higher than other aircraft, in the match and the preview (owner, 2026-12-05).
  - Tumbler: a floating geode that hovers a little off the ground over a soft glow (owner, 2026-12-05; it no longer rolls). Its body is a rough, faceted geode shell of the Geode's family, with its glowing cracks and pink-lit cavities, broken open on top. As it mines, crystals grow up out of the shell, rising and multiplying as its load fills, the last breaking out through its flanks (owner, 2026-12-05, second review; no vessel that fills inside). It backs onto the Root Spire's intake and tilts back, and its crystals shrink away into it as it empties.
  - Geode: a large rolling geode, its shell split by glowing cracks and pitted with small dents and cavities that show its pink crystal inside, with crystal spikes in its open face that fire. Nothing rings or bands the outside of the shell.
  - Lens Array: a tripod of crystal legs holding a large round lens that tilts toward its target. It plants its legs and holds a continuous laser on the target from the lens face; it does not walk while the beam is on. The laser is soft, not glaring (owner, 2026-12-05). When lenses join their beams (Focus) the feeding lenses hold beams of light into a junction a little in front of the lead lens's face, toward the target, and the lead fires one thicker, brighter continuous beam from that junction, so no beam passes through the lead itself.
  - Choir: an air unit, a crystal flying saucer: a faceted crystal disc around a glowing core with a slowly turning rim, regrowing units from a soft glow beneath it (owner, 2026-12-05; not a floating chandelier).
    - Amended in round 10 (spec 039): the Choir is now a fast attack crystal UFO firing laser pulses; its look is SHB-49, its sound SHB-50, and its old heal effect and sound belong to the Monolith (SHB-51).
  - Monolith: a medium-sized walking shard, a great faceted crystal shard, angled and jagged (not an upright box), carried on three crystal legs, heavy and grounded (nothing bird-like). It walks heavily and steadily: long, slow steps with planted feet and barely a bob or sway (owner, 2026-12-05). Three big shards crown its top; each charges up, glowing brighter, and fires its own pink beam, one shard after another.
  - Heartstone: the hero, a colossus shard monster, a towering crystal beast built of great jagged shards joined into one body (no loose or floating pieces) on three great crystal legs, its front a jagged crystal head or prow (not a heart shape). It fires three crystal blasts in a row: big flying crystals, like the Splinter's shards but much larger, each bursting over an area where it lands. It is the biggest Shardborn unit, as big as the other factions' heroes.

  Shardborn beams are pink (the `prism` look): the Flicker's, Geode's, Monolith's and Refractor's, whatever their damage type; the Shardling's are no longer beams. The Lens Array's laser has a look of its own. The Shardling's (since 2026-12-05, SHB-12), the Splinter's and the Heartstone's shots are flying crystals, drawn as plain faceted shards (not arrows); the Shardling's are small, dull chips with almost no glow (the `shardlets` look), smaller and duller than the Splinter's. Every shot leaves from the tip it is fired from, with no gap.

  Every Shardborn unit that walks has three legs, set a third of a circle apart (owner's rule, 2026-12-05), so the faction reads as one family. Every unit looks like a credible war unit at the game's zoom (purposeful silhouette, consistent proportions, nothing toy-like), and no part of a model passes through another or into the ground as it moves, as AIM-2 requires of the other factions.  Each moves in its own way in the 3D preview (floats, hovers, rolls, glides or walks), at the same sizes on the map as its counterparts in the other factions (radius from SHB-1), and shows its team colour in its brightest facets.
- **SHB-3**: Every Shardborn building has a 3D model grown, not built, in the style of Identity:
  - Seed Core: a great crystal cluster around a glowing seed.
  - Prism Well: a great faceted shard floating over a glowing well, the centrepiece of the building, with smaller crystals ringing the well (owner, 2026-12-05). An original design, not a copy of any other game's power structure.
  - Root Spire: a spire whose crystal roots spread into the ground around it, with a glowing intake at its foot where Tumblers unload. High on the spire floats a crystal Möbius band in the style of the Resonance Vault's, a single coil (owner, 2026-12-05, second review).
  - Facet Garden: low crystal growths in rows.
  - Geode Forge: a big split geode with a glowing interior.
  - Refractor: a short pillar with a turning prism head that fires pink beams.
  - Resonance Vault: a glowing column ringed by one floating, twisted crystal Möbius band, a single coil with its half twist (owner, 2026-12-05, second review; it was a two-coil band).
  - Starfall Engine: a tall crystal needle over a cracked base, charged with light, wound round by a floating crystal Möbius band that circles it twice before joining itself, sized to the building (owner, 2026-12-05, second review).

  Every band floats clear of its building and turns slowly.

  Each fills its footprint as the other factions' buildings do, and shows its team colour.

  The large structures (Seed Core, Geode Forge, Resonance Vault, Starfall Engine, Root Spire and Facet Garden) grow natural crystal, not pencils or crayons (owner, 2026-12-06, round 5): each big crystal has five to seven uneven sides and a squashed section, widens above its root and narrows a little toward a faceted point set off its axis, and the growths come in mixed sizes and lean angles, clustered from shared bases with small crystals crowding them. Colour varies within each crystal: dark and violet at the root, each long face darker and tinted teal or violet at its heart and bright at its edges, every facet a little lighter or darker than the next, and a crystal of two colours changes gradually along its length (the team colour toward its point) instead of wearing a cap. The rock they grow from is mottled. All of it is vertex colour; no building is drawn with more than twice its earlier triangles or more than 6,000, and shadows still come from a plain stand-in (R3D-34, PERF-4).
- **SHB-4**: Shardborn models use a third material style, crystal, alongside metal (Aegis) and organic (Vrax): faceted flat shading, a faint inner glow, and slight transparency in the facets. It is matte rather than glossy, with little shine or reflection, so the team colour in the brightest facets reads easily at the game's zoom (owner, 2026-12-05). It is chosen by faction, not by the `ali_` prefix, wherever the mockup draws a Shardborn model.
- **SHB-5**: The mockup page at `?mockup=shardborn` (three.js view only) shows the Shardborn models for the owner to judge:
  - a lineup of every unit and building in the owner's team colour, labelled with its name;
  - a detail view for each model, turning on a plinth and moving as in the unit sheet's preview (INF-6): it travels, stops, then works (fires, regrows or unloads);
  - a scale row with one Aegis and one Vrax counterpart beside each Shardborn unit.

  It loads no game, and the rest of the game does not load its code.

## Milestone 1 requirements

The owner passed the mockup on 2026-12-05 and asked for the playable faction. Every number below is a first draft for milestone 3 to tune; each lives as a named constant in `src/data` or `src/sim` beside the rule it sets. All of it is deterministic integer arithmetic with a fixed iteration order, like the rest of the simulation.

- **SHB-6**: The Shardborn are a third faction, `crystal`.
  - There is one `Faction` type, in `src/data/defs.ts`, used everywhere; no copy of it elsewhere.
  - The kinds of `src/data/shardborn.ts` are part of `UNIT_DEFS` and `BUILDING_DEFS`, after the Aegis and Vrax kinds, which keep their order.
  - Everything that picks a kind by faction works for all three, with no two-way ternaries left: the headquarters, refinery and hauler of a faction, its starting force, the AI's kit (`kitOf`), the ideal hauler counts and the sound of a kind (the Shardborn's is the crystal palette, SHB-32).
  - Aegis and Vrax play exactly as before, except for changes the owner asks for: a fixed-seed Aegis-against-Vrax AI match ends in the same state hash as on the commit before this milestone. The hash is re-recorded with each owner-requested change to Aegis or Vrax, and only then: so far the Bulwark Tank's range, 6 to 5 (owner, 2026-12-06; BAL-18).
- **SHB-7**: A Shardborn player starts with a Seed Core, a Prism Well, a Root Spire, a Tumbler and three Shardling squads. They stand where the other factions' headquarters, power plant, refinery, hauler and infantry stand.
- **SHB-8**: Refraction. `prism` is a damage type that does 100% against light and air armour, 70% against heavy armour and 60% against structures. (The first draft, 100% against heavy armour, made Shardling squads the best anti-tank unit in the game; with Resonance and the bounce the Shardborn won 21 of 24 AI matches, 2026-12-05.)
  - The Flicker and Refractor fire prism beams. (The Geode fired prism until 2026-12-06; the owner asked for it to be weaker against infantry, so it fires rail 36, drawn pink, like the Monolith. The Shardling fired prism until 2026-12-05; the owner asked for shards instead, SHB-12. The Monolith fired prism until 2026-12-05; the owner asked for it to be weaker against infantry, so its beams deal `rail` damage like the other walkers' (WLK-3), still drawn pink, and do not bounce.)
  - When a prism hit lands on a unit, it bounces once to the nearest other enemy unit within 2.5 tiles of that unit's centre. The second unit must be one the weapon can hit and the shooter's owner can see. Ties go to the lower id.
  - The bounce deals half of what the weapon would deal that unit.
  - A hit on a building does not bounce, and a bounce never goes to a building.
  - A bounce is shown by a `shot` event, weapon `prism`, from the first unit to the second.
- **SHB-9**: Resonance. Two living Shardborn units of the same owner are *linked* when their centres are within 3 tiles of each other, or when both are within 5 tiles of the same Choir of that owner, the Choir included (since round 10 the same Monolith, the Monolith included, SHB-47; the Choir no longer widens the link, SHB-46). Aircraft link too.
  - When a linked unit takes damage from an enemy, 20% of it, rounded down, goes instead to up to four of its linked allies, nearest first, split evenly. Ties go to the lower id, and the remainder of the split goes to the nearest.
  - Shared damage is not shared again.
  - Weapons, splash and superweapon strikes count as damage from an enemy. Crushing does not.
  - A unit deals 3% more damage for each linked ally, up to 12%. This adds to a hero's aura (HERO-9). (First draft: 30% shared and 5% per ally up to 20%; with it the Shardborn still won 18 of 24 AI matches after the economy and prism were tuned, 2026-12-05.)
- **SHB-10**: Rooted mining. Every 10 ticks, each Root Spire takes shards from one tile in its reach: the tiles under its footprint or within 3 tiles of it (Chebyshev).
  - It takes from the first tile, in a fixed scan order that player 1 runs from the far end (MAP-4), that still has shards.
  - It pays its owner at the owner's income bonus, as a delivery does (AI-28), and the shards count as gathered.
  - The amount per take (6 since round 10's faction tuning, spec 039, measured 0.43; 7 earlier in round 10; 10 before) is set so that a Root Spire beside a field earns between 0.4 and 0.65 times what one Shard Hauler earns working the same field from a refinery in the same place (measured 0.51). This is measured over 3 minutes on Crossroads. (Since round 10 haulers gather half as fast, ECO-11; the take of 10 then earned about 0.72 of a Shard Hauler there, and the Shardborn won 10 of 12 against the Aegis on the CI series, so the take is 7, measured 0.50, keeping the band.) (The first draft, about three haulers' worth, doubled the Shardborn's early income in AI matches and won 21 of 24 games, 2026-12-05. The second, 24 a take and 0.8 to 1.3 haulers' worth (measured 1.14), still front-loaded their income: see the economy note below, 2026-12-06.) The AI's ideal Tumbler count per field is the same as its Shard Hauler count (it was one fewer until 2026-12-06).
  - Tumblers deliver to any Root Spire under the refinery rules (ECO-7 to ECO-9).
  - Mining is data, not a kind check: a building with a `mines` entry mines.
- **SHB-11**: Shatter. When a Geode, Monolith or Heartstone dies, crushed or not, 40% of its cost (rounded down) in shards forms on the tile it died on. No other Shardborn unit leaves shards (owner, round 6, issue #227: "Shardborn units dying dropping shards only with geode, monolith and heartstone, due to their crystal"); before round 6 every Shardborn unit did, aircraft included. It is data: only those three kinds carry `shatter`.
  - If no ground unit could stand on that tile, the shards go to the nearest tile within 2 tiles where one could, in a scan order mirrored for player 1. If there is none, they are lost.
  - The shards add to any already there, up to the most a tile holds.
  - They never regrow: the tile's seed amount is unchanged.
  - A `shatter` event marks where they formed.
- **SHB-12**: Volleys. A unit's main weapon with a salvo fires `count` shots at its target `gap` ticks apart in each cooldown. Each shot hits, or lands, on its own tick, as the Paladin's pods do (HERO-7).
  - Volleys: the Shardling fires three small shards (pierce 5 each, a 30-tick cooldown: the same damage a second against infantry as its earlier prism beam of 5 every 10 ticks; at ground targets only since 2026-12-06), the Splinter three shards (rocket 12 each, at ground and air since 2026-12-06; they were lance), the Monolith three beams (rail 40 each: 120 a volley against the Aegis Sentinel's and Vrax Thresher's single 110 at the same 50-tick cooldown, with the Sentinel's 1250 hit points and no regeneration; owner, 2026-12-06, round 4: its firepower should lead the walkers'; 34 each, 102 a volley, until then), and the Heartstone three blasts. Each shot deals the weapon's damage.
  - Each `shot` event carries the index of its shot in the volley, so the Monolith's beams leave from its three crown shards in turn.
- **SHB-13**: The Lens Array's laser.
  - `laser` is a damage type that does 40% against light armour, 110% against heavy armour, 130% against structures and nothing against air (full damage, 100%, since round 10, so the Choir's laser pulses hurt aircraft, SHB-46; the Lens Array cannot aim at aircraft, so it is unchanged). The Lens Array fires it, and nothing else does (the Choir fires it too since round 10, SHB-46) (owner, 2026-12-05: the lens was too strong against infantry).
  - Its weapon is a *channelled* laser. It fires only after it has stood still for 10 ticks (planting). Once planted it does not move to chase a target still in its range.
  - After a move order, a lens that fired within its last cooldown stays where it is for 10 ticks (unplanting) before it walks.
  - Each firing's `shot` event says how long the beam holds, so the beam is drawn as one continuous laser while it keeps firing.
  - The Lens Array walks at 29 (owner, 2026-12-06, round 4; it was 23), between the Shardling's 27 and the Tumbler's 32.
- **SHB-14**: Focus. When a Lens Array is ready to fire, it joins a *group*: the planted Lens Arrays of its owner that fire at the same target, are in range of it and are within 4 tiles of the lowest-id lens among them. A group has at most four lenses, taken by id; any others fire alone.
  - The lowest-id lens leads. It fires the group's beam, which deals the sum of each lens's own damage (rank, aura and Resonance included) raised by 25% for each lens that joins, and against heavy armour by 50% for each (`FOCUS_PCT` and `FOCUS_HEAVY_PCT`, 25 each; owner, 2026-12-06, round 4: Focus should be quite powerful against heavies). Four lenses on a heavy target deal two and a half times their summed damage, and the laser does 110% of that to heavy armour; against light armour and buildings a group keeps the 25%.
  - The other lenses feed it: they do not fire at the target, and their cooldowns restart with the lead's.
  - The lead's `shot` event says how many lenses it joins. Each feeder has a `shot` event, weapon `lensFeed`, from the feeder to the lead.
- **SHB-15**: The Choir heals an area, lifts its army's damage and escorts it from behind (owner, 2026-12-05). It carries nothing. (Since round 10, spec 039: the heal, boost and link moved to the Monolith, SHB-47, and the escort is retired, SHB-48; the Choir is an armed fast attacker, SHB-46.)
  - Every second, each damaged unit of its owner whose centre is within 3 tiles of the Choir's regrows 2 hit points (owner's round 5, 2026-12-06: 4 until then; halved to hold SHB-34 once the Choir escorts the front line): every kind, infantry squads, vehicles, aircraft, heroes, other Choirs and the Choir itself. It does not mend one unit at a time. A `mend` event, marked `area`, goes with each unit regrown. Two Choirs regrow a unit near both twice.
  - Units of its owner within 3 tiles of a Choir deal 5% more damage. This adds to a hero's aura (HERO-9) and to Resonance (SHB-9), as they add to each other. Several Choirs do not stack: a unit gets one 5% at most.
  - On an attack-move it follows its army up to the front line (owner, 2026-12-06, round 5: "Choir stays too back when ordering attack move it should move closer to the front line with the units"; until then it held wherever it was while a unit within 3 tiles of it fought, so a Lens Array firing from 13 tiles held it far back).
    - While any other unit of its owner within 10 tiles of it is fighting (has a living target), it takes the *front* of that fight: of those units, the one nearest its target (ties to the lower id). It moves to 2 tiles behind the front unit, on the side away from that unit's target, and holds there while it is within a tile of that spot. The front unit and those beside it stay within its 3-tile heal and boost, and it never goes past the front towards the enemy nor stops on top of an enemy. Other Choirs are never the front.
    - With no fight within 10 tiles, it travels with the order, but holds rather than be the first of its owner's units to meet an enemy: it waits while an armed enemy unit or building it can see is within 7 tiles of it and no armed unit of its owner is as near that enemy. Then it goes on to the point.
    - It never goes after an enemy on its own. The rule holds for a player's attack-move and for the AI alike: the AI moves its Choir with its tanks (SHB-28), and when a tank of the Choir's group is fighting it attack-moves the Choir at that tank's target, so this rule places it (SHB-28).
  - An attack order on an enemy makes it follow that enemy at its own range (3 tiles) and never stop on top of it. It does not fire.
  - All of it is data, not a kind check: an area `repair`, a `boost` and an `escort` on the Choir's definition.
- **SHB-16**: The Starfall Engine's strike leaves a shard patch. Each tile within 1.5 tiles of the impact where a ground unit could stand gains 120 shards. These shards never regrow.
- **SHB-17**: Menus.
  - The main menu shows three faction cards (Aegis Union, Vrax Hive, Shardborn) and an opponent pick of the three. The pick's default is a faction other than the player's.
  - The URL carries both factions (`?faction=crystal&enemy=human`). The loading screen and score screen know the Shardborn.
  - The unit sheet has a third tab. The sidebar builds the Shardborn kinds.
  - The HUD has a third skin, `crystal`: teal and violet on dark glass, sharper than the other two skins but clean, and no text is ever clipped by a cut corner. Only the main HUD frames (the sidebar's big panels, the minimap frame, the result and score panel, the menu's big cards and panel) have uneven cut corners (the longest 14 px, upper left) and the thin teal and violet facet lines, and they are padded to clear the cuts. Small and dense elements (build buttons, buttons, the info panel, toasts, the countdown, list rows, the loading tip, the F1 help sheet) are plain dark glass with at most a small even 4 px chamfer and no coloured diagonal edges. Section headers are angular (a diamond mark and a slanted rule). It applies wherever the skin does: sidebar, HUD, loading screen and menu.
  - The Choir is an ordinary army unit for the controls: `Q`, a box with combat units, and attack-move include it (CTL-6; since round 10 it is armed and counts as any armed unit, SHB-52).
- **SHB-18**: Online.
  - A match setup accepts the Shardborn.
  - The guest picks its own faction in the online panel, and the host's match uses it.
  - The network version becomes 15.
- **SHB-19**: In the three.js view, a match draws every Shardborn unit and building with its SHB-2 or SHB-3 model, in the crystal style (SHB-4) and the team colour.
  - Prism beams are pink, and their bounces are drawn.
  - The Lens Array's laser (weapon `laser`) holds for as long as it fires. Focus feeders send their beams into the junction in front of the lead lens, and the lead's beam, from that junction, is thicker and brighter.
  - The Shardling's volley leaves its prism's tip as three small, dull chips, one per shot of the volley.
  - A Choir's area heal shows as a soft crystal glint on each unit it heals, not a beam to each.
  - Volleys leave one shot at a time from their own tips, with no gap.
  - Shattered shards appear as shard tiles, as any field does.
  - A Shardborn death bursts into crystal fragments. The Starfall Engine's strike comes from the side, a dark crystal meteor (owner, 2026-12-05, second review): over the last moments of the strike's delay a great, dark faceted crystal (deep violet and dark teal, not bright white) comes in from well off to one side of the target, across the screen, on a long, shallow diagonal, with a soft violet and teal trail, then lands in a big flash, rolling shockwave rings, great chunks of crystal thrown out (most of them on the way it came) and a glow that lingers for seconds. The target is marked only on the ground while it falls: no column or cone of light, at the target or the Engine. No smoke or fire; within the R3D-12 brightness cap.
- **SHB-20**: In the classic view (`?renderer=classic`), every Shardborn kind has a voxel model in crystal colours, and a match plays there without errors.
- **SHB-21**: The AI plays the Shardborn, though not yet well (that is milestone 2).
  - AI-against-AI matches with a Shardborn side, against each faction on every map, finish without errors.
  - In them the Shardborn AI earns income and trains units of tier 2 and tier 3.
- **SHB-22**: Air units keep apart (owner, 2026-12-05). Two air units, of any owners, whose centres are closer than the sum of their radii are pushed apart along the line between them, each by half the overlap, at most 1/24 of a tile a tick, so a flying unit keeps moving along its path. Coincident ones split along an axis set by the lower id. Pairs are taken in a fixed order and every push is summed before any is applied; only the map's edge limits them. Ground units are not pushed by aircraft. Aegis and Vrax have no aircraft, so this changes nothing for them.

**Measured in milestone 1** (Balance workflow, `shardborn` match test, seeds 1-2, every map, both sides, Hard against Hard), 2026-12-05:

| Run | Change | Shardborn against Aegis | Shardborn against Vrax |
|---|---|---|---|
| 1 | first draft | won 10, lost 1, 1 undecided | won 11, lost 1 |
| 2 | Root Spire mines one hauler's worth; one Tumbler fewer per field | won 10, lost 2 | won 11, 1 undecided |
| 3 | prism 70% against armour, 60% against buildings | won 9, lost 2, 1 undecided | won 9, lost 1, 2 undecided |
| 4 | Resonance 20% shared, +3% per ally up to 12% | won 6, lost 4, 2 undecided | won 6, lost 5, 1 undecided |
| 5 | owner's review: Shardling shard volleys (pierce), Choir area heal and +5% boost, Lens laser weak against infantry, aircraft keep apart | won 5, lost 6, 1 undecided | won 7, lost 4, 1 undecided |
| 6 | Monolith fires rail (weak against infantry) | won 4, lost 6, 2 undecided | won 7, lost 4, 1 undecided |
| 7 | owner's third review: Geode fires rail 36, Shardling ground only, Splinter rocket (hits air), Flicker hits air, Lens range 13, Aegis Bulwark range 5; Root Spire take 24 to 10, Tumbler table as the Shard Hauler's | won 2, lost 9, 1 undecided | won 1, lost 10, 1 undecided |

After run 4 the Shardborn won 57% of decided games (12 of 21), after run 5 55% (12 of 22), and after run 6 52% (11 of 21), inside the milestone 3 marks (at most 75% of a pairing, 60% over all), on a small series. Milestone 3 measures it on a larger one. In every game the Shardborn AI earned income by minute 3 and trained tier 2 and tier 3 units.

Run 7 fell to 3 wins of 22 decided games. Three experiments on the same series (Root Spire take 14, 18 and 24, all else as run 7) won 7 of 22, 4 of 23 and 4 of 21: the old take does not restore the balance, so the fall comes from the owner's combat changes, not the smaller take, and the take stays at 10 as the owner asked. The run 7 games also show what milestone 2 must fix in the AI rather than the data: the Shardborn kept two Root Spires all game while their opponents expanded to three to five refineries by minute 12, and they trained the Heartstone in only 2 of 24 games, both of which they won. Milestone 2 brings the AI's play up first; milestone 3 tunes the numbers against it.

**Economy, measured 2026-12-06** (the owner asked whether Tumblers harvest too fast or Shardborn units build too slowly). Headless Hard-against-Hard AI matches, 12 000 ticks, Shardborn against Aegis and against Vrax from both seats. Income is the credits gathered in that minute (bonus included); "others" is the average of the Aegis and Vrax AIs in the same games.
- Before (take 24, one Tumbler fewer per field; Crossroads and Riverbed, seeds 1 to 3, 24 games): the Shardborn gathered +25% at minute 3 (11 695 against 9 376, of which the Root Spires 2 968), −0.2% at minute 5, +5.0% at minute 8 and +5.9% at minute 10. A Tumbler delivered 12 to 20% more a minute than a Shard Hauler or Gorger (its Root Spire stands on the field, so its trips are short), and the Root Spires added about 3 000 a minute in the first four minutes on top of the same opening haulers. The Shardborn banked 2 to 2.5 times as many credits at minutes 2 to 5 (5 552 against about 2 200 at minute 3) with as many factories and barracks, and fewer Tumblers (4.5 against 5.9 at minute 3, 6.3 against 9.1 at minute 5). Build times and costs match their counterparts (Tumbler 400 and 450 ticks, as the Shard Hauler; Geode Forge 875 and 700). So both: they earned faster early, and could not spend it as fast.
- After (take 10, the Shard Hauler's Tumbler table; seed 1 on both maps, 8 games, matched against the same games before): +7.4% at minute 3 (was +20.5% on these games), −13.9% at minute 5 (was −4.3%), −1.3% at minute 8 (was −5.2%), −2.5% at minute 10 (was +1.9%). Banked credits no longer run away: 2 842 against 2 357 at minute 3 (was 5 347 against 2 334) and 2 015 against 2 403 at minute 5. Minute 5 is still below the ±8% band: the Shardborn AI still has fewer Tumblers then (6.8 against 8.9) although the table no longer holds it back, which points to how it trains Tumblers (milestone 2). A small series; the Balance workflow measures it on a larger one.

## Milestone 2 requirements

Issue #221. The owner asked to continue with the next stages on 2026-12-06. Milestone 1's Balance run 7 showed what the AI lacks: the Shardborn kept two Root Spires all game while their opponents grew to three to five refineries, and trained their hero in 2 of 24 games. Milestone 2 makes the AI play the faction's own way, then gives the faction its own sound. The faction's numbers stay as milestone 1 left them, except where a requirement below names a change; milestone 3 tunes them against this AI.

The AI parts are written for any faction whose data has the property (a building that mines, a unit that focuses, links or escorts), not by kind, as milestone 1's mechanics are. Aegis and Vrax AIs play as before: SHB-6's state hash holds.

- **SHB-23**: Rooted expansion. The AI places Root Spires over fields.
  - Placing a building that mines (SHB-10), the AI prefers sites whose reach covers the most shard tiles of the field it is for that no mining building of its own reaches yet, and then sites over the field rather than beside it; the "never build on crystal" penalty does not apply to it.
  - Infill (2026-12-06): once its lab is ordered (or before it, while it has fewer than five production buildings), it builds another Root Spire whenever a field within 24 tiles of its headquarters that it can build at, and that no enemy holds, has at least 6 shard tiles out of every Root Spire's reach; up to 8 Root Spires. It comes after the production buildings and the lab, ahead of turrets and the superweapon. (Ahead of the lab it starved the Vault: no Heartstone or Lens Array in 24 games.)
  - It expands as AI-18 and AI-44 do, field by field, with Root Spires: a third and later Root Spire on the next field once the mined ones run low or its income calls for it, and at least as soon as an Aegis or Vrax AI would build its third refinery.
  - Measured in the SHB-21 series (Hard, seeds 1-2, every map, both sides): at minute 12 the Shardborn AI has at least three Root Spires standing in at least half of the games still running then.
- **SHB-24**: Tumblers. The Shardborn AI trains Tumblers to the ideal counts (AI-43) as soon as its Geode Forge stands, at the hauler priority the other factions' haulers have. Measured in the SHB-21 series: its median hauler count at minute 5 is at least that of its opponents less one.
- **SHB-25**: The Heartstone. The Shardborn AI's lab timing and hero rule (HERO-1) bring the Heartstone into games that last: in the SHB-21 series it trains one in at least half of the games still running at minute 12. From minute 7, while its Vault stands and it has no hero alive or queued, an AI whose units link (SHB-9) saves the hero's whole price as it saves for its lab, and takes the hero as soon as it can pay it (the other AIs keep HERO-1's 400 to spare).
- **SHB-26**: Lens batteries. The AI moves its Lens Arrays as a group, within the Focus distance (4 tiles) of each other, and gives them one target when it can, so Focus joins them.
  - Its waves keep the lenses behind the front, as artillery is kept (AI-21's reach), and it lets a planted lens finish its target before moving it on, unless the wave is retreating.
  - As built (2026-12-06): a wave's lenses take no part in its concave; they move to one point 3 tiles behind its front. No move order reaches a planted lens that has a target unless it is retreating (AI-37), and planted lenses within 4 tiles of the lowest-id one firing take its target when it is in their range. A move order unplants a lens (SHB-13), so before this the wave's hop every 3 seconds cut its beam.
  - Measured in the SHB-21 series: at least 40% of Lens Array firings are part of a Focus group of two or more, over all games with at least two lenses.
- **SHB-27**: Resonance formations. A Shardborn wave moves and fights as a tight group: it gathers before it sets out and closes up while it travels, so most of its units stay linked (SHB-9). Measured in the SHB-21 series: during fights, Shardborn units of a wave have on average at least two linked allies. The gathering (AI-11), the ball (AI-41) and the concave (AI-42) already did so. In its first six minutes a resonant Balanced or Doomsday AI sets out only with heavy armour in its army (a unit that would stand in a concave's front row): a first wave of Shardlings alone went out and died, and left the base open to the Vrax swarm (2026-12-06).
- **SHB-28**: Choirs. (Retired in round 10 by SHB-48, spec 039: the AI trains Choirs as its fast attacker, AI-59, and has no support unit.) The AI trains Choirs by their own support rule: one for every seven of its armed heavy-armour units (heroes aside, walkers included), alive and queued, at most two (round 5); outside the fighting mix (was: through the Field Mender rule, AI-29, retired with the Mender, HRN-7). A Shardborn AI tank (not a hero) under half health falls back to its nearest Choir and rejoins at 90% (not the steamroll opponent), and Choirs within 12 tiles of a retreating group go back with it (both were the Field Mender's rule, AI-29, until round 8). It sends each with a wave, behind it (SHB-15's escort). Measured in the SHB-21 series: the Shardborn AI trains at least one Choir in at least half of the games still running at minute 10.
  - Fewer Choirs (owner, 2026-12-06, round 5: "Shardborn ai is building too many choirs more effort on attacking units"). Where the Field Mender rule wants one Mender per three tanks, the AI wants one Choir per seven of its armed heavy-armour units (Geodes, Lens Arrays and Monoliths, alive and queued; heroes aside), and at most two Choirs alive and queued (`CHOIR_PER`, `CHOIR_MAX`). Before, it wanted one per three Geodes, with no cap. The Aegis Field Mender's ratio is unchanged.
- **SHB-29**: Counters. The Shardborn mix answers what the AI has seen (SKM-6, AI-19): enemy aircraft with Splinters and Flickers, armour with Geodes, Lens Arrays and Splinters, infantry with Shardlings and Geodes, the crushers. Unit tests show the tilt for each kind of enemy army. A resonant Balanced AI grows by factories first, as Doomsday does, and keeps Doomsday's walker share (WLK-7): at equal cost in open battles (tests/unit/battle.ts) the Geode and Monolith win against every Aegis and Vrax army tried, and the Shardling and Lens Array lose to all of them (2026-12-06). A tilt of the mix away from Shardlings, and keeping Lens Arrays out of the answer to infantry, both measured worse and were left out.
- **SHB-30**: Personalities and difficulty. Raider, Balanced and Doomsday play the Shardborn in their character (AI-13 to AI-16); Doomsday's tech leans to Geodes, Lens Arrays, Monoliths and the Heartstone, and it fires the Starfall Engine as it does its own superweapon. Hard beats Medium and Medium beats Easy more often than not with a Shardborn side (AI-28). (Amended in round 10 by AI-57, spec 039: Raider's early start is measured by its harass squad's first harassment, before minute 6, not its first wave.)
- **SHB-31**: Better play, measured. In the SHB-21 series, with the faction's numbers unchanged from milestone 1, the Shardborn win at least 35% of the decided games over both opponents, and at least a quarter against each. (Milestone 1 ended at 2 of 11 against Aegis and 1 of 11 against Vrax.) The mark was 35% against each; measured, the Aegis pairing reached 27% on seeds 1-2 and 41% on seeds 1-8 (2026-12-06), so milestone 3 brings each pairing to 35% and to its balance marks.

**Measured in milestone 2** (Balance workflow, `shardborn` match test, Hard against Hard, every map, both sides), 2026-12-06. "Seeds 1-2" is the SHB-21 series (24 games); wider series check the noise of a 24-game series, which is about ten points.

| Run | Change | Seeds | Shardborn against Aegis | against Vrax | Root Spires ≥3 at m12 | Heartstone | Focus share | Median haulers m5 |
|---|---|---|---|---|---|---|---|---|
| 47540155166 | milestone 1's AI | 1-2 | won 2, lost 9, 1 undecided | won 1, lost 10, 1 undecided | 3 of 20 | 1 of 20 | 51% | 8 against 9 |
| 47572628491 | infill ahead of the lab, Heartstone saving, lens batteries | 1-2 | won 7, lost 4, 1 undecided | won 4, lost 7, 1 undecided | 14 of 16 | 0 of 16 (no Vault) | — | 8 against 9 |
| 47573594470 | infill after the lab | 1-4 | won 10, lost 13, 1 undecided | won 8, lost 16 | 31 of 40 | 38 of 40 | 59% | 8 against 9 |
| 47573609676 | and factory-first growth, Doomsday's walker share | 1-4 | won 13, lost 9, 2 undecided | won 10, lost 13, 1 undecided | 31 of 40 | 38 of 40 | 62% | 9 against 9 |
| 47575115889 | the same | 5-8 | won 9, lost 15 | won 8, lost 14, 2 undecided | 33 of 41 | 40 of 41 | 56% | 8 against 9 |
| 47575108894 | and first waves wait for heavy armour (final) | 1-4 | won 8, lost 15, 1 undecided | won 12, lost 12 | 33 of 42 | 38 of 42 | 59% | 9 against 9 |
| 47575112953 | the same | 5-8 | won 11, lost 12, 1 undecided | won 15, lost 8, 1 undecided | 33 of 37 | 37 of 37 | 57% | 9 against 9 |
| 47575792976 | the same, the SHB-21 series | 1-2 | won 3, lost 8, 1 undecided | won 8, lost 4 | 16 of 22 | 20 of 22 | 61% | 8.5 against 9 |

In the last run the Shardborn trained a Choir in all 24 games running at minute 10, and fighting Shardborn units had 31 linked allies on average (a Choir links everything within 5 tiles of it). Variants tried and dropped: a mix tilted away from Shardlings (won 9 of 24), no Lens Arrays against infantry (22 of 46, but no lenses at all and so no Focus), Tumblers held back while attacked (with other changes: 7 haulers at minute 5 against 9), two Refractors when attacked in the opening (with the final AI, 14 of 48). Over seeds 1-8 the final AI won 19 of 46 decided games against Aegis (41%) and 27 of 47 against Vrax (57%). The early losses left are on Riverbed against the Vrax swarm, and at equal cost the Shardling loses to every army tried: milestone 3's numbers.

SHB-30 (run 47576249469, Medium unless named, seeds 1-2): the higher level won 38 of 40 decided ladder games (Hard against Medium and Medium against Easy, the Shardborn on the higher side against each faction and on the lower side against Aegis and Vrax). Raider's first waves set out at 1.3 to 1.9 minutes; the tech share (tanks, artillery, walkers and the hero by cost) was Doomsday 0.72, Balanced 0.67, Raider 0.66; Doomsday ordered its Vault at about 2.3 minutes against Balanced's 8, and fired the Starfall Engine in 2 of the 4 games it ran long enough. Faction balance for Aegis against Vrax (ROS-4, run 47575797225, 8 shards) is unchanged by the Shardborn AI: 6 to 6.
- **SHB-32**: Crystal sound. The Shardborn have a palette of their own (AUD-6): glassy and resonant, struck and bowed glass, ringing partials with a soft attack, never the Aegis metal or the Vrax wet noise.
  - Every world sound a Shardborn kind makes has a crystal recipe: shard volleys, the prism beam and its bounce, the Lens Array's held laser and the Focus beam, rail beams, the Heartstone's blasts, deaths (a shatter), Shatter's shard patch, buildings growing and finishing, the Root Spire mining, the Choir's heal, the Starfall Engine's charge and strike.
  - A building grows when it is placed and a Root Spire mines each time it takes shards: the simulation reports both as events (`place`, `mine`) for the sound to follow. Aegis and Vrax have no sound for a placed building. A Shardborn player's construction-finished cue (AUD-11) rings in glass.
  - Movement (AUD-8): a low hover hum for Tumblers, Flickers, Choirs and the floating Facetguard (HVY-5); glassy footfalls for the Monolith, Lens Array and Heartstone; a rolling grind for the Geode; soft crystal patter for squads. Low and soft, as AUD-8 asks.
  - Acknowledgements (UI-13): Shardborn units answer in a crystal voice, pitched by kind as now.
  - The loudness rules hold (AUD-7, AUD-9, AUD-12): the dense-battle peak and the mix stay within their marks.
- **SHB-33**: The Shardborn theme (AUD-14). The menu score and the in-match music carry a Shardborn theme: slow, warm and spacious pads and a low pulse. It plays when the Shardborn are picked, as the other themes do. As AUD-14 asks, no voice in the music is bell-like, chime-like or brass-like: the glass is in the pads' timbre, not struck notes.

## Milestone 3 requirements

Issue #223. The pass marks above, made requirements, and the faction's numbers tuned until they hold on the Balance workflow. Only Shardborn numbers change (`src/data/shardborn.ts`, `src/sim/crystal.ts`), within the owner's decisions of 2026-12-05 and 2026-12-06 in the roster notes (the Lens Array's range and laser, the Geode's and Monolith's rail, the Shardling's ground-only volleys, the Splinter's rocket and the Flicker's reach into the air, the Choir's area heal and boost, the Root Spire's take, the Bulwark Tank's range). Aegis and Vrax play as before: SHB-6's state hash holds, and so the Aegis and Vrax series of AI-25, AI-32, AI-14 and AI-15 play the same games as before.

- **SHB-34**: Three-way faction balance (ROS-4, extended). In full matches between equal Hard AIs on every map, from both sides, for every ordered pairing of two different factions (Aegis and Vrax, Aegis and Shardborn, Vrax and Shardborn, each both ways round): no faction wins more than three quarters of the decided games of any pairing, and none wins more than 60% of all its decided games. The match test plays one series of all six orderings (seeds 1-2 by default, 36 games) and checks ROS-4 on the Aegis-Vrax games of it; CI's `faction balance` job plays it whole, as `npm run test:matches -- faction-balance` (three times the games it played before, about ten minutes on a CI runner).
- **SHB-35**: The Shardborn win at least 35% of the decided games against each opponent in the SHB-21 series, and over seeds 1-8. This restores SHB-31's mark of 35% against each, which milestone 2 amended to a quarter.
- **SHB-36**: The steamroll series as Shardborn (HAR-5, AI-25). The Hard AI plays the Shardborn against the steamroll opponent playing Aegis and Vrax, each personality, seeds 1 to 8, from both seats (32 games a personality). Its opponent passes the same checks as in the Aegis and Vrax series, and each personality wins at least: Raider 16, Balanced 7, Doomsday 6 (two games under the first measurement, 18, 9 and 8, 2026-12-06).
- **SHB-37**: The tank-spam series as Shardborn (HAR-7, AI-32). The Hard AI plays the Shardborn against the tank-spam opponent (Aegis), each personality, seeds 1 to 8, from both seats (16 games a personality; until round 8 also with Field Menders in its ball, a flavour retired with the Mender, HRN-7). Its opponent passes the same checks as in the Vrax series. The Hard AI wins at least, by personality Raider / Balanced / Doomsday: 4 / 14 / 14 (with Menders, until round 8: 0 / 14 / 14) (two games under the first measurement, 10 / 16 / 16 and 5 / 16 / 16, 2026-12-06, except Raider's). Raider's marks were 8 and 3 until the owner's Bulwark Tank at range 5.5 (round 7, BAL-18): the Bulwark drives in among the Raider's early Shardling squads and crushes them, as BAL-9 found at range 5, so Raider won 6 to 7 of 16 without Menders and 0 to 2 with them (runs 49100918584, 49102196748, the ranges alone; neither AI-50 nor AI-51 moved it). With the owner's range fixed the old Raider marks cannot hold; Balanced and Doomsday still win 15 or 16 of 16.
- **SHB-38**: The personality series as Shardborn (AI-14, AI-15). Player 0 plays the Shardborn with each personality against a Balanced Aegis and a Balanced Vrax, Medium against Medium, seeds 1 to 4 (8 games), as long as the AI-14 and AI-15 series. Raider sets out before minute 4 in every game and aims more than half of its early waves at the economy, more of them than a Shardborn Balanced. Doomsday orders its Vault before a Shardborn Balanced in every game, trains at least two Shardling squads, takes its superweapon only under AI-15's conditions, has a tech share above 0.7 (round 6, issue #227: it had to be 0.04 above Balanced's, but since AI-44's lab first a Shardborn Balanced orders its Vault by minute 7, not 7.4 to 8.6, and techs as much: 0.763 against Doomsday's 0.762 on run 48920215361; keeping the Shardborn's old lab order restored the gap, 0.048, but cost them a third of their wins against Aegis, 12 of 48 against 23, run 48920211389), and wins at least 1 of its 8 games (its first measurement, 2026-12-06; the Aegis and Vrax Doomsday's mark is 3). (Amended in round 10 by AI-14 as restated in spec 039, AI-57 and AI-58: Raider's marks are its harass squad's, the first harassment before minute 6 in every game, more than half of its harass targets in the first twelve minutes on the economy and more value destroyed than lost; its early-wave marks are gone.)
- **SHB-40**: High flyers (owner, 2026-12-06, round 4: "flicker and choir only rocket and hero units should be able to hit it"; amended in round 5, the same day: "Aegis scout buggy car can shoot up"). A Flicker or Choir can be targeted and damaged only by a weapon of type `rocket`, by a hero's weapon, or by a weapon marked `highReach`: the Rocketeer, Spitter, Splinter, Hornet (round 8, HRN-1), Paladin, Dreadstrider, Heartstone and Scout Buggy, and since round 10 the Choir's laser (`highReach`, SHB-46). The other anti-air weapons, the Rifleman's, the Pulse Turret's, the Refractor's and the Flicker's, pass them over. (Amended in round 11 by CMB-22, spec 040: every base defence, the Pulse Turret, Spine Spire and Refractor, reaches high flyers.)
  - The Scout Buggy's gun (pierce 7, range 4.5) hits air as well as ground, as the Flicker, the Shardborn scout, does, and reaches high flyers. It is data, not a kind check: the gun is marked `highReach`, and the high flyers' `hitOnlyBy` limit takes `highReach` weapons. No other weapon is marked. There are no aircraft in an Aegis-against-Vrax game, so it leaves SHB-6's state hash as it was.
  - It is data, not a kind check: a `hitOnlyBy` limit on the two kinds' definitions names the damage types that may hit them and whether heroes may.
  - Every way damage reaches them keeps it. Auto-targeting, and so the AI's attack-moves, never picks them for another weapon. An attack order on one by another weapon is dropped on its first tick, as one on an aircraft by a ground-only weapon is; the attack cursor shows over any enemy in both cases, as before. Splash never touches aircraft but the one a shot is aimed at, and a shot that may not hit them lands nothing on them. The prism bounce passes them over. Focus cannot reach them (the laser does nothing to air). Resonance (SHB-9) passes them no share of such a hit; their linked allies that may take it share it.
  - Superweapon strikes still hit them, as they hit every unit in their radius, aircraft included.
  - The Flicker keeps its own anti-air (owner, 2026-12-06, round 3), but every aircraft in the game is a Flicker or a Choir, so for now it, like the Refractor, has no aircraft to shoot: the Shardborn's anti-air is the Splinter and the Heartstone.
  - The AI's counter mix (SKM-6, SHB-29) counts such aircraft only for weapons that may hit them: it answers Flickers with Rocketeers, Spitters and Splinters, not Riflemen or Flickers. The unit sheet lists them only under the units that may hit them (INF-3, INF-4).
  - Aegis and Vrax field no such aircraft, so their games against each other are unchanged (SHB-6's state hash holds).

The Shardborn series of SHB-36 to SHB-38 are played only when the environment has `SHARDBORN_SERIES=1`. CI's steamroll, tank-spam and personality jobs (`steamroll -t raider`, `tankspam -t "no menders raider"`, `personalities -t AI-14` and the rest) leave it unset and so skip them, and take as long as before. The Balance workflow plays them: `-f test=steamroll -f name=SHB-36`, `-f test=tankspam -f name=SHB-37` or `-f test=personalities -f name=SHB-38`, each with `-f vars="SHARDBORN_SERIES=1"`. As in every sharded run, the marks are checked by summing the shards' tallies.

**Measured in milestone 3** (Balance workflow, Hard against Hard, every map, both sides), 2026-12-06. The `shardborn` series (`-f name=SHB-31`) is the Shardborn's games of SHB-34; each variant changes the numbers of milestone 2's final state, and "won" is the Shardborn's wins (lost, undecided). Seeds 1-4 is 48 games, 1-8 is 96.

| Run | Change | Seeds | Shardborn against Aegis | against Vrax | Over both |
|---|---|---|---|---|---|
| 47575108894, 47575112953 | milestone 2's final state (milestone 2's runs) | 1-8 | won 19, lost 27, 2 undecided | won 27, lost 20, 1 undecided | 49% |
| 47577408988 | Geode range 4 to 5 | 1-4 | won 13, lost 10, 1 undecided | won 11, lost 11, 2 undecided | 53% |
| 47578081000 | the same | 5-8 | won 11, lost 11, 2 undecided | won 18, lost 5, 1 undecided | 64% |
| 47577417001 | Shardling 7 a shard (was 5) | 1-4 | won 13, lost 10, 1 undecided | won 15, lost 8, 1 undecided | 61% |
| 47577423612 | Geode range 5, Shardling 7 | 1-4 | won 16, lost 8 | won 16, lost 7, 1 undecided | 68% |
| 47577430234 | Geode range 5, Shardling 6 and 100 hit points | 1-4 | won 18, lost 6 | won 14, lost 9, 1 undecided | 68% |
| 47578084217, 47578086950 | Geode range 5, Shardling 6 | 1-8 | won 31, lost 15, 2 undecided | won 26, lost 19, 3 undecided | 63% |
| 47578372021 | Geode range 5, 600 hit points | 1-8 | won 24, lost 20, 4 undecided | won 31, lost 16, 1 undecided | 60% |
| 47578375285 | Geode range 5, cost 900 | 1-8 | won 22, lost 23, 3 undecided | won 27, lost 17, 4 undecided | 55% |
| 47578379139 | Geode range 4.5 (final) | 1-8 | won 27, lost 19, 2 undecided | won 24, lost 22, 2 undecided | 55% |
| 47579236381 | Geode range 4.5, Shardling 6, Monolith 30 a beam (was 34) | 1-8 | won 26, lost 21, 1 undecided | won 27, lost 21 | 56% |
| 47579239568 | Geode range 4.5, Shardling 6, Monolith 1100 hit points | 1-8 | won 25, lost 22, 1 undecided | won 25, lost 21, 2 undecided | 54% |
| 47579242526 | Geode range 4.5, Shardling 6 | 1-8 | won 26, lost 21, 1 undecided | won 26, lost 21, 1 undecided | 55% |
| 47691166371 | owner's round 4 (Monolith 40 a beam, Lens Array speed 29 and Focus against heavy armour, SHB-40), Lens Array cost 880 | 1-8 | won 29, lost 18, 1 undecided | won 28, lost 19, 1 undecided | 61% |
| 47691173313 | the same | 1-4 | won 15, lost 9 | won 10, lost 13, 1 undecided | 53% |
| 47691169767 | the same, the CI series | 1-2 | won 8, lost 4 | won 5, lost 6, 1 undecided | 57% |
| 47692114382 | round 4, Monolith cost 1650 | 1-8 | won 29, lost 18, 1 undecided | won 28, lost 20 | 60% |
| 47692125644 | round 4, Choir cost 800 | 1-8 | won 28, lost 18, 2 undecided | won 28, lost 19, 1 undecided | 60% |
| 47692117656 | round 4, Lens Array cost 960 | 1-8 | won 25, lost 21, 2 undecided | won 24, lost 22, 2 undecided | 53% |
| 47693384133 | the same, the CI series | 1-2 | won 6, lost 6 | won 3, lost 9 | 38% |
| 47692121321 | round 4, Monolith 1650 and Lens Array 960 | 1-8 | won 25, lost 21, 2 undecided | won 23, lost 24, 1 undecided | 52% |
| 47693837428 | round 4, Lens Array cost 920 | 1-8 | won 27, lost 19, 2 undecided | won 24, lost 20, 4 undecided | 57% |
| 47693834494 | the same | 1-2 | won 6, lost 6 | won 4, lost 7, 1 undecided | 43% |
| 47693862673 | round 4, Lens Array 900 and Monolith 1600 | 1-8 | won 28, lost 19, 1 undecided | won 23, lost 21, 4 undecided | 56% |
| 47693857938 | the same | 1-2 | won 5, lost 7 | won 4, lost 7, 1 undecided | 39% |
| 47693853892 | round 4, Lens Array 200 hit points (cost 880) | 1-8 | won 26, lost 19, 3 undecided | won 29, lost 19 | 59% |
| 47693849632 | the same | 1-2 | won 6, lost 5, 1 undecided | won 6, lost 6 | 52% |
| 47693845860 | round 4, Lens Array cost 940 (final) | 1-8 | won 24, lost 22, 2 undecided | won 24, lost 23, 1 undecided | 52% |
| 47693841942 | the same | 1-2 | won 5, lost 6, 1 undecided | won 5, lost 7 | 43% |

The one change kept is the Geode's range, 4 to 4.5 tiles. The Bulwark Tank (range 5) outranged it by a whole tile, which is why the Aegis pairing lagged the Vrax one (the Brute's claws reach 1.9). At 5 tiles the Geode tipped the Shardborn to about 60% over both opponents. Every variant from run 47578379139 on is within the marks over seeds 1-8, and their differences are within a 96-game series' noise (about seven points a pairing). The Geode's range alone left the most room on the CI series (seeds 1-2), where the variants with a stronger Shardling won 8 of 11 decided games against Vrax, one game under SHB-34's three quarters. The Shardling's damage and the Monolith did not move the result, so they stay as milestone 2 left them.

Final state (commit `8e4846a`, the Geode at range 4.5, on the `shardborn-m3` branch), every mark. A sharded run checks no marks, so each figure is the shards' tallies summed:

| Mark | Run | Measured | Mark |
|---|---|---|---|
| SHB-34, CI series (seeds 1-2, 36 games) | 47579965840 | Aegis 6 - Vrax 6; Aegis 7 - Shardborn 5; Vrax 7 - Shardborn 5; no game undecided. Totals: Aegis 13 of 24 (54%), Vrax 13 of 24 (54%), Shardborn 10 of 24 (42%) | each pairing at most 75%, each faction at most 60% |
| SHB-34, seeds 1-8 (144 games) | 47579962927 | Aegis 19 - Vrax 26, 3 undecided; Aegis 19 - Shardborn 27, 2 undecided; Vrax 22 - Shardborn 24, 2 undecided. Totals: Aegis 38 of 91 (42%), Vrax 48 of 93 (52%), Shardborn 51 of 92 (55%) | the same |
| SHB-35, SHB-21 series (seeds 1-2) | 47579965840 | against Aegis 5 of 12 (42%), against Vrax 5 of 12 (42%) | at least 35% each |
| SHB-35, seeds 1-8 | 47579962927 | against Aegis 27 of 46 (59%), against Vrax 24 of 46 (52%) | at least 35% each |
| SHB-36 | 47579968736 | Raider 18, Balanced 9, Doomsday 8 of 32 (against the Aegis opponent 22 of 48, the Vrax one 13 of 48) | 16, 7, 6 |
| SHB-37 | 47579973247, 47581801398 (all checks green) | without Menders 10 / 16 / 16, with them 5 / 16 / 16 of 16 | 8 / 14 / 14, 3 / 14 / 14 |
| SHB-38 | 47579977777 | Raider's first waves 1.3 to 2.3 min, 29 of 29 early waves at the economy (a Shardborn Balanced 15 of 17), won 4 of 8. Doomsday's Vault at about 2.3 min against Balanced's 7.4 to 8.4 or never, tech share 0.753 against 0.681, at least 131 Shardlings trained, struck in 5 games (its superweapon conditions are asserted only in an unsharded run), won 1 of 8 | as SHB-38 |
| AI-25 (Aegis and Vrax, unchanged) | 47580025189 | Raider 22, Balanced 24, Doomsday 17 of 32 (as Aegis 18 of 48, as Vrax 45 of 48) | 12, 13, 2 |
| AI-32 (unchanged) | 47580006879 | without Menders 11 / 15 / 15, with them 9 / 15 / 15 of 16 | 1 / 8 / 5, 8 / 8 / 4 |
| AI-14, AI-15 (unchanged) | 47580010551 | both pass; Doomsday 5 - Balanced 3 | Doomsday at least 3 of 8 |

Riverbed is still the Shardborn's weak map (11 of 32 games won in run 47578379139, against 21 on Highlands and 19 on Crossroads): mostly from the north seat, a rifle or Skitterer rush reaches the base at 2 to 3 minutes while the Shardborn AI banks 2 500 to 4 500 credits it has no buildings to spend on, and its Shardlings lose the fight. A stronger Shardling did not change it (runs 47579236381 to 47579242526). It is the AI's opening, not the faction's numbers, and is left for later work.

**Owner's round 4** (2026-12-06): "one note to improve monolith firepower is it not balanced compared to other walker units? lens array combine should be quite powerful against heavies also and speed increased to like 28 or 30. ... Also flicker and choir only rocket and hero units should be able to hit it". The Monolith fires 40 a beam, 120 a volley (SHB-12), the Lens Array walks at 29 (SHB-13), a Focus group gains 50% per joining lens against heavy armour (SHB-14), and only rockets and heroes hit the Flicker and Choir (SHB-40). Together they lifted the Shardborn to 61% of their decided games over seeds 1-8 (run 47691166371), over SHB-34's 60%; the first SHB-36 run with them (47691176768) also fell under Raider's mark (15 of 32, mark 16; Balanced 11, Doomsday 8), while SHB-37 (47691180624: 10 / 16 / 16 and 5 / 16 / 16) and SHB-38 (47691184514) held. Most of the gain is the Lens Array's: a dearer Monolith or Choir hardly moved it (60% each), a dearer Lens Array brought it back (rows above). The Lens Array's cost goes 880 to 940, the most centred of the variants on both series; at 960 the CI series fell to 3 of 12 against Vrax (Vrax 15 of 24 over all, over 60%), and its 200-hit-point variant stayed at 59%. Final state (commit `40bde82`), every mark, the shards' tallies summed:

| Mark | Run | Measured | Mark |
|---|---|---|---|
| SHB-34, CI series (seeds 1-2, 36 games) | 47695080156 | Aegis 6 - Vrax 6; Aegis 6 - Shardborn 5, 1 undecided; Vrax 7 - Shardborn 5. Totals: Aegis 12 of 23 (52%), Vrax 13 of 24 (54%), Shardborn 10 of 23 (43%) | each pairing at most 75%, each faction at most 60% |
| SHB-34, seeds 1-8 (144 games) | 47695076875 | Aegis 19 - Vrax 26, 3 undecided; Aegis 22 - Shardborn 24, 2 undecided; Vrax 23 - Shardborn 24, 1 undecided. Totals: Aegis 41 of 91 (45%), Vrax 49 of 92 (53%), Shardborn 48 of 93 (52%) | the same |
| SHB-35, SHB-21 series (seeds 1-2) | 47695080156 | against Aegis 5 of 11 (45%), against Vrax 5 of 12 (42%) | at least 35% each |
| SHB-35, seeds 1-8 | 47695076875 | against Aegis 24 of 46 (52%), against Vrax 24 of 47 (51%) | at least 35% each |
| SHB-36 | 47695083350 | Raider 17, Balanced 11, Doomsday 8 of 32 (against the Aegis opponent 22 of 48, the Vrax one 14 of 48) | 16, 7, 6 |
| SHB-37 | 47695087200 | without Menders 10 / 16 / 15, with them 5 / 16 / 16 of 16 | 8 / 14 / 14, 3 / 14 / 14 |
| SHB-38 | 47695090631 | Raider's first waves 1.3 to 2.3 min, 29 of 29 early waves at the economy (a Shardborn Balanced 18 of 20). Doomsday's Vault at about 2.3 min against Balanced's 7.4 to 8.4, tech share 0.767 against 0.652 (the mean of the seven shards that reported it), 1 222 Shardlings trained, struck in 6 games, Doomsday 5 - Balanced 2 | as SHB-38 |

The Aegis and Vrax series (AI-25, AI-32, AI-14, AI-15) were not played again: no Aegis or Vrax number changed, and SHB-6's state hash holds.

## Owner's round 5, measured (2026-12-06, final 2026-12-07)

The owner's round 5 changed the Shardborn's play three ways: the Choir escorts the front of a fight (SHB-15; the AI now attack-moves its Choir at the enemy its tanks are fighting, so the rule runs in AI games too), the AI trains at most two Choirs, one per seven armed heavy-armour units (SHB-28), and every AI answers a small threat to its base with a detachment (AI-49, spec 033). The Scout Buggy now hits the Flicker and Choir (SHB-40). Balance workflow, every map, both sides, the shards' tallies summed; "won" is the Shardborn's wins; seeds 1-8 is 48 games a pairing.

| Variant (run) | Aegis - Shardborn | Vrax - Shardborn | Shardborn's share |
|---|---|---|---|
| fewer Choirs and AI-49, the escort rule not yet used by the AI (47707634772) | 13 - 33, 2 undecided | 18 - 29, 1 undecided | 62 of 94 (66%) |
| the same, AI-49 off (47708204206) | 19 - 27, 2 undecided | 16 - 32 | 59 of 94 (63%) |
| the same, the old Choir rule (one per three Geodes, no cap) (47708196088) | 14 - 33, 1 undecided | 23 - 25 | 58 of 95 (61%) |
| the AI's Choir escorting the front, Choir heal 4 (47709630212) | 10 - 37, 1 undecided | 18 - 30 | 67 of 95 (71%) |
| the AI's escort, with only the Lens Array at 1000 (47709644915) | 12 - 35, 1 undecided | 17 - 31 | 66 of 95 (69%) |
| the AI's escort, with only the Geode at 880 (47709637665) | 19 - 28, 1 undecided | 21 - 27 | 55 of 95 (58%) |
| the AI's escort, with only the Geode at 590 hit points (47709652567) | 22 - 26 | 24 - 23, 1 undecided | 49 of 95 (52%) |
| the AI's escort, with only the Choir's heal at 2 a second (47710974598) | 21 - 25, 2 undecided | 23 - 24, 1 undecided | 49 of 93 (53%) |
| the Choir's heal at 2, after AI-49's fix (a small threat judged by cost and army share, and holding back the next wave) (47714502532) | 21 - 27 | 28 - 20 | 47 of 96 (49%); on the CI series 4 of 12 against Vrax (47714506336) |
| the same, the Choir's heal at 3 (47715198049) | | | 60 of 95 (63%) (CI series 47715194451) |
| the same, heal 2 and at most three Choirs (47716085209) | | | 53 of 93 (57%) (CI series 47716081514) |
| the same, heal 2, at most two Choirs, the Geode at 790 credits (47716096707) | 21 - 25, 2 undecided | 18 - 29, 1 undecided | 54 of 93 (58%) (CI series 47716092917) |

The escort rule, once the AI used it, was worth about five points on its own: a Choir 2 tiles behind the front heals and boosts the units doing the fighting. The Geode at 590 hit points centred SHB-34 but cost Raider its steamroll mark (SHB-36: Raider 13 of 32, run 47710408226; Raider trains no Choir), so the Choir's own heal pays for its better place instead: 2 hit points a second, from 4 (SHB-15). AI-49's fix for the PR's CI (spec 033) then left the Shardborn 4 of 12 against Vrax on the CI series, under SHB-35's 35%. A heal of 3 overshot and a third Choir would walk back the owner's request (SHB-28), so the Geode costs 790 credits, from 820 (more armour, which the owner asked for). The Aegis-Vrax games do not depend on the Shardborn's numbers, so SHB-6's hash (2929092244) holds through these. Final state (commit `1cc061e` on `owner-round5`; seeds 1-8 on `exp/r5` with the same play), measured 2026-12-07, every mark:

| Mark | Run | Measured | Mark |
|---|---|---|---|
| SHB-34, CI series (seeds 1-2, 36 games) | 47716774572 | Aegis 6 - Vrax 5, 1 undecided; Aegis 6 - Shardborn 6; Vrax 6 - Shardborn 6. Totals: Aegis 12 of 23 (52%), Vrax 11 of 23 (48%), Shardborn 12 of 24 (50%) | each pairing at most 75%, each faction at most 60% |
| SHB-34, seeds 1-8 (144 games) | 47716096707 | Aegis 22 - Vrax 21, 5 undecided; Aegis 21 - Shardborn 25, 2 undecided; Vrax 18 - Shardborn 29, 1 undecided. Totals: Aegis 43 of 89 (48%), Vrax 39 of 86 (45%), Shardborn 54 of 93 (58%) | the same |
| SHB-35, SHB-21 series (seeds 1-2) | 47716771070 | against Aegis 6 of 12 (50%), against Vrax 6 of 12 (50%) | at least 35% each |
| SHB-35, seeds 1-8 | 47716096707 | against Aegis 25 of 46 (54%), against Vrax 29 of 47 (62%) | at least 35% each |
| SHB-28, SHB-21 series | 47716771070 | a Choir in 21 of the 21 games running at minute 10; 50 Choirs trained in 24 games (about two a game; before round 5 one per three Geodes, with no cap) | at least half |
| SHB-36 | 47716760406 (all checks green) | Raider 21, Balanced 19, Doomsday 7 of 32 (against the Aegis opponent 28 of 48, the Vrax one 19 of 48) | 16, 7, 6 |
| SHB-37 | 47716764257 | without Menders 12 / 16 / 14, with them 6 / 15 / 16 of 16 | 8 / 14 / 14, 3 / 14 / 14 |
| SHB-38 | 47716767465 | Raider's first waves 1.3 to 2.3 min, 23 of 23 early waves at the economy (a Shardborn Balanced 18 of 21), won 2 of 8. Doomsday's Vault at about 2.3 min against Balanced's 7.4 to 8.6 or never, tech share 0.751 against 0.657, at least 32 Shardlings trained in every game, struck in 6 games, Doomsday 6 - Balanced 2 | as SHB-38 |

The steamroll check that its opponent attacks in every game lasting 15 minutes (HAR-5) now asks only that it launched whenever it was ready to: a game in which its launch condition never held is left out. On seed 7 a Shardborn Raider raided the Aegis opponent so hard that its army peaked at 11 964 credits, under the 14 000 it launches at, and it lost at 15.8 minutes (run 47707657363); on seed 3 its army passed that size only while threatened, which holds a wave back (run 47714513259). No mark changed.

## Presentation feedback (2026-12-06)

- **SHB-39**: A Monolith's or Heartstone's death is a moment of its own (owner, 2026-12-06: "Monolith and heartstone death should be more dramatic"). Every other Shardborn death bursts at once as before (SHB-19); one run over (BAL-2, BAL-10) still bursts small and crunches.
  - Three.js view: for half a second (`COLOSSUS_CRACK_MS`) the body cracks with light: it shudders harder and glows brighter, its inner light flaring through the facets in teal, violet, white and the team colour, rays leaking from the cracks, a core swelling and a light climbing. Then it shatters: a white flash, a teal blast that lingers in violet, shockwave rings (the Monolith two, the Heartstone four), a low wall of light along the ground, large crystal shards in its colours and the team colour thrown out on arcs to tumble, land and lie still a few seconds before they shrink away, glitter drifting down, new crystal glinting and the ground glowing where it stood, and more and larger pooled debris than any other crystal death, lying longer. The Monolith's three crown blades fly off and topple. The Monolith's shatter is drawn at about 60% of the Heartstone's (owner, 2026-12-06, round 5: "monolith explosion could be smaller"): its flash, blast, light, rings, wall of light, glitter and glowing ground are smaller, its flash shorter (about 0.2 s against 0.3 s), its shards fewer (14 on High against 34) and no longer than 0.55 tiles, and its shake lighter, yet it stays larger than any ordinary crystal death. The Heartstone's is the biggest: more and larger shards, a slow pulse of light rolling outward, and a crystal stump glowing where it fell for about seven seconds before it sinks. The Shatter's shard patch (SHB-11) shows as the field it forms. The camera shakes mildly, only when the death is on screen. No smoke or fire; particles, shards and debris stay within their pools and caps (R3D-13, R3D-27, R3D-29).
  - Classic view: the same build-up (a swelling teal glow with a white core and flickering facets), then a voxel shatter bigger and longer than any other death: a flash, two rings (the Heartstone a third, slow one), at least 16 crystal cubes (the Heartstone at least 38) that fly, land and lie about two seconds before they fade, glitter, a glowing patch, and for the Heartstone a crystal stump. The Monolith's is drawn at about 60% of the Heartstone's scale, with a shorter flash and a lighter shake (round 5).
  - Sound: the crystal `colossus` shatter, used only for these two kinds: a bowed glass swelling and rising through the crack, then, as it bursts, a deeper and longer shatter than the crystal `bigboom`. The loudness marks hold (AUD-7, AUD-9, AUD-12, SHB-32).

## Owner's round 6 (2026-12-12)

Issue #227. The owner: "rework shardborn music so that it is more in line with main theme, the chimes are annoying. Shardborn units dying dropping shards only with geode, monolith and heartstone. Due to their crystal being the shardling and splinter should be tougher so having more hp balance it so that they are not too op." Shatter's change is SHB-11, above; the artillery buff is BAL-19 and CMB-18, and slower regrowth ECO-4, all of which change Aegis and Vrax games too, so SHB-6's hash is re-recorded.

- **SHB-41**: The Shardling and the Splinter are tougher, now that they leave no shards (SHB-11): the Shardling squad has 120 hit points (was 90) and the Splinter squad 125 (was 95), more than the Aegis Rifleman and Rocketeer (100). To pay for it they cost more: the Shardling 120 (was 110) and the Splinter 250 (was 240); their weapons are unchanged. Measured on faction balance over seeds 1-8 (96 games per faction), before AI-44's round-6 push: at the old costs the Shardborn won 67 of 95 decided games (71%, run 48903429027), past SHB-34's 60%; at hit points 105 and 110 they won 57% (48904797922), and at costs 130 and 280 56% (48904809513). With the push (AI-44, round 6) the AI's income rose and the Shardborn fell to 33% at 130 and 280 (Aegis 62%, run 48916854380). At 120 and 260 they won 38% (48917590411); at 120 and 260 with the Shardborn AI keeping its Root Spire expansion instead of the push (AI-44 amended), 44%, with Aegis 56% and Vrax 50% (48917593692), but only 4 of 12 against Aegis in the SHB-21 series (SHB-35 wants 35%). With the Splinter at 250 they win 44% with Aegis 53% and Vrax 53% (48918870973), 23 of 48 against Aegis, and 5 of 12 against Aegis and 7 of 12 against Vrax in the SHB-21 series (48918867740). That is the game. Tried: 115 and 260, 115 and 250 (4 of 12 against Aegis each).
- **SHB-42**: The Shardborn sound sits with the main score (round 6: "the chimes are annoying").
  - Theme (amends SHB-33): the Shardborn theme is a variation of the main score, not a separate drone. Its motif is a slow pad line built on the main score's chord loop (`CHORD_ROOTS`, A minor pentatonic), one note per bar on each chord's root or fifth, in the same register as the main score's pad (at most 600 Hz; at most 300 Hz since SHB-43). The pad's filter is gentle (resonance Q at most 1.5), so it reads warm rather than glassy, and the low pulse is quiet under the bass. AUD-14's rules hold.
  - Effects (amends SHB-32): the crystal palette is soft and low. No partial of any crystal recipe, acknowledgement or building cue is above 1.6 kHz; no crystal partial starts faster than 0.015 s; no ring lasts more than 1.2 s. A Shardborn acknowledgement is one soft glass tone (a ring of whole-number partials), with no struck interval and no octave ping over it. The building-finished cue is one soft low tone. The loudness rules hold (AUD-7, AUD-9, AUD-12).

## Owner's round 7 (2026-12-12)

The owner: "Shardborn music horns or whatever is a bit annoying change that or make it lower pitch or reduce the volume." The "horn" was the theme's pad line: a swell at 440 to 523 Hz with an octave partial over it, rising out of the score every eight bars.

- **SHB-45**: Every Shardborn unit whose shot is drawn as a beam charges before it fires, as the Monolith's blades do (owner, round 7: "for shardborn laser or energy beam units there should be a small charging glow animation like in the monolith"): in the moments before each shot a small glow in the beam's colour gathers and brightens at its muzzle, then vanishes as the shot's flash and beam leave it. It is sized to the unit, smaller than the Monolith's for smaller units. The units: the Flicker (about 0.15 s, its glow the smallest, so it never runs into its next shot), the Facetguard (about 0.26 s), the Geode (about 0.28 s), the Lens Array (about 0.32 s, its lens filling with light; a held laser charges only as its beam starts, not while it holds it) and the Monolith (0.38 s, unchanged). The Heartstone hurls glowing crystals, not a beam, so it does not charge. Drawing only: the simulation's shots and damage are unchanged, and the beam is drawn that much after the shot event. In the 3D view the glow gathers at the model's muzzle (`RigDef.charge`, `chargeSize`, `chargeLength`); in the classic view a small glow swells at the unit's muzzle point for the same time before the flash and beam (`SHB_CHARGE_2D`), the Monolith's included.
- **SHB-44**: The Choir regrows 4 hit points a second (owner, round 7: "Choir has slightly faster repair speed like 4/s"; it was 4 until round 5 cut it to 2). Its reach, boost and escort are unchanged (SHB-15). (Since round 10 this is said of the Monolith, SHB-47, and the escort is retired, SHB-48.)
- **SHB-43**: The Shardborn theme is low and quiet (amends SHB-42's register). Its pad line sits in the main score's own pad register, at most 300 Hz (A3 to C4, an octave below round 6), with no octave partial (`MUSIC_PARTIALS.aura` is `[1]`), swells in over nearly half of each note, and peaks below the main score's pad. The low pulse is quieter too. SHB-33's and SHB-42's other rules hold.

### Round 6 measurements (2026-12-12, commit `67ec7f6`)

Sharded Balance runs report tallies only; their pass marks were checked by hand from the summed lines.

| Mark | Run | Measured | Mark |
|---|---|---|---|
| SHB-34, CI series (seeds 1-2, 36 games) | CI 48920944931 | Aegis 6 - Vrax 6; Aegis 7 - Shardborn 5; Vrax 5 - Shardborn 7. Totals: Aegis 13 of 24 (54%), Vrax 11 of 24 (46%), Shardborn 12 of 24 (50%) | each pairing at most 75%, each faction at most 60% |
| SHB-34, seeds 1-8 (144 games) | 48918870973 (same code) | Aegis 26 - Vrax 22; Aegis 25 - Shardborn 23; Vrax 29 - Shardborn 19, 0 undecided. Totals: Aegis 51 of 96 (53%), Vrax 51 of 96 (53%), Shardborn 42 of 96 (44%) | the same |
| SHB-35, SHB-21 series (seeds 1-2) | 48920950939 | against Aegis 5 of 12 (42%), against Vrax 7 of 12 (58%) | at least 35% each |
| SHB-35, seeds 1-8 | 48918870973 | against Aegis 23 of 48 (48%), against Vrax 19 of 48 (40%) | at least 35% each |
| SHB-23 to SHB-28, SHB-21 series | 48920950939 | three Root Spires at minute 12 in 14 of 18 games; Heartstone in 18 of 18; a Choir by minute 10 in 20 of 20; 57% of lens shots focused; 12.7 linked allies; haulers at minute 5 median 9 against 9 | as each |
| SHB-36 | 48920941000 (all checks green) | Raider 20, Balanced 19, Doomsday 12 of 32 | 16, 7, 6 |
| SHB-37 | 48920944261 | without Menders 11 / 16 / 16, with them 6 / 16 / 16 of 16 | 8 / 14 / 14, 3 / 14 / 14 |
| SHB-38 | 48920947396 | Raider's first waves 1.3 to 2.1 min, 30 of 30 early waves at the economy (a Shardborn Balanced 22 of 24), won 2 of 6 decided. Doomsday's Vault at about 2.3 min against Balanced's 6.6 to 7.0, tech share 0.762 against 0.763 (mark amended above), Doomsday 6 - Balanced 2 | as SHB-38 |
| AI-25 (Aegis and Vrax, CI) | CI 48920944931 | Raider 22, Balanced 22, Doomsday 20 of 32 | 12, 13, 2 |
| AI-19 (CI, sixteen games) | CI 48920944931 | mean share 0.126, 13 of 16 above 0.08 | mean above 0.12, two thirds above 0.08 |

The Shardborn's share went from 58% (round 5) to 71% with the new hit points at the old costs, and to 33% once the AI pushed its expansions (AI-44) with the Shardling at 130 and the Splinter at 280; SHB-41 lists the steps. At 120 and 250, expanding by Root Spires rather than the push, they hold every mark above.
