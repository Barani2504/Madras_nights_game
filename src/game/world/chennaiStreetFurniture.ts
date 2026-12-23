import type { OsmRoadPolyline } from './chennaiGeoLoader';
import { chennaiLatLonToMacroWorld } from './worldCoords';

/**
 * chennaiStreetFurniture.ts — Grounded Street Furniture & Sidewalk Tree Pit Planner
 *
 * Pure deterministic planners keeping every tree, lamp, utility pole, vendor, and
 * bilingual direction sign rooted flush on the ground/sidewalk surface (within 0.1 m)
 * and strictly outside road carriageways.
 */

export interface GroundedPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export interface DirectionSignSpec extends GroundedPoint {
  readonly labelEn: string;
  readonly labelTa: string;
  readonly index: number;
}

export interface SidewalkTreePit extends GroundedPoint {
  readonly species: 'coconut_palm' | 'banyan' | 'gulmohar' | 'neem';
  readonly roadName: string;
}

export const CHENNAI_DIRECTION_SIGNS: readonly {
  labelEn: string;
  labelTa: string;
  lat: number;
  lon: number;
  yaw: number;
}[] = [
  { labelEn: 'T. NAGAR', labelTa: 'தி. நகர்', lat: 13.0418, lon: 80.2341, yaw: 0.1 },
  { labelEn: 'MYLAPORE', labelTa: 'மயிலாப்பூர்', lat: 13.0338, lon: 80.2699, yaw: 1.57 },
  { labelEn: 'EGMORE', labelTa: 'எழும்பூர்', lat: 13.0780, lon: 80.2616, yaw: 0.05 },
  { labelEn: 'GUINDY', labelTa: 'கிண்டி', lat: 13.00806, lon: 80.21944, yaw: -0.4 },
  { labelEn: 'OMR', labelTa: 'ஓஎம்ஆர்', lat: 12.98969, lon: 80.24873, yaw: 0.0 },
];

/** Spacing rules (meters) by road class for cobra-head sodium street lamps. */
export function lampSpacingMetersForRoadClass(roadClass: 'arterial' | 'collector' | 'local'): number {
  if (roadClass === 'arterial') return 30;
  if (roadClass === 'collector') return 40; // BRR / collector
  return 50;
}

/** Places sodium-vapor street lamps along both sidewalk edges (guaranteed outside asphalt). */
export function generateStreetLampsAlongRoad(
  road: Pick<OsmRoadPolyline, 'points' | 'pointCount' | 'widthMeters' | 'roadClass'>,
  wuPerMeter = 1.35,
  groundY = 0
): GroundedPoint[] {
  const cls = road.roadClass === 'pedestrian' ? 'local' : road.roadClass;
  const spacingWu = lampSpacingMetersForRoadClass(cls) * wuPerMeter;
  const edgeOffsetWu = (Math.max(road.widthMeters * 0.5, 4.0) + 1.4) * wuPerMeter;
  const out: GroundedPoint[] = [];

  for (let i = 0; i < road.pointCount - 1; i++) {
    const x0 = road.points[i * 2];
    const z0 = road.points[i * 2 + 1];
    const x1 = road.points[(i + 1) * 2];
    const z1 = road.points[(i + 1) * 2 + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < 1) continue;
    const tx = dx / len;
    const tz = dz / len;
    const nx = -tz;
    const nz = tx;
    const steps = Math.max(1, Math.floor(len / spacingWu));
    for (let s = 0; s < steps; s++) {
      const dist = (s + 0.5) * (len / steps);
      const side = s % 2 === 0 ? 1 : -1;
      out.push({
        x: x0 + tx * dist + nx * side * edgeOffsetWu,
        y: groundY,
        z: z0 + tz * dist + nz * side * edgeOffsetWu,
        yaw: Math.atan2(-nx * side, -nz * side),
      });
    }
  }
  return out;
}

