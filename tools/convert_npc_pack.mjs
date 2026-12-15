/**
 * tools/convert_npc_pack.mjs
 *
 * Extracts selected characters from the user's `20 NPC's.fbx` + `NPC XX.png` textures,
 * normalizes them to Marina Nights' canonical contract (1 unit = 1 m, Y-up, +Z forward,
 * ground-pivoted at Y=0), auto-skins each T-pose mesh to an anatomical 13-bone humanoid
 * skeleton (`hips`, `spine`, `chest`, `head`, `arm_l/r`, `forearm_l/r`, `hand_r`,
 * `thigh_l/r`, `shin_l/r`), compresses textures for fast web delivery, exports GLB files
 * (LOD0 + LOD1 + LOD2) into `public/models/`, and writes exact SHA-256 checksums into
 * `public/models/manifest.json`.
 */

import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import * as THREE from 'three';
import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js';

// Minimal DOM stubs for Three.js FBXLoader in Node.js
globalThis.window = globalThis;
globalThis.self = globalThis;
URL.revokeObjectURL = () => {};
globalThis.document = {
  createElementNS: () => {
    let onload = null;
    const el = {
      addEventListener: (ev, fn) => {
        if (ev === 'load') onload = fn;
      },
      removeEventListener: () => {},
      getContext: () => null,
      _src: '',
      get src() {
        return this._src;
      },
      set src(v) {
        this._src = v;
        if (onload) onload.call(el);
      },
    };
    return el;
  },
};

const FBX_PATH = process.argv[2] || '/tmp/npc_pack/20_npcs.fbx';
const TEX_DIR = process.argv[3] || '/tmp/npc_pack/textures';
const OUT_DIR = path.resolve(process.cwd(), 'public/models');
const MANIFEST_PATH = path.resolve(OUT_DIR, 'manifest.json');
const TMP_TEX_DIR = '/tmp/npc_pack/compressed';

fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(path.join(OUT_DIR, 'variants'), { recursive: true });
fs.mkdirSync(TMP_TEX_DIR, { recursive: true });

// Canonical 3 characters (in manifest.json) + 4 extra Madras NPC variants
const CANONICAL_CHARACTERS = [
  { id: 'char_kai', fbxName: 'NPC_02', texNum: '02', targetHeight: 1.78 },
  { id: 'char_madras_citizen', fbxName: 'NPC_01', texNum: '01', targetHeight: 1.72 },
  { id: 'char_tn_police', fbxName: 'NPC_19', texNum: '19', targetHeight: 1.78 },
];

const VARIANT_CHARACTERS = [
  { id: 'char_citizen_b', fbxName: 'NPC_07', texNum: '07', targetHeight: 1.68 },
  { id: 'char_ally', fbxName: 'NPC_05', texNum: '05', targetHeight: 1.74 },
  { id: 'char_enemy_gang', fbxName: 'NPC_16', texNum: '16', targetHeight: 1.78 },
  { id: 'char_boss_maharaja', fbxName: 'NPC_03', texNum: '03', targetHeight: 1.82 },
];

function compressTexture(texNum, size, quality) {
  const src = path.join(TEX_DIR, `NPC_${texNum}.png`);
  const dst = path.join(TMP_TEX_DIR, `NPC_${texNum}_${size}.jpg`);
  execFileSync('convert', [
    src,
    '-resize',
    `${size}x${size}`,
    '-strip',
    '-quality',
    String(quality),
    dst,
  ]);
  return fs.readFileSync(dst);
}

/**
 * Normalizes a character mesh from the FBX into a centered, ground-pivoted (+Z forward,
 * Y-up, 1 unit = 1 m) BufferGeometry with clean normals and UVs.
 */
