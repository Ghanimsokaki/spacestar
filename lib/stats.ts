import { PARTS_BY_ID, STARTER_LOADOUT } from "./parts";
import type { DerivedStats, Loadout, ShipPart } from "./types";

export const BASE_STATS: DerivedStats = {
  maxHull: 60,
  maxShield: 20,
  shieldRegen: 2,
  thrust: 26,
  maxSpeed: 70,
  boost: 1.6,
  turn: 1.5,
  damage: 0,
  fireRate: 0,
  projectileSpeed: 0,
  range: 0,
  magnet: 40,
  luck: 0,
};

export function getPart(id: string | null | undefined): ShipPart | undefined {
  return id ? PARTS_BY_ID[id] : undefined;
}

export function deriveStats(loadout: Loadout, level = 1): DerivedStats {
  const s: DerivedStats = { ...BASE_STATS };
  const ids = [
    loadout.hull,
    loadout.engine,
    loadout.weapon,
    loadout.shield,
    loadout.cockpit,
    loadout.wing,
    loadout.utility,
  ];
  for (const id of ids) {
    const p = getPart(id);
    if (!p) continue;
    const st = p.stats;
    if (st.hull) s.maxHull += st.hull;
    if (st.shield) s.maxShield += st.shield;
    if (st.shieldRegen) s.shieldRegen += st.shieldRegen;
    if (st.thrust) s.thrust *= 1 + st.thrust;
    if (st.maxSpeed) s.maxSpeed += st.maxSpeed;
    if (st.boost) s.boost += st.boost;
    if (st.turn) s.turn *= 1 + st.turn;
    if (st.damage) s.damage += st.damage;
    if (st.fireRate) s.fireRate += st.fireRate;
    if (st.projectileSpeed) s.projectileSpeed += st.projectileSpeed;
    if (st.range) s.range += st.range;
    if (st.magnet) s.magnet += st.magnet;
    if (st.luck) s.luck += st.luck;
  }
  // weapon damage/fireRate/projectileSpeed/range are already part of
  // the per-part loop above — no special casing needed.
  // RPG progression: each level = +6% hull & +4% damage
  const lm = 1 + (level - 1) * 0.06;
  s.maxHull = Math.round(s.maxHull * lm);
  s.damage = Math.round(s.damage * (1 + (level - 1) * 0.04) * 10) / 10;
  // clamps
  s.maxSpeed = Math.max(40, s.maxSpeed);
  s.thrust = Math.max(12, s.thrust);
  s.turn = Math.max(0.6, s.turn);
  s.fireRate = Math.max(0.5, s.fireRate);
  return s;
}

export function xpForLevel(level: number): number {
  return Math.round(80 * Math.pow(level, 1.45));
}

export function rarityColor(r: string): string {
  switch (r) {
    case "common":
      return "#9fb4c7";
    case "uncommon":
      return "#5dffa8";
    case "rare":
      return "#4de3ff";
    case "epic":
      return "#c77dff";
    case "legendary":
      return "#ffb347";
    default:
      return "#ffffff";
  }
}

export function formatCredits(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + "M";
  if (n >= 10_000) return (n / 1000).toFixed(1) + "k";
  return String(Math.round(n));
}

/** weighted part roll shared by GameScene kills/loot and GameClient enemyDead */
export function randomPartDrop(luck: number): string | null {
  const all = Object.values(PARTS_BY_ID);
  const legendary = all.filter((p) => p.rarity === "legendary");
  const epic = all.filter((p) => p.rarity === "epic");
  const rare = all.filter((p) => p.rarity === "rare");
  const uncommon = all.filter((p) => p.rarity === "uncommon");
  const common = all.filter((p) => p.rarity === "common" && p.price > 0);
  const r = Math.random() * 100;
  const l = luck;
  if (r < 1.5 + l * 0.08) return legendary[Math.floor(Math.random() * legendary.length)].id;
  if (r < 6 + l * 0.12) return epic[Math.floor(Math.random() * epic.length)].id;
  if (r < 20 + l * 0.2) return rare[Math.floor(Math.random() * rare.length)].id;
  if (r < 55) return uncommon[Math.floor(Math.random() * uncommon.length)].id;
  return common[Math.floor(Math.random() * common.length)].id;
}

export { STARTER_LOADOUT };
