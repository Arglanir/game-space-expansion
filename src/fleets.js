/*
 * Copyright : Cédric Mayer, 2026
 * File : fleets.js
 * Description : Fleet orders, movement, interceptions, and detection.
 * Main entry point :
 * - setCourse(): Validate launch, redirect, stop, and pursuit orders.
 * - advanceFleets(): Move fleets and resolve arrivals or encounters.
 * - visibleFleets(): Expose friendly and detected hostile fleets to an observer.
 */

import { conflict } from '../config/conflict.js';
import { gameConfig } from '../config/game.js';
import { shipSpeed, technologyMultiplier } from './development.js';
import { distance } from './galaxy.js';
import { recordEvent } from './campaign.js';

export const dockedFleet = (state, actorId, systemId) => state.fleets.find(fleet => fleet.ownerId === actorId && fleet.systemId === systemId);

export function addShips(state, ownerId, system, shipCount) {
  const fleet = dockedFleet(state, ownerId, system.id);
  if (fleet) fleet.shipCount += shipCount;
  else state.fleets.push({ id: `f${state.nextFleetId++}`, ownerId, shipCount, x: system.x, y: system.y,
    systemId: system.id, targetId: null, followId: null });
}

function signature(state, observerId, fleet) {
  if (fleet.ownerId === observerId) return fleet.shipCount;
  const detection = technologyMultiplier(state.factions[observerId], 'detection');
  const camouflage = technologyMultiplier(state.factions[fleet.ownerId], 'camouflage');
  return fleet.shipCount / Math.max(1, camouflage / detection);
}

export const comparableVisibility = (state, fleet) => Math.floor(fleet.shipCount / Math.max(1,
  technologyMultiplier(state.factions[fleet.ownerId], 'camouflage') / technologyMultiplier(state.factions[fleet.ownerId], 'detection')));

function heading(state, fleet, fleets) {
  const aim = fleet.targetId ? state.systems.find(system => system.id === fleet.targetId)
    : fleets.find(target => target.id === fleet.followId);
  const length = aim && distance(fleet, aim);
  return length ? { x: (aim.x - fleet.x) / length, y: (aim.y - fleet.y) / length } : null;
}

export function detectedShips(state, observerId, fleet, fleets = state.fleets) {
  let total = signature(state, observerId, fleet);
  if (total >= 1 || fleet.systemId) return Math.floor(total);
  const course = heading(state, fleet, fleets);
  for (const neighbor of fleets) {
    if (neighbor.id === fleet.id || neighbor.ownerId !== fleet.ownerId || neighbor.systemId
      || distance(fleet, neighbor) > conflict.formationDetection.radius) continue;
    const other = heading(state, neighbor, fleets);
    const aligned = course && other ? course.x * other.x + course.y * other.y >= conflict.formationDetection.minimumHeadingAlignment : !course && !other;
    if (aligned) total += signature(state, observerId, neighbor);
    if (total >= 1) return 1;
  }
  return 0;
}

export function visibleFleets(state, observerId) {
  return state.fleets.flatMap(fleet => {
    if (fleet.ownerId === observerId) return [fleet];
    if (fleet.systemId) return [];
    const shipCount = detectedShips(state, observerId, fleet);
    if (!shipCount) return [];
    const { id, ownerId, x, y } = fleet;
    return [{ id, ownerId, x, y, shipCount, systemId: null }];
  });
}

export function setCourse(state, actorId, fleet, order) {
  if (order.type === 'stop') {
    if (!fleet.targetId && !fleet.followId) return 'invalidFleet';
    Object.assign(fleet, { targetId: null, followId: null });
    return null;
  }
  const following = order.type === 'followFleet';
  const target = following ? state.fleets.find(candidate => candidate.id === order.targetFleetId)
    : state.systems.find(system => system.id === order.targetId);
  if (following) {
    if (!target || target === fleet || target.systemId || !detectedShips(state, actorId, target)) return 'invalidFleetTarget';
  } else if (!target || target.id === fleet.systemId) return 'invalidDestination';

  const course = { systemId: null, targetId: following ? null : target.id, followId: following ? target.id : null };
  if (!fleet.systemId) {
    if (order.type === 'launch') return 'invalidFleet';
    Object.assign(fleet, course);
    return null;
  }
  if (order.type === 'redirect') return 'invalidFleet';
  if (!Number.isInteger(order.shipCount) || order.shipCount < 1 || order.shipCount > fleet.shipCount) return 'invalidShipCount';
  if (order.shipCount === fleet.shipCount) Object.assign(fleet, course);
  else {
    fleet.shipCount -= order.shipCount;
    state.fleets.push({ ...fleet, ...course, id: `f${state.nextFleetId++}`, name: undefined, shipCount: order.shipCount });
  }
  return null;
}

