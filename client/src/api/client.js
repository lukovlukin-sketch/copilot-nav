async function request(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Ошибка сервера (${res.status})`);
  }
  return data;
}

export const api = {
  geocode: (q) => request(`/api/geocode?q=${encodeURIComponent(q)}`),
  reverseGeocode: (lat, lon) => request(`/api/reverse?lat=${lat}&lon=${lon}`),
  buildRoutes: (from, to, profile) =>
    request('/api/route', {
      method: 'POST',
      body: JSON.stringify({ from, to, profile }),
    }),
  getPotholes: () => request('/api/potholes'),
  reportPothole: (payload) =>
    request('/api/potholes', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  deletePothole: (id) =>
    request(`/api/potholes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  syncGlosa: (payload) =>
    request('/api/glosa/sync', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getTrips: () => request('/api/trips'),
  saveTrip: (payload) =>
    request('/api/trips', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getSpeedCam: () => request('/api/speedcam'),
  importSpeedCam: (text, mode = 'append') =>
    request('/api/speedcam/import', {
      method: 'POST',
      body: JSON.stringify({ text, mode }),
    }),
  reportDps: (payload) =>
    request('/api/speedcam/dps', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  getTelegramStatus: () => request('/api/telegram/status'),
  configTelegramBot: (token) =>
    request('/api/telegram/config', {
      method: 'POST',
      body: JSON.stringify({ token }),
    }),
  ingestChatMessages: (text) =>
    request('/api/telegram/ingest', {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),
  addTelegramChannel: (channel) =>
    request('/api/telegram/channels', {
      method: 'POST',
      body: JSON.stringify({ channel }),
    }),
  removeTelegramChannel: (username) =>
    request(`/api/telegram/channels/${encodeURIComponent(username)}`, { method: 'DELETE' }),
  syncTelegramChannels: () =>
    request('/api/telegram/sync', { method: 'POST' }),
  getLiveEvents: () => request('/api/live/events'),
};
