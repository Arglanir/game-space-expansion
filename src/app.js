/*
 * Copyright : Cédric Mayer, 2026
 * File : app.js
 * Description : Browser entry point, interface wiring, and local saves.
 * Main entry point :
 * - enterGame(): Open the galaxy view for a loaded or newly created game.
 * - tick(): Advance the simulation and refresh the visible interface.
 * - submit(): Route orders to the simulation and save accepted changes.
 */

import { gameConfig as config } from '../config/game.js';
import { conflict } from '../config/conflict.js';
import { publicSystem } from './combat.js';
import { distance } from './galaxy.js';
import { applyOrder, advanceGame, colonyDonor, createGame, dockedFleet, factionApi, loadGame, maxOpponents, playerId } from './game.js';
import { freeSlots, shipSpeed, sites } from './development.js';
import { detectedShips, visibleFleets } from './fleets.js';
import { renderResearchView, renderSystemView, updateResearchView, updateSystemView } from './development-view.js';
import { escapeHtml, resolveLanguage, translator } from './i18n.js';
import { galaxyMap } from './map.js';

const saveKey = 'space-expansion.save';
const languageKey = 'space-expansion.language';
const byId = id => document.getElementById(id);
const menu = byId('menu');
const inspector = byId('inspector');
const systemView = byId('system-view');
const researchView = byId('research-view');
const views = { galaxy: byId('galaxy-view'), system: systemView, research: researchView };
const mapPreview = byId('map-preview');
let languagePreference = 'auto';
let language = 'en';
let text = translator(language);
let decimal;
let percentage;
let state = null;
let selectedSystemId = 's1';
let selectedFleetId = null;
let preview = null;
let view = 'galaxy';
let lastTick = performance.now();
let lastSaved = lastTick;
let storageProblem;
let noticeTimer;
let drawnEvents;

const map = galaxyMap(byId('galaxy-map'), {
  selectSystem: id => {
    selectedSystemId = id;
    selectedFleetId = null;
    showPreview(null);
    renderSelection();
    renderLive();
  },
  selectFleet: id => {
    selectedFleetId = id;
    showPreview(null);
    renderSelection();
    renderLive();
  },
  previewSystem: showPreview,
});

function showNotice(key) {
  clearTimeout(noticeTimer);
  const element = byId('notice');
  element.textContent = text(key);
  element.hidden = false;
  noticeTimer = setTimeout(() => { element.hidden = true; }, 3500);
}

function showStorageProblem(key) {
  storageProblem = key;
  const element = byId('storage-message');
  element.textContent = text(key);
  element.hidden = false;
}

function save() {
  if (!state) return;
  lastSaved = performance.now();
  try {
    localStorage.setItem(saveKey, JSON.stringify(state));
  } catch {
    if (storageProblem !== 'saveUnavailable') showNotice('saveUnavailable');
    showStorageProblem('saveUnavailable');
  }
}

function load() {
  try {
    languagePreference = localStorage.getItem(languageKey) ?? 'auto';
    const raw = localStorage.getItem(saveKey);
    if (!raw) return;
    state = loadGame(JSON.parse(raw));
    if (!state) storageProblem = 'saveUnreadable';
  } catch (error) {
    storageProblem = error instanceof SyntaxError ? 'saveUnreadable' : 'saveUnavailable';
  }
}

function localize() {
  language = resolveLanguage(languagePreference, navigator.languages);
  text = translator(language);
  decimal = new Intl.NumberFormat(language, { maximumFractionDigits: 2 });
  percentage = new Intl.NumberFormat(language, { style: 'percent' });
  document.documentElement.lang = language;
  for (const element of document.querySelectorAll('[data-text]')) element.textContent = text(element.dataset.text);
  for (const element of document.querySelectorAll('[data-label]')) element.setAttribute('aria-label', text(element.dataset.label));
  if (storageProblem) showStorageProblem(storageProblem);
  if (!byId('game').hidden) {
    drawnEvents = null;
    renderSelection();
    renderLive();
  }
}

