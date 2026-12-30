class_name TNagarMeshBuilder
extends RefCounted

## Builds gl_compatibility-friendly T. Nagar 3D geometry strictly in **1 Godot unit = 1 metre**,
## rebased around T. Nagar's center (`13.0418°N, 80.2341°E`) to prevent floating-point jitter.


static func road_y_for_class(road_class: String) -> float:
	match road_class:
		"arterial":
			return TNagarConstants.Y_ARTERIAL_ROAD
		"collector":
			return TNagarConstants.Y_COLLECTOR_ROAD
		"pedestrian":
			return TNagarConstants.Y_PEDESTRIAN
		_:
			return TNagarConstants.Y_LOCAL_ROAD


static func filter_slice(
	world: ChennaiWorldData,
	origin_m: Vector2,
	radius_m: float = TNagarConstants.SLICE_RADIUS_M
) -> Dictionary:
	var r2: float = radius_m * radius_m
	var slice_roads: Array[Dictionary] = []
	for rd: Dictionary in world.roads:
		var pts: PackedVector2Array = rd["points"]
		if pts.size() < 2:
			continue
		var mid: Vector2 = pts[pts.size() / 2] - origin_m
		if mid.length_squared() <= r2 or (pts[0] - origin_m).length_squared() <= r2:
			slice_roads.append(rd)

	var slice_buildings: Array[Dictionary] = []
	for bld: Dictionary in world.buildings:
		var c: Vector2 = bld["centroid"] - origin_m
		if c.length_squared() <= r2:
			slice_buildings.append(bld)

	return {"roads": slice_roads, "buildings": slice_buildings}


static func build_roads_mesh(roads: Array[Dictionary], origin_m: Vector2) -> ArrayMesh:
	var st: SurfaceTool = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	for rd: Dictionary in roads:
		var pts: PackedVector2Array = rd["points"]
		if pts.size() < 2:
			continue
		var half_w: float = maxf(1.5, float(rd.get("width_meters", 8.0)) * 0.5)
		var y: float = road_y_for_class(str(rd.get("road_class", "local")))
		var shade: float = 0.16 if str(rd.get("road_class", "")) == "arterial" else 0.13
		st.set_color(Color(shade, shade * 1.08, shade * 1.24))
		for i: int in range(pts.size() - 1):
			var p0: Vector2 = pts[i] - origin_m
			var p1: Vector2 = pts[i + 1] - origin_m
			var seg: Vector2 = p1 - p0
			var len_m: float = seg.length()
			if len_m < 0.2:
				continue
			var n: Vector2 = Vector2(-seg.y, seg.x) / len_m * half_w
			var a: Vector3 = Vector3(p0.x - n.x, y, p0.y - n.y)
			var b: Vector3 = Vector3(p0.x + n.x, y, p0.y + n.y)
			var c: Vector3 = Vector3(p1.x + n.x, y, p1.y + n.y)
			var d: Vector3 = Vector3(p1.x - n.x, y, p1.y - n.y)
			st.set_normal(Vector3.UP)
			st.add_vertex(a)
			st.add_vertex(b)
			st.add_vertex(c)
			st.set_normal(Vector3.UP)
			st.add_vertex(a)
			st.add_vertex(c)
			st.add_vertex(d)
	return st.commit()


