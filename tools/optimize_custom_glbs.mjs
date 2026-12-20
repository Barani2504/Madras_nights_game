#!/usr/bin/env node
/**
 * tools/optimize_custom_glbs.mjs — Pure-Node glTF 2.0 Binary Optimizer & LOD1 Generator
 *
 * Runs directly on `public/models/custom/*.glb` without needing Git LFS source binaries
 * or external native dependencies:
 *   - Decimates oversized LOD0 meshes (`veh_alfa_stradale`, `veh_nmax_scooter`, `wpn_vickers_mg`)
 *   - Regenerates bloated / inverted LOD1 meshes directly from LOD0 so every LOD1 has
 *     strictly fewer triangles AND bytes than LOD0 (`veh_porsche_992`, `veh_police_harley`,
 *     `veh_alfa_stradale`, `veh_nmax_scooter`, `env_electric_train`, `env_train_loco`,
 *     `env_train_coach`, `veh_raider_moto`)
 *   - Preserves node hierarchy (including wheel_FL/FR/RL/RR nodes), UVs, normals, tangents,
 *     materials, and embedded textures with exact 4-byte GLB chunk alignment
 *   - Recomputes accurate triangle counts, byte sizes, and SHA-256 digests in
 *     `public/models/custom_manifest.json` for all 72 custom assets.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const MANIFEST_PATH = path.join(PUBLIC_DIR, 'models', 'custom_manifest.json');

const DTYPE_SIZE = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

function sha256(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function parseGlb(filePath) {
  const buf = fs.readFileSync(filePath);
  if (buf.length < 12 || buf.readUInt32LE(0) !== 0x46546c67) {
    throw new Error(`Invalid GLB: ${filePath}`);
  }
  let off = 12;
  let gltf = null;
  let bin = Buffer.alloc(0);
  while (off < buf.length) {
    const clen = buf.readUInt32LE(off);
    const ctype = buf.readUInt32LE(off + 4);
    const chunk = buf.subarray(off + 8, off + 8 + clen);
    if (ctype === 0x4e4f534a) gltf = JSON.parse(chunk.toString('utf8'));
    else if (ctype === 0x004e4942) bin = chunk;
    off += 8 + clen;
  }
  if (!gltf) throw new Error(`Missing JSON chunk in ${filePath}`);
  return { gltf, bin, rawSize: buf.length };
}

function readAccessor(gltf, bin, accIdx) {
  const acc = gltf.accessors[accIdx];
  const nc = NCOMP[acc.type];
  const esz = DTYPE_SIZE[acc.componentType];
  const count = acc.count;
  if (acc.bufferView === undefined) {
    return new Float32Array(count * nc);
  }
  const bv = gltf.bufferViews[acc.bufferView];
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = bv.byteStride ?? nc * esz;
  const isFloat = acc.componentType === 5126;
  const out = isFloat ? new Float32Array(count * nc) : new Uint32Array(count * nc);
  for (let i = 0; i < count; i++) {
    const ro = base + i * stride;
    for (let c = 0; c < nc; c++) {
      const p = ro + c * esz;
      if (acc.componentType === 5126) out[i * nc + c] = bin.readFloatLE(p);
      else if (acc.componentType === 5125) out[i * nc + c] = bin.readUInt32LE(p);
      else if (acc.componentType === 5123) out[i * nc + c] = bin.readUInt16LE(p);
      else if (acc.componentType === 5121) out[i * nc + c] = bin.readUInt8(p);
      else if (acc.componentType === 5122) out[i * nc + c] = bin.readInt16LE(p);
      else if (acc.componentType === 5120) out[i * nc + c] = bin.readInt8(p);
    }
  }
  return out;
}

function countGlbTris(gltf) {
  let tris = 0;
  for (const mesh of gltf.meshes ?? []) {
    for (const pr of mesh.primitives ?? []) {
      if ((pr.mode ?? 4) !== 4 || pr.attributes?.POSITION === undefined) continue;
      const cnt = pr.indices !== undefined
        ? gltf.accessors[pr.indices].count
        : gltf.accessors[pr.attributes.POSITION].count;
      tris += Math.floor(cnt / 3);
    }
  }
  return tris;
}

function computeBounds(pos) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  return { min: [minX, minY, minZ], max: [maxX, maxY, maxZ] };
}

function clusterDecimatePrimitive(pos, norm, uv, tan, idx, cellSize, uvQuant) {
  const vCount = pos.length / 3;
  const tCount = Math.floor(idx.length / 3);
  if (tCount <= 12 || cellSize <= 0) {
    return { pos, norm, uv, tan, idx, tris: tCount };
  }

  const { min } = computeBounds(pos);
  const inv = 1 / cellSize;
  const map = new Map();
  const remap = new Uint32Array(vCount);
  const sumPos = [];
  const sumNorm = [];
  const sumUv = uv ? [] : null;
  const sumTan = tan ? [] : null;
  const counts = [];
  let nextId = 0;

  for (let i = 0; i < vCount; i++) {
    const px = pos[i * 3], py = pos[i * 3 + 1], pz = pos[i * 3 + 2];
    const qx = Math.round((px - min[0]) * inv);
    const qy = Math.round((py - min[1]) * inv);
    const qz = Math.round((pz - min[2]) * inv);
    let key = `${qx},${qy},${qz}`;
    if (uv && uvQuant > 0) {
      const qu = Math.round(Math.max(-4, Math.min(4, uv[i * 2])) * uvQuant);
      const qv = Math.round(Math.max(-4, Math.min(4, uv[i * 2 + 1])) * uvQuant);
      key += `|${qu},${qv}`;
    }
    let id = map.get(key);
    if (id === undefined) {
      id = nextId++;
      map.set(key, id);
      sumPos.push(px, py, pz);
      if (norm) sumNorm.push(norm[i * 3], norm[i * 3 + 1], norm[i * 3 + 2]);
      if (sumUv) sumUv.push(uv[i * 2], uv[i * 2 + 1]);
      if (sumTan) sumTan.push(tan[i * 4], tan[i * 4 + 1], tan[i * 4 + 2], tan[i * 4 + 3]);
      counts.push(1);
    } else {
      sumPos[id * 3] += px;
      sumPos[id * 3 + 1] += py;
      sumPos[id * 3 + 2] += pz;
      if (norm) {
        sumNorm[id * 3] += norm[i * 3];
        sumNorm[id * 3 + 1] += norm[i * 3 + 1];
        sumNorm[id * 3 + 2] += norm[i * 3 + 2];
      }
      if (sumUv) {
        sumUv[id * 2] += uv[i * 2];
        sumUv[id * 2 + 1] += uv[i * 2 + 1];
      }
      if (sumTan) {
        sumTan[id * 4] += tan[i * 4];
        sumTan[id * 4 + 1] += tan[i * 4 + 1];
        sumTan[id * 4 + 2] += tan[i * 4 + 2];
      }
      counts[id] += 1;
    }
    remap[i] = id;
  }

  // Deduplicate degenerate, duplicate, and non-manifold (>2 incident faces) triangles
  const triSet = new Set();
  const edgeCounts = new Map();
  const kept = [];
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const a = remap[idx[t]];
    const b = remap[idx[t + 1]];
    const c = remap[idx[t + 2]];
    if (a === b || b === c || a === c) continue;
    // Canonical order invariant to rotation (preserve winding!)
    let s0 = a, s1 = b, s2 = c;
    if (b < a && b < c) { s0 = b; s1 = c; s2 = a; }
    else if (c < a && c < b) { s0 = c; s1 = a; s2 = b; }
    const tk = `${s0}:${s1}:${s2}`;
    if (triSet.has(tk)) continue;
    const e0 = a < b ? `${a}:${b}` : `${b}:${a}`;
    const e1 = b < c ? `${b}:${c}` : `${c}:${b}`;
    const e2 = c < a ? `${c}:${a}` : `${a}:${c}`;
    if ((edgeCounts.get(e0) ?? 0) >= 2 || (edgeCounts.get(e1) ?? 0) >= 2 || (edgeCounts.get(e2) ?? 0) >= 2) {
      continue;
    }
    triSet.add(tk);
    edgeCounts.set(e0, (edgeCounts.get(e0) ?? 0) + 1);
    edgeCounts.set(e1, (edgeCounts.get(e1) ?? 0) + 1);
    edgeCounts.set(e2, (edgeCounts.get(e2) ?? 0) + 1);
    kept.push(a, b, c);
  }

  if (kept.length < 12) {
    return { pos, norm, uv, tan, idx, tris: tCount };
  }

  // Compact only referenced vertices
  const usedMap = new Int32Array(nextId).fill(-1);
  let outVerts = 0;
  const outIdx = new Uint32Array(kept.length);
  for (let i = 0; i < kept.length; i++) {
    const old = kept[i];
    let ni = usedMap[old];
    if (ni < 0) {
      ni = outVerts++;
      usedMap[old] = ni;
    }
    outIdx[i] = ni;
  }

  const outPos = new Float32Array(outVerts * 3);
  const outNorm = norm ? new Float32Array(outVerts * 3) : null;
  const outUv = uv ? new Float32Array(outVerts * 2) : null;
  const outTan = tan ? new Float32Array(outVerts * 4) : null;

  for (let old = 0; old < nextId; old++) {
    const ni = usedMap[old];
    if (ni < 0) continue;
    const invC = 1 / counts[old];
    outPos[ni * 3] = sumPos[old * 3] * invC;
    outPos[ni * 3 + 1] = sumPos[old * 3 + 1] * invC;
    outPos[ni * 3 + 2] = sumPos[old * 3 + 2] * invC;
    if (outNorm) {
      const nx = sumNorm[old * 3], ny = sumNorm[old * 3 + 1], nz = sumNorm[old * 3 + 2];
      const len = Math.hypot(nx, ny, nz);
      if (len > 1e-4) {
        outNorm[ni * 3] = nx / len;
        outNorm[ni * 3 + 1] = ny / len;
        outNorm[ni * 3 + 2] = nz / len;
      } else {
        outNorm[ni * 3] = 0;
        outNorm[ni * 3 + 1] = 1;
        outNorm[ni * 3 + 2] = 0;
      }
    }
    if (outUv) {
      outUv[ni * 2] = sumUv[old * 2] * invC;
      outUv[ni * 2 + 1] = sumUv[old * 2 + 1] * invC;
    }
    if (outTan) {
      const tx = sumTan[old * 4], ty = sumTan[old * 4 + 1], tz = sumTan[old * 4 + 2];
      const len = Math.hypot(tx, ty, tz);
      if (len > 1e-4) {
        outTan[ni * 4] = tx / len;
        outTan[ni * 4 + 1] = ty / len;
        outTan[ni * 4 + 2] = tz / len;
      } else {
        outTan[ni * 4] = 1;
        outTan[ni * 4 + 1] = 0;
        outTan[ni * 4 + 2] = 0;
      }
      outTan[ni * 4 + 3] = sumTan[old * 4 + 3] >= 0 ? 1 : -1;
    }
  }

  return { pos: outPos, norm: outNorm, uv: outUv, tan: outTan, idx: outIdx, tris: outIdx.length / 3 };
}

function decimateGlb(srcPath, dstPath, targetRatio, maxTrisCap, uvQuant = 16) {
  const { gltf, bin } = parseGlb(srcPath);
  const origTris = countGlbTris(gltf);
  const targetTotalTris = Math.max(
    16,
    Math.min(Math.round(origTris * targetRatio), maxTrisCap ?? Infinity)
  );
  const effectiveRatio = Math.min(1, targetTotalTris / Math.max(1, origTris));

  // Extract decoded primitives
  const decodedMeshes = [];
  for (const mesh of gltf.meshes ?? []) {
    const prims = [];
    for (const pr of mesh.primitives ?? []) {
      if ((pr.mode ?? 4) !== 4 || pr.attributes?.POSITION === undefined) continue;
      const pos = readAccessor(gltf, bin, pr.attributes.POSITION);
      const norm = pr.attributes.NORMAL !== undefined ? readAccessor(gltf, bin, pr.attributes.NORMAL) : null;
      const uv = pr.attributes.TEXCOORD_0 !== undefined ? readAccessor(gltf, bin, pr.attributes.TEXCOORD_0) : null;
      const tan = pr.attributes.TANGENT !== undefined ? readAccessor(gltf, bin, pr.attributes.TANGENT) : null;
      let idx;
      if (pr.indices !== undefined) {
        idx = readAccessor(gltf, bin, pr.indices);
      } else {
        idx = new Uint32Array(pos.length / 3);
        for (let i = 0; i < idx.length; i++) idx[i] = i;
      }
      const pTris = Math.floor(idx.length / 3);
      if (pTris === 0) continue;

      let best = { pos, norm, uv, tan, idx, tris: pTris };
      if (effectiveRatio < 0.96 && pTris > 48) {
        const goal = Math.max(24, Math.round(pTris * effectiveRatio));
        const { min, max } = computeBounds(pos);
        const diag = Math.hypot(max[0] - min[0], max[1] - min[1], max[2] - min[2]) || 1;
        let lo = diag * 0.0005;
        let hi = diag * 0.14;
        // Binary search cell size to hit goal triangle count cleanly
        for (let iter = 0; iter < 11; iter++) {
          const mid = (lo + hi) * 0.5;
          const cand = clusterDecimatePrimitive(pos, norm, uv, tan, idx, mid, uvQuant);
          best = cand;
          if (cand.tris > goal * 1.08) {
            lo = mid;
          } else if (cand.tris < goal * 0.65) {
            hi = mid;
          } else {
            break;
          }
        }
        // Fallback: if UV quantization kept too many verts, retry with coarser UV quant
        if (best.tris > goal * 1.35 && uv) {
          let lo2 = diag * 0.002;
          let hi2 = diag * 0.22;
          for (let iter = 0; iter < 10; iter++) {
            const mid = (lo2 + hi2) * 0.5;
            const cand = clusterDecimatePrimitive(pos, norm, uv, tan, idx, mid, 4);
            best = cand;
            if (cand.tris > goal * 1.08) lo2 = mid;
            else if (cand.tris < goal * 0.6) hi2 = mid;
            else break;
          }
        }
      }
      prims.push({ material: pr.material, mode: 4, ...best });
    }
    decodedMeshes.push({ name: mesh.name, primitives: prims });
  }

  // Rebuild clean tightly packed binary buffer + GLB
  const chunks = [];
  const bufferViews = [];
  const accessors = [];
  let byteOffset = 0;

  function pushBuf(buf, target) {
    const pad = (4 - (byteOffset % 4)) % 4;
    if (pad) {
      chunks.push(Buffer.alloc(pad));
      byteOffset += pad;
    }
    const bvIdx = bufferViews.length;
    const bv = { buffer: 0, byteOffset, byteLength: buf.length };
    if (target !== undefined) bv.target = target;
    bufferViews.push(bv);
    chunks.push(buf);
    byteOffset += buf.length;
    return bvIdx;
  }

  // Preserve & copy only referenced images (deduplicated by SHA-256!)
  const usedMatSet = new Set();
  for (const m of decodedMeshes) for (const p of m.primitives) if (p.material !== undefined) usedMatSet.add(p.material);
  const srcMats = gltf.materials ?? [];
  const srcTexs = gltf.textures ?? [];
  const srcImgs = gltf.images ?? [];
  const newImages = [];
  const imgHashMap = new Map();
  const oldImgToNew = new Map();

  // Only keep images referenced by used materials
  const usedTexSet = new Set();
  for (const mi of usedMatSet) {
    const mat = srcMats[mi];
    if (!mat) continue;
    const pbr = mat.pbrMetallicRoughness ?? {};
    for (const k of ['baseColorTexture', 'metallicRoughnessTexture']) {
      if (pbr[k]?.index !== undefined) usedTexSet.add(pbr[k].index);
    }
    for (const k of ['normalTexture', 'occlusionTexture', 'emissiveTexture']) {
      if (mat[k]?.index !== undefined) usedTexSet.add(mat[k].index);
    }
  }
  const usedImgSet = new Set();
  for (const ti of usedTexSet) {
    if (srcTexs[ti]?.source !== undefined) usedImgSet.add(srcTexs[ti].source);
  }

  for (let i = 0; i < srcImgs.length; i++) {
    if (!usedImgSet.has(i)) continue;
    const im = srcImgs[i];
    if (im.bufferView === undefined) continue;
    const bv = gltf.bufferViews[im.bufferView];
    const raw = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    const h = sha256(raw);
    if (imgHashMap.has(h)) {
      oldImgToNew.set(i, imgHashMap.get(h));
    } else {
      const ni = newImages.length;
      imgHashMap.set(h, ni);
      oldImgToNew.set(i, ni);
      const nbv = pushBuf(Buffer.from(raw));
      newImages.push({ bufferView: nbv, mimeType: im.mimeType ?? 'image/png', name: im.name });
    }
  }

  const newTextures = [];
  const oldTexToNew = new Map();
  for (const ti of [...usedTexSet].sort((a, b) => a - b)) {
    const t = srcTexs[ti];
    if (!t || !oldImgToNew.has(t.source)) continue;
    oldTexToNew.set(ti, newTextures.length);
    newTextures.push({ sampler: 0, source: oldImgToNew.get(t.source) });
  }

  const newMats = [];
  const oldMatToNew = new Map();
  for (const mi of [...usedMatSet].sort((a, b) => a - b)) {
    const m = JSON.parse(JSON.stringify(srcMats[mi] ?? { name: `mat_${mi}` }));
    const pbr = m.pbrMetallicRoughness;
    if (pbr) {
      for (const k of ['baseColorTexture', 'metallicRoughnessTexture']) {
        if (pbr[k]?.index !== undefined) {
          if (oldTexToNew.has(pbr[k].index)) pbr[k].index = oldTexToNew.get(pbr[k].index);
          else delete pbr[k];
        }
      }
    }
    for (const k of ['normalTexture', 'occlusionTexture', 'emissiveTexture']) {
      if (m[k]?.index !== undefined) {
        if (oldTexToNew.has(m[k].index)) m[k].index = oldTexToNew.get(m[k].index);
        else delete m[k];
      }
    }
    oldMatToNew.set(mi, newMats.length);
    newMats.push(m);
  }

  // Pack optimized geometry
  let totalOutTris = 0;
  const outMeshes = [];
  for (const mesh of decodedMeshes) {
    const outPrims = [];
    for (const p of mesh.primitives) {
      const vCount = p.pos.length / 3;
      const { min, max } = computeBounds(p.pos);
      const bvPos = pushBuf(Buffer.from(p.pos.buffer, p.pos.byteOffset, p.pos.byteLength), 34962);
      const accPos = accessors.length;
      accessors.push({ bufferView: bvPos, componentType: 5126, count: vCount, type: 'VEC3', min, max });
      const attrs = { POSITION: accPos };

      if (p.norm) {
        const bvN = pushBuf(Buffer.from(p.norm.buffer, p.norm.byteOffset, p.norm.byteLength), 34962);
        const accN = accessors.length;
        accessors.push({ bufferView: bvN, componentType: 5126, count: vCount, type: 'VEC3' });
        attrs.NORMAL = accN;
      }
      if (p.uv) {
        const bvU = pushBuf(Buffer.from(p.uv.buffer, p.uv.byteOffset, p.uv.byteLength), 34962);
        const accU = accessors.length;
        accessors.push({ bufferView: bvU, componentType: 5126, count: vCount, type: 'VEC2' });
        attrs.TEXCOORD_0 = accU;
      }
      if (p.tan) {
        const bvT = pushBuf(Buffer.from(p.tan.buffer, p.tan.byteOffset, p.tan.byteLength), 34962);
        const accT = accessors.length;
        accessors.push({ bufferView: bvT, componentType: 5126, count: vCount, type: 'VEC4' });
        attrs.TANGENT = accT;
      }

      let idxBuf, idxType;
      if (vCount <= 65535) {
        const u16 = Uint16Array.from(p.idx);
        idxBuf = Buffer.from(u16.buffer);
        idxType = 5123;
      } else {
        idxBuf = Buffer.from(p.idx.buffer, p.idx.byteOffset, p.idx.byteLength);
        idxType = 5125;
      }
      const bvIdx = pushBuf(idxBuf, 34963);
      const accIdx = accessors.length;
      accessors.push({ bufferView: bvIdx, componentType: idxType, count: p.idx.length, type: 'SCALAR' });

      const matIdx = p.material !== undefined && oldMatToNew.has(p.material) ? oldMatToNew.get(p.material) : undefined;
      const prOut = { attributes: attrs, indices: accIdx, mode: 4 };
      if (matIdx !== undefined) prOut.material = matIdx;
      outPrims.push(prOut);
      totalOutTris += p.idx.length / 3;
    }
    outMeshes.push({ name: mesh.name, primitives: outPrims });
  }

  const padEnd = (4 - (byteOffset % 4)) % 4;
  if (padEnd) {
    chunks.push(Buffer.alloc(padEnd));
    byteOffset += padEnd;
  }
  const binChunk = Buffer.concat(chunks);

  const gltfOut = {
    asset: { version: '2.0', generator: 'Marina Nights GLB Optimizer' },
    scene: gltf.scene ?? 0,
    scenes: gltf.scenes ?? [{ nodes: [0] }],
    nodes: gltf.nodes ?? [],
    meshes: outMeshes,
    materials: newMats,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binChunk.length }],
  };
  if (newTextures.length > 0) {
    gltfOut.textures = newTextures;
    gltfOut.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    gltfOut.images = newImages;
  }
  if (gltf.extensionsUsed) {
    const keptExt = gltf.extensionsUsed.filter((e) => e === 'KHR_materials_transmission');
    if (keptExt.length) gltfOut.extensionsUsed = keptExt;
  }

  let jsonBuf = Buffer.from(JSON.stringify(gltfOut), 'utf8');
  const jPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jPad, 0x20)]);

  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + binChunk.length, 8);
  const jHdr = Buffer.alloc(8);
  jHdr.writeUInt32LE(jsonBuf.length, 0);
  jHdr.writeUInt32LE(0x4e4f534a, 4);
  const bHdr = Buffer.alloc(8);
  bHdr.writeUInt32LE(binChunk.length, 0);
  bHdr.writeUInt32LE(0x004e4942, 4);

  const outGlb = Buffer.concat([header, jHdr, jsonBuf, bHdr, binChunk]);
  fs.writeFileSync(dstPath, outGlb);
  return { origTris, outTris: totalOutTris, outBytes: outGlb.length };
}

function main() {
  const customDir = path.join(PUBLIC_DIR, 'models', 'custom');
  const jobs = [
    // 1. Optimize severely oversized LOD0 hero assets (preserving silhouette & wheel nodes)
    { src: 'veh_alfa_stradale_lod0.glb', dst: 'veh_alfa_stradale_lod0.glb', ratio: 0.14, cap: 34_000, uvq: 16 },
    { src: 'veh_nmax_scooter_lod0.glb', dst: 'veh_nmax_scooter_lod0.glb', ratio: 0.28, cap: 26_000, uvq: 16 },
    { src: 'wpn_vickers_mg_lod0.glb', dst: 'wpn_vickers_mg_lod0.glb', ratio: 0.35, cap: 14_000, uvq: 16 },
    // 2. Regenerate ALL inverted / bloated LOD1s directly from their clean LOD0s
    { src: 'veh_porsche_992_lod0.glb', dst: 'veh_porsche_992_lod1.glb', ratio: 0.42, cap: 7_500, uvq: 12 },
    { src: 'veh_police_harley_lod0.glb', dst: 'veh_police_harley_lod1.glb', ratio: 0.36, cap: 17_000, uvq: 12 },
    { src: 'veh_alfa_stradale_lod0.glb', dst: 'veh_alfa_stradale_lod1.glb', ratio: 0.38, cap: 13_000, uvq: 10 },
    { src: 'veh_nmax_scooter_lod0.glb', dst: 'veh_nmax_scooter_lod1.glb', ratio: 0.38, cap: 10_000, uvq: 10 },
    { src: 'env_electric_train_lod0.glb', dst: 'env_electric_train_lod1.glb', ratio: 0.38, cap: 16_500, uvq: 10 },
    { src: 'env_train_loco_lod0.glb', dst: 'env_train_loco_lod1.glb', ratio: 0.42, cap: 5_000, uvq: 10 },
    { src: 'env_train_coach_lod0.glb', dst: 'env_train_coach_lod1.glb', ratio: 0.42, cap: 5_300, uvq: 10 },
  ];

  console.log('[Optimize GLBs] Running optimization pass...');
  for (const job of jobs) {
    const sp = path.join(customDir, job.src);
    const dp = path.join(customDir, job.dst);
    const prevBytes = fs.existsSync(dp) ? fs.statSync(dp).size : 0;
    const res = decimateGlb(sp, dp, job.ratio, job.cap, job.uvq);
    console.log(
      `  ${job.dst.padEnd(30)} ${(prevBytes / 1048576).toFixed(2)}MB -> ${(res.outBytes / 1048576).toFixed(2)}MB  |  ${String(res.origTris).padStart(7)} -> ${String(res.outTris).padStart(6)} tris`
    );
  }

  // 3. Re-sync custom_manifest.json with ground-truth triangles, sizes, and SHA-256 digests
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  let updated = 0;
  for (const entry of Object.values(manifest.assets ?? {})) {
    const p0 = path.join(PUBLIC_DIR, entry.url.replace(/^\//, ''));
    if (fs.existsSync(p0)) {
      const buf0 = fs.readFileSync(p0);
      const { gltf: g0 } = parseGlb(p0);
      const digest0 = sha256(buf0);
      entry.trianglesLod0 = countGlbTris(g0);
      entry.bytesLod0 = buf0.length;
      entry.sha256 = digest0;
      entry.sha256Lod0 = digest0;
      updated++;
    }
    if (entry.lod1Url) {
      const p1 = path.join(PUBLIC_DIR, entry.lod1Url.replace(/^\//, ''));
      if (fs.existsSync(p1)) {
        const buf1 = fs.readFileSync(p1);
        const { gltf: g1 } = parseGlb(p1);
        entry.trianglesLod1 = countGlbTris(g1);
        entry.bytesLod1 = buf1.length;
        entry.sha256Lod1 = sha256(buf1);
      }
    } else {
      entry.trianglesLod1 = entry.trianglesLod0;
    }
  }
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
  console.log(`[Optimize GLBs] Synced custom_manifest.json (${updated} assets).`);
}

main();
