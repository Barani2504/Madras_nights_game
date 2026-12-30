class_name Mng1Loader
extends RefCounted

## Zero-dependency Godot 4.8 binary parser for Marina Nights MNG1 geodata layers.
## Matches `src/game/world/chennaiGeoLoader.ts` & `src/game/world/chennaiSlums.ts`.
## Converts world units (`wu_per_meter = 1.35`) to **1 Godot unit = 1 metre** when requested.

const MAGIC: String = "MNG1"
const SUPPORTED_VERSION: int = 1
const HEADER_JSON_OFFSET: int = 16

const ROAD_CLASSES: Array[String] = ["arterial", "collector", "local", "pedestrian"]
const RAIL_ROUTES: Array[String] = ["beach_tambaram", "central_arakkonam", "mrts", "suburban"]
const WATER_KINDS: Array[String] = ["coastline", "river", "canal", "water_poly"]
const LANDUSE_KINDS: Array[String] = [
	"park", "residential", "commercial", "industrial", "retail",
	"forest", "grass", "recreation_ground", "amenity",
]


static func load_layer(path: String) -> Dictionary:
	var f: FileAccess = FileAccess.open(path, FileAccess.READ)
	if f == null:
		push_warning("Mng1Loader: cannot open '%s' (err=%d)" % [path, FileAccess.get_open_error()])
		return {}
	var raw: PackedByteArray = f.get_buffer(f.get_length())
	f.close()
	return parse_bytes(raw)


static func parse_bytes(raw: PackedByteArray) -> Dictionary:
	if raw.size() < HEADER_JSON_OFFSET:
		push_error("Mng1Loader: buffer too small (%d bytes)" % raw.size())
		return {}
	var magic: String = raw.slice(0, 4).get_string_from_ascii()
	if magic != MAGIC:
		push_error("Mng1Loader: invalid magic '%s'" % magic)
		return {}
	var version: int = raw.decode_u32(4)
	if version != SUPPORTED_VERSION:
		push_error("Mng1Loader: unsupported version %d" % version)
		return {}
	var json_len: int = raw.decode_u32(8)
	if HEADER_JSON_OFFSET + json_len > raw.size():
		push_error("Mng1Loader: truncated header JSON")
		return {}
	var header_text: String = raw.slice(HEADER_JSON_OFFSET, HEADER_JSON_OFFSET + json_len).get_string_from_utf8().strip_edges()
	var parsed: Variant = JSON.parse_string(header_text)
	if typeof(parsed) != TYPE_DICTIONARY:
		push_error("Mng1Loader: header JSON is not a Dictionary")
		return {}
	var header: Dictionary = parsed
	var c_off: int = int(header.get("coordsByteOffset", 0))
	var c_cnt: int = int(header.get("coordsFloatCount", 0))
	var m_off: int = int(header.get("metaByteOffset", 0))
	var m_cnt: int = int(header.get("metaIntCount", 0))
	if c_off + c_cnt * 4 > raw.size() or m_off + m_cnt * 4 > raw.size():
		push_error("Mng1Loader: truncated coords or meta section")
		return {}
	var coords: PackedFloat32Array = raw.slice(c_off, c_off + c_cnt * 4).to_float32_array()
	var meta: PackedInt32Array = raw.slice(m_off, m_off + m_cnt * 4).to_int32_array()
	return {"header": header, "coords": coords, "meta": meta}


static func load_json(path: String) -> Variant:
	var f: FileAccess = FileAccess.open(path, FileAccess.READ)
	if f == null:
		push_warning("Mng1Loader: cannot open JSON '%s'" % path)
		return null
	var text: String = f.get_as_text()
	f.close()
	return JSON.parse_string(text)


static func _scale_factor(header: Dictionary, to_meters: bool) -> float:
	if not to_meters:
		return 1.0
	var wu: float = float(header.get("wuPerMeter", 1.35))
	return (1.0 / wu) if wu > 0.0 else 1.0


