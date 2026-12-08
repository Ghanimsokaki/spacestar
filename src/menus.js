import { SHIPS, PARTS, PART_SLOTS, RARITIES, rarityOf, rarityIndex, SIZE_NAMES, SIZE_SHIPYARD, PAINT_PRESETS, LOCATIONS, OUTPOSTS, OUTPOST_MAX_LEVEL, outpostUpgradeCost, partById, shipById, CHEST_TIERS } from './data.js';
import { shipStats, canAfford, fmtCost, activeShip, outpostRate } from './state.js';
import { setHTML, fmt } from './ui.js';
import { icon } from './icons.js';
import * as cloud from './cloud.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const TITLES = { hangar: 'Hangar', shop: 'Shop', quests: 'Quests', chests: 'Chests', outposts: 'Outposts', map: 'Warp Map', settings: 'Settings' };

function statRows(st) {
  const rows = [
    ['Hull', fmt(st.hullMax)], ['Shields', fmt(st.shieldMax)], ['Top speed', `${Math.round(st.maxSpeed)} m/s`], ['Turn rate', `${(st.turn * 57.3).toFixed(0)}°/s`],
    ['Beam DPS', Math.round(st.beamDps)], ['Emitters', st.guns], ['Torpedoes', st.torps], ['Cargo', fmt(st.cargo)],
    ['Mining', `${st.mining.toFixed(1)}/s`], ['Warp', `${(st.warpSpeed / 1000).toFixed(1)} km/s`],
  ];
  return `<div class="statgrid">${rows.map(([a, b]) => `<span>${a}</span><span>${b}</span>`).join('')}</div>`;
}

export class Menus {
  constructor(game) {
    this.game = game;
    this.current = null;
    this.hangarSel = null;
    this.shopTab = 'ships';
    this.shopFilter = { q: '', rarity: '', size: '', slot: '', sort: 'price' };
    $('menu-close').addEventListener('click', () => this.close());
    $('menu').addEventListener('click', (e) => { if (e.target.id === 'menu') this.close(); });
    $('menu-body').addEventListener('click', (e) => this.onClick(e));
    $('menu-body').addEventListener('change', (e) => this.onChange(e));
    $('menu-body').addEventListener('input', (e) => this.onInput(e));
    document.querySelectorAll('.nav-btn').forEach((b) => b.addEventListener('click', () => { b.blur(); this.toggle(b.dataset.menu); }));
  }

  get isOpen() { return !$('menu').hidden; }

  toggle(name) {
    if (name === 'hangar') { this.close(); this.game.hangar.toggle(); return; }
    if (this.current === name && this.isOpen) this.close(); else this.open(name);
  }

  open(name) {
    if (name === 'hangar') { this.close(); this.game.hangar.open(); return; }
    if (this.game.hangar.isOpen) this.game.hangar.close();
    this.current = name;
    $('menu').hidden = false;
    $('menu-title').textContent = TITLES[name];
    if (name === 'hangar') this.hangarSel = this.game.state.activeShip;
    this.render(true);
    this.game.audio.sfx('click');
  }

  close() {
    $('menu').hidden = true;
    this.current = null;
  }

  refresh() { if (this.isOpen) this.render(false); }

  render(full) {
    const fn = this['render_' + this.current];
    if (fn) fn.call(this, full);
  }

