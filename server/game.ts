/**
 * The one shared SpaceStar server (task e).
 *
 * Replaces the old PeerJS host role: every player auto-joins this single
 * process, which relays messages, ticks the sim clock (timeSync), runs the
 * enemy AI authoritatively (enemySnap), resolves hitEnemy → enemyDead for
 * everyone, answers pings, and persists outpost claims to server/state.json.
 *
 * Transport-agnostic: WebSocket connections and HTTP long-poll sessions
 * both call `attach`/`handleMessage`/`detach`.
 */

import fs from "node:fs";
import path from "node:path";
import { enemies } from "../lib/world";
import { stepEnemies, spawnSystemEnemies, type SimTarget } from "../lib/enemysim";
import type { NetMessage, Envelope } from "../lib/net";
import type { Loadout } from "../lib/types";
import { STARTER_LOADOUT } from "../lib/stats";

export const SERVER_CODE = process.env.SERVER_CODE || "FRONTIER";

interface Session {
  id: string;
  name: string;
  level: number;
  loadout: Loadout;
  color: string;
  /** last known ship position for AI targeting */
  pos: { x: number; y: number; z: number };
  /** queued frames for poll transports; WS flushes immediately */
  outbox: string[];
  /** resolved when a poll recv arrives or a frame is pushed */
  wake: (() => void) | null;
  lastSeen: number;
  /** true once hello has been processed (30 s grace otherwise) */
  welcomed: boolean;
  /** transport hooks — exactly one set per live session */
  flush: () => void;
  close: () => void;
}

interface ClaimEntry {
  claimedBy: string;
  claimedByName: string;
}

const STATE_FILE = path.join(process.cwd(), "server", "state.json");
const POLL_IDLE_MS = 60_000;
const WS_HELLO_MS = 30_000;
const POLL_WAIT_S = 25; // must match lib/net.ts

let idSeq = 0;

export class GameServer {
  private sessions = new Map<string, Session>();
  private outposts: Record<string, ClaimEntry> = {};
  private claimsDirty = false;
  private claimsTimer: ReturnType<typeof setTimeout> | null = null;

  /** shared sim clock (seconds) — same blend semantics as the old host */
  simTime = Date.now() / 1000 - 1700000000;
  private lastTick = Date.now();

  constructor() {
    this.loadClaims();
    spawnSystemEnemies();
    // keep simTime advancing even with zero players so late joiners get a sane clock
    setInterval(() => this.tick(), 1000 / 20).unref?.();
    setInterval(() => this.sweep(), 5000).unref?.();
    process.on("SIGINT", () => this.shutdown());
    process.on("SIGTERM", () => this.shutdown());
  }

  // ── lifecycle ────────────────────────────────────────────────────────

  /** register a transport; returns session id after `handleMessage(hello)` */
  attach(
    hooks: { flush: () => void; close: () => void },
    hello?: Extract<NetMessage, { t: "hello" }>
  ): string {
    const id = "p" + (idSeq++).toString(36) + Math.random().toString(36).slice(2, 6);
    const s: Session = {
      id,
      name: hello?.name ?? "?",
      level: hello?.level ?? 1,
      loadout: hello?.loadout ?? STARTER_LOADOUT,
      color: hello?.color ?? "#4de3ff",
      pos: { x: 0, y: 12, z: 340 },
      outbox: [],
      wake: null,
      lastSeen: Date.now(),
      welcomed: false,
      flush: hooks.flush,
      close: hooks.close,
    };
    this.sessions.set(id, s);
    if (hello) {
      this.handleHello(s, hello);
    } else {
      // WS: give the socket 30 s to say hello before dropping it
      setTimeout(() => {
        const cur = this.sessions.get(id);
        if (cur && !cur.welcomed) this.drop(cur);
      }, WS_HELLO_MS).unref?.();
    }
    return id;
  }

  detach(id: string): void {
    const s = this.sessions.get(id);
    if (s) this.drop(s);
  }

  private drop(s: Session): void {
    if (!this.sessions.delete(s.id)) return;
    if (s.wake) {
      s.wake();
      s.wake = null;
    }
    try {
      s.close();
    } catch { /* already gone */ }
    this.broadcast({ m: { t: "leave", id: s.id } }, s.id);
  }

