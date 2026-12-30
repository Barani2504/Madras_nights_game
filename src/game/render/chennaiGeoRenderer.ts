import * as THREE from 'three';
import {
  type ChennaiGeoMeta,
  decodeBuildingsLayer,
  decodeLanduseLayer,
  decodeRailLayer,
  decodeRoadsLayer,
  decodeWaterLayer,
  fetchChennaiGeoMeta,
  fetchMng1Layer,
  type OsmLandusePolygon,
  type OsmRoadPolyline,
  type OsmWaterFeature,
} from '../world/chennaiGeoLoader';
import {
  type BuildingArchetypeId,
  buildExtrudedOsmBuildings,
  extractRealLandmarkMatches,
  type ExtrudedOsmBuilding,
} from '../world/chennaiBuildings';
import { CHENNAI_RAIL_ROUTE_META, evaluateRailLodTier } from '../world/chennaiRailAndWater';
import { buildChennaiVegetationPlan } from '../world/chennaiVegetation';
import {
  WorldQuadtree,
  type QuadtreeStreamingPlan,
  shouldRebuildStreetDetail,
} from '../world/quadtreeStreaming';
import { TrafficGraph } from '../systems/trafficGraph';
import { getMacroTerrainMaterial } from '../world/terrainHeight';
import {
  chennaiLatLonToMacroWorld,
  createFloatingOriginState,
  type FloatingOriginState,
  rebaseFloatingOrigin,
  REAL_CHENNAI_POIS,
  REAL_CHENNAI_VERIFIED_ANCHORS,
} from '../world/worldCoords';
import { frontSetbackMeters } from '../world/tncdbrRules';
import {
  CHENNAI_MAJOR_CORRIDORS,
  CHENNAI_TALL_BUILDINGS,
  type ChennaiPeriod,
  DEFAULT_CHENNAI_PERIOD,
  computeGccRoadGapStats,
} from '../world/chennaiPeriodData';
import { CHENNAI_METRO_LINES } from '../world/chennaiMetroData';
import { generateBrrBusShelters, selectBrrRoads } from '../world/chennaiStreetInfill';
import { getZoneAt, type ChennaiZoneId } from '../world/chennaiRegions';
import {
  CHENNAI_LAYER_Y,
  ST_THOMAS_MOUNT,
  sampleChennaiGroundY,
} from '../world/chennaiSectorElevation';
import {
  CHENNAI_BUS_SPECS,
  type ChennaiBusAssetId,
  type ChennaiBusRouteAgent,
  buildChennaiBusRoutes,
  sampleBusPoseAtTime,
} from '../world/chennaiBusSimulation';
import {
  ROAD_HASH_CELL_SIZE_WU,
  RoadSpatialHash,
  classifyChennaiRoadClass,
  computeRoadCharacter,
  getRoadHalfWidthWu,
  synthesizeAllSectorInfill,
  synthesizeResidentialPlots,
  synthesizeStreetWall,
} from '../world/urbanMorphology';
import {
  getDirectionSignTextures,
  getMtcBusShelterTexture,
  getShopSignboardAtlas,
  getSignboardUvRect,
} from './chennaiSignage';
import {
  CHENNAI_DIRECTION_SIGNS,
  buildDirectionSignPlacements,
} from '../world/chennaiStreetFurniture';
import {
  generateSlumClusterHuts,
  loadSlumPolygons,
  type SlumHutSpec,
} from '../world/chennaiSlums';
import { createMacroTextureAtlases, type FacadeAtlasKind } from './facadeAtlas';
import { createMacroMaterialPalette } from './macroMaterials';
import { buildMacroWaterMaterial } from './waterMonsoon';
import type { ModelRegistry } from './modelRegistry';
import {
  CHENNAI_BUILDING_GLB_POOL,
  CHENNAI_LANDMARK_GLB_MAP,
  CHENNAI_ZIP_LANDMARK_SLOTS,
  MAJOR_STATION_HUB_KEYWORDS,
  MISSING_CHENNAI_MODEL_SLOTS,
  buildBroadleafTreeGeos,
  buildCoconutPalmGeos,
  buildItGlassTowerFallback,
  buildMarinaLighthouseFallback,
  buildStreetLampGeometrySet,
  buildTempleTankFallback,
  buildTrafficSignalGeos,
  createLeafClusterTexture,
  createPalmFrondTexture,
  createTreeBarkTexture,
  deterministicSeed,
  instantiateGroundedGlbDetailed,
} from './chennaiCustomModels';
import {
  CHENNAI_FLYOVER_SPECS,
  CHENNAI_HERITAGE_STATIONS,
  buildChennaiCentralTerminal,
  buildChennaiEgmoreTerminal,
  buildEnhancedRiverBridgeParts,
  buildGeminiAnnaFlyover,
  buildKathiparaCloverleaf,
  buildKoyambeduParcloFlyover,
  buildMadhyaKailashLFlyover,
  buildNapierBridgeHero,
  buildUpgradedMetroStation,
  buildUpgradedStationKitParts,
  createChennaiInfraAnimationHandles,
} from './chennaiFlyoversAndStations';
import { buildChennaiDistrictLandmarks } from './chennaiDistrictLandmarks';

/**
 * chennaiGeoRenderer.ts — Realistic Offline Greater Chennai 3D City Renderer
 *
 * Streams and renders Greater Chennai Corporation open geodata (`public/geo/*.bin`)
 * with 100% offline procedural PBR facade atlases (8 architectural styles), animated
 * GLSL water shaders (Bay of Bengal, Cooum/Adyar, lakes), vertex-splatted macro terrain,
 * wet clearcoat arterial roads with sidewalks/medians/crosswalks, courtyard-cleared
 * landmark anchors, instanced Chennai vegetation (palms/banyan/gulmohar/neem),
 * street lamps, traffic signals, bus shelters, and live ambient traffic pulses.
 */

export interface ChennaiMacroTelemetry {
  macroMode: boolean;
  period: ChennaiPeriod;
  metroLineCount: number;
  gccMissingInteriorStreets: number;
  rebaseCount: number;
  offsetX: number;
  offsetZ: number;
  tier0: number;
  tier1: number;
  tier2: number;
  tier3: number;
  roadCount: number;
  buildingCount: number;
  stationCount: number;
  landmarkCount: number;
  waterPolyCount: number;
  parkCount: number;
  treeCount: number;
  crosswalkCount: number;
  missingModelSlots: number;
  customGlbCount: number;
}

export interface ChennaiSurfaceInfo {
  y: number;
  onRoad: boolean;
  roadClass: 'arterial' | 'collector' | 'local' | null;
  roadName: string;
}

export interface ChennaiRoadSpawnSlot {
  x: number;
  z: number;
  y: number;
  yaw: number;
  roadName: string;
  roadClass: 'arterial' | 'collector' | 'local';
}

export interface RoadRiverCrossing {
  x: number;
  z: number;
  yaw: number;
  spanWu: number;
  widthWu: number;
  roadClass: 'arterial' | 'collector';
}

export interface ChennaiMacroLayerController {
  readonly rootGroup: THREE.Group;
  readonly floatingOrigin: FloatingOriginState;
  readonly quadtree: WorldQuadtree;
  readonly meta: ChennaiGeoMeta;
  setMacroMode: (enabled: boolean) => void;
  setPeriod: (period: ChennaiPeriod) => void;
  getPeriod: () => ChennaiPeriod;
  onAssetLoaded: (assetId: string) => void;
  getTelemetry: () => ChennaiMacroTelemetry;
  updateFocus: (focusX: number, focusZ: number) => void;
  updateAnimation: (
    worldTime: number,
    nightLightStrength: number,
    skyColorHex?: number,
    sunDir?: { x: number; y: number; z: number }
  ) => void;
  getSurfaceInfo: (x: number, z: number) => ChennaiSurfaceInfo;
  findNearestRoadPoint: (x: number, z: number, maxSearchDist?: number, preferClass?: 'arterial' | 'collector' | 'local') => ChennaiRoadSpawnSlot;
  getRoadSpawnSlots: (centerX: number, centerZ: number, count: number, maxDist?: number) => ChennaiRoadSpawnSlot[];
  resolveBuildingCollision: (x: number, z: number, radius: number) => { x: number; z: number; collided: boolean };
  resolveTrafficCollision: (x: number, z: number, radius: number) => { x: number; z: number; collided: boolean };
  dispose: () => void;
}

/** Pure helper detecting real OSM arterial/collector crossings over rivers & canals. */
export function findRoadRiverCrossings(
  roads: readonly OsmRoadPolyline[],
  water: readonly OsmWaterFeature[],
  wuPerM: number,
  maxCrossings = 80
): RoadRiverCrossing[] {
  const riverSegs: Array<{ x0: number; z0: number; x1: number; z1: number; isRiver: boolean }> = [];
  for (let i = 0; i < water.length; i++) {
    const w = water[i];
    if (w.kind !== 'river' && w.kind !== 'canal') continue;
    for (let k = 0; k < w.pointCount - 1; k++) {
      riverSegs.push({
        x0: w.points[k * 2],
        z0: w.points[k * 2 + 1],
        x1: w.points[(k + 1) * 2],
        z1: w.points[(k + 1) * 2 + 1],
        isRiver: w.kind === 'river',
      });
    }
  }
  if (riverSegs.length === 0) return [];

  const crossings: RoadRiverCrossing[] = [];
  for (let ri = 0; ri < roads.length && crossings.length < maxCrossings; ri++) {
    const rd = roads[ri];
    if (rd.roadClass !== 'arterial' && rd.roadClass !== 'collector') continue;
    const minHalf = rd.roadClass === 'arterial' ? 13 : 8;
    const widthWu = Math.max(rd.widthMeters * 0.58, minHalf) * wuPerM * 2 + 8;
    for (let k = 0; k < rd.pointCount - 1 && crossings.length < maxCrossings; k++) {
      const ax = rd.points[k * 2];
      const az = rd.points[k * 2 + 1];
      const bx = rd.points[(k + 1) * 2];
      const bz = rd.points[(k + 1) * 2 + 1];
      const rMinX = Math.min(ax, bx);
      const rMaxX = Math.max(ax, bx);
      const rMinZ = Math.min(az, bz);
      const rMaxZ = Math.max(az, bz);
      const dax = bx - ax;
      const daz = bz - az;

      for (let si = 0; si < riverSegs.length; si++) {
        const s = riverSegs[si];
        if (Math.max(s.x0, s.x1) < rMinX || Math.min(s.x0, s.x1) > rMaxX) continue;
        if (Math.max(s.z0, s.z1) < rMinZ || Math.min(s.z0, s.z1) > rMaxZ) continue;
        const dbx = s.x1 - s.x0;
        const dbz = s.z1 - s.z0;
        const denom = dax * dbz - daz * dbx;
        if (Math.abs(denom) < 0.001) continue;
        const t = ((s.x0 - ax) * dbz - (s.z0 - az) * dbx) / denom;
        const u = ((s.x0 - ax) * daz - (s.z0 - az) * dax) / denom;
        if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
          const cx = ax + dax * t;
          const cz = az + daz * t;
          if (crossings.some((c) => Math.hypot(c.x - cx, c.z - cz) < 85)) break;
          crossings.push({
            x: cx,
            z: cz,
            yaw: Math.atan2(dax, daz),
            spanWu: (s.isRiver ? 74 : 42) * wuPerM,
            widthWu,
            roadClass: rd.roadClass,
          });
          break;
        }
      }
    }
  }
  return crossings;
}

interface TrafficPulseAgent {
  points: Float32Array;
  pointCount: number;
  segIdx: number;
  t: number;
  speedWuPerSec: number;
  dir: 1 | -1;
  laneOffsetWu: number;
  roadY: number;
  scaleX: number;
  scaleY: number;
  scaleZ: number;
}

interface RoadSegmentRecord {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
  halfWidth: number;
  widthMeters: number;
  tangYaw: number;
  y: number;
  roadClass: 'arterial' | 'collector' | 'local';
  name: string;
}

interface BuildingColliderBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function buildOffsetRailRibbon(
  lines: readonly { points: Float32Array; pointCount: number }[],
  lateralOffset: number,
  halfWidth: number,
  yOffset: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let li = 0; li < lines.length; li++) {
    const ln = lines[li];
    const n = ln.pointCount;
    if (n < 2) continue;
    const base = positions.length / 3;
    for (let i = 0; i < n; i++) {
      const x = ln.points[i * 2];
      const z = ln.points[i * 2 + 1];
      const prevI = Math.max(0, i - 1);
      const nextI = Math.min(n - 1, i + 1);
      const dx = ln.points[nextI * 2] - ln.points[prevI * 2];
      const dz = ln.points[nextI * 2 + 1] - ln.points[prevI * 2 + 1];
      const len = Math.hypot(dx, dz) || 1;
      const rx = -dz / len;
      const rz = dx / len;
      const cx = x + rx * lateralOffset;
      const cz = z + rz * lateralOffset;
      positions.push(cx - rx * halfWidth, yOffset, cz - rz * halfWidth);
      positions.push(cx + rx * halfWidth, yOffset, cz + rz * halfWidth);
      if (i < n - 1) {
        const v0 = base + i * 2;
        indices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds lateral-offset ribbons (curbs, edge drains, shoulder strips) where each road
 * uses its own canonical `lateralOffset` derived from `getRoadHalfWidthWu()`.
 */
function buildPerRoadOffsetRibbon(
  lines: readonly { points: Float32Array; pointCount: number; lateralOffset: number }[],
  halfWidth: number,
  yOffset: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let li = 0; li < lines.length; li++) {
    const ln = lines[li];
    const n = ln.pointCount;
    if (n < 2) continue;
    const base = positions.length / 3;
    const lat = ln.lateralOffset;
    for (let i = 0; i < n; i++) {
      const x = ln.points[i * 2];
      const z = ln.points[i * 2 + 1];
      const prevI = Math.max(0, i - 1);
      const nextI = Math.min(n - 1, i + 1);
      const dx = ln.points[nextI * 2] - ln.points[prevI * 2];
      const dz = ln.points[nextI * 2 + 1] - ln.points[prevI * 2 + 1];
      const len = Math.hypot(dx, dz) || 1;
      const rx = -dz / len;
      const rz = dx / len;
      const cx = x + rx * lat;
      const cz = z + rz * lat;
      positions.push(cx - rx * halfWidth, yOffset, cz - rz * halfWidth);
      positions.push(cx + rx * halfWidth, yOffset, cz + rz * halfWidth);
      if (i < n - 1) {
        const v0 = base + i * 2;
        indices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function seededRand(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function archetypeToAtlas(archetype: BuildingArchetypeId): FacadeAtlasKind {
  switch (archetype) {
    case 'shophouse_george_town':
      return 'shophouse';
    case 'it_glass_tower':
      return 'it_office';
    case 'dravidian_temple_gopuram':
    case 'mosque_minaret':
    case 'church_spire':
      return 'temple';
    case 'warehouse_godown':
      return 'warehouse';
    case 'slum_cluster_hut':
      return 'slum_hut';
    case 'hospital_school_block':
    case 'colonial_heritage_hall':
      return 'hospital_school';
    case 'cinema_marquee_hall':
      return 'cinema_hall';
    default:
      return 'residential';
  }
}

function buildSweptPolylineRibbon(
  lines: readonly { points: Float32Array; pointCount: number; halfWidthWu: number }[],
  yOffset: number,
  includeUvs = false
): THREE.BufferGeometry {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let li = 0; li < lines.length; li++) {
    const ln = lines[li];
    const n = ln.pointCount;
    if (n < 2) continue;
    const hw = ln.halfWidthWu;
    const base = positions.length / 3;
    let dist = 0;
    for (let i = 0; i < n; i++) {
      const x = ln.points[i * 2];
      const z = ln.points[i * 2 + 1];
      if (i > 0) {
        dist += Math.hypot(x - ln.points[(i - 1) * 2], z - ln.points[(i - 1) * 2 + 1]);
      }
      const prevI = Math.max(0, i - 1);
      const nextI = Math.min(n - 1, i + 1);
      const dx = ln.points[nextI * 2] - ln.points[prevI * 2];
      const dz = ln.points[nextI * 2 + 1] - ln.points[prevI * 2 + 1];
      const len = Math.hypot(dx, dz) || 1;
      const rx = -dz / len;
      const rz = dx / len;
      positions.push(x - rx * hw, yOffset, z - rz * hw);
      positions.push(x + rx * hw, yOffset, z + rz * hw);
      if (includeUvs) {
        const v = dist / 140;
        uvs.push(0, v, 1, v);
      }
      if (i < n - 1) {
        const v0 = base + i * 2;
        indices.push(v0, v0 + 1, v0 + 2, v0 + 1, v0 + 3, v0 + 2);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (includeUvs) {
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  }
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildBatchedFlatPolygons(
  polys: readonly { points: Float32Array; pointCount: number }[],
  yOffset: number
): THREE.BufferGeometry | null {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let pi = 0; pi < polys.length; pi++) {
    const poly = polys[pi];
    if (poly.pointCount < 3) continue;
    const contour: THREE.Vector2[] = [];
    for (let i = 0; i < poly.pointCount; i++) {
      const x = poly.points[i * 2];
      const z = poly.points[i * 2 + 1];
      if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      if (contour.length > 0) {
        const prev = contour[contour.length - 1];
        if (Math.hypot(x - prev.x, z - prev.y) < 0.1) continue;
      }
      contour.push(new THREE.Vector2(x, z));
    }
    if (contour.length > 1) {
      const first = contour[0];
      const last = contour[contour.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) < 0.1) {
        contour.pop();
      }
    }
    if (contour.length < 3) continue;
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    if (tris.length === 0) continue;
    const base = positions.length / 3;
    for (let i = 0; i < contour.length; i++) {
      positions.push(contour[i].x, yOffset, contour[i].y);
      uvs.push(contour[i].x * 0.002, contour[i].y * 0.002);
    }
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      indices.push(base + t[0], base + t[2], base + t[1]);
    }
  }
  if (indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function distToAabb2D(
  px: number,
  pz: number,
  minX: number,
  minZ: number,
  maxX: number,
  maxZ: number
): number {
  const dx = px < minX ? minX - px : px > maxX ? px - maxX : 0;
  const dz = pz < minZ ? minZ - pz : pz > maxZ ? pz - maxZ : 0;
  return Math.hypot(dx, dz);
}

function buildLandmarkModel(
  id: string,
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T,
  trackMat: <T extends THREE.Material>(m: T) => T
): { group: THREE.Group; beaconMesh?: THREE.Mesh } {
  const grp = new THREE.Group();
  grp.name = `chennai_landmark_${id}`;

  if (id === 'kapaleeshwarar') {
    const baseMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdfd3be, roughness: 0.72 }));
    const tierColors = [0xd96b43, 0xe8a838, 0x38a3a5, 0xce4a6b, 0xf2c14e];
    const tankGeo = trackGeo(new THREE.BoxGeometry(220, 4, 220));
    const tankMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x16789c, roughness: 0.18, metalness: 0.42 })
    );
    const tank = new THREE.Mesh(tankGeo, tankMat);
    tank.position.set(-140, 2, 0);
    const rimGeo = trackGeo(new THREE.BoxGeometry(240, 6, 240));
    const rim = new THREE.Mesh(rimGeo, baseMat);
    rim.position.set(-140, 0.5, 0);
    grp.add(rim, tank);

    const wall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(120, 24, 96)), baseMat);
    wall.position.y = 12;
    grp.add(wall);

    let y = 24;
    for (let t = 0; t < 5; t++) {
      const w = 96 - t * 14;
      const d = 66 - t * 9;
      const h = 24 - t * 2;
      const mesh = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(w, h, d)),
        trackMat(new THREE.MeshStandardMaterial({ color: tierColors[t], roughness: 0.55 }))
      );
      mesh.position.y = y + h * 0.5;
      grp.add(mesh);
      y += h;
    }
    const kalasamGeo = trackGeo(new THREE.ConeGeometry(8, 22, 8));
    const goldMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.22, metalness: 0.85 })
    );
    for (const kx of [-16, 0, 16]) {
      const k = new THREE.Mesh(kalasamGeo, goldMat);
      k.position.set(kx, y + 11, 0);
      grp.add(k);
    }
    return { group: grp };
  }

  if (id === 'egmore') {
    const brickMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xa63a35, roughness: 0.72 }));
    const trimMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf0e6d2, roughness: 0.65 }));
    const main = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(260, 42, 95)), brickMat);
    main.position.y = 21;
    const facade = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(266, 8, 102)), trimMat);
    facade.position.y = 42;
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(64, 72, 64)), brickMat);
    tower.position.y = 60;
    const dome = new THREE.Mesh(
      trackGeo(new THREE.SphereGeometry(32, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.5)),
      trimMat
    );
    dome.position.y = 96;
    const finial = new THREE.Mesh(
      trackGeo(new THREE.ConeGeometry(5, 22, 8)),
      trackMat(new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.8, roughness: 0.25 }))
    );
    finial.position.y = 138;
    grp.add(main, facade, tower, dome, finial);
    return { group: grp };
  }

  if (id === 'marina_beach_real') {
    const redMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc93138, roughness: 0.48 }));
    const whiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.48 }));
    for (let i = 0; i < 6; i++) {
      const seg = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(20 - i * 1.4, 22 - i * 1.4, 26, 12)),
        i % 2 === 0 ? whiteMat : redMat
      );
      seg.position.y = 13 + i * 26;
      grp.add(seg);
    }
    const beacon = new THREE.Mesh(
      trackGeo(new THREE.CylinderGeometry(16, 16, 18, 12)),
      trackMat(new THREE.MeshBasicMaterial({ color: 0xffe066 }))
    );
    beacon.position.y = 165;
    const cap = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(18, 14, 12)), redMat);
    cap.position.y = 181;
    grp.add(beacon, cap);
    return { group: grp, beaconMesh: beacon };
  }

  const color = id === 'omr_corridor' ? 0x38bdf8 : id === 'guindy' ? 0xf59e0b : 0xf472b6;
  const plinth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(40, 52, 22, 12)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 }))
  );
  plinth.position.y = 11;
  const tower = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(10, 26, 150, 8)),
    trackMat(
      new THREE.MeshStandardMaterial({
        color,
        emissive: color,
        emissiveIntensity: 0.25,
        roughness: 0.35,
        metalness: 0.6,
      })
    )
  );
  tower.position.y = 95;
  grp.add(plinth, tower);
  return { group: grp };
}

/**
 * Loads `public/geo/` MNG1 binary layers asynchronously and builds a realistic,
 * low-draw-call Greater Chennai 3D city anchored via a floating origin.
 */
