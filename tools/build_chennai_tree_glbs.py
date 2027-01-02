#!/usr/bin/env python3
"""
tools/build_chennai_tree_glbs.py — Build branching low-poly glTF 2.0 `.glb` tree models
for Godot 4.8 (zero sphere-on-cylinder blobs!):
  - godot/assets/models/coconut_palm.glb (curved ringed trunk + coconuts + 11 arched feather fronds)
  - godot/assets/models/neem_tree.glb    (flared trunk + 5 angled branches + layered leaf canopy clusters)
"""

from __future__ import annotations

import json
import math
import os
import struct
from typing import List, Tuple

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
OUT_DIR = os.path.join(ROOT, "public", "models", "trees")

Vec3 = Tuple[float, float, float]


def add_v(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] + b[0], a[1] + b[1], a[2] + b[2])


def sub_v(a: Vec3, b: Vec3) -> Vec3:
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def mul_v(a: Vec3, s: float) -> Vec3:
    return (a[0] * s, a[1] * s, a[2] * s)


def cross(a: Vec3, b: Vec3) -> Vec3:
    return (a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0])


def norm(a: Vec3) -> Vec3:
    l = math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
    return (a[0] / l, a[1] / l, a[2] / l) if l > 1e-8 else (0.0, 1.0, 0.0)


class MeshBuf:
    def __init__(self, name: str, color: Tuple[float, float, float, float], roughness: float = 0.85, double_sided: bool = False):
        self.name = name
        self.color = color
        self.roughness = roughness
        self.double_sided = double_sided
        self.pos: List[Vec3] = []
        self.nrm: List[Vec3] = []
        self.idx: List[int] = []

    def add_tri(self, a: Vec3, b: Vec3, c: Vec3) -> None:
        n = norm(cross(sub_v(b, a), sub_v(c, a)))
        base = len(self.pos)
        self.pos.extend([a, b, c])
        self.nrm.extend([n, n, n])
        self.idx.extend([base, base + 1, base + 2])

    def add_quad(self, a: Vec3, b: Vec3, c: Vec3, d: Vec3) -> None:
        self.add_tri(a, b, c)
        self.add_tri(a, c, d)

    def add_tube_segment(self, p0: Vec3, r0: float, p1: Vec3, r1: float, sides: int = 7) -> None:
        axis = norm(sub_v(p1, p0))
        ref = (1.0, 0.0, 0.0) if abs(axis[0]) < 0.8 else (0.0, 0.0, 1.0)
        u = norm(cross(axis, ref))
        v = norm(cross(axis, u))
        ring0, ring1 = [], []
        for i in range(sides):
            ang = (2.0 * math.pi * i) / sides
            d = add_v(mul_v(u, math.cos(ang)), mul_v(v, math.sin(ang)))
            ring0.append(add_v(p0, mul_v(d, r0)))
            ring1.append(add_v(p1, mul_v(d, r1)))
        for i in range(sides):
            j = (i + 1) % sides
            self.add_quad(ring0[i], ring0[j], ring1[j], ring1[i])


