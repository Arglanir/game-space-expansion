/*
 * Copyright : Cédric Mayer, 2026
 * File : development.js
 * Description : Economy, population growth, production, and technology effects.
 * Main entry point :
 * - systemOutput(): Calculate a system's energy, income, production, and defenses.
 * - advanceDevelopment(): Grow colonies and advance production and research income.
 * - develop(): Validate and apply construction, shipbuilding, and research orders.
 */

import { conflict } from '../config/conflict.js';
import { buildings, development as config, technologies } from '../config/development.js';
import { gameConfig } from '../config/game.js';

const buildingTypes = Object.keys(buildings);

export const technologyLevel = (faction, key) => faction?.technologies?.[key] ?? 0;
export const technologyMultiplier = (faction, key) => 1 + technologyLevel(faction, key) * technologies[key].perLevel;
export const researchCost = (faction, key) => Math.ceil(technologies[key].baseCost * technologies[key].costGrowth ** technologyLevel(faction, key));
export const shipSpeed = faction => gameConfig.shipSpeed * technologyMultiplier(faction, 'interstellarSpeed');

export function sciencePurchaseQuote(state, ownerId) {
  const ownedSystems = state.systems.filter(system => system.ownerId === ownerId).length;
  const unitCost = config.scienceCostPerSystem * ownedSystems;
  const count = unitCost ? Math.max(0, Math.floor(state.factions[ownerId].credits / unitCost)) : 0;
  return { count, totalCost: count * unitCost, unitCost };
}

export function initializeDevelopment(state, starterIds) {
  for (const faction of Object.values(state.factions)) {
    faction.credits = config.startingCredits;
    faction.technologies = {};
  }
  for (const system of state.systems) {
    system.buildQueue = [];
    system.shipQueue = [];
    system.stations = [];
    system.nextStationNumber = 1;
    for (const body of system.bodies) {
      body.buildings = [];
      const starter = starterIds.includes(body.id);
      body.temperature = starter ? 0 : config.climate.byOrbit[body.orbit - 1];
      if (body.capacity) body.bonusType = buildingTypes[body.hue % buildingTypes.length];
      if (starter) body.buildings.push('factory');
      const capacity = climate(body).capacity;
      if (body.population > capacity) body.legacyCapacity = Math.ceil(body.population);
    }
  }
}

export function makeStation(system, number) {
  return { id: `${system.id}-station-${number}`, type: 'station', number, population: 1, capacity: 1, temperature: 0,
    buildings: [], bonusType: system.kind === 'star' ? null : 'lab' };
}

export const stationCost = system => gameConfig.stationShipCost * (system.stations.length + 1);
export const sites = system => [...system.bodies, ...system.stations];

export function climate(body, faction) {
  const degree = body.temperature;
  const key = degree < 0 ? 'coldAdaptation' : 'heatAdaptation';
  const penalty = Math.abs(degree) * config.climate.adaptationRetention ** technologyLevel(faction, key);
  const capacity = Math.round(body.capacity * (1 - penalty));
  return { capacity: Math.max(Math.min(gameConfig.populationCapacity.min, body.capacity), capacity, body.legacyCapacity ?? 0),
    growth: gameConfig.populationGrowthPerYear * (1 - penalty) };
}

export const freeSlots = (system, body) => Math.floor(body.population) - body.buildings.length
  - system.buildQueue.filter(job => job.bodyId === body.id).length;

export function bestColonySite(system, faction) {
  return system.bodies.filter(body => body.capacity && !body.population)
    .sort((first, second) => climate(second, faction).growth - climate(first, faction).growth
      || climate(second, faction).capacity - climate(first, faction).capacity || first.orbit - second.orbit)[0];
}

export function withdrawPopulation(system, body, faction) {
  body.population -= 1;
  if (freeSlots(system, body) >= 0) return;
  const reservation = system.buildQueue.findLastIndex(job => job.bodyId === body.id);
  if (reservation >= 0) {
    const [job] = system.buildQueue.splice(reservation, 1);
    faction.credits += job.credits;
  }
  if (body.buildings.length > Math.floor(body.population)) body.buildings.pop();
}

export function systemOutput(system, faction) {
  const output = { supply: 0, demand: 0, income: 0, science: 0, production: 0, defense: 0, shipRate: 0, shipyards: 0 };
  const colonies = sites(system).filter(body => body.population > 0);
  for (const body of colonies) {
    const station = body.type === 'station';
    output.supply += station ? config.stationEnergy : config.colonyEnergy;
    for (const type of body.buildings) {
      const building = buildings[type];
      const bonus = type === body.bonusType ? (station ? config.scientificStationMultiplier : config.bodyBonusMultiplier) : 1;
      output.supply += (building.energySupply ?? 0) * bonus;
      output.demand += building.energy ?? 0;
      output.production += (building.production ?? 0) * bonus;
      output.income += (building.income ?? 0) * bonus;
      output.science += (building.science ?? 0) * bonus;
      output.shipRate += (building.shipRate ?? 0) * bonus;
      output.defense += (building.defense ?? 0) * bonus;
      if (type === 'shipyard') output.shipyards += 1;
    }
  }
  output.supply *= technologyMultiplier(faction, 'energy');
  output.power = output.demand ? Math.min(1, output.supply / output.demand) : 1;
  output.production = output.production * output.power + colonies.length * config.colonyWorkPerYear;
  output.income = (output.income * output.power + colonies.length * config.colonyIncomePerYear) * technologyMultiplier(faction, 'income');
  if (system.pirates) output.income *= conflict.pirates.incomeMultiplier;
  output.science *= output.power;
  output.shipRate = output.shipyards ? (1 + output.shipRate) * output.power * config.ship.productionMultiplier : 0;
  output.defense *= output.power * technologyMultiplier(faction, 'planetaryDefense');
  return output;
}

