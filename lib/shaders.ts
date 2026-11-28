/**
 * Custom GLSL for procedural planets, atmospheres, rings and the star.
 * All planet surfaces are fully procedural (no textures) — fbm value noise
 * with lighting computed against the star at the origin.
 */

export const NOISE_GLSL = /* glsl */ `
  float hash13(vec3 p){
    p = fract(p * 0.1031);
    p += dot(p, p.zyx + 31.32);
    return fract((p.x + p.y) * p.z);
  }
  float vnoise(vec3 p){
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n000 = hash13(i + vec3(0,0,0));
    float n100 = hash13(i + vec3(1,0,0));
    float n010 = hash13(i + vec3(0,1,0));
    float n110 = hash13(i + vec3(1,1,0));
    float n001 = hash13(i + vec3(0,0,1));
    float n101 = hash13(i + vec3(1,0,1));
    float n011 = hash13(i + vec3(0,1,1));
    float n111 = hash13(i + vec3(1,1,1));
    return mix(
      mix(mix(n000,n100,f.x), mix(n010,n110,f.x), f.y),
      mix(mix(n001,n101,f.x), mix(n011,n111,f.x), f.y),
      f.z
    );
  }
  float fbm(vec3 p){
    float v = 0.0;
    float a = 0.5;
    for(int i = 0; i < 6; i++){
      v += a * vnoise(p);
      p = p * 2.02 + vec3(11.7, 5.3, 7.1);
      a *= 0.5;
    }
    return v;
  }
  float ridged(vec3 p){
    float v = 0.0;
    float a = 0.5;
    for(int i = 0; i < 5; i++){
      v += a * (1.0 - abs(vnoise(p) * 2.0 - 1.0));
      p = p * 2.1 + 3.7;
      a *= 0.5;
    }
    return v;
  }
`;

