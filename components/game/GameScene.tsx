"use client";

import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer, Bloom, ToneMapping, Vignette, SMAA } from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";

import Planet from "./Planet";
import Star from "./Star";
import Outpost from "./Outpost";
import Chests, { type ChestInstance } from "./Chests";
import EnemyShip from "./EnemyShip";
import { Ship } from "./Ship";

import { PLANETS, makeStarfield } from "../../lib/planets";
import { useGame } from "../../lib/store";
import { world, simTime, enemies, makeEnemy, spawnProjectile, projectiles, peers, pushFloatText, floatTexts, resetWorld, clearEnemies, resetProjectiles, clearPeers, type PeerShip } from "../../lib/world";
import { planetPositionAt, outpostPositionAt, PLANET_BY_ID } from "../../lib/orbit";
import { getPart } from "../../lib/stats";
import { PARTS_BY_ID, sellPrice } from "../../lib/parts";
import { net, type NetMessage } from "../../lib/net";
import { deriveStats } from "../../lib/stats";

type Keys = Record<string, boolean>;

/* ============================================================
   Enemy AI + projectile + interaction master loop (priority 1)
   ============================================================ */

function GameLogic({
  keys,
  mouseDown,
  timeRef,
  chestList,
  setPrompt,
  onFireVisual,
}: {
  keys: React.MutableRefObject<Keys>;
  mouseDown: React.MutableRefObject<boolean>;
  timeRef: React.MutableRefObject<number>;
  chestList: React.MutableRefObject<ChestInstance[]>;
  setPrompt: (p: string | null) => void;
  onFireVisual: (origin: THREE.Vector3, dir: THREE.Vector3, color: string) => void;
}) {
  const { camera, gl } = useThree();
  const store = useGame.getState;
  const firedRef = useRef(0);

  // ---------- init enemies on mount ----------
  useEffect(() => {
    clearEnemies();
    resetProjectiles();
    resetWorld();
    PLANETS.forEach((p) => {
      const count = 2 + Math.min(3, p.danger);
      for (let i = 0; i < count; i++) {
        const roll = Math.random();
        let kind: import("../../lib/types").EnemyKind;
        if (p.danger <= 1) kind = roll < 0.7 ? "drone" : "raider";
        else if (p.danger === 2) kind = roll < 0.4 ? "drone" : roll < 0.85 ? "raider" : "interceptor";
        else if (p.danger === 3) kind = roll < 0.35 ? "raider" : roll < 0.8 ? "interceptor" : "pirate";
        else if (p.danger === 4) kind = roll < 0.3 ? "interceptor" : roll < 0.75 ? "pirate" : "destroyer";
        else kind = roll < 0.4 ? "pirate" : "destroyer";
        const home = planetPositionAt(p, 0).add(
          new THREE.Vector3(
            (Math.random() - 0.5) * p.radius * 4,
            (Math.random() - 0.5) * p.radius * 1.5,
            (Math.random() - 0.5) * p.radius * 4
          )
        );
        enemies.push(makeEnemy(kind, p.danger, p.id, home));
      }
    });
    return () => {
      clearEnemies();
      clearPeers();
    };
  }, []);

  // ---------- pointer lock look ----------
  useEffect(() => {
    const canvas = gl.domElement;
    let locked = false;
    const onMove = (e: MouseEvent) => {
      if (!locked) return;
      const sens = 0.0021;
      world.yaw -= e.movementX * sens;
      // pitch sign: movementY is negative when moving UP → pitch must DECREASE
      // so the nose rises (Euler X: negative pitch lifts a +Z-forward ship).
      world.pitch += e.movementY * sens;
      world.pitch = Math.max(-1.35, Math.min(1.35, world.pitch));
    };
    const onLock = () => {
      locked = document.pointerLockElement === canvas;
    };
    const onClick = () => {
      if (!document.pointerLockElement && !useGame.getState().panel && !useGame.getState().chatOpen) {
        canvas.requestPointerLock();
      }
    };
    document.addEventListener("pointerlockchange", onLock);
    document.addEventListener("mousemove", onMove);
    canvas.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("pointerlockchange", onLock);
      document.removeEventListener("mousemove", onMove);
      canvas.removeEventListener("click", onClick);
    };
  }, [gl]);

  // ---------- helpers ----------
  const fwd = useMemo(() => new THREE.Vector3(), []);
  const right = useMemo(() => new THREE.Vector3(), []);
  const up = useMemo(() => new THREE.Vector3(), []);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  const tmp2 = useMemo(() => new THREE.Vector3(), []);
  const tmpQ = useMemo(() => new THREE.Quaternion(), []);
  const eul = useMemo(() => new THREE.Euler(), []);

  const fire = useCallback(
    (origin: THREE.Vector3, dir: THREE.Vector3, damage: number, color: string, owner: string, speed: number, life: number) => {
      spawnProjectile(origin, dir, speed, damage, owner, color, life);
      onFireVisual(origin, dir, color);
    },
    [onFireVisual]
  );

  useFrame((state, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    const s = store();
    if (!s.running || s.panel === "pause") return;
    // ---- simulation clock ----
    // host/solo: free-run. client: converge on host's broadcast time so the
    // whole room shares one authoritative world (server-style tick).
    if (net.connectedCount > 0 && !net.isHost && world.timeTargetAge >= 0) {
      world.timeTargetAge += dt;
      const target = world.timeTarget + world.timeTargetAge;
      const err = target - timeRef.current;
      // big gap (fresh join) → snap; small drift → smooth pull
      if (err > 25 || err < -25) timeRef.current = target;
      else timeRef.current += dt + err * Math.min(1, dt * 3.5);
    } else {
      timeRef.current += dt;
    }
    const T = timeRef.current;
    world.time = T;

    // ============ PLAYER FLIGHT ============
    const stats = s.stats;
    const k = keys.current;
    const panelOpen = s.panel !== "none" || s.chatOpen;

    // orientation from mouse
    if (!panelOpen && document.pointerLockElement) {
      const q = new THREE.Quaternion().setFromEuler(
        eul.set(world.pitch, world.yaw, 0, "YXZ")
      );
      world.pQuat.slerp(q, 1 - Math.exp(-14 * dt));
    }

    // rotation manual roll
    if (!panelOpen) {
      if (k["q"]) world.roll += 1.6 * dt;
      if (k["e"]) world.roll -= 1.6 * dt;
      if (!k["q"] && !k["e"]) world.roll *= Math.exp(-2.2 * dt);
    }

    const quat = world.pQuat;
    fwd.set(0, 0, 1).applyQuaternion(quat);
    right.set(1, 0, 0).applyQuaternion(quat);
    up.set(0, 1, 0).applyQuaternion(quat);

    // throttle
    let thrustInput = 0;
    if (!panelOpen) {
      if (k["w"] || k["arrowup"]) thrustInput += 1;
      if (k["s"] || k["arrowdown"]) thrustInput -= 1;
    }
    const boosting = !panelOpen && (k["shift"] ?? false) && thrustInput > 0 && world.pBoost > 0.02;
    if (boosting) world.pBoost = Math.max(0, world.pBoost - dt * 0.45);
    else world.pBoost = Math.min(1, world.pBoost + dt * 0.28);
    world.pThrottle = thrustInput;

    const boostMul = boosting ? stats.boost : 1;
    const accel = stats.thrust * boostMul;
    world.pVel.addScaledVector(fwd, thrustInput * accel * dt);

    // strafe
    if (!panelOpen) {
      if (k["a"] || k["arrowleft"]) world.pVel.addScaledVector(right, -stats.thrust * 0.62 * dt);
      if (k["d"] || k["arrowright"]) world.pVel.addScaledVector(right, stats.thrust * 0.62 * dt);
      if (k[" "]) world.pVel.addScaledVector(up, stats.thrust * 0.5 * dt);
      if (k["c"]) world.pVel.addScaledVector(up, -stats.thrust * 0.5 * dt);
    }

    // drag + speed clamp
    const drag = thrustInput === 0 ? 0.55 : 0.18;
    world.pVel.multiplyScalar(Math.exp(-drag * dt));
    const maxSpd = stats.maxSpeed * (boosting ? stats.boost : 1);
    const spd = world.pVel.length();
    if (spd > maxSpd) world.pVel.multiplyScalar(maxSpd / spd);

    world.pPos.addScaledVector(world.pVel, dt);

    // ---- planet collision (soft push) ----
    for (const p of PLANETS) {
      const pc = planetPositionAt(p, T, tmp);
      const d = tmp2.copy(world.pPos).sub(pc).length();
      const minD = p.radius + 6;
      if (d < minD) {
        tmp2.normalize();
        world.pPos.copy(pc).addScaledVector(tmp2, minD);
        const into = world.pVel.dot(tmp2);
        if (into < 0) world.pVel.addScaledVector(tmp2, -into * 1.5);
        world.pVel.multiplyScalar(0.92);
        world.shake = Math.min(1, world.shake + Math.abs(into) * 0.02);
        if (Math.abs(into) > 18) {
          s.setHull(Math.max(0, s.hull - Math.abs(into) * 0.12));
          s.damageFlashNow();
        }
      }
    }
    // star collision
    {
      const d = world.pPos.length();
      if (d < 100) {
        tmp2.copy(world.pPos).normalize();
        world.pPos.copy(tmp2).multiplyScalar(100);
        world.pVel.multiplyScalar(0.4);
        s.setHull(Math.max(0, s.hull - 30 * dt));
      }
    }

    // ---- shield regen / death ----
    if (s.shield < stats.maxShield && world.time - world.shieldFlash > 3) {
      s.setShield(Math.min(stats.maxShield, s.shield + stats.shieldRegen * dt));
    }
    if (s.hull <= 0) {
      // respawn at first claimed outpost or Verdan
      const base = s.claimedOutposts[0];
      const baseDef = base ? PLANETS.find((p) => p.outpost?.id === base) : null;
      const spawn = baseDef ? planetPositionAt(baseDef, T).add(new THREE.Vector3(0, baseDef.radius + 30, 0)) : new THREE.Vector3(0, 12, 300);
      resetWorld(spawn);
      s.setHull(stats.maxHull);
      s.setShield(stats.maxShield);
      s.addCredits(-Math.round(s.credits * 0.08));
      s.toast("Ship destroyed — respawned at base (8% fee)", "bad");
    }

    // ============ WEAPON ============
    world.fireCd -= dt;
    const canFire = !panelOpen && s.hull > 0;
    if (mouseDown.current && canFire && world.fireCd <= 0 && document.pointerLockElement) {
      world.fireCd = 1 / stats.fireRate;
      const wepId = s.loadout.weapon;
      const wep = PARTS_BY_ID[wepId];
      const color = wep?.mesh?.color ?? "#57ffb0";
      const muzzleCount = wepId === "wep_cannon" || wepId === "wep_scatter" ? 2 : 1;
      const hs = (PARTS_BY_ID[s.loadout.hull]?.mesh?.scale ?? [1.6, 0.55, 3.4]) as [
        number,
        number,
        number,
      ];
      const wingSpan = PARTS_BY_ID[s.loadout.wing]?.mesh?.scale?.[0] ?? 1.4;
      // mirror Ship.tsx: saucer rim front + the wing-gun mount line
      const muzzleZ = hs[2] * 0.55 + hs[0] * 0.92 * 1.15;
      const muzzleX = (hs[0] * 0.78 + wingSpan * 0.22) * 0.9;
      for (let m = 0; m < muzzleCount; m++) {
        const side = muzzleCount === 2 ? (m === 0 ? 1 : -1) : 0;
        tmp.copy(world.pPos)
          .addScaledVector(fwd, muzzleZ)
          .addScaledVector(right, side * muzzleX)
          .addScaledVector(up, 0.15);
        const spread = wepId === "wep_scatter" ? 0.13 : wepId === "wep_cannon" ? 0.035 : 0.014;
        tmp2
          .copy(fwd)
          .addScaledVector(right, (Math.random() - 0.5) * spread)
          .addScaledVector(up, (Math.random() - 0.5) * spread)
          .normalize();
        const dmg = stats.damage;
        const speed = stats.projectileSpeed || 240;
        const life = (stats.range || 600) / speed;
        fire(tmp, tmp2, dmg, color, "player", speed, life);
        if (net.isHost || net.connectedCount === 0) {
          net.send({ t: "fire", id: "me", p: [tmp.x, tmp.y, tmp.z], dir: [tmp2.x, tmp2.y, tmp2.z], color, dmg });
        } else {
          net.send({ t: "fire", id: "me", p: [tmp.x, tmp.y, tmp.z], dir: [tmp2.x, tmp2.y, tmp2.z], color, dmg });
        }
      }
      world.shake = Math.min(0.5, world.shake + 0.05);
    }

    // ============ PROJECTILES ============
    const pStats = stats;
    for (const pr of projectiles) {
      if (!pr.active) continue;
      pr.life -= dt;
      if (pr.life <= 0) {
        pr.active = false;
        continue;
      }
      pr.pos.addScaledVector(pr.vel, dt);

      if (pr.owner === "player") {
        // hit detection: host/solo applies directly; clients request from host
        for (const e of enemies) {
          if (e.dead) continue;
          const dx = pr.pos.x - e.pos.x;
          const dy = pr.pos.y - e.pos.y;
          const dz = pr.pos.z - e.pos.z;
          const r = e.kind === "destroyer" ? 7 : 4;
          if (dx * dx + dy * dy + dz * dz < r * r) {
            pr.active = false;
            pushFloatText(
              new THREE.Vector3(e.pos.x, e.pos.y + 6, e.pos.z),
              `${Math.round(pr.damage)}`,
              "#ffd166"
            );
            e.state = "engage";
            e.stateT = 0;
            const solo = net.connectedCount === 0;
            if (solo || net.isHost) {
              // authoritative: apply on this machine
              let dmg = pr.damage;
              if (e.shield > 0) {
                const abs = Math.min(e.shield, dmg);
                e.shield -= abs;
                dmg -= abs;
              }
              e.hp -= dmg;
              if (e.hp <= 0) {
                killEnemy(e, s);
                if (!solo) net.send({ t: "enemyDead", enemyId: e.id, by: net.id || "me" });
              }
            } else {
              // client: ask host to apply
              net.send({ t: "hitEnemy", enemyId: e.id, dmg: pr.damage, by: net.id || "me" });
            }
            break;
          }
        }
        // PvP: hit peers (only in multiplayer, 50% damage)
        if (net.connectedCount > 0) {
          peers.forEach((peer) => {
            if (!pr.active) return;
            const dx = pr.pos.x - peer.pos.x;
            const dy = pr.pos.y - peer.pos.y;
            const dz = pr.pos.z - peer.pos.z;
            if (dx * dx + dy * dy + dz * dz < 26) {
              pr.active = false;
              net.send({ t: "damage", target: peer.id, dmg: pr.damage * 0.5, by: net.id || "me" });
            }
          });
        }
      } else if (
        pr.owner === "enemy" ||
        (pr.owner.startsWith("enemy@") && pr.owner === `enemy@${net.id}`)
      ) {
        // hits the local player only when this shot targets this machine
        const dx = pr.pos.x - world.pPos.x;
        const dy = pr.pos.y - world.pPos.y;
        const dz = pr.pos.z - world.pPos.z;
        if (dx * dx + dy * dy + dz * dz < 24) {
          pr.active = false;
          applyPlayerDamage(pr.damage, s);
        }
      } else if (pr.owner.startsWith("peer:")) {
        // a peer's shot can hit me
        const dx = pr.pos.x - world.pPos.x;
        const dy = pr.pos.y - world.pPos.y;
        const dz = pr.pos.z - world.pPos.z;
        if (dx * dx + dy * dy + dz * dz < 24) {
          pr.active = false;
        }
      }
    }
    void pStats;

    // ============ ENEMY AI (host + solo run full sim) ============
    const authority = net.connectedCount === 0 || net.isHost;
    if (authority) {
      for (const e of enemies) {
        if (e.dead) {
          e.respawnT -= dt;
          if (e.respawnT <= 0) {
            e.dead = false;
            e.hp = e.maxHp;
            e.shield = e.maxShield;
            e.pos = { ...e.home };
            e.vel = { x: 0, y: 0, z: 0 };
          }
          continue;
        }

        // find target: me or any peer
        let tgt: { x: number; y: number; z: number } | null = null;
        let tgtKey = "";
        let bestD = e.aggro;
        {
          const d = dist2(e.pos, world.pPos);
          if (d < bestD) {
            bestD = d;
            tgt = { x: world.pPos.x, y: world.pPos.y, z: world.pPos.z };
            tgtKey = "me";
          }
          peers.forEach((p) => {
            const d2 = dist2(e.pos, p.pos);
            if (d2 < bestD) {
              bestD = d2;
              tgt = { x: p.pos.x, y: p.pos.y, z: p.pos.z };
              tgtKey = p.id;
            }
          });
        }
        e.targetKey = tgtKey;
        e.stateT += dt;

        // shield regen
        if (e.shield < e.maxShield && e.state !== "engage") {
          e.shield = Math.min(e.maxShield, e.shield + e.maxShield * 0.06 * dt);
        }

        const anchorP = e.anchor !== "space" ? PLANET_BY_ID[e.anchor] : null;
        let homeX = e.home.x, homeY = e.home.y, homeZ = e.home.z;
        if (anchorP) {
          const pc = planetPositionAt(anchorP, T, tmp);
          const rel = tmp2.set(e.home.x - pc.x, e.home.y - pc.y, e.home.z - pc.z);
          homeX = pc.x + rel.x;
          homeY = pc.y + rel.y;
          homeZ = pc.z + rel.z;
          e.home.x = homeX; e.home.y = homeY; e.home.z = homeZ;
        }

        if (tgt && e.hp > 0) {
          if (e.state === "patrol") e.state = "engage";
          // flee when low
          if (e.hp < e.maxHp * 0.18 && e.kind !== "destroyer") e.state = "flee";
        } else if (e.state === "engage") {
          e.state = "return";
          e.stateT = 0;
        }

        let goalX = homeX, goalY = homeY, goalZ = homeZ;
        if (e.state === "engage" && tgt) {
          // orbit-strafe combat
          const dx = tgt.x - e.pos.x, dy = tgt.y - e.pos.y, dz = tgt.z - e.pos.z;
          const d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
          const orbitR = 60 + (e.kind === "destroyer" ? 60 : 0);
          const desired = e.stateT % 6 < 3 ? 1 : -1;
          if (d > 150) {
            goalX = tgt.x; goalY = tgt.y; goalZ = tgt.z;
          } else {
            // circle target
            const px = -dz, py = 0, pz = dx;
            const pl = Math.sqrt(px * px + pz * pz) || 1;
            goalX = tgt.x + (px / pl) * orbitR * desired;
            goalY = tgt.y + Math.sin(T * 0.7 + e.pos.x) * 20;
            goalZ = tgt.z + (pz / pl) * orbitR * desired;
          }

          // fire at target
          e.fireCd -= dt;
          if (e.fireCd <= 0 && d < 420) {
            e.fireCd = 1 / e.fireRate;
            tmp.set(e.pos.x, e.pos.y, e.pos.z);
            // lead target slightly
            tmp2.set(tgt.x - e.pos.x, tgt.y - e.pos.y, tgt.z - e.pos.z).normalize();
            tmp2.x += (Math.random() - 0.5) * 0.07;
            tmp2.y += (Math.random() - 0.5) * 0.07;
            tmp2.z += (Math.random() - 0.5) * 0.07;
            tmp2.normalize();
            const soloShot = net.connectedCount === 0;
            const targetNetId = tgtKey === "me" ? net.id : tgtKey;
            // local sim: only damage the intended victim's machine
            const localOwner = soloShot ? "enemy" : `enemy@${targetNetId}`;
            spawnProjectile(tmp, tmp2, 190, e.damage, localOwner, "#ff5a6e", 3.2);
            if (!soloShot) {
              net.send({
                t: "fire",
                id: e.id,
                p: [tmp.x, tmp.y, tmp.z],
                dir: [tmp2.x, tmp2.y, tmp2.z],
                color: "#ff5a6e",
                dmg: e.damage,
                tgt: targetNetId,
              });
            }
          }
        } else if (e.state === "flee" && tgt) {
          goalX = e.pos.x * 2 - tgt.x;
          goalY = e.pos.y * 2 - tgt.y;
          goalZ = e.pos.z * 2 - tgt.z;
          if (e.stateT > 8) {
            e.state = "return";
            e.stateT = 0;
          }
        } else if (e.state === "return") {
          if (dist2(e.pos, { x: homeX, y: homeY, z: homeZ }) < 30) {
            e.state = "patrol";
            e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.2);
          }
        } else {
          // patrol: lazy orbit around home
          const a = T * 0.25 + e.home.x;
          goalX = homeX + Math.cos(a) * 45;
          goalY = homeY + Math.sin(a * 0.7) * 14;
          goalZ = homeZ + Math.sin(a) * 45;
        }

        // steer toward goal
        tmp.set(goalX - e.pos.x, goalY - e.pos.y, goalZ - e.pos.z);
        const gd = tmp.length();
        if (gd > 0.5) {
          tmp.multiplyScalar(1 / gd);
          const spd = e.speed * (e.state === "engage" ? 0.9 : e.state === "flee" ? 1.15 : 0.4);
          e.vel.x += tmp.x * spd * e.turn * dt * 2.4;
          e.vel.y += tmp.y * spd * e.turn * dt * 2.4;
          e.vel.z += tmp.z * spd * e.turn * dt * 2.4;
        }
        // damping
        e.vel.x *= Math.exp(-1.6 * dt);
        e.vel.y *= Math.exp(-1.6 * dt);
        e.vel.z *= Math.exp(-1.6 * dt);
        const espd = Math.sqrt(e.vel.x ** 2 + e.vel.y ** 2 + e.vel.z ** 2);
        const emax = e.speed;
        if (espd > emax) {
          const f = emax / espd;
          e.vel.x *= f; e.vel.y *= f; e.vel.z *= f;
        }
        e.pos.x += e.vel.x * dt;
        e.pos.y += e.vel.y * dt;
        e.pos.z += e.vel.z * dt;

        // orient toward motion/target
        const lookX = e.state === "engage" && tgt ? tgt.x : e.pos.x + e.vel.x;
        const lookY = e.state === "engage" && tgt ? tgt.y : e.pos.y + e.vel.y;
        const lookZ = e.state === "engage" && tgt ? tgt.z : e.pos.z + e.vel.z;
        const m = new THREE.Matrix4().lookAt(
          new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z),
          new THREE.Vector3(lookX, lookY, lookZ),
          new THREE.Vector3(0, 1, 0)
        );
        // three's lookAt for -Z forward; ships use +Z forward → flip
        tmpQ.setFromRotationMatrix(m);
        const flip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
        tmpQ.multiply(flip);
        const cur = new THREE.Quaternion(e.quat.x, e.quat.y, e.quat.z, e.quat.w);
        cur.slerp(tmpQ, 1 - Math.exp(-3.2 * dt));
        e.quat = { x: cur.x, y: cur.y, z: cur.z, w: cur.w };
      }
    } else {
      // client: still tick respawns locally for smoothness
      for (const e of enemies) {
        if (e.dead) {
          e.respawnT -= dt;
          if (e.respawnT <= 0) {
            e.dead = false;
            e.hp = e.maxHp;
            e.shield = e.maxShield;
            e.pos = { ...e.home };
          }
        }
      }
    }

    // ============ INTERACTIONS (E key) ============
    let prompt: string | null = null;
    let nearest: string | null = null;
    let bestInteract = Infinity;

    // outposts
    for (const p of PLANETS) {
      if (!p.outpost) continue;
      const op = outpostPositionAt(p, T, tmp);
      const d = op.distanceTo(world.pPos);
      if (d < 70 && d < bestInteract) {
        bestInteract = d;
        nearest = p.outpost.id;
        const od = s.outposts[p.outpost.id];
        if (od?.claimedBy === "me") prompt = `E — Enter ${p.outpost.name} (your base)`;
        else if (od?.claimedBy) prompt = `E — Dock at ${p.outpost.name} (claimed by ${od.claimedByName})`;
        else prompt = `E — Claim ${p.outpost.name} as your base`;
      }
    }
    // chests
    for (const c of chestList.current) {
      if (s.openedChestIds.includes(c.id)) continue;
      const d = c.pos.distanceTo(world.pPos);
      if (d < 40 && d < bestInteract) {
        bestInteract = d;
        nearest = c.id;
        prompt = `E — Open salvage chest`;
      }
    }
    // near outpost → also offer shop
    if (prompt && nearest && nearest.startsWith("out_")) {
      prompt += " · B — Shop";
    }
    setPrompt(prompt);
    world.nearestInteract = nearest;

    // ============ magnet (loot pull is abstract; chest pickup uses proximity) ============

    // ============ CAMERA ============
    const camPos = tmp.copy(world.pPos);
    // chase offset behind ship
    const back = tmp2.set(0, 3.4, -15.5).applyQuaternion(quat);
    camPos.add(back);
    // camera shake
    world.shake *= Math.exp(-6 * dt);
    const shakeV = world.shake * 0.6;
    camPos.x += (Math.random() - 0.5) * shakeV;
    camPos.y += (Math.random() - 0.5) * shakeV;
    camPos.z += (Math.random() - 0.5) * shakeV;
    camera.position.lerp(camPos, 1 - Math.exp(-9 * dt));
    // look ahead of ship
    const look = tmp2.copy(world.pPos).addScaledVector(fwd, 14);
    camera.up.set(0, 1, 0).applyAxisAngle(fwd, world.roll);
    camera.lookAt(look);
    // fov kick on boost
    const pc = camera as THREE.PerspectiveCamera;
    const targetFov = boosting ? 78 : 66;
    pc.fov += (targetFov - pc.fov) * (1 - Math.exp(-6 * dt));
    pc.updateProjectionMatrix();

    // ============ NET: send my state ============
    netTick.current += dt;
    if (net.connectedCount > 0 && netTick.current > 0.07) {
      netTick.current = 0;
      net.send({
        t: "state",
        id: "me",
        p: [world.pPos.x, world.pPos.y, world.pPos.z],
        q: [quat.x, quat.y, quat.z, quat.w],
        v: [world.pVel.x, world.pVel.y, world.pVel.z],
        thrust: Math.max(0, world.pThrottle),
        hp: s.hull,
        mhp: stats.maxHull,
        sh: s.shield,
        msh: stats.maxShield,
      } as any);
      // host broadcasts enemy snapshots
      if (net.isHost) {
        netSnapTick.current += dt;
        if (netSnapTick.current > 0.12) {
          netSnapTick.current = 0;
          const snaps = enemies.map((e) => ({
            i: e.id,
            p: [e.pos.x, e.pos.y, e.pos.z],
            q: [e.quat.x, e.quat.y, e.quat.z, e.quat.w],
            h: e.hp,
            s: e.shield,
            d: e.dead ? 1 : 0,
            st: e.state,
          }));
          net.send({ t: "enemySnap", snaps } as any);
        }
      }
    }

    // float texts decay
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      floatTexts[i].life -= dt;
      floatTexts[i].pos.y += 14 * dt;
      if (floatTexts[i].life <= 0) floatTexts.splice(i, 1);
    }
    firedRef.current++;
  });

  const netTick = useRef(0);
  const netSnapTick = useRef(0);

  return null;
}

