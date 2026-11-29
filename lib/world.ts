"use client";

/**
 * World runtime: mutable, non-React game state that the frame loop
 * mutates and meshes read directly. Keeps React out of the hot path.
 */

import * as THREE from "three";
import type { Enemy, EnemyKind, Loadout } from "./types";
import { PLANETS } from "./planets";
import { planetPositionAt } from "./orbit";

export interface WorldState {
  time: number;
  /** server-sync smoothing (multiplayer: host drives sim time) */
  timeTarget: number;
  timeTargetAge: number;
  /** player */
  pPos: THREE.Vector3;
  pVel: THREE.Vector3;
  pQuat: THREE.Quaternion;
  pThrottle: number; // -1..1 effective forward
  pBoost: number; // 0..1
  yaw: number;
  pitch: number;
  roll: number;
  fireCd: number;
  /** camera shake */
  shake: number;
  /** last hit time for shield flash */
  shieldFlash: number;
  /** projected position for interaction checks */
  nearestInteract: string | null;
  /** free-cam mode: camera orbits the ship instead of chasing */
  freeCam: boolean;
  /** free-cam orbit angles + distance */
  camYaw: number;
  camPitch: number;
  camDist: number;
}

export const world: WorldState = {
  time: 0,
  timeTarget: 0,
  timeTargetAge: -1, // -1 = no server sync yet → free-run until first time msg
  pPos: new THREE.Vector3(0, 12, 340), // overridden by resetWorld() on spawn near Verdan
  pVel: new THREE.Vector3(),
  pQuat: new THREE.Quaternion(),
  pThrottle: 0,
  pBoost: 0,
  yaw: 0,
  pitch: 0,
  roll: 0,
  fireCd: 0,
  shake: 0,
  shieldFlash: 0,
  nearestInteract: null,
  freeCam: false,
  camYaw: 0,
  camPitch: 0.25,
  camDist: 34,
};

/**
 * Shared simulation clock — the single source of truth for orbits/planets.
 * In multiplayer the host's clock wins (broadcast as `time` messages), so
 * every pilot sees the same system layout, like a game server tick.
 */
export const simTime: { current: number } = { current: 0 };

export function resetWorld(spawn?: THREE.Vector3) {
  // NOTE: simTime & server-sync fields are intentionally NOT reset here —
  // respawning must not rewind the orbital clock or break host time sync.
  world.time = 0;
  if (spawn) {
    world.pPos.copy(spawn);
  } else {
    // default spawn: orbiting above the starter planet Verdan, facing it
    const verdan = PLANETS.find((p) => p.id === "p_verdan") ?? PLANETS[0];
    const c = planetPositionAt(verdan, 0);
    // stand off the sunlit side, high above the surface
    world.pPos.set(c.x, c.y + verdan.radius + 120, c.z - 220);
  }
  world.pVel.set(0, 0, 0);
  world.pQuat.identity();
  world.pThrottle = 0;
  world.pBoost = 0;
  world.yaw = 0;
  world.pitch = 0;
  world.roll = 0;
  world.fireCd = 0;
  world.shake = 0;
  world.shieldFlash = 0;
  world.nearestInteract = null;
  // drop in-flight projectiles so stray shots can't strike the respawn point
  resetProjectiles();
  // NOTE: timeTarget/timeTargetAge (server sync) are intentionally untouched
  // here — respawning must not drop the host clock lock.
}

// ---------------- Enemies ----------------

export const enemies: Enemy[] = [];
export const enemyMeshes: Map<string, THREE.Object3D> = new Map();

const KIND_NAMES: Record<EnemyKind, string[]> = {
  drone: ["Tactical Probe", "Sensor Drone", "C-sphere Interceptor"],
  raider: ["Klingon Raider", "Bird-of-Prey", "D7 Battle Cruiser"],
  interceptor: ["Romulan Warbird", "Valdore Fighter", "T'varo Scout"],
  destroyer: ["Borg Tactical Cube", "Borg Sphere", "Assimilation Node"],
  pirate: ["Jem'Hadar Strike", "Hideki Raider", "Maquis Corvette"],
};

let enemySeq = 1;

