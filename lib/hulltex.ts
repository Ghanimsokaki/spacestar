"use client";

/**
 * Procedural starship hull textures — panel plating, seams, weathering,
 * and emissive window rows. Generated once on a canvas and shared by
 * every ship (player, peers, enemies tint them via material.color).
 * No external assets: everything is drawn at runtime.
 */

import * as THREE from "three";

export interface HullTextures {
  /** grayscale plating albedo — tint with material.color */
  albedo: THREE.CanvasTexture;
  /** roughness variation: polished plates vs matte seams */
  rough: THREE.CanvasTexture;
  /** black with warm window rows near the equator (emissiveMap) */
  windows: THREE.CanvasTexture;
}

let cache: HullTextures | null = null;

/** deterministic PRNG so every install draws the identical hull */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SIZE = 512;

function makeAlbedo(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const ctx = c.getContext("2d")!;
  const rnd = mulberry32(0xc0ffee);

  // near-white base so material.color tints cleanly
  ctx.fillStyle = "#f2f2f4";
  ctx.fillRect(0, 0, SIZE, SIZE);

  // large hull plates with subtle luminance variation
  for (let i = 0; i < 260; i++) {
    const w = 28 + rnd() * 96;
    const h = 18 + rnd() * 64;
    const x = rnd() * SIZE;
    const y = rnd() * SIZE;
    const v = 226 + Math.floor(rnd() * 29); // 226..254
    ctx.fillStyle = `rgb(${v},${v},${v + 2})`;
    ctx.fillRect(x, y, w, h);
  }

  // primary panel grid (structural seams)
  ctx.strokeStyle = "rgba(96,100,110,0.6)";
  ctx.lineWidth = 2;
  for (let x = 0; x <= SIZE; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, SIZE);
    ctx.stroke();
  }
  for (let y = 0; y <= SIZE; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(SIZE, y + 0.5);
    ctx.stroke();
  }

  // fine sub-seams
  ctx.strokeStyle = "rgba(140,144,154,0.45)";
  ctx.lineWidth = 1;
  for (let i = 0; i < 90; i++) {
    const horiz = rnd() > 0.5;
    const p = Math.floor(rnd() * SIZE);
    const a = Math.floor(rnd() * SIZE);
    const len = 24 + rnd() * 120;
    ctx.beginPath();
    if (horiz) {
      ctx.moveTo(a, p + 0.5);
      ctx.lineTo(a + len, p + 0.5);
    } else {
      ctx.moveTo(p + 0.5, a);
      ctx.lineTo(p + 0.5, a + len);
    }
    ctx.stroke();
  }

  // Aztec-style alternating blocks (the classic Trek hull quilt)
  for (let gy = 0; gy < SIZE; gy += 32) {
    for (let gx = 0; gx < SIZE; gx += 32) {
      if (((gx / 32 + gy / 32) | 0) % 2 === 0 && rnd() > 0.35) {
        ctx.fillStyle = `rgba(255,255,255,${0.05 + rnd() * 0.06})`;
        ctx.fillRect(gx, gy, 32, 32);
      } else if (rnd() > 0.7) {
        ctx.fillStyle = `rgba(180,184,196,${0.06 + rnd() * 0.07})`;
        ctx.fillRect(gx, gy, 32, 32);
      }
    }
  }

  // weathering streaks (space-grime behind panel lines)
  for (let i = 0; i < 46; i++) {
    const x = rnd() * SIZE;
    const y = rnd() * SIZE;
    const len = 20 + rnd() * 80;
    const g = ctx.createLinearGradient(x, y, x, y + len);
    g.addColorStop(0, "rgba(120,118,110,0.16)");
    g.addColorStop(1, "rgba(120,118,110,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 3 + rnd() * 5, len);
  }

  // rivet dots along primary seams
  ctx.fillStyle = "rgba(80,84,94,0.55)";
  for (let x = 0; x <= SIZE; x += 64) {
    for (let y = 8; y < SIZE; y += 24) {
      if (rnd() > 0.4) ctx.fillRect(x - 1, y, 2, 2);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 8;
  return tex;
}

function makeRough(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const ctx = c.getContext("2d")!;
  const rnd = mulberry32(0xbeef01);

  // base: semi-polished plates (~0.42)
  ctx.fillStyle = "#6b6b6b";
  ctx.fillRect(0, 0, SIZE, SIZE);

  // plate-to-plate roughness variation
  for (let i = 0; i < 240; i++) {
    const w = 30 + rnd() * 90;
    const h = 20 + rnd() * 60;
    const v = 78 + Math.floor(rnd() * 60); // 78..138
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(rnd() * SIZE, rnd() * SIZE, w, h);
  }

  // seams are rougher (dull matte lines)
  ctx.strokeStyle = "rgba(190,190,190,0.85)";
  ctx.lineWidth = 2;
  for (let x = 0; x <= SIZE; x += 64) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, SIZE);
    ctx.stroke();
  }
  for (let y = 0; y <= SIZE; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(SIZE, y + 0.5);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 8;
  return tex;
}

function makeWindows(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = SIZE;
  const ctx = c.getContext("2d")!;
  const rnd = mulberry32(0x11ce11);

  ctx.fillStyle = "#000000";
  ctx.fillRect(0, 0, SIZE, SIZE);

  // window rows concentrated near the equator (v=0.5): on a sphere that is
  // the rim of the saucer; on a cylinder it is the mid-hull band.
  const bands = [216, 236, 256, 276, 296];
  for (const y of bands) {
    for (let x = 4; x < SIZE; x += 13) {
      if (rnd() < 0.22) continue; // dark windows here and there
      const warm = rnd() > 0.25;
      ctx.fillStyle = warm
        ? `rgba(255,${210 + Math.floor(rnd() * 40)},${150 + Math.floor(rnd() * 60)},1)`
        : `rgba(${170 + Math.floor(rnd() * 50)},${215 + Math.floor(rnd() * 40)},255,1)`;
      const h = 5 + Math.floor(rnd() * 3);
      ctx.fillRect(x, y, 5, h);
    }
  }

  // a few brighter viewports / airlock lights
  for (let i = 0; i < 26; i++) {
    const x = rnd() * SIZE;
    const y = 214 + rnd() * 88;
    ctx.fillStyle = "#fff6dd";
    ctx.fillRect(x, y, 7, 7);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function getHullTextures(): HullTextures {
  if (cache) return cache;
  cache = { albedo: makeAlbedo(), rough: makeRough(), windows: makeWindows() };
  return cache;
}
