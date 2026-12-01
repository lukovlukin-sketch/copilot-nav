import { isAzimuthAligned } from './speedcam.js';

const R_EARTH = 6371000;

function calcSegmentBearing(lat1, lon1, lat2, lon2) {
  const toRad = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * toRad) * Math.cos(lat2 * toRad);
  const x =
    Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
    Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lon2 - lon1) * toRad);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function haversineM(lat1, lon1, lat2, lon2) {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function buildCumulativeDistances(coords) {
  const cum = [0];
  for (let i = 1; i < coords.length; i++) {
    const d = haversineM(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
    cum.push(cum[i - 1] + d);
  }
  return cum;
}

function projectPointOnPolyline(lat, lon, coords, cumDist) {
  let bestDistM = Infinity;
  let bestAlongM = 0;
  let bestIdx = 0;

  // Quick bounding pre-check with ~0.0012 deg (~130m)
  for (let i = 0; i < coords.length; i++) {
    const [pLon, pLat] = coords[i];
    if (Math.abs(pLat - lat) > 0.0014 || Math.abs(pLon - lon) > 0.0022) continue;
    const d = haversineM(lat, lon, pLat, pLon);
    if (d < bestDistM) {
      bestDistM = d;
      bestAlongM = cumDist[i];
      bestIdx = i;
    }
  }
  const nextIdx = Math.min(coords.length - 1, bestIdx + 1);
  const prevIdx = Math.max(0, bestIdx - 1);
  const bearing =
    nextIdx > prevIdx
      ? calcSegmentBearing(coords[prevIdx][1], coords[prevIdx][0], coords[nextIdx][1], coords[nextIdx][0])
      : null;

  return { lateralM: bestDistM, alongM: bestAlongM, bearing };
}

function translateManeuver(step) {
  const type = step.maneuver?.type || 'continue';
  const mod = step.maneuver?.modifier || '';
  const road = step.name ? ` на ${step.name}` : '';

  if (type === 'depart') return `Начните движение${road}`;
  if (type === 'arrive') return 'Вы прибыли в точку назначения';
  if (type === 'roundabout' || type === 'rotary') {
    const exit = step.maneuver?.exit ? `${step.maneuver.exit}-й съезд` : 'съезд';
    return `Круговое движение, ${exit}${road}`;
  }
  if (type === 'merge') return `Перестройтесь${road}`;
  if (type === 'fork') {
    return mod.includes('left') ? `Держитесь левее${road}` : `Держитесь правее${road}`;
  }

  switch (mod) {
    case 'left':
      return `Поверните налево${road}`;
    case 'sharp left':
      return `Резкий поворот налево${road}`;
    case 'slight left':
      return `Возьмите левее${road}`;
    case 'right':
      return `Поверните направо${road}`;
    case 'sharp right':
      return `Резкий поворот направо${road}`;
    case 'slight right':
      return `Возьмите правее${road}`;
    case 'uturn':
      return `Развернитесь${road}`;
    default:
      return `Двигайтесь прямо${road}`;
  }
}

function extractManeuvers(osrmRoute) {
  const maneuvers = [];
  let alongM = 0;
  let leftTurnsCount = 0;
  let roundaboutsCount = 0;

  for (const leg of osrmRoute.legs || []) {
    for (const step of leg.steps || []) {
      const mod = step.maneuver?.modifier || '';
      const type = step.maneuver?.type || '';
      if ((type === 'turn' || type === 'end of road') && (mod === 'left' || mod === 'sharp left' || mod === 'uturn')) {
        leftTurnsCount++;
      }
      if (type === 'roundabout' || type === 'rotary') {
        roundaboutsCount++;
      }

      const firstIntersection = step.intersections?.[0];
      const lanes = (firstIntersection?.lanes || []).map((l) => ({
        indications: l.indications || ['straight'],
        valid: !!l.valid,
      }));

      maneuvers.push({
        alongM: Math.round(alongM),
        distanceM: Math.round(step.distance || 0),
        durationS: Math.round(step.duration || 0),
        type,
        modifier: mod,
        roadName: step.name || '',
        instruction: translateManeuver(step),
        location: step.maneuver?.location || null, // [lon, lat]
        lanes,
      });

      alongM += step.distance || 0;
    }
  }

  return { maneuvers, leftTurnsCount, roundaboutsCount };
}

function analyzeRallyCurves(coords, cumDist, weather) {
  const curves = [];
  if (coords.length < 5) return curves;

  // Sample points every ~28 meters to smooth GPS/OSM jitter
  const sampled = [];
  let lastD = -100;
  for (let i = 0; i < coords.length; i++) {
    if (cumDist[i] - lastD >= 28 || i === coords.length - 1) {
      sampled.push({ lon: coords[i][0], lat: coords[i][1], alongM: cumDist[i] });
      lastD = cumDist[i];
    }
  }

  let lastCurveAlongM = -300;
  const mu = weather?.gripMu || 0.78;

  for (let i = 1; i < sampled.length - 1; i++) {
    const p1 = sampled[i - 1];
    const p2 = sampled[i];
    const p3 = sampled[i + 1];

    const a = haversineM(p1.lat, p1.lon, p2.lat, p2.lon);
    const b = haversineM(p2.lat, p2.lon, p3.lat, p3.lon);
    const c = haversineM(p1.lat, p1.lon, p3.lat, p3.lon);
    if (a < 10 || b < 10 || c < 10) continue;

    // Cross product in local meters to determine turn direction and triangle area
    const cosLat = Math.cos((p2.lat * Math.PI) / 180);
    const x1 = (p2.lon - p1.lon) * cosLat * 111320;
    const y1 = (p2.lat - p1.lat) * 110540;
    const x2 = (p3.lon - p2.lon) * cosLat * 111320;
    const y2 = (p3.lat - p2.lat) * 110540;

    const cross = x1 * y2 - y1 * x2;
    const area2 = Math.abs(cross);
    if (area2 < 1) continue;

    // Circumradius R = (a * b * c) / (2 * area2)
    const radiusM = (a * b * c) / (2 * area2);

    // Filter meaningful road curves (R between 18m and 130m)
    if (radiusM >= 18 && radiusM <= 130 && p2.alongM - lastCurveAlongM > 140) {
      // Comfort lateral acceleration ~ 0.36 * mu * g
      const safeSpeedMs = Math.sqrt(mu * 9.81 * radiusM * 0.36);
      const safeSpeedKmh = Math.max(25, Math.min(85, Math.round((safeSpeedMs * 3.6) / 5) * 5));

      if (safeSpeedKmh <= 65) {
        curves.push({
          id: `curve_${Math.round(p2.alongM)}`,
          type: 'curve',
          alongM: Math.round(p2.alongM),
          lat: p2.lat,
          lon: p2.lon,
          direction: cross > 0 ? 'left' : 'right',
          radiusM: Math.round(radiusM),
          safeSpeedKmh,
          severity: safeSpeedKmh <= 40 ? 'sharp' : 'medium',
          label: `${cross > 0 ? 'Левый' : 'Правый'} поворот · до ${safeSpeedKmh} км/ч`,
        });
        lastCurveAlongM = p2.alongM;
      }
    }
  }

  return curves;
}

function dedupeByAlong(items, minGapM) {
  const sorted = [...items].sort((a, b) => a.alongM - b.alongM);
  const out = [];
  for (const item of sorted) {
    if (!out.length || item.alongM - out[out.length - 1].alongM >= minGapM) {
      out.push(item);
    }
  }
  return out;
}

export function enrichAndScoreRoutes(
  osrmRoutes,
  infra,
  potholes,
  glosaMap,
  weather,
  profile = 'calm',
  speedCamEntries = []
) {
  const enriched = osrmRoutes.map((route, idx) => {
    const coords = route.geometry.coordinates;
    const cumDist = buildCumulativeDistances(coords);
    const totalDistanceM = route.distance || cumDist[cumDist.length - 1] || 1;
    const distanceKm = Math.max(0.1, totalDistanceM / 1000);
    const durationMin = Math.max(1, Math.round((route.duration || 60) / 60));

    const { maneuvers, leftTurnsCount, roundaboutsCount } = extractManeuvers(route);

    // Match OSM signals, cameras, bumps, bad surfaces, unlit, and user potholes
    const matchedSignalsRaw = [];
    for (const sig of infra.signals || []) {
      const p = projectPointOnPolyline(sig.lat, sig.lon, coords, cumDist);
      if (p.lateralM <= 28) {
        const learned = glosaMap[sig.id];
        // Deterministic pseudo-offset for unlearned signals so user can preview & calibrate GLOSA
        const hashOffset = Math.abs(Math.round(sig.lat * 10000 + sig.lon * 10000)) % 60;
        matchedSignalsRaw.push({
          id: sig.id,
          type: 'signal',
          alongM: Math.round(p.alongM),
          lat: sig.lat,
          lon: sig.lon,
          learned: !!learned,
          cycleSec: learned?.cycleSec || 60,
          greenSec: learned?.greenSec || 26,
          greenStartEpochSec: learned?.greenStartEpochSec || hashOffset,
          confidence: learned?.confidence || 0,
          label: learned ? 'Светофор (обучен)' : 'Светофор',
        });
      }
    }
    let signals = dedupeByAlong(matchedSignalsRaw, 45);

    // Smart fallback when public Overpass is overloaded/rate-limited:
    // extract real major multi-way intersections (>= 3 branches) directly from OSRM geometry
    if (signals.length === 0) {
      const fallbackSigs = [];
      for (const leg of route.legs || []) {
        for (const step of leg.steps || []) {
          for (const inter of step.intersections || []) {
            if ((inter.bearings?.length || 0) >= 3 && inter.location) {
              const [iLon, iLat] = inter.location;
              const p = projectPointOnPolyline(iLat, iLon, coords, cumDist);
              if (p.alongM > 120 && p.alongM < totalDistanceM - 120) {
                const sigId = `osrm_int_${iLat.toFixed(4)}_${iLon.toFixed(4)}`;
                const learned = glosaMap[sigId];
                const hashOffset = Math.abs(Math.round(iLat * 10000 + iLon * 10000)) % 60;
                fallbackSigs.push({
                  id: sigId,
                  type: 'signal',
                  alongM: Math.round(p.alongM),
                  lat: iLat,
                  lon: iLon,
                  learned: !!learned,
                  cycleSec: learned?.cycleSec || 60,
                  greenSec: learned?.greenSec || 26,
                  greenStartEpochSec: learned?.greenStartEpochSec || hashOffset,
                  confidence: learned?.confidence || 0,
                  label: learned ? 'Светофор (обучен)' : 'Светофор / перекрёсток',
                });
              }
            }
          }
        }
      }
      signals = dedupeByAlong(fallbackSigs, 280);
    }

    const speedCamMatchedCameras = [];
    const speedCamMatchedDps = [];
    for (const sc of speedCamEntries || []) {
      const p = projectPointOnPolyline(sc.lat, sc.lon, coords, cumDist);
      const maxLateral = sc.category === 'dps' ? 110 : 60;
      if (p.lateralM <= maxLateral && isAzimuthAligned(sc, p.bearing)) {
        if (sc.category === 'dps') {
          speedCamMatchedDps.push({
            id: sc.id,
            type: 'dps',
            alongM: Math.round(p.alongM),
            lat: sc.lat,
            lon: sc.lon,
            maxspeed: sc.maxspeed || 60,
            live: !!sc.live,
            label: sc.label,
          });
        } else {
          speedCamMatchedCameras.push({
            id: sc.id,
            type: 'camera',
            alongM: Math.round(p.alongM),
            lat: sc.lat,
            lon: sc.lon,
            maxspeed: sc.maxspeed || 60,
            label: `${sc.label} (${sc.maxspeed || 60} км/ч)`,
          });
        }
      }
    }

    const cameras = dedupeByAlong(
      [
        ...speedCamMatchedCameras,
        ...(infra.cameras || [])
          .map((c) => {
            const p = projectPointOnPolyline(c.lat, c.lon, coords, cumDist);
            return p.lateralM <= 32
              ? {
                  id: c.id,
                  type: 'camera',
                  alongM: Math.round(p.alongM),
                  lat: c.lat,
                  lon: c.lon,
                  maxspeed: c.maxspeed || 60,
                  label: `Камера контроля (${c.maxspeed || 60} км/ч)`,
                }
              : null;
          })
          .filter(Boolean),
      ],
      80
    );

    const dpsPoints = dedupeByAlong(speedCamMatchedDps, 120);

    const bumps = dedupeByAlong(
      (infra.bumps || [])
        .map((b) => {
          const p = projectPointOnPolyline(b.lat, b.lon, coords, cumDist);
          return p.lateralM <= 25
            ? {
                id: b.id,
                type: 'bump',
                alongM: Math.round(p.alongM),
                lat: b.lat,
                lon: b.lon,
                label: 'Лежачий полицейский',
              }
            : null;
        })
        .filter(Boolean),
      40
    );

    const routePotholes = dedupeByAlong(
      (potholes || [])
        .map((ph) => {
          const p = projectPointOnPolyline(ph.lat, ph.lon, coords, cumDist);
          return p.lateralM <= 35
            ? {
                id: ph.id,
                type: 'pothole',
                alongM: Math.round(p.alongM),
                lat: ph.lat,
                lon: ph.lon,
                severity: ph.severity,
                count: ph.count,
                label: ph.severity === 'high' ? 'Опасная яма (датчик)' : 'Неровность / яма',
              }
            : null;
        })
        .filter(Boolean),
      35
    );

    let badSurfaceCount = 0;
    for (const bs of infra.badSurfaces || []) {
      const p = projectPointOnPolyline(bs.lat, bs.lon, coords, cumDist);
      if (p.lateralM <= 30) badSurfaceCount++;
    }

    let unlitCount = 0;
    for (const ul of infra.unlitPoints || []) {
      const p = projectPointOnPolyline(ul.lat, ul.lon, coords, cumDist);
      if (p.lateralM <= 30) unlitCount++;
    }

    const curves = analyzeRallyCurves(coords, cumDist, weather);

    // Compute profile-specific Comfort Index (0..100)
    const sigPerKm = signals.length / distanceKm;
    const leftPerKm = leftTurnsCount / distanceKm;
    const bumpPerKm = (bumps.length + routePotholes.length * 1.5) / distanceKm;
    const curvePerKm = curves.length / distanceKm;

    let penalty = 0;
    if (profile === 'calm') {
      penalty = sigPerKm * 5.5 + leftPerKm * 12 + roundaboutsCount * 3.5 + curvePerKm * 4 + routePotholes.length * 3;
    } else if (profile === 'suspension') {
      penalty = bumpPerKm * 18 + badSurfaceCount * 8 + routePotholes.length * 12 + sigPerKm * 2.5;
    } else if (profile === 'eco') {
      penalty = sigPerKm * 9 + leftPerKm * 7 + bumps.length * 3.5 + curvePerKm * 4;
    } else if (profile === 'night') {
      penalty = unlitCount * 9 + curvePerKm * 11 + routePotholes.length * 6 + leftPerKm * 7 + (weather?.iceRisk ? 10 : 0);
    }

    const comfortScore = Math.max(24, Math.min(99, Math.round(100 - penalty)));

    // Merge all events along the route sorted by alongM
    const events = [...signals, ...cameras, ...dpsPoints, ...bumps, ...routePotholes, ...curves].sort(
      (a, b) => a.alongM - b.alongM
    );

    const badges = [];
    if (signals.length <= Math.ceil(distanceKm * 0.9)) badges.push('Мало светофоров');
    if (leftTurnsCount <= 1) badges.push('Без сложных левых');
    if (routePotholes.length === 0 && badSurfaceCount === 0) badges.push('Ровный асфальт');
    if (curves.length === 0) badges.push('Прямая траектория');
    if (weather?.iceRisk) badges.push('Учтён гололёд');

    return {
      index: idx,
      name: idx === 0 ? 'Базовый маршрут' : `Альтернатива ${idx}`,
      geometry: route.geometry,
      distanceM: Math.round(totalDistanceM),
      distanceKm: Math.round(distanceKm * 10) / 10,
      durationMin,
      comfortScore,
      recommended: false,
      badges: badges.slice(0, 3),
      telemetry: {
        signalsCount: signals.length,
        camerasCount: cameras.length,
        dpsCount: dpsPoints.length,
        bumpsCount: bumps.length,
        potholesCount: routePotholes.length,
        leftTurnsCount,
        roundaboutsCount,
        sharpCurvesCount: curves.length,
        badSurfaceCount,
      },
      maneuvers,
      events,
    };
  });

  // Pick recommended route: highest comfortScore (tie-break by durationMin)
  let bestIdx = 0;
  for (let i = 1; i < enriched.length; i++) {
    if (
      enriched[i].comfortScore > enriched[bestIdx].comfortScore ||
      (enriched[i].comfortScore === enriched[bestIdx].comfortScore &&
        enriched[i].durationMin < enriched[bestIdx].durationMin)
    ) {
      bestIdx = i;
    }
  }
  if (enriched[bestIdx]) {
    enriched[bestIdx].recommended = true;
    const profileTitles = {
      calm: 'Плавный (Без нервов)',
      suspension: 'Бережный (Подвеска)',
      eco: 'Эко-волна',
      night: 'Безопасный (Ночь)',
    };
    enriched[bestIdx].name = profileTitles[profile] || 'Оптимальный';
  }

  return enriched;
}
