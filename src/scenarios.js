/*
 * Copyright : Cédric Mayer, 2026
 * File : scenarios.js
 * Description : Fixed tutorial maps, starting positions, and victory conditions.
 */

import { sites } from './development.js';
import { distance } from './galaxy.js';

const player = 'player';
const rival = 'r1';
const planet = (capacity = 4, temperature = 0, population = 0, buildings = []) => ({ capacity, temperature, population, buildings });
const homeworld = (population = 1) => planet(6, 0, population, ['factory']);
const system = (id, name, x, y, worlds, ownerId = null) => ({ id, name, x, y, worlds, ownerId });
const home = population => system('s1', 'Sol', 0, 0, [homeworld(population)], player);
const sirius = () => system('s2', 'Sirius', 2, 0, [planet()]);
const ownsAll = state => state.systems.every(system => system.ownerId === player);

function fortress(defenses) {
  return [Math.min(defenses, 6), Math.max(defenses - 6, 0)].map(count =>
    planet(6, 0, 6, [...Array(count).fill('defense'), ...Array(6 - count).fill('powerPlant')]));
}

export const scenarios = {
  origin: {
    seed: 1703,
    systems: [home(1)],
    objective: state => state.systems[0].bodies[0].population >= 2
      && state.systems[0].bodies[0].buildings.includes('lab')
      && state.factions[player].technologies.interstellarSpeed >= 1,
  },
  cradle: {
    seed: 2707,
    systems: [home(1), sirius(), system('s3', 'Altair', 1, 2, [planet()]), system('s4', 'Vega', 3.5, 1.7, [])],
    objective: ownsAll,
    tip: {
      key: 'cradleShipyardTip',
      ready: state => state.systems.some(system => system.ownerId === player
        && sites(system).some(site => site.buildings.includes('shipyard'))),
    },
  },
  adaptation: {
    seed: 3709,
    systems: [home(1), sirius(), system('s3', 'Altair', 1, 2, [planet(4, -1), planet(5, -1)]),
      system('s4', 'Vega', 3.5, 1.7, [planet(4, 1), planet(5, 1)])],
    objective: state => ownsAll(state) && state.systems.every(system => system.bodies.every(body => body.population >= 2)),
  },
  'no-mercy': {
    seed: 4703,
    systems: [home(2), sirius(), system('s3', 'Altair', 1, 2, fortress(0), rival),
      system('s4', 'Vega', 3.5, 1.7, fortress(2), rival), system('s5', 'Rigel', 4, 4, fortress(4), rival),
      system('s6', 'Arcturus', 6, 2.5, fortress(8), rival)],
    objective: state => !state.systems.some(system => system.ownerId === rival)
      && !state.fleets.some(fleet => fleet.ownerId === rival),
  },
  rebirth: {
    seed: 5701,
    systems: [home(1), sirius(), system('s3', 'Altair', 1, 2.5, [planet()]),
      system('s4', 'Vega', 4, 3.5, [planet()]),
      system('s5', 'Rigel', 5, -1, [planet(5, 0, 3, ['factory', 'powerPlant', 'defense'])], rival),
      system('s6', 'Arcturus', 6, 2, [planet(5, 0, 4, ['factory', 'powerPlant', 'defense', 'defense'])], rival)],
    flights: [
      { ownerId: player, shipCount: 4, targetId: 's2', offset: [0, 1.1] },
      { ownerId: rival, shipCount: 6, targetId: 's1', offset: [0, -1] },
    ],
    objective: state => state.systems[0].ownerId === player && state.factions[player].colonized.includes('s2')
      && !state.systems.some(system => system.ownerId === rival) && !state.fleets.some(fleet => fleet.ownerId === rival),
    tip: {
      key: 'rebirthRallyTip',
      ready: state => state.scenario.hasBuiltShips
        && state.fleets.some(fleet => fleet.ownerId === player && !fleet.systemId && (fleet.targetId || fleet.followId))
        && state.fleets.some(fleet => fleet.ownerId === player && fleet.systemId && fleet.shipCount > 0),
    },
  },
};

export function makeScenarioSystems(scenario) {
  return scenario.systems.map(({ worlds, ...system }, index) => {
    const neighbor = scenario.systems.slice(0, index).reduce((nearest, candidate) =>
      !nearest || distance(system, candidate) < distance(system, nearest) ? candidate : nearest, null);
    const bodies = worlds.map(({ capacity, population }, orbit) => ({
      id: `${system.id}-${orbit + 1}`, name: `${system.name} ${orbit + 1}`, type: 'planet', orbit: orbit + 1,
      hue: (210 + index * 83 + orbit * 47) % 360, capacity, population,
    }));
    return { ...system, kind: 'star', neighborId: neighbor?.id ?? null, bodies };
  });
}
