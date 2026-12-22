/**
 * chennaiMap2D.ts — Shared offline 2D map data cache & Canvas renderer for Real Greater Chennai.
 *
 * Uses the compiled MNG1 open-geodata layers from `public/geo/` (OpenStreetMap + DataMeet):
 *  - `chennai_geo_meta.json` (real 550-vertex GCC boundary polygon, landmarks, scale)
 *  - `roads.bin` (23,258 real OSM road polylines across arterial/collector/local/pedestrian)
 *  - `water.bin` (Bay of Bengal coastline, Cooum & Adyar rivers, canals, 741 lakes/temple tanks)
 *  - `rail.bin` (847 real OSM rail tracks across 4 suburban/MRTS routes + 128 real stations)
 *  - `landuse.bin` (3,609 parks, forests, residential/commercial/industrial zones + 1,022 POIs)
 *
 * Drives BOTH the interactive full-city Pause Map (`PauseModal.tsx`) and the rotating circular
 * Radar (`Radar.tsx`) so zero legacy boxy grid geometry is ever shown.
 */

import {
  type ChennaiGeoMeta,
  type OsmCivicPoi,
  type OsmLandusePolygon,
  type OsmRailRouteId,
  type OsmRailStation,
  type OsmRailTrack,
  type OsmRoadPolyline,
  type OsmWaterFeature,
  type WardPopulationData,
  decodeLanduseLayer,
  decodeRailLayer,
  decodeRoadsLayer,
  decodeWaterLayer,
  fetchChennaiGeoMeta,
  fetchMng1Layer,
  isOfflineFallbackMeta,
} from '../world/chennaiGeoLoader';
import { chennaiLatLonToMacroWorld, REAL_CHENNAI_POIS } from '../world/worldCoords';
import { CHENNAI_METRO_LINES } from '../world/chennaiMetroData';

export interface ChennaiMapBounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  width: number;
  height: number;
}

export interface ChennaiMapViewTransform {
  /** World X coordinate at the center of the canvas. */
  centerX: number;
  /** World Z coordinate at the center of the canvas. */
  centerZ: number;
  /** Pixels per macro world unit (1 macro wu = 1 / 1.35 m). */
  scale: number;
  /** Rotation in radians applied around canvas center (used by rotating Radar). */
  rotationRad?: number;
  canvasWidth: number;
  canvasHeight: number;
}

export interface RealChennaiMapData {
  meta: ChennaiGeoMeta;
  bounds: ChennaiMapBounds;
  roads: OsmRoadPolyline[];
  water: OsmWaterFeature[];
  railTracks: OsmRailTrack[];
  railStations: OsmRailStation[];
  landuse: OsmLandusePolygon[];
  pois: OsmCivicPoi[];
  wardPopulation: WardPopulationData | null;
  isOfflineFallback: boolean;
  /** Precomputed AABBs `[minX, minZ, maxX, maxZ]` for fast radar/zoom viewport culling. */
  roadBoxes: Float32Array;
  waterBoxes: Float32Array;
  railBoxes: Float32Array;
  landuseBoxes: Float32Array;
}

export interface ChennaiNeighbourhoodEntry {
  id: string;
  name: string;
  subtitle: string;
  x: number;
  z: number;
  focusDist: number;
  accent: string;
}

export const RAIL_ROUTE_COLORS: Record<OsmRailRouteId, string> = {
  beach_tambaram: '#38bdf8',
  central_arakkonam: '#fb923c',
  mrts: '#2dd4bf',
  suburban: '#a78bfa',
};

export const RAIL_ROUTE_LABELS: Record<OsmRailRouteId, string> = {
  beach_tambaram: 'Beach – Tambaram',
  central_arakkonam: 'Central – Arakkonam',
  mrts: 'MRTS Elevated',
  suburban: 'Suburban Rail',
};

// Anchors the core street slice (13.5 wu/m) directly onto Marina Beach / Triplicane in macro coords (1.35 wu/m)
const CORE_ANCHOR_X = 17_960;
const CORE_ANCHOR_Y = 15_600;
const MACRO_ANCHOR_X = 7_350;
const MACRO_ANCHOR_Z = 1_826;
export const CORE_TO_MACRO_SCALE = 0.1;

