"use client";

import { useMemo, useRef, forwardRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PARTS_BY_ID } from "../../lib/parts";
import type { Loadout } from "../../lib/types";
import { rarityColor } from "../../lib/stats";
import { world } from "../../lib/world";
import { getHullTextures } from "../../lib/hulltex";

/**
 * Detailed Star-Trek-style starship assembled from equipped parts:
 * flattened saucer primary hull (procedural panel plating + lit window
 * rows + inlaid phaser rings) + bridge module with drum windows and
 * strobe + neck + secondary engineering hull (deflector dish with
 * emitter rings, turret, greebles, impulse deck) + twin warp nacelles
 * on swept pylons (bussard cages, warp grilles, nav lights).
 * Hull textures are procedural (lib/hulltex) and shared across ships.
 */

interface ShipProps {
  loadout: Loadout;
  /** 0..1 engine thrust visual */
  thrust?: number;
  /** hull fraction 0..1 for damage glow */
  hullFrac?: number;
  boost?: number;
  color?: string;
  scale?: number;
  name?: string;
  /** only the local ship reacts to the local shield-flash timer */
  isLocal?: boolean;
}

export const Ship = forwardRef<THREE.Group, ShipProps>(function Ship(
  {
    loadout,
    thrust = 0,
    hullFrac = 1,
    boost = 0,
    color = "#4de3ff",
    scale = 1,
    name,
    isLocal = false,
  },
  fwdRef
) {
  const grilleL = useRef<THREE.Mesh>(null);
  const grilleR = useRef<THREE.Mesh>(null);
  const bussardL = useRef<THREE.Mesh>(null);
  const bussardR = useRef<THREE.Mesh>(null);
  const exhaustL = useRef<THREE.Mesh>(null);
  const exhaustR = useRef<THREE.Mesh>(null);
  const shieldRef = useRef<THREE.Mesh>(null);
  const hullMatRef = useRef<THREE.MeshStandardMaterial>(null);
  const navRef = useRef<THREE.Mesh>(null);

  const hull = PARTS_BY_ID[loadout.hull];
  const eng = PARTS_BY_ID[loadout.engine];
  const wep = PARTS_BY_ID[loadout.weapon];
  const shd = PARTS_BY_ID[loadout.shield];
  const cpk = PARTS_BY_ID[loadout.cockpit];
  const wing = PARTS_BY_ID[loadout.wing];
  const utl = loadout.utility ? PARTS_BY_ID[loadout.utility] : undefined;

  const tex = getHullTextures();

  const hullColor = hull?.mesh?.color ?? "#8fa3b8";
  const hullScale = (hull?.mesh?.scale ?? [1.6, 0.55, 3.4]) as [number, number, number];
  const [HSx, HSy, HSz] = hullScale;
  const wepColor = wep?.mesh?.color ?? "#57ffb0";
  const engColor = eng?.mesh?.color ?? "#66e0ff";
  const bussardColor = useMemo(
    () => new THREE.Color(engColor).lerp(new THREE.Color("#ff7b4d"), 0.65).getStyle(),
    [engColor]
  );

  // ---- Trek proportions driven by the hull part ----
  const sr = HSx * 0.92; // saucer radius
  const saucerZ = HSz * 0.55;
  const saucerY = HSy * 0.75 + 0.18;
  const secR = HSx * 0.36; // engineering hull radius
  const secZ = HSz * 0.02;
  const secLen = HSz * 0.95;
  const engY = -secR * 0.9; // engineering hull hangs below the saucer
  const nacX = HSx * 0.78 + (wing?.mesh?.scale?.[0] ?? 1.4) * 0.22;
  const nacY = saucerY * 0.55;
  const nacLen = HSz * 0.9;
  const nacZ = -HSz * 0.18;
  const nacR = nacLen * 0.08;
  // surface height of the flattened-saucer ellipsoid at radius f·sr (f in 0..1)
  const surfY = (f: number) => 0.34 * sr * Math.sqrt(Math.max(0, 1 - f * f));

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    const inten = 0.4 + thrust * 2 + boost * 1.6;
    const flicker = 0.9 + Math.sin(t * 30) * 0.1;
    // warp grille bars glow with thrust
    for (const g of [grilleL.current, grilleR.current]) {
      if (!g) continue;
      const m = g.material as THREE.MeshBasicMaterial;
      m.opacity = Math.min(1, (0.25 + inten * 0.35) * flicker);
    }
    // bussard collectors pulse warm
    for (const b of [bussardL.current, bussardR.current]) {
      if (!b) continue;
      const m = b.material as THREE.MeshBasicMaterial;
      m.opacity = 0.55 + Math.sin(t * 5) * 0.2 + thrust * 0.25;
    }
    // impulse exhaust cones behind the secondary hull
    for (const e of [exhaustL.current, exhaustR.current]) {
      if (!e) continue;
      const s = 0.35 + (thrust * 0.8 + boost) * 2.4 + Math.sin(t * 40) * 0.08;
      // cone length is local +Y (rotated to point -Z world) → scale Y
      e.scale.set(1, s, 1);
      (e.material as THREE.MeshBasicMaterial).opacity = Math.min(
        1,
        0.2 + (thrust + boost) * 0.7
      );
    }
    // strobing white nav beacon on the bridge
    if (navRef.current) {
      const m = navRef.current.material as THREE.MeshBasicMaterial;
      const phase = (t * 1.4) % 1;
      m.opacity = phase < 0.06 ? 1 : 0.12;
    }
    // shield bubble
    if (shieldRef.current) {
      const m = shieldRef.current.material as THREE.MeshBasicMaterial;
      if (isLocal) {
        const since = world.time - world.shieldFlash;
        if (since < 0.35) {
          m.opacity = Math.max(m.opacity, 0.55 * (1 - since / 0.35));
        }
      }
      m.opacity *= 0.93;
      shieldRef.current.visible = m.opacity > 0.02;
    }
    // damage — lit windows turn alarm-red when critically wounded
    if (hullMatRef.current) {
      const dmg = hullFrac < 0.4 ? (0.4 - hullFrac) * 1.7 : 0;
      const flick = 0.6 + Math.sin(t * 18) * 0.4;
      hullMatRef.current.emissive.setRGB(1, 1 - dmg * flick * 0.9, 1 - dmg * flick);
      hullMatRef.current.emissiveIntensity = 2.2 + dmg * flick * 2.5;
    }
  });

  const nameColor = useMemo(() => rarityColor("rare"), []);
  const shieldR = (nacX + nacLen * 0.2) * (shd?.mesh?.scale?.[0] ?? 1) * 1.15;
  const phaserY = surfY(0.82) + 0.01 * sr; // just proud of the hull surface
  const bridgeY = surfY(0.085); // surface height under the bridge offset

  return (
    <group ref={fwdRef as any} name={name ?? "ship"} scale={scale}>
      {/* ================= SAUCER (primary hull) ================= */}
      <mesh position={[0, saucerY, saucerZ]} scale={[1, 0.34, 1.04]}>
        <sphereGeometry args={[sr, 44, 30]} />
        <meshStandardMaterial
          ref={hullMatRef}
          color={hullColor}
          map={tex.albedo}
          roughnessMap={tex.rough}
          bumpMap={tex.albedo}
          bumpScale={0.25}
          emissiveMap={tex.windows}
          emissive={"#ffffff"}
          emissiveIntensity={2.2}
          metalness={0.78}
          roughness={1}
          envMapIntensity={1.35}
        />
      </mesh>

      {/* structural rim ring at the saucer equator */}
      <mesh
        position={[0, saucerY, saucerZ]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[1, 1.04, 1]}
      >
        <torusGeometry args={[sr * 0.995, sr * 0.05, 10, 72]} />
        <meshStandardMaterial
          color="#39434f"
          metalness={0.95}
          roughness={0.3}
          envMapIntensity={1.4}
        />
      </mesh>

      {/* ventral dome (lower sensor) poking below the saucer */}
      <mesh position={[0, saucerY - 0.15 * sr, saucerZ]}>
        <sphereGeometry args={[0.27 * sr, 22, 16]} />
        <meshStandardMaterial
          color="#596573"
          map={tex.albedo}
          roughnessMap={tex.rough}
          metalness={0.72}
          roughness={1}
          envMapIntensity={1.2}
        />
      </mesh>

      {/* inlaid phaser rings — dorsal + ventral, hugging the hull surface */}
      {[1, -1].map((side) => (
        <mesh
          key={side}
          position={[0, saucerY + side * phaserY, saucerZ]}
          rotation={[Math.PI / 2, 0, 0]}
          scale={[1, 1.04, 1]}
        >
          <torusGeometry args={[0.82 * sr, 0.026 * sr, 6, 72]} />
          <meshStandardMaterial
            color={wepColor}
            emissive={wepColor}
            emissiveIntensity={2.4}
            metalness={0.5}
            roughness={0.3}
          />
        </mesh>
      ))}

      {/* ================= BRIDGE MODULE ================= */}
      <group position={[0, saucerY + bridgeY - 0.01 * sr, saucerZ + 0.12 * sr]}>
        {/* drum with lit windows */}
        <mesh position={[0, 0.035 * sr, 0]}>
          <cylinderGeometry args={[0.155 * sr, 0.175 * sr, 0.07 * sr, 22, 1, true]} />
          <meshStandardMaterial
            color="#1a2230"
            emissive="#ffe9b8"
            emissiveIntensity={1.9}
            side={THREE.DoubleSide}
            metalness={0.6}
            roughness={0.4}
          />
        </mesh>
        {/* dome (cockpit glass) */}
        <mesh position={[0, 0.07 * sr, 0]} scale={[1, 0.6, 1]}>
          <sphereGeometry
            args={[0.17 * sr, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2]}
          />
          <meshStandardMaterial
            color={cpk?.mesh?.color ?? "#b3e5fc"}
            metalness={0.92}
            roughness={0.06}
            transparent
            opacity={0.92}
            emissive={cpk?.mesh?.color ?? "#b3e5fc"}
            emissiveIntensity={0.5}
            envMapIntensity={2}
          />
        </mesh>
        {/* strobing nav beacon */}
        <mesh ref={navRef} position={[0, 0.2 * sr, 0]}>
          <sphereGeometry args={[0.025 * sr, 8, 6]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.4} />
        </mesh>
      </group>

      {/* impulse slots at the saucer trailing edge */}
      {[0.15, -0.15].map((x, i) => (
        <mesh key={i} position={[x * sr, saucerY, saucerZ - 1.02 * sr]}>
          <boxGeometry args={[0.2 * sr, 0.045 * sr, 0.16 * sr]} />
          <meshStandardMaterial
            color="#20262e"
            emissive="#ff8b4a"
            emissiveIntensity={2 + thrust * 3}
          />
        </mesh>
      ))}

      {/* ================= NECK ================= */}
      <mesh
        position={[0, saucerY * 0.25, saucerZ - 0.75 * sr]}
        rotation={[0.5, 0, 0]}
      >
        <boxGeometry args={[HSx * 0.3, HSy * 1.5, sr * 0.9]} />
        <meshStandardMaterial
          color={hullColor}
          map={tex.albedo}
          roughnessMap={tex.rough}
          bumpMap={tex.albedo}
          bumpScale={0.2}
          metalness={0.74}
          roughness={1}
          envMapIntensity={1.3}
        />
      </mesh>

      {/* ================= SECONDARY HULL ================= */}
      <group position={[0, engY, secZ]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          {/* front wider → tapered rear, classic engineering hull */}
          <cylinderGeometry args={[secR * 0.8, secR, secLen, 24, 1]} />
          <meshStandardMaterial
            color={hullColor}
            map={tex.albedo}
            roughnessMap={tex.rough}
            bumpMap={tex.albedo}
            bumpScale={0.25}
            emissiveMap={tex.windows}
            emissive="#ffffff"
            emissiveIntensity={1.8}
            metalness={0.76}
            roughness={1}
            envMapIntensity={1.35}
          />
        </mesh>

        {/* deflector dish — concentric emitter rings */}
        <mesh position={[0, 0, secLen * 0.5 + 0.04]} rotation={[Math.PI / 2, 0, 0]}>
          <circleGeometry args={[secR * 0.72, 32]} />
          <meshStandardMaterial
            color="#7ec8ff"
            emissive="#3fa0ff"
            emissiveIntensity={2.4}
            side={THREE.DoubleSide}
            metalness={0.3}
            roughness={0.4}
          />
        </mesh>
        {[0.28, 0.5, 0.72].map((f, i) => (
          <mesh
            key={i}
            position={[0, 0, secLen * 0.5 + 0.07]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <torusGeometry args={[secR * f, secR * 0.035, 8, 32]} />
            <meshStandardMaterial
              color="#cfeaff"
              emissive="#9fd4ff"
              emissiveIntensity={1.6}
              metalness={0.8}
              roughness={0.25}
            />
          </mesh>
        ))}
        <mesh position={[0, 0, secLen * 0.5]}>
          <sphereGeometry args={[secR * 0.2, 16, 10]} />
          <meshStandardMaterial color="#dfefff" emissive="#9fd4ff" emissiveIntensity={1.6} />
        </mesh>

        {/* impulse engine block at the secondary-hull rear */}
        <mesh position={[0, secR * 0.5, -secLen * 0.48]}>
          <boxGeometry args={[secR * 1.4, secR * 0.4, 0.25]} />
          <meshStandardMaterial color="#20262e" emissive="#ff7b3d" emissiveIntensity={1.6} />
        </mesh>

        {/* dorsal phaser turret */}
        <group position={[0, secR * 0.85, secLen * 0.18]}>
          <mesh>
            <sphereGeometry args={[secR * 0.16, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <meshStandardMaterial color="#39434f" metalness={0.9} roughness={0.3} />
          </mesh>
          <mesh position={[0, secR * 0.1, secR * 0.14]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[secR * 0.04, secR * 0.05, secR * 0.3, 8]} />
            <meshStandardMaterial
              color={wepColor}
              emissive={wepColor}
              emissiveIntensity={0.9}
              metalness={0.85}
              roughness={0.2}
            />
          </mesh>
        </group>

        {/* hull greebles — access panels & conduit strips */}
        {[0.42, -0.42].map((x, i) => (
          <mesh key={i} position={[x * secR, secR * 0.3, -secLen * 0.1]}>
            <boxGeometry args={[secR * 0.16, secR * 0.1, secLen * 0.5]} />
            <meshStandardMaterial color="#39434f" metalness={0.9} roughness={0.32} />
          </mesh>
        ))}

        {/* utility pod slung under the engineering hull */}
        {utl && (
          <mesh position={[0, -secR * 1.25, -secLen * 0.1]}>
            <boxGeometry args={[0.5, 0.28, 0.6]} />
            <meshStandardMaterial
              color={utl.mesh?.color ?? "#80cbc4"}
              metalness={0.5}
              roughness={0.5}
              emissive={utl.mesh?.color ?? "#80cbc4"}
              emissiveIntensity={0.25}
            />
          </mesh>
        )}
      </group>

      {/* impulse exhaust streams (behind secondary hull) */}
      {[exhaustL, exhaustR].map((r, i) => (
        <mesh
          key={i}
          ref={r}
          position={[(i === 0 ? 1 : -1) * secR * 0.45, engY + secR * 0.5, secZ - secLen * 0.5 - 0.3]}
          rotation={[-Math.PI / 2, 0, 0]}
        >
          <coneGeometry args={[0.22, 1.4, 10, 1, true]} />
          <meshBasicMaterial
            color="#ff9b5e"
            transparent
            opacity={0.5}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}

      {/* ================= WARP NACELLES ================= */}
      {[1, -1].map((side) => {
        const nx = side * nacX;
        const py0x = side * secR * 0.7;
        const py0y = engY + secR * 0.3;
        const py1x = nx * 0.94;
        const py1y = nacY;
        const dx = py1x - py0x;
        const dy = py1y - py0y;
        const plen = Math.hypot(dx, dy);
        const rotZ = Math.atan2(dy, dx);
        return (
          <group key={side}>
            {/* swept pylon */}
            <mesh
              position={[(py0x + py1x) / 2, (py0y + py1y) / 2, nacZ + nacLen * 0.1]}
              rotation={[0, 0, rotZ]}
            >
              <boxGeometry args={[plen, HSy * 0.32, nacLen * 0.34]} />
              <meshStandardMaterial
                color={hullColor}
                map={tex.albedo}
                roughnessMap={tex.rough}
                metalness={0.74}
                roughness={1}
                envMapIntensity={1.3}
              />
            </mesh>

            {/* nacelle body */}
            <mesh position={[nx, nacY, nacZ]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[nacR, nacR * 1.12, nacLen, 20, 1]} />
              <meshStandardMaterial
                color="#39434f"
                map={tex.albedo}
                roughnessMap={tex.rough}
                bumpMap={tex.albedo}
                bumpScale={0.2}
                metalness={0.88}
                roughness={1}
                envMapIntensity={1.5}
              />
            </mesh>

            {/* structural rings along the nacelle */}
            {[0.3, 0, -0.3].map((f, i) => (
              <mesh
                key={i}
                position={[nx, nacY, nacZ + nacLen * f]}
                rotation={[Math.PI / 2, 0, 0]}
              >
                <torusGeometry args={[nacR * 1.12, nacR * 0.14, 8, 24]} />
                <meshStandardMaterial color="#222a33" metalness={0.95} roughness={0.25} />
              </mesh>
            ))}

            {/* bussard collector (front cap) with inner glow core */}
            <mesh ref={side === 1 ? bussardL : bussardR} position={[nx, nacY, nacZ + nacLen * 0.5]}>
              <sphereGeometry args={[nacR * 1.15, 18, 12]} />
              <meshBasicMaterial
                color={bussardColor}
                transparent
                opacity={0.7}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            <mesh position={[nx, nacY, nacZ + nacLen * 0.52]}>
              <sphereGeometry args={[nacR * 0.6, 12, 8]} />
              <meshBasicMaterial color="#fff1d8" />
            </mesh>
            {/* collector cage vanes */}
            {[0, 1, 2, 3].map((k) => (
              <mesh
                key={k}
                position={[nx, nacY, nacZ + nacLen * 0.5]}
                rotation={[0, 0, (k * Math.PI) / 4]}
              >
                <boxGeometry args={[nacR * 2.4, nacR * 0.1, nacR * 0.5]} />
                <meshStandardMaterial color="#2b3440" metalness={0.95} roughness={0.2} />
              </mesh>
            ))}

            {/* warp grille — glowing strip along the nacelle top */}
            <mesh
              ref={side === 1 ? grilleL : grilleR}
              position={[nx, nacY + nacR * 1.05, nacZ]}
              rotation={[Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[nacLen * 0.78, nacR * 0.6]} />
              <meshBasicMaterial
                color={engColor}
                transparent
                opacity={0.6}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            {/* grille underlight */}
            <mesh
              position={[nx, nacY - nacR * 1.05, nacZ]}
              rotation={[Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[nacLen * 0.7, nacR * 0.4]} />
              <meshBasicMaterial
                color={engColor}
                transparent
                opacity={0.3}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>

            {/* rear warp exhaust */}
            <mesh position={[nx, nacY, nacZ - nacLen * 0.52]} rotation={[-Math.PI / 2, 0, 0]}>
              <coneGeometry args={[nacR * 0.95, nacLen * 0.22, 14, 1, true]} />
              <meshBasicMaterial
                color={engColor}
                transparent
                opacity={0.75}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
            {/* navigation lights: red port / green starboard */}
            <mesh position={[nx + side * nacR, nacY + nacR, nacZ + nacLen * 0.28]}>
              <sphereGeometry args={[nacR * 0.22, 8, 6]} />
              <meshBasicMaterial color={side === 1 ? "#ff3344" : "#33ff77"} />
            </mesh>
          </group>
        );
      })}

      {/* wing-mounted cannons (twin muzzle positions) */}
      <group position={[0, saucerY * 0.6, saucerZ + sr * 0.2]}>
        <WingGuns
          color={wepColor}
          span={nacX * 0.9}
          len={wep?.mesh?.scale?.[2] ?? 1.1}
          rad={wep?.mesh?.scale?.[0] ?? 0.12}
        />
      </group>

      {/* running lights on the saucer rim */}
      <mesh position={[sr * 0.9, saucerY, saucerZ]}>
        <sphereGeometry args={[0.07, 8, 6]} />
        <meshBasicMaterial color="#ff4455" />
      </mesh>
      <mesh position={[-sr * 0.9, saucerY, saucerZ]}>
        <sphereGeometry args={[0.07, 8, 6]} />
        <meshBasicMaterial color="#44ff88" />
      </mesh>
      <mesh position={[0, saucerY + 0.2 * sr, saucerZ - 0.6 * sr]}>
        <sphereGeometry args={[0.06, 8, 6]} />
        <meshBasicMaterial color={nameColor} />
      </mesh>

      {/* ================= SHIELD BUBBLE ================= */}
      <mesh ref={shieldRef} visible={false} position={[0, saucerY * 0.4, saucerZ * 0.4]}>
        <sphereGeometry args={[shieldR, 32, 20]} />
        <meshBasicMaterial
          color={shd?.mesh?.color ?? "#6ec6ff"}
          transparent
          opacity={0}
          side={THREE.BackSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
    </group>
  );
});

function WingGuns({
  color,
  span,
  len,
  rad,
}: {
  color: string;
  span: number;
  len: number;
  rad: number;
}) {
  return (
    <group>
      {[1, -1].map((side) => (
        <mesh
          key={side}
          position={[side * span, 0, 0]}
          rotation={[Math.PI / 2, 0, 0]}
        >
          <cylinderGeometry args={[rad, rad * 1.2, len * 1.4, 10]} />
          <meshStandardMaterial
            color={color}
            metalness={0.85}
            roughness={0.22}
            emissive={color}
            emissiveIntensity={0.55}
          />
        </mesh>
      ))}
    </group>
  );
}

/** Muzzle tip world-positions handed to the weapon system each frame */
export const MUZZLE_LOCAL = new THREE.Vector3();
