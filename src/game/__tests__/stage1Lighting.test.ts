import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  computeCascadeBlendWeights,
  computeCascadeSplits,
  computeShadowFadeFactor,
  CSM_CASCADE_COUNT,
  CSM_DEFAULT_MAX_FAR,
  CsmShadowRig,
  snapCascadeCenterToTexelGrid,
} from '../render/csmShadows';
import {
  buildStaticCityLights,
  NightLightCandidate,
  scoreNightLightCandidate,
  selectTopKLightIndices,
} from '../render/nightLightPool';
import {
  createIrradianceScratch,
  evaluateIrradianceAt,
  evaluateProbeZoneWeight,
  MADRAS_IRRADIANCE_ZONES,
} from '../render/irradianceProbes';
import { QUALITY_PRESET_SPECS, resolveQualityPreset } from '../render/qualityPresets';
import { sanitizeGraphicsEffects } from '../save';

describe('Stage 1 — Cascaded Shadow Maps (csmShadows)', () => {
  it('computeCascadeSplits produces strictly increasing splits ending at maxFar', () => {
    const out: number[] = [];
    const splits = computeCascadeSplits(2.0, 1150, CSM_CASCADE_COUNT, 0.68, out);
    expect(splits).toBe(out);
    expect(splits.length).toBe(3);
    expect(splits[0]).toBeGreaterThan(2.0);
    expect(splits[1]).toBeGreaterThan(splits[0]);
    expect(splits[2]).toBe(1150);

    // Uniform (lambda=0) vs logarithmic (lambda=1): log puts split0 much closer to camera
    const uni = computeCascadeSplits(2.0, 1000, 3, 0);
    const log = computeCascadeSplits(2.0, 1000, 3, 1);
    expect(log[0]).toBeLessThan(uni[0]);
  });

  it('snapCascadeCenterToTexelGrid snaps coordinates to integer texel multiples without drift', () => {
    const out = { x: 0, y: 0, texelSize: 0 };
    const snappedA = snapCascadeCenterToTexelGrid(103.14, -44.82, 256, 2048, out);
    expect(snappedA).toBe(out);
    expect(snappedA.texelSize).toBeCloseTo(0.125, 6);
    expect(snappedA.x / snappedA.texelSize).toBe(Math.round(snappedA.x / snappedA.texelSize));
    expect(snappedA.y / snappedA.texelSize).toBe(Math.round(snappedA.y / snappedA.texelSize));

    // Sub-texel jitter within the same texel cell snaps to the exact same value
    const snappedB = snapCascadeCenterToTexelGrid(103.19, -44.79, 256, 2048);
    expect(snappedB.x).toBe(snappedA.x);
    expect(snappedB.y).toBe(snappedA.y);
  });

  it('computeShadowFadeFactor holds 1.0 before fade band and smoothly reaches 0.0 at maxFar', () => {
    expect(computeShadowFadeFactor(200, CSM_DEFAULT_MAX_FAR, 0.82)).toBe(1);
    expect(computeShadowFadeFactor(CSM_DEFAULT_MAX_FAR * 0.82, CSM_DEFAULT_MAX_FAR, 0.82)).toBe(1);
    const mid = computeShadowFadeFactor(CSM_DEFAULT_MAX_FAR * 0.91, CSM_DEFAULT_MAX_FAR, 0.82);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
    expect(computeShadowFadeFactor(CSM_DEFAULT_MAX_FAR, CSM_DEFAULT_MAX_FAR, 0.82)).toBe(0);
    expect(computeShadowFadeFactor(CSM_DEFAULT_MAX_FAR + 400, CSM_DEFAULT_MAX_FAR, 0.82)).toBe(0);
  });

  it('computeCascadeBlendWeights satisfies partition of unity across all view depths', () => {
    const out: [number, number, number] = [0, 0, 0];
    for (let depth = 0; depth <= 1400; depth += 25) {
      const w = computeCascadeBlendWeights(depth, 110, 380, out);
      expect(w).toBe(out);
      expect(w[0] + w[1] + w[2]).toBeCloseTo(1.0, 6);
      expect(w[0]).toBeGreaterThanOrEqual(0);
      expect(w[1]).toBeGreaterThanOrEqual(0);
      expect(w[2]).toBeGreaterThanOrEqual(0);
    }
    // Near camera is pure cascade 0; deep frustum is pure cascade 2; boundary is blended
    expect(computeCascadeBlendWeights(20, 110, 380)[0]).toBe(1);
    const edge0 = computeCascadeBlendWeights(110, 110, 380);
    expect(edge0[0]).toBeCloseTo(0.5, 4);
    expect(edge0[1]).toBeCloseTo(0.5, 4);
    expect(computeCascadeBlendWeights(900, 110, 380)[2]).toBe(1);
  });

  it('guards getMarinaContactSoftShadow behind USE_MARINA_CSM so unpatched MeshPhysicalMaterial shaders compile cleanly', () => {
    const scene = new THREE.Scene();
    const rig = new CsmShadowRig(scene);

    const shadowPars = THREE.ShaderChunk.shadowmap_pars_fragment;
    const fnIdx = shadowPars.indexOf('float getMarinaContactSoftShadow');
    expect(fnIdx).toBeGreaterThan(-1);
    const guardSlice = shadowPars.slice(Math.max(0, fnIdx - 120), fnIdx);
    expect(guardSlice).toContain('defined( USE_MARINA_CSM )');
    // Helper body must use its noisePhase parameter rather than referencing uMarinaCsmNoisePhase directly
    const fnBody = shadowPars.slice(fnIdx);
    expect(fnBody).not.toContain('uMarinaCsmNoisePhase');

    // Patched MeshPhysicalMaterial gets USE_MARINA_CSM define and all 3 shared CSM uniforms
    const physMat = new THREE.MeshPhysicalMaterial({ color: 0x334455, clearcoat: 0.7 });
    rig.setupMaterial(physMat);
    expect(physMat.defines?.USE_MARINA_CSM).toBe(1);
    const fakeShader = { uniforms: {} as Record<string, unknown> };
    physMat.onBeforeCompile(fakeShader as never, {} as never);
    expect(fakeShader.uniforms.uMarinaCsmSplits).toBeDefined();
    expect(fakeShader.uniforms.uMarinaCsmParams).toBeDefined();
    expect(fakeShader.uniforms.uMarinaCsmNoisePhase).toBeDefined();

    rig.dispose(scene);
  });
});