function dist2(
  a: { x: number; y: number; z: number },
  b: { x: number; y: number; z: number }
) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

function applyPlayerDamage(dmg: number, s: ReturnType<typeof useGame.getState>) {
  world.shieldFlash = world.time;
  let left = dmg;
  if (s.shield > 0) {
    const absorbed = Math.min(s.shield, left);
    s.setShield(s.shield - absorbed);
    left -= absorbed;
  }
  if (left > 0) s.setHull(Math.max(0, s.hull - left));
  s.damageFlashNow();
  world.shake = Math.min(1, world.shake + dmg * 0.012);
}

function killEnemy(e: import("../../lib/types").Enemy, s: ReturnType<typeof useGame.getState>) {
  e.dead = true;
  e.respawnT = 30;
  s.addCredits(e.credits);
  s.addXp(e.xp);
  s.addKill(e.kind);
  s.toast(`Destroyed ${e.name} +${e.credits}cr +${e.xp}xp`, "good");
  pushFloatText(new THREE.Vector3(e.pos.x, e.pos.y, e.pos.z), `+${e.credits}cr`, "#ffd166");
  // chance to drop a part
  if (Math.random() < 0.22) {
    const loot = randomPartDrop(s.stats.luck);
    if (loot) {
      s.unlockPart(loot);
      const name = PARTS_BY_ID[loot]?.name ?? loot;
      s.toast(`Salvaged: ${name}!`, "loot");
      if (net.connectedCount > 0) net.send({ t: "loot", partId: loot, by: "me" });
    }
  }
}

