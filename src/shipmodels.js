import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { materials, makeGlowTexture } from './models.js';
import { mulberry32 } from './noise.js';
import { resolveDesign, FINISHES } from './data.js';

// ------------------------------------------------------------------ geometry helpers

// Loft a hull through cross-sections. Section: { z, w, h, y, e } (e: 1 = ellipse, 0.3 = rounded box)
function loft(sections, seg = 22, panel = 3, caps = true) {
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
      const x = (s.x || 0) + s.w * Math.sign(c) * Math.pow(Math.abs(c), e);
      const y = (s.y || 0) + s.h * Math.sign(sn) * Math.pow(Math.abs(sn), e);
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
  if (caps) {
    const capEnd = (si, flip) => {
      const s = sections[si];
      const center = pos.length / 3;
      pos.push(s.x || 0, s.y || 0, s.z); uv.push(0.5, 0.5);
      for (let j = 0; j < seg; j++) {
        const a = si * ring + j, b = a + 1;
        if (flip) idx.push(center, a, b); else idx.push(center, b, a);
      }
    };
    capEnd(0, true);
    capEnd(sections.length - 1, false);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// interpolate a hull cross-section at z
function sectionAt(secs, z) {
  if (z <= secs[0].z) return { ...secs[0] };
  for (let i = 1; i < secs.length; i++) {
    const a = secs[i - 1], b = secs[i];
    if (z <= b.z) {
      const t = (z - a.z) / (b.z - a.z || 1);
      const L = (k, d = 0) => (a[k] ?? d) + ((b[k] ?? d) - (a[k] ?? d)) * t;
      return { z, w: L('w'), h: L('h'), y: L('y'), e: L('e', 0.6) };
    }
  }
  return { ...secs[secs.length - 1] };
}

// scale a geometry's UVs so tiled textures (windows, panels) keep real-world size
function scaleUV(geo, su, sv = 1) {
  const g = geo.clone();
  const uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return g;
}
// a window strip whose window spacing stays ~2.5 m whatever its length
const winStrip = (len) => scaleUV(GEO.box, Math.max(0.3, len / 100));

const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();
const X = new THREE.Vector3(1, 0, 0);

// Collects geometries per material and merges them into a few meshes (few draw calls).
class Builder {
  constructor() { this.buckets = new Map(); }
  addMatrix(geo, mat, matrix) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.clearGroups();
    g.applyMatrix4(matrix);
    if (!this.buckets.has(mat)) this.buckets.set(mat, []);
    this.buckets.get(mat).push(g);
  }
  add(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
    _e.set(rot[0], rot[1], rot[2]);
    _q.setFromEuler(_e);
    _m.compose(new THREE.Vector3(...pos), _q, new THREE.Vector3(...(typeof scl === 'number' ? [scl, scl, scl] : scl)));
    this.addMatrix(geo, mat, _m);
  }
  // a box stretched between two points (pylons, struts)
  between(mat, a, b, thick, chord) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b);
    const dir = B.clone().sub(A);
    const len = dir.length();
    _q.setFromUnitVectors(X, dir.normalize());
    _m.compose(A.clone().add(B).multiplyScalar(0.5), _q, new THREE.Vector3(len, thick, chord));
    this.addMatrix(GEO.box, mat, _m);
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
  cyl: new THREE.CylinderGeometry(1, 1, 1, 18),
  cyl8: new THREE.CylinderGeometry(1, 1, 1, 8),
  sphere: new THREE.SphereGeometry(1, 18, 12),
  dome: new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2),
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
  else { s.moveTo(0, -chord * 0.35); s.lineTo(span, chord * 0.3); s.lineTo(span, chord * 0.55); s.lineTo(0, chord * 0.45); }
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelSize: thick * 0.3, bevelThickness: thick * 0.3, bevelSegments: 1, steps: 1 });
  g.rotateX(Math.PI / 2);
  g.translate(0, thick / 2, 0);
  return g;
}

