import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  LocateFixed,
  Sun,
  Moon,
  ShieldAlert,
  CloudRain,
  Snowflake,
  Box,
} from 'lucide-react';
import { api } from './api/client.js';
import MapView from './components/MapView.jsx';
import RoutePlanner from './components/RoutePlanner.jsx';
import CockpitHUD from './components/CockpitHUD.jsx';
import MirrorHUD from './components/MirrorHUD.jsx';
import TripSummaryModal from './components/TripSummaryModal.jsx';
import SpeedCamModal from './components/SpeedCamModal.jsx';
import { useNavigationEngine } from './hooks/useNavigationEngine.js';
import { usePotholeSensor, useWakeLock } from './hooks/useSensors.js';

const FALLBACK_FROM = { shortName: 'Казань (центр)', lat: 55.7963, lon: 49.1088 };

export default function App() {
  const [from, setFrom] = useState(FALLBACK_FROM);
  const [to, setTo] = useState(null);
  const [userLocation, setUserLocation] = useState(null); // { lat, lon }
  const [gpsStatus, setGpsStatus] = useState('searching'); // searching | ready | denied
  const [recenterSignal, setRecenterSignal] = useState(0);
  const [is3D, setIs3D] = useState(true);
  const [sheetExpanded, setSheetExpanded] = useState(false);

  const [profile, setProfile] = useState('calm');
  const [routes, setRoutes] = useState([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [weather, setWeather] = useState(null);
  const [potholes, setPotholes] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const [isDriving, setIsDriving] = useState(false);
  const [driveMode, setDriveMode] = useState('gps');
  const [mirrorOpen, setMirrorOpen] = useState(false);
  const [muted, setMuted] = useState(false);
  const [theme, setTheme] = useState('day');
  const [speedCamStats, setSpeedCamStats] = useState({ total: 0, cameras: 0, dpsPosts: 0, liveDps: 0 });
  const [liveMarkers, setLiveMarkers] = useState([]);
  const [speedCamOpen, setSpeedCamOpen] = useState(false);
  const [toast, setToast] = useState('');
  const [tripSummary, setTripSummary] = useState(null);

  const [sessionPotholes, setSessionPotholes] = useState(0);
  const [sessionSignals, setSessionSignals] = useState(0);
  const didInitialLockRef = useRef(false);

  const showToast = useCallback((msg) => {
    setToast(msg);
    setTimeout(() => setToast((cur) => (cur === msg ? '' : cur)), 3200);
  }, []);

  const activeRoute = routes[selectedIndex] || null;

  const buildRoutes = useCallback(async (f, t, prof) => {
    if (!f?.lat || !t?.lat) return;
    setLoading(true);
    setError('');
    try {
      const data = await api.buildRoutes(f, t, prof);
      setRoutes(data.routes || []);
      setWeather(data.weather || null);
      const recIdx = (data.routes || []).findIndex((r) => r.recommended);
      setSelectedIndex(recIdx >= 0 ? recIdx : 0);
    } catch (err) {
      setError(err.message || 'Не удалось построить маршрут');
    } finally {
      setLoading(false);
    }
  }, []);

  // Auto-detect user's real GPS location on launch & keep blue dot alive
  const locateMe = useCallback(
    (fly = true) => {
      if (!('geolocation' in navigator)) {
        setGpsStatus('denied');
        return;
      }
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const { latitude: lat, longitude: lon } = pos.coords;
          setUserLocation({ lat, lon });
          setGpsStatus('ready');
          if (fly) setRecenterSignal((n) => n + 1);

          try {
            const rev = await api.reverseGeocode(lat, lon);
            setFrom({
              shortName: rev.place?.shortName || 'Моё местоположение',
              lat,
              lon,
            });
          } catch {
            setFrom({ shortName: 'Моё местоположение', lat, lon });
          }
        },
        () => {
          setGpsStatus('denied');
          if (fly) showToast('Разреши доступ к геопозиции в настройках Safari');
        },
        { enableHighAccuracy: true, timeout: 9000, maximumAge: 10000 }
      );
    },
    [showToast]
  );

  useEffect(() => {
    locateMe(true);

    // Live blue dot updates while exploring map
    if (!('geolocation' in navigator)) return;
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        setUserLocation({ lat, lon });
        setGpsStatus('ready');
        if (!didInitialLockRef.current) {
          didInitialLockRef.current = true;
          setRecenterSignal((n) => n + 1);
        }
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [locateMe]);

  const refreshLiveEvents = useCallback(() => {
    api
      .getLiveEvents()
      .then((d) => {
        if (d.markers) setLiveMarkers(d.markers);
        if (d.stats) setSpeedCamStats(d.stats);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    api
      .getPotholes()
      .then((d) => setPotholes(d.potholes || []))
      .catch(() => {});
    refreshLiveEvents();
    const timer = setInterval(refreshLiveEvents, 20000);
    return () => clearInterval(timer);
  }, [refreshLiveEvents]);

  // Tap anywhere on the map -> set destination & immediately calculate route from your GPS!
  const handleMapPickDestination = useCallback(
    async (lat, lon) => {
      const origin = userLocation
        ? { shortName: from?.shortName || 'Моё местоположение', lat: userLocation.lat, lon: userLocation.lon }
        : from;
      let dest = { shortName: `${lat.toFixed(4)}, ${lon.toFixed(4)}`, lat, lon };
      setTo(dest);
      setSheetExpanded(true);
      buildRoutes(origin, dest, profile);

      try {
        const rev = await api.reverseGeocode(lat, lon);
        if (rev.place?.shortName) {
          setTo({ shortName: rev.place.shortName, lat, lon });
        }
      } catch {
        // keep coords label
      }
    },
    [userLocation, from, profile, buildRoutes]
  );

  const handleClearRoute = () => {
    setRoutes([]);
    setTo(null);
    setSheetExpanded(false);
  };

  const finishTrip = useCallback(() => {
    if (!activeRoute) return;
    setIsDriving(false);
    setMirrorOpen(false);
    const summary = {
      fromName: from?.shortName || 'Старт',
      toName: to?.shortName || 'Финиш',
      profile,
      distanceKm: activeRoute.distanceKm,
      smoothnessScore: nav.smoothnessScore,
      coastingSaves: nav.coastingSaves,
      potholesFound: sessionPotholes,
      signalsLearned: sessionSignals,
    };
    setTripSummary(summary);
    api.saveTrip(summary).catch(() => {});
  }, [activeRoute, from, to, profile, sessionPotholes, sessionSignals]);

  const nav = useNavigationEngine({
    route: activeRoute,
    weather,
    mode: driveMode,
    active: isDriving,
    muted,
    onFinish: finishTrip,
  });

  useWakeLock(isDriving);

  const handleReportPothole = useCallback(
    async (severity = 'medium') => {
      if (!nav.position) return;
      const [lon, lat] = nav.position;
      try {
        const res = await api.reportPothole({
          lat,
          lon,
          severity,
          note: severity === 'high' ? 'Сильный удар (акселерометр)' : 'Отмечено водителем',
        });
        setPotholes((prev) => {
          const exists = prev.some((p) => p.id === res.pothole.id);
          return exists
            ? prev.map((p) => (p.id === res.pothole.id ? res.pothole : p))
            : [...prev, res.pothole];
        });
        setSessionPotholes((n) => n + 1);
        showToast('Яма сохранена в твою карту дорог');
      } catch {
        showToast('Не удалось сохранить точку ямы');
      }
    },
    [nav.position, showToast]
  );

  const { sensorStatus, requestPermissionAndEnable } = usePotholeSensor({
    enabled: isDriving,
    speedKmh: nav.speedKmh,
    onImpact: (sev) => handleReportPothole(sev),
  });

  const handleEnableSensor = async () => {
    const ok = await requestPermissionAndEnable();
    showToast(ok ? 'Датчик ям (акселерометр) активен' : 'Датчик движения недоступен');
  };

  const handleReportDps = useCallback(async () => {
    if (!nav.position) return;
    const [lon, lat] = nav.position;
    try {
      const res = await api.reportDps({ lat, lon });
      if (res.stats) setSpeedCamStats(res.stats);
      refreshLiveEvents();
      showToast('Экипаж ДПС добавлен в живую базу');
    } catch {
      showToast('Не удалось сохранить отметку ДПС');
    }
  }, [nav.position, refreshLiveEvents, showToast]);

  const handleSyncGreen = async () => {
    const targetSig = nav.glosa?.signal || nav.horizonEvents.find((e) => e.type === 'signal');
    if (!targetSig) {
      showToast('Впереди нет светофора в радиусе 500 м');
      return;
    }
    try {
      const res = await api.syncGlosa({
        id: targetSig.id,
        lat: targetSig.lat,
        lon: targetSig.lon,
        cycleSec: targetSig.cycleSec || 60,
        greenSec: targetSig.greenSec || 26,
        greenStartEpochSec: Math.floor(Date.now() / 1000),
      });
      setRoutes((prev) =>
        prev.map((r, idx) =>
          idx !== selectedIndex
            ? r
            : {
                ...r,
                events: r.events.map((ev) =>
                  ev.id === targetSig.id
                    ? {
                        ...ev,
                        learned: true,
                        greenStartEpochSec: res.signal.greenStartEpochSec,
                        label: 'Светофор (обучен)',
                      }
                    : ev
                ),
              }
        )
      );
      setSessionSignals((n) => n + 1);
      showToast('Фаза светофора синхронизирована — Зелёная волна активна');
    } catch {
      showToast('Ошибка синхронизации светофора');
    }
  };

  const handleStartDrive = (mode) => {
    setDriveMode(mode);
    setSessionPotholes(0);
    setSessionSignals(0);
    setTripSummary(null);
    setIsDriving(true);
  };

  const toggleTheme = () => setTheme((t) => (t === 'night' ? 'day' : 'night'));
  const totalDps = (speedCamStats?.dpsPosts || 0) + (speedCamStats?.liveDps || 0);
  const WeatherIcon = weather?.iceRisk ? Snowflake : weather?.precipitationMm > 0 ? CloudRain : Sun;

  return (
    <div className="app-shell" data-theme={theme}>
      <MapView
        routes={routes}
        selectedIndex={selectedIndex}
        isDriving={isDriving}
        position={nav.position}
        heading={nav.heading}
        speedKmh={nav.speedKmh}
        userLocation={userLocation}
        recenterSignal={recenterSignal}
        is3D={is3D}
        potholes={potholes}
        liveMarkers={liveMarkers}
        destination={to}
        onMapPickDestination={handleMapPickDestination}
        theme={theme}
      />

      {/* TOP FLOATING STATUS CAPSULE + RIGHT APPLE MAPS CONTROLS (Explore Mode) */}
      {!isDriving && (
        <>
          <div className="map-top-pills">
            <button className="glass top-live-pill" onClick={() => setSpeedCamOpen(true)}>
              <span className="live-dot" />
              <ShieldAlert size={14} style={{ color: 'var(--accent-dps)' }} />
              <span>ДПС LIVE · <b className="mono">{totalDps}</b></span>
            </button>

            {weather && (
              <div className={`glass top-live-pill ${weather.iceRisk ? 'warn' : ''}`}>
                <WeatherIcon size={14} />
                <span className="mono">{weather.tempC}°</span>
                <span>{weather.conditionLabel}</span>
              </div>
            )}
          </div>

          <div className="map-right-controls">
            <button
              className={`glass map-ctrl-btn ${gpsStatus === 'ready' ? 'gps-active' : ''}`}
              title="Моё местоположение"
              onClick={() => locateMe(true)}
            >
              <LocateFixed size={20} />
            </button>
            <button
              className={`glass map-ctrl-btn ${is3D ? 'gps-active' : ''}`}
              title="Переключить 2D / 3D"
              onClick={() => setIs3D((v) => !v)}
            >
              <Box size={19} />
            </button>
            <button
              className="glass map-ctrl-btn"
              title="День / Ночь"
              onClick={toggleTheme}
            >
              {theme === 'day' ? <Moon size={19} /> : <Sun size={19} />}
            </button>
          </div>

          <RoutePlanner
            from={from}
            to={to}
            setFrom={setFrom}
            setTo={setTo}
            gpsStatus={gpsStatus}
            onUseMyLocation={() => locateMe(true)}
            profile={profile}
            setProfile={setProfile}
            routes={routes}
            selectedIndex={selectedIndex}
            setSelectedIndex={setSelectedIndex}
            expanded={sheetExpanded}
            setExpanded={setSheetExpanded}
            loading={loading}
            error={error}
            onBuild={buildRoutes}
            onClearRoute={handleClearRoute}
            onStartDrive={handleStartDrive}
          />
        </>
      )}

      {isDriving && !mirrorOpen && (
        <CockpitHUD
          nav={nav}
          mode={driveMode}
          theme={theme}
          onToggleTheme={toggleTheme}
          muted={muted}
          setMuted={setMuted}
          sensorStatus={sensorStatus}
          onEnableSensor={handleEnableSensor}
          onOpenMirror={() => setMirrorOpen(true)}
          onReportPothole={() => handleReportPothole('medium')}
          onReportDps={handleReportDps}
          onSyncGreen={handleSyncGreen}
          onStop={finishTrip}
        />
      )}

      {isDriving && mirrorOpen && (
        <MirrorHUD nav={nav} onClose={() => setMirrorOpen(false)} />
      )}

      <SpeedCamModal
        open={speedCamOpen}
        stats={speedCamStats}
        onClose={() => setSpeedCamOpen(false)}
        onImported={(stats) => {
          setSpeedCamStats(stats);
          refreshLiveEvents();
          if (from && to) buildRoutes(from, to, profile);
        }}
      />

      <TripSummaryModal summary={tripSummary} onClose={() => setTripSummary(null)} />

      {toast && (
        <div
          className="glass"
          style={{
            position: 'fixed',
            top: 'max(66px, calc(var(--safe-top) + 48px))',
            left: '50%',
            transform: 'translateX(-50%)',
            padding: '10px 16px',
            borderRadius: 999,
            fontSize: 12,
            fontWeight: 600,
            zIndex: 80,
          }}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
