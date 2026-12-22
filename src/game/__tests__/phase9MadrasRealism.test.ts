import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  formatMetricDistance,
  MADRAS_1987_MAX_SKYLINE_M,
  MADRAS_1987_VEHICLE_DIMENSIONS_M,
  metersToWorld,
  METERS_PER_WORLD_UNIT,
  STOREY_HEIGHT_M,
  WORLD_UNITS_PER_METER,
  worldSpeedToKmh,
  worldSpeedToMps,
  worldToMeters,
} from '../scale';
import {
  computeLunarPosition,
  computeSolarColorTempK,
  computeSolarPosition,
  kelvinToRgb,
  MADRAS_DEFAULT_DAY_OF_YEAR,
  MADRAS_LAT_DEG,
  MADRAS_LON_DEG,
} from '../render/solarPosition';
import { QUALITY_PRESET_SPECS, resolveQualityPreset } from '../render/qualityPresets';
import { ModelRegistry } from '../render/modelRegistry';
import { classifyMadrasBuilding } from '../render/cityBuilder';
import { DEFAULT_SETTINGS, loadSettings, persistSettings } from '../save';
import type { BuildingRect } from '../types';

describe('Phase 9: 1987 Madras Real-World Scale Contract', () => {
  it('converts bidirectionally between real-world metres and Marina Coast world units', () => {
    expect(WORLD_UNITS_PER_METER).toBe(13.5);
    expect(METERS_PER_WORLD_UNIT).toBeCloseTo(1 / 13.5, 6);
    expect(metersToWorld(10)).toBeCloseTo(135, 4);
    expect(worldToMeters(135)).toBeCloseTo(10, 4);
    expect(STOREY_HEIGHT_M).toBe(3.2);
    expect(MADRAS_1987_MAX_SKYLINE_M).toBe(54);
  });

  it('computes accurate metric speed and distance formatting', () => {
    // 13.5 world units/s = 1 m/s = 3.6 km/h -> 135 wu/s = 10 m/s = 36 km/h
    expect(worldSpeedToMps(135)).toBeCloseTo(10, 4);
    expect(worldSpeedToKmh(135)).toBe(36);
    expect(worldSpeedToKmh(-270)).toBe(72);

    expect(formatMetricDistance(135)).toBe('10 m');
    expect(formatMetricDistance(13500)).toBe('1.00 km');
    expect(formatMetricDistance(-50)).toBe('0 m');
  });

  it('encodes authentic 1987 Madras vehicle dimensions in metres', () => {
    expect(MADRAS_1987_VEHICLE_DIMENSIONS_M.rusty_sedan.lengthM).toBeCloseTo(4.32, 2);
    expect(MADRAS_1987_VEHICLE_DIMENSIONS_M.auto_rickshaw.lengthM).toBeCloseTo(2.63, 2);
    expect(MADRAS_1987_VEHICLE_DIMENSIONS_M.scooter.widthM).toBeLessThan(1.0);
  });
});

describe('Phase 9: Madras Astronomical Solar & Lunar Position (13.0827° N, 80.2707° E)', () => {
  it('places equinox solar noon near 77° altitude in Madras', () => {
    // Day 80 (~March 21 equinox), IST solar noon in Madras is ~12:15 local time
    const noon = computeSolarPosition(12.25, 80, MADRAS_LAT_DEG, MADRAS_LON_DEG);
    expect(noon.altitudeDeg).toBeGreaterThan(72);
    expect(noon.altitudeDeg).toBeLessThan(82);
    expect(noon.isDay).toBe(true);
    expect(noon.daylight).toBeGreaterThan(0.95);
    // Direction vector is normalized
    const len = Math.hypot(noon.dirX, noon.dirY, noon.dirZ);
    expect(len).toBeCloseTo(1, 4);
  });

  it('rises in the East (+X) and sets in the West (-X) on 15 Oct 1987', () => {
    const morning = computeSolarPosition(7.0, MADRAS_DEFAULT_DAY_OF_YEAR);
    const evening = computeSolarPosition(17.2, MADRAS_DEFAULT_DAY_OF_YEAR);
    const midnight = computeSolarPosition(0.5, MADRAS_DEFAULT_DAY_OF_YEAR);

    // Morning sun is in eastern hemisphere (azimuth 60°..130°, dirX > 0)
    expect(morning.azimuthDeg).toBeGreaterThan(60);
    expect(morning.azimuthDeg).toBeLessThan(130);
    expect(morning.dirX).toBeGreaterThan(0.5);

    // Evening sun is in western hemisphere (azimuth 230°..300°, dirX < 0)
    expect(evening.azimuthDeg).toBeGreaterThan(230);
    expect(evening.azimuthDeg).toBeLessThan(300);
    expect(evening.dirX).toBeLessThan(-0.5);

    // Midnight sun is well below horizon
    expect(midnight.altitudeDeg).toBeLessThan(-40);
    expect(midnight.isDay).toBe(false);
    expect(midnight.daylight).toBe(0);
  });

  it('produces physically plausible lunar position and Kelvin RGB conversion', () => {
    const nightSun = computeSolarPosition(22.0, MADRAS_DEFAULT_DAY_OF_YEAR);
    const moon = computeLunarPosition(nightSun);
    const len = Math.hypot(moon.dirX, moon.dirY, moon.dirZ);
    expect(len).toBeCloseTo(1, 4);

    const kTwilight = computeSolarColorTempK(3, false);
    const kNoon = computeSolarColorTempK(65, false);
    const kStorm = computeSolarColorTempK(65, true);
    expect(kTwilight).toBeLessThan(4000);
    expect(kNoon).toBeGreaterThan(5000);
    expect(kStorm).toBeGreaterThan(kNoon);

    const warm = kelvinToRgb(2400);
    const cool = kelvinToRgb(7200);
    expect(warm.r).toBeGreaterThan(warm.b);
    expect(cool.b).toBeGreaterThanOrEqual(cool.r * 0.9);
    for (const c of [warm.r, warm.g, warm.b, cool.r, cool.g, cool.b]) {
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThanOrEqual(1);
    }
  });
});

