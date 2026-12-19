import type { DistrictId } from '../types';
import {
  decodeRailLayer,
  decodeRoadsLayer,
  fetchMng1Layer,
  type OsmRailStation,
  type OsmRailTrack,
} from './chennaiGeoLoader';
import {
  computeOsmLevelCrossings,
  type OsmLevelCrossing,
  summarizeOsmRailRoutes,
} from './chennaiRailAndWater';
import { getBaseTerrainHeight, getElevatedDeckHeight } from './terrainHeight';

/**
 * madrasRailNetwork.ts — Citywide GTA: San Andreas–Style Madras Suburban & Marina MRTS Railway Network
 *
 * Pure TypeScript (zero Three.js / DOM dependencies) defining:
 *  - Two interconnected C1-continuous rounded-polyline closed loops spanning every Chennai district:
 *      1) `east_express`: Egmore Central (x=9140) -> Mylapore -> Elevated Marina MRTS Viaduct
 *         (West Dock Rd x=13380 -> Harbour Row z=16540 -> Regal Ave x=15820) -> Marina Film St -> Ennore Coast -> Perambur
 *      2) `west_suburban`: Egmore Platform 1 (x=9066) -> Perambur West -> Kilpauk -> Nungambakkam -> Guindy Industrial (z=15640) -> Saidapet
 *  - 9 named railway stations (7 surface suburban depots/halts + 2 elevated concrete MRTS stations).
 *  - Automated surface road-rail level crossings (skipping grade-separated flyovers and elevated MRTS viaducts).
 *  - Analytical C1 polyline+arc spline evaluator with zero per-frame heap allocations.
 */

export type RailLoopId = 'east_express' | 'west_suburban';

export interface RailLoopWaypoint {
  readonly x: number;
  readonly z: number;
  readonly r: number;
}

interface StraightSegment {
  readonly kind: 'straight';
  readonly x0: number;
  readonly z0: number;
  readonly x1: number;
  readonly z1: number;
  readonly tx: number;
  readonly tz: number;
  readonly length: number;
  readonly sStart: number;
  readonly sEnd: number;
}

interface ArcSegment {
  readonly kind: 'arc';
  readonly cx: number;
  readonly cz: number;
  readonly r: number;
  readonly e0x: number;
  readonly e0z: number;
  readonly tx0: number;
  readonly tz0: number;
  readonly length: number;
  readonly sStart: number;
  readonly sEnd: number;
}

type PolylineSegment = StraightSegment | ArcSegment;

