import '@fontsource/rajdhani/latin-500.css';
import '@fontsource/rajdhani/latin-600.css';
import '@fontsource/rajdhani/latin-700.css';
import '@fontsource/orbitron/latin-600.css';
import '@fontsource/orbitron/latin-700.css';
import './tokens.css';
import './style.css';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { createWorld, PLANET_POS, PLANET_RADIUS } from './world.js';
import { Surface, ORBIT_ALTITUDE, ZONE_RADIUS } from './surface.js';
import { FX, WarpFx } from './fx.js';
import { Station } from './station.js';
import { Player, dockPoint } from './player.js';
import { Combat } from './combat.js';
import { Sectors } from './sectors.js';
import { UI, berthName, fmt } from './ui.js';
import { Menus } from './menus.js';
import { Hangar } from './hangar.js';
import { injectIcons } from './icons.js';
import { setupControls } from './controls.js';
import { applyPaint } from './shipmodels.js';
import * as audio from './audio.js';
import * as db from './db.js';
import * as cloud from './cloud.js';
import {
  newState, migrate, stationStats, shipStats, activeShip, MODULES, MAX_LEVEL, moduleCost, canAfford, pay,
  STATION_HULL_MAX, makeShip, addPart, takePart, addChest, tickOutposts, distinctShips, bigShipOwned,
} from './state.js';
import { STORY, makeContract, rollChest, partById, shipById, LOCATIONS, OUTPOSTS, OUTPOST_MAX_LEVEL, outpostUpgradeCost, rarityOf, PAINT_PRESETS } from './data.js';

const $ = (id) => document.getElementById(id);
const canvas = $('scene');
let quality = 'medium';
try { quality = localStorage.getItem('spacestar-quality') || (matchMedia('(pointer: coarse)').matches ? 'low' : 'medium'); } catch { /* ignore */ }
$('quality-select').value = quality;

const world = createWorld(canvas, quality);
const { scene, camera, composer, renderer } = world;

const fx = new FX(scene);
const warpFx = new WarpFx(scene, camera);
const station = new Station(scene);
const sectors = new Sectors(scene);
const player = new Player(scene, fx);
const combat = new Combat(scene, fx, sectors);
const ui = new UI();

// soft fill light from the camera: dock floodlights in the Hangar, faint fill in flight
const fillLight = new THREE.DirectionalLight(0xdfe8ff, 0);
scene.add(fillLight, fillLight.target);

const controls = new OrbitControls(camera, renderer.domElement);
controls.target.set(0, 10, 0);
controls.enableDamping = true;
controls.dampingFactor = 0.06;
controls.minDistance = 110;
controls.maxDistance = 1500;
controls.enablePan = false;
controls.autoRotate = true;
controls.autoRotateSpeed = 0.25;

const SET_TYPES = new Set(['ships', 'wave', 'bigship']);

