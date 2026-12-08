// Static game content: rarities, ships, parts, locations, outposts, quests and loot.

export const RARITIES = [
  { id: 'common', name: 'Common', color: '#b9c2ce' },
  { id: 'uncommon', name: 'Uncommon', color: '#5fd38a' },
  { id: 'rare', name: 'Rare', color: '#4fa3ff' },
  { id: 'epic', name: 'Epic', color: '#b77bff' },
  { id: 'legendary', name: 'Legendary', color: '#ffc247' },
  { id: 'mythic', name: 'Mythic', color: '#ff4d6d' },
];
export const rarityIndex = (id) => RARITIES.findIndex((r) => r.id === id);
export const rarityOf = (id) => RARITIES[Math.max(0, rarityIndex(id))];

// ---------------------------------------------------------------- Ships
// size: S (fighters), M (corvettes/frigates), L (destroyers/cruisers), XL (capital ships)
// design drives the procedural model in shipmodels.js
const S = (o) => o;
export const SHIPS = [
  S({ id: 'sparrow', name: 'Sparrow', cls: 'Shuttle', size: 'S', rarity: 'common', length: 10, price: { credits: 600 },
    stats: { hull: 90, shield: 50, thrust: 50, speed: 140, turn: 1.5, cargo: 80, guns: 1, torps: 2 },
    design: { hull: 'shuttle', engines: 2, wings: 'stub', turrets: 0, fins: 1 } }),
  S({ id: 'kestrel', name: 'Kestrel', cls: 'Interceptor', size: 'S', rarity: 'common', length: 14, price: { credits: 1200 },
    stats: { hull: 110, shield: 70, thrust: 70, speed: 175, turn: 1.6, cargo: 50, guns: 1, torps: 4 },
    design: { hull: 'dart', engines: 2, wings: 'swept', turrets: 0, fins: 2 } }),
  S({ id: 'wasp', name: 'Wasp', cls: 'Fighter', size: 'S', rarity: 'common', length: 15, price: { credits: 2200 },
    stats: { hull: 130, shield: 80, thrust: 66, speed: 165, turn: 1.55, cargo: 50, guns: 2, torps: 6 },
    design: { hull: 'dart', engines: 1, wings: 'x', turrets: 0, fins: 0 } }),
  S({ id: 'lancer', name: 'Lancer', cls: 'Heavy Fighter', size: 'S', rarity: 'uncommon', length: 19, price: { credits: 5200 },
    stats: { hull: 190, shield: 120, thrust: 62, speed: 160, turn: 1.4, cargo: 70, guns: 2, torps: 8 },
    design: { hull: 'wedge', engines: 2, wings: 'delta', turrets: 0, fins: 2 } }),
  S({ id: 'nova', name: 'Nova', cls: 'Racer', size: 'S', rarity: 'epic', length: 16, price: { credits: 42000, crystals: 60 },
    stats: { hull: 150, shield: 140, thrust: 120, speed: 280, turn: 1.9, cargo: 40, guns: 2, torps: 6, warp: 1.4 },
    design: { hull: 'needle', engines: 3, wings: 'forward', turrets: 0, fins: 2 } }),
  S({ id: 'pathfinder', name: 'Pathfinder', cls: 'Scout', size: 'M', rarity: 'uncommon', length: 22, price: { credits: 6800 },
    stats: { hull: 170, shield: 130, thrust: 64, speed: 190, turn: 1.3, cargo: 110, guns: 1, torps: 4, warp: 1.3 },
    design: { hull: 'needle', engines: 2, wings: 'swept', turrets: 1, fins: 1 } }),
  S({ id: 'meridian', name: 'Meridian', cls: 'Corvette', size: 'M', rarity: 'uncommon', length: 30, price: { credits: 9500 },
    stats: { hull: 300, shield: 180, thrust: 52, speed: 150, turn: 1.05, cargo: 140, guns: 2, torps: 10 },
    design: { hull: 'arrow', engines: 2, wings: 'swept', turrets: 1, fins: 1, tower: true } }),
  S({ id: 'harrier', name: 'Harrier', cls: 'Gunship', size: 'M', rarity: 'rare', length: 34, price: { credits: 17000 },
    stats: { hull: 380, shield: 230, thrust: 50, speed: 145, turn: 0.95, cargo: 120, guns: 3, torps: 12 },
    design: { hull: 'wedge', engines: 3, wings: 'delta', turrets: 2, fins: 2 } }),
  S({ id: 'prospector', name: 'Prospector', cls: 'Mining Barge', size: 'M', rarity: 'rare', length: 46, price: { credits: 19000 },
    stats: { hull: 520, shield: 200, thrust: 34, speed: 115, turn: 0.7, cargo: 600, guns: 2, torps: 4, mining: 2.2 },
    design: { hull: 'brick', engines: 4, wings: 'none', turrets: 1, pods: true, tower: true } }),
  S({ id: 'bastion', name: 'Bastion', cls: 'Frigate', size: 'M', rarity: 'rare', length: 55, price: { credits: 28000 },
    stats: { hull: 700, shield: 420, thrust: 38, speed: 125, turn: 0.75, cargo: 220, guns: 3, torps: 14 },
    design: { hull: 'arrow', engines: 3, wings: 'stub', turrets: 3, fins: 1, tower: true } }),
  S({ id: 'corsair', name: 'Corsair', cls: 'Raider Frigate', size: 'M', rarity: 'epic', length: 50, price: { credits: 39000, crystals: 40 },
    stats: { hull: 640, shield: 460, thrust: 50, speed: 160, turn: 0.95, cargo: 200, guns: 4, torps: 14 },
    design: { hull: 'wedge', engines: 4, wings: 'forward', turrets: 2, fins: 2 } }),
  S({ id: 'halberd', name: 'Halberd', cls: 'Destroyer', size: 'L', rarity: 'epic', length: 80, price: { credits: 56000, crystals: 80 },
    stats: { hull: 1200, shield: 700, thrust: 30, speed: 115, turn: 0.55, cargo: 320, guns: 4, torps: 20 },
    design: { hull: 'arrow', engines: 4, wings: 'stub', turrets: 4, fins: 2, tower: true } }),
  S({ id: 'tempest', name: 'Tempest', cls: 'Strike Destroyer', size: 'L', rarity: 'epic', length: 75, price: { credits: 62000, crystals: 95 },
    stats: { hull: 1050, shield: 820, thrust: 36, speed: 130, turn: 0.6, cargo: 280, guns: 5, torps: 24 },
    design: { hull: 'needle', engines: 3, wings: 'delta', turrets: 4, fins: 2, tower: true } }),
  S({ id: 'aegis', name: 'Aegis', cls: 'Cruiser', size: 'L', rarity: 'legendary', length: 120, price: { credits: 125000, crystals: 220 },
    stats: { hull: 2200, shield: 1500, thrust: 24, speed: 105, turn: 0.42, cargo: 500, guns: 6, torps: 28 },
    design: { hull: 'arrow', engines: 4, wings: 'stub', turrets: 6, fins: 2, tower: true, pods: true } }),
  S({ id: 'sovereign', name: 'Sovereign', cls: 'Battlecruiser', size: 'XL', rarity: 'legendary', length: 170, price: { credits: 210000, crystals: 380 },
    stats: { hull: 3400, shield: 2300, thrust: 21, speed: 100, turn: 0.34, cargo: 700, guns: 7, torps: 34 },
    design: { hull: 'wedge', engines: 5, wings: 'delta', turrets: 8, fins: 2, tower: true } }),
  S({ id: 'leviathan', name: 'Leviathan', cls: 'Battleship', size: 'XL', rarity: 'legendary', length: 230, price: { credits: 330000, crystals: 520 },
    stats: { hull: 5200, shield: 3000, thrust: 17, speed: 88, turn: 0.27, cargo: 900, guns: 8, torps: 40 },
    design: { hull: 'brick', engines: 6, wings: 'stub', turrets: 10, fins: 2, tower: true, pods: true } }),
  S({ id: 'citadel', name: 'Citadel', cls: 'Carrier', size: 'XL', rarity: 'mythic', length: 260, price: { credits: 620000, crystals: 1200 },
    stats: { hull: 6200, shield: 4200, thrust: 15, speed: 85, turn: 0.24, cargo: 1400, guns: 8, torps: 30, drones: 4 },
    design: { hull: 'carrier', engines: 6, wings: 'none', turrets: 8, fins: 1, tower: true } }),
  S({ id: 'eclipse', name: 'Eclipse', cls: 'Dreadnought', size: 'XL', rarity: 'mythic', length: 340, price: { credits: 950000, crystals: 2000 },
    stats: { hull: 9000, shield: 6000, thrust: 13, speed: 80, turn: 0.2, cargo: 1600, guns: 10, torps: 60 },
    design: { hull: 'needle', engines: 8, wings: 'delta', turrets: 14, fins: 2, tower: true, pods: true } }),
  // --- Explorer line: disc command sections and warp nacelles on pylons (original designs)
  S({ id: 'wayfarer', name: 'Wayfarer', cls: 'Explorer Scout', size: 'M', rarity: 'rare', length: 62, price: { credits: 32000 },
    stats: { hull: 620, shield: 620, thrust: 44, speed: 150, turn: 0.8, cargo: 260, guns: 2, torps: 10, warp: 1.4 },
    design: { hull: 'explorer', command: 'disc', nacelles: 2, nacelleMount: 'level', engines: 1, wings: 'none', turrets: 1, fins: 0 } }),
  S({ id: 'vanguard', name: 'Vanguard', cls: 'Escort Cruiser', size: 'L', rarity: 'epic', length: 140, price: { credits: 92000, crystals: 150 },
    stats: { hull: 1850, shield: 1450, thrust: 30, speed: 122, turn: 0.46, cargo: 420, guns: 5, torps: 26, warp: 1.35 },
    design: { hull: 'explorer', command: 'disc', nacelles: 2, nacelleMount: 'level', nacelleSize: 0.8, engines: 2, wings: 'stub', turrets: 4, fins: 0 } }),
  S({ id: 'horizon', name: 'Horizon', cls: 'Science Vessel', size: 'L', rarity: 'epic', length: 175, price: { credits: 86000, crystals: 140 },
    stats: { hull: 1500, shield: 1850, thrust: 27, speed: 116, turn: 0.4, cargo: 620, guns: 4, torps: 16, warp: 1.5, mining: 1.5 },
    design: { hull: 'needle', command: 'disc', nacelles: 2, nacelleMount: 'below', engines: 2, wings: 'none', turrets: 2, fins: 1, pods: true } }),
  S({ id: 'odyssey', name: 'Odyssey', cls: 'Explorer Cruiser', size: 'XL', rarity: 'legendary', length: 290, price: { credits: 390000, crystals: 720 },
    stats: { hull: 5200, shield: 4400, thrust: 18, speed: 96, turn: 0.26, cargo: 1250, guns: 8, torps: 42, warp: 1.65 },
    design: { hull: 'explorer', command: 'disc', nacelles: 2, nacelleMount: 'above', engines: 2, wings: 'none', turrets: 8, fins: 0 } }),
  S({ id: 'paragon', name: 'Paragon', cls: 'Heavy Explorer', size: 'XL', rarity: 'mythic', length: 420, price: { credits: 1250000, crystals: 2600 },
    stats: { hull: 9800, shield: 8200, thrust: 12, speed: 84, turn: 0.18, cargo: 2100, guns: 10, torps: 64, warp: 1.85 },
    design: { hull: 'explorer', command: 'disc', nacelles: 4, nacelleMount: 'level', engines: 4, wings: 'none', turrets: 14, fins: 0, pods: true } }),
];
export const shipById = (id) => SHIPS.find((s) => s.id === id);
export const SIZE_NAMES = { S: 'Small', M: 'Medium', L: 'Large', XL: 'Capital' };
// shipyard level needed to buy/fly a ship of this size
export const SIZE_SHIPYARD = { S: 0, M: 1, L: 2, XL: 3 };

