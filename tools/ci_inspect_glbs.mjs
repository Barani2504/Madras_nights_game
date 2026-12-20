#!/usr/bin/env node
/**
 * tools/ci_inspect_glbs.mjs — CI Asset Inspection Gate using `gltf-transform inspect`
 *
 * Inspects every GLB listed in `public/models/custom_manifest.json` using
 * `@gltf-transform/cli` (`gltf-transform inspect`) when installed (local `node_modules/.bin`
 * or global `PATH`), reports:
 *   - triangle count & file size against category budgets
 *   - true duplicate vertices sharing (POSITION, NORMAL, TEXCOORD_0)
 *   - UV/hard-edge seam splits (informational — expected in glTF 2.0)
 *   - mesh-topology non-manifold edges (exact shared index edges with >2 incident faces)
 *
 * Usage:
 *   node tools/ci_inspect_glbs.mjs [--strict]
 */

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');
const MANIFEST_PATH = path.join(PUBLIC_DIR, 'models', 'custom_manifest.json');

const BUDGETS = {
  maxTrisByCategory: {
    landmark: 500_000,
    vehicle: 450_000,
    building: 180_000,
    infrastructure: 180_000,
    railway: 180_000,
    character: 80_000,
    weapon: 60_000,
    prop: 80_000,
  },
  maxFileBytes: 45 * 1024 * 1024,
  // Strict zero-regression ceilings enforced on QEM-repaired assets
  repairedAssetIds: new Set([
    'env_hindu_temple',
    'veh_porsche_992',
    'veh_police_harley',
    'veh_alfa_stradale',
    'veh_nmax_scooter',
  ]),
  repairedMaxTopoNonManifoldRatio: 0.02,
  repairedMaxTrueDuplicateVertRatio: 0.01,
  legacyMaxTopoNonManifoldRatio: 0.25,
  legacyMaxTrueDuplicateVertRatio: 0.50,
};

function readVecAttribute(gltf, bin, accIdx, components) {
  if (accIdx === undefined) return null;
  const acc = gltf.accessors[accIdx];
  if (!acc || acc.bufferView === undefined) return null;
  const bv = gltf.bufferViews[acc.bufferView];
  const base = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
  const stride = bv.byteStride ?? components * 4;
  return { count: acc.count, base, stride, components };
}

