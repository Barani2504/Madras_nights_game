import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  computeOceanShaderParams,
  computeVolumetricAtmosphereParams,
  computeWindFoliageParams,
  createStage3LightScreenScratch,
  createStage3OceanScratch,
  createStage3VolumetricScratch,
  createStage3WindScratch,
  formatStage3Label,
  projectLightToScreenUv,
} from '../render/stage3Params';
import { QUALITY_PRESET_SPECS, resolveQualityPreset } from '../render/qualityPresets';
import { sanitizeGraphicsEffects } from '../save';

describe('Stage 3 Atmosphere, Ocean & Wind Foliage Pure Logic', () => {
  it('scales volumetric fog density and golden-hour god rays by weather, solar altitude, and reducedFlashing', () => {
    const outClearGolden = createStage3VolumetricScratch();
    const outNoon = createStage3VolumetricScratch();
    const outMonsoon = createStage3VolumetricScratch();
    const outReduced = createStage3VolumetricScratch();
    const outNight = createStage3VolumetricScratch();

    computeVolumetricAtmosphereParams('clear', 9, 0.55, 0.25, true, true, 18, 0.55, false, outClearGolden);
    computeVolumetricAtmosphereParams('clear', 58, 1.0, 0.0, true, true, 18, 0.55, false, outNoon);
    computeVolumetricAtmosphereParams('heavy_monsoon', 9, 0.55, 0.25, true, true, 18, 0.55, false, outMonsoon);
    computeVolumetricAtmosphereParams('clear', 9, 0.55, 0.25, true, true, 18, 0.55, true, outReduced);
    computeVolumetricAtmosphereParams('clear', -15, 0.05, 0.95, true, true, 18, 0.55, false, outNight);

    // Golden-hour clear sky should produce stronger shafts than high noon or heavy monsoon
    expect(outClearGolden.godRayIntensity).toBeGreaterThan(outNoon.godRayIntensity);
    expect(outClearGolden.godRayIntensity).toBeGreaterThan(outMonsoon.godRayIntensity);
    expect(outReduced.godRayIntensity).toBeLessThan(outClearGolden.godRayIntensity);

    // Heavy monsoon increases coastal mist density & lowers height falloff (deeper mist blanket)
    expect(outMonsoon.fogDensity).toBeGreaterThan(outClearGolden.fogDensity);
    expect(outMonsoon.heightFalloff).toBeLessThan(outClearGolden.heightFalloff);

    // Night moonlight shafts shift to cool blue-cyan scatter color
    expect(outNight.scatterColorB).toBeGreaterThan(outNight.scatterColorR);
    // Golden hour shifts scatter color toward warm amber/saffron
    expect(outClearGolden.scatterColorR).toBeGreaterThan(outClearGolden.scatterColorB);
  });

  it('zeroes god rays and resolution cleanly when both volumetric effects are disabled', () => {
    const out = createStage3VolumetricScratch();
    computeVolumetricAtmosphereParams('clear', 10, 0.6, 0.2, false, false, 0, 0, false, out);
    expect(out.fogEnabled).toBe(false);
    expect(out.godRaysEnabled).toBe(false);
    expect(out.godRayIntensity).toBe(0);
    expect(out.godRaySteps).toBe(0);
    expect(out.mieStrength).toBe(0);
    expect(out.resolutionScale).toBe(0);
  });

  it('projects sun/moon direction to screen UV and fades visibility to 0 when behind camera', () => {
    const cam = new THREE.PerspectiveCamera(65, 16 / 9, 2, 5200);
    cam.position.set(1000, 45, 2200);
    cam.lookAt(1000, 45, 2000); // Looking toward -Z
    cam.updateMatrixWorld();
    cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
    const vp = new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);

    const inFront = createStage3LightScreenScratch();
    projectLightToScreenUv(1000, 45, 2200, 0, 0.2, -0.98, vp.elements, inFront);
    expect(inFront.visibility).toBeGreaterThan(0.8);
    expect(inFront.u).toBeCloseTo(0.5, 1);
    expect(inFront.v).toBeGreaterThan(0.5);

    const behind = createStage3LightScreenScratch();
    projectLightToScreenUv(1000, 45, 2200, 0, 0.2, 0.98, vp.elements, behind);
    expect(behind.visibility).toBe(0);
  });

  it('computes deterministic monsoon wind foliage parameters and zeroes them when disabled', () => {
    const clearWind = createStage3WindScratch();
    const drizzleWind = createStage3WindScratch();
    const stormWind = createStage3WindScratch();
    const offWind = createStage3WindScratch();
    const repeatWind = createStage3WindScratch();

    computeWindFoliageParams('clear', 12.5, true, clearWind);
    computeWindFoliageParams('drizzle', 12.5, true, drizzleWind);
    computeWindFoliageParams('heavy_monsoon', 12.5, true, stormWind);
    computeWindFoliageParams('heavy_monsoon', 12.5, false, offWind);
    computeWindFoliageParams('heavy_monsoon', 12.5, true, repeatWind);

    expect(stormWind.strength).toBeGreaterThan(drizzleWind.strength);
    expect(drizzleWind.strength).toBeGreaterThan(clearWind.strength);
    expect(Math.hypot(stormWind.dirX, stormWind.dirZ)).toBeCloseTo(1, 5);
    // Deterministic for identical worldTime
    expect(stormWind.strength).toBe(repeatWind.strength);
    expect(stormWind.dirX).toBe(repeatWind.dirX);
    // Disabled produces zero sway & flutter
    expect(offWind.strength).toBe(0);
    expect(offWind.flutterAmp).toBe(0);
  });

  it('computes Bay of Bengal ocean parameters with coastal emerald shallow tint vs deep indigo offshore', () => {
    const clearDay = createStage3OceanScratch();
    const stormDay = createStage3OceanScratch();
    const clearNight = createStage3OceanScratch();

    computeOceanShaderParams('clear', 1.0, 12, clearDay);
    computeOceanShaderParams('heavy_monsoon', 1.0, 12, stormDay);
    computeOceanShaderParams('clear', 0.0, -20, clearNight);

    expect(stormDay.waveAmpScale).toBeGreaterThan(clearDay.waveAmpScale);
    expect(stormDay.whitecapStrength).toBeGreaterThan(clearDay.whitecapStrength);
    expect(stormDay.foamStrength).toBeGreaterThan(clearDay.foamStrength);
    expect(clearDay.glitterStrength).toBeGreaterThan(stormDay.glitterStrength);
    // Shallow water stays greener/brighter than deep offshore water
    expect(clearDay.shallowG).toBeGreaterThan(clearDay.deepG);
    // Night ocean darkens gracefully relative to midday
    expect(clearNight.shallowG).toBeLessThan(clearDay.shallowG);
  });

  it('enforces Stage 3 quality tier budgets, per-effect overrides, and Software-GL guardrail', () => {
    expect(QUALITY_PRESET_SPECS.low.volumetricFogEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.godRaysEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.windFoliageEnabled).toBe(false);

    expect(QUALITY_PRESET_SPECS.medium.volumetricFogEnabled).toBe(true);
    expect(QUALITY_PRESET_SPECS.medium.godRaySteps).toBe(12);
    expect(QUALITY_PRESET_SPECS.high.godRaySteps).toBe(18);
    expect(QUALITY_PRESET_SPECS.ultra.godRaySteps).toBe(24);
    expect(QUALITY_PRESET_SPECS.ultra.volumetricResolutionScale).toBeGreaterThan(
      QUALITY_PRESET_SPECS.medium.volumetricResolutionScale
    );

    // Software-GL always strips Stage 3 passes even when user overrides them ON
    const soft = resolveQualityPreset('ultra', true, 16, {
      volumetricFog: true,
      godRays: true,
      windFoliage: true,
    });
    expect(soft.volumetricFogEnabled).toBe(false);
    expect(soft.godRaysEnabled).toBe(false);
    expect(soft.windFoliageEnabled).toBe(false);
    expect(soft.volumetricResolutionScale).toBe(0);

    // Hardware GPU respects individual toggles
    const custom = resolveQualityPreset('high', false, 8, {
      volumetricFog: true,
      godRays: false,
      windFoliage: false,
    });
    expect(custom.volumetricFogEnabled).toBe(true);
    expect(custom.godRaysEnabled).toBe(false);
    expect(custom.godRaySteps).toBe(0);
    expect(custom.windFoliageEnabled).toBe(false);
  });

  it('formats Stage 3 telemetry labels and sanitizes persisted Stage 3 graphics toggles', () => {
    expect(formatStage3Label(true, true)).toBe('VolFog + GodRays');
    expect(formatStage3Label(true, false)).toBe('VolFog');
    expect(formatStage3Label(false, true)).toBe('GodRays');
    expect(formatStage3Label(false, false)).toBe('OFF');

    const sanitized = sanitizeGraphicsEffects({
      volumetricFog: true,
      godRays: false,
      windFoliage: true,
      bogus: 'ignore',
    });
    expect(sanitized).toEqual({
      volumetricFog: true,
      godRays: false,
      windFoliage: true,
    });
  });
});
