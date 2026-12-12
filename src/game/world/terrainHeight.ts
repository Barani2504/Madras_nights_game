import {
  CORE_CITY_BOUNDS,
  EXPANDED_BAY_EAST_X,
  EXPANDED_SEA_START_Y,
  LEGACY_OFFSET_X,
  LEGACY_OFFSET_Y,
  WU_PER_METER,
} from './worldCoords';

/**
 * terrainHeight.ts — Stage 1 Shared Deterministic Ground Height, Surface Normals & Bridge/Flyover Decks
 *
 * Provides a single source of truth for vertical elevation (`y3` in Three.js world units,
 * 13.5 wu = 1 m) shared across player, NPCs, vehicles (with slope-aware pitch & roll),
 * projectiles, camera, chunk terrain meshes, buildings, street props, and decals.
 *
 * Design guarantees:
 *  - 100% deterministic analytical evaluation (zero Math.random(), zero runtime lookup tables).
 *  - Zero per-frame heap allocations when scratch `out` objects are passed.
 *  - Smooth slopes across Marina Hills, gentle beach descent to Bay of Bengal shoreline,
 *    crisp Harbour Quay terrace, Cooum Canal basin, and analytical Anna Flyover & Cooum Canal
 *    bridge deck overrides with cosine-blended approach ramps.
 *  - Hand-authored core plazas stay gently graded so zero authored landmarks float or sink.
 */

export interface ElevatedDeckSpec {
  readonly id: string;
  readonly name: string;
  readonly kind: 'flyover' | 'bridge';
  readonly orientation: 'h' | 'v';
  /** Axis-aligned footprint of the deck + ramps in 2D sim coordinates (wu). */
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /** Length of each smooth approach ramp at both ends (wu). */
  readonly rampLength: number;
  /** Peak elevation of the deck roadway above world y=0 (wu). */
  readonly deckHeight: number;
  /** Support pier spacing along the central elevated span (wu). */
  readonly pierSpacing: number;
}

export interface GroundNormal {
  nx: number;
  ny: number;
  nz: number;
}

export interface GroundPitchRoll {
  /** Positive pitch tilts nose UP when climbing uphill (radians). */
  pitch: number;
  /** Positive roll tilts right side DOWN / left side UP on side-slopes (radians). */
  roll: number;
}

export type TerrainSurfaceKind =
  | 'water'
  | 'sand'
  | 'promenade'
  | 'harbour'
  | 'hill_grass'
  | 'canal'
  | 'urban';

/** Cooum-style urban canal running East-West across the northern-central western districts. */
export const COOUM_CANAL = {
  centerY: 6260,
  halfWidth: 210,
  minX: 120,
  maxX: 13200,
  bedDepth: -18,
} as const;

/**
 * Analytical elevated bridge & flyover decks.
 * Roads matching these footprints are added to `ROADS` by `cityGenerator.ts` so traffic and
 * players seamlessly drive up the approach ramps, across the elevated deck, and down the far side.
 */
export const ELEVATED_DECKS: readonly ElevatedDeckSpec[] = [
  {
    id: 'anna_flyover',
    name: 'Anna Salai Flyover',
    kind: 'flyover',
    orientation: 'h',
    x: 6880,
    y: 9380,
    w: 3680, // ~272 m long elevated concrete flyover
    h: 132,
    rampLength: 820,
    deckHeight: 92, // +6.8 m clearance over arterial below
    pierSpacing: 460,
  },
  {
    id: 'cooum_canal_bridge',
    name: 'Cooum Canal Bridge',
    kind: 'bridge',
    orientation: 'v',
    x: 5640,
    y: 5260,
    w: 132,
    h: 2000, // ~148 m arched stone/concrete bridge over Cooum Canal
    rampLength: 560,
    deckHeight: 56, // +4.15 m above water datum
    pierSpacing: 340,
  },
  {
    id: 'triplicane_canal_bridge',
    name: 'Triplicane Canal Bridge',
    kind: 'bridge',
    orientation: 'v',
    x: 10940,
    y: 5260,
    w: 132,
    h: 2000,
    rampLength: 560,
    deckHeight: 52,
    pierSpacing: 340,
  },
  {
    id: 'marina_approach_viaduct',
    name: 'Marina Coast Viaduct',
    kind: 'flyover',
    orientation: 'h',
    x: 9600,
    y: 12800,
    w: 2800,
    h: 132,
    rampLength: 680,
    deckHeight: 68,
    pierSpacing: 420,
  },
];

