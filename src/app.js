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
import { achievementLimits, nextAchievementThreshold } from './campaign.js';
import { publicSystem } from './combat.js';
import { distance } from './galaxy.js';
import { applyOrder, advanceGame, colonyDonor, createGame, createScenario, dockedFleet, factionApi, loadGame, maxOpponents, playerId } from './game.js';
import { bestColonySite, climate, freeSlots, sciencePurchaseQuote, shipBudget, shipSpeed, sites, stationCost, technologyMultiplier } from './development.js';
import { development } from '../config/development.js';
import { comparableVisibility, detectedShips, pursuitPoint, visibleFleets } from './fleets.js';
import { icon, renderResearchView, renderSystemView, updateResearchView, updateSystemView } from './development-view.js';
import { escapeHtml, resolveLanguage, scenarioBriefing, translator } from './i18n.js';
import { galaxyMap } from './map.js';
import { gameMusic } from './music.js';
import { renderRulesView } from './rules-view.js';
import { scenarios } from './scenarios.js';
import { combineStatistics } from './statistics.js';

const saveKey = 'space-expansion.save';
const languageKey = 'space-expansion.language';
const showTextKey = 'space-expansion.show-text';
const musicVolumeKey = 'space-expansion.music-volume';
const musicUseSamplesKey = 'space-expansion.music-use-samples';
const scenarioRecordsKey = 'space-expansion.scenario-records';
const byId = id => document.getElementById(id);
const menu = byId('menu');
const menuBack = byId('menu-back');
const menuPages = new Map([...menu.querySelectorAll('[data-menu-page]')].map(page => [page.dataset.menuPage, page]));
const inspector = byId('inspector');
const mapViewport = byId('galaxy-map');
const systemView = byId('system-view');
const researchView = byId('research-view');
const fleetView = byId('fleets-view');
const views = { galaxy: byId('galaxy-view'), system: systemView, research: researchView,
  fleets: fleetView, journal: byId('journal-view') };
const commandBar = byId('command-bar');
const mapPreview = byId('map-preview');
let languagePreference = 'auto';
let language = 'en';
let text = translator(language);
let decimal;
let percentage;
let state = null;
let showText = true;
let scenarioRecords = {};
let statisticsHistory;
let selectedScenarioId;
let selectedSystemId = 's1';
let selectedFleetId = null;
let preview = null;
let view = 'galaxy';
let lastTick = performance.now();
let lastSaved = lastTick;
let storageProblem;
let noticeTimer;
let drawnEvents;
let drawnAchievementLimits;
let panelMode;
let panelOpener;
let overlaps = [];
let orderDraft;
let rosterSignature;
let commandsMarkup;
let alerts = [];
let autoPause = false;
let musicVolume = 10;
let musicUseSamples = true;
let musicCombat = false;
const music = gameMusic();

function syncMusic() {
  if (!state) return;
  const moving = state.fleets.filter(fleet => fleet.ownerId === playerId && (fleet.targetId || fleet.followId)).length;
  music.update(musicCombat, moving);
}

function resumeMusic(reset = false) {
  if (!state) return;
  music.start({ reset, ended: Boolean(state.outcome && !state.outcomeAcknowledged) });
  syncMusic();
  music.setHidden(document.hidden || menu.open);
}

