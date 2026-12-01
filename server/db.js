import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, 'data');
const STORE_PATH = path.join(DATA_DIR, 'store.json');

const DEFAULT_STORE = {
  tileCache: {},
  potholes: [],
  glosaSignals: {},
  trips: [],
};

let store = null;

function ensureLoaded() {
  if (store) return store;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf-8');
      store = { ...DEFAULT_STORE, ...JSON.parse(raw) };
    } catch {
      store = structuredClone(DEFAULT_STORE);
    }
  } else {
    store = structuredClone(DEFAULT_STORE);
    persist();
  }
  return store;
}

function persist() {
  if (!store) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(STORE_PATH, JSON.stringify(store, null, 2), 'utf-8');
}

export function getTile(tileKey, ttlMs = 24 * 60 * 60 * 1000) {
  const s = ensureLoaded();
  const entry = s.tileCache[tileKey];
  if (!entry) return null;
  if (Date.now() - entry.updatedAt > ttlMs) return null;
  return entry;
}

export function setTile(tileKey, payload) {
  const s = ensureLoaded();
  s.tileCache[tileKey] = {
    updatedAt: Date.now(),
    ...payload,
  };
  persist();
}

export function getPotholes() {
  return ensureLoaded().potholes;
}

export function addOrMergePothole({ lat, lon, severity = 'medium', note = '' }) {
  const s = ensureLoaded();
  // Merge if within ~35 meters of an existing pothole
  const existing = s.potholes.find(
    (p) => Math.abs(p.lat - lat) < 0.00032 && Math.abs(p.lon - lon) < 0.00045
  );
  if (existing) {
    existing.count = (existing.count || 1) + 1;
    existing.lastSeenAt = Date.now();
    if (severity === 'high') existing.severity = 'high';
    if (note) existing.note = note;
    persist();
    return existing;
  }
  const item = {
    id: `ph_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    lat,
    lon,
    severity,
    count: 1,
    note: note || 'Зафиксировано датчиком',
    createdAt: Date.now(),
    lastSeenAt: Date.now(),
  };
  s.potholes.push(item);
  persist();
  return item;
}

export function deletePothole(id) {
  const s = ensureLoaded();
  const before = s.potholes.length;
  s.potholes = s.potholes.filter((p) => p.id !== id);
  if (s.potholes.length !== before) persist();
  return s.potholes.length !== before;
}

export function getGlosaSignals() {
  return ensureLoaded().glosaSignals;
}

export function syncGlosaSignal({ id, lat, lon, cycleSec = 60, greenSec = 26, greenStartEpochSec }) {
  const s = ensureLoaded();
  const key = id || `sig_${lat.toFixed(4)}_${lon.toFixed(4)}`;
  const prev = s.glosaSignals[key];
  const nowSec = greenStartEpochSec ?? Math.floor(Date.now() / 1000);
  const samples = (prev?.samples || 0) + 1;
  const entry = {
    id: key,
    lat,
    lon,
    cycleSec: Number(cycleSec) || prev?.cycleSec || 60,
    greenSec: Number(greenSec) || prev?.greenSec || 26,
    greenStartEpochSec: nowSec,
    samples,
    confidence: Math.min(98, 55 + samples * 15),
    syncedAt: Date.now(),
  };
  s.glosaSignals[key] = entry;
  persist();
  return entry;
}

export function getTrips() {
  return ensureLoaded().trips;
}

export function saveTrip(trip) {
  const s = ensureLoaded();
  const entry = {
    id: `trip_${Date.now()}`,
    createdAt: Date.now(),
    ...trip,
  };
  s.trips.unshift(entry);
  if (s.trips.length > 50) s.trips = s.trips.slice(0, 50);
  persist();
  return entry;
}
