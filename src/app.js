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
import { bestColonySite, climate, freeSlots, shipBudget, shipSpeed, sites, technologyMultiplier } from './development.js';
import { development } from '../config/development.js';
import { comparableVisibility, detectedShips, pursuitPoint, visibleFleets } from './fleets.js';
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
let selectedSystemId = 's1';
let selectedFleetId = null;
let preview = null;
let view = 'galaxy';
let lastTick = performance.now();
let lastSaved = lastTick;
let storageProblem;
let noticeTimer;
let drawnEvents;
let panelMode;
let overlaps = [];
let orderDraft;
let rosterSignature;
let commandsMarkup;
let alerts = [];
let autoPause = false;

const map = galaxyMap(byId('galaxy-map'), {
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
    autoPause = localStorage.getItem('space-expansion.auto-pause') === 'true';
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
const population = system => system.bodies.reduce((total, body) => total + body.population, system.station?.population ?? 0);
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
  if (panelMode && panelMode !== 'info') {
    panelMode = undefined;
    orderDraft = undefined;
  }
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
  inspector.hidden = !panelMode;
  const source = findFleet(orderDraft?.sourceId);
  const system = findSystem(selectedSystemId);
  if (!panelMode) return;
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
      <h1>${escapeHtml(mine ? fleetLabel(fleet) : fleet.id)}</h1><p id="fleet-status"></p><p id="fleet-eta" class="muted"></p>`;
    return;
  }

  const stats = systemStats(system).map(([label, value], index) =>
    `<div><dt>${label}</dt><dd data-stat="${index}">${value}</dd></div>`).join('');
  const owner = system.ownerId === playerId ? text('owned') : factionName(system.ownerId) || text('neutral');
  inspector.innerHTML = `<span class="eyebrow" style="color:${escapeHtml(factionColor(system.ownerId))}">${escapeHtml(owner)}</span>
    <h1>${escapeHtml(system.name)}</h1>
    <p class="muted">${text(system.kind)} · ${text(visited(system) ? 'visited' : 'visitPending')}</p>
    <dl class="stats">${stats}</dl>
    <p id="inspector-alert" class="system-alert" hidden></p>`;
}

function renderSelection() {
  if (view === 'galaxy') renderInspector();
  else if (view === 'research') renderResearchView(researchView, text);
  else if (view === 'system') {
    const system = findSystem(selectedSystemId);
    if (visited(system)) renderSystemView(systemView, system, playerId, text);
    else systemView.innerHTML = `<h1>${escapeHtml(system.name)}</h1><p>${text('unexploredInterior')}</p>`;
    if (state.systems.some(site => site.ownerId === playerId)) {
      systemView.insertAdjacentHTML('afterbegin', `<div class="actions system-navigation">
        <button type="button" data-action="previous-system">‹ ${text('previousColony')}</button>
        <button type="button" data-action="next-system">${text('nextColony')} ›</button></div>`);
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
    commandsMarkup = html;
    commandBar.innerHTML = html;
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
    fleetView.innerHTML = `<h1>${text('fleetMenu')}</h1><p id="roster-totals"></p>
      <ul class="fleet-roster">${fleets.map(fleet => `<li data-roster-id="${escapeHtml(fleet.id)}">
        <strong>${escapeHtml(fleetLabel(fleet))}</strong><p class="roster-status"></p>
        <button type="button" data-show-fleet="${escapeHtml(fleet.id)}">${text('showOnMap')}</button>
        <form data-rename-fleet="${escapeHtml(fleet.id)}"><label>${text('fleetName')}
        <input type="text" maxlength="${conflict.fleetNameLength}" value="${escapeHtml(fleet.name ?? '')}"></label>
        <button type="submit">${text('renameFleet')}</button></form></li>`).join('')}</ul>`;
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

function eventText(event) {
  const rule = conflict.achievements[event.achievement];
  const next = rule?.ratio ? event.threshold * rule.ratio : rule?.step ? event.threshold + rule.step : null;
  return text(event.key, {
    system: findSystem(event.systemId)?.name,
    attacker: factionName(event.attackerId),
    achievement: text(`${event.achievement}Achievement`),
    threshold: format(event.threshold ?? 0),
    reward: text(event.resource ?? 'credits', { value: format(event.amount ?? 0) }),
    next: next ? text('nextMilestone', { value: format(next) }) : '',
  });
}

function renderCampaign() {
  const outcome = state.outcome;
  byId('outcome').hidden = !outcome || Boolean(state.outcomeAcknowledged);
  if (!byId('outcome').hidden) byId('outcome-message').textContent = text(outcome.winnerId === playerId ? 'victory' : 'defeat');
  const alert = alerts[0];
  byId('event-alert').hidden = !alert;
  if (alert) {
    byId('event-text').textContent = eventText(alert);
    byId('event-open').textContent = text(alert.key === 'arrivalEvent' && canQuickColonize(findSystem(alert.systemId)) ? 'colonizeHere' : 'showEvent');
  }
  if (drawnEvents === state.events.at(-1)) return;
  drawnEvents = state.events.at(-1);
  const entries = state.events.filter(event => event.ownerId === playerId).slice().reverse();
  byId('campaign-events').innerHTML = entries.map(event => `<li>${escapeHtml(text('year', { value: format(event.year) }))} — ${escapeHtml(eventText(event))}</li>`).join('') || `<li>${text('noCampaignEvents')}</li>`;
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
  const cost = !target && !destination.ownerId ? (destination.kind === 'star' ? config.colonyShipCost : config.stationShipCost) : 0;
  const settlement = cost && (amount >= cost ? text('colonizationShipsPreview', { cost, remaining: amount - cost })
    : text('notEnoughToColonize', { cost }));
  byId('flight-consequences').textContent = settlement ? `${consequence} · ${settlement}` : consequence;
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

  if (view === 'fleets') {
    renderRoster();
    return;
  }
  if (view === 'journal') return;
  if (view === 'research') {
    updateResearchView(researchView, faction(), { text, format, percent });
    return;
  }
  if (view === 'system') {
    if (!visited(system)) return;
    const mine = system.ownerId === playerId;
    const stats = publicStats(system);
    updateSystemView(systemView, system, mine ? faction() : undefined,
      system.ownerId && !mine ? stats.garrison : (playerFleet(system)?.shipCount ?? 0), colonyDonor(system),
      { text, format, percent, alert: systemAlert(system), contested: !system.ownerId && stats.occupiers.length > 1,
        budget: mine ? budgetFor(system) : undefined });
    return;
  }

  const describeFleet = fleet => `${fleetLabel(fleet)} · ${text('ships', { count: fleet.shipCount })} · ${fleet.ownerId === playerId ? fleetStatus(fleet) : factionName(fleet.ownerId)}`;
  const fleet = selectedFleet();
  const destination = fleet?.ownerId === playerId && fleetDestination(fleet);
  map.update(visibleFleets(state, playerId), selectedFleetId ?? selectedSystemId,
    { describeFleet, fleetLabel, hasRoom, color: factionColor, danger: isDangerous, playerId, visited,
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
  if (view !== nextView) {
    panelMode = undefined;
    orderDraft = undefined;
  }
  view = nextView;
  document.body.classList.toggle('galaxy-active', view === 'galaxy' && !byId('game').hidden);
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
  orderDraft = undefined;
  panelMode = undefined;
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
  const signature = () => [watched.ownerId, watched.station?.id, playerFleet(watched)?.id, visited(watched)].join();
  const before = signature();
  const previousOutcome = state.outcome;
  const previousEvent = state.events.at(-1);
  advanceGame(state, elapsed / 1000 * state.speed / config.secondsPerYear);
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
  } else if (before !== signature() && !selectedFleetId && view !== 'research') renderSelection();
  if (orderDraft?.sourceId && !findFleet(orderDraft.sourceId)) {
    panelMode = undefined;
    orderDraft = undefined;
    renderSelection();
  }
  if (!previousOutcome && state.outcome) {
    state.paused = true;
    save();
  }
  renderLive();
  if (now - lastSaved > 3000) save();
}

const orderNotices = { launch: 'fleetLaunched', redirect: 'fleetRedirected', stop: 'fleetStopped',
  colonize: 'colonyFounded', buildStation: 'stationBuilt', construct: 'buildingQueued',
  buildShips: 'shipsQueued', cancelProduction: 'productionCancelled', research: 'researchAdvanced', followFleet: 'fleetFollowing', renameFleet: 'fleetRenamed' };

function submit(actorId, order) {
  if (!state) return { ok: false, error: 'invalidOrder' };
  const result = applyOrder(state, actorId, order);
  if (result.ok) {
    if (['launch', 'redirect', 'followFleet', 'stop', 'colonize', 'buildShips'].includes(order.type) && view === 'galaxy') {
      panelMode = undefined;
      orderDraft = undefined;
    }
    save();
    if (view === 'galaxy' || order.type === 'colonize' || order.type === 'buildStation') renderSelection();
    renderLive();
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
  if (action === 'pick-target') {
    orderDraft.pick = 'target';
    inspector.hidden = true;
    renderLive();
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
  if (action === 'order') {
    const source = fleet ?? playerFleet(system);
    if (source) {
      startOrder({ sourceId: source.id, pick: 'target' });
    }
    return;
  }
  if (action === 'send-here' || action === 'intercept-from') {
    startOrder({ targetId: fleet?.id ?? system.id, pick: 'source' });
    inspector.hidden = true;
    return;
  }
  orderDraft = undefined;
  panelMode = { info: 'info', 'build-ships': 'build', 'quick-colony': 'colonize' }[action];
  renderSelection();
  renderLive();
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
  const technology = event.target.closest('button')?.dataset.technology;
  if (technology) window.spaceExpansion.issue({ type: 'research', technology });
});

for (const name of Object.keys(views)) byId(`${name}-tab`).addEventListener('click', () => {
  if (menu.open) menu.close();
  showView(name);
});
byId('event-dismiss').addEventListener('click', () => { alerts.shift(); renderLive(); });
byId('event-open').addEventListener('click', () => {
  const event = alerts.shift();
  if (!event) return;
  const system = findSystem(event.systemId);
  showView('galaxy');
  orderDraft = undefined;
  panelMode = event.key === 'arrivalEvent' && canQuickColonize(system) ? 'colonize' : 'info';
  overlaps = [system.id];
  chooseMarker(system.id);
  map.center(system);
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
  byId('game-menu-links').hidden = !state;
  menu.showModal();
}

byId('menu-button').addEventListener('click', openMenu);
byId('continue').addEventListener('click', () => menu.close());
byId('auto-pause').addEventListener('change', event => {
  autoPause = event.target.checked;
  try { localStorage.setItem('space-expansion.auto-pause', String(autoPause)); }
  catch { showStorageProblem('saveUnavailable'); }
});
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
byId('auto-pause').checked = autoPause;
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
