#!/usr/bin/env python3
"""
tools/fix_flagged_glbs.py — Safe in-place GLB material optimizer (Fix 6)

Applies clean `doubleSided`, `alphaMode` (`OPAQUE` / `MASK` / `BLEND`), and
`extras.marinaGlass = true` rules to `veh_porsche_992`, `veh_police_harley`,
and `env_hindu_temple` (lod0 & lod1) without altering vertices, UVs, or wheel nodes,
then updates `public/models/custom_manifest.json` sizes & sha256.
"""
from __future__ import annotations

import hashlib
import json
import os
import struct
from pathlib import Path

ROOT = Path(os.getcwd())
MANIFEST_PATH = ROOT / "public/models/custom_manifest.json"
TARGETS = ["veh_porsche_992", "veh_police_harley", "env_hindu_temple"]


def patch_glb_materials(path: Path) -> tuple[int, int, int]:
    raw = path.read_bytes()
    magic, version, total_len = struct.unpack("<4sII", raw[:12])
    assert magic == b"glTF", f"Bad GLB magic in {path}"
    json_len, json_type = struct.unpack("<II", raw[12:20])
    assert json_type == 0x4E4F534A, f"First chunk not JSON in {path}"
    json_end = 20 + json_len
    doc = json.loads(raw[20:json_end].decode("utf-8"))
    rest = raw[json_end:]

    ds_before = 0
    ds_after = 0
    alpha_after = 0
    for mat in doc.get("materials", []):
        if mat.get("doubleSided"):
            ds_before += 1
        name_low = str(mat.get("name", "")).lower()
        is_glass = any(tok in name_low for tok in ("glass", "window", "windshield", "windscreen"))
        is_mask = any(tok in name_low for tok in ("decal", "logo", "banner", "grille", "grill", "leaf", "foliage", "palm"))
        if is_glass:
            mat["alphaMode"] = "BLEND"
            mat["doubleSided"] = True
            mat.setdefault("extras", {})["marinaGlass"] = True
            alpha_after += 1
        elif is_mask:
            mat["alphaMode"] = "MASK"
            mat["alphaCutoff"] = 0.5
            mat["doubleSided"] = True
            alpha_after += 1
        else:
            mat["alphaMode"] = "OPAQUE"
            mat["doubleSided"] = False
            mat.pop("alphaCutoff", None)
        if mat.get("doubleSided"):
            ds_after += 1

    new_json = json.dumps(doc, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    pad = (4 - (len(new_json) % 4)) % 4
    new_json_padded = new_json + (b" " * pad)
    new_total = 12 + 8 + len(new_json_padded) + len(rest)
    out = struct.pack("<4sII", magic, version, new_total) + struct.pack("<II", len(new_json_padded), json_type) + new_json_padded + rest
    path.write_bytes(out)
    return (ds_before, ds_after, alpha_after)


def main() -> None:
    manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
    assets = manifest.get("assets", {})
    for tid in TARGETS:
        entry = assets.get(tid)
        if not entry:
            continue
        for key in ("url", "lod1Url"):
            rel = entry.get(key)
            if not rel:
                continue
            fp = ROOT / "public" / rel.lstrip("/")
            if not fp.exists():
                continue
            b_ds, a_ds, a_alpha = patch_glb_materials(fp)
            digest = hashlib.sha256(fp.read_bytes()).hexdigest()
            fsize = fp.stat().st_size
            if key == "url":
                entry["bytes"] = fsize
                entry["sha256"] = digest
                entry["bytesLod0"] = fsize
                entry["sha256Lod0"] = digest
            elif key == "lod1Url":
                entry["bytesLod1"] = fsize
                entry["sha256Lod1"] = digest
            print(f"  {tid} ({key}): doubleSided {b_ds} -> {a_ds}, alphaMats={a_alpha}, bytes={fp.stat().st_size}")

    MANIFEST_PATH.write_text(json.dumps(manifest, indent=2, ensure_ascii=False), encoding="utf-8")
    print(f"Updated {MANIFEST_PATH}")


if __name__ == "__main__":
    main()
