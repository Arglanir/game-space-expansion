/*
 * Copyright : Cédric Mayer, 2026
 * File : development.js
 * Description : Building, ship, climate, economy, and research balance settings.
 */

export const development = {
  startingCredits: 90,
  scienceCostPerSystem: 5,
  colonyIncomePerYear: 1,
  colonyWorkPerYear: 2,
  colonyEnergy: 1,
  stationEnergy: 1,
  buildingProductionShare: 0.5,
  bodyBonusMultiplier: 1.25,
  scientificStationMultiplier: 2,
  ship: { credits: 5, work: 2, productionMultiplier: 0.5 },
  climate: {
    byOrbit: [0.7, 0, -0.45, -0.85, -1],
    adaptationRetention: 0.7,
  },
};

export const buildings = {
  factory: { credits: 18, work: 7, energy: 1, income: 5, production: 5 },
  lab: { credits: 16, work: 6, energy: 1, science: 5 },
  shipyard: { credits: 22, work: 8, energy: 1, shipRate: 0.5 },
  powerPlant: { credits: 12, work: 5, energySupply: 3 },
  defense: { credits: 16, work: 6, energy: 1, defense: 1 },
};

// The first upgrade costs baseCost; each subsequent upgrade multiplies that cost.
export const technologies = {
  coldAdaptation: { baseCost: 12, costGrowth: 1.5 },
  heatAdaptation: { baseCost: 12, costGrowth: 1.5 },
  interstellarSpeed: { baseCost: 18, costGrowth: 1.55, perLevel: 0.25 },
  fleetStrength: { baseCost: 18, costGrowth: 1.55, perLevel: 0.2 },
  income: { baseCost: 15, costGrowth: 1.5, perLevel: 0.18 },
  planetaryDefense: { baseCost: 15, costGrowth: 1.5, perLevel: 0.2 },
  energy: { baseCost: 14, costGrowth: 1.5, perLevel: 0.2 },
  camouflage: { baseCost: 18, costGrowth: 1.55, perLevel: 0.3 },
  detection: { baseCost: 18, costGrowth: 1.55, perLevel: 0.3 },
};