// ------------------------------------------------------------------ hull archetypes (normalized: length 1, nose at -0.5)
export const HULLS = {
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
  // rounded secondary hull for explorer ships; sits behind/below a disc command section
  explorer: [
    { z: -0.36, w: 0.035, h: 0.04, y: -0.02, e: 0.85 }, { z: -0.3, w: 0.07, h: 0.075, y: -0.02, e: 0.75 }, { z: -0.18, w: 0.085, h: 0.09, y: -0.02, e: 0.7 },
    { z: 0.1, w: 0.085, h: 0.088, y: -0.02, e: 0.65 }, { z: 0.32, w: 0.074, h: 0.075, y: -0.015, e: 0.65 }, { z: 0.45, w: 0.06, h: 0.06, y: -0.01, e: 0.7 }, { z: 0.5, w: 0.04, h: 0.04, y: -0.01, e: 0.8 },
  ],
};

// ------------------------------------------------------------------ materials per paint (one set per model, so the Shipwright can recolor live)
function shade(hex, k) { return new THREE.Color(hex).multiplyScalar(k).getHexString(); }

export function paintMaterials(paint) {
  const M = materials();
  const fin = FINISHES[paint.finish] || FINISHES.satin;
  const hull = M.shipHull.clone(); hull.color.set(paint.hull); hull.roughness = fin.roughness; hull.metalness = fin.metalness;
  const accent = M.shipHull.clone(); accent.color.set(paint.accent); accent.metalness = Math.min(1, fin.metalness + 0.15); accent.roughness = Math.max(0.15, fin.roughness - 0.1);
  const trim = M.shipHull.clone(); trim.color.set(paint.trim || '#' + shade(paint.hull, 0.55)); trim.metalness = 0.6; trim.roughness = 0.5;
  const glowC = new THREE.Color(paint.glow);
  const glow = new THREE.MeshBasicMaterial({ color: glowC.clone().multiplyScalar(2.6), toneMapped: false });
  const grille = new THREE.MeshBasicMaterial({ color: glowC.clone().multiplyScalar(1.15), toneMapped: false });
  return {
    hull, accent, trim, glow, grille, glowColor: glowC,
    dark: M.dark, truss: M.truss, windows: M.windows, red: M.glowRed, green: M.glowGreen, white: M.glowWhite,
    canopy: CANOPY,
  };
}
const CANOPY = new THREE.MeshStandardMaterial({ color: 0x0a1626, roughness: 0.05, metalness: 0.95 });

// Recolor a built model without rebuilding it (live colour pickers).
export function applyPaint(model, paint) {
  const P = model.userData.mats;
  if (!P) return;
  const fin = FINISHES[paint.finish] || FINISHES.satin;
  P.hull.color.set(paint.hull); P.hull.roughness = fin.roughness; P.hull.metalness = fin.metalness;
  P.accent.color.set(paint.accent); P.accent.metalness = Math.min(1, fin.metalness + 0.15); P.accent.roughness = Math.max(0.15, fin.roughness - 0.1);
  P.trim.color.set(paint.trim || '#' + shade(paint.hull, 0.55));
  P.glowColor.set(paint.glow);
  P.glow.color.copy(P.glowColor).multiplyScalar(2.6);
  P.grille.color.copy(P.glowColor).multiplyScalar(1.15);
  for (const f of model.userData.flames) f.material.color.copy(P.glowColor).multiplyScalar(2.2);
  model.userData.light.color.copy(P.glowColor);
}

// Ship name + registry painted onto the hull
function decalTexture(name, registry, hullHex) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 160;
  const g = c.getContext('2d');
  const lum = new THREE.Color(hullHex);
  const light = lum.r * 0.3 + lum.g * 0.59 + lum.b * 0.11 > 0.35;
  g.fillStyle = light ? 'rgba(20,26,36,0.92)' : 'rgba(235,240,246,0.92)';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '700 70px Orbitron, Rajdhani, Arial, sans-serif';
  g.fillText(registry || '', 512, 52);
  g.font = '600 44px Rajdhani, Arial, sans-serif';
  g.fillText((name || '').toUpperCase(), 512, 122);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// ------------------------------------------------------------------ ship builder
