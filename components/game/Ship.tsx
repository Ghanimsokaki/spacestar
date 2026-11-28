"use client";

import { useMemo, useRef, forwardRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PARTS_BY_ID } from "../../lib/parts";
import type { Loadout } from "../../lib/types";
import { rarityColor } from "../../lib/stats";
import { world } from "../../lib/world";

/**
 * Star-Trek-style starship assembled from equipped parts:
 * saucer primary hull + bridge dome + neck + secondary engineering hull
 * (with deflector dish) + twin warp nacelles on pylons.
 * Every equipped part still shapes the silhouette and colors.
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

  const hull = PARTS_BY_ID[loadout.hull];
  const eng = PARTS_BY_ID[loadout.engine];
  const wep = PARTS_BY_ID[loadout.weapon];
  const shd = PARTS_BY_ID[loadout.shield];
  const cpk = PARTS_BY_ID[loadout.cockpit];
  const wing = PARTS_BY_ID[loadout.wing];
  const utl = loadout.utility ? PARTS_BY_ID[loadout.utility] : undefined;

  const hullColor = hull?.mesh?.color ?? "#8fa3b8";
  const hullScale = (hull?.mesh?.scale ?? [1.6, 0.55, 3.4]) as [number, number, number];
  const [HSx, , HSz] = hullScale;
  const wepColor = wep?.mesh?.color ?? "#57ffb0";
  const engColor = eng?.mesh?.color ?? "#66e0ff";
  const bussardColor = useMemo(
    () => new THREE.Color(engColor).lerp(new THREE.Color("#ff7b4d"), 0.65).getStyle(),
    [engColor]
  );

  // ---- Trek proportions driven by the hull part ----
  const saucerR = HSx * 0.92;
  const saucerZ = HSz * 0.55;
  const saucerY = hullScale[1] * 0.75 + 0.18;
  const secR = HSx * 0.36;
  const secZ = HSz * 0.02;
  const secLen = HSz * 0.95;
  const nacX = HSx * 0.78 + (wing?.mesh?.scale?.[0] ?? 1.4) * 0.22;
  const nacY = saucerY * 0.55;
  const nacLen = HSz * 0.9;
  const nacZ = -HSz * 0.18;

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
    // damage — hull glows red when critically wounded
    if (hullMatRef.current) {
      const dmg = hullFrac < 0.4 ? (0.4 - hullFrac) * 1.7 : 0;
      hullMatRef.current.emissive.setRGB(
        dmg * (0.6 + Math.sin(t * 18) * 0.4),
        dmg * 0.05,
        dmg * 0.06
      );
    }
  });

  const nameColor = useMemo(() => rarityColor("rare"), []);
  const shieldR = (nacX + nacLen * 0.2) * (shd?.mesh?.scale?.[0] ?? 1) * 1.15;

  return (
    <group ref={fwdRef as any} name={name ?? "ship"} scale={scale}>
      {/* ================= SAUCER (primary hull) ================= */}
      <mesh position={[0, saucerY, saucerZ]}>
        <sphereGeometry args={[saucerR, 28, 16]} />
        <meshStandardMaterial
          ref={hullMatRef}
          color={hullColor}
          metalness={0.72}
          roughness={0.32}
          emissive={new THREE.Color(hullColor).multiplyScalar(0.05)}
        />
      </mesh>
      {/* saucer underside shade */}
      <mesh position={[0, saucerY - saucerR * 0.06, saucerZ]} scale={[0.97, 0.9, 0.97]}>
        <sphereGeometry args={[saucerR, 20, 12]} />
        <meshStandardMaterial color="#5c6b7a" metalness={0.6} roughness={0.5} />
      </mesh>

      {/* bridge dome (cockpit) */}
      <mesh position={[0, saucerY + saucerR * 0.16, saucerZ + saucerR * 0.1]}>
        <sphereGeometry
          args={[(cpk?.mesh?.scale?.[0] ?? 0.7) * 0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2]}
        />
        <meshStandardMaterial
          color={cpk?.mesh?.color ?? "#b3e5fc"}
          metalness={0.9}
          roughness={0.08}
          transparent
          opacity={0.9}
          emissive={cpk?.mesh?.color ?? "#b3e5fc"}
          emissiveIntensity={0.35}
        />
      </mesh>

      {/* phaser strips — weapon-colored dots on the saucer rim */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return (
          <mesh
            key={i}
            position={[
              Math.cos(a) * saucerR * 0.92,
              saucerY + saucerR * 0.1,
              saucerZ + Math.sin(a) * saucerR * 0.92,
            ]}
          >
            <sphereGeometry args={[saucerR * 0.055, 8, 6]} />
            <meshStandardMaterial
              color={wepColor}
              emissive={wepColor}
              emissiveIntensity={1.6}
              metalness={0.4}
              roughness={0.3}
            />
          </mesh>
        );
      })}

      {/* ================= NECK ================= */}
      <mesh
        position={[0, saucerY * 0.45, saucerZ - saucerR * 0.75]}
        rotation={[0.5, 0, 0]}
      >
        <boxGeometry args={[HSx * 0.3, hullScale[1] * 1.5, saucerR * 0.9]} />
        <meshStandardMaterial color={hullColor} metalness={0.7} roughness={0.36} />
      </mesh>

      {/* ================= SECONDARY HULL ================= */}
      <group position={[0, hullScale[1] * 0.2, secZ]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          {/* front wider → tapered rear, classic engineering hull */}
          <cylinderGeometry args={[secR * 0.8, secR, secLen, 18]} />
          <meshStandardMaterial color={hullColor} metalness={0.7} roughness={0.36} />
        </mesh>

        {/* deflector dish */}
        <mesh position={[0, 0, secLen * 0.5 + 0.04]} rotation={[Math.PI / 2, 0, 0]}>
          <circleGeometry args={[secR * 0.72, 24]} />
          <meshStandardMaterial
            color="#7ec8ff"
            emissive="#3fa0ff"
            emissiveIntensity={2}
            side={THREE.DoubleSide}
            metalness={0.3}
            roughness={0.4}
          />
        </mesh>
        <mesh position={[0, 0, secLen * 0.5]}>
          <sphereGeometry args={[secR * 0.2, 12, 8]} />
          <meshStandardMaterial color="#dfefff" emissive="#9fd4ff" emissiveIntensity={1.2} />
        </mesh>

        {/* impulse engine block at the secondary-hull rear */}
        <mesh position={[0, secR * 0.5, -secLen * 0.48]}>
          <boxGeometry args={[secR * 1.4, secR * 0.4, 0.25]} />
          <meshStandardMaterial color="#20262e" emissive="#ff7b3d" emissiveIntensity={1.4} />
        </mesh>

        {/* utility pod slung under the engineering hull */}
        {utl && (
          <mesh position={[0, -secR * 1.25, -secLen * 0.1]}>
            <boxGeometry args={[0.5, 0.28, 0.6]} />
            <meshStandardMaterial
              color={utl.mesh?.color ?? "#80cbc4"}
              metalness={0.5}
              roughness={0.5}
            />
          </mesh>
        )}
      </group>

      {/* impulse exhaust streams (behind secondary hull) */}
      {[exhaustL, exhaustR].map((r, i) => (
        <mesh
          key={i}
          ref={r}
          position={[(i === 0 ? 1 : -1) * secR * 0.45, hullScale[1] * 0.2 + secR * 0.5, -secLen * 0.5 - 0.3]}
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
        const py0y = hullScale[1] * 0.2 + secR * 0.3;
        const py1x = nx * 0.94;
        const py1y = nacY;
        const dx = py1x - py0x;
        const dy = py1y - py0y;
        const plen = Math.hypot(dx, dy);
        const rotZ = Math.atan2(dy, dx);
        return (
          <group key={side}>
            {/* pylon */}
            <mesh
              position={[(py0x + py1x) / 2, (py0y + py1y) / 2, nacZ + nacLen * 0.1]}
              rotation={[0, 0, rotZ]}
            >
              <boxGeometry args={[plen, hullScale[1] * 0.32, nacLen * 0.34]} />
              <meshStandardMaterial color={hullColor} metalness={0.7} roughness={0.36} />
            </mesh>

            {/* nacelle body */}
            <mesh position={[nx, nacY, nacZ]} rotation={[Math.PI / 2, 0, 0]}>
              <cylinderGeometry args={[nacLen * 0.075, nacLen * 0.085, nacLen, 14]} />
              <meshStandardMaterial color="#39434f" metalness={0.85} roughness={0.28} />
            </mesh>

            {/* bussard collector (front cap) */}
            <mesh ref={side === 1 ? bussardL : bussardR} position={[nx, nacY, nacZ + nacLen * 0.5]}>
              <sphereGeometry args={[nacLen * 0.085, 14, 10]} />
              <meshBasicMaterial
                color={bussardColor}
                transparent
                opacity={0.7}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>

            {/* warp grille — glowing strip along the nacelle top */}
            <mesh
              ref={side === 1 ? grilleL : grilleR}
              position={[nx, nacY + nacLen * 0.075, nacZ]}
              rotation={[Math.PI / 2, 0, 0]}
            >
              <planeGeometry args={[nacLen * 0.78, nacLen * 0.05]} />
              <meshBasicMaterial
                color={engColor}
                transparent
                opacity={0.6}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>

            {/* rear warp exhaust */}
            <mesh position={[nx, nacY, nacZ - nacLen * 0.52]} rotation={[-Math.PI / 2, 0, 0]}>
              <coneGeometry args={[nacLen * 0.07, nacLen * 0.22, 12, 1, true]} />
              <meshBasicMaterial
                color={engColor}
                transparent
                opacity={0.75}
                side={THREE.DoubleSide}
                depthWrite={false}
                blending={THREE.AdditiveBlending}
              />
            </mesh>
          </group>
        );
      })}

      {/* wing-mounted cannons (twin muzzle positions) */}
      <group position={[0, saucerY * 0.6, saucerZ + saucerR * 0.2]}>
        <WingGuns
          color={wepColor}
          span={nacX * 0.9}
          len={wep?.mesh?.scale?.[2] ?? 1.1}
          rad={wep?.mesh?.scale?.[0] ?? 0.12}
        />
      </group>

      {/* running lights */}
      <mesh position={[saucerR * 0.85, saucerY, saucerZ]}>
        <sphereGeometry args={[0.07, 8, 6]} />
        <meshBasicMaterial color="#ff4455" />
      </mesh>
      <mesh position={[-saucerR * 0.85, saucerY, saucerZ]}>
        <sphereGeometry args={[0.07, 8, 6]} />
        <meshBasicMaterial color="#44ff88" />
      </mesh>
      <mesh position={[0, saucerY + saucerR * 0.2, saucerZ - saucerR * 0.6]}>
        <sphereGeometry args={[0.06, 8, 6]} />
        <meshBasicMaterial color={nameColor} />
      </mesh>

      {/* ================= SHIELD BUBBLE ================= */}
      <mesh ref={shieldRef} visible={false} position={[0, saucerY * 0.4, saucerZ * 0.4]}>
        <sphereGeometry args={[shieldR, 24, 16]} />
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
          <cylinderGeometry args={[rad, rad * 1.2, len * 1.4, 8]} />
          <meshStandardMaterial
            color={color}
            metalness={0.85}
            roughness={0.22}
            emissive={color}
            emissiveIntensity={0.45}
          />
        </mesh>
      ))}
    </group>
  );
}

/** Muzzle tip world-positions handed to the weapon system each frame */
export const MUZZLE_LOCAL = new THREE.Vector3();
