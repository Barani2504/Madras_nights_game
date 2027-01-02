extends Node

## Verifies real OpenStreetMap GeoJSON city builder inside live Godot 4.8.
## Run: godot --headless --path godot res://tests/test_geojson_city.tscn


func _ready() -> void:
	var builder: ChennaiGeoJsonBuilder = ChennaiGeoJsonBuilder.new()
	add_child(builder)
	var stats: Dictionary = builder.build_from_geojson()
	var ok: bool = true
	if int(stats.get("road_segments", 0)) <= 100:
		push_error("Too few OSM road segments built: " + str(stats))
		ok = false
	if int(stats.get("buildings_valid", 0)) <= 500:
		push_error("Too few valid OSM buildings built: " + str(stats))
		ok = false
	if int(stats.get("chunks_200m", 0)) <= 10:
		push_error("Expected > 10 chunks (200m x 200m): " + str(stats))
		ok = false
	if int(stats.get("trees", 0)) <= 20:
		push_error("Expected branching glTF trees > 20: " + str(stats))
		ok = false
	if int(stats.get("streetlamps", 0)) <= 20:
		push_error("Expected sodium streetlamps > 20: " + str(stats))
		ok = false
	# Verify equirectangular projection direction (North = -Z, East = +X)
	var p_n: Vector2 = builder.proj.project(builder.proj.origin_lon, builder.proj.origin_lat + 0.01)
	var p_e: Vector2 = builder.proj.project(builder.proj.origin_lon + 0.01, builder.proj.origin_lat)
	if p_n.y >= 0.0 or p_e.x <= 0.0:
		push_error("Projection axes inverted: N=" + str(p_n) + " E=" + str(p_e))
		ok = false

	# Verify hole triangulation works cleanly
	var outer: PackedVector2Array = PackedVector2Array([Vector2(0, 0), Vector2(20, 0), Vector2(20, 20), Vector2(0, 20)])
	var hole: PackedVector2Array = PackedVector2Array([Vector2(6, 6), Vector2(14, 6), Vector2(14, 14), Vector2(6, 14)])
	var tri: Dictionary = ChennaiGeoJsonProj.bridge_holes_and_triangulate(outer, [hole])
	if (tri["indices"] as PackedInt32Array).size() < 9:
		push_error("Hole triangulation failed")
		ok = false

	print("[TEST GEOJSON] ", stats)
	get_tree().quit(0 if ok else 1)
