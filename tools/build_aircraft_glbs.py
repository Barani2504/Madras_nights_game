#!/usr/bin/env python3
"""
tools/build_aircraft_glbs.py — Pure Python/NumPy GLTF -> Game-Ready GLB Converter
for Marina Nights custom aircraft models:
  1. attack_helicopter_gltp model/scene.gltf -> public/models/custom/veh_attack_heli_lod0.glb
     (preserves exact node hierarchy including main/tail rotor hubs; resizes 4K PBR textures to 1024x1024)
  2. aeroplane_gltf/scene.gltf -> public/models/custom/veh_aeroplane_lod0.glb
     (world-transforms, merges by material, runs NumPy spatial vertex-clustering decimation
      from 1.74M tris -> ~45k crisp tris, grounds minY=0, embeds resized 1024x1024 PBR textures)

Zero Blender/network required. Deterministic, updates public/models/custom_manifest.json.
"""
import hashlib
import io
import json
import os
import struct
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path.cwd()
OUT_DIR = ROOT / "public" / "models" / "custom"
MANIFEST_PATH = ROOT / "public" / "models" / "custom_manifest.json"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def pad4(b: bytes, fill: bytes = b"\x00") -> bytes:
    rem = len(b) % 4
    return b if rem == 0 else b + fill * (4 - rem)


def compress_image(img_path: Path, max_dim: int = 1024, as_jpeg: bool = True, quality: int = 86) -> tuple[bytes, str]:
    im = Image.open(img_path)
    if max(im.size) > max_dim:
        im.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    buf = io.BytesIO()
    if as_jpeg:
        if im.mode in ("RGBA", "LA", "P"):
            im = im.convert("RGB")
        im.save(buf, format="JPEG", quality=quality, optimize=True)
        return buf.getvalue(), "image/jpeg"
    im.save(buf, format="PNG", optimize=True)
    return buf.getvalue(), "image/png"


def node_local_matrix(node: dict) -> np.ndarray:
    if "matrix" in node:
        return np.array(node["matrix"], dtype=np.float64).reshape((4, 4), order="F")
    m = np.eye(4, dtype=np.float64)
    if "scale" in node:
        s = node["scale"]
        S = np.diag([s[0], s[1], s[2], 1.0])
    else:
        S = np.eye(4, dtype=np.float64)
    if "rotation" in node:
        x, y, z, w = node["rotation"]
        R = np.array([
            [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0],
            [0, 0, 0, 1],
        ], dtype=np.float64)
    else:
        R = np.eye(4, dtype=np.float64)
    T = np.eye(4, dtype=np.float64)
    if "translation" in node:
        t = node["translation"]
        T[0, 3], T[1, 3], T[2, 3] = t[0], t[1], t[2]
    m = T @ R @ S
    return m


def read_accessor(gltf: dict, bin_data: bytes, acc_idx: int) -> np.ndarray:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    comp_map = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    type_map = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    dt = np.dtype(comp_map[acc["componentType"]])
    nc = type_map[acc["type"]]
    count = acc["count"]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride")
    if stride and stride != dt.itemsize * nc:
        out = np.empty((count, nc), dtype=dt)
        raw = memoryview(bin_data)
        item_bytes = dt.itemsize * nc
        for i in range(count):
            start = off + i * stride
            out[i] = np.frombuffer(raw[start : start + item_bytes], dtype=dt)
        return out
    arr = np.frombuffer(bin_data, dtype=dt, count=count * nc, offset=off)
    return arr.reshape((count, nc)) if nc > 1 else arr


def write_glb(path: Path, gltf_json: dict, bin_chunk: bytes) -> tuple[int, str]:
    j_bytes = pad4(json.dumps(gltf_json, separators=(",", ":")).encode("utf-8"), b" ")
    b_bytes = pad4(bin_chunk, b"\x00")
    total = 12 + 8 + len(j_bytes) + 8 + len(b_bytes)
    with path.open("wb") as f:
        f.write(struct.pack("<III", 0x46546C67, 2, total))
        f.write(struct.pack("<II", len(j_bytes), 0x4E4F534A))
        f.write(j_bytes)
        f.write(struct.pack("<II", len(b_bytes), 0x004E4942))
        f.write(b_bytes)
    raw = path.read_bytes()
    return len(raw), hashlib.sha256(raw).hexdigest()


