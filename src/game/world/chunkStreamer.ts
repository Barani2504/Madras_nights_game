import * as THREE from 'three';
import type { PalmTreeSpot, RoadSegment } from '../mapLoader';
import type { BuildingRect, StreetLamp } from '../types';
import {
  CameraPropOccluder,
  patchCameraDitherFade,
} from '../render/cameraOcclusion';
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
  type QuadtreeStreamingPlan,
  WorldQuadtree,
} from './chunkLod';
import { generateChunkEnvironmentProps } from './chunkProps';
interface CoastalMonumentProp {
  readonly id: string;
  readonly name: string;
  readonly style: 'kannagi' | 'gandhi' | 'triumph_labour';
  readonly x: number;
  readonly y: number;
  readonly yaw: number;
  readonly chunkKey: string;
}
interface BeachVendorStallProp {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly yaw: number;
  readonly canopyHex: number;
  readonly accentHex: number;
  readonly chunkKey: string;
}
interface KattumaramBoatProp {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly yaw: number;
  readonly length: number;
  readonly hullHex: number;
  readonly chunkKey: string;
}
interface PromenadeSegmentProp {
  readonly id: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly orientation: 'h' | 'v';
  readonly chunkKey: string;
}
interface MarinaBeachVerticalSlice {
  readonly monuments: readonly CoastalMonumentProp[];
  readonly vendorStalls: readonly BeachVendorStallProp[];
  readonly fishingBoats: readonly KattumaramBoatProp[];
  readonly promenadeSegments: readonly PromenadeSegmentProp[];
}
import { generateChunkModularBuildings } from './modularBuildings';
import {
  COOUM_CANAL,
  ELEVATED_DECKS,
  type ElevatedDeckSpec,
  getBaseTerrainHeight,
  getCooumCenterY,
  getCooumHalfWidth,
  getElevatedDeckHeight,
  getGroundHeight,
  getTerrainSurfaceKind,
} from './terrainHeight';
import {
  CHUNK_SIZE_WU,
  chunkKeyAtWorldPos,
  chunkKeyFromCoord,
  EXPANDED_BAY_EAST_X,
  parseChunkKey,
  WORLD_CHUNKS_X,
  WORLD_CHUNKS_Y,
  WU_PER_METER,
  worldToChunkCoord,
} from './worldCoords';

/**
 * chunkStreamer.ts — 256 m Chunk Residency Planner & Batched World Chunk Renderer
 *
 * Streams the 6 × 6 grid of 256 m (3,456 wu) Madras city chunks around the active camera/player
 * with a 4-tier Chunk LOD / HLOD chain and +1 Chebyshev hysteresis:
 *   - LOD0 (FULL): Full modular 1987 Madras building kit, textured PBR asphalt roads + curbs +
 *                  crosswalks, Cooum River masonry embankments, civil-engineered 3D bridges
 *                  (Napier bowstring arches, stone masonry arches, Anna Salai concrete flyovers),
 *                  wind-swayed palms + neem/banyan shade trees + shrubs + street props.
 *   - LOD1 (MID):  Building shells, roofs, domes/gopurams, roads, bridges, palms & lamps.
 *   - LOD2 (HLOD): Ultra-cheap 1-2 draw-call horizon skyline proxy.
 *   - LOD3 (CULL): Unloaded & chunk-local geometries disposed.
 */

export interface ChunkStreamDiff {
  centerCx: number;
  centerCy: number;
  toLoad: string[];
  toUnload: string[];
}

export interface SharedWorldRoadMaterials {
  roadMatH: THREE.Material;
  roadMatV: THREE.Material;
  curbMat: THREE.Material;
  seawallMat: THREE.Material;
  crosswalkMat: THREE.Material;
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
 * Pure deterministic chunk load/unload planner with Chebyshev hysteresis.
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
  propOccluders: CameraPropOccluder[];
  deckIds: string[];
}

interface LoadedDeckVisual {
  id: string;
  group: THREE.Group;
  geos: THREE.BufferGeometry[];
  refCount: number;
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
 * Helper to append an oriented quad (two triangles, CCW winding) into flat position/index buffers.
 */
function pushQuad(
  positions: number[],
  indices: number[],
  x0: number,
  y0: number,
  z0: number,
  x1: number,
  y1: number,
  z1: number,
  x2: number,
  y2: number,
  z2: number,
  x3: number,
  y3: number,
  z3: number
): void {
  const base = positions.length / 3;
  positions.push(x0, y0, z0, x1, y1, z1, x2, y2, z2, x3, y3, z3);
  indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
}

/**
 * Helper to append a 3D prism segment (4 side walls + optional caps) connecting two cross-sections
 * along a bridge axis, used for smooth slope-conformed parapets, curbs, and Napier arch ribs.
 */
function pushExtrudedSegment(
  positions: number[],
  indices: number[],
  ax0: number,
  ay0: number,
  az0: number,
  ax1: number,
  ay1: number,
  az1: number,
  halfW: number,
  halfH: number,
  isH: boolean
): void {
  // Cross-section offset perpendicular to driving axis:
  // If isH (driving along +X), cross axis is Z; if !isH (driving along +Z), cross axis is X.
  const dx = isH ? 0 : halfW;
  const dz = isH ? halfW : 0;

  // Section 0 corners: BL, BR, TR, TL
  const s0BLx = ax0 - dx, s0BLy = ay0 - halfH, s0BLz = az0 - dz;
  const s0BRx = ax0 + dx, s0BRy = ay0 - halfH, s0BRz = az0 + dz;
  const s0TRx = ax0 + dx, s0TRy = ay0 + halfH, s0TRz = az0 + dz;
  const s0TLx = ax0 - dx, s0TLy = ay0 + halfH, s0TLz = az0 - dz;

  // Section 1 corners: BL, BR, TR, TL
  const s1BLx = ax1 - dx, s1BLy = ay1 - halfH, s1BLz = az1 - dz;
  const s1BRx = ax1 + dx, s1BRy = ay1 - halfH, s1BRz = az1 + dz;
  const s1TRx = ax1 + dx, s1TRy = ay1 + halfH, s1TRz = az1 + dz;
  const s1TLx = ax1 - dx, s1TLy = ay1 + halfH, s1TLz = az1 - dz;

  // Top face
  pushQuad(
    positions, indices,
    s0TLx, s0TLy, s0TLz,
    s0TRx, s0TRy, s0TRz,
    s1TRx, s1TRy, s1TRz,
    s1TLx, s1TLy, s1TLz
  );
  // Bottom face
  pushQuad(
    positions, indices,
    s0BRx, s0BRy, s0BRz,
    s0BLx, s0BLy, s0BLz,
    s1BLx, s1BLy, s1BLz,
    s1BRx, s1BRy, s1BRz
  );
  // Positive cross side
  pushQuad(
    positions, indices,
    s0BRx, s0BRy, s0BRz,
    s1BRx, s1BRy, s1BRz,
    s1TRx, s1TRy, s1TRz,
    s0TRx, s0TRy, s0TRz
  );
  // Negative cross side
  pushQuad(
    positions, indices,
    s1BLx, s1BLy, s1BLz,
    s0BLx, s0BLy, s0BLz,
    s0TLx, s0TLy, s0TLz,
    s1TLx, s1TLy, s1TLz
  );
}

/**
 * Manages 3D chunk streaming + LOD/HLOD skyline proxies + multi-chunk engineered bridges
 * for the expanded 1.54 km Madras world.
 */
export class WorldChunkRenderer {
  private readonly scene: THREE.Scene;
  private readonly root = new THREE.Group();
  private readonly buckets = new Map<string, ChunkBucketData>();
  private readonly loaded = new Map<string, LoadedChunkVisual>();
  private readonly loadedKeys = new Set<string>();
  private readonly loadedDecks = new Map<string, LoadedDeckVisual>();
  private readonly lodPlanScratch = createChunkLodPlanScratch();
  private readonly quadtree = new WorldQuadtree(
    0,
    0,
    WORLD_CHUNKS_X * CHUNK_SIZE_WU,
    WORLD_CHUNKS_Y * CHUNK_SIZE_WU,
    WU_PER_METER,
    4
  );
  private readonly quadtreePlan: QuadtreeStreamingPlan = {
    tier0: [],
    tier1: [],
    tier2: [],
    tier3: [],
  };

