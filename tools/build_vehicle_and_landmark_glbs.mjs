/**
 * tools/build_vehicle_and_landmark_glbs.mjs
 *
 * Builds all 12 functional 1987 Madras vehicle GLBs + 1 static Indo-Saracenic
 * heritage landmark dome GLB (LOD0, LOD1, LOD2 each) directly into `public/models/`
 * matching `src/game/render/assetCatalog.ts` exact metric dimensions, Y-up / +Z forward /
 * ground-pivoted (Y=0) convention, required functional node contracts, and updates
 * `public/models/manifest.json` with `available: true` and exact SHA-256 checksums.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const OUT_DIR = path.resolve(process.cwd(), 'public/models');
const MANIFEST_PATH = path.resolve(OUT_DIR, 'manifest.json');
fs.mkdirSync(OUT_DIR, { recursive: true });

// ---------------------------------------------------------------------------
// Pure Node.js Multi-Node Binary glTF 2.0 (.glb) Serializer
// ---------------------------------------------------------------------------

function normalizeGeo(raw) {
  const g = raw.index ? raw.toNonIndexed() : raw.clone();
  if (!g.attributes.normal) g.computeVertexNormals();
  // Strip unused attributes so mergeGeometries never fails on mismatched attributes
  for (const key of Object.keys(g.attributes)) {
    if (key !== 'position' && key !== 'normal') {
      g.deleteAttribute(key);
    }
  }
  return g;
}

function mergeNormalized(list) {
  const valid = list.filter(Boolean).map(normalizeGeo);
  if (valid.length === 0) return new THREE.BoxGeometry(0.1, 0.1, 0.1);
  const merged = mergeGeometries(valid, false);
  for (const g of valid) g.dispose();
  if (!merged) throw new Error('Failed to merge geometries');
  return merged;
}

function boxAt(w, h, l, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.BoxGeometry(w, h, l);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

/**
 * Tapered / sculpted hull or roof frustum box (great for hoods, windshields, cabins, boats).
 */
function taperedBoxAt(wBot, wTop, h, lBot, lTop, x = 0, y = 0, z = 0, zShiftTop = 0) {
  const g = new THREE.BoxGeometry(1, 1, 1);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const px = pos.getX(i);
    const py = pos.getY(i);
    const pz = pos.getZ(i);
    const isTop = py > 0;
    const nx = px * (isTop ? wTop : wBot) + x;
    const ny = py * h + y;
    const nz = pz * (isTop ? lTop : lBot) + z + (isTop ? zShiftTop : 0);
    pos.setXYZ(i, nx, ny, nz);
  }
  g.computeVertexNormals();
  return g;
}

function cylAt(rTop, rBot, h, segs, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  const g = new THREE.CylinderGeometry(rTop, rBot, h, Math.max(6, segs));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz));
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1));
  g.applyMatrix4(m);
  return g;
}

function sphereAt(r, segW, segH, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1) {
  const g = new THREE.SphereGeometry(r, Math.max(6, segW), Math.max(4, segH));
  const m = new THREE.Matrix4();
  m.compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion(),
    new THREE.Vector3(sx, sy, sz)
  );
  g.applyMatrix4(m);
  return g;
}

/**
 * Builds a realistic centered wheel node geometry (rubber tire + metallic hubcap + spokes)
 * oriented with its rolling axle along local +X (standard for +Z-forward vehicles in glTF).
 * When ModelRegistry rotates the vehicle +90 deg Y into Marina Nights (+X forward), the axle
 * maps cleanly onto local Z so `wheel.rotation.z -= deltaSpin` spins forward/backward cleanly!
 */
function buildWheelPrimitives(radius, width, lod) {
  const radialSegs = lod === 0 ? 18 : lod === 1 ? 12 : 8;
  const tireList = [];
  const rimList = [];

  // Outer rubber tire cylinder (rotated 90 deg Z so cylinder axis is X)
  tireList.push(cylAt(radius, radius, width, radialSegs, 0, 0, 0, 0, 0, Math.PI / 2));

  if (lod === 0) {
    // Beveled tire sidewalls for smooth rounded profile
    const innerR = radius * 0.88;
    tireList.push(cylAt(innerR, radius * 0.99, width * 0.14, radialSegs, width * 0.48, 0, 0, 0, 0, Math.PI / 2));
    tireList.push(cylAt(radius * 0.99, innerR, width * 0.14, radialSegs, -width * 0.48, 0, 0, 0, 0, Math.PI / 2));
  }

  // Metallic wheel rim + hubcap
  const rimR = radius * 0.58;
  rimList.push(cylAt(rimR, rimR, width * 1.04, Math.max(8, radialSegs - 4), 0, 0, 0, 0, 0, Math.PI / 2));
  if (lod <= 1) {
    // Raised chrome center hubcap dome
    rimList.push(cylAt(rimR * 0.48, rimR * 0.56, width * 1.12, 8, 0, 0, 0, 0, 0, Math.PI / 2));
  }

  return [
    { geometry: mergeNormalized(tireList), material: 'tire_rubber' },
    { geometry: mergeNormalized(rimList), material: 'wheel_rim' },
  ];
}

