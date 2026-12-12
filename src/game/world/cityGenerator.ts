import type { PalmTreeSpot, RoadHierarchyClass, RoadSegment } from '../mapLoader';
import { SeededRng } from '../rng';
import type { BuildingRect, DistrictId, MadrasBuildingTypology, StreetLamp } from '../types';
import { COOUM_CANAL, ELEVATED_DECKS, getBaseTerrainHeight } from './terrainHeight';
import {
  chunkKeyAtWorldPos,
  CORE_CITY_BOUNDS,
  EXPANDED_BAY_EAST_X,
  EXPANDED_SEA_START_Y,
  LEGACY_OFFSET_X,
  LEGACY_OFFSET_Y,
} from './worldCoords';

/**
 * cityGenerator.ts — Stage 1 Deterministic 1987 Madras Procedural City & Marina Beach Vertical Slice
 *
 * Uses `SeededRng` exclusively (zero `Math.random()`) to populate the expanded
 * 1,536 m × 1,536 m (20,736 × 20,736 wu) Madras city surrounding the migrated hand-authored
 * core districts (`marinaMap.json`):
 *  - Road hierarchy: wide arterial avenues, collector side streets, bazaar alleys,
 *    the Anna Salai Flyover, and the Cooum Canal & Triplicane bridges.
 *  - Lot subdivision with strict road & core clearance (guaranteed ZERO building-road overlaps).
 *  - Authentic 1987 Madras building typologies:
 *    `shophouse`, `indo_saracenic`, `apartment`, `warehouse`, `temple_gopuram`,
 *    `cinema_hall`, `slum_hut`, `tea_stall`.
 *  - VERTICAL SLICE: "Marina Beach + Surrounding Streets" coastal district featuring
 *    raised promenade esplanade, Kannagi-style & Gandhi-style coastal monument statues,
 *    18 sundal/bhajji/balloon beach vendor stalls, 14 kattumaram fishing boats on the sloped sand,
 *    and palm-lined Lighthouse approach boulevard.
 */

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
 * Major East-West arterial road centerlines (wu).
 * Note: `2480` aligns cleanly with `TrafficGraph.findRoadblockSiteAhead(1400, 2480, ...)`
 * so existing living-world roadblock tests remain 100% valid on the expanded city grid.
 */
const EW_ARTERIAL_CENTERS: readonly number[] = [
  1120,
  2480,
  4120,
  7480,
  9446, // aligns with Anna Salai Flyover corridor (y = 9380..9512)
  11240,
  12866, // aligns with Marina Coast Viaduct corridor (y = 12800..12932)
  14880,
  16320,
];

/**
 * Major North-South arterial road centerlines (wu).
 */