def write_glb(path: str, parts: List[MeshBuf]) -> None:
    bin_buf = bytearray()
    buffer_views = []
    accessors = []
    materials = []
    primitives = []

    def push_bytes(raw: bytes, target: int) -> int:
        while len(bin_buf) % 4 != 0:
            bin_buf.append(0)
        off = len(bin_buf)
        bin_buf.extend(raw)
        idx = len(buffer_views)
        buffer_views.append({"buffer": 0, "byteOffset": off, "byteLength": len(raw), "target": target})
        return idx

    for mb in parts:
        p_raw = b"".join(struct.pack("<3f", *v) for v in mb.pos)
        n_raw = b"".join(struct.pack("<3f", *v) for v in mb.nrm)
        i_raw = struct.pack(f"<{len(mb.idx)}I", *mb.idx)
        bv_p = push_bytes(p_raw, 34962)
        bv_n = push_bytes(n_raw, 34962)
        bv_i = push_bytes(i_raw, 34963)
        xs = [v[0] for v in mb.pos]
        ys = [v[1] for v in mb.pos]
        zs = [v[2] for v in mb.pos]
        acc_p = len(accessors)
        accessors.append({
            "bufferView": bv_p, "componentType": 5126, "count": len(mb.pos), "type": "VEC3",
            "min": [min(xs), min(ys), min(zs)], "max": [max(xs), max(ys), max(zs)],
        })
        acc_n = len(accessors)
        accessors.append({"bufferView": bv_n, "componentType": 5126, "count": len(mb.nrm), "type": "VEC3"})
        acc_i = len(accessors)
        accessors.append({"bufferView": bv_i, "componentType": 5125, "count": len(mb.idx), "type": "SCALAR"})
        mat_i = len(materials)
        materials.append({
            "name": mb.name,
            "doubleSided": mb.double_sided,
            "pbrMetallicRoughness": {"baseColorFactor": list(mb.color), "metallicFactor": 0.0, "roughnessFactor": mb.roughness},
        })
        primitives.append({"attributes": {"POSITION": acc_p, "NORMAL": acc_n}, "indices": acc_i, "material": mat_i})

    while len(bin_buf) % 4 != 0:
        bin_buf.append(0)
    gltf = {
        "asset": {"version": "2.0", "generator": "MarinaNightsTreeBuilder"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": os.path.splitext(os.path.basename(path))[0], "mesh": 0}],
        "meshes": [{"name": "TreeMesh", "primitives": primitives}],
        "materials": materials,
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }
    js = json.dumps(gltf, separators=(",", ":")).encode("utf-8")
    while len(js) % 4 != 0:
        js += b" "
    total = 12 + 8 + len(js) + 8 + len(bin_buf)
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, total))
        f.write(struct.pack("<II", len(js), 0x4E4F534A))
        f.write(js)
        f.write(struct.pack("<II", len(bin_buf), 0x004E4942))
        f.write(bin_buf)
    print(f"Wrote {path} ({total} bytes, tris={sum(len(p.idx)//3 for p in parts)})")


def build_coconut_palm() -> None:
    trunk = MeshBuf("palm_trunk", (0.36, 0.27, 0.19, 1.0), 0.94)
    fronds = MeshBuf("palm_fronds", (0.19, 0.42, 0.16, 1.0), 0.80, double_sided=True)
    segs = 9
    pts = []
    for i in range(segs + 1):
        t = i / segs
        pts.append((math.sin(t * 1.4) * 0.72, t * 8.6, math.sin(t * 0.8) * 0.18))
    for i in range(segs):
        t = i / segs
        r0 = 0.28 * (1.0 - t * 0.58)
        r1 = 0.28 * (1.0 - ((i + 1) / segs) * 0.58)
        trunk.add_tube_segment(pts[i], r0, pts[i + 1], r1, sides=7)

    crown = pts[-1]
    for f_i in range(11):
        az = (2.0 * math.pi * f_i) / 11.0 + (0.15 if f_i % 2 else -0.1)
        elev = 0.58 if f_i % 3 == 0 else (0.28 if f_i % 3 == 1 else -0.02)
        length = 3.2 if f_i % 2 == 0 else 2.85
        dx, dz = math.cos(az), math.sin(az)
        sx, sz = -dz, dx
        prev_l = prev_r = crown
        for k in range(1, 6):
            u = k / 5.0
            reach = u * length
            arch_y = math.sin(u * math.pi * 0.65) * 0.85 + elev * reach - u * u * 1.55
            center = (crown[0] + dx * reach, crown[1] + arch_y, crown[2] + dz * reach)
            w = math.sin(u * math.pi) * 0.48 + 0.08
            droop = -0.18 * w
            cur_l = (center[0] + sx * w, center[1] + droop, center[2] + sz * w)
            cur_r = (center[0] - sx * w, center[1] + droop, center[2] - sz * w)
            if k == 1:
                fronds.add_tri(crown, cur_l, center)
                fronds.add_tri(crown, center, cur_r)
            else:
                prev_c = (
                    (prev_l[0] + prev_r[0]) * 0.5,
                    (prev_l[1] + prev_r[1]) * 0.5 + 0.14,
                    (prev_l[2] + prev_r[2]) * 0.5,
                )
                fronds.add_quad(prev_c, prev_l, cur_l, center)
                fronds.add_quad(prev_c, center, cur_r, prev_r)
            prev_l, prev_r = cur_l, cur_r
    write_glb(os.path.join(OUT_DIR, "coconut_palm.glb"), [trunk, fronds])


