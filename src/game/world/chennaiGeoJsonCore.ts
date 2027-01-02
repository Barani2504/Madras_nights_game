/**
 * chennaiGeoJsonCore.ts — Pure, deterministic OpenStreetMap GeoJSON parser & projection
 * for `data/chennai_slice.geojson` (1 unit = 1 metre, North = -Z, East = +X).
 *
 * Strictly uses features present in the GeoJSON — NEVER invents roads or buildings.
 */

export const GEOJSON_CHUNK_SIZE_M = 200;
export const METERS_PER_DEG_LON_EQ = 111_320;
export const METERS_PER_DEG_LAT = 110_540;
export const MIN_BUILDING_AREA_M2 = 12;
export const GROUND_FLOOR_HEIGHT_M = 3.6;
export const PARAPET_HEIGHT_M = 0.8;
export const DEFAULT_MITER_CLAMP = 2.0;

export const GEOJSON_LAYER_Y = {
  ground: 0.0,
  asphalt: 0.03,
  markings: 0.045,
  sidewalk: 0.16,
  median: 0.18,
} as const;

export const WARM_PLASTER_PALETTE = [
  0xd6c7ad, // warm cream
  0xc9a873, // ochre
  0xb8755c, // muted terracotta
  0xa8b8a3, // pale sage
  0xcfccc2, // weathered off-white
] as const;

export type GeoJsonRoadClass = 'primary' | 'secondary' | 'residential';

export interface GeoJsonRoadSpec {
  readonly cls: GeoJsonRoadClass;
  readonly carriagewayM: number;
  readonly medianM: number;
  readonly sidewalkM: number;
}

export interface Point2M {
  x: number;
  z: number;
}

export interface ParsedGeoJsonRoad {
  id: string;
  name: string;
  highway: string;
  spec: GeoJsonRoadSpec;
  points: Point2M[];
  chunkKey: string;
}

export interface ParsedGeoJsonBuilding {
  id: string;
  outer: Point2M[];
  holes: Point2M[][];
  centroid: Point2M;
  areaM2: number;
  heightM: number;
  nearMajorRoad: boolean;
  plasterHex: number;
  chunkKey: string;
  props: Record<string, unknown>;
}

export interface ParsedGeoJsonSlice {
  originLon: number;
  originLat: number;
  roads: ParsedGeoJsonRoad[];
  roadSegmentCount: number;
  buildings: ParsedGeoJsonBuilding[];
  buildingsSkipped: number;
  beachPolygons: Point2M[][];
  waterPolygons: Point2M[][];
  coastlines: Point2M[][];
  chunkKeys: string[];
}

export interface RawGeoJsonFeature {
  type?: string;
  id?: string | number;
  properties?: Record<string, unknown>;
  geometry?: {
    type?: string;
    coordinates?: unknown;
  };
}

export interface RawGeoJsonCollection {
  type?: string;
  properties?: Record<string, unknown>;
  features?: RawGeoJsonFeature[];
}

/** Equirectangular projection: East = +X, North = -Z (matches minimap heading). */
export function projectLonLat(
  lon: number,
  lat: number,
  originLon: number,
  originLat: number
): Point2M {
  const cosLat = Math.cos((originLat * Math.PI) / 180);
  return {
    x: (lon - originLon) * METERS_PER_DEG_LON_EQ * cosLat,
    z: -(lat - originLat) * METERS_PER_DEG_LAT,
  };
}

export function chunkKey200(x: number, z: number): string {
  const cx = Math.floor(x / GEOJSON_CHUNK_SIZE_M);
  const cz = Math.floor(z / GEOJSON_CHUNK_SIZE_M);
  return `${cx}:${cz}`;
}

export function detHash32(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h & 0x7fffffff;
}

export function detFloat01(text: string, salt = 0): number {
  return (detHash32(`${text}#${salt}`) % 10_000) / 10_000;
}

export function classifyGeoJsonRoad(highwayTag: string): GeoJsonRoadSpec {
  switch (highwayTag) {
    case 'motorway':
    case 'trunk':
    case 'primary':
    case 'motorway_link':
    case 'trunk_link':
    case 'primary_link':
      return { cls: 'primary', carriagewayM: 16, medianM: 1.4, sidewalkM: 2.2 };
    case 'secondary':
    case 'tertiary':
    case 'secondary_link':
    case 'tertiary_link':
      return { cls: 'secondary', carriagewayM: 11, medianM: 0, sidewalkM: 2.2 };
    default:
      return { cls: 'residential', carriagewayM: 7, medianM: 0, sidewalkM: 1.5 };
  }
}

export function polygonSignedArea(ring: readonly Point2M[]): number {
  const n = ring.length;
  if (n < 3) return 0;
  let s = 0;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    s += a.x * b.z - b.x * a.z;
  }
  return s * 0.5;
}

