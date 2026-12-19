import type { PalmTreeSpot, RoadHierarchyClass, RoadSegment } from '../mapLoader';
import { SeededRng } from '../rng';
import type { BuildingRect, DistrictId, MadrasBuildingTypology, StreetLamp } from '../types';
import {
  CHENNAI_PARKS,
  COOUM_CANAL,
  ELEVATED_DECKS,
  getBaseTerrainHeight,
  getCooumCenterY,
  getCooumHalfWidth,
  isInChennaiPark,
  isInCooumRiverWater,
} from './terrainHeight';
import {
  chunkKeyAtWorldPos,
  CORE_CITY_BOUNDS,
  EXPANDED_BAY_EAST_X,
  EXPANDED_SEA_START_Y,
  LEGACY_OFFSET_X,
  LEGACY_OFFSET_Y,
} from './worldCoords';
import { overlapsReservedCustomZone } from './madrasCustomWorld';

/**
 * cityGenerator.ts — Real-World 1987 Chennai (Madras) Road Network, Bridges, Zoning & Marina Beach
 *
 * Uses `SeededRng` exclusively (zero `Math.random()`) to build a geographically coherent
 * coastal Chennai city around the migrated hand-authored core districts (`marinaMap.json`):
 *  - Every North-South arterial splits cleanly at its named Cooum River bridge (zero submerged roads!).
 *  - Procedural avenues connect seamlessly into West Dock Road & North Bazaar Ring (zero dead-end gaps!).
 *  - Cooum River Estuary mouth opens cleanly into the Bay of Bengal under Napier Bridge (zero beach/palm
 *    clutter inside the river channel).
 *  - Strict zero building-road and zero building-water overlaps across all 8 Madras architectural typologies.
 *  - Finished Marina Beach vertical slice (promenade, Kannagi/Gandhi/Triumph of Labour monuments,
 *    beach vendor stalls, and kattumaram fishing boats).
 */

export function classifyOsmHighway(highwayTag: string): 'arterial' | 'collector' | 'local' | 'pedestrian' | null {
  switch (highwayTag) {
    case 'motorway':
    case 'trunk':
    case 'primary':
    case 'motorway_link':
    case 'trunk_link':
    case 'primary_link':
      return 'arterial';
    case 'secondary':
    case 'tertiary':
    case 'secondary_link':
    case 'tertiary_link':
      return 'collector';
    case 'residential':
    case 'unclassified':
    case 'service':
    case 'living_street':
      return 'local';
    case 'footway':
    case 'cycleway':
    case 'path':
    case 'pedestrian':
    case 'steps':
      return 'pedestrian';
    default:
      return null;
  }
}

/**
 * Filters procedural road candidates so OSM roads remain the single source of truth —
 * only gap-infill segments far from any existing OSM road AABB are retained.
 */
export function filterProceduralInfillWithoutOsmOverlap(
  proceduralRoads: readonly RoadSegment[],
  osmBounds: readonly { minX: number; minZ: number; maxX: number; maxZ: number }[],
  clearanceWu = 32
): RoadSegment[] {
  return proceduralRoads.filter((pr) => {
    for (let i = 0; i < osmBounds.length; i++) {
      const ob = osmBounds[i];
      if (
        pr.x < ob.maxX + clearanceWu &&
        pr.x + pr.w + clearanceWu > ob.minX &&
        pr.y < ob.maxZ + clearanceWu &&
        pr.y + pr.h + clearanceWu > ob.minZ
      ) {
        return false;
      }
    }
    return true;
  });
}

export interface CoastalMonumentProp {
  readonly id: string;
  readonly name: string;
  readonly style: 'kannagi' | 'gandhi' | 'triumph_labour';
  readonly x: number;
  readonly y: number;
  readonly yaw: number;
  readonly chunkKey: string;
}

export interface BeachVendorStallProp {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly yaw: number;
  readonly canopyHex: number;
  readonly accentHex: number;
  readonly chunkKey: string;
}

export interface KattumaramBoatProp {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly yaw: number;
  readonly length: number;
  readonly hullHex: number;
  readonly chunkKey: string;
}

export interface PromenadeSegmentProp {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly orientation: 'h' | 'v';
  readonly chunkKey: string;
}

export interface MarinaBeachVerticalSlice {
  readonly districtName: string;
  readonly monuments: CoastalMonumentProp[];
  readonly vendorStalls: BeachVendorStallProp[];
  readonly fishingBoats: KattumaramBoatProp[];
  readonly promenadeSegments: PromenadeSegmentProp[];
}

export interface GeneratedCityBundle {
  readonly roads: RoadSegment[];
  readonly buildings: BuildingRect[];
  readonly streetLamps: StreetLamp[];
  readonly palmTrees: PalmTreeSpot[];
  readonly marinaBeachSlice: MarinaBeachVerticalSlice;
  readonly typologyCounts: Record<MadrasBuildingTypology, number>;
}

const CITY_GEN_SEED = 19870815;