export function shipBudget(systems, actorId, faction, system) {
  const maximum = Math.floor(faction.credits / config.ship.credits);
  const capacity = site => {
    const output = systemOutput(site, faction);
    return output.production * output.shipRate;
  };
  const local = system.ownerId === actorId ? capacity(system) : 0;
  if (!local || !maximum) return { maximum: 0, suggested: 0 };
  const total = systems.filter(site => site.ownerId === actorId).reduce((sum, site) => sum + capacity(site), 0);
  return { maximum, suggested: Math.max(1, Math.floor(maximum * local / total)) };
}

function shipWorkPerYear(output, sharesProduction) {
  const share = sharesProduction ? 1 - config.buildingProductionShare : 1;
  return output.production * output.shipRate * share;
}

export const shipsPerYear = (output, sharesProduction) => shipWorkPerYear(output, sharesProduction) / config.ship.work;

function advanceBuildQueue(system, work) {
  while (work > 0 && system.buildQueue.length) {
    const job = system.buildQueue[0];
    const used = Math.min(work, job.work - job.progress);
    job.progress += used;
    work -= used;
    if (job.progress < job.work) break;
    sites(system).find(body => body.id === job.bodyId).buildings.push(job.building);
    system.buildQueue.shift();
  }
}

function advanceShipQueue(system, work) {
  let completed = 0;
  while (work > 0 && system.shipQueue.length) {
    const job = system.shipQueue[0];
    const available = job.progress + work;
    const ships = Math.min(job.remaining, Math.floor(available / job.work));
    job.remaining -= ships;
    completed += ships;
    if (job.remaining) {
      job.progress = available - ships * job.work;
      break;
    }
    work = available - ships * job.work;
    system.shipQueue.shift();
  }
  return completed;
}

export function advanceDevelopment(system, faction, years, stats) {
  const output = systemOutput(system, faction);
  const credits = output.income * years;
  const science = output.science * years;
  faction.credits += credits;
  faction.science += science;
  if (stats) {
    stats.creditsProduced += credits;
    stats.scienceProduced += science;
  }
  for (const body of system.bodies) {
    if (!body.population) continue;
    const { capacity, growth } = climate(body, faction);
    if (body.population < capacity) {
      const nextPopulation = Math.min(capacity, body.population + growth * years);
      if (stats) stats.populationGained += nextPopulation - body.population;
      body.population = nextPopulation;
    }
  }
  const work = output.production * years;
  const competing = system.buildQueue.length > 0 && system.shipQueue.length > 0 && output.shipRate > 0;
  advanceBuildQueue(system, competing ? work * config.buildingProductionShare : work);
  return advanceShipQueue(system, shipWorkPerYear(output, competing) * years);
}

// Returns an error key, or null after an accepted order.
export function develop(state, actorId, order) {
  const faction = state.factions[actorId];
  if (order.type === 'buyScience') {
    const { count, totalCost, unitCost } = sciencePurchaseQuote(state, actorId);
    if (!unitCost) return 'sciencePurchaseNeedsSystem';
    if (!count) return 'notEnoughCredits';
    faction.credits -= totalCost;
    faction.science += count;
    return null;
  }
  if (order.type === 'research') {
    if (!Object.hasOwn(technologies, order.technology)) return 'invalidResearch';
    const cost = researchCost(faction, order.technology);
    if (!Number.isFinite(cost) || faction.science < cost) return 'notEnoughScience';
    faction.science -= cost;
    faction.technologies[order.technology] = technologyLevel(faction, order.technology) + 1;
    return null;
  }

  const system = state.systems.find(candidate => candidate.id === order.systemId && candidate.ownerId === actorId);
  if (!system) return 'invalidSystem';
  if (order.type === 'construct') {
    if (!Object.hasOwn(buildings, order.building)) return 'invalidBuilding';
    const body = sites(system).find(candidate => candidate.id === order.bodyId);
    if (!body || freeSlots(system, body) < 1) return 'noBuildingSlot';
    const { credits, work } = buildings[order.building];
    if (faction.credits < credits) return 'notEnoughCredits';
    faction.credits -= credits;
    system.buildQueue.push({ bodyId: body.id, building: order.building, credits, work, progress: 0 });
    return null;
  }

  if (order.type === 'buildShips') {
    if (!systemOutput(system, faction).shipyards) return 'shipyardRequired';
    const count = order.shipCount;
    if (!Number.isSafeInteger(count) || count < 1) return 'invalidShipCount';
    const { credits, work } = config.ship;
    if (faction.credits < credits * count) return 'notEnoughCredits';
    faction.credits -= credits * count;
    system.shipQueue.push({ remaining: count, credits, work, progress: 0 });
    return null;
  }

  const queue = order.queue === 'building' ? system.buildQueue : order.queue === 'ships' ? system.shipQueue : null;
  if (!queue || !Number.isInteger(order.index) || order.index < 0 || order.index >= queue.length) return 'invalidQueue';
  const [job] = queue.splice(order.index, 1);
  faction.credits += job.credits * (job.remaining ?? 1);
  return null;
}
