import type { ChennaiZoneId } from './chennaiRegions';
import type { ChennaiPeriod } from './chennaiPeriodData';

/**
 * livingCity.ts — Stage 5 Living-City Depth per Zone (Z0..Z7)
 *
 * Pure, zero-allocation hot-path helpers covering:
 *   - 24-hour time-of-day crowd curves, vendors, noise dB, lighting accents & NPC outfits
 *   - Adaptive NPC & vehicle caps by quality tier (Low / Medium / High) + distance LOD
 *   - Footpath / crosswalk / bus-stop pedestrian rules & vehicle LHT compliance
 *   - Suburban rail (both eras) and CMRL Metro (2026-only) timetable headways
 */

export interface ZoneLivingProfile {
  readonly zoneId: ChennaiZoneId;
  readonly label: string;
  readonly vendors: readonly string[];
  readonly noiseDbDay: number;
  readonly noiseDbNight: number;
  readonly accentColorHex: number;
  readonly npcClothingSet: readonly string[];
  /** 24 hourly crowd multipliers [0..1] indexed by local hour 0..23. */
  readonly hourlyCurve: readonly number[];
  readonly hourlyCurve2026?: readonly number[];
}

export const ZONE_LIVING_PROFILES: readonly ZoneLivingProfile[] = [
  {
    zoneId: 0,
    label: 'T. Nagar Shoppers & Neon Strip',
    vendors: ['flower_garland', 'silk_hawker', 'filter_coffee', 'cassette_stall'],
    noiseDbDay: 78,
    noiseDbNight: 66,
    accentColorHex: 0xff2e7a,
    npcClothingSet: ['silk_saree', 'cotton_shirt_trouser', 'shopper_tote', 'college_kurta'],
    hourlyCurve: [0.12, 0.08, 0.06, 0.08, 0.14, 0.25, 0.38, 0.52, 0.65, 0.78, 0.88, 0.94, 0.9, 0.85, 0.88, 0.92, 0.98, 1.0, 0.98, 0.94, 0.8, 0.55, 0.34, 0.18],
  },
  {
    zoneId: 1,
    label: "Parry's / George Town Traders (Dawn Peak)",
    vendors: ['handcart_produce', 'tea_boiler', 'wholesale_spice', 'newspaper_stand'],
    noiseDbDay: 82,
    noiseDbNight: 52,
    accentColorHex: 0xf59e0b,
    npcClothingSet: ['veshti_shirt', 'dock_worker_khaki', 'trader_cotton', 'saree_cotton'],
    hourlyCurve: [0.14, 0.12, 0.16, 0.28, 0.55, 0.82, 0.95, 1.0, 0.98, 0.92, 0.88, 0.8, 0.7, 0.65, 0.62, 0.68, 0.64, 0.55, 0.44, 0.34, 0.26, 0.2, 0.16, 0.14],
  },
  {
    zoneId: 2,
    label: 'Marina Promenade & Mylapore (Sunrise & Evening)',
    vendors: ['roasted_corn', 'balloon_seller', 'sundal_cart', 'jasmine_vendor'],
    noiseDbDay: 64,
    noiseDbNight: 58,
    accentColorHex: 0x22d3ee,
    npcClothingSet: ['evening_saree', 'casual_shirt', 'coastal_dhoti', 'student_casual'],
    hourlyCurve: [0.08, 0.05, 0.04, 0.06, 0.18, 0.58, 0.82, 0.72, 0.48, 0.34, 0.28, 0.26, 0.24, 0.26, 0.34, 0.58, 0.88, 1.0, 0.98, 0.9, 0.7, 0.42, 0.22, 0.12],
  },
  {
    zoneId: 3,
    label: 'Egmore / Central Rail Commuters',
    vendors: ['tiffin_cart', 'tea_stall', 'book_rack', 'magazine_kiosk'],
    noiseDbDay: 80,
    noiseDbNight: 64,
    accentColorHex: 0xfbbf24,
    npcClothingSet: ['commuter_shirt', 'porter_red', 'rail_uniform', 'traveler_bag'],
    hourlyCurve: [0.22, 0.18, 0.16, 0.24, 0.45, 0.72, 0.92, 0.98, 0.94, 0.8, 0.72, 0.68, 0.64, 0.72, 0.8, 0.86, 0.92, 0.96, 0.92, 0.84, 0.72, 0.62, 0.44, 0.3],
  },
  {
    zoneId: 4,
    label: 'Anna Nagar Residents & Perambur Workers',
    vendors: ['bakery_cart', 'vegetable_pushcart', 'milk_booth', 'tea_stall'],
    noiseDbDay: 58,
    noiseDbNight: 42,
    accentColorHex: 0x34d399,
    npcClothingSet: ['morning_walker', 'factory_blue', 'homemaker_saree', 'school_student'],
    hourlyCurve: [0.06, 0.04, 0.04, 0.06, 0.14, 0.48, 0.78, 0.84, 0.62, 0.42, 0.34, 0.32, 0.3, 0.36, 0.48, 0.56, 0.7, 0.82, 0.76, 0.62, 0.4, 0.22, 0.12, 0.08],
  },
  {
    zoneId: 5,
    label: 'Guindy / Saidapet / Velachery Mixed Belt',
    vendors: ['tea_stall', 'idli_tiffin', 'cycle_repair', 'fruit_cart'],
    noiseDbDay: 72,
    noiseDbNight: 50,
    accentColorHex: 0xf97316,
    npcClothingSet: ['industrial_uniform', 'cotton_shirt', 'saree_everyday', 'scooter_rider'],
    hourlyCurve: [0.1, 0.08, 0.08, 0.1, 0.22, 0.46, 0.74, 0.88, 0.82, 0.66, 0.56, 0.52, 0.5, 0.58, 0.68, 0.78, 0.86, 0.9, 0.76, 0.58, 0.38, 0.24, 0.16, 0.12],
  },
  {
    zoneId: 6,
    label: 'OMR Fringe (1987) / IT Corridor Staff (2026)',
    vendors: ['tender_coconut', 'tea_shop', 'food_truck_2026'],
    noiseDbDay: 52,
    noiseDbNight: 40,
    accentColorHex: 0x38bdf8,
    npcClothingSet: ['coastal_casual', 'it_badge_polo', 'office_formal'],
    // Low coastal fringe in 1987
    hourlyCurve: [0.04, 0.03, 0.03, 0.04, 0.08, 0.16, 0.24, 0.28, 0.26, 0.22, 0.2, 0.18, 0.16, 0.18, 0.22, 0.26, 0.3, 0.28, 0.22, 0.16, 0.1, 0.06, 0.05, 0.04],
    // Busy IT shifts in 2026
    hourlyCurve2026: [0.14, 0.1, 0.08, 0.08, 0.14, 0.24, 0.44, 0.74, 0.96, 0.92, 0.68, 0.58, 0.64, 0.62, 0.58, 0.66, 0.84, 0.98, 0.96, 0.82, 0.62, 0.42, 0.28, 0.18],
  },
  {
    zoneId: 7,
    label: 'ORR / Bypass / Ambattur Fringe',
    vendors: ['highway_dhaba', 'tea_bunk', 'tyre_puncture_stall'],
    noiseDbDay: 66,
    noiseDbNight: 48,
    accentColorHex: 0xa78bfa,
    npcClothingSet: ['lorry_driver', 'factory_worker', 'suburban_casual'],
    hourlyCurve: [0.14, 0.12, 0.12, 0.14, 0.22, 0.38, 0.54, 0.62, 0.58, 0.48, 0.42, 0.38, 0.36, 0.4, 0.46, 0.52, 0.58, 0.56, 0.48, 0.38, 0.28, 0.22, 0.18, 0.15],
  },
];

