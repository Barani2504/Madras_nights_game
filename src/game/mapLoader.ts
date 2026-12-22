/**
 * @deprecated — retained for one-time save migration only. Do not import from runtime modules.
 */
if (
  typeof window !== 'undefined' &&
  typeof window.location !== 'undefined' &&
  !window.location.search.includes('migrate')
) {
  console.error('[mapLoader] imported in runtime path — this is a bug');
}

import {
  BuildingRect,
  DistrictId,
  FilmReelSpot,
  LandmarkMarker,
  LaundryLine,
  ShopEntrance,
  StreetLamp,
  StuntRamp,
  VehicleKind,
} from './types';
import { SpatialHashGrid } from './spatialGrid';

export type RoadHierarchyClass = 'arterial' | 'collector' | 'alley' | 'flyover' | 'bridge';

export interface RoadSegment {
  x: number;
  y: number;
  w: number;
  h: number;
  orientation: 'h' | 'v';
  name: string;
  roadClass?: RoadHierarchyClass;
  isProcedural?: boolean;
  chunkKey?: string;
}

export interface VehicleSpawnPoint {
  kind: VehicleKind;
  x: number;
  y: number;
  angle: number;
}

export interface PalmTreeSpot {
  x: number;
  y: number;
  r: number;
  isProcedural?: boolean;
  chunkKey?: string;
}

export interface MarinaMapData {
  format: 'marina-map-v1';
  version: number;
  name: string;
  width: number;
  height: number;
  tileSize: number;
  seaStartY: number;
  bayEastX: number;
  districtSplitX: number;
  districtSplitY: number;
  roads: RoadSegment[];
  buildings: BuildingRect[];
  landmarks: LandmarkMarker[];
  shops: ShopEntrance[];
  stuntRamps: StuntRamp[];
  filmReels: FilmReelSpot[];
  laundryLines: LaundryLine[];
  streetLamps: StreetLamp[];
  palmTrees: PalmTreeSpot[];
  vehicleSpawns: VehicleSpawnPoint[];
}

export interface LoadedMarinaMap extends MarinaMapData {
  landmarksById: Record<string, LandmarkMarker>;
  buildingGrid: SpatialHashGrid<BuildingRect>;
}

