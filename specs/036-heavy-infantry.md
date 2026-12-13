# 036 Heavy infantry (milestone 36)

Once walkers (spec 034) and tanks rule the late game, a squad on foot has no answer to them but to scatter (AI-24). Each faction gains **heavy infantry**: a tier 3 squad of two in powered or grown armour, trained at the barracks once the lab stands, that tanks and walkers cannot crush and whose long-range weapon stops armour. The owner asked for "a tier 3 uncrushable heavy infantry that shoots range, one for each faction" (round 7, 2026-12-12) and chose: tank-stoppers (strong against armour, middling against infantry), the AI builds them too, and "the heavy infantry should be faster". The stats are a first draft, to be tuned in the battle harness and the Balance workflow. The network version goes up by one (16), since the simulation gains three units and a crush rule.

- **HVY-1**: Each faction has one heavy infantry unit, its own AI role and unit role `heavyinf`:
  - the Aegis **Bastion**, a power-armoured pair with gauss rifles (drawn from round 8 as chrome battle robots with blaster arms, HVY-5): trained at the Garrison once a Tech Lab stands; 360 hit points, speed 32, cost 450, build time 300 ticks, vision 8; `rail` (WLK-3) 34 damage every 30 ticks;
  - the Vrax **Carapace**, a chitin-plated pair hurling large blobs of acid: trained at the Spawn Nest once an Evolution Chamber stands; 330 hit points, regenerates (2) as every Vrax unit does, speed 36, cost 430, build time 300 ticks, vision 8; `rocket` 30 damage every 28 ticks, with a flight time of 6 ticks;
  - the Shardborn **Facetguard**, a crystal-clad pair with crystal lances: trained at the Facet Garden once a Resonance Vault stands; resonant (SHB-9) like every Shardborn unit, too small to shatter (SHB-11); 340 hit points, speed 33, cost 460, build time 300 ticks, vision 8; `rail` 34 damage every 30 ticks.

  Each is tier 3 (it needs the faction's lab), a squad of two (SQD-1: its damage falls as its figures fall), heavy armour, range 7, ground only (it cannot hit aircraft), not a hero, a walker or a crusher. Each is faster than its faction's rifle and anti-armour infantry squads (the Vrax Skitterer, a raider, stays the faster). The AI's basic infantry (its kit's barracks, the steamroll opponent's rifle squad) is still the Rifleman, Skitterer and Shardling. As a squad it is no vehicle: a Field Mender does not repair it and does not carry it (SQD-5, AI-29). In every unit list it comes before its faction's walker (WLK-14).
- **HVY-2**: Heavy infantry cannot be crushed by tanks or walkers: a tank or walker driving into it neither flattens it nor holds its ground against it; the two push apart as two ordinary units do (SIM-9), and the heavy infantry may be shoved aside. A hero still crushes it, as it crushes every ground unit but another hero (BAL-10). This amends BAL-1 (crushers flatten infantry squads) and WLK-4 (walkers crush every smaller ground unit). The AI's crush orders (BAL-5) do not send a crusher at heavy infantry it cannot crush.
- **HVY-3**: Heavy infantry is a tank-stopper: its weapon does at least 140% to heavy armour and at most 60% to light armour (`rail`: 140% and 60%; `rocket`: 150% and 45%), and with 330 or more hit points a squad it is tougher than any tier 1 or tier 2 infantry squad of any faction.
- **HVY-4**: The AI trains heavy infantry. Once its lab stands, its barracks keeps about an eighth (12%) of its army's value in heavy infantry, a fifth (20%) when crushers (tanks, walkers and heroes) are at least 30% of the armed enemy units it has seen in the last two minutes. The share is of the credits' worth of its armed units, alive and queued (haulers and support units, the Shardborn Choir, apart), as for walkers (WLK-7); heavy infantry that is due comes ahead of the barracks' usual mix (its hero, standing scout, rifle floor and artillery floor still come first, and so does artillery the mix wants while artillery is under a fifth of its army's value), and only once it has at least three rifle or anti-armour squads (alive and queued), so it never starves the cheap squads. Its squads scatter from a crusher (AI-24) only when that crusher can crush them: heavy infantry holds its ground before tanks and walkers. Every difficulty and personality, each faction; the steamroll opponent (HAR-5) trains none. An AI rule, `heavies` (default on), turns heavy infantry training off for measurement (HAR-6).
- **HVY-5**: Each heavy infantry unit has its own look and sound: an original 3D model in its faction's style (the Bastion a chrome battle robot (owner, round 8, issue #233: "basion model could be modified slightly to look like battlestar galactica original cylons and have lasers or rail gun shots coming out of their arms"; it was grounded science-fiction power armour, spec 029): an original design in the style of classic science-fiction robots, polished chrome with team-coloured chest plate, shoulder caps and knee guards, a tall rounded helmet with a fin along its crown and a dark visor slot in which a red eye sweeps from side to side, a ribbed waist, and both forearms held forward as blasters ending in red emitters, in both views; the Carapace in chitin, the Facetguard in crystal, SHB-4), drawn as a squad of two that is clearly bulkier than the faction's rifle infantry: the Bastion and Carapace as walking figures, the Facetguard as a hovering crystal formation, not a humanoid (owner, round 7: "Facetguard look should be more crystal like and not like humanoids"): a squat faceted crystal core floating low over a soft glow, crystal plates guarding its front and slowly swaying about it, and a short crystal lance jutting forward from a pink heart, firing from its point after a small charging glow (SHB-45); owner, round 7 (second pass: "Remove faceguard tail, make the crystal colour darker also the cannon length shorter"): nothing trails out behind it (the dark crystal that jutted back off its core, read as a tail, is gone, and the crystals at its back grow up against its flanks), its crystal is dark violet and dark teal rather than pale (team-coloured facets stay bright), and its lance is about 60% of its first length, in both views; a classic-view voxel model; its own acknowledgement sound (AUD-7); and a movement sound (AUD-8): heavy footfalls in the movement class of walkers and heroes or a class of its own for the Bastion and Carapace, the Shardborn's low hover hum for the floating Facetguard (SHB-32). Its shots have a look of their own in its faction's style (the Bastion red laser bolts with a white-hot core, from its two forearm blasters in turn (owner, round 8; it was a gauss rail; drawing only, its rail damage is unchanged); the Carapace a large, glowing green acid blob, emerald rather than the lime of every other Vrax acid so it reads apart from them (owner, round 8: "carapace shot should be slightly different colour to distinguish it"), far bigger than the Spitter's spit, flying on a gentle arc from a green muzzle flash and splattering green where it lands, in both views (owner, round 7: "carapace shot should look like a large green acid blob"; it was acid spines); the Facetguard the Shardborn's pink beam, SHB-19).
- **HVY-6**: The unit sheet (INF-1 to INF-4) shows heavy infantry like every unit, and says that it cannot be crushed by tanks or walkers.
- **HVY-7**: Balance: with heavy infantry in the game the Shardborn pass marks SHB-34, SHB-35, SHB-36, SHB-37 and SHB-38, the Hard AI against the steamroll (AI-25), the faction balance between the Aegis and Vrax (ROS-4) and the AI's artillery against infantry (AI-19) still hold. Measured below.

