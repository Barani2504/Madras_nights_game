extends Node

## Autoload simulating 60 Hz game ticks while emitting `HudSnapshot` strictly at 12.5 Hz.
## Holds a FIFO toast queue so toasts never stack on top of each other.

signal snapshot_changed(snapshot: HudSnapshot)

const EMIT_INTERVAL_SEC: float = 0.08 # 12.5 Hz
const TOAST_DISPLAY_SEC: float = 3.0

var current: HudSnapshot = HudSnapshot.new()
var _emit_accum: float = 0.0
var _toast_queue: Array[String] = []
var _toast_timer: float = 0.0
var _dirty: bool = true


func _ready() -> void:
	apply_preset("on_foot")


func _physics_process(delta: float) -> void:
	# 60 Hz simulation-side toast queue timer
	if _toast_timer > 0.0:
		_toast_timer -= delta
		if _toast_timer <= 0.0:
			_advance_toast()
	elif not _toast_queue.is_empty():
		_advance_toast()

	# 12.5 Hz HUD snapshot emission
	_emit_accum += delta
	if _emit_accum >= EMIT_INTERVAL_SEC:
		_emit_accum -= EMIT_INTERVAL_SEC
		if _dirty:
			_dirty = false
			snapshot_changed.emit(current.duplicate_snapshot())


func mark_dirty() -> void:
	_dirty = true


func emit_now() -> void:
	_dirty = false
	_emit_accum = 0.0
	snapshot_changed.emit(current.duplicate_snapshot())


func enqueue_toast(text: String) -> void:
	var clean: String = text.strip_edges()
	if clean.is_empty():
		return
	_toast_queue.append(clean)
	if _toast_timer <= 0.0:
		_advance_toast()


func clear_toasts() -> void:
	_toast_queue.clear()
	_toast_timer = 0.0
	current.toast_text = ""
	mark_dirty()


func _advance_toast() -> void:
	if _toast_queue.is_empty():
		current.toast_text = ""
		_toast_timer = 0.0
		mark_dirty()
		return
	current.toast_text = _toast_queue.pop_front()
	_toast_timer = TOAST_DISPLAY_SEC
	mark_dirty()


