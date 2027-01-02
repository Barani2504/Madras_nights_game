class_name TNagarWorld
extends Node3D

## Phase 4 Playable T. Nagar 3D Slice (Compatibility renderer, 1 Godot unit = 1 metre).
## Loads real MNG1 Greater Chennai geodata via `ChennaiWorldData`, rebases around T. Nagar
## (`13.0418°N, 80.2341°E`), spawns a `1.65 m` `CharacterBody3D` on a clear arterial road,
## and connects live `HudState`, `MarinaHud`, `HudDebugPanel` (F1), and `MenuRouter` (F2/Esc/Tab).

var _hotspots_local: Array[Dictionary] = []
var _menu_router: MenuRouter
var _streamer: ChennaiChunkStreamer
var _player: TNagarPlayer
var _rail_metro: ChennaiRailMetroLayer
var _period: String = ChennaiPeriodRules.DEFAULT_PERIOD
var _wanted: WantedSystem = WantedSystem.new()
var _mission: MissionRunner = MissionRunner.new()
var _audio: MarinaAudioManager
var _active_aircraft: ChennaiAircraft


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

	_audio = MarinaAudioManager.new()
	_audio.name = "MarinaAudioManager"
	MarinaAudioManager.ensure_buses_registered()
	add_child(_audio)
	_build_ground_slab()

	_rail_metro = ChennaiRailMetroLayer.new()
	_rail_metro.name = "ChennaiRailMetroLayer"
	_rail_metro.build_layers(world_data, origin_m)
	_rail_metro.apply_period(_period)
	add_child(_rail_metro)

	_streamer = ChennaiChunkStreamer.new()
	_streamer.name = "ChennaiChunkStreamer"
	if world_data.roads.is_empty():
		var fb_world: ChennaiWorldData = ChennaiWorldData.new()
		fb_world.roads = roads
		fb_world.buildings = buildings
		_streamer.initialize(fb_world, origin_m)
	else:
		_streamer.initialize(world_data, origin_m)
	add_child(_streamer)

	_build_hotspots(world_data, origin_m)
	_setup_starter_mission()

	var spawn: Dictionary = TNagarMeshBuilder.find_nearest_road_spawn(roads, buildings, origin_m)
	_streamer.update_around(spawn["pos"])
	TNagarLandmarks.populate_around_spawn(self, spawn["pos"])
	var drivables: Array[TNagarVehicle] = _spawn_parked_vehicles(spawn["pos"])
	var traffic: TNagarTraffic = TNagarTraffic.new()
	traffic.name = "TNagarTraffic"
	traffic.build_from_roads(roads, origin_m, 24)
	add_child(traffic)

	_player = TNagarPlayer.new()
	_player.name = "Player"
	_player.position = spawn["pos"]
	_player.configure(_hotspots_local, str(spawn["street"]), drivables)
	add_child(_player)

	var peds: TNagarPedestrians = TNagarPedestrians.new()
	peds.name = "TNagarPedestrians"
	peds.build_from_roads(roads, origin_m, _player, 40)
	add_child(peds)

	_mount_ui(str(spawn["street"]), roads.size(), buildings.size())


func _process(delta: float) -> void:
	if _streamer != null and _player != null:
		_streamer.update_around(_player.global_position)
		_mission.update_player_pos(_player.global_position)
	_wanted.step(delta)


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var ke: InputEventKey = event as InputEventKey
		if ke.keycode == KEY_F3:
			_period = ChennaiPeriodRules.toggle_period(_period)
			if _rail_metro != null:
				_rail_metro.apply_period(_period)
			HudState.push_toast("Era switched: %s" % ("2026 Modern (Metro + MRTS)" if _period == "2026" else "1987 Classic Madras"))
			HudState.mark_dirty()
			get_viewport().set_input_as_handled()
		elif ke.keycode == KEY_F4:
			_mission.start_mission()
			get_viewport().set_input_as_handled()
		elif ke.keycode == KEY_F5:
			_quick_save()
			get_viewport().set_input_as_handled()
		elif ke.keycode == KEY_F9:
			_quick_load()
			get_viewport().set_input_as_handled()
		elif ke.keycode == KEY_F6:
			_summon_aircraft("helicopter")
			get_viewport().set_input_as_handled()
		elif ke.keycode == KEY_F7:
			_summon_aircraft("aeroplane")
			get_viewport().set_input_as_handled()


func _summon_aircraft(kind: String) -> void:
	if _active_aircraft != null:
		_active_aircraft.queue_free()
	var ac: ChennaiAircraft = ChennaiAircraft.new()
	ac.setup(kind)
	var base: Vector3 = _player.global_position if _player != null else Vector3.ZERO
	ac.position = base + Vector3(0.0, 2.0, -10.0)
	add_child(ac)
	ac.set_occupied(true)
	_active_aircraft = ac
	if _audio != null:
		_audio.play_toast_chime()
	HudState.push_toast("%s · Space climb / Shift descend" % ac.display_name())


func _setup_starter_mission() -> void:
	var steps: Array[Dictionary] = []
	for want_id: String in ["tnagar_enterable_bazaar", "tnagar_tea_stall", "tnagar_garage"]:
		for hs: Dictionary in _hotspots_local:
			if str(hs.get("id", "")) == want_id:
				steps.append({"label": str(hs["label"]), "pos": hs["pos"]})
	_mission.configure_steps(steps)


func _quick_save() -> void:
	var ok: bool = SaveManager.save_slot("autosave", {
		"district": TNagarConstants.DISTRICT_EN,
		"period": _period,
		"cash": HudState.current.cash,
		"health": HudState.current.health,
		"wanted_level": _wanted.level,
		"player_x": _player.global_position.x if _player != null else 0.0,
		"player_z": _player.global_position.z if _player != null else 0.0,
		"completed_missions": _mission.completed_ids,
	})
	HudState.push_toast("Autosaved!" if ok else "Save failed")


func _quick_load() -> void:
	var env: Dictionary = SaveManager.load_slot("autosave")
	if env.is_empty():
		HudState.push_toast("No autosave found")
		return
	var d: Dictionary = env.get("data", {})
	_period = str(d.get("period", _period))
	if _rail_metro != null:
		_rail_metro.apply_period(_period)
	HudState.current.cash = int(d.get("cash", HudState.current.cash))
	HudState.current.health = int(d.get("health", HudState.current.health))
	_wanted.level = int(d.get("wanted_level", 0))
	_wanted.sync_hud()
	if _player != null:
		_player.global_position = Vector3(float(d.get("player_x", 0.0)), 0.3, float(d.get("player_z", 0.0)))
	HudState.push_toast("Loaded autosave")


func _spawn_parked_vehicles(base_pos: Vector3) -> Array[TNagarVehicle]:
	var out: Array[TNagarVehicle] = []
	var lineup: Array[Array] = [
		["auto_rickshaw", Vector3(-3.2, 0.0, -5.5)],
		["sedan", Vector3(3.4, 0.0, -9.5)],
		["motorcycle", Vector3(-2.6, 0.0, 5.2)],
		["police_cruiser", Vector3(6.2, 0.0, -4.5)],
		["alfa_stradale", Vector3(-6.8, 0.0, -10.5)],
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
	moon.light_color = MarinaThemeLoader.COLOR_TEXT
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
		mat.albedo_color = MarinaThemeLoader.COLOR_AMBER if kind == "safehouse" or kind == "mission_start" else MarinaThemeLoader.COLOR_SEA_BLUE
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
