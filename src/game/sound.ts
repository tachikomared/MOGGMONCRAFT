// Tiny WebAudio synth for game SFX — no external assets required.

let ctx: AudioContext | null = null;
let muted = false;

function ac(): AudioContext {
  if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
  return ctx;
}

export function setMuted(v: boolean) { muted = v; }
export function isMuted() { return muted; }

function blip(freq: number, duration: number, type: OscillatorType = 'square', vol = 0.1) {
  if (muted) return;
  try {
    const a = ac();
    const osc = a.createOscillator();
    const g = a.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    g.gain.value = vol;
    g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + duration);
    osc.connect(g); g.connect(a.destination);
    osc.start();
    osc.stop(a.currentTime + duration);
  } catch (e) { /* audio blocked */ }
}

export const sfx = {
  click: () => blip(440, 0.05, 'square', 0.06),
  squad: () => blip(220, 0.12, 'sawtooth', 0.08),
  capture: () => { blip(520, 0.08); setTimeout(() => blip(780, 0.12), 60); },
  build: () => { blip(380, 0.1, 'triangle', 0.1); setTimeout(() => blip(560, 0.1, 'triangle', 0.1), 80); },
  hero: () => { blip(660, 0.2, 'sine', 0.15); setTimeout(() => blip(880, 0.3, 'sine', 0.12), 150); },
  lose: () => { blip(220, 0.4, 'sawtooth', 0.1); setTimeout(() => blip(110, 0.6, 'sawtooth', 0.1), 200); },
  win: () => { blip(660, 0.2); setTimeout(() => blip(880, 0.2), 150); setTimeout(() => blip(1100, 0.3), 300); },
};
