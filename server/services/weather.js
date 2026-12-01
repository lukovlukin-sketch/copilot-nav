export async function fetchRoadWeather(lat, lon) {
  const fallback = {
    tempC: 12,
    precipitationMm: 0,
    windKmh: 10,
    visibilityM: 10000,
    weatherCode: 0,
    conditionLabel: 'Сухой асфальт',
    gripMu: 0.78,
    iceRisk: false,
    brakingMultiplier: 1.0,
    source: 'fallback',
  };

  try {
    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(4)}&longitude=${lon.toFixed(4)}` +
      `&current=temperature_2m,relative_humidity_2m,precipitation,rain,snowfall,weather_code,wind_speed_10m,visibility`;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 4500);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!res.ok) return fallback;
    const data = await res.json();
    const cur = data.current;
    if (!cur) return fallback;

    const tempC = cur.temperature_2m ?? 12;
    const precip = cur.precipitation ?? 0;
    const snow = cur.snowfall ?? 0;
    const humidity = cur.relative_humidity_2m ?? 50;
    const windKmh = cur.wind_speed_10m ?? 8;
    const visibilityM = cur.visibility ?? 10000;
    const code = cur.weather_code ?? 0;

    const isFog = code === 45 || code === 48 || visibilityM < 1500;
    const isSnow = snow > 0 || (code >= 71 && code <= 77) || code === 85 || code === 86;
    const isRain = precip > 0.1 || (code >= 51 && code <= 67) || (code >= 80 && code <= 82);
    const iceRisk = tempC <= 1.5 && (precip > 0 || snow > 0 || humidity >= 85);

    let conditionLabel = 'Сухой асфальт';
    let gripMu = 0.78;
    let brakingMultiplier = 1.0;

    if (iceRisk) {
      conditionLabel = 'Риск гололёда';
      gripMu = 0.34;
      brakingMultiplier = 1.75;
    } else if (isSnow) {
      conditionLabel = 'Снег / скользко';
      gripMu = 0.42;
      brakingMultiplier = 1.55;
    } else if (isRain) {
      conditionLabel = 'Мокрый асфальт';
      gripMu = 0.56;
      brakingMultiplier = 1.3;
    } else if (isFog) {
      conditionLabel = 'Туман / низкая видимость';
      gripMu = 0.68;
      brakingMultiplier = 1.2;
    }

    return {
      tempC: Math.round(tempC * 10) / 10,
      precipitationMm: Math.round(precip * 10) / 10,
      windKmh: Math.round(windKmh),
      visibilityM: Math.round(visibilityM),
      weatherCode: code,
      conditionLabel,
      gripMu,
      iceRisk,
      brakingMultiplier,
      source: 'open-meteo',
    };
  } catch {
    return fallback;
  }
}
