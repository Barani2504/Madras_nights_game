import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import {
  GROUND_FLOOR_HEIGHT_M,
  PARAPET_HEIGHT_M,
  GEOJSON_LAYER_Y,
  computeMiterNormals,
  detFloat01,
  parseChennaiGeoJsonSlice,
  type ParsedGeoJsonBuilding,
  type ParsedGeoJsonRoad,
  type Point2M,
  type RawGeoJsonCollection,
} from '../world/chennaiGeoJsonCore';
import { createChennaiGeoJsonMaterials } from './chennaiGeoJsonTextures';

/**
 * chennaiGeoJsonCityBuilder.ts — Three.js Real OpenStreetMap GeoJSON City Builder
 *
 * Builds strictly from `data/chennai_slice.geojson`:
 *  - Equirectangular local metres (East = +X, North = -Z) partitioned into 200m × 200m chunks
 *  - Miter-clamped road ribbons (clamp <= 2.0), raised sidewalks w/ beveled curbs, medians, dashes
 *  - Sloped Marina Beach sand strip east of Kamarajar Salai + promenade wall + Bay of Bengal plane
 *  - 3-material buildings (ground shopfront/plaster, warm plaster upper w/ ~30% lit windows, roof + parapet + tanks)
 *  - Branching low-poly glTF trees (`coconut_palm.glb`, `neem_tree.glb`) + sodium streetlamps every 28 m
 *  - Blue-hour distance fog (180m -> 420m) — never drops to pitch-black sky
 */

export interface ChennaiGeoJsonBuildResult {
  group: THREE.Group;
  originLon: number;
  originLat: number;
  roadSegmentsBuilt: number;
  buildingsValid: number;
  buildingsSkipped: number;
  chunkCount: number;
  streetlampCount: number;
  palmCount: number;
  neemCount: number;
  dispose: () => void;
}

class MeshAcc {
  pos: number[] = [];
  nrm: number[] = [];
  uv: number[] = [];
  col: number[] = [];

  addTri(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    nx: number, ny: number, nz: number,
    u0: number, v0: number, u1: number, v1: number, u2: number, v2: number,
    r: number, g: number, b: number
  ): void {
    this.pos.push(ax, ay, az, bx, by, bz, cx, cy, cz);
    this.nrm.push(nx, ny, nz, nx, ny, nz, nx, ny, nz);
    this.uv.push(u0, v0, u1, v1, u2, v2);
    this.col.push(r, g, b, r, g, b, r, g, b);
  }

  addQuad(
    ax: number, ay: number, az: number,
    bx: number, by: number, bz: number,
    cx: number, cy: number, cz: number,
    dx: number, dy: number, dz: number,
    nx: number, ny: number, nz: number,
    uMax: number, vMax: number,
    r: number, g: number, b: number
  ): void {
    this.addTri(ax, ay, az, bx, by, bz, cx, cy, cz, nx, ny, nz, 0, vMax, uMax, vMax, uMax, 0, r, g, b);
    this.addTri(ax, ay, az, cx, cy, cz, dx, dy, dz, nx, ny, nz, 0, vMax, uMax, 0, 0, 0, r, g, b);
  }

