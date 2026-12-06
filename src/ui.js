import * as THREE from 'three';
import { MODULES, SHIP_UPGRADES, SHIP_MAX_LEVEL, MAX_LEVEL, moduleCost, shipUpgradeCost, canAfford, fmtCost, stationStats, STATION_HULL_MAX } from './state.js';

const $ = (id) => document.getElementById(id);
const _v = new THREE.Vector3();
const _inv = new THREE.Quaternion();

const ARM_NAMES = ['Alpha', 'Bravo', 'Charlie', 'Delta'];
export const berthName = (i) => `${ARM_NAMES[Math.floor(i / 3)]} Arm · Berth ${(i % 3) + 1}`;

// Only touch the DOM when markup really changed, so buttons are stable under the cursor.
function setHTML(el, html, force = false) {
  if (!force && el._html === html) return;
  el._html = html;
  el.innerHTML = html;
}

export class UI {
  constructor() {
    this.toastsEl = $('toasts');
    this.radar = $('radar').getContext('2d');
    this.lastPanelKey = '';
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
    $('btn-launch').hidden = mode !== 'base';
    $('btn-dock').hidden = mode !== 'flight';
  }

  updateTop(game) {
    const { state } = game;
    const st = game.stationStats;
    $('r-credits').textContent = Math.floor(state.credits).toLocaleString();
    $('r-ore').textContent = Math.floor(state.ore).toLocaleString();
    const net = st.produced - st.consumed;
    const pw = $('r-power');
    pw.textContent = `${net >= 0 ? '+' : ''}${Math.round(net)} MW`;
    pw.className = 'val ' + (net < 0 ? 'neg' : '');
    const cr = $('r-crew');
    cr.textContent = `${st.crewNeed}/${st.crewCap}`;
    cr.className = 'val ' + (st.crewNeed > st.crewCap ? 'neg' : st.crewNeed > st.crewCap - 3 ? 'warn' : '');
    $('b-hull').style.width = `${(state.stationHull / STATION_HULL_MAX) * 100}%`;
    $('b-shield').style.width = st.shieldMax > 0 ? `${(state.stationShield / st.shieldMax) * 100}%` : '0%';
    const raid = $('r-raid');
    if (state.raidActive) {
      $('raid-lbl').textContent = `Wave ${state.wave}`;
      raid.textContent = `${game.combat.raiders.length} hostile`;
      raid.className = 'val neg';
    } else {
      $('raid-lbl').textContent = `Wave ${state.wave + 1} in`;
      const s = Math.max(0, Math.ceil(state.raidTimer));
      raid.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      raid.className = 'val ' + (s < 30 ? 'warn' : '');
    }
  }

  // ------------- Base panels -------------
  renderBase(game, force = false) {
    const { state, station } = game;
    const i = station.selected;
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
      const rows = [];
      rows.push(['Level', `${L} / ${MAX_LEVEL}`]);
      if (m.power > 0) rows.push(['Power output', `${m.power * L} MW`]);
      else rows.push(['Power draw', `${Math.round(-m.power * (0.7 + 0.3 * L))} MW`]);
      if (m.crewCap) rows.push(['Crew berths', `${m.crewCap * L}`]);
      if (m.refine) rows.push(['Refining', `${(m.refine * L).toFixed(1)} ore/s → ${(m.refine * L * 4).toFixed(0)} cr/s`]);
      if (m.damage) rows.push(['Beam damage', `${m.damage * L} / shot · ${m.range + (L - 1) * 100} m`]);
      if (m.shield) rows.push(['Shield', `${m.shield * L} · regen ${m.regen * L}/s`]);
      if (m.trade) rows.push(['Trade income', `+${m.trade * L} cr/s`]);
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
    this.renderShipyard(game);
  }

  renderShipyard(game) {
    const { state } = game;
    const st = game.stationStats;
    const panel = $('shipyard-panel');
    panel.hidden = false;
    const el = $('shipyard-body');
    const body = { set innerHTML(h) { setHTML(el, h); } };
    if (!st.hasShipyard) {
      el.className = 'panel-body';
      body.innerHTML = '<span style="color:#8193aa">Build a <b>Shipyard</b> module to upgrade your starship.</span>';
      return;
    }
    const cap = Math.min(SHIP_MAX_LEVEL, st.shipyardLevel + 1);
    body.innerHTML = Object.entries(SHIP_UPGRADES).map(([k, u]) => {
      const L = state.ship[k];
      const next = L + 1;
      const cost = shipUpgradeCost(next);
      const maxed = L >= SHIP_MAX_LEVEL;
      const locked = !maxed && next > cap;
      const disabled = maxed || locked || !canAfford(state, cost);
      return `<button class="mod" data-ship="${k}" ${disabled ? 'disabled' : ''}>
        <span class="n">${u.name} <span style="color:#6fc3ff">Mk ${L + 1}</span></span>
        <span class="c">${maxed ? 'MAX' : fmtCost(cost)}</span>
        <span class="d">${u.desc}${locked ? ' · <b style="color:#ffb454">Upgrade shipyard</b>' : ''}</span>
      </button>`;
    }).join('');
    el.className = 'panel-body mod-list';
  }

