/**
 * Graphics Quality Presets & Real-Time GPU Telemetry Definitions (Stage 1 Lighting Foundation)
 *
 * Enforces explicit hardware budgets for Low / Medium / High / Ultra / Auto
 * while guaranteeing Software WebGL (SwiftShader / llvmpipe) and Low tier stay
 * completely lightweight (zero extra shadow cascades, soft shadows, or bloom passes).
 */

import type { GraphicsEffectToggles, QualityPreset } from '../types';

export interface QualityPresetSpec {
  id: Exclude<QualityPreset, 'auto'>;
  label: string;
  pixelRatioCap: number;
  shadowsEnabled: boolean;
  /** Per-cascade shadow map resolution: 4096 Ultra, 2048 High, 1024 Medium, 0 Low/SoftGL. */
  shadowMapSize: number;
  /** True when 3-cascade CSM is active for sun/moon shadows (Medium / High / Ultra). */
  cascadedShadowsEnabled: boolean;
  /** Cascade count when CSM is active (3 on Medium/High/Ultra, 0 on Low/SoftGL). */
  csmCascades: number;
  /** Contact-hardening PCSS-style soft shadow filtering (High / Ultra only). */
  softShadowsEnabled: boolean;
  /** 100+ night city lights (instanced road light-pool decals + glow sprites + prioritized point pool). */
  nightCityLightsEnabled: boolean;
  /** Regional irradiance probe zones + ambient bounce tinting. */
  irradianceProbesEnabled: boolean;
  /** Stage 2: Depth-based horizon ambient occlusion (GTAO). */
  ssaoEnabled: boolean;
  /** Stage 2: AO internal resolution scale (0 Low, 0.5 Med, 0.67 High, 0.85 Ultra). */
  ssaoResolutionScale: number;
  /** Stage 2: AO march steps per direction (0 Low, 3 Med, 4 High, 5 Ultra). */
  ssaoSteps: number;
  /** Stage 2: Wet-road & monsoon puddle screen-space reflections (SSR). */
  ssrEnabled: boolean;
  /** Stage 2: SSR internal resolution scale (0 Low, 0.5 Med, 0.65 High, 0.85 Ultra). */
  ssrResolutionScale: number;
  /** Stage 2: SSR screen-space raymarch steps (0 Low, 10 Med, 16 High, 24 Ultra). */
  ssrSteps: number;
  /** Stage 3: Screen-space height-based exponential volumetric coastal fog & Mie haze. */
  volumetricFogEnabled: boolean;
  /** Stage 3: Radial screen-space sun/moon crepuscular light shafts (god rays). */
  godRaysEnabled: boolean;
  /** Stage 3: Volumetric & god-ray render target resolution scale (0 Low, 0.45 Med, 0.55 High, 0.7 Ultra). */
  volumetricResolutionScale: number;
  /** Stage 3: Radial god-ray march steps (0 Low, 12 Med, 18 High, 24 Ultra). */
  godRaySteps: number;
  /** Stage 3: GPU vertex-shader monsoon wind sway & frond flutter on coastal palm trees. */
  windFoliageEnabled: boolean;
  /** Stage 4: 3D ray-box interior parallax rooms inside building facade windows. */
  interiorParallaxEnabled: boolean;
  /** Stage 4: Procedural road wet-puddle ripples & street-base wall weathering micro-detail. */
  surfaceMicroDetailEnabled: boolean;
  /** Stage 4: Instanced Madras road wear decals & dynamic explosion/combat scorch marks. */
  worldDecalsEnabled: boolean;
  /** Stage 4: Static street wear decal budget (0 Low/SoftGL, 120 Med, 260 High, 420 Ultra). */
  maxStaticDecals: number;
  /** Stage 4: Dynamic scorch/impact decal ring-buffer budget (0 Low/SoftGL, 32 Med, 64 High, 96 Ultra). */
  maxDynamicDecals: number;
  /** Stage 5: Neighborhood-clamped Temporal Anti-Aliasing resolve (High / Ultra). */
  taaEnabled: boolean;
  /** Stage 5: Camera-velocity & speed-coupled motion blur (Medium / High / Ultra). */
  motionBlurEnabled: boolean;
  /** Stage 5: Motion blur tap count (0 Low, 5 Med, 7 High, 9 Ultra). */
  motionBlurSamples: number;
  /** Stage 5: Cinematic Depth-of-Field bokeh focused on Kai / vehicle (High / Ultra). */
  dofEnabled: boolean;
  /** Stage 5: Depth-of-Field bokeh disc samples (0 Low/Med, 6 High, 8 Ultra). */
  dofSamples: number;
  /** Stage 5: 1987 Madras 3D filmic color grading LUT & anamorphic lens streaks (Med / High / Ultra). */
  colorLutEnabled: boolean;
  bloomEnabled: boolean;
  bloomStrengthScale: number;
  /** Active real-time Three.js PointLight budget (Low=4, Medium=8, High=10, Ultra=12). */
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
    shadowMapSize: 0,
    cascadedShadowsEnabled: false,
    csmCascades: 0,
    softShadowsEnabled: false,
    nightCityLightsEnabled: false,
    irradianceProbesEnabled: false,
    ssaoEnabled: false,
    ssaoResolutionScale: 0,
    ssaoSteps: 0,
    ssrEnabled: false,
    ssrResolutionScale: 0,
    ssrSteps: 0,
    volumetricFogEnabled: false,
    godRaysEnabled: false,
    volumetricResolutionScale: 0,
    godRaySteps: 0,
    windFoliageEnabled: false,
    interiorParallaxEnabled: false,
    surfaceMicroDetailEnabled: false,
    worldDecalsEnabled: false,
    maxStaticDecals: 0,
    maxDynamicDecals: 0,
    taaEnabled: false,
    motionBlurEnabled: false,
    motionBlurSamples: 0,
    dofEnabled: false,
    dofSamples: 0,
    colorLutEnabled: false,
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
    label: 'Medium (30+ FPS Balanced)',
    pixelRatioCap: 1.5,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    cascadedShadowsEnabled: true,
    csmCascades: 3,
    softShadowsEnabled: false,
    nightCityLightsEnabled: true,
    irradianceProbesEnabled: true,
    ssaoEnabled: true,
    ssaoResolutionScale: 0.5,
    ssaoSteps: 3,
    ssrEnabled: true,
    ssrResolutionScale: 0.5,
    ssrSteps: 10,
    volumetricFogEnabled: true,
    godRaysEnabled: true,
    volumetricResolutionScale: 0.45,
    godRaySteps: 12,
    windFoliageEnabled: true,
    interiorParallaxEnabled: true,
    surfaceMicroDetailEnabled: true,
    worldDecalsEnabled: true,
    maxStaticDecals: 120,
    maxDynamicDecals: 32,
    taaEnabled: false,
    motionBlurEnabled: true,
    motionBlurSamples: 5,
    dofEnabled: false,
    dofSamples: 0,
    colorLutEnabled: true,
    bloomEnabled: true,
    bloomStrengthScale: 0.85,
    maxDynamicLights: 8,
    rainScale: 0.8,
    dynamicSkyIbl: true,
    farHorizonEnabled: true,
    drawCallBudget: 700,
  },
  high: {
    id: 'high',
    label: 'High (60 FPS Modern PBR)',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 2048,
    cascadedShadowsEnabled: true,
    csmCascades: 3,
    softShadowsEnabled: true,
    nightCityLightsEnabled: true,
    irradianceProbesEnabled: true,
    ssaoEnabled: true,
    ssaoResolutionScale: 0.67,
    ssaoSteps: 4,
    ssrEnabled: true,
    ssrResolutionScale: 0.65,
    ssrSteps: 16,
    volumetricFogEnabled: true,
    godRaysEnabled: true,
    volumetricResolutionScale: 0.55,
    godRaySteps: 18,
    windFoliageEnabled: true,
    interiorParallaxEnabled: true,
    surfaceMicroDetailEnabled: true,
    worldDecalsEnabled: true,
    maxStaticDecals: 260,
    maxDynamicDecals: 64,
    taaEnabled: true,
    motionBlurEnabled: true,
    motionBlurSamples: 7,
    dofEnabled: true,
    dofSamples: 6,
    colorLutEnabled: true,
    bloomEnabled: true,
    bloomStrengthScale: 1.0,
    maxDynamicLights: 10,
    rainScale: 1.0,
    dynamicSkyIbl: true,
    farHorizonEnabled: true,
    drawCallBudget: 950,
  },
  ultra: {
    id: 'ultra',
    label: 'Ultra (Cinematic Madras)',
    pixelRatioCap: 2.0,
    shadowsEnabled: true,
    shadowMapSize: 4096,
    cascadedShadowsEnabled: true,
    csmCascades: 3,
    softShadowsEnabled: true,
    nightCityLightsEnabled: true,
    irradianceProbesEnabled: true,
    ssaoEnabled: true,
    ssaoResolutionScale: 0.85,
    ssaoSteps: 5,
    ssrEnabled: true,
    ssrResolutionScale: 0.85,
    ssrSteps: 24,
    volumetricFogEnabled: true,
    godRaysEnabled: true,
    volumetricResolutionScale: 0.7,
    godRaySteps: 24,
    windFoliageEnabled: true,
    interiorParallaxEnabled: true,
    surfaceMicroDetailEnabled: true,
    worldDecalsEnabled: true,
    maxStaticDecals: 420,
    maxDynamicDecals: 96,
    taaEnabled: true,
    motionBlurEnabled: true,
    motionBlurSamples: 9,
    dofEnabled: true,
    dofSamples: 8,
    colorLutEnabled: true,
    bloomEnabled: true,
    bloomStrengthScale: 1.12,
    maxDynamicLights: 12,
    rainScale: 1.0,
    dynamicSkyIbl: true,
    farHorizonEnabled: true,
    drawCallBudget: 1250,
  },
};

