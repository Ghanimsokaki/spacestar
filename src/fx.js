import * as THREE from 'three';
import { makeGlowTexture } from './models.js';

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const Z = new THREE.Vector3(0, 0, 1);

export class Beam {
  constructor(scene, color, width = 1) {
    this.group = new THREE.Group();
    const geo = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
    geo.rotateX(Math.PI / 2); geo.translate(0, 0, 0.5);
    this.core = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 3.5), toneMapped: false, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.glow = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: color.clone().multiplyScalar(1.2), toneMapped: false, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.width = width;
    this.group.add(this.core, this.glow);
    this.impact = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(), color: color.clone().multiplyScalar(2.5), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
    this.group.add(this.impact);
    this.group.visible = false;
    scene.add(this.group);
    this.group.frustumCulled = false;
    this.core.frustumCulled = false; this.glow.frustumCulled = false;
  }
  set(from, to, intensity = 1, showImpact = true) {
    const len = _v.subVectors(to, from).length();
    if (len < 0.01) { this.group.visible = false; return; }
    this.group.visible = true;
    this.group.position.copy(from);
    _q.setFromUnitVectors(Z, _v.normalize());
    this.group.quaternion.copy(_q);
    const flick = 0.85 + Math.random() * 0.3;
    this.core.scale.set(0.18 * this.width * flick, 0.18 * this.width * flick, len);
    this.glow.scale.set(0.9 * this.width * flick, 0.9 * this.width * flick, len);
    this.core.material.opacity = intensity; this.glow.material.opacity = 0.35 * intensity;
    this.impact.visible = showImpact;
    this.impact.position.set(0, 0, len);
    this.impact.scale.setScalar((5 + Math.random() * 3) * this.width);
  }
  hide() { this.group.visible = false; }
}

export class FX {
  constructor(scene) {
    this.scene = scene;
    this.explosions = [];
    this.transientBeams = [];
    this.beamPool = [];
    this.lights = [];
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight(0xffaa55, 0, 300, 1.6);
      scene.add(l); this.lights.push({ light: l, t: 0, max: 0 });
    }
    this.glowTex = makeGlowTexture();
    this.sparkGeoCache = null;
  }

  flashLight(pos, intensity, color = 0xffaa55) {
    let best = this.lights[0];
    for (const l of this.lights) if (l.t <= best.t) best = l;
    best.light.position.copy(pos); best.light.color.set(color); best.max = intensity; best.t = 1;
  }

  explosion(pos, scale = 1, color = new THREE.Color(3, 1.6, 0.6), withLight = true) {
    const N = Math.floor(70 * Math.min(2.5, scale));
    const positions = new Float32Array(N * 3);
    const vel = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      _v.set(Math.random() * 2 - 1, Math.random() * 2 - 1, Math.random() * 2 - 1).normalize().multiplyScalar((10 + Math.random() * 45) * scale);
      vel[i * 3] = _v.x; vel[i * 3 + 1] = _v.y; vel[i * 3 + 2] = _v.z;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({ map: this.glowTex, color, size: 3.2 * scale, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false, sizeAttenuation: true });
    const pts = new THREE.Points(geo, mat);
    pts.position.copy(pos); pts.frustumCulled = false;
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: new THREE.Color(5, 3.5, 2), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
    flash.position.copy(pos);
    const smoke = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowTex, color: new THREE.Color(0.25, 0.2, 0.18), depthWrite: false, transparent: true, opacity: 0.5 }));
    smoke.position.copy(pos);
    this.scene.add(pts, flash, smoke);
    this.explosions.push({ pts, vel, flash, smoke, age: 0, life: 1.6 + scale * 0.3, scale });
    if (withLight) this.flashLight(pos, 40 * scale);
  }

  spark(pos, color = new THREE.Color(3, 2, 1)) {
    this.explosion(pos, 0.15, color.clone().multiplyScalar(0.6), false);
  }

  zap(from, to, color, width = 0.8, life = 0.14) {
    let b = this.beamPool.pop();
    if (!b) b = new Beam(this.scene, color, width);
    b.glow.material.color.copy(color).multiplyScalar(1.2);
    b.impact.material.color.copy(color).multiplyScalar(2.5);
    b.width = width;
    b.from = from.clone(); b.to = to.clone();
    b.set(b.from, b.to);
    this.transientBeams.push({ b, age: 0, life });
  }

  update(dt) {
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const e = this.explosions[i];
      e.age += dt;
      const k = e.age / e.life;
      const pos = e.pts.geometry.attributes.position;
      const drag = Math.exp(-dt * 1.2);
      for (let j = 0; j < pos.count; j++) {
        e.vel[j * 3] *= drag; e.vel[j * 3 + 1] *= drag; e.vel[j * 3 + 2] *= drag;
        pos.array[j * 3] += e.vel[j * 3] * dt; pos.array[j * 3 + 1] += e.vel[j * 3 + 1] * dt; pos.array[j * 3 + 2] += e.vel[j * 3 + 2] * dt;
      }
      pos.needsUpdate = true;
      e.pts.material.opacity = Math.max(0, 1 - k);
      const fk = Math.min(1, e.age / 0.35);
      e.flash.scale.setScalar(e.scale * (10 + fk * 30));
      e.flash.material.opacity = Math.max(0, 1 - fk);
      e.smoke.scale.setScalar(e.scale * (8 + k * 45));
      e.smoke.material.opacity = 0.45 * Math.max(0, 1 - k);
      if (k >= 1) {
        this.scene.remove(e.pts, e.flash, e.smoke);
        e.pts.geometry.dispose(); e.pts.material.dispose(); e.flash.material.dispose(); e.smoke.material.dispose();
        this.explosions.splice(i, 1);
      }
    }
    for (let i = this.transientBeams.length - 1; i >= 0; i--) {
      const t = this.transientBeams[i];
      t.age += dt;
      const k = 1 - t.age / t.life;
      if (k <= 0) { t.b.hide(); this.beamPool.push(t.b); this.transientBeams.splice(i, 1); continue; }
      t.b.set(t.b.from, t.b.to, k);
    }
    for (const l of this.lights) {
      if (l.t > 0) { l.t = Math.max(0, l.t - dt * 2.2); l.light.intensity = l.max * l.t * l.t * 400; }
      else l.light.intensity = 0;
    }
  }
}

