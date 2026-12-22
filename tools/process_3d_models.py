#!/usr/bin/env python3
"""
tools/process_3d_models.py — Marina Nights (1987 Madras) Blender-Grade GLB Asset Compiler

Processes all source `.glb` models in `3d models/` (including multi-asset packs and future
models dropped into `3d models/`), performs Blender-equivalent geometry/material conditioning:
  - Baking & flattening complex Sketchfab/FBX node hierarchies & negative-scale mirror winding
  - Adaptive UV-preserving & normal-preserving vertex-cluster mesh decimation (LOD0 + LOD1)
  - Texture downscaling (Lanczos) + smart JPEG/PNG re-encoding (cuts ~480MB raw -> ~20MB!)
  - Metric normalization (1 unit = 1m, Y-up, +Z forward, ground-pivoted Y=0; +X forward for weapons)
  - Wheel extraction & local centering (wheel_FL/FR/RL/RR) for realistic spin & steering
  - Functional vehicle material/node tagging (glass_windshield, headlight_*, brakelight_*, siren_*)
  - Automatic 13-bone Marina Nights humanoid skinning for characters
  - Sub-model extraction for multi-model packs (buildings.glb, daotown_building_kit.glb,
    low-poly_cars.glb, low-poly_guns_pack.glb, modular_bridge__low_poly__game_ready..glb)
  - Emits `/public/models/custom/*.glb` and `/public/models/custom_manifest.json` with SHA-256s.

Usage:
  python tools/process_3d_models.py
"""

import hashlib
import io
import json
import math
import os
import re
import struct
import sys
import time
from typing import Any, Dict, List, Optional, Tuple

import numpy as np
from PIL import Image

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from geometry_repair import (
    compute_tangents,
    compute_weld_tolerance,
    count_boundary_and_nonmanifold_edges,
    dilate_texture_padding_rgba,
    qem_collapse_decimate,
    recalc_normals_outward,
    remove_degenerate_and_loose,
    repair_mesh_pipeline,
)

ROOT_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
SRC_DIR = os.path.join(ROOT_DIR, "3d models")
OUT_DIR = os.path.join(ROOT_DIR, "public", "models", "custom")
MANIFEST_PATH = os.path.join(ROOT_DIR, "public", "models", "custom_manifest.json")

# ---------------------------------------------------------------------------
# Low-level glTF 2.0 (.glb) Reader & Accessor Decoder
# ---------------------------------------------------------------------------

DTYPE_MAP = {
    5120: np.int8,
    5121: np.uint8,
    5122: np.int16,
    5123: np.uint16,
    5125: np.uint32,
    5126: np.float32,
}
NCOMP_MAP = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}


def read_glb(path: str) -> Tuple[dict, bytes]:
    with open(path, "rb") as f:
        data = f.read()
    if data[:40].startswith(b"version https://git-lfs.github.com/spec"):
        raise RuntimeError(
            f"Git LFS pointer detected in {path} ({len(data)} bytes). "
            "Run `git lfs pull` to fetch binary source assets, or optimize directly from public/models/custom/."
        )
    if len(data) < 12:
        raise ValueError(f"Truncated GLB file ({len(data)} bytes): {path}")
    magic, _version, _length = struct.unpack_from("<III", data, 0)
    if magic != 0x46546C67:
        raise ValueError(f"Invalid GLB header in {path}")
    offset = 12
    gltf = None
    bin_data = b""
    while offset < len(data):
        chunk_len, chunk_type = struct.unpack_from("<II", data, offset)
        chunk_bytes = data[offset + 8 : offset + 8 + chunk_len]
        if chunk_type == 0x4E4F534A:
            gltf = json.loads(chunk_bytes.decode("utf-8"))
        elif chunk_type == 0x004E4942:
            bin_data = chunk_bytes
        offset += 8 + chunk_len
    if gltf is None:
        raise ValueError(f"Missing JSON chunk in {path}")
    return gltf, bin_data


def read_accessor(gltf: dict, bin_data: bytes, acc_idx: int) -> np.ndarray:
    acc = gltf["accessors"][acc_idx]
    count = acc["count"]
    nc = NCOMP_MAP[acc["type"]]
    ctype = acc["componentType"]
    dt = np.dtype(DTYPE_MAP[ctype])

    if "bufferView" not in acc:
        out = np.zeros((count, nc), dtype=np.float32)
    else:
        bv = gltf["bufferViews"][acc["bufferView"]]
        off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
        stride = bv.get("byteStride", 0)
        elem_bytes = dt.itemsize * nc
        if stride == 0 or stride == elem_bytes:
            out = np.frombuffer(bin_data, dtype=dt, count=count * nc, offset=off).reshape((count, nc)).copy()
        else:
            out = np.empty((count, nc), dtype=dt)
            for i in range(count):
                out[i] = np.frombuffer(bin_data, dtype=dt, count=nc, offset=off + i * stride)

    if acc.get("normalized", False):
        if ctype == 5121:
            out = out.astype(np.float32) / 255.0
        elif ctype == 5123:
            out = out.astype(np.float32) / 65535.0
        elif ctype == 5120:
            out = np.maximum(out.astype(np.float32) / 127.0, -1.0)
        elif ctype == 5122:
            out = np.maximum(out.astype(np.float32) / 32767.0, -1.0)
    return out


