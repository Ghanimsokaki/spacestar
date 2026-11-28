import type { PlanetDef } from "./types";

/**
 * The Sol unique star system: one G-type star, eight planets, moons,
 * rings, and an outpost on most worlds. Distances in "units" (1 unit ≈ 1 km).
 * Star at origin; planets orbit on XZ plane with slight inclinations via tilt.
 */
export const PLANETS: PlanetDef[] = [
  {
    id: "p_cinder",
    name: "Cinder",
    type: "lava",
    radius: 26,
    orbitRadius: 150,
    orbitSpeed: 0.021,
    orbitPhase: 0.4,
    rotationSpeed: 0.04,
    tilt: 0.12,
    seed: 11,
    colors: {
      deep: "#1a0500",
      mid: "#8f2b0b",
      high: "#ff7b2d",
      atmo: "#ff5e1f",
      glow: "#ff4d00",
    },
    atmosphere: 0.55,
    danger: 1,
    description:
      "A young volcanic world still cooling. Mining rigs here pay well for escort work.",
    outpost: {
      id: "out_cinder",
      name: "Ember Relay",
      offset: [0, 1, 0],
      tier: 1,
    },
  },
  {
    id: "p_verdan",
    name: "Verdan",
    type: "terran",
    radius: 34,
    orbitRadius: 260,
    orbitSpeed: 0.015,
    orbitPhase: 2.1,
    rotationSpeed: 0.05,
    tilt: 0.41,
    seed: 22,
    colors: {
      deep: "#06254a",
      mid: "#1d6b3a",
      high: "#c9b47a",
      atmo: "#7ec8ff",
      cloud: "#ffffff",
    },
    atmosphere: 1,
    clouds: true,
    danger: 1,
    description:
      "Ocean worlds with floating colonies. The Crossroads Command outpost orbits here.",
    moons: [{ radius: 7, orbit: 78, speed: 0.14, color: "#9a9a9a" }],
    outpost: {
      id: "out_verdan",
      name: "Crossroads Command",
      offset: [0, 1, 0],
      tier: 1,
    },
  },
  {
    id: "p_aridis",
    name: "Aridis",
    type: "desert",
    radius: 30,
    orbitRadius: 380,
    orbitSpeed: 0.011,
    orbitPhase: 4.4,
    rotationSpeed: 0.035,
    tilt: 0.08,
    seed: 33,
    colors: {
      deep: "#4a2810",
      mid: "#b06a2c",
      high: "#e8c078",
      atmo: "#ffcf94",
    },
    atmosphere: 0.6,
    danger: 2,
    description:
      "Dust storms hide ancient ruins — and the raider cells that live in them.",
    outpost: {
      id: "out_aridis",
      name: "Dune Watch",
      offset: [0, 1, 0],
      tier: 2,
    },
  },
  {
    id: "p_ferrum",
    name: "Ferrum",
    type: "barren",
    radius: 24,
    orbitRadius: 500,
    orbitSpeed: 0.0085,
    orbitPhase: 0.9,
    rotationSpeed: 0.03,
    tilt: 0.03,
    seed: 44,
    colors: {
      deep: "#141414",
      mid: "#4d4d55",
      high: "#9b9ba6",
      atmo: "#6f6f7b",
    },
    atmosphere: 0.12,
    danger: 2,
    description:
      "A stripped metal core. Shipbreakers strip wrecks here for fun and profit.",
    rings: { inner: 40, outer: 62, color: "#8a8a94", opacity: 0.35 },
    outpost: {
      id: "out_ferrum",
      name: "Breakers' Yard",
      offset: [0, 1, 0],
      tier: 2,
    },
  },
  {
    id: "p_glacia",
    name: "Glacia",
    type: "ice",
    radius: 31,
    orbitRadius: 640,
    orbitSpeed: 0.0065,
    orbitPhase: 3.5,
    rotationSpeed: 0.04,
    tilt: 0.55,
    seed: 55,
    colors: {
      deep: "#0a2a4a",
      mid: "#3f7fa8",
      high: "#e8f6ff",
      atmo: "#bfe8ff",
      cloud: "#dff3ff",
    },
    atmosphere: 0.85,
    clouds: true,
    danger: 3,
    description: "Cryovolcanoes and ice caverns. Something hunts beneath the shelf.",
    moons: [
      { radius: 5, orbit: 66, speed: 0.18, color: "#c8c8d0" },
      { radius: 3.5, orbit: 88, speed: 0.12, color: "#a8a8b4" },
    ],
    outpost: {
      id: "out_glacia",
      name: "Frostline Station",
      offset: [0, 1, 0],
      tier: 3,
    },
  },
  {
    id: "p_mirage",
    name: "Mirage",
    type: "ocean",
    radius: 36,
    orbitRadius: 800,
    orbitSpeed: 0.005,
    orbitPhase: 5.6,
    rotationSpeed: 0.045,
    tilt: 0.29,
    seed: 66,
    colors: {
      deep: "#021a33",
      mid: "#0a4d8c",
      high: "#2fa4c7",
      atmo: "#66d9ff",
      cloud: "#ffffff",
    },
    atmosphere: 0.95,
    clouds: true,
    danger: 3,
    description:
      "Global ocean, floating cities, and a black market that never sleeps.",
    outpost: {
      id: "out_mirage",
      name: "Tidecaller Port",
      offset: [0, 1, 0],
      tier: 3,
    },
  },
  {
    id: "p_zyphos",
    name: "Zyphos",
    type: "gas",
    radius: 70,
    orbitRadius: 1040,
    orbitSpeed: 0.0034,
    orbitPhase: 1.7,
    rotationSpeed: 0.06,
    tilt: 0.22,
    seed: 77,
    colors: {
      deep: "#3d1f0a",
      mid: "#b56a2a",
      high: "#f0c987",
      atmo: "#ffd9a0",
    },
    atmosphere: 0.7,
    danger: 4,
    description:
      "A banded gas giant. Refinery platforms skim its upper atmosphere.",
    rings: { inner: 96, outer: 150, color: "#e0c9a0", opacity: 0.5 },
    moons: [
      { radius: 8, orbit: 170, speed: 0.1, color: "#d8c8a8" },
      { radius: 6, orbit: 205, speed: 0.07, color: "#9a8a78" },
    ],
    outpost: {
      id: "out_zyphos",
      name: "Skimmer Refinery",
      offset: [0, 1, 0],
      tier: 4,
    },
  },
  {
    id: "p_nyx",
    name: "Nyx",
    type: "toxic",
    radius: 28,
    orbitRadius: 1280,
    orbitSpeed: 0.0026,
    orbitPhase: 4.9,
    rotationSpeed: 0.03,
    tilt: 0.66,
    seed: 88,
    colors: {
      deep: "#121a06",
      mid: "#4e7a12",
      high: "#a8d94a",
      atmo: "#8aff5e",
      cloud: "#c8ff9a",
    },
    atmosphere: 0.8,
    clouds: true,
    danger: 5,
    description:
      "Corrosive clouds and hidden labs. The deepest outpost pays the most.",
    outpost: {
      id: "out_nyx",
      name: "Viper's Nest",
      offset: [0, 1, 0],
      tier: 5,
    },
  },
];

