# Marina Nights — Godot 4.8 Port (Phase 1: UI Theme & HUD)

Separate Godot 4.8 + typed GDScript project living alongside the untouched web build (`src/`).

## Layout
- `project.godot` — Compatibility renderer (`gl_compatibility`), `1920×1080` base (`canvas_items` / `expand`), `60 Hz` physics, complete `InputMap` ported from `src/game/types.ts` `ControlAction`.
- `game/hud_snapshot.gd` — Strictly typed `HudSnapshot` Resource ported from `src/game/types.ts`.
- `game/hud_state.gd` — Autoload emitting `snapshot_changed` at **`12.5 Hz`** + FIFO toast queue + all 7 Phase 1 fake-data presets.
- `ui/theme/marina_theme.gd` — Single shared Theme & humid Madras night palette (`#0B1318`, `#12232C @ 88%`, `#EEF3F4`, `#9FB3BC`, `#FFB366`, `#9FC1CC`, `#BB4738`).
- `ui/hud/radar_control.gd` — Circular radar with Coral health & Sea-blue armour arcs, blips, waypoint, and `N` cardinal pip.
- `ui/hud/hud.gd` — Full HUD layout built from `Control` nodes, Containers, Anchors, and shared Theme (zero hardcoded colours/font sizes).
- `ui/debug/hud_debug_panel.gd` — Toggle with `F1` or the `112 px` **DEBUG** button to test all 7 presets and tweak live values.
- `ui/phase1_main.tscn` — Main runnable Phase 1 scene.
- `tests/test_hud_snapshot.gd` — Automated headless test checking defaults, theme sizes, margins, touch targets, and `12.5 Hz` emit rate.
- `assets/fonts/README.md` — Checklist for bundling SIL OFL `.ttf` files (`BarlowCondensed-Bold.ttf`, `Outfit-Regular.ttf`, `NotoSansTamil-Regular.ttf`, `JetBrainsMono-Medium.ttf`) + licences.

## How to Test (Exact Steps)
> **Note:** Godot 4.8 is NOT installed in this agent environment, so screenshots and headless execution could not be run automatically here. Run these steps locally:

1. Download **Godot 4.8 stable** (standard GDScript build, no .NET needed).
2. *(Optional for exact typography)* Place the 4 SIL OFL `.ttf` files + `OFL.txt` licences listed in `assets/fonts/README.md` into `godot/assets/fonts/`. (Without them, `marina_theme.gd` falls back cleanly to `SystemFont`.)
3. Run the headless Phase 1 test:
   ```powershell
   godot --headless --path godot -s res://tests/test_hud_snapshot.gd
   ```
4. Open `godot/project.godot` in Godot 4.8 and press **F5** (Play).
5. Press **F1** (or click the left-edge **DEBUG** button) and check all 7 presets:
   - `On Foot`, `Driving`, `Wanted Level 5`, `Boss Fight`, `Tamil (தமிழ்)`, `Longest Title`, `UI Scale 150%`
   - Plus **Queue 2 Toasts (FIFO Test)** — verify only 1 toast appears at a time.
6. Test all 3 resolutions in Project Settings → Window or `--resolution`:
   - `1920x1080` (desktop 16:9)
   - `2400x1080` (phone ultrawide)
   - `1280x720` (small laptop)
   Confirm nothing overlaps, gets cut off, or intrudes into the middle 50% play zone.