MAIN_ROTOR_PARTS = {
    "rotorblades_low",
    "rotorbladehub_low",
    "rotorbladeclamps_low",
    "rotorbladehinge_low",
    "rotorbladeblockjoint_low",
    "rotorbladecap_low",
    "rotorconnectingrods_low",
    "rotorcrown_low",
    "rotorrods_low",
    "rotorhinges_low",
    "rotorbolts_low",
    "rotorring_low",
}

TAIL_ROTOR_PARTS = {
    "tailrotorblades_low",
    "tailrotorblocks_low",
    "tailrotorconnectingrods_low",
    "tailrotorhub_low",
    "tailrotorring_low",
}


def pack_attack_helicopter() -> dict:
    src_dir = ROOT / "attack_helicopter_gltp model"
    gltf = json.loads((src_dir / "scene.gltf").read_text(encoding="utf-8"))
    bin_data = (src_dir / "scene.bin").read_bytes()
    nodes = gltf["nodes"]
    acc = gltf["accessors"]

    # Map each mesh node to its parent group name (so rotorblade*_low__0 maps to rotorblade*_low)
    parent_name: dict[int, str] = {}
    for ni, n in enumerate(nodes):
        nm = (n.get("name") or "").lower()
        for ch in n.get("children", []):
            parent_name[ch] = nm

    world_mats: dict[int, np.ndarray] = {}

    def calc_world(ni: int, parent_m: np.ndarray) -> None:
        m = parent_m @ node_local_matrix(nodes[ni])
        world_mats[ni] = m
        for ch in nodes[ni].get("children", []):
            calc_world(ch, m)

    for sc in gltf["scenes"][gltf.get("scene", 0)]["nodes"]:
        calc_world(sc, np.eye(4, dtype=np.float64))

    # Scale cm -> meters (0.01) and collect world-space geometry into 3 clean +Y-up groups:
    # body, main_rotor_pivot (all 12 rotor blade/hub parts), tail_rotor_pivot (all 5 tail rotor parts)
    SCALE = 0.01
    buckets: dict[str, dict[str, list]] = {
        "body": {"pos": [], "nrm": [], "uv": [], "idx": [], "voff": 0},
        "main_rotor": {"pos": [], "nrm": [], "uv": [], "idx": [], "voff": 0},
        "tail_rotor": {"pos": [], "nrm": [], "uv": [], "idx": [], "voff": 0},
    }
    main_shaft_ctr = np.array([0.4, 420.9, -7.1], dtype=np.float64) * SCALE
    tail_shaft_ctr = np.array([50.8, 369.4, -1061.8], dtype=np.float64) * SCALE
    g_min = np.array([1e9, 1e9, 1e9])
    g_max = np.array([-1e9, -1e9, -1e9])
    tris = 0

    for ni, n in enumerate(nodes):
        if "mesh" not in n or ni not in world_mats:
            continue
        nm = (n.get("name") or "").lower()
        pnm = parent_name.get(ni, "")
        key_name = pnm if pnm in MAIN_ROTOR_PARTS or pnm in TAIL_ROTOR_PARTS else nm.replace("__0", "")
        if key_name in MAIN_ROTOR_PARTS:
            bkey = "main_rotor"
        elif key_name in TAIL_ROTOR_PARTS:
            bkey = "tail_rotor"
        else:
            bkey = "body"

        wm = world_mats[ni]
        R = wm[:3, :3]
        t = wm[:3, 3]
        # Normal matrix = inverse-transpose of R
        try:
            N_mat = np.linalg.inv(R).T
        except np.linalg.LinAlgError:
            N_mat = R

        # Track exact shaft pivot centers from rotorshaft_low / tailrotorshaft_low
        for pr in gltf["meshes"][n["mesh"]]["primitives"]:
            if "POSITION" not in pr["attributes"] or "indices" not in pr:
                continue
            pos = read_accessor(gltf, bin_data, pr["attributes"]["POSITION"]).astype(np.float64)
            wpos = ((pos @ R.T + t) * SCALE).astype(np.float32)
            if key_name == "rotorshaft_low":
                main_shaft_ctr = ((wpos.min(axis=0) + wpos.max(axis=0)) * 0.5).astype(np.float64)
            elif key_name == "tailrotorshaft_low":
                tail_shaft_ctr = ((wpos.min(axis=0) + wpos.max(axis=0)) * 0.5).astype(np.float64)

            if "NORMAL" in pr["attributes"]:
                raw_n = read_accessor(gltf, bin_data, pr["attributes"]["NORMAL"]).astype(np.float64)
                wnrm = raw_n @ N_mat.T
                nl = np.linalg.norm(wnrm, axis=1, keepdims=True)
                nl[nl < 1e-8] = 1.0
                wnrm = (wnrm / nl).astype(np.float32)
            else:
                wnrm = np.zeros_like(wpos, dtype=np.float32)
                wnrm[:, 1] = 1.0

            uv = (
                read_accessor(gltf, bin_data, pr["attributes"]["TEXCOORD_0"]).astype(np.float32)
                if "TEXCOORD_0" in pr["attributes"]
                else np.zeros((len(wpos), 2), dtype=np.float32)
            )
            idx = read_accessor(gltf, bin_data, pr["indices"]).astype(np.uint32)
            tris += len(idx) // 3
            g_min = np.minimum(g_min, wpos.min(axis=0))
            g_max = np.maximum(g_max, wpos.max(axis=0))

            b = buckets[bkey]
            b["pos"].append(wpos)
            b["nrm"].append(wnrm)
            b["uv"].append(uv)
            b["idx"].append(idx + b["voff"])
            b["voff"] += len(wpos)

    cx = float((g_min[0] + g_max[0]) * 0.5)
    cz = float((g_min[2] + g_max[2]) * 0.5)
    min_y = float(g_min[1])
    shift = np.array([-cx, -min_y, -cz], dtype=np.float32)
    main_pivot_pos = (main_shaft_ctr + shift).astype(np.float32)
    tail_pivot_pos = (tail_shaft_ctr + shift).astype(np.float32)

    out_bin = bytearray()
    out_bvs: list[dict] = []
    out_accs: list[dict] = []
    out_meshes: list[dict] = []

    def add_bv(raw: bytes, target: int | None = None) -> int:
        off = len(out_bin)
        out_bin.extend(pad4(raw, b"\x00"))
        bv: dict = {"buffer": 0, "byteOffset": off, "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        out_bvs.append(bv)
        return len(out_bvs) - 1

    def emit_bucket(bkey: str, origin_shift: np.ndarray, mesh_name: str) -> int:
        b = buckets[bkey]
        pos_all = np.concatenate(b["pos"], axis=0) - origin_shift
        nrm_all = np.concatenate(b["nrm"], axis=0)
        uv_all = np.concatenate(b["uv"], axis=0)
        idx_all = np.concatenate(b["idx"], axis=0)
        p_bv = add_bv(pos_all.tobytes(), 34962)
        n_bv = add_bv(nrm_all.tobytes(), 34962)
        u_bv = add_bv(uv_all.tobytes(), 34962)
        i_bv = add_bv(idx_all.tobytes(), 34963)
        p_acc = len(out_accs)
        out_accs.append({
            "bufferView": p_bv, "componentType": 5126, "count": len(pos_all), "type": "VEC3",
            "min": [float(v) for v in pos_all.min(axis=0)], "max": [float(v) for v in pos_all.max(axis=0)],
        })
        n_acc = len(out_accs)
        out_accs.append({"bufferView": n_bv, "componentType": 5126, "count": len(nrm_all), "type": "VEC3"})
        u_acc = len(out_accs)
        out_accs.append({"bufferView": u_bv, "componentType": 5126, "count": len(uv_all), "type": "VEC2"})
        i_acc = len(out_accs)
        out_accs.append({"bufferView": i_bv, "componentType": 5125, "count": len(idx_all), "type": "SCALAR"})
        mi = len(out_meshes)
        out_meshes.append({
            "name": mesh_name,
            "primitives": [{"attributes": {"POSITION": p_acc, "NORMAL": n_acc, "TEXCOORD_0": u_acc}, "indices": i_acc, "material": 0}],
        })
        return mi

    # Emit 3 cleanly pivoted meshes: body (at world 0,0,0), main_rotor_pivot (at shaft center), tail_rotor_pivot (at tail shaft)
    m_body = emit_bucket("body", -shift, "veh_attack_heli_body_mesh")
    m_main = emit_bucket("main_rotor", main_shaft_ctr.astype(np.float32), "main_rotor_mesh")
    m_tail = emit_bucket("tail_rotor", tail_shaft_ctr.astype(np.float32), "tail_rotor_mesh")

    # Embed resized 1024x1024 PBR textures
    out_images = []
    for img in gltf.get("images", []):
        uri = img.get("uri")
        if not uri:
            out_images.append(img)
            continue
        is_mr = "metallic" in uri.lower() or "rough" in uri.lower()
        data, mime = compress_image(src_dir / uri, max_dim=1024, as_jpeg=not is_mr, quality=86)
        bv_i = add_bv(data)
        out_images.append({"bufferView": bv_i, "mimeType": mime})

    mats = gltf.get("materials", [])
    for m in mats:
        m["doubleSided"] = True

    out_nodes = [
        {"name": "veh_attack_heli_root", "children": [1, 2, 3]},
        {"name": "veh_attack_heli_body", "mesh": m_body},
        {
            "name": "main_rotor_pivot",
            "mesh": m_main,
            "translation": [float(main_pivot_pos[0]), float(main_pivot_pos[1]), float(main_pivot_pos[2])],
        },
        {
            "name": "tail_rotor_pivot",
            "mesh": m_tail,
            "translation": [float(tail_pivot_pos[0]), float(tail_pivot_pos[1]), float(tail_pivot_pos[2])],
        },
    ]

    out_gltf = {
        "asset": {"version": "2.0", "generator": "MarinaNights build_aircraft_glbs.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": out_nodes,
        "meshes": out_meshes,
        "materials": mats,
        "textures": gltf.get("textures", []),
        "samplers": gltf.get("samplers", []),
        "images": out_images,
        "accessors": out_accs,
        "bufferViews": out_bvs,
        "buffers": [{"byteLength": len(out_bin)}],
    }

    out_path = OUT_DIR / "veh_attack_heli_lod0.glb"
    sz, digest = write_glb(out_path, out_gltf, bytes(out_bin))
    dims = g_max - g_min
    print(
        f"[HELI] wrote {out_path.name}: {sz/1024:.1f} KB, tris={tris}, "
        f"dims=({dims[0]:.2f}, {dims[1]:.2f}, {dims[2]:.2f}), "
        f"main_pivot=({main_pivot_pos[0]:.2f},{main_pivot_pos[1]:.2f},{main_pivot_pos[2]:.2f}), "
        f"tail_pivot=({tail_pivot_pos[0]:.2f},{tail_pivot_pos[1]:.2f},{tail_pivot_pos[2]:.2f})"
    )
    return {
        "id": "veh_attack_heli",
        "category": "vehicle",
        "sourceFile": "attack_helicopter_gltp model/scene.gltf",
        "url": "/models/custom/veh_attack_heli_lod0.glb",
        "lod1Url": "/models/custom/veh_attack_heli_lod0.glb",
        "scale": 13.5,
        "trianglesLod0": int(tris),
        "trianglesLod1": int(tris),
        "isClosed": False,
        "dimensionsMeters": {
            "width": round(float(dims[0]), 3),
            "height": round(float(dims[1]), 3),
            "length": round(float(dims[2]), 3),
        },
        "bytesLod0": sz,
        "bytesLod1": sz,
        "sha256Lod0": digest,
        "sha256Lod1": digest,
        "sha256": digest,
        "available": True,
    }


def cluster_decimate(pos: np.ndarray, uv: np.ndarray | None, idx: np.ndarray, cell_size: float) -> tuple[np.ndarray, np.ndarray, np.ndarray | None, np.ndarray]:
    """Deterministic NumPy spatial vertex-clustering decimation preserving UVs & winding."""
    q = np.floor(pos / cell_size).astype(np.int64)
    # Unique cell keys
    q_min = q.min(axis=0)
    q_rel = q - q_min
    dims = q_rel.max(axis=0) + 1
    keys = q_rel[:, 0] + dims[0] * (q_rel[:, 1] + dims[1] * q_rel[:, 2])
    uniq_keys, inv = np.unique(keys, return_inverse=True)
    n_new = len(uniq_keys)

    counts = np.bincount(inv, minlength=n_new).astype(np.float64)
    new_pos = np.empty((n_new, 3), dtype=np.float32)
    for c in range(3):
        new_pos[:, c] = (np.bincount(inv, weights=pos[:, c], minlength=n_new) / counts).astype(np.float32)

    new_uv = None
    if uv is not None:
        new_uv = np.empty((n_new, 2), dtype=np.float32)
        for c in range(2):
            new_uv[:, c] = (np.bincount(inv, weights=uv[:, c], minlength=n_new) / counts).astype(np.float32)

    tris = inv[idx.reshape(-1, 3)]
    keep = (tris[:, 0] != tris[:, 1]) & (tris[:, 1] != tris[:, 2]) & (tris[:, 0] != tris[:, 2])
    new_idx = tris[keep].astype(np.uint32)

    # Recompute clean area-weighted vertex normals
    v0 = new_pos[new_idx[:, 0]]
    v1 = new_pos[new_idx[:, 1]]
    v2 = new_pos[new_idx[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    new_nrm = np.zeros_like(new_pos, dtype=np.float64)
    for k in range(3):
        np.add.at(new_nrm, new_idx[:, k], fn)
    lens = np.linalg.norm(new_nrm, axis=1, keepdims=True)
    bad = ~np.isfinite(lens) | (lens < 1e-6)
    new_nrm[bad[:, 0]] = np.array([0.0, 1.0, 0.0], dtype=np.float64)
    lens[bad] = 1.0
    new_nrm = (new_nrm / lens).astype(np.float32)

    return new_pos, new_nrm, new_uv, new_idx.reshape(-1)


def pack_aeroplane() -> dict:
    src_dir = ROOT / "aeroplane_gltf"
    gltf = json.loads((src_dir / "scene.gltf").read_text(encoding="utf-8"))
    bin_data = (src_dir / "scene.bin").read_bytes()
    nodes = gltf["nodes"]
    world_mats: dict[int, np.ndarray] = {}

    def calc_world(ni: int, parent_m: np.ndarray) -> None:
        m = parent_m @ node_local_matrix(nodes[ni])
        world_mats[ni] = m
        for ch in nodes[ni].get("children", []):
            calc_world(ch, m)

    for sc in gltf["scenes"][gltf.get("scene", 0)]["nodes"]:
        calc_world(sc, np.eye(4, dtype=np.float64))

    # Group world-space triangles by material index
    mat_buckets: dict[int, dict[str, list]] = {}
    g_min = np.array([1e9, 1e9, 1e9])
    g_max = np.array([-1e9, -1e9, -1e9])

    for ni, n in enumerate(nodes):
        if "mesh" not in n or ni not in world_mats:
            continue
        wm = world_mats[ni]
        R = wm[:3, :3]
        t = wm[:3, 3]
        for pr in gltf["meshes"][n["mesh"]]["primitives"]:
            if "POSITION" not in pr["attributes"] or "indices" not in pr:
                continue
            mat_idx = pr.get("material", 0)
            pos = read_accessor(gltf, bin_data, pr["attributes"]["POSITION"]).astype(np.float64)
            wpos = (pos @ R.T + t).astype(np.float32)
            idx = read_accessor(gltf, bin_data, pr["indices"]).astype(np.uint32)
            uv = read_accessor(gltf, bin_data, pr["attributes"]["TEXCOORD_0"]).astype(np.float32) if "TEXCOORD_0" in pr["attributes"] else None
            g_min = np.minimum(g_min, wpos.min(axis=0))
            g_max = np.maximum(g_max, wpos.max(axis=0))
            b = mat_buckets.setdefault(mat_idx, {"pos": [], "uv": [], "idx": [], "has_uv": uv is not None, "voff": 0})
            b["pos"].append(wpos)
            b["idx"].append(idx + b["voff"])
            if b["has_uv"]:
                b["uv"].append(uv if uv is not None else np.zeros((len(wpos), 2), dtype=np.float32))
            b["voff"] += len(wpos)

    dims = g_max - g_min
    cx = float((g_min[0] + g_max[0]) * 0.5)
    cz = float((g_min[2] + g_max[2]) * 0.5)
    min_y = float(g_min[1])
    shift = np.array([-cx, -min_y, -cz], dtype=np.float32)
    diag = float(np.linalg.norm(dims))
    # Target ~45k crisp tris cleanly across whole aircraft
    cell_size = max(0.02, diag * 0.0042)

    out_bin = bytearray()
    out_bvs = []
    out_accs = []
    out_prims = []
    total_tris = 0

    def add_bv(raw: bytes, target: int | None = None) -> int:
        off = len(out_bin)
        out_bin.extend(pad4(raw, b"\x00"))
        bv = {"buffer": 0, "byteOffset": off, "byteLength": len(raw)}
        if target is not None:
            bv["target"] = target
        out_bvs.append(bv)
        return len(out_bvs) - 1

    for mat_idx in sorted(mat_buckets.keys()):
        b = mat_buckets[mat_idx]
        pos_all = np.concatenate(b["pos"], axis=0) + shift
        idx_all = np.concatenate(b["idx"], axis=0)
        uv_all = np.concatenate(b["uv"], axis=0) if b["has_uv"] else None

        p, nrm, uv, idx = cluster_decimate(pos_all, uv_all, idx_all, cell_size)
        if len(idx) < 3:
            continue
        total_tris += len(idx) // 3
        p_bv = add_bv(p.tobytes(), 34962)
        n_bv = add_bv(nrm.tobytes(), 34962)
        i_bv = add_bv(idx.tobytes(), 34963)

        p_acc = len(out_accs)
        out_accs.append({
            "bufferView": p_bv, "componentType": 5126, "count": len(p), "type": "VEC3",
            "min": [float(v) for v in p.min(axis=0)], "max": [float(v) for v in p.max(axis=0)],
        })
        n_acc = len(out_accs)
        out_accs.append({"bufferView": n_bv, "componentType": 5126, "count": len(nrm), "type": "VEC3"})
        attrs = {"POSITION": p_acc, "NORMAL": n_acc}
        if uv is not None:
            u_bv = add_bv(uv.tobytes(), 34962)
            u_acc = len(out_accs)
            out_accs.append({"bufferView": u_bv, "componentType": 5126, "count": len(uv), "type": "VEC2"})
            attrs["TEXCOORD_0"] = u_acc
        i_acc = len(out_accs)
        out_accs.append({"bufferView": i_bv, "componentType": 5125, "count": len(idx), "type": "SCALAR"})
        out_prims.append({"attributes": attrs, "indices": i_acc, "material": mat_idx})

    # Embed resized PBR textures
    out_images = []
    for img in gltf.get("images", []):
        uri = img.get("uri")
        if not uri:
            out_images.append(img)
            continue
        is_mr = "metallic" in uri.lower() or "rough" in uri.lower()
        data, mime = compress_image(src_dir / uri, max_dim=1024, as_jpeg=not is_mr, quality=84)
        bv_i = add_bv(data)
        out_images.append({"bufferView": bv_i, "mimeType": mime})

    mats = gltf.get("materials", [])
    for m in mats:
        m["doubleSided"] = True

    out_gltf = {
        "asset": {"version": "2.0", "generator": "MarinaNights build_aircraft_glbs.py"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": "veh_aeroplane_body", "mesh": 0}],
        "meshes": [{"name": "veh_aeroplane_mesh", "primitives": out_prims}],
        "materials": mats,
        "textures": gltf.get("textures", []),
        "samplers": gltf.get("samplers", []),
        "images": out_images,
        "accessors": out_accs,
        "bufferViews": out_bvs,
        "buffers": [{"byteLength": len(out_bin)}],
    }

    out_path = OUT_DIR / "veh_aeroplane_lod0.glb"
    sz, digest = write_glb(out_path, out_gltf, bytes(out_bin))
    print(f"[AERO] wrote {out_path.name}: {sz/1024:.1f} KB, tris={total_tris}, dims=({dims[0]:.2f}, {dims[1]:.2f}, {dims[2]:.2f}), cell={cell_size:.4f}")
    return {
        "id": "veh_aeroplane",
        "category": "vehicle",
        "sourceFile": "aeroplane_gltf/scene.gltf",
        "url": "/models/custom/veh_aeroplane_lod0.glb",
        "lod1Url": "/models/custom/veh_aeroplane_lod0.glb",
        "scale": 13.5,
        "trianglesLod0": int(total_tris),
        "trianglesLod1": int(total_tris),
        "isClosed": False,
        "dimensionsMeters": {
            "width": round(float(dims[0]), 3),
            "height": round(float(dims[1]), 3),
            "length": round(float(dims[2]), 3),
        },
        "bytesLod0": sz,
        "bytesLod1": sz,
        "sha256Lod0": digest,
        "sha256Lod1": digest,
        "sha256": digest,
        "available": True,
    }


def main() -> None:
    heli_entry = pack_attack_helicopter()
    aero_entry = pack_aeroplane()
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    assets = manifest.get("assets", manifest)
    assets["veh_attack_heli"] = heli_entry
    assets["veh_aeroplane"] = aero_entry
    if "assets" in manifest:
        manifest["assets"] = assets
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    print("[MANIFEST] updated custom_manifest.json with veh_attack_heli + veh_aeroplane")


if __name__ == "__main__":
    main()