/** Distant background star field generated once (radius ~3000 shell) */
export function makeStarfield(count: number, seed: number) {
  let s = seed;
  const rand = () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    // uniform on sphere
    const u = rand() * 2 - 1;
    const th = rand() * Math.PI * 2;
    const r = 2600 + rand() * 600;
    const sq = Math.sqrt(1 - u * u);
    positions[i * 3] = r * sq * Math.cos(th);
    positions[i * 3 + 1] = r * u;
    positions[i * 3 + 2] = r * sq * Math.sin(th);
    // star temperature coloring: blue-white to orange
    const t = rand();
    let cr: number, cg: number, cb: number;
    if (t < 0.12) {
      // blue giants
      cr = 0.62; cg = 0.74; cb = 1.0;
    } else if (t < 0.35) {
      cr = 0.85; cg = 0.88; cb = 1.0;
    } else if (t < 0.75) {
      cr = 1.0; cg = 1.0; cb = 0.95;
    } else {
      cr = 1.0; cg = 0.82; cb = 0.62;
    }
    const b = 0.5 + rand() * 0.5;
    colors[i * 3] = cr * b;
    colors[i * 3 + 1] = cg * b;
    colors[i * 3 + 2] = cb * b;
    sizes[i] = 1.4 + rand() * rand() * 5.2;
  }
  return { positions, colors, sizes };
}

export const SUN = {
  id: "star_sol",
  name: "Solara",
  radius: 90,
  temperatureColor: "#fff4d6",
  coronaColor: "#ffb347",
};