function removeMergedFleet(state, fleet, replacement) {
  replacement.shipCount += fleet.shipCount;
  if (!replacement.name && fleet.name) replacement.name = fleet.name;
  for (const follower of state.fleets) {
    if (follower.followId === fleet.id) follower.followId = follower === replacement ? null : replacement.id;
  }
  state.fleets.splice(state.fleets.indexOf(fleet), 1);
}

function dock(state, fleet, system) {
  const faction = state.factions[fleet.ownerId];
  if (!faction.visited.includes(system.id)) {
    faction.visited.push(system.id);
    faction.science += gameConfig.firstVisitScience;
  }
  const resident = dockedFleet(state, fleet.ownerId, system.id);
  if (resident) removeMergedFleet(state, fleet, resident);
  else Object.assign(fleet, { x: system.x, y: system.y, systemId: system.id, targetId: null, followId: null });
  recordEvent(state, 'arrivalEvent', fleet.ownerId, { systemId: system.id, fleetId: resident?.id ?? fleet.id });
}

function toward(from, target, travel) {
  const remaining = distance(from, target);
  if (remaining <= travel) return { x: target.x, y: target.y };
  return { x: from.x + (target.x - from.x) * travel / remaining, y: from.y + (target.y - from.y) * travel / remaining };
}

function meetingTime(from, target, velocity, speed) {
  const dx = target.x - from.x;
  const dy = target.y - from.y;
  const a = velocity.x ** 2 + velocity.y ** 2 - speed ** 2;
  const b = 2 * (dx * velocity.x + dy * velocity.y);
  const c = dx ** 2 + dy ** 2;
  if (c === 0) return 0;
  if (Math.abs(a) < 1e-9) return b < 0 ? -c / b : Infinity;
  const discriminant = b * b - 4 * a * c;
  if (discriminant < 0) return Infinity;
  const root = Math.sqrt(discriminant);
  const times = [(-b + root) / (2 * a), (-b - root) / (2 * a)];
  return Math.min(...times.filter(time => time >= 0));
}

export function pursuitPoint(state, fleet, target, destination, speed) {
  if (!destination || distance(target, destination) === 0) return target;
  const duration = distance(target, destination) / shipSpeed(state.factions[target.ownerId]);
  const velocity = { x: (destination.x - target.x) / duration, y: (destination.y - target.y) / duration };
  const intercept = meetingTime(fleet, target, velocity, speed);
  if (intercept >= duration) return destination;
  return { x: target.x + velocity.x * intercept, y: target.y + velocity.y * intercept };
}

function contact(before, fleet, originalTarget, target) {
  const x = before.x - originalTarget.x;
  const y = before.y - originalTarget.y;
  const dx = fleet.x - target.x - x;
  const dy = fleet.y - target.y - y;
  const progress = dx || dy ? Math.max(0, Math.min(1, -(x * dx + y * dy) / (dx * dx + dy * dy))) : 0;
  return Math.hypot(x + dx * progress, y + dy * progress) <= conflict.contactDistance;
}

export function advanceFleets(state, years, skirmish) {
  const positions = state.fleets.map(fleet => ({ ...fleet }));
  const before = new Map(positions.map(fleet => [fleet.id, fleet]));
  const destinations = new Map(state.systems.map(system => [system.id, system]));
  for (const fleet of state.fleets) {
    const speed = shipSpeed(state.factions[fleet.ownerId]);
    const target = before.get(fleet.followId);
    if (fleet.followId && (!target || (!target.systemId && !detectedShips(state, fleet.ownerId, target, positions)))) fleet.followId = null;
    const targetCourse = target && (destinations.get(target.targetId) ?? before.get(target.followId));
    const aim = fleet.followId ? pursuitPoint(state, fleet, target, targetCourse, speed)
      : destinations.get(fleet.targetId);
    if (aim) Object.assign(fleet, toward(fleet, aim, years * speed));
  }
  for (const fleet of [...state.fleets]) {
    const destination = destinations.get(fleet.targetId);
    if (destination && distance(fleet, destination) === 0) dock(state, fleet, destination);
  }

  const fought = new Set();
  for (const fleet of [...state.fleets]) {
    if (!fleet.followId || !fleet.shipCount || !state.fleets.includes(fleet)) continue;
    const target = state.fleets.find(candidate => candidate.id === fleet.followId && candidate.shipCount);
    const originalTarget = before.get(before.get(fleet.id).followId);
    if (!target || !originalTarget || !contact(before.get(fleet.id), fleet, originalTarget, target)) continue;
    if (target.systemId) dock(state, fleet, destinations.get(target.systemId));
    else if (target.ownerId === fleet.ownerId) removeMergedFleet(state, fleet, target);
    else {
      const key = [fleet.id, target.id].sort().join(':');
      if (fought.has(key)) continue;
      skirmish(state, fleet, target, years);
      fought.add(key);
    }
  }
  state.fleets = state.fleets.filter(fleet => fleet.shipCount > 0);
}