describe('Stage 1 — 100+ Hybrid Night City Lights (nightLightPool)', () => {
  it('buildStaticCityLights deterministically registers 100+ Madras night light emitters', () => {
    const first = buildStaticCityLights();
    const second = buildStaticCityLights();
    expect(first.length).toBeGreaterThanOrEqual(100);
    expect(first).toEqual(second);
    const hasLamp = first.some((l) => l.kind === 'streetlamp');
    const hasNeon = first.some((l) => l.kind === 'neon_sign');
    const hasShop = first.some((l) => l.kind === 'shop');
    expect(hasLamp && hasNeon && hasShop).toBe(true);
  });

  it('scoreNightLightCandidate prioritizes close & high-priority lights and culls out-of-range', () => {
    const muzzleNear = scoreNightLightCandidate(105, 100, 100, 100, 4.6, 1200, 640);
    const lampNear = scoreNightLightCandidate(105, 100, 100, 100, 1.2, 480, 640);
    const lampFar = scoreNightLightCandidate(450, 100, 100, 100, 1.2, 480, 640);
    const outOfRange = scoreNightLightCandidate(1200, 100, 100, 100, 4.6, 1200, 640);
    const zeroInt = scoreNightLightCandidate(100, 100, 100, 100, 4.6, 0, 640);

    expect(muzzleNear).toBeGreaterThan(lampNear);
    expect(lampNear).toBeGreaterThan(lampFar);
    expect(outOfRange).toBe(-1);
    expect(zeroInt).toBe(-1);
  });

  it('selectTopKLightIndices selects descending top-K indices into pre-allocated Int32Array', () => {
    const makeCand = (score: number): NightLightCandidate => ({
      x: 0,
      y: 20,
      z: 0,
      colorHex: 0xffffff,
      intensity: 500,
      distance: 200,
      decalRadius: 60,
      glowRadius: 20,
      priority: 1,
      kind: 'streetlamp',
      score,
    });
    const candidates = [
      makeCand(0.4),
      makeCand(3.8),
      makeCand(-1),
      makeCand(1.9),
      makeCand(5.2),
      makeCand(2.7),
    ];
    const out = new Int32Array(3);
    const count = selectTopKLightIndices(candidates, candidates.length, 3, out);
    expect(count).toBe(3);
    expect(Array.from(out)).toEqual([4, 1, 5]);
  });
});

