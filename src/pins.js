import GraphicsLayer from '@arcgis/core/layers/GraphicsLayer.js';
import Graphic from '@arcgis/core/Graphic.js';
import Point from '@arcgis/core/geometry/Point.js';
import {getState, putState} from './storage.js';

const keyFor = area => `pins:${area}`;

export async function loadPins(area) {
  const saved = await getState(keyFor(area));
  return Array.isArray(saved) ? saved : [];
}

export async function savePins(area, pins) {
  await putState(keyFor(area), pins);
  return pins;
}

export function visiblePins(pins) {
  return pins.filter(p => !p.deleted);
}

export function pendingPins(pins) {
  return pins.filter(p => p.status === 'pending');
}

export function createPin({area, title, note, longitude, latitude}) {
  return {
    id: crypto.randomUUID ? crypto.randomUUID() : `pin-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    area,
    title: title.trim() || 'Untitled pin',
    note: note.trim(),
    longitude: Number(longitude.toFixed(6)),
    latitude: Number(latitude.toFixed(6)),
    status: 'pending',
    deleted: false,
    updatedAt: new Date().toISOString()
  };
}

export function upsertPin(pins, pin) {
  const next = pins.filter(p => p.id !== pin.id);
  next.push({...pin, status: 'pending', updatedAt: new Date().toISOString()});
  return next;
}

export function markPinDeleted(pins, id) {
  const target = pins.find(p => p.id === id);
  if (!target) return pins;
  if (target.status === 'pending' && !target.syncedOnce) {
    return pins.filter(p => p.id !== id);
  }
  return pins.map(p =>
    p.id === id
      ? {...p, deleted: true, status: 'pending', updatedAt: new Date().toISOString()}
      : p
  );
}

export async function syncPins(area, pins) {
  if (!navigator.onLine) {
    throw Error('Cannot sync while offline. Reconnect and try again.');
  }
  const operations = pendingPins(pins);
  if (!operations.length) {
    return {pins, syncedCount: 0, serverTotal: visiblePins(pins).length};
  }
  const response = await fetch('/api/pins/sync', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    cache: 'no-store',
    body: JSON.stringify({area, operations})
  });
  if (!response.ok) {
    throw Error(`Sync failed (${response.status})`);
  }
  const result = await response.json();
  const syncedIds = new Set(operations.map(op => op.id));
  const next = pins
    .filter(p => !(syncedIds.has(p.id) && p.deleted))
    .map(p => (syncedIds.has(p.id) ? {...p, status: 'synced', syncedOnce: true} : p));
  await savePins(area, next);
  return {pins: next, syncedCount: result.synced ?? operations.length, serverTotal: result.total ?? visiblePins(next).length};
}

export function createPinLayer() {
  return new GraphicsLayer({title: 'Offline field pins'});
}

export function renderPins(layer, pins, selectedId = null) {
  if (!layer) return;
  layer.removeAll();
  for (const pin of visiblePins(pins)) {
    const isSelected = pin.id === selectedId;
    const isPending = pin.status === 'pending';
    layer.add(
      new Graphic({
        geometry: new Point({
          longitude: pin.longitude,
          latitude: pin.latitude,
          spatialReference: {wkid: 4326}
        }),
        attributes: {
          pinId: pin.id,
          title: pin.title,
          status: pin.status
        },
        symbol: {
          type: 'simple-marker',
          style: 'circle',
          color: isPending ? '#d97706' : '#087b76',
          size: isSelected ? 15 : 12,
          outline: {
            color: isSelected ? '#163650' : '#ffffff',
            width: isSelected ? 2.5 : 2
          }
        }
      })
    );
  }
}
