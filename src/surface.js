// Planet surface of Kepler-442 b: a separate scene you enter through the atmosphere.
// Terrain heights live in one grid that is used both for the mesh and for collisions, so they always match.
import * as THREE from 'three';
import { createNoise3D, mulberry32 } from './noise.js';
import { GLSL_NOISE } from './world.js';
import { materials, makeGlowTexture } from './models.js';
import { chestModel } from './sectors.js';
import { rarityOf } from './data.js';

export const SURFACE_SIZE = 24000;        // metres across
export const ORBIT_ALTITUDE = 7000;       // climb above this to return to orbit
export const ZONE_RADIUS = 10500;         // edge of the survey zone
export const GRAVITY = 9.81;
const SUN = new THREE.Vector3(0.55, 0.62, 0.35).normalize();

const _v = new THREE.Vector3();

function padModel() {
  const M = materials();
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(44, 48, 6, 48), M.dark); base.position.y = -2; base.receiveShadow = true; base.castShadow = true; g.add(base);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(40, 40, 0.6, 48), M.hull); deck.position.y = 1.2; deck.receiveShadow = true; g.add(deck);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(34, 0.6, 6, 64), M.glowGreen); ring.rotation.x = Math.PI / 2; ring.position.y = 1.6; g.add(ring);
  const inner = new THREE.Mesh(new THREE.TorusGeometry(12, 0.5, 6, 48), M.glowCyan); inner.rotation.x = Math.PI / 2; inner.position.y = 1.6; g.add(inner);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const l = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 6), i % 2 ? M.glowWhite : M.glowGreen);
    l.position.set(Math.cos(a) * 42, 1.8, Math.sin(a) * 42); g.add(l);
  }
  // control tower and hangar
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(3, 4, 34, 16), M.hull); tower.position.set(58, 15, 0); tower.castShadow = true; g.add(tower);
  const cab = new THREE.Mesh(new THREE.CylinderGeometry(7, 5, 6, 16), M.windows); cab.position.set(58, 34, 0); cab.castShadow = true; g.add(cab);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.4, 10, 8), M.glowRed); beacon.position.set(58, 38.5, 0); g.add(beacon);
  const hangar = new THREE.Mesh(new THREE.CylinderGeometry(16, 16, 40, 24, 1, false, 0, Math.PI), M.hullLight);
  hangar.rotation.z = Math.PI / 2; hangar.position.set(-62, 0, 0); hangar.castShadow = true; hangar.receiveShadow = true; g.add(hangar);
  g.userData.beacon = beacon;
  return g;
}

function crystalCluster(rand, mat) {
  const g = new THREE.Group();
  const geo = new THREE.OctahedronGeometry(1, 0);
  const n = 5 + Math.floor(rand() * 6);
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(geo, mat);
    const h = 4 + rand() * 10;
    m.scale.set(1.2 + rand(), h, 1.2 + rand());
    m.position.set((rand() - 0.5) * 9, h * 0.6, (rand() - 0.5) * 9);
    m.rotation.set((rand() - 0.5) * 0.7, rand() * 6, (rand() - 0.5) * 0.7);
    m.castShadow = true;
    g.add(m);
  }
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(), color: new THREE.Color(0.4, 1.6, 2.2), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.6 }));
  glow.scale.setScalar(30); glow.position.y = 8; g.add(glow);
  return g;
}

export class Surface {
  constructor(renderer, quality = 'medium') {
    this.renderer = renderer;
    this.quality = quality;
    this.scene = new THREE.Scene();
    this.built = false;
    this.time = 0;
  }

  // Heavy work (terrain generation) happens the first time you land.
  build() {
    if (this.built) return;
    this.built = true;
    const scene = this.scene;
    const res = this.quality === 'low' ? 200 : this.quality === 'high' ? 448 : 336;
    this.res = res;
    this.generateHeights(res);
    this.buildSky();
    this.buildTerrain();
    this.buildOcean();
    this.buildClouds();

    // lighting: low sun for long shadows, sky fill, bright environment for metals
    const sun = new THREE.DirectionalLight(0xfff1dc, 3.0);
    sun.castShadow = this.quality !== 'low';
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -320; sc.right = 320; sc.top = 320; sc.bottom = -320; sc.near = 10; sc.far = 3000;
    sun.shadow.bias = -0.0005; sun.shadow.normalBias = 1.2;
    scene.add(sun, sun.target);
    this.sun = sun;
    scene.add(new THREE.HemisphereLight(0x9cc4ec, 0x4a3f2c, 0.9));
    scene.fog = new THREE.FogExp2(0xa8c6e2, 0.000055);

    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color(0x87aee0);
    const ground = new THREE.Mesh(new THREE.SphereGeometry(50, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x3a3a2c, side: THREE.BackSide }));
    envScene.add(ground);
    const pm = new THREE.PMREMGenerator(this.renderer);
    scene.environment = pm.fromScene(envScene, 0.04).texture;
    scene.environmentIntensity = 0.7;
    pm.dispose();

