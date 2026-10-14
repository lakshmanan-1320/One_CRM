/**
 * frontend/src/utils/soundNotification.js
 *
 * Web Audio API synthesizer for clean, subtle in-app notification chimes.
 * Operates purely via native browser audio synthesis - no external audio files required.
 */

let lastPlayedAt = 0;

export function playNotificationSound() {
  const nowMs = Date.now();
  // Debounce to prevent multiple chimes within 600ms
  if (nowMs - lastPlayedAt < 600) {
    return;
  }
  lastPlayedAt = nowMs;

  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;

    const ctx = new AudioContextClass();
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }

    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = 'sine';
    // Gentle 2-tone melodic harmonic chime (D5 -> A5)
    osc.frequency.setValueAtTime(587.33, t); // D5
    osc.frequency.setValueAtTime(880.0, t + 0.08); // A5

    gain.gain.setValueAtTime(0.12, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.35);

    osc.connect(gain);
    gain.connect(ctx.destination);

    osc.start(t);
    osc.stop(t + 0.35);
  } catch (err) {
    // Silently ignore browser autoplay restrictions before user gesture
  }
}

export default playNotificationSound;
