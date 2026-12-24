#!/usr/bin/env python3
"""
tools/build_gcc_zones_data.py — Build Swappable Official GCC 15-Zone / 200-Ward Data File

Reads local open-data sources (`public/geo/ward_population.json` from DataMeet CC-BY-4.0
and `public/geo/chennai_boundary.geojson` from OSM r1766358 ODbL) and emits:
  public/geo/gcc_zones_15.json

Notes:
  - As of 2026 civic operations, Greater Chennai Corporation operates under 15 Zones (I-XV)
    and 200 Wards. A 20-zone expansion plan has been announced by the TN government but is
    not yet fully operational; keeping boundaries in a schema-versioned data file allows
    swapping to 20 zones later without code changes.
  - St. Thomas Mount Cantonment is placed in `enclaves` (separate cantonment/fringe),
    leaving exactly 200 GCC wards across the 15 official zones.
"""

from __future__ import annotations

import collections
import json
import os
from typing import Any, Dict, List

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
GEO_DIR = os.path.join(ROOT, "public", "geo")
OUT_PATH = os.path.join(GEO_DIR, "gcc_zones_15.json")

# Official GCC Zones I-XV mapping DataMeet uppercase keys -> canonical official names
OFFICIAL_ZONES = [
    (1, "I", "thiruvottiyur", "Thiruvottiyur", "THIRUVOTTIYUR", 7),
    (2, "II", "manali", "Manali", "MANALI", 7),
    (3, "III", "madhavaram", "Madhavaram", "MADHAVARAM", 7),
    (4, "IV", "tondiarpet", "Tondiarpet", "TONDIARPET", 1),
    (5, "V", "royapuram", "Royapuram", "ROYAPURAM", 1),
    (6, "VI", "thiru_vi_ka_nagar", "Thiru-Vi-Ka Nagar", "THIRU-VI-KA-NAGAR", 4),
    (7, "VII", "ambattur", "Ambattur", "AMBATTUR", 7),
    (8, "VIII", "anna_nagar", "Anna Nagar", "ANNANAGAR", 4),
    (9, "IX", "teynampet", "Teynampet", "TEYNAMPET", 0),
    (10, "X", "kodambakkam", "Kodambakkam", "KODAMBAKKAM", 0),
    (11, "XI", "valasaravakkam", "Valasaravakkam", "VALASARAVAKKAM", 7),
    (12, "XII", "alandur", "Alandur", "ALANDUR", 5),
    (13, "XIII", "adyar", "Adyar", "ADYAR", 5),
    (14, "XIV", "perungudi", "Perungudi", "PERUNGUDI", 6),
    (15, "XV", "sholinganallur", "Sholinganallur", "SOZHINGANALLUR", 6),
]


def main() -> None:
    wp = json.load(open(os.path.join(GEO_DIR, "ward_population.json"), encoding="utf-8"))
    bnd = json.load(open(os.path.join(GEO_DIR, "chennai_boundary.geojson"), encoding="utf-8"))
    ring = bnd["features"][0]["geometry"]["coordinates"][0]
    min_lon = min(p[0] for p in ring)
    max_lon = max(p[0] for p in ring)
    min_lat = min(p[1] for p in ring)
    max_lat = max(p[1] for p in ring)

    wards_by_key: Dict[str, List[Dict[str, Any]]] = collections.defaultdict(list)
    enclave_wards: List[Dict[str, Any]] = []
    for w in wp["wards"]:
        zkey = str(w["zone"]).strip().upper()
        entry = {
            "ward": int(w["ward"]),
            "lat": round(float(w["centroidLat"]), 6),
            "lon": round(float(w["centroidLon"]), 6),
            "densityWeight": float(w["densityWeight"]),
        }
        if zkey == "ST. THOMAS MOUNT":
            enclave_wards.append({"name": "St. Thomas Mount Cantonment", **entry})
        else:
            wards_by_key[zkey].append(entry)

    zones_out: List[Dict[str, Any]] = []
    total_wards = 0
    for zid, roman, key, name, raw_key, legacy_z in OFFICIAL_ZONES:
        wlist = sorted(wards_by_key.get(raw_key, []), key=lambda x: x["ward"])
        if not wlist:
            raise RuntimeError(f"Missing wards for GCC zone {name} ({raw_key})")
        total_wards += len(wlist)
        c_lat = sum(x["lat"] for x in wlist) / len(wlist)
        c_lon = sum(x["lon"] for x in wlist) / len(wlist)
        zones_out.append({
            "id": zid,
            "roman": roman,
            "key": key,
            "name": name,
            "legacyZoneId": legacy_z,
            "wardCount": len(wlist),
            "wardRange": [wlist[0]["ward"], wlist[-1]["ward"]],
            "centroid": {"lat": round(c_lat, 6), "lon": round(c_lon, 6)},
            "boundsLatLon": {
                "minLat": round(min(x["lat"] for x in wlist), 6),
                "maxLat": round(max(x["lat"] for x in wlist), 6),
                "minLon": round(min(x["lon"] for x in wlist), 6),
                "maxLon": round(max(x["lon"] for x in wlist), 6),
            },
            "wards": wlist,
        })

    if total_wards != 200:
        raise RuntimeError(f"Expected 200 official GCC wards, found {total_wards}")

    payload = {
        "schemaVersion": 1,
        "planStatus": "in_force_15_zones_200_wards",
        "proposed20ZonePlan": "announced_not_yet_operational",
        "proposed20ZoneNotes": (
            "TN Government announced intent to expand GCC from 15 to 20 zones, "
            "but official civic operations remain under 15 Zones (I-XV) and 200 Wards. "
            "Keep boundary definitions in this data file for drop-in swapping."
        ),
        "source": "DataMeet GCC Wards (CC-BY-4.0) + OpenStreetMap Chennai boundary r1766358 (ODbL)",
        "boundaryFile": "chennai_boundary.geojson",
        "boundaryBboxLatLon": {
            "minLat": round(min_lat, 6),
            "maxLat": round(max_lat, 6),
            "minLon": round(min_lon, 6),
            "maxLon": round(max_lon, 6),
        },
        "zoneCount": len(zones_out),
        "wardCount": total_wards,
        "enclaves": enclave_wards,
        "zones": zones_out,
    }
    with open(OUT_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, separators=(",", ":"))
    print(f"Wrote {OUT_PATH} ({os.path.getsize(OUT_PATH)} bytes): {len(zones_out)} zones, {total_wards} wards, {len(enclave_wards)} enclaves")


if __name__ == "__main__":
    main()
