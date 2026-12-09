import { describe, expect, it } from 'vitest';
import {
  CHARACTER_PALETTES,
  NEON_MONSOON_PALETTE,
  angleToCardinal,
  angleToFrameIndex,
  resolveCharacterFrame,
  resolveVehicleFrame,
} from '../assets';
import { SeededRng } from '../rng';
import { DEFAULT_SETTINGS } from '../save';
import { EnvironmentSystem } from '../systems/environment';

describe('Phase 2 Graphics — Palette & Animation System', () => {
  it('locks the Neon Monsoon 1987 palette to 32 colors with required signature accents', () => {
    const entries = Object.values(NEON_MONSOON_PALETTE);
    expect(entries.length).toBe(32);
    expect(NEON_MONSOON_PALETTE.hotPink.toLowerCase()).toBe('#ff2e88');
    expect(NEON_MONSOON_PALETTE.electricCyan.toLowerCase()).toBe('#00e5ff');
    expect(NEON_MONSOON_PALETTE.sodiumAmber.toLowerCase()).toBe('#ff9e3d');
    expect(Object.keys(CHARACTER_PALETTES).length).toBeGreaterThanOrEqual(8);
  });

  it('maps continuous radian angles to 4 cardinal directions accurately', () => {
    expect(angleToCardinal(0)).toBe('e');
    expect(angleToCardinal(Math.PI / 2)).toBe('s');
    expect(angleToCardinal(Math.PI)).toBe('w');
    expect(angleToCardinal(-Math.PI)).toBe('w');
    expect(angleToCardinal(-Math.PI / 2)).toBe('n');
  });

  it('quantizes vehicle angles cleanly across 16 pre-rotated frames with wrap-around', () => {
    expect(angleToFrameIndex(0, 16)).toBe(0);
    expect(angleToFrameIndex(Math.PI / 2, 16)).toBe(4);
    expect(angleToFrameIndex(Math.PI, 16)).toBe(8);
    expect(angleToFrameIndex(-Math.PI / 2, 16)).toBe(12);
    expect(angleToFrameIndex(Math.PI * 2 - 0.01, 16)).toBe(0);
    expect(resolveVehicleFrame('auto_rickshaw', Math.PI / 2, 16)).toBe('veh_auto_rickshaw_04');
  });

  it('resolves all six character animation states cleanly', () => {
    expect(resolveCharacterFrame('kai', 'idle', 's', 0)).toBe('char_kai_idle_s');
    expect(resolveCharacterFrame('kai', 'walk', 'e', 0)).toBe('char_kai_walk_e_0');
    expect(resolveCharacterFrame('kai', 'walk', 'e', 0.15)).toBe('char_kai_walk_e_1');
    expect(resolveCharacterFrame('kai', 'shoot', 'n', 0)).toBe('char_kai_shoot_n');
    expect(resolveCharacterFrame('kai', 'melee', 'w', 0.1)).toBe('char_kai_melee_w_1');
    expect(resolveCharacterFrame('kai', 'hurt', 's', 0)).toBe('char_kai_hurt_s');
    expect(resolveCharacterFrame('enemy_shark', 'death', 'e', 0)).toBe('char_enemy_shark_death_0');
  });
});

describe('Phase 2 Graphics — Day/Night & Weather Cycle', () => {
  it('advances the continuous 24h clock and adjusts nightLightStrength between night and day', () => {
    const env = new EnvironmentSystem(new SeededRng(42));
    const night = env.getState();
    expect(night.phaseLabel).toBe('Night');
    expect(night.nightLightStrength).toBe(1.0);

    // Advance 14 in-world hours (14 * 26s = 364s) to reach daytime (~12:00)
    let state = night;
    for (let i = 0; i < 364; i++) {
      state = env.update(1, { ...DEFAULT_SETTINGS, rainIntensity: 'light' });
    }
    expect(state.phaseLabel).toBe('Day');
    expect(state.nightLightStrength).toBeLessThan(0.6);
  });

  it('modulates wetness, rain density, and Web Audio rain parameters per weather state', () => {
    const env = new EnvironmentSystem(new SeededRng(99));

    env.syncFromSettings({ ...DEFAULT_SETTINGS, rainIntensity: 'light' });
    const clearState = env.getState();
    expect(clearState.weather).toBe('clear');
    expect(clearState.rainDensity).toBe(0);
    expect(clearState.puddleRate).toBe(0);

    env.syncFromSettings({ ...DEFAULT_SETTINGS, rainIntensity: 'storm' });
    const stormState = env.getState();
    expect(stormState.weather).toBe('heavy_monsoon');
    expect(stormState.rainDensity).toBe(1);
    expect(stormState.rainAudioGain).toBeGreaterThan(clearState.rainAudioGain);
    expect(stormState.rainAudioFreq).toBeGreaterThan(clearState.rainAudioFreq);
  });

  it('honors mission time-of-day locks (dawn, sunrise, monsoon_storm)', () => {
    const env = new EnvironmentSystem(new SeededRng(7));
    env.setMissionTimeLock('sunrise');
    const sunrise = env.update(10, DEFAULT_SETTINGS);
    expect(sunrise.phaseLabel).toBe('Dawn');
    expect(sunrise.clockHours).toBeCloseTo(6.35, 2);

    env.setMissionTimeLock('monsoon_storm');
    const storm = env.update(5, { ...DEFAULT_SETTINGS, rainIntensity: 'light' });
    expect(storm.weather).toBe('heavy_monsoon');
    expect(storm.wetness).toBe(1);
  });
});
