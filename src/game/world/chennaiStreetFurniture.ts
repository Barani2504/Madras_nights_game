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
