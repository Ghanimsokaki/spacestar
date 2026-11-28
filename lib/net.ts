"use client";

/**
 * PeerJS (WebRTC) peer-to-peer networking.
 *
 * Topology: star — every client connects to the host; the host relays
 * messages between clients while preserving the original sender id.
 * No game server required, so the game deploys as static files on Vercel.
 */

import Peer, { DataConnection } from "peerjs";

export type NetMessage =
  | {
      t: "hello";
      name: string;
      level: number;
      loadout: unknown;
      color: string;
    }
  | {
      t: "welcome";
      youId: string;
      peers: {
        id: string;
        name: string;
        level: number;
        loadout: unknown;
        color: string;
      }[];
      outposts: Record<
        string,
        { claimedBy: string | null; claimedByName: string | null }
      >;
      /** host's current sim time — new clients start in sync with the server */
      time?: number;
    }
  | {
      t: "join";
      id: string;
      name: string;
      level: number;
      loadout: unknown;
      color: string;
    }
  | { t: "leave"; id: string }
  | {
      t: "state";
      id: string;
      p: [number, number, number];
      q: [number, number, number, number];
      v: [number, number, number];
      thrust: number;
      hp: number;
      mhp: number;
      sh: number;
      msh: number;
    }
  | {
      t: "fire";
      id: string;
      p: [number, number, number];
      dir: [number, number, number];
      color: string;
      dmg: number;
      /** for enemy shots: net id of the intended victim ("enemy" visuals only) */
      tgt?: string;
    }
  | { t: "hitEnemy"; enemyId: string; dmg: number; by: string }
  | { t: "enemyDead"; enemyId: string; by: string }
  | { t: "enemySnap"; snaps: any[] }
  | { t: "damage"; target: string; dmg: number; by: string }
  | { t: "claim"; outpost: string; by: string; byName: string }
  | { t: "chest"; by: string }
  | { t: "chat"; name: string; text: string }
  | { t: "loot"; partId: string; by: string }
  /** host → clients: authoritative sim clock (~1 Hz) so every pilot shares one world time */
  | { t: "timeSync"; now: number }
  /** RTT probe: client → host, host echoes back */
  | { t: "ping"; n: number }
  | { t: "pong"; n: number }
  /** host is shutting the room down */
  | { t: "serverClosed" };

type Handler = (msg: NetMessage, fromId?: string) => void;

export interface PeerInfo {
  id: string;
  name: string;
  level: number;
  loadout: unknown;
  color: string;
}

/** internal envelope preserving the true origin through host relay */
interface Envelope {
  r?: string; // original sender (set when relayed by host)
  m: NetMessage;
}

export class Net {
  peer: Peer | null = null;
  conns: Map<string, DataConnection> = new Map();
  /** host-side registry of everyone in the room */
  registry: Map<string, PeerInfo> = new Map();
  isHost = false;
  id = "";
  code: string | null = null;
  handlers: Set<Handler> = new Set();
  onStatus: (s: string) => void = () => {};
  onPeers: (p: { id: string; name: string }[]) => void = () => {};
  /** true while this side is tearing down on purpose (don't self-report serverClosed) */
  private quiet = false;
  /** messages that arrived before any handler subscribed (welcome race) */
  private pending: { m: NetMessage; f?: string }[] = [];

  get connectedCount() {
    let n = 0;
    this.conns.forEach((c) => c.open && n++);
    return n;
  }

  on(handler: Handler) {
    this.handlers.add(handler);
    // flush anything that arrived before the UI mounted
    if (this.pending.length) {
      const batch = this.pending;
      this.pending = [];
      batch.forEach((p) => this.handlers.forEach((h) => h(p.m, p.f)));
    }
    return () => this.handlers.delete(handler);
  }

  private emit(msg: NetMessage, from?: string) {
    if (this.handlers.size === 0) {
      this.pending.push({ m: msg, f: from });
      if (this.pending.length > 50) this.pending.shift();
      return;
    }
    this.handlers.forEach((h) => h(msg, from));
  }

  private wire(conn: DataConnection, remoteId: string) {
    this.conns.set(remoteId, conn);
    conn.on("data", (data) => {
      try {
        const raw =
          typeof data === "string" ? JSON.parse(data) : (data as Envelope);
        const env = raw as Envelope;
        let msg: NetMessage;
        let from: string | undefined;
        if (env && typeof env === "object" && "m" in env) {
          msg = env.m;
          from = env.r ?? remoteId;
        } else {
          msg = env as NetMessage;
          from = remoteId;
        }
        // host relays client messages to everyone else, keeping origin in r
        if (this.isHost && from !== undefined) {
          if (msg.t === "hello") {
            // handled by app layer; do not relay raw hello
            this.emit(msg, from);
            return;
          }
          this.fanout({ r: from, m: msg }, from);
          this.emit(msg, from);
        } else {
          this.emit(msg, from);
        }
      } catch {
        /* ignore malformed */
      }
    });
    const drop = () => {
      // ignore stale close events from a connection we already replaced/cleared
      if (this.conns.get(remoteId) !== conn) return;
      this.conns.delete(remoteId);
      this.registry.delete(remoteId);
      if (this.isHost) {
        this.fanout({ r: this.id, m: { t: "leave", id: remoteId } });
        // also emit locally so host UI updates
        this.emit({ t: "leave", id: remoteId }, remoteId);
      } else if (this.code && !this.quiet) {
        // client lost its only link to the host → the server is gone
        this.emit({ t: "serverClosed" });
      }
      this.reportPeers();
    };
    conn.on("close", drop);
    conn.on("error", drop);
  }

