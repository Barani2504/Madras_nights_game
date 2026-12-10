/**
 * Graphics Quality Presets & Real-Time GPU Telemetry Definitions
 *
 * Enforces explicit hardware budgets for Low / Medium / High / Ultra / Auto
 * while guaranteeing Software WebGL (SwiftShader / llvmpipe) safely disables
 * shadows, MSAA, and multi-pass bloom without altering scene content.
 */

import type { QualityPreset } from '../types';

export interface QualityPresetSpec {
  id: Exclude<QualityPreset, 'auto'>;
  label: string;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  bloomEnabled: boolean;
  bloomStrengthScale: number;
  maxDynamicLights: number;
  rainScale: number;
  dynamicSkyIbl: boolean;
  farHorizonEnabled: boolean;
  drawCallBudget: number;
}

export const QUALITY_PRESET_SPECS: Record<Exclude<QualityPreset, 'auto'>, QualityPresetSpec> = {
  low: {
    id: 'low',
    label: 'Low (Battery / Integrated)',
    pixelRatioCap: 1.0,
    shadowsEnabled: false,
    shadowMapSize: 1024,
    bloomEnabled: false,
    bloomStrengthScale: 0,
    maxDynamicLights: 4,
    rainScale: 0.45,
    dynamicSkyIbl: false,
    farHorizonEnabled: false,
    drawCallBudget: 350,
  },
  medium: {
    id: 'medium',
    label: 'Medium (60 FPS Balanced)',
    pixelRatioCap: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    bloomEnabled: true,
    bloomStrengthScale: 0.85,
    maxDynamicLights: 6,
    rainScale: 0.8,
    dynamicSkyIbl: true,
    farHorizonEnabled: true,
    drawCallBudget: 700,
  },
  high: {
    id: 'high',
    label: 'High (Realistic PBR)',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    bloomEnabled: true,
    bloomStrengthScale: 1.0,
    maxDynamicLights: 8,
    rainScale: 1.0,
    dynamicSkyIbl: true,
    farHorizonEnabled: true,
    drawCallBudget: 900,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra (Cinematic Madras)',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 4096,
    bloomEnabled: true,
    bloomStrengthScale: 1.12,
    maxDynamicLights: 10,
    rainScale: 1.0,
    dynamicSkyIbl: true,
    farHorizonEnabled: true,
    drawCallBudget: 1200,
  },
};

export function resolveQualityPreset(
  requested: QualityPreset | undefined,
  isSoftwareGl: boolean,
  hardwareConcurrency = 4
): QualityPresetSpec {
  if (isSoftwareGl) {
    return {
      ...QUALITY_PRESET_SPECS.low,
      pixelRatioCap: 1.0,
      shadowsEnabled: false,
      bloomEnabled: false,
      dynamicSkyIbl: false,
    };
  }

  if (!requested || requested === 'auto') {
    const autoTier: Exclude<QualityPreset, 'auto'> =
      hardwareConcurrency >= 8 ? 'high' : hardwareConcurrency >= 4 ? 'medium' : 'low';
    return QUALITY_PRESET_SPECS[autoTier];
  }

  return QUALITY_PRESET_SPECS[requested] ?? QUALITY_PRESET_SPECS.medium;
}

export interface RenderDebugStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  activeLights: number;
  estVramMb: number;
  preset: string;
  isSoftwareGl: boolean;
  solarAltDeg: number;
  solarAzDeg: number;
  colorTempK: number;
  worldXMeters: number;
  worldZMeters: number;
}
