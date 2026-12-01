import express from 'express';
import cors from 'cors';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  getPotholes,
  addOrMergePothole,
  deletePothole,
  getGlosaSignals,
  syncGlosaSignal,
  getTrips,
  saveTrip,
} from './db.js';
import { geocodeQuery, reverseGeocode, fetchOsrmRoutes } from './services/routing.js';
import { fetchCorridorInfrastructure } from './services/overpass.js';
import { fetchRoadWeather } from './services/weather.js';
import { enrichAndScoreRoutes } from './services/intelligence.js';
import {
  getAllSpeedCamEntries,
  getSpeedCamStats,
  importSpeedCamDatabase,
  reportLiveDps,
} from './services/speedcam.js';
import {
  addPublicChannel,
  configureTelegramBot,
  getLiveMapMarkers,
  getTelegramStatus,
  ingestBatchChatText,
  removePublicChannel,
  startTelegramPolling,
  syncAllPublicChannels,
} from './services/telegramDps.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3080;

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, service: 'copilot-nav', timestamp: Date.now() });
});

app.get('/api/geocode', async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ results: [] });
  const results = await geocodeQuery(q);
  res.json({ results });
});

app.get('/api/reverse', async (req, res) => {
  const lat = parseFloat(req.query.lat);
  const lon = parseFloat(req.query.lon);
  if (Number.isNaN(lat) || Number.isNaN(lon)) {
    return res.status(400).json({ error: 'Нужны lat и lon' });
  }
  const place = await reverseGeocode(lat, lon);
  res.json({ place: place || { shortName: 'Моё местоположение', lat, lon } });
});

app.post('/api/route', async (req, res) => {
  try {
    const { from, to, profile = 'calm' } = req.body || {};
    if (!from?.lat || !from?.lon || !to?.lat || !to?.lon) {
      return res.status(400).json({ error: 'Нужны координаты отправления и назначения' });
    }

    const osrmRoutes = await fetchOsrmRoutes(from, to);

    // Combine coordinates of all alternatives to query OSM corridor once
    const allCoords = osrmRoutes.flatMap((r) => r.geometry.coordinates);
    const midLat = (from.lat + to.lat) / 2;
    const midLon = (from.lon + to.lon) / 2;

    const [infra, weather] = await Promise.all([
      fetchCorridorInfrastructure(allCoords),
      fetchRoadWeather(midLat, midLon),
    ]);

    const potholes = getPotholes();
    const glosaMap = getGlosaSignals();
    const speedCamEntries = getAllSpeedCamEntries();
    const routes = enrichAndScoreRoutes(
      osrmRoutes,
      infra,
      potholes,
      glosaMap,
      weather,
      profile,
      speedCamEntries
    );

    res.json({
      profile,
      weather,
      cacheStats: {
        hits: infra.cacheHits,
        fetched: infra.fetched,
      },
      routes,
    });
  } catch (err) {
    res.status(500).json({ error: err.message || 'Ошибка построения маршрута' });
  }
});

app.get('/api/potholes', (_req, res) => {
  res.json({ potholes: getPotholes() });
});

app.post('/api/potholes', (req, res) => {
  const { lat, lon, severity, note } = req.body || {};
  if (typeof lat !== 'number' || typeof lon !== 'number') {
    return res.status(400).json({ error: 'Нужны координаты lat/lon' });
  }
  const item = addOrMergePothole({ lat, lon, severity, note });
  res.json({ pothole: item });
});

app.delete('/api/potholes/:id', (req, res) => {
  const ok = deletePothole(req.params.id);
  res.json({ deleted: ok });
});

app.get('/api/glosa', (_req, res) => {
  res.json({ signals: getGlosaSignals() });
});

app.post('/api/glosa/sync', (req, res) => {
  const { id, lat, lon, cycleSec, greenSec, greenStartEpochSec } = req.body || {};
  if (typeof lat !== 'number' || typeof lon !== 'number') {
    return res.status(400).json({ error: 'Нужны координаты светофора' });
  }
  const entry = syncGlosaSignal({ id, lat, lon, cycleSec, greenSec, greenStartEpochSec });
  res.json({ signal: entry });
});

app.get('/api/speedcam', (_req, res) => {
  res.json({ stats: getSpeedCamStats(), entries: getAllSpeedCamEntries().slice(0, 200) });
});

app.post('/api/speedcam/import', (req, res) => {
  try {
    const { text, mode = 'append' } = req.body || {};
    const result = importSpeedCamDatabase(text, mode);
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Ошибка импорта базы SpeedCam' });
  }
});

app.post('/api/speedcam/dps', (req, res) => {
  const { lat, lon, note } = req.body || {};
  if (typeof lat !== 'number' || typeof lon !== 'number') {
    return res.status(400).json({ error: 'Нужны координаты lat/lon' });
  }
  const dps = reportLiveDps({ lat, lon, note });
  res.json({ dps, stats: getSpeedCamStats() });
});

