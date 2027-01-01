/*
 * Copyright : Cédric Mayer, 2026
 * File : map.js
 * Description : Interactive galaxy map, camera controls, and tactical markers.
 * Main entry point :
 * - galaxyMap(): Mount the map and return its rendering and camera controls.
 */

const svgNamespace = 'http://www.w3.org/2000/svg';

export function galaxyMap(viewport, { select, previewSystem, dragSource, dropOrder }) {
  const routes = viewport.querySelector('svg');
  const markers = viewport.querySelector('.markers');
  const pointers = new Map();
  const camera = { x: 0, y: 0, scale: 1 };
  let systems = [];
  let systemMarkers = new Map();
  const fleetMarkers = new Map();
  let minScale = 1;
  let pointerStart;
  let longPress;
  let suppressClick = false;
  let dragged = false;
  let draggingFleet;
  let routePoints;
  const courseLine = document.createElementNS(svgNamespace, 'line');
  courseLine.classList.add('selected-course');

  function project(point) {
    return {
      x: viewport.clientWidth / 2 + (point.x - camera.x) * camera.scale,
      y: viewport.clientHeight / 2 + (point.y - camera.y) * camera.scale,
    };
  }

  function position(element, point) {
    const { x, y } = project(point);
    element.style.left = `${x}px`;
    element.style.top = `${y}px`;
  }

  function lineBetween(line, start, finish) {
    const from = project(start);
    const to = project(finish);
    line.setAttribute('x1', from.x);
    line.setAttribute('y1', from.y);
    line.setAttribute('x2', to.x);
    line.setAttribute('y2', to.y);
  }

  function draw() {
    viewport.classList.toggle('map-detailed', camera.scale >= 35);
    for (const { system, button, route, neighbor } of systemMarkers.values()) {
      position(button, system);
      if (route) lineBetween(route, system, neighbor);
    }
    for (const { fleet, button } of fleetMarkers.values()) position(button, fleet);
    courseLine.toggleAttribute('hidden', !routePoints);
    if (routePoints) lineBetween(courseLine, ...routePoints);
  }

  function fit() {
    if (!systems.length || !viewport.clientWidth) return;
    const xs = systems.map(system => system.x);
    const ys = systems.map(system => system.y);
    const left = Math.min(...xs);
    const right = Math.max(...xs);
    const top = Math.min(...ys);
    const bottom = Math.max(...ys);
    const scale = Math.min((viewport.clientWidth - 68) / (right - left || 1),
      (viewport.clientHeight - 80) / (bottom - top || 1), 85);
    minScale = Math.max(1, scale * 0.65);
    Object.assign(camera, { x: (left + right) / 2, y: (top + bottom) / 2, scale: Math.max(1, scale) });
    draw();
  }

  function zoom(factor, x = viewport.clientWidth / 2, y = viewport.clientHeight / 2) {
    const nextScale = Math.min(160, Math.max(minScale, camera.scale * factor));
    const change = 1 / camera.scale - 1 / nextScale;
    camera.x += (x - viewport.clientWidth / 2) * change;
    camera.y += (y - viewport.clientHeight / 2) * change;
    camera.scale = nextScale;
    draw();
  }

  function mount(nextSystems) {
    systems = nextSystems;
    markers.replaceChildren();
    routes.replaceChildren();
    fleetMarkers.clear();
    systemMarkers = new Map(systems.map(system => {
      const button = document.createElement('button');
      button.className = 'star';
      button.type = 'button';
      button.dataset.systemId = system.id;
      const label = document.createElement('span');
      label.textContent = system.name;
      button.append(label);
      button.addEventListener('click', event => pick(event, system.id));
      button.addEventListener('pointerenter', event => {
        if (event.pointerType === 'mouse' && !pointers.size) previewSystem(system.id, button);
      });
      button.addEventListener('pointerleave', () => previewSystem(null));
      markers.append(button);

      const neighbor = systems.find(candidate => candidate.id === system.neighborId);
      const route = neighbor && document.createElementNS(svgNamespace, 'line');
      if (route) routes.append(route);
      return [system.id, { system, button, route, neighbor }];
    }));
    routes.append(courseLine);
    routePoints = null;
    fit();
  }

  function nearby(clientX, clientY) {
    const rect = viewport.getBoundingClientRect();
    return [...systems, ...Array.from(fleetMarkers.values(), entry => entry.fleet)]
      .map(item => {
        const point = project(item);
        return { id: item.id, distance: Math.hypot(clientX - rect.left - point.x, clientY - rect.top - point.y) };
      }).filter(item => item.distance <= 28).sort((a, b) => a.distance - b.distance).map(item => item.id);
  }

  function pick(event, id) {
    const options = event.detail ? nearby(event.clientX, event.clientY) : [];
    select([id, ...options.filter(candidate => candidate !== id)]);
  }

  function update(fleets, selection, { describeFleet, fleetLabel, hasRoom, color, danger, playerId, visited, course, fleetConstructionState, hasDefense }) {
    for (const system of systems) {
      const { button } = systemMarkers.get(system.id);
      button.classList.toggle('owned', system.ownerId === playerId);
      button.classList.toggle('scientific', system.kind !== 'star');
      button.classList.toggle('has-room', hasRoom(system));
      button.classList.toggle('has-defense', hasDefense(system));
      const fcs = fleetConstructionState(system);
      button.classList.toggle('has-shipyard-free', fcs == 'free');
      button.classList.toggle('has-shipyard-assembling', fcs == 'assembling');
      button.classList.toggle('danger', danger(system));
      button.classList.toggle('unvisited', !visited(system));
      button.style.setProperty('--faction-color', color(system.ownerId));
      button.setAttribute('aria-pressed', String(selection === system.id));
    }

    const travelling = fleets.filter(fleet => !fleet.systemId || fleet.ownerId === playerId);
    const visibleIds = new Set(travelling.map(fleet => fleet.id));
    for (const [id, { button }] of fleetMarkers) {
      if (visibleIds.has(id)) continue;
      button.remove();
      fleetMarkers.delete(id);
    }
    for (const fleet of travelling) {
      let entry = fleetMarkers.get(fleet.id);
      if (!entry) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'fleet';
        button.dataset.fleetId = fleet.id;
        button.addEventListener('click', event => pick(event, fleet.id));
        markers.append(button);
        entry = { fleet, button };
        fleetMarkers.set(fleet.id, entry);
      }
      const { button } = entry;
      entry.fleet = fleet;
      button.classList.toggle('docked', Boolean(fleet.systemId));
      button.textContent = `▲ ${fleet.shipCount}${selection === fleet.id ? ` · ${fleetLabel(fleet)}` : ''}`;
      button.style.setProperty('--faction-color', color(fleet.ownerId));
      button.setAttribute('aria-label', describeFleet(fleet));
      button.setAttribute('aria-pressed', String(selection === fleet.id));
      position(button, fleet);
    }
    routePoints = course;
    courseLine.toggleAttribute('hidden', !course);
    if (course) lineBetween(courseLine, ...course);
  }

  viewport.addEventListener('wheel', event => {
    event.preventDefault();
    const rect = viewport.getBoundingClientRect();
    zoom(event.deltaY > 0 ? 0.85 : 1.18, event.clientX - rect.left, event.clientY - rect.top);
  }, { passive: false });

  viewport.addEventListener('pointerdown', event => {
    if (event.button !== 0 || pointers.size >= 2) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    clearTimeout(longPress);
    if (pointers.size === 2) {
      draggingFleet = undefined;
      viewport.classList.remove('dragging-order');
      dragged = true;
      previewSystem(null);
      return;
    }
    dragged = false;
    suppressClick = false;
    pointerStart = pointers.get(event.pointerId);
    const marker = event.target.closest('[data-system-id]');
    draggingFleet = dragSource(event.target.closest('[data-fleet-id]')?.dataset.fleetId ?? marker?.dataset.systemId);
    if (marker && !draggingFleet && event.pointerType !== 'mouse') {
      longPress = setTimeout(() => {
        suppressClick = true;
        previewSystem(marker.dataset.systemId, marker);
      }, 480);
    } else {
      previewSystem(null);
    }
  });

  viewport.addEventListener('pointermove', event => {
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    const next = { x: event.clientX, y: event.clientY };
    pointers.set(event.pointerId, next);
    if (!dragged && Math.hypot(next.x - pointerStart.x, next.y - pointerStart.y) < 6) return;
    dragged = true;
    suppressClick = true;
    clearTimeout(longPress);
    previewSystem(null);
    viewport.setPointerCapture(event.pointerId);
    if (draggingFleet) {
      viewport.classList.add('dragging-order');
      return;
    }

    const other = [...pointers.entries()].find(([id]) => id !== event.pointerId)?.[1];
    const panFactor = other ? 0.5 : 1;
    camera.x -= (next.x - previous.x) * panFactor / camera.scale;
    camera.y -= (next.y - previous.y) * panFactor / camera.scale;
    if (other) {
      const oldDistance = Math.hypot(previous.x - other.x, previous.y - other.y);
      const newDistance = Math.hypot(next.x - other.x, next.y - other.y);
      const rect = viewport.getBoundingClientRect();
      if (oldDistance > 0) zoom(newDistance / oldDistance,
        (next.x + other.x) / 2 - rect.left, (next.y + other.y) / 2 - rect.top);
    }
    draw();
  });

  function release(event) {
    if (!pointers.has(event.pointerId)) return;
    pointers.delete(event.pointerId);
    clearTimeout(longPress);
    if (event.type === 'pointerup' && dragged && draggingFleet) {
      dropOrder(draggingFleet, nearby(event.clientX, event.clientY));
    }
    draggingFleet = undefined;
    viewport.classList.remove('dragging-order');
  }

  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', release);
  viewport.addEventListener('click', event => {
    if (suppressClick && event.detail !== 0) event.stopPropagation();
  }, true);
  viewport.addEventListener('contextmenu', event => event.preventDefault());
  new ResizeObserver(draw).observe(viewport);

  function center(point) {
    Object.assign(camera, { x: point.x, y: point.y });
    draw();
  }

  return { mount, update, fit, zoom, draw, center };
}
