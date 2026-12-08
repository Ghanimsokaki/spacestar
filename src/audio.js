// Spacestar audio: a generative ambient score, a reverb hall, and positional sound effects.
// Everything is synthesized with WebAudio — there are no audio files.

let ctx = null;
let master, musicBus, sfxBus, reverb, reverbSend, raidBus, windGain, windFilter;
let noiseBuf = null;
let beamNode = null;
let engineNode = null;
let listener = null;
let musicOn = false;
let schedTimer = null;

const vol = { music: 0.7, sfx: 0.8 };
try {
  const v = JSON.parse(localStorage.getItem('spacestar-volume') || 'null');
  if (v) { vol.music = v.music ?? vol.music; vol.sfx = v.sfx ?? vol.sfx; }
} catch { /* ignore */ }

// ---------------------------------------------------------------- moods (MIDI notes)
// Each mood is a slow chord progression; bells pick notes from the current chord.
const MOODS = {
  home: { chords: [[50, 57, 64, 66, 71], [47, 54, 62, 64, 69], [43, 50, 57, 62, 66], [45, 52, 59, 61, 66]], bells: 0.55, bright: 1 },
  ice: { chords: [[52, 59, 66, 67, 71], [48, 55, 62, 64, 71], [50, 57, 64, 66, 69], [47, 54, 62, 66, 71]], bells: 0.75, bright: 1.3 },
  moon: { chords: [[48, 55, 62, 64, 67], [45, 52, 59, 60, 64], [41, 48, 55, 60, 64], [43, 50, 57, 59, 62]], bells: 0.45, bright: 0.9 },
  wrecks: { chords: [[45, 52, 57, 60, 64], [41, 48, 53, 57, 60], [43, 50, 55, 59, 62], [40, 47, 52, 55, 59]], bells: 0.35, bright: 0.7 },
  veil: { chords: [[49, 56, 61, 64, 68], [45, 52, 57, 61, 64], [47, 54, 59, 62, 66], [44, 51, 56, 59, 63]], bells: 0.5, bright: 0.8 },
  planet: { chords: [[41, 48, 55, 57, 64], [46, 53, 60, 62, 65], [43, 50, 57, 60, 65], [45, 52, 57, 60, 64]], bells: 0.6, bright: 1.1 },
  title: { chords: [[50, 57, 62, 66, 69], [46, 53, 58, 62, 65], [43, 50, 55, 62, 67], [45, 52, 57, 61, 64]], bells: 0.5, bright: 1 },
};
let mood = 'title';
let chordIdx = 0;
let nextChord = 0;
let nextBell = 0;
let nextBeat = 0;
let raidLevel = 0;
let activeVoices = [];

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();

  master = ctx.createGain();
  master.gain.value = 0.9;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16; comp.knee.value = 12; comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);

  musicBus = ctx.createGain();
  sfxBus = ctx.createGain();
  musicBus.connect(master);
  sfxBus.connect(master);

  // a long, soft stereo hall made from shaped noise
  reverb = ctx.createConvolver();
  reverb.buffer = makeImpulse(4.2, 3.2);
  reverbSend = ctx.createGain();
  reverbSend.gain.value = 1;
  const reverbOut = ctx.createGain();
  reverbOut.gain.value = 0.55;
  reverbSend.connect(reverb).connect(reverbOut).connect(master);

  raidBus = ctx.createGain();
  raidBus.gain.value = 0;
  raidBus.connect(musicBus);

  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;

  applyVolumes();
  startBeds();
}

function makeImpulse(seconds, decay) {
  const len = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) {
      const t = i / len;
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < 400 ? i / 400 : 1);
    }
  }
  return buf;
}

function noiseSource() {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf; s.loop = true;
  return s;
}

function applyVolumes() {
  if (!ctx) return;
  const t = ctx.currentTime;
  musicBus.gain.setTargetAtTime(musicOn ? vol.music * 0.55 : 0, t, 0.6);
  sfxBus.gain.setTargetAtTime(vol.sfx, t, 0.05);
}

export function setVolumes(v) {
  Object.assign(vol, v);
  try { localStorage.setItem('spacestar-volume', JSON.stringify(vol)); } catch { /* ignore */ }
  applyVolumes();
}
export const getVolumes = () => ({ ...vol });

// ---------------------------------------------------------------- continuous beds (engine, wind, station hum)
function startBeds() {
  // engine rumble driven by setEngine
  const n = noiseSource();
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200;
  const eg = ctx.createGain(); eg.gain.value = 0;
  n.connect(f).connect(eg).connect(sfxBus); n.start();
  engineNode = { gain: eg, filter: f };

  // atmospheric wind driven by setWind
  const wn = noiseSource();
  windFilter = ctx.createBiquadFilter(); windFilter.type = 'bandpass'; windFilter.frequency.value = 500; windFilter.Q.value = 0.6;
  windGain = ctx.createGain(); windGain.gain.value = 0;
  const wl = ctx.createOscillator(); wl.frequency.value = 0.13;
  const wlg = ctx.createGain(); wlg.gain.value = 240;
  wl.connect(wlg).connect(windFilter.frequency); wl.start();
  wn.connect(windFilter).connect(windGain).connect(sfxBus);
  windGain.connect(reverbSend);
  wn.start();
}

