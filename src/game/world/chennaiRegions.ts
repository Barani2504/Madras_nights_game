import { chennaiLatLonToMacroWorld, worldToLatLon, CHENNAI_ORIGIN_METERS } from './worldCoords';

/**
 * chennaiRegions.ts — 8 Functional Zones of Greater Chennai Corporation (444 km²)
 *
 * Provides deterministic O(1) regional partitioning (`Z0..Z7`) and per-zone urban
 * morphology profiles (floor heights, compound walls, sidewalks, commercial frontage,
 * slum adjacency probability, and dominant street tree species).
 */

export type ChennaiZoneId = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type ZoneTreeType = 'coconut_palm' | 'neem' | 'gulmohar' | 'banyan';

export interface ChennaiZoneMorphology {
  readonly targetFloors: readonly [min: number, max: number];
  readonly hasCompoundWalls: boolean;
  readonly hasSidewalk: boolean;
  readonly commercialFrontage: number; // 0..1
  readonly slumProbability: number; // 0..1
  readonly treeType: ZoneTreeType;
  readonly builtUpDensity: number; // 0..1
}

export interface ChennaiZoneSpec {
  readonly id: ChennaiZoneId;
  readonly code: `Z${ChennaiZoneId}`;
  readonly name: string;
  readonly boundsLatLon: {
    readonly minLat: number;
    readonly maxLat: number;
    readonly minLon: number;
    readonly maxLon: number;
  };
  readonly morphology: ChennaiZoneMorphology;
}

export const CHENNAI_ZONES: readonly ChennaiZoneSpec[] = [
  {
    id: 0,
    code: 'Z0',
    name: 'Central Commercial (T. Nagar / Teynampet / Nungambakkam)',
    boundsLatLon: { minLat: 13.035, maxLat: 13.065, minLon: 80.225, maxLon: 80.265 },
    morphology: {
      targetFloors: [2, 5],
      hasCompoundWalls: true,
      hasSidewalk: true,
      commercialFrontage: 0.85,
      slumProbability: 0.06,
      treeType: 'gulmohar',
      builtUpDensity: 0.92,
    },
  },
  {
    id: 1,
    code: 'Z1',
    name: 'Old City / Bazaar (George Town / Royapuram / Harbour)',
    boundsLatLon: { minLat: 13.075, maxLat: 13.115, minLon: 80.270, maxLon: 80.300 },
    morphology: {
      targetFloors: [2, 4],
      hasCompoundWalls: false,
      hasSidewalk: false,
      commercialFrontage: 0.94,
      slumProbability: 0.18,
      treeType: 'neem',
      builtUpDensity: 0.97,
    },
  },
  {
    id: 2,
    code: 'Z2',
    name: 'Coastal / Heritage (Marina / Mylapore / Santhome)',
    boundsLatLon: { minLat: 13.025, maxLat: 13.060, minLon: 80.265, maxLon: 80.295 },
    morphology: {
      targetFloors: [1, 3],
      hasCompoundWalls: true,
      hasSidewalk: true,
      commercialFrontage: 0.42,
      slumProbability: 0.12,
      treeType: 'coconut_palm',
      builtUpDensity: 0.72,
    },
  },
  {
    id: 3,
    code: 'Z3',
    name: 'Transit Core (Egmore / Central / Chintadripet)',
    boundsLatLon: { minLat: 13.065, maxLat: 13.090, minLon: 80.255, maxLon: 80.285 },
    morphology: {
      targetFloors: [2, 5],
      hasCompoundWalls: true,
      hasSidewalk: true,
      commercialFrontage: 0.76,
      slumProbability: 0.10,
      treeType: 'banyan',
      builtUpDensity: 0.88,
    },
  },
  {
    id: 4,
    code: 'Z4',
    name: 'Planned Residential (Anna Nagar / Kilpauk / Perambur)',
    boundsLatLon: { minLat: 13.065, maxLat: 13.120, minLon: 80.195, maxLon: 80.255 },
    morphology: {
      targetFloors: [2, 4],
      hasCompoundWalls: true,
      hasSidewalk: true,
      commercialFrontage: 0.35,
      slumProbability: 0.08,
      treeType: 'neem',
      builtUpDensity: 0.78,
    },
  },
  {
    id: 5,
    code: 'Z5',
    name: 'South-West Mixed / Slums (Saidapet / Guindy / Velachery / Adyar)',
    boundsLatLon: { minLat: 12.980, maxLat: 13.035, minLon: 80.195, maxLon: 80.275 },
    morphology: {
      targetFloors: [1, 4],
      hasCompoundWalls: false,
      hasSidewalk: true,
      commercialFrontage: 0.48,
      slumProbability: 0.28,
      treeType: 'banyan',
      builtUpDensity: 0.75,
    },
  },
  {
    id: 6,
    code: 'Z6',
    name: 'OMR IT Corridor (Perungudi / Thoraipakkam / Sholinganallur)',
    boundsLatLon: { minLat: 12.800, maxLat: 12.980, minLon: 80.200, maxLon: 80.265 },
    morphology: {
      targetFloors: [3, 15],
      hasCompoundWalls: true,
      hasSidewalk: true,
      commercialFrontage: 0.65,
      slumProbability: 0.05,
      treeType: 'gulmohar',
      builtUpDensity: 0.58,
    },
  },
  {
    id: 7,
    code: 'Z7',
    name: 'ORR / Fringe (Outer Ring / Bypass / Outer Wards)',
    boundsLatLon: { minLat: 12.800, maxLat: 13.260, minLon: 80.050, maxLon: 80.350 },
    morphology: {
      targetFloors: [1, 3],
      hasCompoundWalls: true,
      hasSidewalk: false,
      commercialFrontage: 0.22,
      slumProbability: 0.14,
      treeType: 'neem',
      builtUpDensity: 0.42,
    },
  },
] as const;

