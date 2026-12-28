import * as THREE from 'three';
import { getMarsHeight } from './noise.js';
import { getConcreteMaps } from '../effects/realism.js';

// A local, moving ocean patch. Coordinates and time are metres and seconds.
// The narrow, fixed landing raft is the only safe ground in this local patch.
export const MILLER_PAD_X = 1400;
export const MILLER_PAD_Z = 1150;
export const MILLER_PAD_Y = getMarsHeight(MILLER_PAD_X, MILLER_PAD_Z);
const FLAT_RADIUS = 350;
const SWELL_RADIUS = 600;

// This is a cinematic, soliton-inspired tidal swell: one tall crest passes a
// fixed point about once per local hour. It is not a Kerr hydrodynamics solver.
// Speed, width and amplitude are visual choices; the period is the story cue.
export const MILLER_TIDAL_SWELL = Object.freeze({
  amplitude: 900,
  repeatSeconds: 3600,
  speed: 30,
  width: 300,
  initialCrestOffset: 1800,
  direction: Object.freeze([0.84, 0.542586])
});

// Small waves add local surface motion. The same constants generate the CPU
// collision field and vertex shader, avoiding a separate render-only wave.
const WAVES = [
  { amplitude: 10, wavelength: 540, speed: 24, direction: [0.84, 0.542586], phase: 0.2 },
  { amplitude: 5, wavelength: 235, speed: 15, direction: [-0.32, 0.947418], phase: 1.3 },
  { amplitude: 2.5, wavelength: 150, speed: 11, direction: [0.61, -0.792401], phase: 2.1 }
];

const SWELL_REPEAT_DISTANCE = MILLER_TIDAL_SWELL.speed * MILLER_TIDAL_SWELL.repeatSeconds;

function tidalCrestDistance(x, z, timeSeconds) {
  const swell = MILLER_TIDAL_SWELL;
  const along = swell.direction[0] * (x - MILLER_PAD_X) + swell.direction[1] * (z - MILLER_PAD_Z);
  const offset = along + swell.speed * timeSeconds - swell.initialCrestOffset;
  return ((offset + SWELL_REPEAT_DISTANCE / 2) % SWELL_REPEAT_DISTANCE + SWELL_REPEAT_DISTANCE) % SWELL_REPEAT_DISTANCE - SWELL_REPEAT_DISTANCE / 2;
}

