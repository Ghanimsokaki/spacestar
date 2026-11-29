"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Enemy } from "../../lib/types";
import { getHullTextures } from "../../lib/hulltex";

/**
 * Star-Trek-flavored enemy ships:
 *   drone        → tactical probe (sphere + spikes)
 *   raider       → Klingon Bird-of-Prey (wedge + swept wings, green)
 *   interceptor  → Romulan Warbird (twin-hull, teal-green)
 *   destroyer    → Borg Tactical Cube (dark cube, glowing green edges, slow spin)
 *   pirate       → Jem'Hadar bug ship (elongated shell + forward prongs, amber)
 */

const PALETTE: Record<Enemy["kind"], { body: string; glow: string }> = {
  drone: { body: "#3a4552", glow: "#ff5a6e" },
  raider: { body: "#274a2e", glow: "#7dff5e" }, // Klingon green
  interceptor: { body: "#1f4a44", glow: "#5effd0" }, // Romulan teal
  destroyer: { body: "#16241a", glow: "#00ff6a" }, // Borg green
  pirate: { body: "#4d3a1f", glow: "#ffb347" }, // Jem'Hadar amber
};

export default function EnemyShip({
  enemy,
  onRef,
}: {
  enemy: Enemy;
  onRef: (id: string, obj: THREE.Object3D | null) => void;
}) {
  const rootRef = useRef<THREE.Group | null>(null);
  const glowRef = useRef<THREE.Mesh>(null);
  const cubeSpinRef = useRef<THREE.Group>(null);
  const pal = PALETTE[enemy.kind];

  const geo = useMemo(() => {
    switch (enemy.kind) {
      case "drone": {
        // tactical probe — sphere body
        const g = new THREE.SphereGeometry(1.7, 16, 12);
        return g;
      }
      case "interceptor": {
        // Romulan warbird — flattened arrowhead
        const g = new THREE.ConeGeometry(2.1, 8, 4);
        g.rotateX(Math.PI / 2);
        g.rotateY(Math.PI / 4);
        g.scale(1.35, 0.5, 1);
        return g;
      }
      case "destroyer": {
        // Borg cube
        const g = new THREE.BoxGeometry(5, 5, 5);
        return g;
      }
      case "pirate": {
        // Jem'Hadar bug ship — tapered hexagonal shell
        const g = new THREE.CylinderGeometry(0.5, 2.3, 8.5, 6);
        g.rotateX(Math.PI / 2);
        return g;
      }
      default: {
        // Klingon bird-of-prey — forward wedge
        const g = new THREE.CylinderGeometry(0.05, 2.2, 7, 4);
        g.rotateX(Math.PI / 2);
        g.rotateY(Math.PI / 4);
        return g;
      }
    }
  }, [enemy.kind]);

  useFrame((state) => {
    if (!rootRef.current) return;
    const t = state.clock.elapsedTime;
    if (glowRef.current) {
      const m = glowRef.current.material as THREE.MeshBasicMaterial;
      m.opacity = 0.5 + Math.sin(t * 6 + enemy.pos.x) * 0.25;
    }
    // Borg cube: slow constant inner rotation
    if (cubeSpinRef.current) {
      cubeSpinRef.current.rotation.y = t * 0.35;
      cubeSpinRef.current.rotation.x = Math.sin(t * 0.4) * 0.25;
    }
    rootRef.current.visible = !enemy.dead;
  });

  const size =
    enemy.kind === "destroyer" ? 1.15 : enemy.kind === "drone" ? 0.85 : 1;
  const hullTex = getHullTextures();

  const body = (
    <mesh geometry={geo}>
      <meshStandardMaterial
        color={pal.body}
        map={hullTex.albedo}
        roughnessMap={hullTex.rough}
        bumpMap={hullTex.albedo}
        bumpScale={0.22}
        emissiveMap={hullTex.windows}
        emissive={pal.glow}
        emissiveIntensity={enemy.kind === "destroyer" ? 1.4 : 1.1}
        metalness={0.85}
        roughness={1}
        envMapIntensity={1.4}
      />
    </mesh>
  );

  return (
    <group
      ref={(o) => {
        rootRef.current = o as THREE.Group;
        onRef(enemy.id, o);
      }}
      scale={size}
    >
      {enemy.kind === "destroyer" ? (
        /* ---- Borg tactical cube: core + glowing edge lattice, slow spin ---- */
        <group ref={cubeSpinRef}>
          {body}
          {/* edge wireframe */}
          <mesh>
            <boxGeometry args={[5.06, 5.06, 5.06]} />
            <meshBasicMaterial
              color={pal.glow}
              wireframe
              transparent
              opacity={0.85}
            />
          </mesh>
          {/* inner rotating sphere core */}
          <mesh>
            <sphereGeometry args={[1.4, 16, 12]} />
            <meshBasicMaterial
              color={pal.glow}
              transparent
              opacity={0.5}
              blending={THREE.AdditiveBlending}
              depthWrite={false}
            />
          </mesh>
          {/* node lights on faces */}
          {[
            [0, 0, 2.55],
            [0, 0, -2.55],
            [2.55, 0, 0],
            [-2.55, 0, 0],
            [0, 2.55, 0],
            [0, -2.55, 0],
          ].map((p, i) => (
            <mesh key={i} position={p as [number, number, number]}>
              <sphereGeometry args={[0.32, 8, 6]} />
              <meshBasicMaterial color={pal.glow} />
            </mesh>
          ))}
        </group>
      ) : (
        body
      )}

      {/* cockpit slit / sensor */}
      <mesh
        position={[
          0,
          enemy.kind === "drone" ? 0 : 0.6,
          enemy.kind === "destroyer" ? 2.56 : enemy.kind === "pirate" ? 2.6 : 1.6,
        ]}
      >
        <boxGeometry args={[1.2, 0.4, 1.6]} />
        <meshStandardMaterial
          color={pal.glow}
          emissive={pal.glow}
          emissiveIntensity={2.2}
          metalness={0.4}
          roughness={0.2}
        />
      </mesh>

      {/* drone spikes */}
      {enemy.kind === "drone" &&
        [
          [1, 0, 0],
          [-1, 0, 0],
          [0, 1, 0],
          [0, -1, 0],
          [0, 0, 1],
          [0, 0, -1],
        ].map((d, i) => (
          <mesh
            key={i}
            position={[(d[0] * 2.6) as number, (d[1] * 2.6) as number, (d[2] * 2.6) as number]}
            rotation={[
              d[2] !== 0 ? Math.PI / 2 : 0, // Z-axis spikes: tip Y→Z
              0,
              d[0] !== 0 ? Math.PI / 2 : 0, // X-axis spikes: tip Y→X
            ]}
          >
            <cylinderGeometry args={[0.06, 0.14, 2.4, 6]} />
            <meshStandardMaterial
              color="#2a3038"
              metalness={0.9}
              roughness={0.3}
              emissive={pal.glow}
              emissiveIntensity={0.3}
            />
          </mesh>
        ))}

      {/* bird-of-prey swept wings */}
      {enemy.kind === "raider" &&
        [1, -1].map((s) => (
          <mesh
            key={s}
            position={[s * 1.9, -0.35, -0.6]}
            rotation={[0, s * -0.5, s * 0.55]}
          >
            <boxGeometry args={[3.4, 0.16, 2.6]} />
            <meshStandardMaterial
              color={pal.body}
              metalness={0.8}
              roughness={0.35}
              emissive={pal.glow}
              emissiveIntensity={0.12}
            />
          </mesh>
        ))}

      {/* warbird twin hulls */}
      {enemy.kind === "interceptor" &&
        [1, -1].map((s) => (
          <mesh key={s} position={[s * 2.3, 0, -1.4]} rotation={[0, 0, 0]}>
            <boxGeometry args={[1.1, 0.5, 5.5]} />
            <meshStandardMaterial
              color={pal.body}
              metalness={0.8}
              roughness={0.32}
              emissive={pal.glow}
              emissiveIntensity={0.14}
            />
          </mesh>
        ))}

      {/* bug-ship forward prongs */}
      {enemy.kind === "pirate" &&
        [1, -1].map((s) => (
          <mesh key={s} position={[s * 0.9, 0, 3.6]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.12, 0.3, 3.2, 6]} />
            <meshStandardMaterial
              color={pal.body}
              metalness={0.85}
              roughness={0.3}
              emissive={pal.glow}
              emissiveIntensity={0.35}
            />
          </mesh>
        ))}

      {/* wing blasters (skip Borg — they don't shoot from wings) */}
      {enemy.kind !== "drone" && enemy.kind !== "destroyer" &&
        [1, -1].map((s) => (
          <mesh
            key={s}
            position={[s * (enemy.kind === "interceptor" ? 3.4 : 2.4), 0, 0.5]}
            rotation={[Math.PI / 2, 0, 0]}
          >
            <cylinderGeometry args={[0.28, 0.34, 4.4, 6]} />
            <meshStandardMaterial
              color="#171b22"
              metalness={0.9}
              roughness={0.25}
              emissive={pal.glow}
              emissiveIntensity={0.4}
            />
          </mesh>
        ))}

      {/* engine glow */}
      <mesh
        ref={glowRef}
        position={[0, 0, enemy.kind === "destroyer" ? -3.2 : -3.6]}
        rotation={[-Math.PI / 2, 0, 0]}
      >
        <coneGeometry args={[0.9, 2.6, 10, 1, true]} />
        <meshBasicMaterial
          color={pal.glow}
          transparent
          opacity={0.7}
          side={THREE.DoubleSide}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
        />
      </mesh>
      {/* no per-ship pointLight — with 30+ enemies the light count would stall
         the frame. Emissive hull + additive engine glow + bloom carry the look. */}
      {/* faction ring */}
      {enemy.kind !== "destroyer" && (
        <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -1.2, 0]}>
          <torusGeometry args={[2.6, 0.1, 6, 24]} />
          <meshBasicMaterial color={pal.glow} transparent opacity={0.55} />
        </mesh>
      )}
    </group>
  );
}
