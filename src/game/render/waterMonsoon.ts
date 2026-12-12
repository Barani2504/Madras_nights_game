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

  // Wet asphalt drops roughness sharply and boosts environment reflections without daytime glare blowout
  const roadRoughness = 0.78 - wetness * 0.46; // 0.72 dry -> 0.32 heavy monsoon wet sheen
  const roadEnvIntensity = 0.42 + wetness * 0.63;
  const sidewalkRoughness = 0.88 - wetness * 0.28;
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
