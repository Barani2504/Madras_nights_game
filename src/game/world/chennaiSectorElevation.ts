import { CHENNAI_ZONES, getZoneAt, type ChennaiZoneId } from './chennaiRegions';
import { worldToLatLon, CHENNAI_ORIGIN_METERS, chennaiLatLonToMacroWorld } from './worldCoords';

/**
 * chennaiSectorElevation.ts — Single Source of Truth for Greater Chennai
 * Sector-by-Sector Elevation (Z0–Z7) & Unified Vertical Layer Datum.
 *
 * Real-world MSL reference values verified from public topographic data:
 *   - Mean Chennai city elevation : ~6.7 m MSL
 *   - Z0 Central Commercial       :  9–12 m MSL (T. Nagar / Teynampet / Nungambakkam)
 *   - Z1 Old City / Bazaar        :  3–6 m MSL  (George Town / Royapuram / Harbour)
 *   - Z2 Coastal / Heritage       :  1–4 m MSL  (Marina Beach / Mylapore / Santhome)
 *   - Z3 Transit Core             :  5–8 m MSL  (Egmore / Central / Chintadripet)
 *   - Z4 Planned Residential      : 10–14 m MSL (Anna Nagar / Kilpauk / Perambur)
 *   - Z5 South-West Mixed         :  2–15 m MSL (Velachery marsh low 2–5 m; Guindy 10–15 m;
 *                                                St. Thomas Mount peak ~60 m MSL)
 *   - Z6 OMR IT Corridor          :  4–10 m MSL (Perungudi / Thoraipakkam / Sholinganallur)
 *   - Z7 ORR / Fringe             : 10–18 m MSL (Outer Ring / Bypass / Ambattur / Avadi)
 */

export const CHENNAI_MEAN_MSL_METERS = 6.7;

/** Real St. Thomas Mount (Parangimalai) granite hillock coordinates & peak elevation. */
export const ST_THOMAS_MOUNT = {
  lat: 13.0055,
  lon: 80.1943,
  peakMslMeters: 60.0,
  radiusMeters: 360,
  meshHeightWu: 46,
} as const;

/**
 * Unified vertical layer datum (world units) eliminating the old -3.0 wu landMesh
 * vs 0.0 wu buildings vs 3.1 wu arterial floating gaps across all 8 sectors.
 */
export const CHENNAI_LAYER_Y = {
  seaLevel: -18.0,
  riverWater: -2.2,
  landBase: -0.35,
  landuseResidential: -0.22,
  landuseCommercial: -0.18,
  landuseIndustrial: -0.14,
  landusePark: -0.08,
  inlandApron: -0.06,
  slumMudPad: 0.02,
  localLane: 0.24,
  localStreet: 0.32,
  collectorRoad: 0.46,
  arterialRoad: 0.62,
  sidewalkSurface: 0.58,
  crosswalkSurface: 0.66,
  buildingSinkBottom: -1.4,
  treeRootY: -0.18,
  propGroundY: 0.0,
} as const;

export interface ChennaiSectorElevationProfile {
  readonly zoneId: ChennaiZoneId;
  readonly code: `Z${ChennaiZoneId}`;
  readonly label: string;
  readonly minMslM: number;
  readonly meanMslM: number;
  readonly maxMslM: number;
  readonly landmarkNote: string;
}

