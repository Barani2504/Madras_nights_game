class_name ChennaiGeoJsonRoads
extends RefCounted

## Builds miter-clamped OSM road ribbons, raised sidewalks with beveled curbs,
## central medians (`primary`), dashed markings, sloped Marina Beach sand terrain,
## sodium streetlamp anchors (`28 m`), and neem/palm tree anchors.

const Y_GROUND: float = 0.00
const Y_ASPHALT: float = 0.03
const Y_MARKINGS: float = 0.045
const Y_SIDEWALK: float = 0.16
const Y_MEDIAN: float = 0.18
const MITER_CLAMP: float = 2.0


static func width_spec(road_cls: String) -> Dictionary:
	if road_cls == "primary":
		return {"road_w": 16.0, "sidewalk_w": 2.2, "median_w": 1.4}
	if road_cls == "secondary":
		return {"road_w": 11.0, "sidewalk_w": 2.2, "median_w": 0.0}
	return {"road_w": 7.0, "sidewalk_w": 1.5, "median_w": 0.0}


static func create_asphalt_material() -> StandardMaterial3D:
	var noise: FastNoiseLite = FastNoiseLite.new()
	noise.frequency = 0.08
	noise.fractal_octaves = 3
	var ntex: NoiseTexture2D = NoiseTexture2D.new()
	ntex.width = 128
	ntex.height = 128
	ntex.seamless = true
	ntex.noise = noise
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.albedo_color = Color(0.11, 0.12, 0.135)
	mat.roughness = 0.88
	mat.roughness_texture = ntex
	return mat


static func compute_miter_normals(pts: PackedVector2Array) -> PackedVector2Array:
	var n: int = pts.size()
	var out: PackedVector2Array = PackedVector2Array()
	out.resize(n)
	for i: int in range(n):
		var t_prev: Vector2 = (pts[i] - pts[i - 1]).normalized() if i > 0 else (pts[1] - pts[0]).normalized()
		var t_next: Vector2 = (pts[i + 1] - pts[i]).normalized() if i < n - 1 else t_prev
		var n0: Vector2 = Vector2(-t_prev.y, t_prev.x)
		var n1: Vector2 = Vector2(-t_next.y, t_next.x)
		var m: Vector2 = n0 + n1
		var ml: float = m.length()
		if ml < 0.001:
			out[i] = n0
		else:
			var m_dir: Vector2 = m / ml
			var denom: float = maxf(0.5, absf(m_dir.dot(n0)))
			var scale: float = clampf(1.0 / denom, 1.0, MITER_CLAMP)
			out[i] = m_dir * scale
	return out


static func append_ribbon(st: SurfaceTool, pts: PackedVector2Array, miters: PackedVector2Array, lat_center: float, half_w: float, y: float, col: Color) -> void:
	st.set_color(col)
	for i: int in range(pts.size() - 1):
		var l0: Vector2 = pts[i] + miters[i] * (lat_center - half_w)
		var r0: Vector2 = pts[i] + miters[i] * (lat_center + half_w)
		var l1: Vector2 = pts[i + 1] + miters[i + 1] * (lat_center - half_w)
		var r1: Vector2 = pts[i + 1] + miters[i + 1] * (lat_center + half_w)
		var a: Vector3 = Vector3(l0.x, y, l0.y)
		var b: Vector3 = Vector3(r0.x, y, r0.y)
		var c: Vector3 = Vector3(r1.x, y, r1.y)
		var d: Vector3 = Vector3(l1.x, y, l1.y)
		st.set_normal(Vector3.UP)
		st.add_vertex(a)
		st.add_vertex(b)
		st.add_vertex(c)
		st.set_normal(Vector3.UP)
		st.add_vertex(a)
		st.add_vertex(c)
		st.add_vertex(d)


