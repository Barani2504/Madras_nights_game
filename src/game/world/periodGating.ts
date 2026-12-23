import type { ChennaiPeriod } from './chennaiPeriodData';
import { CHENNAI_LANDMARKS, type ChennaiLandmarkSpec } from './landmarks';

/**
 * periodGating.ts — Authoritative Opening/Production-Year Gating for 1987 vs 2026
 *
 * Ensures historically accurate 1987 Madras:
 *   - Flyovers, stations, towers & IT parks only appear when `openingYear <= activeYear`.
 *   - Modern supercars / modern motorcycles / low-floor buses are restricted to 2026 free roam
 *     or explicit cheat-only spawning.
 *   - 1987 street traffic uses classic Indian vehicles (Ambassador, Premier Padmini, Maruti 800,
 *     Bajaj Chetak, Royal Enfield, MTC classic coach, Bajaj auto-rickshaw, lorries).
 */

export interface PeriodVehiclePolicy {
  readonly assetId: string;
  readonly label: string;
  readonly productionYear: number;
  readonly streetIn1987: boolean;
  readonly cheatOnlyIn1987: boolean;
  readonly source: string;
  readonly confidence: 'high' | 'medium' | 'low';
}

export const CHENNAI_VEHICLE_PERIOD_POLICIES: readonly PeriodVehiclePolicy[] = [
  // Authentic 1987 Madras street traffic
  { assetId: 'vehicle_ambassador', label: 'Hindustan Ambassador', productionYear: 1957, streetIn1987: true, cheatOnlyIn1987: false, source: 'HM Ambassador production 1957–2014', confidence: 'high' },
  { assetId: 'veh_rusty_sedan', label: 'Premier Padmini Sedan', productionYear: 1973, streetIn1987: true, cheatOnlyIn1987: false, source: 'Premier Padmini 1973–2000', confidence: 'high' },
  { assetId: 'veh_city_car_4', label: 'Maruti 800 Taxi', productionYear: 1983, streetIn1987: true, cheatOnlyIn1987: false, source: 'Maruti 800 launched Dec 1983', confidence: 'high' },
  { assetId: 'veh_tuktuk', label: 'Bajaj RE Auto-Rickshaw', productionYear: 1977, streetIn1987: true, cheatOnlyIn1987: false, source: 'Bajaj RE auto-rickshaw', confidence: 'high' },
  { assetId: 'vehicle_chetak_scooter', label: 'Bajaj Chetak Scooter', productionYear: 1972, streetIn1987: true, cheatOnlyIn1987: false, source: 'Bajaj Chetak 1972–2006', confidence: 'high' },
  { assetId: 'veh_classic_motorbike', label: 'Royal Enfield Bullet', productionYear: 1955, streetIn1987: true, cheatOnlyIn1987: false, source: 'Enfield India (Madras Tiruvottiyur)', confidence: 'high' },
  { assetId: 'veh_mtc_coach_alt', label: 'PTC/MTC Classic Coach', productionYear: 1972, streetIn1987: true, cheatOnlyIn1987: false, source: 'PTC/MTC classic coach silhouette', confidence: 'medium' },
  { assetId: 'veh_tn_setc_bus', label: 'TN Express/SETC Coach', productionYear: 1975, streetIn1987: true, cheatOnlyIn1987: false, source: 'TTC/SETC interstate service (model livery 2017–26)', confidence: 'low' },

  // Modern / anachronistic vehicles (2026 free roam or cheat-only in 1987)
  { assetId: 'veh_porsche_992', label: 'Porsche 992 GT3 R', productionYear: 2023, streetIn1987: false, cheatOnlyIn1987: true, source: 'Porsche 992 GT3 R (2023)', confidence: 'high' },
  { assetId: 'veh_alfa_stradale', label: 'Alfa Romeo 33 Stradale (1967)', productionYear: 1967, streetIn1987: false, cheatOnlyIn1987: true, source: 'Ultra-rare collector car — cheat-only in 1987', confidence: 'high' },
  { assetId: 'veh_police_harley', label: 'Police Harley Cruiser', productionYear: 2005, streetIn1987: false, cheatOnlyIn1987: true, source: 'Not standard 1987 Madras police bike', confidence: 'high' },
  { assetId: 'veh_nmax_scooter', label: 'Modern Maxi Scooter', productionYear: 2015, streetIn1987: false, cheatOnlyIn1987: true, source: 'Yamaha NMAX (2015+)', confidence: 'high' },
  { assetId: 'veh_raider_moto', label: 'Modern Street Motorcycle', productionYear: 2021, streetIn1987: false, cheatOnlyIn1987: true, source: 'TVS Raider (2021+)', confidence: 'high' },
  { assetId: 'veh_city_bus', label: 'Modern Low-Floor City Bus', productionYear: 2012, streetIn1987: false, cheatOnlyIn1987: false, source: 'Modern low-floor transit coach', confidence: 'medium' },
];

export const VEHICLE_POLICY_BY_ID: Readonly<Record<string, PeriodVehiclePolicy>> = Object.fromEntries(
  CHENNAI_VEHICLE_PERIOD_POLICIES.map((p) => [p.assetId, p])
);

export function activeYearForPeriod(period: ChennaiPeriod): number {
  return period === '1987' ? 1987 : 2026;
}

export function isLandmarkAllowedInPeriod(lm: ChennaiLandmarkSpec, period: ChennaiPeriod): boolean {
  return lm.openingYear <= activeYearForPeriod(period);
}

export function filterLandmarksForPeriod(period: ChennaiPeriod): ChennaiLandmarkSpec[] {
  return CHENNAI_LANDMARKS.filter((lm) => isLandmarkAllowedInPeriod(lm, period));
}

export function isVehicleAllowedInPeriod(
  assetId: string,
  period: ChennaiPeriod,
  allowCheatVehicles = false
): boolean {
  const policy = VEHICLE_POLICY_BY_ID[assetId];
  if (!policy) return true;
  if (period === '2026') return true;
  if (policy.streetIn1987) return true;
  return allowCheatVehicles && policy.cheatOnlyIn1987;
}

export function getPeriodStreetTrafficPool(period: ChennaiPeriod): string[] {
  return CHENNAI_VEHICLE_PERIOD_POLICIES.filter((p) =>
    period === '2026' ? true : p.streetIn1987
  ).map((p) => p.assetId);
}
