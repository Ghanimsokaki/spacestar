# 🚀 SpaceStar: Frontier

A realistic **space RPG** in the spirit of *StarBound Space Pilots* — chart a living star
system, build your ship part-by-part, claim outposts as your bases, crack salvage chests,
fight AI raiders, level up… **solo or together on one shared live server.**

Built with **Next.js · Three.js (React Three Fiber) · WebSocket · Zustand · Tailwind**.
The web app is fully static and deploys to **Vercel**; a small dedicated game server
(`server/`, Node + `ws`) hosts the shared world and runs over the same port.

---

## ✨ Features

| System | What's in it |
| --- | --- |
| 🪐 **Realistic star system** | One burning G-type star with pulsing corona + **8 procedurally-shaded planets** (lava, terran, desert, barrens, ice, ocean, banded gas giant, toxic) — custom GLSL fbm shaders, atmospheres with day/night lighting from the star, cloud layers, planetary rings, moons, and 4,200 temperature-colored background stars |
| 🛸 **Ship builder** | **Searchable hangar** — 40+ parts across 7 categories (hulls, engines, weapons, shields, cockpits, wings, utility) with rarity tiers, stat-delta comparison, equip/sell. Your ship's **mesh is literally assembled from what you equip** |
| ⚓ **Claimable outposts** | Every planet hosts a rotating station — fly close, press **E** to **claim it as your base**, get a free cache, and dock for shops. Claims persist in your save |
| 🎁 **Chests** | 24 drifting salvage chests (3 per planet) — random parts or credits, luck stat boosts your odds, legendary-only items exist |
| ⚔️ **Combat** | Enemy AI (drones, raiders, interceptors, pirates, destroyers) with patrol/engage/flee states, orbit-strafing, lead-prediction shooting, shields, respawns, and loot drops. Difficulty scales with distance from the star |
| 📈 **RPG progression** | XP, levels (+hull/damage per level), credits, 5-rarity loot table, frontier contracts (objectives), kill/chest/claim stats, **localStorage auto-save** |
| 🌐 **Shared server** | **One always-on server for everyone** — hit **PLAY ONLINE** and you're in. The server is authoritative: shared sim clock (time sync), server-run enemy AI with snapshot reconciliation, server-resolved kills + salvage, ping/RTT display, synced outpost claims, ship nameplates + hull bars, real-time chat. WebSocket primary with HTTP long-poll fallback |
| 🎮 **Flight feel** | Pointer-lock mouse steering, throttle/strafe/roll, **boost with FOV kick**, chase camera with shake, soft planet collisions, shield regen, arcade respawn at your base |

## 🎮 Controls

```
W / S ........ throttle fwd / back      LMB ........ fire weapons
A / D ........ strafe left / right      E .......... claim · loot · dock
MOUSE ........ steer (click to lock)    B .......... outpost shop
Q / E ........ roll                    TAB ........ ship hangar
SPACE / C .... rise / sink             ENTER ...... chat
SHIFT ........ boost                    ESC ........ menu / pause
F ............ toggle free-cam (orbit camera around the ship)
```

> **Free cam** — press **F** to orbit the camera around your ship with the mouse
> while still flying with WASD. The HUD shows `◉ FREE CAM` while it's on.
> You spawn orbiting above the starter planet **Verdan**.

## 🏃 Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

Production build:

```bash
npm run build && npm start
```

## ☁️ Deploy to Vercel

**Option A — Vercel CLI**

```bash
npm i -g vercel
vercel            # accept defaults, done
vercel --prod     # promote to production
```

**Option B — Git**

