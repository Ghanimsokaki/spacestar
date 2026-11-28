"use client";

import { useMemo, useRef } from "react";
import { useFrame } from "@react-three/fiber";
import * as THREE from "three";
import {
  PLANET_VERT,
  PLANET_FRAG,
  ATMOS_VERT,
  ATMOS_FRAG,
  RING_VERT,
  RING_FRAG,
} from "../../lib/shaders";
import type { PlanetDef } from "../../lib/types";
import { planetPositionAt } from "../../lib/orbit";

const TYPE_INDEX: Record<string, number> = {
  lava: 0,
  terran: 1,
  desert: 2,
  ice: 3,
  toxic: 4,
  gas: 5,
  barren: 6,
  ocean: 7,
  dwarf: 8,
};

interface Props {
  def: PlanetDef;
  timeRef: React.MutableRefObject<number>;
}

export default function Planet({ def, timeRef }: Props) {
  const groupRef = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Mesh>(null);

  const planetMat = useMemo(() => {
    return new THREE.ShaderMaterial({
      vertexShader: PLANET_VERT,
      fragmentShader: PLANET_FRAG,
      uniforms: {
        uDeep: { value: new THREE.Color(def.colors.deep) },
        uMid: { value: new THREE.Color(def.colors.mid) },
        uHigh: { value: new THREE.Color(def.colors.high) },
        uSeed: { value: def.seed * 0.618 },
        uType: { value: TYPE_INDEX[def.type] ?? 6 },
        uTime: { value: 0 },
        uSunPos: { value: new THREE.Vector3(0, 0, 0) },
        uRadius: { value: def.radius },
      },
    });
  }, [def]);

  const atmoMat = useMemo(() => {
    if (def.atmosphere <= 0.02) return null;
    return new THREE.ShaderMaterial({
      vertexShader: ATMOS_VERT,
      fragmentShader: ATMOS_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(def.colors.atmo) },
        uStrength: { value: def.atmosphere },
        uSunPos: { value: new THREE.Vector3(0, 0, 0) },
      },
      transparent: true,
      side: THREE.BackSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
  }, [def]);

  const ringMat = useMemo(() => {
    if (!def.rings) return null;
    return new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: RING_FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(def.rings.color) },
        uOpacity: { value: def.rings.opacity },
        uSeed: { value: def.seed },
      },
      transparent: true,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
  }, [def]);

  const cloudMat = useMemo(() => {
    if (!def.clouds) return null;
    return new THREE.ShaderMaterial({
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main(){
          vLocal = position;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp float;
        uniform float uTime;
        uniform float uSeed;
        varying vec3 vLocal;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        float hash13(vec3 p){
          p = fract(p * 0.1031);
          p += dot(p, p.zyx + 31.32);
          return fract((p.x + p.y) * p.z);
        }
        float vnoise(vec3 p){
          vec3 i = floor(p); vec3 f = fract(p);
          f = f*f*(3.0-2.0*f);
          return mix(
            mix(mix(hash13(i), hash13(i+vec3(1,0,0)), f.x),
                mix(hash13(i+vec3(0,1,0)), hash13(i+vec3(1,1,0)), f.x), f.y),
            mix(mix(hash13(i+vec3(0,0,1)), hash13(i+vec3(1,0,1)), f.x),
                mix(hash13(i+vec3(0,1,1)), hash13(i+vec3(1,1,1)), f.x), f.y),
            f.z);
        }
        float fbm(vec3 p){
          float v=0.0; float a=0.5;
          for(int i=0;i<5;i++){ v+=a*vnoise(p); p=p*2.03+11.1; a*=0.5; }
          return v;
        }
        void main(){
          vec3 p = normalize(vLocal);
          float c = fbm(p * 3.2 + vec3(uSeed) + vec3(uTime * 0.01, 0.0, 0.0));
          float c2 = fbm(p * 7.0 - uTime * 0.008);
          float a = smoothstep(0.5, 0.72, c * 0.7 + c2 * 0.3);
          vec3 N = normalize(vWorldNormal);
          vec3 V = normalize(cameraPosition - vWorldPos);
          vec3 L = normalize(-vWorldPos); // star at origin
          float ndl = max(dot(N, L), 0.0);
          float rim = 1.0 - abs(dot(N, V));
          vec3 col = mix(vec3(1.0), vec3(0.75,0.85,1.0), rim);
          gl_FragColor = vec4(col * (0.18 + 0.95 * ndl), a * 0.82);
          #include <colorspace_fragment>
        }
      `,
      uniforms: { uTime: { value: 0 }, uSeed: { value: def.seed } },
      transparent: true,
      depthWrite: false,
    });
  }, [def]);

  const rings = useMemo(() => {
    if (!def.rings) return null;
    const geo = new THREE.RingGeometry(def.rings.inner, def.rings.outer, 96, 1);
    // remap uv.x to 0..1 radially
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    const inner = def.rings.inner;
    const outer = def.rings.outer;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const r = Math.sqrt(x * x + y * y);
      uv.setXY(i, (r - inner) / (outer - inner), 0.5);
    }
    return geo;
  }, [def]);

  const moons = def.moons ?? [];

  useFrame(() => {
    const t = timeRef.current;
    planetPositionAt(def, t, groupRef.current!.position);
    planetMat.uniforms.uTime.value = t;
    if (cloudMat) cloudMat.uniforms.uTime.value = t;
    if (meshRef.current) {
      meshRef.current.rotation.y = t * def.rotationSpeed * 3;
      meshRef.current.rotation.z = def.tilt;
    }
  });

  const seg = def.radius > 50 ? 96 : 72;

  return (
    <group ref={groupRef}>
      <mesh ref={meshRef} material={planetMat} receiveShadow={false}>
        <sphereGeometry args={[def.radius, seg, seg / 2]} />
      </mesh>
      {atmoMat && (
        <mesh material={atmoMat}>
          <sphereGeometry args={[def.radius * 1.045, 48, 24]} />
        </mesh>
      )}
      {cloudMat && (
        <mesh material={cloudMat} ref={(m) => { if (m) (m as any)._spin = true; }}>
          <sphereGeometry args={[def.radius * 1.018, 64, 32]} />
        </mesh>
      )}
      {ringMat && rings && (
        <mesh material={ringMat} geometry={rings} rotation={[-Math.PI / 2 + 0.35, 0, def.tilt]}>
        </mesh>
      )}
      {moons.map((m, i) => (
        <Moon key={i} def={def} moon={m} index={i} timeRef={timeRef} />
      ))}
      {/* nav beacon pulse */}
      <mesh>
        <sphereGeometry args={[def.radius * 1.09, 12, 8]} />
        <meshBasicMaterial color={def.colors.atmo} transparent opacity={0.045} />
      </mesh>
    </group>
  );
}

function Moon({
  def,
  moon,
  index,
  timeRef,
}: {
  def: PlanetDef;
  moon: { radius: number; orbit: number; speed: number; color: string };
  index: number;
  timeRef: React.MutableRefObject<number>;
}) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame(() => {
    const t = timeRef.current * moon.speed + index * 2.4 + def.seed;
    ref.current!.position.set(
      Math.cos(t) * moon.orbit,
      Math.sin(t * 0.6) * moon.orbit * 0.12,
      Math.sin(t) * moon.orbit
    );
    ref.current!.rotation.y = t;
  });
  return (
    <mesh ref={ref}>
      <sphereGeometry args={[moon.radius, 24, 16]} />
      <meshStandardMaterial color={moon.color} roughness={0.95} metalness={0.05} />
    </mesh>
  );
}
