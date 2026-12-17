import type { DistrictId } from '../types';
import { getBaseTerrainHeight, getElevatedDeckHeight } from './terrainHeight';

/**
 * madrasRailNetwork.ts — Citywide GTA: San Andreas–Style Madras Suburban Railway Network
 *
 * Pure TypeScript (zero Three.js / DOM dependencies) defining:
 *  - Two interconnected closed rounded-corner suburban loops covering all 4 Chennai districts:
 *      1) `east_express`: Egmore Central (x=9140) -> Mylapore -> Marina/Film St (x=15820) -> Perambur (z=1720)
 *      2) `west_suburban`: Egmore Platform 1 (x=9066) -> Perambur West -> Kilpauk/Nungambakkam (x=2300) -> South Trunk
 *  - 6 named suburban railway stations with platform coordinates, canopies & signage.
 *  - Automated surface arterial level crossings (excluding grade-separated flyover overpasses).
 *  - Analytical C1 spline evaluator for smooth articulated multi-car trains, track tiles & OHE masts.
 */

export type RailLoopId = 'east_express' | 'west_suburban';

export interface RailLoopSpec {
  readonly id: RailLoopId;
  readonly name: string;
  readonly colorHex: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly cornerRadius: number;
  /** +1 = West leg goes +Z (South) -> South leg +X -> East leg -Z -> North leg -X. -1 = reversed. */
  readonly ccw: 1 | -1;
  readonly totalLength: number;
}

export interface RailSamplePoint {
  x: number;
  y3: number;
  z: number;
  tx: number;
  tz: number;
  yaw: number;
  pitch: number;
  curvature: number;
  isCurve: boolean;
}

export interface RailStationSpec {
  readonly id: string;
  readonly name: string;
  readonly shortCode: string;
  readonly loopId: RailLoopId;
  readonly stopS: number;
  readonly trackX: number;
  readonly trackZ: number;
  readonly platformX: number;
  readonly platformZ: number;
  readonly platformW: number;
  readonly platformL: number;
  readonly platformYaw: number;
  readonly district: DistrictId;
  readonly hasCustomDepotBuilding?: boolean;
}

export interface RailLevelCrossingSpec {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly roadOrientation: 'h' | 'v';
  readonly roadName: string;
  readonly loopIds: readonly RailLoopId[];
  readonly stopSs: readonly { loopId: RailLoopId; s: number }[];
  readonly gateSpanHalfWidth: number;
  readonly gateSideOffset: number;
}

export interface RailBridgeSpanSpec {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly zMin: number;
  readonly zMax: number;
}

export interface ArticulatedCarPose {
  x: number;
  y3: number;
  z: number;
  yaw: number;
  pitch: number;
}

export const RAIL_TRESTLE_Z_MIN = 5400;
export const RAIL_TRESTLE_Z_MAX = 7120;
export const RAIL_TRESTLE_DECK_HEIGHT = 52;

export const RAIL_TRAIN_CAR_ASSETS: readonly ('env_train_loco' | 'env_train_coach')[] = [
  'env_train_loco',
  'env_train_coach',
  'env_train_coach',
  'env_train_coach',
] as const;

export const RAIL_CAR_SPACING_WU = 250; // ~18.5m center-to-center (cars are ~18.04-18.11m long)
export const RAIL_CAR_HALF_WIDTH_WU = 23;
export const RAIL_CAR_HALF_LEN_WU = 124;

export const RAIL_EW_ARTERIAL_ROADS: readonly { z: number; name: string }[] = [
  { z: 1120, name: 'Poonamallee High Rd' },
  { z: 2480, name: 'Perambur Barracks Rd' },
  { z: 4120, name: 'Kilpauk Garden Ave' },
  { z: 7480, name: 'Nungambakkam High Rd' },
  { z: 9446, name: 'Anna Salai (Mount Rd)' },
  { z: 11240, name: 'Royapettah High Rd' },
  { z: 12866, name: 'Lloyds Road' },
];

export const RAIL_NS_ARTERIAL_ROADS: readonly { x: number; name: string }[] = [
  { x: 1240, name: 'Vadapalani Ring Rd' },
  { x: 3360, name: 'Kodambakkam Trunk Rd' },
  { x: 5706, name: 'Chintadripet Bridge Rd' },
  { x: 8280, name: 'Egmore Station Ave' },
  { x: 11006, name: 'Triplicane High Rd' },
  { x: 12640, name: 'Mylapore Tank Rd' },
  { x: 14680, name: 'Cathedral Link Rd' },
];

