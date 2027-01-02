class_name ChennaiGeoJsonBuilder
extends Node3D

## Builds real Chennai geometry strictly from `data/chennai_slice.geojson`
## in `200m x 200m` chunks around `(originLon, originLat)` with branching glTF trees.

var proj: ChennaiGeoJsonProj = ChennaiGeoJsonProj.new()
var road_segments_built: int = 0
var buildings_valid: int = 0
var buildings_skipped: int = 0
var chunk_count: int = 0
var tree_count: int = 0
var lamp_count: int = 0
var spawn_pos: Vector3 = Vector3(0.0, 0.25, 0.0)
var spawn_street: String = "Kamarajar Salai"
var _roads_list: Array[Dictionary] = []

func build_from_geojson(geojson_path: String = "") -> Dictionary:
	var path: String = ChennaiGeoJsonProj.resolve_geojson_path(geojson_path)
	if path.is_empty():
		push_error("ChennaiGeoJsonBuilder: data/chennai_slice.geojson not found")
		return {}
	var fc: Dictionary = ChennaiGeoJsonProj.load_feature_collection(path)
	var meta_props: Dictionary = fc.get("properties", {})
	proj.set_origin(float(meta_props.get("originLon", 80.2810)), float(meta_props.get("originLat", 13.0465)))
	var features: Array = fc.get("features", [])
	var road_buckets: Dictionary = {}
	var bld_buckets: Dictionary = {}
	var beach_ring: PackedVector2Array = PackedVector2Array()
	var major_pts: Array[Vector2] = []
	for fv: Variant in features:
		if typeof(fv) != TYPE_DICTIONARY: continue
		var feat: Dictionary = fv as Dictionary
		var props: Dictionary = feat.get("properties", {})
		var geom: Dictionary = feat.get("geometry", {})
		var gtype: String = str(geom.get("type", ""))
		var fid: String = str(feat.get("id", ""))
		if props.has("highway") and gtype == "LineString":
			var rcls: String = ChennaiGeoJsonProj.road_class_for_tag(str(props["highway"]))
			var pts: PackedVector2Array = PackedVector2Array()
			for c: Variant in (geom.get("coordinates", []) as Array):
				var arr: Array = c as Array
				var p: Vector2 = proj.project(float(arr[0]), float(arr[1]))
				pts.append(p)
				if rcls == "primary" or rcls == "secondary": major_pts.append(p)
			if pts.size() >= 2:
				var ck: Vector2i = ChennaiGeoJsonProj.chunk_key(pts[pts.size() / 2])
				if not road_buckets.has(ck): road_buckets[ck] = []
				var rname: String = str(props.get("name", rcls))
				(road_buckets[ck] as Array).append({"pts": pts, "cls": rcls, "name": rname})
				_roads_list.append({"points": pts, "road_class": rcls, "width_meters": float(ChennaiGeoJsonRoads.width_spec(rcls)["road_w"]), "name": rname})
		elif props.has("natural") and str(props["natural"]) == "beach" and gtype == "Polygon":
			var rings: Array = geom.get("coordinates", [])
			if not rings.is_empty(): beach_ring = ChennaiGeoJsonProj.strip_closed_ring(rings[0] as Array, proj)
		elif props.has("building") and (gtype == "Polygon" or gtype == "MultiPolygon"):
			var polys: Array = [geom["coordinates"]] if gtype == "Polygon" else (geom.get("coordinates", []) as Array)
			for pv: Variant in polys:
				var rings_raw: Array = pv as Array
				if rings_raw.is_empty(): continue
				var outer: PackedVector2Array = ChennaiGeoJsonProj.strip_closed_ring(rings_raw[0] as Array, proj)
				var holes: Array[PackedVector2Array] = []
				for hi: int in range(1, rings_raw.size()): holes.append(ChennaiGeoJsonProj.strip_closed_ring(rings_raw[hi] as Array, proj))
				if outer.size() < 3:
					buildings_skipped += 1
					continue
				var c: Vector2 = Vector2.ZERO
				for pt: Vector2 in outer: c += pt
				c /= float(outer.size())
				var ck: Vector2i = ChennaiGeoJsonProj.chunk_key(c)
				if not bld_buckets.has(ck): bld_buckets[ck] = []
				(bld_buckets[ck] as Array).append({"outer": outer, "holes": holes, "props": props, "id": fid, "centroid": c})

	var mat_asphalt: StandardMaterial3D = ChennaiGeoJsonRoads.create_asphalt_material()
	var mat_concrete: StandardMaterial3D = StandardMaterial3D.new()
	mat_concrete.vertex_color_use_as_albedo = true
	mat_concrete.roughness = 0.90
	var mat_marks: StandardMaterial3D = StandardMaterial3D.new()
	mat_marks.vertex_color_use_as_albedo = true
	mat_marks.roughness = 0.65
	var bld_mats: Dictionary = ChennaiGeoJsonBuildings.create_upper_materials()

	var all_keys: Dictionary = {}
	for k: Variant in road_buckets.keys():
		all_keys[k] = true
	for k: Variant in bld_buckets.keys():
		all_keys[k] = true

	var lamps: Array[Vector3] = []
	var neem_pts: Array[Vector3] = []
	var palm_pts: Array[Vector3] = []

	for ck_v: Variant in all_keys.keys():
		var ck: Vector2i = ck_v as Vector2i
		var chunk_root: Node3D = Node3D.new()
		chunk_root.name = "Chunk200_%d_%d" % [ck.x, ck.y]
		add_child(chunk_root)
		chunk_count += 1

		if road_buckets.has(ck):
			var st_a: SurfaceTool = SurfaceTool.new()
			var st_c: SurfaceTool = SurfaceTool.new()
			var st_m: SurfaceTool = SurfaceTool.new()
			st_a.begin(Mesh.PRIMITIVE_TRIANGLES)
			st_c.begin(Mesh.PRIMITIVE_TRIANGLES)
			st_m.begin(Mesh.PRIMITIVE_TRIANGLES)
			for rv: Variant in road_buckets[ck]:
				var rd: Dictionary = rv as Dictionary
				road_segments_built += ChennaiGeoJsonRoads.append_road_geometry(st_a, st_c, st_m, rd["pts"], str(rd["cls"]), lamps, neem_pts)
			_commit_mesh(chunk_root, "Asphalt", st_a, mat_asphalt)
			_commit_mesh(chunk_root, "SidewalksMedians", st_c, mat_concrete)
			_commit_mesh(chunk_root, "Markings", st_m, mat_marks)

		if bld_buckets.has(ck):
			var st_gf: SurfaceTool = SurfaceTool.new()
			var st_up: SurfaceTool = SurfaceTool.new()
			var st_rf: SurfaceTool = SurfaceTool.new()
			st_gf.begin(Mesh.PRIMITIVE_TRIANGLES)
			st_up.begin(Mesh.PRIMITIVE_TRIANGLES)
			st_rf.begin(Mesh.PRIMITIVE_TRIANGLES)
			var col_root: Node3D = Node3D.new()
			col_root.name = "BuildingCollisions"
			chunk_root.add_child(col_root)
			for bv: Variant in bld_buckets[ck]:
				var bd: Dictionary = bv as Dictionary
				var near_m: bool = _is_near_major(bd["centroid"], major_pts)
				if ChennaiGeoJsonBuildings.append_building(st_gf, st_up, st_rf, bd["outer"], bd["holes"], bd["props"], str(bd["id"]), near_m, col_root):
					buildings_valid += 1
				else:
					buildings_skipped += 1
			_commit_mesh(chunk_root, "BldGround", st_gf, bld_mats["ground"])
			_commit_mesh(chunk_root, "BldUpper", st_up, bld_mats["upper"])
			_commit_mesh(chunk_root, "BldRoof", st_rf, bld_mats["roof"])

	if beach_ring.size() >= 4:
		add_child(ChennaiGeoJsonRoads.build_beach_and_palms(beach_ring, palm_pts))

	_spawn_streetlamps(lamps)
	_spawn_gltf_trees("coconut_palm", palm_pts)
	_spawn_gltf_trees("neem_tree", neem_pts)
	_pick_spawn()

	var stats: Dictionary = {
		"origin_lon": proj.origin_lon,
		"origin_lat": proj.origin_lat,
		"road_segments": road_segments_built,
		"buildings_valid": buildings_valid,
		"buildings_skipped": buildings_skipped,
		"chunks_200m": chunk_count,
		"trees": tree_count,
		"streetlamps": lamp_count,
	}
	print("[ChennaiGeoJsonBuilder] origin=(%.5f, %.5f) roads=%d blds_valid=%d blds_skipped=%d chunks=%d trees=%d lamps=%d" % [
		proj.origin_lon, proj.origin_lat, road_segments_built, buildings_valid, buildings_skipped, chunk_count, tree_count, lamp_count,
	])
	return stats


