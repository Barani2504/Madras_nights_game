extends SceneTree

## Headless Phase 5 verification test (vehicles, specs, LHT traffic, exit side).
## Run with: godot --headless --path godot -s res://tests/test_phase5_vehicles.gd


func _init() -> void:
	var ok: bool = true

	# 1. Canonical T. Nagar vehicle specs
	var ids: Array[String] = VehicleCatalog.all_ids()
	if ids.size() < 6:
		push_error("Expected >= 6 T. Nagar vehicle specs, got %d" % ids.size())
		ok = false
	var auto_spec: Dictionary = VehicleCatalog.get_spec("auto_rickshaw")
	if absf(float(auto_spec["length_m"]) - 2.63) > 0.01 or absf(float(auto_spec["width_m"]) - 1.30) > 0.01:
		push_error("Auto-rickshaw dimensions drifted from vehicleSpecs.ts")
		ok = false

	# 2. All Phase 5 scripts load cleanly
	for p: String in [
		"res://world/vehicle_catalog.gd",
		"res://world/tnagar_vehicle.gd",
		"res://world/tnagar_traffic.gd",
	]:
		if load(p) == null:
			push_error("Failed to load script: " + p)
			ok = false

	# 3. LHT offset points strictly LEFT of travel direction
	var off: Vector2 = TNagarTraffic.compute_lht_offset(Vector2(0.0, -1.0), 2.5)
	if off.x >= -2.4:
		push_error("Expected negative X (LEFT) when travelling north (-Z), got " + str(off))
		ok = false

	# 4. Safe LHT exit side moves strictly left (-X)
	var veh: TNagarVehicle = TNagarVehicle.new()
	veh.setup("auto_rickshaw")
	var exit_p: Vector3 = veh.get_exit_position_lht()
	if exit_p.x >= -1.0:
		push_error("Expected LHT exit on left (-X), got " + str(exit_p))
		ok = false
	veh.free()

	if ok:
		print("[PASS] test_phase5_vehicles: 6 specs, auto=2.63x1.30m, LHT offset & exit ok")
		quit(0)
	else:
		quit(1)
