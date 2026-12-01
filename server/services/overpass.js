import { getTile, setTile } from '../db.js';

const TILE_SIZE = 0.05; // ~5.5 km lat x ~3.2 km lon
const OVERPASS_ENDPOINTS = [
  process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter',
  'https://maps.mail.ru/osm/tools/overpass/api/interpreter',
];

function tileKeyFor(latIdx, lonIdx) {
  return `t_${latIdx}_${lonIdx}`;
}

function getBboxTiles(minLat, minLon, maxLat, maxLon) {
  const latStart = Math.floor(minLat / TILE_SIZE);
  const latEnd = Math.floor(maxLat / TILE_SIZE);
  const lonStart = Math.floor(minLon / TILE_SIZE);
  const lonEnd = Math.floor(maxLon / TILE_SIZE);
  const tiles = [];

  for (let la = latStart; la <= latEnd; la++) {
    for (let lo = lonStart; lo <= lonEnd; lo++) {
      tiles.push({
        key: tileKeyFor(la, lo),
        south: la * TILE_SIZE,
        west: lo * TILE_SIZE,
        north: (la + 1) * TILE_SIZE,
        east: (lo + 1) * TILE_SIZE,
      });
    }
  }
  return tiles;
}

async function queryOverpassBox(south, west, north, east) {
  const bbox = `${south.toFixed(4)},${west.toFixed(4)},${north.toFixed(4)},${east.toFixed(4)}`;
  const query = `[out:json][timeout:10];(
    node["highway"="traffic_signals"](${bbox});
    node["highway"="speed_camera"](${bbox});
    node["traffic_calming"](${bbox});
  );out body;`;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3800);
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'User-Agent': 'CoPilotNav/1.0',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) continue;
      const json = await res.json();
      return json.elements || [];
    } catch {
      // try next mirror
    }
  }
  return null;
}

function parseElements(elements) {
  const signals = [];
  const cameras = [];
  const bumps = [];
  const badSurfaces = [];
  const unlitPoints = [];

  for (const el of elements) {
    const tags = el.tags || {};
    const lat = el.lat ?? el.center?.lat;
    const lon = el.lon ?? el.center?.lon;
    if (lat == null || lon == null) continue;

    if (tags.highway === 'traffic_signals') {
      signals.push({ id: `osm_sig_${el.id}`, lat, lon });
    } else if (tags.highway === 'speed_camera') {
      cameras.push({
        id: `osm_cam_${el.id}`,
        lat,
        lon,
        maxspeed: parseInt(tags.maxspeed, 10) || null,
      });
    } else if (tags.traffic_calming) {
      bumps.push({
        id: `osm_bump_${el.id}`,
        lat,
        lon,
        kind: tags.traffic_calming,
      });
    } else if (tags.surface) {
      badSurfaces.push({
        id: `osm_surf_${el.id}`,
        lat,
        lon,
        surface: tags.surface,
      });
    } else if (tags.lit === 'no') {
      unlitPoints.push({
        id: `osm_unlit_${el.id}`,
        lat,
        lon,
      });
    }
  }

  return { signals, cameras, bumps, badSurfaces, unlitPoints };
}

export async function fetchCorridorInfrastructure(coordsList) {
  let minLat = Infinity, maxLat = -Infinity, minLon = Infinity, maxLon = -Infinity;
  for (const [lon, lat] of coordsList) {
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
  }

  const tiles = getBboxTiles(minLat, minLon, maxLat, maxLon);
  const aggregated = {
    signals: [],
    cameras: [],
    bumps: [],
    badSurfaces: [],
    unlitPoints: [],
    cacheHits: 0,
    fetched: 0,
  };

  // Cap live Overpass fetches per request to keep latency fast on very long routes
  const missingTiles = [];
  for (const tile of tiles) {
    const cached = getTile(tile.key);
    if (cached) {
      aggregated.cacheHits++;
      aggregated.signals.push(...(cached.signals || []));
      aggregated.cameras.push(...(cached.cameras || []));
      aggregated.bumps.push(...(cached.bumps || []));
      aggregated.badSurfaces.push(...(cached.badSurfaces || []));
      aggregated.unlitPoints.push(...(cached.unlitPoints || []));
    } else {
      missingTiles.push(tile);
    }
  }

  if (missingTiles.length > 0 && missingTiles.length <= 16) {
    // Query combined bbox of missing tiles in one fast request, then distribute into tile cache
    const s = Math.min(...missingTiles.map((t) => t.south));
    const w = Math.min(...missingTiles.map((t) => t.west));
    const n = Math.max(...missingTiles.map((t) => t.north));
    const e = Math.max(...missingTiles.map((t) => t.east));

    const elements = await queryOverpassBox(s, w, n, e);
    if (elements) {
      aggregated.fetched = missingTiles.length;
      const parsed = parseElements(elements);

      for (const tile of missingTiles) {
        const inTile = (pt) =>
          pt.lat >= tile.south && pt.lat < tile.north && pt.lon >= tile.west && pt.lon < tile.east;
        const tileData = {
          signals: parsed.signals.filter(inTile),
          cameras: parsed.cameras.filter(inTile),
          bumps: parsed.bumps.filter(inTile),
          badSurfaces: parsed.badSurfaces.filter(inTile),
          unlitPoints: parsed.unlitPoints.filter(inTile),
        };
        setTile(tile.key, tileData);
      }

      aggregated.signals.push(...parsed.signals);
      aggregated.cameras.push(...parsed.cameras);
      aggregated.bumps.push(...parsed.bumps);
      aggregated.badSurfaces.push(...parsed.badSurfaces);
      aggregated.unlitPoints.push(...parsed.unlitPoints);
    }
  }

  return aggregated;
}
