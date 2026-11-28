"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { PlanetDef } from "../../lib/types";
import { outpostPositionAt } from "../../lib/orbit";
import { useGame } from "../../lib/store";

/**
 * Orbital outpost — a rotating station near a planet.
 * Claimable; when claimed it flies your colors and serves as your respawn base.
 */
export default function Outpost({
  def,
  timeRef,
  onRef,
}: {
  def: PlanetDef;
  timeRef: React.MutableRefObject<number>;
  onRef: (id: string, pos: THREE.Vector3, radius: number) => void;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const spinRef = useRef<THREE.Group>(null);
  const beaconRef = useRef<THREE.Mesh>(null);
  const outposts = useGame((s) => s.outposts);
  const data = def.outpost ? outposts[def.outpost.id] : undefined;
  const mine = data?.claimedBy === "me";
  const claimed = !!data?.claimedBy;

  const accent = mine ? "#5dffa8" : claimed ? "#ffb347" : "#4de3ff";

  const pos = useMemo(() => new THREE.Vector3(), []);

  useFrame((state) => {
    if (!groupRef.current || !def.outpost) return;
    const t = timeRef.current;
    outpostPositionAt(def, t, groupRef.current.position);
    pos.copy(groupRef.current.position);
    onRef(def.outpost.id, pos, 30);
    if (spinRef.current) spinRef.current.rotation.y = t * 0.25;
    if (beaconRef.current) {
      const m = beaconRef.current.material as THREE.MeshBasicMaterial;
      m.opacity = 0.4 + Math.sin(state.clock.elapsedTime * 3.2) * 0.3;
      const s = 1 + Math.sin(state.clock.elapsedTime * 3.2) * 0.12;
      beaconRef.current.scale.setScalar(s);
    }
  });

  if (!def.outpost) return null;
  const tier = def.outpost.tier;

  return (
    <group ref={groupRef}>
      <group ref={spinRef}>
        {/* central habitat ring */}
        <mesh>
          <torusGeometry args={[10, 1.6, 10, 40]} />
          <meshStandardMaterial color="#556070" metalness={0.8} roughness={0.3} />
        </mesh>
        {/* spokes */}
        {[0, 1, 2, 3].map((i) => (
          <mesh key={i} rotation={[0, 0, (i * Math.PI) / 2]} position={[0, 0, 0]}>
            <boxGeometry args={[10, 0.9, 0.9]} />
            <meshStandardMaterial color="#3d4652" metalness={0.85} roughness={0.3} />
          </mesh>
        ))}
        {/* core tower */}
        <mesh>
          <cylinderGeometry args={[2.4, 3, 8, 8]} />
          <meshStandardMaterial color="#6a7686" metalness={0.85} roughness={0.25} />
        </mesh>
        {/* solar arrays */}
        {[1, -1].map((s) => (
          <mesh key={s} position={[s * 14, 0, 0]} rotation={[0, 0, 0.12 * s]}>
            <boxGeometry args={[9, 0.2, 5]} />
            <meshStandardMaterial
              color="#12305a"
              metalness={0.6}
              roughness={0.2}
              emissive="#0a2040"
              emissiveIntensity={0.5}
            />
          </mesh>
        ))}
        {/* docking arms */}
        <mesh position={[0, 5, 0]}>
          <cylinderGeometry args={[1.2, 1.6, 4, 6]} />
          <meshStandardMaterial color="#48525f" metalness={0.8} roughness={0.35} />
        </mesh>
        {/* accent lights ring */}
        <mesh>
          <torusGeometry args={[10.2, 0.22, 6, 48]} />
          <meshBasicMaterial color={accent} transparent opacity={0.9} />
        </mesh>
        {/* tier pips */}
        {Array.from({ length: tier }).map((_, i) => (
          <mesh key={i} position={[-6 + i * 1.6, 6.2, 0]}>
            <sphereGeometry args={[0.34, 8, 6]} />
            <meshBasicMaterial color={accent} />
          </mesh>
        ))}
      </group>

      {/* beacon sphere — interaction marker */}
      <mesh ref={beaconRef} position={[0, 9, 0]}>
        <sphereGeometry args={[1.6, 16, 12]} />
        <meshBasicMaterial color={accent} transparent opacity={0.6} />
      </mesh>
      <pointLight color={accent} intensity={2.2} distance={70} decay={2} position={[0, 6, 0]} />

      {/* claim flag pole */}
      <mesh position={[0, 12, 0]}>
        <cylinderGeometry args={[0.12, 0.12, 6, 6]} />
        <meshStandardMaterial color="#8a97a8" metalness={0.7} roughness={0.4} />
      </mesh>
      <mesh position={[claimed ? 1.8 : 0, claimed ? 14.2 : 13.4, 0]}>
        <boxGeometry args={claimed ? [3.2, 1.8, 0.1] : [0.1, 0.1, 0.1]} />
        <meshBasicMaterial color={accent} />
      </mesh>

      {/* pad glow below */}
      <mesh position={[0, -11, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <ringGeometry args={[4, 12, 32]} />
        <meshBasicMaterial color={accent} transparent opacity={0.22} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}
