"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { Enemy } from "../../lib/types";

/**
 * Enemy ships: menacing silhouettes in hostile red/black.
 * Geometry depends on class (drone / raider / interceptor / destroyer / pirate).
 */

const PALETTE: Record<Enemy["kind"], { body: string; glow: string }> = {
  drone: { body: "#3a4552", glow: "#ff5a6e" },
  raider: { body: "#4d2b2b", glow: "#ff7b3d" },
  interceptor: { body: "#2b2f4d", glow: "#c77dff" },
  destroyer: { body: "#333a42", glow: "#ff3355" },
  pirate: { body: "#221a2e", glow: "#ffd166" },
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
  const pal = PALETTE[enemy.kind];

  const geo = useMemo(() => {
    switch (enemy.kind) {
      case "drone": {
        const g = new THREE.OctahedronGeometry(2.4, 0);
        g.scale(1, 0.6, 1);
        return g;
      }
      case "interceptor": {
        const g = new THREE.ConeGeometry(1.6, 7, 4);
        g.rotateX(Math.PI / 2);
        g.rotateY(Math.PI / 4);
        return g;
      }
      case "destroyer": {
        const g = new THREE.BoxGeometry(4.2, 2.2, 12);
        return g;
      }
      case "pirate": {
        const g = new THREE.CylinderGeometry(0.1, 2.4, 8, 4);
        g.rotateX(Math.PI / 2);
        g.rotateY(Math.PI / 4);
        return g;
      }
      default: {
        // raider: wedge
        const g = new THREE.CylinderGeometry(0.05, 2, 6.5, 4);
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
    // engine flare
    rootRef.current.visible = !enemy.dead;
  });

  const size = enemy.kind === "destroyer" ? 1.6 : enemy.kind === "drone" ? 0.8 : 1;

  return (
    <group
      ref={(o) => {
        rootRef.current = o as THREE.Group;
        onRef(enemy.id, o);
      }}
      scale={size}
    >
      <mesh geometry={geo}>
        <meshStandardMaterial
          color={pal.body}
          metalness={0.85}
          roughness={0.3}
          emissive={pal.glow}
          emissiveIntensity={0.08}
        />
      </mesh>

      {/* cockpit slit */}
      <mesh position={[0, 0.6, enemy.kind === "destroyer" ? 3 : 1.4]}>
        <boxGeometry args={[1.2, 0.4, 1.6]} />
        <meshStandardMaterial
          color={pal.glow}
          emissive={pal.glow}
          emissiveIntensity={2.2}
          metalness={0.4}
          roughness={0.2}
        />
      </mesh>

      {/* wing blasters */}
      {enemy.kind !== "drone" &&
        [1, -1].map((s) => (
          <mesh key={s} position={[s * (enemy.kind === "destroyer" ? 3.2 : 2.2), 0, 0.5]} rotation={[Math.PI / 2, 0, 0]}>
            <cylinderGeometry args={[0.28, 0.34, 4.4, 6]} />
            <meshStandardMaterial color="#171b22" metalness={0.9} roughness={0.25} emissive={pal.glow} emissiveIntensity={0.4} />
          </mesh>
        ))}

      {/* engine glow */}
      <mesh ref={glowRef} position={[0, 0, enemy.kind === "destroyer" ? -6.4 : -3.4]} rotation={[-Math.PI / 2, 0, 0]}>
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
      <pointLight color={pal.glow} intensity={1.1} distance={26} decay={2} position={[0, 0, -4]} />

      {/* faction ring */}
      <mesh rotation={[Math.PI / 2, 0, 0]} position={[0, -1.2, 0]}>
        <torusGeometry args={[2.6, 0.1, 6, 24]} />
        <meshBasicMaterial color={pal.glow} transparent opacity={0.55} />
      </mesh>
    </group>
  );
}