/** Computes miter-clamped lateral normals (clamped to `miterClamp = 2.0`) to avoid sharp junction spikes. */
export function computeMiterNormals(pts: readonly Point2M[], miterClamp = DEFAULT_MITER_CLAMP): Point2M[] {
  const n = pts.length;
  const out: Point2M[] = new Array(n);
  for (let i = 0; i < n; i++) {
    const p0 = i > 0 ? pts[i - 1] : pts[0];
    const p1 = pts[i];
    const p2 = i < n - 1 ? pts[i + 1] : pts[n - 1];

    let tx0 = p1.x - p0.x;
    let tz0 = p1.z - p0.z;
    let tx1 = p2.x - p1.x;
    let tz1 = p2.z - p1.z;
    if (i === 0) {
      tx0 = tx1;
      tz0 = tz1;
    } else if (i === n - 1) {
      tx1 = tx0;
      tz1 = tz0;
    }
    const l0 = Math.hypot(tx0, tz0) || 1;
    const l1 = Math.hypot(tx1, tz1) || 1;
    const n0x = -tz0 / l0;
    const n0z = tx0 / l0;
    const n1x = -tz1 / l1;
    const n1z = tx1 / l1;
    const mx = n0x + n1x;
    const mz = n0z + n1z;
    const ml = Math.hypot(mx, mz);
    if (ml < 1e-4) {
      out[i] = { x: n0x, z: n0z };
    } else {
      const mdx = mx / ml;
      const mdz = mz / ml;
      const dot = Math.max(0.5, Math.abs(mdx * n0x + mdz * n0z));
      const scale = Math.min(miterClamp, Math.max(1.0, 1.0 / dot));
      out[i] = { x: mdx * scale, z: mdz * scale };
    }
  }
  return out;
}

/** Exact height precedence: height tag -> levels * 3.2 -> deterministic hash by road class. */
export function resolveGeoJsonBuildingHeightM(
  props: Record<string, unknown>,
  featureId: string,
  nearMajorRoad: boolean
): number {
  if (props.height !== undefined && props.height !== null) {
    const cleaned = String(props.height).trim().toLowerCase().replace(/m$/i, '').trim();
    const parsed = Number.parseFloat(cleaned);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.max(3.8, Math.min(54, parsed));
    }
  }
  if (props['building:levels'] !== undefined && props['building:levels'] !== null) {
    const levels = Number.parseFloat(String(props['building:levels']).trim());
    if (Number.isFinite(levels) && levels > 0) {
      return Math.max(3.8, Math.min(54, levels * 3.2));
    }
  }
  const u = detFloat01(featureId, 7);
  return nearMajorRoad ? 10.0 + u * 8.0 : 6.5 + u * 5.5;
}

function projectRing(rawCoords: unknown, originLon: number, originLat: number): Point2M[] {
  if (!Array.isArray(rawCoords)) return [];
  const out: Point2M[] = [];
  for (let i = 0; i < rawCoords.length; i++) {
    const pair = rawCoords[i];
    if (!Array.isArray(pair) || pair.length < 2) continue;
    out.push(projectLonLat(Number(pair[0]), Number(pair[1]), originLon, originLat));
  }
  if (out.length >= 2) {
    const first = out[0];
    const last = out[out.length - 1];
    if (Math.hypot(first.x - last.x, first.z - last.z) < 0.05) {
      out.pop();
    }
  }
  return out;
}

