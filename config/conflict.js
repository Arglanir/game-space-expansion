/*
 * Copyright : Cédric Mayer, 2026
 * File : conflict.js
 * Description : Faction, combat, pirate, AI, and achievement balance settings.
 */

export const conflict = {
  opponents: { default: 2, max: 9 },
  opponentNames: ['Aster League', 'Crimson Reach', 'Vesper Union', 'Helix Accord', 'Orion Assembly',
    'Pavo Compact', 'Lyra Directorate', 'Draco Coalition', 'Cygnus Republic'],
  factionColors: ['#ff8b8b', '#ffd56d', '#c49bff', '#72b5ff', '#fba8e8', '#ff9d5c', '#a4dc65', '#79deed', '#d6e0f0'],
  playerColor: '#52f4c0',
  contactDistance: 0.045,
  formationDetection: { radius: 0.25, minimumHeadingAlignment: 0.8 },
  fleetNameLength: 32,
  hitsPerStrengthPerYear: 0.28,
  defenseShipEquivalent: 4,
  priorityTargetWeight: 5,
  pirates: { firstYear: 12, interval: [7, 14], size: [2, 6], incomeMultiplier: 0.6 },
  ai: { interval: 0.75, homeDevelopment: 0.8, expansionReserve: 2, attackBatch: 10, shipBatch: 8, researchChance: 0.45 },
  achievements: {
    exploration: { resource: 'science', reward: 24 },
    attacks: { resource: 'credits', reward: 25, first: 1, ratio: 3 },
    colonies: { resource: 'credits', reward: 20, first: 2, ratio: 2 },
    population: { resource: 'credits', reward: 12, first: 1, ratio: 4 },
    technology: { resource: 'science', reward: 16, first: 3, step: 3 },
    firstMultiplier: 1.5,
    lastMultiplier: 2,
  },
};
