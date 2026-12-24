import type { OsmRoadClass, OsmRoadPolyline, RoadWidthProvenance } from './chennaiGeoLoader';
import { CHENNAI_ZONES, type ChennaiZoneId, type ChennaiZoneSpec } from './chennaiRegions';
import { CHENNAI_STOREFRONT_NAMES, type BuildingArchetypeId } from './chennaiBuildings';
import { frontSetbackMeters, maxBuildingHeightMeters, type GamePeriod } from './tncdbrRules';
import { STREET_REFERENCES } from './units';
import { worldToLatLon } from './worldCoords';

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

export interface RoadCrossSectionSpec {
  readonly roadClass: ChennaiRoadClass;
  readonly widthSource: RoadWidthProvenance;
  readonly totalWidthM: number;
  readonly carriagewayWidthM: number;
  readonly lanes: number;
  readonly laneWidthM: number;
  readonly medianWidthM: number;
  readonly kerbHeightM: number;
  readonly footpathWidthM: number;
  readonly hasStormDrain: boolean;
  readonly drainWidthM: number;
}

/**
 * Classifies whether a road's width came from explicit OSM tags, a named open-data
 * corridor specification (GCC/CMDA/NH), or a highway class fallback default.
 */
export function inferRoadWidthProvenance(
  road: Pick<OsmRoadPolyline, 'name' | 'widthMeters' | 'roadClass' | 'widthSource'>
): RoadWidthProvenance {
  if (road.widthSource) return road.widthSource;
  if (CORRIDOR_RX.test(road.name || '')) return 'measured_from_open_data';
  const defaultWidths: Record<OsmRoadClass, number> = {
    arterial: 20.0,
    collector: 13.0,
    local: 7.0,
    pedestrian: 2.5,
  };
  const fallback = defaultWidths[road.roadClass];
  return Math.abs(road.widthMeters - fallback) > 0.05 ? 'tagged' : 'default';
}

/**
 * Computes consistent physical cross-section dimensions (carriageway, lanes, median,
 * kerb, footpath, storm drain) anchored to `units.ts` STREET_REFERENCES.
 */
export function buildRoadCrossSectionSpec(
  roadChar: RoadCharacter,
  widthSource: RoadWidthProvenance = 'default'
): RoadCrossSectionSpec {
  const totalWidthM = Math.max(2.5, roadChar.widthMeters);
  const kerbHeightM = roadChar.hasSidewalk ? STREET_REFERENCES.kerbHeightM.value : 0;
  const medianWidthM = roadChar.hasMedian ? (totalWidthM >= 30 ? 1.8 : 1.2) : 0;
  const hasStormDrain =
    roadChar.roadClass === 'BUS_ROUTE_ROAD' ||
    roadChar.roadClass === 'COLLECTOR' ||
    roadChar.roadClass === 'RESIDENTIAL_STREET';
  const drainWidthM = hasStormDrain ? 0.45 : 0;
  let footpathWidthM = 0;
  if (roadChar.hasSidewalk) {
    footpathWidthM =
      roadChar.roadClass === 'ARTERIAL_CORRIDOR'
        ? Math.max(STREET_REFERENCES.minFootpathWidthM.value, 2.5)
        : roadChar.roadClass === 'BUS_ROUTE_ROAD'
          ? STREET_REFERENCES.minFootpathWidthM.value
          : 1.2;
    // Clamp footpath so carriageway keeps at least one 3.0 m lane per side/total
    const maxFootpath = Math.max(0, (totalWidthM - medianWidthM - 2 * drainWidthM - 3.5) * 0.5);
    footpathWidthM = Math.min(footpathWidthM, maxFootpath);
  }
  const carriagewayWidthM = Math.max(
    roadChar.roadClass === 'PEDESTRIAN_ONLY' ? 2.0 : 3.0,
    totalWidthM - medianWidthM - footpathWidthM * 2 - drainWidthM * 2
  );
  const rawLaneW = carriagewayWidthM / Math.max(1, roadChar.lanes);
  const laneWidthM =
    roadChar.roadClass === 'PEDESTRIAN_ONLY'
      ? carriagewayWidthM
      : Math.max(
          STREET_REFERENCES.trafficLaneMinM.value,
          Math.min(STREET_REFERENCES.trafficLaneMaxM.value, rawLaneW)
        );

  return {
    roadClass: roadChar.roadClass,
    widthSource,
    totalWidthM,
    carriagewayWidthM,
    lanes: roadChar.lanes,
    laneWidthM,
    medianWidthM,
    kerbHeightM,
    footpathWidthM,
    hasStormDrain,
    drainWidthM,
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
  readonly source: 'generated';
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
          source: 'generated',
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
  readonly source: 'generated';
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
          source: 'generated',
        });

        cursorM += actualFrontM;
        plotIdx++;
      }
    }
  }
  return out;
}

