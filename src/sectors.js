import * as THREE from 'three';
import { LOCATIONS, OUTPOSTS, rarityOf } from './data.js';
import { MODULE_BUILDERS, makeGlowTexture, materials, mergeStatic } from './models.js';
import { buildShipModel } from './shipmodels.js';
import { mulberry32 } from './noise.js';

const glowSprite = (color, size, opacity = 1) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeGlowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true, opacity }));
  s.scale.setScalar(size);
  return s;
};

const CHEST_COLORS = {
  common: new THREE.Color(1.6, 1.7, 1.9),
  rare: new THREE.Color(0.5, 1.4, 3.2),
  epic: new THREE.Color(1.8, 0.8, 3.2),
  legendary: new THREE.Color(3.2, 2.2, 0.5),
  mythic: new THREE.Color(3.4, 0.4, 0.8),
};

export function chestModel(tier) {
  const M = materials();
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(6, 4, 4), M.dark); body.castShadow = true; g.add(body);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(6.2, 1, 4.2), M.hull); lid.position.y = 2.4; g.add(lid);
  const glowMat = new THREE.MeshBasicMaterial({ color: CHEST_COLORS[tier], toneMapped: false });
  for (const x of [-3.05, 3.05]) { const e = new THREE.Mesh(new THREE.BoxGeometry(0.2, 4.4, 4.4), glowMat); e.position.x = x; g.add(e); }
  const band = new THREE.Mesh(new THREE.BoxGeometry(6.3, 0.3, 4.3), glowMat); band.position.y = 1.8; g.add(band);
  const halo = glowSprite(CHEST_COLORS[tier].clone().multiplyScalar(0.6), 22, 0.8);
  g.add(halo);
  g.userData.halo = halo;
  return g;
}

function outpostModel(type) {
  const g = new THREE.Group();
  const M = materials();
  const core = new THREE.Mesh(new THREE.CylinderGeometry(12, 12, 30, 24), M.hull); core.castShadow = true; g.add(core);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(26, 2.4, 12, 64), M.windows); ring.rotation.x = Math.PI / 2; g.add(ring);
  const parts = {
    colony: ['habitat', 'refinery', 'solar', 'solar'],
    extractor: ['reactor', 'sensor', 'refinery', 'solar'],
    salvage: ['shipyard', 'habitat', 'solar', 'turret'],
    research: ['sensor', 'shield', 'habitat', 'reactor'],
  }[type];
  parts.forEach((p, i) => {
    const a = (i / parts.length) * Math.PI * 2;
    const arm = new THREE.Mesh(new THREE.BoxGeometry(34, 2, 2), M.truss); arm.position.set(Math.cos(a) * 17, 0, -Math.sin(a) * 17); arm.rotation.y = a; g.add(arm);
    const m = MODULE_BUILDERS[p]();
    m.position.set(Math.cos(a) * 42, 0, -Math.sin(a) * 42);
    m.rotation.y = a;
    g.add(m);
  });
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.2, 10, 8), M.glowGreen); beacon.position.y = 22; g.add(beacon);
  mergeStatic(g, [ring]);
  g.userData.ring = ring;
  return g;
}

function siteMarker() {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(40, 0.8, 8, 96), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.6, 1.2), toneMapped: false, transparent: true, opacity: 0.7 }));
  ring.rotation.x = Math.PI / 2; g.add(ring);
  const col = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 120, 8, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.6, 1.2), toneMapped: false, transparent: true, opacity: 0.35, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(col);
  g.userData.ring = ring;
  return g;
}