export function parseChennaiGeoJsonSlice(fc: RawGeoJsonCollection): ParsedGeoJsonSlice {
  const propsRoot = fc.properties ?? {};
  const originLon = Number.isFinite(Number(propsRoot.originLon)) ? Number(propsRoot.originLon) : 80.281;
  const originLat = Number.isFinite(Number(propsRoot.originLat)) ? Number(propsRoot.originLat) : 13.0465;

  const roads: ParsedGeoJsonRoad[] = [];
  let roadSegmentCount = 0;
  const rawBuildings: Array<{
    id: string;
    outer: Point2M[];
    holes: Point2M[][];
    centroid: Point2M;
    areaM2: number;
    props: Record<string, unknown>;
  }> = [];
  let buildingsSkipped = 0;
  const beachPolygons: Point2M[][] = [];
  const waterPolygons: Point2M[][] = [];
  const coastlines: Point2M[][] = [];
  const majorPoints: Point2M[] = [];
  const chunkSet = new Set<string>();

  const features = fc.features ?? [];
  for (let i = 0; i < features.length; i++) {
    const f = features[i];
    const props = f.properties ?? {};
    const geom = f.geometry;
    if (!geom || !geom.type) continue;
    const fid = String(f.id ?? `feat_${i}`);

    if (props.highway && geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
      const hw = String(props.highway);
      const spec = classifyGeoJsonRoad(hw);
      const pts: Point2M[] = [];
      for (const pair of geom.coordinates) {
        if (!Array.isArray(pair) || pair.length < 2) continue;
        const p = projectLonLat(Number(pair[0]), Number(pair[1]), originLon, originLat);
        pts.push(p);
        if (spec.cls === 'primary' || spec.cls === 'secondary') {
          majorPoints.push(p);
        }
      }
      if (pts.length >= 2) {
        const mid = pts[pts.length >> 1];
        const ck = chunkKey200(mid.x, mid.z);
        chunkSet.add(ck);
        roads.push({
          id: fid,
          name: String(props.name ?? spec.cls),
          highway: hw,
          spec,
          points: pts,
          chunkKey: ck,
        });
        roadSegmentCount += pts.length - 1;
      }
    } else if (props.natural === 'beach' && geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
      const ring = projectRing(geom.coordinates[0], originLon, originLat);
      if (ring.length >= 3) beachPolygons.push(ring);
    } else if (props.natural === 'water' && geom.type === 'Polygon' && Array.isArray(geom.coordinates)) {
      const ring = projectRing(geom.coordinates[0], originLon, originLat);
      if (ring.length >= 3) waterPolygons.push(ring);
    } else if (props.natural === 'coastline' && geom.type === 'LineString' && Array.isArray(geom.coordinates)) {
      const pts = projectRing(geom.coordinates, originLon, originLat);
      if (pts.length >= 2) coastlines.push(pts);
    } else if (props.building && (geom.type === 'Polygon' || geom.type === 'MultiPolygon')) {
      const polyList =
        geom.type === 'Polygon'
          ? [geom.coordinates]
          : Array.isArray(geom.coordinates)
            ? geom.coordinates
            : [];
      for (const polyRaw of polyList) {
        if (!Array.isArray(polyRaw) || polyRaw.length === 0) {
          buildingsSkipped++;
          continue;
        }
        const outer = projectRing(polyRaw[0], originLon, originLat);
        const area = Math.abs(polygonSignedArea(outer));
        if (outer.length < 3 || area < MIN_BUILDING_AREA_M2) {
          buildingsSkipped++;
          continue;
        }
        const holes: Point2M[][] = [];
        for (let hi = 1; hi < polyRaw.length; hi++) {
          const hr = projectRing(polyRaw[hi], originLon, originLat);
          if (hr.length >= 3) holes.push(hr);
        }
        let sx = 0;
        let sz = 0;
        for (const p of outer) {
          sx += p.x;
          sz += p.z;
        }
        const centroid = { x: sx / outer.length, z: sz / outer.length };
        rawBuildings.push({ id: fid, outer, holes, centroid, areaM2: area, props });
      }
    }
  }

  // Coarse spatial hash (30 m cells) for fast major-road proximity lookup
  const majorGrid = new Map<string, Point2M[]>();
  const cell = 30;
  for (const mp of majorPoints) {
    const k = `${Math.floor(mp.x / cell)}:${Math.floor(mp.z / cell)}`;
    let arr = majorGrid.get(k);
    if (!arr) {
      arr = [];
      majorGrid.set(k, arr);
    }
    arr.push(mp);
  }

  const isNearMajor = (c: Point2M): boolean => {
    const gx = Math.floor(c.x / cell);
    const gz = Math.floor(c.z / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const arr = majorGrid.get(`${gx + dx}:${gz + dz}`);
        if (!arr) continue;
        for (const mp of arr) {
          if ((mp.x - c.x) * (mp.x - c.x) + (mp.z - c.z) * (mp.z - c.z) <= 625) return true;
        }
      }
    }
    return false;
  };

  const buildings: ParsedGeoJsonBuilding[] = rawBuildings.map((b) => {
    const nearMajorRoad = isNearMajor(b.centroid);
    const ck = chunkKey200(b.centroid.x, b.centroid.z);
    chunkSet.add(ck);
    return {
      id: b.id,
      outer: b.outer,
      holes: b.holes,
      centroid: b.centroid,
      areaM2: b.areaM2,
      heightM: resolveGeoJsonBuildingHeightM(b.props, b.id, nearMajorRoad),
      nearMajorRoad,
      plasterHex: WARM_PLASTER_PALETTE[detHash32(b.id) % WARM_PLASTER_PALETTE.length],
      chunkKey: ck,
      props: b.props,
    };
  });

  return {
    originLon,
    originLat,
    roads,
    roadSegmentCount,
    buildings,
    buildingsSkipped,
    beachPolygons,
    waterPolygons,
    coastlines,
    chunkKeys: Array.from(chunkSet).sort(),
  };
}
