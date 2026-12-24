/**
 * chennaiGeoLoader.ts — Zero-dependency binary parser & loader for MNG1 Chennai geodata layers.
 *
 * Reads `roads.bin`, `footpaths.bin`, `buildings.bin`, `water.bin`, `rail.bin`, `landuse.bin`,
 * `chennai_geo_meta.json`, and `ward_population.json` produced by `tools/build_chennai_geo.py`.
 * Works identically in browser (ArrayBuffer from fetch) and Node/Vitest (Buffer/Uint8Array).
 */

export type OsmRoadClass = 'arterial' | 'collector' | 'local' | 'pedestrian';
export type RoadWidthProvenance = 'tagged' | 'measured_from_open_data' | 'default';
export type OsmRailRouteId = 'beach_tambaram' | 'central_arakkonam' | 'mrts' | 'suburban';
export type OsmWaterKind = 'coastline' | 'river' | 'canal' | 'water_poly';
export type OsmLanduseKind =
  | 'park'
  | 'residential'
  | 'commercial'
  | 'industrial'
  | 'retail'
  | 'forest'
  | 'grass'
  | 'recreation_ground'
  | 'amenity';

export interface OsmMetroStation {
  name: string;
  tamilName: string;
  lat: number;
  lon: number;
  x: number;
  z: number;
  routeId: string;
  underground: boolean;
  interchange: boolean;
  depot: boolean;
  order: number;
}

export interface OsmMetroLine {
  id: string;
  name: string;
  status: 'operational' | 'under_construction';
  phase: 1 | 2;
  colorHex: string;
  lengthKm: number;
  totalStationCount: number;
  points: Float32Array;
  pointCount: number;
}

export interface Mng1Header {
  layer: string;
  wuPerMeter: number;
  originMeters: [number, number];
  coordsFloatCount: number;
  metaIntCount: number;
  coordsByteOffset: number;
  metaByteOffset: number;
  names?: string[];
  counts?: Record<string, number>;
  stations?: OsmRailStation[];
  lines?: Array<{
    id: string;
    name: string;
    status: 'operational' | 'under_construction';
    phase: 1 | 2;
    colorHex: string;
    lengthKm: number;
    totalStationCount: number;
    stationCount: number;
  }>;
  pois?: OsmCivicPoi[];
  segmentCount?: number;
  buildingCount?: number;
  metaStride?: number;
  roadCharacterCounts?: Record<string, number>;
  roadWidthProvenanceCounts?: Record<string, number>;
}

export interface Mng1BinaryLayer {
  header: Mng1Header;
  coords: Float32Array;
  meta: Int32Array;
}

export interface OsmRoadPolyline {
  points: Float32Array; // interleaved [x0, z0, x1, z1, ...]
  pointCount: number;
  roadClass: OsmRoadClass;
  widthMeters: number;
  widthSource?: RoadWidthProvenance;
  oneway: boolean;
  name: string;
  zoneId?: number;
}

export interface OsmFootpathPolyline {
  points: Float32Array;
  pointCount: number;
  widthMeters: number;
}

export interface OsmBuildingFootprint {
  points: Float32Array;
  pointCount: number;
  levels: number;
  heightMeters: number;
  isCore: boolean;
  centroidX: number;
  centroidZ: number;
  zoneId?: number;
}

export interface OsmWaterFeature {
  points: Float32Array;
  pointCount: number;
  kind: OsmWaterKind;
  name: string;
}

export interface OsmRailStation {
  osmId: number;
  name: string;
  kind: string;
  lat: number;
  lon: number;
  x: number;
  z: number;
  route: OsmRailRouteId;
}

export interface OsmRailTrack {
  points: Float32Array;
  pointCount: number;
  route: OsmRailRouteId;
}

export interface OsmCivicPoi {
  osmId: number;
  amenity: string;
  name: string;
  lat: number;
  lon: number;
  x: number;
  z: number;
}

export interface OsmLandusePolygon {
  points: Float32Array;
  pointCount: number;
  kind: OsmLanduseKind;
}

export interface WardPopulationData {
  source: string;
  license: string;
  hotspots: Array<{ name: string; lat: number; lon: number; densityWeight: number }>;
  zones: Array<{ id: number; name: string; densityWeight: number; centroidLat: number; centroidLon: number }>;
  wards: Array<{ ward: string; zone: string; densityWeight: number; centroidLat: number; centroidLon: number }>;
}

