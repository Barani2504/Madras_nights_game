import { describe, expect, it } from 'vitest';
import {
  MAX_KERB_STEP_UP_M,
  computeNarrowLaneCameraDistWu,
  getPedestrianWalkSpeedWu,
  resolveSafeVehicleExitPos,
  stepHumanVertical,
} from '../world/humanGameplay';
import { HUMAN_REFERENCES, MACRO_WU_PER_METER, STREET_REFERENCES, metersToWu } from '../world/units';
import { DEFAULT_SAVE, migrateLegacySaveToChennai, migrateSaveState } from '../save';

describe('Phase 6 — Human Gameplay, Kerbs/Stairs, Safe Exit, Narrow Camera & Saves', () => {
  it('simulates jump arc gravity and smooth kerb/stair step-up anchored to units.ts', () => {
    expect(MAX_KERB_STEP_UP_M).toBeCloseTo(STREET_REFERENCES.kerbHeightM.value + 0.05, 3);

    // Jump rises and lands back on ground
    let s = { yM: 0, vyMps: 0, grounded: true };
    s = stepHumanVertical(s, 0, 0.05, true);
    expect(s.grounded).toBe(false);
    expect(s.yM).toBeGreaterThan(0);

    let maxH = s.yM;
    for (let i = 0; i < 40; i++) {
      s = stepHumanVertical(s, 0, 0.05, false);
      if (s.yM > maxH) maxH = s.yM;
      if (s.grounded) break;
    }
    expect(maxH).toBeGreaterThan(0.8);
    expect(maxH).toBeLessThan(1.4);
    expect(s.grounded).toBe(true);
    expect(s.yM).toBe(0);

    // Kerb step-up climbs smoothly rather than snapping instantaneously
    const kerb = stepHumanVertical({ yM: 0, vyMps: 0, grounded: true }, 0.15, 0.02, false);
    expect(kerb.yM).toBeGreaterThan(0);
    expect(kerb.yM).toBeLessThan(0.15);
  });

  it('clamps chase camera boom cleanly inside narrow George Town / T. Nagar lanes', () => {
    const pref = 20;
    expect(computeNarrowLaneCameraDistWu(pref, null)).toBe(pref);
    expect(computeNarrowLaneCameraDistWu(pref, 30)).toBe(pref);
    const clamped = computeNarrowLaneCameraDistWu(pref, 9.0);
    expect(clamped).toBeLessThan(9.0);
    expect(clamped).toBeGreaterThanOrEqual(4.5 * MACRO_WU_PER_METER);
  });

  it('exits parked vehicles on clear LHT kerbside door first, falling back to right/rear when blocked', () => {
    const clearLeft = resolveSafeVehicleExitPos({
      vehX: 0,
      vehZ: 0,
      vehYaw: 0,
      halfWidthWu: 1.5,
      isBlocked: () => false,
    });
    expect(clearLeft.side).toBe('left');
    expect(clearLeft.x).toBeLessThan(0);

    const blockedLeft = resolveSafeVehicleExitPos({
      vehX: 0,
      vehZ: 0,
      vehYaw: 0,
      halfWidthWu: 1.5,
      isBlocked: (x) => x < 0,
    });
    expect(blockedLeft.side).toBe('right');
    expect(blockedLeft.x).toBeGreaterThan(0);

    const blockedSides = resolveSafeVehicleExitPos({
      vehX: 0,
      vehZ: 0,
      vehYaw: 0,
      halfWidthWu: 1.5,
      isBlocked: (x, z) => z >= -1,
    });
    expect(blockedSides.side).toBe('rear');
    expect(blockedSides.z).toBeLessThan(0);
  });

  it('keeps pedestrian walking speeds realistic and routed through units.ts', () => {
    const minW = getPedestrianWalkSpeedWu(0);
    const maxW = getPedestrianWalkSpeedWu(1);
    expect(minW).toBeGreaterThan(metersToWu(1.0));
    expect(maxW).toBeLessThan(metersToWu(2.0));
    expect(minW).toBeLessThanOrEqual(metersToWu(HUMAN_REFERENCES.walkSpeedMps.value));
    expect(maxW).toBeGreaterThanOrEqual(metersToWu(HUMAN_REFERENCES.walkSpeedMps.value));
  });

  it('preserves save/load round-trip and migrates legacy district saves cleanly to Chennai', () => {
    const legacy = {
      ...DEFAULT_SAVE,
      version: 1,
      cash: 4250,
      district: 'film_street',
    } as unknown as Parameters<typeof migrateLegacySaveToChennai>[0];
    const migrated = migrateLegacySaveToChennai(legacy);
    expect(migrated.version).toBe(4);
    expect(migrated.cash).toBe(4250);
    expect(migrated.district).toBe('t_nagar');
    expect(migrated.completedMissionIds).toEqual([]);

    const sanitized = migrateSaveState({
      ...migrated,
      cash: -999,
      respect: -10,
    });
    expect(sanitized.cash).toBeGreaterThanOrEqual(0);
    expect(sanitized.respect).toBeGreaterThanOrEqual(0);
  });
});
