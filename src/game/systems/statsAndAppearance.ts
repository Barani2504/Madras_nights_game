import type { KaiOutfitId } from '../types';
import type { RegionId } from '../world/regions';

/**
 * statsAndAppearance.ts — Stage 4 RPG Progression Stats, Gyms, Food & Barbers/Tailors
 */

export interface PlayerProgressionStats {
  fitness: number; // 0..100
  muscle: number; // 0..100
  stamina: number; // 0..100
  drivingSkill: number; // 0..100
  weaponSkill: number; // 0..100
  respect: number; // 0..100
}

export const DEFAULT_PLAYER_STATS: PlayerProgressionStats = {
  fitness: 30,
  muscle: 25,
  stamina: 35,
  drivingSkill: 20,
  weaponSkill: 15,
  respect: 10,
};

function clampStat(v: number): number {
  return Math.max(0, Math.min(100, Math.round(v)));
}

export function applyGymSession(
  stats: PlayerProgressionStats,
  activity: 'treadmill' | 'weights' | 'boxing'
): PlayerProgressionStats {
  if (activity === 'treadmill') {
    return { ...stats, fitness: clampStat(stats.fitness + 5), stamina: clampStat(stats.stamina + 6) };
  }
  if (activity === 'weights') {
    return { ...stats, muscle: clampStat(stats.muscle + 6), stamina: clampStat(stats.stamina + 2) };
  }
  return {
    ...stats,
    fitness: clampStat(stats.fitness + 4),
    muscle: clampStat(stats.muscle + 4),
    stamina: clampStat(stats.stamina + 4),
  };
}

export function applyFoodMeal(
  stats: PlayerProgressionStats,
  meal: 'idli_sambar' | 'filter_coffee' | 'biryani' | 'street_bajji'
): { stats: PlayerProgressionStats; healthGain: number; costInr: number } {
  if (meal === 'idli_sambar') {
    return { stats: { ...stats, stamina: clampStat(stats.stamina + 3), fitness: clampStat(stats.fitness + 1) }, healthGain: 35, costInr: 12 };
  }
  if (meal === 'filter_coffee') {
    return { stats: { ...stats, stamina: clampStat(stats.stamina + 5) }, healthGain: 15, costInr: 5 };
  }
  if (meal === 'biryani') {
    return { stats: { ...stats, muscle: clampStat(stats.muscle + 2), stamina: clampStat(stats.stamina + 2) }, healthGain: 65, costInr: 35 };
  }
  return { stats: { ...stats, fitness: clampStat(stats.fitness - 1) }, healthGain: 25, costInr: 8 };
}

export function applySkillTraining(
  stats: PlayerProgressionStats,
  skill: 'driving' | 'weapon' | 'respect',
  delta: number
): PlayerProgressionStats {
  if (skill === 'driving') return { ...stats, drivingSkill: clampStat(stats.drivingSkill + delta) };
  if (skill === 'weapon') return { ...stats, weaponSkill: clampStat(stats.weaponSkill + delta) };
  return { ...stats, respect: clampStat(stats.respect + delta) };
}

export type HairstyleId = 'classic_side_part' | 'madras_pompadour' | 'cropped_runner' | 'long_coastal';

export interface AppearanceShop {
  readonly id: string;
  readonly name: string;
  readonly kind: 'barber' | 'clothing' | 'tailor';
  readonly regionId: RegionId;
  readonly lat: number;
  readonly lon: number;
  readonly offersHairstyles?: readonly HairstyleId[];
  readonly offersOutfits?: readonly KaiOutfitId[];
  readonly priceRangeInr: readonly [number, number];
}

export const CHENNAI_APPEARANCE_SHOPS: readonly AppearanceShop[] = [
  { id: 'shop_barber_mylapore', name: 'Mylapore Classic Barber', kind: 'barber', regionId: 'marina_mylapore', lat: 13.0342, lon: 80.2706, offersHairstyles: ['classic_side_part', 'madras_pompadour', 'cropped_runner', 'long_coastal'], priceRangeInr: [15, 60] },
  { id: 'shop_tailor_tnagar', name: 'Pondy Bazaar Master Tailor', kind: 'tailor', regionId: 'central_commerce', lat: 13.0419, lon: 80.2376, offersOutfits: ['kai', 'kai_pink', 'kai_amber'], priceRangeInr: [80, 240] },
  { id: 'shop_clothes_egmore', name: 'Egmore Silk & Cotton House', kind: 'clothing', regionId: 'egmore_transit', lat: 13.0785, lon: 80.2588, offersOutfits: ['kai', 'kai_amber', 'kai_stealth'], priceRangeInr: [90, 320] },
  { id: 'shop_barber_annanagar', name: 'Tower Park Salon', kind: 'barber', regionId: 'anna_nagar_north', lat: 13.0846, lon: 80.2122, offersHairstyles: ['classic_side_part', 'madras_pompadour', 'cropped_runner'], priceRangeInr: [20, 75] },
];
