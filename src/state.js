// Game state, economy rules and derived stats.
import { SHIPS, shipById, partById, PART_SLOTS, PAINT_PRESETS, STORY, makeContract, OUTPOSTS, OUTPOST_STORAGE_HOURS, rarityIndex, randomRegistry } from './data.js';

export const SAVE_VERSION = 2;
export const SLOT_COUNT = 12;
export const MAX_LEVEL = 3;

export const MODULES = {
  solar: { name: 'Solar Array', desc: 'Sun-tracking photovoltaic wings. Clean, steady power.', cost: { credits: 150, ore: 0 }, power: 10, crew: 0 },
  reactor: { name: 'Fusion Reactor', desc: 'Fusion core with radiator wings. Huge power output.', cost: { credits: 650, ore: 120 }, power: 36, crew: 2 },
  habitat: { name: 'Habitat Module', desc: 'Pressurised quarters for crew. Raises crew capacity.', cost: { credits: 250, ore: 20 }, power: -3, crew: 0, crewCap: 10 },
  refinery: { name: 'Ore Refinery', desc: 'Smelts raw ore into refined metals sold for credits.', cost: { credits: 400, ore: 40 }, power: -6, crew: 2, refine: 1.5 },
  turret: { name: 'Defense Battery', desc: 'Twin particle-beam turret. Engages raiders within 750 m.', cost: { credits: 350, ore: 60 }, power: -5, crew: 2, damage: 14, range: 750, rate: 0.9 },
  shield: { name: 'Shield Generator', desc: 'Projects a deflector bubble around the station.', cost: { credits: 500, ore: 100 }, power: -8, crew: 2, shield: 260, regen: 7 },
  shipyard: { name: 'Shipyard', desc: 'Lets you buy and fly bigger ships. Level 1: medium, 2: large, 3: capital.', cost: { credits: 800, ore: 150 }, power: -4, crew: 3, unique: true },
  sensor: { name: 'Sensor Array', desc: 'Deep-space dish. Earlier raid warnings and extra trade income.', cost: { credits: 300, ore: 30 }, power: -3, crew: 1, trade: 3 },
};

export const HUB = { power: 6, crewCap: 8, trade: 2 };
export const STATION_HULL_MAX = 1200;

let uidCounter = 0;
export const uid = () => Date.now().toString(36) + (uidCounter++).toString(36) + Math.floor(Math.random() * 1e6).toString(36);

export function moduleCost(type, level) {
  const c = MODULES[type].cost;
  const mult = level === 1 ? 1 : 0.85 * level;
  return { credits: Math.round(c.credits * mult), ore: Math.round(c.ore * mult) };
}

export function makeShip(id, paintIndex = 0) {
  const def = shipById(id);
  // explorer-line ships come in a light grey livery by default
  const p = PAINT_PRESETS[def && def.design && def.design.command === 'disc' ? 8 : paintIndex % PAINT_PRESETS.length];
  return {
    uid: uid(), id,
    name: def ? def.name : 'Starship',
    registry: randomRegistry(),
    paint: { hull: p.hull, accent: p.accent, trim: p.trim, glow: p.glow, finish: p.finish },
    design: {},
    loadout: Object.fromEntries(PART_SLOTS.map((s) => [s.id, null])),
  };
}

export function newState() {
  const slots = new Array(SLOT_COUNT).fill(null);
  slots[0] = { type: 'solar', level: 1 };
  slots[3] = { type: 'habitat', level: 1 };
  const starter = makeShip('kestrel', 0);
  starter.loadout.engine = 'engine-0';
  starter.loadout.beam = 'beam-0';
  starter.loadout.mining = 'mining-0';
  return {
    version: SAVE_VERSION,
    credits: 1500,
    ore: 60,
    crystals: 0,
    slots,
    stationHull: STATION_HULL_MAX,
    stationShield: 0,
    wave: 0,
    raidTimer: 240,
    raidActive: false,
    ships: [starter],
    activeShip: starter.uid,
    parts: { 'shield-0': 1, 'cargo-0': 1 },
    chests: { common: 1 },
    paints: [0, 1, 2, 8],
    outposts: {},
    story: 0,
    storyProgress: 0,
    contracts: [makeContract(1), makeContract(1), makeContract(1)],
    location: 'home',
    stats: { kills: 0, mined: 0, crystalsMined: 0, earned: 0, time: 0, chests: 0 },
    savedAt: Date.now(),
  };
}