export const RAIL_RIVER_VIADUCT_XS: readonly RailBridgeSpanSpec[] = [
  { id: 'west_cooum_viaduct', name: 'Kilpauk–Vadapalani Rail Viaduct', x: 2300, zMin: RAIL_TRESTLE_Z_MIN, zMax: RAIL_TRESTLE_Z_MAX },
  { id: 'egmore_west_viaduct', name: 'Egmore West Track Viaduct', x: 9066, zMin: RAIL_TRESTLE_Z_MIN, zMax: RAIL_TRESTLE_Z_MAX },
  { id: 'egmore_east_viaduct', name: 'Egmore Cooum Steel Trestle', x: 9140, zMin: RAIL_TRESTLE_Z_MIN, zMax: RAIL_TRESTLE_Z_MAX },
  { id: 'marina_estuary_viaduct', name: 'Marina Estuary Rail Viaduct', x: 15820, zMin: RAIL_TRESTLE_Z_MIN, zMax: RAIL_TRESTLE_Z_MAX },
];

function computeLoopLength(
  minX: number,
  maxX: number,
  minZ: number,
  maxZ: number,
  r: number
): number {
  const straightX = Math.max(0, maxX - minX - 2 * r);
  const straightZ = Math.max(0, maxZ - minZ - 2 * r);
  return 2 * straightX + 2 * straightZ + 2 * Math.PI * r;
}

const CORNER_R = 480;

export const RAIL_LOOPS: Readonly<Record<RailLoopId, RailLoopSpec>> = {
  east_express: {
    id: 'east_express',
    name: 'Madras Coastal & Egmore Express',
    colorHex: '#38bdf8',
    minX: 9140,
    maxX: 15820,
    minZ: 1720,
    maxZ: 13520,
    cornerRadius: CORNER_R,
    ccw: 1,
    totalLength: computeLoopLength(9140, 15820, 1720, 13520, CORNER_R),
  },
  west_suburban: {
    id: 'west_suburban',
    name: 'West Kilpauk–Nungambakkam Line',
    colorHex: '#facc15',
    minX: 2300,
    maxX: 9066,
    minZ: 1720,
    maxZ: 13520,
    cornerRadius: CORNER_R,
    ccw: 1,
    totalLength: computeLoopLength(2300, 9066, 1720, 13520, CORNER_R),
  },
};

export const ALL_RAIL_LOOP_IDS: readonly RailLoopId[] = ['east_express', 'west_suburban'] as const;

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates rail track top elevation at world `(x, z)` cleanly ramping onto
 * Cooum River steel truss viaducts along all 4 river-crossing rail legs.
 */
export function getNetworkRailElevation(x: number, z: number): number {
  const baseH = Math.max(2, getBaseTerrainHeight(x, z) + 0.5);
  if (z <= RAIL_TRESTLE_Z_MIN || z >= RAIL_TRESTLE_Z_MAX) return baseH;
  const rampIn = smoothstep(RAIL_TRESTLE_Z_MIN, 5860, z);
  const rampOut = 1 - smoothstep(6660, RAIL_TRESTLE_Z_MAX, z);
  const bridgeFactor = Math.min(rampIn, rampOut);
  const landAnchorH = Math.max(2, getBaseTerrainHeight(x, RAIL_TRESTLE_Z_MIN) + 0.5);
  return landAnchorH + (RAIL_TRESTLE_DECK_HEIGHT - landAnchorH) * bridgeFactor;
}

export function wrapLoopS(loopId: RailLoopId, s: number): number {
  const len = RAIL_LOOPS[loopId].totalLength;
  const m = s % len;
  return m < 0 ? m + len : m;
}

export function forwardArcDistance(loopId: RailLoopId, fromS: number, toS: number): number {
  const len = RAIL_LOOPS[loopId].totalLength;
  let d = (toS - fromS) % len;
  if (d < 0) d += len;
  return d;
}

