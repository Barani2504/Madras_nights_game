# godot/data/

**Phase 3 — `MNG1` Binary Geodata Loader** (`FileAccess`, zero external dependencies).

## Files
- `mng1_loader.gd` (`class_name Mng1Loader`) — Parses `MNG1` v1 binary headers (`"MNG1"` magic, LE `uint32` version & JSON length, UTF-8 header at offset `16`, `Float32` coords, `Int32` meta) and decodes `roads`, `footpaths`, `buildings`, `water`, `rail`, `metro`, `landuse`, and `slums`.
- `chennai_world_data.gd` (`class_name ChennaiWorldData`) — Loads all 8 `.bin` layers + `chennai_geo_meta.json` + `gcc_zones_15.json` from `../public/geo/` and converts coordinates to **1 Godot unit = 1 metre** (`wu_per_meter = 1.35`).

## Verify
Because Godot 4.8 is not installed in the agent sandbox, verify locally:
```powershell
godot --headless --path godot -s res://tests/test_mng1_loader.gd
```
Expect: `roads >= 20000`, `buildings >= 30000`, `metro_lines == 5`, `slums == 6`, `gcc_zones == 15`, projection round-trip `< 0.0001°`.
