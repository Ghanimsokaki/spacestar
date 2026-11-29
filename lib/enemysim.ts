/**
 * Shared enemy simulation — runs authoritatively on the game server and
 * locally in solo play. Extracted verbatim from GameScene's frame loop so
 * both sides step identical AI: seeded spawning guarantees matching enemy
 * ids/kinds/homes on every machine, and the server's enemySnap messages
 * reconcile positions/hp for connected clients.
 */

import * as THREE from "three";
import type { Enemy, EnemyKind } from "./types";
import { enemies, makeEnemy, clearEnemies } from "./world";
import { PLANETS } from "./planets";
import { planetPositionAt, PLANET_BY_ID } from "./orbit";

// module-local scratch (GameScene's tmp/tmp2/tmpQ are React useMemo refs —
// this module must own its own so the server can import it too)
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();

export interface SimTarget {
  key: string;
  pos: { x: number; y: number; z: number };
}

/** fired when an enemy takes a shot; caller spawns visuals / broadcasts */
export type EnemyFire = (
  e: Enemy,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  tgtKey: string
) => void;

function dist2(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number }
) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

/**
 * Step every enemy one tick: respawns, targeting, shield regen, orbit-strafe
 * combat, firing (via onFire), fleeing, returning, patrol, steering, orient.
 * `targets` are potential victims ("me"/peer ids on the client, session ids
 * on the server); `T` is the shared simulation clock.
 */
export function stepEnemies(
  list: Enemy[],
  dt: number,
  T: number,
  targets: SimTarget[],
  onFire: EnemyFire
) {
  for (const e of list) {
    if (e.dead) {
      e.respawnT -= dt;
      if (e.respawnT <= 0) {
        e.dead = false;
        e.hp = e.maxHp;
        e.shield = e.maxShield;
        e.pos = { ...e.home };
        e.vel = { x: 0, y: 0, z: 0 };
      }
      continue;
    }

    // find nearest target inside aggro range
    let tgt: { x: number; y: number; z: number } | null = null;
    let tgtKey = "";
    let bestD = e.aggro;
    for (const t of targets) {
      const d = dist2(e.pos, t.pos);
      if (d < bestD) {
        bestD = d;
        tgt = { x: t.pos.x, y: t.pos.y, z: t.pos.z };
        tgtKey = t.key;
      }
    }
    e.targetKey = tgtKey;
    e.stateT += dt;

    // shield regen
    if (e.shield < e.maxShield && e.state !== "engage") {
      e.shield = Math.min(e.maxShield, e.shield + e.maxShield * 0.06 * dt);
    }

    const anchorP = e.anchor !== "space" ? PLANET_BY_ID[e.anchor] : null;
    let homeX = e.home.x, homeY = e.home.y, homeZ = e.home.z;
    if (anchorP) {
      const pc = planetPositionAt(anchorP, T, tmp);
      const rel = tmp2.set(e.home.x - pc.x, e.home.y - pc.y, e.home.z - pc.z);
      homeX = pc.x + rel.x;
      homeY = pc.y + rel.y;
      homeZ = pc.z + rel.z;
      e.home.x = homeX; e.home.y = homeY; e.home.z = homeZ;
    }

    if (tgt && e.hp > 0) {
      if (e.state === "patrol") e.state = "engage";
      // flee when low
      if (e.hp < e.maxHp * 0.18 && e.kind !== "destroyer") e.state = "flee";
    } else if (e.state === "engage") {
      e.state = "return";
      e.stateT = 0;
    }

    let goalX = homeX, goalY = homeY, goalZ = homeZ;
    if (e.state === "engage" && tgt) {
      // orbit-strafe combat
      const dx = tgt.x - e.pos.x, dy = tgt.y - e.pos.y, dz = tgt.z - e.pos.z;
      const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
      const orbitR = 60 + (e.kind === "destroyer" ? 60 : 0);
      const desired = e.stateT % 6 < 3 ? 1 : -1;
      if (d > 150) {
        goalX = tgt.x; goalY = tgt.y; goalZ = tgt.z;
      } else {
        // circle target
        const px = -dz, pz = dx;
        const pl = Math.sqrt(px * px + pz * pz) || 1;
        goalX = tgt.x + (px / pl) * orbitR * desired;
        goalY = tgt.y + Math.sin(T * 0.7 + e.pos.x) * 20;
        goalZ = tgt.z + (pz / pl) * orbitR * desired;
      }

      // fire at target
      e.fireCd -= dt;
      if (e.fireCd <= 0 && d < 420) {
        e.fireCd = 1 / e.fireRate;
        tmp.set(e.pos.x, e.pos.y, e.pos.z);
        // lead target slightly
        tmp2.set(tgt.x - e.pos.x, tgt.y - e.pos.y, tgt.z - e.pos.z).normalize();
        tmp2.x += (Math.random() - 0.5) * 0.07;
        tmp2.y += (Math.random() - 0.5) * 0.07;
        tmp2.z += (Math.random() - 0.5) * 0.07;
        tmp2.normalize();
        onFire(e, tmp, tmp2, tgtKey);
      }
    } else if (e.state === "flee" && tgt) {
      goalX = e.pos.x * 2 - tgt.x;
      goalY = e.pos.y * 2 - tgt.y;
      goalZ = e.pos.z * 2 - tgt.z;
      if (e.stateT > 8) {
        e.state = "return";
        e.stateT = 0;
      }
    } else if (e.state === "return") {
      if (dist2(e.pos, { x: homeX, y: homeY, z: homeZ }) < 30) {
        e.state = "patrol";
        e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.2);
      }
    } else {
      // patrol: lazy orbit around home
      const a = T * 0.25 + e.home.x;
      goalX = homeX + Math.cos(a) * 45;
      goalY = homeY + Math.sin(a * 0.7) * 14;
      goalZ = homeZ + Math.sin(a) * 45;
    }

    // steer toward goal
    tmp.set(goalX - e.pos.x, goalY - e.pos.y, goalZ - e.pos.z);
    const gd = tmp.length();
    if (gd > 0.5) {
      tmp.multiplyScalar(1 / gd);
      const spd = e.speed * (e.state === "engage" ? 0.9 : e.state === "flee" ? 1.15 : 0.4);
      e.vel.x += tmp.x * spd * e.turn * dt * 2.4;
      e.vel.y += tmp.y * spd * e.turn * dt * 2.4;
      e.vel.z += tmp.z * spd * e.turn * dt * 2.4;
    }
    // damping
    e.vel.x *= Math.exp(-1.6 * dt);
    e.vel.y *= Math.exp(-1.6 * dt);
    e.vel.z *= Math.exp(-1.6 * dt);
    const espd = Math.sqrt(e.vel.x ** 2 + e.vel.y ** 2 + e.vel.z ** 2);
    const emax = e.speed;
    if (espd > emax) {
      const f = emax / espd;
      e.vel.x *= f; e.vel.y *= f; e.vel.z *= f;
    }
    e.pos.x += e.vel.x * dt;
    e.pos.y += e.vel.y * dt;
    e.pos.z += e.vel.z * dt;

    // orient toward motion/target
    const lookX = e.state === "engage" && tgt ? tgt.x : e.pos.x + e.vel.x;
    const lookY = e.state === "engage" && tgt ? tgt.y : e.pos.y + e.vel.y;
    const lookZ = e.state === "engage" && tgt ? tgt.z : e.pos.z + e.vel.z;
    const m = new THREE.Matrix4().lookAt(
      new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z),
      new THREE.Vector3(lookX, lookY, lookZ),
      new THREE.Vector3(0, 1, 0)
    );
    // three's lookAt is -Z forward; ships use +Z forward → flip
    tmpQ.setFromRotationMatrix(m);
    const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    tmpQ.multiply(flip);
    const cur = new THREE.Quaternion(e.quat.x, e.quat.y, e.quat.z, e.quat.w);
    cur.slerp(tmpQ, 1 - Math.exp(-3.2 * dt));
    e.quat = { x: cur.x, y: cur.y, z: cur.z, w: cur.w };
  }
}

