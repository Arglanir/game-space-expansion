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
import { advanceDevelopment, develop, freeSlots, initializeDevelopment, makeStation, withdrawPopulation } from './development.js';
import { playAi } from './ai.js';
import { checkAchievements, checkVictory, initializeCampaign, isActive, random, recordEvent } from './campaign.js';
import { publicSystem, resolveCombat, skirmish, spawnPirates } from './combat.js';
import { addShips, advanceFleets, dockedFleet, setCourse, visibleFleets } from './fleets.js';

export { dockedFleet } from './fleets.js';

export const playerId = 'player';
export const saveVersion = 3;

export function maxOpponents(count) {
  return Math.min(conflict.opponents.max, count - Math.floor(count / 5) - 1);
}

export function createGame({ count, seed, opponents = 0, difficulty = 'mixed' }) {
  const systems = makeGalaxy(count, seed);
  const home = systems[0];
  const state = {
    version: saveVersion, seed, year: 0, speed: 1, paused: false, nextFleetId: 1,
    factions: {}, systems, fleets: [],
  };
  const homes = [];
  function place(system, ownerId, name, color, profile) {
    homes.push(system);
    system.ownerId = ownerId;
    system.bodies[0].population = config.startingPopulation;
    state.factions[ownerId] = { name, color, profile, homeId: system.id, science: 0, visited: [system.id] };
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
  return state;
}

export function loadGame(saved) {
  if (!Array.isArray(saved?.systems) || !saved.systems.length || !Array.isArray(saved.fleets)
    || !saved.factions?.[playerId] || !config.timeSpeeds.includes(saved.speed)) return null;
  if (saved.version === 1) {
    initializeDevelopment(saved, [saved.systems[0].bodies[0].id]);
    saved.version = 2;
  }
  if (saved.version === 2) {
    Object.assign(saved.factions[playerId], { name: null, color: conflict.playerColor, profile: null, homeId: saved.systems[0].id });
    for (const fleet of saved.fleets) fleet.followId = null;
    initializeCampaign(saved);
    saved.version = saveVersion;
  }
  return saved.version === saveVersion ? saved : null;
}

function advanceStep(state, years) {
  for (const system of state.systems) {
    if (!system.ownerId) continue;
    const ships = advanceDevelopment(system, state.factions[system.ownerId], years);
    if (ships) addShips(state, system.ownerId, system, ships);
  }
  state.year += years;
  advanceFleets(state, years, skirmish);
  resolveCombat(state, years);
  spawnPirates(state);
  checkAchievements(state);
  checkVictory(state);
  if (state.year >= state.nextAiYear) {
    state.nextAiYear += conflict.ai.interval;
    for (const [id, faction] of Object.entries(state.factions)) {
      if (!faction.profile || !isActive(state, id)) continue;
      const api = factionApi(id, () => state, (actorId, order) => applyOrder(state, actorId, order));
      playAi(api, faction.profile, () => random(state));
    }
  }
}

export function advanceGame(state, years) {
  // Limit work performed with stale rates when a build completes during a long update.
  const maxStep = 0.1;
  for (let elapsed = 0; elapsed < years;) {
    const step = Math.min(maxStep, years - elapsed);
    advanceStep(state, step);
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
  if (station ? system.station : !body?.capacity || body.population > 0) return fail('invalidColony');

  if (!station && order.source === 'population') {
    const donor = system.ownerId === actorId && colonyDonor(system);
    if (!donor) return fail('noPopulation');
    withdrawPopulation(system, donor, state.factions[actorId]);
  } else {
    if (!station && order.source !== 'ships') return fail('invalidOrder');
    const cost = station ? config.stationShipCost : config.colonyShipCost;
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
  if (station) system.station = makeStation(system);
  else body.population = 1;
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
    case 'research': {
      const error = develop(state, actorId, order);
      return error ? fail(error) : success;
    }
    default:
      return fail('invalidOrder');
  }
}

export function applyOrder(state, actorId, order) {
  const result = executeOrder(state, actorId, order);
  if (result.ok) {
    checkAchievements(state);
    checkVictory(state);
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
        events: state.events.filter(event => event.ownerId === actorId),
      });
    },
    issue(order) {
      const result = submit(actorId, order);
      return { ...result };
    },
  });
}