export function coreToMacroWorld(coreX: number, coreY: number): { x: number; z: number } {
  return {
    x: MACRO_ANCHOR_X + (coreX - CORE_ANCHOR_X) * CORE_TO_MACRO_SCALE,
    z: MACRO_ANCHOR_Z + (coreY - CORE_ANCHOR_Y) * CORE_TO_MACRO_SCALE,
  };
}

export function macroToCoreWorld(macroX: number, macroZ: number): { x: number; y: number } {
  return {
    x: CORE_ANCHOR_X + (macroX - MACRO_ANCHOR_X) / CORE_TO_MACRO_SCALE,
    y: CORE_ANCHOR_Y + (macroZ - MACRO_ANCHOR_Z) / CORE_TO_MACRO_SCALE,
  };
}

/** Major real Chennai neighbourhoods anchored at verified OSM lat/lon coordinates. */
export const CHENNAI_NEIGHBOURHOODS: readonly ChennaiNeighbourhoodEntry[] = [
  {
    id: 'marina_beach',
    name: 'Marina Beach & Triplicane',
    subtitle: 'Bay of Bengal promenade, Chepauk, Lighthouse shoreline',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.marinaBeach.lat, REAL_CHENNAI_POIS.marinaBeach.lon),
    focusDist: 2_600,
    accent: '#00e5ff',
  },
  {
    id: 'mylapore',
    name: 'Mylapore & Kapaleeshwarar',
    subtitle: 'Temple tank, Santhome coastline, heritage quarters',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.kapaleeshwarar.lat, REAL_CHENNAI_POIS.kapaleeshwarar.lon),
    focusDist: 1_900,
    accent: '#ffd166',
  },
  {
    id: 'george_town',
    name: 'George Town & Parrys',
    subtitle: 'Harbour docks, Broadway bazaars, High Court precinct',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.georgeTown.lat, REAL_CHENNAI_POIS.georgeTown.lon),
    focusDist: 2_400,
    accent: '#ff9e3d',
  },
  {
    id: 'egmore',
    name: 'Egmore & Central Hub',
    subtitle: 'Cooum river bend, Central & Egmore rail terminals',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.egmoreStation.lat, REAL_CHENNAI_POIS.egmoreStation.lon),
    focusDist: 2_200,
    accent: '#38bdf8',
  },
  {
    id: 't_nagar',
    name: 'T. Nagar & Anna Salai',
    subtitle: 'Pondy Bazaar, Mambalam retail & commercial core',
    ...chennaiLatLonToMacroWorld(13.0418, 80.2341),
    focusDist: 2_400,
    accent: '#ff2e88',
  },
  {
    id: 'anna_nagar',
    name: 'Anna Nagar',
    subtitle: 'Planned avenues, Roundtana & western residential hub',
    ...chennaiLatLonToMacroWorld(13.085, 80.2101),
    focusDist: 2_600,
    accent: '#a78bfa',
  },
  {
    id: 'guindy',
    name: 'Guindy & Adyar',
    subtitle: 'Adyar river estuary, National Park & Kathipara junction',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.guindy.lat, REAL_CHENNAI_POIS.guindy.lon),
    focusDist: 2_600,
    accent: '#34d399',
  },
  {
    id: 'omr',
    name: 'Velachery & OMR IT Corridor',
    subtitle: 'MRTS terminus, IT parks & southern expressway',
    ...chennaiLatLonToMacroWorld(REAL_CHENNAI_POIS.omrCorridor.lat, REAL_CHENNAI_POIS.omrCorridor.lon),
    focusDist: 3_400,
    accent: '#2dd4bf',
  },
] as const;

