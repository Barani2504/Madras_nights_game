import type * as THREE from 'three';

/**
 * entityLod.ts — Stage 2 Procedural Entity LODs & Staggered Animation Cadence
 *
 * Keeps 80+ vehicles and 200+ pedestrians silky smooth across the 1.54 km Madras world:
 *  - LOD0 (close): Full procedural detail + shadows + 60 Hz animation/suspension.
 *  - LOD1 (mid):   Hides fine secondary trim/accessories (`lodDetailMeshes`) + 30 Hz staggered anim.
 *  - LOD2 (far):   Hides trim + disables shadow casting + 15 Hz staggered anim.
 *  - LOD3 (horizon): Culled (`group.visible = false`) + 0 Hz animation cost.
 *
 * Uses ±12% hysteresis around every transition radius so entities never pop/flicker on borders,
 * and dirty-checks `rig.currentLod` so unchanged entities perform ZERO scene-graph writes.
 */

export type EntityLodCategory = 'character' | 'vehicle';
export type EntityLodLevel = 0 | 1 | 2 | 3;

export interface EntityLodThresholds {
  readonly lod1Dist: number;
  readonly lod2Dist: number;
  readonly cullDist: number;
}

/** Base LOD transition radii in world units (13.5 wu = 1 m) at High tier (`entityLodScale = 1.0`). */
export const BASE_ENTITY_LOD_THRESHOLDS: Readonly<Record<EntityLodCategory, EntityLodThresholds>> = {
  character: {
    lod1Dist: 420, // ~31 m
    lod2Dist: 860, // ~64 m
    cullDist: 1650, // ~122 m
  },
  vehicle: {
    lod1Dist: 560, // ~41 m
    lod2Dist: 1180, // ~87 m
    cullDist: 2350, // ~174 m
  },
};

const HYSTERESIS_OUT = 1.06;
const HYSTERESIS_IN = 0.94;

/**
 * Pure, zero-GC LOD tier evaluator with ±6% (12% band) distance hysteresis.
 */
export function evaluateEntityLod(
  distanceSq: number,
  category: EntityLodCategory,
  qualityLodScale: number,
  currentLod: EntityLodLevel = 0
): EntityLodLevel {
  const scale = qualityLodScale > 0.2 ? qualityLodScale : 0.2;
  const base = BASE_ENTITY_LOD_THRESHOLDS[category];
  const d1 = base.lod1Dist * scale;
  const d2 = base.lod2Dist * scale;
  const d3 = base.cullDist * scale;

  // Apply hysteresis bias relative to the entity's current tier to eliminate boundary flicker
  const t1 = currentLod >= 1 ? d1 * HYSTERESIS_IN : d1 * HYSTERESIS_OUT;
  const t2 = currentLod >= 2 ? d2 * HYSTERESIS_IN : d2 * HYSTERESIS_OUT;
  const t3 = currentLod >= 3 ? d3 * HYSTERESIS_IN : d3 * HYSTERESIS_OUT;

  if (distanceSq >= t3 * t3) return 3;
  if (distanceSq >= t2 * t2) return 2;
  if (distanceSq >= t1 * t1) return 1;
  return 0;
}

/**
 * Staggered animation & suspension update gate keyed by `(lod, frameIndex, entityId)`:
 *  - LOD0: every frame (60 Hz)
 *  - LOD1: every 2nd frame (30 Hz, staggered by entityId)
 *  - LOD2: every 4th frame (15 Hz, staggered by entityId)
 *  - LOD3: never (0 Hz, culled)
 */
export function shouldUpdateEntityAnimation(
  lod: EntityLodLevel,
  frameIndex: number,
  entityId: number
): boolean {
  if (lod === 0) return true;
  if (lod === 1) return ((frameIndex + entityId) & 1) === 0;
  if (lod === 2) return ((frameIndex + entityId) & 3) === 0;
  return false;
}

export interface ProceduralLodTarget {
  group: THREE.Group;
  lodDetailMeshes?: THREE.Object3D[];
  shadowCasters?: THREE.Mesh[];
  currentLod?: EntityLodLevel;
  isGlbReplaced?: boolean;
}

/**
 * Applies LOD visibility & shadow-casting state to a rig ONLY when its LOD tier changes.
 * Zero allocations and zero per-frame traversals in steady state.
 */
export function applyProceduralLodToRig(
  rig: ProceduralLodTarget,
  nextLod: EntityLodLevel,
  shadowsAllowed: boolean
): boolean {
  if (rig.currentLod === nextLod) return false;
  rig.currentLod = nextLod;

  const visible = nextLod < 3;
  rig.group.visible = visible;
  if (!visible) return true;

  if (!rig.isGlbReplaced && rig.lodDetailMeshes) {
    const showDetail = nextLod === 0;
    for (let i = 0; i < rig.lodDetailMeshes.length; i++) {
      rig.lodDetailMeshes[i].visible = showDetail;
    }
  }

  if (rig.shadowCasters) {
    const cast = shadowsAllowed && nextLod <= 1;
    for (let i = 0; i < rig.shadowCasters.length; i++) {
      rig.shadowCasters[i].castShadow = cast;
    }
  }

  return true;
}

export interface EntityLodCounters {
  lod0: number;
  lod1: number;
  lod2: number;
  culled: number;
}

export function createEntityLodCounters(): EntityLodCounters {
  return { lod0: 0, lod1: 0, lod2: 0, culled: 0 };
}

export function resetEntityLodCounters(counters: EntityLodCounters): void {
  counters.lod0 = 0;
  counters.lod1 = 0;
  counters.lod2 = 0;
  counters.culled = 0;
}

export function recordEntityLod(counters: EntityLodCounters, lod: EntityLodLevel): void {
  if (lod === 0) counters.lod0++;
  else if (lod === 1) counters.lod1++;
  else if (lod === 2) counters.lod2++;
  else counters.culled++;
}