export const PAINT_PRESETS = [
  { name: 'Fleet White', hull: '#e8ecf2', accent: '#2d6fb5', trim: '#9aa3ae', glow: '#7fc6ff', finish: 'satin' },
  { name: 'Gunmetal', hull: '#6c737d', accent: '#d9a441', trim: '#3b4048', glow: '#ffb35c', finish: 'metal' },
  { name: 'Crimson', hull: '#8f2330', accent: '#e8e2d6', trim: '#3a1d22', glow: '#ff6a4d', finish: 'gloss' },
  { name: 'Midnight', hull: '#1f2633', accent: '#5fd3c8', trim: '#11151c', glow: '#5fffe0', finish: 'satin' },
  { name: 'Desert', hull: '#c9b48a', accent: '#5a4632', trim: '#8a7556', glow: '#ffd27a', finish: 'matte' },
  { name: 'Forest', hull: '#3d5a3f', accent: '#c7c9b2', trim: '#243426', glow: '#9dff8a', finish: 'matte' },
  { name: 'Royal', hull: '#3a2f6b', accent: '#e6c25a', trim: '#221b40', glow: '#c48bff', finish: 'gloss' },
  { name: 'Hazard', hull: '#e0b520', accent: '#1d1d1d', trim: '#4a4a4a', glow: '#ffffff', finish: 'satin' },
  { name: 'Explorer Grey', hull: '#b8bec6', accent: '#7c8a9c', trim: '#6c737d', glow: '#6fb8ff', finish: 'satin' },
  { name: 'Chrome', hull: '#d6dbe0', accent: '#8fd3ff', trim: '#aab2bb', glow: '#a6e1ff', finish: 'metal' },
];

