extends SceneTree

## Headless Phase 7 verification test (1987/2026 period gating, rail gauges, MNG1 rail/metro meshes).
## Run with: godot --headless --path godot -s res://tests/test_phase7_period_rail.gd


func _init() -> void:
	var ok: bool = true

	# 1. Period gating rules
	if ChennaiPeriodRules.is_metro_visible("1987") or ChennaiPeriodRules.is_mrts_visible("1987"):
		push_error("Metro/MRTS must be hidden in 1987 mode")
		ok = false
	if not ChennaiPeriodRules.is_metro_visible("2026") or not ChennaiPeriodRules.is_mrts_visible("2026"):
		push_error("Metro/MRTS must be visible in 2026 mode")
		ok = false

	# 2. Height caps match LIC 1987 (54 m) vs 2026 (172 m)
	if ChennaiPeriodRules.cap_building_height_m(120.0, 24.0, "1987") > 54.01:
		push_error("1987 cap exceeded 54 m")
		ok = false
	if ChennaiPeriodRules.cap_building_height_m(120.0, 24.0, "2026") < 119.0:
		push_error("2026 tower cap unexpectedly clamped below 120 m")
		ok = false

	# 3. Official rail gauges (BG 1.676 m vs CMRL 1.435 m)
	if absf(ChennaiPeriodRules.BG_GAUGE_M - 1.676) > 0.001:
		push_error("Broad Gauge mismatch")
		ok = false
	if absf(ChennaiPeriodRules.CMRL_GAUGE_M - 1.435) > 0.001:
		push_error("CMRL Standard Gauge mismatch")
		ok = false

	# 4. Real MNG1 rail/metro/water produce non-empty ArrayMeshes
	var world: ChennaiWorldData = ChennaiWorldData.load_all("", true)
	var origin_m: Vector2 = world.lat_lon_to_meters(TNagarConstants.CENTER_LAT, TNagarConstants.CENTER_LON)
	var m_mesh: ArrayMesh = ChennaiRailMetroLayer.build_ribbon_mesh(world.metro_lines, origin_m, 4.4, 6.2, Color.WHITE)
	var r_mesh: ArrayMesh = ChennaiRailMetroLayer.build_ribbon_mesh(world.rail_tracks, origin_m, 1.676, 0.12, Color.WHITE)
	if m_mesh == null or m_mesh.get_surface_count() == 0:
		push_error("Metro viaduct ArrayMesh is empty")
		ok = false
	if r_mesh == null or r_mesh.get_surface_count() == 0:
		push_error("Suburban rail ArrayMesh is empty")
		ok = false

	if ok:
		print("[PASS] test_phase7_period_rail: 1987/2026 gating, 1.676m/1.435m gauges, rail+metro meshes ok")
		quit(0)
	else:
		quit(1)
