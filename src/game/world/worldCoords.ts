import type { MarinaMapData } from '../mapLoader';

/**
 * worldCoords.ts — Stage 1 Expanded World Scale & Legacy Coordinate Migration
 *
 * Expands Marina Nights from the original 415 m × 308 m (5,600 × 4,160 wu) block
 * into a 1,536 m × 1,536 m (20,736 × 20,736 wu @ 13.5 wu/m = 2.36 km², ~1.68 km² land)
 * open-world Madras coastal city divided into a 6 × 6 grid of 256 m (3,456 wu) streaming chunks.
 *
 * All hand-authored districts, 6 core landmark areas, roads, shops, stunt ramps, film reels,
 * and mission anchors from `marinaMap.json` are migrated onto the south-eastern coastal quadrant
 * via a pure, invertible translation (`LEGACY_OFFSET_X`, `LEGACY_OFFSET_Y`) so the Lighthouse,
 * Sundari Dock, Marina Beach, Commissioner's Villa, Regal Cinema, and Old Town remain flush with
 * the Bay of Bengal shoreline and every relative mission / nav path stays 100% intact.
 */

export const WU_PER_METER = 13.5;

/**
 * Dual-scale configuration bridging the real Greater Chennai Corporation macro map
 * (`macroWuPerMeter = 1.35`, ~42.6 × 21.6 km bounding box) and the high-detail coastal
 * core overlay (`coreWuPerMeter = 13.5`, `marinaMap.json`).
 */
export interface WorldScale {
  readonly macroWuPerMeter: number;
  readonly coreWuPerMeter: number;
  readonly coreBounds: readonly [x: number, z: number, w: number, h: number];
}

export const CHENNAI_REF_LAT = 13.08;
export const CHENNAI_REF_LON = 80.27;
const EARTH_RADIUS_M = 6_378_137;
const COS_CHENNAI_LAT = Math.cos((CHENNAI_REF_LAT * Math.PI) / 180);

export const FLOATING_ORIGIN_REBASE_WU = 10_000;
export const FLOATING_ORIGIN_CLAMP_WU = 50_000;

export interface FloatingOriginState {
  offsetX: number;
  offsetZ: number;
  rebaseCount: number;
}

export function createFloatingOriginState(): FloatingOriginState {
  return { offsetX: 0, offsetZ: 0, rebaseCount: 0 };
}

/**
 * Rebases the floating origin whenever `(focusX, focusZ)` drifts >= `thresholdWu`
 * (default 10,000 wu) from `(offsetX, offsetZ)` so camera-relative coordinates stay
 * well inside ±50,000 wu with full float32 WebGL2 precision.
 */
export function rebaseFloatingOrigin(
  origin: FloatingOriginState,
  focusX: number,
  focusZ: number,
  thresholdWu = FLOATING_ORIGIN_REBASE_WU
): boolean {
  const dx = focusX - origin.offsetX;
  const dz = focusZ - origin.offsetZ;
  if (Math.hypot(dx, dz) < thresholdWu) {
    return false;
  }
  origin.offsetX = Math.round(focusX / thresholdWu) * thresholdWu;
  origin.offsetZ = Math.round(focusZ / thresholdWu) * thresholdWu;
  origin.rebaseCount++;
  return true;
}

export function worldToRenderRel(
  origin: FloatingOriginState,
  worldX: number,
  worldZ: number
): { x: number; z: number } {
  return {
    x: worldX - origin.offsetX,
    z: worldZ - origin.offsetZ,
  };
}

/** Equirectangular projection centered on Chennai (13.08°N, 80.27°E). +X = East, +Z = South. */
export function latLonToChennaiMeters(lat: number, lon: number): { x: number; z: number } {
  const dLon = ((lon - CHENNAI_REF_LON) * Math.PI) / 180;
  const dLat = ((lat - CHENNAI_REF_LAT) * Math.PI) / 180;
  return {
    x: dLon * EARTH_RADIUS_M * COS_CHENNAI_LAT,
    z: -dLat * EARTH_RADIUS_M,
  };
}