export const FINISHES = {
  matte: { name: 'Matte', roughness: 0.85, metalness: 0.1 },
  satin: { name: 'Satin', roughness: 0.5, metalness: 0.38 },
  gloss: { name: 'Gloss', roughness: 0.2, metalness: 0.22 },
  metal: { name: 'Polished metal', roughness: 0.32, metalness: 0.68 },
};

// ---------------------------------------------------------------- Shipwright (cosmetic design options)
export const HULL_STYLES = {
  dart: 'Dart', needle: 'Needle', wedge: 'Wedge', arrow: 'Arrowhead', brick: 'Heavy block', carrier: 'Flat deck', shuttle: 'Shuttle', explorer: 'Explorer secondary hull',
};
export const COMMAND_STYLES = { canopy: 'Cockpit canopy', tower: 'Bridge tower', disc: 'Disc command section', none: 'None' };
export const WING_STYLES = { none: 'None', stub: 'Stub', swept: 'Swept', delta: 'Delta', forward: 'Forward-swept', x: 'X-wing' };
export const NACELLE_MOUNTS = { level: 'Level', above: 'Raised', below: 'Lowered' };
export const SIZE_LIMITS = {
  S: { engines: 3, turrets: 2, nacelles: 2 },
  M: { engines: 4, turrets: 4, nacelles: 4 },
  L: { engines: 6, turrets: 8, nacelles: 4 },
  XL: { engines: 8, turrets: 16, nacelles: 4 },
};
export function resolveDesign(def, custom = {}) {
  const base = def.design || {};
  return {
    hull: 'arrow', wings: 'none', engines: 2, turrets: 0, fins: 0, pods: false,
    command: base.tower ? 'tower' : 'canopy',
    nacelles: 0, nacelleMount: 'level', nacelleSize: 1, stripes: false, detail: 1, windows: true,
    ...base,
    ...custom,
  };
}
export function randomRegistry() {
  const letters = 'ABCDEFGHJKLMNPRSTVXZ';
  return letters[Math.floor(Math.random() * letters.length)] + letters[Math.floor(Math.random() * letters.length)] + '-' + String(Math.floor(Math.random() * 9000) + 1000);
}

