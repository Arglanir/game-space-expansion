import { gameConfig as config } from '../config/game.js';
import { distance, makeGalaxy } from './galaxy.js';
import { advanceDevelopment, develop, freeSlots, initializeDevelopment, makeStation, shipSpeed, withdrawPopulation } from './development.js';

export const playerId = 'player';
export const saveVersion = 2;

export function createGame({ count, seed }) {
  const systems = makeGalaxy(count, seed);
  const home = systems[0];
  const state = {
    version: saveVersion, seed, year: 0, speed: 1, paused: false, nextFleetId: 2,
    factions: { [playerId]: { science: 0, visited: [home.id] } },
    systems,
    fleets: [{ id: 'f1', ownerId: playerId, shipCount: config.startingShips,
      x: home.x, y: home.y, systemId: home.id, targetId: null }],
  };
  initializeDevelopment(state, home.bodies[0].id);
  return state;
}

export function loadGame(saved) {
  if (!Array.isArray(saved?.systems) || !saved.systems.length || !Array.isArray(saved.fleets)
    || !saved.factions?.[playerId] || !config.timeSpeeds.includes(saved.speed)) return null;
  if (saved.version === 1) {
    initializeDevelopment(saved, saved.systems[0].bodies[0].id);
    saved.version = saveVersion;
  }
  return saved.version === saveVersion ? saved : null;
}

export function dockedFleet(state, actorId, systemId) {
  return state.fleets.find(fleet => fleet.ownerId === actorId && fleet.systemId === systemId);
}

function advanceStep(state, years) {
  for (const system of state.systems) {
    if (!system.ownerId) continue;
    const ships = advanceDevelopment(system, state.factions[system.ownerId], years);
    if (ships) {
      const docked = dockedFleet(state, system.ownerId, system.id);
      if (docked) docked.shipCount += ships;
      else state.fleets.push({ id: `f${state.nextFleetId++}`, ownerId: system.ownerId, shipCount: ships,
        x: system.x, y: system.y, systemId: system.id, targetId: null });
    }
  }

  for (const fleet of [...state.fleets]) {
    if (!fleet.targetId) continue;
    const target = state.systems.find(system => system.id === fleet.targetId);
    const remaining = distance(fleet, target);
    const faction = state.factions[fleet.ownerId];
    const travel = years * shipSpeed(faction);
    if (travel < remaining) {
      fleet.x += (target.x - fleet.x) * travel / remaining;
      fleet.y += (target.y - fleet.y) * travel / remaining;
      continue;
    }

    if (!faction.visited.includes(target.id)) {
      faction.visited.push(target.id);
      faction.science += config.firstVisitScience;
    }
    const docked = dockedFleet(state, fleet.ownerId, target.id);
    if (docked) {
      docked.shipCount += fleet.shipCount;
      state.fleets.splice(state.fleets.indexOf(fleet), 1);
    } else {
      Object.assign(fleet, { x: target.x, y: target.y, systemId: target.id, targetId: null });
    }
  }
  state.year += years;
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

function sendFleet(state, actorId, fleet, order) {
  const target = state.systems.find(system => system.id === order.targetId);
  if (!target || target.id === fleet.systemId) return fail('invalidDestination');

  if (order.type === 'redirect') {
    if (fleet.systemId) return fail('invalidFleet');
    fleet.targetId = target.id;
    return success;
  }

  if (!fleet.systemId) return fail('invalidFleet');
  if (!Number.isInteger(order.shipCount) || order.shipCount < 1 || order.shipCount > fleet.shipCount) {
    return fail('invalidShipCount');
  }
  if (order.shipCount === fleet.shipCount) {
    Object.assign(fleet, { systemId: null, targetId: target.id });
  } else {
    fleet.shipCount -= order.shipCount;
    state.fleets.push({ ...fleet, id: `f${state.nextFleetId++}`, ownerId: actorId,
      shipCount: order.shipCount, systemId: null, targetId: target.id });
  }
  return success;
}

export function colonyDonor(system) {
  return system.bodies.filter(body => body.population >= 2)
    .sort((first, second) => freeSlots(system, second) - freeSlots(system, first)
      || second.population - first.population)[0];
}

function settle(state, actorId, order) {
  const system = state.systems.find(candidate => candidate.id === order.systemId);
  if (!system || (system.ownerId && system.ownerId !== actorId)) return fail('invalidSystem');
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

  system.ownerId = actorId;
  if (station) system.station = makeStation(system);
  else body.population = 1;
  return success;
}

export function applyOrder(state, actorId, order) {
  if (!Object.hasOwn(state.factions, actorId) || !order || typeof order !== 'object') return fail('invalidOrder');
  switch (order.type) {
    case 'launch':
    case 'redirect':
    case 'stop': {
      const fleet = state.fleets.find(candidate => candidate.id === order.fleetId && candidate.ownerId === actorId);
      if (!fleet) return fail('invalidFleet');
      if (order.type !== 'stop') return sendFleet(state, actorId, fleet, order);
      if (!fleet.targetId) return fail('invalidFleet');
      fleet.targetId = null;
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

// The host supplies its current state and submits commands through its save/update loop.
export function factionApi(actorId, getState, submit) {
  return Object.freeze({
    observe() {
      const state = getState();
      if (!state || !Object.hasOwn(state.factions, actorId)) return null;
      // Add detected enemy fleets here when detection and combat are implemented.
      return structuredClone({ actorId, year: state.year, paused: state.paused, speed: state.speed,
        faction: state.factions[actorId], systems: state.systems,
        fleets: state.fleets.filter(fleet => fleet.ownerId === actorId),
      });
    },
    issue(order) {
      const result = submit(actorId, order);
      return { ...result };
    },
  });
}
