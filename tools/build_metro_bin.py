#!/usr/bin/env python3
"""
tools/build_metro_bin.py — Compiles Chennai Metro Phase 1 & Phase 2 into `public/geo/metro.bin` (MNG1)

Uses the exact projection and centroid from `public/geo/chennai_geo_meta.json` so every Metro
station and alignment coordinate aligns pixel-for-pixel with `roads.bin`, `rail.bin`, and
`chennaiLatLonToMacroWorld()` in TypeScript.

Also registers `layers.metro` in `public/geo/chennai_geo_meta.json`.
"""

from __future__ import annotations

import json
import os
import sys
from typing import Any, Dict, List

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
GEO_DIR = os.path.join(ROOT, "public", "geo")
sys.path.insert(0, os.path.join(ROOT, "tools"))

from build_chennai_geo import latlon_to_meters, write_mng1_binary  # noqa: E402

METRO_LINES: List[Dict[str, Any]] = [
    {
        "id": "blue",
        "name": "Blue Line (Corridor 1)",
        "status": "operational",
        "phase": 1,
        "colorHex": "#3281c4",
        "lengthKm": 23.085,
        "totalStationCount": 26,
        "stations": [
            ("Wimco Nagar Depot", "விம்கோ நகர் பணிமனை", 13.1865, 80.3095, False, False, True),
            ("Wimco Nagar", "விம்கோ நகர்", 13.1810, 80.3082, False, False, False),
            ("Thiruvottiyur", "திருவொற்றியூர்", 13.1680, 80.3046, False, False, False),
            ("Thiruvottiyur Theradi", "திருவொற்றியூர் தேரடி", 13.1592, 80.3030, False, False, False),
            ("Kaladipet", "காலடிப்பேட்டை", 13.1502, 80.3016, False, False, False),
            ("Tollgate", "சுங்கச்சாவடி", 13.1415, 80.2995, False, False, False),
            ("New Washermenpet", "புதிய வண்ணாரப்பேட்டை", 13.1332, 80.2968, False, False, False),
            ("Tondiarpet", "தண்டையார்பேட்டை", 13.1260, 80.2932, False, False, False),
            ("Sir Thiyagaraya College", "சர் தியாகராயா கல்லூரி", 13.1165, 80.2896, False, False, False),
            ("Washermanpet", "வண்ணாரப்பேட்டை", 13.1072, 80.2825, True, False, False),
            ("Mannadi", "மண்ணடி", 13.0958, 80.2845, True, False, False),
            ("High Court", "உயர் நீதிமன்றம்", 13.0872, 80.2842, True, False, False),
            ("Chennai Central", "சென்னை சென்ட்ரல்", 13.0818, 80.2735, True, True, False),
            ("Government Estate", "அரசு தோட்டம்", 13.0695, 80.2725, True, False, False),
            ("LIC", "எல்.ஐ.சி", 13.0642, 80.2660, True, False, False),
            ("Thousand Lights", "ஆயிரம் விளக்கு", 13.0580, 80.2580, True, False, False),
            ("AG-DMS", "ஏ.ஜி.-டி.எம்.எஸ்", 13.0450, 80.2498, True, False, False),
            ("Teynampet", "தேனாம்பேட்டை", 13.0385, 80.2465, True, False, False),
            ("Nandanam", "நந்தனம்", 13.0315, 80.2412, True, False, False),
            ("Saidapet", "சைதாப்பேட்டை", 13.0235, 80.2280, True, False, False),
            ("Little Mount", "சின்னமலை", 13.0148, 80.2242, False, False, False),
            ("Guindy", "கிண்டி", 13.0092, 80.2130, False, False, False),
            ("Arignar Anna Alandur", "ஆலந்தூர்", 13.0040, 80.2012, False, True, False),
            ("OTA-Nanganallur Road", "நங்கநல்லூர் சாலை", 12.9990, 80.1940, False, False, False),
            ("Meenambakkam", "மீனம்பாக்கம்", 12.9875, 80.1765, False, False, False),
            ("Chennai International Airport", "விமான நிலையம்", 12.9808, 80.1642, False, False, False),
        ],
    },
    {
        "id": "green",
        "name": "Green Line (Corridor 2)",
        "status": "operational",
        "phase": 1,
        "colorHex": "#16a34a",
        "lengthKm": 22.0,
        "totalStationCount": 17,
        "stations": [
            ("Chennai Central", "சென்னை சென்ட்ரல்", 13.0818, 80.2735, True, True, False),
            ("Egmore", "எழும்பூர்", 13.0794, 80.2602, True, False, False),
            ("Nehru Park", "நேரு பூங்கா", 13.0785, 80.2500, True, False, False),
            ("Kilpauk", "கீழ்ப்பாக்கம்", 13.0772, 80.2428, True, False, False),
            ("Pachaiyappa’s College", "பச்சையப்பன் கல்லூரி", 13.0755, 80.2320, True, False, False),
            ("Shenoy Nagar", "ஷெனாய் நகர்", 13.0785, 80.2250, True, False, False),
            ("Anna Nagar East", "அண்ணா நகர் கிழக்கு", 13.0848, 80.2185, True, False, False),
            ("Anna Nagar Tower", "அண்ணா நகர் கோபுரம்", 13.0850, 80.2082, True, False, False),
            ("Thirumangalam", "திருமங்கலம்", 13.0852, 80.1995, True, False, False),
            ("Koyambedu", "கோயம்பேடு", 13.0736, 80.1948, False, False, True),
            ("CMBT", "சி.எம்.பி.டி", 13.0684, 80.2040, False, False, False),
            ("Arumbakkam", "அரும்பாக்கம்", 13.0622, 80.2116, False, False, False),
            ("Vadapalani", "வடபழனி", 13.0508, 80.2122, False, False, False),
            ("Ashok Nagar", "அசோக் நகர்", 13.0355, 80.2112, False, False, False),
            ("Ekkattuthangal", "ஈக்காட்டுத்தாங்கல்", 13.0168, 80.2055, False, False, False),
            ("Alandur", "ஆலந்தூர்", 13.0040, 80.2012, False, True, False),
            ("St. Thomas Mount", "பரங்கிமலை", 12.9950, 80.1982, False, False, False),
        ],
    },
    {
        "id": "phase2_c3",
        "name": "Phase 2 Corridor 3 (Madhavaram → SIPCOT)",
        "status": "under_construction",
        "phase": 2,
        "colorHex": "#a855f7",
        "lengthKm": 45.8,
        "totalStationCount": 49,
        "stations": [
            ("Madhavaram High Road", "மாதவரம் நெடுஞ்சாலை", 13.1495, 80.2330, False, False, False),
            ("Sembiyam", "செம்பியம்", 13.1180, 80.2360, False, False, False),
            ("Ayanavaram", "அயனாவரம்", 13.0990, 80.2320, False, False, False),
            ("Otteri", "ஓட்டேரி", 13.0920, 80.2465, False, False, False),
            ("Perambur Barracks Road", "பெரம்பூர் பாரக்ஸ்", 13.0965, 80.2535, False, False, False),
            ("Purasaiwalkam", "புரசைவாக்கம்", 13.0890, 80.2535, False, False, False),
            ("Chetpet", "சேத்துப்பட்டு", 13.0725, 80.2440, False, False, False),
            ("Sterling Road", "ஸ்டெர்லிங் சாலை", 13.0655, 80.2448, False, False, False),
            ("Nungambakkam", "நுங்கம்பாக்கம்", 13.0595, 80.2485, False, False, False),
            ("Thousand Lights", "ஆயிரம் விளக்கு", 13.0580, 80.2580, True, True, False),
            ("Royapettah", "ராயப்பேட்டை", 13.0535, 80.2640, True, False, False),
            ("Dr. Radhakrishnan Salai", "ராதாகிருஷ்ணன் சாலை", 13.0445, 80.2680, True, False, False),
            ("Thirumayilai", "திருமயிலை", 13.0335, 80.2698, True, False, False),
            ("Mandaiveli", "மந்தைவெளி", 13.0245, 80.2675, True, False, False),
            ("Adyar Depot", "அடையாறு பணிமனை", 13.0040, 80.2540, False, False, True),
            ("Perungudi", "பெருங்குடி", 12.9655, 80.2460, False, False, False),
            ("Thoraipakkam", "துரைப்பாக்கம்", 12.9480, 80.2440, False, False, False),
            ("Karapakkam", "காரப்பாக்கம்", 12.9210, 80.2310, False, False, False),
            ("Sholinganallur", "சோழிங்கநல்லூர்", 12.9005, 80.2275, False, True, False),
            ("Semmenchery", "செம்மஞ்சேரி", 12.8680, 80.2260, False, False, False),
            ("Gandhi Nagar", "காந்தி நகர்", 12.8450, 80.2230, False, False, False),
            ("Siruseri", "சிறுசேரி", 12.8250, 80.2190, False, False, False),
            ("SIPCOT", "சிப்காட்", 12.8205, 80.2175, False, False, False),
        ],
    },
    {
        "id": "phase2_c4",
        "name": "Phase 2 Corridor 4 (Light House → Poonamallee)",
        "status": "under_construction",
        "phase": 2,
        "colorHex": "#f97316",
        "lengthKm": 26.1,
        "totalStationCount": 28,
        "stations": [
            ("Light House", "கலங்கரை விளக்கம்", 13.0398, 80.2793, True, False, False),
            ("Kutchery Road", "கச்சேரி சாலை", 13.0355, 80.2705, True, False, False),
            ("Alwarpet", "ஆழ்வார்பேட்டை", 13.0330, 80.2540, True, False, False),
            ("Bharathidasan Road", "பாரதிதாசன் சாலை", 13.0365, 80.2480, True, False, False),
            ("Boat Club", "படகு குழாம்", 13.0285, 80.2450, True, False, False),
            ("Panagal Park", "பனகல் பூங்கா", 13.0418, 80.2341, True, False, False),
            ("Alapakkam", "ஆலப்பாக்கம்", 13.0475, 80.1680, False, False, False),
            ("Poonamallee", "பூந்தமல்லி", 13.0470, 80.1180, False, False, False),
        ],
    },
    {
        "id": "phase2_c5",
        "name": "Phase 2 Corridor 5 (Madhavaram → Sholinganallur)",
        "status": "under_construction",
        "phase": 2,
        "colorHex": "#ef4444",
        "lengthKm": 47.0,
        "totalStationCount": 51,
        "stations": [
            ("Madhavaram Milk Colony", "மாதவரம் பால் பண்ணை", 13.1510, 80.2315, False, False, False),
            ("Velmurugan Nagar", "வேல்முருகன் நகர்", 13.1160, 80.2140, False, False, False),
            ("Sastri Nagar", "சாஸ்திரி நகர்", 13.1020, 80.2070, False, False, False),
            ("Thirumangalam", "திருமங்கலம்", 13.0852, 80.1995, False, True, False),
            ("Anna Nagar Depot", "அண்ணா நகர் பணிமனை", 13.0815, 80.1910, False, False, True),
            ("Alandur", "ஆலந்தூர்", 13.0040, 80.2012, False, True, False),
            ("Srinivasan Nagar", "சீனிவாசன் நகர்", 12.9430, 80.2090, False, False, False),
            ("Sholinganallur", "சோழிங்கநல்லூர்", 12.9005, 80.2275, False, True, False),
        ],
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
    int_meta: List[int] = []
    lines_hdr: List[Dict[str, Any]] = []
    stations_hdr: List[Dict[str, Any]] = []

    for li, line in enumerate(METRO_LINES):
        p_off = len(float_coords) // 2
        for st_idx, (name, tamil, lat, lon, ug, interchange, depot) in enumerate(line["stations"]):
            wx, wz = to_wu(lat, lon)
            float_coords.append(wx)
            float_coords.append(wz)
            stations_hdr.append(
                {
                    "name": name,
                    "tamilName": tamil,
                    "lat": lat,
                    "lon": lon,
                    "x": wx,
                    "z": wz,
                    "routeId": line["id"],
                    "underground": ug,
                    "interchange": interchange,
                    "depot": depot,
                    "order": st_idx,
                }
            )
        int_meta.extend([p_off, len(line["stations"]), li, 1 if line["status"] == "operational" else 0])
        lines_hdr.append(
            {
                "id": line["id"],
                "name": line["name"],
                "status": line["status"],
                "phase": line["phase"],
                "colorHex": line["colorHex"],
                "lengthKm": line["lengthKm"],
                "totalStationCount": line["totalStationCount"],
                "stationCount": len(line["stations"]),
            }
        )

    out_path = os.path.join(GEO_DIR, "metro.bin")
    sz = write_mng1_binary(
        out_path,
        {
            "layer": "metro",
            "wuPerMeter": wu_per_m,
            "originMeters": [ox, oz],
            "lines": lines_hdr,
            "stations": stations_hdr,
        },
        float_coords,
        int_meta,
    )
    print(f"[build_metro_bin] Wrote {out_path} ({sz/1024:.1f} KB, {len(lines_hdr)} lines, {len(stations_hdr)} station entries)")

    meta["layers"]["metro"] = {
        "file": "/geo/metro.bin",
        "bytes": sz,
        "lines": len(lines_hdr),
        "stations": len(stations_hdr),
    }
    with open(meta_fp, "w", encoding="utf-8") as f:
        json.dump(meta, f, indent=2, ensure_ascii=False)
    print(f"[build_metro_bin] Updated {meta_fp}")


if __name__ == "__main__":
    main()
