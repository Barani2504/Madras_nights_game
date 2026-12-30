class_name ChennaiChunkStreamer
extends Node3D

## Phase 6 Greater Chennai Spatial Chunk Streamer (1 Godot unit = 1 metre).
## Mirrors tier distances from `src/game/world/quadtreeStreaming.ts`:
##   Tier 0 <= 300 m · Tier 1 <= 1000 m · Tier 2 <= 5000 m · Tier 3 > 5000 m.

const CHUNK_SIZE_M: float = 300.0
const ACTIVE_RADIUS_M: float = 550.0
const UNLOAD_RADIUS_M: float = 850.0
const REBUILD_MOVE_M: float = 180.0

var _world_data: ChennaiWorldData
var _origin_m: Vector2 = Vector2.ZERO
var _road_buckets: Dictionary = {}
var _bld_buckets: Dictionary = {}
var _loaded_chunks: Dictionary = {}
var _last_stream_pos: Vector2 = Vector2(INF, INF)


static func classify_tier(dist_m: float) -> int:
	if dist_m <= 300.0:
		return 0
	if dist_m <= 1000.0:
		return 1
	if dist_m <= 5000.0:
		return 2
	return 3


static func should_rebuild(last_pos: Vector2, cur_pos: Vector2, threshold_m: float = 300.0) -> bool:
	if not last_pos.is_finite():
		return true
	return last_pos.distance_to(cur_pos) >= threshold_m


static func chunk_key(local_xz: Vector2) -> Vector2i:
	return Vector2i(floori(local_xz.x / CHUNK_SIZE_M), floori(local_xz.y / CHUNK_SIZE_M))


func initialize(world_data: ChennaiWorldData, origin_m: Vector2) -> void:
	_world_data = world_data
	_origin_m = origin_m
	_road_buckets.clear()
	_bld_buckets.clear()
	for rd: Dictionary in world_data.roads:
		var pts: PackedVector2Array = rd["points"]
		if pts.size() < 2:
			continue
		var mid: Vector2 = pts[pts.size() / 2] - origin_m
		var ck: Vector2i = chunk_key(mid)
		if not _road_buckets.has(ck):
			_road_buckets[ck] = []
		(_road_buckets[ck] as Array).append(rd)

	for bld: Dictionary in world_data.buildings:
		var c: Vector2 = bld["centroid"] - origin_m
		var ck: Vector2i = chunk_key(c)
		if not _bld_buckets.has(ck):
			_bld_buckets[ck] = []
		(_bld_buckets[ck] as Array).append(bld)


func update_around(local_pos_3d: Vector3) -> void:
	var cur: Vector2 = Vector2(local_pos_3d.x, local_pos_3d.z)
	if not should_rebuild(_last_stream_pos, cur, REBUILD_MOVE_M):
		return
	_last_stream_pos = cur

	var r_cells: int = ceili(ACTIVE_RADIUS_M / CHUNK_SIZE_M)
	var center_ck: Vector2i = chunk_key(cur)
	var keep: Dictionary = {}

	for gx: int in range(center_ck.x - r_cells, center_ck.x + r_cells + 1):
		for gz: int in range(center_ck.y - r_cells, center_ck.y + r_cells + 1):
			var ck: Vector2i = Vector2i(gx, gz)
			var cc: Vector2 = Vector2((float(gx) + 0.5) * CHUNK_SIZE_M, (float(gz) + 0.5) * CHUNK_SIZE_M)
			if cc.distance_to(cur) <= ACTIVE_RADIUS_M:
				keep[ck] = true
				if not _loaded_chunks.has(ck):
					_load_chunk(ck)

	var to_drop: Array[Vector2i] = []
	for ck_v: Variant in _loaded_chunks.keys():
		var ck: Vector2i = ck_v as Vector2i
		if keep.has(ck):
			continue
		var cc: Vector2 = Vector2((float(ck.x) + 0.5) * CHUNK_SIZE_M, (float(ck.y) + 0.5) * CHUNK_SIZE_M)
		if cc.distance_to(cur) > UNLOAD_RADIUS_M:
			to_drop.append(ck)

	for ck: Vector2i in to_drop:
		var node: Node3D = _loaded_chunks[ck] as Node3D
		if node != null:
			node.queue_free()
		_loaded_chunks.erase(ck)


func loaded_chunk_count() -> int:
	return _loaded_chunks.size()


func _load_chunk(ck: Vector2i) -> void:
	var root: Node3D = Node3D.new()
	root.name = "Chunk_%d_%d" % [ck.x, ck.y]

	var roads_arr: Array[Dictionary] = []
	if _road_buckets.has(ck):
		for r: Variant in _road_buckets[ck]:
			roads_arr.append(r as Dictionary)
	var blds_arr: Array[Dictionary] = []
	if _bld_buckets.has(ck):
		for b: Variant in _bld_buckets[ck]:
			blds_arr.append(b as Dictionary)

	if not roads_arr.is_empty():
		var rmi: MeshInstance3D = MeshInstance3D.new()
		rmi.mesh = TNagarMeshBuilder.build_roads_mesh(roads_arr, _origin_m)
		var rmat: StandardMaterial3D = StandardMaterial3D.new()
		rmat.vertex_color_use_as_albedo = true
		rmat.roughness = 0.88
		rmi.material_override = rmat
		root.add_child(rmi)
		root.add_child(TNagarMeshBuilder.build_lamp_multimesh(roads_arr, _origin_m))

	if not blds_arr.is_empty():
		var col_root: Node3D = Node3D.new()
		root.add_child(col_root)
		var bmi: MeshInstance3D = MeshInstance3D.new()
		bmi.mesh = TNagarMeshBuilder.build_buildings_and_collisions(blds_arr, _origin_m, col_root)
		var bmat: StandardMaterial3D = StandardMaterial3D.new()
		bmat.vertex_color_use_as_albedo = true
		bmat.roughness = 0.82
		bmi.material_override = bmat
		root.add_child(bmi)

	add_child(root)
	_loaded_chunks[ck] = root
