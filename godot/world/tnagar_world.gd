class_name TNagarWorld
extends Node3D

## Phase 4 Playable T. Nagar 3D Slice (Compatibility renderer, 1 Godot unit = 1 metre).
## Loads real MNG1 Greater Chennai geodata via `ChennaiWorldData`, rebases around T. Nagar
## (`13.0418°N, 80.2341°E`), spawns a `1.65 m` `CharacterBody3D` on a clear arterial road,
## and connects live `HudState`, `MarinaHud`, `HudDebugPanel` (F1), and `MenuRouter` (F2/Esc/Tab).

var _hotspots_local: Array[Dictionary] = []
var _menu_router: MenuRouter


func _ready() -> void:
	_setup_night_environment()

	var world_data: ChennaiWorldData = ChennaiWorldData.load_all("", true)
	var origin_m: Vector2 = world_data.lat_lon_to_meters(TNagarConstants.CENTER_LAT, TNagarConstants.CENTER_LON)
	var slice: Dictionary = TNagarMeshBuilder.filter_slice(world_data, origin_m, TNagarConstants.SLICE_RADIUS_M)
	var roads: Array[Dictionary] = slice["roads"]
	var buildings: Array[Dictionary] = slice["buildings"]

	if roads.is_empty():
		var fb: Dictionary = _build_offline_blockout()
		roads = fb["roads"]
		buildings = fb["buildings"]
		origin_m = Vector2.ZERO

	_build_ground_slab()

	var roads_mi: MeshInstance3D = MeshInstance3D.new()
	roads_mi.name = "TNagarRoads"
	roads_mi.mesh = TNagarMeshBuilder.build_roads_mesh(roads, origin_m)
	var road_mat: StandardMaterial3D = StandardMaterial3D.new()
	road_mat.vertex_color_use_as_albedo = true
	road_mat.roughness = 0.88
	roads_mi.material_override = road_mat
	add_child(roads_mi)

	var col_root: Node3D = Node3D.new()
	col_root.name = "BuildingCollisions"
	add_child(col_root)

	var bld_mi: MeshInstance3D = MeshInstance3D.new()
	bld_mi.name = "TNagarBuildings"
	bld_mi.mesh = TNagarMeshBuilder.build_buildings_and_collisions(buildings, origin_m, col_root)
	var bld_mat: StandardMaterial3D = StandardMaterial3D.new()
	bld_mat.vertex_color_use_as_albedo = true
	bld_mat.roughness = 0.82
	bld_mi.material_override = bld_mat
	add_child(bld_mi)

	add_child(TNagarMeshBuilder.build_lamp_multimesh(roads, origin_m))
	_build_hotspots(world_data, origin_m)

	var spawn: Dictionary = TNagarMeshBuilder.find_nearest_road_spawn(roads, buildings, origin_m)
	var drivables: Array[TNagarVehicle] = _spawn_parked_vehicles(spawn["pos"])
	var traffic: TNagarTraffic = TNagarTraffic.new()
	traffic.name = "TNagarTraffic"
	traffic.build_from_roads(roads, origin_m, 24)
	add_child(traffic)

	var player: TNagarPlayer = TNagarPlayer.new()
	player.name = "Player"
	player.position = spawn["pos"]
	player.configure(_hotspots_local, str(spawn["street"]), drivables)
	add_child(player)

	_mount_ui(str(spawn["street"]), roads.size(), buildings.size())


func _spawn_parked_vehicles(base_pos: Vector3) -> Array[TNagarVehicle]:
	var out: Array[TNagarVehicle] = []
	var lineup: Array[Array] = [
		["auto_rickshaw", Vector3(-3.2, 0.0, -5.5)],
		["sedan", Vector3(3.4, 0.0, -9.5)],
		["motorcycle", Vector3(-2.6, 0.0, 5.2)],
	]
	for item: Array in lineup:
		var veh: TNagarVehicle = TNagarVehicle.new()
		veh.setup(str(item[0]))
		veh.position = base_pos + (item[1] as Vector3)
		add_child(veh)
		out.append(veh)
	return out


