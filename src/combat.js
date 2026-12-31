/*
 * Copyright : Cédric Mayer, 2026
 * File : combat.js
 * Description : Fleet battles, system sieges, pirate raids, and defense estimates.
 * Main entry point :
 * - resolveCombat(): Resolve battles and raids in systems, including conquest.
 * - skirmish(): Exchange damage between two fleets in contact.
 * - spawnPirates(): Start a raid when the next campaign event is due.
 */

import { conflict } from '../config/conflict.js';
import { playerId, random, recordEvent } from './campaign.js';
import { sites, systemOutput, technologyMultiplier } from './development.js';
import { dockedFleet } from './fleets.js';
import { countDefeatedOpponent, updateTerritoryRecords } from './statistics.js';

const fleetStrength = (state, fleet) => fleet.shipCount * technologyMultiplier(state.factions[fleet.ownerId], 'fleetStrength');

function hits(state, strength, years) {
  const expected = strength * years * conflict.hitsPerStrengthPerYear;
  const whole = Math.floor(expected);
  return whole + (expected > whole && random(state) < expected - whole ? 1 : 0);
}

function removeShips(state, fleet, damage, attackerId) {
  const lost = Math.min(fleet.shipCount, damage);
  if (!lost) return;
  fleet.shipCount -= lost;
  if (!state.statistics) return;
  if (fleet.ownerId === playerId) state.statistics.shipsLost += lost;
  else if (attackerId === playerId) state.statistics.enemyShipsDestroyed += lost;
  if (!fleet.shipCount) countDefeatedOpponent(state, fleet.ownerId, attackerId);
}

export function skirmish(state, first, second, years) {
  const damageToFirst = hits(state, fleetStrength(state, second), years);
  const damageToSecond = hits(state, fleetStrength(state, first), years);
  removeShips(state, first, damageToFirst, second.ownerId);
  removeShips(state, second, damageToSecond, first.ownerId);
}

export function publicSystem(state, observerId, system) {
  const resident = dockedFleet(state, system.ownerId, system.id);
  const garrison = resident?.shipCount ?? 0;
  const output = systemOutput(system, state.factions[observerId]);
  const defenseEstimate = garrison + output.defense * conflict.defenseShipEquivalent
    / technologyMultiplier(state.factions[observerId], 'fleetStrength');
  const occupiers = state.fleets.filter(fleet => fleet.systemId === system.id && fleet.ownerId !== system.ownerId && fleet.shipCount > 0)
    .map(fleet => ({ ownerId: fleet.ownerId, shipCount: fleet.shipCount }));
  const visited = system.ownerId === observerId || state.factions[observerId].visited.includes(system.id);
  const population = sites(system).reduce((total, body) => total + body.population, 0);
  const publicFields = { garrison, defenseEstimate, occupiers, visited, population };
  const { buildQueue, shipQueue, nextStationNumber, bodies, stations, ...visibleSystem } = system;
  if (visited) Object.assign(visibleSystem, { bodies, stations, station: stations[0] ?? null });
  if (system.ownerId === observerId) Object.assign(visibleSystem, { buildQueue, shipQueue });
  return { ...visibleSystem, ...publicFields };
}

function removeTarget(state, system, defender, attackerId) {
  const targets = [];
  const priority = conflict.priorityTargetWeight;
  if (defender?.shipCount) targets.push({ weight: defender.shipCount * priority, remove: () => removeShips(state, defender, 1, attackerId) });
  for (const body of sites(system)) {
    for (const [index, type] of body.buildings.entries()) {
      targets.push({ weight: type === 'defense' ? priority : 1, remove: () => body.buildings.splice(index, 1) });
    }
  }
  for (const [index, station] of system.stations.entries()) {
    targets.push({ weight: 1, remove: () => {
      system.buildQueue = system.buildQueue.filter(job => job.bodyId !== station.id);
      system.stations.splice(index, 1);
    } });
  }
  const total = targets.reduce((sum, target) => sum + target.weight, 0);
  if (!total) return;
  let roll = random(state) * total;
  for (const target of targets) {
    roll -= target.weight;
    if (roll < 0) {
      target.remove();
      return;
    }
  }
}

