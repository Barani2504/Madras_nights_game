class_name HudSnapshot
extends Resource

## Typed HUD snapshot ported faithfully from `src/game/types.ts` (`HudSnapshot`).
## Simulation emits this resource via `HudState.snapshot_changed` at 12.5 Hz.
## UI nodes ONLY read this resource and never reach into game objects.

@export var health: float = 100.0
@export var max_health: float = 100.0
@export var armour: float = 50.0
@export var max_armour: float = 100.0
@export var cash: int = 150

@export_range(0, 5) var wanted_level: int = 0
@export_range(0.0, 1.0) var wanted_cooldown_pct: float = 0.0
@export var wanted_phase: String = "clear" # clear | dispatching | pursuit | searching | evading
@export_range(0.0, 1.0) var arrest_progress: float = 0.0
@export var vehicle_hidden_from_police: bool = false
@export var player_hidden: bool = false
@export var active_hideout_name: String = ""
@export var hideout_compromised: bool = false
@export var hideout_vehicle_too_large: bool = false

@export var weapon: String = "fists" # fists | pipe | pistol | smg | shotgun | molotov | grenade
@export var weapon_label: String = "Fists"
@export var unlocked_weapons: PackedStringArray = PackedStringArray(["fists"])

@export var district: String = "marina"
@export var district_label: String = "Marina Beach"

@export var in_vehicle: bool = false
@export var vehicle_name: String = ""
@export var vehicle_speed_kmh: float = 0.0
@export_range(0.0, 100.0) var vehicle_hp_pct: float = 100.0
@export_range(0.0, 1.0) var vehicle_rpm_pct: float = 0.0
@export var vehicle_gear: String = "N"
@export var vehicle_redline: bool = false
@export var vehicle_steer: float = 0.0
@export var vehicle_braking: bool = false
@export var vehicle_handbrake: bool = false
@export var vehicle_drifting: bool = false
@export var vehicle_is_boat: bool = false

@export var nearby_prompt: String = ""
@export var active_mission_title: String = ""
@export var active_mission_act: int = 0
@export var objective_text: String = ""
@export var objective_progress: String = ""
## Negative value means no active timer (hidden in HUD).
@export var timer_seconds: int = -1

@export var radio_station_name: String = "Radio Marina 98.4"
@export var radio_station_freq: String = "98.4 FM"
@export var radio_popup_timer: float = 0.0

@export var player_x: float = 0.0
@export var player_y: float = 0.0
@export var player_angle: float = 0.0
@export var has_waypoint: bool = false
@export var waypoint_x: float = 0.0
@export var waypoint_y: float = 0.0
@export var has_custom_waypoint: bool = false
@export var custom_waypoint_x: float = 0.0
@export var custom_waypoint_y: float = 0.0

## Each Dictionary entry: { "x": float, "y": float, "angle": float, "kind": String }
@export var minimap_blips: Array[Dictionary] = []

@export var reels_count: int = 0
@export var total_reels: int = 50
@export var jumps_count: int = 0
@export var total_jumps: int = 25

@export var toast_text: String = ""

## Negative value means inactive (bar hidden in HUD).
@export var boss_hp_pct: float = -1.0
@export var boss_name: String = ""
@export var boss_phase: int = 0
@export var stealth_alert_pct: float = -1.0
@export var vip_hp_pct: float = -1.0
@export var vip_name: String = ""

@export var dodge_cooldown_pct: float = 0.0
@export var gold_hint: String = ""
@export var completion_pct: float = 0.0
@export var clock_label: String = "22:30"
@export var weather_label: String = "Clear Coast"

@export var subtitle_text: String = ""
@export var subtitle_speaker: String = ""
@export var music_intensity: String = "calm" # calm | tension | chase
@export var gamepad_connected: bool = false
@export var autosave_pulse: float = 0.0
@export var active_slot_id: String = "slot_1"

## UI accessibility & Phase 1 test controls (ported from GameSettings in types.ts).
@export var locale: String = "en" # en | ta | hi
@export_range(0.8, 1.5, 0.05) var ui_scale: float = 1.0
@export var reduced_motion: bool = false
@export var reduced_flashing: bool = false
@export var show_reticle: bool = true


func duplicate_snapshot() -> HudSnapshot:
	var copy: HudSnapshot = duplicate(true) as HudSnapshot
	copy.minimap_blips = []
	for blip: Dictionary in minimap_blips:
		copy.minimap_blips.append(blip.duplicate())
	return copy
