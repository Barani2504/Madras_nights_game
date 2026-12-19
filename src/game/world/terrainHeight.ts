import {
  CORE_CITY_BOUNDS,
  EXPANDED_BAY_EAST_X,
  EXPANDED_SEA_START_Y,
  LEGACY_OFFSET_X,
  LEGACY_OFFSET_Y,
  WU_PER_METER,
} from './worldCoords';

/**
 * terrainHeight.ts — Real-World 1987 Chennai (Madras) Shared Ground Height, Waterways, Coastline & Bridges
 *
 * Single source of truth for vertical elevation (`y3` in Three.js world units, 13.5 wu = 1 m),
 * navigable water vs. land boundaries, and engineered bridges/flyovers across the 1.54 km city:
 *  - Bay of Bengal (East) & Harbour Bay (South) with gentle organic Marina Beach coastal contour,
 *    crisp Harbour Quay seawall terrace, and St. Thomas Mount / Guindy-inspired NW rolling hills.
 *  - Real Cooum River flowing all the way East into the Bay of Bengal estuary mouth (Napier Bridge)
 *    with gentle natural meander, stone embankment banks, and widening coastal delta.
 *  - 8 real named Chennai bridges spanning EVERY North-South arterial crossing of the Cooum River
 *    (Napier twin-bowstring arch, Presidency, Chepauk, Triplicane/Walajah, Harris/Egmore,
 *    Chintadripet/Cooum, Aminjikarai, Vadapalani) + Anna Salai Flyover & Marina Coast Viaduct.
 *  - 100% deterministic analytical evaluation, zero Math.random(), zero per-frame allocations.
 */

export type BridgeEngineeringStyle =
  | 'bowstring_arch'
  | 'stone_arch'
  | 'concrete_girder'
  | 'flyover';