static func _slice_points(coords: PackedFloat32Array, p_off: int, p_count: int, scale: float) -> PackedVector2Array:
	var pts: PackedVector2Array = PackedVector2Array()
	pts.resize(p_count)
	var base: int = p_off * 2
	for k: int in range(p_count):
		pts[k] = Vector2(coords[base + k * 2] * scale, coords[base + k * 2 + 1] * scale)
	return pts


static func decode_roads(layer: Dictionary, to_meters: bool = true) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if layer.is_empty():
		return out
	var header: Dictionary = layer["header"]
	var coords: PackedFloat32Array = layer["coords"]
	var meta: PackedInt32Array = layer["meta"]
	var names: Array = header.get("names", [])
	var stride: int = maxi(5, int(header.get("metaStride", 5)))
	var scale: float = _scale_factor(header, to_meters)
	var i: int = 0
	while i + stride - 1 < meta.size():
		var idx: int = i / stride
		var cls_id: int = meta[i + 2]
		var cls: String = ROAD_CLASSES[cls_id] if cls_id >= 0 and cls_id < ROAD_CLASSES.size() else "local"
		var rname: String = str(names[idx]) if idx < names.size() else cls
		out.append({
			"points": _slice_points(coords, meta[i], meta[i + 1], scale),
			"point_count": meta[i + 1],
			"road_class": cls,
			"width_meters": float(meta[i + 3]) / 100.0,
			"oneway": meta[i + 4] == 1,
			"name": rname,
			"zone_id": meta[i + 5] if stride >= 6 else 0,
		})
		i += stride
	return out


static func decode_footpaths(layer: Dictionary, to_meters: bool = true) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if layer.is_empty():
		return out
	var coords: PackedFloat32Array = layer["coords"]
	var meta: PackedInt32Array = layer["meta"]
	var scale: float = _scale_factor(layer["header"], to_meters)
	var i: int = 0
	while i + 2 < meta.size():
		out.append({
			"points": _slice_points(coords, meta[i], meta[i + 1], scale),
			"point_count": meta[i + 1],
			"width_meters": float(meta[i + 2]) / 100.0,
		})
		i += 3
	return out


static func decode_buildings(layer: Dictionary, to_meters: bool = true) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if layer.is_empty():
		return out
	var header: Dictionary = layer["header"]
	var coords: PackedFloat32Array = layer["coords"]
	var meta: PackedInt32Array = layer["meta"]
	var stride: int = maxi(5, int(header.get("metaStride", 5)))
	var scale: float = _scale_factor(header, to_meters)
	var i: int = 0
	while i + stride - 1 < meta.size():
		var p_cnt: int = meta[i + 1]
		var pts: PackedVector2Array = _slice_points(coords, meta[i], p_cnt, scale)
		var sum: Vector2 = Vector2.ZERO
		for pt: Vector2 in pts:
			sum += pt
		var centroid: Vector2 = (sum / float(p_cnt)) if p_cnt > 0 else Vector2.ZERO
		out.append({
			"points": pts,
			"point_count": p_cnt,
			"levels": meta[i + 2],
			"height_meters": float(meta[i + 3]) / 100.0,
			"is_core": meta[i + 4] == 1,
			"centroid": centroid,
			"zone_id": meta[i + 5] if stride >= 6 else 0,
		})
		i += stride
	return out


static func decode_water(layer: Dictionary, to_meters: bool = true) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if layer.is_empty():
		return out
	var header: Dictionary = layer["header"]
	var coords: PackedFloat32Array = layer["coords"]
	var meta: PackedInt32Array = layer["meta"]
	var names: Array = header.get("names", [])
	var scale: float = _scale_factor(header, to_meters)
	var i: int = 0
	while i + 2 < meta.size():
		var idx: int = i / 3
		var k_id: int = meta[i + 2]
		var kind: String = WATER_KINDS[k_id] if k_id >= 0 and k_id < WATER_KINDS.size() else "water_poly"
		out.append({
			"points": _slice_points(coords, meta[i], meta[i + 1], scale),
			"point_count": meta[i + 1],
			"kind": kind,
			"name": str(names[idx]) if idx < names.size() else "water",
		})
		i += 3
	return out


