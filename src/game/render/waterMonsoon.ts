import * as THREE from 'three';
import type { WeatherKind } from '../systems/environment';
import type { SolarPosition } from './solarPosition';
import type { ThreeMaterialLibrary } from './threeMaterials';

/**
 * Gerstner Wave Bay of Bengal Ocean & Monsoon Wet-Surface PBR System (Phase 3.6 & 3.7)
 *
 * - Provides deterministic 3-octave Gerstner wave height evaluation (for boat buoyancy & tests).
 * - Dynamically modulates road/sidewalk PBR roughness & wet-asphalt reflection sheen based on
 *   monsoon weather (clear -> drizzle -> heavy_monsoon) without any per-frame allocations.
 * - Computes deterministic monsoon storm lightning flashes (strictly disabled under reducedFlashing).
 * - Shifts Bay of Bengal ocean tint smoothly between dawn rose-teal, midday turquoise-blue,
 *   monsoon slate-green, and nocturnal indigo.
 */

export interface GerstnerWaveSample {
  height: number;
  slopeX: number;
  slopeZ: number;
}

const GERSTNER_COMPONENTS = [
  { dirX: -0.86, dirZ: 0.51, freq: 0.015, amp: 1.15, speed: 1.48 },
  { dirX: -0.42, dirZ: -0.91, freq: 0.021, amp: 0.85, speed: 1.18 },
  { dirX: 0.65, dirZ: 0.76, freq: 0.032, amp: 0.45, speed: 1.92 },
] as const;

/**
 * Evaluates a 3-component Gerstner ocean wave height and surface slope at world (x, z, time).
 * Matches the Bay of Bengal wave frequencies used in ThreeMaterials ocean shader.
 */
export function evaluateGerstnerWave(x: number, z: number, timeSec: number): GerstnerWaveSample {
  let height = 0;
  let slopeX = 0;
  let slopeZ = 0;

  for (let i = 0; i < GERSTNER_COMPONENTS.length; i++) {
    const c = GERSTNER_COMPONENTS[i];
    const phase = (x * c.dirX + z * c.dirZ) * c.freq + timeSec * c.speed;
    height += Math.sin(phase) * c.amp;
    const dPhase = Math.cos(phase) * c.amp * c.freq;
    slopeX += dPhase * c.dirX;
    slopeZ += dPhase * c.dirZ;
  }

  return { height, slopeX, slopeZ };
}

export interface WetSurfaceParams {
  /** 0 = dry sun-baked Madras tarmac, 1 = torrential monsoon sheet water */
  wetness: number;
  roadRoughness: number;
  roadEnvIntensity: number;
  sidewalkRoughness: number;
  oceanRoughness: number;
  oceanColorHex: number;
}

/**
 * Pure computation of physically plausible wet-surface PBR parameters for Madras roads,
 * sidewalks, and Bay of Bengal ocean tint.
 */
export function computeWetSurfaceParams(
  weather: WeatherKind,
  solar: SolarPosition
): WetSurfaceParams {
  const wetness = weather === 'heavy_monsoon' ? 1.0 : weather === 'drizzle' ? 0.62 : 0.14;

  // Wet asphalt drops roughness for puddles while keeping IBL bounded so tarmac stays dark charcoal
  const roadRoughness = 0.80 - wetness * 0.42; // 0.74 dry -> 0.38 heavy monsoon wet sheen
  const roadEnvIntensity = 0.28 + wetness * 0.40;
  const sidewalkRoughness = 0.88 - wetness * 0.24;
  const oceanRoughness = weather === 'heavy_monsoon' ? 0.24 : weather === 'drizzle' ? 0.16 : 0.10;

  // Bay of Bengal water colour responds to solar elevation & monsoon cloud overcast
  let oceanColorHex: number;
  if (solar.daylight < 0.15) {
    oceanColorHex = 0x051a2b; // deep moonlit indigo bay
  } else if (solar.altitudeDeg < 14) {
    oceanColorHex = weather === 'heavy_monsoon' ? 0x162b38 : 0x173e52; // warm twilight coastal teal
  } else if (weather === 'heavy_monsoon') {
    oceanColorHex = 0x12323d; // stormy Bay of Bengal slate-green
  } else {
    oceanColorHex = 0x0b4c63; // vibrant tropical Bay of Bengal turquoise-blue
  }

  return {
    wetness,
    roadRoughness,
    roadEnvIntensity,
    sidewalkRoughness,
    oceanRoughness,
    oceanColorHex,
  };
}

/**
 * Deterministic monsoon lightning bolt envelope (0..1) using non-random harmonic bursts.
 * Always returns 0 outside `heavy_monsoon` or when `reducedFlashing` is enabled.
 */
export function evaluateMonsoonLightning(
  weather: WeatherKind,
  worldTime: number,
  reducedFlashing: boolean
): number {
  if (weather !== 'heavy_monsoon' || reducedFlashing) return 0;

  // Periodic storm cell flash every ~11.5 seconds with realistic double-flicker strike profile
  const period = 11.5;
  const localT = worldTime % period;
  if (localT < 0.14) {
    // Primary bolt
    return Math.sin((localT / 0.14) * Math.PI);
  }
  if (localT > 0.22 && localT < 0.34) {
    // Secondary return stroke
    return Math.sin(((localT - 0.22) / 0.12) * Math.PI) * 0.72;
  }
  return 0;
}

const _oceanTargetColor = new THREE.Color();

/**
 * Applies smooth monsoon wet-surface PBR roughness & ocean tint transitions to ThreeMaterialLibrary.
 */