const map = galaxyMap(mapViewport, {
  select: pickMarker,
  dragSource: id => {
    if (id !== (selectedFleetId ?? selectedSystemId)) return undefined;
    const fleet = selectedFleet() ?? playerFleet(findSystem(selectedSystemId));
    return fleet?.ownerId === playerId ? fleet.id : undefined;
  },
  dropOrder: (sourceId, targets) => {
    const fleet = findFleet(sourceId);
    const targetId = targets.find(id => id !== sourceId && id !== fleet?.systemId
      && (!findFleet(id) || !findFleet(id).systemId));
    if (fleet && targetId) startOrder({ sourceId, targetId });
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
  if (!state) return true;
  lastSaved = performance.now();
  try {
    const id = state.scenario?.id;
    const time = state.outcome?.year;
    if (id && state.outcome?.winnerId === playerId && time < (scenarioRecords[id] ?? Infinity)) {
      const records = { ...scenarioRecords, [id]: time };
      localStorage.setItem(scenarioRecordsKey, JSON.stringify(records));
      scenarioRecords = records;
    }
    // Store the current game and past totals together to avoid counting a game twice.
    localStorage.setItem(saveKey, JSON.stringify({ ...state, statisticsHistory }));
  } catch {
    if (storageProblem !== 'saveUnavailable') showNotice('saveUnavailable');
    showStorageProblem('saveUnavailable');
    return false;
  }
  return true;
}

function loadScenarioRecords() {
  try {
    const records = JSON.parse(localStorage.getItem(scenarioRecordsKey)) ?? {};
    scenarioRecords = Object.fromEntries(Object.keys(scenarios).filter(id =>
      Number.isFinite(records[id]) && records[id] >= 0).map(id => [id, records[id]]));
  } catch {
    scenarioRecords = {};
  }
}

function load() {
  try {
    languagePreference = localStorage.getItem(languageKey) ?? 'auto';
    showText = localStorage.getItem(showTextKey) !== 'false';
    autoPause = localStorage.getItem('space-expansion.auto-pause') === 'true';
    const savedVolume = Number(localStorage.getItem(musicVolumeKey) ?? musicVolume);
    if (Number.isFinite(savedVolume)) musicVolume = Math.min(100, Math.max(0, savedVolume));
    musicUseSamples = localStorage.getItem(musicUseSamplesKey) !== 'false';
    const raw = localStorage.getItem(saveKey);
    if (!raw) return;
    const saved = JSON.parse(raw);
    if (saved) {
      const { statisticsHistory: history, ...game } = saved;
      statisticsHistory = history;
      state = loadGame(game);
      musicCombat = Boolean(state?.systems.some(system => system.ownerId === playerId && system.pirates > 0));
    }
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
  for (const element of document.querySelectorAll('[data-label]')) {
    const label = text(element.dataset.label);
    element.setAttribute('aria-label', label);
    if (element.classList.contains('view-button')) element.title = label;
  }
  renderRulesView(byId('rules-content'), { language, text, format });
  if (menu.dataset.page === 'successes') renderStatistics();
  if (storageProblem) showStorageProblem(storageProblem);
  if (!byId('game').hidden) {
    drawnEvents = null;
    rosterSignature = undefined;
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
const population = system => sites(system).reduce((total, body) => total + body.population, 0);
const factionName = id => id === playerId ? text('yourEmpire') : state.factions[id]?.name ?? '';
const factionColor = id => state.factions[id]?.color ?? '';
const publicStats = system => publicSystem(state, playerId, system);
const visited = system => system.ownerId === playerId || faction().visited.includes(system.id);
const fleetLabel = fleet => fleet.name || fleet.id;
const fleetPower = count => count * technologyMultiplier(faction(), 'fleetStrength');
const budgetFor = system => shipBudget(state.systems, playerId, faction(), system);

function chooseMarker(id) {
  const fleet = findFleet(id);
  selectedFleetId = fleet ? id : null;
  if (!fleet || fleet.systemId) selectedSystemId = fleet?.systemId ?? id;
  showPreview(null);
  renderSelection();
  renderLive();
}

function startOrder(draft) {
  panelMode = 'order';
  orderDraft = draft;
  renderSelection();
  renderLive();
  focusPanel();
}

function focusPanel() {
  if (inspector.hidden) mapViewport.focus({ preventScroll: true });
  else {
    const control = inspector.querySelector('#destination, #quick-batch:not(:disabled)')
      ?? inspector.querySelector('button:not(:disabled), h1');
    if (control) control.focus();
    else focusCommand('close-panel');
  }
}

function focusCommand(action) {
  const buttons = [...commandBar.querySelectorAll('button:not(:disabled)')];
  (buttons.find(button => button.dataset.action === action)
    ?? buttons.find(button => button.dataset.action === 'info'))?.focus();
}

function clearPanel() {
  panelMode = undefined;
  orderDraft = undefined;
  panelOpener = undefined;
}

function closePanel() {
  const opener = panelOpener;
  clearPanel();
  renderSelection();
  renderLive();
  focusCommand(opener);
}

function pickMarker(candidates) {
  if (orderDraft?.pick === 'target') {
    const fleet = findFleet(orderDraft.sourceId);
    if (!fleet) return;
    const targetId = candidates.find(id => id !== fleet?.id && id !== fleet?.systemId && !findFleet(id)?.systemId);
    if (targetId) startOrder({ sourceId: fleet.id, targetId });
    return;
  }
  if (orderDraft?.pick === 'source') {
    const source = candidates.map(id => findFleet(id) ?? (findSystem(id) && playerFleet(findSystem(id))))
      .find(fleet => fleet?.ownerId === playerId && fleet.systemId !== orderDraft.targetId);
    if (source) startOrder({ ...orderDraft, sourceId: source.id, pick: null });
    return;
  }
  const current = selectedFleetId ?? selectedSystemId;
  const sameGroup = candidates.length === overlaps.length && candidates.every(id => overlaps.includes(id));
  if (!sameGroup) overlaps = candidates;
  const index = sameGroup ? overlaps.indexOf(current) : -1;
  if (panelMode !== 'info') clearPanel();
  chooseMarker(overlaps[(index + 1) % overlaps.length]);
}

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
  return false;
  return system.bodies.some(body => body.capacity > 0 && !body.population)
    && Boolean(colonyDonor(system) || (playerFleet(system)?.shipCount ?? 0) >= config.colonyShipCost);

}

function fleetConstructionState(system) {
  if (system.ownerId !== playerId) return 'none';
  if (sites(system).some(body => body.buildings.some(b => b == 'shipyard'))) {
    if (system.shipQueue.length > 0) return 'assembling'
    return 'free'
  }
}

function hasDefense(system) {
  if (system.ownerId !== playerId) return false;
  if (sites(system).some(body => body.buildings.some(b => b == 'defense'))) return true;
  return false;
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
    if (target) return text(target.ownerId === fleet.ownerId ? 'rendezvousOrder' : 'interceptOrder', { fleet: fleetLabel(target.ownerId === playerId ? target : { id: target.id }) });
  }
  if (fleet.systemId) return text('dockedAt', { system: findSystem(fleet.systemId).name });
  if (!fleet.targetId) return text('stopState');
  const target = findSystem(fleet.targetId);
  const key = target.ownerId === playerId ? 'movingOwn' : target.ownerId ? 'movingEnemy' : 'movingNeutral';
  return text(key, { name: target.name });
}

function orderForm(fleet) {
  return `<form id="flight-order">
    <p>${escapeHtml(fleetLabel(fleet))}</p>
    <button type="button" data-action="pick-target">${text('pickTarget')}</button>
    <label class="field" for="destination">${text('destination')}<select id="destination" required></select></label>
    <p id="flight-distance" class="muted"></p>
    ${fleet.systemId ? `<label class="field" for="ship-count">${text('shipCount')}
      <input id="ship-count" type="range" min="1" max="${fleet.shipCount}"
        value="${Math.min(config.colonyShipCost, fleet.shipCount)}" required>
      </label>` : ''}
    <p id="flight-consequences" class="muted"></p>
    <div class="actions">
      <button type="submit" class="primary" id="flight-submit"></button>
      ${!fleet.systemId ? `<button type="button" id="stop-order" data-action="stop">${text('stop')}</button>` : ''}
    </div>
  </form>`;
}

function renderInspector() {
  inspector.hidden = !panelMode || orderDraft?.pick === 'source' || Boolean(orderDraft?.mapOnly);
  if (inspector.hidden) return;
  const source = findFleet(orderDraft?.sourceId);
  const system = findSystem(selectedSystemId);
  if (panelMode === 'order') {
    inspector.innerHTML = source ? `${orderDraft.pick ? `<p>${text('pickTargetHint')}</p>` : ''}${orderForm(source)}`
      : `<p>${text('pickSourceHint')}</p>`;
    return;
  }
  if (panelMode === 'build') {
    inspector.innerHTML = `<form id="quick-build"><label class="field">${text('shipBatch')}<input type="range" id="quick-batch" min="1"></label>
      <p id="quick-cost"></p><button type="submit">${text('queueShips')}</button></form>`;
    return;
  }
  if (panelMode === 'colonize') {
    inspector.innerHTML = `<p id="colony-preview"></p><button type="button" data-action="confirm-colony">${text('colonizeHere')}</button>`;
    return;
  }
  const fleet = selectedFleet();
  if (fleet) {
    const mine = fleet.ownerId === playerId;
    inspector.innerHTML = `<span class="eyebrow" id="fleet-size"></span>
      <h1 tabindex="-1">${escapeHtml(mine ? fleetLabel(fleet) : fleet.id)}</h1><p id="fleet-status"></p><p id="fleet-eta" class="muted"></p>
      ${mine ? `<button type="button" data-action="rename-fleet">${text('renameFleet')}</button>` : ''}`;
    return;
  }

  const stats = systemStats(system).map(([label, value], index) =>
    `<div><dt>${label}</dt><dd data-stat="${index}">${value}</dd></div>`).join('');
  const owner = system.ownerId === playerId ? text('owned') : factionName(system.ownerId) || text('neutral');
  inspector.innerHTML = `<span class="eyebrow" style="color:${escapeHtml(factionColor(system.ownerId))}">${escapeHtml(owner)}</span>
    <h1 tabindex="-1">${escapeHtml(system.name)}</h1>
    <p class="muted">${text(system.kind)} · ${text(visited(system) ? 'visited' : 'visitPending')}</p>
    <dl class="stats">${stats}</dl>
    <p id="inspector-alert" class="system-alert" hidden></p>`;
}

function renderSelection() {
  if (view === 'galaxy') {
    const focused = inspector.contains(document.activeElement) ? document.activeElement : null;
    renderInspector();
    if (focused && !inspector.hidden && !focused.isConnected) {
      const replacement = [...inspector.querySelectorAll('button, input, select, h1')].find(element =>
        (focused.id && focused.id === element.id) || (focused.dataset.action && focused.dataset.action === element.dataset.action));
      if (replacement) replacement.focus();
      else focusPanel();
    }
  } else if (view === 'research') renderResearchView(researchView, text, !showText);
  else if (view === 'system') {
    const system = findSystem(selectedSystemId);
    if (visited(system)) renderSystemView(systemView, system, playerId, text, !showText);
    else {
      systemView.dataset.system = system.id;
      systemView.innerHTML = `<header class="system-header"><h1 class="system-heading">${escapeHtml(system.name)}</h1></header>
        <div class="system-details"><p>${text('unexploredInterior')}</p></div>`;
    }
    if (state.systems.some(site => site.ownerId === playerId)) {
      systemView.querySelector('.system-header').insertAdjacentHTML('beforeend', `<div class="actions system-navigation">
        <button type="button" data-action="previous-system" aria-label="${escapeHtml(text('previousColony'))}">‹ <span>${text('previousColony')}</span></button>
        <button type="button" data-action="next-system" aria-label="${escapeHtml(text('nextColony'))}"><span>${text('nextColony')}</span> ›</button></div>`);
    }
  }
}

function renderCommands(system, fleet) {
  const visible = new Set(visibleFleets(state, playerId).map(candidate => candidate.id));
  overlaps = overlaps.filter(id => findSystem(id) || visible.has(id));
  const selectionIndex = overlaps.indexOf(fleet?.id ?? system.id);
  const ships = playerFleet(system)?.shipCount ?? 0;
  const button = (action, label, disabled = false, accessibleLabel = '') => `<button type="button" data-action="${action}"
    ${disabled ? 'disabled' : ''} ${accessibleLabel ? `aria-label="${escapeHtml(accessibleLabel)}"` : ''}>${label}</button>`;
  const targeted = orderDraft?.pick;
  const isMine = fleet?.ownerId === playerId;
  const production = !fleet && system.ownerId === playerId && system.shipQueue.reduce((sum, job) => sum + job.remaining, 0);
  const selected = fleet ? (isMine ? fleetLabel(fleet) : fleet.id) : system.name;
  const info = targeted ? text(targeted === 'source' ? 'pickSourceHint' : 'pickTargetHint') : production ? text('shipsRemaining', { value: production }) : '';
  const colony = !fleet && canQuickColonize(system);
  const html = `<div class="command-heading">${escapeHtml(selected)}${info ? `<small>${escapeHtml(info)}</small>` : ''}</div>
    ${overlaps.length > 1 && selectionIndex >= 0 ? `<span class="muted">${selectionIndex + 1}/${overlaps.length}</span>
      ${button('previous-overlap', '‹', false, text('previousSelection'))}${button('next-overlap', '›', false, text('nextSelection'))}` : ''}
    ${button('info', text('information'))}
    ${fleet ? button(isMine ? 'order' : 'intercept-from', text(isMine ? 'order' : 'interceptWith')) :
    `${button('open-system', text('system'))}${ships ? button('order', text('launch')) : ''}
      ${system.ownerId === playerId ? button('build-ships', text('quickBuild'), !budgetFor(system).maximum) : button('send-here', text('sendHere'))}
      ${colony ? button('quick-colony', text('colonizeHere')) : ''}`}
    ${panelMode ? button('close-panel', text('close')) : ''}`;
  if (commandsMarkup !== html) {
    const focusedAction = commandBar.contains(document.activeElement) && document.activeElement.dataset.action;
    commandsMarkup = html;
    commandBar.innerHTML = html;
    if (focusedAction) focusCommand(focusedAction);
  }
}

function canQuickColonize(system) {
  return !system.ownerId && visited(system) && (playerFleet(system)?.shipCount ?? 0) >= config.colonyShipCost
    && publicStats(system).occupiers.length === 1 && Boolean(bestColonySite(system, faction()));
}

function fleetDestination(fleet) {
  if (fleet.targetId) return findSystem(fleet.targetId);
  // Do not draw a pursuit vector computed from an enemy's secret orders.
  const target = visibleFleets(state, playerId).find(candidate => candidate.id === fleet.followId);
  if (!target || target.ownerId !== playerId) return target;
  return pursuitPoint(state, fleet, target, findSystem(target.targetId), shipSpeed(faction()));
}

function renderRoster() {
  const fleets = state.fleets.filter(fleet => fleet.ownerId === playerId);
  const signature = JSON.stringify(fleets.map(fleet => [fleet.id, fleet.name]));
  if (rosterSignature !== signature) {
    rosterSignature = signature;
    const scrollTop = fleetView.querySelector('.view-content')?.scrollTop ?? 0;
    fleetView.innerHTML = `<h1 id="fleets-title">${text('fleetMenu')}</h1>
      <div class="view-content" role="region" aria-labelledby="fleets-title" tabindex="0"><p id="roster-totals"></p>
      <ul class="fleet-roster">${fleets.map(fleet => `<li data-roster-id="${escapeHtml(fleet.id)}">
        <strong>${escapeHtml(fleetLabel(fleet))}</strong><p class="roster-status"></p>
        <button type="button" data-show-fleet="${escapeHtml(fleet.id)}">${text('showOnMap')}</button>
        <form data-rename-fleet="${escapeHtml(fleet.id)}"><label>${text('fleetName')}
        <input type="text" maxlength="${conflict.fleetNameLength}" value="${escapeHtml(fleet.name ?? '')}"></label>
        <button type="submit">${text('renameFleet')}</button></form></li>`).join('')}</ul></div>`;
    fleetView.querySelector('.view-content').scrollTop = scrollTop;
  }
  const count = fleets.reduce((sum, fleet) => sum + fleet.shipCount, 0);
  byId('roster-totals').textContent = text('fleetTotals', { count: format(count), power: format(fleetPower(count)) });
  for (const row of fleetView.querySelectorAll('[data-roster-id]')) {
    const fleet = findFleet(row.dataset.rosterId);
    const nearest = state.systems.reduce((best, system) => distance(fleet, system) < distance(fleet, best) ? system : best);
    row.querySelector('.roster-status').textContent = `${text('ships', { count: fleet.shipCount })} · ${fleetStatus(fleet)} · ${text('nearestSystem', {
      name: nearest.name, distance: format(distance(fleet, nearest)),
    })}`;
  }
}

function eventText(event, limits) {
  let milestone = '';
  if (event.key === 'achievementEvent') {
    const next = nextAchievementThreshold(event.achievement, event.threshold);
    if (next !== undefined) {
      milestone = next <= limits[event.achievement]
        ? text('nextMilestone', { value: format(next) })
        : text('highestMilestone', { value: format(event.threshold) });
    }
  }
  return text(event.key, {
    system: findSystem(event.systemId)?.name,
    attacker: factionName(event.attackerId),
    achievement: text(`${event.achievement}Achievement`),
    threshold: format(event.threshold ?? 0),
    reward: text(event.resource ?? 'credits', { value: format(event.amount ?? 0) }),
    next: milestone ? ` · ${milestone}` : '',
  });
}

function visibleScenarioTip() {
  if (!state?.outcome && state?.scenario?.tipStatus === 'pending') return scenarios[state.scenario.id].tip.key;
}

function visibleCloakedFleetWarning() {
  return !state?.outcome && state?.cloakedFleetWarning === 'pending';
}

function renderCampaign() {
  const outcome = state.outcome;
  byId('outcome').hidden = !outcome || Boolean(state.outcomeAcknowledged);
  byId('scenario-results').hidden = !state.scenario;
  if (!byId('outcome').hidden) {
    const won = outcome.winnerId === playerId;
    byId('outcome-message').textContent = state.scenario && won
      ? text('scenarioWon', { name: scenarioBriefing(language, state.scenario.id).title, time: format(outcome.year) })
      : text(won ? 'victory' : 'defeat');
  }
  const alert = alerts[0];
  const tip = visibleScenarioTip() || (visibleCloakedFleetWarning() ? 'cloakedFleetsRemain' : null);
  const eventAlert = byId('event-alert');
  const eventOpen = byId('event-open');
  eventAlert.hidden = !alert && !tip;
  eventAlert.classList.toggle('scenario-tip', Boolean(tip));
  if (tip && document.activeElement === eventOpen) byId('event-dismiss').focus();
  eventOpen.hidden = Boolean(tip);
  if (tip || alert) {
    const message = tip ? text(tip) : eventText(alert);
    if (byId('event-text').textContent !== message) byId('event-text').textContent = message;
  }
  if (alert && !tip) {
    const action = text(alert.key === 'arrivalEvent' && canQuickColonize(findSystem(alert.systemId)) ? 'colonizeHere' : 'showEvent');
    if (eventOpen.textContent !== action) eventOpen.textContent = action;
  }
  if (view !== 'journal') return;
  const limits = achievementLimits(state, playerId);
  const signature = Object.values(limits).join();
  if (drawnEvents === state.events.at(-1) && drawnAchievementLimits === signature) return;
  drawnEvents = state.events.at(-1);
  drawnAchievementLimits = signature;
  const entries = state.events.filter(event => event.ownerId === playerId).slice().reverse();
  byId('campaign-events').innerHTML = entries.map(event => {
    const rowClass = event.key === 'achievementEvent' ? ' class="achievement-event"' : '';
    return `<li${rowClass}>${escapeHtml(text('year', { value: format(event.year) }))} — ${escapeHtml(eventText(event, limits))}</li>`;
  }).join('') || `<li>${text('noCampaignEvents')}</li>`;
}

function updateFlightForm() {
  const select = byId('destination');
  if (!select) return;
  const fleet = findFleet(orderDraft?.sourceId);
  if (!fleet || fleet.ownerId !== playerId) return;
  const targets = visibleFleets(state, playerId).filter(target => !target.systemId && target.id !== fleet.id);
  const signature = JSON.stringify(targets.map(target => [target.id, target.name]));
  if (select.dataset.targets !== signature) {
    const systems = state.systems.filter(system => system.id !== fleet.systemId)
      .sort((first, second) => distance(fleet, first) - distance(fleet, second));
    const nearestColony = fleet.systemId && systems.find(system => !system.ownerId && system.kind === 'star');
    const previous = select.value || orderDraft.targetId || fleet.followId || fleet.targetId || nearestColony?.id;
    const option = (id, label) => `<option value="${escapeHtml(id)}">${escapeHtml(label)}</option>`;
    select.innerHTML = `<optgroup label="${text('systemTargets')}">${systems.map(system => option(system.id, system.name)).join('')}</optgroup>
      ${targets.length ? `<optgroup label="${text('fleetTargets')}">${targets.map(target =>
      option(target.id, text('fleetTarget', { fleet: fleetLabel(target), name: factionName(target.ownerId) }))).join('')}</optgroup>` : ''}`;
    if ([...select.options].some(entry => entry.value === previous)) select.value = previous;
    else if (orderDraft.targetId) select.selectedIndex = -1;
    select.dataset.targets = signature;
  }
  const target = targets.find(candidate => candidate.id === select.value);
  const destination = target ?? findSystem(select.value);
  byId('flight-submit').disabled = !destination;
  if (!destination) {
    byId('flight-distance').textContent = text('invalidDestination');
    return;
  }
  const lightYears = distance(fleet, destination);
  byId('flight-distance').textContent = target ? text('fleetDistance', { distance: format(lightYears) })
    : text('flight', { distance: format(lightYears), years: format(lightYears / shipSpeed(faction())) });
  byId('flight-submit').textContent = text(target ? (target.ownerId === playerId ? 'rendezvous' : 'intercept')
    : fleet.systemId ? 'launch' : 'redirect');
  if (byId('ship-count')) byId('ship-count').max = fleet.shipCount;
  const amount = byId('ship-count')?.valueAsNumber ?? fleet.shipCount;
  const remaining = fleet.systemId ? fleet.shipCount - amount : 0;
  const consequence = text('orderShipsPreview', { sent: amount, remaining });
  const cost = !target && !destination.ownerId
    ? (destination.bodies.some(body => body.capacity) ? config.colonyShipCost : stationCost(destination)) : 0;
  const settlement = cost && (amount >= cost ? text('colonizationShipsPreview', { cost, remaining: amount - cost })
    : text('notEnoughToColonize', { cost }));
  byId('flight-consequences').textContent = settlement ? `${consequence} · ${settlement}` : consequence;
  if (byId('stop-order')) byId('stop-order').disabled = !fleet.targetId && !fleet.followId;
}

function updateTimeStat(id, symbol, value) {
  const stat = byId(id);
  const label = text(id, { value: format(value) });
  stat.title = label;
  if (showText) {
    stat.textContent = label;
  } else {
    if (!stat.firstElementChild) stat.innerHTML = `${icon(symbol)}<span aria-hidden="true"></span><span class="visually-hidden"></span>`;
    stat.children[1].textContent = format(value);
    stat.children[2].textContent = label;
  }
}

function renderLive() {
  renderCampaign();
  updateTimeStat('year', 'calendar', state.year);
  updateTimeStat('credits', 'diamond', faction().credits);
  updateTimeStat('science', 'lab', faction().science);
  const pause = byId('pause');
  const pauseLabel = text(state.paused ? 'resume' : 'pause');
  pause.textContent = showText ? pauseLabel : state.paused ? '▶' : '⏸';
  pause.setAttribute('aria-label', pauseLabel);
  pause.title = pauseLabel;
  byId('speed').textContent = `×${state.speed}`;
  const system = findSystem(selectedSystemId);

  if (view === 'fleets') {
    renderRoster();
    return;
  }
  if (view === 'journal') return;
  if (view === 'research') {
    updateResearchView(researchView, faction(), { text, format, percent, compact: !showText, purchaseQuote: sciencePurchaseQuote(state, playerId) });
    return;
  }
  if (view === 'system') {
    if (!visited(system)) return;
    const mine = system.ownerId === playerId;
    const stats = publicStats(system);
    updateSystemView(systemView, system, mine ? faction() : undefined,
      system.ownerId && !mine ? stats.garrison : (playerFleet(system)?.shipCount ?? 0), colonyDonor(system),
      { text, format, percent, alert: systemAlert(system), contested: !system.ownerId && stats.occupiers.length > 1,
         budget: mine ? budgetFor(system) : undefined, compact: !showText });
    return;
  }

  const describeFleet = fleet => `${fleetLabel(fleet)} · ${text('ships', { count: fleet.shipCount })} · ${fleet.ownerId === playerId ? fleetStatus(fleet) : factionName(fleet.ownerId)}`;
  const fleet = selectedFleet();
  const destination = fleet?.ownerId === playerId && fleetDestination(fleet);
  map.update(visibleFleets(state, playerId), selectedFleetId ?? selectedSystemId,
    { describeFleet, fleetLabel, hasRoom, color: factionColor, danger: isDangerous, playerId, visited, fleetConstructionState, hasDefense,
      course: destination ? [fleet, destination] : null });
  renderCommands(system, fleet);
  if (preview) updatePreview();
  if (panelMode === 'info' && fleet && byId('fleet-status')) {
    const mine = fleet.ownerId === playerId;
    byId('fleet-size').textContent = `▲ ${text(mine ? 'ships' : 'detectedFleet', { count: detectedShips(state, playerId, fleet) })}`;
    const count = detectedShips(state, playerId, fleet);
    byId('fleet-status').textContent = mine ? `${fleetStatus(fleet)} · ${text('fleetPower', { value: format(fleetPower(count)) })} · ${text('comparableVisibility', { value: comparableVisibility(state, fleet) })}`
      : `${factionName(fleet.ownerId)} · ${text('estimatedPower', { value: format(fleetPower(count)) })}`;
    byId('fleet-eta').textContent = destination
      ? text(fleet.followId ? 'estimatedArrival' : 'arrival', { value: format(distance(fleet, destination) / shipSpeed(faction())) }) : '';
  } else if (panelMode === 'info' && byId('inspector-alert')) {
    const stats = systemStats(system);
    for (const cell of inspector.querySelectorAll('[data-stat]')) cell.textContent = stats[cell.dataset.stat][1];
    const alert = byId('inspector-alert');
    alert.textContent = systemAlert(system);
    alert.hidden = !alert.textContent;
  }
  if (panelMode === 'order') updateFlightForm();
  if (panelMode === 'build') {
    const input = byId('quick-batch');
    const { maximum, suggested } = budgetFor(system);
    input.max = Math.max(1, maximum);
    if (!input.dataset.adjusted) input.value = suggested || 1;
    input.disabled = !maximum;
    byId('quick-build').querySelector('button').disabled = !maximum;
    byId('quick-cost').textContent = text('buildPreview', { count: input.value, credits: input.valueAsNumber * development.ship.credits });
  }
  if (panelMode === 'colonize') {
    const site = bestColonySite(system, faction());
    inspector.querySelector('button').disabled = !canQuickColonize(system);
    byId('colony-preview').textContent = site ? text('colonyPreview', { name: site.name,
      growth: format(climate(site, faction()).growth), cost: config.colonyShipCost,
      remaining: Math.max(0, (playerFleet(system)?.shipCount ?? 0) - config.colonyShipCost) }) : text('noSurface');
  }
}

function showView(nextView) {
  if (view !== nextView) clearPanel();
  view = nextView;
  document.body.classList.toggle('galaxy-active', view === 'galaxy' && !byId('game').hidden);
  document.body.classList.toggle('system-active', view === 'system' && !byId('game').hidden);
  document.body.classList.toggle('list-active', ['research', 'fleets', 'journal'].includes(view) && !byId('game').hidden);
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
  overlaps = [];
  alerts = [];
  clearPanel();
  rosterSignature = undefined;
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
  const signature = () => [watched.ownerId, playerFleet(watched)?.id, visited(watched), ...watched.stations.map(station => station.id)].join();
  const before = signature();
  const previousOutcome = state.outcome;
  const previousTip = state.scenario?.tipStatus;
  const previousCloakedFleetWarning = state.cloakedFleetWarning;
  const previousEvent = state.events.at(-1);
  musicCombat = false;
  advanceGame(state, elapsed / 1000 * state.speed / config.secondsPerYear, (first, second) => {
    if (first === playerId || second === playerId) musicCombat = true;
  });
  // A new raid can trigger an automatic pause before the next combat step.
  musicCombat ||= state.systems.some(system => system.ownerId === playerId && system.pirates > 0);
  const added = state.events.slice(state.events.lastIndexOf(previousEvent) + 1)
    .filter(event => event.ownerId === playerId && ['arrivalEvent', 'attackEvent', 'piratesEvent'].includes(event.key));
  if (added.length) {
    alerts.push(...added);
    if (autoPause) {
      state.paused = true;
      save();
    }
  }
  if (selectedFleetId && (!selectedFleet() || (selected?.systemId && selected.systemId !== selectedSystemId))) {
    selectedFleetId = null;
    if (selected?.ownerId === playerId && (selected.systemId || !findFleet(selected.id)) && selected.targetId) selectedSystemId = selected.targetId;
    else if (selected?.ownerId === playerId && selected.systemId) selectedSystemId = selected.systemId;
    renderSelection();
  } else if (before !== signature() && (view === 'system' || !selectedFleetId) && view !== 'research') renderSelection();
  if (orderDraft?.sourceId && !findFleet(orderDraft.sourceId)) {
    const restoreFocus = inspector.contains(document.activeElement) || document.activeElement === mapViewport;
    const opener = panelOpener;
    clearPanel();
    renderSelection();
    if (restoreFocus) focusCommand(opener);
  }
  if (!previousOutcome && state.outcome) {
    state.paused = true;
    music.end();
    save();
  }
  syncMusic();
  renderLive();
  if (now - lastSaved > 3000 || previousTip !== state.scenario?.tipStatus
    || previousCloakedFleetWarning !== state.cloakedFleetWarning) save();
}

const orderNotices = { launch: 'fleetLaunched', redirect: 'fleetRedirected', stop: 'fleetStopped',
  colonize: 'colonyFounded', buildStation: 'stationBuilt', construct: 'buildingQueued',
  buyScience: 'sciencePurchased',
  buildShips: 'shipsQueued', cancelProduction: 'productionCancelled', research: 'researchAdvanced', followFleet: 'fleetFollowing', renameFleet: 'fleetRenamed' };

function submit(actorId, order) {
  if (!state) return { ok: false, error: 'invalidOrder' };
  const result = applyOrder(state, actorId, order);
  if (result.ok) {
    syncMusic();
    const closesPanel = view === 'galaxy' && ['launch', 'redirect', 'followFleet', 'stop', 'colonize', 'buildShips'].includes(order.type);
    const restoreFocus = closesPanel && inspector.contains(document.activeElement);
    const opener = panelOpener;
    if (closesPanel) clearPanel();
    save();
    if (view === 'galaxy' || order.type === 'colonize' || order.type === 'buildStation') renderSelection();
    renderLive();
    if (restoreFocus) focusCommand(opener);
    if (storageProblem !== 'saveUnavailable') showNotice(orderNotices[order.type]);
  } else showNotice(result.error);
  return result;
}

window.spaceExpansion = factionApi(playerId, () => state, submit);

inspector.addEventListener('input', event => {
  if (event.target.id === 'quick-batch') event.target.dataset.adjusted = 'true';
  if (event.target.id === 'destination') {
    orderDraft.targetId = event.target.value;
    orderDraft.pick = null;
  }
  renderLive();
});
inspector.addEventListener('submit', event => {
  event.preventDefault();
  if (event.target.id === 'quick-build') {
    window.spaceExpansion.issue({ type: 'buildShips', systemId: selectedSystemId, shipCount: byId('quick-batch').valueAsNumber });
    return;
  }
  const fleet = findFleet(orderDraft?.sourceId);
  if (!fleet) return;
  const targetId = byId('destination').value;
  const targetFleet = findFleet(targetId);
  const type = targetFleet ? 'followFleet' : fleet.systemId ? 'launch' : 'redirect';
  window.spaceExpansion.issue({ type, fleetId: fleet.id, targetId, targetFleetId: targetFleet?.id,
    shipCount: byId('ship-count')?.valueAsNumber });
});
inspector.addEventListener('click', event => {
  const { action } = event.target.dataset;
  if (action === 'rename-fleet') {
    const fleet = selectedFleet();
    if (fleet?.ownerId !== playerId) return;
    showView('fleets');
    const input = fleetView.querySelector(`form[data-rename-fleet="${CSS.escape(fleet.id)}"] input`);
    input?.focus();
    input?.select();
    return;
  }
  if (action === 'pick-target') {
    orderDraft.pick = 'target';
    orderDraft.mapOnly = true;
    inspector.hidden = true;
    renderLive();
    focusPanel();
  }
  if (action === 'stop') window.spaceExpansion.issue({ type: 'stop', fleetId: orderDraft.sourceId });
  if (action === 'confirm-colony') {
    const site = bestColonySite(findSystem(selectedSystemId), faction());
    if (site) window.spaceExpansion.issue({ type: 'colonize', systemId: selectedSystemId, bodyId: site.id, source: 'ships' });
  }
});

commandBar.addEventListener('click', event => {
  const { action } = event.target.dataset;
  if (!action) return;
  const system = findSystem(selectedSystemId);
  const fleet = selectedFleet();
  if (action === 'previous-overlap' || action === 'next-overlap') {
    const options = overlaps.filter(id => findSystem(id) || visibleFleets(state, playerId).some(candidate => candidate.id === id));
    const current = options.indexOf(fleet?.id ?? system.id);
    const offset = action === 'previous-overlap' ? -1 : 1;
    if (options.length) chooseMarker(options[(current + offset + options.length) % options.length]);
    return;
  }
  if (action === 'open-system') { showView('system'); return; }
  if (action === 'close-panel') { closePanel(); return; }
  panelOpener = action;
  if (action === 'order') {
    const source = fleet ?? playerFleet(system);
    if (source) {
      startOrder({ sourceId: source.id, pick: 'target' });
    }
    return;
  }
  if (action === 'send-here' || action === 'intercept-from') {
    startOrder({ targetId: fleet?.id ?? system.id, pick: 'source' });
    return;
  }
  orderDraft = undefined;
  panelMode = { info: 'info', 'build-ships': 'build', 'quick-colony': 'colonize' }[action];
  renderSelection();
  renderLive();
  focusPanel();
});
views.galaxy.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !panelMode || event.defaultPrevented) return;
  event.preventDefault();
  closePanel();
});
systemView.addEventListener('click', event => {
  const { action, body, queue, index } = event.target.closest('button')?.dataset ?? {};
  if (!action) return;
  if (action === 'previous-system' || action === 'next-system') {
    const owned = state.systems.filter(system => system.ownerId === playerId);
    const index = owned.findIndex(system => system.id === selectedSystemId);
    const direction = action === 'previous-system' ? -1 : 1;
    chooseMarker(owned[index < 0 ? (direction > 0 ? 0 : owned.length - 1) : (index + direction + owned.length) % owned.length].id);
    return;
  }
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
systemView.addEventListener('input', event => {
  if (event.target.id === 'ship-batch') event.target.dataset.adjusted = 'true';
  renderLive();
});
fleetView.addEventListener('click', event => {
  const fleet = findFleet(event.target.dataset.showFleet);
  if (!fleet) return;
  showView('galaxy');
  overlaps = [fleet.id];
  panelMode = 'info';
  chooseMarker(fleet.id);
  map.center(fleet);
});
fleetView.addEventListener('submit', event => {
  event.preventDefault();
  window.spaceExpansion.issue({ type: 'renameFleet', fleetId: event.target.dataset.renameFleet,
    name: event.target.querySelector('input').value });
});
researchView.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (button?.dataset.action === 'buy-science') window.spaceExpansion.issue({ type: 'buyScience' });
  else if (button?.dataset.technology) window.spaceExpansion.issue({ type: 'research', technology: button.dataset.technology });
});

