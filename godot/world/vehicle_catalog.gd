class_name VehicleCatalog
extends RefCounted

## Phase 5 Canonical T. Nagar Vehicle Specs (1 Godot unit = 1 metre, LHT).
## Ported from `src/game/world/vehicleSpecs.ts`.

const DRIVE_SIDE: String = "LHT"

const SPECS: Dictionary = {
	"auto_rickshaw": {
		"display_name": "Chennai Auto-Rickshaw",
		"category": "three_wheeler",
		"length_m": 2.63,
		"width_m": 1.30,
		"height_m": 1.72,
		"wheelbase_m": 2.0,
		"wheel_radius_m": 0.22,
		"top_speed_kmh": 65.0,
		"accel_mps2": 4.2,
		"brake_mps2": 6.5,
		"turn_rate": 2.25,
		"can_lean": false,
		"body_color": Color(0.92, 0.72, 0.16),
		"roof_color": Color(0.12, 0.14, 0.16),
	},
	"hatchback": {
		"display_name": "Compact Hatchback",
		"category": "car",
		"length_m": 3.85,
		"width_m": 1.68,
		"height_m": 1.48,
		"wheelbase_m": 2.45,
		"wheel_radius_m": 0.29,
		"top_speed_kmh": 145.0,
		"accel_mps2": 6.2,
		"brake_mps2": 9.0,
		"turn_rate": 2.05,
		"can_lean": false,
		"body_color": Color(0.76, 0.80, 0.84),
		"roof_color": Color(0.20, 0.26, 0.32),
	},
	"sedan": {
		"display_name": "Classic Madras Sedan",
		"category": "car",
		"length_m": 4.35,
		"width_m": 1.72,
		"height_m": 1.46,
		"wheelbase_m": 2.60,
		"wheel_radius_m": 0.31,
		"top_speed_kmh": 155.0,
		"accel_mps2": 6.5,
		"brake_mps2": 9.2,
		"turn_rate": 1.95,
		"can_lean": false,
		"body_color": Color(0.84, 0.80, 0.72),
		"roof_color": Color(0.18, 0.22, 0.28),
	},
	"scooter": {
		"display_name": "City Scooter",
		"category": "two_wheeler",
		"length_m": 1.94,
		"width_m": 0.74,
		"height_m": 1.16,
		"wheelbase_m": 1.34,
		"wheel_radius_m": 0.23,
		"top_speed_kmh": 105.0,
		"accel_mps2": 5.8,
		"brake_mps2": 8.2,
		"turn_rate": 2.55,
		"can_lean": true,
		"body_color": Color(0.22, 0.48, 0.68),
		"roof_color": Color(0.12, 0.14, 0.18),
	},
	"motorcycle": {
		"display_name": "Street Motorcycle",
		"category": "two_wheeler",
		"length_m": 2.10,
		"width_m": 0.78,
		"height_m": 1.12,
		"wheelbase_m": 1.38,
		"wheel_radius_m": 0.31,
		"top_speed_kmh": 135.0,
		"accel_mps2": 7.6,
		"brake_mps2": 9.5,
		"turn_rate": 2.50,
		"can_lean": true,
		"body_color": Color(0.73, 0.28, 0.22),
		"roof_color": Color(0.12, 0.14, 0.16),
	},
	"mtc_bus": {
		"display_name": "MTC City Bus",
		"category": "heavy",
		"length_m": 11.2,
		"width_m": 2.55,
		"height_m": 3.15,
		"wheelbase_m": 5.5,
		"wheel_radius_m": 0.51,
		"top_speed_kmh": 75.0,
		"accel_mps2": 2.6,
		"brake_mps2": 6.0,
		"turn_rate": 1.35,
		"can_lean": false,
		"body_color": Color(0.16, 0.42, 0.58),
		"roof_color": Color(0.88, 0.90, 0.92),
	},
	"police_cruiser": {
		"display_name": "Chennai Police Cruiser",
		"category": "car",
		"length_m": 4.45,
		"width_m": 1.82,
		"height_m": 1.52,
		"wheelbase_m": 2.65,
		"wheel_radius_m": 0.32,
		"top_speed_kmh": 170.0,
		"accel_mps2": 7.4,
		"brake_mps2": 9.8,
		"turn_rate": 2.15,
		"can_lean": false,
		"body_color": Color(0.14, 0.22, 0.30),
		"roof_color": Color(0.92, 0.94, 0.96),
	},
	"alfa_stradale": {
		"display_name": "Coromandel Stradale",
		"category": "car",
		"length_m": 4.10,
		"width_m": 1.72,
		"height_m": 1.15,
		"wheelbase_m": 2.35,
		"wheel_radius_m": 0.30,
		"top_speed_kmh": 215.0,
		"accel_mps2": 8.8,
		"brake_mps2": 10.5,
		"turn_rate": 2.35,
		"can_lean": false,
		"body_color": Color(0.78, 0.22, 0.16),
		"roof_color": Color(0.16, 0.16, 0.18),
	},
}


static func get_spec(type_id: String) -> Dictionary:
	return SPECS.get(type_id, SPECS["sedan"])


static func all_ids() -> Array[String]:
	var out: Array[String] = []
	for k: Variant in SPECS.keys():
		out.append(str(k))
	return out
