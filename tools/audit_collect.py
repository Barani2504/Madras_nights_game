#!/usr/bin/env python3
"""
tools/audit_collect.py — Deterministic offline forensic audit collector for Marina Nights.
Covers Phases 0, 1, 3, 4 (grep/evidence), and 6 without modifying any repo files.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

ROOT = Path(os.getcwd())
REPORTS = ROOT / "reports"
DATA_DIR = REPORTS / "audit_data"
CODE_DIR = REPORTS / "audit_code"
DATA_DIR.mkdir(parents=True, exist_ok=True)
CODE_DIR.mkdir(parents=True, exist_ok=True)

sys.path.insert(0, str(ROOT / "tools"))
from audit_glb import inspect_glb  # noqa: E402


def run_cmd(args: List[str]) -> str:
    try:
        res = subprocess.run(args, cwd=ROOT, capture_output=True, text=True, timeout=30)
        return (res.stdout + ("\n" + res.stderr if res.stderr else "")).strip()
    except Exception as exc:
        return f"ERROR: {exc}"


def sha256_file(p: Path) -> str:
    h = hashlib.sha256()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def line_count(p: Path) -> int:
    try:
        with open(p, "r", encoding="utf-8", errors="ignore") as f:
            return sum(1 for _ in f)
    except Exception:
        return 0


def list_dir_info(rel: str) -> Any:
    p = ROOT / rel
    if not p.exists():
        return "NOT PRESENT"
    out = []
    for child in sorted(p.iterdir(), key=lambda c: c.name):
        try:
            st = child.stat()
            out.append({
                "name": child.name,
                "isDir": child.is_dir(),
                "bytes": st.st_size if child.is_file() else 0,
            })
        except Exception as exc:
            out.append({"name": child.name, "error": str(exc)})
    return out


def write_code_dump(filename: str, rel_source: str, content: str) -> Dict[str, Any]:
    out = CODE_DIR / filename
    header = f"// FILE: {rel_source}\n"
    text = content if content.startswith("// FILE:") else header + content
    out.write_text(text, encoding="utf-8")
    return {"file": f"reports/audit_code/{filename}", "source": rel_source, "bytes": out.stat().st_size}


def grep_files(roots: List[str], pattern: str, exclude_raw_osm: bool = False) -> List[Dict[str, Any]]:
    rx = re.compile(pattern)
    hits: List[Dict[str, Any]] = []
    skip_dirs = {"node_modules", ".git", "dist"}
    for r in roots:
        base = ROOT / r
        if not base.exists():
            continue
        files = [base] if base.is_file() else sorted(base.rglob("*"))
        for fp in files:
            if not fp.is_file():
                continue
            if any(part in skip_dirs for part in fp.parts):
                continue
            if exclude_raw_osm and "raw_osm_" in fp.name:
                continue
            if fp.suffix.lower() in {".bin", ".glb", ".png", ".jpg", ".jpeg", ".webp", ".wasm", ".ogg", ".mp3", ".wav", ".ico"}:
                continue
            rel = fp.relative_to(ROOT).as_posix()
            try:
                with open(fp, "r", encoding="utf-8", errors="ignore") as f:
                    for idx, line in enumerate(f, 1):
                        if rx.search(line):
                            hits.append({"file": rel, "line": idx, "text": line.rstrip("\r\n")})
            except Exception as exc:
                hits.append({"file": rel, "line": 0, "error": str(exc)})
    return hits


def extract_matching_lines(rel: str, pattern: str) -> str:
    fp = ROOT / rel
    if not fp.exists():
        return f"// FILE NOT PRESENT: {rel}\n"
    rx = re.compile(pattern)
    lines = fp.read_text(encoding="utf-8", errors="ignore").splitlines()
    out = [f"// FILE: {rel} (matching /{pattern}/)"]
    for i, line in enumerate(lines, 1):
        if rx.search(line):
            out.append(f"[L{i}] {line}")
    return "\n".join(out) + "\n"


def extract_method_block(rel: str, sig_pattern: str, max_lines: int = 180) -> str:
    fp = ROOT / rel
    if not fp.exists():
        return f"// FILE NOT PRESENT: {rel}\n"
    lines = fp.read_text(encoding="utf-8", errors="ignore").splitlines()
    rx = re.compile(sig_pattern)
    chunks: List[str] = []
    for i, line in enumerate(lines):
        if rx.search(line):
            depth = 0
            started = False
            buf = [f"// --- MATCH L{i+1}: {line.strip()} ---"]
            for j in range(i, min(len(lines), i + max_lines)):
                cur = lines[j]
                buf.append(cur)
                if "{" in cur or "}" in cur:
                    depth += cur.count("{") - cur.count("}")
                    if "{" in cur:
                        started = True
                    if started and depth <= 0:
                        break
            chunks.append("\n".join(buf))
    return "\n\n".join(chunks) if chunks else f"// NO MATCH for /{sig_pattern}/ in {rel}"


def collect_phase_0() -> Dict[str, Any]:
    pkg_text = (ROOT / "package.json").read_text(encoding="utf-8")
    write_code_dump("package.json.txt", "package.json", pkg_text)
    pkg = json.loads(pkg_text)

    lock_versions: Dict[str, str] = {}
    targets = ["three", "react", "vite", "vitest", "vite-plugin-pwa"]
    for t in targets:
        nm_pkg = ROOT / "node_modules" / t / "package.json"
        if nm_pkg.exists():
            lock_versions[t] = json.loads(nm_pkg.read_text(encoding="utf-8")).get("version", "unknown")
        else:
            lock_versions[t] = pkg.get("dependencies", {}).get(t) or pkg.get("devDependencies", {}).get(t) or "NOT FOUND"

    inventory: List[Dict[str, Any]] = []
    for folder in ["src", "tools"]:
        base = ROOT / folder
        if not base.exists():
            continue
        for fp in sorted(base.rglob("*")):
            if not fp.is_file():
                continue
            inventory.append({
                "path": fp.relative_to(ROOT).as_posix(),
                "lines": line_count(fp),
                "bytes": fp.stat().st_size,
                "sha256": sha256_file(fp),
            })

    repo = {
        "gitHead": run_cmd(["git", "rev-parse", "HEAD"]),
        "gitBranch": run_cmd(["git", "rev-parse", "--abbrev-ref", "HEAD"]),
        "gitStatusPorcelain": run_cmd(["git", "status", "--porcelain"]),
        "nodeVersion": run_cmd(["node", "-v"]),
        "npmVersion": run_cmd(["npm", "-v"]),
        "packageVersions": lock_versions,
        "directories": {
            "public/": list_dir_info("public"),
            "public/geo/": list_dir_info("public/geo"),
            "public/models/": list_dir_info("public/models"),
            "public/textures/": list_dir_info("public/textures"),
            "public/fonts/": list_dir_info("public/fonts"),
            "public/audio/": list_dir_info("public/audio"),
        },
        "fileInventoryCount": len(inventory),
        "fileInventory": inventory,
    }
    (DATA_DIR / "repo.json").write_text(json.dumps(repo, indent=2), encoding="utf-8")
    return repo


def collect_phase_1() -> Dict[str, Any]:
    url_hits = grep_files(
        ["src", "index.html", "public"],
        r"https?://|//fonts\.|googleapis|gstatic|unpkg|jsdelivr|cdnjs|cloudflare",
        exclude_raw_osm=True,
    )
    for src, dst in [
        ("index.html", "index.html.txt"),
        ("vite.config.ts", "vite.config.ts.txt"),
        ("src/index.css", "index.css.txt"),
    ]:
        p = ROOT / src
        write_code_dump(dst, src, p.read_text(encoding="utf-8") if p.exists() else "NOT PRESENT")

    geo_dir = ROOT / "public" / "geo"
    geo_files = []
    flagged_large = []
    raw_osm_files = []
    for fp in sorted(geo_dir.iterdir()):
        if not fp.is_file():
            continue
        sz = fp.stat().st_size
        geo_files.append({"name": fp.name, "bytes": sz})
        if sz > 1_000_000 and fp.name not in {"buildings.bin", "roads.bin"}:
            flagged_large.append({"name": fp.name, "bytes": sz})
        if fp.name.startswith("raw_osm_"):
            raw_osm_files.append({"name": fp.name, "bytes": sz})

    offline = {
        "externalUrlHitsCount": len(url_hits),
        "externalUrlHits": url_hits,
        "publicGeoFiles": geo_files,
        "flaggedOver1MBNotRoadsOrBuildings": flagged_large,
        "rawOsmFilesPresent": len(raw_osm_files) > 0,
        "rawOsmFiles": raw_osm_files,
        "publicFontsDir": list_dir_info("public/fonts"),
        "publicTexturesFacadesDir": list_dir_info("public/textures/facades"),
        "publicTexturesMacroDir": list_dir_info("public/textures/macro"),
    }
    (DATA_DIR / "offline.json").write_text(json.dumps(offline, indent=2), encoding="utf-8")
    return offline


def collect_phase_3() -> List[Dict[str, Any]]:
    index: List[Dict[str, Any]] = []
    full_dumps = [
        ("src/game/worldData.ts", "worldData.txt"),
        ("src/game/world/mapLoader.ts", "mapLoader.txt"),
        ("src/game/world/cityGenerator.ts", "cityGenerator.txt"),
        ("src/game/world/madrasCustomWorld.ts", "madrasCustomWorld.txt"),
        ("src/game/world/madrasRailNetwork.ts", "madrasRailNetwork.txt"),
        ("src/game/world/chennaiGeoLoader.ts", "chennaiGeoLoader.txt"),
        ("src/game/world/chennaiBuildings.ts", "chennaiBuildings.txt"),
        ("src/game/render/chennaiGeoRenderer.ts", "chennaiGeoRenderer.txt"),
        ("src/game/render/lighting.ts", "lighting.txt"),
        ("src/game/world/tncdbrRules.ts", "tncdbrRules.txt"),
        ("src/game/world/chennaiPeriodData.ts", "chennaiPeriodData.txt"),
        ("src/game/world/chennaiMetroData.ts", "chennaiMetroData.txt"),
        ("src/game/world/chennaiStreetInfill.ts", "chennaiStreetInfill.txt"),
    ]
    for src, dst in full_dumps:
        p = ROOT / src
        if p.exists():
            index.append(write_code_dump(dst, src, p.read_text(encoding="utf-8")))
        else:
            index.append(write_code_dump(dst, src, f"// NOT PRESENT (deleted or never existed): {src}\n"))

    # engine.ts sections
    engine_text = "\n\n".join([
        extract_method_block("src/game/engine.ts", r"^\s*constructor\s*\(", 180),
        extract_method_block("src/game/engine.ts", r"^\s*(public|private)?\s*(async\s+)?(boot|load\w*|startNewGame|startFreeRoam|setMode|setChennai\w*|rideChennai\w*)\s*\(", 120),
        extract_matching_lines("src/game/engine.ts", r"Chennai|chennai|macro|marinaMap|cityGenerator|madrasCustomWorld|madrasRailNetwork"),
    ])
    index.append(write_code_dump("engine.txt", "src/game/engine.ts", engine_text))

    # threeRenderer.ts sections
    tr_text = "\n\n".join([
        extract_method_block("src/game/render/threeRenderer.ts", r"^\s*(public|private)?\s*(setChennaiMacroMode|setChennaiPeriod|setQuality|initChennaiMacroLayer)\s*\(", 120),
        extract_matching_lines("src/game/render/threeRenderer.ts", r"PCF|shadowMap|ShadowMap|macro|Macro|chennaiPeriod|ChennaiPeriod"),
    ])
    index.append(write_code_dump("threeRenderer_sections.txt", "src/game/render/threeRenderer.ts", tr_text))

    # csmShadows.ts matching lines
    index.append(write_code_dump(
        "csmShadows_sections.txt",
        "src/game/render/csmShadows.ts",
        extract_matching_lines("src/game/render/csmShadows.ts", r"PCF|shadowMap|ShadowMap|bias|normalBias"),
    ))

    # modelRegistry.ts
    mr_text = "\n\n".join([
        extract_method_block("src/game/render/modelRegistry.ts", r"function\s+extractVehicleGlbBindings|export\s+function\s+extractVehicleGlbBindings", 140),
        extract_method_block("src/game/render/modelRegistry.ts", r"function\s+harden\w*|function\s+normalize\w*|function\s+applyMaterial\w*|traverse\s*\(", 120),
    ])
    index.append(write_code_dump("modelRegistry_sections.txt", "src/game/render/modelRegistry.ts", mr_text))

    # save.ts
    save_text = "\n\n".join([
        extract_method_block("src/game/save.ts", r"export const DEFAULT_SAVE\b|export function loadSlotSave\b|export function migrate\w*", 160),
        extract_matching_lines("src/game/save.ts", r"CURRENT_SAVE_VERSION|CURRENT_SETTINGS_VERSION|gamePeriod|LEGACY_DISTRICT|migrateLegacySaveToChennai"),
    ])
    index.append(write_code_dump("save_sections.txt", "src/game/save.ts", save_text))

    # types.ts key types
    types_text = "\n\n".join([
        extract_method_block("src/game/types.ts", r"export (interface|type) (GameSettings|SaveState|GameScreen|VehicleKind)\b", 80),
    ])
    index.append(write_code_dump("types_sections.txt", "src/game/types.ts", types_text))

    # benchmarkHarness.ts
    bh_text = "\n\n".join([
        extract_method_block("src/game/bench/benchmarkHarness.ts", r"export const SCREENSHOT_SPOTS\b|export const BENCHMARK_SCENARIOS\b|export function parseBenchmarkConfig\b", 180),
    ])
    index.append(write_code_dump("benchmarkHarness_sections.txt", "src/game/bench/benchmarkHarness.ts", bh_text))

    # process_3d_models.py
    p3_text = "\n\n".join([
        extract_matching_lines("tools/process_3d_models.py", r"def |DECIMATE|decimate|export_scene\.gltf|use_selection|export_format|weld|remove_doubles"),
    ])
    index.append(write_code_dump("process_3d_models_sections.txt", "tools/process_3d_models.py", p3_text))

    # PauseModal.tsx & Radar.tsx
    pm_text = extract_matching_lines("src/components/PauseModal.tsx", r"RealChennaiMap|gamePeriod|Era:|canvas|draw|cityMap|tab === 'map'|tab === 'settings'")
    index.append(write_code_dump("PauseModal_sections.txt", "src/components/PauseModal.tsx", pm_text))
    radar_p = ROOT / "src/components/Radar.tsx"
    index.append(write_code_dump("Radar.txt", "src/components/Radar.tsx", radar_p.read_text(encoding="utf-8") if radar_p.exists() else "NOT PRESENT"))

    # Missions summary JSON (compact summary via regex parse without running tsx)
    m_path = ROOT / "src/game/missions.ts"
    m_text = m_path.read_text(encoding="utf-8") if m_path.exists() else ""
    m_blocks = re.findall(r"\{\s*id:\s*'([^']+)'[\s\S]*?title:\s*[\"']([^\"']+)[\"'][\s\S]*?startMarker:\s*'([^']+)'[\s\S]*?(?:nextMissionId:\s*'([^']+)')?", m_text)
    missions_summary = []
    for mid, title, start_mk, next_id in m_blocks[:40]:
        missions_summary.append({
            "id": mid,
            "title": title,
            "startMarker": start_mk,
            "nextMissionId": next_id or None,
        })
    (DATA_DIR / "missions.json").write_text(json.dumps(missions_summary, indent=2), encoding="utf-8")
    return index


def collect_phase_4() -> Dict[str, Any]:
    def compact(hits: List[Dict[str, Any]], cap: int = 40) -> Dict[str, Any]:
        return {
            "totalHits": len(hits),
            "sample": hits[:cap],
        }

    trace = {
        "q4_oldDistrictIdsInSrc": compact(grep_files(["src"], r"harbour_row|old_town|film_street|marina_hills"), 60),
        "q6_cityGeneratorInSrc": compact(grep_files(["src"], r"cityGenerator|generateCity"), 30),
        "q8_facadeArchetypeSignage": compact(grep_files(["src"], r"facadeAtlas|archetype|Archetype|storefront|signboard|Signage"), 40),
        "q9_metroRefs": compact(grep_files(["src"], r"metro|Metro|subway|CMRL|Blue Line|Green Line|Alandur|Wimco"), 50),
        "q10_tncdbrRefs": compact(grep_files(["src"], r"tncdbr|TNCDBR|setback|Setback|roadWidth|maxHeight|floorAreaRatio|FSI"), 50),
        "q11_pcfSoftShadowMap": compact(grep_files(["src"], r"PCFSoftShadowMap"), 20),
        "q1_marinaMapInSrc": compact(grep_files(["src"], r"marinaMap|loadMarinaMap|migrateMarinaMapData"), 30),
        "q2_chennaiMacroModeInSrc": compact(grep_files(["src"], r"chennaiMacroMode|setChennaiMacroMode|\?map=chennai"), 30),
        "q17_railLoopsInSrc": compact(grep_files(["src"], r"RAIL_LOOPS|ELEVATED_DECKS|LEGACY_OFFSET"), 30),
    }
    (DATA_DIR / "trace.json").write_text(json.dumps(trace, indent=2), encoding="utf-8")
    return trace


def collect_phase_6() -> Dict[str, Any]:
    custom_manifest_path = ROOT / "public/models/custom_manifest.json"
    std_manifest_path = ROOT / "public/models/manifest.json"
    custom_manifest = json.loads(custom_manifest_path.read_text(encoding="utf-8")) if custom_manifest_path.exists() else None
    std_manifest = json.loads(std_manifest_path.read_text(encoding="utf-8")) if std_manifest_path.exists() else None

    custom_entries = []
    if isinstance(custom_manifest, dict):
        assets = custom_manifest.get("assets") or custom_manifest.get("models") or []
        if isinstance(assets, list):
            for a in assets:
                aid = a.get("id")
                file_rel = a.get("file") or a.get("lod0") or a.get("path") or ""
                disk_p = ROOT / "public" / file_rel.lstrip("/") if file_rel else None
                custom_entries.append({
                    "id": aid,
                    "file": file_rel,
                    "exists": bool(disk_p and disk_p.exists()),
                    "bytes": disk_p.stat().st_size if disk_p and disk_p.exists() else None,
                    "sha256": a.get("sha256") or a.get("hash"),
                })

    targets = ["env_hindu_temple", "veh_porsche_992", "veh_police_harley"]
    detailed: Dict[str, Any] = {}
    for tid in targets:
        # Find compiled GLB under public/models/custom/
        compiled_matches = sorted((ROOT / "public/models").rglob(f"*{tid}*.glb"))
        # Find source GLB under 3d models/
        src_matches = []
        if (ROOT / "3d models").exists():
            key_frag = tid.replace("env_", "").replace("veh_", "").split("_")[0]
            for sp in sorted((ROOT / "3d models").rglob("*.glb")):
                if key_frag.lower() in sp.name.lower() or tid.lower() in sp.name.lower():
                    src_matches.append({"path": sp.relative_to(ROOT).as_posix(), "bytes": sp.stat().st_size})
        report_obj: Dict[str, Any] = {
            "id": tid,
            "compiledCandidates": [p.relative_to(ROOT).as_posix() for p in compiled_matches],
            "sourceCandidates": src_matches,
            "inspection": None,
        }
        if compiled_matches:
            # Prefer lod0 if available
            pick = next((p for p in compiled_matches if "lod0" in p.name), compiled_matches[0])
            report_obj["inspection"] = inspect_glb(str(pick))
        detailed[tid] = report_obj
        (DATA_DIR / f"glb_{tid}.json").write_text(json.dumps(report_obj, indent=2), encoding="utf-8")

    assets_summary = {
        "customManifestPresent": custom_manifest_path.exists(),
        "customAssetCount": len(custom_entries),
        "customEntries": custom_entries,
        "stdManifestPresent": std_manifest_path.exists(),
        "stdManifestKeys": list(std_manifest.keys()) if isinstance(std_manifest, dict) else None,
        "targetInspections": detailed,
    }
    (DATA_DIR / "assets.json").write_text(json.dumps(assets_summary, indent=2), encoding="utf-8")
    return assets_summary


def main() -> None:
    repo = collect_phase_0()
    offline = collect_phase_1()
    code_idx = collect_phase_3()
    trace = collect_phase_4()
    assets = collect_phase_6()
    print(f"Phase 0: HEAD={repo['gitHead'][:8]} branch={repo['gitBranch']} files={repo['fileInventoryCount']}")
    print(f"Phase 1: externalUrlHits={offline['externalUrlHitsCount']} rawOsm={offline['rawOsmFilesPresent']} fonts={offline['publicFontsDir'] != 'NOT PRESENT'}")
    print(f"Phase 3: dumped {len(code_idx)} code files to reports/audit_code/")
    print(f"Phase 4: trace saved (oldDistricts={trace['q4_oldDistrictIdsInSrc']['totalHits']}, PCFSoft={trace['q11_pcfSoftShadowMap']['totalHits']}, marinaMap={trace['q1_marinaMapInSrc']['totalHits']})")
    print(f"Phase 6: customAssets={assets['customAssetCount']} detailed={list(assets['targetInspections'].keys())}")


if __name__ == "__main__":
    main()
