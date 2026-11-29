"use client";

/**
 * Client transport to the ONE shared game server (task e).
 *
 * WS `/ws` is the primary link; if the preview proxy blocks the upgrade,
 * `/api/net/*` HTTP long-poll takes over. There is no peer-to-peer anymore:
 * every message goes to the server, which relays it (`{r: from, m}` back
 * out). The server assigns ids, hands out `welcome`, ticks the sim clock
 * and is the authority on enemy hits / claims.
 *
 * API kept from the PeerJS era so call sites barely change:
 *   net.on(handler) / net.send(msg) / net.id / net.code / net.isHost
 *   net.connectedCount / net.onStatus / net.dispose()
 * `isHost` is always false now — the server is the host.
 */

import type { Loadout } from "./types";

export type NetMessage =
  | { t: "hello"; name: string; level: number; loadout: Loadout; color: string }
  | {
      t: "welcome";
      youId: string;
      peers: { id: string; name: string; level: number; loadout: Loadout; color: string }[];
      outposts: Record<string, { claimedBy: string | null; claimedByName: string | null }>;
      time: number;
      code?: string;
    }
  | { t: "join"; id: string; name: string; level: number; loadout: Loadout; color: string }
  | { t: "leave"; id: string }
  | { t: "state"; id: string; p: [number, number, number]; q: [number, number, number, number] }
  | { t: "fire"; id: string; p: [number, number, number]; dir: [number, number, number]; color: string; dmg: number; tgt?: string }
  | { t: "hitEnemy"; enemyId: string; dmg: number; by: string }
  | { t: "enemyDead"; enemyId: string; by: string }
  | { t: "enemySnap"; snaps: { i: string; p: [number, number, number]; q: [number, number, number, number]; h: number; s: number; d: boolean; st: string }[] }
  | { t: "damage"; target: string; dmg: number; by: string }
  | { t: "claim"; outpost: string; by: string; byName: string }
  | { t: "chest"; by: string }
  | { t: "chat"; name: string; text: string }
  | { t: "loot"; partId: string; by: string }
  | { t: "timeSync"; now: number }
  | { t: "ping"; n: number }
  | { t: "pong"; n: number }
  | { t: "serverClosed" };

/** server→client envelope: `r` = original sender; client→server is bare {m} */
export interface Envelope {
  r?: string;
  m: NetMessage;
}

type Handler = (msg: NetMessage, from?: string) => void;

const HELLO_TIMEOUT = 4000; // WS attempt
const TOTAL_TIMEOUT = 8000; // WS + poll budget
const POLL_WAIT_S = 25; // server long-poll hold

export class Net {
  /** always false — the dedicated server is the host now */
  isHost = false;
  id = "";
  code: string | null = null;
  handlers = new Set<Handler>();
  onStatus: (s: string) => void = () => {};
  /** messages that arrived before a handler was attached (GameClient drains) */
  pending: { m: NetMessage; from?: string }[] = [];
  private quiet = true;
  private ws: WebSocket | null = null;
  private mode: "ws" | "poll" | null = null;
  private sid: string | null = null;
  private sendChain: Promise<void> = Promise.resolve();
  private pollAbort: AbortController | null = null;

  get connectedCount(): number {
    return this.mode === "ws" && this.ws && this.ws.readyState === WebSocket.OPEN
      ? 1
      : this.mode === "poll" && this.sid
        ? 1
        : 0;
  }

  on(handler: Handler): () => void {
    this.handlers.add(handler);
    // flush anything that arrived before GameClient mounted
    while (this.pending.length) {
      const p = this.pending.shift()!;
      handler(p.m, p.from);
    }
    return () => this.handlers.delete(handler);
  }

  private emit(msg: NetMessage, from?: string): void {
    if (this.handlers.size === 0) {
      this.pending.push({ m: msg, from });
      return;
    }
    for (const h of this.handlers) h(msg, from);
  }

  /** dispatch one server envelope; welcome intercepts set id/code first */
  private dispatch(raw: string): void {
    let env: Envelope;
    try {
      env = JSON.parse(raw);
    } catch {
      return;
    }
    if (!env || typeof env !== "object" || !env.m) return;
    if (env.m.t === "welcome") {
      this.id = env.m.youId;
      if (env.m.code) this.code = env.m.code;
    }
    this.emit(env.m, env.r);
  }

  /**
   * Connect to the shared server. Tries WS first (4 s), falls back to
   * HTTP long-poll (budget8 s total). Resolves false if unreachable.
   */
  async connect(name: string, level: number, loadout: Loadout): Promise<boolean> {
    this.dispose(); // quiet-close any prior transport
    this.quiet = false;
    this.onStatus("Connecting to Frontier server…");
    const hello: NetMessage = { t: "hello", name, level, loadout, color: "#4de3ff" };
    const t0 = Date.now();
    if (await this.connectWS(hello, HELLO_TIMEOUT)) return true;
    if (this.quiet) return false;
    const remaining = TOTAL_TIMEOUT - (Date.now() - t0);
    if (remaining > 400 && (await this.connectPoll(hello, remaining))) return true;
    if (!this.quiet) this.onStatus("Could not reach the server");
    return false;
  }