  // ------------------------------------------------------------ HANGAR
  render_hangar() {
    const { state } = this.game;
    const docked = this.game.isDocked();
    const sel = state.ships.find((s) => s.uid === this.hangarSel) || activeShip(state);
    this.hangarSel = sel.uid;
    const def = shipById(sel.id);
    const st = shipStats(sel);
    const rc = rarityOf(def.rarity).color;
    const list = state.ships.map((s) => {
      const d = shipById(s.id);
      return `<button class="ship-row ${s.uid === sel.uid ? 'sel' : ''}" style="--rc:${rarityOf(d.rarity).color}" data-hsel="${s.uid}">
        <b>${d.name}</b> ${s.uid === state.activeShip ? '<span style="color:#6fe3a2">● active</span>' : ''}
        <small>${rarityOf(d.rarity).name} · ${d.cls} · ${SIZE_NAMES[d.size]} (${d.length} m)</small></button>`;
    }).join('');
    const slots = PART_SLOTS.map((slot) => {
      const cur = sel.loadout[slot.id];
      const owned = PARTS.filter((p) => p.slot === slot.id && state.parts[p.id]);
      const opts = [`<option value="">— empty —</option>`];
      if (cur) opts.push(`<option value="${cur}" selected>${partById(cur).name} (${rarityOf(partById(cur).rarity).name}) — equipped</option>`);
      for (const p of owned) if (p.id !== cur) opts.push(`<option value="${p.id}">${p.name} (${rarityOf(p.rarity).name}) ×${state.parts[p.id]}</option>`);
      const cp = cur ? partById(cur) : null;
      return `<div class="slot"><div class="sname">${slot.icon} ${slot.name}</div>
        ${cp ? `<div style="color:${rarityOf(cp.rarity).color};font-size:12px">${cp.desc}</div>` : '<div style="color:#8193aa;font-size:12px">Nothing fitted</div>'}
        <select data-equip="${slot.id}" ${docked ? '' : 'disabled'}>${opts.join('')}</select></div>`;
    }).join('');
    const swatches = PAINT_PRESETS.map((p, i) => {
      const locked = !state.paints.includes(i);
      return `<button class="swatch ${locked ? 'locked' : ''}" title="${p.name}${locked ? ' (find in chests)' : ''}" data-preset="${i}" style="background:${p.hull}" ${locked ? 'disabled' : ''}><i style="background:${p.accent}"></i></button>`;
    }).join('');
    const sellPrice = Math.round((def.price.credits || 0) * 0.4);
    setHTML($('menu-body'), `
      <div class="hangar">
        <div><div class="section-h">Your fleet (${state.ships.length})</div><div class="list">${list}</div></div>
        <div>
          <div class="card" style="--rc:${rc}">
            <div class="rar">${rarityOf(def.rarity).name} · ${SIZE_NAMES[def.size]} · ${def.length} m</div>
            <h4 style="font-size:20px">${def.name} <span style="color:#8193aa;font-size:14px">${def.cls}</span></h4>
            ${statRows(st)}
            <div class="btn-row">
              ${sel.uid === state.activeShip ? '<span style="color:#6fe3a2">This is your active ship</span>' : `<button class="btn small primary" data-activate="${sel.uid}" ${docked ? '' : 'disabled'}>Fly this ship</button>`}
              ${sel.uid !== state.activeShip ? `<button class="btn small danger" data-sellship="${sel.uid}" ${docked ? '' : 'disabled'}>Sell (+${fmt(sellPrice)} cr)</button>` : ''}
            </div>
            ${docked ? '' : '<div style="color:#ffb454;font-size:12px">Dock at the starbase to swap ships, paint or refit.</div>'}
          </div>
          <div class="section-h">Paint & customization</div>
          <div class="swatches">${swatches}</div>
          <div class="colors">
            <label>Hull <input type="color" data-color="hull" value="${sel.paint.hull}" ${docked ? '' : 'disabled'}></label>
            <label>Accent <input type="color" data-color="accent" value="${sel.paint.accent}" ${docked ? '' : 'disabled'}></label>
            <label>Engine glow <input type="color" data-color="glow" value="${sel.paint.glow}" ${docked ? '' : 'disabled'}></label>
          </div>
          <div class="section-h">Loadout</div>
          <div class="slots">${slots}</div>
        </div>
      </div>`, true);
  }