## Round 7 measurements (2026-12-12, commit `070a212`, starting values unchanged)

Sharded Balance runs report tallies only; their pass marks were checked by hand from the summed lines.

| Mark | Run | Measured | Mark |
|---|---|---|---|
| SHB-34, ROS-4, seeds 1-8 (144 games) | 48966006590 | Aegis 22 - Vrax 26; Aegis 23 - Shardborn 24, 1 undecided; Vrax 24 - Shardborn 24. Totals: Aegis 45 of 95 (47%), Vrax 50 of 96 (52%), Shardborn 48 of 95 (51%) | each pairing at most 75%, each faction at most 60% |
| SHB-35, SHB-21 series | 48966013942 | against Aegis 6 of 12, against Vrax 6 of 12; three Root Spires at minute 12 in 11 of 16 | at least 35% each; half |
| AI-25 | 48966018442 | Raider 25, Balanced 22, Doomsday 22 of 32 | 12, 13, 2 |
| SHB-36 | 48966578582 | Raider 21, Balanced 20, Doomsday 13 of 32 | 16, 7, 6 |
| SHB-37 | 48966684478 | without Menders 11 / 16 / 16, with them 6 / 16 / 16 of 16 | 8 / 14 / 14, 3 / 14 / 14 |
| SHB-38 | 48966670036 | Raider's first waves 1.3 to 2.1 min, all early waves at the economy; Doomsday 4 - Balanced 4, tech share 0.837 | as SHB-38 |
| AI-19 | 48966034420 | mean share 0.127, 13 of 16 above 0.08 | above 0.12, two thirds above 0.08 |
| AI-32 | 48966038625 | without Menders 13 / 13 / 16 of 16, with them 12 / 16 / 16 | |

