extends SceneTree

## Headless Phase 8 verification test (multi-slot SaveManager, WantedSystem, MissionRunner).
## Run with: godot --headless --path godot -s res://tests/test_phase8_systems.gd


func _init() -> void:
	var ok: bool = true

	# 1. SaveManager save / load / version / delete round-trip
	var test_slot: String = "phase8_unit_test"
	var saved: bool = SaveManager.save_slot(test_slot, {
		"district": "T. Nagar",
		"period": "1987",
		"cash": 2750,
		"health": 90,
		"wanted_level": 2,
		"player_x": 12.5,
		"player_z": -44.0,
		"completed_missions": ["tnagar_m01_silk_lantern"],
	})
	if not saved:
		push_error("SaveManager.save_slot failed")
		ok = false
	var loaded: Dictionary = SaveManager.load_slot(test_slot)
	if int(loaded.get("version", 0)) != SaveManager.SAVE_VERSION:
		push_error("Save schema version mismatch")
		ok = false
	var ldata: Dictionary = loaded.get("data", {})
	if int(ldata.get("cash", 0)) != 2750:
		push_error("Loaded cash mismatch")
		ok = false
	SaveManager.delete_slot(test_slot)

	# 2. WantedSystem transitions clear -> active -> cooldown -> clear
	var w: WantedSystem = WantedSystem.new()
	w.add_heat(2)
	if w.level != 2 or w.phase != "active":
		push_error("WantedSystem failed to activate")
		ok = false
	w.begin_evasion()
	w.step(13.0)
	if w.level != 1:
		push_error("WantedSystem cooldown did not decrement star")
		ok = false
	w.clear_heat()
	if w.level != 0 or w.phase != "clear":
		push_error("WantedSystem clear_heat failed")
		ok = false

	# 3. MissionRunner progression & reward
	var mr: MissionRunner = MissionRunner.new()
	mr.configure_steps([
		{"label": "Step 1", "pos": Vector3(0.0, 0.0, 0.0)},
		{"label": "Step 2", "pos": Vector3(50.0, 0.0, 0.0)},
	])
	var start_cash: int = HudState.current.cash
	mr.start_mission()
	mr.update_player_pos(Vector3(1.0, 0.0, 1.0))
	var passed: bool = mr.update_player_pos(Vector3(51.0, 0.0, 0.0))
	if not passed or HudState.current.cash != start_cash + MissionRunner.REWARD_INR:
		push_error("MissionRunner failed to award ₹%d on completion" % MissionRunner.REWARD_INR)
		ok = false

	if ok:
		print("[PASS] test_phase8_systems: SaveManager v4, WantedSystem, MissionRunner ok")
		quit(0)
	else:
		quit(1)