const game = {
  world, scene, camera, fx, warpFx, station, sectors, player, combat, ui, audio,
  state: newState(),
  account: null,
  mode: 'title',
  time: 0,
  shake: 0,
  paused: false,
  lastStationHit: -10,
  stationStats: null,
  shipStats: null,
  patrolCd: {},

  // ---------------- helpers ----------------
  isDocked() { return this.mode === 'base'; },
  currentLocation() {
    if (this.mode !== 'flight') return 'home';
    if (this.onPlanet) return 'surface';
    let best = 'deep', bd = 9000;
    for (const l of LOCATIONS) {
      const d = player.pos.distanceTo(_v.set(...l.pos));
      if (d < bd) { bd = d; best = l.id; }
    }
    return best;
  },
  canDock() {
    return this.mode === 'flight' && !this.onPlanet && player.alive && !player.warp && player.pos.distanceTo(dockPoint(player.length, _v)) < 260 + player.length && player.vel.length() < 70;
  },
  atSite(locId) {
    if (this.mode !== 'flight' || !sectors.markers[locId]) return false;
    return sectors.siteWorldPos(locId, _v).distanceTo(player.pos) < 160 + this.shipStats.radius;
  },
  nearChest() {
    if (this.mode !== 'flight' || !player.alive || player.warp) return null;
    if (this.onPlanet) return surface.nearestChest(player.pos, 60 + this.shipStats.radius);
    return sectors.nearestChest(player.pos, 45 + this.shipStats.radius);
  },
  nearAtmosphere() {
    return this.mode === 'flight' && !this.onPlanet && !this.entering && !player.warp && player.alive && player.pos.distanceTo(PLANET_POS) < PLANET_RADIUS * 1.07;
  },
  contextAction() {
    const c = this.nearChest();
    if (this.onPlanet) {
      if (c) return { icon: 'open', short: 'Open', prompt: `<b style="color:${c.chest.rarity.color}">${c.chest.rarity.name} supply chest</b> — press <b>C</b> to open`, run: () => this.collectSpaceChest(c.chest) };
      if (player.pos.y > 2500) return { icon: 'launch', short: 'Orbit', prompt: `Altitude ${(player.pos.y / 1000).toFixed(1)} km — climb above 7 km or press <b>C</b> to return to orbit`, run: () => this.leaveSurface() };
      return null;
    }
    if (this.nearAtmosphere()) return { icon: 'warp', short: 'Land', prompt: 'Upper atmosphere of Kepler-442 b — press <b>C</b> to begin atmospheric entry', run: () => this.beginEntry() };
    if (c) return { icon: 'open', short: 'Open', prompt: `<b style="color:${c.chest.rarity.color}">${c.chest.rarity.name} chest</b> in range — press <b>C</b> to open`, run: () => this.collectSpaceChest(c.chest) };
    for (const l of LOCATIONS) {
      if (l.outpost && !this.state.outposts[l.id] && this.atSite(l.id)) {
        return { icon: 'build', short: 'Build', prompt: `Outpost site — press <b>C</b> to build a ${OUTPOSTS[l.outpost].name}`, run: () => menus.open('outposts') };
      }
    }
    if (this.canDock()) return { dock: true, icon: 'dock', short: 'Dock', prompt: 'Docking range — press <b>G</b> to dock, unload cargo and repair', run: () => this.dockShip() };
    return null;
  },
  markerTargets() {
    if (this.onPlanet) return surface.markerTargets();
    const out = [];
    const here = this.currentLocation();
    for (const l of LOCATIONS) {
      const p = new THREE.Vector3(...l.pos);
      if (player.pos.distanceTo(p) > 3500) out.push({ key: 'loc-' + l.id, pos: p, label: l.name });
    }
    for (const c of sectors.chests) {
      if (!c.mesh.visible) continue;
      const p = c.mesh.getWorldPosition(new THREE.Vector3());
      if (p.distanceTo(player.pos) < 3500) out.push({ key: 'chest-' + sectors.chests.indexOf(c), pos: p, label: `${c.rarity.name} chest`, cls: 'chest', color: c.rarity.color });
    }
    if (here === 'home' && !player.warp) out.push({ key: 'dock', pos: dockPoint(player.length, new THREE.Vector3()), label: 'Dock', cls: 'site' });
    const loc = LOCATIONS.find((l) => l.id === here);
    if (loc && loc.outpost && !this.state.outposts[loc.id]) out.push({ key: 'site-' + loc.id, pos: sectors.siteWorldPos(loc.id, new THREE.Vector3()), label: 'Outpost site', cls: 'site' });
    return out;
  },

  // ---------------- quests ----------------
  storyCount() { return STORY.length; },
  storyQuest() { return STORY[this.state.story] || null; },
  claimableQuests() {
    let n = 0;
    const q = this.storyQuest();
    if (q && this.state.storyProgress >= q.count) n++;
    for (const c of this.state.contracts) if ((c.progress || 0) >= c.count) n++;
    return n;
  },
  trackedQuests() {
    const out = [];
    const q = this.storyQuest();
    if (q) out.push({ ...q, progress: this.state.storyProgress, done: this.state.storyProgress >= q.count });
    const c = this.state.contracts.find((x) => (x.progress || 0) < x.count) || this.state.contracts[0];
    if (c) out.push({ ...c, progress: c.progress || 0, done: (c.progress || 0) >= c.count });
    return out;
  },
  emit(type, amount = 1, extra = {}) {
    const s = this.state;
    const apply = (q, prog) => {
      if (q.type !== type) return prog;
      if (q.target && q.target !== extra.target) return prog;
      const before = prog;
      const next = SET_TYPES.has(type) ? Math.max(prog, amount) : prog + amount;
      if (before < q.count && next >= q.count) { ui.toast(`Quest complete: ${q.title} — claim your reward in Quests`, 'good'); audio.sfx('quest'); }
      return next;
    };
    const q = this.storyQuest();
    if (q) s.storyProgress = apply(q, s.storyProgress);
    for (const c of s.contracts) c.progress = apply(c, c.progress || 0);
  },
  checkSetQuests() {
    this.emit('ships', distinctShips(this.state));
    this.emit('bigship', bigShipOwned(this.state) ? 1 : 0);
  },
  grantReward(r, label) {
    const s = this.state;
    const parts = [];
    if (r.credits) { s.credits += r.credits; parts.push(`${fmt(r.credits)} cr`); }
    if (r.crystals) { s.crystals += r.crystals; parts.push(`${r.crystals} crystals`); }
    if (r.chest) { addChest(s, r.chest); parts.push(`${rarityOf(r.chest).name} chest`); }
    ui.toast(`${label}: ${parts.join(' + ')}`, 'good');
    audio.sfx('build');
  },
  claimStory() {
    const q = this.storyQuest();
    if (!q || this.state.storyProgress < q.count) return;
    this.grantReward(q.reward, `Reward for "${q.title}"`);
    this.state.story++;
    this.state.storyProgress = 0;
    this.checkSetQuests();
    if (this.state.wave >= 5) this.emit('wave', this.state.wavesRepelled || 0);
    save();
  },
  claimContract(id) {
    const s = this.state;
    const i = s.contracts.findIndex((c) => c.id === id);
    if (i < 0 || (s.contracts[i].progress || 0) < s.contracts[i].count) return;
    this.grantReward(s.contracts[i].reward, `Contract "${s.contracts[i].title}"`);
    s.contracts[i] = makeContract(1 + Math.floor(s.stats.kills / 15));
    save();
  },
  rerollContracts() {
    if (this.state.credits < 200) return;
    this.state.credits -= 200;
    const lvl = 1 + Math.floor(this.state.stats.kills / 15);
    this.state.contracts = [makeContract(lvl), makeContract(lvl), makeContract(lvl)];
  },

  // ---------------- chests & loot ----------------
  grantChest(tier, msg) {
    addChest(this.state, tier);
    ui.toast(msg || `You received a ${rarityOf(tier).name} chest!`, 'good');
    audio.sfx('chest');
  },
  collectSpaceChest(c) {
    if (this.onPlanet) surface.takeChest(c); else sectors.takeChest(c);
    this.showLoot(c.tier, this.applyLoot(rollChest(c.tier)));
  },
  openChest(tier) {
    const s = this.state;
    if (!s.chests[tier]) return;
    s.chests[tier]--;
    if (!s.chests[tier]) delete s.chests[tier];
    this.showLoot(tier, this.applyLoot(rollChest(tier)));
  },
  applyLoot(loot) {
    const s = this.state;
    for (const it of loot) {
      if (it.kind === 'credits') s.credits += it.amount;
      else if (it.kind === 'ore') s.ore += it.amount;
      else if (it.kind === 'crystals') s.crystals += it.amount;
      else if (it.kind === 'part') addPart(s, it.id);
      else if (it.kind === 'ship') { s.ships.push(makeShip(it.id, Math.floor(Math.random() * PAINT_PRESETS.length))); }
      else if (it.kind === 'paint') { if (s.paints.includes(it.id)) { it.dupe = true; s.credits += 500; } else s.paints.push(it.id); }
    }
    s.stats.chests++;
    this.emit('chest', 1);
    this.checkSetQuests();
    save();
    return loot;
  },
  showLoot(tier, loot) {
    audio.sfx('chest');
    $('loot-title').textContent = `${rarityOf(tier).name} chest opened`;
    $('loot-title').style.color = rarityOf(tier).color;
    $('loot-body').innerHTML = loot.map((it, i) => {
      let name = '', sub = '', color = '#dbe7f5';
      if (it.kind === 'credits') { name = `${fmt(it.amount)} cr`; sub = 'Credits'; }
      else if (it.kind === 'ore') { name = `${fmt(it.amount)} ore`; sub = 'Raw ore'; }
      else if (it.kind === 'crystals') { name = `${it.amount} ◆`; sub = 'Crystals'; color = '#7fe8ff'; }
      else if (it.kind === 'part') { const p = partById(it.id); name = p.name; sub = `${rarityOf(p.rarity).name} part`; color = rarityOf(p.rarity).color; }
      else if (it.kind === 'ship') { const d = shipById(it.id); name = `${d.name} ${d.cls}`; sub = `${rarityOf(d.rarity).name} SHIP!`; color = rarityOf(d.rarity).color; }
      else if (it.kind === 'paint') { const p = PAINT_PRESETS[it.id]; name = p.name; sub = it.dupe ? 'Duplicate paint → 500 cr' : 'New paint job'; color = p.accent; }
      return `<div class="loot-item" style="--rc:${color};animation-delay:${i * 0.12}s"><small>${sub}</small><b style="color:${color}">${name}</b></div>`;
    }).join('');
    $('loot').hidden = false;
  },

  // ---------------- shop & hangar ----------------
  buyShip(id) {
    const def = shipById(id);
    if (!this.isDocked() || !canAfford(this.state, def.price)) return;
    pay(this.state, def.price);
    const ship = makeShip(id, this.state.ships.length);
    this.state.ships.push(ship);
    ui.toast(`${def.name} ${def.cls} purchased! Open the Hangar to fly it.`, 'good');
    audio.sfx('build');
    this.checkSetQuests();
    save();
  },
  sellShip(uid) {
    const s = this.state;
    if (uid === s.activeShip || !this.isDocked()) return;
    const i = s.ships.findIndex((x) => x.uid === uid);
    if (i < 0) return;
    const sh = s.ships[i];
    for (const pid of Object.values(sh.loadout)) if (pid) addPart(s, pid);
    const refund = Math.round((shipById(sh.id).price.credits || 0) * 0.4);
    s.credits += refund;
    s.ships.splice(i, 1);
    menus.hangarSel = s.activeShip;
    ui.toast(`Ship sold for ${fmt(refund)} cr.`);
    save();
  },
  buyPart(id) {
    const p = partById(id);
    if (!p.shop || !canAfford(this.state, p.price)) return;
    pay(this.state, p.price);
    addPart(this.state, id);
    ui.toast(`${p.name} added to storage. Equip it in the Hangar.`, 'good');
    audio.sfx('click');
    this.emit('buy', 1);
    save();
  },
  sellPart(id) {
    const p = partById(id);
    if (!takePart(this.state, id)) return;
    this.state.credits += Math.round(p.price.credits * 0.4);
    audio.sfx('click');
  },
  sellOre(n) {
    const amt = Math.min(this.state.ore, n);
    this.state.ore -= amt;
    this.state.credits += Math.floor(amt * 3);
    audio.sfx('click');
  },
  equip(uid, slot, partId) {
    if (!this.isDocked()) return;
    const s = this.state;
    const ship = s.ships.find((x) => x.uid === uid);
    if (!ship) return;
    const cur = ship.loadout[slot];
    if (cur === partId) return;
    if (partId && !takePart(s, partId)) return;
    if (cur) addPart(s, cur);
    ship.loadout[slot] = partId;
    if (partId) this.emit('equip', 1);
    if (uid === s.activeShip) { refreshStats(); player.refit(this.shipStats); }
    audio.sfx('click');
    save();
  },
  setActiveShip(uid) {
    if (!this.isDocked()) return;
    this.state.activeShip = uid;
    loadActiveShip();
    hangarCam = false;
    ui.toast(`Now flying the ${this.shipStats.def.name}.`, 'good');
    save();
  },
  setPaint(uid, paint) {
    const ship = this.state.ships.find((x) => x.uid === uid);
    if (!ship || !this.isDocked()) return;
    ship.paint = { ...ship.paint, ...paint };
    this.refreshModel(uid);
    save();
  },
  setDesign(uid, patch) {
    const ship = this.state.ships.find((x) => x.uid === uid);
    if (!ship || !this.isDocked()) return;
    ship.design = patch === null ? {} : { ...ship.design, ...patch };
    this.refreshModel(uid);
    save();
  },
  setIdentity(uid, patch) {
    const ship = this.state.ships.find((x) => x.uid === uid);
    if (!ship) return;
    Object.assign(ship, patch);
    this.refreshModel(uid);
    save();
  },
  // live colour preview while dragging a colour picker
  livePaint(ship) {
    if (previewUid === ship.uid || (!previewUid && ship.uid === this.state.activeShip)) applyPaint(player.model, ship.paint);
  },
  // show a ship from the fleet at the dock (Hangar). null = back to the active ship.
  previewShip(uid) {
    if (!this.isDocked()) return;
    const ship = uid && this.state.ships.find((x) => x.uid === uid);
    previewUid = ship ? ship.uid : null;
    if (ship) { player.setShip(ship, shipStats(ship)); player.parkAtDock(); }
    else loadActiveShip();
    hangarCam = false;
  },
  refreshModel(uid) {
    if (previewUid === uid) { const ship = this.state.ships.find((x) => x.uid === uid); player.setShip(ship, shipStats(ship)); player.parkAtDock(); }
    else if (uid === this.state.activeShip && this.isDocked()) loadActiveShip();
  },
  launch() { launch(); },

  // ---------------- outposts ----------------
  outpostsReady() {
    let n = 0;
    for (const o of Object.values(this.state.outposts)) if (Object.values(o.stored || {}).some((v) => v >= 1) || o.storedChests) n++;
    return n;
  },
  buildOutpost(locId) {
    const l = LOCATIONS.find((x) => x.id === locId);
    if (!l?.outpost || this.state.outposts[locId] || !this.atSite(locId)) return;
    const cost = outpostUpgradeCost(l.outpost, 1);
    if (!canAfford(this.state, cost)) return;
    pay(this.state, cost);
    this.state.outposts[locId] = { type: l.outpost, level: 1, last: Date.now(), stored: {} };
    sectors.syncOutposts(this.state);
    fx.explosion(sectors.siteWorldPos(locId, new THREE.Vector3()), 1.2, new THREE.Color(0.5, 2, 1.5));
    ui.toast(`${OUTPOSTS[l.outpost].name} established at ${l.name}!`, 'good');
    audio.sfx('build');
    this.emit('outpost', 1);
    save();
  },
  upgradeOutpost(locId) {
    const o = this.state.outposts[locId];
    if (!o || o.level >= OUTPOST_MAX_LEVEL) return;
    const cost = outpostUpgradeCost(o.type, o.level + 1);
    if (!canAfford(this.state, cost)) return;
    tickOutposts(this.state);
    pay(this.state, cost);
    o.level++;
    sectors.syncOutposts(this.state);
    ui.toast(`${OUTPOSTS[o.type].name} upgraded to level ${o.level}.`, 'good');
    audio.sfx('build');
    save();
  },
  collectOutpost(locId) {
    const o = this.state.outposts[locId];
    if (!o) return;
    tickOutposts(this.state);
    const got = [];
    for (const [k, v] of Object.entries(o.stored || {})) {
      const n = Math.floor(v);
      if (n <= 0) continue;
      this.state[k] += n;
      o.stored[k] -= n;
      got.push(`${fmt(n)} ${k}`);
    }
    if (o.storedChests) { for (let i = 0; i < o.storedChests; i++) addChest(this.state, Math.random() < 0.25 ? 'rare' : 'common'); got.push(`${o.storedChests} chest(s)`); o.storedChests = 0; }
    ui.toast(got.length ? `Collected ${got.join(', ')}.` : 'Nothing to collect yet.', got.length ? 'good' : '');
    save();
  },

  // ---------------- warp ----------------
  warpTo(locId) {
    const l = LOCATIONS.find((x) => x.id === locId);
    if (!l) return;
    if (!player.alive) { ui.toast('Your ship is still being rebuilt.', 'warn'); return; }
    if (this.onPlanet || this.entering) { ui.toast('Climb back to orbit before engaging the warp drive.', 'warn'); audio.sfx('error'); return; }
    if (this.mode === 'base') launch(true);
    const center = new THREE.Vector3(...l.pos);
    const approach = new THREE.Vector3().subVectors(player.pos, center);
    if (approach.lengthSq() < 1) approach.set(0, 0, 1);
    approach.y *= 0.2;
    const dest = center.clone().addScaledVector(approach.normalize(), l.id === 'home' ? 750 : 900);
    player.startWarp(dest, l.name, l.id, this);
  },
  onWarpArrive(w) {
    this.state.location = w.locId;
    audio.setMood(w.locId === 'planet' ? 'planet' : w.locId);
    ui.toast(`Arrived at ${w.name}.`, 'good');
    this.emit('warp', 1, { target: w.locId });
    camQuat.copy(player.quat);
  },

  // ---------------- planet ----------------
  beginEntry() {
    if (this.entering || this.onPlanet) return;
    this.entering = { t: 0 };
    audio.sfx('entry');
    warpFx.setTint(1.6, 0.7, 0.25);
    ui.toast('Atmospheric entry — hold on!', 'warn');
  },
  enterSurface() {
    surface.build();
    composer.passes[0].scene = surface.scene;
    surface.scene.add(player.mesh);
    player.beams.forEach((b) => surface.scene.add(b.group));
    surface.scene.add(entryGlow);
    fx.scene = surface.scene;
    const sp = surface.spawnPoint();
    player.pos.copy(sp.pos);
    player.mesh.lookAt(_v.copy(player.pos).multiplyScalar(2).sub(sp.look));
    player.vel.copy(player.forward(_v)).multiplyScalar(110);
    player.onPlanet = true; player.landed = false;
    this.onPlanet = true;
    this.entering = null;
    warpFx.set(0);
    camQuat.copy(player.quat);
    audio.setMood('planet');
    ui.toast('Welcome to Kepler-442 b. Landing pads are marked in green.', 'good');
    this.emit('warp', 1, { target: 'surface' });
  },
  exitSurfaceScene() {
    composer.passes[0].scene = scene;
    scene.add(player.mesh);
    player.beams.forEach((b) => scene.add(b.group));
    scene.add(entryGlow);
    fx.scene = scene;
    player.onPlanet = false; player.landed = false;
    this.onPlanet = false;
    audio.setWind(0);
  },
  leaveSurface() {
    if (!this.onPlanet) return;
    this.exitSurfaceScene();
    // come out above the planet on the side facing the starbase, nose away from the planet
    const n = _v.copy(PLANET_POS).negate().normalize();
    player.pos.copy(PLANET_POS).addScaledVector(n, PLANET_RADIUS * 1.09);
    player.mesh.lookAt(player.pos.clone().sub(n));
    player.vel.copy(n).multiplyScalar(90);
    camQuat.copy(player.quat);
    audio.setMood('planet');
    ui.toast('Back in orbit. Warp or fly home when ready.', 'good');
  },
  onTouchdown() {
    audio.sfx('touchdown');
    const pad = surface.padAt(player.pos);
    if (pad) this.padService(pad);
    else ui.toast('Touchdown. Throttle up to lift off.', '');
  },
  padService(pad) {
    const ore = Math.floor(player.cargo), cr = Math.floor(player.cargoCrystals);
    this.state.ore += ore; this.state.crystals += cr;
    player.cargo = 0; player.cargoCrystals = 0;
    player.refit(this.shipStats);
    ui.toast(`Landed at ${pad.name}. ${ore || cr ? `Shipped ${ore} ore${cr ? ` and ${cr} crystals` : ''} to orbit. ` : ''}Repaired and rearmed.`, 'good');
    this.emit('land', 1);
    save();
  },

  // ---------------- station ----------------
  dockShip(force = false) {
    if (force && this.onPlanet) this.exitSurfaceScene();
    if (!force && this.onPlanet) {
      const pad = player.landed && surface.padAt(player.pos);
      if (pad) this.padService(pad); else { ui.toast('Land on a pad to unload and repair. To dock at the starbase, return to orbit first.', 'warn'); audio.sfx('error'); }
      return;
    }
    if (!force && !this.canDock()) {
      if (this.mode === 'flight') { ui.toast('Fly to the green Dock marker beside the starbase (slower than 70 m/s) to dock.', 'warn'); audio.sfx('error'); }
      return;
    }
    const ore = Math.floor(player.cargo), cr = Math.floor(player.cargoCrystals);
    if (ore > 0 || cr > 0) {
      this.state.ore += ore; this.state.crystals += cr;
      ui.toast(`Docked. Unloaded ${ore} ore${cr ? ` and ${cr} crystals` : ''}.`, 'good');
    } else if (!force) ui.toast('Docked. Hull repaired, torpedoes rearmed.', 'good');
    player.cargo = 0; player.cargoCrystals = 0;
    player.refit(this.shipStats);
    player.parkAtDock();
    warpFx.set(0);
    audio.setBeam(false);
    audio.setEngine(0);
    audio.sfx('dock');
    this.state.location = 'home';
    setMode('base');
    save();
  },
  damageStation(amount, pos, shieldHit) {
    const s = this.state;
    this.lastStationHit = this.time;
    if (shieldHit && s.stationShield > 0) { s.stationShield = Math.max(0, s.stationShield - amount); return; }
    s.stationHull -= amount;
    if (camera.position.distanceTo(pos) < 400) this.shake = Math.min(1, this.shake + 0.15);
    if (!this._hullWarnT || this.time - this._hullWarnT > 12) { this._hullWarnT = this.time; ui.toast('Starbase hull taking damage!', 'bad'); }
    if (s.stationHull <= 0) stationLost();
  },

  // ---------------- account ----------------
  save() { save(); },
  async logout() { await save(true); if (this.account?.cloud) await cloud.signOut(); await db.logout(); location.reload(); },
  save(force) { return save(force); },
  resetProgress() {
    combat.clearRaiders(); combat.clearProjectiles();
    this.state = newState();
    startPlaying(true);
  },
  setQuality(q) {
    world.applyQuality(q);
    try { localStorage.setItem('spacestar-quality', q); } catch { /* ignore */ }
  },
  toggleHelp() { toggleHelp(); },
};
const _v = new THREE.Vector3();
const surface = new Surface(renderer, quality);
game.surface = surface;
game.onPlanet = false;
game.entering = null;
// heat glow in front of the ship during atmospheric entry
const entryGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: fx.glowTex, color: new THREE.Color(3, 1.3, 0.4), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0 }));
scene.add(entryGlow);
const flashEl = document.createElement('div');
flashEl.id = 'entry-flash';
document.body.appendChild(flashEl);
const menus = new Menus(game);
game.menus = menus;
const hangar = new Hangar(game);
game.hangar = hangar;
let previewUid = null;
injectIcons();
combat.game = game;
game.controls = controls;