  private readonly sharedGeos: THREE.BufferGeometry[] = [];
  private readonly sharedMats: THREE.Material[] = [];
  private readonly terrainDetailMaps: TerrainDetailMaps;

  private terrainMat: THREE.MeshStandardMaterial;
  private hlodTerrainMat: THREE.MeshStandardMaterial;
  private roadMatH: THREE.Material;
  private roadMatV: THREE.Material;
  private curbMat: THREE.Material;
  private seawallMat: THREE.Material;
  private crosswalkMat: THREE.Material;
  private deckConcreteMat: THREE.MeshStandardMaterial;
  private bridgeArchSteelMat: THREE.MeshStandardMaterial;
  private bridgeStoneMat: THREE.MeshStandardMaterial;
  private bldBodyMat: THREE.MeshStandardMaterial;
  private bldRoofMat: THREE.MeshStandardMaterial;
  private hlodBlockMat: THREE.MeshStandardMaterial;
  private domeAccentMat: THREE.MeshStandardMaterial;
  private gopuramGoldMat: THREE.MeshStandardMaterial;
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
  private domeHemiGeo: THREE.SphereGeometry;
  private crosswalkGeo: THREE.PlaneGeometry;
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
  private resolveCustomBuildingObject?: (b: BuildingRect, index: number) => THREE.Object3D | null;
  private matchCustomBuildingAsset?: (b: BuildingRect, index: number, assetId: string) => boolean;

