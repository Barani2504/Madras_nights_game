import type { OsmRoadClass, OsmRoadPolyline } from './chennaiGeoLoader';
import { CHENNAI_ZONES, type ChennaiZoneId, type ChennaiZoneSpec } from './chennaiRegions';
import { CHENNAI_STOREFRONT_NAMES, type BuildingArchetypeId } from './chennaiBuildings';
import { frontSetbackMeters, maxBuildingHeightMeters, type GamePeriod } from './tncdbrRules';

/**
 * urbanMorphology.ts — Chennai Road Character Classification & O(1) RoadSpatialHash
 *
 * Cell size: `81 wu` (~60 m at 1.35 macro wu/m) for fast 3×3 neighborhood lookups
 * powering street-facing building orientation, TNCDBR height caps, and storefront placement.
 */

export type ChennaiRoadClass =
  | 'ARTERIAL_CORRIDOR'
  | 'BUS_ROUTE_ROAD'
  | 'COLLECTOR'
  | 'RESIDENTIAL_STREET'
  | 'LANE'
  | 'SERVICE_ALLEY'
  | 'PEDESTRIAN_ONLY';

export type RoadSurfaceType = 'asphalt' | 'concrete' | 'cobble' | 'unpaved';

export interface RoadCharacter {
  readonly roadClass: ChennaiRoadClass;
  readonly widthMeters: number;
  readonly lanes: number;
  readonly hasMedian: boolean;
  readonly hasSidewalk: boolean;
  readonly isOneway: boolean;
  readonly surface: RoadSurfaceType;
  readonly slumAdjacent: boolean;
  readonly zoneId: ChennaiZoneId;
  readonly builtUpDensity: number;
}

export interface RoadSpatialHashEntry {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  readonly widthM: number;
  readonly roadClass: OsmRoadClass;
  readonly chennaiClass: ChennaiRoadClass;
  readonly name: string;
  readonly tangentYaw: number;
  readonly surface: RoadSurfaceType;
  readonly zoneId: ChennaiZoneId;
}

export interface RoadHashMatch extends RoadSpatialHashEntry {
  readonly distSq: number;
  readonly closestX: number;
  readonly closestZ: number;
}

export const ROAD_HASH_CELL_SIZE_WU = 81;

const CORRIDOR_RX =
  /\bORR\b|Outer Ring|Chennai Bypass|\bOMR\b|Rajiv Gandhi|Old Mahabalipuram|\bGST\b|Grand Southern Trunk|\bGWT\b|Poonamallee High|\bGNT\b|Grand Northern Trunk|\bECR\b|East Coast Road|SH-?55|Mount.{0,5}Poonamallee|NH-?\s?(4|5|16|32|45|48|205)|Anna Salai|Mount Road|Jawaharlal Nehru|Inner Ring/i;

export function classifyChennaiRoadClass(
  name: string,
  osmClass: OsmRoadClass,
  widthMeters: number
): ChennaiRoadClass {
  if (osmClass === 'pedestrian') return 'PEDESTRIAN_ONLY';
  if (CORRIDOR_RX.test(name) || widthMeters >= 24) return 'ARTERIAL_CORRIDOR';
  if (osmClass === 'arterial' || (osmClass === 'collector' && widthMeters >= 12)) return 'BUS_ROUTE_ROAD';
  if (osmClass === 'collector') return 'COLLECTOR';
  if (widthMeters >= 7.5) return 'RESIDENTIAL_STREET';
  if (widthMeters >= 5.0) return 'LANE';
  return 'SERVICE_ALLEY';
}

