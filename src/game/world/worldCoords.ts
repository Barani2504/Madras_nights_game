/**
 * worldCoords.ts — Greater Chennai Equirectangular Projection, WorldScale & Floating Origin
 *
 * Maps real WGS-84 coordinates (lat/lon) inside Greater Chennai Corporation (443.94 km²)
 * onto macro world units (`1.35 wu/m`) anchored at the verified GCC polygon centroid
 * `(13.062105°N, 80.230681°E)` with floating-origin rebasing every 10,000 wu.
 */

export const WU_PER_METER = 13.5;

/**
 * Dual-scale configuration bridging the real Greater Chennai Corporation macro map
 * (`macroWuPerMeter = 1.35`, ~42.6 × 21.6 km bounding box) and the high-detail coastal
 * core overlay (`coreWuPerMeter = 13.5`).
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

/** Inverse of `worldToRenderRel`: converts camera/scene-relative render coords back to macro world coords. */
export function renderRelToWorld(
  origin: FloatingOriginState,
  relX: number,
  relZ: number
): { x: number; z: number } {
  return {
    x: relX + origin.offsetX,
    z: relZ + origin.offsetZ,
  };
}

/**
 * Floating-origin-invariant trigger distance check used by mission checkpoints,
 * safehouses, metro boarding rings, and Radar blips (U14).
 */
export function isWithinRebasedRadius(
  origin: FloatingOriginState,
  actorWorldX: number,
  actorWorldZ: number,
  targetWorldX: number,
  targetWorldZ: number,
  radiusWu: number
): { inside: boolean; distWu: number } {
  const ax = actorWorldX - origin.offsetX;
  const az = actorWorldZ - origin.offsetZ;
  const tx = targetWorldX - origin.offsetX;
  const tz = targetWorldZ - origin.offsetZ;
  const distWu = Math.hypot(ax - tx, az - tz);
  return { inside: distWu <= radiusWu, distWu };
}

/** Projects a macro world point into rebased Radar delta relative to the active focus origin. */
export function macroDeltaViaFloatingOrigin(
  origin: FloatingOriginState,
  focusWorldX: number,
  focusWorldZ: number,
  targetWorldX: number,
  targetWorldZ: number
): { dx: number; dz: number } {
  const fx = focusWorldX - origin.offsetX;
  const fz = focusWorldZ - origin.offsetZ;
  const tx = targetWorldX - origin.offsetX;
  const tz = targetWorldZ - origin.offsetZ;
  return { dx: tx - fx, dz: tz - fz };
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

/** Real Chennai hero coordinates (verified against OSM / Wikipedia WGS-84). */
export const REAL_CHENNAI_POIS = {
  kapaleeshwarar: { lat: 13.03376, lon: 80.2699156, name: 'Sri Kapaleeshwarar Temple' },
  marinaBeach: { lat: 13.0499526, lon: 80.2824026, name: 'Marina Beach' },
  egmoreStation: { lat: 13.0780, lon: 80.2616, name: 'Chennai Egmore Station' },
  guindy: { lat: 13.00806, lon: 80.21944, name: 'Guindy' },
  omrCorridor: { lat: 12.98969, lon: 80.24873, name: 'Tidel Park / OMR Corridor' },
  georgeTown: { lat: 13.0955, lon: 80.2835, name: 'George Town' },
} as const;

/** Verified Chennai landmark, rail, bridge & junction WGS-84 coordinates for 3D GLB placement. */
export const REAL_CHENNAI_VERIFIED_ANCHORS = {
  chennaiCentral: { lat: 13.0825, lon: 80.2750, name: 'Dr. MGR Chennai Central' },
  riponBuilding: { lat: 13.0817, lon: 80.2716, name: 'Ripon Building (GCC HQ)' },
  fortStGeorge: { lat: 13.0797, lon: 80.2869, name: 'Fort St. George' },
  highCourt: { lat: 13.0869, lon: 80.2879, name: 'Madras High Court' },
  napierBridge: { lat: 13.06877, lon: 80.28446, name: 'Napier Bridge (Cooum)' },
  marinaLighthouse: { lat: 13.03963, lon: 80.27942, name: 'Marina Beach Lighthouse' },
  licBuilding: { lat: 13.06428, lon: 80.26607, name: 'LIC Building (Anna Salai)' },
  kathipara: { lat: 13.00727, lon: 80.20371, name: 'Kathipara Flyover' },
  tidelPark: { lat: 12.98969, lon: 80.24873, name: 'Tidel Park (Taramani / OMR)' },
  santhomeBasilica: { lat: 13.0335, lon: 80.2776, name: 'Santhome Basilica' },
  parthasarathyTemple: { lat: 13.0540, lon: 80.2768, name: 'Parthasarathy Temple (Triplicane)' },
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
 * Legacy offset retained only as numeric constant for coordinate helper compatibility.
 * Real Chennai gameplay uses `chennaiLatLonToMacroWorld()` anchored at the GCC centroid.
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

// Default boot loads real Greater Chennai OSM data anchored at the GCC centroid.
