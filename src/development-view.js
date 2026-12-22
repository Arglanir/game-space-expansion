/*
 * Copyright : Cédric Mayer, 2026
 * File : development-view.js
 * Description : System development and research interfaces.
 * Main entry point :
 * - renderSystemView(): Build the system's settlement and production controls.
 * - updateSystemView(): Refresh output, available actions, and production progress.
 * - renderResearchView(): Build the technology list and upgrade controls.
 */

import { buildings, development as config, technologies } from '../config/development.js';
import { gameConfig } from '../config/game.js';
import { climate, freeSlots, researchCost, shipSpeed, sites, systemOutput, technologyLevel, technologyMultiplier } from './development.js';
import { escapeHtml } from './i18n.js';

const buildingIcons = {
  factory: '<path d="M2 21V10l6 4V8l6 4V5h5l3 16H2Z"/>',
  lab: '<path d="M9 2h6v2h-1v5l6 9c1 2 0 4-2 4H6c-2 0-3-2-2-4l6-9V4H9V2Zm2 11-5 7h12l-5-7h-2Z"/>',
  shipyard: '<path d="M12 2 23 18l-6-2-5 7-5-7-6 2L12 2Zm0 6-5 7h10l-5-7Z"/>',
  powerPlant: '<path d="M13 1 4 14h7l-1 9 10-14h-7l1-8Z"/>',
  defense: '<path d="m12 2 9 4v5c0 5-4 9-9 12-5-3-9-7-9-12V6l9-4Zm0 3v14c4-3 6-5 6-8V8l-6-3Z"/>',
};

function buildingIcon(type, text) {
  return `<span class="building-chip ${type}"><svg viewBox="0 0 24 24" aria-hidden="true">${buildingIcons[type]}</svg>${text(type)}</span>`;
}

function siteRow(body, station, owned, canSettle, text) {
  const id = escapeHtml(body.id);
  const type = station ? 'station' : body.type;
  const glyph = station ? '<span class="station-glyph" aria-hidden="true">✧</span>'
    : `<span class="body-glyph ${escapeHtml(type)}" style="--body-hue:${Number(body.hue)}" aria-hidden="true"></span>`;
  const name = station ? text('station') : escapeHtml(body.name);
  const buildOptions = Object.keys(buildings).map(key => `<option value="${key}">${text(key)} · ${text('creditCost', { value: buildings[key].credits })}</option>`).join('');
  return `<li class="body-row ${body.parentId ? 'moon-row' : ''}" data-site="${id}">
    ${glyph}<div class="body-data">
      ${station ? '' : `<span class="eyebrow">${text(type)}</span>`}
      <h2>${name}</h2><p class="muted body-info"></p>
      ${body.bonusType ? `<p class="muted">${text('bodyBonus', { building: text(body.bonusType) })}</p>` : ''}
      ${body.population > 0 ? `<div class="building-list"></div>${owned ? `<form class="build-form" data-body="${id}">
        <label class="field" for="building-${id}">${text('building')}<select id="building-${id}">${buildOptions}</select></label>
        <button type="submit">${text('queueBuilding')}</button><p class="muted building-effect"></p></form>` : ''}` : ''}
      ${canSettle && body.capacity && !body.population ? `<div class="actions">
        <button type="button" data-action="settle-ships" data-body="${id}">${text('settleShips', { count: gameConfig.colonyShipCost })}</button>
        ${owned ? `<button type="button" data-action="settle-population" data-body="${id}">${text('settlePopulation')}</button>` : ''}
      </div>` : ''}
    </div></li>`;
}

