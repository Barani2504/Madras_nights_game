import type { ChennaiPeriod } from './chennaiPeriodData';
import type { RegionId } from './regions';
import { isRegionUnlocked } from './regionUnlocks';

/**
 * fastTravel.ts — Period-Aware Mobility & Fast-Travel Network for Greater Chennai
 *
 * Unifies:
 *   - Auto / Taxi stands (distance-based fare, both eras)
 *   - MTC Bus Terminals (flat stage fare, both eras)
 *   - Suburban Railway Stations (Southern Railway, both eras except MRTS 2026-only)
 *   - CMRL Metro Stations (strictly 2026-only)
 *   - Chennai International Airport (Meenambakkam) + flyable aircraft pad
 */

export type FastTravelMode = 'auto_taxi' | 'mtc_bus' | 'suburban_rail' | 'metro' | 'airport';

export interface FastTravelNode {
  readonly id: string;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly mode: FastTravelMode;
  readonly regionId: RegionId;
  readonly lat: number;
  readonly lon: number;
  readonly baseFareInr: number;
  readonly era: 'both' | '2026';
  readonly source: string;
  readonly confidence: 'high' | 'medium' | 'low';
}

export const CHENNAI_FAST_TRAVEL_NODES: readonly FastTravelNode[] = [
  // Auto / Taxi stands (both eras)
  { id: 'ft_auto_marina', nameEn: 'Marina Beach Auto Stand', nameTa: 'மெரினா ஆட்டோ ஸ்டாண்ட்', mode: 'auto_taxi', regionId: 'marina_mylapore', lat: 13.04995, lon: 80.2824, baseFareInr: 10, era: 'both', source: 'Marina promenade anchor', confidence: 'high' },
  { id: 'ft_auto_mylapore', nameEn: 'Mylapore Tank Stand', nameTa: 'மயிலாப்பூர் குளம் ஸ்டாண்ட்', mode: 'auto_taxi', regionId: 'marina_mylapore', lat: 13.0338, lon: 80.2699, baseFareInr: 10, era: 'both', source: 'Kapaleeshwarar junction', confidence: 'high' },
  { id: 'ft_auto_tnagar', nameEn: 'T. Nagar Pondy Bazaar Stand', nameTa: 'பாண்டி பஜார் ஆட்டோ ஸ்டாண்ட்', mode: 'auto_taxi', regionId: 'central_commerce', lat: 13.0414, lon: 80.2382, baseFareInr: 12, era: 'both', source: 'Pondy Bazaar WGS-84', confidence: 'high' },

  // MTC Bus Terminals (both eras)
  { id: 'ft_bus_broadway', nameEn: 'Broadway MTC Terminus', nameTa: 'பிராட்வே பேருந்து நிலையம்', mode: 'mtc_bus', regionId: 'harbour_george_town', lat: 13.0888, lon: 80.2852, baseFareInr: 5, era: 'both', source: 'MTC Broadway terminus', confidence: 'medium' },
  { id: 'ft_bus_egmore', nameEn: 'Egmore Bus Stand', nameTa: 'எழும்பூர் பேருந்து நிலையம்', mode: 'mtc_bus', regionId: 'egmore_transit', lat: 13.0778, lon: 80.261, baseFareInr: 5, era: 'both', source: 'Egmore station road', confidence: 'high' },
  { id: 'ft_bus_cmbt', nameEn: 'Koyambedu CMBT', nameTa: 'கோயம்பேடு பேருந்து நிலையம்', mode: 'mtc_bus', regionId: 'outer_corridor', lat: 13.0696, lon: 80.2054, baseFareInr: 8, era: '2026', source: 'CMBT opened Nov 2002', confidence: 'high' },
  { id: 'ft_bus_adyar', nameEn: 'Adyar Bus Depot', nameTa: 'அடையாறு பேருந்து பணிமனை', mode: 'mtc_bus', regionId: 'guindy_south', lat: 13.0068, lon: 80.2558, baseFareInr: 6, era: 'both', source: 'Adyar depot WGS-84', confidence: 'medium' },

  // Suburban Railway Stations (both eras)
  { id: 'ft_rail_central', nameEn: 'Chennai Central Station', nameTa: 'சென்னை சென்ட்ரல் ரயில் நிலையம்', mode: 'suburban_rail', regionId: 'egmore_transit', lat: 13.0827, lon: 80.275, baseFareInr: 4, era: 'both', source: 'OSM railway=station', confidence: 'high' },
  { id: 'ft_rail_egmore', nameEn: 'Chennai Egmore Station', nameTa: 'சென்னை எழும்பூர் ரயில் நிலையம்', mode: 'suburban_rail', regionId: 'egmore_transit', lat: 13.07944, lon: 80.25667, baseFareInr: 4, era: 'both', source: 'OSM railway=station', confidence: 'high' },
  { id: 'ft_rail_beach', nameEn: 'Chennai Beach Station', nameTa: 'சென்னை கடற்கரை நிலையம்', mode: 'suburban_rail', regionId: 'harbour_george_town', lat: 13.0938, lon: 80.2927, baseFareInr: 4, era: 'both', source: 'OSM railway=station', confidence: 'high' },
  { id: 'ft_rail_mambalam', nameEn: 'Mambalam Station', nameTa: 'மாம்பலம் நிலையம்', mode: 'suburban_rail', regionId: 'central_commerce', lat: 13.0384, lon: 80.2272, baseFareInr: 4, era: 'both', source: 'OSM railway=station', confidence: 'high' },
  { id: 'ft_rail_guindy', nameEn: 'Guindy Railway Station', nameTa: 'கிண்டி ரயில் நிலையம்', mode: 'suburban_rail', regionId: 'guindy_south', lat: 13.0086, lon: 80.2131, baseFareInr: 5, era: 'both', source: 'OSM railway=station', confidence: 'high' },
  { id: 'ft_rail_perambur', nameEn: 'Perambur Railway Station', nameTa: 'பெரம்பூர் ரயில் நிலையம்', mode: 'suburban_rail', regionId: 'anna_nagar_north', lat: 13.1079, lon: 80.2449, baseFareInr: 5, era: 'both', source: 'OSM railway=station', confidence: 'high' },
  { id: 'ft_rail_velachery', nameEn: 'Velachery MRTS Station', nameTa: 'வேளச்சேரி எம்ஆர்டிஎஸ்', mode: 'suburban_rail', regionId: 'guindy_south', lat: 12.9718, lon: 80.2202, baseFareInr: 6, era: '2026', source: 'MRTS Velachery extension (2007)', confidence: 'high' },

  // CMRL Metro Stations (strictly 2026-only!)
  { id: 'ft_metro_central', nameEn: 'Central Metro Interchange', nameTa: 'சென்ட்ரல் மெட்ரோ', mode: 'metro', regionId: 'egmore_transit', lat: 13.0819, lon: 80.2739, baseFareInr: 20, era: '2026', source: 'CMRL Phase 1 Blue/Green (2018)', confidence: 'high' },
  { id: 'ft_metro_egmore', nameEn: 'Egmore Metro Station', nameTa: 'எழும்பூர் மெட்ரோ', mode: 'metro', regionId: 'egmore_transit', lat: 13.0785, lon: 80.2614, baseFareInr: 20, era: '2026', source: 'CMRL Phase 1 Green (2018)', confidence: 'high' },
  { id: 'ft_metro_guindy', nameEn: 'Guindy Metro Station', nameTa: 'கிண்டி மெட்ரோ', mode: 'metro', regionId: 'guindy_south', lat: 13.0091, lon: 80.2136, baseFareInr: 25, era: '2026', source: 'CMRL Phase 1 Blue (2016)', confidence: 'high' },
  { id: 'ft_metro_alandur', nameEn: 'Alandur Metro Interchange', nameTa: 'ஆலந்தூர் மெட்ரோ', mode: 'metro', regionId: 'guindy_south', lat: 13.0044, lon: 80.2016, baseFareInr: 25, era: '2026', source: 'CMRL Phase 1 (2015)', confidence: 'high' },
  { id: 'ft_metro_annanagar', nameEn: 'Anna Nagar East Metro', nameTa: 'அண்ணா நகர் கிழக்கு மெட்ரோ', mode: 'metro', regionId: 'anna_nagar_north', lat: 13.0851, lon: 80.2194, baseFareInr: 25, era: '2026', source: 'CMRL Phase 1 Green (2017)', confidence: 'high' },
  { id: 'ft_metro_washermanpet', nameEn: 'Washermanpet Metro', nameTa: 'வண்ணாரப்பேட்டை மெட்ரோ', mode: 'metro', regionId: 'harbour_george_town', lat: 13.1095, lon: 80.2812, baseFareInr: 25, era: '2026', source: 'CMRL Phase 1 Blue (2019)', confidence: 'high' },

  // Chennai Airport (Meenambakkam) — both eras + aircraft pad access
  { id: 'ft_airport_maa', nameEn: 'Chennai Airport (Meenambakkam)', nameTa: 'சென்னை விமான நிலையம்', mode: 'airport', regionId: 'outer_corridor', lat: 12.9941, lon: 80.1709, baseFareInr: 35, era: 'both', source: 'MAA Meenambakkam WGS-84', confidence: 'high' },
];

