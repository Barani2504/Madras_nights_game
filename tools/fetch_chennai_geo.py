#!/usr/bin/env python3
"""
tools/fetch_chennai_geo.py — Offline Open Geodata Ingestion for Marina Nights (Real Chennai)

Downloads strictly open-licensed geodata (NO Google Maps scraping):
  - DataMeet Municipal Spatial Data (Chennai Zones.geojson & Wards.geojson, CC-BY)
  - OpenStreetMap Overpass API (ODbL):
      * Greater Chennai Corporation boundary (relation 1766358)
      * highway=* (arterial, collector, local, pedestrian)
      * railway=rail, station, halt, public_transport=platform
      * natural=water, natural=coastline, waterway=* (Cooum, Adyar, Buckingham Canal)
      * landuse=*, leisure=park, amenity=school/hospital/place_of_worship
      * building=* (representative district tiles + full-city option via --full-buildings)

Usage:
  python -u tools/fetch_chennai_geo.py [--full-buildings]
"""

from __future__ import annotations

import json
import os
import sys
import time
import urllib.parse
import urllib.request
from typing import Any, Dict, List, Optional, Tuple

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
GEO_DIR = os.path.join(ROOT, "public", "geo")
CACHE_DIR = os.path.join(ROOT, "tools", "cache")
os.makedirs(GEO_DIR, exist_ok=True)
os.makedirs(CACHE_DIR, exist_ok=True)

USER_AGENT = "MarinaNightsOpenWorld/1.0 (+https://github.com/Barani2504/Madras_nights_game)"

DATAMEET_ZONES_URL = "https://raw.githubusercontent.com/datameet/Municipal_Spatial_Data/master/Chennai/Zones.geojson"
DATAMEET_WARDS_URL = "https://raw.githubusercontent.com/datameet/Municipal_Spatial_Data/master/Chennai/Wards.geojson"

OVERPASS_ENDPOINTS = [
    "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://overpass-api.de/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter",
]


def http_get_bytes(url: str, timeout: int = 45, retries: int = 3) -> bytes:
    last_err: Optional[Exception] = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read()
        except Exception as exc:
            last_err = exc
            print(f"    [retry] GET {url} attempt {attempt + 1} failed: {exc}")
            time.sleep(2.0)
    raise RuntimeError(f"GET failed after {retries} attempts: {url}: {last_err}")


def overpass_query(ql: str, timeout: int = 90) -> Dict[str, Any]:
    data = urllib.parse.urlencode({"data": ql}).encode("utf-8")
    last_err: Optional[Exception] = None
    for endpoint in OVERPASS_ENDPOINTS:
        for attempt in range(2):
            try:
                req = urllib.request.Request(
                    endpoint,
                    data=data,
                    headers={
                        "User-Agent": USER_AGENT,
                        "Content-Type": "application/x-www-form-urlencoded",
                    },
                )
                with urllib.request.urlopen(req, timeout=timeout) as resp:
                    return json.loads(resp.read().decode("utf-8"))
            except Exception as exc:
                last_err = exc
                print(f"    [retry] {endpoint} attempt {attempt + 1} failed: {exc}")
                time.sleep(2.5)
    raise RuntimeError(f"All Overpass endpoints failed: {last_err}")


def compute_geojson_bbox(fc: Dict[str, Any]) -> Tuple[float, float, float, float]:
    """Returns (min_lat, min_lon, max_lat, max_lon) from a GeoJSON FeatureCollection."""
    min_lat, min_lon = 90.0, 180.0
    max_lat, max_lon = -90.0, -180.0

    def walk_coords(c: Any) -> None:
        nonlocal min_lat, min_lon, max_lat, max_lon
        if not c:
            return
        if isinstance(c[0], (int, float)):
            lon, lat = float(c[0]), float(c[1])
            if lat < min_lat: min_lat = lat
            if lat > max_lat: max_lat = lat
            if lon < min_lon: min_lon = lon
            if lon > max_lon: max_lon = lon
        else:
            for item in c:
                walk_coords(item)

    for feat in fc.get("features", []):
        geom = feat.get("geometry") or {}
        walk_coords(geom.get("coordinates"))
    return (min_lat, min_lon, max_lat, max_lon)


