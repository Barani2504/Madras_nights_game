import { CHENNAI_ZONES, type ChennaiZoneId, getZoneAt, zoneForLatLon } from './chennaiRegions';
import { chennaiLatLonToMacroWorld } from './worldCoords';

/**
 * regions.ts — Playable Greater Chennai Regions (GTA: San Andreas Progressive Unlock Structure)
 *
 * Groups the 8 underlying geographic zones (`Z0..Z7`) into 7 distinct playable regions with
 * bilingual English/Tamil display names, ambient district profiles, fictional turf descriptors,
 * police strictness, local radio stations, progressive unlock conditions, and a deterministic
 * `Z0 → Z7` streaming benchmark path.
 *
 * Note: All gang/turf tags are strictly FICTIONAL. Real Chennai neighbourhoods are used as
 * geographic locations only.
 */

export type RegionId =
  | 'marina_mylapore'
  | 'central_commerce'
  | 'egmore_transit'
  | 'harbour_george_town'
  | 'anna_nagar_north'
  | 'guindy_south'
  | 'outer_corridor';

export interface RegionAmbientProfile {
  readonly crowdDensity: number; // 0..1
  readonly vehicleMix: {
    readonly car: number;
    readonly auto: number;
    readonly twoWheeler: number;
    readonly bus: number;
    readonly lorry: number;
  };
  readonly buildingClass: 'heritage_coastal' | 'commercial_bazaar' | 'transit_civic' | 'planned_residential' | 'mixed_industrial' | 'it_fringe';
  /** Fictional crew/faction presence only (never real communities). */
  readonly fictionalFactionPresence: string;
  readonly policeStrictness: number; // 0..1
  readonly radioStations: readonly string[];
}

export interface ChennaiRegionSpec {
  readonly id: RegionId;
  readonly nameEn: string;
  readonly nameTa: string;
  readonly zoneIds: readonly ChennaiZoneId[];
  readonly subAreas: readonly string[];
  readonly centerLatLon: { readonly lat: number; readonly lon: number };
  readonly boundsLatLon: {
    readonly minLat: number;
    readonly maxLat: number;
    readonly minLon: number;
    readonly maxLon: number;
  };
  readonly ambient: RegionAmbientProfile;
  readonly startLocked: boolean;
  readonly unlockChapterId: string | null;
  readonly unlockLabel: string;
  readonly source: string;
  readonly confidence: 'high' | 'medium' | 'low';
}

export const HOME_REGION_ID: RegionId = 'marina_mylapore';

