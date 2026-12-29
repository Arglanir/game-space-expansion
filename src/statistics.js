import { technologies } from '../config/development.js';
import { isActive, playerId } from './campaign.js';
import { sites } from './development.js';

const counters = [
  'gamesStarted', 'gamesWon', 'opponentsDefeated', 'systemsConquered', 'planetsColonized',
  'populationGained', 'shipsBuilt', 'enemyShipsDestroyed', 'shipsLost',
  'technologyUpgrades', 'scienceProduced', 'creditsProduced',
];

export function combineStatistics(past, current) {
  const sum = Object.fromEntries(counters.map(key => [key, (past?.[key] ?? 0) + (current?.[key] ?? 0)]));
  return {
    ...sum,
    peakPopulation: Math.max(past?.peakPopulation ?? 0, current?.peakPopulation ?? 0),
    peakSystems: Math.max(past?.peakSystems ?? 0, current?.peakSystems ?? 0),
    technologyRecords: Object.fromEntries(Object.keys(technologies).map(key => [key,
      Math.max(past?.technologyRecords?.[key] ?? 0, current?.technologyRecords?.[key] ?? 0)])),
  };
}

export function initializeStatistics(state) {
  state.statistics ??= {
    ...combineStatistics(), gamesStarted: 1, defeatedIds: [],
    technologyRecords: { ...state.factions[playerId].technologies },
  };
  state.statistics.gamesWon = Number(state.outcome?.winnerId === playerId);
  updateTerritoryRecords(state);
}

export function updateTerritoryRecords(state) {
  const stats = state.statistics;
  if (!stats) return;
  let systems = 0;
  let population = 0;
  for (const system of state.systems) {
    if (system.ownerId !== playerId) continue;
    systems += 1;
    for (const site of sites(system)) population += site.population;
  }
  stats.peakSystems = Math.max(stats.peakSystems, systems);
  stats.peakPopulation = Math.max(stats.peakPopulation, population);
}

export function countDefeatedOpponent(state, defeatedId, victorId) {
  const stats = state.statistics;
  if (stats && victorId === playerId && defeatedId !== playerId
    && !stats.defeatedIds.includes(defeatedId) && !isActive(state, defeatedId)) {
    stats.defeatedIds.push(defeatedId);
    stats.opponentsDefeated += 1;
  }
}