static func append_bevel_strip(st: SurfaceTool, pts: PackedVector2Array, miters: PackedVector2Array, inner_lat: float, outer_lat: float, y_in: float, y_out: float, col: Color) -> void:
	st.set_color(col)
	for i: int in range(pts.size() - 1):
		var p0i: Vector2 = pts[i] + miters[i] * inner_lat
		var p0o: Vector2 = pts[i] + miters[i] * outer_lat
		var p1i: Vector2 = pts[i + 1] + miters[i + 1] * inner_lat
		var p1o: Vector2 = pts[i + 1] + miters[i + 1] * outer_lat
		var a: Vector3 = Vector3(p0i.x, y_in, p0i.y)
		var b: Vector3 = Vector3(p0o.x, y_out, p0o.y)
		var c: Vector3 = Vector3(p1o.x, y_out, p1o.y)
		var d: Vector3 = Vector3(p1i.x, y_in, p1i.y)
		st.set_normal(Vector3.UP)
		st.add_vertex(a)
		st.add_vertex(b)
		st.add_vertex(c)
		st.set_normal(Vector3.UP)
		st.add_vertex(a)
		st.add_vertex(c)
		st.add_vertex(d)


static func append_road_geometry(
	st_asphalt: SurfaceTool,
	st_concrete: SurfaceTool,
	st_marks: SurfaceTool,
	pts: PackedVector2Array,
	road_cls: String,
	lamps_out: Array[Vector3],
	neem_out: Array[Vector3]
) -> int:
	if pts.size() < 2:
		return 0
	var sp: Dictionary = width_spec(road_cls)
	var half_r: float = float(sp["road_w"]) * 0.5
	var sw_w: float = float(sp["sidewalk_w"])
	var med_w: float = float(sp["median_w"])
	var miters: PackedVector2Array = compute_miter_normals(pts)
	var sw_col: Color = Color(0.42, 0.43, 0.41)
	var curb_col: Color = Color(0.32, 0.33, 0.34)
	var dash_col: Color = Color(0.84, 0.82, 0.72)

	append_ribbon(st_asphalt, pts, miters, 0.0, half_r, Y_ASPHALT, Color(0.11, 0.12, 0.135))
	for side: float in [-1.0, 1.0]:
		var edge: float = side * half_r
		append_bevel_strip(st_concrete, pts, miters, edge, edge + side * 0.22, Y_ASPHALT, Y_SIDEWALK, curb_col)
		append_ribbon(st_concrete, pts, miters, edge + side * (0.22 + sw_w * 0.5), sw_w * 0.5, Y_SIDEWALK, sw_col)
	if med_w > 0.1:
		append_ribbon(st_concrete, pts, miters, 0.0, med_w * 0.5, Y_MEDIAN, Color(0.30, 0.34, 0.28))

	# Dashed lane markings (y=+0.045m) + lamps every 28 m + neem trees on primary/secondary
	var dist_acc: float = 0.0
	var next_lamp: float = 14.0
	var next_tree: float = 20.0
	var seg_count: int = 0
	for i: int in range(pts.size() - 1):
		var a: Vector2 = pts[i]
		var b: Vector2 = pts[i + 1]
		var seg: Vector2 = b - a
		var seg_l: float = seg.length()
		if seg_l < 0.2:
			continue
		seg_count += 1
		var dir: Vector2 = seg / seg_l
		var nrm: Vector2 = Vector2(-dir.y, dir.x)
		# Dashed lane markings
		var d: float = 0.0
		while d < seg_l:
			var d1: float = minf(seg_l, d + 3.0)
			if fmod(dist_acc + d, 7.0) < 3.5:
				var p0: Vector2 = a + dir * d
				var p1: Vector2 = a + dir * d1
				var offsets: Array[float] = []
				if med_w > 0.1:
					offsets.append(-half_r * 0.5)
					offsets.append(half_r * 0.5)
				else:
					offsets.append(0.0)
				for lo: float in offsets:
					append_mark_quad(st_marks, p0 + nrm * lo, p1 + nrm * lo, nrm, 0.11, Y_MARKINGS, dash_col)
			d += 3.5
		if road_cls == "primary" or road_cls == "secondary":
			while next_lamp <= dist_acc + seg_l:
				var lp: Vector2 = a + dir * (next_lamp - dist_acc)
				var lamp_lat: float = 0.0 if med_w > 0.1 else (half_r + 1.0)
				lamps_out.append(Vector3(lp.x + nrm.x * lamp_lat, Y_MEDIAN if med_w > 0.1 else Y_SIDEWALK, lp.y + nrm.y * lamp_lat))
				next_lamp += 28.0
			while next_tree <= dist_acc + seg_l:
				var tp: Vector2 = a + dir * (next_tree - dist_acc)
				var side_t: float = 1.0 if int(next_tree) % 2 == 0 else -1.0
				neem_out.append(Vector3(tp.x + nrm.x * side_t * (half_r + 1.5), Y_SIDEWALK, tp.y + nrm.y * side_t * (half_r + 1.5)))
				next_tree += 36.0
		dist_acc += seg_l
	return seg_count


