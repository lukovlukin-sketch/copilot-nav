import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getAllSpeedCamEntries, reportLiveDps } from './speedcam.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const CHANNELS_FILE = path.join(__dirname, '..', 'data', 'telegram_channels.json');

// Проверенные открытые Telegram-каналы Казани, Набережных Челнов и Татарстана (работают без ботов)
const DEFAULT_TATARSTAN_CHANNELS = [
  { username: 'trassa_m7russia', title: 'Трасса М-7 / М-12 (РТ)' },
  { username: 'kazan_chp116', title: 'Казань ЧП / ДТП 116' },
  { username: 'chelny_chp', title: 'Челны ЧП / Дороги' },
  { username: 'kzn_chp', title: 'Казань ЧП' },
  { username: 'inkazanischa', title: 'Inkazan (Казань)' },
  { username: 'tatarstan_da', title: 'Татарстан оперативно' },
];

// Расширенный словарь улиц, развязок и трасс Татарстана
const TATARSTAN_LANDMARKS = [
  { keys: ['парк хаус', 'паркхаус', 'ямашева'], lat: 55.8294, lon: 49.1177, place: 'пр. Ямашева / Парк Хаус' },
  { keys: ['мега', 'победы мега', 'проспект победы', 'пр. победы'], lat: 55.7811, lon: 49.2134, place: 'пр. Победы / Мега' },
  { keys: ['тандем', 'ибрагимова'], lat: 55.8213, lon: 49.0928, place: 'ТЦ Тандем / пр. Ибрагимова' },
  { keys: ['миллениум', 'мост миллениум'], lat: 55.8058, lon: 49.1394, place: 'Мост Миллениум' },
  { keys: ['малиновка', 'кпм малиновка'], lat: 55.8475, lon: 48.7242, place: 'КПМ Малиновка (М-7)' },
  { keys: ['ркб', 'оренбургский тракт'], lat: 55.7367, lon: 49.1932, place: 'Оренбургский тракт / РКБ' },
  { keys: ['мамадышский тракт', 'мамадышский'], lat: 55.7995, lon: 49.2475, place: 'Мамадышский тракт' },
  { keys: ['горьковское шоссе', 'горьковское'], lat: 55.8342, lon: 49.0172, place: 'Горьковское шоссе' },
  { keys: ['вознесенский тракт', 'вознесенский'], lat: 55.7745, lon: 49.2085, place: 'Вознесенский тракт' },
  { keys: ['сибтракт', 'сибирский тракт'], lat: 55.8145, lon: 49.1852, place: 'Сибирский тракт' },
  { keys: ['южка', 'южная трасса'], lat: 55.7585, lon: 49.2175, place: 'Южная трасса (пр. Победы)' },
  { keys: ['иннополис', 'верхний услон'], lat: 55.7522, lon: 48.7446, place: 'Иннополис / М-7' },
  { keys: ['аэропорт казань', 'в сторону аэропорта', 'аэропорт'], lat: 55.6085, lon: 49.2886, place: 'Трасса на Аэропорт Казань' },
  { keys: ['квартал', 'чистопольская'], lat: 55.8168, lon: 49.1282, place: 'ул. Чистопольская (Квартал)' },
  { keys: ['кремлевская дамба', 'кремлёвская дамба', 'дамба'], lat: 55.8045, lon: 49.0985, place: 'Кремлёвская дамба' },
  { keys: ['вишневского'], lat: 55.7885, lon: 49.1465, place: 'ул. Вишневского' },
  { keys: ['ершова', 'николая ершова'], lat: 55.7962, lon: 49.1628, place: 'ул. Ершова' },
  { keys: ['павлюхина'], lat: 55.7725, lon: 49.1412, place: 'ул. Павлюхина' },
  { keys: ['декабристов'], lat: 55.8225, lon: 49.0852, place: 'ул. Декабристов' },
  { keys: ['восстания'], lat: 55.8335, lon: 49.0745, place: 'ул. Восстания' },
  { keys: ['фучика', 'юлиуса фучика'], lat: 55.7568, lon: 49.2255, place: 'ул. Фучика' },
  { keys: ['зорге', 'рихарда зорге'], lat: 55.7555, lon: 49.2055, place: 'ул. Зорге' },
  { keys: ['танковая', 'танковое кольцо'], lat: 55.7575, lon: 49.1672, place: 'Танковое кольцо' },
  { keys: ['сахарова', 'азино', 'глушко'], lat: 55.7862, lon: 49.2345, place: 'Азино / ул. Сахарова' },
  { keys: ['компрессорный', 'арбузова'], lat: 55.8195, lon: 49.1895, place: 'Компрессорный / Арбузова' },
  { keys: ['дербышки'], lat: 55.8624, lon: 49.2355, place: 'Дербышки' },
  { keys: ['тэцевская', 'авиастрой'], lat: 55.8545, lon: 49.0815, place: 'Авиастрой / Тэцевская' },
  { keys: ['м-7', 'м7', 'трасса м7', 'трасса м-7'], lat: 55.8695, lon: 49.1245, place: 'Трасса М-7 (обход Казани)' },
  { keys: ['м-12', 'м12', 'трасса м12'], lat: 55.5612, lon: 49.1725, place: 'Трасса М-12 (Татарстан)' },
  { keys: ['челны', 'набережные челны', 'набережночелнинский', 'сююмбике'], lat: 55.7436, lon: 52.3958, place: 'Набережные Челны' },
  { keys: ['нижнекамск'], lat: 55.6366, lon: 51.8245, place: 'Нижнекамск' },
  { keys: ['альметьевск'], lat: 54.9014, lon: 52.2971, place: 'Альметьевск' },
  { keys: ['елабуга', 'оэз алабуга'], lat: 55.7569, lon: 52.0622, place: 'Елабуга (М-7)' },
  { keys: ['зеленодольск'], lat: 55.8508, lon: 48.5186, place: 'Зеленодольск' },
  { keys: ['высокая гора', 'высокогорский'], lat: 55.9154, lon: 49.3016, place: 'Высокая Гора' },
  { keys: ['лаишево', 'лаишевский'], lat: 55.4052, lon: 49.5522, place: 'Лаишевский р-н' },
  { keys: ['пестрецы', 'пестречинский'], lat: 55.7545, lon: 49.6552, place: 'Пестрецы (М-7)' },
  { keys: ['чистополь'], lat: 55.3645, lon: 50.6425, place: 'Чистополь' },
];