// ---------------- Input ----------------
const input = { mx: 0, my: 0, sx: innerWidth / 2, sy: innerHeight / 2, keys: {}, torp: false, mouseFire: false, keyFire: false, btnFire: false, boostBtn: false, throttleBtn: false, brakeBtn: false, mouseInside: false, stick: { active: false, x: 0, y: 0 } };
const KEYMAP = {
  KeyW: 'w', KeyA: 'a', KeyS: 's', KeyD: 'd', KeyQ: 'q', KeyE: 'e', KeyR: 'r', KeyF: 'f', ShiftLeft: 'shift', ShiftRight: 'shift',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Comma: 'x1', Period: 'x2', KeyX: 'cut',
};
const typing = (e) => ['INPUT', 'SELECT', 'TEXTAREA'].includes(e.target.tagName);

addEventListener('keydown', (e) => {
  if (game.mode === 'title' || game.mode === 'over' || typing(e)) return;
  if (e.code === 'Space') { e.preventDefault(); input.keyFire = true; }
  if (e.code.startsWith('Arrow')) e.preventDefault();
  if (KEYMAP[e.code]) input.keys[KEYMAP[e.code]] = true;
  if (e.repeat) return;
  if (e.code === 'Escape') {
    if (!$('loot').hidden) $('loot').hidden = true;
    else if (!$('help').hidden) toggleHelp();
    else if (menus.isOpen) menus.close();
    else if (hangar.isOpen) hangar.close();
    else if (player.warp) player.cancelWarp(game);
    else if (game.mode === 'base') { station.select(-1); ui.renderBase(game, true); }
    return;
  }
  const flight = game.mode === 'flight';
  switch (e.code) {
    case 'KeyH': menus.toggle('hangar'); break;
    case 'KeyP': menus.toggle('shop'); break;
    case 'KeyK': menus.toggle('quests'); break;
    case 'KeyI': menus.toggle('chests'); break;
    case 'KeyO': menus.toggle('outposts'); break;
    case 'KeyJ': menus.toggle('map'); break;
    case 'Slash': case 'F1': e.preventDefault(); toggleHelp(); break;
    case 'KeyG': if (flight) game.dockShip(); break;
    case 'KeyC': { const a = game.contextAction(); if (a && flight) a.run(); break; }
    case 'KeyZ': if (flight) toggleFA(); break;
    case 'KeyM': if (flight) toggleMouseSteer(); break;
    case 'KeyT': if (flight) input.torp = true; break;
    case 'KeyL': if (game.mode === 'base') launch(); break;
  }
});
addEventListener('keyup', (e) => {
  if (e.code === 'Space') input.keyFire = false;
  if (KEYMAP[e.code]) input.keys[KEYMAP[e.code]] = false;
});
addEventListener('blur', () => { input.keys = {}; input.keyFire = false; input.mouseFire = false; input.btnFire = false; input.boostBtn = false; input.throttleBtn = false; input.brakeBtn = false; });
addEventListener('mousemove', (e) => {
  input.sx = e.clientX; input.sy = e.clientY;
  const s = Math.min(innerWidth, innerHeight) / 2;
  input.mx = THREE.MathUtils.clamp((e.clientX - innerWidth / 2) / s, -1, 1);
  input.my = THREE.MathUtils.clamp(-(e.clientY - innerHeight / 2) / s, -1, 1);
  input.mouseInside = e.target === canvas;
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

let downPos = null;
canvas.addEventListener('pointerdown', (e) => {
  audio.initAudio();
  downPos = { x: e.clientX, y: e.clientY };
  if (game.mode === 'flight' && e.pointerType === 'mouse') {
    if (e.button === 0) input.mouseFire = true;
    if (e.button === 2) input.torp = true;
  }
});
addEventListener('pointerup', (e) => {
  if (e.button === 0) input.mouseFire = false;
  if (game.mode === 'base' && downPos && e.target === canvas && Math.hypot(e.clientX - downPos.x, e.clientY - downPos.y) < 6 && !menus.isOpen) pickBerth(e);
  downPos = null;
});

// on-screen action buttons
const hold = (id, key) => {
  const el = $(id);
  const on = (e) => { e.preventDefault(); audio.initAudio(); input[key] = true; el.classList.add('on'); };
  const off = () => { input[key] = false; el.classList.remove('on'); };
  el.addEventListener('pointerdown', on);
  el.addEventListener('pointerup', off);
  el.addEventListener('pointerleave', off);
  el.addEventListener('pointercancel', off);
};
hold('act-fire', 'btnFire');
hold('act-boost', 'boostBtn');
hold('act-thrust', 'throttleBtn');
hold('act-brake', 'brakeBtn');
$('act-torp').addEventListener('click', () => { input.torp = true; });
$('act-warp').addEventListener('click', () => menus.toggle('map'));
$('act-dock').addEventListener('click', () => game.dockShip());
$('act-context').addEventListener('click', () => { const a = game.contextAction(); if (a) a.run(); });
$('tog-fa').addEventListener('click', (e) => { e.currentTarget.blur(); toggleFA(); });
$('tog-ms').addEventListener('click', (e) => { e.currentTarget.blur(); toggleMouseSteer(); });
document.querySelectorAll('#actions button').forEach((b) => b.addEventListener('click', () => b.blur()));

function toggleFA() {
  player.flightAssist = !player.flightAssist;
  ui.toast(`Flight assist ${player.flightAssist ? 'ON — thrusters cancel drift' : 'OFF — Newtonian flight, you keep drifting'}`, player.flightAssist ? '' : 'warn');
}
function toggleMouseSteer() {
  player.mouseSteer = !player.mouseSteer;
  ui.toast(player.mouseSteer ? 'Mouse steering ON — move the mouse away from the centre to turn.' : 'Mouse steering OFF — steer with A/D and the arrow keys.');
}

// touch joystick
const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (isTouch) { $('stick-zone').hidden = false; document.body.classList.add('touch'); }
$('rotate-ok').addEventListener('click', () => document.body.classList.add('rotate-ok'));
// fullscreen + landscape lock where the browser allows it (needs a tap, so it's called from button handlers)
game.goFullscreen = () => {
  const el = document.documentElement;
  if (!document.fullscreenElement && el.requestFullscreen) el.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {});
};
const controls2 = setupControls({
  input, $, game,
  onAction: (a) => {
    if (a === 'torpedo') input.torp = true;
    else if (a === 'context') { const c = game.contextAction(); if (c && game.mode === 'flight') c.run(); }
    else if (a === 'dock') { if (game.mode === 'flight') game.dockShip(); else launch(); }
    else if (a === 'map') menus.toggle('map');
    else if (a === 'assist') toggleFA();
    else if (a === 'hangar') hangar.toggle();
  },
});
game.controlSettings = controls2;

const raycaster = new THREE.Raycaster();
function pickBerth(e) {
  const ndc = new THREE.Vector2((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(station.pickables(), false);
  if (hits.length) { station.select(hits[0].object.userData.slot); controls.autoRotate = false; audio.sfx('click'); }
  else station.select(-1);
  ui.renderBase(game, true);
}

// ---------------- Station build panel ----------------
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
    game.emit('build', 1);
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
    game.emit('build', 1);
  } else if (btn.dataset.demolish) {
    const slot = s.slots[i];
    if (!slot) return;
    const refund = Math.round(moduleCost(slot.type, 1).credits * 0.5);
    s.credits += refund;
    s.slots[i] = null;
    station.syncFromState(s);
    ui.toast(`${MODULES[slot.type].name} scrapped (+${refund} cr).`);
  }
  refreshStats();
  ui.renderBase(game, true);
  save();
});