export interface ChennaiGeoMeta {
  schemaVersion: number;
  attribution: string;
  projection: { type: string; refLat: number; refLon: number };
  worldScale: {
    macroWuPerMeter: number;
    coreWuPerMeter: number;
    coreBounds: [number, number, number, number];
  };
  boundary: {
    bboxLatLon: { minLat: number; minLon: number; maxLat: number; maxLon: number };
    spanMeters: { eastWest: number; northSouth: number };
    areaKm2: number;
    centroidMeters: { x: number; z: number };
    centroidLatLon: { lat: number; lon: number };
    vertices: number;
  };
  boundaryPolygonWu: Array<[number, number]>;
  landmarks: Record<string, { lat: number; lon: number; x: number; z: number; assetId: string; name: string }>;
  layers: Record<string, { file: string; bytes: number; [k: string]: unknown }>;
}

const ROAD_CLASSES: readonly OsmRoadClass[] = ['arterial', 'collector', 'local', 'pedestrian'];
const RAIL_ROUTES: readonly OsmRailRouteId[] = ['beach_tambaram', 'central_arakkonam', 'mrts', 'suburban'];
const WATER_KINDS: readonly OsmWaterKind[] = ['coastline', 'river', 'canal', 'water_poly'];
const LANDUSE_KINDS: readonly OsmLanduseKind[] = [
  'park',
  'residential',
  'commercial',
  'industrial',
  'retail',
  'forest',
  'grass',
  'recreation_ground',
  'amenity',
];

const textDecoder = new TextDecoder('utf-8');

/**
 * Parses an MNG1 binary buffer produced by `tools/build_chennai_geo.py` into typed views.
 */
export function parseMng1Binary(buffer: ArrayBufferLike, byteOffset = 0, byteLength?: number): Mng1BinaryLayer {
  const view = new DataView(buffer, byteOffset, byteLength);
  const magic =
    String.fromCharCode(view.getUint8(0)) +
    String.fromCharCode(view.getUint8(1)) +
    String.fromCharCode(view.getUint8(2)) +
    String.fromCharCode(view.getUint8(3));
  if (magic !== 'MNG1') {
    throw new Error(`Invalid MNG1 magic header: "${magic}"`);
  }
  const version = view.getUint32(4, true);
  if (version !== 1) {
    throw new Error(`Unsupported MNG1 version: ${version}`);
  }
  const jsonLen = view.getUint32(8, true);
  const jsonBytes = new Uint8Array(buffer, byteOffset + 16, jsonLen);
  const header = JSON.parse(textDecoder.decode(jsonBytes).trim()) as Mng1Header;

  // Copy aligned views when caller passes a sliced Node Buffer whose byteOffset may not be 4B-aligned
  const absCoordsOff = byteOffset + header.coordsByteOffset;
  const coords =
    absCoordsOff % 4 === 0
      ? new Float32Array(buffer, absCoordsOff, header.coordsFloatCount)
      : new Float32Array(buffer.slice(absCoordsOff, absCoordsOff + header.coordsFloatCount * 4));

  const absMetaOff = byteOffset + header.metaByteOffset;
  const meta =
    absMetaOff % 4 === 0
      ? new Int32Array(buffer, absMetaOff, header.metaIntCount)
      : new Int32Array(buffer.slice(absMetaOff, absMetaOff + header.metaIntCount * 4));

  return { header, coords, meta };
}

export function decodeRoadsLayer(layer: Mng1BinaryLayer): OsmRoadPolyline[] {
  const out: OsmRoadPolyline[] = [];
  const { meta, coords, header } = layer;
  const names = header.names ?? [];
  const stride = header.metaStride && header.metaStride >= 5 ? header.metaStride : 5;
  for (let i = 0; i + stride - 1 < meta.length; i += stride) {
    const pOff = meta[i];
    const pCount = meta[i + 1];
    const cls = ROAD_CLASSES[meta[i + 2]] ?? 'local';
    const widthMeters = meta[i + 3] / 100;
    const oneway = meta[i + 4] === 1;
    const zoneId = stride >= 6 ? meta[i + 5] : 0;
    out.push({
      points: coords.subarray(pOff * 2, (pOff + pCount) * 2),
      pointCount: pCount,
      roadClass: cls,
      widthMeters,
      oneway,
      name: names[i / stride] ?? cls,
      zoneId,
    });
  }
  return out;
}

export function decodeFootpathsLayer(layer: Mng1BinaryLayer): OsmFootpathPolyline[] {
  const out: OsmFootpathPolyline[] = [];
  const { meta, coords } = layer;
  for (let i = 0; i + 2 < meta.length; i += 3) {
    const pOff = meta[i];
    const pCount = meta[i + 1];
    out.push({
      points: coords.subarray(pOff * 2, (pOff + pCount) * 2),
      pointCount: pCount,
      widthMeters: meta[i + 2] / 100,
    });
  }
  return out;
}

