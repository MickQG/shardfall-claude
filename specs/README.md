# Specs

Requirements live here, one file per area. Format: a bullet `- **ID**: text` (ID = `AREA-N`). IDs are unique across all files: a new file continues an area's numbering, never restarts it. Tests cite the ID in their name, e.g. `it('SIM-1: …')`.

| File | Area | Milestone |
|---|---|---|
| `001-foundation.md` | Scaffold, CI, deploy, traceability, determinism | 1 |
| `002-sim-core.md` | Map, units, movement, pathfinding, camera | 2 |
| `003-control-fog.md` | Selection, commands, fog of war | 3 |
| `004-economy.md` | Harvest, power, production, tech tree | 4 |
| `005-combat.md` | Combat, rosters, factions | 5 |
| `006-ai.md` | AI opponent and harness | 6 |
| `007-polish.md` | Visuals, audio, superweapons | 7 |
| `008-controls-and-cursors.md` | Select-all-combat key, rally line, cursors, F attack-move | 8 |
| `009-visual-upgrade.md` | Construction, damage, facing, terrain, effects, polish | 9 |
| `010-voxel-art.md` | Procedural voxel sprite engine; unit and building models | 10 |
| `011-desktop.md` | Desktop app (Electron shell around the same build) | 11 |
| `012-ux-fixes.md` | Bug and UX fixes: production routing, selection, orders, camera, feedback, superweapon countdown, order acknowledgement | 12 |
| `013-unit-info.md` | Main-menu unit sheet with 3D models | 13 |
| `014-score.md` | Post-game score screen | 14 |
| `015-squads-veterancy.md` | Light infantry squads and veterancy | 15 |
| `016-gfx-next.md` | Showcase scenario and frame-time readout (from the 2D mockup) | 16 |
| `017-render3d.md` | Real-time 3D renderer slice (three.js) | 17 |
| `018-performance-security.md` | Frame-rate headroom; web, desktop and CI security | 18 |
| `019-main-menu.md` | Modern main menu: modes rail, map thumbnails, settings, multiplayer | 19 |
| `020-multiplayer.md` | Online one-versus-one matches: rooms, lockstep, desync detection, disconnects, security | 20 |
| `021-infantry-balance.md` | Crushing (heroes crush vehicles), infantry damage, slower heroes, straight shells, elite shots, AI crushing | 21 |
| `022-aim-and-models.md` | Shots leave along the barrel; no clipping between moving parts or into the ground | 22 |
| `023-ai-personalities.md` | AI personalities (Raider, Balanced, Doomsday); match-length script | 23 |
| `024-map-generator.md` | Seeded map generator, Generated map card, replay a seed | 24 |
| `025-front-end-hud.md` | Front-end and HUD: menu faction scene, wordmark, faction skins, model build icons, How to play, sound settings | 25 |
| `026-audio.md` | Synthesized audio: layered combat sounds, unit acknowledgement sounds, movement, ambience and UI sounds, positional mix, adaptive music, faction themes, stingers | 26 |
| `027-fly-in.md` | Camera fly-in at match start: hold game time, skip in single-player, fixed online, fog, reduced motion | 27 |
| `028-world.md` | World detail: model surface detail, terrain, horizon, GPU particles, debris, zoom-linked tilt, harvester, Hammer and Scout Buggy models | 28 |
| `029-unit-restyle.md` | Unit restyle: Aegis vehicles as grounded science fiction (Shard Hauler, Bulwark Tank, Hammer Artillery), hopper tip and refinery trough; the Brute with real joints and a claw blow; parts never come apart; triangle limits | 29 |
| `030-ai-against-steamroll.md` | The AI against a steamroll (one massed, mixed army around crushers): the harness steamroll opponent, the standing scout, production first, no feeding of losing waves, squads scatter from crushers, the pass mark, waves that vary their approach, strike groups at the economy; the tank-spam opponent, two standing scouts, Brutes that stop chasing kiting tanks | 30 |
| `031-glare-skimmer.md` | The Glare Skimmer: a Vrax hover tank with a long-range lance against armour, the `lance` damage type, fire on the move apart from crushing, its model, beam, sounds and AI use | 31 |
| `032-field-mender.md` | Field Mender (retired in round 8 by spec 038): an Aegis repair vehicle that carried one infantry squad | 32 |
| `033-ai-retreat-and-cohesion.md` | The AI judges strength fairly, retreats to friendly strength (fighting retreat when it cannot outrun), regroups, refuses harassers' bait, holds an army ball and a concave, keeps the ideal haulers per field and crawls to new fields; Crossroads redrawn around one massive centre field and three lanes; value-traded, kite and overwhelm harness scenarios | 33 |
| `034-walkers.md` | Walkers: the Aegis Sentinel and the Vrax Thresher, tier 3 legged anti-armour crushers built in any number after the lab; the `rail` damage type, walker crushing, balance targets against a pre-tech army, AI use, models, rail shot, death and sounds | 34 |
| `035-shardborn.md` | The Shardborn, a third faction: identity, the four mechanics (Resonance, Rooted economy, Refraction, Shatter), the draft roster, milestones and pass marks; milestone 0: roster data, 3D models, crystal material, mockup page | 35 |
| `036-heavy-infantry.md` | Heavy infantry: the Aegis Bastion, Vrax Carapace and Shardborn Facetguard, tier 3 squads of two that tanks and walkers cannot crush, tank-stoppers with range 7; AI use, models, sounds, unit sheet and balance | 36 |
| `037-locked-60.md` | A steady 60 fps on the owner's Intel-graphics laptop: frozen static model parts, nothing static recomposed, fewer draw calls (pooled ground marks, larger scatter chunks, warm-up stand-ins hidden), sound starts spread over frames; PERF-2 lowers sharpness as soon as frames miss 60; vehicles drive without rocking on uneven frames; a steady menu orbit | 37 |
| `038-hornet.md` | The Hornet, a fast Aegis rocket tank that fires on the move, replacing the Field Mender; Motor Pool repair drones | 38 |
| `039-round-10.md` | Owner's round 10: Hornet 1100 and 6 s reload, Skimmer 1000, drone reach 2.5; units leave buildings alone unless attack-moving; the Choir a fast laser UFO, the Monolith takes its aura; calm squads, previews as in a match; the AI commits to defence; Raider harasses with fast attackers | 39 |
| `040-round-11.md` | Owner's round 11: Choir 1100 with the Hornet's damage per second, countered by the Hornet, no beak; defences hit air; walkers crush all infantry; larger, closer infantry figures; the AI chases raiders away | 40 |
| `041-round-12.md` | Owner's round 12: Hornet range 7, Choir range 7.5; the Hornet-against-Choir numbers | 41 |
| `042-round-13.md` | Owner's round 13: buildings see 3 tiles further; one unit order for sidebar and sheet; units fire at what they counter; Ctrl + right-click fires at the ground; Ctrl + C stops, Ctrl + X scatters; the Armoured Buggy; the Vrax rebalanced for counter targeting | 42 |
| `043-round-14.md` | Owner's round 14: buildings have half again the hit points; the Armoured Buggy fires on the move; walkers fire over buildings; heroes 9000 hit points for 4000; the Monolith 1500 | 43 |

Umbrella spec: GitHub issue #1.
