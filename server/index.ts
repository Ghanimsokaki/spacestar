/**
 * SpaceStar unified server (task e): ONE process, ONE port.
 *
 *   • Next.js (dev HMR or prod build) for the web app
 *   • WS  `/ws`              — primary game transport
 *   • HTTP `/api/net/*`      — long-poll fallback
 *
 * Run:  npm run dev   (tsx server/index.ts, Next dev)
 *       npm run build && npm start   (tsx server/index.ts, Next prod)
 */

import http from "node:http";
import next from "next";
import { WebSocketServer, WebSocket } from "ws";
import { parseUrl } from "next/dist/shared/lib/router/utils/parse-url";
import { GameServer, SERVER_CODE } from "./game";

const dev = process.env.NODE_ENV !== "production";
const port = Number(process.env.PORT || 3000);

const app = next({ dev });
const handle = app.getRequestHandler();
const upgrade = app.getUpgradeHandler(); // Next HMR / fast refresh

const game = new GameServer();

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (c) => {
      data += c;
      if (data.length > 64 * 1024) {
        reject(new Error("body too large"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

function json(res: http.ServerResponse, code: number, body: unknown): void {
  res.writeHead(code, {
    "content-type": "application/json",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

/** HTTP long-poll transport — mirrors the WS flow message-for-message */
async function handleNetApi(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  url: URL
): Promise<void> {
  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "POST, OPTIONS",
      "access-control-allow-headers": "content-type",
    });
    res.end();
    return;
  }
  if (req.method !== "POST") {
    json(res, 405, { error: "POST only" });
    return;
  }
  try {
    const body = JSON.parse((await readBody(req)) || "{}");
    const path = url.pathname;
    if (path === "/api/net/open") {
      const sid = game.attach(
        {
          // poll session: frames wait in the outbox until recv drains them
          flush: () => {},
          close: () => {},
        },
        body
      );
      const s = game.getSession(sid)!;
      json(res, 200, { sid, events: s.outbox.splice(0) });
      return;
    }
    const sid = String(body.sid || "");
    const s = game.getSession(sid);
    if (!s) {
      json(res, 404, { error: "unknown session" });
      return;
    }
    if (path === "/api/net/send") {
      if (body.m) game.handleMessage(sid, body.m);
      json(res, 200, { ok: true });
      return;
    }
    if (path === "/api/net/recv") {
      const wait = Number(body.wait ?? 25);
      res.writeHead(200, {
        "content-type": "application/json",
        "cache-control": "no-store",
      });
      game.waitForFrames(s, wait, (events) => {
        res.end(JSON.stringify({ events }));
      });
      return;
    }
    if (path === "/api/net/close") {
      game.detach(sid);
      json(res, 200, { ok: true });
      return;
    }
    json(res, 404, { error: "unknown endpoint" });
  } catch (err) {
    json(res, 400, { error: String(err) });
  }
}

async function main(): Promise<void> {
  await app.prepare();

  const server = http.createServer((req, res) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname.startsWith("/api/net/")) {
      void handleNetApi(req, res, url);
      return;
    }
    // MUST stay a RELATIVE parsed url: NextCustomServer re-formats it into
    // req.url, and an absolute url makes the router's repeated-slash guard
    // see the "//" in "http://" and 308-redirect in a loop.
    handle(req, res, parseUrl(req.url || "/") as unknown as Parameters<typeof handle>[2]);
  });

  // game WebSocket — everything else falls through to Next (HMR etc.)
  const wss = new WebSocketServer({ noServer: true });
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
    if (url.pathname === "/ws") {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit("connection", ws, req));
    } else {
      upgrade(req, socket, head);
    }
  });

  wss.on("connection", (ws: WebSocket) => {
    let sid: string | null = null;
    const flush = () => {
      if (!sid || ws.readyState !== WebSocket.OPEN) return;
      const s = game.getSession(sid);
      if (!s) return;
      // drain outbox → socket in order
      while (s.outbox.length && ws.readyState === WebSocket.OPEN) {
        ws.send(s.outbox.shift()!);
      }
    };
    ws.on("message", (data) => {
      try {
        const env = JSON.parse(String(data));
        if (!env || !env.m) return;
        if (!sid) {
          if (env.m.t !== "hello") return;
          sid = game.attach({ flush, close: () => ws.close() }, env.m);
          flush(); // welcome frame
          return;
        }
        game.handleMessage(sid, env.m);
      } catch { /* malformed frame — ignore */ }
    });
    ws.on("close", () => {
      if (sid) game.detach(sid);
    });
    ws.on("error", () => {
      if (sid) game.detach(sid);
    });
  });

  server.listen(port, "0.0.0.0", () => {
    console.log(
      `> SpaceStar server ready on http://0.0.0.0:${port} ` +
        `(${dev ? "dev" : "prod"}, code ${SERVER_CODE})`
    );
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
