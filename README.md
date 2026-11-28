# 🚀 SpaceStar: Frontier

A realistic **space RPG** in the spirit of *StarBound Space Pilots* — chart a living star
system, build your ship part-by-part, claim outposts as your bases, crack salvage chests,
fight AI raiders, level up… **solo or with friends over pure peer-to-peer multiplayer.**

Built with **Next.js · Three.js (React Three Fiber) · WebRTC (PeerJS) · Zustand · Tailwind**.
Everything runs client-side, so it deploys to **Vercel as a static site** — zero game servers.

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
| 🌐 **Servers (P2P)** | **PeerJS / WebRTC** — one pilot *creates a server* with a 5-char code, others join. Host-authoritative sim clock (time sync), shared enemy damage, ping/RTT display, server-closed detection, synced outpost claims, ship nameplates + hull bars, real-time chat. NAT traversal via public STUN |
| 🎮 **Flight feel** | Pointer-lock mouse steering, throttle/strafe/roll, **boost with FOV kick**, chase camera with shake, soft planet collisions, shield regen, arcade respawn at your base |

## 🎮 Controls

```
W / S ........ throttle fwd / back      LMB ........ fire weapons
A / D ........ strafe left / right      E .......... claim · loot · dock
MOUSE ........ steer (click to lock)    B .......... outpost shop
Q / E ........ roll                    TAB ........ ship hangar
SPACE / C .... rise / sink             ENTER ...... chat
SHIFT ........ boost                    ESC ........ menu / pause
```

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

Because the game is 100 % client-side (multiplayer uses public WebRTC/PeerJS signaling,
not a server), the Hobby plan's static/Next.js defaults are plenty.

## 🌐 How P2P multiplayer works

```
        ┌─────────────┐  WebRTC data channel
        │  HOST pilot │◄──────────────┐
        │ (server code)│              │
        └──────┬──────┘               │
       relay ▲  │ relay ▼             │ state ×12 Hz
        ┌─────┴───┐   ┌───────────────┴┐
        │client A │   │   client B     │
        └─────────┘   └────────────────┘
```

- One pilot **hosts** (`spacestar-XXXXX` peer id) — acts as the **authority for enemy
  HP/aggro**, relays events to everyone else (star topology over PeerJS).
- Pilots broadcast their own transform/HP snapshots ~12 Hz; receivers interpolate.
- Claims, chat, loot announcements and PvP hits ride the same channel.
- Solo play runs the identical simulation with networking short-circuited.

> **Note:** some strict corporate/symmetric NATs may need a TURN relay; the game ships
> with Google/Twilio STUN which covers the overwhelming majority of home connections.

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
  net.ts              PeerJS wrapper (host/relay/join, envelope protocol)
  store.ts            Zustand + persist — RPG save data
  orbit.ts            shared analytic orbit math (render ⇄ gameplay agreement)
```

## 🧪 Tech notes

- **Deterministic ids** — enemies/chests derive stable ids from planet order so all
  peers resolve the same entities even with locally-generated names.
- **Zero-texture planets** — every surface is generated in the fragment shader
  (value-noise fbm ×6 octaves), so the whole game ships as text.
- **Render budget** — instanced projectile bolts, throttled React updates (HUD 5 Hz,
  damage numbers 20 Hz), pre-allocated vectors in frame loops.

## License

MIT — see [LICENSE](./LICENSE).
