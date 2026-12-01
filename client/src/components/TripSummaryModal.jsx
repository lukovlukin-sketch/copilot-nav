import React from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';

export default function TripSummaryModal({ summary, onClose }) {
  if (!summary) return null;

  return (
    <div className="modal-backdrop">
      <div className="glass modal-card">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="brand-badge">
            <CheckCircle2 size={18} />
          </div>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700 }}>Поездка завершена</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              {summary.fromName} → {summary.toName}
            </div>
          </div>
        </div>

        <div className="summary-grid">
          <div className="summary-tile">
            <div className="summary-tile-val mono" style={{ color: 'var(--accent-wave)' }}>
              {summary.smoothnessScore}/100
            </div>
            <div className="summary-tile-lbl">Плавность (Driver Score)</div>
          </div>
          <div className="summary-tile">
            <div className="summary-tile-val mono">{summary.distanceKm} км</div>
            <div className="summary-tile-lbl">Пройдено</div>
          </div>
          <div className="summary-tile">
            <div className="summary-tile-val mono">{summary.coastingSaves}</div>
            <div className="summary-tile-lbl">Подсказок наката</div>
          </div>
          <div className="summary-tile">
            <div className="summary-tile-val mono">
              {summary.potholesFound} / {summary.signalsLearned}
            </div>
            <div className="summary-tile-lbl">Ям / Светофоров обучено</div>
          </div>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            fontSize: 12,
            color: 'var(--text-secondary)',
            padding: '8px 10px',
            borderRadius: 10,
            background: 'rgba(16,185,129,0.08)',
            border: '1px solid rgba(16,185,129,0.22)',
          }}
        >
          <ShieldCheck size={15} style={{ color: 'var(--accent-wave)', flexShrink: 0 }} />
          <span>Данные сохранены в твою локальную базу — в следующий раз штурман будет ещё точнее.</span>
        </div>

        <button className="btn-primary" onClick={onClose}>
          К планировщику маршрута
        </button>
      </div>
    </div>
  );
}
