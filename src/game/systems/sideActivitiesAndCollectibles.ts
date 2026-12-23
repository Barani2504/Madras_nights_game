import { CHENNAI_REGIONS, type RegionId } from '../world/regions';

/**
 * sideActivitiesAndCollectibles.ts — Stage 4 Side Jobs, Schools & 60 Collectibles
 */

export type SideJobKind =
  | 'auto_fare'
  | 'mtc_bus_route'
  | 'ambulance'
  | 'fire_service'
  | 'vigilante'
  | 'tiffin_courier'
  | 'street_race'
  | 'boat_run'
  | 'driving_school'
  | 'flight_school';

export interface SideJobSpec {
  readonly id: string;
  readonly kind: SideJobKind;
  readonly name: string;
  readonly regionId: RegionId;
  readonly baseRewardInr: number;
  readonly skillAward?: 'driving' | 'weapon' | 'respect';
}

export const CHENNAI_SIDE_JOBS: readonly SideJobSpec[] = [
  { id: 'job_auto_fare', kind: 'auto_fare', name: 'Auto-Rickshaw Fare Run', regionId: 'marina_mylapore', baseRewardInr: 180, skillAward: 'driving' },
  { id: 'job_mtc_bus', kind: 'mtc_bus_route', name: 'MTC 21G Coastal Route', regionId: 'marina_mylapore', baseRewardInr: 320, skillAward: 'driving' },
  { id: 'job_ambulance', kind: 'ambulance', name: 'GH Emergency Ambulance', regionId: 'egmore_transit', baseRewardInr: 450, skillAward: 'respect' },
  { id: 'job_fire', kind: 'fire_service', name: 'Madras Fire Rescue', regionId: 'central_commerce', baseRewardInr: 500, skillAward: 'respect' },
  { id: 'job_vigilante', kind: 'vigilante', name: 'Night Patrol Vigilante', regionId: 'harbour_george_town', baseRewardInr: 650, skillAward: 'weapon' },
  { id: 'job_tiffin', kind: 'tiffin_courier', name: 'Tiffin Express Delivery', regionId: 'anna_nagar_north', baseRewardInr: 260, skillAward: 'driving' },
  { id: 'job_street_race', kind: 'street_race', name: 'Marina Circuit Night Race', regionId: 'central_commerce', baseRewardInr: 1200, skillAward: 'driving' },
  { id: 'job_boat_run', kind: 'boat_run', name: 'Bay of Bengal Buoy Run', regionId: 'marina_mylapore', baseRewardInr: 850, skillAward: 'respect' },
  { id: 'job_driving_school', kind: 'driving_school', name: 'Anna Nagar Driving School', regionId: 'anna_nagar_north', baseRewardInr: 1000, skillAward: 'driving' },
  { id: 'job_flight_school', kind: 'flight_school', name: 'Meenambakkam Flight School', regionId: 'outer_corridor', baseRewardInr: 2500, skillAward: 'driving' },
];

export type CollectibleKind = 'film_poster' | 'kolam_mural' | 'bell_plaque' | 'temple_lamp';

export interface CollectibleItem {
  readonly id: string;
  readonly kind: CollectibleKind;
  readonly regionId: RegionId;
  readonly label: string;
  readonly lat: number;
  readonly lon: number;
}

const COLLECTIBLE_KINDS: readonly CollectibleKind[] = [
  'film_poster',
  'kolam_mural',
  'bell_plaque',
  'temple_lamp',
];

/** Deterministically generates 60 collectibles distributed evenly across all 7 playable regions. */
export const CHENNAI_COLLECTIBLES_60: readonly CollectibleItem[] = (() => {
  const out: CollectibleItem[] = [];
  for (let i = 0; i < 60; i++) {
    const reg = CHENNAI_REGIONS[i % CHENNAI_REGIONS.length];
    const kind = COLLECTIBLE_KINDS[Math.floor(i / CHENNAI_REGIONS.length) % COLLECTIBLE_KINDS.length];
    const angle = (i * 2.39996) % (Math.PI * 2);
    const rDeg = 0.004 + (i % 5) * 0.0022;
    out.push({
      id: `col_${String(i + 1).padStart(2, '0')}_${kind}`,
      kind,
      regionId: reg.id,
      label: `${reg.nameEn} ${kind.replace('_', ' ')} #${i + 1}`,
      lat: Number((reg.centerLatLon.lat + Math.sin(angle) * rDeg).toFixed(5)),
      lon: Number((reg.centerLatLon.lon + Math.cos(angle) * rDeg).toFixed(5)),
    });
  }
  return out;
})();

export function computeCollectibleProgress(collectedIds: readonly string[]): {
  totalCollected: number;
  totalAvailable: number;
  byRegion: Record<RegionId, { collected: number; total: number }>;
} {
  const set = new Set(collectedIds);
  const byRegion = {} as Record<RegionId, { collected: number; total: number }>;
  for (const r of CHENNAI_REGIONS) byRegion[r.id] = { collected: 0, total: 0 };
  let totalCollected = 0;
  for (const item of CHENNAI_COLLECTIBLES_60) {
    byRegion[item.regionId].total++;
    if (set.has(item.id)) {
      byRegion[item.regionId].collected++;
      totalCollected++;
    }
  }
  return { totalCollected, totalAvailable: CHENNAI_COLLECTIBLES_60.length, byRegion };
}