for (const name of Object.keys(views)) byId(`${name}-tab`).addEventListener('click', () => {
  if (menu.open) menu.close();
  showView(name);
});
byId('event-dismiss').addEventListener('click', () => {
  if (visibleScenarioTip()) {
    state.scenario.tipStatus = 'dismissed';
    save();
  } else if (visibleCloakedFleetWarning()) {
    state.cloakedFleetWarning = 'dismissed';
    save();
  } else alerts.shift();
  renderLive();
  if (byId('event-alert').hidden) byId('pause').focus();
});
byId('event-open').addEventListener('click', () => {
  const event = alerts.shift();
  if (!event) return;
  const system = findSystem(event.systemId);
  showView('galaxy');
  clearPanel();
  panelMode = event.key === 'arrivalEvent' && canQuickColonize(system) ? 'colonize' : 'info';
  overlaps = [system.id];
  chooseMarker(system.id);
  map.center(system);
  focusPanel();
});
new ResizeObserver(() => {
  views.galaxy.style.setProperty('--command-height', `${commandBar.offsetHeight + 8}px`);
}).observe(commandBar);
byId('zoom-in').addEventListener('click', () => map.zoom(1.3));
byId('zoom-out').addEventListener('click', () => map.zoom(1 / 1.3));
byId('fit-map').addEventListener('click', map.fit);
byId('continue-campaign').addEventListener('click', () => {
  state.outcomeAcknowledged = true;
  state.paused = false;
  musicCombat = false;
  resumeMusic(true);
  lastTick = performance.now();
  renderLive();
  save();
});
byId('scenario-results').addEventListener('click', () => {
  openMenu();
  showMenuPage('campaign');
});
byId('pause').addEventListener('click', () => {
  tick();
  if (state.scenario && state.outcome && !state.outcomeAcknowledged) return;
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

function renderScenarioList() {
  byId('scenario-list').innerHTML = Object.keys(scenarios).map(id => {
    const { title } = scenarioBriefing(language, id);
    const time = scenarioRecords[id];
    const score = time === undefined ? text('scenarioNoRecord') : text('scenarioRecord', { time: format(time) });
    return `<li><button type="button" data-menu-target="scenario-briefing" data-scenario="${id}">
      <strong>${escapeHtml(title)}</strong><small>${escapeHtml(score)}</small></button></li>`;
  }).join('');
}

function renderScenarioBriefing(id) {
  const { title, intro, goal, steps } = scenarioBriefing(language, id);
  byId('scenario-briefing-title').textContent = title;
  byId('scenario-intro').textContent = intro;
  byId('scenario-goal').textContent = text('scenarioGoal', { goal });
  byId('scenario-steps').innerHTML = steps.map(step => `<li>${escapeHtml(step)}</li>`).join('');
}

function renderStatistics() {
  const stats = combineStatistics(statisticsHistory, state?.statistics);
  const groups = [
    ['statisticsGames', ['gamesStarted', 'gamesWon', 'opponentsDefeated']],
    ['statisticsExpansion', ['systemsConquered', 'planetsColonized', 'populationGained', 'peakPopulation', 'peakSystems']],
    ['fleetMenu', ['shipsBuilt', 'enemyShipsDestroyed', 'shipsLost']],
    ['statisticsEconomy', ['technologyUpgrades', 'scienceProduced', 'creditsProduced']],
  ].map(([title, keys]) => [title, keys.map(key => [text(key), format(stats[key])])]);
  groups.push(['statisticsTechnologyRecords', Object.entries(stats.technologyRecords).map(([key, level]) => [text(key), format(level)])]);
  groups.push(['statisticsScenarioRecords', Object.keys(scenarios).map(id => {
    const time = scenarioRecords[id];
    return [scenarioBriefing(language, id).title,
      time === undefined ? text('scenarioNoRecord') : text('scenarioRecord', { time: format(time) })];
  })]);
  byId('statistics-content').innerHTML = groups.map(([title, rows]) => `<section>
    <h2>${text(title)}</h2><dl>${rows.map(([label, value]) =>
      `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value)}</dd></div>`).join('')}</dl></section>`).join('');
}

