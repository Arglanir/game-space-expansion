<!--
Copyright : Cédric Mayer, 2026
File : PROJECT.md
Description : Product design, client architecture, and automation API reference.
-->

# Space Expansionist — Product and technical design

Space Expansionist is a client-side browser strategy game for desktop and Android. Serve it as static files over HTTPS (localhost HTTP also works for development). The service worker installs an offline copy after the first online visit; the web app manifest enables installation on supported Android browsers. There is no server-side game code, build step or third-party dependency. If a third-party dependency is ever needed, reference its CDN directly and verify offline operation after the initial load. No system-wide tooling installation should be required.

## Views and controls

- **Galaxy:** pan by dragging, zoom by mouse wheel, pinch or zoom controls, and select a system to inspect it. Ownership uses color (with text where details are shown). Traveling fleets are colored triangles with ship counts. Hover or long-press to inspect population, defenses and fleets. Offer a button for choosing how many ships to send, and optionally a long-press drag shortcut. Highlight owned systems with free construction or settlement opportunities. Provide fleet order indicators and controls for redirects, stops, interception and friendly rendezvous.
- **System:** a scrollable list in order of distance from the star. Show moons next to their parent and include asteroids and gas giants. Present climate, population, slots, energy, bonuses and construction actions. Growing colonies show fractional population progress and growth per year. The construction form for an owned colony is hidden only when population is at capacity and all slots have completed buildings. In compact mode, climate tints and warning icons distinguish hot and cold worlds, and dotted figures represent empty population places.
- **Research:** show all technology lines, levels, costs and upgrade actions, plus a bulk science purchase priced by systems owned. With Text enabled, Camouflage shows a live example against detection level zero.
- **Fleets and journal:** the roster supports renaming and showing a fleet on the map. An owned fleet’s Galaxy inspector can open its rename field directly. Docked fleet markers sit above and left of their system, leaving the construction/settlement indicator visible. The journal lists arrivals, captures, losses, raids and milestones. Research, Fleets and Campaign Log scroll below their fixed titles.
- **Shared time controls:** the date and science occupy the first row, credits the second, and pause and speed span both on the right. The layout has a fixed height as values change.
- **Menu:** resume the current save, read the rules and visual guide, view Achievements, or open Settings. Settings cover language, optional event auto-pause, Text (enabled by default), and app updates. Turning Text off uses icons for time controls, system production, population, buildings, climate and research effects. New Game offers Custom (4–100 systems, up to 9 opponents depending on map size, and difficulty) and five replayable Campaign scenarios.
- **Campaign:** each scenario uses a fixed map and objective; scores use elapsed simulation years, independent of the speed setting. Optional tips use the event banner without pausing or changing the objectives. The outcome panel pauses the game when the player wins or loses and offers to continue.

## Architecture

- Use native HTML, CSS and JavaScript modules. Keep rules and balance defaults in readable English configuration files. Keep the simulation independent of the DOM and browser storage. User-facing text comes from English and French dictionaries, with automatic browser-language selection and a user override; other locales can be added later.
- Use a seeded galaxy generator and JSON-serializable, versioned state. Keep simulation state separate from presentation state such as the map camera. Save after successful commands, periodically while running and whenever the page is hidden.
- Route UI and AI through the same faction-scoped observation and command API. Trusted local scripts can call `spaceExpansion.observe()` and `spaceExpansion.issue(order)` from a browser console or same-page script. The API returns observations detached from the live state and validates commands against the acting faction. `src/game.js` dispatches gameplay orders; `src/ai.js` uses the same adapter for rival factions. Scenario setup, timing and saves remain with the host; the client API is not a security boundary for eventual online play.
- Future online multiplayer may use serverless infrastructure. Add an authoritative host and transport later, keeping the same game orders and separating private faction data from public observations. The technology is intentionally undecided.

## Saves, statistics and updates

