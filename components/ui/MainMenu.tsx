"use client";

import { useEffect, useRef, useState } from "react";
import { useGame } from "../../lib/store";
import { net } from "../../lib/net";
import { formatCredits } from "../../lib/stats";
import { PLANETS } from "../../lib/planets";

export default function MainMenu({
  onPlay,
  onHangar,
}: {
  onPlay: (role: "solo" | "host" | "client", code?: string) => void;
  onHangar: () => void;
}) {
  const credits = useGame((s) => s.credits);
  const level = useGame((s) => s.level);
  const kills = useGame((s) => s.kills);
  const claims = useGame((s) => s.claimedOutposts);
  const playerName = useGame((s) => s.playerName);
  const setPlayerName = useGame((s) => s.setPlayerName);
  const netStatus = useGame((s) => s.netStatus);
  const setNetStatus = useGame((s) => s.setNetStatus);

  const [mode, setMode] = useState<"root" | "join">("root");
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [showControls, setShowControls] = useState(false);
  const bgRef = useRef<HTMLCanvasElement>(null);

  // animated starfield background
  useEffect(() => {
    const cv = bgRef.current;
    if (!cv) return;
    const ctx = cv.getContext("2d")!;
    let raf = 0;
    let stars: { x: number; y: number; z: number; s: number }[] = [];
    const resize = () => {
      cv.width = window.innerWidth;
      cv.height = window.innerHeight;
      stars = Array.from({ length: 340 }, () => ({
        x: Math.random() * cv.width,
        y: Math.random() * cv.height,
        z: Math.random() * 1.4 + 0.2,
        s: Math.random() * 1.6 + 0.3,
      }));
    };
    resize();
    window.addEventListener("resize", resize);
    const draw = () => {
      raf = requestAnimationFrame(draw);
      ctx.fillStyle = "rgba(3,5,12,0.4)";
      ctx.fillRect(0, 0, cv.width, cv.height);
      for (const st of stars) {
        st.y += st.z * 0.35;
        if (st.y > cv.height) {
          st.y = -4;
          st.x = Math.random() * cv.width;
        }
        const tw = 0.6 + Math.sin(performance.now() * 0.002 + st.x) * 0.4;
        ctx.beginPath();
        ctx.arc(st.x, st.y, st.s * st.z, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(180,215,255,${0.5 * tw})`;
        ctx.fill();
      }
      // faint nebula
      const g = ctx.createRadialGradient(
        cv.width * 0.7, cv.height * 0.3, 0,
        cv.width * 0.7, cv.height * 0.3, cv.width * 0.5
      );
      g.addColorStop(0, "rgba(70,30,120,0.10)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, cv.width, cv.height);
      const g2 = ctx.createRadialGradient(
        cv.width * 0.2, cv.height * 0.75, 0,
        cv.width * 0.2, cv.height * 0.75, cv.width * 0.45
      );
      g2.addColorStop(0, "rgba(20,90,140,0.10)");
      g2.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, cv.width, cv.height);
    };
    draw();
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", resize);
    };
  }, []);

  async function hostAndPlay() {
    setBusy(true);
    try {
      const code = await net.host(playerName);
      useGame.getState().setRole("host", code);
      onPlay("host", code);
    } finally {
      setBusy(false);
    }
  }

  async function joinAndPlay() {
    if (joinCode.trim().length < 4) {
      useGame.getState().toast("Enter the host's room code", "bad");
      return;
    }
    setBusy(true);
    try {
      const code = joinCode.trim().toUpperCase();
      const st = useGame.getState();
      const ok = await net.join(code, playerName, st.level, st.loadout);
      if (ok) {
        useGame.getState().setRole("client", code);
        onPlay("client", code);
      } else {
        setNetStatus("Room not found — check the code");
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden bg-void">
      <canvas ref={bgRef} className="absolute inset-0" />
      <div className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-void/90" />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-8">
        {/* top bar */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-cyan">
            <span className="text-xl">✦</span>
            <span className="text-[11px] tracking-[0.4em] text-white/50">
              SPACESTAR FRONTIER
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <input
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              maxLength={18}
              className="w-40 rounded border border-edge bg-black/50 px-3 py-1.5 text-right text-white outline-none focus:border-cyan"
              placeholder="Callsign"
            />
            <span className="text-amber">⛁ {formatCredits(credits)}</span>
            <span className="text-cyan">Lv.{level}</span>
          </div>
        </div>

        {/* hero */}
        <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
          <div className="mb-2 text-[11px] tracking-[0.6em] text-cyan/70">
            A REALISTIC SPACE RPG
          </div>
          <h1 className="text-5xl font-black tracking-[0.18em] text-white md:text-7xl">
            SPACE<span className="text-cyan">STAR</span>
          </h1>
          <div className="mt-1 text-lg tracking-[0.5em] text-amber md:text-xl">
            FRONTIER
          </div>
          <p className="mt-5 max-w-xl text-[13px] leading-relaxed text-white/55">
            Chart a living star system of procedurally-shaded planets and a burning star.
            Build your ship from scavenged <b className="text-cyan">parts</b>, claim{" "}
            <b className="text-ok">outposts</b> as your base, crack <b className="text-amber">salvage chests</b>,
            and battle raiders in real-time combat — solo or with friends over pure{" "}
            <b className="text-cyan">peer-to-peer</b> multiplayer.
          </p>

          {/* planet strip */}
          <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
            {PLANETS.map((p, i) => (
              <div
                key={p.id}
                className="group flex items-center gap-1.5 rounded-full border border-edge/70 bg-black/40 px-3 py-1.5 transition hover:border-cyan/60"
                title={p.description}
                style={{ animationDelay: `${i * 90}ms` }}
              >
                <span
                  className="inline-block h-3 w-3 rounded-full"
                  style={{
                    background: `radial-gradient(circle at 32% 30%, ${p.colors.high}, ${p.colors.deep})`,
                    boxShadow: `0 0 8px ${p.colors.atmo}`,
                  }}
                />
                <span className="text-[10.5px] text-white/60 group-hover:text-white">
                  {p.name}
                </span>
              </div>
            ))}
          </div>

          {/* CTAs */}
          {mode === "root" ? (
            <div className="mt-9 w-full max-w-md space-y-3">
              <button
                onClick={() => onPlay("solo")}
                className="w-full rounded-lg border-2 border-cyan/70 bg-cyan/15 py-4 text-base font-black tracking-[0.3em] text-cyan transition hover:bg-cyan/25 hover:shadow-glow"
              >
                ▶ LAUNCH — SOLO
              </button>
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={hostAndPlay}
                  disabled={busy}
                  className="rounded-lg border border-ok/60 bg-ok/10 py-3.5 text-sm font-bold tracking-widest text-ok transition hover:bg-ok/20 disabled:opacity-40"
                >
                  {busy ? "OPENING…" : "🌐 HOST CO-OP ROOM"}
                </button>
                <button
                  onClick={() => setMode("join")}
                  className="rounded-lg border border-amber/60 bg-amber/10 py-3.5 text-sm font-bold tracking-widest text-amber transition hover:bg-amber/20"
                >
                  ⚇ JOIN WITH CODE
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={onHangar}
                  className="rounded-lg border border-edge bg-black/40 py-3 text-sm tracking-widest text-white/70 transition hover:border-white/40 hover:text-white"
                >
                  🛠 HANGAR
                </button>
                <button
                  onClick={() => setShowControls((v) => !v)}
                  className="rounded-lg border border-edge bg-black/40 py-3 text-sm tracking-widest text-white/70 transition hover:border-white/40 hover:text-white"
                >
                  🎮 CONTROLS
                </button>
              </div>
            </div>
          ) : (
            <div className="mt-9 w-full max-w-md space-y-3 rounded-lg border border-edge bg-panel/80 p-4 backdrop-blur">
              <div className="text-[11px] tracking-widest text-amber">
                ENTER HOST'S ROOM CODE
              </div>
              <input
                autoFocus
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().slice(0, 5))}
                placeholder="XXXXX"
                className="w-full rounded border border-edge bg-black/60 px-4 py-3 text-center font-mono text-2xl tracking-[0.5em] text-amber outline-none focus:border-amber"
              />
              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={joinAndPlay}
                  disabled={busy}
                  className="rounded border border-amber/60 bg-amber/15 py-3 text-sm font-bold text-amber transition hover:bg-amber/25 disabled:opacity-40"
                >
                  {busy ? "CONNECTING…" : "JOIN & FLY"}
                </button>
                <button
                  onClick={() => setMode("root")}
                  className="rounded border border-edge py-3 text-sm text-white/60 hover:text-white"
                >
                  BACK
                </button>
              </div>
              {netStatus && (
                <div className="text-center text-[11px] text-danger">{netStatus}</div>
              )}
            </div>
          )}

          {showControls && (
            <div className="mt-6 w-full max-w-md rounded-lg border border-edge bg-panel/85 p-4 text-left text-[11.5px] leading-relaxed text-white/65 backdrop-blur">
              <div className="mb-2 text-center text-[11px] tracking-[0.3em] text-cyan">FLIGHT CONTROLS</div>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1">
                <span><b className="text-white">W / S</b> — thrust fwd / back</span>
                <span><b className="text-white">A / D</b> — strafe left / right</span>
                <span><b className="text-white">MOUSE</b> — steer ship</span>
                <span><b className="text-white">Q / E</b> — roll</span>
                <span><b className="text-white">SPACE / C</b> — rise / sink</span>
                <span><b className="text-white">SHIFT</b> — boost</span>
                <span><b className="text-white">LMB</b> — fire weapons</span>
                <span><b className="text-white">E</b> — claim / open / loot</span>
                <span><b className="text-white">B</b> — outpost shop</span>
                <span><b className="text-white">TAB</b> — ship hangar</span>
                <span><b className="text-white">ENTER</b> — chat</span>
                <span><b className="text-white">ESC</b> — menu / pause</span>
              </div>
            </div>
          )}
        </div>

        {/* footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 text-[10.5px] text-white/35">
          <div className="flex gap-4">
            <span>★ {kills} kills</span>
            <span>⚑ {claims.length}/8 outposts claimed</span>
            <span className="text-white/50">auto-saved locally</span>
          </div>
          <div className="flex gap-4">
            <span>WebGL · Three.js · PeerJS WebRTC</span>
            <span className="text-cyan/60">deploys on Vercel</span>
          </div>
        </div>
      </div>
    </div>
  );
}