/**
 * Canonical single-source-of-truth half-width (world units) for any Chennai OSM road.
 * Guarantees carriageways, curbs, sidewalks, lane dividers, storm drains, street lamps,
 * and road-overlap collision checks all align to the exact same edge per road.
 *
 * Dual-carriageway oneway arterial halves (89% of arterials in OSM `roads.bin`) use a
 * realistic single-direction carriageway factor so paired polylines never inflate into
 * each other or paint medians across active lanes.
 */
export function getRoadHalfWidthWu(
  r: { roadClass: OsmRoadClass; widthMeters: number; oneway?: boolean },
  wuPerM = 1.35
): number {
  const w = Math.max(2, Number.isFinite(r.widthMeters) ? r.widthMeters : 8);
  switch (r.roadClass) {
    case 'arterial':
      return (r.oneway ? Math.max(w * 0.36, 5.2) : Math.max(w * 0.5, 9.0)) * wuPerM;
    case 'collector':
      return (r.oneway ? Math.max(w * 0.4, 4.2) : Math.max(w * 0.5, 6.0)) * wuPerM;
    case 'pedestrian':
      return Math.max(w * 0.5, 1.5) * wuPerM;
    default:
      // local street vs narrow lane
      return (w < 6.0 ? Math.max(w * 0.48, 2.4) : Math.max(w * 0.48, 3.8)) * wuPerM;
  }
}

/**
 * Returns true when a point lies east of Kamarajar Salai on the open Marina Beach sand strip
 * so procedural city infill never covers the beach promenade or surf zone.
 */
export function isOnMarinaBeachSand(x: number, z: number, wuPerM = 1.35): boolean {
  const { lat, lon } = worldToLatLon(x / wuPerM, z / wuPerM);
  return lat >= 13.025 && lat <= 13.072 && lon >= 80.2785;
}

export interface CityInfillBuilding {
  readonly cx: number;
  readonly cz: number;
  readonly w: number;
  readonly d: number;
  readonly heightM: number;
  readonly heightWu: number;
  readonly heightWu1987: number;
  readonly heightWu2026: number;
  readonly floors: number;
  readonly yawRad: number;
  readonly archetype: BuildingArchetypeId;
  readonly zoneId: ChennaiZoneId;
  readonly roadClass: OsmRoadClass;
  readonly storefrontIndex: number;
  readonly storefrontName: string | null;
  readonly source: 'generated';
}

const DEFAULT_INFILL_QUOTAS: Record<ChennaiZoneId, number> = {
  0: 700,  // Central Commercial (already 6,473 OSM + street walls)
  1: 500,  // Old City / Bazaar (already 10,660 OSM + street walls)
  2: 650,  // Coastal / Heritage (keep beach open, fill Mylapore/Triplicane gaps)
  3: 650,  // Transit Core (fill Chintadripet/Vepery/Egmore gaps)
  4: 2600, // Planned Residential (Anna Nagar/Kilpauk/Perambur — only 1,181 OSM!)
  5: 2200, // South-West Mixed (Saidapet/Guindy/Velachery/Adyar — 4,333 OSM across 52.8 km²)
  6: 2400, // OMR IT Corridor (Perungudi/Thoraipakkam/Sholinganallur — 5,184 OSM across 140.5 km²)
  7: 2500, // ORR / Fringe / Airport / Ambattur (only 722 OSM across outer wards!)
};

/**
 * Deterministic all-sector urban block infill covering every zone Z0..Z7 along real OSM
 * road edges. Runs fast in O(roads) and feeds directly into the existing facade-atlas
 * InstancedMesh buckets (zero extra draw calls).
 */
