/*
 * Copyright : Cédric Mayer, 2026
 * File : ai.js
 * Description : Basic and advanced computer opponent behavior.
 * Main entry point :
 * - playAi(): Read a faction's observations and issue its development and fleet orders.
 */

import { conflict } from '../config/conflict.js';
import { buildings, development, technologies } from '../config/development.js';
import { gameConfig } from '../config/game.js';
import { climate, freeSlots, researchCost, sites, systemOutput, technologyMultiplier } from './development.js';
import { distance } from './galaxy.js';

const nearest = (from, options) => [...options].sort((a, b) => distance(from, a) - distance(from, b))[0];
const choose = (options, random) => options[Math.floor(random() * options.length)];
const emptySite = system => system.bodies.find(body => body.capacity && !body.population);

function settleOutpost(api, system, ships) {
  const body = emptySite(system);
  if (body && ships >= gameConfig.colonyShipCost) {
    return api.issue({ type: 'colonize', systemId: system.id, bodyId: body.id, source: 'ships' }).ok;
  }
  if (!body && !system.station && ships >= gameConfig.stationShipCost) {
    return api.issue({ type: 'buildStation', systemId: system.id }).ok;
  }
  return false;
}

function construct(api, system, faction, advanced, developing) {
  const available = sites(system).filter(body => freeSlots(system, body) > 0);
  if (!available.length || system.buildQueue.length) return;
  const output = systemOutput(system, faction);
  const hasLab = sites(system).some(body => body.buildings.includes('lab'));
  const priority = [];
  if (output.demand >= output.supply) priority.push('powerPlant');
  if (system.pirates || system.occupiers.length) priority.push('defense');
  if (advanced && !hasLab && (system.kind !== 'star' || developing || output.shipyards)) priority.push('lab');
  if (!developing && !output.shipyards && system.kind === 'star') priority.push('shipyard');
  if (output.production < 8) priority.push('factory');
  if (advanced && !hasLab) priority.push('lab');
  priority.push('defense', 'factory');
  const building = priority.find(type => buildings[type].credits <= faction.credits);
  if (building) {
    const body = available.find(site => site.bonusType === building) ?? available[0];
    api.issue({ type: 'construct', systemId: system.id, bodyId: body.id, building });
  }
}

export function playAi(api, profile, random) {
  const state = api.observe();
  const { faction, systems, actorId } = state;
  const advanced = profile === 'advanced';
  const owned = systems.filter(system => system.ownerId === actorId);
  const fleets = state.fleets.filter(fleet => fleet.ownerId === actorId);
  const byId = id => systems.find(system => system.id === id);
  if (advanced && random() < conflict.ai.researchChance) {
    const affordable = Object.keys(technologies).filter(key => researchCost(faction, key) <= faction.science);
    if (affordable.length) api.issue({ type: 'research', technology: choose(affordable, random) });
  }
  for (const fleet of fleets) {
    const system = byId(fleet.systemId);
    if (system && !system.ownerId) settleOutpost(api, system, fleet.shipCount);
  }

  const home = owned.find(system => system.id === faction.homeId);
  const homeworld = home?.bodies[0];
  const developing = homeworld && homeworld.population < climate(homeworld, faction).capacity * conflict.ai.homeDevelopment;
  const claimedTargets = new Set(fleets.map(fleet => fleet.targetId || fleet.systemId));
  for (const system of owned) {
    const fleet = fleets.find(candidate => candidate.systemId === system.id);
    const ships = fleet?.shipCount ?? 0;
    const settle = emptySite(system);
    const stillDeveloping = Boolean(system === home && developing);
    if (settle && !stillDeveloping && system.bodies.some(body => body.population >= 2 && freeSlots(system, body) > 0)) {
      api.issue({ type: 'colonize', systemId: system.id, bodyId: settle.id, source: 'population' });
    } else construct(api, system, faction, advanced, stillDeveloping);

    if (stillDeveloping && !system.pirates) continue;
    const reserve = conflict.ai.expansionReserve;
    const unclaimed = systems.filter(candidate => !candidate.ownerId && !claimedTargets.has(candidate.id)
      && ships >= reserve + (emptySite(candidate) ? gameConfig.colonyShipCost : gameConfig.stationShipCost));
    let target = nearest(system, unclaimed);
    let count = target && (emptySite(target) ? gameConfig.colonyShipCost : gameConfig.stationShipCost);
    if (!target && ships >= conflict.ai.attackBatch + reserve) {
      const rivals = systems.filter(candidate => candidate.ownerId && candidate.ownerId !== actorId && !claimedTargets.has(candidate.id));
      if (advanced) {
        count = ships - reserve;
        const strength = count * technologyMultiplier(faction, 'fleetStrength');
        target = rivals.filter(candidate => candidate.defenseEstimate * 1.2 < strength)
          .sort((a, b) => a.defenseEstimate + distance(system, a) - b.defenseEstimate - distance(system, b))[0];
      } else {
        target = choose(rivals, random);
        count = conflict.ai.attackBatch;
      }
    }
    if (target && !system.pirates && !system.occupiers.length
      && api.issue({ type: 'launch', fleetId: fleet.id, targetId: target.id, shipCount: count }).ok) claimedTargets.add(target.id);
    const batch = Math.min(conflict.ai.shipBatch, Math.floor(faction.credits / development.ship.credits));
    if (batch > 0 && !system.shipQueue.length && systemOutput(system, faction).shipyards) {
      api.issue({ type: 'buildShips', systemId: system.id, shipCount: batch });
    }
  }
  // A faction with no remaining colonies can still found a new one from its surviving fleet.
  if (!owned.length) {
    for (const fleet of fleets.filter(candidate => !candidate.targetId && !candidate.followId)) {
      const current = byId(fleet.systemId);
      if (current && (current.ownerId || fleet.shipCount >= (emptySite(current) ? gameConfig.colonyShipCost : gameConfig.stationShipCost))) continue;
      const options = systems.filter(system => !system.ownerId && system.id !== fleet.systemId
        && fleet.shipCount >= (emptySite(system) ? gameConfig.colonyShipCost : gameConfig.stationShipCost));
      const target = nearest(fleet, options) ?? nearest(fleet, systems.filter(system => system.ownerId));
      if (target) api.issue({ type: fleet.systemId ? 'launch' : 'redirect', fleetId: fleet.id, targetId: target.id, shipCount: fleet.shipCount });
    }
  }
}