Every mark held at the starting values, so none were changed.

### Re-measured after the owner's later round-7 changes (2026-12-12)

The Choir back to 4 hit points a second (SHB-44) and the heroes' cannons firing blast (HERO-11), commit `ee953e8`; then the Bulwark Tank back to range 6 (BAL-18), commit `6899dd4`. No numbers were tuned.

| Mark | `ee953e8` | `6899dd4` | Mark |
|---|---|---|---|
| SHB-34, ROS-4, seeds 1-8 (144 games) | 48968909290: Aegis 42 of 95 (44%), Vrax 47 of 96 (49%), Shardborn 54 of 95 (57%); Aegis 22 - Vrax 26, Aegis 20 - Shardborn 27, Vrax 21 - Shardborn 27 | 48971157718: Aegis 47 of 95 (49%), Vrax 42 of 96 (44%), Shardborn 54 of 95 (57%); Aegis 27 - Vrax 21, Aegis 20 - Shardborn 27, Vrax 21 - Shardborn 27 | each faction at most 60%, each pairing at most 75% |
| SHB-35, SHB-21 series | 48968913228: against Aegis 6 of 11, against Vrax 6 of 12; Root Spires 12 of 15 | 48971167552: against Aegis 7 of 12, against Vrax 6 of 12; Root Spires 15 of 18 | at least 35% each; half |
| SHB-36 | 48968916596: Raider 21, Balanced 18, Doomsday 14 of 32 | — | 16, 7, 6 |
| SHB-37 | 48968923539: without Menders 11 / 16 / 16, with them 6 / 16 / 16 | — | 8 / 14 / 14, 3 / 14 / 14 |
| SHB-38 | 48968920139: first waves 1.3 to 2.1 min, all at the economy; Doomsday 7 - Balanced 1, tech share 0.819 | — | as SHB-38 |
| AI-25 | — | 48971164117: Raider 25, Balanced 23, Doomsday 20 of 32 | 12, 13, 2 |
| AI-32 | — | 48971160471: without Menders 6 / 13 / 14, with them 9 / 15 / 15 of 16 | 1 / 8 / 5, 8 / 8 / 4 |

### Re-measured with the round's last changes (2026-12-13)

The Bulwark Tank at range 5.5 (BAL-18), the Glare Skimmer at range 8 (SKM-1), and the AI's answer to out-ranging harassers (AI-50, AI-51, which HAR-9 needed with those ranges), commit `c94fb3d`. No unit numbers were tuned: a Geode at 600 hit points was tried and dropped, since with AI-50 and AI-51 the Geode at 640 holds SHB-34.

| Mark | Measured | Mark |
|---|---|---|
| SHB-34, ROS-4, seeds 1-8 | 49099453353: Aegis 41 of 95 (43%), Vrax 46 of 94 (49%), Shardborn 55 of 95 (58%); Aegis 20 - Vrax 27, Aegis 21 - Shardborn 27, Vrax 19 - Shardborn 28 | each faction at most 60%, each pairing at most 75% |
| SHB-35 | 49099457028: against Aegis 5 of 12, against Vrax 5 of 12 | at least 35% each |
| SHB-36 | 49100915726: Raider 23, Balanced 23, Doomsday 15 of 32 | 16, 7, 6 |
| SHB-37 | 49100918584: without Menders 6 / 15 / 16, with them 2 / 16 / 16 | 4 / 14 / 14, 0 / 14 / 14 (Raider lowered, see SHB-37) |
| SHB-38 | 49100921812: Doomsday 7 - Balanced 1, tech share 0.828 against 0.760; Raider 3 - 3 | as SHB-38 |
| AI-25 | 49100906503: Raider 21, Balanced 21, Doomsday 21 of 32 | 12, 13, 2 |
| AI-32 | 49100903143: without Menders 11 / 14 / 15, with them 12 / 12 / 16 of 16 | 1 / 8 / 5, 8 / 8 / 4 |
| AI-15 | CI 49100906084 and 49100911908: Doomsday 8 - Balanced 0, strikes in 1 game, every game won (AI-15's strike mark amended) | as AI-15 |

