import * as THREE from 'three';
import { MODULES, MAX_LEVEL, moduleCost, canAfford, fmtCost, stationStats, STATION_HULL_MAX } from './state.js';
import { LOCATIONS, rarityOf } from './data.js';
import { icon } from './icons.js';

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3();
const _inv = new THREE.Quaternion();

const ARM_NAMES = ['Alpha', 'Bravo', 'Charlie', 'Delta'];
export const berthName = (i) => `${ARM_NAMES[Math.floor(i / 3)]} Arm · Berth ${(i % 3) + 1}`;

export function setHTML(el, html, force = false) {
  if (!force && el._html === html) return;
  el._html = html;
  el.innerHTML = html;
}

export const fmt = (n) => Math.floor(n).toLocaleString();

export class UI {
  constructor() {
    this.toastsEl = $('toasts');
    this.radar = $('radar').getContext('2d');
    this.markerEls = new Map();
  }

  toast(msg, kind = '') {
    const el = document.createElement('div');
    el.className = `toast ${kind}`;
    el.textContent = msg;
    this.toastsEl.prepend(el);
    while (this.toastsEl.children.length > 5) this.toastsEl.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 4500);
    setTimeout(() => el.remove(), 5000);
  }

  setMode(mode) {
    $('basepanel').hidden = mode !== 'base';
    $('flighthud').hidden = mode !== 'flight';
    $('modebar').hidden = mode !== 'base';
  }

  updateTop(game) {
    const { state } = game;
    const st = game.stationStats;
    $('r-credits').textContent = fmt(state.credits);
    $('r-ore').textContent = fmt(state.ore);
    $('r-crystals').textContent = fmt(state.crystals);
    const net = st.produced - st.consumed;
    const pw = $('r-power');
    pw.textContent = `${net >= 0 ? '+' : ''}${Math.round(net)} MW`;
    pw.className = 'val ' + (net < 0 ? 'neg' : '');
    const cr = $('r-crew');
    cr.textContent = `${st.crewNeed}/${st.crewCap}`;
    cr.className = 'val ' + (st.crewNeed > st.crewCap ? 'neg' : '');
    $('b-hull').style.width = `${(state.stationHull / STATION_HULL_MAX) * 100}%`;
    $('b-shield').style.width = st.shieldMax > 0 ? `${(state.stationShield / st.shieldMax) * 100}%` : '0%';
    const raid = $('r-raid');
    if (state.raidActive) {
      $('raid-lbl').textContent = `Wave ${state.wave}`;
      raid.textContent = `${game.combat.raiders.filter((r) => r.raid).length} hostile`;
      raid.className = 'val neg';
    } else {
      $('raid-lbl').textContent = `Wave ${state.wave + 1} in`;
      const s = Math.max(0, Math.ceil(state.raidTimer));
      raid.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      raid.className = 'val ' + (s < 30 ? 'warn' : '');
    }
    const loc = LOCATIONS.find((l) => l.id === game.currentLocation()) || LOCATIONS[0];
    $('location-label').textContent = game.onPlanet ? `Kepler-442 b · Surface · ${Math.round(game.player.pos.y)} m` : game.entering ? 'Atmospheric entry' : game.player.warping ? 'In warp' : loc.name;

    // highlight the open screen in the nav
    const openName = game.hangar.isOpen ? 'hangar' : game.menus.isOpen ? game.menus.current : null;
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('on', b.dataset.menu === openName));
    // badges
    const q = game.claimableQuests();
    $('badge-quests').hidden = !q; $('badge-quests').textContent = q;
    const ch = Object.values(state.chests).reduce((a, b) => a + b, 0);
    $('badge-chests').hidden = !ch; $('badge-chests').textContent = ch;
    const op = game.outpostsReady();
    $('badge-outposts').hidden = !op; $('badge-outposts').textContent = op;

    // quest tracker
    setHTML($('quest-tracker'), game.trackedQuests().map((t) =>
      `<div class="qt"><b>${t.title}${t.done ? ' ✓' : ''}</b>${t.text}<div class="qbar"><i style="width:${Math.min(100, (t.progress / t.count) * 100)}%"></i></div></div>`).join(''));
  }

  // ------------- Station build panel -------------
  renderBase(game, force = false) {
    const { state, station } = game;
    const i = station.selected;
    $('basepanel').dataset.idle = i < 0 ? '1' : '0';
    const st = game.stationStats;
    const slot = i >= 0 ? state.slots[i] : null;
    const title = $('slot-title');
    const body = { set innerHTML(h) { setHTML($('slot-body'), h, force); } };
    if (i < 0) {
      title.textContent = 'Starbase Kepler-442';
      body.innerHTML = `
        <div class="stat-row"><span>Power generated</span><span>${Math.round(st.produced)} MW</span></div>
        <div class="stat-row"><span>Power drawn</span><span>${Math.round(st.consumed)} MW</span></div>
        <div class="stat-row"><span>Efficiency</span><span>${Math.round(st.eff * 100)}%</span></div>
        <div class="stat-row"><span>Trade income</span><span>${(st.trade * st.eff).toFixed(1)} cr/s</span></div>
        <div class="stat-row"><span>Refining</span><span>${(st.refine * st.eff).toFixed(1)} ore/s</span></div>
        <div class="stat-row"><span>Shipyard</span><span>${st.hasShipyard ? 'Level ' + st.shipyardLevel : 'None (small ships only)'}</span></div>
        <div class="stat-row"><span>Raiders destroyed</span><span>${state.stats.kills}</span></div>
        <p style="margin:10px 0 0;color:#8193aa">Click a glowing berth on the station's arms to build a module.</p>`;
    } else if (!slot) {
      title.textContent = `${berthName(i)} — empty`;
      const items = Object.entries(MODULES).map(([type, m]) => {
        const cost = moduleCost(type, 1);
        const crewAfter = stationStats({ ...state, slots: state.slots.map((s, j) => (j === i ? { type, level: 1 } : s)) }).crewNeed;
        const uniqueBlocked = m.unique && state.slots.some((s) => s && s.type === type);
        const crewBlocked = m.crew > 0 && crewAfter > st.crewCap;
        const disabled = !canAfford(state, cost) || uniqueBlocked || crewBlocked;
        const why = uniqueBlocked ? 'Already built' : crewBlocked ? 'Needs more crew — build a Habitat' : '';
        const pw = m.power > 0 ? `+${m.power} MW` : `${m.power} MW`;
        return `<button class="mod" data-build="${type}" ${disabled ? 'disabled' : ''}>
          <span class="n">${m.name}</span><span class="c">${fmtCost(cost)}</span>
          <span class="d">${m.desc}<br><b style="color:#9fc3e6">${pw}</b>${m.crew ? ` · ${m.crew} crew` : ''}${m.crewCap ? ` · +${m.crewCap} berths` : ''}${why ? ` · <b style="color:#ff8a8a">${why}</b>` : ''}</span>
        </button>`;
      }).join('');
      body.innerHTML = `<div class="mod-list">${items}</div>`;
    } else {
      const m = MODULES[slot.type];
      title.textContent = `${berthName(i)} — ${m.name}`;
      const L = slot.level;
      const rows = [['Level', `${L} / ${MAX_LEVEL}`]];
      if (m.power > 0) rows.push(['Power output', `${m.power * L} MW`]);
      else rows.push(['Power draw', `${Math.round(-m.power * (0.7 + 0.3 * L))} MW`]);
      if (m.crewCap) rows.push(['Crew berths', `${m.crewCap * L}`]);
      if (m.refine) rows.push(['Refining', `${(m.refine * L).toFixed(1)} ore/s → ${(m.refine * L * 4).toFixed(0)} cr/s`]);
      if (m.damage) rows.push(['Beam damage', `${m.damage * L} / shot · ${m.range + (L - 1) * 100} m`]);
      if (m.shield) rows.push(['Shield', `${m.shield * L} · regen ${m.regen * L}/s`]);
      if (m.trade) rows.push(['Trade income', `+${m.trade * L} cr/s`]);
      if (slot.type === 'shipyard') rows.push(['Ship sizes', ['', 'Small + Medium', 'up to Large', 'All incl. Capital'][L]]);
      rows.push(['Status', st.eff < 0.99 ? `<span style="color:#ffb454">${Math.round(st.eff * 100)}% — ${st.powerEff < 1 ? 'low power' : 'short-crewed'}</span>` : '<span style="color:#6fe3a2">Nominal</span>']);
      const up = L < MAX_LEVEL ? moduleCost(slot.type, L + 1) : null;
      const refund = moduleCost(slot.type, 1);
      body.innerHTML = rows.map(([a, b]) => `<div class="stat-row"><span>${a}</span><span>${b}</span></div>`).join('') +
        `<p style="margin:8px 0 0;color:#8193aa;font-size:12px">${m.desc}</p>
        <div class="btn-row">
          ${up ? `<button class="btn small primary" data-upgrade="1" ${canAfford(state, up) ? '' : 'disabled'}>Upgrade · ${fmtCost(up)}</button>` : '<span style="color:#6fe3a2;font:12px monospace">Max level</span>'}
          <button class="btn small danger" data-demolish="1">Scrap (+${Math.round(refund.credits * 0.5)} cr)</button>
        </div>`;
    }
  }

  // ------------- Flight HUD -------------
  updateFlight(game) {
    const { player } = game;
    const s = game.shipStats;
    $('f-shipname').textContent = `${s.def.name} · ${s.def.cls}`;
    $('f-shipname').style.color = rarityOf(s.def.rarity).color;
    const spd = player.vel.length();
    $('f-speed').textContent = Math.round(spd);
    const k = Math.min(1, spd / (s.maxSpeed * 1.8));
    const arc = $('f-speed-arc');
    arc.style.strokeDashoffset = String(157 * (1 - k));
    arc.style.stroke = spd > s.maxSpeed * 1.02 ? '#ffb347' : '';
    const fa = $('f-fa');
    fa.textContent = player.flightAssist ? 'ON' : 'OFF';
    fa.style.color = player.flightAssist ? '#6fe3a2' : '#ffb454';
    const ms = $('f-ms');
    ms.textContent = player.mouseSteer ? 'ON' : 'OFF';
    ms.style.color = player.mouseSteer ? '#6fe3a2' : '';
    $('f-cargo').textContent = `${Math.floor(player.cargo)}${player.cargoCrystals >= 1 ? ` +${Math.floor(player.cargoCrystals)}◆` : ''}`;
    $('f-cargo-max').textContent = `/ ${s.cargo}`;
    $('f-hull').style.width = `${(player.hull / s.hullMax) * 100}%`;
    $('f-shield').style.width = `${(player.shield / s.shieldMax) * 100}%`;
    $('f-heat').style.width = `${player.heat}%`;
    $('f-heat').style.opacity = player.overheated ? (Math.sin(game.time * 20) > 0 ? 1 : 0.3) : 1;
    $('f-torps').textContent = `${player.torps} / ${s.torps}`;
    $('aimpoint').hidden = !player.mouseSteer;
    $('act-fire').classList.toggle('on', player.firing);

    // warp status
    const ws = $('warp-status');
    if (player.warp) {
      ws.hidden = false;
      ws.textContent = player.warp.phase === 'charge' ? `Warp drive charging… ${Math.min(100, Math.round((player.warp.t / s.warpCharge) * 100))}%` : `Warping to ${player.warp.name}`;
    } else ws.hidden = true;

    // context action (chest, outpost site, dock)
    const ctx = game.contextAction();
    const ab = $('act-context');
    const prompt = $('action-prompt');
    if (ctx) {
      ab.hidden = !!ctx.dock; const h = `${icon(ctx.icon)}<small>${ctx.short}</small><kbd>C</kbd>`; if (ab._h !== h) { ab._h = h; ab.innerHTML = h; }
      prompt.hidden = false; prompt.innerHTML = ctx.prompt;
    } else { ab.hidden = true; prompt.hidden = true; }

    let html = 'No target';
    const t = player.beamTarget;
    if (t && t.hp !== undefined) html = `<b style="color:#ff8a8a">${t.name}</b><br>Hull ${Math.max(0, Math.round((t.hp / t.maxHp) * 100))}% · ${Math.round(t.mesh.position.distanceTo(player.pos))} m`;
    else if (t && t.kind === 'crystal') html = `<b style="color:#7fe8ff">Crystal deposit</b> · ${Math.floor(t.ore)} / ${t.maxOre}<br>${Math.round(t.pos.distanceTo(player.pos))} m`;
    else if (t && t.ore !== undefined) html = `<b style="color:${t.kind === 'ice' ? '#7fe8ff' : '#ffcf8a'}">${t.kind === 'ice' ? 'Ice asteroid (crystals)' : 'Asteroid'}</b> · ${Math.floor(t.ore)} / ${t.maxOre}<br>${Math.round(t.mesh.position.distanceTo(player.pos))} m`;
    else if (game.combat.raiders.length) {
      let nd = Infinity;
      for (const r of game.combat.raiders) nd = Math.min(nd, r.mesh.position.distanceTo(player.pos));
      if (nd < 5000) html = `<b style="color:#ff8a8a">Hostiles nearby</b><br>Nearest ${Math.round(nd)} m`;
    }
    setHTML($('target-info'), html);
    this.drawRadar(game);
    this.updateMarkers(game);
  }

  // On-screen markers for locations, chests and outpost sites
  updateMarkers(game) {
    const { camera, player } = game;
    const items = game.markerTargets();
    const root = $('markers');
    const seen = new Set();
    const W = innerWidth, H = innerHeight;
    for (const it of items) {
      seen.add(it.key);
      let el = this.markerEls.get(it.key);
      if (!el) { el = document.createElement('div'); el.className = 'marker ' + (it.cls || ''); root.appendChild(el); this.markerEls.set(it.key, el); }
      const d = it.pos.distanceTo(player.pos);
      _v.copy(it.pos).project(camera);
      const behind = _v.z > 1;
      let x = (_v.x + 1) / 2 * W, y = (1 - _v.y) / 2 * H;
      let edge = false;
      if (behind) { x = W - x; y = H - 40; edge = true; }
      if (x < 40 || x > W - 40 || y < 60 || y > H - 40) edge = true;
      x = THREE.MathUtils.clamp(x, 40, W - 40); y = THREE.MathUtils.clamp(y, 70, H - 40);
      el.style.left = x + 'px'; el.style.top = y + 'px';
      el.classList.toggle('edge', edge);
      if (it.color) el.style.setProperty('--mc', it.color);
      const dist = d > 9999 ? `${(d / 1000).toFixed(0)} km` : d > 999 ? `${(d / 1000).toFixed(1)} km` : `${Math.round(d)} m`;
      const txt = `${it.label}<br>${dist}`;
      if (el._t !== txt) { el._t = txt; el.innerHTML = txt; }
    }
    for (const [k, el] of this.markerEls) if (!seen.has(k)) { el.remove(); this.markerEls.delete(k); }
  }

  clearMarkers() {
    for (const el of this.markerEls.values()) el.remove();
    this.markerEls.clear();
  }

  drawRadar(game) {
    const g = this.radar;
    const W = 200, R = 96, C = 100;
    const range = 2500;
    g.clearRect(0, 0, W, W);
    g.strokeStyle = 'rgba(111,195,255,0.25)'; g.lineWidth = 1;
    for (const k of [1, 0.66, 0.33]) { g.beginPath(); g.arc(C, C, R * k, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(C, C - R); g.lineTo(C, C + R); g.moveTo(C - R, C); g.lineTo(C + R, C); g.stroke();
    const player = game.player;
    _inv.copy(player.quat).invert();
    const plot = (wp, color, size, shape) => {
      _v.subVectors(wp, player.pos);
      if (_v.lengthSq() > range * range * 4) return;
      _v.applyQuaternion(_inv);
      let x = _v.x / range * R, y = _v.z / range * R;
      const len = Math.hypot(x, y);
      if (len > R) { x *= R / len; y *= R / len; }
      const h = THREE.MathUtils.clamp(_v.y / range * R, -30, 30);
      g.strokeStyle = color; g.globalAlpha = 0.5;
      g.beginPath(); g.moveTo(C + x, C + y); g.lineTo(C + x, C + y - h); g.stroke();
      g.globalAlpha = 1; g.fillStyle = color;
      if (shape === 'sq') g.fillRect(C + x - size, C + y - h - size, size * 2, size * 2);
      else { g.beginPath(); g.arc(C + x, C + y - h, size, 0, Math.PI * 2); g.fill(); }
    };
    if (game.onPlanet) {
      for (const p of game.surface.pads) plot(p.pos, '#6fe3a2', 4, 'sq');
      for (const c of game.surface.crystals) if (!c.depleted) plot(c.pos, 'rgba(127,232,255,0.9)', 2);
      for (const c of game.surface.chests) if (c.mesh.visible) plot(c.mesh.position, c.rarity.color, 2.5, 'sq');
      g.fillStyle = '#bfe3ff'; g.beginPath(); g.moveTo(C, C - 6); g.lineTo(C + 4, C + 4); g.lineTo(C - 4, C + 4); g.closePath(); g.fill();
      return;
    }
    for (const a of game.combat.asteroids) if (a.mesh.visible) plot(a.mesh.position, a.kind === 'ice' ? 'rgba(127,232,255,0.6)' : 'rgba(190,170,140,0.6)', 1.3);
    plot(new THREE.Vector3(0, 0, 0), '#6fe3a2', 4.5, 'sq');
    for (const c of game.sectors.chests) if (c.mesh.visible) plot(c.mesh.getWorldPosition(new THREE.Vector3()), c.rarity.color, 2.5, 'sq');
    for (const r of game.combat.raiders) plot(r.mesh.position, '#ff5a5a', 2.4 + r.radius * 0.06);
    g.fillStyle = '#bfe3ff';
    g.beginPath(); g.moveTo(C, C - 6); g.lineTo(C + 4, C + 4); g.lineTo(C - 4, C + 4); g.closePath(); g.fill();
  }
}