function hexToLinearRgb(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

function makeMaterialTable(palette) {
  const table = [
    {
      key: 'paint_primary',
      name: 'body_paint',
      pbrMetallicRoughness: {
        baseColorFactor: [...hexToLinearRgb(palette.body), 1],
        metallicFactor: palette.metallic ?? 0.24,
        roughnessFactor: palette.roughness ?? 0.30,
      },
    },
    {
      key: 'paint_secondary',
      name: 'body_secondary',
      pbrMetallicRoughness: {
        baseColorFactor: [...hexToLinearRgb(palette.secondary ?? palette.body), 1],
        metallicFactor: 0.14,
        roughnessFactor: 0.42,
      },
    },
    {
      key: 'chrome',
      name: 'chrome_trim',
      pbrMetallicRoughness: {
        baseColorFactor: [0.84, 0.86, 0.90, 1],
        metallicFactor: 0.92,
        roughnessFactor: 0.16,
      },
    },
    {
      key: 'dark_trim',
      name: 'dark_chassis_trim',
      pbrMetallicRoughness: {
        baseColorFactor: [0.06, 0.065, 0.075, 1],
        metallicFactor: 0.18,
        roughnessFactor: 0.78,
      },
    },
    {
      key: 'tire_rubber',
      name: 'tire_rubber',
      pbrMetallicRoughness: {
        baseColorFactor: [0.035, 0.035, 0.04, 1],
        metallicFactor: 0.04,
        roughnessFactor: 0.90,
      },
    },
    {
      key: 'wheel_rim',
      name: 'wheel_rim',
      pbrMetallicRoughness: {
        baseColorFactor: [0.72, 0.74, 0.78, 1],
        metallicFactor: 0.85,
        roughnessFactor: 0.24,
      },
    },
    {
      key: 'glass',
      name: 'glass_windshield',
      pbrMetallicRoughness: {
        baseColorFactor: [0.07, 0.15, 0.22, 0.42],
        metallicFactor: 0.1,
        roughnessFactor: 0.08,
      },
      alphaMode: 'BLEND',
    },
    {
      key: 'headlight',
      name: 'headlight_lamp',
      pbrMetallicRoughness: {
        baseColorFactor: [1.0, 0.96, 0.84, 1],
        metallicFactor: 0.1,
        roughnessFactor: 0.12,
      },
      emissiveFactor: [0.95, 0.88, 0.65],
    },
    {
      key: 'brakelight',
      name: 'brakelight_lamp',
      pbrMetallicRoughness: {
        baseColorFactor: [0.55, 0.04, 0.06, 1],
        metallicFactor: 0.1,
        roughnessFactor: 0.2,
      },
      emissiveFactor: [0.85, 0.08, 0.12],
    },
    {
      key: 'indicator',
      name: 'indicator_lamp',
      pbrMetallicRoughness: {
        baseColorFactor: [0.88, 0.48, 0.05, 1],
        metallicFactor: 0.1,
        roughnessFactor: 0.22,
      },
      emissiveFactor: [0.4, 0.2, 0.02],
    },
    {
      key: 'siren_red',
      name: 'siren_red',
      pbrMetallicRoughness: {
        baseColorFactor: [0.9, 0.08, 0.1, 1],
        metallicFactor: 0.1,
        roughnessFactor: 0.18,
      },
      emissiveFactor: [0.85, 0.08, 0.1],
    },
    {
      key: 'siren_blue',
      name: 'siren_blue',
      pbrMetallicRoughness: {
        baseColorFactor: [0.08, 0.35, 0.95, 1],
        metallicFactor: 0.1,
        roughnessFactor: 0.18,
      },
      emissiveFactor: [0.08, 0.38, 0.95],
    },
    {
      key: 'sandstone',
      name: 'madras_sandstone',
      pbrMetallicRoughness: {
        baseColorFactor: [...hexToLinearRgb(0xb84e39), 1],
        metallicFactor: 0.02,
        roughnessFactor: 0.84,
      },
    },
    {
      key: 'lime_plaster',
      name: 'madras_lime_plaster',
      pbrMetallicRoughness: {
        baseColorFactor: [...hexToLinearRgb(0xe8dec8), 1],
        metallicFactor: 0.02,
        roughnessFactor: 0.78,
      },
    },
    {
      key: 'gilded_brass',
      name: 'temple_gilded_brass',
      pbrMetallicRoughness: {
        baseColorFactor: [...hexToLinearRgb(0xd9a841), 1],
        metallicFactor: 0.88,
        roughnessFactor: 0.24,
      },
    },
  ];
  const indexByKey = new Map();
  table.forEach((m, idx) => indexByKey.set(m.key, idx));
  return { table, indexByKey };
}

/**
 * Serializes a list of named nodes (each with optional translation + primitives[{geometry, material}])
 * into a standards-compliant binary glTF 2.0 (.glb) Buffer.
 */
function exportMultiNodeGlb(rootName, nodeSpecs, palette) {
  const { table, indexByKey } = makeMaterialTable(palette);
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  const meshes = [];
  const nodes = [{ name: `${rootName}_root`, children: [] }];
  let byteOffset = 0;
  let totalTris = 0;

  function appendChunk(buf, target) {
    const pad = (4 - (byteOffset % 4)) % 4;
    if (pad > 0) {
      chunks.push(Buffer.alloc(pad));
      byteOffset += pad;
    }
    const bvIdx = bufferViews.length;
    const bv = { buffer: 0, byteOffset, byteLength: buf.byteLength };
    if (target) bv.target = target;
    bufferViews.push(bv);
    chunks.push(buf);
    byteOffset += buf.byteLength;
    return bvIdx;
  }

  for (const spec of nodeSpecs) {
    const primitives = [];
    for (const prim of spec.primitives) {
      const geo = prim.geometry;
      const posAttr = geo.attributes.position;
      const normAttr = geo.attributes.normal;
      const vCount = posAttr.count;
      const posArr = new Float32Array(vCount * 3);
      const normArr = new Float32Array(vCount * 3);

      let minX = Infinity, minY = Infinity, minZ = Infinity;
      let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
      for (let i = 0; i < vCount; i++) {
        const x = posAttr.getX(i);
        const y = posAttr.getY(i);
        const z = posAttr.getZ(i);
        posArr[i * 3] = x;
        posArr[i * 3 + 1] = y;
        posArr[i * 3 + 2] = z;
        if (x < minX) minX = x;
        if (y < minY) minY = y;
        if (z < minZ) minZ = z;
        if (x > maxX) maxX = x;
        if (y > maxY) maxY = y;
        if (z > maxZ) maxZ = z;
        normArr[i * 3] = normAttr.getX(i);
        normArr[i * 3 + 1] = normAttr.getY(i);
        normArr[i * 3 + 2] = normAttr.getZ(i);
      }

      const bvPos = appendChunk(Buffer.from(posArr.buffer), 34962);
      const bvNorm = appendChunk(Buffer.from(normArr.buffer), 34962);

      const accPos = accessors.length;
      accessors.push({
        bufferView: bvPos,
        componentType: 5126,
        count: vCount,
        type: 'VEC3',
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      });
      const accNorm = accessors.length;
      accessors.push({
        bufferView: bvNorm,
        componentType: 5126,
        count: vCount,
        type: 'VEC3',
      });

      const primJson = {
        attributes: { POSITION: accPos, NORMAL: accNorm },
        material: indexByKey.get(prim.material) ?? 0,
        mode: 4,
      };

      if (geo.index) {
        const idxCount = geo.index.count;
        const idxTyped = vCount <= 65535 ? new Uint16Array(idxCount) : new Uint32Array(idxCount);
        for (let i = 0; i < idxCount; i++) idxTyped[i] = geo.index.getX(i);
        const bvIdx = appendChunk(Buffer.from(idxTyped.buffer), 34963);
        const accIdx = accessors.length;
        accessors.push({
          bufferView: bvIdx,
          componentType: vCount <= 65535 ? 5123 : 5125,
          count: idxCount,
          type: 'SCALAR',
        });
        primJson.indices = accIdx;
        totalTris += idxCount / 3;
      } else {
        totalTris += vCount / 3;
      }

      primitives.push(primJson);
      geo.dispose();
    }

    const meshIdx = meshes.length;
    meshes.push({ name: `${spec.name}_mesh`, primitives });

    const nodeIdx = nodes.length;
    const nodeJson = { name: spec.name, mesh: meshIdx };
    if (spec.translation) nodeJson.translation = spec.translation;
    nodes.push(nodeJson);
    nodes[0].children.push(nodeIdx);
  }

  const padEnd = (4 - (byteOffset % 4)) % 4;
  if (padEnd > 0) {
    chunks.push(Buffer.alloc(padEnd));
    byteOffset += padEnd;
  }
  const binBuf = Buffer.concat(chunks);

  const materials = table.map(({ key: _k, ...rest }) => rest);
  const gltf = {
    asset: { version: '2.0', generator: 'Marina Nights 3D Asset Builder' },
    scene: 0,
    scenes: [{ name: rootName, nodes: [0] }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuf.byteLength }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonBuf.byteLength % 4)) % 4;
  if (jsonPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const totalLength = 12 + 8 + jsonBuf.byteLength + 8 + binBuf.byteLength;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(jsonBuf.byteLength, 0);
  jsonHdr.writeUInt32LE(0x4e4f534a, 4);

  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(binBuf.byteLength, 0);
  binHdr.writeUInt32LE(0x004e4942, 4);

  return { buffer: Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binBuf]), triangles: Math.round(totalTris) };
}