export interface RailLoopSpec {
  readonly id: RailLoopId;
  readonly name: string;
  readonly colorHex: string;
  readonly minX: number;
  readonly maxX: number;
  readonly minZ: number;
  readonly maxZ: number;
  readonly cornerRadius: number;
  readonly ccw: 1 | -1;
  readonly totalLength: number;
  readonly segments: readonly PolylineSegment[];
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
  readonly isElevatedMrts?: boolean;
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
export const RAIL_MRTS_DECK_HEIGHT = 108;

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

const CORNER_R = 480;

function buildRoundedPolylineLoop(
  id: RailLoopId,
  name: string,
  colorHex: string,
  waypoints: readonly RailLoopWaypoint[]
): RailLoopSpec {
  const n = waypoints.length;
  const corners: Array<{
    tInX: number;
    tInZ: number;
    tOutX: number;
    tOutZ: number;
    uInX: number;
    uInZ: number;
    cx: number;
    cz: number;
    r: number;
    e0x: number;
    e0z: number;
    arcLen: number;
  }> = [];

  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < n; i++) {
    const prev = waypoints[(i - 1 + n) % n];
    const curr = waypoints[i];
    const next = waypoints[(i + 1) % n];

    minX = Math.min(minX, curr.x);
    maxX = Math.max(maxX, curr.x);
    minZ = Math.min(minZ, curr.z);
    maxZ = Math.max(maxZ, curr.z);

    const dxIn = curr.x - prev.x;
    const dzIn = curr.z - prev.z;
    const lenIn = Math.hypot(dxIn, dzIn) || 1;
    const uInX = dxIn / lenIn;
    const uInZ = dzIn / lenIn;

    const dxOut = next.x - curr.x;
    const dzOut = next.z - curr.z;
    const lenOut = Math.hypot(dxOut, dzOut) || 1;
    const uOutX = dxOut / lenOut;
    const uOutZ = dzOut / lenOut;

    const dot = Math.max(-1, Math.min(1, uInX * uOutX + uInZ * uOutZ));
    const alpha = Math.acos(dot);
    const trim = alpha > 1e-4 ? curr.r * Math.tan(alpha * 0.5) : 0;

    const tInX = curr.x - uInX * trim;
    const tInZ = curr.z - uInZ * trim;
    const tOutX = curr.x + uOutX * trim;
    const tOutZ = curr.z + uOutZ * trim;

    const cross = uInX * uOutZ - uInZ * uOutX;
    const signCross = cross >= 0 ? 1 : -1;
    const nx = signCross * -uInZ;
    const nz = signCross * uInX;
    const cx = tInX + nx * curr.r;
    const cz = tInZ + nz * curr.r;
    const e0x = -nx;
    const e0z = -nz;
    const arcLen = curr.r * alpha;

    corners.push({
      tInX,
      tInZ,
      tOutX,
      tOutZ,
      uInX,
      uInZ,
      cx,
      cz,
      r: curr.r,
      e0x,
      e0z,
      arcLen,
    });
  }

  const segments: PolylineSegment[] = [];
  let sAccum = 0;

  for (let i = 0; i < n; i++) {
    const cCurr = corners[i];
    const cNext = corners[(i + 1) % n];

    const sdx = cNext.tInX - cCurr.tOutX;
    const sdz = cNext.tInZ - cCurr.tOutZ;
    const sLen = Math.hypot(sdx, sdz);
    if (sLen > 0.5) {
      segments.push({
        kind: 'straight',
        x0: cCurr.tOutX,
        z0: cCurr.tOutZ,
        x1: cNext.tInX,
        z1: cNext.tInZ,
        tx: sdx / sLen,
        tz: sdz / sLen,
        length: sLen,
        sStart: sAccum,
        sEnd: sAccum + sLen,
      });
      sAccum += sLen;
    }

    if (cNext.arcLen > 0.5) {
      segments.push({
        kind: 'arc',
        cx: cNext.cx,
        cz: cNext.cz,
        r: cNext.r,
        e0x: cNext.e0x,
        e0z: cNext.e0z,
        tx0: cNext.uInX,
        tz0: cNext.uInZ,
        length: cNext.arcLen,
        sStart: sAccum,
        sEnd: sAccum + cNext.arcLen,
      });
      sAccum += cNext.arcLen;
    }
  }

  return {
    id,
    name,
    colorHex,
    minX,
    maxX,
    minZ,
    maxZ,
    cornerRadius: CORNER_R,
    ccw: 1,
    totalLength: sAccum,
    segments,
  };
}