export function chennaiMetersToLatLon(x: number, z: number): { lat: number; lon: number } {
  return {
    lat: CHENNAI_REF_LAT - ((z / EARTH_RADIUS_M) * 180) / Math.PI,
    lon: CHENNAI_REF_LON + ((x / (EARTH_RADIUS_M * COS_CHENNAI_LAT)) * 180) / Math.PI,
  };
}

export function latLonToWorld(
  lat: number,
  lon: number,
  wuPerMeter = 1.35,
  originMeters: { x: number; z: number } = { x: 0, z: 0 }
): { x: number; z: number } {
  const m = latLonToChennaiMeters(lat, lon);
  return {
    x: (m.x - originMeters.x) * wuPerMeter,
    z: (m.z - originMeters.z) * wuPerMeter,
  };
}

export function worldToLatLon(
  worldX: number,
  worldZ: number,
  wuPerMeter = 1.35,
  originMeters: { x: number; z: number } = { x: 0, z: 0 }
): { lat: number; lon: number } {
  return chennaiMetersToLatLon(
    worldX / wuPerMeter + originMeters.x,
    worldZ / wuPerMeter + originMeters.z
  );
}

/** Real Chennai hero coordinates (verified OSM POIs). */
export const REAL_CHENNAI_POIS = {
  kapaleeshwarar: { lat: 13.03376, lon: 80.2699156, name: 'Sri Kapaleeshwarar Temple' },
  marinaBeach: { lat: 13.0499526, lon: 80.2824026, name: 'Marina Beach' },
  egmoreStation: { lat: 13.079444, lon: 80.256667, name: 'Chennai Egmore Station' },
  guindy: { lat: 13.0067, lon: 80.2206, name: 'Guindy' },
  omrCorridor: { lat: 12.95, lon: 80.242, name: 'OMR Corridor' },
  georgeTown: { lat: 13.0955, lon: 80.2835, name: 'George Town' },
} as const;

/** Verified Greater Chennai Corporation boundary polygon centroid (OSM relation/1766358). */
export const CHENNAI_CENTROID_LAT = 13.062105;
export const CHENNAI_CENTROID_LON = 80.230681;
export const CHENNAI_ORIGIN_METERS = latLonToChennaiMeters(
  CHENNAI_CENTROID_LAT,
  CHENNAI_CENTROID_LON
);

/** Converts real lat/lon into Greater Chennai macro world units anchored at the GCC centroid. */
export function chennaiLatLonToMacroWorld(
  lat: number,
  lon: number,
  wuPerMeter = 1.35
): { x: number; z: number } {
  return latLonToWorld(lat, lon, wuPerMeter, CHENNAI_ORIGIN_METERS);
}

/** Returns true when `(x, z)` remains inside the ±50,000 wu floating-origin envelope. */
export function isWithinFloatingOriginBounds(
  x: number,
  z: number,
  limitWu = FLOATING_ORIGIN_CLAMP_WU
): boolean {
  return Math.abs(x) <= limitWu && Math.abs(z) <= limitWu;
}

export const DEFAULT_WORLD_SCALE: WorldScale = {
  macroWuPerMeter: 1.35,
  coreWuPerMeter: WU_PER_METER,
  coreBounds: [13100, 13960, 20736, 20736],
};

/** Each streamed world chunk is 256 m × 256 m (3,456 × 3,456 world units). */
export const CHUNK_SIZE_METERS = 256;
export const CHUNK_SIZE_WU = CHUNK_SIZE_METERS * WU_PER_METER; // 3,456 wu

export const WORLD_CHUNKS_X = 6;
export const WORLD_CHUNKS_Y = 6;

