class_name TNagarTraffic
extends Node3D

## Lightweight LHT (Left-Hand Traffic) ambient traffic simulation for T. Nagar.
## Renders all vehicles in just 2 `MultiMeshInstance3D` draw calls (body + cabin).

var _agents: Array[Dictionary] = []
var _body_mmi: MultiMeshInstance3D
var _cabin_mmi: MultiMeshInstance3D
var _sim_time: float = 0.0


static func compute_lht_offset(dir: Vector2, lane_offset_m: float) -> Vector2:
	# Facing `dir`, LEFT perpendicular in XZ screen plane is (dir.y, -dir.x)
	return Vector2(dir.y, -dir.x).normalized() * lane_offset_m


func build_from_roads(roads: Array[Dictionary], origin_m: Vector2, max_vehicles: int = 24) -> void:
	_agents.clear()
	for rd: Dictionary in roads:
		if _agents.size() >= max_vehicles:
			break
		var cls: String = str(rd.get("road_class", ""))
		if cls != "arterial" and cls != "collector":
			continue
		var pts: PackedVector2Array = rd["points"]
		if pts.size() < 2:
			continue
		var width_m: float = float(rd.get("width_meters", 12.0))
		var lane_off: float = clampf(width_m * 0.22, 1.8, 3.6)
		var speed_mps: float = 8.5 if cls == "arterial" else 6.0
		var y: float = TNagarMeshBuilder.road_y_for_class(cls)
		var p0: Vector2 = pts[0] - origin_m
		var p1: Vector2 = pts[pts.size() - 1] - origin_m
		if p0.distance_to(p1) < 18.0:
			continue
		_agents.append({
			"a": p0,
			"b": p1,
			"y": y,
			"lane_off": lane_off,
			"speed": speed_mps,
			"phase": float(_agents.size()) * 0.17,
		})

	var count: int = _agents.size()
	if count == 0:
		return

	_body_mmi = MultiMeshInstance3D.new()
	var bmm: MultiMesh = MultiMesh.new()
	bmm.transform_format = MultiMesh.TRANSFORM_3D
	var bmesh: BoxMesh = BoxMesh.new()
	bmesh.size = Vector3(1.75, 0.85, 4.1)
	bmm.mesh = bmesh
	bmm.instance_count = count
	_body_mmi.multimesh = bmm
	var bmat: StandardMaterial3D = StandardMaterial3D.new()
	bmat.albedo_color = Color(0.68, 0.56, 0.24)
	bmat.roughness = 0.48
	_body_mmi.material_override = bmat
	add_child(_body_mmi)

	_cabin_mmi = MultiMeshInstance3D.new()
	var cmm: MultiMesh = MultiMesh.new()
	cmm.transform_format = MultiMesh.TRANSFORM_3D
	var cmesh: BoxMesh = BoxMesh.new()
	cmesh.size = Vector3(1.52, 0.58, 2.2)
	cmm.mesh = cmesh
	cmm.instance_count = count
	_cabin_mmi.multimesh = cmm
	var cmat: StandardMaterial3D = StandardMaterial3D.new()
	cmat.albedo_color = Color(0.14, 0.20, 0.26)
	cmat.roughness = 0.35
	_cabin_mmi.material_override = cmat
	add_child(_cabin_mmi)

	_sync_transforms()


func _process(delta: float) -> void:
	if _agents.is_empty():
		return
	_sim_time += delta
	_sync_transforms()


func _sync_transforms() -> void:
	for i: int in range(_agents.size()):
		var ag: Dictionary = _agents[i]
		var a: Vector2 = ag["a"]
		var b: Vector2 = ag["b"]
		var seg: Vector2 = b - a
		var len_m: float = maxf(1.0, seg.length())
		var t: float = fmod(float(ag["phase"]) + (_sim_time * float(ag["speed"])) / len_m, 1.0)
		var dir: Vector2 = seg / len_m
		var off: Vector2 = compute_lht_offset(dir, float(ag["lane_off"]))
		var pos2: Vector2 = a.lerp(b, t) + off
		var yaw: float = atan2(-dir.x, -dir.y)
		var basis: Basis = Basis(Vector3.UP, yaw)
		var y: float = float(ag["y"])
		_body_mmi.multimesh.set_instance_transform(i, Transform3D(basis, Vector3(pos2.x, y + 0.65, pos2.y)))
		_cabin_mmi.multimesh.set_instance_transform(i, Transform3D(basis, Vector3(pos2.x, y + 1.32, pos2.y)))


func agent_count() -> int:
	return _agents.size()