  // ── message pipeline (shared by WS + poll) ───────────────────────────

  handleMessage(sid: string, msg: NetMessage): void {
    const s = this.sessions.get(sid);
    if (!s) return;
    s.lastSeen = Date.now();
    if (msg.t === "hello") {
      this.handleHello(s, msg);
      return;
    }
    if (!s.welcomed) return;
    switch (msg.t) {
      case "state":
        s.pos = { x: msg.p[0], y: msg.p[1], z: msg.p[2] };
        this.relay(s, msg);
        break;
      case "fire":
      case "damage":
      case "chat":
      case "chest":
      case "loot":
      case "join": // clients never send join; ignore
        if (msg.t !== "join") this.relay(s, msg);
        break;
      case "claim": {
        // last-write-wins registry, persisted
        this.outposts[msg.outpost] = {
          claimedBy: s.id,
          claimedByName: (msg.byName || s.name).slice(0, 24),
        };
        this.scheduleClaimsSave();
        this.relay(s, { ...msg, by: s.id });
        break;
      }
      case "hitEnemy":
        this.applyHit(s, msg.enemyId, msg.dmg);
        break;
      case "ping":
        this.deliver(s, { m: { t: "pong", n: msg.n } });
        break;
      case "leave":
        this.drop(s);
        break;
      default:
        // welcome/join/leave/enemySnap/timeSync/pong/serverClosed are server-only
        break;
    }
  }

  private handleHello(s: Session, msg: Extract<NetMessage, { t: "hello" }>): void {
    s.name = msg.name.slice(0, 16) || "?";
    s.level = msg.level;
    s.loadout = msg.loadout ?? {};
    s.color = msg.color;
    const first = !s.welcomed;
    s.welcomed = true;

    // roster = everyone else (GameClient skips p.id === net.id itself)
    const peers = [...this.sessions.values()]
      .filter((o) => o.id !== s.id && o.welcomed)
      .map((o) => ({ id: o.id, name: o.name, level: o.level, loadout: o.loadout, color: o.color }));

    this.deliver(s, {
      m: {
        t: "welcome",
        youId: s.id,
        peers,
        outposts: this.outposts,
        time: this.simTime,
        code: SERVER_CODE,
      },
    });
    if (first) {
      this.broadcast(
        {
          m: {
            t: "join",
            id: s.id,
            name: s.name,
            level: s.level,
            loadout: s.loadout,
            color: s.color,
          },
        },
        s.id
      );
    }
  }

  /** relay to every OTHER session, stamped with the origin id */
  private relay(from: Session, msg: NetMessage): void {
    const env: Envelope = { r: from.id, m: msg };
    const raw = JSON.stringify(env);
    for (const o of this.sessions.values()) {
      if (o.id === from.id || !o.welcomed) continue;
      this.deliver(o, env, raw);
    }
  }

  private broadcast(env: Envelope, exceptId?: string): void {
    const raw = JSON.stringify(env);
    for (const o of this.sessions.values()) {
      if (o.id === exceptId || !o.welcomed) continue;
      this.deliver(o, env, raw);
    }
  }

  private deliver(s: Session, env: Envelope, raw = JSON.stringify(env)): void {
    s.outbox.push(raw);
    // WS flush drains the socket queue; poll leaves frames for recv
    s.flush();
    if (s.wake) {
      const w = s.wake;
      s.wake = null;
      w();
    }
  }

  // ── authority: enemy hits ───────────────────────────────────────────

  private applyHit(from: Session, enemyId: string, dmg: number): void {
    const e = enemies.find((x) => x.id === enemyId);
    if (!e || e.dead) return;
    let d = dmg;
    if (e.shield > 0) {
      const abs = Math.min(e.shield, d); // shield-first like GameScene
      e.shield -= abs;
      d -= abs;
    }
    e.hp -= d;
    e.state = "engage";
    if (e.hp <= 0) {
      e.dead = true;
      e.respawnT = 30;
      // to EVERYONE including the shooter — rewards are keyed by `by`
      this.broadcast({ m: { t: "enemyDead", enemyId: e.id, by: from.id } });
    }
  }

  // ── frame loop ──────────────────────────────────────────────────────

