import { BAY_EAST_X, SEA_START_Y } from '../worldData';

const DISTRICT_SPLIT_X = 0;
const DISTRICT_SPLIT_Y = 0;

/**
 * irradianceProbes.ts — Stage 1 Lighting Foundation:
 * Cheap Regional Irradiance & Baked-Looking Light Probe Zones for 1987 Madras.
 *
 * Modulates HemisphereLight (sky/ground bounce), a tinted shadow-fill AmbientLight,
 * and `scene.environmentIntensity` smoothly based on player/camera location and time of day:
 * - Narrow Old Town bazaars & underpasses: deeper sky occlusion + warm terracotta/sodium bounce
 * - Film Street neon strip: vibrant magenta-amber night ambient fill on wet facades
 * - Harbour Row docks & warehouse corridors: cool steel-blue harbour fill + amber pier glow
 * - Marina Beach & Bay of Bengal promenade: bright open coastal sky + warm sand ground bounce
 *
 * Pure, deterministic, zero per-frame allocations.
 */

export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface IrradianceProbeZone {
  id: string;
  name: string;
  /** World-space axis-aligned box center & half-extents (2D sim X / Z). */
  centerX: number;
  centerZ: number;
  halfW: number;
  halfD: number;
  /** Smooth falloff border width in world units. */
  falloff: number;
  /** Sky hemisphere visibility multiplier (< 1 under arches/alleys, > 1 on open beach). */
  skyOcclusion: number;
  /** Ground bounce RGB tint (0..1) during daylight. */
  dayGroundTint: RgbColor;
  /** Ambient shadow-fill RGB tint (0..1) during daylight (keeps shadowed alleys rich, not flat). */
  dayAmbientTint: RgbColor;
  /** Ambient shadow-fill RGB tint (0..1) at night (neon / sodium / coastal moon bounce). */
  nightAmbientTint: RgbColor;
  /** Additional subtle ambient fill strength (0..0.45). */
  ambientFillStrength: number;
  /** Environment IBL reflection intensity multiplier (0.45 in shadowed underpasses .. 1.15 on beach). */
  envIntensityScale: number;
}

export interface EvaluatedIrradiance {
  skyOcclusion: number;
  groundTint: RgbColor;
  ambientColor: RgbColor;
  ambientIntensity: number;
  envIntensityScale: number;
  activeZoneName: string;
}

function hexToRgb01(hex: number): RgbColor {
  return {
    r: ((hex >> 16) & 255) / 255,
    g: ((hex >> 8) & 255) / 255,
    b: (hex & 255) / 255,
  };
}

/**
 * Handcrafted 1987 Madras regional light-probe volumes derived from worldData district bounds.
 */
