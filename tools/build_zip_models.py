#!/usr/bin/env python3
"""
tools/build_zip_models.py — Pure Python/NumPy/Pillow Zip GLTF -> Game-Ready GLB Pipeline

Reads the 13 Chennai-compatible 3D model zip archives directly from the workspace root,
flattens world transforms (rest pose for skinned rigs), converts deprecated
`KHR_materials_pbrSpecularGlossiness` materials to standard `pbrMetallicRoughness`,
grounds minY=0 & centers X/Z=0, scales to authentic real-world meters, decimates
high-poly models with deterministic spatial vertex clustering, compresses oversized
textures, emits lean GLB 2.0 binaries to `public/models/custom/`, and updates
`public/models/custom_manifest.json`.

Skipped archives (documented explicitly):
  - city_roads.zip: single tiny sample road tile; 23,261 real OSM roads already use swept ribbons.
  - the_city_within_the_stars.zip: 130 MB scene.bin / 2.12M-tri sci-fi pack, wrong theme & budget.

Zero Blender/network required. Deterministic.
"""
import hashlib
import io
import json
import struct
import zipfile
from pathlib import Path
from typing import Optional
import numpy as np
from PIL import Image

ROOT = Path.cwd()
OUT_DIR = ROOT / "public" / "models" / "custom"
MANIFEST_PATH = ROOT / "public" / "models" / "custom_manifest.json"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def pad4(b: bytes, fill: bytes = b"\x00") -> bytes:
    rem = len(b) % 4
    return b if rem == 0 else b + fill * (4 - rem)


def node_local_matrix(node: dict) -> np.ndarray:
    if "matrix" in node:
        return np.array(node["matrix"], dtype=np.float64).reshape((4, 4), order="F")
    s = node.get("scale", [1.0, 1.0, 1.0])
    S = np.diag([float(s[0]), float(s[1]), float(s[2]), 1.0])
    x, y, z, w = [float(v) for v in node.get("rotation", [0.0, 0.0, 0.0, 1.0])]
    R = np.array([
        [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 0.0],
        [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 0.0],
        [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), 0.0],
        [0.0, 0.0, 0.0, 1.0],
    ], dtype=np.float64)
    t = node.get("translation", [0.0, 0.0, 0.0])
    T = np.eye(4, dtype=np.float64)
    T[0, 3], T[1, 3], T[2, 3] = float(t[0]), float(t[1]), float(t[2])
    return T @ R @ S


def read_accessor(gltf: dict, buffers: list[bytes], acc_idx: int) -> np.ndarray:
    acc = gltf["accessors"][acc_idx]
    bv = gltf["bufferViews"][acc["bufferView"]]
    buf_data = buffers[bv.get("buffer", 0)]
    comp_map = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
    type_map = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}
    dt = np.dtype(comp_map[acc["componentType"]])
    nc = type_map[acc["type"]]
    count = acc["count"]
    off = bv.get("byteOffset", 0) + acc.get("byteOffset", 0)
    stride = bv.get("byteStride")
    if stride and stride != dt.itemsize * nc:
        out = np.empty((count, nc), dtype=dt)
        raw = memoryview(buf_data)
        item_bytes = dt.itemsize * nc
        for i in range(count):
            start = off + i * stride
            out[i] = np.frombuffer(raw[start : start + item_bytes], dtype=dt)
        return out
    arr = np.frombuffer(buf_data, dtype=dt, count=count * nc, offset=off)
    return arr.reshape((count, nc)) if nc > 1 else arr


