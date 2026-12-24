import type { ChennaiGeoMeta, OsmBuildingFootprint, OsmRoadClass, OsmRoadPolyline } from './chennaiGeoLoader';
import {
  type ChennaiPeriod,
  DEFAULT_CHENNAI_PERIOD,
  computeTncdbrEnvelope,
} from './chennaiPeriodData';
import { isHeritageNonConformingZone, maxBuildingHeightMeters } from './tncdbrRules';
import { chennaiLatLonToMacroWorld, REAL_CHENNAI_POIS } from './worldCoords';

const HERO_LANDMARK_COORDS = [
  chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.kapaleeshwarar.lat, REAL_CHENNAI_POIS.kapaleeshwarar.lon),
  chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.marinaBeach.lat, REAL_CHENNAI_POIS.marinaBeach.lon),
  chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.egmoreStation.lat, REAL_CHENNAI_POIS.egmoreStation.lon),
];

function overlapsHeroLandmarkZone(x: number, z: number, w: number, d: number): boolean {
  const cx = x + w * 0.5;
  const cz = z + d * 0.5;
  for (let i = 0; i < HERO_LANDMARK_COORDS.length; i++) {
    const lm = HERO_LANDMARK_COORDS[i];
    if (Math.hypot(cx - lm.x, cz - lm.z) < 65) return true;
  }
  return false;
}

/**
 * chennaiBuildings.ts — OSM Building Archetypes, Extrusion & Real Landmark Anchoring
 *
 * Converts OSM footprints from `buildings.bin` into terrain-snapped building extrusions
 * with 12 authentic 1987 Chennai architectural archetypes, road-facing yaw alignment,
 * regional roof variants, Tamil + English ground-floor storefronts, and hero GLB
 * landmark placement descriptors with courtyard clearance radii.
 */

export type BuildingArchetypeId =
  | 'madras_terrace_house'
  | 'shophouse_george_town'
  | 'it_glass_tower'
  | 'concrete_apartment_block'
  | 'colonial_heritage_hall'
  | 'dravidian_temple_gopuram'
  | 'mosque_minaret'
  | 'church_spire'
  | 'warehouse_godown'
  | 'slum_cluster_hut'
  | 'hospital_school_block'
  | 'cinema_marquee_hall';

export type RoofVariantId = 'flat_parapet' | 'pitched_terracotta' | 'water_tank_terrace' | 'gopuram_crown' | 'corrugated_gable';

