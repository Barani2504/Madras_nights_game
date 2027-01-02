class_name TNagarVehicle
extends CharacterBody3D

## Drivable Phase 5 T. Nagar vehicle (1 Godot unit = 1 metre, LHT exit).
## Uses composite gl_compatibility meshes with visible driver/rider seated inside.

const MOUSE_SENS: float = 0.003

var type_id: String = "auto_rickshaw"
var spec: Dictionary = {}
var occupied: bool = false
var forward_speed_mps: float = 0.0
var hp_pct: int = 100

var _visual_root: Node3D
var _rider_mesh: MeshInstance3D
var _spring_arm: SpringArm3D
var _camera: Camera3D


func setup(p_type_id: String) -> void:
	type_id = p_type_id
	spec = VehicleCatalog.get_spec(type_id)


func _ready() -> void:
	if spec.is_empty():
		spec = VehicleCatalog.get_spec(type_id)
	var len_m: float = float(spec["length_m"])
	var wid_m: float = float(spec["width_m"])
	var h_m: float = float(spec["height_m"])
	var w_rad: float = float(spec["wheel_radius_m"])

	floor_max_angle = deg_to_rad(35.0)
	floor_snap_length = 0.25

	var col: CollisionShape3D = CollisionShape3D.new()
	var box: BoxShape3D = BoxShape3D.new()
	box.size = Vector3(wid_m, h_m, len_m)
	col.shape = box
	col.position.y = h_m * 0.5
	add_child(col)

	_visual_root = Node3D.new()
	add_child(_visual_root)

	var glb_id: String = str(GlbModelLoader.VEHICLE_GLBS.get(type_id, ""))
	var glb_node: Node3D = (
		GlbModelLoader.load_grounded_glb(glb_id, h_m, len_m * 1.12, 180.0)
		if not glb_id.is_empty()
		else null
	)
	if glb_node != null:
		_visual_root.add_child(glb_node)
	else:
		var body_mat: StandardMaterial3D = StandardMaterial3D.new()
		body_mat.albedo_color = spec["body_color"]
		body_mat.roughness = 0.42
		body_mat.metallic = 0.25

		var chassis: MeshInstance3D = MeshInstance3D.new()
		var cm: BoxMesh = BoxMesh.new()
		cm.size = Vector3(wid_m, h_m * 0.52, len_m)
		chassis.mesh = cm
		chassis.position.y = w_rad + h_m * 0.24
		chassis.material_override = body_mat
		_visual_root.add_child(chassis)

		if str(spec["category"]) != "two_wheeler":
			var cabin: MeshInstance3D = MeshInstance3D.new()
			var cbm: BoxMesh = BoxMesh.new()
			cbm.size = Vector3(wid_m * 0.90, h_m * 0.44, len_m * 0.58)
			cabin.mesh = cbm
			cabin.position = Vector3(0.0, w_rad + h_m * 0.68, -len_m * 0.06)
			var rmat: StandardMaterial3D = StandardMaterial3D.new()
			rmat.albedo_color = spec["roof_color"]
			rmat.roughness = 0.50
			cabin.material_override = rmat
			_visual_root.add_child(cabin)

		_add_wheels(wid_m, len_m, w_rad)
		_add_lights(wid_m, len_m, w_rad + h_m * 0.28)
	_add_rider(h_m)

	var pivot: Node3D = Node3D.new()
	pivot.position.y = h_m + 0.6
	add_child(pivot)
	_spring_arm = SpringArm3D.new()
	_spring_arm.spring_length = maxf(6.5, len_m * 2.1)
	_spring_arm.margin = 0.4
	_spring_arm.rotation.x = deg_to_rad(-14.0)
	pivot.add_child(_spring_arm)
	_camera = Camera3D.new()
	_camera.fov = 66.0
	_camera.near = 0.25
	_camera.far = 950.0
	_camera.current = false
	_spring_arm.add_child(_camera)


func _add_wheels(wid_m: float, len_m: float, w_rad: float) -> void:
	var wmat: StandardMaterial3D = StandardMaterial3D.new()
	wmat.albedo_color = Color(0.08, 0.09, 0.10)
	wmat.roughness = 0.88
	var wmesh: CylinderMesh = CylinderMesh.new()
	wmesh.top_radius = w_rad
	wmesh.bottom_radius = w_rad
	wmesh.height = 0.22
	var is_two: bool = str(spec["category"]) == "two_wheeler"
	var xs: Array[float] = []
	if is_two:
		xs.append(0.0)
	else:
		xs.append(-wid_m * 0.48)
		xs.append(wid_m * 0.48)
	var zs: Array[float] = [-len_m * 0.34, len_m * 0.34]
	for x: float in xs:
		for z: float in zs:
			var wm: MeshInstance3D = MeshInstance3D.new()
			wm.mesh = wmesh
			wm.rotation_degrees.z = 90.0
			wm.position = Vector3(x, w_rad, z)
			wm.material_override = wmat
			_visual_root.add_child(wm)


