'use strict';
/* ===== Tiện ích chung & WebAudio ===== */
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (a) => a[Math.floor(Math.random() * a.length)];
export const $ = (s, r = document) => r.querySelector(s);
export const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};
export const ico = (id, cls = '') => `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${id}"/></svg>`;
export function angDiff(a, b) {
  let d = (a - b) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
export function lerpAngle(a, b, t) { return a + angDiff(b, a) * clamp(t, 0, 1); }
export function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash2(x, y, s = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x, y, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash2(xi, yi, s), hash2(xi + 1, yi, s), u), lerp(hash2(xi, yi + 1, s), hash2(xi + 1, yi + 1, s), u), v);
}
export function fbm(x, y, s = 0, o = 4) {
  let a = 0.5, f = 1, t = 0, n = 0;
  for (let i = 0; i < o; i++) { t += a * vnoise(x * f, y * f, s + i * 17); n += a; a *= 0.5; f *= 2; }
  return t / n;
}
export function fmtTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), ss = s % 60;
  const pad = (n) => (n < 10 ? '0' + n : '' + n);
  return h ? `${h}:${pad(m)}:${pad(ss)}` : `${pad(m)}:${pad(ss)}`;
}
export function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const r = clamp((n >> 16) + amt, 0, 255), g = clamp(((n >> 8) & 255) + amt, 0, 255), b = clamp((n & 255) + amt, 0, 255);
  return `rgb(${r},${g},${b})`;
}

