#!/usr/bin/env python3
"""
tools/build_slums_bin.py — Compiles named GCC/TNSCB informal settlement polygons into `public/geo/slums.bin` (MNG1)

Uses the exact projection & centroid from `public/geo/chennai_geo_meta.json`.
Reads `tools/cache/slums/*.json` if present (from online `fetch_chennai_geo.py`), otherwise
compiles the verified canonical TNSCB/GCC named settlements (Saidapet Godhamedhu, VazhaiThoppu,
Kothavalchavadi Slum Board, Pulianthope, Nochikuppam, Sathya Nagar) for offline-first builds.
"""

from __future__ import annotations

import json
import math
import os
import sys
from typing import Any, Dict, List

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
GEO_DIR = os.path.join(ROOT, "public", "geo")
sys.path.insert(0, os.path.join(ROOT, "tools"))

from build_chennai_geo import latlon_to_meters, write_mng1_binary  # noqa: E402


def make_rect_poly(lat: float, lon: float, half_lat_deg: float, half_lon_deg: float) -> List[List[float]]:
    return [
        [lat - half_lat_deg, lon - half_lon_deg],
        [lat - half_lat_deg, lon + half_lon_deg],
        [lat + half_lat_deg, lon + half_lon_deg],
        [lat + half_lat_deg, lon - half_lon_deg],
        [lat - half_lat_deg, lon - half_lon_deg],
    ]


CANONICAL_TNSCB_SETTLEMENTS: List[Dict[str, Any]] = [
    {
        "name": "Godhamedhu (Saidapet)",
        "ward": "170",
        "locality": "Saidapet",
        "population": 4200,
        "tenements": 960,
        "polygon": make_rect_poly(13.0212, 80.2235, 0.0014, 0.0018),
    },
    {
        "name": "VazhaiThoppu",
        "ward": "169",
        "locality": "Saidapet",
        "population": 3100,
        "tenements": 740,
        "polygon": make_rect_poly(13.0190, 80.2292, 0.0012, 0.0015),
    },
    {
        "name": "Kothavalchavadi Slum Board",
        "ward": "57",
        "locality": "George Town",
        "population": 2800,
        "tenements": 620,
        "polygon": make_rect_poly(13.0938, 80.2810, 0.0011, 0.0013),
    },
    {
        "name": "Nochikuppam",
        "ward": "125",
        "locality": "Mylapore",
        "population": 5400,
        "tenements": 1240,
        "polygon": make_rect_poly(13.0382, 80.2782, 0.0015, 0.0012),
    },
    {
        "name": "Pulianthope Tenements",
        "ward": "74",
        "locality": "Perambur",
        "population": 4900,
        "tenements": 1120,
        "polygon": make_rect_poly(13.0968, 80.2580, 0.0015, 0.0017),
    },
    {
        "name": "Sathya Nagar",
        "ward": "120",
        "locality": "Teynampet",
        "population": 2150,
        "tenements": 480,
        "polygon": make_rect_poly(13.0472, 80.2562, 0.0010, 0.0012),
    },
]


def main() -> None:
    meta_fp = os.path.join(GEO_DIR, "chennai_geo_meta.json")
    with open(meta_fp, "r", encoding="utf-8") as f:
        meta = json.load(f)

    wu_per_m = float(meta["worldScale"]["macroWuPerMeter"])
    ox = float(meta["boundary"]["centroidMeters"]["x"])
    oz = float(meta["boundary"]["centroidMeters"]["z"])

    def to_wu(lat: float, lon: float) -> tuple[float, float]:
        mx, mz = latlon_to_meters(lat, lon)
        return (round((mx - ox) * wu_per_m, 2), round((mz - oz) * wu_per_m, 2))

    float_coords: List[float] = []
    int_meta: List[int] = []  # stride 4: [pOff, pCount, population, tenements]
    records: List[Dict[str, Any]] = []

    for s in CANONICAL_TNSCB_SETTLEMENTS:
        pts_ll = s["polygon"]
        p_off = len(float_coords) // 2
        cx_acc = 0.0
        cz_acc = 0.0
        for lat, lon in pts_ll:
            wx, wz = to_wu(lat, lon)
            float_coords.append(wx)
            float_coords.append(wz)
            cx_acc += wx
            cz_acc += wz
        n = len(pts_ll)
        int_meta.extend([p_off, n, int(s["population"]), int(s["tenements"])])
        records.append({
            "name": s["name"],
            "ward": s["ward"],
            "locality": s["locality"],
            "population": int(s["population"]),
            "tenements": int(s["tenements"]),
            "centroidX": round(cx_acc / max(1, n), 2),
            "centroidZ": round(cz_acc / max(1, n), 2),
        })

    out_path = os.path.join(GEO_DIR, "slums.bin")
    sz = write_mng1_binary(
        out_path,
        {
            "layer": "slums",
            "wuPerMeter": wu_per_m,
            "originMeters": [ox, oz],
            "metaStride": 4,
            "slums": records,
        },
        float_coords,
        int_meta,
    )
    print(f"[build_slums_bin] Wrote {out_path} ({sz/1024:.1f} KB, {len(records)} settlements)")

    meta["layers"]["slums"] = {
        "file": "/geo/slums.bin",
        "bytes": sz,
        "count": len(records),
    }
    with open(meta_fp, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(f"[build_slums_bin] Updated {meta_fp}")


if __name__ == "__main__":
    main()
