import type { WeatherKind } from './environment';

/**
 * weatherAtmosphere.ts — Stage 4 Deterministic 1987 Madras Monsoon Weather & Atmosphere Model
 *
 * Pure, zero-allocation, SeededRng/analytical atmospheric physics for Northeast Monsoon Madras:
 *  - Smooth continuous transitions for cloudCover, rainIntensity, fogHumidity, and wind gusts
 *  - Physically asymmetric road wetness: fast downpour soaking + slow solar-driven evaporation
 *    so streets remain glossy for wet SSR long after a monsoon squall clears
 *  - Moving cumulus/monsoon cloud-shadow attenuation across the 1.54 km city
 *  - Smooth sodium-vapor streetlamp twilight warm-up + daytime storm headlight activation
 *  - Distance-delayed flash-to-bang thunder timing (d / 343 m/s) coupled to lightning cells
 */

export interface WeatherTransitionTargets {
  readonly cloudCover: number;
  readonly rainIntensity: number;
  readonly fogHumidity: number;
  readonly baseWindKmh: number;
  readonly targetWetness: number;
}

export interface WindGustSample {
  speedKmh: number;
  angleRad: number;
  windX: number;
  windZ: number;
}

export interface StormThunderState {
  lastStrikeCycle: number;
  stormCellDistanceMeters: number;
  stormCellAzimuthRad: number;
  pendingThunderDelaySec: number;
  pendingThunderIntensity: number;
}