export const CHENNAI_REGIONS: readonly ChennaiRegionSpec[] = [
  {
    id: 'marina_mylapore',
    nameEn: 'Marina Coast & Mylapore',
    nameTa: 'மெரினா கடற்கரை & மயிலாப்பூர்',
    zoneIds: [2],
    subAreas: ['Marina Beach', 'Mylapore', 'Santhome', 'Triplicane', 'Chepauk'],
    centerLatLon: { lat: 13.043, lon: 80.278 },
    boundsLatLon: CHENNAI_ZONES[2].boundsLatLon,
    ambient: {
      crowdDensity: 0.85,
      vehicleMix: { car: 0.28, auto: 0.26, twoWheeler: 0.32, bus: 0.12, lorry: 0.02 },
      buildingClass: 'heritage_coastal',
      fictionalFactionPresence: 'Wavefront Syndicate (fictional dockside runners)',
      policeStrictness: 0.4,
      radioStations: ['Radio Marina 98.4', 'AIR Madras A (Classical)', 'Bay Breeze FM'],
    },
    startLocked: false,
    unlockChapterId: null,
    unlockLabel: 'Starting Home Region',
    source: 'GCC Zone bounds + OSM coastline (ODbL)',
    confidence: 'high',
  },
  {
    id: 'central_commerce',
    nameEn: 'T. Nagar & Anna Salai',
    nameTa: 'தி. நகர் & அண்ணா சாலை',
    zoneIds: [0],
    subAreas: ['T. Nagar', 'Pondy Bazaar', 'Teynampet', 'Nungambakkam', 'Mount Road'],
    centerLatLon: { lat: 13.045, lon: 80.242 },
    boundsLatLon: CHENNAI_ZONES[0].boundsLatLon,
    ambient: {
      crowdDensity: 0.96,
      vehicleMix: { car: 0.34, auto: 0.28, twoWheeler: 0.24, bus: 0.12, lorry: 0.02 },
      buildingClass: 'commercial_bazaar',
      fictionalFactionPresence: 'Silk Lantern Circle (fictional neon-row brokers)',
      policeStrictness: 0.62,
      radioStations: ['Kodambakkam Gold FM', 'Radio Marina 98.4', 'Silk City Hits'],
    },
    startLocked: true,
    unlockChapterId: 'ch1_coastal_break',
    unlockLabel: 'Complete Chapter 1: Coastal Break',
    source: 'GCC Zone bounds + Anna Salai corridor (ODbL)',
    confidence: 'high',
  },
  {
    id: 'egmore_transit',
    nameEn: 'Egmore & Central Core',
    nameTa: 'எழும்பூர் & சென்ட்ரல்',
    zoneIds: [3],
    subAreas: ['Egmore', 'Chennai Central', 'Chintadripet', 'Vepery', 'Park Town'],
    centerLatLon: { lat: 13.079, lon: 80.264 },
    boundsLatLon: CHENNAI_ZONES[3].boundsLatLon,
    ambient: {
      crowdDensity: 0.92,
      vehicleMix: { car: 0.24, auto: 0.3, twoWheeler: 0.22, bus: 0.18, lorry: 0.06 },
      buildingClass: 'transit_civic',
      fictionalFactionPresence: 'Signal Line Crew (fictional freight yard fixers)',
      policeStrictness: 0.72,
      radioStations: ['AIR Madras B (News)', 'Junction Beat 91.2', 'Radio Marina 98.4'],
    },
    startLocked: true,
    unlockChapterId: 'ch2_bazaar_lights',
    unlockLabel: 'Complete Chapter 2: Bazaar Lights',
    source: 'GCC Zone bounds + Southern Railway hub coords (ODbL)',
    confidence: 'high',
  },
  {
    id: 'harbour_george_town',
    nameEn: "Parry's Corner & Harbour",
    nameTa: 'பாரிஸ் கார்னர் & துறைமுகம்',
    zoneIds: [1],
    subAreas: ['George Town', "Parry's Corner", 'Sowcarpet', 'Royapuram', 'Chennai Harbour'],
    centerLatLon: { lat: 13.095, lon: 80.285 },
    boundsLatLon: CHENNAI_ZONES[1].boundsLatLon,
    ambient: {
      crowdDensity: 0.95,
      vehicleMix: { car: 0.16, auto: 0.28, twoWheeler: 0.24, bus: 0.14, lorry: 0.18 },
      buildingClass: 'commercial_bazaar',
      fictionalFactionPresence: 'Anchor Iron Cartel (fictional shipping smugglers)',
      policeStrictness: 0.78,
      radioStations: ['Harbour Horn Radio', 'AIR Madras B (News)', 'Radio Marina 98.4'],
    },
    startLocked: true,
    unlockChapterId: 'ch3_iron_junction',
    unlockLabel: 'Complete Chapter 3: Iron Junction',
    source: 'GCC Zone bounds + Chennai Port boundary (ODbL)',
    confidence: 'high',
  },
  {
    id: 'anna_nagar_north',
    nameEn: 'Anna Nagar & Perambur',
    nameTa: 'அண்ணா நகர் & பெரம்பூர்',
    zoneIds: [4],
    subAreas: ['Anna Nagar', 'Kilpauk', 'Purasawalkam', 'Perambur', 'Villivakkam'],
    centerLatLon: { lat: 13.085, lon: 80.215 },
    boundsLatLon: CHENNAI_ZONES[4].boundsLatLon,
    ambient: {
      crowdDensity: 0.68,
      vehicleMix: { car: 0.3, auto: 0.2, twoWheeler: 0.34, bus: 0.12, lorry: 0.04 },
      buildingClass: 'planned_residential',
      fictionalFactionPresence: 'Clocktower Club (fictional depot couriers)',
      policeStrictness: 0.55,
      radioStations: ['Tower Park FM', 'Kodambakkam Gold FM', 'AIR Madras A (Classical)'],
    },
    startLocked: true,
    unlockChapterId: 'ch4_harbour_tide',
    unlockLabel: 'Complete Chapter 4: Harbour Tide',
    source: 'GCC Zone bounds + Anna Nagar grid (ODbL)',
    confidence: 'medium',
  },
  {
    id: 'guindy_south',
    nameEn: 'Guindy, Saidapet & Velachery',
    nameTa: 'கிண்டி, சைதாப்பேட்டை & வேளச்சேரி',
    zoneIds: [5],
    subAreas: ['Guindy', 'Saidapet', 'Velachery', 'Adyar', 'St. Thomas Mount'],
    centerLatLon: { lat: 13.005, lon: 80.228 },
    boundsLatLon: CHENNAI_ZONES[5].boundsLatLon,
    ambient: {
      crowdDensity: 0.74,
      vehicleMix: { car: 0.28, auto: 0.22, twoWheeler: 0.26, bus: 0.14, lorry: 0.1 },
      buildingClass: 'mixed_industrial',
      fictionalFactionPresence: 'Foundry Ring (fictional estate racketeers)',
      policeStrictness: 0.66,
      radioStations: ['Mount Echo 94.6', 'Radio Marina 98.4', 'AIR Madras B (News)'],
    },
    startLocked: true,
    unlockChapterId: 'ch5_west_avenue',
    unlockLabel: 'Complete Chapter 5: West Avenue',
    source: 'GCC Zone bounds + Adyar/Guindy estate coords (ODbL)',
    confidence: 'high',
  },
  {
    id: 'outer_corridor',
    nameEn: 'OMR & Outer Ring Fringe',
    nameTa: 'ஓஎம்ஆர் & வெளிவட்ட சாலை',
    zoneIds: [6, 7],
    subAreas: ['Perungudi', 'Thoraipakkam', 'Sholinganallur', 'Ambattur', 'Koyambedu', 'Meenambakkam', 'ORR'],
    centerLatLon: { lat: 12.961, lon: 80.244 },
    boundsLatLon: {
      minLat: 12.8,
      maxLat: 13.26,
      minLon: 80.05,
      maxLon: 80.35,
    },
    ambient: {
      crowdDensity: 0.48,
      vehicleMix: { car: 0.36, auto: 0.1, twoWheeler: 0.22, bus: 0.12, lorry: 0.2 },
      buildingClass: 'it_fringe',
      fictionalFactionPresence: 'Highway Syndicate (fictional bypass runners)',
      policeStrictness: 0.5,
      radioStations: ['Bypass Night Drive', 'Kodambakkam Gold FM', 'Mount Echo 94.6'],
    },
    startLocked: true,
    unlockChapterId: 'ch6_dawn_over_madras',
    unlockLabel: 'Complete Chapter 6: Dawn Over Madras',
    source: 'CMDA / GCC outer boundary & OMR corridor (ODbL)',
    confidence: 'medium',
  },
] as const;

