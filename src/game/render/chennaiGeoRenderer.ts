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
import { WorldQuadtree, type QuadtreeStreamingPlan } from '../world/quadtreeStreaming';
import { TrafficGraph } from '../systems/trafficGraph';
import { getMacroGroundHeight, getMacroTerrainMaterial } from '../world/terrainHeight';
import {
  createFloatingOriginState,
  type FloatingOriginState,
  rebaseFloatingOrigin,
} from '../world/worldCoords';
import { createMacroTextureAtlases, type FacadeAtlasKind } from './facadeAtlas';
import { createMacroMaterialPalette } from './macroMaterials';
import { buildMacroWaterMaterial } from './waterMonsoon';
import type { ModelRegistry } from './modelRegistry';
import {
  CHENNAI_BUILDING_GLB_POOL,
  CHENNAI_LANDMARK_GLB_MAP,
  MAJOR_STATION_HUB_KEYWORDS,
  MISSING_CHENNAI_MODEL_SLOTS,
  buildBroadleafTreeGeos,
  buildCoconutPalmGeos,
  buildItGlassTowerFallback,
  buildMarinaLighthouseFallback,
  buildRiverBridgeParts,
  buildStationCanopyParts,
  buildStreetLampGeometrySet,
  buildTempleTankFallback,
  buildTrafficSignalGeos,
  deterministicSeed,
  instantiateGroundedGlbDetailed,
} from './chennaiCustomModels';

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
  onAssetLoaded: (assetId: string) => void;
  getTelemetry: () => ChennaiMacroTelemetry;
  updateFocus: (focusX: number, focusZ: number) => void;
  updateAnimation: (worldTime: number, nightLightStrength: number) => void;
  getSurfaceInfo: (x: number, z: number) => ChennaiSurfaceInfo;
  findNearestRoadPoint: (x: number, z: number, maxSearchDist?: number) => ChennaiRoadSpawnSlot;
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

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.push(m);
    return m;
  };

  // Offline procedural atlases & shared PBR material palette
  const atlases = createMacroTextureAtlases(4);
  const palette = createMacroMaterialPalette();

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
      // Blend beach sand, inland grass, and urban concrete subtle tint
      const r = splat.sand * 0.8 + splat.grass * 0.25 + splat.concrete * 0.34 + splat.waterBed * 0.08;
      const g = splat.sand * 0.71 + splat.grass * 0.44 + splat.concrete * 0.36 + splat.waterBed * 0.22;
      const b = splat.sand * 0.52 + splat.grass * 0.27 + splat.concrete * 0.36 + splat.waterBed * 0.32;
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
    landMesh.position.y = -1.2;
    rootGroup.add(landMesh);
  }

  // Bay of Bengal ocean plane using animated GLSL shader
  const seaGeo = trackGeo(new THREE.PlaneGeometry(180_000, 180_000, 32, 32));
  seaGeo.rotateX(-Math.PI / 2);
  const seaMesh = new THREE.Mesh(seaGeo, oceanShaderMat);
  seaMesh.position.set(22_000, -3.2, 0);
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
      { list: polygons.filter((p) => p.kind === 'residential'), color: 0x5c5046, y: -0.75, rough: 0.95 },
      { list: polygons.filter((p) => p.kind === 'commercial' || p.kind === 'retail'), color: 0x3e4c5e, y: -0.6, rough: 0.84 },
      { list: polygons.filter((p) => p.kind === 'industrial'), color: 0x55524b, y: -0.55, rough: 0.92 },
      {
        list: polygons.filter(
          (p) =>
            p.kind === 'park' ||
            p.kind === 'forest' ||
            p.kind === 'grass' ||
            p.kind === 'recreation_ground'
        ),
        color: 0x2f6b41,
        y: -0.32,
        rough: 0.94,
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
    const waterPolyGeo = buildBatchedFlatPolygons(waterPolys, 0.72);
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
      const rGeo = trackGeo(buildSweptPolylineRibbon(riverLines, 0.92, true));
      rootGroup.add(new THREE.Mesh(rGeo, riverShaderMat));
    }
    const coastRaw = decodedWater.filter((w) => w.kind === 'coastline');
    if (coastRaw.length > 0) {
      const sandGeo = trackGeo(
        buildSweptPolylineRibbon(
          coastRaw.map((w) => ({ points: w.points, pointCount: w.pointCount, halfWidthWu: 98 * wuPerM })),
          0.18
        )
      );
      rootGroup.add(new THREE.Mesh(sandGeo, palette.sand_beach));

      const cGeo = trackGeo(
        buildSweptPolylineRibbon(
          coastRaw.map((w) => ({ points: w.points, pointCount: w.pointCount, halfWidthWu: 11 * wuPerM })),
          1.28
        )
      );
      const cMat = trackMat(
        new THREE.MeshBasicMaterial({ color: 0x9ce6ff, transparent: true, opacity: 0.78, side: THREE.DoubleSide })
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

    // Arterial sidewalk apron beneath asphalt
    if (byClass.arterial.length > 0) {
      const sidewalkGeo = trackGeo(
        buildSweptPolylineRibbon(
          byClass.arterial.map((r) => ({
            points: r.points,
            pointCount: r.pointCount,
            halfWidthWu: (Math.max(r.widthMeters * 0.58, 13) + 3.2) * wuPerM,
          })),
          2.65
        )
      );
      rootGroup.add(new THREE.Mesh(sidewalkGeo, palette.concrete_sidewalk));

      // Center median hedge ribbon on wider arterials
      const medianGeo = trackGeo(
        buildSweptPolylineRibbon(
          byClass.arterial
            .filter((r) => r.widthMeters >= 14)
            .map((r) => ({
              points: r.points,
              pointCount: r.pointCount,
              halfWidthWu: 1.2 * wuPerM,
            })),
          3.42,
          true
        )
      );
      const medMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: atlases.medianHedge ?? undefined,
          roughness: 0.9,
          side: THREE.DoubleSide,
        })
      );
      rootGroup.add(new THREE.Mesh(medianGeo, medMat));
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
      })
    );
    const collectorMat = palette.asphalt_dry;
    const localMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x2e343c,
        roughness: 0.92,
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    );

    const configs = [
      { cls: 'arterial' as const, y: 3.1, minHalf: 13, mat: arterialMat, uv: true },
      { cls: 'collector' as const, y: 2.15, minHalf: 8, mat: collectorMat, uv: false },
      { cls: 'local' as const, y: 1.35, minHalf: 4.5, mat: localMat, uv: false },
    ];
    for (const cfg of configs) {
      const list = byClass[cfg.cls];
      if (list.length === 0) continue;
      const geo = trackGeo(
        buildSweptPolylineRibbon(
          list.map((r) => ({
            points: r.points,
            pointCount: r.pointCount,
            halfWidthWu: Math.max(r.widthMeters * 0.58, cfg.minHalf) * wuPerM,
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
        dummy.position.set(node.x, 3.35, node.y);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cwInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(node.x + 17, 2.65, node.y + 17);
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
        const edgeDist = (Math.max(rd.widthMeters * 0.58, 13) + 1.8) * wuPerM;
        const lx = (x0 + x1) * 0.5 + nx * side * edgeDist;
        const lz = (z0 + z1) * 0.5 + nz * side * edgeDist;
        // Rotate overhang arm (+X) inward toward road centerline (-side * nx, -side * nz)
        const armYaw = Math.atan2(side * nz, -side * nx);
        dummy.position.set(lx, 2.65, lz);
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

    // Build spatial road segment grid for exact car/player road snapping & surface height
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
    const classSpecs: Array<{ cls: 'arterial' | 'collector' | 'local'; y: number; minHalf: number }> = [
      { cls: 'arterial', y: 3.1, minHalf: 13 },
      { cls: 'collector', y: 2.15, minHalf: 8 },
      { cls: 'local', y: 1.35, minHalf: 4.5 },
    ];
    for (const spec of classSpecs) {
      for (const rd of byClass[spec.cls]) {
        const hw = Math.max(rd.widthMeters * 0.58, spec.minHalf) * wuPerM;
        for (let i = 0; i < rd.pointCount - 1; i++) {
          addRoadToGrid({
            x0: rd.points[i * 2],
            z0: rd.points[i * 2 + 1],
            x1: rd.points[(i + 1) * 2],
            z1: rd.points[(i + 1) * 2 + 1],
            halfWidth: hw,
            y: spec.y,
            roadClass: spec.cls,
            name: rd.name || spec.cls,
          });
        }
      }
    }
    (rootGroup.userData as Record<string, unknown>).__roadGrid = roadGrid;

    // Populate multi-lane Chennai traffic vehicles (cars, taxis, buses, autos)
    const eligible = byClass.arterial.concat(byClass.collector).filter((r) => r.pointCount >= 3);
    const maxAgents = Math.min(480, eligible.length);
    for (let i = 0; i < maxAgents; i++) {
      const rd = eligible[Math.floor((i * eligible.length) / maxAgents)];
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      const isBus = i % 11 === 0;
      const isAuto = !isBus && i % 5 === 0;
      const isArterial = rd.roadClass === 'arterial';
      trafficAgents.push({
        points: rd.points,
        pointCount: rd.pointCount,
        segIdx: Math.floor(seededRand(i * 5.1) * (rd.pointCount - 1)),
        t: seededRand(i * 9.7),
        speedWuPerSec: (isBus ? 11 : 15 + seededRand(i * 3.3) * 16) * wuPerM * 1.9,
        dir,
        laneOffsetWu: -dir * (isArterial ? 6.5 : 3.6), // Indian Left-Hand Traffic (LHT)
        roadY: isArterial ? 3.1 : 2.15,
        scaleX: isBus ? 1.18 : isAuto ? 0.72 : 1.0,
        scaleY: isBus ? 1.65 : isAuto ? 1.18 : 1.0,
        scaleZ: isBus ? 1.85 : isAuto ? 0.62 : 1.0,
      });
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

  // 4. Railway ribbons + Rail LOD toggle + 128 instanced station canopies
  const railGroups: Array<{
    group: THREE.Group;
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
        minX: Number.isFinite(rMinX) ? rMinX : 0,
        minZ: Number.isFinite(rMinZ) ? rMinZ : 0,
        maxX: Number.isFinite(rMaxX) ? rMaxX : 0,
        maxZ: Number.isFinite(rMaxZ) ? rMaxZ : 0,
      });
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
      rootGroup.add(pierInst, capInst);
    }

    if (stations.length > 0) {
      const parts = buildStationCanopyParts(trackGeo, trackMat);
      const platInst = new THREE.InstancedMesh(parts.platformGeo, parts.platformMat, stations.length);
      const roofInst = new THREE.InstancedMesh(parts.roofGeo, parts.roofMat, stations.length);
      const signInst = new THREE.InstancedMesh(parts.signGeo, parts.signMat, stations.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < stations.length; i++) {
        const st = stations[i];
        const baseY = st.route === 'mrts' ? 14 * wuPerM : 0;
        dummy.position.set(st.x, baseY + 3, st.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        platInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(st.x, baseY + 18, st.z);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        roofInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(st.x, baseY + 22, st.z + 36);
        dummy.updateMatrix();
        signInst.setMatrixAt(i, dummy.matrix);
      }
      platInst.instanceMatrix.needsUpdate = true;
      platInst.computeBoundingSphere();
      roofInst.instanceMatrix.needsUpdate = true;
      roofInst.computeBoundingSphere();
      signInst.instanceMatrix.needsUpdate = true;
      signInst.computeBoundingSphere();
      rootGroup.add(platInst, roofInst, signInst);
    }
  }

  // 4b. Composite concrete river bridges at real OSM crossings over Cooum, Adyar & Buckingham Canal
  const riverCrossings = findRoadRiverCrossings(decodedRoads, decodedWater, wuPerM, 72);
  const placedBridgeGlbs = new Set<number>();
  let bridgeDeckInst: THREE.InstancedMesh | null = null;
  let bridgeParapetInst: THREE.InstancedMesh | null = null;
  let bridgePierInst: THREE.InstancedMesh | null = null;
  if (riverCrossings.length > 0) {
    const bp = buildRiverBridgeParts(trackGeo, trackMat);
    const deckInst = new THREE.InstancedMesh(bp.deckGeo, bp.deckMat, riverCrossings.length);
    const parapetInst = new THREE.InstancedMesh(bp.parapetGeo, bp.parapetMat, riverCrossings.length * 2);
    const pierInst = new THREE.InstancedMesh(bp.pierGeo, bp.pierMat, riverCrossings.length * 2);
    bridgeDeckInst = deckInst;
    bridgeParapetInst = parapetInst;
    bridgePierInst = pierInst;
    const bd = new THREE.Object3D();
    for (let i = 0; i < riverCrossings.length; i++) {
      const c = riverCrossings[i];
      const deckY = (c.roadClass === 'arterial' ? 3.1 : 2.15) - 0.85;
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
        bd.scale.set(16, 1, c.spanWu);
        bd.updateMatrix();
        parapetInst.setMatrixAt(i * 2 + side, bd.matrix);

        bd.position.set(c.x + fx * sgn * (c.spanWu * 0.28), deckY - 6.0, c.z + fz * sgn * (c.spanWu * 0.28));
        bd.scale.set(1, 1, 1);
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

  // Keep references to decoded rail tracks & stations for custom GLB trains and station hubs
  const decodedRail = railRaw ? decodeRailLayer(railRaw) : { tracks: [], stations: [] };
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
  }
  const liveTrains: LiveChennaiTrain[] = [];
  const liveTrafficPositions = new Float32Array(trafficAgents.length * 3); // x, z, radius

  // 5. Landmark placement descriptors (composite Three.js fallbacks upgraded cleanly when custom GLBs arrive)
  const landmarks = extractRealLandmarkMatches(meta);
  const beaconMeshes: THREE.Mesh[] = [];
  const landmarkAnchorGroups = new Map<string, { holder: THREE.Group; fallback: THREE.Group; scale: number; courtyard: number; x: number; z: number; yaw: number }>();

  for (let i = 0; i < landmarks.length; i++) {
    const lm = landmarks[i];
    const groundY = Math.max(0, getMacroGroundHeight(lm.x, lm.z));
    const holder = new THREE.Group();
    holder.name = `chennai_landmark_holder_${lm.key}`;
    holder.position.set(lm.x, groundY, lm.z);
    holder.rotation.y = lm.yawRad;

    let fallback: THREE.Group;
    if (lm.key === 'marina_beach_real') {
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
  if (decodedRoads.length > 0) {
    const heroCenters = landmarks.map((lm) => ({ x: lm.x, z: lm.z }));
    const arterialRoads = decodedRoads.filter((r) => r.roadClass === 'arterial' || r.roadClass === 'collector');
    for (let i = 0; i < arterialRoads.length && buildingGlbSlots.length < 260; i++) {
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
      const px = mx + nx * side * (rd.widthMeters * wuPerM * 0.5 + 34);
      const pz = mz + nz * side * (rd.widthMeters * wuPerM * 0.5 + 34);
      const assetId = CHENNAI_BUILDING_GLB_POOL[Math.floor(deterministicSeed(i * 11.7) * CHENNAI_BUILDING_GLB_POOL.length)];
      buildingGlbSlots.push({
        x: px,
        z: pz,
        yaw: Math.atan2(dx, dz),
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
        castShadow: true,
      });
      if (!res) continue;
      if (key === 'marina_beach_real') {
        // Keep the composite Marina Beach Lighthouse & place the broadcast tower GLB beside it
        res.group.position.set(160, 0, -60);
      } else {
        info.fallback.visible = false;
      }
      info.holder.add(res.group);
      customGlbEmissiveMats.push(...res.emissiveMats);
      placedLandmarkGlbs.add(key);
      customGlbCount++;
    }

    // 2. Major Chennai railway stations -> env_dao_train_station GLB (with plinth & night glow)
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
        const baseY = st.route === 'mrts' ? 14 * wuPerM : Math.max(0, getMacroGroundHeight(st.x, st.z));
        res.group.position.set(st.x, baseY, st.z);
        customModelsGroup.add(res.group);
        customGlbEmissiveMats.push(...res.emissiveMats);
        placedStationGlbs.add(i);
        customGlbCount++;
      }
    }

    // 3. Real GLB building clusters along central Chennai arterials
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
      const groundY = Math.max(0, getMacroGroundHeight(slot.x, slot.z));
      res.group.position.set(slot.x, groundY, slot.z);
      res.group.rotation.y = slot.yaw;
      customModelsGroup.add(res.group);
      customGlbEmissiveMats.push(...res.emissiveMats);
      placedClusterGlbs.add(i);
      customGlbCount++;
    }

    // 3b. Railway yards (Perambur, Central, Egmore, Royapuram) & foreground track sections
    const yardKeywords = ['perambur', 'central', 'egmore', 'royapuram', 'chennai beach'];
    if (!filterAssetId || filterAssetId === 'env_train_track_yard') {
      for (let i = 0; i < decodedRail.stations.length && placedRailYardGlbs.size < 6; i++) {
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
        customModelsGroup.add(res.group);
        placedRailYardGlbs.add(i);
        customGlbCount++;
      }
    }
    if (!filterAssetId || filterAssetId === 'env_train_track') {
      const surfaceTracks = decodedRail.tracks.filter((tr) => tr.route !== 'mrts' && tr.pointCount >= 3);
      for (let i = 0; i < surfaceTracks.length && placedDetailTrackGlbs.size < 20; i += Math.max(1, Math.floor(surfaceTracks.length / 18))) {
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
        customModelsGroup.add(res.group);
        placedDetailTrackGlbs.add(i);
        customGlbCount++;
      }
    }

    // 4. Live animated Chennai suburban / MRTS trains with exact bumper-to-bumper coupling
    if (liveTrains.length < 24) {
      const wantAssets = ['env_electric_train', 'env_train_loco', 'env_train_coach'];
      const matchesFilter = !filterAssetId || wantAssets.includes(filterAssetId);
      if (matchesFilter) {
        const longTracks = decodedRail.tracks.filter((tr) => tr.pointCount >= 4);
        for (let i = 0; i < longTracks.length && liveTrains.length < 24; i += Math.max(1, Math.floor(longTracks.length / 18))) {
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
              castShadow: true,
            });
            if (!emu) continue;
            consist.add(emu.group);
          } else {
            const loco = instantiateGroundedGlbDetailed(modelRegistry, 'env_train_loco', 8.8, 52, {
              blendMode: 'train',
              preferLighterLod: true,
              castShadow: true,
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
          const elevY = tr.route === 'mrts' ? 14 * wuPerM + 0.65 : 4.05;
          const cumDist = new Float32Array(tr.pointCount);
          let totalLen = 0;
          for (let k = 1; k < tr.pointCount; k++) {
            totalLen += Math.hypot(
              tr.points[k * 2] - tr.points[(k - 1) * 2],
              tr.points[k * 2 + 1] - tr.points[(k - 1) * 2 + 1]
            );
            cumDist[k] = totalLen;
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
          });
          customGlbCount++;
        }
      }
    }

    // 5. Hero arch river bridge GLB upgrades (fix X->Z +PI/2 axis & hide overlapping fallback deck/parapets)
    if (!filterAssetId || filterAssetId === 'env_bridge_arch') {
      for (let i = 0; i < riverCrossings.length && placedBridgeGlbs.size < 16; i++) {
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

    // 5b. Modular flyover / bridge kits & arterial road tunnel infrastructure
    if (!filterAssetId || filterAssetId === 'env_mod_bridge_straight' || filterAssetId === 'env_mod_bridge_ramp' || filterAssetId === 'env_mod_bridge_short') {
      for (let i = 0; i < riverCrossings.length && i < 36; i++) {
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
              ramp.group.position.set(c.x + fx * (c.spanWu * 0.5 + 10), 1.35, c.z + fz * (c.spanWu * 0.5 + 10));
              ramp.group.rotation.y = c.yaw;
              customModelsGroup.add(ramp.group);
              placedInfraGlbs.add(rKey);
              customGlbCount++;
            }
          }
        }
      }
    }

    if (!filterAssetId || filterAssetId === 'env_mod_bridge_corner' || filterAssetId === 'env_mod_bridge_junction') {
      const arterials = decodedRoads.filter((r) => r.roadClass === 'arterial' && r.pointCount >= 3);
      for (let i = 0; i < arterials.length && i < 6; i++) {
        const assetId = i % 2 === 0 ? 'env_mod_bridge_junction' : 'env_mod_bridge_corner';
        const key = `mod_int_${i}`;
        if (placedInfraGlbs.has(key) || (filterAssetId && filterAssetId !== assetId)) continue;
        const rd = arterials[Math.floor((i * arterials.length) / 6)];
        const mid = Math.floor(rd.pointCount / 2);
        const mx = rd.points[mid * 2];
        const mz = rd.points[mid * 2 + 1];
        const res = instantiateGroundedGlbDetailed(modelRegistry, assetId, 8, 64, {
          blendMode: 'bridge',
        });
        if (!res) continue;
        res.group.position.set(mx, 2.2, mz);
        customModelsGroup.add(res.group);
        placedInfraGlbs.add(key);
        customGlbCount++;
      }
    }

    if (!filterAssetId || filterAssetId === 'env_road_tunnel') {
      const longArterials = decodedRoads.filter((r) => r.roadClass === 'arterial' && r.pointCount >= 2);
      for (let i = 0; i < longArterials.length && i < 4; i++) {
        const key = `road_tunnel_${i}`;
        if (placedInfraGlbs.has(key)) continue;
        const rd = longArterials[Math.floor((i * longArterials.length) / 4)];
        const x0 = rd.points[0];
        const z0 = rd.points[1];
        const x1 = rd.points[2];
        const z1 = rd.points[3];
        const len = Math.hypot(x1 - x0, z1 - z0);
        if (len < 130) continue;
        const widthWu = Math.max(rd.widthMeters * 0.58, 13) * wuPerM * 2 + 8;
        const res = instantiateGroundedGlbDetailed(modelRegistry, 'env_road_tunnel', 16, 150, {
          blendMode: 'bridge',
          preferLighterLod: true,
          fitToSize: { x: widthWu, y: 15, z: 120 },
        });
        if (!res) break;
        res.group.position.set((x0 + x1) * 0.5, 2.9, (z0 + z1) * 0.5);
        res.group.rotation.y = Math.atan2(x1 - x0, z1 - z0);
        customModelsGroup.add(res.group);
        placedInfraGlbs.add(key);
        customGlbCount++;
      }
    }

    // 6. Street props (phoneboxes, notice boards, generators & water towers) around stations & plazas
    const propSpecs: Array<{ id: string; h: number; maxFoot: number; offsetX: number; offsetZ: number; step: number }> = [
      { id: 'env_dao_phonebox', h: 5.8, maxFoot: 4, offsetX: 28, offsetZ: 22, step: 4 },
      { id: 'env_dao_bountyboard', h: 5.5, maxFoot: 5, offsetX: -26, offsetZ: 20, step: 5 },
      { id: 'env_dao_generator', h: 6.5, maxFoot: 11, offsetX: 36, offsetZ: -24, step: 6 },
      { id: 'env_dao_water_tower', h: 64, maxFoot: 28, offsetX: -48, offsetZ: -38, step: 9 },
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
        const baseY = st.route === 'mrts' ? 14 * wuPerM : Math.max(0, getMacroGroundHeight(st.x + ps.offsetX, st.z + ps.offsetZ));
        res.group.position.set(st.x + ps.offsetX, baseY, st.z + ps.offsetZ);
        res.group.rotation.y = deterministicSeed(i * 7.1) * Math.PI * 2;
        customModelsGroup.add(res.group);
        placedPropGlbs.add(key);
        customGlbCount++;
      }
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

  if (bldRaw) {
    const extruded = buildExtrudedOsmBuildings(decodeBuildingsLayer(bldRaw), wuPerM);
    const buckets = new Map<FacadeAtlasKind, ExtrudedOsmBuilding[]>();
    for (let i = 0; i < extruded.length; i++) {
      const b = extruded[i];
      if (b.useReservedCustomLandmark) continue;
      if (isInsideLandmarkCourtyard(b.cx, b.cz)) continue;
      const atlasKey = archetypeToAtlas(b.archetype);
      const list = buckets.get(atlasKey) ?? [];
      list.push(b);
      buckets.set(atlasKey, list);
      addBldCollider(b.cx, b.cz, b.w * 0.48, b.d * 0.48);
      buildingCount++;
    }

    const boxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
    const dummy = new THREE.Object3D();
    const col = new THREE.Color();
    const madrasPalette = [
      0xd9ccb8, 0xcfa987, 0xb9937e, 0xdfe2e0, 0xb8c7c2, 0xccb99a, 0x9bb0c4,
    ];

    for (const [atlasKey, list] of buckets.entries()) {
      if (list.length === 0) continue;
      const pair = atlases.facades[atlasKey];
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: pair.map ?? undefined,
          emissive: atlasKey === 'cinema_hall' ? 0xffffff : 0xffd599,
          emissiveMap: pair.emissiveMap ?? undefined,
          emissiveIntensity: atlasKey === 'it_office' ? 0.68 : 0.45,
          roughness: atlasKey === 'it_office' ? 0.24 : atlasKey === 'warehouse' ? 0.56 : 0.82,
          metalness: atlasKey === 'it_office' ? 0.55 : atlasKey === 'warehouse' ? 0.45 : 0.06,
        })
      );
      bldMats.push(mat);

      const inst = new THREE.InstancedMesh(boxGeo, mat, list.length);
      for (let i = 0; i < list.length; i++) {
        const b = list[i];
        dummy.position.set(b.cx, b.groundY + b.heightWu * 0.5, b.cz);
        dummy.scale.set(b.w, b.heightWu, b.d);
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
      rootGroup.add(inst);
    }
  }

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
    const banyanGeos = buildBroadleafTreeGeos(trackGeo, 22, 46);
    const gulmoharGeos = buildBroadleafTreeGeos(trackGeo, 18, 38);
    const neemGeos = buildBroadleafTreeGeos(trackGeo, 16, 36);
    const trunkMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0x6b4f3a, roughness: 0.94, metalness: 0.0 })
    );
    const speciesSpecs: Array<{
      list: typeof vegPlan.coconut_palm;
      trunkGeo: THREE.BufferGeometry;
      canopyGeo: THREE.BufferGeometry;
      doubleSide?: boolean;
    }> = [
      { list: vegPlan.coconut_palm, trunkGeo: palmGeos.trunkGeo, canopyGeo: palmGeos.crownGeo, doubleSide: true },
      { list: vegPlan.banyan, ...banyanGeos },
      { list: vegPlan.gulmohar, ...gulmoharGeos },
      { list: vegPlan.neem, ...neemGeos },
    ];
    for (const sp of speciesSpecs) {
      if (sp.list.length === 0) continue;
      const canopyMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          roughness: 0.72,
          metalness: 0.0,
          side: sp.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
        })
      );
      const trunkInst = new THREE.InstancedMesh(sp.trunkGeo, trunkMat, sp.list.length);
      const canopyInst = new THREE.InstancedMesh(sp.canopyGeo, canopyMat, sp.list.length);
      for (let i = 0; i < sp.list.length; i++) {
        const t = sp.list[i];
        dummy.position.set(t.x, 0, t.z);
        dummy.rotation.set(0, t.yaw, 0);
        dummy.scale.set(t.scale, t.scale, t.scale);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(i, dummy.matrix);
        canopyInst.setMatrixAt(i, dummy.matrix);
        col.setHex(t.tintHex);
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

  const updateFocus = (focusX: number, focusZ: number): void => {
    if (rebaseFloatingOrigin(floatingOrigin, focusX, focusZ)) {
      rootGroup.position.set(-floatingOrigin.offsetX, 0, -floatingOrigin.offsetZ);
    }
    if (
      !Number.isFinite(lastFocusX) ||
      Math.hypot(focusX - lastFocusX, focusZ - lastFocusZ) >= 250
    ) {
      lastFocusX = focusX;
      lastFocusZ = focusZ;
      quadtree.evaluate(focusX, focusZ, qtPlan);
    }
    if (!macroMode) return;
    for (let i = 0; i < railGroups.length; i++) {
      const rg = railGroups[i];
      const distM = distToAabb2D(focusX, focusZ, rg.minX, rg.minZ, rg.maxX, rg.maxZ) / wuPerM;
      const tier = evaluateRailLodTier(distM);
      rg.group.visible = tier <= 2;
      rg.group.scale.y = tier === 0 ? 1.0 : tier === 1 ? 0.8 : 0.45;
    }
  };

  const updateAnimation = (worldTime: number, nightLightStrength: number): void => {
    if (!macroMode) return;
    const clampedNight = Math.max(0, Math.min(1, nightLightStrength));
    oceanShaderMat.uniforms.uTime.value = worldTime;
    oceanShaderMat.uniforms.uNightBlend.value = clampedNight;
    riverShaderMat.uniforms.uTime.value = worldTime;
    riverShaderMat.uniforms.uNightBlend.value = clampedNight;
    lakeShaderMat.uniforms.uTime.value = worldTime;
    lakeShaderMat.uniforms.uNightBlend.value = clampedNight;

    for (let i = 0; i < bldMats.length; i++) {
      bldMats[i].emissiveIntensity = 0.06 + clampedNight * 0.92;
    }
    for (let i = 0; i < customGlbEmissiveMats.length; i++) {
      customGlbEmissiveMats[i].emissiveIntensity = 0.03 + clampedNight * 0.34;
    }
    if (streetLampInst) {
      const m = streetLampInst.material as THREE.MeshStandardMaterial;
      m.emissiveIntensity = 0.12 + clampedNight * 1.1;
    }
    if (signalInst) {
      const m = signalInst.material as THREE.MeshStandardMaterial;
      m.emissive.setHex(Math.floor(worldTime * 0.5) % 2 === 0 ? 0x22c55e : 0xf59e0b);
    }
    for (let i = 0; i < beaconMeshes.length; i++) {
      beaconMeshes[i].rotation.y = worldTime * 1.4;
    }
    if (trafficBodyInst && trafficCabinInst && trafficHeadlightInst && trafficTaillightInst && trafficWheelInst) {
      const hlMat = trafficHeadlightInst.material as THREE.MeshStandardMaterial;
      hlMat.emissiveIntensity = 0.25 + clampedNight * 1.4;
      const tlMat = trafficTaillightInst.material as THREE.MeshStandardMaterial;
      tlMat.emissiveIntensity = 0.35 + clampedNight * 1.2;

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
  };

  const onAssetLoaded = (assetId: string): void => {
    populateCustomAssets(assetId);
  };

  const getTelemetry = (): ChennaiMacroTelemetry => ({
    macroMode,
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
    return { y: Math.max(0, getMacroGroundHeight(x, z)), onRoad: false, roadClass: null, roadName: '' };
  };

  const findNearestRoadPoint = (x: number, z: number, maxSearchDist = 1400): ChennaiRoadSpawnSlot => {
    const cellR = Math.min(6, Math.ceil(maxSearchDist / 250));
    const gx0 = Math.floor(x / 250);
    const gz0 = Math.floor(z / 250);
    let bestDistSq = maxSearchDist * maxSearchDist;
    let best: ChennaiRoadSpawnSlot | null = null;
    for (let r = 0; r <= cellR; r++) {
      for (let ox = -r; ox <= r; ox++) {
        for (let oz = -r; oz <= r; oz++) {
          if (Math.abs(ox) !== r && Math.abs(oz) !== r) continue;
          const list = roadGridRef.get(`${gx0 + ox},${gz0 + oz}`);
          if (!list) continue;
          for (let i = 0; i < list.length; i++) {
            const seg = list[i];
            const cp = closestPointOnSeg(x, z, seg);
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
      if (best && bestDistSq < 180 * 180) break;
    }
    return (
      best ?? {
        x,
        z,
        y: 3.1,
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
