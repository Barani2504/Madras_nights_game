import { describe, expect, it } from 'vitest';
import {
  computeInteriorParallaxParams,
  computeMicroSurfaceParams,
  createStage4MicroDetailScratch,
  createStage4ParallaxScratch,
  DynamicDecalRingBuffer,
  formatStage4Label,
  generateStaticRoadDecals,
} from '../render/stage4Params';
import { QUALITY_PRESET_SPECS, resolveQualityPreset } from '../render/qualityPresets';
import { sanitizeGraphicsEffects } from '../save';
import { ROADS } from '../worldData';

describe('Stage 4 Surface Detail, Window Interior Parallax & Decals', () => {
  it('computes interior parallax and street-level monsoon grime cleanly for day, night, and disabled', () => {
    const dayDry = createStage4ParallaxScratch();
    const nightWet = createStage4ParallaxScratch();
    const off = createStage4ParallaxScratch();

    computeInteriorParallaxParams(1.0, 0.0, 0.1, true, dayDry);
    computeInteriorParallaxParams(0.05, 0.95, 0.9, true, nightWet);
    computeInteriorParallaxParams(0.05, 0.95, 0.9, false, off);

    expect(nightWet.roomGlow).toBeGreaterThan(dayDry.roomGlow);
    expect(dayDry.glassReflect).toBeGreaterThan(nightWet.glassReflect);
    expect(nightWet.baseGrimeStrength).toBeGreaterThan(dayDry.baseGrimeStrength);
    expect(off.strength).toBe(0);
    expect(off.roomGlow).toBe(0);
    expect(off.baseGrimeStrength).toBe(0);
  });

  it('scales wet road micro-detail raindrop ripples & puddle contrast by weather and wetness', () => {
    const clear = createStage4MicroDetailScratch();
    const drizzle = createStage4MicroDetailScratch();
    const monsoon = createStage4MicroDetailScratch();
    const disabled = createStage4MicroDetailScratch();

    computeMicroSurfaceParams('clear', 0.2, true, clear);
    computeMicroSurfaceParams('drizzle', 0.65, true, drizzle);
    computeMicroSurfaceParams('heavy_monsoon', 0.95, true, monsoon);
    computeMicroSurfaceParams('heavy_monsoon', 0.95, false, disabled);

    expect(clear.rainRippleStrength).toBe(0);
    expect(drizzle.rainRippleStrength).toBeGreaterThan(0);
    expect(monsoon.rainRippleStrength).toBeGreaterThan(drizzle.rainRippleStrength);
    expect(monsoon.puddleContrast).toBeGreaterThan(clear.puddleContrast);
    expect(disabled.rainRippleStrength).toBe(0);
    expect(disabled.puddleContrast).toBe(0);
  });

  it('deterministically generates Madras street wear decals strictly inside road bounds', () => {
    const runA = generateStaticRoadDecals(ROADS, 260, 198704);
    const runB = generateStaticRoadDecals(ROADS, 260, 198704);

    expect(runA.length).toBeGreaterThan(150);
    expect(runA.length).toBeLessThanOrEqual(260);
    expect(runA).toEqual(runB);

    // Every generated decal must sit inside at least one Madras road rectangle
    for (const d of runA) {
      const insideRoad = ROADS.some(
        (r) => d.x >= r.x && d.x <= r.x + r.w && d.z >= r.y && d.z <= r.y + r.h
      );
      expect(insideRoad).toBe(true);
    }

    // All 4 decal kinds should appear across the city
    const kinds = new Set(runA.map((d) => d.kind));
    expect(kinds.has('oil')).toBe(true);
    expect(kinds.has('tar_patch')).toBe(true);
    expect(kinds.has('manhole')).toBe(true);
    expect(kinds.has('lane_arrow')).toBe(true);
  });

  it('deduplicates, expires, and recycles dynamic combat scorch decals cleanly in a zero-GC ring buffer', () => {
    const ring = new DynamicDecalRingBuffer(4);

    expect(ring.stamp('scorch', 500, 600, 20, 0, 10, 30, 18)).toBe(true);
    // Within minSpacing -> deduplicated
    expect(ring.stamp('scorch', 505, 604, 20, 0, 11, 30, 18)).toBe(false);
    // Different kind at same spot -> allowed
    expect(ring.stamp('impact', 502, 601, 8, 0, 12, 20, 12)).toBe(true);
    expect(ring.getActiveCount(15, 4)).toBe(2);

    // Fill remaining slots and wrap ring cursor
    expect(ring.stamp('scorch', 700, 600, 18, 0, 13, 30, 18)).toBe(true);
    expect(ring.stamp('scorch', 900, 600, 18, 0, 14, 30, 18)).toBe(true);
    expect(ring.stamp('scorch', 1100, 600, 18, 0, 15, 30, 18)).toBe(true);
    expect(ring.getActiveCount(16, 4)).toBe(4);

    // After lifetime expires, active count drops to 0
    expect(ring.getActiveCount(60, 4)).toBe(0);
  });

  it('enforces Stage 4 quality tier budgets, overrides, and Software-GL guardrail', () => {
    expect(QUALITY_PRESET_SPECS.low.interiorParallaxEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.worldDecalsEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.maxStaticDecals).toBe(0);

    expect(QUALITY_PRESET_SPECS.medium.maxStaticDecals).toBe(120);
    expect(QUALITY_PRESET_SPECS.high.maxStaticDecals).toBe(260);
    expect(QUALITY_PRESET_SPECS.ultra.maxStaticDecals).toBe(420);

    // Software-GL always strips Stage 4 features even with overrides ON
    const soft = resolveQualityPreset('ultra', true, 16, {
      interiorParallax: true,
      worldDecals: true,
    });
    expect(soft.interiorParallaxEnabled).toBe(false);
    expect(soft.worldDecalsEnabled).toBe(false);
    expect(soft.maxStaticDecals).toBe(0);
    expect(soft.maxDynamicDecals).toBe(0);

    // Hardware GPU respects independent toggles
    const custom = resolveQualityPreset('high', false, 8, {
      interiorParallax: true,
      worldDecals: false,
    });
    expect(custom.interiorParallaxEnabled).toBe(true);
    expect(custom.worldDecalsEnabled).toBe(false);
    expect(custom.maxStaticDecals).toBe(0);
    expect(custom.maxDynamicDecals).toBe(0);
  });

  it('formats Stage 4 telemetry labels and sanitizes persisted Stage 4 toggles', () => {
    expect(formatStage4Label(true, 260, 4)).toBe('Parallax + 264 Decals');
    expect(formatStage4Label(true, 0, 0)).toBe('Parallax');
    expect(formatStage4Label(false, 120, 0)).toBe('120 Decals');
    expect(formatStage4Label(false, 0, 0)).toBe('OFF');

    expect(
      sanitizeGraphicsEffects({
        interiorParallax: true,
        worldDecals: false,
        invalid: 123,
      })
    ).toEqual({
      interiorParallax: true,
      worldDecals: false,
    });
  });
});
