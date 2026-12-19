import { gameConfig as config } from '../config/game.js';
import { distance } from './galaxy.js';
import { applyOrder, advanceGame, colonyDonor, createGame, dockedFleet, factionApi, loadGame, playerId } from './game.js';
import { freeSlots, shipSpeed, sites, systemOutput } from './development.js';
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
    renderSelection();
    renderLive();
  }
}

const format = value => decimal.format(value);
const percent = value => percentage.format(value);
const faction = () => state.factions[playerId];
const findSystem = id => state.systems.find(system => system.id === id);
const findFleet = id => state.fleets.find(fleet => fleet.id === id);
const playerFleet = system => dockedFleet(state, playerId, system.id);
const population = system => system.bodies.reduce((total, body) => total + body.population, system.station?.population ?? 0);
function systemStats(system) {
  return [
    [text('population'), format(population(system))],
    [text('garrison'), playerFleet(system)?.shipCount ?? 0],
    [text('defenses'), format(systemOutput(system, state.factions[system.ownerId]).defense)],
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
  mapPreview.textContent = [system.name, ...systemStats(system).map(([label, value]) => `${label}: ${value}`)].join(' · ');
  const maxLeft = byId('galaxy-map').clientWidth - mapPreview.offsetWidth - 8;
  mapPreview.style.left = `${Math.max(8, Math.min(maxLeft, preview.marker.offsetLeft + 16))}px`;
  mapPreview.style.top = `${Math.max(8, preview.marker.offsetTop - mapPreview.offsetHeight - 12)}px`;
}

function fleetStatus(fleet) {
  if (!fleet.targetId) return text('stopState');
  const target = findSystem(fleet.targetId);
  const key = target.ownerId === playerId ? 'movingOwn' : target.ownerId ? 'movingEnemy' : 'movingNeutral';
  return text(key, { name: target.name });
}

function orderForm(fleet) {
  const destinations = state.systems.filter(system => system.id !== fleet.systemId)
    .sort((first, second) => distance(fleet, first) - distance(fleet, second));
  const choices = destinations.map(system => `<option value="${escapeHtml(system.id)}"
    ${system.id === fleet.targetId ? 'selected' : ''}>${escapeHtml(system.name)}</option>`).join('');
  return `<form id="flight-order">
    <label class="field" for="destination">${text('destination')}
      <select id="destination" required>${choices}</select>
    </label>
    <p id="flight-distance" class="muted"></p>
    ${fleet.systemId ? `<label class="field" for="ship-count">${text('shipCount')}
      <input id="ship-count" type="number" min="1" max="${fleet.shipCount}"
        value="${Math.min(config.colonyShipCost, fleet.shipCount)}" required>
      </label>` : ''}
    <div class="actions">
      <button type="submit" class="primary">${text(fleet.systemId ? 'launch' : 'redirect')}</button>
      ${fleet.targetId ? `<button type="button" data-action="stop">${text('stop')}</button>` : ''}
    </div>
  </form>`;
}

function renderInspector() {
  const fleet = findFleet(selectedFleetId);
  if (fleet) {
    inspector.innerHTML = `<span class="eyebrow">▲ ${text('ships', { count: fleet.shipCount })}</span>
      <h1 id="fleet-status"></h1><p id="fleet-eta" class="muted"></p>${orderForm(fleet)}`;
    return;
  }

  const system = findSystem(selectedSystemId);
  const garrison = playerFleet(system);
  const visited = state.factions[playerId].visited.includes(system.id);
  const stats = systemStats(system).map(([label, value], index) =>
    `<div><dt>${label}</dt><dd data-stat="${index}">${value}</dd></div>`).join('');
  inspector.innerHTML = `<span class="eyebrow ${system.ownerId ? 'owned-text' : ''}">${text(system.ownerId ? 'owned' : 'neutral')}</span>
    <h1>${escapeHtml(system.name)}</h1>
    <p class="muted">${text(system.kind)} · ${text(visited ? 'visited' : 'visitPending')}</p>
    <dl class="stats">${stats}</dl>
    <button type="button" data-action="open-system">${text('openSystem')}</button>
    ${garrison ? orderForm(garrison) : ''}`;
}

function renderSelection() {
  if (view === 'galaxy') renderInspector();
  else if (view === 'research') renderResearchView(researchView, text);
  else {
    const system = findSystem(selectedSystemId);
    renderSystemView(systemView, system, system.ownerId === playerId, text);
  }
}

function updateFlightDistance() {
  const element = byId('flight-distance');
  if (!element) return;
  const fleet = findFleet(selectedFleetId) ?? playerFleet(findSystem(selectedSystemId));
  const destination = findSystem(byId('destination').value);
  if (!fleet || !destination) return;
  const lightYears = distance(fleet, destination);
  element.textContent = text('flight', { distance: format(lightYears), years: format(lightYears / shipSpeed(faction())) });
}

function renderLive() {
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
    updateSystemView(systemView, system, system.ownerId === playerId ? faction() : undefined,
      playerFleet(system)?.shipCount ?? 0, colonyDonor(system), { text, format, percent });
    return;
  }

  map.update(state, selectedFleetId ?? selectedSystemId, fleet => `${text('ships', { count: fleet.shipCount })} · ${fleetStatus(fleet)}`, hasRoom);
  if (preview) updatePreview();
  const fleet = findFleet(selectedFleetId);
  if (fleet) {
    byId('fleet-status').textContent = fleetStatus(fleet);
    byId('fleet-eta').textContent = fleet.targetId
      ? text('arrival', { value: format(distance(fleet, findSystem(fleet.targetId)) / shipSpeed(faction())) }) : '';
  } else {
    const stats = systemStats(system);
    for (const cell of inspector.querySelectorAll('[data-stat]')) cell.textContent = stats[cell.dataset.stat][1];
  }
  updateFlightDistance();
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
  const selected = findFleet(selectedFleetId);
  const target = selected?.targetId;
  const dockedBefore = playerFleet(findSystem(selectedSystemId))?.shipCount;
  advanceGame(state, elapsed / 1000 * state.speed / config.secondsPerYear);
  if (target && (selected.systemId || !findFleet(selectedFleetId))) {
    selectedFleetId = null;
    selectedSystemId = target;
    renderSelection();
  } else if (dockedBefore !== playerFleet(findSystem(selectedSystemId))?.shipCount && !selectedFleetId && view === 'galaxy') {
    renderInspector();
  }
  renderLive();
  if (now - lastSaved > 3000) save();
}

const orderNotices = { launch: 'fleetLaunched', redirect: 'fleetRedirected', stop: 'fleetStopped',
  colonize: 'colonyFounded', buildStation: 'stationBuilt', construct: 'buildingQueued',
  buildShips: 'shipsQueued', cancelProduction: 'productionCancelled', research: 'researchAdvanced' };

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
  if (event.target.id === 'destination') updateFlightDistance();
});
inspector.addEventListener('submit', event => {
  event.preventDefault();
  const fleet = findFleet(selectedFleetId) ?? playerFleet(findSystem(selectedSystemId));
  window.spaceExpansion.issue({ type: fleet.systemId ? 'launch' : 'redirect', fleetId: fleet.id,
    targetId: byId('destination').value, shipCount: byId('ship-count')?.valueAsNumber });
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
  state = createGame({ count: byId('system-count').valueAsNumber, seed: crypto.getRandomValues(new Uint32Array(1))[0] });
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
localize();
openMenu();
if (state) enterGame();
else for (const name of Object.keys(views)) byId(`${name}-tab`).disabled = true;
setInterval(tick, 100);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Offline setup failed:', error));
}
