import React from 'react';
import {
  ArrowUp,
  CornerUpLeft,
  CornerUpRight,
  RotateCcw,
  Volume2,
  VolumeX,
  FlipHorizontal2,
  X,
  AlertTriangle,
  Camera,
  TrafficCone,
  Activity,
  Gauge,
  Play,
  Pause,
  FastForward,
  Radio,
  ShieldAlert,
  Sun,
  Moon,
} from 'lucide-react';
import ArcSpeedometer from './ArcSpeedometer.jsx';

function ManeuverIcon({ modifier, size = 28 }) {
  if (!modifier) return <ArrowUp size={size} />;
  if (modifier.includes('left')) return <CornerUpLeft size={size} />;
  if (modifier.includes('right')) return <CornerUpRight size={size} />;
  if (modifier === 'uturn') return <RotateCcw size={size} />;
  return <ArrowUp size={size} />;
}

function formatDist(m) {
  if (m >= 1000) return `${(m / 1000).toFixed(1)} км`;
  return `${Math.max(10, Math.round(m / 10) * 10)} м`;
}

export default function CockpitHUD({
  nav,
  mode,
  theme,
  onToggleTheme,
  muted,
  setMuted,
  sensorStatus,
  onEnableSensor,
  onOpenMirror,
  onReportPothole,
  onReportDps,
  onSyncGreen,
  onStop,
}) {
  const {
    speedKmh,
    speedLimitKmh,
    nextManeuver,
    horizonEvents,
    glosa,
    advisory,
    nextCurveSafeSpeed,
    remainingM,
    remainingMin,
    simPlaying,
    setSimPlaying,
    simSpeedFactor,
    setSimSpeedFactor,
  } = nav;

  return (
    <div className="cockpit-layer">
      {/* TOP BAR */}
      <div className="cockpit-top">
        <div className="glass maneuver-capsule">
          <div className="maneuver-icon-box">
            <ManeuverIcon modifier={nextManeuver?.modifier} />
          </div>
          <div style={{ minWidth: 0 }}>
            <div className="maneuver-dist mono">
              {nextManeuver ? formatDist(nextManeuver.distToM) : '—'}
            </div>
            <div className="maneuver-text">
              {nextManeuver?.instruction || 'Следуйте по маршруту'}
            </div>
            {nextManeuver?.lanes?.length > 0 && (
              <div className="lanes-bar">
                {nextManeuver.lanes.map((lane, idx) => (
                  <div key={idx} className={`lane-slot ${lane.valid ? 'valid' : ''}`}>
                    <ManeuverIcon modifier={lane.indications?.[0]} size={13} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="top-controls">
          <button
            className="glass icon-btn"
            title={theme === 'night' ? 'Дневная тема (Титан)' : 'Ночная тема (OLED)'}
            onClick={onToggleTheme}
          >
            {theme === 'night' ? <Sun size={18} /> : <Moon size={18} />}
          </button>
          <button
            className="glass icon-btn"
            title="Зеркальный HUD на лобовое стекло"
            onClick={onOpenMirror}
          >
            <FlipHorizontal2 size={19} />
          </button>
          <button
            className={`glass icon-btn ${!muted ? 'active' : ''}`}
            title={muted ? 'Включить голос' : 'Выключить голос'}
            onClick={() => setMuted(!muted)}
          >
            {muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
          </button>
          <button
            className={`glass icon-btn ${sensorStatus === 'active' ? 'active' : ''}`}
            title="Датчик ям (акселерометр)"
            onClick={onEnableSensor}
          >
            <Activity size={19} />
          </button>
          <button className="glass icon-btn danger" title="Завершить поездку" onClick={onStop}>
            <X size={19} />
          </button>
        </div>
      </div>

      {/* PREDICTIVE 500M HORIZON RAIL */}
      {horizonEvents.length > 0 && (
        <div className="horizon-rail">
          {horizonEvents.map((ev) => {
            const Icon =
              ev.type === 'dps'
                ? ShieldAlert
                : ev.type === 'camera'
                  ? Camera
                  : ev.type === 'pothole' || ev.type === 'bump'
                    ? AlertTriangle
                    : ev.type === 'curve'
                      ? Gauge
                      : TrafficCone;
            return (
              <div key={ev.id} className="glass horizon-item">
                <div className={`horizon-icon ${ev.type}`}>
                  <Icon size={16} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="horizon-label">{ev.label}</div>
                  {ev.type === 'signal' && (
                    <div className="horizon-sub">
                      {ev.learned ? 'Цикл обучен' : 'Нажми «Зелёный» для синхр.'}
                    </div>
                  )}
                </div>
                <div className="horizon-dist mono">{formatDist(ev.distToM)}</div>
              </div>
            );
          })}
        </div>
      )}

      {/* BOTTOM INSTRUMENT CLUSTER */}
      <div className="cockpit-bottom">
        {advisory && (
          <div className={`advisory-banner ${advisory.kind}`}>
            {advisory.kind === 'dps' ? (
              <ShieldAlert size={16} />
            ) : advisory.kind === 'warn' ? (
              <AlertTriangle size={15} />
            ) : (
              <Gauge size={15} />
            )}
            <span>{advisory.text}</span>
          </div>
        )}

        {mode === 'sim' && (
          <div className="glass sim-bar">
            <span style={{ fontSize: 11, color: 'var(--text-secondary)', fontWeight: 600 }}>
              СИМУЛЯТОР
            </span>
            <button
              className="btn-secondary"
              style={{ padding: '6px 10px' }}
              onClick={() => setSimPlaying(!simPlaying)}
            >
              {simPlaying ? <Pause size={14} /> : <Play size={14} />}
              {simPlaying ? 'Пауза' : 'Старт'}
            </button>
            <button
              className="btn-secondary mono"
              style={{ padding: '6px 10px' }}
              onClick={() => setSimSpeedFactor(simSpeedFactor === 1 ? 2 : simSpeedFactor === 2 ? 4 : 1)}
            >
              <FastForward size={14} />
              {simSpeedFactor}x
            </button>
          </div>
        )}

        <div className="glass cluster-bar">
          <div className="speed-cluster">
            <ArcSpeedometer
              speedKmh={speedKmh}
              speedLimitKmh={speedLimitKmh}
              glosa={glosa}
              curveSafeSpeed={nextCurveSafeSpeed}
            />
            <div className="limit-sign mono">{speedLimitKmh}</div>

            {glosa?.status === 'wave' && (
              <div className="glosa-pill">
                <span className="glosa-title">Зелёная волна</span>
                <span className="glosa-speed mono">
                  {glosa.minKmh}–{glosa.maxKmh} км/ч
                </span>
              </div>
            )}
          </div>

          <div className="trip-metrics">
            <div className="metric-col">
              <span className="metric-val mono">{remainingMin} мин</span>
              <span className="metric-lbl">Осталось</span>
            </div>
            <div className="metric-col">
              <span className="metric-val mono">{formatDist(remainingM)}</span>
              <span className="metric-lbl">Дистанция</span>
            </div>
          </div>

          <div className="quick-actions">
            <button
              className="btn-secondary"
              title="Отметить экипаж ДПС в этой точке"
              onClick={onReportDps}
            >
              <ShieldAlert size={14} style={{ color: '#60a5fa' }} />
              ДПС
            </button>
            <button
              className="btn-secondary"
              title="Зафиксировать яму в этой точке"
              onClick={onReportPothole}
            >
              <AlertTriangle size={14} style={{ color: '#f59e0b' }} />
              Яма
            </button>
            <button
              className="btn-secondary"
              title="Синхронизировать фазу ближайшего светофора"
              onClick={onSyncGreen}
            >
              <Radio size={14} style={{ color: '#10b981' }} />
              Зелёный
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