def node_local_mat(node: dict) -> np.ndarray:
    if "matrix" in node:
        return np.array(node["matrix"], dtype=np.float64).reshape((4, 4)).T
    t = node.get("translation", [0.0, 0.0, 0.0])
    q = node.get("rotation", [0.0, 0.0, 0.0, 1.0])
    s = node.get("scale", [1.0, 1.0, 1.0])
    x, y, z, w = q
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz = x * y, x * z, y * z
    wx, wy, wz = w * x, w * y, w * z
    r = np.array(
        [
            [1 - 2 * (yy + zz), 2 * (xy - wz), 2 * (xz + wy), t[0]],
            [2 * (xy + wz), 1 - 2 * (xx + zz), 2 * (yz - wx), t[1]],
            [2 * (xz - wy), 2 * (yz + wx), 1 - 2 * (xx + yy), t[2]],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )
    sc = np.diag([s[0], s[1], s[2], 1.0])
    return r @ sc


def rot_y_mat(angle_rad: float) -> np.ndarray:
    c = math.cos(angle_rad)
    s = math.sin(angle_rad)
    return np.array(
        [[c, 0.0, s, 0.0], [0.0, 1.0, 0.0, 0.0], [-s, 0.0, c, 0.0], [0.0, 0.0, 0.0, 1.0]],
        dtype=np.float64,
    )


def rot_x_mat(angle_rad: float) -> np.ndarray:
    c = math.cos(angle_rad)
    s = math.sin(angle_rad)
    return np.array(
        [[1.0, 0.0, 0.0, 0.0], [0.0, c, -s, 0.0], [0.0, s, c, 0.0], [0.0, 0.0, 0.0, 1.0]],
        dtype=np.float64,
    )


def rot_z_mat(angle_rad: float) -> np.ndarray:
    c = math.cos(angle_rad)
    s = math.sin(angle_rad)
    return np.array(
        [[c, -s, 0.0, 0.0], [s, c, 0.0, 0.0], [0.0, 0.0, 1.0, 0.0], [0.0, 0.0, 0.0, 1.0]],
        dtype=np.float64,
    )


# ---------------------------------------------------------------------------
# Intermediate Extracted Primitive Structure
# ---------------------------------------------------------------------------

class PrimData:
    __slots__ = ("node_name", "pos", "norm", "uv", "idx", "mat_idx", "joints", "weights", "tangent")

    def __init__(
        self,
        node_name: str,
        pos: np.ndarray,
        norm: np.ndarray,
        uv: Optional[np.ndarray],
        idx: np.ndarray,
        mat_idx: int,
        joints: Optional[np.ndarray] = None,
        weights: Optional[np.ndarray] = None,
        tangent: Optional[np.ndarray] = None,
    ):
        self.node_name = node_name
        self.pos = pos.astype(np.float32)
        self.norm = norm.astype(np.float32)
        self.uv = uv.astype(np.float32) if uv is not None else None
        self.idx = idx.astype(np.uint32).reshape(-1)
        self.mat_idx = mat_idx
        self.joints = joints
        self.weights = weights
        self.tangent = tangent.astype(np.float32) if tangent is not None else None

    @property
    def tri_count(self) -> int:
        return len(self.idx) // 3


def merge_prims_by_material(prims: List[PrimData], label_prefix: str = "merged") -> List[PrimData]:
    """
    Fuses primitives that share the same material index into a single mesh BEFORE welding &
    decimation — critical for Tripo3D/Sketchfab exports split into 65,532-vertex uint16 chunks
    (such as `hindu_temple.glb`), so seam cuts heal cleanly instead of tearing apart!
    """
    by_mat: Dict[int, List[PrimData]] = {}
    for p in prims:
        if p.tri_count == 0 or len(p.pos) == 0:
            continue
        by_mat.setdefault(p.mat_idx, []).append(p)
    merged: List[PrimData] = []
    for mat_idx, group in by_mat.items():
        if len(group) == 1:
            merged.append(group[0])
            continue
        all_pos, all_nrm, all_idx = [], [], []
        has_uv = all(p.uv is not None for p in group)
        all_uv = [] if has_uv else None
        base_v = 0
        for p in group:
            all_pos.append(p.pos)
            all_nrm.append(p.norm)
            if has_uv and all_uv is not None and p.uv is not None:
                all_uv.append(p.uv)
            all_idx.append(p.idx.astype(np.uint32) + base_v)
            base_v += len(p.pos)
        merged.append(
            PrimData(
                f"{label_prefix}_mat{mat_idx}",
                np.vstack(all_pos),
                np.vstack(all_nrm),
                np.vstack(all_uv) if all_uv is not None else None,
                np.concatenate(all_idx),
                mat_idx,
            )
        )
    return merged


def repair_prims_pipeline(
    prims: List[PrimData],
    *,
    merge_same_mat: bool = False,
    preserve_uv_seams: bool = True,
    fill_holes: bool = True,
    orient_components: bool = True,
    weld_tol_override: Optional[float] = None,
) -> Tuple[List[PrimData], Dict[str, Any]]:
    """
    Executes mandatory Steps 2 -> 3 -> 4 -> 5 in exact order BEFORE any Decimate:
      weld -> drop loose/degenerate/zero-area -> drop duplicate shells ->
      fill small holes -> recalculate normals outward (positive volume check).
    """
    if merge_same_mat:
        prims = merge_prims_by_material(prims)
    out: List[PrimData] = []
    agg = {
        "origTris": 0,
        "repairedTris": 0,
        "weldedVerts": 0,
        "degenRemoved": 0,
        "dupRemoved": 0,
        "holesFilled": 0,
        "boundaryEdges": 0,
        "nonManifoldEdges": 0,
        "signedVolume": 0.0,
    }
    for p in prims:
        if p.tri_count == 0 or len(p.pos) == 0:
            continue
        pos, norm, uv, idx, st = repair_mesh_pipeline(
            p.pos,
            p.norm,
            p.uv,
            p.idx,
            weld_tol=weld_tol_override,
            preserve_uv_seams=preserve_uv_seams,
            fill_holes=fill_holes,
            orient_components=orient_components,
        )
        for k in agg:
            agg[k] += st[k]
        if len(idx) >= 3 and len(pos) > 0:
            out.append(PrimData(p.node_name, pos, norm, uv, idx, p.mat_idx, p.joints, p.weights))
    agg["isClosed"] = bool(agg["boundaryEdges"] == 0 and agg["repairedTris"] >= 4)
    return out, agg


def compute_flat_normals(pos: np.ndarray, idx: np.ndarray) -> np.ndarray:
    tris = idx.reshape(-1, 3)
    v0 = pos[tris[:, 0]]
    v1 = pos[tris[:, 1]]
    v2 = pos[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    out = np.zeros_like(pos, dtype=np.float32)
    np.add.at(out, tris[:, 0], fn)
    np.add.at(out, tris[:, 1], fn)
    np.add.at(out, tris[:, 2], fn)
    lens = np.linalg.norm(out, axis=1, keepdims=True)
    lens[lens < 1e-8] = 1.0
    return (out / lens).astype(np.float32)


def extract_primitives_from_subtree(
    gltf: dict,
    bin_data: bytes,
    root_node_indices: Optional[List[int]] = None,
    exclude_patterns: Tuple[str, ...] = (),
) -> List[PrimData]:
    nodes = gltf.get("nodes", [])
    meshes = gltf.get("meshes", [])
    if root_node_indices is None:
        scene_idx = gltf.get("scene", 0)
        root_node_indices = gltf.get("scenes", [{}])[scene_idx].get("nodes", [])

    # Build parent lookup so subtree extraction preserves ancestor transforms
    parent_of = {}
    for i, n in enumerate(nodes):
        for ch in n.get("children", []):
            parent_of[ch] = i

    def world_parent_mat(idx: int) -> np.ndarray:
        chain = []
        cur = parent_of.get(idx)
        while cur is not None:
            chain.append(cur)
            cur = parent_of.get(cur)
        m = np.eye(4, dtype=np.float64)
        for ci in reversed(chain):
            m = m @ node_local_mat(nodes[ci])
        return m

    prims: List[PrimData] = []

    def walk(idx: int, pmat: np.ndarray, path_name: str):
        n = nodes[idx]
        nm = n.get("name", f"node_{idx}")
        full_nm = f"{path_name}/{nm}" if path_name else nm
        low = full_nm.lower()
        for pat in exclude_patterns:
            if pat in low:
                return
        wm = pmat @ node_local_mat(n)
        if "mesh" in n:
            m = meshes[n["mesh"]]
            m3 = wm[:3, :3]
            det = float(np.linalg.det(m3))
            flip_winding = det < 0.0
            try:
                norm_mat = np.linalg.inv(m3).T
            except np.linalg.LinAlgError:
                norm_mat = np.eye(3)

            for pr in m.get("primitives", []):
                mode = pr.get("mode", 4)
                if mode != 4:
                    continue
                attrs = pr.get("attributes", {})
                if "POSITION" not in attrs:
                    continue
                raw_pos = read_accessor(gltf, bin_data, attrs["POSITION"]).astype(np.float64)
                if len(raw_pos) == 0:
                    continue
                ones = np.ones((len(raw_pos), 1), dtype=np.float64)
                w_pos = (wm @ np.hstack([raw_pos, ones]).T).T[:, :3].astype(np.float32)

                if "INDEX" in attrs:
                    pass
                if "indices" in pr:
                    idx_arr = read_accessor(gltf, bin_data, pr["indices"]).reshape(-1).astype(np.uint32)
                else:
                    idx_arr = np.arange(len(w_pos), dtype=np.uint32)

                n_tris = len(idx_arr) // 3
                if n_tris == 0:
                    continue
                idx_arr = idx_arr[: n_tris * 3]
                if flip_winding:
                    tris = idx_arr.reshape(-1, 3)
                    idx_arr = tris[:, [0, 2, 1]].reshape(-1)

                if "NORMAL" in attrs:
                    raw_n = read_accessor(gltf, bin_data, attrs["NORMAL"]).astype(np.float64)
                    wn = (norm_mat @ raw_n.T).T
                    lens = np.linalg.norm(wn, axis=1, keepdims=True)
                    lens[lens < 1e-8] = 1.0
                    w_norm = (wn / lens).astype(np.float32)
                else:
                    w_norm = compute_flat_normals(w_pos, idx_arr)

                uv_arr = None
                if "TEXCOORD_0" in attrs:
                    uv_arr = read_accessor(gltf, bin_data, attrs["TEXCOORD_0"]).astype(np.float32)
                    if uv_arr.shape[1] != 2:
                        uv_arr = uv_arr[:, :2]

                mat_idx = pr.get("material", 0)
                prims.append(PrimData(nm, w_pos, w_norm, uv_arr, idx_arr, mat_idx))

        for ch in n.get("children", []):
            walk(ch, wm, full_nm)

    for r in root_node_indices:
        walk(r, world_parent_mat(r), "")

    return prims


# ---------------------------------------------------------------------------
# Fast UV-Preserving Vertex-Cluster Mesh Decimator
# ---------------------------------------------------------------------------

def cluster_decimate_prim(p: PrimData, cell_size: float, uv_quant: float = 16.0) -> PrimData:
    if cell_size <= 0 or p.tri_count <= 16:
        return p

    pos = p.pos
    norm = p.norm
    uv = p.uv
    tris = p.idx.reshape(-1, 3)

    inv = 1.0 / cell_size
    q_pos = np.round(pos * inv).astype(np.int64)
    # Offset to positive ints for fast packed 64-bit / structured hashing
    q_min = q_pos.min(axis=0)
    q_off = q_pos - q_min

    if uv is not None and uv_quant > 0:
        q_uv = np.round(np.clip(uv, -4.0, 4.0) * uv_quant).astype(np.int64)
        q_uv_off = q_uv - q_uv.min(axis=0)
        keys = np.column_stack([q_off, q_uv_off])
    else:
        keys = q_off

    # Structured array view for ultra-fast unique clustering in numpy
    dtype_view = np.dtype((np.void, keys.dtype.itemsize * keys.shape[1]))
    keys_contig = np.ascontiguousarray(keys).view(dtype_view).ravel()
    _, first_idx, inverse = np.unique(keys_contig, return_index=True, return_inverse=True)

    new_v_count = len(first_idx)
    new_pos = np.zeros((new_v_count, 3), dtype=np.float64)
    new_norm = np.zeros((new_v_count, 3), dtype=np.float64)
    counts = np.bincount(inverse, minlength=new_v_count).astype(np.float64)[:, None]

    np.add.at(new_pos, inverse, pos)
    np.add.at(new_norm, inverse, norm)
    new_pos = (new_pos / counts).astype(np.float32)
    lens = np.linalg.norm(new_norm, axis=1, keepdims=True)
    lens[lens < 1e-8] = 1.0
    new_norm = (new_norm / lens).astype(np.float32)

    new_uv = uv[first_idx].copy() if uv is not None else None

    new_tris = inverse[tris]
    valid = (new_tris[:, 0] != new_tris[:, 1]) & (new_tris[:, 1] != new_tris[:, 2]) & (new_tris[:, 0] != new_tris[:, 2])
    new_tris = new_tris[valid]
    if len(new_tris) == 0:
        return p

    return PrimData(
        p.node_name,
        new_pos,
        new_norm,
        new_uv,
        new_tris.reshape(-1).astype(np.uint32),
        p.mat_idx,
    )


def decimate_prims_to_budget(
    prims: List[PrimData],
    max_tris: int,
    *,
    min_ratio: float = 0.25,
    sharp_deg: float = 35.0,
    protect_fn=None,
    protect_weight: float = 12.0,
    prim_weight_fn=None,
    skip_repair: bool = False,
) -> List[PrimData]:
    """
    Runs mandatory pre-decimation repair (Steps 2-5) if not already executed, then applies
    UV-seam & sharp-edge preserving QEM COLLAPSE decimation with strict `min_ratio` floor
    and optional per-vertex / per-primitive protection groups.
    """
    if not skip_repair:
        prims, _ = repair_prims_pipeline(prims, fill_holes=True, orient_components=True)

    total = sum(p.tri_count for p in prims)
    floor_total = max(16, int(math.ceil(total * max(0.01, min_ratio))))
    goal_total = max(floor_total, int(max_tris))
    if max_tris <= 0 or total <= goal_total:
        return prims

    # Compute per-primitive priority so protected exterior/wing meshes keep far more triangles
    prim_weights = [
        float(prim_weight_fn(p)) if prim_weight_fn is not None else 1.0
        for p in prims
    ]
    weighted_sum = sum(p.tri_count * w for p, w in zip(prims, prim_weights)) or 1.0

    out: List[PrimData] = []
    for p, pw in zip(prims, prim_weights):
        if p.tri_count <= 24:
            out.append(p)
            continue
        if pw >= 10.0:
            # Fully protected exterior/thin-feature primitive: never aggressively collapse
            p_budget = max(int(math.ceil(p.tri_count * max(min_ratio, 0.55))), int(goal_total * (p.tri_count * pw) / weighted_sum))
        else:
            p_budget = max(24, int(goal_total * (p.tri_count * pw) / weighted_sum))
        p_min_ratio = max(min_ratio, 0.55) if pw >= 10.0 else min_ratio
        pos, norm, uv, idx = qem_collapse_decimate(
            p.pos,
            p.norm,
            p.uv,
            p.idx,
            target_tris=min(p.tri_count, p_budget),
            min_ratio=p_min_ratio,
            sharp_deg=sharp_deg,
            extra_mask_fn=protect_fn,
            extra_weight=protect_weight,
        )
        # Step 7: Post-decimation cleanup & outward normal recalculation
        pos, norm, uv, idx, _ = remove_degenerate_and_loose(pos, norm, uv, idx)
        idx, smooth_n, _ = recalc_normals_outward(pos, idx, keep_existing_norm=norm, orient_components=True)
        out.append(PrimData(p.node_name, pos, smooth_n, uv, idx, p.mat_idx))
    return out


# ---------------------------------------------------------------------------
# Texture Downscaling & Smart Compression (4K -> 512px/256px JPEG/PNG)
# ---------------------------------------------------------------------------

def optimize_images_and_materials(
    src_gltf: dict, src_bin: bytes, max_tex_size: int, jpeg_quality: int = 82
) -> Tuple[List[dict], List[dict], List[dict], List[dict], List[bytes]]:
    src_mats = src_gltf.get("materials", [])
    src_texs = src_gltf.get("textures", [])
    src_imgs = src_gltf.get("images", [])

    # Identify which image indices are used as non-color maps (normal / metallicRoughness / occlusion)
    non_color_imgs = set()
    alpha_mats = set()
    for m_idx, m in enumerate(src_mats):
        if m.get("alphaMode") in ("BLEND", "MASK"):
            alpha_mats.add(m_idx)
        for key in ("normalTexture", "occlusionTexture"):
            t_info = m.get(key)
            if t_info and "index" in t_info:
                t_idx = t_info["index"]
                if t_idx < len(src_texs) and "source" in src_texs[t_idx]:
                    non_color_imgs.add(src_texs[t_idx]["source"])
        mr_t = m.get("pbrMetallicRoughness", {}).get("metallicRoughnessTexture")
        if mr_t and "index" in mr_t:
            t_idx = mr_t["index"]
            if t_idx < len(src_texs) and "source" in src_texs[t_idx]:
                non_color_imgs.add(src_texs[t_idx]["source"])

    out_imgs_meta: List[dict] = []
    out_img_bytes: List[bytes] = []
    img_hash_to_idx: Dict[str, int] = {}
    old_img_to_new: Dict[int, int] = {}

    for i, img in enumerate(src_imgs):
        raw = None
        if "bufferView" in img:
            bv = src_gltf["bufferViews"][img["bufferView"]]
            off = bv.get("byteOffset", 0)
            raw = src_bin[off : off + bv["byteLength"]]
        if not raw:
            continue

        try:
            im = Image.open(io.BytesIO(raw))
            im.load()
            w, h = im.size
            # Cap texture dimension
            cap = max_tex_size
            if i in non_color_imgs:
                cap = min(cap, 256)
            if w > cap or h > cap:
                scale = cap / max(w, h)
                nw = max(4, int(round(w * scale)))
                nh = max(4, int(round(h * scale)))
                im = im.resize((nw, nh), Image.Resampling.LANCZOS)

            has_real_alpha = False
            if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
                rgba = im.convert("RGBA")
                arr = np.asarray(rgba)
                alpha = arr[:, :, 3]
                if int(alpha.min()) < 248:
                    has_real_alpha = True
                    # Step 9: 16 px UV gutter dilation prevents dark mipmap seam bleeding
                    padded = dilate_texture_padding_rgba(arr, pad_px=16)
                    im = Image.fromarray(padded, mode="RGBA")
                else:
                    im = rgba.convert("RGB")
            elif im.mode != "RGB":
                im = im.convert("RGB")

            # Step 9: Lossless PNG encoding (no lossy JPEG compression!)
            buf = io.BytesIO()
            im.save(buf, format="PNG", optimize=True)
            mime = "image/png"
            opt_bytes = buf.getvalue()
        except Exception:
            opt_bytes = raw
            mime = img.get("mimeType", "image/png")

        h_digest = hashlib.md5(opt_bytes).hexdigest()
        if h_digest in img_hash_to_idx:
            old_img_to_new[i] = img_hash_to_idx[h_digest]
        else:
            new_i = len(out_img_bytes)
            img_hash_to_idx[h_digest] = new_i
            old_img_to_new[i] = new_i
            out_img_bytes.append(opt_bytes)
            out_imgs_meta.append({"mimeType": mime, "name": img.get("name", f"tex_{new_i}")})

    out_texs: List[dict] = []
    old_tex_to_new: Dict[int, int] = {}
    for ti, t in enumerate(src_texs):
        src_i = t.get("source")
        if src_i is not None and src_i in old_img_to_new:
            old_tex_to_new[ti] = len(out_texs)
            out_texs.append({"sampler": 0, "source": old_img_to_new[src_i]})

    out_samplers = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}] if out_texs else []

    out_mats: List[dict] = []
    for m in src_mats:
        nm = json.loads(json.dumps(m))
        pbr = nm.get("pbrMetallicRoughness", {})
        for k in ("baseColorTexture", "metallicRoughnessTexture"):
            if k in pbr and "index" in pbr[k]:
                old_ti = pbr[k]["index"]
                if old_ti in old_tex_to_new:
                    pbr[k]["index"] = old_tex_to_new[old_ti]
                else:
                    del pbr[k]
        for k in ("normalTexture", "occlusionTexture", "emissiveTexture"):
            if k in nm and "index" in nm[k]:
                old_ti = nm[k]["index"]
                if old_ti in old_tex_to_new:
                    nm[k]["index"] = old_tex_to_new[old_ti]
                else:
                    del nm[k]
        if "extensions" in nm:
            # Preserve KHR_materials_transmission so Three.js loads physical glass properly
            kept_ext = {
                k: v for k, v in nm["extensions"].items()
                if k == "KHR_materials_transmission"
            }
            if kept_ext:
                nm["extensions"] = kept_ext
            else:
                del nm["extensions"]
        # Fix 6: Enforce clean doubleSided & alphaMode rules (marinaGlass / MASK / OPAQUE)
        m_name_low = str(nm.get("name", "")).lower()
        is_glass_mat = any(tok in m_name_low for tok in ("glass", "window", "windshield", "windscreen"))
        is_mask_mat = any(tok in m_name_low for tok in ("decal", "logo", "banner", "grille", "grill", "leaf", "foliage", "palm"))
        if is_glass_mat:
            nm["alphaMode"] = "BLEND"
            nm["doubleSided"] = True
            nm.setdefault("extras", {})["marinaGlass"] = True
        elif is_mask_mat:
            nm["alphaMode"] = "MASK"
            nm["alphaCutoff"] = 0.5
            nm["doubleSided"] = True
        else:
            nm["alphaMode"] = "OPAQUE"
            nm["doubleSided"] = False
            nm.pop("alphaCutoff", None)
        out_mats.append(nm)

    if not out_mats:
        out_mats.append(
            {
                "name": "default_pbr",
                "pbrMetallicRoughness": {"baseColorFactor": [0.75, 0.75, 0.75, 1.0], "metallicFactor": 0.1, "roughnessFactor": 0.65},
            }
        )

    return out_mats, out_texs, out_samplers, out_imgs_meta, out_img_bytes