// ---------------------------------------------------------------- Parts
export const PART_SLOTS = [
  { id: 'engine', name: 'Engine', icon: '⟫' },
  { id: 'beam', name: 'Beam Weapon', icon: '✦' },
  { id: 'torpedo', name: 'Torpedo Launcher', icon: '➹' },
  { id: 'shield', name: 'Shield Generator', icon: '◈' },
  { id: 'armor', name: 'Armor', icon: '▣' },
  { id: 'warp', name: 'Warp Drive', icon: '✺' },
  { id: 'mining', name: 'Mining Laser', icon: '⛏' },
  { id: 'cargo', name: 'Cargo Module', icon: '▤' },
];

const PART_NAMES = {
  engine: ['Ion Thruster', 'Plasma Drive', 'Fusion Torch', 'Antimatter Drive', 'Quantum Vector Drive', 'Singularity Engine'],
  beam: ['Pulse Emitter', 'Particle Lance', 'Phased Beam Array', 'Graviton Lance', 'Tachyon Cutter', 'Nova Ray'],
  torpedo: ['Kinetic Launcher', 'Photon Launcher', 'Plasma Torpedo Rack', 'Quantum Torpedo Bay', 'Antimatter Torpedo Bay', 'Void Torpedo Array'],
  shield: ['Basic Deflector', 'Layered Deflector', 'Ion Barrier', 'Graviton Shield', 'Aegis Matrix', 'Event Horizon Shield'],
  armor: ['Steel Plating', 'Titanium Plating', 'Ceramic Composite', 'Neutronium Lattice', 'Ablative Diamond', 'Living Hull'],
  warp: ['Class-1 Warp Coil', 'Class-2 Warp Coil', 'Class-3 Warp Coil', 'Class-4 Warp Coil', 'Transwarp Coil', 'Fold Drive'],
  mining: ['Mining Laser', 'Deep Core Laser', 'Plasma Drill', 'Graviton Extractor', 'Crystal Harmonizer', 'Star Siphon'],
  cargo: ['Cargo Pod', 'Expanded Hold', 'Compression Hold', 'Subspace Hold', 'Dimensional Hold', 'Pocket Universe Hold'],
};
const PART_DESC = {
  engine: (b) => `+${b}% thrust & top speed`,
  beam: (b) => `+${b}% beam damage`,
  torpedo: (b) => `+${b}% torpedo damage, +${Math.round(b / 10)} torpedoes`,
  shield: (b) => `+${b}% shields, faster recharge`,
  armor: (b) => `+${b}% hull integrity`,
  warp: (b) => `+${b}% warp speed, faster spool-up`,
  mining: (b) => `+${b}% ore extraction, better crystal yield`,
  cargo: (b) => `+${b}% cargo capacity`,
};
const PART_BONUS = [10, 22, 38, 58, 85, 125];
const PART_PRICE = [450, 1300, 3600, 9500, 26000, 70000];
const PART_CRYSTALS = [0, 0, 0, 20, 90, 320];

