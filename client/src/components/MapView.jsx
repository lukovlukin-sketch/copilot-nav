import React, { useCallback, useEffect, useRef } from 'react';
import maplibregl from 'maplibre-gl';

const STYLES = {
  day: 'https://tiles.openfreemap.org/styles/liberty',
  night: 'https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json',
};

export default function MapView({
  routes,
  selectedIndex,
  isDriving,
  position,
  heading,
  speedKmh,
  userLocation,
  recenterSignal,
  is3D,
  potholes,
  liveMarkers = [],
  destination,
  onMapPickDestination,
  theme = 'day',
}) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const carMarkerRef = useRef(null);
  const userMarkerRef = useRef(null);
  const destMarkerRef = useRef(null);
  const dpsMarkersRef = useRef([]);
  const currentThemeRef = useRef(theme);
  const onPickRef = useRef(onMapPickDestination);
  onPickRef.current = onMapPickDestination;

  const latestPropsRef = useRef({
    routes,
    selectedIndex,
    isDriving,
    potholes,
    liveMarkers,
    destination,
    is3D,
    theme,
  });
  latestPropsRef.current = {
    routes,
    selectedIndex,
    isDriving,
    potholes,
    liveMarkers,
    destination,
    is3D,
    theme,
  };

  const syncLayersData = useCallback((map) => {
    const {
      routes: rts,
      selectedIndex: sel,
      isDriving: driving,
      potholes: phs,
      liveMarkers: allLive,
      destination: dest,
      is3D: view3D,
    } = latestPropsRef.current;
    if (!map.getSource('route-active')) return;

    const active = rts?.[sel];
    const alts = (rts || []).filter((_, i) => i !== sel);

    map.getSource('routes-alt').setData({
      type: 'FeatureCollection',
      features: alts.map((r) => ({
        type: 'Feature',
        geometry: r.geometry,
        properties: { index: r.index },
      })),
    });

    map.getSource('route-active').setData({
      type: 'FeatureCollection',
      features: active
        ? [{ type: 'Feature', geometry: active.geometry, properties: {} }]
        : [],
    });

    const nonDpsEvents = (active?.events || []).filter((e) => e.type !== 'dps');
    map.getSource('route-events').setData({
      type: 'FeatureCollection',
      features: nonDpsEvents.map((ev) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [ev.lon, ev.lat] },
        properties: { type: ev.type, label: ev.label },
      })),
    });

    // Destination pin
    destMarkerRef.current?.remove();
    destMarkerRef.current = null;
    if (dest?.lat && dest?.lon && !driving) {
      const el = document.createElement('div');
      el.innerHTML = `
        <div style="width:28px;height:28px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#2563eb;border:3px solid #ffffff;box-shadow:0 6px 16px rgba(37,99,235,0.45);display:grid;place-items:center;">
          <div style="width:8px;height:8px;border-radius:50%;background:#ffffff;transform:rotate(45deg);"></div>
        </div>
      `;
      destMarkerRef.current = new maplibregl.Marker({ element: el, anchor: 'bottom' })
        .setLngLat([dest.lon, dest.lat])
        .addTo(map);
    }

    // Live Tatarstan DPS & DTP shield pins
    dpsMarkersRef.current.forEach((m) => m.remove());
    dpsMarkersRef.current = [];
    for (const d of allLive || []) {
      const isDtp = d.kind === 'dtp';
      const bg = isDtp ? '#d97706' : d.live ? '#1d4ed8' : '#334155';
      const badgeText = isDtp ? 'ДТП' : d.live ? 'ДПС LIVE' : 'ПОСТ ДПС';
      const el = document.createElement('div');
      el.innerHTML = `
        <div style="cursor:pointer;display:flex;align-items:center;gap:5px;padding:4px 9px;border-radius:999px;background:${bg};color:#fff;font-family:Inter,sans-serif;font-size:11px;font-weight:700;border:2px solid #ffffff;box-shadow:0 4px 12px rgba(15,23,42,0.35);white-space:nowrap;">
          <span style="width:7px;height:7px;border-radius:50%;background:${isDtp ? '#fef08a' : '#ef4444'};display:inline-block;"></span>
          ${badgeText}
        </div>
      `;
      el.addEventListener('click', (e) => e.stopPropagation());
      const popupHtml = `
        <div style="font-family:Inter,sans-serif;max-width:240px;color:#0f172a;">
          <div style="font-weight:700;font-size:13px;margin-bottom:4px;">${d.label}</div>
          <div style="font-size:12px;color:#475569;line-height:1.35;">${d.text || ''}</div>
          <div style="font-size:10px;color:#64748b;margin-top:6px;">Источник: ${d.source || 'Татарстан'}</div>
        </div>
      `;
      const marker = new maplibregl.Marker({ element: el })
        .setLngLat([d.lon, d.lat])
        .setPopup(new maplibregl.Popup({ offset: 18 }).setHTML(popupHtml))
        .addTo(map);
      dpsMarkersRef.current.push(marker);
    }

    if (map.getSource('user-potholes')) {
      map.getSource('user-potholes').setData({
        type: 'FeatureCollection',
        features: (phs || []).map((p) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
          properties: { id: p.id, severity: p.severity },
        })),
      });
    }

    if (active && !driving) {
      const coords = active.geometry.coordinates;
      if (coords.length > 1) {
        const bounds = coords.reduce(
          (b, c) => b.extend(c),
          new maplibregl.LngLatBounds(coords[0], coords[0])
        );
        const isDesktop = window.innerWidth > 760;
        map.fitBounds(bounds, {
          padding: isDesktop
            ? { top: 80, right: 80, bottom: 80, left: 430 }
            : { top: 90, right: 56, bottom: 320, left: 28 },
          pitch: view3D ? 42 : 0,
          bearing: 0,
          duration: 650,
        });
      }
    }
  }, []);

  const installCustomLayers = useCallback(
    (map) => {
      const isDay = latestPropsRef.current.theme === 'day';

      if (!map.getSource('routes-alt')) {
        map.addSource('routes-alt', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
      if (!map.getSource('route-active')) {
        map.addSource('route-active', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
      if (!map.getSource('route-events')) {
        map.addSource('route-events', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }
      if (!map.getSource('user-potholes')) {
        map.addSource('user-potholes', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
        });
      }

      if (!map.getLayer('routes-alt-line')) {
        map.addLayer({
          id: 'routes-alt-line',
          type: 'line',
          source: 'routes-alt',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': isDay ? '#94a3b8' : '#475569',
            'line-width': 6,
            'line-opacity': 0.65,
          },
        });
      }

      if (!map.getLayer('route-active-casing')) {
        map.addLayer({
          id: 'route-active-casing',
          type: 'line',
          source: 'route-active',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': isDay ? '#1e40af' : '#0284c7',
            'line-width': 11,
            'line-opacity': 0.9,
          },
        });
      }

      if (!map.getLayer('route-active-line')) {
        map.addLayer({
          id: 'route-active-line',
          type: 'line',
          source: 'route-active',
          layout: { 'line-join': 'round', 'line-cap': 'round' },
          paint: {
            'line-color': isDay ? '#3b82f6' : '#38bdf8',
            'line-width': 7,
            'line-opacity': 1,
          },
        });
      }

      if (!map.getLayer('route-events-dots')) {
        map.addLayer({
          id: 'route-events-dots',
          type: 'circle',
          source: 'route-events',
          paint: {
            'circle-radius': ['match', ['get', 'type'], 'camera', 6.5, 'pothole', 6.5, 'curve', 5.5, 4.5],
            'circle-color': [
              'match',
              ['get', 'type'],
              'signal',
              '#10b981',
              'camera',
              '#ef4444',
              'pothole',
              '#f43f5e',
              'curve',
              '#f59e0b',
              'bump',
              '#eab308',
              '#2563eb',
            ],
            'circle-stroke-width': 2,
            'circle-stroke-color': '#ffffff',
          },
        });
      }

      if (!map.getLayer('user-potholes-dots')) {
        map.addLayer({
          id: 'user-potholes-dots',
          type: 'circle',
          source: 'user-potholes',
          paint: {
            'circle-radius': 6,
            'circle-color': '#ef4444',
            'circle-stroke-width': 2,
            'circle-stroke-color': '#ffffff',
          },
        });
      }

      syncLayersData(map);
    },
    [syncLayersData]
  );

  // Initialize MapLibre
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = new maplibregl.Map({
      container: containerRef.current,
      style: STYLES[theme] || STYLES.day,
      center: [49.1088, 55.7963], // Kazan default until GPS locks
      zoom: 13.2,
      pitch: 42,
      bearing: 0,
      attributionControl: false,
    });

    map.on('style.load', () => installCustomLayers(map));

    // Tap anywhere on map to route there immediately
    map.on('click', (e) => {
      if (latestPropsRef.current.isDriving) return;
      onPickRef.current?.(e.lngLat.lat, e.lngLat.lng);
    });

    mapRef.current = map;

    return () => {
      carMarkerRef.current?.remove();
      userMarkerRef.current?.remove();
      destMarkerRef.current?.remove();
      dpsMarkersRef.current.forEach((m) => m.remove());
      map.remove();
      mapRef.current = null;
    };
  }, [installCustomLayers]);

  // Switch Day / Night
  useEffect(() => {
    const map = mapRef.current;
    if (!map || currentThemeRef.current === theme) return;
    currentThemeRef.current = theme;
    map.setStyle(STYLES[theme] || STYLES.day);
  }, [theme]);

  // Toggle 2D / 3D smoothly
  useEffect(() => {
    const map = mapRef.current;
    if (!map || isDriving) return;
    map.easeTo({ pitch: is3D ? 48 : 0, duration: 420 });
  }, [is3D, isDriving]);

  // Sync routes, potholes, destination & live DPS markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !map.isStyleLoaded()) return;
    syncLayersData(map);
  }, [routes, selectedIndex, isDriving, potholes, liveMarkers, destination, syncLayersData]);

  // Live iOS-style pulsing blue "You are here" dot
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userLocation || isDriving) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }

    if (!userMarkerRef.current) {
      const el = document.createElement('div');
      el.className = 'user-gps-dot';
      el.innerHTML = `<div class="user-gps-pulse"></div><div class="user-gps-core"></div>`;
      userMarkerRef.current = new maplibregl.Marker({ element: el })
        .setLngLat([userLocation.lon, userLocation.lat])
        .addTo(map);
    } else {
      userMarkerRef.current.setLngLat([userLocation.lon, userLocation.lat]);
    }
  }, [userLocation, isDriving]);

  // Smooth flyTo user location on initial GPS lock or when user taps "Locate Me"
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !userLocation || isDriving || !recenterSignal) return;
    map.flyTo({
      center: [userLocation.lon, userLocation.lat],
      zoom: 15.2,
      pitch: is3D ? 48 : 0,
      bearing: 0,
      duration: 900,
    });
  }, [recenterSignal, userLocation, isDriving, is3D]);

  // Speed-adaptive 3D cockpit camera during driving
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!isDriving || !position) {
      carMarkerRef.current?.remove();
      carMarkerRef.current = null;
      return;
    }

    if (!carMarkerRef.current) {
      const el = document.createElement('div');
      el.innerHTML = `
        <div style="width:44px;height:44px;display:grid;place-items:center;filter:drop-shadow(0 6px 14px rgba(37,99,235,0.5));">
          <svg width="36" height="36" viewBox="0 0 36 36">
            <circle cx="18" cy="18" r="16" fill="#ffffff" fill-opacity="0.96"/>
            <path d="M18 6L27 26L18 21.5L9 26L18 6Z" fill="#2563EB"/>
          </svg>
        </div>
      `;
      carMarkerRef.current = new maplibregl.Marker({ element: el, rotationAlignment: 'viewport' })
        .setLngLat(position)
        .addTo(map);
    } else {
      carMarkerRef.current.setLngLat(position);
    }

    const v = speedKmh || 0;
    const dynamicZoom = v < 35 ? 17.1 : v < 70 ? 16.4 : 15.6;
    const dynamicPitch = v < 35 ? 48 : v < 70 ? 58 : 64;

    map.easeTo({
      center: position,
      zoom: dynamicZoom,
      pitch: dynamicPitch,
      bearing: heading || 0,
      duration: 280,
      easing: (t) => t,
    });
  }, [isDriving, position, heading, speedKmh]);

  return <div ref={containerRef} className="map-container" />;
}