const DPS_KEYWORDS = /(дпс|гаи|гибдд|экипаж|стоят|работают|машинка|тренога|тринога|засада|пост|тормозят|проверка|рейд|дтп|авари|перекрыт|пробк|затор|камер)/i;
const CLEAR_KEYWORDS = /(чисто|уехали|снялись|пусто|нет никого)/i;

let publicChannels = [];
let channelTimer = null;
let seenPostHashes = new Set();

let botToken = process.env.TELEGRAM_BOT_TOKEN || '';
let pollingTimer = null;
let lastUpdateId = 0;

let botStatus = {
  connected: false,
  botUsername: null,
  lastPollAt: null,
  lastChannelSyncAt: null,
  processedCount: 0,
  lastError: null,
  recentMessages: [],
};

function loadChannels() {
  if (fs.existsSync(CHANNELS_FILE)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(CHANNELS_FILE, 'utf-8'));
      if (Array.isArray(parsed) && parsed.length > 0) {
        publicChannels = parsed;
        return;
      }
    } catch {
      // fall through to defaults
    }
  }
  publicChannels = DEFAULT_TATARSTAN_CHANNELS.map((c) => ({
    ...c,
    lastSyncAt: null,
    postsFound: 0,
    error: null,
  }));
  saveChannels();
}

function saveChannels() {
  const dir = path.dirname(CHANNELS_FILE);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(CHANNELS_FILE, JSON.stringify(publicChannels, null, 2), 'utf-8');
}

function normalizeChannelName(input) {
  return String(input || '')
    .trim()
    .replace(/^https?:\/\/(t\.me|telegram\.me)\/(s\/)?/i, '')
    .replace(/^@/, '')
    .replace(/\/.*$/, '')
    .replace(/[^a-zA-Z0-9_]/g, '');
}

function stripHtml(html) {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/\s+/g, ' ')
    .trim();
}