def compute_normals(pos: np.ndarray, idx: np.ndarray) -> np.ndarray:
    tris = idx.reshape(-1, 3)
    v0 = pos[tris[:, 0]]
    v1 = pos[tris[:, 1]]
    v2 = pos[tris[:, 2]]
    fn = np.cross(v1 - v0, v2 - v0)
    nrm = np.zeros_like(pos, dtype=np.float64)
    for k in range(3):
        np.add.at(nrm, tris[:, k], fn)
    lens = np.linalg.norm(nrm, axis=1, keepdims=True)
    bad = ~np.isfinite(lens) | (lens < 1e-8)
    nrm[bad[:, 0]] = np.array([0.0, 1.0, 0.0], dtype=np.float64)
    lens[bad] = 1.0
    nrm = (nrm / lens).astype(np.float32)
    nrm[~np.isfinite(nrm)] = 0.0
    return nrm


def cluster_decimate(
    pos: np.ndarray,
    uv: Optional[np.ndarray],
    idx: np.ndarray,
    cell_size: float,
) -> tuple[np.ndarray, np.ndarray, Optional[np.ndarray], np.ndarray]:
    q = np.floor(pos / cell_size).astype(np.int64)
    q_min = q.min(axis=0)
    q_rel = q - q_min
    dims = q_rel.max(axis=0) + 1
    # Use int64-safe hashing tuple if grid spans too wide
    if int(dims[0]) * int(dims[1]) * int(dims[2]) < 2**58:
        keys = q_rel[:, 0] + dims[0] * (q_rel[:, 1] + dims[1] * q_rel[:, 2])
        uniq_keys, inv = np.unique(keys, return_inverse=True)
        n_new = len(uniq_keys)
    else:
        _, inv = np.unique(q_rel, axis=0, return_inverse=True)
        n_new = int(inv.max()) + 1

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
    if len(new_idx) == 0:
        return pos.astype(np.float32), compute_normals(pos, idx), uv.astype(np.float32) if uv is not None else None, idx.astype(np.uint32)
    new_nrm = compute_normals(new_pos, new_idx.reshape(-1))
    return new_pos, new_nrm, new_uv, new_idx.reshape(-1)


def compress_zip_image(raw_bytes: bytes, uri: str, max_dim: int = 1024, quality: int = 82) -> tuple[bytes, str]:
    im = Image.open(io.BytesIO(raw_bytes))
    if max(im.size) > max_dim:
        im.thumbnail((max_dim, max_dim), Image.Resampling.LANCZOS)
    lower = uri.lower()
    has_alpha = im.mode in ("RGBA", "LA") and (
        im.getextrema()[-1][0] < 250 if im.mode in ("RGBA", "LA") else False
    )
    keep_png = (
        has_alpha
        or "metallic" in lower
        or "rough" in lower
        or "normal" in lower
        or "occlusion" in lower
        or "transmission" in lower
    )
    buf = io.BytesIO()
    if keep_png:
        if im.mode not in ("RGB", "RGBA", "L", "LA"):
            im = im.convert("RGBA" if has_alpha else "RGB")
        im.save(buf, format="PNG", optimize=True)
        return buf.getvalue(), "image/png"
    if im.mode != "RGB":
        im = im.convert("RGB")
    im.save(buf, format="JPEG", quality=quality, optimize=True)
    return buf.getvalue(), "image/jpeg"