  // ------------------------------------------------------------ SHOP
  render_shop(full) {
    const f = this.shopFilter;
    if (full || !$('shop-results')) {
      const rarOpts = RARITIES.map((r) => `<option value="${r.id}" ${f.rarity === r.id ? 'selected' : ''}>${r.name}</option>`).join('');
      const extra = this.shopTab === 'ships'
        ? `<select data-filter="size"><option value="">All sizes</option>${Object.entries(SIZE_NAMES).map(([k, v]) => `<option value="${k}" ${f.size === k ? 'selected' : ''}>${v}</option>`).join('')}</select>`
        : `<select data-filter="slot"><option value="">All part types</option>${PART_SLOTS.map((s) => `<option value="${s.id}" ${f.slot === s.id ? 'selected' : ''}>${s.name}</option>`).join('')}</select>`;
      $('menu-body').innerHTML = `
        <div class="tabs">
          <button class="tab ${this.shopTab === 'ships' ? 'on' : ''}" data-shoptab="ships">Ships</button>
          <button class="tab ${this.shopTab === 'parts' ? 'on' : ''}" data-shoptab="parts">Ship parts</button>
          <button class="tab ${this.shopTab === 'sell' ? 'on' : ''}" data-shoptab="sell">Sell parts & cargo</button>
        </div>
        ${this.shopTab === 'sell' ? '' : `<div class="filters">
          <input type="search" id="shop-search" placeholder="Search ${this.shopTab === 'ships' ? 'ships (e.g. destroyer, nova)' : 'parts (e.g. engine, warp, plasma)'}…" value="${esc(f.q)}" />
          <select data-filter="rarity"><option value="">All rarities</option>${rarOpts}</select>
          ${extra}
          <select data-filter="sort"><option value="price" ${f.sort === 'price' ? 'selected' : ''}>Price ↑</option><option value="rarity" ${f.sort === 'rarity' ? 'selected' : ''}>Rarity ↓</option><option value="name" ${f.sort === 'name' ? 'selected' : ''}>Name</option></select>
        </div>`}
        <div id="shop-results"></div>`;
      const s = $('shop-search');
      if (s && full) setTimeout(() => s.focus(), 0);
    }
    this.renderShopResults();
  }

  renderShopResults() {
    const { state } = this.game;
    const f = this.shopFilter;
    const q = f.q.trim().toLowerCase();
    const docked = this.game.isDocked();
    const yard = this.game.stationStats.shipyardLevel;
    let html = '';
    if (this.shopTab === 'ships') {
      let list = SHIPS.filter((s) => (!f.rarity || s.rarity === f.rarity) && (!f.size || s.size === f.size) &&
        (!q || `${s.name} ${s.cls} ${rarityOf(s.rarity).name} ${SIZE_NAMES[s.size]}`.toLowerCase().includes(q)));
      list = this.sortList(list, (s) => s.price.credits + (s.price.crystals || 0) * 300);
      html = `<div class="grid">${list.map((s) => {
        const st = shipStats({ id: s.id, loadout: {} });
        const owned = state.ships.filter((x) => x.id === s.id).length;
        const needYard = SIZE_SHIPYARD[s.size];
        const yardOk = yard >= needYard;
        const ok = canAfford(state, s.price) && yardOk && docked;
        const why = !docked ? 'Dock to buy' : !yardOk ? `Needs Shipyard Lv ${needYard}` : '';
        return `<div class="card" style="--rc:${rarityOf(s.rarity).color}">
          <div class="rar">${rarityOf(s.rarity).name} · ${SIZE_NAMES[s.size]}</div>
          <h4>${s.name} <span style="color:#8193aa;font-weight:400">${s.cls}</span></h4>
          <div class="meta">${s.length} m long${owned ? ` · owned ×${owned}` : ''}</div>
          ${statRows(st)}
          <div class="price">${fmtCost(s.price)}</div>
          <div class="btn-row"><button class="btn small primary" data-buyship="${s.id}" ${ok ? '' : 'disabled'}>Buy</button>${why ? `<span style="color:#ffb454;font-size:11px;align-self:center">${why}</span>` : ''}</div>
        </div>`;
      }).join('') || '<p>No ships match your search.</p>'}</div>`;
    } else if (this.shopTab === 'parts') {
      let list = PARTS.filter((p) => (!f.rarity || p.rarity === f.rarity) && (!f.slot || p.slot === f.slot) &&
        (!q || `${p.name} ${p.slot} ${PART_SLOTS.find((s) => s.id === p.slot).name} ${rarityOf(p.rarity).name} ${p.desc}`.toLowerCase().includes(q)));
      list = this.sortList(list, (p) => p.price.credits + p.price.crystals * 300);
      html = `<div class="grid">${list.map((p) => {
        const slot = PART_SLOTS.find((s) => s.id === p.slot);
        const ok = p.shop && canAfford(state, p.price);
        return `<div class="card" style="--rc:${rarityOf(p.rarity).color}">
          <div class="rar">${rarityOf(p.rarity).name} · ${slot.name}</div>
          <h4>${slot.icon} ${p.name}</h4>
          <div class="desc">${p.desc}</div>
          <div class="meta">In storage: ${state.parts[p.id] || 0}</div>
          <div class="price">${p.shop ? fmtCost(p.price) : 'Chest drop only'}</div>
          <div class="btn-row"><button class="btn small primary" data-buypart="${p.id}" ${ok ? '' : 'disabled'}>Buy</button></div>
        </div>`;
      }).join('') || '<p>No parts match your search.</p>'}</div>`;
    } else {
      const owned = Object.entries(state.parts).filter(([, n]) => n > 0).map(([id, n]) => ({ p: partById(id), n })).filter((x) => x.p);
      html = `<p style="color:#8193aa">Parts sell for 40% of their shop value. Equipped parts must be unequipped in the Hangar first.</p>
        <div class="grid">${owned.map(({ p, n }) => `<div class="card" style="--rc:${rarityOf(p.rarity).color}">
          <div class="rar">${rarityOf(p.rarity).name}</div><h4>${p.name}</h4><div class="meta">×${n}</div>
          <div class="btn-row"><button class="btn small" data-sellpart="${p.id}">Sell 1 (+${fmt(Math.round(p.price.credits * 0.4))} cr)</button></div></div>`).join('') || '<p>No spare parts in storage.</p>'}</div>
        <div class="section-h">Trade ore</div>
        <div class="btn-row"><button class="btn small" data-sellore="100" ${state.ore >= 100 ? '' : 'disabled'}>Sell 100 ore (+300 cr)</button>
        <button class="btn small" data-sellore="all" ${state.ore >= 1 ? '' : 'disabled'}>Sell all ore (+${fmt(state.ore * 3)} cr)</button></div>`;
    }
    setHTML($('shop-results'), html);
  }

