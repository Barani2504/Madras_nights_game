#!/usr/bin/env python3
"""
tools/audit_phase2_roads_buildings.py — Phase 2 Forensic Road Width & Building Gap Audit

Produces exact, reproducible measurements from local OSM cache (`tools/cache/`)
and compiled MNG1 binaries (`public/geo/*.bin`) with zero network requests:
  1. Road width provenance: `tagged` (OSM width/lanes), `measured_from_open_data`
     (named corridor GCC/CMDA/NH floor), or `default` (class fallback).
  2. Road width bands & 5-9 m breakdown across Z0..Z7.
  3. Building coverage gap per zone (OSM count, road km, buildings/road-km)
     BEFORE any generated infill, plus George Town (Z1) non-conforming buildings.
  4. Approximate building-to-road and building-to-building overlap counts.

Output: reports/phase2_road_building_audit.json
"""

from __future__ import annotations

import collections
import json
import math
import os
import struct
from typing import Any, Dict, List, Tuple

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
GEO_DIR = os.path.join(ROOT, "public", "geo")
CACHE_DIR = os.path.join(ROOT, "tools", "cache")
OUT_PATH = os.path.join(ROOT, "reports", "phase2_road_building_audit.json")

WU_PER_M = 1.35

CORRIDOR_TOKENS = (
    "outer ring road", "orr", "pallavaram", "thoraipakkam", "radial road",
    "chennai bypass", "rajiv gandhi", "old mahabalipuram", "omr",
    "grand southern trunk", "gst road", "nh 45", "nh 32",
    "poonamallee high", "grand western trunk", "grand northern trunk", "gnt road",
    "nh 5", "nh 16", "mount-poonamallee", "mount poonamallee", "sh 55", "sh-55",
    "thiruvottiyur high", "nsc bose", "netaji subhas chandra bose",
    "gandhi-irwin", "gandhi irwin", "anna salai", "mount road",
    "jawaharlal nehru", "inner ring",
)


def read_mng1(filename: str) -> Tuple[Dict[str, Any], Tuple[float, ...], Tuple[int, ...]]:
    path = os.path.join(GEO_DIR, filename)
    with open(path, "rb") as f:
        blob = f.read()
    magic, ver, jlen, flags = struct.unpack_from("<4sIII", blob, 0)
    if magic != b"MNG1":
        raise ValueError(f"{filename} invalid magic {magic!r}")
    hdr = json.loads(blob[16 : 16 + jlen].decode("utf-8").strip())
    nc = int(hdr.get("coordsFloatCount", 0))
    nm = int(hdr.get("metaIntCount", 0))
    coords = struct.unpack_from(f"<{nc}f", blob, int(hdr["coordsByteOffset"])) if nc else ()
    meta = struct.unpack_from(f"<{nm}i", blob, int(hdr["metaByteOffset"])) if nm else ()
    return hdr, coords, meta


def audit_raw_osm_roads() -> Dict[str, Any]:
    raw_maj = json.load(open(os.path.join(CACHE_DIR, "raw_osm_roads_major.json"), encoding="utf-8"))
    raw_loc = json.load(open(os.path.join(CACHE_DIR, "raw_osm_roads_local.json"), encoding="utf-8"))
    seen = set()
    prov = collections.Counter()
    by_hw = collections.Counter()
    local_5_9_prov = collections.Counter()
    sample_tagged: List[Dict[str, Any]] = []

    for e in raw_maj.get("elements", []) + raw_loc.get("elements", []):
        if e.get("type") != "way" or e.get("id") in seen:
            continue
        seen.add(e["id"])
        t = e.get("tags") or {}
        hw = str(t.get("highway", ""))
        if hw in ("footway", "cycleway", "path", "pedestrian", "steps", ""):
            continue
        by_hw[hw] += 1
        name_low = (str(t.get("name", "")) + " " + str(t.get("ref", ""))).lower()
        has_width = isinstance(t.get("width"), str) and t["width"].strip() != ""
        has_lanes = isinstance(t.get("lanes"), str) and t["lanes"].strip() != ""
        is_corridor = any(tok in name_low for tok in CORRIDOR_TOKENS)
        if has_width:
            p = "tagged"
            prov["tagged_width"] += 1
            if len(sample_tagged) < 12:
                sample_tagged.append({"highway": hw, "name": t.get("name", ""), "width": t["width"], "lanes": t.get("lanes", "")})
        elif has_lanes:
            p = "tagged"
            prov["tagged_lanes"] += 1
        elif is_corridor:
            p = "measured_from_open_data"
            prov["measured_from_open_data"] += 1
        else:
            p = "default"
            prov["default"] += 1
        if hw in ("residential", "unclassified", "service", "living_street"):
            local_5_9_prov[p] += 1

    total = sum(prov.values())
    return {
        "totalUniqueOsmWays": total,
        "provenanceCounts": dict(prov),
        "provenancePct": {k: round(v * 100.0 / max(1, total), 2) for k, v in prov.items()},
        "localRoadCandidateProvenance": dict(local_5_9_prov),
        "highwayTypeCounts": dict(by_hw.most_common()),
        "sampleTaggedWidthWays": sample_tagged,
    }