/** Classifies a WGS-84 `(lat, lon)` coordinate into one of the 8 Chennai functional zones (`Z0..Z7`). */
export function zoneForLatLon(lat: number, lon: number): ChennaiZoneSpec {
  // Check specific core zones before broader outer fallback zones
  if (lat < 12.98 && lon >= 80.20 && lon <= 80.27) return CHENNAI_ZONES[6]; // Z6 OMR IT Corridor
  if (lat >= 13.075 && lat <= 13.115 && lon >= 80.270 && lon <= 80.300) return CHENNAI_ZONES[1]; // Z1 Old City / Bazaar
  if (lat >= 13.025 && lat <= 13.060 && lon >= 80.265 && lon <= 80.295) return CHENNAI_ZONES[2]; // Z2 Coastal / Heritage
  if (lat >= 13.065 && lat <= 13.090 && lon >= 80.255 && lon <= 80.285) return CHENNAI_ZONES[3]; // Z3 Transit Core
  if (lat >= 13.035 && lat <= 13.065 && lon >= 80.225 && lon < 80.265) return CHENNAI_ZONES[0]; // Z0 Central Commercial
  if (lat >= 13.065 && lat <= 13.120 && lon >= 80.195 && lon < 80.255) return CHENNAI_ZONES[4]; // Z4 Planned Residential
  if (lat >= 12.980 && lat < 13.035 && lon >= 80.195 && lon <= 80.275) return CHENNAI_ZONES[5]; // Z5 South-West Mixed
  return CHENNAI_ZONES[7]; // Z7 ORR / Fringe
}

/** Returns the Chennai functional zone at a macro world unit coordinate `(x, z)`. */
export function getZoneAt(x: number, z: number, wuPerMeter = 1.35): ChennaiZoneSpec {
  const { lat, lon } = worldToLatLon(x, z, wuPerMeter, CHENNAI_ORIGIN_METERS);
  return zoneForLatLon(lat, lon);
}

/** Converts a zone's centre lat/lon to macro world coordinates. */
export function getZoneCenterMacro(zoneId: ChennaiZoneId, wuPerMeter = 1.35): { x: number; z: number } {
  const b = CHENNAI_ZONES[zoneId].boundsLatLon;
  return chennaiLatLonToMacroWorld((b.minLat + b.maxLat) * 0.5, (b.minLon + b.maxLon) * 0.5, wuPerMeter);
}

export {
  getGccZoneAtLatLon as getOfficialGccZoneForLatLon,
  getGccZoneAtWorld as getOfficialGccZoneAtWorld,
  getNearestNeighbourhood,
  loadGccZoneDataset,
  GCC_ZONE_PROFILES,
  GCC_NEIGHBOURHOODS,
} from './gccZones';
