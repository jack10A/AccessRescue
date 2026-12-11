// Speech, sound and vibration. Nothing plays until the user turns it on; every call is a no-op when unsupported.

export const support = {
  speech: typeof window !== 'undefined' && 'speechSynthesis' in window,
  vibrate: typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function',
  audio: typeof window !== 'undefined' && !!(window.AudioContext || window.webkitAudioContext),
  recognition: typeof window !== 'undefined' && !!(window.SpeechRecognition || window.webkitSpeechRecognition),
  fullscreen: typeof document !== 'undefined' && !!document.documentElement.requestFullscreen,
};

// ---- speech --------------------------------------------------------------------------------------------------
let speakingListeners = new Set();
export function onSpeaking(fn) { speakingListeners.add(fn); return () => speakingListeners.delete(fn); }
const emit = (v) => speakingListeners.forEach((fn) => fn(v));

export function speak(text, { rate = 1, volume = 1 } = {}) {
  if (!support.speech || !text) return false;
  window.speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = rate; u.volume = volume; u.lang = 'en-US';
  const voice = window.speechSynthesis.getVoices().find((v) => v.lang?.startsWith('en') && v.localService) ;
  if (voice) u.voice = voice;
  u.onstart = () => emit(true);
  u.onend = () => emit(false);
  u.onerror = () => emit(false);
  window.speechSynthesis.speak(u);
  return true;
}
export function stopSpeaking() { if (support.speech) window.speechSynthesis.cancel(); emit(false); }

// ---- sound (Web Audio, synthesised so no files are needed) -----------------------------------------------------
let ctx = null;
let master = null;
const ambient = {};
function audio(volume) {
  if (!support.audio) return null;
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext;
    ctx = new C();
    master = ctx.createGain();
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  master.gain.value = volume;
  return ctx;
}

function tone(c, freq, start, dur, type = 'sine', gain = 0.2) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type; o.frequency.value = freq;
  g.gain.setValueAtTime(0, c.currentTime + start);
  g.gain.linearRampToValueAtTime(gain, c.currentTime + start + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + start + dur);
  o.connect(g); g.connect(master);
  o.start(c.currentTime + start); o.stop(c.currentTime + start + dur + 0.05);
}

const CUES = {
  alert: (c) => { tone(c, 660, 0, 0.35); tone(c, 880, 0.18, 0.45); },
  confirm: (c) => { tone(c, 523, 0, 0.15, 'triangle'); tone(c, 784, 0.1, 0.25, 'triangle'); },
  error: (c) => { tone(c, 220, 0, 0.3, 'triangle', 0.15); },
  arrive: (c) => { tone(c, 392, 0, 0.2, 'triangle'); tone(c, 523, 0.15, 0.2, 'triangle'); tone(c, 659, 0.3, 0.3, 'triangle'); },
  shutdown: (c) => { const o = c.createOscillator(); const g = c.createGain(); o.frequency.setValueAtTime(240, c.currentTime);
    o.frequency.exponentialRampToValueAtTime(40, c.currentTime + 0.9); g.gain.setValueAtTime(0.15, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 1); o.connect(g); g.connect(master); o.start(); o.stop(c.currentTime + 1.05); },
  generator: (c) => { const o = c.createOscillator(); const g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(30, c.currentTime);
    o.frequency.linearRampToValueAtTime(60, c.currentTime + 0.8); g.gain.setValueAtTime(0.0001, c.currentTime);
    g.gain.linearRampToValueAtTime(0.06, c.currentTime + 0.5); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + 1.6);
    o.connect(g); g.connect(master); o.start(); o.stop(c.currentTime + 1.7); },
};

export function cue(name, prefs) {
  if (!prefs?.sound || prefs.calm) return;
  const c = audio(prefs.volume ?? 0.5);
  if (c && CUES[name]) CUES[name](c);
}

function noise(c, kind) {
  const len = 2 * c.sampleRate;
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; data[i] = kind === 'wind' ? last * 3.5 : w; }
  const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
  const filter = c.createBiquadFilter();
  filter.type = kind === 'rain' ? 'highpass' : 'lowpass'; filter.frequency.value = kind === 'rain' ? 1200 : 500;
  const g = c.createGain(); g.gain.value = kind === 'rain' ? 0.05 : 0.12;
  src.connect(filter); filter.connect(g); g.connect(master); src.start();
  return { stop: () => { try { src.stop(); } catch (e) { /* already stopped */ } } };
}

// Ambient weather follows the active hazards, only while sound is on and calm mode is off.
export function setAmbient(kinds, prefs) {
  const want = prefs?.sound && prefs.ambient && !prefs.calm ? new Set(kinds) : new Set();
  for (const k of Object.keys(ambient)) if (!want.has(k)) { ambient[k].stop(); delete ambient[k]; }
  if (!want.size) return;
  const c = audio(prefs.volume ?? 0.5);
  if (!c) return;
  for (const k of want) if (!ambient[k]) ambient[k] = noise(c, k);
}
export function stopAllSound() { for (const k of Object.keys(ambient)) { ambient[k].stop(); delete ambient[k]; } stopSpeaking(); }

// ---- vibration -----------------------------------------------------------------------------------------------
export const PATTERNS = {
  outage: [400, 200, 400], fire: [100, 100, 100, 100, 100, 600], flood: [800, 300, 800], wildfire: [200, 100, 200, 100, 600],
  winter: [300, 300, 300], heat: [600, 200, 200], assist: [120, 80, 120], calm: [80],
};
export function vibrate(pattern, prefs) {
  if (!prefs?.haptics || !support.vibrate) return false;
  return navigator.vibrate(pattern);
}
