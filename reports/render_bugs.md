# Phase 0 & Phase 1 Render & Runtime Bug Report (`reports/render_bugs.md`)

**Updated:** 2026-12-24 (Phase 1 live re-verification after Bug #2 `?audit=1` async race fix)  
**Browser:** Local Playwright Chromium 1234 (`C:\Users\baran\AppData\Local\ms-playwright\chromium-1234\chrome-win64\chrome.exe`) via `tools/phase0_cdp_audit.mjs` (Node 24 CDP WebSocket, zero npm installs)  
**Target:** `http://127.0.0.1:4173/?audit=1` (`./dist` production build)  
**Raw Log:** `reports/phase0_shots/phase0_summary.json`

## Summary of Live Measurements (Post-Bug #2 Fix)
- **Shots captured:** 13 (`1024×576` hardware WebGL2) across **all 8 distinct zones (`Z0..Z7`)**, rooftop, overview, Metro 2026, Central train, and heli cheat
- **Console errors:** `0` | **Page errors:** `0` | **Console warnings:** `1` (multi-line WebGL HLSL shader log)
- **JS Heap Memory:** `288 MB` – `369 MB` (`308 MB` at Z0 → `366 MB` at heli)
- **Measured `drawCalls`, `triangles`, and frame times (budget target: `≤ 800 DC`, `≤ 2.0M tris`):**
  - `Z0_tnagar_street`: `3,793 DC` | `4.85M tris` | `40.7 ms` | `308 MB`
  - `Z1_georgetown_street`: `5,631 DC` | `4.85M tris` | `70.2 ms` | `288 MB`
  - `Z2_marina_street`: `4,067 DC` | `4.79M tris` | `1,017.8 ms` spike | `306 MB`
  - `Z3_egmore_street`: `3,684 DC` | `4.81M tris` | `52.3 ms` | `325 MB`
  - `Z4_annanagar_street`: `3,813 DC` | `5.05M tris` | `484.4 ms` spike | `323 MB`
  - `Z5_guindy_street`: `3,433 DC` | `4.79M tris` | `47.3 ms` | `324 MB`
  - `Z6_omr_street`: `3,688 DC` | `4.73M tris` | `101.0 ms` | `328 MB`
  - `Z7_orr_street`: `4,061 DC` | `3.61M tris` | `65.1 ms` | `344 MB`
  - `Z0_tnagar_rooftop`: `4,436 DC` | `4.82M tris` | `99.3 ms` | `369 MB`
  - `map_overview_1987`: `3,681 DC` | `5.00M tris` | `72.3 ms` | `324 MB`
  - `mode_metro_omr_2026`: **`7,284 DC`** | `5.06M tris` | `88.8 ms` | `340 MB` (9× DC budget)
  - `mode_train_central`: **`6,437 DC`** | `5.21M tris` | `72.5 ms` | `349 MB` (8× DC budget)
  - `mode_fly_heli`: `4,725 DC` | **`5.28M tris`** | `52.3 ms` | `366 MB`

---

## Bugs Found (with Live Evidence & Root Causes)

### 1. [FIXED IN PHASE 2] Giant Stretched White `env_dao_m3tv` Monolith Blocking Marina Beach & Clipping Palm Tree
- **Previous Symptom:** Giant stretched white `M3TV` building popped in on Marina Beach sand beside Marina Lighthouse, clipping palm tree inside its doorway.
- **Fix Applied:** Removed `marina_beach_real: 'env_dao_m3tv'` from `src/game/render/chennaiCustomModels.ts:102`. Also updated `tools/phase0_cdp_audit.mjs` to wipe `_chrome_profile` and pass `--disable-extensions` so Workbox SW never serves stale cached JS during audits.
- **Live Verification:** Fresh-profile Chromium capture `reports/phase0_shots/Z2_marina_street.png` (`4,062 DC`, `4.78M tris`, `0` errors) and `mode_fly_heli.png` confirm open beach sand and palm row to the Bay of Bengal with zero `M3TV` monolith.

### 2. [FIXED IN PHASE 1] Async `?audit=1` Hook Race Prevents Teleport & Metrics Binding
- **Previous Symptom:** `Z0..Z3` all remained stuck at Marina Beach with `drawCalls: null`, `triangles: null`.
- **Fix Applied:** `src/main.tsx` now awaits `import('./game/debug/auditHook').then((m) => m.installAuditHook()).finally(() => mountApp())` before mounting `<App />` when `?audit=1` is present.
- **Live Verification:** Re-ran `tools/phase0_cdp_audit.mjs` against fresh `./dist`; all 8 distinct zones (`Z0..Z7`) teleported correctly (`buildingCount: 47506`, `roadCount: 23261`), reporting real `drawCalls` (`3,433–7,284`) and `triangles` (`3.61M–5.28M`). (Minor note: `engine.getMode` is not defined, so `screen`/`mode` still log `"unknown"`.)

### 3. [FIXED IN PHASE 5] Dynamic Traffic `InstancedMesh` Missing `computeBoundingSphere()` / `frustumCulled = false`
- **Fix Applied:** Set `frustumCulled = false` on all 5 dynamic traffic `InstancedMesh` objects (`trafficBodyInst`, `trafficCabinInst`, `trafficHeadlightInst`, `trafficTaillightInst`, `trafficWheelInst`) in `src/game/render/chennaiGeoRenderer.ts:2064-2075`.
- **Live Verification:** Fresh Chromium audit (`Z0..Z7`, `0` errors) verified zero culling pop-outs away from origin.

### 4. [HIGH] Live WebGL2 HLSL Shader Warnings (FXAA + Loop Gradient)
- **Verbatim Console Warning (`phase0_summary.json`):**
  ```
  THREE.WebGLProgram: Program Info Log: (198,12-86): warning X3595: gradient instruction used in a loop with varying iteration; partial derivatives may have undefined value
  (419,1): warning X4000: use of potentially uninitialized variable (f_ApplyFXAA)
  ```
- **Root Cause:** Texture sampling (`texture2D`) inside a varying loop (likely SSR/volumetric/parallax shader) and uninitialized return path in FXAA pass.
- **Fix Phase:** Phase 2 / Post-FX cleanup (note: Phase 0 does not alter shaders).

### 5. [PARTIAL — SOURCE ROOT CAUSE IDENTIFIED] Vehicles on Beach Sand + Shattered `veh_porsche_992`
- **Fixed in Phase 5:** Repaired inverted triangle winding + zero-alpha opaque materials across 27 vehicle GLBs via `tools/fix_vehicle_winding.py` (`veh_porsche_992` flipped tris `8.6% → 3.1%`, `veh_alfa_stradale` `19.0% → 9.6%`, `veh_nmax_scooter` `15.3% → 4.8%`, `veh_attack_heli` `0.0%`), refreshed `custom_manifest.json` SHA-256 (`ci_inspect_glbs.mjs --strict` PASS 87/87), and replaced opaque vehicle `THREE.DoubleSide` with `THREE.FrontSide` in `src/game/render/chennaiCustomModels.ts:367`.
- **Still Broken (Confirmed Live in `Z5_guindy_street.png`):** `veh_porsche_992` **still renders visibly shattered/hollow** with a floating wing — because `custom_manifest.json` shows it was decimated from **`475,384 → 17,150` triangles (`96.4%` removed!)** leaving **`14,324` open boundary edges (`isClosed: False`)**. Winding repair alone cannot recreate missing faces; it requires re-exporting from the un-shredded source `.glb` with protected shell/wing seams (and moving vehicle spawns off Marina Beach sand in Phase 6/7).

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

### 12. [CRITICAL] Draw Calls & Triangles Far Over Budget (`3,433–7,284 DC`, `3.61M–5.28M tris`)
- **Evidence:** `phase0_summary.json` (post-Bug #2 fix) proves live GPU draw calls are **4× to 9× over** the `≤ 800 DC` budget and **1.8× to 2.6× over** the `≤ 2.0M tris` budget: `mode_metro_omr_2026` hit **`7,284 DC`**, `mode_train_central` **`6,437 DC`**, `Z1_georgetown_street` **`5,631 DC`**, with `484–1,018 ms` zone-switch spikes and JS heap `288–369 MB`.
- **Newly Observed Z0–Z7 Live Defects (post-Bug #2 fix):**
  - `Z0_tnagar_street.png`: Camera spawns flush against a flat beige repeating-window building wall occupying ~65% of frame; broken hollow `veh_porsche_992` follows player across every zone.
  - `Z1_georgetown_street.png`: Blinding white bloom washout over road & player; right wall clips directly against street edge. (Positive: `Mint Street Gold` Tamil signboard visible.)
  - `Z3_egmore_street.png`: Untextured flat-green/grey box traffic cars beside player with blown-out headlight bloom.
  - `Z4_annanagar_street.png`: Vast empty flat grey-green terrain flanking EVR Periyar Salai — almost no nearby residential houses/compound walls/trees.
  - `Z6_omr_street.png` / `mode_metro_omr_2026.png`: Empty slab between road & repeating horizontal-bar buildings; pink/purple strip & grey pillar cut diagonally across road; tiny blue shelter floats near edge; **HUD button still reads `"1987 · MADRAS"`** even when `"2026 Modern Chennai"` toast is active (UI period state desync).
  - `Z7_orr_street.png`: Thick grey utility/light pole clips right beside player's shoulder on empty horizon plain.
  - `mode_train_central.png`: Recognizable Chennai Central clock tower & multi-track yard (preserve!), though a blue/grey strip crosses roof/road foreground and HUD still shows `1987 · MADRAS`.
  - `mode_fly_heli.png`: Cheat toast confirms chopper spawn, but helicopter is not framed ahead of camera.
  - **User-uploaded screenshots (earlier build):** Also show invisible player (black oval shadow disc only), pitch-black night sky void, giant thick brown cylinder trees, giant cyan slab blocking bike camera on Kamarajar Salai, `"2026 MODERN"` overlapping `"Autosaved"` in top-left HUD, and high-altitude flooded blue blob near Kathipara.
