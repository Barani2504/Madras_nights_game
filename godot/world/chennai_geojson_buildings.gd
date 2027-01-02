class_name ChennaiGeoJsonBuildings
extends RefCounted

## Builds real OSM buildings with outer+hole triangulation, area >= 12 m²,
## 3 distinct materials (ground shopfront/plaster, matte warm plaster upper floors
## with 25-35% lit night windows, weathered concrete roof + 0.8m parapet + tanks).

const MIN_AREA_M2: float = 12.0
const GROUND_FLOOR_H: float = 3.6
const PARAPET_H: float = 0.8
const PLASTER_PALETTE: Array[Color] = [
	Color(0.84, 0.78, 0.68), # warm cream
	Color(0.79, 0.66, 0.45), # ochre
	Color(0.72, 0.46, 0.36), # muted terracotta
	Color(0.66, 0.72, 0.64), # pale sage
	Color(0.81, 0.80, 0.76), # weathered off-white
]


static func resolve_height_m(props: Dictionary, fid: String, near_major: bool) -> float:
	if props.has("height"):
		var hs: String = str(props["height"]).strip_edges().to_lower().replace("m", "")
		if hs.is_valid_float():
			return clampf(hs.to_float(), 3.8, 54.0)
	if props.has("building:levels"):
		var ls: String = str(props["building:levels"]).strip_edges()
		if ls.is_valid_float():
			return clampf(ls.to_float() * 3.2, 3.8, 54.0)
	var u: float = ChennaiGeoJsonProj.det_float01(fid, 7)
	return lerpf(10.0, 18.0, u) if near_major else lerpf(6.5, 12.0, u)


static func create_upper_materials() -> Dictionary:
	var tex_alb: Image = Image.create(128, 128, false, Image.FORMAT_RGBA8)
	var tex_em: Image = Image.create(128, 128, false, Image.FORMAT_RGBA8)
	tex_alb.fill(Color(0.95, 0.94, 0.92))
	tex_em.fill(Color(0.0, 0.0, 0.0))
	for row: int in range(4):
		for col: int in range(4):
			var lit: bool = ((row * 7 + col * 13) % 10) < 3 # 30% warm night windows
			var x0: int = col * 32 + 6
			var y0: int = row * 32 + 7
			for y: int in range(y0, y0 + 18):
				for x: int in range(x0, x0 + 20):
					tex_alb.set_pixel(x, y, Color(0.22, 0.25, 0.29) if not lit else Color(0.92, 0.78, 0.50))
					tex_em.set_pixel(x, y, Color(0.95, 0.72, 0.36) if lit else Color(0.0, 0.0, 0.0))
	var mat_upper: StandardMaterial3D = StandardMaterial3D.new()
	mat_upper.albedo_texture = ImageTexture.create_from_image(tex_alb)
	mat_upper.emission_enabled = true
	mat_upper.emission_texture = ImageTexture.create_from_image(tex_em)
	mat_upper.emission_energy_multiplier = 0.65
	mat_upper.vertex_color_use_as_albedo = true
	mat_upper.roughness = 0.92

	var mat_ground: StandardMaterial3D = StandardMaterial3D.new()
	mat_ground.vertex_color_use_as_albedo = true
	mat_ground.roughness = 0.90

	var mat_roof: StandardMaterial3D = StandardMaterial3D.new()
	mat_roof.vertex_color_use_as_albedo = true
	mat_roof.roughness = 0.96
	return {"ground": mat_ground, "upper": mat_upper, "roof": mat_roof}


