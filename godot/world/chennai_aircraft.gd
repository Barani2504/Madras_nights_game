class_name ChennaiAircraft
extends CharacterBody3D

## Phase 9 Flyable Helicopter & Aeroplane Controller (1 Godot unit = 1 metre).
## Ported from `src/game/world/chennaiAircraft.ts` (`BUZZ` chopper / `ZULU` skyjet).

const CHEAT_CODES: Dictionary = {
	"BUZZ": "helicopter",
	"ZING": "helicopter",
	"LYNX": "helicopter",
	"ZULU": "aeroplane",
	"BLITZ": "aeroplane",
	"VULT": "aeroplane",
}

var kind: String = "helicopter"
var occupied: bool = false
var _rotor_main: Node3D
var _rotor_tail: Node3D
var _propeller: Node3D
var _glb_spinners: Array[Node3D] = []
var _camera: Camera3D
var _spring_arm: SpringArm3D
var _forward_speed: float = 0.0


func setup(p_kind: String) -> void:
	kind = "aeroplane" if p_kind == "aeroplane" else "helicopter"


func display_name() -> String:
	return "Chennai Airbus Skyjet" if kind == "aeroplane" else "Marina Attack Chopper"


func _ready() -> void:
	var col: CollisionShape3D = CollisionShape3D.new()
	var box: BoxShape3D = BoxShape3D.new()
	box.size = Vector3(3.2, 2.8, 8.6) if kind == "helicopter" else Vector3(11.0, 3.0, 9.5)
	col.shape = box
	col.position.y = 1.4
	add_child(col)

	var glb_id: String = str(GlbModelLoader.AIRCRAFT_GLBS.get(kind, ""))
	var target_h: float = 3.2 if kind == "aeroplane" else 3.0
	var max_fp: float = 13.0 if kind == "aeroplane" else 11.0
	var glb_ac: Node3D = GlbModelLoader.load_grounded_glb(glb_id, target_h, max_fp, 180.0)
	if glb_ac != null:
		add_child(glb_ac)
		_glb_spinners = GlbModelLoader.find_spinning_nodes(glb_ac, ["rotor", "blade", "prop", "helice"])
	else:
		var hull_mat: StandardMaterial3D = StandardMaterial3D.new()
		hull_mat.albedo_color = MarinaThemeLoader.COLOR_SEA_BLUE if kind == "aeroplane" else Color(0.20, 0.26, 0.30)
		hull_mat.roughness = 0.42
		hull_mat.metallic = 0.35

		var fuse: MeshInstance3D = MeshInstance3D.new()
		var fm: BoxMesh = BoxMesh.new()
		fm.size = Vector3(2.2, 1.8, 7.6) if kind == "helicopter" else Vector3(2.4, 2.1, 9.0)
		fuse.mesh = fm
		fuse.position.y = 1.4
		fuse.material_override = hull_mat
		add_child(fuse)

		if kind == "helicopter":
			_build_heli_rotors(hull_mat)
		else:
			_build_plane_wings_and_prop(hull_mat)

	var pivot: Node3D = Node3D.new()
	pivot.position.y = 3.2
	add_child(pivot)
	_spring_arm = SpringArm3D.new()
	_spring_arm.spring_length = 16.0 if kind == "aeroplane" else 12.5
	_spring_arm.margin = 0.5
	_spring_arm.rotation.x = deg_to_rad(-16.0)
	pivot.add_child(_spring_arm)
	_camera = Camera3D.new()
	_camera.fov = 68.0
	_camera.near = 0.3
	_camera.far = 1400.0
	_camera.current = false
	_spring_arm.add_child(_camera)