  sortList(list, priceFn) {
    const s = this.shopFilter.sort;
    if (s === 'name') return list.sort((a, b) => a.name.localeCompare(b.name));
    if (s === 'rarity') return list.sort((a, b) => rarityIndex(b.rarity) - rarityIndex(a.rarity) || priceFn(b) - priceFn(a));
    return list.sort((a, b) => priceFn(a) - priceFn(b));
  }

  // ------------------------------------------------------------ QUESTS
  loadLeaderboard() {
    if (!cloud.cloudEnabled || this._lbLoading) return;
    this._lbLoading = true;
    cloud.leaderboard(20).then((rows) => {
      const me = this.game.account?.display;
      this.lbHtml = rows.length ? `<table class="lb"><tr><th>#</th><th>Commander</th><th>Kills</th><th>Waves</th><th>Ships</th></tr>${rows.map((r, i) => `<tr class="${r.commander === me ? 'me' : ''}"><td>${i + 1}</td><td>${esc(r.commander)}</td><td>${r.kills}</td><td>${r.waves}</td><td>${r.ships}</td></tr>`).join('')}</table>` : '<p class="note">No scores yet. Cloud players appear here after their first sync.</p>';
    }).catch(() => { this.lbHtml = '<p class="note">Leaderboard unavailable right now.</p>'; })
      .finally(() => { this._lbLoading = false; this._lbAt = Date.now(); if (this.current === 'quests') this.render(); });
  }