def main() -> None:
    osm_roads = audit_raw_osm_roads()
    rh, rc, rm = read_mng1("roads.bin")
    bh, bc, bm = read_mng1("buildings.bin")
    wh, wc, wm = read_mng1("water.bin")
    railh, railc, railm = read_mng1("rail.bin")

    rstride = int(rh.get("metaStride", 6))
    bstride = int(bh.get("metaStride", 6))
    rnames = rh.get("names", [])

    # Road width bands and road km per zone
    width_bands = collections.Counter()
    road_km_by_zone = collections.defaultdict(float)
    road_count_by_zone = collections.Counter()
    band_5_9_by_zone = collections.Counter()
    cell_size = 120.0
    road_grid: Dict[Tuple[int, int], List[Tuple[float, float, float, float, float]]] = collections.defaultdict(list)
    rail_grid: Dict[Tuple[int, int], List[Tuple[float, float, float, float]]] = collections.defaultdict(list)

    for idx, off in enumerate(range(0, len(rm), rstride)):
        po = rm[off]
        pc = rm[off + 1]
        w_m = rm[off + 3] / 100.0
        z = rm[off + 5] if rstride >= 6 else 7
        road_count_by_zone[z] += 1
        if w_m < 5.0:
            width_bands["<5m"] += 1
        elif w_m <= 9.0:
            width_bands["5-9m"] += 1
            band_5_9_by_zone[z] += 1
        elif w_m <= 12.0:
            width_bands["9-12m"] += 1
        elif w_m <= 18.0:
            width_bands["12-18m"] += 1
        elif w_m <= 30.5:
            width_bands["18-30.5m"] += 1
        else:
            width_bands[">30.5m"] += 1

        seg_len_wu = 0.0
        hw_wu = w_m * 0.5 * WU_PER_M
        for k in range(pc - 1):
            ax = rc[(po + k) * 2]
            az = rc[(po + k) * 2 + 1]
            bx = rc[(po + k + 1) * 2]
            bz = rc[(po + k + 1) * 2 + 1]
            seg_len_wu += math.hypot(bx - ax, bz - az)
            gx0 = int(math.floor((min(ax, bx) - hw_wu) / cell_size))
            gx1 = int(math.floor((max(ax, bx) + hw_wu) / cell_size))
            gz0 = int(math.floor((min(az, bz) - hw_wu) / cell_size))
            gz1 = int(math.floor((max(az, bz) + hw_wu) / cell_size))
            for gx in range(gx0, gx1 + 1):
                for gz in range(gz0, gz1 + 1):
                    road_grid[(gx, gz)].append((ax, az, bx, bz, hw_wu))
        road_km_by_zone[z] += (seg_len_wu / WU_PER_M) / 1000.0

    # Rail grid for overlap audit
    for off in range(0, len(railm), 3):
        po = railm[off]
        pc = railm[off + 1]
        for k in range(pc - 1):
            ax = railc[(po + k) * 2]
            az = railc[(po + k) * 2 + 1]
            bx = railc[(po + k + 1) * 2]
            bz = railc[(po + k + 1) * 2 + 1]
            gx0 = int(math.floor(min(ax, bx) / cell_size))
            gx1 = int(math.floor(max(ax, bx) / cell_size))
            gz0 = int(math.floor(min(az, bz) / cell_size))
            gz1 = int(math.floor(max(az, bz) / cell_size))
            for gx in range(gx0, gx1 + 1):
                for gz in range(gz0, gz1 + 1):
                    rail_grid[(gx, gz)].append((ax, az, bx, bz))

    def seg_dist(px: float, pz: float, ax: float, az: float, bx: float, bz: float) -> float:
        vx, vz = bx - ax, bz - az
        l2 = vx * vx + vz * vz
        t = 0.0 if l2 < 1e-6 else max(0.0, min(1.0, ((px - ax) * vx + (pz - az) * vz) / l2))
        return math.hypot(px - (ax + t * vx), pz - (az + t * vz))

    # Buildings audit
    blds_by_zone = collections.Counter()
    levels_by_band = collections.Counter()
    z1_nonconforming_gt12m = 0
    z1_nonconforming_gt15m = 0
    road_overlaps = 0
    rail_overlaps = 0
    bld_grid: Dict[Tuple[int, int], List[Tuple[float, float, float, float]]] = collections.defaultdict(list)
    bld_overlaps = 0
    core_blds = 0

    for off in range(0, len(bm), bstride):
        po = bm[off]
        pc = bm[off + 1]
        lev = bm[off + 2]
        h_m = bm[off + 3] / 100.0
        is_core = bm[off + 4] if bstride >= 5 else 0
        z = bm[off + 5] if bstride >= 6 else 7
        if is_core:
            core_blds += 1
        blds_by_zone[z] += 1
        if lev <= 1:
            levels_by_band["1"] += 1
        elif lev == 2:
            levels_by_band["2"] += 1
        elif lev == 3:
            levels_by_band["3"] += 1
        elif lev <= 5:
            levels_by_band["4-5"] += 1
        elif lev <= 10:
            levels_by_band["6-10"] += 1
        else:
            levels_by_band["11+"] += 1
        if z == 1 and h_m > 12.0:
            z1_nonconforming_gt12m += 1
        if z == 1 and h_m > 15.0:
            z1_nonconforming_gt15m += 1

        xs = [bc[(po + k) * 2] for k in range(pc)]
        zs = [bc[(po + k) * 2 + 1] for k in range(pc)]
        cx = sum(xs) / pc
        cz = sum(zs) / pc
        rad = min(22.0, max(3.0, math.hypot(max(xs) - min(xs), max(zs) - min(zs)) * 0.35))
        cell = (int(math.floor(cx / cell_size)), int(math.floor(cz / cell_size)))

        # Check road centerline overlap (centroid strictly inside carriageway half-width)
        hit_road = False
        for ax, az, bx, bz, hw_wu in road_grid.get(cell, ()):
            if seg_dist(cx, cz, ax, az, bx, bz) < hw_wu:
                hit_road = True
                break
        if hit_road:
            road_overlaps += 1

        # Check rail corridor overlap (< 4.5 m track center)
        hit_rail = False
        for ax, az, bx, bz in rail_grid.get(cell, ()):
            if seg_dist(cx, cz, ax, az, bx, bz) < 4.5 * WU_PER_M:
                hit_rail = True
                break
        if hit_rail:
            rail_overlaps += 1

        # Check building-building bounding-circle overlap (same cell)
        b_hit = False
        for ox, oz, orad, _ in bld_grid.get(cell, ()):
            if math.hypot(cx - ox, cz - oz) < (rad + orad) * 0.65:
                b_hit = True
                break
        if b_hit:
            bld_overlaps += 1
        bld_grid[cell].append((cx, cz, rad, h_m))

    # Build zone gap summary (ESTIMATE target: ~110 buildings/road-km in dense urban Chennai)
    ZONE_NAMES = {
        0: "Z0 Central Commercial (T. Nagar / Teynampet)",
        1: "Z1 Old City / Bazaar (George Town / Harbour)",
        2: "Z2 Coastal / Heritage (Marina / Mylapore)",
        3: "Z3 Transit Core (Egmore / Central)",
        4: "Z4 Planned Residential (Anna Nagar / Perambur)",
        5: "Z5 South-West Mixed (Saidapet / Guindy / Velachery)",
        6: "Z6 OMR IT Corridor (Perungudi / Sholinganallur)",
        7: "Z7 ORR / Fringe",
    }
    TARGET_BLDS_PER_ROAD_KM = {0: 140, 1: 180, 2: 110, 3: 120, 4: 120, 5: 110, 6: 90, 7: 55}
    zone_gaps = []
    for z in range(8):
        nb = blds_by_zone[z]
        rkm = round(road_km_by_zone[z], 2)
        actual_density = round(nb / max(0.1, rkm), 1)
        est_target = TARGET_BLDS_PER_ROAD_KM[z]
        est_expected_blds = int(round(rkm * est_target))
        est_gap = max(0, est_expected_blds - nb)
        zone_gaps.append({
            "zoneId": z,
            "name": ZONE_NAMES[z],
            "osmRoads": road_count_by_zone[z],
            "roadsIn5To9mBand": band_5_9_by_zone[z],
            "roadKm": rkm,
            "osmBuildings": nb,
            "actualBuildingsPerRoadKm": actual_density,
            "estimatedTargetBuildingsPerRoadKm": est_target,
            "estimatedExpectedBuildings": est_expected_blds,
            "estimatedGapBuildings": est_gap,
            "coveragePct": round(min(100.0, nb * 100.0 / max(1, est_expected_blds)), 1),
            "targetSource": "ESTIMATE: dense South Indian urban plot density (7-12 m frontage)",
        })

    report = {
        "schemaVersion": 1,
        "osmRoads": osm_roads,
        "roadsBin": {
            "totalSegments": len(rnames),
            "metaStride": rstride,
            "classCounts": rh.get("counts"),
            "roadCharacterCounts": rh.get("roadCharacterCounts"),
            "widthBands": dict(width_bands),
            "band5To9mTotal": width_bands["5-9m"],
            "band5To9mPct": round(width_bands["5-9m"] * 100.0 / max(1, len(rnames)), 2),
        },
        "buildingsBin": {
            "totalBuildings": int(bh.get("buildingCount", 0)),
            "metaStride": bstride,
            "coreBuildings": core_blds,
            "levelsByBand": dict(levels_by_band),
            "georgeTownZ1NonConformingGt12m": z1_nonconforming_gt12m,
            "georgeTownZ1NonConformingGt15m": z1_nonconforming_gt15m,
            "centroidOverlapsRoadCarriageway": road_overlaps,
            "centroidOverlapsRailTrack4p5m": rail_overlaps,
            "approxBuildingBuildingOverlaps": bld_overlaps,
        },
        "zoneCoverageGapReport": zone_gaps,
    }
    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2)
    print(f"Wrote {OUT_PATH}")
    print(f"  roads.bin: {len(rnames)} segs | 5-9m band: {width_bands['5-9m']} ({report['roadsBin']['band5To9mPct']}%)")
    print(f"  OSM width provenance: {osm_roads['provenanceCounts']}")
    print(f"  buildings.bin: {report['buildingsBin']['totalBuildings']} blds | Z1 >12m non-conforming: {z1_nonconforming_gt12m}")
    print(f"  Overlaps: road={road_overlaps}, rail={rail_overlaps}, bld-bld≈{bld_overlaps}")
    for z in zone_gaps:
        print(f"  Z{z['zoneId']}: {z['osmBuildings']:6d} blds / {z['roadKm']:6.1f} km = {z['actualBuildingsPerRoadKm']:5.1f}/km (est target {z['estimatedTargetBuildingsPerRoadKm']}/km -> {z['coveragePct']:5.1f}% coverage, gap≈{z['estimatedGapBuildings']})")


if __name__ == "__main__":
    main()