const NS_ARTERIAL_CENTERS: readonly number[] = [
  1240,
  3360,
  5706, // aligns with Cooum Canal Bridge (x = 5640..5772)
  8280,
  11006, // aligns with Triplicane Canal Bridge (x = 10940..11072)
  12640, // Western collector boulevard bordering core city
  14680,
  16720, // Marina Beach Kamarajar Salai coastal boulevard!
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
  shophouse: { roof: '#2a333d', wall: '#5c4b3b', minH: 10, maxH: 18 },
  indo_saracenic: { roof: '#7c3228', wall: '#c9a679', minH: 18, maxH: 30 },
  apartment: { roof: '#2e3842', wall: '#8f8b80', minH: 16, maxH: 28 },
  warehouse: { roof: '#34414a', wall: '#46525c', minH: 8, maxH: 14 },
  temple_gopuram: { roof: '#b55638', wall: '#c9934c', minH: 22, maxH: 34 },
  cinema_hall: { roof: '#232938', wall: '#6e3a59', minH: 14, maxH: 22 },
  slum_hut: { roof: '#4d4136', wall: '#6e5c4a', minH: 3, maxH: 7 },
  tea_stall: { roof: '#4f5d66', wall: '#785032', minH: 2, maxH: 5 },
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

  // Coastal Marina Beach frontage: Indo-Saracenic heritage buildings, apartments & coastal kuppam huts
  if (distToEast < 1650 && y < LEGACY_OFFSET_Y) {
    if (area > 22000 && roll < 0.42) return 'indo_saracenic';
    if (roll < 0.68) return 'apartment';
    if (roll < 0.85) return 'shophouse';
    return 'tea_stall';
  }

  // Mylapore Temple Quarter (east-central, north of core city)
  if (x > 11200 && x < 16200 && y > 8200 && y < 13800) {
    if (area > 24000 && roll < 0.24) return 'temple_gopuram';
    if (roll < 0.56) return 'shophouse';
    if (roll < 0.82) return 'apartment';
    return 'tea_stall';
  }

  // Anna Salai / Film Street northern commercial corridor: cinema palaces & Indo-Saracenic offices
  if (y > 7600 && y < 12600 && x > 6200 && x < 12400) {
    if (area > 22000 && roll < 0.26) return 'cinema_hall';
    if (area > 20000 && roll < 0.48) return 'indo_saracenic';
    if (roll < 0.78) return 'shophouse';
    return 'apartment';
  }

  // Western Harbour & Industrial Royapuram godowns
  if ((x < 5200 && y > 10600) || (distToSouth < 2200 && x < LEGACY_OFFSET_X)) {
    if (area > 18000 && roll < 0.55) return 'warehouse';
    if (roll < 0.76) return 'shophouse';
    if (roll < 0.9) return 'slum_hut';
    return 'tea_stall';
  }

  // Cooum Canal banks: dense huts, tea stalls & bazaars
  if (Math.abs(y - COOUM_CANAL.centerY) < 920) {
    if (roll < 0.45) return 'slum_hut';
    if (roll < 0.65) return 'tea_stall';
    if (roll < 0.85) return 'shophouse';
    return 'warehouse';
  }

  // NW rolling hills & residential suburbs
  if (roll < 0.34) return 'apartment';
  if (roll < 0.62) return 'shophouse';
  if (roll < 0.76) return 'indo_saracenic';
  if (roll < 0.86) return 'warehouse';
  if (roll < 0.94) return 'slum_hut';
  return 'tea_stall';
}

/**
 * Generates the deterministic Marina Beach + Surrounding Streets Vertical Slice:
 * coastal promenade esplanade, Kannagi-style & Gandhi-style bronze monuments,
 * beach vendor stalls, and kattumaram fishing boats angled on the sandy slope.
 */
