import {
  SHIPS, PARTS, PART_SLOTS, rarityOf, SIZE_NAMES, PAINT_PRESETS, FINISHES, HULL_STYLES, COMMAND_STYLES, WING_STYLES, NACELLE_MOUNTS,
  SIZE_LIMITS, partById, shipById, resolveDesign, randomRegistry,
} from './data.js';
import { shipStats, activeShip } from './state.js';
import { setHTML, fmt } from './ui.js';
import { injectIcons } from './icons.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// best values across the catalogue, for stat bars
const MAX = (() => {
  const all = SHIPS.map((s) => shipStats({ id: s.id, loadout: {} }));
  const m = (k) => Math.max(...all.map((x) => x[k]));
  return { hullMax: m('hullMax'), shieldMax: m('shieldMax'), maxSpeed: m('maxSpeed'), turn: m('turn'), beamDps: m('beamDps'), cargo: m('cargo'), warpSpeed: m('warpSpeed') };
})();

export class Hangar {
  constructor(game) {
    this.game = game;
    this.sel = null;
    this.tab = 'overview';
    this.isOpen = false;
    const root = $('hangar-ui');
    root.addEventListener('click', (e) => this.onClick(e));
    root.addEventListener('input', (e) => this.onInput(e));
    root.addEventListener('change', (e) => this.onChange(e));
    $('hg-close').addEventListener('click', () => this.close());
    $('hg-fly').addEventListener('click', () => { this.game.setActiveShip(this.sel); this.render(); });
    $('hg-launch').addEventListener('click', () => { if (this.sel !== this.game.state.activeShip) this.game.setActiveShip(this.sel); this.close(); this.game.launch(); });
  }

  open() {
    if (!this.game.isDocked()) { this.game.ui.toast('Dock at the starbase to use the Hangar.', 'warn'); return; }
    this.isOpen = true;
    this.sel = this.game.state.activeShip;
    $('hangar-ui').hidden = false;
    $('basepanel').hidden = true;
    $('modebar').hidden = true;
    $('quest-tracker').hidden = true;
    this.game.previewShip(this.sel);
    this.render();
  }

  close() {
    if (!this.isOpen) return;
    this.isOpen = false;
    $('hangar-ui').hidden = true;
    $('quest-tracker').hidden = false;
    if (this.game.isDocked()) { $('basepanel').hidden = false; $('modebar').hidden = false; }
    this.game.previewShip(null);
  }

  toggle() { if (this.isOpen) this.close(); else this.open(); }

  ship() { return this.game.state.ships.find((s) => s.uid === this.sel) || activeShip(this.game.state); }

  render() {
    const { state } = this.game;
    const ship = this.ship();
    this.sel = ship.uid;
    const def = shipById(ship.id);
    const rc = rarityOf(def.rarity).color;

    $('hg-count').textContent = `${state.ships.length} ships`;
    setHTML($('hg-fleet'), state.ships.map((s) => {
      const d = shipById(s.id);
      return `<button class="hg-ship ${s.uid === ship.uid ? 'sel' : ''}" style="--rc:${rarityOf(d.rarity).color}" data-sel="${s.uid}">
        ${s.uid === state.activeShip ? '<span class="active-tag">● ACTIVE</span>' : ''}
        <b>${esc(s.name)}</b><small>${rarityOf(d.rarity).name} ${d.cls} · ${SIZE_NAMES[d.size]} · ${d.length} m</small></button>`;
    }).join(''));

    setHTML($('hg-head'), `<div class="rar" style="color:${rc}">${rarityOf(def.rarity).name} · ${SIZE_NAMES[def.size]} class</div>
      <h2>${esc(ship.name)}</h2><div class="sub">${def.name} ${def.cls} · ${def.length} m · ${esc(ship.registry)}</div>`);
    setHTML($('hg-banner'), `<div class="reg">${esc(ship.registry)}</div><div class="nm" style="color:${rc}">${esc(ship.name)}</div>`);
    document.querySelectorAll('#hg-tabs button').forEach((b) => b.classList.toggle('on', b.dataset.hgtab === this.tab));
    $('hg-fly').hidden = ship.uid === state.activeShip;

    const fn = this['tab_' + this.tab];
    setHTML($('hg-body'), fn.call(this, ship, def));
    injectIcons($('hangar-ui'));
  }

