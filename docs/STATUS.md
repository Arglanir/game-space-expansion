<!--
Copyright : Cédric Mayer, 2026
File : STATUS.md
Description : Development progress, playtesting, and maintenance notes.
-->

# Space Expansionist — Handoff

## Current milestone: playable campaign and lifetime statistics

Serve the repository root using any existing static HTTP server on `localhost`; serve it over HTTPS for Android. Visit once while online so the service worker can cache the application. Use one running tab per origin: tabs share a single game save. Start a game, select Sol, launch the default four ships, increase the speed to ×16 for a quick test, then open the destination system after arrival and settle a natural body.

To try development, open Sol's system view. It starts with a factory and one free slot. Build a lab for research or a shipyard to produce more ships. Settle a second body and use the additional slot and energy as the homeworld grows. Add a power plant to restore full output if the system runs low on energy.

To try domination, choose at least one opponent in New Game → Custom. Mixed alternates the basic and advanced AI profiles. Select a friendly fleet to attack another system, rendezvous with a friendly fleet, or intercept a detected rival via the destination menu. Open the campaign log for milestones, pirate raids and changes of ownership. For fixed-map tutorials, choose New Game → Campaign instead.

Open **Achievements** from the main menu to see lifetime totals and scenario records. To verify persistence, note the current totals, start another game, and reload: the games-started count should increase once, past totals should survive and scenario best times should be unchanged.

## Done