function randomPartDrop(luck: number): string | null {
  const all = Object.values(PARTS_BY_ID);
  const legendary = all.filter((p) => p.rarity === "legendary");
  const epic = all.filter((p) => p.rarity === "epic");
  const rare = all.filter((p) => p.rarity === "rare");
  const uncommon = all.filter((p) => p.rarity === "uncommon");
  const common = all.filter((p) => p.rarity === "common" && p.price > 0);
  const r = Math.random() * 100;
  const l = luck;
  if (r < 1.5 + l * 0.08) return legendary[Math.floor(Math.random() * legendary.length)].id;
  if (r < 6 + l * 0.12) return epic[Math.floor(Math.random() * epic.length)].id;
  if (r < 20 + l * 0.2) return rare[Math.floor(Math.random() * rare.length)].id;
  if (r < 55) return uncommon[Math.floor(Math.random() * uncommon.length)].id;
  return common[Math.floor(Math.random() * common.length)].id;
}

/* ============================================================
   Rendering: enemy meshes synced to world.enemies
   ============================================================ */

function EnemyRenderer() {
  const [, force] = useState(0);
  const objMap = useRef(new Map<string, THREE.Object3D>());
  const [, setTick] = useState(0);
  useFrame(() => {
    for (const e of enemies) {
      const o = objMap.current.get(e.id);
      if (o) {
        o.position.set(e.pos.x, e.pos.y, e.pos.z);
        o.quaternion.set(e.quat.x, e.quat.y, e.quat.z, e.quat.w);
        o.visible = !e.dead;
      }
    }
    // rerender occasionally so dead state/respawn applies
  });
  useEffect(() => {
    const iv = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(iv);
  }, []);
  void force;
  return (
    <group>
      {enemies.map((e) => (
        <EnemyShip
          key={e.id}
          enemy={e}
          onRef={(id, obj) => {
            if (obj) objMap.current.set(id, obj);
            else objMap.current.delete(id);
          }}
        />
      ))}
    </group>
  );
}

