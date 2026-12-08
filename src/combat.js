import * as THREE from 'three';
import { asteroidGeometries, makeGlowTexture } from './models.js';
import { buildRaiderModel } from './shipmodels.js';
import { MODULES } from './state.js';
import { LOCATIONS } from './data.js';
import { SHIELD_RADIUS } from './station.js';
import { mulberry32 } from './noise.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _v3 = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const SHIELD_CENTER = new THREE.Vector3(0, 10, 0);
const DOCK_CLEAR = new THREE.Vector3(290, -50, 290);
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

const RAIDER_KINDS = {
  raider: { name: 'Vorr Raider', hp: 55, dmg: 6, speed: 115, fire: 1.1, bounty: 40, radius: 8 },
  marauder: { name: 'Vorr Marauder', hp: 130, dmg: 10, speed: 98, fire: 0.75, bounty: 110, radius: 14 },
  warden: { name: 'Vorr Warden', hp: 420, dmg: 16, speed: 70, fire: 0.55, bounty: 420, radius: 30 },
};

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

function cloneModel(t) {
  const ud = t.userData;
  t.userData = {};
  const c = t.clone();
  t.userData = ud;
  c.userData = { flames: c.children.filter((o) => o.isSprite), gunPoints: ud.gunPoints, length: ud.length, radius: ud.radius };
  return c;
}

export class Combat {
  constructor(scene, fx, sectors) {
    this.scene = scene;
    this.fx = fx;
    this.sectors = sectors;
    this.asteroids = [];
    this.raiders = [];
    this.projectiles = [];
    this.turretState = new Map();
    this.glowTex = makeGlowTexture();
    this.templates = {};
    this.cullT = 0;
    this.spawnAsteroids();
  }

  template(kind) {
    if (!this.templates[kind]) {
      const m = buildRaiderModel(kind);
      const light = m.children.find((c) => c.isPointLight);
      if (light) m.remove(light);
      this.templates[kind] = m;
    }
    return cloneModel(this.templates[kind]);
  }