- Recorded the agreed rules and product design in `docs/RULES.md` and `docs/PROJECT.md`.
- Added seeded galaxy generation, saturated planet colors, scientific systems, a pan-and-zoom map, a fleet inspector and a scrollable system view. The first neighbor of Sol is a normal system 2 light-years away to give every start a short route to a potential colony.
- Added fleet splitting, docking, redirects and stops, first-visit science, colony growth and slot unlocking, settlement with ships or a population transfer, and station construction.
- Added browser-language detection, English/French override, versioned local autosaves, shared time controls, and the offline PWA app shell and icons.
- Exposed faction-scoped observations and order validation to the UI, AI and trusted local scripts. See [the order API](PROJECT.md#automation-api) for examples.
- Verified in OpenCode Chromium: language switching, map zoom and drag, narrow layout at 390 px, fleet launch and arrival, first-visit science, colonization, and reloading with the local HTTP server stopped. The restored paused game matched the pre-reload observation exactly. Also ran browser checks across 100 galaxy seeds and directly exercised fleet stop/redirect, station construction, population transfer, rejected orders and detached observations. Physical Android installation and touch gestures still need a device check.
- Added five building types with distinct single-color icons, body-specific bonuses, scientific station lab bonuses, power shortfalls, empire credits and science, and local building and ship queues. Colony transfers respect used and reserved slots and can demolish the newest building if needed.
- Added climate-dependent growth and capacity, and the nine open-ended research lines with escalating costs. Fleet strength, camouflage, detection and planetary defense now affect campaign play.
- Migrated version 1 saves to version 2: preserve the galaxy, fleets, population, visits and clock; give the empire a starting factory and credits, and preserve any population above the new climate cap. Verified the migration with the existing Chromium save. Also verified construction, the power deficit and recovery, ship delivery, a speed research upgrade, French labels at 390 px, partial ship refunds, blocked slot reservations, station science and a version 2 round trip. Reloaded the development build with the server stopped: the paused game matched the previous observation and all nine research lines loaded without console errors.
- Added color-coded faction ownership, observer-relative defense estimates, system combat, interception, friendly fleet merging, pirate raids, achievement rewards, a campaign log, and the domination result with continued play. The basic and advanced AIs use the same faction-scoped observation and order API as the player.
- Migrated version 2 saves to version 3 without introducing AI opponents or changing progress. Tested a new mixed game in French, issuing an interception from the galaxy inspector, a conquest victory and the continue button in a 390 px viewport. Browser simulation checks covered redirects during a pursuit, camouflage and detection, friendly fleet merging, piracy and income recovery, first/last achievement bonuses, save round trips and expansion across six fixed seeds with both AI profiles. With the test server stopped, a paused two-opponent campaign restored exactly, including its active pursuit order.
- Added version 4 saves with multiple stations, five replayable scenarios and independent best times. Optional tutorial tips for Leaving the Cradle and Rebirth were checked in Chromium, including dismissal after reload. Added a journal warning for undetected rival fleets after the player takes control of the entire cluster.
- The Research, Fleets and Campaign Log titles stay above their scroll areas. A docked fleet's marker leaves the system's opportunity indicator visible. Settings can switch between full text and compact icons. The shared time bar uses two fixed-height rows; Chromium checks covered 320, 375 and 800 px layouts with and without text. The fleet inspector's rename shortcut focuses the fleet roster field.
- Custom setup uses sliders for 4–100 systems and 0–9 opponents, capped by map size. Verified map generation across all 97 permitted sizes and started a 100-system, 9-opponent game in Chromium. Research can convert credits to science in bulk at five credits per owned system per point, with no purchase at zero owned systems; tested the quote and purchase path in Chromium.
- Settings can check for and apply downloaded updates without closing the installed app. Chromium verified the service-worker handover, reload with the same save and blocked activation when saving fails. Physical Android validation remains open.
- Added the main-menu Achievements page with lifetime counters, territory and technology records, and existing best scenario times. Chromium verified counting during play and keeping totals across game replacement and reload, including retaining the current game on a failed replacement save.

## Next milestones

Android follow-up: verify installation, in-app updates, touch target cycling, drag-and-drop, panning and pinching on a physical Android device. Tune engagement distances and formation detection across several maps before changing the general balance.

1. Playtest the campaign, especially economy pacing, the strength of early defenses and AI difficulty.
2. Consider time-limited matches and online multiplayer after the campaign has been balanced.

## Browser playtest — December 22, 2026

Two human-versus-basic-AI openings were played through the browser interface (no injected orders), at ×16 with manual pauses. Both were stopped near year 36 before a domination result. The galaxy seeds and homeworld bonuses differ, so the sessions compare two actual maps rather than isolating galaxy size.

- **4 systems, seed `4144116223`:** settled Sirius at year 4.05, then launched 13 ships at Altair from 5.96 light-years away. The estimated trip was 11.93 years; the fleet was destroyed and the AI captured undefended Sirius at year 13.80. Sol's unpowered shipyard left the system at 50% power until a plant was built. Two defenses and renewed ship production stabilized Sol, and a second fleet retook Sirius at year 36.39. At the stop, each side owned two systems; Altair still held 57 ships with an estimated defense of 86 ship equivalents.
- **16 systems, seed `1301405339`:** settled Altair and Sirius just after year 4, built a scientific station at Rigel around year 9.5, and cleared the pirate raid at Altair at year 20.51 with a reinforcement fleet (four of the eight ships survived). The Rigel lab and exploration income helped reach interstellar speed level 3 by year 22.65. At year 35.81 the player held eight systems, the AI held six, and two were neutral; there had been no direct player–AI combat. The player had about 610 credits and 194 science, with most outposts undefended.

### Recommendations from the December 22 playtest

1. **UX:** make arriving fleets, idle colonization fleets and actual attacks or pirate raids actionable via a compact event feed. Offer optional auto-pause on those events and a shortcut to the affected system. Keep estimated enemy movement separate from confirmed intelligence. Show projected energy and resulting output before queuing a building.
2. **Gameplay:** compare a short-map preset with closer home systems and a clearer warning that colonization consumes the whole default four-ship fleet. On larger maps, test making the basic AI settle its first neutral system while it develops its homeworld. Measure the time to first contact as well as territory at years 10, 20 and 35.
3. **Rules and balance:** test a smaller scientific station bonus (e.g. ×1.5 instead of ×2) or higher later speed costs before changing both. Keep conquest of undefended colonies quick, but make the trade-off between sending the four-ship minimum and leaving an escort explicit. Re-test multiple seeds before changing default values.

## Android feedback implementation

- The galaxy fills the available viewport, with a bottom command bar that follows the selection. Repeated taps and arrows cycle overlapping markers. Launch and interception support either tapping a map target or dragging from a selected friendly marker. Friendly course lines and order previews show movement and expected ship commitments.
- The ship sliders show affordable quantities and cost; the starting quantity shares the current budget in proportion to each yard system's effective naval production. Colonization shortcuts preview the fastest-growing site and ships consumed. Construction previews include queued work when forecasting future energy and output.
- Added owned-system navigation, a named fleet roster with totals and recentering, a separate journal with settlement and next-milestone information, and actionable alerts with optional auto-pause. First-visit fog hides worlds and structures in both the UI and faction observations while preserving public summary statistics.
- Experimental formation detection adds signatures for nearby fleets of the same faction on aligned headings (or both stopped) before deciding whether a sub-threshold fleet remains hidden. Revealed small fleets remain separate contacts. Verified in Chromium with close, separated, opposite-heading and redirected fleets.
- Played a ten-system game against one basic AI in Chromium (seed `445714028`). Claimed Sirius from its arrival alert around year 4.76, named the Sol garrison Aurore, previewed a second launch via drag, and queued eight ships from the galaxy command bar. At year 12 the pirate alert paused the game and reopened Sol; its 18-ship garrison cleared the raid. Left the game paused at year 14.97. Also checked a 390 px-wide viewport, API fog and name permissions, and an affordable 70-ship batch. Physical touch validation remains open.

## Maintenance

- Tune time, galaxy and travel defaults in `config/game.js`; tune buildings, ship costs, climate and technologies in `config/development.js`.
- Tune skirmishes, sieges, pirate raids, AI thresholds and achievement rewards in `config/conflict.js`. Campaign randomness is stored in the save; fixed seeds and explicit time steps are useful for regression checks.
- Keep save schema changes and migrations in `src/game.js`. Update `src/statistics.js` when adding lifetime counters, and keep current and past totals in the same save write. Keep simulation orders serializable and usable without rendering the UI. Add player and AI orders through the same validator, and extend `factionApi()`'s visibility projection before exposing any additional private state.
- Update both locale dictionaries together. Add new runtime files to the service worker app shell and change its cache version when deploying updated assets.
