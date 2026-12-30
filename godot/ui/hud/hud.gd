class_name MarinaHud
extends Control

## Phase 1 Marina Nights HUD — built purely from Control nodes, Containers, Anchors,
## and the shared `MarinaThemeLoader.theme`. ZERO hardcoded colours or font sizes.
## Reads ONLY the typed `HudSnapshot` emitted by `HudState.snapshot_changed` at 12.5 Hz.

const ANIM_DURATION_SEC: float = 0.18
const SLIDE_OFFSET_PX: float = 12.0
const CASH_TWEEN_SEC: float = 0.40

var _margin_root: MarginContainer
var _mission_panel: PanelContainer
var _mission_title: Label
var _mission_objective: Label
var _mission_progress: Label
var _mission_timer: Label

var _status_panel: PanelContainer
var _cash_label: Label
var _wanted_row: HBoxContainer
var _wanted_stars: Array[Label] = []
var _clock_label: Label
var _weather_label: Label

var _top_center_box: VBoxContainer
var _toast_panel: PanelContainer
var _toast_label: Label
var _boss_panel: PanelContainer
var _boss_label: Label
var _boss_bar: ProgressBar
var _stealth_panel: PanelContainer
var _stealth_bar: ProgressBar
var _vip_panel: PanelContainer
var _vip_label: Label
var _vip_bar: ProgressBar

var _radar_box: VBoxContainer
var _radar: RadarControl
var _district_panel: PanelContainer
var _district_label: Label

var _right_bottom_panel: PanelContainer
var _weapon_box: VBoxContainer
var _weapon_label: Label
var _vehicle_box: VBoxContainer
var _vehicle_name: Label
var _vehicle_speed: Label
var _vehicle_gear: Label
var _vehicle_hp_bar: ProgressBar

var _bottom_center_box: VBoxContainer
var _subtitle_panel: PanelContainer
var _subtitle_label: Label
var _prompt_panel: PanelContainer
var _prompt_label: Label

var _reticle: Control

var _displayed_cash: float = 0.0
var _target_cash: int = 0
var _cash_tween: Tween
var _panel_visible_state: Dictionary = {}
var _current_ui_scale: float = 1.0


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	theme = MarinaThemeLoader.theme
	_build_layout()
	_apply_safe_margin()
	get_viewport().size_changed.connect(_apply_safe_margin)
	HudState.snapshot_changed.connect(_on_snapshot_changed)
	_on_snapshot_changed(HudState.current.duplicate_snapshot())


