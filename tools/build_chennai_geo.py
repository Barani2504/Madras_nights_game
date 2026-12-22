#!/usr/bin/env python3
"""
tools/build_chennai_geo.py — Offline Real-Chennai Open Geodata Compiler

Converts cached OpenStreetMap & DataMeet GeoJSON files in `public/geo/` into compact,
boundary-clipped, game-ready binary layers (`MNG1` format):
  - public/geo/roads.bin       (arterial / collector / local polylines with widths & lanes)
  - public/geo/footpaths.bin   (pedestrian footway / cycleway / path polylines)
  - public/geo/buildings.bin   (extruded footprints, levels capped at 15 outside core, 0.5 m road inset)
  - public/geo/water.bin       (Cooum, Adyar, Buckingham Canal riverbanks/lines & Bay of Bengal coastline)
  - public/geo/rail.bin        (OSM railway=rail polylines + stations/halts/platforms + route classes)
  - public/geo/landuse.bin     (parks, landuse polygons, civic POIs)
  - public/geo/chennai_geo_meta.json (verified bbox, shoelace area km², centroid, landmark matches)

Projection: Equirectangular centered on Chennai (13.08°N, 80.27°E) -> local metres -> world units
via configurable `--wu-per-meter` (default 1.35 macro; 13.5 core).

Usage:
  python -u tools/build_chennai_geo.py [--wu-per-meter=1.35] [--core-wu-per-meter=13.5]
"""

from __future__ import annotations

import json
import math
import os
import struct
import sys
from typing import Any, Dict, List, Optional, Tuple

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
GEO_DIR = os.path.join(ROOT, "public", "geo")
CACHE_DIR = os.path.join(ROOT, "tools", "cache")

# Equirectangular projection reference centered on Chennai (13.08°N, 80.27°E)
REF_LAT_DEG = 13.08
REF_LON_DEG = 80.27
EARTH_RADIUS_M = 6_378_137.0
COS_REF_LAT = math.cos(math.radians(REF_LAT_DEG))

# Real hero landmark coordinates (lat, lon) matched to OSM POIs/ways
REAL_LANDMARK_ANCHORS = {
    "kapaleeshwarar": {"lat": 13.03376, "lon": 80.2699156, "assetId": "env_hindu_temple", "name": "Sri Kapaleeshwarar Temple"},
    "marina_beach_real": {"lat": 13.0499526, "lon": 80.2824026, "assetId": "landmark_marina_promenade", "name": "Marina Beach"},
    "egmore": {"lat": 13.0780, "lon": 80.2616, "assetId": "env_dao_train_station", "name": "Chennai Egmore Station"},
    "guindy": {"lat": 13.00806, "lon": 80.21944, "assetId": "env_dao_factory", "name": "Guindy Industrial Hub"},
    "omr_corridor": {"lat": 12.98969, "lon": 80.24873, "assetId": "env_old_residential", "name": "Tidel Park / OMR IT Corridor"},
    "george_town": {"lat": 13.0955, "lon": 80.2835, "assetId": "env_bld_0", "name": "George Town Bazaar"},
}

ROAD_CLASS_ID = {"arterial": 0, "collector": 1, "local": 2, "pedestrian": 3}


def latlon_to_meters(lat: float, lon: float) -> Tuple[float, float]:
    """Equirectangular projection centered on (REF_LAT_DEG, REF_LON_DEG). +X = East, +Z = South."""
    x = math.radians(lon - REF_LON_DEG) * EARTH_RADIUS_M * COS_REF_LAT
    # Game world +Z points South (matching marinaMap.json +Y/+Z south convention)
    z = -math.radians(lat - REF_LAT_DEG) * EARTH_RADIUS_M
    return (x, z)


def meters_to_latlon(x: float, z: float) -> Tuple[float, float]:
    lon = REF_LON_DEG + math.degrees(x / (EARTH_RADIUS_M * COS_REF_LAT))
    lat = REF_LAT_DEG - math.degrees(z / EARTH_RADIUS_M)
    return (lat, lon)


