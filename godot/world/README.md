# godot/world/

**Phase 4 — Playable T. Nagar 3D Slice** (`gl_compatibility`, **`1 Godot unit = 1 metre`**, `60 Hz` physics).

## Files
- `tnagar_constants.gd` (`class_name TNagarConstants`) — Canonical metrics (`1.65 m` height, `0.31 m` radius, `1.4 / 3.5 / 5.0 m/s` speeds, `0.15 m` kerb step) & 7 T. Nagar hotspots ported from `src/game/world/tnagarPilot.ts`.
- `tnagar_mesh_builder.gd` (`class_name TNagarMeshBuilder`) — Filters `ChennaiWorldData` within `450 m` of `13.0418°N, 80.2341°E`, emits batched `ArrayMesh` roads/buildings (rebased to local origin), `StaticBody3D` building collision boxes, streetlight `MultiMeshInstance3D`, and clear road spawn resolution.
- `tnagar_player.gd` (`class_name TNagarPlayer`) — `CharacterBody3D` + `SpringArm3D` third-person chase camera driven exclusively via `InputMap`, publishing live `HudState` updates & hotspot prompts (`F` interacts).
- `tnagar_world.gd` / `tnagar_world.tscn` — Main runnable Phase 4 scene (night `WorldEnvironment`, HUD, `F1` Debug, `F2` Menu Bar, `Esc` Pause, `Tab` Weapon Wheel, T. Nagar / `தி. நகர்` district banner).

## Verify
Godot 4.8 is not installed in the agent sandbox. Run locally:
```powershell
godot --headless --path godot -s res://tests/test_phase4_tnagar.gd
```
Then open `godot/project.godot` and press **F5** (launches straight into T. Nagar).