/* ============================================================
   Projectiles rendering — instanced glowing bolts
   ============================================================ */

const MAX_BOLTS = 240;
const _boltDir = new THREE.Vector3();
function Bolts() {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const colors = useMemo(() => new Float32Array(MAX_BOLTS * 3), []);
  const colorObj = useMemo(() => new THREE.Color(), []);
  // capsule is Y-aligned by default — rotate so its long axis is Z (flight dir)
  const boltGeo = useMemo(() => {
    const g = new THREE.CapsuleGeometry(0.3, 2.6, 4, 8);
    g.rotateX(Math.PI / 2);
    return g;
  }, []);

  useFrame(() => {
    const mesh = meshRef.current;
    if (!mesh) return;
    let n = 0;
    for (const p of projectiles) {
      if (!p.active) continue;
      dummy.position.copy(p.pos);
      dummy.scale.set(0.42, 0.42, 3.2);
      _boltDir.copy(p.vel).normalize();
      dummy.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), _boltDir);
      dummy.updateMatrix();
      mesh.setMatrixAt(n, dummy.matrix);
      colorObj.copy(p.color);
      colors[n * 3] = colorObj.r;
      colors[n * 3 + 1] = colorObj.g;
      colors[n * 3 + 2] = colorObj.b;
      n++;
      if (n >= MAX_BOLTS) break;
    }
    mesh.count = n;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[boltGeo, undefined as any, MAX_BOLTS]}
      frustumCulled={false}
    >
      {/* instanceColor auto-defines USE_INSTANCING_COLOR — no vertexColors needed */}
      <meshBasicMaterial toneMapped={false} />
      <instancedBufferAttribute attach="instanceColor" args={[colors, 3]} />
    </instancedMesh>
  );
}

