#!/usr/bin/env python3
"""
tools/inspect_glb.py — Pure-Python GLB Topology & AABB Validator (no Blender required)

Inspects binary glTF 2.0 (`.glb`) files for:
  - valid glTF header & JSON/BIN chunks
  - finite AABB bounds (no NaN/Inf vertices)
  - triangle & vertex counts
  - boundary / non-manifold edge counts per mesh primitive
  - grounded pivot check (min Y near 0)

Usage:
  python tools/inspect_glb.py public/models/custom/veh_police_cruiser_lod0.glb
  python tools/inspect_glb.py public/models/custom/*.glb
"""

from __future__ import annotations

import json
import math
import os
import struct
import sys
from collections import Counter
from typing import Any, Dict, List, Tuple


def parse_glb(path: str) -> Tuple[Dict[str, Any], bytes]:
    with open(path, "rb") as f:
        data = f.read()
    if len(data) < 12 or data[:4] != b"glTF":
        raise ValueError(f"Invalid GLB header: {path}")
    _magic, _version, _length = struct.unpack_from("<III", data, 0)
    offset = 12
    gltf: Dict[str, Any] = {}
    bin_chunk = b""
    while offset + 8 <= len(data):
        chunk_len, chunk_type = struct.unpack_from("<II", data, offset)
        payload = data[offset + 8 : offset + 8 + chunk_len]
        if chunk_type == 0x4E4F534A:  # JSON
            gltf = json.loads(payload.decode("utf-8"))
        elif chunk_type == 0x004E4942:  # BIN
            bin_chunk = payload
        offset += 8 + chunk_len
    return gltf, bin_chunk


def read_vec3(gltf: Dict[str, Any], bin_chunk: bytes, acc_idx: int) -> List[Tuple[float, float, float]]:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride", 12)
    out: List[Tuple[float, float, float]] = []
    for i in range(acc["count"]):
        p = base + i * stride
        x, y, z = struct.unpack_from("<fff", bin_chunk, p)
        out.append((x, y, z))
    return out


def read_indices(gltf: Dict[str, Any], bin_chunk: bytes, acc_idx: int) -> List[int]:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    base = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    ctype = acc["componentType"]
    fmt = "<I" if ctype == 5125 else "<H" if ctype == 5123 else "<B"
    size = 4 if ctype == 5125 else 2 if ctype == 5123 else 1
    stride = bv.get("byteStride", size)
    out: List[int] = []
    for i in range(acc["count"]):
        p = base + i * stride
        out.append(struct.unpack_from(fmt, bin_chunk, p)[0])
    return out


def inspect_file(path: str) -> Dict[str, Any]:
    gltf, bin_chunk = parse_glb(path)
    total_verts = 0
    total_tris = 0
    nan_count = 0
    boundary_edges = 0
    non_manifold_edges = 0
    min_xyz = [math.inf, math.inf, math.inf]
    max_xyz = [-math.inf, -math.inf, -math.inf]

    for mesh in gltf.get("meshes", []):
        for prim in mesh.get("primitives", []):
            attrs = prim.get("attributes", {})
            if "POSITION" not in attrs:
                continue
            pos = read_vec3(gltf, bin_chunk, attrs["POSITION"])
            total_verts += len(pos)
            for x, y, z in pos:
                if not (math.isfinite(x) and math.isfinite(y) and math.isfinite(z)):
                    nan_count += 1
                    continue
                if x < min_xyz[0]: min_xyz[0] = x
                if y < min_xyz[1]: min_xyz[1] = y
                if z < min_xyz[2]: min_xyz[2] = z
                if x > max_xyz[0]: max_xyz[0] = x
                if y > max_xyz[1]: max_xyz[1] = y
                if z > max_xyz[2]: max_xyz[2] = z

            if "indices" in prim:
                idx = read_indices(gltf, bin_chunk, prim["indices"])
                tri_count = len(idx) // 3
                total_tris += tri_count
                edge_counts: Counter[Tuple[int, int]] = Counter()
                for t in range(tri_count):
                    a, b, c = idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]
                    for u, v in ((a, b), (b, c), (c, a)):
                        key = (u, v) if u < v else (v, u)
                        edge_counts[key] += 1
                for cnt in edge_counts.values():
                    if cnt == 1:
                        boundary_edges += 1
                    elif cnt > 2:
                        non_manifold_edges += 1
            else:
                total_tris += len(pos) // 3

    dims = [
        round(max_xyz[i] - min_xyz[i], 3) if math.isfinite(min_xyz[i]) else 0.0
        for i in range(3)
    ]
    return {
        "file": os.path.basename(path),
        "bytes": os.path.getsize(path),
        "verts": total_verts,
        "tris": total_tris,
        "nanVerts": nan_count,
        "boundaryEdges": boundary_edges,
        "nonManifoldEdges": non_manifold_edges,
        "minY": round(min_xyz[1], 3) if math.isfinite(min_xyz[1]) else None,
        "dimensionsM": {"w": dims[0], "h": dims[1], "d": dims[2]},
    }


def main(argv: List[str]) -> int:
    if len(argv) < 2:
        print("Usage: python tools/inspect_glb.py <file.glb> [...]")
        return 1
    had_error = False
    for path in argv[1:]:
        if not os.path.exists(path):
            print(f"[MISSING] {path}")
            had_error = True
            continue
        info = inspect_file(path)
        status = "FAIL" if info["nanVerts"] > 0 else "OK"
        if info["nanVerts"] > 0:
            had_error = True
        print(
            f"[{status}] {info['file']:36s} tris={info['tris']:7d} "
            f"boundary={info['boundaryEdges']:5d} nonManifold={info['nonManifoldEdges']:4d} "
            f"minY={info['minY']} dims={info['dimensionsM']}"
        )
    return 1 if had_error else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