async function geocodeInTatarstan(text) {
  const cleaned = text
    .replace(/(дпс|гаи|гибдд|экипаж|стоят|работают|машинка|тренога|тринога|засада|пост|тормозят|дтп|авария|в сторону|напротив|возле|около|у )/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);

  if (cleaned.length < 4) return null;

  const url =
    `https://nominatim.openstreetmap.org/search?format=json&accept-language=ru&limit=1` +
    `&viewbox=47.2,56.7,54.3,53.9&bounded=1&q=${encodeURIComponent(`${cleaned}, Татарстан`)}`;

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(url, {
      headers: { 'User-Agent': 'CoPilotNav/1.0 (tatarstan-dps)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const list = await res.json();
    if (!list.length) return null;
    return {
      lat: parseFloat(list[0].lat),
      lon: parseFloat(list[0].lon),
      place: (list[0].display_name || cleaned).split(',').slice(0, 2).join(', '),
    };
  } catch {
    return null;
  }
}

export async function parseAndIngestChatMessage({
  text = '',
  location = null,
  source = 'Telegram',
  postTimeMs = Date.now(),
}) {
  const raw = String(text || '').trim();
  if (!raw && !location) return { skipped: true, reason: 'Пустое сообщение' };

  if (CLEAR_KEYWORDS.test(raw) && !location) {
    return { skipped: true, reason: 'Сообщение «чисто»' };
  }

  let lat = location?.latitude ?? null;
  let lon = location?.longitude ?? null;
  let place = '';

  if (lat == null || lon == null) {
    const coordMatch = raw.match(/(5[3-6]\.\d{3,6})[\s,;]+(4[7-9]|5[0-4])\.\d{3,6}/);
    if (coordMatch) {
      const pair = coordMatch[0].split(/[\s,;]+/).map(parseFloat);
      lat = pair[0];
      lon = pair[1];
      place = 'Координаты из канала';
    }
  }

  if (lat == null || lon == null) {
    const lower = raw.toLowerCase();
    const hit = TATARSTAN_LANDMARKS.find((lm) => lm.keys.some((k) => lower.includes(k)));
    if (hit) {
      lat = hit.lat;
      lon = hit.lon;
      place = hit.place;
    }
  }

  if ((lat == null || lon == null) && source === 'manual') {
    const geo = await geocodeInTatarstan(raw);
    if (geo) {
      lat = geo.lat;
      lon = geo.lon;
      place = geo.place;
    }
  }

  if (lat == null || lon == null) {
    return { skipped: true, reason: 'Нет привязки к месту в Татарстане' };
  }

  const isTripod = /(тренога|тринога)/i.test(raw);
  const isDtp = /(дтп|авари|столкновен|перекрыт)/i.test(raw) && !/(дпс|гаи|экипаж|тренога|рейд)/i.test(raw);
  const kind = isDtp ? 'dtp' : 'dps';
  const label = isTripod
    ? `Тренога · ${place}`
    : isDtp
      ? `ДТП / Затор · ${place}`
      : `ДПС · ${place}`;

  const dps = reportLiveDps({
    lat,
    lon,
    note: label,
  });

  botStatus.processedCount++;
  const entry = {
    id: dps.id,
    lat,
    lon,
    kind,
    label,
    text: raw.slice(0, 200) || 'Геоточка из Telegram',
    place: place || `${lat.toFixed(4)}, ${lon.toFixed(4)}`,
    source,
    at: postTimeMs || Date.now(),
  };
  botStatus.recentMessages = [
    entry,
    ...botStatus.recentMessages.filter((m) => m.id !== dps.id),
  ].slice(0, 30);

  return { added: true, dps, place, entry };
}

// ==================== ZERO-BOT PUBLIC TELEGRAM CHANNEL SYNC ====================
export async function syncPublicChannel(channelObj) {
  const username = channelObj.username;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const res = await fetch(`https://t.me/s/${encodeURIComponent(username)}`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CoPilotNav/1.0)' },
      signal: controller.signal,
    });
    clearTimeout(timer);

    if (!res.ok) {
      channelObj.error = `HTTP ${res.status}`;
      return 0;
    }
    const html = await res.text();
    if (!html.includes('tgme_widget_message')) {
      channelObj.error = 'Закрытый чат (нет веб-ленты)';
      return 0;
    }

    const titleMatch = html.match(/<div class="tgme_channel_info_header_title"[^>]*>([\s\S]*?)<\/div>/i);
    if (titleMatch) channelObj.title = stripHtml(titleMatch[1]);

    // Split by message blocks to pair text with its datetime
    const blocks = html.split('tgme_widget_message_wrap').slice(-18);
    let addedCount = 0;

    for (const block of blocks) {
      const textMatch = block.match(/<div class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/i);
      if (!textMatch) continue;
      const msgText = stripHtml(textMatch[1]);
      if (!DPS_KEYWORDS.test(msgText)) continue;

      const timeMatch = block.match(/datetime="([^"]+)"/i);
      const postTimeMs = timeMatch ? Date.parse(timeMatch[1]) || Date.now() : Date.now();

      const hash = `${username}:${msgText.slice(0, 90)}`;
      if (seenPostHashes.has(hash)) continue;
      seenPostHashes.add(hash);

      const r = await parseAndIngestChatMessage({
        text: msgText,
        source: `@${username}`,
        postTimeMs,
      });
      if (r.added) addedCount++;
    }

    channelObj.lastSyncAt = Date.now();
    channelObj.postsFound = (channelObj.postsFound || 0) + addedCount;
    channelObj.error = null;
    return addedCount;
  } catch (err) {
    channelObj.error = err.message || 'Ошибка сети';
    return 0;
  }
}

