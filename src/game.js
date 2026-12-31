/*
 * Copyright : Cédric Mayer, 2026
 * File : game.js
 * Description : Game setup, save migration, and simulation orchestration.
 * Main entry point :
 * - createGame(): Generate a galaxy and place the starting factions.
 * - advanceGame(): Advance development, movement, combat, and AI turns.
 * - factionApi(): Bind observations and order submission to a faction.
 */

import { gameConfig as config } from '../config/game.js';
import { conflict } from '../config/conflict.js';
import { distance, makeGalaxy } from './galaxy.js';
import { advanceDevelopment, develop, freeSlots, initializeDevelopment, makeStation, stationCost, withdrawPopulation } from './development.js';
import { playAi } from './ai.js';
import { checkAchievements, checkVictory, initializeCampaign, isActive, playerId, random, recordEvent } from './campaign.js';
import { publicSystem, resolveCombat, skirmish, spawnPirates } from './combat.js';
import { addShips, advanceFleets, detectedShips, dockedFleet, setCourse, visibleFleets } from './fleets.js';
import { makeScenarioSystems, scenarios } from './scenarios.js';
import { initializeStatistics, updateTerritoryRecords } from './statistics.js';

export { dockedFleet } from './fleets.js';
export { playerId } from './campaign.js';

export const saveVersion = 4;

export function maxOpponents(count) {
  return Math.min(conflict.opponents.max, count - Math.floor(count / 5) - 1);
}

function newGameState(systems, seed) {
  return {
    version: saveVersion, seed, year: 0, speed: 1, paused: false, nextFleetId: 1,
    factions: {}, systems, fleets: [],
  };
}

function addFaction(state, home, id, name, color, profile) {
  state.factions[id] = { name, color, profile, homeId: home.id, science: 0, visited: [home.id] };
}

export function createGame({ count, seed, opponents = 0, difficulty = 'mixed' }) {
  const systems = makeGalaxy(count, seed);
  const home = systems[0];
  const state = newGameState(systems, seed);
  const homes = [];
  function place(system, ownerId, name, color, profile) {
    homes.push(system);
    system.ownerId = ownerId;
    system.bodies[0].population = config.startingPopulation;
    addFaction(state, system, ownerId, name, color, profile);
    addShips(state, ownerId, system, config.startingShips);
  }
  place(home, playerId, null, conflict.playerColor, null);
  const countAi = Math.min(opponents, maxOpponents(count));
  const candidates = systems.filter(system => !system.ownerId && system.kind === 'star');
  if (countAi < candidates.length) candidates.shift(); // Keep Sirius open when the map can spare it.
  for (let index = 0; index < countAi; index += 1) {
    const spacing = system => Math.min(...homes.map(occupied => distance(occupied, system)));
    candidates.sort((a, b) => spacing(b) - spacing(a));
    const profile = difficulty === 'mixed' ? (index % 2 ? 'advanced' : 'basic') : difficulty;
    place(candidates.shift(), `r${index + 1}`, conflict.opponentNames[index], conflict.factionColors[index], profile);
  }
  initializeDevelopment(state, homes.map(system => system.bodies[0].id));
  initializeCampaign(state);
  initializeStatistics(state);
  return state;
}

export function createScenario(id) {
  if (!Object.hasOwn(scenarios, id)) return null;
  const scenario = scenarios[id];
  const systems = makeScenarioSystems(scenario);
  const state = newGameState(systems, scenario.seed);
  state.scenario = { id };
  addFaction(state, systems[0], playerId, null, conflict.playerColor, null);
  const rivalHome = systems.find(system => system.ownerId === 'r1');
  if (rivalHome) {
    addFaction(state, rivalHome, 'r1', conflict.opponentNames[0], conflict.factionColors[0], null);
    state.factions.r1.visited = systems.filter(system => system.ownerId === 'r1').map(system => system.id);
  }
  initializeDevelopment(state, []);
  for (const [index, system] of systems.entries()) {
    for (const [orbit, body] of system.bodies.entries()) {
      const { buildings, temperature } = scenario.systems[index].worlds[orbit];
      Object.assign(body, { buildings: [...buildings], temperature, bonusType: null });
    }
  }
  initializeCampaign(state);
  for (const { ownerId, shipCount, targetId, offset: [x, y] } of scenario.flights ?? []) {
    const target = systems.find(system => system.id === targetId);
    state.fleets.push({ id: `f${state.nextFleetId++}`, ownerId, shipCount, targetId, systemId: null,
      followId: null, x: target.x + x, y: target.y + y });
  }
  initializeStatistics(state);
  return state;
}