func _add_lights(wid_m: float, len_m: float, ly: float) -> void:
	var head_mat: StandardMaterial3D = StandardMaterial3D.new()
	head_mat.albedo_color = MarinaThemeLoader.COLOR_AMBER
	head_mat.emission_enabled = true
	head_mat.emission = MarinaThemeLoader.COLOR_AMBER
	head_mat.emission_energy_multiplier = 1.2
	var tail_mat: StandardMaterial3D = StandardMaterial3D.new()
	tail_mat.albedo_color = MarinaThemeLoader.COLOR_CORAL
	tail_mat.emission_enabled = true
	tail_mat.emission = MarinaThemeLoader.COLOR_CORAL
	tail_mat.emission_energy_multiplier = 1.1
	var lm: BoxMesh = BoxMesh.new()
	lm.size = Vector3(0.26, 0.14, 0.08)
	for sx: float in [-1.0, 1.0]:
		var hl: MeshInstance3D = MeshInstance3D.new()
		hl.mesh = lm
		hl.position = Vector3(sx * wid_m * 0.32, ly, -len_m * 0.50)
		hl.material_override = head_mat
		_visual_root.add_child(hl)
		var tl: MeshInstance3D = MeshInstance3D.new()
		tl.mesh = lm
		tl.position = Vector3(sx * wid_m * 0.32, ly, len_m * 0.50)
		tl.material_override = tail_mat
		_visual_root.add_child(tl)


func _add_rider(h_m: float) -> void:
	_rider_mesh = MeshInstance3D.new()
	var cap: CapsuleMesh = CapsuleMesh.new()
	cap.radius = 0.24
	cap.height = 1.15
	_rider_mesh.mesh = cap
	_rider_mesh.position = Vector3(0.0, h_m * 0.72, 0.0)
	var rmat: StandardMaterial3D = StandardMaterial3D.new()
	rmat.albedo_color = MarinaThemeLoader.COLOR_AMBER
	_rider_mesh.material_override = rmat
	_rider_mesh.visible = false
	_visual_root.add_child(_rider_mesh)


func set_occupied(on: bool) -> void:
	occupied = on
	_rider_mesh.visible = on
	if _camera != null:
		_camera.current = on
	if not on:
		forward_speed_mps = lerpf(forward_speed_mps, 0.0, 0.65)


func get_exit_position_lht() -> Vector3:
	var half_w: float = float(spec["width_m"]) * 0.5 + 1.05
	var pos: Vector3 = global_position if is_inside_tree() else position
	var b: Basis = global_transform.basis if is_inside_tree() else transform.basis
	return pos + b.x * (-half_w) + Vector3(0.0, 0.25, 0.0)


func display_name() -> String:
	return str(spec.get("display_name", "Vehicle"))


func _physics_process(delta: float) -> void:
	if occupied:
		var throttle: float = Input.get_axis("move_down", "move_up")
		var steer: float = Input.get_axis("move_right", "move_left")
		var boost: float = 1.35 if Input.is_action_pressed("sprint") else 1.0
		var max_mps: float = (float(spec["top_speed_kmh"]) / 3.6) * boost
		if throttle > 0.05:
			forward_speed_mps = minf(max_mps, forward_speed_mps + float(spec["accel_mps2"]) * throttle * boost * delta)
		elif throttle < -0.05:
			forward_speed_mps = maxf(-max_mps * 0.35, forward_speed_mps + float(spec["brake_mps2"]) * throttle * delta)
		else:
			forward_speed_mps = move_toward(forward_speed_mps, 0.0, 4.0 * delta)
		if Input.is_action_pressed("handbrake"):
			forward_speed_mps = move_toward(forward_speed_mps, 0.0, 12.0 * delta)

		var steer_scale: float = clampf(absf(forward_speed_mps) / 6.0, 0.0, 1.0)
		var dir_sign: float = 1.0 if forward_speed_mps >= 0.0 else -1.0
		rotation.y += steer * float(spec["turn_rate"]) * steer_scale * dir_sign * delta
		if bool(spec["can_lean"]):
			_visual_root.rotation.z = lerpf(_visual_root.rotation.z, steer * steer_scale * 0.30, clampf(8.0 * delta, 0.0, 1.0))

		var fwd: Vector3 = -global_transform.basis.z
		velocity.x = fwd.x * forward_speed_mps
		velocity.z = fwd.z * forward_speed_mps
		_publish_hud(max_mps)
	else:
		forward_speed_mps = move_toward(forward_speed_mps, 0.0, 6.0 * delta)
		velocity.x = 0.0
		velocity.z = 0.0

	if not is_on_floor():
		velocity.y -= TNagarConstants.GRAVITY_MPS2 * delta
	move_and_slide()


func _publish_hud(max_mps: float) -> void:
	var snap: HudSnapshot = HudState.current
	var kmh: float = absf(forward_speed_mps) * 3.6
	var ratio: float = clampf(absf(forward_speed_mps) / maxf(1.0, max_mps), 0.0, 1.0)
	snap.in_vehicle = true
	snap.vehicle_name = display_name()
	snap.vehicle_speed_kmh = roundi(kmh)
	snap.vehicle_hp_pct = hp_pct
	snap.vehicle_rpm_pct = clampf(0.16 + fmod(ratio * 5.0, 1.0) * 0.72, 0.0, 0.98)
	snap.vehicle_gear = "N" if kmh < 1.0 else ("R" if forward_speed_mps < -0.5 else str(mini(5, 1 + int(ratio * 4.5))))
	snap.player_x = global_position.x
	snap.player_y = global_position.z
	snap.player_angle = rotation.y
	HudState.mark_dirty()
