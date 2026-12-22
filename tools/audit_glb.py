#!/usr/bin/env python3
"""
tools/audit_glb.py — Offline GLB binary header + JSON chunk parser (Phase 6)
"""
from __future__ import annotations

import json
import os
import struct
import sys
from typing import Any, Dict, List


def inspect_glb(path: str) -> Dict[str, Any]:
    size = os.path.getsize(path)
    mtime = os.path.getmtime(path)
    with open(path, "rb") as f:
        header = f.read(12)
        if len(header) < 12:
            return {"path": path, "error": "file too short (<12 bytes)", "bytes": size}
        magic, version, length = struct.unpack("<4sII", header)
        if magic != b"glTF":
            return {"path": path, "error": f"bad magic {magic!r}", "bytes": size}
        chunk_hdr = f.read(8)
        if len(chunk_hdr) < 8:
            return {"path": path, "error": "missing JSON chunk header", "bytes": size}
        chunk_len, chunk_type = struct.unpack("<II", chunk_hdr)
        if chunk_type != 0x4E4F534A:
            return {"path": path, "error": f"first chunk not JSON: {hex(chunk_type)}", "bytes": size}
        json_bytes = f.read(chunk_len)
    doc = json.loads(json_bytes.decode("utf-8"))

    accessors = doc.get("accessors", [])
    meshes = doc.get("meshes", [])
    nodes = doc.get("nodes", [])
    materials = doc.get("materials", [])

    prim_count = 0
    total_pos = 0
    total_idx = 0
    min_all = [float("inf"), float("inf"), float("inf")]
    max_all = [float("-inf"), float("-inf"), float("-inf")]
    has_bbox = False

    for m in meshes:
        for p in m.get("primitives", []):
            prim_count += 1
            attrs = p.get("attributes", {})
            pos_idx = attrs.get("POSITION")
            if pos_idx is not None and pos_idx < len(accessors):
                acc = accessors[pos_idx]
                total_pos += int(acc.get("count", 0))
                if "min" in acc and "max" in acc and len(acc["min"]) == 3 and len(acc["max"]) == 3:
                    has_bbox = True
                    for k in range(3):
                        if acc["min"][k] < min_all[k]:
                            min_all[k] = acc["min"][k]
                        if acc["max"][k] > max_all[k]:
                            max_all[k] = acc["max"][k]
            idx_acc = p.get("indices")
            if idx_acc is not None and idx_acc < len(accessors):
                total_idx += int(accessors[idx_acc].get("count", 0))

    mat_alpha: List[Dict[str, Any]] = []
    mat_double: List[str] = []
    for i, mat in enumerate(materials):
        mname = mat.get("name", f"mat_{i}")
        if mat.get("alphaMode") and mat.get("alphaMode") != "OPAQUE":
            mat_alpha.append({"name": mname, "alphaMode": mat["alphaMode"], "alphaCutoff": mat.get("alphaCutoff")})
        if mat.get("doubleSided"):
            mat_double.append(mname)

    non_id_nodes: List[Dict[str, Any]] = []
    node_names: List[str] = []
    for i, n in enumerate(nodes):
        nname = n.get("name", f"node_{i}")
        node_names.append(nname)
        sc = n.get("scale")
        rot = n.get("rotation")
        non_id_scale = bool(sc and any(abs(v - 1.0) > 1e-4 for v in sc))
        non_id_rot = bool(rot and (abs(rot[0]) > 1e-4 or abs(rot[1]) > 1e-4 or abs(rot[2]) > 1e-4 or abs(rot[3] - 1.0) > 1e-4))
        if non_id_scale or non_id_rot:
            non_id_nodes.append({
                "index": i,
                "name": nname,
                "scale": sc,
                "rotation": rot,
            })

    return {
        "path": path,
        "bytes": size,
        "mtime": mtime,
        "gltfVersion": version,
        "declaredLength": length,
        "nodeCount": len(nodes),
        "meshCount": len(meshes),
        "primitiveCount": prim_count,
        "totalPositionCount": total_pos,
        "totalIndexCount": total_idx,
        "trianglesApprox": total_idx // 3 if total_idx else total_pos // 3,
        "materialsTotal": len(materials),
        "materialsWithAlphaMode": mat_alpha,
        "materialsWithDoubleSided": mat_double,
        "nodesWithNonIdentityTransform": non_id_nodes,
        "nodeNames": node_names,
        "bbox": {"min": min_all, "max": max_all} if has_bbox else None,
        "extensionsUsed": doc.get("extensionsUsed", []),
    }


def main() -> None:
    if len(sys.argv) < 2:
        print("Usage: audit_glb.py <file.glb>", file=sys.stderr)
        sys.exit(2)
    print(json.dumps(inspect_glb(sys.argv[1]), indent=2))


if __name__ == "__main__":
    main()