  // ---------------------------------------------------------------- tabs
  tab_overview(ship, def) {
    const st = shipStats(ship);
    const bar = (label, v, max, txt) => `<div class="statbar"><span>${label}</span><div class="bar"><div class="fill" style="width:${Math.min(100, (v / max) * 100)}%"></div></div><b>${txt}</b></div>`;
    const sell = Math.round((def.price.credits || 0) * 0.4);
    return `
      ${bar('Hull', st.hullMax, MAX.hullMax, fmt(st.hullMax))}
      ${bar('Shields', st.shieldMax, MAX.shieldMax, fmt(st.shieldMax))}
      ${bar('Top speed', st.maxSpeed, MAX.maxSpeed, Math.round(st.maxSpeed))}
      ${bar('Agility', st.turn, MAX.turn, `${Math.round(st.turn * 57.3)}°/s`)}
      ${bar('Firepower', st.beamDps, MAX.beamDps, Math.round(st.beamDps))}
      ${bar('Cargo', st.cargo, MAX.cargo, fmt(st.cargo))}
      ${bar('Warp', st.warpSpeed, MAX.warpSpeed, `${(st.warpSpeed / 1000).toFixed(1)}k`)}
      <div class="section-h">Armament</div>
      <div class="stat-row"><span>Beam emitters</span><span>${st.guns}</span></div>
      <div class="stat-row"><span>Torpedo magazine</span><span>${st.torps}</span></div>
      <div class="stat-row"><span>Mining rate</span><span>${st.mining.toFixed(1)} ore/s</span></div>
      ${ship.uid !== this.game.state.activeShip ? `<div class="btn-row"><button class="btn small danger" data-sell="1">Sell ship (+${fmt(sell)} cr)</button></div>` : ''}`;
  }

  tab_paint(ship) {
    const p = ship.paint;
    const owned = this.game.state.paints;
    const sw = PAINT_PRESETS.map((pr, i) => {
      const locked = !owned.includes(i);
      return `<button class="swatch ${locked ? 'locked' : ''}" title="${pr.name}${locked ? ' — find it in chests' : ''}" data-preset="${i}" style="background:${pr.hull}" ${locked ? 'disabled' : ''}><em style="background:${pr.trim}"></em><i style="background:${pr.accent}"></i></button>`;
    }).join('');
    const row = (k, label) => `<div class="color-row"><span>${label}</span><input type="color" data-color="${k}" value="${p[k] || '#888888'}"></div>`;
    return `
      <div class="opt-label">Livery presets</div>
      <div class="swatches">${sw}</div>
      <div class="opt-label">Custom colours</div>
      ${row('hull', 'Hull plating')}${row('accent', 'Accent & stripes')}${row('trim', 'Trim & superstructure')}${row('glow', 'Engines & lights')}
      <div class="opt" style="margin-top:14px"><div class="opt-label">Surface finish</div>
        <div class="seg">${Object.entries(FINISHES).map(([k, f]) => `<button data-finish="${k}" class="${(p.finish || 'satin') === k ? 'on' : ''}">${f.name}</button>`).join('')}</div></div>
      <p class="note">Colours update live on the ship. Paint is free.</p>`;
  }

  tab_design(ship, def) {
    const d = resolveDesign(def, ship.design);
    const lim = SIZE_LIMITS[def.size];
    const seg = (key, options, cur) => `<div class="seg">${Object.entries(options).map(([k, v]) => `<button data-design="${key}" data-val="${k}" class="${String(cur) === String(k) ? 'on' : ''}">${v}</button>`).join('')}</div>`;
    const range = (key, label, min, max, step, cur, fmtV = (v) => v) => `<div class="opt"><div class="opt-label">${label} <b>${fmtV(cur)}</b></div>
      <input type="range" data-design="${key}" min="${min}" max="${max}" step="${step}" value="${cur}"></div>`;
    const toggle = (key, label, cur) => `<button data-design="${key}" data-val="${!cur}" class="${cur ? 'on' : ''}">${label}</button>`;
    const nacOpts = { 0: 'None', 2: 'Two' };
    if (lim.nacelles >= 4) nacOpts[4] = 'Four';
    return `
      <p class="note">Shipwright changes are cosmetic: they reshape your ship without changing its stats.</p>
      <div class="opt"><div class="opt-label">Hull form</div>${seg('hull', HULL_STYLES, d.hull)}</div>
      <div class="opt"><div class="opt-label">Command section</div>${seg('command', COMMAND_STYLES, d.command)}</div>
      <div class="opt"><div class="opt-label">Warp nacelles</div>${seg('nacelles', nacOpts, d.nacelles)}</div>
      ${d.nacelles ? `<div class="opt"><div class="opt-label">Nacelle mount</div>${seg('nacelleMount', NACELLE_MOUNTS, d.nacelleMount)}</div>
        ${range('nacelleSize', 'Nacelle size', 0.5, 1.5, 0.05, d.nacelleSize, (v) => Math.round(v * 100) + '%')}` : ''}
      <div class="opt"><div class="opt-label">Wings</div>${seg('wings', WING_STYLES, d.wings)}</div>
      ${range('engines', 'Sublight engines', 1, lim.engines, 1, Math.min(d.engines, lim.engines))}
      ${range('turrets', 'Turrets', 0, lim.turrets, 1, Math.min(d.turrets, lim.turrets))}
      <div class="opt"><div class="opt-label">Tail fins</div>${seg('fins', { 0: 'None', 1: 'Single', 2: 'Twin' }, d.fins)}</div>
      ${range('detail', 'Surface detail', 0, 2, 0.1, d.detail, (v) => Math.round(v * 100) + '%')}
      <div class="opt"><div class="opt-label">Extras</div><div class="seg">
        ${toggle('stripes', 'Livery stripes', d.stripes)}${toggle('pods', 'Side pods', d.pods)}${toggle('windows', 'Window lights', d.windows)}</div></div>
      <div class="btn-row"><button class="btn small" data-resetdesign="1">Factory design</button></div>`;
  }

