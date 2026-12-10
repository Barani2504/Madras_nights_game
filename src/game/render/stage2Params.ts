import type { WeatherKind } from '../systems/environment';
import type { QualityPreset } from '../types';

/**
 * stage2Params.ts — Stage 2 Screen-Space Realism:
 * Pure, deterministic, zero-GC parameter & math helpers for Horizon GTAO
 * and Wet-Road / Monsoon Puddle Screen-Space Reflections (SSR).
 *
 * Kept separate from the lazy-loaded GPU pass (`stage2PostFx.ts`) so unit tests
 * and quality-tier logic never force-pull heavy post-processing shaders into the main chunk.
 */

export interface Stage2AoParams {
  enabled: boolean;
  /** World-space occlusion sample radius in Madras world units (13.5 wu = 1 m). */
  radius: number;
  /** AO darkening intensity [0..1]. */
  intensity: number;
  /** Horizon slice directions around each pixel (2 Med, 3 High, 4 Ultra). */
  directions: number;
  /** Steps marched per direction (3 Med, 4 High, 5 Ultra). */
  steps: number;
  /** Internal RT resolution multiplier (0.5 Med, 0.67 High, 0.85 Ultra). */
  resolutionScale: number;
  /** View-space depth where AO starts fading out (wu). */
  fadeStart: number;
  /** View-space depth where AO reaches 0 (wu, prevents darkening sky/horizon). */
  fadeEnd: number;
  /** Depth sensitivity for separable bilateral edge-preserving blur. */
  depthSharpness: number;
}

export interface Stage2SsrParams {
  enabled: boolean;
  /** Effective road/puddle wetness [0..1]. */
  wetness: number;
  /** Composite reflection blend intensity [0..0.92]. */
  strength: number;
  /** Puddle noise cutoff threshold (lower = larger rainwater puddles). */
  puddleThreshold: number;
  /** Animated raindrop ripple normal perturbation strength (0 when dry). */
  rainRippleAmp: number;
  /** Max screen-space march distance in world units (~31 m). */
  maxDistance: number;
  /** View-space depth hit thickness tolerance (wu). */
  thickness: number;
  /** Raymarch step count (10 Med, 16 High, 24 Ultra). */
  steps: number;
  /** Internal RT resolution multiplier (0.5 Med, 0.65 High, 0.85 Ultra). */
  resolutionScale: number;
}

export function createStage2AoScratch(): Stage2AoParams {
  return {
    enabled: false,
    radius: 16.5,
    intensity: 0,
    directions: 0,
    steps: 0,
    resolutionScale: 0,
    fadeStart: 1150,
    fadeEnd: 1750,
    depthSharpness: 0.18,
  };
}

export function createStage2SsrScratch(): Stage2SsrParams {
  return {
    enabled: false,
    wetness: 0,
    strength: 0,
    puddleThreshold: 0.72,
    rainRippleAmp: 0,
    maxDistance: 420,
    thickness: 14,
    steps: 0,
    resolutionScale: 0,
  };
}

/**
 * Computes quality-scaled Horizon GTAO parameters obeying the 13.5 wu/m scale contract.
 * Zero allocations when `out` is provided.
 */
export function computeStage2AoParams(
  presetId: Exclude<QualityPreset, 'auto'>,
  resolutionScale: number,
  steps: number,
  enabled: boolean,
  out: Stage2AoParams = createStage2AoScratch()
): Stage2AoParams {
  if (!enabled || resolutionScale <= 0 || steps <= 0) {
    out.enabled = false;
    out.intensity = 0;
    out.directions = 0;
    out.steps = 0;
    out.resolutionScale = 0;
    return out;
  }

  out.enabled = true;
  out.radius = 16.5; // ~1.22 m world radius: grounds tires, Kai's shoes, curbs & doorways
  out.intensity = presetId === 'ultra' ? 0.86 : presetId === 'high' ? 0.78 : 0.68;
  out.directions = presetId === 'ultra' ? 4 : presetId === 'high' ? 3 : 2;
  out.steps = Math.max(2, Math.min(6, Math.round(steps)));
  out.resolutionScale = Math.max(0.35, Math.min(1.0, resolutionScale));
  out.fadeStart = 1150;
  out.fadeEnd = 1750;
  out.depthSharpness = 0.18;
  return out;
}