static func append_building(
	st_ground: SurfaceTool,
	st_upper: SurfaceTool,
	st_roof: SurfaceTool,
	outer: PackedVector2Array,
	holes: Array[PackedVector2Array],
	props: Dictionary,
	fid: String,
	near_major: bool,
	col_parent: Node3D
) -> bool:
	var area: float = absf(ChennaiGeoJsonProj.ring_signed_area(outer))
	if area < MIN_AREA_M2 or outer.size() < 3:
		return false
	var h_m: float = resolve_height_m(props, fid, near_major)
	var gf_h: float = minf(GROUND_FLOOR_H, h_m)
	var tint: Color = PLASTER_PALETTE[ChennaiGeoJsonProj.det_hash(fid) % PLASTER_PALETTE.size()]
	var gf_col: Color = Color(0.28, 0.31, 0.34) if near_major else tint.darkened(0.20)
	var roof_col: Color = Color(0.36, 0.37, 0.36)

	var rings: Array[PackedVector2Array] = [outer]
	for hr: PackedVector2Array in holes:
		if hr.size() >= 3:
			rings.append(hr)

	for r_i: int in range(rings.size()):
		var ring: PackedVector2Array = rings[r_i]
		var n: int = ring.size()
		for i: int in range(n):
			var p0: Vector2 = ring[i]
			var p1: Vector2 = ring[(i + 1) % n]
			var edge: Vector2 = p1 - p0
			var elen: float = edge.length()
			if elen < 0.25:
				continue
			var nrm: Vector3 = Vector3(-edge.y, 0.0, edge.x) / elen
			# Ground floor (0..3.6 m)
			_add_wall(st_ground, p0, p1, 0.0, gf_h, nrm, gf_col, elen / 4.0, 1.0)
			# Upper floors (3.6..h_m)
			if h_m > gf_h + 0.5:
				_add_wall(st_upper, p0, p1, gf_h, h_m, nrm, tint, elen / 10.0, (h_m - gf_h) / 12.0)
			# Parapet rim (0.8 m above roof slab)
			if r_i == 0:
				_add_wall(st_roof, p0, p1, h_m, h_m + PARAPET_H, nrm, roof_col.darkened(0.10), 1.0, 1.0)

	# Roof cap honoring courtyard holes
	var tri: Dictionary = ChennaiGeoJsonProj.bridge_holes_and_triangulate(outer, holes)
	var verts: PackedVector2Array = tri["verts"]
	var idxs: PackedInt32Array = tri["indices"]
	st_roof.set_color(roof_col)
	for i: int in range(0, idxs.size() - 2, 3):
		for k: int in range(3):
			var p: Vector2 = verts[idxs[i + k]]
			st_roof.set_normal(Vector3.UP)
			st_roof.add_vertex(Vector3(p.x, h_m, p.y))

	# 1-2 small rooftop water tank / stairwell boxes
	var c: Vector2 = Vector2.ZERO
	for p: Vector2 in outer:
		c += p
	c /= float(outer.size())
	_add_roof_box(st_roof, Vector3(c.x, h_m, c.y), Vector3(2.2, 2.1, 2.2), roof_col.lightened(0.08))
	if ChennaiGeoJsonProj.det_float01(fid, 19) > 0.4:
		_add_roof_box(st_roof, Vector3(c.x + 2.6, h_m, c.y - 1.4), Vector3(1.2, 1.35, 1.2), Color(0.20, 0.24, 0.28))

	# Static collision box matching outer AABB
	if col_parent != null:
		var mn: Vector2 = outer[0]
		var mx: Vector2 = outer[0]
		for p: Vector2 in outer:
			mn.x = minf(mn.x, p.x)
			mn.y = minf(mn.y, p.y)
			mx.x = maxf(mx.x, p.x)
			mx.y = maxf(mx.y, p.y)
		var body: StaticBody3D = StaticBody3D.new()
		var cs: CollisionShape3D = CollisionShape3D.new()
		var bx: BoxShape3D = BoxShape3D.new()
		bx.size = Vector3(maxf(1.0, mx.x - mn.x), h_m, maxf(1.0, mx.y - mn.y))
		cs.shape = bx
		body.position = Vector3((mn.x + mx.x) * 0.5, h_m * 0.5, (mn.y + mx.y) * 0.5)
		body.add_child(cs)
		col_parent.add_child(body)
	return true


static func _add_wall(st: SurfaceTool, p0: Vector2, p1: Vector2, y0: float, y1: float, nrm: Vector3, col: Color, u_max: float, v_max: float) -> void:
	st.set_color(col)
	var a: Vector3 = Vector3(p0.x, y0, p0.y)
	var b: Vector3 = Vector3(p1.x, y0, p1.y)
	var c: Vector3 = Vector3(p1.x, y1, p1.y)
	var d: Vector3 = Vector3(p0.x, y1, p0.y)
	st.set_normal(nrm); st.set_uv(Vector2(0.0, v_max)); st.add_vertex(a)
	st.set_normal(nrm); st.set_uv(Vector2(u_max, v_max)); st.add_vertex(b)
	st.set_normal(nrm); st.set_uv(Vector2(u_max, 0.0)); st.add_vertex(c)
	st.set_normal(nrm); st.set_uv(Vector2(0.0, v_max)); st.add_vertex(a)
	st.set_normal(nrm); st.set_uv(Vector2(u_max, 0.0)); st.add_vertex(c)
	st.set_normal(nrm); st.set_uv(Vector2(0.0, 0.0)); st.add_vertex(d)


static func _add_roof_box(st: SurfaceTool, base_center: Vector3, sz: Vector3, col: Color) -> void:
	var hx: float = sz.x * 0.5
	var hz: float = sz.z * 0.5
	var y0: float = base_center.y
	var y1: float = y0 + sz.y
	var c0: Vector2 = Vector2(base_center.x - hx, base_center.z - hz)
	var c1: Vector2 = Vector2(base_center.x + hx, base_center.z - hz)
	var c2: Vector2 = Vector2(base_center.x + hx, base_center.z + hz)
	var c3: Vector2 = Vector2(base_center.x - hx, base_center.z + hz)
	_add_wall(st, c0, c1, y0, y1, Vector3.FORWARD, col, 1.0, 1.0)
	_add_wall(st, c1, c2, y0, y1, Vector3.RIGHT, col, 1.0, 1.0)
	_add_wall(st, c2, c3, y0, y1, Vector3.BACK, col, 1.0, 1.0)
	_add_wall(st, c3, c0, y0, y1, Vector3.LEFT, col, 1.0, 1.0)
	st.set_color(col)
	st.set_normal(Vector3.UP); st.add_vertex(Vector3(c0.x, y1, c0.y))
	st.set_normal(Vector3.UP); st.add_vertex(Vector3(c1.x, y1, c1.y))
	st.set_normal(Vector3.UP); st.add_vertex(Vector3(c2.x, y1, c2.y))
	st.set_normal(Vector3.UP); st.add_vertex(Vector3(c0.x, y1, c0.y))
	st.set_normal(Vector3.UP); st.add_vertex(Vector3(c2.x, y1, c2.y))
	st.set_normal(Vector3.UP); st.add_vertex(Vector3(c3.x, y1, c3.y))