function parseGlbTopology(filePath) {
  const buf = fs.readFileSync(filePath);
  const sha256 = crypto.createHash('sha256').update(buf).digest('hex');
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

  let totalVerts = 0;
  let totalTris = 0;
  let topoNonManifold = 0;
  let trueDupVerts = 0;
  let seamSplits = 0;
  let nanVerts = 0;
  let badNormals = 0;
  let globalMinY = Infinity;
  let wheelMinY = Infinity;
  let hasWheels = false;

  const wheelMeshIdx = new Set();
  for (const node of gltf?.nodes ?? []) {
    if (node.mesh !== undefined && /^wheel[_-]/i.test(node.name ?? '')) {
      wheelMeshIdx.add({ mesh: node.mesh, ty: node.translation?.[1] ?? 0 });
      hasWheels = true;
    }
  }

  const meshList = gltf?.meshes ?? [];
  for (let mi = 0; mi < meshList.length; mi++) {
    const mesh = meshList[mi];
    for (const pr of mesh.primitives ?? []) {
      if ((pr.mode ?? 4) !== 4 || pr.attributes?.POSITION === undefined) continue;
      const posInfo = readVecAttribute(gltf, bin, pr.attributes.POSITION, 3);
      if (!posInfo) continue;
      const nrmInfo = readVecAttribute(gltf, bin, pr.attributes.NORMAL, 3);
      const uvInfo = readVecAttribute(gltf, bin, pr.attributes.TEXCOORD_0, 2);

      const seenPos = new Set();
      const seenFull = new Map();
      const canonFull = new Int32Array(posInfo.count);
      let uniqueFull = 0;
      let primMinY = Infinity;

      for (let i = 0; i < posInfo.count; i++) {
        const qp = posInfo.base + i * posInfo.stride;
        const px = bin.readFloatLE(qp);
        const py = bin.readFloatLE(qp + 4);
        const pz = bin.readFloatLE(qp + 8);
        if (!Number.isFinite(px) || !Number.isFinite(py) || !Number.isFinite(pz)) {
          nanVerts++;
          canonFull[i] = i;
          continue;
        }
        if (py < primMinY) primMinY = py;
        const pk = `${Math.round(px * 10000)},${Math.round(py * 10000)},${Math.round(pz * 10000)}`;
        let nk = '';
        if (nrmInfo && i < nrmInfo.count) {
          const qn = nrmInfo.base + i * nrmInfo.stride;
          const nx = bin.readFloatLE(qn);
          const ny = bin.readFloatLE(qn + 4);
          const nz = bin.readFloatLE(qn + 8);
          const nlen = Math.hypot(nx, ny, nz);
          if (!Number.isFinite(nlen) || nlen <= 0.5) {
            badNormals++;
          }
          nk = `${Math.round(nx * 1000)},${Math.round(ny * 1000)},${Math.round(nz * 1000)}`;
        }
        let uk = '';
        if (uvInfo && i < uvInfo.count) {
          const qu = uvInfo.base + i * uvInfo.stride;
          uk = `${Math.round(bin.readFloatLE(qu) * 10000)},${Math.round(bin.readFloatLE(qu + 4) * 10000)}`;
        }

        const fk = `${pk}|${nk}|${uk}`;
        let id = seenFull.get(fk);
        if (id === undefined) {
          id = uniqueFull++;
          seenFull.set(fk, id);
          if (seenPos.has(pk)) {
            seamSplits++;
          } else {
            seenPos.add(pk);
          }
        } else {
          trueDupVerts++;
        }
        canonFull[i] = id;
      }
      totalVerts += posInfo.count;

      if (primMinY < globalMinY) globalMinY = primMinY;
      for (const wm of wheelMeshIdx) {
        if (wm.mesh === mi && primMinY + wm.ty < wheelMinY) {
          wheelMinY = primMinY + wm.ty;
        }
      }

      if (pr.indices === undefined) continue;
      const iAcc = gltf.accessors[pr.indices];
      if (!iAcc || iAcc.bufferView === undefined) continue;
      const iBv = gltf.bufferViews[iAcc.bufferView];
      const iBase = (iBv.byteOffset ?? 0) + (iAcc.byteOffset ?? 0);
      const esz = iAcc.componentType === 5125 ? 4 : iAcc.componentType === 5123 ? 2 : 1;
      const iStride = iBv.byteStride ?? esz;
      const edgeCounts = new Map();
      const readI = (n) => {
        const pos = iBase + n * iStride;
        return iAcc.componentType === 5125
          ? bin.readUInt32LE(pos)
          : iAcc.componentType === 5123
            ? bin.readUInt16LE(pos)
            : bin.readUInt8(pos);
      };

      for (let t = 0; t + 2 < iAcc.count; t += 3) {
        const a = canonFull[readI(t)];
        const b = canonFull[readI(t + 1)];
        const c = canonFull[readI(t + 2)];
        if (a === b || b === c || a === c) continue;
        totalTris++;
        for (const [u, v] of [[a, b], [b, c], [c, a]]) {
          const ek = u < v ? `${u}:${v}` : `${v}:${u}`;
          edgeCounts.set(ek, (edgeCounts.get(ek) ?? 0) + 1);
        }
      }
      for (const cnt of edgeCounts.values()) {
        if (cnt > 2) topoNonManifold++;
      }
    }
  }

  return {
    sizeBytes: buf.length,
    sha256,
    totalVerts,
    totalTris,
    topoNonManifold,
    trueDupVerts,
    seamSplits,
    nanVerts,
    badNormals,
    globalMinY: Number.isFinite(globalMinY) ? globalMinY : 0,
    wheelMinY: hasWheels && Number.isFinite(wheelMinY) ? wheelMinY : null,
  };
}

