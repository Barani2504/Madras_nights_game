class_name ChennaiGeoJsonProj
extends RefCounted

## Equirectangular WGS84 -> local flat metres projection & 200m x 200m chunk helpers
## for `data/chennai_slice.geojson` (North = -Z, East = +X).

const CHUNK_SIZE_M: float = 200.0
const METERS_PER_DEG_LON_EQ: float = 111320.0
const METERS_PER_DEG_LAT: float = 110540.0

var origin_lon: float = 80.2810
var origin_lat: float = 13.0465
var cos_origin_lat: float = 1.0


func set_origin(lon: float, lat: float) -> void:
	origin_lon = lon
	origin_lat = lat
	cos_origin_lat = cos(deg_to_rad(origin_lat))


func project(lon: float, lat: float) -> Vector2:
	var x: float = (lon - origin_lon) * METERS_PER_DEG_LON_EQ * cos_origin_lat
	var z: float = -(lat - origin_lat) * METERS_PER_DEG_LAT
	return Vector2(x, z)


static func chunk_key(p: Vector2) -> Vector2i:
	return Vector2i(floori(p.x / CHUNK_SIZE_M), floori(p.y / CHUNK_SIZE_M))


static func resolve_geojson_path(hint: String = "") -> String:
	if not hint.is_empty() and FileAccess.file_exists(hint):
		return hint
	var cands: Array[String] = [
		ProjectSettings.globalize_path("res://../data/chennai_slice.geojson"),
		ProjectSettings.globalize_path("res://data/chennai_slice.geojson"),
		"data/chennai_slice.geojson",
		"../data/chennai_slice.geojson",
	]
	for c: String in cands:
		if FileAccess.file_exists(c):
			return c
	return ""


static func load_feature_collection(path: String) -> Dictionary:
	var f: FileAccess = FileAccess.open(path, FileAccess.READ)
	if f == null:
		push_error("ChennaiGeoJsonProj: cannot open '%s'" % path)
		return {}
	var parsed: Variant = JSON.parse_string(f.get_as_text())
	f.close()
	return (parsed as Dictionary) if typeof(parsed) == TYPE_DICTIONARY else {}


static func det_hash(text: String) -> int:
	var h: int = 2166136261
	for i: int in range(text.length()):
		h = int((h ^ text.unicode_at(i)) * 16777619) & 0x7FFFFFFF
	return h


static func det_float01(text: String, salt: int = 0) -> float:
	var h: int = det_hash("%s#%d" % [text, salt])
	return float(h % 10000) / 10000.0


static func ring_signed_area(ring: PackedVector2Array) -> float:
	var n: int = ring.size()
	if n < 3:
		return 0.0
	var s: float = 0.0
	for i: int in range(n):
		var a: Vector2 = ring[i]
		var b: Vector2 = ring[(i + 1) % n]
		s += a.x * b.y - b.x * a.y
	return s * 0.5


static func strip_closed_ring(raw_ring: Array, proj: ChennaiGeoJsonProj) -> PackedVector2Array:
	var out: PackedVector2Array = PackedVector2Array()
	for v: Variant in raw_ring:
		if typeof(v) == TYPE_ARRAY:
			var arr: Array = v as Array
			if arr.size() >= 2:
				out.append(proj.project(float(arr[0]), float(arr[1])))
	if out.size() >= 2 and out[0].distance_squared_to(out[out.size() - 1]) < 0.001:
		out.remove_at(out.size() - 1)
	return out


static func bridge_holes_and_triangulate(outer: PackedVector2Array, holes: Array[PackedVector2Array]) -> Dictionary:
	## Bridges inner courtyard holes into the outer polygon (CCW outer, CW holes)
	## and triangulates via `Geometry2D.triangulate_polygon`.
	var poly: PackedVector2Array = outer.duplicate()
	if ring_signed_area(poly) < 0.0:
		poly.reverse()
	for hole_raw: PackedVector2Array in holes:
		if hole_raw.size() < 3:
			continue
		var h: PackedVector2Array = hole_raw.duplicate()
		if ring_signed_area(h) > 0.0:
			h.reverse()
		var hx: int = 0
		for i: int in range(1, h.size()):
			if h[i].x > h[hx].x:
				hx = i
		var best_o: int = 0
		var best_d2: float = INF
		for i: int in range(poly.size()):
			var d2: float = poly[i].distance_squared_to(h[hx])
			if d2 < best_d2:
				best_d2 = d2
				best_o = i
		var merged: PackedVector2Array = PackedVector2Array()
		for i: int in range(best_o + 1):
			merged.append(poly[i])
		for i: int in range(h.size()):
			merged.append(h[(hx + i) % h.size()])
		merged.append(h[hx])
		for i: int in range(best_o, poly.size()):
			merged.append(poly[i])
		poly = merged
	var indices: PackedInt32Array = Geometry2D.triangulate_polygon(poly)
	return {"verts": poly, "indices": indices}


static func road_class_for_tag(hw: String) -> String:
	if hw in ["motorway", "trunk", "primary", "motorway_link", "trunk_link", "primary_link"]:
		return "primary"
	if hw in ["secondary", "tertiary", "secondary_link", "tertiary_link"]:
		return "secondary"
	return "residential"
