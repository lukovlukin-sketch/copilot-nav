import { useEffect, useRef, useState } from 'react';

export function useWakeLock(active) {
  const lockRef = useRef(null);

  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let cancelled = false;

    const acquire = async () => {
      try {
        lockRef.current = await navigator.wakeLock.request('screen');
      } catch {
        // Ignore if battery saver or unsupported browser blocks wake lock
      }
    };

    acquire();

    const onVis = () => {
      if (!cancelled && document.visibilityState === 'visible') acquire();
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      lockRef.current?.release().catch(() => {});
      lockRef.current = null;
    };
  }, [active]);
}

export function usePotholeSensor({ enabled, speedKmh, onImpact }) {
  const [sensorStatus, setSensorStatus] = useState('idle'); // idle | active | denied | unsupported
  const lastTriggerRef = useRef(0);
  const onImpactRef = useRef(onImpact);
  onImpactRef.current = onImpact;

  const requestPermissionAndEnable = async () => {
    if (typeof window === 'undefined' || !('DeviceMotionEvent' in window)) {
      setSensorStatus('unsupported');
      return false;
    }
    if (typeof DeviceMotionEvent.requestPermission === 'function') {
      try {
        const res = await DeviceMotionEvent.requestPermission();
        if (res !== 'granted') {
          setSensorStatus('denied');
          return false;
        }
      } catch {
        setSensorStatus('denied');
        return false;
      }
    }
    setSensorStatus('active');
    return true;
  };

  useEffect(() => {
    if (!enabled || sensorStatus !== 'active') return;

    const handleMotion = (e) => {
      const acc = e.acceleration || e.accelerationIncludingGravity;
      if (!acc) return;
      const z = Math.abs(acc.z || 0);
      const y = Math.abs(acc.y || 0);
      // Use linear acceleration if available, otherwise subtract gravity
      const magnitude = e.acceleration ? Math.hypot(acc.x || 0, y, z) : Math.abs(Math.hypot(acc.x || 0, y, z) - 9.81);

      const now = Date.now();
      if (speedKmh >= 15 && magnitude > 7.5 && now - lastTriggerRef.current > 4000) {
        lastTriggerRef.current = now;
        onImpactRef.current?.(magnitude > 12 ? 'high' : 'medium');
      }
    };

    window.addEventListener('devicemotion', handleMotion);
    return () => window.removeEventListener('devicemotion', handleMotion);
  }, [enabled, sensorStatus, speedKmh]);

  return { sensorStatus, requestPermissionAndEnable };
}
