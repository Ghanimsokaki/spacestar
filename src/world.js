import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { mulberry32 } from './noise.js';

export const SUN_DIR = new THREE.Vector3(1, 0.32, 0.45).normalize();
export const PLANET_POS = new THREE.Vector3(-7500, -6200, -13000);
export const PLANET_RADIUS = 6200;

// Ashima Arts 3D simplex noise (MIT)
export const GLSL_NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+1.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0);const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy));vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz);vec3 l=1.0-g;vec3 i1=min(g.xyz,l.zxy);vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx;vec3 x2=x0-i2+C.yyy;vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857;vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z);vec4 x_=floor(j*ns.z);vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy;vec4 y=y_*ns.x+ns.yyyy;vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy);vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0;vec4 s1=floor(b1)*2.0+1.0;vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy;vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x);vec3 p1=vec3(a0.zw,h.y);vec3 p2=vec3(a1.xy,h.z);vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x;p1*=norm.y;p2*=norm.z;p3*=norm.w;
  vec4 m=max(0.6-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0);m=m*m;
  return 42.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm(vec3 p, int oct){
  float a=0.5, s=0.0;
  for(int i=0;i<8;i++){ if(i>=oct) break; s+=a*snoise(p); p*=2.03; a*=0.5; }
  return s;
}
// direction for a SphereGeometry / equirect uv
vec3 uvDir(vec2 uv){
  float phi = uv.x * 6.28318530718;
  float theta = (1.0 - uv.y) * 3.14159265359;
  return vec3(-cos(phi)*sin(theta), cos(theta), sin(phi)*sin(theta));
}
`;

const QUAD_VS = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// Render a fragment shader once into a texture (GPU bake, done at load time).
function bake(renderer, w, h, fragmentShader, { srgb = false } = {}) {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.UnsignedByteType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    magFilter: THREE.LinearFilter,
    wrapS: THREE.RepeatWrapping,
    wrapT: THREE.ClampToEdgeWrapping,
  });
  rt.texture.anisotropy = 8;
  if (srgb) rt.texture.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.ShaderMaterial({ vertexShader: QUAD_VS, fragmentShader, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const sc = new THREE.Scene();
  sc.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prev = renderer.getRenderTarget();
  renderer.setRenderTarget(rt);
  renderer.render(sc, cam);
  renderer.setRenderTarget(prev);
  mat.dispose(); quad.geometry.dispose();
  return rt.texture;
}

function createPlanet(scene, renderer) {
  const group = new THREE.Group();
  group.position.copy(PLANET_POS);
  scene.add(group);

  // surface: rgb albedo, a = ocean specular mask
  const surfaceTex = bake(renderer, 2048, 1024, /* glsl */ `
    varying vec2 vUv;
    ${GLSL_NOISE}
    void main(){
      vec3 p = uvDir(vUv);
      float h = fbm(p*2.2 + vec3(3.1,1.7,0.4), 7);
      float detail = fbm(p*18.0, 4)*0.5+0.5;
      float lat = abs(p.y);
      float sea = 0.04;
      vec3 col; float spec = 0.0;
      if(h > sea){
        float e = clamp((h-sea)/0.45,0.0,1.0);
        float moist = fbm(p*4.0+vec3(9.0),4)*0.5+0.5;
        vec3 forest = vec3(0.07,0.13,0.05), grass = vec3(0.18,0.22,0.09), desert = vec3(0.52,0.40,0.24), rock = vec3(0.30,0.27,0.24);
        col = mix(desert, mix(grass, forest, moist), smoothstep(0.35,0.6,moist + (1.0-lat)*0.1));
        col = mix(col, rock, smoothstep(0.35,0.8,e));
        col *= 0.75 + 0.5*detail;
        col = mix(col, vec3(0.92,0.95,1.0), smoothstep(0.72,0.8,lat + e*0.15 + detail*0.05));
      } else {
        float depth = clamp((sea-h)/0.4,0.0,1.0);
        col = mix(vec3(0.03,0.16,0.24), vec3(0.008,0.03,0.09), depth);
        float ice = smoothstep(0.8,0.86,lat + detail*0.05);
        col = mix(col, vec3(0.85,0.9,0.97), ice);
        spec = 1.0 - ice;
      }
      gl_FragColor = vec4(sqrt(col), spec); // stored with sqrt for precision in 8 bit
    }`);

  // r = clouds, g = city lights
  const cloudTex = bake(renderer, 2048, 1024, /* glsl */ `
    varying vec2 vUv;
    ${GLSL_NOISE}
    void main(){
      vec3 p = uvDir(vUv);
      float lat = abs(p.y);
      float c = fbm(p*3.0 + fbm(p*6.0,3)*0.6, 6);
      float detail = fbm(p*18.0, 3)*0.5+0.5;
      float clouds = smoothstep(0.02, 0.55, c) * 0.92 + smoothstep(0.65,0.95,lat)*0.15*detail;
      float h = fbm(p*2.2 + vec3(3.1,1.7,0.4), 7);
      float cities = 0.0;
      if(h > 0.06){
        cities = smoothstep(0.55, 0.85, snoise(p*60.0)*0.5+0.5) * smoothstep(0.3,0.7, fbm(p*8.0,3)*0.5+0.5);
        cities *= (1.0 - smoothstep(0.6,0.75,lat));
      }
      gl_FragColor = vec4(clamp(clouds,0.0,1.0), cities, 0.0, 1.0);
    }`);

  const uniforms = {
    uSunDir: { value: SUN_DIR.clone() },
    uTime: { value: 0 },
    uSurface: { value: surfaceTex },
    uClouds: { value: cloudTex },
  };

  const planetMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vWorldN; varying vec3 vWorldPos;
      void main(){
        vUv = uv;
        vWorldN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position,1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir; uniform float uTime; uniform sampler2D uSurface; uniform sampler2D uClouds;
      varying vec2 vUv; varying vec3 vWorldN; varying vec3 vWorldPos;
      void main(){
        vec4 s = texture2D(uSurface, vUv);
        vec3 col = s.rgb * s.rgb;
        float spec = s.a;
        vec2 cuv = vec2(vUv.x + uTime*0.0008, vUv.y);
        vec4 c = texture2D(uClouds, cuv);
        float clouds = c.r;
        float cities = texture2D(uClouds, vUv).g;
        vec3 N = normalize(vWorldN);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float ndl = dot(N,L);
        float day = smoothstep(-0.12, 0.25, ndl);
        float diff = max(ndl, 0.0);
        vec3 lit = col * (diff*0.95 + 0.002);
        vec3 H = normalize(L+V);
        lit += vec3(1.0,0.9,0.75) * pow(max(dot(N,H),0.0), 90.0) * spec * (1.0-clouds) * 2.5 * day;
        lit = mix(lit, vec3(0.92,0.94,0.97) * (diff*0.85 + 0.003), clouds);
        lit += vec3(1.0,0.62,0.28) * cities * (1.0-day) * (1.0-clouds*0.8) * 0.9;
        float fres = pow(1.0 - max(dot(N,V),0.0), 3.0);
        vec3 atmo = vec3(0.28,0.55,1.0);
        float sunset = smoothstep(-0.2,0.1,ndl) * (1.0-smoothstep(0.1,0.4,ndl));
        atmo = mix(atmo, vec3(1.0,0.45,0.2), sunset*0.7);
        lit += atmo * fres * smoothstep(-0.25, 0.4, ndl) * 0.9;
        lit += atmo * 0.05 * day;
        gl_FragColor = vec4(lit, 1.0);
      }`,
  });
  const planet = new THREE.Mesh(new THREE.SphereGeometry(PLANET_RADIUS, 128, 96), planetMat);
  planet.rotation.z = 0.35;
  group.add(planet);

  const atmoMat = new THREE.ShaderMaterial({
    uniforms: { uSunDir: uniforms.uSunDir },
    vertexShader: /* glsl */ `
      varying vec3 vN; varying vec3 vWorldPos;
      void main(){
        vN = normalize(mat3(modelMatrix)*normal);
        vec4 wp = modelMatrix*vec4(position,1.0); vWorldPos = wp.xyz;
        gl_Position = projectionMatrix*viewMatrix*wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir; varying vec3 vN; varying vec3 vWorldPos;
      void main(){
        vec3 V = normalize(cameraPosition - vWorldPos);
        float rim = dot(-vN, V);
        float a = pow(clamp(rim,0.0,1.0), 2.5);
        float edge = smoothstep(0.0, 0.35, rim);
        float sun = smoothstep(-0.35, 0.5, dot(normalize(vN), normalize(uSunDir)));
        vec3 col = mix(vec3(1.0,0.5,0.25), vec3(0.35,0.62,1.0), smoothstep(-0.1,0.4,dot(vN,uSunDir)));
        float inten = (1.0-a) * edge * sun;
        gl_FragColor = vec4(col * inten * 1.6, inten);
      }`,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  group.add(new THREE.Mesh(new THREE.SphereGeometry(PLANET_RADIUS * 1.045, 64, 48), atmoMat));

  // a small grey moon for scenery
  const moonTex = bake(renderer, 1024, 512, /* glsl */ `
    varying vec2 vUv;
    ${GLSL_NOISE}
    void main(){
      vec3 p = uvDir(vUv);
      float n = fbm(p*3.0, 6)*0.5+0.5;
      float cr = smoothstep(0.55, 0.7, snoise(p*9.0)*0.5+0.5);
      vec3 col = mix(vec3(0.32,0.31,0.30), vec3(0.55,0.54,0.52), n) * (1.0 - cr*0.35);
      gl_FragColor = vec4(col, 1.0);
    }`, { srgb: false });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(900, 64, 48), new THREE.MeshStandardMaterial({ map: moonTex, roughness: 1, metalness: 0 }));
  moon.position.set(26000, 6000, -38000);
  scene.add(moon);

  return { group, planet, uniforms, moon };
}

