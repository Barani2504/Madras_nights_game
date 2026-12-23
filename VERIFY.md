# VERIFY.md — Facts & Items Requiring Human Verification

Every fact or item marked **low confidence** or not yet verified in a live browser is listed here.

## Stage 0 Items
1. **Live Runtime Audit Screenshots & Frame Times (`low` — unmeasured in offline sandbox)**
   - Playwright + Chrome are not installed in the offline build sandbox.
   - Run locally:
     ```bash
     npm run build
     npm run preview -- --port 4173
     npx tsx tools/runtime_audit.ts --url http://localhost:4173 --out reports/runtime_audit
     ```
   - Confirm `reports/runtime_audit/summary.json` shows `0` console errors, `0` page errors, `0` external requests, and check PNGs across `Z0..Z7` + `Marina Beach`, `Kapaleeshwarar Temple`, `Chennai Central`.

2. **St. Thomas Mount (Parangimalai) Peak & Drivability (`low`)**
   - Sampled MSL model now peaks at `60.0 m` (commonly cited ~60–91 m depending on shrine/datum reference — verify preferred target height).
   - Currently rendered as a **visual hillock mesh** (`chennai_z5_st_thomas_mount` cone/cylinder/shrine in `chennaiGeoRenderer.ts`), **not** yet a smoothly drivable heightfield road up the hill. Confirm whether Stage 2 should build a switchback ramp mesh or keep it a scenic landmark peak.

3. **Z0–Z7 Mean MSL Reference Ranges (`medium-low`)**
   - Ranges documented in `src/game/world/chennaiSectorElevation.ts` are approximations of public Chennai topographic maps (~6.7 m city mean). Verify exact spot elevations against official survey/DEM data if exact survey accuracy is desired.

4. **Self-Hosted `.woff2` Font Binaries (`pending local download`)**
   - Zero external font fetches happen offline. `public/fonts/README.md` lists SIL OFL-1.1 drop-in `.woff2` files (`Outfit`, `Barlow Condensed`, `Noto Sans Tamil`, `JetBrains Mono`) not bundled yet because the build sandbox has no network and proprietary OS fonts cannot be committed.

5. **Legacy Save Migration Mapping (`src/game/save.ts:30-33`)**
   - Intentional migration mapping old district IDs (`harbour_row`, `old_town`, `film_street`, `marina_hills`) to real Chennai coordinates (`george_town`, `mylapore`, `t_nagar`, `marina`) is retained for backward-compatible saves. Confirm no external save files need additional aliases.

## Stage 1 Items
6. **Perambur Rail Level Crossing Coordinates (`low`)**
   - `barrier_perambur_level_crossing` (`13.1072, 80.2442`) in `src/game/world/regionUnlocks.ts` is an approximate crossing marker along the Perambur rail corridor. Verify exact gate coordinate against local map.
7. **Historical Opening Dates for Transit Nodes (`medium-low`)**
   - `ft_bus_cmbt` (Koyambedu CMBT) gated to `2026` (opened Nov 2002).
   - `ft_rail_velachery` (MRTS Velachery extension) gated to `2026` (opened 2007).
   - CMRL Phase 1 Metro stations gated strictly to `2026` (opened 2015–2019).
   - Confirm exact opening year for Broadway MTC Terminus & Adyar Bus Depot (assumed pre-1987).

## Stage 2 Items
8. **Spencer's Plaza vs Historic Store (`low`)**
   - `lm_spencers_plaza` uses original Spencer's founding year (`1863`). The modern Spencer Plaza mall structure opened in 1991 (Phase I) / 2000 (Phase III). Verify whether 1987 should show the pre-fire heritage store facade or keep it excluded.
9. **Madhya Kailash Flyover Date (`low`)**
   - Junction existed in 1976 (`lm_madhya_kailash`), while the modern L-shaped flyover works are post-2020. Marked `low` confidence until confirmed.
10. **Approximate Minor Landmarks (`low`)**
    - `lm_cooum_bridge_chintadripet` opening year (`1955`), `lm_perambur_crossing` exact gate coords, `lm_adyar_bus_depot` opening year (`1972`), and `lm_orr_west_depot` (`1978`) need verification if strict historical dates are required.
11. **TN SETC Bus Livery (`low`)**
    - `veh_tn_setc_bus` uses a 2017–2026 livery mesh to stand in for classic TTC/SETC interstate coaches in `1987`. Acceptable placeholder until a vintage 1980s TTC coach GLB is supplied.

## Stage 3 Items
12. **Tamil & Hindi Dialogue Translations (`pending localization`)**
    - All 36 missions and 12 characters include English text with Tamil flavour and stable `i18nKey` IDs (`mission.c1_m01.open`, `cast.kai.line1`, etc.). Tamil and Hindi translation tables still need native speaker authoring.
13. **Minor Typo Check & Voiceover (`low`)**
    - Review `c6_m02` objective label (`GuideKavya’s`) before recording/exporting UI strings — flagged for quick polish in next commit.

## Stage 4 Items
14. **Licensed / Original Radio Audio (`needs real audio`)**
    - All 6 fictional radio stations (`radioAndWorldEvents.ts`) define station metadata, DJ banter, and fictional ads. Original music tracks & recorded DJ voice clips must be supplied before enabling streamed station audio.
15. **Interactive Shop / Gym / Property UI Panels (`pending UI wiring`)**
    - Data & state mutation APIs (`statsAndAppearance.ts`, `propertiesAndTurf.ts`, `sideActivitiesAndCollectibles.ts`, `qaCheats.ts`) are complete and persisted in Save Schema `v4`. In-world trigger markers and modal menus remain to be hooked into `GameHud` / `engine.ts`.

## Stage 5 Items
16. **3D Interior Cell Meshes (`needs real art`)**
    - All 8 interior cell layouts (`garage`, `tea_shop`, `cinema_lobby`, `police_station`, `hospital`, `gym`, `barber`, `clothing_store`) are fully data-defined in `src/game/world/chennaiInteriors.ts`. Custom GLB interior rooms and seamless door transition portals remain future art/engine work.
17. **Live Measured Frame Budgets (`pending local Playwright run`)**
    - `ADAPTIVE_POPULATION_CAPS` defines Low/Medium/High target budgets (`33.3 / 16.7 / 16.7 ms`), awaiting live `tools/runtime_audit.ts` measurement on target hardware.