  private connectWS(hello: NetMessage, timeout: number): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(ok);
      };
      const proto = location.protocol === "https:" ? "wss:" : "ws:";
      let sock: WebSocket;
      try {
        sock = new WebSocket(`${proto}//${location.host}/ws`);
      } catch {
        done(false);
        return;
      }
      const timer = setTimeout(() => {
        try {
          sock.close();
        } catch { /* noop */ }
        done(false);
      }, timeout);
      sock.onopen = () => {
        sock.send(JSON.stringify({ m: hello }));
      };
      sock.onmessage = (ev) => {
        if (settled) {
          if (typeof ev.data === "string") this.dispatch(ev.data);
          return;
        }
        // first message must be the welcome
        let env: Envelope | null = null;
        try {
          env = JSON.parse(String(ev.data));
        } catch {
          env = null;
        }
        if (env?.m?.t === "welcome") {
          this.ws = sock;
          this.mode = "ws";
          done(true);
          this.dispatch(String(ev.data));
          this.onStatus(`Connected · server ${this.code ?? "FRONTIER"}`);
          this.startWSLoop(sock);
        } else if (env) {
          // non-welcome first message: accept anyway (server always welcomes first)
          this.ws = sock;
          this.mode = "ws";
          done(true);
          this.dispatch(String(ev.data));
          this.startWSLoop(sock);
        }
      };
      sock.onerror = () => {
        done(false);
      };
      sock.onclose = () => {
        if (!settled) {
          done(false);
          return;
        }
        if (!this.quiet && this.mode === "ws") {
          this.mode = null;
          this.ws = null;
          this.emit({ t: "serverClosed" });
        }
      };
    });
  }

  private startWSLoop(sock: WebSocket): void {
    sock.onmessage = (ev) => {
      if (typeof ev.data === "string") this.dispatch(ev.data);
    };
  }

  private async connectPoll(hello: NetMessage, timeout: number): Promise<boolean> {
    const ac = new AbortController();
    this.pollAbort = ac;
    const timer = setTimeout(() => ac.abort(), timeout);
    try {
      const res = await fetch("/api/net/open", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(hello),
        signal: ac.signal,
      });
      if (!res.ok) return false;
      const data = (await res.json()) as { sid?: string; events?: string[] };
      if (!data.sid) return false;
      clearTimeout(timer);
      this.sid = data.sid;
      this.mode = "poll";
      this.onStatus(`Connected · server ${this.code ?? "FRONTIER"}`);
      for (const raw of data.events ?? []) this.dispatch(raw);
      void this.pollLoop();
      return true;
    } catch {
      clearTimeout(timer);
      return false;
    }
  }

  private async pollLoop(): Promise<void> {
    const sid = this.sid;
    while (!this.quiet && this.mode === "poll" && this.sid === sid) {
      try {
        const res = await fetch("/api/net/recv", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sid, wait: POLL_WAIT_S }),
        });
        if (!res.ok) throw new Error(`recv ${res.status}`);
        const data = (await res.json()) as { events?: string[] };
        for (const raw of data.events ?? []) this.dispatch(raw);
      } catch {
        if (this.quiet || this.mode !== "poll" || this.sid !== sid) return;
        this.mode = null;
        this.sid = null;
        this.emit({ t: "serverClosed" });
        return;
      }
    }
  }

  /** fire-and-forget to the server; no-op when offline (solo play) */
  send(msg: NetMessage): void {
    if (this.mode === "ws" && this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ m: msg }));
      return;
    }
    if (this.mode === "poll" && this.sid) {
      const sid = this.sid;
      // chained so poll posts hit the server in send order
      this.sendChain = this.sendChain.then(async () => {
        try {
          await fetch("/api/net/send", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sid, m: msg }),
          });
        } catch { /* recv loop reports death */ }
      });
    }
  }

  /** targeted send — server routes to one session (kept for API parity) */
  sendTo(_id: string, msg: NetMessage): void {
    this.send(msg);
  }

  /** quiet-close both transports; never emits serverClosed */
  dispose(): void {
    this.quiet = true;
    this.mode = null;
    if (this.ws) {
      try {
        this.ws.close();
      } catch { /* noop */ }
      this.ws = null;
    }
    if (this.pollAbort) {
      try {
        this.pollAbort.abort();
      } catch { /* noop */ }
      this.pollAbort = null;
    }
    if (this.sid) {
      const sid = this.sid;
      this.sid = null;
      try {
        void fetch("/api/net/close", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ sid }),
        });
      } catch { /* noop */ }
    }
    this.id = "";
    this.code = null;
    this.pending = [];
  }
}

/** the singleton every component talks to */
export const net = new Net();