/* ============================================================
   Peer ships
   ============================================================ */

function PeerShips() {
  const [ids, setIds] = useState<string[]>([]);
  useEffect(() => {
    const iv = setInterval(() => {
      const next = Array.from(peers.keys());
      setIds((prev) =>
        prev.length === next.length && prev.every((v, i) => v === next[i])
          ? prev
          : next
      );
    }, 600);
    return () => clearInterval(iv);
  }, []);
  if (ids.length === 0) return null;
  return (
    <group>
      {ids.map((id) => (
        <PeerShipView key={id} id={id} />
      ))}
    </group>
  );
}

function PeerShipView({ id }: { id: string }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(() => {
    const p = peers.get(id);
    if (!p || !ref.current) return;
    // smooth interpolation toward snapshot
    p.pos.lerp(p.tPos, 0.14);
    p.quat.slerp(p.tQuat, 0.14);
    ref.current.position.copy(p.pos);
    ref.current.quaternion.copy(p.quat);
    ref.current.visible = true;
  });
  const p = peers.get(id);
  if (!p) return null;
  const label = useMemo(() => makeLabelTexture(p.name, p.color), [p.name, p.color]);
  return (
    <group>
      <Ship ref={ref} loadout={p.loadout} thrust={0.7} color={p.color} />
      <Nameplate id={id} label={label} />
    </group>
  );
}