export function createShieldBubble(radius) {
  const uniforms = {
    uHit: { value: new THREE.Vector3(1, 0, 0) },
    uHitT: { value: 10 },
    uAlpha: { value: 0 },
    uColor: { value: new THREE.Color(0.35, 0.7, 1.6) },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vWP; varying vec3 vLocal;
      void main(){ vN = normalize(mat3(modelMatrix)*normal); vLocal = normalize(position);
        vec4 wp = modelMatrix*vec4(position,1.0); vWP = wp.xyz; gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uHit; uniform float uHitT; uniform float uAlpha; uniform vec3 uColor;
      varying vec3 vN; varying vec3 vWP; varying vec3 vLocal;
      void main(){
        vec3 V = normalize(cameraPosition - vWP);
        float fres = pow(1.0 - abs(dot(vN, V)), 3.0);
        float d = acos(clamp(dot(vLocal, normalize(uHit)), -1.0, 1.0));
        float ring = smoothstep(0.12, 0.0, abs(d - uHitT*1.4)) * exp(-uHitT*2.5);
        float spot = exp(-d*d*30.0) * exp(-uHitT*4.0);
        float hex = 0.5 + 0.5*sin(vLocal.x*80.0)*sin(vLocal.y*80.0)*sin(vLocal.z*80.0);
        float a = fres*0.25*uAlpha + (ring*0.9 + spot*1.5)*(0.6+0.4*hex);
        gl_FragColor = vec4(uColor * a, a);
      }`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 64, 48), mat);
  m.renderOrder = 5;
  return { mesh: m, uniforms, hit(localDir) { uniforms.uHit.value.copy(localDir).normalize(); uniforms.uHitT.value = 0; } };
}

// Star streaks around the camera while charging and travelling at warp.
export class WarpFx {
  constructor(scene, camera) {
    this.camera = camera;
    const N = 260;
    this.N = N;
    this.seeds = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const a = Math.random() * Math.PI * 2, r = 6 + Math.random() * 60;
      this.seeds[i * 3] = Math.cos(a) * r; this.seeds[i * 3 + 1] = Math.sin(a) * r; this.seeds[i * 3 + 2] = Math.random();
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 6), 3));
    const col = new Float32Array(N * 6);
    for (let i = 0; i < N; i++) { col.set([0, 0, 0], i * 6); col.set([0.7, 0.85, 1.4], i * 6 + 3); }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    this.lines.frustumCulled = false;
    this.lines.visible = false;
    scene.add(this.lines);
    this.intensity = 0;
    this.dir = new THREE.Vector3(0, 0, -1);
    this.phase = 0;
  }
  set(intensity, dir) { this.intensity = intensity; if (dir) this.dir.copy(dir).normalize(); }
  setTint(r, g, b) {
    const c = this.lines.geometry.attributes.color;
    for (let i = 0; i < this.N; i++) c.setXYZ(i * 2 + 1, r, g, b);
    c.needsUpdate = true;
  }
  update(dt) {
    const k = this.intensity;
    this.lines.visible = k > 0.01;
    if (!this.lines.visible) return;
    this.phase += dt * (0.4 + k * 3);
    const pos = this.lines.geometry.attributes.position;
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, -1), this.dir);
    const cam = this.camera.position;
    const len = 4 + k * 140;
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    for (let i = 0; i < this.N; i++) {
      const sx = this.seeds[i * 3], sy = this.seeds[i * 3 + 1];
      const z = -(((this.seeds[i * 3 + 2] + this.phase) % 1) * 400 - 80);
      v.set(sx, sy, z).applyQuaternion(q).add(cam);
      w.set(sx, sy, z + len).applyQuaternion(q).add(cam);
      pos.setXYZ(i * 2, v.x, v.y, v.z);
      pos.setXYZ(i * 2 + 1, w.x, w.y, w.z);
    }
    pos.needsUpdate = true;
    this.lines.material.opacity = Math.min(1, k * 1.4);
  }
}
