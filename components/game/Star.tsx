"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  STAR_VERT,
  STAR_FRAG,
  SUN_GLOW_VERT,
  SUN_GLOW_FRAG,
} from "../../lib/shaders";
import { SUN } from "../../lib/planets";

export default function Star({ timeRef }: { timeRef: React.MutableRefObject<number> }) {
  const glowRef = useRef<THREE.Mesh>(null);

  const starMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: STAR_VERT,
        fragmentShader: STAR_FRAG,
        uniforms: {
          uTime: { value: 0 },
          uHot: { value: new THREE.Color("#fffbe8") },
          uCool: { value: new THREE.Color("#ffb347") },
        },
      }),
    []
  );

  const glowMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: SUN_GLOW_VERT,
        fragmentShader: SUN_GLOW_FRAG,
        uniforms: {
          uColor: { value: new THREE.Color(SUN.coronaColor) },
          uTime: { value: 0 },
        },
        transparent: true,
        side: THREE.BackSide,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    []
  );

  // volumetric-ish corona shells
  const shells = useMemo(
    () => [1.15, 1.45, 1.9] as const,
    []
  );

  useFrame((state) => {
    const t = timeRef.current;
    starMat.uniforms.uTime.value = t;
    glowMat.uniforms.uTime.value = t;
    if (glowRef.current) {
      const s = 1 + Math.sin(t * 0.8) * 0.02;
      glowRef.current.scale.setScalar(s);
    }
    void state;
  });

  return (
    <group>
      <mesh material={starMat}>
        <sphereGeometry args={[SUN.radius, 64, 32]} />
      </mesh>
      <mesh ref={glowRef} material={glowMat}>
        <sphereGeometry args={[SUN.radius * 1.08, 48, 24]} />
      </mesh>
      {shells.map((s, i) => (
        <mesh key={i}>
          <sphereGeometry args={[SUN.radius * s, 32, 16]} />
          <meshBasicMaterial
            color={SUN.coronaColor}
            transparent
            opacity={0.05 - i * 0.013}
            side={THREE.BackSide}
            depthWrite={false}
            blending={THREE.AdditiveBlending}
          />
        </mesh>
      ))}
      {/* lens-flare style halo billboard */}
      <sprite scale={[SUN.radius * 9, SUN.radius * 9, 1]}>
        <spriteMaterial
          color={SUN.coronaColor}
          transparent
          opacity={0.32}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          map={makeGlowTexture()}
        />
      </sprite>
      <sprite scale={[SUN.radius * 3.2, SUN.radius * 3.2, 1]}>
        <spriteMaterial
          color="#fff6dd"
          transparent
          opacity={0.85}
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          map={makeGlowTexture()}
        />
      </sprite>
      {/* lighting from the star */}
      <pointLight intensity={2.6} distance={0} decay={0} color="#fff2d8" />
      <ambientLight intensity={0.09} color="#8ea8c8" />
      <hemisphereLight args={["#24344d", "#05070d", 0.18]} />
    </group>
  );
}

let glowTex: THREE.Texture | null = null;
export function makeGlowTexture(): THREE.Texture {
  if (glowTex) return glowTex;
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.18, "rgba(255,240,210,0.85)");
  g.addColorStop(0.42, "rgba(255,180,80,0.32)");
  g.addColorStop(0.7, "rgba(255,120,40,0.08)");
  g.addColorStop(1, "rgba(255,80,20,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  glowTex = new THREE.CanvasTexture(c);
  glowTex.colorSpace = THREE.SRGBColorSpace;
  return glowTex;
}