export const CHENNAI_STOREFRONT_NAMES: readonly string[] = [
  'Sri Murugan Coffee · ஸ்ரீ முருகன் காபி',
  'Madras Silks · மெட்ராஸ் சில்க்ஸ்',
  'Kannan Textiles · கண்ணன் ஜவுளி',
  'Lakshmi Pharmacy · லக்ஷ்மி மருந்தகம்',
  'Bazaar Cycles · பஜார் சைக்கிள்',
  'Deccan Radios · டெக்கான் ரேடியோஸ்',
  'Ananda Bhavan · ஆனந்த பவன்',
  'Raja Sweets · ராஜா இனிப்பகம்',
  'Surya Opticians · சூர்யா கண்ணாடி',
  'Velan Stores · வேலன் ஸ்டோர்ஸ்',
  'Marina Bakery · மெரினா பேக்கரி',
  'Ganesh Press · கணேஷ் அச்சகம்',
  'Kaveri Lodge · காவேரி லாட்ஜ்',
  'Pallava Book House · பல்லவ புத்தகம்',
  'Natraj Footwear · நட்ராஜ் காலணி',
  'Saraswati Music · சரஸ்வதி இசை',
  'Kumaran Hardware · குமரன் ஹார்டுவேர்',
  'Devi Cinema · தேவி சினிமா',
  'Satyam Video · சத்யம் வீடியோ',
  'Mount Road Tailors · டெய்லர்ஸ்',
  'Balaji Jewellery · பாலாஜி நகைக்கடை',
  'Thangam Provisions · தங்கம் மளிகை',
  'Shree Auto Works · ஸ்ரீ ஆட்டோ ஒர்க்ஸ்',
  'Vasanth Watches · வசந்த் வாட்ச்',
  'Narmada Tiffin · நர்மதா டிபன்',
  'Geetha Tailoring · கீதா தையலகம்',
  'Madras Cold Drinks · குளிர்பானம்',
  'Parrys Hardware · பாரிஸ் ஹார்டுவேர்',
  'Chola Spices · சோழா மசாலா',
  'Mylapore Flowers · மயிலாப்பூர் பூக்கடை',
  'Adyar Juice Centre · அடையாறு பழரசம்',
  'T.Nagar Bangles · தி.நகர் வளையல்',
  'Central Photo Studio · போட்டோ ஸ்டுடியோ',
  'Royapettah Tea · ராயப்பேட்டை டீ',
  'Egmore Stationery · எழும்பூர் ஸ்டேஷனரி',
  'Triplicane Mess · திருவல்லிக்கேணி மெஸ்',
  'Kodambakkam Films · கோடம்பாக்கம் பிலிம்ஸ்',
  'Guindy Tools · கிண்டி டூல்ஸ்',
  'Nungambakkam Florist · பூக்கடை',
  'Alwarpet Tyres · ஆழ்வார்பேட்டை டயர்',
  'Thiruvanmiyur Grocers · மளிகை',
  'Besant Bakery · பெசன்ட் பேக்கரி',
  'Santhome Fish Mart · சாந்தோம் மீன்',
  'Chintadripet Brass · பித்தளை பாத்திரம்',
  'Mint Street Gold · மின்ட் தங்கம்',
  'Sowcarpet Sarees · சௌகார்பேட்டை சேலை',
  'Perambur Bakery · பெரம்பூர் பேக்கரி',
  'Vadapalani Studio · வடபழனி ஸ்டுடியோ',
  'Velachery Timber · வேளச்சேரி மரம்',
  'Aminjikarai Tea · அமைந்தகரை டீ',
  'Chepauk Sports · சேப்பாக்கம் ஸ்போர்ட்ஸ்',
  'Purasawalkam Medical · மருத்துவம்',
  'Tambaram Travels · தாம்பரம் டிராவல்ஸ்',
  'Porur Paint House · போரூர் பெயிண்ட்',
  'Washermanpet Looms · தறி கூடம்',
  'Royapuram Ice · ராயபுரம் ஐஸ்',
  'Harbour Cargo · துறைமுக சரக்கு',
  'Coromandel Paints · கோரமண்டல்',
  'Sangeetha Lodge · சங்கீதா லாட்ஜ்',
  'Bharath Cycles · பாரத் சைக்கிள்',
];

export type NearestRoadLookup = (
  cx: number,
  cz: number
) => { widthMeters: number; yawRad: number; roadClass: OsmRoadClass; name: string } | null;

export interface ExtrudedOsmBuilding {
  readonly id: string;
  readonly cx: number;
  readonly cz: number;
  readonly groundY: number;
  readonly w: number;
  readonly d: number;
  readonly heightWu: number;
  readonly heightWu1987: number;
  readonly heightWu2026: number;
  readonly levels: number;
  readonly isCore: boolean;
  readonly useReservedCustomLandmark: boolean;
  readonly archetype: BuildingArchetypeId;
  readonly yawRad: number;
  readonly roofVariant: RoofVariantId;
  readonly storefrontName: string | null;
  readonly storefrontIndex: number;
  readonly nearestRoadClass: OsmRoadClass | null;
  readonly tncdbrCapApplied: boolean;
  readonly source: 'osm' | 'generated';
  readonly heritageNonConforming: boolean;
}

export interface RealLandmarkMatch {
  readonly key: string;
  readonly name: string;
  readonly assetId: string;
  readonly lat: number;
  readonly lon: number;
  readonly x: number;
  readonly z: number;
  readonly yawRad: number;
  readonly scale: number;
  readonly footprintW: number;
  readonly footprintD: number;
  readonly courtyardRadius: number;
}

function seededHash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Classifies an OSM building footprint deterministically into one of 12 Chennai archetypes.
 */
export function selectBuildingArchetype(
  cx: number,
  cz: number,
  levels: number,
  areaM2: number,
  seed: number,
  landuseKind?: string
): BuildingArchetypeId {
  const r = seededHash(seed);
  if (levels >= 8 && (landuseKind === 'commercial' || cz > 4500 || r > 0.6)) {
    return 'it_glass_tower';
  }
  if (landuseKind === 'industrial' || (areaM2 > 420 && levels <= 2)) {
    return 'warehouse_godown';
  }
  if (landuseKind === 'amenity' && areaM2 > 320) {
    return r > 0.55 ? 'hospital_school_block' : 'colonial_heritage_hall';
  }
  if (landuseKind === 'commercial' || landuseKind === 'retail') {
    if (levels >= 5) return 'concrete_apartment_block';
    if (r > 0.9) return 'cinema_marquee_hall';
    return 'shophouse_george_town';
  }
  if (areaM2 < 45 && levels <= 1) {
    return 'slum_cluster_hut';
  }
  if (levels >= 4) {
    return 'concrete_apartment_block';
  }
  if (levels === 2 && r > 0.52) {
    return 'shophouse_george_town';
  }
  // Occasional neighbourhood temples / heritage halls
  if (r > 0.985) return 'dravidian_temple_gopuram';
  if (r > 0.975) return 'mosque_minaret';
  if (r > 0.968) return 'church_spire';
  return 'madras_terrace_house';
}