function createSky(scene, renderer, quality) {
  // Background (milky way dust + nebula) baked once into an equirect texture.
  const band = new THREE.Vector3(0.2, 1, 0.35).normalize();
  const skyTex = bake(renderer, 2048, 1024, /* glsl */ `
    varying vec2 vUv;
    ${GLSL_NOISE}
    void main(){
      vec3 d = uvDir(vUv);
      vec3 band = normalize(vec3(${band.x}, ${band.y}, ${band.z}));
      float bandD = abs(dot(d, band));
      float milky = exp(-bandD*bandD*28.0);
      float n = fbm(d*3.0, 6)*0.5+0.5;
      float dust = fbm(d*7.0 + 4.0, 5);
      float glow = milky * (0.35 + 0.65*n) * (1.0 - smoothstep(0.0,0.5,dust)*0.75*milky);
      vec3 col = mix(vec3(0.10,0.11,0.16), vec3(0.20,0.17,0.14), n) * glow * 0.32;
      float neb = smoothstep(0.25, 0.85, fbm(d*1.6 + vec3(7.0,2.0,1.0), 5)*0.5+0.5);
      col += vec3(0.08,0.03,0.07) * neb * 0.32 + vec3(0.01,0.03,0.06)*n*0.3;
      gl_FragColor = vec4(sqrt(col), 1.0);
    }`);
  // decode the sqrt encoding by using it as sRGB-ish texture: approximate with colorSpace
  skyTex.mapping = THREE.EquirectangularReflectionMapping;
  skyTex.colorSpace = THREE.SRGBColorSpace;
  scene.background = skyTex;
  scene.backgroundIntensity = 0.4;

  const rand = mulberry32(442);
  const COUNT = quality === 'low' ? 6000 : 12000;
  const R = 150000;
  const pos = new Float32Array(COUNT * 3);
  const col = new Float32Array(COUNT * 3);
  const size = new Float32Array(COUNT);
  const tmp = new THREE.Vector3();
  const palette = [[0.62, 0.72, 1.0], [0.8, 0.86, 1.0], [1.0, 1.0, 1.0], [1.0, 0.95, 0.85], [1.0, 0.85, 0.65], [1.0, 0.7, 0.5]];
  for (let i = 0; i < COUNT; i++) {
    tmp.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
    if (i < COUNT * 0.5) {
      const d = tmp.dot(band);
      tmp.addScaledVector(band, -d * (1 - Math.pow(rand(), 2.5) * 0.25)).normalize();
    }
    pos[i * 3] = tmp.x * R; pos[i * 3 + 1] = tmp.y * R; pos[i * 3 + 2] = tmp.z * R;
    const c = palette[Math.floor(Math.pow(rand(), 0.8) * palette.length)];
    const b = Math.pow(rand(), 6) * 2.2 + 0.2;
    col[i * 3] = c[0] * b; col[i * 3 + 1] = c[1] * b; col[i * 3 + 2] = c[2] * b;
    size[i] = 1.1 + Math.pow(rand(), 8) * 3.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPixelRatio: { value: 1 } },
    vertexShader: /* glsl */ `
      attribute float size; varying vec3 vColor; uniform float uPixelRatio;
      void main(){ vColor = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = size * uPixelRatio * 1.35; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main(){ float r = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, r); gl_FragColor = vec4(vColor * a * a, 1.0); }`,
    vertexColors: true, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true,
  });
  const stars = new THREE.Points(geo, mat);
  stars.frustumCulled = false;
  stars.renderOrder = -10;
  scene.add(stars);
  return { stars };
}

