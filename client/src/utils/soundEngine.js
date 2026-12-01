let audioCtx = null;

function getCtx() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) audioCtx = new Ctx();
  if (audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(freq, startOffset, duration, gainPeak = 0.08, type = 'sine') {
  const ctx = getCtx();
  if (!ctx) return;
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.025);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export const soundEngine = {
  // Soft two-note BMW/Tesla chime for entering Green Wave
  playGreenWave(muted) {
    if (muted) return;
    playTone(523.25, 0, 0.24, 0.06, 'sine'); // C5
    playTone(659.25, 0.11, 0.34, 0.065, 'sine'); // E5
  },
  // Crisp single ping for Speed Camera
  playCamera(muted) {
    if (muted) return;
    playTone(880, 0, 0.18, 0.065, 'triangle');
  },
  // Distinctive double ascending tone for DPS post / patrol
  playDps(muted) {
    if (muted) return;
    playTone(622.25, 0, 0.15, 0.075, 'triangle'); // D#5
    playTone(830.61, 0.14, 0.24, 0.08, 'triangle'); // G#5
  },
  // Low tactile double-thud for pothole or sharp curve
  playHazard(muted) {
    if (muted) return;
    playTone(220, 0, 0.12, 0.09, 'sine');
    playTone(185, 0.13, 0.16, 0.085, 'sine');
  },
  // Gentle descending tone for coasting / lift throttle
  playCoast(muted) {
    if (muted) return;
    playTone(587.33, 0, 0.16, 0.05, 'sine'); // D5
    playTone(440, 0.12, 0.22, 0.045, 'sine'); // A4
  },
};