export function loadGame(saved) {
  if (!Array.isArray(saved?.systems) || !saved.systems.length || !Array.isArray(saved.fleets)
    || !saved.factions?.[playerId] || !config.timeSpeeds.includes(saved.speed)
    || (saved.scenario && !Object.hasOwn(scenarios, saved.scenario.id))) return null;
  if (saved.version === 1) {
    initializeDevelopment(saved, [saved.systems[0].bodies[0].id]);
    saved.version = 2;
  }
  if (saved.version === 2) {
    Object.assign(saved.factions[playerId], { name: null, color: conflict.playerColor, profile: null, homeId: saved.systems[0].id });
    for (const fleet of saved.fleets) fleet.followId = null;
    initializeCampaign(saved);
    saved.version = 3;
  }
  if (saved.version === 3) {
    for (const system of saved.systems) {
      const station = system.station;
      system.stations = station
        ? [{ ...makeStation(system, 1), ...station, id: station.id ?? `${system.id}-station` }]
        : [];
      system.nextStationNumber = system.stations.length + 1;
      delete system.station;
    }
    saved.version = 4;
  }
  if (saved.version !== saveVersion) return null;
  if (saved.scenario?.id === 'rebirth' && saved.scenario.hasBuiltShips === undefined) {
    const friendlyShips = saved.fleets.reduce((count, fleet) =>
      count + (fleet.ownerId === playerId ? fleet.shipCount : 0), 0);
    const startingShips = scenarios.rebirth.flights.find(fleet => fleet.ownerId === playerId).shipCount;
    // Older saves did not record production. A new colony used up the starting fleet.
    saved.scenario.hasBuiltShips = friendlyShips > startingShips
      || (friendlyShips > 0 && saved.factions[playerId].colonized.length > 1);
  }
  checkScenarioTip(saved);
  checkCloakedFleetWarning(saved);
  initializeStatistics(saved);
  return saved;
}

function checkCloakedFleetWarning(state) {
  if (state.outcome || state.cloakedFleetWarning) return;
  if (!state.systems.every(system => system.ownerId === playerId)) return;
  if (state.fleets.some(fleet => fleet.ownerId !== playerId && !fleet.systemId && fleet.shipCount > 0
    && !detectedShips(state, playerId, fleet))) {
    state.cloakedFleetWarning = 'pending';
    recordEvent(state, 'cloakedFleetsRemain', playerId);
  }
}

function checkScenarioTip(state) {
  const scenario = state.scenario;
  if (!scenario || scenario.tipStatus || state.outcome) return;
  if (scenarios[scenario.id].tip?.ready(state)) scenario.tipStatus = 'pending';
}

function checkOutcome(state) {
  if (!state.scenario) {
    checkVictory(state);
  } else if (!state.outcome) {
    const won = scenarios[state.scenario.id].objective(state);
    const playerEliminated = !isActive(state, playerId);
    if (won || playerEliminated) {
      state.outcome = { winnerId: won ? playerId : null, playerEliminated, year: state.year };
      state.paused = true;
    }
  }
  state.statistics.gamesWon = Number(state.outcome?.winnerId === playerId);
}

function advanceStep(state, years, reportCombat) {
  for (const system of state.systems) {
    if (!system.ownerId) continue;
    const stats = system.ownerId === playerId ? state.statistics : undefined;
    const ships = advanceDevelopment(system, state.factions[system.ownerId], years, stats);
    if (ships) {
      addShips(state, system.ownerId, system, ships);
      if (stats) stats.shipsBuilt += ships;
      if (system.ownerId === playerId && state.scenario?.id === 'rebirth') state.scenario.hasBuiltShips = true;
    }
  }
  updateTerritoryRecords(state);
  state.year += years;
  advanceFleets(state, years, reportCombat ? (game, first, second, duration) => {
    reportCombat(first.ownerId, second.ownerId);
    skirmish(game, first, second, duration);
  } : skirmish);
  resolveCombat(state, years, reportCombat);
  if (!state.scenario) spawnPirates(state);
  checkAchievements(state);
  checkOutcome(state);
  checkScenarioTip(state);
  checkCloakedFleetWarning(state);
  if (state.scenario && state.paused && state.outcome && !state.outcomeAcknowledged) return;
  if (state.year >= state.nextAiYear) {
    state.nextAiYear += conflict.ai.interval;
    for (const [id, faction] of Object.entries(state.factions)) {
      if (!faction.profile || !isActive(state, id)) continue;
      const api = factionApi(id, () => state, (actorId, order) => applyOrder(state, actorId, order));
      playAi(api, faction.profile, () => random(state));
    }
  }
}

export function advanceGame(state, years, reportCombat) {
  // Limit work performed with stale rates when a build completes during a long update.
  const maxStep = 0.1;
  const previousOutcome = state.outcome;
  for (let elapsed = 0; elapsed < years;) {
    const step = Math.min(maxStep, years - elapsed);
    advanceStep(state, step, reportCombat);
    if (state.scenario && !previousOutcome && state.outcome) break;
    elapsed += step;
  }
}

