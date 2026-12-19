import type { OsmRailRouteId, OsmRailStation, OsmRailTrack, OsmRoadPolyline } from './chennaiGeoLoader';

/**
 * chennaiRailAndWater.ts — Real OSM Chennai Rail Network, Level Crossings & Rail LOD
 *
 * Replaces invented C1 loops with routes derived from OpenStreetMap `railway=rail`
 * (`Beach–Tambaram`, `Central–Arakkonam`, `MRTS`, `Suburban`), computes real
 * `rail ∩ road` level crossings via segment-intersection math, and provides
 * distance-based rail LOD tiers.
 */

export type RailLodTier = 0 | 1 | 2;

export interface OsmLevelCrossing {
  readonly id: string;
  readonly x: number;
  readonly z: number;
  readonly route: OsmRailRouteId;
  readonly roadName: string;
  readonly roadClass: OsmRoadPolyline['roadClass'];
}

export interface ChennaiRailRouteSummary {
  readonly route: OsmRailRouteId;
  readonly label: string;
  readonly colorHex: string;
  readonly trackSegments: number;
  readonly stations: OsmRailStation[];
}

export const CHENNAI_RAIL_ROUTE_META: Record<
  OsmRailRouteId,
  { label: string; colorHex: string }
> = {
  beach_tambaram: { label: 'Chennai Beach – Tambaram Suburban', colorHex: '#22c55e' },
  central_arakkonam: { label: 'Chennai Central – Arakkonam Line', colorHex: '#f59e0b' },
  mrts: { label: 'Chennai MRTS Elevated Corridor', colorHex: '#00e5ff' },
  suburban: { label: 'Chennai Suburban / Goods Rail', colorHex: '#a78bfa' },
};

/**
 * Distance-based Rail LOD tier:
 *   - Tier 0 (<= 400 m): full ties, steel rails, pandrol fasteners & OHE masts
 *   - Tier 1 (<= 2,500 m): simplified swept ribbon railbed
 *   - Tier 2 (> 2,500 m): single hairline corridor ribbon / culled fasteners
 */
export function evaluateRailLodTier(distMeters: number): RailLodTier {
  if (distMeters <= 400) return 0;
  if (distMeters <= 2_500) return 1;
  return 2;
}

function segmentsIntersect2D(
  ax: number,
  az: number,
  bx: number,
  bz: number,
  cx: number,
  cz: number,
  dx: number,
  dz: number
): { x: number; z: number } | null {
  const rX = bx - ax;
  const rZ = bz - az;
  const sX = dx - cx;
  const sZ = dz - cz;
  const denom = rX * sZ - rZ * sX;
  if (Math.abs(denom) < 1e-6) return null;
  const t = ((cx - ax) * sZ - (cz - az) * sX) / denom;
  const u = ((cx - ax) * rZ - (cz - az) * rX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: ax + t * rX, z: az + t * rZ };
  }
  return null;
}

/**
 * Computes real level crossings from `rail ∩ road` polyline intersections, deduplicating
 * multi-track parallel crossings within `dedupRadiusWu` (e.g. 25 m = ~33.75 wu @ 1.35 wu/m).
 */
export function computeOsmLevelCrossings(
  tracks: readonly OsmRailTrack[],
  roads: readonly OsmRoadPolyline[],
  dedupRadiusWu = 34,
  maxCrossings = 600
): OsmLevelCrossing[] {
  const out: OsmLevelCrossing[] = [];
  const drivableRoads = roads.filter((r) => r.roadClass !== 'pedestrian');

  // Precompute AABBs for fast rejection across thousands of OSM segments
  const roadBounds = drivableRoads.map((r) => {
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < r.pointCount; i++) {
      const x = r.points[i * 2];
      const z = r.points[i * 2 + 1];
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
    return { minX, minZ, maxX, maxZ };
  });

  const cell = Math.max(1, dedupRadiusWu);
  const seenBuckets = new Set<string>();

  for (let ti = 0; ti < tracks.length; ti++) {
    const tr = tracks[ti];
    // Elevated MRTS viaducts are grade-separated (no surface boom-gate crossing!)
    if (tr.route === 'mrts') continue;
    let tMinX = Infinity, tMinZ = Infinity, tMaxX = -Infinity, tMaxZ = -Infinity;
    for (let i = 0; i < tr.pointCount; i++) {
      const x = tr.points[i * 2];
      const z = tr.points[i * 2 + 1];
      if (x < tMinX) tMinX = x;
      if (x > tMaxX) tMaxX = x;
      if (z < tMinZ) tMinZ = z;
      if (z > tMaxZ) tMaxZ = z;
    }

    for (let ri = 0; ri < drivableRoads.length; ri++) {
      const rb = roadBounds[ri];
      if (tMaxX < rb.minX || tMinX > rb.maxX || tMaxZ < rb.minZ || tMinZ > rb.maxZ) {
        continue;
      }
      const rd = drivableRoads[ri];
      for (let a = 0; a < tr.pointCount - 1; a++) {
        const ax = tr.points[a * 2];
        const az = tr.points[a * 2 + 1];
        const bx = tr.points[(a + 1) * 2];
        const bz = tr.points[(a + 1) * 2 + 1];
        for (let c = 0; c < rd.pointCount - 1; c++) {
          const cx = rd.points[c * 2];
          const cz = rd.points[c * 2 + 1];
          const dx = rd.points[(c + 1) * 2];
          const dz = rd.points[(c + 1) * 2 + 1];
          const hit = segmentsIntersect2D(ax, az, bx, bz, cx, cz, dx, dz);
          if (!hit) continue;
          const bKey = `${Math.round(hit.x / cell)},${Math.round(hit.z / cell)}`;
          if (seenBuckets.has(bKey)) continue;
          seenBuckets.add(bKey);
          out.push({
            id: `osm_lc_${out.length}`,
            x: hit.x,
            z: hit.z,
            route: tr.route,
            roadName: rd.name,
            roadClass: rd.roadClass,
          });
          if (out.length >= maxCrossings) return out;
        }
      }
    }
  }
  return out;
}

export function summarizeOsmRailRoutes(
  tracks: readonly OsmRailTrack[],
  stations: readonly OsmRailStation[]
): ChennaiRailRouteSummary[] {
  const routes: OsmRailRouteId[] = [
    'beach_tambaram',
    'central_arakkonam',
    'mrts',
    'suburban',
  ];
  return routes.map((route) => ({
    route,
    label: CHENNAI_RAIL_ROUTE_META[route].label,
    colorHex: CHENNAI_RAIL_ROUTE_META[route].colorHex,
    trackSegments: tracks.filter((t) => t.route === route).length,
    stations: stations.filter((s) => s.route === route),
  }));
}
