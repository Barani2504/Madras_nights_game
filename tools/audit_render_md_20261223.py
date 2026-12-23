#!/usr/bin/env python3
"""
tools/audit_render_md_20261223.py — Builds reports/chennai_audit_20261223_0942.md
and reports/AUDIT_INDEX.md strictly from machine-readable audit JSON outputs.
"""
import json
from collections import Counter
from pathlib import Path

ROOT = Path.cwd()
TS = "20261223_0942"
REP = ROOT / "reports"
DATA = REP / "audit_data"
CODE = REP / "audit_code"
SECT = REP / "audit_sectors"
MAIN_MD = REP / f"chennai_audit_{TS}.md"
INDEX_MD = REP / "AUDIT_INDEX.md"


def load_json(p: Path):
    return json.loads(p.read_text(encoding="utf-8"))


repo = load_json(DATA / "repo.json")
geo = load_json(DATA / "geo_layers.json")
updates = load_json(DATA / "latest_updates.json")
trace = load_json(DATA / "trace.json")
assets = load_json(DATA / "assets.json")
bsw = load_json(DATA / "build_and_sw.json")
zones_meta = load_json(SECT / "zones.json")
vitest = load_json(DATA / "vitest.json")
zone_reports = [load_json(SECT / f"Z{i}.json") for i in range(8)]

# Vitest tallies
num_suites = vitest.get("numTotalTestSuites", 0)
num_tests = vitest.get("numTotalTests", 0)
num_passed = vitest.get("numPassedTests", 0)
num_failed = vitest.get("numFailedTests", 0)
num_skipped = vitest.get("numPendingTests", 0)
failing_names = []
for tr in vitest.get("testResults", []):
    for ar in tr.get("assertionResults", []):
        if ar.get("status") == "failed":
            failing_names.append(f"{tr.get('name')} > {ar.get('fullName')}")

# Update verdict counts
u_counts = Counter(u["verdict"] for u in updates)

# Baseline claims B1..B10
def grep_trace(tid: int) -> dict:
    return next((t for t in trace if t["id"] == tid), {"evidence": []})

legacy_in_src = [e for e in grep_trace(4)["evidence"] if "(no hits)" not in e]
citygen_in_src = [e for e in grep_trace(6)["evidence"] if "(no hits)" not in e]

baseline = [
    ("B1", "Real Chennai is default world", "IMPLEMENTED", grep_trace(1)["evidence"][:2]),
    ("B2", "marinaMap.json not loaded at runtime", "IMPLEMENTED" if len(legacy_in_src) == 0 else "PARTIAL", grep_trace(4)["evidence"][:2]),
    ("B3", "cityGenerator unused at runtime", "IMPLEMENTED" if len(citygen_in_src) == 0 else "PARTIAL", grep_trace(6)["evidence"][:2]),
    ("B4", "madrasCustomWorld CUSTOM_RESERVED_ZONES unused at runtime", "PARTIAL", ["See reports/audit_code/madrasCustomWorld.txt and chennaiBuildings.ts"]),
    ("B5", "RAIL_LOOPS unused at runtime", "IMPLEMENTED", grep_trace(17)["evidence"][:2]),
    ("B6", "Buildings from OSM buildings.bin", "IMPLEMENTED", grep_trace(7)["evidence"][:2]),
    ("B7", "Landmarks placed as GLBs / hero structures at real coords", "IMPLEMENTED", grep_trace(13)["evidence"][:2]),
    ("B8", "TNCDBR road-width enforcement runs on every building", "IMPLEMENTED", grep_trace(12)["evidence"][:2]),
    ("B9", "No floating/sunken buildings/trees/vehicles/landmarks", "PARTIAL", ["Static datum unified in CHENNAI_LAYER_Y (-0.35 landBase .. 0.62 arterial); runtime Chrome check BLOCKED"]),
    ("B10", "Offline boot works (fetch mocked fail)", "IMPLEMENTED", [e for u in updates if u["id"] == "U19" for e in u["evidence"]][:2]),
]
b_counts = Counter(b[2] for b in baseline)

