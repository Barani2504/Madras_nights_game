import type { ChennaiGeoMeta, OsmBuildingFootprint } from './chennaiGeoLoader';
import { getGroundHeight } from './terrainHeight';
import { overlapsReservedCustomZone } from './madrasCustomWorld';

/**
 * chennaiBuildings.ts — OSM Building Extrusion & Real Landmark Anchoring
 *
 * Converts OSM footprints from `buildings.bin` into terrain-snapped building boxes/extrusions:
 *   - Height derived from `building:levels` (default 2–3 floors, capped at 15 floors outside core)
 *   - Footprints already inset 0.5 m from road edges by `tools/build_chennai_geo.py`
 *   - Preserves `resolveBuildingCustomAssignment()` strictly for reserved landmark zones;
 *     matches hero GLB landmarks to their real Chennai OSM coordinates:
 *       * Kapaleeshwarar Temple (13.03376, 80.2699156) -> env_hindu_temple
 *       * Marina Beach (13.0499526, 80.2824026)
 *       * Chennai Egmore Station (13.079444, 80.256667) -> env_dao_train_station
 */

export interface ExtrudedOsmBuilding {
  readonly id: string;
  readonly cx: number;
  readonly cz: number;
  readonly groundY: number;
  readonly w: number;
  readonly d: number;
  readonly heightWu: number;
  readonly levels: number;
  readonly isCore: boolean;
  readonly useReservedCustomLandmark: boolean;
}

export interface RealLandmarkMatch {
  readonly key: string;
  readonly name: string;
  readonly assetId: string;
  readonly lat: number;
  readonly lon: number;
  readonly x: number;
  readonly z: number;
}

export function buildExtrudedOsmBuildings(
  footprints: readonly OsmBuildingFootprint[],
  wuPerMeter = 1.35
): ExtrudedOsmBuilding[] {
  const out: ExtrudedOsmBuilding[] = [];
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
    const clampedLevels = fp.isCore ? Math.max(1, fp.levels) : Math.max(1, Math.min(15, fp.levels));
    const heightM = Math.min(fp.isCore ? 120 : 48, Math.max(3.2, fp.heightMeters || clampedLevels * 3.2));
    const cx = fp.centroidX;
    const cz = fp.centroidZ;

    out.push({
      id: `osm_bld_${i}`,
      cx,
      cz,
      groundY: fp.isCore ? getGroundHeight(cx, cz) : 0,
      w,
      d,
      heightWu: heightM * wuPerMeter,
      levels: clampedLevels,
      isCore: fp.isCore,
      useReservedCustomLandmark: fp.isCore
        ? overlapsReservedCustomZone(cx - w * 0.5, cz - d * 0.5, w, d)
        : false,
    });
  }
  return out;
}

export function extractRealLandmarkMatches(meta: ChennaiGeoMeta): RealLandmarkMatch[] {
  return Object.entries(meta.landmarks).map(([key, val]) => ({
    key,
    name: val.name,
    assetId: val.assetId,
    lat: val.lat,
    lon: val.lon,
    x: val.x,
    z: val.z,
  }));
}