static func build_buildings_and_collisions(
	buildings: Array[Dictionary],
	origin_m: Vector2,
	collision_parent: Node3D
) -> ArrayMesh:
	var st: SurfaceTool = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var wall_tints: Array[Color] = [
		Color(0.30, 0.34, 0.39),
		Color(0.36, 0.33, 0.29),
		Color(0.26, 0.32, 0.37),
		Color(0.38, 0.30, 0.27),
	]
	var roof_col: Color = Color(0.18, 0.21, 0.25)

	for idx: int in range(buildings.size()):
		var bld: Dictionary = buildings[idx]
		var pts: PackedVector2Array = bld["points"]
		if pts.size() < 3:
			continue
		var raw_h: float = float(bld.get("height_meters", TNagarConstants.DEFAULT_BUILDING_HEIGHT_M))
		if raw_h <= 0.1:
			raw_h = maxf(TNagarConstants.MIN_BUILDING_HEIGHT_M, float(bld.get("levels", 2)) * 3.0)
		var h_m: float = clampf(raw_h, TNagarConstants.MIN_BUILDING_HEIGHT_M, TNagarConstants.MAX_BUILDING_HEIGHT_1987_M)
		var wall_col: Color = wall_tints[idx % wall_tints.size()]

		var min_p: Vector2 = pts[0] - origin_m
		var max_p: Vector2 = min_p
		var n_pts: int = pts.size()
		for i: int in range(n_pts):
			var p0: Vector2 = pts[i] - origin_m
			var p1: Vector2 = pts[(i + 1) % n_pts] - origin_m
			min_p.x = minf(min_p.x, p0.x)
			min_p.y = minf(min_p.y, p0.y)
			max_p.x = maxf(max_p.x, p0.x)
			max_p.y = maxf(max_p.y, p0.y)
			var edge: Vector2 = p1 - p0
			if edge.length_squared() < 0.04:
				continue
			var nrm: Vector3 = Vector3(-edge.y, 0.0, edge.x).normalized()
			var b0: Vector3 = Vector3(p0.x, 0.0, p0.y)
			var b1: Vector3 = Vector3(p1.x, 0.0, p1.y)
			var t0: Vector3 = Vector3(p0.x, h_m, p0.y)
			var t1: Vector3 = Vector3(p1.x, h_m, p1.y)
			st.set_color(wall_col)
			st.set_normal(nrm)
			st.add_vertex(b0)
			st.add_vertex(b1)
			st.add_vertex(t1)
			st.set_normal(nrm)
			st.add_vertex(b0)
			st.add_vertex(t1)
			st.add_vertex(t0)

		# Flat roof cap using simple fan around AABB centroid for reliable GLES3 rendering
		var cx: float = (min_p.x + max_p.x) * 0.5
		var cz: float = (min_p.y + max_p.y) * 0.5
		var center_v: Vector3 = Vector3(cx, h_m, cz)
		st.set_color(roof_col)
		for i: int in range(n_pts):
			var rp0: Vector2 = pts[i] - origin_m
			var rp1: Vector2 = pts[(i + 1) % n_pts] - origin_m
			st.set_normal(Vector3.UP)
			st.add_vertex(center_v)
			st.add_vertex(Vector3(rp0.x, h_m, rp0.y))
			st.add_vertex(Vector3(rp1.x, h_m, rp1.y))

		if collision_parent != null:
			var w: float = maxf(1.0, max_p.x - min_p.x)
			var d: float = maxf(1.0, max_p.y - min_p.y)
			var body: StaticBody3D = StaticBody3D.new()
			var shape_node: CollisionShape3D = CollisionShape3D.new()
			var box: BoxShape3D = BoxShape3D.new()
			box.size = Vector3(w, h_m, d)
			shape_node.shape = box
			body.position = Vector3(cx, h_m * 0.5, cz)
			body.add_child(shape_node)
			collision_parent.add_child(body)

	return st.commit()


static func build_lamp_multimesh(roads: Array[Dictionary], origin_m: Vector2) -> MultiMeshInstance3D:
	var positions: Array[Vector3] = []
	for rd: Dictionary in roads:
		var cls: String = str(rd.get("road_class", ""))
		if cls != "arterial" and cls != "collector":
			continue
		var pts: PackedVector2Array = rd["points"]
		if pts.size() < 2:
			continue
		var half_w: float = maxf(3.0, float(rd.get("width_meters", 12.0)) * 0.5)
		var p0: Vector2 = pts[0] - origin_m
		var p1: Vector2 = pts[1] - origin_m
		var seg: Vector2 = p1 - p0
		var seg_l: float = seg.length()
		if seg_l < 1.0:
			continue
		var n: Vector2 = Vector2(-seg.y, seg.x) / seg_l * (half_w + 1.0)
		positions.append(Vector3(p0.x + n.x, 3.6, p0.y + n.y))
		if positions.size() >= 180:
			break

	var mmi: MultiMeshInstance3D = MultiMeshInstance3D.new()
	var mm: MultiMesh = MultiMesh.new()
	mm.transform_format = MultiMesh.TRANSFORM_3D
	var pole: CylinderMesh = CylinderMesh.new()
	pole.top_radius = 0.08
	pole.bottom_radius = 0.13
	pole.height = 7.2
	mm.mesh = pole
	mm.instance_count = positions.size()
	for i: int in range(positions.size()):
		mm.set_instance_transform(i, Transform3D(Basis.IDENTITY, positions[i]))
	mmi.multimesh = mm
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = Color(0.28, 0.33, 0.39)
	mat.roughness = 0.55
	mat.metallic = 0.65
	mmi.material_override = mat
	return mmi


static func find_nearest_road_spawn(
	roads: Array[Dictionary],
	buildings: Array[Dictionary],
	origin_m: Vector2
) -> Dictionary:
	var best_pos: Vector3 = Vector3(0.0, 0.25, 0.0)
	var best_name: String = "Usman Road"
	var best_d2: float = INF
	for rd: Dictionary in roads:
		if str(rd.get("road_class", "")) != "arterial" and str(rd.get("road_class", "")) != "collector":
			continue
		var pts: PackedVector2Array = rd["points"]
		for pt: Vector2 in pts:
			var lp: Vector2 = pt - origin_m
			var d2: float = lp.length_squared()
			if d2 < best_d2 and not _point_inside_any_building(lp, buildings, origin_m):
				best_d2 = d2
				best_pos = Vector3(lp.x, road_y_for_class(str(rd.get("road_class", "arterial"))) + 0.15, lp.y)
				best_name = str(rd.get("name", "Usman Road"))
	return {"pos": best_pos, "street": best_name}


static func _point_inside_any_building(lp: Vector2, buildings: Array[Dictionary], origin_m: Vector2) -> bool:
	for bld: Dictionary in buildings:
		var c: Vector2 = bld["centroid"] - origin_m
		if lp.distance_squared_to(c) < 12.0:
			return true
	return false