/** deterministic PRNG so every machine spawns the identical swarm */
function mulberry32(a: number) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Spawn the system's enemy swarm with a fixed seed: same ids (`e<planet>_<i>`),
 * kinds and homes on the server and on every client, so enemySnap messages
 * line up with the locally rendered ships.
 */
export function spawnSystemEnemies(seed = 0x5a17) {
  clearEnemies();
  const rng = mulberry32(seed);
  PLANETS.forEach((p, planetIdx) => {
    const count = 2 + Math.min(3, p.danger);
    for (let i = 0; i < count; i++) {
      const roll = rng();
      let kind: EnemyKind;
      if (p.danger <= 1) kind = roll < 0.7 ? "drone" : "raider";
      else if (p.danger === 2) kind = roll < 0.4 ? "drone" : roll < 0.85 ? "raider" : "interceptor";
      else if (p.danger === 3) kind = roll < 0.35 ? "raider" : roll < 0.8 ? "interceptor" : "pirate";
      else if (p.danger === 4) kind = roll < 0.3 ? "interceptor" : roll < 0.75 ? "pirate" : "destroyer";
      else kind = roll < 0.4 ? "pirate" : "destroyer";
      const home = planetPositionAt(p, 0).add(
        new THREE.Vector3(
          (rng() - 0.5) * p.radius * 4,
          (rng() - 0.5) * p.radius * 1.5,
          (rng() - 0.5) * p.radius * 4
        )
      );
      const e = makeEnemy(kind, p.danger, p.id, home);
      e.id = `e${planetIdx}_${i}`;
      enemies.push(e);
    }
  });
}
