import * as THREE from 'three';
import type { PalmTreeSpot, RoadSegment } from '../mapLoader';
import type { BuildingRect, StreetLamp } from '../types';
import {
  computeTerrainVertexSplatColor,
  createTerrainDetailMaps,
  type TerrainDetailMaps,
} from '../render/terrainDetailMaterial';
import {
  createCobraStreetlampGeometries,
  createCurvedPalmGeometries,
} from '../render/threeModels';
import {
  patchWindFoliageMaterial,
  type WindFoliageUniforms,
} from '../render/windFoliage';
import {
  type ChunkLodTier,
  computeChunkLodPlan,
  createChunkLodPlanScratch,
} from './chunkLod';
import { generateChunkEnvironmentProps } from './chunkProps';
import type {
  BeachVendorStallProp,
  CoastalMonumentProp,
  KattumaramBoatProp,
  MarinaBeachVerticalSlice,
  PromenadeSegmentProp,
} from './cityGenerator';
import { generateChunkModularBuildings } from './modularBuildings';
import {
  ELEVATED_DECKS,
  type ElevatedDeckSpec,
  getBaseTerrainHeight,
  getElevatedDeckHeight,
  getGroundHeight,
  getTerrainSurfaceKind,
} from './terrainHeight';
import {
  CHUNK_SIZE_WU,
  chunkKeyAtWorldPos,
  chunkKeyFromCoord,
  parseChunkKey,
  WORLD_CHUNKS_X,
  WORLD_CHUNKS_Y,
  worldToChunkCoord,
} from './worldCoords';

/**
 * chunkStreamer.ts — Stage 1 & Stage 3 256 m Chunk Residency Planner & Batched World Chunk Renderer
 *
 * Streams the 6 × 6 grid of 256 m (3,456 wu) Madras city chunks around the active camera/player
 * with a 4-tier Chunk LOD / HLOD chain and +1 Chebyshev hysteresis:
 *   - LOD0 (FULL): Full modular 1987 Madras building kit (awnings, shutters, balconies, windows,
 *                  signage, cinema hoardings, rooftop water tanks, overhead wires), wind-swayed
 *                  palms + neem/banyan shade trees + shrubs + beach grass, and street props.
 *   - LOD1 (MID):  Building shells, roofs, spires, roads, palms & lamps (detailGroup hidden).
 *   - LOD2 (HLOD): Ultra-cheap 1-2 draw-call horizon skyline proxy (coarse terrain + merged
 *                  instanced silhouette blocks) so distant Madras never clips into a void.
 *   - LOD3 (CULL): Unloaded & chunk-local geometries disposed.
 */

export interface ChunkStreamDiff {
  centerCx: number;
  centerCy: number;
  toLoad: string[];
  toUnload: string[];
}

export function createChunkStreamDiffScratch(): ChunkStreamDiff {
  return {
    centerCx: -1,
    centerCy: -1,
    toLoad: [],
    toUnload: [],
  };
}

const _chunkCoordScratch = { cx: 0, cy: 0 };

/**
 * Pure deterministic chunk load/unload planner with Chebyshev hysteresis (kept for Stage 1 compatibility).
 */
export function computeStreamedChunks(
  focusX: number,
  focusY: number,
  loadRadius: number,
  unloadRadius: number,
  loadedKeys: ReadonlySet<string>,
  out?: ChunkStreamDiff
): ChunkStreamDiff {
  const res = out ?? createChunkStreamDiffScratch();
  res.toLoad.length = 0;
  res.toUnload.length = 0;

  const coord = worldToChunkCoord(focusX, focusY, _chunkCoordScratch);
  const cx0 = coord.cx;
  const cy0 = coord.cy;
  res.centerCx = cx0;
  res.centerCy = cy0;

  const loadR = Math.max(0, Math.floor(loadRadius));
  const unloadR = Math.max(loadR, Math.floor(unloadRadius));

  const minX = Math.max(0, cx0 - loadR);
  const maxX = Math.min(WORLD_CHUNKS_X - 1, cx0 + loadR);
  const minY = Math.max(0, cy0 - loadR);
  const maxY = Math.min(WORLD_CHUNKS_Y - 1, cy0 + loadR);

  for (let cy = minY; cy <= maxY; cy++) {
    for (let cx = minX; cx <= maxX; cx++) {
      const key = chunkKeyFromCoord(cx, cy);
      if (!loadedKeys.has(key)) {
        res.toLoad.push(key);
      }
    }
  }

  for (const key of loadedKeys) {
    const parsed = parseChunkKey(key);
    const chebyshev = Math.max(Math.abs(parsed.cx - cx0), Math.abs(parsed.cy - cy0));
    if (chebyshev > unloadR) {
      res.toUnload.push(key);
    }
  }

  return res;
}

interface ChunkBucketData {
  buildings: BuildingRect[];
  roads: RoadSegment[];
  streetLamps: StreetLamp[];
  palmTrees: PalmTreeSpot[];
  decks: ElevatedDeckSpec[];
  monuments: CoastalMonumentProp[];
  vendorStalls: BeachVendorStallProp[];
  fishingBoats: KattumaramBoatProp[];
  promenades: PromenadeSegmentProp[];
}

interface LoadedChunkVisual {
  key: string;
  mode: 'full' | 'hlod';
  tier: ChunkLodTier;
  group: THREE.Group;
  detailGroup: THREE.Group | null;
  localGeos: THREE.BufferGeometry[];
}

const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _rgbScratch = { r: 0, g: 0, b: 0 };