// ---------------------------------------------------------------------------
// 12 Functional 1987 Madras Vehicle Builders (+Z forward, Y-up, ground Y=0)
// ---------------------------------------------------------------------------

function makeStandardLights(W, H, L, frontY, rearY, lod) {
  const hw = W * 0.36;
  const hlSize = Math.min(0.22, W * 0.13);
  const segs = lod === 0 ? 12 : 8;
  return [
    {
      name: 'headlight_L',
      primitives: [{ geometry: cylAt(hlSize * 0.5, hlSize * 0.5, 0.08, segs, hw, frontY, L * 0.5 - 0.01, Math.PI / 2, 0, 0), material: 'headlight' }],
    },
    {
      name: 'headlight_R',
      primitives: [{ geometry: cylAt(hlSize * 0.5, hlSize * 0.5, 0.08, segs, -hw, frontY, L * 0.5 - 0.01, Math.PI / 2, 0, 0), material: 'headlight' }],
    },
    {
      name: 'brakelight_L',
      primitives: [{ geometry: boxAt(hlSize * 1.1, hlSize * 0.55, 0.07, hw, rearY, -L * 0.5 + 0.01), material: 'brakelight' }],
    },
    {
      name: 'brakelight_R',
      primitives: [{ geometry: boxAt(hlSize * 1.1, hlSize * 0.55, 0.07, -hw, rearY, -L * 0.5 + 0.01), material: 'brakelight' }],
    },
    {
      name: 'indicator_L',
      primitives: [{ geometry: boxAt(hlSize * 0.65, hlSize * 0.36, 0.06, hw + hlSize * 0.72, frontY - 0.08, L * 0.5 - 0.02), material: 'indicator' }],
    },
    {
      name: 'indicator_R',
      primitives: [{ geometry: boxAt(hlSize * 0.65, hlSize * 0.36, 0.06, -(hw + hlSize * 0.72), frontY - 0.08, L * 0.5 - 0.02), material: 'indicator' }],
    },
  ];
}

function make4Wheels(W, L, wheelR, wheelW, frontZFrac, rearZFrac, lod) {
  const xOff = W * 0.5 - wheelW * 0.35;
  const fz = L * frontZFrac;
  const rz = -L * rearZFrac;
  return [
    { name: 'wheel_FL', translation: [xOff, wheelR, fz], primitives: buildWheelPrimitives(wheelR, wheelW, lod) },
    { name: 'wheel_FR', translation: [-xOff, wheelR, fz], primitives: buildWheelPrimitives(wheelR, wheelW, lod) },
    { name: 'wheel_RL', translation: [xOff, wheelR, rz], primitives: buildWheelPrimitives(wheelR, wheelW, lod) },
    { name: 'wheel_RR', translation: [-xOff, wheelR, rz], primitives: buildWheelPrimitives(wheelR, wheelW, lod) },
  ];
}

/** 1. Hindustan Ambassador Mark 4 — Iconic curvy 1987 Madras sedan */
function buildAmbassador(lod) {
  const W = 1.68, H = 1.60, L = 4.32, wr = 0.34, ww = 0.21;
  const body = [
    // Main sculpted lower body + curvy hood + curved boot
    taperedBoxAt(W * 0.96, W * 0.92, 0.56, L * 0.96, L * 0.92, 0, 0.54, 0),
    // Iconic rounded Ambassador front fenders & bonnet dome
    taperedBoxAt(W * 0.88, W * 0.76, 0.22, L * 0.34, L * 0.28, 0, 0.88, L * 0.27, -0.05),
    // Rounded greenhouse roof
    taperedBoxAt(W * 0.86, W * 0.72, 0.56, L * 0.46, L * 0.36, 0, 1.24, -0.14, -0.04),
    // Rear rounded trunk slope
    taperedBoxAt(W * 0.88, W * 0.78, 0.20, L * 0.24, L * 0.18, 0, 0.86, -L * 0.35, 0.04),
  ];
  const chrome = [
    boxAt(W * 0.99, 0.11, 0.14, 0, 0.34, L * 0.49), // front chrome bumper
    boxAt(W * 0.99, 0.11, 0.14, 0, 0.34, -L * 0.49), // rear chrome bumper
    boxAt(W * 0.54, 0.26, 0.06, 0, 0.62, L * 0.49), // classic Ambassador slatted grille
  ];
  const glass = [
    taperedBoxAt(W * 0.82, W * 0.71, 0.46, L * 0.43, L * 0.35, 0, 1.22, -0.14, -0.03),
  ];
  return {
    palette: { body: 0xede6d6, secondary: 0x3a3228, metallic: 0.26, roughness: 0.28 },
    nodes: [
      {
        name: 'body_chassis',
        primitives: [
          { geometry: mergeNormalized(body), material: 'paint_primary' },
          { geometry: mergeNormalized(chrome), material: 'chrome' },
          { geometry: boxAt(W * 0.82, 0.14, L * 0.82, 0, 0.26, 0), material: 'dark_trim' },
        ],
      },
      { name: 'glass_windshield', primitives: [{ geometry: mergeNormalized(glass), material: 'glass' }] },
      ...makeStandardLights(W, H, L, 0.68, 0.64, lod),
      ...make4Wheels(W, L, wr, ww, 0.30, 0.31, lod),
    ],
  };
}