export function renderSystemView(container, system, actorId, text) {
  const owned = system.ownerId === actorId;
  const canSettle = owned || !system.ownerId;
  const previousList = container.querySelector('.body-list');
  const scrollTop = container.dataset.system === system.id ? previousList?.scrollTop : 0;
  const rows = sites(system).map(body => siteRow(body, body === system.station, owned, canSettle, text));
  container.dataset.system = system.id;
  container.innerHTML = `<header class="system-header">
      <div><span class="eyebrow">${text(system.kind)}</span><h1>${escapeHtml(system.name)}</h1></div>
      <p class="muted system-summary"></p>
      <p class="system-alert" hidden></p>
    </header>
    ${rows.length ? `<ul class="body-list">${rows.join('')}</ul>` : `<p>${text('noSurface')}</p>`}
    ${system.station || !canSettle ? '' : `<div class="station-row"><button type="button" data-action="build-station">${text('buildStation', { count: gameConfig.stationShipCost })}</button></div>`}
    ${owned ? `<section class="production-panel">
      <h2>${text('productionQueues')}</h2>
      <form id="ship-order"><label class="field" for="ship-batch">${text('shipBatch')}
        <input id="ship-batch" type="range" min="1" max="1" value="1" required>
      </label><button type="submit">${text('queueShips')}</button><span class="muted ship-cost"></span></form>
      <div class="queues"></div>
    </section>` : ''}`;
  if (scrollTop && rows.length) container.querySelector('.body-list').scrollTop = scrollTop;
}

function updateQueues(container, system, text, percent, output) {
  const element = container.querySelector('.queues');
  const build = system.buildQueue;
  const ships = system.shipQueue;
  const signature = JSON.stringify([build.map(job => [job.bodyId, job.building]), ships.map(job => job.remaining)]);
  if (element.dataset.jobs !== signature) {
    element.dataset.jobs = signature;
    const jobRow = (queue, index, title) => `<li>${title} <span data-progress="${queue}-${index}"></span>
      <button type="button" data-action="cancel-production" data-queue="${queue}" data-index="${index}">${text('cancelProduction')}</button></li>`;
    element.innerHTML = `<div><h3>${text('buildingQueue')}</h3><ol>${build.map((job, index) => {
      const body = sites(system).find(candidate => candidate.id === job.bodyId);
      const name = body === system.station ? text('station') : escapeHtml(body.name);
      return jobRow('building', index, `${buildingIcon(job.building, text)} · ${name}`);
    }).join('') || `<li>${text('emptyQueue')}</li>`}</ol></div>
    <div><h3>${text('shipQueue')}</h3><ol>${ships.map((job, index) =>
      jobRow('ships', index, text('shipsRemaining', { value: job.remaining }))).join('') || `<li>${text('emptyQueue')}</li>`}</ol></div>`;
  }
  for (const [queue, jobs] of [['building', build], ['ships', ships]]) {
    jobs.forEach((job, index) => {
      const info = element.querySelector(`[data-progress="${queue}-${index}"]`);
      info.textContent = queue === 'ships' && !output.shipyards ? text('shipyardRequired') : percent(job.progress / job.work);
    });
  }
}