export function pickRoofVariant(archetype: BuildingArchetypeId, seed: number): RoofVariantId {
  const r = seededHash(seed * 1.7 + 9.2);
  if (archetype === 'dravidian_temple_gopuram') return 'gopuram_crown';
  if (archetype === 'warehouse_godown' || archetype === 'slum_cluster_hut') {
    return 'corrugated_gable';
  }
  if (archetype === 'madras_terrace_house' && r > 0.55) {
    return 'pitched_terracotta';
  }
  if (archetype === 'concrete_apartment_block' || archetype === 'shophouse_george_town') {
    return r > 0.45 ? 'water_tank_terrace' : 'flat_parapet';
  }
  return 'flat_parapet';
}

export function groundFloorStorefrontIndex(archetype: BuildingArchetypeId, seed: number): number {
  if (
    archetype !== 'shophouse_george_town' &&
    archetype !== 'cinema_marquee_hall' &&
    archetype !== 'concrete_apartment_block'
  ) {
    return -1;
  }
  return Math.floor(seededHash(seed * 3.13) * CHENNAI_STOREFRONT_NAMES.length);
}

export function groundFloorStorefront(archetype: BuildingArchetypeId, seed: number): string | null {
  const idx = groundFloorStorefrontIndex(archetype, seed);
  return idx >= 0 ? CHENNAI_STOREFRONT_NAMES[idx] ?? null : null;
}

/**
 * Computes yaw orientation so the building's front facade faces the nearest road segment,
 * falling back to its longest polygon edge when no nearby road is provided.
 */
export function orientFacadeTowardRoad(
  cx: number,
  cz: number,
  fp: OsmBuildingFootprint,
  nearbyRoads?: readonly OsmRoadPolyline[]
): number {
  if (nearbyRoads && nearbyRoads.length > 0) {
    let bestDistSq = 180 * 180;
    let bestYaw: number | null = null;
    for (let i = 0; i < nearbyRoads.length; i++) {
      const rd = nearbyRoads[i];
      if (rd.pointCount < 2) continue;
      for (let k = 0; k < rd.pointCount - 1; k++) {
        const ax = rd.points[k * 2];
        const az = rd.points[k * 2 + 1];
        const bx = rd.points[(k + 1) * 2];
        const bz = rd.points[(k + 1) * 2 + 1];
        const mx = (ax + bx) * 0.5;
        const mz = (az + bz) * 0.5;
        const dSq = (mx - cx) * (mx - cx) + (mz - cz) * (mz - cz);
        if (dSq < bestDistSq) {
          bestDistSq = dSq;
          bestYaw = Math.atan2(bx - ax, bz - az);
        }
      }
    }
    if (bestYaw !== null) return bestYaw;
  }
  // Fallback: align along longest edge of footprint polygon
  let longest = 0;
  let yaw = 0;
  for (let k = 0; k < fp.pointCount; k++) {
    const next = (k + 1) % fp.pointCount;
    const dx = fp.points[next * 2] - fp.points[k * 2];
    const dz = fp.points[next * 2 + 1] - fp.points[k * 2 + 1];
    const len = Math.hypot(dx, dz);
    if (len > longest) {
      longest = len;
      yaw = Math.atan2(dx, dz);
    }
  }
  return yaw;
}