export async function syncAllPublicChannels() {
  const counts = await Promise.all(publicChannels.map((ch) => syncPublicChannel(ch)));
  const totalAdded = counts.reduce((a, b) => a + b, 0);
  botStatus.lastChannelSyncAt = Date.now();
  saveChannels();
  return { totalAdded, channels: publicChannels };
}

export async function addPublicChannel(rawInput) {
  const username = normalizeChannelName(rawInput);
  if (!username || username.length < 3) {
    throw new Error('Введи корректный @username или ссылку t.me/канал');
  }
  let existing = publicChannels.find((c) => c.username.toLowerCase() === username.toLowerCase());
  if (!existing) {
    existing = {
      username,
      title: `@${username}`,
      lastSyncAt: null,
      postsFound: 0,
      error: null,
    };
    publicChannels.push(existing);
  }
  const added = await syncPublicChannel(existing);
  saveChannels();
  return { channel: existing, added, channels: publicChannels };
}

export function removePublicChannel(username) {
  const norm = normalizeChannelName(username).toLowerCase();
  publicChannels = publicChannels.filter((c) => c.username.toLowerCase() !== norm);
  saveChannels();
  return publicChannels;
}

export async function ingestBatchChatText(multilineText) {
  const lines = String(multilineText || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 4);

  const results = [];
  for (const line of lines.slice(0, 20)) {
    const r = await parseAndIngestChatMessage({ text: line, source: 'manual' });
    results.push({ line, ...r });
  }
  return {
    total: results.length,
    added: results.filter((r) => r.added).length,
    results,
  };
}

export function getLiveMapMarkers() {
  const allSpeedCam = getAllSpeedCamEntries();
  const recentById = new Map(botStatus.recentMessages.map((m) => [m.id, m]));

  return allSpeedCam
    .filter((e) => e.category === 'dps')
    .map((e) => {
      const msg = recentById.get(e.id);
      return {
        id: e.id,
        lat: e.lat,
        lon: e.lon,
        live: !!e.live,
        kind: msg?.kind || 'dps',
        label: e.label,
        text: msg?.text || e.label,
        source: msg?.source || (e.live ? 'Telegram' : 'Стационарный пост РТ'),
        at: msg?.at || e.createdAt || null,
      };
    });
}

// ==================== OPTIONAL BOT POLLING ====================
async function pollOnce() {
  if (!botToken) return;
  try {
    const url = `https://api.telegram.org/bot${botToken}/getUpdates?offset=${lastUpdateId + 1}&timeout=2`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return;
    const data = await res.json();
    if (!data.ok) return;

    botStatus.lastPollAt = Date.now();
    botStatus.connected = true;

    for (const upd of data.result || []) {
      lastUpdateId = Math.max(lastUpdateId, upd.update_id);
      const msg = upd.message || upd.channel_post;
      if (!msg) continue;
      const text = msg.text || msg.caption || '';
      const loc = msg.location || null;
      const chatTitle = msg.chat?.title || msg.forward_from_chat?.title || 'Telegram';
      if (loc || DPS_KEYWORDS.test(text)) {
        await parseAndIngestChatMessage({ text, location: loc, source: chatTitle });
      }
    }
  } catch {
    // ignore transient poll errors
  }
}

export async function configureTelegramBot(token) {
  if (pollingTimer) {
    clearInterval(pollingTimer);
    pollingTimer = null;
  }
  botToken = String(token || '').trim();
  botStatus.connected = false;
  botStatus.botUsername = null;
  if (!botToken) return getTelegramStatus();

  const res = await fetch(`https://api.telegram.org/bot${botToken}/getMe`);
  const data = await res.json();
  if (!data.ok) {
    botToken = '';
    throw new Error(data.description || 'Неверный токен Telegram-бота');
  }
  botStatus.connected = true;
  botStatus.botUsername = data.result.username;
  pollingTimer = setInterval(pollOnce, 6000);
  pollOnce();
  return getTelegramStatus();
}

export function startTelegramPolling() {
  loadChannels();
  if (publicChannels.length > 0) {
    syncAllPublicChannels()
      .then((res) => {
        console.log(
          `[Telegram Live DB] Synced ${res.channels.length} Tatarstan channels (+${res.totalAdded} live markers)`
        );
      })
      .catch(() => {});
  }
  if (!channelTimer) {
    // Auto-sync every 90 seconds in real time
    channelTimer = setInterval(() => {
      if (publicChannels.length > 0) syncAllPublicChannels().catch(() => {});
    }, 90 * 1000);
  }
  if (botToken && !pollingTimer) {
    pollOnce();
    pollingTimer = setInterval(pollOnce, 6000);
  }
}

export function getTelegramStatus() {
  return {
    ...botStatus,
    hasToken: !!botToken,
    channels: publicChannels,
  };
}