export class MapValidationError extends Error {
  public readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid Marina map data:\n- ${issues.join('\n- ')}`);
    this.name = 'MapValidationError';
    this.issues = issues;
  }
}

const VALID_DISTRICTS: readonly string[] = [
  'harbour_row',
  'old_town',
  'film_street',
  'marina_hills',
];

const VALID_VEHICLE_KINDS: readonly VehicleKind[] = [
  'rusty_sedan',
  'auto_rickshaw',
  'taxi',
  'sports_coupe',
  'police_cruiser',
  'armoured_van',
  'scooter',
  'gold_truck',
  'speedboat',
];

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isDistrict(v: unknown): v is DistrictId {
  return typeof v === 'string' && VALID_DISTRICTS.includes(v as DistrictId);
}

function isVehicleKind(v: unknown): v is VehicleKind {
  return typeof v === 'string' && VALID_VEHICLE_KINDS.includes(v as VehicleKind);
}

// =========================================================================
// TILED & LDTK EXPORT ADAPTERS
// Allows maps authored in Tiled (JSON) or LDtk (JSON) to load into Marina
// =========================================================================

interface TiledProperty {
  name: string;
  value: unknown;
}

interface TiledObject {
  id: number;
  name?: string;
  type?: string;
  class?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  rotation?: number;
  properties?: TiledProperty[];
}

interface TiledLayer {
  name: string;
  type: string;
  objects?: TiledObject[];
}

interface TiledMapJson {
  type: 'map';
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  properties?: TiledProperty[];
  layers: TiledLayer[];
}

function getTiledProp(props: TiledProperty[] | undefined, key: string): unknown {
  return props?.find((p) => p.name === key)?.value;
}

function convertTiledToMarina(tiled: TiledMapJson): Record<string, unknown> {
  const tileSize = tiled.tilewidth || 32;
  const width = tiled.width * tileSize;
  const height = tiled.height * tileSize;
  const seaStartY = Number(getTiledProp(tiled.properties, 'seaStartY') ?? height * 0.82);
  const bayEastX = Number(getTiledProp(tiled.properties, 'bayEastX') ?? width * 0.9);

  const findObjects = (layerName: string): TiledObject[] =>
    tiled.layers.find((l) => l.type === 'objectgroup' && l.name.toLowerCase() === layerName)?.objects ?? [];

  const roads = findObjects('roads').map((o) => {
    const w = o.width ?? 120;
    const h = o.height ?? 120;
    const orientationProp = getTiledProp(o.properties, 'orientation');
    const orientation = orientationProp === 'h' || orientationProp === 'v' ? orientationProp : w >= h ? 'h' : 'v';
    return { x: o.x, y: o.y, w, h, orientation, name: o.name || `Road ${o.id}` };
  });

  const buildings = findObjects('buildings').map((o) => ({
    id: String(getTiledProp(o.properties, 'id') ?? (o.name || `b_${o.id}`)),
    x: o.x,
    y: o.y,
    w: o.width ?? 128,
    h: o.height ?? 128,
    district: (getTiledProp(o.properties, 'district') as DistrictId) ?? 'harbour_row',
    roofColor: String(getTiledProp(o.properties, 'roofColor') ?? '#1e2730'),
    wallColor: String(getTiledProp(o.properties, 'wallColor') ?? '#11171d'),
    heightOffset: Number(getTiledProp(o.properties, 'heightOffset') ?? 16),
    label: o.name || undefined,
    isLandmark: Boolean(getTiledProp(o.properties, 'isLandmark')),
    hasPosters: Boolean(getTiledProp(o.properties, 'hasPosters')),
    isTeaStall: Boolean(getTiledProp(o.properties, 'isTeaStall')),
  }));

  const landmarks = findObjects('landmarks').map((o) => ({
    id: String(getTiledProp(o.properties, 'id') ?? (o.name || `lm_${o.id}`)),
    name: o.name || `Landmark ${o.id}`,
    district: (getTiledProp(o.properties, 'district') as DistrictId) ?? 'harbour_row',
    x: o.x,
    y: o.y,
    icon: getTiledProp(o.properties, 'icon') as LandmarkMarker['icon'],
  }));

  const vehicleSpawns = findObjects('spawns').map((o) => ({
    kind: (getTiledProp(o.properties, 'kind') as VehicleKind) ?? 'rusty_sedan',
    x: o.x,
    y: o.y,
    angle: ((o.rotation ?? 0) * Math.PI) / 180,
  }));

  return {
    format: 'marina-map-v1',
    version: 1,
    name: String(getTiledProp(tiled.properties, 'name') ?? 'Tiled Marina Map'),
    width,
    height,
    tileSize,
    seaStartY,
    bayEastX,
    roads,
    buildings,
    landmarks,
    stuntRamps: [],
    filmReels: [],
    laundryLines: [],
    streetLamps: [],
    palmTrees: [],
    vehicleSpawns,
  };
}

interface LdtkField {
  __identifier: string;
  __value: unknown;
}

interface LdtkEntity {
  __identifier: string;
  iid?: string;
  px: [number, number];
  width: number;
  height: number;
  fieldInstances: LdtkField[];
}

interface LdtkLayerInstance {
  __identifier: string;
  __type: string;
  entityInstances?: LdtkEntity[];
}

interface LdtkProjectJson {
  __header__?: { fileType?: string };
  levels: Array<{
    identifier: string;
    pxWid: number;
    pxHei: number;
    layerInstances?: LdtkLayerInstance[];
  }>;
}

function getLdtkField(fields: LdtkField[], name: string): unknown {
  return fields.find((f) => f.__identifier === name)?.__value;
}

function convertLdtkToMarina(ldtk: LdtkProjectJson): Record<string, unknown> {
  const level = ldtk.levels[0];
  const width = level?.pxWid ?? 3840;
  const height = level?.pxHei ?? 2880;
  const layers = level?.layerInstances ?? [];
  const allEntities = layers.flatMap((l) => l.entityInstances ?? []);

  const roads = allEntities
    .filter((e) => e.__identifier === 'Road')
    .map((e, i) => ({
      x: e.px[0],
      y: e.px[1],
      w: e.width,
      h: e.height,
      orientation: e.width >= e.height ? 'h' : 'v',
      name: String(getLdtkField(e.fieldInstances, 'name') ?? `Road ${i + 1}`),
    }));

  const buildings = allEntities
    .filter((e) => e.__identifier === 'Building')
    .map((e, i) => ({
      id: String(getLdtkField(e.fieldInstances, 'id') ?? e.iid ?? `ldtk_b_${i}`),
      x: e.px[0],
      y: e.px[1],
      w: e.width,
      h: e.height,
      district: (getLdtkField(e.fieldInstances, 'district') as DistrictId) ?? 'harbour_row',
      roofColor: String(getLdtkField(e.fieldInstances, 'roofColor') ?? '#1e2730'),
      wallColor: String(getLdtkField(e.fieldInstances, 'wallColor') ?? '#11171d'),
      heightOffset: Number(getLdtkField(e.fieldInstances, 'heightOffset') ?? 16),
      label: getLdtkField(e.fieldInstances, 'label') as string | undefined,
    }));

  const landmarks = allEntities
    .filter((e) => e.__identifier === 'Landmark')
    .map((e, i) => ({
      id: String(getLdtkField(e.fieldInstances, 'id') ?? `ldtk_lm_${i}`),
      name: String(getLdtkField(e.fieldInstances, 'name') ?? `Landmark ${i + 1}`),
      district: (getLdtkField(e.fieldInstances, 'district') as DistrictId) ?? 'harbour_row',
      x: e.px[0],
      y: e.px[1],
    }));

  const vehicleSpawns = allEntities
    .filter((e) => e.__identifier === 'VehicleSpawn')
    .map((e) => ({
      kind: (getLdtkField(e.fieldInstances, 'kind') as VehicleKind) ?? 'rusty_sedan',
      x: e.px[0],
      y: e.px[1],
      angle: Number(getLdtkField(e.fieldInstances, 'angle') ?? 0),
    }));

  return {
    format: 'marina-map-v1',
    version: 1,
    name: level?.identifier || 'LDtk Marina Map',
    width,
    height,
    tileSize: 32,
    seaStartY: Math.round(height * 0.82),
    bayEastX: Math.round(width * 0.89),
    roads,
    buildings,
    landmarks,
    stuntRamps: [],
    filmReels: [],
    laundryLines: [],
    streetLamps: [],
    palmTrees: [],
    vehicleSpawns,
  };
}

// =========================================================================
// VALIDATION & LOADER
// =========================================================================

export function validateMapJson(raw: unknown): MarinaMapData {
  const issues: string[] = [];

  if (!raw || typeof raw !== 'object') {
    throw new MapValidationError(['Map JSON must be a non-null object']);
  }

  let candidate = raw as Record<string, unknown>;

  // Auto-adapt Tiled or LDtk exports into MarinaMapData before validation
  if (candidate.type === 'map' && Array.isArray(candidate.layers)) {
    candidate = convertTiledToMarina(candidate as unknown as TiledMapJson);
  } else if (Array.isArray(candidate.levels) && candidate.format !== 'marina-map-v1') {
    candidate = convertLdtkToMarina(candidate as unknown as LdtkProjectJson);
  }

  if (candidate.format !== 'marina-map-v1') {
    issues.push(`Unsupported map format: ${String(candidate.format)}`);
  }
  if (!isFiniteNum(candidate.width) || candidate.width <= 0) {
    issues.push('width must be a positive number');
  }
  if (!isFiniteNum(candidate.height) || candidate.height <= 0) {
    issues.push('height must be a positive number');
  }
  if (!isFiniteNum(candidate.seaStartY) || candidate.seaStartY <= 0) {
    issues.push('seaStartY must be a positive number');
  }
  if (!isFiniteNum(candidate.bayEastX) || candidate.bayEastX <= 0) {
    issues.push('bayEastX must be a positive number');
  }

  if (!Array.isArray(candidate.roads)) {
    issues.push('roads must be an array');
  } else {
    candidate.roads.forEach((r, idx) => {
      const road = r as Record<string, unknown>;
      if (
        !road ||
        !isFiniteNum(road.x) ||
        !isFiniteNum(road.y) ||
        !isFiniteNum(road.w) ||
        road.w <= 0 ||
        !isFiniteNum(road.h) ||
        road.h <= 0 ||
        (road.orientation !== 'h' && road.orientation !== 'v')
      ) {
        issues.push(`roads[${idx}] has invalid geometry or orientation`);
      }
    });
  }

  const buildingIds = new Set<string>();
  if (!Array.isArray(candidate.buildings)) {
    issues.push('buildings must be an array');
  } else {
    candidate.buildings.forEach((b, idx) => {
      const bld = b as Record<string, unknown>;
      if (
        !bld ||
        typeof bld.id !== 'string' ||
        bld.id.length === 0 ||
        !isFiniteNum(bld.x) ||
        !isFiniteNum(bld.y) ||
        !isFiniteNum(bld.w) ||
        bld.w <= 0 ||
        !isFiniteNum(bld.h) ||
        bld.h <= 0 ||
        !isDistrict(bld.district)
      ) {
        issues.push(`buildings[${idx}] has invalid id, dimensions, or district`);
      } else {
        if (buildingIds.has(bld.id)) {
          issues.push(`Duplicate building id "${bld.id}"`);
        }
        buildingIds.add(bld.id);
      }
    });
  }

  const landmarkIds = new Set<string>();
  if (!Array.isArray(candidate.landmarks)) {
    issues.push('landmarks must be an array');
  } else {
    candidate.landmarks.forEach((lm, idx) => {
      const marker = lm as Record<string, unknown>;
      if (
        !marker ||
        typeof marker.id !== 'string' ||
        marker.id.length === 0 ||
        typeof marker.name !== 'string' ||
        !isFiniteNum(marker.x) ||
        !isFiniteNum(marker.y) ||
        !isDistrict(marker.district)
      ) {
        issues.push(`landmarks[${idx}] has invalid fields`);
      } else {
        if (landmarkIds.has(marker.id)) {
          issues.push(`Duplicate landmark id "${marker.id}"`);
        }
        landmarkIds.add(marker.id);
      }
    });
  }

  if (!Array.isArray(candidate.vehicleSpawns)) {
    issues.push('vehicleSpawns must be an array');
  } else {
    candidate.vehicleSpawns.forEach((sp, idx) => {
      const spawn = sp as Record<string, unknown>;
      if (
        !spawn ||
        !isVehicleKind(spawn.kind) ||
        !isFiniteNum(spawn.x) ||
        !isFiniteNum(spawn.y) ||
        !isFiniteNum(spawn.angle)
      ) {
        issues.push(`vehicleSpawns[${idx}] has invalid vehicle kind or coordinates`);
      }
    });
  }

  if (issues.length > 0) {
    throw new MapValidationError(issues);
  }

  return {
    format: 'marina-map-v1',
    version: isFiniteNum(candidate.version) ? candidate.version : 1,
    name: typeof candidate.name === 'string' ? candidate.name : 'Marina Coast',
    width: candidate.width as number,
    height: candidate.height as number,
    tileSize: isFiniteNum(candidate.tileSize) ? candidate.tileSize : 32,
    seaStartY: candidate.seaStartY as number,
    bayEastX: candidate.bayEastX as number,
    districtSplitX: isFiniteNum(candidate.districtSplitX)
      ? candidate.districtSplitX
      : Math.round((candidate.width as number) * 0.48),
    districtSplitY: isFiniteNum(candidate.districtSplitY)
      ? candidate.districtSplitY
      : Math.round((candidate.height as number) * 0.47),
    roads: candidate.roads as RoadSegment[],
    buildings: candidate.buildings as BuildingRect[],
    landmarks: candidate.landmarks as LandmarkMarker[],
    shops: Array.isArray(candidate.shops)
      ? (candidate.shops as Array<Partial<ShopEntrance> & Record<string, unknown>>).map((s) => {
          const color = typeof s.color === 'string' ? s.color : typeof s.accent === 'string' ? s.accent : '#00e5ff';
          const accent = typeof s.accent === 'string' ? s.accent : color;
          const radius = typeof s.radius === 'number' && Number.isFinite(s.radius) ? s.radius : 86;
          return {
            id: String(s.id ?? 'shop'),
            kind: (s.kind as ShopEntrance['kind']) ?? 'safehouse',
            name: String(s.name ?? 'Shop'),
            subtitle: String(s.subtitle ?? ''),
            district: (s.district as DistrictId) ?? 'harbour_row',
            x: Number(s.x ?? 0),
            y: Number(s.y ?? 0),
            color,
            accent,
            radius,
          };
        })
      : [],
    stuntRamps: Array.isArray(candidate.stuntRamps) ? (candidate.stuntRamps as StuntRamp[]) : [],
    filmReels: Array.isArray(candidate.filmReels) ? (candidate.filmReels as FilmReelSpot[]) : [],
    laundryLines: Array.isArray(candidate.laundryLines) ? (candidate.laundryLines as LaundryLine[]) : [],
    streetLamps: Array.isArray(candidate.streetLamps) ? (candidate.streetLamps as StreetLamp[]) : [],
    palmTrees: Array.isArray(candidate.palmTrees) ? (candidate.palmTrees as PalmTreeSpot[]) : [],
    vehicleSpawns: candidate.vehicleSpawns as VehicleSpawnPoint[],
  };
}

/**
 * Loads, validates, and indexes a Marina map JSON (native, Tiled, or LDtk) into a SpatialHashGrid.
 */
export function loadMarinaMap(raw: unknown, gridCellSize = 256): LoadedMarinaMap {
  const data = validateMapJson(raw);
  const landmarksById: Record<string, LandmarkMarker> = {};
  for (const lm of data.landmarks) {
    landmarksById[lm.id] = lm;
  }

  const buildingGrid = new SpatialHashGrid<BuildingRect>(gridCellSize);
  buildingGrid.insertAll(data.buildings);

  return {
    ...data,
    landmarksById,
    buildingGrid,
  };
}