export function migrate(s) {
  if (!s || typeof s !== 'object' || !Array.isArray(s.slots)) return null;
  const base = newState();
  const out = { ...base, ...s, stats: { ...base.stats, ...(s.stats || {}) } };
  if (!Array.isArray(out.ships) || !out.ships.length) { out.ships = base.ships; out.activeShip = base.activeShip; }
  out.ships = out.ships.filter((sh) => shipById(sh.id));
  if (!out.ships.find((sh) => sh.uid === out.activeShip)) out.activeShip = out.ships[0].uid;
  for (const sh of out.ships) {
    sh.loadout = { ...Object.fromEntries(PART_SLOTS.map((p) => [p.id, null])), ...(sh.loadout || {}) };
    sh.paint = { ...base.ships[0].paint, ...(sh.paint || {}) };
    if (!sh.paint.trim) sh.paint.trim = '#6c737d';
    sh.design = sh.design || {};
    if (!sh.name) sh.name = shipById(sh.id).name;
    if (!sh.registry) sh.registry = randomRegistry();
  }
  out.version = SAVE_VERSION;
  out.raidActive = false;
  out.raidTimer = Math.max(60, out.raidTimer || 120);
  if (!Array.isArray(out.contracts) || out.contracts.length < 3) out.contracts = [makeContract(1), makeContract(1), makeContract(1)];
  out.location = 'home';
  return out;
}

export function activeShip(state) {
  return state.ships.find((s) => s.uid === state.activeShip) || state.ships[0];
}

// ---------------------------------------------------------------- derived stats
export function stationStats(state) {
  let produced = HUB.power, consumed = 0, crewCap = HUB.crewCap, crewNeed = 0, trade = HUB.trade;
  let shieldMax = 0, shieldRegen = 0, refine = 0, hasShipyard = false, shipyardLevel = 0, sensors = 0;
  for (const s of state.slots) {
    if (!s) continue;
    const m = MODULES[s.type];
    const L = s.level;
    if (m.power > 0) produced += m.power * L; else consumed += -m.power * (0.7 + 0.3 * L);
    crewNeed += m.crew * (L === 1 ? 1 : L - 0.5);
    if (m.crewCap) crewCap += m.crewCap * L;
    if (m.trade) { trade += m.trade * L; sensors += L; }
    if (m.shield) { shieldMax += m.shield * L; shieldRegen += m.regen * L; }
    if (m.refine) refine += m.refine * L;
    if (s.type === 'shipyard') { hasShipyard = true; shipyardLevel = L; }
  }
  crewNeed = Math.ceil(crewNeed);
  const powerEff = consumed <= 0 ? 1 : Math.min(1, produced / consumed);
  const crewEff = crewNeed <= 0 ? 1 : Math.min(1, crewCap / crewNeed);
  const eff = Math.min(powerEff, crewEff);
  return { produced, consumed, crewCap, crewNeed, trade, shieldMax, shieldRegen, refine, hasShipyard, shipyardLevel, sensors, eff, powerEff, crewEff };
}