export function signedShortestArcDelta(loopId: RailLoopId, fromS: number, toS: number): number {
  const len = RAIL_LOOPS[loopId].totalLength;
  let d = (toS - fromS) % len;
  if (d < -len * 0.5) d += len;
  if (d > len * 0.5) d -= len;
  return d;
}

/**
 * Samples position, tangent direction `(tx, tz)`, heading `yaw`, deck height `y3`,
 * slope `pitch`, and curvature along a closed rounded-rectangle suburban loop at arc distance `s`.
 * Zero heap allocations when `out` is provided.
 */
export function sampleRailLoopAtDistance(
  loopId: RailLoopId,
  rawS: number,
  out?: RailSamplePoint
): RailSamplePoint {
  const loop = RAIL_LOOPS[loopId];
  const r = loop.cornerRadius;
  const x0 = loop.minX;
  const x1 = loop.maxX;
  const z0 = loop.minZ;
  const z1 = loop.maxZ;
  const lenZ = Math.max(1, z1 - z0 - 2 * r);
  const lenX = Math.max(1, x1 - x0 - 2 * r);
  const arcLen = 0.5 * Math.PI * r;
  const total = loop.totalLength;

  let u = rawS % total;
  if (u < 0) u += total;

  // Parameterize CCW from top of West Straight `(x0, z0 + r)` moving +Z (South):
  // 0: West straight  (x = x0, z: z0+r -> z1-r)
  // 1: SW corner      center (x0+r, z1-r), angle PI -> 0.5*PI
  // 2: South straight (z = z1, x: x0+r -> x1-r)
  // 3: SE corner      center (x1-r, z1-r), angle 0.5*PI -> 0
  // 4: East straight  (x = x1, z: z1-r -> z0+r)
  // 5: NE corner      center (x1-r, z0+r), angle 0 -> -0.5*PI
  // 6: North straight (z = z0, x: x1-r -> x0+r)
  // 7: NW corner      center (x0+r, z0+r), angle -0.5*PI -> -PI
  let x = x0;
  let z = z0 + r;
  let tx = 0;
  let tz = 1;
  let curvature = 0;
  let isCurve = false;

  const s1 = lenZ;
  const s2 = s1 + arcLen;
  const s3 = s2 + lenX;
  const s4 = s3 + arcLen;
  const s5 = s4 + lenZ;
  const s6 = s5 + arcLen;
  const s7 = s6 + lenX;

  if (u < s1) {
    x = x0;
    z = z0 + r + u;
    tx = 0;
    tz = 1;
  } else if (u < s2) {
    const a = Math.PI - ((u - s1) / r);
    x = x0 + r + Math.cos(a) * r;
    z = z1 - r + Math.sin(a) * r;
    tx = Math.sin(a);
    tz = -Math.cos(a);
    curvature = 1 / r;
    isCurve = true;
  } else if (u < s3) {
    x = x0 + r + (u - s2);
    z = z1;
    tx = 1;
    tz = 0;
  } else if (u < s4) {
    const a = Math.PI * 0.5 - ((u - s3) / r);
    x = x1 - r + Math.cos(a) * r;
    z = z1 - r + Math.sin(a) * r;
    tx = Math.sin(a);
    tz = -Math.cos(a);
    curvature = 1 / r;
    isCurve = true;
  } else if (u < s5) {
    x = x1;
    z = z1 - r - (u - s4);
    tx = 0;
    tz = -1;
  } else if (u < s6) {
    const a = 0 - ((u - s5) / r);
    x = x1 - r + Math.cos(a) * r;
    z = z0 + r + Math.sin(a) * r;
    tx = Math.sin(a);
    tz = -Math.cos(a);
    curvature = 1 / r;
    isCurve = true;
  } else if (u < s7) {
    x = x1 - r - (u - s6);
    z = z0;
    tx = -1;
    tz = 0;
  } else {
    const a = -Math.PI * 0.5 - ((u - s7) / r);
    x = x0 + r + Math.cos(a) * r;
    z = z0 + r + Math.sin(a) * r;
    tx = Math.sin(a);
    tz = -Math.cos(a);
    curvature = 1 / r;
    isCurve = true;
  }

  const y3 = getNetworkRailElevation(x, z);
  const aheadY = getNetworkRailElevation(x + tx * 80, z + tz * 80);
  const behindY = getNetworkRailElevation(x - tx * 80, z - tz * 80);
  const pitch = Math.atan2(aheadY - behindY, 160);
  const yaw = Math.atan2(tx, tz);

  if (out) {
    out.x = x;
    out.y3 = y3;
    out.z = z;
    out.tx = tx;
    out.tz = tz;
    out.yaw = yaw;
    out.pitch = pitch;
    out.curvature = curvature;
    out.isCurve = isCurve;
    return out;
  }
  return { x, y3, z, tx, tz, yaw, pitch, curvature, isCurve };
}

