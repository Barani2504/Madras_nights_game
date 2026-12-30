class_name ChennaiRailMetroLayer
extends Node3D

## Renders real Chennai Broad Gauge suburban rail (`1.676 m`), CMRL Metro elevated viaducts
## (`1.435 m`, visible in `2026` mode only), and water channels (`water.bin`) strictly below roads.

var _suburban_mi: MeshInstance3D
var _mrts_mi: MeshInstance3D
var _metro_mi: MeshInstance3D
var _water_mi: MeshInstance3D
var _period: String = ChennaiPeriodRules.DEFAULT_PERIOD


func build_layers(world_data: ChennaiWorldData, origin_m: Vector2) -> void:
	var sub_tracks: Array[Dictionary] = []
	var mrts_tracks: Array[Dictionary] = []
	for tr: Dictionary in world_data.rail_tracks:
		if str(tr.get("route", "")) == "mrts":
			mrts_tracks.append(tr)
		else:
			sub_tracks.append(tr)

	_suburban_mi = _make_ribbon_node(
		"SuburbanRailBG",
		sub_tracks,
		origin_m,
		ChennaiPeriodRules.BG_GAUGE_M,
		0.12,
		Color(0.56, 0.58, 0.62)
	)
	_mrts_mi = _make_ribbon_node(
		"MrtsElevatedBG",
		mrts_tracks,
		origin_m,
		ChennaiPeriodRules.BG_GAUGE_M + 1.2,
		5.5,
		Color(0.45, 0.54, 0.62)
	)
	_metro_mi = _make_ribbon_node(
		"CmrlMetroViaduct",
		world_data.metro_lines,
		origin_m,
		ChennaiPeriodRules.CMRL_GAUGE_M + 3.0,
		ChennaiPeriodRules.METRO_VIADUCT_Y_M,
		MarinaThemeLoader.COLOR_SEA_BLUE
	)
	_water_mi = _make_ribbon_node(
		"ChennaiWaterChannels",
		world_data.water,
		origin_m,
		18.0,
		ChennaiPeriodRules.WATER_SURFACE_Y_M,
		Color(0.08, 0.24, 0.36)
	)
	add_child(_water_mi)
	add_child(_suburban_mi)
	add_child(_mrts_mi)
	add_child(_metro_mi)
	apply_period(_period)


func apply_period(period: String) -> void:
	_period = period
	if _mrts_mi != null:
		_mrts_mi.visible = ChennaiPeriodRules.is_mrts_visible(period)
	if _metro_mi != null:
		_metro_mi.visible = ChennaiPeriodRules.is_metro_visible(period)


func get_period() -> String:
	return _period


func _make_ribbon_node(
	node_name: String,
	items: Array[Dictionary],
	origin_m: Vector2,
	width_m: float,
	y_m: float,
	color: Color
) -> MeshInstance3D:
	var mi: MeshInstance3D = MeshInstance3D.new()
	mi.name = node_name
	var mesh: ArrayMesh = build_ribbon_mesh(items, origin_m, width_m, y_m, color)
	if mesh != null:
		mi.mesh = mesh
	var mat: StandardMaterial3D = StandardMaterial3D.new()
	mat.vertex_color_use_as_albedo = true
	mat.roughness = 0.72
	mi.material_override = mat
	return mi


static func build_ribbon_mesh(
	items: Array[Dictionary],
	origin_m: Vector2,
	width_m: float,
	y_m: float,
	color: Color
) -> ArrayMesh:
	var st: SurfaceTool = SurfaceTool.new()
	st.begin(Mesh.PRIMITIVE_TRIANGLES)
	var half_w: float = maxf(0.5, width_m * 0.5)
	var verts_added: int = 0
	for it: Dictionary in items:
		var pts: PackedVector2Array = it.get("points", PackedVector2Array())
		if pts.size() < 2:
			continue
		st.set_color(color)
		for i: int in range(pts.size() - 1):
			var p0: Vector2 = pts[i] - origin_m
			var p1: Vector2 = pts[i + 1] - origin_m
			var seg: Vector2 = p1 - p0
			var l: float = seg.length()
			if l < 0.5:
				continue
			var n: Vector2 = Vector2(-seg.y, seg.x) / l * half_w
			var a: Vector3 = Vector3(p0.x - n.x, y_m, p0.y - n.y)
			var b: Vector3 = Vector3(p0.x + n.x, y_m, p0.y + n.y)
			var c: Vector3 = Vector3(p1.x + n.x, y_m, p1.y + n.y)
			var d: Vector3 = Vector3(p1.x - n.x, y_m, p1.y - n.y)
			st.set_normal(Vector3.UP)
			st.add_vertex(a)
			st.add_vertex(b)
			st.add_vertex(c)
			st.set_normal(Vector3.UP)
			st.add_vertex(a)
			st.add_vertex(c)
			st.add_vertex(d)
			verts_added += 6
	return st.commit() if verts_added > 0 else null
