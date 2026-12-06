import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Lensflare, LensflareElement } from 'three/examples/jsm/objects/Lensflare.js';
import { mulberry32 } from './noise.js';

export const SUN_DIR = new THREE.Vector3(1, 0.32, 0.45).normalize();
export const PLANET_POS = new THREE.Vector3(-7500, -6200, -13000);
export const PLANET_RADIUS = 6200;

// Ashima Arts 3D simplex noise (MIT)
const GLSL_NOISE = /* glsl */ `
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
`;

function createPlanet(scene) {
  const group = new THREE.Group();
  group.position.copy(PLANET_POS);
  scene.add(group);

  const uniforms = {
    uSunDir: { value: SUN_DIR.clone() },
    uTime: { value: 0 },
  };

  const planetMat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vObj; varying vec3 vWorldN; varying vec3 vWorldPos;
      void main(){
        vObj = normalize(position);
        vWorldN = normalize(mat3(modelMatrix) * normal);
        vec4 wp = modelMatrix * vec4(position,1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir; uniform float uTime;
      varying vec3 vObj; varying vec3 vWorldN; varying vec3 vWorldPos;
      ${GLSL_NOISE}
      void main(){
        vec3 p = vObj;
        float h = fbm(p*2.2 + vec3(3.1,1.7,0.4), 7);
        float detail = fbm(p*18.0, 4)*0.5+0.5;
        float lat = abs(p.y);
        float sea = 0.04;
        vec3 N = normalize(vWorldN);
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 L = normalize(uSunDir);
        float ndl = dot(N,L);
        float day = smoothstep(-0.12, 0.25, ndl);

        vec3 col;
        float spec = 0.0;
        bool land = h > sea;
        if(land){
          float e = clamp((h-sea)/0.45,0.0,1.0);
          float moist = fbm(p*4.0+vec3(9.0),4)*0.5+0.5;
          vec3 forest = vec3(0.07,0.13,0.05);
          vec3 grass = vec3(0.18,0.22,0.09);
          vec3 desert = vec3(0.52,0.40,0.24);
          vec3 rock = vec3(0.30,0.27,0.24);
          col = mix(desert, mix(grass, forest, moist), smoothstep(0.35,0.6,moist + (1.0-lat)*0.1));
          col = mix(col, rock, smoothstep(0.35,0.8,e));
          col *= 0.75 + 0.5*detail;
          float ice = smoothstep(0.72,0.8,lat + e*0.15 + detail*0.05);
          col = mix(col, vec3(0.92,0.95,1.0), ice);
        } else {
          float depth = clamp((sea-h)/0.4,0.0,1.0);
          col = mix(vec3(0.03,0.16,0.24), vec3(0.008,0.03,0.09), depth);
          float ice = smoothstep(0.8,0.86,lat + detail*0.05);
          col = mix(col, vec3(0.85,0.9,0.97), ice);
          spec = 1.0 - ice;
        }

        // clouds
        vec3 cp = p*3.0 + vec3(uTime*0.004, 0.0, uTime*0.002);
        float c = fbm(cp + fbm(p*6.0 + uTime*0.003,3)*0.6, 6);
        float clouds = smoothstep(0.02, 0.55, c) * 0.92;
        clouds += smoothstep(0.65,0.95,lat)*0.15*detail;
        clouds = clamp(clouds,0.0,1.0);

        float diff = max(ndl, 0.0);
        vec3 lit = col * (diff*0.95 + 0.002);
        // ocean glint
        vec3 H = normalize(L+V);
        float s = pow(max(dot(N,H),0.0), 90.0) * spec * (1.0-clouds) * 2.5;
        lit += vec3(1.0,0.9,0.75) * s * day;
        // clouds lit
        vec3 cloudCol = vec3(0.92,0.94,0.97) * (diff*0.85 + 0.003);
        lit = mix(lit, cloudCol, clouds);

        // night-side city lights
        if(land){
          float cities = smoothstep(0.55, 0.85, snoise(p*60.0)*0.5+0.5) * smoothstep(0.3,0.7, fbm(p*8.0,3)*0.5+0.5);
          cities *= (1.0 - smoothstep(0.6,0.75,lat));
          lit += vec3(1.0,0.62,0.28) * cities * (1.0-day) * (1.0-clouds*0.8) * 0.9;
        }

        // atmospheric scattering at limb
        float fres = pow(1.0 - max(dot(N,V),0.0), 3.0);
        vec3 atmo = vec3(0.28,0.55,1.0);
        float sunset = smoothstep(-0.2,0.1,ndl) * (1.0-smoothstep(0.1,0.4,ndl));
        atmo = mix(atmo, vec3(1.0,0.45,0.2), sunset*0.7);
        lit += atmo * fres * smoothstep(-0.25, 0.4, ndl) * 0.9;
        lit = mix(lit, lit + atmo*0.08*day, 0.6);
        gl_FragColor = vec4(lit, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const planet = new THREE.Mesh(new THREE.SphereGeometry(PLANET_RADIUS, 160, 120), planetMat);
  planet.rotation.z = 0.35;
  group.add(planet);

  // Atmosphere halo (back faces, additive)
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
  const atmo = new THREE.Mesh(new THREE.SphereGeometry(PLANET_RADIUS * 1.045, 96, 64), atmoMat);
  group.add(atmo);

  return { group, planet, uniforms };
}

function createStarfield(scene) {
  const rand = mulberry32(442);
  const COUNT = 22000;
  const R = 150000;
  const pos = new Float32Array(COUNT * 3);
  const col = new Float32Array(COUNT * 3);
  const size = new Float32Array(COUNT);
  const band = new THREE.Vector3(0.2, 1, 0.35).normalize(); // galactic plane normal
  const tmp = new THREE.Vector3();
  const palette = [
    [0.62, 0.72, 1.0], [0.8, 0.86, 1.0], [1.0, 1.0, 1.0], [1.0, 0.95, 0.85], [1.0, 0.85, 0.65], [1.0, 0.7, 0.5],
  ];
  for (let i = 0; i < COUNT; i++) {
    tmp.set(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
    if (i < COUNT * 0.55) {
      // pull towards galactic plane
      const d = tmp.dot(band);
      const squash = Math.pow(rand(), 2.5) * 0.25;
      tmp.addScaledVector(band, -d * (1 - squash)).normalize();
    }
    pos[i * 3] = tmp.x * R; pos[i * 3 + 1] = tmp.y * R; pos[i * 3 + 2] = tmp.z * R;
    const c = palette[Math.floor(Math.pow(rand(), 0.8) * palette.length)];
    const b = Math.pow(rand(), 6) * 2.2 + 0.18;
    col[i * 3] = c[0] * b; col[i * 3 + 1] = c[1] * b; col[i * 3 + 2] = c[2] * b;
    size[i] = 1.0 + Math.pow(rand(), 8) * 3.5;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) } },
    vertexShader: /* glsl */ `
      attribute float size; varying vec3 vColor; uniform float uPixelRatio;
      void main(){
        vColor = color;
        vec4 mv = modelViewMatrix * vec4(position,1.0);
        gl_Position = projectionMatrix * mv;
        gl_PointSize = size * uPixelRatio * 1.35;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      void main(){
        vec2 d = gl_PointCoord - 0.5;
        float r = length(d);
        float a = smoothstep(0.5, 0.0, r);
        a = a*a;
        gl_FragColor = vec4(vColor * a, 1.0);
      }`,
    vertexColors: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
  });
  const stars = new THREE.Points(geo, mat);
  stars.frustumCulled = false;
  stars.renderOrder = -10;
  scene.add(stars);

  // Faint galactic dust / nebula dome
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { uBand: { value: band } },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uBand; varying vec3 vDir;
      ${GLSL_NOISE}
      void main(){
        vec3 d = normalize(vDir);
        float bandD = abs(dot(d, uBand));
        float milky = exp(-bandD*bandD*28.0);
        float n = fbm(d*3.0, 6)*0.5+0.5;
        float dust = fbm(d*7.0 + 4.0, 5);
        float glow = milky * (0.35 + 0.65*n) * (1.0 - smoothstep(0.0,0.5,dust)*0.75*milky);
        vec3 col = mix(vec3(0.10,0.11,0.16), vec3(0.20,0.17,0.14), n) * glow * 0.32;
        float neb = smoothstep(0.25, 0.85, fbm(d*1.6 + vec3(7.0,2.0,1.0), 5)*0.5+0.5);
        col += vec3(0.08,0.03,0.07) * neb * 0.32 + vec3(0.01,0.03,0.06)*n*0.3;
        gl_FragColor = vec4(col, 1.0);
        #include <colorspace_fragment>
      }`,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(R * 1.1, 64, 32), skyMat);
  sky.renderOrder = -20;
  sky.frustumCulled = false;
  scene.add(sky);
  return { stars, sky };
}

function radialTexture(stops, size = 256) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) grad.addColorStop(o, col);
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export const GLOW_TEX = () => radialTexture([
  [0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,0.6)'], [0.5, 'rgba(255,255,255,0.12)'], [1, 'rgba(255,255,255,0)'],
], 128);

function createSun(scene) {
  const sunLight = new THREE.DirectionalLight(0xfff4e6, 3.4);
  sunLight.position.copy(SUN_DIR).multiplyScalar(600);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  const sc = sunLight.shadow.camera;
  sc.left = -260; sc.right = 260; sc.top = 260; sc.bottom = -260; sc.near = 50; sc.far = 1400;
  sunLight.shadow.bias = -0.0004;
  sunLight.shadow.normalBias = 0.6;
  scene.add(sunLight);
  scene.add(sunLight.target);

  const sunPos = SUN_DIR.clone().multiplyScalar(120000);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: radialTexture([[0, 'rgba(255,255,255,1)'], [0.08, 'rgba(255,250,235,1)'], [0.18, 'rgba(255,220,170,0.5)'], [0.45, 'rgba(255,170,90,0.08)'], [1, 'rgba(255,140,60,0)']], 512),
    color: new THREE.Color(4, 3.7, 3.3),
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, transparent: true,
  }));
  glow.position.copy(sunPos);
  glow.scale.setScalar(22000);
  scene.add(glow);

  const flareTex = radialTexture([[0, 'rgba(255,255,255,0.9)'], [0.3, 'rgba(255,240,220,0.25)'], [1, 'rgba(255,200,150,0)']], 256);
  const ringTex = radialTexture([[0, 'rgba(0,0,0,0)'], [0.75, 'rgba(0,0,0,0)'], [0.85, 'rgba(140,190,255,0.25)'], [1, 'rgba(0,0,0,0)']], 256);
  const lensflare = new Lensflare();
  lensflare.addElement(new LensflareElement(flareTex, 420, 0, new THREE.Color(1, 0.95, 0.85)));
  lensflare.addElement(new LensflareElement(ringTex, 120, 0.4, new THREE.Color(0.6, 0.8, 1)));
  lensflare.addElement(new LensflareElement(flareTex, 60, 0.6, new THREE.Color(0.5, 0.7, 1)));
  lensflare.addElement(new LensflareElement(ringTex, 220, 0.85, new THREE.Color(0.8, 0.6, 1)));
  lensflare.addElement(new LensflareElement(flareTex, 40, 1.0, new THREE.Color(1, 0.7, 0.5)));
  lensflare.position.copy(SUN_DIR).multiplyScalar(100000);
  scene.add(lensflare);

  return { sunLight, glow };
}

function createEnvironment(renderer) {
  // A tiny "space" scene baked into an environment map so metals reflect sun, planet and darkness.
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

export function createWorld(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);
  scene.environment = createEnvironment(renderer);
  scene.environmentIntensity = 0.6;

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.5, 300000);
  camera.position.set(220, 120, 260);

  // planetshine: faint blue fill from the planet's direction
  const fill = new THREE.HemisphereLight(0x1a2a44, 0x000000, 0.35);
  fill.position.copy(PLANET_POS).normalize().negate();
  scene.add(fill);

  const sky = createStarfield(scene);
  const sun = createSun(scene);
  const planet = createPlanet(scene);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.5, 0.5, 0.9);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize', resize);

  function update(dt, t) {
    planet.uniforms.uTime.value = t;
    planet.planet.rotation.y += dt * 0.0035;
    // keep the sky centred on the camera so it never parallaxes
    sky.stars.position.copy(camera.position);
    sky.sky.position.copy(camera.position);
  }

  return { renderer, scene, camera, composer, sun, planet, update };
}