export const RAIL_LOOPS: Readonly<Record<RailLoopId, RailLoopSpec>> = {
  // Egmore Central -> Mylapore -> Elevated Marina MRTS (West Dock Rd -> Harbour Row Ave -> Regal Ave) -> Film St -> Ennore Coast -> Perambur
  east_express: buildRoundedPolylineLoop(
    'east_express',
    'Madras Coastal & Marina MRTS Express',
    '#38bdf8',
    [
      { x: 9140, z: 1720, r: 480 },
      { x: 9140, z: 13520, r: 480 },
      { x: 13380, z: 13520, r: 420 },
      { x: 13380, z: 16540, r: 420 },
      { x: 15820, z: 16540, r: 420 },
      { x: 15820, z: 2920, r: 620 },
      { x: 14620, z: 1720, r: 620 },
    ]
  ),
  // Egmore Platform 1 -> Perambur West -> Kilpauk -> Nungambakkam -> Guindy Industrial -> Saidapet -> Egmore
  west_suburban: buildRoundedPolylineLoop(
    'west_suburban',
    'West Kilpauk–Guindy Suburban Line',
    '#facc15',
    [
      { x: 9066, z: 1720, r: 480 },
      { x: 3620, z: 1720, r: 620 },
      { x: 2300, z: 3040, r: 620 },
      { x: 2300, z: 15640, r: 480 },
      { x: 7860, z: 15640, r: 580 },
      { x: 9066, z: 14434, r: 580 },
    ]
  ),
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
 * Computes elevated concrete Marina MRTS viaduct blend factor `[0..1]` across
 * West Dock Rd (`13380`), Harbour Row (`16540`), and Regal Ave (`15820`).
 */
export function getMarinaMrtsFactor(x: number, z: number): number {
  if (x < 12740 || z < 11700) return 0;
  // East Marina descent corridor along Regal Ave (15820): elevated at Lloyds Rd (12866), ground before Royapettah (11240)
  if (x >= 14900) {
    return smoothstep(11700, 12720, z);
  }
  // West & South Marina ascent along Mylapore->West Dock Rd (z=13520, x=12740..13420) and turning onto West Dock
  if (z < 13100) return 0;
  const eastRamp = smoothstep(12740, 13420, x);
  const southFull = x >= 13150 ? smoothstep(13720, 14180, z) : 0;
  return Math.max(eastRamp, southFull);
}

/**
 * Evaluates rail track top elevation at world `(x, z)` cleanly ramping onto both
 * Cooum River steel truss viaducts (52 wu) and the SE Marina Elevated MRTS concrete viaduct (108 wu).
 */
export function getNetworkRailElevation(x: number, z: number): number {
  const baseH = Math.max(2, getBaseTerrainHeight(x, z) + 0.5);

  // 1. Elevated Marina Beach / Harbour Row MRTS Viaduct
  const mrtsFactor = getMarinaMrtsFactor(x, z);
  if (mrtsFactor > 0.001) {
    const mrtsRampStart = Math.max(2, getBaseTerrainHeight(x, z) + 0.5);
    return mrtsRampStart + (RAIL_MRTS_DECK_HEIGHT - mrtsRampStart) * mrtsFactor;
  }

  // 2. Cooum River Steel Trestle Viaducts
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
 * slope `pitch`, and curvature along a C1 closed rounded-polyline loop at arc distance `s`.
 * Zero heap allocations when `out` is provided.
 */
export function sampleRailLoopAtDistance(
  loopId: RailLoopId,
  rawS: number,
  out?: RailSamplePoint
): RailSamplePoint {
  const loop = RAIL_LOOPS[loopId];
  const segs = loop.segments;
  const total = loop.totalLength;

  let u = rawS % total;
  if (u < 0) u += total;

  let seg = segs[segs.length - 1];
  for (let i = 0; i < segs.length; i++) {
    if (u <= segs[i].sEnd || i === segs.length - 1) {
      seg = segs[i];
      break;
    }
  }

  const localS = Math.max(0, Math.min(seg.length, u - seg.sStart));
  let x = 0;
  let z = 0;
  let tx = 0;
  let tz = 1;
  let curvature = 0;
  let isCurve = false;

  if (seg.kind === 'straight') {
    const t = seg.length > 0 ? localS / seg.length : 0;
    x = seg.x0 + (seg.x1 - seg.x0) * t;
    z = seg.z0 + (seg.z1 - seg.z0) * t;
    tx = seg.tx;
    tz = seg.tz;
  } else {
    const phi = localS / seg.r;
    const cosP = Math.cos(phi);
    const sinP = Math.sin(phi);
    x = seg.cx + seg.r * (cosP * seg.e0x + sinP * seg.tx0);
    z = seg.cz + seg.r * (cosP * seg.e0z + sinP * seg.tz0);
    tx = -sinP * seg.e0x + cosP * seg.tx0;
    tz = -sinP * seg.e0z + cosP * seg.tz0;
    const tLen = Math.hypot(tx, tz) || 1;
    tx /= tLen;
    tz /= tLen;
    curvature = 1 / seg.r;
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

/**
 * Projects any world `(x, z)` onto the nearest point along `loopId`, returning exact arc distance `s`.
 */
export function projectPointOntoLoopS(loopId: RailLoopId, x: number, z: number): number {
  const segs = RAIL_LOOPS[loopId].segments;
  let bestDistSq = Infinity;
  let bestS = 0;

  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg.kind === 'straight') {
      const dx = seg.x1 - seg.x0;
      const dz = seg.z1 - seg.z0;
      const lenSq = dx * dx + dz * dz;
      const t = lenSq > 0 ? Math.max(0, Math.min(1, ((x - seg.x0) * dx + (z - seg.z0) * dz) / lenSq)) : 0;
      const px = seg.x0 + dx * t;
      const pz = seg.z0 + dz * t;
      const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestS = seg.sStart + seg.length * t;
      }
    } else {
      const subSteps = 10;
      for (let k = 0; k <= subSteps; k++) {
        const ls = (k / subSteps) * seg.length;
        const phi = ls / seg.r;
        const px = seg.cx + seg.r * (Math.cos(phi) * seg.e0x + Math.sin(phi) * seg.tx0);
        const pz = seg.cz + seg.r * (Math.cos(phi) * seg.e0z + Math.sin(phi) * seg.tz0);
        const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestS = seg.sStart + ls;
        }
      }
    }
  }
  return bestS;
}