- `src/game.js` loads versioned saves (current schema: **4**) and migrates older saves; `src/app.js` owns browser persistence. `space-expansion.save` contains the current game and cumulative statistics from replaced games. `src/statistics.js` combines additive counters and takes the maximum for records. Current-game counters travel with the save and are only folded into past totals when the game is replaced.
- Best scenario times live separately in `space-expansion.scenario-records`, so they survive starting a new game. Language, Text, auto-pause and music volume preferences are also separate local storage entries. Use one running game per origin/profile because tabs share storage.
- Settings checks for a new service worker. Once the new app shell has downloaded, applying the update saves the game, messages the waiting worker to activate, and reloads the page when it takes control. A failed save blocks the update. `sw.js` replaces app-shell caches without deleting local storage. For an already installed app that predates the update buttons, open it online, close all game windows/tabs, then reopen it.

## Music

Open `assets/music/editor.html` on the same static HTTP server as the game. The editor loads `assets/music/partition.json` and exports an edited copy; replace the repository file with that copy to change the in-game soundtrack. It can also exchange a single instrument's JSON note array. Use **Ignore samples** in the editor or turn off **Prefer recorded instruments** in game Settings to hear the synthesized sounds.

The score stores MIDI pitches and velocities, with note positions and durations in ticks (`ticksPerQuarter`). `normal` and `combat` share the `tempo` map and `measureBoundaries`, whose last entry marks the end of the loop. Empty `combat` uses `normal`. The optional `finale` variant uses the same format and plays once through the end of its last note; an absent or empty finale fades the soundtrack out.

For recorded sounds, add mono PCM WAV files named by their sounding MIDI pitch, e.g. `assets/music/samples/flute/72.wav`. List the available pitches in `assets/music/samples/index.json`, e.g. `{ "flute": [72, 78] }`. The shared Web Audio player transposes the nearest installed sample, or synthesizes the instrument if none is available. Flute and double bass samples loop through their middle sustain to last until the note ends; harp samples keep their natural decay. Update the service worker cache version when deploying changed music or samples.

## Automation API

`observe()` returns `null` before a game is loaded. Otherwise it returns the acting faction's data, simulation time and speed, public faction identities and systems, the acting faction's fleets, detected enemy fleets, recent events for the acting faction and the campaign outcome. Enemy technologies and queues are excluded. Enemy fleets in space expose position and detected ship count but omit their orders. System estimates and fleets in orbit are public. An own fleet has a `systemId` when docked, a `targetId` on a system flight, a `followId` when pursuing, and none of these when stopped in space. `issue(order)` returns `{ ok: true }` or `{ ok: false, error }` with an English machine-readable error key. The same orders work when time is paused.

Visited systems expose a `stations` array. The legacy `station` field points to the first standing station, or is `null` when there are none. Use individual station IDs for building orders.

| Order type | Additional fields |
| --- | --- |
| `launch` | `fleetId`, `targetId` (system), `shipCount` (positive integer) |
| `redirect` | `fleetId`, `targetId` (system) |
| `followFleet` | `fleetId`, `targetFleetId` (visible fleet in space), `shipCount` (required only when launching part or all of a docked fleet) |
| `stop` | `fleetId` |
| `colonize` | `systemId`, `bodyId`, `source` (`ships` or `population`) |
| `buildStation` | `systemId` |
| `construct` | `systemId`, `bodyId` (or the station ID), `building` (`factory`, `lab`, `shipyard`, `powerPlant` or `defense`) |
| `buildShips` | `systemId`, `shipCount` (positive integer, limited by available credits) |
| `renameFleet` | `fleetId`, `name` (trimmed; empty restores the default ID) |
| `cancelProduction` | `systemId`, `queue` (`building` or `ships`), `index` (zero-based index in the latest observation) |
| `research` | `technology` (a key from `config/development.js`) |
| `buyScience` | None; buys the maximum affordable whole points at `5 × systems owned` credits per point and requires at least one owned system |

For example, from the browser console during a new game:

```js
const { fleets, systems } = spaceExpansion.observe();
const homeFleet = fleets.find(fleet => fleet.systemId === systems[0].id);
spaceExpansion.issue({ type: 'launch', fleetId: homeFleet.id, targetId: systems[1].id, shipCount: 4 });
```