export const REGION_BY_ID: Readonly<Record<RegionId, ChennaiRegionSpec>> = Object.fromEntries(
  CHENNAI_REGIONS.map((r) => [r.id, r])
) as Record<RegionId, ChennaiRegionSpec>;

const ZONE_TO_REGION: Record<ChennaiZoneId, RegionId> = {
  0: 'central_commerce',
  1: 'harbour_george_town',
  2: 'marina_mylapore',
  3: 'egmore_transit',
  4: 'anna_nagar_north',
  5: 'guindy_south',
  6: 'outer_corridor',
  7: 'outer_corridor',
};

export function getRegionForZone(zoneId: ChennaiZoneId): ChennaiRegionSpec {
  return REGION_BY_ID[ZONE_TO_REGION[zoneId] ?? HOME_REGION_ID];
}

export function getRegionAtLatLon(lat: number, lon: number): ChennaiRegionSpec {
  return getRegionForZone(zoneForLatLon(lat, lon).id);
}

export function getRegionAtWorld(x: number, z: number, wuPerM = 1.35): ChennaiRegionSpec {
  return getRegionForZone(getZoneAt(x, z, wuPerM).id);
}

export interface BenchmarkWaypoint {
  readonly zoneId: ChennaiZoneId;
  readonly regionId: RegionId;
  readonly label: string;
  readonly lat: number;
  readonly lon: number;
  readonly x: number;
  readonly z: number;
}

/**
 * Deterministic Z0 → Z7 streaming benchmark drive path crossing every underlying zone
 * and every playable region so WorldQuadtree + chunk streaming transitions can be verified.
 */
export function buildZ0ToZ7BenchmarkPath(wuPerM = 1.35): BenchmarkWaypoint[] {
  const stops: Array<{ zoneId: ChennaiZoneId; label: string; lat: number; lon: number }> = [
    { zoneId: 0, label: 'T. Nagar / Usman Rd', lat: 13.0418, lon: 80.2341 },
    { zoneId: 1, label: 'George Town / Harbour', lat: 13.0955, lon: 80.2835 },
    { zoneId: 2, label: 'Marina Beach', lat: 13.04995, lon: 80.2824 },
    { zoneId: 3, label: 'Egmore / Central', lat: 13.0794, lon: 80.2567 },
    { zoneId: 4, label: 'Anna Nagar Tower', lat: 13.085, lon: 80.2101 },
    { zoneId: 5, label: 'Guindy / Kathipara', lat: 13.0067, lon: 80.2206 },
    { zoneId: 6, label: 'OMR Perungudi', lat: 12.9611, lon: 80.2446 },
    { zoneId: 7, label: 'West ORR Fringe', lat: 13.118, lon: 80.149 },
  ];
  return stops.map((s) => {
    const pt = chennaiLatLonToMacroWorld(s.lat, s.lon, wuPerM);
    return {
      zoneId: s.zoneId,
      regionId: getRegionForZone(s.zoneId).id,
      label: s.label,
      lat: s.lat,
      lon: s.lon,
      x: pt.x,
      z: pt.z,
    };
  });
}
