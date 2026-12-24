# Phase 0 Render & Runtime Bug Report (`reports/render_bugs.md`)

**Date:** 2026-12-24  
**Browser:** Local Playwright Chromium 1234 (`C:\Users\baran\AppData\Local\ms-playwright\chromium-1234\chrome-win64\chrome.exe`) via `tools/phase0_cdp_audit.mjs` (Node 24 CDP WebSocket, zero npm installs)  
**Target:** `http://127.0.0.1:4173/?audit=1` (`./dist` production build)  
**Raw Log:** `reports/phase0_shots/phase0_summary.json`

## Summary of Live Measurements
- **Shots captured:** 13 (`1024×576` hardware WebGL2) + 1 initial SwiftShader title-screen shot (`1280×720`)
- **Console errors:** `0` | **Page errors:** `0` | **Console warnings:** `1` (multi-line WebGL HLSL shader log)
- **Measured frame times (hardware WebGL2):**
  - Steady-ish: `83.8 ms` (Z0, 11.9 FPS), `96.5 ms` (Z1, 10.4 FPS), `87.4 ms` (Z4, 11.4 FPS), `128.8 ms` (Z7), `126.6 ms` (overview), `104.3 ms` (Metro 2026), `122.1 ms` (Central), `116.8 ms` (Heli)
  - Streaming/compile spikes: **`1,150.1 ms`** (Z2), **`1,663.4 ms`** (Z3), **`1,540.0 ms`** (Z5), **`1,160.5 ms`** (Z0 rooftop), **`539.6 ms`** (Z6)
- **SwiftShader software WebGL2 (`task-4177` title screen):** **`14,685.6 ms/frame`** (`0.07 FPS`)
- **JS Heap Memory growth:** `294 MB` → **`390 MB`** (`+96 MB` across 12 captures before dropping to `369 MB`)
- **Note on `drawCalls` / `triangles`:** reported `null` (`n/a`) in `phase0_summary.json` due to Bug **#2** below (`auditHook` async race).

---

## Bugs Found (with Live Evidence & Root Causes)

### 1. [CRITICAL] Giant Stretched White `env_dao_m3tv` Monolith Blocking Marina Beach & Clipping Palm Tree
- **Screenshots:** `reports/phase0_shots/Z1_georgetown_street.png`, `Z2_marina_street.png`, `Z3_egmore_street.png` (absent on `Z0_tnagar_street.png`, popped in suddenly once GLB streamed!)
- **Steps:** Launch game → `EXPLORE CHENNAI` → stand at default Marina Beach spawn for ~2 s.
- **Observed:** A colossal white rectangular building (`M3TV` logo visible near top) materializes directly on open beach sand right beside Marina Lighthouse, with visibly stretched vertical wall UVs and a palm tree clipping inside its square doorway.
- **Root Cause:** `src/game/render/chennaiGeoRenderer.ts:3156` + `src/game/render/chennaiCustomModels.ts:104` map `marina_beach_real: 'env_dao_m3tv'` at `targetH: 135`, `offset (160, 0, -60)`.
- **Fix Phase:** Phase 2 / Phase 7 (remove `env_dao_m3tv` from Marina Beach sand; keep beach open with authentic coastal props).

### 2. [CRITICAL] Async `?audit=1` Hook Race Prevents Teleport & Metrics Binding
- **Screenshots:** `Z0_tnagar_street.png` .. `Z3_egmore_street.png` all remained at Marina Beach; `phase0_summary.json` reports `screen: "unknown"`, `drawCalls: null`, `triangles: null`.
- **Root Cause:** `src/main.tsx:6-7` uses `void import('./game/debug/auditHook')` (async). `MarinaEngine`'s constructor (`src/game/engine.ts:407-414`) checks `window.__MARINA_AUDIT_BIND__` synchronously before the dynamic import resolves, so `refs.engine` and `refs.renderer` stay `null`.
- **Fix Phase:** Phase 0 follow-up / Phase 1 (await hook installation before mounting `<App />` when `?audit=1`, OR store pending bind args on `window.__MARINA_AUDIT_PENDING__`).

### 3. [CRITICAL] Dynamic Traffic `InstancedMesh` Missing `computeBoundingSphere()` / `frustumCulled = false`
- **Code Evidence:** `src/game/render/chennaiGeoRenderer.ts:2063-2092` (`trafficBodyInst`, `trafficCabinInst`, `trafficHeadlightInst`, `trafficTaillightInst`, `trafficWheelInst`).
- **Root Cause:** All 5 meshes use `THREE.DynamicDrawUsage` but never disable frustum culling or recompute their bounding sphere after updating instance matrices. Three.js frustum-culls them against the default small origin sphere, causing all 460 traffic vehicles to pop out when looking away from `(0, 0, 0)`.
- **Fix Phase:** Phase 5 / Phase 7.

### 4. [HIGH] Live WebGL2 HLSL Shader Warnings (FXAA + Loop Gradient)
- **Verbatim Console Warning (`phase0_summary.json`):**
  ```
  THREE.WebGLProgram: Program Info Log: (198,12-86): warning X3595: gradient instruction used in a loop with varying iteration; partial derivatives may have undefined value
  (419,1): warning X4000: use of potentially uninitialized variable (f_ApplyFXAA)
  ```