# ---------------------------------------------------------------------------
# Binary glTF 2.0 (.glb) Writer (Multi-Node + Optional Skinned Humanoid)
# ---------------------------------------------------------------------------

def write_glb_from_nodes(
    out_path: str,
    root_name: str,
    node_specs: List[dict],
    mats: List[dict],
    texs: List[dict],
    samplers: List[dict],
    imgs_meta: List[dict],
    img_bytes: List[bytes],
    skin_def: Optional[dict] = None,
) -> Tuple[int, int]:
    """
    `node_specs`: list of {"name": str, "translation": [x,y,z] (opt), "prims": [PrimData, ...]}
    Prims can share material indices; unused materials/images are kept cleanly.
    """
    chunks: List[bytes] = []
    buffer_views: List[dict] = []
    accessors: List[dict] = []
    meshes: List[dict] = []
    nodes: List[dict] = [{"name": f"{root_name}_root", "children": []}]
    byte_offset = 0
    total_tris = 0

    def append_chunk(buf: bytes, target: Optional[int] = None) -> int:
        nonlocal byte_offset
        pad = (4 - (byte_offset % 4)) % 4
        if pad:
            chunks.append(b"\x00" * pad)
            byte_offset += pad
        bv_idx = len(buffer_views)
        bv: Dict[str, Any] = {"buffer": 0, "byteOffset": byte_offset, "byteLength": len(buf)}
        if target is not None:
            bv["target"] = target
        buffer_views.append(bv)
        chunks.append(buf)
        byte_offset += len(buf)
        return bv_idx

    # Prune unused materials, textures, and images so pack extractions stay ultra-tiny!
    used_mat_old = sorted({
        (p.mat_idx if 0 <= p.mat_idx < len(mats) else 0)
        for ns in node_specs
        for p in ns["prims"]
        if p.tri_count > 0 and len(p.pos) > 0
    })
    if not used_mat_old:
        used_mat_old = [0]
    old_to_new_mat = {old_i: new_i for new_i, old_i in enumerate(used_mat_old)}
    pruned_mats = [json.loads(json.dumps(mats[old_i])) for old_i in used_mat_old]

    used_tex_old: List[int] = []
    tex_old_to_new: Dict[int, int] = {}
    for nm in pruned_mats:
        pbr = nm.get("pbrMetallicRoughness", {})
        for k in ("baseColorTexture", "metallicRoughnessTexture"):
            if k in pbr and "index" in pbr[k]:
                oti = pbr[k]["index"]
                if oti not in tex_old_to_new and 0 <= oti < len(texs):
                    tex_old_to_new[oti] = len(used_tex_old)
                    used_tex_old.append(oti)
                if oti in tex_old_to_new:
                    pbr[k]["index"] = tex_old_to_new[oti]
        for k in ("normalTexture", "occlusionTexture", "emissiveTexture"):
            if k in nm and "index" in nm[k]:
                oti = nm[k]["index"]
                if oti not in tex_old_to_new and 0 <= oti < len(texs):
                    tex_old_to_new[oti] = len(used_tex_old)
                    used_tex_old.append(oti)
                if oti in tex_old_to_new:
                    nm[k]["index"] = tex_old_to_new[oti]

    used_img_old: List[int] = []
    img_old_to_new: Dict[int, int] = {}
    pruned_texs: List[dict] = []
    for oti in used_tex_old:
        t = dict(texs[oti])
        oii = t.get("source")
        if oii is not None and 0 <= oii < len(img_bytes):
            if oii not in img_old_to_new:
                img_old_to_new[oii] = len(used_img_old)
                used_img_old.append(oii)
            t["source"] = img_old_to_new[oii]
        pruned_texs.append(t)

    pruned_imgs_meta = [imgs_meta[i] for i in used_img_old]
    pruned_img_bytes = [img_bytes[i] for i in used_img_old]
    mats = pruned_mats
    texs = pruned_texs
    imgs_meta = pruned_imgs_meta
    img_bytes = pruned_img_bytes

    # Pack images first
    packed_images: List[dict] = []
    for im_meta, im_b in zip(imgs_meta, img_bytes):
        bv_img = append_chunk(im_b, None)
        packed_images.append({"bufferView": bv_img, "mimeType": im_meta["mimeType"], "name": im_meta.get("name", "img")})

    # Optional skeleton nodes + IBM
    skins_json = None
    if skin_def is not None:
        skel_bones = skin_def["bones"]
        ibm_arr = skin_def["ibm"]
        bv_ibm = append_chunk(ibm_arr.astype(np.float32).tobytes(), None)
        acc_ibm = len(accessors)
        accessors.append({"bufferView": bv_ibm, "componentType": 5126, "count": len(skel_bones), "type": "MAT4"})
        # Bone nodes will start at index 1 + len(node_specs)
        bone_base = 1 + len(node_specs)
        skins_json = [
            {
                "name": f"{root_name}_skeleton",
                "inverseBindMatrices": acc_ibm,
                "skeleton": bone_base,
                "joints": [bone_base + i for i in range(len(skel_bones))],
            }
        ]

    for spec in node_specs:
        prims: List[PrimData] = spec["prims"]
        if not prims:
            continue
        gltf_prims = []
        for p in prims:
            if p.tri_count == 0 or len(p.pos) == 0:
                continue
            v_count = len(p.pos)
            mn = p.pos.min(axis=0).tolist()
            mx = p.pos.max(axis=0).tolist()

            bv_pos = append_chunk(p.pos.astype(np.float32).tobytes(), 34962)
            bv_norm = append_chunk(p.norm.astype(np.float32).tobytes(), 34962)
            acc_pos = len(accessors)
            accessors.append({"bufferView": bv_pos, "componentType": 5126, "count": v_count, "type": "VEC3", "min": mn, "max": mx})
            acc_norm = len(accessors)
            accessors.append({"bufferView": bv_norm, "componentType": 5126, "count": v_count, "type": "VEC3"})

            attrs: Dict[str, int] = {"POSITION": acc_pos, "NORMAL": acc_norm}

            if p.uv is not None:
                bv_uv = append_chunk(p.uv.astype(np.float32).tobytes(), 34962)
                acc_uv = len(accessors)
                accessors.append({"bufferView": bv_uv, "componentType": 5126, "count": v_count, "type": "VEC2"})
                attrs["TEXCOORD_0"] = acc_uv

            # Step 9: Always export orthogonalized VEC4 TANGENT vectors (+Y up, normals, UVs, tangents)
            tan_arr = p.tangent if (p.tangent is not None and len(p.tangent) == v_count) else compute_tangents(p.pos, p.norm, p.uv, p.idx)
            bv_tan = append_chunk(tan_arr.astype(np.float32).tobytes(), 34962)
            acc_tan = len(accessors)
            accessors.append({"bufferView": bv_tan, "componentType": 5126, "count": v_count, "type": "VEC4"})
            attrs["TANGENT"] = acc_tan

            if p.joints is not None and p.weights is not None:
                bv_j = append_chunk(p.joints.astype(np.uint16).tobytes(), 34962)
                bv_w = append_chunk(p.weights.astype(np.float32).tobytes(), 34962)
                acc_j = len(accessors)
                accessors.append({"bufferView": bv_j, "componentType": 5123, "count": v_count, "type": "VEC4"})
                acc_w = len(accessors)
                accessors.append({"bufferView": bv_w, "componentType": 5126, "count": v_count, "type": "VEC4"})
                attrs["JOINTS_0"] = acc_j
                attrs["WEIGHTS_0"] = acc_w

            if v_count <= 65535:
                idx_bytes = p.idx.astype(np.uint16).tobytes()
                idx_ctype = 5123
            else:
                idx_bytes = p.idx.astype(np.uint32).tobytes()
                idx_ctype = 5125
            bv_idx = append_chunk(idx_bytes, 34963)
            acc_idx = len(accessors)
            accessors.append({"bufferView": bv_idx, "componentType": idx_ctype, "count": len(p.idx), "type": "SCALAR"})

            raw_mat_i = p.mat_idx if p.mat_idx in old_to_new_mat else used_mat_old[0]
            mat_i = old_to_new_mat[raw_mat_i]
            gltf_prims.append({"attributes": attrs, "indices": acc_idx, "material": mat_i, "mode": 4})
            total_tris += p.tri_count

        if not gltf_prims:
            continue
        mesh_idx = len(meshes)
        meshes.append({"name": f"{spec['name']}_mesh", "primitives": gltf_prims})
        node_idx = len(nodes)
        node_json: Dict[str, Any] = {"name": spec["name"], "mesh": mesh_idx}
        if skin_def is not None and spec.get("skinned", False):
            node_json["skin"] = 0
        if "translation" in spec:
            node_json["translation"] = [float(x) for x in spec["translation"]]
        nodes.append(node_json)
        nodes[0]["children"].append(node_idx)

    if skin_def is not None:
        bone_base = len(nodes)
        skel_bones = skin_def["bones"]
        for bi, bdef in enumerate(skel_bones):
            ch_indices = [bone_base + ci for ci, cd in enumerate(skel_bones) if cd["parent"] == bi]
            bnode: Dict[str, Any] = {"name": bdef["name"], "translation": bdef["t"]}
            if ch_indices:
                bnode["children"] = ch_indices
            nodes.append(bnode)
        nodes[0]["children"].append(bone_base)
        # Ensure skin joint indices match bone_base
        skins_json[0]["skeleton"] = bone_base
        skins_json[0]["joints"] = [bone_base + i for i in range(len(skel_bones))]

    pad_end = (4 - (byte_offset % 4)) % 4
    if pad_end:
        chunks.append(b"\x00" * pad_end)
        byte_offset += pad_end
    bin_buf = b"".join(chunks)

    gltf_out: Dict[str, Any] = {
        "asset": {"version": "2.0", "generator": "Marina Nights Asset Compiler"},
        "scene": 0,
        "scenes": [{"name": root_name, "nodes": [0]}],
        "nodes": nodes,
        "meshes": meshes,
        "materials": mats,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }
    if skins_json:
        gltf_out["skins"] = skins_json
    if texs:
        gltf_out["textures"] = texs
        gltf_out["samplers"] = samplers
        gltf_out["images"] = packed_images
    if any("KHR_materials_transmission" in (m.get("extensions") or {}) for m in mats):
        gltf_out["extensionsUsed"] = ["KHR_materials_transmission"]

    json_bytes = json.dumps(gltf_out, separators=(",", ":")).encode("utf-8")
    j_pad = (4 - (len(json_bytes) % 4)) % 4
    if j_pad:
        json_bytes += b" " * j_pad

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    header = struct.pack("<III", 0x46546C67, 2, total_len)
    j_hdr = struct.pack("<II", len(json_bytes), 0x4E4F534A)
    b_hdr = struct.pack("<II", len(bin_buf), 0x004E4942)
    glb_bytes = header + j_hdr + json_bytes + b_hdr + bin_buf

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "wb") as f:
        f.write(glb_bytes)
    return len(glb_bytes), total_tris