export function setEngine(level) {
  if (!ctx || !engineNode) return;
  const t = ctx.currentTime;
  engineNode.gain.gain.setTargetAtTime(0.02 + level * 0.16, t, 0.1);
  engineNode.filter.frequency.setTargetAtTime(140 + level * 480, t, 0.1);
}

export function setWind(level) {
  if (!ctx) return;
  const t = ctx.currentTime;
  windGain.gain.setTargetAtTime(Math.min(1, level) * 0.5, t, 0.3);
}

// ---------------------------------------------------------------- generative score
export function startMusic() {
  if (!ctx) return;
  musicOn = true;
  applyVolumes();
  if (!schedTimer) {
    nextChord = ctx.currentTime + 0.1;
    nextBell = ctx.currentTime + 2.5;
    nextBeat = ctx.currentTime + 0.5;
    schedTimer = setInterval(schedule, 200);
  }
}

export function stopMusic() {
  musicOn = false;
  applyVolumes();
}

export const isMusicOn = () => musicOn;

export function setMood(name) {
  if (!MOODS[name] || name === mood) return;
  mood = name;
  chordIdx = 0;
  if (!ctx) return;
  // fade the old chord out and bring the new mood in within a couple of seconds
  const t = ctx.currentTime;
  for (const v of activeVoices) { v.gain.gain.cancelScheduledValues(t); v.gain.gain.setTargetAtTime(0, t, 1.2); }
  activeVoices = [];
  nextChord = Math.min(nextChord, t + 1.2);
}

export function setRaid(on) {
  raidLevel = on ? 1 : 0;
  if (ctx) raidBus.gain.setTargetAtTime(on ? 0.9 : 0, ctx.currentTime, 1.5);
}

function schedule() {
  if (!ctx || !musicOn) return;
  const now = ctx.currentTime;
  const M = MOODS[mood];
  const ahead = now + 0.6;
  if (nextChord < ahead) {
    const chord = M.chords[chordIdx % M.chords.length];
    const dur = 9 + Math.random() * 3;
    playChord(chord, nextChord, dur, M.bright);
    chordIdx++;
    nextChord += dur;
  }
  if (nextBell < ahead) {
    const chord = M.chords[(chordIdx - 1 + M.chords.length) % M.chords.length];
    // short phrases of 1–3 bell notes from the current chord, an octave or two up
    const n = Math.random() < 0.3 ? 3 : Math.random() < 0.5 ? 2 : 1;
    let t = nextBell;
    for (let i = 0; i < n; i++) {
      const note = chord[1 + Math.floor(Math.random() * (chord.length - 1))] + (Math.random() < 0.6 ? 12 : 24);
      bell(note, t, 0.07 + Math.random() * 0.05);
      t += 0.28 + Math.random() * 0.4;
    }
    nextBell = t + (1.6 + Math.random() * 3.5) / M.bells;
  }
  if (raidLevel > 0 && nextBeat < ahead) {
    // tense pulse during raids: low drum + ticking + bass ostinato
    const beat = 60 / 96;
    for (let i = 0; i < 4; i++) {
      const t = nextBeat + i * beat;
      drum(t, i === 0 ? 1 : 0.6);
      tick(t + beat / 2);
      bass(MOODS[mood].chords[(chordIdx - 1 + 4) % 4][0] - 12 + (i === 3 ? 1 : 0), t, beat * 0.9);
    }
    nextBeat += beat * 4;
  } else if (raidLevel === 0) nextBeat = Math.max(nextBeat, now);
}

