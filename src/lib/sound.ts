// Small synth sound effects. No audio files needed, and everything stays muted
// until the player turns sound on in Settings or the navbar.

type SoundName = 'click' | 'touch' | 'goal' | 'purchase' | 'error' | 'whistle';

const STORAGE_KEY = 'kickion.sound';

let enabled = false;
let ctx: AudioContext | null = null;

try {
  enabled = localStorage.getItem(STORAGE_KEY) === 'on';
} catch {
  enabled = false;
}

const listeners = new Set<(on: boolean) => void>();

export function isSoundOn() {
  return enabled;
}

export function onSoundChange(listener: (on: boolean) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setSound(on: boolean) {
  enabled = on;
  try {
    localStorage.setItem(STORAGE_KEY, on ? 'on' : 'off');
  } catch {
    /* ignore */
  }
  listeners.forEach((listener) => listener(on));
  if (on) playSound('touch');
}

function audio(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}

function blip(freq: number, duration: number, type: OscillatorType, gain = 0.05, slideTo?: number) {
  const ac = audio();
  if (!ac) return;
  const osc = ac.createOscillator();
  const amp = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, ac.currentTime);
  if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, ac.currentTime + duration);
  amp.gain.setValueAtTime(gain, ac.currentTime);
  amp.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + duration);
  osc.connect(amp).connect(ac.destination);
  osc.start();
  osc.stop(ac.currentTime + duration);
}

function noise(duration: number, gain = 0.04) {
  const ac = audio();
  if (!ac) return;
  const frames = Math.floor(ac.sampleRate * duration);
  const buffer = ac.createBuffer(1, frames, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < frames; i += 1) {
    data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
  }
  const src = ac.createBufferSource();
  const amp = ac.createGain();
  const filter = ac.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 900;
  amp.gain.value = gain;
  src.buffer = buffer;
  src.connect(filter).connect(amp).connect(ac.destination);
  src.start();
}

export function playSound(name: SoundName) {
  if (!enabled) return;
  switch (name) {
    case 'click':
      blip(520, 0.06, 'square', 0.03, 620);
      break;
    case 'touch':
      blip(180, 0.09, 'triangle', 0.05, 90);
      break;
    case 'goal':
      [523, 659, 784, 1046].forEach((freq, index) => {
        setTimeout(() => blip(freq, 0.18, 'square', 0.045), index * 90);
      });
      noise(0.5, 0.03);
      break;
    case 'purchase':
      blip(880, 0.1, 'square', 0.04, 1200);
      setTimeout(() => blip(1320, 0.12, 'square', 0.035), 90);
      break;
    case 'error':
      blip(220, 0.14, 'sawtooth', 0.035, 120);
      break;
    case 'whistle':
      blip(1600, 0.12, 'sine', 0.03, 2100);
      break;
  }
}