export const CHENNAI_SECTOR_ELEVATION_PROFILES: readonly ChennaiSectorElevationProfile[] = [
  {
    zoneId: 0,
    code: 'Z0',
    label: 'Central Commercial (T. Nagar / Teynampet / Nungambakkam)',
    minMslM: 8.5,
    meanMslM: 10.5,
    maxMslM: 12.5,
    landmarkNote: 'Slight drainage bowl around Mambalam/T. Nagar; higher near Nungambakkam',
  },
  {
    zoneId: 1,
    code: 'Z1',
    label: 'Old City / Bazaar (George Town / Royapuram / Harbour)',
    minMslM: 3.0,
    meanMslM: 4.5,
    maxMslM: 6.0,
    landmarkNote: 'Low coastal harbour plain adjacent to Bay of Bengal quay wall',
  },
  {
    zoneId: 2,
    code: 'Z2',
    label: 'Coastal / Heritage (Marina / Mylapore / Santhome)',
    minMslM: 1.0,
    meanMslM: 2.8,
    maxMslM: 4.5,
    landmarkNote: 'Low sandy coastal strip sloping east into Bay of Bengal',
  },
  {
    zoneId: 3,
    code: 'Z3',
    label: 'Transit Core (Egmore / Central / Chintadripet)',
    minMslM: 4.5,
    meanMslM: 6.4,
    maxMslM: 8.0,
    landmarkNote: 'Flat basin incised by shallow Cooum River channel',
  },
  {
    zoneId: 4,
    code: 'Z4',
    label: 'Planned Residential (Anna Nagar / Kilpauk / Perambur)',
    minMslM: 9.5,
    meanMslM: 12.0,
    maxMslM: 14.5,
    landmarkNote: 'Gentle western inland plateau',
  },
  {
    zoneId: 5,
    code: 'Z5',
    label: 'South-West Mixed (Saidapet / Guindy / Velachery / Adyar)',
    minMslM: 2.2,
    meanMslM: 9.2,
    maxMslM: 60.0,
    landmarkNote: 'Velachery marsh low (2–5 m), Guindy plateau (10–15 m), St. Thomas Mount peak (60 m)',
  },
  {
    zoneId: 6,
    code: 'Z6',
    label: 'OMR IT Corridor (Perungudi / Thoraipakkam / Sholinganallur)',
    minMslM: 3.8,
    meanMslM: 6.2,
    maxMslM: 10.0,
    landmarkNote: 'Low coastal plain flanking Buckingham Canal & Pallikaranai marsh',
  },
  {
    zoneId: 7,
    code: 'Z7',
    label: 'ORR / Fringe (Outer Ring / Bypass / Ambattur / Avadi)',
    minMslM: 10.0,
    meanMslM: 14.0,
    maxMslM: 18.5,
    landmarkNote: 'Gradual western suburban rise toward Thiruvallur',
  },
] as const;

/**
 * Returns calibrated elevation (meters above MSL) for any Chennai lat/lon, capturing
 * coastal lows (Marina/George Town), Central/Anna Nagar/Guindy inland plateaus,
 * Velachery marsh depression, Cooum trough, and St. Thomas Mount (Parangimalai ~60 m).
 */
export function sampleChennaiSectorMslMeters(lat: number, lon: number): number {
  // Smooth coastal-to-inland west slope (~80.292E coast = 2.6 m -> ~80.112E west = 16.0 m)
  const inlandT = Math.max(0, Math.min(1, (80.292 - lon) / 0.18));
  let msl = 2.6 + inlandT * 13.4;

  // Z0 Central Commercial plateau (T. Nagar / Teynampet / Nungambakkam: 8.5–12.5 m MSL)
  const dCentral = Math.hypot((lat - 13.048) / 0.024, (lon - 80.242) / 0.026);
  if (dCentral < 2.2) {
    msl += 3.4 * Math.exp(-dCentral * dCentral * 1.15);
  }

  // Z1 Old City / Harbour plain (slightly raised above beach berm: 3.0–6.0 m MSL)
  const dHarbour = Math.hypot((lat - 13.0955) / 0.026, (lon - 80.2835) / 0.018);
  if (dHarbour < 2.0) {
    msl += 1.0 * Math.exp(-dHarbour * dHarbour * 1.2);
  }

  // Z3 Egmore / Central basin lift compensating shallow Cooum incision (4.5–8.0 m MSL)
  const dTransit = Math.hypot((lat - 13.0794) / 0.02, (lon - 80.262) / 0.02);
  if (dTransit < 2.0) {
    msl += 1.1 * Math.exp(-dTransit * dTransit * 1.25);
  }

  // Z4 Planned Residential plateau (Anna Nagar / Kilpauk / Perambur: 9.5–14.5 m MSL)
  const dAnnaNagar = Math.hypot((lat - 13.085) / 0.028, (lon - 80.2101) / 0.03);
  if (dAnnaNagar < 2.2) {
    msl += 2.8 * Math.exp(-dAnnaNagar * dAnnaNagar * 1.1);
  }

  // Z5 Guindy ridge plateau (10–15 m MSL)
  const dGuindy = Math.hypot((lat - 13.0067) / 0.018, (lon - 80.2206) / 0.022);
  if (dGuindy < 2.0) {
    msl += 4.6 * Math.exp(-dGuindy * dGuindy * 1.3);
  }

  // Velachery / Pallikaranai marsh low-lying depression (12.94..13.00N, 80.20..80.24E)
  const dVel = Math.hypot((lat - 12.978) / 0.028, (lon - 80.221) / 0.022);
  if (dVel < 2.2) {
    msl -= 4.7 * Math.exp(-dVel * dVel * 1.4);
  }

  // Cooum River shallow trough (~13.071N)
  const dCooum = Math.abs(lat - 13.071) / 0.0065;
  if (dCooum < 2.0 && lon > 80.2 && lon < 80.29) {
    msl -= 1.0 * Math.exp(-dCooum * dCooum);
  }

  // St. Thomas Mount prominent granite hillock (Parangimalai ~60 m peak)
  const dMountLat = (lat - ST_THOMAS_MOUNT.lat) * 111_000;
  const dMountLon = (lon - ST_THOMAS_MOUNT.lon) * 108_000;
  const mountDist = Math.hypot(dMountLat, dMountLon);
  if (mountDist < ST_THOMAS_MOUNT.radiusMeters * 2.4) {
    const r = mountDist / ST_THOMAS_MOUNT.radiusMeters;
    msl += (ST_THOMAS_MOUNT.peakMslMeters - msl) * Math.exp(-r * r * 1.6);
  }

  return Math.max(1.0, Math.min(62.0, msl));
}