/* ===== Tổng hợp âm thanh WebAudio ===== */
export const SFX = (() => {
  let ctx = null, master, sfxG, musG, noiseBuf, mode = null, timer = null, step = 0, nextT = 0, muted = false;
  const vol = { sfx: 0.7, mus: 0.6 };
  const MODES = {
    title: { root: 174.6, scale: [0, 3, 5, 7, 10, 12], bass: [0, -4, -2, -5], bpm: 64, type: 'triangle' },
    village: { root: 196, scale: [0, 2, 4, 7, 9, 12], bass: [0, -3, -5, -3], bpm: 80, type: 'triangle' },
    field: { root: 220, scale: [0, 3, 5, 7, 10], bass: [0, -2, -4, -5], bpm: 74, type: 'triangle' },
    swamp: { root: 164.8, scale: [0, 1, 5, 7, 8], bass: [0, -1, -4, -5], bpm: 56, type: 'sine' },
    dungeon: { root: 130.8, scale: [0, 2, 3, 7, 8], bass: [0, -2, -4, -2], bpm: 52, type: 'sine' },
    boss: { root: 110, scale: [0, 1, 4, 5, 7, 8], bass: [0, 0, -2, 1], bpm: 136, type: 'sawtooth' },
  };
  function init() {
    if (ctx) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = muted ? 0 : 0.85; master.connect(ctx.destination);
    sfxG = ctx.createGain(); sfxG.gain.value = vol.sfx; sfxG.connect(master);
    musG = ctx.createGain(); musG.gain.value = vol.mus * 0.28; musG.connect(master);
    const d = ctx.createDelay(); d.delayTime.value = 0.34;
    const fb = ctx.createGain(); fb.gain.value = 0.36;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1750;
    d.connect(lp); lp.connect(fb); fb.connect(d); musG.connect(d); lp.connect(master);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }
  function tone(f, d, type = 'sine', v = 0.2, slide = 0, when = 0, dest) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, f + slide), t + d);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + 0.014);
    g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(dest || sfxG);
    o.start(t); o.stop(t + d + 0.05);
  }
  function noise(d, v = 0.2, f = 2000, when = 0, type = 'lowpass', dest) {
    if (!ctx) return;
    const t = ctx.currentTime + when;
    const s = ctx.createBufferSource(); s.buffer = noiseBuf;
    const fl = ctx.createBiquadFilter(); fl.type = type; fl.frequency.value = f;
    const g = ctx.createGain();
    g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(fl); fl.connect(g); g.connect(dest || sfxG);
    s.start(t, Math.random() * 0.5); s.stop(t + d + 0.05);
  }
  const lib = {
    swing: () => { noise(0.14, 0.17, 1900, 0, 'bandpass'); tone(290, 0.1, 'triangle', 0.05, 220); },
    hit: () => { noise(0.1, 0.28, 950); tone(165, 0.12, 'square', 0.11, -95); },
    crit: () => { noise(0.2, 0.36, 1500); tone(540, 0.2, 'square', 0.11, -300); tone(95, 0.28, 'sawtooth', 0.2, -52); },
    kill: () => { tone(230, 0.26, 'sawtooth', 0.11, -160); noise(0.26, 0.24, 620); },
    hurt: () => { tone(140, 0.25, 'sawtooth', 0.2, -80); noise(0.2, 0.26, 520); },
    roll: () => noise(0.2, 0.13, 760, 0, 'bandpass'),
    shoot: () => { tone(720, 0.11, 'triangle', 0.09, -460); noise(0.07, 0.09, 3200, 0, 'highpass'); },
    fire: () => { noise(0.28, 0.18, 1200); tone(240, 0.22, 'sawtooth', 0.07, 180); },
    boom: () => { noise(0.45, 0.38, 460); tone(68, 0.45, 'sine', 0.32, -40); },
    ice: () => { tone(1220, 0.4, 'sine', 0.09, -700); tone(1820, 0.3, 'triangle', 0.05, -1000, 0.04); },
    thunder: () => { noise(0.55, 0.42, 2400, 0, 'highpass'); tone(58, 0.55, 'sawtooth', 0.28, -28); },
    skill: () => { tone(330, 0.28, 'triangle', 0.13, 330); tone(660, 0.24, 'sine', 0.09, 300, 0.05); },
    ult: () => { tone(220, 0.5, 'sawtooth', 0.14, 440); tone(440, 0.55, 'triangle', 0.12, 440, 0.08); noise(0.5, 0.25, 1100, 0.1); },
    forge: () => { tone(980, 0.22, 'triangle', 0.22, -420); tone(1960, 0.35, 'sine', 0.1, -600, 0.01); noise(0.08, 0.25, 3400); },
    heal: () => { tone(523, 0.22, 'sine', 0.08, 120); tone(784, 0.28, 'triangle', 0.06, 160, 0.06); },
    pickup: () => tone(880, 0.1, 'triangle', 0.09, 400),
    coin: () => { tone(1320, 0.07, 'square', 0.05); tone(1760, 0.11, 'square', 0.05, 0, 0.055); },
    item: () => { tone(660, 0.12, 'triangle', 0.11); tone(990, 0.18, 'triangle', 0.11, 0, 0.09); tone(1320, 0.28, 'sine', 0.09, 0, 0.18); },
    potion: () => { for (let i = 0; i < 4; i++) tone(500 + i * 120, 0.12, 'sine', 0.09, 0, i * 0.055); },
    level: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.45, 'triangle', 0.15, 0, i * 0.1)); },
    phase: () => { tone(85, 1.1, 'sawtooth', 0.28, -28); tone(170, 0.9, 'square', 0.09, -90, 0.1); noise(0.9, 0.32, 600); },
    ui: () => tone(620, 0.05, 'triangle', 0.05, 90),
    blip: () => tone(380 + Math.random() * 70, 0.035, 'triangle', 0.025),
    quest: () => { [392, 523, 659].forEach((f, i) => tone(f, 0.34, 'triangle', 0.12, 0, i * 0.11)); },
    roar: () => { tone(72, 1.15, 'sawtooth', 0.32, -24); noise(1.05, 0.3, 420); },
    telegraph: () => tone(210, 0.17, 'sine', 0.055, 110),
    death: () => { tone(300, 1.2, 'sawtooth', 0.18, -240); noise(1, 0.18, 400); },
    open: () => { noise(0.18, 0.14, 820); tone(320, 0.28, 'triangle', 0.1, 320); },
    alert: () => tone(860, 0.09, 'triangle', 0.045, 220),
  };
  function play(n) { if (ctx && !muted && lib[n]) { try { lib[n](); } catch (e) { /* bỏ qua */ } } }
  function sched() {
    if (!ctx || !mode) return;
    const m = MODES[mode], sp = 60 / m.bpm / 2;
    if (nextT < ctx.currentTime) nextT = ctx.currentTime + 0.05;
    while (nextT < ctx.currentTime + 0.45) {
      const bar = Math.floor(step / 16), s = step % 16, w = nextT - ctx.currentTime, bs = m.bass[bar % m.bass.length];
      if (s % 8 === 0) tone((m.root / 2) * Math.pow(2, bs / 12), sp * 7, 'sine', 0.38, 0, w, musG);
      if (s === 0) [0, 2, 4].forEach((i) => tone(m.root * Math.pow(2, (m.scale[i % m.scale.length] + bs) / 12), sp * 15, 'triangle', 0.065, 0, w, musG));
      if (s % 2 === 0 && Math.random() < 0.6) {
        const idx = (s / 2 + bar * 3 + Math.floor(Math.random() * 3)) % m.scale.length;
        const oct = Math.random() < 0.28 ? 2 : 1;
        tone(m.root * oct * Math.pow(2, (m.scale[idx] + bs) / 12), sp * 2.2, m.type, mode === 'boss' ? 0.06 : 0.09, 0, w, musG);
      }
      if (mode === 'boss' && s % 4 === 0) {
        tone(58, 0.18, 'sine', 0.45, -28, w, musG);
        if (s % 8 === 4) noise(0.1, 0.13, 4800, w, 'highpass', musG);
      }
      nextT += sp; step++;
    }
  }
  function music(name) { if (!ctx || name === mode) return; mode = name; step = 0; if (!timer) timer = setInterval(sched, 120); }
  function setVol(k, v) { vol[k] = clamp(v, 0, 1); if (!ctx) return; if (k === 'sfx') sfxG.gain.value = vol.sfx; else musG.gain.value = vol.mus * 0.28; }
  function toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : 0.85; return muted; }
  return { init, resume, play, music, setVol, vol, tone, noise, toggleMute, isMuted: () => muted };
})();