func _build_heli_rotors(mat: StandardMaterial3D) -> void:
	var tail: MeshInstance3D = MeshInstance3D.new()
	var tm: BoxMesh = BoxMesh.new()
	tm.size = Vector3(0.45, 0.45, 4.8)
	tail.mesh = tm
	tail.position = Vector3(0.0, 1.6, 5.2)
	tail.material_override = mat
	add_child(tail)

	var blade_mat: StandardMaterial3D = StandardMaterial3D.new()
	blade_mat.albedo_color = MarinaThemeLoader.COLOR_AMBER
	_rotor_main = Node3D.new()
	_rotor_main.position = Vector3(0.0, 2.65, 0.0)
	for ang: float in [0.0, 90.0]:
		var bl: MeshInstance3D = MeshInstance3D.new()
		var bm: BoxMesh = BoxMesh.new()
		bm.size = Vector3(9.6, 0.08, 0.38)
		bl.mesh = bm
		bl.rotation_degrees.y = ang
		bl.material_override = blade_mat
		_rotor_main.add_child(bl)
	add_child(_rotor_main)

	_rotor_tail = Node3D.new()
	_rotor_tail.position = Vector3(0.32, 1.8, 7.2)
	var tbl: MeshInstance3D = MeshInstance3D.new()
	var tbm: BoxMesh = BoxMesh.new()
	tbm.size = Vector3(0.08, 1.8, 0.22)
	tbl.mesh = tbm
	tbl.material_override = blade_mat
	_rotor_tail.add_child(tbl)
	add_child(_rotor_tail)


func _build_plane_wings_and_prop(mat: StandardMaterial3D) -> void:
	var wing: MeshInstance3D = MeshInstance3D.new()
	var wm: BoxMesh = BoxMesh.new()
	wm.size = Vector3(12.4, 0.22, 2.1)
	wing.mesh = wm
	wing.position = Vector3(0.0, 1.35, -0.4)
	wing.material_override = mat
	add_child(wing)

	var pmat: StandardMaterial3D = StandardMaterial3D.new()
	pmat.albedo_color = MarinaThemeLoader.COLOR_AMBER
	_propeller = Node3D.new()
	_propeller.position = Vector3(0.0, 1.4, -4.7)
	var pb: MeshInstance3D = MeshInstance3D.new()
	var pbm: BoxMesh = BoxMesh.new()
	pbm.size = Vector3(2.8, 0.20, 0.08)
	pb.mesh = pbm
	pb.material_override = pmat
	_propeller.add_child(pb)
	add_child(_propeller)


func set_occupied(on: bool) -> void:
	occupied = on
	if _camera != null:
		_camera.current = on


func _physics_process(delta: float) -> void:
	var spin_rate: float = 28.0 if occupied else 4.0
	if _rotor_main != null:
		_rotor_main.rotation.y += spin_rate * delta
	if _rotor_tail != null:
		_rotor_tail.rotation.x += spin_rate * 1.6 * delta
	if _propeller != null:
		_propeller.rotation.z += spin_rate * 1.8 * delta
	for sp: Node3D in _glb_spinners:
		if kind == "helicopter":
			sp.rotation.y += spin_rate * delta
		else:
			sp.rotation.z += spin_rate * 1.8 * delta

	if not occupied:
		if not is_on_floor():
			velocity = Vector3(0.0, -6.0, 0.0)
			move_and_slide()
		return

	var fwd_in: float = Input.get_axis("move_down", "move_up")
	var turn_in: float = Input.get_axis("move_right", "move_left")
	var climb: float = (1.0 if Input.is_action_pressed("handbrake") else 0.0) - (1.0 if Input.is_action_pressed("sprint") else 0.0)

	if kind == "helicopter":
		rotation.y += turn_in * 1.5 * delta
		_forward_speed = lerpf(_forward_speed, fwd_in * 38.0, clampf(4.0 * delta, 0.0, 1.0))
		var fwd: Vector3 = -global_transform.basis.z
		velocity = fwd * _forward_speed + Vector3(0.0, climb * 16.0, 0.0)
	else:
		rotation.y += turn_in * 1.15 * delta
		_forward_speed = clampf(_forward_speed + fwd_in * 24.0 * delta, 18.0, 78.0)
		var fwd_p: Vector3 = -global_transform.basis.z
		velocity = fwd_p * _forward_speed + Vector3(0.0, climb * 18.0, 0.0)

	move_and_slide()
	if global_position.y < 0.0:
		global_position.y = 0.0

	var snap: HudSnapshot = HudState.current
	snap.in_vehicle = true
	snap.vehicle_name = display_name()
	snap.vehicle_speed_kmh = roundi(Vector2(velocity.x, velocity.z).length() * 3.6)
	snap.vehicle_gear = "AIR %dm" % roundi(global_position.y)
	snap.player_x = global_position.x
	snap.player_y = global_position.z
	snap.player_angle = rotation.y
	HudState.mark_dirty()