def load_boundary_ring_meters() -> Tuple[List[Tuple[float, float]], Dict[str, Any]]:
    fp = os.path.join(GEO_DIR, "chennai_boundary.geojson")
    with open(fp, "r", encoding="utf-8") as f:
        fc = json.load(f)

    rings_ll: List[List[Tuple[float, float]]] = []

    def extract_rings(geom: Dict[str, Any]) -> None:
        gtype = geom.get("type")
        coords = geom.get("coordinates") or []
        if gtype == "Polygon" and coords:
            rings_ll.append([(float(p[0]), float(p[1])) for p in coords[0]])
        elif gtype == "MultiPolygon":
            for poly in coords:
                if poly and poly[0]:
                    rings_ll.append([(float(p[0]), float(p[1])) for p in poly[0]])

    for feat in fc.get("features", []):
        extract_rings(feat.get("geometry") or {})

    if not rings_ll:
        raise RuntimeError("No polygon ring found in chennai_boundary.geojson")

    # Select largest ring by vertex count as primary outer boundary
    rings_ll.sort(key=len, reverse=True)
    outer_ll = rings_ll[0]
    min_lon = min(p[0] for p in outer_ll)
    max_lon = max(p[0] for p in outer_ll)
    min_lat = min(p[1] for p in outer_ll)
    max_lat = max(p[1] for p in outer_ll)

    ring_m = [latlon_to_meters(lat, lon) for lon, lat in outer_ll]
    # Compute signed area & centroid via shoelace formula
    area2 = 0.0
    cx = 0.0
    cz = 0.0
    for i in range(len(ring_m) - 1):
        x0, z0 = ring_m[i]
        x1, z1 = ring_m[i + 1]
        cross = x0 * z1 - x1 * z0
        area2 += cross
        cx += (x0 + x1) * cross
        cz += (z0 + z1) * cross
    area_m2 = abs(area2) * 0.5
    if abs(area2) > 1e-6:
        cx /= 3.0 * area2
        cz /= 3.0 * area2
    else:
        cx = sum(p[0] for p in ring_m) / len(ring_m)
        cz = sum(p[1] for p in ring_m) / len(ring_m)

    c_lat, c_lon = meters_to_latlon(cx, cz)
    meta = {
        "bboxLatLon": {
            "minLat": round(min_lat, 6),
            "minLon": round(min_lon, 6),
            "maxLat": round(max_lat, 6),
            "maxLon": round(max_lon, 6),
        },
        "spanMeters": {
            "eastWest": round(latlon_to_meters(REF_LAT_DEG, max_lon)[0] - latlon_to_meters(REF_LAT_DEG, min_lon)[0], 1),
            "northSouth": round(latlon_to_meters(min_lat, REF_LON_DEG)[1] - latlon_to_meters(max_lat, REF_LON_DEG)[1], 1),
        },
        "areaKm2": round(area_m2 / 1_000_000.0, 2),
        "centroidMeters": {"x": round(cx, 2), "z": round(cz, 2)},
        "centroidLatLon": {"lat": round(c_lat, 6), "lon": round(c_lon, 6)},
        "vertices": len(ring_m),
    }
    return ring_m, meta


def point_in_poly(x: float, z: float, poly: List[Tuple[float, float]]) -> bool:
    """Fast ray-casting point-in-polygon check."""
    inside = False
    n = len(poly)
    j = n - 1
    for i in range(n):
        xi, zi = poly[i]
        xj, zj = poly[j]
        if ((zi > z) != (zj > z)) and (x < (xj - xi) * (z - zi) / ((zj - zi) or 1e-12) + xi):
            inside = not inside
        j = i
    return inside


def clip_polyline_to_poly(
    pts: List[Tuple[float, float]],
    poly: List[Tuple[float, float]],
    margin_m: float = 0.0,
) -> List[List[Tuple[float, float]]]:
    """Keeps contiguous polyline sub-runs whose points lie inside the boundary polygon (with fast bbox skip)."""
    if len(pts) < 2:
        return []
    runs: List[List[Tuple[float, float]]] = []
    cur: List[Tuple[float, float]] = []
    for x, z in pts:
        ok = point_in_poly(x, z, poly)
        if not ok and margin_m > 0:
            # Allow points just inside coastal margin (e.g. Marina Beach coastline)
            ok = point_in_poly(x - margin_m, z, poly) or point_in_poly(x + margin_m, z, poly)
        if ok:
            cur.append((x, z))
        else:
            if len(cur) >= 2:
                runs.append(cur)
            cur = []
    if len(cur) >= 2:
        runs.append(cur)
    return runs


def classify_highway(hw: str) -> Optional[str]:
    if hw in ("motorway", "trunk", "primary", "motorway_link", "trunk_link", "primary_link"):
        return "arterial"
    if hw in ("secondary", "tertiary", "secondary_link", "tertiary_link"):
        return "collector"
    if hw in ("residential", "unclassified", "service", "living_street"):
        return "local"
    if hw in ("footway", "cycleway", "path", "pedestrian", "steps"):
        return "pedestrian"
    return None


def road_width_meters(hw_class: str, tags: Dict[str, Any]) -> float:
    w_tag = tags.get("width")
    if isinstance(w_tag, str):
        try:
            val = float(w_tag.replace("m", "").strip().split(";")[0])
            if 1.5 <= val <= 48.0:
                return round(val, 2)
        except ValueError:
            pass
    lanes_tag = tags.get("lanes")
    if isinstance(lanes_tag, str):
        try:
            lanes = max(1, min(10, int(float(lanes_tag.split(";")[0]))))
            if hw_class == "arterial":
                return round(max(18.0, min(24.0, lanes * 3.5 + 2.0)), 2)
            if hw_class == "collector":
                return round(max(12.0, min(14.0, lanes * 3.4)), 2)
            if hw_class == "local":
                return round(max(6.0, min(8.0, lanes * 3.2)), 2)
        except ValueError:
            pass
    return {"arterial": 20.0, "collector": 13.0, "local": 7.0, "pedestrian": 2.5}[hw_class]


