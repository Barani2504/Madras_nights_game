import * as THREE from 'three';
import {
  type ChennaiGeoMeta,
  decodeBuildingsLayer,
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
 * chennaiGeoRenderer.ts — Real Greater Chennai Macro Layer Renderer (Swept Ribbons + Rail LOD)
 *
 * Streams and renders the full Chennai Corporation open geodata (`public/geo/*.bin`):
 *   - Grounded GCC landmass polygon + Bay of Bengal ocean plane
 *   - Boundary silhouette perimeter line (Tier 3 visible across 42 × 21 km)
 *   - Cooum River, Adyar River, Buckingham Canal & Bay of Bengal coastline water ribbons
 *   - OSM highway hierarchy ribbons (`arterial` 18–24 m, `collector` 12–14 m, `local` 6–8 m)
 *   - OSM railway tracks with `evaluateRailLodTier` (full / ribbon / hairline)
 *   - Instanced OSM building extrusions (capped at 15 floors outside core, terrain-snapped)
 *   - OSM-matched landmark plinths & beacons (Kapaleeshwarar, Marina Beach, Egmore, Guindy, OMR, George Town)
 *   - Floating-origin offset rebasing every ~10,000 wu to preserve GPU float32 precision.
 *
 * Budget target: < 25 additional draw calls for the entire macro city overlay.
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
}

export interface ChennaiMacroLayerController {
  readonly rootGroup: THREE.Group;
  readonly floatingOrigin: FloatingOriginState;
  readonly quadtree: WorldQuadtree;
  readonly meta: ChennaiGeoMeta;
  setMacroMode: (enabled: boolean) => void;
  getTelemetry: () => ChennaiMacroTelemetry;
  updateFocus: (focusX: number, focusZ: number) => void;
  dispose: () => void;
}