/** Extra map-only place labels across outer Greater Chennai for geographic orientation. */
const OUTER_CHENNAI_LABELS: ReadonlyArray<{ label: string; x: number; z: number; minScale?: number }> = [
  { label: 'GEORGE TOWN', ...chennaiLatLonToMacroWorld(13.0955, 80.2835) },
  { label: 'EGMORE', ...chennaiLatLonToMacroWorld(13.0794, 80.2567) },
  { label: 'MARINA BEACH', ...chennaiLatLonToMacroWorld(13.05, 80.2824) },
  { label: 'MYLAPORE', ...chennaiLatLonToMacroWorld(13.0338, 80.2699) },
  { label: 'T. NAGAR', ...chennaiLatLonToMacroWorld(13.0418, 80.2341) },
  { label: 'ANNA NAGAR', ...chennaiLatLonToMacroWorld(13.085, 80.2101) },
  { label: 'AMBATTUR', ...chennaiLatLonToMacroWorld(13.1143, 80.1548) },
  { label: 'PERAMBUR', ...chennaiLatLonToMacroWorld(13.1148, 80.2337) },
  { label: 'TONDIARPET', ...chennaiLatLonToMacroWorld(13.128, 80.289) },
  { label: 'MADHAVARAM', ...chennaiLatLonToMacroWorld(13.1488, 80.2306) },
  { label: 'PUZHAL', ...chennaiLatLonToMacroWorld(13.16, 80.19) },
  { label: 'ADYAR', ...chennaiLatLonToMacroWorld(13.0012, 80.2565) },
  { label: 'GUINDY', ...chennaiLatLonToMacroWorld(13.0067, 80.2206) },
  { label: 'VELACHERY', ...chennaiLatLonToMacroWorld(12.9815, 80.218) },
  { label: 'OMR CORRIDOR', ...chennaiLatLonToMacroWorld(12.95, 80.242) },
  { label: 'SHOLINGANALLUR', ...chennaiLatLonToMacroWorld(12.901, 80.2279) },
  { label: 'BAY OF BENGAL', ...chennaiLatLonToMacroWorld(13.05, 80.326) },
];

export const PRIORITY_STATION_KEYWORDS: readonly string[] = [
  'central',
  'egmore',
  'chennai beach',
  'guindy',
  'mambalam',
  'velachery',
  'thiruvallikeni',
  'chepauk',
  'mylapore',
  'thirumayilai',
  'perambur',
  'saidapet',
  'saint thomas mount',
  'kodambakkam',
  'park',
  'adyar',
  'royapuram',
];

export function computeChennaiMapBounds(
  boundaryPolygonWu: ReadonlyArray<readonly [number, number]>,
  padX = 2_400,
  padZ = 1_800
): ChennaiMapBounds {
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (let i = 0; i < boundaryPolygonWu.length; i++) {
    const [x, z] = boundaryPolygonWu[i];
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
  }
  if (!Number.isFinite(minX)) {
    minX = -15_000;
    maxX = 15_000;
    minZ = -26_000;
    maxZ = 32_000;
  }
  minX -= padX;
  maxX += padX + 2_200; // Extra room east for Bay of Bengal label
  minZ -= padZ;
  maxZ += padZ;
  return {
    minX,
    maxX,
    minZ,
    maxZ,
    width: maxX - minX,
    height: maxZ - minZ,
  };
}

export function macroToMapPx(
  wx: number,
  wz: number,
  view: ChennaiMapViewTransform
): { x: number; y: number } {
  const dx = (wx - view.centerX) * view.scale;
  const dz = (wz - view.centerZ) * view.scale;
  const rot = view.rotationRad ?? 0;
  if (rot === 0) {
    return {
      x: view.canvasWidth * 0.5 + dx,
      y: view.canvasHeight * 0.5 + dz,
    };
  }
  const cos = Math.cos(rot);
  const sin = Math.sin(rot);
  return {
    x: view.canvasWidth * 0.5 + (dx * cos - dz * sin),
    y: view.canvasHeight * 0.5 + (dx * sin + dz * cos),
  };
}

export function mapPxToMacro(
  px: number,
  py: number,
  view: ChennaiMapViewTransform
): { x: number; z: number } {
  const dx = px - view.canvasWidth * 0.5;
  const dy = py - view.canvasHeight * 0.5;
  const rot = -(view.rotationRad ?? 0);
  const cos = rot === 0 ? 1 : Math.cos(rot);
  const sin = rot === 0 ? 0 : Math.sin(rot);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;
  return {
    x: view.centerX + rx / view.scale,
    z: view.centerZ + ry / view.scale,
  };
}