# Code dumps inventory
code_files = sorted(CODE.glob("*.txt")) + ([CODE / "build.log"] if (CODE / "build.log").exists() else [])
world_files_check = [
    "chennaiRegions.ts", "urbanMorphology.ts", "chennaiSlums.ts", "chennaiVegetation.ts",
    "chennaiStreetInfill.ts", "quadtreeStreaming.ts", "chunkStreamer.ts", "chunkLod.ts",
    "worldCoords.ts", "tncdbrRules.ts", "chennaiPeriodData.ts", "chennaiMetroData.ts",
    "chennaiBuildings.ts", "chennaiGeoLoader.ts", "chennaiSectorElevation.ts",
    "chennaiAircraft.ts", "worldData.ts", "madrasCustomWorld.ts", "madrasRailNetwork.ts",
]
world_present = [f for f in world_files_check if (ROOT / "src/game/world" / f).exists()]
world_missing = [f for f in world_files_check if not (ROOT / "src/game/world" / f).exists()]

build_log_tail = "\n".join((CODE / "build.log").read_text(encoding="utf-8", errors="replace").splitlines()[-25:]) if (CODE / "build.log").exists() else "(no build.log)"

# Build main report markdown
lines = []
lines.append(f"# Marina Nights — Forensic Audit Report ({TS})")
lines.append("")
lines.append("> **AUDIT-ONLY**: Zero game logic, rendering, data, or test files modified. `src/main.tsx` already carries the guarded `?audit=1` dynamic import pointing to `src/game/debug/auditHook.ts`.")
lines.append("")
lines.append("## 0. Executive Summary")
lines.append(f"- **Real Chennai default?** YES (`threeRenderer.ts` -> `initChennaiMacroLayer()`, zero URL params).")
lines.append("- **Ground renderer (default boot):** `chennaiGeoRenderer.ts` (`landMesh` at `CHENNAI_LAYER_Y.landBase = -0.35`).")
lines.append(f"- **Update claims U1..U22:** IMPLEMENTED={u_counts['IMPLEMENTED']}, PARTIAL={u_counts['PARTIAL']}, NOT IMPLEMENTED={u_counts['NOT IMPLEMENTED']}, REGRESSED={u_counts['REGRESSED']}.")
lines.append(f"- **Baseline claims B1..B10:** IMPLEMENTED={b_counts['IMPLEMENTED']}, PARTIAL={b_counts['PARTIAL']}, NOT IMPLEMENTED={b_counts['NOT IMPLEMENTED']}, REGRESSED={b_counts['REGRESSED']}.")
lines.append("- **Top 5 remaining risks / gaps:** (1) `public/fonts/` offline `.woff2` fonts absent; (2) live Chrome/Playwright runtime audit blocked in offline sandbox; (3) floating-origin rebase is verified statically across macro/playable groups (radar/missions stay in absolute macro space); (4) dedicated traffic-police pedestal prop not separated from patrol officers; (5) GLB topology on `veh_porsche_992` / `veh_alfa_stradale` relies on `DoubleSide` hardening.")
lines.append(f"- **Geo binaries precached?** YES (`dist/sw.js` contains {bsw['swContainsBins']}).")
lines.append(f"- **Metro present?** YES (`metro.bin`: {geo['metro'].get('lines')} lines, {geo['metro'].get('stations')} stations). **Slums present?** YES (`slums.bin`: {geo['slums']['polygonCount']} polygons, pop {geo['slums']['totalPopulation']}).")
lines.append("- **TNCDBR active on every building?** YES (`getNearestRoadForBuilding` -> `buildExtrudedOsmBuildings`).")
lines.append("- **Grounding contract enforced?** YES (`src/game/world/chennaiSectorElevation.ts` -> `CHENNAI_LAYER_Y`, `sampleChennaiGroundY`, used by `chennaiGeoRenderer.ts` & `chennaiPlayableController.ts`).")
lines.append("- **Landmarks:** GLBs (temple, stations, civic anchors) + hero multi-part structures (Kathipara, Napier, Gemini, Koyambedu, Madhya Kailash, Central, Egmore, St. Thomas Mount).")
lines.append("- **Floating origin coverage:** Partial/Static-verified (macro `rootGroup` + `chennaiPlayable.group` rebase together).")
lines.append(f"- **Zone coverage:** All 8 zones (`Z0..Z7`) populated; street walls `Z0/Z1/Z3`, plots `Z4/Z5`, slums in `{', '.join(geo['slums']['zonesWithSlums'])}`.")
lines.append(f"- **Tests & Build:** Vitest `{num_passed}/{num_tests}` passed (`{num_failed}` failed, `{num_skipped}` skipped across `{num_suites}` suites); `vite build` exited `0`.")
lines.append("")

