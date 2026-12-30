extends SceneTree

## Headless Phase 9 verification test (HudWidgets split, audio buses, helicopter/aeroplane).
## Run with: godot --headless --path godot -s res://tests/test_phase9_polish.gd


func _init() -> void:
	var ok: bool = true

	# 1. Audio bus registration
	MarinaAudioManager.ensure_buses_registered()
	for bname: String in MarinaAudioManager.BUS_NAMES:
		if AudioServer.get_bus_index(bname) < 0:
			push_error("Missing audio bus: " + bname)
			ok = false

	# 2. Cheat codes & aircraft setup
	if str(ChennaiAircraft.CHEAT_CODES.get("BUZZ", "")) != "helicopter":
		push_error("Expected BUZZ -> helicopter")
		ok = false
	if str(ChennaiAircraft.CHEAT_CODES.get("ZULU", "")) != "aeroplane":
		push_error("Expected ZULU -> aeroplane")
		ok = false

	var heli: ChennaiAircraft = ChennaiAircraft.new()
	heli.setup("helicopter")
	if heli.display_name() != "Marina Attack Chopper":
		push_error("Unexpected helicopter display name")
		ok = false
	heli.free()

	var plane: ChennaiAircraft = ChennaiAircraft.new()
	plane.setup("aeroplane")
	if plane.display_name() != "Chennai Airbus Skyjet":
		push_error("Unexpected aeroplane display name")
		ok = false
	plane.free()

	# 3. Split HUD scripts load cleanly
	for p: String in [
		"res://ui/hud/hud_widgets.gd",
		"res://ui/hud/hud.gd",
		"res://game/audio_manager.gd",
		"res://world/chennai_aircraft.gd",
	]:
		if load(p) == null:
			push_error("Failed to load script: " + p)
			ok = false

	if ok:
		print("[PASS] test_phase9_polish: split HUD, 4 audio buses, heli/plane controllers ok")
		quit(0)
	else:
		quit(1)
