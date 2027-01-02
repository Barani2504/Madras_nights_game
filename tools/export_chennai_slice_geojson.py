#!/usr/bin/env python3
"""
tools/export_chennai_slice_geojson.py — Export a real OpenStreetMap GeoJSON slice
(`data/chennai_slice.geojson`) directly from cached Overpass OSM extracts in `tools/cache/`.

Includes:
  - `highway=*` LineStrings (primary/trunk/secondary/tertiary/residential/unclassified)
  - `building=*` Polygons (outer rings, real `height` & `building:levels` tags preserved)
  - `natural=coastline` LineStrings + real `natural=water` Polygons
  - Single derived `natural=beach` Polygon strictly bounded between OSM Kamarajar Salai
    and OSM `natural=coastline` (no invented roads or buildings!)
"""

from __future__ import annotations

import json
import os
from typing import Any, Dict, List, Tuple

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
CACHE_DIR = os.path.join(ROOT, "tools", "cache")
OUT_PATH = os.path.join(ROOT, "data", "chennai_slice.geojson")

# Corridor spanning T. Nagar -> Anna Salai -> Triplicane/Mylapore -> Kamarajar Salai -> Marina Coast
MIN_LAT, MAX_LAT = 13.038, 13.053
MIN_LON, MAX_LON = 80.230, 80.289
ORIGIN_LON, ORIGIN_LAT = 80.2810, 13.0465  # Kamarajar Salai / Marina promenade center

ALLOWED_HIGHWAYS = {
    "motorway", "trunk", "primary", "secondary", "tertiary",
    "residential", "unclassified", "motorway_link", "trunk_link",
    "primary_link", "secondary_link", "tertiary_link",
}


def in_bbox(lat: float, lon: float) -> bool:
    return MIN_LAT <= lat <= MAX_LAT and MIN_LON <= lon <= MAX_LON


def to_lonlat(geom: List[Dict[str, float]]) -> List[List[float]]:
    return [[round(p["lon"], 6), round(p["lat"], 6)] for p in geom]


def build_marina_beach_poly(
    coast_pts: List[Tuple[float, float]],
    kamarajar_pts: List[Tuple[float, float]],
) -> Dict[str, Any] | None:
    """Connects real Kamarajar Salai (west edge) to real OSM coastline (east edge)."""
    west = sorted(
        [(lon, lat) for lon, lat in kamarajar_pts if MIN_LAT <= lat <= MAX_LAT],
        key=lambda p: p[1],
    )
    east = sorted(
        [(lon, lat) for lon, lat in coast_pts if MIN_LAT <= lat <= MAX_LAT],
        key=lambda p: p[1],
    )
    if len(west) < 2 or len(east) < 2:
        return None
    # Deduplicate close points
    ring: List[List[float]] = []
    for lon, lat in west:
        ring.append([round(lon, 6), round(lat, 6)])
    for lon, lat in reversed(east):
        ring.append([round(lon, 6), round(lat, 6)])
    ring.append(ring[0])
    return {
        "type": "Feature",
        "id": "derived_marina_beach",
        "properties": {"natural": "beach", "name": "Marina Beach", "source": "osm_kamarajar_to_coastline"},
        "geometry": {"type": "Polygon", "coordinates": [ring]},
    }


