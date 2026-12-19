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
  type OsmRoadPolyline,
} from '../world/chennaiGeoLoader';
import { buildExtrudedOsmBuildings } from '../world/chennaiBuildings';
import { CHENNAI_RAIL_ROUTE_META, evaluateRailLodTier } from '../world/chennaiRailAndWater';
import { WorldQuadtree, type QuadtreeStreamingPlan } from '../world/quadtreeStreaming';
import {
  createFloatingOriginState,
  type FloatingOriginState,
  rebaseFloatingOrigin,
} from '../world/worldCoords';

/**
 * chennaiGeoRenderer.ts — Realistic Offline Greater Chennai 3D City Renderer
 *
 * Streams and renders the full Greater Chennai Corporation open geodata (`public/geo/*.bin`)
 * with 100% offline procedural PBR canvas textures, animated ocean shimmer, golden Marina
 * beach strip, landuse district zones, 36k+ textured & color-varied OSM buildings with night
 * window glow, 128 real station canopies, iconic architectural landmarks, and live ambient
 * arterial traffic pulses — all under a compact draw-call budget.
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
}

export interface ChennaiMacroLayerController {
  readonly rootGroup: THREE.Group;
  readonly floatingOrigin: FloatingOriginState;
  readonly quadtree: WorldQuadtree;
  readonly meta: ChennaiGeoMeta;
  setMacroMode: (enabled: boolean) => void;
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

function createChennaiGroundTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#3b423c';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const x = (i * 73) % 256;
    const y = Math.floor(seededRand(i * 1.37) * 256);
    const v = seededRand(i * 2.13);
    ctx.fillStyle =
      v > 0.66
        ? 'rgba(130, 118, 96, 0.22)'
        : v > 0.33
          ? 'rgba(66, 86, 68, 0.25)'
          : 'rgba(42, 48, 52, 0.28)';
    ctx.fillRect(x, y, 3, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(32, 32);
  return tex;
}

function createOceanTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#0f5e7d');
  grad.addColorStop(0.5, '#0b4464');
  grad.addColorStop(1, '#08324f');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  ctx.strokeStyle = 'rgba(145, 224, 255, 0.14)';
  ctx.lineWidth = 2;
  for (let y = 8; y < 256; y += 16) {
    ctx.beginPath();
    for (let x = 0; x <= 256; x += 16) {
      const wy = y + Math.sin((x / 256) * Math.PI * 2 + y * 0.25) * 3;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(40, 40);
  return tex;
}

function createBuildingFacadeTextures(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} | null {
  if (typeof document === 'undefined') return null;
  const diffC = document.createElement('canvas');
  diffC.width = 128;
  diffC.height = 128;
  const dCtx = diffC.getContext('2d');
  const emC = document.createElement('canvas');
  emC.width = 128;
  emC.height = 128;
  const eCtx = emC.getContext('2d');
  if (!dCtx || !eCtx) return null;

  dCtx.fillStyle = '#e6e2da';
  dCtx.fillRect(0, 0, 128, 128);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, 128, 128);

  // Subtle floor slab bands & Madras shuttered window grid
  const cols = 6;
  const rows = 8;
  const cw = 128 / cols;
  const rh = 128 / rows;
  for (let r = 0; r < rows; r++) {
    dCtx.fillStyle = 'rgba(0,0,0,0.08)';
    dCtx.fillRect(0, r * rh, 128, 2);
    for (let col = 0; col < cols; col++) {
      const wx = col * cw + 4;
      const wy = r * rh + 4;
      const ww = cw - 8;
      const wh = rh - 7;
      dCtx.fillStyle = '#243140';
      dCtx.fillRect(wx, wy, ww, wh);
      const lit = seededRand(r * 19.7 + col * 7.3);
      if (lit > 0.56) {
        eCtx.fillStyle = lit > 0.82 ? '#ffd285' : '#b7dfff';
        eCtx.fillRect(wx + 1, wy + 1, ww - 2, wh - 2);
      }
    }
  }
  const map = new THREE.CanvasTexture(diffC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;

  const emissiveMap = new THREE.CanvasTexture(emC);
  emissiveMap.colorSpace = THREE.SRGBColorSpace;
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;

  return { map, emissiveMap };
}

function createArterialRoadTexture(): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#2e343d';
  ctx.fillRect(0, 0, 64, 128);
  // Subtle shoulder curbs
  ctx.fillStyle = '#5f6873';
  ctx.fillRect(0, 0, 4, 128);
  ctx.fillRect(60, 0, 4, 128);
  // Center dashed lane divider
  ctx.fillStyle = 'rgba(244, 210, 122, 0.72)';
  for (let y = 8; y < 128; y += 32) {
    ctx.fillRect(30, y, 4, 16);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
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
    }
    for (let i = 0; i < tris.length; i++) {
      const t = tris[i];
      indices.push(base + t[0], base + t[2], base + t[1]);
    }
  }
  if (indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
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
    // Stepped Dravidian Gopuram temple tower + sacred Mylapore tank
    const baseMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xdfd3be, roughness: 0.72 }));
    const tierColors = [0xd96b43, 0xe8a838, 0x38a3a5, 0xce4a6b, 0xf2c14e];
    const tankGeo = trackGeo(new THREE.BoxGeometry(220, 4, 220));
    const tankMat = trackMat(new THREE.MeshStandardMaterial({ color: 0x16789c, roughness: 0.2, metalness: 0.4 }));
    const tank = new THREE.Mesh(tankGeo, tankMat);
    tank.position.set(-140, 2, 0);
    const rimGeo = trackGeo(new THREE.BoxGeometry(240, 6, 240));
    const rim = new THREE.Mesh(rimGeo, baseMat);
    rim.position.set(-140, 0.5, 0);
    grp.add(rim, tank);

    const wallGeo = trackGeo(new THREE.BoxGeometry(120, 24, 96));
    const wall = new THREE.Mesh(wallGeo, baseMat);
    wall.position.y = 12;
    grp.add(wall);

    let y = 24;
    for (let t = 0; t < 5; t++) {
      const w = 96 - t * 14;
      const d = 66 - t * 9;
      const h = 24 - t * 2;
      const g = trackGeo(new THREE.BoxGeometry(w, h, d));
      const m = trackMat(new THREE.MeshStandardMaterial({ color: tierColors[t], roughness: 0.55 }));
      const mesh = new THREE.Mesh(g, m);
      mesh.position.y = y + h * 0.5;
      grp.add(mesh);
      y += h;
    }
    const kalasamGeo = trackGeo(new THREE.ConeGeometry(8, 22, 8));
    const goldMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.25, metalness: 0.85 }));
    for (const kx of [-16, 0, 16]) {
      const k = new THREE.Mesh(kalasamGeo, goldMat);
      k.position.set(kx, y + 11, 0);
      grp.add(k);
    }
    return { group: grp };
  }

  if (id === 'egmore') {
    // Indo-Saracenic red-brick colonnade + central dome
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
    // Marina Beach red-and-white banded Lighthouse with rotating beacon
    const redMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xc93138, roughness: 0.5 }));
    const whiteMat = trackMat(new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.5 }));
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

  // Distinct modern/heritage beacon silhouette for Guindy, OMR IT Corridor, and George Town
  const color = id === 'omr_corridor' ? 0x38bdf8 : id === 'guindy' ? 0xf59e0b : 0xf472b6;
  const plinth = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(40, 52, 22, 12)),
    trackMat(new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.5, metalness: 0.4 }))
  );
  plinth.position.y = 11;
  const tower = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(10, 26, 150, 8)),
    trackMat(new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.25, roughness: 0.35, metalness: 0.6 }))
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
  baseUrl = './geo'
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
  const trackedTexs: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    trackedGeos.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    trackedMats.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    trackedTexs.push(t);
    return t;
  };

  // Procedural offline PBR textures
  const groundTex = createChennaiGroundTexture();
  if (groundTex) trackTex(groundTex);
  const oceanTex = createOceanTexture();
  if (oceanTex) trackTex(oceanTex);
  const roadTex = createArterialRoadTexture();
  if (roadTex) trackTex(roadTex);
  const facadeTexs = createBuildingFacadeTextures();
  if (facadeTexs) {
    trackTex(facadeTexs.map);
    trackTex(facadeTexs.emissiveMap);
  }

  // 1. Greater Chennai Corporation landmass, Bay of Bengal ocean & boundary perimeter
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
    // Normalize UVs roughly into [0,1] across city bounds for tiling texture
    const pos = landGeo.attributes.position as THREE.BufferAttribute;
    const uvs = new Float32Array(pos.count * 2);
    const spanX = Math.max(1, maxX - minX);
    const spanZ = Math.max(1, maxZ - minZ);
    for (let i = 0; i < pos.count; i++) {
      uvs[i * 2] = (pos.getX(i) - minX) / spanX;
      uvs[i * 2 + 1] = (pos.getZ(i) - minZ) / spanZ;
    }
    landGeo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
    const landMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: groundTex ? 0xffffff : 0x3b423c,
        map: groundTex ?? undefined,
        roughness: 0.94,
        metalness: 0.02,
        side: THREE.DoubleSide,
      })
    );
    const landMesh = new THREE.Mesh(landGeo, landMat);
    landMesh.position.y = -1.2;
    landMesh.receiveShadow = false;
    rootGroup.add(landMesh);
  }

  // Bay of Bengal ocean plane extending far beyond Chennai's eastern coastline
  const seaGeo = trackGeo(new THREE.PlaneGeometry(180_000, 180_000));
  seaGeo.rotateX(-Math.PI / 2);
  const seaMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: oceanTex ? 0xdff5ff : 0x0b4464,
      map: oceanTex ?? undefined,
      roughness: 0.24,
      metalness: 0.42,
    })
  );
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.position.set(22_000, -3.2, 0);
  rootGroup.add(seaMesh);

  if (bPts.length >= 6) {
    const bGeo = trackGeo(new THREE.BufferGeometry());
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPts, 3));
    const bMat = trackMat(
      new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 })
    );
    rootGroup.add(new THREE.Line(bGeo, bMat));
  }

  let roadCount = 0;
  let buildingCount = 0;
  let stationCount = 0;
  let waterPolyCount = 0;
  let parkCount = 0;

  // 1b. Landuse district zones (parks, residential, commercial/IT, industrial — 4 batched draw calls)
  if (landuseRaw) {
    const { polygons } = decodeLanduseLayer(landuseRaw);
    const buckets: Array<{
      list: typeof polygons;
      color: number;
      y: number;
      roughness: number;
    }> = [
      {
        list: polygons.filter((p) => p.kind === 'residential'),
        color: 0x5c4f44,
        y: -0.75,
        roughness: 0.96,
      },
      {
        list: polygons.filter((p) => p.kind === 'commercial' || p.kind === 'retail'),
        color: 0x3e4c5e,
        y: -0.6,
        roughness: 0.85,
      },
      {
        list: polygons.filter((p) => p.kind === 'industrial'),
        color: 0x55524b,
        y: -0.55,
        roughness: 0.92,
      },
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
        roughness: 0.94,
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
          roughness: b.roughness,
          metalness: 0.02,
          side: THREE.DoubleSide,
        })
      );
      const mesh = new THREE.Mesh(geo, mat);
      mesh.receiveShadow = false;
      rootGroup.add(mesh);
    }
  }

  // 2. Water bodies (Cooum, Adyar, Buckingham Canal, lakes/tanks, Marina golden beach strip)
  if (waterRaw) {
    const waterFeats = decodeWaterLayer(waterRaw);
    const waterPolys = waterFeats.filter((w) => w.kind === 'water_poly');
    waterPolyCount = waterPolys.length;
    const waterPolyGeo = buildBatchedFlatPolygons(waterPolys, 0.72);
    if (waterPolyGeo) {
      trackGeo(waterPolyGeo);
      const wpMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x187ea6,
          emissive: 0x06293a,
          emissiveIntensity: 0.28,
          roughness: 0.2,
          metalness: 0.42,
          side: THREE.DoubleSide,
        })
      );
      rootGroup.add(new THREE.Mesh(waterPolyGeo, wpMat));
    }
    const riverLines = waterFeats
      .filter((w) => w.kind === 'river' || w.kind === 'canal')
      .map((w) => ({
        points: w.points,
        pointCount: w.pointCount,
        halfWidthWu: (w.kind === 'river' ? 30 : 13) * wuPerM,
      }));
    if (riverLines.length > 0) {
      const rGeo = trackGeo(buildSweptPolylineRibbon(riverLines, 0.92));
      const rMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x1b8cb8,
          emissive: 0x083344,
          emissiveIntensity: 0.3,
          roughness: 0.2,
          metalness: 0.45,
          side: THREE.DoubleSide,
        })
      );
      rootGroup.add(new THREE.Mesh(rGeo, rMat));
    }
    const coastRaw = waterFeats.filter((w) => w.kind === 'coastline');
    if (coastRaw.length > 0) {
      // Golden Marina Beach sand apron hugging the coastline
      const sandGeo = trackGeo(
        buildSweptPolylineRibbon(
          coastRaw.map((w) => ({ points: w.points, pointCount: w.pointCount, halfWidthWu: 95 * wuPerM })),
          0.18
        )
      );
      const sandMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0xcbb07f, roughness: 0.96, metalness: 0.0, side: THREE.DoubleSide })
      );
      rootGroup.add(new THREE.Mesh(sandGeo, sandMat));

      // Surf shoreline foam band
      const cGeo = trackGeo(
        buildSweptPolylineRibbon(
          coastRaw.map((w) => ({ points: w.points, pointCount: w.pointCount, halfWidthWu: 11 * wuPerM })),
          1.28
        )
      );
      const cMat = trackMat(
        new THREE.MeshBasicMaterial({ color: 0x8be0ff, transparent: true, opacity: 0.85, side: THREE.DoubleSide })
      );
      rootGroup.add(new THREE.Mesh(cGeo, cMat));
    }
  }

  // 3. Road hierarchy ribbons + ambient arterial traffic light pulses
  const trafficAgents: TrafficPulseAgent[] = [];
  if (roadsRaw) {
    const roads = decodeRoadsLayer(roadsRaw);
    roadCount = roads.length;
    const byClass: Record<'arterial' | 'collector' | 'local', OsmRoadPolyline[]> = {
      arterial: [],
      collector: [],
      local: [],
    };
    for (const r of roads) {
      if (r.roadClass === 'arterial' || r.roadClass === 'collector' || r.roadClass === 'local') {
        byClass[r.roadClass].push(r);
      }
    }
    const arterialMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: roadTex ? 0xd8dee6 : 0x454e59,
        map: roadTex ?? undefined,
        emissive: 0x2f2518,
        emissiveIntensity: 0.25,
        roughness: 0.78,
        metalness: 0.06,
        side: THREE.DoubleSide,
      })
    );
    const collectorMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x3b4450,
        emissive: 0x1a1714,
        emissiveIntensity: 0.2,
        roughness: 0.84,
        metalness: 0.04,
        side: THREE.DoubleSide,
      })
    );
    const localMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x323942,
        emissive: 0x0f1215,
        emissiveIntensity: 0.14,
        roughness: 0.9,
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

    // Populate lightweight arterial traffic pulses (1 instanced draw call)
    const eligible = byClass.arterial.filter((r) => r.pointCount >= 3);
    const maxAgents = Math.min(280, eligible.length);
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

  // 4. Railway ribbons with route colors, Rail LOD toggle & 128 instanced station canopies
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
      const colorHex = CHENNAI_RAIL_ROUTE_META[route as keyof typeof CHENNAI_RAIL_ROUTE_META]?.colorHex ?? '#a78bfa';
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
      const stGeo = trackGeo(new THREE.BoxGeometry(34, 16, 68));
      const stMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xe6edf5,
          emissive: 0x38bdf8,
          emissiveIntensity: 0.35,
          roughness: 0.4,
          metalness: 0.3,
        })
      );
      const stInst = new THREE.InstancedMesh(stGeo, stMat, stations.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < stations.length; i++) {
        const st = stations[i];
        dummy.position.set(st.x, st.route === 'mrts' ? 14 * wuPerM + 8 : 8, st.z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        stInst.setMatrixAt(i, dummy.matrix);
      }
      stInst.instanceMatrix.needsUpdate = true;
      stInst.computeBoundingSphere();
      rootGroup.add(stInst);
    }
  }

  // 5. Instanced textured OSM building extrusions with per-building Madras palette & night glow
  let bldMat: THREE.MeshStandardMaterial | null = null;
  if (bldRaw) {
    const extruded = buildExtrudedOsmBuildings(decodeBuildingsLayer(bldRaw), wuPerM);
    const nonReserved = extruded.filter((b) => !b.useReservedCustomLandmark);
    if (nonReserved.length > 0) {
      buildingCount = nonReserved.length;
      const boxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
      bldMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xffffff,
          map: facadeTexs?.map ?? undefined,
          emissive: 0xffd599,
          emissiveMap: facadeTexs?.emissiveMap ?? undefined,
          emissiveIntensity: 0.55,
          roughness: 0.78,
          metalness: 0.12,
        })
      );
      const inst = new THREE.InstancedMesh(boxGeo, bldMat, nonReserved.length);
      const dummy = new THREE.Object3D();
      const col = new THREE.Color();
      const madrasPalette = [
        0xd9ccb8, // sandstone cream
        0xcfa987, // terracotta ochre
        0xb9937e, // weathered brick
        0xdfe2e0, // monsoon plaster white
        0xb8c7c2, // pastel coastal mint
        0xccb99a, // heritage lime yellow
        0x9bb0c4, // modern commercial glass
      ];
      for (let i = 0; i < nonReserved.length; i++) {
        const b = nonReserved[i];
        dummy.position.set(b.cx, b.groundY + b.heightWu * 0.5, b.cz);
        dummy.scale.set(b.w, b.heightWu, b.d);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        const h = b.levels >= 8 ? 6 : Math.floor(seededRand(i * 3.71) * 6);
        col.setHex(madrasPalette[h]);
        inst.setColorAt(i, col);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.computeBoundingSphere();
      rootGroup.add(inst);
    }
  }

  // 6. Iconic 3D architectural landmarks at their true OSM coordinates
  const landmarkEntries = Object.entries(meta.landmarks ?? {});
  const beaconMeshes: THREE.Mesh[] = [];
  for (let i = 0; i < landmarkEntries.length; i++) {
    const [id, lm] = landmarkEntries[i];
    const { group, beaconMesh } = buildLandmarkModel(id, trackGeo, trackMat);
    group.position.set(lm.x, 0, lm.z);
    rootGroup.add(group);
    if (beaconMesh) beaconMeshes.push(beaconMesh);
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
    if (oceanTex) {
      oceanTex.offset.x = (worldTime * 0.015) % 1;
      oceanTex.offset.y = (worldTime * 0.008) % 1;
    }
    if (bldMat) {
      bldMat.emissiveIntensity = 0.06 + Math.max(0, Math.min(1, nightLightStrength)) * 0.9;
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
        const prog = ((a.t + (worldTime * a.speedWuPerSec) / segLen) % 1 + 1) % 1;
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
    landmarkCount: landmarkEntries.length,
    waterPolyCount,
    parkCount,
  });

  const dispose = (): void => {
    scene.remove(rootGroup);
    for (const g of trackedGeos) g.dispose();
    for (const m of trackedMats) m.dispose();
    for (const t of trackedTexs) t.dispose();
  };

  return {
    rootGroup,
    floatingOrigin,
    quadtree,
    meta,
    setMacroMode,
    getTelemetry,
    updateFocus,
    updateAnimation,
    dispose,
  };
}