export function crowdMultiplierAtHour(
  zoneId: ChennaiZoneId,
  hour: number,
  period: ChennaiPeriod = '1987'
): number {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  const prof = ZONE_LIVING_PROFILES[zoneId] ?? ZONE_LIVING_PROFILES[0];
  const curve = period === '2026' && prof.hourlyCurve2026 ? prof.hourlyCurve2026 : prof.hourlyCurve;
  return curve[h];
}

export type QualityTierId = 'low' | 'medium' | 'high';

export interface AdaptivePopulationCap {
  readonly tier: QualityTierId;
  readonly maxNpcs: number;
  readonly maxVehicles: number;
  readonly fullAiRadiusM: number;
  readonly simpleRadiusM: number;
  readonly despawnRadiusM: number;
  readonly targetFrameMs: number;
}

export const ADAPTIVE_POPULATION_CAPS: Readonly<Record<QualityTierId, AdaptivePopulationCap>> = {
  low: { tier: 'low', maxNpcs: 45, maxVehicles: 28, fullAiRadiusM: 120, simpleRadiusM: 280, despawnRadiusM: 420, targetFrameMs: 33.3 },
  medium: { tier: 'medium', maxNpcs: 110, maxVehicles: 60, fullAiRadiusM: 220, simpleRadiusM: 520, despawnRadiusM: 760, targetFrameMs: 16.7 },
  high: { tier: 'high', maxNpcs: 200, maxVehicles: 96, fullAiRadiusM: 320, simpleRadiusM: 780, despawnRadiusM: 1100, targetFrameMs: 16.7 },
};