/** floating name + hull bar above a remote pilot */
function Nameplate({ id, label }: { id: string; label: THREE.Texture }) {
  const grp = useRef<THREE.Group>(null);
  const barRef = useRef<THREE.Mesh>(null);
  useFrame(({ camera }) => {
    const p = peers.get(id);
    if (!p || !grp.current) return;
    grp.current.position.set(p.pos.x, p.pos.y + 7, p.pos.z);
    grp.current.quaternion.copy(camera.quaternion);
    if (barRef.current) {
      const frac = Math.max(0.02, p.maxHp > 0 ? p.hp / p.maxHp : 1);
      barRef.current.scale.x = frac;
      barRef.current.position.x = -(1 - frac) * 3.4;
      const m = barRef.current.material as THREE.MeshBasicMaterial;
      m.color.set(frac > 0.5 ? "#5dffa8" : frac > 0.25 ? "#ffb347" : "#ff5a6e");
    }
  });
  return (
    <group ref={grp}>
      <sprite scale={[8, 2, 1]} position={[0, 1.4, 0]}>
        <spriteMaterial map={label} transparent depthWrite={false} depthTest={false} />
      </sprite>
      {/* hull bar backdrop */}
      <mesh position={[0, 0, 0]}>
        <planeGeometry args={[7, 0.5]} />
        <meshBasicMaterial color="#000000" transparent opacity={0.55} depthTest={false} />
      </mesh>
      <mesh ref={barRef} position={[0, 0, 0.01]}>
        <planeGeometry args={[6.8, 0.32]} />
        <meshBasicMaterial color="#5dffa8" depthTest={false} />
      </mesh>
    </group>
  );
}

