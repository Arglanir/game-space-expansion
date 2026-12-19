# Space Expansion — Handoff

## Current milestone: playable exploration prototype

Serve the repository root using any existing static HTTP server on `localhost`; serve it over HTTPS for Android. Visit once while online so the service worker can cache the application. Use one running tab per origin: tabs share a single game save. Start a game, select Sol, launch the default four ships, increase the speed to ×16 for a quick test, then open the destination system after arrival and settle a natural body.

## Done

- Recorded the agreed rules and product design in `docs/RULES.md` and `docs/PROJECT.md`.
- Added seeded galaxy generation, saturated planet colors, scientific systems, a pan-and-zoom map, a fleet inspector and a scrollable system view. The first neighbor of Sol is a normal system 2 light-years away to give every start a short route to a potential colony.
- Added fleet splitting, docking, redirects and stops, first-visit science, colony growth and slot unlocking, settlement with ships or a population transfer, station construction and base energy indicators. Defenses currently show zero because defensive buildings and combat are pending. The prototype has a single human faction and no final victory condition.
- Added browser-language detection, English/French override, versioned local autosaves, shared time controls, and the offline PWA app shell and icons.
- Exposed faction-scoped observations and order validation to the UI and trusted local scripts. The same interface is ready for AI to call once additional factions exist. See `docs/PROJECT.md` for example orders.
- Verified in OpenCode Chromium: language switching, map zoom and drag, narrow layout at 390 px, fleet launch and arrival, first-visit science, colonization, and reloading with the local HTTP server stopped. The restored paused game matched the pre-reload observation exactly. Also ran browser checks across 100 galaxy seeds and directly exercised fleet stop/redirect, station construction, population transfer, rejected orders and detached observations. Physical Android installation and touch gestures still need a device check.

## Next milestones

1. Add construction, energy allocation, shipbuilding, building silhouettes, economy, climate effects and all research lines. Extend the colony donor ranking to account for occupied slots and demolish the last building when required.
2. Add hostile factions, fleet interception and rendezvous, camouflage and detection, the public strength estimate, combat, pirate events, scientific station production bonuses, achievements, victory and both AI profiles. Add enemy count and difficulty to new-game setup.
3. Verify installation and touch gestures on a physical Android device. Tune balance after playtesting, then consider timed matches and online multiplayer.

## Maintenance

- Prefer changes to `config/game.js` for balance rather than scattering constants through the simulation.
- Keep save schema changes explicit and add migrations once persistent sessions exist. Keep simulation orders serializable and usable without rendering the UI.
- Update both locale dictionaries together. Add new runtime files to the service worker app shell and change its cache version when deploying updated assets.