const success = Object.freeze({ ok: true });
const fail = error => ({ ok: false, error });

export function colonyDonor(system) {
  return system.bodies.filter(body => body.population >= 2)
    .sort((first, second) => freeSlots(system, second) - freeSlots(system, first)
      || second.population - first.population)[0];
}

function settle(state, actorId, order) {
  const system = state.systems.find(candidate => candidate.id === order.systemId);
  if (!system || (system.ownerId && system.ownerId !== actorId)) return fail('invalidSystem');
  if (!system.ownerId && state.fleets.some(fleet => fleet.systemId === system.id && fleet.ownerId !== actorId)) return fail('contestedSystem');
  const station = order.type === 'buildStation';
  const body = system.bodies.find(candidate => candidate.id === order.bodyId);
  if (!station && (!body?.capacity || body.population > 0)) return fail('invalidColony');

  if (!station && order.source === 'population') {
    const donor = system.ownerId === actorId && colonyDonor(system);
    if (!donor) return fail('noPopulation');
    withdrawPopulation(system, donor, state.factions[actorId]);
  } else {
    if (!station && order.source !== 'ships') return fail('invalidOrder');
    const cost = station ? stationCost(system) : config.colonyShipCost;
    const fleet = dockedFleet(state, actorId, system.id);
    if (!fleet || fleet.shipCount < cost) return fail('notEnoughShips');
    fleet.shipCount -= cost;
    if (fleet.shipCount === 0) state.fleets.splice(state.fleets.indexOf(fleet), 1);
  }

  if (!system.ownerId) {
    const history = state.factions[actorId].colonized;
    if (!history.includes(system.id)) history.push(system.id);
    system.ownerId = actorId;
    recordEvent(state, 'colonizationEvent', actorId, { systemId: system.id });
  }
  if (station) {
    system.stations.push(makeStation(system, system.nextStationNumber));
    system.nextStationNumber += 1;
  }
  else body.population = 1;
  if (actorId === playerId) {
    if (!station && body.type === 'planet') state.statistics.planetsColonized += 1;
    if (!station && order.source === 'ships') state.statistics.populationGained += 1;
    updateTerritoryRecords(state);
  }
  return success;
}

function executeOrder(state, actorId, order) {
  if (!Object.hasOwn(state.factions, actorId) || !isActive(state, actorId) || !order || typeof order !== 'object') return fail('invalidOrder');
  switch (order.type) {
    case 'launch':
    case 'redirect':
    case 'followFleet':
    case 'stop': {
      const fleet = state.fleets.find(candidate => candidate.id === order.fleetId && candidate.ownerId === actorId);
      if (!fleet) return fail('invalidFleet');
      const error = setCourse(state, actorId, fleet, order);
      return error ? fail(error) : success;
    }
    case 'renameFleet': {
      const fleet = state.fleets.find(candidate => candidate.id === order.fleetId && candidate.ownerId === actorId);
      if (!fleet) return fail('invalidFleet');
      if (typeof order.name !== 'string' || order.name.trim().length > conflict.fleetNameLength) return fail('invalidFleetName');
      fleet.name = order.name.trim() || undefined;
      return success;
    }
    case 'colonize':
    case 'buildStation':
      return settle(state, actorId, order);
    case 'construct':
    case 'buildShips':
    case 'cancelProduction':
    case 'buyScience':
    case 'research': {
      const error = develop(state, actorId, order);
      if (error) return fail(error);
      if (actorId === playerId && order.type === 'research') {
        state.statistics.technologyUpgrades += 1;
        state.statistics.technologyRecords[order.technology] = state.factions[actorId].technologies[order.technology];
      }
      return success;
    }
    default:
      return fail('invalidOrder');
  }
}

export function applyOrder(state, actorId, order) {
  const result = executeOrder(state, actorId, order);
  if (result.ok) {
    checkAchievements(state);
    checkOutcome(state);
    checkScenarioTip(state);
    checkCloakedFleetWarning(state);
  }
  return result;
}

// The host supplies its current state and submits commands through its save/update loop.
export function factionApi(actorId, getState, submit) {
  return Object.freeze({
    observe() {
      const state = getState();
      if (!state || !Object.hasOwn(state.factions, actorId)) return null;
      return structuredClone({ actorId, year: state.year, paused: state.paused, speed: state.speed,
        faction: state.factions[actorId], systems: state.systems.map(system => publicSystem(state, actorId, system)),
        factions: Object.entries(state.factions).map(([id, faction]) => ({ id, name: faction.name, color: faction.color, active: isActive(state, id) })),
        fleets: visibleFleets(state, actorId), outcome: state.outcome,
        ...(state.scenario && { scenario: state.scenario }),
        events: state.events.filter(event => event.ownerId === actorId),
      });
    },
    issue(order) {
      const result = submit(actorId, order);
      return { ...result };
    },
  });
}