const labelTexCache = new Map<string, THREE.Texture>();
function makeLabelTexture(name: string, color: string): THREE.Texture {
  const key = name + "|" + color;
  const hit = labelTexCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.font = "bold 30px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(0,0,0,0.6)";
  ctx.fillText(name, 128, 34);
  ctx.fillStyle = color;
  ctx.fillText(name, 128, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (labelTexCache.size > 40) labelTexCache.clear();
  labelTexCache.set(key, t);
  return t;
}

/* ============================================================
   Starfield
   ============================================================ */

function Starfield() {
  const geo = useMemo(() => {
    const { positions, colors, sizes } = makeStarfield(4200, 12345);
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    g.setAttribute("aColor", new THREE.BufferAttribute(colors, 3));
    g.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
    return g;
  }, []);
  return (
    <points geometry={geo} frustumCulled={false}>
      <shaderMaterial
        depthWrite={false}
        vertexShader={`
          attribute float aSize;
          attribute vec3 aColor;
          varying vec3 vColor;
          void main(){
            vColor = aColor;
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_PointSize = aSize * (1400.0 / -mv.z);
            gl_Position = projectionMatrix * mv;
          }
        `}
        fragmentShader={`
          varying vec3 vColor;
          void main(){
            vec2 d = gl_PointCoord - 0.5;
            float a = smoothstep(0.5, 0.06, length(d));
            gl_FragColor = vec4(vColor, a);
          }
        `}
        transparent
        blending={THREE.AdditiveBlending}
      />
    </points>
  );
}

/* ============================================================
   Player ship render
   ============================================================ */

function PlayerShipView() {
  const ref = useRef<THREE.Group>(null);
  const { camera } = useThree();
  useFrame(() => {
    if (!ref.current) return;
    ref.current.position.copy(world.pPos);
    ref.current.quaternion.copy(world.pQuat);
    // roll visual
    ref.current.rotateZ(world.roll);
    // hide ship when camera very close (it's a chase cam, keep visible)
    void camera;
  });
  const loadout = useGame((s) => s.loadout);
  const hull = useGame((s) => s.hull);
  const stats = useGame((s) => s.stats);
  const thrust = world.pThrottle;
  return (
    <group>
      <Ship
        ref={ref}
        loadout={loadout}
        thrust={Math.max(0.15, Math.abs(thrust))}
        hullFrac={hull / Math.max(1, stats.maxHull)}
        boost={world.pBoost > 0.02 && thrust > 0 ? 1 : 0}
        color="#4de3ff"
        isLocal
      />
      {/* engine trail */}
      <group ref={(g) => { if (g) g.position.copy(world.pPos); }}></group>
    </group>
  );
}

function Trail() {
  const meshRef = useRef<THREE.Mesh>(null);
  const hullId = useGame((s) => s.loadout.hull);
  // apex must point backward (-Z in ship frame) so the cone streams behind
  const geo = useMemo(() => {
    const g = new THREE.ConeGeometry(1.1, 6, 10, 1, true);
    g.rotateX(-Math.PI / 2); // +Y apex → -Z
    return g;
  }, []);
  // trail origin = just behind the nacelle rears of the current hull
  const backDist = useMemo(() => {
    const hs = (PARTS_BY_ID[hullId]?.mesh?.scale ?? [1.6, 0.55, 3.4]) as [
      number,
      number,
      number,
    ];
    // cone is 6 long with apex −Z → base sits at backDist−3; place it flush
    // with the nacelle rears (≈ hs[2]*0.63 behind centre)
    return hs[2] * 0.63 + 3.0;
  }, [hullId]);
  useFrame(() => {
    const m = meshRef.current;
    if (!m) return;
    const back = _tmpV.set(0, 0, -1).applyQuaternion(world.pQuat);
    m.position.copy(world.pPos).addScaledVector(back, backDist);
    m.quaternion.copy(world.pQuat);
    const mat = m.material as THREE.MeshBasicMaterial;
    mat.opacity = (0.25 + Math.abs(world.pThrottle) * 0.5) * (0.8 + Math.random() * 0.2);
    m.visible = Math.abs(world.pThrottle) > 0.05;
  });
  return (
    <mesh ref={meshRef} geometry={geo}>
      <meshBasicMaterial
        color="#66e0ff"
        transparent
        opacity={0.5}
        side={THREE.DoubleSide}
        depthWrite={false}
        blending={THREE.AdditiveBlending}
      />
    </mesh>
  );
}
const _tmpV = new THREE.Vector3();

/* ============================================================
   Outpost registry + interaction handler
   ============================================================ */

/* ============================================================
   Float damage texts → projected sprites
   ============================================================ */

function FloatTexts() {
  const [items, setItems] = useState<{ key: number; text: string; color: string; pos: [number, number, number] }[]>([]);
  let acc = 0;
  useFrame((_, dt) => {
    // throttle DOM updates to ~20Hz — damage numbers don't need 60fps React
    acc += dt;
    if (acc < 0.05) return;
    acc = 0;
    setItems(
      floatTexts.map((f, i) => ({
        key: i + f.pos.x,
        text: f.text,
        color: f.color,
        pos: [f.pos.x, f.pos.y, f.pos.z],
      }))
    );
  });
  return (
    <group>
      {items.map((it) => (
        <sprite key={it.key} position={it.pos} scale={[6, 3, 1]}>
          <spriteMaterial
            map={textTexture(it.text, it.color)}
            transparent
            depthWrite={false}
          />
        </sprite>
      ))}
    </group>
  );
}

const texCache = new Map<string, THREE.Texture>();
function textTexture(text: string, color: string): THREE.Texture {
  const key = text + color;
  const hit = texCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 64;
  const ctx = c.getContext("2d")!;
  ctx.font = "bold 40px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillText(text, 128, 34);
  ctx.fillStyle = color;
  ctx.fillText(text, 128, 32);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (texCache.size > 120) texCache.clear();
  texCache.set(key, t);
  return t;
}

/* ============================================================
   Image-based lighting: one PMREM environment so metals reflect
   ============================================================ */
function SceneEnvironment() {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const envScene = new RoomEnvironment();
    const rt = pmrem.fromScene(envScene, 0.04);
    scene.environment = rt.texture;
    scene.environmentIntensity = 0.55;
    return () => {
      scene.environment = null;
      rt.dispose();
      pmrem.dispose();
      envScene.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else if (mat) mat.dispose();
      });
    };
  }, [gl, scene]);
  return null;
}

/* ============================================================
   Main exported scene
   ============================================================ */