/** 2. Premier Padmini Black-and-Yellow Madras Taxi */
function buildPadmini(lod) {
  const W = 1.48, H = 1.47, L = 3.94, wr = 0.31, ww = 0.19;
  const body = [
    taperedBoxAt(W * 0.96, W * 0.94, 0.52, L * 0.97, L * 0.95, 0, 0.50, 0),
    boxAt(W * 0.90, 0.14, L * 0.30, 0, 0.78, L * 0.31),
    boxAt(W * 0.90, 0.12, L * 0.22, 0, 0.76, -L * 0.36),
  ];
  const yellowRoof = [
    taperedBoxAt(W * 0.84, W * 0.76, 0.52, L * 0.46, L * 0.38, 0, 1.14, -0.08),
    boxAt(0.46, 0.14, 0.18, 0, 1.44, 0.08), // roof TAXI sign box
  ];
  const chrome = [
    boxAt(W * 0.98, 0.09, 0.12, 0, 0.32, L * 0.49),
    boxAt(W * 0.98, 0.09, 0.12, 0, 0.32, -L * 0.49),
    boxAt(W * 0.56, 0.22, 0.06, 0, 0.56, L * 0.49),
  ];
  const glass = [taperedBoxAt(W * 0.81, W * 0.74, 0.42, L * 0.43, L * 0.37, 0, 1.12, -0.08)];
  return {
    palette: { body: 0x1b1d22, secondary: 0xf4c425, metallic: 0.22, roughness: 0.30 },
    nodes: [
      {
        name: 'body_chassis',
        primitives: [
          { geometry: mergeNormalized(body), material: 'paint_primary' },
          { geometry: mergeNormalized(yellowRoof), material: 'paint_secondary' },
          { geometry: mergeNormalized(chrome), material: 'chrome' },
        ],
      },
      { name: 'glass_windshield', primitives: [{ geometry: mergeNormalized(glass), material: 'glass' }] },
      ...makeStandardLights(W, H, L, 0.60, 0.58, lod),
      ...make4Wheels(W, L, wr, ww, 0.30, 0.30, lod),
    ],
  };
}

/** 3. Maruti 800 SS80 Compact Hatchback */
function buildMaruti800(lod) {
  const W = 1.41, H = 1.41, L = 3.33, wr = 0.28, ww = 0.17;
  const body = [
    taperedBoxAt(W * 0.96, W * 0.92, 0.48, L * 0.97, L * 0.94, 0, 0.48, 0),
    taperedBoxAt(W * 0.86, W * 0.74, 0.54, L * 0.58, L * 0.46, 0, 1.06, -0.22, -0.06),
  ];
  const trim = [
    boxAt(W * 0.98, 0.11, 0.12, 0, 0.29, L * 0.49),
    boxAt(W * 0.98, 0.11, 0.12, 0, 0.29, -L * 0.49),
    boxAt(W * 0.62, 0.18, 0.05, 0, 0.52, L * 0.49),
  ];
  const glass = [taperedBoxAt(W * 0.82, W * 0.72, 0.44, L * 0.55, L * 0.44, 0, 1.04, -0.22, -0.05)];
  return {
    palette: { body: 0xd64538, secondary: 0x24262b, metallic: 0.24, roughness: 0.30 },
    nodes: [
      {
        name: 'body_chassis',
        primitives: [
          { geometry: mergeNormalized(body), material: 'paint_primary' },
          { geometry: mergeNormalized(trim), material: 'dark_trim' },
        ],
      },
      { name: 'glass_windshield', primitives: [{ geometry: mergeNormalized(glass), material: 'glass' }] },
      ...makeStandardLights(W, H, L, 0.55, 0.56, lod),
      ...make4Wheels(W, L, wr, ww, 0.32, 0.31, lod),
    ],
  };
}

/** 4. Hindustan Contessa Classic — Long sleek Indian muscle sedan */
function buildContessa(lod) {
  const W = 1.70, H = 1.42, L = 4.55, wr = 0.33, ww = 0.22;
  const body = [
    taperedBoxAt(W * 0.97, W * 0.94, 0.50, L * 0.98, L * 0.95, 0, 0.49, 0),
    taperedBoxAt(W * 0.90, W * 0.84, 0.14, L * 0.36, L * 0.32, 0, 0.78, L * 0.28),
    taperedBoxAt(W * 0.86, W * 0.74, 0.48, L * 0.44, L * 0.34, 0, 1.08, -0.18, -0.03),
  ];
  const chrome = [
    boxAt(W * 0.99, 0.09, 0.14, 0, 0.30, L * 0.495),
    boxAt(W * 0.99, 0.09, 0.14, 0, 0.30, -L * 0.495),
    boxAt(W * 0.66, 0.19, 0.06, 0, 0.54, L * 0.495),
  ];
  const glass = [taperedBoxAt(W * 0.82, W * 0.72, 0.40, L * 0.42, L * 0.33, 0, 1.07, -0.18, -0.03)];
  return {
    palette: { body: 0x245582, secondary: 0x16191e, metallic: 0.36, roughness: 0.24 },
    nodes: [
      {
        name: 'body_chassis',
        primitives: [
          { geometry: mergeNormalized(body), material: 'paint_primary' },
          { geometry: mergeNormalized(chrome), material: 'chrome' },
        ],
      },
      { name: 'glass_windshield', primitives: [{ geometry: mergeNormalized(glass), material: 'glass' }] },
      ...makeStandardLights(W, H, L, 0.56, 0.56, lod),
      ...make4Wheels(W, L, wr, ww, 0.31, 0.30, lod),
    ],
  };
}