$('btn-launch').addEventListener('click', (e) => { e.currentTarget.blur(); launch(); });
$('btn-help-close').addEventListener('click', toggleHelp);
$('loot-close').addEventListener('click', () => { $('loot').hidden = true; menus.refresh(); });
$('btn-restart').addEventListener('click', () => { $('gameover').hidden = true; $('hud').hidden = false; setMode('base'); game.mode = 'base'; });

function toggleHelp() { $('help').hidden = !$('help').hidden; }

// ---------------- Mode handling ----------------
let hangarCam = false;
const camQuat = new THREE.Quaternion();
function setMode(mode) {
  game.mode = mode;
  ui.setMode(mode);
  if (mode === 'base') {
    controls.enabled = true;
    camera.fov = 55; camera.updateProjectionMatrix();
    camera.up.set(0, 1, 0);
    camera.position.set(260, 150, 320);
    controls.target.set(0, 10, 0);
    hangarCam = false;
    controls.update();
    ui.clearMarkers();
    ui.renderBase(game, true);
  } else if (mode === 'flight') {
    controls.enabled = false;
    station.select(-1);
  }
  menus.refresh();
}

function launch(silent = false) {
  if (!player.alive) { ui.toast('Starship still being rebuilt…', 'warn'); return; }
  menus.close();
  if (hangar.isOpen) hangar.close();
  if (previewUid) { previewUid = null; loadActiveShip(); }
  player.launch();
  camQuat.copy(player.quat);
  setMode('flight');
  audio.sfx('dock');
  if (!silent) ui.toast('Clear of the docking bay. W to thrust, A/D to turn, arrows to pitch.');
  game.emit('launch', 1);
}

