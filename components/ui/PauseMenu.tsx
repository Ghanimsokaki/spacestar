"use client";

import { useEffect, useState } from "react";
import { useGame } from "../../lib/store";
import { net } from "../../lib/net";
import { clearPeers } from "../../lib/world";
import { formatCredits } from "../../lib/stats";

/**
 * ESC pause menu + shared-server status + settings.
 */
export default function PauseMenu({
  onResume,
  onQuit,
  onHangar,
}: {
  onResume: () => void;
  onQuit: () => void;
  onHangar: () => void;
}) {
  const [tab, setTab] = useState<"pause" | "multiplayer" | "settings">("pause");
  const credits = useGame((s) => s.credits);
  const level = useGame((s) => s.level);
  const kills = useGame((s) => s.kills);
  const claims = useGame((s) => s.claimedOutposts);
  const role = useGame((s) => s.role);
  const roomCode = useGame((s) => s.roomCode);
  const peersList = useGame((s) => s.peers);
  const netStatus = useGame((s) => s.netStatus);
  const playerName = useGame((s) => s.playerName);
  const setPlayerName = useGame((s) => s.setPlayerName);

  const [busy, setBusy] = useState(false);
  const [sens, setSens] = useState(() => Number(localStorage.getItem("ss_sens") ?? "1"));
  const [showStars, setShowStars] = useState(true);

  useEffect(() => {
    localStorage.setItem("ss_sens", String(sens));
  }, [sens]);

  async function connectToServer() {
    setBusy(true);
    try {
      const st = useGame.getState();
      const ok = await net.connect(playerName, st.level, st.loadout);
      if (ok) {
        useGame.getState().setRole("client", net.code);
        useGame.getState().toast(`On the shared server ${net.code}`, "good");
      } else {
        useGame.getState().toast("Server unreachable — try again", "bad");
      }
    } finally {
      setBusy(false);
    }
  }

  function leaveRoom() {
    net.dispose();
    clearPeers();
    useGame.getState().setRole("solo", null);
    useGame.getState().setPeers([]);
    useGame.getState().toast("Left the server — flying solo", "info");
  }

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/80 backdrop-blur-sm">
      <div className="w-[560px] max-w-[94vw] overflow-hidden rounded-lg border border-edge bg-panel shadow-glow">
        {/* tabs */}
        <div className="flex border-b border-edge">
          {(["pause", "multiplayer", "settings"] as const).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={`flex-1 py-2.5 text-[11px] tracking-[0.25em] uppercase transition ${
                tab === t ? "bg-cyan/10 text-cyan" : "text-white/45 hover:text-white/80"
              }`}
            >
              {t === "pause" ? "Menu" : t === "multiplayer" ? "Multiplayer" : "Settings"}
            </button>
          ))}
        </div>

        <div className="p-5">
          {tab === "pause" && (
            <div>
              <div className="mb-4 grid grid-cols-4 gap-2 text-center">
                {[
                  ["CR", formatCredits(credits)],
                  ["LVL", String(level)],
                  ["KILLS", String(kills)],
                  ["BASES", `${claims.length}/8`],
                ].map(([k, v]) => (
                  <div key={k} className="rounded border border-edge bg-black/40 py-2.5">
                    <div className="text-[9px] tracking-widest text-white/40">{k}</div>
                    <div className="text-lg font-bold text-cyan">{v}</div>
                  </div>
                ))}
              </div>
              <div className="space-y-2">
                <MenuBtn
                  onClick={() => {
                    onResume();
                    // re-engage flight controls immediately (user gesture)
                    setTimeout(() => {
                      document
                        .querySelector("canvas")
                        ?.requestPointerLock?.();
                    }, 30);
                  }}
                  primary
                >
                  ▶ RESUME FLIGHT
                </MenuBtn>
                <MenuBtn onClick={onHangar}>🛠 OPEN HANGAR [TAB]</MenuBtn>
                <MenuBtn onClick={() => setTab("multiplayer")}>🌐 SERVER / MULTIPLAYER</MenuBtn>
                <MenuBtn onClick={onQuit}>⏏ SAVE & EXIT TO MENU</MenuBtn>
              </div>
              <p className="mt-4 text-center text-[10px] text-white/30">
                Progress auto-saves locally. Progress survives death — but costs 8% credits.
              </p>
            </div>
          )}

          {tab === "multiplayer" && (
            <div>
              <div className="mb-3 rounded border border-edge/60 bg-black/30 p-3 text-[11px] leading-relaxed text-white/45">
                <b className="text-white/70">Shared server</b> — every pilot flies on one
                always-on server. Jump in from the main menu's
                <b className="text-cyan"> PLAY ONLINE</b>; your credits, parts and claimed
                bases are carried over. <b className="text-white/70">Server</b>{" "}
                <span className="font-mono text-amber">{roomCode || "—"}</span> ·{" "}
                <span className="text-cyan">{peersList.length + (role === "client" ? 1 : 0)} pilots</span>
                {netStatus ? ` · ${netStatus}` : ""}
              </div>

              <div className="grid grid-cols-2 gap-3">
                <button
                  onClick={connectToServer}
                  disabled={busy || role === "client"}
                  className="rounded border border-cyan/60 bg-cyan/10 py-3 text-sm font-bold tracking-wider text-cyan transition hover:bg-cyan/20 disabled:opacity-40"
                >
                  {busy ? "CONNECTING…" : role === "client" ? "✓ ON SERVER" : "🌐 CONNECT"}
                </button>
                <button
                  onClick={leaveRoom}
                  disabled={role !== "client"}
                  className="rounded border border-danger/50 bg-danger/10 py-3 text-sm font-bold tracking-wider text-danger transition hover:bg-danger/20 disabled:opacity-40"
                >
                  DISCONNECT
                </button>
              </div>

              <div className="mt-3 rounded border border-edge/60 bg-black/30 p-3 text-[11px] leading-relaxed text-white/45">
                <b className="text-white/70">How servers work:</b> one dedicated game server
                runs the shared world — it ticks the clock, simulates enemies, resolves combat
                and relays every shot to all pilots over WebSocket (HTTP long-poll fallback).
                Everyone on the server sees the same planets, enemies and salvage. The web app
                itself stays fully static and deploys on Vercel.
              </div>
            </div>
          )}

          {tab === "settings" && (
            <div className="space-y-5">
              <div>
                <label className="flex justify-between text-[11px] tracking-widest text-white/60">
                  <span>MOUSE SENSITIVITY</span>
                  <span className="text-cyan">{sens.toFixed(2)}</span>
                </label>
                <input
                  type="range"
                  min={0.4}
                  max={2.5}
                  step={0.05}
                  value={sens}
                  onChange={(e) => setSens(Number(e.target.value))}
                  className="mt-2 w-full accent-cyan"
                />
              </div>
              <div>
                <label className="flex justify-between text-[11px] tracking-widest text-white/60">
                  <span>PILOT CALLSIGN</span>
                </label>
                <input
                  value={playerName}
                  onChange={(e) => setPlayerName(e.target.value)}
                  maxLength={18}
                  className="mt-2 w-full rounded border border-edge bg-black/50 px-3 py-2 text-sm text-white outline-none focus:border-cyan"
                />
              </div>
              <label className="flex items-center gap-2 text-[11px] text-white/60">
                <input
                  type="checkbox"
                  checked={showStars}
                  onChange={(e) => setShowStars(e.target.checked)}
                  className="accent-cyan"
                  disabled
                />
                VOLUMETRIC STARFIELD (on)
              </label>
              <div className="rounded border border-edge/60 bg-black/30 p-3 text-[10.5px] leading-relaxed text-white/45">
                CONTROLS — <b className="text-white/70">WASD</b> thrust/strafe ·{" "}
                <b className="text-white/70">MOUSE</b> steer · <b className="text-white/70">SHIFT</b>{" "}
                boost · <b className="text-white/70">LMB</b> fire · <b className="text-white/70">Q/E</b>{" "}
                roll · <b className="text-white/70">SPACE/C</b> up/down · <b className="text-white/70">E</b>{" "}
                interact · <b className="text-white/70">B</b> shop · <b className="text-white/70">TAB</b>{" "}
                hangar · <b className="text-white/70">F</b> free cam ·{" "}
                <b className="text-white/70">ENTER</b> chat ·{" "}
                <b className="text-white/70">ESC</b> menu
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MenuBtn({
  children,
  onClick,
  primary,
}: {
  children: React.ReactNode;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={`w-full rounded border py-3 text-sm font-bold tracking-[0.2em] transition ${
        primary
          ? "border-cyan/70 bg-cyan/15 text-cyan hover:bg-cyan/25 hover:shadow-glow"
          : "border-edge bg-black/30 text-white/70 hover:border-white/40 hover:text-white"
      }`}
    >
      {children}
    </button>
  );
}
