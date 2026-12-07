// Procedural sound effects with WebAudio. No asset files needed.

let ctx = null;
let master = null;
let noiseBuf = null;
let beamNode = null;
let engineNode = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = 0.5;
  const comp = ctx.createDynamicsCompressor();
  master.connect(comp).connect(ctx.destination);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startAmbience();
}

function noiseSource() {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf; s.loop = true;
  return s;
}

function startAmbience() {
  // low station hum
  const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 55;
  const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = 82.6;
  const g = ctx.createGain(); g.gain.value = 0.035;
  o.connect(g); o2.connect(g); g.connect(master);
  o.start(); o2.start();
  // engine rumble (driven by setEngine)
  const n = noiseSource();
  const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 200;
  const eg = ctx.createGain(); eg.gain.value = 0;
  n.connect(f).connect(eg).connect(master); n.start();
  engineNode = { gain: eg, filter: f };
}

export function setEngine(level) {
  if (!ctx || !engineNode) return;
  const t = ctx.currentTime;
  engineNode.gain.gain.setTargetAtTime(0.02 + level * 0.18, t, 0.1);
  engineNode.filter.frequency.setTargetAtTime(150 + level * 500, t, 0.1);
}

export function setBeam(on) {
  if (!ctx) return;
  if (on && !beamNode) {
    const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 210;
    const lfo = ctx.createOscillator(); lfo.frequency.value = 28;
    const lg = ctx.createGain(); lg.gain.value = 18; lfo.connect(lg).connect(o.frequency);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2;
    const g = ctx.createGain(); g.gain.value = 0; g.gain.setTargetAtTime(0.09, ctx.currentTime, 0.02);
    o.connect(f).connect(g).connect(master); o.start(); lfo.start();
    beamNode = { o, lfo, g };
  } else if (!on && beamNode) {
    const b = beamNode; beamNode = null;
    b.g.gain.setTargetAtTime(0, ctx.currentTime, 0.03);
    b.o.stop(ctx.currentTime + 0.2); b.lfo.stop(ctx.currentTime + 0.2);
  }
}

function env(g, a, peak, decay) {
  const t = ctx.currentTime;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + decay);
}

export function sfx(name, vol = 1) {
  if (!ctx) return;
  const t = ctx.currentTime;
  const g = ctx.createGain(); g.connect(master);
  if (name === 'explosion' || name === 'bigexplosion') {
    const big = name === 'bigexplosion';
    const n = noiseSource();
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(big ? 1400 : 2200, t); f.frequency.exponentialRampToValueAtTime(60, t + (big ? 2.2 : 1.1));
    n.connect(f).connect(g); env(g, 0.005, 0.7 * vol, big ? 2.4 : 1.2); n.start(); n.stop(t + 2.6);
  } else if (name === 'torpedo') {
    const o = ctx.createOscillator(); o.type = 'square';
    o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(120, t + 0.45);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1800;
    o.connect(f).connect(g); env(g, 0.01, 0.22 * vol, 0.5); o.start(); o.stop(t + 0.6);
  } else if (name === 'enemyfire') {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(520, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.18);
    o.connect(g); env(g, 0.005, 0.06 * vol, 0.2); o.start(); o.stop(t + 0.25);
  } else if (name === 'turret') {
    const o = ctx.createOscillator(); o.type = 'triangle';
    o.frequency.setValueAtTime(1400, t); o.frequency.exponentialRampToValueAtTime(300, t + 0.25);
    o.connect(g); env(g, 0.005, 0.07 * vol, 0.3); o.start(); o.stop(t + 0.35);
  } else if (name === 'hit') {
    const n = noiseSource(); const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 800;
    n.connect(f).connect(g); env(g, 0.002, 0.25 * vol, 0.15); n.start(); n.stop(t + 0.2);
  } else if (name === 'build') {
    [440, 554, 659].forEach((fr, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr;
      const gg = ctx.createGain(); gg.connect(master);
      gg.gain.setValueAtTime(0, t + i * 0.08); gg.gain.linearRampToValueAtTime(0.12 * vol, t + i * 0.08 + 0.01); gg.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.08 + 0.4);
      o.connect(gg); o.start(t + i * 0.08); o.stop(t + i * 0.08 + 0.5);
    });
  } else if (name === 'alert') {
    for (let i = 0; i < 3; i++) {
      const o = ctx.createOscillator(); o.type = 'square';
      o.frequency.setValueAtTime(620, t + i * 0.5); o.frequency.linearRampToValueAtTime(880, t + i * 0.5 + 0.3);
      const gg = ctx.createGain(); gg.connect(master);
      gg.gain.setValueAtTime(0, t + i * 0.5); gg.gain.linearRampToValueAtTime(0.06 * vol, t + i * 0.5 + 0.02); gg.gain.linearRampToValueAtTime(0, t + i * 0.5 + 0.35);
      o.connect(gg); o.start(t + i * 0.5); o.stop(t + i * 0.5 + 0.4);
    }
  } else if (name === 'click') {
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 1200;
    o.connect(g); env(g, 0.002, 0.05 * vol, 0.06); o.start(); o.stop(t + 0.1);
  } else if (name === 'dock') {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(300, t); o.frequency.exponentialRampToValueAtTime(600, t + 0.3);
    o.connect(g); env(g, 0.01, 0.12 * vol, 0.5); o.start(); o.stop(t + 0.6);
  } else if (name === 'error') {
    const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 180;
    o.connect(g); env(g, 0.005, 0.06 * vol, 0.2); o.start(); o.stop(t + 0.25);
  } else if (name === 'warpcharge') {
    const o = ctx.createOscillator(); o.type = 'sawtooth';
    o.frequency.setValueAtTime(60, t); o.frequency.exponentialRampToValueAtTime(420, t + 3);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.setValueAtTime(300, t); f.frequency.linearRampToValueAtTime(2400, t + 3);
    o.connect(f).connect(g); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12 * vol, t + 2.5); g.gain.linearRampToValueAtTime(0, t + 3.4);
    o.start(); o.stop(t + 3.5);
  } else if (name === 'warpjump') {
    const n = noiseSource(); const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 0.8;
    f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(200, t + 1.5);
    n.connect(f).connect(g); env(g, 0.01, 0.6 * vol, 1.6); n.start(); n.stop(t + 1.8);
  } else if (name === 'warpexit') {
    const o = ctx.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(80, t + 0.8);
    o.connect(g); env(g, 0.01, 0.2 * vol, 0.9); o.start(); o.stop(t + 1);
  } else if (name === 'chest') {
    [523, 659, 784, 1047].forEach((fr, i) => {
      const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = fr;
      const gg = ctx.createGain(); gg.connect(master);
      gg.gain.setValueAtTime(0, t + i * 0.09); gg.gain.linearRampToValueAtTime(0.12 * vol, t + i * 0.09 + 0.01); gg.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.09 + 0.6);
      o.connect(gg); o.start(t + i * 0.09); o.stop(t + i * 0.09 + 0.7);
    });
  } else if (name === 'quest') {
    [392, 523, 659, 784].forEach((fr, i) => {
      const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = fr;
      const gg = ctx.createGain(); gg.connect(master);
      gg.gain.setValueAtTime(0, t + i * 0.12); gg.gain.linearRampToValueAtTime(0.14 * vol, t + i * 0.12 + 0.01); gg.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.5);
      o.connect(gg); o.start(t + i * 0.12); o.stop(t + i * 0.12 + 0.6);
    });
  } else {
    g.disconnect();
  }
}