func _build_layout() -> void:
	_margin_root = MarginContainer.new()
	_margin_root.set_anchors_preset(Control.PRESET_FULL_RECT)
	_margin_root.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(_margin_root)

	# Centred minimal reticle (middle 50% stays completely clear!)
	_reticle = Control.new()
	_reticle.set_anchors_preset(Control.PRESET_CENTER)
	_reticle.custom_minimum_size = Vector2(16.0, 16.0)
	_reticle.position = Vector2(-8.0, -8.0)
	_reticle.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_reticle.draw.connect(_draw_reticle)
	add_child(_reticle)

	var layer_box: Control = Control.new()
	layer_box.set_anchors_preset(Control.PRESET_FULL_RECT)
	layer_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_margin_root.add_child(layer_box)

	# --- TOP LEFT: One mission panel (title, objective, progress, timer) ---
	_mission_panel = _make_panel("HudPanel")
	_mission_panel.set_anchors_preset(Control.PRESET_TOP_LEFT)
	_mission_panel.custom_minimum_size = Vector2(440.0, 0.0)
	var m_vb: VBoxContainer = VBoxContainer.new()
	_mission_title = _make_label("TitleLabel", true)
	_mission_title.custom_minimum_size = Vector2(392.0, 0.0)
	_mission_objective = _make_label("BodyLabel", true)
	_mission_objective.custom_minimum_size = Vector2(392.0, 0.0)
	var m_meta: HBoxContainer = HBoxContainer.new()
	_mission_progress = _make_label("CaptionLabel")
	_mission_timer = _make_label("AmberLabel")
	m_meta.add_child(_mission_progress)
	m_meta.add_child(_mission_timer)
	m_vb.add_child(_mission_title)
	m_vb.add_child(_mission_objective)
	m_vb.add_child(m_meta)
	_mission_panel.add_child(m_vb)
	layer_box.add_child(_mission_panel)

	# --- TOP RIGHT: Cash, wanted stars, clock, weather ---
	_status_panel = _make_panel("HudPanel")
	_status_panel.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	_status_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	var s_vb: VBoxContainer = VBoxContainer.new()
	s_vb.alignment = BoxContainer.ALIGNMENT_END
	_cash_label = _make_label("AmberLabel")
	_cash_label.text = _format_rupees(0)
	_cash_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_wanted_row = HBoxContainer.new()
	_wanted_row.alignment = BoxContainer.ALIGNMENT_END
	for i: int in range(5):
		var star: Label = _make_label("TitleLabel")
		star.text = "★"
		star.modulate = get_theme_color("coral", "MarinaPalette")
		_wanted_stars.append(star)
		_wanted_row.add_child(star)
	var cw_row: HBoxContainer = HBoxContainer.new()
	cw_row.alignment = BoxContainer.ALIGNMENT_END
	_clock_label = _make_label("MonoNumber")
	_weather_label = _make_label("CaptionLabel")
	cw_row.add_child(_weather_label)
	cw_row.add_child(_clock_label)
	s_vb.add_child(_cash_label)
	s_vb.add_child(_wanted_row)
	s_vb.add_child(cw_row)
	_status_panel.add_child(s_vb)
	layer_box.add_child(_status_panel)

	# --- TOP CENTRE: Single queued toast + active Boss / Stealth / Escort bars ---
	_top_center_box = VBoxContainer.new()
	_top_center_box.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_top_center_box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_top_center_box.alignment = BoxContainer.ALIGNMENT_CENTER
	_top_center_box.custom_minimum_size = Vector2(560.0, 0.0)
	_top_center_box.mouse_filter = Control.MOUSE_FILTER_IGNORE

	_toast_panel = _make_panel("HudPanel")
	_toast_label = _make_label("BodyLabel", true)
	_toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_toast_panel.add_child(_toast_label)

	_boss_panel = _make_panel("HudPanel")
	var b_vb: VBoxContainer = VBoxContainer.new()
	_boss_label = _make_label("TitleLabel")
	_boss_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_boss_bar = _make_bar("CoralBar", 20.0)
	b_vb.add_child(_boss_label)
	b_vb.add_child(_boss_bar)
	_boss_panel.add_child(b_vb)

	_stealth_panel = _make_panel("HudPanel")
	var st_vb: VBoxContainer = VBoxContainer.new()
	var st_lbl: Label = _make_label("CaptionLabel")
	st_lbl.text = "STEALTH ALERT"
	st_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_stealth_bar = _make_bar("AmberBar", 16.0)
	st_vb.add_child(st_lbl)
	st_vb.add_child(_stealth_bar)
	_stealth_panel.add_child(st_vb)

	_vip_panel = _make_panel("HudPanel")
	var v_vb: VBoxContainer = VBoxContainer.new()
	_vip_label = _make_label("CaptionLabel")
	_vip_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_vip_bar = _make_bar("SeaBlueBar", 16.0)
	v_vb.add_child(_vip_label)
	v_vb.add_child(_vip_bar)
	_vip_panel.add_child(v_vb)

	_top_center_box.add_child(_toast_panel)
	_top_center_box.add_child(_boss_panel)
	_top_center_box.add_child(_stealth_panel)
	_top_center_box.add_child(_vip_panel)
	layer_box.add_child(_top_center_box)

	# --- BOTTOM LEFT: Circular Radar + District Pill ---
	_radar_box = VBoxContainer.new()
	_radar_box.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	_radar_box.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_radar_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_radar = RadarControl.new()
	_district_panel = _make_panel("HudPanel")
	_district_label = _make_label("CaptionLabel")
	_district_panel.add_child(_district_label)
	_radar_box.add_child(_radar)
	_radar_box.add_child(_district_panel)
	layer_box.add_child(_radar_box)

	# --- BOTTOM RIGHT: Weapon (on foot) OR Speed/Gear/Damage (in vehicle) ---
	_right_bottom_panel = _make_panel("HudPanel")
	_right_bottom_panel.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	_right_bottom_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	_right_bottom_panel.grow_vertical = Control.GROW_DIRECTION_BEGIN
	var rb_holder: VBoxContainer = VBoxContainer.new()

	_weapon_box = VBoxContainer.new()
	var w_cap: Label = _make_label("CaptionLabel")
	w_cap.text = "EQUIPPED"
	w_cap.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_weapon_label = _make_label("TitleLabel")
	_weapon_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_weapon_box.add_child(w_cap)
	_weapon_box.add_child(_weapon_label)

	_vehicle_box = VBoxContainer.new()
	_vehicle_name = _make_label("CaptionLabel")
	_vehicle_name.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	var sp_row: HBoxContainer = HBoxContainer.new()
	sp_row.alignment = BoxContainer.ALIGNMENT_END
	_vehicle_speed = _make_label("DisplayLabel")
	_vehicle_gear = _make_label("AmberLabel")
	sp_row.add_child(_vehicle_speed)
	sp_row.add_child(_vehicle_gear)
	_vehicle_hp_bar = _make_bar("SeaBlueBar", 16.0)
	_vehicle_hp_bar.custom_minimum_size = Vector2(260.0, 16.0)
	_vehicle_box.add_child(_vehicle_name)
	_vehicle_box.add_child(sp_row)
	_vehicle_box.add_child(_vehicle_hp_bar)

	rb_holder.add_child(_weapon_box)
	rb_holder.add_child(_vehicle_box)
	_right_bottom_panel.add_child(rb_holder)
	layer_box.add_child(_right_bottom_panel)

	# --- BOTTOM CENTRE: Subtitles ABOVE single interaction prompt ---
	_bottom_center_box = VBoxContainer.new()
	_bottom_center_box.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	_bottom_center_box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_bottom_center_box.grow_vertical = Control.GROW_DIRECTION_BEGIN
	_bottom_center_box.alignment = BoxContainer.ALIGNMENT_END
	_bottom_center_box.custom_minimum_size = Vector2(720.0, 0.0)
	_bottom_center_box.mouse_filter = Control.MOUSE_FILTER_IGNORE

	_subtitle_panel = _make_panel("HudPanel")
	_subtitle_label = _make_label("BodyLabel", true)
	_subtitle_label.custom_minimum_size = Vector2(640.0, 0.0)
	_subtitle_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_subtitle_panel.add_child(_subtitle_label)

	_prompt_panel = _make_panel("HudPanel")
	_prompt_label = _make_label("CaptionLabel", true)
	_prompt_label.custom_minimum_size = Vector2(480.0, 0.0)
	_prompt_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_prompt_panel.add_child(_prompt_label)

	_bottom_center_box.add_child(_subtitle_panel)
	_bottom_center_box.add_child(_prompt_panel)
	layer_box.add_child(_bottom_center_box)