export const MADRAS_IRRADIANCE_ZONES: readonly IrradianceProbeZone[] = [
  {
    id: 'george_town_bazaar_alley',
    name: 'Old Town Narrow Bazaar',
    centerX: DISTRICT_SPLIT_X * 0.48,
    centerZ: DISTRICT_SPLIT_Y * 0.52,
    halfW: 520,
    halfD: 460,
    falloff: 220,
    skyOcclusion: 0.68,
    dayGroundTint: hexToRgb01(0x7c4e32),
    dayAmbientTint: hexToRgb01(0x523b2c),
    nightAmbientTint: hexToRgb01(0x5c361d),
    ambientFillStrength: 0.26,
    envIntensityScale: 0.62,
  },
  {
    id: 'george_town_overpass_shade',
    name: 'Central Overpass Underpass',
    centerX: DISTRICT_SPLIT_X * 0.78,
    centerZ: DISTRICT_SPLIT_Y * 0.85,
    halfW: 240,
    halfD: 210,
    falloff: 140,
    skyOcclusion: 0.52,
    dayGroundTint: hexToRgb01(0x4a433d),
    dayAmbientTint: hexToRgb01(0x3a4350),
    nightAmbientTint: hexToRgb01(0x4d3522),
    ambientFillStrength: 0.3,
    envIntensityScale: 0.5,
  },
  {
    id: 't_nagar_neon',
    name: 'Film Street Neon Strip',
    centerX: DISTRICT_SPLIT_X + (BAY_EAST_X - DISTRICT_SPLIT_X) * 0.45,
    centerZ: DISTRICT_SPLIT_Y * 0.5,
    halfW: 520,
    halfD: 440,
    falloff: 220,
    skyOcclusion: 0.86,
    dayGroundTint: hexToRgb01(0x6e5646),
    dayAmbientTint: hexToRgb01(0x4f4959),
    nightAmbientTint: hexToRgb01(0x6b2859),
    ambientFillStrength: 0.28,
    envIntensityScale: 0.92,
  },
  {
    id: 'harbour_warehouse_corridor',
    name: 'Harbour Row Warehouses',
    centerX: DISTRICT_SPLIT_X * 0.46,
    centerZ: DISTRICT_SPLIT_Y + (SEA_START_Y - DISTRICT_SPLIT_Y) * 0.52,
    halfW: 540,
    halfD: 420,
    falloff: 220,
    skyOcclusion: 0.72,
    dayGroundTint: hexToRgb01(0x4c5866),
    dayAmbientTint: hexToRgb01(0x334759),
    nightAmbientTint: hexToRgb01(0x28435a),
    ambientFillStrength: 0.24,
    envIntensityScale: 0.74,
  },
  {
    id: 'marina_beach_promenade',
    name: 'Marina Beach Promenade',
    centerX: BAY_EAST_X - 180,
    centerZ: SEA_START_Y * 0.58,
    halfW: 420,
    halfD: 920,
    falloff: 260,
    skyOcclusion: 1.14,
    dayGroundTint: hexToRgb01(0x9a8462),
    dayAmbientTint: hexToRgb01(0x4d7499),
    nightAmbientTint: hexToRgb01(0x223e5e),
    ambientFillStrength: 0.2,
    envIntensityScale: 1.12,
  },
  {
    id: 'south_coast_lighthouse',
    name: 'South Marina Coastline',
    centerX: BAY_EAST_X * 0.52,
    centerZ: SEA_START_Y - 120,
    halfW: 1100,
    halfD: 280,
    falloff: 240,
    skyOcclusion: 1.12,
    dayGroundTint: hexToRgb01(0x8e7c5f),
    dayAmbientTint: hexToRgb01(0x496e91),
    nightAmbientTint: hexToRgb01(0x243b59),
    ambientFillStrength: 0.2,
    envIntensityScale: 1.1,
  },
];

function smoothstep01(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
}

/**
 * Evaluates the influence weight [0..1] of a probe box at world (x, z).
 * Returns 1.0 inside the inner box and smoothly falls off to 0.0 across `zone.falloff`.
 */
export function evaluateProbeZoneWeight(x: number, z: number, zone: IrradianceProbeZone): number {
  const ox = Math.max(0, Math.abs(x - zone.centerX) - zone.halfW);
  const oz = Math.max(0, Math.abs(z - zone.centerZ) - zone.halfD);
  const dist = Math.hypot(ox, oz);
  if (dist <= 0) return 1;
  if (dist >= zone.falloff) return 0;
  return 1 - smoothstep01(dist / Math.max(1e-5, zone.falloff));
}

export function createIrradianceScratch(): EvaluatedIrradiance {
  return {
    skyOcclusion: 1,
    groundTint: { r: 0.35, g: 0.35, b: 0.38 },
    ambientColor: { r: 0.25, g: 0.32, b: 0.42 },
    ambientIntensity: 0.16,
    envIntensityScale: 1,
    activeZoneName: 'Open Madras Street',
  };
}

/**
 * Blends regional irradiance probe zones + time-of-day ambient fill at `(x, z)`.
 * Pure, deterministic, zero per-frame allocations when `out` is provided.
 */
