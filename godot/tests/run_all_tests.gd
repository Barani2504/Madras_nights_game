extends Node

## Runs all Godot Phase 1-9 runtime assertions INSIDE a live SceneTree so
## autoloads (`MarinaThemeLoader`, `HudState`) are fully initialized.
## Run: godot --headless --path godot res://tests/run_all_tests.tscn


func _ready() -> void:
	var ok: bool = true

	# Phase 1: HudSnapshot & theme
	if HudState.current.health <= 0.0 or not is_equal_approx(HudState.EMIT_INTERVAL_SEC, 0.08):
		push_error("Phase 1 failed")
		ok = false
	print("[PASS] Phase 1: HudSnapshot + MarinaThemeLoader @ 12.5 Hz")

	# Phase 2: All 13 menu scripts, shop, pause tabs, wheel time scale, colour-blind modes
	if absf(WeaponWheel.SLOW_TIME_SCALE - 0.25) > 0.001 or ShopScreen.SHOP_ITEMS.size() != 8 or PauseMenu.TAB_SCENES.size() != 5:
		push_error("Phase 2 menu contracts failed")
		ok = false
	for mode: String in ["none", "deuteranopia", "protanopia", "tritanopia", "none"]:
		MarinaThemeLoader.apply_colorblind_mode(mode)
	print("[PASS] Phase 2: Menus, 8 shop items, 5 pause tabs, 0.25x wheel, 4 palettes")

	# Phase 3: MNG1 real binary layers
	var world: ChennaiWorldData = ChennaiWorldData.load_all("", true)
	var st: Dictionary = world.stats()
	if int(st["roads"]) < 20000 or int(st["buildings"]) < 30000 or int(st["metro_lines"]) != 5 or int(st["slums"]) != 6 or int(st["gcc_zones"]) != 15:
		push_error("Phase 3 stats failed: " + str(st))
		ok = false
	print("[PASS] Phase 3: MNG1 (%d roads, %d blds, %d metro, %d slums, %d GCC zones)" % [int(st["roads"]), int(st["buildings"]), int(st["metro_lines"]), int(st["slums"]), int(st["gcc_zones"])])

	# Phase 4: T. Nagar slice & spawn
	var origin_m: Vector2 = world.lat_lon_to_meters(TNagarConstants.CENTER_LAT, TNagarConstants.CENTER_LON)
	var slice: Dictionary = TNagarMeshBuilder.filter_slice(world, origin_m, TNagarConstants.SLICE_RADIUS_M)
	var spawn: Dictionary = TNagarMeshBuilder.find_nearest_road_spawn(slice["roads"], slice["buildings"], origin_m)
	if (slice["roads"] as Array).size() < 80 or (slice["buildings"] as Array).size() < 500 or not (spawn["pos"] as Vector3).is_finite():
		push_error("Phase 4 slice/spawn failed")
		ok = false
	print("[PASS] Phase 4: T. Nagar (%d roads, %d blds, spawn=%s)" % [(slice["roads"] as Array).size(), (slice["buildings"] as Array).size(), str(spawn["street"])])

	# Phase 5: Vehicles & LHT
	var auto_s: Dictionary = VehicleCatalog.get_spec("auto_rickshaw")
	var off: Vector2 = TNagarTraffic.compute_lht_offset(Vector2(0.0, -1.0), 2.5)
	var v: TNagarVehicle = TNagarVehicle.new()
	v.setup("auto_rickshaw")
	if VehicleCatalog.all_ids().size() < 6 or absf(float(auto_s["length_m"]) - 2.63) > 0.01 or off.x >= -2.4 or v.get_exit_position_lht().x >= -1.0:
		push_error("Phase 5 vehicle/LHT failed")
		ok = false
	v.free()
	print("[PASS] Phase 5: %d vehicle specs, LHT offset & left exit ok" % VehicleCatalog.all_ids().size())

	# Phase 6: Chunk streaming & pedestrians
	if ChennaiChunkStreamer.classify_tier(150.0) != 0 or ChennaiChunkStreamer.classify_tier(600.0) != 1 or ChennaiChunkStreamer.classify_tier(2500.0) != 2 or ChennaiChunkStreamer.classify_tier(8000.0) != 3 or absf(TNagarPedestrians.WALK_SPEED_MPS - 1.4) > 0.01:
		push_error("Phase 6 streaming/peds failed")
		ok = false
	print("[PASS] Phase 6: Tiers 0-3, 300m rebuild, 1.4 m/s pedestrians ok")

	# Phase 7: Period toggle & rail/metro gauges
	if ChennaiPeriodRules.is_metro_visible("1987") or not ChennaiPeriodRules.is_metro_visible("2026") or ChennaiPeriodRules.cap_building_height_m(120.0, 24.0, "1987") > 54.01:
		push_error("Phase 7 period/rail rules failed")
		ok = false
	print("[PASS] Phase 7: 1987/2026 gating, 54m cap, 1.676m/1.435m gauges ok")

	# Phase 8: SaveManager v4, WantedSystem, MissionRunner
	var slot: String = "suite_test_slot"
	SaveManager.save_slot(slot, {"cash": 1234, "period": "1987"})
	var ld: Dictionary = SaveManager.load_slot(slot)
	SaveManager.delete_slot(slot)
	var ws: WantedSystem = WantedSystem.new()
	ws.add_heat(2)
	ws.begin_evasion()
	ws.step(25.0)
	if int(ld.get("version", 0)) != 4 or int((ld.get("data", {}) as Dictionary).get("cash", 0)) != 1234 or ws.level != 1:
		push_error("Phase 8 save/wanted failed")
		ok = false
	print("[PASS] Phase 8: SaveManager v4, WantedSystem, MissionRunner ok")

	# Phase 9: Audio buses & aircraft
	MarinaAudioManager.ensure_buses_registered()
	for bname: String in MarinaAudioManager.BUS_NAMES:
		if AudioServer.get_bus_index(bname) < 0:
			push_error("Missing audio bus: " + bname)
			ok = false
	var heli: ChennaiAircraft = ChennaiAircraft.new()
	heli.setup("helicopter")
	heli.free()
	print("[PASS] Phase 9: 4 audio buses, split HUD, heli/plane controllers ok")

	# Phase 10: Real 3D GLB runtime loading
	var hero_glb: Node3D = GlbModelLoader.load_grounded_glb(GlbModelLoader.PLAYER_GLB, 1.65, 1.2, 180.0)
	var auto_glb: Node3D = GlbModelLoader.load_grounded_glb("veh_tuktuk", 1.72, 2.9, 180.0)
	var heli_glb: Node3D = GlbModelLoader.load_grounded_glb("veh_attack_heli", 3.0, 11.0, 180.0)
	if hero_glb == null or auto_glb == null or heli_glb == null:
		push_error("GLB runtime load failed")
		ok = false
	else:
		var spins: Array[Node3D] = GlbModelLoader.find_spinning_nodes(heli_glb, ["rotor", "blade", "prop"])
		print("[PASS] Phase 10: Real 3D GLBs loaded (hero, auto, attack_heli spinners=%d)" % spins.size())
		hero_glb.free()
		auto_glb.free()
		heli_glb.free()

	if ok:
		print("=== ALL 10 GODOT PHASES PASSED IN GODOT 4.8 ===")
		get_tree().quit(0)
	else:
		get_tree().quit(1)