export interface ElevatedDeckSpec {
  readonly id: string;
  readonly name: string;
  readonly kind: 'flyover' | 'bridge';
  readonly bridgeStyle: BridgeEngineeringStyle;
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

/**
 * Cooum River — real Chennai urban river flowing West-to-East across the central city
 * and emptying directly into the Bay of Bengal estuary under Napier Bridge.
 */
export const COOUM_CANAL = {
  centerY: 6260,
  halfWidth: 215,
  minX: 0,
  maxX: EXPANDED_BAY_EAST_X + 260,
  bedDepth: -18,
} as const;

export interface ChennaiParkZone {
  readonly id: string;
  readonly name: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/**
 * Curated open-air Chennai green parks & maidans replacing dense grid blocks
 * with shaded walking groves and breathable civic spaces (GTA VC / SA style).
 */
export const CHENNAI_PARKS: readonly ChennaiParkZone[] = [
  {
    id: 'island_grounds',
    name: 'Island Grounds Maidan',
    x: 11100,
    y: 7580,
    w: 1440,
    h: 1760,
  },
  {
    id: 'nageswara_park',
    name: 'Nageswara Rao Park',
    x: 11100,
    y: 11340,
    w: 1440,
    h: 1420,
  },
  {
    id: 'guindy_reserve',
    name: 'Guindy Botanical Reserve',
    x: 1340,
    y: 11340,
    w: 1920,
    h: 1420,
  },
];

export function isInChennaiPark(x: number, y: number, pad = 0): boolean {
  for (let i = 0; i < CHENNAI_PARKS.length; i++) {
    const p = CHENNAI_PARKS[i];
    if (
      x >= p.x - pad &&
      x <= p.x + p.w + pad &&
      y >= p.y - pad &&
      y <= p.y + p.h + pad
    ) {
      return true;
    }
  }
  return false;
}

function clamp01(v: number): number {
  return v <= 0 ? 0 : v >= 1 ? 1 : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

/**
 * Gentle real-world meander centerline Y of the Cooum River at world X.
 * Stays smoothly within ±58 wu of `COOUM_CANAL.centerY` (6260) so bridge spans stay orthogonal
 * while riverbanks read organically rather than like a ruler-drawn trench.
 */
export function getCooumCenterY(x: number): number {
  return (
    COOUM_CANAL.centerY +
    Math.sin(x * 0.00046 + 0.35) * 42 +
    Math.sin(x * 0.0011 - 0.8) * 16
  );
}

/**
 * Half-width of the Cooum River water channel at world X.
 * Widens gracefully into the Marina Bay estuary delta as it approaches the Bay of Bengal.
 */
export function getCooumHalfWidth(x: number): number {
  const estuaryT = smoothstep(EXPANDED_BAY_EAST_X - 1850, EXPANDED_BAY_EAST_X - 120, x);
  const naturalPinch = Math.sin(x * 0.00075 + 1.1) * 14;
  return COOUM_CANAL.halfWidth + naturalPinch + estuaryT * 125;
}

/**
 * Returns true if `(x, y)` lies inside the wet navigable Cooum River water channel.
 */
export function isInCooumRiverWater(x: number, y: number, pad = 0): boolean {
  if (x < COOUM_CANAL.minX || x > COOUM_CANAL.maxX) return false;
  const cy = getCooumCenterY(x);
  const hw = getCooumHalfWidth(x) * 0.78 + pad;
  return Math.abs(y - cy) < hw;
}

/**
 * Analytical engineered bridges & flyovers across real-world 1987 Chennai.
 * Every single North-South arterial crossing the Cooum River has a dedicated named bridge
 * so zero roads ever plunge underwater.
 */
export const ELEVATED_DECKS: readonly ElevatedDeckSpec[] = [
  // 1. Vadapalani / Koyambedu Stone-Arch Bridge (x = 1240 arterial)
  {
    id: 'vadapalani_bridge',
    name: 'Koyambedu Arch Bridge',
    kind: 'bridge',
    bridgeStyle: 'stone_arch',
    orientation: 'v',
    x: 1146,
    y: 5380,
    w: 188,
    h: 1760,
    rampLength: 480,
    deckHeight: 50,
    pierSpacing: 320,
  },
  // 2. Aminjikarai Concrete Girder Bridge (x = 3360 arterial)
  {
    id: 'kodambakkam_bridge',
    name: 'Aminjikarai Bridge',
    kind: 'bridge',
    bridgeStyle: 'concrete_girder',
    orientation: 'v',
    x: 3266,
    y: 5380,
    w: 188,
    h: 1760,
    rampLength: 480,
    deckHeight: 50,
    pierSpacing: 340,
  },
  // 3. Chintadripet / Cooum Canal Bridge (x = 5706 arterial — preserves canonical ID)
  {
    id: 'cooum_canal_bridge',
    name: 'Cooum Canal Bridge',
    kind: 'bridge',
    bridgeStyle: 'stone_arch',
    orientation: 'v',
    x: 5612,
    y: 5260,
    w: 188,
    h: 2000,
    rampLength: 560,
    deckHeight: 56,
    pierSpacing: 340,
  },
  // 4. Harris Bridge — Egmore Station Ave (x = 8280 arterial)
  {
    id: 'egmore_bridge',
    name: 'Harris Bridge (Egmore)',
    kind: 'bridge',
    bridgeStyle: 'stone_arch',
    orientation: 'v',
    x: 8186,
    y: 5340,
    w: 188,
    h: 1840,
    rampLength: 500,
    deckHeight: 54,
    pierSpacing: 340,
  },
  // 5. Triplicane / Walajah Canal Bridge (x = 11006 arterial — preserves canonical ID)
  {
    id: 'triplicane_canal_bridge',
    name: 'Triplicane Canal Bridge',
    kind: 'bridge',
    bridgeStyle: 'stone_arch',
    orientation: 'v',
    x: 10912,
    y: 5260,
    w: 188,
    h: 2000,
    rampLength: 560,
    deckHeight: 52,
    pierSpacing: 340,
  },
  // 6. Chepauk / Buckingham Bridge — Mylapore Tank Rd (x = 12640 arterial)
  {
    id: 'mylapore_canal_bridge',
    name: 'Chepauk Canal Bridge',
    kind: 'bridge',
    bridgeStyle: 'concrete_girder',
    orientation: 'v',
    x: 12546,
    y: 5340,
    w: 188,
    h: 1840,
    rampLength: 500,
    deckHeight: 52,
    pierSpacing: 340,
  },
  // 7. Presidency / University Bridge — Cathedral Link Rd (x = 14680 arterial)
  {
    id: 'cathedral_canal_bridge',
    name: 'Presidency Bridge',
    kind: 'bridge',
    bridgeStyle: 'concrete_girder',
    orientation: 'v',
    x: 14586,
    y: 5340,
    w: 188,
    h: 1840,
    rampLength: 500,
    deckHeight: 54,
    pierSpacing: 340,
  },
  // 8. Iconic Napier Bridge — Kamarajar Salai spanning the Cooum River Estuary Mouth!
  {
    id: 'napier_bridge',
    name: 'Napier Bridge (Marina Estuary)',
    kind: 'bridge',
    bridgeStyle: 'bowstring_arch',
    orientation: 'v',
    x: 16618,
    y: 5220,
    w: 204,
    h: 2080,
    rampLength: 560,
    deckHeight: 62,
    pierSpacing: 360,
  },
  // 9. Anna Salai (Gemini) Elevated Concrete Flyover
  {
    id: 'anna_flyover',
    name: 'Anna Salai Flyover',
    kind: 'flyover',
    bridgeStyle: 'flyover',
    orientation: 'h',
    x: 6880,
    y: 9352,
    w: 3680,
    h: 188,
    rampLength: 820,
    deckHeight: 92,
    pierSpacing: 460,
  },
  // 10. Marina Coast Approach Viaduct
  {
    id: 'marina_approach_viaduct',
    name: 'Marina Coast Viaduct',
    kind: 'flyover',
    bridgeStyle: 'flyover',
    orientation: 'h',
    x: 9600,
    y: 12772,
    w: 2800,
    h: 188,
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
    const archBonus =
      d.kind === 'bridge'
        ? Math.sin(clamp01(along / spanLen) * Math.PI) * (d.bridgeStyle === 'bowstring_arch' ? 10 : 8)
        : 0;
    const baseAtEdge = getBaseTerrainHeight(x, y);
    const targetTop = Math.max(baseAtEdge, d.deckHeight + archBonus);
    const h = baseAtEdge + (targetTop - baseAtEdge) * rampT;
    if (highest === null || h > highest) {
      highest = h;
    }
  }
  return highest;
}

export function isOnBridgeOrFlyover(x: number, y: number, margin = 0): boolean {
  if (margin <= 0) return getElevatedDeckHeight(x, y) !== null;
  if (
    x < DECK_MIN_X - margin ||
    x > DECK_MAX_X + margin ||
    y < DECK_MIN_Y - margin ||
    y > DECK_MAX_Y + margin
  ) {
    return false;
  }
  for (let i = 0; i < ELEVATED_DECKS.length; i++) {
    const d = ELEVATED_DECKS[i];
    if (
      x >= d.x - margin &&
      x <= d.x + d.w + margin &&
      y >= d.y - margin &&
      y <= d.y + d.h + margin
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Returns true when `(x, y)` is blocked by the Cooum River water for land entities (player, NPCs, cars).
 * Bridge decks safely override river blocking so land traffic & pedestrians cross cleanly over water!
 */
export function isWaterBlockedForLand(x: number, y: number, radius = 0): boolean {
  if (!isInCooumRiverWater(x, y, radius)) return false;
  // Allow crossing on any bridge deck (tight guard against driving off bridge parapets into the water)
  return !isOnBridgeOrFlyover(x, y, 0);
}

/**
 * Returns true when `(x, y)` is navigable inland Cooum River water for boats sailing in from the Bay.
 * Boats must stay clear of riverbanks (radius margin) so hulls don't clip masonry embankments.
 */
export function isNavigableRiverWater(x: number, y: number, radius = 14): boolean {
  if (x < COOUM_CANAL.minX + 120 || x > COOUM_CANAL.maxX) return false;
  const cy = getCooumCenterY(x);
  const hw = getCooumHalfWidth(x) * 0.72 - radius;
  if (hw <= 12) return false;
  return Math.abs(y - cy) < hw;
}

function getEastCoastWave(y: number): number {
  const southTaper = smoothstep(EXPANDED_SEA_START_Y - 1200, EXPANDED_SEA_START_Y - 160, y);
  // Gentle Marina Beach outward bow + subtle Mylapore/Triplicane coastal sweep (bounded well below +200 wu)
  const marinaSweep = Math.sin(clamp01(y / EXPANDED_SEA_START_Y) * Math.PI) * 52;
  const microWave = Math.sin(y * 0.00046 + 0.3) * 34 + Math.sin(y * 0.0012 + 1.2) * 14;
  return (1 - southTaper) * (marinaSweep + microWave - 18);
}

function getSouthCoastWave(x: number): number {
  // Keep Harbour Quay straight in the port district; curve gently along Santhome / Adyar bayfront east of it
  const eastOfPort = smoothstep(LEGACY_OFFSET_X + 2400, LEGACY_OFFSET_X + 3800, x);
  const headland = Math.sin(x * 0.00038 + 0.7) * 58 + Math.cos(x * 0.00095 - 0.4) * 24;
  return eastOfPort * headland;
}

/**
 * Evaluates natural ground terrain heightfield (hills, Marina Beach sand slope,
 * Harbour Quay terrace, Cooum River basin & Bay of Bengal estuary) WITHOUT elevated bridge overrides.
 */
export function getBaseTerrainHeight(x: number, y: number): number {
  // 1. Bay of Bengal (East) & South Sea bathymetry + continuous organic Marina Beach coastal curve
  const eastCoastWave = getEastCoastWave(y);
  const southCoastWave = getSouthCoastWave(x);
  const distToEastShore = EXPANDED_BAY_EAST_X + eastCoastWave - x; // >0 inland, <=0 offshore
  const distToSouthShore = EXPANDED_SEA_START_Y + southCoastWave - y; // >0 inland, <=0 offshore
  const shoreDist = Math.min(distToEastShore, distToSouthShore);

  // Offshore seabed: smoothly descends from -2 wu at waterline to -24 wu offshore
  if (shoreDist <= 0) {
    const offshoreDepth = smoothstep(0, 420, -shoreDist);
    return -2 - offshoreDepth * 22;
  }

  // Coastal beach & promenade shelf (0..420 wu inland from shore)
  // On Harbour Row (west of core district split near south coast), crisp concrete quay terrace (+10 wu)
  const inHarbourQuayZone =
    distToSouthShore < 520 && x < LEGACY_OFFSET_X + 2600 && distToEastShore > 620;
  let baseH = 0;

  if (inHarbourQuayZone) {
    // Crisp stone/concrete harbour quay wall rising cleanly to +10 wu
    const quayT = smoothstep(0, 32, distToSouthShore);
    baseH = -2 + quayT * 12;
  } else if (shoreDist < 420) {
    // Marina Beach: wide gentle golden sandy slope from -1.5 wu at surf line up to +9 wu at promenade curb
    const beachSlopeT = smoothstep(0, 340, shoreDist);
    baseH = -1.5 + beachSlopeT * 10.5;
  } else {
    baseH = 9.0;
  }

  // 2. Smooth Marina Hills & Western Madras gentle topography (wide seam-free blend into core streets)
  const inCoreX = smoothstep(CORE_CITY_BOUNDS.minX - 1100, CORE_CITY_BOUNDS.minX + 600, x);
  const inCoreY = smoothstep(CORE_CITY_BOUNDS.minY - 1100, CORE_CITY_BOUNDS.minY + 600, y);
  const corePlazaFactor = inCoreX * inCoreY;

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

  // Marina Hills gentle coastal terrace (east-central & SE upland)
  const seHillMask =
    smoothstep(12200, 15600, x) *
    smoothstep(10400, 15200, y) *
    smoothstep(380, 920, shoreDist);
  const seHillHeight = seHillMask * (13 + hillNoiseA * 22) * (1 - corePlazaFactor * 0.55);

  // Natural Western & Northern Chennai perimeter upland shoulders (Porur/Pallavaram/Ambattur rim)
  const westRimMask =
    smoothstep(1800, 0, x) *
    smoothstep(220, 900, shoreDist);
  const westRimHeight = westRimMask * (18 + hillNoiseA * 32 + hillNoiseB * 18);

  const northRimMask =
    smoothstep(1550, 0, y) *
    smoothstep(320, 1200, distToEastShore);
  const northRimHeight = northRimMask * (14 + hillNoiseA * 24 + hillNoiseB * 12);

  // Subtle citywide macro-undulation outside flat core plazas
  const macroRoll =
    (1 - corePlazaFactor * 0.84) *
    smoothstep(360, 1100, shoreDist) *
    ((hillNoiseA - 0.35) * 14 + (hillNoiseB - 0.4) * 8);

  baseH += nwHillHeight + seHillHeight + westRimHeight + northRimHeight + Math.max(0, macroRoll);

  // 3. Cooum River & Bay of Bengal Estuary (flows continuously all the way East into the sea!)
  if (x >= COOUM_CANAL.minX && x <= COOUM_CANAL.maxX) {
    const cy = getCooumCenterY(x);
    const hw = getCooumHalfWidth(x);
    const dyCanal = Math.abs(y - cy);
    if (dyCanal < hw + 170) {
      // Crisp engineered masonry embankment drop from urban street level down to -18 wu riverbed
      const bankT = 1 - smoothstep(hw * 0.74, hw + 115, dyCanal);
      baseH = baseH * (1 - bankT) + COOUM_CANAL.bedDepth * bankT;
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
  const hFront = getGroundHeight(x + cos * wheelbaseHalf, y + sin * wheelbaseHalf);
  const hRear = getGroundHeight(x - cos * wheelbaseHalf, y - sin * wheelbaseHalf);
  const hRight = getGroundHeight(x - sin * trackHalf, y + cos * trackHalf);
  const hLeft = getGroundHeight(x + sin * trackHalf, y - cos * trackHalf);

  const rawPitch = Math.atan2(hFront - hRear, wheelbaseHalf * 2);
  const rawRoll = Math.atan2(hLeft - hRight, trackHalf * 2);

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
  const eastCoastWave = getEastCoastWave(y);
  const southCoastWave = getSouthCoastWave(x);
  const distToEast = EXPANDED_BAY_EAST_X + eastCoastWave - x;
  const distToSouth = EXPANDED_SEA_START_Y + southCoastWave - y;
  const shoreDist = Math.min(distToEast, distToSouth);

  if (shoreDist <= 4) return 'water';

  // Cooum River & Estuary water ribbon (flows all the way to the Bay of Bengal!)
  if (isInCooumRiverWater(x, y, 0)) {
    return 'canal';
  }

  // Harbour Quay concrete apron
  if (distToSouth < 420 && x < LEGACY_OFFSET_X + 2600 && distToEast > 560) {
    return 'harbour';
  }

  // Marina Beach wide golden sand & raised coastal promenade
  if (shoreDist < 310) return 'sand';
  if (shoreDist < 430) return 'promenade';

  // Elevated grassy hills in NW St. Thomas Mount ridge & SE Marina Hills
  const h = getBaseTerrainHeight(x, y);
  if (h > 26) return 'hill_grass';

  return 'urban';
}

// ---------------------------------------------------------------------------
// Greater Chennai Macro-Scale Terrain Heightfield & Material Splatting
// ---------------------------------------------------------------------------

export interface MacroTerrainSplatWeights {
  sand: number;
  grass: number;
  concrete: number;
  waterBed: number;
}

/**
 * Deterministic macro terrain height (wu) across the 444 km² Greater Chennai area:
 *  - Eastward gentle slope down to Bay of Bengal surf line (Marina Beach sand shelf)
 *  - Subtle 2-octave inland undulation (Guindy / St. Thomas Mount / Pallavaram rim)
 *  - Optional river / lake depression carving when distances are provided
 */
export function getMacroGroundHeight(
  x: number,
  z: number,
  coastXAtZ?: number,
  distToRiverWu = Infinity,
  distToLakeWu = Infinity
): number {
  const approxCoastX = coastXAtZ ?? 8400 - z * 0.14 + Math.sin(z * 0.00018) * 320;
  const inlandDist = approxCoastX - x;

  if (inlandDist <= -60) {
    // Bay of Bengal seabed
    return -3.2 - smoothstep(0, 1200, -inlandDist - 60) * 18;
  }

  // Marina Beach gentle coastal rise from waterline to inland plain
  const beachT = smoothstep(-60, 260, inlandDist);
  let h = -2.2 + beachT * 3.0;

  // 2-octave inland rolling topography (gentle Guindy/west Madras upland rises)
  const n1 = Math.sin(x * 0.00014 + 0.6) * Math.cos(z * 0.00012 - 0.4);
  const n2 = Math.sin((x + z) * 0.00029 + 1.5) * 0.45;
  const westBoost = smoothstep(-4000, -14000, x) * 18;
  const inlandMask = smoothstep(260, 1400, inlandDist);
  h += inlandMask * (Math.max(0, (n1 + n2) * 8.5) + westBoost);

  // Carve Cooum / Adyar / Buckingham river channels slightly below datum
  if (distToRiverWu < 110) {
    const carve = 1 - smoothstep(25, 110, distToRiverWu);
    h = h * (1 - carve) + -2.8 * carve;
  }

  // Carve inland lakes / temple tanks
  if (distToLakeWu < 85) {
    const basin = 1 - smoothstep(15, 85, distToLakeWu);
    h = h * (1 - basin) + -2.4 * basin;
  }

  return h;
}

/**
 * Evaluates normalized material splat weights (`sand + grass + concrete + waterBed === 1`)
 * for vertex-colored macro Chennai terrain.
 */
export function getMacroTerrainMaterial(
  x: number,
  z: number,
  coastXAtZ?: number,
  distToRiverWu = Infinity,
  inPark = false
): MacroTerrainSplatWeights {
  const approxCoastX = coastXAtZ ?? 8400 - z * 0.14 + Math.sin(z * 0.00018) * 320;
  const inlandDist = approxCoastX - x;

  if (inlandDist < -10 || distToRiverWu < 34) {
    return { sand: 0, grass: 0, concrete: 0, waterBed: 1 };
  }
  if (inlandDist < 240) {
    const sandT = 1 - smoothstep(110, 240, inlandDist);
    return { sand: sandT, grass: (1 - sandT) * 0.25, concrete: (1 - sandT) * 0.75, waterBed: 0 };
  }
  if (inPark) {
    return { sand: 0.04, grass: 0.88, concrete: 0.08, waterBed: 0 };
  }
  // Subtle greening along western suburbs & riverbanks
  const bankGreen = distToRiverWu < 140 ? (1 - smoothstep(34, 140, distToRiverWu)) * 0.55 : 0;
  const westGreen = smoothstep(-2500, -11000, x) * 0.35;
  const grass = Math.min(0.85, Math.max(0.12, bankGreen + westGreen));
  const concrete = 1 - grass;
  return { sand: 0, grass, concrete, waterBed: 0 };
}