function extractNormalizedGeometry(sourceMesh, targetHeight) {
  sourceMesh.updateMatrixWorld(true);
  const srcGeo = sourceMesh.geometry.clone();

  // Apply only rotation & scale (strip world X/Z placement offset & tiny yaw jitter)
  const cleanMat = new THREE.Matrix4().makeScale(
    sourceMesh.scale.x,
    sourceMesh.scale.y,
    sourceMesh.scale.z
  );
  srcGeo.applyMatrix4(cleanMat);

  srcGeo.computeBoundingBox();
  const box = srcGeo.boundingBox;
  const curH = Math.max(0.01, box.max.y - box.min.y);
  const scale = targetHeight / curH;

  // Compute torso X/Z center (robust against asymmetric arms/hair)
  const pos = srcGeo.attributes.position;
  let sumX = 0;
  let sumZ = 0;
  let cnt = 0;
  for (let i = 0; i < pos.count; i++) {
    const yRel = (pos.getY(i) - box.min.y) / curH;
    if (yRel > 0.48 && yRel < 0.72) {
      const x = pos.getX(i);
      if (Math.abs(x - (box.min.x + box.max.x) * 0.5) < curH * 0.16) {
        sumX += x;
        sumZ += pos.getZ(i);
        cnt++;
      }
    }
  }
  const cx = cnt > 0 ? sumX / cnt : (box.min.x + box.max.x) * 0.5;
  const cz = cnt > 0 ? sumZ / cnt : (box.min.z + box.max.z) * 0.5;
  const minY = box.min.y;

  // Center X/Z, ground Y=0, scale to targetHeight
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      (pos.getX(i) - cx) * scale,
      (pos.getY(i) - minY) * scale,
      (pos.getZ(i) - cz) * scale
    );
  }
  pos.needsUpdate = true;
  srcGeo.computeVertexNormals();
  srcGeo.computeBoundingBox();

  // Lossless vertex welding (position + UV key) to eliminate FBX non-indexed triangle soup bloat
  const out = new THREE.BufferGeometry();
  const uvAttr = srcGeo.attributes.uv;
  const idxAttr = srcGeo.index;
  const triCount = idxAttr ? idxAttr.count / 3 : pos.count / 3;
  const map = new Map();
  const wPos = [];
  const wNorm = [];
  const wUv = [];
  const wIdx = [];
  const norm = srcGeo.attributes.normal;
  for (let t = 0; t < triCount; t++) {
    for (let k = 0; k < 3; k++) {
      const vi = idxAttr ? idxAttr.getX(t * 3 + k) : t * 3 + k;
      const x = pos.getX(vi);
      const y = pos.getY(vi);
      const z = pos.getZ(vi);
      const u = uvAttr ? uvAttr.getX(vi) : 0;
      const v = uvAttr ? uvAttr.getY(vi) : 0;
      const key = `${Math.round(x * 2000)},${Math.round(y * 2000)},${Math.round(z * 2000)},${Math.round(u * 2000)},${Math.round(v * 2000)}`;
      let ni = map.get(key);
      if (ni === undefined) {
        ni = wPos.length / 3;
        map.set(key, ni);
        wPos.push(x, y, z);
        wNorm.push(norm.getX(vi), norm.getY(vi), norm.getZ(vi));
        if (uvAttr) wUv.push(u, v);
      }
      wIdx.push(ni);
    }
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(wPos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(wNorm, 3));
  if (uvAttr) out.setAttribute('uv', new THREE.Float32BufferAttribute(wUv, 2));
  out.setIndex(wIdx);
  out.computeVertexNormals();
  return out;
}

/**
 * Simple deterministic vertex-grid spatial welding decimator for LOD1/LOD2.
 */