function smoothstep(edge0, edge1, value) {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function oceanDisplacement(x, z, timeSeconds) {
  const distance = Math.hypot(x - MILLER_PAD_X, z - MILLER_PAD_Z);
  const apronBlend = smoothstep(FLAT_RADIUS, SWELL_RADIUS, distance);
  if (apronBlend === 0) return 0;
  const crest = tidalCrestDistance(x, z, timeSeconds) / MILLER_TIDAL_SWELL.width;
  let height = MILLER_TIDAL_SWELL.amplitude * Math.exp(-0.5 * crest * crest);
  for (const wave of WAVES) {
    const k = 2 * Math.PI / wave.wavelength;
    const along = wave.direction[0] * (x - MILLER_PAD_X) + wave.direction[1] * (z - MILLER_PAD_Z);
    height += wave.amplitude * Math.sin(k * (along - wave.speed * timeSeconds) + wave.phase);
  }
  return apronBlend * height;
}

export function getMillerHeight(x, z, timeSeconds = 0) {
  return MILLER_PAD_Y + oceanDisplacement(x, z, timeSeconds);
}

export function getMillerNormal(x, z, timeSeconds = 0) {
  const step = 2;
  const dx = getMillerHeight(x + step, z, timeSeconds) - getMillerHeight(x - step, z, timeSeconds);
  const dz = getMillerHeight(x, z + step, timeSeconds) - getMillerHeight(x, z - step, timeSeconds);
  const length = Math.hypot(dx, 2 * step, dz);
  return { x: -dx / length, y: 2 * step / length, z: -dz / length };
}

const glslNumber = value => Number(value).toFixed(8);
const swellGlsl = `
    float along = dot(d, vec2(${glslNumber(MILLER_TIDAL_SWELL.direction[0])}, ${glslNumber(MILLER_TIDAL_SWELL.direction[1])}));
    float repeatDistance = ${glslNumber(SWELL_REPEAT_DISTANCE)};
    float distanceToCrest = mod(along + ${glslNumber(MILLER_TIDAL_SWELL.speed)} * uTime - ${glslNumber(MILLER_TIDAL_SWELL.initialCrestOffset)} + repeatDistance * 0.5, repeatDistance) - repeatDistance * 0.5;
    float crest = distanceToCrest / ${glslNumber(MILLER_TIDAL_SWELL.width)};
    float h = ${glslNumber(MILLER_TIDAL_SWELL.amplitude)} * exp(-0.5 * crest * crest);`;
const waveGlsl = WAVES.map(wave => {
  const k = 2 * Math.PI / wave.wavelength;
  return `h += ${glslNumber(wave.amplitude)} * sin(${glslNumber(k)} * (dot(d, vec2(${glslNumber(wave.direction[0])}, ${glslNumber(wave.direction[1])})) - ${glslNumber(wave.speed)} * uTime) + ${glslNumber(wave.phase)});`;
}).join('\n  ');

const vertexShader = `
  uniform float uTime;
  uniform vec2 uPad;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying float vFoam;

  float waveHeight(vec2 worldXZ) {
    vec2 d = worldXZ - uPad;
    float blend = smoothstep(${glslNumber(FLAT_RADIUS)}, ${glslNumber(SWELL_RADIUS)}, length(d));
    ${swellGlsl}
    ${waveGlsl}
    return blend * h;
  }

  void main() {
    vec4 originalWorld = modelMatrix * vec4(position, 1.0);
    vec2 xz = originalWorld.xz;
    float h = waveHeight(xz);
    vec3 displaced = position + vec3(0.0, h, 0.0);
    vec4 world = modelMatrix * vec4(displaced, 1.0);
    float dx = (waveHeight(xz + vec2(2.0, 0.0)) - waveHeight(xz - vec2(2.0, 0.0))) * 0.25;
    float dz = (waveHeight(xz + vec2(0.0, 2.0)) - waveHeight(xz - vec2(0.0, 2.0))) * 0.25;
    vWorldNormal = normalize(vec3(-dx, 1.0, -dz));
    vWorldPosition = world.xyz;
    vFoam = clamp(length(vec2(dx, dz)) * 0.55 + max(0.0, h) * 0.006, 0.0, 1.0);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const fragmentShader = `
  uniform float uTime;
  uniform vec3 uLightDirection;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying float vFoam;

  float hash12(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash12(i);
    float b = hash12(i + vec2(1.0, 0.0));
    float c = hash12(i + vec2(0.0, 1.0));
    float d = hash12(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.03 + vec2(17.1, 31.7);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec3 viewVec = cameraPosition - vWorldPosition;
    float camDist = length(viewVec);
    vec3 view = viewVec / max(camDist, 0.001);
    vec3 light = normalize(uLightDirection);

    // Distance-faded multi-octave procedural noise micro-waves & capillary ripples
    float detailFade = 1.0 - smoothstep(180.0, 4200.0, camDist);
    vec2 p1 = vWorldPosition.xz * 0.018 + vec2(uTime * 0.22, uTime * 0.14);
    vec2 p2 = vWorldPosition.xz * 0.047 - vec2(uTime * 0.19, -uTime * 0.27);
    float n0 = fbm(p1) * 0.6 + fbm(p2) * 0.4;
    float nx = fbm(p1 + vec2(0.35, 0.0)) * 0.6 + fbm(p2 + vec2(0.35, 0.0)) * 0.4;
    float nz = fbm(p1 + vec2(0.0, 0.35)) * 0.6 + fbm(p2 + vec2(0.0, 0.35)) * 0.4;
    vec3 ripplePerturb = vec3((n0 - nx) * 1.15, 0.0, (n0 - nz) * 1.15) * detailFade;

    vec3 normal = normalize(vWorldNormal + ripplePerturb);
    float diffuse = max(dot(normal, light), 0.0);

    // Physical Schlick Fresnel reflection of Miller's overcast teal-silver sky
    float ndotv = max(dot(normal, view), 0.0);
    float fresnel = 0.02 + 0.98 * pow(1.0 - ndotv, 5.0);
    vec3 reflDir = reflect(-view, normal);
    float skyGrad = clamp(reflDir.y * 1.4, 0.0, 1.0);
    vec3 skyHorizon = vec3(0.46, 0.56, 0.58);
    vec3 skyZenith = vec3(0.14, 0.22, 0.27);
    vec3 reflectedSky = mix(skyHorizon, skyZenith, pow(skyGrad, 0.65));

    // Gargantua / solar specular path reflection
    float glitter = pow(max(dot(reflDir, light), 0.0), 160.0);
    float sheen = pow(max(dot(reflDir, light), 0.0), 18.0);

    vec3 deep = vec3(0.012, 0.048, 0.064);
    vec3 lit = vec3(0.036, 0.135, 0.165);
    vec3 waterBody = mix(deep, lit, diffuse * 0.8 + n0 * 0.18);
    vec3 color = mix(waterBody, reflectedSky, clamp(fresnel * 0.92, 0.0, 0.95));
    color += vec3(0.85, 0.90, 0.92) * (glitter * 1.35 + sheen * 0.12);

    // Procedural noisy foam streaks & whitecaps driven by wave steepness/crest height
    float foamNoise = fbm(vWorldPosition.xz * 0.035 + vec2(uTime * 0.18, -uTime * 0.11));
    float foamMask = clamp(vFoam * smoothstep(0.32, 0.72, foamNoise) * 1.45, 0.0, 1.0);
    color = mix(color, vec3(0.62, 0.70, 0.72), foamMask * 0.65);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/** Creates the moving ocean and a distinct landing raft. */
export function createMillerOcean(scene, options = {}) {
  const size = options.size ?? 28000;
  const segments = options.segments ?? 256;
  const group = new THREE.Group();
  group.name = 'Miller Ocean and Landing Apron';
  const geometry = new THREE.PlaneGeometry(size, size, segments, segments);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uPad: { value: new THREE.Vector2(MILLER_PAD_X, MILLER_PAD_Z) },
      uLightDirection: { value: new THREE.Vector3(0.4, 0.7, 0.2).normalize() }
    },
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide
  });
  const ocean = new THREE.Mesh(geometry, material);
  ocean.name = 'Animated Miller Ocean';
  ocean.position.set(MILLER_PAD_X, MILLER_PAD_Y, MILLER_PAD_Z);
  ocean.frustumCulled = false;
  group.add(ocean);

  const concreteMaps = getConcreteMaps([6, 6]);
  const apronGeometry = new THREE.CylinderGeometry(125, 125, 3, 96);
  const apronMaterial = new THREE.MeshStandardMaterial({
    color: 0x3b4447,
    map: concreteMaps.map,
    normalMap: concreteMaps.normalMap,
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughnessMap: concreteMaps.roughnessMap,
    roughness: 0.85,
    metalness: 0.18
  });
  const apron = new THREE.Mesh(apronGeometry, apronMaterial);
  apron.name = 'Miller Landing Raft';
  apron.position.set(MILLER_PAD_X, MILLER_PAD_Y - 1.6, MILLER_PAD_Z);
  apron.receiveShadow = true;
  group.add(apron);
  const ring = new THREE.Mesh(new THREE.RingGeometry(44, 48, 96),
    new THREE.MeshBasicMaterial({ color: 0xaab8b3, side: THREE.DoubleSide }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(MILLER_PAD_X, MILLER_PAD_Y + 0.03, MILLER_PAD_Z);
  group.add(ring);
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.6, 9, 8),
      new THREE.MeshStandardMaterial({ color: 0x3b4545, emissive: 0x253a38, emissiveIntensity: 0.28 }));
    post.position.set(MILLER_PAD_X + Math.cos(a) * 113, MILLER_PAD_Y + 4.5,
      MILLER_PAD_Z + Math.sin(a) * 113);
    group.add(post);
    const beacon = new THREE.Mesh(new THREE.SphereGeometry(2, 8, 6),
      new THREE.MeshBasicMaterial({ color: i % 2 ? 0xffca79 : 0xd9eff0 }));
    beacon.position.set(post.position.x, MILLER_PAD_Y + 9.5, post.position.z);
    group.add(beacon);
  }
  scene.add(group);

  return {
    group,
    ocean,
    apron,
    update(timeSeconds) { material.uniforms.uTime.value = Number.isFinite(timeSeconds) ? timeSeconds : 0; },
    dispose() {
      scene.remove(group);
      geometry.dispose(); material.dispose(); apronGeometry.dispose(); apronMaterial.dispose();
    }
  };
}