function resolveGltfTransformBin() {
  const name = process.platform === 'win32' ? 'gltf-transform.cmd' : 'gltf-transform';
  const localBin = path.join(ROOT, 'node_modules', '.bin', name);
  if (fs.existsSync(localBin)) return localBin;
  const probe = spawnSync(name, ['--version'], { encoding: 'utf8' });
  if (probe.status === 0) return name;
  return null;
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const entries = Object.values(manifest.assets ?? {});
  const useStrict = process.argv.includes('--strict');
  let failed = 0;

  console.log(`[CI GLB Inspect] Checking ${entries.length} assets from custom_manifest.json${useStrict ? ' (--strict)' : ''}...`);

  const cliBin = resolveGltfTransformBin();
  if (!cliBin) {
    console.log('[CI GLB Inspect] gltf-transform CLI not found locally or in PATH; running built-in binary inspector.');
  } else {
    console.log(`[CI GLB Inspect] Using gltf-transform CLI: ${cliBin}`);
  }

  for (const entry of entries) {
    const filePath = path.join(PUBLIC_DIR, entry.url.replace(/^\//, ''));
    if (!fs.existsSync(filePath)) {
      console.error(`  [FAIL] Missing GLB: ${entry.id} -> ${filePath}`);
      failed++;
      continue;
    }

    if (cliBin) {
      const res = spawnSync(cliBin, ['inspect', filePath, '--format', 'md'], {
        encoding: 'utf8',
      });
      if (res.status !== 0) {
        console.error(`  [FAIL] gltf-transform inspect failed on ${entry.id}:\n${res.stderr || res.stdout}`);
        failed++;
        continue;
      }
    }

    const stats = parseGlbTopology(filePath);
    const triBudget = BUDGETS.maxTrisByCategory[entry.category] ?? 180_000;
    const nmRatio = stats.totalTris > 0 ? stats.topoNonManifold / (stats.totalTris * 1.5) : 0;
    const dupRatio = stats.totalVerts > 0 ? stats.trueDupVerts / stats.totalVerts : 0;
    const issues = [];
    if (stats.nanVerts > 0) {
      issues.push(`${stats.nanVerts} NaN/Inf vertices`);
    }
    if (useStrict && stats.badNormals > 0) {
      issues.push(`${stats.badNormals} degenerate/NaN normals`);
    }
    if (stats.sizeBytes > BUDGETS.maxFileBytes) {
      issues.push(`size ${(stats.sizeBytes / 1048576).toFixed(1)}MB > ${BUDGETS.maxFileBytes / 1048576}MB`);
    }
    if (stats.totalTris > triBudget) {
      issues.push(`tris ${stats.totalTris} > budget ${triBudget}`);
    }
    if (useStrict && entry.sha256Lod0 && entry.sha256Lod0 !== stats.sha256) {
      issues.push(`LOD0 SHA-256 mismatch vs custom_manifest.json`);
    }

    const isRepaired = BUDGETS.repairedAssetIds.has(entry.id);
    const maxNmRatio = isRepaired
      ? BUDGETS.repairedMaxTopoNonManifoldRatio
      : BUDGETS.legacyMaxTopoNonManifoldRatio;
    const maxDupRatio = isRepaired
      ? BUDGETS.repairedMaxTrueDuplicateVertRatio
      : BUDGETS.legacyMaxTrueDuplicateVertRatio;
    if (useStrict && nmRatio > maxNmRatio) {
      issues.push(`topo non-manifold ${stats.topoNonManifold} (${(nmRatio * 100).toFixed(1)}% > ${(maxNmRatio * 100).toFixed(0)}%)`);
    }
    if (useStrict && dupRatio > maxDupRatio) {
      issues.push(`true dup verts ${stats.trueDupVerts} (${(dupRatio * 100).toFixed(1)}% > ${(maxDupRatio * 100).toFixed(0)}%)`);
    }

    // Strict monotonic LOD1 check (actual disk bytes + triangles)
    if (entry.lod1Url) {
      const lod1Path = path.join(PUBLIC_DIR, entry.lod1Url.replace(/^\//, ''));
      if (!fs.existsSync(lod1Path)) {
        issues.push(`missing LOD1 file ${entry.lod1Url}`);
      } else {
        const lod1Stats = parseGlbTopology(lod1Path);
        if (lod1Stats.nanVerts > 0) {
          issues.push(`LOD1 has ${lod1Stats.nanVerts} NaN/Inf vertices`);
        }
        if (useStrict && entry.sha256Lod1 && entry.sha256Lod1 !== lod1Stats.sha256) {
          issues.push(`LOD1 SHA-256 mismatch vs custom_manifest.json`);
        }
        if (useStrict && lod1Stats.badNormals > 0) {
          issues.push(`LOD1 has ${lod1Stats.badNormals} degenerate/NaN normals`);
        }
        if (lod1Stats.totalTris > stats.totalTris) {
          issues.push(`inverted LOD1 tris (${lod1Stats.totalTris} > LOD0 ${stats.totalTris})`);
        }
        if (lod1Stats.sizeBytes > stats.sizeBytes * 1.05) {
          issues.push(`bloated LOD1 bytes (${(lod1Stats.sizeBytes / 1024).toFixed(0)}KB > LOD0 ${(stats.sizeBytes / 1024).toFixed(0)}KB)`);
        }
      }
    }

    // Wheel grounding check (matches ±0.02 m ground-plane contract)
    if (stats.wheelMinY !== null && Math.abs(stats.wheelMinY) > 0.02) {
      console.warn(
        `  [WARN] ${entry.id}: wheel.minY=${stats.wheelMinY.toFixed(3)}m (expected within ±0.02m of 0.00m)`
      );
    }

    if (issues.length > 0) {
      console.error(`  [FAIL] ${entry.id}: ${issues.join('; ')}`);
      failed++;
    } else if (stats.topoNonManifold > 0 || stats.trueDupVerts > 0) {
      console.log(
        `  [OK]   ${entry.id.padEnd(26)} tris=${String(stats.totalTris).padStart(7)}  nonManifold=${String(stats.topoNonManifold).padStart(5)}  trueDup=${String(stats.trueDupVerts).padStart(5)}  seams=${String(stats.seamSplits).padStart(6)}  ${(stats.sizeBytes / 1024).toFixed(0)}KB`
      );
    }
  }

  if (failed > 0) {
    console.error(`[CI GLB Inspect] FAILED (${failed} asset(s) over budget or invalid).`);
    process.exit(1);
  }
  console.log(`[CI GLB Inspect] PASSED all ${entries.length} custom assets.`);
}

main();
