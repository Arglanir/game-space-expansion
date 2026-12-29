/*
 * Copyright : Cédric Mayer, 2026
 * File : game.js
 * Description : Galaxy size, starting resources, and simulation timing defaults.
 */

export const gameConfig = {
  secondsPerYear: 30,
  timeSpeeds: [1, 2, 4, 8, 16],
  shipSpeed: 0.5,
  startingShips: 14,
  startingPopulation: 2,
  colonyShipCost: 4,
  stationShipCost: 6,
  populationGrowthPerYear: 0.22,
  firstVisitScience: 5,
  systemCount: { min: 4, default: 16, max: 100 },
  starSpacing: { min: 1, max: 6 },
  populationCapacity: { min: 2, max: 6 },
};