export function applyMonsoonSurfaceMaterials(
  materials: ThreeMaterialLibrary,
  weather: WeatherKind,
  solar: SolarPosition,
  dt: number
): WetSurfaceParams {
  const target = computeWetSurfaceParams(weather, solar);
  const k = 1 - Math.exp(-2.4 * Math.min(0.05, Math.max(0.004, dt)));

  materials.roadMatH.roughness += (target.roadRoughness - materials.roadMatH.roughness) * k;
  materials.roadMatV.roughness += (target.roadRoughness - materials.roadMatV.roughness) * k;
  materials.roadMatH.envMapIntensity +=
    (target.roadEnvIntensity - materials.roadMatH.envMapIntensity) * k;
  materials.roadMatV.envMapIntensity +=
    (target.roadEnvIntensity - materials.roadMatV.envMapIntensity) * k;

  const gMats = materials.groundMats;
  gMats.old_town.roughness += (target.sidewalkRoughness - gMats.old_town.roughness) * k;
  gMats.harbour_row.roughness += (target.sidewalkRoughness - gMats.harbour_row.roughness) * k;
  gMats.film_street.roughness += (target.sidewalkRoughness - gMats.film_street.roughness) * k;
  gMats.marina_hills.roughness += (target.sidewalkRoughness - gMats.marina_hills.roughness) * k;

  materials.oceanMat.roughness += (target.oceanRoughness - materials.oceanMat.roughness) * k;
  _oceanTargetColor.setHex(target.oceanColorHex);
  materials.oceanMat.color.lerp(_oceanTargetColor, k);

  return target;
}

/**
 * Builds an animated offline GLSL ShaderMaterial for macro Chennai water bodies
 * (`ocean` Bay of Bengal, `river` Cooum/Adyar/Buckingham, `lake` temple tanks & reservoirs).
 */
export function buildMacroWaterMaterial(
  kind: 'ocean' | 'river' | 'lake'
): THREE.ShaderMaterial {
  const deepHex = kind === 'ocean' ? 0x062c44 : kind === 'river' ? 0x1a3e44 : 0x0d4c66;
  const shallowHex = kind === 'ocean' ? 0x16789c : kind === 'river' ? 0x2f5e64 : 0x2286a6;
  const monsoonHex = 0x4a5c5e;

  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uMonsoonBlend: { value: 0.2 },
      uNightBlend: { value: 0.3 },
      uDeepColor: { value: new THREE.Color(deepHex) },
      uShallowColor: { value: new THREE.Color(shallowHex) },
      uMonsoonColor: { value: new THREE.Color(monsoonHex) },
      uSunDir: { value: new THREE.Vector3(0.65, 0.45, -0.35).normalize() },
      uKind: { value: kind === 'ocean' ? 0 : kind === 'river' ? 1 : 2 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uKind;
      varying vec3 vWorldPos;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vec3 p = position;
        vec4 wp = modelMatrix * vec4(p, 1.0);
        if (uKind < 0.5) {
          float w1 = sin(wp.x * 0.0022 + wp.z * 0.0014 + uTime * 1.15) * 0.85;
          float w2 = cos(wp.x * 0.0035 - wp.z * 0.0028 + uTime * 1.65) * 0.45;
          wp.y += w1 + w2;
        }
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uMonsoonBlend;
      uniform float uNightBlend;
      uniform vec3 uDeepColor;
      uniform vec3 uShallowColor;
      uniform vec3 uMonsoonColor;
      uniform vec3 uSunDir;
      uniform float uKind;
      varying vec3 vWorldPos;
      varying vec2 vUv;

      void main() {
        float waveA = sin(vWorldPos.x * 0.0065 + uTime * 1.4) * 0.5 + 0.5;
        float waveB = cos(vWorldPos.z * 0.0082 - uTime * 1.1 + (uKind > 0.5 && uKind < 1.5 ? vUv.y * 8.0 : 0.0)) * 0.5 + 0.5;
        float ripple = waveA * 0.55 + waveB * 0.45;

        vec3 baseCol = mix(uDeepColor, uShallowColor, ripple);
        baseCol = mix(baseCol, uMonsoonColor, uMonsoonBlend * 0.65);

        // Subtle surf foam band on ocean waves & river flow highlights
        if (uKind < 0.5) {
          float crest = smoothstep(0.84, 0.98, ripple);
          baseCol = mix(baseCol, vec3(0.76, 0.91, 0.97), crest * 0.42);
        } else if (uKind < 1.5) {
          float flow = smoothstep(0.72, 0.96, sin(vUv.y * 28.0 - uTime * 2.2) * 0.5 + 0.5);
          baseCol += vec3(0.08, 0.14, 0.16) * flow;
        }

        // Specular sun / moon glint
        vec3 nrm = normalize(vec3((waveA - 0.5) * 0.18, 1.0, (waveB - 0.5) * 0.18));
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 halfVec = normalize(uSunDir + viewDir);
        float spec = pow(max(dot(nrm, halfVec), 0.0), 36.0) * (1.0 - uNightBlend * 0.55);
        baseCol += vec3(0.95, 0.88, 0.72) * spec * (uKind < 0.5 ? 0.55 : 0.35);

        // Night darkening with cool coastal sheen
        baseCol *= mix(1.0, 0.48, uNightBlend);
        gl_FragColor = vec4(baseCol, uKind < 0.5 ? 0.98 : 0.94);
      }
    `,
    transparent: kind !== 'ocean',
    side: THREE.DoubleSide,
  });
}

