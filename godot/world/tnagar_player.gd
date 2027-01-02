class_name TNagarPlayer
extends CharacterBody3D

## Playable Phase 4 T. Nagar character (1.65 m tall, 0.31 m radius) using InputMap actions only.
## Includes smooth third-person SpringArm3D chase camera and live HudState publishing.

const MOUSE_SENS: float = 0.0032
const KEY_TURN_RATE: float = 2.0

var _yaw_pivot: Node3D
var _spring_arm: SpringArm3D
var _camera: Camera3D
var _hotspots: Array[Dictionary] = []
var _vehicles: Array[TNagarVehicle] = []
var _active_vehicle: TNagarVehicle = null
var _active_hotspot: Dictionary = {}
var _street_name: String = "Usman Road"


func configure(hotspots: Array[Dictionary], spawn_street: String, vehicles: Array[TNagarVehicle] = []) -> void:
	_hotspots = hotspots
	_street_name = spawn_street
	_vehicles = vehicles


func _ready() -> void:
	floor_max_angle = deg_to_rad(45.0)
	floor_snap_length = TNagarConstants.KERB_STEP_M

	var col: CollisionShape3D = CollisionShape3D.new()
	var cap: CapsuleShape3D = CapsuleShape3D.new()
	cap.radius = TNagarConstants.HUMAN_RADIUS_M
	cap.height = TNagarConstants.HUMAN_HEIGHT_M
	col.shape = cap
	col.position.y = TNagarConstants.HUMAN_HEIGHT_M * 0.5
	add_child(col)

	var glb_hero: Node3D = GlbModelLoader.load_grounded_glb(
		GlbModelLoader.PLAYER_GLB,
		TNagarConstants.HUMAN_HEIGHT_M,
		1.2,
		180.0
	)
	if glb_hero != null:
		add_child(glb_hero)
	else:
		var body_mesh: MeshInstance3D = MeshInstance3D.new()
		var bm: CapsuleMesh = CapsuleMesh.new()
		bm.radius = TNagarConstants.HUMAN_RADIUS_M
		bm.height = TNagarConstants.HUMAN_HEIGHT_M
		body_mesh.mesh = bm
		body_mesh.position.y = TNagarConstants.HUMAN_HEIGHT_M * 0.5
		var mat: StandardMaterial3D = StandardMaterial3D.new()
		mat.albedo_color = MarinaThemeLoader.COLOR_AMBER
		mat.roughness = 0.65
		body_mesh.material_override = mat
		add_child(body_mesh)

	_yaw_pivot = Node3D.new()
	_yaw_pivot.position.y = TNagarConstants.EYE_HEIGHT_M
	add_child(_yaw_pivot)

	_spring_arm = SpringArm3D.new()
	_spring_arm.spring_length = 6.2
	_spring_arm.margin = 0.35
	_spring_arm.rotation.x = deg_to_rad(-16.0)
	_yaw_pivot.add_child(_spring_arm)

	_camera = Camera3D.new()
	_camera.current = true
	_camera.fov = 62.0
	_camera.near = 0.2
	_camera.far = 900.0
	_spring_arm.add_child(_camera)


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		var mm: InputEventMouseMotion = event as InputEventMouseMotion
		rotation.y -= mm.relative.x * MOUSE_SENS
		_spring_arm.rotation.x = clampf(_spring_arm.rotation.x - mm.relative.y * MOUSE_SENS, deg_to_rad(-55.0), deg_to_rad(25.0))
	elif event.is_action_pressed("fire") and get_viewport().gui_get_focus_owner() == null:
		if Input.mouse_mode != Input.MOUSE_MODE_CAPTURED:
			Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif event.is_action_pressed("interact"):
		if _active_vehicle != null:
			_exit_vehicle()
		else:
			var near_v: TNagarVehicle = _find_nearest_vehicle()
			if near_v != null:
				_enter_vehicle(near_v)
			elif not _active_hotspot.is_empty():
				_interact_hotspot()


