import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { materials, makeGlowTexture } from './models.js';
import { mulberry32 } from './noise.js';

// ------------------------------------------------------------------ geometry helpers

// Loft a hull through cross-sections. Section: { z, w, h, y, e } (e: 1 = ellipse, 0.3 = rounded box)
function loft(sections, seg = 22, panel = 3) {
  const pos = [], uv = [], idx = [];
  const ring = seg + 1;
  let vAcc = 0;
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    if (i > 0) vAcc += Math.abs(s.z - sections[i - 1].z);
    const e = s.e ?? 0.6;
    const perim = Math.PI * (s.w + s.h);
    for (let j = 0; j <= seg; j++) {
      const a = (j / seg) * Math.PI * 2;
      const c = Math.cos(a), sn = Math.sin(a);
      const x = s.w * Math.sign(c) * Math.pow(Math.abs(c), e);
      const y = (s.y || 0) + s.h * Math.sign(sn) * Math.pow(Math.abs(sn), e) * (sn < 0 ? (s.belly ?? 1) : 1);
      pos.push(x, y, s.z);
      uv.push((j / seg) * perim / panel, vAcc / panel);
    }
  }
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * ring + j, b = a + 1, c = a + ring, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  // caps
  const capEnd = (si, flip) => {
    const s = sections[si];
    const center = pos.length / 3;
    pos.push(0, s.y || 0, s.z); uv.push(0.5, 0.5);
    for (let j = 0; j < seg; j++) {
      const a = si * ring + j, b = a + 1;
      if (flip) idx.push(center, a, b); else idx.push(center, b, a);
    }
  };
  capEnd(0, true);
  capEnd(sections.length - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Collects geometries per material and merges them into a few meshes.
class Builder {
  constructor() { this.buckets = new Map(); this.m = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.e = new THREE.Euler(); }
  add(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.clearGroups();
    this.e.set(rot[0], rot[1], rot[2]);
    this.q.setFromEuler(this.e);
    this.m.compose(new THREE.Vector3(...pos), this.q, new THREE.Vector3(...(typeof scl === 'number' ? [scl, scl, scl] : scl)));
    g.applyMatrix4(this.m);
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(g);
    return g;
  }
  build(group, shadows) {
    for (const [mat, geos] of this.buckets) {
      const merged = mergeGeometries(geos, false);
      geos.forEach((g) => g.dispose());
      if (!merged) continue;
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = shadows; mesh.receiveShadow = shadows;
      group.add(mesh);
    }
  }
}

const GEO = {
  box: new THREE.BoxGeometry(1, 1, 1),
  cyl: new THREE.CylinderGeometry(1, 1, 1, 16),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  sphere: new THREE.SphereGeometry(1, 16, 12),
  dome: new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
  nozzle: (() => {
    const pts = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector2(0.55 + t * t * 0.45, t)); }
    pts.push(new THREE.Vector2(0.88, 1)); pts.push(new THREE.Vector2(0.45, 0.05));
    return new THREE.LatheGeometry(pts, 20);
  })(),
};

function wingGeo(kind, span, chord, thick) {
  const s = new THREE.Shape();
  if (kind === 'delta') { s.moveTo(0, -chord * 0.6); s.lineTo(span, chord * 0.35); s.lineTo(span, chord * 0.5); s.lineTo(0, chord * 0.5); }
  else if (kind === 'forward') { s.moveTo(0, -chord * 0.1); s.lineTo(span, -chord * 0.55); s.lineTo(span * 0.95, -chord * 0.25); s.lineTo(0, chord * 0.5); }
  else if (kind === 'stub') { s.moveTo(0, -chord * 0.4); s.lineTo(span, -chord * 0.15); s.lineTo(span, chord * 0.2); s.lineTo(0, chord * 0.45); }
  else { s.moveTo(0, -chord * 0.35); s.lineTo(span, chord * 0.3); s.lineTo(span, chord * 0.55); s.lineTo(0, chord * 0.45); } // swept / x
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: thick * 0.3, bevelThickness: thick * 0.3, bevelSegments: 1, steps: 1 });
  g.rotateX(Math.PI / 2);
  g.translate(0, thick / 2, 0);
  return g;
}