function nebula(rand) {
  const g = new THREE.Group();
  const colors = [new THREE.Color(0.9, 0.25, 0.6), new THREE.Color(0.3, 0.4, 1.0), new THREE.Color(0.2, 0.8, 0.9), new THREE.Color(1.0, 0.45, 0.3)];
  for (let i = 0; i < 60; i++) {
    const c = colors[Math.floor(rand() * colors.length)].clone().multiplyScalar(0.25 + rand() * 0.3);
    const s = glowSprite(c, 1500 + rand() * 4500, 0.5);
    s.material.toneMapped = true;
    s.position.set((rand() - 0.5) * 9000, (rand() - 0.5) * 3500, (rand() - 0.5) * 9000);
    g.add(s);
  }
  return g;
}

function vorrNest() {
  const M = materials();
  const g = new THREE.Group();
  const mat = M.raiderHull;
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(90, 1), mat); core.scale.set(1, 1.6, 1); g.add(core);
  for (let i = 0; i < 10; i++) {
    const spike = new THREE.Mesh(new THREE.ConeGeometry(14, 160, 6), mat);
    const dir = new THREE.Vector3().randomDirection();
    spike.position.copy(dir).multiplyScalar(110);
    spike.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.add(spike);
    const l = new THREE.Mesh(new THREE.SphereGeometry(4, 8, 6), M.glowRed); l.position.copy(dir).multiplyScalar(190); g.add(l);
  }
  g.add(glowSprite(new THREE.Color(3, 0.3, 0.2), 600, 0.6));
  return g;
}

export class Sectors {
  constructor(scene) {
    this.scene = scene;
    this.groups = {};
    this.chests = [];
    this.outpostObjs = {};
    this.markers = {};
    const rand = mulberry32(9001);
    for (const loc of LOCATIONS) {
      const g = new THREE.Group();
      g.position.set(...loc.pos);
      scene.add(g);
      this.groups[loc.id] = g;
      if (loc.outpost) {
        const m = siteMarker();
        m.position.set(0, -60, 900);
        g.add(m);
        this.markers[loc.id] = m;
      }
    }

    // Derelict Graveyard: broken hulks of old warships
    const wreckPaint = { hull: '#4b4a47', accent: '#5a3c2a', glow: '#000000' };
    const wreckDefs = [
      { id: 'w1', length: 260, stats: { guns: 0 }, design: { hull: 'brick', engines: 6, wings: 'stub', turrets: 8, fins: 2, tower: true, pods: true } },
      { id: 'w2', length: 150, stats: { guns: 0 }, design: { hull: 'arrow', engines: 4, wings: 'stub', turrets: 6, fins: 2, tower: true } },
      { id: 'w3', length: 90, stats: { guns: 0 }, design: { hull: 'wedge', engines: 3, wings: 'delta', turrets: 4, fins: 2 } },
      { id: 'w4', length: 200, stats: { guns: 0 }, design: { hull: 'carrier', engines: 5, wings: 'none', turrets: 6, fins: 1, tower: true } },
    ];
    this.wrecks = [];
    wreckDefs.forEach((d, i) => {
      const m = buildShipModel(d, wreckPaint, { shadows: false });
      m.userData.flames.forEach((f) => (f.visible = false));
      m.userData.lights.forEach((l) => (l.visible = false));
      m.position.set((rand() - 0.5) * 2200, (rand() - 0.5) * 500, (rand() - 0.5) * 2200);
      m.rotation.set(rand() * 1.2 - 0.6, rand() * 6, rand() * 2 - 1);
      this.groups.wrecks.add(m);
      this.wrecks.push({ mesh: m, radius: d.length * 0.35, spin: (rand() - 0.5) * 0.01 });
    });

    // Veil Nebula
    // the nebula stays visible from anywhere (it's part of the sky); everything else is culled by distance
    const neb = nebula(rand);
    neb.position.copy(this.groups.veil.position);
    scene.add(neb);
    const nest = vorrNest();
    nest.position.set(1200, 100, -1500);
    this.groups.veil.add(nest);
    this.nest = nest;

    // chests placed at locations
    const chestSpots = [
      ['home', 'common', 2], ['ice', 'rare', 3], ['ice', 'common', 2], ['moon', 'common', 3],
      ['wrecks', 'rare', 4], ['wrecks', 'epic', 2], ['wrecks', 'common', 3], ['veil', 'epic', 2], ['veil', 'legendary', 1],
    ];
    for (const [loc, tier, n] of chestSpots) {
      for (let i = 0; i < n; i++) {
        const c = chestModel(tier);
        const spread = loc === 'home' ? 1400 : 2200;
        const local = new THREE.Vector3((rand() - 0.5) * spread, (rand() - 0.5) * 300, (rand() - 0.5) * spread);
        if (loc === 'home' && local.length() < 500) local.setLength(600 + rand() * 600);
        c.position.copy(local);
        this.groups[loc].add(c);
        this.chests.push({ mesh: c, tier, loc, respawn: 0, spin: 0.3 + rand() * 0.4, rarity: rarityOf(tier) });
      }
    }
  }