def main() -> None:
    features: List[Dict[str, Any]] = []
    seen_ids: set[str] = set()
    road_count = 0
    bld_count = 0
    water_count = 0
    coast_pts: List[Tuple[float, float]] = []
    kamarajar_pts: List[Tuple[float, float]] = []

    # 1. Real OSM Roads (major + local)
    for fn in ("raw_osm_roads_major.json", "raw_osm_roads_local.json"):
        path = os.path.join(CACHE_DIR, fn)
        if not os.path.exists(path):
            continue
        els = json.load(open(path, "r", encoding="utf-8")).get("elements", [])
        for e in els:
            tags = e.get("tags", {})
            hw = tags.get("highway", "")
            if hw not in ALLOWED_HIGHWAYS:
                continue
            geom = e.get("geometry") or []
            if len(geom) < 2:
                continue
            if not any(in_bbox(p["lat"], p["lon"]) for p in geom):
                continue
            fid = f"way/{e['id']}"
            if fid in seen_ids:
                continue
            seen_ids.add(fid)
            coords = to_lonlat(geom)
            name = str(tags.get("name", ""))
            if "kamarajar" in name.lower() or "marina beach" in name.lower():
                for lon, lat in coords:
                    if lon > 80.278:
                        kamarajar_pts.append((lon, lat))
            props: Dict[str, Any] = {"osm_id": int(e["id"]), "highway": hw}
            if name:
                props["name"] = name
            if "lanes" in tags:
                props["lanes"] = str(tags["lanes"])
            if "oneway" in tags:
                props["oneway"] = str(tags["oneway"])
            features.append({
                "type": "Feature",
                "id": fid,
                "properties": props,
                "geometry": {"type": "LineString", "coordinates": coords},
            })
            road_count += 1

    # 2. Real OSM Buildings
    bld_path = os.path.join(CACHE_DIR, "raw_osm_buildings.json")
    if os.path.exists(bld_path):
        els = json.load(open(bld_path, "r", encoding="utf-8")).get("elements", [])
        for e in els:
            tags = e.get("tags", {})
            if "building" not in tags:
                continue
            geom = e.get("geometry") or []
            if len(geom) < 3:
                continue
            if not any(in_bbox(p["lat"], p["lon"]) for p in geom):
                continue
            coords = to_lonlat(geom)
            if coords[0] != coords[-1]:
                coords.append(coords[0])
            if len(coords) < 4:
                continue
            fid = f"way/{e['id']}"
            if fid in seen_ids:
                continue
            seen_ids.add(fid)
            props = {"osm_id": int(e["id"]), "building": str(tags.get("building", "yes"))}
            if "height" in tags:
                props["height"] = str(tags["height"])
            if "building:levels" in tags:
                props["building:levels"] = str(tags["building:levels"])
            if "name" in tags:
                props["name"] = str(tags["name"])
            features.append({
                "type": "Feature",
                "id": fid,
                "properties": props,
                "geometry": {"type": "Polygon", "coordinates": [coords]},
            })
            bld_count += 1

    # 3. Real OSM Coastline & Water
    wat_path = os.path.join(CACHE_DIR, "raw_osm_water.json")
    if os.path.exists(wat_path):
        els = json.load(open(wat_path, "r", encoding="utf-8")).get("elements", [])
        for e in els:
            tags = e.get("tags", {})
            nat = tags.get("natural", "")
            ww = tags.get("waterway", "")
            geom = e.get("geometry") or []
            if len(geom) < 2:
                continue
            if not any(in_bbox(p["lat"], p["lon"]) for p in geom):
                continue
            coords = to_lonlat(geom)
            if nat == "coastline":
                for lon, lat in coords:
                    coast_pts.append((lon, lat))
                features.append({
                    "type": "Feature",
                    "id": f"way/{e['id']}",
                    "properties": {"osm_id": int(e["id"]), "natural": "coastline"},
                    "geometry": {"type": "LineString", "coordinates": coords},
                })
                water_count += 1
            elif nat == "water" and len(coords) >= 4:
                if coords[0] != coords[-1]:
                    coords.append(coords[0])
                features.append({
                    "type": "Feature",
                    "id": f"way/{e['id']}",
                    "properties": {"osm_id": int(e["id"]), "natural": "water", "name": str(tags.get("name", ""))},
                    "geometry": {"type": "Polygon", "coordinates": [coords]},
                })
                water_count += 1
            elif ww in ("river", "canal"):
                features.append({
                    "type": "Feature",
                    "id": f"way/{e['id']}",
                    "properties": {"osm_id": int(e["id"]), "waterway": ww, "name": str(tags.get("name", ""))},
                    "geometry": {"type": "LineString", "coordinates": coords},
                })
                water_count += 1

    # 4. Marina Beach sand strip polygon strictly between real Kamarajar Salai & real OSM coastline
    beach_feat = build_marina_beach_poly(coast_pts, kamarajar_pts)
    if beach_feat is not None:
        features.append(beach_feat)

    os.makedirs(os.path.dirname(OUT_PATH), exist_ok=True)
    collection = {
        "type": "FeatureCollection",
        "properties": {
            "source": "OpenStreetMap / Overpass cached extracts (ODbL)",
            "originLon": ORIGIN_LON,
            "originLat": ORIGIN_LAT,
            "bbox": [MIN_LON, MIN_LAT, MAX_LON, MAX_LAT],
            "counts": {
                "roads": road_count,
                "buildings": bld_count,
                "water": water_count,
                "beach": 1 if beach_feat else 0,
            },
        },
        "features": features,
    }
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(collection, f, separators=(",", ":"))
    size_mb = os.path.getsize(OUT_PATH) / (1024 * 1024)
    print(f"Wrote {OUT_PATH}: {size_mb:.2f} MB | roads={road_count} buildings={bld_count} water={water_count} beach={1 if beach_feat else 0}")


if __name__ == "__main__":
    main()