def sanitize_material(m: dict) -> dict:
    out: dict = {}
    if "name" in m:
        out["name"] = m["name"]
    if "doubleSided" in m:
        out["doubleSided"] = bool(m["doubleSided"])
    else:
        out["doubleSided"] = True
    if "alphaMode" in m:
        out["alphaMode"] = m["alphaMode"]
    if "alphaCutoff" in m:
        out["alphaCutoff"] = m["alphaCutoff"]
    if "emissiveFactor" in m:
        out["emissiveFactor"] = m["emissiveFactor"]
    if "emissiveTexture" in m:
        out["emissiveTexture"] = m["emissiveTexture"]
    if "normalTexture" in m:
        out["normalTexture"] = m["normalTexture"]
    if "occlusionTexture" in m:
        out["occlusionTexture"] = m["occlusionTexture"]

    exts = m.get("extensions", {})
    if "pbrMetallicRoughness" in m:
        pbr = dict(m["pbrMetallicRoughness"])
        # Clamp mirror-like roughness so nothing turns black without IBL
        if pbr.get("roughnessFactor", 0.65) < 0.12:
            pbr["roughnessFactor"] = 0.25
        out["pbrMetallicRoughness"] = pbr
    elif "KHR_materials_pbrSpecularGlossiness" in exts:
        sg = exts["KHR_materials_pbrSpecularGlossiness"]
        pbr = {}
        if "diffuseFactor" in sg:
            pbr["baseColorFactor"] = sg["diffuseFactor"]
        if "diffuseTexture" in sg:
            pbr["baseColorTexture"] = sg["diffuseTexture"]
        gloss = float(sg.get("glossinessFactor", 0.35))
        pbr["roughnessFactor"] = float(max(0.18, min(0.95, 1.0 - gloss)))
        pbr["metallicFactor"] = 0.08
        out["pbrMetallicRoughness"] = pbr
    else:
        out["pbrMetallicRoughness"] = {
            "baseColorFactor": [0.78, 0.76, 0.72, 1.0],
            "metallicFactor": 0.05,
            "roughnessFactor": 0.78,
        }
    return out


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