export const EXPANDED_WORLD_WIDTH = WORLD_CHUNKS_X * CHUNK_SIZE_WU; // 20,736 wu (1,536 m)
export const EXPANDED_WORLD_HEIGHT = WORLD_CHUNKS_Y * CHUNK_SIZE_WU; // 20,736 wu (1,536 m)

export const LEGACY_WORLD_WIDTH = 5600;
export const LEGACY_WORLD_HEIGHT = 4160;
export const LEGACY_BAY_EAST_X = 4860;
export const LEGACY_SEA_START_Y = 3320;

/**
 * Coastal-anchored translation offset migrating legacy `marinaMap.json` coordinates
 * into the expanded 1.54 km × 1.54 km world while keeping the Bay of Bengal to the East
 * and the South Sea to the South.
 */
export const LEGACY_OFFSET_X = 13100;
export const LEGACY_OFFSET_Y = 13960;

export const EXPANDED_BAY_EAST_X = LEGACY_BAY_EAST_X + LEGACY_OFFSET_X; // 17,960 wu (~1,330 m)
export const EXPANDED_SEA_START_Y = LEGACY_SEA_START_Y + LEGACY_OFFSET_Y; // 17,280 wu (~1,280 m)

/** Axis-aligned bounds of the migrated hand-authored core city. */
export const CORE_CITY_BOUNDS = {
  minX: LEGACY_OFFSET_X,
  minY: LEGACY_OFFSET_Y,
  maxX: LEGACY_OFFSET_X + LEGACY_WORLD_WIDTH,
  maxY: LEGACY_OFFSET_Y + LEGACY_WORLD_HEIGHT,
  landMaxX: EXPANDED_BAY_EAST_X,
  landMaxY: EXPANDED_SEA_START_Y,
} as const;

export function legacyToWorldX(legacyX: number): number {
  return legacyX + LEGACY_OFFSET_X;
}

export function legacyToWorldY(legacyY: number): number {
  return legacyY + LEGACY_OFFSET_Y;
}

export function worldToLegacyX(worldX: number): number {
  return worldX - LEGACY_OFFSET_X;
}

export function worldToLegacyY(worldY: number): number {
  return worldY - LEGACY_OFFSET_Y;
}

export function migrateLegacyPoint(legacyX: number, legacyY: number): { x: number; y: number } {
  return {
    x: legacyX + LEGACY_OFFSET_X,
    y: legacyY + LEGACY_OFFSET_Y,
  };
}

export function worldToChunkCoord(
  x: number,
  y: number,
  out?: { cx: number; cy: number }
): { cx: number; cy: number } {
  const cx = Math.max(0, Math.min(WORLD_CHUNKS_X - 1, Math.floor(x / CHUNK_SIZE_WU)));
  const cy = Math.max(0, Math.min(WORLD_CHUNKS_Y - 1, Math.floor(y / CHUNK_SIZE_WU)));
  if (out) {
    out.cx = cx;
    out.cy = cy;
    return out;
  }
  return { cx, cy };
}

export function chunkKeyFromCoord(cx: number, cy: number): string {
  return `${cx},${cy}`;
}

export function chunkKeyAtWorldPos(x: number, y: number): string {
  const cx = Math.max(0, Math.min(WORLD_CHUNKS_X - 1, Math.floor(x / CHUNK_SIZE_WU)));
  const cy = Math.max(0, Math.min(WORLD_CHUNKS_Y - 1, Math.floor(y / CHUNK_SIZE_WU)));
  return `${cx},${cy}`;
}

export function parseChunkKey(key: string): { cx: number; cy: number } {
  const sep = key.indexOf(',');
  if (sep < 0) return { cx: 0, cy: 0 };
  const cx = Number.parseInt(key.slice(0, sep), 10);
  const cy = Number.parseInt(key.slice(sep + 1), 10);
  return {
    cx: Number.isFinite(cx) ? cx : 0,
    cy: Number.isFinite(cy) ? cy : 0,
  };
}

