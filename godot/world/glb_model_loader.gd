class_name GlbModelLoader
extends RefCounted

## Runtime GLB 3D model loader for Godot 4.8 using `GLTFDocument` + `GLTFState`.
## Streams the existing optimized `.glb` assets directly from `../public/models/custom/`
## (zero duplicate binaries needed in git), scales to real metres, and grounds `min.y` to `0.0`.

const VEHICLE_GLBS: Dictionary = {
	"auto_rickshaw": "veh_tuktuk",
	"sedan": "veh_rusty_sedan",
	"hatchback": "veh_city_car_1",
	"scooter": "veh_nmax_scooter",
	"motorcycle": "veh_street_motorbike",
	"mtc_bus": "veh_city_bus",
	"police_cruiser": "veh_police_cruiser",
	"alfa_stradale": "veh_alfa_stradale",
}

const AIRCRAFT_GLBS: Dictionary = {
	"helicopter": "veh_attack_heli",
	"aeroplane": "veh_aeroplane",
}

const PLAYER_GLB: String = "char_tommy_hero"

static var _models_dir_cache: String = ""


static func resolve_models_dir() -> String:
	if not _models_dir_cache.is_empty() and DirAccess.dir_exists_absolute(_models_dir_cache):
		return _models_dir_cache
	var candidates: Array[String] = [
		ProjectSettings.globalize_path("res://../public/models/custom"),
		ProjectSettings.globalize_path("res://assets/models"),
		"../public/models/custom",
		"public/models/custom",
	]
	for c: String in candidates:
		if DirAccess.dir_exists_absolute(c):
			_models_dir_cache = c
			return c
	return ""


static func resolve_glb_path(asset_id: String) -> String:
	var dir_p: String = resolve_models_dir()
	if dir_p.is_empty():
		return ""
	var lod0: String = dir_p.path_join("%s_lod0.glb" % asset_id)
	if FileAccess.file_exists(lod0):
		return lod0
	var direct: String = dir_p.path_join("%s.glb" % asset_id)
	return direct if FileAccess.file_exists(direct) else ""


static func load_grounded_glb(
	asset_id: String,
	target_height_m: float,
	max_footprint_m: float = 0.0,
	yaw_offset_deg: float = 0.0
) -> Node3D:
	var path: String = resolve_glb_path(asset_id)
	if path.is_empty():
		return null
	var doc: GLTFDocument = GLTFDocument.new()
	var state: GLTFState = GLTFState.new()
	var err: Error = doc.append_from_file(path, state)
	if err != OK:
		push_warning("GlbModelLoader: failed to parse '%s' (err=%d)" % [path, err])
		return null
	var raw_node: Node = doc.generate_scene(state)
	var model: Node3D = raw_node as Node3D
	if model == null:
		if raw_node != null:
			raw_node.queue_free()
		return null

	var wrapper: Node3D = Node3D.new()
	wrapper.name = "GLB_%s" % asset_id
	wrapper.add_child(model)
	model.rotation_degrees.y = yaw_offset_deg

	var aabb: AABB = compute_combined_aabb(wrapper)
	if aabb.size.y > 0.001:
		var s: float = target_height_m / aabb.size.y
		if max_footprint_m > 0.0:
			var horiz: float = maxf(aabb.size.x, aabb.size.z)
			if horiz * s > max_footprint_m:
				s = max_footprint_m / horiz
		model.scale = Vector3.ONE * s
		# Re-measure after scaling and ground lowest point cleanly to y = 0.0
		var aabb_scaled: AABB = compute_combined_aabb(wrapper)
		model.position = Vector3(
			-aabb_scaled.get_center().x,
			-aabb_scaled.position.y,
			-aabb_scaled.get_center().z
		)
	return wrapper


static func compute_combined_aabb(root: Node3D) -> AABB:
	var state: Dictionary = {"has": false, "aabb": AABB()}
	_accum_aabb(root, Transform3D.IDENTITY, state)
	return state["aabb"] if bool(state["has"]) else AABB()


static func _accum_aabb(node: Node, parent_xf: Transform3D, state: Dictionary) -> void:
	var xf: Transform3D = parent_xf
	if node is Node3D:
		xf = parent_xf * (node as Node3D).transform
	if node is MeshInstance3D:
		var mi: MeshInstance3D = node as MeshInstance3D
		if mi.mesh != null:
			var box: AABB = xf * mi.mesh.get_aabb()
			if not bool(state["has"]):
				state["has"] = true
				state["aabb"] = box
			else:
				state["aabb"] = (state["aabb"] as AABB).merge(box)
	for c: Node in node.get_children():
		_accum_aabb(c, xf, state)


static func find_spinning_nodes(root: Node, tokens: Array[String]) -> Array[Node3D]:
	var found: Array[Node3D] = []
	_walk_spin(root, tokens, found)
	return found


static func _walk_spin(node: Node, tokens: Array[String], out: Array[Node3D]) -> void:
	var low: String = node.name.to_lower()
	if node is Node3D:
		for tok: String in tokens:
			if low.contains(tok):
				out.append(node as Node3D)
				break
	for c: Node in node.get_children():
		_walk_spin(c, tokens, out)