/** 5. Mahindra CJ-500D Tamil Nadu Police Jeep */
function buildPoliceJeep(lod) {
  const W = 1.66, H = 1.88, L = 3.85, wr = 0.38, ww = 0.24;
  const body = [
    boxAt(W * 0.92, 0.56, L * 0.90, 0, 0.64, -0.04),
    taperedBoxAt(W * 0.76, W * 0.68, 0.34, L * 0.36, L * 0.34, 0, 0.96, L * 0.26), // iconic narrow Jeep hood
    boxAt(W * 0.96, 0.10, L * 0.26, 0, 0.82, L * 0.28), // flat front mudguards
  ];
  const canopy = [
    taperedBoxAt(W * 0.86, W * 0.82, 0.72, L * 0.54, L * 0.50, 0, 1.40, -0.42),
  ];
  const trim = [
    boxAt(W * 0.96, 0.14, 0.16, 0, 0.42, L * 0.47), // heavy bullbar bumper
    boxAt(W * 0.62, 0.34, 0.08, 0, 0.72, L * 0.48), // upright 7-slot jeep grille
    boxAt(W * 0.92, 0.14, 0.12, 0, 0.42, -L * 0.48),
  ];
  const glass = [
    boxAt(W * 0.80, 0.46, 0.08, 0, 1.32, L * 0.08, -0.16, 0, 0), // upright jeep windshield
    boxAt(W * 0.84, 0.36, L * 0.42, 0, 1.38, -0.44),
  ];
  return {
    palette: { body: 0xf4f6f8, secondary: 0x1e3a6e, metallic: 0.22, roughness: 0.32 },
    nodes: [
      {
        name: 'body_chassis',
        primitives: [
          { geometry: mergeNormalized(body), material: 'paint_primary' },
          { geometry: mergeNormalized(canopy), material: 'paint_secondary' },
          { geometry: mergeNormalized(trim), material: 'dark_trim' },
          // Roof red/blue police lightbar
          { geometry: boxAt(0.42, 0.13, 0.18, 0.24, 1.82, 0.02), material: 'siren_red' },
          { geometry: boxAt(0.42, 0.13, 0.18, -0.24, 1.82, 0.02), material: 'siren_blue' },
        ],
      },
      { name: 'glass_windshield', primitives: [{ geometry: mergeNormalized(glass), material: 'glass' }] },
      ...makeStandardLights(W, H, L, 0.78, 0.68, lod),
      ...make4Wheels(W, L, wr, ww, 0.33, 0.32, lod),
    ],
  };
}

/** 6. Pallavan / MTC City Bus */
function buildMtcBus(lod) {
  const W = 2.48, H = 3.12, L = 9.60, wr = 0.50, ww = 0.28;
  const lowerBody = [
    boxAt(W * 0.96, 1.12, L * 0.98, 0, 1.02, 0),
  ];
  const upperBody = [
    taperedBoxAt(W * 0.95, W * 0.88, 0.34, L * 0.97, L * 0.93, 0, 2.86, 0), // cream roof cap
    boxAt(W * 0.94, 0.20, L * 0.96, 0, 1.66, 0), // cream beltline stripe
    boxAt(W * 0.92, 1.06, 0.24, 0, 2.24, -L * 0.47), // rear panel
  ];
  const trim = [
    boxAt(W * 0.98, 0.18, 0.22, 0, 0.54, L * 0.49),
    boxAt(W * 0.98, 0.18, 0.22, 0, 0.54, -L * 0.49),
    boxAt(W * 0.68, 0.42, 0.08, 0, 0.95, L * 0.495), // front radiator grille
  ];
  const glass = [
    boxAt(W * 0.94, 0.94, L * 0.92, 0, 2.22, 0.08),
  ];
  return {
    palette: { body: 0xb92b27, secondary: 0xf0e4c8, metallic: 0.16, roughness: 0.38 },
    nodes: [
      {
        name: 'body_chassis',
        primitives: [
          { geometry: mergeNormalized(lowerBody), material: 'paint_primary' },
          { geometry: mergeNormalized(upperBody), material: 'paint_secondary' },
          { geometry: mergeNormalized(trim), material: 'dark_trim' },
        ],
      },
      { name: 'glass_windshield', primitives: [{ geometry: mergeNormalized(glass), material: 'glass' }] },
      ...makeStandardLights(W, H, L, 0.86, 0.88, lod),
      ...make4Wheels(W, L, wr, ww, 0.31, 0.28, lod),
    ],
  };
}

/** 7. Tata 1210SE Coastal Lorry */
function buildTataLorry(lod) {
  const W = 2.38, H = 2.95, L = 7.40, wr = 0.48, ww = 0.28;
  const cab = [
    boxAt(W * 0.92, 1.48, 2.15, 0, 1.56, L * 0.5 - 1.35), // classic colorful Indian truck cab
    taperedBoxAt(W * 0.72, W * 0.64, 0.76, 1.05, 0.92, 0, 1.18, L * 0.5 - 0.52), // long Tata snout hood
    boxAt(W * 0.90, 0.36, 1.45, 0, 2.52, L * 0.5 - 1.32), // decorated overhead crown box
  ];
  const cargoBed = [
    boxAt(W * 0.96, 1.65, 4.70, 0, 1.84, -L * 0.5 + 2.42), // high wooden/tarpaulin cargo bay
  ];
  const trim = [
    boxAt(W * 0.96, 0.24, L * 0.92, 0, 0.68, -0.1), // heavy steel ladder chassis
    boxAt(W * 0.98, 0.20, 0.20, 0, 0.62, L * 0.5 - 0.04),
    boxAt(W * 0.60, 0.42, 0.08, 0, 1.16, L * 0.5 - 0.01),
  ];
  const glass = [
    boxAt(W * 0.86, 0.56, 0.14, 0, 1.94, L * 0.5 - 0.96),
  ];
  return {
    palette: { body: 0xd97d1e, secondary: 0x3f5e42, metallic: 0.16, roughness: 0.46 },
    nodes: [
      {
        name: 'body_chassis',
        primitives: [
          { geometry: mergeNormalized(cab), material: 'paint_primary' },
          { geometry: mergeNormalized(cargoBed), material: 'paint_secondary' },
          { geometry: mergeNormalized(trim), material: 'dark_trim' },
        ],
      },
      { name: 'glass_windshield', primitives: [{ geometry: mergeNormalized(glass), material: 'glass' }] },
      ...makeStandardLights(W, H, L, 0.96, 0.82, lod),
      ...make4Wheels(W, L, wr, ww, 0.33, 0.29, lod),
    ],
  };
}