export const PLANET_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vPos;
  varying vec3 vWorldPos;
  void main(){
    // WORLD-space normal: fragment lighting compares against the star at origin
    vNormal = normalize(mat3(modelMatrix) * normal);
    vPos = position;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const PLANET_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uDeep;
  uniform vec3 uMid;
  uniform vec3 uHigh;
  uniform float uSeed;
  uniform float uType;      // 0 lava,1 terran,2 desert,3 ice,4 toxic,5 gas,6 barren,7 ocean,8 dwarf
  uniform float uTime;
  uniform vec3 uSunPos;
  uniform float uRadius;
  varying vec3 vNormal;
  varying vec3 vPos;
  varying vec3 vWorldPos;

  ${NOISE_GLSL}

  void main(){
    vec3 p = normalize(vPos);
    vec3 sp = p * 2.4 + vec3(uSeed * 7.31);
    float n = fbm(sp);
    float r = ridged(sp * 1.7 + 4.2);
    vec3 col;
    float spec = 0.0;

    if (uType < 0.5) {
      // LAVA: dark crust with glowing cracks
      float crust = smoothstep(0.35, 0.75, n);
      float cracks = 1.0 - smoothstep(0.0, 0.16, abs(r - 0.62));
      float hot = cracks * (0.6 + 0.4 * vnoise(sp * 3.0 + uTime * 0.25));
      col = mix(uDeep, uMid, crust);
      col = mix(col, uHigh * (1.4 + sin(uTime * 2.0 + n * 9.0) * 0.35), clamp(hot, 0.0, 1.0));
    } else if (uType < 1.5) {
      // TERRAN: oceans + continents + ice caps + deserts
      float h = n + 0.25 * r - 0.12;
      float lat = abs(p.y);
      float ocean = smoothstep(0.5, 0.47, h);
      vec3 land = mix(vec3(0.10,0.32,0.12), uMid, smoothstep(0.5, 0.72, h));
      land = mix(land, uHigh, smoothstep(0.68, 0.85, h) * 0.7);
      land = mix(land, vec3(0.72,0.62,0.38), smoothstep(0.30, 0.18, lat) * smoothstep(0.55, 0.62, h));
      vec3 oceanCol = mix(uDeep, vec3(0.05,0.25,0.45), smoothstep(0.3, 0.5, h));
      col = mix(oceanCol, land, 1.0 - ocean);
      spec = ocean;
      float ice = smoothstep(0.82, 0.92, lat + n * 0.06);
      col = mix(col, vec3(0.92,0.96,1.0), ice);
    } else if (uType < 2.5) {
      // DESERT: dunes + plateaus
      float dunes = sin((p.x + p.z) * 40.0 + n * 8.0) * 0.5 + 0.5;
      float h = n * 0.8 + dunes * 0.2 + r * 0.2;
      col = mix(uDeep, uMid, smoothstep(0.2, 0.55, h));
      col = mix(col, uHigh, smoothstep(0.55, 0.85, h));
      col *= 0.9 + dunes * 0.18;
    } else if (uType < 3.5) {
      // ICE: fractured shelves
      float shelf = smoothstep(0.4, 0.6, n);
      float crack = 1.0 - smoothstep(0.0, 0.1, abs(r - 0.55));
      col = mix(uMid, uHigh, shelf);
      col = mix(col, uDeep, crack * 0.65);
      col += vec3(0.05,0.1,0.15) * smoothstep(0.6,0.9, n);
    } else if (uType < 4.5) {
      // TOXIC: swirling acid
      float swirl = fbm(sp * 1.6 + vec3(0.0, uTime * 0.03, 0.0));
      col = mix(uDeep, uMid, smoothstep(0.25, 0.6, swirl));
      col = mix(col, uHigh, smoothstep(0.62, 0.85, swirl) * 0.8);
      col += vec3(0.06,0.14,0.0) * smoothstep(0.7,0.95, n);
    } else if (uType < 5.5) {
      // GAS GIANT: banded + storm spot
      float bands = sin(p.y * 26.0 + fbm(sp * 1.4) * 4.0) * 0.5 + 0.5;
      float warp = fbm(vec3(p.x * 3.0, p.y * 9.0, p.z * 3.0) + uSeed);
      float b2 = smoothstep(0.3, 0.7, mix(bands, warp, 0.45));
      col = mix(uDeep, uHigh, b2);
      // great spot
      vec3 spotDir = normalize(vec3(0.6, -0.28, 0.72));
      float spot = smoothstep(0.955, 0.99, dot(p, spotDir));
      col = mix(col, vec3(0.85, 0.32, 0.16), spot);
      col = mix(col, uMid, 0.25 * fbm(sp * 4.0));
    } else if (uType < 6.5) {
      // BARREN: heavy cratering
      float craters = ridged(sp * 3.0);
      float h = n * 0.6 + craters * 0.4;
      col = mix(uDeep, uMid, smoothstep(0.2, 0.6, h));
      col = mix(col, uHigh, smoothstep(0.65, 0.9, h) * 0.5);
      col *= 0.75 + 0.35 * craters;
    } else if (uType < 7.5) {
      // OCEAN: mostly water with archipelagos
      float h = n + 0.2 * r;
      float ocean = smoothstep(0.56, 0.52, h);
      vec3 land = mix(vec3(0.14,0.36,0.16), uHigh, smoothstep(0.6,0.8,h));
      col = mix(uDeep, vec3(0.04,0.3,0.5), 1.0 - ocean);
      col = mix(col, land, 1.0 - ocean);
      spec = ocean;
      float lat = abs(p.y);
      col = mix(col, vec3(0.9,0.95,1.0), smoothstep(0.86, 0.95, lat));
    } else {
      // DWARF: grey rubble
      col = mix(uDeep, uHigh, n * 0.9);
      col *= 0.7 + 0.4 * ridged(sp * 2.2);
    }

    // ---- lighting: star at origin ----
    vec3 N = normalize(vNormal);
    vec3 L = normalize(uSunPos - vWorldPos);
    float ndl = dot(N, L);
    // planetshine / ambient so night side isn't pure black
    float day = smoothstep(-0.18, 0.35, ndl);
    vec3 lit = col * (0.06 + 0.98 * day);

    // specular on liquids
    if (spec > 0.01) {
      vec3 V = normalize(cameraPosition - vWorldPos);
      vec3 H = normalize(L + V);
      float s = pow(max(dot(N, H), 0.0), 60.0) * spec * day;
      lit += vec3(1.0, 0.95, 0.85) * s * 0.9;
    }

    // subtle rim
    vec3 V2 = normalize(cameraPosition - vWorldPos);
    float rim = pow(1.0 - max(dot(N, V2), 0.0), 3.0);
    lit += uHigh * rim * 0.10 * day;

    gl_FragColor = vec4(lit, 1.0);
    #include <colorspace_fragment>
  }
`;

export const ATMOS_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main(){
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const ATMOS_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uStrength;
  uniform vec3 uSunPos;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main(){
    vec3 N = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunPos - vWorldPos);
    float fres = pow(1.0 - max(dot(N, V), 0.0), 2.6);
    float day = smoothstep(-0.4, 0.5, dot(N, L));
    float halo = fres * uStrength * (0.15 + 0.85 * day);
    gl_FragColor = vec4(uColor * halo * 1.6, halo);
    #include <colorspace_fragment>
  }
`;

export const RING_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  void main(){
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const RING_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uSeed;
  varying vec2 vUv;
  varying vec3 vWorldPos;
  ${NOISE_GLSL}
  void main(){
    float r = vUv.x;
    float bands = fbm(vec3(r * 30.0, uSeed, 0.0));
    float gap = smoothstep(0.42, 0.47, r) * (1.0 - smoothstep(0.55, 0.6, r));
    float a = (0.35 + 0.65 * bands) * uOpacity * (1.0 - gap * 0.85);
    a *= smoothstep(0.0, 0.08, r) * smoothstep(1.0, 0.9, r);
    gl_FragColor = vec4(uColor * (0.6 + bands * 0.7), a);
    #include <colorspace_fragment>
  }
`;

export const STAR_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vPos;
  void main(){
    vNormal = normalize(normalMatrix * normal);
    vPos = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const STAR_FRAG = /* glsl */ `
  precision highp float;
  uniform float uTime;
  uniform vec3 uHot;
  uniform vec3 uCool;
  varying vec3 vNormal;
  varying vec3 vPos;
  ${NOISE_GLSL}
  void main(){
    vec3 p = normalize(vPos);
    float granule = fbm(p * 6.0 + uTime * 0.05);
    float cells = fbm(p * 14.0 - uTime * 0.03);
    vec3 col = mix(uCool, uHot, smoothstep(0.25, 0.8, granule));
    col += vec3(1.0, 0.75, 0.4) * pow(cells, 3.0) * 0.5;
    // limb darkening
    float limb = pow(max(vNormal.z, 0.0), 0.35);
    col *= 0.55 + 0.75 * limb;
    gl_FragColor = vec4(col * 2.2, 1.0);
    #include <colorspace_fragment>
  }
`;

export const SUN_GLOW_VERT = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main(){
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SUN_GLOW_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uTime;
  varying vec3 vNormal;
  varying vec3 vWorldPos;
  void main(){
    vec3 N = normalize(vNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fres = pow(1.0 - abs(dot(N, V)), 1.8);
    float pulse = 0.92 + 0.08 * sin(uTime * 1.7);
    float a = fres * pulse;
    gl_FragColor = vec4(uColor * a * 1.8, a * 0.9);
    #include <colorspace_fragment>
  }
`;

export const TRAIL_VERT = /* glsl */ `
  varying vec2 vUv;
  void main(){
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const TRAIL_FRAG = /* glsl */ `
  precision highp float;
  uniform vec3 uColor;
  uniform float uIntensity;
  varying vec2 vUv;
  void main(){
    float core = 1.0 - abs(vUv.y - 0.5) * 2.0;
    float fade = 1.0 - vUv.x;
    float a = pow(core, 2.0) * fade * uIntensity;
    gl_FragColor = vec4(uColor * a * 2.0, a);
    #include <colorspace_fragment>
  }
`;
