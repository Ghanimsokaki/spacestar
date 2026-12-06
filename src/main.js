import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createWorld } from './world.js';
import { FX } from './fx.js';
import { Station, DOCK_POINT } from './station.js';
import { Player } from './player.js';
import { Combat } from './combat.js';
import { UI, berthName } from './ui.js';
import * as audio from './audio.js';
import {
  newState, loadState, saveState, clearSave, stationStats, shipStats, MODULES, MAX_LEVEL, SHIP_MAX_LEVEL,
  moduleCost, shipUpgradeCost, canAfford, pay, STATION_HULL_MAX, SHIP_UPGRADES,
} from './state.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
const world = createWorld(canvas);
const { scene, camera, composer, renderer } = world;

const fx = new FX(scene);
const station = new Station(scene);
const player = new Player(scene, fx);
const combat = new Combat(scene, fx);
const ui = new UI();

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 10, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 110;
controls.maxDistance = 1400;
controls.enablePan = false;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.25;

const game = {
  scene, camera, fx, station, player, combat, ui, audio,
  state: newState(),
  mode: 'title',
  time: 0,
  shake: 0,
  paused: false,
  lastStationHit: -10,
  stationStats: null,
  shipStats: null,
  canDock() {
    return this.mode === 'flight' && player.alive && player.pos.distanceTo(DOCK_POINT) < 240 && player.vel.length() < 60;
  },
  dockShip(force = false) {
    if (!force && !this.canDock()) {
      if (this.mode === 'flight') { ui.toast('Too far or too fast to dock — get within 240 m of the docking bay under 60 m/s.', 'warn'); audio.sfx('error'); }
      return;
    }
    const unloaded = Math.floor(player.cargo);
    if (unloaded > 0) {
      this.state.ore += unloaded;
      ui.toast(`Docked. ${unloaded} ore unloaded to station silos.`, 'good');
    } else if (!force) ui.toast('Docked. Hull repaired, torpedoes rearmed.', 'good');
    player.cargo = 0;
    player.refit(this.shipStats);
    player.parkAtDock();
    audio.setBeam(false);
    audio.setEngine(0);
    audio.sfx('dock');
    setMode('base');
    save();
  },
  damageStation(amount, pos, shieldHit) {
    const s = this.state;
    this.lastStationHit = this.time;
    if (shieldHit && s.stationShield > 0) {
      s.stationShield = Math.max(0, s.stationShield - amount);
      return;
    }
    s.stationHull -= amount;
    if (camera.position.distanceTo(pos) < 400) this.shake = Math.min(1, this.shake + 0.15);
    if (!this._hullWarnT || this.time - this._hullWarnT > 12) {
      this._hullWarnT = this.time;
      ui.toast('Station hull taking damage!', 'bad');
    }
    if (s.stationHull <= 0) gameOver();
  },
};
combat.game = game;

// ---------------- Input ----------------
const input = { mx: 0, my: 0, sx: innerWidth / 2, sy: innerHeight / 2, keys: {}, fire: false, torp: false, mouseFire: false, keyFire: false };
const KEYMAP = { KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyQ: 'q', KeyE: 'e', KeyR: 'r', KeyF: 'f', ShiftLeft: 'shift', ShiftRight: 'shift', ArrowUp: 'w', ArrowDown: 's', ArrowLeft: 'a', ArrowRight: 'd' };