  private tick(): void {
    const now = Date.now();
    const dt = Math.min(0.1, (now - this.lastTick) / 1000);
    this.lastTick = now;
    this.simTime += dt;
    if (this.sessions.size === 0) return;

    // AI targets = live players' latest positions
    const targets: SimTarget[] = [];
    for (const s of this.sessions.values()) {
      if (s.welcomed) targets.push({ key: s.id, pos: s.pos });
    }
    stepEnemies(enemies, dt, this.simTime, targets, (e, origin, dir, tgtKey) => {
      // broadcast the shot; victims spawn/apply it themselves (tgt = session id)
      this.broadcast({
        m: {
          t: "fire",
          id: e.id,
          p: [origin.x, origin.y, origin.z],
          dir: [dir.x, dir.y, dir.z],
          color: "#ff5a6e",
          dmg: e.damage,
          tgt: tgtKey,
        },
      });
    });

    // clock sync ~1 Hz
    this.maybeBroadcast("time", 1000, () => ({ t: "timeSync", now: this.simTime }));
    // enemy reconciliation ~8 Hz
    this.maybeBroadcast("snap", 125, () => ({
      t: "enemySnap",
      snaps: enemies.map((e) => ({
        i: e.id,
        p: [e.pos.x, e.pos.y, e.pos.z] as [number, number, number],
        q: [e.quat.x, e.quat.y, e.quat.z, e.quat.w] as [number, number, number, number],
        h: e.hp,
        s: e.shield,
        d: e.dead,
        st: e.state,
      })),
    }));
  }

  private lastSent: Record<string, number> = { time: 0, snap: 0 };
  private maybeBroadcast(
    key: "time" | "snap",
    intervalMs: number,
    build: () => NetMessage
  ): void {
    const now = Date.now();
    if (now - (this.lastSent[key] ?? 0) < intervalMs) return;
    this.lastSent[key] = now;
    this.broadcast({ m: build() });
  }

  /** poll recv: hold the response until frames arrive (25 s cap) */
  waitForFrames(s: Session, waitS: number, done: (events: string[]) => void): void {
    if (s.outbox.length) {
      done(s.outbox.splice(0));
      return;
    }
    let finished = false;
    const finish = (events: string[]) => {
      if (finished) return;
      finished = true;
      done(events);
    };
    const timer = setTimeout(() => {
      if (s.wake === wake) s.wake = null;
      finish([]);
    }, Math.max(1, Math.min(waitS, POLL_WAIT_S)) * 1000);
    const wake = () => {
      clearTimeout(timer);
      finish(s.outbox.splice(0));
    };
    s.wake = wake;
  }

  getSession(sid: string): Session | undefined {
    return this.sessions.get(sid);
  }

  // ── persistence ─────────────────────────────────────────────────────

  private loadClaims(): void {
    try {
      if (fs.existsSync(STATE_FILE)) {
        const data = JSON.parse(fs.readFileSync(STATE_FILE, "utf8"));
        if (data && typeof data === "object") this.outposts = data.outposts ?? data;
      }
    } catch {
      // corrupted state — start clean rather than crash
    }
  }

  private scheduleClaimsSave(): void {
    this.claimsDirty = true;
    if (this.claimsTimer) return;
    this.claimsTimer = setTimeout(() => {
      this.claimsTimer = null;
      if (!this.claimsDirty) return;
      this.claimsDirty = false;
      try {
        fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
        fs.writeFileSync(STATE_FILE, JSON.stringify({ outposts: this.outposts }, null, 2));
      } catch (err) {
        console.error("[server] claim save failed:", err);
      }
    }, 400);
  }

  private sweep(): void {
    const now = Date.now();
    for (const s of [...this.sessions.values()]) {
      if (now - s.lastSeen > POLL_IDLE_MS) this.drop(s);
    }
  }

  shutdown(): void {
    this.broadcast({ m: { t: "serverClosed" } });
    if (this.claimsTimer) {
      clearTimeout(this.claimsTimer);
      this.claimsTimer = null;
    }
    if (this.claimsDirty) {
      try {
        fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
        fs.writeFileSync(STATE_FILE, JSON.stringify({ outposts: this.outposts }, null, 2));
      } catch { /* best effort */ }
    }
    for (const s of [...this.sessions.values()]) this.drop(s);
    process.exit(0);
  }
}
