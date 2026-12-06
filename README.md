# Spacestar — Orbital Command

A realistic 3D starbase game that runs in the browser. Build and command an orbital starbase above an alien world, fly your own starship with Newtonian physics, mine the asteroid belt and fight off waves of raiders.

Built with [Three.js](https://threejs.org) and [Vite](https://vite.dev). There are no asset files: every model, texture, planet and sound is generated procedurally, so the whole game is a small static site that's ready for Vercel.

## Features

- **Starbase building**: 12 berths across four truss arms. Build solar arrays, fusion reactors, habitats, ore refineries, defense batteries, shield generators, a shipyard and sensor arrays, then upgrade each one to level 3. The base runs on a power grid and needs crew. If power or crew runs short, every module slows down.
- **Realistic space visuals**: a procedural planet shader with continents, oceans, sun glint, moving clouds, night-side city lights and an atmosphere at the planet's edge. There's also a galactic star field with a Milky Way band, sun glare and a lens flare, bloom, ACES tone mapping, shadows and metal surfaces that reflect their surroundings.
- **Real flight model**: your ship keeps its momentum and has limited thrust. Flight assist (inertial dampers) fires thrusters to cancel drift. Turn it off for true Newtonian flight.
- **Mining and economy**: mine ore from asteroids with your beam and dock to unload it. Refineries turn ore into credits.
- **Combat**: raider waves grow stronger over time and bring tougher Marauders. You have a continuous beam that can overheat, homing torpedoes, station turrets that aim and fire on their own, and a shield bubble that ripples when it's hit.
- **Saving**: progress saves to `localStorage` automatically.

## Controls

| Starbase | |
|---|---|
| Drag / scroll | Orbit and zoom the camera |
| Click a berth | Build or manage a module |
| Launch Starship / `L` | Undock |

| Flight | |
|---|---|
| Mouse | Steer (move the cursor away from the centre to turn) |
| `W` / `S` | Forward / reverse thrust |
| `A` / `D` | Strafe |
| `R` / `F` | Up / down |
| `Q` / `E` | Roll |
| `Shift` | Afterburner |
| Left click / `Space` | Beam (mines asteroids, damages ships) |
| Right click / `T` | Torpedo (locks onto the raider nearest the reticle) |
| `Z` | Toggle flight assist |
| `G` | Dock (near the station's lower docking bay) |
| `H` | Help |

## Run locally

```bash
npm install
npm run dev
```

## Deploy to Vercel

The repo includes `vercel.json` (Vite framework preset, output directory `dist`).

1. Push this repository to GitHub.
2. In Vercel, choose **Add New → Project** and import the repo.
3. Keep the detected settings (build command `npm run build`, output directory `dist`) and click **Deploy**.

Or deploy from the command line:

```bash
npx vercel --prod
```

## Project layout

```
src/
  main.js     game loop, input, camera, modes, raids, economy tick
  world.js    renderer, post-processing, planet shader, star field, sun
  models.js   procedural station, modules, ships, asteroids, textures
  station.js  station berths, solar tracking, turrets, collision
  player.js   starship flight model, beam and mining
  combat.js   asteroids, raider AI, projectiles, turrets
  fx.js       beams, explosions, shield bubble
  ui.js       HUD, build panels, radar
  state.js    game data, balance, save/load
  audio.js    procedural WebAudio sound effects
```
