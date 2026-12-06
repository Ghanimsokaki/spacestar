import * as THREE from 'three';
import { buildPlayerShip } from './models.js';
import { Beam } from './fx.js';
import { DOCK_POINT } from './station.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _inv = new THREE.Quaternion();
const AX = new THREE.Vector3();

export const SHIP_RADIUS = 7;
export const BEAM_RANGE = 750;

export class Player {
  constructor(scene, fx) {
    this.scene = scene;
    this.fx = fx;
    this.mesh = buildPlayerShip();
    scene.add(this.mesh);
    this.vel = new THREE.Vector3();
    this.angVel = new THREE.Vector3(); // pitch(x), yaw(y), roll(z) rad/s in local frame
    this.flightAssist = true;
    this.hull = 100; this.shield = 80; this.cargo = 0; this.torps = 6;
    this.heat = 0; this.overheated = false;
    this.alive = true; this.respawn = 0;
    this.lastHit = 0;
    this.torpCd = 0;
    this.throttle = 0;
    this.beam = new Beam(scene, new THREE.Color(1.0, 0.55, 0.15), 1.1);
    this.beamTarget = null;
    this.beamHitPoint = new THREE.Vector3();
    this.firing = false;
    this.sparkT = 0;
    this.docked = true;
  }

  get pos() { return this.mesh.position; }
  get quat() { return this.mesh.quaternion; }

  forward(out = new THREE.Vector3()) { return out.set(0, 0, -1).applyQuaternion(this.mesh.quaternion); }
  up(out = new THREE.Vector3()) { return out.set(0, 1, 0).applyQuaternion(this.mesh.quaternion); }