describe('Stage 1 — Regional Irradiance Probes (irradianceProbes)', () => {
  it('evaluateProbeZoneWeight returns 1 inside box, smooth (0..1) on skirt, 0 outside', () => {
    const zone = MADRAS_IRRADIANCE_ZONES[0];
    expect(evaluateProbeZoneWeight(zone.centerX, zone.centerZ, zone)).toBe(1);
    const midEdge = evaluateProbeZoneWeight(
      zone.centerX + zone.halfW + zone.falloff * 0.5,
      zone.centerZ,
      zone
    );
    expect(midEdge).toBeGreaterThan(0.4);
    expect(midEdge).toBeLessThan(0.6);
    expect(
      evaluateProbeZoneWeight(zone.centerX + zone.halfW + zone.falloff + 50, zone.centerZ, zone)
    ).toBe(0);
  });

  it('evaluateIrradianceAt distinguishes enclosed bazaars/underpasses from open Marina Beach', () => {
    const underpass = MADRAS_IRRADIANCE_ZONES.find((z) => z.id === 'old_town_overpass_shade')!;
    const beach = MADRAS_IRRADIANCE_ZONES.find((z) => z.id === 'marina_beach_promenade')!;
    const filmStreet = MADRAS_IRRADIANCE_ZONES.find((z) => z.id === 'film_street_neon')!;

    const outA = createIrradianceScratch();
    const resUnderpass = evaluateIrradianceAt(
      underpass.centerX,
      underpass.centerZ,
      0.8,
      0.0,
      0.0,
      MADRAS_IRRADIANCE_ZONES,
      outA
    );
    const resBeach = evaluateIrradianceAt(
      beach.centerX,
      beach.centerZ,
      0.8,
      0.0,
      0.0,
      MADRAS_IRRADIANCE_ZONES
    );
    expect(resUnderpass).toBe(outA);
    expect(resUnderpass.skyOcclusion).toBeLessThan(0.75);
    expect(resBeach.skyOcclusion).toBeGreaterThan(1.0);
    expect(resUnderpass.envIntensityScale).toBeLessThan(resBeach.envIntensityScale);

    // Wet night in Film Street has stronger magenta/red ambient neon bounce than dry daylight
    const filmNightWet = evaluateIrradianceAt(
      filmStreet.centerX,
      filmStreet.centerZ,
      0.0,
      1.0,
      1.0,
      MADRAS_IRRADIANCE_ZONES
    );
    const filmNightDry = evaluateIrradianceAt(
      filmStreet.centerX,
      filmStreet.centerZ,
      0.0,
      1.0,
      0.0,
      MADRAS_IRRADIANCE_ZONES
    );
    expect(filmNightWet.ambientIntensity).toBeGreaterThan(filmNightDry.ambientIntensity);
    expect(filmNightWet.activeZoneName).toBe('Film Street Neon Strip');
  });
});

describe('Stage 1 — Quality Presets, Overrides & Settings Sanitization', () => {
  it('enforces Stage 1 cascade resolutions and High/Ultra-only PCSS soft shadow defaults', () => {
    expect(QUALITY_PRESET_SPECS.low.shadowMapSize).toBe(0);
    expect(QUALITY_PRESET_SPECS.low.cascadedShadowsEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.softShadowsEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.nightCityLightsEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.irradianceProbesEnabled).toBe(false);

    expect(QUALITY_PRESET_SPECS.medium.shadowMapSize).toBe(1024);
    expect(QUALITY_PRESET_SPECS.medium.csmCascades).toBe(3);
    expect(QUALITY_PRESET_SPECS.medium.softShadowsEnabled).toBe(false);

    expect(QUALITY_PRESET_SPECS.high.shadowMapSize).toBe(2048);
    expect(QUALITY_PRESET_SPECS.high.softShadowsEnabled).toBe(true);

    expect(QUALITY_PRESET_SPECS.ultra.shadowMapSize).toBe(4096);
    expect(QUALITY_PRESET_SPECS.ultra.softShadowsEnabled).toBe(true);
  });

  it('keeps Software-GL completely lightweight even if per-effect overrides request heavy passes', () => {
    const soft = resolveQualityPreset('ultra', true, 16, {
      cascadedShadows: true,
      softShadows: true,
      nightCityLights: true,
      irradianceProbes: true,
      bloom: true,
    });
    expect(soft.shadowsEnabled).toBe(false);
    expect(soft.cascadedShadowsEnabled).toBe(false);
    expect(soft.softShadowsEnabled).toBe(false);
    expect(soft.nightCityLightsEnabled).toBe(false);
    expect(soft.irradianceProbesEnabled).toBe(false);
    expect(soft.bloomEnabled).toBe(false);
  });

  it('applies per-effect overrides cleanly on hardware GPUs and disables PCSS when CSM is off', () => {
    const custom = resolveQualityPreset('high', false, 8, {
      cascadedShadows: false,
      softShadows: true,
      nightCityLights: false,
      bloom: false,
    });
    expect(custom.cascadedShadowsEnabled).toBe(false);
    expect(custom.shadowsEnabled).toBe(false);
    expect(custom.shadowMapSize).toBe(0);
    expect(custom.softShadowsEnabled).toBe(false);
    expect(custom.nightCityLightsEnabled).toBe(false);
    expect(custom.irradianceProbesEnabled).toBe(true);
    expect(custom.bloomEnabled).toBe(false);
  });

  it('sanitizeGraphicsEffects retains only valid booleans', () => {
    expect(sanitizeGraphicsEffects(null)).toEqual({});
    expect(
      sanitizeGraphicsEffects({
        cascadedShadows: true,
        softShadows: false,
        nightCityLights: 'yes',
        irradianceProbes: 1,
        bloom: true,
      })
    ).toEqual({
      cascadedShadows: true,
      softShadows: false,
      bloom: true,
    });
  });
});
