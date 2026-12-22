import { describe, expect, it } from 'vitest';
import {
  applySoftHighlightRolloff,
  BLUE_NOISE_SIZE,
  computeDistanceFadedGlow,
  computeFrameJitterR2,
  computeHistogramExposure,
  computeRoadDecalAttenuation,
  DEFAULT_EYE_ADAPT_CONFIG,
  EYE_ADAPT_HISTOGRAM_BINS,
  EyeAdaptationController,
  generateBlueNoiseTile64,
} from '../render/postFxUtils';
import {
  formatScreenshotFilename,
  parseBenchmarkConfig,
  SCREENSHOT_SPOTS,
} from '../bench/benchmarkHarness';
import { QUALITY_PRESET_SPECS, resolveQualityPreset } from '../render/qualityPresets';
import { computeWetSsrParams } from '../render/stage2Params';
import { computeStage5FilmicParams, createStage5FilmicScratch } from '../render/stage5Params';

describe('Stage 1 Artifact Fixes — Blue-Noise, Highlight Roll-Off & Non-Stacking Lights', () => {
  it('generateBlueNoiseTile64 is deterministic, uniform, 4-channel decorrelated, and high-frequency', () => {
    const a = generateBlueNoiseTile64(1987);
    const b = generateBlueNoiseTile64(1987);
    const expectedLen = BLUE_NOISE_SIZE * BLUE_NOISE_SIZE * 4;
    expect(a.byteLength).toBe(expectedLen);
    expect(a).toEqual(b);

    // Check mean (~127.5) and high neighbor contrast (blue-noise spectral repulsion) on channel R
    let sumR = 0;
    let diffRG = 0;
    let adjDiffSum = 0;
    const count = BLUE_NOISE_SIZE * BLUE_NOISE_SIZE;
    for (let y = 0; y < BLUE_NOISE_SIZE; y++) {
      for (let x = 0; x < BLUE_NOISE_SIZE; x++) {
        const idx = (y * BLUE_NOISE_SIZE + x) * 4;
        const r = a[idx];
        const g = a[idx + 1];
        sumR += r;
        diffRG += Math.abs(r - g);
        const rx = a[(y * BLUE_NOISE_SIZE + ((x + 1) & 63)) * 4];
        const ry = a[(((y + 1) & 63) * BLUE_NOISE_SIZE + x) * 4];
        adjDiffSum += Math.abs(r - rx) + Math.abs(r - ry);
      }
    }
    const meanR = sumR / count;
    const avgAdjDiff = adjDiffSum / (count * 2);
    expect(meanR).toBeGreaterThan(124);
    expect(meanR).toBeLessThan(131);
    expect(diffRG / count).toBeGreaterThan(60);
    // Uniform white noise average adjacent |a-b| is ~85; isotropic blue noise sits above ~94 and well below checkerboard
    expect(avgAdjDiff).toBeGreaterThan(94);
    expect(avgAdjDiff).toBeLessThan(150);
  });

  it('computeFrameJitterR2 produces distinct [0, 1) offsets and reuses scratch object', () => {
    const scratch = { x: 0, y: 0 };
    const j1 = computeFrameJitterR2(1, scratch);
    expect(j1).toBe(scratch);
    const x1 = j1.x;
    const y1 = j1.y;
    const j2 = computeFrameJitterR2(2, scratch);
    expect(j2).toBe(scratch);
    expect(x1).toBeGreaterThanOrEqual(0);
    expect(x1).toBeLessThan(1);
    expect(j2.x).toBeGreaterThanOrEqual(0);
    expect(j2.x).toBeLessThan(1);
    expect(Math.hypot(j2.x - x1, j2.y - y1)).toBeGreaterThan(0.15);
  });

  it('applySoftHighlightRolloff stays linear below knee and compresses extreme HDR cleanly', () => {
    expect(applySoftHighlightRolloff(0.6, 1.05, 2.15)).toBeCloseTo(0.6, 6);
    const mid = applySoftHighlightRolloff(2.0, 1.05, 2.15);
    const extreme = applySoftHighlightRolloff(50.0, 1.05, 2.15);
    expect(mid).toBeGreaterThan(1.05);
    expect(mid).toBeLessThan(2.15);
    expect(extreme).toBeGreaterThan(mid);
    expect(extreme).toBeLessThan(2.15);
  });

  it('computeDistanceFadedGlow fades close siren halos and suppresses stacked sprites', () => {
    const scratch = { scaleMult: 1, intensityMult: 1 };
    const closeSiren = computeDistanceFadedGlow(25, 0, true, scratch);
    expect(closeSiren).toBe(scratch);
    const closeIntensity = closeSiren.intensityMult;
    const closeScale = closeSiren.scaleMult;

    const midSiren = computeDistanceFadedGlow(170, 0, true);
    const stackedSiren = computeDistanceFadedGlow(170, 3, true);

    // Up close, siren sprite stays tighter and dimmer so lamp heads don't turn into white blobs
    expect(closeIntensity).toBeLessThan(midSiren.intensityMult);
    expect(closeScale).toBeLessThan(midSiren.scaleMult);
    // Stacked nearby glow sprites attenuate sharply
    expect(stackedSiren.intensityMult).toBeLessThan(midSiren.intensityMult * 0.35);
    expect(midSiren.intensityMult).toBeLessThanOrEqual(0.62);
  });

  it('computeRoadDecalAttenuation keeps wet intersections dark charcoal without additive whiteout', () => {
    const solo = computeRoadDecalAttenuation(0, 0.9, 0.6);
    const pair = computeRoadDecalAttenuation(1, 0.9, 0.6);
    const crowded = computeRoadDecalAttenuation(4, 0.9, 0.6);

    expect(solo).toBeLessThanOrEqual(0.42);
    expect(pair).toBeLessThan(solo);
    expect(crowded).toBeLessThan(pair * 0.6);
  });
});

