import type { OsmRoadClass } from './chennaiGeoLoader';
import { CHENNAI_ZONES, type ChennaiZoneId } from './chennaiRegions';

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
