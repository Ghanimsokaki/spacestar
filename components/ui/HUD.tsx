"use client";

import { useEffect, useRef, useState } from "react";
import { Vector3 } from "three";
import { useGame } from "../../lib/store";
import { world, enemies, peers } from "../../lib/world";
import { PLANETS } from "../../lib/planets";
import { planetPositionAt, outpostPositionAt, chestPositionsAt } from "../../lib/orbit";
import { formatCredits, xpForLevel } from "../../lib/stats";

export default function HUD({
  onInteract,
}: {
  onInteract: () => void;
}) {
  const hull = useGame((s) => s.hull);
  const shield = useGame((s) => s.shield);
  const stats = useGame((s) => s.stats);
  const credits = useGame((s) => s.credits);
  const level = useGame((s) => s.level);
  const xp = useGame((s) => s.xp);
  const prompt = useGame((s) => s.prompt);
  const toasts = useGame((s) => s.toasts);
  const damageFlash = useGame((s) => s.damageFlash);
  const peersList = useGame((s) => s.peers);
  const roomCode = useGame((s) => s.roomCode);
  const role = useGame((s) => s.role);
  const name = useGame((s) => s.playerName);

  const kills = useGame((s) => s.kills);
  const chestsOpened = useGame((s) => s.chestsOpened);
  const claims = useGame((s) => s.claimedOutposts);
  const [speed, setSpeed] = useState(0);
  const [targetInfo, setTargetInfo] = useState<string | null>(null);
  const [flashOn, setFlashOn] = useState(false);
  const [freeCam, setFreeCam] = useState(false);

  // speed + nearest enemy ticker
  useEffect(() => {
    const iv = setInterval(() => {
      setSpeed(world.pVel.length());
      setFreeCam(world.freeCam);
      let best: { d: number; label: string } | null = null;
      const p = world.pPos;
      for (const e of enemies) {
        if (e.dead) continue;
        const dx = e.pos.x - p.x, dy = e.pos.y - p.y, dz = e.pos.z - p.z;
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d < 700 && (!best || d < best.d)) {
          best = { d, label: `${e.name} [Lv.${e.level}]` };
        }
      }
      setTargetInfo(best ? `${best.label} — ${Math.round(best.d)}m` : null);
    }, 200);
    return () => clearInterval(iv);
  }, []);

  // damage flash
  useEffect(() => {
    if (!damageFlash) return;
    setFlashOn(true);
    const t = setTimeout(() => setFlashOn(false), 240);
    return () => clearTimeout(t);
  }, [damageFlash]);

  const hullPct = Math.max(0, Math.min(100, (hull / Math.max(1, stats.maxHull)) * 100));
  const shieldPct = Math.max(0, Math.min(100, (shield / Math.max(1, stats.maxShield)) * 100));
  const xpNeed = xpForLevel(level);
  const xpPct = Math.min(100, (xp / xpNeed) * 100);

  return (
    <div className="pointer-events-none absolute inset-0 select-none font-hud text-cyan">
      {/* damage vignette */}
      <div
        className="absolute inset-0 transition-opacity duration-150"
        style={{
          opacity: flashOn ? 1 : 0,
          background:
            "radial-gradient(ellipse at center, transparent 42%, rgba(255,40,60,0.55) 100%)",
        }}
      />
      {/* low hull warning */}
      {hullPct < 30 && (
        <div
          className="absolute inset-0 animate-pulse"
          style={{
            background:
              "radial-gradient(ellipse at center, transparent 55%, rgba(255,40,60,0.28) 100%)",
          }}
        />
      )}

      {/* ======== crosshair ======== */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
        <svg width="64" height="64" viewBox="0 0 64 64" className="opacity-80">
          <circle cx="32" cy="32" r="14" fill="none" stroke="#4de3ff" strokeWidth="1" opacity="0.5" />
          <line x1="32" y1="4" x2="32" y2="16" stroke="#4de3ff" strokeWidth="1.5" />
          <line x1="32" y1="48" x2="32" y2="60" stroke="#4de3ff" strokeWidth="1.5" />
          <line x1="4" y1="32" x2="16" y2="32" stroke="#4de3ff" strokeWidth="1.5" />
          <line x1="48" y1="32" x2="60" y2="32" stroke="#4de3ff" strokeWidth="1.5" />
          <circle cx="32" cy="32" r="1.6" fill="#4de3ff" />
        </svg>
      </div>

      {/* ======== top-left: identity ======== */}
      <div className="absolute left-4 top-4 w-72 rounded-md border border-edge bg-panel/85 p-3 backdrop-blur">
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-bold tracking-widest text-white">{name}</span>
          <span className="text-[11px] text-amber">Lv.{level}</span>
        </div>
        <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded bg-black/60">
          <div
            className="h-full bg-amber transition-all duration-300"
            style={{ width: `${xpPct}%` }}
          />
        </div>
        <div className="mt-0.5 flex justify-between text-[10px] text-cyan/70">
          <span>XP {xp}/{xpNeed}</span>
          <span className="text-amber">⛁ {formatCredits(credits)}</span>
        </div>

        {/* hull */}
        <div className="mt-2.5">
          <div className="flex justify-between text-[10px]">
            <span className="text-white/70">HULL</span>
            <span style={{ color: hullPct < 30 ? "#ff5a6e" : "#5dffa8" }}>
              {Math.ceil(hull)} / {stats.maxHull}
            </span>
          </div>
          <div className="mt-0.5 h-2.5 w-full overflow-hidden rounded bg-black/60">
            <div
              className="h-full transition-all duration-200"
              style={{
                width: `${hullPct}%`,
                background: hullPct < 30 ? "#ff5a6e" : hullPct < 60 ? "#ffb347" : "#5dffa8",
                boxShadow: `0 0 8px ${hullPct < 30 ? "#ff5a6e" : "#5dffa8"}`,
              }}
            />
          </div>
        </div>
        {/* shield */}
        <div className="mt-1.5">
          <div className="flex justify-between text-[10px]">
            <span className="text-white/70">SHIELD</span>
            <span className="text-cyan">{Math.ceil(shield)} / {stats.maxShield}</span>
          </div>
          <div className="mt-0.5 h-2 w-full overflow-hidden rounded bg-black/60">
            <div
              className="h-full bg-cyan transition-all duration-200"
              style={{ width: `${shieldPct}%`, boxShadow: "0 0 8px #4de3ff" }}
            />
          </div>
        </div>

        <div className="mt-2 grid grid-cols-3 gap-1 text-[9px] text-white/60">
          <span>DMG {stats.damage}</span>
          <span>RATE {stats.fireRate.toFixed(1)}/s</span>
          <span>KILLS {kills}</span>
          <span className="col-span-3 text-amber/80">🎁 CHESTS {chestsOpened} · ⚑ BASES {claims.length}</span>
        </div>
      </div>

      {/* ======== top-right: nav info ======== */}
      <div className="absolute right-4 top-4 rounded-md border border-edge bg-panel/85 p-3 text-right backdrop-blur">
        <div className="text-[11px] tracking-widest text-cyan/80">
          SOL SYSTEM NAV
        </div>
        <div className="mt-1 text-2xl font-bold text-white tabular-nums">
          {Math.round(speed)} <span className="text-xs text-cyan/60">u/s</span>
        </div>
        <div className="mt-1 text-[10px] text-white/60">
          THR {Math.round(Math.max(0, world.pThrottle) * 100)}% · BOOST{" "}
          <span style={{ color: world.pBoost > 0.05 ? "#5dffa8" : "#666" }}>
            {Math.round(world.pBoost * 100)}%
          </span>
        </div>
        {freeCam && (
          <div className="mt-1 text-[10px] font-bold tracking-widest text-amber">
            ◉ FREE CAM · F TO OFF
          </div>
        )}
        {targetInfo && (
          <div className="mt-1.5 text-[11px] text-danger">◎ {targetInfo}</div>
        )}
        {role !== "solo" && (
          <div className="mt-1.5 border-t border-edge pt-1 text-[10px]">
            <span className="text-amber">
              ROOM {roomCode} · {peersList.length + 1} PILOTS
            </span>
          </div>
        )}

        {/* ---- RPG objectives ---- */}
        <div className="mt-2 border-t border-edge pt-1.5">
          <div className="mb-1 text-[9px] tracking-[0.25em] text-white/40">
            FRONTIER CONTRACTS
          </div>
          {[
            { icon: "⚑", label: "Claim outposts", cur: claims.length, goal: 3 },
            { icon: "⚔", label: "Destroy raiders", cur: kills, goal: 15 },
            { icon: "🎁", label: "Open chests", cur: chestsOpened, goal: 6 },
            { icon: "⭐", label: "Reach level", cur: level, goal: 5 },
          ].map((m) => {
            const done = m.cur >= m.goal;
            return (
              <div
                key={m.label}
                className="flex items-center justify-between gap-3 text-[10px]"
                style={{ color: done ? "#5dffa8" : "rgba(255,255,255,0.55)" }}
              >
                <span>
                  {m.icon} {m.label}
                </span>
                <span className="tabular-nums">
                  {done ? "✓" : `${Math.min(m.cur, m.goal)}/${m.goal}`}
                </span>
              </div>
            );
          })}
          {claims.length >= 3 && kills >= 15 && chestsOpened >= 6 && level >= 5 && (
            <div className="mt-1 text-[9px] font-bold text-amber">
              ★ FRONTIER SECURED ★
            </div>
          )}
        </div>
      </div>

      {/* ======== bottom-left: systems list ======== */}
      <div className="absolute bottom-4 left-4 rounded-md border border-edge bg-panel/80 p-2.5 backdrop-blur">
        <div className="mb-1 text-[10px] tracking-widest text-cyan/70">PLANETS</div>
        <div className="space-y-0.5 text-[10px]">
          {PLANETS.map((p) => {
            const d = Math.round(planetPositionAt(p, world.time).distanceTo(world.pPos));
            const hot = d < p.radius * 4;
            return (
              <div
                key={p.id}
                className="flex w-44 justify-between gap-2"
                style={{ color: hot ? "#ffb347" : "rgba(255,255,255,0.55)" }}
              >
                <span>{p.name}</span>
                <span className="tabular-nums">{d > 9999 ? "9999+" : d}u</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* ======== interaction prompt ======== */}
      {prompt && (
        <div className="absolute left-1/2 top-[58%] -translate-x-1/2">
          <button
            onClick={onInteract}
            className="pointer-events-auto rounded border border-cyan/60 bg-panel/90 px-4 py-2 text-sm tracking-wide text-white shadow-glow backdrop-blur transition hover:bg-cyan/20"
          >
            {prompt}
          </button>
        </div>
      )}

      {/* ======== toasts ======== */}
      <div className="absolute left-1/2 top-16 w-[480px] -translate-x-1/2 space-y-1.5">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="animate-[fadeIn_.25s_ease] rounded border px-3 py-1.5 text-center text-xs backdrop-blur"
            style={{
              borderColor:
                t.kind === "good" ? "#5dffa8" : t.kind === "bad" ? "#ff5a6e" : t.kind === "loot" ? "#ffb347" : "#1d3a5f",
              color:
                t.kind === "good" ? "#5dffa8" : t.kind === "bad" ? "#ff5a6e" : t.kind === "loot" ? "#ffd166" : "#9fdcff",
              background: "rgba(5,7,13,0.82)",
            }}
          >
            {t.text}
          </div>
        ))}
      </div>

      {/* ======== bottom bar: controls hint ======== */}
      <div className="absolute bottom-3 left-1/2 -translate-x-1/2 text-[10px] tracking-wider text-white/35">
        WASD thrust · MOUSE steer · SHIFT boost · LMB fire · E interact · B shop · TAB hangar · F free cam · ENTER chat · ESC menu
      </div>

      {/* ======== minimap ======== */}
      <Minimap />
    </div>
  );
}