export function shipStats(ship) {
  const def = shipById(ship.id);
  const b = def.stats;
  const bonus = (slot) => {
    const id = ship.loadout[slot];
    const p = id ? partById(id) : null;
    return p ? p.bonus / 100 : 0;
  };
  const tierOf = (slot) => { const id = ship.loadout[slot]; const p = id ? partById(id) : null; return p ? p.tier : -1; };
  const eng = bonus('engine');
  const L = def.length;
  return {
    def,
    length: L,
    radius: L * 0.42,
    hullMax: Math.round(b.hull * (1 + bonus('armor'))),
    shieldMax: Math.round(b.shield * (1 + bonus('shield'))),
    shieldRegen: (6 + b.shield * 0.03) * (1 + bonus('shield')),
    thrust: b.thrust * (1 + eng),
    maxSpeed: b.speed * (1 + eng * 0.8),
    turn: b.turn * (1 + eng * 0.15),
    beamDps: 26 * b.guns * (1 + bonus('beam')) * (ship.loadout.beam ? 1 : 0.6),
    guns: b.guns,
    beamRange: 650 + L * 3,
    mining: 4.5 * (b.mining || 1) * (1 + bonus('mining')) * (ship.loadout.mining ? 1 : 0.5),
    crystalYield: 0.35 + Math.max(0, tierOf('mining')) * 0.12,
    cargo: Math.round(b.cargo * (1 + bonus('cargo'))),
    torps: ship.loadout.torpedo ? b.torps + Math.round(bonus('torpedo') * 10) : Math.ceil(b.torps / 2),
    torpDamage: 90 * (1 + bonus('torpedo')) * (ship.loadout.torpedo ? 1 : 0.7),
    warpSpeed: 9000 * (b.warp || 1) * (1 + bonus('warp')),
    warpCharge: Math.max(1.2, 4.2 - Math.max(0, tierOf('warp') + 1) * 0.45) * (L > 100 ? 1.3 : 1),
    hasWarp: true,
  };
}

// ---------------------------------------------------------------- costs
export function canAfford(state, cost) {
  return state.credits >= (cost.credits || 0) && state.ore >= (cost.ore || 0) && state.crystals >= (cost.crystals || 0);
}
export function pay(state, cost) {
  state.credits -= cost.credits || 0;
  state.ore -= cost.ore || 0;
  state.crystals -= cost.crystals || 0;
}
export function fmtCost(cost) {
  const parts = [];
  if (cost.credits) parts.push(`${cost.credits.toLocaleString()} cr`);
  if (cost.ore) parts.push(`${cost.ore.toLocaleString()} ore`);
  if (cost.crystals) parts.push(`${cost.crystals.toLocaleString()} ◆`);
  return parts.join(' · ') || 'free';
}

// ---------------------------------------------------------------- inventory helpers
export function addPart(state, id, n = 1) {
  state.parts[id] = (state.parts[id] || 0) + n;
}
export function takePart(state, id) {
  if (!state.parts[id]) return false;
  state.parts[id]--;
  if (state.parts[id] <= 0) delete state.parts[id];
  return true;
}
export function addChest(state, tier, n = 1) {
  state.chests[tier] = (state.chests[tier] || 0) + n;
}

// ---------------------------------------------------------------- outposts
export function outpostRate(type, level) {
  const p = OUTPOSTS[type].produces;
  const out = {};
  for (const [k, v] of Object.entries(p)) out[k] = v * level * (1 + (level - 1) * 0.15); // per hour
  return out;
}

// accumulate offline/online production up to storage cap
export function tickOutposts(state, now = Date.now()) {
  for (const [site, o] of Object.entries(state.outposts)) {
    const hours = Math.max(0, (now - (o.last || now)) / 3600000);
    o.last = now;
    const rate = outpostRate(o.type, o.level);
    o.stored = o.stored || {};
    for (const [k, v] of Object.entries(rate)) {
      const cap = v * OUTPOST_STORAGE_HOURS;
      o.stored[k] = Math.min(cap, (o.stored[k] || 0) + v * hours);
    }
    if (OUTPOSTS[o.type].chestChance) {
      o.chestT = (o.chestT || 0) + hours;
      while (o.chestT >= 2) { o.chestT -= 2; if (Math.random() < OUTPOSTS[o.type].chestChance) o.storedChests = Math.min(5, (o.storedChests || 0) + 1); }
    }
  }
}

export function bigShipOwned(state) {
  return state.ships.some((s) => ['L', 'XL'].includes(shipById(s.id).size));
}
export function distinctShips(state) {
  return new Set(state.ships.map((s) => s.id)).size;
}
export { SHIPS, STORY, rarityIndex };