1. Push this repo to GitHub.
2. Import it at [vercel.com/new](https://vercel.com/new) — framework auto-detected as **Next.js**.
3. Click **Deploy**. No env vars or config needed.

The web app itself is 100 % static — Vercel's Hobby plan defaults are plenty.
Multiplayer needs the game server (below); run it on any Node host (a small VPS,
Render, Fly.io, or `npm start` locally).

## 🌐 How the shared server works

```
        ┌──────────────────────────────────────────────┐
        │            GAME SERVER (server/)              │
        │  WS /ws  +  HTTP /api/net/* long-poll        │
        │  ── authority: sim clock, enemy AI, kills    │
        └───────▲───────────────▲──────────────▲───────┘
       relay  │                │              │
   ┌───────────┴──┐      ┌──────┴───────┐  ┌──┴───────────┐
   │  pilot A     │      │   pilot B    │  │  pilot C …   │
   │ (WebSocket   │      │ (long-poll   │  │              │
   │  or poll)    │      │  fallback)   │  │              │
   └──────────────┘      └──────────────┘  └──────────────┘
```

- **One server, one world.** Every pilot auto-joins the same always-on server — no
  codes, no room creation. `SERVER_CODE` (default `FRONTIER`) is shown in the HUD.
- The server relays every message (state ×12 Hz, fire, chat, claims, chests) stamped
  with the sender id, and is the **authority**: it ticks the shared sim clock (~1 Hz
  `timeSync`), runs the enemy AI, resolves `hitEnemy` → `enemyDead` (rewards go to the
  killer's client), answers pings, and broadcasts `enemySnap` reconciliation (~8 Hz).
- **Transport**: WebSocket on `/ws` is primary; if a proxy blocks the upgrade, clients
  transparently fall back to HTTP long-poll (`/api/net/open|send|recv|close`).
- **Persistence**: outpost claims are last-write-wins and saved to `server/state.json`
  (gitignored), so bases survive restarts.
- Solo play runs the identical simulation locally with networking short-circuited.

### Running the server

```bash
npm install
npm run dev        # dev: Next dev + game server on :3000
npm run build && npm start   # prod: static Next build + game server on :3000
```

The same process serves the web app and the game transport on **one port**.
Deploy the web app to Vercel as usual; run the server on any Node host pointing at
the same build (`npm run build && npm start`).

## 🗂 Project layout

```
app/                  Next.js app router (menu page + global styles)
components/
  game/               3D scene: planets, star, ship builder mesh, enemies,
                      outposts, chests, flight/combat loop, GameClient wrapper
  ui/                 HUD (radar, bars, contracts), hangar, shop, chat,
                      pause/multiplayer menu, animated main menu
lib/
  shaders.ts          GLSL: fbm planet surfaces, atmospheres, rings, star, trails
  planets.ts          the Sol system definitions + starfield generator
  parts.ts            40+ part catalog with stats & mesh hints
  world.ts            hot-path mutable runtime (player, enemies, projectiles)
  net.ts              client transport (WS + long-poll, envelope protocol)
  enemysim.ts         shared enemy AI (server authority + solo local sim)
  store.ts            Zustand + persist — RPG save data
  idbsave.ts          IndexedDB save storage (localStorage fallback + migration)
  orbit.ts            shared analytic orbit math (render ⇄ gameplay agreement)
server/
  index.ts            one-port server: Next handler + WS /ws + /api/net/* poll
  game.ts             sessions, relay, sim clock, enemy AI, claims persistence
```

## 🧪 Tech notes

- **Deterministic ids** — enemies/chests derive stable ids from planet order so all
  peers resolve the same entities even with locally-generated names.
- **Zero-texture planets** — every surface is generated in the fragment shader
  (value-noise fbm ×6 octaves), so the whole game ships as text.
- **Render budget** — instanced projectile bolts, throttled React updates (HUD 5 Hz,
  damage numbers 20 Hz), pre-allocated vectors in frame loops, SMAA-only anti-aliasing
  (multisampling off — 4× MSAA + SMAA together froze the frame loop), DPR capped at 1.5.
- **Auto-save on IndexedDB** — progress (credits, XP, level, kills, chests, outposts,
  inventory, loadout) is persisted to IndexedDB via Zustand, with automatic migration
  of any old localStorage save and a localStorage fallback when IndexedDB is unavailable.

## License

MIT — see [LICENSE](./LICENSE).