function buildMarinaBeachVerticalSlice(rng: SeededRng): MarinaBeachVerticalSlice {
  const monuments: CoastalMonumentProp[] = [];
  const vendorStalls: BeachVendorStallProp[] = [];
  const fishingBoats: KattumaramBoatProp[] = [];
  const promenadeSegments: PromenadeSegmentProp[] = [];

  const eastPromX = EXPANDED_BAY_EAST_X - 365; // raised granite promenade overlooking east sand
  const eastSandX = EXPANDED_BAY_EAST_X - 185;
  const eastSurfX = EXPANDED_BAY_EAST_X - 74;

  // 1. East Coastal Promenade Walkway segments running north-south along Kamarajar Salai
  for (let py = 1280; py < EXPANDED_SEA_START_Y - 380; py += 1200) {
    const segH = Math.min(1160, EXPANDED_SEA_START_Y - 380 - py);
    if (segH < 240) continue;
    promenadeSegments.push({
      id: `prom_east_${py}`,
      x: eastPromX,
      y: py,
      w: 74,
      h: segH,
      orientation: 'v',
      chunkKey: chunkKeyAtWorldPos(eastPromX + 37, py + segH * 0.5),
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
      y: 12866, // Marina Coast Viaduct meets Kamarajar Salai
      yaw: Math.PI, // Facing inland west toward the city
    },
    {
      id: 'monument_gandhi',
      name: 'Mahatma Gandhi Promenade Statue',
      style: 'gandhi',
      x: eastPromX + 18,
      y: 14880, // Santhome / Marina Beach junction
      yaw: Math.PI,
    },
    {
      id: 'monument_triumph_labour',
      name: 'Triumph of Labour Coastal Monument',
      style: 'triumph_labour',
      x: eastPromX + 18,
      y: 9446, // Anna Salai / Marina Beach northern gateway
      yaw: Math.PI,
    },
  ];
  for (const m of monumentSpecs) {
    monuments.push({
      ...m,
      chunkKey: chunkKeyAtWorldPos(m.x, m.y),
    });
  }

  // 3. Beach Vendor Stalls (sundal, mirchi bhajji, balloon & tender-coconut carts along sand edge)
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
 * Deterministically generates all procedural roads, buildings, streetlamps, palm trees,
 * elevated flyover/bridge roads, and the Marina Beach vertical slice around the migrated
 * core city (`existingRoads`, `existingBuildings`).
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

  const roadW = 132;
  const westLimit = 280;
  const northLimit = 280;
  const eastRoadLimit = EXPANDED_BAY_EAST_X - 520; // Stop roads inland of Marina Beach promenade
  const southRoadLimit = EXPANDED_SEA_START_Y - 460;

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

  // 1. Primary East-West Arterial Avenues (stopping cleanly at core city western edge when y >= CORE_CITY_BOUNDS.minY)
  EW_ARTERIAL_CENTERS.forEach((cy, idx) => {
    const y0 = cy - roadW * 0.5;
    const isCoreBandY = cy >= CORE_CITY_BOUNDS.minY - 140;
    const endX = isCoreBandY ? CORE_CITY_BOUNDS.minX - 60 : eastRoadLimit;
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

  // 2. Primary North-South Arterial Avenues (stopping cleanly at core city northern edge when x >= CORE_CITY_BOUNDS.minX)
  NS_ARTERIAL_CENTERS.forEach((cx, idx) => {
    const x0 = cx - roadW * 0.5;
    const isCoreBandX = cx >= CORE_CITY_BOUNDS.minX - 140;
    const endY = isCoreBandX ? CORE_CITY_BOUNDS.minY - 60 : southRoadLimit;
    if (endY - northLimit > 320) {
      pushRoad(
        x0,
        northLimit,
        roadW,
        endY - northLimit,
        'v',
        ARTERIAL_NAMES_NS[idx % ARTERIAL_NAMES_NS.length],
        'arterial'
      );
    }
  });

  // 3. Elevated Flyover & Canal Bridge Deck Roads (registered in ROADS so TrafficGraph & NavGrid traverse them!)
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

  // 4. Secondary Collector Streets & Bazaar Alleys subdividing selected macro-blocks
  const collectorW = 88;
  const alleyW = 56;
  for (let yi = 0; yi < EW_ARTERIAL_CENTERS.length - 1; yi++) {
    const yTop = EW_ARTERIAL_CENTERS[yi] + roadW * 0.5;
    const yBot = EW_ARTERIAL_CENTERS[yi + 1] - roadW * 0.5;
    const blockH = yBot - yTop;
    if (blockH < 900) continue;

    // Skip placing E-W collector inside the Cooum Canal water channel
    const midY = (yTop + yBot) * 0.5;
    if (Math.abs(midY - COOUM_CANAL.centerY) < COOUM_CANAL.halfWidth + 240) continue;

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
      const styleRoll = rng.next();
      if (styleRoll < 0.55) {
        // Horizontal collector street connecting the two N-S arterials
        pushRoad(
          xLeft - 12,
          midY - collectorW * 0.5,
          blockW + 24,
          collectorW,
          'h',
          `Cross Street ${yi + 1}-${xi + 1}`,
          'collector'
        );
      } else if (styleRoll < 0.85) {
        // Vertical bazaar alley connecting the two E-W arterials
        pushRoad(
          midX - alleyW * 0.5,
          yTop - 12,
          alleyW,
          blockH + 24,
          'v',
          `Bazaar Lane ${yi + 1}-${xi + 1}`,
          'alley'
        );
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

      // Subdivide each macro-block into a deterministic 3×2 or 2×2 lot grid (dense urban Madras feel without blowing draw budgets)
      const cols = xRight - xLeft > 1650 ? 3 : 2;
      const rows = yBot - yTop > 1350 ? 3 : 2;
      const cellW = (xRight - xLeft) / cols;
      const cellH = (yBot - yTop) / rows;

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const lotX0 = xLeft + c * cellW;
          const lotY0 = yTop + r * cellH;
          const padX = rng.range(38, 72);
          const padY = rng.range(38, 72);
          const bw = Math.round(Math.min(340, Math.max(118, cellW - padX * 2)));
          const bh = Math.round(Math.min(280, Math.max(108, cellH - padY * 2)));
          const bx = Math.round(lotX0 + (cellW - bw) * 0.5 + rng.range(-14, 14));
          const by = Math.round(lotY0 + (cellH - bh) * 0.5 + rng.range(-14, 14));

          const cx = bx + bw * 0.5;
          const cy = by + bh * 0.5;

          // Keep buildings safely inland of Marina Beach promenade & out of Cooum Canal
          if (bx + bw > EXPANDED_BAY_EAST_X - 490) continue;
          if (by + bh > EXPANDED_SEA_START_Y - 460) continue;
          if (
            cx >= COOUM_CANAL.minX &&
            cx <= COOUM_CANAL.maxX &&
            Math.abs(cy - COOUM_CANAL.centerY) < COOUM_CANAL.halfWidth + bh * 0.5 + 85
          ) {
            continue;
          }
          if (getBaseTerrainHeight(cx, cy) < 2) continue;

          // Leave occasional open courtyards / maidans (14% chance)
          if (rng.next() < 0.14) continue;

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

  // Guarantee all 8 Madras typologies appear at least once even if seed weights shift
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

  // 6. Procedural Streetlamps along major expanded arterials & Marina Beach Kamarajar Salai
  for (let i = 0; i < roads.length; i++) {
    const r = roads[i];
    if (r.roadClass === 'alley') continue;
    const isMarinaCoastal = r.name.includes('Marina') || r.name.includes('Kamarajar');
    const step = isMarinaCoastal ? 340 : 540;
    if (r.orientation === 'h') {
      for (let lx = r.x + 160; lx < r.x + r.w - 140; lx += step) {
        const ly = r.y - 16;
        if (ly > 160 && ly < EXPANDED_SEA_START_Y - 120) {
          streetLamps.push({
            x: Math.round(lx),
            y: Math.round(ly),
            color: isMarinaCoastal ? '#ffd384' : '#ffb35c',
          });
        }
      }
    } else {
      for (let ly = r.y + 160; ly < r.y + r.h - 140; ly += step) {
        const lx = r.x + r.w + 16;
        if (lx > 160 && lx < EXPANDED_BAY_EAST_X - 100) {
          streetLamps.push({
            x: Math.round(lx),
            y: Math.round(ly),
            color: isMarinaCoastal ? '#ffd384' : '#ffb35c',
          });
        }
      }
    }
  }

  // 7. Coastal Coconut Palms lining Marina Beach Promenade, Cooum banks & NW Hills
  const eastPalmX = EXPANDED_BAY_EAST_X - 420;
  for (let py = 1100; py < EXPANDED_SEA_START_Y - 420; py += 210) {
    const px = eastPalmX + rng.range(-18, 22);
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
  // Scattered palms along Cooum Canal banks & NW hills
  for (let i = 0; i < 65; i++) {
    const px = Math.round(rng.range(480, EXPANDED_BAY_EAST_X - 640));
    const py = Math.round(rng.range(480, EXPANDED_SEA_START_Y - 580));
    if (
      px >= CORE_CITY_BOUNDS.minX - 60 &&
      py >= CORE_CITY_BOUNDS.minY - 60
    ) {
      continue;
    }
    if (getBaseTerrainHeight(px, py) < 5) continue;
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
