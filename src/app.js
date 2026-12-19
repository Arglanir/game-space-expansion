import { gameConfig as config } from '../config/game.js';
import { distance } from './galaxy.js';
import { applyOrder, colonyDonor, createGame, dockedFleet, factionApi, moveFleetsAndGrow, playerId, saveVersion } from './game.js';
import { resolveLanguage, translator } from './i18n.js';
import { galaxyMap } from './map.js';

const saveKey = 'space-expansion.save';
const languageKey = 'space-expansion.language';
const byId = id => document.getElementById(id);
const menu = byId('menu');
const inspector = byId('inspector');
const systemView = byId('system-view');
const mapPreview = byId('map-preview');
let languagePreference = 'auto';
let language = 'en';
let text = translator(language);
let decimal = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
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
    const saved = JSON.parse(raw);
    if (saved?.version !== saveVersion || !saved.systems?.length || !Array.isArray(saved.fleets)
      || !saved.factions?.[playerId] || !config.timeSpeeds.includes(saved.speed)) {
      storageProblem = 'saveUnreadable';
      return;
    }
    state = saved;
  } catch (error) {
    storageProblem = error instanceof SyntaxError ? 'saveUnreadable' : 'saveUnavailable';
  }
}

function localize() {
  language = resolveLanguage(languagePreference, navigator.languages);
  text = translator(language);
  decimal = new Intl.NumberFormat(language, { maximumFractionDigits: 1 });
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
const findSystem = id => state.systems.find(system => system.id === id);
const findFleet = id => state.fleets.find(fleet => fleet.id === id);
const playerFleet = system => dockedFleet(state, playerId, system.id);
const population = system => system.bodies.reduce((total, body) => total + body.population, system.station?.population ?? 0);
const unlocked = body => Math.floor(body.population);
const escapeHtml = value => String(value).replace(/[&<>"']/g, character => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

function systemStats(system) {
  return [
    [text('population'), format(population(system))],
    [text('garrison'), playerFleet(system)?.shipCount ?? 0],
    [text('defenses'), 0],
  ];
}

function hasRoom(system) {
  // Every unlocked slot is free until building construction is implemented.
  return Boolean(system.ownerId && (system.station
    || system.bodies.some(body => body.capacity > 0)));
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

function renderSystem() {
  const system = findSystem(selectedSystemId);
  const rows = system.bodies.map(body => `<li class="body-row ${body.parentId ? 'moon-row' : ''}">
    <span class="body-glyph ${escapeHtml(body.type)}" style="--body-hue:${Number(body.hue)}" aria-hidden="true"></span>
    <div class="body-data">
      <span class="eyebrow">${text(body.type)}</span>
      <h2>${escapeHtml(body.name)}</h2>
      <p class="muted" data-body-info="${escapeHtml(body.id)}"></p>
      ${body.capacity && !body.population ? `<div class="actions">
        <button type="button" data-action="settle-ships" data-body="${escapeHtml(body.id)}">${text('settleShips', { count: config.colonyShipCost })}</button>
        ${system.ownerId === playerId ? `<button type="button" data-action="settle-population" data-body="${escapeHtml(body.id)}">${text('settlePopulation')}</button>` : ''}
      </div>` : ''}
    </div>
  </li>`).join('');
  systemView.innerHTML = `<header class="system-header">
      <div><span class="eyebrow">${text(system.kind)}</span><h1>${escapeHtml(system.name)}</h1></div>
      <p id="system-summary" class="muted"></p>
    </header>
    ${rows ? `<ul class="body-list">${rows}</ul>` : `<p>${text('noSurface')}</p>`}
    ${system.station ? `<div class="station-row"><span aria-hidden="true">✧</span> ${text('station')} · ${text('slots', { unlocked: 1, capacity: 1 })}</div>`
      : `<div class="station-row"><button type="button" data-action="build-station">${text('buildStation', { count: config.stationShipCost })}</button>
      ${!rows && !playerFleet(system) ? `<p class="muted">${text('scientificHint')}</p>` : ''}</div>`}`;
}

function renderSelection() {
  if (view === 'galaxy') renderInspector();
  else renderSystem();
}

function updateFlightDistance() {
  const element = byId('flight-distance');
  if (!element) return;
  const fleet = findFleet(selectedFleetId) ?? playerFleet(findSystem(selectedSystemId));
  const destination = findSystem(byId('destination').value);
  if (!fleet || !destination) return;
  const lightYears = distance(fleet, destination);
  element.textContent = text('flight', { distance: format(lightYears), years: format(lightYears / config.shipSpeed) });
}

function renderLive() {
  byId('year').textContent = text('year', { value: format(state.year) });
  byId('science').textContent = text('science', { value: format(state.factions[playerId].science) });
  byId('pause').textContent = text(state.paused ? 'resume' : 'pause');
  byId('speed').textContent = `×${state.speed}`;
  const system = findSystem(selectedSystemId);

  if (view === 'system') {
    const ships = playerFleet(system)?.shipCount ?? 0;
    const energy = system.bodies.filter(body => body.population > 0).length + (system.station ? 1 : 0);
    byId('system-summary').textContent = `${text('garrison')}: ${ships} · ${text('energy')}: ${energy}`;
    for (const info of systemView.querySelectorAll('[data-body-info]')) {
      const body = system.bodies.find(candidate => candidate.id === info.dataset.bodyInfo);
      info.textContent = body.population ? `${text('population')}: ${format(body.population)} · ${text('slots', {
        unlocked: unlocked(body), capacity: body.capacity,
      })}` : body.capacity ? text('uncolonized') : text('noSurface');
    }
    const donor = colonyDonor(system);
    for (const button of systemView.querySelectorAll('[data-action]')) {
      if (button.dataset.action === 'settle-population') button.disabled = !donor;
      else button.disabled = ships < (button.dataset.action === 'build-station' ? config.stationShipCost : config.colonyShipCost);
    }
    return;
  }

  map.update(state, selectedFleetId ?? selectedSystemId, fleet => `${text('ships', { count: fleet.shipCount })} · ${fleetStatus(fleet)}`, hasRoom);
  if (preview) updatePreview();
  const fleet = findFleet(selectedFleetId);
  if (fleet) {
    byId('fleet-status').textContent = fleetStatus(fleet);
    byId('fleet-eta').textContent = fleet.targetId
      ? text('arrival', { value: format(distance(fleet, findSystem(fleet.targetId)) / config.shipSpeed) }) : '';
  } else {
    const stats = systemStats(system);
    for (const cell of inspector.querySelectorAll('[data-stat]')) cell.textContent = stats[cell.dataset.stat][1];
  }
  updateFlightDistance();
}

function showView(nextView) {
  view = nextView;
  byId('galaxy-view').hidden = view !== 'galaxy';
  systemView.hidden = view !== 'system';
  byId('galaxy-tab').setAttribute('aria-pressed', String(view === 'galaxy'));
  byId('system-tab').setAttribute('aria-pressed', String(view === 'system'));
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
  byId('galaxy-tab').disabled = false;
  byId('system-tab').disabled = false;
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
  moveFleetsAndGrow(state, elapsed / 1000 * state.speed / config.secondsPerYear);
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
  colonize: 'colonyFounded', buildStation: 'stationBuilt' };

function submit(actorId, order) {
  if (!state) return { ok: false, error: 'invalidOrder' };
  const result = applyOrder(state, actorId, order);
  if (result.ok) {
    save();
    renderSelection();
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
  const { action, body } = event.target.dataset;
  if (!action) return;
  window.spaceExpansion.issue({ type: action === 'build-station' ? 'buildStation' : 'colonize',
    systemId: selectedSystemId, bodyId: body, source: action === 'settle-population' ? 'population' : 'ships' });
});

byId('galaxy-tab').addEventListener('click', () => showView('galaxy'));
byId('system-tab').addEventListener('click', () => showView('system'));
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
else {
  byId('galaxy-tab').disabled = true;
  byId('system-tab').disabled = true;
}
setInterval(tick, 100);

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Offline setup failed:', error));
}
