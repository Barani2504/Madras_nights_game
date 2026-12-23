import { describe, expect, it } from 'vitest';
import {
  CHENNAI_APPEARANCE_SHOPS,
  DEFAULT_PLAYER_STATS,
  applyFoodMeal,
  applyGymSession,
  applySkillTraining,
} from '../systems/statsAndAppearance';
import {
  CHENNAI_FICTIONAL_TURF_ZONES,
  CHENNAI_PROPERTIES,
  computeDailyPropertyIncome,
  computeTurfDailyIncome,
  purchaseProperty,
} from '../systems/propertiesAndTurf';
import {
  CHENNAI_COLLECTIBLES_60,
  CHENNAI_SIDE_JOBS,
  computeCollectibleProgress,
} from '../systems/sideActivitiesAndCollectibles';
import {
  CHENNAI_RADIO_STATIONS,
  getRegionalWantedProfile,
  spawnDeterministicWorldEvent,
} from '../systems/radioAndWorldEvents';
import {
  FORBIDDEN_CHEAT_KEYS,
  QA_CHEAT_CODES,
  resolveQaCheat,
} from '../systems/qaCheats';
import { SeededRng } from '../rng';
import { CURRENT_SAVE_VERSION, migrateSaveState } from '../save';

describe('Stage 4 — San Andreas-Style Systems & Save Schema v4', () => {
  it('updates progression stats cleanly via gym, food, and training with [0,100] clamps', () => {
    const afterGym = applyGymSession(applyGymSession(DEFAULT_PLAYER_STATS, 'treadmill'), 'weights');
    expect(afterGym.fitness).toBeGreaterThan(DEFAULT_PLAYER_STATS.fitness);
    expect(afterGym.muscle).toBeGreaterThan(DEFAULT_PLAYER_STATS.muscle);
    const meal = applyFoodMeal(afterGym, 'idli_sambar');
    expect(meal.healthGain).toBeGreaterThan(0);
    expect(meal.costInr).toBeGreaterThan(0);
    const maxed = applySkillTraining(meal.stats, 'driving', 500);
    expect(maxed.drivingSkill).toBe(100);
    expect(CHENNAI_APPEARANCE_SHOPS.length).toBeGreaterThanOrEqual(4);
  });

  it('handles property purchases, passive income, garages, and fictional turf zones', () => {
    expect(CHENNAI_PROPERTIES.length).toBeGreaterThanOrEqual(8);
    const buy = purchaseProperty([], 10_000, 'prop_mylapore_workshop');
    expect(buy.ok).toBe(true);
    expect(buy.cashInr).toBe(3500);
    expect(computeDailyPropertyIncome(buy.ownedIds)).toBe(450);
    expect(purchaseProperty(buy.ownedIds, 99_999, 'prop_mylapore_workshop').ok).toBe(false);

    expect(CHENNAI_FICTIONAL_TURF_ZONES.length).toBe(7);
    expect(computeTurfDailyIncome(['turf_z2_coastal', 'turf_z0_neon'])).toBe(670);
  });

  it('provides 10 side jobs (incl. driving & flight schools) and 60 tracked collectibles', () => {
    expect(CHENNAI_SIDE_JOBS.some((j) => j.kind === 'driving_school')).toBe(true);
    expect(CHENNAI_SIDE_JOBS.some((j) => j.kind === 'flight_school')).toBe(true);
    expect(CHENNAI_COLLECTIBLES_60.length).toBe(60);
    const prog = computeCollectibleProgress([
      CHENNAI_COLLECTIBLES_60[0].id,
      CHENNAI_COLLECTIBLES_60[1].id,
    ]);
    expect(prog.totalCollected).toBe(2);
    expect(prog.totalAvailable).toBe(60);
  });

  it('exposes fictional radio, regional wanted rules, deterministic events, and conflict-free QA cheats', () => {
    expect(CHENNAI_RADIO_STATIONS.length).toBeGreaterThanOrEqual(6);
    expect(getRegionalWantedProfile('egmore_transit').railwayPoliceActive).toBe(true);
    expect(getRegionalWantedProfile('marina_mylapore').railwayPoliceActive).toBe(false);

    const a = spawnDeterministicWorldEvent('marina_mylapore', new SeededRng(42), 1);
    const b = spawnDeterministicWorldEvent('marina_mylapore', new SeededRng(42), 1);
    expect(a).toEqual(b);

    for (const c of QA_CHEAT_CODES) {
      for (const ch of c.code) {
        expect(FORBIDDEN_CHEAT_KEYS.has(ch), `cheat ${c.code} collides with key ${ch}`).toBe(false);
      }
    }
    expect(resolveQaCheat('ABCKNGT')?.action).toBe('unlock_all_regions');
    expect(resolveQaCheat('XXJNPX')?.action).toBe('toggle_period');
    expect(resolveQaCheat('BUZZ')?.action).toBe('summon_helicopter');

    const v3Migrated = migrateSaveState({
      version: 3,
      cash: 1200,
      completedMissionIds: [],
      currentMissionIndex: 0,
      unlockedWeapons: ['fists'],
      collectedReels: [],
      completedJumps: [],
      respect: 15,
      storedVehicles: ['rusty_sedan'],
      ownedOutfits: ['kai'],
      equippedOutfit: 'kai',
    });
    expect(v3Migrated.version).toBe(CURRENT_SAVE_VERSION);
    expect(v3Migrated.playerStats?.fitness).toBe(DEFAULT_PLAYER_STATS.fitness);
    expect(v3Migrated.ownedPropertyIds).toEqual([]);
    expect(v3Migrated.collectibleIds).toEqual([]);
  });
});