export const PARTS = [];
for (const slot of PART_SLOTS) {
  RARITIES.forEach((r, i) => {
    const bonus = PART_BONUS[i];
    PARTS.push({
      id: `${slot.id}-${i}`,
      slot: slot.id,
      name: PART_NAMES[slot.id][i],
      rarity: r.id,
      tier: i,
      bonus,
      desc: PART_DESC[slot.id](bonus),
      price: { credits: PART_PRICE[i], crystals: PART_CRYSTALS[i] },
      shop: i <= 4, // mythic parts only drop from chests
    });
  });
}
export const partById = (id) => PARTS.find((p) => p.id === id);

// ---------------------------------------------------------------- Locations
export const LOCATIONS = [
  { id: 'home', name: 'Kepler-442 Starbase', desc: 'Your home starbase and the Crimson asteroid belt.', pos: [0, 0, 0], danger: 1, arrive: [0, -40, 650] },
  { id: 'planet', name: 'Kepler-442 b Orbit', desc: 'Low orbit over the blue world. Dive into the atmosphere to land on its surface.', pos: [-4215, -3485, -7306], danger: 1 },
  { id: 'ice', name: 'Helix Ice Field', desc: 'Frozen comet fragments rich in rare crystals.', pos: [32000, 3000, 14000], danger: 2, outpost: 'extractor' },
  { id: 'moon', name: 'Tessa Moon Orbit', desc: 'A grey moon with ore-rich regolith. Good for a mining colony.', pos: [24600, 6400, -36400], danger: 1, outpost: 'colony' },
  { id: 'wrecks', name: 'Derelict Graveyard', desc: 'Hulks of a forgotten battle. Salvage chests — and raider scavengers.', pos: [-28000, 5000, 26000], danger: 3, outpost: 'salvage' },
  { id: 'veil', name: 'Veil Nebula Rim', desc: 'Glowing gas and a Vorr nest. Legendary salvage for the brave.', pos: [-46000, -9000, -6000], danger: 5, outpost: 'research' },
];
export const locationById = (id) => LOCATIONS.find((l) => l.id === id);