function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad; g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function createSun(scene) {
  const sunLight = new THREE.DirectionalLight(0xfff4e6, 3.4);
  sunLight.position.copy(SUN_DIR).multiplyScalar(600);
  sunLight.shadow.mapSize.set(2048, 2048);
  const sc = sunLight.shadow.camera;
  sc.left = -260; sc.right = 260; sc.top = 260; sc.bottom = -260; sc.near = 50; sc.far = 1400;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.6;
  sunLight.shadow.autoUpdate = false; // the station is static: update shadows rarely
  scene.add(sunLight);
  scene.add(sunLight.target);

  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture([[0, 'rgba(255,255,255,1)'], [0.08, 'rgba(255,250,235,1)'], [0.18, 'rgba(255,220,170,0.5)'], [0.45, 'rgba(255,170,90,0.08)'], [1, 'rgba(255,140,60,0)']], 256),
    color: new THREE.Color(4, 3.7, 3.3), blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true,
  }));
  glow.scale.setScalar(20000);
  scene.add(glow);
  return { sunLight, glow };
}

function createEnvironment(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x020306);
  const sun = new THREE.Mesh(new THREE.SphereGeometry(6, 16, 16), new THREE.MeshBasicMaterial({ color: new THREE.Color(60, 55, 48) }));
  sun.position.copy(SUN_DIR).multiplyScalar(60);
  envScene.add(sun);
  const pl = new THREE.Mesh(new THREE.SphereGeometry(40, 32, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.05, 0.1, 0.18) }));
  pl.position.copy(PLANET_POS).normalize().multiplyScalar(70);
  envScene.add(pl);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(envScene, 0.02).texture;
  pmrem.dispose();
  return env;
}