/** 8. TN Armed Reserve Armoured SWAT Van */
function buildSwatVan(lod) {
  const W = 2.18, H = 2.45, L = 5.80, wr = 0.44, ww = 0.26;
  const body = [
    boxAt(W * 0.95, 1.72, L * 0.84, 0, 1.38, -0.34),
    taperedBoxAt(W * 0.92, W * 0.84, 0.82, 1.25, 1.05, 0, 1.02, L * 0.5 - 0.62), // armoured snout
    taperedBoxAt(W * 0.90, W * 0.82, 0.22, L * 0.80, L * 0.72, 0, 2.30, -0.34),
  ];
  const trim = [
    boxAt(W * 0.98, 0.24, 0.22, 0, 0.54, L * 0.5 - 0.04), // heavy ram bumper
    boxAt(W * 0.98, 0.20, 0.18, 0, 0.54, -L * 0.5 + 0.04),
    boxAt(W * 0.72, 0.44, 0.08, 0, 1.02, L * 0.5 - 0.02), // armored mesh grille
  ];
  const glass = [
    boxAt(W * 0.84, 0.50, 0.12, 0, 1.78, L * 0.5 - 1.14, -0.18, 0, 0),
    boxAt(W * 0.97, 0.32, 1.60, 0, 1.82, -0.60),
  ];
  return {
    palette: { body: 0x202733, secondary: 0x323d4f, metallic: 0.34, roughness: 0.42 },
    nodes: [
      {
        name: 'body_chassis',
        primitives: [
          { geometry: mergeNormalized(body), material: 'paint_primary' },
          { geometry: mergeNormalized(trim), material: 'dark_trim' },
          { geometry: boxAt(0.50, 0.14, 0.20, 0.28, 2.46, 0.85), material: 'siren_red' },
          { geometry: boxAt(0.50, 0.14, 0.20, -0.28, 2.46, 0.85), material: 'siren_blue' },
        ],
      },
      { name: 'glass_windshield', primitives: [{ geometry: mergeNormalized(glass), material: 'glass' }] },
      ...makeStandardLights(W, H, L, 0.88, 0.86, lod),
      ...make4Wheels(W, L, wr, ww, 0.31, 0.31, lod),
    ],
  };
}

/** 9. Bajaj RE Auto-Rickshaw (3 functional wheels!) */
function buildBajajAuto(lod) {
  const W = 1.30, H = 1.71, L = 2.63, wr = 0.24, ww = 0.14;
  const lowerYellow = [
    taperedBoxAt(W * 0.94, W * 0.88, 0.54, L * 0.74, L * 0.70, 0, 0.56, -0.22),
    taperedBoxAt(0.64, 0.54, 0.62, 0.78, 0.62, 0, 0.64, L * 0.5 - 0.42), // tapered auto nose
  ];
  const blackCanopy = [
    taperedBoxAt(W * 0.90, W * 0.78, 0.84, L * 0.76, L * 0.68, 0, 1.26, -0.12),
  ];
  const trim = [
    boxAt(W * 0.96, 0.08, 0.10, 0, 0.30, -L * 0.5 + 0.05),
    boxAt(0.54, 0.08, 0.10, 0, 0.30, L * 0.5 - 0.04),
  ];
  const glass = [
    boxAt(0.68, 0.46, 0.06, 0, 1.24, L * 0.5 - 0.46, -0.20, 0, 0),
  ];
  return {
    palette: { body: 0xf4be18, secondary: 0x181a1f, metallic: 0.18, roughness: 0.36 },
    nodes: [
      {
        name: 'body_chassis',
        primitives: [
          { geometry: mergeNormalized(lowerYellow), material: 'paint_primary' },
          { geometry: mergeNormalized(blackCanopy), material: 'paint_secondary' },
          { geometry: mergeNormalized(trim), material: 'dark_trim' },
        ],
      },
      { name: 'glass_windshield', primitives: [{ geometry: mergeNormalized(glass), material: 'glass' }] },
      {
        name: 'headlight_L',
        primitives: [{ geometry: cylAt(0.09, 0.09, 0.07, 10, 0, 0.78, L * 0.5 - 0.06, Math.PI / 2, 0, 0), material: 'headlight' }],
      },
      {
        name: 'brakelight_L',
        primitives: [{ geometry: boxAt(0.16, 0.09, 0.06, 0.44, 0.54, -L * 0.5 + 0.02), material: 'brakelight' }],
      },
      {
        name: 'brakelight_R',
        primitives: [{ geometry: boxAt(0.16, 0.09, 0.06, -0.44, 0.54, -L * 0.5 + 0.02), material: 'brakelight' }],
      },
      {
        name: 'indicator_L',
        primitives: [{ geometry: boxAt(0.10, 0.07, 0.06, 0.34, 0.72, L * 0.5 - 0.24), material: 'indicator' }],
      },
      {
        name: 'indicator_R',
        primitives: [{ geometry: boxAt(0.10, 0.07, 0.06, -0.34, 0.72, L * 0.5 - 0.24), material: 'indicator' }],
      },
      // 3 functional wheels: single steering front wheel at x=0, twin driven rear wheels
      { name: 'wheel_FL', translation: [0, wr, L * 0.36], primitives: buildWheelPrimitives(wr, ww, lod) },
      { name: 'wheel_RL', translation: [W * 0.42, wr, -L * 0.32], primitives: buildWheelPrimitives(wr, ww, lod) },
      { name: 'wheel_RR', translation: [-W * 0.42, wr, -L * 0.32], primitives: buildWheelPrimitives(wr, ww, lod) },
    ],
  };
}

