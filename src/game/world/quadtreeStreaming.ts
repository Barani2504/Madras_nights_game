/**
 * quadtreeStreaming.ts — Quadtree World Streaming & LOD Tier Planner for Full Chennai
 *
 * Replaces the fixed 6×6 uniform chunk grid for macro world streaming across the entire
 * Greater Chennai Corporation perimeter (~42.6 × 21.6 km):
 *   - Tier 0 (FULL):       distance <= 300 m   (full modular buildings, GLBs, street props)
 *   - Tier 1 (MEDIUM):     distance <= 1,000 m (building shells, roads, rail ribbons)
 *   - Tier 2 (HLOD):       distance <= 5,000 m (skyline HLOD silhouettes, arterial corridors)
 *   - Tier 3 (SILHOUETTE): distance >  5,000 m (boundary perimeter silhouette only)
 *
 * Pure, zero-DOM, deterministic, reusable scratch-friendly traversal.
 */

export type QuadtreeLodTier = 0 | 1 | 2 | 3;

export interface QuadtreeNodeBounds {
  readonly id: string;
  readonly depth: number;
  readonly minX: number;
  readonly minZ: number;
  readonly maxX: number;
  readonly maxZ: number;
  readonly cx: number;
  readonly cz: number;
  readonly halfSpan: number;
}

export interface QuadtreeStreamingPlan {
  tier0: QuadtreeNodeBounds[];
  tier1: QuadtreeNodeBounds[];
  tier2: QuadtreeNodeBounds[];
  tier3: QuadtreeNodeBounds[];
}

export const QUADTREE_TIER_DISTANCES_METERS = {
  tier0MaxMeters: 300,
  tier1MaxMeters: 1_000,
  tier2MaxMeters: 5_000,
} as const;

export const STREET_DETAIL_RADIUS_METERS = 1_200;
export const STREET_DETAIL_REBUILD_MOVE_METERS = 300;

export const SECTOR_PERF_BUDGETS = {
  tier0: { maxDrawCalls: 800, maxTriangles: 2_000_000, targetFps: 60 },
  tier1: { maxDrawCalls: 400 },
  overview: { maxDrawCalls: 200 },
} as const;

/** Returns true when player moved >= 300 m from last street-detail synthesis origin. */
export function shouldRebuildStreetDetail(
  lastX: number,
  lastZ: number,
  curX: number,
  curZ: number,
  wuPerMeter = 1.35
): boolean {
  if (!Number.isFinite(lastX) || !Number.isFinite(lastZ)) return true;
  return Math.hypot(curX - lastX, curZ - lastZ) >= STREET_DETAIL_REBUILD_MOVE_METERS * wuPerMeter;
}

export function classifyQuadtreeDistanceTier(distMeters: number): QuadtreeLodTier {
  if (distMeters <= QUADTREE_TIER_DISTANCES_METERS.tier0MaxMeters) return 0;
  if (distMeters <= QUADTREE_TIER_DISTANCES_METERS.tier1MaxMeters) return 1;
  if (distMeters <= QUADTREE_TIER_DISTANCES_METERS.tier2MaxMeters) return 2;
  return 3;
}

function distPointToAabb(px: number, pz: number, b: QuadtreeNodeBounds): number {
  const dx = px < b.minX ? b.minX - px : px > b.maxX ? px - b.maxX : 0;
  const dz = pz < b.minZ ? b.minZ - pz : pz > b.maxZ ? pz - b.maxZ : 0;
  return Math.hypot(dx, dz);
}

/**
 * Hierarchical spatial quadtree covering arbitrary world bounds (e.g., full Chennai GCC).
 * Subdivides around `(focusX, focusZ)` strictly where closer LOD tiers are required so
 * distant regions stay merged as single coarse Tier 3 silhouette nodes.
 */
export class WorldQuadtree {
  public readonly minX: number;
  public readonly minZ: number;
  public readonly size: number;
  public readonly maxDepth: number;
  public readonly wuPerMeter: number;

  constructor(
    minX: number,
    minZ: number,
    maxX: number,
    maxZ: number,
    wuPerMeter = 1.35,
    maxDepth = 7
  ) {
    this.minX = minX;
    this.minZ = minZ;
    this.size = Math.max(maxX - minX, maxZ - minZ, 1);
    this.wuPerMeter = Math.max(0.01, wuPerMeter);
    this.maxDepth = Math.max(1, Math.min(10, maxDepth));
  }

  public evaluate(
    focusX: number,
    focusZ: number,
    out?: QuadtreeStreamingPlan
  ): QuadtreeStreamingPlan {
    const plan: QuadtreeStreamingPlan = out ?? {
      tier0: [],
      tier1: [],
      tier2: [],
      tier3: [],
    };
    plan.tier0.length = 0;
    plan.tier1.length = 0;
    plan.tier2.length = 0;
    plan.tier3.length = 0;

    const visit = (id: string, depth: number, x0: number, z0: number, span: number): void => {
      const half = span * 0.5;
      const node: QuadtreeNodeBounds = {
        id,
        depth,
        minX: x0,
        minZ: z0,
        maxX: x0 + span,
        maxZ: z0 + span,
        cx: x0 + half,
        cz: z0 + half,
        halfSpan: half,
      };
      const distWu = distPointToAabb(focusX, focusZ, node);
      const distMeters = distWu / this.wuPerMeter;
      const spanMeters = span / this.wuPerMeter;
      const tier = classifyQuadtreeDistanceTier(distMeters);

      // Subdivide when the node is larger than the target resolution for its distance tier
      const desiredCellMeters =
        tier === 0 ? 250 : tier === 1 ? 800 : tier === 2 ? 3_200 : 12_000;
      const shouldSplit =
        depth < this.maxDepth &&
        spanMeters > desiredCellMeters * 1.15 &&
        tier < 3;

      if (!shouldSplit) {
        if (tier === 0) plan.tier0.push(node);
        else if (tier === 1) plan.tier1.push(node);
        else if (tier === 2) plan.tier2.push(node);
        else plan.tier3.push(node);
        return;
      }

      visit(`${id}0`, depth + 1, x0, z0, half);
      visit(`${id}1`, depth + 1, x0 + half, z0, half);
      visit(`${id}2`, depth + 1, x0, z0 + half, half);
      visit(`${id}3`, depth + 1, x0 + half, z0 + half, half);
    };

    visit('q', 0, this.minX, this.minZ, this.size);
    return plan;
  }
}