def add_leaf_card_cluster(mb: MeshBuf, center: Vec3, radius: float, seed: int) -> None:
    """Builds 6 crossed angled faceted diamond leaf cards (branching canopy, NOT a sphere!)."""
    for i in range(6):
        az = ((seed * 37 + i * 61) % 360) * math.pi / 180.0
        tilt = ((i % 3) - 1) * 0.42
        dx, dz = math.cos(az), math.sin(az)
        sx, sz = -dz, dx
        w = radius * (0.72 + (i % 2) * 0.18)
        h = radius * 0.52
        c = add_v(center, (dx * radius * 0.25, ((i % 3) - 1) * radius * 0.22, dz * radius * 0.25))
        p_top = add_v(c, (0.0, h, 0.0))
        p_bot = add_v(c, (dx * 0.25, -h * 0.65, dz * 0.25))
        p_l = add_v(c, (sx * w, tilt * w * 0.4, sz * w))
        p_r = add_v(c, (-sx * w, -tilt * w * 0.35, -sz * w))
        mb.add_tri(p_top, p_l, p_bot)
        mb.add_tri(p_top, p_bot, p_r)


def build_neem_tree() -> None:
    bark = MeshBuf("neem_bark", (0.29, 0.22, 0.16, 1.0), 0.95)
    leaves_dark = MeshBuf("neem_leaves_dark", (0.16, 0.33, 0.14, 1.0), 0.86, double_sided=True)
    leaves_light = MeshBuf("neem_leaves_light", (0.25, 0.44, 0.19, 1.0), 0.84, double_sided=True)

    # Flared main trunk
    bark.add_tube_segment((0.0, 0.0, 0.0), 0.36, (0.06, 1.4, 0.02), 0.24, sides=7)
    bark.add_tube_segment((0.06, 1.4, 0.02), 0.24, (0.02, 2.85, -0.04), 0.19, sides=7)
    fork = (0.02, 2.85, -0.04)

    # 5 angled branching limbs with sub-twigs & layered faceted leaf clusters
    limbs = [
        (0.0, 1.75, 2.35),
        (1.25, 1.95, 2.05),
        (2.50, 1.85, 2.15),
        (3.85, 1.70, 2.25),
        (5.05, 1.55, 2.55),
    ]
    for idx, (az, spread, rise) in enumerate(limbs):
        tip = (fork[0] + math.cos(az) * spread, fork[1] + rise, fork[2] + math.sin(az) * spread)
        bark.add_tube_segment(fork, 0.14, tip, 0.07, sides=6)
        add_leaf_card_cluster(leaves_dark if idx % 2 == 0 else leaves_light, tip, 1.55, idx + 3)
        sub_tip = (tip[0] + math.cos(az + 0.55) * 0.95, tip[1] + 0.72, tip[2] + math.sin(az + 0.55) * 0.95)
        bark.add_tube_segment(tip, 0.06, sub_tip, 0.03, sides=5)
        add_leaf_card_cluster(leaves_light if idx % 2 == 0 else leaves_dark, sub_tip, 1.25, idx + 11)
    # Crown center foliage
    add_leaf_card_cluster(leaves_light, (0.0, 5.75, 0.0), 1.65, 29)
    write_glb(os.path.join(OUT_DIR, "neem_tree.glb"), [bark, leaves_dark, leaves_light])


if __name__ == "__main__":
    build_coconut_palm()
    build_neem_tree()