function showMenuPage(name, returningFrom) {
  if (name === 'campaign') renderScenarioList();
  if (name === 'successes') renderStatistics();
  const page = menuPages.get(name);
  const heading = page.querySelector('h1');
  for (const section of menuPages.values()) section.hidden = section !== page;
  menu.dataset.page = name;
  menuBack.hidden = !page.dataset.menuParent;
  menu.setAttribute('aria-labelledby', heading.id);
  menu.scrollTop = 0;
  if (menu.open) {
    const opener = returningFrom === 'scenario-briefing' ? page.querySelector(`[data-scenario="${selectedScenarioId}"]`)
      : returningFrom && page.querySelector(`[data-menu-target="${returningFrom}"]`);
    (opener || heading).focus();
  }
}

function goBackInMenu() {
  const name = menu.dataset.page;
  const parent = menuPages.get(name).dataset.menuParent;
  if (parent) showMenuPage(parent, name);
}

function openMenu() {
  if (!byId('game').hidden) {
    tick();
    save();
  }
  byId('continue').hidden = !state;
  showMenuPage('main');
  menu.showModal();
  music.setHidden(true);
}

byId('menu-button').addEventListener('click', openMenu);
byId('continue').addEventListener('click', () => {
  menu.close();
  resumeMusic();
});
menuBack.addEventListener('click', goBackInMenu);
menu.addEventListener('click', event => {
  const trigger = event.target.closest('[data-menu-target]');
  if (!trigger) return;
  if (trigger.dataset.scenario) {
    selectedScenarioId = trigger.dataset.scenario;
    renderScenarioBriefing(selectedScenarioId);
  }
  showMenuPage(trigger.dataset.menuTarget);
});
byId('auto-pause').addEventListener('change', event => {
  autoPause = event.target.checked;
  try { localStorage.setItem('space-expansion.auto-pause', String(autoPause)); }
  catch { showStorageProblem('saveUnavailable'); }
});
byId('show-text').addEventListener('change', event => {
  showText = event.target.checked;
  document.body.classList.toggle('compact-text', !showText);
  try { localStorage.setItem(showTextKey, String(showText)); }
  catch { showStorageProblem('saveUnavailable'); }
  if (!byId('game').hidden) {
    renderSelection();
    renderLive();
  }
});
function applyMusicVolume() {
  byId('music-volume').value = musicVolume;
  byId('music-volume-value').value = `${musicVolume}%`;
  music.setVolume(musicVolume / 100);
}
byId('music-volume').addEventListener('input', event => {
  musicVolume = event.target.valueAsNumber;
  applyMusicVolume();
  try { localStorage.setItem(musicVolumeKey, String(musicVolume)); }
  catch { showStorageProblem('saveUnavailable'); }
});
byId('music-use-samples').addEventListener('change', event => {
  musicUseSamples = event.target.checked;
  music.setUseSamples(musicUseSamples);
  try { localStorage.setItem(musicUseSamplesKey, String(musicUseSamples)); }
  catch { showStorageProblem('saveUnavailable'); }
});
function handleMenuDismissal(event) {
  if (menu.dataset.page !== 'main') {
    event.preventDefault();
    goBackInMenu();
  } else if (!state) event.preventDefault();
}

