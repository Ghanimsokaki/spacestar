"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import type { PlanetDef } from "../../lib/types";
import { chestPositionsAt } from "../../lib/orbit";
import { useGame } from "../../lib/store";

export interface ChestInstance {
  id: string;
  pos: THREE.Vector3;
  planetId: string;
  index: number;
}

export const CHESTS_PER_PLANET = 3;

/**
 * Salvage chests drifting near each planet. Opening one yields a random
 * part or a pile of credits. Shared across the session via world store.
 */
export default function Chests({
  defs,
  timeRef,
  onChests,
}: {
  defs: PlanetDef[];
  timeRef: React.MutableRefObject<number>;
  onChests: (list: ChestInstance[]) => void;
}) {
  const opened = useGame((s) => s.chestsOpened);
  // local session tracking of which chests are opened
  const openedSetRef = useRef<Set<number>>(new Set());

  // pre-build slot geometry per planet
  const slots = useMemo(() => {
    const arr: { planet: PlanetDef; index: number; offsetSeed: number }[] = [];
    defs.forEach((d, pi) => {
      for (let i = 0; i < CHESTS_PER_PLANET; i++) {
        arr.push({ planet: d, index: i, offsetSeed: pi * 10 + i });
      }
    });
    return arr;
  }, [defs]);

  const groupRefs = useRef<(THREE.Group | null)[]>([]);
  const tempVecs = useMemo(
    () => slots.map(() => new THREE.Vector3()),
    [slots]
  );
  // one reusable position buffer per planet (no per-frame allocation)
  const planetVecs = useMemo(() => {
    const m = new Map<string, THREE.Vector3[]>();
    defs.forEach((d) => {
      m.set(
        d.id,
        Array.from({ length: CHESTS_PER_PLANET }, () => new THREE.Vector3())
      );
    });
    return m;
  }, [defs]);
  const registry = useRef<ChestInstance[]>(
    slots.map((s, i) => ({
      id: `chest_${s.planet.id}_${s.index}`,
      pos: tempVecs[i],
      planetId: s.planet.id,
      index: s.index,
    }))
  );

  useFrame(() => {
    const t = timeRef.current;
    for (const d of defs) {
      const arr = planetVecs.get(d.id)!;
      chestPositionsAt(d, t, arr);
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i];
        if (s.planet.id !== d.id) continue;
        const g = groupRefs.current[i];
        if (g) {
          g.position.copy(arr[s.index]);
          g.rotation.y = t * 0.8 + s.index;
          g.position.y += Math.sin(t * 1.4 + i) * 1.6;
        }
        tempVecs[i].copy(arr[s.index]);
      }
    }
    onChests(registry.current);
  });

  return (
    <group>
      {slots.map((s, i) => (
        <group
          key={s.planet.id + "_" + s.index}
          ref={(o) => {
            groupRefs.current[i] = o;
          }}
        >
          <ChestMesh
            index={i}
            tier={s.planet.outpost?.tier ?? 1}
            chestId={`chest_${s.planet.id}_${s.index}`}
          />
        </group>
      ))}
    </group>
  );
}

function ChestMesh({
  index,
  tier,
  chestId,
}: {
  index: number;
  tier: number;
  chestId: string;
}) {
  const glowRef = useRef<THREE.Mesh>(null);
  const opened = useGame(
    (s) => s.openedChestIds.includes(chestId)
  );
  useFrame((state) => {
    if (glowRef.current) {
      const m = glowRef.current.material as THREE.MeshBasicMaterial;
      if (opened) {
        m.opacity = 0.04;
      } else {
        m.opacity = 0.35 + Math.sin(state.clock.elapsedTime * 3 + index) * 0.2;
      }
    }
  });
  const hue = ["#ffd166", "#4de3ff", "#c77dff", "#5dffa8", "#ff7b3d"][tier % 5];
  const dim = opened ? 0.35 : 1;
  return (
    <group>
      {/* crate body — lid pops when looted */}
      <mesh>
        <boxGeometry args={[3, 3, 3]} />
        <meshStandardMaterial
          color={opened ? "#1a1f26" : "#2f3a48"}
          metalness={0.8}
          roughness={0.35}
        />
      </mesh>
      {/* energy latch */}
      <mesh position={[0, opened ? 2.6 : 1.55, 0]} rotation={[opened ? 0.5 : 0, 0, 0]}>
        <boxGeometry args={[3.1, 0.2, 0.5]} />
        <meshBasicMaterial color={hue} transparent opacity={dim} />
      </mesh>
      <mesh position={[0, 0, 1.55]}>
        <boxGeometry args={[1.6, 1.6, 0.12]} />
        <meshStandardMaterial
          color={hue}
          emissive={hue}
          emissiveIntensity={opened ? 0.1 : 1.4}
          metalness={0.4}
          roughness={0.3}
        />
      </mesh>
      {!opened && (
        <mesh ref={glowRef}>
          <sphereGeometry args={[2.6, 16, 12]} />
          <meshBasicMaterial
            color={hue}
            transparent
            opacity={0.3}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      )}
      {!opened && <pointLight color={hue} intensity={1.6} distance={40} decay={2} />}
      {/* rarity float — vanishes once looted */}
      {!opened && (
        <mesh position={[0, 3.4, 0]} rotation={[0, 0, Math.PI / 4]}>
          <octahedronGeometry args={[0.6, 0]} />
          <meshBasicMaterial color={hue} />
        </mesh>
      )}
      {opened && (
        <mesh position={[0, 1.7, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <ringGeometry args={[0.7, 1, 16]} />
          <meshBasicMaterial color="#66707c" transparent opacity={0.7} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  );
}
