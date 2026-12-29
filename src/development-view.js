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
import { climate, freeSlots, researchCost, shipsPerYear, shipSpeed, sites, stationCost, systemOutput, technologyLevel, technologyMultiplier } from './development.js';
import { escapeHtml } from './i18n.js';

const buildingIcons = {
  factory: '<path d="M2 21V10l6 4V8l6 4V5h5l3 16H2Z"/>',
  lab: '<use href="#lab-icon"/>',
  shipyard: '<path d="M12 2 23 18l-6-2-5 7-5-7-6 2L12 2Zm0 6-5 7h10l-5-7Z"/>',
  powerPlant: '<use href="#energy-icon"/>',
  defense: '<use href="#defense-icon"/>',
};

export function icon(name) {
  return `<svg class="interface-icon icon-${name}" viewBox="0 0 24 24" aria-hidden="true"><use href="#${name}-icon"/></svg>`;
}

export function buildingIcon(type, text, pending = false, compact = false) {
  const name = pending ? text('buildingUnderConstruction', { building: text(type) }) : text(type);
  const label = compact ? ` role="img" aria-label="${escapeHtml(name)}" title="${escapeHtml(name)}"` : '';
  return `<span class="building-chip ${type}${pending ? ' pending-building' : ''}"${label}><svg viewBox="0 0 24 24" aria-hidden="true">${buildingIcons[type]}</svg>${compact ? '' : name}</span>`;
}

export function siteGlyph(type, hue) {
  return type === 'station' ? '<span class="station-glyph" aria-hidden="true">✧</span>'
    : `<span class="body-glyph ${escapeHtml(type)}" style="--body-hue:${Number(hue)}" aria-hidden="true"></span>`;
}

const siteName = (body, text) => body.type === 'station' ? text('numberedStation', { number: body.number }) : escapeHtml(body.name);

function siteRow(body, owned, canSettle, text, compact) {
  const id = escapeHtml(body.id);
  const glyph = siteGlyph(body.type, body.hue);
  const buildOptions = Object.keys(buildings).map(key => `<option value="${key}">${text(key)} · ${text('creditCost', { value: buildings[key].credits })}</option>`).join('');
  const climateHue = body.temperature > 0 ? 135 - 105 * body.temperature : 135 - 75 * body.temperature;
  const climateTint = compact && body.type !== 'station' ? ` style="--climate-hue:${climateHue}"` : '';
  const bonusLabel = body.bonusType && escapeHtml(text('bodyBonus', { building: text(body.bonusType) }));
  const bonusIcon = bonusLabel ? ` <span class="production-bonus" role="img" aria-label="${bonusLabel}" title="${bonusLabel}">+${buildingIcon(body.bonusType, text, false, true)}</span>` : '';
  return `<li class="body-row ${body.parentId ? 'moon-row' : ''}" data-site="${id}"${climateTint}>
    ${glyph}<div class="body-data">
      ${body.type === 'station' || compact ? '' : `<span class="eyebrow">${text(body.type)}</span>`}
      <h2>${siteName(body, text)}${compact ? `<span class="climate-icon" hidden>${body.temperature ? icon(body.temperature > 0 ? 'flame' : 'snow') : ''}</span>${bonusIcon}` : ''}</h2>
      <p class="muted body-info"><span class="body-population${compact && body.capacity ? ' population-icons" role="img' : ''}"></span><span class="population-growth" hidden></span><span class="body-details"></span></p>
      ${body.bonusType && !compact ? `<p class="muted">${text('bodyBonus', { building: text(body.bonusType) })}</p>` : ''}
      ${body.population > 0 ? `<div class="building-list"></div>${owned ? `<form class="build-form" data-body="${id}">
        <label class="field"><span class="visually-hidden">${text('building')}</span><select>${buildOptions}</select></label>
        <button type="submit">${text('queueBuilding')}</button>${compact ? '' : '<p class="muted building-effect"></p>'}</form>` : ''}` : ''}
      ${canSettle && body.capacity && !body.population ? `<div class="actions">
        <button type="button" data-action="settle-ships" data-body="${id}">${text('settleShips', { count: gameConfig.colonyShipCost })}</button>
        ${owned ? `<button type="button" data-action="settle-population" data-body="${id}">${text('settlePopulation')}</button>` : ''}
      </div>` : ''}
    </div></li>`;
}