func _make_panel(variation: String) -> PanelContainer:
	var p: PanelContainer = PanelContainer.new()
	p.theme_type_variation = variation
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return p


func _make_label(variation: String, wrap: bool = false) -> Label:
	var l: Label = Label.new()
	l.theme_type_variation = variation
	if wrap:
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


func _make_bar(variation: String, h: float) -> ProgressBar:
	var b: ProgressBar = ProgressBar.new()
	b.theme_type_variation = variation
	b.show_percentage = false
	b.min_value = 0.0
	b.max_value = 100.0
	b.custom_minimum_size = Vector2(480.0, h)
	b.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return b


func _draw_reticle() -> void:
	var c_text: Color = get_theme_color("text", "MarinaPalette")
	var c_night: Color = get_theme_color("night", "MarinaPalette")
	_reticle.draw_circle(Vector2(8.0, 8.0), 4.0, c_night)
	_reticle.draw_circle(Vector2(8.0, 8.0), 2.5, c_text)


func _apply_safe_margin() -> void:
	var m: int = MarinaThemeLoader.SCREEN_MARGIN
	var safe: Rect2i = DisplayServer.get_display_safe_area()
	var win_size: Vector2i = DisplayServer.window_get_size()
	var left_pad: int = m
	var top_pad: int = m
	var right_pad: int = m
	var bottom_pad: int = m
	if safe.size.x > 0 and win_size.x > 0:
		left_pad += max(0, safe.position.x)
		top_pad += max(0, safe.position.y)
		right_pad += max(0, win_size.x - (safe.position.x + safe.size.x))
		bottom_pad += max(0, win_size.y - (safe.position.y + safe.size.y))
	_margin_root.add_theme_constant_override("margin_left", left_pad)
	_margin_root.add_theme_constant_override("margin_top", top_pad)
	_margin_root.add_theme_constant_override("margin_right", right_pad)
	_margin_root.add_theme_constant_override("margin_bottom", bottom_pad)