// ---------------------------------------------------------------- Outposts
export const OUTPOSTS = {
  colony: { name: 'Mining Colony', desc: 'Automated regolith miners ship ore back to the starbase.', produces: { ore: 90 }, cost: { credits: 4000, ore: 200 } },
  extractor: { name: 'Crystal Extractor', desc: 'Harvests crystal ice from comet fragments.', produces: { crystals: 5 }, cost: { credits: 9000, ore: 300 } },
  salvage: { name: 'Salvage Yard', desc: 'Drones strip derelicts for credits and the occasional chest.', produces: { credits: 600 }, cost: { credits: 12000, ore: 400 }, chestChance: 0.5 },
  research: { name: 'Nebula Research Lab', desc: 'Studies nebula gas: credits and crystals from patents.', produces: { credits: 500, crystals: 3 }, cost: { credits: 30000, ore: 800, crystals: 60 } },
};
export const OUTPOST_MAX_LEVEL = 5;
export const OUTPOST_STORAGE_HOURS = 8;
export const outpostUpgradeCost = (type, level) => {
  // cost to reach `level`
  const c = OUTPOSTS[type].cost;
  const m = level === 1 ? 1 : 1.6 * (level - 1);
  return { credits: Math.round(c.credits * m), ore: Math.round((c.ore || 0) * m), crystals: Math.round((c.crystals || 0) * m) };
};

// ---------------------------------------------------------------- Chests & loot
export const CHEST_TIERS = ['common', 'rare', 'epic', 'legendary', 'mythic'];
// weights for part rarity [common..mythic] by chest tier
const PART_WEIGHTS = {
  common: [60, 30, 9, 1, 0, 0],
  rare: [20, 40, 30, 9, 1, 0],
  epic: [0, 20, 45, 28, 6, 1],
  legendary: [0, 0, 25, 45, 25, 5],
  mythic: [0, 0, 0, 30, 50, 20],
};
const CHEST_REWARDS = {
  common: { credits: [150, 500], ore: [20, 80], crystals: [0, 3], parts: 1, shipChance: 0.0 },
  rare: { credits: [600, 1800], ore: [60, 200], crystals: [3, 12], parts: 1, shipChance: 0.04 },
  epic: { credits: [2000, 6000], ore: [150, 400], crystals: [12, 40], parts: 2, shipChance: 0.1 },
  legendary: { credits: [8000, 20000], ore: [300, 900], crystals: [40, 120], parts: 2, shipChance: 0.25 },
  mythic: { credits: [25000, 60000], ore: [800, 2000], crystals: [150, 400], parts: 3, shipChance: 0.5 },
};

function weighted(weights, rand) {
  const total = weights.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < weights.length; i++) { r -= weights[i]; if (r <= 0) return i; }
  return weights.length - 1;
}

export function rollChest(tier, rand = Math.random) {
  const t = CHEST_REWARDS[tier];
  const between = ([a, b]) => Math.round(a + (b - a) * rand());
  const loot = [];
  loot.push({ kind: 'credits', amount: between(t.credits) });
  if (rand() < 0.8) loot.push({ kind: 'ore', amount: between(t.ore) });
  const cr = between(t.crystals);
  if (cr > 0) loot.push({ kind: 'crystals', amount: cr });
  for (let i = 0; i < t.parts; i++) {
    const ri = weighted(PART_WEIGHTS[tier], rand);
    const slot = PART_SLOTS[Math.floor(rand() * PART_SLOTS.length)].id;
    loot.push({ kind: 'part', id: `${slot}-${ri}` });
  }
  if (rand() < t.shipChance) {
    const minR = { common: 0, rare: 1, epic: 2, legendary: 3, mythic: 4 }[tier];
    const pool = SHIPS.filter((s) => rarityIndex(s.rarity) >= minR && rarityIndex(s.rarity) <= minR + 1);
    if (pool.length) loot.push({ kind: 'ship', id: pool[Math.floor(rand() * pool.length)].id });
  }
  if (rand() < 0.35) loot.push({ kind: 'paint', id: Math.floor(rand() * PAINT_PRESETS.length) });
  return loot;
}