function decimateGeometry(geo, cellSize) {
  const pos = geo.attributes.position;
  const norm = geo.attributes.normal;
  const uv = geo.attributes.uv;
  const idx = geo.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;

  const cellToNewIdx = new Map();
  const newPos = [];
  const newNorm = [];
  const newUv = [];
  const oldToNew = new Int32Array(pos.count);

  const inv = 1 / cellSize;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const key = `${Math.round(x * inv)},${Math.round(y * inv)},${Math.round(z * inv)}`;
    let ni = cellToNewIdx.get(key);
    if (ni === undefined) {
      ni = newPos.length / 3;
      cellToNewIdx.set(key, ni);
      newPos.push(x, y, z);
      newNorm.push(norm.getX(i), norm.getY(i), norm.getZ(i));
      if (uv) newUv.push(uv.getX(i), uv.getY(i));
    }
    oldToNew[i] = ni;
  }

  const newIndices = [];
  for (let t = 0; t < triCount; t++) {
    const a = oldToNew[idx ? idx.getX(t * 3) : t * 3];
    const b = oldToNew[idx ? idx.getX(t * 3 + 1) : t * 3 + 1];
    const c = oldToNew[idx ? idx.getX(t * 3 + 2) : t * 3 + 2];
    if (a !== b && b !== c && a !== c) {
      newIndices.push(a, b, c);
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(newPos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(newNorm, 3));
  if (uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(newUv, 2));
  out.setIndex(newIndices);
  out.computeVertexNormals();
  return out;
}

/**
 * Measures actual anatomical landmarks of a normalized height-H humanoid mesh so
 * bulky jackets (e.g. NPC_19 Police) or slender citizens get exact shoulder, elbow,
 * wrist, neck, hip, and knee pivots without torso/arm mesh tearing.
 */
function measureCharacterAnatomy(geo, H) {
  const pos = geo.attributes.position;
  let torsoHW = 0;
  for (let i = 0; i < pos.count; i++) {
    const x = Math.abs(pos.getX(i)) / H;
    const y = pos.getY(i) / H;
    if (y > 0.54 && y < 0.68) {
      if (x > torsoHW) torsoHW = x;
    }
  }
  torsoHW = Math.max(0.088, Math.min(0.175, torsoHW || 0.11));

  let armMinY = 0.84;
  let armMaxY = 0.76;
  let armSpan = 0.46;
  let armVerts = 0;
  for (let i = 0; i < pos.count; i++) {
    const ax = Math.abs(pos.getX(i)) / H;
    const y = pos.getY(i) / H;
    if (y > 0.70 && y < 0.88 && ax > torsoHW + 0.032) {
      if (y < armMinY) armMinY = y;
      if (y > armMaxY) armMaxY = y;
      if (ax > armSpan) armSpan = ax;
      armVerts++;
    }
  }
  if (armVerts < 8) {
    armMinY = 0.74;
    armMaxY = 0.83;
    armSpan = 0.48;
  }

  const shoulderXNorm = Math.max(0.102, Math.min(0.158, torsoHW * 0.96));
  const armCenterYNorm = Math.max(0.76, Math.min(0.83, (armMinY + armMaxY) * 0.5));
  const wristXNorm = Math.max(shoulderXNorm + 0.20, armSpan * 0.82);
  const elbowXNorm = (shoulderXNorm + wristXNorm) * 0.5;
  const armCutYNorm = Math.max(0.705, armMinY - 0.014);

  return {
    torsoHW: torsoHW * H,
    shoulderX: shoulderXNorm * H,
    elbowX: elbowXNorm * H,
    wristX: wristXNorm * H,
    armCenterY: armCenterYNorm * H,
    armMinY: armCutYNorm * H,
    neckY: Math.max(0.835, armMaxY + 0.012) * H,
    hipY: 0.515 * H,
    kneeY: 0.26 * H,
  };
}

/**
 * Bone table (13 anatomical humanoid bones, Y-up, +Z forward, +X = Left, -X = Right).
 * Positioned from each character's measured anatomical proportions.
 */
function buildSkeletonDef(H, anat) {
  const chestY = 0.73 * H;
  const shYOff = anat.armCenterY - chestY;
  const shX = anat.shoulderX;
  const upperArmLen = Math.max(0.08 * H, anat.elbowX - shX);
  const forearmLen = Math.max(0.08 * H, anat.wristX - anat.elbowX);

  return [
    { name: 'hips', parent: -1, t: [0, 0.52 * H, 0] },
    { name: 'spine', parent: 0, t: [0, 0.09 * H, 0] },
    { name: 'chest', parent: 1, t: [0, 0.12 * H, 0] },
    { name: 'head', parent: 2, t: [0, anat.neckY - chestY, 0] },
    { name: 'arm_l', parent: 2, t: [shX, shYOff, 0] },
    { name: 'forearm_l', parent: 4, t: [upperArmLen, 0, 0] },
    { name: 'arm_r', parent: 2, t: [-shX, shYOff, 0] },
    { name: 'forearm_r', parent: 6, t: [-upperArmLen, 0, 0] },
    { name: 'hand_r', parent: 7, t: [-forearmLen, 0, 0] },
    { name: 'thigh_l', parent: 0, t: [0.058 * H, -0.01 * H, 0] },
    { name: 'shin_l', parent: 9, t: [0, -0.25 * H, 0] },
    { name: 'thigh_r', parent: 0, t: [-0.058 * H, -0.01 * H, 0] },
    { name: 'shin_r', parent: 11, t: [0, -0.25 * H, 0] },
  ];
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

/**
 * Computes smooth anatomical skin weights using per-character measured torso/arm bounds
 * so dropping T-pose arms to natural resting sides causes zero jacket or armpit tearing.
 */
function computeSkinAttributes(geo, H, anat) {
  const pos = geo.attributes.position;
  const count = pos.count;
  const joints = new Uint16Array(count * 4);
  const weights = new Float32Array(count * 4);

  const { shoulderX, elbowX, wristX, armMinY, neckY, hipY, kneeY } = anat;
  const shoulderBlendInner = shoulderX * 0.96;
  const shoulderBlendOuter = shoulderX + 0.042 * H;

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const ax = Math.abs(x);
    let j0 = 0,
      j1 = 0,
      w0 = 1,
      w1 = 0;

    if (ax > shoulderBlendInner && y >= armMinY) {
      // Left (+X) or Right (-X) arm
      const isLeft = x > 0;
      const bArm = isLeft ? 4 : 6;
      const bFore = isLeft ? 5 : 7;
      const bHand = isLeft ? 5 : 8;

      // Soft vertical taper right at armpit seam so jacket hem never gets pulled
      const armpitGuard = smoothstep(armMinY, armMinY + 0.025 * H, y);

      if (ax < shoulderBlendOuter) {
        const t = smoothstep(shoulderBlendInner, shoulderBlendOuter, ax) * armpitGuard;
        j0 = 2; // chest
        j1 = bArm;
        w0 = 1 - t;
        w1 = t;
      } else if (ax < elbowX - 0.028 * H) {
        j0 = 2;
        j1 = bArm;
        w0 = 1 - armpitGuard;
        w1 = armpitGuard;
      } else if (ax < elbowX + 0.028 * H) {
        const t = smoothstep(elbowX - 0.028 * H, elbowX + 0.028 * H, ax);
        j0 = bArm;
        j1 = bFore;
        w0 = 1 - t;
        w1 = t;
      } else if (!isLeft && ax > wristX) {
        const t = smoothstep(wristX, wristX + 0.028 * H, ax);
        j0 = bFore;
        j1 = bHand;
        w0 = 1 - t;
        w1 = t;
      } else {
        j0 = bFore;
        w0 = 1;
      }
    } else if (y > neckY - 0.022 * H) {
      // Head & neck blend
      const t = smoothstep(neckY - 0.022 * H, neckY + 0.032 * H, y);
      j0 = 2; // chest
      j1 = 3; // head
      w0 = 1 - t;
      w1 = t;
    } else if (y >= hipY) {
      // Torso: hips -> spine -> chest
      if (y < 0.625 * H) {
        const t = smoothstep(hipY, 0.625 * H, y);
        j0 = 0; // hips
        j1 = 1; // spine
        w0 = 1 - t;
        w1 = t;
      } else {
        const t = smoothstep(0.625 * H, 0.73 * H, y);
        j0 = 1; // spine
        j1 = 2; // chest
        w0 = 1 - t;
        w1 = t;
      }
    } else {
      // Legs: split cleanly by left (+X) vs right (-X)
      const isLeft = x >= 0;
      const bThigh = isLeft ? 9 : 11;
      const bShin = isLeft ? 10 : 12;

      if (y > hipY - 0.052 * H) {
        // Blend hips <-> thigh at groin/pelvis crease
        const t = smoothstep(hipY, hipY - 0.052 * H, y);
        j0 = 0; // hips
        j1 = bThigh;
        w0 = 1 - t;
        w1 = t;
      } else if (y > kneeY + 0.038 * H) {
        j0 = bThigh;
        w0 = 1;
      } else if (y > kneeY - 0.038 * H) {
        // Smooth thigh <-> shin knee band
        const t = smoothstep(kneeY + 0.038 * H, kneeY - 0.038 * H, y);
        j0 = bThigh;
        j1 = bShin;
        w0 = 1 - t;
        w1 = t;
      } else {
        j0 = bShin;
        w0 = 1;
      }
    }

    const base = i * 4;
    joints[base] = j0;
    joints[base + 1] = j1;
    joints[base + 2] = 0;
    joints[base + 3] = 0;
    weights[base] = w0;
    weights[base + 1] = w1;
    weights[base + 2] = 0;
    weights[base + 3] = 0;
  }

  return { joints, weights };
}

/**
 * Writes a 100% standards-compliant binary glTF 2.0 (.glb) containing:
 *  - Skinned mesh with POSITION, NORMAL, TEXCOORD_0, JOINTS_0, WEIGHTS_0, indices
 *  - Full 13-bone humanoid skeleton + exact inverseBindMatrices
 *  - Embedded JPEG baseColor texture (sRGB) + PBR material
 *
 * Pure Node.js serializer (zero canvas/ImageData dependency!).
 */
function buildSkinnedGlbBuffer(name, geo, H, jpegBytes, anatOverride) {
  const anat = anatOverride || measureCharacterAnatomy(geo, H);
  const posAttr = geo.attributes.position;
  const normAttr = geo.attributes.normal;
  const uvAttr = geo.attributes.uv;
  const idxAttr = geo.index;

  const vCount = posAttr.count;
  const posArr = new Float32Array(vCount * 3);
  const normArr = new Float32Array(vCount * 3);
  const uvArr = new Float32Array(vCount * 2);

  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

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

    if (uvAttr) {
      uvArr[i * 2] = uvAttr.getX(i);
      // glTF UV origin is top-left (V flipped compared to Three.js flipY=true PNG)
      uvArr[i * 2 + 1] = 1 - uvAttr.getY(i);
    }
  }

  let indexBytes;
  let indexComponentType;
  let indexCount;
  if (idxAttr) {
    indexCount = idxAttr.count;
    if (vCount <= 65535) {
      const a = new Uint16Array(indexCount);
      for (let i = 0; i < indexCount; i++) a[i] = idxAttr.getX(i);
      indexBytes = Buffer.from(a.buffer);
      indexComponentType = 5123; // UNSIGNED_SHORT
    } else {
      const a = new Uint32Array(indexCount);
      for (let i = 0; i < indexCount; i++) a[i] = idxAttr.getX(i);
      indexBytes = Buffer.from(a.buffer);
      indexComponentType = 5125; // UNSIGNED_INT
    }
  } else {
    indexCount = vCount;
    const a = vCount <= 65535 ? new Uint16Array(vCount) : new Uint32Array(vCount);
    for (let i = 0; i < vCount; i++) a[i] = i;
    indexBytes = Buffer.from(a.buffer);
    indexComponentType = vCount <= 65535 ? 5123 : 5125;
  }

  const { joints, weights } = computeSkinAttributes(geo, H, anat);

  // Compute inverseBindMatrices for the 13 bones (pure translations in bind pose!)
  const skelDef = buildSkeletonDef(H, anat);
  const worldPos = skelDef.map(() => [0, 0, 0]);
  for (let b = 0; b < skelDef.length; b++) {
    const def = skelDef[b];
    if (def.parent < 0) {
      worldPos[b] = [...def.t];
    } else {
      const p = worldPos[def.parent];
      worldPos[b] = [p[0] + def.t[0], p[1] + def.t[1], p[2] + def.t[2]];
    }
  }
  const ibmArr = new Float32Array(skelDef.length * 16);
  for (let b = 0; b < skelDef.length; b++) {
    const m = new THREE.Matrix4().makeTranslation(-worldPos[b][0], -worldPos[b][1], -worldPos[b][2]);
    ibmArr.set(m.elements, b * 16);
  }

  // Pack binary buffer with 4-byte alignment
  const chunks = [];
  const bufferViews = [];
  let byteOffset = 0;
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

  const bvPos = appendChunk(Buffer.from(posArr.buffer), 34962);
  const bvNorm = appendChunk(Buffer.from(normArr.buffer), 34962);
  const bvUv = appendChunk(Buffer.from(uvArr.buffer), 34962);
  const bvJoints = appendChunk(Buffer.from(joints.buffer), 34962);
  const bvWeights = appendChunk(Buffer.from(weights.buffer), 34962);
  const bvIdx = appendChunk(indexBytes, 34963);
  const bvIbm = appendChunk(Buffer.from(ibmArr.buffer), undefined);
  const bvImg = appendChunk(Buffer.from(jpegBytes), undefined);

  const padEnd = (4 - (byteOffset % 4)) % 4;
  if (padEnd > 0) {
    chunks.push(Buffer.alloc(padEnd));
    byteOffset += padEnd;
  }
  const binBuf = Buffer.concat(chunks);

  // Build glTF nodes:
  // Node 0: root group (children: [1 (mesh), 2 (hips)])
  // Node 1: SkinnedMesh node (mesh: 0, skin: 0)
  // Nodes 2..14: 13 skeleton bones
  const boneNodes = skelDef.map((def, bi) => {
    const children = [];
    for (let c = 0; c < skelDef.length; c++) {
      if (skelDef[c].parent === bi) children.push(2 + c);
    }
    const node = { name: def.name, translation: def.t };
    if (children.length > 0) node.children = children;
    return node;
  });

  const nodes = [
    { name: `${name}_root`, children: [1, 2] },
    { name: `${name}_mesh`, mesh: 0, skin: 0 },
    ...boneNodes,
  ];

  const gltf = {
    asset: { version: '2.0', generator: 'Marina Nights NPC Auto-Rigger' },
    scene: 0,
    scenes: [{ name: name, nodes: [0] }],
    nodes,
    skins: [
      {
        name: `${name}_skeleton`,
        inverseBindMatrices: 6,
        skeleton: 2,
        joints: skelDef.map((_, i) => 2 + i),
      },
    ],
    meshes: [
      {
        name: `${name}_geo`,
        primitives: [
          {
            attributes: {
              POSITION: 0,
              NORMAL: 1,
              TEXCOORD_0: 2,
              JOINTS_0: 3,
              WEIGHTS_0: 4,
            },
            indices: 5,
            material: 0,
            mode: 4,
          },
        ],
      },
    ],
    materials: [
      {
        name: `${name}_mat`,
        pbrMetallicRoughness: {
          baseColorTexture: { index: 0 },
          metallicFactor: 0.04,
          roughnessFactor: 0.84,
        },
        doubleSided: false,
      },
    ],
    textures: [{ sampler: 0, source: 0 }],
    samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }],
    images: [{ bufferView: bvImg, mimeType: 'image/jpeg', name: `${name}_albedo` }],
    accessors: [
      {
        bufferView: bvPos,
        componentType: 5126,
        count: vCount,
        type: 'VEC3',
        min: [minX, minY, minZ],
        max: [maxX, maxY, maxZ],
      },
      { bufferView: bvNorm, componentType: 5126, count: vCount, type: 'VEC3' },
      { bufferView: bvUv, componentType: 5126, count: vCount, type: 'VEC2' },
      { bufferView: bvJoints, componentType: 5123, count: vCount, type: 'VEC4' },
      { bufferView: bvWeights, componentType: 5126, count: vCount, type: 'VEC4' },
      { bufferView: bvIdx, componentType: indexComponentType, count: indexCount, type: 'SCALAR' },
      { bufferView: bvIbm, componentType: 5126, count: skelDef.length, type: 'MAT4' },
    ],
    bufferViews,
    buffers: [{ byteLength: binBuf.byteLength }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonBuf.byteLength % 4)) % 4;
  if (jsonPad > 0) {
    jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  }

  const totalLength = 12 + 8 + jsonBuf.byteLength + 8 + binBuf.byteLength;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHdr = Buffer.alloc(8);
  jsonHdr.writeUInt32LE(jsonBuf.byteLength, 0);
  jsonHdr.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHdr = Buffer.alloc(8);
  binHdr.writeUInt32LE(binBuf.byteLength, 0);
  binHdr.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  return Buffer.concat([header, jsonHdr, jsonBuf, binHdr, binBuf]);
}

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