function playChord(chord, t, dur, bright) {
  const voices = [];
  chord.forEach((m, i) => {
    const out = ctx.createGain();
    out.gain.value = 0;
    const filt = ctx.createBiquadFilter(); filt.type = 'lowpass'; filt.Q.value = 0.8;
    filt.frequency.setValueAtTime(380 * bright, t);
    filt.frequency.linearRampToValueAtTime((900 + i * 180) * bright, t + dur * 0.5);
    filt.frequency.linearRampToValueAtTime(420 * bright, t + dur + 4);
    const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    if (pan) pan.pan.value = (i / (chord.length - 1) - 0.5) * 1.2;
    const level = (i === 0 ? 0.11 : 0.065) / Math.sqrt(chord.length / 4);
    out.gain.setValueAtTime(0, t);
    out.gain.linearRampToValueAtTime(level, t + 3.5);
    out.gain.setValueAtTime(level, t + dur);
    out.gain.linearRampToValueAtTime(0, t + dur + 5);
    const oscs = [];
    for (const det of i === 0 ? [0] : [-7, 6]) {
      const o = ctx.createOscillator();
      o.type = i === 0 ? 'triangle' : 'sawtooth';
      o.frequency.value = mtof(m);
      o.detune.value = det;
      o.connect(filt);
      o.start(t); o.stop(t + dur + 5.2);
      oscs.push(o);
    }
    filt.connect(out);
    if (pan) { out.connect(pan); pan.connect(musicBus); pan.connect(reverbSend); }
    else { out.connect(musicBus); out.connect(reverbSend); }
    voices.push({ gain: out, oscs });
  });
  activeVoices = voices;
}

// FM bell: a sine carrier modulated at an inharmonic ratio, with a long tail into the reverb
function bell(m, t, level) {
  const f = mtof(m);
  const car = ctx.createOscillator(); car.type = 'sine'; car.frequency.value = f;
  const mod = ctx.createOscillator(); mod.type = 'sine'; mod.frequency.value = f * 3.5;
  const idx = ctx.createGain();
  idx.gain.setValueAtTime(f * 1.6, t); idx.gain.exponentialRampToValueAtTime(f * 0.05, t + 2.2);
  mod.connect(idx).connect(car.frequency);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 3.2);
  const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  car.connect(g);
  if (pan) { pan.pan.value = Math.random() * 1.4 - 0.7; g.connect(pan); pan.connect(musicBus); pan.connect(reverbSend); }
  else { g.connect(musicBus); g.connect(reverbSend); }
  car.start(t); mod.start(t); car.stop(t + 3.3); mod.stop(t + 3.3);
}

function drum(t, v) {
  const o = ctx.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.35);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.5 * v, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.5);
  o.connect(g).connect(raidBus); g.connect(reverbSend);
  o.start(t); o.stop(t + 0.55);
}
function tick(t) {
  const n = noiseSource(); const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 6000;
  const g = ctx.createGain(); g.gain.setValueAtTime(0.05, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.05);
  n.connect(f).connect(g).connect(raidBus);
  n.start(t); n.stop(t + 0.06);
}
function bass(m, t, d) {
  const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m);
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(160, t + d);
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
  o.connect(f).connect(g).connect(raidBus);
  o.start(t); o.stop(t + d + 0.05);
}

// ---------------------------------------------------------------- sound effects
export function setListener(camera) { listener = camera; }

// play an effect at a world position: distance attenuation + stereo panning from the camera's point of view
export function sfxAt(name, pos, volume = 1) {
  if (!ctx || !listener) return;
  const cp = listener.position;
  const dx = pos.x - cp.x, dy = pos.y - cp.y, dz = pos.z - cp.z;
  const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  const att = 1 / (1 + Math.pow(d / 260, 1.4));
  if (att < 0.03) return;
  // camera right vector = column 0 of its world matrix
  const e = listener.matrixWorld.elements;
  const pan = d > 1 ? Math.max(-1, Math.min(1, (dx * e[0] + dy * e[1] + dz * e[2]) / d)) * 0.85 : 0;
  sfx(name, volume * att, pan, Math.min(0.6, 0.15 + d / 2000));
}

export function setBeam(on) {
  if (!ctx) return;
  if (on && !beamNode) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 210;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 420.5;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 28;
    const lg = ctx.createGain(); lg.gain.value = 18; lfo.connect(lg).connect(o.frequency);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(0.08, ctx.currentTime, 0.02);
    o.connect(f); o2.connect(f); f.connect(g); g.connect(sfxBus); g.connect(reverbSend);
    o.start(); o2.start(); lfo.start();
    beamNode = { o, o2, lfo, g };
  } else if (!on && beamNode) {
    const b = beamNode; beamNode = null;
    const t = ctx.currentTime;
    b.g.gain.setTargetAtTime(0, t, 0.03);
    b.o.stop(t + 0.2); b.o2.stop(t + 0.2); b.lfo.stop(t + 0.2);
  }
}

function env(g, a, peak, decay, t = ctx.currentTime) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + decay);
}

function tone(type, f0, f1, dur, peak, out, t = ctx.currentTime, attack = 0.005) {
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  env(g, attack, peak, dur, t);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + attack + dur + 0.05);
  return g;
}