const format = value => decimal.format(value);
const percent = value => percentage.format(value);
const faction = () => state.factions[playerId];
const findSystem = id => state.systems.find(system => system.id === id);
const findFleet = id => state.fleets.find(fleet => fleet.id === id);
const selectedFleet = () => {
  const fleet = findFleet(selectedFleetId);
  return fleet && (fleet.ownerId === playerId || (!fleet.systemId && detectedShips(state, playerId, fleet))) ? fleet : undefined;
};
const playerFleet = system => dockedFleet(state, playerId, system.id);
const population = system => system.bodies.reduce((total, body) => total + body.population, system.station?.population ?? 0);
const factionName = id => id === playerId ? text('yourEmpire') : state.factions[id]?.name ?? '';
const factionColor = id => state.factions[id]?.color ?? '';
const publicStats = system => publicSystem(state, playerId, system);

function isDangerous(system) {
  if (system.pirates) return true;
  const fleets = state.fleets.filter(fleet => fleet.systemId === system.id);
  return system.ownerId ? fleets.some(fleet => fleet.ownerId !== system.ownerId) : fleets.length > 1;
}

function systemAlert(system) {
  const alerts = [];
  if (system.pirates) alerts.push(text('pirateRaid', { count: system.pirates }));
  const { occupiers } = publicStats(system);
  if (occupiers.length > (system.ownerId ? 0 : 1)) alerts.push(text('contested'));
  for (const fleet of occupiers) {
    if (!system.ownerId && fleet.ownerId === playerId) continue;
    alerts.push(text('shipsInOrbit', { name: factionName(fleet.ownerId), count: fleet.shipCount }));
  }
  return alerts.join(' · ');
}

function systemStats(system) {
  const stats = publicStats(system);
  return [
    [text('population'), format(population(system))],
    [text('garrison'), system.ownerId ? stats.garrison : (playerFleet(system)?.shipCount ?? 0)],
    [text('defenseEstimate'), format(stats.defenseEstimate)],
  ];
}

function hasRoom(system) {
  if (system.ownerId !== playerId) return false;
  if (sites(system).some(body => freeSlots(system, body) > 0)) return true;
  return system.bodies.some(body => body.capacity > 0 && !body.population)
    && Boolean(colonyDonor(system) || (playerFleet(system)?.shipCount ?? 0) >= config.colonyShipCost);
}

function showPreview(id, marker) {
  preview = id ? { id, marker } : null;
  mapPreview.hidden = !preview;
  if (preview) updatePreview();
}

function updatePreview() {
  const system = findSystem(preview.id);
  mapPreview.textContent = [system.name, system.ownerId ? factionName(system.ownerId) : text('neutral'),
    ...systemStats(system).map(([label, value]) => `${label}: ${value}`), systemAlert(system)].filter(Boolean).join(' · ');
  const maxLeft = byId('galaxy-map').clientWidth - mapPreview.offsetWidth - 8;
  mapPreview.style.left = `${Math.max(8, Math.min(maxLeft, preview.marker.offsetLeft + 16))}px`;
  mapPreview.style.top = `${Math.max(8, preview.marker.offsetTop - mapPreview.offsetHeight - 12)}px`;
}

function fleetStatus(fleet) {
  if (fleet.followId) {
    const target = findFleet(fleet.followId);
    if (target) return text(target.ownerId === fleet.ownerId ? 'rendezvousOrder' : 'interceptOrder', { fleet: target.id });
  }
  if (!fleet.targetId) return text('stopState');
  const target = findSystem(fleet.targetId);
  const key = target.ownerId === playerId ? 'movingOwn' : target.ownerId ? 'movingEnemy' : 'movingNeutral';
  return text(key, { name: target.name });
}