let DECK_MIN_X = Infinity;
let DECK_MAX_X = -Infinity;
let DECK_MIN_Y = Infinity;
let DECK_MAX_Y = -Infinity;
for (let i = 0; i < ELEVATED_DECKS.length; i++) {
  const d = ELEVATED_DECKS[i];
  if (d.x < DECK_MIN_X) DECK_MIN_X = d.x;
  if (d.x + d.w > DECK_MAX_X) DECK_MAX_X = d.x + d.w;
  if (d.y < DECK_MIN_Y) DECK_MIN_Y = d.y;
  if (d.y + d.h > DECK_MAX_Y) DECK_MAX_Y = d.y + d.h;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates whether `(x, y)` lies on any analytical bridge or flyover deck, returning its
 * roadway surface height in world units (`wu`), or `null` if not on an elevated deck.
 */
export function getElevatedDeckHeight(x: number, y: number): number | null {
  if (x < DECK_MIN_X || x > DECK_MAX_X || y < DECK_MIN_Y || y > DECK_MAX_Y) {
    return null;
  }
  let highest: number | null = null;
  for (let i = 0; i < ELEVATED_DECKS.length; i++) {
    const d = ELEVATED_DECKS[i];
    if (x < d.x || x > d.x + d.w || y < d.y || y > d.y + d.h) continue;

    const along = d.orientation === 'h' ? x - d.x : y - d.y;
    const spanLen = d.orientation === 'h' ? d.w : d.h;
    const distFromEdge = Math.min(along, spanLen - along);
    const rampT = smoothstep(0, d.rampLength, distFromEdge);
    // Gentle arch crown on bridges, flat top on flyovers
    const archBonus =
      d.kind === 'bridge' ? Math.sin(clamp01(along / spanLen) * Math.PI) * 8 : 0;
    const baseAtEdge = getBaseTerrainHeight(x, y);
    const targetTop = Math.max(baseAtEdge, d.deckHeight + archBonus);
    const h = baseAtEdge + (targetTop - baseAtEdge) * rampT;
    if (highest === null || h > highest) {
      highest = h;
    }
  }
  return highest;
}

export function isOnBridgeOrFlyover(x: number, y: number): boolean {
  return getElevatedDeckHeight(x, y) !== null;
}

/**
 * Evaluates natural ground terrain heightfield (hills, Marina Beach sand slope,
 * Harbour Quay terrace, Cooum Canal basin) WITHOUT elevated bridge/flyover overrides.
 */
export function getBaseTerrainHeight(x: number, y: number): number {
  // 1. Bay of Bengal (East) & South Sea bathymetry + Marina Beach coastal slope
  const distToEastShore = EXPANDED_BAY_EAST_X - x; // >0 inland, <=0 offshore
  const distToSouthShore = EXPANDED_SEA_START_Y - y; // >0 inland, <=0 offshore
  const shoreDist = Math.min(distToEastShore, distToSouthShore);

  // Offshore seabed: smoothly descends from -2 wu at waterline to -24 wu offshore
  if (shoreDist <= 0) {
    const offshoreDepth = smoothstep(0, 420, -shoreDist);
    return -2 - offshoreDepth * 22;
  }

  // Coastal beach & promenade shelf (0..420 wu inland from shore)
  // On Harbour Row (west of core district split near south coast), crisp quay terrace (+10 wu)
  const inHarbourQuayZone =
    distToSouthShore < 520 && x < LEGACY_OFFSET_X + 2600 && distToEastShore > 620;
  let baseH = 0;

  if (inHarbourQuayZone) {
    // Crisp concrete/stone harbour quay wall rising quickly to +10 wu
    const quayT = smoothstep(0, 36, distToSouthShore);
    baseH = -2 + quayT * 12;
  } else if (shoreDist < 420) {
    // Marina Beach: gentle sandy slope from -1.5 wu at surf line up to +9 wu at promenade curb
    const beachSlopeT = smoothstep(0, 340, shoreDist);
    baseH = -1.5 + beachSlopeT * 10.5;
  } else {
    baseH = 9.0;
  }

  // 2. Smooth Marina Hills & Western Madras gentle topography
  // Keep hand-authored core plazas gently graded (0..+24 wu in Marina Hills, flat ~9 wu in core urban)
  const inCoreX = smoothstep(CORE_CITY_BOUNDS.minX - 650, CORE_CITY_BOUNDS.minX + 320, x);
  const inCoreY = smoothstep(CORE_CITY_BOUNDS.minY - 650, CORE_CITY_BOUNDS.minY + 320, y);
  const corePlazaFactor = inCoreX * inCoreY;

  // Coastal Marina Hills ridge (south-east upland + north-west St. Thomas Mount-style rolling ridge)
  const hillNoiseA =
    Math.sin(x * 0.00042 + 0.8) * Math.cos(y * 0.00039 - 0.5) * 0.5 + 0.5;
  const hillNoiseB =
    Math.sin((x + y) * 0.00028 + 1.9) * Math.cos((x - y) * 0.00024) * 0.5 + 0.5;

  // St. Thomas Mount / Guindy-inspired NW upland hills (peaks up to ~+84 wu / +6.2 m)
  const nwHillMask =
    smoothstep(5200, 1400, x) *
    smoothstep(5200, 1400, y) *
    smoothstep(180, 950, shoreDist);
  const nwHillHeight = nwHillMask * (36 + hillNoiseA * 46 + hillNoiseB * 18);

  // Marina Hills gentle coastal terrace (east-central & SE Marina Hills upland, peaks +34 wu outside core, +18 wu inside SE core)
  const seHillMask =
    smoothstep(12600, 15600, x) *
    smoothstep(10600, 15200, y) *
    smoothstep(380, 920, shoreDist);
  const seHillHeight = seHillMask * (12 + hillNoiseA * 22) * (1 - corePlazaFactor * 0.48);

  // Subtle citywide macro-undulation outside the flat core plaza so avenues feel grounded & organic
  const macroRoll =
    (1 - corePlazaFactor * 0.82) *
    smoothstep(360, 1100, shoreDist) *
    ((hillNoiseA - 0.35) * 14 + (hillNoiseB - 0.4) * 8);

  baseH += nwHillHeight + seHillHeight + Math.max(0, macroRoll);

  // 3. Cooum Canal river depression (carves cleanly through central-west corridor)
  if (x >= COOUM_CANAL.minX && x <= COOUM_CANAL.maxX + 420) {
    const dyCanal = Math.abs(y - COOUM_CANAL.centerY);
    if (dyCanal < COOUM_CANAL.halfWidth + 240) {
      const endFade = smoothstep(COOUM_CANAL.maxX + 420, COOUM_CANAL.maxX - 360, x);
      const bankT = 1 - smoothstep(COOUM_CANAL.halfWidth * 0.55, COOUM_CANAL.halfWidth + 220, dyCanal);
      const carve = bankT * endFade;
      baseH = baseH * (1 - carve) + COOUM_CANAL.bedDepth * carve;
    }
  }

  return baseH;
}

/**
 * Canonical shared ground elevation at 2D world coordinates `(x, y)` in world units (`wu`).
 * Includes both natural terrain heightfield and elevated bridge/flyover roadway decks.
 */
export function getGroundHeight(x: number, y: number): number {
  const deckH = getElevatedDeckHeight(x, y);
  if (deckH !== null) return deckH;
  return getBaseTerrainHeight(x, y);
}

/**
 * Convenience helper converting ground elevation at `(x, y)` into metres (`13.5 wu = 1 m`).
 */
export function getGroundHeightMeters(x: number, y: number): number {
  return getGroundHeight(x, y) / WU_PER_METER;
}

/**
 * Evaluates unit surface normal `(nx, ny, nz)` at `(x, y)` via central finite differences
 * (zero allocations when `out` is supplied).
 */
export function getGroundNormal(
  x: number,
  y: number,
  out?: GroundNormal,
  sampleStep = 14
): GroundNormal {
  const hL = getGroundHeight(x - sampleStep, y);
  const hR = getGroundHeight(x + sampleStep, y);
  const hD = getGroundHeight(x, y - sampleStep);
  const hU = getGroundHeight(x, y + sampleStep);

  const dhdx = (hR - hL) / (2 * sampleStep);
  const dhdz = (hU - hD) / (2 * sampleStep);

  // Tangent X = (1, dhdx, 0), Tangent Z = (0, dhdz, 1) -> Normal = cross(Z, X) = (-dhdx, 1, -dhdz)
  const nx = -dhdx;
  const ny = 1;
  const nz = -dhdz;
  const invLen = 1 / Math.hypot(nx, ny, nz);

  if (out) {
    out.nx = nx * invLen;
    out.ny = ny * invLen;
    out.nz = nz * invLen;
    return out;
  }
  return { nx: nx * invLen, ny: ny * invLen, nz: nz * invLen };
}

/**
 * Computes slope-aware vehicle pitch & roll angles (radians) for a vehicle at `(x, y)` facing
 * 2D sim heading `headingRad` (where 0 = +X East, +PI/2 = +Z South).
 * Zero per-frame heap allocations when `out` is supplied.
 */
export function getGroundPitchRoll(
  x: number,
  y: number,
  headingRad: number,
  out?: GroundPitchRoll,
  wheelbaseHalf = 22,
  trackHalf = 14
): GroundPitchRoll {
  const cos = Math.cos(headingRad);
  const sin = Math.sin(headingRad);
  // Forward in 2D sim: (cos, sin); Right in 2D sim: (-sin, cos)
  const hFront = getGroundHeight(x + cos * wheelbaseHalf, y + sin * wheelbaseHalf);
  const hRear = getGroundHeight(x - cos * wheelbaseHalf, y - sin * wheelbaseHalf);
  const hRight = getGroundHeight(x - sin * trackHalf, y + cos * trackHalf);
  const hLeft = getGroundHeight(x + sin * trackHalf, y - cos * trackHalf);

  const rawPitch = Math.atan2(hFront - hRear, wheelbaseHalf * 2);
  const rawRoll = Math.atan2(hLeft - hRight, trackHalf * 2);

  // Clamp to physically plausible road/hill angles (~20 deg) to prevent abrupt curb spikes
  const maxSlopeRad = 0.35;
  const pitch = Math.max(-maxSlopeRad, Math.min(maxSlopeRad, rawPitch));
  const roll = Math.max(-maxSlopeRad, Math.min(maxSlopeRad, rawRoll));

  if (out) {
    out.pitch = pitch;
    out.roll = roll;
    return out;
  }
  return { pitch, roll };
}

/**
 * Classifies the ground material at `(x, y)` for vertex-colored terrain chunks & surface response.
 */
export function getTerrainSurfaceKind(x: number, y: number): TerrainSurfaceKind {
  const distToEast = EXPANDED_BAY_EAST_X - x;
  const distToSouth = EXPANDED_SEA_START_Y - y;
  const shoreDist = Math.min(distToEast, distToSouth);

  if (shoreDist <= 4) return 'water';

  // Cooum Canal water ribbon
  if (
    x >= COOUM_CANAL.minX &&
    x <= COOUM_CANAL.maxX &&
    Math.abs(y - COOUM_CANAL.centerY) < COOUM_CANAL.halfWidth * 0.72
  ) {
    return 'canal';
  }

  // Harbour Quay concrete apron
  if (distToSouth < 420 && x < LEGACY_OFFSET_X + 2600 && distToEast > 560) {
    return 'harbour';
  }

  // Marina Beach wide golden sand & raised coastal promenade
  if (shoreDist < 310) return 'sand';
  if (shoreDist < 430) return 'promenade';

  // Elevated grassy hills in NW ridge & SE Marina Hills
  const h = getBaseTerrainHeight(x, y);
  if (h > 26) return 'hill_grass';

  return 'urban';
}