func get_roads() -> Array[Dictionary]:
	return _roads_list


func _is_near_major(p: Vector2, major_pts: Array[Vector2]) -> bool:
	for mp: Vector2 in major_pts:
		if p.distance_squared_to(mp) <= 625.0: # 25 m
			return true
	return false


func _commit_mesh(parent: Node3D, n: String, st: SurfaceTool, mat: Material) -> void:
	var mesh: ArrayMesh = st.commit()
	if mesh == null or mesh.get_surface_count() == 0:
		return
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = n
	mi.mesh = mesh
	mi.material_override = mat
	parent.add_child(mi)


func _spawn_streetlamps(positions: Array[Vector3]) -> void:
	lamp_count = positions.size()
	if lamp_count == 0:
		return
	var mmi: MultiMeshInstance3D = MultiMeshInstance3D.new()
	mmi.name = "SodiumStreetlamps"
	var mm: MultiMesh = MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	var pole: CylinderMesh = CylinderMesh.new()
	pole.top_radius = 0.08
	pole.bottom_radius = 0.13
	pole.height = 7.4
	mm.mesh = pole
	mm.instance_count = lamp_count
	for i: int in range(lamp_count):
		mm.set_instance_transform(i, Transform3D(Basis.IDENTITY, positions[i] + Vector3(0.0, 3.7, 0.0)))
	mmi.multimesh = mm
	var pmat: StandardMaterial3D = StandardMaterial3D.new()
	pmat.albedo_color = Color(0.28, 0.30, 0.34)
	pmat.roughness = 0.55
	pmat.metallic = 0.65
	mmi.material_override = pmat
	add_child(mmi)

	var b_mmi: MultiMeshInstance3D = MultiMeshInstance3D.new()
	b_mmi.name = "SodiumLampHeads"
	var bmm: MultiMesh = MultiMesh.new()
	bmm.transform_format = MultiMesh.TRANSFORM_3D
	var head: BoxMesh = BoxMesh.new()
	head.size = Vector3(0.55, 0.18, 0.34)
	bmm.mesh = head
	bmm.instance_count = lamp_count
	for i: int in range(lamp_count):
		bmm.set_instance_transform(i, Transform3D(Basis.IDENTITY, positions[i] + Vector3(0.0, 7.45, 0.0)))
	b_mmi.multimesh = bmm
	var hmat: StandardMaterial3D = StandardMaterial3D.new()
	hmat.albedo_color = Color(1.0, 0.80, 0.45)
	hmat.emission_enabled = true
	hmat.emission = Color(1.0, 0.72, 0.32)
	hmat.emission_energy_multiplier = 1.6
	b_mmi.material_override = hmat
	add_child(b_mmi)