func _on_snapshot_changed(s: HudSnapshot) -> void:
	# UI scale setting (80% to 150%) applied cleanly across root HUD nodes
	var clamped_scale: float = clampf(s.ui_scale, 0.8, 1.5)
	if not is_equal_approx(clamped_scale, _current_ui_scale):
		_current_ui_scale = clamped_scale
		_apply_ui_scale(clamped_scale)

	# Top left: mission panel (hidden when nothing active)
	var has_mission: bool = not s.active_mission_title.is_empty()
	_set_panel_visible(_mission_panel, has_mission, -SLIDE_OFFSET_PX, s.reduced_motion)
	if has_mission:
		_mission_title.text = s.active_mission_title
		_mission_objective.text = s.objective_text
		_mission_objective.visible = not s.objective_text.is_empty()
		_mission_progress.text = s.objective_progress
		_mission_progress.visible = not s.objective_progress.is_empty()
		if s.timer_seconds >= 0:
			var mins: int = s.timer_seconds / 60
			var secs: int = s.timer_seconds % 60
			_mission_timer.text = "%02d:%02d" % [mins, secs]
			_mission_timer.visible = true
		else:
			_mission_timer.visible = false

	# Top right: cash count-up (0.4 s), wanted stars (hidden when 0), clock, weather
	_update_cash(s.cash, s.reduced_motion)
	_wanted_row.visible = s.wanted_level > 0
	for i: int in range(_wanted_stars.size()):
		_wanted_stars[i].visible = i < s.wanted_level
	_clock_label.text = s.clock_label
	_weather_label.text = s.weather_label
	_weather_label.visible = not s.weather_label.is_empty()

	# Top-left & top-right standalone panels fade + slide 12 px; container children fade cleanly (avoids fighting VBoxContainer layout).
	_set_panel_visible(_toast_panel, not s.toast_text.is_empty(), 0.0, s.reduced_motion)
	_toast_label.text = s.toast_text

	var show_boss: bool = s.boss_hp_pct >= 0.0 and not s.boss_name.is_empty()
	_set_panel_visible(_boss_panel, show_boss, 0.0, s.reduced_motion)
	if show_boss:
		_boss_label.text = ("%s · PHASE %d" % [s.boss_name, s.boss_phase]) if s.boss_phase > 0 else s.boss_name
		_boss_bar.value = clampf(s.boss_hp_pct, 0.0, 100.0)

	var show_stealth: bool = s.stealth_alert_pct >= 0.0
	_set_panel_visible(_stealth_panel, show_stealth, 0.0, s.reduced_motion)
	if show_stealth:
		_stealth_bar.value = clampf(s.stealth_alert_pct, 0.0, 100.0)

	var show_vip: bool = s.vip_hp_pct >= 0.0 and not s.vip_name.is_empty()
	_set_panel_visible(_vip_panel, show_vip, 0.0, s.reduced_motion)
	if show_vip:
		_vip_label.text = "ESCORT · %s" % s.vip_name
		_vip_bar.value = clampf(s.vip_hp_pct, 0.0, 100.0)

	# Bottom left: Radar + District
	_radar.apply_snapshot(s)
	_district_label.text = s.district_label
	_district_panel.visible = not s.district_label.is_empty()

	# Bottom right: weapon (on foot) vs speed/gear/damage (vehicle)
	_weapon_box.visible = not s.in_vehicle
	_vehicle_box.visible = s.in_vehicle
	if s.in_vehicle:
		_vehicle_name.text = s.vehicle_name
		_vehicle_speed.text = "%d km/h" % roundi(s.vehicle_speed_kmh)
		_vehicle_gear.text = s.vehicle_gear
		_vehicle_hp_bar.value = clampf(s.vehicle_hp_pct, 0.0, 100.0)
	else:
		_weapon_label.text = s.weapon_label

	# Bottom centre: Subtitles ABOVE single interaction prompt (fade only inside VBoxContainer)
	_set_panel_visible(_subtitle_panel, not s.subtitle_text.is_empty(), 0.0, s.reduced_motion)
	if not s.subtitle_text.is_empty():
		_subtitle_label.text = ("%s: %s" % [s.subtitle_speaker, s.subtitle_text]) if not s.subtitle_speaker.is_empty() else s.subtitle_text

	_set_panel_visible(_prompt_panel, not s.nearby_prompt.is_empty(), 0.0, s.reduced_motion)
	_prompt_label.text = s.nearby_prompt

	_reticle.visible = s.show_reticle


