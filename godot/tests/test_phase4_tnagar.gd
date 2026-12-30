extends SceneTree

## Headless Phase 4 verification test for the T. Nagar 3D slice (`1 Godot unit = 1 metre`).
## Run with: godot --headless --path godot -s res://tests/test_phase4_tnagar.gd


func _init() -> void:
	var ok: bool = true

	# 1. Constants & hotspot contract
	if TNagarConstants.HOTSPOTS.size() != 7:
		push_error("Expected 7 T. Nagar pilot hotspots, got %d" % TNagarConstants.HOTSPOTS.size())
		ok = false
	if absf(TNagarConstants.HUMAN_HEIGHT_M - 1.65) > 0.001:
		push_error("Expected 1.65 m player stature")
		ok = false

	# 2. All Phase 4 scripts load cleanly
	for p: String in [
		"res://world/tnagar_constants.gd",
		"res://world/tnagar_mesh_builder.gd",
		"res://world/tnagar_player.gd",
		"res://world/tnagar_world.gd",
	]:
		if load(p) == null:
			push_error("Failed to load script: " + p)
			ok = false

	# 3. Slice real Chennai geodata around T. Nagar (450 m radius)
	var world: ChennaiWorldData = ChennaiWorldData.load_all("", true)
	var origin_m: Vector2 = world.lat_lon_to_meters(TNagarConstants.CENTER_LAT, TNagarConstants.CENTER_LON)
	var slice: Dictionary = TNagarMeshBuilder.filter_slice(world, origin_m, TNagarConstants.SLICE_RADIUS_M)
	var roads: Array[Dictionary] = slice["roads"]
	var buildings: Array[Dictionary] = slice["buildings"]
	print("[Phase 4] T. Nagar 450 m slice: roads=%d buildings=%d" % [roads.size(), buildings.size()])
	if roads.size() < 20 or buildings.size() < 20:
		push_error("T. Nagar slice unexpectedly sparse: roads=%d buildings=%d" % [roads.size(), buildings.size()])
		ok = false

	# 4. Mesh builder produces non-empty metre-scale geometry + valid spawn
	var road_mesh: ArrayMesh = TNagarMeshBuilder.build_roads_mesh(roads, origin_m)
	var bld_mesh: ArrayMesh = TNagarMeshBuilder.build_buildings_and_collisions(buildings, origin_m, null)
	if road_mesh == null or road_mesh.get_surface_count() == 0:
		push_error("Road ArrayMesh is empty")
		ok = false
	if bld_mesh == null or bld_mesh.get_surface_count() == 0:
		push_error("Building ArrayMesh is empty")
		ok = false
	var spawn: Dictionary = TNagarMeshBuilder.find_nearest_road_spawn(roads, buildings, origin_m)
	var sp: Vector3 = spawn["pos"]
	if not sp.is_finite():
		push_error("Non-finite spawn position: " + str(sp))
		ok = false

	if ok:
		print("[PASS] test_phase4_tnagar: 7 hotspots, %d roads, %d buildings, spawn=%s" % [roads.size(), buildings.size(), str(spawn["street"])])
		quit(0)
	else:
		quit(1)