/**
 * Major East-West Chennai arterial road centerlines (wu).
 * `2480` aligns cleanly with `TrafficGraph.findRoadblockSiteAhead(1400, 2480, ...)`.
 */
const EW_ARTERIAL_CENTERS: readonly number[] = [
  1120,
  2480,
  4120,
  7480,
  9446, // Anna Salai Flyover corridor (y = 9380..9512)
  11240,
  12866, // Marina Coast Viaduct corridor (y = 12800..12932)
  14840, // Aligns directly with Core Spice Alley Ave (y = 14780..14900)
  16540, // Aligns directly with Core Harbour Row Ave (y = 16480..16600)
];

/**
 * Major North-South Chennai arterial road centerlines (wu).
 * Every single one crosses the Cooum River via a named engineered bridge in `ELEVATED_DECKS`.
 */
const NS_ARTERIAL_CENTERS: readonly number[] = [
  1240, // Koyambedu Arch Bridge
  3360, // Aminjikarai Bridge
  5706, // Cooum Canal Bridge
  8280, // Harris Bridge (Egmore)
  11006, // Triplicane / Walajah Canal Bridge
  12640, // Chepauk Canal Bridge
  14680, // Presidency Bridge -> links into Core Market Cross
  16720, // Napier Bridge -> Kamarajar Salai (Marina Beach Coastal Boulevard)
];

const ARTERIAL_NAMES_EW = [
  'Poonamallee High Rd',
  'Perambur Barracks Rd',
  'Kilpauk Garden Ave',
  'Nungambakkam High Rd',
  'Anna Salai (Mount Rd)',
  'Royapettah High Rd',
  'Lloyds Road (Avvai Shanmugam)',
  'Santhome Link Rd',
  'Adyar Estuary Rd',
];

const ARTERIAL_NAMES_NS = [
  'Vadapalani Ring Rd',
  'Kodambakkam Trunk Rd',
  'Chintadripet Bridge Rd',
  'Egmore Station Ave',
  'Triplicane High Rd',
  'Mylapore Tank Rd',
  'Cathedral Link Rd',
  'Kamarajar Salai (Marina Beach)',
];

const TYPOLOGY_PALETTES: Record<
  MadrasBuildingTypology,
  { roof: string; wall: string; minH: number; maxH: number }
> = {
  shophouse: { roof: '#343c44', wall: '#c7aa82', minH: 10, maxH: 18 },
  indo_saracenic: { roof: '#8a3529', wall: '#d6bc93', minH: 18, maxH: 30 },
  apartment: { roof: '#3c454e', wall: '#b8b2a2', minH: 16, maxH: 28 },
  warehouse: { roof: '#44525c', wall: '#66717a', minH: 8, maxH: 14 },
  temple_gopuram: { roof: '#b85a3a', wall: '#d9a459', minH: 22, maxH: 34 },
  cinema_hall: { roof: '#2d3142', wall: '#8f4c6e', minH: 14, maxH: 22 },
  slum_hut: { roof: '#5c4b3c', wall: '#85705c', minH: 3, maxH: 7 },
  tea_stall: { roof: '#4e636e', wall: '#946744', minH: 2, maxH: 5 },
};

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  pad = 0
): boolean {
  return (
    ax < bx + bw + pad &&
    ax + aw + pad > bx &&
    ay < by + bh + pad &&
    ay + ah + pad > by
  );
}

function resolveExpandedDistrict(x: number, y: number): DistrictId {
  const splitX = LEGACY_OFFSET_X + 2760;
  const splitY = LEGACY_OFFSET_Y + 2160;
  if (x < splitX && y >= splitY) return 'harbour_row';
  if (x < splitX && y < splitY) return 'old_town';
  if (x >= splitX && y < splitY) return 'film_street';
  return 'marina_hills';
}

function chooseMadrasTypology(
  x: number,
  y: number,
  w: number,
  h: number,
  rng: SeededRng
): MadrasBuildingTypology {
  const distToEast = EXPANDED_BAY_EAST_X - x;
  const distToSouth = EXPANDED_SEA_START_Y - y;
  const area = w * h;
  const roll = rng.next();

  // Coastal Marina Beach frontage (University of Madras / Chepauk / Presidency College Indo-Saracenic corridor)
  if (distToEast < 1650 && y < LEGACY_OFFSET_Y) {
    if (area > 22000 && roll < 0.48) return 'indo_saracenic';
    if (roll < 0.72) return 'apartment';
    if (roll < 0.88) return 'shophouse';
    return 'tea_stall';
  }

  // Mylapore Temple Quarter (east-central, north of core city)
  if (x > 11200 && x < 16200 && y > 8200 && y < 13800) {
    if (area > 22000 && roll < 0.26) return 'temple_gopuram';
    if (roll < 0.56) return 'shophouse';
    if (roll < 0.84) return 'apartment';
    return 'tea_stall';
  }

  // Anna Salai / Mount Road commercial spine: cinema palaces & Indo-Saracenic landmark offices
  if (y > 7600 && y < 12600 && x > 6200 && x < 12400) {
    if (area > 22000 && roll < 0.28) return 'cinema_hall';
    if (area > 20000 && roll < 0.52) return 'indo_saracenic';
    if (roll < 0.8) return 'shophouse';
    return 'apartment';
  }

  // Western Harbour & Industrial Royapuram godowns
  if ((x < 5200 && y > 10600) || (distToSouth < 2200 && x < LEGACY_OFFSET_X)) {
    if (area > 18000 && roll < 0.55) return 'warehouse';
    if (roll < 0.76) return 'shophouse';
    if (roll < 0.9) return 'slum_hut';
    return 'tea_stall';
  }

  // Cooum River banks: Chintadripet bazaars, tea stalls, workshops & riverside settlements
  if (Math.abs(y - getCooumCenterY(x)) < 940) {
    if (roll < 0.36) return 'slum_hut';
    if (roll < 0.58) return 'tea_stall';
    if (roll < 0.84) return 'shophouse';
    return 'warehouse';
  }

  // NW Kilpauk / Guindy rolling hills & residential suburbs
  if (roll < 0.36) return 'apartment';
  if (roll < 0.64) return 'shophouse';
  if (roll < 0.78) return 'indo_saracenic';
  if (roll < 0.88) return 'warehouse';
  if (roll < 0.94) return 'slum_hut';
  return 'tea_stall';
}

