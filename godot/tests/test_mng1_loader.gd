extends SceneTree

## Headless Phase 3 verification test for the MNG1 binary geodata loader.
## Run with: godot --headless --path godot -s res://tests/test_mng1_loader.gd


func _init() -> void:
	var world: ChennaiWorldData = ChennaiWorldData.load_all("", true)
	var st: Dictionary = world.stats()
	print("[Phase 3] Loaded stats: ", st)

	var ok: bool = true
	if int(st["roads"]) < 20000:
		push_error("Expected >= 20000 roads, got %d" % int(st["roads"]))
		ok = false
	if int(st["buildings"]) < 30000:
		push_error("Expected >= 30000 buildings, got %d" % int(st["buildings"]))
		ok = false
	if int(st["water"]) <= 0:
		push_error("Expected water features > 0")
		ok = false
	if int(st["rail_tracks"]) <= 0:
		push_error("Expected rail tracks > 0")
		ok = false
	if int(st["metro_lines"]) != 5:
		push_error("Expected 5 metro lines, got %d" % int(st["metro_lines"]))
		ok = false
	if int(st["slums"]) != 6:
		push_error("Expected 6 slum polygons, got %d" % int(st["slums"]))
		ok = false
	if int(st["gcc_zones"]) != 15:
		push_error("Expected 15 GCC zones, got %d" % int(st["gcc_zones"]))
		ok = false

	# Verify equirectangular projection round-trip at T. Nagar
	var tnagar_m: Vector2 = world.lat_lon_to_meters(13.0418, 80.2341)
	var ll: Vector2 = world.meters_to_lat_lon(tnagar_m.x, tnagar_m.y)
	if absf(ll.x - 13.0418) > 0.0001 or absf(ll.y - 80.2341) > 0.0001:
		push_error("Projection round-trip drifted: " + str(ll))
		ok = false

	# Confirm MNG1 parser rejects bad magic cleanly
	var bad: PackedByteArray = PackedByteArray([0, 1, 2, 3, 1, 0, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 123, 125])
	if not Mng1Loader.parse_bytes(bad).is_empty():
		push_error("Expected bad magic buffer to fail parsing")
		ok = false

	if ok:
		print("[PASS] test_mng1_loader: all 8 MNG1 layers, 15 GCC zones, projection round-trip ok")
		quit(0)
	else:
		quit(1)