export async function loadChennaiMacroLayer(
  scene: THREE.Scene,
  baseUrl = './geo',
  modelRegistry?: ModelRegistry | null
): Promise<ChennaiMacroLayerController | null> {
  const meta = await fetchChennaiGeoMeta(baseUrl);
  if (!meta) return null;

  const [roadsRaw, bldRaw, waterRaw, railRaw, landuseRaw] = await Promise.all([
    fetchMng1Layer(`${baseUrl}/roads.bin`),
    fetchMng1Layer(`${baseUrl}/buildings.bin`),
    fetchMng1Layer(`${baseUrl}/water.bin`),
    fetchMng1Layer(`${baseUrl}/rail.bin`),
    fetchMng1Layer(`${baseUrl}/landuse.bin`),
  ]);

  const wuPerM = meta.worldScale.macroWuPerMeter || 1.35;
  const rootGroup = new THREE.Group();
  rootGroup.name = 'chennai_macro_geodata';
  const trackedGeos: THREE.BufferGeometry[] = [];
  const trackedMats: THREE.Material[] = [];
  const trackedTextures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture | null>(t: T): T => {
    if (t) trackedTextures.push(t);
    return t;
  };

  // Helper textures (100% offline procedural CanvasTextures)
  const createWarmLightPoolTex = (): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    const g = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(255, 206, 128, 0.72)');
    g.addColorStop(0.35, 'rgba(255, 178, 86, 0.34)');
    g.addColorStop(0.7, 'rgba(255, 152, 62, 0.08)');
    g.addColorStop(1, 'rgba(255, 140, 48, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.needsUpdate = true;
    return trackTex(tex);
  };
  const createSurfFoamTex = (): THREE.CanvasTexture | null => {
    if (typeof document === 'undefined') return null;
    const w = 128;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.clearRect(0, 0, w, h);
    for (let y = 0; y < h; y += 2) {
      const wave = Math.sin((y / h) * Math.PI * 6) * 0.14 + Math.cos((y / h) * Math.PI * 10) * 0.08;
      const g = ctx.createLinearGradient(0, y, w, y);
      g.addColorStop(0, 'rgba(235, 246, 255, 0.0)');
      g.addColorStop(Math.max(0.05, Math.min(0.45, 0.25 + wave)), 'rgba(232, 245, 255, 0.42)');
      g.addColorStop(Math.max(0.35, Math.min(0.75, 0.56 + wave * 0.8)), 'rgba(255, 255, 255, 0.62)');
      g.addColorStop(Math.max(0.65, Math.min(0.95, 0.78 + wave * 0.5)), 'rgba(180, 224, 240, 0.18)');
      g.addColorStop(1, 'rgba(180, 224, 240, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, y, w, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.needsUpdate = true;
    return trackTex(tex);
  };

  // Offline procedural atlases & shared PBR material palette
  const atlases = createMacroTextureAtlases(4);
  const palette = createMacroMaterialPalette();
  const marinaLampPoolMaterials: THREE.MeshBasicMaterial[] = [];
  const infraAnim = createChennaiInfraAnimationHandles();
  const marinaBulbMaterials: THREE.MeshStandardMaterial[] = [];
  const marinaPointLights: THREE.PointLight[] = [];
  const surfFoamTex = createSurfFoamTex();
  const warmPoolTex = createWarmLightPoolTex();
  const marinaSpawn = chennaiLatLonToMacroWorld(
    REAL_CHENNAI_POIS.marinaBeach.lat,
    REAL_CHENNAI_POIS.marinaBeach.lon
  );

  // Animated GLSL water shaders (ocean, river, lake)
  const oceanShaderMat = trackMat(buildMacroWaterMaterial('ocean'));
  const riverShaderMat = trackMat(buildMacroWaterMaterial('river'));
  const lakeShaderMat = trackMat(buildMacroWaterMaterial('lake'));

  // 1. Greater Chennai Corporation boundary & vertex-splatted landmass
  let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
  const bPts: number[] = [];
  const landShape = new THREE.Shape();
  for (let i = 0; i < meta.boundaryPolygonWu.length; i++) {
    const [bx, bz] = meta.boundaryPolygonWu[i];
    if (bx < minX) minX = bx;
    if (bz < minZ) minZ = bz;
    if (bx > maxX) maxX = bx;
    if (bz > maxZ) maxZ = bz;
    bPts.push(bx, 6, bz);
    if (i === 0) landShape.moveTo(bx, -bz);
    else landShape.lineTo(bx, -bz);
  }
  if (meta.boundaryPolygonWu.length >= 3) {
    landShape.closePath();
    const landGeo = trackGeo(new THREE.ShapeGeometry(landShape));
    landGeo.rotateX(-Math.PI / 2);
    const pos = landGeo.attributes.position as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    const colors = new Float32Array(pos.count * 3);
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    const tmpCol = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vz = pos.getZ(i);
      uvs[i * 2] = (vx - minX) / spanX;
      uvs[i * 2 + 1] = (vz - minZ) / spanZ;
      const splat = getMacroTerrainMaterial(vx, vz);
      // Blend beach sand, inland grass, and urban concrete so landmass contrasts clearly against Bay of Bengal
      const r = (splat.sand * 0.80 + splat.grass * 0.28 + splat.concrete * 0.42 + splat.waterBed * 0.14);
      const g = (splat.sand * 0.72 + splat.grass * 0.46 + splat.concrete * 0.41 + splat.waterBed * 0.24);
      const b = (splat.sand * 0.52 + splat.grass * 0.30 + splat.concrete * 0.39 + splat.waterBed * 0.32);
      tmpCol.setRGB(r, g, b);
      colors[i * 3] = tmpCol.r;
      colors[i * 3 + 1] = tmpCol.g;
      colors[i * 3 + 2] = tmpCol.b;
    }
    landGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    landGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const landMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: atlases.groundGrain ?? undefined,
        roughness: 0.94,
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    );
    const landMesh = new THREE.Mesh(landGeo, landMat);
    landMesh.position.y = CHENNAI_LAYER_Y.landBase;
    rootGroup.add(landMesh);
  }

  // Bay of Bengal ocean plane using animated GLSL shader (well below landmass to eliminate overview z-fighting)
  const seaGeo = trackGeo(new THREE.PlaneGeometry(180_000, 180_000, 32, 32));
  seaGeo.rotateX(-Math.PI / 2);
  const seaMesh = new THREE.Mesh(seaGeo, oceanShaderMat);
  seaMesh.position.set(22_000, CHENNAI_LAYER_Y.seaLevel, 0);
  rootGroup.add(seaMesh);

  if (bPts.length >= 6) {
    const bGeo = trackGeo(new THREE.BufferGeometry());
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPts, 3));
    const bMat = trackMat(
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5 })
    );
    rootGroup.add(new THREE.Line(bGeo, bMat));
  }

  let roadCount = 0;
  let buildingCount = 0;
  let stationCount = 0;
  let waterPolyCount = 0;
  let parkCount = 0;
  let crosswalkCount = 0;

  let decodedLanduse: OsmLandusePolygon[] = [];
  let decodedWater: OsmWaterFeature[] = [];
  let decodedRoads: OsmRoadPolyline[] = [];

  // 1b. Landuse district zones (4 batched draw calls)
  if (landuseRaw) {
    const { polygons } = decodeLanduseLayer(landuseRaw);
    decodedLanduse = polygons;
    const buckets = [
      { list: polygons.filter((p) => p.kind === 'residential'), color: 0x5c5046, y: CHENNAI_LAYER_Y.landuseResidential, rough: 0.95, pOff: -1 },
      { list: polygons.filter((p) => p.kind === 'commercial' || p.kind === 'retail'), color: 0x3e4c5e, y: CHENNAI_LAYER_Y.landuseCommercial, rough: 0.84, pOff: -2 },
      { list: polygons.filter((p) => p.kind === 'industrial'), color: 0x55524b, y: CHENNAI_LAYER_Y.landuseIndustrial, rough: 0.92, pOff: -3 },
      {
        list: polygons.filter(
          (p) =>
            p.kind === 'park' ||
            p.kind === 'forest' ||
            p.kind === 'grass' ||
            p.kind === 'recreation_ground'
        ),
        color: 0x2f6b41,
        y: CHENNAI_LAYER_Y.landusePark,
        rough: 0.94,
        pOff: -4,
      },
    ];
    parkCount = buckets[3].list.length;
    for (const b of buckets) {
      if (b.list.length === 0) continue;
      const geo = buildBatchedFlatPolygons(b.list, b.y);
      if (!geo) continue;
      trackGeo(geo);
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: b.color,
          roughness: b.rough,
          metalness: 0.02,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: b.pOff,
          polygonOffsetUnits: b.pOff,
        })
      );
      rootGroup.add(new THREE.Mesh(geo, mat));
    }
  }

  // 2. Water bodies with animated river/lake GLSL shaders + Marina golden beach strip
  if (waterRaw) {
    decodedWater = decodeWaterLayer(waterRaw);
    const waterPolys = decodedWater.filter((w) => w.kind === 'water_poly');
    waterPolyCount = waterPolys.length;
    const waterPolyGeo = buildBatchedFlatPolygons(waterPolys, -0.03);
    if (waterPolyGeo) {
      trackGeo(waterPolyGeo);
      rootGroup.add(new THREE.Mesh(waterPolyGeo, lakeShaderMat));
    }
    const riverLines = decodedWater
      .filter((w) => w.kind === 'river' || w.kind === 'canal')
      .map((w) => ({
        points: w.points,
        pointCount: w.pointCount,
        halfWidthWu: (w.kind === 'river' ? 30 : 13) * wuPerM,
      }));
    if (riverLines.length > 0) {
      const rGeo = trackGeo(buildSweptPolylineRibbon(riverLines, -0.02, true));
      rootGroup.add(new THREE.Mesh(rGeo, riverShaderMat));
    }
    const coastRaw = decodedWater.filter((w) => w.kind === 'coastline');
    if (coastRaw.length > 0) {
      if (atlases.sandBeach) {
        atlases.sandBeach.repeat.set(6, 14);
        atlases.sandBeach.needsUpdate = true;
      }
      const sandGeo = trackGeo(
        buildSweptPolylineRibbon(
          coastRaw.map((w) => ({ points: w.points, pointCount: w.pointCount, halfWidthWu: 235 * wuPerM })),
          -0.04,
          true
        )
      );
      const sandMat = atlases.sandBeach
        ? trackMat(
            new THREE.MeshStandardMaterial({
              color: 0xe6d3b3,
              map: atlases.sandBeach,
              roughness: 0.96,
              metalness: 0.0,
              side: THREE.DoubleSide,
              polygonOffset: true,
              polygonOffsetFactor: -1,
              polygonOffsetUnits: -1,
            })
          )
        : palette.sand_beach;
      rootGroup.add(new THREE.Mesh(sandGeo, sandMat));

      // Feathered shoreline surf foam ribbon (replaces flat opaque cyan slab!)
      const cGeo = trackGeo(
        buildSweptPolylineRibbon(
          coastRaw.map((w) => ({ points: w.points, pointCount: w.pointCount, halfWidthWu: 14 * wuPerM })),
          -0.01,
          true
        )
      );
      const cMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xe6f6ff,
          map: surfFoamTex ?? undefined,
          transparent: true,
          opacity: surfFoamTex ? 0.62 : 0.28,
          depthWrite: false,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        })
      );
      rootGroup.add(new THREE.Mesh(cGeo, cMat));
    }
  }

  // 3. Multi-layer road ribbons (sidewalks, wet arterial asphalt, lane markings, medians, crosswalks)
  const trafficAgents: TrafficPulseAgent[] = [];
  let streetLampInst: THREE.InstancedMesh | null = null;
  let signalInst: THREE.InstancedMesh | null = null;
  if (roadsRaw) {
    decodedRoads = decodeRoadsLayer(roadsRaw);
    roadCount = decodedRoads.length;
    const byClass: Record<'arterial' | 'collector' | 'local', OsmRoadPolyline[]> = {
      arterial: [],
      collector: [],
      local: [],
    };
    for (const r of decodedRoads) {
      if (r.roadClass === 'arterial' || r.roadClass === 'collector' || r.roadClass === 'local') {
        byClass[r.roadClass].push(r);
      }
    }

    // Arterial sidewalk apron beneath asphalt (canonical half-width + sidewalk margin per road)
    if (byClass.arterial.length > 0) {
      if (atlases.sidewalkPaver) {
        atlases.sidewalkPaver.repeat.set(1.5, 4.0);
        atlases.sidewalkPaver.needsUpdate = true;
      }
      const sidewalkGeo = trackGeo(
        buildSweptPolylineRibbon(
          byClass.arterial.map((r) => ({
            points: r.points,
            pointCount: r.pointCount,
            halfWidthWu: getRoadHalfWidthWu(r, wuPerM) + 2.8 * wuPerM,
          })),
          CHENNAI_LAYER_Y.sidewalkSurface,
          true
        )
      );
      const sidewalkMat = atlases.sidewalkPaver
        ? trackMat(
            new THREE.MeshStandardMaterial({
              color: 0xd9d4ca,
              map: atlases.sidewalkPaver,
              roughness: 0.88,
              metalness: 0.02,
              side: THREE.DoubleSide,
            })
          )
        : palette.concrete_sidewalk;
      rootGroup.add(new THREE.Mesh(sidewalkGeo, sidewalkMat));

      // Center median hedge ribbon ONLY on two-way wide arterials — never paint hedges down
      // the middle of oneway dual-carriageway halves (89% of arterials in OSM roads.bin).
      const dividedTwoWayArterials = byClass.arterial.filter((r) => !r.oneway && r.widthMeters >= 18);
      if (dividedTwoWayArterials.length > 0) {
        if (atlases.medianHedge) {
          atlases.medianHedge.repeat.set(1, 14);
          atlases.medianHedge.needsUpdate = true;
        }
        const medianGeo = trackGeo(
          buildSweptPolylineRibbon(
            dividedTwoWayArterials.map((r) => ({
              points: r.points,
              pointCount: r.pointCount,
              halfWidthWu: Math.min(0.95 * wuPerM, getRoadHalfWidthWu(r, wuPerM) * 0.1),
            })),
            CHENNAI_LAYER_Y.arterialRoad + 0.14,
            true
          )
        );
        const medMat = trackMat(
          new THREE.MeshStandardMaterial({
            color: 0xd0d8cc,
            map: atlases.medianHedge ?? undefined,
            roughness: 0.92,
            side: THREE.DoubleSide,
          })
        );
        rootGroup.add(new THREE.Mesh(medianGeo, medMat));
      }

      // Raised 0.2 m granite curbs aligned per-road to exact carriageway edge (2 batched draw calls)
      const curbMat = palette.curb_granite;
      const curbL = trackGeo(
        buildPerRoadOffsetRibbon(
          byClass.arterial.map((r) => ({
            points: r.points,
            pointCount: r.pointCount,
            lateralOffset: -(getRoadHalfWidthWu(r, wuPerM) + 0.25 * wuPerM),
          })),
          0.25 * wuPerM,
          CHENNAI_LAYER_Y.arterialRoad + 0.08
        )
      );
      const curbR = trackGeo(
        buildPerRoadOffsetRibbon(
          byClass.arterial.map((r) => ({
            points: r.points,
            pointCount: r.pointCount,
            lateralOffset: getRoadHalfWidthWu(r, wuPerM) + 0.25 * wuPerM,
          })),
          0.25 * wuPerM,
          CHENNAI_LAYER_Y.arterialRoad + 0.08
        )
      );
      rootGroup.add(new THREE.Mesh(curbL, curbMat), new THREE.Mesh(curbR, curbMat));

      // Double-yellow center line + white dashed lane dividers (6 m dash / 4 m gap) with polygonOffset
      const yellowLineMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xfacc15,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        })
      );
      const whiteDashMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: 0xf1f5f9,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
        })
      );
      const midOnlyArterials = byClass.arterial.filter((r) => !r.oneway && r.widthMeters < 18);
      if (midOnlyArterials.length > 0) {
        const yL = trackGeo(buildOffsetRailRibbon(midOnlyArterials, -0.22 * wuPerM, 0.1 * wuPerM, CHENNAI_LAYER_Y.arterialRoad + 0.04));
        const yR = trackGeo(buildOffsetRailRibbon(midOnlyArterials, 0.22 * wuPerM, 0.1 * wuPerM, CHENNAI_LAYER_Y.arterialRoad + 0.04));
        rootGroup.add(new THREE.Mesh(yL, yellowLineMat), new THREE.Mesh(yR, yellowLineMat));
      }
      // Dashed lane dividers scaled per road's true carriageway width (1 draw call)
      const dashPos: number[] = [];
      const dashIdx: number[] = [];
      const dashLenWu = 6.0 * wuPerM;
      const gapLenWu = 4.0 * wuPerM;
      const stepWu = dashLenWu + gapLenWu;
      let dashCount = 0;
      const wideArterials = byClass.arterial.filter((r) => r.widthMeters >= 18);
      for (let ri = 0; ri < wideArterials.length && dashCount < 4500; ri++) {
        const r = wideArterials[ri];
        const roadHw = getRoadHalfWidthWu(r, wuPerM);
        const laneOffsets = r.oneway
          ? roadHw >= 9.0 * wuPerM
            ? [-roadHw * 0.34, roadHw * 0.34]
            : [0]
          : [-roadHw * 0.48, roadHw * 0.48];
        for (let k = 0; k < r.pointCount - 1 && dashCount < 4500; k++) {
          const x0 = r.points[k * 2];
          const z0 = r.points[k * 2 + 1];
          const x1 = r.points[(k + 1) * 2];
          const z1 = r.points[(k + 1) * 2 + 1];
          const dx = x1 - x0;
          const dz = z1 - z0;
          const segLen = Math.hypot(dx, dz);
          if (segLen < stepWu) continue;
          const tx = dx / segLen;
          const tz = dz / segLen;
          const nx = -tz;
          const nz = tx;
          for (let d = 0; d + dashLenWu <= segLen && dashCount < 4500; d += stepWu) {
            for (const laneOff of laneOffsets) {
              const bx = x0 + tx * d + nx * laneOff;
              const bz = z0 + tz * d + nz * laneOff;
              const ex = bx + tx * dashLenWu;
              const ez = bz + tz * dashLenWu;
              const hw = 0.13 * wuPerM;
              const base = dashPos.length / 3;
              dashPos.push(
                bx - nx * hw, CHENNAI_LAYER_Y.arterialRoad + 0.05, bz - nz * hw,
                bx + nx * hw, CHENNAI_LAYER_Y.arterialRoad + 0.05, bz + nz * hw,
                ex + nx * hw, CHENNAI_LAYER_Y.arterialRoad + 0.05, ez + nz * hw,
                ex - nx * hw, CHENNAI_LAYER_Y.arterialRoad + 0.05, ez - nz * hw
              );
              dashIdx.push(base, base + 1, base + 2, base, base + 2, base + 3);
              dashCount++;
            }
          }
        }
      }
      if (dashIdx.length > 0) {
        const dashGeo = trackGeo(new THREE.BufferGeometry());
        dashGeo.setAttribute('position', new THREE.Float32BufferAttribute(dashPos, 3));
        dashGeo.setIndex(dashIdx);
        dashGeo.computeVertexNormals();
        rootGroup.add(new THREE.Mesh(dashGeo, whiteDashMat));
      }
    }

    // Open concrete storm drain edge channels aligned per-road along collector (bus route) edges
    const drainSample = byClass.collector.slice(0, 600);
    if (drainSample.length > 0) {
      const drainL = trackGeo(
        buildPerRoadOffsetRibbon(
          drainSample.map((r) => ({
            points: r.points,
            pointCount: r.pointCount,
            lateralOffset: -(getRoadHalfWidthWu(r, wuPerM) + 0.35 * wuPerM),
          })),
          0.32 * wuPerM,
          CHENNAI_LAYER_Y.collectorRoad - 0.06
        )
      );
      const drainR = trackGeo(
        buildPerRoadOffsetRibbon(
          drainSample.map((r) => ({
            points: r.points,
            pointCount: r.pointCount,
            lateralOffset: getRoadHalfWidthWu(r, wuPerM) + 0.35 * wuPerM,
          })),
          0.32 * wuPerM,
          CHENNAI_LAYER_Y.collectorRoad - 0.06
        )
      );
      rootGroup.add(
        new THREE.Mesh(drainL, palette.storm_drain_concrete),
        new THREE.Mesh(drainR, palette.storm_drain_concrete)
      );
    }

    // Collector & Local sidewalk/shoulder aprons aligned via canonical getRoadHalfWidthWu()
    if (byClass.collector.length > 0) {
      const colShoulderGeo = trackGeo(
        buildSweptPolylineRibbon(
          byClass.collector.map((r) => ({
            points: r.points,
            pointCount: r.pointCount,
            halfWidthWu: getRoadHalfWidthWu(r, wuPerM) + 2.0 * wuPerM,
          })),
          CHENNAI_LAYER_Y.collectorRoad - 0.04,
          false
        )
      );
      const colShoulderMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x6f7479,
          roughness: 0.94,
          metalness: 0.02,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      rootGroup.add(new THREE.Mesh(colShoulderGeo, colShoulderMat));
    }
    if (byClass.local.length > 0) {
      const locShoulderGeo = trackGeo(
        buildSweptPolylineRibbon(
          byClass.local.map((r) => ({
            points: r.points,
            pointCount: r.pointCount,
            halfWidthWu: getRoadHalfWidthWu(r, wuPerM) + 1.2 * wuPerM,
          })),
          CHENNAI_LAYER_Y.localLane - 0.04,
          false
        )
      );
      const locShoulderMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x52575e,
          roughness: 0.96,
          metalness: 0.01,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      rootGroup.add(new THREE.Mesh(locShoulderGeo, locShoulderMat));
    }

    // Arterial asphalt with markings & wet clearcoat sheen
    const arterialMat = trackMat(
      new THREE.MeshPhysicalMaterial({
        color: atlases.roadArterial ? 0xdde3eb : 0x3b4450,
        map: atlases.roadArterial ?? undefined,
        roughness: 0.42,
        metalness: 0.08,
        clearcoat: 0.48,
        clearcoatRoughness: 0.28,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const collectorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b4654,
        roughness: 0.80,
        metalness: 0.06,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
    );
    const localMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x35404d,
        roughness: 0.86,
        metalness: 0.04,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );

    // Local surface classification: concrete/unpaved lanes use matching PBR material instead of uniform black
    const laneList = byClass.local.filter((r) => r.widthMeters < 6.0);
    const streetList = byClass.local.filter((r) => r.widthMeters >= 6.0);
    const configs = [
      { list: byClass.arterial, y: CHENNAI_LAYER_Y.arterialRoad, mat: arterialMat, uv: true },
      { list: byClass.collector, y: CHENNAI_LAYER_Y.collectorRoad, mat: collectorMat, uv: false },
      { list: streetList, y: CHENNAI_LAYER_Y.localStreet, mat: localMat, uv: false },
      { list: laneList, y: CHENNAI_LAYER_Y.localLane, mat: palette.concrete_road, uv: false },
    ];
    for (const cfg of configs) {
      if (cfg.list.length === 0) continue;
      const geo = trackGeo(
        buildSweptPolylineRibbon(
          cfg.list.map((r) => ({
            points: r.points,
            pointCount: r.pointCount,
            halfWidthWu: getRoadHalfWidthWu(r, wuPerM),
          })),
          cfg.y,
          cfg.uv
        )
      );
      rootGroup.add(new THREE.Mesh(geo, cfg.mat));
    }

    // Crosswalks, traffic signals & street lamps from real OSM intersection graph
    const graphSample = TrafficGraph.fromOsmRoads(
      byClass.arterial.concat(byClass.collector.slice(0, 600)),
      wuPerM
    );
    const intersections = graphSample.getIntersectionNodes(3).slice(0, 360);
    crosswalkCount = intersections.length;
    if (intersections.length > 0 && atlases.roadCrosswalk) {
      const cwGeo = trackGeo(new THREE.PlaneGeometry(24 * wuPerM, 11 * wuPerM));
      cwGeo.rotateX(-Math.PI / 2);
      const cwMat = trackMat(
        new THREE.MeshBasicMaterial({
          map: atlases.roadCrosswalk,
          transparent: true,
          opacity: 0.85,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      );
      const cwInst = new THREE.InstancedMesh(cwGeo, cwMat, intersections.length);
      const { poleGeo: sigPoleGeo, lampGeo: sigLampGeo } = buildTrafficSignalGeos(trackGeo);
      const sigPoleMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.45, metalness: 0.72 })
      );
      const sigMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x1f2937,
          emissive: 0x22c55e,
          emissiveIntensity: 0.72,
          roughness: 0.3,
          metalness: 0.5,
        })
      );
      const sigPoleInst = new THREE.InstancedMesh(sigPoleGeo, sigPoleMat, intersections.length);
      signalInst = new THREE.InstancedMesh(sigLampGeo, sigMat, intersections.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < intersections.length; i++) {
        const node = intersections[i];
        const yaw = (i % 2) * (Math.PI * 0.5);
        dummy.position.set(node.x, CHENNAI_LAYER_Y.crosswalkSurface, node.y);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cwInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(node.x + 17, CHENNAI_LAYER_Y.sidewalkSurface, node.y + 17);
        dummy.rotation.set(0, yaw + Math.PI, 0);
        dummy.updateMatrix();
        sigPoleInst.setMatrixAt(i, dummy.matrix);
        signalInst.setMatrixAt(i, dummy.matrix);
      }
      cwInst.instanceMatrix.needsUpdate = true;
      cwInst.computeBoundingSphere();
      sigPoleInst.instanceMatrix.needsUpdate = true;
      sigPoleInst.computeBoundingSphere();
      signalInst.instanceMatrix.needsUpdate = true;
      signalInst.computeBoundingSphere();
      rootGroup.add(cwInst, sigPoleInst, signalInst);
    }

    // Arterial sodium-vapor street lamps aligned cleanly along real road sidewalk edges
    const lampCount = Math.min(540, byClass.arterial.length);
    if (lampCount > 0) {
      const { poleGeo, headGeo } = buildStreetLampGeometrySet(trackGeo);
      const poleMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.42, metalness: 0.72 })
      );
      const headMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff3c4,
          emissive: 0xffb347,
          emissiveIntensity: 0.55,
          roughness: 0.25,
          metalness: 0.2,
        })
      );
      const lampPoleInst = new THREE.InstancedMesh(poleGeo, poleMat, lampCount);
      streetLampInst = new THREE.InstancedMesh(headGeo, headMat, lampCount);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < lampCount; i++) {
        const rd = byClass.arterial[Math.floor((i * byClass.arterial.length) / lampCount)];
        const x0 = rd.points[0];
        const z0 = rd.points[1];
        const x1 = rd.pointCount > 1 ? rd.points[2] : x0 + 1;
        const z1 = rd.pointCount > 1 ? rd.points[3] : z0;
        const dx = x1 - x0;
        const dz = z1 - z0;
        const len = Math.hypot(dx, dz) || 1;
        const nx = -dz / len;
        const nz = dx / len;
        const side = i % 2 === 0 ? 1 : -1;
        const edgeDist = getRoadHalfWidthWu(rd, wuPerM) + 1.6 * wuPerM;
        const lx = (x0 + x1) * 0.5 + nx * side * edgeDist;
        const lz = (z0 + z1) * 0.5 + nz * side * edgeDist;
        // Rotate overhang arm (+X) inward toward road centerline (-side * nx, -side * nz)
        const armYaw = Math.atan2(side * nz, -side * nx);
        dummy.position.set(lx, CHENNAI_LAYER_Y.sidewalkSurface, lz);
        dummy.rotation.set(0, armYaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampPoleInst.setMatrixAt(i, dummy.matrix);
        streetLampInst.setMatrixAt(i, dummy.matrix);
      }
      lampPoleInst.instanceMatrix.needsUpdate = true;
      lampPoleInst.computeBoundingSphere();
      streetLampInst.instanceMatrix.needsUpdate = true;
      streetLampInst.computeBoundingSphere();
      rootGroup.add(lampPoleInst, streetLampInst);
    }

    // Build 81 wu O(1) RoadSpatialHash for building yaw, TNCDBR height caps & storefront orientation
    const roadSpatialHash = new RoadSpatialHash(ROAD_HASH_CELL_SIZE_WU);
    const roadGrid = new Map<string, RoadSegmentRecord[]>();
    const ROAD_CELL = 250;
    const addRoadToGrid = (seg: RoadSegmentRecord) => {
      const cMinX = Math.floor((Math.min(seg.x0, seg.x1) - seg.halfWidth) / ROAD_CELL);
      const cMaxX = Math.floor((Math.max(seg.x0, seg.x1) + seg.halfWidth) / ROAD_CELL);
      const cMinZ = Math.floor((Math.min(seg.z0, seg.z1) - seg.halfWidth) / ROAD_CELL);
      const cMaxZ = Math.floor((Math.max(seg.z0, seg.z1) + seg.halfWidth) / ROAD_CELL);
      for (let gx = cMinX; gx <= cMaxX; gx++) {
        for (let gz = cMinZ; gz <= cMaxZ; gz++) {
          const k = `${gx},${gz}`;
          let arr = roadGrid.get(k);
          if (!arr) {
            arr = [];
            roadGrid.set(k, arr);
          }
          arr.push(seg);
        }
      }
    };
    const classSpecs: Array<{ cls: 'arterial' | 'collector' | 'local'; y: number }> = [
      { cls: 'arterial', y: CHENNAI_LAYER_Y.arterialRoad },
      { cls: 'collector', y: CHENNAI_LAYER_Y.collectorRoad },
      { cls: 'local', y: CHENNAI_LAYER_Y.localStreet },
    ];
    for (const spec of classSpecs) {
      for (const rd of byClass[spec.cls]) {
        const hw = getRoadHalfWidthWu(rd, wuPerM);
        for (let i = 0; i < rd.pointCount - 1; i++) {
          const sx0 = rd.points[i * 2];
          const sz0 = rd.points[i * 2 + 1];
          const sx1 = rd.points[(i + 1) * 2];
          const sz1 = rd.points[(i + 1) * 2 + 1];
          const tangYaw = Math.atan2(sx1 - sx0, sz1 - sz0);
          const zId = (typeof rd.zoneId === 'number' ? rd.zoneId : getZoneAt((sx0 + sx1) * 0.5, (sz0 + sz1) * 0.5, wuPerM).id) as ChennaiZoneId;
          const rdChar = computeRoadCharacter({
            name: rd.name || spec.cls,
            osmClass: spec.cls,
            widthMeters: rd.widthMeters,
            isOneway: rd.oneway,
            zoneId: zId,
          });
          roadSpatialHash.insert({
            ax: sx0,
            az: sz0,
            bx: sx1,
            bz: sz1,
            widthM: rd.widthMeters,
            roadClass: spec.cls,
            chennaiClass: rdChar.roadClass,
            name: rd.name || spec.cls,
            tangentYaw: tangYaw,
            surface: rdChar.surface,
            zoneId: zId,
          });
          addRoadToGrid({
            x0: sx0,
            z0: sz0,
            x1: sx1,
            z1: sz1,
            halfWidth: hw,
            widthMeters: rd.widthMeters,
            tangYaw,
            y: spec.y,
            roadClass: spec.cls,
            name: rd.name || spec.cls,
          });
        }
      }
    }
    // Also register CHENNAI_MAJOR_CORRIDORS into roadGrid so TNCDBR & surface lookups always see them
    for (let ci = 0; ci < CHENNAI_MAJOR_CORRIDORS.length; ci++) {
      const cor = CHENNAI_MAJOR_CORRIDORS[ci];
      for (let wi = 0; wi < cor.waypoints.length - 1; wi++) {
        const a = chennaiLatLonToMacroWorld(cor.waypoints[wi][0], cor.waypoints[wi][1], wuPerM);
        const b = chennaiLatLonToMacroWorld(cor.waypoints[wi + 1][0], cor.waypoints[wi + 1][1], wuPerM);
        const cYaw = Math.atan2(b.x - a.x, b.z - a.z);
        const zId = getZoneAt((a.x + b.x) * 0.5, (a.z + b.z) * 0.5, wuPerM).id;
        roadSpatialHash.insert({
          ax: a.x,
          az: a.z,
          bx: b.x,
          bz: b.z,
          widthM: cor.widthMeters,
          roadClass: 'arterial',
          chennaiClass: classifyChennaiRoadClass(cor.name, 'arterial', cor.widthMeters),
          name: cor.name,
          tangentYaw: cYaw,
          surface: 'asphalt',
          zoneId: zId,
        });
        addRoadToGrid({
          x0: a.x,
          z0: a.z,
          x1: b.x,
          z1: b.z,
          halfWidth: cor.widthMeters * 0.5 * wuPerM,
          widthMeters: cor.widthMeters,
          tangYaw: cYaw,
          y: CHENNAI_LAYER_Y.arterialRoad,
          roadClass: 'arterial',
          name: cor.name,
        });
      }
    }
    (rootGroup.userData as Record<string, unknown>).__roadGrid = roadGrid;
    (rootGroup.userData as Record<string, unknown>).__roadSpatialHash = roadSpatialHash;

    // Populate multi-lane Chennai traffic vehicles (cars, taxis, buses, autos) spaced cleanly with zero pile-ups
    const eligible = byClass.arterial.concat(byClass.collector).filter((r) => r.pointCount >= 3);
    const getSegLen = (rd: OsmRoadPolyline, si: number): number =>
      Math.hypot(
        rd.points[(si + 1) * 2] - rd.points[si * 2],
        rd.points[(si + 1) * 2 + 1] - rd.points[si * 2 + 1]
      );
    const nearMarina: Array<{ rd: OsmRoadPolyline; segIdx: number; len: number }> = [];
    const restRoads: OsmRoadPolyline[] = [];
    for (let i = 0; i < eligible.length; i++) {
      const rd = eligible[i];
      const rx = rd.points[0];
      const rz = rd.points[1];
      if (Math.hypot(rx - marinaSpawn.x, rz - marinaSpawn.z) < 760) {
        for (let si = 0; si < rd.pointCount - 1; si++) {
          const sl = getSegLen(rd, si);
          if (sl >= 75) nearMarina.push({ rd, segIdx: si, len: sl });
        }
      } else {
        restRoads.push(rd);
      }
    }
    const localCount = Math.min(14, nearMarina.length);
    const maxAgents = Math.min(460, eligible.length + localCount);
    for (let i = 0; i < maxAgents; i++) {
      const useLocal = i < localCount && nearMarina.length > 0;
      const localPick = useLocal ? nearMarina[i % nearMarina.length] : null;
      const rd = localPick
        ? localPick.rd
        : restRoads[Math.floor(((i - localCount) * restRoads.length) / Math.max(1, maxAgents - localCount))] ?? eligible[i % eligible.length];
      const dir: 1 | -1 = rd.oneway ? 1 : i % 2 === 0 ? 1 : -1;
      const isBus = i % 11 === 0;
      const isAuto = !isBus && i % 5 === 0;
      const isArterial = rd.roadClass === 'arterial';
      const roadHw = getRoadHalfWidthWu(rd, wuPerM);
      const laneMag = rd.oneway
        ? roadHw * 0.36
        : Math.max(2.2 * wuPerM, Math.min(roadHw * 0.52, roadHw - 2.0 * wuPerM));
      trafficAgents.push({
        points: rd.points,
        pointCount: rd.pointCount,
        segIdx: localPick ? localPick.segIdx : Math.floor(seededRand(i * 5.1) * (rd.pointCount - 1)),
        t: localPick ? 0.2 + ((i * 0.37) % 0.6) : seededRand(i * 9.7),
        speedWuPerSec: (isBus ? 11 : 15 + seededRand(i * 3.3) * 16) * wuPerM * 1.9,
        dir,
        laneOffsetWu: -dir * laneMag, // Indian Left-Hand Traffic (LHT) scaled to true road width
        roadY: isArterial ? CHENNAI_LAYER_Y.arterialRoad : CHENNAI_LAYER_Y.collectorRoad,
        scaleX: isBus ? 0.96 : isAuto ? 0.72 : 0.95,
        scaleY: isBus ? 1.38 : isAuto ? 1.15 : 0.98,
        scaleZ: isBus ? 1.48 : isAuto ? 0.62 : 0.96,
      });
    }

    // Marina Beach Promenade & Kamarajar Salai hero street-dressing slice (grounded off traffic lanes)
    let nearestRd: { x: number; z: number; yaw: number; halfWidth: number; y: number } | null = null;
    let bestDSq = Infinity;
    for (let i = 0; i < byClass.arterial.length; i++) {
      const rd = byClass.arterial[i];
      for (let s = 0; s < rd.pointCount - 1; s++) {
        const x0 = rd.points[s * 2];
        const z0 = rd.points[s * 2 + 1];
        const x1 = rd.points[(s + 1) * 2];
        const z1 = rd.points[(s + 1) * 2 + 1];
        const mx = (x0 + x1) * 0.5;
        const mz = (z0 + z1) * 0.5;
        const dSq = (mx - marinaSpawn.x) ** 2 + (mz - marinaSpawn.z) ** 2;
        if (dSq < bestDSq) {
          bestDSq = dSq;
          nearestRd = {
            x: mx,
            z: mz,
            yaw: Math.atan2(x1 - x0, z1 - z0),
            halfWidth: getRoadHalfWidthWu(rd, wuPerM),
            y: CHENNAI_LAYER_Y.arterialRoad,
          };
        }
      }
    }
    if (nearestRd && bestDSq < 600 * 600) {
      const promGroup = new THREE.Group();
      promGroup.name = 'marina_promenade_dressing';
      const fx = Math.sin(nearestRd.yaw);
      const fz = Math.cos(nearestRd.yaw);
      // Orient seaward (+X) so sand/boats/railings always sit east of Kamarajar Salai
      let nx = Math.cos(nearestRd.yaw);
      let nz = -Math.sin(nearestRd.yaw);
      if (nx < 0) {
        nx = -nx;
        nz = -nz;
      }
      const roadEdgeDist = nearestRd.halfWidth + 4.0;
      const promLen = 360;
      const promW = 14;
      const promMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xd8cfc2,
          map: atlases.sidewalkPaver ?? undefined,
          roughness: 0.86,
          metalness: 0.03,
        })
      );
      const kerbMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x9aa2ab, roughness: 0.82, metalness: 0.05 })
      );
      const railMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.42, metalness: 0.65 })
      );
      const benchMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x8b6f4e, roughness: 0.82, metalness: 0.05 })
      );
      const poleMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3b4656, roughness: 0.42, metalness: 0.72 })
      );
      const bulbMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xfff3c4,
          emissive: 0xffb347,
          emissiveIntensity: 1.0,
          roughness: 0.2,
        })
      );
      marinaBulbMaterials.push(bulbMat);

      const deckGeo = trackGeo(new THREE.BoxGeometry(promW, 0.9, promLen));
      const deckMesh = new THREE.Mesh(deckGeo, promMat);
      deckMesh.position.set(
        nearestRd.x + nx * (roadEdgeDist + promW * 0.5),
        nearestRd.y - 0.12,
        nearestRd.z + nz * (roadEdgeDist + promW * 0.5)
      );
      deckMesh.rotation.y = nearestRd.yaw;
      promGroup.add(deckMesh);

      // Raised kerbs & seaward coastal parapet railing
      const kerbGeo = trackGeo(new THREE.BoxGeometry(1.1, 0.95, promLen));
      const kerbRoad = new THREE.Mesh(kerbGeo, kerbMat);
      kerbRoad.position.set(
        nearestRd.x + nx * (roadEdgeDist + 0.3),
        nearestRd.y + 0.22,
        nearestRd.z + nz * (roadEdgeDist + 0.3)
      );
      kerbRoad.rotation.y = nearestRd.yaw;
      const railGeo = trackGeo(new THREE.BoxGeometry(0.42, 0.28, promLen));
      const topRail = new THREE.Mesh(railGeo, railMat);
      topRail.position.set(
        nearestRd.x + nx * (roadEdgeDist + promW - 0.4),
        nearestRd.y + 2.35,
        nearestRd.z + nz * (roadEdgeDist + promW - 0.4)
      );
      topRail.rotation.y = nearestRd.yaw;
      const midRail = new THREE.Mesh(railGeo, railMat);
      midRail.position.set(
        nearestRd.x + nx * (roadEdgeDist + promW - 0.4),
        nearestRd.y + 1.45,
        nearestRd.z + nz * (roadEdgeDist + promW - 0.4)
      );
      midRail.rotation.y = nearestRd.yaw;
      promGroup.add(kerbRoad, topRail, midRail);

      // Parapet posts, bollards, benches, and warm coastal streetlamps with ground light pools
      const postGeo = trackGeo(new THREE.BoxGeometry(0.65, 2.2, 0.65));
      const benchSeatGeo = trackGeo(new THREE.BoxGeometry(1.8, 0.32, 5.2));
      const benchLegGeo = trackGeo(new THREE.BoxGeometry(1.5, 0.95, 0.45));
      const { poleGeo: mPoleGeo, headGeo: mHeadGeo } = buildStreetLampGeometrySet(trackGeo);
      const poolGeo = trackGeo(new THREE.PlaneGeometry(34, 34));
      poolGeo.rotateX(-Math.PI / 2);

      for (let d = -160; d <= 160; d += 32) {
        const bx = nearestRd.x + fx * d;
        const bz = nearestRd.z + fz * d;

        // Seaward post
        const post = new THREE.Mesh(postGeo, kerbMat);
        post.position.set(bx + nx * (roadEdgeDist + promW - 0.4), nearestRd.y + 1.25, bz + nz * (roadEdgeDist + promW - 0.4));
        promGroup.add(post);

        // Coastal streetlamp on both sides of Kamarajar Salai + warm sodium light pool decal
        for (const side of [1, -1]) {
          const lx = bx + nx * side * (roadEdgeDist + 0.8);
          const lz = bz + nz * side * (roadEdgeDist + 0.8);
          const armYaw = Math.atan2(side * nz, -side * nx);
          const pMesh = new THREE.Mesh(mPoleGeo, poleMat);
          pMesh.position.set(lx, nearestRd.y - 0.2, lz);
          pMesh.rotation.y = armYaw;
          pMesh.scale.setScalar(0.68);
          const hMesh = new THREE.Mesh(mHeadGeo, bulbMat);
          hMesh.position.set(lx, nearestRd.y - 0.2, lz);
          hMesh.rotation.y = armYaw;
          hMesh.scale.setScalar(0.68);
          promGroup.add(pMesh, hMesh);

          if (warmPoolTex) {
            const pMat = trackMat(
              new THREE.MeshBasicMaterial({
                map: warmPoolTex,
                transparent: true,
                opacity: 0.42,
                depthWrite: false,
                blending: THREE.AdditiveBlending,
                polygonOffset: true,
                polygonOffsetFactor: -1,
              })
            );
            marinaLampPoolMaterials.push(pMat);
            const pool = new THREE.Mesh(poolGeo, pMat);
            pool.position.set(bx + nx * side * (roadEdgeDist - 6), nearestRd.y + 0.14, bz + nz * side * (roadEdgeDist - 6));
            promGroup.add(pool);
          }
        }

        // Real warm point light for hero street section (max 3 for crisp GPU cost)
        if (Math.abs(d) === 0 || Math.abs(d) === 96) {
          const ptLight = new THREE.PointLight(0xffb866, 26, 95, 1.45);
          ptLight.position.set(bx + nx * (roadEdgeDist - 2), nearestRd.y + 22, bz + nz * (roadEdgeDist - 2));
          promGroup.add(ptLight);
          marinaPointLights.push(ptLight);
        }

        // Wooden promenade benches facing the Bay of Bengal
        if (Math.abs(d) % 64 === 0) {
          const seatX = bx + nx * (roadEdgeDist + promW - 3.6);
          const seatZ = bz + nz * (roadEdgeDist + promW - 3.6);
          const seat = new THREE.Mesh(benchSeatGeo, benchMat);
          seat.position.set(seatX, nearestRd.y + 1.4, seatZ);
          seat.rotation.y = nearestRd.yaw;
          const leg1 = new THREE.Mesh(benchLegGeo, kerbMat);
          leg1.position.set(seatX + fx * 1.9, nearestRd.y + 0.85, seatZ + fz * 1.9);
          leg1.rotation.y = nearestRd.yaw;
          const leg2 = new THREE.Mesh(benchLegGeo, kerbMat);
          leg2.position.set(seatX - fx * 1.9, nearestRd.y + 0.85, seatZ - fz * 1.9);
          leg2.rotation.y = nearestRd.yaw;
          promGroup.add(seat, leg1, leg2);
        }
      }

      // Beachfront tea stall pavilion + warm hanging bulb + colorful tarp
      const stallX = nearestRd.x + nx * (roadEdgeDist + 8.5) + fx * 42;
      const stallZ = nearestRd.z + nz * (roadEdgeDist + 8.5) + fz * 42;
      const stallBase = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(6.8, 3.2, 9.6)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0xe2c799, roughness: 0.85 }))
      );
      stallBase.position.set(stallX, nearestRd.y + 1.9, stallZ);
      stallBase.rotation.y = nearestRd.yaw;
      const stallAwning = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(8.6, 0.42, 11.2)),
        trackMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.55 }))
      );
      stallAwning.position.set(stallX, nearestRd.y + 5.6, stallZ);
      stallAwning.rotation.y = nearestRd.yaw;
      const stallPostGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 5.5, 6));
      for (const sx of [-3.6, 3.6]) {
        for (const sz of [-4.8, 4.8]) {
          const sp = new THREE.Mesh(stallPostGeo, poleMat);
          sp.position.set(
            stallX + nx * sx + fx * sz,
            nearestRd.y + 2.85,
            stallZ + nz * sx + fz * sz
          );
          promGroup.add(sp);
        }
      }
      const stallCounter = new THREE.Mesh(
        trackGeo(new THREE.BoxGeometry(7.2, 0.28, 10.0)),
        benchMat
      );
      stallCounter.position.set(stallX, nearestRd.y + 3.55, stallZ);
      stallCounter.rotation.y = nearestRd.yaw;
      const stallBulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.45, 8, 6)), bulbMat);
      stallBulb.position.set(stallX, nearestRd.y + 4.9, stallZ);
      promGroup.add(stallBase, stallCounter, stallAwning, stallBulb);

      // Seamless continuous sloping beach apron from promenade edge through lighthouse to Bay of Bengal surf
      const beachW = 340;
      const beachL = 1280;
      const sampleMarinaSandY = (distFromPromEdge: number): number => {
        const u = Math.max(0, Math.min(1, (distFromPromEdge + 6) / beachW));
        // Stay cleanly below local (1.35), collector (2.15), and arterial (3.1) roads so no lane is ever buried under sand
        return u < 0.72
          ? 1.15 - Math.pow(u / 0.72, 0.7) * 0.90
          : 0.25 - ((u - 0.72) / 0.28) * 3.75;
      };

      const isNearAnyRoad = (px: number, pz: number, pad = 12): boolean => {
        const rg = (rootGroup.userData as Record<string, unknown>).__roadGrid as Map<string, RoadSegmentRecord[]> | undefined;
        if (!rg) return false;
        const gx = Math.floor(px / 250);
        const gz = Math.floor(pz / 250);
        for (let ox = -1; ox <= 1; ox++) {
          for (let oz = -1; oz <= 1; oz++) {
            const list = rg.get(`${gx + ox},${gz + oz}`);
            if (!list) continue;
            for (let i = 0; i < list.length; i++) {
              const s = list[i];
              const dx = s.x1 - s.x0;
              const dz = s.z1 - s.z0;
              const lenSq = dx * dx + dz * dz;
              const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((px - s.x0) * dx + (pz - s.z0) * dz) / lenSq)) : 0;
              const d = Math.hypot(px - (s.x0 + dx * t), pz - (s.z0 + dz * t));
              if (d <= s.halfWidth + pad) return true;
            }
          }
        }
        return false;
      };

      // Swaying coastal coconut palm grove framing Marina Beach sand cleanly along the promenade (never inside any road)
      const heroPalmGeos = buildCoconutPalmGeos(trackGeo);
      const heroPalmBark = trackTex(createTreeBarkTexture(true));
      const heroPalmFrond = trackTex(createPalmFrondTexture());
      const heroPalmTrunkMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: heroPalmBark ?? undefined,
          roughness: 0.94,
          metalness: 0.0,
        })
      );
      const heroPalmCrownMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: heroPalmFrond ?? undefined,
          alphaTest: heroPalmFrond ? 0.42 : 0.0,
          transparent: false,
          roughness: 0.78,
          metalness: 0.0,
          side: THREE.DoubleSide,
        })
      );
      for (let pi = 0; pi < 16; pi++) {
        const pd = -240 + pi * 34;
        const distPastProm = 56 + (pi % 3) * 20;
        const py = sampleMarinaSandY(distPastProm);
        const px = nearestRd.x + fx * pd + nx * (roadEdgeDist + promW + distPastProm);
        const pz = nearestRd.z + fz * pd + nz * (roadEdgeDist + promW + distPastProm);
        if (isNearAnyRoad(px, pz, 14)) continue;
        const pScale = 0.72 + deterministicSeed(pi * 7.1) * 0.28;
        const pYaw = deterministicSeed(pi * 13.7) * Math.PI * 2;
        const trM = new THREE.Mesh(heroPalmGeos.trunkGeo, heroPalmTrunkMat);
        trM.position.set(px, py - 0.35, pz);
        trM.rotation.y = pYaw;
        trM.scale.setScalar(pScale);
        const crM = new THREE.Mesh(heroPalmGeos.crownGeo, heroPalmCrownMat);
        crM.position.set(px, py - 0.35, pz);
        crM.rotation.y = pYaw;
        crM.scale.setScalar(pScale);
        promGroup.add(trM, crM);
      }
      // Save Kamarajar Salai hero road anchor for custom GLB beachfront storefronts
      (rootGroup.userData as Record<string, unknown>).__marinaHeroRoad = {
        x: nearestRd.x,
        z: nearestRd.z,
        y: nearestRd.y,
        yaw: nearestRd.yaw,
        halfWidth: nearestRd.halfWidth,
        fx,
        fz,
        nx,
        nz,
      };

      // 4 traditional painted wooden fishing boats (Kattumaram) grounded FLUSH on top of Marina sand slope
      const boatColors = [0xd946ef, 0x0ea5e9, 0xeab308, 0xef4444];
      const boatHullGeo = trackGeo(new THREE.BoxGeometry(3.2, 1.35, 9.6));
      const boatBowGeo = trackGeo(new THREE.ConeGeometry(1.85, 4.0, 4));
      boatBowGeo.rotateX(Math.PI / 2);
      boatBowGeo.rotateZ(Math.PI / 4);
      const thwartGeo = trackGeo(new THREE.BoxGeometry(2.9, 0.26, 0.95));
      const mastGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.16, 4.2, 6));
      for (let bi = 0; bi < boatColors.length; bi++) {
        const boatGrp = new THREE.Group();
        const hullMat = trackMat(new THREE.MeshStandardMaterial({ color: boatColors[bi], roughness: 0.68 }));
        const hull = new THREE.Mesh(boatHullGeo, hullMat);
        hull.position.y = 0.68;
        const bow = new THREE.Mesh(boatBowGeo, hullMat);
        bow.position.set(0, 0.72, 6.7);
        bow.scale.set(1.0, 0.56, 1.0);
        const bench1 = new THREE.Mesh(thwartGeo, benchMat);
        bench1.position.set(0, 1.36, -1.8);
        const bench2 = new THREE.Mesh(thwartGeo, benchMat);
        bench2.position.set(0, 1.36, 1.9);
        const mast = new THREE.Mesh(mastGeo, benchMat);
        mast.position.set(0, 1.85, -0.2);
        mast.rotation.x = Math.PI * 0.44;
        boatGrp.add(hull, bow, bench1, bench2, mast);
        const bd = -96 + bi * 62;
        const distPastProm = 88 + (bi % 2) * 18;
        const sandOff = roadEdgeDist + promW + distPastProm;
        const bxBoat = nearestRd.x + fx * bd + nx * sandOff;
        const bzBoat = nearestRd.z + fz * bd + nz * sandOff;
        if (isNearAnyRoad(bxBoat, bzBoat, 16)) continue;
        const sandY = sampleMarinaSandY(distPastProm);
        boatGrp.position.set(bxBoat, sandY + 0.05, bzBoat);
        boatGrp.rotation.y = nearestRd.yaw + 0.35 + bi * 0.16;
        promGroup.add(boatGrp);
      }

      // Coastal colorful beach umbrellas lining open Marina sand well off the service road
      const umbColors = [0xef4444, 0x0ea5e9, 0xf59e0b, 0x10b981, 0xec4899];
      const umbTopGeo = trackGeo(new THREE.ConeGeometry(4.4, 1.6, 8));
      const umbPoleGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.16, 4.8, 6));
      for (let ui = 0; ui < 6; ui++) {
        const ud = -135 + ui * 54;
        const distPastProm = 66 + (ui % 2) * 14;
        const sandY = sampleMarinaSandY(distPastProm);
        const ux = nearestRd.x + fx * ud + nx * (roadEdgeDist + promW + distPastProm);
        const uz = nearestRd.z + fz * ud + nz * (roadEdgeDist + promW + distPastProm);
        if (isNearAnyRoad(ux, uz, 14)) continue;
        const pole = new THREE.Mesh(umbPoleGeo, kerbMat);
        pole.position.set(ux, sandY + 2.4, uz);
        const top = new THREE.Mesh(
          umbTopGeo,
          trackMat(new THREE.MeshStandardMaterial({ color: umbColors[ui % umbColors.length], roughness: 0.72, side: THREE.DoubleSide }))
        );
        top.position.set(ux, sandY + 4.9, uz);
        promGroup.add(pole, top);
      }

      const marinaSandGeo = trackGeo(new THREE.PlaneGeometry(beachW, beachL, 12, 1));
      marinaSandGeo.rotateX(-Math.PI / 2);
      const bPos = marinaSandGeo.attributes.position as THREE.BufferAttribute;
      const bUv = marinaSandGeo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < bPos.count; i++) {
        // Local X goes from -beachW/2 (promenade edge) to +beachW/2 (seaward into ocean)
        const u = (bPos.getX(i) + beachW * 0.5) / beachW;
        const slopeY =
          u < 0.72
            ? 1.15 - Math.pow(u / 0.72, 0.7) * 0.90
            : 0.25 - ((u - 0.72) / 0.28) * 3.75;
        bPos.setY(i, slopeY);
        bUv.setXY(i, u * 5.0, bUv.getY(i) * 16.0);
      }
      marinaSandGeo.computeVertexNormals();
      const marinaSandMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xdec8a2,
          map: atlases.sandBeach ?? undefined,
          roughness: 0.97,
          metalness: 0.0,
          side: THREE.DoubleSide,
        })
      );
      const marinaSand = new THREE.Mesh(marinaSandGeo, marinaSandMat);
      // Orient seaward (+X of local plane matches nx/nz vector toward Bay of Bengal)
      const seawardYaw = Math.atan2(-nz, nx);
      marinaSand.position.set(
        nearestRd.x + nx * (roadEdgeDist + promW + beachW * 0.5 - 6),
        0.0,
        nearestRd.z + nz * (roadEdgeDist + promW + beachW * 0.5 - 6)
      );
      marinaSand.rotation.y = seawardYaw;
      promGroup.add(marinaSand);

      // Circular paved lighthouse plaza plinth seated cleanly on seaward sand, framing the coastal skyline
      const lhDistPastProm = 165;
      const lhAlong = -190;
      const lhSandY = sampleMarinaSandY(lhDistPastProm);
      const lhPlazaX = nearestRd.x + nx * (roadEdgeDist + promW + lhDistPastProm) + fx * lhAlong;
      const lhPlazaZ = nearestRd.z + nz * (roadEdgeDist + promW + lhDistPastProm) + fz * lhAlong;
      const lhPlaza = new THREE.Mesh(
        trackGeo(new THREE.CylinderGeometry(28, 32, 2.0, 24)),
        promMat
      );
      lhPlaza.position.set(lhPlazaX, lhSandY + 0.35, lhPlazaZ);
      promGroup.add(lhPlaza);
      (rootGroup.userData as Record<string, unknown>).__lighthousePlaza = {
        x: lhPlazaX,
        z: lhPlazaZ,
        y: lhSandY + 1.35,
      };

      // Make sure Kamarajar Salai landside apron never reveals dark ocean under buildings
      const inlandGeo = trackGeo(new THREE.PlaneGeometry(420, 1400));
      inlandGeo.rotateX(-Math.PI / 2);
      const inlandApron = new THREE.Mesh(
        inlandGeo,
        trackMat(
          new THREE.MeshStandardMaterial({
            color: 0x4b5159,
            roughness: 0.94,
            metalness: 0.02,
          })
        )
      );
      inlandApron.position.set(
        nearestRd.x - nx * 195,
        CHENNAI_LAYER_Y.inlandApron,
        nearestRd.z - nz * 195
      );
      inlandApron.rotation.y = seawardYaw;
      promGroup.add(inlandApron);

      rootGroup.add(promGroup);
    }
  }

  let trafficBodyInst: THREE.InstancedMesh | null = null;
  let trafficCabinInst: THREE.InstancedMesh | null = null;
  let trafficHeadlightInst: THREE.InstancedMesh | null = null;
  let trafficTaillightInst: THREE.InstancedMesh | null = null;
  let trafficWheelInst: THREE.InstancedMesh | null = null;
  if (trafficAgents.length > 0) {
    const nCars = trafficAgents.length;
    const bodyGeo = trackGeo(new THREE.BoxGeometry(5.2, 2.0, 11.4));
    const bodyMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.36, metalness: 0.42 })
    );
    const cabinGeo = trackGeo(new THREE.BoxGeometry(4.5, 1.5, 6.2));
    const cabinMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x162230, roughness: 0.14, metalness: 0.72 })
    );
    const hlGeo = trackGeo(new THREE.BoxGeometry(3.8, 0.55, 0.5));
    const hlMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xfff8dc,
        emissive: 0xffe8a3,
        emissiveIntensity: 0.9,
        roughness: 0.2,
      })
    );
    const tlGeo = trackGeo(new THREE.BoxGeometry(3.8, 0.5, 0.45));
    const tlMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xff3344,
        emissive: 0xff2a3c,
        emissiveIntensity: 0.95,
        roughness: 0.25,
      })
    );
    const wheelGeo = trackGeo(new THREE.BoxGeometry(5.7, 1.3, 1.8));
    const wheelMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x181b20, roughness: 0.92, metalness: 0.08 })
    );

    trafficBodyInst = new THREE.InstancedMesh(bodyGeo, bodyMat, nCars);
    trafficCabinInst = new THREE.InstancedMesh(cabinGeo, cabinMat, nCars);
    trafficHeadlightInst = new THREE.InstancedMesh(hlGeo, hlMat, nCars);
    trafficTaillightInst = new THREE.InstancedMesh(tlGeo, tlMat, nCars);
    trafficWheelInst = new THREE.InstancedMesh(wheelGeo, wheelMat, nCars * 2);

    trafficBodyInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    trafficCabinInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    trafficHeadlightInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    trafficTaillightInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    trafficWheelInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // Bug #3 fix: dynamic instances move across all 444 km²; disable culling against default origin sphere.
    trafficBodyInst.frustumCulled = false;
    trafficCabinInst.frustumCulled = false;
    trafficHeadlightInst.frustumCulled = false;
    trafficTaillightInst.frustumCulled = false;
    trafficWheelInst.frustumCulled = false;

    const chennaiCarColors = [
      0xeef2f6, // white Ambassador/sedan
      0xfbbf24, // yellow Chennai taxi
      0xc0392b, // crimson MTC bus / hatchback
      0x38bdf8, // coastal teal/blue
      0x94a3b8, // silver SUV
      0x22c55e, // green auto-rickshaw
      0xd97706, // saffron/amber sedan
    ];
    const col = new THREE.Color();
    for (let i = 0; i < nCars; i++) {
      const cIdx = i % 11 === 0 ? 2 : i % 5 === 0 ? 1 : Math.floor(seededRand(i * 4.3) * chennaiCarColors.length);
      col.setHex(chennaiCarColors[cIdx]);
      trafficBodyInst.setColorAt(i, col);
    }
    if (trafficBodyInst.instanceColor) trafficBodyInst.instanceColor.needsUpdate = true;
    rootGroup.add(
      trafficBodyInst,
      trafficCabinInst,
      trafficHeadlightInst,
      trafficTaillightInst,
      trafficWheelInst
    );
  }

  // 4. Railway ribbons + Rail LOD toggle + instanced station canopies (MRTS gated to 2026!)
  const mrtsObjects: THREE.Object3D[] = [];
  const railGroups: Array<{
    group: THREE.Group;
    isMrts: boolean;
    minX: number;
    minZ: number;
    maxX: number;
    maxZ: number;
  }> = [];
  if (railRaw) {
    const { tracks, stations } = decodeRailLayer(railRaw);
    stationCount = stations.length;
    const byRoute = new Map<string, typeof tracks>();
    for (const tr of tracks) {
      const arr = byRoute.get(tr.route) ?? [];
      arr.push(tr);
      byRoute.set(tr.route, arr);
    }
    const ballastMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x57534e, roughness: 0.96, metalness: 0.02, side: THREE.DoubleSide })
    );
    const steelRailMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.28, metalness: 0.88, side: THREE.DoubleSide })
    );
    const viaductMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.82, metalness: 0.06, side: THREE.DoubleSide })
    );
    const sleeperPositions: Array<{ x: number; z: number; y: number; yaw: number }> = [];
    const pierPositions: Array<{ x: number; z: number; topY: number }> = [];

    for (const [route, list] of byRoute.entries()) {
      const isMrts = route === 'mrts';
      const baseY = isMrts ? 14 * wuPerM : 3.45;
      const colorHex =
        CHENNAI_RAIL_ROUTE_META[route as keyof typeof CHENNAI_RAIL_ROUTE_META]?.colorHex ?? '#a78bfa';
      const rg = new THREE.Group();

      // Crushed-stone ballast bed (or MRTS elevated concrete deck)
      const bedGeo = trackGeo(
        buildSweptPolylineRibbon(
          list.map((t) => ({ points: t.points, pointCount: t.pointCount, halfWidthWu: (isMrts ? 6.4 : 5.4) * wuPerM })),
          baseY
        )
      );
      rg.add(new THREE.Mesh(bedGeo, isMrts ? viaductMat : ballastMat));

      // Elevated MRTS concrete side parapet guardrails
      if (isMrts) {
        const pHalf = 6.2 * wuPerM;
        const parapetL = trackGeo(buildOffsetRailRibbon(list, -pHalf, 0.45, baseY + 1.55));
        const parapetR = trackGeo(buildOffsetRailRibbon(list, pHalf, 0.45, baseY + 1.55));
        rg.add(new THREE.Mesh(parapetL, viaductMat), new THREE.Mesh(parapetR, viaductMat));
      }

      // Subtle route guide stripe beside tracks
      const stripeGeo = trackGeo(
        buildSweptPolylineRibbon(
          list.map((t) => ({ points: t.points, pointCount: t.pointCount, halfWidthWu: 0.55 * wuPerM })),
          baseY + 0.14
        )
      );
      const stripeMat = trackMat(
        new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex), transparent: true, opacity: 0.72, side: THREE.DoubleSide })
      );
      rg.add(new THREE.Mesh(stripeGeo, stripeMat));

      // Dual parallel steel rails (broad-gauge spacing scaled for clear visibility)
      const railL = trackGeo(buildOffsetRailRibbon(list, -2.0, 0.34, baseY + 0.52));
      const railR = trackGeo(buildOffsetRailRibbon(list, 2.0, 0.34, baseY + 0.52));
      rg.add(new THREE.Mesh(railL, steelRailMat), new THREE.Mesh(railR, steelRailMat));

      let rMinX = Infinity, rMinZ = Infinity, rMaxX = -Infinity, rMaxZ = -Infinity;
      for (let ti = 0; ti < list.length; ti++) {
        const t = list[ti];
        for (let k = 0; k < t.pointCount; k++) {
          const x = t.points[k * 2];
          const z = t.points[k * 2 + 1];
          if (x < rMinX) rMinX = x;
          if (x > rMaxX) rMaxX = x;
          if (z < rMinZ) rMinZ = z;
          if (z > rMaxZ) rMaxZ = z;
          if (k < t.pointCount - 1) {
            const nx = t.points[(k + 1) * 2];
            const nz = t.points[(k + 1) * 2 + 1];
            const segLen = Math.hypot(nx - x, nz - z);
            const yaw = Math.atan2(nx - x, nz - z);
            const step = 10;
            const count = Math.min(20, Math.floor(segLen / step));
            for (let s = 0; s < count && sleeperPositions.length < 5200; s++) {
              const u = (s + 0.5) / Math.max(1, count);
              sleeperPositions.push({ x: x + (nx - x) * u, z: z + (nz - z) * u, y: baseY + 0.25, yaw });
            }
            if (isMrts && segLen > 24 && pierPositions.length < 650) {
              pierPositions.push({ x: (x + nx) * 0.5, z: (z + nz) * 0.5, topY: baseY });
            }
          }
        }
      }
      railGroups.push({
        group: rg,
        isMrts,
        minX: Number.isFinite(rMinX) ? rMinX : 0,
        minZ: Number.isFinite(rMinZ) ? rMinZ : 0,
        maxX: Number.isFinite(rMaxX) ? rMaxX : 0,
        maxZ: Number.isFinite(rMaxZ) ? rMaxZ : 0,
      });
      if (isMrts) mrtsObjects.push(rg);
      rootGroup.add(rg);
    }

    if (sleeperPositions.length > 0) {
      const slGeo = trackGeo(new THREE.BoxGeometry(6.6, 0.36, 1.3));
      const slMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x3b302a, roughness: 0.94, metalness: 0.04 })
      );
      const slInst = new THREE.InstancedMesh(slGeo, slMat, sleeperPositions.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < sleeperPositions.length; i++) {
        const sp = sleeperPositions[i];
        dummy.position.set(sp.x, sp.y, sp.z);
        dummy.rotation.set(0, sp.yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        slInst.setMatrixAt(i, dummy.matrix);
      }
      slInst.instanceMatrix.needsUpdate = true;
      slInst.computeBoundingSphere();
      rootGroup.add(slInst);
    }

    if (pierPositions.length > 0) {
      const pierGeo = trackGeo(new THREE.BoxGeometry(5.5, 1, 5.5));
      const pierInst = new THREE.InstancedMesh(pierGeo, viaductMat, pierPositions.length);
      const capGeo = trackGeo(new THREE.BoxGeometry(16, 2.2, 5.8));
      const capInst = new THREE.InstancedMesh(capGeo, viaductMat, pierPositions.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < pierPositions.length; i++) {
        const p = pierPositions[i];
        dummy.position.set(p.x, p.topY * 0.5, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, p.topY, 1);
        dummy.updateMatrix();
        pierInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(p.x, p.topY - 1.1, p.z);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        capInst.setMatrixAt(i, dummy.matrix);
      }
      pierInst.instanceMatrix.needsUpdate = true;
      pierInst.computeBoundingSphere();
      capInst.instanceMatrix.needsUpdate = true;
      capInst.computeBoundingSphere();
      mrtsObjects.push(pierInst, capInst);
      rootGroup.add(pierInst, capInst);
    }

    if (stations.length > 0) {
      const parts = buildUpgradedStationKitParts(trackGeo, trackMat, trackTex, infraAnim);
      const dummy = new THREE.Object3D();
      const buildStationGroup = (subset: typeof stations, name: string): THREE.Group => {
        const g = new THREE.Group();
        g.name = name;
        const platInst = new THREE.InstancedMesh(parts.platformGeo, parts.platformMat, subset.length);
        const roofInst = new THREE.InstancedMesh(parts.roofGeo, parts.roofMat, subset.length);
        const signInst = new THREE.InstancedMesh(parts.signGeo, parts.signMat, subset.length);
        const tickerInst = new THREE.InstancedMesh(parts.tickerGeo, parts.tickerMat, subset.length);
        const signalInst = new THREE.InstancedMesh(parts.signalGeo, parts.signalMat, subset.length);
        for (let i = 0; i < subset.length; i++) {
          const st = subset[i];
          const baseY = st.route === 'mrts' ? 14 * wuPerM : 0;
          dummy.position.set(st.x, baseY + 3, st.z);
          dummy.rotation.set(0, 0, 0);
          dummy.scale.set(1, 1, 1);
          dummy.updateMatrix();
          platInst.setMatrixAt(i, dummy.matrix);

          dummy.position.set(st.x, baseY + 18.5, st.z);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          roofInst.setMatrixAt(i, dummy.matrix);

          dummy.position.set(st.x, baseY + 22.8, st.z + 36);
          dummy.updateMatrix();
          signInst.setMatrixAt(i, dummy.matrix);

          dummy.position.set(st.x, baseY + 15.2, st.z + 32);
          dummy.updateMatrix();
          tickerInst.setMatrixAt(i, dummy.matrix);

          dummy.position.set(st.x + 22, baseY + 19.5, st.z + 42);
          dummy.updateMatrix();
          signalInst.setMatrixAt(i, dummy.matrix);
        }
        platInst.instanceMatrix.needsUpdate = true;
        platInst.computeBoundingSphere();
        roofInst.instanceMatrix.needsUpdate = true;
        roofInst.computeBoundingSphere();
        signInst.instanceMatrix.needsUpdate = true;
        signInst.computeBoundingSphere();
        tickerInst.instanceMatrix.needsUpdate = true;
        tickerInst.computeBoundingSphere();
        signalInst.instanceMatrix.needsUpdate = true;
        signalInst.computeBoundingSphere();
        g.add(platInst, roofInst, signInst, tickerInst, signalInst);
        return g;
      };
      const surfaceStations = stations.filter((s) => s.route !== 'mrts');
      const mrtsStations = stations.filter((s) => s.route === 'mrts');
      if (surfaceStations.length > 0) {
        rootGroup.add(buildStationGroup(surfaceStations, 'chennai_surface_stations'));
      }
      if (mrtsStations.length > 0) {
        const mrtsGrp = buildStationGroup(mrtsStations, 'chennai_mrts_stations_2026');
        mrtsObjects.push(mrtsGrp);
        rootGroup.add(mrtsGrp);
      }
    }
  }

  // 4b. Composite concrete river bridges at real OSM crossings over Cooum, Adyar & Buckingham Canal
  const riverCrossings = findRoadRiverCrossings(decodedRoads, decodedWater, wuPerM, 72);
  const placedBridgeGlbs = new Set<number>();
  let bridgeDeckInst: THREE.InstancedMesh | null = null;
  let bridgeParapetInst: THREE.InstancedMesh | null = null;
  let bridgePierInst: THREE.InstancedMesh | null = null;
  if (riverCrossings.length > 0) {
    const bp = buildEnhancedRiverBridgeParts(trackGeo, trackMat);
    const deckInst = new THREE.InstancedMesh(bp.deckGeo, bp.deckMat, riverCrossings.length);
    const parapetInst = new THREE.InstancedMesh(bp.parapetGeo, bp.parapetMat, riverCrossings.length * 2);
    const pierInst = new THREE.InstancedMesh(bp.pierGeo, bp.pierMat, riverCrossings.length * 2);
    bridgeDeckInst = deckInst;
    bridgeParapetInst = parapetInst;
    bridgePierInst = pierInst;
    const bd = new THREE.Object3D();
    for (let i = 0; i < riverCrossings.length; i++) {
      const c = riverCrossings[i];
      const deckY = (c.roadClass === 'arterial' ? CHENNAI_LAYER_Y.arterialRoad : CHENNAI_LAYER_Y.collectorRoad) - 0.42;
      bd.position.set(c.x, deckY, c.z);
      bd.rotation.set(0, c.yaw, 0);
      bd.scale.set(c.widthWu, 1, c.spanWu);
      bd.updateMatrix();
      deckInst.setMatrixAt(i, bd.matrix);

      const rx = Math.cos(c.yaw);
      const rz = -Math.sin(c.yaw);
      const fx = Math.sin(c.yaw);
      const fz = Math.cos(c.yaw);
      for (let side = 0; side < 2; side++) {
        const sgn = side === 0 ? -1 : 1;
        bd.position.set(c.x + rx * sgn * (c.widthWu * 0.48), deckY + 2.2, c.z + rz * sgn * (c.widthWu * 0.48));
        bd.scale.set(14, 1, c.spanWu);
        bd.updateMatrix();
        parapetInst.setMatrixAt(i * 2 + side, bd.matrix);

        bd.position.set(c.x + fx * sgn * (c.spanWu * 0.28), deckY - 6.0, c.z + fz * sgn * (c.spanWu * 0.28));
        bd.scale.set(Math.max(0.75, c.widthWu / 26), 1, 1);
        bd.updateMatrix();
        pierInst.setMatrixAt(i * 2 + side, bd.matrix);
      }
    }
    deckInst.instanceMatrix.needsUpdate = true;
    deckInst.computeBoundingSphere();
    parapetInst.instanceMatrix.needsUpdate = true;
    parapetInst.computeBoundingSphere();
    pierInst.instanceMatrix.needsUpdate = true;
    pierInst.computeBoundingSphere();
    rootGroup.add(deckInst, parapetInst, pierInst);
  }

  // Build fast spatial hash for surface railway tracks + level-crossing apron pads where roads intersect rails
  const decodedRail = railRaw ? decodeRailLayer(railRaw) : { tracks: [], stations: [] };
  const railGrid = new Map<string, Array<{ x0: number; z0: number; x1: number; z1: number; halfW: number }>>();
  const RAIL_CELL = 250;
  const levelCrossings: Array<{ x: number; z: number; yaw: number }> = [];
  const roadGridEarly = (rootGroup.userData as Record<string, unknown>).__roadGrid as
    | Map<string, RoadSegmentRecord[]>
    | undefined;
  for (let ti = 0; ti < decodedRail.tracks.length; ti++) {
    const tr = decodedRail.tracks[ti];
    if (tr.route === 'mrts') continue; // elevated viaduct doesn't collide at street level
    const halfW = 8.5 * wuPerM;
    for (let k = 0; k < tr.pointCount - 1; k++) {
      const x0 = tr.points[k * 2];
      const z0 = tr.points[k * 2 + 1];
      const x1 = tr.points[(k + 1) * 2];
      const z1 = tr.points[(k + 1) * 2 + 1];
      const seg = { x0, z0, x1, z1, halfW };
      const cMinX = Math.floor((Math.min(x0, x1) - halfW) / RAIL_CELL);
      const cMaxX = Math.floor((Math.max(x0, x1) + halfW) / RAIL_CELL);
      const cMinZ = Math.floor((Math.min(z0, z1) - halfW) / RAIL_CELL);
      const cMaxZ = Math.floor((Math.max(z0, z1) + halfW) / RAIL_CELL);
      for (let gx = cMinX; gx <= cMaxX; gx++) {
        for (let gz = cMinZ; gz <= cMaxZ; gz++) {
          const key = `${gx},${gz}`;
          let arr = railGrid.get(key);
          if (!arr) {
            arr = [];
            railGrid.set(key, arr);
          }
          arr.push(seg);
        }
      }
      // Detect real road-rail crossings for asphalt/concrete apron blending pads
      if (roadGridEarly && levelCrossings.length < 180) {
        const mx = (x0 + x1) * 0.5;
        const mz = (z0 + z1) * 0.5;
        const rList = roadGridEarly.get(`${Math.floor(mx / 250)},${Math.floor(mz / 250)}`);
        if (rList) {
          for (let ri = 0; ri < rList.length; ri++) {
            const rs = rList[ri];
            if (rs.roadClass === 'local') continue;
            const dSq = ((rs.x0 + rs.x1) * 0.5 - mx) ** 2 + ((rs.z0 + rs.z1) * 0.5 - mz) ** 2;
            if (dSq < 42 * 42) {
              if (!levelCrossings.some((lc) => (lc.x - mx) ** 2 + (lc.z - mz) ** 2 < 90 * 90)) {
                levelCrossings.push({ x: mx, z: mz, yaw: Math.atan2(x1 - x0, z1 - z0) });
              }
              break;
            }
          }
        }
      }
    }
  }
  if (levelCrossings.length > 0) {
    const padGeo = trackGeo(new THREE.BoxGeometry(22, 0.42, 26));
    const padMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b4048,
        roughness: 0.88,
        metalness: 0.06,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    const padInst = new THREE.InstancedMesh(padGeo, padMat, levelCrossings.length);
    const ld = new THREE.Object3D();
    for (let i = 0; i < levelCrossings.length; i++) {
      const lc = levelCrossings[i];
      ld.position.set(lc.x, 3.38, lc.z);
      ld.rotation.set(0, lc.yaw, 0);
      ld.updateMatrix();
      padInst.setMatrixAt(i, ld.matrix);
    }
    padInst.instanceMatrix.needsUpdate = true;
    padInst.computeBoundingSphere();
    rootGroup.add(padInst);
  }

  const overlapsRoadOrRail = (x: number, z: number, extraPad = 0): boolean => {
    const gx = Math.floor(x / 250);
    const gz = Math.floor(z / 250);
    if (roadGridEarly) {
      for (let ox = -1; ox <= 1; ox++) {
        for (let oz = -1; oz <= 1; oz++) {
          const list = roadGridEarly.get(`${gx + ox},${gz + oz}`);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const s = list[i];
            const dx = s.x1 - s.x0;
            const dz = s.z1 - s.z0;
            const lenSq = dx * dx + dz * dz;
            const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((x - s.x0) * dx + (z - s.z0) * dz) / lenSq)) : 0;
            const d = Math.hypot(x - (s.x0 + dx * t), z - (s.z0 + dz * t));
            if (d < s.halfWidth + extraPad) return true;
          }
        }
      }
    }
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = railGrid.get(`${gx + ox},${gz + oz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          const dx = s.x1 - s.x0;
          const dz = s.z1 - s.z0;
          const lenSq = dx * dx + dz * dz;
          const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((x - s.x0) * dx + (z - s.z0) * dz) / lenSq)) : 0;
          const d = Math.hypot(x - (s.x0 + dx * t), z - (s.z0 + dz * t));
          if (d < s.halfW + extraPad) return true;
        }
      }
    }
    return false;
  };

  // Keep references to decoded rail tracks & stations for custom GLB trains and station hubs
  const customModelsGroup = new THREE.Group();
  customModelsGroup.name = 'chennai_custom_glb_instances';
  rootGroup.add(customModelsGroup);

  const placedLandmarkGlbs = new Set<string>();
  const placedStationGlbs = new Set<number>();
  const placedClusterGlbs = new Set<number>();
  const placedRailYardGlbs = new Set<number>();
  const placedDetailTrackGlbs = new Set<number>();
  const placedPropGlbs = new Set<string>();
  const placedInfraGlbs = new Set<string>();
  const placedZipGlbs = new Set<string>();
  const customGlbEmissiveMats: THREE.MeshStandardMaterial[] = [];
  const reservedGlbFootprints: Array<{ x: number; z: number; r: number }> = [];
  let customGlbCount = 0;

  interface LiveChennaiTrain {
    points: Float32Array;
    cumDist: Float32Array;
    totalLen: number;
    pointCount: number;
    speedWuPerSec: number;
    dir: 1 | -1;
    phaseOffset: number;
    elevY: number;
    mesh: THREE.Group;
    assetId: string;
    isMrts: boolean;
  }
  const liveTrains: LiveChennaiTrain[] = [];
  const busRoutes: ChennaiBusRouteAgent[] =
    decodedRoads.length > 0
      ? buildChennaiBusRoutes(decodedRoads, {
          wuPerMeter: wuPerM,
          maxBuses: 30,
          arterialY: CHENNAI_LAYER_Y.arterialRoad,
          collectorY: CHENNAI_LAYER_Y.collectorRoad,
          focusX: marinaSpawn.x,
          focusZ: marinaSpawn.z,
        })
      : [];
  const placedBusRoutes = new Set<string>();
  const liveBuses: Array<{ agent: ChennaiBusRouteAgent; mesh: THREE.Group }> = [];
  const liveTrafficPositions = new Float32Array(trafficAgents.length * 3); // x, z, radius

  // Era-gated structural groups (default = '1987' Madras; modern layers appear strictly in '2026')
  let activePeriod: ChennaiPeriod = DEFAULT_CHENNAI_PERIOD;
  const licBuildingGroup = new THREE.Group();
  licBuildingGroup.name = 'chennai_lic_building_1959';
  const modernTowersGroup = new THREE.Group();
  modernTowersGroup.name = 'chennai_modern_towers_2026';
  const metro2026Group = new THREE.Group();
  metro2026Group.name = 'chennai_metro_2026';
  const corridors2026Group = new THREE.Group();
  corridors2026Group.name = 'chennai_corridors_2026';
  rootGroup.add(licBuildingGroup, modernTowersGroup, metro2026Group, corridors2026Group);

  // Iconic Chennai Flyovers, Bowstring Bridges & Heritage Terminals (verified WGS-84 coordinates)
  const iconicInfraGroup = new THREE.Group();
  iconicInfraGroup.name = 'chennai_iconic_flyovers_and_stations';
  for (const spec of CHENNAI_FLYOVER_SPECS) {
    const pos = chennaiLatLonToMacroWorld(spec.lat, spec.lon, wuPerM);
    let obj: THREE.Group;
    if (spec.structure === 'cloverleaf') {
      obj = buildKathiparaCloverleaf(trackGeo, trackMat, infraAnim);
    } else if (spec.structure === 'bowstring_arch') {
      obj = buildNapierBridgeHero(trackGeo, trackMat, infraAnim);
    } else if (spec.structure === 'roundabout_flyover') {
      obj = buildGeminiAnnaFlyover(trackGeo, trackMat, infraAnim);
    } else if (spec.structure === 'parclo') {
      obj = buildKoyambeduParcloFlyover(trackGeo, trackMat);
    } else {
      obj = buildMadhyaKailashLFlyover(trackGeo, trackMat);
    }
    obj.position.set(pos.x, spec.structure === 'bowstring_arch' ? 0.6 : 0, pos.z);
    obj.rotation.y = spec.yawRad;
    if (spec.era === '2026') {
      corridors2026Group.add(obj);
    } else {
      iconicInfraGroup.add(obj);
    }
  }
  for (const hs of CHENNAI_HERITAGE_STATIONS) {
    const pos = chennaiLatLonToMacroWorld(hs.lat, hs.lon, wuPerM);
    const term =
      hs.style === 'gothic_central'
        ? buildChennaiCentralTerminal(trackGeo, trackMat, trackTex, infraAnim)
        : buildChennaiEgmoreTerminal(trackGeo, trackMat, trackTex, infraAnim);
    term.position.set(pos.x, 0, pos.z);
    term.rotation.y = hs.yawRad;
    iconicInfraGroup.add(term);
  }
  rootGroup.add(iconicInfraGroup);

  // Sector Z5 real elevation landmark: St. Thomas Mount (Parangimalai) granite hillock (60 m peak)
  {
    const mPos = chennaiLatLonToMacroWorld(ST_THOMAS_MOUNT.lat, ST_THOMAS_MOUNT.lon, wuPerM);
    const mountGrp = new THREE.Group();
    mountGrp.name = 'chennai_z5_st_thomas_mount';
    const rockMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x6b6459, roughness: 0.94, metalness: 0.02 }));
    const scrubMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x3f6b3e, roughness: 0.95 }));
    const shrineMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4f1ea, roughness: 0.65 }));
    const baseR = ST_THOMAS_MOUNT.radiusMeters * wuPerM * 0.45;
    const h = ST_THOMAS_MOUNT.meshHeightWu;
    const baseHill = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(baseR, h, 18, 4)), rockMat);
    baseHill.position.y = h * 0.5 - 1.2;
    const crownScrub = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(baseR * 0.34, baseR * 0.52, h * 0.28, 16)), scrubMat);
    crownScrub.position.y = h * 0.72;
    const shrine = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(16, 12, 22)), shrineMat);
    shrine.position.y = h * 0.88 + 5;
    const tower = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(6, 14, 6)), shrineMat);
    tower.position.set(0, h * 0.88 + 16, 8);
    mountGrp.add(baseHill, crownScrub, shrine, tower);
    mountGrp.position.set(mPos.x, 0, mPos.z);
    rootGroup.add(mountGrp);
  }

  // Phase B: Full Z0–Z7 District Landmarks, Living World Halos & U16 Traffic Police Booths
  const districtWorld = buildChennaiDistrictLandmarks(wuPerM, trackGeo, trackMat);
  rootGroup.add(districtWorld.allEraGroup, districtWorld.trafficBoothInst);
  corridors2026Group.add(districtWorld.modern2026Group);

  // Authentic 1959 LIC Building on Anna Salai (54 m skyline cap in 1987, heritage landmark in 2026)
  {
    const licSpec = CHENNAI_TALL_BUILDINGS.find((b) => b.id === 'lic_building');
    if (licSpec) {
      const licPos = chennaiLatLonToMacroWorld(licSpec.lat, licSpec.lon);
      const licW = licSpec.footprintWM * wuPerM;
      const licH = licSpec.heightM * wuPerM;
      const licD = licSpec.footprintDM * wuPerM;
      const slabMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe6dcc8, roughness: 0.78, metalness: 0.05 }));
      const finMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xb4533c, roughness: 0.72, metalness: 0.08 }));
      const glassMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.32, metalness: 0.45 }));
      const slab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(licW, licH + 2, licD)), slabMat);
      slab.position.set(0, (licH + 2) * 0.5 - 2, 0);
      const band = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(licW * 0.96, licH * 0.86, licD * 1.03)), glassMat);
      band.position.set(0, licH * 0.48, 0);
      const crown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(licW * 0.42, 7.5, licD * 0.75)), finMat);
      crown.position.set(0, licH + 3.2, 0);
      const plinth = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(licW * 1.18, 9.5, licD * 1.32)), finMat);
      plinth.position.set(0, 3.0, 0);
      licBuildingGroup.add(slab, band, crown, plinth);
      licBuildingGroup.position.set(licPos.x, 0, licPos.z);
      licBuildingGroup.rotation.y = 0.45;
    }
  }

  // Documented 2020s completed high-rises & under-construction 2026 towers (PDF §4 & §5)
  {
    const completedTowers = CHENNAI_TALL_BUILDINGS.filter((b) => b.status === 'completed');
    const ucTowers = CHENNAI_TALL_BUILDINGS.filter((b) => b.status === 'under_construction');
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();

    if (completedTowers.length > 0) {
      const towerGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
      const towerMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: atlases.facades.it_office.map ?? undefined,
          emissive: 0x93c5fd,
          emissiveMap: atlases.facades.it_office.emissiveMap ?? undefined,
          emissiveIntensity: 0.25,
          roughness: 0.26,
          metalness: 0.56,
        })
      );
      const capGeo = trackGeo(new THREE.BoxGeometry(1.04, 1, 1.04));
      const capMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.48, metalness: 0.35 }));
      const towerInst = new THREE.InstancedMesh(towerGeo, towerMat, completedTowers.length);
      const capInst = new THREE.InstancedMesh(capGeo, capMat, completedTowers.length);
      for (let i = 0; i < completedTowers.length; i++) {
        const tb = completedTowers[i];
        const pos = chennaiLatLonToMacroWorld(tb.lat, tb.lon);
        const w = tb.footprintWM * wuPerM;
        const h = tb.heightM * wuPerM;
        const d = tb.footprintDM * wuPerM;
        dummy.position.set(pos.x, (h + 2) * 0.5 - 2, pos.z);
        dummy.rotation.set(0, (i % 5) * 0.22, 0);
        dummy.scale.set(w, h + 2, d);
        dummy.updateMatrix();
        towerInst.setMatrixAt(i, dummy.matrix);
        col.setHex(tb.use === 'Office' ? 0x60a5fa : tb.use === 'Hotel' ? 0xfbbf24 : 0xcbd5e1);
        towerInst.setColorAt(i, col);

        dummy.position.set(pos.x, h + 1.8, pos.z);
        dummy.scale.set(w * 0.72, 4.2, d * 0.72);
        dummy.updateMatrix();
        capInst.setMatrixAt(i, dummy.matrix);
      }
      towerInst.instanceMatrix.needsUpdate = true;
      if (towerInst.instanceColor) towerInst.instanceColor.needsUpdate = true;
      towerInst.computeBoundingSphere();
      capInst.instanceMatrix.needsUpdate = true;
      capInst.computeBoundingSphere();
      modernTowersGroup.add(towerInst, capInst);
    }

    if (ucTowers.length > 0) {
      const coreMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.92, metalness: 0.05 }));
      const scaffMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.65, metalness: 0.25 }));
      const craneMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.48, metalness: 0.45 }));
      const coreGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
      const mastGeo = trackGeo(new THREE.BoxGeometry(2.6, 1, 2.6));
      const boomGeo = trackGeo(new THREE.BoxGeometry(44, 2.4, 2.2));
      for (let i = 0; i < ucTowers.length; i++) {
        const tb = ucTowers[i];
        const pos = chennaiLatLonToMacroWorld(tb.lat, tb.lon);
        const w = tb.footprintWM * wuPerM;
        const h = tb.heightM * wuPerM * 0.85; // partially built concrete shell
        const d = tb.footprintDM * wuPerM;
        const core = new THREE.Mesh(coreGeo, coreMat);
        core.position.set(pos.x, (h + 2) * 0.5 - 2, pos.z);
        core.scale.set(w, h + 2, d);
        const safetyBand = new THREE.Mesh(coreGeo, scaffMat);
        safetyBand.position.set(pos.x, h - 8, pos.z);
        safetyBand.scale.set(w * 1.06, 12, d * 1.06);
        const craneMast = new THREE.Mesh(mastGeo, craneMat);
        craneMast.position.set(pos.x + w * 0.55, (h + 36) * 0.5, pos.z);
        craneMast.scale.set(1, h + 36, 1);
        const craneBoom = new THREE.Mesh(boomGeo, craneMat);
        craneBoom.position.set(pos.x + w * 0.55 - 10, h + 35, pos.z);
        craneBoom.rotation.y = i * 1.1;
        modernTowersGroup.add(core, safetyBand, craneMast, craneBoom);
      }
    }
  }

  // Chennai Metro Phase 1 (operational Blue/Green) & Phase 2 (under-construction Corridors 3/4/5) — 2026 only
  {
    const pierPositions: Array<{ x: number; z: number; h: number }> = [];
    const stOpPositions: Array<{ x: number; z: number; y: number; color: number; isHub: boolean; isDepot: boolean }> = [];
    const stUcPositions: Array<{ x: number; z: number }> = [];
    const viaductMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x9ca3af, roughness: 0.78, metalness: 0.1 }));

    for (let li = 0; li < CHENNAI_METRO_LINES.length; li++) {
      const line = CHENNAI_METRO_LINES[li];
      const lineColor = new THREE.Color(line.colorHex);
      const pts = line.stations.map((s) => ({
        ...s,
        ...chennaiLatLonToMacroWorld(s.lat, s.lon),
      }));
      const isOp = line.status === 'operational';
      const lineMat = trackMat(
        new THREE.MeshBasicMaterial({
          color: lineColor,
          transparent: !isOp,
          opacity: isOp ? 0.92 : 0.72,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -2,
        })
      );

      for (let si = 0; si < pts.length - 1; si++) {
        const a = pts[si];
        const b = pts[si + 1];
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const segLen = Math.hypot(dx, dz);
        if (segLen < 1) continue;
        const yaw = Math.atan2(dx, dz);
        const midX = (a.x + b.x) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        const isUnderground = Boolean(a.underground && b.underground);

        if (isOp) {
          const y = isUnderground ? 4.2 : 17 * wuPerM;
          const deck = new THREE.Mesh(
            trackGeo(new THREE.BoxGeometry(isUnderground ? 8.5 : 10.5, isUnderground ? 0.55 : 2.1, segLen)),
            isUnderground ? lineMat : viaductMat
          );
          deck.position.set(midX, y, midZ);
          deck.rotation.y = yaw;
          metro2026Group.add(deck);

          if (!isUnderground) {
            const stripe = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(2.6, 0.55, segLen)),
              lineMat
            );
            stripe.position.set(midX, y + 1.25, midZ);
            stripe.rotation.y = yaw;
            metro2026Group.add(stripe);
            const steps = Math.max(1, Math.min(8, Math.floor(segLen / 180)));
            for (let pi = 1; pi <= steps; pi++) {
              const t = pi / (steps + 1);
              pierPositions.push({ x: a.x + dx * t, z: a.z + dz * t, h: y });
            }
          }
        } else {
          // Phase 2 under construction: dashed alignment + unfinished viaduct piers
          const dashCount = Math.max(1, Math.min(10, Math.floor(segLen / 140)));
          for (let di = 0; di < dashCount; di++) {
            const t = (di + 0.5) / dashCount;
            const dash = new THREE.Mesh(
              trackGeo(new THREE.BoxGeometry(6.2, 0.65, Math.min(72, (segLen / dashCount) * 0.55))),
              lineMat
            );
            dash.position.set(a.x + dx * t, 4.4, a.z + dz * t);
            dash.rotation.y = yaw;
            metro2026Group.add(dash);
            if (!isUnderground && di % 2 === 0 && pierPositions.length < 420) {
              pierPositions.push({ x: a.x + dx * t, z: a.z + dz * t, h: 15 * wuPerM });
            }
          }
        }
      }

      for (let si = 0; si < pts.length; si++) {
        const s = pts[si];
        if (isOp) {
          stOpPositions.push({
            x: s.x,
            z: s.z,
            y: s.underground ? 5.2 : 17 * wuPerM + 3.2,
            color: s.interchange ? 0xfbbf24 : lineColor.getHex(),
            isHub: Boolean(s.interchange),
            isDepot: Boolean(s.depot),
          });
        } else {
          stUcPositions.push({ x: s.x, z: s.z });
        }
      }
    }

    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    if (pierPositions.length > 0) {
      const pierInst = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(4.2, 1, 4.2)), viaductMat, pierPositions.length);
      for (let i = 0; i < pierPositions.length; i++) {
        const p = pierPositions[i];
        dummy.position.set(p.x, p.h * 0.5, p.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, p.h, 1);
        dummy.updateMatrix();
        pierInst.setMatrixAt(i, dummy.matrix);
      }
      pierInst.instanceMatrix.needsUpdate = true;
      pierInst.computeBoundingSphere();
      metro2026Group.add(pierInst);
    }
    if (stOpPositions.length > 0) {
      const stMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.45, metalness: 0.25 }));
      const stInst = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(22, 10, 48)), stMat, stOpPositions.length);
      for (let i = 0; i < stOpPositions.length; i++) {
        const s = stOpPositions[i];
        const useUpgraded = s.isHub || s.isDepot || i % 4 === 0;
        dummy.position.set(s.x, s.y, s.z);
        dummy.rotation.set(0, 0, 0);
        if (useUpgraded) {
          dummy.scale.set(0, 0, 0);
        } else {
          dummy.scale.set(s.isDepot ? 2.2 : s.isHub ? 1.5 : 1, s.isHub ? 1.4 : 1, s.isDepot ? 1.8 : s.isHub ? 1.4 : 1);
        }
        dummy.updateMatrix();
        stInst.setMatrixAt(i, dummy.matrix);
        col.setHex(s.color);
        stInst.setColorAt(i, col);
      }
      stInst.instanceMatrix.needsUpdate = true;
      if (stInst.instanceColor) stInst.instanceColor.needsUpdate = true;
      stInst.computeBoundingSphere();
      metro2026Group.add(stInst);

      // Upgrade CMRL interchange hubs & key elevated stations with glass concourse, tensile roof & scrolling LED ticker
      for (let i = 0; i < stOpPositions.length; i++) {
        const s = stOpPositions[i];
        if (!s.isHub && !s.isDepot && i % 4 !== 0) continue;
        const heroSt = buildUpgradedMetroStation(trackGeo, trackMat, trackTex, s.color, s.isHub, infraAnim);
        heroSt.position.set(s.x, s.y - 3.0, s.z);
        metro2026Group.add(heroSt);
      }
    }
    if (stUcPositions.length > 0) {
      const shellMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.85, metalness: 0.1 }));
      const shellInst = new THREE.InstancedMesh(trackGeo(new THREE.BoxGeometry(18, 9, 32)), shellMat, stUcPositions.length);
      for (let i = 0; i < stUcPositions.length; i++) {
        const s = stUcPositions[i];
        dummy.position.set(s.x, 4.5, s.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        shellInst.setMatrixAt(i, dummy.matrix);
      }
      shellInst.instanceMatrix.needsUpdate = true;
      shellInst.computeBoundingSphere();
      metro2026Group.add(shellInst);
    }

    // Animated 4-car stainless-steel CMRL Metro trains on Blue & Green operational lines (2026 only)
    const trainBodyMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.24, metalness: 0.78 }));
    const trainWinMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x0f172a, roughness: 0.18, metalness: 0.65 }));
    const carGeo = trackGeo(new THREE.BoxGeometry(4.4, 5.2, 22));
    const stripeGeo = trackGeo(new THREE.BoxGeometry(4.65, 0.9, 22.1));
    const winGeo = trackGeo(new THREE.BoxGeometry(4.55, 1.8, 19.5));

    const opLines = CHENNAI_METRO_LINES.filter((l) => l.status === 'operational');
    for (let li = 0; li < opLines.length; li++) {
      const line = opLines[li];
      const pts = line.stations.map((s) => chennaiLatLonToMacroWorld(s.lat, s.lon));
      if (pts.length < 3) continue;
      const flat = new Float32Array(pts.length * 2);
      const cumDist = new Float32Array(pts.length);
      let totalLen = 0;
      for (let pi = 0; pi < pts.length; pi++) {
        flat[pi * 2] = pts[pi].x;
        flat[pi * 2 + 1] = pts[pi].z;
        if (pi > 0) {
          totalLen += Math.hypot(pts[pi].x - pts[pi - 1].x, pts[pi].z - pts[pi - 1].z);
          cumDist[pi] = totalLen;
        }
      }
      const lineStripeMat = trackMat(new THREE.MeshStandardMaterial({ color: new THREE.Color(line.colorHex), roughness: 0.35, metalness: 0.35 }));
      // Spawn 2 trains per operational line (northbound & southbound)
      for (let ti = 0; ti < 2; ti++) {
        const consist = new THREE.Group();
        for (let ci = 0; ci < 4; ci++) {
          const zOff = (1.5 - ci) * 24;
          const car = new THREE.Mesh(carGeo, trainBodyMat);
          car.position.set(0, 2.8, zOff);
          const band = new THREE.Mesh(stripeGeo, lineStripeMat);
          band.position.set(0, 1.8, zOff);
          const win = new THREE.Mesh(winGeo, trainWinMat);
          win.position.set(0, 3.6, zOff);
          consist.add(car, band, win);
        }
        metro2026Group.add(consist);
        liveTrains.push({
          points: flat,
          cumDist,
          totalLen: Math.max(1, totalLen),
          pointCount: pts.length,
          speedWuPerSec: 28 * wuPerM * 1.4,
          dir: ti % 2 === 0 ? 1 : -1,
          phaseOffset: (ti * 0.47 + li * 0.23) % 1,
          elevY: 17 * wuPerM + 1.4,
          mesh: consist,
          assetId: `cmrl_${line.id}`,
          isMrts: false,
        });
      }
    }
  }

  // Modern 2026 road corridors (ORR 122 m ROW, Pallavaram-Thoraipakkam 61 m, Bypass 42 m, OMR 36 m)
  {
    const asphaltMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x262c34,
        roughness: 0.72,
        metalness: 0.08,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    const laneMarkMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide }));
    for (let ci = 0; ci < CHENNAI_MAJOR_CORRIDORS.length; ci++) {
      const c = CHENNAI_MAJOR_CORRIDORS[ci];
      if (c.existedIn1987) continue;
      const wWu = c.widthMeters * wuPerM;
      for (let wi = 0; wi < c.waypoints.length - 1; wi++) {
        const a = chennaiLatLonToMacroWorld(c.waypoints[wi][0], c.waypoints[wi][1]);
        const b = chennaiLatLonToMacroWorld(c.waypoints[wi + 1][0], c.waypoints[wi + 1][1]);
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const len = Math.hypot(dx, dz);
        if (len < 1) continue;
        const yaw = Math.atan2(dx, dz);
        const midX = (a.x + b.x) * 0.5;
        const midZ = (a.z + b.z) * 0.5;
        const ribbon = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(wWu, len)), asphaltMat);
        ribbon.rotation.x = -Math.PI / 2;
        ribbon.rotation.z = -yaw;
        ribbon.position.set(midX, 2.75, midZ);
        const divider = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.2, len)), laneMarkMat);
        divider.rotation.x = -Math.PI / 2;
        divider.rotation.z = -yaw;
        divider.position.set(midX, 2.86, midZ);
        corridors2026Group.add(ribbon, divider);
      }
    }
  }

  // 5. Landmark placement descriptors (composite Three.js fallbacks upgraded cleanly when custom GLBs arrive)
  const landmarks = extractRealLandmarkMatches(meta);
  const beaconMeshes: THREE.Mesh[] = [];
  const landmarkAnchorGroups = new Map<string, { holder: THREE.Group; fallback: THREE.Group; scale: number; courtyard: number; x: number; z: number; yaw: number }>();

  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    // Landmarks sit flush on the flat Greater Chennai datum (y = 0) so nothing floats above roads
    const groundY = 0;
    const holder = new THREE.Group();
    holder.name = `chennai_landmark_holder_${lm.key}`;
    holder.position.set(lm.x, groundY, lm.z);
    holder.rotation.y = lm.yawRad;

    let fallback: THREE.Group;
    if (lm.key === 'marina_beach_real') {
      // Seat Marina Lighthouse squarely onto its paved sand plaza (never blocking the spawn camera behind Kai)
      const lhPlazaData = (rootGroup.userData as Record<string, unknown>).__lighthousePlaza as
        | { x: number; z: number; y: number }
        | undefined;
      if (lhPlazaData) {
        holder.position.set(lhPlazaData.x, lhPlazaData.y, lhPlazaData.z);
      }
      const built = buildMarinaLighthouseFallback(trackGeo, trackMat);
      fallback = built.group;
      beaconMeshes.push(built.beaconMesh);
      holder.add(fallback);
    } else if (lm.key === 'kapaleeshwarar') {
      const built = buildLandmarkModel(lm.key, trackGeo, trackMat);
      fallback = built.group;
      const tank = buildTempleTankFallback(trackGeo, trackMat);
      tank.position.set(-155, 0, 0);
      holder.add(fallback, tank);
    } else if (lm.key === 'omr_corridor') {
      fallback = buildItGlassTowerFallback(trackGeo, trackMat, 0x38bdf8, 280);
      const t2 = buildItGlassTowerFallback(trackGeo, trackMat, 0x2dd4bf, 210);
      t2.position.set(165, 0, -90);
      const t3 = buildItGlassTowerFallback(trackGeo, trackMat, 0xfbbf24, 185);
      t3.position.set(-150, 0, 105);
      holder.add(fallback, t2, t3);
      // Gate OMR glass IT towers behind 2026 modern mode (did not exist in 1987 Madras!)
      holder.position.set(lm.x, groundY, lm.z);
      modernTowersGroup.add(holder);
      landmarkAnchorGroups.set(lm.key, {
        holder,
        fallback,
        scale: lm.scale,
        courtyard: lm.courtyardRadius,
        x: lm.x,
        z: lm.z,
        yaw: lm.yawRad,
      });
      continue;
    } else {
      const built = buildLandmarkModel(lm.key, trackGeo, trackMat);
      fallback = built.group;
      holder.add(fallback);
      if (built.beaconMesh) beaconMeshes.push(built.beaconMesh);
    }

    fallback.scale.setScalar(lm.scale);
    rootGroup.add(holder);
    landmarkAnchorGroups.set(lm.key, {
      holder,
      fallback,
      scale: lm.scale,
      courtyard: lm.courtyardRadius,
      x: lm.x,
      z: lm.z,
      yaw: lm.yawRad,
    });
  }

  // Deterministic custom building slots along real Chennai central hubs & roads
  interface BuildingGlbSlot {
    x: number;
    z: number;
    yaw: number;
    heightWu: number;
    assetId: string;
  }
  const buildingGlbSlots: BuildingGlbSlot[] = [];
  // Hero beachfront row of custom GLB buildings directly opposite the Marina Promenade (west side of Kamarajar Salai)
  const heroRoad = (rootGroup.userData as Record<string, unknown>).__marinaHeroRoad as
    | { x: number; z: number; y: number; yaw: number; halfWidth: number; fx: number; fz: number; nx: number; nz: number }
    | undefined;
  if (heroRoad) {
    const heroAssets: Array<{ id: string; h: number }> = [
      { id: 'env_old_residential', h: 36 },
      { id: 'env_dao_coffeeshop', h: 18 },
      { id: 'env_dao_yellowshop', h: 28 },
      { id: 'env_dao_apothecary', h: 24 },
      { id: 'env_dao_red', h: 30 },
      { id: 'env_dao_shop', h: 22 },
      { id: 'env_dao_bankless', h: 28 },
      { id: 'env_dao_garage', h: 22 },
    ];
    // Place storefronts going NORTH (-Z) directly ahead along the west sidewalk from Kamarajar Salai spawn
    const dirSign = heroRoad.fz > 0 ? -1 : 1;
    const fxN = heroRoad.fx * dirSign;
    const fzN = heroRoad.fz * dirSign;
    for (let hi = 0; hi < heroAssets.length; hi++) {
      const ha = heroAssets[hi];
      const along = 18 + hi * 42;
      const lat = -(heroRoad.halfWidth + 24);
      buildingGlbSlots.push({
        x: heroRoad.x + fxN * along + heroRoad.nx * lat,
        z: heroRoad.z + fzN * along + heroRoad.nz * lat,
        yaw: Math.atan2(heroRoad.nx, heroRoad.nz),
        heightWu: ha.h,
        assetId: ha.id,
      });
    }
  }
  if (decodedRoads.length > 0) {
    // Add verified real-Chennai civic/heritage GLB anchors at exact WGS-84 coordinates
    const verifiedCivicAnchors: Array<{ key: keyof typeof REAL_CHENNAI_VERIFIED_ANCHORS; assetId: string; h: number; yaw: number }> = [
      { key: 'riponBuilding', assetId: 'env_dao_bankless', h: 38, yaw: 0.12 },
      { key: 'fortStGeorge', assetId: 'env_old_residential', h: 36, yaw: 0.05 },
      { key: 'highCourt', assetId: 'env_dao_red', h: 52, yaw: 0.0 },
      { key: 'santhomeBasilica', assetId: 'env_dao_yellowshop', h: 42, yaw: Math.PI * 0.5 },
    ];
    for (const vc of verifiedCivicAnchors) {
      const coord = REAL_CHENNAI_VERIFIED_ANCHORS[vc.key];
      const pos = chennaiLatLonToMacroWorld(coord.lat, coord.lon, wuPerM);
      if (!overlapsRoadOrRail(pos.x, pos.z, 10)) {
        buildingGlbSlots.push({
          x: pos.x,
          z: pos.z,
          yaw: vc.yaw,
          heightWu: vc.h,
          assetId: vc.assetId,
        });
      }
    }

    const heroCenters = landmarks.map((lm) => ({ x: lm.x, z: lm.z }));
    const arterialRoads = decodedRoads.filter((r) => r.roadClass === 'arterial' || r.roadClass === 'collector');
    for (let i = 0; i < arterialRoads.length && buildingGlbSlots.length < 76; i++) {
      const rd = arterialRoads[i];
      if (rd.pointCount < 2) continue;
      const mx = (rd.points[0] + rd.points[2]) * 0.5;
      const mz = (rd.points[1] + rd.points[3]) * 0.5;
      let nearHub = false;
      for (let h = 0; h < heroCenters.length; h++) {
        const d = Math.hypot(mx - heroCenters[h].x, mz - heroCenters[h].z);
        if (d > 220 && d < 2_200) {
          nearHub = true;
          break;
        }
      }
      if (!nearHub) continue;
      const dx = rd.points[2] - rd.points[0];
      const dz = rd.points[3] - rd.points[1];
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len;
      const nz = dx / len;
      const side = i % 2 === 0 ? 1 : -1;
      const setbackM = frontSetbackMeters(rd.widthMeters);
      const offsetWu = (rd.widthMeters * 0.58 + setbackM + 18) * wuPerM;
      const px = mx + nx * side * offsetWu;
      const pz = mz + nz * side * offsetWu;
      // Never place custom 3D buildings on top of another road carriageway or railway track!
      if (overlapsRoadOrRail(px, pz, 12)) continue;
      const assetId = CHENNAI_BUILDING_GLB_POOL[Math.floor(deterministicSeed(i * 11.7) * CHENNAI_BUILDING_GLB_POOL.length)];
      buildingGlbSlots.push({
        x: px,
        z: pz,
        yaw: Math.atan2(-nx * side, -nz * side), // face the abutting street!
        heightWu: 36 + deterministicSeed(i * 5.3) * 68,
        assetId,
      });
    }
    // Reserve building GLB slot footprints so extruded OSM boxes never overlap custom 3D buildings
    for (let i = 0; i < buildingGlbSlots.length; i++) {
      const s = buildingGlbSlots[i];
      reservedGlbFootprints.push({ x: s.x, z: s.z, r: 44 });
    }
  }
  // Also reserve major station hub footprints so extruded boxes stay clear of rail station GLBs
  for (let i = 0; i < decodedRail.stations.length; i++) {
    const st = decodedRail.stations[i];
    const lower = st.name.toLowerCase();
    if (MAJOR_STATION_HUB_KEYWORDS.some((kw) => lower.includes(kw))) {
      reservedGlbFootprints.push({ x: st.x, z: st.z, r: 78 });
    }
  }

  // Upgrade Chennai landmarks, major rail stations, hero street clusters, yards, bridges, tunnels, props & live trains
  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  const populateCustomAssets = (filterAssetId?: string): void => {
    if (!modelRegistry) return;
    // Skip re-scanning city arrays when unrelated vehicles, characters, or weapons finish streaming
    // (Allow our zip-archive Chennai buses & Marina cameo character through!)
    const isZipBusOrCameo =
      filterAssetId === 'veh_tn_setc_bus' ||
      filterAssetId === 'veh_city_bus' ||
      filterAssetId === 'veh_mtc_coach_alt' ||
      filterAssetId === 'char_tommy_hero';
    if (
      filterAssetId &&
      !isZipBusOrCameo &&
      (filterAssetId.startsWith('veh_') ||
        filterAssetId.startsWith('char_') ||
        filterAssetId.startsWith('wpn_'))
    ) {
      return;
    }

    // 1. Hero landmarks (note: omr_corridor keeps its glass IT towers)
    for (const [key, info] of landmarkAnchorGroups.entries()) {
      const targetId = CHENNAI_LANDMARK_GLB_MAP[key];
      if (!targetId || placedLandmarkGlbs.has(key)) continue;
      if (filterAssetId && filterAssetId !== targetId) continue;
      const targetH =
        key === 'kapaleeshwarar' ? 195 : key === 'egmore' ? 120 : key === 'marina_beach_real' ? 135 : 95;
      const res = instantiateGroundedGlbDetailed(modelRegistry, targetId, targetH, 290, {
        blendMode: 'landmark',
        addPlinth: key !== 'marina_beach_real',
        addContactShadow: true,
        castShadow: false,
      });
      if (!res) continue;
      if (key === 'marina_beach_real') {
        // Keep the composite Marina Beach Lighthouse & place the broadcast tower GLB beside it
        res.group.position.set(160, 0, -60);
      } else {
        info.fallback.visible = false;
      }
      res.group.userData.cullDist = 5200;
      info.holder.add(res.group);
      customGlbEmissiveMats.push(...res.emissiveMats);
      placedLandmarkGlbs.add(key);
      customGlbCount++;
    }

    // 2. Major Chennai railway stations -> env_dao_train_station GLB (flush grounded, culled when distant)
    if (!filterAssetId || filterAssetId === 'env_dao_train_station') {
      for (let i = 0; i < decodedRail.stations.length; i++) {
        if (placedStationGlbs.has(i)) continue;
        const st = decodedRail.stations[i];
        const lower = st.name.toLowerCase();
        if (!MAJOR_STATION_HUB_KEYWORDS.some((kw) => lower.includes(kw))) continue;
        const res = instantiateGroundedGlbDetailed(modelRegistry, 'env_dao_train_station', 46, 150, {
          blendMode: 'landmark',
          addPlinth: true,
          addContactShadow: true,
        });
        if (!res) break;
        const isMrtsStation = st.route === 'mrts';
        const baseY = isMrtsStation ? 14 * wuPerM : 0;
        res.group.position.set(st.x, baseY, st.z);
        res.group.userData.cullDist = 3600;
        if (isMrtsStation) {
          mrtsObjects.push(res.group);
          res.group.visible = activePeriod === '2026';
        }
        customModelsGroup.add(res.group);
        customGlbEmissiveMats.push(...res.emissiveMats);
        placedStationGlbs.add(i);
        customGlbCount++;
      }
    }

    // 3. Real GLB building clusters along central Chennai arterials (flush at y=0, culled past 2400 wu)
    for (let i = 0; i < buildingGlbSlots.length; i++) {
      if (placedClusterGlbs.has(i)) continue;
      const slot = buildingGlbSlots[i];
      if (filterAssetId && filterAssetId !== slot.assetId) continue;
      const isWaterTower = slot.assetId === 'env_dao_water_tower';
      const res = instantiateGroundedGlbDetailed(modelRegistry, slot.assetId, isWaterTower ? 92 : slot.heightWu, 140, {
        blendMode: isWaterTower ? 'prop' : 'building',
        preferLighterLod: slot.assetId === 'env_old_residential',
        addPlinth: !isWaterTower,
        addContactShadow: true,
      });
      if (!res) continue;
      res.group.position.set(slot.x, 0, slot.z);
      res.group.rotation.y = slot.yaw;
      res.group.userData.cullDist = 2400;
      customModelsGroup.add(res.group);
      customGlbEmissiveMats.push(...res.emissiveMats);
      placedClusterGlbs.add(i);
      customGlbCount++;
    }

    // 3b. Railway yards (Central, Egmore) & foreground track sections (lean triangle budget)
    const yardKeywords = ['central', 'egmore'];
    if (!filterAssetId || filterAssetId === 'env_train_track_yard') {
      for (let i = 0; i < decodedRail.stations.length && placedRailYardGlbs.size < 2; i++) {
        if (placedRailYardGlbs.has(i)) continue;
        const st = decodedRail.stations[i];
        const lower = st.name.toLowerCase();
        if (!yardKeywords.some((kw) => lower.includes(kw))) continue;
        const res = instantiateGroundedGlbDetailed(modelRegistry, 'env_train_track_yard', 6, 220, {
          blendMode: 'bridge',
          preferLighterLod: true,
          fitToSize: { x: 185, y: 2.2, z: 210 },
        });
        if (!res) break;
        res.group.position.set(st.x + 115, 3.65, st.z);
        res.group.userData.cullDist = 3000;
        customModelsGroup.add(res.group);
        placedRailYardGlbs.add(i);
        customGlbCount++;
      }
    }
    if (!filterAssetId || filterAssetId === 'env_train_track') {
      const surfaceTracks = decodedRail.tracks.filter((tr) => tr.route !== 'mrts' && tr.pointCount >= 3);
      for (let i = 0; i < surfaceTracks.length && placedDetailTrackGlbs.size < 8; i += Math.max(1, Math.floor(surfaceTracks.length / 8))) {
        if (placedDetailTrackGlbs.has(i)) continue;
        const tr = surfaceTracks[i];
        const x0 = tr.points[0];
        const z0 = tr.points[1];
        const x1 = tr.points[2];
        const z1 = tr.points[3];
        const segLen = Math.hypot(x1 - x0, z1 - z0);
        if (segLen < 40) continue;
        const res = instantiateGroundedGlbDetailed(modelRegistry, 'env_train_track', 1.6, 90, {
          blendMode: 'bridge',
          preferLighterLod: true,
          fitToSize: { x: 11.5, y: 1.5, z: Math.min(90, segLen) },
        });
        if (!res) break;
        res.group.position.set((x0 + x1) * 0.5, 3.58, (z0 + z1) * 0.5);
        res.group.rotation.y = Math.atan2(x1 - x0, z1 - z0);
        res.group.userData.cullDist = 2600;
        customModelsGroup.add(res.group);
        placedDetailTrackGlbs.add(i);
        customGlbCount++;
      }
    }

    // 4. Live animated Chennai suburban / MRTS trains (capped at 6 corridors — slashes ~600k tris!)
    if (liveTrains.length < 6) {
      const wantAssets = ['env_electric_train', 'env_train_loco', 'env_train_coach'];
      const matchesFilter = !filterAssetId || wantAssets.includes(filterAssetId);
      if (matchesFilter) {
        const longTracks = decodedRail.tracks.filter((tr) => tr.pointCount >= 4);
        for (let i = 0; i < longTracks.length && liveTrains.length < 6; i += Math.max(1, Math.floor(longTracks.length / 6))) {
          const tr = longTracks[i];
          const isElectric = tr.route === 'mrts' || tr.route === 'beach_tambaram';
          const preferredId = isElectric ? 'env_electric_train' : 'env_train_loco';
          if (liveTrains.some((lt) => lt.points === tr.points)) continue;
          const consist = new THREE.Group();
          if (isElectric) {
            // Single articulated 4-car electric EMU trainset (do NOT overlap an extra coach on top!)
            const emu = instantiateGroundedGlbDetailed(modelRegistry, 'env_electric_train', 9.2, 130, {
              blendMode: 'train',
              preferLighterLod: true,
              fitToSize: { x: 6.4, y: 9.2, z: 112 },
              castShadow: false,
            });
            if (!emu) continue;
            consist.add(emu.group);
          } else {
            const loco = instantiateGroundedGlbDetailed(modelRegistry, 'env_train_loco', 8.8, 52, {
              blendMode: 'train',
              preferLighterLod: true,
              castShadow: false,
            });
            if (!loco) continue;
            consist.add(loco.group);
            let rearZ = -loco.lengthZ * 0.5;
            for (let ci = 0; ci < 2; ci++) {
              const coach = instantiateGroundedGlbDetailed(modelRegistry, 'env_train_coach', 8.6, 52, {
                blendMode: 'train',
                preferLighterLod: true,
              });
              if (!coach) break;
              const offsetZ = rearZ - coach.lengthZ * 0.5 - 0.9;
              coach.group.position.set(0, 0, offsetZ);
              consist.add(coach.group);
              rearZ = offsetZ - coach.lengthZ * 0.5;
            }
          }
          const isMrtsTrain = tr.route === 'mrts';
          const elevY = isMrtsTrain ? 14 * wuPerM + 0.65 : 4.05;
          const cumDist = new Float32Array(tr.pointCount);
          let totalLen = 0;
          for (let k = 1; k < tr.pointCount; k++) {
            totalLen += Math.hypot(
              tr.points[k * 2] - tr.points[(k - 1) * 2],
              tr.points[k * 2 + 1] - tr.points[(k - 1) * 2 + 1]
            );
            cumDist[k] = totalLen;
          }
          consist.userData.cullDist = 4200;
          if (isMrtsTrain) {
            mrtsObjects.push(consist);
            consist.visible = activePeriod === '2026';
          }
          customModelsGroup.add(consist);
          liveTrains.push({
            points: tr.points,
            cumDist,
            totalLen: Math.max(1, totalLen),
            pointCount: tr.pointCount,
            speedWuPerSec: (18 + deterministicSeed(i * 4.1) * 14) * wuPerM * 1.4,
            dir: i % 2 === 0 ? 1 : -1,
            phaseOffset: deterministicSeed(i * 9.3),
            elevY,
            mesh: consist,
            assetId: preferredId,
            isMrts: isMrtsTrain,
          });
          customGlbCount++;
        }
      }
    }

    // 5. Hero arch river bridge GLB upgrades (fix X->Z +PI/2 axis & hide overlapping fallback deck/parapets)
    if (!filterAssetId || filterAssetId === 'env_bridge_arch') {
      for (let i = 0; i < riverCrossings.length && placedBridgeGlbs.size < 6; i++) {
        if (placedBridgeGlbs.has(i)) continue;
        const c = riverCrossings[i];
        if (c.roadClass !== 'arterial') continue;
        const res = instantiateGroundedGlbDetailed(modelRegistry, 'env_bridge_arch', 24, c.spanWu + 24, {
          blendMode: 'bridge',
          rotationOffsetY: Math.PI * 0.5,
          fitToSize: { x: c.widthWu + 8, y: 26, z: c.spanWu + 18 },
        });
        if (!res) break;
        res.group.position.set(c.x, 1.0, c.z);
        res.group.rotation.y = c.yaw;
        customModelsGroup.add(res.group);
        // Hide the fallback concrete box deck/parapet/piers so zero geometry z-fights with the arch bridge
        if (bridgeDeckInst && bridgeParapetInst && bridgePierInst) {
          bridgeDeckInst.setMatrixAt(i, zeroMat);
          bridgeParapetInst.setMatrixAt(i * 2, zeroMat);
          bridgeParapetInst.setMatrixAt(i * 2 + 1, zeroMat);
          bridgePierInst.setMatrixAt(i * 2, zeroMat);
          bridgePierInst.setMatrixAt(i * 2 + 1, zeroMat);
          bridgeDeckInst.instanceMatrix.needsUpdate = true;
          bridgeParapetInst.instanceMatrix.needsUpdate = true;
          bridgePierInst.instanceMatrix.needsUpdate = true;
        }
        placedBridgeGlbs.add(i);
        customGlbCount++;
      }
    }

    // 5b. Modular flyover / bridge kits & arterial road tunnel infrastructure (lean count, culled at distance)
    if (!filterAssetId || filterAssetId === 'env_mod_bridge_straight' || filterAssetId === 'env_mod_bridge_ramp' || filterAssetId === 'env_mod_bridge_short') {
      for (let i = 0; i < riverCrossings.length && i < 10; i++) {
        const key = `mod_br_${i}`;
        if (placedInfraGlbs.has(key) || placedBridgeGlbs.has(i)) continue;
        const c = riverCrossings[i];
        const assetId = c.roadClass === 'collector' ? 'env_mod_bridge_straight' : 'env_mod_bridge_short';
        if (filterAssetId && filterAssetId !== assetId) continue;
        const res = instantiateGroundedGlbDetailed(modelRegistry, assetId, 8, c.spanWu + 12, {
          blendMode: 'bridge',
          rotationOffsetY: Math.PI * 0.5,
          fitToSize: { x: c.widthWu + 4, y: 7.5, z: c.spanWu + 8 },
        });
        if (!res) continue;
        res.group.position.set(c.x, 1.4, c.z);
        res.group.rotation.y = c.yaw;
        res.group.userData.cullDist = 3200;
        customModelsGroup.add(res.group);
        placedInfraGlbs.add(key);
        customGlbCount++;

        // Add subtle approach ramp at each end on collector bridges
        if (c.roadClass === 'collector' && (!filterAssetId || filterAssetId === 'env_mod_bridge_ramp')) {
          const rKey = `mod_ramp_${i}`;
          if (!placedInfraGlbs.has(rKey)) {
            const ramp = instantiateGroundedGlbDetailed(modelRegistry, 'env_mod_bridge_ramp', 6, 34, {
              blendMode: 'bridge',
              rotationOffsetY: Math.PI * 0.5,
              fitToSize: { x: c.widthWu + 2, y: 5.2, z: 22 },
            });
            if (ramp) {
              const fx = Math.sin(c.yaw);
              const fz = Math.cos(c.yaw);
              ramp.group.position.set(c.x + fx * (c.spanWu * 0.5 + 10), CHENNAI_LAYER_Y.localStreet, c.z + fz * (c.spanWu * 0.5 + 10));
              ramp.group.rotation.y = c.yaw;
              customModelsGroup.add(ramp.group);
              placedInfraGlbs.add(rKey);
              customGlbCount++;
            }
          }
        }
      }
    }

    // Kathipara Cloverleaf & Napier Bridge bowstring arches are now built as full hero landmarks above.
    placedInfraGlbs.add('kathipara_junction');
    placedInfraGlbs.add('napier_bridge_hero');

    // Real Chennai road subways/underpasses at verified coordinates (never spawn randomly across flat arterials!)
    if (!filterAssetId || filterAssetId === 'env_road_tunnel') {
      const realSubways: Array<{ id: string; lat: number; lon: number; yaw: number }> = [
        { id: 'gengu_reddy_subway', lat: 13.0762, lon: 80.2528, yaw: 0.15 },
        { id: 'doraisamy_subway', lat: 13.0358, lon: 80.2286, yaw: 1.52 },
        { id: 'rangarajapuram_subway', lat: 13.0504, lon: 80.2255, yaw: 0.08 },
      ];
      for (const sub of realSubways) {
        const key = `road_tunnel_${sub.id}`;
        if (placedInfraGlbs.has(key)) continue;
        const pos = chennaiLatLonToMacroWorld(sub.lat, sub.lon, wuPerM);
        const res = instantiateGroundedGlbDetailed(modelRegistry, 'env_road_tunnel', 12, 110, {
          blendMode: 'bridge',
          preferLighterLod: true,
          fitToSize: { x: 26, y: 12, z: 95 },
        });
        if (!res) break;
        res.group.position.set(pos.x, 0.0, pos.z);
        res.group.rotation.y = sub.yaw;
        res.group.userData.cullDist = 2600;
        customModelsGroup.add(res.group);
        placedInfraGlbs.add(key);
        customGlbCount++;
      }
    }

    // 6. Street props (phoneboxes, notice boards, generators & water towers) seated flush at y=0
    const propSpecs: Array<{ id: string; h: number; maxFoot: number; offsetX: number; offsetZ: number; step: number }> = [
      { id: 'env_dao_phonebox', h: 5.8, maxFoot: 4, offsetX: 28, offsetZ: 22, step: 8 },
      { id: 'env_dao_bountyboard', h: 5.5, maxFoot: 5, offsetX: -26, offsetZ: 20, step: 10 },
      { id: 'env_dao_generator', h: 6.5, maxFoot: 11, offsetX: 36, offsetZ: -24, step: 12 },
      { id: 'env_dao_water_tower', h: 64, maxFoot: 28, offsetX: -48, offsetZ: -38, step: 16 },
    ];
    for (const ps of propSpecs) {
      if (filterAssetId && filterAssetId !== ps.id) continue;
      for (let i = 0; i < decodedRail.stations.length; i += ps.step) {
        const key = `${ps.id}_${i}`;
        if (placedPropGlbs.has(key)) continue;
        const st = decodedRail.stations[i];
        const res = instantiateGroundedGlbDetailed(modelRegistry, ps.id, ps.h, ps.maxFoot, {
          blendMode: 'prop',
          addContactShadow: true,
        });
        if (!res) break;
        const isMrtsProp = st.route === 'mrts';
        const baseY = isMrtsProp ? 14 * wuPerM : 0;
        res.group.position.set(st.x + ps.offsetX, baseY, st.z + ps.offsetZ);
        res.group.rotation.y = deterministicSeed(i * 7.1) * Math.PI * 2;
        res.group.userData.cullDist = 1800;
        if (isMrtsProp) {
          mrtsObjects.push(res.group);
          res.group.visible = activePeriod === '2026';
        }
        customModelsGroup.add(res.group);
        placedPropGlbs.add(key);
        customGlbCount++;
      }
    }

    // 7. Zip-archive GLBs mapped to real Greater Chennai WGS-84 coordinates (depot buses, steamers,
    // overhead tanks, heritage blocks, apartments, hotels, 2026 towers/metro portals & cameo)
    for (let zi = 0; zi < CHENNAI_ZIP_LANDMARK_SLOTS.length; zi++) {
      const slot = CHENNAI_ZIP_LANDMARK_SLOTS[zi];
      if (placedZipGlbs.has(slot.key)) continue;
      if (filterAssetId && filterAssetId !== slot.assetId) continue;
      const busSpec = CHENNAI_BUS_SPECS[slot.assetId as ChennaiBusAssetId];
      const res = instantiateGroundedGlbDetailed(modelRegistry, slot.assetId, slot.targetHeightWu, slot.maxFootWu, {
        blendMode: slot.blendMode,
        addPlinth: slot.blendMode === 'landmark' || slot.blendMode === 'building',
        addContactShadow: !slot.onWater,
        castShadow: false,
        fitToSize: busSpec
          ? {
              x: busSpec.widthM * wuPerM,
              y: busSpec.heightM * wuPerM,
              z: busSpec.lengthM * wuPerM,
            }
          : undefined,
      });
      if (!res) continue;
      const pos = chennaiLatLonToMacroWorld(slot.lat, slot.lon, wuPerM);
      const baseY = slot.onWater
        ? CHENNAI_LAYER_Y.seaLevel + 0.1
        : busSpec
          ? CHENNAI_LAYER_Y.arterialRoad
          : slot.assetId === 'char_tommy_hero'
            ? CHENNAI_LAYER_Y.sidewalkSurface
            : sampleChennaiGroundY(pos.x, pos.z, wuPerM);
      res.group.position.set(pos.x, baseY, pos.z);
      res.group.rotation.y = slot.yawRad;
      res.group.userData.cullDist = slot.cullDist;
      res.group.userData.zipSlotKey = slot.key;
      if (slot.era === '2026') {
        mrtsObjects.push(res.group);
        res.group.visible = activePeriod === '2026';
      }
      customModelsGroup.add(res.group);
      customGlbEmissiveMats.push(...res.emissiveMats);
      placedZipGlbs.add(slot.key);
      customGlbCount++;
    }

    // 8. Live moving 3D GLB Chennai buses cruising real arterial & BRR corridors (LHT + stops)
    for (let bi = 0; bi < busRoutes.length; bi++) {
      const agent = busRoutes[bi];
      if (placedBusRoutes.has(agent.id)) continue;
      if (filterAssetId && filterAssetId !== agent.assetId) continue;
      const spec = CHENNAI_BUS_SPECS[agent.assetId];
      const res = instantiateGroundedGlbDetailed(modelRegistry, agent.assetId, spec.heightM * wuPerM, spec.lengthM * wuPerM, {
        blendMode: 'vehicle',
        addContactShadow: true,
        castShadow: false,
        fitToSize: {
          x: spec.widthM * wuPerM,
          y: spec.heightM * wuPerM,
          z: spec.lengthM * wuPerM,
        },
      });
      if (!res) continue;
      const pose = sampleBusPoseAtTime(agent, 0);
      res.group.position.set(pose.x, pose.y, pose.z);
      res.group.rotation.y = pose.yaw;
      res.group.userData.cullDist = 3400;
      res.group.userData.busRouteId = agent.id;
      customModelsGroup.add(res.group);
      customGlbEmissiveMats.push(...res.emissiveMats);
      liveBuses.push({ agent, mesh: res.group });
      placedBusRoutes.add(agent.id);
      customGlbCount++;
    }
  };
  populateCustomAssets();

  const isInsideLandmarkCourtyard = (x: number, z: number): boolean => {
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      if (Math.hypot(x - lm.x, z - lm.z) < lm.courtyardRadius) return true;
    }
    for (let i = 0; i < reservedGlbFootprints.length; i++) {
      const fp = reservedGlbFootprints[i];
      if (Math.hypot(x - fp.x, z - fp.z) < fp.r) return true;
    }
    return false;
  };

  // 6. Per-archetype InstancedMesh buildings + spatial collision grid
  const bldMats: THREE.MeshStandardMaterial[] = [];
  const buildingGrid = new Map<string, BuildingColliderBox[]>();
  const BLD_CELL = 250;
  const addBldCollider = (cx: number, cz: number, halfW: number, halfD: number) => {
    const box: BuildingColliderBox = {
      minX: cx - halfW,
      maxX: cx + halfW,
      minZ: cz - halfD,
      maxZ: cz + halfD,
    };
    const cMinX = Math.floor(box.minX / BLD_CELL);
    const cMaxX = Math.floor(box.maxX / BLD_CELL);
    const cMinZ = Math.floor(box.minZ / BLD_CELL);
    const cMaxZ = Math.floor(box.maxZ / BLD_CELL);
    for (let gx = cMinX; gx <= cMaxX; gx++) {
      for (let gz = cMinZ; gz <= cMaxZ; gz++) {
        const k = `${gx},${gz}`;
        let arr = buildingGrid.get(k);
        if (!arr) {
          arr = [];
          buildingGrid.set(k, arr);
        }
        arr.push(box);
      }
    }
  };

  // Reusable O(1) RoadSpatialHash (81 wu cells) lookup for building extrusion, TNCDBR height cap, yaw alignment & signage
  const roadSpatialHashEarly = (rootGroup.userData as Record<string, unknown>).__roadSpatialHash as
    | RoadSpatialHash
    | undefined;
  const getNearestRoadForBuilding = (
    cx: number,
    cz: number,
    maxRadiusWu = 120 * wuPerM
  ): { widthMeters: number; yawRad: number; roadClass: 'arterial' | 'collector' | 'local'; name: string } | null => {
    if (roadSpatialHashEarly) {
      const m = roadSpatialHashEarly.findNearest(cx, cz, maxRadiusWu);
      if (!m) return null;
      const cls = m.roadClass === 'pedestrian' ? 'local' : m.roadClass;
      return {
        widthMeters: m.widthM,
        yawRad: m.tangentYaw,
        roadClass: cls,
        name: m.name,
      };
    }
    if (!roadGridEarly) return null;
    const gx0 = Math.floor(cx / 250);
    const gz0 = Math.floor(cz / 250);
    let bestDistSq = maxRadiusWu * maxRadiusWu;
    let best: { widthMeters: number; yawRad: number; roadClass: 'arterial' | 'collector' | 'local'; name: string } | null = null;
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = roadGridEarly.get(`${gx0 + ox},${gz0 + oz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          const dx = s.x1 - s.x0;
          const dz = s.z1 - s.z0;
          const lenSq = dx * dx + dz * dz;
          const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((cx - s.x0) * dx + (cz - s.z0) * dz) / lenSq)) : 0;
          const px = s.x0 + dx * t;
          const pz = s.z0 + dz * t;
          const dSq = (cx - px) * (cx - px) + (cz - pz) * (cz - pz);
          if (dSq < bestDistSq) {
            bestDistSq = dSq;
            best = {
              widthMeters: s.widthMeters,
              yawRad: s.tangYaw,
              roadClass: s.roadClass,
              name: s.name,
            };
          }
        }
      }
    }
    return best;
  };

  // Track instanced building batches for live 1987 <-> 2026 TNCDBR height rescaling
  interface EraBuildingBatch {
    inst: THREE.InstancedMesh;
    items: ExtrudedOsmBuilding[];
  }
  const eraBuildingBatches: EraBuildingBatch[] = [];

  // Bilingual Tamil/English signboard anchors streamed into ONE merged BufferGeometry (1 draw call!)
  interface SignboardAnchor {
    x: number;
    y: number;
    z: number;
    w: number;
    h: number;
    yaw: number;
    storefrontIndex: number;
  }
  const signboardAnchors: SignboardAnchor[] = [];
  const signboardAtlasTex = getShopSignboardAtlas();
  if (signboardAtlasTex) trackTex(signboardAtlasTex);
  let signboardMesh: THREE.Mesh | null = null;
  let lastSignboardFocusX = Number.NaN;
  let lastSignboardFocusZ = Number.NaN;
  const signboardMat = signboardAtlasTex
    ? trackMat(
        new THREE.MeshStandardMaterial({
          map: signboardAtlasTex,
          emissive: 0xffe6b0,
          emissiveMap: signboardAtlasTex,
          emissiveIntensity: 0.25,
          roughness: 0.62,
          metalness: 0.08,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: -1,
        })
      )
    : null;

  const rebuildSignboardsAround = (fx: number, fz: number): void => {
    if (!signboardMat || signboardAnchors.length === 0) return;
    const maxR = 1_200 * wuPerM;
    const maxRSq = maxR * maxR;
    const pos: number[] = [];
    const uvs: number[] = [];
    const idx: number[] = [];
    let count = 0;
    for (let i = 0; i < signboardAnchors.length && count < 600; i++) {
      const a = signboardAnchors[i];
      const dx = a.x - fx;
      const dz = a.z - fz;
      if (dx * dx + dz * dz > maxRSq) continue;
      const hw = a.w * 0.5;
      const hh = a.h * 0.5;
      const c = Math.cos(a.yaw);
      const s = Math.sin(a.yaw);
      const base = count * 4;
      pos.push(
        a.x - c * hw, a.y - hh, a.z + s * hw,
        a.x + c * hw, a.y - hh, a.z - s * hw,
        a.x + c * hw, a.y + hh, a.z - s * hw,
        a.x - c * hw, a.y + hh, a.z + s * hw
      );
      const rect = getSignboardUvRect(a.storefrontIndex);
      uvs.push(rect.u0, rect.v0, rect.u1, rect.v0, rect.u1, rect.v1, rect.u0, rect.v1);
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
      count++;
    }
    if (signboardMesh) {
      signboardMesh.geometry.dispose();
      rootGroup.remove(signboardMesh);
      signboardMesh = null;
    }
    if (count > 0) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      signboardMesh = new THREE.Mesh(geo, signboardMat);
      signboardMesh.name = 'chennai_bilingual_signboards';
      rootGroup.add(signboardMesh);
    }
  };

  if (bldRaw) {
    const extruded = buildExtrudedOsmBuildings(
      decodeBuildingsLayer(bldRaw),
      wuPerM,
      getNearestRoadForBuilding,
      activePeriod
    );
    const buckets = new Map<FacadeAtlasKind, ExtrudedOsmBuilding[]>();
    for (let i = 0; i < extruded.length; i++) {
      const b = extruded[i];
      if (b.useReservedCustomLandmark) continue;
      if (isInsideLandmarkCourtyard(b.cx, b.cz)) continue;
      // Keep roads, sidewalks, and railway tracks clear of extruded building boxes
      if (overlapsRoadOrRail(b.cx, b.cz, 4.0)) continue;
      const atlasKey = archetypeToAtlas(b.archetype);
      const list = buckets.get(atlasKey) ?? [];
      list.push(b);
      buckets.set(atlasKey, list);
      addBldCollider(b.cx, b.cz, b.w * 0.48, b.d * 0.48);
      if (
        b.storefrontIndex >= 0 &&
        (b.nearestRoadClass === 'arterial' || b.nearestRoadClass === 'collector')
      ) {
        const fx = Math.sin(b.yawRad);
        const fz = Math.cos(b.yawRad);
        signboardAnchors.push({
          x: b.cx + fx * (b.d * 0.5 + 0.35),
          y: Math.min(b.heightWu * 0.48, CHENNAI_LAYER_Y.sidewalkSurface + 2.6 * wuPerM),
          z: b.cz + fz * (b.d * 0.5 + 0.35),
          w: Math.max(2.0 * wuPerM, Math.min(b.w - 0.6 * wuPerM, 6 * wuPerM)),
          h: 2.6 * wuPerM,
          yaw: b.yawRad,
          storefrontIndex: b.storefrontIndex,
        });
      }
      buildingCount++;
    }

    // Synthesize continuous party-wall shophouse walls along Z0 (T. Nagar), Z1 (George Town), and Z3 (Egmore/Central)
    const wallHubs = [
      chennaiLatLonToMacroWorld(13.0418, 80.2341, wuPerM), // T. Nagar / Usman Road (Z0)
      chennaiLatLonToMacroWorld(13.0955, 80.2835, wuPerM), // George Town (Z1)
      chennaiLatLonToMacroWorld(13.0780, 80.2616, wuPerM), // Egmore / Central (Z3)
    ];
    let synthAdded = 0;
    const maxSynthTotal = 1400;
    for (let ri = 0; ri < decodedRoads.length && synthAdded < maxSynthTotal; ri++) {
      const rd = decodedRoads[ri];
      if (rd.pointCount < 2 || (rd.roadClass !== 'arterial' && rd.roadClass !== 'collector')) continue;
      const mx = rd.points[0];
      const mz = rd.points[1];
      const zone = getZoneAt(mx, mz, wuPerM);
      if (zone.id !== 0 && zone.id !== 1 && zone.id !== 3) continue;
      if (!wallHubs.some((h) => Math.hypot(mx - h.x, mz - h.z) < 1600 * wuPerM)) continue;
      const rdChar = computeRoadCharacter({
        name: rd.name,
        osmClass: rd.roadClass,
        widthMeters: rd.widthMeters,
        isOneway: rd.oneway,
        zoneId: zone.id,
      });
      const synthList = synthesizeStreetWall(rd, rdChar, zone, {
        wuPerMeter: wuPerM,
        maxCount: Math.min(48, maxSynthTotal - synthAdded),
        hasExistingBuilding: (sx, sz, rWu) => {
          const gx = Math.floor(sx / BLD_CELL);
          const gz = Math.floor(sz / BLD_CELL);
          const list = buildingGrid.get(`${gx},${gz}`);
          if (!list) return false;
          for (let bi = 0; bi < list.length; bi++) {
            const box = list[bi];
            if (sx >= box.minX - rWu && sx <= box.maxX + rWu && sz >= box.minZ - rWu && sz <= box.maxZ + rWu) {
              return true;
            }
          }
          return false;
        },
      });
      for (let si = 0; si < synthList.length; si++) {
        const sb = synthList[si];
        if (isInsideLandmarkCourtyard(sb.cx, sb.cz) || overlapsRoadOrRail(sb.cx, sb.cz, 2.0)) continue;
        const asBld: ExtrudedOsmBuilding = {
          id: `synth_wall_${synthAdded}`,
          cx: sb.cx,
          cz: sb.cz,
          groundY: 0,
          w: sb.w,
          d: sb.d,
          heightWu: sb.heightWu,
          heightWu1987: Math.min(54 * wuPerM, sb.heightWu),
          heightWu2026: sb.heightWu,
          levels: sb.floors,
          isCore: true,
          useReservedCustomLandmark: false,
          archetype: sb.archetype,
          yawRad: sb.yawRad,
          roofVariant: 'flat_parapet',
          storefrontName: sb.storefrontName,
          storefrontIndex: sb.storefrontIndex,
          nearestRoadClass: rd.roadClass,
          tncdbrCapApplied: false,
          source: 'generated',
          heritageNonConforming: false,
        };
        const atlasKey = archetypeToAtlas(asBld.archetype);
        const list = buckets.get(atlasKey) ?? [];
        list.push(asBld);
        buckets.set(atlasKey, list);
        addBldCollider(asBld.cx, asBld.cz, asBld.w * 0.45, asBld.d * 0.45);
        const fx = Math.sin(asBld.yawRad);
        const fz = Math.cos(asBld.yawRad);
        signboardAnchors.push({
          x: asBld.cx + fx * (asBld.d * 0.5 + 0.3),
          y: Math.min(asBld.heightWu * 0.45, CHENNAI_LAYER_Y.sidewalkSurface + 2.5 * wuPerM),
          z: asBld.cz + fz * (asBld.d * 0.5 + 0.3),
          w: Math.max(2.0 * wuPerM, Math.min(asBld.w - 0.6 * wuPerM, 6 * wuPerM)),
          h: 2.5 * wuPerM,
          yaw: asBld.yawRad,
          storefrontIndex: asBld.storefrontIndex,
        });
        synthAdded++;
        buildingCount++;
      }
    }

    // Synthesize realistic residential plots (G/G+1 houses, 1.8 m compound walls w/ gate gap, y=0 trees) in Z4/Z5/Z2 Mylapore
    const resHubs = [
      chennaiLatLonToMacroWorld(13.0850, 80.2101, wuPerM), // Anna Nagar (Z4)
      chennaiLatLonToMacroWorld(12.9815, 80.2180, wuPerM), // Velachery (Z5)
      chennaiLatLonToMacroWorld(13.0338, 80.2699, wuPerM), // Mylapore (Z2)
    ];
    const compoundWallSegments: Array<{ x: number; z: number; len: number; yaw: number }> = [];
    let resAdded = 0;
    const maxResTotal = 1000;
    for (let ri = 0; ri < decodedRoads.length && resAdded < maxResTotal; ri++) {
      const rd = decodedRoads[ri];
      if (rd.pointCount < 2 || (rd.roadClass !== 'local' && rd.roadClass !== 'collector')) continue;
      const mx = rd.points[0];
      const mz = rd.points[1];
      const zone = getZoneAt(mx, mz, wuPerM);
      if (zone.id !== 2 && zone.id !== 4 && zone.id !== 5) continue;
      if (!resHubs.some((h) => Math.hypot(mx - h.x, mz - h.z) < 1500 * wuPerM)) continue;
      const rdChar = computeRoadCharacter({
        name: rd.name,
        osmClass: rd.roadClass,
        widthMeters: rd.widthMeters,
        isOneway: rd.oneway,
        zoneId: zone.id,
      });
      const plots = synthesizeResidentialPlots(rd, rdChar, zone, {
        wuPerMeter: wuPerM,
        period: activePeriod,
        maxCount: Math.min(36, maxResTotal - resAdded),
        hasExistingBuilding: (sx, sz, rWu) => {
          const list = buildingGrid.get(`${Math.floor(sx / BLD_CELL)},${Math.floor(sz / BLD_CELL)}`);
          if (!list) return false;
          for (let bi = 0; bi < list.length; bi++) {
            const box = list[bi];
            if (sx >= box.minX - rWu && sx <= box.maxX + rWu && sz >= box.minZ - rWu && sz <= box.maxZ + rWu) return true;
          }
          return false;
        },
      });
      for (let pi = 0; pi < plots.length; pi++) {
        const pl = plots[pi];
        if (isInsideLandmarkCourtyard(pl.cx, pl.cz) || overlapsRoadOrRail(pl.cx, pl.cz, 1.8)) continue;
        const asBld: ExtrudedOsmBuilding = {
          id: `synth_res_${resAdded}`,
          cx: pl.cx,
          cz: pl.cz,
          groundY: 0,
          w: pl.houseW,
          d: pl.houseD,
          heightWu: pl.heightWu,
          heightWu1987: Math.min(54 * wuPerM, pl.heightWu),
          heightWu2026: pl.heightWu,
          levels: pl.floors,
          isCore: false,
          useReservedCustomLandmark: false,
          archetype: pl.archetype,
          yawRad: pl.yawRad,
          roofVariant: 'flat_parapet',
          storefrontName: pl.isCornerShop ? 'Corner Tea Stall · தேநீர் கடை' : null,
          storefrontIndex: pl.isCornerShop ? 0 : -1,
          nearestRoadClass: rd.roadClass,
          tncdbrCapApplied: true,
          source: 'generated',
          heritageNonConforming: false,
        };
        const atlasKey = archetypeToAtlas(asBld.archetype);
        const list = buckets.get(atlasKey) ?? [];
        list.push(asBld);
        buckets.set(atlasKey, list);
        addBldCollider(asBld.cx, asBld.cz, asBld.w * 0.45, asBld.d * 0.45);
        // 1.8 m compound wall wings flanking a 2.8 m gate gap grounded flush at y=0
        const wingLen = Math.max(1.2 * wuPerM, (pl.w - pl.compoundWall.gateWidthM * wuPerM) * 0.5);
        const rx = Math.cos(pl.yawRad);
        const rz = -Math.sin(pl.yawRad);
        const offset = pl.compoundWall.gateWidthM * wuPerM * 0.5 + wingLen * 0.5;
        compoundWallSegments.push(
          { x: pl.compoundWall.frontX + rx * offset, z: pl.compoundWall.frontZ + rz * offset, len: wingLen, yaw: pl.yawRad },
          { x: pl.compoundWall.frontX - rx * offset, z: pl.compoundWall.frontZ - rz * offset, len: wingLen, yaw: pl.yawRad }
        );
        resAdded++;
        buildingCount++;
      }
    }
    // All-sector road-aligned urban block infill covering Z0..Z7 (0 extra draw calls — reuses facade-atlas buckets)
    const allSectorInfill = synthesizeAllSectorInfill(decodedRoads, {
      wuPerMeter: wuPerM,
      period: activePeriod,
      getZoneId: (sx, sz) => getZoneAt(sx, sz, wuPerM).id,
      isBlocked: (sx, sz, rWu) => isInsideLandmarkCourtyard(sx, sz) || overlapsRoadOrRail(sx, sz, rWu),
      hasExistingBuilding: (sx, sz, rWu) => {
        const list = buildingGrid.get(`${Math.floor(sx / BLD_CELL)},${Math.floor(sz / BLD_CELL)}`);
        if (!list) return false;
        for (let bi = 0; bi < list.length; bi++) {
          const box = list[bi];
          if (sx >= box.minX - rWu && sx <= box.maxX + rWu && sz >= box.minZ - rWu && sz <= box.maxZ + rWu) {
            return true;
          }
        }
        return false;
      },
    });
    for (let ii = 0; ii < allSectorInfill.length; ii++) {
      const inf = allSectorInfill[ii];
      const asBld: ExtrudedOsmBuilding = {
        id: `infill_z${inf.zoneId}_${ii}`,
        cx: inf.cx,
        cz: inf.cz,
        groundY: 0,
        w: inf.w,
        d: inf.d,
        heightWu: inf.heightWu,
        heightWu1987: inf.heightWu1987,
        heightWu2026: inf.heightWu2026,
        levels: inf.floors,
        isCore: inf.zoneId <= 3,
        useReservedCustomLandmark: false,
        archetype: inf.archetype,
        yawRad: inf.yawRad,
        roofVariant: 'flat_parapet',
        storefrontName: inf.storefrontName,
        storefrontIndex: inf.storefrontIndex,
        nearestRoadClass: inf.roadClass,
        tncdbrCapApplied: true,
        source: 'generated',
        heritageNonConforming: false,
      };
      const atlasKey = archetypeToAtlas(asBld.archetype);
      const list = buckets.get(atlasKey) ?? [];
      list.push(asBld);
      buckets.set(atlasKey, list);
      addBldCollider(asBld.cx, asBld.cz, asBld.w * 0.44, asBld.d * 0.44);
      buildingCount++;
    }

    if (compoundWallSegments.length > 0) {
      const cwGeo = trackGeo(new THREE.BoxGeometry(1, 1.8 * wuPerM, 0.25 * wuPerM));
      const cwMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xcbc2b3, roughness: 0.9, metalness: 0.02 }));
      const cwInst = new THREE.InstancedMesh(cwGeo, cwMat, compoundWallSegments.length);
      cwInst.name = 'chennai_residential_compound_walls';
      const cd = new THREE.Object3D();
      for (let i = 0; i < compoundWallSegments.length; i++) {
        const seg = compoundWallSegments[i];
        cd.position.set(seg.x, 0.9 * wuPerM, seg.z); // bottom strictly flush at y = 0
        cd.rotation.set(0, seg.yaw, 0);
        cd.scale.set(seg.len, 1, 1);
        cd.updateMatrix();
        cwInst.setMatrixAt(i, cd.matrix);
      }
      cwInst.instanceMatrix.needsUpdate = true;
      cwInst.computeBoundingSphere();
      rootGroup.add(cwInst);
    }

    const boxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    // Collapse default 6 material groups into 2 (walls=0, roof/bottom=1) -> 3x fewer draw calls for 35k buildings!
    boxGeo.clearGroups();
    boxGeo.addGroup(0, 12, 0);
    boxGeo.addGroup(12, 12, 1);
    boxGeo.addGroup(24, 12, 0);
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const madrasPalette = [
      0xd9ccb8, 0xcfa987, 0xb9937e, 0xdfe2e0, 0xb8c7c2, 0xccb99a, 0x9bb0c4,
    ];

    const roofMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xb6afa3,
        map: atlases.roofConcrete ?? undefined,
        roughness: 0.94,
        metalness: 0.04,
      })
    );

    for (const [atlasKey, list] of buckets.entries()) {
      if (list.length === 0) continue;
      const pair = atlases.facades[atlasKey];
      const wallMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: pair.map ?? undefined,
          emissive: atlasKey === 'cinema_hall' ? 0xffffff : 0xffcfa0,
          emissiveMap: pair.emissiveMap ?? undefined,
          emissiveIntensity: atlasKey === 'it_office' ? 0.32 : 0.20,
          roughness: atlasKey === 'it_office' ? 0.28 : atlasKey === 'warehouse' ? 0.62 : 0.86,
          metalness: atlasKey === 'it_office' ? 0.50 : atlasKey === 'warehouse' ? 0.38 : 0.04,
        })
      );
      bldMats.push(wallMat);

      // 2 draw calls per archetype (walls + roof) — zero window grids on rooftops!
      const cubeMats: THREE.Material[] = [wallMat, roofMat];
      const inst = new THREE.InstancedMesh(boxGeo, cubeMats, list.length);
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        // Sink every building base -1.8 wu below y=0 so every facade joins seamlessly into land/sidewalks
        const sunkH = b.heightWu + 1.8;
        dummy.position.set(b.cx, sunkH * 0.5 - 1.8, b.cz);
        dummy.scale.set(b.w, sunkH, b.d);
        dummy.rotation.set(0, b.yawRad, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        const shadeIdx = atlasKey === 'it_office' ? 6 : Math.floor(seededRand(i * 3.71 + b.cx * 0.01) * 6);
        col.setHex(madrasPalette[shadeIdx]);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      eraBuildingBatches.push({ inst, items: list });
      rootGroup.add(inst);
    }
    rebuildSignboardsAround(marinaSpawn.x, marinaSpawn.z);
  }

  // FIX 3: Instanced GCC MTC Bus Shelters along BRR roads (1 draw call, streamed within 1,500 m)
  const busSheltersRaw = decodedRoads.length > 0 ? generateBrrBusShelters(selectBrrRoads(decodedRoads), wuPerM) : [];
  const busShelters = busSheltersRaw.filter(
    (s) => !overlapsRoadOrRail(s.x, s.z, 1.2) && !isInsideLandmarkCourtyard(s.x, s.z)
  );
  let busShelterInst: THREE.InstancedMesh | null = null;
  if (busShelters.length > 0) {
    // Open multi-part MTC Bus Shelter (4 slim posts + overhanging canopy roof + back wall + bench)
    // Replaces the solid opaque box that blocked the street chase camera!
    const parts: Array<[number, number, number, number, number, number]> = [
      // Canopy roof slab
      [0, 2.82 * wuPerM, 0, 6.4 * wuPerM, 0.22 * wuPerM, 2.2 * wuPerM],
      // Thin back shelter wall
      [0, 1.48 * wuPerM, -0.96 * wuPerM, 6.0 * wuPerM, 2.5 * wuPerM, 0.14 * wuPerM],
      // Low seating bench
      [0, 0.56 * wuPerM, -0.42 * wuPerM, 4.8 * wuPerM, 0.14 * wuPerM, 0.58 * wuPerM],
      // 4 slim steel corner pillars
      [-2.9 * wuPerM, 1.4 * wuPerM, -0.92 * wuPerM, 0.16 * wuPerM, 2.8 * wuPerM, 0.16 * wuPerM],
      [2.9 * wuPerM, 1.4 * wuPerM, -0.92 * wuPerM, 0.16 * wuPerM, 2.8 * wuPerM, 0.16 * wuPerM],
      [-2.9 * wuPerM, 1.4 * wuPerM, 0.88 * wuPerM, 0.16 * wuPerM, 2.8 * wuPerM, 0.16 * wuPerM],
      [2.9 * wuPerM, 1.4 * wuPerM, 0.88 * wuPerM, 0.16 * wuPerM, 2.8 * wuPerM, 0.16 * wuPerM],
    ];
    const posArr: number[] = [];
    const nrmArr: number[] = [];
    const uvArr: number[] = [];
    const idxArr: number[] = [];
    for (const [px, py, pz, sw, sh, sd] of parts) {
      const bGeo = new THREE.BoxGeometry(sw, sh, sd);
      bGeo.translate(px, py, pz);
      const baseV = posArr.length / 3;
      const pAttr = bGeo.getAttribute('position');
      const nAttr = bGeo.getAttribute('normal');
      const uAttr = bGeo.getAttribute('uv');
      for (let vi = 0; vi < pAttr.count; vi++) {
        posArr.push(pAttr.getX(vi), pAttr.getY(vi), pAttr.getZ(vi));
        nrmArr.push(nAttr.getX(vi), nAttr.getY(vi), nAttr.getZ(vi));
        uvArr.push(uAttr.getX(vi), uAttr.getY(vi));
      }
      const bIdx = bGeo.getIndex();
      if (bIdx) {
        for (let ii = 0; ii < bIdx.count; ii++) {
          idxArr.push(baseV + bIdx.getX(ii));
        }
      }
      bGeo.dispose();
    }
    const shelterGeo = trackGeo(new THREE.BufferGeometry());
    shelterGeo.setAttribute('position', new THREE.Float32BufferAttribute(posArr, 3));
    shelterGeo.setAttribute('normal', new THREE.Float32BufferAttribute(nrmArr, 3));
    shelterGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
    shelterGeo.setIndex(idxArr);
    const mtcTex = getMtcBusShelterTexture();
    if (mtcTex) trackTex(mtcTex);
    const shelterMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: mtcTex ?? undefined,
        roughness: 0.56,
        metalness: 0.30,
        side: THREE.DoubleSide,
      })
    );
    busShelterInst = new THREE.InstancedMesh(shelterGeo, shelterMat, Math.min(240, busShelters.length));
    busShelterInst.name = 'chennai_mtc_bus_shelters';
    busShelterInst.count = 0;
    busShelterInst.frustumCulled = false;
    rootGroup.add(busShelterInst);
  }
  // Yellow painted roadside bus-stop bay markings paired with every visible MTC bus shelter (1 draw call)
  let busStopBayInst: THREE.InstancedMesh | null = null;
  if (busShelters.length > 0) {
    const bayGeo = trackGeo(new THREE.PlaneGeometry(13.5 * wuPerM, 3.2 * wuPerM));
    bayGeo.rotateX(-Math.PI / 2);
    const bayMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: 0xeab308,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
      })
    );
    busStopBayInst = new THREE.InstancedMesh(bayGeo, bayMat, Math.min(240, busShelters.length));
    busStopBayInst.name = 'chennai_bus_stop_bays';
    busStopBayInst.count = 0;
    busStopBayInst.frustumCulled = false;
    rootGroup.add(busStopBayInst);
  }
  const updateBusSheltersAround = (fx: number, fz: number): void => {
    if (!busShelterInst) return;
    const maxR = 1_500 * wuPerM;
    const maxRSq = maxR * maxR;
    const dObj = new THREE.Object3D();
    let placed = 0;
    for (let i = 0; i < busShelters.length && placed < 240; i++) {
      const s = busShelters[i];
      if ((s.x - fx) ** 2 + (s.z - fz) ** 2 > maxRSq) continue;
      dObj.position.set(s.x, CHENNAI_LAYER_Y.sidewalkSurface, s.z);
      dObj.rotation.set(0, s.yaw, 0);
      dObj.scale.set(1, 1, 1);
      dObj.updateMatrix();
      busShelterInst.setMatrixAt(placed, dObj.matrix);
      if (busStopBayInst) {
        // Offset the painted bay slightly onto the adjacent road lane in front of the shelter (+Z facing)
        const fbx = Math.sin(s.yaw);
        const fbz = Math.cos(s.yaw);
        dObj.position.set(s.x + fbx * (3.6 * wuPerM), CHENNAI_LAYER_Y.arterialRoad + 0.03, s.z + fbz * (3.6 * wuPerM));
        dObj.rotation.set(0, s.yaw, 0);
        dObj.updateMatrix();
        busStopBayInst.setMatrixAt(placed, dObj.matrix);
      }
      placed++;
    }
    busShelterInst.count = placed;
    busShelterInst.instanceMatrix.needsUpdate = true;
    if (busStopBayInst) {
      busStopBayInst.count = placed;
      busStopBayInst.instanceMatrix.needsUpdate = true;
    }
  };
  updateBusSheltersAround(marinaSpawn.x, marinaSpawn.z);

  // Bilingual green highway direction signs at major Chennai junctions (grounded flush at y=0)
  {
    const dirPlacements = buildDirectionSignPlacements(wuPerM);
    const dirTexs = getDirectionSignTextures(CHENNAI_DIRECTION_SIGNS);
    const poleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.48, metalness: 0.72 }));
    const poleGeo = trackGeo(new THREE.CylinderGeometry(0.22 * wuPerM, 0.26 * wuPerM, 5.2 * wuPerM, 6));
    const boardGeo = trackGeo(new THREE.BoxGeometry(5.6 * wuPerM, 2.1 * wuPerM, 0.22 * wuPerM));
    const dirGroup = new THREE.Group();
    dirGroup.name = 'chennai_bilingual_direction_signs';
    for (let i = 0; i < dirPlacements.length; i++) {
      const dp = dirPlacements[i];
      const tex = dirTexs[i];
      if (tex) trackTex(tex);
      const boardMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: tex ?? undefined,
          roughness: 0.46,
          metalness: 0.12,
        })
      );
      const pole = new THREE.Mesh(poleGeo, poleMat);
      pole.position.set(dp.x, 2.6 * wuPerM, dp.z);
      const board = new THREE.Mesh(boardGeo, boardMat);
      board.position.set(dp.x, 5.1 * wuPerM, dp.z);
      board.rotation.y = dp.yaw;
      dirGroup.add(pole, board);
    }
    rootGroup.add(dirGroup);
  }

  // Instanced utility poles along residential lanes (1 draw call, grounded flush at y=0)
  {
    const resPoles = decodedRoads.filter((r) => r.roadClass === 'local' && r.pointCount >= 2);
    const maxPoles = Math.min(240, resPoles.length);
    if (maxPoles > 0) {
      const uPoleGeo = trackGeo(new THREE.CylinderGeometry(0.14 * wuPerM, 0.18 * wuPerM, 7.6 * wuPerM, 6));
      const uPoleMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x52525b, roughness: 0.85, metalness: 0.15 }));
      const uInst = new THREE.InstancedMesh(uPoleGeo, uPoleMat, maxPoles);
      uInst.name = 'chennai_utility_poles';
      const ud = new THREE.Object3D();
      for (let i = 0; i < maxPoles; i++) {
        const rd = resPoles[Math.floor((i * resPoles.length) / maxPoles)];
        const x0 = rd.points[0];
        const z0 = rd.points[1];
        const x1 = rd.points[2];
        const z1 = rd.points[3];
        const len = Math.hypot(x1 - x0, z1 - z0) || 1;
        const nx = -(z1 - z0) / len;
        const nz = (x1 - x0) / len;
        const off = (Math.max(rd.widthMeters * 0.5, 3.5) + 1.1) * wuPerM;
        ud.position.set((x0 + x1) * 0.5 + nx * off, 3.8 * wuPerM, (z0 + z1) * 0.5 + nz * off);
        ud.rotation.set(0, Math.atan2(x1 - x0, z1 - z0), 0);
        ud.scale.set(1, 1, 1);
        ud.updateMatrix();
        uInst.setMatrixAt(i, ud.matrix);
      }
      uInst.instanceMatrix.needsUpdate = true;
      uInst.computeBoundingSphere();
      rootGroup.add(uInst);
    }
  }

  // Informal settlements / TNSCB tenements (public/geo/slums.bin) — dense tin/asbestos/tarpaulin shanties grounded at y=0
  void loadSlumPolygons(baseUrl).then((slums) => {
    if (slums.length === 0) return;
    const allHuts: SlumHutSpec[] = [];
    const slumGroundMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x5c4734,
        roughness: 0.98,
        metalness: 0.0,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -1,
      })
    );
    const slumGroup = new THREE.Group();
    slumGroup.name = 'chennai_informal_settlements';

    for (let si = 0; si < slums.length; si++) {
      const sl = slums[si];
      const w = sl.maxX - sl.minX;
      const d = sl.maxZ - sl.minZ;
      const mudPad = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(w, d)), slumGroundMat);
      mudPad.rotation.x = -Math.PI / 2;
      mudPad.position.set(sl.centroidX, CHENNAI_LAYER_Y.slumMudPad, sl.centroidZ);
      slumGroup.add(mudPad);

      const huts = generateSlumClusterHuts(sl, wuPerM, 140);
      for (let hi = 0; hi < huts.length; hi++) {
        allHuts.push(huts[hi]);
      }
    }

    if (allHuts.length > 0) {
      const wallGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
      const roofGeo = trackGeo(new THREE.BoxGeometry(1.08, 0.18 * wuPerM, 1.08));
      const wallMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.94, metalness: 0.02 }));
      const roofMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.52, metalness: 0.42 }));
      const wallInst = new THREE.InstancedMesh(wallGeo, wallMat, allHuts.length);
      const roofInst = new THREE.InstancedMesh(roofGeo, roofMat, allHuts.length);
      const hd = new THREE.Object3D();
      const hc = new THREE.Color();
      for (let i = 0; i < allHuts.length; i++) {
        const h = allHuts[i];
        const ww = h.widthM * wuPerM;
        const dd = h.depthM * wuPerM;
        const hh = h.heightM * wuPerM;
        hd.position.set(h.x, hh * 0.5, h.z);
        hd.rotation.set(0, h.yawRad, 0);
        hd.scale.set(ww, hh, dd);
        hd.updateMatrix();
        wallInst.setMatrixAt(i, hd.matrix);
        hc.setHex(h.wallColorHex);
        wallInst.setColorAt(i, hc);

        hd.position.set(h.x, hh + 0.09 * wuPerM, h.z);
        hd.scale.set(ww, 1, dd);
        hd.updateMatrix();
        roofInst.setMatrixAt(i, hd.matrix);
        hc.setHex(h.roofColorHex);
        roofInst.setColorAt(i, hc);
      }
      wallInst.instanceMatrix.needsUpdate = true;
      if (wallInst.instanceColor) wallInst.instanceColor.needsUpdate = true;
      wallInst.computeBoundingSphere();
      roofInst.instanceMatrix.needsUpdate = true;
      if (roofInst.instanceColor) roofInst.instanceColor.needsUpdate = true;
      roofInst.computeBoundingSphere();
      slumGroup.add(wallInst, roofInst);
    }
    rootGroup.add(slumGroup);
  });

  // 7. Composite 2-part instanced Chennai vegetation (trunk + canopy; stand-in for missing foliage GLBs)
  const vegPlan = buildChennaiVegetationPlan({
    water: decodedWater,
    landuse: decodedLanduse,
    roads: decodedRoads,
    wuPerMeter: wuPerM,
    maxTreesPerSpecies: 420,
  });
  if (vegPlan.totalCount > 0) {
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const palmGeos = buildCoconutPalmGeos(trackGeo);
    const banyanGeos = buildBroadleafTreeGeos(trackGeo, 12.5, 25);
    const gulmoharGeos = buildBroadleafTreeGeos(trackGeo, 10.0, 20);
    const neemGeos = buildBroadleafTreeGeos(trackGeo, 9.5, 19);
    const palmBarkTex = trackTex(createTreeBarkTexture(true));
    const treeBarkTex = trackTex(createTreeBarkTexture(false));
    const palmFrondTex = trackTex(createPalmFrondTexture());
    const leafClusterTex = trackTex(createLeafClusterTexture(false));
    const floweringLeafTex = trackTex(createLeafClusterTexture(true));
    const palmTrunkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: palmBarkTex ?? undefined,
        roughness: 0.94,
        metalness: 0.0,
      })
    );
    const trunkMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: treeBarkTex ?? undefined,
        roughness: 0.94,
        metalness: 0.0,
      })
    );
    const speciesSpecs: Array<{
      list: typeof vegPlan.coconut_palm;
      trunkGeo: THREE.BufferGeometry;
      canopyGeo: THREE.BufferGeometry;
      trunkMat: THREE.Material;
      canopyTex: THREE.CanvasTexture | null;
      doubleSide?: boolean;
    }> = [
      {
        list: vegPlan.coconut_palm,
        trunkGeo: palmGeos.trunkGeo,
        canopyGeo: palmGeos.crownGeo,
        trunkMat: palmTrunkMat,
        canopyTex: palmFrondTex,
        doubleSide: true,
      },
      {
        list: vegPlan.banyan,
        ...banyanGeos,
        trunkMat,
        canopyTex: leafClusterTex,
        doubleSide: true,
      },
      {
        list: vegPlan.gulmohar,
        ...gulmoharGeos,
        trunkMat,
        canopyTex: floweringLeafTex,
        doubleSide: true,
      },
      {
        list: vegPlan.neem,
        ...neemGeos,
        trunkMat,
        canopyTex: leafClusterTex,
        doubleSide: true,
      },
    ];
    for (const sp of speciesSpecs) {
      if (sp.list.length === 0) continue;
      const canopyMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: sp.canopyTex ?? undefined,
          alphaTest: sp.canopyTex ? 0.42 : 0.0,
          transparent: false,
          roughness: 0.78,
          metalness: 0.0,
          side: sp.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        })
      );
      const trunkInst = new THREE.InstancedMesh(sp.trunkGeo, sp.trunkMat, sp.list.length);
      const canopyInst = new THREE.InstancedMesh(sp.canopyGeo, canopyMat, sp.list.length);
      for (let i = 0; i < sp.list.length; i++) {
        const t = sp.list[i];
        const distMarina = Math.hypot(t.x - marinaSpawn.x, t.z - marinaSpawn.z);
        // Keep oversized broadleaf trunks out of the Marina Promenade road sightline
        const scale =
          sp.canopyTex !== palmFrondTex && distMarina < 140 ? t.scale * 0.68 : t.scale;
        const offsetOut =
          sp.canopyTex !== palmFrondTex && distMarina < 95 ? 110 : 0;
        const gy = CHENNAI_LAYER_Y.treeRootY;
        dummy.position.set(t.x + offsetOut, gy, t.z);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.set(scale, scale, scale);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(i, dummy.matrix);
        canopyInst.setMatrixAt(i, dummy.matrix);
        col.setHex(sp.canopyTex === floweringLeafTex ? 0xffffff : t.tintHex);
        canopyInst.setColorAt(i, col);
      }
      trunkInst.instanceMatrix.needsUpdate = true;
      trunkInst.computeBoundingSphere();
      canopyInst.instanceMatrix.needsUpdate = true;
      if (canopyInst.instanceColor) canopyInst.instanceColor.needsUpdate = true;
      canopyInst.computeBoundingSphere();
      rootGroup.add(trunkInst, canopyInst);
    }
  }

  const floatingOrigin = createFloatingOriginState();
  const quadtree = new WorldQuadtree(
    Number.isFinite(minX) ? minX : -30_000,
    Number.isFinite(minZ) ? minZ : -30_000,
    Number.isFinite(maxX) ? maxX : 30_000,
    Number.isFinite(maxZ) ? maxZ : 30_000,
    wuPerM
  );
  const qtPlan: QuadtreeStreamingPlan = {
    tier0: [],
    tier1: [],
    tier2: [],
    tier3: [],
  };
  let macroMode = false;
  let lastFocusX = Number.NaN;
  let lastFocusZ = Number.NaN;
  const agentDummy = new THREE.Object3D();
  rootGroup.visible = false;

  scene.add(rootGroup);

  const setMacroMode = (enabled: boolean): void => {
    macroMode = enabled;
    rootGroup.visible = enabled;
  };

  const setPeriod = (period: ChennaiPeriod): void => {
    activePeriod = period;
    const isModern = period === '2026';
    modernTowersGroup.visible = isModern;
    metro2026Group.visible = isModern;
    corridors2026Group.visible = isModern;
    licBuildingGroup.visible = true; // 1959 heritage cap — always present
    for (let i = 0; i < mrtsObjects.length; i++) {
      mrtsObjects[i].visible = isModern;
    }
    for (let i = 0; i < railGroups.length; i++) {
      if (railGroups[i].isMrts) {
        railGroups[i].group.visible = isModern;
      }
    }
    for (let i = 0; i < liveTrains.length; i++) {
      if (liveTrains[i].isMrts) {
        liveTrains[i].mesh.visible = isModern;
      }
    }
    // Live-rescale TNCDBR-clamped OSM building heights between 1987 & 2026
    const bDummy = new THREE.Object3D();
    for (let bi = 0; bi < eraBuildingBatches.length; bi++) {
      const batch = eraBuildingBatches[bi];
      let dirty = false;
      for (let i = 0; i < batch.items.length; i++) {
        const b = batch.items[i];
        if (Math.abs(b.heightWu2026 - b.heightWu1987) < 0.05) continue;
        const h = isModern ? b.heightWu2026 : b.heightWu1987;
        const sunkH = h + 1.8;
        bDummy.position.set(b.cx, sunkH * 0.5 - 1.8, b.cz);
        bDummy.scale.set(b.w, sunkH, b.d);
        bDummy.rotation.set(0, b.yawRad, 0);
        bDummy.updateMatrix();
        batch.inst.setMatrixAt(i, bDummy.matrix);
        dirty = true;
      }
      if (dirty) {
        batch.inst.instanceMatrix.needsUpdate = true;
      }
    }
  };

  const getPeriod = (): ChennaiPeriod => activePeriod;
  setPeriod(DEFAULT_CHENNAI_PERIOD);

  const updateFocus = (focusX: number, focusZ: number): void => {
    if (rebaseFloatingOrigin(floatingOrigin, focusX, focusZ)) {
      rootGroup.position.set(-floatingOrigin.offsetX, 0, -floatingOrigin.offsetZ);
    }
    if (
      !Number.isFinite(lastFocusX) ||
      Math.hypot(focusX - lastFocusX, focusZ - lastFocusZ) >= 180
    ) {
      lastFocusX = focusX;
      lastFocusZ = focusZ;
      quadtree.evaluate(focusX, focusZ, qtPlan);
      // Distance-cull heavy custom GLBs (buildings, props, yards, distant trains) for smooth 60 FPS driving
      const children = customModelsGroup.children;
      for (let i = 0; i < children.length; i++) {
        const ch = children[i];
        const cullDist = typeof ch.userData.cullDist === 'number' ? ch.userData.cullDist : 2800;
        const d = Math.hypot(ch.position.x - focusX, ch.position.z - focusZ);
        ch.visible = d <= cullDist;
      }
      updateBusSheltersAround(focusX, focusZ);
    }
    if (shouldRebuildStreetDetail(lastSignboardFocusX, lastSignboardFocusZ, focusX, focusZ, wuPerM)) {
      lastSignboardFocusX = focusX;
      lastSignboardFocusZ = focusZ;
      rebuildSignboardsAround(focusX, focusZ);
    }
    if (!macroMode) return;
    for (let i = 0; i < railGroups.length; i++) {
      const rg = railGroups[i];
      if (rg.isMrts && activePeriod === '1987') {
        rg.group.visible = false;
        continue;
      }
      const distM = distToAabb2D(focusX, focusZ, rg.minX, rg.minZ, rg.maxX, rg.maxZ) / wuPerM;
      const tier = evaluateRailLodTier(distM);
      rg.group.visible = tier <= 2;
      rg.group.scale.y = tier === 0 ? 1.0 : tier === 1 ? 0.8 : 0.45;
    }
  };

  const updateAnimation = (
    worldTime: number,
    nightLightStrength: number,
    skyColorHex?: number,
    sunDir?: { x: number; y: number; z: number }
  ): void => {
    if (!macroMode) return;
    const clampedNight = Math.max(0, Math.min(1, nightLightStrength));
    oceanShaderMat.uniforms.uTime.value = worldTime;
    oceanShaderMat.uniforms.uNightBlend.value = clampedNight;
    riverShaderMat.uniforms.uTime.value = worldTime;
    riverShaderMat.uniforms.uNightBlend.value = clampedNight;
    lakeShaderMat.uniforms.uTime.value = worldTime;
    lakeShaderMat.uniforms.uNightBlend.value = clampedNight;
    if (skyColorHex !== undefined) {
      oceanShaderMat.uniforms.uSkyColor.value.setHex(skyColorHex);
      riverShaderMat.uniforms.uSkyColor.value.setHex(skyColorHex);
      lakeShaderMat.uniforms.uSkyColor.value.setHex(skyColorHex);
    }
    if (sunDir) {
      oceanShaderMat.uniforms.uSunDir.value.set(sunDir.x, Math.max(0.05, sunDir.y), sunDir.z).normalize();
      riverShaderMat.uniforms.uSunDir.value.set(sunDir.x, Math.max(0.05, sunDir.y), sunDir.z).normalize();
      lakeShaderMat.uniforms.uSunDir.value.set(sunDir.x, Math.max(0.05, sunDir.y), sunDir.z).normalize();
    }

    for (let i = 0; i < bldMats.length; i++) {
      bldMats[i].emissiveIntensity = 0.04 + clampedNight * 0.34;
    }
    for (let i = 0; i < customGlbEmissiveMats.length; i++) {
      customGlbEmissiveMats[i].emissiveIntensity = 0.08 + clampedNight * 0.58;
    }
    const lampGlow = 0.18 + clampedNight * 0.56;
    if (streetLampInst) {
      const m = streetLampInst.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = lampGlow;
    }
    for (let i = 0; i < marinaBulbMaterials.length; i++) {
      marinaBulbMaterials[i].emissiveIntensity = lampGlow;
    }
    for (let i = 0; i < marinaLampPoolMaterials.length; i++) {
      marinaLampPoolMaterials[i].opacity = 0.06 + clampedNight * 0.18;
    }
    for (let i = 0; i < marinaPointLights.length; i++) {
      marinaPointLights[i].intensity = clampedNight > 0.1 ? 6 + clampedNight * 7 : 0;
    }
    if (signalInst) {
      const m = signalInst.material as THREE.MeshStandardMaterial;
      m.emissive.setHex(Math.floor(worldTime * 0.5) % 2 === 0 ? 0x22c55e : 0xf59e0b);
    }
    for (let i = 0; i < beaconMeshes.length; i++) {
      beaconMeshes[i].rotation.y = worldTime * 1.4;
    }
    infraAnim.update(worldTime, clampedNight);
    districtWorld.anim.update(worldTime);
    if (trafficBodyInst && trafficCabinInst && trafficHeadlightInst && trafficTaillightInst && trafficWheelInst) {
      const hlMat = trafficHeadlightInst.material as THREE.MeshStandardMaterial;
      hlMat.emissiveIntensity = 0.18 + clampedNight * 0.78;
      const tlMat = trafficTaillightInst.material as THREE.MeshStandardMaterial;
      tlMat.emissiveIntensity = 0.22 + clampedNight * 0.72;

      for (let i = 0; i < trafficAgents.length; i++) {
        const a = trafficAgents[i];
        const segCount = a.pointCount - 1;
        if (segCount < 1) continue;
        const p0x = a.points[a.segIdx * 2];
        const p0z = a.points[a.segIdx * 2 + 1];
        const p1x = a.points[(a.segIdx + 1) * 2];
        const p1z = a.points[(a.segIdx + 1) * 2 + 1];
        const dx = p1x - p0x;
        const dz = p1z - p0z;
        const segLen = Math.max(1, Math.hypot(dx, dz));
        const prog = (((a.t + (worldTime * a.speedWuPerSec) / segLen) % 1) + 1) % 1;
        const u = a.dir === 1 ? prog : 1 - prog;
        const nx = -dz / segLen;
        const nz = dx / segLen;
        const x = p0x + dx * u + nx * a.laneOffsetWu;
        const z = p0z + dz * u + nz * a.laneOffsetWu;
        liveTrafficPositions[i * 3] = x;
        liveTrafficPositions[i * 3 + 1] = z;
        liveTrafficPositions[i * 3 + 2] = a.scaleZ > 1.5 ? 7.5 : a.scaleZ < 0.75 ? 3.2 : 4.8;
        const yaw = Math.atan2(dx, dz) + (a.dir === 1 ? 0 : Math.PI);
        const fx = Math.sin(yaw);
        const fz = Math.cos(yaw);

        // Lower chassis body
        agentDummy.position.set(x, a.roadY + 1.55 * a.scaleY, z);
        agentDummy.rotation.set(0, yaw, 0);
        agentDummy.scale.set(a.scaleX, a.scaleY, a.scaleZ);
        agentDummy.updateMatrix();
        trafficBodyInst.setMatrixAt(i, agentDummy.matrix);

        // Upper cabin / greenhouse
        agentDummy.position.set(x - fx * 0.4 * a.scaleZ, a.roadY + 3.05 * a.scaleY, z - fz * 0.4 * a.scaleZ);
        agentDummy.scale.set(a.scaleX, a.scaleY, a.scaleZ * (a.scaleZ > 1.5 ? 1.05 : 1.0));
        agentDummy.updateMatrix();
        trafficCabinInst.setMatrixAt(i, agentDummy.matrix);

        // Headlights (front)
        agentDummy.position.set(x + fx * 5.7 * a.scaleZ, a.roadY + 1.5 * a.scaleY, z + fz * 5.7 * a.scaleZ);
        agentDummy.scale.set(a.scaleX, 1, 1);
        agentDummy.updateMatrix();
        trafficHeadlightInst.setMatrixAt(i, agentDummy.matrix);

        // Taillights (rear)
        agentDummy.position.set(x - fx * 5.7 * a.scaleZ, a.roadY + 1.5 * a.scaleY, z - fz * 5.7 * a.scaleZ);
        agentDummy.scale.set(a.scaleX, 1, 1);
        agentDummy.updateMatrix();
        trafficTaillightInst.setMatrixAt(i, agentDummy.matrix);

        // Front & rear axle wheel pairs
        agentDummy.position.set(x + fx * 3.2 * a.scaleZ, a.roadY + 0.65, z + fz * 3.2 * a.scaleZ);
        agentDummy.scale.set(a.scaleX, 1, 1);
        agentDummy.updateMatrix();
        trafficWheelInst.setMatrixAt(i * 2, agentDummy.matrix);

        agentDummy.position.set(x - fx * 3.2 * a.scaleZ, a.roadY + 0.65, z - fz * 3.2 * a.scaleZ);
        agentDummy.scale.set(a.scaleX, 1, 1);
        agentDummy.updateMatrix();
        trafficWheelInst.setMatrixAt(i * 2 + 1, agentDummy.matrix);
      }
      trafficBodyInst.instanceMatrix.needsUpdate = true;
      trafficCabinInst.instanceMatrix.needsUpdate = true;
      trafficHeadlightInst.instanceMatrix.needsUpdate = true;
      trafficTaillightInst.instanceMatrix.needsUpdate = true;
      trafficWheelInst.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < liveTrains.length; i++) {
      const tr = liveTrains[i];
      if (!tr.mesh.visible) continue;
      const segCount = tr.pointCount - 1;
      if (segCount < 1) continue;
      // Constant physical arc-length speed so trains glide smoothly across both short & long tracks
      const distNorm = (((tr.phaseOffset + (worldTime * tr.speedWuPerSec) / tr.totalLen) % 1) + 1) % 1;
      const targetDist = (tr.dir === 1 ? distNorm : 1 - distNorm) * tr.totalLen;
      const samplePosOnTrack = (dist: number): [number, number] => {
        const clamped = Math.max(0, Math.min(tr.totalLen, dist));
        let si = 0;
        while (si < segCount - 1 && tr.cumDist[si + 1] < clamped) si++;
        const d0 = tr.cumDist[si];
        const d1 = tr.cumDist[si + 1];
        const lt = d1 > d0 + 0.001 ? (clamped - d0) / (d1 - d0) : 0;
        return [
          tr.points[si * 2] + (tr.points[(si + 1) * 2] - tr.points[si * 2]) * lt,
          tr.points[si * 2 + 1] + (tr.points[(si + 1) * 2 + 1] - tr.points[si * 2 + 1]) * lt,
        ];
      };
      const [cx, cz] = samplePosOnTrack(targetDist);
      const ahead = tr.dir === 1 ? targetDist + 16 : targetDist - 16;
      const behind = tr.dir === 1 ? targetDist - 16 : targetDist + 16;
      const [ax, az] = samplePosOnTrack(ahead);
      const [bx, bz] = samplePosOnTrack(behind);
      tr.mesh.position.set(cx, tr.elevY, cz);
      const tx = ax - bx;
      const tz = az - bz;
      if (tx * tx + tz * tz > 0.001) {
        tr.mesh.rotation.y = Math.atan2(tx, tz);
      }
    }
    // Live moving 3D GLB Chennai buses (SETC / MTC) cruising real corridors with LHT lanes & stops
    for (let i = 0; i < liveBuses.length; i++) {
      const b = liveBuses[i];
      const pose = sampleBusPoseAtTime(b.agent, worldTime);
      b.mesh.position.set(pose.x, pose.y, pose.z);
      b.mesh.rotation.y = pose.yaw;
    }
  };

  const onAssetLoaded = (assetId: string): void => {
    populateCustomAssets(assetId);
  };

  const gccGapStats = computeGccRoadGapStats(roadCount);

  const getTelemetry = (): ChennaiMacroTelemetry => ({
    macroMode,
    period: activePeriod,
    metroLineCount: activePeriod === '2026' ? CHENNAI_METRO_LINES.length : 0,
    gccMissingInteriorStreets: gccGapStats.missingInteriorStreets,
    rebaseCount: floatingOrigin.rebaseCount,
    offsetX: floatingOrigin.offsetX,
    offsetZ: floatingOrigin.offsetZ,
    tier0: qtPlan.tier0.length,
    tier1: qtPlan.tier1.length,
    tier2: qtPlan.tier2.length,
    tier3: qtPlan.tier3.length,
    roadCount,
    buildingCount,
    stationCount,
    landmarkCount: landmarks.length,
    waterPolyCount,
    parkCount,
    treeCount: vegPlan.totalCount,
    crosswalkCount,
    missingModelSlots: MISSING_CHENNAI_MODEL_SLOTS.length,
    customGlbCount,
  });

  const dispose = (): void => {
    scene.remove(rootGroup);
    atlases.dispose();
    palette.dispose();
    for (const g of trackedGeos) g.dispose();
    for (const m of trackedMats) m.dispose();
    for (const t of trackedTextures) t.dispose();
  };

  const roadGridRef = ((rootGroup.userData as Record<string, unknown>).__roadGrid as
    | Map<string, RoadSegmentRecord[]>
    | undefined) ?? new Map<string, RoadSegmentRecord[]>();

  const closestPointOnSeg = (
    px: number,
    pz: number,
    seg: RoadSegmentRecord
  ): { x: number; z: number; distSq: number } => {
    const dx = seg.x1 - seg.x0;
    const dz = seg.z1 - seg.z0;
    const lenSq = dx * dx + dz * dz;
    const t = lenSq > 0.0001 ? Math.max(0, Math.min(1, ((px - seg.x0) * dx + (pz - seg.z0) * dz) / lenSq)) : 0;
    const cx = seg.x0 + dx * t;
    const cz = seg.z0 + dz * t;
    const ex = px - cx;
    const ez = pz - cz;
    return { x: cx, z: cz, distSq: ex * ex + ez * ez };
  };

  const getSurfaceInfo = (x: number, z: number): ChennaiSurfaceInfo => {
    const gx = Math.floor(x / 250);
    const gz = Math.floor(z / 250);
    let bestY = -Infinity;
    let bestClass: 'arterial' | 'collector' | 'local' | null = null;
    let bestName = '';
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = roadGridRef.get(`${gx + ox},${gz + oz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const seg = list[i];
          const cp = closestPointOnSeg(x, z, seg);
          if (cp.distSq <= seg.halfWidth * seg.halfWidth && seg.y > bestY) {
            bestY = seg.y;
            bestClass = seg.roadClass;
            bestName = seg.name;
          }
        }
      }
    }
    if (bestClass !== null) {
      return { y: bestY, onRoad: true, roadClass: bestClass, roadName: bestName };
    }
    return { y: sampleChennaiGroundY(x, z, wuPerM), onRoad: false, roadClass: null, roadName: '' };
  };

  const findNearestRoadPoint = (
    x: number,
    z: number,
    maxSearchDist = 1400,
    preferClass?: 'arterial' | 'collector' | 'local'
  ): ChennaiRoadSpawnSlot => {
    const cellR = Math.min(6, Math.ceil(maxSearchDist / 250));
    const gx0 = Math.floor(x / 250);
    const gz0 = Math.floor(z / 250);
    let bestDistSq = maxSearchDist * maxSearchDist;
    let bestPrefDistSq = maxSearchDist * maxSearchDist;
    let best: ChennaiRoadSpawnSlot | null = null;
    let bestPref: ChennaiRoadSpawnSlot | null = null;
    for (let r = 0; r <= cellR; r++) {
      for (let ox = -r; ox <= r; ox++) {
        for (let oz = -r; oz <= r; oz++) {
          if (Math.abs(ox) !== r && Math.abs(oz) !== r) continue;
          const list = roadGridRef.get(`${gx0 + ox},${gz0 + oz}`);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const seg = list[i];
            const cp = closestPointOnSeg(x, z, seg);
            if (preferClass && seg.roadClass === preferClass && cp.distSq < bestPrefDistSq) {
              bestPrefDistSq = cp.distSq;
              bestPref = {
                x: cp.x,
                z: cp.z,
                y: seg.y,
                yaw: Math.atan2(seg.x1 - seg.x0, seg.z1 - seg.z0),
                roadName: seg.name,
                roadClass: seg.roadClass,
              };
            }
            if (cp.distSq < bestDistSq) {
              bestDistSq = cp.distSq;
              best = {
                x: cp.x,
                z: cp.z,
                y: seg.y,
                yaw: Math.atan2(seg.x1 - seg.x0, seg.z1 - seg.z0),
                roadName: seg.name,
                roadClass: seg.roadClass,
              };
            }
          }
        }
      }
      if (bestPref && bestPrefDistSq < 300 * 300) break;
      if (!preferClass && best && bestDistSq < 180 * 180) break;
    }
    return (
      bestPref ??
      best ?? {
        x,
        z,
        y: CHENNAI_LAYER_Y.arterialRoad,
        yaw: 0,
        roadName: 'Chennai Road',
        roadClass: 'arterial',
      }
    );
  };

  const getRoadSpawnSlots = (
    centerX: number,
    centerZ: number,
    count: number,
    maxDist = 520
  ): ChennaiRoadSpawnSlot[] => {
    const out: ChennaiRoadSpawnSlot[] = [];
    const cellR = Math.max(1, Math.min(4, Math.ceil(maxDist / 250)));
    const gx0 = Math.floor(centerX / 250);
    const gz0 = Math.floor(centerZ / 250);
    const candidates: ChennaiRoadSpawnSlot[] = [];
    for (let ox = -cellR; ox <= cellR; ox++) {
      for (let oz = -cellR; oz <= cellR; oz++) {
        const list = roadGridRef.get(`${gx0 + ox},${gz0 + oz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const seg = list[i];
          const mx = (seg.x0 + seg.x1) * 0.5;
          const mz = (seg.z0 + seg.z1) * 0.5;
          const d = Math.hypot(mx - centerX, mz - centerZ);
          if (d < 16 || d > maxDist) continue;
          const len = Math.hypot(seg.x1 - seg.x0, seg.z1 - seg.z0) || 1;
          const nx = -(seg.z1 - seg.z0) / len;
          const nz = (seg.x1 - seg.x0) / len;
          const side = (candidates.length % 2 === 0 ? 1 : -1) * Math.min(seg.halfWidth * 0.48, 6.2);
          candidates.push({
            x: mx + nx * side,
            z: mz + nz * side,
            y: seg.y,
            yaw: Math.atan2(seg.x1 - seg.x0, seg.z1 - seg.z0) + (side < 0 ? Math.PI : 0),
            roadName: seg.name,
            roadClass: seg.roadClass,
          });
        }
      }
    }
    const used: ChennaiRoadSpawnSlot[] = [];
    const stride = Math.max(1, Math.floor(candidates.length / Math.max(1, count * 2)));
    for (let i = 0; i < candidates.length && out.length < count; i += stride) {
      const c = candidates[i];
      if (used.some((u) => Math.hypot(u.x - c.x, u.z - c.z) < 28)) continue;
      used.push(c);
      out.push(c);
    }
    return out;
  };

  const resolveBuildingCollision = (
    x: number,
    z: number,
    radius: number
  ): { x: number; z: number; collided: boolean } => {
    let rx = x;
    let rz = z;
    let collided = false;
    const gx = Math.floor(x / BLD_CELL);
    const gz = Math.floor(z / BLD_CELL);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = buildingGrid.get(`${gx + ox},${gz + oz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          const clampedX = Math.max(b.minX, Math.min(b.maxX, rx));
          const clampedZ = Math.max(b.minZ, Math.min(b.maxZ, rz));
          const dx = rx - clampedX;
          const dz = rz - clampedZ;
          const distSq = dx * dx + dz * dz;
          if (distSq < radius * radius) {
            collided = true;
            if (distSq > 0.0001) {
              const dist = Math.sqrt(distSq);
              const push = radius - dist;
              rx += (dx / dist) * push;
              rz += (dz / dist) * push;
            } else {
              const toLeft = rx - b.minX;
              const toRight = b.maxX - rx;
              const toTop = rz - b.minZ;
              const toBottom = b.maxZ - rz;
              const m = Math.min(toLeft, toRight, toTop, toBottom);
              if (m === toLeft) rx = b.minX - radius;
              else if (m === toRight) rx = b.maxX + radius;
              else if (m === toTop) rz = b.minZ - radius;
              else rz = b.maxZ + radius;
            }
          }
        }
      }
    }
    return { x: rx, z: rz, collided };
  };

  const resolveTrafficCollision = (
    x: number,
    z: number,
    radius: number
  ): { x: number; z: number; collided: boolean } => {
    let rx = x;
    let rz = z;
    let collided = false;
    const count = trafficAgents.length;
    for (let i = 0; i < count; i++) {
      const tx = liveTrafficPositions[i * 3];
      const tz = liveTrafficPositions[i * 3 + 1];
      const tr = liveTrafficPositions[i * 3 + 2];
      if (tr <= 0) continue;
      const dx = rx - tx;
      const dz = rz - tz;
      const minD = radius + tr;
      const dSq = dx * dx + dz * dz;
      if (dSq < minD * minD) {
        collided = true;
        const d = Math.sqrt(Math.max(0.001, dSq));
        const push = minD - d;
        rx += (dx / d) * push;
        rz += (dz / d) * push;
      }
    }
    return { x: rx, z: rz, collided };
  };

  return {
    rootGroup,
    floatingOrigin,
    quadtree,
    meta,
    setMacroMode,
    setPeriod,
    getPeriod,
    onAssetLoaded,
    getTelemetry,
    updateFocus,
    updateAnimation,
    getSurfaceInfo,
    findNearestRoadPoint,
    getRoadSpawnSlots,
    resolveBuildingCollision,
    resolveTrafficCollision,
    dispose,
  };
}
