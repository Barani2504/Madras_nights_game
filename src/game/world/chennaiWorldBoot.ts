import {
  type ChennaiGeoMeta,
  type OsmBuildingFootprint,
  type OsmCivicPoi,
  type OsmFootpathPolyline,
  type OsmLandusePolygon,
  type OsmRailStation,
  type OsmRailTrack,
  type OsmRoadPolyline,
  type OsmWaterFeature,
  createOfflineChennaiGeoMetaFallback,
  decodeBuildingsLayer,
  decodeFootpathsLayer,
  decodeLanduseLayer,
  decodeRailLayer,
  decodeRoadsLayer,
  decodeWaterLayer,
  fetchChennaiGeoMeta,
  fetchMng1Layer,
} from './chennaiGeoLoader';
import {
  type ChennaiRailRouteSummary,
  type OsmLevelCrossing,
  computeOsmLevelCrossings,
  summarizeOsmRailRoutes,
} from './chennaiRailAndWater';
import { TrafficGraph } from '../systems/trafficGraph';
import { chennaiLatLonToMacroWorld, REAL_CHENNAI_POIS } from './worldCoords';

/**
 * chennaiWorldBoot.ts — Single Default Real Greater Chennai World Loader
 *
 * Loads the compiled MNG1 OpenStreetMap / DataMeet layers from `public/geo/`
 * and builds the default `ChennaiWorldData` object used by `MarinaEngine` on boot.
 */

export interface ChennaiWorldData {
  readonly meta: ChennaiGeoMeta;
  readonly roads: OsmRoadPolyline[];
  readonly buildings: OsmBuildingFootprint[];
  readonly water: OsmWaterFeature[];
  readonly rail: {
    tracks: OsmRailTrack[];
    stations: OsmRailStation[];
  };
  readonly footpaths: OsmFootpathPolyline[];
  readonly landuse: {
    polygons: OsmLandusePolygon[];
    pois: OsmCivicPoi[];
  };
  readonly trafficGraph: TrafficGraph;
  readonly levelCrossings: OsmLevelCrossing[];
  readonly routeSummary: ChennaiRailRouteSummary[];
  readonly spawn: {
    readonly x: number;
    readonly z: number;
    readonly yaw: number;
  };
  readonly isOfflineFallback: boolean;
}

/** Real Marina Beach spawn coordinate (13.0499526°N, 80.2824026°E), facing inland west (+PI/2). */
const _marinaPt = chennaiLatLonToMacroWorld(
  REAL_CHENNAI_POIS.marinaBeach.lat,
  REAL_CHENNAI_POIS.marinaBeach.lon
);

export const MARINA_BEACH_SPAWN = {
  x: _marinaPt.x,
  z: _marinaPt.z,
  yaw: Math.PI / 2,
} as const;

function resolveGeoUrl(baseUrl: string, layerFile: string): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  const cleanFile = layerFile.replace(/^\/+/, '');
  if (cleanFile.startsWith('geo/') && cleanBase.endsWith('/geo')) {
    return `${cleanBase}/${cleanFile.slice(4)}`;
  }
  return `${cleanBase}/${cleanFile}`;
}

/**
 * Synchronous minimal offline fallback used during constructor initialisation before
 * `loadRealChennaiWorld()` resolves (or in headless tests without HTTP access).
 */
export function createOfflineChennaiWorldData(): ChennaiWorldData {
  const meta = createOfflineChennaiGeoMetaFallback();
  return {
    meta,
    roads: [],
    buildings: [],
    water: [],
    rail: { tracks: [], stations: [] },
    footpaths: [],
    landuse: { polygons: [], pois: [] },
    trafficGraph: TrafficGraph.fromOsmRoads([], meta.worldScale.macroWuPerMeter || 1.35),
    levelCrossings: [],
    routeSummary: [],
    spawn: { ...MARINA_BEACH_SPAWN },
    isOfflineFallback: true,
  };
}

/**
 * Default world loader: fetches GCC metadata + all 6 compiled MNG1 layers from `public/geo/`,
 * decodes them, constructs the real OSM `TrafficGraph`, and computes `rail ∩ road` crossings.
 */
export async function loadRealChennaiWorld(baseUrl = './geo'): Promise<ChennaiWorldData> {
  const fetchedMeta = await fetchChennaiGeoMeta(baseUrl);
  const meta = fetchedMeta ?? createOfflineChennaiGeoMetaFallback();
  const isOfflineFallback = fetchedMeta === null;
  const wuPerM = meta.worldScale.macroWuPerMeter || 1.35;

  const roadsFile = meta.layers?.roads?.file ?? 'roads.bin';
  const bldFile = meta.layers?.buildings?.file ?? 'buildings.bin';
  const waterFile = meta.layers?.water?.file ?? 'water.bin';
  const railFile = meta.layers?.rail?.file ?? 'rail.bin';
  const footFile = meta.layers?.footpaths?.file ?? 'footpaths.bin';
  const landFile = meta.layers?.landuse?.file ?? 'landuse.bin';

  const [roadsRaw, bldRaw, waterRaw, railRaw, footRaw, landRaw] = isOfflineFallback
    ? [null, null, null, null, null, null]
    : await Promise.all([
        fetchMng1Layer(resolveGeoUrl(baseUrl, roadsFile)),
        fetchMng1Layer(resolveGeoUrl(baseUrl, bldFile)),
        fetchMng1Layer(resolveGeoUrl(baseUrl, waterFile)),
        fetchMng1Layer(resolveGeoUrl(baseUrl, railFile)),
        fetchMng1Layer(resolveGeoUrl(baseUrl, footFile)),
        fetchMng1Layer(resolveGeoUrl(baseUrl, landFile)),
      ]);

  const roads = roadsRaw ? decodeRoadsLayer(roadsRaw) : [];
  const buildings = bldRaw ? decodeBuildingsLayer(bldRaw) : [];
  const water = waterRaw ? decodeWaterLayer(waterRaw) : [];
  const rail = railRaw ? decodeRailLayer(railRaw) : { tracks: [], stations: [] };
  const footpaths = footRaw ? decodeFootpathsLayer(footRaw) : [];
  const landuse = landRaw ? decodeLanduseLayer(landRaw) : { polygons: [], pois: [] };

  const trafficGraph = TrafficGraph.fromOsmRoads(roads, wuPerM);
  const levelCrossings =
    roads.length > 0 && rail.tracks.length > 0 ? computeOsmLevelCrossings(rail.tracks, roads) : [];
  const routeSummary =
    rail.tracks.length > 0 ? summarizeOsmRailRoutes(rail.tracks, rail.stations) : [];

  return {
    meta,
    roads,
    buildings,
    water,
    rail,
    footpaths,
    landuse,
    trafficGraph,
    levelCrossings,
    routeSummary,
    spawn: { ...MARINA_BEACH_SPAWN },
    isOfflineFallback,
  };
}