menu.addEventListener('cancel', handleMenuDismissal);
menu.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !event.defaultPrevented) handleMenuDismissal(event);
});
menu.addEventListener('close', () => {
  lastTick = performance.now();
  if (!menu.open) resumeMusic();
});
byId('language').addEventListener('change', event => {
  languagePreference = event.target.value;
  try {
    localStorage.setItem(languageKey, languagePreference);
  } catch {
    showStorageProblem('saveUnavailable');
  }
  localize();
});
function startNewGame(createState) {
  if ((state || storageProblem === 'saveUnreadable') && !window.confirm(text('replaceSave'))) return;
  const previousState = state;
  const previousHistory = statisticsHistory;
  if (state) statisticsHistory = combineStatistics(statisticsHistory, state.statistics);
  state = createState();
  const saved = save();
  if (!saved && previousState) {
    state = previousState;
    statisticsHistory = previousHistory;
    return;
  }
  if (saved) {
    storageProblem = undefined;
    byId('storage-message').hidden = true;
  }
  menu.close();
  enterGame();
  musicCombat = false;
  resumeMusic(true);
}

byId('launch-scenario').addEventListener('click', () => {
  if (selectedScenarioId) startNewGame(() => createScenario(selectedScenarioId));
});
byId('new-game').addEventListener('submit', event => {
  event.preventDefault();
  startNewGame(() => createGame({ count: byId('system-count').valueAsNumber, seed: crypto.getRandomValues(new Uint32Array(1))[0],
    opponents: byId('opponent-count').valueAsNumber, difficulty: byId('difficulty').value }));
});