addEventListener('keydown', (e) => {
  if (game.mode === 'title' || game.mode === 'over') return;
  if (e.code === 'Space') { e.preventDefault(); input.keyFire = true; }
  if (KEYMAP[e.code]) input.keys[KEYMAP[e.code]] = true;
  if (e.repeat) return;
  if (e.code === 'KeyH') toggleHelp();
  else if (e.code === 'Escape') { if (!$('help').hidden) toggleHelp(); else if (game.mode === 'base') { station.select(-1); ui.renderBase(game, true); } }
  else if (e.code === 'KeyG') { if (game.mode === 'flight') game.dockShip(); }
  else if (e.code === 'KeyZ' && game.mode === 'flight') {
    player.flightAssist = !player.flightAssist;
    ui.toast(`Flight assist ${player.flightAssist ? 'ON — inertial dampers active' : 'OFF — Newtonian flight'}`, player.flightAssist ? '' : 'warn');
  } else if (e.code === 'KeyT') input.torp = true;
  else if (e.code === 'KeyL' && game.mode === 'base') launch();
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space') input.keyFire = false;
  if (KEYMAP[e.code]) input.keys[KEYMAP[e.code]] = false;
});
addEventListener('blur', () => { input.keys = {}; input.keyFire = false; input.mouseFire = false; });
addEventListener('mousemove', (e) => {
  input.sx = e.clientX; input.sy = e.clientY;
  const s = Math.min(innerWidth, innerHeight) / 2;
  input.mx = THREE.MathUtils.clamp((e.clientX - innerWidth / 2) / s, -1, 1);
  input.my = THREE.MathUtils.clamp(-(e.clientY - innerHeight / 2) / s, -1, 1);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

let downPos = null;
canvas.addEventListener('pointerdown', (e) => {
  audio.initAudio();
  downPos = { x: e.clientX, y: e.clientY };
  if (game.mode === 'flight') {
    if (e.button === 0) input.mouseFire = true;
    if (e.button === 2) input.torp = true;
  }
});
addEventListener('pointerup', (e) => {
  if (e.button === 0) input.mouseFire = false;
  if (game.mode === 'base' && downPos && e.target === canvas && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) < 6) pickBerth(e);
  downPos = null;
});

const raycaster = new THREE.Raycaster();
function pickBerth(e) {
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(station.pickables(), false);
  if (hits.length) {
    const i = hits[0].object.userData.slot;
    station.select(i);
    controls.autoRotate = false;
    audio.sfx('click');
  } else {
    station.select(-1);
  }
  ui.renderBase(game, true);
}

// ---------------- UI actions ----------------
$('basepanel').addEventListener('click', (e) => {
  const btn = e.target.closest('button');
  if (!btn || btn.disabled) return;
  btn.blur();
  const i = station.selected;
  const s = game.state;
  if (btn.dataset.build) {
    const type = btn.dataset.build;
    const cost = moduleCost(type, 1);
    if (!canAfford(s, cost)) return;
    pay(s, cost);
    s.slots[i] = { type, level: 1 };
    station.syncFromState(s);
    audio.sfx('build');
    ui.toast(`${MODULES[type].name} constructed on ${berthName(i)}.`, 'good');
    if (type === 'shipyard') ui.toast('Shipyard online — starship upgrades unlocked.', 'good');
  } else if (btn.dataset.upgrade) {
    const slot = s.slots[i];
    if (!slot || slot.level >= MAX_LEVEL) return;
    const cost = moduleCost(slot.type, slot.level + 1);
    if (!canAfford(s, cost)) return;
    pay(s, cost);
    slot.level++;
    station.syncFromState(s);
    audio.sfx('build');
    ui.toast(`${MODULES[slot.type].name} upgraded to level ${slot.level}.`, 'good');
  } else if (btn.dataset.demolish) {
    const slot = s.slots[i];
    if (!slot) return;
    const refund = Math.round(moduleCost(slot.type, 1).credits * 0.5);
    s.credits += refund;
    s.slots[i] = null;
    station.syncFromState(s);
    audio.sfx('click');
    ui.toast(`${MODULES[slot.type].name} scrapped (+${refund} cr).`);
  } else if (btn.dataset.ship) {
    const k = btn.dataset.ship;
    const next = s.ship[k] + 1;
    if (next > SHIP_MAX_LEVEL) return;
    const cost = shipUpgradeCost(next);
    if (!canAfford(s, cost)) return;
    pay(s, cost);
    s.ship[k] = next;
    refreshStats();
    player.refit(game.shipStats);
    audio.sfx('build');
    ui.toast(`${SHIP_UPGRADES[k].name} upgraded to Mk ${next + 1}.`, 'good');
  }
  refreshStats();
  ui.renderBase(game, true);
  save();
});

$('btn-launch').addEventListener('click', (e) => { e.currentTarget.blur(); launch(); });
$('btn-dock').addEventListener('click', (e) => { e.currentTarget.blur(); game.dockShip(); });
$('btn-help').addEventListener('click', (e) => { e.currentTarget.blur(); toggleHelp(); });
$('btn-help-close').addEventListener('click', toggleHelp);
$('btn-new').addEventListener('click', () => startGame(false));
$('btn-continue').addEventListener('click', () => startGame(true));
$('btn-restart').addEventListener('click', () => { $('gameover').hidden = true; startGame(false); });

function toggleHelp() {
  const h = $('help');
  h.hidden = !h.hidden;
  game.paused = !h.hidden;
}

// ---------------- Mode handling ----------------
function setMode(mode) {
  game.mode = mode;
  ui.setMode(mode);
  if (mode === 'base') {
    controls.enabled = true;
    camera.fov = 55; camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    const back = new THREE.Vector3(260, 150, 320);
    camera.position.copy(back);
    controls.target.set(0, 10, 0);
    controls.update();
    ui.renderBase(game, true);
  } else if (mode === 'flight') {
    controls.enabled = false;
    station.select(-1);
  }
}

const camQuat = new THREE.Quaternion();
function launch() {
  if (!player.alive) { ui.toast('Starship still being rebuilt…', 'warn'); return; }
  player.launch(game.shipStats);
  camQuat.copy(player.quat);
  setMode('flight');
  audio.sfx('dock');
  ui.toast('Clear of the docking bay. Good hunting, Commander.');
}

function refreshStats() {
  game.stationStats = stationStats(game.state);
  game.shipStats = shipStats(game.state);
}

function save() { if (game.mode !== 'title' && game.mode !== 'over') saveState(game.state); }
setInterval(save, 10000);
addEventListener('beforeunload', save);

function startGame(cont) {
  audio.initAudio();
  combat.clearRaiders();
  game.state = (cont && loadState()) || newState();
  if (!cont) clearSave();
  refreshStats();
  station.syncFromState(game.state);
  game.state.stationShield = Math.min(game.state.stationShield, game.stationStats.shieldMax);
  player.refit(game.shipStats);
  player.alive = true;
  player.mesh.visible = true;
  player.parkAtDock();
  $('title').hidden = true;
  $('hud').hidden = false;
  controls.autoRotate = true;
  setMode('base');
  if (!cont) {
    ui.toast('Welcome, Commander. Starbase Kepler-442 is yours.', 'good');
    setTimeout(() => ui.toast('Build power and defenses before the first Vorr raid arrives.'), 1800);
    setTimeout(() => ui.toast('Launch your starship to mine the asteroid belt for ore.'), 3600);
  } else ui.toast('Command resumed.', 'good');
  save();
}

function gameOver() {
  if (game.mode === 'over') return;
  const s = game.state;
  fx.explosion(new THREE.Vector3(0, 10, 0), 6);
  for (let i = 0; i < 6; i++) setTimeout(() => fx.explosion(new THREE.Vector3().randomDirection().multiplyScalar(80), 3), i * 250);
  audio.sfx('bigexplosion');
  game.mode = 'over';
  clearSave();
  setTimeout(() => {
    $('hud').hidden = true;
    $('gameover').hidden = false;
    const m = Math.floor(s.stats.time / 60);
    $('gameover-stats').textContent = `You held the line for ${m} minutes and ${s.wave - 1} waves, destroyed ${s.stats.kills} raiders and mined ${Math.floor(s.stats.mined)} tonnes of ore.`;
  }, 2500);
}

// ---------------- Simulation ----------------
let uiT = 0;
function simulate(dt) {
  const s = game.state;
  const st = game.stationStats;
  s.stats.time += dt;

  // economy
  const income = st.trade * st.eff * dt;
  s.credits += income;
  const refined = Math.min(s.ore, st.refine * st.eff * dt);
  s.ore -= refined;
  s.credits += refined * 4;
  s.stats.earned += income + refined * 4;

  // station shields / repairs
  if (game.time - game.lastStationHit > 3) s.stationShield = Math.min(st.shieldMax, s.stationShield + st.shieldRegen * st.eff * dt);
  s.stationShield = Math.min(s.stationShield, st.shieldMax);
  if (!s.raidActive) s.stationHull = Math.min(STATION_HULL_MAX, s.stationHull + 4 * dt);
  station.shield.uniforms.uAlpha.value = st.shieldMax > 0 ? (s.stationShield / st.shieldMax) * (s.raidActive ? 1 : 0.35) : 0;
  station.shield.mesh.visible = st.shieldMax > 0 && s.stationShield > 1;

  // raids
  if (!s.raidActive) {
    const prev = s.raidTimer;
    s.raidTimer -= dt;
    const warnAt = 30 + st.sensors * 20;
    if (prev > warnAt && s.raidTimer <= warnAt) { ui.toast(`Long-range sensors: Vorr raiders inbound in ${Math.round(warnAt)} s!`, 'warn'); audio.sfx('alert', 0.6); }
    if (s.raidTimer <= 0) {
      s.wave++;
      s.raidActive = true;
      const n = combat.spawnWave(s.wave, game);
      ui.toast(`RED ALERT — Wave ${s.wave}: ${n} Vorr raiders engaging the station!`, 'bad');
      audio.sfx('alert');
    }
  } else if (combat.raiders.length === 0) {
    s.raidActive = false;
    s.raidTimer = 170 + st.sensors * 15;
    const bonus = 120 * s.wave;
    s.credits += bonus;
    ui.toast(`Wave ${s.wave} repelled! Command awards ${bonus} cr.`, 'good');
    save();
  }

  player.update(dt, { ...input, fire: (input.mouseFire || input.keyFire) && game.mode === 'flight' }, game.shipStats, game);
  input.torp = false;
  combat.update(dt, game);
}

// ---------------- Camera ----------------
const _off = new THREE.Vector3();
const _fwd = new THREE.Vector3();
function updateCamera(dt) {
  if (game.mode === 'flight' && player.alive) {
    camQuat.slerp(player.quat, 1 - Math.exp(-dt * 7));
    _off.set(0, 8, 36).applyQuaternion(camQuat);
    camera.position.copy(player.pos).add(_off);
    camera.quaternion.copy(camQuat);
    camera.rotateX(-0.06);
    const speedK = Math.min(1, player.vel.length() / 300);
    const fov = 62 + speedK * 12;
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
  } else if (game.mode === 'flight' && !player.alive) {
    // drift camera while respawning
    camera.position.addScaledVector(_fwd.set(0, 0, 1).applyQuaternion(camera.quaternion), dt * 6);
  } else {
    controls.update();
  }
  if (game.shake > 0) {
    camera.position.add(new THREE.Vector3().randomDirection().multiplyScalar(game.shake * 1.5));
    game.shake = Math.max(0, game.shake - dt * 2);
  }
}

function updateReticles() {
  if (game.mode !== 'flight') return;
  const ap = $('aimpoint');
  ap.style.left = `${input.sx}px`; ap.style.top = `${input.sy}px`;
  const p = player.forward(_fwd).multiplyScalar(500).add(player.pos).project(camera);
  const ch = $('crosshair');
  ch.style.left = `${((p.x + 1) / 2) * innerWidth}px`;
  ch.style.top = `${((1 - p.y) / 2) * innerHeight}px`;
  ch.style.borderColor = player.beamTarget ? (player.beamTarget.hp !== undefined ? '#ff6a6a' : '#ffcf8a') : '';
}

// ---------------- Loop ----------------
const timer = new THREE.Timer();
timer.connect(document);
function frame(ts) {
  requestAnimationFrame(frame);
  timer.update(ts);
  const dt = Math.min(0.05, timer.getDelta());
  const playing = game.mode === 'base' || game.mode === 'flight';
  if (!game.paused) {
    game.time += dt;
    if (playing) {
      refreshStats();
      simulate(dt);
    } else {
      // title/over screen: idle scene
      controls.update();
      for (const a of combat.asteroids) { a.mesh.rotation.x += a.spin.x * dt; a.mesh.rotation.y += a.spin.y * dt; }
      if (game.mode === 'over') combat.update(dt, game);
    }
    station.update(dt, game.time, game.stationStats ? game.stationStats.eff : 1);
    fx.update(dt);
    world.update(dt, game.time);
  }
  if (playing) updateCamera(dt);
  else if (game.mode === 'over') controls.update();
  if (playing) {
    uiT -= dt;
    ui.updateTop(game);
    if (game.mode === 'flight') { ui.updateFlight(game); updateReticles(); }
    else if (uiT <= 0) { uiT = 0.4; ui.renderBase(game); }
  }
  composer.render();
}

// ---------------- Boot ----------------
refreshStats();
station.syncFromState(game.state);
player.parkAtDock();
setMode('title');
$('hud').hidden = true;
game.mode = 'title';
camera.position.set(300, 120, 380);
controls.update();
if (loadState()) $('btn-continue').hidden = false;
$('loading').textContent = 'Systems nominal.';
window.__spacestar = game;
frame();
