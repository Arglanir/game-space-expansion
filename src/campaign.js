/*
 * Copyright : Cédric Mayer, 2026
 * File : campaign.js
 * Description : Campaign history, achievement rewards, and domination outcomes.
 * Main entry point :
 * - initializeCampaign(): Set up campaign counters, events, and randomness.
 * - checkAchievements(): Award newly reached milestones to each faction.
 * - checkVictory(): Detect player defeat and the last surviving faction.
 */

import { conflict } from '../config/conflict.js';

export const playerId = 'player';

export function random(state) {
  state.randomSeed = (Math.imul(state.randomSeed, 1664525) + 1013904223) >>> 0;
  return state.randomSeed / 2 ** 32;
}

export function isActive(state, ownerId) {
  return state.systems.some(system => system.ownerId === ownerId) || state.fleets.some(fleet => fleet.ownerId === ownerId && fleet.shipCount > 0);
}

export function initializeCampaign(state) {
  state.randomSeed = (state.seed ^ 0x9e3779b9) >>> 0;
  state.nextPirateYear = state.year + conflict.pirates.firstYear;
  state.nextAiYear = state.year + conflict.ai.interval;
  state.outcome = null;
  state.events = [];
  for (const system of state.systems) system.pirates = 0;
  for (const [id, faction] of Object.entries(state.factions)) {
    faction.colonized = state.systems.filter(system => system.ownerId === id).map(system => system.id);
    faction.attacks = 0;
    faction.fullPlanets = [];
    faction.achievements = [];
  }
}

export function recordEvent(state, key, ownerId, details = {}) {
  state.events.push({ key, ownerId, year: state.year, ...details });
  if (state.events.filter(event => event.ownerId === ownerId).length > 40) {
    state.events.splice(state.events.findIndex(event => event.ownerId === ownerId), 1);
  }
}

function award(state, ownerId, kind, threshold) {
  const faction = state.factions[ownerId];
  const awardId = `${kind}:${threshold}`;
  if (faction.achievements.some(achievement => achievement.id === awardId)) return;
  const rule = conflict.achievements[kind];
  const opponents = Object.keys(state.factions).filter(id => id !== ownerId);
  const hasAward = id => state.factions[id].achievements.some(achievement => achievement.id === awardId);
  let multiplier = 1;
  if (opponents.length >= 2) {
    if (!opponents.some(hasAward)) multiplier = conflict.achievements.firstMultiplier;
    else if (opponents.filter(id => isActive(state, id)).every(hasAward)) multiplier = conflict.achievements.lastMultiplier;
  }
  const amount = rule.reward * multiplier;
  faction[rule.resource] += amount;
  faction.achievements.push({ id: awardId, kind, threshold, multiplier, amount, resource: rule.resource });
  recordEvent(state, 'achievementEvent', ownerId, { achievement: kind, threshold, amount, resource: rule.resource });
}

export function nextAchievementThreshold(kind, threshold) {
  const { ratio, step } = conflict.achievements[kind];
  if (ratio) return threshold * ratio;
  if (step) return threshold + step;
}

export function achievementLimits(state, ownerId) {
  const faction = state.factions[ownerId];
  if (!isActive(state, ownerId)) {
    return { attacks: faction.attacks, colonies: faction.colonized.length, population: faction.fullPlanets.length,
      technology: Math.max(0, ...Object.values(faction.technologies)) };
  }
  const hasRivals = Object.keys(state.factions).some(id => id !== ownerId && isActive(state, id));
  // Natural colonies survive conquest. A system with only a station can still become neutral.
  const colonies = state.systems.filter(system => faction.colonized.includes(system.id) || (
    (!system.ownerId || hasRivals) && !system.bodies.some(body => body.population > 0)
  )).length;
  const population = state.systems.reduce((count, system) =>
    count + system.bodies.filter(body => body.type === 'planet').length, 0);
  return { attacks: hasRivals ? Infinity : faction.attacks, colonies, population, technology: Infinity };
}

export function checkAchievements(state) {
  for (const [ownerId, faction] of Object.entries(state.factions)) {
    for (const system of state.systems) {
      if (system.ownerId !== ownerId) continue;
      for (const body of system.bodies) {
        if (body.type === 'planet' && body.population >= body.capacity && !faction.fullPlanets.includes(body.id)) faction.fullPlanets.push(body.id);
      }
    }
    if (state.systems.length > 1 && faction.visited.length === state.systems.length) award(state, ownerId, 'exploration', 1);
    const counts = { attacks: faction.attacks, colonies: faction.colonized.length, population: faction.fullPlanets.length,
      technology: Math.max(0, ...Object.values(faction.technologies)) };
    for (const [kind, count] of Object.entries(counts)) {
      const { first } = conflict.achievements[kind];
      for (let threshold = first; threshold <= count; threshold = nextAchievementThreshold(kind, threshold)) {
        award(state, ownerId, kind, threshold);
      }
    }
  }
}

export function checkVictory(state) {
  const ids = Object.keys(state.factions);
  if (ids.length < 2 || state.outcome?.winnerId) return;
  const active = ids.filter(id => isActive(state, id));
  if (state.outcome) {
    if (active.length === 1) state.outcome.winnerId = active[0];
    return;
  }
  if (active.length === 1 || !active.includes(playerId)) {
    state.outcome = { winnerId: active.length === 1 ? active[0] : null, playerEliminated: !active.includes(playerId), year: state.year };
  }
}