static func decode_rail(layer: Dictionary, to_meters: bool = true) -> Dictionary:
	var tracks: Array[Dictionary] = []
	if layer.is_empty():
		return {"tracks": tracks, "stations": []}
	var header: Dictionary = layer["header"]
	var coords: PackedFloat32Array = layer["coords"]
	var meta: PackedInt32Array = layer["meta"]
	var scale: float = _scale_factor(header, to_meters)
	var i: int = 0
	while i + 2 < meta.size():
		var r_id: int = meta[i + 2]
		var route: String = RAIL_ROUTES[r_id] if r_id >= 0 and r_id < RAIL_ROUTES.size() else "suburban"
		tracks.append({
			"points": _slice_points(coords, meta[i], meta[i + 1], scale),
			"point_count": meta[i + 1],
			"route": route,
		})
		i += 3
	return {"tracks": tracks, "stations": header.get("stations", [])}


static func decode_metro(layer: Dictionary, to_meters: bool = true) -> Dictionary:
	var lines: Array[Dictionary] = []
	if layer.is_empty():
		return {"lines": lines, "stations": []}
	var header: Dictionary = layer["header"]
	var raw_lines: Array = header.get("lines", [])
	var coords: PackedFloat32Array = layer["coords"]
	var meta: PackedInt32Array = layer["meta"]
	var scale: float = _scale_factor(header, to_meters)
	var i: int = 0
	while i + 3 < meta.size():
		var line_idx: int = meta[i + 2]
		if line_idx >= 0 and line_idx < raw_lines.size():
			var spec: Dictionary = raw_lines[line_idx]
			var entry: Dictionary = spec.duplicate()
			entry["points"] = _slice_points(coords, meta[i], meta[i + 1], scale)
			entry["point_count"] = meta[i + 1]
			lines.append(entry)
		i += 4
	return {"lines": lines, "stations": header.get("stations", [])}


static func decode_landuse(layer: Dictionary, to_meters: bool = true) -> Dictionary:
	var polygons: Array[Dictionary] = []
	if layer.is_empty():
		return {"polygons": polygons, "pois": []}
	var header: Dictionary = layer["header"]
	var coords: PackedFloat32Array = layer["coords"]
	var meta: PackedInt32Array = layer["meta"]
	var scale: float = _scale_factor(header, to_meters)
	var i: int = 0
	while i + 2 < meta.size():
		var k_id: int = meta[i + 2]
		var kind: String = LANDUSE_KINDS[k_id] if k_id >= 0 and k_id < LANDUSE_KINDS.size() else "amenity"
		polygons.append({
			"points": _slice_points(coords, meta[i], meta[i + 1], scale),
			"point_count": meta[i + 1],
			"kind": kind,
		})
		i += 3
	return {"polygons": polygons, "pois": header.get("pois", [])}


static func decode_slums(layer: Dictionary, to_meters: bool = true) -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	if layer.is_empty():
		return out
	var header: Dictionary = layer["header"]
	var meta_recs: Array = header.get("slums", [])
	var coords: PackedFloat32Array = layer["coords"]
	var meta: PackedInt32Array = layer["meta"]
	var scale: float = _scale_factor(header, to_meters)
	var i: int = 0
	while i + 3 < meta.size():
		var idx: int = i / 4
		var pts: PackedVector2Array = _slice_points(coords, meta[i], meta[i + 1], scale)
		var rec: Dictionary = meta_recs[idx] if idx < meta_recs.size() else {}
		out.append({
			"name": str(rec.get("name", "Settlement %d" % (idx + 1))),
			"ward": str(rec.get("ward", "")),
			"locality": str(rec.get("locality", "")),
			"population": int(rec.get("population", meta[i + 2])),
			"tenements": int(rec.get("tenements", meta[i + 3])),
			"points": pts,
			"point_count": meta[i + 1],
		})
		i += 4
	return out