  // ---------------- Asteroids ----------------
  spawnAsteroids() {
    const rockGeos = asteroidGeometries(8);
    const iceGeos = rockGeos.map((g) => {
      const ig = g.clone();
      const c = ig.attributes.color.clone();
      for (let i = 0; i < c.count; i++) {
        const vein = c.getX(i) > c.getY(i) * 1.3;
        if (vein) c.setXYZ(i, 0.35, 0.95, 1.1); else { const b = 0.55 + Math.random() * 0.15; c.setXYZ(i, b * 0.85, b * 0.93, b); }
      }
      ig.setAttribute('color', c);
      return ig;
    });
    const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.1 });
    const iceMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.05, emissive: new THREE.Color(0.02, 0.06, 0.09) });
    const rand = mulberry32(77);
    this.fields = [];
    const field = (loc, kind, count, inner, outer, thick, arc = Math.PI * 2, arcStart = 0) => {
      const center = new THREE.Vector3(...LOCATIONS.find((l) => l.id === loc).pos);
      const geos = kind === 'ice' ? iceGeos : rockGeos;
      const f = { center, asteroids: [], meshes: [], visible: true };
      for (let i = 0; i < count; i++) {
        // a lightweight transform proxy; the asteroid is drawn by an InstancedMesh (one draw call per rock shape)
        const m = new THREE.Object3D();
        m.matrixAutoUpdate = false;
        const radius = 3 + Math.pow(rand(), 2.2) * (kind === 'ice' ? 34 : 30);
        m.scale.setScalar(radius);
        m.rotation.set(rand() * 6, rand() * 6, rand() * 6);
        const a = {
          mesh: m, kind, loc, radius, baseScale: radius,
          maxOre: Math.round(radius * radius * 0.6 + 10), ore: 0,
          spin: new THREE.Vector3(rand() - 0.5, rand() - 0.5, rand() - 0.5).multiplyScalar(0.3),
          respawn: 0, depleted: false,
          place: () => {
            const ang = arcStart + (rand() - 0.5) * arc;
            const dist = inner + rand() * (outer - inner);
            m.position.set(Math.cos(ang) * dist, (rand() - 0.5) * thick, Math.sin(ang) * dist).add(center);
            if (loc === 'home' && m.position.distanceTo(DOCK_CLEAR) < 480) m.position.setLength(m.position.length() + 520);
          },
        };
        a.ore = a.maxOre;
        a.place();
        a.geo = i % geos.length;
        this.asteroids.push(a);
        f.asteroids.push(a);
      }
      for (let gi = 0; gi < geos.length; gi++) {
        const list = f.asteroids.filter((a) => a.geo === gi);
        if (!list.length) continue;
        const im = new THREE.InstancedMesh(geos[gi], kind === 'ice' ? iceMat : rockMat, list.length);
        im.receiveShadow = true;
        list.forEach((a, k) => { a.im = im; a.idx = k; this.syncAsteroid(a); });
        im.computeBoundingSphere();
        im.boundingSphere.radius += 200;
        this.scene.add(im);
        f.meshes.push(im);
      }
      this.fields.push(f);
    };
    field('home', 'rock', 110, 500, 1500, 140, Math.PI * 1.3, Math.PI * 0.25);
    field('ice', 'ice', 70, 0, 2600, 700);
    field('moon', 'rock', 35, 200, 1600, 400);
    field('wrecks', 'rock', 25, 300, 1800, 500);
  }

  syncAsteroid(a) {
    if (a.depleted) a.im.setMatrixAt(a.idx, ZERO);
    else { a.mesh.updateMatrix(); a.im.setMatrixAt(a.idx, a.mesh.matrix); }
    a.im.instanceMatrix.needsUpdate = true;
  }

  depleteAsteroid(a) {
    this.fx.explosion(a.mesh.position.clone(), Math.min(2.5, a.radius / 10), a.kind === 'ice' ? new THREE.Color(1, 2, 3) : new THREE.Color(2, 1.4, 0.9));
    a.mesh.visible = false;
    a.depleted = true;
    a.respawn = 120;
    this.syncAsteroid(a);
  }

  // ---------------- Raiders ----------------
  spawnRaider(kind, pos, opts) {
    const k = RAIDER_KINDS[kind];
    const mesh = this.template(kind);
    mesh.position.copy(pos);
    this.scene.add(mesh);
    const lvl = opts.level || 1;
    const hp = k.hp * (1 + lvl * 0.22);
    const r = {
      mesh, kind, name: k.name, hp, maxHp: hp, radius: k.radius,
      vel: new THREE.Vector3(),
      fireCd: 2 + Math.random() * 3,
      orbitSign: Math.random() < 0.5 ? -1 : 1,
      orbitPhase: Math.random() * 6,
      targetModule: undefined,
      tgtPos: new THREE.Vector3(),
      damage: k.dmg * (1 + lvl * 0.13),
      speed: k.speed * (1 + Math.min(lvl, 10) * 0.04),
      fireRate: k.fire,
      bounty: Math.round(k.bounty * (1 + lvl * 0.12)),
      raid: !!opts.raid,
      anchor: opts.anchor ? opts.anchor.clone() : null,
      loc: opts.loc || 'home',
    };
    this.raiders.push(r);
    return r;
  }

  spawnWave(wave) {
    const count = Math.min(16, 2 + Math.floor(wave * 1.4));
    const dir = new THREE.Vector3(Math.random() - 0.5, (Math.random() - 0.5) * 0.5, Math.random() - 0.5).normalize();
    const center = dir.clone().multiplyScalar(2400);
    for (let i = 0; i < count; i++) {
      const kind = wave >= 8 && i === 0 ? 'warden' : wave >= 3 && i % 4 === 0 ? 'marauder' : 'raider';
      const p = center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 300, (Math.random() - 0.5) * 150, (Math.random() - 0.5) * 300));
      const r = this.spawnRaider(kind, p, { raid: true, level: wave });
      r.vel.copy(dir).multiplyScalar(-90);
      r.mesh.lookAt(0, 0, 0); r.mesh.rotateY(Math.PI);
    }
    return count;
  }

  spawnPatrol(locId, level) {
    const loc = LOCATIONS.find((l) => l.id === locId);
    const center = new THREE.Vector3(...loc.pos);
    const n = 2 + loc.danger + Math.floor(Math.random() * 2);
    for (let i = 0; i < n; i++) {
      const kind = loc.danger >= 5 ? (i === 0 ? 'warden' : i % 2 ? 'marauder' : 'raider') : loc.danger >= 3 && i % 3 === 0 ? 'marauder' : 'raider';
      const p = center.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(900 + Math.random() * 700));
      this.spawnRaider(kind, p, { level: level + loc.danger, anchor: center, loc: locId });
    }
    return n;
  }

  raidersAt(locId) {
    return this.raiders.filter((r) => r.loc === locId).length;
  }

  damageRaider(r, amount, game) {
    if (r.hp <= 0) return;
    r.hp -= amount;
    r.lastHit = game.time;
    if (r.hp <= 0) {
      this.fx.explosion(r.mesh.position.clone(), r.radius / 6);
      game.audio.sfx(r.kind === 'warden' ? 'bigexplosion' : 'explosion');
      this.scene.remove(r.mesh);
      this.raiders.splice(this.raiders.indexOf(r), 1);
      game.state.credits += r.bounty;
      game.state.stats.earned += r.bounty;
      game.state.stats.kills++;
      game.emit('kill', 1);
      game.ui.toast(`${r.name} destroyed  +${r.bounty} cr`, 'good');
      if (r.kind === 'warden' || (r.kind === 'marauder' && Math.random() < 0.3)) {
        const tier = r.kind === 'warden' ? (Math.random() < 0.3 ? 'legendary' : 'epic') : 'rare';
        game.grantChest(tier, `${r.name} dropped a ${tier} chest!`);
      }
    }
  }

  clearRaiders(filter = () => true) {
    for (const r of this.raiders.filter(filter)) this.scene.remove(r.mesh);
    this.raiders = this.raiders.filter((r) => !filter(r));
  }

  clearProjectiles() {
    this.projectiles.length = 0;
  }

  // ---------------- Projectiles ----------------
  // projectiles are plain records; all of them are drawn together by one point batch
  makeBolt(color, size) {
    return { position: new THREE.Vector3(), color, size };
  }

  initBoltBatch() {
    const MAX = 600;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(MAX * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('size', new THREE.BufferAttribute(new Float32Array(MAX), 1).setUsage(THREE.DynamicDrawUsage));
    geo.setDrawRange(0, 0);
    const mat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 400 } },
      vertexShader: `attribute float size; attribute vec3 color; varying vec3 vC; uniform float uScale;
        void main(){ vC = color; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(size * uScale / -mv.z, 2.0, 96.0); }`,
      fragmentShader: `varying vec3 vC; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); a *= a; gl_FragColor = vec4(vC * a * 1.4, a); }`,
      blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
    });
    this.boltBatch = new THREE.Points(geo, mat);
    this.boltBatch.frustumCulled = false;
    this.boltMax = MAX;
    this.scene.add(this.boltBatch);
  }

  drawBolts(camera, renderer) {
    if (!this.boltBatch) this.initBoltBatch();
    const g = this.boltBatch.geometry;
    const P = g.attributes.position, C = g.attributes.color, S = g.attributes.size;
    const n = Math.min(this.boltMax, this.projectiles.length);
    for (let i = 0; i < n; i++) {
      const b = this.projectiles[i].sprite;
      P.setXYZ(i, b.position.x, b.position.y, b.position.z);
      C.setXYZ(i, b.color.r, b.color.g, b.color.b);
      S.setX(i, b.size);
    }
    g.setDrawRange(0, n);
    P.needsUpdate = C.needsUpdate = S.needsUpdate = true;
    const h = renderer.domElement.height;
    this.boltBatch.material.uniforms.uScale.value = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  }


  fireTorpedo(player, stats) {
    const fwd = player.forward(new THREE.Vector3());
    let best = null, bestScore = Infinity;
    for (const r of this.raiders) {
      _v.subVectors(r.mesh.position, player.pos);
      const d = _v.length();
      if (d > 2600) continue;
      const ang = _v.normalize().angleTo(fwd);
      if (ang > 0.45) continue;
      const score = ang * 1000 + d * 0.1;
      if (score < bestScore) { bestScore = score; best = r; }
    }
    const origin = player.nosePoint(new THREE.Vector3());
    const sprite = this.makeBolt(new THREE.Color(4, 1.2, 0.6), 7 + stats.length * 0.05);
    sprite.position.copy(origin);
    this.projectiles.push({ sprite, owner: 'player', kind: 'torpedo', target: best, life: 8, damage: stats.torpDamage, vel: player.vel.clone().addScaledVector(fwd, 360) });
    this.game.audio.sfx('torpedo');
  }

  raycast(origin, dir, maxT) {
    let best = null;
    let bestT = maxT;
    for (const r of this.raiders) {
      const t = raySphere(origin, dir, r.mesh.position, r.radius, bestT);
      if (t >= 0 && t < bestT) { bestT = t; best = { kind: 'raider', obj: r }; }
    }
    for (const a of this.asteroids) {
      if (a.depleted || !a.mesh.visible) continue;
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
    const { player, station, state, camera } = game;
    const pStats = game.shipStats;

    // whole asteroid fields are hidden when the camera is far away
    this.cullT -= dt;
    if (this.cullT <= 0) {
      this.cullT = 0.5;
      for (const f of this.fields) {
        const vis = f.center.distanceToSquared(camera.position) < 16000 * 16000;
        if (vis !== f.visible) { f.visible = vis; f.meshes.forEach((m) => (m.visible = vis)); }
        for (const a of f.asteroids) a.mesh.visible = vis && !a.depleted;
      }
    }

    for (const f of this.fields) {
      for (const a of f.asteroids) {
        if (a.depleted) {
          a.respawn -= dt;
          if (a.respawn <= 0) {
            a.ore = a.maxOre; a.depleted = false; a.mesh.scale.setScalar(a.baseScale); a.radius = a.baseScale;
            a.place();
            if (a.mesh.position.distanceTo(player.pos) < a.radius + pStats.radius + 80) a.mesh.position.addScaledVector(UP, a.radius + 150);
            a.mesh.visible = f.visible;
            this.syncAsteroid(a);
          }
          continue;
        }
        if (!f.visible) continue;
        a.mesh.rotation.x += a.spin.x * dt; a.mesh.rotation.y += a.spin.y * dt;
        const k = 0.55 + 0.45 * (a.ore / a.maxOre);
        a.radius = a.baseScale * k;
        a.mesh.scale.setScalar(a.radius);
        a.mesh.updateMatrix();
        a.im.setMatrixAt(a.idx, a.mesh.matrix);
      }
      if (f.visible) f.meshes.forEach((m) => (m.instanceMatrix.needsUpdate = true));
    }

    const playerFlying = player.alive && !player.docked && !player.warping;
    for (const r of this.raiders) {
      const pos = r.mesh.position;
      let targetPos, standoff, targetKind;
      const dPlayer = playerFlying ? pos.distanceTo(player.pos) : Infinity;
      const aggro = r.raid ? 700 : 1600;
      if (dPlayer < aggro || (r.lastHit && game.time - r.lastHit < 8 && dPlayer < 2500)) {
        targetPos = player.pos; standoff = 160 + pStats.radius + r.radius * 2; targetKind = 'player';
      } else if (r.raid) {
        if (r.targetModule === undefined || (r.targetModule >= 0 && !state.slots[r.targetModule])) {
          const built = state.slots.map((s, i) => (s ? i : -1)).filter((i) => i >= 0);
          r.targetModule = built.length && Math.random() < 0.8 ? built[Math.floor(Math.random() * built.length)] : -1;
        }
        targetPos = r.targetModule >= 0 ? station.berthWorldPos(r.targetModule, r.tgtPos) : r.tgtPos.set(0, 0, 0);
        standoff = 300; targetKind = 'station';
      } else {
        targetPos = r.anchor; standoff = 1100; targetKind = 'patrol';
      }
      r.orbitPhase += dt * 0.35 * r.orbitSign;
      const toMe = _v.subVectors(pos, targetPos);
      const dist = toMe.length() || 1;
      const tangent = _v2.crossVectors(toMe, UP).normalize().multiplyScalar(r.orbitSign);
      const desired = new THREE.Vector3();
      if (dist > standoff * 1.6) desired.copy(toMe).multiplyScalar(-1 / dist * r.speed * 1.3);
      else {
        desired.copy(tangent).multiplyScalar(targetKind === 'patrol' ? r.speed * 0.5 : r.speed);
        desired.addScaledVector(toMe.normalize(), (standoff - dist) * 0.8);
        desired.y += Math.sin(game.time * 0.7 + r.orbitPhase) * 20;
      }
      if (r.loc === 'home') { const push = station.collide(pos, r.radius + 10); if (push) desired.addScaledVector(push.normalize(), 200); }
      // don't ram the player
      if (targetKind === 'player' && dPlayer < pStats.radius + r.radius + 40) desired.addScaledVector(_v3.subVectors(pos, player.pos).normalize(), 220);
      const steer = desired.sub(r.vel);
      const maxAcc = 70 * dt;
      if (steer.length() > maxAcc) steer.setLength(maxAcc);
      r.vel.add(steer);
      pos.addScaledVector(r.vel, dt);

      const aimDir = _v.subVectors(targetPos, pos);
      const aimDist = aimDir.length();
      aimDir.normalize();
      const faceDir = aimDist < 700 && targetKind !== 'patrol' ? aimDir : _v2.copy(r.vel).normalize();
      _m.lookAt(pos, _v3.copy(pos).add(faceDir), UP);
      _q.setFromRotationMatrix(_m);
      r.mesh.quaternion.slerp(_q, Math.min(1, dt * 3));

      r.fireCd -= dt;
      const fwd = _v2.set(0, 0, -1).applyQuaternion(r.mesh.quaternion);
      if (targetKind !== 'patrol' && r.fireCd <= 0 && aimDist < 650 + r.radius * 4 && fwd.angleTo(aimDir) < 0.4) {
        r.fireCd = r.fireRate + Math.random() * 0.8;
        const lead = targetKind === 'player' ? player.vel.clone().multiplyScalar(aimDist / 340 * 0.7) : new THREE.Vector3();
        const pts = r.mesh.userData.gunPoints;
        for (const gp of pts.slice(0, 3)) {
          const from = gp.clone().applyMatrix4(r.mesh.matrixWorld);
          const dir = _v3.copy(targetPos).add(lead).sub(from).normalize();
          dir.x += (Math.random() - 0.5) * 0.04; dir.y += (Math.random() - 0.5) * 0.04; dir.normalize();
          const sp = this.makeBolt(new THREE.Color(3.5, 0.3, 1.2), 4 + r.radius * 0.12);
          sp.position.copy(from);
          this.projectiles.push({ sprite: sp, owner: 'enemy', kind: 'bolt', vel: dir.clone().multiplyScalar(340).add(r.vel), life: 3.2, damage: r.damage });
        }
        if (pos.distanceTo(camera.position) < 1000) game.audio.sfx('enemyfire', 0.7);
      }
    }

    // station turrets
    const stats = game.stationStats;
    for (const b of station.turrets()) {
      let ts = this.turretState.get(b);
      if (!ts) { ts = { cd: Math.random() }; this.turretState.set(b, ts); }
      ts.cd -= dt;
      const def = MODULES.turret;
      const range = def.range + (b.level - 1) * 100;
      const base = station.berthWorldPos(station.berths.indexOf(b), _v);
      let target = null, bestD = range;
      for (const r of this.raiders) {
        const d = r.mesh.position.distanceTo(base);
        if (d < bestD) { bestD = d; target = r; }
      }
      if (!target) continue;
      const muzzle = station.aimTurret(b, target.mesh.position, dt);
      if (ts.cd <= 0 && stats.eff > 0.05) {
        ts.cd = def.rate / (0.4 + 0.6 * stats.eff) * (b.level >= 3 ? 0.75 : 1);
        this.fx.zap(muzzle, target.mesh.position.clone().add(new THREE.Vector3().randomDirection().multiplyScalar(2)), new THREE.Color(1.0, 0.6, 0.2), 0.9, 0.18);
        if (target.mesh.position.distanceTo(camera.position) < 1200) game.audio.sfx('turret', 0.6);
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
          const want = _v.subVectors(p.target.mesh.position, pos).normalize().multiplyScalar(440);
          p.vel.lerp(want, Math.min(1, dt * 2.2));
        }
        p.sprite.size = 7 + Math.random() * 3;
      }
      const prev = _v2.copy(pos);
      pos.addScaledVector(p.vel, dt);
      let hit = false;
      if (p.owner === 'player') {
        for (const r of this.raiders) {
          if (r.mesh.position.distanceTo(pos) < r.radius + 4) {
            this.fx.explosion(pos.clone(), 0.9, new THREE.Color(3, 1.2, 0.6));
            game.audio.sfx('explosion', 0.7);
            this.damageRaider(r, p.damage, game);
            hit = true; break;
          }
        }
        if (!hit) for (const a of this.asteroids) {
          if (!a.depleted && a.mesh.visible && a.mesh.position.distanceTo(pos) < a.radius * 0.9) { this.fx.explosion(pos.clone(), 0.8); hit = true; break; }
        }
      } else {
        if (playerFlying && player.pos.distanceTo(pos) < pStats.radius + 3) {
          player.damage(p.damage, game);
          this.fx.spark(pos.clone(), player.shield > 0 ? new THREE.Color(0.6, 1.4, 3) : new THREE.Color(3, 1.5, 0.5));
          game.audio.sfx('hit', 0.8);
          hit = true;
        }
        if (!hit && pos.lengthSq() < 600 * 600) {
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
        this.projectiles.splice(i, 1);
      }
    }
    this.drawBolts(camera, game.world.renderer);
  }
}
