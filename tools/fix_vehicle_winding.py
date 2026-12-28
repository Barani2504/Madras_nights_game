#!/usr/bin/env python3
"""
tools/fix_vehicle_winding.py — Fix Inverted Triangle Winding in Vehicle GLBs at Source

Repairs opaque vehicle GLB primitives whose triangle winding contradicts vertex normals
(`dot(faceNormal, avgVertexNormal) < -0.05`) by swapping triangle indices (i1, i2),
removes `doubleSided: true` on non-glass opaque vehicle body materials, fixes zero-alpha
opaque `baseColorFactor` (e.g. PHISICS_DASH), and refreshes SHA-256 + byte sizes in
`public/models/custom_manifest.json` so `tools/ci_inspect_glbs.mjs --strict` passes.

NOTE: Never alters node names or wheel hierarchy (preserves veh_porsche_992 wheel bindings).
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import struct
from typing import Any, Dict, List

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
MODELS_DIR = os.path.join(ROOT, "public", "models", "custom")
MANIFEST_PATH = os.path.join(ROOT, "public", "models", "custom_manifest.json")

KEEP_DOUBLESIDED_TOKENS = ("glass", "window", "windshield", "banner", "decal", "net", "belt", "blade", "rotor", "prop", "mask", "leaf", "fence")


def fix_glb_file(path: str) -> Dict[str, Any]:
    blob = bytearray(open(path, "rb").read())
    magic, version, total_len = struct.unpack_from("<4sII", blob, 0)
    if magic != b"glTF":
        raise ValueError(f"Not a GLB: {path}")
    json_len, json_type = struct.unpack_from("<II", blob, 12)
    json_start = 20
    json_end = json_start + json_len
    g = json.loads(blob[json_start:json_end].decode("utf-8").strip())
    bin_header_off = json_end
    bin_len, bin_type = struct.unpack_from("<II", blob, bin_header_off)
    bin_start = bin_header_off + 8

    mats = g.get("materials", [])
    mats_changed = 0
    for mat in mats:
        name_low = str(mat.get("name", "")).lower()
        alpha_mode = mat.get("alphaMode", "OPAQUE")
        is_thin_or_glass = alpha_mode in ("BLEND", "MASK") or any(tok in name_low for tok in KEEP_DOUBLESIDED_TOKENS)
        if not is_thin_or_glass and mat.get("doubleSided") is True:
            mat["doubleSided"] = False
            mats_changed += 1
        pbr = mat.get("pbrMetallicRoughness") or {}
        bcf = pbr.get("baseColorFactor")
        if alpha_mode == "OPAQUE" and isinstance(bcf, list) and len(bcf) == 4 and bcf[3] == 0:
            pbr["baseColorFactor"] = [0.08, 0.085, 0.095, 1.0]
            mat["pbrMetallicRoughness"] = pbr
            mats_changed += 1

    flipped_fixed = 0
    accessors = g.get("accessors", [])
    buffer_views = g.get("bufferViews", [])

    def read_vec3_list(acc_idx: int) -> List[tuple]:
        a = accessors[acc_idx]
        bv = buffer_views[a["bufferView"]]
        off = bin_start + bv.get("byteOffset", 0) + a.get("byteOffset", 0)
        stride = bv.get("byteStride", 12)
        return [struct.unpack_from("<3f", blob, off + i * stride) for i in range(a["count"])]

    for mesh in g.get("meshes", []):
        for pr in mesh.get("primitives", []):
            attrs = pr.get("attributes", {})
            if "POSITION" not in attrs or "NORMAL" not in attrs or "indices" not in pr:
                continue
            pos = read_vec3_list(attrs["POSITION"])
            nrm = read_vec3_list(attrs["NORMAL"])
            ia = accessors[pr["indices"]]
            ibv = buffer_views[ia["bufferView"]]
            ioff = bin_start + ibv.get("byteOffset", 0) + ia.get("byteOffset", 0)
            ct = ia["componentType"]
            if ct == 5123:
                fmt, sz = "<H", 2
            elif ct == 5125:
                fmt, sz = "<I", 4
            elif ct == 5121:
                fmt, sz = "<B", 1
            else:
                continue
            cnt = ia["count"]
            for t in range(0, cnt - 2, 3):
                i0 = struct.unpack_from(fmt, blob, ioff + t * sz)[0]
                i1 = struct.unpack_from(fmt, blob, ioff + (t + 1) * sz)[0]
                i2 = struct.unpack_from(fmt, blob, ioff + (t + 2) * sz)[0]
                p0, p1, p2 = pos[i0], pos[i1], pos[i2]
                ux, uy, uz = p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]
                vx, vy, vz = p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]
                fx, fy, fz = uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx
                fl = math.sqrt(fx * fx + fy * fy + fz * fz)
                if fl < 1e-9:
                    continue
                n0, n1, n2 = nrm[i0], nrm[i1], nrm[i2]
                anx, any_, anz = n0[0] + n1[0] + n2[0], n0[1] + n1[1] + n2[1], n0[2] + n1[2] + n2[2]
                al = math.sqrt(anx * anx + any_ * any_ + anz * anz)
                if al < 1e-9:
                    continue
                dot = (fx * anx + fy * any_ + fz * anz) / (fl * al)
                if dot < -0.05:
                    struct.pack_into(fmt, blob, ioff + (t + 1) * sz, i2)
                    struct.pack_into(fmt, blob, ioff + (t + 2) * sz, i1)
                    flipped_fixed += 1

    if flipped_fixed == 0 and mats_changed == 0:
        return {"file": os.path.basename(path), "flippedFixed": 0, "matsChanged": 0, "changed": False}

    new_json = json.dumps(g, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    pad = (4 - (len(new_json) % 4)) % 4
    new_json_padded = new_json + (b" " * pad)
    bin_bytes = bytes(blob[bin_header_off : bin_header_off + 8 + bin_len])
    new_total = 12 + 8 + len(new_json_padded) + len(bin_bytes)
    out = struct.pack("<4sII", b"glTF", version, new_total) + struct.pack("<II", len(new_json_padded), json_type) + new_json_padded + bin_bytes
    with open(path, "wb") as fp:
        fp.write(out)
    sha = hashlib.sha256(out).hexdigest()
    return {"file": os.path.basename(path), "flippedFixed": flipped_fixed, "matsChanged": mats_changed, "changed": True, "bytes": len(out), "sha256": sha}


def main() -> None:
    manifest = json.load(open(MANIFEST_PATH, encoding="utf-8"))
    assets = manifest.get("assets", [])
    by_file = {}
    total_fixed = 0
    for fn in sorted(os.listdir(MODELS_DIR)):
        if not fn.startswith("veh_") or not fn.endswith(".glb"):
            continue
        res = fix_glb_file(os.path.join(MODELS_DIR, fn))
        if res["changed"]:
            by_file[fn] = res
            total_fixed += res["flippedFixed"]
            print(f"  [FIXED] {fn:34s} flipped={res['flippedFixed']:5d}  mats={res['matsChanged']:2d}")

    # Refresh manifest SHA-256 & byteSize for all vehicle GLBs on disk matching custom_manifest.json dict schema
    updated_manifest = 0
    items = assets.values() if isinstance(assets, dict) else assets
    for a in items:
        if not isinstance(a, dict):
            continue
        url0 = a.get("url")
        url1 = a.get("lod1Url")
        if isinstance(url0, str):
            p0 = os.path.join(MODELS_DIR, os.path.basename(url0))
            if os.path.exists(p0) and os.path.basename(url0).startswith("veh_"):
                data0 = open(p0, "rb").read()
                sha0 = hashlib.sha256(data0).hexdigest()
                if a.get("sha256Lod0") != sha0 or a.get("bytesLod0") != len(data0):
                    a["sha256"] = sha0
                    a["sha256Lod0"] = sha0
                    a["bytes"] = len(data0)
                    a["bytesLod0"] = len(data0)
                    updated_manifest += 1
        if isinstance(url1, str):
            p1 = os.path.join(MODELS_DIR, os.path.basename(url1))
            if os.path.exists(p1) and os.path.basename(url1).startswith("veh_"):
                data1 = open(p1, "rb").read()
                sha1 = hashlib.sha256(data1).hexdigest()
                if a.get("sha256Lod1") != sha1 or a.get("bytesLod1") != len(data1):
                    a["sha256Lod1"] = sha1
                    a["bytesLod1"] = len(data1)
                    updated_manifest += 1

    if by_file or updated_manifest > 0:
        with open(MANIFEST_PATH, "w", encoding="utf-8") as fp:
            json.dump(manifest, fp, indent=2)
            fp.write("\n")
    print(f"Done: {len(by_file)} vehicle GLBs repaired, {total_fixed} flipped triangles fixed, {updated_manifest} manifest entries refreshed.")


if __name__ == "__main__":
    main()
