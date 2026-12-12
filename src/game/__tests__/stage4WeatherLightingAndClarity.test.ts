import { describe, expect, it } from 'vitest';
import { QUALITY_PRESET_SPECS, resolveQualityPreset } from '../render/qualityPresets';
import { Stage4AtmosphereFx } from '../render/stage4AtmosphereFx';
import { computeStage5FilmicParams, createStage5FilmicScratch } from '../render/stage5Params';
import { SeededRng } from '../rng';
import { DEFAULT_SETTINGS } from '../save';
import { EnvironmentSystem } from '../systems/environment';
import {
  computeDynamicCloudShadow,
  computeThunderDelaySec,
  computeTwilightLampWarmup,
  computeWeatherTargets,
  computeWindGust,
  createStormThunderState,
  stepAsymmetricWetness,
  stepStormThunderTrigger,
} from '../systems/weatherAtmosphere';

describe('Stage 4: Movement Blur Fix (Crisp On-Foot Clarity & Gameplay DoF)', () => {
  it('produces zero motion blur while walking or running on foot and only ramps at high vehicle speed', () => {
    const out = createStage5FilmicScratch();

    // Walking / sprinting on foot (playerVehSpeedRatio = 0 and slow roll 0.15)
    computeStage5FilmicParams(
      'PLAYING',
      0.0,
      140,
      28,
      0.85,
      0.28,
      false,
      false,
      true,
      true,
      7,
      true,
      6,
      true,
      out
    );
    expect(out.motionBlurStrength).toBe(0);
    expect(out.radialBlurStrength).toBe(0);
    expect(out.dofFocusRange).toBeGreaterThanOrEqual(550);
    expect(out.dofMaxBlurPx).toBeLessThanOrEqual(1.0);

    computeStage5FilmicParams(
      'PLAYING',
      0.15,
      140,
      28,
      0.85,
      0.28,
      false,
      false,
      true,
      true,
      7,
      true,
      6,
      true,
      out
    );
    expect(out.motionBlurStrength).toBe(0);
    expect(out.radialBlurStrength).toBe(0);

    // High-speed car chase engages controlled shutter & peripheral radial pull
    computeStage5FilmicParams(
      'PLAYING',
      0.9,
      140,
      28,
      0.85,
      0.28,
      false,
      false,
      true,
      true,
      7,
      true,
      6,
      true,
      out
    );
    expect(out.motionBlurStrength).toBeGreaterThan(0.35);
    expect(out.radialBlurStrength).toBeGreaterThan(0.18);
  });
});

describe('Stage 4: Dynamic Monsoon Weather, Asymmetric Wetness & Flash-to-Bang Thunder', () => {
  it('orders weather transition targets monotonically from clear -> drizzle -> heavy_monsoon', () => {
    const clear = computeWeatherTargets('clear');
    const drizzle = computeWeatherTargets('drizzle');
    const storm = computeWeatherTargets('heavy_monsoon');

    expect(clear.cloudCover).toBeLessThan(drizzle.cloudCover);
    expect(drizzle.cloudCover).toBeLessThan(storm.cloudCover);
    expect(clear.rainIntensity).toBe(0);
    expect(drizzle.rainIntensity).toBeGreaterThan(0.3);
    expect(storm.rainIntensity).toBe(1);
    expect(clear.baseWindKmh).toBeLessThan(drizzle.baseWindKmh);
    expect(drizzle.baseWindKmh).toBeLessThan(storm.baseWindKmh);
  });

  it('soaks rapidly in heavy rain and evaporates slowly afterward (faster in midday sun than night)', () => {
    // Soaking from dry (0.14) under downpour for 4 seconds
    let wet = 0.14;
    for (let i = 0; i < 40; i++) {
      wet = stepAsymmetricWetness(wet, 1.0, 0.2, 0.1);
    }
    expect(wet).toBeGreaterThan(0.85);

    // Drying from saturated (1.0) over 8 seconds: midday sun dries faster than midnight, and both stay glossy
    let sunWet = 1.0;
    let nightWet = 1.0;
    for (let i = 0; i < 80; i++) {
      sunWet = stepAsymmetricWetness(sunWet, 0.0, 1.0, 0.1);
      nightWet = stepAsymmetricWetness(nightWet, 0.0, 0.0, 0.1);
    }
    expect(sunWet).toBeLessThan(nightWet);
    expect(sunWet).toBeGreaterThan(0.5); // still glossy post-rain tarmac
    expect(nightWet).toBeGreaterThan(0.8);
  });

  it('computes deterministic NE monsoon gusts, moving cloud shadows, and smooth twilight lamp warm-up', () => {
    const g1 = computeWindGust(54, 12.5, 'heavy_monsoon');
    const g2 = computeWindGust(54, 12.5, 'heavy_monsoon');
    expect(g1).toEqual(g2);
    expect(g1.speedKmh).toBeGreaterThan(25);

    expect(computeDynamicCloudShadow(5000, 5000, 10, 0.05)).toBe(1.0);
    const shaded = computeDynamicCloudShadow(5000, 5000, 10, 0.95);
    expect(shaded).toBeGreaterThanOrEqual(0.65);
    expect(shaded).toBeLessThanOrEqual(1.0);

    // Smooth monotonic dusk sodium-vapor warm-up
    const noonClear = computeTwilightLampWarmup(12.0, 'clear', 0.2);
    const noonStorm = computeTwilightLampWarmup(12.0, 'heavy_monsoon', 0.96);
    const duskMid = computeTwilightLampWarmup(18.35, 'clear', 0.2);
    const midnight = computeTwilightLampWarmup(23.0, 'clear', 0.2);
    expect(noonStorm).toBeGreaterThan(noonClear + 0.2); // daytime storm headlights/lamps activate
    expect(duskMid).toBeGreaterThan(noonClear);
    expect(duskMid).toBeLessThan(midnight);
    expect(midnight).toBe(1.0);
  });

  it('schedules distance-delayed thunder at 343 m/s only during heavy_monsoon', () => {
    expect(computeThunderDelaySec(686)).toBeCloseTo(2.0, 4);

    const state = createStormThunderState();
    // Clear weather never fires thunder
    expect(stepStormThunderTrigger('clear', 0.1, 0.05, state)).toBe(0);

    // Heavy monsoon triggers a delayed thunder arrival within 5 seconds of a strike cycle
    let firedIntensity = 0;
    for (let t = 0; t < 5.0; t += 0.05) {
      const hit = stepStormThunderTrigger('heavy_monsoon', t, 0.05, state);
      if (hit > 0) {
        firedIntensity = hit;
        break;
      }
    }
    expect(firedIntensity).toBeGreaterThan(0.15);
    expect(firedIntensity).toBeLessThanOrEqual(1.0);
  });

  it('integrates smooth weather fronts and Post-Rain Coast label in EnvironmentSystem', () => {
    const env = new EnvironmentSystem(new SeededRng(1987));
    env.setMissionTimeLock('monsoon_storm');
    const storm = env.getState();
    expect(storm.cloudCover).toBeGreaterThan(0.9);
    expect(storm.fogHumidity).toBeGreaterThan(0.9);
    expect(storm.windSpeedKmh).toBeGreaterThan(30);

    // Switch to clear while wet -> displays Post-Rain Coast until tarmac evaporates
    env.setMissionTimeLock(null);
    env.syncFromSettings({ ...DEFAULT_SETTINGS, rainIntensity: 'light' });
    const afterClear = env.update(0.1, { ...DEFAULT_SETTINGS, rainIntensity: 'light' });
    expect(afterClear.weather).toBe('clear');
    expect(afterClear.wetness).toBeGreaterThan(0.5);
    expect(afterClear.weatherLabel).toBe('Post-Rain Coast');
  });
});

