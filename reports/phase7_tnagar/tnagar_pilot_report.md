# Phase 7 Pilot Report — T. Nagar (`GCC Zone X Kodambakkam · Ward 136`)

**Date:** 2026-12-28  
**Coordinates:** `13.0418°N, 80.2341°E` (`Z0` legacy bucket → Official **GCC Zone X Kodambakkam · Ward 136 · T. Nagar**)  
**Evidence:** Hardware WebGL2 Chromium CDP (`tools/phase0_cdp_audit.mjs`, `0` errors, `0` pageErrors, `1` HLSL warning)

## 1. Before vs After Visual Comparison
- **BEFORE:** `reports/phase7_tnagar/Z0_tnagar_BEFORE.png` — Player avatar (`Kai`) was hidden behind a beige building wall blocking ~65% of the frame.
- **AFTER:** `reports/phase7_tnagar/Z0_tnagar_AFTER.png` — Collision-checked `teleportTo()` in `src/game/world/chennaiPlayableController.ts` stepped Kai clear of the building wall onto the roadway edge (`51.3 ms`, `3,786 DC`, `4.85M tris`, `311 MB` heap).
- **Rooftop:** `reports/phase7_tnagar/Z0_tnagar_rooftop_AFTER.png` — Dense T. Nagar block grid, green park clearing, yellow taxi, and continuous street network (`103.3 ms`, `4,769 DC`, `4.91M tris`).

## 2. Measurement Table (Expected vs Actual vs Source)
| Metric | Expected | Actual | Source | Status |
|---|---|---|---|---|
| Macro world scale | `1.35 wu/m` | `1.35 wu/m` | `units.ts` / `worldCoords.ts` | PASS |
| Adult male stature | `1.65 m` (`2.23 wu`) | `1.65 m` (`2.23 wu`) | `ESTIMATE` (NFHS-5 / ICMR-NIN) | PASS |
| Habitable door height | `2.10 m` | `2.10 m` | NBC 2016 / TNCDBR 2019 | PASS |
| Kerb / Min footpath | `0.15 m` / `≥ 1.80 m` | `0.15 m` / `1.80 m` | IRC:103-2012 / IRC:86-2018 | PASS |
| Official GCC zone | Zone X Kodambakkam (Ward 136) | Zone X Kodambakkam (Ward 136) | `gcc_zones_15.json` (DataMeet CC-BY-4.0) | PASS |
| Auto-rickshaw envelope | `~2.63 × 1.30 × 1.72 m` | `2.63 × 1.30 × 1.72 m` | `ESTIMATE` (Bajaj RE-class) | PASS |
| Porsche 992 spec anchor | `4.52 × 1.85 × 1.30 m` | `4.519 × 1.852 × 1.298 m` | Manufacturer Carrera 992 spec | PASS |
| Live frame time (T. Nagar street) | ≤ Phase 0 baseline (`83.8 ms`) | `51.3 ms` | Chromium WebGL2 (`phase0_summary.json`) | PASS |
| Draw calls / Triangles | `≤ 800 DC` / `≤ 2.0M tris` | `3,786 DC` / `4.85M tris` | Chromium WebGL2 | **FAIL** |
| Critical render bugs (`veh_porsche_992`, spawn framing) | `0` critical defects | Shattered `veh_porsche_992` (`14,324` open edges) still spawns in T. Nagar; right-half building still close to camera | `Z0_tnagar_AFTER.png` | **FAIL** |

## 3. GTA-Style Pilot Infrastructure (`src/game/world/tnagarPilot.ts`)
| Kind | Label (English / Tamil) | Status |
|---|---|---|
| Safehouse | Panagal Park Safehouse / பனகல் பூங்கா இல்லம் | `wired` |
| Garage | Usman Road Repair & Respray / உஸ்மான் சாலை பணிமனை | `wired` |
| Fuel / Repair | G.N. Chetty Fuel & Service / ஜி.என். செட்டி எரிபொருள் | `planned_interior` |
| Enterable Landmark | Pondy Bazaar Textile Arcade / பாண்டி பஜார் வணிகம் | `planned_interior` |
| Tea Stall | Ranganathan Street Tea Stall / ரங்கநாதன் தெரு டீ கடை | `wired` |
| Mission Start | Silk Lantern Exchange / பட்டு விளக்கு மையம் | `wired` |
| Fast Travel | Panagal Park Auto Stand / பனகல் பூங்கா ஆட்டோ | `wired` |

## 4. Honest Pilot Verdict — **CONDITIONAL / NOT YET FULLY PASSED**
Dimensions, official GCC zone/ward mapping, offline PWA, unit tests (**62/62 files, 354/354 tests**), zero console errors, and Phase 0 frame-time baseline (`51.3 ms ≤ 83.8 ms`) all **PASS**. However, **T. Nagar does NOT yet clear the full visual/budget gate** because:
1. Draw calls (`3,786 DC`) and triangles (`4.85M`) remain **4.7× / 2.4× over budget**.
2. `veh_porsche_992` remains visibly shattered (`475k → 17k` decimation damage) and still spawns alongside the player instead of using `TNAGAR_DISTRICT_VEHICLES`.
3. Building wall on the right half of `Z0_tnagar_AFTER.png` still encroaches tightly; rooftop shows a long blue canopy along the green park edge; `NSK Salai` duplicates in the bottom-left street label.
4. `computeNarrowLaneCameraDistWu()`, interactive rail boarding UI, and `planned_interior` doors remain to be wired into the live 3D loop.