def process_zip_asset(spec: dict) -> dict:
    zip_path = ROOT / spec["zip"]
    asset_id = spec["id"]
    target_tris: Optional[int] = spec.get("targetTris")
    max_tex: int = spec.get("maxTex", 1024)
    scale_axis: str = spec.get("scaleAxis", "height")  # 'height' | 'length' | 'keep'
    target_m: Optional[float] = spec.get("targetMeters")
    orient_longest_z: bool = spec.get("orientLongestZ", False)
    rot_y_deg: float = spec.get("rotYDeg", 0.0)
    skip_nodes: tuple[str, ...] = tuple(k.lower() for k in spec.get("skipNodeKeywords", ()))

    with zipfile.ZipFile(zip_path) as zf:
        names = zf.namelist()
        gltf_name = next(n for n in names if n.endswith(".gltf"))
        gltf_dir = str(Path(gltf_name).parent).replace("\\", "/")
        if gltf_dir == ".":
            gltf_dir = ""

        def read_zip_rel(uri: str) -> bytes:
            full = f"{gltf_dir}/{uri}".lstrip("/") if gltf_dir else uri
            return zf.read(full)

        gltf = json.loads(zf.read(gltf_name).decode("utf-8"))
        buffers = [read_zip_rel(b["uri"]) for b in gltf.get("buffers", [])]
        nodes = gltf.get("nodes", [])
        meshes = gltf.get("meshes", [])
        world_mats: dict[int, np.ndarray] = {}

        def calc_world(ni: int, pm: np.ndarray) -> None:
            m = pm @ node_local_matrix(nodes[ni])
            world_mats[ni] = m
            for ch in nodes[ni].get("children", []):
                calc_world(ch, m)

        sc = gltf.get("scenes", [{}])[gltf.get("scene", 0)]
        for rn in sc.get("nodes", []):
            calc_world(rn, np.eye(4, dtype=np.float64))

        by_mat: dict[int, list[tuple[np.ndarray, Optional[np.ndarray], Optional[np.ndarray], np.ndarray]]] = {}
        total_src_tris = 0
        for ni, wm in world_mats.items():
            nd = nodes[ni]
            if "mesh" not in nd:
                continue
            nd_name = (nd.get("name") or "").lower()
            if skip_nodes and any(k in nd_name for k in skip_nodes):
                continue
            m_rot = wm[:3, :3]
            try:
                nrm_mat = np.linalg.inv(m_rot).T
            except np.linalg.LinAlgError:
                nrm_mat = np.eye(3)
            flip_winding = np.linalg.det(m_rot) < 0
            for pr in meshes[nd["mesh"]].get("primitives", []):
                if pr.get("mode", 4) != 4:
                    continue
                attrs = pr.get("attributes", {})
                if "POSITION" not in attrs:
                    continue
                pos = read_accessor(gltf, buffers, attrs["POSITION"]).astype(np.float64)
                pos_w = (pos @ wm[:3, :3].T) + wm[:3, 3]
                nrm_w = None
                if "NORMAL" in attrs:
                    nrm = read_accessor(gltf, buffers, attrs["NORMAL"]).astype(np.float64)
                    nrm_w = nrm @ nrm_mat.T
                    nl = np.linalg.norm(nrm_w, axis=1, keepdims=True)
                    nl[nl < 1e-8] = 1.0
                    nrm_w = (nrm_w / nl).astype(np.float32)
                uv = read_accessor(gltf, buffers, attrs["TEXCOORD_0"]).astype(np.float32) if "TEXCOORD_0" in attrs else None
                if "indices" in pr:
                    idx = read_accessor(gltf, buffers, pr["indices"]).astype(np.uint32).reshape(-1)
                else:
                    idx = np.arange(len(pos_w), dtype=np.uint32)
                tri_n = (len(idx) // 3) * 3
                if tri_n == 0:
                    continue
                idx = idx[:tri_n]
                if flip_winding:
                    tris = idx.reshape(-1, 3)[:, [0, 2, 1]]
                    idx = tris.reshape(-1).copy()
                total_src_tris += len(idx) // 3
                mat_i = int(pr.get("material", 0))
                by_mat.setdefault(mat_i, []).append((pos_w.astype(np.float32), nrm_w, uv, idx))

        # Concatenate per material and compute global bounds
        merged: list[tuple[int, np.ndarray, Optional[np.ndarray], Optional[np.ndarray], np.ndarray]] = []
        all_min = np.array([1e18, 1e18, 1e18], dtype=np.float64)
        all_max = np.array([-1e18, -1e18, -1e18], dtype=np.float64)
        for mat_i, parts in sorted(by_mat.items()):
            has_uv = all(p[2] is not None for p in parts)
            has_nrm = all(p[1] is not None for p in parts)
            ps, ns, us, ix = [], [], [], []
            v_off = 0
            for p, n, u, idx in parts:
                ps.append(p)
                if has_nrm and n is not None:
                    ns.append(n)
                if has_uv and u is not None:
                    us.append(u)
                ix.append(idx + v_off)
                v_off += len(p)
            P = np.vstack(ps)
            N = np.vstack(ns) if has_nrm else None
            U = np.vstack(us) if has_uv else None
            I = np.concatenate(ix).astype(np.uint32)
            all_min = np.minimum(all_min, P.min(axis=0))
            all_max = np.maximum(all_max, P.max(axis=0))
            merged.append((mat_i, P, N, U, I))

        size = all_max - all_min
        # Orient longest horizontal axis along +Z if requested (for buses/steamer)
        rotate_90_y = orient_longest_z and size[0] > size[2] * 1.05
        angle = np.deg2rad((90.0 if rotate_90_y else 0.0) + rot_y_deg)
        ca, sa = float(np.cos(angle)), float(np.sin(angle))
        center_xz = np.array([(all_min[0] + all_max[0]) * 0.5, all_min[1], (all_min[2] + all_max[2]) * 0.5], dtype=np.float64)

        if scale_axis == "height" and target_m:
            s_fac = target_m / max(float(size[1]), 1e-6)
        elif scale_axis == "length" and target_m:
            horiz_max = max(float(size[0]), float(size[2]), 1e-6)
            s_fac = target_m / horiz_max
        else:
            s_fac = 1.0

        # Transform all primitives to grounded, centered, real-meter coordinates
        transformed = []
        g_min = np.array([1e18, 1e18, 1e18], dtype=np.float64)
        g_max = np.array([-1e18, -1e18, -1e18], dtype=np.float64)
        for mat_i, P, N, U, I in merged:
            Pt = (P.astype(np.float64) - center_xz) * s_fac
            if abs(angle) > 1e-6:
                rx = Pt[:, 0] * ca + Pt[:, 2] * sa
                rz = -Pt[:, 0] * sa + Pt[:, 2] * ca
                Pt[:, 0], Pt[:, 2] = rx, rz
            Pt = Pt.astype(np.float32)
            Nt = None
            if N is not None:
                Nt = N.astype(np.float64).copy()
                if abs(angle) > 1e-6:
                    rx = Nt[:, 0] * ca + Nt[:, 2] * sa
                    rz = -Nt[:, 0] * sa + Nt[:, 2] * ca
                    Nt[:, 0], Nt[:, 2] = rx, rz
                nl = np.linalg.norm(Nt, axis=1, keepdims=True)
                bad = ~np.isfinite(nl) | (nl < 1e-8)
                Nt[bad[:, 0]] = [0.0, 1.0, 0.0]
                nl[bad] = 1.0
                Nt = (Nt / nl).astype(np.float32)
            g_min = np.minimum(g_min, Pt.min(axis=0))
            g_max = np.maximum(g_max, Pt.max(axis=0))
            transformed.append((mat_i, Pt, Nt, U, I))

        # Re-ground minY exactly to 0.0
        y_shift = float(g_min[1])
        diag = float(np.linalg.norm(g_max - g_min))

        # Optional deterministic decimation using global cell size tuned to target_tris
        if target_tris and total_src_tris > target_tris * 1.15:
            ratio = np.sqrt(total_src_tris / float(target_tris))
            cell = max(0.01, (diag / 160.0) * ratio * 0.65)
            best_pack = None
            for attempt in range(5):
                pack = []
                tris_sum = 0
                for mat_i, Pt, Nt, U, I in transformed:
                    Ps = Pt.copy()
                    Ps[:, 1] -= y_shift
                    if len(I) // 3 < 600:
                        nn = Nt if Nt is not None else compute_normals(Ps, I)
                        pack.append((mat_i, Ps, nn, U, I))
                        tris_sum += len(I) // 3
                    else:
                        dp, dn, du, di = cluster_decimate(Ps, U, I, cell)
                        pack.append((mat_i, dp, dn, du, di))
                        tris_sum += len(di) // 3
                best_pack = (pack, tris_sum)
                if target_tris * 0.55 <= tris_sum <= target_tris * 1.35:
                    break
                factor = np.sqrt(max(tris_sum, 100) / float(target_tris))
                cell *= max(0.55, min(1.85, factor))
            final_parts, total_out_tris = best_pack
        else:
            final_parts = []
            total_out_tris = 0
            for mat_i, Pt, Nt, U, I in transformed:
                Ps = Pt.copy()
                Ps[:, 1] -= y_shift
                nn = Nt if Nt is not None else compute_normals(Ps, I)
                final_parts.append((mat_i, Ps, nn, U, I))
                total_out_tris += len(I) // 3

        # Recompute final tight bounds
        f_min = np.array([1e18, 1e18, 1e18], dtype=np.float64)
        f_max = np.array([-1e18, -1e18, -1e18], dtype=np.float64)
        for _, Ps, _, _, _ in final_parts:
            f_min = np.minimum(f_min, Ps.min(axis=0))
            f_max = np.maximum(f_max, Ps.max(axis=0))
        dims = f_max - f_min

        # Pack GLB binary buffer
        out_bin = bytearray()
        out_bvs = []
        out_accs = []

        def add_bv(data: bytes, target: Optional[int] = None) -> int:
            off = len(out_bin)
            out_bin.extend(data)
            rem = len(data) % 4
            if rem:
                out_bin.extend(b"\x00" * (4 - rem))
            bv = {"buffer": 0, "byteOffset": off, "byteLength": len(data)}
            if target is not None:
                bv["target"] = target
            idx_bv = len(out_bvs)
            out_bvs.append(bv)
            return idx_bv

        def add_acc(arr: np.ndarray, comp_type: int, acc_type: str, target: int, minmax: bool = False) -> int:
            bv_i = add_bv(arr.tobytes(), target=target)
            acc = {
                "bufferView": bv_i,
                "componentType": comp_type,
                "count": int(arr.shape[0]),
                "type": acc_type,
            }
            if minmax:
                acc["min"] = [float(x) for x in arr.min(axis=0)]
                acc["max"] = [float(x) for x in arr.max(axis=0)]
            idx_a = len(out_accs)
            out_accs.append(acc)
            return idx_a

        # Compress & embed images
        out_images = []
        for img in gltf.get("images", []):
            uri = img.get("uri")
            if uri:
                try:
                    raw_img = read_zip_rel(uri)
                    c_bytes, mime = compress_zip_image(raw_img, uri, max_dim=max_tex, quality=80)
                    bv_i = add_bv(c_bytes)
                    out_images.append({"bufferView": bv_i, "mimeType": mime})
                    continue
                except Exception:
                    pass
            # Fallback 1x1 white PNG if embedded image unavailable
            tiny = Image.new("RGB", (1, 1), (200, 200, 200))
            buf = io.BytesIO()
            tiny.save(buf, format="PNG")
            out_images.append({"bufferView": add_bv(buf.getvalue()), "mimeType": "image/png"})

        # Build primitives
        src_mats = gltf.get("materials", [])
        out_mats = [sanitize_material(m) for m in src_mats] if src_mats else [sanitize_material({})]
        primitives = []
        for mat_i, Ps, Ns, Us, Is in final_parts:
            attrs = {
                "POSITION": add_acc(Ps.astype(np.float32), 5126, "VEC3", 34962, minmax=True),
                "NORMAL": add_acc(Ns.astype(np.float32), 5126, "VEC3", 34962, minmax=False),
            }
            if Us is not None:
                attrs["TEXCOORD_0"] = add_acc(Us.astype(np.float32), 5126, "VEC2", 34962, minmax=False)
            idx_acc = add_acc(Is.astype(np.uint32), 5125, "SCALAR", 34963, minmax=False)
            primitives.append({
                "attributes": attrs,
                "indices": idx_acc,
                "material": min(mat_i, len(out_mats) - 1),
            })

        # Filter textures cleanly so indices match out_images
        out_textures = []
        for t in gltf.get("textures", []):
            src_i = t.get("source")
            if src_i is not None and 0 <= src_i < len(out_images):
                nt = {"source": src_i}
                if "sampler" in t and gltf.get("samplers"):
                    nt["sampler"] = t["sampler"]
                out_textures.append(nt)

        out_gltf: dict = {
            "asset": {"version": "2.0", "generator": "MarinaNights build_zip_models.py"},
            "scene": 0,
            "scenes": [{"nodes": [0]}],
            "nodes": [{"name": asset_id, "mesh": 0}],
            "meshes": [{"name": asset_id, "primitives": primitives}],
            "materials": out_mats,
            "accessors": out_accs,
            "bufferViews": out_bvs,
            "buffers": [{"byteLength": len(out_bin)}],
        }
        if out_images:
            out_gltf["images"] = out_images
        if out_textures:
            out_gltf["textures"] = out_textures
        if gltf.get("samplers"):
            out_gltf["samplers"] = gltf["samplers"]

        out_path = OUT_DIR / f"{asset_id}_lod0.glb"
        sz, digest = write_glb(out_path, out_gltf, bytes(out_bin))
        print(
            f"[ZIP->GLB] {asset_id:24s} src={total_src_tris:7d} -> out={total_out_tris:6d} tris  "
            f"{sz/1024:7.1f} KB  dims=({dims[0]:.2f}x{dims[1]:.2f}x{dims[2]:.2f}m)"
        )
        return {
            "id": asset_id,
            "category": spec["category"],
            "sourceFile": spec["zip"],
            "url": f"/models/custom/{asset_id}_lod0.glb",
            "lod1Url": None,
            "scale": 13.5,
            "trianglesLod0": int(total_out_tris),
            "trianglesLod1": int(total_out_tris),
            "sourceTriangles": int(total_src_tris),
            "isClosed": False,
            "dimensionsMeters": {
                "width": round(float(dims[0]), 3),
                "height": round(float(dims[1]), 3),
                "length": round(float(dims[2]), 3),
            },
            "bytesLod0": sz,
            "bytes": sz,
            "sha256Lod0": digest,
            "sha256": digest,
            "available": True,
        }


SPECS = [
    # Authentic Chennai / Tamil Nadu Buses (vehicles)
    {"zip": "tamilnadu_setc_bus_2017-2026.zip", "id": "veh_tn_setc_bus", "category": "vehicle", "scaleAxis": "length", "targetMeters": 11.5, "orientLongestZ": True, "maxTex": 1024},
    {"zip": "city_bus_-_rigged__-5236.zip", "id": "veh_city_bus", "category": "vehicle", "scaleAxis": "length", "targetMeters": 11.2, "orientLongestZ": True, "maxTex": 1024, "skipNodeKeywords": ["shadowplane"]},
    {"zip": "japanese_bus_nagoya_city_bus_aichi.zip", "id": "veh_mtc_coach_alt", "category": "vehicle", "scaleAxis": "length", "targetMeters": 10.9, "orientLongestZ": True, "maxTex": 1024},
    # Coastal & Harbour
    {"zip": "a_small_city_steamer.zip", "id": "env_harbour_steamer", "category": "prop", "scaleAxis": "length", "targetMeters": 42.0, "orientLongestZ": True, "maxTex": 1024},
    # Iconic Chennai Overhead Water Tank
    {"zip": "chennai_water_tank.zip", "id": "env_chennai_water_tank", "category": "prop", "scaleAxis": "height", "targetMeters": 14.0, "targetTris": 16000, "maxTex": 512},
    # Heritage / Bazaar / Apartment / Hotel / IT Tower Buildings
    {"zip": "old_city_building.zip", "id": "env_old_bazaar_1", "category": "building", "scaleAxis": "height", "targetMeters": 18.0, "maxTex": 512},
    {"zip": "old_city_building (1).zip", "id": "env_old_bazaar_2", "category": "building", "scaleAxis": "height", "targetMeters": 14.0, "maxTex": 1024},
    {"zip": "city_apartment_building.zip", "id": "env_city_apartment", "category": "building", "scaleAxis": "height", "targetMeters": 24.0, "targetTris": 22000, "maxTex": 512},
    {"zip": "melodia_city_hotel.zip", "id": "env_melodia_hotel", "category": "landmark", "scaleAxis": "height", "targetMeters": 48.0, "targetTris": 22000, "maxTex": 512},
    {"zip": "newyork_city_building.zip", "id": "env_omr_tower", "category": "landmark", "scaleAxis": "height", "targetMeters": 78.0, "targetTris": 18000, "maxTex": 1024},
    {"zip": "fantasy_city_building_03.zip", "id": "env_heritage_block_03", "category": "building", "scaleAxis": "height", "targetMeters": 18.0, "maxTex": 1024},
    # CMRL Metro Portal Tunnel (2026 era)
    {"zip": "metro_tunnel.zip", "id": "env_metro_tunnel", "category": "infrastructure", "scaleAxis": "keep", "targetTris": 18000, "maxTex": 512},
    # Fun Vice City Easter-egg Character Cameo (static unrigged)
    {"zip": "tommy_vice_city.zip", "id": "char_tommy_hero", "category": "character", "scaleAxis": "height", "targetMeters": 1.83, "maxTex": 1024},
]


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    total_bytes = 0
    for spec in SPECS:
        entry = process_zip_asset(spec)
        manifest["assets"][entry["id"]] = entry
        total_bytes += entry["bytesLod0"]
    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"\nDone: {len(SPECS)} GLBs written ({total_bytes / (1024 * 1024):.2f} MB total) -> custom_manifest.json ({len(manifest['assets'])} assets).")


if __name__ == "__main__":
    main()