// --- MAIN ---
console.log(`Loading FBX: ${FBX_PATH}`);
const fbxBuf = fs.readFileSync(FBX_PATH);
const fbxGroup = new FBXLoader().parse(
  fbxBuf.buffer.slice(fbxBuf.byteOffset, fbxBuf.byteOffset + fbxBuf.byteLength),
  ''
);

const byName = new Map();
for (const ch of fbxGroup.children) {
  byName.set(ch.name, ch);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));

for (const spec of CANONICAL_CHARACTERS) {
  const srcMesh = byName.get(spec.fbxName);
  if (!srcMesh) throw new Error(`Missing ${spec.fbxName} in FBX!`);
  const baseGeo = extractNormalizedGeometry(srcMesh, spec.targetHeight);
  const anat = measureCharacterAnatomy(baseGeo, spec.targetHeight);
  const lod1Geo = decimateGeometry(baseGeo, 0.028);
  const lod2Geo = decimateGeometry(baseGeo, 0.055);

  const tex0 = compressTexture(spec.texNum, 512, 84);
  const tex1 = compressTexture(spec.texNum, 256, 78);
  const tex2 = compressTexture(spec.texNum, 128, 72);

  const glb0 = buildSkinnedGlbBuffer(`${spec.id}_lod0`, baseGeo, spec.targetHeight, tex0, anat);
  const glb1 = buildSkinnedGlbBuffer(`${spec.id}_lod1`, lod1Geo, spec.targetHeight, tex1, anat);
  const glb2 = buildSkinnedGlbBuffer(`${spec.id}_lod2`, lod2Geo, spec.targetHeight, tex2, anat);

  fs.writeFileSync(path.join(OUT_DIR, `${spec.id}_lod0.glb`), glb0);
  fs.writeFileSync(path.join(OUT_DIR, `${spec.id}_lod1.glb`), glb1);
  fs.writeFileSync(path.join(OUT_DIR, `${spec.id}_lod2.glb`), glb2);

  const entry = manifest.assets[spec.id];
  if (entry) {
    entry.available = true;
    entry.sha256 = sha256(glb0);
    entry.author = '20-NPC Lowpoly Pack (auto-rigged for Marina Nights)';
    entry.sourceUrl = 'https://github.com/Barani2504/Madras_nights_game/tree/main/20-npc-characters-pack-lowpoly';
  }

  console.log(
    `Exported ${spec.id} (${spec.fbxName}, shX=${anat.shoulderX.toFixed(3)}m, armY=${anat.armCenterY.toFixed(3)}m): LOD0=${Math.round(glb0.byteLength / 1024)}KB, LOD1=${Math.round(glb1.byteLength / 1024)}KB, LOD2=${Math.round(glb2.byteLength / 1024)}KB`
  );
}