export function createStormThunderState(): StormThunderState {
  return {
    lastStrikeCycle: -1,
    stormCellDistanceMeters: 620,
    stormCellAzimuthRad: 0.85,
    pendingThunderDelaySec: -1,
    pendingThunderIntensity: 0,
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / Math.max(1e-5, edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Target atmospheric parameters for each Madras Northeast Monsoon weather regime.
 */
export function computeWeatherTargets(weather: WeatherKind): WeatherTransitionTargets {
  if (weather === 'heavy_monsoon') {
    return {
      cloudCover: 0.96,
      rainIntensity: 1.0,
      fogHumidity: 0.94,
      baseWindKmh: 54,
      targetWetness: 1.0,
    };
  }
  if (weather === 'drizzle') {
    return {
      cloudCover: 0.64,
      rainIntensity: 0.5,
      fogHumidity: 0.62,
      baseWindKmh: 26,
      targetWetness: 0.72,
    };
  }
  return {
    cloudCover: 0.24,
    rainIntensity: 0.0,
    fogHumidity: 0.28,
    baseWindKmh: 12,
    targetWetness: 0.14,
  };
}

/**
 * Asymmetric wetness integrator:
 *  - Rain soaks tarmac rapidly (0.12..0.34 / s)
 *  - Post-rain evaporation is much slower and speeds up under midday tropical sun (0.014..0.044 / s)
 */
export function stepAsymmetricWetness(
  currentWetness: number,
  rainIntensity: number,
  daylight: number,
  dt: number
): number {
  const safeDt = Math.max(0, Math.min(0.25, dt));
  const rain = clamp01(rainIntensity);
  const sun = clamp01(daylight);

  if (rain > 0.04) {
    const targetWet = clamp01(0.45 + rain * 0.55);
    const soakRate = 0.12 + rain * 0.24;
    if (currentWetness < targetWet) {
      return Math.min(targetWet, currentWetness + (targetWet - currentWetness) * Math.min(1, safeDt * soakRate * 2.5));
    }
    return currentWetness + (targetWet - currentWetness) * Math.min(1, safeDt * 0.08);
  }

  // Slow post-rain evaporation down to humid coastal residual sheen (~0.14)
  const dryFloor = 0.14;
  if (currentWetness <= dryFloor) return dryFloor;
  const evapRate = 0.014 + sun * 0.03;
  return Math.max(dryFloor, currentWetness - evapRate * safeDt);
}

/**
 * Deterministic multi-harmonic Bay of Bengal Northeast Monsoon wind gust evaluator.
 * Prevailing NE monsoon blows inland from the Bay of Bengal (-X / +Z).
 */
export function computeWindGust(
  baseWindKmh: number,
  worldTime: number,
  weather: WeatherKind,
  out: WindGustSample = { speedKmh: 12, angleRad: 2.55, windX: -10, windZ: 6 }
): WindGustSample {
  const gustAmp = weather === 'heavy_monsoon' ? 18 : weather === 'drizzle' ? 7 : 3;
  const wave =
    Math.sin(worldTime * 0.37) * 0.55 +
    Math.sin(worldTime * 0.91 + 1.3) * 0.3 +
    Math.cos(worldTime * 1.73 + 0.4) * 0.15;
  const speedKmh = Math.max(4, baseWindKmh + wave * gustAmp);
  // Prevailing NE monsoon vector (~2.52 rad: blowing WSW inland from Bay of Bengal)
  const angleRad = 2.52 + Math.sin(worldTime * 0.19) * 0.22 + Math.cos(worldTime * 0.47) * 0.09;
  out.speedKmh = speedKmh;
  out.angleRad = angleRad;
  out.windX = Math.cos(angleRad) * speedKmh;
  out.windZ = Math.sin(angleRad) * speedKmh;
  return out;
}

/**
 * Moving deterministic 2-octave cloud shadow attenuation factor in [0.66..1.0].
 * Subtly dims direct sunlight as monsoon cumulus decks drift over Madras districts.
 */
export function computeDynamicCloudShadow(
  worldX: number,
  worldZ: number,
  worldTime: number,
  cloudCover: number
): number {
  const cover = clamp01(cloudCover);
  if (cover < 0.15) return 1.0;

  const driftX = worldX * 0.00055 + worldTime * 0.065;
  const driftZ = worldZ * 0.00055 - worldTime * 0.032;
  const octave1 = Math.sin(driftX) * Math.cos(driftZ * 0.85);
  const octave2 = Math.sin(driftX * 1.9 + 1.7 + driftZ * 1.3) * 0.45;
  const cloudPatch = smoothstep(-0.35, 0.75, octave1 * 0.7 + octave2 * 0.5);
  const maxDarkening = 0.34 * smoothstep(0.15, 0.95, cover);
  return 1.0 - cloudPatch * maxDarkening;
}

/**
 * Smooth continuous 1987 Madras sodium-vapor streetlamp & traffic headlight activation curve [0.25..1.0].
 * Activates smoothly during dusk/dawn twilight AND turns on daytime headlights/lamps during heavy monsoon squalls.
 */
export function computeTwilightLampWarmup(
  clockHours: number,
  weather: WeatherKind,
  cloudCover: number
): number {
  const h = ((clockHours % 24) + 24) % 24;
  const cover = clamp01(cloudCover);

  // Daytime storm baseline: clear daytime keeps lamps/windows off; dark monsoon squalls activate headlights
  const stormBoost = weather === 'heavy_monsoon' ? 0.32 : weather === 'drizzle' ? 0.12 : 0;
  const dayBaseline = Math.min(0.56, 0.12 + stormBoost * (0.55 + cover * 0.45));

  if (h >= 5.0 && h < 7.4) {
    // Dawn smooth cool-down from 1.0 -> dayBaseline
    const t = smoothstep(5.1, 7.2, h);
    return 1.0 + (dayBaseline - 1.0) * t;
  }
  if (h >= 7.4 && h < 17.2) {
    return dayBaseline;
  }
  if (h >= 17.2 && h < 19.6) {
    // Dusk sodium-vapor warm-up from dayBaseline -> 1.0
    const t = smoothstep(17.3, 19.4, h);
    return dayBaseline + (1.0 - dayBaseline) * t;
  }
  return 1.0;
}

/**
 * Physical speed-of-sound flash-to-bang thunder delay in warm humid Madras air (~343 m/s).
 */
export function computeThunderDelaySec(distanceMeters: number): number {
  const clampedDist = Math.max(85, Math.min(3500, distanceMeters));
  return clampedDist / 343;
}

/**
 * Deterministic storm-cell thunder scheduler synchronized with the 11.5 s monsoon lightning period.
 * Returns thunder clap intensity [0..1] on the exact tick the acoustic shockwave arrives, else 0.
 */
export function stepStormThunderTrigger(
  weather: WeatherKind,
  worldTime: number,
  dt: number,
  state: StormThunderState
): number {
  if (weather !== 'heavy_monsoon') {
    state.pendingThunderDelaySec = -1;
    state.pendingThunderIntensity = 0;
    return 0;
  }

  const period = 11.5;
  const cycle = Math.floor(worldTime / period);
  const localT = worldTime - cycle * period;

  if (cycle !== state.lastStrikeCycle && localT < 0.4) {
    state.lastStrikeCycle = cycle;
    // Deterministic cell distance (280 m .. 1,280 m) & compass azimuth over Bay of Bengal / city
    const hash = Math.sin(cycle * 12.9898 + 78.233) * 43758.5453;
    const u = hash - Math.floor(hash);
    const hash2 = Math.sin(cycle * 93.9898 + 19.19) * 19341.123;
    const v = hash2 - Math.floor(hash2);
    state.stormCellDistanceMeters = 280 + u * 1000;
    state.stormCellAzimuthRad = v * Math.PI * 2;
    state.pendingThunderDelaySec = computeThunderDelaySec(state.stormCellDistanceMeters);
    state.pendingThunderIntensity = clamp01(1.15 - state.stormCellDistanceMeters / 1500);
  }

  if (state.pendingThunderDelaySec >= 0) {
    state.pendingThunderDelaySec -= Math.max(0, dt);
    if (state.pendingThunderDelaySec <= 0) {
      const intensity = state.pendingThunderIntensity;
      state.pendingThunderDelaySec = -1;
      state.pendingThunderIntensity = 0;
      return intensity;
    }
  }

  return 0;
}
