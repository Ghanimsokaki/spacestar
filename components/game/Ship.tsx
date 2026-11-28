"use client";

import { useMemo, useRef, forwardRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import { PARTS_BY_ID } from "../../lib/parts";
import type { Loadout } from "../../lib/types";
import { rarityColor } from "../../lib/stats";
import { world } from "../../lib/world";

/**
 * Procedural ship assembled from equipped parts — every hull, engine,
 * weapon, shield, cockpit and wing shapes what you see in space.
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
}

export const Ship = forwardRef<THREE.Group, ShipProps>(function Ship(
  { loadout, thrust = 0, hullFrac = 1, boost = 0, color = "#4de3ff", scale = 1, name },
  fwdRef
) {
  const engineRef = useRef<THREE.Mesh>(null);
  const shieldRef = useRef<THREE.Mesh>(null);
  const hull = PARTS_BY_ID[loadout.hull];
  const eng = PARTS_BY_ID[loadout.engine];
  const wep = PARTS_BY_ID[loadout.weapon];
  const shd = PARTS_BY_ID[loadout.shield];
  const cpk = PARTS_BY_ID[loadout.cockpit];
  const wing = PARTS_BY_ID[loadout.wing];
  const utl = loadout.utility ? PARTS_BY_ID[loadout.utility] : undefined;

  const hullColor = hull?.mesh?.color ?? "#8fa3b8";
  const hullScale = (hull?.mesh?.scale ?? [1.6, 0.55, 3.4]) as [number, number, number];
  const hullShape = hull?.mesh?.shape ?? "wedge";

  const wepColor = wep?.mesh?.color ?? "#57ffb0";
  const engColor = eng?.mesh?.color ?? "#66e0ff";

  // build hull geometry once
  const hullGeo = useMemo(() => {
    if (hullShape === "box") {
      const [x, y, z] = hullScale;
      return new THREE.BoxGeometry(x, y, z);
    }
    // wedge: use a custom-ish shape from a stretched octahedron/cone combo
    const [x, y, z] = hullScale;
    const g = new THREE.CylinderGeometry(0.02, 1, 1, 4, 1);
    g.rotateY(Math.PI / 4);
    g.scale(x * 0.72, z * 0.5, y * 1.35);
    g.rotateX(Math.PI / 2);
    return g;
  }, [hullShape, hullScale]);

  useFrame((state) => {
    const t = state.clock.elapsedTime;
    if (engineRef.current) {
      const flicker = 0.75 + Math.sin(t * 40) * 0.12 + Math.random() * 0.06;
      const inten = (0.25 + thrust * 0.75 + boost * 0.9) * flicker;
      engineRef.current.scale.set(1, 1, 0.5 + inten * 2.6);
      (engineRef.current.material as THREE.MeshBasicMaterial).opacity = Math.min(1, 0.25 + inten);
    }
    if (shieldRef.current) {
      const m = shieldRef.current.material as THREE.MeshBasicMaterial;
      // flash the shield bubble whenever the ship takes a hit
      const since = world.time - world.shieldFlash;
      if (since < 0.35) {
        m.opacity = Math.max(m.opacity, 0.55 * (1 - since / 0.35));
      }
      m.opacity *= 0.93;
      shieldRef.current.visible = m.opacity > 0.02;
    }
  });

  const nameColor = useMemo(() => rarityColor("rare"), []);

  return (
    <group ref={fwdRef as any} name={name ?? "ship"} scale={scale}>
      {/* ---- main hull ---- */}
      <mesh geometry={hullGeo} castShadow={false}>
        <meshStandardMaterial
          color={hullColor}
          metalness={0.72}
          roughness={0.32}
          emissive={new THREE.Color(hullColor).multiplyScalar(0.05)}
        />
      </mesh>

      {/* hull nose accent */}
      <mesh position={[0, 0, hullScale[2] * 0.52]}>
        <coneGeometry args={[hullScale[0] * 0.24, hullScale[2] * 0.36, 4]} />
        <meshStandardMaterial color={color} metalness={0.6} roughness={0.3} />
      </mesh>

      {/* damage glow — hull lights flicker red when damaged */}
      <mesh scale={0.98}>
        <boxGeometry args={[hullScale[0] * 1.01, hullScale[1] * 1.01, hullScale[2] * 0.9]} />
        <meshStandardMaterial
          color="#ff2233"
          transparent
          opacity={hullFrac < 0.4 ? (0.4 - hullFrac) * 1.6 * (0.5 + Math.sin(performance.now() * 0.02) * 0.5) : 0}
          emissive="#ff2233"
          emissiveIntensity={2}
        />
      </mesh>

      {/* ---- cockpit ---- */}
      <group position={[0, hullScale[1] * 0.55, hullScale[2] * 0.1]}>
        <mesh>
          <sphereGeometry args={[(cpk?.mesh?.scale?.[0] ?? 0.7) * 0.55, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <meshStandardMaterial
            color={cpk?.mesh?.color ?? "#b3e5fc"}
            metalness={0.9}
            roughness={0.08}
            transparent
            opacity={0.85}
            emissive={cpk?.mesh?.color ?? "#b3e5fc"}
            emissiveIntensity={0.18}
          />
        </mesh>
      </group>

      {/* ---- wings ---- */}
      <group position={[0, 0, -hullScale[2] * 0.06]}>
        <Wing color={wing?.mesh?.color ?? "#90a4ae"} span={wing?.mesh?.scale?.[0] ?? 1.4} depth={wing?.mesh?.scale?.[2] ?? 1.2} thick={wing?.mesh?.scale?.[1] ?? 0.1} />
      </group>

      {/* ---- weapons on wing tips ---- */}
      <group position={[0, hullScale[1] * 0.1, hullScale[2] * 0.18]}>
        <WingGuns
          color={wepColor}
          span={(wing?.mesh?.scale?.[0] ?? 1.4) * 0.9}
          len={wep?.mesh?.scale?.[2] ?? 1.1}
          rad={wep?.mesh?.scale?.[0] ?? 0.12}
        />
      </group>

      {/* ---- engine block ---- */}
      <group position={[0, 0, -hullScale[2] * 0.52]}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[0.34, 0.42, 0.7, 12]} />
          <meshStandardMaterial color="#2b3440" metalness={0.9} roughness={0.25} />
        </mesh>
        {/* nozzle glow */}
        <mesh ref={engineRef} position={[0, 0, -0.42]} rotation={[-Math.PI / 2, 0, 0]}>
          <coneGeometry args={[0.3, 1, 12, 1, true]} />
          <meshBasicMaterial
            color={engColor}
            transparent
            opacity={0.6}
            side={THREE.DoubleSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
        <pointLight color={engColor} intensity={0.7} distance={14} decay={2} position={[0, 0, -0.8]} />
      </group>

      {/* ---- utility pod ---- */}
      {utl && (
        <mesh position={[0, -hullScale[1] * 0.42, -hullScale[2] * 0.1]}>
          <boxGeometry args={[0.5, 0.28, 0.6]} />
          <meshStandardMaterial color={utl.mesh?.color ?? "#80cbc4"} metalness={0.5} roughness={0.5} />
        </mesh>
      )}

      {/* ---- shield bubble ---- */}
      <mesh ref={shieldRef} visible={false}>
        <sphereGeometry args={[(shd?.mesh?.scale?.[0] ?? 1) * 2.6, 24, 16]} />
        <meshBasicMaterial
          color={shd?.mesh?.color ?? "#6ec6ff"}
          transparent
          opacity={0}
          side={THREE.BackSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          wireframe={false}
        />
      </mesh>

      {/* running lights */}
      <mesh position={[hullScale[0] * 0.4, 0, hullScale[2] * 0.3]}>
        <sphereGeometry args={[0.07, 8, 6]} />
        <meshBasicMaterial color="#ff4455" />
      </mesh>
      <mesh position={[-hullScale[0] * 0.4, 0, hullScale[2] * 0.3]}>
        <sphereGeometry args={[0.07, 8, 6]} />
        <meshBasicMaterial color="#44ff88" />
      </mesh>
      <mesh position={[0, hullScale[1] * 0.6, -hullScale[2] * 0.35]}>
        <sphereGeometry args={[0.06, 8, 6]} />
        <meshBasicMaterial color={nameColor} />
      </mesh>
    </group>
  );
});

function Wing({
  color,
  span,
  depth,
  thick,
}: {
  color: string;
  span: number;
  depth: number;
  thick: number;
}) {
  return (
    <group>
      {[1, -1].map((side) => (
        <mesh key={side} position={[side * span * 0.55, 0, 0]} rotation={[0, 0, side * 0.06]}>
          <boxGeometry args={[span, thick, depth]} />
          <meshStandardMaterial color={color} metalness={0.7} roughness={0.35} />
        </mesh>
      ))}
      {/* tail fin */}
      <mesh position={[0, 0.4, -depth * 0.35]}>
        <boxGeometry args={[thick * 1.4, 0.7, depth * 0.5]} />
        <meshStandardMaterial color={color} metalness={0.7} roughness={0.35} />
      </mesh>
    </group>
  );
}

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
        <mesh key={side} position={[side * span * 0.92, 0, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[rad, rad * 1.2, len * 1.4, 8]} />
          <meshStandardMaterial
            color={color}
            metalness={0.85}
            roughness={0.22}
            emissive={color}
            emissiveIntensity={0.25}
          />
        </mesh>
      ))}
    </group>
  );
}

/** Muzzle tip world-positions handed to the weapon system each frame */
export const MUZZLE_LOCAL = new THREE.Vector3();