/* ---------------- minimap radar ---------------- */

function Minimap() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    const size = 168;
    const r = 80;
    let raf = 0;

    const draw = () => {
      raf = requestAnimationFrame(draw);
      const cx = size / 2, cy = size / 2;
      ctx.clearRect(0, 0, size, size);
      // bg
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(5,10,22,0.85)";
      ctx.fill();
      ctx.strokeStyle = "#1d3a5f";
      ctx.lineWidth = 1.5;
      ctx.stroke();
      // clip everything inside the disc
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.clip();
      // grid rings
      ctx.strokeStyle = "rgba(77,227,255,0.15)";
      [0.33, 0.66].forEach((f) => {
        ctx.beginPath();
        ctx.arc(cx, cy, r * f, 0, Math.PI * 2);
        ctx.stroke();
      });

      const range = 900; // world units shown at edge
      const p = world.pPos;
      // heading: project forward onto XZ
      const fwd = { x: 0, z: 1 };
      const q = world.pQuat;
      // forward = quat * (0,0,1)
      const fx = 2 * (q.x * q.z + q.w * q.y);
      const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
      const heading = Math.atan2(fx, fz);

      const project = (wx: number, wz: number) => {
        const dx = wx - p.x;
        const dz = wz - p.z;
        // rotate so heading is up
        const cos = Math.cos(-heading);
        const sin = Math.sin(-heading);
        const rx = dx * cos - dz * sin;
        const rz = dx * sin + dz * cos;
        return { x: cx + (rx / range) * r, y: cy - (rz / range) * r, rx, rz };
      };

      // planets
      for (const pl of PLANETS) {
        const pp = planetPositionAt(pl, world.time);
        const m = project(pp.x, pp.z);
        if (m.rx * m.rx + m.rz * m.rz > range * range * 1.44) continue;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = pl.colors.atmo;
        ctx.fill();
      }
      // outposts
      for (const pl of PLANETS) {
        if (!pl.outpost) continue;
        const op = outpostPositionAt(pl, world.time);
        const m = project(op.x, op.z);
        if (Math.abs(m.rx) > range || Math.abs(m.rz) > range) continue;
        ctx.fillStyle = "#5dffa8";
        ctx.fillRect(m.x - 2.5, m.y - 2.5, 5, 5);
      }
      // chests
      const tmps = [new Vector3(), new Vector3(), new Vector3()];
      for (const pl of PLANETS) {
        chestPositionsAt(pl, world.time, tmps);
        for (const c of tmps) {
          const m = project(c.x, c.z);
          if (Math.abs(m.rx) > range || Math.abs(m.rz) > range) continue;
          ctx.fillStyle = "#ffd166";
          ctx.fillRect(m.x - 1.5, m.y - 1.5, 3, 3);
        }
      }
      // enemies
      for (const e of enemies) {
        if (e.dead) continue;
        const m = project(e.pos.x, e.pos.z);
        if (Math.abs(m.rx) > range || Math.abs(m.rz) > range) continue;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 2.6, 0, Math.PI * 2);
        ctx.fillStyle = "#ff5a6e";
        ctx.fill();
      }
      // peers
      peers.forEach((pr) => {
        const m = project(pr.pos.x, pr.pos.z);
        if (Math.abs(m.rx) > range || Math.abs(m.rz) > range) return;
        ctx.beginPath();
        ctx.arc(m.x, m.y, 3, 0, Math.PI * 2);
        ctx.fillStyle = "#c77dff";
        ctx.fill();
      });

      // me (center triangle)
      ctx.save();
      ctx.translate(cx, cy);
      ctx.beginPath();
      ctx.moveTo(0, -6);
      ctx.lineTo(4.5, 5);
      ctx.lineTo(0, 2.5);
      ctx.lineTo(-4.5, 5);
      ctx.closePath();
      ctx.fillStyle = "#4de3ff";
      ctx.shadowColor = "#4de3ff";
      ctx.shadowBlur = 6;
      ctx.fill();
      ctx.restore();

      ctx.restore(); // end disc clip

      // N indicator
      ctx.fillStyle = "rgba(255,255,255,0.4)";
      ctx.font = "9px monospace";
      ctx.textAlign = "center";
      ctx.fillText("▲ FWD", cx, 12);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, []);

  return (
    <div className="absolute bottom-4 right-4">
      <canvas
        ref={canvasRef}
        width={168}
        height={168}
        className="rounded-full"
        style={{ boxShadow: "0 0 24px rgba(77,227,255,.18)" }}
      />
      <div className="mt-1 text-center text-[9px] tracking-widest text-cyan/60">
        RADAR 900u
      </div>
    </div>
  );
}
