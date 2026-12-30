class_name TNagarPedestrians
extends Node3D

## Ambient sidewalk pedestrians & patrol police walking at `1.4 m/s` (`units.ts`).
## Batched in just 2 `MultiMeshInstance3D` draw calls (bodies + heads).

const WALK_SPEED_MPS: float = TNagarConstants.WALK_SPEED_MPS
const PATROL_ALERT_M: float = 28.0

var _agents: Array[Dictionary] = []
var _body_mmi: MultiMeshInstance3D
var _head_mmi: MultiMeshInstance3D
var _sim_time: float = 0.0
var _player_ref: Node3D


func build_from_roads(
	roads: Array[Dictionary],
	origin_m: Vector2,
	player_ref: Node3D = null,
	max_peds: int = 40
) -> void:
	_player_ref = player_ref
	_agents.clear()
	for rd: Dictionary in roads:
		if _agents.size() >= max_peds:
			break
		var pts: PackedVector2Array = rd["points"]
		if pts.size() < 2:
			continue
		var p0: Vector2 = pts[0] - origin_m
		var p1: Vector2 = pts[pts.size() - 1] - origin_m
		if p0.distance_to(p1) < 12.0:
			continue
		var half_w: float = maxf(2.5, float(rd.get("width_meters", 8.0)) * 0.5)
		var dir: Vector2 = (p1 - p0).normalized()
		var side: float = -1.0 if _agents.size() % 2 == 0 else 1.0
		var edge_off: Vector2 = Vector2(dir.y, -dir.x) * ((half_w + 1.1) * side)
		var is_police: bool = _agents.size() < 4 and str(rd.get("road_class", "")) == "arterial"
		_agents.append({
			"a": p0 + edge_off,
			"b": p1 + edge_off,
			"y": TNagarMeshBuilder.road_y_for_class(str(rd.get("road_class", "local"))),
			"speed": WALK_SPEED_MPS * (1.25 if is_police else 1.0),
			"phase": float(_agents.size()) * 0.13,
			"is_police": is_police,
		})

	var count: int = _agents.size()
	if count == 0:
		return

	_body_mmi = MultiMeshInstance3D.new()
	var bmm: MultiMesh = MultiMesh.new()
	bmm.transform_format = MultiMesh.TRANSFORM_3D
	bmm.use_colors = true
	var bc: CapsuleMesh = CapsuleMesh.new()
	bc.radius = 0.22
	bc.height = 1.32
	bmm.mesh = bc
	bmm.instance_count = count
	_body_mmi.multimesh = bmm
	var bmat: StandardMaterial3D = StandardMaterial3D.new()
	bmat.vertex_color_use_as_albedo = true
	bmat.roughness = 0.85
	_body_mmi.material_override = bmat
	add_child(_body_mmi)

	_head_mmi = MultiMeshInstance3D.new()
	var hmm: MultiMesh = MultiMesh.new()
	hmm.transform_format = MultiMesh.TRANSFORM_3D
	var hs: SphereMesh = SphereMesh.new()
	hs.radius = 0.15
	hs.height = 0.30
	hmm.mesh = hs
	hmm.instance_count = count
	_head_mmi.multimesh = hmm
	var hmat: StandardMaterial3D = StandardMaterial3D.new()
	hmat.albedo_color = Color(0.56, 0.42, 0.32)
	hmat.roughness = 0.78
	_head_mmi.material_override = hmat
	add_child(_head_mmi)

	var civilian_pal: Array[Color] = [
		Color(0.75, 0.68, 0.56),
		Color(0.24, 0.48, 0.52),
		Color(0.68, 0.34, 0.28),
		Color(0.45, 0.52, 0.36),
	]
	for i: int in range(count):
		var ag: Dictionary = _agents[i]
		var col: Color = MarinaThemeLoader.COLOR_SEA_BLUE if bool(ag["is_police"]) else civilian_pal[i % civilian_pal.size()]
		_body_mmi.multimesh.set_instance_color(i, col)

	_sync_transforms()


func _process(delta: float) -> void:
	if _agents.is_empty():
		return
	_sim_time += delta
	_sync_transforms()


func _sync_transforms() -> void:
	var wanted_alert: bool = false
	var check_police: bool = _player_ref != null and HudState.current.wanted_level > 0
	for i: int in range(_agents.size()):
		var ag: Dictionary = _agents[i]
		var a: Vector2 = ag["a"]
		var b: Vector2 = ag["b"]
		var len_m: float = maxf(1.0, a.distance_to(b))
		var ping: float = fmod(float(ag["phase"]) + (_sim_time * float(ag["speed"])) / len_m, 2.0)
		var t: float = ping if ping <= 1.0 else (2.0 - ping)
		var pos2: Vector2 = a.lerp(b, t)
		var y: float = float(ag["y"])
		_body_mmi.multimesh.set_instance_transform(i, Transform3D(Basis.IDENTITY, Vector3(pos2.x, y + 0.66, pos2.y)))
		_head_mmi.multimesh.set_instance_transform(i, Transform3D(Basis.IDENTITY, Vector3(pos2.x, y + 1.48, pos2.y)))
		if check_police and bool(ag["is_police"]):
			var d: float = Vector2(_player_ref.global_position.x - pos2.x, _player_ref.global_position.z - pos2.y).length()
			if d <= PATROL_ALERT_M:
				wanted_alert = true
	if wanted_alert and HudState.current.wanted_phase != "active":
		HudState.current.wanted_phase = "active"
		HudState.mark_dirty()


func agent_count() -> int:
	return _agents.size()