/**
 * Legacy-compatible coordinate-to-arc-S projector for straight horizontal/vertical legs.
 */
export function arcSFromStraightPoint(
  loopId: RailLoopId,
  side: 'west' | 'south' | 'east' | 'north',
  coord: number
): number {
  if (loopId === 'east_express') {
    switch (side) {
      case 'west':
        return projectPointOntoLoopS(loopId, 9140, coord);
      case 'south':
        return projectPointOntoLoopS(loopId, coord, 13520);
      case 'east':
        return projectPointOntoLoopS(loopId, 15820, coord);
      case 'north':
        return projectPointOntoLoopS(loopId, coord, 1720);
    }
  } else {
    switch (side) {
      case 'west':
        return projectPointOntoLoopS(loopId, 2300, coord);
      case 'south':
        return projectPointOntoLoopS(loopId, coord, 15640);
      case 'east':
        return projectPointOntoLoopS(loopId, 9066, coord);
      case 'north':
        return projectPointOntoLoopS(loopId, coord, 1720);
    }
  }
}

/**
 * Samples a closed polygon array of `(x, z)` coordinates for crisp SVG map/minimap rendering.
 */
export function sampleRailLoopPolyline(
  loopId: RailLoopId,
  stepWu = 240
): Array<{ x: number; z: number }> {
  const len = RAIL_LOOPS[loopId].totalLength;
  const count = Math.max(24, Math.round(len / stepWu));
  const pts: Array<{ x: number; z: number }> = [];
  const scratch: RailSamplePoint = {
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
  for (let i = 0; i < count; i++) {
    sampleRailLoopAtDistance(loopId, (i / count) * len, scratch);
    pts.push({ x: scratch.x, z: scratch.z });
  }
  return pts;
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
 * 9 Suburban & Elevated MRTS Stations connecting every Chennai district.
 */
export const RAIL_STATIONS: readonly RailStationSpec[] = [
  {
    id: 'egmore_central',
    name: 'Egmore Central Terminal',
    shortCode: 'MS',
    loopId: 'east_express',
    stopS: projectPointOntoLoopS('east_express', 9140, 8420),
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
    name: 'Mylapore & Kapali Junction',
    shortCode: 'MYL',
    loopId: 'east_express',
    stopS: projectPointOntoLoopS('east_express', 11680, 13520),
    trackX: 11680,
    trackZ: 13520,
    platformX: 11680,
    platformZ: 13412,
    platformW: 620,
    platformL: 108,
    platformYaw: Math.PI * 0.5,
    district: 'marina_hills',
    hasCustomDepotBuilding: true,
  },
  {
    id: 'harbour_row_mrts',
    name: 'Harbour Row MRTS Elevated',
    shortCode: 'HRB',
    loopId: 'east_express',
    stopS: projectPointOntoLoopS('east_express', 14600, 16540),
    trackX: 14600,
    trackZ: 16540,
    platformX: 14600,
    platformZ: 16440,
    platformW: 540,
    platformL: 86,
    platformYaw: Math.PI * 0.5,
    district: 'harbour_row',
    isElevatedMrts: true,
  },
  {
    id: 'marina_mrts',
    name: 'Marina Lighthouse MRTS',
    shortCode: 'MRT',
    loopId: 'east_express',
    stopS: projectPointOntoLoopS('east_express', 15820, 15120),
    trackX: 15820,
    trackZ: 15120,
    platformX: 15720,
    platformZ: 15120,
    platformW: 86,
    platformL: 540,
    platformYaw: 0,
    district: 'marina_hills',
    isElevatedMrts: true,
  },
  {
    id: 'marina_film_street',
    name: 'Marina Beach & Film Street',
    shortCode: 'MBH',
    loopId: 'east_express',
    stopS: projectPointOntoLoopS('east_express', 15820, 8420),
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
    stopS: projectPointOntoLoopS('east_express', 10420, 1720),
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
    id: 'kilpauk_west',
    name: 'Kilpauk West Halt',
    shortCode: 'KLP',
    loopId: 'west_suburban',
    stopS: projectPointOntoLoopS('west_suburban', 2300, 3920),
    trackX: 2300,
    trackZ: 3920,
    platformX: 2192,
    platformZ: 3920,
    platformW: 108,
    platformL: 580,
    platformYaw: 0,
    district: 'old_town',
  },
  {
    id: 'nungambakkam_halt',
    name: 'Nungambakkam Halt',
    shortCode: 'NBK',
    loopId: 'west_suburban',
    stopS: projectPointOntoLoopS('west_suburban', 2300, 8420),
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
    id: 'guindy_junction',
    name: 'Guindy Industrial Junction',
    shortCode: 'GDY',
    loopId: 'west_suburban',
    stopS: projectPointOntoLoopS('west_suburban', 4720, 15640),
    trackX: 4720,
    trackZ: 15640,
    platformX: 4720,
    platformZ: 15532,
    platformW: 600,
    platformL: 108,
    platformYaw: Math.PI * 0.5,
    district: 'harbour_row',
    hasCustomDepotBuilding: true,
  },
];

// West Suburban also stops at Egmore Central Platform 1 (`x = 9066, z = 8420`)
export const WEST_LOOP_EGMORE_STOP_S = projectPointOntoLoopS('west_suburban', 9066, 8420);
export const WEST_LOOP_STATION_STOPS: readonly { id: string; name: string; stopS: number; x: number; z: number }[] = [
  { id: 'egmore_central_w', name: 'Egmore Central Terminal', stopS: WEST_LOOP_EGMORE_STOP_S, x: 9066, z: 8420 },
  ...RAIL_STATIONS.filter((st) => st.loopId === 'west_suburban').map((st) => ({
    id: st.id,
    name: st.name,
    stopS: st.stopS,
    x: st.trackX,
    z: st.trackZ,
  })),
];

export const EAST_LOOP_STATION_STOPS: readonly { id: string; name: string; stopS: number; x: number; z: number }[] =
  RAIL_STATIONS.filter((st) => st.loopId === 'east_express').map((st) => ({
    id: st.id,
    name: st.name,
    stopS: st.stopS,
    x: st.trackX,
    z: st.trackZ,
  }));

function isSegmentSurfaceStraightNear(
  loopId: RailLoopId,
  x: number,
  z: number,
  dirAxis: 'h' | 'v'
): { s: number } | null {
  const segs = RAIL_LOOPS[loopId].segments;
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (seg.kind !== 'straight') continue;
    if (dirAxis === 'v' && Math.abs(seg.tx) < 0.08) {
      // Nearly N-S straight track segment -> intersects horizontal road at z
      const minZ = Math.min(seg.z0, seg.z1) + 40;
      const maxZ = Math.max(seg.z0, seg.z1) - 40;
      if (z >= minZ && z <= maxZ && Math.abs(seg.x0 - x) < 120) {
        const t = (z - seg.z0) / (seg.z1 - seg.z0);
        return { s: seg.sStart + seg.length * t };
      }
    } else if (dirAxis === 'h' && Math.abs(seg.tz) < 0.08) {
      // Nearly E-W straight track segment -> intersects vertical road at x
      const minX = Math.min(seg.x0, seg.x1) + 40;
      const maxX = Math.max(seg.x0, seg.x1) - 40;
      if (x >= minX && x <= maxX && Math.abs(seg.z0 - z) < 120) {
        const t = (x - seg.x0) / (seg.x1 - seg.x0);
        return { s: seg.sStart + seg.length * t };
      }
    }
  }
  return null;
}

/**
 * Generates every surface Road-Rail Level Crossing automatically by intersecting
 * straight surface legs with E-W & N-S arterials, skipping flyovers & elevated MRTS spans.
 */
function buildLevelCrossings(): RailLevelCrossingSpec[] {
  const crossings: RailLevelCrossingSpec[] = [];

  // 1. Double-track Egmore corridor (`x=9066 & 9140`) intersecting E-W arterials
  for (const ew of RAIL_EW_ARTERIAL_ROADS) {
    const eastHit = isSegmentSurfaceStraightNear('east_express', 9140, ew.z, 'v');
    const westHit = isSegmentSurfaceStraightNear('west_suburban', 9066, ew.z, 'v');
    if (!eastHit || !westHit) continue;
    const flyElev = getElevatedDeckHeight(9140, ew.z);
    if (flyElev !== null && flyElev > 70) continue;
    if (getNetworkRailElevation(9140, ew.z) > 48) continue;
    crossings.push({
      id: `xing_egmore_${ew.z}`,
      x: 9103,
      z: ew.z,
      roadOrientation: 'h',
      roadName: ew.name,
      loopIds: ['east_express', 'west_suburban'],
      stopSs: [
        { loopId: 'east_express', s: eastHit.s },
        { loopId: 'west_suburban', s: westHit.s },
      ],
      gateSpanHalfWidth: 102,
      gateSideOffset: 108,
    });
  }

  // 2. East Coastal line (`x=15820`) intersecting E-W arterials (skips Marina MRTS where elevation > 48!)
  for (const ew of RAIL_EW_ARTERIAL_ROADS) {
    const hit = isSegmentSurfaceStraightNear('east_express', 15820, ew.z, 'v');
    if (!hit) continue;
    const flyElev = getElevatedDeckHeight(15820, ew.z);
    if (flyElev !== null && flyElev > 70) continue;
    if (getNetworkRailElevation(15820, ew.z) > 44) continue;
    crossings.push({
      id: `xing_east_${ew.z}`,
      x: 15820,
      z: ew.z,
      roadOrientation: 'h',
      roadName: ew.name,
      loopIds: ['east_express'],
      stopSs: [{ loopId: 'east_express', s: hit.s }],
      gateSpanHalfWidth: 66,
      gateSideOffset: 108,
    });
  }

  // 3. West Suburban line (`x=2300`) intersecting E-W arterials
  for (const ew of RAIL_EW_ARTERIAL_ROADS) {
    const hit = isSegmentSurfaceStraightNear('west_suburban', 2300, ew.z, 'v');
    if (!hit) continue;
    const flyElev = getElevatedDeckHeight(2300, ew.z);
    if (flyElev !== null && flyElev > 70) continue;
    if (getNetworkRailElevation(2300, ew.z) > 44) continue;
    crossings.push({
      id: `xing_west_${ew.z}`,
      x: 2300,
      z: ew.z,
      roadOrientation: 'h',
      roadName: ew.name,
      loopIds: ['west_suburban'],
      stopSs: [{ loopId: 'west_suburban', s: hit.s }],
      gateSpanHalfWidth: 66,
      gateSideOffset: 108,
    });
  }

  // 4. North (`z=1720`), Mylapore (`z=13520`), & Guindy (`z=15640`) trunks intersecting N-S arterials
  const ewTrunks: Array<{ name: string; z: number; loopId: RailLoopId }> = [
    { name: 'north_e', z: 1720, loopId: 'east_express' },
    { name: 'north_w', z: 1720, loopId: 'west_suburban' },
    { name: 'south_e', z: 13520, loopId: 'east_express' },
    { name: 'guindy_w', z: 15640, loopId: 'west_suburban' },
  ];
  for (const ns of RAIL_NS_ARTERIAL_ROADS) {
    for (const trunk of ewTrunks) {
      const hit = isSegmentSurfaceStraightNear(trunk.loopId, ns.x, trunk.z, 'h');
      if (!hit) continue;
      const flyElev = getElevatedDeckHeight(ns.x, trunk.z);
      if (flyElev !== null && flyElev > 70) continue;
      if (getNetworkRailElevation(ns.x, trunk.z) > 44) continue;
      crossings.push({
        id: `xing_${trunk.name}_${ns.x}`,
        x: ns.x,
        z: trunk.z,
        roadOrientation: 'v',
        roadName: ns.name,
        loopIds: [trunk.loopId],
        stopSs: [{ loopId: trunk.loopId, s: hit.s }],
        gateSpanHalfWidth: 66,
        gateSideOffset: 108,
      });
    }
  }

  return crossings;
}

export const RAIL_LEVEL_CROSSINGS: readonly RailLevelCrossingSpec[] = buildLevelCrossings();

/**
 * Generates evenly spaced track sample points around a rail loop for `.glb` segment instancing.
 */
export function buildLoopTrackPlacements(loopId: RailLoopId, segmentStepWu = 392): RailSamplePoint[] {
  const len = RAIL_LOOPS[loopId].totalLength;
  const count = Math.max(8, Math.round(len / segmentStepWu));
  const step = len / count;
  const pts: RailSamplePoint[] = [];
  for (let i = 0; i < count; i++) {
    pts.push(sampleRailLoopAtDistance(loopId, (i + 0.5) * step));
  }
  return pts;
}

export interface OsmRailNetworkData {
  readonly tracks: readonly OsmRailTrack[];
  readonly stations: readonly OsmRailStation[];
  readonly levelCrossings: readonly OsmLevelCrossing[];
  readonly routeSummary: ReturnType<typeof summarizeOsmRailRoutes>;
}

/**
 * Loads real OpenStreetMap Chennai railway corridors (`rail.bin`) and road intersections
 * (`roads.bin`) to derive Beach-Tambaram, Central-Arakkonam, MRTS, and suburban routes,
 * station dwell points, and real `rail ∩ road` level crossings (skipping elevated MRTS).
 * Falls back cleanly to `null` if geodata binaries are unavailable offline.
 */
export async function loadOsmRailNetwork(baseUrl = './geo'): Promise<OsmRailNetworkData | null> {
  const [railRaw, roadsRaw] = await Promise.all([
    fetchMng1Layer(`${baseUrl}/rail.bin`),
    fetchMng1Layer(`${baseUrl}/roads.bin`),
  ]);
  if (!railRaw) return null;
  const { tracks, stations } = decodeRailLayer(railRaw);
  const roads = roadsRaw ? decodeRoadsLayer(roadsRaw) : [];
  const levelCrossings = roads.length > 0 ? computeOsmLevelCrossings(tracks, roads) : [];
  return {
    tracks,
    stations,
    levelCrossings,
    routeSummary: summarizeOsmRailRoutes(tracks, stations),
  };
}