export function isInsideCoreCityBounds(x: number, y: number, pad = 0): boolean {
  return (
    x >= CORE_CITY_BOUNDS.minX - pad &&
    x <= CORE_CITY_BOUNDS.maxX + pad &&
    y >= CORE_CITY_BOUNDS.minY - pad &&
    y <= CORE_CITY_BOUNDS.maxY + pad
  );
}

/**
 * Pure, deterministic migration of a legacy `marinaMap.json` dataset into the expanded
 * 20,736 × 20,736 wu coordinate space, preserving every hand-authored district, road,
 * building, shop, ramp, reel, lamp, palm, and landmark relationship.
 */
export function migrateMarinaMapData(legacy: MarinaMapData): MarinaMapData {
  // Already migrated? Return as-is to keep function idempotent.
  if (legacy.width >= EXPANDED_WORLD_WIDTH && legacy.height >= EXPANDED_WORLD_HEIGHT) {
    return legacy;
  }

  return {
    ...legacy,
    version: Math.max(2, legacy.version),
    width: EXPANDED_WORLD_WIDTH,
    height: EXPANDED_WORLD_HEIGHT,
    bayEastX: legacyToWorldX(legacy.bayEastX),
    seaStartY: legacyToWorldY(legacy.seaStartY),
    districtSplitX: legacyToWorldX(legacy.districtSplitX),
    districtSplitY: legacyToWorldY(legacy.districtSplitY),
    roads: legacy.roads.map((r) => {
      const x = legacyToWorldX(r.x);
      const y = legacyToWorldY(r.y);
      return {
        ...r,
        x,
        y,
        roadClass: r.roadClass ?? (Math.min(r.w, r.h) >= 110 ? 'arterial' : 'collector'),
        isProcedural: false,
        chunkKey: chunkKeyAtWorldPos(x + r.w * 0.5, y + r.h * 0.5),
      };
    }),
    buildings: legacy.buildings.map((b) => {
      const x = legacyToWorldX(b.x);
      const y = legacyToWorldY(b.y);
      return {
        ...b,
        x,
        y,
        isProcedural: false,
        chunkKey: chunkKeyAtWorldPos(x + b.w * 0.5, y + b.h * 0.5),
      };
    }),
    landmarks: legacy.landmarks.map((lm) => ({
      ...lm,
      x: legacyToWorldX(lm.x),
      y: legacyToWorldY(lm.y),
    })),
    shops: legacy.shops.map((s) => ({
      ...s,
      x: legacyToWorldX(s.x),
      y: legacyToWorldY(s.y),
    })),
    stuntRamps: legacy.stuntRamps.map((sr) => ({
      ...sr,
      x: legacyToWorldX(sr.x),
      y: legacyToWorldY(sr.y),
    })),
    filmReels: legacy.filmReels.map((fr) => ({
      ...fr,
      x: legacyToWorldX(fr.x),
      y: legacyToWorldY(fr.y),
    })),
    laundryLines: legacy.laundryLines.map((ll) => ({
      x1: legacyToWorldX(ll.x1),
      y1: legacyToWorldY(ll.y1),
      x2: legacyToWorldX(ll.x2),
      y2: legacyToWorldY(ll.y2),
    })),
    streetLamps: legacy.streetLamps.map((sl) => ({
      ...sl,
      x: legacyToWorldX(sl.x),
      y: legacyToWorldY(sl.y),
    })),
    palmTrees: legacy.palmTrees.map((pt) => {
      const x = legacyToWorldX(pt.x);
      const y = legacyToWorldY(pt.y);
      return {
        ...pt,
        x,
        y,
        isProcedural: false,
        chunkKey: chunkKeyAtWorldPos(x, y),
      };
    }),
    vehicleSpawns: legacy.vehicleSpawns.map((vs) => ({
      ...vs,
      x: legacyToWorldX(vs.x),
      y: legacyToWorldY(vs.y),
    })),
  };
}
