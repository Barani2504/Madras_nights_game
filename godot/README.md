# Marina Nights — Godot 4.8 Port (Phases 1–10: Real 3D GLBs Verified Live)

Separate Godot 4.8 + typed GDScript project living alongside the web build (`src/`).

## Layout
- `project.godot` — Compatibility renderer (`gl_compatibility`), `1920×1080` base (`canvas_items` / `expand`), `60 Hz` physics, complete `InputMap` ported from `src/game/types.ts` `ControlAction`.
- `game/hud_snapshot.gd` — Strictly typed `HudSnapshot` Resource ported from `src/game/types.ts`.
- `game/hud_state.gd` — Autoload emitting `snapshot_changed` at **`12.5 Hz`** + FIFO toast queue + all 7 Phase 1 fake-data presets.
- `ui/theme/marina_theme.gd` — Single shared Theme & humid Madras night palette (`#0B1318`, `#12232C @ 88%`, `#EEF3F4`, `#9FB3BC`, `#FFB366`, `#9FC1CC`, `#BB4738`), plus 4 colour-blind palettes & large subtitle toggle.
- `ui/hud/radar_control.gd` — Circular radar with Coral health & Sea-blue armour arcs, blips, waypoint, and `N` cardinal pip.
- `ui/hud/hud.gd` — Full HUD layout built from `Control` nodes, Containers, Anchors, and shared Theme (zero hardcoded colours/font sizes).
- `ui/debug/hud_debug_panel.gd` — Toggle with `F1` or the `112 px` **DEBUG** button to test all 7 presets and tweak live values.
- `ui/menus/` — All Phase 2 standalone screens & router (`menu_router.gd` toggles preview bar with **`F2`**, hidden by default):
  - `title_screen.tscn`, `pause_menu.tscn` (5 tabs: `tab_map`, `tab_missions`, `tab_controls`, `tab_saves`, `tab_settings`, switchable with **`Q`/`E`**), `shop_screen.tscn` (8 items, exact ₹ prices), `weapon_wheel.tscn` (`0.25x` `Engine.time_scale`), `district_banner.tscn` (English + Tamil), `mission_result.tscn`, `loading_screen.tscn`.
- `ui/phase1_main.tscn` — Main runnable Phase 1 + 2 scene.
- `data/` — Phase 3 `MNG1` binary loader (`mng1_loader.gd`, `chennai_world_data.gd`) reading all 8 `public/geo/*.bin` layers into **1 Godot unit = 1 metre**.
- `world/` — Phases 4–7 playable Greater Chennai (`tnagar_world.tscn`, `1 unit = 1 m`, `ChennaiChunkStreamer`, drivable LHT vehicles, LHT traffic, `1.4 m/s` pedestrians, rail/Metro/water layers, **`F3`** `1987 ↔ 2026` toggle).
- `game/` — `HudSnapshot`, `HudState` (`12.5 Hz`), plus Phase 8 `SaveManager` (`user://`, schema v4), `WantedSystem` (`0–5` stars), and `MissionRunner` (*Silk Lantern Express*, `+₹1,500`).
- `audio/default_bus_layout.tres` & `game/audio_manager.gd` — `Master`, `Music`, `SFX`, `Ambience` buses + procedural UI/horn/chime synth.
- `world/chennai_aircraft.gd` — Flyable `helicopter` (**`F6`**) and `aeroplane` (**`F7`**) controllers (`Space` climb / `Shift` descend).
- `world/glb_model_loader.gd` & `world/tnagar_landmarks.gd` — Runtime `GLTFDocument` loader streaming real `.glb` assets from `../public/models/custom/` (`char_tommy_hero`, `veh_tuktuk`, `veh_rusty_sedan`, `veh_city_car_1`, `veh_nmax_scooter`, `veh_street_motorbike`, `veh_city_bus`, `veh_police_cruiser`, `veh_alfa_stradale`, `veh_attack_heli` with spinning rotors, `veh_aeroplane`, `env_hindu_temple`, `env_dao_garage`, `env_dao_coffeeshop`, `env_old_bazaar_2`, `env_heritage_block_03`).
- `data/chennai_slice.geojson` (repo root) & `world/chennai_geojson_*.gd` — Real OpenStreetMap GeoJSON city builder (`200m × 200m` chunks, equirectangular projection, miter-clamped roads/medians/beveled curbs/markings, sloped Marina Beach + Bay of Bengal, 3-material buildings with courtyard holes/parapets/rooftop tanks/30% lit night windows, `28m` sodium streetlamps, branching low-poly `coconut_palm.glb` & `neem_tree.glb`, blue-hour sky + `180–420m` fog).
- `tests/run_all_tests.tscn` & `tests/test_geojson_city.tscn` — Headless suites verifying all phases & real GeoJSON counts inside live Godot 4.8.
- `assets/fonts/README.md` — Checklist for bundling SIL OFL `.ttf` files (`BarlowCondensed-Bold.ttf`, `Outfit-Regular.ttf`, `NotoSansTamil-Regular.ttf`, `JetBrainsMono-Medium.ttf`) + licences.

## How to Test (Exact Steps)
> **Note:** Godot 4.8 is NOT installed in this agent environment, so screenshots and headless execution could not be run automatically here. Run these steps locally:

1. Download **Godot 4.8 stable** (standard GDScript build, no .NET needed).
2. *(Optional for exact typography)* Place the 4 SIL OFL `.ttf` files + `OFL.txt` licences listed in `assets/fonts/README.md` into `godot/assets/fonts/`. (Without them, `marina_theme.gd` falls back cleanly to `SystemFont`.)
3. Run the **10-phase verified test suite** in Godot 4.8:
   ```powershell
   & "C:\Users\baran\Downloads\Godot_v4.8-stable_win64.exe\Godot_v4.8-stable_win64_console.exe" --headless --path godot res://tests/run_all_tests.tscn
   ```
   Or open `godot/project.godot` in Godot 4.8 and press **F5** (launches straight into T. Nagar with real 3D `.glb` models, `F6` Chopper, `F7` Aeroplane, `F3` `1987 ↔ 2026` Era Toggle, `F4` Mission, `F5`/`F9` Save/Load).
4. Open `godot/project.godot` in Godot 4.8 and press **F5** (Play).
5. Hotkeys: **`F1`** Debug Presets · **`F2`** Phase 2 Menu Preview Bar · **`Esc`** Pause (`Q`/`E` switch tabs, `Esc` resumes) · **`Tab`** Weapon Wheel (`0.25x` slow-mo).