func _setup_night_environment() -> void:
	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_COLOR
	env.background_color = MarinaThemeLoader.COLOR_NIGHT
	env.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
	env.ambient_light_color = MarinaThemeLoader.COLOR_SEA_BLUE
	env.ambient_light_energy = 0.55
	env.fog_enabled = true
	env.fog_light_color = MarinaThemeLoader.COLOR_NIGHT
	env.fog_density = 0.0022
	var we: WorldEnvironment = WorldEnvironment.new()
	we.environment = env
	add_child(we)

	var moon: DirectionalLight3D = DirectionalLight3D.new()
	moon.rotation_degrees = Vector3(-42.0, 35.0, 0.0)
	moon.light_color = MarinaThemeLoader.COLOR_TEXT_MAIN
	moon.light_energy = 0.85
	moon.shadow_enabled = false
	add_child(moon)


func _build_ground_slab() -> void:
	var body: StaticBody3D = StaticBody3D.new()
	body.name = "Ground"
	var col: CollisionShape3D = CollisionShape3D.new()
	var box: BoxShape3D = BoxShape3D.new()
	var sz: float = TNagarConstants.GROUND_SIZE_M
	box.size = Vector3(sz, 1.0, sz)
	col.shape = box
	col.position.y = -0.5
	body.add_child(col)

	var mi: MeshInstance3D = MeshInstance3D.new()
	var pm: PlaneMesh = PlaneMesh.new()
	pm.size = Vector2(sz, sz)
	mi.mesh = pm
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = Color(0.08, 0.11, 0.15)
	mat.roughness = 0.94
	mi.material_override = mat
	body.add_child(mi)
	add_child(body)


func _build_hotspots(world_data: ChennaiWorldData, origin_m: Vector2) -> void:
	var root: Node3D = Node3D.new()
	root.name = "TNagarHotspots"
	add_child(root)

	var ring_mesh: TorusMesh = TorusMesh.new()
	ring_mesh.inner_radius = 1.6
	ring_mesh.outer_radius = 1.95
	ring_mesh.rings = 24
	ring_mesh.ring_segments = 8

	for spec: Dictionary in TNagarConstants.HOTSPOTS:
		var wm: Vector2 = world_data.lat_lon_to_meters(float(spec["lat"]), float(spec["lon"]))
		var local: Vector2 = wm - origin_m
		var pos: Vector3 = Vector3(local.x, TNagarConstants.Y_RING_MARKER, local.y)
		var rec: Dictionary = spec.duplicate()
		rec["pos"] = pos
		_hotspots_local.append(rec)

		var ring: MeshInstance3D = MeshInstance3D.new()
		ring.mesh = ring_mesh
		ring.position = pos
		var mat: StandardMaterial3D = StandardMaterial3D.new()
		var kind: String = str(spec["kind"])
		mat.albedo_color = MarinaThemeLoader.COLOR_SAND_AMBER if kind == "safehouse" or kind == "mission_start" else MarinaThemeLoader.COLOR_SEA_BLUE
		mat.emission_enabled = true
		mat.emission = mat.albedo_color
		mat.emission_energy_multiplier = 0.65
		ring.material_override = mat
		root.add_child(ring)


func _mount_ui(street_name: String, road_count: int, bld_count: int) -> void:
	var layer: CanvasLayer = CanvasLayer.new()
	layer.name = "UiLayer"
	add_child(layer)

	var hud: MarinaHud = MarinaHud.new()
	layer.add_child(hud)
	layer.add_child(HudDebugPanel.new())

	_menu_router = MenuRouter.new()
	layer.add_child(_menu_router)

	HudState.current.district_label = "%s · %s" % [TNagarConstants.DISTRICT_EN, street_name]
	HudState.current.objective_text = "%s (%d roads, %d buildings @ 1u = 1m)" % [TNagarConstants.GCC_ZONE_LABEL, road_count, bld_count]
	HudState.mark_dirty()
	_menu_router.call_deferred("open_menu", "banner")


func _build_offline_blockout() -> Dictionary:
	var pts: PackedVector2Array = PackedVector2Array([Vector2(-180.0, 0.0), Vector2(180.0, 0.0)])
	var bpts: PackedVector2Array = PackedVector2Array([
		Vector2(18.0, 14.0), Vector2(46.0, 14.0), Vector2(46.0, 34.0), Vector2(18.0, 34.0),
	])
	return {
		"roads": [{"points": pts, "road_class": "arterial", "width_meters": 18.0, "name": "Usman Road"}],
		"buildings": [{"points": bpts, "centroid": Vector2(32.0, 24.0), "height_meters": 12.0, "levels": 4}],
	}