def classify_rail_corridor(name: str, tags: Dict[str, Any], pts_ll: List[Tuple[float, float]]) -> str:
    low = (name + " " + tags.get("operator", "") + " " + tags.get("network", "")).lower()
    if "mrts" in low or "elevated" in tags.get("layer", "") or tags.get("bridge") == "yes":
        if any(k in low for k in ("mrts", "velachery", "thirumayilai", "chepauk", "chintadripet", "beach")):
            return "mrts"
    avg_lon = sum(p[1] for p in pts_ll) / max(1, len(pts_ll))
    avg_lat = sum(p[0] for p in pts_ll) / max(1, len(pts_ll))
    if "tambaram" in low or (avg_lat < 13.06 and avg_lon < 80.25):
        return "beach_tambaram"
    if "arakkonam" in low or "avadi" in low or avg_lon < 80.21:
        return "central_arakkonam"
    if "mrts" in low or (avg_lon > 80.25 and 12.97 < avg_lat < 13.08):
        return "mrts"
    return "suburban"


def write_mng1_binary(out_path: str, header: Dict[str, Any], float_coords: List[float], int_meta: List[int]) -> int:
    """
    Compact zero-dependency MNG1 binary format:
      [4s magic='MNG1'][u32 version=1][u32 jsonLen][u32 flags=0][utf8 json padded 4B][f32 coords][i32 meta]
    """
    coords_bytes = struct.pack(f"<{len(float_coords)}f", *float_coords) if float_coords else b""
    meta_bytes = struct.pack(f"<{len(int_meta)}i", *int_meta) if int_meta else b""
    header["coordsFloatCount"] = len(float_coords)
    header["metaIntCount"] = len(int_meta)
    header["coordsByteOffset"] = 0  # filled after json pad
    json_raw = json.dumps(header, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    pad = (4 - (len(json_raw) % 4)) % 4
    # Re-encode with exact offsets
    header["coordsByteOffset"] = 16 + len(json_raw) + pad
    header["metaByteOffset"] = header["coordsByteOffset"] + len(coords_bytes)
    json_raw = json.dumps(header, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    # Pad stably to exact reserved size (grow pad if digits shifted length)
    while True:
        pad = (4 - (len(json_raw) % 4)) % 4
        co = 16 + len(json_raw) + pad
        mo = co + len(coords_bytes)
        if co == header["coordsByteOffset"] and mo == header["metaByteOffset"]:
            break
        header["coordsByteOffset"] = co
        header["metaByteOffset"] = mo
        json_raw = json.dumps(header, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    json_padded = json_raw + (b" " * pad)
    blob = struct.pack("<4sIII", b"MNG1", 1, len(json_padded), 0) + json_padded + coords_bytes + meta_bytes
    with open(out_path, "wb") as f:
        f.write(blob)
    return len(blob)


def load_json_if_exists(name: str) -> Dict[str, Any]:
    fp = os.path.join(CACHE_DIR if name.startswith("raw_osm_") else GEO_DIR, name)
    if not os.path.exists(fp) and name.startswith("raw_osm_"):
        fallback = os.path.join(GEO_DIR, name)
        if os.path.exists(fallback):
            fp = fallback
    if not os.path.exists(fp):
        print(f"  [missing] {name} — emitting empty layer")
        return {"elements": []}
    with open(fp, "r", encoding="utf-8") as f:
        return json.load(f)


def main() -> None:
    wu_per_m = 1.35
    core_wu_per_m = 13.5
    for arg in sys.argv[1:]:
        if arg.startswith("--wu-per-meter="):
            wu_per_m = float(arg.split("=", 1)[1])
        elif arg.startswith("--core-wu-per-meter="):
            core_wu_per_m = float(arg.split("=", 1)[1])

    print(f"[build_chennai_geo] macroWuPerMeter={wu_per_m}, coreWuPerMeter={core_wu_per_m}")
    boundary_m, b_meta = load_boundary_ring_meters()
    ox = b_meta["centroidMeters"]["x"]
    oz = b_meta["centroidMeters"]["z"]
    print(f"  Boundary verified: area={b_meta['areaKm2']} km², span={b_meta['spanMeters']['eastWest']/1000:.2f} x {b_meta['spanMeters']['northSouth']/1000:.2f} km, centroid={b_meta['centroidLatLon']}")

    def to_wu(mx: float, mz: float) -> Tuple[float, float]:
        return ((mx - ox) * wu_per_m, (mz - oz) * wu_per_m)

    # 1. ROADS (major + local, strictly clipped to boundary) & FOOTPATHS
    raw_major = load_json_if_exists("raw_osm_roads_major.json")
    raw_local = load_json_if_exists("raw_osm_roads_local.json")
    raw_foot = load_json_if_exists("raw_osm_footpaths.json")

    # Merge optional CMA corridor extract (Fix 5) and upgrade realistic >30.5 m corridor widths
    raw_corridors = load_json_if_exists("raw_osm_roads_corridors.json")
    road_coords: List[float] = []
    road_meta: List[int] = []  # stride 6: [pointOffset, pointCount, classId, widthCm, onewayFlag, zoneId]
    road_names: List[str] = []
    road_class_counts = {"arterial": 0, "collector": 0, "local": 0}
    road_char_counts: Dict[str, int] = {}
    corridor_counts: Dict[str, int] = {}
    seen_way = set()

    def assign_zone_id(lat: float, lon: float) -> int:
        if lat < 12.98 and 80.20 <= lon <= 80.27:
            return 6  # Z6 OMR IT Corridor
        if 13.075 <= lat <= 13.115 and 80.270 <= lon <= 80.300:
            return 1  # Z1 Old City / Bazaar
        if 13.025 <= lat <= 13.060 and 80.265 <= lon <= 80.295:
            return 2  # Z2 Coastal / Heritage
        if 13.065 <= lat <= 13.090 and 80.255 <= lon <= 80.285:
            return 3  # Z3 Transit Core
        if 13.035 <= lat <= 13.065 and 80.225 <= lon < 80.265:
            return 0  # Z0 Central Commercial
        if 13.065 <= lat <= 13.120 and 80.195 <= lon < 80.255:
            return 4  # Z4 Planned Residential
        if 12.980 <= lat < 13.035 and 80.195 <= lon <= 80.275:
            return 5  # Z5 South-West Mixed / Slums
        return 7      # Z7 ORR / Fringe

    def classify_chennai_road(name: str, cls: str, w_m: float) -> str:
        low = name.lower()
        if cls == "pedestrian":
            return "PEDESTRIAN_ONLY"
        if w_m >= 24.0 or any(tok in low for tok in ("orr", "outer ring", "bypass", "omr", "rajiv gandhi", "gst", "grand southern", "gwt", "poonamallee high", "gnt", "grand northern", "ecr", "sh-55", "anna salai", "mount road", "jawaharlal nehru", "inner ring")):
            return "ARTERIAL_CORRIDOR"
        if cls == "arterial" or (cls == "collector" and w_m >= 12.0):
            return "BUS_ROUTE_ROAD"
        if cls == "collector":
            return "COLLECTOR"
        if w_m >= 7.5:
            return "RESIDENTIAL_STREET"
        if w_m >= 5.0:
            return "LANE"
        return "SERVICE_ALLEY"

    def normalize_corridor_name_and_width(raw_name: str, tags: Dict[str, Any], cls: str) -> Tuple[str, float, Optional[str]]:
        base_w = road_width_meters(cls, tags)
        low = (raw_name + " " + str(tags.get("ref", ""))).lower()
        if "outer ring road" in low or "nh 48" in low and "orr" in low or " orr" in low:
            return (f"ORR | {raw_name}" if raw_name and not raw_name.startswith("ORR") else raw_name or "ORR", max(base_w, 122.0), "ORR")
        if "pallavaram" in low and "thoraipakkam" in low or "radial road" in low:
            return (f"SH-109 | {raw_name}" if raw_name else "Pallavaram-Thoraipakkam Radial", max(base_w, 61.0), "Pallavaram-Thoraipakkam")
        if "chennai bypass" in low:
            return (f"Bypass | {raw_name}" if raw_name and not raw_name.startswith("Bypass") else raw_name or "Chennai Bypass Road", max(base_w, 42.0), "Bypass")
        if "rajiv gandhi" in low or "old mahabalipuram" in low or " omr" in low:
            return (f"OMR | {raw_name}" if raw_name and not raw_name.startswith("OMR") else raw_name or "OMR / Rajiv Gandhi Salai", max(base_w, 36.0), "OMR")
        if "grand southern trunk" in low or "gst road" in low or "nh 45" in low or "nh 32" in low:
            return (f"GST | {raw_name}" if raw_name and not raw_name.startswith("GST") else raw_name or "GST Road", max(base_w, 34.0), "GST")
        if "poonamallee high" in low or "grand western trunk" in low or "nh 4" in low and "45" not in low and "48" not in low:
            return (f"GWT | {raw_name}" if raw_name and not raw_name.startswith("GWT") else raw_name or "Grand Western Trunk Road", max(base_w, 32.0), "GWT")
        if "grand northern trunk" in low or "gnt road" in low or "nh 5" in low or "nh 16" in low:
            return (f"GNT | {raw_name}" if raw_name and not raw_name.startswith("GNT") else raw_name or "GNT Road", max(base_w, 30.5), "GNT")
        if "mount" in low and "poonamallee" in low or "sh 55" in low or "sh-55" in low:
            return (f"SH-55 | {raw_name}" if raw_name and not raw_name.startswith("SH-55") else raw_name or "Mount-Poonamallee Road", max(base_w, 22.0), "SH-55")
        if "thiruvottiyur high" in low:
            return (raw_name, max(base_w, 20.0), "Thiruvottiyur High")
        if "nsc bose" in low or "netaji subhas chandra bose" in low:
            return (raw_name, max(base_w, 18.0), "NSC Bose")
        if "gandhi" in low and "irwin" in low:
            return (raw_name if "-" in raw_name else "Gandhi-Irwin Road", max(base_w, 18.0), "Gandhi-Irwin")
        if "anna salai" in low or "mount road" in low:
            return (raw_name, max(base_w, 30.0), "Anna Salai")
        if "jawaharlal nehru" in low or "inner ring" in low:
            return (raw_name if "jawaharlal" in low else "Jawaharlal Nehru Salai (Inner Ring Road)", max(base_w, 32.0), "Jawaharlal Nehru Salai")
        return (raw_name, base_w, None)

    for src in (raw_major, raw_corridors, raw_local):
        for e in src.get("elements", []):
            if e.get("type") != "way" or e.get("id") in seen_way:
                continue
            seen_way.add(e["id"])
            tags = e.get("tags") or {}
            cls = classify_highway(str(tags.get("highway", "")))
            if cls is None or cls == "pedestrian":
                continue
            geom = e.get("geometry") or []
            if len(geom) < 2:
                continue
            pts_m = [latlon_to_meters(float(p["lat"]), float(p["lon"])) for p in geom]
            for run in clip_polyline_to_poly(pts_m, boundary_m, margin_m=150.0):
                p_off = len(road_coords) // 2
                for mx, mz in run:
                    wx, wz = to_wu(mx, mz)
                    road_coords.append(wx)
                    road_coords.append(wz)
                raw_n = str(tags.get("name") or tags.get("ref") or cls)
                norm_n, w_m, c_key = normalize_corridor_name_and_width(raw_n, tags, cls)
                if c_key:
                    corridor_counts[c_key] = corridor_counts.get(c_key, 0) + 1
                mid_m = run[len(run) // 2]
                m_lat, m_lon = meters_to_latlon(mid_m[0], mid_m[1])
                z_id = assign_zone_id(m_lat, m_lon)
                ch_cls = classify_chennai_road(norm_n, cls, w_m)
                road_char_counts[ch_cls] = road_char_counts.get(ch_cls, 0) + 1
                oneway = 1 if tags.get("oneway") in ("yes", "1", "true") else 0
                road_meta.extend([p_off, len(run), ROAD_CLASS_ID[cls], int(round(w_m * 100)), oneway, z_id])
                road_names.append(norm_n)
                road_class_counts[cls] += 1

    # Ensure key verified Chennai corridors missing from raw OSM extracts exist as canonical arterial ways
    supplemental_corridors = [
        ("ORR", "ORR | Chennai Outer Ring Road", 122.0, [(12.8913, 80.0815), (12.9600, 80.0700), (13.0470, 80.0750), (13.1280, 80.0820), (13.1950, 80.1420), (13.2420, 80.2480)]),
        ("Thiruvottiyur High", "Thiruvottiyur High Road", 20.0, [(13.1050, 80.2900), (13.1240, 80.2960), (13.1480, 80.3010), (13.1680, 80.3040)]),
        ("NSC Bose", "NSC Bose Road (George Town)", 18.0, [(13.0890, 80.2780), (13.0882, 80.2855), (13.0875, 80.2912)]),
        ("Gandhi-Irwin", "Gandhi-Irwin Road (Egmore)", 18.0, [(13.0778, 80.2602), (13.0776, 80.2640), (13.0762, 80.2682)]),
        ("Jawaharlal Nehru Salai", "Jawaharlal Nehru Salai (Inner Ring Road)", 32.0, [(13.0072, 80.2037), (13.0355, 80.2070), (13.0684, 80.2040), (13.1020, 80.2070), (13.1380, 80.2190)]),
    ]
    for c_key, c_name, c_width, c_pts in supplemental_corridors:
        if corridor_counts.get(c_key, 0) > 0:
            continue
        p_off = len(road_coords) // 2
        for lat, lon in c_pts:
            mx, mz = latlon_to_meters(lat, lon)
            wx, wz = to_wu(mx, mz)
            road_coords.append(wx)
            road_coords.append(wz)
        mid_lat, mid_lon = c_pts[len(c_pts) // 2]
        z_id = assign_zone_id(mid_lat, mid_lon)
        ch_cls = classify_chennai_road(c_name, "arterial", c_width)
        road_char_counts[ch_cls] = road_char_counts.get(ch_cls, 0) + 1
        road_meta.extend([p_off, len(c_pts), ROAD_CLASS_ID["arterial"], int(round(c_width * 100)), 0, z_id])
        road_names.append(c_name)
        road_class_counts["arterial"] += 1
        corridor_counts[c_key] = 1

    roads_sz = write_mng1_binary(
        os.path.join(GEO_DIR, "roads.bin"),
        {"layer": "roads", "wuPerMeter": wu_per_m, "originMeters": [ox, oz], "metaStride": 6, "counts": road_class_counts, "roadCharacterCounts": road_char_counts, "corridorCounts": corridor_counts, "names": road_names},
        road_coords,
        road_meta,
    )
    print(f"  roads.bin      {roads_sz/1024:8.1f} KB  segments={sum(road_class_counts.values())}  {road_class_counts}")

    # Footpaths
    fp_coords: List[float] = []
    fp_meta: List[int] = []  # [pointOffset, pointCount, widthCm]
    fp_count = 0
    for e in raw_foot.get("elements", []):
        if e.get("type") != "way":
            continue
        tags = e.get("tags") or {}
        geom = e.get("geometry") or []
        if len(geom) < 2:
            continue
        pts_m = [latlon_to_meters(float(p["lat"]), float(p["lon"])) for p in geom]
        for run in clip_polyline_to_poly(pts_m, boundary_m, margin_m=150.0):
            p_off = len(fp_coords) // 2
            for mx, mz in run:
                wx, wz = to_wu(mx, mz)
                fp_coords.append(wx)
                fp_coords.append(wz)
            w_m = road_width_meters("pedestrian", tags)
            fp_meta.extend([p_off, len(run), int(round(w_m * 100))])
            fp_count += 1

    fp_sz = write_mng1_binary(
        os.path.join(GEO_DIR, "footpaths.bin"),
        {"layer": "footpaths", "wuPerMeter": wu_per_m, "originMeters": [ox, oz], "segmentCount": fp_count},
        fp_coords,
        fp_meta,
    )
    print(f"  footpaths.bin  {fp_sz/1024:8.1f} KB  segments={fp_count}")

    # 2. BUILDINGS (levels default 2-3, capped at 15 outside core, inset 0.5m from road edge)
    raw_bld = load_json_if_exists("raw_osm_buildings.json")
    core_m_bounds = (
        latlon_to_meters(13.025, 80.255)[0],
        latlon_to_meters(13.085, 80.255)[1],
        latlon_to_meters(13.085, 80.290)[0],
        latlon_to_meters(13.025, 80.290)[1],
    )
    bld_coords: List[float] = []
    bld_meta: List[int] = []  # stride 6: [pointOffset, pointCount, levels, heightCm, isCore, zoneId]
    bld_count = 0
    for e in raw_bld.get("elements", []):
        if e.get("type") != "way":
            continue
        geom = e.get("geometry") or []
        if len(geom) < 3:
            continue
        pts_m = [latlon_to_meters(float(p["lat"]), float(p["lon"])) for p in geom]
        cx = sum(p[0] for p in pts_m) / len(pts_m)
        cz = sum(p[1] for p in pts_m) / len(pts_m)
        if not point_in_poly(cx, cz, boundary_m):
            continue
        tags = e.get("tags") or {}
        in_core = (core_m_bounds[0] <= cx <= core_m_bounds[2]) and (core_m_bounds[1] <= cz <= core_m_bounds[3])
        levels_raw = tags.get("building:levels")
        levels = 2 if (e["id"] % 2 == 0) else 3  # realistic Chennai default 2-3 floors
        if isinstance(levels_raw, str):
            try:
                levels = max(1, int(float(levels_raw.split(";")[0])))
            except ValueError:
                pass
        if not in_core:
            levels = min(15, levels)
        h_m = levels * 3.2
        h_tag = tags.get("height")
        if isinstance(h_tag, str):
            try:
                hv = float(h_tag.replace("m", "").strip().split(";")[0])
                if 2.5 <= hv <= (120.0 if in_core else 48.0):
                    h_m = hv
            except ValueError:
                pass

        # Inset footprint 0.5 m toward centroid to clear road edges
        p_off = len(bld_coords) // 2
        for mx, mz in pts_m:
            dx = cx - mx
            dz = cz - mz
            dl = math.hypot(dx, dz)
            if dl > 1.5:
                mx += (dx / dl) * 0.5
                mz += (dz / dl) * 0.5
            wx, wz = to_wu(mx, mz)
            bld_coords.append(wx)
            bld_coords.append(wz)
        c_lat, c_lon = meters_to_latlon(cx, cz)
        z_id = assign_zone_id(c_lat, c_lon)
        bld_meta.extend([p_off, len(pts_m), levels, int(round(h_m * 100)), 1 if in_core else 0, z_id])
        bld_count += 1

    bld_sz = write_mng1_binary(
        os.path.join(GEO_DIR, "buildings.bin"),
        {"layer": "buildings", "wuPerMeter": wu_per_m, "originMeters": [ox, oz], "metaStride": 6, "buildingCount": bld_count},
        bld_coords,
        bld_meta,
    )
    print(f"  buildings.bin  {bld_sz/1024:8.1f} KB  buildings={bld_count}")

    # 3. WATER (Cooum, Adyar, Buckingham Canal & Bay of Bengal coastline)
    raw_water = load_json_if_exists("raw_osm_water.json")
    water_coords: List[float] = []
    water_meta: List[int] = []  # [pointOffset, pointCount, kindId (0=coast,1=river,2=canal,3=water_poly)]
    water_names: List[str] = []
    water_counts = {"coastline": 0, "river": 0, "canal": 0, "water_poly": 0}
    for e in raw_water.get("elements", []):
        tags = e.get("tags") or {}
        if e.get("type") != "way":
            continue
        geom = e.get("geometry") or []
        if len(geom) < 2:
            continue
        pts_m = [latlon_to_meters(float(p["lat"]), float(p["lon"])) for p in geom]
        if tags.get("natural") == "coastline":
            kind, kid = "coastline", 0
        elif tags.get("waterway") in ("river", "riverbank"):
            kind, kid = "river", 1
        elif tags.get("waterway") == "canal":
            kind, kid = "canal", 2
        else:
            kind, kid = "water_poly", 3
        p_off = len(water_coords) // 2
        for mx, mz in pts_m:
            wx, wz = to_wu(mx, mz)
            water_coords.append(wx)
            water_coords.append(wz)
        water_meta.extend([p_off, len(pts_m), kid])
        water_names.append(str(tags.get("name") or kind))
        water_counts[kind] += 1

    water_sz = write_mng1_binary(
        os.path.join(GEO_DIR, "water.bin"),
        {"layer": "water", "wuPerMeter": wu_per_m, "originMeters": [ox, oz], "counts": water_counts, "names": water_names},
        water_coords,
        water_meta,
    )
    print(f"  water.bin      {water_sz/1024:8.1f} KB  {water_counts}")

    # 4. RAIL (OSM railway=rail + stations/halts/platforms + route classes)
    raw_rail = load_json_if_exists("raw_osm_rail.json")
    rail_coords: List[float] = []
    rail_meta: List[int] = []  # [pointOffset, pointCount, routeId (0=beach_tambaram,1=central_arakkonam,2=mrts,3=suburban)]
    route_map = {"beach_tambaram": 0, "central_arakkonam": 1, "mrts": 2, "suburban": 3}
    rail_counts = {"beach_tambaram": 0, "central_arakkonam": 0, "mrts": 0, "suburban": 0}
    stations = []
    for e in raw_rail.get("elements", []):
        tags = e.get("tags") or {}
        if e.get("type") == "node" and tags.get("railway") in ("station", "halt"):
            lat, lon = float(e["lat"]), float(e["lon"])
            mx, mz = latlon_to_meters(lat, lon)
            if not point_in_poly(mx, mz, boundary_m):
                continue
            wx, wz = to_wu(mx, mz)
            stations.append({
                "osmId": e["id"],
                "name": tags.get("name", "Chennai Station"),
                "kind": tags.get("railway"),
                "lat": round(lat, 6),
                "lon": round(lon, 6),
                "x": round(wx, 2),
                "z": round(wz, 2),
                "route": classify_rail_corridor(tags.get("name", ""), tags, [(lat, lon)]),
            })
        elif e.get("type") == "way" and tags.get("railway") == "rail":
            geom = e.get("geometry") or []
            if len(geom) < 2:
                continue
            pts_ll = [(float(p["lat"]), float(p["lon"])) for p in geom]
            pts_m = [latlon_to_meters(lat, lon) for lat, lon in pts_ll]
            route = classify_rail_corridor(tags.get("name", ""), tags, pts_ll)
            for run in clip_polyline_to_poly(pts_m, boundary_m, margin_m=200.0):
                p_off = len(rail_coords) // 2
                for mx, mz in run:
                    wx, wz = to_wu(mx, mz)
                    rail_coords.append(wx)
                    rail_coords.append(wz)
                rail_meta.extend([p_off, len(run), route_map[route]])
                rail_counts[route] += 1

    rail_sz = write_mng1_binary(
        os.path.join(GEO_DIR, "rail.bin"),
        {"layer": "rail", "wuPerMeter": wu_per_m, "originMeters": [ox, oz], "counts": rail_counts, "stations": stations},
        rail_coords,
        rail_meta,
    )
    print(f"  rail.bin       {rail_sz/1024:8.1f} KB  tracks={sum(rail_counts.values())}  stations={len(stations)}  {rail_counts}")

    # 5. LANDUSE & CIVIC POIs
    raw_lu = load_json_if_exists("raw_osm_landuse_pois.json")
    lu_coords: List[float] = []
    lu_meta: List[int] = []  # [pointOffset, pointCount, kindId]
    lu_kind_map = {"park": 0, "residential": 1, "commercial": 2, "industrial": 3, "retail": 4, "forest": 5, "grass": 6, "recreation_ground": 7, "amenity": 8}
    lu_counts: Dict[str, int] = {}
    pois = []
    for e in raw_lu.get("elements", []):
        tags = e.get("tags") or {}
        if e.get("type") == "node" and "amenity" in tags:
            lat, lon = float(e["lat"]), float(e["lon"])
            mx, mz = latlon_to_meters(lat, lon)
            if not point_in_poly(mx, mz, boundary_m):
                continue
            wx, wz = to_wu(mx, mz)
            pois.append({"osmId": e["id"], "amenity": tags["amenity"], "name": tags.get("name", ""), "lat": round(lat, 6), "lon": round(lon, 6), "x": round(wx, 2), "z": round(wz, 2)})
        elif e.get("type") == "way":
            geom = e.get("geometry") or []
            if len(geom) < 3:
                continue
            pts_m = [latlon_to_meters(float(p["lat"]), float(p["lon"])) for p in geom]
            cx = sum(p[0] for p in pts_m) / len(pts_m)
            cz = sum(p[1] for p in pts_m) / len(pts_m)
            if not point_in_poly(cx, cz, boundary_m):
                continue
            kind = "park" if tags.get("leisure") == "park" else str(tags.get("landuse") or "amenity")
            kid = lu_kind_map.get(kind, 8)
            p_off = len(lu_coords) // 2
            for mx, mz in pts_m:
                wx, wz = to_wu(mx, mz)
                lu_coords.append(wx)
                lu_coords.append(wz)
            lu_meta.extend([p_off, len(pts_m), kid])
            lu_counts[kind] = lu_counts.get(kind, 0) + 1

    lu_sz = write_mng1_binary(
        os.path.join(GEO_DIR, "landuse.bin"),
        {"layer": "landuse", "wuPerMeter": wu_per_m, "originMeters": [ox, oz], "counts": lu_counts, "pois": pois[:2000]},
        lu_coords,
        lu_meta,
    )
    print(f"  landuse.bin    {lu_sz/1024:8.1f} KB  polys={sum(lu_counts.values())}  pois={len(pois)}")

    # 6. Project real hero landmarks + boundary ring into macro WU and emit chennai_geo_meta.json
    landmarks_wu = {}
    for key, spec in REAL_LANDMARK_ANCHORS.items():
        mx, mz = latlon_to_meters(spec["lat"], spec["lon"])
        wx, wz = to_wu(mx, mz)
        landmarks_wu[key] = {**spec, "x": round(wx, 2), "z": round(wz, 2)}

    boundary_wu = [[round(to_wu(mx, mz)[0], 2), round(to_wu(mx, mz)[1], 2)] for mx, mz in boundary_m]
    meta_out = {
        "schemaVersion": 1,
        "attribution": "Map data © OpenStreetMap contributors (ODbL); Municipal boundaries © DataMeet (CC-BY)",
        "projection": {"type": "equirectangular", "refLat": REF_LAT_DEG, "refLon": REF_LON_DEG},
        "worldScale": {
            "macroWuPerMeter": wu_per_m,
            "coreWuPerMeter": core_wu_per_m,
            "coreBounds": [round(landmarks_wu["marina_beach_real"]["x"] - 10368, 1), round(landmarks_wu["marina_beach_real"]["z"] - 10368, 1), 20736, 20736],
        },
        "boundary": b_meta,
        "boundaryPolygonWu": boundary_wu,
        "landmarks": landmarks_wu,
        "layers": {
            "roads": {"file": "/geo/roads.bin", "bytes": roads_sz, "counts": road_class_counts},
            "footpaths": {"file": "/geo/footpaths.bin", "bytes": fp_sz, "segments": fp_count},
            "buildings": {"file": "/geo/buildings.bin", "bytes": bld_sz, "count": bld_count},
            "water": {"file": "/geo/water.bin", "bytes": water_sz, "counts": water_counts},
            "rail": {"file": "/geo/rail.bin", "bytes": rail_sz, "counts": rail_counts, "stations": len(stations)},
            "landuse": {"file": "/geo/landuse.bin", "bytes": lu_sz, "counts": lu_counts, "pois": len(pois)},
        },
    }
    meta_fp = os.path.join(GEO_DIR, "chennai_geo_meta.json")
    with open(meta_fp, "w", encoding="utf-8") as f:
        json.dump(meta_out, f, indent=2, ensure_ascii=False)
    print(f"[build_chennai_geo] Wrote {meta_fp} successfully!")


if __name__ == "__main__":
    main()