// ------------------------------------------------------------------ hull archetypes (normalized: length 1, nose at -0.5)
const HULLS = {
  shuttle: [
    { z: -0.5, w: 0.05, h: 0.05, y: -0.02, e: 0.7 }, { z: -0.42, w: 0.15, h: 0.13, e: 0.55 }, { z: -0.2, w: 0.2, h: 0.17, e: 0.45 },
    { z: 0.25, w: 0.2, h: 0.17, e: 0.4 }, { z: 0.45, w: 0.17, h: 0.14, e: 0.4 }, { z: 0.5, w: 0.13, h: 0.1, e: 0.45 },
  ],
  dart: [
    { z: -0.5, w: 0.004, h: 0.004 }, { z: -0.42, w: 0.03, h: 0.022, e: 0.75 }, { z: -0.28, w: 0.06, h: 0.045, e: 0.7 },
    { z: -0.05, w: 0.085, h: 0.065, e: 0.6 }, { z: 0.2, w: 0.095, h: 0.06, e: 0.55 }, { z: 0.42, w: 0.085, h: 0.055, e: 0.5 }, { z: 0.5, w: 0.07, h: 0.045, e: 0.5 },
  ],
  needle: [
    { z: -0.5, w: 0.003, h: 0.003 }, { z: -0.4, w: 0.025, h: 0.02, e: 0.8 }, { z: -0.2, w: 0.045, h: 0.04, e: 0.7 },
    { z: 0.05, w: 0.055, h: 0.05, e: 0.6 }, { z: 0.18, w: 0.075, h: 0.06, e: 0.5 }, { z: 0.4, w: 0.07, h: 0.06, e: 0.5 }, { z: 0.5, w: 0.06, h: 0.05, e: 0.5 },
  ],
  wedge: [
    { z: -0.5, w: 0.01, h: 0.005, e: 0.6 }, { z: -0.35, w: 0.07, h: 0.025, e: 0.5 }, { z: -0.1, w: 0.15, h: 0.045, e: 0.45 },
    { z: 0.2, w: 0.2, h: 0.055, e: 0.4 }, { z: 0.42, w: 0.21, h: 0.055, e: 0.38 }, { z: 0.5, w: 0.19, h: 0.05, e: 0.4 },
  ],
  arrow: [
    { z: -0.5, w: 0.01, h: 0.008, y: -0.01 }, { z: -0.4, w: 0.05, h: 0.035, e: 0.6 }, { z: -0.22, w: 0.1, h: 0.06, e: 0.5 },
    { z: 0.0, w: 0.12, h: 0.075, e: 0.45 }, { z: 0.25, w: 0.13, h: 0.085, e: 0.42 }, { z: 0.44, w: 0.12, h: 0.08, e: 0.42 }, { z: 0.5, w: 0.1, h: 0.065, e: 0.45 },
  ],
  brick: [
    { z: -0.5, w: 0.08, h: 0.06, e: 0.35 }, { z: -0.44, w: 0.13, h: 0.1, e: 0.3 }, { z: -0.1, w: 0.15, h: 0.12, e: 0.28 },
    { z: 0.3, w: 0.15, h: 0.12, e: 0.28 }, { z: 0.46, w: 0.14, h: 0.11, e: 0.3 }, { z: 0.5, w: 0.12, h: 0.09, e: 0.32 },
  ],
  carrier: [
    { z: -0.5, w: 0.1, h: 0.03, e: 0.3 }, { z: -0.42, w: 0.16, h: 0.06, e: 0.28 }, { z: 0, w: 0.18, h: 0.07, e: 0.26 },
    { z: 0.4, w: 0.18, h: 0.07, e: 0.26 }, { z: 0.5, w: 0.15, h: 0.06, e: 0.3 },
  ],
};