  render_quests() {
    if (cloud.cloudEnabled && (!this._lbAt || Date.now() - this._lbAt > 60000)) this.loadLeaderboard();
    const g = this.game;
    const story = g.storyQuest();
    const rewardTxt = (r) => [r.credits && `${fmt(r.credits)} cr`, r.crystals && `${r.crystals} ◆`, r.chest && `${rarityOf(r.chest).name} chest`].filter(Boolean).join(' + ');
    const qCard = (q, prog, claimAttr) => {
      const done = prog >= q.count;
      return `<div class="quest ${done ? 'done' : ''}">
        <div><h4>${q.title}</h4><div style="color:#b5c3d5">${q.text}</div>
        <div class="qbar" style="margin-top:6px"><i style="width:${Math.min(100, (prog / q.count) * 100)}%"></i></div>
        <div class="meta" style="font:11px monospace;color:#8193aa;margin-top:3px">${Math.floor(Math.min(prog, q.count))} / ${q.count}</div></div>
        <div style="text-align:right"><div class="reward">${rewardTxt(q.reward)}</div>
        <button class="btn small ${done ? 'primary' : ''}" ${claimAttr} ${done ? '' : 'disabled'}>Claim</button></div></div>`;
    };
    setHTML($('menu-body'), `
      <div class="section-h">Story (${Math.min(g.state.story, g.storyCount())} / ${g.storyCount()})</div>
      ${story ? qCard(story, g.state.storyProgress, 'data-claimstory="1"') : '<p style="color:#6fe3a2">All story missions complete. Outstanding work, Commander!</p>'}
      <div class="section-h">Contracts (repeatable)</div>
      ${g.state.contracts.map((c) => qCard(c, c.progress || 0, `data-claimcontract="${c.id}"`)).join('')}
      <div class="btn-row"><button class="btn small ghost" data-rerollcontracts="1" ${g.state.credits >= 200 ? '' : 'disabled'}>New contracts (200 cr)</button></div>
      ${cloud.cloudEnabled ? `<div class="section-h">Leaderboard — raiders destroyed</div><div id="leaderboard">${this.lbHtml || '<p class="note">Loading…</p>'}</div>` : ''}
    `);
  }

  // ------------------------------------------------------------ CHESTS
  render_chests() {
    const { state } = this.game;
    const cards = CHEST_TIERS.map((t) => {
      const n = state.chests[t] || 0;
      const r = rarityOf(t);
      return `<div class="card chest-card" style="--rc:${r.color}">
        <div class="rar">${r.name} chest</div><div class="chest-icon">${icon('chests')}</div>
        <h4>×${n}</h4>
        <div class="btn-row" style="justify-content:center"><button class="btn small primary" data-openchest="${t}" ${n ? '' : 'disabled'}>Open</button></div></div>`;
    }).join('');
    setHTML($('menu-body'), `
      <div class="grid">${cards}</div>
      <div class="section-h">Where to find chests</div>
      <ul style="color:#b5c3d5;line-height:1.8">
        <li>Glowing chests float in space at every location. Fly close and press <b>C</b> (or the green button) to collect them. Chests respawn after a few minutes.</li>
        <li>Rare chests in the Helix Ice Field and Derelict Graveyard; epic and legendary chests in the Veil Nebula.</li>
        <li>Story quests, Vorr Marauders and Wardens drop chests. Salvage Yard outposts find them too.</li>
        <li>Chests can contain credits, ore, crystals, ship parts of any rarity, paint jobs and even whole ships.</li>
      </ul>`);
  }

  // ------------------------------------------------------------ OUTPOSTS
  render_outposts() {
    const g = this.game;
    const { state } = g;
    const rows = LOCATIONS.filter((l) => l.outpost).map((l) => {
      const type = l.outpost;
      const def = OUTPOSTS[type];
      const o = state.outposts[l.id];
      const here = g.atSite(l.id);
      if (!o) {
        const cost = outpostUpgradeCost(type, 1);
        return `<div class="card" style="--rc:#6fe3a2"><div class="rar">Outpost site · ${l.name}</div><h4>${def.name}</h4><div class="desc">${def.desc}</div>
          <div class="meta">Produces ${Object.entries(outpostRate(type, 1)).map(([k, v]) => `${Math.round(v)} ${k}/h`).join(', ')} at level 1</div>
          <div class="price">${fmtCost(cost)}</div>
          <div class="btn-row"><button class="btn small primary" data-buildoutpost="${l.id}" ${here && canAfford(state, cost) ? '' : 'disabled'}>Build here</button>
          ${here ? '' : `<button class="btn small" data-warp="${l.id}">Warp to site</button>`}</div>
          ${here ? '' : '<div style="color:#8193aa;font-size:12px">Warp there and fly into the green ring to build.</div>'}</div>`;
      }
      const rate = outpostRate(o.type, o.level);
      const up = o.level < OUTPOST_MAX_LEVEL ? outpostUpgradeCost(type, o.level + 1) : null;
      const stored = Object.entries(o.stored || {}).map(([k, v]) => `${Math.floor(v)} ${k}`).join(', ') || 'nothing yet';
      return `<div class="card" style="--rc:#4fa3ff"><div class="rar">${l.name} · Level ${o.level}/${OUTPOST_MAX_LEVEL}</div><h4>${def.name}</h4>
        <div class="meta">${Object.entries(rate).map(([k, v]) => `${Math.round(v)} ${k}/h`).join(', ')} · stores 8 h</div>
        <div class="desc">Stored: <b>${stored}</b>${o.storedChests ? ` + ${o.storedChests} chest(s)` : ''}</div>
        <div class="btn-row"><button class="btn small primary" data-collect="${l.id}">Collect</button>
        ${up ? `<button class="btn small" data-upoutpost="${l.id}" ${canAfford(state, up) ? '' : 'disabled'}>Upgrade · ${fmtCost(up)}</button>` : '<span style="color:#6fe3a2">Max level</span>'}</div></div>`;
    }).join('');
    setHTML($('menu-body'), `<p style="color:#8193aa">Outposts keep producing even while you're offline (up to 8 hours of storage). Cargo drones deliver to your starbase when you collect.</p><div class="grid">${rows}</div>`);
  }