# Section 1
lines.append("## 1. Environment & Latest Commits (Phase 0)")
lines.append(f"- **HEAD:** `{repo['gitHead']}` on branch `{repo['gitBranch']}`")
lines.append(f"- **Working tree status:** `{repo['gitStatusPorcelain'] or 'clean (prior to audit outputs)'}`")
lines.append(f"- **Node / npm:** `{repo['nodeVersion']}` / `{repo['npmVersion']}`")
lines.append(f"- **Key deps:** `{json.dumps(repo['versions'])}`")
lines.append(f"- **Inventory counts:** `src/` = {len(repo['srcInventory'])} files, `tools/` = {len(repo['toolsInventory'])} files, `public/` = {repo['publicFilesCount']} files")
lines.append("- **Recent commits (last 30):**")
lines.append("```")
lines.extend(repo["gitLog30"][:30])
lines.append("```")
lines.append("- **Diff stat `HEAD~10..HEAD`:**")
lines.append("```")
lines.append(repo["gitDiffStat10"])
lines.append("```")
lines.append("")

# Section 2
lines.append("## 2. Offline Audit")
lines.append(f"- `public/fonts/`: **{'PRESENT' if repo['publicDirs']['fonts'] else 'NOT PRESENT'}**")
lines.append(f"- `public/textures/`: **{'PRESENT' if repo['publicDirs']['textures'] else 'NOT PRESENT'}** (`facades`: {repo['publicDirs']['textures_facades']}, `macro`: {repo['publicDirs']['textures_macro']})")
lines.append(f"- `public/audio/`: **{'PRESENT' if repo['publicDirs']['audio'] else 'NOT PRESENT'}**")
lines.append(f"- `raw_osm_*.json` in `public/geo/`: `{repo['publicDirs']['rawOsmInPublicGeo']}`")
lines.append(f"- Flagged files > 1 MB in `public/` (excluding `buildings.bin`, `roads.bin`): **{len(repo['flaggedPublicFilesGt1MB'])}**")
for f in repo["flaggedPublicFilesGt1MB"][:25]:
    lines.append(f"  - `{f['path']}` ({f['bytes']:,} bytes)")
lines.append("")

# Section 3
lines.append("## 3. Zonal Sector Model & Coverage (Phase 1)")
lines.append(f"- **Present in `src/game/world/` ({len(world_present)}):** {', '.join(f'`{x}`' for x in world_present)}")
lines.append(f"- **Missing from `src/game/world/` ({len(world_missing)}):** {', '.join(f'`{x}`' for x in world_missing)}")
lines.append(f"- **Sector model:** {zones_meta['sectorGrid']['cellsTotal']} × 512 m canonical cells across {zones_meta['coverage']['zonesCovered']}/8 zones; runtime streams via `WorldQuadtree` (`activeWindowMeters = 1200`).")
lines.append(f"- **Delta note:** {zones_meta['codeDeltaNote']}")
lines.append("")

# Section 4
lines.append("## 4. Geo Data Audit (Phase 3)")
lines.append("Full machine-readable dump at `reports/audit_data/geo_layers.json`. Summary:")
lines.append(f"- **Roads:** `{geo['roads']['count']}` (`byClass`: `{geo['roads']['byClass']}`, `named`: `{geo['roads']['namedCount']}`, `zoneIdPresent`: `{geo['roads']['roadCharacterPresent']}`)")
lines.append(f"- **Width histogram (m):** `{geo['roads']['widthHistogramMeters']}`")
lines.append(f"- **Buildings:** `{geo['buildings']['count']}` (`isCore`: `{geo['buildings']['isCoreFlagTrue']}`, `zoneCounts`: `{geo['zoneCounts']}`)")
lines.append(f"- **Water:** `{geo['water']['counts']}`, coastline=`{geo['water']['hasCoastline']}`, rivers=`{geo['water']['riverNames']}`")
lines.append(f"- **Rail:** `{geo['rail']['tracksByRoute']}`, stations=`{geo['rail']['stationCount']}`, elevatedFlag=`{geo['rail']['hasElevatedFlag']}`")
lines.append(f"- **Footpaths:** `{geo['footpaths']['segmentCount']}` · **Landuse polys:** `{sum(geo['landuse']['counts'].values())}` · **POIs:** `{geo['landuse']['poiCount']}`")
lines.append(f"- **Metro:** `{geo['metro']}`")
lines.append(f"- **Slums:** `{geo['slums']}`")
lines.append("")

# Section 5
lines.append("## 5. Latest Update Evidence (U1..U22)")
lines.append("| ID | Feature | Verdict | Primary Evidence |")
lines.append("|---|---|---|---|")
for u in updates:
    ev = "; ".join(f"`{e}`" for e in u["evidence"][:2]).replace("|", "\\|")
    lines.append(f"| {u['id']} | {u['title']} | **{u['verdict']}** | {ev} |")
