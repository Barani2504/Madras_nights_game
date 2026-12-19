#!/usr/bin/env python3
"""
Audits, repairs, rescales, grounds, splits wheels, and rebuilds railway assets
across `/public/models/` using pure Python standard library (zero external deps).
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import struct
import sys
import zlib
from collections import defaultdict, deque
from typing import Any

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geometry_repair import (
    compute_tangents,
    count_boundary_and_nonmanifold_edges,
    repair_mesh_pipeline,
)

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PUBLIC_MODELS = os.path.join(ROOT, "public", "models")
CUSTOM_DIR = os.path.join(PUBLIC_MODELS, "custom")
CUSTOM_MANIFEST_PATH = os.path.join(PUBLIC_MODELS, "custom_manifest.json")
BASE_MANIFEST_PATH = os.path.join(PUBLIC_MODELS, "manifest.json")

UNITS_PER_METER = 13.5

METAL_KEYWORDS = (
    "chrome", "metal", "steel", "iron", "silver", "rim", "felgi", "brake",
    "exhaust", "muffler", "alloy", "rail", "track", "sword", "dagger", "blade",
    "mg", "mp40", "tommy", "gun", "weapon", "barrel", "brass", "copper", "gold"
)
RUBBER_KEYWORDS = ("tyre", "tire", "rubber", "opona", "tread", "side_wall")
GLASS_KEYWORDS = ("glass", "window", "windshield", "visior", "visor")

# Target real-world meter dimensions (W, H, L) after aligning onto X=width, Y=up, Z=forward.
# Using exact target meters makes scaling 100% idempotent across repeated runs.
TARGET_DIMS_METERS: dict[str, tuple[float, float, float]] = {
    "veh_alfa_stradale": (1.85, 1.27, 4.28),
    "veh_rusty_sedan": (1.78, 1.46, 4.45),
    "veh_city_car_1": (1.77, 1.48, 4.26),
    "veh_city_car_2": (1.97, 1.65, 4.49),
    "veh_city_car_3": (1.75, 1.48, 4.24),
    "veh_city_car_4": (1.76, 1.49, 4.29),
    "veh_porsche_992": (1.94, 1.20, 4.52),
    "veh_police_cruiser": (1.85, 1.53, 4.89),
    "env_dao_phonebox": (0.68, 2.37, 0.40),
    "env_dao_bountyboard": (1.56, 2.33, 0.22),
}


def compute_scale_for_target(asset_id: str, mn: list[float], mx: list[float]) -> tuple[float, float, float]:
    target = TARGET_DIMS_METERS.get(asset_id)
    if target is None:
        return (1.0, 1.0, 1.0)
    cw = max(1e-4, mx[0] - mn[0])
    ch = max(1e-4, mx[1] - mn[1])
    cl = max(1e-4, mx[2] - mn[2])
    return (target[0] / cw, target[1] / ch, target[2] / cl)



def parse_glb(path: str) -> tuple[dict[str, Any], bytes]:
    with open(path, "rb") as f:
        data = f.read()
    magic, version, length = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67:
        raise ValueError(f"Not a valid GLB: {path}")
    off = 12
    gltf: dict[str, Any] | None = None
    bin_chunk = b""
    while off < len(data):
        clen, ctype = struct.unpack_from("<II", data, off)
        chunk = data[off + 8 : off + 8 + clen]
        if ctype == 0x4E4F534A:
            gltf = json.loads(chunk.decode("utf-8"))
        elif ctype == 0x004E4942:
            bin_chunk = chunk
        off += 8 + clen
    if gltf is None:
        raise ValueError(f"Missing JSON chunk in {path}")
    return gltf, bin_chunk


def write_glb(path: str, gltf: dict[str, Any], bin_chunk: bytes) -> None:
    if len(gltf.get("buffers", [])) > 0:
        gltf["buffers"][0]["byteLength"] = len(bin_chunk)
    json_bytes = json.dumps(gltf, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    while len(json_bytes) % 4 != 0:
        json_bytes += b" "
    bin_padded = bin_chunk
    while len(bin_padded) % 4 != 0:
        bin_padded += b"\x00"
    total_len = 12 + 8 + len(json_bytes) + (8 + len(bin_padded) if len(bin_padded) > 0 else 0)
    with open(path, "wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total_len))
        f.write(struct.pack("<II", len(json_bytes), 0x4E4F534A))
        f.write(json_bytes)
        if len(bin_padded) > 0:
            f.write(struct.pack("<II", len(bin_padded), 0x004E4942))
            f.write(bin_padded)


def _pad4(buf: bytearray) -> None:
    while len(buf) % 4 != 0:
        buf.append(0)


COMP_FMT = {5120: "b", 5121: "B", 5122: "h", 5123: "H", 5125: "I", 5126: "f"}
TYPE_CNT = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_accessor(gltf: dict[str, Any], bin_chunk: bytes, acc_idx: int) -> list[Any]:
    acc = gltf["accessors"][acc_idx]
    cnt = acc["count"]
    ctype = acc["componentType"]
    tname = acc["type"]
    fmt = COMP_FMT[ctype]
    ncomp = TYPE_CNT[tname]
    if "bufferView" not in acc:
        zero = (0.0,) * ncomp if fmt == "f" else (0,) * ncomp
        return [zero[0] if ncomp == 1 else zero for _ in range(cnt)]
    bv = gltf["bufferViews"][acc["bufferView"]]
    start = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    esz = struct.calcsize(fmt)
    stride = bv.get("byteStride", esz * ncomp)
    out = []
    pfmt = "<" + fmt * ncomp
    for i in range(cnt):
        vals = struct.unpack_from(pfmt, bin_chunk, start + i * stride)
        out.append(vals[0] if ncomp == 1 else vals)
    return out


def fix_pbr_materials(gltf: dict[str, Any], asset_id: str) -> bool:
    changed = False
    is_weapon = asset_id.startswith("wpn_")
    is_rail = asset_id.startswith("env_train") or asset_id.startswith("env_electric")
    is_police_cruiser = asset_id == "veh_police_cruiser"
    is_police_harley = asset_id == "veh_police_harley"

    for mat in gltf.get("materials", []):
        pbr = mat.setdefault("pbrMetallicRoughness", {})
        name = (mat.get("name") or "").lower()
        has_mr_tex = "metallicRoughnessTexture" in pbr
        has_bc_tex = "baseColorTexture" in pbr
        met = pbr.get("metallicFactor", 1.0)
        rgh = pbr.get("roughnessFactor", 1.0)

        is_metal = is_weapon or any(k in name for k in METAL_KEYWORDS)
        is_rubber = any(k in name for k in RUBBER_KEYWORDS)
        is_glass = any(k in name for k in GLASS_KEYWORDS) or name in ("red_glass", "orange_glass", "white_glass")

        if not has_mr_tex and met >= 0.94 and rgh >= 0.94:
            if is_metal:
                pbr["metallicFactor"] = 0.78
                pbr["roughnessFactor"] = 0.34
            else:
                pbr["metallicFactor"] = 0.08
                pbr["roughnessFactor"] = 0.68
            changed = True

        # Clamp zero/near-zero scalar roughnessFactor to prevent GGX NDF singularities / shader NaNs
        if "roughnessFactor" in pbr and pbr["roughnessFactor"] < 0.08:
            pbr["roughnessFactor"] = 0.08 if is_glass else 0.18
            changed = True

        # Clamp extreme metallicFactor on painted wheels/rims
        if "metallicFactor" in pbr and pbr["metallicFactor"] > 0.95:
            pbr["metallicFactor"] = 0.88
            changed = True

        # Ensure tires/rubber are never glossy or metallic
        if is_rubber and not has_mr_tex:
            if pbr.get("metallicFactor", 0.0) > 0.1 or pbr.get("roughnessFactor", 0.85) < 0.7:
                pbr["metallicFactor"] = 0.04
                pbr["roughnessFactor"] = 0.86
                changed = True

        # Strip spurious alphaMode: "BLEND" on solid opaque interior / trim / weapon / body materials
        alpha_mode = mat.get("alphaMode")
        if alpha_mode == "BLEND":
            if "logo" in name or "decal" in name:
                mat["alphaMode"] = "MASK"
                mat["alphaCutoff"] = 0.45
                changed = True
            elif not is_glass and "lamp" not in name and "light" not in name and "ext_glass" not in name:
                mat["alphaMode"] = "OPAQUE"
                bc = list(pbr.get("baseColorFactor", [1.0, 1.0, 1.0, 1.0]))
                if len(bc) == 4 and bc[3] < 0.98 and ("interior" in name or "bar" in name or "blade" in name or "guard" in name or "handle" in name or "tentacles" in name or "material" in name or "default" in name):
                    bc[3] = 1.0
                    pbr["baseColorFactor"] = bc
                changed = True

        # Blender-grade police cruiser material polish (crisp interior, lightbar, rims, clear glass)
        if is_police_cruiser:
            if "interior" in name:
                mat["alphaMode"] = "OPAQUE"
                mat.pop("emissiveFactor", None)
                pbr["metallicFactor"] = 0.12
                pbr["roughnessFactor"] = 0.78
                changed = True
            elif "roof_light_bar" in name:
                mat["alphaMode"] = "OPAQUE"
                pbr["metallicFactor"] = 0.35
                pbr["roughnessFactor"] = 0.25
                changed = True
            elif "roof_lights" in name:
                mat["alphaMode"] = "OPAQUE"
                pbr["baseColorFactor"] = [0.74, 0.80, 0.90, 1.0]
                pbr["metallicFactor"] = 0.12
                pbr["roughnessFactor"] = 0.16
                changed = True
            elif "wheel" in name:
                pbr["metallicFactor"] = 0.78
                pbr["roughnessFactor"] = 0.42
                changed = True
            elif "glass" in name:
                pbr["roughnessFactor"] = 0.08
                pbr["metallicFactor"] = 0.12
                changed = True

        # Blender-grade police Harley motorcycle polish
        if is_police_harley:
            if is_rubber or name == "tyre":
                pbr["metallicFactor"] = 0.04
                pbr["roughnessFactor"] = 0.86
                changed = True
            elif "seat" in name:
                pbr["metallicFactor"] = 0.08
                pbr["roughnessFactor"] = 0.74
                changed = True
            elif "main_color" in name or "frame" in name:
                pbr["baseColorFactor"] = [0.10, 0.12, 0.16, 1.0]
                pbr["metallicFactor"] = 0.32
                pbr["roughnessFactor"] = 0.22
                changed = True
            elif name == "police":
                pbr["baseColorFactor"] = [0.85, 0.68, 0.24, 1.0]
                pbr["metallicFactor"] = 0.72
                pbr["roughnessFactor"] = 0.24
                changed = True
            elif name == "white_glass":
                mat["alphaMode"] = "BLEND"
                pbr["baseColorFactor"] = [0.92, 0.94, 0.98, 0.55]
                pbr["metallicFactor"] = 0.05
                pbr["roughnessFactor"] = 0.08
                changed = True
            elif name in ("red_glass", "orange_glass"):
                mat["alphaMode"] = "BLEND"
                pbr["metallicFactor"] = 0.08
                pbr["roughnessFactor"] = 0.12
                changed = True
            elif "21_-_default" in name or name == "material":
                mat["alphaMode"] = "OPAQUE"
                pbr["metallicFactor"] = 0.18
                pbr["roughnessFactor"] = 0.22
                changed = True

        # 1967 Alfa Romeo 33 Stradale rich PBR palette (replaces chalk-white untextured Maya exports)
        if asset_id == "veh_alfa_stradale" and not has_bc_tex:
            if "car_paint" in name:
                pbr["baseColorFactor"] = [0.64, 0.045, 0.055, 1.0]
                pbr["metallicFactor"] = 0.38
                pbr["roughnessFactor"] = 0.18
                changed = True
            elif "chrome" in name:
                pbr["baseColorFactor"] = [0.88, 0.90, 0.93, 1.0]
                pbr["metallicFactor"] = 0.90
                pbr["roughnessFactor"] = 0.16
                changed = True
            elif "miror" in name:
                pbr["baseColorFactor"] = [0.82, 0.85, 0.89, 1.0]
                pbr["metallicFactor"] = 0.92
                pbr["roughnessFactor"] = 0.10
                changed = True
            elif "grill" in name:
                pbr["baseColorFactor"] = [0.14, 0.15, 0.17, 1.0]
                pbr["metallicFactor"] = 0.72
                pbr["roughnessFactor"] = 0.38
                changed = True
            elif "frontlights" in name or name == "lamp1":
                mat["alphaMode"] = "BLEND"
                pbr["baseColorFactor"] = [0.98, 0.95, 0.86, 0.76]
                pbr["metallicFactor"] = 0.05
                pbr["roughnessFactor"] = 0.08
                mat["emissiveFactor"] = [0.45, 0.41, 0.32]
                changed = True
            elif "rear_lights" in name:
                pbr["baseColorFactor"] = [0.78, 0.05, 0.06, 1.0]
                pbr["metallicFactor"] = 0.12
                pbr["roughnessFactor"] = 0.14
                mat["emissiveFactor"] = [0.42, 0.02, 0.02]
                changed = True
            elif "rezin" in name:
                pbr["baseColorFactor"] = [0.06, 0.062, 0.068, 1.0]
                pbr["metallicFactor"] = 0.04
                pbr["roughnessFactor"] = 0.86
                changed = True
            elif "number" in name:
                pbr["baseColorFactor"] = [0.88, 0.84, 0.74, 1.0]
                pbr["metallicFactor"] = 0.05
                pbr["roughnessFactor"] = 0.42
                changed = True
            elif "logo" in name:
                pbr["baseColorFactor"] = [0.82, 0.65, 0.24, 1.0]
                pbr["metallicFactor"] = 0.80
                pbr["roughnessFactor"] = 0.25
                changed = True
            elif "blinn10" in name or "phong2" in name:
                mat["alphaMode"] = "BLEND"
                pbr["baseColorFactor"] = [0.09, 0.14, 0.19, 0.42]
                pbr["metallicFactor"] = 0.12
                pbr["roughnessFactor"] = 0.08
                changed = True
            elif "lambert15" in name or "lambert16" in name or "mafina2hdri" in name:
                pbr["baseColorFactor"] = [0.16, 0.11, 0.08, 1.0]
                pbr["metallicFactor"] = 0.06
                pbr["roughnessFactor"] = 0.66
                changed = True
            elif "blinn" in name or "phong" in name or "lambert" in name or "alpha" in name:
                pbr["baseColorFactor"] = [0.14, 0.15, 0.17, 1.0]
                pbr["metallicFactor"] = 0.22
                pbr["roughnessFactor"] = 0.56
                changed = True

        # Tuk-tuk soft canvas roof roughness calibration
        if asset_id == "veh_tuktuk" and "cloth" in name and not has_mr_tex and rgh >= 0.96:
            pbr["metallicFactor"] = 0.02
            pbr["roughnessFactor"] = 0.88
            changed = True

        # Arch bridge masonry/asphalt roughness calibration (no flat chalk 1.00)
        if asset_id == "env_bridge_arch" and not has_mr_tex and rgh >= 0.96:
            pbr["metallicFactor"] = 0.04
            pbr["roughnessFactor"] = 0.68 if "road" in name else 0.78
            changed = True

        # Untextured weapon pack dark polymer / blued gunmetal calibration
        if is_weapon and not has_mr_tex and not has_bc_tex and rgh >= 0.96:
            pbr["metallicFactor"] = 0.58
            pbr["roughnessFactor"] = 0.44
            changed = True

        # Old residential window alpha Z-sorting fix & masonry calibration
        if asset_id == "env_old_residential":
            if "window" in name:
                mat["alphaMode"] = "OPAQUE"
                bc = list(pbr.get("baseColorFactor", [0.16, 0.22, 0.28, 1.0]))
                if len(bc) == 4:
                    bc[3] = 1.0
                    pbr["baseColorFactor"] = bc
                pbr["metallicFactor"] = 0.18
                pbr["roughnessFactor"] = 0.14
                changed = True
            elif not has_mr_tex:
                pbr["metallicFactor"] = 0.04
                pbr["roughnessFactor"] = 0.78
                changed = True

        # Central railway station glass & masonry calibration
        if asset_id == "env_dao_train_station":
            if "vitre" in name or is_glass:
                mat["alphaMode"] = "OPAQUE"
                pbr["metallicFactor"] = 0.15
                pbr["roughnessFactor"] = 0.14
                changed = True
            elif not has_mr_tex and rgh >= 0.90:
                pbr["metallicFactor"] = 0.05
                pbr["roughnessFactor"] = 0.72
                changed = True

        # Modular building blocks & road tunnel: calibrate flat chalk roughness=1.0 defaults
        if asset_id.startswith("env_bld_") or asset_id == "env_road_tunnel":
            if not has_mr_tex and rgh >= 0.92:
                if is_glass or "vitre" in name or "shopfront" in name:
                    pbr["metallicFactor"] = 0.14
                    pbr["roughnessFactor"] = 0.18
                elif is_metal or "roof" in name or "trim" in name or "door" in name:
                    pbr["metallicFactor"] = 0.28
                    pbr["roughnessFactor"] = 0.48
                else:
                    pbr["metallicFactor"] = 0.04
                    pbr["roughnessFactor"] = 0.76
                changed = True

        # Electric train & articulated locomotive/coach polish
        if is_rail and asset_id != "env_train_track":
            if "base_colour" in name or "paint" in name or "body" in name:
                pbr["metallicFactor"] = 0.22
                pbr["roughnessFactor"] = 0.36
                changed = True
            elif is_glass or "vitre" in name:
                mat["alphaMode"] = "OPAQUE"
                pbr["metallicFactor"] = 0.16
                pbr["roughnessFactor"] = 0.10
                changed = True
            elif "033" in name or "bogie" in name or "chassis" in name:
                pbr["metallicFactor"] = 0.62
                pbr["roughnessFactor"] = 0.42
                changed = True

        # City cars 1..4 textured paint satin automotive finish (avoid flat chalk roughness=1.0)
        if asset_id.startswith("veh_city_car_") and not has_mr_tex and rgh >= 0.96:
            pbr["metallicFactor"] = 0.22
            pbr["roughnessFactor"] = 0.36
            changed = True

        # Generic safe fallback: avoid pure chalky roughness=1.0 on untextured PBR materials
        if not has_mr_tex and pbr.get("roughnessFactor", 0.5) >= 0.99:
            if is_rubber:
                pbr["roughnessFactor"] = 0.86
            elif is_glass:
                pbr["roughnessFactor"] = 0.10
            elif is_metal:
                pbr["roughnessFactor"] = 0.34
            elif "board" in name or "menu" in name or "paint" in name or "body" in name:
                pbr["roughnessFactor"] = 0.45
            else:
                pbr["roughnessFactor"] = 0.74
            changed = True

        # Lift pitch-black untextured PBR paints/plastics so silhouettes stay readable
        if not has_bc_tex and not is_glass:
            bc = list(pbr.get("baseColorFactor", [1.0, 1.0, 1.0, 1.0]))
            peak = max(bc[0], bc[1], bc[2])
            if peak < 0.042:
                if is_rubber:
                    bc[0], bc[1], bc[2] = 0.06, 0.062, 0.068
                elif is_rail:
                    bc[0], bc[1], bc[2] = 0.14, 0.15, 0.17
                else:
                    bc[0] = max(0.068, bc[0] + 0.055)
                    bc[1] = max(0.072, bc[1] + 0.058)
                    bc[2] = max(0.082, bc[2] + 0.064)
                pbr["baseColorFactor"] = bc
                changed = True
    return changed


def fix_zero_normals_in_glb(gltf: dict[str, Any], bin_chunk: bytes) -> tuple[bytes, int]:
    """
    Scans every NORMAL accessor in-place; if any vertex normal is NaN, Inf, or zero-length (< 1e-4),
    reconstructs smooth face-weighted normals from POSITION + indices (fallback (0,1,0)) while
    preserving JOINTS_0, WEIGHTS_0, skins, UVs, and animations untouched.
    """
    buf = bytearray(bin_chunk)
    fixed_count = 0

    for mesh in gltf.get("meshes", []):
        for pr in mesh.get("primitives", []):
            attrs = pr.get("attributes", {})
            if "POSITION" not in attrs or "NORMAL" not in attrs:
                continue
            nrm_acc_idx = attrs["NORMAL"]
            nrm_acc = gltf["accessors"][nrm_acc_idx]
            if nrm_acc.get("componentType") != 5126 or nrm_acc.get("type") != "VEC3":
                continue
            if "bufferView" not in nrm_acc:
                continue

            nrms = read_accessor(gltf, bin_chunk, nrm_acc_idx)
            bad_indices: list[int] = []
            for vi, n in enumerate(nrms):
                if (
                    math.isnan(n[0]) or math.isnan(n[1]) or math.isnan(n[2])
                    or math.isinf(n[0]) or math.isinf(n[1]) or math.isinf(n[2])
                    or (n[0] * n[0] + n[1] * n[1] + n[2] * n[2]) < 1e-8
                ):
                    bad_indices.append(vi)

            if not bad_indices:
                continue

            # Compute smooth face-weighted vertex normals across triangles
            pos = read_accessor(gltf, bin_chunk, attrs["POSITION"])
            if "indices" in pr:
                idx = read_accessor(gltf, bin_chunk, pr["indices"])
            else:
                idx = list(range(len(pos)))

            accum = [[0.0, 0.0, 0.0] for _ in range(len(pos))]
            ntris = len(idx) // 3
            for t in range(ntris):
                ia, ib, ic = idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]
                if ia >= len(pos) or ib >= len(pos) or ic >= len(pos):
                    continue
                pa, pb, pc = pos[ia], pos[ib], pos[ic]
                e1x, e1y, e1z = pb[0] - pa[0], pb[1] - pa[1], pb[2] - pa[2]
                e2x, e2y, e2z = pc[0] - pa[0], pc[1] - pa[1], pc[2] - pa[2]
                fnx = e1y * e2z - e1z * e2y
                fny = e1z * e2x - e1x * e2z
                fnz = e1x * e2y - e1y * e2x
                for iv in (ia, ib, ic):
                    accum[iv][0] += fnx
                    accum[iv][1] += fny
                    accum[iv][2] += fnz

            bv = gltf["bufferViews"][nrm_acc["bufferView"]]
            start = bv.get("byteOffset", 0) + nrm_acc.get("byteOffset", 0)
            stride = bv.get("byteStride", 12)

            for vi in bad_indices:
                ax, ay, az = accum[vi] if vi < len(accum) else (0.0, 1.0, 0.0)
                ln = math.sqrt(ax * ax + ay * ay + az * az)
                if ln > 1e-8 and not math.isnan(ln) and not math.isinf(ln):
                    nx, ny, nz = ax / ln, ay / ln, az / ln
                else:
                    nx, ny, nz = 0.0, 1.0, 0.0
                struct.pack_into("<fff", buf, start + vi * stride, nx, ny, nz)
                fixed_count += 1

    return bytes(buf), fixed_count


def compute_node_world_offsets(gltf: dict[str, Any]) -> dict[int, tuple[float, float, float]]:
    nodes = gltf.get("nodes", [])
    parents: dict[int, int] = {}
    for ni, n in enumerate(nodes):
        for c in n.get("children", []):
            parents[c] = ni
    offsets: dict[int, tuple[float, float, float]] = {}
    for ni in range(len(nodes)):
        ox, oy, oz = 0.0, 0.0, 0.0
        cur: int | None = ni
        while cur is not None:
            t = nodes[cur].get("translation")
            if t:
                ox += t[0]
                oy += t[1]
                oz += t[2]
            cur = parents.get(cur)
        offsets[ni] = (ox, oy, oz)
    return offsets


def compute_true_bounds(gltf: dict[str, Any], bin_chunk: bytes) -> tuple[list[float], list[float]]:
    offsets = compute_node_world_offsets(gltf)
    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    for ni, n in enumerate(gltf.get("nodes", [])):
        if "mesh" not in n:
            continue
        ox, oy, oz = offsets[ni]
        mesh = gltf["meshes"][n["mesh"]]
        for pr in mesh.get("primitives", []):
            pts = read_accessor(gltf, bin_chunk, pr["attributes"]["POSITION"])
            for x, y, z in pts:
                wx, wy, wz = x + ox, y + oy, z + oz
                if wx < mn[0]: mn[0] = wx
                if wy < mn[1]: mn[1] = wy
                if wz < mn[2]: mn[2] = wz
                if wx > mx[0]: mx[0] = wx
                if wy > mx[1]: mx[1] = wy
                if wz > mx[2]: mx[2] = wz
    if mn[0] > mx[0]:
        return [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]
    return mn, mx


def count_triangles(gltf: dict[str, Any]) -> int:
    total = 0
    for mesh in gltf.get("meshes", []):
        for pr in mesh.get("primitives", []):
            if "indices" in pr:
                total += gltf["accessors"][pr["indices"]]["count"] // 3
            elif "POSITION" in pr.get("attributes", {}):
                total += gltf["accessors"][pr["attributes"]["POSITION"]]["count"] // 3
    return total


def extract_prim_data(gltf: dict[str, Any], bin_chunk: bytes, pr: dict[str, Any]) -> dict[str, Any]:
    pos = read_accessor(gltf, bin_chunk, pr["attributes"]["POSITION"])
    nrm = read_accessor(gltf, bin_chunk, pr["attributes"]["NORMAL"]) if "NORMAL" in pr["attributes"] else None
    uv0 = read_accessor(gltf, bin_chunk, pr["attributes"]["TEXCOORD_0"]) if "TEXCOORD_0" in pr["attributes"] else None
    col0 = read_accessor(gltf, bin_chunk, pr["attributes"]["COLOR_0"]) if "COLOR_0" in pr["attributes"] else None
    if "indices" in pr:
        idx = read_accessor(gltf, bin_chunk, pr["indices"])
    else:
        idx = list(range(len(pos)))
    return {
        "pos": list(pos),
        "nrm": list(nrm) if nrm is not None else None,
        "uv0": list(uv0) if uv0 is not None else None,
        "col0": list(col0) if col0 is not None else None,
        "idx": list(idx),
        "material": pr.get("material"),
        "mode": pr.get("mode", 4),
    }


def repack_primitives_glb(
    orig_gltf: dict[str, Any],
    orig_bin: bytes,
    node_specs: list[dict[str, Any]],
    root_name: str,
) -> tuple[dict[str, Any], bytes]:
    """
    Rebuilds a clean glTF 2.0 binary preserving all materials, textures, samplers, and images
    while writing fresh 4-byte-aligned vertex/index buffers from `node_specs`.
    node_specs entries: {"name": str, "translation": [x,y,z]|None, "prims": list[prim_dict]}
    """
    new_buf = bytearray()
    new_bvs: list[dict[str, Any]] = []
    new_accs: list[dict[str, Any]] = []

    def add_bv(data_bytes: bytes, target: int | None = None) -> int:
        _pad4(new_buf)
        off = len(new_buf)
        new_buf.extend(data_bytes)
        bv: dict[str, Any] = {"buffer": 0, "byteOffset": off, "byteLength": len(data_bytes)}
        if target is not None:
            bv["target"] = target
        idx = len(new_bvs)
        new_bvs.append(bv)
        return idx

    # Copy any embedded or freshly generated texture images cleanly
    new_images = []
    for img in orig_gltf.get("images", []):
        img_copy = dict(img)
        if "_raw_bytes" in img_copy:
            raw = img_copy.pop("_raw_bytes")
            img_copy["bufferView"] = add_bv(raw, None)
        elif "bufferView" in img:
            obv = orig_gltf["bufferViews"][img["bufferView"]]
            raw = orig_bin[obv.get("byteOffset", 0) : obv.get("byteOffset", 0) + obv["byteLength"]]
            img_copy["bufferView"] = add_bv(raw, None)
        new_images.append(img_copy)

    def add_f32_acc(vals: list[tuple[float, ...]], tname: str, compute_minmax: bool = False) -> int:
        flat = bytearray()
        ncomp = len(vals[0]) if vals else TYPE_CNT[tname]
        fmt = "<" + "f" * ncomp
        mn = [1e9] * ncomp
        mx = [-1e9] * ncomp
        for v in vals:
            flat.extend(struct.pack(fmt, *v))
            if compute_minmax:
                for k in range(ncomp):
                    if v[k] < mn[k]: mn[k] = v[k]
                    if v[k] > mx[k]: mx[k] = v[k]
        bv_idx = add_bv(bytes(flat), 34962)
        acc: dict[str, Any] = {
            "bufferView": bv_idx,
            "componentType": 5126,
            "count": len(vals),
            "type": tname,
        }
        if compute_minmax and len(vals) > 0:
            acc["min"] = mn
            acc["max"] = mx
        idx = len(new_accs)
        new_accs.append(acc)
        return idx

    def add_idx_acc(indices: list[int]) -> int:
        use_u32 = any(v > 65535 for v in indices)
        ctype = 5125 if use_u32 else 5123
        fmt = "<I" if use_u32 else "<H"
        raw = bytearray()
        for v in indices:
            raw.extend(struct.pack(fmt, v))
        bv_idx = add_bv(bytes(raw), 34963)
        idx = len(new_accs)
        new_accs.append({
            "bufferView": bv_idx,
            "componentType": ctype,
            "count": len(indices),
            "type": "SCALAR",
        })
        return idx

    meshes: list[dict[str, Any]] = []
    nodes: list[dict[str, Any]] = [{"name": root_name, "children": []}]

    for spec in node_specs:
        prims = spec["prims"]
        if not prims:
            continue
        mesh_prims = []
        for p in prims:
            if not p["pos"] or not p["idx"]:
                continue
            # Mandatory geometry repair (weld, drop loose/degenerate/dups, hole-fill, outward normals)
            pos_np = np.asarray(p["pos"], dtype=np.float32)
            nrm_np = np.asarray(p["nrm"], dtype=np.float32) if p["nrm"] is not None else None
            uv_np = np.asarray(p["uv0"], dtype=np.float32) if p["uv0"] is not None else None
            idx_np = np.asarray(p["idx"], dtype=np.uint32)
            if p.get("col0") is None and len(idx_np) >= 3:
                pos_np, nrm_np, uv_np, idx_np, _ = repair_mesh_pipeline(
                    pos_np, nrm_np, uv_np, idx_np, preserve_uv_seams=True, fill_holes=True, orient_components=False
                )
                p["pos"] = [tuple(map(float, v)) for v in pos_np]
                p["nrm"] = [tuple(map(float, v)) for v in nrm_np]
                p["uv0"] = [tuple(map(float, v)) for v in uv_np] if uv_np is not None else None
                p["idx"] = idx_np.tolist()
            if not p["pos"] or not p["idx"]:
                continue
            attrs: dict[str, int] = {
                "POSITION": add_f32_acc(p["pos"], "VEC3", compute_minmax=True)
            }
            if p["nrm"] is not None:
                attrs["NORMAL"] = add_f32_acc(p["nrm"], "VEC3")
            if p["uv0"] is not None:
                attrs["TEXCOORD_0"] = add_f32_acc(p["uv0"], "VEC2")
            if p["nrm"] is not None:
                tan_np = compute_tangents(pos_np, nrm_np, uv_np, idx_np)
                attrs["TANGENT"] = add_f32_acc([tuple(map(float, t)) for t in tan_np], "VEC4")
            if p["col0"] is not None:
                # Preserve VEC3/VEC4 color attribute count safely as float
                c_len = len(p["col0"][0])
                tname = "VEC4" if c_len == 4 else "VEC3"
                attrs["COLOR_0"] = add_f32_acc([tuple(float(x) for x in c) for c in p["col0"]], tname)
            mp: dict[str, Any] = {
                "attributes": attrs,
                "indices": add_idx_acc(p["idx"]),
                "mode": p.get("mode", 4),
            }
            if p.get("material") is not None:
                mp["material"] = p["material"]
            mesh_prims.append(mp)

        if not mesh_prims:
            continue
        mesh_idx = len(meshes)
        meshes.append({"name": spec["name"], "primitives": mesh_prims})
        node: dict[str, Any] = {"name": spec["name"], "mesh": mesh_idx}
        if spec.get("translation") is not None:
            node["translation"] = [float(x) for x in spec["translation"]]
        node_idx = len(nodes)
        nodes.append(node)
        nodes[0]["children"].append(node_idx)

    _pad4(new_buf)
    new_gltf: dict[str, Any] = {
        "asset": {"version": "2.0", "generator": "MadrasNights GLB Optimizer"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": nodes,
        "meshes": meshes,
        "accessors": new_accs,
        "bufferViews": new_bvs,
        "buffers": [{"byteLength": len(new_buf)}],
    }
    for key in ("materials", "textures", "samplers"):
        if key in orig_gltf and orig_gltf[key]:
            new_gltf[key] = orig_gltf[key]
    if new_images:
        new_gltf["images"] = new_images
    return new_gltf, bytes(new_buf)


def subset_primitive_by_triangles(p: dict[str, Any], tri_indices: list[int]) -> dict[str, Any]:
    """Extracts a compact new primitive containing only triangles at `tri_indices` (triplets in p['idx'])."""
    old_to_new: dict[int, int] = {}
    new_pos = []
    new_nrm = [] if p["nrm"] is not None else None
    new_uv0 = [] if p["uv0"] is not None else None
    new_col0 = [] if p["col0"] is not None else None
    new_idx = []
    src_idx = p["idx"]
    for t in tri_indices:
        base = t * 3
        for k in range(3):
            ov = src_idx[base + k]
            nv = old_to_new.get(ov)
            if nv is None:
                nv = len(new_pos)
                old_to_new[ov] = nv
                new_pos.append(p["pos"][ov])
                if new_nrm is not None:
                    new_nrm.append(p["nrm"][ov])
                if new_uv0 is not None:
                    new_uv0.append(p["uv0"][ov])
                if new_col0 is not None:
                    new_col0.append(p["col0"][ov])
            new_idx.append(nv)
    return {
        "pos": new_pos,
        "nrm": new_nrm,
        "uv0": new_uv0,
        "col0": new_col0,
        "idx": new_idx,
        "material": p.get("material"),
        "mode": p.get("mode", 4),
    }


def connected_components_of_prim(p: dict[str, Any]) -> list[tuple[list[int], list[float], list[float]]]:
    pos = p["pos"]
    idx = p["idx"]
    vkey = [(round(v[0], 3), round(v[1], 3), round(v[2], 3)) for v in pos]
    adj: dict[tuple[float, float, float], list[tuple[float, float, float]]] = defaultdict(list)
    ntris = len(idx) // 3
    for t in range(ntris):
        a, b, c = idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]
        ka, kb, kc = vkey[a], vkey[b], vkey[c]
        adj[ka].append(kb); adj[ka].append(kc)
        adj[kb].append(ka); adj[kb].append(kc)
        adj[kc].append(ka); adj[kc].append(kb)
    vis: set[tuple[float, float, float]] = set()
    key_to_cid: dict[tuple[float, float, float], int] = {}
    cid_counter = 0
    for k in adj:
        if k in vis:
            continue
        q = deque([k])
        vis.add(k)
        while q:
            u = q.popleft()
            key_to_cid[u] = cid_counter
            for w in adj[u]:
                if w not in vis:
                    vis.add(w)
                    q.append(w)
        cid_counter += 1
    comp_tris: list[list[int]] = [[] for _ in range(cid_counter)]
    comp_mn = [[1e9, 1e9, 1e9] for _ in range(cid_counter)]
    comp_mx = [[-1e9, -1e9, -1e9] for _ in range(cid_counter)]
    for t in range(ntris):
        a, b, c = idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]
        cid = key_to_cid.get(vkey[a], 0)
        comp_tris[cid].append(t)
        mn = comp_mn[cid]
        mx = comp_mx[cid]
        for vi in (a, b, c):
            vx, vy, vz = pos[vi]
            if vx < mn[0]: mn[0] = vx
            if vy < mn[1]: mn[1] = vy
            if vz < mn[2]: mn[2] = vz
            if vx > mx[0]: mx[0] = vx
            if vy > mx[1]: mx[1] = vy
            if vz > mx[2]: mx[2] = vz
    return [(comp_tris[i], comp_mn[i], comp_mx[i]) for i in range(cid_counter) if comp_tris[i]]


def transform_prim(p: dict[str, Any], translate=(0.0, 0.0, 0.0), scale=(1.0, 1.0, 1.0), rot_y=0.0) -> None:
    tx, ty, tz = translate
    sx, sy, sz = scale
    cos_y = math.cos(rot_y)
    sin_y = math.sin(rot_y)
    has_rot = abs(rot_y) > 1e-6
    new_pos = []
    for x, y, z in p["pos"]:
        if has_rot:
            rx = x * cos_y + z * sin_y
            rz = -x * sin_y + z * cos_y
            x, z = rx, rz
        new_pos.append(((x + tx) * sx, (y + ty) * sy, (z + tz) * sz))
    p["pos"] = new_pos
    if p["nrm"] is not None:
        new_nrm = []
        for nx, ny, nz in p["nrm"]:
            if has_rot:
                rnx = nx * cos_y + nz * sin_y
                rnz = -nx * sin_y + nz * cos_y
                nx, nz = rnx, rnz
            nx /= sx
            ny /= sy
            nz /= sz
            ln = math.sqrt(nx * nx + ny * ny + nz * nz)
            if ln > 1e-6:
                new_nrm.append((nx / ln, ny / ln, nz / ln))
            else:
                new_nrm.append((0.0, 1.0, 0.0))
        p["nrm"] = new_nrm


def recenter_wheel_prims_to_origin(prims: list[dict[str, Any]]) -> tuple[float, float, float]:
    mn = [1e9, 1e9, 1e9]
    mx = [-1e9, -1e9, -1e9]
    for p in prims:
        for x, y, z in p["pos"]:
            if x < mn[0]: mn[0] = x
            if y < mn[1]: mn[1] = y
            if z < mn[2]: mn[2] = z
            if x > mx[0]: mx[0] = x
            if y > mx[1]: mx[1] = y
            if z > mx[2]: mx[2] = z
    cx = (mn[0] + mx[0]) * 0.5
    cy = (mn[1] + mx[1]) * 0.5
    cz = (mn[2] + mx[2]) * 0.5
    for p in prims:
        transform_prim(p, translate=(-cx, -cy, -cz))
    return cx, cy, cz


def fix_alfa_stradale(gltf: dict[str, Any], bin_chunk: bytes, is_lod1: bool) -> tuple[dict[str, Any], bytes]:
    offsets = compute_node_world_offsets(gltf)
    chassis_prims: list[dict[str, Any]] = []
    glass_prims: list[dict[str, Any]] = []
    hl_prims: list[dict[str, Any]] = []
    bl_prims: list[dict[str, Any]] = []
    wheel_bins: dict[str, list[dict[str, Any]]] = {"wheel_FL": [], "wheel_FR": [], "wheel_RL": [], "wheel_RR": []}

    for ni, n in enumerate(gltf.get("nodes", [])):
        if "mesh" not in n:
            continue
        name = n.get("name", "")
        ox, oy, oz = offsets[ni]
        mesh = gltf["meshes"][n["mesh"]]
        for pr in mesh.get("primitives", []):
            p = extract_prim_data(gltf, bin_chunk, pr)
            transform_prim(p, translate=(ox, oy, oz))
            if name in wheel_bins:
                # Filter out the 3.42m side-skirt primitive accidentally sitting inside wheel_RR!
                xs = [v[0] for v in p["pos"]]
                zs = [v[2] for v in p["pos"]]
                if (max(zs) - min(zs)) > 1.2 or (max(xs) - min(xs)) > 1.2:
                    chassis_prims.append(p)
                else:
                    wheel_bins[name].append(p)
            elif "glass" in name:
                glass_prims.append(p)
            elif "headlight" in name:
                hl_prims.append(p)
            elif "brakelight" in name:
                bl_prims.append(p)
            else:
                chassis_prims.append(p)

    # Global center & ground + proportion boost (raise flattened 1.02m roofline to ~1.26m)
    all_prims = chassis_prims + glass_prims + hl_prims + bl_prims + [p for lst in wheel_bins.values() for p in lst]
    mn = [min(v[k] for p in all_prims for v in p["pos"]) for k in range(3)]
    mx = [max(v[k] for p in all_prims for v in p["pos"]) for k in range(3)]
    cx = (mn[0] + mx[0]) * 0.5
    cz = (mn[2] + mx[2]) * 0.5
    sx, sy, sz = compute_scale_for_target("veh_alfa_stradale", mn, mx)
    for p in all_prims:
        transform_prim(p, translate=(-cx, -mn[1], -cz), scale=(sx, sy, sz))

    node_specs = [
        {"name": "body_chassis", "translation": None, "prims": chassis_prims},
        {"name": "glass_windshield", "translation": None, "prims": glass_prims},
        {"name": "headlight_C", "translation": None, "prims": hl_prims},
        {"name": "brakelight_C", "translation": None, "prims": bl_prims},
    ]
    if not is_lod1:
        for wname in ("wheel_FL", "wheel_FR", "wheel_RL", "wheel_RR"):
            if wheel_bins[wname]:
                wc = recenter_wheel_prims_to_origin(wheel_bins[wname])
                node_specs.append({"name": wname, "translation": list(wc), "prims": wheel_bins[wname]})

    root_name = "veh_alfa_stradale_lod1_root" if is_lod1 else "veh_alfa_stradale_root"
    return repack_primitives_glb(gltf, bin_chunk, node_specs, root_name)


def fix_porsche_992(gltf: dict[str, Any], bin_chunk: bytes, is_lod1: bool) -> tuple[dict[str, Any], bytes]:
    offsets = compute_node_world_offsets(gltf)
    chassis_prims: list[dict[str, Any]] = []
    glass_prims: list[dict[str, Any]] = []
    hl_prims: list[dict[str, Any]] = []
    bl_prims: list[dict[str, Any]] = []
    wheel_bins: dict[str, list[dict[str, Any]]] = {"wheel_FL": [], "wheel_FR": [], "wheel_RL": [], "wheel_RR": []}
    mats = gltf.get("materials", [])

    for ni, n in enumerate(gltf.get("nodes", [])):
        if "mesh" not in n:
            continue
        name = n.get("name", "")
        ox, oy, oz = offsets[ni]
        mesh = gltf["meshes"][n["mesh"]]
        for pr in mesh.get("primitives", []):
            p = extract_prim_data(gltf, bin_chunk, pr)
            transform_prim(p, translate=(ox, oy, oz))
            mname = (mats[p["material"]].get("name") or "").lower() if p.get("material") is not None else ""
            if "glass" in name:
                glass_prims.append(p)
            elif "headlight" in name:
                hl_prims.append(p)
            elif "brakelight" in name:
                bl_prims.append(p)
            elif "ext_rim_" in mname or "mi_tyre_" in mname:
                xs = [v[0] for v in p["pos"]]
                zs = [v[2] for v in p["pos"]]
                cxp = (min(xs) + max(xs)) * 0.5
                czp = (min(zs) + max(zs)) * 0.5
                if abs(cxp) > 0.55 and abs(czp) > 0.75:
                    wname = ("wheel_FL" if cxp > 0 else "wheel_FR") if czp > 0 else ("wheel_RL" if cxp > 0 else "wheel_RR")
                    wheel_bins[wname].append(p)
                else:
                    chassis_prims.append(p)
            else:
                chassis_prims.append(p)

    all_prims = chassis_prims + glass_prims + hl_prims + bl_prims + [p for lst in wheel_bins.values() for p in lst]
    mn = [min(v[k] for p in all_prims for v in p["pos"]) for k in range(3)]
    mx = [max(v[k] for p in all_prims for v in p["pos"]) for k in range(3)]
    cx = (mn[0] + mx[0]) * 0.5
    cz = (mn[2] + mx[2]) * 0.5
    sx, sy, sz = compute_scale_for_target("veh_porsche_992", mn, mx)
    for p in all_prims:
        transform_prim(p, translate=(-cx, -mn[1], -cz), scale=(sx, sy, sz))

    node_specs = [
        {"name": "body_chassis", "translation": None, "prims": chassis_prims},
        {"name": "glass_windshield", "translation": None, "prims": glass_prims},
        {"name": "headlight_C", "translation": None, "prims": hl_prims},
        {"name": "brakelight_C", "translation": None, "prims": bl_prims},
    ]
    if not is_lod1:
        for wname in ("wheel_FL", "wheel_FR", "wheel_RL", "wheel_RR"):
            if wheel_bins[wname]:
                wc = recenter_wheel_prims_to_origin(wheel_bins[wname])
                node_specs.append({"name": wname, "translation": list(wc), "prims": wheel_bins[wname]})
    root_name = "veh_porsche_992_lod1_root" if is_lod1 else "veh_porsche_992_root"
    return repack_primitives_glb(gltf, bin_chunk, node_specs, root_name)


def align_street_motorbike(raw_prims_by_node: list[tuple[str, dict[str, Any]]]) -> None:
    """Aligns veh_street_motorbike cleanly onto +Z forward using bottom tire contact patches."""
    pts = [v for _, p in raw_prims_by_node for v in p["pos"]]
    low = [(x, z) for x, y, z in pts if y < 0.08]
    if len(low) >= 4:
        c1 = low[0]
        c2 = max(low, key=lambda q: (q[0] - c1[0]) ** 2 + (q[1] - c1[1]) ** 2)
        for _ in range(10):
            g1 = [q for q in low if (q[0] - c1[0]) ** 2 + (q[1] - c1[1]) ** 2 <= (q[0] - c2[0]) ** 2 + (q[1] - c2[1]) ** 2]
            g2 = [q for q in low if (q[0] - c1[0]) ** 2 + (q[1] - c1[1]) ** 2 > (q[0] - c2[0]) ** 2 + (q[1] - c2[1]) ** 2]
            if not g1 or not g2:
                break
            c1 = (sum(q[0] for q in g1) / len(g1), sum(q[1] for q in g1) / len(g1))
            c2 = (sum(q[0] for q in g2) / len(g2), sum(q[1] for q in g2) / len(g2))
        dx = c2[0] - c1[0]
        dz = c2[1] - c1[1]
        if math.hypot(dx, dz) > 0.5:
            ang = math.atan2(dx, dz)
            for _, p in raw_prims_by_node:
                transform_prim(p, rot_y=-ang)
    pts2 = [v for _, p in raw_prims_by_node for v in p["pos"]]
    span_x = max(v[0] for v in pts2) - min(v[0] for v in pts2)
    span_z = max(v[2] for v in pts2) - min(v[2] for v in pts2)
    if span_x > span_z:
        for _, p in raw_prims_by_node:
            transform_prim(p, rot_y=math.pi * 0.5)
        pts2 = [v for _, p in raw_prims_by_node for v in p["pos"]]
    high_z = [v[2] for v in pts2 if v[1] > 0.90]
    if high_z and (sum(high_z) / len(high_z)) < 0.0:
        for _, p in raw_prims_by_node:
            transform_prim(p, rot_y=math.pi)


def split_wheels_by_islands(
    gltf: dict[str, Any],
    bin_chunk: bytes,
    asset_id: str,
    mode: str,  # '4w' | '3w' | '2w' | '2w_none'
    is_lod1: bool,
) -> tuple[dict[str, Any], bytes]:
    offsets = compute_node_world_offsets(gltf)
    raw_prims_by_node: list[tuple[str, dict[str, Any]]] = []
    for ni, n in enumerate(gltf.get("nodes", [])):
        if "mesh" not in n:
            continue
        name = n.get("name", "")
        # Flatten any previously created wheel_* nodes back into raw chassis geometry for idempotence
        clean_name = "body_chassis" if name.lower().startswith("wheel_") else (name or "body_chassis")
        ox, oy, oz = offsets[ni]
        mesh = gltf["meshes"][n["mesh"]]
        for pr in mesh.get("primitives", []):
            p = extract_prim_data(gltf, bin_chunk, pr)
            transform_prim(p, translate=(ox, oy, oz))
            raw_prims_by_node.append((clean_name, p))

    if asset_id == "veh_street_motorbike":
        align_street_motorbike(raw_prims_by_node)

    # Global ground & center + idempotent rescale to exact target meters
    all_raw = [p for _, p in raw_prims_by_node]
    mn = [min(v[k] for p in all_raw for v in p["pos"]) for k in range(3)]
    mx = [max(v[k] for p in all_raw for v in p["pos"]) for k in range(3)]
    cx = (mn[0] + mx[0]) * 0.5
    cz = (mn[2] + mx[2]) * 0.5
    sx, sy, sz = compute_scale_for_target(asset_id, mn, mx)
    for p in all_raw:
        transform_prim(p, translate=(-cx, -mn[1], -cz), scale=(sx, sy, sz))

    # Classify connected triangle islands into wheel bins vs body/glass
    node_buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    wheel_names = (
        ("wheel_FL", "wheel_FR", "wheel_RL", "wheel_RR")
        if mode == "4w"
        else ("wheel_FL", "wheel_RL", "wheel_RR")
        if mode == "3w"
        else ("wheel_FL", "wheel_RL")
        if mode == "2w"
        else ()
    )
    wheel_bins: dict[str, list[dict[str, Any]]] = {w: [] for w in wheel_names}

    for nname, p in raw_prims_by_node:
        if "glass" in nname or "headlight" in nname or "brakelight" in nname or mode == "2w_none":
            node_buckets[nname].append(p)
            continue

        comps = connected_components_of_prim(p)
        kept_tris: list[int] = []

        for tris, cmn, cmx in comps:
            cw = cmx[0] - cmn[0]
            ch = cmx[1] - cmn[1]
            cl = cmx[2] - cmn[2]
            ccx = (cmn[0] + cmx[0]) * 0.5
            ccz = (cmn[2] + cmx[2]) * 0.5

            assigned: str | None = None
            if not is_lod1:
                if mode == "4w":
                    if (
                        cmn[1] < 0.25
                        and 0.28 <= ch <= 0.96
                        and 0.28 <= cl <= 0.96
                        and cw <= 0.42
                        and abs(ccx) >= 0.45
                        and abs(ccz) >= 0.65
                        and abs(ch - cl) < 0.26
                    ):
                        assigned = ("wheel_FL" if ccx > 0 else "wheel_FR") if ccz > 0 else ("wheel_RL" if ccx > 0 else "wheel_RR")
                elif mode == "3w":
                    if cmn[1] < 0.24 and cmx[1] < 0.62 and cw < 0.28 and cl < 0.65 and ch >= 0.30:
                        if abs(ccx) < 0.14 and ccz > 0.78:
                            assigned = "wheel_FL"
                        elif ccz < -0.62 and ccx > 0.48:
                            assigned = "wheel_RL"
                        elif ccz < -0.62 and ccx < -0.48:
                            assigned = "wheel_RR"
                elif mode == "2w":
                    if (
                        cmn[1] < 0.28
                        and cmx[1] < 0.78
                        and ch >= 0.24
                        and cl >= 0.24
                        and cw < 0.24
                        and cl < 0.82
                        and abs(ccx) < 0.085
                    ):
                        if ccz > 0.45:
                            assigned = "wheel_FL"
                        elif ccz < -0.40:
                            assigned = "wheel_RL"

            if assigned:
                wheel_bins[assigned].append(subset_primitive_by_triangles(p, tris))
            else:
                kept_tris.extend(tris)

        if kept_tris:
            if len(kept_tris) == len(p["idx"]) // 3:
                node_buckets[nname].append(p)
            else:
                node_buckets[nname].append(subset_primitive_by_triangles(p, kept_tris))

    node_specs: list[dict[str, Any]] = []
    for nname, plist in node_buckets.items():
        node_specs.append({"name": nname, "translation": None, "prims": plist})
    if not is_lod1:
        for wname in wheel_names:
            if wheel_bins[wname]:
                wc = recenter_wheel_prims_to_origin(wheel_bins[wname])
                node_specs.append({"name": wname, "translation": list(wc), "prims": wheel_bins[wname]})
    root_name = f"{asset_id}_lod1_root" if is_lod1 else f"{asset_id}_root"
    return repack_primitives_glb(gltf, bin_chunk, node_specs, root_name)


def rescale_and_ground_existing_rigged(
    gltf: dict[str, Any],
    bin_chunk: bytes,
    asset_id: str,
    is_lod1: bool,
) -> tuple[dict[str, Any], bytes]:
    """Scales/centers/grounds a vehicle that ALREADY has separate wheel_FL/FR/RL/RR nodes cleanly."""
    offsets = compute_node_world_offsets(gltf)
    raw_by_node: list[tuple[str, list[dict[str, Any]]]] = []
    all_prims: list[dict[str, Any]] = []
    for ni, n in enumerate(gltf.get("nodes", [])):
        if "mesh" not in n:
            continue
        name = n.get("name", "body_chassis")
        ox, oy, oz = offsets[ni]
        mesh = gltf["meshes"][n["mesh"]]
        plist = []
        for pr in mesh.get("primitives", []):
            p = extract_prim_data(gltf, bin_chunk, pr)
            transform_prim(p, translate=(ox, oy, oz))
            plist.append(p)
            all_prims.append(p)
        raw_by_node.append((name, plist))

    mn = [min(v[k] for p in all_raw for v in p["pos"]) for k in range(3)] if False else [min(v[k] for p in all_prims for v in p["pos"]) for k in range(3)]
    mx = [max(v[k] for p in all_prims for v in p["pos"]) for k in range(3)]
    cx = (mn[0] + mx[0]) * 0.5
    cz = (mn[2] + mx[2]) * 0.5
    sx, sy, sz = compute_scale_for_target(asset_id, mn, mx)
    for p in all_prims:
        transform_prim(p, translate=(-cx, -mn[1], -cz), scale=(sx, sy, sz))

    node_specs: list[dict[str, Any]] = []
    for name, plist in raw_by_node:
        if name.lower().startswith("wheel_"):
            if is_lod1:
                continue
            wc = recenter_wheel_prims_to_origin(plist)
            node_specs.append({"name": name, "translation": list(wc), "prims": plist})
        else:
            node_specs.append({"name": name, "translation": None, "prims": plist})
    root_name = f"{asset_id}_lod1_root" if is_lod1 else f"{asset_id}_root"
    return repack_primitives_glb(gltf, bin_chunk, node_specs, root_name)


def _png_chunk(tag: bytes, data: bytes) -> bytes:
    crc = zlib.crc32(tag + data) & 0xFFFFFFFF
    return struct.pack(">I", len(data)) + tag + data + struct.pack(">I", crc)


def encode_rgba_png(w: int, h: int, rows: list[bytes]) -> bytes:
    sig = b"\x89PNG\r\n\x1a\n"
    ihdr = struct.pack(">IIBBBBB", w, h, 8, 6, 0, 0, 0)
    raw = b"".join(b"\x00" + r for r in rows)
    idat = zlib.compress(raw, 6)
    return sig + _png_chunk(b"IHDR", ihdr) + _png_chunk(b"IDAT", idat) + _png_chunk(b"IEND", b"")


def _hash_noise(x: int, y: int, seed: int) -> float:
    n = (x * 374761393 + y * 668265263 + seed * 1442695041) & 0xFFFFFFFF
    n = ((n ^ (n >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def make_granite_ballast_png(size: int = 64) -> bytes:
    rows: list[bytes] = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            n1 = _hash_noise(x, y, 11)
            n2 = _hash_noise(x // 2, y // 2, 29)
            n3 = _hash_noise(x // 4, y // 4, 53)
            v = 0.24 + 0.16 * n1 + 0.14 * n2 + 0.08 * n3
            # Occasional darker slate or warm Madras laterite chip
            if n1 > 0.84:
                r, g, b = int(v * 255 * 1.15), int(v * 255 * 0.96), int(v * 255 * 0.86)
            elif n1 < 0.18:
                r, g, b = int(v * 255 * 0.68), int(v * 255 * 0.70), int(v * 255 * 0.74)
            else:
                r, g, b = int(v * 255 * 0.98), int(v * 255 * 0.94), int(v * 255 * 0.89)
            row.extend((max(24, min(255, r)), max(24, min(255, g)), max(24, min(255, b)), 255))
        rows.append(bytes(row))
    return encode_rgba_png(size, size, rows)


def make_concrete_sleeper_png(size: int = 64) -> bytes:
    rows: list[bytes] = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            grain = _hash_noise(x, y, 71) * 0.10 + _hash_noise(x // 3, y // 3, 97) * 0.08
            streak = 0.04 * math.sin((y / size) * math.pi * 6.0)
            v = 0.56 + grain + streak
            r = max(40, min(255, int(v * 255 * 1.00)))
            g = max(40, min(255, int(v * 255 * 0.96)))
            b = max(40, min(255, int(v * 255 * 0.91)))
            row.extend((r, g, b, 255))
        rows.append(bytes(row))
    return encode_rgba_png(size, size, rows)


def make_brushed_rail_png(size: int = 64) -> bytes:
    rows: list[bytes] = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            brush = _hash_noise(x // 2, y, 131) * 0.12
            edge = abs((x / (size - 1)) - 0.5) * 2.0
            rust = max(0.0, (edge - 0.62) / 0.38)
            base = 0.72 + brush - rust * 0.30
            r = max(35, min(255, int((base + rust * 0.18) * 255)))
            g = max(35, min(255, int((base - rust * 0.05) * 255)))
            b = max(35, min(255, int((base - rust * 0.14) * 255)))
            row.extend((r, g, b, 255))
        rows.append(bytes(row))
    return encode_rgba_png(size, size, rows)


def make_yard_gravel_png(size: int = 64) -> bytes:
    rows: list[bytes] = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            n1 = _hash_noise(x, y, 173)
            n2 = _hash_noise(x // 2, y // 2, 199)
            lane = 0.06 if (x % 16) in (4, 11) else 0.0
            v = 0.28 + 0.14 * n1 + 0.10 * n2 - lane
            r = max(25, min(255, int(v * 255 * 1.12)))
            g = max(25, min(255, int(v * 255 * 0.94)))
            b = max(25, min(255, int(v * 255 * 0.80)))
            row.extend((r, g, b, 255))
        rows.append(bytes(row))
    return encode_rgba_png(size, size, rows)


def make_box_prim(
    cx: float,
    cy: float,
    cz: float,
    w: float,
    h: float,
    l: float,
    mat_idx: int,
    uv_scale: float = 0.5,
) -> dict[str, Any]:
    hw, hh, hl = w * 0.5, h * 0.5, l * 0.5
    x0, x1 = cx - hw, cx + hw
    y0, y1 = cy - hh, cy + hh
    z0, z1 = cz - hl, cz + hl
    faces = [
        # +Y top
        (((x0, y1, z0), (x0, y1, z1), (x1, y1, z1), (x1, y1, z0)), (0.0, 1.0, 0.0), ((0.0, 0.0), (0.0, l * uv_scale), (w * uv_scale, l * uv_scale), (w * uv_scale, 0.0))),
        # -Y bottom
        (((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1)), (0.0, -1.0, 0.0), ((0.0, 0.0), (w * uv_scale, 0.0), (w * uv_scale, l * uv_scale), (0.0, l * uv_scale))),
        # +X right
        (((x1, y0, z0), (x1, y1, z0), (x1, y1, z1), (x1, y0, z1)), (1.0, 0.0, 0.0), ((0.0, 0.0), (0.0, h * uv_scale), (l * uv_scale, h * uv_scale), (l * uv_scale, 0.0))),
        # -X left
        (((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0)), (-1.0, 0.0, 0.0), ((0.0, 0.0), (l * uv_scale, 0.0), (l * uv_scale, h * uv_scale), (0.0, h * uv_scale))),
        # +Z front
        (((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)), (0.0, 0.0, 1.0), ((0.0, 0.0), (w * uv_scale, 0.0), (w * uv_scale, h * uv_scale), (0.0, h * uv_scale))),
        # -Z back
        (((x0, y0, z0), (x0, y1, z0), (x1, y1, z0), (x1, y0, z0)), (0.0, 0.0, -1.0), ((0.0, 0.0), (0.0, h * uv_scale), (w * uv_scale, h * uv_scale), (w * uv_scale, 0.0))),
    ]
    pos, nrm, uv0, idx = [], [], [], []
    for quad, nvec, uvs in faces:
        base = len(pos)
        for v, uv in zip(quad, uvs):
            pos.append(v)
            nrm.append(nvec)
            uv0.append(uv)
        idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])
    return {"pos": pos, "nrm": nrm, "uv0": uv0, "col0": None, "idx": idx, "material": mat_idx, "mode": 4}


def make_tapered_ballast_prim(w_bot: float, w_top: float, h: float, l: float, mat_idx: int, uv_scale: float = 0.5) -> dict[str, Any]:
    hb, ht, hl = w_bot * 0.5, w_top * 0.5, l * 0.5
    slope = math.atan2(h, max(0.01, hb - ht))
    ny = math.cos(slope)
    nx = math.sin(slope)
    faces = [
        # Top
        (((-ht, h, -hl), (-ht, h, hl), (ht, h, hl), (ht, h, -hl)), (0.0, 1.0, 0.0), ((0.0, 0.0), (0.0, l * uv_scale), (w_top * uv_scale, l * uv_scale), (w_top * uv_scale, 0.0))),
        # Bottom
        (((-hb, 0.0, -hl), (hb, 0.0, -hl), (hb, 0.0, hl), (-hb, 0.0, hl)), (0.0, -1.0, 0.0), ((0.0, 0.0), (w_bot * uv_scale, 0.0), (w_bot * uv_scale, l * uv_scale), (0.0, l * uv_scale))),
        # +X shoulder
        (((hb, 0.0, -hl), (ht, h, -hl), (ht, h, hl), (hb, 0.0, hl)), (nx, ny, 0.0), ((0.0, 0.0), (0.0, h * 2.0 * uv_scale), (l * uv_scale, h * 2.0 * uv_scale), (l * uv_scale, 0.0))),
        # -X shoulder
        (((-hb, 0.0, -hl), (-hb, 0.0, hl), (-ht, h, hl), (-ht, h, -hl)), (-nx, ny, 0.0), ((0.0, 0.0), (l * uv_scale, 0.0), (l * uv_scale, h * 2.0 * uv_scale), (0.0, h * 2.0 * uv_scale))),
        # +Z end
        (((-hb, 0.0, hl), (hb, 0.0, hl), (ht, h, hl), (-ht, h, hl)), (0.0, 0.0, 1.0), ((0.0, 0.0), (w_bot * uv_scale, 0.0), (w_top * uv_scale, h * uv_scale), (0.0, h * uv_scale))),
        # -Z end
        (((-hb, 0.0, -hl), (-ht, h, -hl), (ht, h, -hl), (hb, 0.0, -hl)), (0.0, 0.0, -1.0), ((0.0, 0.0), (0.0, h * uv_scale), (w_top * uv_scale, h * uv_scale), (w_bot * uv_scale, 0.0))),
    ]
    pos, nrm, uv0, idx = [], [], [], []
    for quad, nvec, uvs in faces:
        base = len(pos)
        for v, uv in zip(quad, uvs):
            pos.append(v)
            nrm.append(nvec)
            uv0.append(uv)
        idx.extend([base, base + 1, base + 2, base, base + 2, base + 3])
    return {"pos": pos, "nrm": nrm, "uv0": uv0, "col0": None, "idx": idx, "material": mat_idx, "mode": 4}


def merge_prims_same_mat(prims: list[dict[str, Any]], mat_idx: int) -> dict[str, Any]:
    pos, nrm, uv0, idx = [], [], [], []
    has_uv = all(p.get("uv0") is not None for p in prims)
    for p in prims:
        base = len(pos)
        pos.extend(p["pos"])
        nrm.extend(p["nrm"])
        if has_uv and p["uv0"] is not None:
            uv0.extend(p["uv0"])
        idx.extend([v + base for v in p["idx"]])
    return {
        "pos": pos,
        "nrm": nrm,
        "uv0": uv0 if has_uv else None,
        "col0": None,
        "idx": idx,
        "material": mat_idx,
        "mode": 4,
    }


def build_broad_gauge_track_glb(is_lod1: bool) -> tuple[dict[str, Any], bytes]:
    """Builds a textured, tapered Indian Broad Gauge (1.676m rails, 3.6m shoulder, 30.0m symmetric Z) track GLB."""
    length = 30.0
    images = [
        {"mimeType": "image/png", "_raw_bytes": make_granite_ballast_png()},
        {"mimeType": "image/png", "_raw_bytes": make_concrete_sleeper_png()},
        {"mimeType": "image/png", "_raw_bytes": make_brushed_rail_png()},
    ]
    samplers = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
    textures = [
        {"sampler": 0, "source": 0},
        {"sampler": 0, "source": 1},
        {"sampler": 0, "source": 2},
    ]
    materials = [
        {
            "name": "ballast_granite",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 0},
                "baseColorFactor": [0.92, 0.88, 0.84, 1.0],
                "metallicFactor": 0.04,
                "roughnessFactor": 0.90,
            },
        },
        {
            "name": "concrete_sleeper",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 1},
                "baseColorFactor": [0.95, 0.94, 0.91, 1.0],
                "metallicFactor": 0.05,
                "roughnessFactor": 0.84,
            },
        },
        {
            "name": "steel_rail",
            "pbrMetallicRoughness": {
                "baseColorTexture": {"index": 2},
                "baseColorFactor": [0.88, 0.91, 0.96, 1.0],
                "metallicFactor": 0.82,
                "roughnessFactor": 0.28,
            },
        },
        {
            "name": "pandrol_fastener",
            "pbrMetallicRoughness": {
                "baseColorFactor": [0.28, 0.22, 0.18, 1.0],
                "metallicFactor": 0.48,
                "roughnessFactor": 0.52,
            },
        },
    ]
    ballast_prims = [
        make_tapered_ballast_prim(3.64, 2.86, 0.22, length, 0, uv_scale=0.55),
    ]
    sleeper_count = 24 if is_lod1 else 48
    step = length / sleeper_count
    sleeper_prims = []
    clip_prims = []
    for i in range(sleeper_count):
        sz = -length * 0.5 + (i + 0.5) * step
        sleeper_prims.append(make_box_prim(0.0, 0.25, sz, 2.48, 0.12, 0.26, 1, uv_scale=0.6))
        if not is_lod1:
            clip_prims.append(make_box_prim(-0.838, 0.325, sz, 0.20, 0.03, 0.24, 3, uv_scale=1.0))
            clip_prims.append(make_box_prim(0.838, 0.325, sz, 0.20, 0.03, 0.24, 3, uv_scale=1.0))
    rail_prims = []
    for rx in (-0.838, 0.838):
        rail_prims.append(make_box_prim(rx, 0.34, 0.0, 0.13, 0.03, length, 2, uv_scale=0.6))
        rail_prims.append(make_box_prim(rx, 0.40, 0.0, 0.05, 0.10, length, 2, uv_scale=0.6))
        rail_prims.append(make_box_prim(rx, 0.47, 0.0, 0.085, 0.045, length, 2, uv_scale=0.6))

    prims = [
        merge_prims_same_mat(ballast_prims, 0),
        merge_prims_same_mat(sleeper_prims, 1),
        merge_prims_same_mat(rail_prims, 2),
    ]
    if clip_prims:
        prims.append(merge_prims_same_mat(clip_prims, 3))

    stub = {"materials": materials, "textures": textures, "samplers": samplers, "images": images}
    return repack_primitives_glb(stub, b"", [{"name": "body_track_bed", "translation": None, "prims": prims}], "env_train_track_root")


def polish_track_yard_glb(gltf: dict[str, Any], bin_chunk: bytes) -> tuple[dict[str, Any], bytes]:
    """Attaches a Madras laterite gravel & tie-lane PNG texture, planar UVs, and centers/grounds yard GLB."""
    offsets = compute_node_world_offsets(gltf)
    raw_by_node: list[tuple[str, list[dict[str, Any]]]] = []
    all_prims: list[dict[str, Any]] = []
    for ni, n in enumerate(gltf.get("nodes", [])):
        if "mesh" not in n:
            continue
        name = n.get("name", "yard_bed")
        ox, oy, oz = offsets[ni]
        plist = []
        for pr in gltf["meshes"][n["mesh"]].get("primitives", []):
            p = extract_prim_data(gltf, bin_chunk, pr)
            transform_prim(p, translate=(ox, oy, oz))
            if p["uv0"] is None:
                p["uv0"] = [(v[0] * 0.35, v[2] * 0.35) for v in p["pos"]]
            p["material"] = 0
            plist.append(p)
            all_prims.append(p)
        raw_by_node.append((name, plist))
    mn = [min(v[k] for p in all_prims for v in p["pos"]) for k in range(3)]
    mx = [max(v[k] for p in all_prims for v in p["pos"]) for k in range(3)]
    cx = (mn[0] + mx[0]) * 0.5
    cz = (mn[2] + mx[2]) * 0.5
    for p in all_prims:
        transform_prim(p, translate=(-cx, -mn[1], -cz))
    stub = {
        "images": [{"mimeType": "image/png", "_raw_bytes": make_yard_gravel_png()}],
        "samplers": [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}],
        "textures": [{"sampler": 0, "source": 0}],
        "materials": [
            {
                "name": "yard_gravel_ballast",
                "pbrMetallicRoughness": {
                    "baseColorTexture": {"index": 0},
                    "baseColorFactor": [0.92, 0.88, 0.82, 1.0],
                    "metallicFactor": 0.05,
                    "roughnessFactor": 0.86,
                },
            }
        ],
    }
    node_specs = [{"name": n, "translation": None, "prims": pl} for n, pl in raw_by_node]
    return repack_primitives_glb(stub, b"", node_specs, "env_train_track_yard_root")


def extract_train_cars(train_path: str, is_lod1: bool) -> tuple[tuple[dict[str, Any], bytes], tuple[dict[str, Any], bytes]]:
    gltf, bin_chunk = parse_glb(train_path)
    fix_pbr_materials(gltf, "env_electric_train")
    offsets = compute_node_world_offsets(gltf)
    loco_prims: list[dict[str, Any]] = []
    coach_prims: list[dict[str, Any]] = []

    for ni, n in enumerate(gltf.get("nodes", [])):
        if "mesh" not in n:
            continue
        ox, oy, oz = offsets[ni]
        mesh = gltf["meshes"][n["mesh"]]
        for pr in mesh.get("primitives", []):
            p = extract_prim_data(gltf, bin_chunk, pr)
            transform_prim(p, translate=(ox, oy, oz))
            zs = [v[2] for v in p["pos"]]
            cz = (min(zs) + max(zs)) * 0.5
            if cz >= 17.95:
                loco_prims.append(p)
            elif 0.0 <= cz < 17.95:
                coach_prims.append(p)

    # Center each car cleanly at XZ=(0,0), minY=0
    def finalize_car(prims: list[dict[str, Any]], tag: str) -> tuple[dict[str, Any], bytes]:
        mn = [min(v[k] for p in prims for v in p["pos"]) for k in range(3)]
        mx = [max(v[k] for p in prims for v in p["pos"]) for k in range(3)]
        cx = (mn[0] + mx[0]) * 0.5
        cz = (mn[2] + mx[2]) * 0.5
        for p in prims:
            transform_prim(p, translate=(-cx, -mn[1], -cz))
        suffix = "_lod1_root" if is_lod1 else "_root"
        return repack_primitives_glb(gltf, bin_chunk, [{"name": "body_chassis", "translation": None, "prims": prims}], f"{tag}{suffix}")

    return finalize_car(loco_prims, "env_train_loco"), finalize_car(coach_prims, "env_train_coach")


def ground_static_glb(gltf: dict[str, Any], bin_chunk: bytes, asset_id: str, ground_y: bool = True) -> tuple[dict[str, Any], bytes]:
    offsets = compute_node_world_offsets(gltf)
    raw_by_node: list[tuple[str, list[dict[str, Any]]]] = []
    all_prims: list[dict[str, Any]] = []
    for ni, n in enumerate(gltf.get("nodes", [])):
        if "mesh" not in n:
            continue
        name = n.get("name", "body")
        ox, oy, oz = offsets[ni]
        mesh = gltf["meshes"][n["mesh"]]
        plist = []
        for pr in mesh.get("primitives", []):
            p = extract_prim_data(gltf, bin_chunk, pr)
            transform_prim(p, translate=(ox, oy, oz))
            plist.append(p)
            all_prims.append(p)
        raw_by_node.append((name, plist))
    mn = [min(v[k] for p in all_prims for v in p["pos"]) for k in range(3)]
    mx = [max(v[k] for p in all_prims for v in p["pos"]) for k in range(3)]
    cx = (mn[0] + mx[0]) * 0.5
    cz = (mn[2] + mx[2]) * 0.5
    ty = -mn[1] if ground_y else 0.0
    sx, sy, sz = compute_scale_for_target(asset_id, mn, mx)
    for p in all_prims:
        transform_prim(p, translate=(-cx, ty, -cz), scale=(sx, sy, sz))
    node_specs = [{"name": n, "translation": None, "prims": pl} for n, pl in raw_by_node]
    return repack_primitives_glb(gltf, bin_chunk, node_specs, f"{asset_id}_root")


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            blk = f.read(65536)
            if not blk:
                break
            h.update(blk)
    return h.hexdigest()


def main() -> None:
    with open(CUSTOM_MANIFEST_PATH, "r", encoding="utf-8") as f:
        custom_manifest = json.load(f)

    # 1. Fix base manifest GLBs PBR materials (only if needed)
    with open(BASE_MANIFEST_PATH, "r", encoding="utf-8") as f:
        base_manifest = json.load(f)
    for asset_id, entry in base_manifest["assets"].items():
        for key in ("url", "lod1Url", "lod2Url"):
            u = entry.get(key)
            if not u:
                continue
            p = os.path.join(ROOT, "public", u.lstrip("/"))
            if not os.path.exists(p):
                continue
            gltf, bchunk = parse_glb(p)
            pbr_changed = fix_pbr_materials(gltf, asset_id)
            bchunk, nrm_fixed = fix_zero_normals_in_glb(gltf, bchunk)
            if pbr_changed or nrm_fixed > 0:
                write_glb(p, gltf, bchunk)
        p0 = os.path.join(ROOT, "public", entry["url"].lstrip("/"))
        if os.path.exists(p0):
            entry["sha256"] = sha256_file(p0)
    with open(BASE_MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(base_manifest, f, indent=2)
        f.write("\n")

    # 1b. Sanitize variant character GLBs (zero normals & PBR roughness/blend)
    variants_dir = os.path.join(PUBLIC_MODELS, "variants")
    if os.path.isdir(variants_dir):
        for fname in sorted(os.listdir(variants_dir)):
            if not fname.endswith(".glb"):
                continue
            fpath = os.path.join(variants_dir, fname)
            gltf, bchunk = parse_glb(fpath)
            pbr_changed = fix_pbr_materials(gltf, fname)
            bchunk, nrm_fixed = fix_zero_normals_in_glb(gltf, bchunk)
            if pbr_changed or nrm_fixed > 0:
                write_glb(fpath, gltf, bchunk)

    # 2. Rebuild broad-gauge env_train_track LOD0 & LOD1
    for is_lod1, fname in ((False, "env_train_track_lod0.glb"), (True, "env_train_track_lod1.glb")):
        g, b = build_broad_gauge_track_glb(is_lod1)
        write_glb(os.path.join(CUSTOM_DIR, fname), g, b)

    # 3. Extract articulated env_train_loco & env_train_coach from env_electric_train
    for is_lod1 in (False, True):
        src_name = "env_electric_train_lod1.glb" if is_lod1 else "env_electric_train_lod0.glb"
        loco_pair, coach_pair = extract_train_cars(os.path.join(CUSTOM_DIR, src_name), is_lod1)
        suf = "lod1.glb" if is_lod1 else "lod0.glb"
        write_glb(os.path.join(CUSTOM_DIR, f"env_train_loco_{suf}"), *loco_pair)
        write_glb(os.path.join(CUSTOM_DIR, f"env_train_coach_{suf}"), *coach_pair)

    # Register new articulated train car entries in custom_manifest.json
    src_train_entry = custom_manifest["assets"]["env_electric_train"]
    for new_id, suf_label in (("env_train_loco", "loco"), ("env_train_coach", "coach")):
        custom_manifest["assets"][new_id] = {
            "id": new_id,
            "category": "railway",
            "sourceFile": src_train_entry["sourceFile"],
            "url": f"/models/custom/{new_id}_lod0.glb",
            "lod1Url": f"/models/custom/{new_id}_lod1.glb",
            "scale": UNITS_PER_METER,
            "trianglesLod0": 0,
            "trianglesLod1": 0,
            "dimensionsMeters": {"width": 0.0, "height": 0.0, "length": 0.0},
            "sha256": "",
            "available": True,
        }

    # 4. Process every asset in custom_manifest.json
    wheel_island_modes = {
        "veh_rusty_sedan": "4w",
        "veh_city_car_1": "4w",
        "veh_city_car_2": "4w",
        "veh_city_car_3": "4w",
        "veh_city_car_4": "4w",
        "veh_tuktuk": "3w",
        "veh_classic_motorbike": "2w",
        "veh_street_motorbike": "2w_none",
        "veh_nmax_scooter": "2w",
    }

    total_nrm_fixed = 0
    for asset_id, entry in sorted(custom_manifest["assets"].items()):
        p0 = os.path.join(ROOT, "public", entry["url"].lstrip("/"))
        p1 = os.path.join(ROOT, "public", entry["lod1Url"].lstrip("/")) if entry.get("lod1Url") else None

        for is_lod1, fpath in ((False, p0), (True, p1)):
            if not fpath or not os.path.exists(fpath):
                continue
            gltf, bchunk = parse_glb(fpath)
            pbr_changed = fix_pbr_materials(gltf, asset_id)
            bchunk, nrm_fixed = fix_zero_normals_in_glb(gltf, bchunk)
            total_nrm_fixed += nrm_fixed

            static_grounded_ids = {
                "env_hindu_temple",
                "env_old_residential",
                "env_road_tunnel",
                "env_mod_bridge_corner",
                "env_mod_bridge_junction",
                "env_mod_bridge_ramp",
                "env_mod_bridge_short",
                "env_mod_bridge_straight",
                "env_dao_train_station",
                "env_dao_gas_station",
                "env_dao_factory",
                "env_dao_garage",
                "env_dao_coffeeshop",
                "env_dao_shop",
                "env_dao_yellowshop",
                "env_dao_apothecary",
                "env_dao_bankless",
                "env_dao_abandoned",
                "env_dao_generator",
                "env_dao_m3tv",
                "env_dao_red",
                "env_dao_water_tower",
            }
            if asset_id == "veh_alfa_stradale":
                gltf, bchunk = fix_alfa_stradale(gltf, bchunk, is_lod1)
            elif asset_id == "veh_porsche_992":
                gltf, bchunk = fix_porsche_992(gltf, bchunk, is_lod1)
            elif asset_id in wheel_island_modes:
                gltf, bchunk = split_wheels_by_islands(gltf, bchunk, asset_id, wheel_island_modes[asset_id], is_lod1)
            elif asset_id in ("veh_police_cruiser", "veh_police_harley"):
                gltf, bchunk = rescale_and_ground_existing_rigged(gltf, bchunk, asset_id, is_lod1)
            elif asset_id == "env_train_track_yard":
                gltf, bchunk = polish_track_yard_glb(gltf, bchunk)
            elif asset_id == "env_bridge_arch":
                gltf, bchunk = ground_static_glb(gltf, bchunk, asset_id, ground_y=False)
            elif asset_id in TARGET_DIMS_METERS or asset_id in static_grounded_ids or asset_id.startswith("env_bld_"):
                gltf, bchunk = ground_static_glb(gltf, bchunk, asset_id, ground_y=True)
            elif pbr_changed or nrm_fixed > 0:
                pass
            bchunk, post_nrm_fixed = fix_zero_normals_in_glb(gltf, bchunk)
            total_nrm_fixed += post_nrm_fixed
            write_glb(fpath, gltf, bchunk)

        # Recompute accurate dimensions, triangles, and sha256
        g0, b0 = parse_glb(p0)
        mn, mx = compute_true_bounds(g0, b0)
        entry["scale"] = UNITS_PER_METER
        entry["trianglesLod0"] = count_triangles(g0)
        entry["dimensionsMeters"] = {
            "width": round(mx[0] - mn[0], 3),
            "height": round(mx[1] - mn[1], 3),
            "length": round(mx[2] - mn[2], 3),
        }
        entry["sha256"] = sha256_file(p0)
        if p1 and os.path.exists(p1):
            g1, _ = parse_glb(p1)
            entry["trianglesLod1"] = count_triangles(g1)

        if asset_id.startswith("veh_") or asset_id.startswith("env_train") or asset_id in ("env_dao_phonebox", "env_dao_bountyboard", "env_hindu_temple"):
            wnames = [n.get("name") for n in g0.get("nodes", []) if (n.get("name") or "").startswith("wheel_")]
            d = entry["dimensionsMeters"]
            print(f"{asset_id:24s} mnY={mn[1]:6.3f} W={d['width']:5.2f} H={d['height']:5.2f} L={d['length']:5.2f} wheels={wnames}")

    with open(CUSTOM_MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(custom_manifest, f, indent=2)
        f.write("\n")

    print(f"All GLBs & manifests updated successfully (repaired {total_nrm_fixed} degenerate normals).")


if __name__ == "__main__":
    main()
