import * as THREE from 'three';
import { buildShipModel, disposeModel } from './shipmodels.js';
import { Beam } from './fx.js';
import { shipById } from './data.js';
import { GRAVITY } from './surface.js';

const _v = new THREE.Vector3();
const _v2 = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _inv = new THREE.Quaternion();
const _m = new THREE.Matrix4();
const AX = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

// Parking spot: beside the starbase between two arms, in sunlight, clear of the structure.
export function dockPoint(length, out = new THREE.Vector3()) {
  const d = 150 + length * 0.45;
  return out.set(d, -25 - length * 0.1, d);
}

export class Player {
  constructor(scene, fx) {
    this.scene = scene;
    this.fx = fx;
    this.mesh = new THREE.Group();
    scene.add(this.mesh);
    this.model = null;
    this.vel = new THREE.Vector3();
    this.angVel = new THREE.Vector3();
    this.flightAssist = true;
    this.mouseSteer = false;
    this.hull = 100; this.shield = 80; this.cargo = 0; this.cargoCrystals = 0; this.torps = 4;
    this.heat = 0; this.overheated = false;
    this.alive = true; this.respawn = 0;
    this.lastHit = -10;
    this.torpCd = 0;
    this.throttle = 0;
    this.beams = [];
    this.beamTarget = null;
    this.firing = false;
    this.sparkT = 0;
    this.docked = true;
    this.warping = false;
    this.warp = null; // { phase: 'charge'|'travel', t, dest, name, locId }
    this.length = 14;
  }

  get pos() { return this.mesh.position; }
  get quat() { return this.mesh.quaternion; }

  setShip(ship, stats) {
    if (this.model) {
      this.mesh.remove(this.model);
      disposeModel(this.model);
    }
    const def = shipById(ship.id);
    this.model = buildShipModel(def, ship.paint, {}, ship);
    this.mesh.add(this.model);
    this.length = def.length;
    this.stats = stats;
    for (const b of this.beams) b.hide();
    const n = Math.min(4, Math.max(1, stats.guns));
    while (this.beams.length < n) this.beams.push(new Beam(this.scene, new THREE.Color(1.0, 0.55, 0.15), 1.1));
    this.beams.forEach((b, i) => { b.active = i < n; b.width = 0.8 + Math.min(2.5, def.length / 60); });
  }

  forward(out = new THREE.Vector3()) { return out.set(0, 0, -1).applyQuaternion(this.mesh.quaternion); }
  up(out = new THREE.Vector3()) { return out.set(0, 1, 0).applyQuaternion(this.mesh.quaternion); }
  nosePoint(out = new THREE.Vector3()) {
    return out.copy(this.model.userData.nose).applyQuaternion(this.quat).add(this.pos);
  }

