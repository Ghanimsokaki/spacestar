// Control options, touch controls (floating stick + throttle slider) and gamepad support.

const KEY = 'spacestar-controls';
const isTouchDevice = () => matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

export function loadControlSettings() {
  const d = { sens: 1, invert: false, throttleMode: isTouchDevice() ? 'cruise' : 'hold' };
  try { return { ...d, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return d; }
}

export function saveControlSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* ignore */ }
}

const dz = (v, d = 0.15) => (Math.abs(v) < d ? 0 : Math.sign(v) * (Math.abs(v) - d) / (1 - d));

export function setupControls({ input, $, game, onAction }) {
  const settings = loadControlSettings();
  input.sens = settings.sens;
  input.invert = settings.invert;
  input.throttleSet = settings.throttleMode === 'cruise' ? 0 : null;
  input.pad = null;
  input.padFire = false;
  input.padBoost = false;

  // ---------------------------------------------------------------- floating stick (left half of the screen)
  const zone = $('stick-zone'), base = $('stick'), knob = $('stick-knob');
  const R = 56;
  let sid = null, cx = 0, cy = 0;
  const place = (x, y) => { base.style.left = `${x}px`; base.style.top = `${y}px`; };
  zone.addEventListener('pointerdown', (e) => {
    if (sid !== null || game.mode !== 'flight') return;
    sid = e.pointerId;
    zone.setPointerCapture(sid);
    cx = e.clientX; cy = e.clientY;
    place(cx, cy);
    base.classList.add('active');
    input.stick.active = true;
  });
  zone.addEventListener('pointermove', (e) => {
    if (e.pointerId !== sid) return;
    let x = (e.clientX - cx) / R, y = (e.clientY - cy) / R;
    const l = Math.hypot(x, y);
    if (l > 1) {
      // drag the base along when the thumb goes past the edge, so steering never "hits a wall"
      cx += (x / l) * (l - 1) * R; cy += (y / l) * (l - 1) * R; x /= l; y /= l;
      place(cx, cy);
    }
    input.stick.x = x; input.stick.y = y;
    knob.style.transform = `translate(${x * R * 0.7}px, ${y * R * 0.7}px)`;
  });
  const end = (e) => {
    if (e.pointerId !== sid) return;
    sid = null;
    input.stick.active = false; input.stick.x = 0; input.stick.y = 0;
    knob.style.transform = '';
    base.classList.remove('active');
    base.style.left = ''; base.style.top = '';
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);

  // ---------------------------------------------------------------- throttle slider (cruise throttle)
  const thr = $('throttle'), track = thr.querySelector('.thr-track'), fill = thr.querySelector('.thr-fill'), val = thr.querySelector('.thr-val');
  let tid = null;
  const setFromY = (clientY) => {
    const r = track.getBoundingClientRect();
    let t = 1 - (clientY - r.top) / r.height;           // 0 at bottom, 1 at top
    t = Math.max(0, Math.min(1, t));
    // bottom 15% of the track is reverse; snap to zero near the line
    let v = t < 0.15 ? -((0.15 - t) / 0.15) * 0.3 : (t - 0.15) / 0.85;
    if (Math.abs(v) < 0.04) v = 0;
    input.throttleSet = v;
  };
  track.addEventListener('pointerdown', (e) => { tid = e.pointerId; track.setPointerCapture(tid); setFromY(e.clientY); e.preventDefault(); });
  track.addEventListener('pointermove', (e) => { if (e.pointerId === tid) setFromY(e.clientY); });
  track.addEventListener('pointerup', () => { tid = null; });
  track.addEventListener('pointercancel', () => { tid = null; });
  track.addEventListener('dblclick', () => { input.throttleSet = 0; });

  const drawThrottle = () => {
    const v = input.throttleSet ?? 0;
    const pos = v >= 0 ? 0.15 + v * 0.85 : 0.15 + v / 0.3 * 0.15;
    fill.style.height = `${pos * 100}%`;
    fill.classList.toggle('rev', v < 0);
    val.textContent = v < 0 ? `R ${Math.round(-v / 0.3 * 100)}%` : `${Math.round(v * 100)}%`;
  };

  function applySettings() {
    input.sens = settings.sens;
    input.invert = settings.invert;
    if (settings.throttleMode === 'cruise') { if (input.throttleSet === null) input.throttleSet = 0; }
    else input.throttleSet = null;
    thr.hidden = settings.throttleMode !== 'cruise';
    saveControlSettings(settings);
  }
  applySettings();

  // ---------------------------------------------------------------- gamepad
  let prevButtons = [];
  let padName = null;
  addEventListener('gamepadconnected', (e) => {
    padName = e.gamepad.id;
    game.ui.toast('Controller connected: left stick steers, RT/LT thrust and brake, A fires, B torpedo, X land/open, Y dock, Start warp map.', 'good');
  });
  addEventListener('gamepaddisconnected', () => { padName = null; input.pad = null; game.ui.toast('Controller disconnected.', 'warn'); });

  function pollGamepad() {
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    let gp = null;
    for (const p of pads) if (p && p.connected) { gp = p; break; }
    if (!gp) { input.pad = null; input.padFire = false; input.padBoost = false; return; }
    const a = gp.axes, b = gp.buttons.map((x) => (typeof x === 'object' ? x.value : x));
    input.pad = {
      x: dz(a[0] || 0), y: dz(a[1] || 0), roll: dz(a[2] || 0), lift: -dz(a[3] || 0),
      thrust: b[7] || 0, brake: b[6] || 0,
    };
    input.padFire = (b[0] || 0) > 0.5;
    input.padBoost = (b[4] || 0) > 0.5 || (b[5] || 0) > 0.5;
    const pressed = (i) => (b[i] || 0) > 0.5 && !((prevButtons[i] || 0) > 0.5);
    if (pressed(1)) onAction('torpedo');
    if (pressed(2)) onAction('context');
    if (pressed(3)) onAction('dock');
    if (pressed(9)) onAction('map');
    if (pressed(8)) onAction('assist');
    if (pressed(12)) onAction('hangar');
    prevButtons = b;
  }

  // ---------------------------------------------------------------- per frame
  function poll(dt) {
    pollGamepad();
    // cruise throttle on the keyboard: W/S move the throttle setting, X cuts it
    if (settings.throttleMode === 'cruise' && game.mode === 'flight') {
      const k = input.keys;
      if (k.w) input.throttleSet = Math.min(1, (input.throttleSet ?? 0) + dt * 0.7);
      if (k.s) input.throttleSet = Math.max(-0.3, (input.throttleSet ?? 0) - dt * 0.9);
      if (k.cut) input.throttleSet = 0;
    }
    if (!thr.hidden) drawThrottle();
  }

  return {
    settings,
    poll,
    set(patch) { Object.assign(settings, patch); applySettings(); },
    padConnected: () => !!padName,
  };
}