export function getNearestRealChennaiArea(macroX: number, macroZ: number): string {
  let best = CHENNAI_NEIGHBOURHOODS[0];
  let bestD2 = Infinity;
  for (let i = 0; i < CHENNAI_NEIGHBOURHOODS.length; i++) {
    const n = CHENNAI_NEIGHBOURHOODS[i];
    const d2 = (n.x - macroX) * (n.x - macroX) + (n.z - macroZ) * (n.z - macroZ);
    if (d2 < bestD2) {
      bestD2 = d2;
      best = n;
    }
  }
  return best.name.split(' & ')[0];
}

export function getFitViewTransform(
  bounds: ChennaiMapBounds,
  canvasWidth: number,
  canvasHeight: number
): ChennaiMapViewTransform {
  const scaleX = canvasWidth / Math.max(1, bounds.width);
  const scaleY = canvasHeight / Math.max(1, bounds.height);
  return {
    centerX: (bounds.minX + bounds.maxX) * 0.5,
    centerZ: (bounds.minZ + bounds.maxZ) * 0.5,
    scale: Math.min(scaleX, scaleY) * 0.96,
    rotationRad: 0,
    canvasWidth,
    canvasHeight,
  };
}

function buildFeatureBoxes(features: ReadonlyArray<{ points: Float32Array; pointCount: number }>): Float32Array {
  const boxes = new Float32Array(features.length * 4);
  for (let i = 0; i < features.length; i++) {
    const pts = features[i].points;
    const n = features[i].pointCount;
    let minX = Infinity;
    let minZ = Infinity;
    let maxX = -Infinity;
    let maxZ = -Infinity;
    for (let k = 0; k < n; k++) {
      const x = pts[k * 2];
      const z = pts[k * 2 + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    const o = i * 4;
    boxes[o] = minX;
    boxes[o + 1] = minZ;
    boxes[o + 2] = maxX;
    boxes[o + 3] = maxZ;
  }
  return boxes;
}

const _dataCache = new Map<string, Promise<RealChennaiMapData | null>>();
let _bakedFullCanvas: { data: RealChennaiMapData; canvas: HTMLCanvasElement; view: ChennaiMapViewTransform } | null = null;

export function clearRealChennaiMap2DCache(): void {
  _dataCache.clear();
  _bakedFullCanvas = null;
}

export async function loadRealChennaiMapData(baseUrl = './geo'): Promise<RealChennaiMapData | null> {
  if (typeof fetch !== 'function') return null;
  const existing = _dataCache.get(baseUrl);
  if (existing) return existing;

  const promise = (async () => {
    const [meta, roadsRaw, waterRaw, railRaw, landuseRaw, wardPop] = await Promise.all([
      fetchChennaiGeoMeta(baseUrl),
      fetchMng1Layer(`${baseUrl}/roads.bin`),
      fetchMng1Layer(`${baseUrl}/water.bin`),
      fetchMng1Layer(`${baseUrl}/rail.bin`),
      fetchMng1Layer(`${baseUrl}/landuse.bin`),
      fetch(`${baseUrl}/ward_population.json`)
        .then((r) => (r.ok ? (r.json() as Promise<WardPopulationData>) : null))
        .catch(() => null),
    ]);
    if (!meta) return null;

    const roads = roadsRaw ? decodeRoadsLayer(roadsRaw) : [];
    const water = waterRaw ? decodeWaterLayer(waterRaw) : [];
    const rail = railRaw ? decodeRailLayer(railRaw) : { tracks: [], stations: [] };
    const landuse = landuseRaw ? decodeLanduseLayer(landuseRaw) : { polygons: [], pois: [] };

    const data: RealChennaiMapData = {
      meta,
      bounds: computeChennaiMapBounds(meta.boundaryPolygonWu),
      roads,
      water,
      railTracks: rail.tracks,
      railStations: rail.stations,
      landuse: landuse.polygons,
      pois: landuse.pois,
      wardPopulation: wardPop,
      isOfflineFallback: isOfflineFallbackMeta(meta),
      roadBoxes: buildFeatureBoxes(roads),
      waterBoxes: buildFeatureBoxes(water),
      railBoxes: buildFeatureBoxes(rail.tracks),
      landuseBoxes: buildFeatureBoxes(landuse.polygons),
    };
    return data;
  })();

  _dataCache.set(baseUrl, promise);
  return promise;
}

export interface DrawChennaiOptions {
  showLabels?: boolean;
  showStationDots?: boolean;
  showLandmarks?: boolean;
  showBoundaryOutline?: boolean;
  showLocalRoads?: boolean;
  radarStyle?: boolean;
  /** Render Chennai Metro Phase 1 Blue/Green lines & stations (2026 mode only). */
  showMetro?: boolean;
  /** Render Chennai Metro Phase 2 Corridors 3/4/5 dashed under-construction lines. */
  showPhase2Metro?: boolean;
}

function tracePolyline(ctx: CanvasRenderingContext2D, pts: Float32Array, count: number, close = false): void {
  if (count < 2) return;
  ctx.moveTo(pts[0], pts[1]);
  for (let i = 1; i < count; i++) {
    ctx.lineTo(pts[i * 2], pts[i * 2 + 1]);
  }
  if (close) ctx.closePath();
}

/**
 * Renders the real Greater Chennai Corporation map directly in world coordinates
 * onto `ctx` using the active camera `view` transform and fast AABB viewport culling.
 */
export function drawRealChennaiVectorLayer(
  ctx: CanvasRenderingContext2D,
  data: RealChennaiMapData,
  view: ChennaiMapViewTransform,
  opts: DrawChennaiOptions = {}
): void {
  const {
    showLabels = true,
    showStationDots = true,
    showLandmarks = true,
    showBoundaryOutline = true,
    showLocalRoads = view.scale >= 0.032,
    radarStyle = false,
    showMetro = false,
    showPhase2Metro = false,
  } = opts;

  const w = view.canvasWidth;
  const h = view.canvasHeight;
  const invScale = 1 / Math.max(0.0001, view.scale);
  const rot = view.rotationRad ?? 0;

  // Generous world-space culling box (handles arbitrary rotation cleanly using half-diagonal)
  const halfDiagWorld = Math.hypot(w, h) * 0.52 * invScale;
  const cMinX = view.centerX - halfDiagWorld;
  const cMaxX = view.centerX + halfDiagWorld;
  const cMinZ = view.centerZ - halfDiagWorld;
  const cMaxZ = view.centerZ + halfDiagWorld;

  // 1. Bay of Bengal ocean backdrop
  ctx.save();
  ctx.fillStyle = radarStyle ? '#061a2a' : '#051523';
  ctx.fillRect(0, 0, w, h);

  // Subtle bathymetry contour lines in ocean space for crisp cartographic polish
  if (!radarStyle) {
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.045)';
    ctx.lineWidth = 1;
    const gridPx = Math.max(32, 6000 * view.scale);
    for (let gx = (w * 0.5) % gridPx; gx < w; gx += gridPx) {
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, h);
      ctx.stroke();
    }
    for (let gy = (h * 0.5) % gridPx; gy < h; gy += gridPx) {
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(w, gy);
      ctx.stroke();
    }
  }

  // Transform canvas into macro world space
  ctx.translate(w * 0.5, h * 0.5);
  if (rot !== 0) ctx.rotate(rot);
  ctx.scale(view.scale, view.scale);
  ctx.translate(-view.centerX, -view.centerZ);

  // 2. Real Greater Chennai Corporation landmass polygon (with golden Marina coastal sand glow)
  const poly = data.meta.boundaryPolygonWu;
  if (poly.length >= 3) {
    ctx.beginPath();
    ctx.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) {
      ctx.lineTo(poly[i][0], poly[i][1]);
    }
    ctx.closePath();

    // Subtle beach/coastal rim along eastern edge
    ctx.lineJoin = 'round';
    ctx.strokeStyle = radarStyle ? '#3e3b2b' : '#413d29';
    ctx.lineWidth = Math.max(180, 3.8 * invScale);
    ctx.stroke();

    ctx.fillStyle = radarStyle ? '#0f202f' : '#0e1d2a';
    ctx.fill();

    // Clip all landuse/roads inside the real GCC polygon silhouette
    ctx.save();
    ctx.clip();

    // 3. Real Landuse zones (parks, forests, residential, commercial, industrial)
    const drawLanduseKind = (kinds: ReadonlySet<string>, fill: string) => {
      ctx.beginPath();
      for (let i = 0; i < data.landuse.length; i++) {
        const lu = data.landuse[i];
        if (!kinds.has(lu.kind) || lu.pointCount < 3) continue;
        const o = i * 4;
        if (
          data.landuseBoxes[o + 2] < cMinX ||
          data.landuseBoxes[o] > cMaxX ||
          data.landuseBoxes[o + 3] < cMinZ ||
          data.landuseBoxes[o + 1] > cMaxZ
        ) {
          continue;
        }
        tracePolyline(ctx, lu.points, lu.pointCount, true);
      }
      ctx.fillStyle = fill;
      ctx.fill();
    };

    drawLanduseKind(new Set(['residential']), radarStyle ? 'rgba(30, 52, 68, 0.55)' : 'rgba(26, 46, 61, 0.65)');
    drawLanduseKind(new Set(['industrial']), radarStyle ? 'rgba(72, 58, 44, 0.45)' : 'rgba(78, 60, 40, 0.42)');
    drawLanduseKind(new Set(['commercial', 'retail']), radarStyle ? 'rgba(84, 42, 74, 0.36)' : 'rgba(110, 44, 92, 0.28)');
    drawLanduseKind(
      new Set(['park', 'forest', 'grass', 'recreation_ground']),
      radarStyle ? 'rgba(24, 92, 68, 0.68)' : 'rgba(20, 88, 64, 0.62)'
    );

    // 4. Real Water polygons (lakes, temple tanks, reservoirs)
    ctx.beginPath();
    for (let i = 0; i < data.water.length; i++) {
      const wf = data.water[i];
      if (wf.kind !== 'water_poly' || wf.pointCount < 3) continue;
      const o = i * 4;
      if (
        data.waterBoxes[o + 2] < cMinX ||
        data.waterBoxes[o] > cMaxX ||
        data.waterBoxes[o + 3] < cMinZ ||
        data.waterBoxes[o + 1] > cMaxZ
      ) {
        continue;
      }
      tracePolyline(ctx, wf.points, wf.pointCount, true);
    }
    ctx.fillStyle = '#07314c';
    ctx.fill();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = Math.max(12, 0.7 * invScale);
    ctx.stroke();

    // 5. Real Rivers & Canals (Cooum, Adyar, Buckingham Canal, Mambalam Canal)
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < data.water.length; i++) {
      const wf = data.water[i];
      if (wf.kind !== 'river' && wf.kind !== 'canal') continue;
      const o = i * 4;
      if (
        data.waterBoxes[o + 2] < cMinX ||
        data.waterBoxes[o] > cMaxX ||
        data.waterBoxes[o + 3] < cMinZ ||
        data.waterBoxes[o + 1] > cMaxZ
      ) {
        continue;
      }
      tracePolyline(ctx, wf.points, wf.pointCount, false);
    }
    ctx.strokeStyle = '#0c4a6e';
    ctx.lineWidth = Math.max(120, (radarStyle ? 4.8 : 2.8) * invScale);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.42)';
    ctx.lineWidth = Math.max(36, (radarStyle ? 1.4 : 0.9) * invScale);
    ctx.stroke();

    // 6. Real OSM Road Network Hierarchy (local -> collector -> arterial)
    const drawRoads = (cls: string, stroke: string, pxWidth: number, minWorldWidth = 0) => {
      ctx.beginPath();
      for (let i = 0; i < data.roads.length; i++) {
        const rd = data.roads[i];
        if (rd.roadClass !== cls || rd.pointCount < 2) continue;
        const o = i * 4;
        if (
          data.roadBoxes[o + 2] < cMinX ||
          data.roadBoxes[o] > cMaxX ||
          data.roadBoxes[o + 3] < cMinZ ||
          data.roadBoxes[o + 1] > cMaxZ
        ) {
          continue;
        }
        tracePolyline(ctx, rd.points, rd.pointCount, false);
      }
      ctx.strokeStyle = stroke;
      ctx.lineWidth = Math.max(minWorldWidth, pxWidth * invScale);
      ctx.stroke();
    };

    if (showLocalRoads) {
      drawRoads('local', radarStyle ? 'rgba(66, 98, 120, 0.72)' : 'rgba(50, 79, 99, 0.58)', radarStyle ? 1.25 : 0.7, 9);
    }
    drawRoads('collector', radarStyle ? '#3b617a' : '#2d5066', radarStyle ? 2.1 : 1.05, 16);
    drawRoads('arterial', radarStyle ? '#5e92b2' : '#4a7f9e', radarStyle ? 3.2 : 1.75, 28);

    // 7. Real OSM Suburban & MRTS Railway Tracks
    const routes: OsmRailRouteId[] = ['suburban', 'central_arakkonam', 'beach_tambaram', 'mrts'];
    for (const route of routes) {
      ctx.beginPath();
      for (let i = 0; i < data.railTracks.length; i++) {
        const tr = data.railTracks[i];
        if (tr.route !== route || tr.pointCount < 2) continue;
        const o = i * 4;
        if (
          data.railBoxes[o + 2] < cMinX ||
          data.railBoxes[o] > cMaxX ||
          data.railBoxes[o + 3] < cMinZ ||
          data.railBoxes[o + 1] > cMaxZ
        ) {
          continue;
        }
        tracePolyline(ctx, tr.points, tr.pointCount, false);
      }
      ctx.strokeStyle = 'rgba(6, 16, 26, 0.9)';
      ctx.lineWidth = (radarStyle ? 3.1 : 2.5) * invScale;
      ctx.stroke();
      ctx.strokeStyle = RAIL_ROUTE_COLORS[route];
      ctx.lineWidth = (radarStyle ? 1.7 : 1.35) * invScale;
      ctx.setLineDash([4.5 * invScale, 2.5 * invScale]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore(); // unclip GCC boundary

    // Real GCC coast & city boundary outline
    if (showBoundaryOutline) {
      ctx.beginPath();
      ctx.moveTo(poly[0][0], poly[0][1]);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i][0], poly[i][1]);
      }
      ctx.closePath();
      ctx.strokeStyle = radarStyle ? 'rgba(0, 229, 255, 0.48)' : 'rgba(0, 229, 255, 0.55)';
      ctx.lineWidth = (radarStyle ? 1.4 : 1.3) * invScale;
      ctx.stroke();
    }
  }

  // Real shoreline coastline polish (east coast Bay of Bengal surf accent)
  ctx.beginPath();
  for (let i = 0; i < data.water.length; i++) {
    const wf = data.water[i];
    if (wf.kind !== 'coastline' || wf.pointCount < 2) continue;
    const o = i * 4;
    if (
      data.waterBoxes[o + 2] < cMinX ||
      data.waterBoxes[o] > cMaxX ||
      data.waterBoxes[o + 3] < cMinZ ||
      data.waterBoxes[o + 1] > cMaxZ
    ) {
      continue;
    }
    tracePolyline(ctx, wf.points, wf.pointCount, false);
  }
  ctx.strokeStyle = 'rgba(0, 229, 255, 0.35)';
  ctx.lineWidth = 1.15 * invScale;
  ctx.stroke();

  // 8. Real Chennai Railway Station dots (drawn in world space, sized in screen px)
  if (showStationDots) {
    const dotR = (radarStyle ? 2.4 : 2.3) * invScale;
    const strokeW = 0.85 * invScale;
    for (let i = 0; i < data.railStations.length; i++) {
      const st = data.railStations[i];
      if (!showMetro && st.route === 'mrts') continue; // MRTS opened 1995; hidden in 1987 mode
      if (st.x < cMinX || st.x > cMaxX || st.z < cMinZ || st.z > cMaxZ) continue;
      ctx.beginPath();
      ctx.arc(st.x, st.z, dotR, 0, Math.PI * 2);
      ctx.fillStyle = '#07111a';
      ctx.fill();
      ctx.strokeStyle = RAIL_ROUTE_COLORS[st.route] ?? '#38bdf8';
      ctx.lineWidth = strokeW;
      ctx.stroke();
    }
  }

  // 8b. Chennai Metro Phase 1 (Blue #3281c4 / Green #16a34a) & Phase 2 dashed (2026 mode only)
  if (showMetro) {
    for (let li = 0; li < CHENNAI_METRO_LINES.length; li++) {
      const line = CHENNAI_METRO_LINES[li];
      if (line.status === 'under_construction' && !showPhase2Metro) continue;
      const pts = line.stations.map((s) => chennaiLatLonToMacroWorld(s.lat, s.lon));
      if (pts.length < 2) continue;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].z);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].z);
      }
      ctx.strokeStyle = line.colorHex;
      ctx.lineWidth = (line.status === 'operational' ? 2.6 : 1.7) * invScale;
      if (line.status === 'under_construction') {
        ctx.setLineDash([5 * invScale, 4 * invScale]);
        ctx.globalAlpha = 0.78;
      }
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      if (showStationDots) {
        const dotR = (line.status === 'operational' ? 2.7 : 1.9) * invScale;
        for (let i = 0; i < pts.length; i++) {
          const st = line.stations[i];
          const p = pts[i];
          if (p.x < cMinX || p.x > cMaxX || p.z < cMinZ || p.z > cMaxZ) continue;
          ctx.beginPath();
          ctx.arc(p.x, p.z, st.interchange ? dotR * 1.45 : dotR, 0, Math.PI * 2);
          ctx.fillStyle = st.interchange ? '#fbbf24' : '#06111c';
          ctx.fill();
          ctx.strokeStyle = line.colorHex;
          ctx.lineWidth = (st.interchange ? 1.4 : 1.0) * invScale;
          ctx.stroke();
        }
      }
    }
  }

  ctx.restore();

  // 9. Screen-space crisp upright typography labels (neighbourhoods, Bay of Bengal, hero landmarks)
  if (showLabels) {
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const showDense = view.scale >= 0.04;
    ctx.font = `700 ${showDense ? 10 : 9}px "JetBrains Mono", monospace`;
    for (let i = 0; i < OUTER_CHENNAI_LABELS.length; i++) {
      const lbl = OUTER_CHENNAI_LABELS[i];
      const p = macroToMapPx(lbl.x, lbl.z, view);
      if (p.x < -30 || p.x > w + 30 || p.y < -16 || p.y > h + 16) continue;
      const isSea = lbl.label === 'BAY OF BENGAL';
      ctx.fillStyle = 'rgba(4, 12, 20, 0.82)';
      ctx.fillText(lbl.label, p.x + 1, p.y + 1);
      ctx.fillStyle = isSea ? 'rgba(56, 189, 248, 0.72)' : 'rgba(207, 228, 238, 0.78)';
      ctx.fillText(lbl.label, p.x, p.y);
    }
    ctx.restore();
  }

  if (showLandmarks) {
    ctx.save();
    const lms = Object.values(data.meta.landmarks);
    for (let i = 0; i < lms.length; i++) {
      const lm = lms[i];
      const p = macroToMapPx(lm.x, lm.z, view);
      if (p.x < -20 || p.x > w + 20 || p.y < -20 || p.y > h + 20) continue;
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = '#07111a';
      ctx.fill();
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, 1.8, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd166';
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Returns a cached high-resolution offscreen canvas of the entire real Greater Chennai city
 * for silky 60 fps panning/zooming in the Pause Menu City Map.
 */
export function getOrBakeFullChennaiBaseCanvas(
  data: RealChennaiMapData
): { canvas: HTMLCanvasElement; view: ChennaiMapViewTransform } | null {
  if (typeof document === 'undefined') return null;
  if (_bakedFullCanvas && _bakedFullCanvas.data === data) {
    return { canvas: _bakedFullCanvas.canvas, view: _bakedFullCanvas.view };
  }
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1792;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const view = getFitViewTransform(data.bounds, canvas.width, canvas.height);
  drawRealChennaiVectorLayer(ctx, data, view, {
    showLabels: false,
    showStationDots: false,
    showLandmarks: false,
    showBoundaryOutline: true,
    showLocalRoads: true,
    radarStyle: false,
  });

  _bakedFullCanvas = { data, canvas, view };
  return { canvas, view };
}
