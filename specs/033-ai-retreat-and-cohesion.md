# 033 The AI retreats, regroups, holds a concave and crawls to fields (milestone 33)

Agreed with the owner in a design session on 2026-11-21. Players beat the AI by making it throw units away. Its waves die in place against a stronger army. Its units chase Glare Skimmers and kiting Bulwark Tanks one by one. Its army strings out instead of fighting as one body. And its economy stops at its home fields, which on the old Crossroads left the big centre field to the player.

This milestone teaches the AI four things: to judge when it is beaten and fall back to friendly strength, to stay together and refuse bait from harassers, to meet enemies in a concave, and to build toward new shard fields. Crossroads is redrawn around one massive centre field reached by three lanes.

Some rules stay as they are:
- Unit stats and the crush rule are unchanged.
- Difficulty still changes only reaction time, orders per decision and shard bonus (AI-10). Every rule below applies the same at every difficulty and to every personality, except where a rule says otherwise.
- The Watchpost is out of scope (backlog issue #204).

The numbers below are a first draft. CI tunes them on the Balance workflow (GitHub runners), and the measured figures are written back here.

Terms used below (see GLOSSARY.md): Staging point, Wave, Standing army, Strike group (the code's old "hit squad"), Harasser, Proven harasser, Army ball, Concave, Retreat, Fighting retreat, Regroup.

## Judging strength

- **AI-35**: The AI's strength estimate is fairer.
  - A unit's power is its cost scaled by its health as a share of its **real** maximum health. That maximum includes veterancy, so a ranked unit counts for more than a fresh one: each rank adds 10% to both its health and its damage (VET-2), so at full health it counts for its cost times (1 + 0.1 × rank) squared.
  - The enemy force near a group counts only enemy units seen in the last 10 game seconds (200 ticks), plus defence buildings at 1.5× their cost. The longer memory still feeds the attack decision and intel.
- **AI-36**: An AI group is **overwhelmed** when the enemy power within 11 tiles of its centre is at least 1.5× its own power. Its own defence buildings within that radius count on its side.
  - The test applies to waves and strike groups (amending AI-8 and AI-23), to standing units answering an attack (amending AI-34), and to the army pulled home by base defence (amending AI-7).
  - An overwhelmed group retreats (AI-37) instead of fighting on. Base defence that is not overwhelmed still attacks as before.
  - Doomsday keeps its exemption while a charged superweapon strike is under way.
  - Amended in round 10 by AI-54 (spec 039): within 16 tiles of its buildings the base defence (AI-7), its standing units answering an attack (AI-34) and a wave beaten there never retreat for being overwhelmed; the test still holds away from the base.

## Retreat and regroup

- **AI-37**: A retreat goes to the **nearest friendly strength**, chosen in this order:
  1. the staging point, when reinforcements or support units (the Shardborn Choir) are gathering there;
  2. the nearest own defence buildings;
  3. the base.

  How the army moves depends on whether it can outrun the enemy. It can outrun them when its slowest unit is faster than the fastest enemy unit chasing it.
  - **It can outrun them**: every unit runs to the fallback point at full speed with a plain move.
  - **It can't**: the whole army makes a **fighting retreat** together. It falls back in hops of about 3 tiles. Between hops it turns into its concave (AI-42) and fires for about one second. It stops once it reaches friendly strength, or once no enemy has been within its reach + 2 tiles for 3 seconds.
  - **Its support units** (the Shardborn Choir; the Field Mender until round 8, HRN-7) within 12 tiles of the group go back with it, to its fallback point (SHB-28).
- **AI-38**: A retreated army **regroups** at its fallback point, and the 1200-tick cooldown after a beaten wave is removed.
  - The retreated units and new reinforcements gather there as one army.
  - The next wave launches only when the normal attack test (AI-11 / AI-23) passes against an estimate no lower than the enemy strength that beat the last wave. That memory fades as the AI's intel ages.
- **AI-47**: **Melee units run.** Requested by the owner on 2026-12-04: Vrax melee units faced with overwhelming force danced in front of the enemy and were cut down. A melee unit is one whose weapon reaches under 2 tiles (INF-2): Skitterers, Stalkers and Brutes.
  - In an overwhelmed group (AI-36), or any other group that retreats (AI-37, AI-40, AI-45), the melee units never make a fighting retreat. They cannot hit anything from a concave, so holding one only keeps them under fire. They run to the fallback point at full speed with a plain move, whether or not they can outrun the enemy, and regroup there (AI-38).
  - They leave any concave they were holding when the retreat starts. Otherwise its slot orders would send them back toward the enemy until it lapsed. This was the main cause of the dance: a wave that turned while in its concave was attack-moved back into the enemy for up to 3 seconds and fought where it stood.
  - The rest of the group is judged by AI-37's rule on its own: whether it can outrun the enemy counts its ranged units only.
  - Only melee units in a retreat change. Ranged units keep AI-37's fighting retreat, and the decision to retreat is unchanged, because letting Vrax raids get away cost Aegis games (issue #210). `rules.meleeRun` switches the rule off for measurement.
- **AI-48**: **Runners run clear.** Requested by the owner on 2026-12-04: ranged units that can outrun an overwhelming enemy should get away; those that cannot should fight to do damage as they go.
  - The choice is AI-37's: units that can outrun the enemy run with a plain move, and units that cannot make a fighting retreat, holding their concave and firing between hops.
  - Units that run now leave any concave they were holding, as melee units do (AI-47). Before, its slot orders kept sending running units back toward the enemy until it lapsed, so a wave that could outrun the enemy still died in front of it. This covers runs onto cover from proven harassers (AI-45) as well.
  - A fighting retreat keeps its concave. `rules.runClear` switches the rule off for measurement.

## Harassment

- **AI-39**: An enemy group within 12 tiles of an AI army is a **harasser** when it is weaker than that army, and either of these holds:
  - it out-ranges the units that make up most of that army's power (its longest gun reaches at least 1.5 tiles farther than theirs: one tile is no harassment);
  - it is faster than them and moved away from them while firing in the last 3 seconds (kiting).

  Anything else is a real fight, judged by AI-36.
- **AI-40**: Under harassment the AI never sends single units chasing.
  - **Chasing**: it chases only when its units that can **catch or reach** the harassers (as fast as the harassers' fastest, or with at least their longest range) have at least 1.5× the harassers' power. Only those units chase.
  - **Otherwise, if it is a standing army or a gathering army**: it tightens into its army ball or concave and advances **as one body** toward the harassers. It goes no further than 8 tiles from where it stood (`HARASS_LEASH`). Against proven harassers near its defences it takes cover instead (AI-45).
  - **Otherwise, if it is a wave**: it keeps advancing toward its target as one body.
  - **Falling back**: if the harassers are not pushed off within 10 seconds and the army is still losing value, it falls back out of their range onto friendly strength (AI-37).
  - This replaces AI-30's Brute-only rule; its `noChase` rule is retired in favour of this one.

## Harassment discipline (issue #210)

The first version of this discipline was taken out of milestone 33 because it tilted equal-AI games toward Vrax (issue #210). These two rules bring back the part that the HAR-9 and HAR-10 pass marks need, each scoped to the situation it fixes. Both stay switchable for measurement (`rules.harassCover`, `rules.sightRatio`). Left out, because the benches do not need them and each cost Aegis games: the constant gather at the staging point, a leash on single chasers, and judging a kiting unit by its effective speed.

- **AI-45**: **Cover from proven harassers.** Out-ranging alone does not prove harassment: Aegis's main units out-range Vrax's melee units in every fight. A harasser (AI-39) is a **proven harasser** when all of these hold:
  - it is a small group: at most 6 armed units within 12 tiles of the army;
  - the units that make up most of its power fire on the move (Glare Skimmers), or at least half of them **kite on purpose**. A unit kites on purpose when, at 5 or more of the AI's decisions in the last 3 seconds, its own move took it farther from the AI's units while it was firing, from beyond the reach of every one of them. The AI's own units backing off do not count, and nor does a unit moving away while still within their reach.
  - Amended in round 10 by AI-54 and AI-55 (spec 039): within 16 tiles of its buildings nothing runs onto cover as a retreat. The base defence's catchers chase proven harassers that fire at its buildings or haulers up to 16 tiles from them, and the units that cannot catch them move in a body to the cover spot and hold there; a group answering an attack there holds at cover only when it already stands at it.

  Against proven harassers:
  - **It can catch them** (AI-40's chasing test): a standing group chases as AI-40 says. The base defence (AI-7) goes for them with all its units, but no farther than `HARASS_LEASH` tiles from where its army belongs.
  - **It cannot catch them**: the standing army, a group of it answering an attack (AI-34) or the base defence runs at full speed to a spot behind its nearest defence building and holds there in its concave. The spot is far enough behind that a harasser firing at the army from its full reach stands inside the defence's reach (at least 2 tiles behind it). With no defence, or no such spot that is not nearer the harassers than the army, it answers as it would without this rule.
  - **While under cover** its army gathers at that spot instead of the staging point. Once no armed enemy has come within 20 tiles of it for 10 seconds, the cover ends, and for 20 seconds the units sent there are called back to the staging point.
  - It comes after the overwhelm test (AI-36): an overwhelmed group still retreats.
- **AI-46**: **Turning on sight.** A main wave on the move turns back before contact (AI-36, AI-37) when the armed enemy units it sees within 14 tiles of its centre are worth at least 1.5× its power (with its own defences there), and none of them is firing yet. Raids and strike groups (AI-27, AI-31) carry on as before: when they turned on sight too, every turn in equal-AI games was a Vrax raid or strike group getting away, and it cost Aegis games.
- **AI-50**: **Harassers by its defences** (owner's round 7). Whether an enemy group is weaker than an AI army, for AI-39, counts the AI's defences within 11 tiles of the army at 1.5 times their cost, as the overwhelm test does (AI-36). Measured on HAR-9 with the Glare Skimmer at range 8, which out-ranges the Pulse Turret (7): the opening volleys cost the Aegis army about a quarter, after which the four Skimmers were no longer weaker than it, so it fought them in the open and made a fighting retreat under their fire; the bench lost all 4,200 with the Skimmer at 8.5 or 9 and was one volley from that at 8. Counted with its turrets, the army is the stronger, so the Skimmers stay proven harassers and it takes cover (AI-45). Away from its defences nothing changes. `rules.harassDefences` switches it off for measurement.
- **AI-51**: **The leash held** (owner's round 7). An attack-moving or idle unit chases what it fights for as long as it sees it, so the leash on an order's destination (AI-40, AI-45) did not hold: on HAR-9 the whole base defence attack-moved after two worn Skimmers and Riflemen followed one to the map edge, 17 tiles from the army. While it answers harassers (AI-40, AI-45), and for 10 seconds after:
  - its standing units (none out on a wave, raid or strike group) more than `HARASS_LEASH` tiles from where its army belongs (AI-45: its cover, else where it regroups, else its staging point), and not on their way back within that, are called back there with a plain move;
  - so are the units of a retreat that ran (AI-37) more than `HARASS_LEASH` tiles from its fallback point: once there they stand idle, fight back and chase what they fight.
  - It is scoped to answering harassers: the general leash on single chasers left out under issue #210 stays out. `rules.harassRecall` switches it off for measurement.
  - Both rules change how Aegis and Vrax play, so SHB-6's Aegis-against-Vrax state hash is re-recorded (3899629100 to 1225611170); the Balance workflow (HAR-11) is to be re-run with them.

## Proportionate defence (owner's round 5)

- **AI-49**: **A small threat draws a detachment, not the army.** Requested by the owner on 2026-12-06: "Ai should not move all its army against one attacking scout." It amends the base defence (AI-7) and the wave's recall by it (AI-23 c is unchanged: that recall needs a force worth half the army).
  - A threat to the base (the armed enemy units it sees within 16 tiles of its buildings) is **small** when it is at most 3 units costing at most 750 in all (their cost, whatever their health: a worn-down group of Glare Skimmers is no scout, and AI-45 answers it), worth (AI-35) at most a quarter of its own army's power (early on, three raiders are an attack), and the enemy power it has seen lately within 11 tiles of them (AI-35) is no more than 750: a scout, or a small, cheap raiding party, not the head of an army.
  - A small threat is answered by a **detachment**: of its standing units (none out on a wave, raid or strike group) whose weapon can hit one of the threats (air or ground, and a high flyer's limit, SHB-40), the quickest to reach them (distance over speed, ties to the lower id), added until they are worth at least twice the threat. They attack-move to the threats' middle, the order renewed every 40 ticks or when the threats move 5 tiles, as AI-7's is. With no small threat left for 8 seconds the detachment attack-moves back to the staging point.
  - The rest of its standing army stays where it is, and a wave or strike group out carries on: a small threat does not call them home. Like any threat to the base it still counts as an attack for the defences it builds, and holds back its next wave while it lasts (as AI-7 always has). The first version let a small threat leave its next wave free; on Riverbed that sped up early attacks so much that most Medium games ended before minute 6, which AI-18's window needs (run 47713517297).
  - A bigger threat is answered as before: the whole standing army (AI-7), cover from proven harassers (AI-45), or a retreat when overwhelmed (AI-36). Units hit by a small threat still answer as a group (AI-34). The steamroll opponent keeps the old defence (HAR-5).
  - Switchable for measurement (`rules.proportionate`, on). It changes how Aegis and Vrax play, so SHB-6's Aegis-against-Vrax state hash is re-recorded with it (1684311258 to 1489038820, then 945232785 with the cost and army-share tests, then 2929092244 once a small threat holds back the next wave).
  - The first version judged a threat by its health-scaled power alone. On the PR's CI (run 47712618999) that broke two marks: HAR-9's Skimmer bench on seed 2, where the last worn-down Skimmers counted as a small threat and the detachment chased them 13.5 tiles from the army's centre (the limit is 12), and AI-18, where early raids on a home field met a detachment instead of the army, so fields were overrun and Riverbed games ended before minute 6. The cost test and the army share fix both.
  - **Measured** (Balance workflow, 2026-12-07, commit `7f14ae7`, the final rule, the shards' tallies summed): faction balance (ROS-4) on seeds 1-8 Aegis 22 - Vrax 21, 5 undecided (run 47714502532; 19 - 26, 3 undecided without AI-49, run 47708204206), on the CI series 6 - 5, 1 undecided (47714506336); the steamroll series (AI-25) Raider 24, Balanced 20, Doomsday 17 of 32 (47714509847; marks 12, 13, 2); tank spam (AI-32) without Menders 11 / 15 / 15, with them 9 / 15 / 15 of 16 (47714516713); the personality series (AI-14, AI-15) green, Doomsday 5 - Balanced 3, tech share 0.733 against 0.612 (47714520296); the economy series (AI-18, AI-22, ECO-8) green (47714498639); the PR's CI green (47714501139), HAR-9 included. The harassment benches (HAR-9, HAR-10, HAR-12, HAR-13) face 4 or more units, or units costing more than 750, or meet the enemy away from the base, so no small threat arises in them. With the Shardborn its effect is measured in spec 035 (owner's round 5).
  - Amended in round 10 by AI-56 (spec 039): a lone enemy unit of any price firing at one of its buildings or haulers is a threat to the base (the 180-credit floor of AI-7 no longer leaves it to AI-34), answered as a small threat; and AI-23 c's recall now needs a force worth 35% of its army.

## Hauler defence and the right counter (owner's round 9, issue #235)

The owner, round 9: "Ai should chase away units attacking it's harvesters and perpare the right counter." Before this, haulers mining a field more than 16 tiles from the AI's buildings had no defence at all (AI-7 watches only those 16 tiles), a lone cheap raider nearer in was left alone (AI-7 ignores a single unit worth under 180), and the haulers kept mining under fire: AI-18 only avoids fields where it remembers an enemy army.

- **AI-52**: **Raiders on its haulers draw a leashed detachment, and the haulers move away.**
  - **Raiders**: the armed enemy units it sees that can hit ground units and stand within their reach plus 2 tiles (`HAULER_HIT_SLACK`) of one of its haulers that has less health than at its last decision, or within 5 tiles (`HAULER_NEAR_R`) of any of its haulers. The first raiders start a **raid** at the middle of its haulers within 8 tiles (`HAULER_FLEE_R`) of them; while it lasts, armed enemy units within 14 tiles (`GUARD_WATCH`) of that point count as raiders too.
  - **The haulers move away, while threatened only.** Its haulers hit by a raider, or with one within `HAULER_NEAR_R` tiles, unless already on their way to a place at least 10 tiles (`HAULER_SAFE`) from every raider, go to such a place: to harvest at the nearest of its fields with a refinery (AI-18) whose centre is that far, else to the nearest refinery that far, else to its HQ, else straight away from the raiders. The economy gives them no orders meanwhile. Each goes back to work as soon as no armed enemy unit that can hit ground units is within 8 tiles (`HAULER_FLEE_R`) of where it stood or of itself, and after 15 seconds (`HAULER_FLEE_MAX`) at most: back to harvest at the field it worked, when that still has its refinery and no such enemy within 8 tiles of its centre; else the economy sends it where it wants it (AI-18, AI-43). A raider hitting it again sends it away again.
  - *Measured* (owner's round 9): the first version sent away every hauler within 8 tiles of a raider and kept it off the economy until the whole raid was over, and a raid lasts while any armed enemy unit is within 14 tiles of where it began. On the Balance workflow AI-18 failed (Medium against Medium, Balanced) with an Aegis home field empty for all of minutes 5 to 6; distinct haulers on each home field, [Vrax, Aegis]: Crossroads seed 2, Vrax against Aegis, [[7,9],[0,1]]; Highlands seed 2 [[7,3],[1,1]]; Highlands seed 3 [[7,4],[0,0]]. With `haulerGuard` off it passed. With the bounded flight above, the same three games give [[6,4],[5,5]], [[7,3],[7,5]] and [[8,3],[3,6]].
  - **A detachment** of its standing units (none on a wave, raid or strike group, retreating, answering an attack as a group, AI-34, or detached against a small threat, AI-49) whose weapon can hit a raider, worth (AI-35) twice (`GUARD_RATIO`) the raiders it sees, attack-moves at the raiders' middle. It is picked as AI-49's is, the quickest to reach them first, but from the units that can catch or reach them (as fast as the fastest, or with at least the longest gun: AI-40's chasers) when those are worth enough, else from all. Units join while it is worth less than twice the raiders.
  - **Only against a raiding party**: none is sent unless its standing units could be worth twice both the raiders and the enemy power seen lately within 11 tiles of them (AI-35). An army walking past its field gets no detachment, only the haulers moving away.
  - **Leashed**: the attack-move goes no farther than 10 tiles (`GUARD_LEASH`) from where the raid began, renewed every 40 ticks (`GUARD_STEP`) or when that point moves 5 tiles. An attack-moving unit chases what it fights, so, as AI-51 does, its units more than `GUARD_LEASH` + 1 tiles from there and not on their way back within that are called back there with a plain move. Raiders that kite it (AI-39) can draw it no farther.
  - **Home**: with no raider seen for 4 seconds (`GUARD_RETURN`), out of sight or gone, the raid is over: the detachment moves back with a plain move to where its army belongs (AI-45: its cover, else where it regroups, else its staging point).
  - While a raid's detachment is out, its units take no wave, gathering, reinforcement, leash (AI-51) or group-answer (AI-34) orders, and AI-49 does not take them. The base defence comes first: while it answers a threat (AI-7, AI-49), the detachment is let go and the base defence has its units; the haulers still move away.
  - The steamroll and tank-spam opponents keep the old play (HAR-5, HAR-7): they are measuring opponents. `rules.haulerGuard` switches it off for measurement.
  - Amended in round 10 by AI-56 (spec 039): the detachment is always sent, its best that can hit the raiders, aiming at twice their worth whatever enemy power is near (the "only against a raiding party" condition holds only with `rules.commit` off); `GUARD_LEASH` is 14 tiles and `GUARD_WATCH` 18.
- **AI-53**: **The right counter.** The enemy units that hit its haulers (AI-52's raiders within reach of a hauler that lost health) are remembered by unit for two minutes (`COUNTER_MEMORY`). While any is, its production keeps a floor of the **counter** to them:
  - **The counter** is read from the data, never from a table of kinds: of its faction's armed kinds it can train now (its building and requirements stand; heroes, haulers, support units and weapons with a minimum range apart, since artillery cannot hit what is beside it, CMB-19), among those that can catch or reach the raiders (AI-40's chasers; all of them when none can), the one with the best score: for each raider, the damage a second it deals to it (damage times figures, times the damage table's percentage for the raider's armour, SQD-1, over the cooldown; nothing if it may not hit it, air or ground and SHB-40's limit) times its own health over the share of the raider's damage it takes (the damage table for its own armour; a quarter, `COUNTER_UNHIT`, if the raider cannot hit it at all), halved (`COUNTER_CRUSHED`) when the raider drives over it (BAL-1, WLK-4, HVY-2), weighted by the raider's cost, over its own cost to the power 1.5 (`COUNTER_MASS`: between a duel, 1, and Lanchester's square law for massed fights, 2, where the cheapest swarm always wins). Ties go to the cheaper.
  - **The floor**: its units of that kind, alive and queued, are kept at least worth twice (`COUNTER_RATIO`) the remembered raiders' cost, at most 4 units (`COUNTER_MAX`). Below it, the building that trains the counter trains it after its scout, hero, Doomsday's rifle floor (AI-15) and the artillery floor (AI-19), ahead of support units, walkers, heavy infantry, Skimmers and the usual mix; Doomsday's cap on cheap infantry (AI-15) does not hold it back. The rest of its production is unchanged, so its army's mix is not wrecked: at most four units, only while the raiders are remembered, and none at all when it already has enough of the counter.
  - With the data of round 9, before and (in brackets) after its lab: the Aegis answer Skitterers, Shardlings, Riflemen and Stalkers with Riflemen; the Hornet, the Flicker, the Spitter, Bulwark Tanks and walkers with Rocketeers; Brutes and heavy infantry with Bulwark Tanks (Bastions). The Vrax answer the Hornet and the Scout Buggy with Stalkers (the Buggy with Carapaces), the Flicker with Spitters, infantry with Skitterers, Stalkers with Brutes. The Shardborn answer the Hornet and the Flicker with Lancers, the Scout Buggy with Geodes (Facetguards), and ground raiders that cannot hit aircraft (Skitterers, Riflemen, Brutes, Bulwark Tanks) with Flickers. Crushers count against infantry squads (canCrush), so Brutes do not draw Rocketeers.
  - The steamroll and tank-spam opponents train by their own rules (HAR-5, HAR-7). `rules.haulerCounter` switches it off for measurement.
- Both rules change how every faction plays, so SHB-6's Aegis-against-Vrax state hash is to be re-recorded, and the Balance workflow (HAR-11) re-run with them.

## Army ball and concave

- **AI-41**: While travelling or idle, an AI army holds an **army ball**.
  - **Waves**: the existing close-up (spread above 4 + √n) stays.
  - **Units gathering at the staging point and standing units**: any unit more than 4 + √n tiles from the group's centre is moved back toward it.
- **AI-42**: When a known enemy force (a real army or harassers) is within 12 tiles, the AI army forms a **concave** facing it.
  - **Shape**: an arc centred on the line from the army's centre to the enemy's centre, its ends bent toward the enemy. It is wide enough that every ranged unit has a clear line of fire.
  - **Front of the arc**: heavy units (tanks, Brutes, Skimmers, the hero).
  - **Behind them**: infantry squads, artillery and other ranged units.
  - **Slots**: each unit gets its slot deterministically. A blocked slot moves to the nearest open tile.
  - The concave applies to waves, the standing army and base defence alike, and it is also the shape held between hops of a fighting retreat.

## Economy and expansion

- **ECO-10**: The **ideal hauler count** for one refinery is the largest number of haulers for which adding one more still raises income by at least half a lone hauler's income.
  - It depends on how big the field is and how far it lies from the dock pad.
  - A deterministic bench measures it for both haulers, for fields of 13, 21, 44 and 80 tiles, at pad distances from 2 to 12 tiles. The resulting table lives in src/data/haulers.ts (`idealHaulers`) and is quoted here.
  - **Measured** (npm run bench:haulers; flat open ground, one refinery, income over 3 minutes after 30 seconds, depletion ignored). Rows are field sizes in tiles, columns the distance in tiles from the dock pad to the field's nearest shard tile. The pad itself moves at most 10 shards a tick, so about 11,000 shards a minute is the ceiling for one refinery.

    Shard Hauler (humans):

    | Field | 2 | 4 | 6 | 8 | 10 | 12 |
    |---|---|---|---|---|---|---|
    | 13 | 6 | 8 | 10 | 12 | 14 | 16 |
    | 21 | 5 | 7 | 9 | 10 | 12 | 14 |
    | 44 | 5 | 7 | 9 | 11 | 12 | 14 |
    | 80 | 6 | 9 | 11 | 12 | 14 | 16 |

    Gorger (aliens):

    | Field | 2 | 4 | 6 | 8 | 10 | 12 |
    |---|---|---|---|---|---|---|
    | 13 | 6 | 8 | 11 | 12 | 13 | 14 |
    | 21 | 5 | 6 | 8 | 9 | 11 | 13 |
    | 44 | 5 | 6 | 8 | 10 | 11 | 13 |
    | 80 | 7 | 8 | 9 | 11 | 12 | 14 |

    Re-measured in round 10 (ECO-11, spec 039: a hauler gathers 2 shards a tick, was 4); the tables above are history and src/data/haulers.ts holds these. The Shard Hauler's 13-tile row measured 18 at 12 tiles and is held at 19 so a farther pad never wants fewer.

    | Shard Hauler | 2 | 4 | 6 | 8 | 10 | 12 |
    |---|---|---|---|---|---|---|
    | 13 | 6 | 11 | 13 | 17 | 19 | 19 |
    | 21 | 8 | 9 | 12 | 13 | 16 | 17 |
    | 44 | 8 | 9 | 11 | 13 | 15 | 16 |
    | 80 | 10 | 11 | 13 | 15 | 17 | 18 |

    | Gorger | 2 | 4 | 6 | 8 | 10 | 12 |
    |---|---|---|---|---|---|---|
    | 13 | 10 | 11 | 12 | 12 | 16 | 18 |
    | 21 | 8 | 9 | 11 | 13 | 13 | 16 |
    | 44 | 8 | 9 | 11 | 12 | 14 | 15 |
    | 80 | 9 | 11 | 13 | 13 | 15 | 17 |

  - Between measured points the lookup interpolates and rounds down; outside them it takes the nearest edge. At the ideal count a refinery earns about 11,000 shards a minute, which empties a 3000 a tile field in roughly 0.3 minutes a tile: a 13 tile field in about 4 minutes, 21 in 6, 44 in 12, 80 in 22 to 25.
- **AI-43**: The AI keeps the **ideal hauler count** (ECO-10) on each field it mines, for that field's size and pad distance. This replaces the old cap of three a refinery and at most eight (AI-18 amended). A field is not overfilled once its remaining shards would run out before a new hauler paid back its cost.
  - **Counting**: a field is mined when one of the AI's refineries stands within 9 tiles of its centre (AI-18). Its size is the tiles still holding shards; its distance runs from that refinery's dock pad to the nearest of them. The haulers it wants are the ideal count, but no more than its remaining shards divided by a hauler's cost (each hauler's share of what is left must pay for it). The AI's target is the sum over its mined fields.
  - **Opening ramp**: until its second factory stands, it keeps at most three haulers a refinery, so the opening (AI-3, AI-22) is unchanged.
  - **Trickle**: at most two haulers are in production at once, so new haulers come in beside the army rather than stalling the factories.
  - **Counting a tile** (round 6, issue #227): a tile counts toward a field's size, its pad distance and its shards left only while it holds at least 25 shards (`STOCK_MIN`). With slower regrowth (ECO-4) an emptied tile sits bare, then regrows 5 shards that the next hauler takes at once; counted, such tiles made a field's size and ideal count flicker by two and sent the same haulers back and forth between home fields (ECO-8 saw 8 of 21 haulers on both; 1 with this rule).
  - **Assignment**: a new or idle hauler goes to the field furthest below its count, and one moves over when one field is two or more further over its count than another (AI-18 amended).
- **AI-44**: The AI **crawls** toward a new shard field when every field it mines has its ideal hauler count, or any of them has less than half its shards left (a quarter until round 6).
  - **Target**: the nearest field it does not yet mine where no more than 150 cost of recent enemy armed units or defences stand within 8 tiles. If no field is safe, it targets the contested centre field, or the only field left.
  - **Building toward it**: it places the buildings it needs anyway (power, production) in a chain toward the target, then a refinery once the field is within build range. The base-size cap does not apply to these buildings.
  - The approach is the one the steamroll test opponent uses (HAR-5).
  - **When**: only once its opening is over (a factory and two refineries stand). A crawl under way keeps its target while the target is still unmined and safe. Fields with an enemy refinery seen beside them are never targets.
  - **In reach**: one of its buildings stands within 5 tiles (build range less one) of an explored tile of the field that still holds shards. Until then its power plants, barracks and factories go toward the field; defences, the lab and the superweapon keep the compact base.
  - **Filler**: when nothing else is due and more than 1 500 credits are banked, it builds a power plant toward the field. Raider builds none in its opening (AI-14).
  - **Push** (round 6, issue #227, 2026-12-12): while a field it mines has less than half its shards left and the target is not yet in reach, its next building is a power plant toward the target whatever the bank, after the lab and the turrets an attack calls for and ahead of everything after them. Every personality pushes, except the Shardborn's: their Root Spires mine where they stand, and they expand by rooting new Spires over fields near the base (SHB-23), which the push's power plants only delayed. With the push they won 38% of decided faction-balance games, without it 44% (SHB-41).
  - **Lab first** (round 6): the lab (AI-22: five production buildings and nothing for the growth rule) now comes ahead of the turrets an attack calls for, which it used to follow; the crawl's refinery still comes ahead of the lab.
  - **Why** (round 6): with regrowth a third as fast (ECO-4) a 21-tile home field is half mined by minute 6 and dry by minute 10. Crawling from a quarter, with the chain toward the field built only from buildings due anyway or the 1 500 filler, put the next refinery down at minute 9 to 10, after the home fields had run dry; income fell and the lab, waiting behind the refinery and the attack turrets, came about two minutes later than with the old regrowth. Crawling from a half alone changed nothing: the chain still advanced only as fast as buildings came due.
  - **Measured** (2026-12-12, on `44b735d` with `STOCK_MIN`; local headless Medium matches, 14 minutes; income is shards gathered per side per minute, averaged over the minutes 9 to 14 each side reached; artillery share as AI-19 counts it): 16 games Balanced against Raider on Crossroads (seeds 1 to 8, both ways) and 6 Balanced mirrors (Crossroads, Riverbed, Highlands, with the Shardborn). Old regrowth (5 every 100 ticks) as the reference: income 13 330 and 13 430, artillery share 0.129 and 0.138. Slow regrowth before this change: 10 760 and 10 500 (81% and 78%), share 0.079 and 0.070, refineries at minute 9 2.0 and 2.2. With it: 14 460 and 14 450 (108%), share 0.126 and 0.124, refineries at minute 9 2.8 and 2.7, at minute 12 4.2 and 4.1. Variants measured on the older base: crawl from half without the push, income 92% of the reference; with the push but the lab after the attack turrets, income 104% but share 0.10 against 0.12; crawl from 0.4 or 0.35, share no better. Balance workflow on `exp/r6-ai-push` (commit `a12ca5c`, same AI as the final one): AI-22 held (run 48914502932, six shards summed: second factory median minute 2.3, production buildings at minute 6 median 7.5 to 9 in every shard, 8 HAR-2 violations in 12 games against 24 allowed); AI-18 and ECO-8 held (run 48914506917: 1 of 21 haulers on both home fields, 1 392 per hauler-minute).
  - **AI-19 on its three games** fails one of them: shares 0.120, 0.058 and 0.163 (mean 0.114) against 0.090, 0.000 and 0.119 before the change and 0.153, 0.191 and 0.211 with the old regrowth. The failing game, Vrax Balanced against Aegis Raider on seed 1, is lost at minute 9 before any artillery counts: the Vrax AI keeps 2 500 to 3 200 credits banked from minute 2 to minute 8 (its cheap units fill every queue) while the Raider fields twice its army; the push does not change that (without Raider's push the share is 0.054). Over the 16 games the mean share is back to the old regrowth's (0.126 against 0.129). AI-19's match test now plays those 16 games (spec 006, AI-19 amended).
  - `rules.expand` switches AI-43 and AI-44 off together for measurement (AI-18's three a refinery, at most eight, and a third refinery).

## Map

- **MAP-10**: Crossroads is redrawn.
  - **Unchanged**: both bases, their starting buildings and their two home fields, so Highlands and the base-area tests are not affected.
  - **Home**: each base has its two home fields and no other field near it, so its next field is out in the middle.
  - **Middle**: a forward field per base on the road between the bases, about halfway to the centre and about the size of a home field; and a massive centre field of at least 500,000 shards on flat open ground. Revised at the owner's request: the first drawing gave each base a natural field beside its side lane, so nobody had to go to the middle.
  - **Lanes**: three lanes cross the mid-map between the bases. The middle lane is at least 24 tiles wide and runs past both forward fields through the centre field. A side lane at least 14 tiles wide runs far out on each flank, crossing the middle of the map at least 24 tiles off the road, for flanking and harassment. A side lane is at most 60% longer than the middle way.
  - **Flanks**: on each flank a barrier, a hill at each end and a lake between, divides the middle lane from the side lane. A lake in each of the map's east and west corners closes the side lane's far edge. Water covers under 2,000 tiles, under half of the first drawing (4,024).
  - **Elsewhere**: the ground is flat. The barrier hills are raised rock, as R3D-14 requires.
  - **Rules**: MAP-2, MAP-3 and MAP-4 still hold, including equal road distance to every field and an AI that plays to a finish. The pond on each base's outer flank (MAP-3) moves a few tiles toward the base's corner to open the way into the side lane.
  - **Network version**: the network version goes to 12, since an older client would build the old Crossroads and fall out of step (NET-3).

## Combat

- **CMB-18**: An artillery shell (Aegis artillery, Vrax Lobber) is in the air for 25 ticks (1.25 s; owner, round 8, issue #233: "revert artillery shot to take slightly longer in air to hit"; it was 20 from round 6, issue #227, 30 before that, and 14 before that). It lands where its target stood when it was fired, so a target on the move can get clear of it. Requested by the owner with the AI balance work.
- **CMB-19**: Artillery has a **minimum range** of 4 tiles: it cannot fire at anything closer. It never picks such a target. One it picked itself that comes that close is dropped for another; one it was ordered to attack it holds without firing.

## Harness

- **HAR-8**: The battle harness and the full-match harness report **value traded**: the cost each side lost. The match harness reports it per AI, along with each AI's retreats, regroups and harassment responses.
- **HAR-9**: **Kite scenario**: a harness bench where a scripted harasser kites an AI army on open ground. It has two variants:
  - Glare Skimmers firing from range 9 at an Aegis army;
  - Bulwark Tanks kiting a Vrax army, using HAR-7's `kiteOrders`.

  The AI has what a Hard AI has by then: a power plant and two defences (Pulse Turrets or Spine Spires) a few tiles in front of its headquarters, toward the harassers. A unit out scouting is not counted as part of the army.

  It reports value traded and the farthest any AI unit strayed from its army's centre.
  - **Pass mark**: the AI loses less value than before this milestone in both variants, and no AI unit strays more than `HARASS_LEASH` + 4 tiles from its army's centre, on seeds 1 to 3.
  - **Measured** (issue #210, with AI-45): Skimmers: the AI loses 1,400, 1,050 and 1,050 of 4,100 on seeds 1 to 3 and kills all four Skimmers under its turrets; its farthest unit strays 10.4, 9.0 and 9.0 tiles. Kiting Bulwarks: it loses 2,280 of 3,850 on each seed and kills all four; farthest stray 8.3 tiles. Without the discipline (as milestone 33 shipped, the same bench): it loses everything in both variants, 4,100 and 3,850, and kills no Skimmer.
  - **Measured with the Glare Skimmer at speed 38** (SKM-1, 2026-12-04): Skimmers: the AI loses 1,850, 2,600 and 2,600 on seeds 1 to 3 and kills 4, 3 and 3 Skimmers.
  - **Measured with AI-47** (2026-12-04): kiting Bulwarks: it loses 1,150 of 3,850 on each seed, kills all four, farthest stray 5.3 tiles; its Brutes and Skitterers no longer make a fighting retreat with its Spitters. Skimmers unchanged.
  - **Owner's round 8** (BAL-18, Bulwark back at range 6, as far as the Spitter): with four Spitter squads seed 1 lost all 3,850 (seeds 2 and 3: 900 and 1,210), so the Vrax army has five Spitter squads (4,070), as the Skimmer variant's army gained a Rifleman squad at range 5. Measured: it loses 540 / 1,810 / 1,370 of 4,070 on seeds 1 / 2 / 3, kills all four, farthest stray 5.9 tiles; without the discipline it loses everything.
  - **Measured with the Bulwark at range 5** (owner, 2026-12-06; BAL-18): on the old bench the Skimmer variant failed the mark on every seed, disciplined or not: the AI lost all 4,100 and killed no Skimmer. Its army (4,100) stood so close to the four Skimmers' worth (3,800) that, after the opening volleys had cost it about a quarter, the four in sight at once were no longer weaker than it, so they were no harassers (AI-39) and it fought them in the open; the shorter Bulwark gun only changed which side of that edge the bench fell. The bench's Aegis army now has one more Rifleman squad (11 Riflemen, 6 Rocketeers, 2 Bulwarks: 4,200). Skimmers: the AI loses 800 on each seed, kills all four, farthest stray 8.2, 9.3 and 9.3 tiles; without the discipline it loses all 4,200 and kills none. Kiting Bulwarks (now range 5): it loses 460 of 3,850 on each seed, kills all four, farthest stray 6.3 tiles. The pass mark is unchanged.
  - **Measured with the Bulwark at range 5.5 and the Glare Skimmer at range 8** (owner's round 7; BAL-18, SKM-1): before AI-50 and AI-51 the Skimmer variant failed the mark: the AI lost 3,300, 3,050 and 3,050 on seeds 1 to 3 and killed two Skimmers, but its units strayed up to 10.8, 16.8 and 16.8 tiles and 3, 5 and 5 ended more than 12 tiles from where they started (the base defence attack-moved after the last two worn Skimmers and Riflemen chased one to the map edge). Army size was no fix: one more squad of either kind, or a third Bulwark, either lost everything on some seed or strayed past 12. With AI-50 and AI-51: the AI loses 1,150, 1,250 and 1,250 of 4,200, kills 4, 3 and 3 Skimmers, farthest stray 8.7 tiles, none straggled; seeds 4 to 6 as seed 2. Without the discipline it loses all 4,200 and kills none. The same bench with the Skimmer at 8.5 or 9 and the Bulwark at 5, 5.5 or 6 (not the game's data, a check on the edge) loses 800 to 2,050 and strays at most 9 tiles; before AI-50 several of those lost all 4,200. Kiting Bulwarks: it loses 1,230 of 3,850 on each seed, kills all four, farthest stray 8.2 tiles (unchanged by AI-50 and AI-51). The pass mark is unchanged.
- **HAR-10**: **Overwhelm scenario**: an AI wave meets an enemy army of twice its power that has taken the middle ground and holds it. The army fights whatever comes within its reach but does not march on the AI's base, so the scenario judges the wave's decision to retreat, not whether a base can survive an army twice its wave's size.
  - **Pass mark**: after 60 s the wave has retreated and keeps at least 40% of its value.
  - **Measured** (issue #210, with AI-46): the wave turns on sight of the army and keeps 76%. Without it (as milestone 33 shipped) the wave retreats only once in contact and keeps none.
- **HAR-11**: **No regression** on the Balance workflow. The pass marks of AI-25 (steamroll), AI-32 (tank spam), ROS-4 (faction balance) and AI-15/AI-19 (personalities) still hold on the new Crossroads (AI-25 and AI-32 as amended by this milestone).
  - **Measured with AI-47, AI-48, the Glare Skimmer at speed 38 and Hard at +15%** (2026-12-04; Balance workflow, commit 0428902; in brackets the same without AI-48, commit ef8b2cf):
    - faction balance (ROS-4): on 48 games (seeds 1 to 8) Aegis 24, Vrax 19, 5 undecided (run 47421842382; the same without AI-48, 47419391861), against Aegis 19, Vrax 27 before;
    - steamroll (AI-25): Raider 24, Balanced 21, Doomsday 14 of 32 each (47421848922; 25, 22 and 14, 47419399582);
    - tank spam (AI-32): without Menders Raider 4, Balanced 15, Doomsday 14; with them 9, 14 and 16, of 16 each (47421855768; 3, 15, 14 and 9, 14, 16, 47419405934);
    - personalities (AI-15): Doomsday 3, Balanced 5 of 8, strikes in 6 games, tech share 0.757 against 0.623 (47421861514; 0.761 against 0.628); artillery share (AI-19) 0.161, 0.166, 0.225 (47421873542; 0.161, 0.159, 0.225);
    - difficulty: Hard beats Easy 4 to 0 and Medium 11 to 1 (47421867880; 4 to 0 and 9 to 3).
  - **Measured with the harassment discipline** (issue #210, AI-45 and AI-46; Balance workflow, commit a5d9c7b):
    - faction balance (ROS-4): on 48 games (seeds 1 to 8) Aegis 19, Vrax 27, 2 undecided (run 46717791064); on seeds 9 to 16, Aegis 18, Vrax 28, 2 undecided (46717021697, the same rules before the switches were taken out). Without the discipline on the same 96 games: Aegis 20, Vrax 26, 2 undecided (46708927263) and Aegis 18, Vrax 29, 1 undecided (46711589086). CI's 12 games (seeds 1 and 2): Aegis 7, Vrax 5, as without it;
    - personalities (AI-15): Doomsday 3, Balanced 5 of 8, strikes in 5 games, tech share 0.674 against 0.632 (46717807899); artillery share (AI-19) 0.153, 0.093, 0.194, unchanged (46717815488);
    - steamroll (AI-25): Raider 14, Balanced 13, Doomsday 3 of 32 each (46717798011);
    - tank spam (AI-32): without Menders Raider 6, Balanced 8, Doomsday 5; with them 13, 13 and 4, of 16 each, unchanged (46717823060);
    - in the 48 games on seeds 1 to 8 Aegis took cover from Skimmers 15 times and chased them 13 times, Vrax took cover 4 times; no main wave turned on sight.
  - **What did not work** (issue #210; Balance workflow, 96 games on seeds 1 to 16 unless said): cover against any harasser seen kiting twice in 3 s, with or without the other two rules, Aegis 30 to 32 against 38 without; most of it was Vrax taking cover from Aegis tanks that fire on the move as they reposition. Only the units that can catch a proven harasser defending the base, the rest idle: Aegis 13, Vrax 34 on 48. Turning on sight for raids and strike groups as well: Aegis 35 alone, every turn a Vrax raid or strike group getting away.
  - **Measured as this milestone ships** (Balance workflow; commit f2c90be, and 6fe51ec for personalities, steamroll and tank spam after Doomsday's growth change):
    - faction balance (ROS-4): Aegis 7, Vrax 5 of 12 (run 45070996558); on 48 games (seeds 1 to 8) Aegis 20, Vrax 26, 2 undecided (45070998950);
    - personalities (AI-15): Doomsday 3, Balanced 5 of 8, strikes in 4 games, tech share 0.674 against 0.632 (45072699171); artillery share (AI-19) 0.153, 0.093, 0.194 (45071007938);
    - steamroll (AI-25): Raider 14, Balanced 13, Doomsday 2 of 32 each (45072702550), below the earlier marks of 16 and 6 for Balanced and Doomsday (AI-25 amended);
    - tank spam (AI-32): without Menders Raider 6, Balanced 8, Doomsday 5; with them 13, 13 and 4, of 16 each (45072706318), below the earlier mark of 8 for Doomsday (AI-32 amended);
    - difficulty: Hard beats Medium 10 to 2 and Easy 4 to 0 (45071010766); scout coverage 48 to 51% (45071005126); ladder, economy, economy scale, and scouting and maps pass.
  - **Earlier** (commit 098c72d, before the harassment discipline was taken out and before the Doomsday, Medium and Hard changes): steamroll 46 won, 50 lost of 96 (run 44930627980); tank spam 66 won, 30 lost of 96 (44930631479); faction balance Aegis 2, Vrax 8, 2 undecided of 12 (44930634571); personalities: Doomsday 3, Balanced 5, strikes in 4 games, arrival median 52 ticks (44930638011); artillery share 0.140, 0.180, 0.171 (44930641115). Before the fixes: Doomsday 1 to 7 with its strike wave never arriving (its wave was held in the concave, and the superweapon fired at the end of its hold with the wave far off or not out), and artillery 0.076, 0.113, 0.136 (AI-15 and AI-19 amended). For comparison, main before this milestone: Doomsday 5 to 3, strikes in 6.
- **HAR-12**: **Melee overwhelm scenario**: HAR-10 mirrored for melee units (AI-47). A Vrax AI wave of 3 Brutes, 10 Skitterers and 2 Stalkers (3,730) meets an Aegis army of about twice its power (5 Bulwarks, 14 Riflemen and 8 Rocketeers, 7,400) that holds the middle ground, as in HAR-10. Bulwarks are faster than Brutes, so the wave cannot outrun them. The bench reports survival, fighting retreats, and the dance: unit-ticks its melee units spent inside an enemy gun's reach with no enemy inside their own, attack-move orders that sent retreating melee units back, and how often the wave's centre turned back on itself.
  - **Pass mark**: after 60 s the wave has retreated, made no fighting retreat, had no retreating melee unit sent back toward the enemy, and keeps at least 50% of its value, at least 0.3 more than without AI-47.
  - **Measured** (2026-12-04, the same on seeds 1 to 3): with AI-47 the wave keeps 90% (it loses 380), makes no fighting retreat, its melee units are exposed for 339 unit-ticks and its centre turns back once. Without it (`rules.meleeRun` off) it makes one fighting retreat and holds its concave at 21 decisions, 12 attack-moves send retreating melee units back into the enemy, its melee units are exposed for 1,141 unit-ticks, its centre turns back 3 times, and the whole wave dies without killing anything.
- **HAR-13**: **Ranged run scenario**: HAR-10 again for ranged units that can outrun the enemy (AI-48). A Vrax AI wave of 6 Glare Skimmers (5,700, speed 38) meets an Aegis infantry army of about twice its power (30 Riflemen and 30 Rocketeers, 10,600, speeds 28 and 27) holding the middle ground. The bench reports survival and the attack-move orders that sent running units back toward the enemy.
  - **Pass mark**: after 60 s the wave has retreated without a fighting retreat, no running unit was sent back, and it keeps at least 60% of its value. HAR-10's wave, which cannot outrun its enemy, still makes a fighting retreat.
  - **Measured** (2026-12-04): with AI-48, none sent back and the wave keeps 89%, 83% and 89% on seeds 1 to 3. Without it (`rules.runClear` off), 8, 5 and 8 attack-moves send running Skimmers back and the whole wave dies.