function findNearestRoadWidthMeters(
  cx: number,
  cz: number,
  nearbyRoads?: readonly OsmRoadPolyline[],
  defaultWidthM = 12
): number {
  if (!nearbyRoads || nearbyRoads.length === 0) return defaultWidthM;
  let bestDistSq = 220 * 220;
  let bestWidth = defaultWidthM;
  for (let i = 0; i < nearbyRoads.length; i++) {
    const rd = nearbyRoads[i];
    if (rd.pointCount < 2) continue;
    for (let k = 0; k < rd.pointCount - 1; k++) {
      const mx = (rd.points[k * 2] + rd.points[(k + 1) * 2]) * 0.5;
      const mz = (rd.points[k * 2 + 1] + rd.points[(k + 1) * 2 + 1]) * 0.5;
      const dSq = (mx - cx) * (mx - cx) + (mz - cz) * (mz - cz);
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        bestWidth = Math.max(4, rd.widthMeters || defaultWidthM);
      }
    }
  }
  return bestWidth;
}

export function buildExtrudedOsmBuildings(
  footprints: readonly OsmBuildingFootprint[],
  wuPerMeter = 1.35,
  nearbyRoads?: readonly OsmRoadPolyline[] | NearestRoadLookup,
  period: ChennaiPeriod = DEFAULT_CHENNAI_PERIOD
): ExtrudedOsmBuilding[] {
  const out: ExtrudedOsmBuilding[] = [];
  const lookupFn = typeof nearbyRoads === 'function' ? nearbyRoads : null;
  const roadList = Array.isArray(nearbyRoads) ? nearbyRoads : undefined;

  for (let i = 0; i < footprints.length; i++) {
    const fp = footprints[i];
    if (fp.pointCount < 3) continue;
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let k = 0; k < fp.pointCount; k++) {
      const x = fp.points[k * 2];
      const z = fp.points[k * 2 + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const w = Math.max(2 * wuPerMeter, maxX - minX);
    const d = Math.max(2 * wuPerMeter, maxZ - minZ);
    const cx = fp.centroidX;
    const cz = fp.centroidZ;
    const areaM2 = (w / wuPerMeter) * (d / wuPerMeter);

    // O(1) spatial lookup when a NearestRoadLookup function is supplied; else array fallback
    const matchedRoad = lookupFn ? lookupFn(cx, cz) : null;
    const hasRoadLookup = Boolean(matchedRoad || (roadList && roadList.length > 0));
    const roadWidthM = matchedRoad
      ? Math.max(4, matchedRoad.widthMeters)
      : roadList && roadList.length > 0
        ? findNearestRoadWidthMeters(cx, cz, roadList, 12)
        : fp.isCore
          ? 32
          : 24;

    const rawLevels = Math.max(1, fp.levels || 2);
    const rawHeightM = Math.max(3.2, fp.heightMeters || rawLevels * 3.2);
    const nonConformingZ1 = isHeritageNonConformingZone(fp.zoneId);

    const env1987 = computeTncdbrEnvelope(roadWidthM, '1987');
    const ruleMaxH1987 = Math.min(54, hasRoadLookup ? maxBuildingHeightMeters(roadWidthM, '1987') : 54);
    const heightM1987 = nonConformingZ1
      ? Math.min(54, Math.max(3.2, rawHeightM))
      : Math.min(ruleMaxH1987, Math.max(3.2, rawHeightM));

    const ruleMaxH2026 = hasRoadLookup ? maxBuildingHeightMeters(roadWidthM, '2026') : fp.isCore ? 172 : 48;
    const heightM2026 = nonConformingZ1
      ? Math.min(172, Math.max(3.2, rawHeightM))
      : Math.min(ruleMaxH2026, Math.max(3.2, rawHeightM));

    const env = period === '2026' ? computeTncdbrEnvelope(roadWidthM, '2026') : env1987;
    const maxLevelsCap = period === '1987' ? Math.min(15, hasRoadLookup ? env.maxFloors : 15) : hasRoadLookup ? env.maxFloors : fp.isCore ? 47 : 15;
    const maxHeightCapM = period === '1987' ? ruleMaxH1987 : ruleMaxH2026;

    const heritageNonConforming = nonConformingZ1 && (rawHeightM > maxHeightCapM || rawLevels > maxLevelsCap);
    const clampedLevels = nonConformingZ1
      ? Math.max(1, Math.min(period === '1987' ? 15 : 47, rawLevels))
      : Math.max(1, Math.min(maxLevelsCap, rawLevels));
    const heightM = period === '2026' ? heightM2026 : heightM1987;
    const tncdbrCapApplied = !nonConformingZ1 && (rawHeightM > maxHeightCapM || rawLevels > maxLevelsCap);
    let archetype = selectBuildingArchetype(cx, cz, clampedLevels, areaM2, i + 1);
    if (period === '1987' && archetype === 'it_glass_tower') {
      archetype = 'concrete_apartment_block';
    }
    const roofVariant = pickRoofVariant(archetype, i + 1);
    const storefrontIndex = groundFloorStorefrontIndex(archetype, i + 1);
    const storefrontName = storefrontIndex >= 0 ? CHENNAI_STOREFRONT_NAMES[storefrontIndex] ?? null : null;
    // Rotate to face abutting road; fallback to longest polygon edge (never hardcoded 0 unless degenerate)
    const yawRad = matchedRoad
      ? matchedRoad.yawRad
      : orientFacadeTowardRoad(cx, cz, fp, roadList);

    out.push({
      id: `osm_bld_${i}`,
      cx,
      cz,
      // Greater Chennai world planes (landMesh, landuse, roads) sit tightly around datum 0.0;
      // keep extruded building bases anchored to the unified CHENNAI_LAYER_Y datum.
      groundY: 0,
      w,
      d,
      heightWu: heightM * wuPerMeter,
      heightWu1987: heightM1987 * wuPerMeter,
      heightWu2026: heightM2026 * wuPerMeter,
      levels: clampedLevels,
      isCore: fp.isCore,
      useReservedCustomLandmark: fp.isCore
        ? overlapsHeroLandmarkZone(cx - w * 0.5, cz - d * 0.5, w, d)
        : false,
      archetype,
      yawRad,
      roofVariant,
      storefrontName,
      storefrontIndex,
      nearestRoadClass: matchedRoad ? matchedRoad.roadClass : null,
      tncdbrCapApplied,
      source: 'osm',
      heritageNonConforming,
    });
  }
  return out;
}

export interface CorridorOverlapFilterResult<T> {
  readonly kept: T[];
  readonly removedRoadOverlap: number;
  readonly removedRailOverlap: number;
}

/**
 * Excludes extruded or generated buildings whose centroid sits inside a road carriageway
 * half-width or rail corridor clearance zone.
 */
export function filterBuildingsAvoidingCorridors<T extends { cx: number; cz: number }>(
  buildings: readonly T[],
  nearestRoadDist: (cx: number, cz: number) => { distWu: number; halfWidthWu: number } | null,
  isRailOverlap?: (cx: number, cz: number) => boolean
): CorridorOverlapFilterResult<T> {
  const kept: T[] = [];
  let removedRoadOverlap = 0;
  let removedRailOverlap = 0;
  for (let i = 0; i < buildings.length; i++) {
    const b = buildings[i];
    const rd = nearestRoadDist(b.cx, b.cz);
    if (rd && rd.distWu < rd.halfWidthWu) {
      removedRoadOverlap++;
      continue;
    }
    if (isRailOverlap && isRailOverlap(b.cx, b.cz)) {
      removedRailOverlap++;
      continue;
    }
    kept.push(b);
  }
  return { kept, removedRoadOverlap, removedRailOverlap };
}

const LANDMARK_PLACEMENT_SPECS: Record<
  string,
  { yawRad: number; scale: number; footprintW: number; footprintD: number; courtyardRadius: number }
> = {
  kapaleeshwarar: { yawRad: 0, scale: 1.0, footprintW: 260, footprintD: 260, courtyardRadius: 240 },
  egmore: { yawRad: Math.PI * 0.04, scale: 1.0, footprintW: 300, footprintD: 120, courtyardRadius: 210 },
  marina_beach_real: { yawRad: 0, scale: 1.0, footprintW: 90, footprintD: 90, courtyardRadius: 150 },
  guindy: { yawRad: Math.PI * 0.12, scale: 1.0, footprintW: 160, footprintD: 160, courtyardRadius: 180 },
  omr_corridor: { yawRad: 0, scale: 1.0, footprintW: 180, footprintD: 140, courtyardRadius: 170 },
  george_town: { yawRad: 0, scale: 1.0, footprintW: 180, footprintD: 180, courtyardRadius: 170 },
};

export function extractRealLandmarkMatches(meta: ChennaiGeoMeta): RealLandmarkMatch[] {
  return Object.entries(meta.landmarks).map(([key, val]) => {
    const spec = LANDMARK_PLACEMENT_SPECS[key] ?? {
      yawRad: 0,
      scale: 1.0,
      footprintW: 140,
      footprintD: 140,
      courtyardRadius: 160,
    };
    return {
      key,
      name: val.name,
      assetId: val.assetId,
      lat: val.lat,
      lon: val.lon,
      x: val.x,
      z: val.z,
      ...spec,
    };
  });
}