  parkAtDock() {
    dockPoint(this.length, this.mesh.position);
    this.mesh.quaternion.identity(); // level, nose toward -Z
    this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0);
    this.docked = true;
    this.warping = false; this.warp = null;
    this.beams.forEach((b) => b.hide());
  }

  launch() {
    this.parkAtDock();
    this.landed = false;
    this.docked = false;
    this.vel.set(0, 0, -30);
    this.mesh.visible = true;
    this.alive = true;
  }

  refit(stats) {
    this.stats = stats;
    this.hull = stats.hullMax; this.shield = stats.shieldMax; this.torps = stats.torps; this.heat = 0; this.overheated = false;
  }

  damage(amount, game) {
    if (!this.alive || this.docked || this.warping) return;
    this.lastHit = game.time;
    let rest = amount;
    if (this.shield > 0) { const s = Math.min(this.shield, rest); this.shield -= s; rest -= s; }
    this.hull -= rest;
    game.shake = Math.min(1, game.shake + amount * 0.02);
    if (this.hull <= 0) this.destroy(game);
  }

  destroy(game) {
    this.alive = false;
    this.hull = 0;
    this.respawn = 8;
    this.mesh.visible = false;
    this.beams.forEach((b) => b.hide());
    this.cargo = 0; this.cargoCrystals = 0;
    this.warp = null; this.warping = false;
    game.fx.explosion(this.pos.clone(), 1.5 + this.length / 40);
    game.audio.sfx('bigexplosion');
    game.ui.toast('Starship destroyed! Cargo lost. Your crew escaped — the ship is rebuilt at the starbase in 8 s.', 'bad');
  }

  // ---------------- warp ----------------
  startWarp(dest, name, locId, game) {
    if (this.warp || this.docked || !this.alive) return false;
    this.warp = { phase: 'charge', t: 0, dest: dest.clone(), name, locId };
    game.audio.sfx('warpcharge');
    game.ui.toast(`Warp drive spooling up — destination: ${name}`, '');
    return true;
  }

  cancelWarp(game) {
    if (!this.warp) return;
    if (this.warp.phase === 'charge') { this.warp = null; game.ui.toast('Warp cancelled.', 'warn'); }
  }

  updateWarp(dt, stats, game) {
    const w = this.warp;
    w.t += dt;
    const toDest = _v.subVectors(w.dest, this.pos);
    const dist = toDest.length();
    const dir = toDest.normalize();
    // turn toward the destination
    _m.lookAt(this.pos, _v2.copy(this.pos).add(dir), UP);
    _q.setFromRotationMatrix(_m);
    this.mesh.quaternion.slerp(_q, Math.min(1, dt * (w.phase === 'charge' ? 2.5 : 6)));
    if (w.phase === 'charge') {
      this.vel.multiplyScalar(Math.exp(-dt * 1.5));
      this.pos.addScaledVector(this.vel, dt);
      game.warpFx.set(w.t / stats.warpCharge * 0.35, this.forward(_v2));
      if (w.t >= stats.warpCharge && this.forward(_v2).angleTo(dir) < 0.15) {
        w.phase = 'travel'; w.t = 0;
        this.warping = true;
        game.audio.sfx('warpjump');
        game.fx.flashLight(this.pos.clone(), 60, 0x9fd0ff);
      }
      return;
    }
    // travel: accelerate to warp speed and slow on approach
    const speed = Math.min(stats.warpSpeed, Math.max(200, dist * 1.5), 400 + w.t * stats.warpSpeed * 0.8);
    this.vel.copy(dir).multiplyScalar(speed);
    this.pos.addScaledVector(this.vel, dt);
    game.warpFx.set(Math.min(1, speed / 3000), dir);
    if (dist < 300 + this.length * 2) {
      this.vel.copy(dir).multiplyScalar(40);
      this.warp = null;
      this.warping = false;
      game.warpFx.set(0, dir);
      game.audio.sfx('warpexit');
      game.onWarpArrive(w);
    }
  }

  // ---------------- per-frame ----------------
  update(dt, input, stats, game) {
    this.torpCd -= dt;
    this.stats = stats;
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

    if (this.warp) {
      this.updateWarp(dt, stats, game);
      this.updateFlames(dt, this.warping ? 1.6 : 0.5, false);
      this.beams.forEach((b) => b.hide());
      game.audio.setBeam(false);
      return;
    }

    const k = input.keys;
    if (this.landed) {
      const pad = input.pad;
      const wantsOff = k.w || k.r || k.s || input.throttleBtn || input.brakeBtn || (input.throttleSet > 0.05) || (pad && (pad.thrust > 0.1 || pad.lift > 0.3));
      if (!wantsOff) {
        this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0);
        this.updateFlames(dt, 0.05, false);
        game.audio.setEngine(0.03);
        this.updateBeam(dt, input, stats, game);
        return;
      }
      this.landed = false;
      this.vel.y = 8;
      game.ui.toast('Lift-off.', '');
    }

    // ---- rotation: keyboard, touch stick, gamepad and optional mouse, all as rate control ----
    const maxRate = stats.turn * (input.sens || 1);
    let pitch = (k.up ? 1 : 0) - (k.down ? 1 : 0);
    let yaw = (k.a || k.left ? 1 : 0) - (k.d || k.right ? 1 : 0);
    let roll = (k.q ? 1 : 0) - (k.e ? 1 : 0);
    // touch joystick: a gentle curve gives fine control near the centre and full rate at the edge
    const curve = (v) => Math.sign(v) * Math.pow(Math.abs(v), 1.5);
    if (input.stick.active) { yaw -= curve(input.stick.x); pitch -= curve(input.stick.y); }
    if (input.pad) { yaw -= curve(input.pad.x); pitch -= curve(input.pad.y); roll -= input.pad.roll; }
    if (this.mouseSteer && input.mouseInside) {
      const dz = 0.12;
      const shape = (v) => (Math.abs(v) < dz ? 0 : Math.sign(v) * Math.pow((Math.abs(v) - dz) / (1 - dz), 1.4));
      pitch += shape(input.my);
      yaw -= shape(input.mx);
    }
    if (input.invert) pitch = -pitch;
    pitch = THREE.MathUtils.clamp(pitch, -1, 1); yaw = THREE.MathUtils.clamp(yaw, -1, 1); roll = THREE.MathUtils.clamp(roll, -1, 1);
    // in the atmosphere, flight assist levels the wings when you're not rolling
    if (this.onPlanet && this.flightAssist && roll === 0) {
      const rightY = _v.set(1, 0, 0).applyQuaternion(this.mesh.quaternion).y;
      roll = THREE.MathUtils.clamp(-rightY * 2.2, -0.8, 0.8);
    }
    const angAcc = maxRate * 2.6 * dt;
    const approach = (cur, tgt) => cur + THREE.MathUtils.clamp(tgt - cur, -angAcc, angAcc);
    this.angVel.x = approach(this.angVel.x, pitch * maxRate);
    this.angVel.y = approach(this.angVel.y, yaw * maxRate);
    this.angVel.z = approach(this.angVel.z, roll * maxRate * 1.3);
    const w = this.angVel.length();
    if (w > 1e-5) {
      AX.copy(this.angVel).divideScalar(w);
      _q.setFromAxisAngle(AX, w * dt);
      this.mesh.quaternion.multiply(_q).normalize();
    }

    // ---- translation ----
    const boost = k.shift || input.boostBtn || input.padBoost ? 1.8 : 1;
    const thrust = stats.thrust;
    const maxSpeed = stats.maxSpeed * boost;
    const inX = (k.x2 ? 1 : 0) - (k.x1 ? 1 : 0);
    let inY = (k.r ? 1 : 0) - (k.f ? 1 : 0);
    if (input.pad) inY = THREE.MathUtils.clamp(inY + input.pad.lift, -1, 1);
    // cruise throttle holds a setting; hold mode thrusts only while W is down
    let inZ = input.throttleSet !== null && input.throttleSet !== undefined ? -input.throttleSet : (k.s ? 1 : 0) - (k.w ? 1 : 0);
    if (input.throttleBtn) inZ = -1;
    if (input.brakeBtn) inZ = 1;
    if (input.pad && (input.pad.thrust > 0.05 || input.pad.brake > 0.05)) inZ = input.pad.brake - input.pad.thrust;
    this.throttle = -inZ * boost;

    _inv.copy(this.mesh.quaternion).invert();
    const vl = _v.copy(this.vel).applyQuaternion(_inv);
    const acc = _v2.set(0, 0, 0);
    const axes = [['x', inX, thrust * 0.5], ['y', inY, thrust * 0.5], ['z', inZ, inZ < 0 ? thrust * boost : thrust * 0.6]];
    for (const [ax, inp, a] of axes) {
      if (this.flightAssist) {
        const target = inp * maxSpeed * (ax === 'z' ? 1 : 0.35);
        const cap = (inp !== 0 ? a : thrust * 0.7) * dt;
        acc[ax] = THREE.MathUtils.clamp(target - vl[ax], -cap, cap) / dt;
      } else acc[ax] = inp * a;
    }
    acc.applyQuaternion(this.mesh.quaternion);
    this.vel.addScaledVector(acc, dt);
    if (this.onPlanet) {
      // gravity: with flight assist the thrusters hover the ship (heavy ships still sink if they can't out-thrust it)
      const g = this.flightAssist ? Math.max(0, GRAVITY - thrust * 0.9) : GRAVITY;
      this.vel.y -= g * dt;
      // air drag
      this.vel.multiplyScalar(Math.exp(-dt * 0.12));
    }
    this.mesh.position.addScaledVector(this.vel, dt);

    const engineLevel = Math.max(0.08, Math.min(1.4, (-inZ) * 0.8 * boost + Math.abs(inX) * 0.2 + Math.abs(inY) * 0.2));
    this.updateFlames(dt, engineLevel, boost > 1);
    game.audio.setEngine(Math.min(1, engineLevel));

    if (game.time - this.lastHit > 4) this.shield = Math.min(stats.shieldMax, this.shield + stats.shieldRegen * dt);

    this.collide(game);
    this.updateBeam(dt, input, stats, game);
    if (input.torp && this.torpCd <= 0) {
      if (this.onPlanet) { game.ui.toast('Torpedoes are locked in atmosphere.', 'warn'); this.torpCd = 1; }
      else if (this.torps > 0) {
        this.torpCd = 0.5;
        this.torps--;
        game.combat.fireTorpedo(this, stats);
      } else {
        game.ui.toast('Torpedo magazine empty — dock to rearm.', 'warn');
        game.audio.sfx('error');
      }
    }
  }

  updateFlames(dt, level, boosting) {
    const ud = this.model.userData;
    for (const f of ud.flames) {
      const s = f.userData.base * (0.6 + level * 1.1) * (0.92 + Math.random() * 0.16);
      f.scale.setScalar(s);
      f.material.opacity = Math.min(1, 0.45 + level * 0.6);
    }
    ud.light.intensity = (20 + level * 90) * Math.max(1, this.length / 20);
  }

  collide(game) {
    const pos = this.pos;
    const R = this.stats.radius;
    let impactSpeed = 0;
    const handle = (p) => {
      const n = _v.copy(p).normalize();
      pos.add(p);
      const vn = this.vel.dot(n);
      if (vn < 0) { impactSpeed = Math.max(impactSpeed, -vn); this.vel.addScaledVector(n, -vn * 1.3); this.vel.multiplyScalar(0.85); }
    };
    if (this.onPlanet) { this.groundContact(game); return; }
    if (pos.lengthSq() < 800 * 800) {
      const push = game.station.collide(pos, Math.min(R, 30));
      if (push) handle(push);
    }
    for (const a of game.combat.asteroids) {
      if (a.depleted || !a.mesh.visible) continue;
      const r = a.radius * 0.85 + R * 0.7;
      const d2 = pos.distanceToSquared(a.mesh.position);
      if (d2 < r * r) {
        const d = Math.sqrt(d2);
        handle(_v2.subVectors(pos, a.mesh.position).normalize().multiplyScalar(r - d + 0.01));
      }
    }
    if (impactSpeed > 20) {
      this.damage((impactSpeed - 20) * 0.7 * (1 + this.length / 100), game);
      game.fx.spark(pos.clone());
      game.audio.sfx('hit');
    }
  }

  // ground collision on the planet surface: hard landings hurt, gentle ones touch down
  groundContact(game) {
    const pos = this.pos;
    const clearance = Math.max(1.5, this.stats.radius * 0.28);
    const ground = game.surface.groundAt(pos.x, pos.z);
    if (pos.y - clearance >= ground) return;
    const impact = Math.max(0, -this.vel.y);
    pos.y = ground + clearance;
    if (impact > 14) {
      this.damage((impact - 14) * 2.2 * (1 + this.length / 120), game);
      game.fx.spark(pos.clone(), new THREE.Color(3, 2, 1));
      game.audio.sfx('hit');
    }
    if (this.vel.y < 0) this.vel.y = 0;
    this.vel.x *= 0.9; this.vel.z *= 0.9;
    if (this.vel.length() < 6 && !this.landed && this.alive) {
      this.landed = true;
      this.vel.set(0, 0, 0);
      // settle level on the ground, keeping the heading
      const fwd = this.forward(new THREE.Vector3()); fwd.y = 0;
      if (fwd.lengthSq() > 1e-4) { fwd.normalize(); this.mesh.lookAt(_v.copy(pos).sub(fwd)); }
      game.onTouchdown();
    }
  }

  updateBeam(dt, input, stats, game) {
    const wantFire = input.fire && !this.overheated;
    if (wantFire) {
      this.heat += 22 * dt;
      if (this.heat >= 100) { this.heat = 100; this.overheated = true; game.ui.toast('Beam emitters overheated!', 'warn'); }
    } else {
      this.heat = Math.max(0, this.heat - (this.overheated ? 22 : 34) * dt);
      if (this.overheated && this.heat < 35) this.overheated = false;
    }
    this.firing = wantFire;
    game.audio.setBeam(wantFire);
    if (!wantFire) { this.beams.forEach((b) => b.hide()); this.beamTarget = null; return; }

    // aim: all emitters converge on the point straight ahead of the ship
    const fwd = this.forward(new THREE.Vector3());
    const nose = this.nosePoint(new THREE.Vector3());
    const hit = this.onPlanet ? game.surface.raycast(nose, fwd, stats.beamRange) : game.combat.raycast(nose, fwd, stats.beamRange);
    const end = hit ? hit.point : nose.clone().addScaledVector(fwd, stats.beamRange);
    const pts = this.model.userData.gunPoints;
    const active = this.beams.filter((b) => b.active);
    active.forEach((b, i) => {
      const gp = pts[i % pts.length];
      const from = _v.copy(gp).applyQuaternion(this.quat).add(this.pos);
      b.set(from, end, 1, !!hit);
    });
    this.beamTarget = hit ? hit.obj : null;
    this.sparkT -= dt;
    if (hit) {
      if (hit.kind === 'raider') {
        game.combat.damageRaider(hit.obj, stats.beamDps * dt, game);
      } else if (hit.kind === 'crystal') {
        const c = hit.obj;
        const space = stats.cargo - this.cargo - this.cargoCrystals;
        const amt = Math.min(stats.mining * dt * 0.6, c.ore, space);
        if (amt > 0) {
          c.ore -= amt;
          this.cargoCrystals += amt;
          game.emit('crystals', amt);
          game.state.stats.crystalsMined += amt;
          if (c.ore <= 0.01) {
            c.depleted = true; c.respawn = 240; c.mesh.visible = false;
            game.fx.explosion(c.pos.clone(), 1.2, new THREE.Color(0.8, 2.2, 3));
          }
        }
      } else if (hit.kind === 'asteroid') {
        const a = hit.obj;
        const used = this.cargo + this.cargoCrystals;
        const space = stats.cargo - used;
        const amt = Math.min(stats.mining * dt, a.ore, space);
        if (amt > 0) {
          a.ore -= amt;
          if (a.kind === 'ice') {
            const cr = amt * stats.crystalYield;
            this.cargoCrystals += cr; this.cargo += amt - cr;
            game.emit('crystals', cr);
            game.state.stats.crystalsMined += cr;
          } else {
            this.cargo += amt;
            game.emit('mine', amt);
          }
          game.state.stats.mined += amt;
          if (a.ore <= 0.01) game.combat.depleteAsteroid(a);
        } else if (space <= 0.01 && !this._fullWarned) {
          this._fullWarned = true;
          game.ui.toast('Cargo hold full — dock at the starbase to unload.', 'warn');
          setTimeout(() => (this._fullWarned = false), 8000);
        }
      }
      if (this.sparkT <= 0) {
        this.sparkT = 0.12;
        game.fx.spark(hit.point, hit.kind === 'crystal' ? new THREE.Color(0.8, 2.2, 3) : hit.kind === 'asteroid' ? (hit.obj.kind === 'ice' ? new THREE.Color(1, 2.2, 3) : new THREE.Color(3, 1.5, 0.5)) : new THREE.Color(3, 2, 1));
      }
    }
  }
}
