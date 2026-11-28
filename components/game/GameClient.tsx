"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Vector3, Quaternion } from "three";
import { useGame } from "../../lib/store";
import { net, type NetMessage } from "../../lib/net";
import { world, simTime, peers, enemies, clearPeers, resetProjectiles, pushFloatText, spawnProjectile } from "../../lib/world";
import HUD from "../ui/HUD";
import Hangar from "../ui/Hangar";
import Shop from "../ui/Shop";
import Chat from "../ui/Chat";
import PauseMenu from "../ui/PauseMenu";

const GameScene = dynamic(() => import("./GameScene"), { ssr: false });

const PLAYER_COLOR = "#4de3ff";

export default function GameClient() {
  const panel = useGame((s) => s.panel);
  const chatOpen = useGame((s) => s.chatOpen);
  const running = useGame((s) => s.running);
  const setPanel = useGame((s) => s.setPanel);
  const setChatOpen = useGame((s) => s.setChatOpen);
  const promptSetter = useCallback((p: string | null) => {
    useGame.getState().setPrompt(p);
  }, []);
  const interactionHandler = useRef<(() => void) | null>(null);

  const [showIntro, setShowIntro] = useState(true);

  // ---------------- net wiring ----------------
  useEffect(() => {
    const off = net.on((msg: NetMessage, from?: string) => {
      const s = useGame.getState();
      switch (msg.t) {
        case "hello": {
          // host side: register new pilot, welcome them, announce to others
          if (net.isHost && from) {
            const info = {
              id: from,
              name: msg.name,
              level: msg.level || s.level,
              loadout: (msg.loadout as any)?.hull ? msg.loadout : s.loadout,
              color: PLAYER_COLOR,
            };
            net.remember(from, info);
            // everyone already in the room (incl. host) for the newcomer
            const hostInfo = {
              id: net.id,
              name: s.playerName,
              level: s.level,
              loadout: s.loadout,
              color: PLAYER_COLOR,
            };
            const roster = [
              hostInfo,
              ...Array.from(net.registry.values()).filter((p) => p.id !== from),
            ];
            // translate local "me" claims into the host's real peer id so
            // newcomers don't think THEY own the host's bases
            const claims: typeof s.outposts = {};
            Object.entries(s.outposts).forEach(([id, o]) => {
              claims[id] = {
                claimedBy:
                  o.claimedBy === "me" ? net.id : o.claimedBy,
                claimedByName: o.claimedByName,
              };
            });
            net.sendTo(from, {
              t: "welcome",
              youId: from,
              peers: roster,
              outposts: claims,
              time: simTime.current,
            });
            // tell everyone else about the newcomer
            net.send({ t: "join", ...info });
            s.pushChat("SYSTEM", `${msg.name} joined the wing`);
            s.toast(`${msg.name} joined`, "info");
            const peersArr = [...s.peers];
            if (!peersArr.find((p) => p.id === from)) {
              peersArr.push({ id: from, name: msg.name });
              s.setPeers(peersArr);
            }
          }
          break;
        }
        case "welcome": {
          s.setNetStatus(`Connected · server ${net.code}`);
          // adopt the host's authoritative clock immediately
          if (typeof msg.time === "number") {
            world.timeTarget = msg.time;
            world.timeTargetAge = 0;
          }
          const rosterUI: { id: string; name: string }[] = [];
          msg.peers.forEach((p) => {
            if (p.id === net.id) return;
            ensurePeer(p.id, p.name, p.level, p.loadout as any, p.color);
            rosterUI.push({ id: p.id, name: p.name });
            if (net.isHost) net.remember(p.id, p as any);
          });
          s.setPeers(rosterUI);
          // adopt host outposts
          Object.entries(msg.outposts).forEach(([id, o]) => {
            if (o.claimedBy) s.applyClaim(id, o.claimedBy, o.claimedByName ?? "?");
          });
          break;
        }
        case "join": {
          if (msg.id !== net.id) {
            ensurePeer(msg.id, msg.name, msg.level, msg.loadout as any, msg.color);
            if (net.isHost) net.remember(msg.id, msg as any);
            const peersArr = [...useGame.getState().peers];
            if (!peersArr.find((p) => p.id === msg.id)) {
              peersArr.push({ id: msg.id, name: msg.name });
              useGame.getState().setPeers(peersArr);
            }
          }
          break;
        }
        case "leave": {
          dropPeer(msg.id);
          useGame.getState().pushChat("SYSTEM", "A pilot left the wing");
          break;
        }
        case "state": {
          // every 'state' message is another pilot's; from is preserved by relay
          if (from && from !== net.id) {
            updatePeer(from, msg);
          }
          break;
        }
        case "fire": {
          // spawn incoming shots as projectiles (visual; enemy shots damage only their target)
          if (from && from === net.id) break;
          let owner: string;
          if (msg.id === "me") {
            owner = from ? `peer:${from}` : "player";
          } else if (msg.id.startsWith("e")) {
            owner = msg.tgt === net.id ? `enemy@${net.id}` : "enemy@other";
          } else {
            owner = msg.id;
          }
          spawnProjectile(
            new Vector3(msg.p[0], msg.p[1], msg.p[2]),
            new Vector3(msg.dir[0], msg.dir[1], msg.dir[2]),
            msg.tgt ? 190 : 240,
            msg.dmg,
            owner,
            msg.color,
            3
          );
          break;
        }
        case "hitEnemy": {
          // clients request; host applies then relays to everyone (incl. origin via snap)
          if (!net.isHost) break;
          const e = enemies.find((x) => x.id === msg.enemyId);
          if (e && !e.dead) {
            let dmg = msg.dmg;
            if (e.shield > 0) {
              const abs = Math.min(e.shield, dmg);
              e.shield -= abs;
              dmg -= abs;
            }
            e.hp -= dmg;
            e.state = "engage";
            e.stateT = 0;
            if (e.hp <= 0) {
              e.dead = true;
              e.respawnT = 30;
              pushFloatText(new Vector3(e.pos.x, e.pos.y, e.pos.z), "DESTROYED", "#ff5a6e");
              // announce to everyone; the killer (by === their id) collects the reward
              net.send({ t: "enemyDead", enemyId: e.id, by: msg.by });
            }
          }
          break;
        }
        case "enemyDead": {
          const e = enemies.find((x) => x.id === msg.enemyId);
          if (e) {
            const already = e.dead;
            e.dead = true;
            e.respawnT = 30;
            if (!already && msg.by === net.id) {
              s.addCredits(e.credits);
              s.addXp(e.xp);
              s.addKill(e.kind);
              s.toast(`Destroyed ${e.name} +${e.credits}cr`, "good");
            }
          }
          break;
        }
        case "enemySnap": {
          if (!net.isHost) {
            for (const snap of msg.snaps as any[]) {
              const e = enemies.find((x) => x.id === snap.i);
              if (!e) continue;
              e.pos.x += (snap.p[0] - e.pos.x) * 0.35;
              e.pos.y += (snap.p[1] - e.pos.y) * 0.35;
              e.pos.z += (snap.p[2] - e.pos.z) * 0.35;
              e.quat = { x: snap.q[0], y: snap.q[1], z: snap.q[2], w: snap.q[3] };
              e.hp = snap.h;
              e.shield = snap.s;
              if (snap.d && !e.dead) {
                e.dead = true;
                e.respawnT = 25;
              }
              if (!snap.d && e.dead) {
                e.dead = false;
                e.hp = Math.max(e.hp, 1);
              }
              e.state = snap.st;
            }
          }
          break;
        }
        case "damage": {
          // damage aimed at me (from peer pvp)
          if (msg.target === net.id) {
            let dmg = msg.dmg;
            const st = useGame.getState();
            let sh = st.shield;
            let hp = st.hull;
            if (sh > 0) {
              const abs = Math.min(sh, dmg);
              sh -= abs;
              dmg -= abs;
            }
            hp = Math.max(0, hp - dmg);
            st.setShield(sh);
            st.setHull(hp);
            st.damageFlashNow();
            world.shake = Math.min(1, world.shake + 0.2);
          }
          break;
        }
        case "claim": {
          // fix identity: "me" is relative to the original sender
          const byId = msg.by === "me" ? from ?? "me" : msg.by;
          s.applyClaim(msg.outpost, byId, msg.byName);
          if (byId !== net.id) {
            s.toast(`⚑ ${msg.byName} claimed an outpost`, "info");
          }
          break;
        }
        case "chest": {
          s.addChest();
          break;
        }
        case "chat": {
          s.pushChat(msg.name, msg.text);
          break;
        }
        case "loot": {
          if (msg.by !== net.id) {
            s.toast(`${msg.by === "me" ? "A pilot" : msg.by} salvaged a part`, "info");
          }
          break;
        }
        case "timeSync": {
          // host broadcasts its sim clock ~1 Hz; clients lock onto it and
          // extrapolate with their own dt between broadcasts
          if (net.isHost) break;
          world.timeTarget = msg.now;
          world.timeTargetAge = 0;
          break;
        }
        case "ping": {
          if (net.isHost && from) net.sendTo(from, { t: "pong", n: msg.n });
          break;
        }
        case "pong": {
          const rtt = Math.max(0, Date.now() - msg.n);
          useGame.getState().setPing(rtt);
          break;
        }
        case "serverClosed": {
          if (net.isHost) break;
          const st = useGame.getState();
          if (st.role === "solo") break;
          net.dispose();
          clearPeers();
          resetProjectiles();
          st.pushChat("SYSTEM", "Server closed by host");
          st.toast("Server closed — the host ended the session", "bad");
          st.stopGame();
          st.setRole("solo", null);
          st.setPanel("none");
          break;
        }
      }
    });
    net.onPeers = (list) => {
      const s = useGame.getState();
      s.setPeers(list);
    };
    net.onStatus = (st) => useGame.getState().setNetStatus(st);
    return () => {
      off();
    };
  }, []);

  // ---------------- server tick: clock broadcast + RTT probe ----------------
  useEffect(() => {
    const timeIv = setInterval(() => {
      if (net.isHost && net.connectedCount > 0) {
        net.send({ t: "timeSync", now: simTime.current });
      }
    }, 1000);
    const pingIv = setInterval(() => {
      if (!net.isHost && net.connectedCount > 0) {
        net.send({ t: "ping", n: Date.now() });
      }
    }, 2500);
    return () => {
      clearInterval(timeIv);
      clearInterval(pingIv);
    };
  }, []);

  function ensurePeer(id: string, name: string, level: number, loadout: any, color: string) {
    if (peers.has(id)) return;
    const defaultLoadout = {
      hull: "hull_scout",
      engine: "eng_ion1",
      weapon: "wep_pulse",
      shield: "shd_deflect",
      cockpit: "cpk_recon",
      wing: "wing_stub",
      utility: null,
    };
    peers.set(id, {
      id,
      name,
      level,
      loadout: loadout?.hull ? loadout : defaultLoadout,
      color: color || "#c77dff",
      pos: new Vector3(0, 20, 300),
      quat: new Quaternion(),
      tPos: new Vector3(0, 20, 300),
      tQuat: new Quaternion(),
      vel: new Vector3(),
      thrust: 0.5,
      hp: 100,
      maxHp: 100,
      shield: 50,
      maxShield: 50,
      last: Date.now(),
    });
    useGame.getState().toast(`${name} is flying with you`, "info");
  }

  function dropPeer(id: string) {
    peers.delete(id);
    const arr = useGame.getState().peers.filter((p) => p.id !== id);
    useGame.getState().setPeers(arr);
  }

  function updatePeer(id: string, msg: any) {
    let p = peers.get(id);
    if (!p) {
      ensurePeer(id, "Pilot", 1, null, "#c77dff");
      p = peers.get(id)!;
    }
    p.tPos.set(msg.p[0], msg.p[1], msg.p[2]);
    p.tQuat.set(msg.q[0], msg.q[1], msg.q[2], msg.q[3]);
    p.vel.set(msg.v[0], msg.v[1], msg.v[2]);
    p.thrust = msg.thrust;
    p.hp = msg.hp;
    p.maxHp = msg.mhp;
    p.shield = msg.sh;
    p.maxShield = msg.msh;
    p.last = Date.now();
  }

  // ---------------- global hotkeys ----------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const s = useGame.getState();
      if (!s.running) return;
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === "INPUT" || tag === "TEXTAREA";

      if (e.key === "Escape") {
        if (s.chatOpen) {
          s.setChatOpen(false);
          return;
        }
        if (s.panel === "hangar" || s.panel === "shop") {
          s.setPanel("none");
          return;
        }
        if (s.panel === "pause") {
          s.setPanel("none");
          document.exitPointerLock?.();
          return;
        }
        s.setPanel("pause");
        document.exitPointerLock?.();
        return;
      }
      if (typing) return;

      if (e.key === "Tab") {
        e.preventDefault();
        if (s.panel === "hangar") s.setPanel("none");
        else if (s.panel === "none") s.setPanel("hangar");
        document.exitPointerLock?.();
        return;
      }
      if (e.key.toLowerCase() === "b") {
        if (s.panel === "shop") {
          s.setShop(null);
        } else if (s.panel === "none" && world.nearestInteract?.startsWith("out_")) {
          s.setShop(world.nearestInteract);
        }
        return;
      }
      if (e.key.toLowerCase() === "e") {
        if (s.panel === "none" && !s.chatOpen) interactionHandler.current?.();
        return;
      }
      if (e.key === "Enter") {
        if (s.panel === "none") {
          s.setChatOpen(true);
          s.setPanel("none");
          document.exitPointerLock?.();
        }
        return;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // close chat on click-away handled by input itself

  const closePanel = () => {
    useGame.getState().setPanel("none");
    useGame.getState().setShop(null);
  };

  if (!running) return null;

  return (
    <div className="absolute inset-0 overflow-hidden bg-black">
      <GameScene promptSetter={promptSetter} interactionHandler={interactionHandler} />

      <HUD onInteract={() => interactionHandler.current?.()} />

      <Chat onSend={() => {}} />

      {showIntro && (
        <div
          className="absolute inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur cursor-pointer"
          onClick={() => {
            setShowIntro(false);
            // first click both dismisses preflight AND grabs mouse control
            setTimeout(() => {
              document.querySelector("canvas")?.requestPointerLock?.();
            }, 30);
          }}
        >
          <div className="max-w-lg px-6 text-center">
            <div className="text-[11px] tracking-[0.5em] text-cyan/70">PRE-FLIGHT</div>
            <h2 className="mt-2 text-3xl font-black tracking-widest text-white">
              CLEAR FOR LAUNCH
            </h2>
            <div className="mx-auto mt-5 grid max-w-sm grid-cols-2 gap-2 text-left text-[11.5px] text-white/60">
              <span><b className="text-white">WASD</b> thrust/strafe</span>
              <span><b className="text-white">MOUSE</b> steer</span>
              <span><b className="text-white">SHIFT</b> boost</span>
              <span><b className="text-white">LMB</b> fire</span>
              <span><b className="text-white">E</b> claim/loot</span>
              <span><b className="text-white">B</b> shop</span>
              <span><b className="text-white">TAB</b> hangar</span>
              <span><b className="text-white">ESC</b> pause</span>
            </div>
            <div className="mt-6 animate-pulse text-sm tracking-[0.3em] text-cyan">
              CLICK ANYWHERE TO ENGAGE
            </div>
            <p className="mt-4 text-[11px] text-white/40">
              Fly to a planet's outpost and press <b className="text-white">E</b> to claim it as
              your base. Loot chests for rare parts. Destroy raiders to level up.
            </p>
          </div>
        </div>
      )}

      {panel === "hangar" && <Hangar onClose={closePanel} />}
      {panel === "shop" && <Shop onClose={closePanel} />}
      {panel === "pause" && !chatOpen && (
        <PauseMenu
          onResume={() => {
            setPanel("none");
          }}
          onHangar={() => setPanel("hangar")}
          onQuit={() => {
            // zustand persist already auto-saves; just tear down the session
            net.dispose();
            clearPeers();
            resetProjectiles();
            useGame.getState().stopGame();
            useGame.getState().setRole("solo", null);
            useGame.setState({ panel: "none" });
          }}
        />
      )}

      {/* net status ribbon */}
      {useGame((s) => s.role) !== "solo" && <NetRibbon />}
    </div>
  );
}

function NetRibbon() {
  const role = useGame((s) => s.role);
  const roomCode = useGame((s) => s.roomCode);
  const peersList = useGame((s) => s.peers);
  const status = useGame((s) => s.netStatus);
  const ping = useGame((s) => s.ping);
  return (
    <div className="pointer-events-none absolute left-1/2 top-2 -translate-x-1/2 rounded-full border border-ok/40 bg-black/70 px-4 py-1 text-[10px] tracking-widest text-ok backdrop-blur">
      {role === "host" ? `SERVER ${roomCode} · HOST` : `SERVER ${roomCode}`} ·{" "}
      {peersList.length + 1} PILOTS
      {ping > 0 && (
        <span className={ping < 80 ? "ml-2 text-ok/80" : ping < 200 ? "ml-2 text-amber" : "ml-2 text-danger"}>
          {ping}ms
        </span>
      )}
      {status && <span className="ml-2 text-white/40">{status}</span>}
    </div>
  );
}
