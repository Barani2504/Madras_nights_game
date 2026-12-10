import { describe, expect, it } from 'vitest';
import {
  computeBilateralDepthWeight,
  computeStage2AoParams,
  computeWetSsrParams,
  createStage2AoScratch,
  createStage2SsrScratch,
  evaluatePuddleMask,
  formatStage2Label,
} from '../render/stage2Params';
import { QUALITY_PRESET_SPECS, resolveQualityPreset } from '../render/qualityPresets';
import { sanitizeGraphicsEffects } from '../save';

describe('Stage 2 — Horizon GTAO & Wet-Road SSR Pure Math (stage2Params)', () => {
  it('computeStage2AoParams scales quality cleanly and reuses scratch buffer', () => {
    const scratch = createStage2AoScratch();
    const off = computeStage2AoParams('low', 0, 0, false, scratch);
    expect(off).toBe(scratch);
    expect(off.enabled).toBe(false);
    expect(off.intensity).toBe(0);
    expect(off.directions).toBe(0);

    const med = computeStage2AoParams('medium', 0.5, 3, true);
    const high = computeStage2AoParams('high', 0.67, 4, true);
    const ultra = computeStage2AoParams('ultra', 0.85, 5, true);

    expect(med.enabled).toBe(true);
    expect(med.directions).toBe(2);
    expect(high.directions).toBe(3);
    expect(ultra.directions).toBe(4);
    expect(ultra.intensity).toBeGreaterThan(high.intensity);
    expect(high.intensity).toBeGreaterThan(med.intensity);
    expect(high.fadeEnd).toBeGreaterThan(high.fadeStart);
  });

  it('computeWetSsrParams couples reflection strength, puddle cutoff, and rain ripples to weather & night', () => {
    const scratch = createStage2SsrScratch();
    const dryDay = computeWetSsrParams(0.1, 0.0, 'clear', true, 16, 0.65, scratch);
    expect(dryDay).toBe(scratch);
    expect(dryDay.enabled).toBe(true);
    expect(dryDay.rainRippleAmp).toBe(0);

    const drizzleNight = computeWetSsrParams(0.62, 0.9, 'drizzle', true, 16, 0.65);
    const monsoonNight = computeWetSsrParams(1.0, 1.0, 'heavy_monsoon', true, 24, 0.85);

    expect(monsoonNight.strength).toBeGreaterThan(drizzleNight.strength);
    expect(drizzleNight.strength).toBeGreaterThan(dryDay.strength);
    // Lower puddle threshold means broader rainwater sheets in heavy monsoon
    expect(monsoonNight.puddleThreshold).toBeLessThan(drizzleNight.puddleThreshold);
    expect(drizzleNight.puddleThreshold).toBeLessThan(dryDay.puddleThreshold);
    expect(monsoonNight.rainRippleAmp).toBeGreaterThan(drizzleNight.rainRippleAmp);

    const disabled = computeWetSsrParams(1.0, 1.0, 'heavy_monsoon', false, 16, 0.65);
    expect(disabled.enabled).toBe(false);
    expect(disabled.strength).toBe(0);
  });

  it('computeBilateralDepthWeight preserves flat surfaces and rejects silhouette depth jumps', () => {
    expect(computeBilateralDepthWeight(120, 120, 0.18)).toBe(1);
    const smallDiff = computeBilateralDepthWeight(120, 122, 0.18);
    const largeDiff = computeBilateralDepthWeight(120, 220, 0.18);
    expect(smallDiff).toBeGreaterThan(0.65);
    expect(largeDiff).toBeLessThan(0.01);
  });

  it('evaluatePuddleMask is deterministic, zero when dry, and expands coverage with monsoon wetness', () => {
    expect(evaluatePuddleMask(520, 1400, 0)).toBe(0);
    expect(evaluatePuddleMask(520, 1400, 0.01)).toBe(0);

    let drySum = 0;
    let wetSum = 0;
    for (let x = 200; x <= 2000; x += 60) {
      for (let z = 200; z <= 2000; z += 60) {
        const a = evaluatePuddleMask(x, z, 0.25);
        const b = evaluatePuddleMask(x, z, 0.95);
        expect(a).toBeGreaterThanOrEqual(0);
        expect(a).toBeLessThanOrEqual(1);
        expect(b).toBeGreaterThanOrEqual(a);
        drySum += a;
        wetSum += b;
      }
    }
    expect(wetSum).toBeGreaterThan(drySum * 2);
    expect(evaluatePuddleMask(777, 1333, 0.72)).toBe(evaluatePuddleMask(777, 1333, 0.72));
  });

  it('formatStage2Label formats all combinations cleanly', () => {
    expect(formatStage2Label(false, false)).toBe('OFF');
    expect(formatStage2Label(true, false)).toBe('GTAO');
    expect(formatStage2Label(false, true)).toBe('Wet SSR');
    expect(formatStage2Label(true, true)).toBe('GTAO + Wet SSR');
  });
});

describe('Stage 2 — Quality Tiers, Overrides & Settings Sanitization', () => {
  it('keeps Low and Software-GL completely free of Stage 2 passes', () => {
    expect(QUALITY_PRESET_SPECS.low.ssaoEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.ssrEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.ssaoSteps).toBe(0);
    expect(QUALITY_PRESET_SPECS.low.ssrSteps).toBe(0);

    const soft = resolveQualityPreset('ultra', true, 16, {
      ssao: true,
      ssr: true,
      bloom: true,
    });
    expect(soft.ssaoEnabled).toBe(false);
    expect(soft.ssrEnabled).toBe(false);
    expect(soft.ssaoResolutionScale).toBe(0);
    expect(soft.ssrResolutionScale).toBe(0);
  });

  it('scales Stage 2 resolution & steps across Medium / High / Ultra and honors per-effect toggles', () => {
    expect(QUALITY_PRESET_SPECS.medium.ssrSteps).toBe(10);
    expect(QUALITY_PRESET_SPECS.high.ssrSteps).toBe(16);
    expect(QUALITY_PRESET_SPECS.ultra.ssrSteps).toBe(24);
    expect(QUALITY_PRESET_SPECS.high.ssaoResolutionScale).toBeGreaterThan(
      QUALITY_PRESET_SPECS.medium.ssaoResolutionScale
    );

    const custom = resolveQualityPreset('high', false, 8, { ssao: false, ssr: true });
    expect(custom.ssaoEnabled).toBe(false);
    expect(custom.ssaoSteps).toBe(0);
    expect(custom.ssrEnabled).toBe(true);
    expect(custom.ssrSteps).toBe(16);

    // Enabling ssao/ssr manually on Low tier uses safe half-res defaults
    const lowPlus = resolveQualityPreset('low', false, 4, { ssao: true, ssr: true });
    expect(lowPlus.ssaoEnabled).toBe(true);
    expect(lowPlus.ssaoResolutionScale).toBe(0.5);
    expect(lowPlus.ssrEnabled).toBe(true);
    expect(lowPlus.ssrSteps).toBe(10);
  });

  it('sanitizeGraphicsEffects validates ssao and ssr booleans', () => {
    expect(
      sanitizeGraphicsEffects({
        ssao: true,
        ssr: false,
        bloom: 'invalid',
      })
    ).toEqual({
      ssao: true,
      ssr: false,
    });
  });
});