function orderForm(fleet) {
  return `<form id="flight-order">
    <label class="field" for="destination">${text('destination')}<select id="destination" required></select></label>
    <p id="flight-distance" class="muted"></p>
    ${fleet.systemId ? `<label class="field" for="ship-count">${text('shipCount')}
      <input id="ship-count" type="number" min="1" max="${fleet.shipCount}"
        value="${Math.min(config.colonyShipCost, fleet.shipCount)}" required>
      </label>` : ''}
    <div class="actions">
      <button type="submit" class="primary" id="flight-submit"></button>
      ${!fleet.systemId ? `<button type="button" id="stop-order" data-action="stop">${text('stop')}</button>` : ''}
    </div>
  </form>`;
}

function renderInspector() {
  const fleet = selectedFleet();
  if (fleet) {
    const mine = fleet.ownerId === playerId;
    inspector.innerHTML = `<span class="eyebrow" id="fleet-size"></span>
      <h1 id="fleet-status"></h1><p id="fleet-eta" class="muted"></p>${mine ? orderForm(fleet) : `<p>${text('interceptHint')}</p>`}`;
    return;
  }

  const system = findSystem(selectedSystemId);
  const garrison = playerFleet(system);
  const visited = state.factions[playerId].visited.includes(system.id);
  const stats = systemStats(system).map(([label, value], index) =>
    `<div><dt>${label}</dt><dd data-stat="${index}">${value}</dd></div>`).join('');
  const owner = system.ownerId === playerId ? text('owned') : factionName(system.ownerId) || text('neutral');
  inspector.innerHTML = `<span class="eyebrow" style="color:${escapeHtml(factionColor(system.ownerId))}">${escapeHtml(owner)}</span>
    <h1>${escapeHtml(system.name)}</h1>
    <p class="muted">${text(system.kind)} · ${text(visited ? 'visited' : 'visitPending')}</p>
    <dl class="stats">${stats}</dl>
    <p id="inspector-alert" class="system-alert" hidden></p>
    <button type="button" data-action="open-system">${text('openSystem')}</button>
    ${garrison ? orderForm(garrison) : ''}`;
}

function renderSelection() {
  if (view === 'galaxy') renderInspector();
  else if (view === 'research') renderResearchView(researchView, text);
  else {
    const system = findSystem(selectedSystemId);
    renderSystemView(systemView, system, playerId, text);
  }
}

function renderCampaign() {
  const outcome = state.outcome;
  byId('outcome').hidden = !outcome || Boolean(state.outcomeAcknowledged);
  if (!byId('outcome').hidden) byId('outcome-message').textContent = text(outcome.winnerId === playerId ? 'victory' : 'defeat');
  if (drawnEvents === state.events.at(-1)) return;
  drawnEvents = state.events.at(-1);
  const entries = state.events.filter(event => event.ownerId === playerId).slice(-12).reverse();
  byId('campaign-events').innerHTML = entries.map(event => `<li>${escapeHtml(text('year', { value: format(event.year) }))} — ${escapeHtml(text(event.key, {
    system: findSystem(event.systemId)?.name,
    attacker: factionName(event.attackerId),
    achievement: text(`${event.achievement}Achievement`),
    threshold: format(event.threshold ?? 0),
    reward: text(event.resource ?? 'credits', { value: format(event.amount ?? 0) }),
  }))}</li>`).join('') || `<li>${text('noCampaignEvents')}</li>`;
}

