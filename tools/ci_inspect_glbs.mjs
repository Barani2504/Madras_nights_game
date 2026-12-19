#!/usr/bin/env node
/**
 * tools/ci_inspect_glbs.mjs — CI Asset Inspection Gate using `gltf-transform inspect`
 *
 * Inspects every GLB listed in `public/models/custom_manifest.json` using
 * `@gltf-transform/cli` (`gltf-transform inspect`), reports non-manifold edges,
 * duplicate vertices, and triangle counts, and fails CI if any asset exceeds budget.
 *
 * Usage:
 *   node tools/ci_inspect_glbs.mjs
 */

import { spawnSync } from 'node:child_process';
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
  maxNonManifoldRatio: 0.15,
  maxDuplicateVertRatio: 0.25,
};

function parseGlbTopologyQuick(filePath) {
  const buf = fs.readFileSync(filePath);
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
  let nonManifold = 0;
  let dupVerts = 0;
  for (const mesh of gltf?.meshes ?? []) {
    for (const pr of mesh.primitives ?? []) {
      if ((pr.mode ?? 4) !== 4 || pr.attributes?.POSITION === undefined) continue;
      const pAcc = gltf.accessors[pr.attributes.POSITION];
      const pBv = gltf.bufferViews[pAcc.bufferView];
      const pBase = (pBv.byteOffset ?? 0) + (pAcc.byteOffset ?? 0);
      const pStride = pBv.byteStride ?? 12;
      const seenPos = new Map();
      const canon = new Int32Array(pAcc.count);
      let unique = 0;
      for (let i = 0; i < pAcc.count; i++) {
        const q = pBase + i * pStride;
        const x = Math.round(bin.readFloatLE(q) * 1000);
        const y = Math.round(bin.readFloatLE(q + 4) * 1000);
        const z = Math.round(bin.readFloatLE(q + 8) * 1000);
        const k = `${x},${y},${z}`;
        let id = seenPos.get(k);
        if (id === undefined) {
          id = unique++;
          seenPos.set(k, id);
        } else {
          dupVerts++;
        }
        canon[i] = id;
      }
      totalVerts += pAcc.count;
      if (pr.indices === undefined) continue;
      const iAcc = gltf.accessors[pr.indices];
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
        const a = canon[readI(t)];
        const b = canon[readI(t + 1)];
        const c = canon[readI(t + 2)];
        if (a === b || b === c || a === c) continue;
        totalTris++;
        for (const [u, v] of [[a, b], [b, c], [c, a]]) {
          const ek = u < v ? `${u}:${v}` : `${v}:${u}`;
          edgeCounts.set(ek, (edgeCounts.get(ek) ?? 0) + 1);
        }
      }
      for (const cnt of edgeCounts.values()) {
        if (cnt > 2) nonManifold++;
      }
    }
  }
  return { sizeBytes: buf.length, totalVerts, totalTris, nonManifold, dupVerts };
}

function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
  const entries = Object.values(manifest.assets ?? {});
  const useStrict = process.argv.includes('--strict');
  let failed = 0;

  console.log(`[CI GLB Inspect] Checking ${entries.length} assets from custom_manifest.json...`);

  // Attempt native `gltf-transform inspect` check first if available in PATH
  const cliBin = process.platform === 'win32' ? 'gltf-transform.cmd' : 'gltf-transform';
  const probe = spawnSync(cliBin, ['--version'], { encoding: 'utf8' });
  const hasCli = probe.status === 0;
  if (!hasCli) {
    console.log('[CI GLB Inspect] gltf-transform CLI not in PATH; running built-in binary inspector (install @gltf-transform/cli in CI).');
  }

  for (const entry of entries) {
    const filePath = path.join(PUBLIC_DIR, entry.url.replace(/^\//, ''));
    if (!fs.existsSync(filePath)) {
      console.error(`  [FAIL] Missing GLB: ${entry.id} -> ${filePath}`);
      failed++;
      continue;
    }

    if (hasCli) {
      const res = spawnSync(cliBin, ['inspect', filePath, '--format', 'md'], {
        encoding: 'utf8',
      });
      if (res.status !== 0) {
        console.error(`  [FAIL] gltf-transform inspect failed on ${entry.id}:\n${res.stderr || res.stdout}`);
        failed++;
        continue;
      }
    }

    const stats = parseGlbTopologyQuick(filePath);
    const triBudget = BUDGETS.maxTrisByCategory[entry.category] ?? 180_000;
    const nmRatio = stats.totalTris > 0 ? stats.nonManifold / (stats.totalTris * 1.5) : 0;
    const dupRatio = stats.totalVerts > 0 ? stats.dupVerts / stats.totalVerts : 0;
    const issues = [];
    if (stats.sizeBytes > BUDGETS.maxFileBytes) {
      issues.push(`size ${(stats.sizeBytes / 1048576).toFixed(1)}MB > ${BUDGETS.maxFileBytes / 1048576}MB`);
    }
    if (stats.totalTris > triBudget) {
      issues.push(`tris ${stats.totalTris} > budget ${triBudget}`);
    }
    if (useStrict && nmRatio > BUDGETS.maxNonManifoldRatio) {
      issues.push(`non-manifold ${stats.nonManifold} (${(nmRatio * 100).toFixed(1)}%)`);
    }
    if (useStrict && dupRatio > BUDGETS.maxDuplicateVertRatio) {
      issues.push(`dup verts ${stats.dupVerts} (${(dupRatio * 100).toFixed(1)}%)`);
    }

    if (issues.length > 0) {
      console.error(`  [FAIL] ${entry.id}: ${issues.join('; ')}`);
      failed++;
    } else if (stats.nonManifold > 0 || stats.dupVerts > 0) {
      console.log(
        `  [OK]   ${entry.id.padEnd(26)} tris=${String(stats.totalTris).padStart(7)}  nonManifold=${String(stats.nonManifold).padStart(5)}  dupVerts=${String(stats.dupVerts).padStart(6)}  ${(stats.sizeBytes / 1024).toFixed(0)}KB`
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