  constructor(options: {
    scene: THREE.Scene;
    proceduralBuildings: readonly BuildingRect[];
    proceduralRoads: readonly RoadSegment[];
    proceduralLamps: readonly StreetLamp[];
    proceduralPalms: readonly PalmTreeSpot[];
    marinaBeachSlice: MarinaBeachVerticalSlice;
    windFoliageUniforms: WindFoliageUniforms;
    sharedRoadMaterials?: SharedWorldRoadMaterials;
    terrainSegments: number;
    loadRadius: number;
    hlodRadius?: number;
    modularBuildingDetailEnabled?: boolean;
    streetPropsDensity?: number;
    terrainDetailNormalsEnabled?: boolean;
    anisotropy?: number;
    castShadow: boolean;
    onSetupMaterials?: (obj: THREE.Object3D) => void;
    resolveCustomBuildingObject?: (b: BuildingRect, index: number) => THREE.Object3D | null;
    matchCustomBuildingAsset?: (b: BuildingRect, index: number, assetId: string) => boolean;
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
    this.resolveCustomBuildingObject = options.resolveCustomBuildingObject;
    this.matchCustomBuildingAsset = options.matchCustomBuildingAsset;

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
    // Register every bridge & flyover in ALL chunks overlapping its footprint (ref-counted!)
    for (const deck of ELEVATED_DECKS) {
      const minC = worldToChunkCoord(deck.x, deck.y);
      const maxC = worldToChunkCoord(deck.x + deck.w, deck.y + deck.h);
      for (let cy = minC.cy; cy <= maxC.cy; cy++) {
        for (let cx = minC.cx; cx <= maxC.cx; cx++) {
          ensureBucket(chunkKeyFromCoord(cx, cy)).decks.push(deck);
        }
      }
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

    // Procedural linear-space tangent detail normal & roughness maps for terrain micro-relief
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

    // Reuse PBR monsoon-asphalt, curb, crosswalk & seawall materials when provided by ThreeMaterialLibrary
    if (options.sharedRoadMaterials) {
      this.roadMatH = options.sharedRoadMaterials.roadMatH;
      this.roadMatV = options.sharedRoadMaterials.roadMatV;
      this.curbMat = options.sharedRoadMaterials.curbMat;
      this.seawallMat = options.sharedRoadMaterials.seawallMat;
      this.crosswalkMat = options.sharedRoadMaterials.crosswalkMat;
    } else {
      const fallbackRoad = trackM(
        new THREE.MeshStandardMaterial({ color: 0x252b33, roughness: 0.62, metalness: 0.08 })
      );
      this.roadMatH = fallbackRoad;
      this.roadMatV = fallbackRoad;
      this.curbMat = trackM(
        new THREE.MeshStandardMaterial({ color: 0x6f757a, roughness: 0.85, metalness: 0.05 })
      );
      this.seawallMat = trackM(
        new THREE.MeshStandardMaterial({ color: 0x7b756a, roughness: 0.88, metalness: 0.04 })
      );
      this.crosswalkMat = trackM(
        new THREE.MeshStandardMaterial({ color: 0xd9dde0, roughness: 0.72, metalness: 0.04 })
      );
    }

    this.deckConcreteMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0x918d84, roughness: 0.82, metalness: 0.06 })
    );
    this.bridgeArchSteelMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xe4dfd3, roughness: 0.42, metalness: 0.35 })
    );
    this.bridgeStoneMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xa3876c, roughness: 0.86, metalness: 0.04 })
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
      new THREE.MeshStandardMaterial({ color: 0xa64632, roughness: 0.68, metalness: 0.1 })
    );
    this.gopuramGoldMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xd9a13b, roughness: 0.44, metalness: 0.42 })
    );

    // Modular Building Kit shared materials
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

    // Vegetation & Street Prop shared materials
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
    patchCameraDitherFade(this.shadeTrunkMat);
    patchCameraDitherFade(this.shadeCanopyMat);

    this.streetPropMat = trackM(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.62, metalness: 0.24 })
    );
    patchCameraDitherFade(this.streetPropMat);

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
    patchCameraDitherFade(this.vendorWoodMat);
    patchCameraDitherFade(this.vendorCanopyMat);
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
    patchCameraDitherFade(this.palmTrunkMat);
    patchCameraDitherFade(this.palmCrownMat);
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
    this.domeHemiGeo = trackG(new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI * 0.55));
    this.crosswalkGeo = trackG(new THREE.PlaneGeometry(24, 96));
    this.crosswalkGeo.rotateX(-Math.PI / 2);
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
   * Refreshes loaded full chunks when a custom 3D building `.glb` asset finishes loading
   * so procedural fallback boxes upgrade live into real 3D architecture without waiting for movement.
   */
  public refreshChunksForCustomBuildingAsset(assetId: string): void {
    const refreshKeys: Array<[string, ChunkLodTier]> = [];
    for (const [key, visual] of this.loaded.entries()) {
      if (visual.mode !== 'full') continue;
      const bucket = this.buckets.get(key);
      if (!bucket) continue;
      let hit = false;
      if (this.matchCustomBuildingAsset) {
        for (let i = 0; i < bucket.buildings.length; i++) {
          if (this.matchCustomBuildingAsset(bucket.buildings[i], i, assetId)) {
            hit = true;
            break;
          }
        }
      } else {
        hit = bucket.buildings.length > 0;
      }
      if (hit) {
        refreshKeys.push([key, visual.tier]);
      }
    }
    for (let i = 0; i < refreshKeys.length; i++) {
      const [key, tier] = refreshKeys[i];
      this.unloadChunk(key);
      this.loadFullChunk(key, tier);
    }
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
    this.quadtree.evaluate(focusX, focusZ, this.quadtreePlan);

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

  public setVisible(visible: boolean): void {
    this.root.visible = visible;
  }

  public get quadtreeStats(): { tier0: number; tier1: number; tier2: number; tier3: number } {
    return {
      tier0: this.quadtreePlan.tier0.length,
      tier1: this.quadtreePlan.tier1.length,
      tier2: this.quadtreePlan.tier2.length,
      tier3: this.quadtreePlan.tier3.length,
    };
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

  private retainDeck(deck: ElevatedDeckSpec): void {
    const existing = this.loadedDecks.get(deck.id);
    if (existing) {
      existing.refCount++;
      return;
    }
    const group = new THREE.Group();
    group.name = `elevated_deck_${deck.id}`;
    const geos: THREE.BufferGeometry[] = [];
    const trackDeckGeo = <T extends THREE.BufferGeometry>(g: T): T => {
      geos.push(g);
      return g;
    };
    this.buildElevatedDeckGeometry(group, deck, trackDeckGeo);
    if (this.onSetupMaterials) {
      this.onSetupMaterials(group);
    }
    this.root.add(group);
    this.loadedDecks.set(deck.id, {
      id: deck.id,
      group,
      geos,
      refCount: 1,
    });
  }

  private releaseDeck(deckId: string): void {
    const existing = this.loadedDecks.get(deckId);
    if (!existing) return;
    existing.refCount--;
    if (existing.refCount <= 0) {
      this.root.remove(existing.group);
      for (let i = 0; i < existing.geos.length; i++) {
        existing.geos[i].dispose();
      }
      this.loadedDecks.delete(deckId);
    }
  }

  private unloadChunk(key: string): void {
    const visual = this.loaded.get(key);
    if (!visual) return;
    this.root.remove(visual.group);
    for (let i = 0; i < visual.localGeos.length; i++) {
      visual.localGeos[i].dispose();
    }
    for (let i = 0; i < visual.deckIds.length; i++) {
      this.releaseDeck(visual.deckIds[i]);
    }
    this.loaded.delete(key);
    this.loadedKeys.delete(key);
  }

  /**
   * Appends tall static prop occluders from loaded full chunks within `radius` of (x, z)
   * into caller-provided `out` array (zero allocations per frame).
   */
  public collectPropOccludersNear(
    x: number,
    z: number,
    radius: number,
    out: CameraPropOccluder[]
  ): void {
    const rSq = radius * radius;
    for (const visual of this.loaded.values()) {
      if (visual.mode !== 'full' || visual.propOccluders.length === 0) continue;
      const list = visual.propOccluders;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        const dx = p.x - x;
        const dz = p.z - z;
        if (dx * dx + dz * dz <= rSq) {
          out.push(p);
        }
      }
    }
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
    this.loaded.set(key, {
      key,
      mode: 'hlod',
      tier: 2,
      group,
      detailGroup: null,
      localGeos,
      propOccluders: [],
      deckIds: [],
    });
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

    // 1b. Cooum River Concrete/Stone Embankment Retaining Walls framing both riverbanks cleanly
    if (
      z0 <= COOUM_CANAL.centerY + 640 &&
      z0 + CHUNK_SIZE_WU >= COOUM_CANAL.centerY - 640 &&
      x0 < EXPANDED_BAY_EAST_X - 240
    ) {
      this.buildRiverEmbankments(group, x0, x0 + CHUNK_SIZE_WU, trackLocal);
    }

    const deckIds: string[] = [];
    const bucket = this.buckets.get(key);
    if (bucket) {
      // 2. Chunk-clipped procedural roads using shared PBR wet-asphalt + curbs + crosswalks
      const chunkHRoads: RoadSegment[] = [];
      const chunkVRoads: RoadSegment[] = [];
      for (let i = 0; i < bucket.roads.length; i++) {
        const r = bucket.roads[i];
        if (r.roadClass === 'flyover' || r.roadClass === 'bridge') continue;
        if (r.orientation === 'h') chunkHRoads.push(r);
        else chunkVRoads.push(r);

        const rx0 = Math.max(x0, r.x);
        const rx1 = Math.min(x0 + CHUNK_SIZE_WU, r.x + r.w);
        const rz0 = Math.max(z0, r.y);
        const rz1 = Math.min(z0 + CHUNK_SIZE_WU, r.y + r.h);
        const rw = rx1 - rx0;
        const rh = rz1 - rz0;
        if (rw < 8 || rh < 8) continue;

        const segX = r.orientation === 'h' ? Math.max(4, Math.ceil(rw / 170)) : 2;
        const segZ = r.orientation === 'v' ? Math.max(4, Math.ceil(rh / 170)) : 2;
        const rCx = rx0 + rw * 0.5;
        const rCz = rz0 + rh * 0.5;

        // Concrete sidewalk curb apron along arterials & collectors
        if (r.roadClass === 'arterial' || r.roadClass === 'collector') {
          const padX = r.orientation === 'v' ? 24 : 0;
          const padZ = r.orientation === 'h' ? 24 : 0;
          const curbGeo = trackLocal(
            new THREE.PlaneGeometry(rw + padX, rh + padZ, segX, segZ)
          );
          curbGeo.rotateX(-Math.PI / 2);
          const cPos = curbGeo.attributes.position as THREE.BufferAttribute;
          for (let vi = 0; vi < cPos.count; vi++) {
            const wx = rCx + cPos.getX(vi);
            const wz = rCz + cPos.getZ(vi);
            cPos.setY(vi, getBaseTerrainHeight(wx, wz) + 0.44);
          }
          curbGeo.computeVertexNormals();
          const cUv = curbGeo.attributes.uv;
          const cRepX = Math.max(1, (rw + padX) / 56);
          const cRepY = Math.max(1, (rh + padZ) / 56);
          for (let vi = 0; vi < cUv.count; vi++) {
            cUv.setXY(vi, cUv.getX(vi) * cRepX, cUv.getY(vi) * cRepY);
          }
          const curbMesh = new THREE.Mesh(curbGeo, this.curbMat);
          curbMesh.position.set(rCx, 0, rCz);
          curbMesh.receiveShadow = true;
          group.add(curbMesh);
        }

        // Textured PBR asphalt roadway with proper lane-marking UV tiling
        const roadGeo = trackLocal(new THREE.PlaneGeometry(rw, rh, segX, segZ));
        roadGeo.rotateX(-Math.PI / 2);
        const rPos = roadGeo.attributes.position as THREE.BufferAttribute;
        for (let vi = 0; vi < rPos.count; vi++) {
          const wx = rCx + rPos.getX(vi);
          const wz = rCz + rPos.getZ(vi);
          rPos.setY(vi, getBaseTerrainHeight(wx, wz) + 0.86);
        }
        roadGeo.computeVertexNormals();
        const rUv = roadGeo.attributes.uv;
        const repX = r.orientation === 'h' ? Math.max(1, rw / 160) : 1;
        const repY = r.orientation === 'v' ? Math.max(1, rh / 160) : 1;
        for (let vi = 0; vi < rUv.count; vi++) {
          rUv.setXY(vi, rUv.getX(vi) * repX, rUv.getY(vi) * repY);
        }
        const roadMesh = new THREE.Mesh(
          roadGeo,
          r.orientation === 'h' ? this.roadMatH : this.roadMatV
        );
        roadMesh.position.set(rCx, 0, rCz);
        roadMesh.receiveShadow = true;
        group.add(roadMesh);
      }

      // 2b. Instanced zebra crosswalks at arterial intersections within this chunk
      if (chunkHRoads.length > 0 && chunkVRoads.length > 0) {
        const cwMatrices: THREE.Matrix4[] = [];
        for (let hi = 0; hi < chunkHRoads.length; hi++) {
          const hr = chunkHRoads[hi];
          if (hr.roadClass !== 'arterial') continue;
          for (let vi = 0; vi < chunkVRoads.length; vi++) {
            const vr = chunkVRoads[vi];
            if (vr.roadClass !== 'arterial') continue;
            const ix = vr.x + vr.w * 0.5;
            const iz = hr.y + hr.h * 0.5;
            if (
              ix < x0 || ix > x0 + CHUNK_SIZE_WU ||
              iz < z0 || iz > z0 + CHUNK_SIZE_WU
            ) {
              continue;
            }
            if (ix >= hr.x && ix <= hr.x + hr.w && iz >= vr.y && iz <= vr.y + vr.h) {
              const westX = vr.x - 16;
              const eastX = vr.x + vr.w + 16;
              const northZ = hr.y - 16;
              const southZ = hr.y + hr.h + 16;

              _dummy.position.set(westX, getBaseTerrainHeight(westX, iz) + 1.0, iz);
              _dummy.rotation.set(0, 0, 0);
              _dummy.scale.set(1, 1, hr.h / 96);
              _dummy.updateMatrix();
              cwMatrices.push(_dummy.matrix.clone());

              _dummy.position.set(eastX, getBaseTerrainHeight(eastX, iz) + 1.0, iz);
              _dummy.updateMatrix();
              cwMatrices.push(_dummy.matrix.clone());

              _dummy.position.set(ix, getBaseTerrainHeight(ix, northZ) + 1.0, northZ);
              _dummy.rotation.set(0, Math.PI * 0.5, 0);
              _dummy.scale.set(1, 1, vr.w / 96);
              _dummy.updateMatrix();
              cwMatrices.push(_dummy.matrix.clone());

              _dummy.position.set(ix, getBaseTerrainHeight(ix, southZ) + 1.0, southZ);
              _dummy.updateMatrix();
              cwMatrices.push(_dummy.matrix.clone());
            }
          }
        }
        if (cwMatrices.length > 0) {
          const cwInst = new THREE.InstancedMesh(this.crosswalkGeo, this.crosswalkMat, cwMatrices.length);
          for (let i = 0; i < cwMatrices.length; i++) {
            cwInst.setMatrixAt(i, cwMatrices[i]);
          }
          cwInst.instanceMatrix.needsUpdate = true;
          cwInst.computeBoundingSphere();
          group.add(cwInst);
        }
      }

      // 3. Multi-Chunk Ref-Counted Engineered Bridges & Flyovers (never disappear across seams!)
      for (let i = 0; i < bucket.decks.length; i++) {
        const deck = bucket.decks[i];
        this.retainDeck(deck);
        deckIds.push(deck.id);
      }

      // 4. Custom 3D `.glb` Map Buildings + Batched InstancedMesh Procedural Fallbacks (zero double-render!)
      if (bucket.buildings.length > 0) {
        const fallbackBuildings: BuildingRect[] = [];
        for (let i = 0; i < bucket.buildings.length; i++) {
          const b = bucket.buildings[i];
          const customObj = this.resolveCustomBuildingObject?.(b, i);
          if (customObj) {
            customObj.traverse((ch) => {
              if ((ch as THREE.Mesh).isMesh) {
                ch.castShadow = this.castShadow;
                ch.receiveShadow = true;
                ch.matrixAutoUpdate = false;
                ch.updateMatrix();
              }
            });
            group.add(customObj);
          } else {
            fallbackBuildings.push(b);
          }
        }

        const count = fallbackBuildings.length;
        if (count > 0) {
          const bodyInst = new THREE.InstancedMesh(this.unitBoxGeo, this.bldBodyMat, count);
          const roofInst = new THREE.InstancedMesh(this.unitBoxGeo, this.bldRoofMat, count);
          bodyInst.castShadow = this.castShadow;
          bodyInst.receiveShadow = true;
          roofInst.receiveShadow = true;

          const domeBuildings: BuildingRect[] = [];
          const gopuramBuildings: BuildingRect[] = [];
          for (let i = 0; i < count; i++) {
            const b = fallbackBuildings[i];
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

            if (b.typology === 'indo_saracenic') {
              domeBuildings.push(b);
            } else if (b.typology === 'temple_gopuram') {
              gopuramBuildings.push(b);
            }
          }
          bodyInst.instanceMatrix.needsUpdate = true;
          roofInst.instanceMatrix.needsUpdate = true;
          if (bodyInst.instanceColor) bodyInst.instanceColor.needsUpdate = true;
          if (roofInst.instanceColor) roofInst.instanceColor.needsUpdate = true;
          bodyInst.computeBoundingSphere();
          roofInst.computeBoundingSphere();
          group.add(bodyInst, roofInst);

          // Indo-Saracenic hemispherical heritage domes on octagonal drums (like High Court / Ripon / Senate House)
          if (domeBuildings.length > 0) {
            const drumInst = new THREE.InstancedMesh(this.unitCylGeo, this.monumentStoneMat, domeBuildings.length);
            const hemiInst = new THREE.InstancedMesh(this.domeHemiGeo, this.domeAccentMat, domeBuildings.length);
            const finialInst = new THREE.InstancedMesh(this.domeConeGeo, this.gopuramGoldMat, domeBuildings.length);
            hemiInst.castShadow = this.castShadow;
            for (let i = 0; i < domeBuildings.length; i++) {
              const b = domeBuildings[i];
              const bx = b.x + b.w * 0.5;
              const bz = b.y + b.h * 0.5;
              const groundY = getBaseTerrainHeight(bx, bz);
              const h = 48 + b.heightOffset * 4.4;
              const domeD = Math.min(b.w, b.h) * 0.44;
              const drumH = 11;

              _dummy.position.set(bx, groundY + h + 4.8 + drumH * 0.5, bz);
              _dummy.rotation.set(0, 0, 0);
              _dummy.scale.set(domeD * 0.92, drumH, domeD * 0.92);
              _dummy.updateMatrix();
              drumInst.setMatrixAt(i, _dummy.matrix);

              _dummy.position.set(bx, groundY + h + 4.8 + drumH, bz);
              _dummy.scale.set(domeD, domeD * 0.72, domeD);
              _dummy.updateMatrix();
              hemiInst.setMatrixAt(i, _dummy.matrix);

              _dummy.position.set(bx, groundY + h + 4.8 + drumH + domeD * 0.42, bz);
              _dummy.scale.set(5.5, 11, 5.5);
              _dummy.updateMatrix();
              finialInst.setMatrixAt(i, _dummy.matrix);
            }
            drumInst.instanceMatrix.needsUpdate = true;
            hemiInst.instanceMatrix.needsUpdate = true;
            finialInst.instanceMatrix.needsUpdate = true;
            drumInst.computeBoundingSphere();
            hemiInst.computeBoundingSphere();
            finialInst.computeBoundingSphere();
            group.add(drumInst, hemiInst, finialInst);
          }

          // Dravidian Temple Gopuram golden barrel sala crests & kalasams (Mylapore / Triplicane)
          if (gopuramBuildings.length > 0) {
            const salaInst = new THREE.InstancedMesh(this.unitBoxGeo, this.domeAccentMat, gopuramBuildings.length);
            const kalasamInst = new THREE.InstancedMesh(this.domeConeGeo, this.gopuramGoldMat, gopuramBuildings.length * 3);
            salaInst.castShadow = this.castShadow;
            let kIdx = 0;
            for (let i = 0; i < gopuramBuildings.length; i++) {
              const b = gopuramBuildings[i];
              const bx = b.x + b.w * 0.5;
              const bz = b.y + b.h * 0.5;
              const groundY = getBaseTerrainHeight(bx, bz);
              const h = 48 + b.heightOffset * 4.4;
              const crestY = groundY + h + 40;
              const crestW = Math.max(18, b.w * 0.34);
              const crestD = Math.max(14, b.h * 0.24);

              _dummy.position.set(bx, crestY, bz);
              _dummy.rotation.set(0, 0, 0);
              _dummy.scale.set(crestW, 12, crestD);
              _dummy.updateMatrix();
              salaInst.setMatrixAt(i, _dummy.matrix);

              for (const off of [-0.32, 0, 0.32]) {
                _dummy.position.set(bx + crestW * off, crestY + 9.5, bz);
                _dummy.scale.set(4.4, 8.5, 4.4);
                _dummy.updateMatrix();
                kalasamInst.setMatrixAt(kIdx++, _dummy.matrix);
              }
            }
            salaInst.instanceMatrix.needsUpdate = true;
            kalasamInst.instanceMatrix.needsUpdate = true;
            salaInst.computeBoundingSphere();
            kalasamInst.computeBoundingSphere();
            group.add(salaInst, kalasamInst);
          }

          // Modular 1987 Madras Building Kit (attached to detailGroup so LOD1 hides it in O(1))
          if (this.modularDetailEnabled) {
            this.buildModularBuildingDetails(detailGroup, key, fallbackBuildings, trackLocal);
          }
        }
      }

      // 5. Procedural Streetlamps in this chunk (conformed to road OR elevated bridge deck height)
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

      // 6. Procedural Coastal & Riverside Palms in this chunk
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

      // 7. Vegetation (Neem/Banyan trees, shrubs, beach grass) & 1987 Street Props (LOD0 detailGroup)
      const propOccluders: CameraPropOccluder[] = [];
      if (bucket.palmTrees.length > 0) {
        for (let i = 0; i < bucket.palmTrees.length; i++) {
          const p = bucket.palmTrees[i];
          propOccluders.push({ x: p.x, y: getBaseTerrainHeight(p.x, p.y), z: p.y, radius: 5.5, height: 62 });
        }
      }
      if (this.modularDetailEnabled && this.streetPropsDensity > 0) {
        this.buildChunkVegetationAndProps(detailGroup, key, bucket.buildings, bucket.roads, propOccluders);
      }

      // 8. Marina Beach Vertical Slice props
      if (bucket.promenades.length > 0) {
        this.buildMarinaPromenades(group, bucket.promenades, trackLocal);
      }
      if (bucket.monuments.length > 0) {
        this.buildCoastalMonuments(group, bucket.monuments, trackLocal);
        for (let i = 0; i < bucket.monuments.length; i++) {
          const m = bucket.monuments[i];
          propOccluders.push({ x: m.x, y: getBaseTerrainHeight(m.x, m.y), z: m.y, radius: 18, height: 68 });
        }
      }
      if (bucket.vendorStalls.length > 0) {
        this.buildBeachVendors(group, bucket.vendorStalls);
        for (let i = 0; i < bucket.vendorStalls.length; i++) {
          const st = bucket.vendorStalls[i];
          propOccluders.push({ x: st.x, y: getBaseTerrainHeight(st.x, st.y), z: st.y, radius: 13, height: 22 });
        }
      }
      if (bucket.fishingBoats.length > 0) {
        this.buildKattumaramBoats(group, bucket.fishingBoats);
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
        propOccluders,
        deckIds,
      });
      this.loadedKeys.add(key);
      return;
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
      propOccluders: [],
      deckIds,
    });
    this.loadedKeys.add(key);
  }

  /**
   * Builds crisp stone/concrete retaining embankments framing both banks of the Cooum River
   * cleanly inside this chunk, stopping west of the sandy Bay of Bengal estuary mouth.
   */
  private buildRiverEmbankments(
    group: THREE.Group,
    chunkX0: number,
    chunkX1: number,
    trackLocal: <T extends THREE.BufferGeometry>(g: T) => T
  ): void {
    const startX = Math.max(0, chunkX0);
    const endX = Math.min(EXPANDED_BAY_EAST_X - 240, chunkX1);
    if (endX - startX < 40) return;

    const steps = Math.max(4, Math.ceil((endX - startX) / 96));
    const dx = (endX - startX) / steps;
    const positions: number[] = [];
    const indices: number[] = [];

    for (const side of [-1, 1] as const) {
      for (let s = 0; s < steps; s++) {
        const xA = startX + s * dx;
        const xB = startX + (s + 1) * dx;
        const cyA = getCooumCenterY(xA);
        const hwA = getCooumHalfWidth(xA);
        const cyB = getCooumCenterY(xB);
        const hwB = getCooumHalfWidth(xB);

        // Inner water-side edge & outer land-side coping edge
        const zInA = cyA + side * (hwA + 4);
        const zOutA = cyA + side * (hwA + 26);
        const zInB = cyB + side * (hwB + 4);
        const zOutB = cyB + side * (hwB + 26);

        const topA = Math.max(8.8, getBaseTerrainHeight(xA, zOutA) + 1.8);
        const topB = Math.max(8.8, getBaseTerrainHeight(xB, zOutB) + 1.8);
        const botY = -12;

        if (side < 0) {
          // North bank: top coping strip + south-facing retaining wall down into river water
          pushQuad(positions, indices, xA, topA, zOutA, xB, topB, zOutB, xB, topB, zInB, xA, topA, zInA);
          pushQuad(positions, indices, xA, topA, zInA, xB, topB, zInB, xB, botY, zInB, xA, botY, zInA);
        } else {
          // South bank: top coping strip + north-facing retaining wall down into river water
          pushQuad(positions, indices, xA, topA, zInA, xB, topB, zInB, xB, topB, zOutB, xA, topA, zOutA);
          pushQuad(positions, indices, xB, topB, zInB, xA, topA, zInA, xA, botY, zInA, xB, botY, zInB);
        }
      }
    }

    if (positions.length === 0) return;
    const embGeo = trackLocal(new THREE.BufferGeometry());
    embGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    embGeo.setIndex(indices);
    embGeo.computeVertexNormals();
    const embMesh = new THREE.Mesh(embGeo, this.seawallMat);
    embMesh.receiveShadow = true;
    embMesh.castShadow = this.castShadow;
    group.add(embMesh);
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
    roads: readonly RoadSegment[],
    propOccluders?: CameraPropOccluder[]
  ): void {
    const props = generateChunkEnvironmentProps(chunkKey, buildings, roads, this.streetPropsDensity);

    // 1. Neem / Banyan Shade Trees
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
        if (propOccluders) {
          propOccluders.push({ x: t.x, y: t.y, z: t.z, radius: 10 * t.scale, height: trunkH + 22 * t.scale });
        }
        _dummy.position.set(t.x, t.y + trunkH * 0.5, t.z);
        _dummy.rotation.set(0, t.rotY, 0);
        _dummy.scale.set(5.2 * t.scale, trunkH, 5.2 * t.scale);
        _dummy.updateMatrix();
        trunkInst.setMatrixAt(i, _dummy.matrix);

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

    // 2. Shrubs + Beach Dune Grass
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

    // 3. 1987 Madras Street Props
    if (props.streetProps.length > 0) {
      const boxParts: Array<{ x: number; y: number; z: number; sx: number; sy: number; sz: number; rotY: number; hex: number }> = [];
      for (let i = 0; i < props.streetProps.length; i++) {
        const p = props.streetProps[i];
        if (p.kind === 'bus_stop') {
          if (propOccluders) {
            propOccluders.push({ x: p.x, y: p.y, z: p.z, radius: 17, height: 26 });
          }
          boxParts.push({ x: p.x, y: p.y + 24, z: p.z, sx: 36, sy: 2.8, sz: 16, rotY: p.rotY, hex: p.colorHex });
          boxParts.push({ x: p.x, y: p.y + 12, z: p.z, sx: 32, sy: 22, sz: 2.2, rotY: p.rotY, hex: 0xc9c3b6 });
          boxParts.push({ x: p.x, y: p.y + 5, z: p.z, sx: 26, sy: 3.5, sz: 6, rotY: p.rotY, hex: 0x6b4c35 });
        } else if (p.kind === 'bench') {
          boxParts.push({ x: p.x, y: p.y + 5.2, z: p.z, sx: 20, sy: 2.2, sz: 6.5, rotY: p.rotY, hex: p.colorHex });
          boxParts.push({ x: p.x, y: p.y + 8.5, z: p.z, sx: 20, sy: 4.5, sz: 1.6, rotY: p.rotY, hex: p.colorHex });
        } else if (p.kind === 'bin') {
          boxParts.push({ x: p.x, y: p.y + 5.5, z: p.z, sx: 6.2, sy: 10.5, sz: 6.2, rotY: p.rotY, hex: p.colorHex });
        } else if (p.kind === 'transformer') {
          if (propOccluders) {
            propOccluders.push({ x: p.x, y: p.y, z: p.z, radius: 10, height: 25 });
          }
          boxParts.push({ x: p.x, y: p.y + 11, z: p.z, sx: 14, sy: 22, sz: 11, rotY: p.rotY, hex: p.colorHex });
          boxParts.push({ x: p.x, y: p.y + 23, z: p.z, sx: 15.5, sy: 2.2, sz: 12.5, rotY: p.rotY, hex: 0x3b424a });
        } else if (p.kind === 'hand_cart') {
          boxParts.push({ x: p.x, y: p.y + 8.5, z: p.z, sx: 22, sy: 4.5, sz: 13, rotY: p.rotY, hex: p.colorHex });
          boxParts.push({ x: p.x, y: p.y + 4, z: p.z, sx: 14, sy: 7.5, sz: 14.5, rotY: p.rotY, hex: 0x26292e });
        } else {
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

  /**
   * Civil-engineered 3D bridge & flyover builder:
   *  - Textured PBR wet-asphalt roadway with proper lane markings
   *  - Solid 3D concrete box-girder underside soffit + vertical fascia side walls
   *  - Continuous slope-conformed pedestrian curbs + raised parapet crash walls
   *  - Solid masonry/concrete approach abutment earthwork walls at both ramp ends
   *  - Hammerhead piers + transverse pier cap beams anchored deep into riverbed/ground
   *  - Style-specific superstructure:
   *      * bowstring_arch (Napier Bridge): iconic twin parabolic steel bowstring arches + suspender hangers + overhead cross-bracing
   *      * stone_arch (Cooum, Triplicane, Harris, Koyambedu): multi-span masonry spandrel arches between river piers
   *      * concrete_girder / flyover (Anna Salai Flyover, Marina Viaduct, Chepauk, Presidency): flared concrete girders & steel handrails
   */
  private buildElevatedDeckGeometry(
    group: THREE.Group,
    deck: ElevatedDeckSpec,
    trackLocal: <T extends THREE.BufferGeometry>(g: T) => T
  ): void {
    const isH = deck.orientation === 'h';
    const spanLen = isH ? deck.w : deck.h;
    const deckWidth = isH ? deck.h : deck.w;
    const halfW = deckWidth * 0.5;
    const cx = deck.x + deck.w * 0.5;
    const cz = deck.y + deck.h * 0.5;
    const segsAlong = Math.max(24, Math.min(64, Math.ceil(spanLen / 72)));

    const sampleDeckPoint = (along: number) => {
      const clamped = Math.max(0.5, Math.min(spanLen - 0.5, along));
      const wx = isH ? deck.x + clamped : cx;
      const wz = isH ? cz : deck.y + clamped;
      const topY = getElevatedDeckHeight(wx, wz) ?? getBaseTerrainHeight(wx, wz);
      const groundY = getBaseTerrainHeight(wx, wz);
      return { wx, wz, topY, groundY };
    };

    // 1. Textured PBR asphalt driving surface with aligned lane markings
    const roadGeo = trackLocal(
      new THREE.PlaneGeometry(deck.w, deck.h, isH ? segsAlong : 2, isH ? 2 : segsAlong)
    );
    roadGeo.rotateX(-Math.PI / 2);
    const pos = roadGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const wx = cx + pos.getX(i);
      const wz = cz + pos.getZ(i);
      const dh = getElevatedDeckHeight(wx, wz) ?? getBaseTerrainHeight(wx, wz);
      pos.setY(i, dh + 0.65);
    }
    roadGeo.computeVertexNormals();
    const uv = roadGeo.attributes.uv;
    const repX = isH ? Math.max(1, deck.w / 160) : 1;
    const repY = isH ? 1 : Math.max(1, deck.h / 160);
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, uv.getX(i) * repX, uv.getY(i) * repY);
    }
    const roadMesh = new THREE.Mesh(roadGeo, isH ? this.roadMatH : this.roadMatV);
    roadMesh.position.set(cx, 0, cz);
    roadMesh.receiveShadow = true;
    roadMesh.castShadow = this.castShadow;
    group.add(roadMesh);

    // 2. Solid 3D Box-Girder Underside Soffit + Vertical Fascia Side Walls + Approach Abutments
    const girderPos: number[] = [];
    const girderIdx: number[] = [];
    const girderDepth = deck.bridgeStyle === 'flyover' ? 14 : 11;
    const stepLen = spanLen / segsAlong;
    const outerHalfW = halfW + 2.5;
    const abutmentEnd = Math.min(deck.rampLength * 0.62, spanLen * 0.25);

    for (let s = 0; s < segsAlong; s++) {
      const a0 = s * stepLen;
      const a1 = (s + 1) * stepLen;
      const p0 = sampleDeckPoint(a0);
      const p1 = sampleDeckPoint(a1);

      const inAbut0 = a0 < abutmentEnd || a0 > spanLen - abutmentEnd;
      const inAbut1 = a1 < abutmentEnd || a1 > spanLen - abutmentEnd;

      const bot0 = inAbut0 ? p0.groundY - 10 : Math.min(p0.topY - girderDepth, p0.topY - 6);
      const bot1 = inAbut1 ? p1.groundY - 10 : Math.min(p1.topY - girderDepth, p1.topY - 6);
      const top0 = p0.topY + 0.4;
      const top1 = p1.topY + 0.4;

      const dx = isH ? 0 : outerHalfW;
      const dz = isH ? outerHalfW : 0;

      // Positive cross fascia wall
      pushQuad(
        girderPos, girderIdx,
        p0.wx + dx, bot0, p0.wz + dz,
        p1.wx + dx, bot1, p1.wz + dz,
        p1.wx + dx, top1, p1.wz + dz,
        p0.wx + dx, top0, p0.wz + dz
      );
      // Negative cross fascia wall
      pushQuad(
        girderPos, girderIdx,
        p1.wx - dx, bot1, p1.wz - dz,
        p0.wx - dx, bot0, p0.wz - dz,
        p0.wx - dx, top0, p0.wz - dz,
        p1.wx - dx, top1, p1.wz - dz
      );
      // Underside box-girder soffit (visible from boats & streets beneath flyovers)
      pushQuad(
        girderPos, girderIdx,
        p0.wx + dx, bot0, p0.wz + dz,
        p0.wx - dx, bot0, p0.wz - dz,
        p1.wx - dx, bot1, p1.wz - dz,
        p1.wx + dx, bot1, p1.wz + dz
      );
    }

    const girderGeo = trackLocal(new THREE.BufferGeometry());
    girderGeo.setAttribute('position', new THREE.Float32BufferAttribute(girderPos, 3));
    girderGeo.setIndex(girderIdx);
    girderGeo.computeVertexNormals();
    const girderMat = deck.bridgeStyle === 'stone_arch' ? this.bridgeStoneMat : this.deckConcreteMat;
    const girderMesh = new THREE.Mesh(girderGeo, girderMat);
    girderMesh.castShadow = this.castShadow;
    girderMesh.receiveShadow = true;
    group.add(girderMesh);

    // 3. Continuous Slope-Conformed Pedestrian Curbs & Parapet Crash Barriers on both sides
    const parapetPos: number[] = [];
    const parapetIdx: number[] = [];
    const parapetH = deck.bridgeStyle === 'flyover' ? 8.5 : 9.8;
    const parapetW = 5.4;
    const curbW = 9.0;
    const curbH = 2.6;

    for (const side of [-1, 1] as const) {
      const pOff = (halfW - parapetW * 0.45) * side;
      const cOff = (halfW - parapetW - curbW * 0.45) * side;
      const pdx = isH ? 0 : pOff;
      const pdz = isH ? pOff : 0;
      const cdx = isH ? 0 : cOff;
      const cdz = isH ? cOff : 0;

      for (let s = 0; s < segsAlong; s++) {
        const a0 = s * stepLen;
        const a1 = (s + 1) * stepLen;
        const p0 = sampleDeckPoint(a0);
        const p1 = sampleDeckPoint(a1);

        // Raised outer parapet wall smoothly following ramp slope
        pushExtrudedSegment(
          parapetPos, parapetIdx,
          p0.wx + pdx, p0.topY + parapetH * 0.5 + 0.2, p0.wz + pdz,
          p1.wx + pdx, p1.topY + parapetH * 0.5 + 0.2, p1.wz + pdz,
          parapetW * 0.5, parapetH * 0.5, isH
        );
        // Inner pedestrian sidewalk curb strip
        pushExtrudedSegment(
          parapetPos, parapetIdx,
          p0.wx + cdx, p0.topY + curbH * 0.5 + 0.3, p0.wz + cdz,
          p1.wx + cdx, p1.topY + curbH * 0.5 + 0.3, p1.wz + cdz,
          curbW * 0.5, curbH * 0.5, isH
        );
      }
    }

    const parapetGeo = trackLocal(new THREE.BufferGeometry());
    parapetGeo.setAttribute('position', new THREE.Float32BufferAttribute(parapetPos, 3));
    parapetGeo.setIndex(parapetIdx);
    parapetGeo.computeVertexNormals();
    const parapetMesh = new THREE.Mesh(parapetGeo, girderMat);
    parapetMesh.castShadow = this.castShadow;
    parapetMesh.receiveShadow = true;
    group.add(parapetMesh);

    // 4. Hammerhead Piers + Transverse Pier Cap Beams anchored down to riverbed / ground
    const clearStart = Math.max(abutmentEnd + 36, deck.rampLength * 0.52);
    const clearEnd = spanLen - clearStart;
    const clearLen = Math.max(120, clearEnd - clearStart);
    const pierCount = Math.max(2, Math.floor(clearLen / deck.pierSpacing) + 1);
    const pierPositionsAlong: number[] = [];

    const colInst = new THREE.InstancedMesh(this.unitCylGeo, girderMat, pierCount * 2);
    const capInst = new THREE.InstancedMesh(this.unitBoxGeo, this.deckConcreteMat, pierCount);
    colInst.castShadow = this.castShadow;
    colInst.receiveShadow = true;
    capInst.castShadow = this.castShadow;
    capInst.receiveShadow = true;

    let colIdx = 0;
    for (let i = 0; i < pierCount; i++) {
      const frac = pierCount === 1 ? 0.5 : i / (pierCount - 1);
      const along = clearStart + frac * clearLen;
      pierPositionsAlong.push(along);
      const p = sampleDeckPoint(along);
      const soffitY = p.topY - girderDepth;
      const botY = Math.min(p.groundY, -16) - 14;
      const colH = Math.max(16, soffitY - botY);
      const pierDia = deck.bridgeStyle === 'flyover' ? 22 : 19;

      for (const side of [-1, 1] as const) {
        const off = halfW * 0.56 * side;
        _dummy.position.set(isH ? p.wx : p.wx + off, botY + colH * 0.5, isH ? p.wz + off : p.wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(pierDia, colH, pierDia);
        _dummy.updateMatrix();
        colInst.setMatrixAt(colIdx++, _dummy.matrix);
      }

      // Transverse hammerhead pier cap beam under box girder
      _dummy.position.set(p.wx, soffitY - 4.5, p.wz);
      _dummy.rotation.set(0, 0, 0);
      _dummy.scale.set(isH ? 26 : deckWidth + 8, 9.5, isH ? deckWidth + 8 : 26);
      _dummy.updateMatrix();
      capInst.setMatrixAt(i, _dummy.matrix);
    }
    colInst.instanceMatrix.needsUpdate = true;
    capInst.instanceMatrix.needsUpdate = true;
    colInst.computeBoundingSphere();
    capInst.computeBoundingSphere();
    group.add(colInst, capInst);

    // 5. Style-Specific Architectural Superstructure
    if (deck.bridgeStyle === 'bowstring_arch') {
      // NAPIER BRIDGE (Marina Estuary): Twin iconic white parabolic steel bowstring arches + vertical hangers + overhead cross-bracing
      const archStart = deck.rampLength * 0.72;
      const archEnd = spanLen - deck.rampLength * 0.72;
      const archLen = Math.max(240, archEnd - archStart);
      const archSegs = 22;
      const archRise = 58;
      const archPos: number[] = [];
      const archIdx: number[] = [];
      const hangerList: Array<{ x: number; y: number; z: number; h: number }> = [];
      const braceList: Array<{ x: number; y: number; z: number }> = [];

      for (const side of [-1, 1] as const) {
        const off = (halfW - 3.2) * side;
        const dx = isH ? 0 : off;
        const dz = isH ? off : 0;
        for (let s = 0; s < archSegs; s++) {
          const t0 = s / archSegs;
          const t1 = (s + 1) / archSegs;
          const a0 = archStart + t0 * archLen;
          const a1 = archStart + t1 * archLen;
          const p0 = sampleDeckPoint(a0);
          const p1 = sampleDeckPoint(a1);
          const y0 = p0.topY + 4 + 4 * archRise * t0 * (1 - t0);
          const y1 = p1.topY + 4 + 4 * archRise * t1 * (1 - t1);

          pushExtrudedSegment(
            archPos, archIdx,
            p0.wx + dx, y0, p0.wz + dz,
            p1.wx + dx, y1, p1.wz + dz,
            3.6, 4.2, isH
          );

          if (s > 0 && s < archSegs && s % 2 === 0) {
            const hLen = Math.max(4, y0 - (p0.topY + 4));
            hangerList.push({
              x: p0.wx + dx,
              y: p0.topY + 4 + hLen * 0.5,
              z: p0.wz + dz,
              h: hLen,
            });
            if (side === 1 && y0 - p0.topY > 38) {
              braceList.push({ x: p0.wx, y: y0 - 1.5, z: p0.wz });
            }
          }
        }
      }

      const archGeo = trackLocal(new THREE.BufferGeometry());
      archGeo.setAttribute('position', new THREE.Float32BufferAttribute(archPos, 3));
      archGeo.setIndex(archIdx);
      archGeo.computeVertexNormals();
      const archMesh = new THREE.Mesh(archGeo, this.bridgeArchSteelMat);
      archMesh.castShadow = this.castShadow;
      archMesh.receiveShadow = true;
      group.add(archMesh);

      if (hangerList.length > 0) {
        const hangerInst = new THREE.InstancedMesh(this.unitCylGeo, this.bridgeArchSteelMat, hangerList.length);
        for (let i = 0; i < hangerList.length; i++) {
          const hg = hangerList[i];
          _dummy.position.set(hg.x, hg.y, hg.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(2.2, hg.h, 2.2);
          _dummy.updateMatrix();
          hangerInst.setMatrixAt(i, _dummy.matrix);
        }
        hangerInst.instanceMatrix.needsUpdate = true;
        hangerInst.computeBoundingSphere();
        group.add(hangerInst);
      }

      if (braceList.length > 0) {
        const braceInst = new THREE.InstancedMesh(this.unitBoxGeo, this.bridgeArchSteelMat, braceList.length);
        for (let i = 0; i < braceList.length; i++) {
          const br = braceList[i];
          _dummy.position.set(br.x, br.y, br.z);
          _dummy.rotation.set(0, 0, 0);
          _dummy.scale.set(isH ? 4.8 : deckWidth - 4, 4.4, isH ? deckWidth - 4 : 4.8);
          _dummy.updateMatrix();
          braceInst.setMatrixAt(i, _dummy.matrix);
        }
        braceInst.instanceMatrix.needsUpdate = true;
        braceInst.computeBoundingSphere();
        group.add(braceInst);
      }
    } else if (deck.bridgeStyle === 'stone_arch' && pierPositionsAlong.length >= 2) {
      // HERITAGE MADRAS STONE ARCH BRIDGES: Curved masonry arch ribs between river piers
      const archPos: number[] = [];
      const archIdx: number[] = [];
      const segsPerBay = 8;
      for (let b = 0; b < pierPositionsAlong.length - 1; b++) {
        const aStart = pierPositionsAlong[b] + 8;
        const aEnd = pierPositionsAlong[b + 1] - 8;
        const bayLen = aEnd - aStart;
        if (bayLen < 40) continue;

        for (const side of [-1, 1] as const) {
          const off = (halfW - 6) * side;
          const dx = isH ? 0 : off;
          const dz = isH ? off : 0;
          for (let s = 0; s < segsPerBay; s++) {
            const t0 = s / segsPerBay;
            const t1 = (s + 1) / segsPerBay;
            const p0 = sampleDeckPoint(aStart + t0 * bayLen);
            const p1 = sampleDeckPoint(aStart + t1 * bayLen);
            // Parabolic arch springing from low pier haunch up to soffit crown
            const drop0 = 26 * (1 - 4 * t0 * (1 - t0));
            const drop1 = 26 * (1 - 4 * t1 * (1 - t1));
            const y0 = p0.topY - girderDepth - drop0;
            const y1 = p1.topY - girderDepth - drop1;
            pushExtrudedSegment(
              archPos, archIdx,
              p0.wx + dx, y0, p0.wz + dz,
              p1.wx + dx, y1, p1.wz + dz,
              5.5, 4.5, isH
            );
          }
        }
      }
      if (archPos.length > 0) {
        const stoneArchGeo = trackLocal(new THREE.BufferGeometry());
        stoneArchGeo.setAttribute('position', new THREE.Float32BufferAttribute(archPos, 3));
        stoneArchGeo.setIndex(archIdx);
        stoneArchGeo.computeVertexNormals();
        const stoneArchMesh = new THREE.Mesh(stoneArchGeo, this.bridgeStoneMat);
        stoneArchMesh.castShadow = this.castShadow;
        stoneArchMesh.receiveShadow = true;
        group.add(stoneArchMesh);
      }
    } else {
      // CONCRETE GIRDER / FLYOVER: Crisp galvanized steel top safety rail above concrete parapets
      const railPos: number[] = [];
      const railIdx: number[] = [];
      for (const side of [-1, 1] as const) {
        const off = (halfW - 2.4) * side;
        const dx = isH ? 0 : off;
        const dz = isH ? off : 0;
        for (let s = 0; s < segsAlong; s++) {
          const p0 = sampleDeckPoint(s * stepLen);
          const p1 = sampleDeckPoint((s + 1) * stepLen);
          pushExtrudedSegment(
            railPos, railIdx,
            p0.wx + dx, p0.topY + parapetH + 2.8, p0.wz + dz,
            p1.wx + dx, p1.topY + parapetH + 2.8, p1.wz + dz,
            1.2, 1.2, isH
          );
        }
      }
      const railGeo = trackLocal(new THREE.BufferGeometry());
      railGeo.setAttribute('position', new THREE.Float32BufferAttribute(railPos, 3));
      railGeo.setIndex(railIdx);
      railGeo.computeVertexNormals();
      group.add(new THREE.Mesh(railGeo, this.bridgeArchSteelMat));
    }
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
    for (const deck of Array.from(this.loadedDecks.values())) {
      this.root.remove(deck.group);
      for (const g of deck.geos) g.dispose();
    }
    this.loadedDecks.clear();
    this.scene.remove(this.root);
    this.terrainDetailMaps.dispose();
    for (const g of this.sharedGeos) g.dispose();
    for (const m of this.sharedMats) m.dispose();
  }
}