export function evaluateIrradianceAt(
  x: number,
  z: number,
  daylight: number,
  nightStrength: number,
  wetness: number,
  zones: readonly IrradianceProbeZone[] = MADRAS_IRRADIANCE_ZONES,
  out: EvaluatedIrradiance = createIrradianceScratch()
): EvaluatedIrradiance {
  const day = Math.max(0, Math.min(1, daylight));
  const night = Math.max(0, Math.min(1, nightStrength));
  const wet = Math.max(0, Math.min(1, wetness));

  // Baseline open-city Madras ambient values
  const baseSkyOcc = 1.0;
  const baseGrR = 0.42 * day + 0.18 * (1 - day);
  const baseGrG = 0.38 * day + 0.2 * (1 - day);
  const baseGrB = 0.34 * day + 0.26 * (1 - day);
  const baseAmbR = 0.32 * day + 0.16 * night;
  const baseAmbG = 0.38 * day + 0.22 * night;
  const baseAmbB = 0.48 * day + 0.34 * night;
  const baseAmbInt = 0.16 + 0.08 * night;
  const baseEnv = 0.96;

  let wSum = 0;
  let skyOccAcc = 0;
  let grR = 0;
  let grG = 0;
  let grB = 0;
  let ambR = 0;
  let ambG = 0;
  let ambB = 0;
  let ambIntAcc = 0;
  let envAcc = 0;

  let dominantWeight = 0.18;
  let dominantName = 'Open Madras Street';

  for (let i = 0; i < zones.length; i++) {
    const zone = zones[i];
    const w = evaluateProbeZoneWeight(x, z, zone);
    if (w <= 0.001) continue;

    wSum += w;
    skyOccAcc += zone.skyOcclusion * w;

    // Ground bounce darkens slightly when wet and shifts slightly cooler at night
    const wetDark = 1 - wet * 0.18;
    grR += zone.dayGroundTint.r * wetDark * w;
    grG += zone.dayGroundTint.g * wetDark * w;
    grB += zone.dayGroundTint.b * wetDark * w;

    // Interpolate probe ambient fill between daylight bounce & night neon/sodium bounce
    const zAmbR = zone.dayAmbientTint.r * (1 - night) + zone.nightAmbientTint.r * night;
    const zAmbG = zone.dayAmbientTint.g * (1 - night) + zone.nightAmbientTint.g * night;
    const zAmbB = zone.dayAmbientTint.b * (1 - night) + zone.nightAmbientTint.b * night;
    ambR += zAmbR * w;
    ambG += zAmbG * w;
    ambB += zAmbB * w;
    ambIntAcc += zone.ambientFillStrength * w;
    envAcc += zone.envIntensityScale * w;

    if (w > dominantWeight) {
      dominantWeight = w;
      dominantName = zone.name;
    }
  }

  const blend = Math.min(1, wSum);
  const invW = wSum > 1e-4 ? 1 / wSum : 0;

  out.skyOcclusion = baseSkyOcc * (1 - blend) + skyOccAcc * invW * blend;
  out.groundTint.r = baseGrR * (1 - blend) + grR * invW * blend;
  out.groundTint.g = baseGrG * (1 - blend) + grG * invW * blend;
  out.groundTint.b = baseGrB * (1 - blend) + grB * invW * blend;
  out.ambientColor.r = baseAmbR * (1 - blend) + ambR * invW * blend;
  out.ambientColor.g = baseAmbG * (1 - blend) + ambG * invW * blend;
  out.ambientColor.b = baseAmbB * (1 - blend) + ambB * invW * blend;
  // Wet streets reflect slightly more ambient night bounce
  out.ambientIntensity =
    (baseAmbInt * (1 - blend) + ambIntAcc * invW * blend) * (1 + wet * night * 0.16);
  out.envIntensityScale = baseEnv * (1 - blend) + envAcc * invW * blend;
  out.activeZoneName = dominantName;

  return out;
}