export function renderSystemView(container, system, actorId, text, compact) {
  const owned = system.ownerId === actorId;
  const canSettle = owned || !system.ownerId;
  const scrollTop = container.dataset.system === system.id ? container.querySelector('.system-details')?.scrollTop ?? 0 : 0;
  container.dataset.system = system.id;
  const rows = sites(system).map(body => siteRow(body, owned, canSettle, text, compact));
  container.innerHTML = `<header class="system-header">
      <div class="system-heading"><span class="eyebrow">${text(system.kind)}</span><h1>${escapeHtml(system.name)}</h1></div>
      <p class="muted system-summary"></p>
      <p class="system-alert" hidden></p>
    </header>
    <div class="system-details" role="region" aria-label="${escapeHtml(text('systemDetails'))}" tabindex="0" data-scroll-top="${scrollTop}">
      ${rows.length ? `<ul class="body-list">${rows.join('')}</ul>` : `<p>${text('noSurface')}</p>`}
      ${canSettle ? `<div class="station-row"><button type="button" data-action="build-station">${text('buildStation', { count: stationCost(system) })}</button></div>` : ''}
      ${owned ? `<section class="production-panel">
        <h2>${text('productionQueues')}</h2>
        <form id="ship-order"><label class="field" for="ship-batch">${text('shipBatch')}
          <input id="ship-batch" type="range" min="1" max="1" value="1" required>
        </label><button type="submit">${text('queueShips')}</button><span class="muted ship-cost"></span></form>
        <div class="queues"></div>
      </section>` : ''}
    </div>`;
}

