"use client";

import { useMemo, useState } from "react";
import { useGame } from "../../lib/store";
import { PARTS, PARTS_BY_ID, CATEGORIES } from "../../lib/parts";
import { rarityColor, formatCredits } from "../../lib/stats";
import { PLANETS } from "../../lib/planets";
import type { PartCategory } from "../../lib/types";

/**
 * Outpost shop — opens when docking (B near a base / claimed outpost).
 * Tiered stock: higher-tier outposts sell rarer parts.
 */
export default function Shop({ onClose }: { onClose: () => void }) {
  const shopId = useGame((s) => s.shopOutpost);
  const credits = useGame((s) => s.credits);
  const inventory = useGame((s) => s.inventory);
  const loadout = useGame((s) => s.loadout);
  const level = useGame((s) => s.level);
  const outposts = useGame((s) => s.outposts);
  const buyPart = useGame((s) => s.buyPart);
  const equipPart = useGame((s) => s.equipPart);

  const [q, setQ] = useState("");
  const [cat, setCat] = useState<PartCategory | "all">("all");

  const def = PLANETS.find((p) => p.outpost?.id === shopId);
  const tier = def?.outpost?.tier ?? 1;
  const outpostName = def?.outpost?.name ?? "Outpost";
  const claimed = outposts[shopId ?? ""]?.claimedBy === "me";
  const priceMul = 1 - (tier - 1) * 0.04; // deeper space = cheaper (risk/reward)

  const stock = useMemo(() => {
    const qq = q.trim().toLowerCase();
    const maxTier = tier + 1;
    return PARTS.filter((p) => {
      if (p.chestOnly) return false;
      if (p.price === 0) return false;
      if (inventory.includes(p.id)) return false;
      const rarIdx = ["common", "uncommon", "rare", "epic", "legendary"].indexOf(p.rarity);
      if (rarIdx > maxTier) return false;
      if (cat !== "all" && p.category !== cat) return false;
      if (qq && !(p.name + p.desc + p.category).toLowerCase().includes(qq)) return false;
      return true;
    }).sort((a, b) => b.price - a.price);
  }, [q, cat, tier, inventory]);

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-black/78 backdrop-blur-sm">
      <div className="flex h-[84vh] w-[92vw] max-w-5xl flex-col overflow-hidden rounded-lg border border-amber/40 bg-panel shadow-glow-amber">
        <div className="flex items-center justify-between border-b border-amber/30 bg-amber/5 px-5 py-3">
          <div>
            <h2 className="text-lg font-bold tracking-[0.25em] text-amber">
              ⛁ OUTPOST MARKET
            </h2>
            <p className="text-[11px] text-white/50">
              {outpostName} · Tier {tier} · {claimed ? "your base — 10% member discount applied at checkout" : "dock to claim this base"}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-sm text-amber">⛁ {formatCredits(credits)} cr</span>
            <button
              onClick={onClose}
              className="rounded border border-edge px-3 py-1.5 text-xs text-white/80 transition hover:border-amber hover:text-amber"
            >
              UNDOCK [B]
            </button>
          </div>
        </div>

        <div className="flex items-center gap-3 border-b border-edge/60 px-5 py-2.5">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="🔍 search shop stock…"
            className="w-72 rounded border border-edge bg-black/50 px-3 py-2 text-sm text-white placeholder-white/30 outline-none focus:border-amber"
          />
          <div className="flex gap-1">
            {CATEGORIES.map((c) => (
              <button
                key={c.id}
                onClick={() => setCat(c.id as any)}
                className={`rounded px-2.5 py-1.5 text-[11px] transition ${
                  cat === c.id
                    ? "bg-amber/20 text-amber border border-amber/60"
                    : "border border-edge text-white/55 hover:text-white"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
          <span className="ml-auto text-[11px] text-white/40">
            {stock.length} items in stock
          </span>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
            {stock.map((p) => {
              const price = Math.round(p.price * priceMul * (claimed ? 0.9 : 1));
              const affordable = credits >= price;
              const rc = rarityColor(p.rarity);
              return (
                <div
                  key={p.id}
                  className="flex flex-col rounded border p-3"
                  style={{ borderColor: rc + "55", background: "rgba(0,0,0,0.35)" }}
                >
                  <div className="flex items-start justify-between">
                    <span className="text-[13px] font-bold" style={{ color: rc }}>
                      {p.name}
                    </span>
                    <span className="rounded px-1.5 py-0.5 text-[8.5px] uppercase"
                      style={{ background: rc + "22", color: rc }}>
                      {p.rarity}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] uppercase text-white/40">
                    {p.category}
                  </div>
                  <p className="mt-1.5 flex-1 text-[11px] leading-snug text-white/50">{p.desc}</p>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {Object.entries(p.stats).map(([k, v]) => (
                      <span key={k} className="rounded bg-black/60 px-1.5 py-0.5 text-[9px] text-white/60">
                        {k} {v > 0 ? "+" : ""}{v}
                      </span>
                    ))}
                  </div>
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <span className={`text-sm font-bold ${affordable ? "text-amber" : "text-danger/70"}`}>
                      ⛁ {formatCredits(price)}
                    </span>
                    <button
                      onClick={() => buyPart(p.id, price)}
                      disabled={!affordable}
                      className="rounded border border-amber/60 bg-amber/15 px-3 py-1.5 text-[11px] font-bold text-amber transition hover:bg-amber/25 disabled:cursor-not-allowed disabled:opacity-35"
                    >
                      BUY
                    </button>
                  </div>
                </div>
              );
            })}
            {stock.length === 0 && (
              <div className="col-span-full py-16 text-center text-sm text-white/40">
                Nothing in stock matches — try another filter, or loot chests for rarer gear.
              </div>
            )}
          </div>
        </div>

        {/* owned quick-equip strip */}
        <div className="border-t border-edge px-5 py-2.5">
          <div className="flex items-center gap-2 overflow-x-auto">
            <span className="shrink-0 text-[10px] tracking-widest text-cyan/60">YOUR INVENTORY:</span>
            {inventory.map((id) => {
              const p = PARTS_BY_ID[id];
              if (!p) return null;
              const eq = (Object.values(loadout) as string[]).includes(id);
              return (
                <button
                  key={id}
                  onClick={() => equipPart(id)}
                  title={p.name}
                  className={`shrink-0 rounded border px-2 py-1 text-[10px] transition ${
                    eq ? "border-ok/70 bg-ok/15 text-ok" : "border-edge text-white/60 hover:border-cyan hover:text-cyan"
                  }`}
                  style={!eq ? { color: rarityColor(p.rarity) } : undefined}
                >
                  {p.name}
                  {eq ? " ●" : ""}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

