// Sound: music, sound effects and voice.
// Files listed in audio/manifest.json are used when present. Until a file is installed,
// music and effects are synthesised in the browser and narration falls back to the device voice,
// so the game is never silent and never blocked by a missing file.
import { state } from './store.js';

let ctx, master, musicGain, sfxGain;
let manifest = { music: {}, sfx: {} };
const on = k => !state || state.sound[k] !== false;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = 0.5; musicGain.connect(master);
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.8; sfxGain.connect(master);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}
export async function initAudio() {
  try { const r = await fetch('audio/manifest.json', { cache: 'no-cache' }); if (r.ok) manifest = { music: {}, sfx: {}, ...(await r.json()) }; } catch { /* synth only */ }
  const wake = () => { ac(); if (pendingMusic) { const k = pendingMusic; pendingMusic = null; currentKey = null; music(k); } };
  window.addEventListener('pointerdown', wake, { passive: true });
  window.addEventListener('keydown', wake);
}

// ---------- sound effects ----------
function tone(freq, t0, dur, { type = 'sine', vol = 0.25, to = null, dest = sfxGain } = {}) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0); g.gain.exponentialRampToValueAtTime(vol, t0 + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(dest); o.start(t0); o.stop(t0 + dur + 0.03);
}
function noise(t0, dur, { vol = 0.25, freq = 1200, q = 0.8, type = 'bandpass', to = null } = {}) {
  const n = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, n, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource(); s.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(freq, t0); f.Q.value = q;
  if (to) f.frequency.exponentialRampToValueAtTime(to, t0 + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  s.connect(f).connect(g).connect(sfxGain); s.start(t0);
}
const SYNTH = {
  tap: t => tone(660, t, 0.07, { type: 'triangle', vol: 0.15 }),
  place: t => tone(520, t, 0.08, { type: 'triangle', vol: 0.18, to: 700 }),
  right: t => { tone(659, t, 0.14, { type: 'triangle' }); tone(988, t + 0.11, 0.26, { type: 'triangle' }); },
  wrong: t => { tone(196, t, 0.22, { type: 'sawtooth', vol: 0.12, to: 150 }); },
  star: t => [784, 988, 1175, 1568].forEach((f, i) => tone(f, t + i * 0.08, 0.3, { type: 'triangle', vol: 0.2 })),
  win: t => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, t + i * 0.13, 0.34, { type: 'triangle', vol: 0.22 })),
  page: t => noise(t, 0.28, { vol: 0.16, freq: 2400, to: 700, q: 0.6 }),
  unlock: t => { tone(440, t, 0.1, { type: 'square', vol: 0.08 }); tone(880, t + 0.1, 0.3, { type: 'triangle', vol: 0.2 }); },
  gem: t => [1047, 1319, 1568, 2093, 2637].forEach((f, i) => tone(f, t + i * 0.06, 0.5, { vol: 0.14 })),
  magic: t => { for (let i = 0; i < 12; i++) tone(700 + i * 160 + Math.random() * 80, t + i * 0.045, 0.3, { vol: 0.09 }); },
  fire: t => { noise(t, 0.9, { vol: 0.3, freq: 500, to: 180, q: 0.4, type: 'lowpass' }); for (let i = 0; i < 7; i++) noise(t + Math.random() * 0.8, 0.04, { vol: 0.22, freq: 3000, q: 2 }); },
  clash: t => { noise(t, 0.22, { vol: 0.4, freq: 4200, q: 1.2 }); tone(1480, t, 0.5, { type: 'square', vol: 0.07 }); tone(2217, t, 0.4, { type: 'square', vol: 0.05 }); },
  whoosh: t => noise(t, 0.35, { vol: 0.22, freq: 400, to: 2600, q: 0.9 }),
  splash: t => noise(t, 0.5, { vol: 0.28, freq: 1800, to: 400, q: 0.5 }),
  bump: t => { tone(120, t, 0.18, { type: 'sine', vol: 0.4, to: 60 }); noise(t, 0.08, { vol: 0.2, freq: 900 }); },
  engine: t => tone(90, t, 0.12, { type: 'sawtooth', vol: 0.05 }),
  // thick lava: slow low blorps rising in pitch, a warm rumble underneath and a little hiss
  lava: t => {
    noise(t, 1.6, { vol: 0.22, freq: 160, q: 0.7, type: 'lowpass' });
    for (let i = 0; i < 6; i++) { const s = t + 0.1 + i * 0.22 + Math.random() * 0.1, f = 70 + Math.random() * 60; tone(f, s, 0.22, { vol: 0.32, to: f * 2.4 }); }
    for (let i = 0; i < 4; i++) noise(t + 0.3 + Math.random() * 1.1, 0.12, { vol: 0.07, freq: 5200, q: 1.5 });
  },
  // volcano: deep ground rumble that swells, a big boom, then falling rocks and crackle
  volcano: t => {
    noise(t, 2.4, { vol: 0.35, freq: 90, q: 0.6, type: 'lowpass' });
    tone(48, t, 1.4, { vol: 0.28, to: 36 });
    tone(70, t + 0.9, 1.2, { vol: 0.5, to: 28 }); noise(t + 0.9, 0.9, { vol: 0.45, freq: 260, to: 70, q: 0.4, type: 'lowpass' });
    for (let i = 0; i < 10; i++) noise(t + 1.2 + Math.random() * 1.2, 0.06, { vol: 0.16, freq: 700 + Math.random() * 1600, q: 1.2 });
  },
};
const sfxCache = {};
export function sfx(name) {
  if (!on('sfx')) return;
  const file = manifest.sfx?.[name];
  if (file) {
    const a = sfxCache[name] || (sfxCache[name] = new Audio('audio/sfx/' + file));
    try { a.currentTime = 0; a.volume = 0.8; a.play().catch(() => {}); } catch { /* ignore */ }
    return;
  }
  const c = ac(); if (!c || !SYNTH[name]) return;
  SYNTH[name](c.currentTime + 0.01);
}

