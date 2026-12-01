import React, { useEffect, useState } from 'react';
import {
  Navigation,
  ShieldCheck,
  Car,
  Leaf,
  Moon,
  Play,
  TrafficCone,
  Camera,
  CornerUpLeft,
  AlertTriangle,
  Loader2,
  ShieldAlert,
  Search,
  ChevronDown,
  LocateFixed,
  X,
} from 'lucide-react';
import { api } from '../api/client.js';

const PRESETS = [
  {
    label: 'ТЦ Мега',
    to: { shortName: 'ТЦ Мега, Казань', lat: 55.7811, lon: 49.2134 },
  },
  {
    label: 'Парк Хаус',
    to: { shortName: 'Парк Хаус, Казань', lat: 55.8294, lon: 49.1177 },
  },
  {
    label: 'Аэропорт',
    to: { shortName: 'Аэропорт Казань', lat: 55.6085, lon: 49.2886 },
  },
  {
    label: 'Иннополис',
    to: { shortName: 'Иннополис', lat: 55.7522, lon: 48.7446 },
  },
];

const PROFILES = [
  { id: 'calm', title: 'Спокойный', Icon: ShieldCheck },
  { id: 'suspension', title: 'Подвеска', Icon: Car },
  { id: 'eco', title: 'Волна', Icon: Leaf },
  { id: 'night', title: 'Ночь', Icon: Moon },
];