function refreshStats() {
  game.stationStats = stationStats(game.state);
  game.shipStats = shipStats(activeShip(game.state));
}

function loadActiveShip() {
  refreshStats();
  player.setShip(activeShip(game.state), game.shipStats);
  player.refit(game.shipStats);
  if (game.mode !== 'flight') player.parkAtDock();
}

let saving = false;
let lastCloudSave = 0, cloudWarned = false;
// Every save goes to IndexedDB on this device. Cloud accounts are also uploaded to Supabase
// (at most every 30 s, and immediately when you leave the page, log out or press Save now).
async function save(forceCloud = false) {
  if (!game.account || game.mode === 'title') return;
  if (saving) return;
  saving = true;
  try {
    game.state.savedAt = Date.now();
    const snapshot = JSON.parse(JSON.stringify(game.state));
    await db.writeSave(game.account.username, snapshot);
    if (game.account.cloud && (forceCloud === true || Date.now() - lastCloudSave > 30000)) {
      lastCloudSave = Date.now();
      try {
        await cloud.writeCloudSave(game.account, snapshot);
        game.cloudStatus = 'Synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        cloudWarned = false;
      } catch (err) {
        game.cloudStatus = 'Not synced — will retry';
        if (!cloudWarned) { cloudWarned = true; ui.toast('Cloud save failed. Your progress is safe on this device and will sync when the connection returns.', 'warn'); }
      }
    }
  } catch (err) {
    console.warn('Save failed', err);
  } finally { saving = false; }
}
setInterval(save, 15000);
addEventListener('visibilitychange', () => { if (document.hidden) save(true); });

