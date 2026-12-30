class_name TNagarConstants
extends RefCounted

## Canonical Phase 4 T. Nagar Pilot Slice Constants (1 Godot unit = 1 metre).
## Ported from `src/game/world/tnagarPilot.ts` and `src/game/world/units.ts`.

const CENTER_LAT: float = 13.0418
const CENTER_LON: float = 80.2341
const DISTRICT_EN: String = "T. Nagar"
const DISTRICT_TA: String = "தி. நகர்"
const GCC_ZONE_LABEL: String = "Zone X · Kodambakkam · Ward 136"

const SLICE_RADIUS_M: float = 450.0
const GROUND_SIZE_M: float = 1200.0
const MAX_BUILDING_HEIGHT_1987_M: float = 19.5
const DEFAULT_BUILDING_HEIGHT_M: float = 9.0
const MIN_BUILDING_HEIGHT_M: float = 3.5

## Anthropometric & locomotion metrics (m, m/s) from `units.ts`.
const HUMAN_HEIGHT_M: float = 1.65
const HUMAN_RADIUS_M: float = 0.31
const EYE_HEIGHT_M: float = 1.53
const WALK_SPEED_MPS: float = 1.4
const JOG_SPEED_MPS: float = 3.5
const SPRINT_SPEED_MPS: float = 5.0
const JUMP_VELOCITY_MPS: float = 4.6
const GRAVITY_MPS2: float = 9.81
const KERB_STEP_M: float = 0.15

## Layer heights (m) avoiding z-fighting in Compatibility renderer.
const Y_GROUND: float = 0.0
const Y_PEDESTRIAN: float = 0.03
const Y_LOCAL_ROAD: float = 0.05
const Y_COLLECTOR_ROAD: float = 0.07
const Y_ARTERIAL_ROAD: float = 0.09
const Y_RING_MARKER: float = 0.14

const HOTSPOTS: Array[Dictionary] = [
	{
		"id": "tnagar_safehouse",
		"kind": "safehouse",
		"label": "Panagal Park Safehouse",
		"tamil": "பனகல் பூங்கா இல்லம்",
		"lat": 13.0416,
		"lon": 80.2339,
		"prompt": "Press F · Rest, Save & Clear Heat",
	},
	{
		"id": "tnagar_garage",
		"kind": "garage",
		"label": "Usman Road Repair & Respray",
		"tamil": "உஸ்மான் சாலை பணிமனை",
		"lat": 13.0418,
		"lon": 80.2341,
		"prompt": "Press F · Repair, Respray & Clear Heat",
	},
	{
		"id": "tnagar_fuel",
		"kind": "fuel_repair",
		"label": "G.N. Chetty Fuel & Service",
		"tamil": "ஜி.என். செட்டி எரிபொருள்",
		"lat": 13.0454,
		"lon": 80.2421,
		"prompt": "Press F · Refuel & Quick Fix",
	},
	{
		"id": "tnagar_enterable_bazaar",
		"kind": "enterable_landmark",
		"label": "Pondy Bazaar Textile Arcade",
		"tamil": "பாண்டி பஜார் வணிகம்",
		"lat": 13.0412,
		"lon": 80.2389,
		"prompt": "Press F · Enter Arcade Interior",
	},
	{
		"id": "tnagar_tea_stall",
		"kind": "tea_stall",
		"label": "Ranganathan Street Tea Stall",
		"tamil": "ரங்கநாதன் தெரு டீ கடை",
		"lat": 13.0355,
		"lon": 80.2321,
		"prompt": "Press F · Chai & Full Health",
	},
	{
		"id": "tnagar_mission_start",
		"kind": "mission_start",
		"label": "Silk Lantern Exchange",
		"tamil": "பட்டு விளக்கு மையம்",
		"lat": 13.0402,
		"lon": 80.2362,
		"prompt": "Press F · Start T. Nagar Job",
	},
	{
		"id": "tnagar_fast_travel",
		"kind": "fast_travel",
		"label": "Panagal Park Auto Stand",
		"tamil": "பனகல் பூங்கா ஆட்டோ",
		"lat": 13.0422,
		"lon": 80.2345,
		"prompt": "Press F · Fast Travel Across Chennai",
	},
]