    // landing pads
    this.pads = this.padSpots.map((p, i) => {
      const m = padModel();
      m.position.set(p.x, p.h, p.z);
      scene.add(m);
      return { mesh: m, name: ['Pad Alpha — Coastal Station', 'Pad Bravo — Highland Survey', 'Pad Charlie — Valley Camp'][i], pos: new THREE.Vector3(p.x, p.h + 1.5, p.z) };
    });

    // crystal deposits on the slopes
    const rand = mulberry32(5150);
    const crystalMat = new THREE.MeshStandardMaterial({ color: 0x9ff3ff, emissive: new THREE.Color(0.1, 0.7, 1.0), emissiveIntensity: 0.9, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.92 });
    this.crystals = [];
    let tries = 0;
    while (this.crystals.length < 34 && tries++ < 2000) {
      const x = (rand() - 0.5) * SURFACE_SIZE * 0.8, z = (rand() - 0.5) * SURFACE_SIZE * 0.8;
      const h = this.heightAt(x, z);
      if (h < 60 || h > 1300) continue;
      const g = crystalCluster(rand, crystalMat);
      g.position.set(x, h - 1, z);
      scene.add(g);
      this.crystals.push({ mesh: g, pos: new THREE.Vector3(x, h + 6, z), radius: 12, ore: 60, maxOre: 60, kind: 'crystal', respawn: 0, depleted: false });
    }