// ------------------------------------------------------------------ materials per paint
const matCache = new Map();
function paintMaterials(paint) {
  const key = `${paint.hull}|${paint.accent}|${paint.glow}`;
  if (matCache.has(key)) return matCache.get(key);
  const M = materials();
  const hull = M.shipHull.clone(); hull.color.set(paint.hull);
  const accent = M.shipHull.clone(); accent.color.set(paint.accent); accent.metalness = 0.65; accent.roughness = 0.4;
  const glowC = new THREE.Color(paint.glow);
  const glow = new THREE.MeshBasicMaterial({ color: glowC.clone().multiplyScalar(2.6), toneMapped: false });
  const out = { hull, accent, dark: M.dark, truss: M.truss, windows: M.windows, glow, glowColor: glowC, red: M.glowRed, green: M.glowGreen, white: M.glowWhite,
    canopy: new THREE.MeshStandardMaterial({ color: 0x0a1626, roughness: 0.05, metalness: 0.95 }) };
  matCache.set(key, out);
  return out;
}

// ------------------------------------------------------------------ ship builder
export function buildShipModel(def, paint, { shadows = true } = {}) {
  const L = def.length;
  const d = def.design;
  const rand = mulberry32([...def.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0);
  const P = paintMaterials(paint);
  const B = new Builder();
  const group = new THREE.Group();
  const panel = THREE.MathUtils.clamp(L / 9, 1.4, 7);
  const big = L >= 45;

  // main hull
  const secs = HULLS[d.hull].map((s) => ({ ...s, z: s.z * L, w: s.w * L, h: s.h * L, y: (s.y || 0) * L }));
  B.add(loft(secs, 24, panel), P.hull);
  const maxW = Math.max(...secs.map((s) => s.w));
  const maxH = Math.max(...secs.map((s) => s.h));
  const sternZ = secs[secs.length - 1].z;
  const stern = secs[secs.length - 1];

  // dorsal spine / keel accent
  const spine = secs.slice(1, -1).map((s) => ({ ...s, w: s.w * 0.35, h: s.h * 0.35, y: (s.y || 0) + s.h * 0.82, e: 0.5 }));
  B.add(loft(spine, 12, panel), P.accent);
  // belly armour plates
  B.add(loft(secs.slice(1, -1).map((s) => ({ ...s, w: s.w * 0.7, h: s.h * 0.25, y: (s.y || 0) - s.h * 0.85, e: 0.4 })), 12, panel), P.dark);

  // cockpit / bridge
  const noseIdx = 2;
  const ns = secs[noseIdx];
  if (!big) {
    B.add(GEO.dome, P.canopy, [0, (ns.y || 0) + ns.h * 0.78, ns.z + L * 0.06], [0, 0, 0], [ns.w * 0.55, ns.h * 0.6, L * 0.12]);
  }
  if (d.tower) {
    const tz = L * 0.22, th = maxH * (big ? 1.1 : 0.8);
    const tw = maxW * 0.35;
    const tower = [
      { z: tz - L * 0.09, w: tw * 0.5, h: th * 0.35, y: maxH * 0.9, e: 0.4 },
      { z: tz - L * 0.06, w: tw, h: th * 0.5, y: maxH + th * 0.3, e: 0.35 },
      { z: tz + L * 0.07, w: tw, h: th * 0.5, y: maxH + th * 0.3, e: 0.35 },
      { z: tz + L * 0.1, w: tw * 0.7, h: th * 0.35, y: maxH + th * 0.2, e: 0.4 },
    ];
    B.add(loft(tower, 16, panel), P.hull);
    // bridge window band
    B.add(GEO.box, P.windows, [0, maxH + th * 0.55, tz - L * 0.06], [0, 0, 0], [tw * 1.7, th * 0.12, L * 0.012]);
    B.add(GEO.box, P.glow, [0, maxH + th * 0.56, tz - L * 0.062], [0, 0, 0], [tw * 1.5, th * 0.05, L * 0.004]);
    // antennae
    for (let i = 0; i < 2; i++) B.add(GEO.cyl8, P.truss, [(i ? 1 : -1) * tw * 0.4, maxH + th * 1.05, tz + L * 0.03], [0, 0, 0], [L * 0.003, th * 0.8, L * 0.003]);
  }

  // window strips along the flanks
  if (L >= 22) {
    const rows = big ? 3 : 1;
    for (let r = 0; r < rows; r++) for (const side of [-1, 1]) {
      const sec = secs[3];
      B.add(GEO.box, P.windows, [side * sec.w * 0.985, (sec.y || 0) + sec.h * (0.25 - r * 0.22), L * 0.05], [0, 0, 0], [L * 0.004, L * 0.006, L * 0.45]);
    }
  }

  // wings
  const flames = [];
  const wingTips = [];
  if (d.wings !== 'none') {
    const span = d.wings === 'stub' ? maxW * 1.1 : maxW * (L < 25 ? 3.2 : 2.2);
    const chord = L * (d.wings === 'delta' ? 0.5 : 0.32);
    const thick = Math.max(0.15, L * 0.012);
    const wg = wingGeo(d.wings, span, chord, thick);
    const wz = L * (d.wings === 'forward' ? 0.12 : 0.18);
    const configs = d.wings === 'x' ? [[1, 0.45], [-1, 0.45], [1, -0.45], [-1, -0.45]] : [[1, 0], [-1, 0]];
    for (const [side, tilt] of configs) {
      B.add(wg, P.hull, [side * maxW * 0.7, tilt * maxH * 0.6, wz], [0, 0, side * tilt * 0.9], [side, 1, 1]);
      // leading edge accent stripe
      B.add(GEO.box, P.accent, [side * (maxW * 0.7 + span * 0.55), tilt * maxH * 0.6 + thick * 1.1, wz + chord * 0.1], [0, side * (d.wings === 'forward' ? 0.5 : -0.45), side * tilt * 0.9], [span * 0.5, thick * 0.4, chord * 0.12]);
      const tip = [side * (maxW * 0.7 + span * 0.98), tilt * maxH * 0.6 + tilt * span * 0.75, wz + chord * (d.wings === 'forward' ? -0.4 : 0.42)];
      wingTips.push({ pos: tip, side });
      if (L < 25 && d.wings !== 'stub') {
        // wingtip cannons on fighters
        B.add(GEO.cyl8, P.dark, [tip[0] * 0.92, tip[1], tip[2] - chord * 0.5], [Math.PI / 2, 0, 0], [L * 0.012, chord * 0.9, L * 0.012]);
      }
    }
  }

  // side pods (cargo / sensor pods)
  if (d.pods) {
    for (const side of [-1, 1]) {
      const podLen = L * 0.35;
      B.add(loft([
        { z: -podLen / 2, w: maxW * 0.12, h: maxW * 0.12, e: 0.8 }, { z: -podLen * 0.4, w: maxW * 0.25, h: maxW * 0.25, e: 0.6 },
        { z: podLen * 0.4, w: maxW * 0.25, h: maxW * 0.25, e: 0.6 }, { z: podLen / 2, w: maxW * 0.2, h: maxW * 0.2, e: 0.6 },
      ], 14, panel), P.accent, [side * maxW * 1.15, 0, L * 0.05]);
      B.add(GEO.box, P.truss, [side * maxW * 0.95, 0, L * 0.05], [0, 0, 0], [maxW * 0.4, maxW * 0.06, podLen * 0.5]);
    }
  }

  // tail fins
  for (let i = 0; i < (d.fins || 0); i++) {
    const fx = d.fins === 1 ? 0 : (i ? 1 : -1) * maxW * 0.45;
    const fs = new THREE.Shape();
    const fh = maxH * (L < 25 ? 2.2 : 1.4), fc = L * 0.2;
    fs.moveTo(0, 0); fs.lineTo(fc, 0); fs.lineTo(fc * 0.95, fh); fs.lineTo(fc * 0.6, fh); fs.closePath();
    const fg = new THREE.ExtrudeGeometry(fs, { depth: Math.max(0.12, L * 0.008), bevelEnabled: false });
    fg.rotateY(-Math.PI / 2);
    B.add(fg, P.accent, [fx, maxH * 0.6, sternZ - fc * 1.05], [0, 0, d.fins === 1 ? 0 : (i ? -0.3 : 0.3)]);
  }

  // engines at the stern
  const nEng = d.engines;
  const engR = Math.min(stern.w, stern.h) * (nEng === 1 ? 0.75 : nEng <= 3 ? 0.5 : 0.34);
  const engPos = [];
  if (nEng === 1) engPos.push([0, stern.y || 0]);
  else {
    const cols = nEng <= 3 ? nEng : Math.ceil(nEng / 2);
    const rows = nEng <= 3 ? 1 : 2;
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols && engPos.length < nEng; c++) {
      const x = cols === 1 ? 0 : (c / (cols - 1) - 0.5) * stern.w * 1.25;
      const y = rows === 1 ? 0 : (r ? -1 : 1) * stern.h * 0.42;
      engPos.push([x, (stern.y || 0) + y]);
    }
  }
  const glowTex = makeGlowTexture();
  // fighters with wings get extra wing-root engine pods
  const podEngines = L < 25 && d.wings !== 'none' && d.wings !== 'x' && nEng >= 2;
  const placeEngine = (x, y, z, r) => {
    B.add(GEO.cyl, P.dark, [x, y, z - r * 1.2], [Math.PI / 2, 0, 0], [r * 1.05, r * 2.4, r * 1.05]);
    B.add(GEO.nozzle, P.truss, [x, y, z - r * 0.1], [Math.PI / 2, 0, 0], [r, r * 0.9, r]);
    B.add(GEO.cyl, P.glow, [x, y, z + r * 0.2], [Math.PI / 2, 0, 0], [r * 0.62, r * 0.05, r * 0.62]);
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: P.glowColor.clone().multiplyScalar(2.2), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true }));
    f.position.set(x, y, z + r * 0.9);
    f.userData.base = r * 2.2;
    f.scale.setScalar(f.userData.base);
    group.add(f); flames.push(f);
  };
  if (podEngines) {
    for (const side of [-1, 1]) {
      const px = side * maxW * 1.35, pr = maxW * 0.32;
      B.add(loft([
        { z: -L * 0.12, w: pr * 0.4, h: pr * 0.4, e: 0.8 }, { z: -L * 0.05, w: pr, h: pr, e: 0.8 }, { z: L * 0.3, w: pr, h: pr, e: 0.8 },
      ], 16, panel), P.accent, [px, 0, L * 0.12]);
      B.add(GEO.box, P.glow, [px + side * pr * 0.95, 0, L * 0.2], [0, 0, 0], [L * 0.004, pr * 0.25, L * 0.25]);
      placeEngine(px, 0, L * 0.12 + L * 0.3 + pr * 1.1, pr * 0.85);
    }
    placeEngine(0, stern.y || 0, sternZ + engR * 1.2, engR * 0.8);
  } else {
    for (const [x, y] of engPos) placeEngine(x, y, sternZ + engR * 1.2, engR);
  }

  // turrets along the dorsal line and flanks
  const gunPoints = [];
  const nT = d.turrets || 0;
  for (let i = 0; i < nT; i++) {
    const t = nT === 1 ? 0.5 : i / (nT - 1);
    const z = THREE.MathUtils.lerp(-L * 0.3, L * 0.32, t);
    // find hull section at z
    let s = secs[0];
    for (const sec of secs) if (sec.z <= z) s = sec;
    const side = nT > 3 ? (i % 2 ? 1 : -1) : 0;
    const x = side * s.w * 0.45;
    const y = (s.y || 0) + s.h * (side ? 0.8 : 1.05);
    const tr = Math.max(0.35, L * 0.018);
    B.add(GEO.cyl, P.dark, [x, y, z], [0, 0, 0], [tr * 1.3, tr * 0.5, tr * 1.3]);
    B.add(GEO.dome, P.accent, [x, y + tr * 0.25, z], [0, 0, 0], [tr, tr * 0.8, tr * 1.1]);
    for (const b of [-1, 1]) B.add(GEO.cyl8, P.truss, [x + b * tr * 0.35, y + tr * 0.45, z - tr * 1.4], [Math.PI / 2, 0, 0], [tr * 0.13, tr * 2.2, tr * 0.13]);
    gunPoints.push(new THREE.Vector3(x, y + tr * 0.45, z - tr * 2.5));
  }
  // nose guns
  const nose = new THREE.Vector3(0, secs[1].y || 0, secs[0].z - L * 0.02);
  if (gunPoints.length === 0 || def.stats.guns > gunPoints.length) {
    if (wingTips.length && L < 25) for (const w of wingTips.slice(0, 2)) gunPoints.push(new THREE.Vector3(w.pos[0] * 0.92, w.pos[1], w.pos[2] - L * 0.25));
    else gunPoints.push(nose.clone());
  }

  // greebles: small boxes on the hull for scale and detail
  const nG = Math.round(THREE.MathUtils.clamp(L * 0.9, 8, 120));
  for (let i = 0; i < nG; i++) {
    const si = 1 + Math.floor(rand() * (secs.length - 2));
    const s = secs[si];
    const z = s.z + (rand() - 0.5) * L * 0.12;
    const top = rand() < 0.65;
    const side = rand() < 0.5 ? -1 : 1;
    const gw = L * (0.008 + rand() * 0.025), gh = L * (0.003 + rand() * 0.01), gl = L * (0.01 + rand() * 0.05);
    const pos = top ? [side * s.w * rand() * 0.55, (s.y || 0) + s.h * 0.92, z] : [side * s.w * 0.93, (s.y || 0) + (rand() - 0.6) * s.h * 0.6, z];
    const rot = top ? [0, 0, 0] : [0, 0, Math.PI / 2];
    B.add(GEO.box, rand() < 0.3 ? P.accent : P.dark, pos, rot, [gw, gh, gl]);
  }

  // carrier flight deck + hangar mouth
  if (d.hull === 'carrier') {
    B.add(GEO.box, P.dark, [0, maxH * 1.02, 0], [0, 0, 0], [maxW * 1.4, L * 0.006, L * 0.82]);
    for (const side of [-1, 1]) B.add(GEO.box, P.glow, [side * maxW * 0.65, maxH * 1.03, 0], [0, 0, 0], [L * 0.004, L * 0.003, L * 0.8]);
    B.add(GEO.box, P.glow, [0, 0, secs[0].z - 0.1], [0, 0, 0], [maxW * 1.1, maxH * 0.6, L * 0.004]);
  }

  // running lights
  const lights = [];
  const addLight = (mat, p, s) => { const m = new THREE.Mesh(GEO.sphere, mat); m.position.set(...p); m.scale.setScalar(s); group.add(m); lights.push(m); };
  const ls = Math.max(0.18, L * 0.008);
  if (wingTips.length) for (const w of wingTips.slice(0, 2)) addLight(w.side > 0 ? P.green : P.red, w.pos, ls);
  else { addLight(P.green, [maxW, 0, L * 0.1], ls); addLight(P.red, [-maxW, 0, L * 0.1], ls); }
  addLight(P.white, [0, maxH + (d.tower ? maxH * 1.2 : 0.2), L * 0.3], ls * 0.8);

  B.build(group, shadows);

  // headlight-ish fill for nearby objects
  const light = new THREE.PointLight(P.glowColor, 0, L * 3 + 30, 2);
  light.position.set(0, 0, sternZ + engR * 3);
  group.add(light);

  group.userData = { flames, light, lights, gunPoints, nose, length: L, radius: L * 0.42, width: maxW * 2 };
  return group;
}

// Vorr raiders reuse the builder with a hostile paint scheme.
export const RAIDER_DEFS = {
  raider: { id: 'vorr-raider', length: 15, stats: { guns: 1 }, design: { hull: 'wedge', engines: 2, wings: 'forward', turrets: 0, fins: 2 } },
  marauder: { id: 'vorr-marauder', length: 32, stats: { guns: 2 }, design: { hull: 'wedge', engines: 3, wings: 'delta', turrets: 2, fins: 2 } },
  warden: { id: 'vorr-warden', length: 70, stats: { guns: 3 }, design: { hull: 'arrow', engines: 4, wings: 'forward', turrets: 4, fins: 2, tower: true } },
};
export const RAIDER_PAINT = { hull: '#4a3a36', accent: '#7a1f1f', glow: '#ff3b2f' };

export function buildRaiderModel(kind) {
  return buildShipModel(RAIDER_DEFS[kind], RAIDER_PAINT, { shadows: false });
}