function stationLost() {
  if (game.mode === 'over') return;
  const s = game.state;
  fx.explosion(new THREE.Vector3(0, 10, 0), 6);
  for (let i = 0; i < 6; i++) setTimeout(() => fx.explosion(new THREE.Vector3().randomDirection().multiplyScalar(80), 3), i * 250);
  audio.sfx('bigexplosion');
  // penalty: lose some resources and two modules, but keep the fleet and collection
  const lostCr = Math.floor(s.credits * 0.25), lostOre = Math.floor(s.ore * 0.25);
  s.credits -= lostCr; s.ore -= lostOre;
  const built = s.slots.map((x, i) => (x ? i : -1)).filter((i) => i >= 0);
  const lostMods = [];
  for (let k = 0; k < 2 && built.length; k++) {
    const i = built.splice(Math.floor(Math.random() * built.length), 1)[0];
    lostMods.push(MODULES[s.slots[i].type].name);
    s.slots[i] = null;
  }
  s.stationHull = STATION_HULL_MAX * 0.5;
  s.stationShield = 0;
  s.raidActive = false;
  s.wave = Math.max(0, s.wave - 2);
  s.raidTimer = 240;
  combat.clearRaiders((r) => r.raid);
  station.syncFromState(s);
  if (game.mode === 'flight') { player.parkAtDock(); }
  game.mode = 'over';
  save();
  setTimeout(() => {
    $('hud').hidden = true;
    $('gameover').hidden = false;
    $('gameover-stats').textContent = `The Vorr overran your starbase. You lost ${fmt(lostCr)} credits, ${fmt(lostOre)} ore${lostMods.length ? ' and these modules: ' + lostMods.join(', ') : ''}. Your fleet survived. Rebuild and build more defenses!`;
  }, 2200);
}

