import React from 'react';

const MAX_SPEED = 140;
const START_ANGLE = 135; // degrees
const SWEEP_ANGLE = 270; // degrees

function polarToCartesian(cx, cy, r, angleDeg) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx, cy, r, startDeg, endDeg) {
  const start = polarToCartesian(cx, cy, r, endDeg);
  const end = polarToCartesian(cx, cy, r, startDeg);
  const largeArc = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`;
}

function speedToAngle(kmh) {
  const clamped = Math.max(0, Math.min(MAX_SPEED, kmh));
  return START_ANGLE + (clamped / MAX_SPEED) * SWEEP_ANGLE;
}

export default function ArcSpeedometer({ speedKmh, speedLimitKmh, glosa, curveSafeSpeed }) {
  const cx = 64;
  const cy = 64;
  const r = 52;

  const isOver = speedKmh > speedLimitKmh + 12;
  const isInWave =
    glosa?.status === 'wave' && speedKmh >= glosa.minKmh - 2 && speedKmh <= glosa.maxKmh + 2;

  const trackPath = describeArc(cx, cy, r, START_ANGLE, START_ANGLE + SWEEP_ANGLE);
  const speedEnd = speedToAngle(Math.max(2, speedKmh));
  const speedPath = describeArc(cx, cy, r, START_ANGLE, speedEnd);

  const wavePath =
    glosa?.status === 'wave'
      ? describeArc(cx, cy, r, speedToAngle(glosa.minKmh), speedToAngle(glosa.maxKmh))
      : null;

  const limitPos = polarToCartesian(cx, cy, r, speedToAngle(speedLimitKmh));
  const curvePos = curveSafeSpeed ? polarToCartesian(cx, cy, r, speedToAngle(curveSafeSpeed)) : null;

  const activeColor = isOver ? '#ef4444' : isInWave ? '#10b981' : '#38bdf8';

  return (
    <div className="arc-speedo" aria-label={`Скорость ${speedKmh} км/ч`}>
      <svg width="128" height="128" viewBox="0 0 128 128">
        {/* Background track */}
        <path
          d={trackPath}
          fill="none"
          stroke="var(--arc-track)"
          strokeWidth="8"
          strokeLinecap="round"
        />

        {/* GLOSA Green Wave corridor arc */}
        {wavePath && (
          <path
            d={wavePath}
            fill="none"
            stroke="#10b981"
            strokeWidth="12"
            strokeOpacity="0.34"
            strokeLinecap="round"
          />
        )}

        {/* Active speed arc */}
        <path
          d={speedPath}
          fill="none"
          stroke={activeColor}
          strokeWidth="8"
          strokeLinecap="round"
          style={{ transition: 'stroke 180ms ease' }}
        />

        {/* Speed limit tick */}
        <circle cx={limitPos.x} cy={limitPos.y} r="3.5" fill="#ef4444" stroke="#05070b" strokeWidth="1.5" />

        {/* Safe curve speed tick */}
        {curvePos && (
          <circle cx={curvePos.x} cy={curvePos.y} r="4" fill="#f59e0b" stroke="#05070b" strokeWidth="1.5" />
        )}
      </svg>

      <div className="arc-center">
        <span className={`arc-num mono ${isOver ? 'over' : isInWave ? 'wave' : ''}`}>
          {speedKmh}
        </span>
        <span className="arc-unit">км/ч</span>
      </div>
    </div>
  );
}