func _spawn_gltf_trees(tree_name: String, pts: Array[Vector3]) -> void:
	var path: String = ProjectSettings.globalize_path("res://assets/models/%s.glb" % tree_name)
	if not FileAccess.file_exists(path) or pts.is_empty():
		return
	var doc: GLTFDocument = GLTFDocument.new()
	var state: GLTFState = GLTFState.new()
	if doc.append_from_file(path, state) != OK:
		return
	var scene: Node = doc.generate_scene(state)
	var placed: int = 0
	for i: int in range(mini(pts.size(), 220)):
		var inst: Node3D = scene.duplicate() as Node3D
		var seed_key: String = "%s_%d" % [tree_name, i]
		var yaw: float = ChennaiGeoJsonProj.det_float01(seed_key, 1) * TAU
		var sc: float = lerpf(0.85, 1.20, ChennaiGeoJsonProj.det_float01(seed_key, 2))
		inst.position = pts[i]
		inst.rotation.y = yaw
		inst.scale = Vector3.ONE * sc
		add_child(inst)
		placed += 1
	scene.free()
	tree_count += placed


func _pick_spawn() -> void:
	var best_d2: float = INF
	for rd: Dictionary in _roads_list:
		if str(rd["road_class"]) != "primary":
			continue
		for pt: Vector2 in (rd["points"] as PackedVector2Array):
			var d2: float = pt.length_squared()
			if d2 < best_d2:
				best_d2 = d2
				spawn_pos = Vector3(pt.x, ChennaiGeoJsonRoads.Y_ASPHALT + 0.2, pt.y)
				spawn_street = str(rd["name"])


static func configure_blue_hour_environment(parent: Node3D) -> void:
	var sky_mat: ProceduralSkyMaterial = ProceduralSkyMaterial.new()
	sky_mat.sky_top_color = Color(0.08, 0.16, 0.34)
	sky_mat.sky_horizon_color = Color(0.24, 0.36, 0.54)
	sky_mat.ground_horizon_color = Color(0.18, 0.26, 0.38)
	sky_mat.ground_bottom_color = Color(0.08, 0.12, 0.18)
	var sky: Sky = Sky.new()
	sky.sky_material = sky_mat
	var env: Environment = Environment.new()
	env.background_mode = Environment.BG_SKY
	env.sky = sky
	env.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	env.ambient_light_energy = 0.65
	env.fog_enabled = true
	env.fog_mode = Environment.FOG_MODE_DEPTH
	env.fog_light_color = Color(0.22, 0.32, 0.48)
	env.fog_depth_begin = 180.0
	env.fog_depth_end = 420.0
	var we: WorldEnvironment = WorldEnvironment.new()
	we.environment = env
	parent.add_child(we)

	var moon: DirectionalLight3D = DirectionalLight3D.new()
	moon.rotation_degrees = Vector3(-38.0, 42.0, 0.0)
	moon.light_color = Color(0.95, 0.88, 0.78)
	moon.light_energy = 0.90
	moon.shadow_enabled = false
	parent.add_child(moon)