export function computeRoadCharacter(params: {
  name: string;
  osmClass: OsmRoadClass;
  widthMeters: number;
  isOneway: boolean;
  zoneId: ChennaiZoneId;
}): RoadCharacter {
  const zone = CHENNAI_ZONES[params.zoneId] ?? CHENNAI_ZONES[7];
  const roadClass = classifyChennaiRoadClass(params.name, params.osmClass, params.widthMeters);
  const lanes =
    roadClass === 'ARTERIAL_CORRIDOR'
      ? Math.max(4, Math.min(8, Math.round(params.widthMeters / 3.8)))
      : roadClass === 'BUS_ROUTE_ROAD'
        ? Math.max(2, Math.round(params.widthMeters / 3.6))
        : roadClass === 'COLLECTOR'
          ? 2
          : roadClass === 'RESIDENTIAL_STREET'
            ? 2
            : 1;
  const surface: RoadSurfaceType =
    roadClass === 'SERVICE_ALLEY'
      ? 'concrete'
      : roadClass === 'PEDESTRIAN_ONLY'
        ? 'cobble'
        : params.zoneId === 1 && roadClass === 'LANE'
          ? 'concrete'
          : 'asphalt';
  return {
    roadClass,
    widthMeters: params.widthMeters,
    lanes,
    hasMedian: roadClass === 'ARTERIAL_CORRIDOR' || params.widthMeters >= 18,
    hasSidewalk:
      roadClass === 'ARTERIAL_CORRIDOR' ||
      roadClass === 'BUS_ROUTE_ROAD' ||
      (roadClass === 'COLLECTOR' && zone.morphology.hasSidewalk),
    isOneway: params.isOneway,
    surface,
    slumAdjacent: roadClass === 'LANE' || roadClass === 'SERVICE_ALLEY' ? zone.morphology.slumProbability >= 0.14 : false,
    zoneId: params.zoneId,
    builtUpDensity: zone.morphology.builtUpDensity,
  };
}

/** O(1) spatial hash indexing Chennai road segments by 81 wu cells. */
export class RoadSpatialHash {
  public readonly cellSizeWu: number;
  private readonly cells = new Map<string, RoadSpatialHashEntry[]>();

  constructor(cellSizeWu = ROAD_HASH_CELL_SIZE_WU) {
    this.cellSizeWu = Math.max(16, cellSizeWu);
  }