export default function GameScene({
  promptSetter,
  interactionHandler,
}: {
  promptSetter: (p: string | null) => void;
  interactionHandler: React.MutableRefObject<(() => void) | null>;
}) {
  // shared simulation clock (host-synced in multiplayer — server style)
  const timeRef = simTime;
  const keys = useRef<Keys>({});
  const mouseDown = useRef(false);
  const chestList = useRef<ChestInstance[]>([]);
  const [chestVer, setChestVer] = useState(0);

  // keyboard
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      if (key === " ") e.preventDefault();
      if (key === "tab") e.preventDefault();
      keys.current[key] = true;
      if (key === "shift") keys.current["shift"] = true;
    };
    const up = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      keys.current[key] = false;
      if (key === "shift") keys.current["shift"] = false;
    };
    const md = () => (mouseDown.current = true);
    const mu = () => (mouseDown.current = false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("mousedown", md);
    window.addEventListener("mouseup", mu);
    const blur = () => {
      keys.current = {};
      mouseDown.current = false;
    };
    window.addEventListener("blur", blur);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("mousedown", md);
      window.removeEventListener("mouseup", mu);
      window.removeEventListener("blur", blur);
    };
  }, []);

  const onChests = useCallback((list: ChestInstance[]) => {
    chestList.current = list;
    void setChestVer;
  }, []);

  const fireVisual = useCallback((origin: THREE.Vector3, dir: THREE.Vector3, color: string) => {
    // local muzzle flash light
    void origin; void dir; void color;
  }, []);

  // expose interaction via ref so HUD can call E handler
  const interactRef = useRef<(() => void) | null>(null);
  useEffect(() => {
    interactionHandler.current = () => interactRef.current?.();
  }, [interactionHandler]);

  return (
    <Canvas
      camera={{ fov: 66, near: 0.5, far: 9000, position: [0, 14, 355] }}
      gl={{ antialias: true, powerPreference: "high-performance" }}
      dpr={[1, 1.75]}
      onCreated={({ gl }) => {
        // tone mapping happens in the post chain (after bloom), not here
        gl.toneMapping = THREE.NoToneMapping;
      }}
      style={{ position: "absolute", inset: 0 }}
    >
      <color attach="background" args={["#02030a"]} />
      <fog attach="fog" args={["#02030a", 1800, 5200]} />

      <GameLogic
        keys={keys}
        mouseDown={mouseDown}
        timeRef={timeRef}
        chestList={chestList}
        setPrompt={promptSetter}
        onFireVisual={fireVisual}
      />
      <InteractHandler
        timeRef={timeRef}
        chestList={chestList}
        handlerRef={interactionHandler}
      />

      <SceneEnvironment />
      <Starfield />
      <Star timeRef={timeRef} />
      {PLANETS.map((p) => (
        <Planet key={p.id} def={p} timeRef={timeRef} />
      ))}
      <OutpostsRegistry timeRef={timeRef} />
      <Chests defs={PLANETS} timeRef={timeRef} onChests={onChests} />
      <EnemyRenderer />
      <Bolts />
      <PeerShips />
      <PlayerShipView />
      <Trail />
      <FloatTexts />
      {chestVer > -1 && null}

      {/* cinematic post: ACES (moved off the renderer) → bloom → vignette */}
      <EffectComposer multisampling={4} enableNormalPass={false}>
        <Bloom
          mipmapBlur
          intensity={0.75}
          luminanceThreshold={0.72}
          luminanceSmoothing={0.18}
        />
        <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
        <Vignette eskil={false} offset={0.24} darkness={0.62} />
        <SMAA />
      </EffectComposer>
    </Canvas>
  );
}

/* outpost positions registry so logic can query without re-render */
const outpostReg = new Map<string, { pos: THREE.Vector3; planet: string }>();
export function getOutpostPos(id: string): THREE.Vector3 | null {
  return outpostReg.get(id)?.pos ?? null;
}

function OutpostsRegistry({ timeRef }: { timeRef: React.MutableRefObject<number> }) {
  const cb = useCallback((id: string, pos: THREE.Vector3) => {
    let e = outpostReg.get(id);
    if (!e) {
      e = { pos: new THREE.Vector3(), planet: "" };
      outpostReg.set(id, e);
    }
    e.pos.copy(pos);
  }, []);
  return (
    <>
      {PLANETS.filter((p) => p.outpost).map((p) => (
        <Outpost key={p.id} def={p} timeRef={timeRef} onRef={cb} />
      ))}
    </>
  );
}

/* Handles E interactions: claiming outposts & opening chests */
function InteractHandler({
  timeRef,
  chestList,
  handlerRef,
}: {
  timeRef: React.MutableRefObject<number>;
  chestList: React.MutableRefObject<ChestInstance[]>;
  handlerRef: React.MutableRefObject<(() => void) | null>;
}) {
  useGame(); // subscribe to prompts for reactivity not needed; use getState in handler

  const handle = useCallback(() => {
    const s = useGame.getState();
    if (s.panel !== "none" || s.chatOpen) return;
    const T = timeRef.current;
    const target = world.nearestInteract;
    if (!target) return;

    if (target.startsWith("out_")) {
      const def = PLANETS.find((p) => p.outpost?.id === target);
      if (!def?.outpost) return;
      const od = s.outposts[target];
      if (od?.claimedBy === "me") {
        // enter base → open shop
        s.setShop(target);
        s.toast(`Docked at ${def.outpost.name}`, "info");
        return;
      }
      if (od?.claimedBy) {
        s.toast(`${def.outpost.name} is claimed by ${od.claimedByName}`, "bad");
        return;
      }
      // claim it!
      s.claimOutpost(target);
      s.applyClaim(target, "me", s.playerName);
      s.addXp(120);
      s.addCredits(250 * def.outpost.tier);
      s.toast(`⚑ ${def.outpost.name} claimed as your base! +120xp`, "good");
      // free chest unlock reward
      const free = randomPartDrop(s.stats.luck + 5);
      if (free) {
        s.unlockPart(free);
        s.toast(`Base cache: ${PARTS_BY_ID[free].name}`, "loot");
      }
      if (net.connectedCount > 0) {
        net.send({ t: "claim", outpost: target, by: "me", byName: s.playerName });
      }
      return;
    }

    if (target.startsWith("chest_")) {
      const idx = chestList.current.findIndex((c) => c.id === target);
      if (idx === -1) return;
      const fresh = s.markChestOpened(target);
      if (!fresh) {
        s.toast("Already looted", "info");
        return;
      }
      s.addXp(30);
      const roll = Math.random();
      if (roll < 0.45) {
        const part = randomPartDrop(s.stats.luck);
        if (part) {
          s.unlockPart(part);
          s.toast(`Chest: ${PARTS_BY_ID[part].name} (${PARTS_BY_ID[part].rarity})`, "loot");
        }
      } else {
        const amt = Math.round((80 + Math.random() * 220) * (1 + s.stats.luck * 0.01));
        s.addCredits(amt);
        s.toast(`Chest: +${amt} credits`, "good");
      }
      if (net.connectedCount > 0) net.send({ t: "chest", by: "me" });
      return;
    }
  }, [chestList, timeRef]);

  useEffect(() => {
    handlerRef.current = handle;
    return () => {
      if (handlerRef.current === handle) handlerRef.current = null;
    };
  }, [handle, handlerRef]);

  return null;
}
