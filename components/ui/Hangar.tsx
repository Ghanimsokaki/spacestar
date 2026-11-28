"use client";

import { useMemo, useState } from "react";
import { useGame } from "../../lib/store";
import { PARTS, CATEGORIES, PARTS_BY_ID, sellPrice } from "../../lib/parts";
import { deriveStats, rarityColor, formatCredits, STARTER_LOADOUT } from "../../lib/stats";
import type { PartCategory, Rarity, ShipPart } from "../../lib/types";

const RARITY_ORDER: Rarity[] = ["legendary", "epic", "rare", "uncommon", "common"];

export default function Hangar({ onClose }: { onClose: () => void }) {
  const loadout = useGame((s) => s.loadout);
  const inventory = useGame((s) => s.inventory);
  const credits = useGame((s) => s.credits);
  const level = useGame((s) => s.level);
  const equipPart = useGame((s) => s.equipPart);
  const sellPart = useGame((s) => s.sellPart);
  const addCredits = useGame((s) => s.addCredits);
  const toast = useGame((s) => s.toast);
  const stats = useGame((s) => s.stats);

  const [query, setQuery] = useState("");
  const [cat, setCat] = useState<PartCategory | "all">("all");
  const [rarFilter, setRarFilter] = useState<Rarity | "all">("all");
  const [selected, setSelected] = useState<string | null>(null);

  const equippedIds = useMemo(
    () => new Set(Object.values(loadout).filter(Boolean) as string[]),
    [loadout]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return PARTS.filter((p) => {
      if (cat !== "all" && p.category !== cat) return false;
      if (rarFilter !== "all" && p.rarity !== rarFilter) return false;
      if (!q) return true;
      // search: name, category, rarity, description, stat keywords
      const hay =
        p.name.toLowerCase() +
        " " +
        p.category +
        " " +
        p.rarity +
        " " +
        p.desc.toLowerCase() +
        " " +
        Object.keys(p.stats).join(" ");
      return q.split(/\s+/).every((tok) => hay.includes(tok));
    }).sort((a, b) => {
      // owned first, then rarity
      const ao = inventory.includes(a.id) ? 0 : 1;
      const bo = inventory.includes(b.id) ? 0 : 1;
      if (ao !== bo) return ao - bo;
      return RARITY_ORDER.indexOf(a.rarity) - RARITY_ORDER.indexOf(b.rarity);
    });
  }, [query, cat, rarFilter, inventory]);

  const selectedPart: ShipPart | null = selected ? PARTS_BY_ID[selected] ?? null : null;
  const projected = useMemo(() => {
    if (!selectedPart) return stats;
    const cat2 = categoryOf(selectedPart.id);
    if (!cat2) return stats;
    const test = { ...loadout, [cat2]: selectedPart.id };
    return deriveStats(test as any, level);
  }, [selectedPart, loadout, level, stats]);

  function doEquip(p: ShipPart) {
    if (!inventory.includes(p.id)) {
      toast("You don't own this part yet — find it in chests or the shop", "bad");
      return;
    }
    equipPart(p.id);
  }

  function doSell(p: ShipPart) {
    if (equippedIds.has(p.id)) {
      toast("Unequip it first", "bad");
      return;
    }
    if ((inventory.filter((i) => i === p.id).length || 0) > 1) {
      // duplicates
    }
    const removed = sellPart(p.id);
    if (!removed) {
      // try manual removal
      toast("Unequip it first", "bad");
      return;
    }
    const idx = useGame.getState().inventory.indexOf(p.id);
    if (idx === -1) return;
    const inv = [...useGame.getState().inventory];
    inv.splice(idx, 1);
    useGame.setState({ inventory: inv });
    const value = sellPrice(p.price);
    addCredits(value);
    toast(`Sold ${p.name} for ${value}cr`, "good");
  }

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/75 backdrop-blur-sm">
      <div className="flex h-[86vh] w-[94vw] max-w-6xl flex-col overflow-hidden rounded-lg border border-edge bg-panel shadow-glow">
        {/* header */}
        <div className="flex items-center justify-between border-b border-edge px-5 py-3">
          <div>
            <h2 className="text-lg font-bold tracking-[0.3em] text-white">
              ▣ SHIP HANGAR
            </h2>
            <p className="text-[11px] text-cyan/60">
              Search parts · equip · build your ship — {inventory.length} owned
            </p>
          </div>
          <div className="flex items-center gap-4 text-xs">
            <span className="text-amber">⛁ {formatCredits(credits)} cr</span>
            <span className="text-white/60">Lv.{level}</span>
            <button
              onClick={onClose}
              className="rounded border border-edge px-3 py-1.5 text-white/80 transition hover:border-cyan hover:text-cyan"
            >
              CLOSE [TAB]
            </button>
          </div>
        </div>

        {/* search + filters */}
        <div className="flex flex-wrap items-center gap-3 border-b border-edge/60 px-5 py-3">
          <div className="relative">
            <input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="🔍 Search parts… (e.g. 'shield regen', 'fast', 'legendary')"
              className="w-[380px] rounded border border-edge bg-black/50 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-cyan"
            />
          </div>
          <div className="flex gap-1">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setCat(c.id as any)}
                className={`rounded px-2.5 py-1.5 text-[11px] transition ${
                  cat === c.id
                    ? "bg-cyan/20 text-cyan border border-cyan/60"
                    : "border border-edge text-white/55 hover:text-white"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {(["all", ...RARITY_ORDER] as const).map((r) => (
              <button
                key={r}
                onClick={() => setRarFilter(r as any)}
                className={`rounded px-2 py-1.5 text-[10px] uppercase transition ${
                  rarFilter === r ? "border border-white/50 bg-white/10" : "border border-edge/60"
                }`}
                style={{ color: r === "all" ? "#aaa" : rarityColor(r) }}
              >
                {r}
              </button>
            ))}
          </div>
          <button
            onClick={() => { setQuery(""); setCat("all"); setRarFilter("all"); }}
            className="ml-auto rounded border border-edge px-2.5 py-1.5 text-[11px] text-white/50 hover:text-white"
          >
            RESET
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* parts list */}
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {filtered.length === 0 && (
              <div className="mt-16 text-center text-sm text-white/40">
                No parts match “{query}”.<br />
                <span className="text-[11px]">
                  Try: hull, engine, damage, shield, luck, legendary…
                </span>
              </div>
            )}
            <div className="grid grid-cols-2 gap-2 xl:grid-cols-3">
              {filtered.map((p) => {
                const owned = inventory.includes(p.id);
                const equipped = equippedIds.has(p.id);
                const rc = rarityColor(p.rarity);
                return (
                  <button
                    key={p.id}
                    onClick={() => setSelected(p.id)}
                    className={`group rounded border p-2.5 text-left transition ${
                      selected === p.id
                        ? "border-cyan bg-cyan/10"
                        : "border-edge/70 bg-black/30 hover:border-white/30"
                    }`}
                    style={equipped ? { borderColor: "#5dffa8", background: "rgba(93,255,168,0.07)" } : undefined}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span
                        className="text-[12.5px] font-bold leading-tight"
                        style={{ color: rc }}
                      >
                        {p.name}
                      </span>
                      <span className="shrink-0 rounded px-1.5 py-0.5 text-[8.5px] uppercase"
                        style={{ background: rc + "22", color: rc, border: `1px solid ${rc}55` }}>
                        {p.rarity}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center gap-2 text-[10px] text-white/45">
                      <span className="uppercase">{p.category}</span>
                      {equipped && <span className="text-ok">● EQUIPPED</span>}
                      {!equipped && owned && <span className="text-cyan/70">○ owned</span>}
                      {!owned && (
                        <span className={p.chestOnly ? "text-amber/80" : "text-white/40"}>
                          {p.chestOnly ? "🎁 chest only" : `${p.price}cr`}
                        </span>
                      )}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {Object.entries(p.stats).map(([k, v]) => (
                        <span key={k} className="rounded bg-black/50 px-1.5 py-0.5 text-[9px] text-white/60">
                          {statLabel(k, v)}
                        </span>
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* detail panel */}
          <div className="w-[340px] shrink-0 overflow-y-auto border-l border-edge/70 bg-black/25 p-4">
            {selectedPart ? (
              <div>
                <div
                  className="rounded border p-3"
                  style={{ borderColor: rarityColor(selectedPart.rarity) + "77" }}
                >
                  <div className="text-[10px] uppercase tracking-widest" style={{ color: rarityColor(selectedPart.rarity) }}>
                    {selectedPart.rarity} {selectedPart.category}
                  </div>
                  <h3 className="mt-0.5 text-base font-bold text-white">{selectedPart.name}</h3>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-white/55">{selectedPart.desc}</p>
                </div>

                {/* stats compare */}
                <div className="mt-3">
                  <div className="mb-1 text-[10px] tracking-widest text-cyan/70">STAT DELTA IF EQUIPPED</div>
                  <div className="space-y-1 text-[11px]">
                    {(
                      [
                        ["maxHull", "Hull"],
                        ["maxShield", "Shield"],
                        ["shieldRegen", "Shield Regen"],
                        ["thrust", "Thrust"],
                        ["maxSpeed", "Top Speed"],
                        ["turn", "Turn Rate"],
                        ["damage", "Damage"],
                        ["fireRate", "Fire Rate"],
                        ["magnet", "Loot Magnet"],
                        ["luck", "Luck"],
                      ] as const
                    ).map(([k, label]) => {
                      const a = (stats as any)[k] as number;
                      const b = (projected as any)[k] as number;
                      const diff = b - a;
                      if (Math.abs(diff) < 0.01) return null;
                      const up = diff > 0;
                      return (
                        <div key={k} className="flex justify-between">
                          <span className="text-white/50">{label}</span>
                          <span className="tabular-nums">
                            {fmt(a)} →{" "}
                            <span style={{ color: up ? "#5dffa8" : "#ff5a6e" }}>
                              {fmt(b)} ({up ? "+" : ""}{fmt(diff)})
                            </span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* actions */}
                <div className="mt-4 space-y-2">
                  {inventory.includes(selectedPart.id) ? (
                    <>
                      <button
                        onClick={() => doEquip(selectedPart)}
                        className="w-full rounded border border-ok/70 bg-ok/15 py-2.5 text-sm font-bold tracking-wider text-ok transition hover:bg-ok/25"
                      >
                        EQUIP
                      </button>
                      {!equippedIds.has(selectedPart.id) && (
                        <button
                          onClick={() => doSell(selectedPart)}
                          className="w-full rounded border border-edge py-2 text-xs text-white/55 transition hover:border-amber hover:text-amber"
                        >
                          SELL FOR {sellPrice(selectedPart.price)} CR
                        </button>
                      )}
                    </>
                  ) : selectedPart.chestOnly ? (
                    <div className="rounded border border-amber/50 bg-amber/10 p-3 text-center text-[11px] text-amber">
                      🎁 Legendary cache item — only found in salvage chests & boss drops
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        useGame.getState().buyPart(selectedPart.id, selectedPart.price);
                      }}
                      disabled={credits < selectedPart.price}
                      className="w-full rounded border border-cyan/70 bg-cyan/15 py-2.5 text-sm font-bold tracking-wider text-cyan transition hover:bg-cyan/25 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      BUY FOR {formatCredits(selectedPart.price)} CR
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <div className="mt-10 text-center text-[11.5px] leading-relaxed text-white/40">
                <div className="mb-2 text-3xl">🛠️</div>
                Select a part to inspect it.<br />
                <br />
                Your current build:
                <div className="mt-3 space-y-1 text-left text-[10.5px]">
                  {Object.entries(loadout).map(([slot, id]) => (
                    <div key={slot} className="flex justify-between">
                      <span className="uppercase text-white/40">{slot}</span>
                      <span style={{ color: id ? rarityColor(PARTS_BY_ID[id]?.rarity ?? "common") : "#555" }}>
                        {id ? PARTS_BY_ID[id]?.name : "— empty —"}
                      </span>
                    </div>
                  ))}
                </div>
                <button
                  onClick={() => {
                    useGame.setState({ loadout: { ...STARTER_LOADOUT } });
                    useGame.getState().recomputeStats();
                    toast("Loadout reset to starter build", "info");
                  }}
                  className="mt-4 rounded border border-edge px-3 py-1.5 text-[10px] text-white/45 hover:text-white"
                >
                  RESET TO STARTER
                </button>
              </div>
            )}
          </div>
        </div>

        {/* live stats footer */}
        <div className="flex items-center justify-between border-t border-edge px-5 py-2.5 text-[10.5px]">
          <div className="flex gap-4 text-white/55">
            <span>HULL <b className="text-ok">{stats.maxHull}</b></span>
            <span>SHIELD <b className="text-cyan">{stats.maxShield}</b></span>
            <span>DMG <b className="text-danger">{stats.damage}</b></span>
            <span>RATE <b className="text-amber">{stats.fireRate.toFixed(1)}</b></span>
            <span>SPD <b className="text-cyan">{Math.round(stats.maxSpeed)}</b></span>
            <span>TURN <b className="text-cyan">{stats.turn.toFixed(2)}×</b></span>
            <span>MAGNET <b>{stats.magnet}u</b></span>
            <span>LUCK <b className="text-amber">{stats.luck}</b></span>
          </div>
          <span className="text-white/30">
            Parts are found in chests, drops & outpost shops
          </span>
        </div>
      </div>
    </div>
  );
}

function categoryOf(id: string): PartCategory | null {
  if (id.startsWith("hull_")) return "hull";
  if (id.startsWith("eng_")) return "engine";
  if (id.startsWith("wep_")) return "weapon";
  if (id.startsWith("shd_")) return "shield";
  if (id.startsWith("cpk_")) return "cockpit";
  if (id.startsWith("wing_")) return "wing";
  if (id.startsWith("utl_")) return "utility";
  return null;
}

function fmt(n: number): string {
  return Number.isInteger(n) ? String(n) : n.toFixed(1);
}

function statLabel(k: string, v: number): string {
  const sign = v > 0 ? "+" : "";
  switch (k) {
    case "hull": return `${sign}${v} hull`;
    case "shield": return `${sign}${v} shield`;
    case "shieldRegen": return `${sign}${v}/s regen`;
    case "thrust": return `${sign}${Math.round(v * 100)}% thrust`;
    case "maxSpeed": return `${sign}${v} speed`;
    case "boost": return `${sign}${Math.round(v * 100)}% boost`;
    case "turn": return `${sign}${Math.round(v * 100)}% turn`;
    case "damage": return `${sign}${v} dmg`;
    case "fireRate": return `${sign}${v}/s rate`;
    case "projectileSpeed": return `${sign}${v} shot spd`;
    case "range": return `${sign}${v} range`;
    case "magnet": return `${sign}${v} magnet`;
    case "luck": return `${sign}${v} luck`;
    default: return `${sign}${v} ${k}`;
  }
}