export function sfx(name, volume = 1, panV = 0, wet = 0.2) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const out = ctx.createGain(); out.gain.value = volume;
  if (ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = panV; out.connect(p); p.connect(sfxBus); }
  else out.connect(sfxBus);
  const send = ctx.createGain(); send.gain.value = wet; out.connect(send); send.connect(reverbSend);

  switch (name) {
    case 'explosion':
    case 'bigexplosion': {
      const big = name === 'bigexplosion';
      // crack + rolling noise + deep thump
      const n = noiseSource();
      const f = ctx.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(big ? 2400 : 3200, t); f.frequency.exponentialRampToValueAtTime(50, t + (big ? 2.6 : 1.3));
      const g = ctx.createGain(); env(g, 0.004, big ? 0.85 : 0.6, big ? 2.8 : 1.4);
      n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 3);
      tone('sine', big ? 70 : 110, 28, big ? 1.6 : 0.8, big ? 0.9 : 0.6, out);
      break;
    }
    case 'torpedo':
      tone('square', 900, 120, 0.45, 0.16, out);
      tone('sine', 300, 60, 0.6, 0.25, out);
      break;
    case 'enemyfire':
      tone('sawtooth', 560, 130, 0.18, 0.06, out);
      break;
    case 'turret':
      tone('triangle', 1500, 280, 0.25, 0.07, out);
      tone('sine', 2400, 900, 0.12, 0.03, out);
      break;
    case 'hit': {
      const n = noiseSource(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.7;
      const g = ctx.createGain(); env(g, 0.002, 0.3, 0.18);
      n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 0.25);
      tone('sine', 220, 90, 0.2, 0.2, out);
      break;
    }
    case 'build':
      [62, 66, 69, 74].forEach((m, i) => tone('triangle', mtof(m), mtof(m), 0.6, 0.1, out, t + i * 0.08, 0.01));
      break;
    case 'alert':
      for (let i = 0; i < 3; i++) {
        tone('square', 620, 880, 0.32, 0.05, out, t + i * 0.55, 0.02);
        tone('sine', 310, 440, 0.32, 0.06, out, t + i * 0.55, 0.02);
      }
      break;
    case 'click':
      tone('sine', 1300, 1300, 0.05, 0.04, out);
      break;
    case 'dock':
      tone('sine', mtof(62), mtof(69), 0.35, 0.12, out);
      tone('sine', mtof(74), mtof(74), 0.6, 0.05, out, t + 0.2, 0.02);
      break;
    case 'error':
      tone('square', 180, 160, 0.2, 0.05, out);
      break;
    case 'warpcharge': {
      const o = ctx.createOscillator(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(55, t); o.frequency.exponentialRampToValueAtTime(440, t + 3.2);
      const o2 = ctx.createOscillator(); o2.type = 'sine';
      o2.frequency.setValueAtTime(110, t); o2.frequency.exponentialRampToValueAtTime(880, t + 3.2);
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(250, t); f.frequency.linearRampToValueAtTime(2800, t + 3.2);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14, t + 2.8); g.gain.linearRampToValueAtTime(0, t + 3.5);
      o.connect(f); o2.connect(f); f.connect(g).connect(out);
      o.start(t); o2.start(t); o.stop(t + 3.6); o2.stop(t + 3.6);
      break;
    }
    case 'warpjump': {
      const n = noiseSource(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8;
      f.frequency.setValueAtTime(3200, t); f.frequency.exponentialRampToValueAtTime(180, t + 1.6);
      const g = ctx.createGain(); env(g, 0.01, 0.55, 1.7);
      n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 1.9);
      tone('sine', 140, 40, 1.2, 0.5, out);
      break;
    }
    case 'warpexit':
      tone('sine', 900, 80, 0.8, 0.18, out);
      tone('triangle', mtof(74), mtof(62), 0.9, 0.06, out, t + 0.1, 0.02);
      break;
    case 'chest':
      [72, 76, 79, 84].forEach((m, i) => { tone('triangle', mtof(m), mtof(m), 0.7, 0.1, out, t + i * 0.09, 0.01); });
      bell(96, t + 0.4, 0.05);
      break;
    case 'quest':
      [67, 72, 76, 79].forEach((m, i) => tone('sine', mtof(m), mtof(m), 0.6, 0.12, out, t + i * 0.12, 0.01));
      break;
    case 'entry': {
      // atmospheric entry roar
      const n = noiseSource(); const f = ctx.createBiquadFilter(); f.type = 'lowpass';
      f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(2200, t + 2.5); f.frequency.linearRampToValueAtTime(400, t + 4.5);
      const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.7, t + 2.2); g.gain.linearRampToValueAtTime(0, t + 4.8);
      n.connect(f).connect(g).connect(out); n.start(t); n.stop(t + 5);
      tone('sine', 60, 35, 4.5, 0.4, out, t, 1.5);
      break;
    }
    case 'touchdown':
      tone('sine', 120, 50, 0.4, 0.4, out);
      tone('triangle', mtof(69), mtof(69), 0.5, 0.06, out, t + 0.15, 0.01);
      break;
    default:
      out.disconnect();
  }
}