/** 10. Bajaj Chetak Scooter (2 functional wheels!) */
function buildChetakScooter(lod) {
  const L = 1.82, wr = 0.23, ww = 0.11;
  const body = [
    taperedBoxAt(0.46, 0.38, 0.62, 0.24, 0.16, 0, 0.62, 0.48), // curved leg shield
    boxAt(0.42, 0.12, 0.76, 0, 0.28, 0.04), // flat floorboard
    taperedBoxAt(0.52, 0.42, 0.42, 0.72, 0.60, 0, 0.48, -0.44), // bulbous Chetak rear side cowls
    boxAt(0.24, 0.22, 0.24, 0, 0.96, 0.44), // handlebar headset cowling
  ];
  const trim = [
    boxAt(0.30, 0.14, 0.66, 0, 0.76, -0.34), // dark leather bench saddle
    boxAt(0.68, 0.05, 0.06, 0, 0.98, 0.42), // handlebars
  ];
  return {
    palette: { body: 0x62a0b8, secondary: 0x1a1a1c, metallic: 0.26, roughness: 0.30 },
    nodes: [
      {
        name: 'body_chassis',
        primitives: [
          { geometry: mergeNormalized(body), material: 'paint_primary' },
          { geometry: mergeNormalized(trim), material: 'dark_trim' },
        ],
      },
      {
        name: 'headlight_L',
        primitives: [{ geometry: cylAt(0.08, 0.08, 0.06, 10, 0, 0.98, 0.56, Math.PI / 2, 0, 0), material: 'headlight' }],
      },
      {
        name: 'brakelight_L',
        primitives: [{ geometry: boxAt(0.12, 0.09, 0.06, 0, 0.60, -0.82), material: 'brakelight' }],
      },
      { name: 'wheel_FL', translation: [0, wr, L * 0.36], primitives: buildWheelPrimitives(wr, ww, lod) },
      { name: 'wheel_RL', translation: [0, wr, -L * 0.34], primitives: buildWheelPrimitives(wr, ww, lod) },
    ],
  };
}

/** 11. Royal Enfield Bullet 350 (2 functional wheels!) */
function buildEnfieldBullet(lod) {
  const L = 2.12, wr = 0.32, ww = 0.12;
  const tankAndFenders = [
    taperedBoxAt(0.34, 0.24, 0.28, 0.56, 0.44, 0, 0.86, 0.16), // teardrop fuel tank
    boxAt(0.18, 0.06, 0.56, 0, 0.68, 0.68), // front mudguard
    boxAt(0.18, 0.06, 0.64, 0, 0.66, -0.66), // rear mudguard
  ];
  const engineAndExhaust = [
    boxAt(0.30, 0.36, 0.44, 0, 0.52, 0.02), // cast-iron single-cylinder engine
    cylAt(0.045, 0.045, 1.24, 8, -0.18, 0.32, -0.32, Math.PI / 2, 0, 0), // chrome peashooter silencer
    cylAt(0.028, 0.028, 0.72, 8, 0.10, 0.68, 0.58, -0.38, 0, 0), // front telescopic forks
    cylAt(0.028, 0.028, 0.72, 8, -0.10, 0.68, 0.58, -0.38, 0, 0),
  ];
  const darkSeat = [
    boxAt(0.28, 0.14, 0.72, 0, 0.79, -0.36), // Bullet bench seat
    boxAt(0.76, 0.04, 0.05, 0, 1.06, 0.44), // wide handlebars
  ];
  return {
    palette: { body: 0x16181c, secondary: 0xd9a841, metallic: 0.35, roughness: 0.24 },
    nodes: [
      {
        name: 'body_chassis',
        primitives: [
          { geometry: mergeNormalized(tankAndFenders), material: 'paint_primary' },
          { geometry: mergeNormalized(engineAndExhaust), material: 'chrome' },
          { geometry: mergeNormalized(darkSeat), material: 'dark_trim' },
        ],
      },
      {
        name: 'headlight_L',
        primitives: [{ geometry: cylAt(0.10, 0.10, 0.12, 10, 0, 0.94, 0.62, Math.PI / 2, 0, 0), material: 'headlight' }],
      },
      {
        name: 'brakelight_L',
        primitives: [{ geometry: boxAt(0.10, 0.08, 0.06, 0, 0.70, -0.96), material: 'brakelight' }],
      },
      { name: 'wheel_FL', translation: [0, wr, L * 0.36], primitives: buildWheelPrimitives(wr, ww, lod) },
      { name: 'wheel_RL', translation: [0, wr, -L * 0.35], primitives: buildWheelPrimitives(wr, ww, lod) },
    ],
  };
}

/** 12. Bay of Bengal Smuggler Speedboat (Watercraft — ZERO car wheels!) */
function buildSpeedboat(lod) {
  const W = 2.10, L = 5.90;
  // Tapered marine V-hull + pointed bow + rear deck
  const hull = [
    taperedBoxAt(W * 0.76, W * 0.98, 0.66, L * 0.72, L * 0.80, 0, 0.38, -0.35),
    taperedBoxAt(W * 0.14, W * 0.72, 0.62, 0.45, 1.55, 0, 0.44, L * 0.5 - 0.85, -0.35), // flared V bow
  ];
  const deckAccent = [
    taperedBoxAt(W * 0.92, W * 0.86, 0.12, L * 0.78, L * 0.74, 0, 0.74, -0.25),
    boxAt(0.62, 0.34, 0.42, 0.36, 0.84, -0.52), // dual cockpit seats
    boxAt(0.62, 0.34, 0.42, -0.36, 0.84, -0.52),
  ];
  const outboard = [
    boxAt(0.36, 0.68, 0.46, 0, 0.78, -L * 0.5 + 0.18), // rear outboard engine cowling
    boxAt(0.10, 0.52, 0.24, 0, 0.28, -L * 0.5 + 0.12), // lower drive skeg
  ];
  const chrome = [
    boxAt(W * 0.74, 0.05, 0.05, 0, 0.86, L * 0.5 - 1.15), // bow handrail
  ];
  const glass = [
    taperedBoxAt(W * 0.82, W * 0.72, 0.38, 0.72, 0.46, 0, 0.96, 0.55, -0.18), // raked marine windshield
  ];
  void lod;
  return {
    palette: { body: 0xf4f7fa, secondary: 0x0f5c8c, metallic: 0.20, roughness: 0.22 },
    nodes: [
      {
        name: 'body_hull',
        primitives: [
          { geometry: mergeNormalized(hull), material: 'paint_primary' },
          { geometry: mergeNormalized(deckAccent), material: 'paint_secondary' },
          { geometry: mergeNormalized(outboard), material: 'dark_trim' },
          { geometry: mergeNormalized(chrome), material: 'chrome' },
        ],
      },
      { name: 'glass_windshield', primitives: [{ geometry: mergeNormalized(glass), material: 'glass' }] },
      {
        name: 'headlight_L',
        primitives: [{ geometry: cylAt(0.08, 0.08, 0.08, 8, 0, 0.84, L * 0.5 - 0.55, Math.PI / 2, 0, 0), material: 'headlight' }],
      },
      {
        name: 'brakelight_L',
        primitives: [{ geometry: boxAt(0.10, 0.08, 0.08, 0, 1.14, -L * 0.5 + 0.22), material: 'brakelight' }],
      },
    ],
  };
}

