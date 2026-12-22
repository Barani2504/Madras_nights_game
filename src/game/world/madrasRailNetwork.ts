import {
  decodeRailLayer,
  decodeRoadsLayer,
  fetchMng1Layer,
  type OsmRailStation,
  type OsmRailTrack,
} from './chennaiGeoLoader';
import {
  computeOsmLevelCrossings,
  evaluateRailLodTier,
  summarizeOsmRailRoutes,
  type ChennaiRailRouteSummary,
  type OsmLevelCrossing,
  type RailLodTier,
} from './chennaiRailAndWater';

/**
 * madrasRailNetwork.ts — Real OpenStreetMap Greater Chennai Rail Network Loader
 *
 * The invented dual C1 loops (`RAIL_LOOPS`) and 9 fabricated station literals have been
 * removed. All rail corridors (Beach–Tambaram, Central–Arakkonam, MRTS, Suburban),
 * 128 station dwell points, and real `rail ∩ road` level crossings derive from `public/geo/rail.bin`
 * and `public/geo/roads.bin`.
 */

export {
  computeOsmLevelCrossings,
  evaluateRailLodTier,
  summarizeOsmRailRoutes,
  type ChennaiRailRouteSummary,
  type OsmLevelCrossing,
  type RailLodTier,
};

export type RailLoopId = 'beach_tambaram' | 'central_arakkonam' | 'mrts' | 'suburban';

export const RAIL_TRAIN_CAR_ASSETS: readonly ('env_train_loco' | 'env_train_coach')[] = [
  'env_train_loco',
  'env_train_coach',
  'env_train_coach',
  'env_train_coach',
] as const;

export const RAIL_CAR_SPACING_WU = 250;
export const RAIL_CAR_HALF_WIDTH_WU = 23;
export const RAIL_CAR_HALF_LEN_WU = 124;

export interface RailSamplePoint {
  x: number;
  y3: number;
  z: number;
  tx: number;
  tz: number;
  yaw: number;
  pitch: number;
  curvature: number;
  isCurve: boolean;
}

export interface ArticulatedCarPose {
  x: number;
  y3: number;
  z: number;
  yaw: number;
  pitch: number;
}

export interface OsmRailNetworkData {
  readonly tracks: readonly OsmRailTrack[];
  readonly stations: readonly OsmRailStation[];
  readonly levelCrossings: readonly OsmLevelCrossing[];
  readonly routeSummary: readonly ChennaiRailRouteSummary[];
}

/**
 * Loads real OpenStreetMap Chennai railway corridors (`rail.bin`) and road intersections
 * (`roads.bin`) to derive Beach–Tambaram, Central–Arakkonam, MRTS, and suburban routes,
 * station dwell points, and real `rail ∩ road` level crossings (skipping elevated MRTS).
 */
export async function loadOsmRailNetwork(baseUrl = './geo'): Promise<OsmRailNetworkData | null> {
  const [railRaw, roadsRaw] = await Promise.all([
    fetchMng1Layer(`${baseUrl}/rail.bin`),
    fetchMng1Layer(`${baseUrl}/roads.bin`),
  ]);
  if (!railRaw) return null;
  const { tracks, stations } = decodeRailLayer(railRaw);
  const roads = roadsRaw ? decodeRoadsLayer(roadsRaw) : [];
  const levelCrossings = roads.length > 0 ? computeOsmLevelCrossings(tracks, roads) : [];
  return {
    tracks,
    stations,
    levelCrossings,
    routeSummary: summarizeOsmRailRoutes(tracks, stations),
  };
}
