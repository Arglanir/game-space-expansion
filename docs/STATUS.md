# Space Expansion — Handoff

## Current milestone: playable domination campaign

Serve the repository root using any existing static HTTP server on `localhost`; serve it over HTTPS for Android. Visit once while online so the service worker can cache the application. Use one running tab per origin: tabs share a single game save. Start a game, select Sol, launch the default four ships, increase the speed to ×16 for a quick test, then open the destination system after arrival and settle a natural body.

To try development, open Sol's system view. It starts with a factory and one free slot. Build a lab for research or a shipyard to produce more ships. Settle a second body and use the additional slot and energy as the homeworld grows. Add a power plant to restore full output if the system runs low on energy.

To try a campaign, choose at least one opponent in the new-game form. Mixed alternates the basic and advanced AI profiles. Select one of your own fleets to attack another system, rendezvous with a friendly fleet, or intercept a detected rival fleet via the destination menu. Open the campaign log for achievements, pirate raids and changes of ownership.

## Done

- Recorded the agreed rules and product design in `docs/RULES.md` and `docs/PROJECT.md`.
- Added seeded galaxy generation, saturated planet colors, scientific systems, a pan-and-zoom map, a fleet inspector and a scrollable system view. The first neighbor of Sol is a normal system 2 light-years away to give every start a short route to a potential colony.
- Added fleet splitting, docking, redirects and stops, first-visit science, colony growth and slot unlocking, settlement with ships or a population transfer, and station construction.
- Added browser-language detection, English/French override, versioned local autosaves, shared time controls, and the offline PWA app shell and icons.
- Exposed faction-scoped observations and order validation to the UI and trusted local scripts. The same interface is ready for AI to call once additional factions exist. See `docs/PROJECT.md` for example orders.
- Verified in OpenCode Chromium: language switching, map zoom and drag, narrow layout at 390 px, fleet launch and arrival, first-visit science, colonization, and reloading with the local HTTP server stopped. The restored paused game matched the pre-reload observation exactly. Also ran browser checks across 100 galaxy seeds and directly exercised fleet stop/redirect, station construction, population transfer, rejected orders and detached observations. Physical Android installation and touch gestures still need a device check.
- Added five building types with distinct single-color icons, body-specific bonuses, scientific station lab bonuses, power shortfalls, empire credits and science, and local building and ship queues. Colony transfers respect used and reserved slots and can demolish the newest building if needed.
- Added climate-dependent growth and capacity, and the nine open-ended research lines with escalating costs. Fleet strength, camouflage, detection and planetary defense now affect campaign play.
- Migrated version 1 saves to version 2: preserve the galaxy, fleets, population, visits and clock; give the empire a starting factory and credits, and preserve any population above the new climate cap. Verified the migration with the existing Chromium save. Also verified construction, the power deficit and recovery, ship delivery, a speed research upgrade, French labels at 390 px, partial ship refunds, blocked slot reservations, station science and a version 2 round trip. Reloaded the development build with the server stopped: the paused game matched the previous observation and all nine research lines loaded without console errors.
- Added color-coded faction ownership, observer-relative defense estimates, system combat, interception, friendly fleet merging, pirate raids, achievement rewards, a campaign log, and the domination result with continued play. The basic and advanced AIs use the same faction-scoped observation and order API as the player.
- Migrated version 2 saves to version 3 without introducing AI opponents or changing progress. Tested a new mixed game in French, issuing an interception from the galaxy inspector, a conquest victory and the continue button in a 390 px viewport. Browser simulation checks covered redirects during a pursuit, camouflage and detection, friendly fleet merging, piracy and income recovery, first/last achievement bonuses, save round trips and expansion across six fixed seeds with both AI profiles. With the test server stopped, a paused two-opponent campaign restored exactly, including its active pursuit order.

## Next milestones

1. Verify installation and touch gestures on a physical Android device. Playtest the campaign, especially economy pacing, the strength of early defenses and AI difficulty.
2. Consider time-limited matches and online multiplayer after the campaign has been balanced.

## Maintenance

- Tune time, galaxy and travel defaults in `config/game.js`; tune buildings, ship costs, climate and technologies in `config/development.js`.
- Tune skirmishes, sieges, pirate raids, AI thresholds and achievement rewards in `config/conflict.js`. Campaign randomness is stored in the save; fixed seeds and explicit time steps are useful for regression checks.
- Keep save schema changes and migrations in `src/game.js`. Keep simulation orders serializable and usable without rendering the UI. Add player and AI orders through the same validator, and extend `factionApi()`'s visibility projection before exposing any additional private state.
- Update both locale dictionaries together. Add new runtime files to the service worker app shell and change its cache version when deploying updated assets.