describe('Stage 4: Atmosphere FX Rig & Quality Tier Safety Guards', () => {
  it('updates 3D lightning bolt, rain splashes, and coastal mist headlessly and obeys reducedFlashing', () => {
    const fx = new Stage4AtmosphereFx({
      rainSplashesEnabled: true,
      maxRainSplashes: 96,
      coastalMistEnabled: true,
      lightningBoltsEnabled: true,
    });

    fx.update({
      focusX: 10000,
      focusZ: 10000,
      cameraX: 9900,
      cameraZ: 10100,
      worldTime: 0.07,
      rainDensity: 1.0,
      windSpeedKmh: 55,
      windAngleRad: 2.52,
      lightningIntensity: 0.9,
      stormCellAzimuthRad: 1.1,
      fogColorHex: 0x0c141f,
      daylight: 0.0,
      reducedFlashing: false,
    });
    // Bolt visible when lightning active and reducedFlashing false
    expect(fx.group.children[0].visible).toBe(true);
    // Rain splashes active
    expect(fx.group.children[1].visible).toBe(true);
    // Coastal mist active
    expect(fx.group.children[2].visible).toBe(true);

    // Under reducedFlashing, 3D lightning bolt must stay hidden
    fx.update({
      focusX: 10000,
      focusZ: 10000,
      cameraX: 9900,
      cameraZ: 10100,
      worldTime: 0.07,
      rainDensity: 1.0,
      windSpeedKmh: 55,
      windAngleRad: 2.52,
      lightningIntensity: 0.9,
      stormCellAzimuthRad: 1.1,
      fogColorHex: 0x0c141f,
      daylight: 0.0,
      reducedFlashing: true,
    });
    expect(fx.group.children[0].visible).toBe(false);

    // Low / SoftGL config turns all 3 FX off cleanly
    fx.setConfig({
      rainSplashesEnabled: false,
      maxRainSplashes: 0,
      coastalMistEnabled: false,
      lightningBoltsEnabled: false,
    });
    expect(fx.group.children[0].visible).toBe(false);
    expect(fx.group.children[1].visible).toBe(false);
    expect(fx.group.children[2].visible).toBe(false);
    fx.dispose();
  });

  it('keeps Low and Software-GL completely free of Stage 4 FX while scaling Med / High / Ultra', () => {
    const soft = resolveQualityPreset('ultra', true, 16);
    expect(soft.cloudShadowsEnabled).toBe(false);
    expect(soft.rainSplashesEnabled).toBe(false);
    expect(soft.maxRainSplashes).toBe(0);
    expect(soft.coastalMistEnabled).toBe(false);
    expect(soft.lightningBoltsEnabled).toBe(false);

    expect(QUALITY_PRESET_SPECS.low.cloudShadowsEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.rainSplashesEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.maxRainSplashes).toBe(0);
    expect(QUALITY_PRESET_SPECS.low.coastalMistEnabled).toBe(false);
    expect(QUALITY_PRESET_SPECS.low.lightningBoltsEnabled).toBe(false);

    expect(QUALITY_PRESET_SPECS.medium.cloudShadowsEnabled).toBe(true);
    expect(QUALITY_PRESET_SPECS.medium.maxRainSplashes).toBe(48);
    expect(QUALITY_PRESET_SPECS.high.maxRainSplashes).toBe(96);
    expect(QUALITY_PRESET_SPECS.ultra.maxRainSplashes).toBe(140);
  });
});
