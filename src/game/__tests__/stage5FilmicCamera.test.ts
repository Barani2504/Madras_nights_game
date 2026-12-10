import { describe, expect, it } from 'vitest';
import {
  buildMadras3DLutData,
  computeStage5FilmicParams,
  createStage5FilmicScratch,
  evaluateMadrasFilmGrade,
  formatStage5Label,
  STAGE5_LUT_SIZE,
} from '../render/stage5Params';
import { resolveQualityPreset } from '../render/qualityPresets';
import { sanitizeGraphicsEffects } from '../save';

describe('Stage 5 Filmic Camera, Optics & 3D LUT Math', () => {
  it('computes gameplay vs cutscene DoF focus range and respects reducedMotion & reducedFlashing', () => {
    const scratch = createStage5FilmicScratch();

    // Active high-speed gameplay at night
    computeStage5FilmicParams(
      'PLAYING',
      0.85,
      135,
      -12,
      0.0,
      1.0,
      false,
      false,
      true,
      true,
      7,
      true,
      6,
      true,
      scratch
    );
    expect(scratch.taaEnabled).toBe(true);
    expect(scratch.taaBlend).toBeGreaterThan(0.05);
    expect(scratch.taaBlend).toBeLessThan(0.15);
    expect(scratch.motionBlurEnabled).toBe(true);
    expect(scratch.radialBlurStrength).toBeGreaterThan(0.15);
    expect(scratch.dofEnabled).toBe(true);
    const playFocusRange = scratch.dofFocusRange;
    const playMaxBlur = scratch.dofMaxBlurPx;
    const normalStreak = scratch.anamorphicStrength;
    expect(scratch.lutNightWeight).toBeCloseTo(1, 3);
    expect(scratch.lutNightWeight + scratch.lutGoldenWeight + scratch.lutDayWeight).toBeCloseTo(1, 4);

    // Cutscene opens shallower cinematic bokeh and caps anamorphic streaks under reducedFlashing
    computeStage5FilmicParams(
      'CUTSCENE',
      0.0,
      110,
      9,
      0.55,
      0.25,
      true,
      true,
      true,
      true,
      7,
      true,
      6,
      true,
      scratch
    );
    expect(scratch.motionBlurEnabled).toBe(false); // reducedMotion disables shutter blur
    expect(scratch.motionBlurStrength).toBe(0);
    expect(scratch.dofFocusRange).toBeLessThan(playFocusRange);
    expect(scratch.dofMaxBlurPx).toBeGreaterThan(playMaxBlur);
    expect(scratch.lutGoldenWeight).toBeGreaterThan(0.45);
    expect(scratch.lutNightWeight + scratch.lutGoldenWeight + scratch.lutDayWeight).toBeCloseTo(1, 4);
    expect(scratch.anamorphicStrength).toBeLessThan(normalStreak);
  });

  it('produces deterministic, in-bounds 256x16 3D LUT RGBA strips with distinct Madras moods', () => {
    const nightA = buildMadras3DLutData('madras_night');
    const nightB = buildMadras3DLutData('madras_night');
    const golden = buildMadras3DLutData('golden_coast');
    const day = buildMadras3DLutData('tropical_day');

    const expectedBytes = STAGE5_LUT_SIZE * STAGE5_LUT_SIZE * STAGE5_LUT_SIZE * 4;
    expect(nightA.byteLength).toBe(expectedBytes);
    expect(golden.byteLength).toBe(expectedBytes);
    expect(day.byteLength).toBe(expectedBytes);

    // Exact determinism across repeated runs
    for (let i = 0; i < expectedBytes; i += 37) {
      expect(nightA[i]).toBe(nightB[i]);
      expect(nightA[i]).toBeGreaterThanOrEqual(0);
      expect(nightA[i]).toBeLessThanOrEqual(255);
    }
    // Alpha channel stays opaque (255)
    for (let i = 3; i < expectedBytes; i += 64) {
      expect(nightA[i]).toBe(255);
    }

    // Distinct color science: night shadows lean cooler/blue while golden coast highlights lean warm saffron
    const [nr, , nb] = evaluateMadrasFilmGrade(0.18, 0.18, 0.18, 'madras_night');
    const [gr, , gb] = evaluateMadrasFilmGrade(0.75, 0.72, 0.68, 'golden_coast');
    expect(nb).toBeGreaterThan(nr);
    expect(gr).toBeGreaterThan(gb);
  });

  it('enforces Stage 5 quality tiers, per-effect overrides, and Software-GL safety guardrail', () => {
    const low = resolveQualityPreset('low', false, 8);
    expect(low.taaEnabled).toBe(false);
    expect(low.motionBlurEnabled).toBe(false);
    expect(low.dofEnabled).toBe(false);
    expect(low.colorLutEnabled).toBe(false);

    const med = resolveQualityPreset('medium', false, 8);
    expect(med.taaEnabled).toBe(false);
    expect(med.motionBlurEnabled).toBe(true);
    expect(med.motionBlurSamples).toBe(5);
    expect(med.dofEnabled).toBe(false);
    expect(med.colorLutEnabled).toBe(true);

    const high = resolveQualityPreset('high', false, 8);
    expect(high.taaEnabled).toBe(true);
    expect(high.motionBlurEnabled).toBe(true);
    expect(high.dofEnabled).toBe(true);
    expect(high.colorLutEnabled).toBe(true);

    const ultra = resolveQualityPreset('ultra', false, 8);
    expect(ultra.motionBlurSamples).toBeGreaterThan(high.motionBlurSamples);
    expect(ultra.dofSamples).toBeGreaterThan(high.dofSamples);

    // Per-effect overrides on Low enable fallback sample counts cleanly
    const lowCustom = resolveQualityPreset('low', false, 8, {
      taa: true,
      motionBlur: true,
      depthOfField: true,
      colorLut: true,
    });
    expect(lowCustom.taaEnabled).toBe(true);
    expect(lowCustom.motionBlurEnabled).toBe(true);
    expect(lowCustom.motionBlurSamples).toBeGreaterThanOrEqual(5);
    expect(lowCustom.dofEnabled).toBe(true);
    expect(lowCustom.dofSamples).toBeGreaterThanOrEqual(6);
    expect(lowCustom.colorLutEnabled).toBe(true);

    // Software-GL guardrail forces every Stage 5 pass OFF even with overrides
    const soft = resolveQualityPreset('ultra', true, 16, {
      taa: true,
      motionBlur: true,
      depthOfField: true,
      colorLut: true,
    });
    expect(soft.taaEnabled).toBe(false);
    expect(soft.motionBlurEnabled).toBe(false);
    expect(soft.dofEnabled).toBe(false);
    expect(soft.colorLutEnabled).toBe(false);
  });

  it('formats Stage 5 telemetry labels and sanitizes persisted Stage 5 toggle settings', () => {
    expect(formatStage5Label(false, false, false, false)).toBe('OFF');
    expect(formatStage5Label(false, true, false, true)).toBe('MB + LUT');
    expect(formatStage5Label(true, true, true, true)).toBe('TAA + MB + DoF + LUT');

    const clean = sanitizeGraphicsEffects({
      taa: true,
      motionBlur: false,
      depthOfField: true,
      colorLut: false,
    });
    expect(clean).toEqual({
      taa: true,
      motionBlur: false,
      depthOfField: true,
      colorLut: false,
    });
  });
});
