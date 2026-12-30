class_name MissionRunner
extends RefCounted

## Phase 8 Starter Mission Runner (strictly fictional 1987 Madras storyline).
## Guides the player across 3 T. Nagar landmarks, sets waypoints, and awards ₹1,500.

const MISSION_ID: String = "tnagar_m01_silk_lantern"
const MISSION_TITLE: String = "Silk Lantern Express"
const REWARD_INR: int = 1500
const TRIGGER_RADIUS_M: float = 8.0

var active: bool = false
var step_index: int = 0
var completed_ids: Array[String] = []
var _steps: Array[Dictionary] = []


func configure_steps(local_steps: Array[Dictionary]) -> void:
	_steps = local_steps


func start_mission() -> void:
	if _steps.is_empty():
		return
	active = true
	step_index = 0
	_publish_current_objective()
	HudState.push_toast("Mission Started: %s" % MISSION_TITLE)


func update_player_pos(pos: Vector3) -> bool:
	if not active or step_index >= _steps.size():
		return false
	var target: Vector3 = _steps[step_index]["pos"]
	var dist: float = Vector2(pos.x - target.x, pos.z - target.z).length()
	if dist <= TRIGGER_RADIUS_M:
		return advance_step()
	return false


func advance_step() -> bool:
	if not active:
		return false
	step_index += 1
	if step_index >= _steps.size():
		active = false
		if not completed_ids.has(MISSION_ID):
			completed_ids.append(MISSION_ID)
		HudState.current.cash += REWARD_INR
		HudState.current.has_custom_waypoint = false
		HudState.current.objective_text = "Free Roam · %s complete!" % MISSION_TITLE
		HudState.push_toast("Mission Passed · +₹%d" % REWARD_INR)
		HudState.mark_dirty()
		return true
	_publish_current_objective()
	HudState.push_toast("Checkpoint reached!")
	return false


func _publish_current_objective() -> void:
	var st: Dictionary = _steps[step_index]
	var target: Vector3 = st["pos"]
	HudState.current.objective_text = "%s (%d/%d): %s" % [
		MISSION_TITLE,
		step_index + 1,
		_steps.size(),
		str(st["label"]),
	]
	HudState.current.has_custom_waypoint = true
	HudState.current.custom_waypoint_x = target.x
	HudState.current.custom_waypoint_y = target.z
	HudState.mark_dirty()
