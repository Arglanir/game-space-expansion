<!--
Copyright : Cédric Mayer, 2026
File : RULES.md
Description : Rules for travel, development, combat, and victory.
-->

# Space Expansionist — Game rules

## Time and travel

- The simulation runs in real time, with one game year per 30 real seconds at normal speed. Players can pause or increase the speed. Closing or backgrounding the app pauses simulation until it returns to the foreground.
- Nearby star systems are 1–6 light-years apart. Starting ships travel at 0.5 light-years per game year. Research eventually enables faster-than-light travel.
- A player can launch part of a stationed fleet toward another system and can redirect or stop a traveling fleet. A fleet can intercept an enemy fleet or rendezvous with a friendly fleet. A pursuit recalculates its meeting point when the target changes course; losing detection of an enemy target stops the pursuing fleet.
- If the target cannot be reached before its current destination, the pursuer heads toward that destination. Friendly fleets merge on contact; hostile fleets fight while in contact. An intercepted fleet that reaches a system can be followed into orbit, where the system combat rules apply.
- System ownership and public statistics are visible. Enemy technologies are private. Camouflage and detection each use a multiplier of `1 + 0.30 × level`. To an enemy observer, a fleet in space has signature `actual ships / max(1, owner camouflage multiplier / observer detection multiplier)`. Display the whole part; a result below one hides the fleet unless formation detection reveals it. Camouflage does not change combat strength. The public defense estimate expresses a system's strength in equivalent ships using the observer's technologies.
- Worlds, buildings and local bonuses are hidden until the first visit. If a fleet's signature is below one, add signatures of same-faction fleets in space within 0.25 light-years that are both stopped or have heading alignment of at least 0.8 (about 37° apart or less). If the sum reaches one, show the contact with one detected ship. A detected formation does not merge its fleets.

## Colonies and stations

- Planets, moons and asteroids can be settled. Population grows linearly up to the current capacity. Whole population points unlock building slots. Natural bodies normally have a base capacity of 2–6 slots; a new colony starts at 1 population and one unlocked slot. Climate and adaptation research affect capacity and growth.
- In an unclaimed system, the player selects a body after arrival and spends a configurable number of ships to create its first population point. Ships can likewise be spent to colonize another body in a controlled system. The fleet stays available until the player confirms the action.
- A controlled system can instead settle an empty body by transferring 1 population from an existing colony. Prefer the colony with the most unused building slots, breaking ties by greatest population. If no colony has a free slot, take population from the most populated colony and remove its last-built building; if the lost slot is reserved by queued construction, cancel and refund that order instead. The lost slot must be unlocked again before it can be rebuilt. A donor must retain a population point so this action does not abandon a colony.
- A system can hold several stations. Building one costs the base price in ships multiplied by the resulting number of standing stations: 6, 12, 18, and so on by default. Each has 1 population and one building slot and generates just enough energy to power that slot. Stations can be destroyed independently in combat and let players claim systems without natural settlement sites.
- The first visit to any system grants science to the visiting faction. Nebulae, supernova remnants, black holes and other scientific systems (which can include unusual binary stars) can have a science bonus. A station claims a scientific system and can benefit from its bonus.

## Economy and research

- Credits and research points are shared across the empire. Building and ship queues use local system production from factories. Factories also generate income. Labs generate research. A system needs its first shipyard to unlock shipbuilding; additional shipyards speed up shipbuilding.
- Each new empire starts with an operating factory and a credit reserve. Every colony or station supplies a small baseline of income and construction work so new outposts can build before they have a factory. Pay credits when an order is queued. A queued building reserves its slot, and cancelled orders refund unfinished items. Both queues share local construction work while both can run; ship orders pause if the last shipyard is lost.
- Power plants supply energy. Each settled planet or asteroid contributes one unit; moons are treated as planet-like settlement bodies. An energy shortfall reduces the output of other buildings with a multiplier below one. Defense buildings protect the system. Bodies may have a bonus for a particular building type.
- Research lines have no level cap, with exponentially increasing costs. Cold and heat adaptation respectively increase habitable capacity and bring growth toward normal on cold and hot bodies. Extreme climates can initially prevent growth. Other lines improve interstellar speed, fleet strength, income, planetary defense, energy, camouflage and detection.
- In Research, one science point costs **5 credits × the number of systems you currently own**. Each purchase buys the maximum number of whole points you can afford and leaves any remaining credits. The button is disabled if you own no systems or cannot afford one point.