  // ------------------------------------------------------------ MAP
  render_map(full) {
    const g = this.game;
    const here = g.currentLocation();
    const st = g.shipStats;
    const list = LOCATIONS.map((l) => {
      const d = g.player.pos.distanceTo({ x: l.pos[0], y: l.pos[1], z: l.pos[2], ...{} });
      const eta = Math.round(st.warpCharge + d / st.warpSpeed * 1.4 + 2);
      return `<div class="loc"><h4>${l.name} ${l.id === here ? '<span style="color:#6fe3a2">(you are here)</span>' : ''}</h4>
        <div style="color:#b5c3d5;font-size:12px">${l.desc}</div>
        <div class="danger">Danger ${'●'.repeat(l.danger)}${'○'.repeat(5 - l.danger)} · ${(d / 1000).toFixed(1)} km · ~${eta}s</div>
        ${l.id === here ? '' : `<div class="btn-row"><button class="btn small primary" data-warp="${l.id}">Warp</button></div>`}</div>`;
    }).join('');
    if (full || !$('map-canvas')) {
      $('menu-body').innerHTML = `<div class="map"><canvas id="map-canvas" width="640" height="520"></canvas><div id="map-list"></div></div>`;
    }
    setHTML($('map-list'), list);
    this.drawMap();
  }