document.addEventListener('visibilitychange', () => {
  lastTick = performance.now();
  music.setHidden(document.hidden || menu.open);
  if (document.hidden) save();
});
window.addEventListener('pagehide', save);
loadScenarioRecords();
load();
byId('language').value = languagePreference;
byId('auto-pause').checked = autoPause;
byId('show-text').checked = showText;
byId('music-use-samples').checked = musicUseSamples;
music.setUseSamples(musicUseSamples);
applyMusicVolume();
document.body.classList.toggle('compact-text', !showText);
const countInput = byId('system-count');
countInput.min = config.systemCount.min;
countInput.max = config.systemCount.max;
countInput.value = state && !state.scenario ? state.systems.length : config.systemCount.default;
const opponentsInput = byId('opponent-count');
opponentsInput.value = conflict.opponents.default;
const systemCountOutput = document.querySelector('output[for="system-count"]');
const opponentCountOutput = document.querySelector('output[for="opponent-count"]');
function showOpponentCount() {
  opponentCountOutput.value = opponentsInput.value;
}
function updateSetupLimits() {
  systemCountOutput.value = countInput.value;
  opponentsInput.max = maxOpponents(countInput.valueAsNumber);
  showOpponentCount();
}
countInput.addEventListener('input', updateSetupLimits);
opponentsInput.addEventListener('input', showOpponentCount);
updateSetupLimits();
localize();
openMenu();
if (state) {
  enterGame();
  if (state.scenario && state.outcome?.winnerId === playerId) save();
}
else for (const name of Object.keys(views)) byId(`${name}-tab`).disabled = true;
setInterval(tick, 100);