// ---------------- Simulation ----------------
let uiT = 0, slowT = 0;
function simulate(dt) {
  const s = game.state;
  const st = game.stationStats;
  s.stats.time += dt;

  const income = st.trade * st.eff * dt;
  s.credits += income;
  const refined = Math.min(s.ore, st.refine * st.eff * dt);
  s.ore -= refined;
  s.credits += refined * 4;
  s.stats.earned += income + refined * 4;

  if (game.time - game.lastStationHit > 3) s.stationShield = Math.min(st.shieldMax, s.stationShield + st.shieldRegen * st.eff * dt);
  s.stationShield = Math.min(s.stationShield, st.shieldMax);
  if (!s.raidActive) s.stationHull = Math.min(STATION_HULL_MAX, s.stationHull + 4 * dt);
  station.shield.uniforms.uAlpha.value = st.shieldMax > 0 ? (s.stationShield / st.shieldMax) * (s.raidActive ? 1 : 0.35) : 0;
  station.shield.mesh.visible = st.shieldMax > 0 && s.stationShield > 1;

  if (!s.raidActive) {
    const prev = s.raidTimer;
    s.raidTimer -= dt;
    const warnAt = 30 + st.sensors * 20;
    if (prev > warnAt && s.raidTimer <= warnAt) { ui.toast(`Long-range sensors: Vorr raiders inbound to your starbase in ${Math.round(warnAt)} s!`, 'warn'); audio.sfx('alert', 0.6); }
    if (s.raidTimer <= 0) {
      s.wave++;
      s.raidActive = true;
      const n = combat.spawnWave(s.wave);
      ui.toast(`RED ALERT — Wave ${s.wave}: ${n} Vorr ships attacking the starbase!`, 'bad');
      audio.sfx('alert');
    }
  } else if (!combat.raiders.some((r) => r.raid)) {
    s.raidActive = false;
    s.raidTimer = 170 + st.sensors * 15;
    s.wavesRepelled = Math.max(s.wavesRepelled || 0, s.wave);
    const bonus = 120 * s.wave;
    s.credits += bonus;
    ui.toast(`Wave ${s.wave} repelled! Command awards ${bonus} cr.`, 'good');
    game.emit('wave', s.wavesRepelled);
    if (s.wave % 3 === 0) game.grantChest(s.wave >= 9 ? 'epic' : 'rare', `Wave ${s.wave} bonus: a chest!`);
    save();
  }

  controls2.poll(dt);
  const fire = (input.mouseFire || input.keyFire || input.btnFire || input.padFire) && game.mode === 'flight' && !menus.isOpen;
  player.update(dt, { ...input, fire }, game.shipStats, game);
  input.torp = false;
  combat.update(dt, game);

  // ---- atmosphere & planet surface ----
  if (!game.onPlanet && !game.entering && game.mode === 'flight' && player.alive && player.pos.distanceTo(PLANET_POS) < PLANET_RADIUS * 1.02) game.beginEntry();
  if (game.entering) {
    const e = game.entering;
    e.t += dt;
    const k = Math.min(1, e.t / 2.5);
    entryGlow.position.copy(player.nosePoint(_v)).addScaledVector(player.forward(_fwd), player.length * 0.3);
    entryGlow.scale.setScalar(player.length * (1.6 + Math.random() * 0.4) + 10);
    entryGlow.material.opacity = k * (0.8 + Math.random() * 0.2);
    warpFx.set(k * 0.7, player.forward(_fwd));
    game.shake = Math.max(game.shake, k * 0.35);
    audio.setWind(k);
    flashEl.style.opacity = String(Math.max(0, (e.t - 3) / 1.1));
    if (e.t >= 4.2) { entryGlow.material.opacity = 0; game.enterSurface(); }
  } else if (flashEl.style.opacity !== '0') {
    flashEl.style.opacity = String(Math.max(0, (parseFloat(flashEl.style.opacity) || 0) - dt * 1.4));
    entryGlow.material.opacity = 0;
  }
  if (game.onPlanet) {
    surface.update(dt, player.pos);
    const spd = player.vel.length();
    audio.setWind(0.18 + Math.min(0.8, spd / 250));
    if (player.pos.y > ORBIT_ALTITUDE) game.leaveSurface();
    const r = Math.hypot(player.pos.x, player.pos.z);
    if (r > ZONE_RADIUS) {
      player.vel.x -= (player.pos.x / r) * 40 * dt; player.vel.z -= (player.pos.z / r) * 40 * dt;
      if (!game._zoneWarnT || game.time - game._zoneWarnT > 8) { game._zoneWarnT = game.time; ui.toast('Leaving the survey zone — turn back, or climb above 7 km to reach orbit.', 'warn'); }
    }
  }

  slowT -= dt;
  if (slowT <= 0) {
    slowT = 2;
    tickOutposts(s);
    // patrols at dangerous locations
    const here = game.currentLocation();
    const loc = LOCATIONS.find((l) => l.id === here);
    for (const k of Object.keys(game.patrolCd)) game.patrolCd[k] -= 2;
    if (game.mode === 'flight' && !game.onPlanet && loc && loc.danger >= 2 && !player.warp && combat.raidersAt(here) === 0 && (game.patrolCd[here] || 0) <= 0) {
      const n = combat.spawnPatrol(here, Math.max(1, s.wave));
      game.patrolCd[here] = 150;
      ui.toast(`Warning: ${n} Vorr ships detected near ${loc.name}!`, 'bad');
      audio.sfx('alert', 0.5);
    }
    // patrols you leave behind go back to their nest
    if (!game.onPlanet) combat.clearRaiders((r) => !r.raid && r.mesh.position.distanceTo(player.pos) > 15000);
    // music follows where you are and whether you're fighting
    const moodName = game.onPlanet || game.entering ? 'planet' : game.mode === 'base' ? 'home' : here === 'deep' ? null : here;
    if (moodName) audio.setMood(moodName);
    audio.setRaid(s.raidActive || (!game.onPlanet && combat.raiders.some((r) => r.mesh.position.distanceTo(player.pos) < 1800)));
  }
}