function buildSweptPolylineRibbon(
  lines: readonly { points: Float32Array; pointCount: number; halfWidthWu: number }[],
  yOffset: number
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];
  for (let li = 0; li < lines.length; li++) {
    const ln = lines[li];
    const n = ln.pointCount;
    if (n < 2) continue;
    const hw = ln.halfWidthWu;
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
      positions.push(x - rx * hw, yOffset, z - rz * hw);
      positions.push(x + rx * hw, yOffset, z + rz * hw);
      if (i < n - 1) {
        const v0 = base + i * 2;
        // Counter-clockwise +Y upward winding so ribbons are never back-face culled from above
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
 * Loads `public/geo/` MNG1 binary layers asynchronously and builds a low-draw-call
 * macro city group anchored via a floating origin. Safe offline (returns null if absent).
 */
export async function loadChennaiMacroLayer(
  scene: THREE.Scene,
  baseUrl = './geo'
): Promise<ChennaiMacroLayerController | null> {
  const meta = await fetchChennaiGeoMeta(baseUrl);
  if (!meta) return null;

  const [roadsRaw, bldRaw, waterRaw, railRaw] = await Promise.all([
    fetchMng1Layer(`${baseUrl}/roads.bin`),
    fetchMng1Layer(`${baseUrl}/buildings.bin`),
    fetchMng1Layer(`${baseUrl}/water.bin`),
    fetchMng1Layer(`${baseUrl}/rail.bin`),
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

  // 1. Greater Chennai Corporation landmass, Bay of Bengal ocean & boundary silhouette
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
    const landMat = trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x242e3a,
        roughness: 0.95,
        metalness: 0.03,
        side: THREE.DoubleSide,
      })
    );
    const landMesh = new THREE.Mesh(landGeo, landMat);
    landMesh.position.y = -1.2;
    // Macro landmass skips per-pixel CSM shadow receiving to avoid grazing-angle dawn banding
    landMesh.receiveShadow = false;
    rootGroup.add(landMesh);
  }
  // Bay of Bengal ocean plane extending far beyond Chennai's eastern coastline
  const seaGeo = trackGeo(new THREE.PlaneGeometry(160_000, 160_000));
  seaGeo.rotateX(-Math.PI / 2);
  const seaMat = trackMat(
    new THREE.MeshStandardMaterial({ color: 0x072b42, roughness: 0.28, metalness: 0.45 })
  );
  const seaMesh = new THREE.Mesh(seaGeo, seaMat);
  seaMesh.position.set(22_000, -2.8, 0);
  rootGroup.add(seaMesh);

  if (bPts.length >= 6) {
    const bGeo = trackGeo(new THREE.BufferGeometry());
    bGeo.setAttribute('position', new THREE.Float32BufferAttribute(bPts, 3));
    const bMat = trackMat(new THREE.LineBasicMaterial({ color: 0x00e5ff, transparent: true, opacity: 0.72 }));
    rootGroup.add(new THREE.Line(bGeo, bMat));
  }

  let roadCount = 0;
  let buildingCount = 0;
  let stationCount = 0;

  // 2. Water bodies (Cooum, Adyar, Buckingham Canal, Bay of Bengal coastline)
  if (waterRaw) {
    const waterFeats = decodeWaterLayer(waterRaw);
    const riverLines = waterFeats
      .filter((w) => w.kind === 'river' || w.kind === 'canal')
      .map((w) => ({
        points: w.points,
        pointCount: w.pointCount,
        halfWidthWu: (w.kind === 'river' ? 28 : 12) * wuPerM,
      }));
    if (riverLines.length > 0) {
      const rGeo = trackGeo(buildSweptPolylineRibbon(riverLines, 0.9));
      const rMat = trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x1b7ea8,
          emissive: 0x083344,
          emissiveIntensity: 0.35,
          roughness: 0.22,
          metalness: 0.4,
          side: THREE.DoubleSide,
        })
      );
      rootGroup.add(new THREE.Mesh(rGeo, rMat));
    }
    const coastLines = waterFeats
      .filter((w) => w.kind === 'coastline')
      .map((w) => ({
        points: w.points,
        pointCount: w.pointCount,
        halfWidthWu: 10 * wuPerM,
      }));
    if (coastLines.length > 0) {
      const cGeo = trackGeo(buildSweptPolylineRibbon(coastLines, 1.3));
      const cMat = trackMat(
        new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide })
      );
      rootGroup.add(new THREE.Mesh(cGeo, cMat));
    }
  }

  // 3. Road hierarchy ribbons (3 batched draw calls: arterial, collector, local)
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
    const classStyles = {
      arterial: { color: 0x7a8899, emissive: 0x222933, y: 3.2 },
      collector: { color: 0x566272, emissive: 0x161b22, y: 2.2 },
      local: { color: 0x3f4a58, emissive: 0x0f1419, y: 1.4 },
    } as const;
    for (const cls of ['arterial', 'collector', 'local'] as const) {
      const list = byClass[cls];
      if (list.length === 0) continue;
      const geo = trackGeo(
        buildSweptPolylineRibbon(
          list.map((r) => ({
            points: r.points,
            pointCount: r.pointCount,
            halfWidthWu: Math.max(r.widthMeters * 0.55, cls === 'arterial' ? 12 : cls === 'collector' ? 8 : 4.5) * wuPerM,
          })),
          classStyles[cls].y
        )
      );
      const mat = trackMat(
        new THREE.MeshStandardMaterial({
          color: classStyles[cls].color,
          emissive: classStyles[cls].emissive,
          emissiveIntensity: 0.35,
          roughness: 0.84,
          metalness: 0.05,
          side: THREE.DoubleSide,
        })
      );
      rootGroup.add(new THREE.Mesh(geo, mat));
    }
  }

  // 4. Railway ribbons with route colors & Rail LOD toggle
  const railGroups: Array<{ group: THREE.Group; cx: number; cz: number }> = [];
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
      const p0 = list[0]?.points;
      railGroups.push({
        group: rg,
        cx: p0 ? p0[0] : 0,
        cz: p0 ? p0[1] : 0,
      });
      rootGroup.add(rg);
    }
  }

  // 5. Instanced OSM building extrusions (1 draw call for entire extracted city!)
  if (bldRaw) {
    const extruded = buildExtrudedOsmBuildings(decodeBuildingsLayer(bldRaw), wuPerM);
    const nonReserved = extruded.filter((b) => !b.useReservedCustomLandmark);
    if (nonReserved.length > 0) {
      buildingCount = nonReserved.length;
      const boxGeo = trackGeo(new THREE.BoxGeometry(1, 1, 1));
      const boxMat = trackMat(
        new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.85, metalness: 0.08 })
      );
      const inst = new THREE.InstancedMesh(boxGeo, boxMat, nonReserved.length);
      const dummy = new THREE.Object3D();
      for (let i = 0; i < nonReserved.length; i++) {
        const b = nonReserved[i];
        dummy.position.set(b.cx, b.heightWu * 0.5, b.cz);
        dummy.scale.set(b.w, b.heightWu, b.d);
        dummy.rotation.set(0, 0, 0);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
      }
      inst.instanceMatrix.needsUpdate = true;
      inst.computeBoundingSphere();
      rootGroup.add(inst);
    }
  }

  // 6. Real OSM-matched landmark plinths & beacons (Kapaleeshwarar, Marina Beach, Egmore, Guindy, OMR, George Town)
  const landmarkEntries = Object.entries(meta.landmarks ?? {});
  if (landmarkEntries.length > 0) {
    const plinthGeo = trackGeo(new THREE.CylinderGeometry(42, 54, 18, 12));
    const spireGeo = trackGeo(new THREE.CylinderGeometry(6, 16, 180, 8));
    const plinthMat = trackMat(
      new THREE.MeshStandardMaterial({ color: 0xd9a13b, roughness: 0.45, metalness: 0.45 })
    );
    const spireMat = trackMat(
      new THREE.MeshBasicMaterial({ color: 0xffd166, transparent: true, opacity: 0.78 })
    );
    for (let i = 0; i < landmarkEntries.length; i++) {
      const [id, lm] = landmarkEntries[i];
      const grp = new THREE.Group();
      grp.name = `chennai_landmark_${id}`;
      grp.position.set(lm.x, 0, lm.z);
      const plinth = new THREE.Mesh(plinthGeo, plinthMat);
      plinth.position.y = 9;
      const spire = new THREE.Mesh(spireGeo, spireMat);
      spire.position.y = 108;
      grp.add(plinth, spire);
      rootGroup.add(grp);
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
      const distM = Math.hypot(rg.cx - focusX, rg.cz - focusZ) / wuPerM;
      const tier = evaluateRailLodTier(distM);
      rg.group.visible = tier <= 2;
      rg.group.scale.y = tier === 0 ? 1.0 : tier === 1 ? 0.8 : 0.45;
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
  });

  const dispose = (): void => {
    scene.remove(rootGroup);
    for (const g of trackedGeos) g.dispose();
    for (const m of trackedMats) m.dispose();
  };

  return { rootGroup, floatingOrigin, quadtree, meta, setMacroMode, getTelemetry, updateFocus, dispose };
}
