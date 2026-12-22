#!/usr/bin/env python3
"""
tools/audit_assets.py — Phase 6 Asset Manifest + Target GLB Inspection
"""
from __future__ import annotations

import json
import os
import sys
from pathlib import Path

ROOT = Path(os.getcwd())
sys.path.insert(0, str(ROOT / "tools"))
from audit_glb import inspect_glb  # noqa: E402


def main() -> None:
    cm = json.loads((ROOT / "public/models/custom_manifest.json").read_text(encoding="utf-8"))
    sm = json.loads((ROOT / "public/models/manifest.json").read_text(encoding="utf-8"))
    entries = []
    for aid, a in cm.get("assets", {}).items():
        rel = a.get("url") or ""
        dp = ROOT / "public" / rel.lstrip("/") if rel else None
        l1 = a.get("lod1Url") or ""
        dp1 = ROOT / "public" / l1.lstrip("/") if l1 else None
        entries.append({
            "id": aid,
            "category": a.get("category"),
            "sourceFile": a.get("sourceFile"),
            "url": rel,
            "exists": bool(dp and dp.exists()),
            "bytes": dp.stat().st_size if dp and dp.exists() else None,
            "lod1Url": l1 or None,
            "lod1Bytes": dp1.stat().st_size if dp1 and dp1.exists() else None,
            "trianglesLod0": a.get("trianglesLod0"),
            "trianglesLod1": a.get("trianglesLod1"),
        })

    targets = {}
    for tid in ["env_hindu_temple", "veh_porsche_992", "veh_police_harley"]:
        a = cm["assets"].get(tid, {})
        rel = a.get("url", "")
        dp = ROOT / "public" / rel.lstrip("/") if rel else None
        src = a.get("sourceFile", "")
        src_matches = []
        if (ROOT / "3d models").exists() and src:
            for sp in sorted((ROOT / "3d models").rglob(src)):
                src_matches.append({"path": sp.relative_to(ROOT).as_posix(), "bytes": sp.stat().st_size})
        obj = {
            "id": tid,
            "compiledPath": rel,
            "compiledBytes": dp.stat().st_size if dp and dp.exists() else None,
            "sourceFile": src,
            "sourceCandidates": src_matches,
            "inspection": inspect_glb(str(dp)) if dp and dp.exists() else None,
        }
        targets[tid] = obj
        (ROOT / f"reports/audit_data/glb_{tid}.json").write_text(json.dumps(obj, indent=2), encoding="utf-8")

    out = {
        "customManifestPresent": True,
        "customManifestVersion": cm.get("version"),
        "customAssetCount": len(entries),
        "customEntries": entries,
        "stdManifestPresent": True,
        "stdManifestAssetCount": len(sm.get("assets", sm.get("models", []))),
        "targetInspections": targets,
    }
    (ROOT / "reports/audit_data/assets.json").write_text(json.dumps(out, indent=2), encoding="utf-8")
    print(f"Updated assets.json: {len(entries)} custom assets, {out['stdManifestAssetCount']} std manifest assets")
    for k, v in targets.items():
        ins = v["inspection"] or {}
        print(
            f"  {k}: bytes={v['compiledBytes']}, tris={ins.get('trianglesApprox')}, "
            f"nodes={ins.get('nodeCount')}, nonIdNodes={len(ins.get('nodesWithNonIdentityTransform', []))}, "
            f"alphaMats={len(ins.get('materialsWithAlphaMode', []))}, doubleSided={len(ins.get('materialsWithDoubleSided', []))}"
        )


if __name__ == "__main__":
    main()