// def: ship definition, paint: colours, opts: { shadows, decals }, ship: owned ship (name, registry, design overrides)
export function buildShipModel(def, paint, opts = {}, ship = null) {
  const { shadows = true, decals = true } = opts;
  const L = def.length;
  const d = resolveDesign(def, ship?.design);
  const rand = mulberry32([...def.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7) >>> 0);
  const P = paintMaterials(paint);
  const B = new Builder();
  const group = new THREE.Group();
  const panel = THREE.MathUtils.clamp(L / 9, 1.4, 7);
  const big = L >= 45;
  const detail = THREE.MathUtils.clamp(d.detail ?? 1, 0, 2);

  // ---- main hull
  const secs = HULLS[d.hull].map((s) => ({ ...s, z: s.z * L, w: s.w * L, h: s.h * L, y: (s.y || 0) * L }));
  B.add(loft(secs, 26, panel), P.hull);
  const maxW = Math.max(...secs.map((s) => s.w));
  const maxH = Math.max(...secs.map((s) => s.h + (s.y || 0)));
  const noseZ = secs[0].z;
  const sternZ = secs[secs.length - 1].z;
  const stern = secs[secs.length - 1];

  // dorsal spine and belly plating in trim colour
  B.add(loft(secs.slice(1, -1).map((s) => ({ ...s, w: s.w * 0.33, h: s.h * 0.33, y: (s.y || 0) + s.h * 0.84, e: 0.5 })), 12, panel), P.trim);
  B.add(loft(secs.slice(1, -1).map((s) => ({ ...s, w: s.w * 0.7, h: s.h * 0.24, y: (s.y || 0) - s.h * 0.86, e: 0.4 })), 12, panel), P.trim);

  // ---- livery stripes: bands around the hull
  if (d.stripes) {
    for (const [z0, z1] of [[-0.2, -0.16], [-0.13, -0.11]]) {
      const zs = [z0 * L, (z0 + (z1 - z0) / 2) * L, z1 * L];
      B.add(loft(zs.map((z) => { const s = sectionAt(secs, z); return { ...s, w: s.w * 1.012 + 0.02, h: s.h * 1.012 + 0.02 }; }), 26, panel, false), P.accent);
    }
  }

  // ---- command section
  let disc = null;
  if (d.command === 'canopy' && !big) {
    const ns = sectionAt(secs, noseZ + L * 0.22);
    B.add(GEO.dome, P.canopy, [0, (ns.y || 0) + ns.h * 0.78, ns.z], [0, 0, 0], [ns.w * 0.55, ns.h * 0.6, L * 0.12]);
  } else if (d.command === 'tower' || (d.command === 'canopy' && big)) {
    const tz = L * 0.22, th = maxH * (big ? 1.1 : 0.8), tw = maxW * 0.35;
    const tower = [
      { z: tz - L * 0.09, w: tw * 0.5, h: th * 0.35, y: maxH * 0.9, e: 0.4 },
      { z: tz - L * 0.06, w: tw, h: th * 0.5, y: maxH + th * 0.3, e: 0.35 },
      { z: tz + L * 0.07, w: tw, h: th * 0.5, y: maxH + th * 0.3, e: 0.35 },
      { z: tz + L * 0.1, w: tw * 0.7, h: th * 0.35, y: maxH + th * 0.2, e: 0.4 },
    ];
    B.add(loft(tower, 16, panel), P.hull);
    B.add(winStrip(tw * 1.7), P.windows, [0, maxH + th * 0.55, tz - L * 0.06], [0, 0, 0], [tw * 1.7, th * 0.12, L * 0.012]);
    B.add(GEO.box, P.glow, [0, maxH + th * 0.56, tz - L * 0.062], [0, 0, 0], [tw * 1.5, th * 0.05, L * 0.004]);
    for (let i = 0; i < 2; i++) B.add(GEO.cyl8, P.truss, [(i ? 1 : -1) * tw * 0.4, maxH + th * 1.05, tz + L * 0.03], [0, 0, 0], [L * 0.003, th * 0.8, L * 0.003]);
  } else if (d.command === 'disc') {
    // large disc-shaped command section forward of the hull, joined by a swept neck
    const R = L * (d.hull === 'explorer' ? 0.27 : 0.2);
    const t = R * 0.24;
    const cz = noseZ - L * 0.06 + R;
    const cy = maxH + t * (d.hull === 'explorer' ? 1.2 : 0.8);
    const prof = [
      [0, -t * 0.62], [R * 0.25, -t * 0.6], [R * 0.6, -t * 0.42], [R * 0.9, -t * 0.2], [R, -t * 0.1], [R, t * 0.1],
      [R * 0.92, t * 0.3], [R * 0.8, t * 0.42], [R * 0.55, t * 0.42], [R * 0.3, t * 0.54], [R * 0.13, t * 0.58], [0, t * 0.58],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    const discGeo = new THREE.LatheGeometry(prof, 72);
    // UVs for panel lines
    const uvA = discGeo.attributes.uv;
    for (let i = 0; i < uvA.count; i++) uvA.setXY(i, uvA.getX(i) * R * 6 / panel, uvA.getY(i) * R * 0.5 / panel);
    B.add(discGeo, P.hull, [0, cy, cz]);
    // window rows on the rim and the lower slope
    const rimWin = scaleUV(new THREE.CylinderGeometry(R * 1.004, R * 1.004, t * 0.07, 96, 1, true), (Math.PI * 2 * R) / 100);
    B.add(rimWin, P.windows, [0, cy + t * 0.03, cz]);
    B.add(rimWin, P.windows, [0, cy - t * 0.06, cz], [0, 0, 0], [0.97, 1, 0.97]);
    const slopeWin = scaleUV(new THREE.CylinderGeometry(R * 0.86, R * 0.66, t * 0.05, 96, 1, true), (Math.PI * 1.5 * R) / 100);
    B.add(slopeWin, P.windows, [0, cy - t * 0.35, cz]);
    // accent ring on the upper terrace
    const ring = new THREE.RingGeometry(R * 0.62, R * 0.7, 96); ring.rotateX(-Math.PI / 2);
    B.add(ring, P.accent, [0, cy + t * 0.425, cz]);
    // bridge dome + sensor dome
    B.add(GEO.dome, P.trim, [0, cy + t * 0.55, cz], [0, 0, 0], [R * 0.12, t * 0.45, R * 0.12]);
    const br = new THREE.TorusGeometry(R * 0.12, R * 0.006, 6, 48); br.rotateX(Math.PI / 2);
    B.add(br, P.glow, [0, cy + t * 0.62, cz]);
    B.add(GEO.dome, P.dark, [0, cy - t * 0.6, cz], [Math.PI, 0, 0], [R * 0.1, t * 0.35, R * 0.1]);
    B.add(GEO.sphere, P.glow, [0, cy - t * 0.86, cz], [0, 0, 0], R * 0.02);
    // RCS thruster blocks around the rim
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
      B.add(GEO.box, P.trim, [Math.cos(a) * R * 0.97, cy, cz + Math.sin(a) * R * 0.97], [0, -a, 0], [R * 0.05, t * 0.22, R * 0.08]);
    }
    // swept neck joining disc and hull
    const neckTop = cy - t * 0.3, hullTop = maxH * 0.7;
    const zN = cz + R * 0.35;
    const neck = [
      { z: zN - R * 0.25, w: R * 0.07, h: t * 0.35, y: neckTop, e: 0.45 },
      { z: zN + R * 0.15, w: R * 0.08, h: (neckTop - hullTop) * 0.45 + t * 0.3, y: (neckTop + hullTop) / 2, e: 0.4 },
      { z: zN + R * 0.6, w: R * 0.1, h: t * 0.45, y: hullTop, e: 0.45 },
      { z: zN + R * 0.85, w: R * 0.06, h: t * 0.3, y: hullTop - t * 0.1, e: 0.5 },
    ];
    B.add(loft(neck, 18, panel), P.hull);
    B.add(scaleUV(GEO.box, R * 0.165 / 60, 3), P.windows, [0, (neckTop + hullTop) / 2, zN + R * 0.15], [0, 0, 0], [R * 0.165, (neckTop - hullTop) * 0.5, R * 0.04]);
    disc = { R, t, cz, cy };
  }

  // window strips along the flanks
  if (d.windows && L >= 22) {
    const rows = L > 120 ? 4 : big ? 3 : 1;
    for (let r = 0; r < rows; r++) for (const side of [-1, 1]) {
      const sec = sectionAt(secs, L * 0.02);
      const wl = L * (d.hull === 'explorer' ? 0.6 : 0.45);
      B.add(winStrip(wl), P.windows, [side * sec.w * 0.99, (sec.y || 0) + sec.h * (0.3 - r * 0.2), L * 0.04], [0, 0, 0], [L * 0.003, Math.max(0.12, L * 0.0045), wl]);
    }
  }

  // ---- wings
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
      B.add(GEO.box, P.accent, [side * (maxW * 0.7 + span * 0.55), tilt * maxH * 0.6 + thick * 1.1, wz + chord * 0.1], [0, side * (d.wings === 'forward' ? 0.5 : -0.45), side * tilt * 0.9], [span * 0.5, thick * 0.4, chord * 0.12]);
      const tip = [side * (maxW * 0.7 + span * 0.98), tilt * maxH * 0.6 + tilt * span * 0.75, wz + chord * (d.wings === 'forward' ? -0.4 : 0.42)];
      wingTips.push({ pos: tip, side });
      if (L < 25 && d.wings !== 'stub') B.add(GEO.cyl8, P.dark, [tip[0] * 0.92, tip[1], tip[2] - chord * 0.5], [Math.PI / 2, 0, 0], [L * 0.012, chord * 0.9, L * 0.012]);
    }
  }

  // ---- side pods
  if (d.pods) {
    for (const side of [-1, 1]) {
      const podLen = L * 0.3;
      B.add(loft([
        { z: -podLen / 2, w: maxW * 0.12, h: maxW * 0.12, e: 0.8 }, { z: -podLen * 0.4, w: maxW * 0.25, h: maxW * 0.25, e: 0.6 },
        { z: podLen * 0.4, w: maxW * 0.25, h: maxW * 0.25, e: 0.6 }, { z: podLen / 2, w: maxW * 0.2, h: maxW * 0.2, e: 0.6 },
      ], 14, panel), P.accent, [side * maxW * 1.15, -maxH * 0.2, L * 0.12]);
      B.add(GEO.box, P.truss, [side * maxW * 0.95, -maxH * 0.2, L * 0.12], [0, 0, 0], [maxW * 0.4, maxW * 0.06, podLen * 0.5]);
    }
  }

  // ---- warp nacelles on pylons
  const nacellePts = [];
  const nN = Math.min(4, d.nacelles || 0);
  if (nN >= 2) {
    const s = THREE.MathUtils.clamp(d.nacelleSize ?? 1, 0.5, 1.5);
    const nl = Math.min(L * 0.62, L * 0.5 * s);
    const nr = L * 0.03 * s + 0.25;
    const cfgs = [];
    const side = maxW + nr * 2.4 + L * 0.07;
    const yOf = (m) => (m === 'above' ? maxH + L * 0.1 : m === 'below' ? -maxH - L * 0.07 : maxH * 0.2);
    if (nN === 2) cfgs.push([1, yOf(d.nacelleMount)], [-1, yOf(d.nacelleMount)]);
    else cfgs.push([1, yOf('above')], [-1, yOf('above')], [1, yOf('below')], [-1, yOf('below')]);
    const nz = sternZ - nl * 0.5 + L * 0.06;
    for (const [sd, ny] of cfgs) {
      const nx = sd * side * (nN === 4 ? 0.92 : 1);
      const ns = [
        { z: -nl / 2, w: nr * 0.5, h: nr * 0.5, e: 0.9 }, { z: -nl / 2 + nr * 0.8, w: nr * 0.95, h: nr * 0.95, e: 0.8 },
        { z: -nl * 0.2, w: nr, h: nr * 1.05, e: 0.65 }, { z: nl * 0.35, w: nr, h: nr * 1.05, e: 0.65 },
        { z: nl / 2 - nr * 0.4, w: nr * 0.85, h: nr * 0.85, e: 0.75 }, { z: nl / 2, w: nr * 0.45, h: nr * 0.45, e: 0.9 },
      ];
      B.add(loft(ns, 20, panel), P.hull, [nx, ny, nz]);
      // glowing coil grilles on both sides + top trim
      const coils = 7;
      for (let c = 0; c < coils; c++) {
        const cz = nz - nl * 0.26 + (c / (coils - 1)) * nl * 0.62;
        for (const g of [-1, 1]) B.add(GEO.box, P.grille, [nx + g * nr * 0.985, ny, cz], [0, 0, 0], [nr * 0.05, nr * 0.32, nl * 0.065]);
      }
      B.add(GEO.box, P.dark, [nx, ny - nr * 0.98, nz + nl * 0.05], [0, 0, 0], [nr * 0.45, nr * 0.06, nl * 0.6]);
      B.add(GEO.box, P.accent, [nx, ny + nr * 1.02, nz + nl * 0.05], [0, 0, 0], [nr * 0.22, nr * 0.05, nl * 0.7]);
      // forward energy collector
      B.add(GEO.sphere, P.glow, [nx, ny, nz - nl / 2 + nr * 0.55], [0, 0, 0], [nr * 0.72, nr * 0.72, nr * 0.9]);
      // swept pylon from hull to nacelle (two struts for strength on big ships)
      const attachY = ny > maxH * 0.5 ? maxH * 0.6 : ny < -maxH * 0.5 ? -maxH * 0.6 : 0;
      const hz = nz + nl * 0.18;
      const hs = sectionAt(secs, hz);
      B.between(P.hull, [sd * hs.w * 0.8, attachY, hz + L * 0.03], [nx - sd * nr * 0.6, ny, nz + nl * 0.05], Math.max(0.15, nr * 0.35), nl * 0.28);
      if (L > 100) B.between(P.trim, [sd * hs.w * 0.8, attachY, hz + L * 0.09], [nx - sd * nr * 0.6, ny, nz + nl * 0.22], Math.max(0.12, nr * 0.25), nl * 0.12);
      nacellePts.push([nx, ny, nz + nl / 2]);
    }
  }

  // ---- tail fins
  for (let i = 0; i < (d.fins || 0); i++) {
    const fx = d.fins === 1 ? 0 : (i ? 1 : -1) * maxW * 0.45;
    const fs = new THREE.Shape();
    const fh = maxH * (L < 25 ? 2.2 : 1.4), fc = L * 0.2;
    fs.moveTo(0, 0); fs.lineTo(fc, 0); fs.lineTo(fc * 0.95, fh); fs.lineTo(fc * 0.6, fh); fs.closePath();
    const fg = new THREE.ExtrudeGeometry(fs, { depth: Math.max(0.12, L * 0.008), bevelEnabled: false });
    fg.rotateY(-Math.PI / 2);
    B.add(fg, P.trim, [fx, maxH * 0.6, sternZ - fc * 1.05], [0, 0, d.fins === 1 ? 0 : (i ? -0.3 : 0.3)]);
  }

  // ---- sublight engines at the stern
  const nEng = Math.max(1, d.engines | 0);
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
  const podEngines = L < 25 && d.wings !== 'none' && d.wings !== 'x' && nEng >= 2 && nN === 0;
  if (podEngines) {
    for (const side of [-1, 1]) {
      const px = side * maxW * 1.35, pr = maxW * 0.32;
      B.add(loft([{ z: -L * 0.12, w: pr * 0.4, h: pr * 0.4, e: 0.8 }, { z: -L * 0.05, w: pr, h: pr, e: 0.8 }, { z: L * 0.3, w: pr, h: pr, e: 0.8 }], 16, panel), P.accent, [px, 0, L * 0.12]);
      B.add(GEO.box, P.glow, [px + side * pr * 0.95, 0, L * 0.2], [0, 0, 0], [L * 0.004, pr * 0.25, L * 0.25]);
      placeEngine(px, 0, L * 0.12 + L * 0.3 + pr * 1.1, pr * 0.85);
    }
    placeEngine(0, stern.y || 0, sternZ + engR * 1.2, engR * 0.8);
  } else {
    for (const [x, y] of engPos) placeEngine(x, y, sternZ + engR * 1.2, engR);
  }
  // nacelle exhaust glow
  for (const [x, y, z] of nacellePts) {
    const f = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: P.glowColor.clone().multiplyScalar(1.2), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true, opacity: 0.6 }));
    f.position.set(x, y, z);
    f.userData.base = L * 0.04;
    group.add(f); flames.push(f);
  }

  // ---- turrets (on the hull and, for disc ships, on the disc terrace)
  const gunPoints = [];
  const nT = d.turrets | 0;
  const tr = Math.max(0.35, L * (disc ? 0.012 : 0.018));
  const turret = (x, y, z) => {
    B.add(GEO.cyl, P.dark, [x, y, z], [0, 0, 0], [tr * 1.3, tr * 0.5, tr * 1.3]);
    B.add(GEO.dome, P.accent, [x, y + tr * 0.25, z], [0, 0, 0], [tr, tr * 0.8, tr * 1.1]);
    for (const b of [-1, 1]) B.add(GEO.cyl8, P.truss, [x + b * tr * 0.35, y + tr * 0.45, z - tr * 1.4], [Math.PI / 2, 0, 0], [tr * 0.13, tr * 2.2, tr * 0.13]);
    gunPoints.push(new THREE.Vector3(x, y + tr * 0.45, z - tr * 2.5));
  };
  const onDisc = disc ? Math.ceil(nT / 2) : 0;
  for (let i = 0; i < onDisc; i++) {
    const a = Math.PI * 0.5 + (i / Math.max(1, onDisc)) * Math.PI * 2 + Math.PI / onDisc;
    turret(Math.cos(a) * disc.R * 0.78, disc.cy + disc.t * 0.43, disc.cz + Math.sin(a) * disc.R * 0.78);
  }
  const hullT = nT - onDisc;
  for (let i = 0; i < hullT; i++) {
    const t = hullT === 1 ? 0.5 : i / (hullT - 1);
    const z = THREE.MathUtils.lerp(disc ? 0 : -L * 0.3, L * 0.32, t);
    const s = sectionAt(secs, z);
    const sd = hullT > 3 ? (i % 2 ? 1 : -1) : 0;
    turret(sd * s.w * 0.45, (s.y || 0) + s.h * (sd ? 0.8 : 1.05), z);
  }
  const nose = disc ? new THREE.Vector3(0, disc.cy, disc.cz - disc.R) : new THREE.Vector3(0, secs[1].y || 0, noseZ - L * 0.02);
  if (gunPoints.length === 0 || def.stats.guns > gunPoints.length) {
    if (wingTips.length && L < 25) for (const w of wingTips.slice(0, 2)) gunPoints.push(new THREE.Vector3(w.pos[0] * 0.92, w.pos[1], w.pos[2] - L * 0.25));
    else gunPoints.push(nose.clone());
  }

  // ---- greebles
  const nG = Math.round(THREE.MathUtils.clamp(L * 0.9, 8, 140) * detail);
  for (let i = 0; i < nG; i++) {
    const z = THREE.MathUtils.lerp(noseZ + L * 0.1, sternZ - L * 0.05, rand());
    const s = sectionAt(secs, z);
    const top = rand() < 0.65;
    const side = rand() < 0.5 ? -1 : 1;
    const gw = L * (0.008 + rand() * 0.025), gh = L * (0.003 + rand() * 0.01), gl = L * (0.01 + rand() * 0.05);
    const pos = top ? [side * s.w * rand() * 0.55, (s.y || 0) + s.h * 0.92, z] : [side * s.w * 0.93, (s.y || 0) + (rand() - 0.6) * s.h * 0.6, z];
    B.add(GEO.box, rand() < 0.3 ? P.accent : P.dark, pos, top ? [0, 0, 0] : [0, 0, Math.PI / 2], [gw, gh, gl]);
  }

  // carrier deck
  if (d.hull === 'carrier') {
    B.add(GEO.box, P.dark, [0, maxH * 1.02, 0], [0, 0, 0], [maxW * 1.4, L * 0.006, L * 0.82]);
    for (const sd of [-1, 1]) B.add(GEO.box, P.glow, [sd * maxW * 0.65, maxH * 1.03, 0], [0, 0, 0], [L * 0.004, L * 0.003, L * 0.8]);
    B.add(GEO.box, P.glow, [0, 0, noseZ - 0.1], [0, 0, 0], [maxW * 1.1, maxH * 0.6, L * 0.004]);
  }

  // ---- running lights
  const lights = [];
  const addLight = (mat, p, s) => { const m = new THREE.Mesh(GEO.sphere, mat); m.position.set(...p); m.scale.setScalar(s); group.add(m); lights.push(m); };
  const ls = Math.max(0.18, L * 0.006);
  if (disc) { addLight(P.green, [disc.R, disc.cy, disc.cz], ls); addLight(P.red, [-disc.R, disc.cy, disc.cz], ls); }
  else if (wingTips.length) for (const w of wingTips.slice(0, 2)) addLight(w.side > 0 ? P.green : P.red, w.pos, ls);
  else { addLight(P.green, [maxW, 0, L * 0.1], ls); addLight(P.red, [-maxW, 0, L * 0.1], ls); }
  addLight(P.white, [0, maxH + 0.2, sternZ - L * 0.1], ls * 0.8);

  B.build(group, shadows);

  // ---- name & registry decals
  if (decals && ship && (ship.name || ship.registry) && L >= 12) {
    const tex = decalTexture(ship.name, ship.registry, paint.hull);
    const dm = new THREE.MeshStandardMaterial({ map: tex, transparent: true, alphaTest: 0.1, roughness: 0.6, metalness: 0.2, polygonOffset: true, polygonOffsetFactor: -4, depthWrite: false });
    const decal = (w, h, pos, rot) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), dm); m.position.set(...pos); m.rotation.set(...rot); group.add(m); };
    if (disc) {
      decal(disc.R * 0.75, disc.R * 0.12, [0, disc.cy + disc.t * 0.425 + 0.02, disc.cz - disc.R * 0.68], [-Math.PI / 2, 0, 0]);
      decal(disc.R * 0.75, disc.R * 0.12, [0, disc.cy + disc.t * 0.425 + 0.02, disc.cz + disc.R * 0.68], [-Math.PI / 2, 0, Math.PI]);
    }
    const z = L * (disc ? 0.15 : -0.04);
    const s = sectionAt(secs, z);
    const w = Math.min(L * 0.3, s.w * 6), h = w * 0.16;
    for (const sd of [-1, 1]) decal(w, h, [sd * (s.w * 1.015 + 0.03), (s.y || 0) + s.h * 0.15, z], [0, sd * Math.PI / 2, 0]);
  }

  const light = new THREE.PointLight(P.glowColor, 0, L * 3 + 30, 2);
  light.position.set(0, 0, sternZ + engR * 3);
  group.add(light);

  const width = Math.max(maxW * 2, disc ? disc.R * 2 : 0, nacellePts.length ? Math.abs(nacellePts[0][0]) * 2 : 0);
  group.userData = { flames, light, lights, gunPoints, nose, length: L, radius: Math.max(L * 0.42, width * 0.5), width, mats: P };
  return group;
}

export function disposeModel(model) {
  model.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.material && o.material.map && o.material.map.isCanvasTexture && o.material.map !== makeGlowTexture()) o.material.map.dispose();
  });
}

// Vorr raiders reuse the builder with a hostile paint scheme.
export const RAIDER_DEFS = {
  raider: { id: 'vorr-raider', length: 15, stats: { guns: 1 }, design: { hull: 'wedge', engines: 2, wings: 'forward', turrets: 0, fins: 2 } },
  marauder: { id: 'vorr-marauder', length: 32, stats: { guns: 2 }, design: { hull: 'wedge', engines: 3, wings: 'delta', turrets: 2, fins: 2 } },
  warden: { id: 'vorr-warden', length: 70, stats: { guns: 3 }, design: { hull: 'arrow', engines: 4, wings: 'forward', turrets: 4, fins: 2, tower: true } },
};
export const RAIDER_PAINT = { hull: '#4a3a36', accent: '#7a1f1f', trim: '#2a2220', glow: '#ff3b2f', finish: 'satin' };

export function buildRaiderModel(kind) {
  return buildShipModel(RAIDER_DEFS[kind], RAIDER_PAINT, { shadows: false, decals: false });
}