export function synthesizeAllSectorInfill(
  roads: readonly Pick<OsmRoadPolyline, 'points' | 'pointCount' | 'name' | 'widthMeters' | 'roadClass' | 'oneway' | 'zoneId'>[],
  opts?: {
    wuPerMeter?: number;
    period?: GamePeriod;
    zoneQuotas?: Partial<Record<ChennaiZoneId, number>>;
    getZoneId?: (x: number, z: number) => ChennaiZoneId;
    hasExistingBuilding?: (x: number, z: number, radiusWu: number) => boolean;
    isBlocked?: (x: number, z: number, radiusWu: number) => boolean;
  }
): CityInfillBuilding[] {
  const wuPerM = opts?.wuPerMeter ?? 1.35;
  const period: GamePeriod = opts?.period ?? '1987';
  const quotas: Record<ChennaiZoneId, number> = {
    ...DEFAULT_INFILL_QUOTAS,
    ...(opts?.zoneQuotas ?? {}),
  };
  const addedByZone = new Int32Array(8);
  const out: CityInfillBuilding[] = [];
  // Lightweight spatial hash prevents two infill buildings from nearby roads from stacking
  const cellSize = 64 * wuPerM;
  const placedGrid = new Map<string, Array<{ x: number; z: number; r: number }>>();
  const hasPlacedNear = (px: number, pz: number, pr: number): boolean => {
    const gx0 = Math.floor(px / cellSize);
    const gz0 = Math.floor(pz / cellSize);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = placedGrid.get(`${gx0 + ox},${gz0 + oz}`);
        if (!list) continue;
        for (let k = 0; k < list.length; k++) {
          const item = list[k];
          const minDist = pr + item.r;
          const dx = px - item.x;
          const dz = pz - item.z;
          if (dx * dx + dz * dz < minDist * minDist) return true;
        }
      }
    }
    return false;
  };
  const recordPlaced = (px: number, pz: number, pr: number): void => {
    const key = `${Math.floor(px / cellSize)},${Math.floor(pz / cellSize)}`;
    let list = placedGrid.get(key);
    if (!list) {
      list = [];
      placedGrid.set(key, list);
    }
    list.push({ x: px, z: pz, r: pr });
  };

  // Two-pass road selection: arterial & collector corridors first so main avenues always look built up,
  // then residential/local streets to fill interior blocks across every sector.
  const passes: Array<Array<'arterial' | 'collector' | 'local'>> = [
    ['arterial', 'collector'],
    ['local'],
  ];

  for (let passIdx = 0; passIdx < passes.length; passIdx++) {
    const allowedClasses = passes[passIdx];
    const isMainPass = passIdx === 0;
    for (let ri = 0; ri < roads.length; ri++) {
      const rd = roads[ri];
      if (rd.pointCount < 2) continue;
      if (rd.roadClass !== allowedClasses[0] && rd.roadClass !== allowedClasses[1]) continue;
      const mx = rd.points[0];
      const mz = rd.points[1];
      const zId = (
        typeof rd.zoneId === 'number' && rd.zoneId >= 0 && rd.zoneId <= 7
          ? rd.zoneId
          : opts?.getZoneId
            ? opts.getZoneId(mx, mz)
            : 7
      ) as ChennaiZoneId;
      if (addedByZone[zId] >= quotas[zId]) continue;

      const hwWu = getRoadHalfWidthWu(rd, wuPerM);
      const setbackM = frontSetbackMeters(rd.widthMeters);
      const strideM = zId === 7 ? 32 : zId === 6 ? 26 : isMainPass ? 22 : 20;
      const perRoadCap = zId === 7 ? 18 : zId === 4 || zId === 5 || zId === 6 ? 16 : 12;
      let roadAdded = 0;

      const segStep = rd.pointCount > 8 ? 2 : 1;
      for (let si = 0; si < rd.pointCount - 1 && roadAdded < perRoadCap && addedByZone[zId] < quotas[zId]; si += segStep) {
        const ax = rd.points[si * 2];
        const az = rd.points[si * 2 + 1];
        const bx = rd.points[(si + 1) * 2];
        const bz = rd.points[(si + 1) * 2 + 1];
        const dx = bx - ax;
        const dz = bz - az;
        const segLenWu = Math.hypot(dx, dz);
        const segLenM = segLenWu / wuPerM;
        if (segLenM < 12) continue;

        const tx = dx / segLenWu;
        const tz = dz / segLenWu;
        const nx = -tz;
        const nz = tx;

        for (let cursorM = 8; cursorM < segLenM - 6 && roadAdded < perRoadCap && addedByZone[zId] < quotas[zId]; cursorM += strideM) {
          for (const side of [-1, 1] as const) {
            if (roadAdded >= perRoadCap || addedByZone[zId] >= quotas[zId]) break;
            const seed = ri * 17.31 + si * 5.73 + cursorM * 1.19 + (side === 1 ? 3.1 : 7.9);
            const r1 = hashDet(seed);
            const r2 = hashDet(seed * 2.13);
            const r3 = hashDet(seed * 3.47);

            const frontageM = zId === 6 ? 14 + r1 * 18 : zId === 7 ? 12 + r1 * 16 : 10 + r1 * 12;
            const depthM = zId === 6 ? 14 + r2 * 14 : zId === 7 ? 12 + r2 * 12 : 10 + r2 * 10;
            const distFromCenterWu = hwWu + (setbackM + depthM * 0.5 + 1.2) * wuPerM;
            const cx = ax + tx * (cursorM * wuPerM) + nx * side * distFromCenterWu;
            const cz = az + tz * (cursorM * wuPerM) + nz * side * distFromCenterWu;

            if (zId === 2 && isOnMarinaBeachSand(cx, cz, wuPerM)) continue;

            const clearanceWu = Math.max(frontageM, depthM) * 0.42 * wuPerM;
            if (hasPlacedNear(cx, cz, clearanceWu * 0.85)) continue;
            if (opts?.isBlocked && opts.isBlocked(cx, cz, Math.max(3.5, Math.min(7.5, clearanceWu * 0.4)))) continue;
            if (opts?.hasExistingBuilding && opts.hasExistingBuilding(cx, cz, clearanceWu)) continue;

            // Era-aware height & TNCDBR road-width cap
            const cap1987 = Math.min(54, maxBuildingHeightMeters(rd.widthMeters, '1987'));
            const cap2026 = maxBuildingHeightMeters(rd.widthMeters, '2026');
            let baseFloors: number;
            let archetype: BuildingArchetypeId;
            if (zId === 6) {
              // OMR IT Corridor: mid-rise concrete/apartments in 1987, tall glass IT towers in 2026
              baseFloors = period === '2026' && isMainPass ? 6 + Math.floor(r3 * 12) : 2 + Math.floor(r3 * 4);
              archetype = period === '2026' && r2 > 0.3 ? 'it_glass_tower' : isMainPass ? 'concrete_apartment_block' : 'madras_terrace_house';
            } else if (zId === 7) {
              // ORR / Fringe / Industrial Belt / Airport approaches
              baseFloors = isMainPass && r3 > 0.45 ? 2 + Math.floor(r3 * 4) : 1 + Math.floor(r3 * 3);
              archetype = r2 > 0.62 ? 'warehouse_godown' : isMainPass ? 'concrete_apartment_block' : 'madras_terrace_house';
            } else if (zId === 0 || zId === 1 || zId === 3) {
              baseFloors = isMainPass ? 3 + Math.floor(r3 * 4) : 2 + Math.floor(r3 * 3);
              archetype = r2 > 0.45 ? 'shophouse_george_town' : 'concrete_apartment_block';
            } else if (zId === 4) {
              // Planned Residential (Anna Nagar / Kilpauk / Perambur)
              baseFloors = isMainPass ? 3 + Math.floor(r3 * 3) : 1 + Math.floor(r3 * 3);
              archetype = isMainPass && r2 > 0.35 ? 'concrete_apartment_block' : r2 > 0.8 ? 'shophouse_george_town' : 'madras_terrace_house';
            } else if (zId === 5) {
              // South-West Mixed (Saidapet / Guindy / Velachery / Adyar)
              baseFloors = isMainPass ? 2 + Math.floor(r3 * 4) : 1 + Math.floor(r3 * 3);
              archetype = r2 > 0.78 ? 'warehouse_godown' : isMainPass && r2 > 0.35 ? 'concrete_apartment_block' : 'madras_terrace_house';
            } else {
              // Z2 Coastal / Heritage (Mylapore / Triplicane / Santhome)
              baseFloors = 1 + Math.floor(r3 * 3);
              archetype = r2 > 0.72 ? 'shophouse_george_town' : 'madras_terrace_house';
            }

            const rawH = Math.max(4.2, baseFloors * 3.3);
            const h1987M = Math.min(cap1987, rawH);
            const h2026M = Math.min(cap2026, zId === 6 && isMainPass ? Math.max(rawH, 18 + r3 * 36) : rawH);
            const heightM = period === '2026' ? h2026M : h1987M;
            const yawRad = Math.atan2(-nx * side, -nz * side);
            const isCommercial = archetype === 'shophouse_george_town';
            const sfIdx = isCommercial ? Math.floor(r3 * CHENNAI_STOREFRONT_NAMES.length) : -1;

            out.push({
              cx,
              cz,
              w: frontageM * wuPerM,
              d: depthM * wuPerM,
              heightM,
              heightWu: heightM * wuPerM,
              heightWu1987: h1987M * wuPerM,
              heightWu2026: h2026M * wuPerM,
              floors: Math.max(1, Math.round(heightM / 3.2)),
              yawRad,
              archetype,
              zoneId: zId,
              roadClass: rd.roadClass,
              storefrontIndex: sfIdx,
              storefrontName: sfIdx >= 0 ? CHENNAI_STOREFRONT_NAMES[sfIdx] : null,
              source: 'generated',
            });
            recordPlaced(cx, cz, clearanceWu * 0.85);
            addedByZone[zId]++;
            roadAdded++;
          }
        }
      }
    }
  }
  return out;
}
