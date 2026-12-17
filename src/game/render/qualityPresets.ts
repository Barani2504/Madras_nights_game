/**
 * Graphics Quality Presets & Real-Time GPU Telemetry Definitions (Stage 1 Lighting Foundation)
 *
 * Enforces explicit hardware budgets for Low / Medium / High / Ultra / Auto
 * while guaranteeing Software WebGL (SwiftShader / llvmpipe) and Low tier stay
 * completely lightweight (zero extra shadow cascades, soft shadows, or bloom passes).
 */

import type { GraphicsEffectToggles, QualityPreset } from '../types';

export type QualityTierId = Exclude<QualityPreset, 'auto'>;

export interface QualityPresetSpec {
  id: QualityTierId;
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
  /** Stage 1 World Scale: Chebyshev radius of 256 m streamed chunks around camera (1 Low/Med, 2 High, 3 Ultra). */
  chunkLoadRadius: number;
  /** Stage 1 World Scale: Subdivisions per side for each 256 m heightfield terrain mesh (10 Low, 16 Med, 24 High, 32 Ultra). */
  terrainSegmentsPerChunk: number;
  /** Stage 1 World Scale: Terrain slope-aware vehicle pitch & roll alignment (false Low/SoftGL, true Med/High/Ultra). */
  slopePitchRollEnabled: boolean;
  /** Stage 2 Entity Models: Distance multiplier for procedural/GLB entity LOD transitions (0.55 Low/SoftGL, 0.8 Med, 1.0 High, 1.35 Ultra). */
  entityLodScale: number;
  /** Stage 2 Entity Models: Progressive damaged paint, cracked glass & sputtering headlights (false Low/SoftGL, true Med/High/Ultra). */
  vehicleDamageVisualsEnabled: boolean;
  /** Stage 2 Entity Models: Seated RHD driver silhouettes inside occupied vehicles (false Low/SoftGL, true Med/High/Ultra). */
  seatedDriversEnabled: boolean;
  /** Stage 3 Environment Detail: Modular Madras building kit (awnings, windows, balconies, signage, water tanks, wires). */
  modularBuildingDetailEnabled: boolean;
  /** Stage 3 Environment Detail: Chebyshev radius for distant 1-2 draw-call HLOD skyline chunks (1 Low/SoftGL, 2 Med, 3 High, 4 Ultra). */
  chunkHlodRadius: number;
  /** Stage 3 Environment Detail: Per-chunk vegetation (neem/banyan, shrubs, beach grass) & street prop density scale (0 Low/SoftGL .. 1.0 Ultra). */
  streetPropsDensity: number;
  /** Stage 3 Environment Detail: Procedural tangent-space terrain detail normal & roughness maps (false Low/SoftGL, true Med/High/Ultra). */
  terrainDetailNormalsEnabled: boolean;
  /** Stage 3 Texture Pipeline: Explicit GPU texture memory budget in MB (32 Low/SoftGL, 64 Med, 128 High, 256 Ultra). */
  textureMemoryBudgetMb: number;
  /** Stage 4 Weather & Atmosphere: Rolling cumulus/monsoon cloud-shadow sun modulation (false Low/SoftGL, true Med/High/Ultra). */
  cloudShadowsEnabled: boolean;
  /** Stage 4 Weather & Atmosphere: Instanced terrain-conformed ground rain splash rings (false Low/SoftGL, true Med/High/Ultra). */
  rainSplashesEnabled: boolean;
  /** Stage 4 Weather & Atmosphere: Active ground rain splash ring budget (0 Low/SoftGL, 48 Med, 96 High, 140 Ultra). */
  maxRainSplashes: number;
  /** Stage 4 Weather & Atmosphere: Instanced Marina Beach coastal sea-spray mist plumes (false Low/SoftGL, true Med/High/Ultra). */
  coastalMistEnabled: boolean;
  /** Stage 4 Weather & Atmosphere: 3D forked distant monsoon lightning bolts (false Low/SoftGL, true Med/High/Ultra). */
  lightningBoltsEnabled: boolean;
  /** Stage 5 World Simulation: Adaptive ambient pedestrian cap (26 Low/SoftGL, 56 Med, 96 High, 120 Ultra). */
  maxAmbientPedestrians: number;
  /** Stage 5 World Simulation: Adaptive ambient traffic cap (18 Low/SoftGL, 26 Med, 34 High, 40 Ultra). */
  maxAmbientTraffic: number;
  /** Stage 5 World Simulation: 24-hour Madras daily pedestrian schedules & social crowd behaviors (false Low/SoftGL). */
  socialSchedulesEnabled: boolean;
  /** Stage 5 World Simulation: Lane overtaking, bus-stop dwells, auto-rickshaw weaving & jam recovery (false Low/SoftGL). */
  smartTrafficEnabled: boolean;
  /** Stage 5 World Simulation: Ambulance & Fire Engine emergency responders on crashes/explosions (false Low/SoftGL). */
  emergencyRespondersEnabled: boolean;
  /** Stage 2 Camera Readability: GPU screen-door dither-clip fade on occluding vehicles/props (false Low/SoftGL, true Med/High/Ultra). */
  cameraOcclusionFadeEnabled: boolean;
  /** Stage 3 Animation: Analytical two-bone leg IK + terrain slope foot planting on LOD0 characters (false Low/SoftGL, true Med/High/Ultra). */
  footIkEnabled: boolean;
  /** Stage 3 Animation: Full layered gait state machine, turn lean, strafe footwork & head look-at (false Low/SoftGL, true Med/High/Ultra). */
  layeredCharAnimEnabled: boolean;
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
    chunkLoadRadius: 1,
    terrainSegmentsPerChunk: 10,
    slopePitchRollEnabled: false,
    entityLodScale: 0.55,
    vehicleDamageVisualsEnabled: false,
    seatedDriversEnabled: false,
    modularBuildingDetailEnabled: false,
    chunkHlodRadius: 1,
    streetPropsDensity: 0,
    terrainDetailNormalsEnabled: false,
    textureMemoryBudgetMb: 32,
    cloudShadowsEnabled: false,
    rainSplashesEnabled: false,
    maxRainSplashes: 0,
    coastalMistEnabled: false,
    lightningBoltsEnabled: false,
    maxAmbientPedestrians: 26,
    maxAmbientTraffic: 18,
    socialSchedulesEnabled: false,
    smartTrafficEnabled: false,
    emergencyRespondersEnabled: false,
    cameraOcclusionFadeEnabled: false,
    footIkEnabled: false,
    layeredCharAnimEnabled: false,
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
    volumetricResolutionScale: 0.5,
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
    chunkLoadRadius: 1,
    terrainSegmentsPerChunk: 16,
    slopePitchRollEnabled: true,
    entityLodScale: 0.8,
    vehicleDamageVisualsEnabled: true,
    seatedDriversEnabled: true,
    modularBuildingDetailEnabled: true,
    chunkHlodRadius: 2,
    streetPropsDensity: 0.45,
    terrainDetailNormalsEnabled: true,
    textureMemoryBudgetMb: 64,
    cloudShadowsEnabled: true,
    rainSplashesEnabled: true,
    maxRainSplashes: 48,
    coastalMistEnabled: true,
    lightningBoltsEnabled: true,
    maxAmbientPedestrians: 56,
    maxAmbientTraffic: 26,
    socialSchedulesEnabled: true,
    smartTrafficEnabled: true,
    emergencyRespondersEnabled: true,
    cameraOcclusionFadeEnabled: true,
    footIkEnabled: true,
    layeredCharAnimEnabled: true,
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
    ssaoResolutionScale: 0.75,
    ssaoSteps: 4,
    ssrEnabled: true,
    ssrResolutionScale: 0.5,
    ssrSteps: 16,
    volumetricFogEnabled: true,
    godRaysEnabled: true,
    volumetricResolutionScale: 0.5,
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
    chunkLoadRadius: 2,
    terrainSegmentsPerChunk: 24,
    slopePitchRollEnabled: true,
    entityLodScale: 1.0,
    vehicleDamageVisualsEnabled: true,
    seatedDriversEnabled: true,
    modularBuildingDetailEnabled: true,
    chunkHlodRadius: 3,
    streetPropsDensity: 0.85,
    terrainDetailNormalsEnabled: true,
    textureMemoryBudgetMb: 128,
    cloudShadowsEnabled: true,
    rainSplashesEnabled: true,
    maxRainSplashes: 96,
    coastalMistEnabled: true,
    lightningBoltsEnabled: true,
    maxAmbientPedestrians: 96,
    maxAmbientTraffic: 34,
    socialSchedulesEnabled: true,
    smartTrafficEnabled: true,
    emergencyRespondersEnabled: true,
    cameraOcclusionFadeEnabled: true,
    footIkEnabled: true,
    layeredCharAnimEnabled: true,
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
    ssaoResolutionScale: 1.0,
    ssaoSteps: 5,
    ssrEnabled: true,
    ssrResolutionScale: 0.75,
    ssrSteps: 24,
    volumetricFogEnabled: true,
    godRaysEnabled: true,
    volumetricResolutionScale: 0.75,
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
    chunkLoadRadius: 3,
    terrainSegmentsPerChunk: 32,
    slopePitchRollEnabled: true,
    entityLodScale: 1.35,
    vehicleDamageVisualsEnabled: true,
    seatedDriversEnabled: true,
    modularBuildingDetailEnabled: true,
    chunkHlodRadius: 4,
    streetPropsDensity: 1.0,
    terrainDetailNormalsEnabled: true,
    textureMemoryBudgetMb: 256,
    cloudShadowsEnabled: true,
    rainSplashesEnabled: true,
    maxRainSplashes: 140,
    coastalMistEnabled: true,
    lightningBoltsEnabled: true,
    maxAmbientPedestrians: 120,
    maxAmbientTraffic: 40,
    socialSchedulesEnabled: true,
    smartTrafficEnabled: true,
    emergencyRespondersEnabled: true,
    cameraOcclusionFadeEnabled: true,
    footIkEnabled: true,
    layeredCharAnimEnabled: true,
    drawCallBudget: 1250,
  },
};