export function makeEnemy(
  kind: EnemyKind,
  level: number,
  anchor: string,
  home: THREE.Vector3
): Enemy {
  const hpTable: Record<EnemyKind, number> = {
    drone: 40,
    raider: 90,
    interceptor: 140,
    destroyer: 320,
    pirate: 220,
  };
  const dmgTable: Record<EnemyKind, number> = {
    drone: 6,
    raider: 11,
    interceptor: 16,
    destroyer: 26,
    pirate: 22,
  };
  const spdTable: Record<EnemyKind, number> = {
    drone: 46,
    raider: 56,
    interceptor: 74,
    destroyer: 34,
    pirate: 66,
  };
  const hp = Math.round(hpTable[kind] * (1 + (level - 1) * 0.35));
  const names = KIND_NAMES[kind];
  return {
    id: "e" + enemySeq++,
    kind,
    name: names[Math.floor(Math.random() * names.length)],
    pos: { x: home.x, y: home.y, z: home.z },
    vel: { x: 0, y: 0, z: 0 },
    quat: { x: 0, y: 0, z: 0, w: 1 },
    hp,
    maxHp: hp,
    shield: Math.round(hp * 0.3),
    maxShield: Math.round(hp * 0.3),
    level,
    damage: dmgTable[kind] * (1 + (level - 1) * 0.2),
    fireRate: kind === "drone" ? 1.1 : kind === "destroyer" ? 0.8 : 1.6,
    fireCd: Math.random() * 2,
    speed: spdTable[kind] * (1 + (level - 1) * 0.05),
    turn: kind === "destroyer" ? 0.7 : 1.5,
    aggro: kind === "drone" ? 260 : 420,
    anchor,
    state: "patrol",
    stateT: 0,
    credits: Math.round((15 + level * 12) * (kind === "destroyer" ? 3 : kind === "pirate" ? 2 : 1)),
    xp: Math.round((12 + level * 8) * (kind === "destroyer" ? 3 : kind === "pirate" ? 2 : 1)),
    dead: false,
    respawnT: 0,
    home: { x: home.x, y: home.y, z: home.z },
    strafeDir: Math.random() > 0.5 ? 1 : -1,
    targetKey: "",
  };
}

export function clearEnemies() {
  enemies.length = 0;
  enemyMeshes.clear();
  enemySeq = 1;
}

// ---------------- Projectiles ----------------

export const MAX_PROJ = 240;
export interface Proj {
  id: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  damage: number;
  owner: string; // "player" | "enemy:<id>" | "peer:<id>"
  color: THREE.Color;
  active: boolean;
}

export const projectiles: Proj[] = [];
for (let i = 0; i < MAX_PROJ; i++) {
  projectiles.push({
    id: i,
    pos: new THREE.Vector3(),
    vel: new THREE.Vector3(),
    life: 0,
    maxLife: 2,
    damage: 0,
    owner: "player",
    color: new THREE.Color("#57ffb0"),
    active: false,
  });
}
let projCursor = 0;
export function spawnProjectile(
  pos: THREE.Vector3,
  dir: THREE.Vector3,
  speed: number,
  damage: number,
  owner: string,
  color: string,
  life: number
): Proj | null {
  for (let i = 0; i < MAX_PROJ; i++) {
    const p = projectiles[(projCursor + i) % MAX_PROJ];
    if (!p.active) {
      projCursor = (projCursor + i + 1) % MAX_PROJ;
      p.pos.copy(pos);
      p.vel.copy(dir).normalize().multiplyScalar(speed);
      p.life = life;
      p.maxLife = life;
      p.damage = damage;
      p.owner = owner;
      p.color.set(color);
      p.active = true;
      return p;
    }
  }
  return null;
}

export function resetProjectiles() {
  projectiles.forEach((p) => (p.active = false));
}

// ---------------- Remote players ----------------

export interface PeerShip {
  id: string;
  name: string;
  level: number;
  loadout: Loadout;
  color: string;
  pos: THREE.Vector3;
  quat: THREE.Quaternion;
  tPos: THREE.Vector3;
  tQuat: THREE.Quaternion;
  vel: THREE.Vector3;
  thrust: number;
  hp: number;
  maxHp: number;
  shield: number;
  maxShield: number;
  last: number;
}

export const peers: Map<string, PeerShip> = new Map();
export function clearPeers() {
  peers.clear();
}

// ---------------- Damage numbers (visual) ----------------

export interface FloatText {
  pos: THREE.Vector3;
  text: string;
  color: string;
  life: number;
}
export const floatTexts: FloatText[] = [];
export function pushFloatText(pos: THREE.Vector3, text: string, color: string) {
  if (floatTexts.length > 40) floatTexts.shift();
  floatTexts.push({ pos: pos.clone(), text, color, life: 1.2 });
}