- **Root Cause:** Texture sampling (`texture2D`) inside a varying loop (likely SSR/volumetric/parallax shader) and uninitialized return path in FXAA pass.
- **Fix Phase:** Phase 2 / Post-FX cleanup (note: Phase 0 does not alter shaders).

### 5. [HIGH] Vehicles Spawned Directly on Marina Beach Sand + Broken Porsche 992 Panels
- **Screenshots:** `reports/phase0_shots/Z0_tnagar_street.png` (Title & Playable shots).
- **Observed:** Porsche 992 (`veh_porsche_992`), tuk-tuk, motorcycle, and black sedan sit directly on beach sand instead of Kamarajar Salai asphalt. The Porsche 992 body looks dark/hollow with missing/flipped solid panels (relying on `DoubleSide` hardening at `chennaiCustomModels.ts:275` and `threeRenderer.ts:561,574,1283,1554,1620`).
- **Fix Phase:** Phase 5 (repair GLB normals/shell topology at source; remove `DoubleSide` workaround; spawn vehicles strictly on road segments).

### 6. [HIGH] Scale Discrepancy: Lighthouse & Palm Trunks Dwarf Human Character
- **Screenshots:** `Z0_tnagar_street.png`, `Z1_georgetown_street.png`.
- **Observed:** Marina Lighthouse red-white base sits oversized right beside spawn; palm trunks appear disproportionately wide and tilted next to Kai.
- **Fix Phase:** Phase 1 (enforce single `units.ts` scale contract with 1.65 m reference figure & debug ruler).

### 7. [HIGH] Legacy Marina Story Copy & Overlapping Offline Toast on Title Screen
- **Screenshot:** `reports/phase0_shots/Z0_tnagar_street.png` (initial SwiftShader title capture).
- **Observed:** Title screen still reads *"Six years after the Sundari Dock ambush... owned by The Maharaja. Five acts, 25 missions, four neon districts."* The orange `"Offline Mode — Cached game data active"` pill overlaps bottom-left controls text (`Free Look · F / USE Enter Car`).
- **Fix Phase:** Phase 1 / UI polish.

### 8. [MEDIUM] Night Sky Shows Bright Stars Over Bright Pale-Blue Horizon at `22:28`
- **Screenshots:** All Marina captures (`22:28–22:33`).
- **Observed:** Abrupt dark-blue upper sky band with visible stars meets a bright pale-blue haze horizon with no smooth night atmospheric gradient.
- **Fix Phase:** Phase 7 visual pass.

### 9. [MEDIUM] Safehouse Prompt Wraps Vertically & Giant Green Cylinder Overlaps Minimap
- **Screenshots:** `Z0_tnagar_street.png` .. `Z3_egmore_street.png`.
- **Observed:** Prompt tooltip wraps `"Marina / Promenade / Safehouse · / Press F · / Rest, Save / & Clear / Heat"` into 8 narrow lines below player; giant translucent green cylinder fills lower-left frame overlapping Porsche and minimap edge.
- **Fix Phase:** Phase 6 (human gameplay/HUD pass).

### 10. [MEDIUM] Duplicate `ward_population.json` Fetch & Duplicate Street Label
- **Evidence:** `phase0_summary.json` lists `http://127.0.0.1:4173/geo/ward_population.json` **twice** in `geoSources`. Bottom-left HUD label reads `"Marina Beach · Kamarajar Salai (Marina Beach Rd) · Kamarajar Salai"`.
- **Fix Phase:** Phase 2 / Phase 6.

### 11. [MEDIUM] `Z0..Z4` Elevation Calibration Bug (Audit Finding — ALREADY FIXED IN `095fa11..12fa59c`, Verified)
- **Original Audit (`chennai_audit_20261223_0942.md`):** Reported `datumPassed=True` even though `Z0` sampled `6.6 m` (expected `8.5–12.5`), `Z1` `2.7 m` (`3–6`), `Z3` `4.3 m` (`4.5–8`), `Z4` `8.4 m` (`9.5–14.5`) because `auditAllChennaiSectors()` used a loose `±2.5 m` tolerance.
- **Current Verified State (`src/game/world/chennaiSectorElevation.ts`):** Tolerance tightened to **strict `0.0 m`** (`[minMslM, maxMslM]`). All 8 zones pass strictly: Z0=`9.8 m`, Z1=`4.3 m`, Z2=`3.6 m`, Z3=`6.6 m`, Z4=`11.5 m`, Z5 Guindy=`11.5 m` / Velachery=`3.35 m` / St. Thomas Mount=`60.0 m`, Z6=`5.6 m`, Z7=`13.2 m`.
- **Remaining Caveat:** St. Thomas Mount is rendered as a visual cone/cylinder hillock mesh (`chennai_z5_st_thomas_mount`), not yet a smoothly drivable heightfield road.

### 12. [MEDIUM] Frame-Time Spikes & JS Heap Growth (`+96 MB`) Across Zone Switches
- **Evidence:** `phase0_summary.json` shows steady `83–128 ms` (8–12 FPS at `1024×576`) with `1.1–1.6 s` spikes and heap growing from `294 MB` → `390 MB`.
- **Root Cause Hypothesis:** Heavy post-FX / `MeshPhysicalMaterial` clearcoat shaders + un-disposed or cached streaming meshes/atlases. Requires fixing Bug #2 first so per-frame `drawCalls` and `triangles` are captured directly in the browser.