describe('Stage 1 Artifact Fixes — Histogram Eye Adaptation & Tamed Exposure/Bloom/SSR', () => {
  it('EyeAdaptationController pulls bright over-exposed frames down and dark frames up within sane [0.68..1.14] bounds', () => {
    const ctrl = new EyeAdaptationController();
    const brightGrid = new Uint8Array(16 * 16 * 4);
    brightGrid.fill(245); // Nearly white road/sky wash
    const targetBright = ctrl.ingestRgba8Grid(brightGrid, 16, 16, 1.05);
    expect(targetBright).toBeGreaterThanOrEqual(DEFAULT_EYE_ADAPT_CONFIG.minExposure);
    expect(targetBright).toBeLessThan(0.92);

    // Step smoothly toward bright target
    let exp = ctrl.state.currentExposure;
    for (let i = 0; i < 60; i++) {
      exp = ctrl.step(1 / 60);
    }
    expect(exp).toBeGreaterThanOrEqual(DEFAULT_EYE_ADAPT_CONFIG.minExposure);
    expect(exp).toBeLessThan(0.92);

    // Pitch dark frame lifts exposure gently without exceeding sane ceiling (1.14)
    const darkGrid = new Uint8Array(16 * 16 * 4);
    for (let i = 0; i < darkGrid.length; i += 4) {
      darkGrid[i] = 18;
      darkGrid[i + 1] = 22;
      darkGrid[i + 2] = 30;
      darkGrid[i + 3] = 255;
    }
    const targetDark = ctrl.ingestRgba8Grid(darkGrid, 16, 16, 1.12);
    expect(targetDark).toBeGreaterThan(targetBright);
    expect(targetDark).toBeLessThanOrEqual(DEFAULT_EYE_ADAPT_CONFIG.maxExposure);

    // Analytical fallback stays bounded & NaN-free
    const ana = ctrl.ingestAnalytical(1.0, 1.0, 4, 1.0);
    expect(Number.isFinite(ana)).toBe(true);
    expect(ana).toBeGreaterThanOrEqual(DEFAULT_EYE_ADAPT_CONFIG.minExposure);
    expect(ana).toBeLessThanOrEqual(DEFAULT_EYE_ADAPT_CONFIG.maxExposure);
  });

  it('computeHistogramExposure ignores empty buffers cleanly and trims extreme outlier bins', () => {
    const bins = new Float32Array(EYE_ADAPT_HISTOGRAM_BINS);
    const emptyRes = computeHistogramExposure(bins, 0, 0.98);
    expect(emptyRes).toBeCloseTo(0.98, 5);

    // Dominant mid-dark street bin (bin 6) + tiny 5% outlier white siren spike (bin 15)
    bins[6] = 95;
    bins[15] = 5;
    const withTinySpike = computeHistogramExposure(bins, 100, 1.0);
    bins[15] = 0;
    const withoutSpike = computeHistogramExposure(bins, 95, 1.0);
    // High-percentile trim keeps a tiny 5% bright siren from crushing exposure
    expect(Math.abs(withTinySpike - withoutSpike)).toBeLessThan(0.05);
  });

  it('keeps wet SSR strength, anamorphic streak strength, and clean partial-res scales properly bounded', () => {
    const monsoonSsr = computeWetSsrParams(1.0, 1.0, 'heavy_monsoon', true, 24, 0.75);
    expect(monsoonSsr.strength).toBeLessThanOrEqual(0.58);

    const filmic = createStage5FilmicScratch();
    computeStage5FilmicParams(
      'PLAYING',
      0.5,
      140,
      -15,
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
      filmic
    );
    expect(filmic.anamorphicStrength).toBeLessThanOrEqual(0.14);

    // Clean rational partial-res divisors avoid non-integer moire grids
    expect([0.5, 0.75, 1.0]).toContain(QUALITY_PRESET_SPECS.medium.volumetricResolutionScale);
    expect([0.5, 0.75, 1.0]).toContain(QUALITY_PRESET_SPECS.high.volumetricResolutionScale);
    expect([0.5, 0.75, 1.0]).toContain(QUALITY_PRESET_SPECS.ultra.volumetricResolutionScale);

    // Low & Software-GL remain lightweight
    const soft = resolveQualityPreset('ultra', true, 16, { bloom: true, ssao: true, ssr: true });
    expect(soft.bloomEnabled).toBe(false);
    expect(soft.ssaoEnabled).toBe(false);
    expect(soft.ssrEnabled).toBe(false);
  });
});