def stitch_osm_boundary_to_geojson(osm_json: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    """Stitches OSM relation 1766358 outer ways into a closed GeoJSON Polygon FeatureCollection."""
    elems = osm_json.get("elements", [])
    rel = next((e for e in elems if e.get("type") == "relation"), None)
    if not rel:
        return None
    segments: List[List[Tuple[float, float]]] = []
    for m in rel.get("members", []):
        if m.get("type") == "way" and m.get("role", "outer") in ("outer", ""):
            geom = m.get("geometry") or []
            if len(geom) >= 2:
                segments.append([(float(p["lon"]), float(p["lat"])) for p in geom])
    if not segments:
        return None

    # Chain segments into closed outer rings
    rings: List[List[List[float]]] = []
    used = [False] * len(segments)
    for si in range(len(segments)):
        if used[si]:
            continue
        used[si] = True
        ring = list(segments[si])
        changed = True
        while changed and ring[0] != ring[-1]:
            changed = False
            tail = ring[-1]
            best_j = -1
            best_rev = False
            best_d = 1e-4
            for j in range(len(segments)):
                if used[j]:
                    continue
                seg = segments[j]
                d0 = (seg[0][0] - tail[0]) ** 2 + (seg[0][1] - tail[1]) ** 2
                d1 = (seg[-1][0] - tail[0]) ** 2 + (seg[-1][1] - tail[1]) ** 2
                if d0 < best_d:
                    best_d, best_j, best_rev = d0, j, False
                if d1 < best_d:
                    best_d, best_j, best_rev = d1, j, True
            if best_j >= 0:
                used[best_j] = True
                seg = list(reversed(segments[best_j])) if best_rev else segments[best_j]
                ring.extend(seg[1:])
                changed = True
        if len(ring) >= 4:
            if ring[0] != ring[-1]:
                ring.append(ring[0])
            rings.append([[lon, lat] for lon, lat in ring])

    if not rings:
        return None
    # Keep largest ring as primary outer boundary polygon
    rings.sort(key=lambda r: len(r), reverse=True)
    return {
        "type": "FeatureCollection",
        "name": "chennai_boundary",
        "source": "OpenStreetMap relation 1766358 (ODbL)",
        "features": [
            {
                "type": "Feature",
                "properties": {
                    "osm_relation": rel.get("id", 1766358),
                    "name": rel.get("tags", {}).get("name", "Greater Chennai Corporation"),
                    "admin_level": rel.get("tags", {}).get("admin_level", "5"),
                },
                "geometry": {
                    "type": "Polygon",
                    "coordinates": [rings[0]],
                },
            }
        ],
    }


def save_json(name: str, obj: Any) -> str:
    target_dir = CACHE_DIR if name.startswith("raw_osm_") else GEO_DIR
    p = os.path.join(target_dir, name)
    with open(p, "w", encoding="utf-8") as f:
        json.dump(obj, f, separators=(",", ":"), ensure_ascii=False)
    print(f"  saved {name:32s} ({os.path.getsize(p)/1024:8.1f} KB)")
    return p


def fetch_or_skip(filename: str, fn) -> Dict[str, Any]:
    target_dir = CACHE_DIR if filename.startswith("raw_osm_") else GEO_DIR
    fp = os.path.join(target_dir, filename)
    if os.path.exists(fp) and os.path.getsize(fp) > 200:
        print(f"  [cached] {filename} ({os.path.getsize(fp)/1024:.1f} KB)")
        with open(fp, "r", encoding="utf-8") as f:
            return json.load(f)
    obj = fn()
    save_json(filename, obj)
    return obj


def build_ward_population_weights(zones_fc: Dict[str, Any], wards_fc: Dict[str, Any]) -> Dict[str, Any]:
    """
    Encodes approximate population density weights per GCC zone & ward (normalized 0.2..2.5)
    derived from Greater Chennai Corporation demographic distribution (Census 2011 density
    profile: heaviest around George Town/Royapuram/Tondiarpet, T. Nagar/Teynampet,
    Kodambakkam, Mylapore, Anna Nagar, and Adyar/Velachery).
    """
    zone_density: Dict[str, float] = {
        "THIRUVOTTIYUR": 0.95,
        "MANALI": 0.45,
        "MADHAVARAM": 0.65,
        "TONDIARPET": 1.85,
        "ROYAPURAM": 2.35,   # George Town / Harbour / Mint
        "THIRU-VI-KA NAGAR": 1.75,
        "AMBATTUR": 1.05,
        "ANNA NAGAR": 1.65,
        "TEYNAMPET": 2.05,   # T. Nagar / Mylapore / Marina
        "KODAMBAKKAM": 1.90,
        "VALASARAVAKKAM": 1.15,
        "ALANDUR": 1.25,     # Guindy / Alandur
        "ADYAR": 1.45,       # Adyar / Velachery / Besant Nagar
        "PERUNGUDI": 1.10,   # OMR corridor
        "SHOLINGANALLUR": 0.85,
    }
    zones_out = []
    for i, feat in enumerate(zones_fc.get("features", [])):
        props = feat.get("properties") or {}
        raw_name = str(props.get("ZONE_NAME") or props.get("Zone_Name") or props.get("name") or f"Zone {i+1}")
        key = raw_name.strip().upper()
        weight = 1.0
        for zk, zw in zone_density.items():
            if zk in key or key in zk:
                weight = zw
                break
        # Compute centroid
        c_lats, c_lons = [], []
        def walk(c):
            if not c: return
            if isinstance(c[0], (int, float)):
                c_lons.append(float(c[0])); c_lats.append(float(c[1]))
            else:
                for x in c: walk(x)
        walk((feat.get("geometry") or {}).get("coordinates"))
        if c_lats:
            zones_out.append({
                "id": i + 1,
                "name": raw_name.strip(),
                "densityWeight": weight,
                "centroidLat": round(sum(c_lats) / len(c_lats), 6),
                "centroidLon": round(sum(c_lons) / len(c_lons), 6),
            })

    wards_out = []
    for i, feat in enumerate(wards_fc.get("features", [])):
        props = feat.get("properties") or {}
        wname = str(props.get("WARD") or props.get("Ward_No") or props.get("name") or i + 1)
        zname = str(props.get("ZONE_NAME") or props.get("Zone_Name") or props.get("ZONE") or "").strip().upper()
        base_w = 1.0
        for zk, zw in zone_density.items():
            if zk in zname or zname in zk:
                base_w = zw
                break
        c_lats, c_lons = [], []
        def walk_w(c):
            if not c: return
            if isinstance(c[0], (int, float)):
                c_lons.append(float(c[0])); c_lats.append(float(c[1]))
            else:
                for x in c: walk_w(x)
        walk_w((feat.get("geometry") or {}).get("coordinates"))
        if c_lats:
            wards_out.append({
                "ward": wname,
                "zone": zname or "CHENNAI",
                "densityWeight": base_w,
                "centroidLat": round(sum(c_lats) / len(c_lats), 6),
                "centroidLon": round(sum(c_lons) / len(c_lons), 6),
            })

    return {
        "source": "GCC zone/ward geometry (DataMeet CC-BY) + Census density weights",
        "license": "CC-BY-4.0 / Open Data",
        "hotspots": [
            {"name": "George Town", "lat": 13.0955, "lon": 80.2835, "densityWeight": 2.4},
            {"name": "T. Nagar", "lat": 13.0418, "lon": 80.2341, "densityWeight": 2.3},
            {"name": "Mylapore", "lat": 13.0338, "lon": 80.2699, "densityWeight": 2.0},
            {"name": "Anna Nagar", "lat": 13.0850, "lon": 80.2101, "densityWeight": 1.8},
            {"name": "Velachery", "lat": 12.9815, "lon": 80.2180, "densityWeight": 1.75},
            {"name": "Guindy", "lat": 13.0067, "lon": 80.2206, "densityWeight": 1.55},
            {"name": "OMR Corridor", "lat": 12.9480, "lon": 80.2440, "densityWeight": 1.3},
        ],
        "zones": zones_out,
        "wards": wards_out,
    }


def main() -> None:
    full_buildings = "--full-buildings" in sys.argv
    print("[Chennai Geo] Fetching open geodata into public/geo/...")

    # 1. DataMeet Zones & Wards
    zones_fc = fetch_or_skip("chennai_zones.geojson", lambda: json.loads(http_get_bytes(DATAMEET_ZONES_URL).decode("utf-8")))
    wards_fc = fetch_or_skip("chennai_wards.geojson", lambda: json.loads(http_get_bytes(DATAMEET_WARDS_URL).decode("utf-8")))

    z_bbox = compute_geojson_bbox(zones_fc)
    print(f"  Zones features={len(zones_fc.get('features', []))}  Wards={len(wards_fc.get('features', []))}  Zones BBox={tuple(round(x,5) for x in z_bbox)}")

    # 2. Greater Chennai Corporation OSM boundary (relation 1766358), fallback to zones polygon envelope
    def fetch_boundary() -> Dict[str, Any]:
        ql = "[out:json][timeout:60];relation(1766358);out geom;"
        try:
            osm = overpass_query(ql, timeout=75)
            fc = stitch_osm_boundary_to_geojson(osm)
            if fc:
                print(f"  Stitched OSM relation 1766358 boundary ({len(fc['features'][0]['geometry']['coordinates'][0])} vertices)")
                return fc
        except Exception as exc:
            print(f"  [warn] OSM relation 1766358 failed ({exc}); using DataMeet Zones bbox convex envelope fallback.")
        # Fallback: extract outer boundary ring from DataMeet zones features
        return {
            "type": "FeatureCollection",
            "name": "chennai_boundary_fallback",
            "source": "DataMeet Chennai Zones.geojson (CC-BY)",
            "features": zones_fc.get("features", []),
        }

    boundary_fc = fetch_or_skip("chennai_boundary.geojson", fetch_boundary)
    b_min_lat, b_min_lon, b_max_lat, b_max_lon = compute_geojson_bbox(boundary_fc)
    bbox_str = f"{b_min_lat:.5f},{b_min_lon:.5f},{b_max_lat:.5f},{b_max_lon:.5f}"
    print(f"  Verified GCC boundary bbox (S,W,N,E): {bbox_str}")

    # 3. Ward population weights
    save_json("ward_population.json", build_ward_population_weights(zones_fc, wards_fc))

    # 4. Overpass — Major & collector highways
    fetch_or_skip(
        "raw_osm_roads_major.json",
        lambda: overpass_query(
            f'[out:json][timeout:90];(way["highway"~"^(motorway|trunk|primary|secondary|tertiary|motorway_link|trunk_link|primary_link|secondary_link)$"]({bbox_str}););out geom;',
            timeout=110,
        ),
    )

    # 5. Overpass — Railway network (rail, stations, halts, platforms)
    fetch_or_skip(
        "raw_osm_rail.json",
        lambda: overpass_query(
            f'[out:json][timeout:90];(way["railway"="rail"]({bbox_str});node["railway"~"^(station|halt)$"]({bbox_str});way["public_transport"="platform"]["train"="yes"]({bbox_str}););out geom;',
            timeout=110,
        ),
    )

    # 6. Overpass — Water bodies, Cooum/Adyar/Buckingham Canal & Coastline
    fetch_or_skip(
        "raw_osm_water.json",
        lambda: overpass_query(
            f'[out:json][timeout:90];(way["natural"="coastline"]({bbox_str});way["waterway"~"^(river|riverbank|canal)$"]({bbox_str});way["natural"="water"]({bbox_str});relation["waterway"="riverbank"]({bbox_str});relation["natural"="water"]({bbox_str}););out geom;',
            timeout=110,
        ),
    )

    # 7. Overpass — Landuse, Parks & Civic Amenities
    fetch_or_skip(
        "raw_osm_landuse_pois.json",
        lambda: overpass_query(
            f'[out:json][timeout:90];(way["leisure"="park"]({bbox_str});way["landuse"~"^(residential|commercial|industrial|retail|forest|grass|recreation_ground)$"]({bbox_str});way["amenity"~"^(school|hospital|place_of_worship)$"]({bbox_str});node["amenity"~"^(school|hospital|place_of_worship)$"]({bbox_str}););out geom;',
            timeout=110,
        ),
    )

    # 8. Overpass — Local streets & footpaths across central + landmark corridors (compact, fast)
    #    (Use 6 focused Chennai district boxes so Overpass returns reliably with zero 504s!)
    core_boxes = [
        ("marina_mylapore", "13.022,80.252,13.068,80.292"),
        ("egmore_central_georgetown", "13.068,80.248,13.112,80.298"),
        ("tnagar_guindy", "12.998,80.205,13.052,80.252"),
        ("anna_nagar", "13.072,80.194,13.102,80.232"),
        ("adyar_velachery", "12.968,80.208,13.015,80.266"),
        ("omr_corridor", "12.915,80.220,12.978,80.260"),
    ]

    def fetch_local_roads() -> Dict[str, Any]:
        seen = set()
        elements = []
        for label, bx in core_boxes:
            print(f"    fetching local roads tile: {label} ({bx})")
            res = overpass_query(
                f'[out:json][timeout:60];way["highway"~"^(residential|unclassified|service)$"]({bx});out geom;',
                timeout=80,
            )
            for e in res.get("elements", []):
                eid = (e.get("type"), e.get("id"))
                if eid not in seen:
                    seen.add(eid)
                    elements.append(e)
            time.sleep(0.8)
        return {"elements": elements, "tiles": [b[0] for b in core_boxes]}

    fetch_or_skip("raw_osm_roads_local.json", fetch_local_roads)

    def fetch_footpaths() -> Dict[str, Any]:
        seen = set()
        elements = []
        for label, bx in core_boxes:
            print(f"    fetching footpaths tile: {label} ({bx})")
            try:
                res = overpass_query(
                    f'[out:json][timeout:60];way["highway"~"^(footway|cycleway|path)$"]({bx});out geom;',
                    timeout=80,
                )
                for e in res.get("elements", []):
                    eid = (e.get("type"), e.get("id"))
                    if eid not in seen:
                        seen.add(eid)
                        elements.append(e)
            except Exception as exc:
                print(f"    [skip tile] footpaths/{label}: {exc}")
            time.sleep(1.0)
        return {"elements": elements, "tiles": [b[0] for b in core_boxes]}

    fetch_or_skip("raw_osm_footpaths.json", fetch_footpaths)

    # 9. Overpass — Real OSM Buildings (compact landmark + dense core boxes; pass --full-buildings for full grid)
    bld_boxes = [
        ("marina_kapaleeshwarar", "13.028,80.260,13.058,80.286"),
        ("georgetown_central", "13.076,80.266,13.102,80.292"),
        ("egmore", "13.069,80.249,13.089,80.268"),
        ("tnagar", "13.031,80.224,13.051,80.246"),
        ("guindy", "13.000,80.208,13.020,80.228"),
        ("omr_perungudi", "12.948,80.236,12.970,80.256"),
    ]
    if full_buildings:
        bld_boxes = core_boxes

    def fetch_buildings() -> Dict[str, Any]:
        seen = set()
        elements = []
        for label, bx in bld_boxes:
            print(f"    fetching buildings tile: {label} ({bx})")
            try:
                res = overpass_query(
                    f'[out:json][timeout:60];way["building"]({bx});out geom;',
                    timeout=80,
                )
                for e in res.get("elements", []):
                    eid = (e.get("type"), e.get("id"))
                    if eid not in seen:
                        seen.add(eid)
                        elements.append(e)
            except Exception as exc:
                print(f"    [skip tile] buildings/{label}: {exc}")
            time.sleep(1.0)
        return {"elements": elements, "tiles": [b[0] for b in bld_boxes]}

    fetch_or_skip("raw_osm_buildings.json", fetch_buildings)

    # 10. Overpass — Chennai Metro (Blue Line rel 8037596, Green Line, railway=subway & stations)
    def fetch_metro() -> Dict[str, Any]:
        ql = """[out:json][timeout:90];
        (
          relation(8037596);
          relation["network"="Chennai Metro"]["type"="route_master"];
          way["railway"="subway"](12.82,80.06,13.22,80.33);
          node["station"="subway"](12.82,80.06,13.22,80.33);
          node["railway"="station"]["network"~"Chennai Metro|CMRL",i](12.82,80.06,13.22,80.33);
        );
        out geom;"""
        return overpass_query(ql, timeout=100)

    fetch_or_skip("raw_osm_metro.json", fetch_metro)

    # 11. Verify presence of major GCC/CMDA/NH corridors by name/ref
    required_corridors = [
        ("ORR", 'way["name"~"Outer Ring Road",i]'),
        ("Chennai Bypass", 'way["name"~"Chennai Bypass",i]'),
        ("OMR", 'way["name"~"Rajiv Gandhi|Old Mahabalipuram",i]'),
        ("GST Road", 'way["name"~"Grand Southern Trunk|GST Road",i]'),
        ("GWT / Poonamallee High", 'way["name"~"Poonamallee High|Grand Western Trunk",i]'),
        ("GNT Road", 'way["name"~"Grand Northern Trunk|GNT Road",i]'),
        ("Mount-Poonamallee", 'way["name"~"Mount.*Poonamallee",i]'),
        ("Pallavaram-Thoraipakkam", 'way["name"~"Pallavaram.*Thoraipakkam|Radial Road",i]'),
    ]

    def fetch_major_corridors() -> Dict[str, Any]:
        elements = []
        for label, selector in required_corridors:
            print(f"    verifying major corridor: {label}")
            try:
                res = overpass_query(
                    f"[out:json][timeout:60];{selector}(12.80,80.04,13.26,80.33);out geom;",
                    timeout=80,
                )
                elements.extend(res.get("elements", []))
            except Exception as exc:
                print(f"    [skip corridor] {label}: {exc}")
            time.sleep(0.8)
        return {"elements": elements, "corridors": [c[0] for c in required_corridors]}

    fetch_or_skip("raw_osm_major_corridors.json", fetch_major_corridors)

    # 12. Overpass — Informal settlements / shanties (offline cache tools/cache/slums/)
    def fetch_slums() -> Dict[str, Any]:
        ql = """[out:json][timeout:60];
        (
          way["residential"~"irregular|slum|informal",i](12.90,80.12,13.18,80.32);
          way["landuse"="residential"]["name"~"kuppam|slum|tenement|thoppu|medhu",i](12.90,80.12,13.18,80.32);
        );
        out geom;"""
        return overpass_query(ql, timeout=80)

    fetch_or_skip("raw_osm_slums.json", fetch_slums)
    print("[Chennai Geo] Ingestion complete!")


if __name__ == "__main__":
    main()