func _update_cash(new_cash: int, reduced_motion: bool) -> void:
	if new_cash == _target_cash:
		return
	_target_cash = new_cash
	if _cash_tween != null and _cash_tween.is_valid():
		_cash_tween.kill()
	if reduced_motion:
		_displayed_cash = float(new_cash)
		_cash_label.text = _format_rupees(new_cash)
		return
	_cash_tween = create_tween()
	_cash_tween.tween_method(
		func(val: float) -> void:
			_displayed_cash = val
			_cash_label.text = _format_rupees(roundi(val)),
		_displayed_cash,
		float(new_cash),
		CASH_TWEEN_SEC
	)


func _format_rupees(amount: int) -> String:
	return "₹ %d" % max(0, amount)


func _set_panel_visible(panel: Control, show_it: bool, slide_y: float, reduced_motion: bool) -> void:
	var prev: bool = bool(_panel_visible_state.get(panel.get_instance_id(), false))
	if prev == show_it and panel.visible == show_it:
		return
	_panel_visible_state[panel.get_instance_id()] = show_it
	if reduced_motion:
		panel.visible = show_it
		panel.modulate.a = 1.0 if show_it else 0.0
		return
	if show_it:
		panel.visible = true
		panel.modulate.a = 0.0
		var tw: Tween = create_tween()
		tw.set_parallel(true)
		tw.tween_property(panel, "modulate:a", 1.0, ANIM_DURATION_SEC)
		if absf(slide_y) > 0.01:
			var target_y: float = panel.position.y
			panel.position.y = target_y + slide_y
			tw.tween_property(panel, "position:y", target_y, ANIM_DURATION_SEC)
	else:
		var tw_out: Tween = create_tween()
		tw_out.tween_property(panel, "modulate:a", 0.0, ANIM_DURATION_SEC)
		tw_out.tween_callback(func() -> void: panel.visible = false)


func _apply_ui_scale(ui_s: float) -> void:
	var vp: Vector2 = get_viewport_rect().size
	_margin_root.scale = Vector2(ui_s, ui_s)
	_margin_root.size = vp / ui_s