/** Converts a world Z along the West leg (`x = loop.minX`) or East leg (`x = loop.maxX`) into exact `s`. */
export function arcSFromStraightPoint(
  loopId: RailLoopId,
  side: 'west' | 'south' | 'east' | 'north',
  coord: number
): number {
  const loop = RAIL_LOOPS[loopId];
  const r = loop.cornerRadius;
  const lenZ = loop.maxZ - loop.minZ - 2 * r;
  const lenX = loop.maxX - loop.minX - 2 * r;
  const arcLen = 0.5 * Math.PI * r;
  switch (side) {
    case 'west':
      return Math.max(0, Math.min(lenZ, coord - (loop.minZ + r)));
    case 'south':
      return lenZ + arcLen + Math.max(0, Math.min(lenX, coord - (loop.minX + r)));
    case 'east':
      return lenZ + 2 * arcLen + lenX + Math.max(0, Math.min(lenZ, loop.maxZ - r - coord));
    case 'north':
      return 2 * lenZ + 3 * arcLen + lenX + Math.max(0, Math.min(lenX, loop.maxX - r - coord));
  }
}

const _carSampleScratch: RailSamplePoint = {
  x: 0,
  y3: 0,
  z: 0,
  tx: 0,
  tz: 1,
  yaw: 0,
  pitch: 0,
  curvature: 0,
  isCurve: false,
};

/**
 * Evaluates world poses for an articulated 4-car consist (`loco + 3 coaches`) trailing behind `headS`
 * along `loopId`, storing results in-place into `outPoses` (zero allocations).
 */
export function computeArticulatedCarPoses(
  loopId: RailLoopId,
  headS: number,
  travelSign: 1 | -1,
  outPoses: ArticulatedCarPose[]
): void {
  const count = RAIL_TRAIN_CAR_ASSETS.length;
  for (let i = 0; i < count; i++) {
    const carS = wrapLoopS(loopId, headS - travelSign * i * RAIL_CAR_SPACING_WU);
    const pt = sampleRailLoopAtDistance(loopId, carS, _carSampleScratch);
    const yaw = travelSign >= 0 ? pt.yaw : pt.yaw + Math.PI;
    const pitch = travelSign >= 0 ? pt.pitch : -pt.pitch;
    if (!outPoses[i]) {
      outPoses[i] = { x: pt.x, y3: pt.y3, z: pt.z, yaw, pitch };
    } else {
      outPoses[i].x = pt.x;
      outPoses[i].y3 = pt.y3;
      outPoses[i].z = pt.z;
      outPoses[i].yaw = yaw;
      outPoses[i].pitch = pitch;
    }
  }
}

/**
 * 6 Suburban Stations distributed across all 4 Madras districts.
 */