/**
 * Macro world-space ground height (`wu`) relative to unified city datum (`0.0`).
 * Core city stays safely smooth (`-0.25..+0.45 wu`) with St. Thomas Mount hillock handled as
 * a dedicated 3D terrain feature mesh in Z5 so flat-extruded OSM layers never float or clip.
 */
export function sampleChennaiGroundY(x: number, z: number, wuPerM = 1.35): number {
  const { lat, lon } = worldToLatLon(x, z, wuPerM, CHENNAI_ORIGIN_METERS);
  const msl = sampleChennaiSectorMslMeters(lat, lon);
  // Subtle, drivable micro-relief mapped cleanly around unified datum `0.0`
  const clampedCore = Math.max(1.5, Math.min(18.0, msl));
  return (clampedCore - CHENNAI_MEAN_MSL_METERS) * 0.015;
}

/** Road surface Y strictly aligned above unified landBase (`-0.35`). */
export function getChennaiRoadSurfaceY(roadClass: 'arterial' | 'collector' | 'local', widthMeters = 8): number {
  if (roadClass === 'arterial') return CHENNAI_LAYER_Y.arterialRoad;
  if (roadClass === 'collector') return CHENNAI_LAYER_Y.collectorRoad;
  return widthMeters < 6.0 ? CHENNAI_LAYER_Y.localLane : CHENNAI_LAYER_Y.localStreet;
}

export interface SectorAltitudeAuditEntry {
  zoneId: ChennaiZoneId;
  code: `Z${ChennaiZoneId}`;
  name: string;
  sampledMslM: number;
  expectedMinM: number;
  expectedMaxM: number;
  groundYWu: number;
  arterialRoadYWu: number;
  maxGapFromLandBaseWu: number;
  passed: boolean;
}

/** Runs a deterministic sector-by-sector altitude audit across all 8 Chennai sectors (Z0–Z7). */
export function auditAllChennaiSectors(wuPerM = 1.35): SectorAltitudeAuditEntry[] {
  const sampleCenters: Record<ChennaiZoneId, [number, number]> = {
    0: [13.0418, 80.2341], // T. Nagar
    1: [13.0955, 80.2835], // George Town
    2: [13.0499, 80.2824], // Marina Beach
    3: [13.0794, 80.2567], // Egmore
    4: [13.0850, 80.2101], // Anna Nagar
    5: [13.0067, 80.2206], // Guindy
    6: [12.9611, 80.2446], // Perungudi OMR
    7: [13.1180, 80.1490], // West ORR Fringe
  };

  return CHENNAI_ZONES.map((zone) => {
    const prof = CHENNAI_SECTOR_ELEVATION_PROFILES[zone.id];
    const [lat, lon] = sampleCenters[zone.id];
    const m = chennaiLatLonToMacroWorld(lat, lon, wuPerM);
    const sampledMslM = sampleChennaiSectorMslMeters(lat, lon);
    const groundYWu = sampleChennaiGroundY(m.x, m.z, wuPerM);
    const arterialRoadYWu = CHENNAI_LAYER_Y.arterialRoad;
    const maxGapFromLandBaseWu = arterialRoadYWu - CHENNAI_LAYER_Y.landBase;
    const inRange = sampledMslM >= prof.minMslM && sampledMslM <= prof.maxMslM;
    const tightStack = maxGapFromLandBaseWu <= 1.25 && CHENNAI_LAYER_Y.buildingSinkBottom < CHENNAI_LAYER_Y.landBase;
    return {
      zoneId: zone.id,
      code: zone.code,
      name: getZoneAt(m.x, m.z, wuPerM).name,
      sampledMslM: Math.round(sampledMslM * 10) / 10,
      expectedMinM: prof.minMslM,
      expectedMaxM: prof.maxMslM,
      groundYWu: Math.round(groundYWu * 1000) / 1000,
      arterialRoadYWu,
      maxGapFromLandBaseWu: Math.round(maxGapFromLandBaseWu * 100) / 100,
      passed: inRange && tightStack,
    };
  });
}
