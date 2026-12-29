/*
 * Copyright : Cédric Mayer, 2026
 * File : galaxy.js
 * Description : Seeded generation of star systems and settlement sites.
 * Main entry point :
 * - makeGalaxy(): Generate systems, their positions, and their orbiting bodies.
 * - distance(): Measure the separation between two points in light-years.
 */

import { gameConfig as config } from '../config/game.js';

const starNames = [
  'Sol', 'Sirius', 'Altair', 'Vega', 'Rigel', 'Arcturus', 'Spica', 'Deneb',
  'Mirach', 'Hadar', 'Polaris', 'Alhena', 'Mimosa', 'Izar', 'Bellatrix', 'Taygeta',
  'Merope', 'Sadr', 'Nashira', 'Kaus', 'Sabik', 'Atria', 'Electra', 'Maia',
];
const starNameSuffixes = ['', ' II', ' III', ' IV', ' V'];
const scientificTypes = ['nebula', 'remnant', 'blackHole', 'binary'];

function seededRandom(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
}

export function distance(from, to) {
  return Math.hypot(to.x - from.x, to.y - from.y);
}

export function makeGalaxy(count, seed) {
  const random = seededRandom(seed);
  const integer = (min, max) => min + Math.floor(random() * (max - min + 1));
  const systems = [];

  for (let index = 0; index < count; index += 1) {
    const id = `s${index + 1}`;
    const nameCycle = Math.floor(index / starNames.length);
    const suffix = starNameSuffixes[nameCycle] ?? ` ${nameCycle + 1}`;
    const name = starNames[index % starNames.length] + suffix;
    let position = { x: 0, y: 0 };
    let neighbor = null;

    if (index > 0) {
      do {
        const parent = index === 1 ? systems[0] : systems[integer(0, index - 1)];
        const angle = random() * Math.PI * 2;
        const spacing = index === 1 ? 2 : integer(2, config.starSpacing.max);
        position = { x: parent.x + Math.cos(angle) * spacing, y: parent.y + Math.sin(angle) * spacing };
        neighbor = systems.reduce((nearest, system) =>
          distance(position, system) < distance(position, nearest) ? system : nearest, parent);
      } while (distance(position, neighbor) < config.starSpacing.min);
    }

    const kind = index >= 2 && index % 5 === 4
      ? scientificTypes[integer(0, scientificTypes.length - 1)] : 'star';
    const bodies = [];
    if (kind === 'star') {
      const bodyCount = integer(2, 5);
      for (let orbit = 1; orbit <= bodyCount; orbit += 1) {
        const type = orbit === 1 ? 'planet' : ['planet', 'planet', 'asteroid', 'gasGiant'][integer(0, 3)];
        const bodyId = `${id}-${orbit}`;
        const bodyName = `${name} ${orbit}`;
        const capacity = type === 'gasGiant' ? 0 : integer(config.populationCapacity.min, config.populationCapacity.max);
        bodies.push({
          id: bodyId, name: bodyName, type, orbit, capacity, hue: integer(0, 359),
          population: index === 0 && orbit === 1 ? config.startingPopulation : 0,
        });
        if (type === 'gasGiant' || (type === 'planet' && orbit > 1 && random() < 0.4)) {
          bodies.push({
            id: `${bodyId}-a`, name: `${bodyName}a`, parentId: bodyId, type: 'moon', orbit,
            capacity: integer(config.populationCapacity.min, config.populationCapacity.max),
            hue: integer(0, 359), population: 0,
          });
        }
      }
    }

    systems.push({
      id, name, ...position, neighborId: neighbor?.id ?? null, kind, bodies, station: null,
      ownerId: index === 0 ? 'player' : null,
    });
  }
  return systems;
}