/** Generates sidewalk tree pits every 20–30 m strictly outside the carriageway (y = 0). */
export function generateSidewalkTreePits(
  road: Pick<OsmRoadPolyline, 'points' | 'pointCount' | 'widthMeters' | 'name' | 'roadClass'>,
  wuPerMeter = 1.35,
  species: SidewalkTreePit['species'] = 'neem'
): SidewalkTreePit[] {
  const spacingWu = 26 * wuPerMeter;
  const edgeOffsetWu = (Math.max(road.widthMeters * 0.5, 4.5) + 2.2) * wuPerMeter;
  const out: SidewalkTreePit[] = [];

  for (let i = 0; i < road.pointCount - 1; i++) {
    const x0 = road.points[i * 2];
    const z0 = road.points[i * 2 + 1];
    const x1 = road.points[(i + 1) * 2];
    const z1 = road.points[(i + 1) * 2 + 1];
    const dx = x1 - x0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dz);
    if (len < spacingWu * 0.6) continue;
    const tx = dx / len;
    const tz = dz / len;
    const nx = -tz;
    const nz = tx;
    const steps = Math.max(1, Math.floor(len / spacingWu));
    for (let s = 0; s < steps; s++) {
      const dist = (s + 0.5) * (len / steps);
      const side = s % 2 === 0 ? 1 : -1;
      out.push({
        x: x0 + tx * dist + nx * side * edgeOffsetWu,
        y: 0,
        z: z0 + tz * dist + nz * side * edgeOffsetWu,
        yaw: Math.atan2(dx, dz),
        species,
        roadName: road.name || road.roadClass,
      });
    }
  }
  return out;
}

/** Projects the 5 bilingual Chennai major-junction direction signs into macro world coords. */
export function buildDirectionSignPlacements(wuPerMeter = 1.35): DirectionSignSpec[] {
  return CHENNAI_DIRECTION_SIGNS.map((s, index) => {
    const p = chennaiLatLonToMacroWorld(s.lat, s.lon, wuPerMeter);
    return {
      x: p.x + 28,
      y: 0,
      z: p.z + 24,
      yaw: s.yaw,
      labelEn: s.labelEn,
      labelTa: s.labelTa,
      index,
    };
  });
}

export interface TrafficPoliceBoothSpec extends GroundedPoint {
  readonly id: string;
  readonly zoneId: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  readonly junctionName: string;
}

/**
 * Dedicated Chennai Traffic Police pedestal & shade umbrella booths (U16),
 * separated cleanly from roaming patrol officers across Z0/Z1/Z3/Z4/Z5 major intersections.
 */
export const TRAFFIC_POLICE_BOOTHS: readonly {
  id: string;
  zoneId: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  junctionName: string;
  lat: number;
  lon: number;
  yaw: number;
}[] = [
  { id: 'tp_gemini', zoneId: 0, junctionName: 'Gemini / Anna Salai', lat: 13.0525, lon: 80.2511, yaw: 0.45 },
  { id: 'tp_panagal', zoneId: 0, junctionName: 'Panagal Park / Usman Rd', lat: 13.0418, lon: 80.2341, yaw: 0.05 },
  { id: 'tp_parrys', zoneId: 1, junctionName: "Parry's Corner / NSC Bose", lat: 13.0890, lon: 80.2856, yaw: 1.57 },
  { id: 'tp_central', zoneId: 3, junctionName: 'Central / EVR Salai', lat: 13.0818, lon: 80.2752, yaw: 0.12 },
  { id: 'tp_egmore', zoneId: 3, junctionName: 'Egmore / Gandhi-Irwin', lat: 13.0785, lon: 80.2612, yaw: 0.0 },
  { id: 'tp_annanagar', zoneId: 4, junctionName: 'Anna Nagar Roundtana', lat: 13.0846, lon: 80.2178, yaw: 0.3 },
  { id: 'tp_kathipara', zoneId: 5, junctionName: 'Guindy / Kathipara Approach', lat: 13.0080, lon: 80.2065, yaw: -0.35 },
];

