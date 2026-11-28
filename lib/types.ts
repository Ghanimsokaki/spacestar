// ---------- Ship / RPG types ----------

export type PartCategory =
  | "hull"
  | "engine"
  | "weapon"
  | "shield"
  | "cockpit"
  | "wing"
  | "utility";

export type Rarity = "common" | "uncommon" | "rare" | "epic" | "legendary";

export interface PartStats {
  hull?: number; // max hull bonus
  shield?: number; // max shield bonus
  shieldRegen?: number; // per second
  thrust?: number; // accel multiplier bonus (additive, e.g. 0.15 = +15%)
  maxSpeed?: number; // top speed bonus (additive u/s)
  boost?: number; // boost multiplier bonus
  turn?: number; // turn rate multiplier bonus
  damage?: number; // flat damage bonus
  fireRate?: number; // shots/sec bonus (additive)
  projectileSpeed?: number;
  range?: number;
  magnet?: number; // loot magnet radius
  luck?: number; // chest rarity luck
  value?: number; // sell value is derived from price
}

export interface ShipPart {
  id: string;
  name: string;
  category: PartCategory;
  rarity: Rarity;
  price: number; // credits to buy
  desc: string;
  stats: PartStats;
  /** visual hints for procedural mesh building */
  mesh?: {
    color?: string;
    shape?: "box" | "wedge" | "cylinder" | "sphere" | "fin" | "barrel" | "dome";
    scale?: [number, number, number];
  };
  /** chest-only parts can't be bought */
  chestOnly?: boolean;
}

export interface Loadout {
  hull: string;
  engine: string;
  weapon: string;
  shield: string;
  cockpit: string;
  wing: string;
  utility?: string | null;
}

export interface DerivedStats {
  maxHull: number;
  maxShield: number;
  shieldRegen: number;
  thrust: number;
  maxSpeed: number;
  boost: number;
  turn: number;
  damage: number;
  fireRate: number;
  projectileSpeed: number;
  range: number;
  magnet: number;
  luck: number;
}

// ---------- World types ----------

export type PlanetType =
  | "lava"
  | "terran"
  | "desert"
  | "ice"
  | "toxic"
  | "gas"
  | "barren"
  | "ocean"
  | "dwarf";

export interface MoonDef {
  radius: number;
  orbit: number;
  speed: number;
  color: string;
}

export interface OutpostDef {
  id: string;
  name: string;
  /** offset from planet center in planet-local space (units) */
  offset: [number, number, number];
  tier: number; // shop tier / danger
}

export interface PlanetDef {
  id: string;
  name: string;
  type: PlanetType;
  radius: number;
  orbitRadius: number;
  orbitSpeed: number; // rad/s
  orbitPhase: number;
  rotationSpeed: number;
  tilt: number; // radians
  seed: number;
  /** palette for shader */
  colors: {
    deep: string;
    mid: string;
    high: string;
    atmo: string;
    cloud?: string;
    glow?: string;
  };
  rings?: { inner: number; outer: number; color: string; opacity: number };
  moons?: MoonDef[];
  outpost?: OutpostDef;
  atmosphere: number; // 0..1 strength
  clouds?: boolean;
  /** enemy garrison level */
  danger: number;
  description: string;
}

// ---------- Entities ----------

export type EnemyKind = "drone" | "raider" | "interceptor" | "destroyer" | "pirate";

export interface Enemy {
  id: string;
  kind: EnemyKind;
  name: string;
  pos: { x: number; y: number; z: number };
  vel: { x: number; y: number; z: number };
  quat: { x: number; y: number; z: number; w: number };
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  level: number;
  damage: number;
  fireRate: number;
  fireCd: number;
  speed: number;
  turn: number;
  aggro: number;
  /** patrol anchor (planet id or "space") */
  anchor: string;
  state: "patrol" | "engage" | "flee" | "return";
  stateT: number;
  credits: number;
  xp: number;
  dead: boolean;
  respawnT: number;
  home: { x: number; y: number; z: number };
  strafeDir: number;
  targetKey: string; // which player it aims at
}

export interface Projectile {
  id: number;
  pos: { x: number; y: number; z: number };
  vel: { x: number; y: number; z: number };
  life: number;
  maxLife: number;
  damage: number;
  owner: "player" | "enemy" | string; // string = remote player id
  color: string;
  radius: number;
  active: boolean;
}

export interface RemotePlayer {
  id: string;
  name: string;
  level: number;
  loadout: Loadout;
  pos: { x: number; y: number; z: number };
  quat: { x: number; y: number; z: number; w: number };
  vel: { x: number; y: number; z: number };
  thrust: number; // 0..1 visual
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  color: string;
  // interpolation targets
  tPos: { x: number; y: number; z: number };
  tQuat: { x: number; y: number; z: number; w: number };
  lastUpdate: number;
}

export interface OutpostData {
  claimedBy: string | null;
  claimedByName: string | null;
}

export interface ChestDef {
  id: string;
  pos: { x: number; y: number; z: number };
  opened: boolean;
  kind: "outpost" | "salvage";
}

export interface Toast {
  id: number;
  text: string;
  kind: "info" | "good" | "bad" | "loot";
}

export type NetRole = "solo" | "host" | "client";

export interface MissionDef {
  id: string;
  name: string;
  desc: string;
  reward: number;
  check: (s: {
    kills: number;
    claims: number;
    level: number;
    chests: number;
    killsByKind: Record<string, number>;
  }) => boolean;
  goal: (s: {
    kills: number;
    claims: number;
    level: number;
    chests: number;
    killsByKind: Record<string, number>;
  }) => [number, number];
}