/** 13. Non-Functional Static Heritage Landmark: Indo-Saracenic Ribbed Dome Crown */
function buildIndoSaracenicDome(lod) {
  const segs = lod === 0 ? 24 : lod === 1 ? 14 : 8;

  // 1. Octagonal Madras sandstone drum base + 4 corner chhatri pavilions
  const drumParts = [
    cylAt(2.85, 2.98, 1.55, 8, 0, 0.775, 0), // lower octagonal masonry base
    cylAt(2.58, 2.74, 1.05, 8, 0, 2.05, 0),  // arched clerestory drum
  ];
  const corniceParts = [
    cylAt(3.04, 3.04, 0.20, 8, 0, 1.62, 0), // projecting chhajja eave molding
    cylAt(2.68, 2.68, 0.16, 8, 0, 2.62, 0), // upper drum collar
  ];
  if (lod <= 1) {
    // 4 classic Indo-Saracenic corner chhatri turrets around the drum
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const cx = Math.cos(a) * 2.55;
      const cz = Math.sin(a) * 2.55;
      drumParts.push(cylAt(0.42, 0.46, 0.95, 8, cx, 1.85, cz));
      corniceParts.push(sphereAt(0.46, 10, 6, cx, 2.48, cz, 1, 1.15, 1));
    }
  }

  // 2. Bulbous scalloped Indo-Saracenic onion cupola (LatheGeometry)
  const pts = [
    new THREE.Vector2(2.38, 2.66),
    new THREE.Vector2(2.58, 3.25),
    new THREE.Vector2(2.46, 3.92),
    new THREE.Vector2(1.98, 4.55),
    new THREE.Vector2(1.18, 5.05),
    new THREE.Vector2(0.42, 5.38),
    new THREE.Vector2(0.02, 5.56),
  ];
  const cupolaGeo = new THREE.LatheGeometry(pts, segs);
  cupolaGeo.computeVertexNormals();

  // 3. Gilded brass lotus + kalasha finial spire
  const finialParts = [
    cylAt(0.36, 0.56, 0.22, Math.max(8, segs / 2), 0, 5.62, 0),
    sphereAt(0.24, Math.max(8, segs / 2), 6, 0, 5.92, 0, 1, 1.2, 1),
    cylAt(0.02, 0.11, 0.62, Math.max(6, segs / 2), 0, 6.32, 0),
  ];

  return {
    palette: { body: 0xb84e39, secondary: 0xe8dec8 },
    nodes: [
      {
        name: 'dome_drum',
        primitives: [
          { geometry: mergeNormalized(drumParts), material: 'sandstone' },
          { geometry: mergeNormalized(corniceParts), material: 'lime_plaster' },
        ],
      },
      {
        name: 'dome_cupola',
        primitives: [{ geometry: cupolaGeo, material: 'lime_plaster' }],
      },
      {
        name: 'dome_finial',
        primitives: [{ geometry: mergeNormalized(finialParts), material: 'gilded_brass' }],
      },
    ],
  };
}

// ---------------------------------------------------------------------------
// Export All 13 Assets (LOD0 + LOD1 + LOD2) & Update Manifest
// ---------------------------------------------------------------------------

const BUILDERS = [
  { id: 'vehicle_ambassador', fn: buildAmbassador },
  { id: 'vehicle_padmini', fn: buildPadmini },
  { id: 'vehicle_maruti800', fn: buildMaruti800 },
  { id: 'vehicle_bajaj_auto', fn: buildBajajAuto },
  { id: 'vehicle_chetak_scooter', fn: buildChetakScooter },
  { id: 'vehicle_enfield_bullet', fn: buildEnfieldBullet },
  { id: 'vehicle_contessa', fn: buildContessa },
  { id: 'vehicle_police_jeep', fn: buildPoliceJeep },
  { id: 'vehicle_mtc_bus', fn: buildMtcBus },
  { id: 'vehicle_tata_lorry', fn: buildTataLorry },
  { id: 'vehicle_swat_van', fn: buildSwatVan },
  { id: 'vehicle_speedboat', fn: buildSpeedboat },
  { id: 'landmark_indo_saracenic_dome', fn: buildIndoSaracenicDome },
];

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
let totalBytes = 0;

for (const { id, fn } of BUILDERS) {
  const sizes = [];
  let lod0Hash = '';
  for (let lod = 0; lod <= 2; lod++) {
    const built = fn(lod);
    const { buffer, triangles } = exportMultiNodeGlb(`${id}_lod${lod}`, built.nodes, built.palette);
    const outPath = path.join(OUT_DIR, `${id}_lod${lod}.glb`);
    fs.writeFileSync(outPath, buffer);
    totalBytes += buffer.byteLength;
    if (lod === 0) lod0Hash = sha256(buffer);
    sizes.push(`LOD${lod}=${Math.round(buffer.byteLength / 1024)}KB(${triangles}t)`);
  }

  const entry = manifest.assets[id];
  if (entry) {
    entry.available = true;
    entry.sha256 = lod0Hash;
    entry.author = 'Marina Nights 3D Asset Builder (CC0)';
    entry.sourceUrl = 'https://github.com/Barani2504/Madras_nights_game/tree/main/public/models';
  }
  console.log(`Built ${id}: ${sizes.join(', ')}`);
}

fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log(`All 13 vehicle & landmark GLBs written (${Math.round(totalBytes / 1024)}KB total) & manifest updated!`);