func apply_preset(preset_id: String) -> void:
	var s: HudSnapshot = HudSnapshot.new()
	s.locale = current.locale
	s.ui_scale = current.ui_scale
	s.reduced_motion = current.reduced_motion
	s.reduced_flashing = current.reduced_flashing
	s.clock_label = "22:30"
	s.weather_label = "Light Monsoon"
	s.minimap_blips = _sample_blips()
	s.has_waypoint = true
	s.waypoint_x = 18.0
	s.waypoint_y = -42.0
	s.player_angle = -0.35

	match preset_id:
		"on_foot":
			s.health = 88.0
			s.armour = 60.0
			s.cash = 4150
			s.district = "marina"
			s.district_label = "Marina Beach"
			s.weapon = "pistol"
			s.weapon_label = "9mm Pistol"
			s.active_mission_title = "Salt Air & Sparkplugs"
			s.active_mission_act = 1
			s.objective_text = "Pick up ignition coils at Promenade"
			s.timer_seconds = 142
			s.nearby_prompt = "F · Enter Auto-Rickshaw"
			s.subtitle_speaker = "Mani Anna"
			s.subtitle_text = "Start small, thambi — get the Ambassador breathing."
		"driving":
			s.health = 100.0
			s.armour = 75.0
			s.cash = 12800
			s.district = "t_nagar"
			s.district_label = "T. Nagar · Pondy Bazaar"
			s.in_vehicle = true
			s.vehicle_name = "Ambassador Mark 4"
			s.vehicle_speed_kmh = 74.0
			s.vehicle_hp_pct = 82.0
			s.vehicle_rpm_pct = 0.68
			s.vehicle_gear = "3"
			s.active_mission_title = "Pavilion Press Run"
			s.active_mission_act = 1
			s.objective_text = "Deliver 3 press bundles around Chepauk"
			s.objective_progress = "2 / 3"
			s.timer_seconds = 95
			s.wanted_level = 1
			s.nearby_prompt = ""
		"wanted_5":
			s.health = 46.0
			s.armour = 12.0
			s.cash = 29450
			s.district = "george_town"
			s.district_label = "George Town · Parry's Corner"
			s.wanted_level = 5
			s.wanted_phase = "pursuit"
			s.in_vehicle = true
			s.vehicle_name = "Police Cruiser"
			s.vehicle_speed_kmh = 118.0
			s.vehicle_hp_pct = 38.0
			s.vehicle_rpm_pct = 0.94
			s.vehicle_redline = true
			s.vehicle_gear = "4"
			s.weapon = "smg"
			s.weapon_label = "SMG"
			s.active_mission_title = "Harbour Tide Showdown"
			s.active_mission_act = 4
			s.objective_text = "Evade the harbour cordon"
			s.timer_seconds = 63
			s.weather_label = "Monsoon Storm"
			s.clock_label = "01:14"
		"boss_fight":
			s.health = 72.0
			s.armour = 40.0
			s.cash = 54000
			s.district = "harbour"
			s.district_label = "Madras Harbour · Quay 4"
			s.wanted_level = 3
			s.weapon = "shotgun"
			s.weapon_label = "Pump Shotgun"
			s.active_mission_title = "Last Broadcast"
			s.active_mission_act = 5
			s.objective_text = "Confront Rathnavel on the gantry"
			s.boss_name = "Rathnavel"
			s.boss_phase = 2
			s.boss_hp_pct = 64.0
			s.stealth_alert_pct = 85.0
			s.vip_name = "Meena"
			s.vip_hp_pct = 78.0
			s.subtitle_speaker = "Meena"
			s.subtitle_text = "Watch the crane line — stay low behind the crates!"
		"tamil":
			s.locale = "ta"
			s.health = 92.0
			s.armour = 55.0
			s.cash = 8600
			s.district = "mylapore"
			s.district_label = "மயிலாப்பூர் · கபாலீஸ்வரர்"
			s.weapon = "pipe"
			s.weapon_label = "இரும்பு குழாய்"
			s.active_mission_title = "மயிலாப்பூர் மணி ஓசை"
			s.active_mission_act = 1
			s.objective_text = "கோவில் வளாகக் கூட்டத்தில் கலந்துகொள்ளவும்"
			s.nearby_prompt = "F · உள்ளே செல்லவும்"
			s.subtitle_speaker = "காவ்யா நாயர்"
			s.subtitle_text = "மூன்றாவது மணி ஓசை கேட்டதும் புகைப்படம் எடுக்கவும்."
			s.weather_label = "மிதமான மழை"
			s.clock_label = "19:45"
		"longest_title":
			s.locale = "en"
			s.health = 80.0
			s.armour = 80.0
			s.cash = 19500
			s.district = "marina"
			s.district_label = "Marina Beach · Kamarajar Salai"
			s.weapon = "pistol"
			s.weapon_label = "9mm Pistol"
			# Exact longest titles verified from src/game/missions.ts
			s.active_mission_title = "Side Activity · High-speed speedboat buoy circuit"
			s.active_mission_act = 5
			s.objective_text = "Clear every illuminated coastal marker before the harbour patrol closes the shipping lane"
			s.objective_progress = "11 / 16"
			s.timer_seconds = 188
			s.nearby_prompt = "F · Repair, Respray & Clear Heat at Usman Road Workshop"
		"ui_scale_150":
			s.locale = "en"
			s.ui_scale = 1.5
			s.health = 66.0
			s.armour = 30.0
			s.cash = 7200
			s.wanted_level = 2
			s.district = "t_nagar"
			s.district_label = "தி. நகர் · T. Nagar"
			s.in_vehicle = true
			s.vehicle_name = "Chennai Auto-Rickshaw"
			s.vehicle_speed_kmh = 46.0
			s.vehicle_hp_pct = 90.0
			s.vehicle_gear = "2"
			s.active_mission_title = "Bazaar Lights"
			s.active_mission_act = 2
			s.objective_text = "Reach Panagal Park before midnight"
			s.timer_seconds = 75
			s.nearby_prompt = "F · Exit Auto"
		_:
			pass

	current = s
	if preset_id == "boss_fight":
		enqueue_toast("Checkpoint reached · Quay 4")
	elif preset_id == "wanted_5":
		enqueue_toast("5-Star Heat · Harbour Cordon Active")
	emit_now()


func _sample_blips() -> Array[Dictionary]:
	return [
		{ "x": 18.0, "y": -42.0, "angle": 0.0, "kind": "target" },
		{ "x": -22.0, "y": 14.0, "angle": 1.2, "kind": "police" },
		{ "x": 36.0, "y": 24.0, "angle": 0.4, "kind": "enemy" },
		{ "x": -10.0, "y": -18.0, "angle": 0.0, "kind": "vehicle" },
		{ "x": -34.0, "y": -30.0, "angle": 0.0, "kind": "hideout" },
		{ "x": 12.0, "y": 32.0, "angle": 0.0, "kind": "ally" },
	]
