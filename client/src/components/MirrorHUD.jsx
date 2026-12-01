import React from 'react';
import { ArrowUp, CornerUpLeft, CornerUpRight, RotateCcw } from 'lucide-react';

function MirrorArrow({ modifier }) {
  if (!modifier) return <ArrowUp size={44} />;
  if (modifier.includes('left')) return <CornerUpLeft size={44} />;
  if (modifier.includes('right')) return <CornerUpRight size={44} />;
  if (modifier === 'uturn') return <RotateCcw size={44} />;
  return <ArrowUp size={44} />;
}

export default function MirrorHUD({ nav, onClose }) {
  const { speedKmh, speedLimitKmh, nextManeuver, glosa, advisory } = nav;
  const isOver = speedKmh > speedLimitKmh + 12;

  return (
    <div className="mirror-hud">
      <div className="mirror-content">
        {nextManeuver && (
          <div className="mirror-maneuver">
            <MirrorArrow modifier={nextManeuver.modifier} />
            <span className="mono">
              {nextManeuver.distToM >= 1000
                ? `${(nextManeuver.distToM / 1000).toFixed(1)} км`
                : `${Math.max(10, Math.round(nextManeuver.distToM / 10) * 10)} м`}
            </span>
          </div>
        )}

        <div className={`mirror-speed mono ${isOver ? 'over' : ''}`}>{speedKmh}</div>

        {glosa?.status === 'wave' && (
          <div className="mirror-alert mono" style={{ color: '#10b981' }}>
            ВОЛНА {glosa.minKmh}–{glosa.maxKmh}
          </div>
        )}

        {advisory && advisory.kind !== 'wave' && (
          <div className="mirror-alert">{advisory.text}</div>
        )}
      </div>

      <button className="mirror-exit" onClick={onClose}>
        Выйти из зеркального HUD
      </button>
    </div>
  );
}