    // supply chests near each pad, plus a rare one in the mountains
    this.chests = [];
    const chestSpots = [[this.padSpots[0], 'rare', 160], [this.padSpots[1], 'epic', 180], [this.padSpots[2], 'rare', 150]];
    for (const [p, tier, off] of chestSpots) {
      const a = rand() * Math.PI * 2;
      const x = p.x + Math.cos(a) * off, z = p.z + Math.sin(a) * off;
      const c = chestModel(tier);
      c.scale.setScalar(1.6);
      c.position.set(x, Math.max(this.heightAt(x, z), 1) + 4, z);
      scene.add(c);
      this.chests.push({ mesh: c, tier, rarity: rarityOf(tier), respawn: 0, spin: 0.4 + rand() * 0.3 });
    }
  }

  // ---------------------------------------------------------------- terrain data
  generateHeights(res) {
    const n3 = createNoise3D(442);
    const N = res + 1;
    const H = new Float32Array(N * N);
    const half = SURFACE_SIZE / 2;
    const fbm = (x, z, oct, f) => { let a = 1, s = 0, norm = 0; for (let i = 0; i < oct; i++) { s += a * n3(x * f, 0.37 * i, z * f); norm += a; a *= 0.5; f *= 2.03; } return s / norm; };
    const ridged = (x, z, oct, f) => { let a = 1, s = 0, norm = 0; for (let i = 0; i < oct; i++) { s += a * (1 - Math.abs(n3(x * f, 11.3 + i, z * f))); norm += a; a *= 0.5; f *= 2.1; } return s / norm; };
    // three pads on flat-ish ground: coast, highlands, valley
    this.padSpots = [{ x: -1800, z: 2600 }, { x: 3300, z: -2400 }, { x: 400, z: -300 }];
    for (let j = 0; j < N; j++) {
      for (let i = 0; i < N; i++) {
        const x = (i / res) * SURFACE_SIZE - half, z = (j / res) * SURFACE_SIZE - half;
        // continent shape: ocean to the south-west, land rising to mountains in the north-east
        const cont = fbm(x, z, 3, 0.00009) * 0.8 + (x * 0.6 - z * 0.4) / SURFACE_SIZE * 1.6 + 0.25;
        let h = cont * 520;
        const land = THREE.MathUtils.smoothstep(cont, 0.05, 0.6);
        h += ridged(x, z, 5, 0.00026) ** 1.7 * 1250 * land;
        h += fbm(x, z, 5, 0.0011) * 90 * (0.4 + land);
        H[j * N + i] = h;
      }
    }
    this.H = H; this.N = N;
    // flatten the ground around each pad
    for (const p of this.padSpots) {
      p.h = Math.max(25, this.rawHeight(p.x, p.z));
      const r = 260;
      const i0 = Math.floor(((p.x - r + half) / SURFACE_SIZE) * res), i1 = Math.ceil(((p.x + r + half) / SURFACE_SIZE) * res);
      const j0 = Math.floor(((p.z - r + half) / SURFACE_SIZE) * res), j1 = Math.ceil(((p.z + r + half) / SURFACE_SIZE) * res);
      for (let j = Math.max(0, j0); j <= Math.min(res, j1); j++) for (let i = Math.max(0, i0); i <= Math.min(res, i1); i++) {
        const x = (i / res) * SURFACE_SIZE - half, z = (j / res) * SURFACE_SIZE - half;
        const d = Math.hypot(x - p.x, z - p.z);
        const k = 1 - THREE.MathUtils.smoothstep(d, 70, r);
        H[j * N + i] = THREE.MathUtils.lerp(H[j * N + i], p.h - 3, k);
      }
    }
  }

  rawHeight(x, z) {
    const res = this.res, N = this.N, half = SURFACE_SIZE / 2;
    const fx = THREE.MathUtils.clamp(((x + half) / SURFACE_SIZE) * res, 0, res - 0.001);
    const fz = THREE.MathUtils.clamp(((z + half) / SURFACE_SIZE) * res, 0, res - 0.001);
    const i = Math.floor(fx), j = Math.floor(fz), tx = fx - i, tz = fz - j;
    const H = this.H;
    const a = H[j * N + i], b = H[j * N + i + 1], c = H[(j + 1) * N + i], d = H[(j + 1) * N + i + 1];
    // same triangle split as the mesh (PlaneGeometry diagonal), so physics matches the visible ground
    if (tx + tz < 1) return a + (b - a) * tx + (c - a) * tz;
    return d + (c - d) * (1 - tx) + (b - d) * (1 - tz);
  }

  heightAt(x, z) { return this.rawHeight(x, z); }
  groundAt(x, z) { return Math.max(0, this.rawHeight(x, z)); } // the sea surface is at 0

  // ---------------------------------------------------------------- visuals
  buildTerrain() {
    const res = this.res, N = this.N;
    const geo = new THREE.PlaneGeometry(SURFACE_SIZE, SURFACE_SIZE, res, res);
    geo.rotateX(-Math.PI / 2);
    const pos = geo.attributes.position;
    // after rotateX(-90°), PlaneGeometry row iy sits at z = -half + iy*cell: the same layout as the height grid
    for (let v = 0; v < pos.count; v++) pos.setY(v, this.H[v]);
    geo.computeVertexNormals();
    const nor = geo.attributes.normal;
    const col = new Float32Array(pos.count * 3);
    const c = new THREE.Color();
    const sand = new THREE.Color(0.62, 0.56, 0.42), grass = new THREE.Color(0.2, 0.3, 0.12), forest = new THREE.Color(0.09, 0.17, 0.07);
    const rock = new THREE.Color(0.32, 0.29, 0.26), snow = new THREE.Color(0.93, 0.95, 1.0), seabed = new THREE.Color(0.3, 0.33, 0.3);
    const n3 = createNoise3D(7);
    for (let v = 0; v < pos.count; v++) {
      const h = pos.getY(v), slope = 1 - nor.getY(v);
      const x = pos.getX(v), z = pos.getZ(v);
      const vary = n3(x * 0.004, 1, z * 0.004) * 0.5 + 0.5;
      if (h < -2) c.copy(seabed);
      else if (h < 14) c.copy(sand);
      else c.copy(grass).lerp(forest, THREE.MathUtils.smoothstep(vary, 0.35, 0.7) * (1 - THREE.MathUtils.smoothstep(h, 300, 700)));
      c.lerp(rock, THREE.MathUtils.smoothstep(slope, 0.18, 0.42) + THREE.MathUtils.smoothstep(h, 750, 1050) * 0.8);
      c.lerp(snow, THREE.MathUtils.smoothstep(h + vary * 120, 1150, 1350) * (1 - THREE.MathUtils.smoothstep(slope, 0.45, 0.7)));
      c.multiplyScalar(0.85 + vary * 0.3);
      col[v * 3] = c.r; col[v * 3 + 1] = c.g; col[v * 3 + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    // fine detail texture so the ground doesn't look flat up close
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const g2 = cv.getContext('2d');
    const img = g2.createImageData(256, 256);
    const n2 = createNoise3D(3);
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      const a = (x / 256) * Math.PI * 2, b = (y / 256) * Math.PI * 2;
      // sample on a torus so the texture tiles seamlessly
      const v = n2(Math.cos(a) * 3, Math.sin(a) * 3 + Math.cos(b) * 3, Math.sin(b) * 3) * 0.5 + n2(Math.cos(a) * 9, Math.sin(a) * 9 + Math.cos(b) * 9, Math.sin(b) * 9) * 0.25;
      const k = 200 + v * 55;
      const o = (y * 256 + x) * 4; img.data[o] = img.data[o + 1] = img.data[o + 2] = k; img.data[o + 3] = 255;
    }
    g2.putImageData(img, 0, 0);
    const detail = new THREE.CanvasTexture(cv);
    detail.wrapS = detail.wrapT = THREE.RepeatWrapping;
    detail.repeat.set(SURFACE_SIZE / 60, SURFACE_SIZE / 60);
    detail.colorSpace = THREE.SRGBColorSpace;
    detail.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: detail, roughness: 0.95, metalness: 0.0 });
    const terrain = new THREE.Mesh(geo, mat);
    terrain.receiveShadow = true;
    this.scene.add(terrain);
    this.terrain = terrain;
  }

  buildSky() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uSun: { value: SUN } },
      vertexShader: 'varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uSun; varying vec3 vDir;
        void main(){
          vec3 d = normalize(vDir);
          float h = max(d.y, 0.0);
          vec3 zenith = vec3(0.12, 0.32, 0.68), horizon = vec3(0.66, 0.78, 0.9);
          vec3 col = mix(horizon, zenith, pow(h, 0.45));
          float s = max(dot(d, uSun), 0.0);
          col += vec3(1.0, 0.85, 0.6) * pow(s, 8.0) * 0.35;      // sun haze
          col += vec3(1.0, 0.95, 0.85) * pow(s, 900.0) * 18.0;   // sun disc
          col = mix(col, vec3(0.42, 0.45, 0.42), smoothstep(0.0, -0.25, d.y)); // below horizon
          gl_FragColor = vec4(col, 1.0);
        }`,
      side: THREE.BackSide, depthWrite: false, fog: false,
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(60000, 32, 16), mat);
    sky.renderOrder = -10;
    sky.frustumCulled = false;
    this.scene.add(sky);
    this.sky = sky;
  }

  buildOcean() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSun: { value: SUN }, fogColor: { value: new THREE.Color(0xa8c6e2) }, fogDensity: { value: 0.000055 } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uTime; uniform vec3 uSun; uniform vec3 fogColor; uniform float fogDensity; varying vec3 vW;
        ${GLSL_NOISE}
        void main(){
          vec2 p = vW.xz * 0.02;
          float e = 0.6;
          float n1 = snoise(vec3(p, uTime * 0.25)), n2 = snoise(vec3(p * 3.1, uTime * 0.4));
          vec3 N = normalize(vec3((n1 * 0.6 + n2 * 0.3) * 0.18, 1.0, (snoise(vec3(p + 7.0, uTime * 0.25)) * 0.6 + n2 * 0.3) * 0.18));
          vec3 V = normalize(cameraPosition - vW);
          float fres = pow(1.0 - max(dot(N, V), 0.0), 4.0);
          vec3 deep = vec3(0.02, 0.12, 0.2), sky = vec3(0.55, 0.7, 0.85);
          vec3 col = mix(deep, sky, fres * 0.85 + 0.05);
          vec3 H = normalize(uSun + V);
          col += vec3(1.0, 0.92, 0.8) * pow(max(dot(N, H), 0.0), 220.0) * 3.0;
          float dist = length(cameraPosition - vW);
          float f = 1.0 - exp(-pow(fogDensity * dist, 2.0));
          gl_FragColor = vec4(mix(col, fogColor, f), 1.0);
        }`,
    });
    const ocean = new THREE.Mesh(new THREE.PlaneGeometry(80000, 80000, 1, 1), mat);
    ocean.rotation.x = -Math.PI / 2;
    ocean.position.y = 0;
    this.scene.add(ocean);
    this.ocean = ocean;
  }

  buildClouds() {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uSun: { value: SUN } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `uniform float uTime; varying vec3 vW;
        ${GLSL_NOISE}
        void main(){
          vec2 p = vW.xz * 0.00022 + vec2(uTime * 0.002, uTime * 0.001);
          float c = fbm(vec3(p, 1.3), 5) * 0.5 + 0.5;
          float a = smoothstep(0.52, 0.78, c);
          float dist = length(cameraPosition.xz - vW.xz);
          a *= 1.0 - smoothstep(16000.0, 30000.0, dist);
          vec3 col = mix(vec3(0.75, 0.8, 0.88), vec3(1.0), smoothstep(0.55, 0.9, c));
          gl_FragColor = vec4(col, a * 0.85);
        }`,
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
    });
    const clouds = new THREE.Mesh(new THREE.PlaneGeometry(70000, 70000, 1, 1), mat);
    clouds.rotation.x = -Math.PI / 2;
    clouds.position.y = 2400;
    clouds.renderOrder = 5;
    this.scene.add(clouds);
    this.clouds = clouds;
  }

  // ---------------------------------------------------------------- gameplay
  spawnPoint() {
    // arrive high above Pad Charlie, heading for it
    const p = this.padSpots[2];
    return { pos: new THREE.Vector3(p.x - 2600, 3600, p.z + 2600), look: new THREE.Vector3(p.x, p.h, p.z) };
  }

  update(dt, focus) {
    this.time += dt;
    this.ocean.material.uniforms.uTime.value = this.time;
    this.clouds.material.uniforms.uTime.value = this.time;
    this.sky.position.copy(focus);
    // shadows follow the player
    this.sun.target.position.copy(focus);
    this.sun.position.copy(focus).addScaledVector(SUN, 1500);
    for (const p of this.pads) p.mesh.userData.beacon.visible = Math.sin(this.time * 3) > 0.3;
    for (const c of this.chests) {
      if (c.respawn > 0) { c.respawn -= dt; if (c.respawn <= 0) c.mesh.visible = true; continue; }
      c.mesh.rotation.y += dt * c.spin;
    }
    for (const c of this.crystals) {
      if (c.depleted) { c.respawn -= dt; if (c.respawn <= 0) { c.depleted = false; c.ore = c.maxOre; c.mesh.visible = true; } continue; }
      c.mesh.scale.setScalar(0.6 + 0.4 * (c.ore / c.maxOre));
    }
  }

  raycast(origin, dir, maxT) {
    let best = null, bestT = maxT;
    for (const c of this.crystals) {
      if (c.depleted) continue;
      const oc = _v.subVectors(origin, c.pos);
      const b = oc.dot(dir), cc = oc.lengthSq() - c.radius * c.radius, disc = b * b - cc;
      if (disc < 0) continue;
      const t = -b - Math.sqrt(disc);
      if (t > 0 && t < bestT) { bestT = t; best = { kind: 'crystal', obj: c }; }
    }
    // the ground stops the beam: march along the ray
    for (let t = 5; t < bestT; t += 12) {
      const x = origin.x + dir.x * t, y = origin.y + dir.y * t, z = origin.z + dir.z * t;
      if (y < this.groundAt(x, z)) { bestT = t; best = { kind: 'ground', obj: null }; break; }
    }
    if (!best) return null;
    best.point = origin.clone().addScaledVector(dir, bestT);
    return best;
  }

  nearestChest(pos, maxDist) {
    let best = null, bd = maxDist;
    for (const c of this.chests) {
      if (!c.mesh.visible) continue;
      const d = c.mesh.position.distanceTo(pos);
      if (d < bd) { bd = d; best = c; }
    }
    return best ? { chest: best, dist: bd } : null;
  }

  takeChest(c) { c.mesh.visible = false; c.respawn = 420; }

  padAt(pos, radius = 46) {
    for (const p of this.pads) if (Math.hypot(pos.x - p.pos.x, pos.z - p.pos.z) < radius && Math.abs(pos.y - p.pos.y) < 40) return p;
    return null;
  }

  markerTargets() {
    const out = this.pads.map((p, i) => ({ key: 'pad' + i, pos: p.pos, label: p.name.split(' — ')[0], cls: 'site' }));
    for (const [i, c] of this.chests.entries()) if (c.mesh.visible) out.push({ key: 'schest' + i, pos: c.mesh.position, label: `${c.rarity.name} chest`, cls: 'chest', color: c.rarity.color });
    return out;
  }
}