app.get('/api/telegram/status', (_req, res) => {
  res.json({ telegram: getTelegramStatus(), stats: getSpeedCamStats() });
});

app.post('/api/telegram/config', async (req, res) => {
  try {
    const { token } = req.body || {};
    const telegram = await configureTelegramBot(token);
    res.json({ telegram });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Не удалось подключить Telegram-бота' });
  }
});

app.post('/api/telegram/ingest', async (req, res) => {
  try {
    const { text } = req.body || {};
    const result = await ingestBatchChatText(text);
    res.json({ ...result, stats: getSpeedCamStats(), telegram: getTelegramStatus() });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Ошибка разбора сообщений чата' });
  }
});

app.post('/api/telegram/channels', async (req, res) => {
  try {
    const { channel } = req.body || {};
    const result = await addPublicChannel(channel);
    res.json({ ...result, stats: getSpeedCamStats(), telegram: getTelegramStatus() });
  } catch (err) {
    res.status(400).json({ error: err.message || 'Не удалось добавить канал' });
  }
});

app.delete('/api/telegram/channels/:username', (req, res) => {
  removePublicChannel(req.params.username);
  res.json({ telegram: getTelegramStatus(), stats: getSpeedCamStats() });
});

app.post('/api/telegram/sync', async (_req, res) => {
  const result = await syncAllPublicChannels();
  res.json({
    ...result,
    stats: getSpeedCamStats(),
    telegram: getTelegramStatus(),
    markers: getLiveMapMarkers(),
  });
});

app.get('/api/live/events', (_req, res) => {
  res.json({
    markers: getLiveMapMarkers(),
    stats: getSpeedCamStats(),
    lastSyncAt: getTelegramStatus().lastChannelSyncAt,
    channelsCount: getTelegramStatus().channels?.length || 0,
  });
});

app.get('/api/trips', (_req, res) => {
  res.json({ trips: getTrips() });
});

app.post('/api/trips', (req, res) => {
  const trip = saveTrip(req.body || {});
  res.json({ trip });
});

// Serve built PWA frontend when available
const distDir = path.join(__dirname, '..', 'client', 'dist');
if (fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

function getLanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const [name, list] of Object.entries(nets)) {
    for (const net of list || []) {
      if (net.family === 'IPv4' && !net.internal) {
        candidates.push({ name, address: net.address });
      }
    }
  }
  const preferred =
    candidates.find((c) => c.address.startsWith('192.168.')) ||
    candidates.find((c) => c.address.startsWith('10.')) ||
    candidates.find((c) => !c.address.startsWith('198.18.')) ||
    candidates[0];
  return preferred?.address || 'localhost';
}

let publicHttpsUrl = null;

function startPublicTunnel(port) {
  if (
    process.env.DISABLE_TUNNEL === '1' ||
    process.env.RENDER ||
    process.env.RAILWAY_ENVIRONMENT ||
    process.env.KOYEB_APP_NAME ||
    process.env.FLY_APP_NAME
  ) {
    return;
  }

  const launch = () => {
    try {
      const child = spawn(
        'ssh',
        [
          '-T',
          '-o', 'StrictHostKeyChecking=no',
          '-o', 'UserKnownHostsFile=NUL',
          '-o', 'ServerAliveInterval=15',
          '-o', 'ServerAliveCountMax=2',
          '-o', 'ExitOnForwardFailure=yes',
          '-R', `80:127.0.0.1:${port}`,
          'serveo.net',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );
      const onData = (chunk) => {
        const text = chunk.toString();
        const m = text.match(/https:\/\/[a-z0-9.-]+\.(serveousercontent\.com|serveo\.net)/i);
        if (m && m[0] !== publicHttpsUrl) {
          publicHttpsUrl = m[0];
          console.log(`\n============================================================`);
          console.log(`  iPhone / 4G / Любой VPN (HTTPS + GPS):`);
          console.log(`  ${publicHttpsUrl}`);
          console.log(`============================================================\n`);
        }
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      child.on('exit', () => {
        publicHttpsUrl = null;
        setTimeout(launch, 3000);
      });
      child.on('error', () => {});
      process.on('exit', () => {
        try { child.kill(); } catch {}
      });
    } catch {
      // ignore if ssh unavailable
    }
  };

  launch();
}

app.listen(PORT, '0.0.0.0', () => {
  startTelegramPolling();
  const lanIp = getLanIp();
  console.log(`\n[Co-Pilot Nav] Server running:`);
  console.log(`  Local:  http://localhost:${PORT}`);
  console.log(`  Wi-Fi:  http://${lanIp}:${PORT}`);
  console.log(`  Поднимаю HTTPS-туннель для iPhone (работает с любым VPN и 4G)...`);
  startPublicTunnel(PORT);
});