describe('Phase 9: Quality Presets & Software WebGL Guardrails', () => {
  it('resolves auto preset by hardware concurrency and respects explicit presets', () => {
    expect(resolveQualityPreset('auto', false, 2).id).toBe('low');
    expect(resolveQualityPreset('auto', false, 4).id).toBe('medium');
    expect(resolveQualityPreset('auto', false, 8).id).toBe('high');
    expect(resolveQualityPreset('ultra', false, 4).id).toBe('ultra');
    expect(QUALITY_PRESET_SPECS.ultra.shadowMapSize).toBe(4096);
  });

  it('forces shadows, bloom, and dynamicSkyIbl off on Software WebGL even if ultra is requested', () => {
    const resolved = resolveQualityPreset('ultra', true, 16);
    expect(resolved.shadowsEnabled).toBe(false);
    expect(resolved.bloomEnabled).toBe(false);
    expect(resolved.dynamicSkyIbl).toBe(false);
    expect(resolved.pixelRatioCap).toBe(1.0);
  });
});

describe('Phase 9: Offline-First ModelRegistry & 1987 Madras City Typologies', () => {
  it('falls back synchronously to procedural generators when GLB is absent', async () => {
    const registry = new ModelRegistry();
    expect(registry.hasLoaded('vehicle_ambassador_1987')).toBe(false);

    const loaded = await registry.preloadAsset('vehicle_ambassador_1987');
    expect(loaded).toBe(false);

    let fallbackCalled = false;
    const rig = registry.resolveSync('vehicle_ambassador_1987', () => {
      fallbackCalled = true;
      return { group: new THREE.Group(), kind: 'procedural' };
    });
    expect(fallbackCalled).toBe(true);
    expect(rig.kind).toBe('procedural');
    expect(rig.group).toBeInstanceOf(THREE.Group);

    registry.dispose();
  });

  it('classifies Marina Coast buildings into authentic 1987 Madras typologies', () => {
    const seen = new Set<string>();
    const sampleBuildings: BuildingRect[] = [
      { id: 'b_court', x: 0, y: 0, w: 120, h: 100, district: 'george_town', roofColor: '#222', wallColor: '#333', heightOffset: 10, label: 'High Court' },
      { id: 'b_cin', x: 200, y: 0, w: 120, h: 100, district: 't_nagar', roofColor: '#222', wallColor: '#333', heightOffset: 8, label: 'Regal Cinema' },
      { id: 'b_wh', x: 400, y: 0, w: 120, h: 100, district: 'harbour', roofColor: '#222', wallColor: '#333', heightOffset: 6, label: 'Port Warehouse' },
      { id: 'b_sh', x: 600, y: 0, w: 80, h: 80, district: 'mylapore', roofColor: '#222', wallColor: '#333', heightOffset: 5, label: 'Tea Stall' },
    ];
    sampleBuildings.forEach((b, idx) => {
      seen.add(classifyMadrasBuilding(b, idx));
    });
    expect(seen.has('indo_saracenic')).toBe(true);
    expect(seen.has('cinema_hall')).toBe(true);
    expect(seen.has('warehouse')).toBe(true);
    expect(seen.has('shophouse')).toBe(true);

    const syntheticTemple: BuildingRect = {
      id: 'b_temple_test',
      x: 100,
      y: 100,
      w: 180,
      h: 140,
      district: 'mylapore',
      roofColor: '#223344',
      wallColor: '#334455',
      heightOffset: 10,
      label: 'Kapaleeshwarar Kovil',
    };
    expect(classifyMadrasBuilding(syntheticTemple, 0)).toBe('temple_gopuram');

    const syntheticLic: BuildingRect = {
      id: 'b_lic_test',
      x: 500,
      y: 500,
      w: 200,
      h: 140,
      district: 't_nagar',
      roofColor: '#223344',
      wallColor: '#334455',
      heightOffset: 16,
      label: 'Mount Road Tower',
    };
    expect(classifyMadrasBuilding(syntheticLic, 1)).toBe('lic_tower');
  });

  it('persists and sanitizes qualityPreset in GameSettings', () => {
    const store = new Map<string, string>();
    const mockStorage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
    };

    expect(DEFAULT_SETTINGS.qualityPreset).toBe('auto');
    persistSettings({ ...DEFAULT_SETTINGS, qualityPreset: 'high' }, mockStorage);
    expect(loadSettings(mockStorage).qualityPreset).toBe('high');

    // Invalid value falls back safely to auto
    persistSettings(
      {
        ...DEFAULT_SETTINGS,
        qualityPreset: 'invalid_preset' as unknown as typeof DEFAULT_SETTINGS.qualityPreset,
      },
      mockStorage
    );
    expect(loadSettings(mockStorage).qualityPreset).toBe('auto');
  });
});
