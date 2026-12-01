import React, { useEffect, useState } from 'react';
import {
  ShieldAlert,
  Upload,
  X,
  CheckCircle2,
  Radio,
  Plus,
  RefreshCw,
  Trash2,
  MessageSquare,
} from 'lucide-react';
import { api } from '../api/client.js';

const SAMPLE_CHAT_MESSAGES = `ДПС стоят на Ямашева у Парк Хауса в сторону Миллениума
Тренога на Оренбургском тракте возле РКБ
Экипаж работает на Мамадышском тракте`;

export default function SpeedCamModal({ open, stats, onClose, onImported }) {
  const [tab, setTab] = useState('channels'); // channels | paste | speedcam
  const [channelInput, setChannelInput] = useState('');
  const [tgStatus, setTgStatus] = useState(null);
  const [chatText, setChatText] = useState('');
  const [speedcamText, setSpeedcamText] = useState('');
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    api
      .getTelegramStatus()
      .then((d) => setTgStatus(d.telegram || null))
      .catch(() => {});
  }, [open]);

  if (!open) return null;

  const handleAddChannel = async () => {
    if (!channelInput.trim()) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      const res = await api.addTelegramChannel(channelInput);
      setTgStatus(res.telegram);
      setChannelInput('');
      setStatus(
        res.channel?.error
          ? `Добавлен, но: ${res.channel.error}`
          : `Канал @${res.channel.username} подключён! Найдено новых точек: ${res.added}`
      );
      onImported?.(res.stats);
    } catch (err) {
      setError(err.message || 'Не удалось подключить канал');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncAll = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await api.syncTelegramChannels();
      setTgStatus(res.telegram);
      setStatus(`Обновлено! Новых точек ДПС: ${res.totalAdded}`);
      onImported?.(res.stats);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleRemoveChannel = async (username) => {
    const res = await api.removeTelegramChannel(username);
    setTgStatus(res.telegram);
  };

  const handleIngestChat = async () => {
    if (!chatText.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.ingestChatMessages(chatText);
      setTgStatus(res.telegram || tgStatus);
      setStatus(`Добавлено живых точек на карту: ${res.added} из ${res.total}`);
      setChatText('');
      onImported?.(res.stats);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const content = await file.text();
    setSpeedcamText(content);
    setStatus(`Файл ${file.name} готов к загрузке`);
  };

  const handleImportSpeedCam = async () => {
    if (!speedcamText.trim()) return;
    setBusy(true);
    setError('');
    try {
      const res = await api.importSpeedCam(speedcamText, 'append');
      setStatus(`Загружено точек: ${res.imported}`);
      setSpeedcamText('');
      onImported?.(res.stats);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const channels = tgStatus?.channels || [];

  return (
    <div className="modal-backdrop">
      <div className="glass modal-card" style={{ width: 'min(520px, 100%)', maxHeight: '90vh', overflowY: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="brand-badge">
              <ShieldAlert size={18} />
            </div>
            <div>
              <div style={{ fontSize: 16, fontWeight: 700 }}>Живые ДПС и камеры · Татарстан</div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Автоматически читает открытые Telegram-каналы без ботов
              </div>
            </div>
          </div>
          <button className="glass icon-btn" style={{ width: 36, height: 36 }} onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="summary-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
          <div className="summary-tile">
            <div className="summary-tile-val mono">{stats?.cameras ?? 0}</div>
            <div className="summary-tile-lbl">Камер РТ</div>
          </div>
          <div className="summary-tile">
            <div className="summary-tile-val mono" style={{ color: 'var(--accent-dps)' }}>
              {stats?.dpsPosts ?? 0}
            </div>
            <div className="summary-tile-lbl">Постов ДПС</div>
          </div>
          <div className="summary-tile">
            <div className="summary-tile-val mono" style={{ color: 'var(--accent-amber)' }}>
              {stats?.liveDps ?? 0}
            </div>
            <div className="summary-tile-lbl">Живых сейчас</div>
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 6 }}>
          <button
            className={`chip-btn ${tab === 'channels' ? 'active-chip' : ''}`}
            style={{ justifyContent: 'center' }}
            onClick={() => setTab('channels')}
          >
            <Radio size={13} />
            Каналы (авто)
          </button>
          <button
            className={`chip-btn ${tab === 'paste' ? 'active-chip' : ''}`}
            style={{ justifyContent: 'center' }}
            onClick={() => setTab('paste')}
          >
            <MessageSquare size={13} />
            Из чата
          </button>
          <button
            className={`chip-btn ${tab === 'speedcam' ? 'active-chip' : ''}`}
            style={{ justifyContent: 'center' }}
            onClick={() => setTab('speedcam')}
          >
            <Upload size={13} />
            База камер
          </button>
        </div>

        {tab === 'channels' && (
          <>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', lineHeight: 1.5 }}>
              <b>Никаких ботов создавать не нужно.</b> Просто вставь ссылку или `@username` любого открытого Telegram-канала по ДПС/ДТП Казани и Татарстана — штурман сам будет проверять его каждые 2 минуты, находить улицы и ставить значки ДПС на карту.
            </div>

            <div style={{ display: 'flex', gap: 8 }}>
              <input
                className="speedcam-textarea"
                style={{ padding: '10px 12px' }}
                value={channelInput}
                onChange={(e) => setChannelInput(e.target.value)}
                placeholder="t.me/имя_канала или @username"
              />
              <button className="btn-primary" style={{ width: 'auto', padding: '0 16px' }} disabled={busy} onClick={handleAddChannel}>
                <Plus size={16} />
                Добавить
              </button>
            </div>

            {channels.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
                    Подключённые каналы ({channels.length})
                  </span>
                  <button className="chip-btn" disabled={busy} onClick={handleSyncAll}>
                    <RefreshCw size={12} className={busy ? 'spin' : ''} />
                    Обновить сейчас
                  </button>
                </div>
                {channels.map((ch) => (
                  <div
                    key={ch.username}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: 12,
                      background: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{ch.title || `@${ch.username}`}</div>
                      <div style={{ fontSize: 11, color: ch.error ? 'var(--accent-danger)' : 'var(--text-secondary)' }}>
                        {ch.error ? ch.error : `@${ch.username} · найдено точек: ${ch.postsFound || 0}`}
                      </div>
                    </div>
                    <button
                      className="chip-btn"
                      style={{ padding: '6px 8px' }}
                      onClick={() => handleRemoveChannel(ch.username)}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: 'var(--text-muted)', padding: '10px 12px', borderRadius: 12, background: 'var(--bg-elevated)' }}>
                Пока нет подключённых каналов. Вставь выше любой публичный канал (например, `t.me/...`), который ты читаешь в Telegram.
              </div>
            )}
          </>
        )}

        {tab === 'paste' && (
          <>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
              <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                Скопируй сообщения из закрытого ДПС-чата:
              </span>
              <button className="chip-btn" onClick={() => setChatText(SAMPLE_CHAT_MESSAGES)}>
                Тест по Казани
              </button>
            </div>
            <textarea
              className="speedcam-textarea"
              rows={4}
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
              placeholder="ДПС стоят на Ямашева у Парк Хауса&#10;Тренога на Оренбургском тракте"
            />
            <button className="btn-primary" disabled={busy} onClick={handleIngestChat}>
              Распознать и показать на карте
            </button>
          </>
        )}

        {tab === 'speedcam' && (
          <>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
              Загрузи файл базы камер Татарстана/РФ в формате <b>iGO / Navitel / SpeedCamOnline</b> (`.txt` / `.csv`):
            </div>
            <label className="btn-secondary" style={{ cursor: 'pointer', width: '100%' }}>
              <Upload size={15} />
              Выбрать файл базы (.txt / .csv)
              <input type="file" accept=".txt,.csv" style={{ display: 'none' }} onChange={handleFile} />
            </label>
            <textarea
              className="speedcam-textarea mono"
              rows={3}
              value={speedcamText}
              onChange={(e) => setSpeedcamText(e.target.value)}
              placeholder="1,49.1394,55.8058,1,60,2,25"
            />
            <button className="btn-primary" disabled={busy} onClick={handleImportSpeedCam}>
              Загрузить базу камер
            </button>
          </>
        )}

        {error && <div className="error-banner">{error}</div>}
        {status && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: 'var(--accent-wave)', fontWeight: 600 }}>
            <CheckCircle2 size={15} />
            <span>{status}</span>
          </div>
        )}
      </div>
    </div>
  );
}