// ---------------- Camera ----------------
const _off = new THREE.Vector3();
const _fwd = new THREE.Vector3();
function updateCamera(dt) {
  if (game.mode === 'flight' && player.alive) {
    const L = player.length;
    camQuat.slerp(player.quat, 1 - Math.exp(-dt * (player.warping ? 10 : 6)));
    _off.set(0, L * 0.32 + 4, L * 1.55 + 14).applyQuaternion(camQuat);
    camera.position.copy(player.pos).add(_off);
    camera.quaternion.copy(camQuat);
    camera.rotateX(-0.08);
    const speedK = player.warping ? 1 : Math.min(1, player.vel.length() / 300);
    const fov = 62 + speedK * (player.warping ? 30 : 12);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
    // never let the chase camera dip under the ground or the sea
    if (game.onPlanet) { const g = surface.groundAt(camera.position.x, camera.position.z) + 3; if (camera.position.y < g) camera.position.y = g; }
  } else if (game.mode === 'flight' && !player.alive) {
    camera.position.addScaledVector(_fwd.set(0, 0, 1).applyQuaternion(camera.quaternion), dt * 6);
  } else {
    // hangar: orbit your docked ship instead of the station
    const focusShip = hangar.isOpen;
    if (focusShip !== hangarCam) {
      hangarCam = focusShip;
      if (focusShip) {
        const L = player.length;
        controls.target.copy(player.pos);
        camera.position.copy(player.pos).add(_off.set(L * 0.85 + 7, L * 0.3 + 3, L * 0.85 + 7));
        controls.minDistance = L * 0.9 + 8;
        controls.autoRotate = true;
      } else {
        controls.target.set(0, 10, 0);
        camera.position.set(260, 150, 320);
        controls.minDistance = 110;
      }
    }
    if (focusShip) controls.target.copy(player.pos);
    controls.update();
  }
  const fillTarget = hangar.isOpen ? 1.6 : game.mode === 'flight' ? 0.35 : 0.15;
  fillLight.intensity += (fillTarget - fillLight.intensity) * Math.min(1, dt * 4);
  fillLight.position.copy(camera.position).add(_fwd.set(0, 40, 0));
  fillLight.target.position.copy(game.mode === 'flight' || hangar.isOpen ? player.pos : controls.target);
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
let menuT = 0, hudT = 0, fpsT = 0;
// optional FPS counter (Settings → Show FPS)
const fpsEl = document.createElement('div');
fpsEl.id = 'fps';
fpsEl.hidden = localStorage.getItem('spacestar-fps') !== '1';
document.body.appendChild(fpsEl);
game.toggleFps = (on) => { fpsEl.hidden = !on; try { localStorage.setItem('spacestar-fps', on ? '1' : '0'); } catch { /* ignore */ } };
game.fpsShown = () => !fpsEl.hidden;
function frame(ts) {
  requestAnimationFrame(frame);
  timer.update(ts);
  const dt = Math.min(0.05, timer.getDelta());
  const playing = game.mode === 'base' || game.mode === 'flight';
  game.time += dt;
  if (playing) { refreshStats(); simulate(dt); }
  else {
    controls.update();
    if (game.mode === 'over') combat.update(dt, game);
  }
  station.update(dt, game.time, game.stationStats ? game.stationStats.eff : 1);
  sectors.update(dt, game.time, camera.position);
  fx.update(dt);
  warpFx.update(dt);
  // shadows only matter near the starbase: don't re-render the shadow map when the camera is far away
  const nearStation = camera.position.lengthSq() < 2500 * 2500;
  const focus = !nearStation ? null : game.mode === 'flight' && player.pos.lengthSq() < 600 * 600 ? player.pos : station.root.position;
  world.update(dt, game.time, focus);
  world.adapt(dt);
  if (fpsEl && (fpsT -= dt) <= 0) { fpsT = 0.5; fpsEl.textContent = `${Math.round(world.fps || 0)} FPS · ${Math.round(world.pixelRatio * world.dynamicScale * 100)}% res`; }
  if (playing) {
    updateCamera(dt);
    uiT -= dt;
    menuT -= dt;
    // the HUD text and radar refresh 10x per second; markers and reticles every frame
    hudT -= dt;
    const hudTick = hudT <= 0;
    if (hudTick) { hudT = 0.1; ui.updateTop(game); }
    if (game.mode === 'flight') { if (hudTick) ui.updateFlight(game); else ui.updateMarkers(game); updateReticles(); }
    else if (uiT <= 0) { uiT = 0.4; ui.renderBase(game); }
    if (menuT <= 0 && menus.isOpen && menus.current !== 'shop' && menus.current !== 'hangar') { menuT = 1; menus.refresh(); }
    if (menus.current === 'map' && menus.isOpen) menus.drawMap();
  }
  composer.render();
}

// ---------------- Accounts / boot ----------------
async function startPlaying(fresh) {
  const s = game.state;
  tickOutposts(s);
  refreshStats();
  station.syncFromState(s);
  sectors.syncOutposts(s);
  s.stationShield = Math.min(s.stationShield, game.stationStats.shieldMax);
  player.alive = true;
  player.mesh.visible = true;
  loadActiveShip();
  $('title').hidden = true;
  $('hud').hidden = false;
  controls.autoRotate = true;
  setMode('base');
  game.checkSetQuests();
  if (fresh) {
    ui.toast(`Welcome, Commander ${game.account.display}. Starbase Kepler-442 is yours.`, 'good');
    setTimeout(() => ui.toast('Follow the quests on the left. Press L or the Launch button to fly.'), 1800);
  } else {
    ui.toast(`Welcome back, Commander ${game.account.display}.`, 'good');
    const ready = game.outpostsReady();
    if (ready) setTimeout(() => ui.toast(`Your outposts produced resources while you were away — collect them in Outposts.`, 'good'), 1500);
  }
  await save();
}

async function enter(account) {
  if (isTouch) game.goFullscreen();
  document.body.classList.add('playing');
  audio.initAudio();
  audio.setListener(camera);
  audio.startMusic();
  game.account = account;
  let data = null;
  try { data = await db.loadSave(account.username); } catch (err) { console.warn(err); }
  if (account.cloud) {
    // use whichever copy is newer: the cloud save or the one cached on this device
    try {
      const remote = await cloud.loadCloudSave(account);
      if (remote && (!data || (remote.savedAt || 0) > (data.savedAt || 0))) data = remote.data;
      game.cloudStatus = 'Synced';
    } catch (err) {
      game.cloudStatus = 'Offline — using this device';
      setTimeout(() => ui.toast('Could not reach the cloud. Playing from this device; it will sync later.', 'warn'), 1200);
    }
  }
  let fresh = false;
  if (data) game.state = migrate(data) || newState();
  else {
    // carry over a save from the first version of the game, if there is one
    let old = null;
    try { old = JSON.parse(localStorage.getItem('spacestar-save-v1') || 'null'); } catch { /* ignore */ }
    if (old) { game.state = migrate(old) || newState(); try { localStorage.removeItem('spacestar-save-v1'); } catch { /* ignore */ } }
    else { game.state = newState(); fresh = true; }
  }
  await startPlaying(fresh);
}

function showLoginError(err) {
  $('login-error').textContent = err?.message || String(err);
  audio.sfx('error');
}

// With an email the account lives in Supabase (cloud); without one it stays on this device.
const useCloud = () => cloud.cloudEnabled && $('login-email').value.trim() !== '';
let busy = false;
const guard = (fn) => async () => { if (busy) return; busy = true; $('login-error').textContent = ''; try { await fn(); } catch (err) { showLoginError(err); } finally { busy = false; } };
$('btn-login').addEventListener('click', guard(async () => {
  if (useCloud()) await enter(await cloud.signIn($('login-email').value, $('login-pass').value));
  else await enter(await db.login($('login-name').value, $('login-pass').value));
}));
$('btn-register').addEventListener('click', guard(async () => {
  if (useCloud()) {
    const r = await cloud.signUp($('login-email').value, $('login-pass').value, $('login-name').value);
    if (r.needsConfirm) { $('login-error').textContent = ''; $('login-info').textContent = 'Account created! Check your email to confirm it, then log in here.'; return; }
    await enter(r.account);
  } else await enter(await db.createAccount($('login-name').value, $('login-pass').value));
}));
$('btn-forgot').addEventListener('click', guard(async () => {
  if (!$('login-email').value.trim()) throw new Error('Type your email above first.');
  await cloud.resetPassword($('login-email').value);
  $('login-info').textContent = 'Password reset email sent.';
}));
$('btn-guest').addEventListener('click', async () => {
  try { await enter(await db.guest()); } catch (err) { showLoginError(err); }
});
$('quality-select').addEventListener('change', (e) => game.setQuality(e.target.value));

// the title music starts on the first tap or click (browsers block sound before that)
addEventListener('pointerdown', () => { audio.initAudio(); audio.setListener(camera); audio.startMusic(); }, { once: true });

// cloud mode: show the email field right away
if (cloud.cloudEnabled) {
  $('f-email').hidden = false;
  $('btn-forgot').hidden = false;
  $('storage-note').textContent = 'With an email your fleet is saved to the cloud and follows you to any device. Leave email empty for a local account on this device.';
}

async function boot() {
  refreshStats();
  player.setShip(activeShip(game.state), game.shipStats);
  player.parkAtDock();
  station.syncFromState(game.state);
  ui.setMode('title');
  $('hud').hidden = true;
  game.mode = 'title';
  camera.position.set(300, 120, 380);
  controls.update();
  window.__spacestar = game;
  frame();
  try {
    const accounts = await db.listAccounts();
    $('account-list').innerHTML = accounts.map((a) => `<button type="button" data-acc="${a.display.replace(/"/g, '')}">${a.display.replace(/</g, '&lt;')}</button>`).join('');
    $('account-list').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { $('login-name').value = b.dataset.acc; $('login-pass').focus(); } });
    const session = (await cloud.currentAccount()) || (await db.getSession());
    if (session) {
      const btn = document.createElement('button');
      btn.className = 'btn primary'; btn.type = 'button';
      btn.textContent = `Continue as ${session.display}${session.cloud ? ' (cloud)' : ''}`;
      btn.addEventListener('click', () => enter(session).catch(showLoginError));
      $('login-form').prepend(btn);
    }
    $('loading').textContent = 'Systems nominal.';
  } catch (err) {
    $('loading').textContent = 'Storage unavailable: ' + err.message;
  }
}
boot();
