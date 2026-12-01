const OSRM_BASE = process.env.OSRM_URL || 'https://router.project-osrm.org';

export async function geocodeQuery(q) {
  // Prioritize Republic of Tatarstan (viewbox around RT, soft bias)
  const url =
    `https://nominatim.openstreetmap.org/search?format=json&accept-language=ru&limit=6` +
    `&viewbox=47.2,56.7,54.3,53.9&q=${encodeURIComponent(q)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'CoPilotNav/1.0 (personal-navigation)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const data = await res.json();
    return data.map((item) => {
      const parts = (item.display_name || '').split(',').map((s) => s.trim());
      return {
        name: item.display_name,
        shortName: parts.slice(0, 2).join(', '),
        lat: parseFloat(item.lat),
        lon: parseFloat(item.lon),
      };
    });
  } catch {
    clearTimeout(timer);
    return [];
  }
}

export async function reverseGeocode(lat, lon) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=json&accept-language=ru&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'CoPilotNav/1.0 (personal-navigation)' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const addr = data.address || {};
    const road = addr.road || addr.pedestrian || addr.suburb || addr.city || addr.town;
    const house = addr.house_number ? `, ${addr.house_number}` : '';
    const city = addr.city || addr.town || addr.village || '';
    const shortName = road ? `${road}${house}` : city || 'Моё местоположение';
    return {
      shortName,
      city,
      name: data.display_name || shortName,
      lat,
      lon,
    };
  } catch {
    clearTimeout(timer);
    return null;
  }
}

export async function fetchOsrmRoutes(from, to) {
  const coords = `${from.lon},${from.lat};${to.lon},${to.lat}`;
  const url = `${OSRM_BASE}/route/v1/driving/${coords}?alternatives=3&steps=true&geometries=geojson&overview=full&annotations=speed`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'CoPilotNav/1.0' },
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) {
      throw new Error(`OSRM HTTP ${res.status}`);
    }
    const json = await res.json();
    if (json.code !== 'Ok' || !json.routes?.length) {
      throw new Error(json.message || 'Маршрут не найден');
    }
    return json.routes;
  } catch (err) {
    clearTimeout(timer);
    throw err;
  }
}