  worldPos(locId, out = new THREE.Vector3()) {
    const l = LOCATIONS.find((x) => x.id === locId);
    return out.set(...l.pos);
  }

  siteWorldPos(locId, out = new THREE.Vector3()) {
    return this.markers[locId] ? this.markers[locId].getWorldPosition(out) : this.worldPos(locId, out);
  }

  syncOutposts(state) {
    for (const loc of LOCATIONS) {
      if (!loc.outpost) continue;
      const o = state.outposts[loc.id];
      const marker = this.markers[loc.id];
      if (o && !this.outpostObjs[loc.id]) {
        const m = outpostModel(o.type);
        m.position.copy(marker.position);
        this.groups[loc.id].add(m);
        this.outpostObjs[loc.id] = m;
      } else if (!o && this.outpostObjs[loc.id]) {
        this.groups[loc.id].remove(this.outpostObjs[loc.id]);
        delete this.outpostObjs[loc.id];
      }
      if (this.outpostObjs[loc.id]) this.outpostObjs[loc.id].scale.setScalar(1 + ((o?.level || 1) - 1) * 0.1);
      marker.visible = !o;
    }
  }

  update(dt, t, cameraPos) {
    for (const [id, g] of Object.entries(this.groups)) {
      // home's contents are near the starbase; other locations are hidden when you're far away
      g.visible = id === 'home' || g.position.distanceToSquared(cameraPos) < 18000 * 18000;
    }
    for (const c of this.chests) {
      if (c.respawn > 0) {
        c.respawn -= dt;
        if (c.respawn <= 0) c.mesh.visible = true;
        continue;
      }
      // only animate chests near the camera
      if (c.mesh.visible && c.mesh.getWorldPosition(_tmp).distanceToSquared(cameraPos) < 6000 * 6000) {
        c.mesh.rotation.y += dt * c.spin;
        c.mesh.position.y += Math.sin(t * 0.8 + c.spin * 10) * dt * 1.5;
        c.mesh.userData.halo.material.opacity = 0.5 + 0.3 * Math.sin(t * 3 + c.spin * 20);
      }
    }
    for (const w of this.wrecks) w.mesh.rotation.y += w.spin * dt;
    for (const m of Object.values(this.markers)) m.userData.ring.rotation.z += dt * 0.4;
    for (const o of Object.values(this.outpostObjs)) o.userData.ring.rotation.z += dt * 0.15;
    if (this.nest) this.nest.rotation.y += dt * 0.02;
  }

  nearestChest(pos, maxDist) {
    let best = null, bd = maxDist;
    for (const c of this.chests) {
      if (!c.mesh.visible) continue;
      const d = c.mesh.getWorldPosition(_tmp).distanceTo(pos);
      if (d < bd) { bd = d; best = c; }
    }
    return best ? { chest: best, dist: bd } : null;
  }

  takeChest(c) {
    c.mesh.visible = false;
    c.respawn = 300 + Math.random() * 300;
  }
}

const _tmp = new THREE.Vector3();
export { OUTPOSTS };