/**
 * Computes weather- and time-of-day-coupled Wet-Road Screen-Space Reflection parameters.
 * Dry daytime tarmac gets only faint grazing sheen; monsoon nights turn puddles into vivid neon mirrors.
 */
export function computeWetSsrParams(
  wetness: number,
  nightStrength: number,
  weather: WeatherKind,
  enabled: boolean,
  steps: number,
  resolutionScale: number,
  out: Stage2SsrParams = createStage2SsrScratch()
): Stage2SsrParams {
  if (!enabled || resolutionScale <= 0 || steps <= 0) {
    out.enabled = false;
    out.wetness = 0;
    out.strength = 0;
    out.puddleThreshold = 1.0;
    out.rainRippleAmp = 0;
    out.steps = 0;
    out.resolutionScale = 0;
    return out;
  }

  const wet = Math.max(0, Math.min(1, wetness));
  const night = Math.max(0, Math.min(1, nightStrength));

  out.enabled = true;
  out.wetness = wet;
  out.strength = Math.min(0.92, 0.16 + wet * 0.54 + night * wet * 0.18);
  out.puddleThreshold = Math.max(0.12, 0.72 - wet * 0.56);
  out.rainRippleAmp =
    weather === 'heavy_monsoon' ? 0.018 : weather === 'drizzle' ? 0.008 : 0.0;
  out.maxDistance = 420;
  out.thickness = 14.0;
  out.steps = Math.max(6, Math.min(32, Math.round(steps)));
  out.resolutionScale = Math.max(0.35, Math.min(1.0, resolutionScale));
  return out;
}

/**
 * Edge-preserving bilateral depth weight [0..1] used by the separable AO blur.
 */
export function computeBilateralDepthWeight(
  centerDepth: number,
  sampleDepth: number,
  sharpness = 0.18
): number {
  const diff = Math.abs(centerDepth - sampleDepth);
  return Math.exp(-diff * Math.max(0.001, sharpness));
}

/**
 * Deterministic procedural monsoon puddle coverage [0..1] at world `(x, z)` for a given `wetness`.
 * Mirrors the GLSL `evaluatePuddleMask` function in `stage2PostFx.ts` so puddles expand smoothly
 * from dry tarmac (0) through drizzle to heavy monsoon rainwater sheets.
 */
export function evaluatePuddleMask(worldX: number, worldZ: number, wetness: number): number {
  const wet = Math.max(0, Math.min(1, wetness));
  if (wet <= 0.02) return 0;

  // Multi-octave organic trigonometric field (zero Math.random, seamless across entire Madras map)
  const n1 = Math.sin(worldX * 0.021 + 0.7) * Math.cos(worldZ * 0.019 - 0.4);
  const n2 = Math.sin((worldX * 0.037 - worldZ * 0.031) + 1.9) * 0.5;
  const n3 = Math.cos((worldX * 0.013 + worldZ * 0.043) - 1.1) * 0.35;
  const field = 0.5 + (n1 + n2 + n3) * 0.27; // normalized ~[0..1]

  const threshold = Math.max(0.12, 0.72 - wet * 0.56);
  const edgeWidth = 0.18;
  const t = Math.max(0, Math.min(1, (field - threshold) / edgeWidth));
  const puddle = t * t * (3 - 2 * t);
  // Even outside deep puddles, heavy monsoon leaves a thin wet film across the entire asphalt
  const film = Math.max(0, wet - 0.35) * 0.55;
  return Math.min(1, Math.max(puddle * wet, film));
}

export function formatStage2Label(ssaoEnabled: boolean, ssrEnabled: boolean): string {
  if (ssaoEnabled && ssrEnabled) return 'GTAO + Wet SSR';
  if (ssaoEnabled) return 'GTAO';
  if (ssrEnabled) return 'Wet SSR';
  return 'OFF';
}