export type EntityLodState = 'full_ai' | 'simple' | 'despawn';

export function resolveEntityLodState(distMeters: number, tier: QualityTierId): EntityLodState {
  const cap = ADAPTIVE_POPULATION_CAPS[tier];
  if (distMeters <= cap.fullAiRadiusM) return 'full_ai';
  if (distMeters <= cap.simpleRadiusM) return 'simple';
  return 'despawn';
}

export const PEDESTRIAN_AND_TRAFFIC_RULES = {
  usesOsmFootpaths: true,
  expectedOsmFootpathCount: 1007,
  crosswalkPriority: true,
  busStopQueueSpacingMeters: 1.2,
  teaStallDwellProbability: 0.22,
  leftHandTraffic: true,
  obeysTrafficSignals: true,
} as const;

export interface TransitScheduleStatus {
  readonly active: boolean;
  readonly headwayMin: number;
  readonly nextArrivalMin: number;
  readonly label: string;
}

export function getTransitScheduleState(
  mode: 'suburban_rail' | 'metro',
  hour: number,
  minute: number,
  period: ChennaiPeriod
): TransitScheduleStatus {
  if (mode === 'metro' && period !== '2026') {
    return { active: false, headwayMin: 0, nextArrivalMin: 0, label: 'Metro unavailable in 1987 mode' };
  }
  const minsOfDay = (((hour % 24) + 24) % 24) * 60 + Math.max(0, Math.min(59, Math.floor(minute)));
  const startMin = mode === 'metro' ? 5 * 60 : 4 * 60;
  const endMin = mode === 'metro' ? 23 * 60 : 23 * 60 + 30;
  if (minsOfDay < startMin || minsOfDay > endMin) {
    return { active: false, headwayMin: 0, nextArrivalMin: 0, label: 'Service closed overnight' };
  }
  const isPeak = (hour >= 8 && hour <= 11) || (hour >= 17 && hour <= 21);
  const headwayMin =
    mode === 'metro' ? (isPeak ? 6 : 12) : isPeak ? 8 : 18;
  const nextArrivalMin = headwayMin - (minsOfDay % headwayMin);
  return {
    active: true,
    headwayMin,
    nextArrivalMin,
    label: `${mode === 'metro' ? 'CMRL Metro' : 'Suburban EMU'} every ${headwayMin} min`,
  };
}
