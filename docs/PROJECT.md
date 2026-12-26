<!--
Copyright : Cédric Mayer, 2026
File : PROJECT.md
Description : Product design, client architecture, and automation API reference.
-->

# Space Expansionist — Product and technical design

Space Expansionist is a client-side browser strategy game for desktop and Android. Serve it as static files over HTTPS (localhost HTTP also works for development). The service worker installs an offline copy after the first online visit; the web app manifest enables installation on supported Android browsers. There is no server-side game code, build step or third-party dependency. If a third-party dependency is ever needed, reference its CDN directly and verify offline operation after the initial load. No system-wide tooling installation should be required.

## Views and controls

- **Galaxy:** pan by dragging, zoom by mouse wheel, pinch or zoom controls, and select a system to inspect it. Ownership uses color (with text where details are shown). Traveling fleets are colored triangles with ship counts. Hover or long-press to inspect population, defenses and fleets. Offer a button for choosing how many ships to send, and optionally a long-press drag shortcut. Highlight owned systems with free construction or settlement opportunities. Provide fleet order indicators and controls for redirects, stops, interception and friendly rendezvous.
- **System:** a scrollable list in order of distance from the star. Show moons next to their parent and include asteroids and gas giants. Present climate, population, slots, energy, bonuses and construction actions. Gas giants can have settlable moons. Use saturated, procedurally colored planets and single-color building icons with distinct silhouettes so color is not required to tell buildings apart.
- **Research:** show all technology lines, current levels, costs and upgrade actions. Galaxy, system and research share time controls.
- **Menu:** resume the current save, read the rules and visual guide, or open Settings for language and automatic pauses. New Game offers Custom (system count, opponent count and difficulty) and five replayable Campaign tutorials. Keep one current game and an independent best time for each scenario in local storage.
- **Campaign:** each tutorial uses a fixed map and a specific objective. Scores use elapsed simulation years at completion, independent of the speed setting. The shared campaign log lists captures, lost systems, pirate events and achieved milestones. The outcome panel pauses the game when the player wins or loses and offers to continue.

## Architecture

- Use native HTML, CSS and JavaScript modules. Keep rules and balance defaults in readable English configuration files. Keep the simulation independent of the DOM and browser storage. User-facing text comes from English and French dictionaries, with automatic browser-language selection and a user override; other locales can be added later.
- Use a seeded galaxy generator and JSON-serializable, versioned state. Keep simulation state separate from presentation state such as the map camera. Save after successful commands, periodically while running and whenever the page is hidden.
- Route UI and future AI through the same faction-scoped observation and command API. Trusted local scripts can call `spaceExpansion.observe()` and `spaceExpansion.issue(order)` from a browser console or same-page script. The API returns observations detached from the live state and validates commands against the acting faction. Consult `src/game.js` for supported order shapes. Future AI should bind the same adapter to its own faction. Scenario setup, timing and saves remain with the host; the client API is not a security boundary for eventual online play.
- Future online multiplayer may use serverless infrastructure. Add an authoritative host and transport later, keeping the same game orders and separating private faction data from public observations. The technology is intentionally undecided.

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

For example, from the browser console during a new game:

```js
const { fleets, systems } = spaceExpansion.observe();
const homeFleet = fleets.find(fleet => fleet.systemId === systems[0].id);
spaceExpansion.issue({ type: 'launch', fleetId: homeFleet.id, targetId: systems[1].id, shipCount: 4 });
```