  tab_loadout(ship) {
    const { state } = this.game;
    return `<div class="slots">${PART_SLOTS.map((slot) => {
      const cur = ship.loadout[slot.id];
      const owned = PARTS.filter((p) => p.slot === slot.id && state.parts[p.id]);
      const opts = ['<option value="">— empty —</option>'];
      if (cur) opts.push(`<option value="${cur}" selected>${partById(cur).name} (${rarityOf(partById(cur).rarity).name})</option>`);
      for (const p of owned) if (p.id !== cur) opts.push(`<option value="${p.id}">${p.name} (${rarityOf(p.rarity).name}) ×${state.parts[p.id]}</option>`);
      const cp = cur ? partById(cur) : null;
      return `<div class="slot"><div class="sname">${slot.name}</div>
        ${cp ? `<div style="color:${rarityOf(cp.rarity).color};font-size:13px">${cp.desc}</div>` : '<div class="note">Nothing fitted</div>'}
        <select data-equip="${slot.id}">${opts.join('')}</select></div>`;
    }).join('')}</div><p class="note">Buy more parts in the Shop, or find them in chests.</p>`;
  }

  tab_identity(ship) {
    return `
      <div class="field"><span>Ship name</span><input data-ident="name" maxlength="24" value="${esc(ship.name)}"></div>
      <div class="field"><span>Hull registry</span><input data-ident="registry" maxlength="10" value="${esc(ship.registry)}"></div>
      <div class="btn-row"><button class="btn small" data-randreg="1">Random registry</button></div>
      <p class="note">The name and registry are painted on the hull, and on the disc of ships that have one.</p>`;
  }

  // ---------------------------------------------------------------- events
  onClick(e) {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const g = this.game;
    const ship = this.ship();
    const d = b.dataset;
    if (d.sel) { this.sel = d.sel; g.previewShip(this.sel); }
    else if (d.hgtab) this.tab = d.hgtab;
    else if (d.preset !== undefined) g.setPaint(ship.uid, { ...PAINT_PRESETS[+d.preset] });
    else if (d.finish) g.setPaint(ship.uid, { ...ship.paint, finish: d.finish });
    else if (d.design) {
      let v = d.val;
      if (v === 'true' || v === 'false') v = v === 'true';
      else if (!isNaN(+v) && ['nacelles', 'fins', 'engines', 'turrets'].includes(d.design)) v = +v;
      g.setDesign(ship.uid, { [d.design]: v });
    } else if (d.resetdesign) g.setDesign(ship.uid, null);
    else if (d.randreg) g.setIdentity(ship.uid, { registry: randomRegistry() });
    else if (d.sell) { if (confirm('Sell this ship? Its parts go back to storage.')) { g.sellShip(ship.uid); this.sel = g.state.activeShip; g.previewShip(this.sel); } }
    else return;
    g.audio.sfx('click');
    this.render();
  }

  onInput(e) {
    const t = e.target;
    const ship = this.ship();
    if (t.dataset.color) {
      // live recolour without rebuilding the model
      ship.paint = { ...ship.paint, [t.dataset.color]: t.value };
      this.game.livePaint(ship);
    } else if (t.dataset.design && t.type === 'range') {
      const lbl = t.parentElement.querySelector('.opt-label b');
      const v = +t.value;
      if (lbl) lbl.textContent = ['nacelleSize', 'detail'].includes(t.dataset.design) ? Math.round(v * 100) + '%' : v;
    }
  }

  onChange(e) {
    const t = e.target;
    const g = this.game;
    const ship = this.ship();
    if (t.dataset.color) g.setPaint(ship.uid, { ...ship.paint, [t.dataset.color]: t.value });
    else if (t.dataset.design && t.type === 'range') g.setDesign(ship.uid, { [t.dataset.design]: +t.value });
    else if (t.dataset.equip !== undefined) g.equip(ship.uid, t.dataset.equip, t.value || null);
    else if (t.dataset.ident) {
      const v = t.value.trim().slice(0, t.dataset.ident === 'name' ? 24 : 10);
      if (v) g.setIdentity(ship.uid, { [t.dataset.ident]: v });
    } else return;
    this.render();
  }
}