## Combat and victory

- Pirates reduce a system's income until its defenses or another fleet destroy them.
- Invaders fight at system scale. Local ships and defenses counterattack; fleet losses and damage to defenses and other buildings happen progressively and are random. Defenses and local ships are more likely targets than other buildings. Larger forces deal damage more quickly. If the defenders have neither defenses nor local ships left and attackers survive, the entire system changes hands.
- Rival fleets in an unclaimed system fight before either can settle it. Conquest preserves surviving structures and colonies but clears the previous owner's paid construction and ship orders. A station destroyed during a siege can leave the system unclaimed.
- Domination is won when every opponent has neither a system nor a fleet. The player can keep playing after victory. A later time-limited mode could rank players by total population or by a victory score including science and income.
- If the player controls the entire cluster while an enemy fleet in space remains undetectable, a dismissible warning appears and is recorded in the journal. It gives no position and does not pause play or award victory.
- Campaign tutorials use fixed maps and individual victory conditions, with no pirate raids. The best time for each scenario records elapsed game years at victory:

  | Scenario | Objective |
  | --- | --- |
  | The Origin | Reach 2 population on Sol, build a lab there and reach Interstellar Speed level 1. |
  | Leaving the Cradle | Own all four systems. The first completed shipyard triggers an optional tip about energy and ship financing; a power plant is not required. |
  | Adaptation | Own all four systems and reach at least 2 population on every world. |
  | No Mercy | Leave the opponent with no systems or fleets. |
  | Rebirth | Control Sol, have colonized Sirius, and leave the opponent with no systems or fleets. The optional rendezvous tip requires a friendly fleet in flight, ship production and a ship available at dock. |

## Achievements

Achievements grant credits or research bonuses. Track visits to all systems; successful attacks at 1, 3, 9, 27, 81, …; colonized systems at 2, 4, 8, 16, 32, …; fully populated planets at 1, 4, 16, 64, …; and technology levels at 3, 6, 9, 12, … . In games started with at least three factions, the first faction to reach a milestone gets ×1.5. The last active faction to reach it gets ×2 once every other active faction has reached it. Eliminated factions do not block that bonus.

The home system counts as the first colonized system. Only first-time claims by settlement count, and conquest is tracked separately. A planet counts as fully populated when it reaches its ideal population capacity.

The main menu's **Achievements** page also shows lifetime statistics for custom games and scenarios, including the current game. These totals are separate from the in-game milestones that grant resources:

- **Games:** games started, games won and opponents defeated. Resuming is not a new launch; an opponent counts once per game when the player's actions leave it without a system or fleet.
- **Expansion:** actual conquests, planets settled, population gained from natural growth and new ship-founded colonies, and records for population and systems controlled at once. Transfers do not add to population gained. The population record includes captured colonies and stations.
- **Fleets:** completed ships, enemy ships destroyed by the player and own ships lost in combat, including to pirates. Ships spent on settlement or stations are not combat losses.
- **Economy and records:** credits and science produced by the economy (excluding purchases, refunds, exploration and rewards), technology upgrades purchased, the highest level achieved in each technology and best scenario times.

Totals are local to the device/browser profile. Older completed games cannot be reconstructed; existing scenario records remain available.

## AI

- **Basic:** does not use research. It develops its home colony almost to capacity, then settles other bodies in its home system. It builds energy first and other useful buildings except labs, then builds ships to settle nearby unclaimed systems. When expansion runs out, it sends groups of ships against randomly chosen systems.
- **Advanced:** researches with some randomness and chooses targets strategically when it starts attacking.
- Custom games support 4–100 systems and 0–9 opponents, capped by the number of regular systems available for rival homeworlds. Use one profile for all opponents or alternate the two profiles in Mixed. Zero opponents starts an exploration game without a domination result; pirates still appear.