/**
 * Generates the deterministic Marina Beach + Surrounding Streets Vertical Slice,
 * cleanly parting the coastal promenade, beach stalls, and fishing boats around
 * the Cooum River estuary mouth under Napier Bridge.
 */
function buildMarinaBeachVerticalSlice(rng: SeededRng): MarinaBeachVerticalSlice {
  const monuments: CoastalMonumentProp[] = [];
  const vendorStalls: BeachVendorStallProp[] = [];
  const fishingBoats: KattumaramBoatProp[] = [];
  const promenadeSegments: PromenadeSegmentProp[] = [];

  const eastPromX = EXPANDED_BAY_EAST_X - 365;
  const eastSandX = EXPANDED_BAY_EAST_X - 185;
  const eastSurfX = EXPANDED_BAY_EAST_X - 74;

  const mouthY = getCooumCenterY(eastPromX);
  const mouthClearHalf = getCooumHalfWidth(eastPromX) + 120;

  // 1. East Coastal Promenade Walkway segments running north-south along Kamarajar Salai (parted cleanly at river mouth!)
  for (let py = 1280; py < EXPANDED_SEA_START_Y - 380; py += 1120) {
    let segY0 = py;
    let segY1 = Math.min(EXPANDED_SEA_START_Y - 380, py + 1080);
    // Clip cleanly away from Cooum River estuary mouth
    if (segY1 > mouthY - mouthClearHalf && segY0 < mouthY + mouthClearHalf) {
      if (segY0 < mouthY - mouthClearHalf - 240) {
        segY1 = mouthY - mouthClearHalf;
      } else if (segY1 > mouthY + mouthClearHalf + 240) {
        segY0 = mouthY + mouthClearHalf;
      } else {
        continue;
      }
    }
    const segH = segY1 - segY0;
    if (segH < 240) continue;
    promenadeSegments.push({
      id: `prom_east_${Math.round(segY0)}`,
      x: eastPromX,
      y: Math.round(segY0),
      w: 74,
      h: Math.round(segH),
      orientation: 'v',
      chunkKey: chunkKeyAtWorldPos(eastPromX + 37, segY0 + segH * 0.5),
    });
  }

  // South Beach Promenade Walkway (linking Harbour Row -> Lighthouse approach -> Marina Hills)
  const southPromY = EXPANDED_SEA_START_Y - 365;
  for (let px = LEGACY_OFFSET_X + 2600; px < EXPANDED_BAY_EAST_X - 360; px += 920) {
    const segW = Math.min(880, EXPANDED_BAY_EAST_X - 360 - px);
    if (segW < 240) continue;
    promenadeSegments.push({
      id: `prom_south_${px}`,
      x: px,
      y: southPromY,
      w: segW,
      h: 74,
      orientation: 'h',
      chunkKey: chunkKeyAtWorldPos(px + segW * 0.5, southPromY + 37),
    });
  }

  // 2. Iconic 1987 Madras Coastal Monument Statues (Kannagi, Gandhi, Triumph of Labour)
  const monumentSpecs: Array<{
    id: string;
    name: string;
    style: CoastalMonumentProp['style'];
    x: number;
    y: number;
    yaw: number;
  }> = [
    {
      id: 'monument_kannagi',
      name: 'Kannagi Coastal Statue',
      style: 'kannagi',
      x: eastPromX + 18,
      y: 12866,
      yaw: Math.PI,
    },
    {
      id: 'monument_gandhi',
      name: 'Mahatma Gandhi Promenade Statue',
      style: 'gandhi',
      x: eastPromX + 18,
      y: 14840,
      yaw: Math.PI,
    },
    {
      id: 'monument_triumph_labour',
      name: 'Triumph of Labour Coastal Monument',
      style: 'triumph_labour',
      x: eastPromX + 18,
      y: 9446,
      yaw: Math.PI,
    },
  ];
  for (const m of monumentSpecs) {
    monuments.push({
      ...m,
      chunkKey: chunkKeyAtWorldPos(m.x, m.y),
    });
  }

  // 3. Beach Vendor Stalls along dry Marina Beach sand (south of the Cooum estuary mouth)
  const canopyColors = [0xd9483b, 0x1d70b8, 0xe8a825, 0x258a5e, 0xc73c76];
  const accentColors = [0xfff2cc, 0xffd166, 0xe0f2fe, 0xfef3c7, 0xfce7f3];
  for (let i = 0; i < 18; i++) {
    const isSouth = i >= 12;
    const vx = isSouth
      ? LEGACY_OFFSET_X + 2780 + (i - 12) * 340 + rng.range(-24, 24)
      : eastSandX + rng.range(-36, 22);
    const vy = isSouth
      ? EXPANDED_SEA_START_Y - 210 + rng.range(-26, 24)
      : 8200 + i * 740 + rng.range(-48, 48);
    if (vx >= EXPANDED_BAY_EAST_X - 80 || vy >= EXPANDED_SEA_START_Y - 80) continue;
    if (isInCooumRiverWater(vx, vy, 90)) continue;
    vendorStalls.push({
      id: `beach_vendor_${i + 1}`,
      x: Math.round(vx),
      y: Math.round(vy),
      yaw: isSouth ? Math.PI * 0.5 + rng.range(-0.22, 0.22) : rng.range(-0.25, 0.25),
      canopyHex: canopyColors[i % canopyColors.length],
      accentHex: accentColors[i % accentColors.length],
      chunkKey: chunkKeyAtWorldPos(vx, vy),
    });
  }

  // 4. Kattumaram Fishing Boats angled along the sloped Marina Beach surf line
  const hullColors = [0x6e472b, 0x7c5334, 0x573b26, 0x455b66, 0x8a5a38];
  for (let i = 0; i < 14; i++) {
    const isSouth = i >= 9;
    const bx = isSouth
      ? LEGACY_OFFSET_X + 2860 + (i - 9) * 410 + rng.range(-35, 35)
      : eastSurfX + rng.range(-38, 16);
    const by = isSouth
      ? EXPANDED_SEA_START_Y - 82 + rng.range(-18, 18)
      : 7800 + i * 960 + rng.range(-70, 70);
    if (bx >= EXPANDED_BAY_EAST_X - 24 || by >= EXPANDED_SEA_START_Y - 24) continue;
    if (isInCooumRiverWater(bx, by, 70)) continue;
    fishingBoats.push({
      id: `kattumaram_${i + 1}`,
      x: Math.round(bx),
      y: Math.round(by),
      yaw: isSouth ? Math.PI * 0.5 + rng.range(-0.32, 0.32) : rng.range(-0.35, 0.35),
      length: Math.round(rng.range(48, 66)),
      hullHex: hullColors[i % hullColors.length],
      chunkKey: chunkKeyAtWorldPos(bx, by),
    });
  }

  return {
    districtName: 'Marina Beach + Surrounding Streets',
    monuments,
    vendorStalls,
    fishingBoats,
    promenadeSegments,
  };
}