export const RAIL_STATIONS: readonly RailStationSpec[] = [
  {
    id: 'egmore_central',
    name: 'Egmore Central Terminal',
    shortCode: 'MS',
    loopId: 'east_express',
    stopS: arcSFromStraightPoint('east_express', 'west', 8420),
    trackX: 9140,
    trackZ: 8420,
    platformX: 8980,
    platformZ: 8420,
    platformW: 112,
    platformL: 640,
    platformYaw: 0,
    district: 'old_town',
    hasCustomDepotBuilding: true,
  },
  {
    id: 'mylapore_junction',
    name: 'Mylapore & Harbour Junction',
    shortCode: 'MYL',
    loopId: 'east_express',
    stopS: arcSFromStraightPoint('east_express', 'south', 12200),
    trackX: 12200,
    trackZ: 13520,
    platformX: 12200,
    platformZ: 13412,
    platformW: 620,
    platformL: 108,
    platformYaw: Math.PI * 0.5,
    district: 'marina_hills',
  },
  {
    id: 'marina_film_street',
    name: 'Marina Beach & Film Street',
    shortCode: 'MBH',
    loopId: 'east_express',
    stopS: arcSFromStraightPoint('east_express', 'east', 8420),
    trackX: 15820,
    trackZ: 8420,
    platformX: 15926,
    platformZ: 8420,
    platformW: 108,
    platformL: 620,
    platformYaw: 0,
    district: 'film_street',
  },
  {
    id: 'perambur_yard',
    name: 'Perambur Loco Yard',
    shortCode: 'PER',
    loopId: 'east_express',
    stopS: arcSFromStraightPoint('east_express', 'north', 10420),
    trackX: 10420,
    trackZ: 1720,
    platformX: 10420,
    platformZ: 1612,
    platformW: 600,
    platformL: 104,
    platformYaw: Math.PI * 0.5,
    district: 'old_town',
  },
  {
    id: 'nungambakkam_halt',
    name: 'Nungambakkam Halt',
    shortCode: 'NBK',
    loopId: 'west_suburban',
    stopS: arcSFromStraightPoint('west_suburban', 'west', 8420),
    trackX: 2300,
    trackZ: 8420,
    platformX: 2192,
    platformZ: 8420,
    platformW: 108,
    platformL: 600,
    platformYaw: 0,
    district: 'harbour_row',
  },
  {
    id: 'kilpauk_west',
    name: 'Kilpauk West Halt',
    shortCode: 'KLP',
    loopId: 'west_suburban',
    stopS: arcSFromStraightPoint('west_suburban', 'west', 3360),
    trackX: 2300,
    trackZ: 3360,
    platformX: 2192,
    platformZ: 3360,
    platformW: 108,
    platformL: 580,
    platformYaw: 0,
    district: 'old_town',
  },
];

// West Suburban also stops at Egmore Central Platform 1 (`x = 9066, z = 8420`)
export const WEST_LOOP_EGMORE_STOP_S = arcSFromStraightPoint('west_suburban', 'east', 8420);
export const WEST_LOOP_STATION_STOPS: readonly { id: string; name: string; stopS: number; x: number; z: number }[] = [
  { id: 'egmore_central_w', name: 'Egmore Central Terminal', stopS: WEST_LOOP_EGMORE_STOP_S, x: 9066, z: 8420 },
  { id: 'kilpauk_west', name: 'Kilpauk West Halt', stopS: RAIL_STATIONS[5].stopS, x: 2300, z: 3360 },
  { id: 'nungambakkam_halt', name: 'Nungambakkam Halt', stopS: RAIL_STATIONS[4].stopS, x: 2300, z: 8420 },
];

export const EAST_LOOP_STATION_STOPS: readonly { id: string; name: string; stopS: number; x: number; z: number }[] =
  RAIL_STATIONS.filter((st) => st.loopId === 'east_express').map((st) => ({
    id: st.id,
    name: st.name,
    stopS: st.stopS,
    x: st.trackX,
    z: st.trackZ,
  }));

/**
 * Generates every surface Road-Rail Level Crossing automatically by intersecting
 * straight segments of both loops with E-W and N-S arterials, skipping grade-separated flyovers.
 */