  public insert(entry: RoadSpatialHashEntry): void {
    const pad = Math.max(2, entry.widthM * 0.5 * 1.35);
    const minCx = Math.floor((Math.min(entry.ax, entry.bx) - pad) / this.cellSizeWu);
    const maxCx = Math.floor((Math.max(entry.ax, entry.bx) + pad) / this.cellSizeWu);
    const minCz = Math.floor((Math.min(entry.az, entry.bz) - pad) / this.cellSizeWu);
    const maxCz = Math.floor((Math.max(entry.az, entry.bz) + pad) / this.cellSizeWu);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cz = minCz; cz <= maxCz; cz++) {
        const key = `${cx},${cz}`;
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(entry);
      }
    }
  }

  public findNearest(x: number, z: number, maxRadiusWu = 120): RoadHashMatch | null {
    const cellR = Math.max(1, Math.min(4, Math.ceil(maxRadiusWu / this.cellSizeWu)));
    const gx0 = Math.floor(x / this.cellSizeWu);
    const gz0 = Math.floor(z / this.cellSizeWu);
    let bestDistSq = maxRadiusWu * maxRadiusWu;
    let best: RoadHashMatch | null = null;
    for (let ox = -cellR; ox <= cellR; ox++) {
      for (let oz = -cellR; oz <= cellR; oz++) {
        const bucket = this.cells.get(`${gx0 + ox},${gz0 + oz}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const e = bucket[i];
          const dx = e.bx - e.ax;
          const dz = e.bz - e.az;
          const lenSq = dx * dx + dz * dz;
          const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((x - e.ax) * dx + (z - e.az) * dz) / lenSq)) : 0;
          const px = e.ax + dx * t;
          const pz = e.az + dz * t;
          const dSq = (x - px) * (x - px) + (z - pz) * (z - pz);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = { ...e, distSq: dSq, closestX: px, closestZ: pz };
          }
        }
      }
    }
    return best;
  }

  public get cellCount(): number {
    return this.cells.size;
  }
}

export interface SynthesizedStreetBuilding {
  readonly cx: number;
  readonly cz: number;
  readonly w: number; // frontage width along road (wu)
  readonly d: number; // depth perpendicular to road (wu)
  readonly heightM: number;
  readonly heightWu: number;
  readonly floors: number;
  readonly yawRad: number; // facing the road normal
  readonly side: -1 | 1;
  readonly archetype: BuildingArchetypeId;
  readonly hasCompoundWall: false;
  readonly hasSignboard: true;
  readonly storefrontIndex: number;
  readonly storefrontName: string;
  readonly zoneId: ChennaiZoneId;
  readonly roadName: string;
}

function hashDet(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Synthesizes contiguous party-wall shophouse street walls along both sides of roads
 * in Zones Z0 (Central Commercial), Z1 (Old City / Bazaar), and Z3 (Transit Core).
 * Never duplicates over real OSM buildings (via `hasExistingBuilding`).
 */
export function synthesizeStreetWall(
  roadPolyline: Pick<OsmRoadPolyline, 'points' | 'pointCount' | 'name' | 'widthMeters'>,
  roadChar: RoadCharacter,
  zoneProfile: ChennaiZoneSpec,
  opts?: {
    wuPerMeter?: number;
    hasExistingBuilding?: (x: number, z: number, radiusWu: number) => boolean;
    maxCount?: number;
  }
): SynthesizedStreetBuilding[] {
  if (zoneProfile.id !== 0 && zoneProfile.id !== 1 && zoneProfile.id !== 3) {
    return [];
  }
  if (roadChar.roadClass === 'PEDESTRIAN_ONLY' || roadChar.roadClass === 'SERVICE_ALLEY') {
    return [];
  }
  const wuPerM = opts?.wuPerMeter ?? 1.35;
  const maxCount = opts?.maxCount ?? 260;
  const out: SynthesizedStreetBuilding[] = [];
  const isArterial =
    roadChar.roadClass === 'ARTERIAL_CORRIDOR' ||
    /anna salai|mount road/i.test(roadPolyline.name);
  const setbackM = frontSetbackMeters(roadChar.widthMeters);
  const halfRoadM = Math.max(3.5, roadChar.widthMeters * 0.5);

  let seed = roadPolyline.points[0] * 0.13 + roadPolyline.points[1] * 0.29;
  for (let i = 0; i < roadPolyline.pointCount - 1 && out.length < maxCount; i++) {
    const ax = roadPolyline.points[i * 2];
    const az = roadPolyline.points[i * 2 + 1];
    const bx = roadPolyline.points[(i + 1) * 2];
    const bz = roadPolyline.points[(i + 1) * 2 + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const segLenWu = Math.hypot(dx, dz);
    const segLenM = segLenWu / wuPerM;
    if (segLenM < 6.5) continue;

    const tx = dx / segLenWu;
    const tz = dz / segLenWu;
    const nx = -tz;
    const nz = tx;

    for (const side of [-1, 1] as const) {
      let cursorM = 0;
      while (cursorM < segLenM - 3.0 && out.length < maxCount) {
        seed += 1.37;
        const r = hashDet(seed);
        // Party-wall contiguous frontage 6..12 m with zero gaps
        const frontageM = 6.5 + r * 5.0;
        const actualFrontM = Math.min(frontageM, segLenM - cursorM);
        if (actualFrontM < 5.5) break;
        const depthM = 10.0 + hashDet(seed * 1.9) * 6.0;
        const midM = cursorM + actualFrontM * 0.5;
        const distFromCenterWu = (halfRoadM + setbackM + depthM * 0.5) * wuPerM;
        const cx = ax + tx * (midM * wuPerM) + nx * side * distFromCenterWu;
        const cz = az + tz * (midM * wuPerM) + nz * side * distFromCenterWu;

        if (opts?.hasExistingBuilding && opts.hasExistingBuilding(cx, cz, 4.0 * wuPerM)) {
          cursorM += actualFrontM;
          continue;
        }

        const r2 = hashDet(seed * 2.71);
        const floors = isArterial
          ? 4 + Math.floor(r2 * 5) // G+3 to G+7 (15–30 m)
          : 2 + Math.floor(r2 * 3); // G+1 to G+3 (7–15 m)
        const heightM = isArterial
          ? Math.max(15, Math.min(30, floors * 3.5))
          : Math.max(7, Math.min(15, floors * 3.4));
        const archetype: BuildingArchetypeId =
          isArterial && r2 > 0.88
            ? 'cinema_marquee_hall'
            : isArterial && floors >= 6
              ? 'concrete_apartment_block'
              : 'shophouse_george_town';
        const storefrontIndex = Math.floor(hashDet(seed * 4.13) * CHENNAI_STOREFRONT_NAMES.length);
        // Yaw points local +Z toward road normal (-side * n)
        const yawRad = Math.atan2(-nx * side, -nz * side);

        out.push({
          cx,
          cz,
          w: actualFrontM * wuPerM,
          d: depthM * wuPerM,
          heightM,
          heightWu: heightM * wuPerM,
          floors,
          yawRad,
          side,
          archetype,
          hasCompoundWall: false,
          hasSignboard: true,
          storefrontIndex,
          storefrontName: CHENNAI_STOREFRONT_NAMES[storefrontIndex],
          zoneId: zoneProfile.id,
          roadName: roadPolyline.name || 'Chennai High Street',
        });

        cursorM += actualFrontM;
      }
    }
  }
  return out;
}

export interface SynthesizedResidentialPlot {
  readonly cx: number;
  readonly cz: number;
  readonly w: number; // plot frontage along road (wu)
  readonly d: number; // plot depth (wu)
  readonly houseW: number;
  readonly houseD: number;
  readonly heightM: number;
  readonly heightWu: number;
  readonly floors: number;
  readonly yawRad: number;
  readonly side: -1 | 1;
  readonly archetype: BuildingArchetypeId;
  readonly isCornerShop: boolean;
  readonly setbackM: number;
  readonly compoundWall: {
    readonly frontX: number;
    readonly frontZ: number;
    readonly heightM: number; // 1.8 m
    readonly gateWidthM: number; // 2.8 m gap
  };
  readonly treePos: { readonly x: number; readonly y: 0; readonly z: number };
  readonly treeType: ChennaiZoneSpec['morphology']['treeType'];
  readonly parkedVehicle: 'two_wheeler' | 'car';
  readonly zoneId: ChennaiZoneId;
  readonly roadName: string;
}

/**
 * Synthesizes realistic Chennai residential plot rows for Zones Z4 (Anna Nagar/Kilpauk/Perambur),
 * Z5 (Saidapet/Guindy/Velachery/Adyar), and Z2 (Mylapore residential lanes).
 * Each plot includes a G/G+1 house (or G+3..G+5 apartment on main collectors), 1.8 m compound
 * wall with gate gap, parked vehicle marker, and 1 tree grounded strictly at `y = 0`.
 */
export function synthesizeResidentialPlots(
  roadPolyline: Pick<OsmRoadPolyline, 'points' | 'pointCount' | 'name' | 'widthMeters'>,
  roadChar: RoadCharacter,
  zoneProfile: ChennaiZoneSpec,
  opts?: {
    wuPerMeter?: number;
    period?: GamePeriod;
    hasExistingBuilding?: (x: number, z: number, radiusWu: number) => boolean;
    maxCount?: number;
  }
): SynthesizedResidentialPlot[] {
  if (zoneProfile.id !== 2 && zoneProfile.id !== 4 && zoneProfile.id !== 5) {
    return [];
  }
  if (
    roadChar.roadClass !== 'RESIDENTIAL_STREET' &&
    roadChar.roadClass !== 'COLLECTOR' &&
    roadChar.roadClass !== 'BUS_ROUTE_ROAD'
  ) {
    return [];
  }
  const wuPerM = opts?.wuPerMeter ?? 1.35;
  const period: GamePeriod = opts?.period ?? '1987';
  const maxCount = opts?.maxCount ?? 200;
  const isMainCollector = roadChar.roadClass === 'COLLECTOR' || roadChar.roadClass === 'BUS_ROUTE_ROAD';
  const setbackM = Math.max(1.5, frontSetbackMeters(roadChar.widthMeters));
  const tncdbrCapM = maxBuildingHeightMeters(roadChar.widthMeters, period);
  const halfRoadM = Math.max(3.5, roadChar.widthMeters * 0.5);

  const out: SynthesizedResidentialPlot[] = [];
  let seed = roadPolyline.points[0] * 0.19 + roadPolyline.points[1] * 0.31;

  for (let i = 0; i < roadPolyline.pointCount - 1 && out.length < maxCount; i++) {
    const ax = roadPolyline.points[i * 2];
    const az = roadPolyline.points[i * 2 + 1];
    const bx = roadPolyline.points[(i + 1) * 2];
    const bz = roadPolyline.points[(i + 1) * 2 + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const segLenWu = Math.hypot(dx, dz);
    const segLenM = segLenWu / wuPerM;
    if (segLenM < 8.0) continue;

    const tx = dx / segLenWu;
    const tz = dz / segLenWu;
    const nx = -tz;
    const nz = tx;

    for (const side of [-1, 1] as const) {
      let cursorM = 0;
      let plotIdx = 0;
      while (cursorM < segLenM - 4.0 && out.length < maxCount) {
        seed += 1.73;
        const frontageM = 7.0 + hashDet(seed) * 3.0; // 7..10 m plot frontage
        const actualFrontM = Math.min(frontageM, segLenM - cursorM);
        if (actualFrontM < 6.5) break;
        const depthM = 14.0 + hashDet(seed * 1.4) * 6.0; // 14..20 m plot depth
        const midM = cursorM + actualFrontM * 0.5;
        const frontDistWu = (halfRoadM + 0.6) * wuPerM;
        const cx = ax + tx * (midM * wuPerM) + nx * side * (frontDistWu + depthM * 0.5 * wuPerM);
        const cz = az + tz * (midM * wuPerM) + nz * side * (frontDistWu + depthM * 0.5 * wuPerM);

        if (opts?.hasExistingBuilding && opts.hasExistingBuilding(cx, cz, 4.0 * wuPerM)) {
          cursorM += actualFrontM;
          plotIdx++;
          continue;
        }

        const r2 = hashDet(seed * 2.31);
        const isCornerShop = plotIdx === 0 && r2 > 0.88; // occasional corner tea shop / bakery
        const isApt = !isCornerShop && isMainCollector && r2 > 0.45;
        const rawFloors = isApt ? 4 + Math.floor(r2 * 2) : isCornerShop ? 1 : 1 + Math.floor(r2 * 2); // G / G+1 or G+3..G+4
        const rawH = rawFloors * 3.2;
        const heightM = Math.min(tncdbrCapM, Math.max(3.4, rawH));
        const floors = Math.max(1, Math.min(rawFloors, Math.floor(heightM / 3.0)));
        const archetype: BuildingArchetypeId = isCornerShop
          ? 'shophouse_george_town'
          : isApt
            ? 'concrete_apartment_block'
            : 'madras_terrace_house';
        const yawRad = Math.atan2(-nx * side, -nz * side);
        const frontX = ax + tx * (midM * wuPerM) + nx * side * frontDistWu;
        const frontZ = az + tz * (midM * wuPerM) + nz * side * frontDistWu;
        const treeX = frontX + tx * (actualFrontM * 0.34 * wuPerM) + nx * side * (0.9 * wuPerM);
        const treeZ = frontZ + tz * (actualFrontM * 0.34 * wuPerM) + nz * side * (0.9 * wuPerM);

        out.push({
          cx,
          cz,
          w: actualFrontM * wuPerM,
          d: depthM * wuPerM,
          houseW: Math.max(4.5 * wuPerM, (actualFrontM - 1.4) * wuPerM),
          houseD: Math.max(6.5 * wuPerM, (depthM - setbackM - 2.0) * wuPerM),
          heightM,
          heightWu: heightM * wuPerM,
          floors,
          yawRad,
          side,
          archetype,
          isCornerShop,
          setbackM,
          compoundWall: {
            frontX,
            frontZ,
            heightM: 1.8,
            gateWidthM: 2.8,
          },
          treePos: { x: treeX, y: 0, z: treeZ },
          treeType: zoneProfile.morphology.treeType,
          parkedVehicle: r2 > 0.55 ? 'car' : 'two_wheeler',
          zoneId: zoneProfile.id,
          roadName: roadPolyline.name || 'Chennai Residential Street',
        });

        cursorM += actualFrontM;
        plotIdx++;
      }
    }
  }
  return out;
}