export function updateSystemView(container, system, faction, ships, donor, { text, format, percent, alert, contested, budget }) {
  const owned = Boolean(faction);
  const output = systemOutput(system, faction);
  container.querySelector('.system-summary').textContent = text('systemProduction', {
    ships, supply: format(output.supply), demand: format(output.demand), power: percent(output.power),
    work: format(output.production), credits: format(output.income), science: format(output.science),
  });
  const warning = container.querySelector('.system-alert');
  warning.textContent = alert;
  warning.hidden = !alert;
  for (const row of container.querySelectorAll('[data-site]')) {
    const body = sites(system).find(candidate => candidate.id === row.dataset.site);
    const habitat = climate(body, faction);
    const info = row.querySelector('.body-info');
    if (body.population) {
      const unlocked = Math.floor(body.population);
      const slots = text('slotUsage', { free: freeSlots(system, body), unlocked, capacity: Math.max(unlocked, habitat.capacity) });
      info.textContent = `${text('population')}: ${format(body.population)} · ${slots}`;
    } else info.textContent = body.capacity ? text('uncolonized') : text('noSurface');
    if (body !== system.station && body.capacity) {
      const temperature = text(body.temperature > 0 ? 'hot' : body.temperature < 0 ? 'cold' : 'temperate');
      info.textContent += ` · ${text('climateGrowth', { temperature, value: format(habitat.growth) })}`;
    }
    const list = row.querySelector('.building-list');
    if (list && list.dataset.buildings !== body.buildings.join()) {
      list.dataset.buildings = body.buildings.join();
      list.innerHTML = body.buildings.map(type => buildingIcon(type, text)).join('');
    }
    const form = row.querySelector('.build-form');
    if (form) {
      const select = form.querySelector('select');
      form.querySelector('button').disabled = freeSlots(system, body) < 1 || faction.credits < buildings[select.value].credits;
      const projected = structuredClone(system);
      for (const job of [...system.buildQueue, { bodyId: body.id, building: select.value }]) {
        sites(projected).find(site => site.id === job.bodyId)?.buildings.push(job.building);
      }
      const next = systemOutput(projected, faction);
      form.querySelector('.building-effect').textContent = `${text(`${select.value}Effect`)} · ${text('energyPreview', {
        supply: format(next.supply), demand: format(next.demand), power: percent(next.power), work: format(next.production),
      })}`;
    }
    const settleShips = row.querySelector('[data-action="settle-ships"]');
    if (settleShips) settleShips.disabled = contested || ships < gameConfig.colonyShipCost;
    const settlePopulation = row.querySelector('[data-action="settle-population"]');
    if (settlePopulation) settlePopulation.disabled = !donor;
  }
  const station = container.querySelector('[data-action="build-station"]');
  if (station) station.disabled = contested || ships < gameConfig.stationShipCost;
  if (!owned) return;
  const batch = container.querySelector('#ship-batch');
  batch.max = Math.max(1, budget.maximum);
  if (!batch.dataset.adjusted) batch.value = budget.suggested || 1;
  batch.disabled = !budget.maximum;
  const shipCost = batch.valueAsNumber * config.ship.credits;
  container.querySelector('#ship-order button').disabled = !output.shipyards || !batch.validity.valid || faction.credits < shipCost;
  container.querySelector('.ship-cost').textContent = output.shipyards
    ? budget.maximum ? text('buildPreview', { count: batch.value, credits: shipCost }) : text('notEnoughCredits') : text('shipyardRequired');
  updateQueues(container, system, text, percent, output);
}

export function renderResearchView(container, text) {
  container.innerHTML = `<h1>${text('research')}</h1><p class="muted">${text('researchIntro')}</p>
    <ul class="research-list">${Object.keys(technologies).map(key => `<li data-technology-row="${key}">
      <div><h2>${text(key)}</h2><p class="muted">${text(`${key}Description`)}</p><p class="research-effect"></p></div>
      <button type="button" data-technology="${key}"></button>
    </li>`).join('')}</ul>`;
}

export function updateResearchView(container, faction, { text, format, percent }) {
  for (const row of container.querySelectorAll('[data-technology-row]')) {
    const key = row.dataset.technologyRow;
    const level = technologyLevel(faction, key);
    const cost = researchCost(faction, key);
    const effect = key === 'coldAdaptation' || key === 'heatAdaptation'
      ? text('climatePenalty', { value: percent(config.climate.adaptationRetention ** level) })
      : key === 'interstellarSpeed' ? text('speedEffect', { value: format(shipSpeed(faction)) })
        : text('multiplier', { value: format(technologyMultiplier(faction, key)) });
    row.querySelector('.research-effect').textContent = `${text('technologyLevel', { value: level })} · ${effect}`;
    const button = row.querySelector('button');
    button.textContent = text('researchUpgrade', { value: format(cost) });
    button.setAttribute('aria-label', `${text(key)}: ${button.textContent}`);
    button.disabled = !Number.isFinite(cost) || faction.science < cost;
  }
}