static func append_mark_quad(st: SurfaceTool, p0: Vector2, p1: Vector2, nrm: Vector2, hw: float, y: float, col: Color) -> void:
	st.set_color(col)
	var a: Vector3 = Vector3(p0.x - nrm.x * hw, y, p0.y - nrm.y * hw)
	var b: Vector3 = Vector3(p0.x + nrm.x * hw, y, p0.y + nrm.y * hw)
	var c: Vector3 = Vector3(p1.x + nrm.x * hw, y, p1.y + nrm.y * hw)
	var d: Vector3 = Vector3(p1.x - nrm.x * hw, y, p1.y - nrm.y * hw)
	st.set_normal(Vector3.UP)
	st.add_vertex(a)
	st.add_vertex(b)
	st.add_vertex(c)
	st.set_normal(Vector3.UP)
	st.add_vertex(a)
	st.add_vertex(c)
	st.add_vertex(d)


static func build_beach_and_palms(beach_ring: PackedVector2Array, palm_out: Array[Vector3]) -> Node3D:
	var root: Node3D = Node3D.new()
	root.name = "MarinaBeachCoast"
	if beach_ring.size() < 4:
		return root
	var min_x: float = beach_ring[0].x
	var max_x: float = beach_ring[0].x
	var min_z: float = beach_ring[0].y
	var max_z: float = beach_ring[0].y
	for p: Vector2 in beach_ring:
		min_x = minf(min_x, p.x)
		max_x = maxf(max_x, p.x)
		min_z = minf(min_z, p.y)
		max_z = maxf(max_z, p.y)
	var span_x: float = maxf(1.0, max_x - min_x)
	var idxs: PackedInt32Array = Geometry2D.triangulate_polygon(beach_ring)
	var st: SurfaceTool = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	st.set_color(Color(0.76, 0.67, 0.50))
	for i: int in range(0, idxs.size() - 2, 3):
		for k: int in range(3):
			var p: Vector2 = beach_ring[idxs[i + k]]
			var t_east: float = clampf((p.x - min_x) / span_x, 0.0, 1.0)
			var y: float = lerpf(Y_SIDEWALK, -0.32, t_east)
			st.set_normal(Vector3.UP)
			st.add_vertex(Vector3(p.x, y, p.y))
	var sand_mi: MeshInstance3D = MeshInstance3D.new()
	sand_mi.mesh = st.commit()
	var smat: StandardMaterial3D = StandardMaterial3D.new()
	smat.vertex_color_use_as_albedo = true
	smat.roughness = 0.96
	sand_mi.material_override = smat
	root.add_child(sand_mi)

	# Bay of Bengal water plane east of coastline
	var sea: MeshInstance3D = MeshInstance3D.new()
	var pm: PlaneMesh = PlaneMesh.new()
	pm.size = Vector2(2200.0, 3200.0)
	sea.mesh = pm
	sea.position = Vector3(max_x + 1020.0, -0.36, (min_z + max_z) * 0.5)
	var wmat: StandardMaterial3D = StandardMaterial3D.new()
	wmat.albedo_color = Color(0.08, 0.24, 0.36)
	wmat.roughness = 0.28
	sea.material_override = wmat
	root.add_child(sea)

	# Deterministic coconut palms along beach & eastern promenade
	var rows: int = 24
	for r_i: int in range(rows):
		var tz: float = float(r_i) / float(max(1, rows - 1))
		var z: float = lerpf(min_z + 20.0, max_z - 20.0, tz)
		for lane: int in range(2):
			var x: float = lerpf(min_x + 12.0, max_x - 32.0, 0.14 if lane == 0 else 0.42)
			var pt: Vector2 = Vector2(x, z)
			if Geometry2D.is_point_in_polygon(pt, beach_ring):
				var te: float = clampf((x - min_x) / span_x, 0.0, 1.0)
				palm_out.append(Vector3(x, lerpf(Y_SIDEWALK, -0.32, te), z))
	return root
