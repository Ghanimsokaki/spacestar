import * as THREE from 'three';
import { asteroidGeometries, asteroidMaterial, buildRaider, makeGlowTexture } from './models.js';
import { MODULES } from './state.js';
import { SHIELD_RADIUS } from './station.js';
import { SHIP_RADIUS } from './player.js';
import { mulberry32 } from './noise.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const SHIELD_CENTER = new THREE.Vector3(0, 10, 0);

const RAIDER_RADIUS = 8;

function raySphere(o, d, c, r, maxT) {
  const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z;
  const b = ox * d.x + oy * d.y + oz * d.z;
  const cc = ox * ox + oy * oy + oz * oz - r * r;
  const disc = b * b - cc;
  if (disc < 0) return -1;
  const s = Math.sqrt(disc);
  let t = -b - s;
  if (t < 0) t = -b + s;
  if (t < 0 || t > maxT) return -1;
  return t;
}

export class Combat {
  constructor(scene, fx) {
    this.scene = scene;
    this.fx = fx;
    this.asteroids = [];
    this.raiders = [];
    this.projectiles = [];
    this.turretState = new Map();
    this.glowTex = makeGlowTexture();
    this.spawnAsteroids();
  }

  // ---------------- Asteroids ----------------
  spawnAsteroids() {
    const geos = asteroidGeometries(8);
    const mat = asteroidMaterial();
    const rand = mulberry32(77);
    const beltNormal = new THREE.Vector3(0.15, 1, -0.1).normalize();
    const beltQ = new THREE.Quaternion().setFromUnitVectors(UP, beltNormal);
    for (let i = 0; i < 150; i++) {
      const m = new THREE.Mesh(geos[i % geos.length], mat);
      const radius = 3 + Math.pow(rand(), 2.2) * 30;
      m.scale.setScalar(radius);
      m.rotation.set(rand() * 6, rand() * 6, rand() * 6);
      const a = {
        mesh: m, radius, maxOre: Math.round(radius * radius * 0.6 + 10), ore: 0,
        spin: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.3),
        respawn: 0, baseScale: radius,
      };
      a.ore = a.maxOre;
      this.placeAsteroid(a, rand, beltQ);
      this.scene.add(m);
      this.asteroids.push(a);
    }
    this.beltQ = beltQ;
    this.rand = rand;
  }

  placeAsteroid(a, rand = Math.random, beltQ = this.beltQ) {
    // belt: arc on one side of the station, between 500 and 1500 m
    const ang = (rand() - 0.5) * Math.PI * 1.3 + Math.PI * 0.25;
    const dist = 500 + rand() * 1000;
    const h = (rand() - 0.5) * 140;
    a.mesh.position.set(Math.cos(ang) * dist, h, Math.sin(ang) * dist).applyQuaternion(beltQ);
  }

  depleteAsteroid(a) {
    this.fx.explosion(a.mesh.position.clone(), Math.min(2.5, a.radius / 10), new THREE.Color(2, 1.4, 0.9));
    a.mesh.visible = false;
    a.respawn = 90;
  }

  // ---------------- Raiders ----------------
  spawnWave(wave, game) {
    const count = Math.min(16, 2 + Math.floor(wave * 1.4));
    const dir = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.5, Math.random() - 0.5).normalize();
    const center = dir.clone().multiplyScalar(2400);
    for (let i = 0; i < count; i++) {
      const mesh = buildRaider();
      mesh.position.copy(center).add(new THREE.Vector3((Math.random() - 0.5) * 300, (Math.random() - 0.5) * 150, (Math.random() - 0.5) * 300));
      mesh.lookAt(0, 0, 0);
      mesh.rotateY(Math.PI); // model faces -Z, lookAt points +Z at target
      this.scene.add(mesh);
      const elite = wave >= 4 && i % 4 === 0;
      if (elite) mesh.scale.setScalar(1.5);
      const hp = (55 + wave * 12) * (elite ? 2.2 : 1);
      this.raiders.push({
        mesh, hp, maxHp: hp, elite,
        vel: dir.clone().multiplyScalar(-90),
        fireCd: 2 + Math.random() * 3,
        orbitPhase: Math.random() * Math.PI * 2,
        orbitSign: Math.random() < 0.5 ? -1 : 1,
        targetModule: undefined,
        tgtPos: new THREE.Vector3(),
        damage: (6 + wave * 0.8) * (elite ? 1.6 : 1),
        speed: (105 + Math.min(wave, 10) * 6) * (elite ? 0.85 : 1),
        name: elite ? 'Vorr Marauder' : 'Vorr Raider',
      });
    }
    return count;
  }

  damageRaider(r, amount, game) {
    if (r.hp <= 0) return;
    r.hp -= amount;
    r.lastHit = game.time;
    if (r.hp <= 0) {
      this.fx.explosion(r.mesh.position.clone(), r.elite ? 2 : 1.3);
      game.audio.sfx('explosion');
      this.scene.remove(r.mesh);
      this.raiders.splice(this.raiders.indexOf(r), 1);
      const bounty = Math.round((40 + game.state.wave * 6) * (r.elite ? 2 : 1));
      game.state.credits += bounty;
      game.state.stats.earned += bounty;
      game.state.stats.kills++;
      game.ui.toast(`${r.name} destroyed  +${bounty} cr bounty`, 'good');
    }
  }

  clearRaiders() {
    for (const r of this.raiders) this.scene.remove(r.mesh);
    this.raiders.length = 0;
    for (const p of this.projectiles) this.scene.remove(p.sprite);
    this.projectiles.length = 0;
  }

  // ---------------- Projectiles ----------------
  makeBolt(color, size) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
    s.scale.setScalar(size);
    this.scene.add(s);
    return s;
  }

  fireTorpedo(player) {
    const fwd = player.forward(new THREE.Vector3());
    // lock the raider closest to the reticle
    let best = null, bestScore = Infinity;
    for (const r of this.raiders) {
      _v.subVectors(r.mesh.position, player.pos);
      const d = _v.length();
      if (d > 2200) continue;
      const ang = _v.normalize().angleTo(fwd);
      if (ang > 0.4) continue;
      const score = ang * 1000 + d * 0.1;
      if (score < bestScore) { bestScore = score; best = r; }
    }
    const origin = new THREE.Vector3(0, -1.2, -8).applyQuaternion(player.quat).add(player.pos);
    const sprite = this.makeBolt(new THREE.Color(4, 1.2, 0.6), 7);
    this.projectiles.push({
      sprite, owner: 'player', kind: 'torpedo', target: best, life: 7,
      vel: player.vel.clone().addScaledVector(fwd, 340),
    });
    this.lastLock = best;
    this.game.audio.sfx('torpedo');
  }

  raycast(origin, dir, maxT) {
    let best = null;
    let bestT = maxT;
    for (const r of this.raiders) {
      const t = raySphere(origin, dir, r.mesh.position, RAIDER_RADIUS * r.mesh.scale.x, bestT);
      if (t >= 0 && t < bestT) { bestT = t; best = { kind: 'raider', obj: r }; }
    }
    for (const a of this.asteroids) {
      if (!a.mesh.visible) continue;
      const t = raySphere(origin, dir, a.mesh.position, a.radius * 0.88, bestT);
      if (t >= 0 && t < bestT) { bestT = t; best = { kind: 'asteroid', obj: a }; }
    }
    if (!best) return null;
    best.point = origin.clone().addScaledVector(dir, bestT);
    best.t = bestT;
    return best;
  }

  // ---------------- Update ----------------
  update(dt, game) {
    const { player, station, state } = game;

    // asteroids
    for (const a of this.asteroids) {
      if (!a.mesh.visible) {
        a.respawn -= dt;
        if (a.respawn <= 0) {
          a.ore = a.maxOre; a.mesh.visible = true; a.mesh.scale.setScalar(a.baseScale);
          this.placeAsteroid(a);
          // never respawn on top of the player
          if (a.mesh.position.distanceTo(player.pos) < a.radius + 60) a.mesh.position.addScaledVector(UP, a.radius + 80);
        }
        continue;
      }
      a.mesh.rotation.x += a.spin.x * dt; a.mesh.rotation.y += a.spin.y * dt; a.mesh.rotation.z += a.spin.z * dt;
      // shrink as ore is extracted
      const k = 0.55 + 0.45 * (a.ore / a.maxOre);
      a.mesh.scale.setScalar(a.baseScale * k);
      a.radius = a.baseScale * k;
    }

    // raiders
    const playerFlying = player.alive && !player.docked;
    for (const r of this.raiders) {
      const pos = r.mesh.position;
      let targetPos, standoff, targetKind;
      const dPlayer = playerFlying ? pos.distanceTo(player.pos) : Infinity;
      if (dPlayer < 650 || (r.lastHit && game.time - r.lastHit < 6 && dPlayer < 1200)) {
        targetPos = player.pos; standoff = 160; targetKind = 'player';
      } else {
        if (r.targetModule === undefined || (r.targetModule >= 0 && !state.slots[r.targetModule])) {
          const built = state.slots.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
          r.targetModule = built.length && Math.random() < 0.8 ? built[Math.floor(Math.random() * built.length)] : -1;
        }
        targetPos = r.targetModule >= 0 ? station.berthWorldPos(r.targetModule, r.tgtPos) : r.tgtPos.set(0, 0, 0);
        standoff = 300; targetKind = 'station';
      }
      // orbit point around target
      r.orbitPhase += dt * 0.35 * r.orbitSign;
      const toMe = _v.subVectors(pos, targetPos);
      const dist = toMe.length();
      const tangent = _v2.crossVectors(toMe, UP).normalize().multiplyScalar(r.orbitSign);
      const desired = new THREE.Vector3();
      if (dist > standoff * 1.6) desired.copy(toMe).normalize().multiplyScalar(-r.speed * 1.3);
      else {
        desired.copy(tangent).multiplyScalar(r.speed);
        desired.addScaledVector(toMe.normalize(), (standoff - dist) * 0.8);
        desired.y += Math.sin(game.time * 0.7 + r.orbitPhase) * 20;
      }
      // avoid station structure
      const push = station.collide(pos, 18);
      if (push) desired.addScaledVector(push.normalize(), 200);
      // steering with limited acceleration
      const steer = desired.sub(r.vel);
      const maxAcc = 70 * dt;
      if (steer.length() > maxAcc) steer.setLength(maxAcc);
      r.vel.add(steer);
      pos.addScaledVector(r.vel, dt);

      // orientation: face target when in range to shoot, else velocity
      const aimDir = _v.subVectors(targetPos, pos);
      const aimDist = aimDir.length();
      aimDir.normalize();
      const faceDir = aimDist < 650 ? aimDir : _v2.copy(r.vel).normalize();
      _m.lookAt(pos, _v3.copy(pos).add(faceDir), UP);
      _q.setFromRotationMatrix(_m);
      r.mesh.quaternion.slerp(_q, Math.min(1, dt * 3));

      r.fireCd -= dt;
      const fwd = _v2.set(0, 0, -1).applyQuaternion(r.mesh.quaternion);
      if (r.fireCd <= 0 && aimDist < 620 && fwd.angleTo(aimDir) < 0.35) {
        r.fireCd = (r.elite ? 0.7 : 1.1) + Math.random() * 0.8;
        // lead the target a little
        const lead = targetKind === 'player' ? player.vel.clone().multiplyScalar(aimDist / 320 * 0.7) : new THREE.Vector3();
        const dir = _v3.copy(targetPos).add(lead).sub(pos).normalize();
        dir.x += (Math.random() - 0.5) * 0.04; dir.y += (Math.random() - 0.5) * 0.04; dir.normalize();
        for (const side of r.elite ? [-3, 3] : [0]) {
          const sp = this.makeBolt(new THREE.Color(3.5, 0.3, 1.2), r.elite ? 6 : 4.5);
          sp.position.copy(pos).addScaledVector(fwd, 7).add(new THREE.Vector3(side, 0, 0).applyQuaternion(r.mesh.quaternion));
          this.projectiles.push({ sprite: sp, owner: 'enemy', kind: 'bolt', vel: dir.clone().multiplyScalar(340).add(r.vel), life: 3, damage: r.damage });
        }
        if (pos.distanceTo(game.camera.position) < 900) game.audio.sfx('enemyfire', 0.7);
      }
    }

    // turrets
    const stats = game.stationStats;
    for (const b of station.turrets()) {
      let ts = this.turretState.get(b);
      if (!ts) { ts = { cd: Math.random() }; this.turretState.set(b, ts); }
      ts.cd -= dt;
      const def = MODULES.turret;
      const range = def.range + (b.level - 1) * 100;
      const muzzleBase = station.berthWorldPos(station.berths.indexOf(b), _v);
      let target = null, bestD = range;
      for (const r of this.raiders) {
        const d = r.mesh.position.distanceTo(muzzleBase);
        if (d < bestD) { bestD = d; target = r; }
      }
      if (!target) continue;
      const muzzle = station.aimTurret(b, target.mesh.position, dt);
      if (ts.cd <= 0 && stats.eff > 0.05) {
        ts.cd = def.rate / (0.4 + 0.6 * stats.eff) * (b.level >= 3 ? 0.75 : 1);
        this.fx.zap(muzzle, target.mesh.position.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(2)), new THREE.Color(1.0, 0.6, 0.2), 0.9, 0.18);
        if (target.mesh.position.distanceTo(game.camera.position) < 1200) game.audio.sfx('turret', 0.6);
        this.damageRaider(target, def.damage * b.level * stats.eff, game);
      }
    }

    // projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.life -= dt;
      const pos = p.sprite.position;
      if (p.kind === 'torpedo') {
        if (p.target && this.raiders.includes(p.target)) {
          const want = _v.subVectors(p.target.mesh.position, pos).normalize().multiplyScalar(420);
          p.vel.lerp(want, Math.min(1, dt * 2.2));
        }
        p.sprite.scale.setScalar(6 + Math.random() * 3);
      }
      const prev = _v2.copy(pos);
      pos.addScaledVector(p.vel, dt);
      let hit = false;
      if (p.owner === 'player') {
        for (const r of this.raiders) {
          if (r.mesh.position.distanceTo(pos) < RAIDER_RADIUS * r.mesh.scale.x + 4) {
            this.fx.explosion(pos.clone(), 0.9, new THREE.Color(3, 1.2, 0.6));
            game.audio.sfx('explosion', 0.7);
            this.damageRaider(r, 90 * (1 + game.state.ship.weapons * 0.2), game);
            hit = true; break;
          }
        }
        for (const a of this.asteroids) {
          if (hit) break;
          if (a.mesh.visible && a.mesh.position.distanceTo(pos) < a.radius * 0.9) {
            this.fx.explosion(pos.clone(), 0.8); hit = true;
          }
        }
      } else {
        // vs player
        if (playerFlying && player.pos.distanceTo(pos) < SHIP_RADIUS + 3) {
          player.damage(p.damage, game);
          this.fx.spark(pos.clone(), player.shield > 0 ? new THREE.Color(0.6, 1.4, 3) : new THREE.Color(3, 1.5, 0.5));
          game.audio.sfx('hit', 0.8);
          hit = true;
        }
        // vs station shield bubble
        if (!hit) {
          const dPrev = prev.distanceTo(SHIELD_CENTER), dNow = pos.distanceTo(SHIELD_CENTER);
          if (state.stationShield > 1 && dPrev >= SHIELD_RADIUS && dNow < SHIELD_RADIUS) {
            game.damageStation(p.damage, pos, true);
            station.shield.hit(_v.subVectors(pos, SHIELD_CENTER));
            hit = true;
          } else if (station.collide(pos, 1)) {
            game.damageStation(p.damage, pos, false);
            this.fx.spark(pos.clone());
            hit = true;
          }
        }
      }
      if (hit || p.life <= 0) {
        this.scene.remove(p.sprite);
        p.sprite.material.dispose();
        this.projectiles.splice(i, 1);
      }
    }
  }
}