function setupGameUpdates() {
  const checkButton = byId('check-update');
  const applyButton = byId('apply-update');
  const status = byId('update-status');
  const showStatus = key => {
    status.dataset.text = key;
    status.textContent = text(key);
    status.hidden = false;
  };
  if (!('serviceWorker' in navigator)) {
    showStatus('updateUnavailable');
    return;
  }

  const workers = navigator.serviceWorker;
  let registration;
  let downloadedUpdate;
  // Keep the check available to retry if registration fails while offline.
  const register = async () => registration ??= await workers.register('./sw.js', { updateViaCache: 'none' });
  register().catch(error => console.warn('Offline setup failed:', error));
  checkButton.disabled = false;

  checkButton.addEventListener('click', async () => {
    checkButton.disabled = true;
    applyButton.hidden = true;
    showStatus('updateChecking');
    try {
      const current = await register();
      if (!current.waiting && !current.installing) await current.update();
      const installing = current.installing;
      if (installing) {
        await new Promise((resolve, reject) => {
          const checkState = () => {
            if (['installing', 'parsed'].includes(installing.state)) return;
            installing.removeEventListener('statechange', checkState);
            if (installing.state === 'redundant') reject(new Error('Update installation failed'));
            else resolve();
          };
          installing.addEventListener('statechange', checkState);
          checkState();
        });
      }
      downloadedUpdate = current.waiting;
      applyButton.hidden = !downloadedUpdate;
      showStatus(downloadedUpdate ? 'updateAvailable' : 'updateCurrent');
    } catch {
      showStatus('updateFailed');
    } finally {
      checkButton.disabled = false;
    }
  });

  applyButton.addEventListener('click', () => {
    if (!save()) {
      showStatus('updateSaveFailed');
      return;
    }
    if (workers.controller === downloadedUpdate) {
      location.reload();
      return;
    }
    const update = registration.waiting;
    if (!update) {
      applyButton.hidden = true;
      showStatus('updateFailed');
      return;
    }
    checkButton.disabled = true;
    applyButton.disabled = true;
    showStatus('updateApplying');
    const reloadWhenControlled = () => {
      if (workers.controller !== update) return;
      clearTimeout(timeout);
      workers.removeEventListener('controllerchange', reloadWhenControlled);
      location.reload();
    };
    const timeout = setTimeout(() => {
      workers.removeEventListener('controllerchange', reloadWhenControlled);
      checkButton.disabled = false;
      applyButton.disabled = false;
      showStatus('updateFailed');
    }, 15000);
    workers.addEventListener('controllerchange', reloadWhenControlled);
    update.postMessage({ type: 'SKIP_WAITING' });
  });
}

setupGameUpdates();