# ---------------------------------------------------------------------------
# Geometry Transform Helpers
# ---------------------------------------------------------------------------

def apply_matrix_to_prims(prims: List[PrimData], mat: np.ndarray) -> None:
    m3 = mat[:3, :3]
    try:
        nm = np.linalg.inv(m3).T
    except np.linalg.LinAlgError:
        nm = np.eye(3)
    for p in prims:
        ones = np.ones((len(p.pos), 1), dtype=np.float64)
        p.pos = (mat @ np.hstack([p.pos.astype(np.float64), ones]).T).T[:, :3].astype(np.float32)
        wn = (nm @ p.norm.astype(np.float64).T).T
        lens = np.linalg.norm(wn, axis=1, keepdims=True)
        lens[lens < 1e-8] = 1.0
        p.norm = (wn / lens).astype(np.float32)


def prims_bounds(prims: List[PrimData]) -> Tuple[np.ndarray, np.ndarray]:
    mn = np.min([p.pos.min(axis=0) for p in prims], axis=0)
    mx = np.max([p.pos.max(axis=0) for p in prims], axis=0)
    return mn, mx


def normalize_prims(
    prims: List[PrimData],
    rot_mat: Optional[np.ndarray] = None,
    target_size: Optional[Tuple[int, float]] = None,  # (axis 0/1/2, target_meters)
    ground_y: bool = True,
    center_xz: bool = True,
    align_y_zero_at_min: bool = True,
) -> Tuple[np.ndarray, np.ndarray]:
    if rot_mat is not None:
        apply_matrix_to_prims(prims, rot_mat)

    mn, mx = prims_bounds(prims)
    dims = mx - mn
    scale = 1.0
    if target_size is not None:
        axis, tgt = target_size
        cur = max(1e-6, float(dims[axis]))
        scale = tgt / cur

    cx = float((mn[0] + mx[0]) * 0.5) if center_xz else 0.0
    cz = float((mn[2] + mx[2]) * 0.5) if center_xz else 0.0
    cy = float(mn[1]) if (ground_y and align_y_zero_at_min) else 0.0

    T = np.array(
        [
            [scale, 0.0, 0.0, -cx * scale],
            [0.0, scale, 0.0, -cy * scale],
            [0.0, 0.0, scale, -cz * scale],
            [0.0, 0.0, 0.0, 1.0],
        ],
        dtype=np.float64,
    )
    apply_matrix_to_prims(prims, T)
    return prims_bounds(prims)


def split_prim_by_predicate(p: PrimData, mask_fn) -> Tuple[Optional[PrimData], Optional[PrimData]]:
    """Splits a PrimData into (matching_tris, remaining_tris) cleanly by triangle centroid."""
    tris = p.idx.reshape(-1, 3)
    centroids = (p.pos[tris[:, 0]] + p.pos[tris[:, 1]] + p.pos[tris[:, 2]]) / 3.0
    mask = mask_fn(centroids)
    matched = tris[mask]
    rest = tris[~mask]

    def build_sub(sub_tris: np.ndarray, suffix: str) -> Optional[PrimData]:
        if len(sub_tris) == 0:
            return None
        used, inv = np.unique(sub_tris.reshape(-1), return_inverse=True)
        return PrimData(
            f"{p.node_name}{suffix}",
            p.pos[used].copy(),
            p.norm[used].copy(),
            p.uv[used].copy() if p.uv is not None else None,
            inv.astype(np.uint32),
            p.mat_idx,
        )

    return build_sub(matched, "_a"), build_sub(rest, "_b")


def make_centered_wheel_node(name: str, wheel_prims: List[PrimData]) -> dict:
    mn, mx = prims_bounds(wheel_prims)
    center = ((mn + mx) * 0.5).tolist()
    for p in wheel_prims:
        p.pos = (p.pos - np.array(center, dtype=np.float32)).astype(np.float32)
    return {"name": name, "translation": center, "prims": wheel_prims}


# ---------------------------------------------------------------------------
# 13-Bone Humanoid Auto-Rigger (exact parity with CharacterAnimController)
# ---------------------------------------------------------------------------