export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function getAvailableFastTravelNodes(
  period: ChennaiPeriod,
  unlockedRegions: readonly RegionId[],
  cheatUnlockAll = false
): FastTravelNode[] {
  return CHENNAI_FAST_TRAVEL_NODES.filter((n) => {
    if (n.era === '2026' && period !== '2026') return false;
    return isRegionUnlocked(n.regionId, unlockedRegions, cheatUnlockAll);
  });
}

export interface FastTravelQuote {
  readonly allowed: boolean;
  readonly fareInr: number;
  readonly distanceKm: number;
  readonly reason: string | null;
}

export function computeFastTravelQuote(
  fromLat: number,
  fromLon: number,
  target: FastTravelNode,
  cashInr: number,
  period: ChennaiPeriod,
  unlockedRegions: readonly RegionId[],
  cheatUnlockAll = false
): FastTravelQuote {
  const distanceKm = Number(haversineKm(fromLat, fromLon, target.lat, target.lon).toFixed(2));
  if (target.era === '2026' && period !== '2026') {
    return { allowed: false, fareInr: 0, distanceKm, reason: `${target.nameEn} is only available in 2026 Modern mode.` };
  }
  if (!isRegionUnlocked(target.regionId, unlockedRegions, cheatUnlockAll)) {
    return { allowed: false, fareInr: 0, distanceKm, reason: `${target.nameEn} is in a locked region.` };
  }
  const fareInr =
    target.mode === 'auto_taxi'
      ? Math.round(target.baseFareInr + distanceKm * 4)
      : target.mode === 'airport'
        ? Math.round(target.baseFareInr + distanceKm * 2.5)
        : target.baseFareInr;
  if (cashInr < fareInr) {
    return { allowed: false, fareInr, distanceKm, reason: `Need ₹${fareInr} for ${target.nameEn}.` };
  }
  return { allowed: true, fareInr, distanceKm, reason: null };
}