describe('Stage 1 Artifact Fixes — Screenshot Test Harness (?bench=1&shot=1)', () => {
  it('parses ?bench=1&shot=1 cleanly while preserving standard ?bench=1 defaults', () => {
    const normal = parseBenchmarkConfig('?bench=1');
    expect(normal.enabled).toBe(true);
    expect(normal.shotMode).toBe(false);

    const shot = parseBenchmarkConfig('?bench=1&shot=1');
    expect(shot.enabled).toBe(true);
    expect(shot.shotMode).toBe(true);
    expect(shot.tiers).toEqual(['low', 'medium', 'high']);
  });

  it('defines all 18 fixed screenshot spots (5 core + 5 real Chennai + 8 zones Z0-Z7) with valid poses and reproducible PNG filenames', () => {
    const ids = SCREENSHOT_SPOTS.map((s) => s.id);
    expect(ids).toEqual([
      'street_night',
      'street_noon',
      'beach',
      'alley',
      'car_chase',
      'marina_beach_real',
      'kapaleeshwarar',
      'egmore',
      'guindy',
      'OMR_corridor',
      'zone0_tnagar',
      'zone1_georgetown',
      'zone2_marina',
      'zone3_egmore_central',
      'zone4_annanagar',
      'zone5_saidapet_slum',
      'zone6_omr_perungudi',
      'zone7_orr',
    ]);

    for (const spot of SCREENSHOT_SPOTS) {
      expect(Number.isFinite(spot.pose.eyeX)).toBe(true);
      expect(Number.isFinite(spot.pose.eyeY)).toBe(true);
      expect(Number.isFinite(spot.pose.eyeZ)).toBe(true);
      expect(spot.pose.fov).toBeGreaterThanOrEqual(50);
      expect(spot.pose.fov).toBeLessThanOrEqual(75);
      expect(formatScreenshotFilename('high', spot.id)).toBe(`marina-shot-high-${spot.id}.png`);
    }

    const streetNight = SCREENSHOT_SPOTS.find((s) => s.id === 'street_night')!;
    const carChase = SCREENSHOT_SPOTS.find((s) => s.id === 'car_chase')!;
    expect(streetNight.wantedLevel).toBeGreaterThan(0);
    expect(carChase.wantedLevel).toBeGreaterThan(0);
  });
});
