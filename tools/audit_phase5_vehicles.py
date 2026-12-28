#!/usr/bin/env python3
"""
tools/audit_phase5_vehicles.py — Phase 5 GLB Winding, Material & Dimension Audit

Inspects vehicle GLBs in `public/models/custom/` to surface real root causes of
hollow/missing panels (inverted triangle winding vs vertex normals, zero-alpha
opaque materials, degenerate triangles, dimensions vs real-world specs).
Output: reports/phase5_vehicle_glb_audit.json
"""

from __future__ import annotations

import json
import math
import os
import struct
from typing import Any, Dict, List

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MODELS_DIR = os.path.join(ROOT, "public", "models", "custom")
OUT_PATH = os.path.join(ROOT, "reports", "phase5_vehicle_glb_audit.json")


def inspect_glb(path: str) -> Dict[str, Any]:
    blob = open(path, "rb").read()
    jl = struct.unpack_from("<I", blob, 12)[0]
    g = json.loads(blob[20 : 20 + jl])
    boff = 20 + jl + 8

    def get_acc(idx: int) -> List[tuple]:
        a = g["accessors"][idx]
        bv = g["bufferViews"][a["bufferView"]]
        off = boff + bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        cnt = a["count"]
        nc = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4}[a["type"]]
        fmt = {5126: "f", 5123: "H", 5125: "I", 5122: "h", 5121: "B"}[a["componentType"]]
        sz = {5126: 4, 5123: 2, 5125: 4, 5122: 2, 5121: 1}[a["componentType"]]
        stride = bv.get("byteStride", nc * sz)
        return [struct.unpack_from("<" + fmt * nc, blob, off + i * stride) for i in range(cnt)]

    minp = [1e9, 1e9, 1e9]
    maxp = [-1e9, -1e9, -1e9]
    total_tris = 0
    total_degen = 0
    total_flipped = 0
    double_sided_mats = 0
    zero_alpha_mats = []
    worst_mats = []

    mats = g.get("materials", [])
    for mat in mats:
        if mat.get("doubleSided"):
            double_sided_mats += 1
        bcf = mat.get("pbrMetallicRoughness", {}).get("baseColorFactor")
        if bcf and len(bcf) == 4 and bcf[3] == 0:
            zero_alpha_mats.append(mat.get("name", "?"))

    for m in g.get("meshes", []):
        for pr in m.get("primitives", []):
            if "POSITION" not in pr.get("attributes", {}):
                continue
            pos = get_acc(pr["attributes"]["POSITION"])
            for v in pos:
                for k in range(3):
                    minp[k] = min(minp[k], v[k])
                    maxp[k] = max(maxp[k], v[k])
            if "NORMAL" not in pr["attributes"] or "indices" not in pr:
                continue
            nrm = get_acc(pr["attributes"]["NORMAL"])
            idx = [x[0] for x in get_acc(pr["indices"])]
            tris = len(idx) // 3
            degen = 0
            flipped = 0
            for i in range(0, len(idx), 3):
                a, c, d = pos[idx[i]], pos[idx[i + 1]], pos[idx[i + 2]]
                ux, uy, uz = c[0] - a[0], c[1] - a[1], c[2] - a[2]
                vx, vy, vz = d[0] - a[0], d[1] - a[1], d[2] - a[2]
                fx, fy, fz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
                fl = math.sqrt(fx * fx + fy * fy + fz * fz)
                if fl < 1e-9:
                    degen += 1
                    continue
                na = nrm[idx[i]]
                if (fx * na[0] + fy * na[1] + fz * na[2]) / fl < -0.1:
                    flipped += 1
            total_tris += tris
            total_degen += degen
            total_flipped += flipped
            if flipped > 20 or degen > 20:
                mat_name = mats[pr["material"]].get("name", "?") if "material" in pr else "?"
                worst_mats.append({"material": mat_name, "tris": tris, "flippedVsNormal": flipped, "degen": degen})

    dims = [round(maxp[k] - minp[k], 3) for k in range(3)]
    return {
        "file": os.path.basename(path),
        "bytes": len(blob),
        "dimsXYZ": dims,
        "minY": round(minp[1], 3),
        "totalTris": total_tris,
        "degenTris": total_degen,
        "flippedVsNormalTris": total_flipped,
        "flippedPct": round(total_flipped * 100.0 / max(1, total_tris), 2),
        "doubleSidedMaterials": double_sided_mats,
        "zeroAlphaOpaqueMaterials": zero_alpha_mats,
        "worstMaterials": sorted(worst_mats, key=lambda x: -x["flippedVsNormal"])[:8],
        "nodes": [n.get("name") for n in g.get("nodes", [])],
    }


def main() -> None:
    files = sorted(f for f in os.listdir(MODELS_DIR) if f.startswith("veh_") and f.endswith("_lod0.glb"))
    results = []
    for f in files:
        r = inspect_glb(os.path.join(MODELS_DIR, f))
        results.append(r)
        print(f"{r['file']:32s} tris={r['totalTris']:6d} flipped={r['flippedVsNormalTris']:6d} ({r['flippedPct']:5.1f}%) degen={r['degenTris']:4d} dblSide={r['doubleSidedMaterials']:2d} dims={r['dimsXYZ']}")
    with open(OUT_PATH, "w", encoding="utf-8") as fp:
        json.dump({"vehicleCount": len(results), "vehicles": results}, fp, indent=2)
    print(f"Wrote {OUT_PATH}")


if __name__ == "__main__":
    main()
