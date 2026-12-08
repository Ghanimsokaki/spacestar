import * as THREE from 'three';
import { buildStationCore, berthMarker, MODULE_BUILDERS, ARM_DIRS, BERTH_DISTS, optimizeModule } from './models.js';
import { SUN_DIR } from './world.js';
import { createShieldBubble } from './fx.js';

const _v = new THREE.Vector3();
const _m = new THREE.Matrix4();

export const DOCK_POINT = new THREE.Vector3(0, -72, 0);
export const SHIELD_RADIUS = 180;

export class Station {
  constructor(scene) {
    this.scene = scene;
    const core = buildStationCore();
    this.root = core.root;
    this.ring = core.ring;
    this.beacon = core.beacon;
    this.navLights = core.navLights;
    scene.add(this.root);

    this.berths = [];
    for (let a = 0; a < 4; a++) {
      for (let b = 0; b < 3; b++) {
        const anchor = new THREE.Group();
        anchor.rotation.y = ARM_DIRS[a];
        const holder = new THREE.Group();
        holder.position.x = BERTH_DISTS[b];
        anchor.add(holder);
        this.root.add(anchor);
        const marker = berthMarker();
        holder.add(marker);
        const pick = new THREE.Mesh(new THREE.SphereGeometry(16, 8, 6), new THREE.MeshBasicMaterial({ visible: false }));
        pick.userData.slot = this.berths.length;
        holder.add(pick);
        this.berths.push({ anchor, holder, marker, pick, module: null, type: null, level: 0 });
      }
    }
    this.selected = -1;

    // selection highlight
    this.selector = new THREE.Mesh(
      new THREE.TorusGeometry(19, 0.35, 8, 64),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.5, 1.8, 0.5), toneMapped: false, transparent: true, opacity: 0.9 })
    );
    this.selector.rotation.x = Math.PI / 2;
    this.selector.visible = false;
    scene.add(this.selector);

    this.shield = createShieldBubble(SHIELD_RADIUS);
    this.shield.mesh.position.y = 10;
    scene.add(this.shield.mesh);

    // collision proxies (world space, station doesn't move)
    this.colliders = [
      { p: new THREE.Vector3(0, 0, 0), r: 22 },
      { p: new THREE.Vector3(0, 66, 0), r: 36 },
      { p: new THREE.Vector3(0, 30, 0), r: 20 },
      { p: new THREE.Vector3(0, -40, 0), r: 14 },
    ];
    for (let a = 0; a < 4; a++) {
      const dx = Math.cos(-ARM_DIRS[a]), dz = Math.sin(-ARM_DIRS[a]);
      for (let d = 20; d <= 138; d += 12) this.colliders.push({ p: new THREE.Vector3(dx * d, 0, dz * d), r: 6, arm: true });
      BERTH_DISTS.forEach((d, b) => this.colliders.push({ p: new THREE.Vector3(dx * d, 0, dz * d), r: 15, slot: a * 3 + b }));
    }
    // habitat ring collision handled analytically
  }

  pickables() { return this.berths.map((b) => b.pick); }

  berthWorldPos(i, target = new THREE.Vector3()) {
    return this.berths[i].holder.getWorldPosition(target);
  }

  setSlot(i, slot) {
    const b = this.berths[i];
    if (b.module) { b.holder.remove(b.module); b.module = null; }
    b.type = slot ? slot.type : null;
    b.level = slot ? slot.level : 0;
    b.marker.visible = !slot;
    if (slot) {
      const m = optimizeModule(MODULE_BUILDERS[slot.type]());
      const s = 1 + (slot.level - 1) * 0.12;
      m.scale.setScalar(s);
      m.userData.buildT = 0;
      b.holder.add(m);
      b.module = m;
    }
  }

  syncFromState(state) {
    state.slots.forEach((s, i) => {
      const b = this.berths[i];
      if ((s?.type || null) !== b.type || (s?.level || 0) !== b.level) this.setSlot(i, s);
    });
  }

  select(i) {
    this.selected = i;
    if (i < 0) { this.selector.visible = false; return; }
    this.selector.visible = true;
  }

  turrets() {
    return this.berths.filter((b) => b.type === 'turret');
  }

  update(dt, t, eff) {
    this.ring.rotation.y += dt * 0.12; // ~ 1 rpm style spin
    const on = Math.sin(t * 3) > 0.7;
    this.beacon.material.color.setRGB(on ? 5 : 0.1, on ? 0.3 : 0.01, on ? 0.2 : 0.01);
    this.navLights.forEach((n, i) => { n.visible = Math.sin(t * 2.2 + i * 0.6) > 0.2; });

    for (const b of this.berths) {
      if (b.marker.visible) {
        b.marker.userData.ring.material.opacity = 0.45 + 0.35 * Math.sin(t * 2.5);
      }
      const m = b.module;
      if (!m) continue;
      if (m.userData.buildT !== undefined && m.userData.buildT < 1) {
        m.userData.buildT = Math.min(1, m.userData.buildT + dt * 1.5);
        const k = 1 - Math.pow(1 - m.userData.buildT, 3);
        const s = (1 + (b.level - 1) * 0.12) * (0.2 + 0.8 * k);
        m.scale.setScalar(s);
      }
      if (m.userData.tracker) {
        // rotate wings about the mast (local Y) so their normal faces the sun
        b.holder.updateMatrixWorld();
        _m.copy(b.holder.matrixWorld).invert();
        const local = _v.copy(SUN_DIR).transformDirection(_m);
        const target = Math.atan2(-local.z, local.x);
        m.userData.tracker.rotation.y += angleDiff(target, m.userData.tracker.rotation.y) * Math.min(1, dt * 0.5);
      }
      if (m.userData.pulse) {
        // underpowered modules flicker
        const flicker = eff < 0.99 && Math.random() > eff;
        for (const r of m.userData.pulse) {
          r.visible = !flicker;
          r.scale.setScalar(1 + 0.03 * Math.sin(t * 4 + b.anchor.rotation.y));
        }
      }
      if (m.userData.spin) m.userData.spin.forEach((r, i) => (r.rotation.z += dt * (i % 2 ? -1 : 1) * 1.5));
      if (m.userData.spinY) m.userData.spinY.rotation.y += dt * 0.3;
      if (m.userData.weld) m.userData.weld.forEach((w) => (w.visible = Math.random() < 0.5));
    }
    if (this.selected >= 0) {
      this.berthWorldPos(this.selected, this.selector.position);
      this.selector.position.y += 0.5;
      this.selector.scale.setScalar(1 + 0.05 * Math.sin(t * 5));
    }
    // shield shimmer decay
    const u = this.shield.uniforms;
    u.uHitT.value += dt;
  }

  // Aim a turret at a world point; returns muzzle position.
  aimTurret(b, worldTarget, dt) {
    const head = b.module.userData.head, pitch = b.module.userData.pitch;
    b.holder.updateMatrixWorld();
    const local = head.parent.worldToLocal(worldTarget.clone());
    local.sub(head.position);
    const yaw = Math.atan2(-local.x, -local.z);
    const flat = Math.hypot(local.x, local.z);
    const pit = Math.atan2(local.y, flat);
    head.rotation.y += angleDiff(yaw, head.rotation.y) * Math.min(1, dt * 6);
    pitch.rotation.x += (pit - pitch.rotation.x) * Math.min(1, dt * 6);
    const muzzle = new THREE.Vector3(0, 0, -17);
    pitch.updateMatrixWorld();
    return pitch.localToWorld(muzzle);
  }

  collide(pos, radius) {
    // returns push-out vector or null
    let push = null;
    for (const c of this.colliders) {
      if (c.slot !== undefined && !this.berths[c.slot].module) continue;
      const d = pos.distanceTo(c.p);
      const min = c.r + radius;
      if (d < min) {
        const n = _v.subVectors(pos, c.p);
        if (n.lengthSq() < 1e-6) n.set(0, 1, 0);
        n.normalize().multiplyScalar(min - d);
        push = push ? push.add(n) : n.clone();
      }
    }
    // habitat ring torus (R=52, r=5 at y=30)
    const ry = pos.y - 30;
    const rr = Math.hypot(pos.x, pos.z);
    const dq = Math.hypot(rr - 52, ry);
    if (dq < 6 + radius && rr > 1) {
      const nx = (pos.x / rr) * (rr - 52), nz = (pos.z / rr) * (rr - 52);
      const n = new THREE.Vector3(nx, ry, nz).normalize().multiplyScalar(6 + radius - dq);
      push = push ? push.add(n) : n;
    }
    return push;
  }

}

export function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}
