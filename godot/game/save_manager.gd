class_name SaveManager
extends RefCounted

## Phase 8 Multi-Slot Save/Load Persistence (`user://` JSON, schema version = 4).
## Matches `CURRENT_SAVE_VERSION = 4` & slot names in `src/game/save.ts`.

const SAVE_VERSION: int = 4
const SLOTS: Array[String] = ["slot_1", "slot_2", "slot_3", "autosave"]


static func slot_path(slot_id: String) -> String:
	return "user://marina_nights_%s.json" % slot_id


static func save_slot(slot_id: String, state: Dictionary) -> bool:
	var envelope: Dictionary = {
		"version": SAVE_VERSION,
		"slot_id": slot_id,
		"saved_at": Time.get_datetime_string_from_system(true),
		"data": {
			"district": str(state.get("district", "T. Nagar")),
			"period": str(state.get("period", "1987")),
			"cash": int(state.get("cash", 0)),
			"health": int(state.get("health", 100)),
			"wanted_level": clampi(int(state.get("wanted_level", 0)), 0, 5),
			"player_x": float(state.get("player_x", 0.0)),
			"player_z": float(state.get("player_z", 0.0)),
			"completed_missions": state.get("completed_missions", []),
		},
	}
	var f: FileAccess = FileAccess.open(slot_path(slot_id), FileAccess.WRITE)
	if f == null:
		push_warning("SaveManager: failed to open '%s' for write" % slot_path(slot_id))
		return false
	f.store_string(JSON.stringify(envelope, "\t"))
	f.close()
	return true


static func load_slot(slot_id: String) -> Dictionary:
	var path: String = slot_path(slot_id)
	if not FileAccess.file_exists(path):
		return {}
	var f: FileAccess = FileAccess.open(path, FileAccess.READ)
	if f == null:
		return {}
	var raw: Variant = JSON.parse_string(f.get_as_text())
	f.close()
	if typeof(raw) != TYPE_DICTIONARY:
		return {}
	return raw as Dictionary


static func has_slot(slot_id: String) -> bool:
	return FileAccess.file_exists(slot_path(slot_id))


static func delete_slot(slot_id: String) -> bool:
	var path: String = slot_path(slot_id)
	if not FileAccess.file_exists(path):
		return false
	var err: Error = DirAccess.remove_absolute(ProjectSettings.globalize_path(path))
	return err == OK


static func list_slots() -> Array[Dictionary]:
	var out: Array[Dictionary] = []
	for sid: String in SLOTS:
		var env: Dictionary = load_slot(sid)
		out.append({
			"slot_id": sid,
			"exists": not env.is_empty(),
			"saved_at": str(env.get("saved_at", "")),
			"version": int(env.get("version", 0)),
		})
	return out