export function buildTrafficPoliceBoothPlacements(
  wuPerMeter = 1.35,
  sampleGroundY?: (x: number, z: number) => number
): TrafficPoliceBoothSpec[] {
  return TRAFFIC_POLICE_BOOTHS.map((b) => {
    const p = chennaiLatLonToMacroWorld(b.lat, b.lon, wuPerMeter);
    const x = p.x + 12;
    const z = p.z + 10;
    return {
      id: b.id,
      zoneId: b.zoneId,
      junctionName: b.junctionName,
      x,
      y: sampleGroundY ? sampleGroundY(x, z) : 0,
      z,
      yaw: b.yaw,
    };
  });
}

export interface PedestrianCorridorSpec {
  readonly id: string;
  readonly name: string;
  readonly zoneId: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7;
  readonly densityMultiplier: number;
  readonly waypointsLatLon: readonly (readonly [number, number])[];
}

/**
 * High-footfall Chennai pedestrian promenade & bazaar walkways so crowds spawn naturally
 * even where OSM tags omit explicit `highway=pedestrian` segments.
 */
export const CHENNAI_PEDESTRIAN_CORRIDORS: readonly PedestrianCorridorSpec[] = [
  {
    id: 'marina_promenade',
    name: 'Marina Beach Promenade',
    zoneId: 2,
    densityMultiplier: 2.2,
    waypointsLatLon: [
      [13.0630, 80.2852],
      [13.0500, 80.2826],
      [13.0402, 80.2798],
    ],
  },
  {
    id: 'pondy_bazaar',
    name: 'Pondy Bazaar Walk',
    zoneId: 0,
    densityMultiplier: 2.6,
    waypointsLatLon: [
      [13.0410, 80.2335],
      [13.0414, 80.2382],
      [13.0418, 80.2430],
    ],
  },
  {
    id: 'ranganathan_st',
    name: 'Ranganathan Street Market',
    zoneId: 0,
    densityMultiplier: 3.0,
    waypointsLatLon: [
      [13.0381, 80.2286],
      [13.0384, 80.2315],
      [13.0388, 80.2338],
    ],
  },
  {
    id: 'express_ave_walk',
    name: 'Express Avenue Approach',
    zoneId: 0,
    densityMultiplier: 1.9,
    waypointsLatLon: [
      [13.0596, 80.2640],
      [13.0586, 80.2644],
      [13.0574, 80.2646],
    ],
  },
  {
    id: 'elliots_beach_walk',
    name: "Elliot's / Besant Nagar Beach Walk",
    zoneId: 5,
    densityMultiplier: 2.1,
    waypointsLatLon: [
      [13.0012, 80.2722],
      [12.9990, 80.2718],
      [12.9968, 80.2710],
    ],
  },
];

/** Samples a world-space point along a named high-footfall Chennai pedestrian corridor (`t` in 0..1). */
export function samplePedestrianCorridorPoint(
  corridorId: string,
  tRaw: number,
  wuPerMeter = 1.35
): { x: number; z: number; yaw: number } | null {
  const cor = CHENNAI_PEDESTRIAN_CORRIDORS.find((c) => c.id === corridorId);
  if (!cor || cor.waypointsLatLon.length < 2) return null;
  const t = Math.max(0, Math.min(1, tRaw));
  const segCount = cor.waypointsLatLon.length - 1;
  const scaled = t * segCount;
  const idx = Math.min(segCount - 1, Math.floor(scaled));
  const localT = scaled - idx;
  const a = chennaiLatLonToMacroWorld(cor.waypointsLatLon[idx][0], cor.waypointsLatLon[idx][1], wuPerMeter);
  const b = chennaiLatLonToMacroWorld(cor.waypointsLatLon[idx + 1][0], cor.waypointsLatLon[idx + 1][1], wuPerMeter);
  return {
    x: a.x + (b.x - a.x) * localT,
    z: a.z + (b.z - a.z) * localT,
    yaw: Math.atan2(b.x - a.x, b.z - a.z),
  };
}