function parseHexColor(hex: string, fallback: number): number {
  if (!hex || hex[0] !== '#') return fallback;
  const parsed = Number.parseInt(hex.slice(1), 16);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/**
 * Manages 3D chunk streaming + Stage 3 LOD/HLOD skyline proxies for the expanded 1.54 km Madras world.
 */
export class WorldChunkRenderer {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly buckets = new Map<string, ChunkBucketData>();
  private readonly loaded = new Map<string, LoadedChunkVisual>();
  private readonly loadedKeys = new Set<string>();
  private readonly lodPlanScratch = createChunkLodPlanScratch();

  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private readonly terrainDetailMaps: TerrainDetailMaps;

  private terrainMat: THREE.MeshStandardMaterial;
  private hlodTerrainMat: THREE.MeshStandardMaterial;
  private procRoadMat: THREE.MeshStandardMaterial;
  private deckRoadMat: THREE.MeshStandardMaterial;
  private deckConcreteMat: THREE.MeshStandardMaterial;
  private bldBodyMat: THREE.MeshStandardMaterial;
  private bldRoofMat: THREE.MeshStandardMaterial;
  private hlodBlockMat: THREE.MeshStandardMaterial;
  private domeAccentMat: THREE.MeshStandardMaterial;
  private modularTrimMat: THREE.MeshStandardMaterial;
  private windowDarkMat: THREE.MeshStandardMaterial;
  private windowLitMat: THREE.MeshStandardMaterial;
  private signageMat: THREE.MeshStandardMaterial;
  private waterTankMat: THREE.MeshStandardMaterial;
  private wireMat: THREE.LineBasicMaterial;
  private shadeTrunkMat: THREE.MeshStandardMaterial;
  private shadeCanopyMat: THREE.MeshStandardMaterial;
  private grassTuftMat: THREE.MeshStandardMaterial;
  private streetPropMat: THREE.MeshStandardMaterial;
  private promenadeMat: THREE.MeshStandardMaterial;
  private monumentStoneMat: THREE.MeshStandardMaterial;
  private monumentBronzeMat: THREE.MeshStandardMaterial;
  private vendorWoodMat: THREE.MeshStandardMaterial;
  private vendorCanopyMat: THREE.MeshStandardMaterial;
  private vendorLanternMat: THREE.MeshStandardMaterial;
  private boatWoodMat: THREE.MeshStandardMaterial;
  private palmTrunkMat: THREE.MeshStandardMaterial;
  private palmCrownMat: THREE.MeshStandardMaterial;
  private lampPoleMat: THREE.MeshStandardMaterial;
  private lampLensMat: THREE.MeshStandardMaterial;

  private unitBoxGeo: THREE.BoxGeometry;
  private unitCylGeo: THREE.CylinderGeometry;
  private domeConeGeo: THREE.ConeGeometry;
  private treeCanopyGeo: THREE.DodecahedronGeometry;
  private grassTuftGeo: THREE.ConeGeometry;
  private palmGeos: ReturnType<typeof createCurvedPalmGeometries>;
  private lampGeos: ReturnType<typeof createCobraStreetlampGeometries>;

  private terrainSegments: number;
  private loadRadius: number;
  private hlodRadius: number;
  private modularDetailEnabled: boolean;
  private streetPropsDensity: number;
  private terrainDetailNormalsEnabled: boolean;
  private castShadow: boolean;
  private lastCenterCx = -999;
  private lastCenterCy = -999;
  private onSetupMaterials?: (obj: THREE.Object3D) => void;

  constructor(options: {
    scene: THREE.Scene;
    proceduralBuildings: readonly BuildingRect[];
    proceduralRoads: readonly RoadSegment[];
    proceduralLamps: readonly StreetLamp[];
    proceduralPalms: readonly PalmTreeSpot[];
    marinaBeachSlice: MarinaBeachVerticalSlice;
    windFoliageUniforms: WindFoliageUniforms;
    terrainSegments: number;
    loadRadius: number;
    hlodRadius?: number;
    modularBuildingDetailEnabled?: boolean;
    streetPropsDensity?: number;
    terrainDetailNormalsEnabled?: boolean;
    anisotropy?: number;
    castShadow: boolean;
    onSetupMaterials?: (obj: THREE.Object3D) => void;
  }) {
    this.scene = options.scene;
    this.terrainSegments = Math.max(8, options.terrainSegments);
    this.loadRadius = Math.max(1, options.loadRadius);
    this.hlodRadius = Math.max(this.loadRadius, options.hlodRadius ?? this.loadRadius + 1);
    this.modularDetailEnabled = options.modularBuildingDetailEnabled ?? true;
    this.streetPropsDensity = options.streetPropsDensity ?? 0.85;
    this.terrainDetailNormalsEnabled = options.terrainDetailNormalsEnabled ?? true;
    this.castShadow = options.castShadow;
    this.onSetupMaterials = options.onSetupMaterials;

    this.root.name = 'world_chunk_stream_root';
    this.scene.add(this.root);

    const ensureBucket = (key: string): ChunkBucketData => {
      let b = this.buckets.get(key);
      if (!b) {
        b = {
          buildings: [],
          roads: [],
          streetLamps: [],
          palmTrees: [],
          decks: [],
          monuments: [],
          vendorStalls: [],
          fishingBoats: [],
          promenades: [],
        };
        this.buckets.set(key, b);
      }
      return b;
    };

    for (const bld of options.proceduralBuildings) {
      const key = bld.chunkKey ?? chunkKeyAtWorldPos(bld.x + bld.w * 0.5, bld.y + bld.h * 0.5);
      ensureBucket(key).buildings.push(bld);
    }
    for (const r of options.proceduralRoads) {
      const minC = worldToChunkCoord(r.x, r.y);
      const maxC = worldToChunkCoord(r.x + r.w, r.y + r.h);
      for (let cy = minC.cy; cy <= maxC.cy; cy++) {
        for (let cx = minC.cx; cx <= maxC.cx; cx++) {
          ensureBucket(chunkKeyFromCoord(cx, cy)).roads.push(r);
        }
      }
    }
    for (const lamp of options.proceduralLamps) {
      ensureBucket(chunkKeyAtWorldPos(lamp.x, lamp.y)).streetLamps.push(lamp);
    }
    for (const palm of options.proceduralPalms) {
      ensureBucket(palm.chunkKey ?? chunkKeyAtWorldPos(palm.x, palm.y)).palmTrees.push(palm);
    }
    for (const deck of ELEVATED_DECKS) {
      const cx = deck.x + deck.w * 0.5;
      const cy = deck.y + deck.h * 0.5;
      ensureBucket(chunkKeyAtWorldPos(cx, cy)).decks.push(deck);
    }
    for (const m of options.marinaBeachSlice.monuments) ensureBucket(m.chunkKey).monuments.push(m);
    for (const st of options.marinaBeachSlice.vendorStalls) ensureBucket(st.chunkKey).vendorStalls.push(st);
    for (const bt of options.marinaBeachSlice.fishingBoats) ensureBucket(bt.chunkKey).fishingBoats.push(bt);
    for (const pr of options.marinaBeachSlice.promenadeSegments) ensureBucket(pr.chunkKey).promenades.push(pr);

    const trackM = <T extends THREE.Material>(m: T): T => {
      this.sharedMats.push(m);
      return m;
    };
    const trackG = <T extends THREE.BufferGeometry>(g: T): T => {
      this.sharedGeos.push(g);
      return g;
    };

    // Stage 3: Procedural linear-space tangent detail normal & roughness maps for terrain micro-relief
    this.terrainDetailMaps = createTerrainDetailMaps(128, 28, options.anisotropy ?? 4);

    this.terrainMat = trackM(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.9,
        metalness: 0.04,
        normalMap: this.terrainDetailNormalsEnabled ? this.terrainDetailMaps.normalMap : null,
        normalScale: new THREE.Vector2(0.55, 0.55),
        roughnessMap: this.terrainDetailNormalsEnabled ? this.terrainDetailMaps.roughnessMap : null,
      })
    );
    this.hlodTerrainMat = trackM(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.94,
        metalness: 0.02,
      })
    );
    this.procRoadMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0x252b33, roughness: 0.62, metalness: 0.08 })
    );
    this.deckRoadMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0x2d343d, roughness: 0.58, metalness: 0.1 })
    );
    this.deckConcreteMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0x8d8980, roughness: 0.84, metalness: 0.06 })
    );
    this.bldBodyMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.06 })
    );
    this.bldRoofMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.86, metalness: 0.08 })
    );
    this.hlodBlockMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, metalness: 0.04 })
    );
    this.domeAccentMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xa64632, roughness: 0.72, metalness: 0.08 })
    );

    // Stage 3 Modular Building Kit shared materials (strictly 6 draw calls max per LOD0 chunk)
    this.modularTrimMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.78, metalness: 0.08 })
    );
    this.windowDarkMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.24, metalness: 0.45 })
    );
    this.windowLitMat = trackM(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0xffc978,
        emissiveIntensity: 0.9,
        roughness: 0.25,
        metalness: 0.1,
      })
    );
    this.signageMat = trackM(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        emissive: 0x3b2a1e,
        emissiveIntensity: 0.25,
        roughness: 0.48,
        metalness: 0.12,
      })
    );
    this.waterTankMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.56, metalness: 0.18 })
    );
    this.wireMat = trackM(
      new THREE.LineBasicMaterial({ color: 0x1a1e24, transparent: true, opacity: 0.72 })
    );

    // Stage 3 Vegetation & Street Prop shared materials (wind-swayed foliage reusing windFoliage!)
    this.shadeTrunkMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0x5c4634, roughness: 0.92, metalness: 0.02 })
    );
    this.shadeCanopyMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.74, metalness: 0.02 })
    );
    this.grassTuftMat = trackM(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.8,
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    );
    patchWindFoliageMaterial(this.shadeCanopyMat, options.windFoliageUniforms, true);
    patchWindFoliageMaterial(this.grassTuftMat, options.windFoliageUniforms, true);

    this.streetPropMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.24 })
    );

    this.promenadeMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xb9ab94, roughness: 0.82, metalness: 0.05 })
    );
    this.monumentStoneMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xcfc4b0, roughness: 0.78, metalness: 0.05 })
    );
    this.monumentBronzeMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0x4b564a, roughness: 0.36, metalness: 0.76 })
    );
    this.vendorWoodMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0x6f482a, roughness: 0.86, metalness: 0.04 })
    );
    this.vendorCanopyMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.74, metalness: 0.04 })
    );
    this.vendorLanternMat = trackM(
      new THREE.MeshStandardMaterial({
        color: 0xfff0c2,
        emissive: 0xffb347,
        emissiveIntensity: 1.9,
        roughness: 0.25,
      })
    );
    this.boatWoodMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.88, metalness: 0.04 })
    );
    this.palmTrunkMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0x6b523e, roughness: 0.92, metalness: 0.02 })
    );
    this.palmCrownMat = trackM(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.65,
        metalness: 0.04,
        side: THREE.DoubleSide,
      })
    );
    patchWindFoliageMaterial(this.palmTrunkMat, options.windFoliageUniforms, false);
    patchWindFoliageMaterial(this.palmCrownMat, options.windFoliageUniforms, true);

    this.lampPoleMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0x4b5763, roughness: 0.44, metalness: 0.76 })
    );
    this.lampLensMat = trackM(
      new THREE.MeshStandardMaterial({
        color: 0xfff0cc,
        emissive: 0xffc66e,
        emissiveIntensity: 2.0,
        roughness: 0.18,
      })
    );

    this.unitBoxGeo = trackG(new THREE.BoxGeometry(1, 1, 1));
    this.unitCylGeo = trackG(new THREE.CylinderGeometry(0.5, 0.5, 1, 10));
    this.domeConeGeo = trackG(new THREE.ConeGeometry(0.45, 1, 8));
    this.treeCanopyGeo = trackG(new THREE.DodecahedronGeometry(1, 1));
    this.grassTuftGeo = trackG(new THREE.ConeGeometry(0.6, 1, 5));
    this.palmGeos = createCurvedPalmGeometries();
    trackG(this.palmGeos.trunkGeo);
    trackG(this.palmGeos.crownGeo);
    trackG(this.palmGeos.coconutGeo);
    this.lampGeos = createCobraStreetlampGeometries();
    trackG(this.lampGeos.poleGeo);
    trackG(this.lampGeos.armGeo);
    trackG(this.lampGeos.housingGeo);
    trackG(this.lampGeos.lensGeo);
  }

  public get loadedChunkCount(): number {
    return this.loaded.size;
  }

  public get hlodChunkCount(): number {
    let n = 0;
    for (const v of this.loaded.values()) {
      if (v.mode === 'hlod') n++;
    }
    return n;
  }

  public get fullDetailChunkCount(): number {
    let n = 0;
    for (const v of this.loaded.values()) {
      if (v.mode === 'full' && v.tier === 0) n++;
    }
    return n;
  }

  public get totalChunkCount(): number {
    return WORLD_CHUNKS_X * WORLD_CHUNKS_Y;
  }

  /**
   * Applies updated quality settings (Low / Medium / High / Ultra / SoftGL).
   */
  public setQuality(
    loadRadius: number,
    terrainSegments: number,
    castShadow: boolean,
    hlodRadius?: number,
    modularBuildingDetailEnabled?: boolean,
    streetPropsDensity?: number,
    terrainDetailNormalsEnabled?: boolean
  ): void {
    const nextR = Math.max(1, Math.floor(loadRadius));
    const nextHlod = Math.max(nextR, Math.floor(hlodRadius ?? nextR));
    const nextSegs = Math.max(8, Math.floor(terrainSegments));
    const nextModular = modularBuildingDetailEnabled ?? this.modularDetailEnabled;
    const nextProps = streetPropsDensity ?? this.streetPropsDensity;
    const nextNormals = terrainDetailNormalsEnabled ?? this.terrainDetailNormalsEnabled;

    const rebuildNeeded =
      nextSegs !== this.terrainSegments ||
      nextModular !== this.modularDetailEnabled ||
      Math.abs(nextProps - this.streetPropsDensity) > 0.05;

    this.loadRadius = nextR;
    this.hlodRadius = nextHlod;
    this.terrainSegments = nextSegs;
    this.modularDetailEnabled = nextModular;
    this.streetPropsDensity = nextProps;
    this.castShadow = castShadow;

    if (nextNormals !== this.terrainDetailNormalsEnabled) {
      this.terrainDetailNormalsEnabled = nextNormals;
      this.terrainMat.normalMap = nextNormals ? this.terrainDetailMaps.normalMap : null;
      this.terrainMat.roughnessMap = nextNormals ? this.terrainDetailMaps.roughnessMap : null;
      this.terrainMat.needsUpdate = true;
    }

    if (rebuildNeeded) {
      for (const key of Array.from(this.loadedKeys)) {
        this.unloadChunk(key);
      }
    }
    this.lastCenterCx = -999;
    this.lastCenterCy = -999;
  }

  /**
   * Streams 256 m chunks & HLOD skyline blocks around `(focusX, focusZ)`.
   * Zero per-frame heap allocations when the focus remains inside the same chunk.
   */
  public update(focusX: number, focusZ: number, nightStrength: number): void {
    this.lampLensMat.emissiveIntensity = 0.25 + nightStrength * 2.2;
    this.vendorLanternMat.emissiveIntensity = 0.2 + nightStrength * 2.1;
    this.windowLitMat.emissiveIntensity = 0.12 + nightStrength * 1.45;
    this.signageMat.emissiveIntensity = 0.08 + nightStrength * 0.48;

    const coord = worldToChunkCoord(focusX, focusZ, _chunkCoordScratch);
    if (coord.cx === this.lastCenterCx && coord.cy === this.lastCenterCy) {
      return;
    }
    this.lastCenterCx = coord.cx;
    this.lastCenterCy = coord.cy;

    const plan = computeChunkLodPlan(
      focusX,
      focusZ,
      this.loadRadius,
      this.hlodRadius,
      this.modularDetailEnabled,
      this.loadedKeys,
      this.lodPlanScratch
    );

    for (let i = 0; i < plan.toUnload.length; i++) {
      this.unloadChunk(plan.toUnload[i]);
    }
    for (let i = 0; i < plan.fullKeys.length; i++) {
      this.ensureChunkAtTier(plan.fullKeys[i], 0);
    }
    for (let i = 0; i < plan.midKeys.length; i++) {
      this.ensureChunkAtTier(plan.midKeys[i], 1);
    }
    for (let i = 0; i < plan.hlodKeys.length; i++) {
      this.ensureChunkAtTier(plan.hlodKeys[i], 2);
    }
  }

  private ensureChunkAtTier(key: string, tier: ChunkLodTier): void {
    const existing = this.loaded.get(key);
    if (tier === 2) {
      if (existing && existing.mode === 'hlod') {
        existing.tier = 2;
        return;
      }
      if (existing) this.unloadChunk(key);
      this.loadHlodChunk(key);
      return;
    }

    // Tier 0 (FULL) or Tier 1 (MID)
    if (existing && existing.mode === 'full') {
      existing.tier = tier;
      if (existing.detailGroup) {
        existing.detailGroup.visible = tier === 0 && this.modularDetailEnabled;
      }
      return;
    }
    if (existing) this.unloadChunk(key);
    this.loadFullChunk(key, tier);
  }

  private unloadChunk(key: string): void {
    const visual = this.loaded.get(key);
    if (!visual) return;
    this.root.remove(visual.group);
    for (let i = 0; i < visual.localGeos.length; i++) {
      visual.localGeos[i].dispose();
    }
    this.loaded.delete(key);
    this.loadedKeys.delete(key);
  }

  /**
   * Builds a 1-2 draw-call HLOD skyline chunk (coarse terrain skirt + 1 instanced silhouette block).
   */
  private loadHlodChunk(key: string): void {
    const { cx, cy } = parseChunkKey(key);
    const group = new THREE.Group();
    group.name = `chunk_hlod_${cx}_${cy}`;
    const localGeos: THREE.BufferGeometry[] = [];
    const trackLocal = <T extends THREE.BufferGeometry>(g: T): T => {
      localGeos.push(g);
      return g;
    };

    const x0 = cx * CHUNK_SIZE_WU;
    const z0 = cy * CHUNK_SIZE_WU;
    const centerX = x0 + CHUNK_SIZE_WU * 0.5;
    const centerZ = z0 + CHUNK_SIZE_WU * 0.5;

    // Coarse 6x6 terrain tile (72 tris)
    const terrainGeo = trackLocal(new THREE.PlaneGeometry(CHUNK_SIZE_WU, CHUNK_SIZE_WU, 6, 6));
    terrainGeo.rotateX(-Math.PI / 2);
    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    for (let i = 0; i < posAttr.count; i++) {
      const wx = centerX + posAttr.getX(i);
      const wz = centerZ + posAttr.getZ(i);
      const wy = getBaseTerrainHeight(wx, wz);
      posAttr.setY(i, wy);
      const rgb = computeTerrainVertexSplatColor(wx, wz, wy, getTerrainSurfaceKind(wx, wz), _rgbScratch);
      colors[i * 3] = rgb.r;
      colors[i * 3 + 1] = rgb.g;
      colors[i * 3 + 2] = rgb.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();
    const terrainMesh = new THREE.Mesh(terrainGeo, this.hlodTerrainMat);
    terrainMesh.position.set(centerX, 0, centerZ);
    group.add(terrainMesh);

    // 1 InstancedMesh skyline proxy for all buildings in this distant chunk (zero shadows)
    const bucket = this.buckets.get(key);
    if (bucket && bucket.buildings.length > 0) {
      const count = bucket.buildings.length;
      const hlodInst = new THREE.InstancedMesh(this.unitBoxGeo, this.hlodBlockMat, count);
      hlodInst.castShadow = false;
      hlodInst.receiveShadow = false;
      for (let i = 0; i < count; i++) {
        const b = bucket.buildings[i];
        const bx = b.x + b.w * 0.5;
        const bz = b.y + b.h * 0.5;
        const groundY = getBaseTerrainHeight(bx, bz);
        const h = 48 + b.heightOffset * 4.4;
        _dummy.position.set(bx, groundY - 12 + (h + 12) * 0.5, bz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(b.w, h + 12, b.h);
        _dummy.updateMatrix();
        hlodInst.setMatrixAt(i, _dummy.matrix);
        _color.setHex(parseHexColor(b.wallColor, 0x6b6054));
        hlodInst.setColorAt(i, _color);
      }
      hlodInst.instanceMatrix.needsUpdate = true;
      if (hlodInst.instanceColor) hlodInst.instanceColor.needsUpdate = true;
      hlodInst.computeBoundingSphere();
      group.add(hlodInst);
    }

    this.root.add(group);
    this.loaded.set(key, { key, mode: 'hlod', tier: 2, group, detailGroup: null, localGeos });
    this.loadedKeys.add(key);
  }

  private loadFullChunk(key: string, initialTier: ChunkLodTier): void {
    if (this.loaded.has(key)) return;
    const { cx, cy } = parseChunkKey(key);
    const group = new THREE.Group();
    group.name = `chunk_${cx}_${cy}`;
    const detailGroup = new THREE.Group();
    detailGroup.name = `chunk_detail_${cx}_${cy}`;
    detailGroup.visible = initialTier === 0 && this.modularDetailEnabled;

    const localGeos: THREE.BufferGeometry[] = [];
    const trackLocal = <T extends THREE.BufferGeometry>(g: T): T => {
      localGeos.push(g);
      return g;
    };

    // 1. Subdivided Vertex-Splat + Detail-Normal Heightfield Terrain Tile (256 m × 256 m)
    const x0 = cx * CHUNK_SIZE_WU;
    const z0 = cy * CHUNK_SIZE_WU;
    const terrainGeo = trackLocal(
      new THREE.PlaneGeometry(
        CHUNK_SIZE_WU,
        CHUNK_SIZE_WU,
        this.terrainSegments,
        this.terrainSegments
      )
    );
    terrainGeo.rotateX(-Math.PI / 2);

    const posAttr = terrainGeo.attributes.position as THREE.BufferAttribute;
    const colors = new Float32Array(posAttr.count * 3);
    const centerX = x0 + CHUNK_SIZE_WU * 0.5;
    const centerZ = z0 + CHUNK_SIZE_WU * 0.5;

    for (let i = 0; i < posAttr.count; i++) {
      const wx = centerX + posAttr.getX(i);
      const wz = centerZ + posAttr.getZ(i);
      const wy = getBaseTerrainHeight(wx, wz);
      posAttr.setY(i, wy);
      const rgb = computeTerrainVertexSplatColor(wx, wz, wy, getTerrainSurfaceKind(wx, wz), _rgbScratch);
      colors[i * 3] = rgb.r;
      colors[i * 3 + 1] = rgb.g;
      colors[i * 3 + 2] = rgb.b;
    }
    terrainGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    terrainGeo.computeVertexNormals();

    const terrainMesh = new THREE.Mesh(terrainGeo, this.terrainMat);
    terrainMesh.position.set(centerX, 0, centerZ);
    terrainMesh.receiveShadow = true;
    group.add(terrainMesh);

    const bucket = this.buckets.get(key);
    if (bucket) {
      // 2. Chunk-clipped procedural roads conformed to terrain elevation
      for (let i = 0; i < bucket.roads.length; i++) {
        const r = bucket.roads[i];
        if (r.roadClass === 'flyover' || r.roadClass === 'bridge') continue;
        const rx0 = Math.max(x0, r.x);
        const rx1 = Math.min(x0 + CHUNK_SIZE_WU, r.x + r.w);
        const rz0 = Math.max(z0, r.y);
        const rz1 = Math.min(z0 + CHUNK_SIZE_WU, r.y + r.h);
        const rw = rx1 - rx0;
        const rh = rz1 - rz0;
        if (rw < 8 || rh < 8) continue;

        const segX = r.orientation === 'h' ? Math.max(4, Math.ceil(rw / 180)) : 2;
        const segZ = r.orientation === 'v' ? Math.max(4, Math.ceil(rh / 180)) : 2;
        const roadGeo = trackLocal(new THREE.PlaneGeometry(rw, rh, segX, segZ));
        roadGeo.rotateX(-Math.PI / 2);
        const rPos = roadGeo.attributes.position as THREE.BufferAttribute;
        const rCx = rx0 + rw * 0.5;
        const rCz = rz0 + rh * 0.5;
        for (let vi = 0; vi < rPos.count; vi++) {
          const wx = rCx + rPos.getX(vi);
          const wz = rCz + rPos.getZ(vi);
          rPos.setY(vi, getBaseTerrainHeight(wx, wz) + 0.72);
        }
        roadGeo.computeVertexNormals();
        const roadMesh = new THREE.Mesh(roadGeo, this.procRoadMat);
        roadMesh.position.set(rCx, 0, rCz);
        roadMesh.receiveShadow = true;
        group.add(roadMesh);
      }

      // 3. Elevated Bridges & Anna Flyover 3D Decks + Piers + Guardrails
      for (let i = 0; i < bucket.decks.length; i++) {
        this.buildElevatedDeckGeometry(group, bucket.decks[i], trackLocal);
      }

      // 4. Batched InstancedMesh Procedural Buildings (bodies + roof slabs + heritage spires)
      if (bucket.buildings.length > 0) {
        const count = bucket.buildings.length;
        const bodyInst = new THREE.InstancedMesh(this.unitBoxGeo, this.bldBodyMat, count);
        const roofInst = new THREE.InstancedMesh(this.unitBoxGeo, this.bldRoofMat, count);
        bodyInst.castShadow = this.castShadow;
        bodyInst.receiveShadow = true;
        roofInst.receiveShadow = true;

        const spireBuildings: BuildingRect[] = [];
        for (let i = 0; i < count; i++) {
          const b = bucket.buildings[i];
          const bx = b.x + b.w * 0.5;
          const bz = b.y + b.h * 0.5;
          const groundY = getBaseTerrainHeight(bx, bz);
          const h = 48 + b.heightOffset * 4.4;
          const embed = 14;
          const totalH = h + embed;

          _dummy.position.set(bx, groundY - embed + totalH * 0.5, bz);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(b.w, totalH, b.h);
          _dummy.updateMatrix();
          bodyInst.setMatrixAt(i, _dummy.matrix);
          _color.setHex(parseHexColor(b.wallColor, 0x6b6054));
          bodyInst.setColorAt(i, _color);

          _dummy.position.set(bx, groundY + h + 2.4, bz);
          _dummy.scale.set(b.w + 4.5, 4.8, b.h + 4.5);
          _dummy.updateMatrix();
          roofInst.setMatrixAt(i, _dummy.matrix);
          _color.setHex(parseHexColor(b.roofColor, 0x2b343e));
          roofInst.setColorAt(i, _color);

          if (b.typology === 'indo_saracenic' || b.typology === 'temple_gopuram') {
            spireBuildings.push(b);
          }
        }
        bodyInst.instanceMatrix.needsUpdate = true;
        roofInst.instanceMatrix.needsUpdate = true;
        if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
        if (roofInst.instanceColor) roofInst.instanceColor.needsUpdate = true;
        bodyInst.computeBoundingSphere();
        roofInst.computeBoundingSphere();
        group.add(bodyInst, roofInst);

        if (spireBuildings.length > 0) {
          const spireInst = new THREE.InstancedMesh(
            this.domeConeGeo,
            this.domeAccentMat,
            spireBuildings.length
          );
          spireInst.castShadow = this.castShadow;
          for (let i = 0; i < spireBuildings.length; i++) {
            const b = spireBuildings[i];
            const bx = b.x + b.w * 0.5;
            const bz = b.y + b.h * 0.5;
            const groundY = getBaseTerrainHeight(bx, bz);
            const h = 48 + b.heightOffset * 4.4;
            const spireH = b.typology === 'temple_gopuram' ? 54 : 30;
            const spireW = Math.min(b.w, b.h) * (b.typology === 'temple_gopuram' ? 0.52 : 0.42);
            _dummy.position.set(bx, groundY + h + 4.8 + spireH * 0.5, bz);
            _dummy.rotation.set(0, 0, 0);
            _dummy.scale.set(spireW, spireH, spireW);
            _dummy.updateMatrix();
            spireInst.setMatrixAt(i, _dummy.matrix);
          }
          spireInst.instanceMatrix.needsUpdate = true;
          spireInst.computeBoundingSphere();
          group.add(spireInst);
        }

        // Stage 3: Modular 1987 Madras Building Kit (attached to detailGroup so LOD1 hides it in O(1))
        if (this.modularDetailEnabled) {
          this.buildModularBuildingDetails(detailGroup, key, bucket.buildings, trackLocal);
        }
      }

      // 5. Procedural Streetlamps in this chunk
      if (bucket.streetLamps.length > 0) {
        const lCount = bucket.streetLamps.length;
        const poleInst = new THREE.InstancedMesh(this.lampGeos.poleGeo, this.lampPoleMat, lCount);
        const lensInst = new THREE.InstancedMesh(this.lampGeos.lensGeo, this.lampLensMat, lCount);
        for (let i = 0; i < lCount; i++) {
          const sl = bucket.streetLamps[i];
          const gy = getGroundHeight(sl.x, sl.y);
          _dummy.position.set(sl.x, gy, sl.y);
          _dummy.rotation.set(0, (i % 4) * (Math.PI * 0.5), 0);
          _dummy.scale.set(1, 1, 1);
          _dummy.updateMatrix();
          poleInst.setMatrixAt(i, _dummy.matrix);
          lensInst.setMatrixAt(i, _dummy.matrix);
        }
        poleInst.instanceMatrix.needsUpdate = true;
        lensInst.instanceMatrix.needsUpdate = true;
        poleInst.computeBoundingSphere();
        lensInst.computeBoundingSphere();
        group.add(poleInst, lensInst);
      }

      // 6. Procedural Coastal Palms in this chunk
      if (bucket.palmTrees.length > 0) {
        const pCount = bucket.palmTrees.length;
        const trunkInst = new THREE.InstancedMesh(this.palmGeos.trunkGeo, this.palmTrunkMat, pCount);
        const crownInst = new THREE.InstancedMesh(this.palmGeos.crownGeo, this.palmCrownMat, pCount);
        trunkInst.castShadow = this.castShadow;
        crownInst.castShadow = this.castShadow;
        for (let i = 0; i < pCount; i++) {
          const p = bucket.palmTrees[i];
          const gy = getBaseTerrainHeight(p.x, p.y);
          const s = 0.85 + (p.r / 24) * 0.34;
          _dummy.position.set(p.x, gy, p.y);
          _dummy.rotation.set(0, (i * 2.17 + p.x * 0.01) % (Math.PI * 2), 0);
          _dummy.scale.set(s, s, s);
          _dummy.updateMatrix();
          trunkInst.setMatrixAt(i, _dummy.matrix);
          crownInst.setMatrixAt(i, _dummy.matrix);
          _color.setHex(i % 3 === 0 ? 0x265c34 : i % 3 === 1 ? 0x2f6939 : 0x1f4f2d);
          crownInst.setColorAt(i, _color);
        }
        trunkInst.instanceMatrix.needsUpdate = true;
        crownInst.instanceMatrix.needsUpdate = true;
        if (crownInst.instanceColor) crownInst.instanceColor.needsUpdate = true;
        trunkInst.computeBoundingSphere();
        crownInst.computeBoundingSphere();
        group.add(trunkInst, crownInst);
      }

      // 7. Stage 3 Vegetation (Neem/Banyan trees, shrubs, beach grass) & 1987 Street Props (LOD0 detailGroup)
      if (this.modularDetailEnabled && this.streetPropsDensity > 0) {
        this.buildChunkVegetationAndProps(detailGroup, key, bucket.buildings, bucket.roads);
      }

      // 8. Marina Beach Vertical Slice props
      if (bucket.promenades.length > 0) {
        this.buildMarinaPromenades(group, bucket.promenades, trackLocal);
      }
      if (bucket.monuments.length > 0) {
        this.buildCoastalMonuments(group, bucket.monuments, trackLocal);
      }
      if (bucket.vendorStalls.length > 0) {
        this.buildBeachVendors(group, bucket.vendorStalls);
      }
      if (bucket.fishingBoats.length > 0) {
        this.buildKattumaramBoats(group, bucket.fishingBoats);
      }
    }

    if (detailGroup.children.length > 0) {
      group.add(detailGroup);
    }

    if (this.onSetupMaterials) {
      this.onSetupMaterials(group);
    }

    this.root.add(group);
    this.loaded.set(key, {
      key,
      mode: 'full',
      tier: initialTier,
      group,
      detailGroup: detailGroup.children.length > 0 ? detailGroup : null,
      localGeos,
    });
    this.loadedKeys.add(key);
  }

  private buildModularBuildingDetails(
    target: THREE.Group,
    chunkKey: string,
    buildings: readonly BuildingRect[],
    trackLocal: <T extends THREE.BufferGeometry>(g: T) => T
  ): void {
    const layout = generateChunkModularBuildings(chunkKey, buildings, Math.max(0.5, this.streetPropsDensity));

    const addBoxBatch = (
      items: typeof layout.trimBoxes,
      mat: THREE.Material,
      castShadow: boolean
    ) => {
      if (items.length === 0) return;
      const inst = new THREE.InstancedMesh(this.unitBoxGeo, mat, items.length);
      inst.castShadow = castShadow && this.castShadow;
      inst.receiveShadow = true;
      for (let i = 0; i < items.length; i++) {
        const it = items[i];
        _dummy.position.set(it.x, it.y, it.z);
        _dummy.rotation.set(0, it.rotY, 0);
        _dummy.scale.set(it.sx, it.sy, it.sz);
        _dummy.updateMatrix();
        inst.setMatrixAt(i, _dummy.matrix);
        _color.setHex(it.colorHex);
        inst.setColorAt(i, _color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      target.add(inst);
    };

    addBoxBatch(layout.trimBoxes, this.modularTrimMat, true);
    addBoxBatch(layout.windowDarkBoxes, this.windowDarkMat, false);
    addBoxBatch(layout.windowLitBoxes, this.windowLitMat, false);
    addBoxBatch(layout.signageBoxes, this.signageMat, false);

    if (layout.waterTanks.length > 0) {
      const tankInst = new THREE.InstancedMesh(
        this.unitCylGeo,
        this.waterTankMat,
        layout.waterTanks.length
      );
      tankInst.castShadow = this.castShadow;
      for (let i = 0; i < layout.waterTanks.length; i++) {
        const t = layout.waterTanks[i];
        _dummy.position.set(t.x, t.y, t.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(t.radius * 2, t.height, t.radius * 2);
        _dummy.updateMatrix();
        tankInst.setMatrixAt(i, _dummy.matrix);
        _color.setHex(t.colorHex);
        tankInst.setColorAt(i, _color);
      }
      tankInst.instanceMatrix.needsUpdate = true;
      if (tankInst.instanceColor) tankInst.instanceColor.needsUpdate = true;
      tankInst.computeBoundingSphere();
      target.add(tankInst);
    }

    // Sagging overhead bazaar wires as 1 LineSegments draw call (4 subdivisions per wire)
    if (layout.wires.length > 0) {
      const subSegs = 4;
      const positions = new Float32Array(layout.wires.length * subSegs * 2 * 3);
      let off = 0;
      for (let i = 0; i < layout.wires.length; i++) {
        const w = layout.wires[i];
        for (let s = 0; s < subSegs; s++) {
          const t0 = s / subSegs;
          const t1 = (s + 1) / subSegs;
          const sag0 = 4 * w.sag * t0 * (1 - t0);
          const sag1 = 4 * w.sag * t1 * (1 - t1);
          positions[off++] = w.x1 + (w.x2 - w.x1) * t0;
          positions[off++] = w.y1 + (w.y2 - w.y1) * t0 - sag0;
          positions[off++] = w.z1 + (w.z2 - w.z1) * t0;
          positions[off++] = w.x1 + (w.x2 - w.x1) * t1;
          positions[off++] = w.y1 + (w.y2 - w.y1) * t1 - sag1;
          positions[off++] = w.z1 + (w.z2 - w.z1) * t1;
        }
      }
      const wireGeo = trackLocal(new THREE.BufferGeometry());
      wireGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      wireGeo.computeBoundingSphere();
      target.add(new THREE.LineSegments(wireGeo, this.wireMat));
    }
  }

  private buildChunkVegetationAndProps(
    target: THREE.Group,
    chunkKey: string,
    buildings: readonly BuildingRect[],
    roads: readonly RoadSegment[]
  ): void {
    const props = generateChunkEnvironmentProps(chunkKey, buildings, roads, this.streetPropsDensity);

    // 1. Neem / Banyan Shade Trees (1 trunk InstancedMesh + 1 multi-lobe canopy InstancedMesh)
    if (props.shadeTrees.length > 0) {
      const n = props.shadeTrees.length;
      const trunkInst = new THREE.InstancedMesh(this.unitCylGeo, this.shadeTrunkMat, n);
      const canopyInst = new THREE.InstancedMesh(this.treeCanopyGeo, this.shadeCanopyMat, n * 2);
      trunkInst.castShadow = this.castShadow;
      canopyInst.castShadow = this.castShadow;
      let cIdx = 0;
      for (let i = 0; i < n; i++) {
        const t = props.shadeTrees[i];
        const trunkH = 26 * t.scale;
        _dummy.position.set(t.x, t.y + trunkH * 0.5, t.z);
        _dummy.rotation.set(0, t.rotY, 0);
        _dummy.scale.set(5.2 * t.scale, trunkH, 5.2 * t.scale);
        _dummy.updateMatrix();
        trunkInst.setMatrixAt(i, _dummy.matrix);

        // Broad lower banyan/neem crown + slightly offset upper crown lobe
        _dummy.position.set(t.x, t.y + trunkH + 10 * t.scale, t.z);
        _dummy.scale.set(22 * t.scale, 14 * t.scale, 20 * t.scale);
        _dummy.updateMatrix();
        canopyInst.setMatrixAt(cIdx, _dummy.matrix);
        _color.setHex(t.canopyHex);
        canopyInst.setColorAt(cIdx++, _color);

        _dummy.position.set(
          t.x + Math.cos(t.rotY) * 8 * t.scale,
          t.y + trunkH + 18 * t.scale,
          t.z + Math.sin(t.rotY) * 8 * t.scale
        );
        _dummy.scale.set(16 * t.scale, 11 * t.scale, 15 * t.scale);
        _dummy.updateMatrix();
        canopyInst.setMatrixAt(cIdx, _dummy.matrix);
        canopyInst.setColorAt(cIdx++, _color);
      }
      trunkInst.instanceMatrix.needsUpdate = true;
      canopyInst.instanceMatrix.needsUpdate = true;
      if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      canopyInst.computeBoundingSphere();
      target.add(trunkInst, canopyInst);
    }

    // 2. Shrubs + Beach Dune Grass (1 shared wind-sway InstancedMesh each)
    if (props.shrubs.length > 0) {
      const inst = new THREE.InstancedMesh(this.treeCanopyGeo, this.shadeCanopyMat, props.shrubs.length);
      for (let i = 0; i < props.shrubs.length; i++) {
        const s = props.shrubs[i];
        _dummy.position.set(s.x, s.y + 4.5 * s.scaleY, s.z);
        _dummy.rotation.set(0, s.rotY, 0);
        _dummy.scale.set(7.5 * s.scaleX, 5.5 * s.scaleY, 7.0 * s.scaleX);
        _dummy.updateMatrix();
        inst.setMatrixAt(i, _dummy.matrix);
        _color.setHex(s.colorHex);
        inst.setColorAt(i, _color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      target.add(inst);
    }

    if (props.beachGrass.length > 0) {
      const inst = new THREE.InstancedMesh(this.grassTuftGeo, this.grassTuftMat, props.beachGrass.length);
      for (let i = 0; i < props.beachGrass.length; i++) {
        const g = props.beachGrass[i];
        _dummy.position.set(g.x, g.y + 3.2 * g.scaleY, g.z);
        _dummy.rotation.set(0, g.rotY, 0);
        _dummy.scale.set(6.5 * g.scaleX, 7.2 * g.scaleY, 6.5 * g.scaleX);
        _dummy.updateMatrix();
        inst.setMatrixAt(i, _dummy.matrix);
        _color.setHex(g.colorHex);
        inst.setColorAt(i, _color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      target.add(inst);
    }

    // 3. 1987 Madras Street Props (benches, MTC bus stops, bins, transformers, hand carts, parked cycles)
    // Packed into a single InstancedMesh (2-3 parts per composite prop = 1 draw call per chunk!)
    if (props.streetProps.length > 0) {
      const boxParts: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number; hex: number }> = [];
      for (let i = 0; i < props.streetProps.length; i++) {
        const p = props.streetProps[i];
        if (p.kind === 'bus_stop') {
          boxParts.push({ x: p.x, y: p.y + 24, z: p.z, sx: 36, sy: 2.8, sz: 16, rotY: p.rotY, hex: p.colorHex });
          boxParts.push({ x: p.x, y: p.y + 12, z: p.z, sx: 32, sy: 22, sz: 2.2, rotY: p.rotY, hex: 0xc9c3b6 });
          boxParts.push({ x: p.x, y: p.y + 5, z: p.z, sx: 26, sy: 3.5, sz: 6, rotY: p.rotY, hex: 0x6b4c35 });
        } else if (p.kind === 'bench') {
          boxParts.push({ x: p.x, y: p.y + 5.2, z: p.z, sx: 20, sy: 2.2, sz: 6.5, rotY: p.rotY, hex: p.colorHex });
          boxParts.push({ x: p.x, y: p.y + 8.5, z: p.z, sx: 20, sy: 4.5, sz: 1.6, rotY: p.rotY, hex: p.colorHex });
        } else if (p.kind === 'bin') {
          boxParts.push({ x: p.x, y: p.y + 5.5, z: p.z, sx: 6.2, sy: 10.5, sz: 6.2, rotY: p.rotY, hex: p.colorHex });
        } else if (p.kind === 'transformer') {
          boxParts.push({ x: p.x, y: p.y + 11, z: p.z, sx: 14, sy: 22, sz: 11, rotY: p.rotY, hex: p.colorHex });
          boxParts.push({ x: p.x, y: p.y + 23, z: p.z, sx: 15.5, sy: 2.2, sz: 12.5, rotY: p.rotY, hex: 0x3b424a });
        } else if (p.kind === 'hand_cart') {
          boxParts.push({ x: p.x, y: p.y + 8.5, z: p.z, sx: 22, sy: 4.5, sz: 13, rotY: p.rotY, hex: p.colorHex });
          boxParts.push({ x: p.x, y: p.y + 4, z: p.z, sx: 14, sy: 7.5, sz: 14.5, rotY: p.rotY, hex: 0x26292e });
        } else {
          // Parked cycle / scooter silhouette
          boxParts.push({ x: p.x, y: p.y + 6.5, z: p.z, sx: 16, sy: 6.5, sz: 2.4, rotY: p.rotY, hex: p.colorHex });
          boxParts.push({ x: p.x, y: p.y + 10.2, z: p.z, sx: 3.5, sy: 2.0, sz: 6.5, rotY: p.rotY, hex: 0x9aa4ad });
        }
      }

      const propInst = new THREE.InstancedMesh(this.unitBoxGeo, this.streetPropMat, boxParts.length);
      propInst.castShadow = this.castShadow;
      propInst.receiveShadow = true;
      for (let i = 0; i < boxParts.length; i++) {
        const bp = boxParts[i];
        _dummy.position.set(bp.x, bp.y, bp.z);
        _dummy.rotation.set(0, bp.rotY, 0);
        _dummy.scale.set(bp.sx, bp.sy, bp.sz);
        _dummy.updateMatrix();
        propInst.setMatrixAt(i, _dummy.matrix);
        _color.setHex(bp.hex);
        propInst.setColorAt(i, _color);
      }
      propInst.instanceMatrix.needsUpdate = true;
      if (propInst.instanceColor) propInst.instanceColor.needsUpdate = true;
      propInst.computeBoundingSphere();
      target.add(propInst);
    }
  }

  private buildElevatedDeckGeometry(
    group: THREE.Group,
    deck: ElevatedDeckSpec,
    trackLocal: <T extends THREE.BufferGeometry>(g: T) => T
  ): void {
    const isH = deck.orientation === 'h';
    const segsAlong = 28;
    const deckGeo = trackLocal(
      new THREE.PlaneGeometry(deck.w, deck.h, isH ? segsAlong : 2, isH ? 2 : segsAlong)
    );
    deckGeo.rotateX(-Math.PI / 2);

    const cx = deck.x + deck.w * 0.5;
    const cz = deck.y + deck.h * 0.5;
    const pos = deckGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = cz + pos.getZ(i);
      const dh = getElevatedDeckHeight(wx, wz) ?? getBaseTerrainHeight(wx, wz);
      pos.setY(i, dh + 0.6);
    }
    deckGeo.computeVertexNormals();
    const deckMesh = new THREE.Mesh(deckGeo, this.deckRoadMat);
    deckMesh.position.set(cx, 0, cz);
    deckMesh.receiveShadow = true;
    deckMesh.castShadow = this.castShadow;
    group.add(deckMesh);

    const spanLen = isH ? deck.w : deck.h;
    const pierCount = Math.max(2, Math.floor((spanLen - deck.rampLength) / deck.pierSpacing));
    const pierInst = new THREE.InstancedMesh(this.unitBoxGeo, this.deckConcreteMat, pierCount * 2);
    pierInst.castShadow = this.castShadow;
    pierInst.receiveShadow = true;
    let pIdx = 0;
    for (let i = 0; i < pierCount; i++) {
      const frac = (i + 0.5) / pierCount;
      const along = deck.rampLength * 0.45 + frac * (spanLen - deck.rampLength * 0.9);
      const px = isH ? deck.x + along : cx;
      const pz = isH ? cz : deck.y + along;
      const topY = getElevatedDeckHeight(px, pz) ?? deck.deckHeight;
      const botY = getBaseTerrainHeight(px, pz) - 16;
      const colH = Math.max(12, topY - botY);

      for (const side of [-1, 1]) {
        const off = (isH ? deck.h : deck.w) * 0.34 * side;
        _dummy.position.set(isH ? px : px + off, botY + colH * 0.5, isH ? pz + off : pz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(16, colH, 16);
        _dummy.updateMatrix();
        pierInst.setMatrixAt(pIdx++, _dummy.matrix);
      }
    }
    pierInst.instanceMatrix.needsUpdate = true;
    pierInst.computeBoundingSphere();
    group.add(pierInst);

    const railSteps = 16;
    const railInst = new THREE.InstancedMesh(this.unitBoxGeo, this.deckConcreteMat, railSteps * 2);
    let rIdx = 0;
    const stepLen = spanLen / railSteps;
    for (let i = 0; i < railSteps; i++) {
      const along = (i + 0.5) * stepLen;
      const px = isH ? deck.x + along : cx;
      const pz = isH ? cz : deck.y + along;
      const topY = getElevatedDeckHeight(px, pz) ?? deck.deckHeight;

      for (const side of [-1, 1]) {
        const edgeOff = ((isH ? deck.h : deck.w) * 0.5 - 3) * side;
        _dummy.position.set(isH ? px : px + edgeOff, topY + 4.5, isH ? pz + edgeOff : pz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(isH ? stepLen * 0.98 : 6, 8.5, isH ? 6 : stepLen * 0.98);
        _dummy.updateMatrix();
        railInst.setMatrixAt(rIdx++, _dummy.matrix);
      }
    }
    railInst.instanceMatrix.needsUpdate = true;
    railInst.computeBoundingSphere();
    group.add(railInst);
  }

  private buildMarinaPromenades(
    group: THREE.Group,
    promenades: readonly PromenadeSegmentProp[],
    trackLocal: <T extends THREE.BufferGeometry>(g: T) => T
  ): void {
    const pillarPositions: Array<{ x: number; y: number; z: number }> = [];
    for (let i = 0; i < promenades.length; i++) {
      const pr = promenades[i];
      const cx = pr.x + pr.w * 0.5;
      const cz = pr.y + pr.h * 0.5;
      const gy = getBaseTerrainHeight(cx, cz);
      const slabGeo = trackLocal(new THREE.BoxGeometry(pr.w, 8, pr.h));
      const slab = new THREE.Mesh(slabGeo, this.promenadeMat);
      slab.position.set(cx, gy + 2.5, cz);
      slab.receiveShadow = true;
      group.add(slab);

      const span = pr.orientation === 'v' ? pr.h : pr.w;
      const step = 120;
      for (let d = 30; d < span - 20; d += step) {
        const px = pr.orientation === 'v' ? pr.x + pr.w - 6 : pr.x + d;
        const pz = pr.orientation === 'v' ? pr.y + d : pr.y + pr.h - 6;
        pillarPositions.push({ x: px, y: getBaseTerrainHeight(px, pz) + 8.5, z: pz });
      }
    }

    if (pillarPositions.length > 0) {
      const pilInst = new THREE.InstancedMesh(
        this.unitBoxGeo,
        this.monumentStoneMat,
        pillarPositions.length
      );
      for (let i = 0; i < pillarPositions.length; i++) {
        const p = pillarPositions[i];
        _dummy.position.set(p.x, p.y, p.z);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(7.5, 11, 7.5);
        _dummy.updateMatrix();
        pilInst.setMatrixAt(i, _dummy.matrix);
      }
      pilInst.instanceMatrix.needsUpdate = true;
      pilInst.computeBoundingSphere();
      group.add(pilInst);
    }
  }

  private buildCoastalMonuments(
    group: THREE.Group,
    monuments: readonly CoastalMonumentProp[],
    trackLocal: <T extends THREE.BufferGeometry>(g: T) => T
  ): void {
    const baseGeo = trackLocal(new THREE.CylinderGeometry(28, 34, 10, 8));
    const plinthGeo = trackLocal(new THREE.BoxGeometry(20, 26, 20));
    const torsoGeo = trackLocal(new THREE.CylinderGeometry(4.2, 6.2, 24, 10));
    const headGeo = trackLocal(new THREE.SphereGeometry(3.8, 10, 8));
    const armGeo = trackLocal(new THREE.CylinderGeometry(1.3, 1.6, 15, 6));
    const staffGeo = trackLocal(new THREE.CylinderGeometry(0.7, 0.8, 32, 6));

    for (let i = 0; i < monuments.length; i++) {
      const m = monuments[i];
      const gy = getBaseTerrainHeight(m.x, m.y);
      const mg = new THREE.Group();
      mg.position.set(m.x, gy, m.y);
      mg.rotation.y = m.yaw;

      const dais = new THREE.Mesh(baseGeo, this.monumentStoneMat);
      dais.position.y = 5;
      dais.castShadow = this.castShadow;
      dais.receiveShadow = true;
      mg.add(dais);

      const plinth = new THREE.Mesh(plinthGeo, this.monumentStoneMat);
      plinth.position.y = 22;
      plinth.castShadow = this.castShadow;
      mg.add(plinth);

      if (m.style === 'triumph_labour') {
        for (const ox of [-7, 0, 7]) {
          const fig = new THREE.Mesh(torsoGeo, this.monumentBronzeMat);
          fig.position.set(ox, 45, ox === 0 ? 3 : -2);
          fig.rotation.z = 0.28;
          fig.scale.set(0.85, 0.85, 0.85);
          fig.castShadow = this.castShadow;
          mg.add(fig);
        }
      } else {
        const body = new THREE.Mesh(torsoGeo, this.monumentBronzeMat);
        body.position.y = 47;
        body.castShadow = this.castShadow;
        mg.add(body);

        const head = new THREE.Mesh(headGeo, this.monumentBronzeMat);
        head.position.y = 62;
        mg.add(head);

        const arm = new THREE.Mesh(armGeo, this.monumentBronzeMat);
        if (m.style === 'kannagi') {
          arm.position.set(5.5, 60, 0);
          arm.rotation.z = -0.32;
        } else {
          arm.position.set(5.5, 48, 3);
          arm.rotation.x = 0.55;
          const staff = new THREE.Mesh(staffGeo, this.monumentBronzeMat);
          staff.position.set(7.5, 46, 8);
          staff.rotation.x = 0.22;
          mg.add(staff);
        }
        mg.add(arm);
      }

      group.add(mg);
    }
  }

  private buildBeachVendors(group: THREE.Group, stalls: readonly BeachVendorStallProp[]): void {
    const count = stalls.length;
    const cartInst = new THREE.InstancedMesh(this.unitBoxGeo, this.vendorWoodMat, count);
    const canopyInst = new THREE.InstancedMesh(this.domeConeGeo, this.vendorCanopyMat, count);
    const lanternInst = new THREE.InstancedMesh(this.unitBoxGeo, this.vendorLanternMat, count);
    cartInst.castShadow = this.castShadow;
    canopyInst.castShadow = this.castShadow;

    for (let i = 0; i < count; i++) {
      const st = stalls[i];
      const gy = getBaseTerrainHeight(st.x, st.y);

      _dummy.position.set(st.x, gy + 6.5, st.y);
      _dummy.rotation.set(0, st.yaw, 0);
      _dummy.scale.set(22, 11, 14);
      _dummy.updateMatrix();
      cartInst.setMatrixAt(i, _dummy.matrix);

      _dummy.position.set(st.x, gy + 21, st.y);
      _dummy.rotation.set(0, st.yaw, 0);
      _dummy.scale.set(36, 10, 36);
      _dummy.updateMatrix();
      canopyInst.setMatrixAt(i, _dummy.matrix);
      _color.setHex(st.canopyHex);
      canopyInst.setColorAt(i, _color);

      _dummy.position.set(st.x, gy + 15.5, st.y);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(2.8, 3.2, 2.8);
      _dummy.updateMatrix();
      lanternInst.setMatrixAt(i, _dummy.matrix);
    }

    cartInst.instanceMatrix.needsUpdate = true;
    canopyInst.instanceMatrix.needsUpdate = true;
    lanternInst.instanceMatrix.needsUpdate = true;
    if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
    cartInst.computeBoundingSphere();
    canopyInst.computeBoundingSphere();
    lanternInst.computeBoundingSphere();
    group.add(cartInst, canopyInst, lanternInst);
  }

  private buildKattumaramBoats(group: THREE.Group, boats: readonly KattumaramBoatProp[]): void {
    const count = boats.length;
    const hullInst = new THREE.InstancedMesh(this.unitBoxGeo, this.boatWoodMat, count);
    hullInst.castShadow = this.castShadow;
    hullInst.receiveShadow = true;

    for (let i = 0; i < count; i++) {
      const bt = boats[i];
      const gy = getBaseTerrainHeight(bt.x, bt.y);
      _dummy.position.set(bt.x, gy + 2.4, bt.y);
      _dummy.rotation.set(0.06, bt.yaw, 0.04);
      _dummy.scale.set(bt.length, 4.6, 13.5);
      _dummy.updateMatrix();
      hullInst.setMatrixAt(i, _dummy.matrix);
      _color.setHex(bt.hullHex);
      hullInst.setColorAt(i, _color);
    }

    hullInst.instanceMatrix.needsUpdate = true;
    if (hullInst.instanceColor) hullInst.instanceColor.needsUpdate = true;
    hullInst.computeBoundingSphere();
    group.add(hullInst);
  }

  public dispose(): void {
    for (const key of Array.from(this.loadedKeys)) {
      this.unloadChunk(key);
    }
    this.scene.remove(this.root);
    this.terrainDetailMaps.dispose();
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
  }
}