function updateQueues(container, system, text, percent, output, compact) {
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
      return jobRow('building', index, `${buildingIcon(job.building, text, false, compact)} · ${siteName(body, text)}`);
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

function metric(name, value, label) {
  return `<span class="system-metric" role="img" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${icon(name)}${value}</span>`;
}

export function updateSystemView(container, system, faction, ships, donor, { text, format, percent, alert, contested, budget, compact }) {
  const owned = Boolean(faction);
  const systemSites = sites(system);
  const output = systemOutput(system, faction);
  const queuedShips = owned ? system.shipQueue.reduce((total, job) => total + job.remaining, 0) : 0;
  const shipsBuilding = owned ? ` ${text('shipsUnderConstruction', { count: format(queuedShips) })}` : '';
  const navalRate = shipsPerYear(output, owned && system.buildQueue.length > 0);
  const summary = container.querySelector('.system-summary');
  if (compact) {
    const balance = output.supply - output.demand;
    const signedBalance = `${balance >= 0 ? '+' : ''}${format(balance)}`;
    const availableSlots = owned ? systemSites.reduce((total, site) => total + Math.max(0, freeSlots(system, site)), 0) : null;
    const metrics = [
      metric('fleets', `${format(ships)}${queuedShips ? ` (+${format(queuedShips)})` : ''}`, `${text('garrison')}: ${format(ships)}${queuedShips ? shipsBuilding : ''}`),
      metric('energy', `${format(output.supply)} <span class="${balance < 0 ? 'negative' : balance > 0 ? 'positive' : ''}">(${signedBalance})</span>`,
        text('energyBalance', { supply: format(output.supply), demand: format(output.demand), balance: signedBalance })),
      metric('hammer', `+${format(output.production)}`, text('workPerYear', { value: format(output.production) })),
      metric('diamond', `+${format(output.income)}`, text('creditsPerYear', { value: format(output.income) })),
      metric('lab', `+${format(output.science)}`, text('sciencePerYear', { value: format(output.science) })),
      metric('ship', `+${format(navalRate)}`, text('shipsPerYear', { value: format(navalRate) })),
    ];
    if (availableSlots !== null) metrics.push(metric('slot', format(availableSlots), text('freeSlots', { count: format(availableSlots) })));
    const markup = metrics.join('');
    if (summary.dataset.metrics !== markup) {
      summary.dataset.metrics = markup;
      summary.innerHTML = markup;
    }
  } else summary.textContent = text('systemProduction', {
    ships: format(ships), shipsBuilding, supply: format(output.supply), demand: format(output.demand), power: percent(output.power),
    work: format(output.production), credits: format(output.income), science: format(output.science),
    shipsPerYear: format(navalRate),
  });
  const warning = container.querySelector('.system-alert');
  warning.textContent = alert;
  warning.hidden = !alert;
  for (const row of container.querySelectorAll('[data-site]')) {
    const body = systemSites.find(candidate => candidate.id === row.dataset.site);
    const habitat = climate(body, faction);
    const info = row.querySelector('.body-info');
    const population = info.querySelector('.body-population');
    const growth = info.querySelector('.population-growth');
    const unlocked = Math.floor(body.population);
    const capacity = Math.max(unlocked, habitat.capacity);
    const available = Math.max(0, freeSlots(system, body));
    const atCapacity = body.population >= habitat.capacity;
    const growing = body.population > 0 && !atCapacity && habitat.growth > 0;
    growth.hidden = !growing;
    growth.textContent = growing ? text('populationProgress', {
      fraction: format(body.population - unlocked), rate: format(habitat.growth),
    }) : '';
    if (compact && body.capacity) {
      const populationLabel = `${text(body.type)} · ${text('population')}: ${format(body.population)}/${format(capacity)}`;
      const signature = `${unlocked}/${capacity}`;
      if (population.dataset.count !== signature) {
        population.dataset.count = signature;
        population.innerHTML = icon('person').repeat(unlocked) + icon('empty-person').repeat(capacity - unlocked);
      }
      population.setAttribute('aria-label', populationLabel);
      population.title = populationLabel;
      const marker = row.querySelector('.climate-icon');
      marker.hidden = body.type === 'station' || !body.temperature || habitat.growth !== 0;
      if (!marker.hidden && !marker.title) {
        const label = text('climateGrowth', { temperature: text(body.temperature > 0 ? 'hot' : 'cold'), value: format(0) });
        marker.setAttribute('role', 'img');
        marker.setAttribute('aria-label', label);
        marker.title = label;
      }
    } else {
      population.textContent = body.population ? `${text('population')}: ${format(growing ? unlocked : body.population)}`
        : text(body.capacity ? 'uncolonized' : 'noSurface');
      const details = [];
      if (body.population) details.push(text('slotUsage', { free: available, unlocked, capacity }));
      if (body.type !== 'station' && body.capacity) {
        details.push(text(body.temperature > 0 ? 'hot' : body.temperature < 0 ? 'cold' : 'temperate'));
      }
      info.querySelector('.body-details').textContent = details.length ? ` · ${details.join(' · ')}` : '';
    }
    const list = row.querySelector('.building-list');
    if (list) {
      const pending = owned ? system.buildQueue.filter(job => job.bodyId === body.id).map(job => job.building) : [];
      const signature = JSON.stringify([body.buildings, pending, compact && owned ? available : null]);
      if (list.dataset.buildings !== signature) {
        list.dataset.buildings = signature;
        const freeLabel = escapeHtml(text('freeSlots', { count: format(available) }));
        const freeIcons = compact && owned && available
          ? `<span class="free-slot-icons" role="img" aria-label="${freeLabel}" title="${freeLabel}">${icon('slot').repeat(available)}</span>` : '';
        list.innerHTML = body.buildings.map(type => buildingIcon(type, text, false, compact)).join('')
          + pending.map(type => buildingIcon(type, text, true, compact)).join('') + freeIcons;
      }
    }
    const form = row.querySelector('.build-form');
    if (form) {
      const select = form.querySelector('select');
      form.hidden = atCapacity && body.buildings.length >= capacity;
      form.querySelector('button').disabled = !available || faction.credits < buildings[select.value].credits;
      if (!compact && !form.hidden) {
        const projected = structuredClone(system);
        for (const job of [...system.buildQueue, { bodyId: body.id, building: select.value }]) {
          sites(projected).find(site => site.id === job.bodyId)?.buildings.push(job.building);
        }
        const next = systemOutput(projected, faction);
        form.querySelector('.building-effect').textContent = `${text(`${select.value}Effect`)} · ${text('energyPreview', {
          supply: format(next.supply), demand: format(next.demand), power: percent(next.power), work: format(next.production),
        })}`;
      }
    }
    const settleShips = row.querySelector('[data-action="settle-ships"]');
    if (settleShips) settleShips.disabled = contested || ships < gameConfig.colonyShipCost;
    const settlePopulation = row.querySelector('[data-action="settle-population"]');
    if (settlePopulation) settlePopulation.disabled = !donor;
  }
  const station = container.querySelector('[data-action="build-station"]');
  if (station) station.disabled = contested || ships < stationCost(system);
  if (owned) {
    const batch = container.querySelector('#ship-batch');
    batch.max = Math.max(1, budget.maximum);
    if (!batch.dataset.adjusted) batch.value = budget.suggested || 1;
    batch.disabled = !budget.maximum;
    const shipCost = batch.valueAsNumber * config.ship.credits;
    container.querySelector('#ship-order button').disabled = !output.shipyards || !batch.validity.valid || faction.credits < shipCost;
    container.querySelector('.ship-cost').textContent = output.shipyards
      ? budget.maximum ? text('buildPreview', { count: batch.value, credits: shipCost }) : text('notEnoughCredits') : text('shipyardRequired');
    updateQueues(container, system, text, percent, output, compact);
  }
  const details = container.querySelector('.system-details');
  if (details.dataset.scrollTop !== undefined) {
    details.scrollTop = Number(details.dataset.scrollTop);
    delete details.dataset.scrollTop;
  }
}

const researchIcons = {
  coldAdaptation: 'snow', heatAdaptation: 'flame', interstellarSpeed: 'speed', fleetStrength: 'fleets',
  income: 'diamond', planetaryDefense: 'defense', energy: 'energy', camouflage: 'camouflage', detection: 'eye',
};

export function renderResearchView(container, text, compact) {
  const scrollTop = container.querySelector('.view-content')?.scrollTop ?? 0;
  container.innerHTML = `<h1 id="research-title">${text('research')}</h1>
    <div class="view-content" role="region" aria-labelledby="research-title" tabindex="0">
    <button type="button" class="research-purchase" data-action="buy-science"></button>
    ${compact ? '' : `<p class="muted">${text('researchIntro')}</p>`}
    <ul class="research-list">${Object.keys(technologies).map(key => `<li data-technology-row="${key}">
      <div><h2>${compact ? `<span class="research-symbol" aria-hidden="true">${icon(researchIcons[key])}${['income', 'energy', 'fleetStrength'].includes(key) ? '+' : ''}</span> ` : ''}${text(key)}</h2>
      ${compact ? '' : `<p class="muted">${text(`${key}Description`)}</p>`}<p class="research-effect"></p>
      ${!compact && key === 'camouflage' ? '<p class="muted camouflage-example" hidden></p>' : ''}</div>
      <button type="button" data-technology="${key}"></button>
    </li>`).join('')}</ul></div>`;
  container.querySelector('.view-content').scrollTop = scrollTop;
}

export function updateResearchView(container, faction, { text, format, percent, compact, purchaseQuote }) {
  const purchase = container.querySelector('[data-action="buy-science"]');
  const { count, totalCost, unitCost } = purchaseQuote;
  purchase.textContent = !unitCost ? text('sciencePurchaseNeedsSystem')
    : count > 1 ? text('buySciencePoints', { count: format(count), cost: format(totalCost) })
    : text('buyScience', { cost: format(unitCost) });
  purchase.disabled = count === 0;
  for (const row of container.querySelectorAll('[data-technology-row]')) {
    const key = row.dataset.technologyRow;
    const level = technologyLevel(faction, key);
    const cost = researchCost(faction, key);
    const climateTechnology = key === 'coldAdaptation' || key === 'heatAdaptation';
    const effect = climateTechnology
      ? percent(config.climate.adaptationRetention ** level)
      : key === 'interstellarSpeed' ? text('speedEffect', { value: format(shipSpeed(faction)) })
        : text('multiplier', { value: format(technologyMultiplier(faction, key)) });
    const effectText = row.querySelector('.research-effect');
    const levelText = text('technologyLevel', { value: level });
    if (climateTechnology) {
      const explanation = text('climatePenalty', { value: effect });
      if (compact) {
        if (effectText.dataset.level !== String(level)) {
          effectText.dataset.level = level;
          effectText.title = explanation;
          effectText.innerHTML = `<span aria-hidden="true">${levelText} · ${effect}</span><span class="visually-hidden">${levelText} · ${explanation}</span>`;
        }
      } else effectText.textContent = `${levelText} · ${explanation}`;
    } else effectText.textContent = `${levelText} · ${effect}`;
    if (key === 'camouflage' && !compact) {
      const example = row.querySelector('.camouflage-example');
      example.hidden = level === 0;
      if (level > 0) {
        const multiplier = technologyMultiplier(faction, key);
        // With detection at level zero, a fleet is invisible only below this multiplier.
        const hiddenShips = Math.ceil(multiplier) - 1;
        const fleetSize = 5 * hiddenShips;
        example.textContent = text('camouflageExample', {
          hidden: hiddenShips === 1 ? text('singleShip') : text('ships', { count: format(hiddenShips) }),
          fleet: format(fleetSize),
          detected: format(Math.floor(fleetSize / multiplier)),
        });
      }
    }
    const button = row.querySelector('button');
    button.textContent = text('researchUpgrade', { value: format(cost) });
    button.setAttribute('aria-label', `${text(key)}: ${button.textContent}`);
    button.disabled = !Number.isFinite(cost) || faction.science < cost;
  }
}