/**
 * Deterministically generates all procedural roads, bridges, buildings, streetlamps, palm trees,
 * and the Marina Beach vertical slice around the migrated core city (`existingRoads`, `existingBuildings`).
 */
export function generateExpandedMadrasCity(
  existingRoads: readonly RoadSegment[],
  existingBuildings: readonly BuildingRect[]
): GeneratedCityBundle {
  const rng = new SeededRng(CITY_GEN_SEED);
  const roads: RoadSegment[] = [];
  const buildings: BuildingRect[] = [];
  const streetLamps: StreetLamp[] = [];
  const palmTrees: PalmTreeSpot[] = [];

  const typologyCounts: Record<MadrasBuildingTypology, number> = {
    shophouse: 0,
    indo_saracenic: 0,
    apartment: 0,
    warehouse: 0,
    temple_gopuram: 0,
    cinema_hall: 0,
    slum_hut: 0,
    tea_stall: 0,
  };

  const roadW = 188;
  const westLimit = 280;
  const northLimit = 280;
  const eastRoadLimit = EXPANDED_BAY_EAST_X - 510; // Inland of Marina Beach promenade
  const southRoadLimit = EXPANDED_SEA_START_Y - 460;

  // Core city perimeter road connections (West Dock Road at legacy x=220..340, North Bazaar Ring at legacy y=260..380)
  const coreWestConnectX = CORE_CITY_BOUNDS.minX + 260; // Plugs directly into West Dock Road!
  const coreNorthConnectY = CORE_CITY_BOUNDS.minY + 300; // Plugs directly into North Bazaar Ring!

  const pushRoad = (
    x: number,
    y: number,
    w: number,
    h: number,
    orientation: 'h' | 'v',
    name: string,
    roadClass: RoadHierarchyClass
  ) => {
    if (w < 44 || h < 44) return;
    roads.push({
      x: Math.round(x),
      y: Math.round(y),
      w: Math.round(w),
      h: Math.round(h),
      orientation,
      name,
      roadClass,
      isProcedural: true,
      chunkKey: chunkKeyAtWorldPos(x + w * 0.5, y + h * 0.5),
    });
  };

  // 1. Primary East-West Arterial Avenues (plugging seamlessly into Core West Dock Road in southern band!)
  EW_ARTERIAL_CENTERS.forEach((cy, idx) => {
    const y0 = cy - roadW * 0.5;
    const isCoreBandY = cy >= CORE_CITY_BOUNDS.minY - 120;
    const endX = isCoreBandY ? coreWestConnectX : eastRoadLimit;
    if (endX - westLimit > 320) {
      pushRoad(
        westLimit,
        y0,
        endX - westLimit,
        roadW,
        'h',
        ARTERIAL_NAMES_EW[idx % ARTERIAL_NAMES_EW.length],
        'arterial'
      );
    }
  });

  // 2. Primary North-South Arterial Avenues:
  //    - Split cleanly at every Cooum River bridge so ZERO flat roads ever submerge underwater!
  //    - Plug seamlessly into Core North Bazaar Ring in the eastern band!
  NS_ARTERIAL_CENTERS.forEach((cx, idx) => {
    const x0 = cx - roadW * 0.5;
    const isCoreBandX = cx >= CORE_CITY_BOUNDS.minX - 120;
    const endY = isCoreBandX ? coreNorthConnectY : southRoadLimit;
    const name = ARTERIAL_NAMES_NS[idx % ARTERIAL_NAMES_NS.length];

    const bridgeDeck = ELEVATED_DECKS.find(
      (d) => d.kind === 'bridge' && d.orientation === 'v' && Math.abs(d.x + d.w * 0.5 - cx) < 16
    );

    if (bridgeDeck) {
      // North approach segment stopping flush at the north bridge ramp
      const northEnd = bridgeDeck.y + 24;
      if (northEnd - northLimit > 160) {
        pushRoad(x0, northLimit, roadW, northEnd - northLimit, 'v', name, 'arterial');
      }
      // South approach segment starting flush from the south bridge ramp
      const southStart = bridgeDeck.y + bridgeDeck.h - 24;
      if (endY - southStart > 160) {
        pushRoad(x0, southStart, roadW, endY - southStart, 'v', name, 'arterial');
      }
    } else if (endY - northLimit > 320) {
      pushRoad(x0, northLimit, roadW, endY - northLimit, 'v', name, 'arterial');
    }
  });

  // 3. Elevated Bridges & Flyovers (all 8 named Cooum River bridges + Anna Salai Flyover + Marina Viaduct)
  for (const deck of ELEVATED_DECKS) {
    pushRoad(
      deck.x,
      deck.y,
      deck.w,
      deck.h,
      deck.orientation,
      deck.name,
      deck.kind === 'flyover' ? 'flyover' : 'bridge'
    );
  }

  // 4. Secondary Collector Streets & Bazaar Alleys subdividing macro-blocks (never crossing the Cooum River!)
  const collectorW = 124;
  const alleyW = 84;
  for (let yi = 0; yi < EW_ARTERIAL_CENTERS.length - 1; yi++) {
    const yTop = EW_ARTERIAL_CENTERS[yi] + roadW * 0.5;
    const yBot = EW_ARTERIAL_CENTERS[yi + 1] - roadW * 0.5;
    const blockH = yBot - yTop;
    if (blockH < 900) continue;

    // Never drop a collector street or alley across the Cooum River water channel
    const spansRiver =
      yTop < COOUM_CANAL.centerY + COOUM_CANAL.halfWidth + 240 &&
      yBot > COOUM_CANAL.centerY - COOUM_CANAL.halfWidth - 240;
    if (spansRiver) continue;

    const midY = (yTop + yBot) * 0.5;

    for (let xi = 0; xi < NS_ARTERIAL_CENTERS.length - 1; xi++) {
      const xLeft = NS_ARTERIAL_CENTERS[xi] + roadW * 0.5;
      const xRight = NS_ARTERIAL_CENTERS[xi + 1] - roadW * 0.5;
      const blockW = xRight - xLeft;
      if (blockW < 900) continue;

      // Skip hand-authored core quadrant
      if (
        rectsOverlap(
          xLeft,
          yTop,
          blockW,
          blockH,
          CORE_CITY_BOUNDS.minX - 80,
          CORE_CITY_BOUNDS.minY - 80,
          CORE_CITY_BOUNDS.maxX - CORE_CITY_BOUNDS.minX + 160,
          CORE_CITY_BOUNDS.maxY - CORE_CITY_BOUNDS.minY + 160
        )
      ) {
        continue;
      }

      const midX = (xLeft + xRight) * 0.5;
      // Preserve Island Grounds, Nageswara Rao Park & Guindy Reserve as unbroken green maidans
      if (isInChennaiPark(midX, midY, 120)) continue;

      const styleRoll = rng.next();
      if (styleRoll < 0.46) {
        if (!overlapsReservedCustomZone(xLeft - 12, midY - collectorW * 0.5, blockW + 24, collectorW, 18)) {
          pushRoad(
            xLeft - 12,
            midY - collectorW * 0.5,
            blockW + 24,
            collectorW,
            'h',
            `Cross Street ${yi + 1}-${xi + 1}`,
            'collector'
          );
        }
      } else if (styleRoll < 0.80) {
        // Staggered off-center bazaar lane so blocks read organically instead of a rigid checkerboard
        const laneOff = ((yi * 37 + xi * 53) % 3 - 1) * Math.min(180, blockW * 0.14);
        const laneX = Math.round(midX + laneOff);
        if (!overlapsReservedCustomZone(laneX - alleyW * 0.5, yTop - 12, alleyW, blockH + 24, 18)) {
          pushRoad(
            laneX - alleyW * 0.5,
            yTop - 12,
            alleyW,
            blockH + 24,
            'v',
            `Bazaar Lane ${yi + 1}-${xi + 1}`,
            'alley'
          );
        }
      } else if (styleRoll < 0.94 && blockW > 1300) {
        // Asymmetric T-spur street creating L-shaped neighborhood courtyards
        const spurW = Math.round(blockW * 0.58);
        const spurX = (yi + xi) % 2 === 0 ? xLeft - 12 : xRight - spurW + 12;
        if (!overlapsReservedCustomZone(spurX, midY - alleyW * 0.5, spurW, alleyW, 18)) {
          pushRoad(
            spurX,
            midY - alleyW * 0.5,
            spurW,
            alleyW,
            'h',
            `Mansion Spur ${yi + 1}-${xi + 1}`,
            'alley'
          );
        }
      }
    }
  }

  // Combined road list for strict zero-overlap verification
  const allRoads: RoadSegment[] = [...existingRoads, ...roads];

  const overlapsAnyRoad = (x: number, y: number, w: number, h: number, pad = 22): boolean => {
    for (let i = 0; i < allRoads.length; i++) {
      const r = allRoads[i];
      if (rectsOverlap(x, y, w, h, r.x, r.y, r.w, r.h, pad)) return true;
    }
    return false;
  };

  const overlapsAnyBuilding = (x: number, y: number, w: number, h: number, pad = 26): boolean => {
    for (let i = 0; i < existingBuildings.length; i++) {
      const b = existingBuildings[i];
      if (rectsOverlap(x, y, w, h, b.x, b.y, b.w, b.h, pad)) return true;
    }
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      if (rectsOverlap(x, y, w, h, b.x, b.y, b.w, b.h, pad)) return true;
    }
    return false;
  };

  // 5. Deterministic Lot Subdivision & 1987 Madras Typology Placement across all non-core macro-blocks
  let bldCounter = 0;
  for (let yi = 0; yi < EW_ARTERIAL_CENTERS.length - 1; yi++) {
    const yTop = EW_ARTERIAL_CENTERS[yi] + roadW * 0.5 + 34;
    const yBot = EW_ARTERIAL_CENTERS[yi + 1] - roadW * 0.5 - 34;
    if (yBot - yTop < 260) continue;

    for (let xi = 0; xi < NS_ARTERIAL_CENTERS.length - 1; xi++) {
      const xLeft = NS_ARTERIAL_CENTERS[xi] + roadW * 0.5 + 34;
      const xRight = NS_ARTERIAL_CENTERS[xi + 1] - roadW * 0.5 - 34;
      if (xRight - xLeft < 260) continue;

      // Leave the migrated hand-authored core city untouched
      if (
        rectsOverlap(
          xLeft,
          yTop,
          xRight - xLeft,
          yBot - yTop,
          CORE_CITY_BOUNDS.minX - 90,
          CORE_CITY_BOUNDS.minY - 90,
          CORE_CITY_BOUNDS.maxX - CORE_CITY_BOUNDS.minX + 180,
          CORE_CITY_BOUNDS.maxY - CORE_CITY_BOUNDS.minY + 180
        )
      ) {
        continue;
      }

      const blockPattern = (yi * 19 + xi * 31) % 4;
      const isWarehouseSector = (xLeft < 4200 && yTop > 10000) || (yTop < 2500 && xLeft > 11000);
      const cols = isWarehouseSector && blockPattern % 2 === 0
        ? 2
        : xRight - xLeft > 1220
          ? 3
          : blockPattern === 1 && xRight - xLeft > 980
            ? 3
            : 2;
      const rows = isWarehouseSector && blockPattern === 2
        ? 2
        : yBot - yTop > 1060
          ? 3
          : blockPattern === 3 && yBot - yTop > 880
            ? 3
            : 2;
      const cellW = (xRight - xLeft) / cols;
      const cellH = (yBot - yTop) / rows;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lotX0 = xLeft + c * cellW;
          const lotY0 = yTop + r * cellH;
          const padX = rng.range(16, 40);
          const padY = rng.range(16, 40);
          // Vary building footprints organically by district (large industrial sheds vs compact bazaars)
          const wBias = isWarehouseSector ? rng.range(0.84, 1.04) : rng.range(0.72, 0.96);
          const hBias = isWarehouseSector ? rng.range(0.78, 1.02) : rng.range(0.72, 0.96);
          const bw = Math.round(Math.min(340, Math.max(104, (cellW - padX * 2) * wBias)));
          const bh = Math.round(Math.min(280, Math.max(98, (cellH - padY * 2) * hBias)));
          // Stagger street-facing setback so rooflines & block edges break up organically
          const jitterX = Math.max(-20, Math.min(20, (cellW - bw) * 0.25));
          const jitterY = Math.max(-20, Math.min(20, (cellH - bh) * 0.25));
          const bx = Math.round(lotX0 + (cellW - bw) * 0.5 + rng.range(-jitterX, jitterX));
          const by = Math.round(lotY0 + (cellH - bh) * 0.5 + rng.range(-jitterY, jitterY));

          const cx = bx + bw * 0.5;
          const cy = by + bh * 0.5;

          // Keep buildings safely inland of Marina Beach promenade & well clear of Cooum River embankments
          if (bx + bw > EXPANDED_BAY_EAST_X - 490) continue;
          if (by + bh > EXPANDED_SEA_START_Y - 460) continue;
          if (isInCooumRiverWater(cx, cy, bh * 0.5 + 115)) continue;
          if (isInChennaiPark(cx, cy, 55)) continue;
          if (getBaseTerrainHeight(cx, cy) < 3.5) continue;

          // Leave occasional open courtyards / corner plazas (3% chance)
          if (rng.next() < 0.03) continue;

          if (overlapsReservedCustomZone(bx, by, bw, bh, 24)) continue;
          if (overlapsAnyRoad(bx, by, bw, bh, 24)) continue;
          if (overlapsAnyBuilding(bx, by, bw, bh, 26)) continue;

          const typology = chooseMadrasTypology(cx, cy, bw, bh, rng);
          const pal = TYPOLOGY_PALETTES[typology];
          const heightOffset = Math.round(rng.range(pal.minH, pal.maxH));
          const district = resolveExpandedDistrict(cx, cy);
          bldCounter++;
          typologyCounts[typology]++;

          buildings.push({
            id: `proc_${typology}_${bldCounter}`,
            x: bx,
            y: by,
            w: bw,
            h: bh,
            district,
            roofColor: pal.roof,
            wallColor: pal.wall,
            heightOffset,
            isTeaStall: typology === 'tea_stall',
            hasPosters: typology === 'cinema_hall' || typology === 'shophouse',
            isProcedural: true,
            typology,
            chunkKey: chunkKeyAtWorldPos(cx, cy),
          });
        }
      }
    }
  }

  // Guarantee all 8 Madras typologies appear at least once
  const allTypologies: readonly MadrasBuildingTypology[] = [
    'shophouse',
    'indo_saracenic',
    'apartment',
    'warehouse',
    'temple_gopuram',
    'cinema_hall',
    'slum_hut',
    'tea_stall',
  ];
  for (let i = 0; i < allTypologies.length; i++) {
    const t = allTypologies[i];
    if (typologyCounts[t] === 0 && buildings.length > i) {
      const target = buildings[i];
      const prev = target.typology ?? 'shophouse';
      typologyCounts[prev] = Math.max(0, typologyCounts[prev] - 1);
      target.typology = t;
      target.roofColor = TYPOLOGY_PALETTES[t].roof;
      target.wallColor = TYPOLOGY_PALETTES[t].wall;
      target.isTeaStall = t === 'tea_stall';
      typologyCounts[t]++;
    }
  }

  // 6. Procedural Streetlamps along major expanded arterials & bridges (never planted inside river water!)
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (r.roadClass === 'alley') continue;
    const isMarinaCoastal = r.name.includes('Marina') || r.name.includes('Kamarajar') || r.name.includes('Napier');
    const isElevated = r.roadClass === 'bridge' || r.roadClass === 'flyover';
    const step = isElevated ? 340 : isMarinaCoastal ? 340 : 540;
    if (r.orientation === 'h') {
      for (let lx = r.x + 160; lx < r.x + r.w - 140; lx += step) {
        const ly = isElevated ? r.y + 8 : r.y - 16;
        if (ly > 160 && ly < EXPANDED_SEA_START_Y - 120 && (isElevated || !isInCooumRiverWater(lx, ly, 24))) {
          streetLamps.push({
            x: Math.round(lx),
            y: Math.round(ly),
            color: isMarinaCoastal ? '#ffd384' : '#ffb35c',
          });
        }
      }
    } else {
      for (let ly = r.y + 160; ly < r.y + r.h - 140; ly += step) {
        const lx = isElevated ? r.x + r.w - 8 : r.x + r.w + 16;
        if (lx > 160 && lx < EXPANDED_BAY_EAST_X - 100 && (isElevated || !isInCooumRiverWater(lx, ly, 24))) {
          streetLamps.push({
            x: Math.round(lx),
            y: Math.round(ly),
            color: isMarinaCoastal ? '#ffd384' : '#ffb35c',
          });
        }
      }
    }
  }

  // 7. Coastal Coconut Palms lining Marina Beach Promenade, Cooum embankments & NW hills (strictly clear of river!)
  const eastPalmX = EXPANDED_BAY_EAST_X - 420;
  for (let py = 1100; py < EXPANDED_SEA_START_Y - 420; py += 210) {
    const px = eastPalmX + rng.range(-18, 22);
    if (isInCooumRiverWater(px, py, 95)) continue;
    if (!overlapsAnyRoad(px - 16, py - 16, 32, 32, 8)) {
      palmTrees.push({
        x: Math.round(px),
        y: Math.round(py + rng.range(-24, 24)),
        r: Math.round(rng.range(18, 26)),
        isProcedural: true,
        chunkKey: chunkKeyAtWorldPos(px, py),
      });
    }
  }
  // South Marina Beach palms (Lighthouse approach boulevard)
  for (let px = LEGACY_OFFSET_X + 2620; px < EXPANDED_BAY_EAST_X - 400; px += 230) {
    const py = EXPANDED_SEA_START_Y - 418 + rng.range(-14, 16);
    if (!overlapsAnyRoad(px - 16, py - 16, 32, 32, 8)) {
      palmTrees.push({
        x: Math.round(px),
        y: Math.round(py),
        r: Math.round(rng.range(19, 27)),
        isProcedural: true,
        chunkKey: chunkKeyAtWorldPos(px, py),
      });
    }
  }
  // Scenic riverside palms lining the north & south Cooum embankments
  for (let rx = 420; rx < EXPANDED_BAY_EAST_X - 680; rx += 380) {
    const rcy = getCooumCenterY(rx);
    const rhw = getCooumHalfWidth(rx);
    for (const side of [-1, 1]) {
      const py = Math.round(rcy + side * (rhw + 130 + rng.range(10, 38)));
      const px = Math.round(rx + rng.range(-45, 45));
      if (getBaseTerrainHeight(px, py) < 5) continue;
      if (overlapsReservedCustomZone(px - 24, py - 24, 48, 48, 24)) continue;
      if (overlapsAnyRoad(px - 22, py - 22, 44, 44, 14)) continue;
      if (overlapsAnyBuilding(px - 22, py - 22, 44, 44, 16)) continue;
      palmTrees.push({
        x: px,
        y: py,
        r: Math.round(rng.range(17, 25)),
        isProcedural: true,
        chunkKey: chunkKeyAtWorldPos(px, py),
      });
    }
  }
  // Scattered palms across NW hills & residential boulevards
  for (let i = 0; i < 65; i++) {
    const px = Math.round(rng.range(480, EXPANDED_BAY_EAST_X - 640));
    const py = Math.round(rng.range(480, EXPANDED_SEA_START_Y - 580));
    if (px >= CORE_CITY_BOUNDS.minX - 60 && py >= CORE_CITY_BOUNDS.minY - 60) {
      continue;
    }
    if (isInCooumRiverWater(px, py, 95)) continue;
    if (getBaseTerrainHeight(px, py) < 5) continue;
    if (overlapsReservedCustomZone(px - 24, py - 24, 48, 48, 16)) continue;
    if (overlapsAnyRoad(px - 22, py - 22, 44, 44, 12)) continue;
    if (overlapsAnyBuilding(px - 22, py - 22, 44, 44, 14)) continue;
    palmTrees.push({
      x: px,
      y: py,
      r: Math.round(rng.range(16, 25)),
      isProcedural: true,
      chunkKey: chunkKeyAtWorldPos(px, py),
    });
  }

  // Lush shaded tropical palm groves inside Island Grounds, Nageswara Rao Park & Guindy Reserve
  for (const park of CHENNAI_PARKS) {
    const pCx = park.x + park.w * 0.5;
    const pCy = park.y + park.h * 0.5;
    const ringCount = 16;
    const ringRx = park.w * 0.34;
    const ringRy = park.h * 0.34;
    for (let k = 0; k < ringCount; k++) {
      const ang = (k / ringCount) * Math.PI * 2;
      const gx = Math.round(pCx + Math.cos(ang) * ringRx + rng.range(-48, 48));
      const gy = Math.round(pCy + Math.sin(ang) * ringRy + rng.range(-48, 48));
      if (overlapsReservedCustomZone(gx - 20, gy - 20, 40, 40, 18)) continue;
      if (overlapsAnyRoad(gx - 18, gy - 18, 36, 36, 14)) continue;
      palmTrees.push({
        x: gx,
        y: gy,
        r: Math.round(rng.range(20, 29)),
        isProcedural: true,
        chunkKey: chunkKeyAtWorldPos(gx, gy),
      });
    }
  }

  // 8. Marina Beach + Surrounding Streets Vertical Slice
  const marinaBeachSlice = buildMarinaBeachVerticalSlice(rng);

  return {
    roads,
    buildings,
    streetLamps,
    palmTrees,
    marinaBeachSlice,
    typologyCounts,
  };
}