function updateFlightForm() {
  const select = byId('destination');
  if (!select) return;
  const fleet = selectedFleet() ?? playerFleet(findSystem(selectedSystemId));
  if (!fleet || fleet.ownerId !== playerId) return;
  const targets = visibleFleets(state, playerId).filter(target => !target.systemId && target.id !== fleet.id);
  const signature = targets.map(target => target.id).join();
  if (select.dataset.targets !== signature) {
    const systems = state.systems.filter(system => system.id !== fleet.systemId)
      .sort((first, second) => distance(fleet, first) - distance(fleet, second));
    const nearestColony = fleet.systemId && systems.find(system => !system.ownerId && system.bodies.some(body => body.capacity));
    const previous = select.value || fleet.followId || fleet.targetId || nearestColony?.id;
    const option = (id, label) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`;
    select.innerHTML = `<optgroup label="${text('systemTargets')}">${systems.map(system => option(system.id, system.name)).join('')}</optgroup>
      ${targets.length ? `<optgroup label="${text('fleetTargets')}">${targets.map(target =>
      option(target.id, text('fleetTarget', { fleet: target.id, name: factionName(target.ownerId) }))).join('')}</optgroup>` : ''}`;
    if ([...select.options].some(entry => entry.value === previous)) select.value = previous;
    select.dataset.targets = signature;
  }
  const target = targets.find(candidate => candidate.id === select.value);
  const destination = target ?? findSystem(select.value);
  const lightYears = distance(fleet, destination);
  byId('flight-distance').textContent = target ? text('fleetDistance', { distance: format(lightYears) })
    : text('flight', { distance: format(lightYears), years: format(lightYears / shipSpeed(faction())) });
  byId('flight-submit').textContent = text(target ? (target.ownerId === playerId ? 'rendezvous' : 'intercept')
    : fleet.systemId ? 'launch' : 'redirect');
  if (byId('ship-count')) byId('ship-count').max = fleet.shipCount;
  if (byId('stop-order')) byId('stop-order').disabled = !fleet.targetId && !fleet.followId;
}

function renderLive() {
  renderCampaign();
  byId('year').textContent = text('year', { value: format(state.year) });
  byId('credits').textContent = text('credits', { value: format(faction().credits) });
  byId('science').textContent = text('science', { value: format(faction().science) });
  byId('pause').textContent = text(state.paused ? 'resume' : 'pause');
  byId('speed').textContent = `×${state.speed}`;
  const system = findSystem(selectedSystemId);

  if (view === 'research') {
    updateResearchView(researchView, faction(), { text, format, percent });
    return;
  }
  if (view === 'system') {
    const mine = system.ownerId === playerId;
    const stats = publicStats(system);
    updateSystemView(systemView, system, mine ? faction() : undefined,
      system.ownerId && !mine ? stats.garrison : (playerFleet(system)?.shipCount ?? 0), colonyDonor(system),
      { text, format, percent, alert: systemAlert(system), contested: !system.ownerId && stats.occupiers.length > 1 });
    return;
  }

  const describeFleet = fleet => `${text('ships', { count: fleet.shipCount })} · ${fleet.ownerId === playerId ? fleetStatus(fleet) : factionName(fleet.ownerId)}`;
  map.update(visibleFleets(state, playerId), selectedFleetId ?? selectedSystemId,
    { describeFleet, hasRoom, color: factionColor, danger: isDangerous, playerId });
  if (preview) updatePreview();
  const fleet = selectedFleet();
  if (fleet) {
    const mine = fleet.ownerId === playerId;
    byId('fleet-size').textContent = `▲ ${text(mine ? 'ships' : 'detectedFleet', { count: detectedShips(state, playerId, fleet) })}`;
    byId('fleet-status').textContent = mine ? fleetStatus(fleet) : factionName(fleet.ownerId);
    byId('fleet-eta').textContent = mine && fleet.targetId
      ? text('arrival', { value: format(distance(fleet, findSystem(fleet.targetId)) / shipSpeed(faction())) }) : '';
  } else {
    const stats = systemStats(system);
    for (const cell of inspector.querySelectorAll('[data-stat]')) cell.textContent = stats[cell.dataset.stat][1];
    const alert = byId('inspector-alert');
    alert.textContent = systemAlert(system);
    alert.hidden = !alert.textContent;
  }
  updateFlightForm();
}

function showView(nextView) {
  view = nextView;
  for (const [name, element] of Object.entries(views)) {
    element.hidden = view !== name;
    byId(`${name}-tab`).setAttribute('aria-pressed', String(view === name));
  }
  if (view === 'galaxy') map.draw();
  if (state) {
    renderSelection();
    renderLive();
  }
}

function enterGame() {
  selectedSystemId = state.systems[0].id;
  selectedFleetId = null;
  drawnEvents = null;
  showPreview(null);
  byId('game').hidden = false;
  for (const name of Object.keys(views)) byId(`${name}-tab`).disabled = false;
  showView('galaxy');
  map.mount(state.systems);
  renderLive();
}

function tick() {
  const now = performance.now();
  const elapsed = now - lastTick;
  lastTick = now;
  if (!state || state.paused || document.hidden || menu.open) return;
  const selected = selectedFleet();
  const watched = findSystem(selectedSystemId);
  const signature = () => [watched.ownerId, watched.station?.id, playerFleet(watched)?.id].join();
  const before = signature();
  const previousOutcome = state.outcome;
  advanceGame(state, elapsed / 1000 * state.speed / config.secondsPerYear);
  if (selectedFleetId && (!selectedFleet() || selected?.systemId)) {
    selectedFleetId = null;
    if (selected?.ownerId === playerId && (selected.systemId || !findFleet(selected.id)) && selected.targetId) selectedSystemId = selected.targetId;
    else if (selected?.ownerId === playerId && selected.systemId) selectedSystemId = selected.systemId;
    renderSelection();
  } else if (before !== signature() && !selectedFleetId && view !== 'research') renderSelection();
  if (!previousOutcome && state.outcome) {
    state.paused = true;
    save();
  }
  renderLive();
  if (now - lastSaved > 3000) save();
}

const orderNotices = { launch: 'fleetLaunched', redirect: 'fleetRedirected', stop: 'fleetStopped',
  colonize: 'colonyFounded', buildStation: 'stationBuilt', construct: 'buildingQueued',
  buildShips: 'shipsQueued', cancelProduction: 'productionCancelled', research: 'researchAdvanced', followFleet: 'fleetFollowing' };

function submit(actorId, order) {
  if (!state) return { ok: false, error: 'invalidOrder' };
  const result = applyOrder(state, actorId, order);
  if (result.ok) {
    save();
    if (view === 'galaxy' || order.type === 'colonize' || order.type === 'buildStation') renderSelection();
    renderLive();
    if (storageProblem !== 'saveUnavailable') showNotice(orderNotices[order.type]);
  } else showNotice(result.error);
  return result;
}

window.spaceExpansion = factionApi(playerId, () => state, submit);

inspector.addEventListener('change', event => {
  if (event.target.id === 'destination') updateFlightForm();
});
inspector.addEventListener('submit', event => {
  event.preventDefault();
  const fleet = selectedFleet() ?? playerFleet(findSystem(selectedSystemId));
  if (!fleet) return;
  const targetId = byId('destination').value;
  const targetFleet = findFleet(targetId);
  const type = targetFleet ? 'followFleet' : fleet.systemId ? 'launch' : 'redirect';
  window.spaceExpansion.issue({ type, fleetId: fleet.id, targetId, targetFleetId: targetFleet?.id,
    shipCount: byId('ship-count')?.valueAsNumber });
});
inspector.addEventListener('click', event => {
  if (event.target.dataset.action === 'open-system') showView('system');
  if (event.target.dataset.action === 'stop') window.spaceExpansion.issue({ type: 'stop', fleetId: selectedFleetId });
});
systemView.addEventListener('click', event => {
  const { action, body, queue, index } = event.target.closest('button')?.dataset ?? {};
  if (!action) return;
  if (action === 'cancel-production') {
    window.spaceExpansion.issue({ type: 'cancelProduction', systemId: selectedSystemId, queue, index: Number(index) });
    return;
  }
  window.spaceExpansion.issue({ type: action === 'build-station' ? 'buildStation' : 'colonize',
    systemId: selectedSystemId, bodyId: body, source: action === 'settle-population' ? 'population' : 'ships' });
});
systemView.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  window.spaceExpansion.issue(form.id === 'ship-order'
    ? { type: 'buildShips', systemId: selectedSystemId, shipCount: byId('ship-batch').valueAsNumber }
    : { type: 'construct', systemId: selectedSystemId, bodyId: form.dataset.body, building: form.querySelector('select').value });
});
systemView.addEventListener('input', renderLive);
researchView.addEventListener('click', event => {
  const technology = event.target.closest('button')?.dataset.technology;
  if (technology) window.spaceExpansion.issue({ type: 'research', technology });
});

for (const name of Object.keys(views)) byId(`${name}-tab`).addEventListener('click', () => showView(name));
byId('zoom-in').addEventListener('click', () => map.zoom(1.3));
byId('zoom-out').addEventListener('click', () => map.zoom(1 / 1.3));
byId('fit-map').addEventListener('click', map.fit);
byId('continue-campaign').addEventListener('click', () => {
  state.outcomeAcknowledged = true;
  state.paused = false;
  lastTick = performance.now();
  renderLive();
  save();
});
byId('pause').addEventListener('click', () => {
  tick();
  state.paused = !state.paused;
  renderLive();
  save();
});
byId('speed').addEventListener('click', () => {
  tick();
  state.speed = config.timeSpeeds[(config.timeSpeeds.indexOf(state.speed) + 1) % config.timeSpeeds.length];
  renderLive();
  save();
});

function openMenu() {
  if (!byId('game').hidden) {
    tick();
    save();
  }
  byId('continue').hidden = !state;
  menu.showModal();
}

byId('menu-button').addEventListener('click', openMenu);
byId('continue').addEventListener('click', () => menu.close());
menu.addEventListener('cancel', event => {
  if (!state) event.preventDefault();
});
menu.addEventListener('close', () => { lastTick = performance.now(); });
byId('language').addEventListener('change', event => {
  languagePreference = event.target.value;
  try {
    localStorage.setItem(languageKey, languagePreference);
  } catch {
    showStorageProblem('saveUnavailable');
  }
  localize();
});
byId('new-game').addEventListener('submit', event => {
  event.preventDefault();
  if ((state || storageProblem === 'saveUnreadable') && !window.confirm(text('replaceSave'))) return;
  state = createGame({ count: byId('system-count').valueAsNumber, seed: crypto.getRandomValues(new Uint32Array(1))[0],
    opponents: byId('opponent-count').valueAsNumber, difficulty: byId('difficulty').value });
  storageProblem = undefined;
  byId('storage-message').hidden = true;
  menu.close();
  enterGame();
  save();
});

document.addEventListener('visibilitychange', () => {
  lastTick = performance.now();
  if (document.hidden) save();
});
window.addEventListener('pagehide', save);
load();
byId('language').value = languagePreference;
const countInput = byId('system-count');
countInput.min = config.systemCount.min;
countInput.max = config.systemCount.max;
countInput.value = state?.systems.length ?? config.systemCount.default;
const opponentsInput = byId('opponent-count');
opponentsInput.value = conflict.opponents.default;
function updateSetupLimits() {
  if (!countInput.validity.valid) return;
  opponentsInput.max = maxOpponents(countInput.valueAsNumber);
  if (opponentsInput.valueAsNumber > Number(opponentsInput.max)) opponentsInput.value = opponentsInput.max;
}
countInput.addEventListener('input', updateSetupLimits);
updateSetupLimits();
localize();
openMenu();
if (state) enterGame();
else for (const name of Object.keys(views)) byId(`${name}-tab`).disabled = true;
setInterval(tick, 100);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Offline setup failed:', error));
}
