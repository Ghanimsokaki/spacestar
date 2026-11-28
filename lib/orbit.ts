import * as THREE from "three";
import type { PlanetDef } from "./types";
import { PLANETS } from "./planets";

/**
 * Shared analytic functions so rendering and gameplay logic always agree
 * on where a planet / outpost / chest is at simulation time `t`.
 */

const _tmp = new THREE.Vector3();

export function planetPositionAt(def: PlanetDef, t: number, out = new THREE.Vector3()): THREE.Vector3 {
  const a = def.orbitPhase + t * def.orbitSpeed;
  out.set(Math.cos(a) * def.orbitRadius, 0, Math.sin(a) * def.orbitRadius);
  // small inclination per planet for depth
  out.y = Math.sin(a * 0.7 + def.seed) * def.orbitRadius * 0.045;
  return out;
}

export function planetRotationAt(def: PlanetDef, t: number): number {
  return def.orbitPhase + t * def.orbitSpeed;
}

/** Outpost world position: planet center + offset rotated with planet spin */
export function outpostPositionAt(
  def: PlanetDef,
  t: number,
  out = new THREE.Vector3()
): THREE.Vector3 {
  planetPositionAt(def, t, out);
  const spin = t * def.rotationSpeed + def.seed;
  const [ox, oy, oz] = def.outpost!.offset;
  const d = def.radius * 1.55;
  // place station above surface, slowly orbiting with planet spin
  const cx = Math.cos(spin) * d;
  const cz = Math.sin(spin) * d;
  out.x += cx * 0.75 + ox * d * 0.25;
  out.y += oy * d + 6;
  out.z += cz * 0.75 + oz * d * 0.25;
  return out;
}

/** Salvage chest positions derived deterministically per planet */
export function chestPositionsAt(
  def: PlanetDef,
  t: number,
  out: THREE.Vector3[]
): THREE.Vector3[] {
  const center = planetPositionAt(def, t, _tmp);
  const n = out.length;
  const spin = t * def.rotationSpeed * 0.6 + def.seed;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + def.seed * 1.7 + spin;
    const r = def.radius * 1.9 + ((i * 37 + def.seed * 13) % 40);
    const y = Math.sin(a * 1.7 + def.seed) * def.radius * 0.8;
    out[i].set(
      center.x + Math.cos(a) * r,
      center.y + y,
      center.z + Math.sin(a) * r
    );
  }
  return out;
}

export const PLANET_BY_ID: Record<string, PlanetDef> = Object.fromEntries(
  PLANETS.map((p) => [p.id, p])
);

/** Nearest surface-safe spawn: point outside planet */
export function safeSpawnNear(def: PlanetDef, t: number): THREE.Vector3 {
  const p = planetPositionAt(def, t);
  const dir = p.clone().normalize();
  if (dir.lengthSq() < 0.001) dir.set(0, 1, 0);
  return p.add(dir.multiplyScalar(def.radius * 2.2 + 40));
}