export const QUALITY = {
  low: { pixelRatio: 0.75, shadows: false, bloom: false, shadowSize: 1024 },
  medium: { pixelRatio: 1, shadows: true, bloom: true, bloomScale: 0.6, shadowSize: 1024 },
  high: { pixelRatio: 1.5, shadows: true, bloom: true, bloomScale: 1, shadowSize: 2048 },
};

export function createWorld(canvas, qualityName = 'medium') {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: qualityName === 'high', powerPreference: 'high-performance' });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.environment = createEnvironment(renderer);
  scene.environmentIntensity = 0.6;

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 300000);
  camera.position.set(220, 120, 260);

  const fill = new THREE.HemisphereLight(0x1a2a44, 0x000000, 0.35);
  fill.position.copy(PLANET_POS).normalize().negate();
  scene.add(fill);

  const sky = createSky(scene, renderer, qualityName);
  const sun = createSun(scene);
  const planet = createPlanet(scene, renderer);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.5, 0.45, 0.9);
  composer.addPass(bloom);
  bloom.scale = 1;
  const bloomSetSize = bloom.setSize.bind(bloom);
  bloom.setSize = (w, h) => bloomSetSize(Math.max(64, Math.round(w * bloom.scale)), Math.max(64, Math.round(h * bloom.scale)));
  composer.addPass(new OutputPass());

  const world = {
    renderer, scene, camera, composer, sun, planet, bloom, sky,
    quality: qualityName,
    pixelRatio: 1,
    dynamicScale: 1,
    shadowTimer: 0,
  };

  world.applyQuality = (name) => {
    const q = QUALITY[name] || QUALITY.medium;
    world.quality = name;
    world.dynamicScale = 1;
    world.pixelRatio = Math.min(window.devicePixelRatio || 1, q.pixelRatio);
    sun.sunLight.castShadow = q.shadows;
    if (sun.sunLight.shadow.mapSize.x !== q.shadowSize) {
      sun.sunLight.shadow.mapSize.set(q.shadowSize, q.shadowSize);
      if (sun.sunLight.shadow.map) { sun.sunLight.shadow.map.dispose(); sun.sunLight.shadow.map = null; }
    }
    sun.sunLight.shadow.needsUpdate = true;
    bloom.enabled = q.bloom;
    bloom.scale = q.bloomScale || 1;
    resize();
  };

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const pr = world.pixelRatio * world.dynamicScale;
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    sky.stars.material.uniforms.uPixelRatio.value = Math.max(0.75, pr);
  }
  world.resize = resize;
  window.addEventListener('resize', resize);

  // Adaptive resolution: if the frame rate drops, render fewer pixels.
  let acc = 0, frames = 0;
  world.adapt = (dt) => {
    acc += dt; frames++;
    if (acc < 2) return;
    const fps = frames / acc;
    acc = 0; frames = 0;
    if (fps < 42 && world.dynamicScale > 0.55) { world.dynamicScale = Math.max(0.55, world.dynamicScale - 0.15); resize(); }
    else if (fps > 58 && world.dynamicScale < 1) { world.dynamicScale = Math.min(1, world.dynamicScale + 0.1); resize(); }
    world.fps = fps;
  };

  world.update = (dt, t, focus) => {
    planet.uniforms.uTime.value = t;
    planet.planet.rotation.y += dt * 0.0035;
    sky.stars.position.copy(camera.position);
    sun.glow.position.copy(camera.position).addScaledVector(SUN_DIR, 120000);
    // shadows follow the area of interest but only refresh a few times per second
    world.shadowTimer -= dt;
    if (focus && world.shadowTimer <= 0 && sun.sunLight.castShadow) {
      world.shadowTimer = 0.25;
      sun.sunLight.target.position.copy(focus);
      sun.sunLight.position.copy(focus).addScaledVector(SUN_DIR, 600);
      sun.sunLight.shadow.needsUpdate = true;
    }
  };

  world.applyQuality(qualityName);
  return world;
}