function buildLevelCrossings(): RailLevelCrossingSpec[] {
  const crossings: RailLevelCrossingSpec[] = [];

  // 1. Central double-track Egmore corridor (`x = 9066` & `9140`) intersecting E-W arterials
  for (const ew of RAIL_EW_ARTERIAL_ROADS) {
    if (ew.z <= RAIL_LOOPS.east_express.minZ + CORNER_R || ew.z >= RAIL_LOOPS.east_express.maxZ - CORNER_R) {
      continue;
    }
    const flyElev = getElevatedDeckHeight(9140, ew.z);
    if (flyElev !== null && flyElev > 70) {
      // Grade-separated Anna Salai Flyover passes high overhead!
      continue;
    }
    crossings.push({
      id: `xing_egmore_${ew.z}`,
      x: 9103,
      z: ew.z,
      roadOrientation: 'h',
      roadName: ew.name,
      loopIds: ['east_express', 'west_suburban'],
      stopSs: [
        { loopId: 'east_express', s: arcSFromStraightPoint('east_express', 'west', ew.z) },
        { loopId: 'west_suburban', s: arcSFromStraightPoint('west_suburban', 'east', ew.z) },
      ],
      gateSpanHalfWidth: 102,
      gateSideOffset: 108,
    });
  }

  // 2. East Coastal line (`x = 15820`) intersecting E-W arterials
  for (const ew of RAIL_EW_ARTERIAL_ROADS) {
    if (ew.z <= RAIL_LOOPS.east_express.minZ + CORNER_R || ew.z >= RAIL_LOOPS.east_express.maxZ - CORNER_R) {
      continue;
    }
    const flyElev = getElevatedDeckHeight(15820, ew.z);
    if (flyElev !== null && flyElev > 70) continue;
    crossings.push({
      id: `xing_east_${ew.z}`,
      x: 15820,
      z: ew.z,
      roadOrientation: 'h',
      roadName: ew.name,
      loopIds: ['east_express'],
      stopSs: [{ loopId: 'east_express', s: arcSFromStraightPoint('east_express', 'east', ew.z) }],
      gateSpanHalfWidth: 66,
      gateSideOffset: 108,
    });
  }

  // 3. West Suburban line (`x = 2300`) intersecting E-W arterials
  for (const ew of RAIL_EW_ARTERIAL_ROADS) {
    if (ew.z <= RAIL_LOOPS.west_suburban.minZ + CORNER_R || ew.z >= RAIL_LOOPS.west_suburban.maxZ - CORNER_R) {
      continue;
    }
    const flyElev = getElevatedDeckHeight(2300, ew.z);
    if (flyElev !== null && flyElev > 70) continue;
    crossings.push({
      id: `xing_west_${ew.z}`,
      x: 2300,
      z: ew.z,
      roadOrientation: 'h',
      roadName: ew.name,
      loopIds: ['west_suburban'],
      stopSs: [{ loopId: 'west_suburban', s: arcSFromStraightPoint('west_suburban', 'west', ew.z) }],
      gateSpanHalfWidth: 66,
      gateSideOffset: 108,
    });
  }

  // 4. North (z=1720) & South (z=13520) trunks intersecting N-S arterials
  for (const ns of RAIL_NS_ARTERIAL_ROADS) {
    for (const [trunkName, tz] of [
      ['north', 1720],
      ['south', 13520],
    ] as const) {
      if (ns.x > RAIL_LOOPS.west_suburban.minX + CORNER_R && ns.x < RAIL_LOOPS.west_suburban.maxX - CORNER_R) {
        crossings.push({
          id: `xing_${trunkName}_w_${ns.x}`,
          x: ns.x,
          z: tz,
          roadOrientation: 'v',
          roadName: ns.name,
          loopIds: ['west_suburban'],
          stopSs: [{ loopId: 'west_suburban', s: arcSFromStraightPoint('west_suburban', trunkName, ns.x) }],
          gateSpanHalfWidth: 66,
          gateSideOffset: 108,
        });
      }
      if (ns.x > RAIL_LOOPS.east_express.minX + CORNER_R && ns.x < RAIL_LOOPS.east_express.maxX - CORNER_R) {
        crossings.push({
          id: `xing_${trunkName}_e_${ns.x}`,
          x: ns.x,
          z: tz,
          roadOrientation: 'v',
          roadName: ns.name,
          loopIds: ['east_express'],
          stopSs: [{ loopId: 'east_express', s: arcSFromStraightPoint('east_express', trunkName, ns.x) }],
          gateSpanHalfWidth: 66,
          gateSideOffset: 108,
        });
      }
    }
  }

  return crossings;
}

export const RAIL_LEVEL_CROSSINGS: readonly RailLevelCrossingSpec[] = buildLevelCrossings();

/**
 * Generates OHE (Overhead Electrification) catenary portal locations along every loop,
 * skipping Cooum bridge trestles (which carry deck-mounted masts) and crossing roadways.
 */
export function buildLoopTrackPlacements(loopId: RailLoopId, segmentStepWu = 400): RailSamplePoint[] {
  const len = RAIL_LOOPS[loopId].totalLength;
  const count = Math.max(8, Math.round(len / segmentStepWu));
  const step = len / count;
  const pts: RailSamplePoint[] = [];
  for (let i = 0; i < count; i++) {
    pts.push(sampleRailLoopAtDistance(loopId, (i + 0.5) * step));
  }
  return pts;
}
