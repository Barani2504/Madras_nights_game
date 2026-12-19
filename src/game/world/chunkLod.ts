import {
  chunkKeyFromCoord,
  parseChunkKey,
  WORLD_CHUNKS_X,
  WORLD_CHUNKS_Y,
  worldToChunkCoord,
} from './worldCoords';

/**
 * chunkLod.ts — Stage 3 Chunk LOD / HLOD / Skyline Residency Planner
 *
 * Assigns each 256 m × 256 m Madras world chunk a deterministic LOD tier based on
 * Chebyshev chunk distance from the active focus:
 *   - 0 (FULL):     Near chunks (dist <= 1) — modular building kit, windows, signage,
 *                   wires, banyan/neem trees, beach grass, and street props active.
 *   - 1 (MID):      Medium chunks (1 < dist <= loadRadius) — main building shells, roofs,
 *                   spires, roads, palms, and lamps; fine modular trim & small props hidden.
 *   - 2 (HLOD):     Far horizon chunks (loadRadius < dist <= hlodRadius) — lightweight
 *                   1-2 draw-call HLOD skyline silhouette + coarse terrain skirt so distant
 *                   Madras districts remain visible without popping into a void.
 *   - 3 (CULLED):   Beyond hlodRadius (+1 hysteresis for unload) — unloaded & disposed.
 *
 * Pure, deterministic, zero per-frame allocations when reusing scratch containers.
 */

export {
  WorldQuadtree,
  classifyQuadtreeDistanceTier,
  QUADTREE_TIER_DISTANCES_METERS,
  type QuadtreeLodTier,
  type QuadtreeNodeBounds,
  type QuadtreeStreamingPlan,
} from './quadtreeStreaming';

export type ChunkLodTier = 0 | 1 | 2 | 3;

export interface ChunkLodAssignment {
  key: string;
  tier: ChunkLodTier;
}

export interface ChunkLodPlan {
  centerCx: number;
  centerCy: number;
  fullKeys: string[];
  midKeys: string[];
  hlodKeys: string[];
  toUnload: string[];
}

export function createChunkLodPlanScratch(): ChunkLodPlan {
  return {
    centerCx: -1,
    centerCy: -1,
    fullKeys: [],
    midKeys: [],
    hlodKeys: [],
    toUnload: [],
  };
}

const _coordScratch = { cx: 0, cy: 0 };

/**
 * Evaluates a single chunk's target LOD tier given its Chebyshev chunk distance from center.
 */
export function evaluateChunkLodTier(
  chebyshevDist: number,
  loadRadius: number,
  hlodRadius: number,
  modularDetailEnabled: boolean
): ChunkLodTier {
  const loadR = Math.max(1, Math.floor(loadRadius));
  const hlodR = Math.max(loadR, Math.floor(hlodRadius));

  if (chebyshevDist <= 1 && modularDetailEnabled) return 0;
  if (chebyshevDist <= loadR) return 1;
  if (chebyshevDist <= hlodR) return 2;
  return 3;
}

/**
 * Computes full/mid/hlod/unload chunk lists around `(focusX, focusZ)` with +1 Chebyshev
 * unload hysteresis to prevent boundary thrashing.
 */
export function computeChunkLodPlan(
  focusX: number,
  focusZ: number,
  loadRadius: number,
  hlodRadius: number,
  modularDetailEnabled: boolean,
  currentlyLoadedKeys: ReadonlySet<string>,
  out?: ChunkLodPlan
): ChunkLodPlan {
  const plan = out ?? createChunkLodPlanScratch();
  plan.fullKeys.length = 0;
  plan.midKeys.length = 0;
  plan.hlodKeys.length = 0;
  plan.toUnload.length = 0;

  const coord = worldToChunkCoord(focusX, focusZ, _coordScratch);
  const cx0 = coord.cx;
  const cy0 = coord.cy;
  plan.centerCx = cx0;
  plan.centerCy = cy0;

  const loadR = Math.max(1, Math.floor(loadRadius));
  const hlodR = Math.max(loadR, Math.floor(hlodRadius));
  const unloadR = hlodR + 1;

  const minX = Math.max(0, cx0 - hlodR);
  const maxX = Math.min(WORLD_CHUNKS_X - 1, cx0 + hlodR);
  const minY = Math.max(0, cy0 - hlodR);
  const maxY = Math.min(WORLD_CHUNKS_Y - 1, cy0 + hlodR);

  for (let cy = minY; cy <= maxY; cy++) {
    for (let cx = minX; cx <= maxX; cx++) {
      const dist = Math.max(Math.abs(cx - cx0), Math.abs(cy - cy0));
      const tier = evaluateChunkLodTier(dist, loadR, hlodR, modularDetailEnabled);
      const key = chunkKeyFromCoord(cx, cy);
      if (tier === 0) {
        plan.fullKeys.push(key);
      } else if (tier === 1) {
        plan.midKeys.push(key);
      } else if (tier === 2) {
        plan.hlodKeys.push(key);
      }
    }
  }

  for (const key of currentlyLoadedKeys) {
    const parsed = parseChunkKey(key);
    const dist = Math.max(Math.abs(parsed.cx - cx0), Math.abs(parsed.cy - cy0));
    if (dist > unloadR) {
      plan.toUnload.push(key);
    }
  }

  return plan;
}
