import { SeededRng } from '../rng';
import { REGION_BY_ID, type RegionId } from '../world/regions';

/**
 * radioAndWorldEvents.ts — Stage 4 Fictional Radio Culture, Regional Wanted Rules &
 * Deterministic Random World Events (`SeededRng` only — zero `Math.random()`).
 */

export interface FictionalRadioStation {
  readonly id: string;
  readonly name: string;
  readonly frequency: string;
  readonly format: 'film_hits' | 'air_news' | 'classical_folk' | 'night_drive';
  readonly djName: string;
  readonly banterLines: readonly string[];
  readonly fictionalAds: readonly string[];
}

export const CHENNAI_RADIO_STATIONS: readonly FictionalRadioStation[] = [
  { id: 'radio_marina', name: 'Radio Marina 98.4', frequency: '98.4 FM', format: 'film_hits', djName: 'RJ Sundar', banterLines: ['Bay breeze is cooling Mount Road tonight!', 'Requests coming in from Mylapore to Anna Nagar!'], fictionalAds: ['Vasanth Cycles — roll smooth across Madras!'] },
  { id: 'air_madras_a', name: 'AIR Madras A (Classical)', frequency: '720 AM', format: 'classical_folk', djName: 'Meenakshi Rao', banterLines: ['Evening Carnatic raga recital live from our studio.'], fictionalAds: ['Drink piping hot Kumbakonam-style filter coffee!'] },
  { id: 'air_madras_b', name: 'AIR Madras B (News)', frequency: '1017 AM', format: 'air_news', djName: 'R. Subramanian', banterLines: ['Harbour monsoon advisory: gentle eastern swell tonight.', 'Traffic moving briskly over Gemini Flyover.'], fictionalAds: ['Keep your Ambassador brakes checked this rainy season.'] },
  { id: 'kodambakkam_gold', name: 'Kodambakkam Gold FM', frequency: '94.3 FM', format: 'film_hits', djName: 'RJ Priya', banterLines: ['Friday reel preview rolling out across T. Nagar!'], fictionalAds: ['Marina Textiles — festive silks all season!'] },
  { id: 'harbour_horn', name: 'Harbour Horn Radio', frequency: '89.8 FM', format: 'night_drive', djName: 'Captain Joe', banterLines: ['Night shift horns sounding out from Berth 1.'], fictionalAds: ['Parry’s Hardware — brass bolts that outlast the tide.'] },
  { id: 'mount_echo', name: 'Mount Echo 94.6', frequency: '94.6 FM', format: 'night_drive', djName: 'RJ Vikram', banterLines: ['Clear skies above St. Thomas Mount tonight.'], fictionalAds: ['Guindy Motor Works — tuning classics since 1962.'] },
];

export interface RegionalWantedProfile {
  readonly regionId: RegionId;
  readonly jurisdictionLabel: string;
  readonly strictness: number; // 0..1
  readonly railwayPoliceActive: boolean;
  readonly bribeBaseInr: number;
  readonly roadblockMinStars: number;
}

export function getRegionalWantedProfile(regionId: RegionId): RegionalWantedProfile {
  const reg = REGION_BY_ID[regionId];
  const strict = reg.ambient.policeStrictness;
  return {
    regionId,
    jurisdictionLabel: `${reg.nameEn} Patrol`,
    strictness: strict,
    railwayPoliceActive: regionId === 'egmore_transit' || regionId === 'anna_nagar_north',
    bribeBaseInr: Math.round(150 + strict * 550),
    roadblockMinStars: strict >= 0.7 ? 2 : 3,
  };
}

export type WorldEventKind =
  | 'street_fight'
  | 'mugging'
  | 'road_accident'
  | 'beach_cricket'
  | 'temple_festival'
  | 'bus_breakdown';

export interface WorldEventInstance {
  readonly id: string;
  readonly kind: WorldEventKind;
  readonly regionId: RegionId;
  readonly label: string;
  readonly rewardInr: number;
}

const REGION_EVENT_POOL: Record<RegionId, readonly WorldEventKind[]> = {
  marina_mylapore: ['beach_cricket', 'temple_festival', 'bus_breakdown'],
  central_commerce: ['street_fight', 'road_accident', 'mugging', 'bus_breakdown'],
  egmore_transit: ['bus_breakdown', 'mugging', 'road_accident'],
  harbour_george_town: ['street_fight', 'mugging', 'bus_breakdown'],
  anna_nagar_north: ['road_accident', 'temple_festival', 'bus_breakdown'],
  guindy_south: ['road_accident', 'street_fight', 'bus_breakdown'],
  outer_corridor: ['road_accident', 'bus_breakdown'],
};

const EVENT_LABELS: Record<WorldEventKind, string> = {
  street_fight: 'Street scuffle nearby',
  mugging: 'Stop the purse snatcher',
  road_accident: 'Road fender-bender — traffic slowing',
  beach_cricket: 'Friendly Marina beach cricket match',
  temple_festival: 'Evening festival procession & music',
  bus_breakdown: 'Stalled MTC bus causing lane diversion',
};

export function spawnDeterministicWorldEvent(
  regionId: RegionId,
  rng: SeededRng,
  seqIndex = 0
): WorldEventInstance {
  const pool = REGION_EVENT_POOL[regionId];
  const idx = Math.floor(rng.next() * pool.length) % pool.length;
  const kind = pool[idx];
  return {
    id: `evt_${regionId}_${seqIndex}_${kind}`,
    kind,
    regionId,
    label: EVENT_LABELS[kind],
    rewardInr: kind === 'mugging' ? 350 : kind === 'street_fight' ? 200 : kind === 'bus_breakdown' ? 150 : 0,
  };
}