func _physics_process(delta: float) -> void:
	if _active_vehicle != null:
		global_position = _active_vehicle.global_position
		return
	var move_in: Vector2 = Input.get_vector("move_left", "move_right", "move_up", "move_down")
	var basis_yaw: Basis = global_transform.basis
	var wish: Vector3 = (basis_yaw.x * move_in.x + basis_yaw.z * move_in.y)
	if wish.length_squared() > 1.0:
		wish = wish.normalized()

	var sprinting: bool = Input.is_action_pressed("sprint")
	var target_speed: float = TNagarConstants.SPRINT_SPEED_MPS if sprinting else TNagarConstants.JOG_SPEED_MPS
	velocity.x = lerpf(velocity.x, wish.x * target_speed, clampf(10.0 * delta, 0.0, 1.0))
	velocity.z = lerpf(velocity.z, wish.z * target_speed, clampf(10.0 * delta, 0.0, 1.0))

	if not is_on_floor():
		velocity.y -= TNagarConstants.GRAVITY_MPS2 * delta
	elif Input.is_action_just_pressed("handbrake"):
		velocity.y = TNagarConstants.JUMP_VELOCITY_MPS

	move_and_slide()
	_update_hotspot_and_hud()


func _interact_hotspot() -> void:
	var kind: String = str(_active_hotspot.get("kind", ""))
	if kind == "tea_stall" or kind == "safehouse":
		HudState.current.health = HudState.current.max_health
		if kind == "safehouse":
			HudState.current.wanted_level = 0
		HudState.push_toast("%s · Health restored!" % str(_active_hotspot.get("label", "Safehouse")))
	else:
		HudState.push_toast("%s" % str(_active_hotspot.get("label", "Location")))
	HudState.mark_dirty()


func _find_nearest_vehicle() -> TNagarVehicle:
	var best: TNagarVehicle = null
	var best_d2: float = 16.0  # 4.0 m enter radius
	for v: TNagarVehicle in _vehicles:
		var d2: float = Vector2(global_position.x - v.global_position.x, global_position.z - v.global_position.z).length_squared()
		if d2 <= best_d2:
			best_d2 = d2
			best = v
	return best


func _enter_vehicle(v: TNagarVehicle) -> void:
	_active_vehicle = v
	visible = false
	v.set_occupied(true)
	HudState.push_toast("Driving %s · Press F to exit" % v.display_name())
	HudState.mark_dirty()


func _exit_vehicle() -> void:
	if _active_vehicle == null:
		return
	var v: TNagarVehicle = _active_vehicle
	var exit_pos: Vector3 = v.get_exit_position_lht()
	v.set_occupied(false)
	_active_vehicle = null
	global_position = exit_pos
	velocity = Vector3.ZERO
	visible = true
	_camera.current = true
	HudState.current.in_vehicle = false
	HudState.current.vehicle_name = ""
	HudState.current.vehicle_speed_kmh = 0
	HudState.mark_dirty()


func _update_hotspot_and_hud() -> void:
	_active_hotspot = {}
	var best_d2: float = 16.0  # 4.0 m trigger radius
	for hs: Dictionary in _hotspots:
		var hp: Vector3 = hs["pos"]
		var d2: float = Vector2(global_position.x - hp.x, global_position.z - hp.z).length_squared()
		if d2 <= best_d2:
			best_d2 = d2
			_active_hotspot = hs

	var near_v: TNagarVehicle = _find_nearest_vehicle()
	var snap: HudSnapshot = HudState.current
	snap.player_x = global_position.x
	snap.player_y = global_position.z
	snap.player_angle = rotation.y
	snap.in_vehicle = false
	snap.vehicle_speed_kmh = roundi(Vector2(velocity.x, velocity.z).length() * 3.6)
	snap.district_label = "%s · %s" % [TNagarConstants.DISTRICT_EN, _street_name]
	if near_v != null:
		snap.nearby_prompt = "Press F · Drive %s" % near_v.display_name()
	elif not _active_hotspot.is_empty():
		snap.nearby_prompt = "%s · %s" % [str(_active_hotspot.get("label", "")), str(_active_hotspot.get("prompt", ""))]
	else:
		snap.nearby_prompt = ""
	HudState.mark_dirty()