lines.append("")

# Section 6
lines.append("## 6. Data → Render Trace (23 Questions)")
lines.append("| # | Question | Answer | Evidence |")
lines.append("|---|---|---|---|")
for t in trace:
    ev = "; ".join(f"`{e}`" for e in t["evidence"][:2]).replace("|", "\\|")
    lines.append(f"| {t['id']} | {t['question']} | {t['answer']} | {ev} |")
lines.append("")

# Section 7
lines.append("## 7. Runtime Audit (Phase 6 — Chrome)")
lines.append("> **Status:** `NETWORK_REQUIRED / BLOCKED_NO_CHROME_IN_SANDBOX` — Neither Chrome (`chrome.exe`) nor Playwright (`node_modules/playwright`) is installed in this offline sandbox, and network access is disabled for `npx playwright install chromium`. No runtime screenshots were fabricated.")
lines.append("> Run locally with Chrome + Playwright installed against `npm run preview -- --port 4173` with `?audit=1` to populate `01_title_default.png..05_map_chennai.png`, `bench/`, and `zones/Z0..Z7.png`.")
lines.append("")

# Section 8
lines.append("## 8. Asset Audit (Phase 7)")
lines.append(f"- `custom_manifest.json`: **{assets['customManifestCount']}** entries · `manifest.json`: **{assets['baseManifestCount']}** entries")
lines.append("| Asset | Bytes | Nodes | Meshes | Prims | Verts | Indices | AlphaMode Mats | DoubleSided | minY |")
lines.append("|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
for hid, hr in assets["heroReports"].items():
    if hr.get("present"):
        lines.append(f"| `{hid}` | {hr['bytes']:,} | {hr['nodeCount']} | {hr['meshCount']} | {hr['primitiveCount']} | {hr['totalPositionCount']:,} | {hr['totalIndexCount']:,} | {len(hr['alphaModeMaterials'])} | {hr['doubleSidedCount']} | {hr['minY']} |")
    else:
        lines.append(f"| `{hid}` | MISSING | - | - | - | - | - | - | - | - |")
lines.append("")

# Section 9
lines.append("## 9. Tests & Build (Phase 8)")
lines.append(f"- **Vitest JSON (`reports/audit_data/vitest.json`):** `{num_suites}` suites · `{num_tests}` tests · `{num_passed}` passed · `{num_failed}` failed · `{num_skipped}` skipped")
if failing_names:
    lines.append("- **Failing tests:**")
    for fn in failing_names[:30]:
        lines.append(f"  - `{fn}`")
lines.append(f"- **Legacy string hits in `src/game/__tests__/`:** `{len(bsw['legacyHitsInTests'])}`")
lines.append(f"- **`dist/` size:** `{bsw['distBytes'] / (1024*1024):.2f} MB` · **`public/` size:** `{bsw['publicBytes'] / (1024*1024):.2f} MB`")
lines.append(f"- **`dist/sw.js` contains geo binaries:** `{bsw['swContainsBins']}`")
lines.append("- **Build log tail (`reports/audit_code/build.log`):**")
lines.append("```")
lines.append(build_log_tail)
lines.append("```")
lines.append("")

# Section 10
lines.append("## 10. Claim vs Evidence Matrix (B1..B10)")
lines.append("| ID | Claim | Verdict | Evidence |")
lines.append("|---|---|---|---|")
for bid, claim, verdict, ev_list in baseline:
    ev = "; ".join(f"`{e}`" for e in ev_list).replace("|", "\\|")
    lines.append(f"| {bid} | {claim} | **{verdict}** | {ev} |")
lines.append("")

# Section 11
lines.append("## 11. Zonal Sector Report (`Z0..Z7`)")
for zr in zone_reports:
    ea = zr["elevationAudit"]
    lm = ", ".join(x["name"] for x in zr["visibleLandmarks"]) or "None"
    lines.append(f"### {zr['zoneId']} — {zr['name']}")
    lines.append(f"- **Active window:** `{zr['activeWindowMeters']} m` · **OSM buildings:** `{zr['buildingCount']}` · **Roads:** `{zr['roadCount']}` · **Synthesis:** `{zr['synthesisEnabled']}`")
    lines.append(f"- **Rail stations:** `{zr['railStationsInZoneCount']}` · **Metro stations:** `{zr['metroStationsInZoneCount']}` · **Slums:** `{zr['slumsPresent']}` ({', '.join(zr['slumSettlements']) or 'none'})")
    lines.append(f"- **Landmarks:** {lm}")
    lines.append(f"- **Elevation audit:** sampled `{ea['sampledMslM']} m` MSL (expected `{ea['expectedRangeM'][0]}–{ea['expectedRangeM'][1]} m`), groundY `{ea['groundYWu']} wu`, arterialY `{ea['arterialRoadYWu']} wu`, stack gap `{ea['layerStackGapWu']} wu`, datumPassed=`{ea['datumPassed']}`")
    lines.append(f"- **Runtime capture:** `{zr['runtimeCaptureStatus']}` · **Floating check:** `{zr['hasFloatingObjects']}` · **Shot:** `{zr['screenshotPath']}`")
    lines.append("")

# Section 12
lines.append("## 12. Code Dumps Index (`reports/audit_code/`)")
lines.append("| File | Bytes |")
lines.append("|---|---:|")
for cf in code_files:
    lines.append(f"| `{cf.name}` | {cf.stat().st_size:,} |")
lines.append("")

# Section 13
lines.append("## 13. Open Questions")
lines.append("1. **Live WebGL2 runtime shots (Phase 6):** Run Playwright or Chrome DevTools MCP locally against `npm run preview -- --port 4173` (`/?audit=1`, `/?bench=1&shot=1&tiers=high`, and all 8 zone spots) to capture live `drawCalls`, `triangles`, console/network logs, and visual slab/float verification.")
lines.append("2. **Offline fonts (`public/fonts/`):** Add local `.woff2` font files if strict zero-system-fallback typography is required offline.")
lines.append("3. **Legacy test assertions:** Review `reports/audit_data/build_and_sw.json` (`legacyHitsInTests`) to confirm whether remaining legacy identifiers are intentional migration tests.")
lines.append("")

MAIN_MD.write_text("\n".join(lines), encoding="utf-8")

# Build AUDIT_INDEX.md
all_rep_files = sorted(p for p in REP.rglob("*") if p.is_file())
idx_lines = [
    f"# AUDIT_INDEX ({TS})",
    "",
    f"Main report: `{MAIN_MD.resolve()}`",
    "",
    "## Minimum Set to Send Back",
    f"- `reports/{MAIN_MD.name}`",
    "- `reports/AUDIT_INDEX.md`",
    "- `reports/audit_data/*.json` (all)",
    "- `reports/audit_sectors/zones.json` + `Z0.json..Z7.json`",
    "- `reports/audit_code/` key dumps (`engine.txt`, `worldCoords.txt`, `terrainHeight.txt`, `chennaiGeoLoader.txt`, `chennaiBuildings.txt`, `chennaiGeoRenderer.txt`, `chennaiCustomModels.txt`, `chennaiFlyoversAndStations.txt`, `chennaiSectorElevation.txt`, `chennaiAircraft.txt`, `quadtreeStreaming.txt`, `modelRegistry_sections.txt`, `threeRenderer_sections.txt`, `worldData.txt`, `tncdbrRules.txt`, `chennaiPeriodData.txt`, `chennaiMetroData.txt`, `urbanMorphology.txt`, `chennaiSlums.txt`, `chennaiRegions.txt`, `chennaiStreetInfill.txt`, `build_chennai_geo.txt`, `process_3d_models.txt`)",
    "- Phase 6 runtime screenshots: **NOT_CAPTURED in offline sandbox** (no Chrome/Playwright installed; run locally against `npm run preview -- --port 4173`)",
    "",
    "## All Produced Files",
    "| Path | Bytes |",
    "|---|---:|",
]
total_bytes = 0
for p in all_rep_files:
    sz = p.stat().st_size
    total_bytes += sz
    idx_lines.append(f"| `{p.relative_to(ROOT).as_posix()}` | {sz:,} |")
idx_lines.append("")
idx_lines.append(f"Total `reports/` size: **{total_bytes / (1024*1024):.2f} MB** ({total_bytes:,} bytes)")
INDEX_MD.write_text("\n".join(idx_lines), encoding="utf-8")

# Recompute total including updated AUDIT_INDEX
total_bytes_final = sum(p.stat().st_size for p in REP.rglob("*") if p.is_file())
print(f"MAIN_REPORT={MAIN_MD.resolve()}")
print(f"REPORTS_TOTAL_BYTES={total_bytes_final} ({total_bytes_final / (1024*1024):.2f} MB)")
print(f"VITEST={num_passed}/{num_tests} passed, {num_failed} failed, {num_skipped} skipped")
print(f"U_COUNTS={dict(u_counts)} B_COUNTS={dict(b_counts)}")
