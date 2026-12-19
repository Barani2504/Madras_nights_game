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
  buildStationCanopyParts,
  buildStreetLampGeometrySet,
  buildTempleTankFallback,
  deterministicSeed,
  instantiateGroundedGlb,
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
  dispose: () => void;
}

interface TrafficPulseAgent {
  points: Float32Array;
  pointCount: number;
  segIdx: number;
  t: number;
  speedWuPerSec: number;
  dir: 1 | -1;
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
      const sigGeo = trackGeo(new THREE.BoxGeometry(2.8, 18, 2.8));
      const sigMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x1f2937,
          emissive: 0x22c55e,
          emissiveIntensity: 0.45,
          roughness: 0.4,
          metalness: 0.6,
        })
      );
      signalInst = new THREE.InstancedMesh(sigGeo, sigMat, intersections.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < intersections.length; i++) {
        const node = intersections[i];
        dummy.position.set(node.x, 3.35, node.y);
        dummy.rotation.set(0, (i % 2) * (Math.PI * 0.5), 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        cwInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(node.x + 18, 9.5, node.y + 18);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        signalInst.setMatrixAt(i, dummy.matrix);
      }
      cwInst.instanceMatrix.needsUpdate = true;
      cwInst.computeBoundingSphere();
      signalInst.instanceMatrix.needsUpdate = true;
      signalInst.computeBoundingSphere();
      rootGroup.add(cwInst, signalInst);
    }

    // Arterial sodium-vapor street lamps (composite pole + glowing head, 2 instanced draw calls)
    const lampCount = Math.min(480, byClass.arterial.length);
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
        const x = rd.points[0];
        const z = rd.points[1];
        dummy.position.set(x + 18, 14, z + 18);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        lampPoleInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(x + 16.2, 28, z + 18);
        dummy.updateMatrix();
        streetLampInst.setMatrixAt(i, dummy.matrix);
      }
      lampPoleInst.instanceMatrix.needsUpdate = true;
      lampPoleInst.computeBoundingSphere();
      streetLampInst.instanceMatrix.needsUpdate = true;
      streetLampInst.computeBoundingSphere();
      rootGroup.add(lampPoleInst, streetLampInst);
    }

    // Populate lightweight arterial traffic pulses
    const eligible = byClass.arterial.filter((r) => r.pointCount >= 3);
    const maxAgents = Math.min(320, eligible.length);
    for (let i = 0; i < maxAgents; i++) {
      const rd = eligible[Math.floor((i * eligible.length) / maxAgents)];
      const dir: 1 | -1 = i % 2 === 0 ? 1 : -1;
      trafficAgents.push({
        points: rd.points,
        pointCount: rd.pointCount,
        segIdx: Math.floor(seededRand(i * 5.1) * (rd.pointCount - 1)),
        t: seededRand(i * 9.7),
        speedWuPerSec: (14 + seededRand(i * 3.3) * 18) * wuPerM * 2.2,
        dir,
      });
    }
  }

  let trafficInst: THREE.InstancedMesh | null = null;
  if (trafficAgents.length > 0) {
    const tGeo = trackGeo(new THREE.BoxGeometry(5.5, 2.8, 12));
    const tMat = trackMat(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    trafficInst = new THREE.InstancedMesh(tGeo, tMat, trafficAgents.length);
    trafficInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    const col = new THREE.Color();
    for (let i = 0; i < trafficAgents.length; i++) {
      col.setHex(i % 2 === 0 ? 0xffe8a3 : 0xff5a5f);
      trafficInst.setColorAt(i, col);
    }
    if (trafficInst.instanceColor) trafficInst.instanceColor.needsUpdate = true;
    rootGroup.add(trafficInst);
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
    for (const [route, list] of byRoute.entries()) {
      const colorHex =
        CHENNAI_RAIL_ROUTE_META[route as keyof typeof CHENNAI_RAIL_ROUTE_META]?.colorHex ?? '#a78bfa';
      const rg = new THREE.Group();
      const geo = trackGeo(
        buildSweptPolylineRibbon(
          list.map((t) => ({ points: t.points, pointCount: t.pointCount, halfWidthWu: 4.5 * wuPerM })),
          route === 'mrts' ? 14 * wuPerM : 4.8
        )
      );
      const mat = trackMat(
        new THREE.MeshBasicMaterial({ color: new THREE.Color(colorHex), side: THREE.DoubleSide })
      );
      rg.add(new THREE.Mesh(geo, mat));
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

  // Keep references to decoded rail tracks & stations for custom GLB trains and station hubs
  const decodedRail = railRaw ? decodeRailLayer(railRaw) : { tracks: [], stations: [] };
  const customModelsGroup = new THREE.Group();
  customModelsGroup.name = 'chennai_custom_glb_instances';
  rootGroup.add(customModelsGroup);

  const placedLandmarkGlbs = new Set<string>();
  const placedStationGlbs = new Set<number>();
  const placedClusterGlbs = new Set<number>();
  let customGlbCount = 0;

  interface LiveChennaiTrain {
    points: Float32Array;
    pointCount: number;
    speedWuPerSec: number;
    dir: 1 | -1;
    phaseOffset: number;
    elevY: number;
    mesh: THREE.Group;
    assetId: string;
  }
  const liveTrains: LiveChennaiTrain[] = [];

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
    for (let i = 0; i < arterialRoads.length && buildingGlbSlots.length < 180; i++) {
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
  }

  // Upgrade Chennai landmarks, major rail stations, hero street clusters & live trains with real GLBs
  const populateCustomAssets = (filterAssetId?: string): void => {
    if (!modelRegistry) return;

    // 1. Hero landmarks
    for (const [key, info] of landmarkAnchorGroups.entries()) {
      const targetId = CHENNAI_LANDMARK_GLB_MAP[key];
      if (!targetId || placedLandmarkGlbs.has(key)) continue;
      if (filterAssetId && filterAssetId !== targetId) continue;
      const targetH =
        key === 'kapaleeshwarar' ? 195 : key === 'egmore' ? 120 : key === 'marina_beach_real' ? 135 : 95;
      const glb = instantiateGroundedGlb(modelRegistry, targetId, targetH, 290);
      if (!glb) continue;
      if (key === 'marina_beach_real') {
        // Keep the composite Marina Beach Lighthouse & place the broadcast tower GLB beside it
        glb.position.set(160, 0, -60);
      } else {
        info.fallback.visible = false;
      }
      info.holder.add(glb);
      placedLandmarkGlbs.add(key);
      customGlbCount++;
    }

    // 2. Major Chennai railway stations -> env_dao_train_station GLB
    if (!filterAssetId || filterAssetId === 'env_dao_train_station') {
      for (let i = 0; i < decodedRail.stations.length; i++) {
        if (placedStationGlbs.has(i)) continue;
        const st = decodedRail.stations[i];
        const lower = st.name.toLowerCase();
        if (!MAJOR_STATION_HUB_KEYWORDS.some((kw) => lower.includes(kw))) continue;
        const glb = instantiateGroundedGlb(modelRegistry, 'env_dao_train_station', 46, 150);
        if (!glb) break;
        const baseY = st.route === 'mrts' ? 14 * wuPerM : Math.max(0, getMacroGroundHeight(st.x, st.z));
        glb.position.set(st.x, baseY, st.z);
        customModelsGroup.add(glb);
        placedStationGlbs.add(i);
        customGlbCount++;
      }
    }

    // 3. Real GLB building clusters along central Chennai arterials
    for (let i = 0; i < buildingGlbSlots.length; i++) {
      if (placedClusterGlbs.has(i)) continue;
      const slot = buildingGlbSlots[i];
      if (filterAssetId && filterAssetId !== slot.assetId) continue;
      const glb = instantiateGroundedGlb(modelRegistry, slot.assetId, slot.heightWu, 140);
      if (!glb) continue;
      const groundY = Math.max(0, getMacroGroundHeight(slot.x, slot.z));
      glb.position.set(slot.x, groundY, slot.z);
      glb.rotation.y = slot.yaw;
      customModelsGroup.add(glb);
      placedClusterGlbs.add(i);
      customGlbCount++;
    }

    // 4. Live animated Chennai suburban / MRTS trains using user's train GLBs
    if (liveTrains.length < 16) {
      const wantAssets = ['env_electric_train', 'env_train_loco', 'env_train_coach'];
      const matchesFilter = !filterAssetId || wantAssets.includes(filterAssetId);
      if (matchesFilter) {
        const longTracks = decodedRail.tracks.filter((tr) => tr.pointCount >= 4);
        for (let i = 0; i < longTracks.length && liveTrains.length < 16; i += Math.max(1, Math.floor(longTracks.length / 16))) {
          const tr = longTracks[i];
          const preferredId =
            tr.route === 'mrts' || tr.route === 'beach_tambaram' ? 'env_electric_train' : 'env_train_loco';
          if (liveTrains.some((lt) => lt.points === tr.points)) continue;
          const glb = instantiateGroundedGlb(modelRegistry, preferredId, 18, 95);
          if (!glb) continue;
          const elevY = tr.route === 'mrts' ? 14 * wuPerM + 1.5 : 5.2;
          customModelsGroup.add(glb);
          liveTrains.push({
            points: tr.points,
            pointCount: tr.pointCount,
            speedWuPerSec: (18 + deterministicSeed(i * 4.1) * 14) * wuPerM * 1.4,
            dir: i % 2 === 0 ? 1 : -1,
            phaseOffset: deterministicSeed(i * 9.3),
            elevY,
            mesh: glb,
            assetId: preferredId,
          });
          customGlbCount++;
        }
      }
    }
  };
  populateCustomAssets();

  const isInsideLandmarkCourtyard = (x: number, z: number): boolean => {
    for (let i = 0; i < landmarks.length; i++) {
      const lm = landmarks[i];
      if (Math.hypot(x - lm.x, z - lm.z) < lm.courtyardRadius) return true;
    }
    return false;
  };

  // 6. Per-archetype InstancedMesh buildings using 8 procedural facade atlases
  const bldMats: THREE.MeshStandardMaterial[] = [];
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
    if (trafficInst) {
      for (let i = 0; i < trafficAgents.length; i++) {
        const a = trafficAgents[i];
        const segCount = a.pointCount - 1;
        if (segCount < 1) continue;
        const p0x = a.points[a.segIdx * 2];
        const p0z = a.points[a.segIdx * 2 + 1];
        const p1x = a.points[(a.segIdx + 1) * 2];
        const p1z = a.points[(a.segIdx + 1) * 2 + 1];
        const segLen = Math.max(1, Math.hypot(p1x - p0x, p1z - p0z));
        const prog = (((a.t + (worldTime * a.speedWuPerSec) / segLen) % 1) + 1) % 1;
        const u = a.dir === 1 ? prog : 1 - prog;
        const x = p0x + (p1x - p0x) * u;
        const z = p0z + (p1z - p0z) * u;
        const yaw = Math.atan2(p1x - p0x, p1z - p0z) + (a.dir === 1 ? 0 : Math.PI);
        agentDummy.position.set(x, 5.2, z);
        agentDummy.rotation.set(0, yaw, 0);
        agentDummy.scale.set(1, 1, 1);
        agentDummy.updateMatrix();
        trafficInst.setMatrixAt(i, agentDummy.matrix);
      }
      trafficInst.instanceMatrix.needsUpdate = true;
    }
    for (let i = 0; i < liveTrains.length; i++) {
      const tr = liveTrains[i];
      const segCount = tr.pointCount - 1;
      if (segCount < 1) continue;
      const totalProg = (((tr.phaseOffset + worldTime * 0.018) % 1) + 1) % 1;
      const uAll = (tr.dir === 1 ? totalProg : 1 - totalProg) * segCount;
      const si = Math.min(segCount - 1, Math.max(0, Math.floor(uAll)));
      const localT = uAll - si;
      const p0x = tr.points[si * 2];
      const p0z = tr.points[si * 2 + 1];
      const p1x = tr.points[(si + 1) * 2];
      const p1z = tr.points[(si + 1) * 2 + 1];
      tr.mesh.position.set(p0x + (p1x - p0x) * localT, tr.elevY, p0z + (p1z - p0z) * localT);
      tr.mesh.rotation.y = Math.atan2(p1x - p0x, p1z - p0z) + (tr.dir === 1 ? 0 : Math.PI);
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
    dispose,
  };
}