// ---------------------------------------------------------------- Quests
// Story quests run in order. Contracts are random repeatable jobs.
export const STORY = [
  { id: 's1', title: 'First Flight', text: 'Launch your starship from the docking bay.', type: 'launch', count: 1, reward: { credits: 250 } },
  { id: 's2', title: 'Prospector', text: 'Mine 30 ore from asteroids in the Crimson belt.', type: 'mine', count: 30, reward: { credits: 400 } },
  { id: 's3', title: 'Power Up', text: 'Build or upgrade any starbase module.', type: 'build', count: 1, reward: { chest: 'common' } },
  { id: 's4', title: 'Defender', text: 'Destroy 3 Vorr raiders.', type: 'kill', count: 3, reward: { credits: 600, chest: 'rare' } },
  { id: 's5', title: 'Window Shopping', text: 'Buy any ship part from the Shop.', type: 'buy', count: 1, reward: { credits: 500 } },
  { id: 's6', title: 'Fit for Duty', text: 'Equip a part on your ship in the Hangar.', type: 'equip', count: 1, reward: { crystals: 10 } },
  { id: 's7', title: 'Spread Your Wings', text: 'Warp to the Helix Ice Field.', type: 'warp', target: 'ice', count: 1, reward: { credits: 800 } },
  { id: 's8', title: 'Cold Hard Crystal', text: 'Mine 15 crystals from ice asteroids.', type: 'crystals', count: 15, reward: { chest: 'rare' } },
  { id: 's9', title: 'Frontier', text: 'Build an outpost at any outpost site.', type: 'outpost', count: 1, reward: { credits: 2000 } },
  { id: 's10', title: 'Salvager', text: 'Open 5 chests.', type: 'chest', count: 5, reward: { chest: 'epic' } },
  { id: 's11', title: 'Growing Fleet', text: 'Own 2 different ships.', type: 'ships', count: 2, reward: { credits: 5000 } },
  { id: 's12', title: 'Hold the Line', text: 'Survive raid wave 5 at your starbase.', type: 'wave', count: 5, reward: { chest: 'epic', crystals: 40 } },
  { id: 's13', title: 'Into the Veil', text: 'Warp to the Veil Nebula Rim.', type: 'warp', target: 'veil', count: 1, reward: { chest: 'legendary' } },
  { id: 's14', title: 'Capital Commander', text: 'Own a Large or Capital class ship.', type: 'bigship', count: 1, reward: { chest: 'legendary', crystals: 100 } },
  { id: 's15', title: 'Planetfall', text: 'Enter the atmosphere of Kepler-442 b and touch down on a landing pad.', type: 'land', count: 1, reward: { chest: 'epic', credits: 4000 } },
];

export function makeContract(level, rand = Math.random) {
  const L = Math.max(1, level);
  const kinds = [
    () => { const n = Math.round((40 + rand() * 80) * (1 + L * 0.15)); return { type: 'mine', count: n, title: 'Ore Contract', text: `Mine ${n} ore.`, reward: { credits: n * 9 } }; },
    () => { const n = 2 + Math.floor(rand() * 4 + L * 0.5); return { type: 'kill', count: n, title: 'Bounty Hunt', text: `Destroy ${n} Vorr ships.`, reward: { credits: n * 160, chest: rand() < 0.4 ? 'rare' : undefined } }; },
    () => { const n = 2 + Math.floor(rand() * 3); return { type: 'chest', count: n, title: 'Salvage Run', text: `Open ${n} chests.`, reward: { credits: n * 300, crystals: n * 2 } }; },
    () => { const n = Math.round(8 + rand() * 20); return { type: 'crystals', count: n, title: 'Crystal Order', text: `Mine ${n} crystals.`, reward: { credits: n * 120 } }; },
    () => ({ type: 'land', count: 1, title: 'Surface Survey', text: 'Land on a pad on Kepler-442 b.', reward: { credits: 1500, crystals: 8 } }),
    () => { const locs = ['ice', 'moon', 'wrecks', 'veil']; const t = locs[Math.floor(rand() * locs.length)]; const l = LOCATIONS.find((x) => x.id === t); return { type: 'warp', target: t, count: 1, title: 'Courier Run', text: `Warp to ${l.name}.`, reward: { credits: 600 + l.danger * 400 } }; },
  ];
  const c = kinds[Math.floor(rand() * kinds.length)]();
  c.id = 'c' + Math.floor(rand() * 1e9).toString(36);
  c.contract = true;
  return c;
}
