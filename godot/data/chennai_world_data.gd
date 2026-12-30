class_name ChennaiWorldData
extends RefCounted

## Holds decoded Greater Chennai geodata in **1 Godot unit = 1 metre** space
## using the same equirectangular projection (`refLat=13.08`, `refLon=80.27`) as
## `public/geo/chennai_geo_meta.json`.

const EARTH_RADIUS_M: float = 6378137.0
const DEFAULT_REF_LAT: float = 13.08
const DEFAULT_REF_LON: float = 80.27

var meta: Dictionary = {}
var gcc_zones: Array = []
var roads: Array[Dictionary] = []
var footpaths: Array[Dictionary] = []
var buildings: Array[Dictionary] = []
var water: Array[Dictionary] = []
var rail_tracks: Array[Dictionary] = []
var rail_stations: Array = []
var metro_lines: Array[Dictionary] = []
var metro_stations: Array = []
var landuse_polygons: Array[Dictionary] = []
var civic_pois: Array = []
var slums: Array[Dictionary] = []

var ref_lat: float = DEFAULT_REF_LAT
var ref_lon: float = DEFAULT_REF_LON
var origin_meters: Vector2 = Vector2(-4263.42, 1992.04)


static func resolve_geo_dir(hint: String = "") -> String:
	if not hint.is_empty() and DirAccess.dir_exists_absolute(hint):
		return hint
	var candidates: Array[String] = [
		ProjectSettings.globalize_path("res://../public/geo"),
		ProjectSettings.globalize_path("res://data/geo"),
		"../public/geo",
		"public/geo",
	]
	for cand: String in candidates:
		if DirAccess.dir_exists_absolute(cand):
			return cand
	return hint


static func load_all(geo_dir_hint: String = "", to_meters: bool = true) -> ChennaiWorldData:
	var data: ChennaiWorldData = ChennaiWorldData.new()
	var dir_path: String = resolve_geo_dir(geo_dir_hint)
	if dir_path.is_empty() or not DirAccess.dir_exists_absolute(dir_path):
		push_warning("ChennaiWorldData: geo directory not found ('%s')" % dir_path)
		return data

	var meta_raw: Variant = Mng1Loader.load_json(dir_path.path_join("chennai_geo_meta.json"))
	if typeof(meta_raw) == TYPE_DICTIONARY:
		data.meta = meta_raw
		var proj: Dictionary = data.meta.get("projection", {})
		data.ref_lat = float(proj.get("refLat", DEFAULT_REF_LAT))
		data.ref_lon = float(proj.get("refLon", DEFAULT_REF_LON))
		var bnd: Dictionary = data.meta.get("boundary", {})
		var cm: Dictionary = bnd.get("centroidMeters", {})
		if cm.has("x") and cm.has("z"):
			data.origin_meters = Vector2(float(cm["x"]), float(cm["z"]))

	var gcc_raw: Variant = Mng1Loader.load_json(dir_path.path_join("gcc_zones_15.json"))
	if typeof(gcc_raw) == TYPE_DICTIONARY:
		data.gcc_zones = gcc_raw.get("zones", [])

	data.roads = Mng1Loader.decode_roads(Mng1Loader.load_layer(dir_path.path_join("roads.bin")), to_meters)
	data.footpaths = Mng1Loader.decode_footpaths(Mng1Loader.load_layer(dir_path.path_join("footpaths.bin")), to_meters)
	data.buildings = Mng1Loader.decode_buildings(Mng1Loader.load_layer(dir_path.path_join("buildings.bin")), to_meters)
	data.water = Mng1Loader.decode_water(Mng1Loader.load_layer(dir_path.path_join("water.bin")), to_meters)

	var rail_dec: Dictionary = Mng1Loader.decode_rail(Mng1Loader.load_layer(dir_path.path_join("rail.bin")), to_meters)
	data.rail_tracks = rail_dec.get("tracks", [])
	data.rail_stations = rail_dec.get("stations", [])

	var metro_dec: Dictionary = Mng1Loader.decode_metro(Mng1Loader.load_layer(dir_path.path_join("metro.bin")), to_meters)
	data.metro_lines = metro_dec.get("lines", [])
	data.metro_stations = metro_dec.get("stations", [])

	var lu_dec: Dictionary = Mng1Loader.decode_landuse(Mng1Loader.load_layer(dir_path.path_join("landuse.bin")), to_meters)
	data.landuse_polygons = lu_dec.get("polygons", [])
	data.civic_pois = lu_dec.get("pois", [])

	data.slums = Mng1Loader.decode_slums(Mng1Loader.load_layer(dir_path.path_join("slums.bin")), to_meters)
	return data


func lat_lon_to_meters(lat: float, lon: float) -> Vector2:
	var cos_ref: float = cos(deg_to_rad(ref_lat))
	var x_m: float = deg_to_rad(lon - ref_lon) * EARTH_RADIUS_M * cos_ref - origin_meters.x
	var z_m: float = -deg_to_rad(lat - ref_lat) * EARTH_RADIUS_M - origin_meters.y
	return Vector2(x_m, z_m)


func meters_to_lat_lon(x_m: float, z_m: float) -> Vector2:
	var cos_ref: float = cos(deg_to_rad(ref_lat))
	var lon: float = ref_lon + rad_to_deg((x_m + origin_meters.x) / (EARTH_RADIUS_M * cos_ref))
	var lat: float = ref_lat - rad_to_deg((z_m + origin_meters.y) / EARTH_RADIUS_M)
	return Vector2(lat, lon)


func stats() -> Dictionary:
	return {
		"roads": roads.size(),
		"footpaths": footpaths.size(),
		"buildings": buildings.size(),
		"water": water.size(),
		"rail_tracks": rail_tracks.size(),
		"rail_stations": rail_stations.size(),
		"metro_lines": metro_lines.size(),
		"metro_stations": metro_stations.size(),
		"landuse_polygons": landuse_polygons.size(),
		"civic_pois": civic_pois.size(),
		"slums": slums.size(),
		"gcc_zones": gcc_zones.size(),
	}