  toGeometry(): THREE.BufferGeometry | null {
    if (this.pos.length === 0) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

function appendRibbon(
  acc: MeshAcc,
  pts: readonly Point2M[],
  miters: readonly Point2M[],
  latCenter: number,
  halfW: number,
  yIn: number,
  yOut: number,
  r: number,
  g: number,
  b: number
): void {
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const m0 = miters[i];
    const m1 = miters[i + 1];
    const l0x = p0.x + m0.x * (latCenter - halfW);
    const l0z = p0.z + m0.z * (latCenter - halfW);
    const r0x = p0.x + m0.x * (latCenter + halfW);
    const r0z = p0.z + m0.z * (latCenter + halfW);
    const l1x = p1.x + m1.x * (latCenter - halfW);
    const l1z = p1.z + m1.z * (latCenter - halfW);
    const r1x = p1.x + m1.x * (latCenter + halfW);
    const r1z = p1.z + m1.z * (latCenter + halfW);
    const segLen = Math.hypot(p1.x - p0.x, p1.z - p0.z) / 8;
    acc.addQuad(
      l0x, yIn, l0z, r0x, yOut, r0z, r1x, yOut, r1z, l1x, yIn, l1z,
      0, 1, 0, Math.max(0.25, segLen), 1, r, g, b
    );
  }
}

function appendWall(
  acc: MeshAcc,
  p0: Point2M,
  p1: Point2M,
  y0: number,
  y1: number,
  uMax: number,
  vMax: number,
  r: number,
  g: number,
  b: number
): void {
  const dx = p1.x - p0.x;
  const dz = p1.z - p0.z;
  const len = Math.hypot(dx, dz);
  if (len < 0.2) return;
  const nx = -dz / len;
  const nz = dx / len;
  acc.addQuad(
    p0.x, y0, p0.z, p1.x, y0, p1.z, p1.x, y1, p1.z, p0.x, y1, p0.z,
    nx, 0, nz, uMax, vMax, r, g, b
  );
}

function appendRoofBox(acc: MeshAcc, cx: number, y0: number, cz: number, w: number, h: number, d: number, r: number, g: number, b: number): void {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const y1 = y0 + h;
  const c0 = { x: cx - hw, z: cz - hd };
  const c1 = { x: cx + hw, z: cz - hd };
  const c2 = { x: cx + hw, z: cz + hd };
  const c3 = { x: cx - hw, z: cz + hd };
  appendWall(acc, c0, c1, y0, y1, 1, 1, r, g, b);
  appendWall(acc, c1, c2, y0, y1, 1, 1, r, g, b);
  appendWall(acc, c2, c3, y0, y1, 1, 1, r, g, b);
  appendWall(acc, c3, c0, y0, y1, 1, 1, r, g, b);
  acc.addQuad(c0.x, y1, c0.z, c1.x, y1, c1.z, c2.x, y1, c2.z, c3.x, y1, c3.z, 0, 1, 0, 1, 1, r, g, b);
}

/** Applies the required blue-hour linear fog (180m -> 420m) so sky/horizon never drops to pitch black. */
export function applyBlueHourFog(scene: THREE.Scene): void {
  scene.fog = new THREE.Fog(0x283e5e, 180, 420);
}

export function buildChennaiGeoJsonCity(
  fc: RawGeoJsonCollection,
  options?: { treeBaseUrl?: string; loadTrees?: boolean }
): ChennaiGeoJsonBuildResult {
  const parsed = parseChennaiGeoJsonSlice(fc);
  const mats = createChennaiGeoJsonMaterials();
  const group = new THREE.Group();
  group.name = 'ChennaiGeoJsonCityRoot';

  const geosToDispose: THREE.BufferGeometry[] = [];
  const registerMesh = (parent: THREE.Group, name: string, acc: MeshAcc, mat: THREE.Material) => {
    const g = acc.toGeometry();
    if (!g) return;
    geosToDispose.push(g);
    const m = new THREE.Mesh(g, mat);
    m.name = name;
    parent.add(m);
  };

  // Base ground terrain strictly at y = 0.00m (west of beach strip)
  const groundGeo = new THREE.PlaneGeometry(6400, 3200);
  groundGeo.rotateX(-Math.PI / 2);
  geosToDispose.push(groundGeo);
  const groundMat = new THREE.MeshStandardMaterial({ color: 0x262a2e, roughness: 0.96, metalness: 0 });
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.set(-3160, GEOJSON_LAYER_Y.ground, 0);
  group.add(groundMesh);

  // Bucket roads & buildings by 200m × 200m spatial chunk
  const roadByChunk = new Map<string, ParsedGeoJsonRoad[]>();
  const bldByChunk = new Map<string, ParsedGeoJsonBuilding[]>();
  for (const r of parsed.roads) {
    let arr = roadByChunk.get(r.chunkKey);
    if (!arr) { arr = []; roadByChunk.set(r.chunkKey, arr); }
    arr.push(r);
  }
  for (const b of parsed.buildings) {
    let arr = bldByChunk.get(b.chunkKey);
    if (!arr) { arr = []; bldByChunk.set(b.chunkKey, arr); }
    arr.push(b);
  }

  const lampPositions: THREE.Vector3[] = [];
  const neemPositions: THREE.Vector3[] = [];
  const palmPositions: THREE.Vector3[] = [];

  for (const ck of parsed.chunkKeys) {
    const chunkGrp = new THREE.Group();
    chunkGrp.name = `Chunk200_${ck}`;
    group.add(chunkGrp);

    const chunkRoads = roadByChunk.get(ck);
    if (chunkRoads) {
      const accAsph = new MeshAcc();
      const accSw = new MeshAcc();
      const accMed = new MeshAcc();
      const accMark = new MeshAcc();
      for (const rd of chunkRoads) {
        const halfR = rd.spec.carriagewayM * 0.5;
        const miters = computeMiterNormals(rd.points);
        appendRibbon(accAsph, rd.points, miters, 0, halfR, GEOJSON_LAYER_Y.asphalt, GEOJSON_LAYER_Y.asphalt, 1, 1, 1);
        for (const side of [-1, 1]) {
          const edge = side * halfR;
          // Beveled curb lip + raised sidewalk
          appendRibbon(accSw, rd.points, miters, edge + side * 0.11, 0.11, side < 0 ? GEOJSON_LAYER_Y.sidewalk : GEOJSON_LAYER_Y.asphalt, side < 0 ? GEOJSON_LAYER_Y.asphalt : GEOJSON_LAYER_Y.sidewalk, 0.34, 0.35, 0.36);
          appendRibbon(accSw, rd.points, miters, edge + side * (0.22 + rd.spec.sidewalkM * 0.5), rd.spec.sidewalkM * 0.5, GEOJSON_LAYER_Y.sidewalk, GEOJSON_LAYER_Y.sidewalk, 0.44, 0.44, 0.42);
        }
        if (rd.spec.medianM > 0) {
          appendRibbon(accMed, rd.points, miters, 0, rd.spec.medianM * 0.5, GEOJSON_LAYER_Y.median, GEOJSON_LAYER_Y.median, 1, 1, 1);
        }
        // Dashed lane markings (y=+0.045m), lamps every 28m, neem trees every 36m
        let distAcc = 0;
        let nextLamp = 14;
        let nextTree = 20;
        for (let i = 0; i < rd.points.length - 1; i++) {
          const a = rd.points[i];
          const b = rd.points[i + 1];
          const dx = b.x - a.x;
          const dz = b.z - a.z;
          const sl = Math.hypot(dx, dz);
          if (sl < 0.2) continue;
          const ux = dx / sl;
          const uz = dz / sl;
          const nx = -uz;
          const nz = ux;
          for (let d = 0; d < sl; d += 3.5) {
            if ((distAcc + d) % 7 < 3.5) {
              const d1 = Math.min(sl, d + 3.0);
              const offsets = rd.spec.medianM > 0 ? [-halfR * 0.5, halfR * 0.5] : [0];
              for (const lo of offsets) {
                const p0x = a.x + ux * d + nx * lo;
                const p0z = a.z + uz * d + nz * lo;
                const p1x = a.x + ux * d1 + nx * lo;
                const p1z = a.z + uz * d1 + nz * lo;
                accMark.addQuad(
                  p0x - nx * 0.1, GEOJSON_LAYER_Y.markings, p0z - nz * 0.1,
                  p0x + nx * 0.1, GEOJSON_LAYER_Y.markings, p0z + nz * 0.1,
                  p1x + nx * 0.1, GEOJSON_LAYER_Y.markings, p1z + nz * 0.1,
                  p1x - nx * 0.1, GEOJSON_LAYER_Y.markings, p1z - nz * 0.1,
                  0, 1, 0, 1, 1, 0.85, 0.82, 0.70
                );
              }
            }
          }
          if (rd.spec.cls === 'primary' || rd.spec.cls === 'secondary') {
            while (nextLamp <= distAcc + sl) {
              const t = nextLamp - distAcc;
              const lat = rd.spec.medianM > 0 ? 0 : halfR + 1.0;
              lampPositions.push(new THREE.Vector3(a.x + ux * t + nx * lat, rd.spec.medianM > 0 ? GEOJSON_LAYER_Y.median : GEOJSON_LAYER_Y.sidewalk, a.z + uz * t + nz * lat));
              nextLamp += 28;
            }
            while (nextTree <= distAcc + sl) {
              const t = nextTree - distAcc;
              const side = Math.floor(nextTree) % 2 === 0 ? 1 : -1;
              neemPositions.push(new THREE.Vector3(a.x + ux * t + nx * side * (halfR + 1.6), GEOJSON_LAYER_Y.sidewalk, a.z + uz * t + nz * side * (halfR + 1.6)));
              nextTree += 36;
            }
          }
          distAcc += sl;
        }
      }
      registerMesh(chunkGrp, 'Asphalt', accAsph, mats.asphalt);
      registerMesh(chunkGrp, 'SidewalksCurbs', accSw, mats.sidewalk);
      registerMesh(chunkGrp, 'Medians', accMed, mats.median);
      registerMesh(chunkGrp, 'Markings', accMark, mats.markings);
    }

    const chunkBlds = bldByChunk.get(ck);
    if (chunkBlds) {
      const accGfComm = new MeshAcc();
      const accGfRes = new MeshAcc();
      const accUp = new MeshAcc();
      const accRf = new MeshAcc();
      for (const b of chunkBlds) {
        const gfH = Math.min(GROUND_FLOOR_HEIGHT_M, b.heightM);
        const plaster = new THREE.Color(b.plasterHex);
        const gfResCol = plaster.clone().multiplyScalar(0.75);
        const rings = [b.outer, ...b.holes];
        for (let ri = 0; ri < rings.length; ri++) {
          const ring = rings[ri];
          for (let i = 0; i < ring.length; i++) {
            const p0 = ring[i];
            const p1 = ring[(i + 1) % ring.length];
            const elen = Math.hypot(p1.x - p0.x, p1.z - p0.z);
            if (b.nearMajorRoad) {
              appendWall(accGfComm, p0, p1, 0, gfH, Math.max(0.5, elen / 6), 1, 1, 1, 1);
            } else {
              appendWall(accGfRes, p0, p1, 0, gfH, 1, 1, gfResCol.r, gfResCol.g, gfResCol.b);
            }
            if (b.heightM > gfH + 0.5) {
              appendWall(accUp, p0, p1, gfH, b.heightM, Math.max(0.5, elen / 10), (b.heightM - gfH) / 12, plaster.r, plaster.g, plaster.b);
            }
            if (ri === 0) {
              appendWall(accRf, p0, p1, b.heightM, b.heightM + PARAPET_HEIGHT_M, 1, 1, 0.34, 0.35, 0.34);
            }
          }
        }
        // Roof slab triangulation respecting inner courtyard holes
        const contour = b.outer.map((p) => new THREE.Vector2(p.x, p.z));
        const holes2 = b.holes.map((hr) => hr.map((p) => new THREE.Vector2(p.x, p.z)));
        const flat = [...contour];
        for (const h of holes2) flat.push(...h);
        const tris = THREE.ShapeUtils.triangulateShape(contour, holes2);
        for (const [ia, ib, ic] of tris) {
          const a = flat[ia];
          const bb = flat[ib];
          const c = flat[ic];
          accRf.addTri(a.x, b.heightM, a.y, bb.x, b.heightM, bb.y, c.x, b.heightM, c.y, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0.38, 0.39, 0.38);
        }
        // 1–2 rooftop water tank / stairwell boxes
        appendRoofBox(accRf, b.centroid.x, b.heightM, b.centroid.z, 2.2, 2.1, 2.2, 0.44, 0.44, 0.42);
        if (detFloat01(b.id, 19) > 0.4) {
          appendRoofBox(accRf, b.centroid.x + 2.6, b.heightM, b.centroid.z - 1.4, 1.2, 1.35, 1.2, 0.20, 0.24, 0.28);
        }
      }
      registerMesh(chunkGrp, 'BldGroundCommercial', accGfComm, mats.groundCommercial);
      registerMesh(chunkGrp, 'BldGroundResidential', accGfRes, mats.groundResidential);
      registerMesh(chunkGrp, 'BldUpperPlaster', accUp, mats.upperPlaster);
      registerMesh(chunkGrp, 'BldRoofParapet', accRf, mats.roofConcrete);
    }
  }

  // Sloped Marina Beach sand strip + promenade curb wall + Bay of Bengal water plane
  for (const ring of parsed.beachPolygons) {
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of ring) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.z < minZ) minZ = p.z;
      if (p.z > maxZ) maxZ = p.z;
    }
    const spanX = Math.max(1, maxX - minX);
    const contour = ring.map((p) => new THREE.Vector2(p.x, p.z));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    const accSand = new MeshAcc();
    for (const [ia, ib, ic] of tris) {
      const a = contour[ia], bb = contour[ib], c = contour[ic];
      const ya = THREE.MathUtils.lerp(GEOJSON_LAYER_Y.sidewalk, -0.32, (a.x - minX) / spanX);
      const yb = THREE.MathUtils.lerp(GEOJSON_LAYER_Y.sidewalk, -0.32, (bb.x - minX) / spanX);
      const yc = THREE.MathUtils.lerp(GEOJSON_LAYER_Y.sidewalk, -0.32, (c.x - minX) / spanX);
      accSand.addTri(a.x, ya, a.y, bb.x, yb, bb.y, c.x, yc, c.y, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 1, 1);
    }
    registerMesh(group, 'MarinaBeachSand', accSand, mats.sand);

    // Continuous promenade curb wall along western edge separating road sidewalk from sand
    const westEdge = ring.filter((p) => p.x < minX + spanX * 0.25).sort((a, b) => a.z - b.z);
    if (westEdge.length >= 2) {
      const accWall = new MeshAcc();
      for (let i = 0; i < westEdge.length - 1; i++) {
        appendWall(accWall, westEdge[i], westEdge[i + 1], GEOJSON_LAYER_Y.sidewalk, 0.78, 1, 1, 0.62, 0.60, 0.56);
      }
      registerMesh(group, 'MarinaPromenadeWall', accWall, mats.roofConcrete);
    }

    // Bay of Bengal water east of shoreline
    const seaGeo = new THREE.PlaneGeometry(2400, 3200);
    seaGeo.rotateX(-Math.PI / 2);
    geosToDispose.push(seaGeo);
    const sea = new THREE.Mesh(seaGeo, mats.water);
    sea.position.set(maxX + 1150, -0.35, (minZ + maxZ) * 0.5);
    group.add(sea);

    for (let r = 0; r < 24; r++) {
      const z = THREE.MathUtils.lerp(minZ + 20, maxZ - 20, r / 23);
      for (const frac of [0.14, 0.42]) {
        const x = THREE.MathUtils.lerp(minX + 12, maxX - 32, frac);
        const y = THREE.MathUtils.lerp(GEOJSON_LAYER_Y.sidewalk, -0.32, (x - minX) / spanX);
        palmPositions.push(new THREE.Vector3(x, y, z));
      }
    }
  }

  // Warm sodium-style streetlamps every 28 m (InstancedMesh poles + amber heads)
  if (lampPositions.length > 0) {
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.13, 7.4, 6);
    const headGeo = new THREE.BoxGeometry(0.55, 0.18, 0.34);
    geosToDispose.push(poleGeo, headGeo);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x3b424c, roughness: 0.55, metalness: 0.65 });
    const headMat = new THREE.MeshStandardMaterial({ color: 0xffcc70, emissive: 0xffb347, emissiveIntensity: 1.5 });
    const poles = new THREE.InstancedMesh(poleGeo, poleMat, lampPositions.length);
    const heads = new THREE.InstancedMesh(headGeo, headMat, lampPositions.length);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < lampPositions.length; i++) {
      const lp = lampPositions[i];
      dummy.position.set(lp.x, lp.y + 3.7, lp.z);
      dummy.updateMatrix();
      poles.setMatrixAt(i, dummy.matrix);
      dummy.position.set(lp.x, lp.y + 7.45, lp.z);
      dummy.updateMatrix();
      heads.setMatrixAt(i, dummy.matrix);
    }
    group.add(poles, heads);
  }

  // Optional browser load of branching low-poly glTF trees (coconut_palm.glb, neem_tree.glb)
  if (options?.loadTrees && typeof window !== 'undefined') {
    const base = (options.treeBaseUrl ?? './models/trees').replace(/\/$/, '');
    const loader = new GLTFLoader();
    const mountTrees = (file: string, pts: THREE.Vector3[], cap: number) => {
      if (pts.length === 0) return;
      loader.load(`${base}/${file}`, (gltf) => {
        const count = Math.min(pts.length, cap);
        for (let i = 0; i < count; i++) {
          const clone = gltf.scene.clone(true);
          const key = `${file}_${i}`;
          clone.position.copy(pts[i]);
          clone.rotation.y = detFloat01(key, 1) * Math.PI * 2;
          clone.scale.setScalar(0.85 + detFloat01(key, 2) * 0.35);
          group.add(clone);
        }
      });
    };
    mountTrees('coconut_palm.glb', palmPositions, 120);
    mountTrees('neem_tree.glb', neemPositions, 220);
  }

  console.info(
    `[ChennaiGeoJsonCity] origin=(${parsed.originLon.toFixed(5)}, ${parsed.originLat.toFixed(5)}) ` +
      `roads=${parsed.roadSegmentCount} blds_valid=${parsed.buildings.length} blds_skipped=${parsed.buildingsSkipped} ` +
      `chunks_200m=${parsed.chunkKeys.length} lamps=${lampPositions.length} palms=${palmPositions.length} neems=${neemPositions.length}`
  );

  return {
    group,
    originLon: parsed.originLon,
    originLat: parsed.originLat,
    roadSegmentsBuilt: parsed.roadSegmentCount,
    buildingsValid: parsed.buildings.length,
    buildingsSkipped: parsed.buildingsSkipped,
    chunkCount: parsed.chunkKeys.length,
    streetlampCount: lampPositions.length,
    palmCount: palmPositions.length,
    neemCount: neemPositions.length,
    dispose: () => {
      for (const g of geosToDispose) g.dispose();
      groundMat.dispose();
      mats.dispose();
    },
  };
}

/** Convenience browser loader fetching `./data/chennai_slice.geojson` and mounting glTF trees. */
export async function loadChennaiGeoJsonCityFromUrl(
  url = './data/chennai_slice.geojson',
  treeBaseUrl = './models/trees'
): Promise<ChennaiGeoJsonBuildResult> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch GeoJSON slice '${url}': HTTP ${res.status}`);
  }
  const fc = (await res.json()) as RawGeoJsonCollection;
  return buildChennaiGeoJsonCity(fc, { loadTrees: true, treeBaseUrl });
}