  drawMap() {
    const c = $('map-canvas');
    if (!c) return;
    const g = c.getContext('2d');
    const W = c.width, H = c.height;
    g.clearRect(0, 0, W, H);
    const scale = 0.0052, cx = W / 2 + 20, cy = H / 2 - 10;
    const P = (x, z) => [cx + x * scale, cy + z * scale];
    g.strokeStyle = 'rgba(111,195,255,0.12)';
    for (let r = 10000; r <= 60000; r += 10000) { g.beginPath(); g.arc(cx, cy, r * scale, 0, Math.PI * 2); g.stroke(); }
    // planet
    const [px, py] = P(-7500, -13000);
    g.fillStyle = '#1d4b7a'; g.beginPath(); g.arc(px, py, 6200 * scale, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#8193aa'; g.font = '11px monospace'; g.fillText('Kepler-442 b', px - 34, py + 6200 * scale + 12);
    const [mx, my] = P(26000, -38000);
    g.fillStyle = '#777'; g.beginPath(); g.arc(mx, my, 4, 0, Math.PI * 2); g.fill();
    for (const l of LOCATIONS) {
      const [x, y] = P(l.pos[0], l.pos[2]);
      g.fillStyle = l.danger >= 4 ? '#ff5a5a' : l.danger >= 3 ? '#ffb454' : '#6fc3ff';
      g.beginPath(); g.arc(x, y, 6, 0, Math.PI * 2); g.fill();
      g.fillStyle = '#dbe7f5'; g.font = '12px sans-serif'; g.fillText(l.name, x + 10, y + 4);
      if (this.game.state.outposts[l.id]) { g.fillStyle = '#6fe3a2'; g.fillText('⌂ outpost', x + 10, y + 18); }
    }
    const p = this.game.player.pos;
    const [ux, uy] = P(p.x, p.z);
    g.fillStyle = '#ffffff'; g.beginPath(); g.arc(ux, uy, 4, 0, Math.PI * 2); g.fill();
    g.strokeStyle = '#ffffff'; g.beginPath(); g.arc(ux, uy, 9, 0, Math.PI * 2); g.stroke();
    g.fillText('You', ux + 12, uy - 8);
  }

  // ------------------------------------------------------------ SETTINGS
  render_settings() {
    const g = this.game;
    setHTML($('menu-body'), `
      <div class="section-h">Account</div>
      <p>Signed in as <b>${esc(g.account?.display || 'Guest')}</b>${g.account?.email ? ` (${esc(g.account.email)})` : ''}.</p>
      <div class="stat-row"><span>Saved on this device (IndexedDB)</span><span style="color:#5ee6a0">Yes, every 15 s</span></div>
      <div class="stat-row"><span>Cloud save (Supabase)</span><span>${g.account?.cloud ? `<span style="color:#5ee6a0">On</span> · ${esc(g.cloudStatus || 'waiting')}` : cloud.cloudEnabled ? 'Off — log in with an email to turn it on' : 'Not set up on this server'}</span></div>
      <div class="btn-row"><button class="btn small" data-logout="1">Log out</button><button class="btn small" data-savenow="1">${g.account?.cloud ? 'Sync now' : 'Save now'}</button></div>
      <div class="section-h">Sound</div>
      <div class="opt"><div class="opt-label">Music <b data-vollbl="music">${Math.round(g.audio.getVolumes().music * 100)}%</b></div><input type="range" min="0" max="1" step="0.05" data-vol="music" value="${g.audio.getVolumes().music}"></div>
      <div class="opt"><div class="opt-label">Sound effects <b data-vollbl="sfx">${Math.round(g.audio.getVolumes().sfx * 100)}%</b></div><input type="range" min="0" max="1" step="0.05" data-vol="sfx" value="${g.audio.getVolumes().sfx}"></div>
      <p class="note">The soundtrack is generated live and changes with where you are: the starbase, the ice field, the nebula, raids and the planet surface.</p>
      <div class="section-h">Graphics</div>
      <select data-quality="1">${['low', 'medium', 'high'].map((q) => `<option value="${q}" ${g.world.quality === q ? 'selected' : ''}>${q[0].toUpperCase() + q.slice(1)}</option>`).join('')}</select>
      <span style="color:#8193aa;margin-left:8px">${g.world.fps ? Math.round(g.world.fps) + ' FPS' : ''} · resolution scales down automatically if the game slows.</span>
      <div class="btn-row"><button class="btn small" data-fps="1">${g.fpsShown() ? 'Hide' : 'Show'} FPS counter</button></div>
      <div class="section-h">Controls</div>
      <div class="opt"><div class="opt-label">Steering sensitivity <b data-ctllbl="sens">${Math.round(g.controlSettings.settings.sens * 100)}%</b></div><input type="range" min="0.5" max="1.6" step="0.05" data-ctl="sens" value="${g.controlSettings.settings.sens}"></div>
      <div class="opt"><div class="opt-label">Throttle</div><div class="seg">
        <button data-throttle="hold" class="${g.controlSettings.settings.throttleMode === 'hold' ? 'on' : ''}">Hold W to thrust</button>
        <button data-throttle="cruise" class="${g.controlSettings.settings.throttleMode === 'cruise' ? 'on' : ''}">Cruise (W/S set speed, X stops)</button></div></div>
      <div class="opt"><div class="opt-label">Pitch</div><div class="seg">
        <button data-invert="0" class="${!g.controlSettings.settings.invert ? 'on' : ''}">Up = nose up</button>
        <button data-invert="1" class="${g.controlSettings.settings.invert ? 'on' : ''}">Inverted (flight-sim)</button></div></div>
      <p class="note">Controller: left stick steers, right stick rolls and lifts, RT/LT thrust and brake, A fire, B torpedo, X land/open, Y dock, LB/RB boost, Start warp map, Back flight assist.</p>
      <div class="btn-row"><button class="btn small" data-help="1">Show controls</button><button class="btn small" data-fullscreen="1">Fullscreen</button><button class="btn small" data-fa="1">Flight assist: ${g.player.flightAssist ? 'on' : 'off'}</button></div>
      <div class="section-h">Danger zone</div>
      <div class="btn-row"><button class="btn small danger" data-reset="1">Reset all progress</button></div>`);
  }

  // ------------------------------------------------------------ events
  onClick(e) {
    const b = e.target.closest('button');
    if (!b || b.disabled) return;
    const g = this.game;
    const d = b.dataset;
    if (d.hsel) { this.hangarSel = d.hsel; this.render(); return; }
    if (d.activate) g.setActiveShip(d.activate);
    else if (d.sellship) { if (confirm('Sell this ship? Parts fitted to it go back to storage.')) g.sellShip(d.sellship); }
    else if (d.preset !== undefined) g.setPaint(this.hangarSel, { ...PAINT_PRESETS[+d.preset] });
    else if (d.shoptab) { this.shopTab = d.shoptab; this.render(true); return; }
    else if (d.buyship) g.buyShip(d.buyship);
    else if (d.buypart) g.buyPart(d.buypart);
    else if (d.sellpart) g.sellPart(d.sellpart);
    else if (d.sellore) g.sellOre(d.sellore === 'all' ? Infinity : +d.sellore);
    else if (d.claimstory) g.claimStory();
    else if (d.claimcontract) g.claimContract(d.claimcontract);
    else if (d.rerollcontracts) g.rerollContracts();
    else if (d.openchest) g.openChest(d.openchest);
    else if (d.buildoutpost) g.buildOutpost(d.buildoutpost);
    else if (d.upoutpost) g.upgradeOutpost(d.upoutpost);
    else if (d.collect) g.collectOutpost(d.collect);
    else if (d.warp) { this.close(); g.warpTo(d.warp); return; }
    else if (d.logout) { g.logout(); return; }
    else if (d.fps) g.toggleFps(!g.fpsShown());
    else if (d.throttle) g.controlSettings.set({ throttleMode: d.throttle });
    else if (d.invert !== undefined) g.controlSettings.set({ invert: d.invert === '1' });
    else if (d.fullscreen) g.goFullscreen();
    else if (d.fa) g.player.flightAssist = !g.player.flightAssist;
    else if (d.savenow) { g.save(true).then(() => { g.ui.toast(g.account?.cloud ? `Saved. Cloud: ${g.cloudStatus || 'synced'}.` : 'Saved on this device.', 'good'); this.render(); }); }
    else if (d.help) { this.close(); g.toggleHelp(); return; }
    else if (d.reset) { if (confirm('Erase this commander\'s progress and start over?')) { this.close(); g.resetProgress(); return; } }
    this.render();
  }

  onChange(e) {
    const t = e.target;
    const g = this.game;
    if (t.dataset.equip !== undefined) { g.equip(this.hangarSel, t.dataset.equip, t.value || null); this.render(); }
    else if (t.dataset.color) {
      const ship = g.state.ships.find((s) => s.uid === this.hangarSel);
      g.setPaint(this.hangarSel, { ...ship.paint, [t.dataset.color]: t.value });
      this.render();
    } else if (t.dataset.filter) { this.shopFilter[t.dataset.filter] = t.value; this.renderShopResults(); }
    else if (t.dataset.quality) { g.setQuality(t.value); this.render(); }
  }

  onInput(e) {
    if (e.target.dataset.ctl) {
      const v = +e.target.value;
      this.game.controlSettings.set({ [e.target.dataset.ctl]: v });
      const l = document.querySelector(`[data-ctllbl="${e.target.dataset.ctl}"]`); if (l) l.textContent = Math.round(v * 100) + '%';
      return;
    }
    if (e.target.dataset.vol) {
      const k = e.target.dataset.vol, v = +e.target.value;
      this.game.audio.setVolumes({ [k]: v });
      const l = document.querySelector(`[data-vollbl="${k}"]`); if (l) l.textContent = Math.round(v * 100) + '%';
      return;
    }
    if (e.target.id === 'shop-search') { this.shopFilter.q = e.target.value; this.renderShopResults(); }
  }
}