def smoothstep_np(e0: float, e1: float, x: np.ndarray) -> np.ndarray:
    t = np.clip((x - e0) / max(1e-6, e1 - e0), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def build_humanoid_skin_for_prims(prims: List[PrimData], height_m: float):
    all_pos = np.vstack([p.pos for p in prims])
    H = height_m

    # Measure anatomy
    y_norm = all_pos[:, 1] / H
    ax_norm = np.abs(all_pos[:, 0]) / H
    torso_mask = (y_norm > 0.54) & (y_norm < 0.68)
    torso_hw = float(ax_norm[torso_mask].max()) if np.any(torso_mask) else 0.11
    torso_hw = max(0.088, min(0.175, torso_hw))

    arm_mask = (y_norm > 0.70) & (y_norm < 0.88) & (ax_norm > torso_hw + 0.032)
    if np.sum(arm_mask) >= 8:
        arm_min_y = float(y_norm[arm_mask].min())
        arm_max_y = float(y_norm[arm_mask].max())
        arm_span = float(ax_norm[arm_mask].max())
    else:
        arm_min_y, arm_max_y, arm_span = 0.74, 0.83, 0.48

    sh_x = max(0.102, min(0.158, torso_hw * 0.96)) * H
    arm_cy = max(0.76, min(0.83, (arm_min_y + arm_max_y) * 0.5)) * H
    wrist_x = max(sh_x / H + 0.20, arm_span * 0.82) * H
    elbow_x = (sh_x + wrist_x) * 0.5
    arm_cut_y = max(0.705, arm_min_y - 0.014) * H
    neck_y = max(0.835, arm_max_y + 0.012) * H
    hip_y = 0.515 * H
    knee_y = 0.26 * H

    chest_y = 0.73 * H
    sh_y_off = arm_cy - chest_y
    upper_arm_len = max(0.08 * H, elbow_x - sh_x)
    forearm_len = max(0.08 * H, wrist_x - elbow_x)

    bones = [
        {"name": "hips", "parent": -1, "t": [0.0, 0.52 * H, 0.0]},
        {"name": "spine", "parent": 0, "t": [0.0, 0.09 * H, 0.0]},
        {"name": "chest", "parent": 1, "t": [0.0, 0.12 * H, 0.0]},
        {"name": "head", "parent": 2, "t": [0.0, neck_y - chest_y, 0.0]},
        {"name": "arm_l", "parent": 2, "t": [sh_x, sh_y_off, 0.0]},
        {"name": "forearm_l", "parent": 4, "t": [upper_arm_len, 0.0, 0.0]},
        {"name": "arm_r", "parent": 2, "t": [-sh_x, sh_y_off, 0.0]},
        {"name": "forearm_r", "parent": 6, "t": [-upper_arm_len, 0.0, 0.0]},
        {"name": "hand_r", "parent": 7, "t": [-forearm_len, 0.0, 0.0]},
        {"name": "thigh_l", "parent": 0, "t": [0.058 * H, -0.01 * H, 0.0]},
        {"name": "shin_l", "parent": 9, "t": [0.0, -0.25 * H, 0.0]},
        {"name": "thigh_r", "parent": 0, "t": [-0.058 * H, -0.01 * H, 0.0]},
        {"name": "shin_r", "parent": 11, "t": [0.0, -0.25 * H, 0.0]},
    ]

    world_pos = [[0.0, 0.0, 0.0] for _ in bones]
    for bi, bd in enumerate(bones):
        if bd["parent"] < 0:
            world_pos[bi] = list(bd["t"])
        else:
            p = world_pos[bd["parent"]]
            world_pos[bi] = [p[0] + bd["t"][0], p[1] + bd["t"][1], p[2] + bd["t"][2]]

    ibm = np.zeros((len(bones), 16), dtype=np.float32)
    for bi, wp in enumerate(world_pos):
        m = np.eye(4, dtype=np.float32)
        m[3, 0] = -wp[0]
        m[3, 1] = -wp[1]
        m[3, 2] = -wp[2]
        ibm[bi] = m.reshape(-1)

    sh_inner = sh_x * 0.96
    sh_outer = sh_x + 0.042 * H

    for p in prims:
        n = len(p.pos)
        joints = np.zeros((n, 4), dtype=np.uint16)
        weights = np.zeros((n, 4), dtype=np.float32)
        x = p.pos[:, 0]
        y = p.pos[:, 1]
        ax = np.abs(x)

        for i in range(n):
            xi, yi, axi = float(x[i]), float(y[i]), float(ax[i])
            j0, j1, w0, w1 = 0, 0, 1.0, 0.0
            if axi > sh_inner and yi >= arm_cut_y:
                is_left = xi > 0
                b_arm = 4 if is_left else 6
                b_fore = 5 if is_left else 7
                b_hand = 5 if is_left else 8
                armpit = float(np.clip((yi - arm_cut_y) / (0.025 * H), 0.0, 1.0))
                armpit = armpit * armpit * (3.0 - 2.0 * armpit)
                if axi < sh_outer:
                    t = float(np.clip((axi - sh_inner) / max(1e-5, sh_outer - sh_inner), 0.0, 1.0))
                    t = t * t * (3.0 - 2.0 * t) * armpit
                    j0, j1, w0, w1 = 2, b_arm, 1.0 - t, t
                elif axi < elbow_x - 0.028 * H:
                    j0, j1, w0, w1 = 2, b_arm, 1.0 - armpit, armpit
                elif axi < elbow_x + 0.028 * H:
                    t = float(np.clip((axi - (elbow_x - 0.028 * H)) / (0.056 * H), 0.0, 1.0))
                    t = t * t * (3.0 - 2.0 * t)
                    j0, j1, w0, w1 = b_arm, b_fore, 1.0 - t, t
                elif (not is_left) and axi > wrist_x:
                    t = float(np.clip((axi - wrist_x) / (0.028 * H), 0.0, 1.0))
                    t = t * t * (3.0 - 2.0 * t)
                    j0, j1, w0, w1 = b_fore, b_hand, 1.0 - t, t
                else:
                    j0, w0 = b_fore, 1.0
            elif yi > neck_y - 0.022 * H:
                t = float(np.clip((yi - (neck_y - 0.022 * H)) / (0.054 * H), 0.0, 1.0))
                t = t * t * (3.0 - 2.0 * t)
                j0, j1, w0, w1 = 2, 3, 1.0 - t, t
            elif yi >= hip_y:
                if yi < 0.625 * H:
                    t = float(np.clip((yi - hip_y) / max(1e-5, 0.625 * H - hip_y), 0.0, 1.0))
                    t = t * t * (3.0 - 2.0 * t)
                    j0, j1, w0, w1 = 0, 1, 1.0 - t, t
                else:
                    t = float(np.clip((yi - 0.625 * H) / max(1e-5, 0.73 * H - 0.625 * H), 0.0, 1.0))
                    t = t * t * (3.0 - 2.0 * t)
                    j0, j1, w0, w1 = 1, 2, 1.0 - t, t
            else:
                is_left = xi >= 0
                b_thigh = 9 if is_left else 11
                b_shin = 10 if is_left else 12
                if yi > hip_y - 0.052 * H:
                    t = float(np.clip((hip_y - yi) / (0.052 * H), 0.0, 1.0))
                    t = t * t * (3.0 - 2.0 * t)
                    j0, j1, w0, w1 = 0, b_thigh, 1.0 - t, t
                elif yi > knee_y + 0.038 * H:
                    j0, w0 = b_thigh, 1.0
                elif yi > knee_y - 0.038 * H:
                    t = float(np.clip((knee_y + 0.038 * H - yi) / (0.076 * H), 0.0, 1.0))
                    t = t * t * (3.0 - 2.0 * t)
                    j0, j1, w0, w1 = b_thigh, b_shin, 1.0 - t, t
                else:
                    j0, w0 = b_shin, 1.0
            joints[i, 0], joints[i, 1] = j0, j1
            weights[i, 0], weights[i, 1] = w0, w1

        p.joints = joints
        p.weights = weights

    return {"bones": bones, "ibm": ibm}


# ---------------------------------------------------------------------------
# Helpers for Emission & Manifest Tracking
# ---------------------------------------------------------------------------

MANIFEST_ENTRIES: Dict[str, dict] = {}
USED_SRC_FILES = set()


def sha256_file(path: str) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        while True:
            b = f.read(65536)
            if not b:
                break
            h.update(b)
    return h.hexdigest()


def emit_asset(
    asset_id: str,
    category: str,
    node_specs_lod0: List[dict],
    mats: List[dict],
    texs: List[dict],
    samplers: List[dict],
    imgs_meta: List[dict],
    img_bytes: List[bytes],
    src_filename: str,
    lod1_budget: Optional[int] = None,
    skin_def: Optional[dict] = None,
    extra_meta: Optional[dict] = None,
    *,
    source_tris: Optional[int] = None,
    lod1_min_ratio: float = 0.25,
    lod1_protect_fn=None,
    lod1_protect_weight: float = 12.0,
    lod1_prim_weight_fn=None,
) -> None:
    USED_SRC_FILES.add(src_filename)

    # Step 8: Exact bounding-box min-Y ground pivot (non-weapons, non-bridge-deck exceptions)
    if category not in ("weapon",) and asset_id != "env_bridge_arch":
        all_min_y = min(
            float(p.pos[:, 1].min() + ns.get("translation", [0.0, 0.0, 0.0])[1])
            for ns in node_specs_lod0
            for p in ns["prims"]
            if len(p.pos) > 0
        )
        if abs(all_min_y) > 1e-6:
            for ns in node_specs_lod0:
                if "translation" in ns:
                    ns["translation"] = [
                        float(ns["translation"][0]),
                        float(ns["translation"][1] - all_min_y),
                        float(ns["translation"][2]),
                    ]
                else:
                    for p in ns["prims"]:
                        p.pos[:, 1] -= np.float32(all_min_y)

    # Step 7: Post-decimation topology audit across final LOD0 geometry
    audit_boundary = 0
    audit_non_manifold = 0
    for ns in node_specs_lod0:
        for p in ns["prims"]:
            if p.tri_count > 0 and len(p.pos) > 0:
                be, nme = count_boundary_and_nonmanifold_edges(p.pos, p.idx)
                audit_boundary += be
                audit_non_manifold += nme

    out0 = os.path.join(OUT_DIR, f"{asset_id}_lod0.glb")
    sz0, tris0 = write_glb_from_nodes(out0, asset_id, node_specs_lod0, mats, texs, samplers, imgs_meta, img_bytes, skin_def)

    # Compute overall bounds (accounting for node translations)
    mn_list, mx_list = [], []
    for ns in node_specs_lod0:
        tr = np.array(ns.get("translation", [0.0, 0.0, 0.0]), dtype=np.float32)
        for p in ns["prims"]:
            mn_list.append(p.pos.min(axis=0) + tr)
            mx_list.append(p.pos.max(axis=0) + tr)
    mn = np.min(mn_list, axis=0)
    mx = np.max(mx_list, axis=0)
    dims = (mx - mn).tolist()

    lod1_url = None
    tris1 = tris0
    if lod1_budget is not None and tris0 > max(lod1_budget * 1.15, tris0 * lod1_min_ratio * 1.05) and skin_def is None:
        node_specs_lod1 = []
        for ns in node_specs_lod0:
            if ns["name"].startswith("wheel_"):
                # Strip duplicate wheels from LOD1 (ModelRegistry keeps LOD0 wheels)
                continue
            p_share = sum(p.tri_count for p in ns["prims"]) / max(1, tris0)
            target_ns = max(200, int(lod1_budget * p_share))
            dec = decimate_prims_to_budget(
                ns["prims"],
                target_ns,
                min_ratio=lod1_min_ratio,
                protect_fn=lod1_protect_fn,
                protect_weight=lod1_protect_weight,
                prim_weight_fn=lod1_prim_weight_fn,
                skip_repair=True,
            )
            node_specs_lod1.append({"name": ns["name"], "prims": dec})
        if node_specs_lod1:
            out1 = os.path.join(OUT_DIR, f"{asset_id}_lod1.glb")
            sz1, tris1 = write_glb_from_nodes(out1, f"{asset_id}_lod1", node_specs_lod1, mats, texs, samplers, imgs_meta, img_bytes)
            lod1_url = f"/models/custom/{asset_id}_lod1.glb"

    ratio = round(float(tris0) / float(max(1, source_tris)), 4) if source_tris else 1.0
    entry = {
        "id": asset_id,
        "category": category,
        "sourceFile": src_filename,
        "url": f"/models/custom/{asset_id}_lod0.glb",
        "lod1Url": lod1_url,
        "scale": 13.5,
        "trianglesLod0": int(tris0),
        "trianglesLod1": int(tris1),
        "sourceTriangles": int(source_tris) if source_tris else int(tris0),
        "decimationRatio": ratio,
        "boundaryEdges": int(audit_boundary),
        "nonManifoldEdges": int(audit_non_manifold),
        "isClosed": bool(audit_boundary == 0 and tris0 >= 4),
        "hasTangents": True,
        "dimensionsMeters": {"width": round(float(dims[0]), 3), "height": round(float(dims[1]), 3), "length": round(float(dims[2]), 3)},
        "sha256": sha256_file(out0),
        "available": True,
    }
    if extra_meta:
        entry.update(extra_meta)
    MANIFEST_ENTRIES[asset_id] = entry
    print(f"  -> {asset_id:26s} [{category:9s}] tris={tris0:6d} (lod1={tris1:5d}, ratio={ratio:.2f}, bEdges={audit_boundary}) dims=({dims[0]:.2f}x{dims[1]:.2f}x{dims[2]:.2f}m) size={sz0/1024:.0f}KB")


# ---------------------------------------------------------------------------
# Vehicle Processing Helpers
# ---------------------------------------------------------------------------

def build_car_node_specs(
    prims: List[PrimData],
    mats: List[dict],
    wheel_tokens: Optional[Dict[str, Tuple[str, ...]]] = None,
    glass_tokens: Tuple[str, ...] = ("glass", "window", "windshield"),
    headlight_tokens: Tuple[str, ...] = ("headlight", "frontlight", "emissive_light_front", "glass_emissive_front"),
    brakelight_tokens: Tuple[str, ...] = ("brakelight", "rear_light", "emissive_light_rear", "glass_emissive_rear", "taillight"),
    siren_tokens: Tuple[str, ...] = ("roof light", "lightbar", "siren"),
    has_siren_split: bool = False,
) -> List[dict]:
    buckets: Dict[str, List[PrimData]] = {
        "body_chassis": [],
        "glass_windshield": [],
        "headlight_C": [],
        "brakelight_C": [],
        "siren_red": [],
        "siren_blue": [],
        "wheel_FL": [],
        "wheel_FR": [],
        "wheel_RL": [],
        "wheel_RR": [],
    }

    for p in prims:
        n_low = p.node_name.lower()
        m_low = mats[p.mat_idx].get("name", "").lower() if 0 <= p.mat_idx < len(mats) else ""
        comb = f"{n_low} {m_low}"

        placed = False
        if wheel_tokens:
            for wk, toks in wheel_tokens.items():
                if any(t in n_low for t in toks):
                    buckets[wk].append(p)
                    placed = True
                    break
        if placed:
            continue

        if any(t in comb for t in siren_tokens):
            if has_siren_split:
                r_part, b_part = split_prim_by_predicate(p, lambda c: c[:, 0] >= 0)
                if r_part:
                    buckets["siren_red"].append(r_part)
                if b_part:
                    buckets["siren_blue"].append(b_part)
            else:
                buckets["siren_red"].append(p)
            continue

        if any(t in comb for t in headlight_tokens):
            buckets["headlight_C"].append(p)
        elif any(t in comb for t in brakelight_tokens):
            buckets["brakelight_C"].append(p)
        elif any(t in comb for t in glass_tokens):
            buckets["glass_windshield"].append(p)
        else:
            buckets["body_chassis"].append(p)

    node_specs: List[dict] = []
    for key in ("body_chassis", "glass_windshield", "headlight_C", "brakelight_C", "siren_red", "siren_blue"):
        if buckets[key]:
            node_specs.append({"name": key, "prims": buckets[key]})
    for wk in ("wheel_FL", "wheel_FR", "wheel_RL", "wheel_RR"):
        if buckets[wk]:
            node_specs.append(make_centered_wheel_node(wk, buckets[wk]))
    return node_specs


# ---------------------------------------------------------------------------
# Process All 28 Source Models
# ---------------------------------------------------------------------------

def process_all(only_ids: Optional[set] = None):
    t0 = time.time()
    os.makedirs(OUT_DIR, exist_ok=True)
    if only_ids and os.path.exists(MANIFEST_PATH):
        with open(MANIFEST_PATH, "r", encoding="utf-8") as mf:
            prev_m = json.load(mf)
            for k, v in prev_m.get("assets", {}).items():
                MANIFEST_ENTRIES[k] = v
                if "sourceFile" in v:
                    USED_SRC_FILES.add(v["sourceFile"])

    def should_run(aid: str) -> bool:
        return only_ids is None or aid in only_ids

    print(f"[Marina Nights] Compiling 3D models from {SRC_DIR} -> {OUT_DIR}" + (f" (only={sorted(only_ids)})" if only_ids else ""))

    # 1. 2024 Porsche 992 GT3 R -> veh_porsche_992
    #    - Mandatory repair (weld, degenerate/dup cleanup, hole fill, outward normals) BEFORE decimation
    #    - Join rear wing & swan-neck mounts with exterior body_chassis (zero unapplied transforms)
    #    - Protect exterior body & rear wing mounts heavily while compressing bloated interior meshes
    p = os.path.join(SRC_DIR, "2024_porsche_992_gt3_r.glb")
    if os.path.exists(p) and should_run("veh_porsche_992"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b, exclude_patterns=("blur", "collision"))
        normalize_prims(prims, target_size=(2, 4.52))
        src_tris = sum(pr.tri_count for pr in prims)
        prims, rep_stats = repair_prims_pipeline(prims, preserve_uv_seams=True, fill_holes=True, orient_components=True)
        print(f"    [repair] veh_porsche_992: {rep_stats}")

        def porsche_prim_weight(pr: PrimData) -> float:
            m_low = mats[pr.mat_idx].get("name", "").lower() if 0 <= pr.mat_idx < len(mats) else ""
            if any(k in m_low for k in ("carpaint", "ext_details", "ext_mechanics", "ext_window", "ext_emissive", "ext_rim")):
                return 14.0
            if m_low.startswith("int_") or "occlusion" in m_low or "electronics" in m_low:
                return 0.25
            return 2.0

        def porsche_wing_protect(pts: np.ndarray) -> np.ndarray:
            # Protect rear wing & swan-neck struts (z < -1.25, y > 0.65) AND rear bumper seam vertices (z < -1.75, y < 0.75)
            return ((pts[:, 2] < -1.25) & (pts[:, 1] > 0.65)) | ((pts[:, 2] < -1.75) & (pts[:, 1] < 0.75))

        prims = decimate_prims_to_budget(
            prims,
            120000,
            min_ratio=0.25,
            protect_fn=porsche_wing_protect,
            protect_weight=24.0,
            prim_weight_fn=porsche_prim_weight,
            skip_repair=True,
        )
        specs = build_car_node_specs(
            prims, mats,
            wheel_tokens={
                "wheel_FL": ("_lf",),
                "wheel_FR": ("_rf",),
                "wheel_RL": ("_lr",),
                "wheel_RR": ("_rr",),
            },
        )
        emit_asset(
            "veh_porsche_992", "vehicle", specs, mats, texs, samp, imeta, ibytes,
            "2024_porsche_992_gt3_r.glb",
            lod1_budget=55000,
            source_tris=src_tris,
            lod1_min_ratio=0.28,
            lod1_protect_fn=porsche_wing_protect,
            lod1_protect_weight=20.0,
            lod1_prim_weight_fn=porsche_prim_weight,
        )

    # 2. 1967 Alfa Romeo Stradale -> veh_alfa_stradale (strip studio floor planes polySurface326/327 + phong2 ground reflection!)
    p = os.path.join(SRC_DIR, "alfa_romeo_stradale_1967.glb")
    if os.path.exists(p) and should_run("veh_alfa_stradale"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b, exclude_patterns=("polysurface326", "polysurface327", "vraymtl1"))
        # Strip any studio reflection glass slab sitting below y=0.38 on phong2
        normalize_prims(prims, target_size=(2, 4.10))
        filtered_prims = []
        for pr in prims:
            m_low = mats[pr.mat_idx].get("name", "").lower() if 0 <= pr.mat_idx < len(mats) else ""
            if "phong2" in m_low and float(pr.pos[:, 1].min()) < 0.05 and float(pr.pos[:, 1].max()) < 0.42:
                continue
            filtered_prims.append(pr)
        prims = filtered_prims
        src_tris = sum(pr.tri_count for pr in prims)
        prims, rep_stats = repair_prims_pipeline(prims, preserve_uv_seams=True, fill_holes=True, orient_components=True)
        print(f"    [repair] veh_alfa_stradale: {rep_stats}")
        repaired_tris = sum(pr.tri_count for pr in prims)
        prims = decimate_prims_to_budget(
            prims,
            int(math.ceil(repaired_tris * 0.55)),
            min_ratio=0.45,
            skip_repair=True,
        )
        specs = build_car_node_specs(
            prims, mats,
            wheel_tokens={
                "wheel_FL": ("polysurface45_",),
                "wheel_FR": ("polysurface317_",),
                "wheel_RL": ("polysurface274_",),
                "wheel_RR": ("polysurface318_",),
            },
            glass_tokens=("glass", "blinn10"),
        )
        emit_asset(
            "veh_alfa_stradale", "vehicle", specs, mats, texs, samp, imeta, ibytes,
            "alfa_romeo_stradale_1967.glb",
            lod1_budget=int(math.ceil(sum(pr.tri_count for pr in prims) * 0.5)),
            source_tris=src_tris,
            lod1_min_ratio=0.45,
        )

    # 3. Police Car (Crown Vic) -> veh_police_cruiser
    p = os.path.join(SRC_DIR, "police_car.glb")
    if os.path.exists(p) and should_run("veh_police_cruiser"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b)
        normalize_prims(prims, target_size=(2, 4.85))
        prims = decimate_prims_to_budget(prims, 18000)
        specs = build_car_node_specs(
            prims, mats,
            wheel_tokens={
                "wheel_FL": ("wheel.ft.l", "wheelbrake.ft.l"),
                "wheel_FR": ("wheel.ft.r", "wheelbrake.ft.r"),
                "wheel_RL": ("wheel.bk.l", "wheelbrake.bk.l"),
                "wheel_RR": ("wheel.bk.r", "wheelbrake.bk.r"),
            },
            siren_tokens=("roof light", "roof_light"),
            has_siren_split=True,
        )
        emit_asset("veh_police_cruiser", "vehicle", specs, mats, texs, samp, imeta, ibytes, "police_car.glb", lod1_budget=6000)

    # 4. Old Rusty Car -> veh_rusty_sedan (strip ground Plane001!)
    p = os.path.join(SRC_DIR, "old_rusty_car_2.glb")
    if os.path.exists(p) and should_run("veh_rusty_sedan"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b, exclude_patterns=("plane001",))
        normalize_prims(prims, target_size=(2, 4.45))
        specs = build_car_node_specs(prims, mats, glass_tokens=("object002", "glass"))
        emit_asset("veh_rusty_sedan", "vehicle", specs, mats, texs, samp, imeta, ibytes, "old_rusty_car_2.glb")

    # 5. Low Poly Autorickshaw TukTuk -> veh_tuktuk
    p = os.path.join(SRC_DIR, "low_poly_autorickshaw_aka_tuktuk.glb")
    if os.path.exists(p) and should_run("veh_tuktuk"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b)
        normalize_prims(prims, target_size=(2, 2.75))
        specs = build_car_node_specs(prims, mats, glass_tokens=("glass", "plane.007"))
        emit_asset("veh_tuktuk", "vehicle", specs, mats, texs, samp, imeta, ibytes, "low_poly_autorickshaw_aka_tuktuk.glb")

    # 6. Low-Poly Cars Pack (car1..car4) -> veh_city_car_1..4
    p = os.path.join(SRC_DIR, "low-poly_cars.glb")
    if os.path.exists(p) and any(should_run(f"veh_city_car_{i}") for i in range(1, 5)):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        nodes = g.get("nodes", [])
        target_lens = {"car1": 4.10, "car2": 4.45, "car3": 4.20, "car4": 4.25}
        for idx, cname in enumerate(("car1", "car2", "car3", "car4"), start=1):
            cnode = next((i for i, n in enumerate(nodes) if n.get("name") == cname), None)
            if cnode is None:
                continue
            prims = extract_primitives_from_subtree(g, b, [cnode])
            normalize_prims(prims, target_size=(2, target_lens[cname]))
            specs = [{"name": "body_chassis", "prims": prims}]
            emit_asset(f"veh_city_car_{idx}", "vehicle", specs, mats, texs, samp, imeta, ibytes, "low-poly_cars.glb")

    # 7. Harley-Davidson Police Motorcycle -> veh_police_harley
    #    - Mandatory repair BEFORE decimation
    #    - Protect forks, handlebars, mirrors, rims & thin tubes via vertex group
    #    - Enforce ratio >= 0.50 on LOD0 (and >= 0.25 on LOD1)
    p = os.path.join(SRC_DIR, "harley-davidson_police.glb")
    if os.path.exists(p) and should_run("veh_police_harley"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b, exclude_patterns=("plane009",))
        normalize_prims(prims, target_size=(2, 2.35))
        src_tris = sum(pr.tri_count for pr in prims)
        prims, rep_stats = repair_prims_pipeline(prims, preserve_uv_seams=True, fill_holes=True, orient_components=True)
        print(f"    [repair] veh_police_harley: {rep_stats}")

        def harley_thin_protect(pts: np.ndarray) -> np.ndarray:
            # Protect handlebars/mirrors (y > 0.72), front fork assembly (z > 0.12 & y > 0.25),
            # and narrow lateral chrome/exhaust/brake details
            return (pts[:, 1] > 0.72) | ((pts[:, 2] > 0.12) & (pts[:, 1] > 0.25)) | (np.abs(pts[:, 0]) > 0.26)

        repaired_tris = sum(pr.tri_count for pr in prims)
        prims = decimate_prims_to_budget(
            prims,
            min(18000, int(math.ceil(repaired_tris * 0.52))),
            min_ratio=0.50,
            protect_fn=harley_thin_protect,
            protect_weight=16.0,
            skip_repair=True,
        )
        # Split tyre/rim meshes into front & rear wheels
        body_prims, wfl, wrl, siren_r, hl_c = [], [], [], [], []
        for pr in prims:
            m_low = mats[pr.mat_idx].get("name", "").lower() if 0 <= pr.mat_idx < len(mats) else ""
            if "tyre" in m_low or "side_wall" in m_low:
                front_p, rear_p = split_prim_by_predicate(pr, lambda c: c[:, 2] >= 0.05)
                if front_p: wfl.append(front_p)
                if rear_p: wrl.append(rear_p)
            elif "red_glass" in m_low:
                siren_r.append(pr)
            elif "white_glass" in m_low:
                hl_c.append(pr)
            else:
                body_prims.append(pr)
        specs = [{"name": "body_chassis", "prims": body_prims}]
        if hl_c: specs.append({"name": "headlight_C", "prims": hl_c})
        if siren_r: specs.append({"name": "siren_red", "prims": siren_r})
        if wfl: specs.append(make_centered_wheel_node("wheel_FL", wfl))
        if wrl: specs.append(make_centered_wheel_node("wheel_RL", wrl))
        emit_asset(
            "veh_police_harley", "vehicle", specs, mats, texs, samp, imeta, ibytes,
            "harley-davidson_police.glb",
            lod1_budget=int(math.ceil(sum(pr.tri_count for pr in prims) * 0.52)),
            source_tris=src_tris,
            lod1_min_ratio=0.50,
            lod1_protect_fn=harley_thin_protect,
            lod1_protect_weight=16.0,
        )

    # 8. Classic Motorbike -> veh_classic_motorbike (180 deg Y so handlebars face +Z!)
    p = os.path.join(SRC_DIR, "classic_motorbike.glb")
    if os.path.exists(p) and should_run("veh_classic_motorbike"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b)
        normalize_prims(prims, rot_mat=rot_y_mat(math.pi), target_size=(2, 2.15))
        prims = decimate_prims_to_budget(prims, 16000)
        emit_asset("veh_classic_motorbike", "vehicle", [{"name": "body_chassis", "prims": prims}], mats, texs, samp, imeta, ibytes, "classic_motorbike.glb", lod1_budget=5500)

    # 9. Street Motorbike -> veh_street_motorbike
    p = os.path.join(SRC_DIR, "motorbike.glb")
    if os.path.exists(p) and should_run("veh_street_motorbike"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b)
        normalize_prims(prims, target_size=(2, 2.08))
        prims = decimate_prims_to_budget(prims, 16000)
        emit_asset("veh_street_motorbike", "vehicle", [{"name": "body_chassis", "prims": prims}], mats, texs, samp, imeta, ibytes, "motorbike.glb", lod1_budget=5500)

    # 10. NMAX Scooter/Motorbike -> veh_nmax_scooter (180 deg Y so windshield faces +Z!)
    p = os.path.join(SRC_DIR, "nmax_motorbike.glb")
    if os.path.exists(p) and should_run("veh_nmax_scooter"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b)
        normalize_prims(prims, rot_mat=rot_y_mat(math.pi), target_size=(2, 1.95))
        src_tris = sum(pr.tri_count for pr in prims)
        prims, rep_stats = repair_prims_pipeline(prims, preserve_uv_seams=True, fill_holes=True, orient_components=True)
        print(f"    [repair] veh_nmax_scooter: {rep_stats}")
        repaired_tris = sum(pr.tri_count for pr in prims)
        def nmax_protect(pts: np.ndarray) -> np.ndarray:
            return (pts[:, 1] > 0.65) | (pts[:, 2] > 0.25)
        prims = decimate_prims_to_budget(
            prims,
            int(math.ceil(repaired_tris * 0.60)),
            min_ratio=0.50,
            protect_fn=nmax_protect,
            protect_weight=14.0,
            skip_repair=True,
        )
        emit_asset(
            "veh_nmax_scooter", "vehicle", [{"name": "body_chassis", "prims": prims}],
            mats, texs, samp, imeta, ibytes, "nmax_motorbike.glb",
            lod1_budget=int(math.ceil(sum(pr.tri_count for pr in prims) * 0.55)),
            source_tris=src_tris,
            lod1_min_ratio=0.50,
            lod1_protect_fn=nmax_protect,
            lod1_protect_weight=14.0,
        )

    # 11. Postapo Motorcycle -> veh_raider_moto (50MB -> ~1.5MB!)
    p = os.path.join(SRC_DIR, "postapo_motorcycle_low.glb")
    if os.path.exists(p) and should_run("veh_raider_moto"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 256, 78)
        prims = extract_primitives_from_subtree(g, b)
        normalize_prims(prims, target_size=(2, 2.28))
        prims = decimate_prims_to_budget(prims, 18000)
        body_prims, wfl, wrl = [], [], []
        for pr in prims:
            low = pr.node_name.lower()
            if "opona" in low or "felgi" in low:
                front_p, rear_p = split_prim_by_predicate(pr, lambda c: c[:, 2] >= 0.0)
                if front_p: wfl.append(front_p)
                if rear_p: wrl.append(rear_p)
            else:
                body_prims.append(pr)
        specs = [{"name": "body_chassis", "prims": body_prims}]
        if wfl: specs.append(make_centered_wheel_node("wheel_FL", wfl))
        if wrl: specs.append(make_centered_wheel_node("wheel_RL", wrl))
        emit_asset("veh_raider_moto", "vehicle", specs, mats, texs, samp, imeta, ibytes, "postapo_motorcycle_low.glb", lod1_budget=6000)

    # 12. Police Character Fuse Made -> char_police_fuse (13-bone Marina Nights skinned rig!)
    p = os.path.join(SRC_DIR, "police_character_fuse_made.glb")
    if os.path.exists(p) and should_run("char_police_fuse"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        # Extract raw mesh directly from mesh[0] in its clean T-pose (already Y-up, +Z forward!)
        prims = []
        for pr in g["meshes"][0]["primitives"]:
            attrs = pr["attributes"]
            pos = read_accessor(g, b, attrs["POSITION"]).astype(np.float32)
            norm = read_accessor(g, b, attrs["NORMAL"]).astype(np.float32) if "NORMAL" in attrs else np.zeros_like(pos)
            uv = read_accessor(g, b, attrs["TEXCOORD_0"]).astype(np.float32) if "TEXCOORD_0" in attrs else None
            idx = read_accessor(g, b, pr["indices"]).reshape(-1).astype(np.uint32)
            prims.append(PrimData("police_fuse", pos, norm, uv, idx, pr.get("material", 0)))
        normalize_prims(prims, target_size=(1, 1.78))
        prims = decimate_prims_to_budget(prims, 8500)
        skin_def = build_humanoid_skin_for_prims(prims, 1.78)
        emit_asset(
            "char_police_fuse",
            "character",
            [{"name": "police_fuse_mesh", "prims": prims, "skinned": True}],
            mats, texs, samp, imeta, ibytes,
            "police_character_fuse_made.glb",
            skin_def=skin_def,
        )

    # 13-17. Standalone Weapons (all normalized: +X barrel forward, +Y up, grip near 0,0,0)
    def process_weapon(asset_id: str, fname: str, rot: Optional[np.ndarray], target_len: float, max_tris: int = 0, exclude: Tuple[str, ...] = ()):
        if not should_run(asset_id):
            return
        wp = os.path.join(SRC_DIR, fname)
        if not os.path.exists(wp):
            return
        g, b = read_glb(wp)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512 if max_tris == 0 else 256, 80)
        prims = extract_primitives_from_subtree(g, b, exclude_patterns=exclude)
        if rot is not None:
            apply_matrix_to_prims(prims, rot)
        mn, mx = prims_bounds(prims)
        dims = mx - mn
        sc = target_len / max(1e-6, float(dims[0]))
        # Place grip near origin: x shifted so back 28% is behind origin, y centered at lower-mid grip, z centered
        gx = float(mn[0] + dims[0] * 0.28)
        gy = float(mn[1] + dims[1] * 0.38)
        gz = float((mn[2] + mx[2]) * 0.5)
        T = np.array([[sc, 0, 0, -gx * sc], [0, sc, 0, -gy * sc], [0, 0, sc, -gz * sc], [0, 0, 0, 1]], dtype=np.float64)
        apply_matrix_to_prims(prims, T)
        if max_tris > 0:
            prims = decimate_prims_to_budget(prims, max_tris)
        emit_asset(asset_id, "weapon", [{"name": asset_id, "prims": prims}], mats, texs, samp, imeta, ibytes, fname)

    process_weapon("wpn_tommy_gun", "gangster_tommy_gun.glb", None, 0.84)
    process_weapon("wpn_mp40", "mp_40_submachine_gun.glb", rot_y_mat(math.pi * 0.5), 0.72, exclude=("mag_mp40", "bullet_mp40"))
    process_weapon("wpn_vickers_mg", "vickers_machine_gun.glb", rot_y_mat(-math.pi * 0.5), 1.05, max_tris=11000)

    # Persian sword: grip at +Z, blade at -Z -> rotate -90 deg Y maps -Z blade to +X, and shift grip to (0,0,0)!
    wp_sword = os.path.join(SRC_DIR, "persian_sword.glb")
    if os.path.exists(wp_sword) and should_run("wpn_persian_sword"):
        g, b = read_glb(wp_sword)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 256, 78)
        prims = extract_primitives_from_subtree(g, b)
        apply_matrix_to_prims(prims, rot_y_mat(-math.pi * 0.5))
        mn, mx = prims_bounds(prims)
        dims = mx - mn
        sc = 0.94 / max(1e-6, float(dims[0]))
        gx = float(mn[0] + dims[0] * 0.14)
        gy = float(mn[1] + dims[1] * 0.42)
        gz = float((mn[2] + mx[2]) * 0.5)
        apply_matrix_to_prims(prims, np.array([[sc,0,0,-gx*sc],[0,sc,0,-gy*sc],[0,0,sc,-gz*sc],[0,0,0,1]], dtype=np.float64))
        emit_asset("wpn_persian_sword", "weapon", [{"name": "wpn_persian_sword", "prims": prims}], mats, texs, samp, imeta, ibytes, "persian_sword.glb")

    # Rlyeh dagger: diagonal in YZ -> rotate -45 deg X to lie along +Z, then +90 deg Y so blade points +X!
    wp_dag = os.path.join(SRC_DIR, "rlyeh_dagger.glb")
    if os.path.exists(wp_dag) and should_run("wpn_rlyeh_dagger"):
        g, b = read_glb(wp_dag)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 256, 78)
        prims = extract_primitives_from_subtree(g, b)
        apply_matrix_to_prims(prims, rot_y_mat(math.pi * 0.5) @ rot_x_mat(math.pi * 0.25))
        mn, mx = prims_bounds(prims)
        dims = mx - mn
        sc = 0.45 / max(1e-6, float(dims[0]))
        gx = float(mn[0] + dims[0] * 0.22)
        gy = float((mn[1] + mx[1]) * 0.5)
        gz = float((mn[2] + mx[2]) * 0.5)
        apply_matrix_to_prims(prims, np.array([[sc,0,0,-gx*sc],[0,sc,0,-gy*sc],[0,0,sc,-gz*sc],[0,0,0,1]], dtype=np.float64))
        emit_asset("wpn_rlyeh_dagger", "weapon", [{"name": "wpn_rlyeh_dagger", "prims": prims}], mats, texs, samp, imeta, ibytes, "rlyeh_dagger.glb")

    # 18. Low-Poly Guns Pack (extract all 12 weapons cleanly!)
    wp_pack = os.path.join(SRC_DIR, "low-poly_guns_pack.glb")
    if os.path.exists(wp_pack) and (should_run("wpn_pack_pistol") or any(should_run(f"wpn_pack_{i}") for i in range(1, 13))):
        g, b = read_glb(wp_pack)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 256, 80)
        nodes = g.get("nodes", [])
        root_gun = next((n for n in nodes if n.get("name") == "GLTF_SceneRootNode"), None)
        if root_gun:
            for gi, ch_idx in enumerate(root_gun.get("children", [])):
                gname = nodes[ch_idx].get("name", f"gun_{gi}")
                prims = extract_primitives_from_subtree(g, b, [ch_idx])
                if not prims:
                    continue
                mn, mx = prims_bounds(prims)
                dims = mx - mn
                # Pistol (`PMm_1`) is 0.28m; rifles/shotguns/SMGs are 0.85m
                is_pistol = "pmm" in gname.lower() or float(dims[0]) < 1.8
                # Detect if barrel faces -X (if +X end has taller Y height than -X end, stock is at +X -> flip 180Y)
                av = np.vstack([p.pos for p in prims])
                mid_x = float((mn[0] + mx[0]) * 0.5)
                pos_span_y = float(np.ptp(av[av[:, 0] > mid_x][:, 1])) if np.any(av[:, 0] > mid_x) else 0.0
                neg_span_y = float(np.ptp(av[av[:, 0] < mid_x][:, 1])) if np.any(av[:, 0] < mid_x) else 0.0
                if pos_span_y > neg_span_y * 1.35:
                    apply_matrix_to_prims(prims, rot_y_mat(math.pi))
                    mn, mx = prims_bounds(prims)
                    dims = mx - mn
                tgt = 0.28 if is_pistol else 0.86
                sc = tgt / max(1e-6, float(dims[0]))
                gx = float(mn[0] + dims[0] * (0.22 if is_pistol else 0.30))
                gy = float(mn[1] + dims[1] * 0.40)
                gz = float((mn[2] + mx[2]) * 0.5)
                apply_matrix_to_prims(prims, np.array([[sc,0,0,-gx*sc],[0,sc,0,-gy*sc],[0,0,sc,-gz*sc],[0,0,0,1]], dtype=np.float64))
                safe_id = "wpn_pack_pistol" if is_pistol else f"wpn_pack_{gi}"
                emit_asset(safe_id, "weapon", [{"name": safe_id, "prims": prims}], mats, texs, samp, imeta, ibytes, "low-poly_guns_pack.glb")

    # 19. Hindu Temple -> env_hindu_temple
    #     CRITICAL FIX: fuse all 10 uint16-split Tripo3D primitives BEFORE welding & QEM decimation
    #     so gopuram seam cuts heal cleanly! Keep ratio >= 0.35 on LOD0, never below 0.25 on LOD1.
    p = os.path.join(SRC_DIR, "hindu_temple.glb")
    if os.path.exists(p) and should_run("env_hindu_temple"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b)
        normalize_prims(prims, target_size=(0, 22.0))
        src_tris = sum(pr.tri_count for pr in prims)
        prims, rep_stats = repair_prims_pipeline(
            prims,
            merge_same_mat=True,
            preserve_uv_seams=True,
            fill_holes=True,
            orient_components=True,
        )
        print(f"    [repair] env_hindu_temple: {rep_stats}")
        mn_t, mx_t = prims_bounds(prims)
        gopuram_y = float(mn_t[1] + (mx_t[1] - mn_t[1]) * 0.32)

        def temple_gopuram_protect(pts: np.ndarray) -> np.ndarray:
            return pts[:, 1] >= gopuram_y

        repaired_tris = sum(pr.tri_count for pr in prims)
        prims = decimate_prims_to_budget(
            prims,
            int(math.ceil(repaired_tris * 0.36)),
            min_ratio=0.35,
            protect_fn=temple_gopuram_protect,
            protect_weight=16.0,
            skip_repair=True,
        )
        emit_asset(
            "env_hindu_temple", "landmark", [{"name": "hindu_temple", "prims": prims}],
            mats, texs, samp, imeta, ibytes, "hindu_temple.glb",
            lod1_budget=int(math.ceil(sum(pr.tri_count for pr in prims) * 0.72)),
            source_tris=src_tris,
            lod1_min_ratio=0.72,  # 0.36 * 0.72 = 0.259 >= 0.25 hard floor relative to source!
            lod1_protect_fn=temple_gopuram_protect,
            lod1_protect_weight=16.0,
        )

    # 20. Old Residential Building 4K -> env_old_residential
    p = os.path.join(SRC_DIR, "old_residential_building_4k.glb")
    if os.path.exists(p) and should_run("env_old_residential"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 80)
        prims = extract_primitives_from_subtree(g, b)
        normalize_prims(prims, target_size=(0, 19.5))
        prims = decimate_prims_to_budget(prims, 18000)
        emit_asset("env_old_residential", "building", [{"name": "old_residential", "prims": prims}], mats, texs, samp, imeta, ibytes, "old_residential_building_4k.glb", lod1_budget=6000)

    # 21. Buildings.glb pack (10 buildings -> env_bld_0..9)
    p = os.path.join(SRC_DIR, "buildings.glb")
    if os.path.exists(p) and any(should_run(f"env_bld_{i}") for i in range(12)):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 256, 80)
        nodes = g.get("nodes", [])
        root_n = next((n for n in nodes if n.get("name") == "RootNode"), None)
        if root_n:
            for bi, ch_idx in enumerate(root_n.get("children", [])):
                bname = nodes[ch_idx].get("name", f"bld_{bi}")
                prims = extract_primitives_from_subtree(g, b, [ch_idx])
                if not prims:
                    continue
                normalize_prims(prims)  # already ~16-40m metric!
                emit_asset(f"env_bld_{bi}", "building", [{"name": bname, "prims": prims}], mats, texs, samp, imeta, ibytes, "buildings.glb")

    # 22. Daotown Building Kit -> extract hero buildings & props!
    p = os.path.join(SRC_DIR, "daotown_building_kit.glb")
    if os.path.exists(p) and any(should_run(aid) for aid in ("env_dao_train_station","env_dao_gas_station","env_dao_garage","env_dao_coffeeshop","env_dao_apothecary","env_dao_yellowshop","env_dao_shop","env_dao_bankless","env_dao_factory","env_dao_abandoned","env_dao_water_tower","env_dao_m3tv","env_dao_red","env_dao_phonebox","env_dao_bountyboard","env_dao_generator")):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 256, 78)
        nodes = g.get("nodes", [])
        root_n = next((n for n in nodes if n.get("name") == "GLTF_SceneRootNode"), None)
        dao_targets = {
            "train_station_4": ("env_dao_train_station", 26.0, "landmark"),
            "gas_station_17": ("env_dao_gas_station", 18.0, "landmark"),
            "polySurface1013_Garage_0_8": ("env_dao_garage", 15.0, "landmark"),
            "coffeeshop_3": ("env_dao_coffeeshop", 8.0, "building"),
            "apothecary_2": ("env_dao_apothecary", 11.0, "building"),
            "yellowshop.002_11": ("env_dao_yellowshop", 9.0, "building"),
            "Shop_Shop_0_7": ("env_dao_shop", 10.5, "building"),
            "bankless_building_14": ("env_dao_bankless", 10.0, "building"),
            "factory_1_M_factory_1_0_16": ("env_dao_factory", 22.0, "building"),
            "abandoned_building_6": ("env_dao_abandoned", 16.0, "building"),
            "water_tower_5": ("env_dao_water_tower", 6.5, "prop"),
            "m3tv_0": ("env_dao_m3tv", 14.0, "building"),
            "RED_1": ("env_dao_red", 10.5, "building"),
            "phonebox_10": ("env_dao_phonebox", 1.1, "prop"),
            "bountyboard.001_32": ("env_dao_bountyboard", 2.4, "prop"),
            "Big_Generator_33": ("env_dao_generator", 3.8, "prop"),
        }
        if root_n:
            for ch_idx in root_n.get("children", []):
                nm = nodes[ch_idx].get("name", "")
                if nm in dao_targets:
                    aid, tgt_w, cat = dao_targets[nm]
                    prims = extract_primitives_from_subtree(g, b, [ch_idx])
                    if prims:
                        normalize_prims(prims, target_size=(0, tgt_w))
                        prims = decimate_prims_to_budget(prims, 14000)
                        emit_asset(aid, cat, [{"name": aid, "prims": prims}], mats, texs, samp, imeta, ibytes, "daotown_building_kit.glb")

    # 23. Bridge Road Lowpoly -> env_bridge_arch (align road deck top to Y=0!)
    p = os.path.join(SRC_DIR, "bridge_road_lowpoly_2.glb")
    if os.path.exists(p) and should_run("env_bridge_arch"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b)
        # Measure road_Road_0 maxY so road surface sits exactly at Y=0!
        road_max_y = max(float(pr.pos[:, 1].max()) for pr in prims if "road" in pr.node_name.lower())
        mn, mx = prims_bounds(prims)
        dims = mx - mn
        sc = 110.0 / max(1e-6, float(dims[0]))
        cx = float((mn[0] + mx[0]) * 0.5)
        cz = float((mn[2] + mx[2]) * 0.5)
        apply_matrix_to_prims(prims, np.array([[sc,0,0,-cx*sc],[0,sc,0,-road_max_y*sc],[0,0,sc,-cz*sc],[0,0,0,1]], dtype=np.float64))
        emit_asset("env_bridge_arch", "infrastructure", [{"name": "bridge_arch", "prims": prims}], mats, texs, samp, imeta, ibytes, "bridge_road_lowpoly_2.glb")

    # 24. Modular Bridge Pack -> extract 5 modular bridge segments!
    p = os.path.join(SRC_DIR, "modular_bridge__low_poly__game_ready..glb")
    if os.path.exists(p) and any(should_run(aid) for aid in ("env_mod_bridge_corner","env_mod_bridge_straight","env_mod_bridge_short","env_mod_bridge_junction","env_mod_bridge_ramp")):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        nodes = g.get("nodes", [])
        root_n = next((n for n in nodes if n.get("name") == "GLTF_SceneRootNode"), None)
        mod_names = {
            "Plane_0": "env_mod_bridge_corner",
            "Plane.001_1": "env_mod_bridge_straight",
            "Plane.002_2": "env_mod_bridge_short",
            "Plane.003_3": "env_mod_bridge_junction",
            "Plane.004_4": "env_mod_bridge_ramp",
        }
        if root_n:
            for ch_idx in root_n.get("children", []):
                nm = nodes[ch_idx].get("name", "")
                if nm in mod_names:
                    aid = mod_names[nm]
                    prims = extract_primitives_from_subtree(g, b, [ch_idx])
                    if prims:
                        # Align road top surface (~maxY - 1.6m parapet or Object_5/8/11/14 road surface)
                        mn, mx = prims_bounds(prims)
                        cx = float((mn[0] + mx[0]) * 0.5)
                        cz = float((mn[2] + mx[2]) * 0.5)
                        cy = float(mn[1])
                        apply_matrix_to_prims(prims, np.array([[1,0,0,-cx],[0,1,0,-cy],[0,0,1,-cz],[0,0,0,1]], dtype=np.float64))
                        prims = decimate_prims_to_budget(prims, 8000)
                        emit_asset(aid, "infrastructure", [{"name": aid, "prims": prims}], mats, texs, samp, imeta, ibytes, "modular_bridge__low_poly__game_ready..glb")

    # 25. Tileable Road Tunnel -> env_road_tunnel (give generous 5.2m vertical clearance for buses/trucks)
    p = os.path.join(SRC_DIR, "game-ready_extra_low_poly_tileable_road_tunnel_v.glb")
    if os.path.exists(p) and should_run("env_road_tunnel"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b)
        normalize_prims(prims, target_size=(2, 118.0))
        prims = decimate_prims_to_budget(prims, 22000)
        emit_asset("env_road_tunnel", "infrastructure", [{"name": "road_tunnel", "prims": prims}], mats, texs, samp, imeta, ibytes, "game-ready_extra_low_poly_tileable_road_tunnel_v.glb", lod1_budget=8000)

    # 26. Train Track -> env_train_track (655k -> 10k tris, exact 34.59m tileable segment along Z)
    p = os.path.join(SRC_DIR, "train_track.glb")
    if os.path.exists(p) and should_run("env_train_track"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 256, 80)
        prims = extract_primitives_from_subtree(g, b)
        normalize_prims(prims, target_size=(2, 34.59))
        prims = decimate_prims_to_budget(prims, 10000)
        emit_asset("env_train_track", "railway", [{"name": "train_track", "prims": prims}], mats, texs, samp, imeta, ibytes, "train_track.glb", lod1_budget=3500)

    # 27. Train Track Modular Pack -> env_train_track_yard
    p = os.path.join(SRC_DIR, "train_track_-_modular_pack.glb")
    if os.path.exists(p) and should_run("env_train_track_yard"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
        prims = extract_primitives_from_subtree(g, b)
        normalize_prims(prims, target_size=(0, 96.0))
        prims = decimate_prims_to_budget(prims, 18000)
        emit_asset("env_train_track_yard", "railway", [{"name": "train_track_yard", "prims": prims}], mats, texs, samp, imeta, ibytes, "train_track_-_modular_pack.glb", lod1_budget=6000)

    # 28. ER-9-P Electric Train -> env_electric_train (897k -> 32k LOD0 / 11k LOD1, 83.3m length!)
    p = os.path.join(SRC_DIR, "er-9-p_electric_train.glb")
    if os.path.exists(p) and should_run("env_electric_train"):
        g, b = read_glb(p)
        mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 80)
        prims = extract_primitives_from_subtree(g, b, exclude_patterns=("tumbler_", "interior."))
        normalize_prims(prims, target_size=(2, 72.0))
        prims = decimate_prims_to_budget(prims, 30000)
        # Tag exterior lights/glass cleanly
        body_p, glass_p, light_p = [], [], []
        for pr in prims:
            m_low = mats[pr.mat_idx].get("name", "").lower() if 0 <= pr.mat_idx < len(mats) else ""
            if "glass" in m_low:
                glass_p.append(pr)
            elif "external_lights" in m_low or "light" in m_low:
                light_p.append(pr)
            else:
                body_p.append(pr)
        specs = [{"name": "body_chassis", "prims": body_p}]
        if glass_p: specs.append({"name": "glass_windshield", "prims": glass_p})
        if light_p: specs.append({"name": "headlight_C", "prims": light_p})
        emit_asset("env_electric_train", "railway", specs, mats, texs, samp, imeta, ibytes, "er-9-p_electric_train.glb", lod1_budget=11000)

    if only_ids:
        print(f"[Marina Nights] Partial run (--only) complete; skipping non-selected sources.")
    else:
        # 29. Auto-ingest ANY future `.glb` models placed in `3d models/`!
        for fname in sorted(os.listdir(SRC_DIR)):
            if not fname.endswith(".glb") or fname in USED_SRC_FILES:
                continue
            stem = re.sub(r"[^a-z0-9_]+", "_", fname[:-4].lower()).strip("_")
            aid = f"auto_{stem[:28]}"
            p = os.path.join(SRC_DIR, fname)
            try:
                g, b = read_glb(p)
                mats, texs, samp, imeta, ibytes = optimize_images_and_materials(g, b, 512, 82)
                prims = extract_primitives_from_subtree(g, b)
                if not prims:
                    continue
                low_f = fname.lower()
                if any(k in low_f for k in ("car", "truck", "bus", "van", "auto", "taxi", "sedan", "coupe")):
                    normalize_prims(prims, target_size=(2, 4.30))
                    prims = decimate_prims_to_budget(prims, 18000)
                    specs = build_car_node_specs(prims, mats)
                    emit_asset(aid, "vehicle", specs, mats, texs, samp, imeta, ibytes, fname, lod1_budget=6000)
                elif any(k in low_f for k in ("bike", "moto", "scooter")):
                    normalize_prims(prims, target_size=(2, 2.10))
                    prims = decimate_prims_to_budget(prims, 15000)
                    emit_asset(aid, "vehicle", [{"name": "body_chassis", "prims": prims}], mats, texs, samp, imeta, ibytes, fname, lod1_budget=5000)
                elif any(k in low_f for k in ("gun", "rifle", "pistol", "sword", "knife", "dagger", "weapon")):
                    normalize_prims(prims, target_size=(0, 0.75), center_xz=True)
                    prims = decimate_prims_to_budget(prims, 10000)
                    emit_asset(aid, "weapon", [{"name": aid, "prims": prims}], mats, texs, samp, imeta, ibytes, fname)
                else:
                    normalize_prims(prims, target_size=(0, 14.0))
                    prims = decimate_prims_to_budget(prims, 18000)
                    emit_asset(aid, "building", [{"name": aid, "prims": prims}], mats, texs, samp, imeta, ibytes, fname, lod1_budget=6000)
            except Exception as exc:
                print(f"  [WARN] Auto-ingest failed for {fname}: {exc}", file=sys.stderr)

    manifest = {
        "version": 1,
        "unitsPerMeter": 13.5,
        "orientation": "Y-up, +Z forward, ground-pivoted (weapons +X forward)",
        "sourceCount": len(USED_SRC_FILES),
        "assets": MANIFEST_ENTRIES,
    }
    with open(MANIFEST_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    elapsed = time.time() - t0
    print(f"[Marina Nights] Done! Processed {len(USED_SRC_FILES)} source GLBs into {len(MANIFEST_ENTRIES)} optimized assets in {elapsed:.1f}s -> {MANIFEST_PATH}")


if __name__ == "__main__":
    only_arg = None
    for a in sys.argv[1:]:
        if a.startswith("--only="):
            only_arg = {s.strip() for s in a.split("=", 1)[1].split(",") if s.strip()}
    process_all(only_arg)
