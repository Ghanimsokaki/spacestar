// Game data, economy and persistence.

export const SAVE_KEY = 'spacestar-save-v1';
export const SLOT_COUNT = 12;
export const MAX_LEVEL = 3;

export const MODULES = {
  solar: { name: 'Solar Array', desc: 'Sun-tracking photovoltaic wings. Clean, steady power.', cost: { credits: 150, ore: 0 }, power: 10, crew: 0 },
  reactor: { name: 'Fusion Reactor', desc: 'Deuterium–helium-3 fusion core with radiator wings. Huge power output.', cost: { credits: 650, ore: 120 }, power: 36, crew: 2 },
  habitat: { name: 'Habitat Module', desc: 'Pressurised quarters for crew. Raises crew capacity.', cost: { credits: 250, ore: 20 }, power: -3, crew: 0, crewCap: 10 },
  refinery: { name: 'Ore Refinery', desc: 'Smelts raw ore into refined metals sold on the market for credits.', cost: { credits: 400, ore: 40 }, power: -6, crew: 2, refine: 1.5 },
  turret: { name: 'Defense Battery', desc: 'Twin particle-beam turret. Engages raiders within 750 m.', cost: { credits: 350, ore: 60 }, power: -5, crew: 2, damage: 14, range: 750, rate: 0.9 },
  shield: { name: 'Shield Generator', desc: 'Projects a deflector bubble around the station that absorbs fire.', cost: { credits: 500, ore: 100 }, power: -8, crew: 2, shield: 260, regen: 7 },
  shipyard: { name: 'Shipyard', desc: 'Construction cradle. Unlocks starship upgrades. One per station.', cost: { credits: 800, ore: 150 }, power: -4, crew: 3, unique: true },
  sensor: { name: 'Sensor Array', desc: 'Deep-space dish. Earlier raid warnings and extra trade income.', cost: { credits: 300, ore: 30 }, power: -3, crew: 1, trade: 3 },
};

export const SHIP_UPGRADES = {
  weapons: { name: 'Beam Emitters', desc: '+35% beam damage, +2 torpedoes per level' },
  hull: { name: 'Hull Plating', desc: '+60 hull integrity per level' },
  shields: { name: 'Deflectors', desc: '+45 shield capacity per level' },
  engines: { name: 'Impulse Engines', desc: '+15% thrust and top speed per level' },
  mining: { name: 'Mining Laser', desc: '+50% ore extraction rate per level' },
  cargo: { name: 'Cargo Hold', desc: '+40 ore capacity per level' },
};
export const SHIP_MAX_LEVEL = 4;

export const HUB = { power: 6, crewCap: 8, trade: 2 };
export const STATION_HULL_MAX = 1200;

export function moduleCost(type, level) {
  // level = level being purchased (1 = build)
  const c = MODULES[type].cost;
  const mult = level === 1 ? 1 : 0.85 * level;
  return { credits: Math.round(c.credits * mult), ore: Math.round(c.ore * mult) };
}

export function shipUpgradeCost(level) {
  // cost to reach `level`
  return { credits: 280 * level, ore: 45 * level };
}

export function newState() {
  const slots = new Array(SLOT_COUNT).fill(null);
  slots[0] = { type: 'solar', level: 1 };
  slots[3] = { type: 'habitat', level: 1 };
  return {
    version: 1,
    credits: 700,
    ore: 60,
    slots,
    stationHull: STATION_HULL_MAX,
    stationShield: 0,
    wave: 0,
    raidTimer: 240,
    raidActive: false,
    ship: { weapons: 0, hull: 0, shields: 0, engines: 0, mining: 0, cargo: 0 },
    stats: { kills: 0, mined: 0, earned: 0, time: 0 },
  };
}

export function loadState() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s || s.version !== 1 || !Array.isArray(s.slots)) return null;
    const base = newState();
    return { ...base, ...s, ship: { ...base.ship, ...s.ship }, stats: { ...base.stats, ...s.stats }, raidActive: false, raidTimer: Math.max(60, s.raidTimer || 120) };
  } catch {
    return null;
  }
}

export function saveState(state) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch { /* storage full or blocked */ }
}

export function clearSave() {
  try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
}

// Aggregate station stats from modules.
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

export function shipStats(state) {
  const u = state.ship;
  return {
    hullMax: 120 + u.hull * 60,
    shieldMax: 80 + u.shields * 45,
    thrust: 55 * (1 + u.engines * 0.15),
    maxSpeed: 150 * (1 + u.engines * 0.15),
    beamDps: 30 * (1 + u.weapons * 0.35),
    mining: 5 * (1 + u.mining * 0.5),
    cargo: 60 + u.cargo * 40,
    torps: 6 + u.weapons * 2,
  };
}

export function canAfford(state, cost) {
  return state.credits >= cost.credits && state.ore >= cost.ore;
}

export function pay(state, cost) {
  state.credits -= cost.credits;
  state.ore -= cost.ore;
}

export function fmtCost(cost) {
  const parts = [];
  if (cost.credits) parts.push(`${cost.credits.toLocaleString()} cr`);
  if (cost.ore) parts.push(`${cost.ore} ore`);
  return parts.join(' · ') || 'free';
}