export function detectMobileDevice(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const uaMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(ua);
  const coarsePointer =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const narrowViewport = window.innerWidth > 0 && window.innerWidth <= 900;
  return uaMobile || (coarsePointer && narrowViewport) || (coarsePointer && (navigator.maxTouchPoints ?? 0) > 0);
}

export function resolveQualityPreset(
  requested: QualityPreset | undefined,
  isSoftwareGl: boolean,
  hardwareConcurrency = 4,
  overrides?: GraphicsEffectToggles,
  isMobile = false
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
      chunkLoadRadius: 1,
      terrainSegmentsPerChunk: 10,
      slopePitchRollEnabled: false,
      entityLodScale: 0.55,
      vehicleDamageVisualsEnabled: false,
      seatedDriversEnabled: false,
      modularBuildingDetailEnabled: false,
      chunkHlodRadius: 1,
      streetPropsDensity: 0,
      terrainDetailNormalsEnabled: false,
      textureMemoryBudgetMb: 32,
      cloudShadowsEnabled: false,
      rainSplashesEnabled: false,
      maxRainSplashes: 0,
      coastalMistEnabled: false,
      lightningBoltsEnabled: false,
      maxAmbientPedestrians: 26,
      maxAmbientTraffic: 18,
      socialSchedulesEnabled: false,
      smartTrafficEnabled: false,
      emergencyRespondersEnabled: false,
      cameraOcclusionFadeEnabled: false,
      footIkEnabled: false,
      layeredCharAnimEnabled: false,
    };
  }

  let base: QualityPresetSpec;
  if (!requested || requested === 'auto') {
    if (isMobile) {
      // Mobile GPUs (Mali/Adreno/Apple mobile) cannot sustain desktop 3x2048 PCSS + SSR + VolFog + DoF at 60fps.
      // Use a fast mobile profile that keeps crisp PBR lighting, 3D models, and smooth frame pacing.
      base = {
        ...QUALITY_PRESET_SPECS.low,
        id: 'low',
        label: 'Mobile Auto',
        pixelRatioCap: 1.25,
        shadowsEnabled: false,
        shadowMapSize: 0,
        cascadedShadowsEnabled: false,
        csmCascades: 0,
        softShadowsEnabled: false,
        nightCityLightsEnabled: hardwareConcurrency >= 6,
        irradianceProbesEnabled: true,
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
        windFoliageEnabled: true,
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
        bloomEnabled: hardwareConcurrency >= 6,
        bloomStrengthScale: 0.48,
        dynamicSkyIbl: false,
        chunkLoadRadius: 1,
        terrainSegmentsPerChunk: 12,
        slopePitchRollEnabled: true,
        entityLodScale: 0.72,
        vehicleDamageVisualsEnabled: true,
        seatedDriversEnabled: true,
        modularBuildingDetailEnabled: false,
        chunkHlodRadius: 1,
        streetPropsDensity: 0.3,
        terrainDetailNormalsEnabled: false,
        textureMemoryBudgetMb: 72,
        cloudShadowsEnabled: false,
        rainSplashesEnabled: false,
        maxRainSplashes: 0,
        coastalMistEnabled: false,
        lightningBoltsEnabled: true,
        maxAmbientPedestrians: 28,
        maxAmbientTraffic: 16,
        socialSchedulesEnabled: true,
        smartTrafficEnabled: true,
        emergencyRespondersEnabled: true,
        cameraOcclusionFadeEnabled: false,
        footIkEnabled: false,
        layeredCharAnimEnabled: true,
        drawCallBudget: 360,
      };
    } else {
      const autoTier: Exclude<QualityPreset, 'auto'> =
        hardwareConcurrency >= 8 ? 'high' : hardwareConcurrency >= 4 ? 'medium' : 'low';
      base = QUALITY_PRESET_SPECS[autoTier];
    }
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
      : 0.5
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
  /** Stage 1 World Scale: Streamed chunk count & ground elevation telemetry (e.g. "9/36 chunks · +3.2m"). */
  worldStreamInfo?: string;
  /** Stage 2 Entity Models: GLB asset count & active LOD tier breakdown (e.g. "0/16 GLB · LOD0:8 LOD1:14 LOD2:4"). */
  modelPipelineInfo?: string;
  /** Stage 3 Texture Budget: Live tracked texture VRAM usage vs quality-tier budget. */
  textureBudgetInfo?: string;
  /** Stage 4 Weather & Atmosphere: Live monsoon cloud cover, road wetness & NE wind telemetry. */
  weatherInfo?: string;
  /** Stage 1 Histogram Eye Adaptation telemetry (exposure, mean scene lum, clipped %). */
  exposureInfo?: string;
}