export default function RoutePlanner({
  from,
  to,
  setFrom,
  setTo,
  gpsStatus,
  onUseMyLocation,
  profile,
  setProfile,
  routes,
  selectedIndex,
  setSelectedIndex,
  expanded,
  setExpanded,
  loading,
  error,
  onBuild,
  onClearRoute,
  onStartDrive,
}) {
  const [fromQuery, setFromQuery] = useState(from?.shortName || '');
  const [toQuery, setToQuery] = useState(to?.shortName || '');
  const [fromSuggestions, setFromSuggestions] = useState([]);
  const [toSuggestions, setToSuggestions] = useState([]);

  useEffect(() => {
    setFromQuery(from?.shortName || '');
  }, [from]);

  useEffect(() => {
    setToQuery(to?.shortName || '');
  }, [to]);

  useEffect(() => {
    if (!expanded || fromQuery.length < 3 || fromQuery === from?.shortName) {
      setFromSuggestions([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const data = await api.geocode(fromQuery);
        setFromSuggestions(data.results || []);
      } catch {
        setFromSuggestions([]);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [fromQuery, from, expanded]);

  useEffect(() => {
    if (!expanded || toQuery.length < 3 || toQuery === to?.shortName) {
      setToSuggestions([]);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const data = await api.geocode(toQuery);
        setToSuggestions(data.results || []);
      } catch {
        setToSuggestions([]);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [toQuery, to, expanded]);

  const applyQuickDest = (dest) => {
    setTo(dest);
    setExpanded(true);
    if (from) onBuild(from, dest, profile);
  };

  const handleProfileChange = (nextProfile) => {
    setProfile(nextProfile);
    if (from && to) onBuild(from, to, nextProfile);
  };

  // ==================== COMPACT FLOATING BAR (80% MAP OPEN!) ====================
  if (!expanded) {
    return (
      <div className="planner-compact-wrap">
        <div className="glass planner-compact">
          <div className="sheet-grabber" onClick={() => setExpanded(true)} />

          <button className="where-trigger" onClick={() => setExpanded(true)}>
            <Search size={18} style={{ color: 'var(--accent-route)' }} />
            <span>{to?.shortName ? `Маршрут: ${to.shortName}` : 'Куда едем? Или нажми на карту'}</span>
          </button>

          <div className="presets-row">
            {PRESETS.map((p) => (
              <button key={p.label} className="chip-btn" onClick={() => applyQuickDest(p.to)}>
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    );
  }

  // ==================== EXPANDED APPLE MAPS ROUTE SHEET ====================
  return (
    <div className="planner-overlay">
      <div className="glass planner-card">
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 16, fontWeight: 800, letterSpacing: '-0.02em' }}>Маршрут</span>
            {gpsStatus === 'ready' && (
              <span className="rec-tag">GPS активен</span>
            )}
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            {routes.length > 0 && (
              <button className="chip-btn" style={{ padding: '6px 8px' }} title="Сбросить маршрут" onClick={onClearRoute}>
                <X size={14} />
              </button>
            )}
            <button
              className="chip-btn"
              style={{ padding: '6px 9px' }}
              title="Свернуть к карте"
              onClick={() => setExpanded(false)}
            >
              <ChevronDown size={15} />
              Карта
            </button>
          </div>
        </div>

        {/* Grouped Search Box */}
        <div className="search-group">
          <div className="input-wrap">
            <div className="input-box">
              <span className="input-dot from" />
              <input
                className="input-field"
                value={fromQuery}
                onChange={(e) => setFromQuery(e.target.value)}
                placeholder="Откуда"
              />
              <button
                className="chip-btn"
                style={{ padding: '4px 8px', fontSize: 11 }}
                title="Определить моё местоположение"
                onClick={onUseMyLocation}
              >
                <LocateFixed size={12} />
                Я здесь
              </button>
            </div>
            {fromSuggestions.length > 0 && (
              <div className="suggest-list">
                {fromSuggestions.map((item, i) => (
                  <button
                    key={i}
                    className="suggest-item"
                    onClick={() => {
                      setFrom(item);
                      setFromSuggestions([]);
                      if (to) onBuild(item, to, profile);
                    }}
                  >
                    <span>{item.shortName}</span>
                    <span className="suggest-sub">{item.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="input-divider" />

          <div className="input-wrap">
            <div className="input-box">
              <span className="input-dot to" />
              <input
                className="input-field"
                value={toQuery}
                onChange={(e) => setToQuery(e.target.value)}
                placeholder="Куда едем (или тапни на карту)"
                autoFocus={!to}
              />
            </div>
            {toSuggestions.length > 0 && (
              <div className="suggest-list">
                {toSuggestions.map((item, i) => (
                  <button
                    key={i}
                    className="suggest-item"
                    onClick={() => {
                      setTo(item);
                      setToSuggestions([]);
                      if (from) onBuild(from, item, profile);
                    }}
                  >
                    <span>{item.shortName}</span>
                    <span className="suggest-sub">{item.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Quick Destination Chips */}
        <div className="presets-row">
          {PRESETS.map((p) => (
            <button key={p.label} className="chip-btn" onClick={() => applyQuickDest(p.to)}>
              {p.label}
            </button>
          ))}
        </div>

        {/* Driving Profile */}
        <div className="profiles-grid">
          {PROFILES.map(({ id, title, Icon }) => (
            <button
              key={id}
              className={`profile-btn ${profile === id ? 'active' : ''}`}
              onClick={() => handleProfileChange(id)}
            >
              <Icon size={16} />
              <span className="profile-title">{title}</span>
            </button>
          ))}
        </div>

        {loading && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, padding: 12, fontSize: 13, color: 'var(--text-secondary)' }}>
            <Loader2 size={16} className="spin" />
            <span>Прокладываем лучший маршрут...</span>
          </div>
        )}

        {error && <div className="error-banner">{error}</div>}

        {!loading && routes.length > 0 && (
          <>
            <div className="routes-list">
              {routes.map((r, idx) => {
                const scoreClass = r.comfortScore >= 78 ? '' : r.comfortScore >= 60 ? 'mid' : 'low';
                return (
                  <div
                    key={r.index}
                    className={`route-card ${selectedIndex === idx ? 'selected' : ''}`}
                    onClick={() => setSelectedIndex(idx)}
                  >
                    <div className="route-top">
                      <div>
                        <div style={{ display: 'flex', alignItems: 'baseline' }}>
                          <span className="route-eta mono">{r.durationMin} мин</span>
                          <span className="route-dist-inline mono">{r.distanceKm} км</span>
                        </div>
                        <div className="route-label-row">
                          <span>{r.name}</span>
                          {r.recommended && <span className="rec-tag">Лучший</span>}
                        </div>
                      </div>
                      <div className="score-ring">
                        <div className={`score-val mono ${scoreClass}`}>{r.comfortScore}</div>
                        <div className="score-lbl">комфорт</div>
                      </div>
                    </div>

                    <div className="telemetry-row">
                      <span className="tele-pill">
                        <TrafficCone size={11} />
                        {r.telemetry.signalsCount} светов.
                      </span>
                      <span className="tele-pill">
                        <CornerUpLeft size={11} />
                        {r.telemetry.leftTurnsCount} лев.
                      </span>
                      {r.telemetry.camerasCount > 0 && (
                        <span className="tele-pill">
                          <Camera size={11} />
                          {r.telemetry.camerasCount} камер
                        </span>
                      )}
                      {r.telemetry.dpsCount > 0 && (
                        <span className="tele-pill dps">
                          <ShieldAlert size={11} />
                          {r.telemetry.dpsCount} ДПС
                        </span>
                      )}
                      {r.telemetry.potholesCount > 0 && (
                        <span className="tele-pill warn">
                          <AlertTriangle size={11} />
                          {r.telemetry.potholesCount} ям
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="drive-actions">
              <button className="btn-primary" onClick={() => onStartDrive('gps')}>
                <Navigation size={16} />
                Поехали
              </button>
              <button className="btn-secondary" onClick={() => onStartDrive('sim')}>
                <Play size={15} />
                Демо-поездка
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