  private fanout(env: Envelope, exceptId?: string) {
    const s = JSON.stringify(env);
    this.conns.forEach((c, id) => {
      if (id !== exceptId && c.open) {
        try {
          c.send(s);
        } catch {}
      }
    });
  }

  /** host → one specific peer */
  sendTo(id: string, msg: NetMessage) {
    const c = this.conns.get(id);
    if (c?.open) {
      try {
        c.send(JSON.stringify({ m: msg } as Envelope));
      } catch {}
    }
  }

  private reportPeers() {
    const peers: { id: string; name: string }[] = [];
    this.registry.forEach((info, id) => {
      if (id !== this.id) peers.push({ id, name: info.name });
    });
    this.onPeers(peers);
  }

  /** remember a peer's display info (host side) */
  remember(id: string, info: PeerInfo) {
    this.registry.set(id, info);
    this.reportPeers();
  }

  /** Host a room; returns the join code. */
  async host(name: string): Promise<string> {
    this.dispose();
    this.quiet = false;
    this.isHost = true;
    const code = Math.random().toString(36).slice(2, 7).toUpperCase();
    this.code = code;
    this.onStatus("Opening subspace channel…");
    const peer = new Peer(`spacestar-${code}`, {
      debug: 1,
      config: {
        iceServers: [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:19302" },
          { urls: "stun:global.stun.twilio.com:3478" },
        ],
      },
    });
    this.peer = peer;
    peer.on("open", (id) => {
      this.id = id;
      this.onStatus("Hosting — share your code");
    });
    peer.on("connection", (conn) => {
      conn.on("open", () => {
        this.wire(conn, conn.peer);
        this.reportPeers();
      });
    });
    peer.on("error", (err) => {
      this.onStatus(`Connection error: ${err.type}`);
    });
    await new Promise<void>((res) => {
      const iv = setInterval(() => {
        if (this.id) {
          clearInterval(iv);
          res();
        }
      }, 60);
      setTimeout(() => {
        clearInterval(iv);
        res();
      }, 8000);
    });
    return code;
  }

  /** Join a room by code. */
  async join(
    code: string,
    name: string,
    level?: number,
    loadout?: unknown
  ): Promise<boolean> {
    this.dispose();
    this.quiet = false;
    this.isHost = false;
    this.code = code.toUpperCase();
    this.onStatus(`Joining server ${this.code}…`);
    const peer = new Peer({
      debug: 1,
      config: {
        iceServers: [
          { urls: "stun:stun.l.google.com:19302" },
          { urls: "stun:stun1.l.google.com:19302" },
        ],
      },
    });
    this.peer = peer;
    await new Promise<void>((res) => {
      peer.on("open", (id) => {
        this.id = id;
        res();
      });
      peer.on("error", (err) => {
        this.onStatus(`Join failed: ${err.type}`);
        res();
      });
      setTimeout(res, 8000);
    });
    if (!this.id) return false;
    const conn = peer.connect(`spacestar-${this.code}`, {
      reliable: true,
      serialization: "json",
    });
    return new Promise<boolean>((res) => {
      const to = setTimeout(() => {
        this.onStatus("No host found for that code");
        res(false);
      }, 9000);
      conn.on("open", () => {
        clearTimeout(to);
        this.wire(conn, conn.peer);
        this.onStatus("Connected to server");
        // introduce ourselves
        const hello: NetMessage = {
          t: "hello",
          name,
          level: level ?? 1,
          loadout: loadout ?? {},
          color: "#4de3ff",
        };
        try {
          conn.send(JSON.stringify({ m: hello } as Envelope));
        } catch {}
        res(true);
      });
      conn.on("error", () => {
        clearTimeout(to);
        this.onStatus("Peer connection error");
        res(false);
      });
    });
  }

  /** broadcast to all peers (relays through host when client) */
  send(msg: NetMessage) {
    if (this.isHost) {
      this.fanout({ m: msg });
    } else {
      this.conns.forEach((c) => {
        if (c.open) {
          try {
            c.send(JSON.stringify({ m: msg } as Envelope));
          } catch {}
        }
      });
    }
  }

  dispose() {
    // closing our own connections must not be read as "server closed"
    this.quiet = true;
    // tell everyone the room is going away (host only)
    if (this.isHost && this.code && this.conns.size > 0) {
      this.fanout({ m: { t: "serverClosed" } });
    }
    this.conns.forEach((c) => {
      try {
        c.close();
      } catch {}
    });
    this.conns.clear();
    this.registry.clear();
    this.pending = [];
    if (this.peer) {
      try {
        this.peer.destroy();
      } catch {}
      this.peer = null;
    }
    this.isHost = false;
    this.id = "";
    this.code = null;
    // NOTE: handlers are app-level subscriptions and intentionally survive
    // dispose() so players can leave/rejoin rooms without losing wiring.
  }
}

export const net = new Net();