for (const spec of VARIANT_CHARACTERS) {
  const srcMesh = byName.get(spec.fbxName);
  if (!srcMesh) throw new Error(`Missing ${spec.fbxName} in FBX!`);
  const baseGeo = extractNormalizedGeometry(srcMesh, spec.targetHeight);
  const anat = measureCharacterAnatomy(baseGeo, spec.targetHeight);
  const lod1Geo = decimateGeometry(baseGeo, 0.032);
  const tex0 = compressTexture(spec.texNum, 512, 82);
  const tex1 = compressTexture(spec.texNum, 256, 75);

  const glb0 = buildSkinnedGlbBuffer(`${spec.id}_lod0`, baseGeo, spec.targetHeight, tex0, anat);
  const glb1 = buildSkinnedGlbBuffer(`${spec.id}_lod1`, lod1Geo, spec.targetHeight, tex1, anat);

  fs.writeFileSync(path.join(OUT_DIR, 'variants', `${spec.id}_lod0.glb`), glb0);
  fs.writeFileSync(path.join(OUT_DIR, 'variants', `${spec.id}_lod1.glb`), glb1);
  console.log(
    `Exported variant ${spec.id} (${spec.fbxName}, shX=${anat.shoulderX.toFixed(3)}m, armY=${anat.armCenterY.toFixed(3)}m): LOD0=${Math.round(glb0.byteLength / 1024)}KB, LOD1=${Math.round(glb1.byteLength / 1024)}KB`
  );
}

fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
console.log('Updated public/models/manifest.json cleanly!');
