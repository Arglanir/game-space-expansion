# Space Expansion — Handoff

## Current milestone: playable exploration and empire development

Serve the repository root using any existing static HTTP server on `localhost`; serve it over HTTPS for Android. Visit once while online so the service worker can cache the application. Use one running tab per origin: tabs share a single game save. Start a game, select Sol, launch the default four ships, increase the speed to ×16 for a quick test, then open the destination system after arrival and settle a natural body.

To try development, open Sol's system view. It starts with a factory and one free slot. Build a lab for research or a shipyard to produce more ships. Settle a second body and use the additional slot and energy as the homeworld grows. Add a power plant to restore full output if the system runs low on energy.

## Done

- Recorded the agreed rules and product design in `docs/RULES.md` and `docs/PROJECT.md`.
- Added seeded galaxy generation, saturated planet colors, scientific systems, a pan-and-zoom map, a fleet inspector and a scrollable system view. The first neighbor of Sol is a normal system 2 light-years away to give every start a short route to a potential colony.
- Added fleet splitting, docking, redirects and stops, first-visit science, colony growth and slot unlocking, settlement with ships or a population transfer, and station construction. The prototype has a single human faction and no final victory condition.
- Added browser-language detection, English/French override, versioned local autosaves, shared time controls, and the offline PWA app shell and icons.
- Exposed faction-scoped observations and order validation to the UI and trusted local scripts. The same interface is ready for AI to call once additional factions exist. See `docs/PROJECT.md` for example orders.
- Verified in OpenCode Chromium: language switching, map zoom and drag, narrow layout at 390 px, fleet launch and arrival, first-visit science, colonization, and reloading with the local HTTP server stopped. The restored paused game matched the pre-reload observation exactly. Also ran browser checks across 100 galaxy seeds and directly exercised fleet stop/redirect, station construction, population transfer, rejected orders and detached observations. Physical Android installation and touch gestures still need a device check.
- Added five building types with distinct single-color icons, body-specific bonuses, scientific station lab bonuses, power shortfalls, empire credits and science, and local building and ship queues. Colony transfers respect used and reserved slots and can demolish the newest building if needed.
- Added climate-dependent growth and capacity, and the nine open-ended research lines with escalating costs. Fleet strength, camouflage and detection can be purchased, but their effects require combat or enemy fleets. Planetary defense affects the currently displayed defense strength.
- Migrated version 1 saves to version 2: preserve the galaxy, fleets, population, visits and clock; give the empire a starting factory and credits, and preserve any population above the new climate cap. Verified the migration with the existing Chromium save. Also verified construction, the power deficit and recovery, ship delivery, a speed research upgrade, French labels at 390 px, partial ship refunds, blocked slot reservations, station science and a version 2 round trip. Reloaded the development build with the server stopped: the paused game matched the previous observation and all nine research lines loaded without console errors.

## Next milestones

1. Add hostile factions, fleet interception and rendezvous, camouflage and detection, the observer-relative strength estimate, combat, pirate events, achievements, domination victory and both AI profiles. Add enemy count and difficulty to new-game setup.
2. Verify installation and touch gestures on a physical Android device. Tune balance after playtesting, then consider timed matches and online multiplayer.

## Maintenance

- Tune time, galaxy and travel defaults in `config/game.js`; tune buildings, ship costs, climate and technologies in `config/development.js`.
- Keep save schema changes and migrations in `src/game.js`. Keep simulation orders serializable and usable without rendering the UI. When implementing conquest, clear or transfer paid queues explicitly and resolve sites destroyed during combat before advancing their queues.
- Update both locale dictionaries together. Add new runtime files to the service worker app shell and change its cache version when deploying updated assets.