  // ------------- Flight HUD -------------
  updateFlight(game) {
    const { player } = game;
    const s = game.shipStats;
    $('f-speed').textContent = Math.round(player.vel.length());
    $('f-throttle').textContent = Math.round(Math.max(0, player.throttle) * 100);
    const fa = $('f-fa');
    fa.textContent = player.flightAssist ? 'ON' : 'OFF';
    fa.style.color = player.flightAssist ? '#6fe3a2' : '#ffb454';
    $('f-cargo').textContent = Math.floor(player.cargo);
    $('f-cargo-max').textContent = `/ ${s.cargo}`;
    const dist = player.pos.length();
    $('f-dist').textContent = Math.round(dist);
    $('f-hull').style.width = `${(player.hull / s.hullMax) * 100}%`;
    $('f-shield').style.width = `${(player.shield / s.shieldMax) * 100}%`;
    $('f-heat').style.width = `${player.heat}%`;
    $('f-heat').style.opacity = player.overheated ? (Math.sin(game.time * 20) > 0 ? 1 : 0.3) : 1;
    $('f-torps').textContent = `${player.torps} / ${s.torps}`;
    $('dock-prompt').hidden = !game.canDock();

    // target info
    let html = 'No target';
    const t = player.beamTarget;
    if (t && t.hp !== undefined) html = `<b style="color:#ff8a8a">${t.name}</b><br>Hull ${Math.max(0, Math.round((t.hp / t.maxHp) * 100))}% · ${Math.round(t.mesh.position.distanceTo(player.pos))} m`;
    else if (t && t.ore !== undefined) html = `<b style="color:#ffcf8a">Asteroid</b> · ore ${Math.floor(t.ore)} / ${t.maxOre}<br>${Math.round(t.mesh.position.distanceTo(player.pos))} m`;
    else if (game.combat.raiders.length) {
      let nearest = null, nd = Infinity;
      for (const r of game.combat.raiders) { const d = r.mesh.position.distanceTo(player.pos); if (d < nd) { nd = d; nearest = r; } }
      html = `<b style="color:#ff8a8a">${game.combat.raiders.length} hostiles</b><br>Nearest ${Math.round(nd)} m`;
    }
    $('target-info').innerHTML = html;
    this.drawRadar(game);
  }

  drawRadar(game) {
    const g = this.radar;
    const W = 220, R = 106, C = 110;
    const range = 2200;
    g.clearRect(0, 0, W, W);
    g.strokeStyle = 'rgba(111,195,255,0.25)'; g.lineWidth = 1;
    for (const k of [1, 0.66, 0.33]) { g.beginPath(); g.arc(C, C, R * k, 0, Math.PI * 2); g.stroke(); }
    g.beginPath(); g.moveTo(C, C - R); g.lineTo(C, C + R); g.moveTo(C - R, C); g.lineTo(C + R, C); g.stroke();
    // sweep
    const sw = (game.time * 1.5) % (Math.PI * 2);
    const grad = g.createConicGradient ? g.createConicGradient(sw - 0.6, C, C) : null;
    if (grad) {
      grad.addColorStop(0, 'rgba(111,195,255,0)'); grad.addColorStop(0.09, 'rgba(111,195,255,0.18)'); grad.addColorStop(0.1, 'rgba(111,195,255,0)');
      g.fillStyle = grad; g.beginPath(); g.arc(C, C, R, 0, Math.PI * 2); g.fill();
    }
    const player = game.player;
    _inv.copy(player.quat).invert();
    const plot = (wp, color, size, shape) => {
      _v.subVectors(wp, player.pos).applyQuaternion(_inv);
      const d = Math.hypot(_v.x, _v.z);
      let x = _v.x / range * R, y = _v.z / range * R;
      const len = Math.hypot(x, y);
      if (len > R) { x *= R / len; y *= R / len; }
      const h = THREE.MathUtils.clamp(_v.y / range * R, -30, 30);
      g.strokeStyle = color; g.globalAlpha = 0.5;
      g.beginPath(); g.moveTo(C + x, C + y); g.lineTo(C + x, C + y - h); g.stroke();
      g.globalAlpha = d > range ? 0.5 : 1;
      g.fillStyle = color;
      if (shape === 'sq') g.fillRect(C + x - size, C + y - h - size, size * 2, size * 2);
      else { g.beginPath(); g.arc(C + x, C + y - h, size, 0, Math.PI * 2); g.fill(); }
      g.globalAlpha = 1;
    };
    for (const a of game.combat.asteroids) if (a.mesh.visible && a.mesh.position.distanceTo(player.pos) < range) plot(a.mesh.position, 'rgba(190,170,140,0.6)', 1.3);
    plot(new THREE.Vector3(0, 0, 0), '#6fe3a2', 4.5, 'sq');
    for (const r of game.combat.raiders) plot(r.mesh.position, '#ff5a5a', r.elite ? 3.6 : 2.8);
    for (const p of game.combat.projectiles) if (p.kind === 'torpedo') plot(p.sprite.position, '#ffb454', 1.5);
    // self
    g.fillStyle = '#bfe3ff';
    g.beginPath(); g.moveTo(C, C - 6); g.lineTo(C + 4, C + 4); g.lineTo(C - 4, C + 4); g.closePath(); g.fill();
  }
}