  parkAtDock() {
    this.mesh.position.copy(DOCK_POINT);
    this.mesh.quaternion.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)); // nose pointing down out of the bay
    this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0);
    this.docked = true;
    this.beam.hide();
  }

  launch(stats) {
    this.parkAtDock();
    this.docked = false;
    this.vel.set(0, -25, 0);
    this.mesh.visible = true;
    this.alive = true;
    this.hull = Math.max(this.hull, 1);
  }

  refit(stats) {
    this.hull = stats.hullMax; this.shield = stats.shieldMax; this.torps = stats.torps; this.heat = 0; this.overheated = false;
  }

  damage(amount, game) {
    if (!this.alive || this.docked) return;
    this.lastHit = game.time;
    let rest = amount;
    if (this.shield > 0) {
      const s = Math.min(this.shield, rest);
      this.shield -= s; rest -= s;
    }
    this.hull -= rest;
    game.shake = Math.min(1, game.shake + amount * 0.03);
    if (this.hull <= 0) this.destroy(game);
  }

  destroy(game) {
    this.alive = false;
    this.hull = 0;
    this.respawn = 8;
    this.mesh.visible = false;
    this.beam.hide();
    this.cargo = 0;
    game.fx.explosion(this.pos.clone(), 2.2);
    game.audio.sfx('bigexplosion');
    game.ui.toast('Starship destroyed! Cargo lost. Escape pod recovered — new hull ready in 8 s.', 'bad');
  }

  update(dt, input, stats, game) {
    this.torpCd -= dt;
    if (!this.alive) {
      this.respawn -= dt;
      if (this.respawn <= 0) {
        this.refit(stats);
        this.mesh.visible = true;
        this.alive = true;
        game.dockShip(true);
      }
      return;
    }
    if (this.docked) return;

    // ---- rotation (rate control with angular acceleration limits) ----
    const maxRate = 1.25 * (1 + game.state.ship.engines * 0.06);
    const dz = 0.06;
    const shape = (v) => (Math.abs(v) < dz ? 0 : Math.sign(v) * Math.pow((Math.abs(v) - dz) / (1 - dz), 1.3));
    const tPitch = shape(input.my) * maxRate;
    const tYaw = -shape(input.mx) * maxRate;
    const tRoll = (input.keys.q ? 1 : 0) - (input.keys.e ? 1 : 0);
    const angAcc = 3.2 * dt;
    const approach = (cur, tgt) => cur + THREE.MathUtils.clamp(tgt - cur, -angAcc, angAcc);
    this.angVel.x = approach(this.angVel.x, tPitch);
    this.angVel.y = approach(this.angVel.y, tYaw);
    this.angVel.z = approach(this.angVel.z, tRoll * 1.6);
    const w = this.angVel.length();
    if (w > 1e-5) {
      AX.copy(this.angVel).divideScalar(w);
      _q.setFromAxisAngle(AX, w * dt);
      this.mesh.quaternion.multiply(_q).normalize();
    }

    // ---- translation ----
    const boost = input.keys.shift ? 1.9 : 1;
    const thrust = stats.thrust;
    const maxSpeed = stats.maxSpeed * boost;
    const inX = (input.keys.d ? 1 : 0) - (input.keys.a ? 1 : 0);
    const inY = (input.keys.r ? 1 : 0) - (input.keys.f ? 1 : 0);
    const inZ = (input.keys.s ? 1 : 0) - (input.keys.w ? 1 : 0);
    this.throttle = -inZ * boost;

    _inv.copy(this.mesh.quaternion).invert();
    const vl = _v.copy(this.vel).applyQuaternion(_inv); // local velocity
    const acc = _v2.set(0, 0, 0);
    const axes = [
      ['x', inX, thrust * 0.55],
      ['y', inY, thrust * 0.55],
      ['z', inZ, inZ < 0 ? thrust * boost : thrust * 0.6],
    ];
    for (const [k, inp, a] of axes) {
      if (this.flightAssist) {
        const target = inp * maxSpeed * (k === 'z' ? 1 : 0.4);
        const diff = target - vl[k];
        const cap = (inp !== 0 ? a : thrust * 0.7) * dt; // dampers use RCS
        acc[k] = THREE.MathUtils.clamp(diff, -cap, cap) / dt;
      } else {
        acc[k] = inp * a;
      }
    }
    acc.applyQuaternion(this.mesh.quaternion);
    this.vel.addScaledVector(acc, dt);
    this.mesh.position.addScaledVector(this.vel, dt);

    // engine visuals & sound
    const engineLevel = Math.max(0, Math.min(1, (-inZ) * 0.8 * boost + Math.abs(inX) * 0.2 + Math.abs(inY) * 0.2)) || 0.08;
    for (let i = 0; i < this.mesh.userData.flames.length; i++) {
      const f = this.mesh.userData.flames[i];
      const s = (i === 2 ? 0.8 : 1.3) + engineLevel * (i === 2 ? 1.4 : 2.4) * (0.9 + Math.random() * 0.2);
      f.scale.set(s, s, s);
      f.material.color.setRGB(0.6 + (boost > 1 ? 1.2 : 0), 1.4, 3.0).multiplyScalar(0.35 + engineLevel * 0.8);
    }
    this.mesh.userData.light.intensity = 30 + engineLevel * 120;
    game.audio.setEngine(engineLevel);

    // ---- shields regen ----
    if (game.time - this.lastHit > 4) this.shield = Math.min(stats.shieldMax, this.shield + 10 * dt);

    // ---- collisions ----
    this.collide(game, dt);

    // ---- weapons ----
    this.updateBeam(dt, input, stats, game);
    if ((input.torp) && this.torpCd <= 0) {
      input.torp = false;
      if (this.torps > 0) {
        this.torpCd = 0.6;
        this.torps--;
        game.combat.fireTorpedo(this);
      } else {
        game.ui.toast('Torpedo magazine empty — dock to rearm.', 'warn');
        game.audio.sfx('error');
      }
    }
  }

  collide(game, dt) {
    const pos = this.pos;
    let push = game.station.collide(pos, SHIP_RADIUS);
    let impactSpeed = 0;
    const handle = (p) => {
      const n = _v.copy(p).normalize();
      pos.add(p);
      const vn = this.vel.dot(n);
      if (vn < 0) {
        impactSpeed = Math.max(impactSpeed, -vn);
        this.vel.addScaledVector(n, -vn * 1.35);
        this.vel.multiplyScalar(0.85);
      }
    };
    if (push) handle(push);
    for (const a of game.combat.asteroids) {
      if (!a.mesh.visible) continue;
      const r = a.radius * 0.85 + SHIP_RADIUS;
      const d2 = pos.distanceToSquared(a.mesh.position);
      if (d2 < r * r) {
        const d = Math.sqrt(d2);
        handle(_v2.subVectors(pos, a.mesh.position).normalize().multiplyScalar(r - d + 0.01));
      }
    }
    if (impactSpeed > 20) {
      this.damage((impactSpeed - 20) * 0.7, game);
      game.fx.spark(pos.clone());
      game.audio.sfx('hit');
    }
  }

  updateBeam(dt, input, stats, game) {
    const wantFire = input.fire && !this.overheated;
    if (wantFire) {
      this.heat += 24 * dt;
      if (this.heat >= 100) { this.heat = 100; this.overheated = true; game.ui.toast('Beam emitters overheated!', 'warn'); }
    } else {
      this.heat = Math.max(0, this.heat - (this.overheated ? 22 : 34) * dt);
      if (this.overheated && this.heat < 35) this.overheated = false;
    }
    this.firing = wantFire;
    game.audio.setBeam(wantFire);
    if (!wantFire) { this.beam.hide(); this.beamTarget = null; return; }

    const origin = _v.set(0, -0.4, -9).applyQuaternion(this.quat).add(this.pos);
    const dir = this.forward(_v2);
    const hit = game.combat.raycast(origin, dir, BEAM_RANGE);
    const end = hit ? hit.point : origin.clone().addScaledVector(dir, BEAM_RANGE);
    this.beam.set(origin, end, 1, !!hit);
    this.beamTarget = hit ? hit.obj : null;
    this.sparkT -= dt;
    if (hit) {
      if (hit.kind === 'raider') {
        game.combat.damageRaider(hit.obj, stats.beamDps * dt, game);
      } else if (hit.kind === 'asteroid') {
        const a = hit.obj;
        const space = stats.cargo - this.cargo;
        const amt = Math.min(stats.mining * dt, a.ore, space);
        if (amt > 0) {
          this.cargo += amt; a.ore -= amt;
          game.state.stats.mined += amt;
          if (a.ore <= 0.01) game.combat.depleteAsteroid(a);
        } else if (space <= 0.01 && !this._fullWarned) {
          this._fullWarned = true;
          game.ui.toast('Cargo hold full — dock at the station to unload.', 'warn');
          setTimeout(() => (this._fullWarned = false), 8000);
        }
      } else if (hit.kind === 'station') {
        // friendly fire guard: beam just splashes on shield/hull
      }
      if (this.sparkT <= 0) {
        this.sparkT = 0.12;
        game.fx.spark(hit.point, hit.kind === 'asteroid' ? new THREE.Color(3, 1.5, 0.5) : new THREE.Color(3, 2, 1));
      }
    }
  }
}
