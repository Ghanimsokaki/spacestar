import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32, createNoise3D } from './noise.js';

// ---------- Procedural textures ----------

function canvasTex(w, h, draw, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function hullPanels(seed, base, variance) {
  return (g, w, h) => {
    const r = mulberry32(seed);
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    // panels
    const draw = (x, y, pw, ph, depth) => {
      if (depth > 0 && pw > 40 && ph > 40 && r() < 0.8) {
        if (r() < 0.5) { const s = Math.floor(pw * (0.3 + r() * 0.4)); draw(x, y, s, ph, depth - 1); draw(x + s, y, pw - s, ph, depth - 1); }
        else { const s = Math.floor(ph * (0.3 + r() * 0.4)); draw(x, y, pw, s, depth - 1); draw(x, y + s, pw, ph - s, depth - 1); }
        return;
      }
      const v = (r() - 0.5) * variance;
      g.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v)})`;
      g.fillRect(x, y, pw, ph);
      g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 2;
      g.strokeRect(x + 1, y + 1, pw - 2, ph - 2);
      g.strokeStyle = 'rgba(255,255,255,0.06)'; g.lineWidth = 1;
      g.strokeRect(x + 3, y + 3, pw - 6, ph - 6);
      if (r() < 0.25) { // small greebles / vents
        g.fillStyle = 'rgba(0,0,0,0.25)';
        const n = 3 + Math.floor(r() * 5);
        for (let i = 0; i < n; i++) g.fillRect(x + 8 + i * 7, y + 8, 4, Math.min(ph - 16, 24));
      }
    };
    draw(0, 0, w, h, 6);
  };
}

let _mats = null;
export function materials() {
  if (_mats) return _mats;
  const hullTex = canvasTex(1024, 1024, hullPanels(7, '#b9bec6', 0.16));
  const hullRough = canvasTex(512, 512, hullPanels(9, '#7a7a7a', 0.35), false);
  const darkTex = canvasTex(512, 512, hullPanels(3, '#3a3f47', 0.2));
  const solarTex = canvasTex(512, 512, (g, w, h) => {
    g.fillStyle = '#0a1430'; g.fillRect(0, 0, w, h);
    const cs = 32;
    for (let y = 0; y < h; y += cs) for (let x = 0; x < w; x += cs) {
      const grad = g.createLinearGradient(x, y, x + cs, y + cs);
      grad.addColorStop(0, '#1b3a78'); grad.addColorStop(1, '#0c1d46');
      g.fillStyle = grad; g.fillRect(x + 1, y + 1, cs - 2, cs - 2);
      g.strokeStyle = 'rgba(160,180,220,0.25)'; g.beginPath(); g.moveTo(x + cs / 2, y); g.lineTo(x + cs / 2, y + cs); g.stroke();
    }
  });
  const windowTex = canvasTex(512, 128, (g, w, h) => {
    const r = mulberry32(21);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let row = 0; row < 3; row++) for (let x = 4; x < w; x += 12) {
      if (r() < 0.62) {
        const warm = r() < 0.7;
        g.fillStyle = warm ? `rgba(255,${200 + r() * 40},${140 + r() * 40},${0.6 + r() * 0.4})` : `rgba(170,210,255,${0.5 + r() * 0.5})`;
        g.fillRect(x, 30 + row * 26, 7, 12);
      }
    }
  });
  hullTex.repeat.set(2, 2); hullRough.repeat.set(2, 2);

  _mats = {
    hull: new THREE.MeshStandardMaterial({ map: hullTex, roughnessMap: hullRough, roughness: 0.75, metalness: 0.55, color: 0xffffff }),
    hullLight: new THREE.MeshStandardMaterial({ map: hullTex, roughness: 0.6, metalness: 0.35, color: 0xe8ecf2 }),
    dark: new THREE.MeshStandardMaterial({ map: darkTex, roughness: 0.55, metalness: 0.75, color: 0xffffff }),
    truss: new THREE.MeshStandardMaterial({ color: 0x8a9099, roughness: 0.5, metalness: 0.85 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xd9a441, roughness: 0.35, metalness: 1.0 }), // MLI foil
    radiator: new THREE.MeshStandardMaterial({ color: 0xf2f2ef, roughness: 0.4, metalness: 0.05 }),
    solar: new THREE.MeshStandardMaterial({ map: solarTex, roughness: 0.25, metalness: 0.6, side: THREE.DoubleSide }),
    windows: new THREE.MeshStandardMaterial({ map: hullTex, emissiveMap: windowTex, emissive: new THREE.Color(1.6, 1.4, 1.1), roughness: 0.6, metalness: 0.4 }),
    glowBlue: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.6, 3.2), toneMapped: false }),
    glowCyan: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.4, 2.4, 2.8), toneMapped: false }),
    glowOrange: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.4, 0.4), toneMapped: false }),
    glowRed: new THREE.MeshBasicMaterial({ color: new THREE.Color(3.5, 0.25, 0.2), toneMapped: false }),
    glowGreen: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 3.0, 0.6), toneMapped: false }),
    glowWhite: new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 3, 3), toneMapped: false }),
    raiderHull: new THREE.MeshStandardMaterial({ map: darkTex, color: 0x6b5a52, roughness: 0.45, metalness: 0.8 }),
    shipHull: new THREE.MeshStandardMaterial({ map: hullTex, color: 0xf0f2f5, roughness: 0.45, metalness: 0.5 }),
  };
  return _mats;
}

function mesh(geo, mat, cast = true) {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = cast; m.receiveShadow = true;
  return m;
}

// ---------- Truss ----------
export function trussBeam(length, size = 3, mat) {
  // A lattice beam along +X from 0..length
  const g = new THREE.Group();
  const m = mat || materials().truss;
  const rod = new THREE.CylinderGeometry(0.28, 0.28, length, 6);
  rod.rotateZ(Math.PI / 2);
  const half = size / 2;
  for (const [y, z] of [[half, half], [half, -half], [-half, half], [-half, -half]]) {
    const r = mesh(rod, m); r.position.set(length / 2, y, z); g.add(r);
  }
  const step = size * 1.3;
  const diagLen = Math.hypot(step, size);
  const diag = new THREE.CylinderGeometry(0.16, 0.16, diagLen, 4);
  const ang = Math.atan2(size, step);
  for (let x = 0; x + step <= length + 0.01; x += step) {
    for (const side of [-1, 1]) {
      const d1 = mesh(diag, m, false); d1.position.set(x + step / 2, 0, side * half); d1.rotation.z = Math.PI / 2 - ang * (x / step % 2 < 1 ? 1 : -1); g.add(d1);
      const d2 = mesh(diag, m, false); d2.position.set(x + step / 2, side * half, 0); d2.rotation.set(Math.PI / 2, 0, Math.PI / 2 - ang * (x / step % 2 < 1 ? -1 : 1)); g.add(d2);
    }
  }
  return g;
}

// ---------- Station hub ----------
export const ARM_DIRS = [0, Math.PI / 2, Math.PI, Math.PI * 1.5];
export const BERTH_DISTS = [46, 80, 114];

export function buildStationCore() {
  const M = materials();
  const root = new THREE.Group();
  root.name = 'station';

  // central spine
  const spine = mesh(new THREE.CylinderGeometry(7, 7, 110, 32), M.hull);
  spine.position.y = 8; root.add(spine);
  for (const y of [-38, -20, 30, 50]) {
    const band = mesh(new THREE.CylinderGeometry(7.6, 7.6, 2, 32), M.dark); band.position.y = y; root.add(band);
  }

  // command section (top): stacked lathe for an original layered look
  const pts = [];
  const prof = [[0, -6], [10, -6], [26, -3.5], [34, -1], [35, 1], [30, 3], [16, 6], [9, 9], [0, 10]];
  for (const [x, y] of prof) pts.push(new THREE.Vector2(x, y));
  const cmd = mesh(new THREE.LatheGeometry(pts, 96), M.hullLight);
  cmd.position.y = 66; root.add(cmd);
  const cmdWin = mesh(new THREE.CylinderGeometry(34.9, 34.9, 1.6, 96, 1, true), M.windows);
  cmdWin.position.y = 66; root.add(cmdWin);
  const bridge = mesh(new THREE.SphereGeometry(8, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.dark);
  bridge.position.y = 75; root.add(bridge);
  const bridgeGlow = mesh(new THREE.TorusGeometry(8.1, 0.35, 8, 48), M.glowCyan, false);
  bridgeGlow.rotation.x = Math.PI / 2; bridgeGlow.position.y = 75.6; root.add(bridgeGlow);

  // antenna mast
  const mast = mesh(new THREE.CylinderGeometry(0.4, 0.6, 30, 8), M.truss); mast.position.y = 96; root.add(mast);
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(0.9, 12, 8), M.glowRed.clone()); beacon.position.y = 111.5; root.add(beacon);

  // central junction / docking hub
  const hub = mesh(new THREE.CylinderGeometry(16, 16, 22, 48), M.hull); root.add(hub);
  const hubTop = mesh(new THREE.CylinderGeometry(11, 16, 6, 48), M.hull); hubTop.position.y = 14; root.add(hubTop);
  const hubBot = mesh(new THREE.CylinderGeometry(16, 11, 6, 48), M.hull); hubBot.position.y = -14; root.add(hubBot);
  const hubWin = mesh(new THREE.CylinderGeometry(16.05, 16.05, 1.4, 48, 1, true), M.windows); hubWin.position.y = 4; root.add(hubWin);

  // lower docking bay
  const bay = mesh(new THREE.CylinderGeometry(9, 12, 14, 32), M.dark); bay.position.y = -50; root.add(bay);
  const bayRing = mesh(new THREE.TorusGeometry(10.5, 0.5, 8, 48), M.glowGreen, false);
  bayRing.rotation.x = Math.PI / 2; bayRing.position.y = -57.2; root.add(bayRing);

  // rotating habitat ring (artificial gravity)
  const ring = new THREE.Group(); ring.position.y = 30; root.add(ring);
  const torus = mesh(new THREE.TorusGeometry(52, 5, 20, 128), M.windows);
  torus.rotation.x = Math.PI / 2; ring.add(torus);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const spoke = mesh(new THREE.CylinderGeometry(1.6, 1.6, 45, 12), M.hull);
    spoke.rotation.z = Math.PI / 2; spoke.position.set(Math.cos(a) * 29.5, 0, Math.sin(a) * 29.5); spoke.rotation.y = -a; ring.add(spoke);
  }
  const ringHub = mesh(new THREE.CylinderGeometry(9, 9, 6, 32), M.dark); ring.add(ringHub);

  // radiators on spine (realistic heat rejection)
  for (let i = 0; i < 2; i++) {
    const rad = mesh(new THREE.BoxGeometry(0.4, 26, 18), M.radiator);
    rad.position.set(i ? -11 : 11, -32, 0); root.add(rad);
  }

  // arms
  const navLights = [];
  for (let i = 0; i < 4; i++) {
    const arm = new THREE.Group(); arm.rotation.y = ARM_DIRS[i]; root.add(arm);
    const beam = trussBeam(122, 4.4); beam.position.x = 14; arm.add(beam);
    const pipe = mesh(new THREE.CylinderGeometry(1.4, 1.4, 120, 10), M.gold); pipe.rotation.z = Math.PI / 2; pipe.position.set(74, -3.6, 0); arm.add(pipe);
    const end = mesh(new THREE.BoxGeometry(6, 6, 6), M.dark); end.position.x = 137; arm.add(end);
    const navMat = (i % 2 ? M.glowRed : M.glowGreen).clone();
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), navMat); nav.position.x = 140.5; arm.add(nav);
    navLights.push(nav);
  }

  return { root, ring, beacon, navLights };
}

// ---------- Modules ----------

function solarModule() {
  const M = materials(); const g = new THREE.Group();
  const mastG = mesh(new THREE.CylinderGeometry(0.8, 0.8, 54, 8), M.truss); g.add(mastG);
  const tracker = new THREE.Group(); g.add(tracker);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 2; k++) {
      const p = mesh(new THREE.BoxGeometry(14, 0.3, 22), M.solar);
      p.position.set(s * 0, s * (9 + k * 15.5), 0); p.rotation.x = 0;
      p.rotation.z = Math.PI / 2;
      tracker.add(p);
    }
  }
  const box = mesh(new THREE.BoxGeometry(5, 5, 5), M.gold); g.add(box);
  g.userData.tracker = tracker;
  return g;
}

function reactorModule() {
  const M = materials(); const g = new THREE.Group();
  const core = mesh(new THREE.CylinderGeometry(7, 7, 18, 32), M.hull); core.rotation.z = Math.PI / 2; g.add(core);
  for (const s of [-1, 1]) {
    const cap = mesh(new THREE.SphereGeometry(7, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.dark);
    cap.rotation.z = -s * Math.PI / 2; cap.position.x = s * 9; g.add(cap);
  }
  const rings = [];
  for (const x of [-5, 0, 5]) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(7.6, 0.6, 10, 48), M.glowCyan); r.rotation.y = Math.PI / 2; r.position.x = x; g.add(r); rings.push(r);
  }
  for (const s of [-1, 1]) {
    const rad = mesh(new THREE.BoxGeometry(16, 0.35, 20), M.radiator); rad.position.set(0, 0, s * 18); g.add(rad);
    const strut = mesh(new THREE.BoxGeometry(1, 1, 8), M.truss); strut.position.set(0, 0, s * 9); g.add(strut);
  }
  g.userData.pulse = rings;
  return g;
}

function habitatModule() {
  const M = materials(); const g = new THREE.Group();
  const body = mesh(new THREE.CylinderGeometry(7.5, 7.5, 26, 32), M.windows); body.rotation.z = Math.PI / 2; g.add(body);
  for (const s of [-1, 1]) {
    const cap = mesh(new THREE.SphereGeometry(7.5, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2), M.hullLight); cap.rotation.z = -s * Math.PI / 2; cap.position.x = s * 13; g.add(cap);
  }
  const top = mesh(new THREE.CylinderGeometry(5, 5, 14, 24), M.hull); top.position.y = 10; g.add(top);
  const dome = mesh(new THREE.SphereGeometry(5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), M.dark); dome.position.y = 17; g.add(dome);
  return g;
}

function refineryModule() {
  const M = materials(); const g = new THREE.Group();
  const main = mesh(new THREE.BoxGeometry(22, 12, 14), M.dark); g.add(main);
  for (const z of [-11, 11]) {
    const tank = mesh(new THREE.SphereGeometry(5, 24, 16), M.gold); tank.position.set(-5, 0, z); g.add(tank);
    const tank2 = mesh(new THREE.SphereGeometry(5, 24, 16), M.hull); tank2.position.set(5, 0, z); g.add(tank2);
  }
  const stack = mesh(new THREE.CylinderGeometry(2, 3, 14, 12), M.hull); stack.position.set(6, 12, 0); g.add(stack);
  const furnace = new THREE.Mesh(new THREE.CylinderGeometry(2.1, 2.1, 0.6, 12), M.glowOrange); furnace.position.set(6, 19.2, 0); g.add(furnace);
  const pipe = mesh(new THREE.TorusGeometry(8, 0.9, 8, 32, Math.PI), M.truss); pipe.position.y = 6; g.add(pipe);
  const lights = [];
  for (let i = 0; i < 4; i++) {
    const l = new THREE.Mesh(new THREE.BoxGeometry(2, 0.6, 0.3), M.glowOrange); l.position.set(-8 + i * 5.3, -3, 7.1); g.add(l); lights.push(l);
  }
  g.userData.pulse = [furnace];
  return g;
}

function turretModule() {
  const M = materials(); const g = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(8, 10, 6, 24), M.dark); g.add(base);
  const head = new THREE.Group(); head.position.y = 7; g.add(head);
  const dome = mesh(new THREE.SphereGeometry(6, 24, 16, 0, Math.PI * 2, 0, Math.PI / 1.7), M.hull); head.add(dome);
  const pitch = new THREE.Group(); pitch.position.y = 2; head.add(pitch);
  for (const s of [-1, 1]) {
    const barrel = mesh(new THREE.CylinderGeometry(0.8, 1.1, 16, 12), M.truss); barrel.rotation.x = Math.PI / 2; barrel.position.set(s * 2.4, 0, -9); pitch.add(barrel);
    const tip = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 8), M.glowOrange); tip.position.set(s * 2.4, 0, -17.2); pitch.add(tip);
  }
  const sensor = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 0.4), M.glowRed); sensor.position.set(0, 3.5, -5.2); head.add(sensor);
  g.userData.head = head; g.userData.pitch = pitch;
  return g;
}

function shieldModule() {
  const M = materials(); const g = new THREE.Group();
  const base = mesh(new THREE.CylinderGeometry(6, 8, 8, 24), M.hull); g.add(base);
  const spire = mesh(new THREE.CylinderGeometry(1.4, 3, 30, 16), M.dark); spire.position.y = 19; g.add(spire);
  const rings = [];
  for (let i = 0; i < 3; i++) {
    const r = new THREE.Mesh(new THREE.TorusGeometry(5 - i * 1.1, 0.5, 8, 40), M.glowBlue); r.rotation.x = Math.PI / 2; r.position.y = 12 + i * 8; g.add(r); rings.push(r);
  }
  const orb = new THREE.Mesh(new THREE.SphereGeometry(2, 16, 12), M.glowBlue); orb.position.y = 35; g.add(orb);
  const lower = mesh(new THREE.CylinderGeometry(1.4, 3, 16, 16), M.dark); lower.position.y = -11; g.add(lower);
  g.userData.pulse = rings; g.userData.spin = rings;
  return g;
}

function shipyardModule() {
  const M = materials(); const g = new THREE.Group();
  const W = 30, H = 18, D = 22;
  const edges = [
    [[-W / 2, -H / 2, -D / 2], [W, 0, 0]], [[-W / 2, H / 2, -D / 2], [W, 0, 0]], [[-W / 2, -H / 2, D / 2], [W, 0, 0]], [[-W / 2, H / 2, D / 2], [W, 0, 0]],
  ];
  for (const [p] of edges) {
    const b = trussBeam(W, 2.2); b.position.set(...p); g.add(b);
  }
  for (const x of [-W / 2, 0, W / 2]) for (const z of [-D / 2, D / 2]) {
    const v = mesh(new THREE.BoxGeometry(1.6, H, 1.6), M.truss); v.position.set(x, 0, z); g.add(v);
  }
  // ship under construction
  const hull = mesh(new THREE.CylinderGeometry(2.4, 4.2, 20, 12, 1, false, 0, Math.PI * 1.4), M.shipHull);
  hull.rotation.z = Math.PI / 2; g.add(hull);
  const arms = [];
  for (const x of [-8, 8]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 8), M.dark); arm.position.set(x, 6, 0); g.add(arm);
    const weld = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 6), M.glowWhite); weld.position.set(x, 4, 0); g.add(weld); arms.push(weld);
  }
  g.userData.weld = arms;
  return g;
}

function sensorModule() {
  const M = materials(); const g = new THREE.Group();
  const mast = mesh(new THREE.CylinderGeometry(1.2, 2, 20, 12), M.truss); mast.position.y = 8; g.add(mast);
  const dishG = new THREE.Group(); dishG.position.y = 19; g.add(dishG);
  const dish = mesh(new THREE.SphereGeometry(13, 40, 16, 0, Math.PI * 2, 0, 0.6), M.hullLight);
  dish.material = M.hullLight.clone(); dish.material.side = THREE.DoubleSide; dish.rotation.x = Math.PI; dish.position.y = 13; dishG.add(dish);
  const feed = mesh(new THREE.CylinderGeometry(0.3, 0.3, 10, 6), M.truss); feed.position.y = 5; dishG.add(feed);
  const tip = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 8), M.glowGreen); tip.position.y = 10; dishG.add(tip);
  const box = mesh(new THREE.BoxGeometry(8, 6, 8), M.gold); g.add(box);
  g.userData.spinY = dishG;
  return g;
}

export const MODULE_BUILDERS = {
  solar: solarModule,
  reactor: reactorModule,
  habitat: habitatModule,
  refinery: refineryModule,
  turret: turretModule,
  shield: shieldModule,
  shipyard: shipyardModule,
  sensor: sensorModule,
};

export function berthMarker() {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(9, 0.45, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.2, 1.8), transparent: true, opacity: 0.8, toneMapped: false }));
  ring.rotation.x = Math.PI / 2; g.add(ring);
  const plate = mesh(new THREE.CylinderGeometry(6, 6, 1.2, 24), materials().dark); g.add(plate);
  g.userData.ring = ring;
  return g;
}

// ---------- Ships ----------

export function buildPlayerShip() {
  const M = materials();
  const g = new THREE.Group();
  // Forward is -Z.
  const body = new THREE.Group(); g.add(body);
  const pts = [];
  const prof = [[0, -8], [0.8, -7.6], [1.6, -6], [2.2, -3], [2.5, 0], [2.6, 3], [2.4, 6], [1.8, 7], [0, 7]];
  for (const [r, z] of prof) pts.push(new THREE.Vector2(r, z));
  const fuselage = mesh(new THREE.LatheGeometry(pts, 24), M.shipHull); fuselage.rotation.x = -Math.PI / 2; fuselage.scale.set(1.3, 1, 0.75); body.add(fuselage);
  // swept wings
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0, -3); wingShape.lineTo(7.5, 3.5); wingShape.lineTo(7.5, 5.5); wingShape.lineTo(0, 5); wingShape.closePath();
  const wingGeo = new THREE.ExtrudeGeometry(wingShape, { depth: 0.45, bevelEnabled: true, bevelSize: 0.15, bevelThickness: 0.15, bevelSegments: 1 });
  wingGeo.rotateX(Math.PI / 2); wingGeo.translate(0, 0.2, 0);
  for (const s of [-1, 1]) {
    const w = mesh(wingGeo, M.shipHull); w.scale.x = s; w.position.x = s * 1.8; body.add(w);
    // engine pods
    const pod = mesh(new THREE.CylinderGeometry(0.95, 1.15, 8, 16), M.dark); pod.rotation.x = Math.PI / 2; pod.position.set(s * 6.8, 0, 2.5); body.add(pod);
    const intake = mesh(new THREE.TorusGeometry(0.95, 0.18, 6, 16), M.truss); intake.position.set(s * 6.8, 0, -1.5); body.add(intake);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.25, 5.5), M.glowBlue); stripe.position.set(s * 7.85, 0, 2.5); body.add(stripe);
    const wingtip = new THREE.Mesh(new THREE.SphereGeometry(0.25, 6, 6), s > 0 ? M.glowGreen : M.glowRed); wingtip.position.set(s * 9.4, 0.2, 4.6); body.add(wingtip);
  }
  // cockpit canopy
  const canopy = mesh(new THREE.SphereGeometry(1.25, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x0b1a2a, roughness: 0.05, metalness: 0.9 }));
  canopy.scale.set(1, 0.7, 2.4); canopy.position.set(0, 1.35, -3.5); body.add(canopy);
  // dorsal fin
  const fin = mesh(new THREE.BoxGeometry(0.3, 2.4, 4), M.shipHull); fin.position.set(0, 2.2, 4.2); fin.rotation.x = -0.3; body.add(fin);

  // engine glows
  const flames = [];
  const glowTex = makeGlowTexture();
  for (const x of [-6.8, 6.8, 0]) {
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: new THREE.Color(0.6, 1.4, 3.0), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
    f.position.set(x, 0, x === 0 ? 7.4 : 6.9); f.scale.setScalar(x === 0 ? 1 : 1.5);
    body.add(f); flames.push(f);
  }
  // headlight for nearby illumination
  const light = new THREE.PointLight(0x9fd0ff, 0, 40, 2);
  light.position.set(0, 0, 9); g.add(light);
  g.userData = { flames, light, body };
  return g;
}

export function buildRaider() {
  const M = materials();
  const g = new THREE.Group();
  const hullGeo = new THREE.ConeGeometry(2.6, 12, 4, 1);
  hullGeo.rotateX(-Math.PI / 2); hullGeo.rotateZ(Math.PI / 4);
  const hull = mesh(hullGeo, M.raiderHull); hull.scale.set(1.4, 0.55, 1); g.add(hull);
  for (const s of [-1, 1]) {
    const wing = mesh(new THREE.BoxGeometry(7, 0.35, 4.5), M.raiderHull);
    wing.position.set(s * 4.5, 0, 2.5); wing.rotation.y = s * 0.35; wing.rotation.z = s * -0.25; g.add(wing);
    const blade = mesh(new THREE.BoxGeometry(0.35, 3.2, 5.5), M.dark); blade.position.set(s * 7.9, 0.6, 3.6); g.add(blade);
    const eng = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), M.glowRed); eng.position.set(s * 2, 0, 6.1); g.add(eng);
  }
  const eye = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.25, 0.6), M.glowRed); eye.position.set(0, 0.9, -2.5); g.add(eye);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(), color: new THREE.Color(3, 0.5, 0.3), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
  glow.position.set(0, 0, 6.5); glow.scale.setScalar(5); g.add(glow);
  return g;
}

let _glowTex = null;
export function makeGlowTexture() {
  if (_glowTex) return _glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)'); grad.addColorStop(0.15, 'rgba(255,255,255,0.75)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.15)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  _glowTex = new THREE.CanvasTexture(c);
  return _glowTex;
}

// ---------- Asteroids ----------
export function asteroidGeometries(count = 7) {
  const geos = [];
  for (let v = 0; v < count; v++) {
    const noise = createNoise3D(100 + v);
    let geo = new THREE.IcosahedronGeometry(1, 5);
    geo.deleteAttribute('normal'); geo.deleteAttribute('uv');
    geo = mergeVertices(geo); // weld so normals come out smooth
    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const p = new THREE.Vector3();
    const stretch = new THREE.Vector3(0.7 + Math.random() * 0.6, 0.6 + Math.random() * 0.4, 0.8 + Math.random() * 0.5);
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i);
      let d = 1 + noise(p.x * 1.2, p.y * 1.2, p.z * 1.2) * 0.32 + noise(p.x * 3, p.y * 3, p.z * 3) * 0.12 + noise(p.x * 8, p.y * 8, p.z * 8) * 0.04;
      // craters
      const c = noise(p.x * 2.2 + 9, p.y * 2.2, p.z * 2.2);
      if (c > 0.45) d -= (c - 0.45) * 0.5;
      p.multiplyScalar(d).multiply(stretch);
      pos.setXYZ(i, p.x, p.y, p.z);
      const vein = noise(p.x * 4 + 30, p.y * 4, p.z * 4);
      const base = 0.15 + noise(p.x * 5, p.y * 5 + 5, p.z * 5) * 0.04;
      if (vein > 0.5) { colors[i * 3] = 0.42; colors[i * 3 + 1] = 0.27; colors[i * 3 + 2] = 0.13; }
      else { colors[i * 3] = base * 1.05; colors[i * 3 + 1] = base * 0.98; colors[i * 3 + 2] = base * 0.92; }
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    geos.push(geo);
  }
  return geos;
}

export const asteroidMaterial = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.1 });