// ---------- music ----------
// Each key has a mood: a mode, a tempo and a plucked or soft voice. Used until a recorded track is installed.
const MOODS = {
  main:    { root: 196, scale: [0, 2, 3, 5, 7, 9, 10], bpm: 72, wave: 'triangle', beats: 3 },   // calm, medieval, Dorian
  quiz:    { root: 220, scale: [0, 2, 4, 7, 9], bpm: 96, wave: 'triangle', beats: 4 },
  coconut: { root: 262, scale: [0, 2, 4, 7, 9], bpm: 104, wave: 'sine', beats: 4 },
  lava:    { root: 147, scale: [0, 1, 4, 5, 7, 8, 10], bpm: 88, wave: 'sawtooth', beats: 4 },
  forest:  { root: 175, scale: [0, 2, 3, 5, 7, 8, 10], bpm: 66, wave: 'sine', beats: 3 },
  jungle:  { root: 196, scale: [0, 2, 4, 5, 7, 9, 10], bpm: 100, wave: 'triangle', beats: 4 },
  misty:   { root: 165, scale: [0, 2, 3, 7, 8], bpm: 56, wave: 'sine', beats: 4 },
  giant:   { root: 131, scale: [0, 2, 4, 5, 7, 9, 11], bpm: 80, wave: 'square', beats: 2 },
  wisdom:  { root: 220, scale: [0, 2, 3, 5, 7, 9, 10], bpm: 84, wave: 'triangle', beats: 3 },
  story:   { root: 175, scale: [0, 2, 4, 7, 9], bpm: 54, wave: 'sine', beats: 4 },
  kart:    { root: 247, scale: [0, 2, 4, 5, 7, 9, 11], bpm: 138, wave: 'square', beats: 4 },
};
let currentKey = null, pendingMusic = null, musicEl = null, loopTimer = null, step = 0, nextAt = 0;
function stopMusic() {
  if (musicEl) { musicEl.pause(); musicEl = null; }
  if (loopTimer) { clearInterval(loopTimer); loopTimer = null; }
}
function pluck(freq, t, dur, wave, vol) {
  const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
  o.type = wave; o.frequency.value = freq; f.type = 'lowpass'; f.frequency.setValueAtTime(2200, t); f.frequency.exponentialRampToValueAtTime(500, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(f).connect(g).connect(musicGain); o.start(t); o.stop(t + dur + 0.05);
}
export function music(key) {
  if (key === currentKey) return;
  stopMusic(); currentKey = key;
  if (!key || !on('music')) return;
  const file = manifest.music?.[key];
  if (file) {
    musicEl = new Audio('audio/music/' + file); musicEl.loop = true; musicEl.volume = ducked ? 0.12 : 0.4;
    musicEl.play().catch(() => { pendingMusic = key; });
    return;
  }
  if (!ctx || ctx.state !== 'running') { pendingMusic = key; if (!ctx) return; }
  const m = MOODS[key] || MOODS.main, beat = 60 / m.bpm;
  const note = deg => m.root * Math.pow(2, (m.scale[((deg % m.scale.length) + m.scale.length) % m.scale.length] + 12 * Math.floor(deg / m.scale.length)) / 12);
  let phrase = 0, walk = 0;
  step = 0; nextAt = ctx.currentTime + 0.1;
  loopTimer = setInterval(() => {
    if (!ctx || ctx.state !== 'running') return;
    while (nextAt < ctx.currentTime + 0.25) {
      const b = step % m.beats;
      if (b === 0) { phrase = [0, 3, 4, 2, 0, 5, 3, 4][Math.floor(step / m.beats) % 8]; pluck(note(phrase) / 2, nextAt, beat * m.beats, 'sine', 0.16); }
      walk = Math.max(-2, Math.min(9, walk + [-2, -1, 1, 1, 2, 0][Math.floor(Math.random() * 6)]));
      const wv = m.wave === 'square' || m.wave === 'sawtooth' ? 0.035 : 0.09;
      if (Math.random() > 0.22) pluck(note(phrase + (b === 0 ? 2 : walk)), nextAt, beat * 1.6, m.wave, wv);
      if (b === m.beats - 1 && Math.random() > 0.5) pluck(note(phrase + walk + 2), nextAt + beat / 2, beat, m.wave, wv * 0.8);
      nextAt += beat; step++;
    }
  }, 80);
}
export function refreshMusic() { const k = currentKey; currentKey = null; music(k); }
let ducked = false;
function duck(v) {
  ducked = v;
  if (musicEl) musicEl.volume = v ? 0.12 : 0.4;
  if (musicGain && ctx) musicGain.gain.setTargetAtTime(v ? 0.14 : 0.5, ctx.currentTime, 0.2);
}

// ---------- voice ----------
// Story narration is recorded: one mp3 per chapter in audio/story/<lang>/, played through `track`.
// Anything without a recording (quiz prompts, a chapter not recorded yet) uses the device's own voice.
export const track = new Audio(); track.preload = 'metadata';
let voiceToken = 0, trackSrc = '';
export function stopVoice() {
  voiceToken++;
  try { track.pause(); } catch { /* ignore */ }
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  duck(false);
}
// Storybook narration plays a little faster than it was recorded (pitch is kept).
const RATE = { en: 1.2, th: 1, zh: 1.1 };   // the 14 Dec Thai cast already reads about 1.17x faster than the first Thai recording
/** Play a chapter recording from `time` seconds. Resolves false when voice is off or the file cannot play. */
export async function playTrack(src, time) {
  if (!on('voice')) return false;
  stopVoice(); const tok = voiceToken;
  ac();
  try {
    if (trackSrc !== src) { trackSrc = src; track.src = src; }
    if (track.readyState < 1) await new Promise((res, rej) => { track.addEventListener('loadedmetadata', res, { once: true }); track.addEventListener('error', rej, { once: true }); });
    if (tok !== voiceToken) return false;
    track.currentTime = time;
    track.preservesPitch = true;
    track.playbackRate = RATE[(src.match(/story\/(\w+)\//) || [])[1]] || 1;
    duck(true);
    await track.play();
    return tok === voiceToken;
  } catch { if (tok === voiceToken) { duck(false); trackSrc = ''; } return false; }
}
export const voiceOn = () => on('voice');
const VOICE_LANG = { en: 'en-US', th: 'th-TH', zh: 'zh-CN' };
function deviceVoice(lang) {
  if (!('speechSynthesis' in window)) return null;
  const want = VOICE_LANG[lang].toLowerCase(), vs = speechSynthesis.getVoices();
  return vs.find(v => v.lang.toLowerCase().replace('_', '-') === want) || vs.find(v => v.lang.toLowerCase().startsWith(lang)) || null;
}
export const hasDeviceVoice = lang => !!deviceVoice(lang);
function speak(text, lang, { rate = 0.95, pitch = 1 } = {}, tok) {
  return new Promise(res => {
    if (!('speechSynthesis' in window)) return res(false);
    const u = new SpeechSynthesisUtterance(text.replace(/[“”"]/g, ''));
    const v = deviceVoice(lang); if (v) u.voice = v;
    u.lang = VOICE_LANG[lang]; u.rate = rate; u.pitch = pitch;
    u.onend = () => res(true); u.onerror = () => res(false);
    if (tok !== voiceToken) return res(false);
    speechSynthesis.speak(u);
    // some browsers never fire onend for an unsupported language
    setTimeout(() => res(false), Math.max(4000, text.length * 220));
  });
}
/** Say one line with the device voice. opts.tts = {rate,pitch}. Resolves 'device', 'none' or 'stopped'. */
export async function say(text, lang, opts = {}) {
  if (!on('voice')) return 'none';
  stopVoice(); const tok = voiceToken;
  ac(); duck(true);
  const ok = await speak(text, lang, opts.tts, tok);
  if (tok === voiceToken) duck(false);
  return tok === voiceToken ? (ok ? 'device' : 'none') : 'stopped';
}
if ('speechSynthesis' in window) speechSynthesis.getVoices();