export function resolveQualityPreset(
  requested: QualityPreset | undefined,
  isSoftwareGl: boolean,
  hardwareConcurrency = 4,
  overrides?: GraphicsEffectToggles
): QualityPresetSpec {
  if (isSoftwareGl) {
    return {
      ...QUALITY_PRESET_SPECS.low,
      pixelRatioCap: 1.0,
      shadowsEnabled: false,
      shadowMapSize: 0,
      cascadedShadowsEnabled: false,
      csmCascades: 0,
      softShadowsEnabled: false,
      nightCityLightsEnabled: false,
      irradianceProbesEnabled: false,
      ssaoEnabled: false,
      ssaoResolutionScale: 0,
      ssaoSteps: 0,
      ssrEnabled: false,
      ssrResolutionScale: 0,
      ssrSteps: 0,
      volumetricFogEnabled: false,
      godRaysEnabled: false,
      volumetricResolutionScale: 0,
      godRaySteps: 0,
      windFoliageEnabled: false,
      interiorParallaxEnabled: false,
      surfaceMicroDetailEnabled: false,
      worldDecalsEnabled: false,
      maxStaticDecals: 0,
      maxDynamicDecals: 0,
      taaEnabled: false,
      motionBlurEnabled: false,
      motionBlurSamples: 0,
      dofEnabled: false,
      dofSamples: 0,
      colorLutEnabled: false,
      bloomEnabled: false,
      dynamicSkyIbl: false,
    };
  }

  let base: QualityPresetSpec;
  if (!requested || requested === 'auto') {
    const autoTier: Exclude<QualityPreset, 'auto'> =
      hardwareConcurrency >= 8 ? 'high' : hardwareConcurrency >= 4 ? 'medium' : 'low';
    base = QUALITY_PRESET_SPECS[autoTier];
  } else {
    base = QUALITY_PRESET_SPECS[requested] ?? QUALITY_PRESET_SPECS.medium;
  }

  if (!overrides) {
    return base;
  }

  const cascadedShadowsEnabled =
    typeof overrides.cascadedShadows === 'boolean'
      ? overrides.cascadedShadows
      : base.cascadedShadowsEnabled;
  const shadowsEnabled = cascadedShadowsEnabled;
  const shadowMapSize = shadowsEnabled
    ? base.shadowMapSize > 0
      ? base.shadowMapSize
      : 1024
    : 0;
  // Soft PCSS shadows require active shadows and are disabled if shadows are off
  const softShadowsEnabled =
    shadowsEnabled &&
    (typeof overrides.softShadows === 'boolean' ? overrides.softShadows : base.softShadowsEnabled);
  const nightCityLightsEnabled =
    typeof overrides.nightCityLights === 'boolean'
      ? overrides.nightCityLights
      : base.nightCityLightsEnabled;
  const irradianceProbesEnabled =
    typeof overrides.irradianceProbes === 'boolean'
      ? overrides.irradianceProbes
      : base.irradianceProbesEnabled;
  const ssaoEnabled =
    typeof overrides.ssao === 'boolean' ? overrides.ssao : base.ssaoEnabled;
  const ssaoResolutionScale = ssaoEnabled
    ? base.ssaoResolutionScale > 0
      ? base.ssaoResolutionScale
      : 0.5
    : 0;
  const ssaoSteps = ssaoEnabled ? (base.ssaoSteps > 0 ? base.ssaoSteps : 3) : 0;
  const ssrEnabled =
    typeof overrides.ssr === 'boolean' ? overrides.ssr : base.ssrEnabled;
  const ssrResolutionScale = ssrEnabled
    ? base.ssrResolutionScale > 0
      ? base.ssrResolutionScale
      : 0.5
    : 0;
  const ssrSteps = ssrEnabled ? (base.ssrSteps > 0 ? base.ssrSteps : 10) : 0;
  const volumetricFogEnabled =
    typeof overrides.volumetricFog === 'boolean'
      ? overrides.volumetricFog
      : base.volumetricFogEnabled;
  const godRaysEnabled =
    typeof overrides.godRays === 'boolean' ? overrides.godRays : base.godRaysEnabled;
  const anyVolumetric = volumetricFogEnabled || godRaysEnabled;
  const volumetricResolutionScale = anyVolumetric
    ? base.volumetricResolutionScale > 0
      ? base.volumetricResolutionScale
      : 0.45
    : 0;
  const godRaySteps = godRaysEnabled ? (base.godRaySteps > 0 ? base.godRaySteps : 12) : 0;
  const windFoliageEnabled =
    typeof overrides.windFoliage === 'boolean'
      ? overrides.windFoliage
      : base.windFoliageEnabled;
  const interiorParallaxEnabled =
    typeof overrides.interiorParallax === 'boolean'
      ? overrides.interiorParallax
      : base.interiorParallaxEnabled;
  const surfaceMicroDetailEnabled = interiorParallaxEnabled;
  const worldDecalsEnabled =
    typeof overrides.worldDecals === 'boolean'
      ? overrides.worldDecals
      : base.worldDecalsEnabled;
  const maxStaticDecals = worldDecalsEnabled
    ? base.maxStaticDecals > 0
      ? base.maxStaticDecals
      : 120
    : 0;
  const maxDynamicDecals = worldDecalsEnabled
    ? base.maxDynamicDecals > 0
      ? base.maxDynamicDecals
      : 32
    : 0;
  const taaEnabled =
    typeof overrides.taa === 'boolean' ? overrides.taa : base.taaEnabled;
  const motionBlurEnabled =
    typeof overrides.motionBlur === 'boolean' ? overrides.motionBlur : base.motionBlurEnabled;
  const motionBlurSamples = motionBlurEnabled
    ? base.motionBlurSamples > 0
      ? base.motionBlurSamples
      : 5
    : 0;
  const dofEnabled =
    typeof overrides.depthOfField === 'boolean' ? overrides.depthOfField : base.dofEnabled;
  const dofSamples = dofEnabled ? (base.dofSamples > 0 ? base.dofSamples : 6) : 0;
  const colorLutEnabled =
    typeof overrides.colorLut === 'boolean' ? overrides.colorLut : base.colorLutEnabled;
  const bloomEnabled =
    typeof overrides.bloom === 'boolean' ? overrides.bloom : base.bloomEnabled;

  return {
    ...base,
    shadowsEnabled,
    shadowMapSize,
    cascadedShadowsEnabled,
    csmCascades: cascadedShadowsEnabled ? 3 : 0,
    softShadowsEnabled,
    nightCityLightsEnabled,
    irradianceProbesEnabled,
    ssaoEnabled,
    ssaoResolutionScale,
    ssaoSteps,
    ssrEnabled,
    ssrResolutionScale,
    ssrSteps,
    volumetricFogEnabled,
    godRaysEnabled,
    volumetricResolutionScale,
    godRaySteps,
    windFoliageEnabled,
    interiorParallaxEnabled,
    surfaceMicroDetailEnabled,
    worldDecalsEnabled,
    maxStaticDecals,
    maxDynamicDecals,
    taaEnabled,
    motionBlurEnabled,
    motionBlurSamples,
    dofEnabled,
    dofSamples,
    colorLutEnabled,
    bloomEnabled,
  };
}

export interface RenderDebugStats {
  fps: number;
  frameMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  activeLights: number;
  /** Total visible night light emitters (real lights + instanced decals/glows). */
  visibleCityLights?: number;
  /** Active CSM cascade count & map size label (e.g. "3x2048 PCSS" or "OFF"). */
  shadowInfo?: string;
  /** Active Stage 2 screen-space effects label (e.g. "GTAO + Wet SSR" or "OFF"). */
  stage2Info?: string;
  /** Active Stage 3 volumetric atmosphere label (e.g. "VolFog + GodRays" or "OFF"). */
  stage3Info?: string;
  /** Active Stage 4 surface detail & decals label (e.g. "Parallax + 260 Decals" or "OFF"). */
  stage4Info?: string;
  /** Active Stage 5 filmic camera label (e.g. "TAA + MB + DoF + LUT" or "OFF"). */
  stage5Info?: string;
  /** Active irradiance probe zone name (e.g. "Film Street Neon Strip"). */
  probeZone?: string;
  estVramMb: number;
  preset: string;
  isSoftwareGl: boolean;
  solarAltDeg: number;
  solarAzDeg: number;
  colorTempK: number;
  worldXMeters: number;
  worldZMeters: number;
}
