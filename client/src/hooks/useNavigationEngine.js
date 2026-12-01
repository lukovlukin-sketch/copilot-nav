import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { soundEngine } from '../utils/soundEngine.js';

const R_EARTH = 6371000;

function haversineM(lat1, lon1, lat2, lon2) {
  const toRad = Math.PI / 180;
  const dLat = (lat2 - lat1) * toRad;
  const dLon = (lon2 - lon1) * toRad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLon / 2) ** 2;
  return 2 * R_EARTH * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function calcBearing(lat1, lon1, lat2, lon2) {
  const toRad = Math.PI / 180;
  const y = Math.sin((lon2 - lon1) * toRad) * Math.cos(lat2 * toRad);
  const x =
    Math.cos(lat1 * toRad) * Math.sin(lat2 * toRad) -
    Math.sin(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.cos((lon2 - lon1) * toRad);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

function computeGlosa(signal, distM, speedLimitKmh, nowSec) {
  const cycle = signal.cycleSec || 60;
  const green = signal.greenSec || 26;
  const offset = signal.greenStartEpochSec || 0;
  const phase = (((nowSec - offset) % cycle) + cycle) % cycle;

  const isGreenNow = phase < green;
  const secLeftInPhase = isGreenNow ? green - phase : cycle - phase;

  const windows = isGreenNow
    ? [
        { start: 0.5, end: Math.max(1, green - phase) },
        { start: cycle - phase, end: cycle - phase + green },
      ]
    : [{ start: Math.max(1, cycle - phase), end: cycle - phase + green }];

  for (const w of windows) {
    const minKmh = (distM / w.end) * 3.6;
    const maxKmh = (distM / w.start) * 3.6;
    const clampedMin = Math.max(28, Math.round(minKmh));
    const clampedMax = Math.min(speedLimitKmh, Math.round(maxKmh));
    if (clampedMin <= clampedMax && clampedMax >= 30) {
      return {
        status: 'wave',
        isGreenNow,
        secLeftInPhase: Math.ceil(secLeftInPhase),
        minKmh: clampedMin,
        maxKmh: clampedMax,
        targetKmh: Math.round((clampedMin + clampedMax) / 2),
      };
    }
  }

  return {
    status: 'red_ahead',
    isGreenNow,
    secLeftInPhase: Math.ceil(secLeftInPhase),
    minKmh: null,
    maxKmh: null,
    targetKmh: null,
  };
}

function speakRussian(text, muted) {
  if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = 'ru-RU';
    utter.rate = 1.06;
    window.speechSynthesis.speak(utter);
  } catch {
    // ignore speech errors
  }
}

export function useNavigationEngine({ route, weather, mode, active, muted, onFinish }) {
  // mode: 'sim' | 'gps'
  const [simPlaying, setSimPlaying] = useState(true);
  const [simSpeedFactor, setSimSpeedFactor] = useState(1); // 1x, 2x, 4x
  const [alongM, setAlongM] = useState(0);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [heading, setHeading] = useState(0);
  const [position, setPosition] = useState(null); // [lon, lat]
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [smoothnessScore, setSmoothnessScore] = useState(96);
  const [coastingSaves, setCoastingSaves] = useState(0);

  const spokenIdsRef = useRef(new Set());
  const finishCalledRef = useRef(false);
  const alongRef = useRef(0);
  const speedRef = useRef(48);

  // Precompute cumulative distances along polyline
  const polyData = useMemo(() => {
    const coords = route?.geometry?.coordinates || [];
    const cum = [0];
    for (let i = 1; i < coords.length; i++) {
      cum.push(cum[i - 1] + haversineM(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]));
    }
    return { coords, cum, totalM: cum[cum.length - 1] || 1 };
  }, [route]);

  const interpolateAt = useCallback(
    (distM) => {
      const { coords, cum, totalM } = polyData;
      if (!coords.length) return { pos: null, bearing: 0 };
      const d = Math.max(0, Math.min(totalM, distM));
      let i = 1;
      while (i < cum.length - 1 && cum[i] < d) i++;
      const segLen = Math.max(0.001, cum[i] - cum[i - 1]);
      const t = (d - cum[i - 1]) / segLen;
      const lon = coords[i - 1][0] + (coords[i][0] - coords[i - 1][0]) * t;
      const lat = coords[i - 1][1] + (coords[i][1] - coords[i - 1][1]) * t;
      const bearing = calcBearing(coords[i - 1][1], coords[i - 1][0], coords[i][1], coords[i][0]);
      return { pos: [lon, lat], bearing };
    },
    [polyData]
  );

  // Reset when a new trip starts
  useEffect(() => {
    if (!active || !route) return;
    alongRef.current = 0;
    speedRef.current = 46;
    spokenIdsRef.current = new Set();
    finishCalledRef.current = false;
    setAlongM(0);
    setSimPlaying(true);
    setSmoothnessScore(96);
    setCoastingSaves(0);
    const start = interpolateAt(0);
    setPosition(start.pos);
    setHeading(start.bearing);
    speakRussian('Штурман активирован. Приятной и спокойной поездки.', muted);
  }, [active, route, interpolateAt]);

  // 1-second clock for GLOSA countdowns
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(id);
  }, [active]);

  // Simulator loop (smooth 200ms ticks)
  useEffect(() => {
    if (!active || !route || mode !== 'sim' || !simPlaying) return;

    const tickMs = 200;
    const interval = setInterval(() => {
      const events = route.events || [];
      const curD = alongRef.current;

      // Adapt simulated speed realistically to upcoming curves, bumps, or cameras
      let targetKmh = 58;
      const nextEvent = events.find((e) => e.alongM > curD && e.alongM - curD < 260);
      if (nextEvent) {
        if (nextEvent.type === 'curve') targetKmh = Math.min(targetKmh, nextEvent.safeSpeedKmh);
        else if (nextEvent.type === 'bump' || nextEvent.type === 'pothole') targetKmh = 32;
        else if (nextEvent.type === 'camera') targetKmh = Math.min(targetKmh, nextEvent.maxspeed || 60);
        else if (nextEvent.type === 'signal') targetKmh = 48;
      }
      if (weather?.iceRisk) targetKmh = Math.min(targetKmh, 48);

      speedRef.current += (targetKmh - speedRef.current) * 0.14;
      const deltaM = (speedRef.current / 3.6) * (tickMs / 1000) * simSpeedFactor;
      const nextD = Math.min(polyData.totalM, curD + deltaM);
      alongRef.current = nextD;

      const { pos, bearing } = interpolateAt(nextD);
      setAlongM(nextD);
      setSpeedKmh(Math.round(speedRef.current));
      setPosition(pos);
      setHeading(bearing);

      if (nextD >= polyData.totalM - 5 && !finishCalledRef.current) {
        finishCalledRef.current = true;
        setSimPlaying(false);
        speakRussian('Вы прибыли в точку назначения.', muted);
        onFinish?.();
      }
    }, tickMs);

    return () => clearInterval(interval);
  }, [active, route, mode, simPlaying, simSpeedFactor, polyData.totalM, interpolateAt, weather, muted, onFinish]);

  // Real GPS watchPosition loop
  useEffect(() => {
    if (!active || !route || mode !== 'gps' || !('geolocation' in navigator)) return;

    const watchId = navigator.geolocation.watchPosition(
      (geo) => {
        const { latitude, longitude, speed, heading: gpsHeading } = geo.coords;
        setPosition([longitude, latitude]);
        const kmh = speed != null && speed >= 0 ? Math.round(speed * 3.6) : 0;
        setSpeedKmh(kmh);
        if (gpsHeading != null && !Number.isNaN(gpsHeading)) setHeading(gpsHeading);

        // Snap to route polyline
        let bestIdx = 0;
        let bestD = Infinity;
        for (let i = 0; i < polyData.coords.length; i++) {
          const d = haversineM(latitude, longitude, polyData.coords[i][1], polyData.coords[i][0]);
          if (d < bestD) {
            bestD = d;
            bestIdx = i;
          }
        }
        const snappedAlong = polyData.cum[bestIdx] || 0;
        alongRef.current = snappedAlong;
        setAlongM(snappedAlong);

        if (snappedAlong >= polyData.totalM - 30 && !finishCalledRef.current) {
          finishCalledRef.current = true;
          speakRussian('Вы прибыли в точку назначения.', muted);
          onFinish?.();
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 1000, timeout: 8000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [active, route, mode, polyData, muted, onFinish]);

  // Derived cockpit intelligence: next maneuver, 500m horizon, GLOSA, coasting advisory
  const nextManeuver = useMemo(() => {
    const list = route?.maneuvers || [];
    const found = list.find((m) => m.alongM > alongM + 15) || list[list.length - 1] || null;
    if (!found) return null;
    return {
      ...found,
      distToM: Math.max(0, Math.round(found.alongM - alongM)),
    };
  }, [route, alongM]);

  const horizonEvents = useMemo(() => {
    const events = route?.events || [];
    const horizonMaxM = Math.round(550 * (weather?.brakingMultiplier || 1));
    return events
      .filter((e) => e.alongM > alongM + 10 && e.alongM - alongM <= horizonMaxM)
      .slice(0, 4)
      .map((e) => ({
        ...e,
        distToM: Math.round(e.alongM - alongM),
      }));
  }, [route, alongM, weather]);

  const speedLimitKmh = useMemo(() => {
    const cam = horizonEvents.find((e) => e.type === 'camera' && e.maxspeed);
    return cam?.maxspeed || 60;
  }, [horizonEvents]);

  const nextSignal = useMemo(
    () => horizonEvents.find((e) => e.type === 'signal' && e.distToM >= 35 && e.distToM <= 520) || null,
    [horizonEvents]
  );

  const glosa = useMemo(() => {
    if (!nextSignal) return null;
    return {
      signal: nextSignal,
      ...computeGlosa(nextSignal, nextSignal.distToM, speedLimitKmh, nowSec),
    };
  }, [nextSignal, speedLimitKmh, nowSec]);

  // Coasting & Warning advisory banner
  const advisory = useMemo(() => {
    const dps = horizonEvents.find((e) => e.type === 'dps' && e.distToM <= 480);
    if (dps) {
      return {
        kind: 'dps',
        sound: 'dps',
        id: dps.id,
        text: `${dps.label} через ${dps.distToM} м`,
        voice: `Внимание, через ${dps.distToM} метров ${dps.label}`,
      };
    }
    const pothole = horizonEvents.find((e) => e.type === 'pothole' && e.distToM <= 200);
    if (pothole) {
      return {
        kind: 'warn',
        sound: 'hazard',
        id: pothole.id,
        text: `Впереди яма через ${pothole.distToM} м — сбавь ход`,
        voice: `Внимание, через ${pothole.distToM} метров яма`,
      };
    }
    const curve = horizonEvents.find((e) => e.type === 'curve' && e.distToM <= 260 && speedKmh > e.safeSpeedKmh + 5);
    if (curve) {
      return {
        kind: 'coast',
        sound: 'hazard',
        id: curve.id,
        text: `Отпусти газ · ${curve.direction === 'left' ? 'левый' : 'правый'} поворот, до ${curve.safeSpeedKmh} км/ч`,
        voice: `Через ${curve.distToM} метров ${curve.direction === 'left' ? 'левый' : 'правый'} поворот, снизьте до ${curve.safeSpeedKmh}`,
      };
    }
    const camera = horizonEvents.find((e) => e.type === 'camera' && e.distToM <= 340);
    if (camera) {
      return {
        kind: speedKmh > (camera.maxspeed || 60) + 12 ? 'warn' : 'coast',
        sound: 'camera',
        id: camera.id,
        text: `${camera.label} · ${camera.distToM} м`,
        voice: `Впереди камера, ограничение ${camera.maxspeed || 60}`,
      };
    }
    if (glosa?.status === 'red_ahead' && glosa.signal.distToM <= 280) {
      return {
        kind: 'coast',
        sound: 'coast',
        id: `red_${glosa.signal.id}`,
        text: `Отпусти газ · красный ещё ~${glosa.secLeftInPhase} сек (накат)`,
        voice: null,
      };
    }
    if (glosa?.status === 'wave') {
      return {
        kind: 'wave',
        sound: 'wave',
        id: `wave_${glosa.signal.id}`,
        text: `Зелёная волна: держи ${glosa.minKmh}–${glosa.maxKmh} км/ч`,
        voice: null,
      };
    }
    return null;
  }, [horizonEvents, glosa, speedKmh]);

  const nextCurveSafeSpeed = useMemo(() => {
    const c = horizonEvents.find((e) => e.type === 'curve' && e.distToM <= 300);
    return c?.safeSpeedKmh || null;
  }, [horizonEvents]);

  // Sound chimes + voice alerts + coasting counter (debounced per event ID)
  useEffect(() => {
    if (!active || !advisory) return;
    if (!spokenIdsRef.current.has(advisory.id)) {
      spokenIdsRef.current.add(advisory.id);
      if (advisory.kind === 'coast') {
        setCoastingSaves((c) => c + 1);
      }
      if (advisory.sound === 'dps') soundEngine.playDps(muted);
      else if (advisory.sound === 'camera') soundEngine.playCamera(muted);
      else if (advisory.sound === 'hazard') soundEngine.playHazard(muted);
      else if (advisory.sound === 'coast') soundEngine.playCoast(muted);
      else if (advisory.sound === 'wave') soundEngine.playGreenWave(muted);

      if (advisory.voice) {
        speakRussian(advisory.voice, muted);
      }
    }
  }, [active, advisory, muted]);

  const remainingM = Math.max(0, Math.round(polyData.totalM - alongM));
  const remainingMin = Math.max(1, Math.round((remainingM / 1000 / Math.max(28, speedKmh || 42)) * 60));

  return {
    position,
    heading,
    alongM,
    remainingM,
    remainingMin,
    speedKmh,
    speedLimitKmh,
    nextManeuver,
    horizonEvents,
    glosa,
    advisory,
    nextCurveSafeSpeed,
    smoothnessScore,
    coastingSaves,
    simPlaying,
    setSimPlaying,
    simSpeedFactor,
    setSimSpeedFactor,
  };
}