export function decodeBuildingsLayer(layer: Mng1BinaryLayer): OsmBuildingFootprint[] {
  const out: OsmBuildingFootprint[] = [];
  const { meta, coords, header } = layer;
  const stride = header.metaStride && header.metaStride >= 5 ? header.metaStride : 5;
  for (let i = 0; i + stride - 1 < meta.length; i += stride) {
    const pOff = meta[i];
    const pCount = meta[i + 1];
    const pts = coords.subarray(pOff * 2, (pOff + pCount) * 2);
    let sx = 0;
    let sz = 0;
    for (let k = 0; k < pCount; k++) {
      sx += pts[k * 2];
      sz += pts[k * 2 + 1];
    }
    const zoneId = stride >= 6 ? meta[i + 5] : 0;
    out.push({
      points: pts,
      pointCount: pCount,
      levels: meta[i + 2],
      heightMeters: meta[i + 3] / 100,
      isCore: meta[i + 4] === 1,
      centroidX: pCount > 0 ? sx / pCount : 0,
      centroidZ: pCount > 0 ? sz / pCount : 0,
      zoneId,
    });
  }
  return out;
}

export function decodeWaterLayer(layer: Mng1BinaryLayer): OsmWaterFeature[] {
  const out: OsmWaterFeature[] = [];
  const { meta, coords, header } = layer;
  const names = header.names ?? [];
  for (let i = 0; i + 2 < meta.length; i += 3) {
    const pOff = meta[i];
    const pCount = meta[i + 1];
    out.push({
      points: coords.subarray(pOff * 2, (pOff + pCount) * 2),
      pointCount: pCount,
      kind: WATER_KINDS[meta[i + 2]] ?? 'water_poly',
      name: names[i / 3] ?? 'water',
    });
  }
  return out;
}

export function decodeRailLayer(layer: Mng1BinaryLayer): {
  tracks: OsmRailTrack[];
  stations: OsmRailStation[];
} {
  const tracks: OsmRailTrack[] = [];
  const { meta, coords, header } = layer;
  for (let i = 0; i + 2 < meta.length; i += 3) {
    const pOff = meta[i];
    const pCount = meta[i + 1];
    tracks.push({
      points: coords.subarray(pOff * 2, (pOff + pCount) * 2),
      pointCount: pCount,
      route: RAIL_ROUTES[meta[i + 2]] ?? 'suburban',
    });
  }
  return { tracks, stations: header.stations ?? [] };
}

export function decodeLanduseLayer(layer: Mng1BinaryLayer): {
  polygons: OsmLandusePolygon[];
  pois: OsmCivicPoi[];
} {
  const polygons: OsmLandusePolygon[] = [];
  const { meta, coords, header } = layer;
  for (let i = 0; i + 2 < meta.length; i += 3) {
    const pOff = meta[i];
    const pCount = meta[i + 1];
    polygons.push({
      points: coords.subarray(pOff * 2, (pOff + pCount) * 2),
      pointCount: pCount,
      kind: LANDUSE_KINDS[meta[i + 2]] ?? 'amenity',
    });
  }
  return { polygons, pois: header.pois ?? [] };
}

/**
 * Minimal offline Greater Chennai Corporation fallback metadata so the app never crashes
 * or goes blank when `/geo/chennai_geo_meta.json` is unavailable offline.
 */
