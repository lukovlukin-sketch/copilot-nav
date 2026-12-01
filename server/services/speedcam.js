import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SPEEDCAM_FILE = path.join(__dirname, '..', 'data', 'speedcam.txt');
const LIVE_DPS_FILE = path.join(__dirname, '..', 'data', 'live_dps.json');

const TYPE_META = {
  1: { category: 'camera', label: 'Камера скорости' },
  2: { category: 'camera', label: 'Камера на светофор' },
  3: { category: 'camera', label: 'Камера полосы А / обочины' },
  4: { category: 'camera', label: 'Камера средней скорости' },
  5: { category: 'dps', label: 'Мобильная тренога / ДПС' },
  11: { category: 'dps', label: 'Стационарный пост ДПС' },
  12: { category: 'dps', label: 'Экипаж ДПС' },
};

let cachedBase = null;
let cachedLiveDps = null;

export function parseSpeedCamText(rawText) {
  const entries = [];
  const lines = String(rawText || '').split(/\r?\n/);

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx].trim();
    if (!line || line.startsWith('#') || line.startsWith('IDX') || line.startsWith('X,')) continue;
    const parts = line.split(/[;,]/).map((s) => s.trim());

    // Support both IDX,X,Y,TYPE,SPEED,DIRTYPE,DIRECTION (7 cols) and X,Y,TYPE,SPEED,DIRTYPE,DIRECTION (6 cols)
    let lon, lat, type, speed, dirType, direction;
    if (parts.length >= 7) {
      lon = parseFloat(parts[1]);
      lat = parseFloat(parts[2]);
      type = parseInt(parts[3], 10);
      speed = parseInt(parts[4], 10) || 60;
      dirType = parseInt(parts[5], 10) || 0;
      direction = parseInt(parts[6], 10) || 0;
    } else if (parts.length >= 4) {
      lon = parseFloat(parts[0]);
      lat = parseFloat(parts[1]);
      type = parseInt(parts[2], 10);
      speed = parseInt(parts[3], 10) || 60;
      dirType = parseInt(parts[4], 10) || 0;
      direction = parseInt(parts[5], 10) || 0;
    } else {
      continue;
    }

    if (Number.isNaN(lat) || Number.isNaN(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      continue;
    }

    const meta = TYPE_META[type] || TYPE_META[1];
    entries.push({
      id: `sc_${idx}_${lat.toFixed(4)}_${lon.toFixed(4)}`,
      lat,
      lon,
      code: type,
      category: meta.category, // 'camera' | 'dps'
      label: meta.label,
      maxspeed: speed,
      dirType, // 0 = all, 1 = single direction, 2 = bidirectional
      direction: ((direction % 360) + 360) % 360,
    });
  }

  return entries;
}

function loadBase() {
  if (cachedBase) return cachedBase;
  if (!fs.existsSync(SPEEDCAM_FILE)) {
    cachedBase = [];
    return cachedBase;
  }
  const raw = fs.readFileSync(SPEEDCAM_FILE, 'utf-8');
  cachedBase = parseSpeedCamText(raw);
  return cachedBase;
}

function loadLiveDps() {
  if (!cachedLiveDps) {
    if (fs.existsSync(LIVE_DPS_FILE)) {
      try {
        cachedLiveDps = JSON.parse(fs.readFileSync(LIVE_DPS_FILE, 'utf-8'));
      } catch {
        cachedLiveDps = [];
      }
    } else {
      cachedLiveDps = [];
    }
  }
  // Auto-expire mobile DPS reports older than 3 hours
  const cutoff = Date.now() - 3 * 60 * 60 * 1000;
  const fresh = cachedLiveDps.filter((d) => (d.createdAt || 0) >= cutoff);
  if (fresh.length !== cachedLiveDps.length) {
    cachedLiveDps = fresh;
    persistLiveDps();
  }
  return cachedLiveDps;
}

function persistLiveDps() {
  const dir = path.dirname(LIVE_DPS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(LIVE_DPS_FILE, JSON.stringify(cachedLiveDps || [], null, 2), 'utf-8');
}

export function getAllSpeedCamEntries() {
  return [...loadBase(), ...loadLiveDps()];
}

export function getSpeedCamStats() {
  const base = loadBase();
  const live = loadLiveDps();
  return {
    total: base.length + live.length,
    cameras: base.filter((e) => e.category === 'camera').length,
    dpsPosts: base.filter((e) => e.category === 'dps').length,
    liveDps: live.length,
  };
}

export function importSpeedCamDatabase(rawText, mode = 'append') {
  const parsed = parseSpeedCamText(rawText);
  if (parsed.length === 0) {
    throw new Error('Не удалось распознать строки формата SpeedCam (X,Y,TYPE,SPEED,DIRTYPE,DIRECTION)');
  }

  const dir = path.dirname(SPEEDCAM_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  if (mode === 'replace') {
    fs.writeFileSync(SPEEDCAM_FILE, rawText.trim() + '\n', 'utf-8');
    cachedBase = parsed;
  } else {
    const existing = fs.existsSync(SPEEDCAM_FILE) ? fs.readFileSync(SPEEDCAM_FILE, 'utf-8').trim() : '';
    const merged = existing ? `${existing}\n${rawText.trim()}\n` : `${rawText.trim()}\n`;
    fs.writeFileSync(SPEEDCAM_FILE, merged, 'utf-8');
    cachedBase = parseSpeedCamText(merged);
  }

  return { imported: parsed.length, stats: getSpeedCamStats() };
}

export function reportLiveDps({ lat, lon, note = 'Экипаж ДПС (отмечено водителем)' }) {
  const list = loadLiveDps();
  const existing = list.find(
    (d) => Math.abs(d.lat - lat) < 0.0005 && Math.abs(d.lon - lon) < 0.0007
  );
  if (existing) {
    existing.createdAt = Date.now();
    existing.confirmations = (existing.confirmations || 1) + 1;
    persistLiveDps();
    return existing;
  }
  const item = {
    id: `dps_live_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    lat,
    lon,
    code: 12,
    category: 'dps',
    label: note,
    maxspeed: 60,
    dirType: 0,
    direction: 0,
    live: true,
    confirmations: 1,
    createdAt: Date.now(),
  };
  list.push(item);
  persistLiveDps();
  return item;
}

export function isAzimuthAligned(entry, travelBearing) {
  if (!entry || entry.dirType === 0 || travelBearing == null) return true;
  const diff = (a, b) => {
    const d = Math.abs(a - b) % 360;
    return d > 180 ? 360 - d : d;
  };
  if (entry.dirType === 1) {
    return diff(entry.direction, travelBearing) <= 58;
  }
  if (entry.dirType === 2) {
    const opposite = (entry.direction + 180) % 360;
    return diff(entry.direction, travelBearing) <= 58 || diff(opposite, travelBearing) <= 58;
  }
  return true;
}