function capture(state, system, conqueror) {
  const formerOwner = system.ownerId;
  const details = { systemId: system.id, attackerId: conqueror };
  state.factions[conqueror].attacks += 1;
  system.ownerId = sites(system).some(body => body.population > 0) ? conqueror : null;
  if (state.statistics && system.ownerId === playerId) {
    state.statistics.systemsConquered += 1;
    updateTerritoryRecords(state);
  }
  countDefeatedOpponent(state, formerOwner, conqueror);
  system.buildQueue = [];
  system.shipQueue = [];
  recordEvent(state, 'conqueredEvent', conqueror, details);
  recordEvent(state, 'lostSystemEvent', formerOwner, details);
}

export function resolveCombat(state, years, reportCombat) {
  for (const system of state.systems) {
    const local = state.fleets.filter(fleet => fleet.systemId === system.id && fleet.shipCount > 0);
    if (!system.ownerId) {
      if (local.length > 1) {
        reportCombat?.(local[0].ownerId, local[1].ownerId);
        skirmish(state, local[0], local[1], years);
      }
      continue;
    }
    const defense = () => systemOutput(system, state.factions[system.ownerId]).defense * conflict.defenseShipEquivalent;
    const defender = local.find(fleet => fleet.ownerId === system.ownerId);
    const attacker = local.find(fleet => fleet.ownerId !== system.ownerId);
    if (attacker && system.siegeOwnerId !== system.ownerId) {
      recordEvent(state, 'attackEvent', system.ownerId, { systemId: system.id, attackerId: attacker.ownerId });
    }
    system.siegeOwnerId = attacker ? system.ownerId : null;
    if (attacker) {
      reportCombat?.(system.ownerId, attacker.ownerId);
      const guarding = defense() + (defender ? fleetStrength(state, defender) : 0);
      if (guarding) {
        const losses = hits(state, guarding, years);
        const damage = hits(state, fleetStrength(state, attacker), years);
        for (let hit = 0; hit < damage && (defender?.shipCount || defense() > 0); hit += 1) removeTarget(state, system, defender, attacker.ownerId);
        removeShips(state, attacker, losses, system.ownerId);
      }
      if (attacker.shipCount && !defender?.shipCount && !defense()) capture(state, system, attacker.ownerId);
    }
    if (!system.stations.length && !system.bodies.some(body => body.population > 0)) {
      const formerOwner = system.ownerId;
      system.ownerId = null;
      system.shipQueue = [];
      if (formerOwner && attacker) countDefeatedOpponent(state, formerOwner, attacker.ownerId);
    }
    if (system.pirates) {
      const owner = system.ownerId;
      reportCombat?.(owner);
      const fleet = local.find(candidate => candidate.ownerId === owner && candidate.shipCount > 0);
      const damage = hits(state, defense() + (fleet ? fleetStrength(state, fleet) : 0), years);
      if (fleet) removeShips(state, fleet, hits(state, system.pirates, years));
      system.pirates = Math.max(0, system.pirates - damage);
      if (!system.pirates && owner) recordEvent(state, 'piratesClearedEvent', owner, { systemId: system.id });
    }
  }
  state.fleets = state.fleets.filter(fleet => fleet.shipCount > 0);
}

export function spawnPirates(state) {
  if (state.year < state.nextPirateYear) return;
  const { interval, size } = conflict.pirates;
  state.nextPirateYear += interval[0] + random(state) * (interval[1] - interval[0]);
  const targets = state.systems.filter(system => system.ownerId && !system.pirates);
  if (!targets.length) return;
  const target = targets[Math.floor(random(state) * targets.length)];
  target.pirates = size[0] + Math.floor(random(state) * (size[1] - size[0] + 1));
  recordEvent(state, 'piratesEvent', target.ownerId, { systemId: target.id });
}