export function createOfflineChennaiGeoMetaFallback(): ChennaiGeoMeta {
  const minX = -15_000;
  const maxX = 12_000;
  const minZ = -22_000;
  const maxZ = 20_000;
  return {
    schemaVersion: 1,
    attribution: 'Offline fallback — © OpenStreetMap contributors (ODbL) & DataMeet (CC-BY)',
    projection: { type: 'equirectangular', refLat: 13.08, refLon: 80.27 },
    worldScale: {
      macroWuPerMeter: 1.35,
      coreWuPerMeter: 13.5,
      coreBounds: [-10_368, -10_368, 20_736, 20_736],
    },
    boundary: {
      bboxLatLon: { minLat: 12.90, minLon: 80.14, maxLat: 13.23, maxLon: 80.33 },
      spanMeters: { eastWest: 20_000, northSouth: 31_000 },
      areaKm2: 426,
      centroidMeters: { x: 0, z: 0 },
      centroidLatLon: { lat: 13.062105, lon: 80.230681 },
      vertices: 4,
    },
    boundaryPolygonWu: [
      [minX, minZ],
      [maxX, minZ],
      [maxX, maxZ],
      [minX, maxZ],
    ],
    landmarks: {
      kapaleeshwarar: {
        lat: 13.03376,
        lon: 80.2699156,
        x: 5_260,
        z: 4_250,
        assetId: 'env_hindu_temple',
        name: 'Sri Kapaleeshwarar Temple',
      },
      marina_beach_real: {
        lat: 13.0499526,
        lon: 80.2824026,
        x: 7_090,
        z: 1_820,
        assetId: 'landmark_marina_promenade',
        name: 'Marina Beach',
      },
      egmore: {
        lat: 13.079444,
        lon: 80.256667,
        x: 3_320,
        z: -2_610,
        assetId: 'env_dao_train_station',
        name: 'Chennai Egmore Station',
      },
    },
    layers: {},
  };
}

export function isOfflineFallbackMeta(meta: ChennaiGeoMeta | null): boolean {
  return Boolean(meta && meta.attribution.startsWith('Offline fallback'));
}

const _metaCache = new Map<string, Promise<ChennaiGeoMeta | null>>();
const _layerCache = new Map<string, Promise<Mng1BinaryLayer | null>>();

export function clearChennaiGeoCaches(): void {
  _metaCache.clear();
  _layerCache.clear();
}

/** Browser async loader with in-flight/response deduplication and graceful offline fallback. */
export async function fetchChennaiGeoMeta(baseUrl = './geo'): Promise<ChennaiGeoMeta | null> {
  if (typeof fetch !== 'function') return null;
  const cached = _metaCache.get(baseUrl);
  if (cached) return cached;
  const p = (async () => {
    try {
      const res = await fetch(`${baseUrl}/chennai_geo_meta.json`);
      if (!res.ok) {
        console.warn('[Marina Nights] Offline: geo data unavailable; using fallback');
        return createOfflineChennaiGeoMetaFallback();
      }
      return (await res.json()) as ChennaiGeoMeta;
    } catch {
      console.warn('[Marina Nights] Offline: geo data unavailable; using fallback');
      return createOfflineChennaiGeoMetaFallback();
    }
  })();
  _metaCache.set(baseUrl, p);
  return p;
}

export async function fetchMng1Layer(url: string): Promise<Mng1BinaryLayer | null> {
  if (typeof fetch !== 'function') return null;
  const cached = _layerCache.get(url);
  if (cached) return cached;
  const p = (async () => {
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      return parseMng1Binary(buf);
    } catch {
      return null;
    }
  })();
  _layerCache.set(url, p);
  return p;
}

export function decodeMetroLayer(layer: Mng1BinaryLayer): {
  lines: OsmMetroLine[];
  stations: OsmMetroStation[];
} {
  const rawLines = layer.header.lines ?? [];
  const rawStations = (layer.header.stations ?? []) as unknown as OsmMetroStation[];
  const lines: OsmMetroLine[] = [];
  const { coords, meta } = layer;
  for (let i = 0; i < meta.length; i += 4) {
    const pOff = meta[i];
    const pCount = meta[i + 1];
    const lineIdx = meta[i + 2];
    const spec = rawLines[lineIdx];
    if (!spec) continue;
    lines.push({
      id: spec.id,
      name: spec.name,
      status: spec.status,
      phase: spec.phase,
      colorHex: spec.colorHex,
      lengthKm: spec.lengthKm,
      totalStationCount: spec.totalStationCount,
      pointCount: pCount,
      points: coords.subarray(pOff * 2, (pOff + pCount) * 2),
    });
  }
  return { lines, stations: rawStations };
}

export async function fetchMetroLayer(baseUrl = './geo'): Promise<{
  lines: OsmMetroLine[];
  stations: OsmMetroStation[];
} | null> {
  const layer = await fetchMng1Layer(`${baseUrl.replace(/\/$/, '')}/metro.bin`);
  return layer ? decodeMetroLayer(layer) : null;
}

export function classifyOsmHighway(
  highwayTag: string
): 'arterial' | 'collector' | 'local' | 'pedestrian' | null {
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

export function filterProceduralInfillWithoutOsmOverlap<
  T extends { x: number; y: number; w: number; h: number },
>(
  proceduralRoads: readonly T[],
  osmBounds: readonly { minX: number; minZ: number; maxX: number; maxZ: number }[],
  clearanceWu = 32
): T[] {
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
