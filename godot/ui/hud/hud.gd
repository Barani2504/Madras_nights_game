class_name MarinaHud
extends Control

## Marina Nights HUD — built purely from Control nodes, Containers, Anchors,
## and the shared `MarinaThemeLoader.theme` (strictly < 300 lines via `HudWidgets`).

const SLIDE_OFFSET_PX: float = 12.0
const CASH_TWEEN_SEC: float = 0.40

var _margin_root: MarginContainer
var _mission_panel: PanelContainer
var _mission_title: Label
var _mission_objective: Label
var _mission_progress: Label
var _mission_timer: Label

var _cash_label: Label
var _wanted_row: HBoxContainer
var _wanted_stars: Array[Label] = []
var _clock_label: Label
var _weather_label: Label

var _top_center: Dictionary = {}
var _right_bottom: Dictionary = {}
var _radar: RadarControl
var _district_panel: PanelContainer
var _district_label: Label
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

	# TOP LEFT: Mission panel
	_mission_panel = HudWidgets.make_panel("HudPanel")
	_mission_panel.set_anchors_preset(Control.PRESET_TOP_LEFT)
	_mission_panel.custom_minimum_size = Vector2(440.0, 0.0)
	var m_vb: VBoxContainer = VBoxContainer.new()
	_mission_title = HudWidgets.make_label("TitleLabel", true)
	_mission_title.custom_minimum_size = Vector2(392.0, 0.0)
	_mission_objective = HudWidgets.make_label("BodyLabel", true)
	_mission_objective.custom_minimum_size = Vector2(392.0, 0.0)
	var m_meta: HBoxContainer = HBoxContainer.new()
	_mission_progress = HudWidgets.make_label("CaptionLabel")
	_mission_timer = HudWidgets.make_label("AmberLabel")
	m_meta.add_child(_mission_progress)
	m_meta.add_child(_mission_timer)
	m_vb.add_child(_mission_title)
	m_vb.add_child(_mission_objective)
	m_vb.add_child(m_meta)
	_mission_panel.add_child(m_vb)
	layer_box.add_child(_mission_panel)

	# TOP RIGHT: Cash, wanted stars, clock, weather
	var status_panel: PanelContainer = HudWidgets.make_panel("HudPanel")
	status_panel.set_anchors_preset(Control.PRESET_TOP_RIGHT)
	status_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	var s_vb: VBoxContainer = VBoxContainer.new()
	s_vb.alignment = BoxContainer.ALIGNMENT_END
	_cash_label = HudWidgets.make_label("AmberLabel")
	_cash_label.text = HudWidgets.format_rupees(0)
	_cash_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	_wanted_row = HBoxContainer.new()
	_wanted_row.alignment = BoxContainer.ALIGNMENT_END
	for i: int in range(5):
		var star: Label = HudWidgets.make_label("TitleLabel")
		star.text = "★"
		star.modulate = get_theme_color("coral", "MarinaPalette")
		_wanted_stars.append(star)
		_wanted_row.add_child(star)
	var cw_row: HBoxContainer = HBoxContainer.new()
	cw_row.alignment = BoxContainer.ALIGNMENT_END
	_clock_label = HudWidgets.make_label("MonoNumber")
	_weather_label = HudWidgets.make_label("CaptionLabel")
	cw_row.add_child(_weather_label)
	cw_row.add_child(_clock_label)
	s_vb.add_child(_cash_label)
	s_vb.add_child(_wanted_row)
	s_vb.add_child(cw_row)
	status_panel.add_child(s_vb)
	layer_box.add_child(status_panel)

	# TOP CENTRE: Toast + Boss / Stealth / Escort bars
	_top_center = HudWidgets.build_top_center_stack()
	layer_box.add_child(_top_center["root"])

	# BOTTOM LEFT: Circular Radar + District Pill
	var radar_box: VBoxContainer = VBoxContainer.new()
	radar_box.set_anchors_preset(Control.PRESET_BOTTOM_LEFT)
	radar_box.grow_vertical = Control.GROW_DIRECTION_BEGIN
	radar_box.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_radar = RadarControl.new()
	_district_panel = HudWidgets.make_panel("HudPanel")
	_district_label = HudWidgets.make_label("CaptionLabel")
	_district_panel.add_child(_district_label)
	radar_box.add_child(_radar)
	radar_box.add_child(_district_panel)
	layer_box.add_child(radar_box)

	# BOTTOM RIGHT: Weapon OR Vehicle panel
	_right_bottom = HudWidgets.build_bottom_right_panel()
	layer_box.add_child(_right_bottom["root"])

	# BOTTOM CENTRE: Subtitles ABOVE single interaction prompt
	var bc_box: VBoxContainer = VBoxContainer.new()
	bc_box.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	bc_box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	bc_box.grow_vertical = Control.GROW_DIRECTION_BEGIN
	bc_box.alignment = BoxContainer.ALIGNMENT_END
	bc_box.custom_minimum_size = Vector2(720.0, 0.0)
	bc_box.mouse_filter = Control.MOUSE_FILTER_IGNORE

	_subtitle_panel = HudWidgets.make_panel("HudPanel")
	_subtitle_label = HudWidgets.make_label("BodyLabel", true)
	_subtitle_label.custom_minimum_size = Vector2(640.0, 0.0)
	_subtitle_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_subtitle_panel.add_child(_subtitle_label)

	_prompt_panel = HudWidgets.make_panel("HudPanel")
	_prompt_label = HudWidgets.make_label("CaptionLabel", true)
	_prompt_label.custom_minimum_size = Vector2(480.0, 0.0)
	_prompt_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_prompt_panel.add_child(_prompt_label)

	bc_box.add_child(_subtitle_panel)
	bc_box.add_child(_prompt_panel)
	layer_box.add_child(bc_box)


func _draw_reticle() -> void:
	_reticle.draw_circle(Vector2(8.0, 8.0), 4.0, get_theme_color("night", "MarinaPalette"))
	_reticle.draw_circle(Vector2(8.0, 8.0), 2.5, get_theme_color("text", "MarinaPalette"))


func _apply_safe_margin() -> void:
	var m: int = MarinaThemeLoader.SCREEN_MARGIN
	var safe: Rect2i = DisplayServer.get_display_safe_area()
	var ws: Vector2i = DisplayServer.window_get_size()
	var lp: int = m + (max(0, safe.position.x) if safe.size.x > 0 and ws.x > 0 else 0)
	var tp: int = m + (max(0, safe.position.y) if safe.size.x > 0 and ws.x > 0 else 0)
	var rp: int = m + (max(0, ws.x - (safe.position.x + safe.size.x)) if safe.size.x > 0 and ws.x > 0 else 0)
	var bp: int = m + (max(0, ws.y - (safe.position.y + safe.size.y)) if safe.size.x > 0 and ws.x > 0 else 0)
	_margin_root.add_theme_constant_override("margin_left", lp)
	_margin_root.add_theme_constant_override("margin_top", tp)
	_margin_root.add_theme_constant_override("margin_right", rp)
	_margin_root.add_theme_constant_override("margin_bottom", bp)


func _on_snapshot_changed(s: HudSnapshot) -> void:
	var cs: float = clampf(s.ui_scale, 0.8, 1.5)
	if not is_equal_approx(cs, _current_ui_scale):
		_current_ui_scale = cs
		_margin_root.scale = Vector2(cs, cs)
		_margin_root.size = get_viewport_rect().size / cs

	var has_m: bool = not s.active_mission_title.is_empty()
	HudWidgets.animate_panel_visibility(self, _panel_visible_state, _mission_panel, has_m, -SLIDE_OFFSET_PX, s.reduced_motion)
	if has_m:
		_mission_title.text = s.active_mission_title
		_mission_objective.text = s.objective_text
		_mission_objective.visible = not s.objective_text.is_empty()
		_mission_progress.text = s.objective_progress
		_mission_progress.visible = not s.objective_progress.is_empty()
		_mission_timer.visible = s.timer_seconds >= 0
		if s.timer_seconds >= 0:
			_mission_timer.text = "%02d:%02d" % [s.timer_seconds / 60, s.timer_seconds % 60]

	_update_cash(s.cash, s.reduced_motion)
	_wanted_row.visible = s.wanted_level > 0
	for i: int in range(_wanted_stars.size()):
		_wanted_stars[i].visible = i < s.wanted_level
	_clock_label.text = s.clock_label
	_weather_label.text = s.weather_label
	_weather_label.visible = not s.weather_label.is_empty()

	HudWidgets.animate_panel_visibility(self, _panel_visible_state, _top_center["toast_panel"], not s.toast_text.is_empty(), 0.0, s.reduced_motion)
	(_top_center["toast_label"] as Label).text = s.toast_text

	var show_b: bool = s.boss_hp_pct >= 0.0 and not s.boss_name.is_empty()
	HudWidgets.animate_panel_visibility(self, _panel_visible_state, _top_center["boss_panel"], show_b, 0.0, s.reduced_motion)
	if show_b:
		(_top_center["boss_label"] as Label).text = ("%s · PHASE %d" % [s.boss_name, s.boss_phase]) if s.boss_phase > 0 else s.boss_name
		(_top_center["boss_bar"] as ProgressBar).value = clampf(s.boss_hp_pct, 0.0, 100.0)

	var show_s: bool = s.stealth_alert_pct >= 0.0
	HudWidgets.animate_panel_visibility(self, _panel_visible_state, _top_center["stealth_panel"], show_s, 0.0, s.reduced_motion)
	if show_s:
		(_top_center["stealth_bar"] as ProgressBar).value = clampf(s.stealth_alert_pct, 0.0, 100.0)

	var show_v: bool = s.vip_hp_pct >= 0.0 and not s.vip_name.is_empty()
	HudWidgets.animate_panel_visibility(self, _panel_visible_state, _top_center["vip_panel"], show_v, 0.0, s.reduced_motion)
	if show_v:
		(_top_center["vip_label"] as Label).text = "ESCORT · %s" % s.vip_name
		(_top_center["vip_bar"] as ProgressBar).value = clampf(s.vip_hp_pct, 0.0, 100.0)

	_radar.apply_snapshot(s)
	_district_label.text = s.district_label
	_district_panel.visible = not s.district_label.is_empty()

	(_right_bottom["weapon_box"] as Control).visible = not s.in_vehicle
	(_right_bottom["vehicle_box"] as Control).visible = s.in_vehicle
	if s.in_vehicle:
		(_right_bottom["vehicle_name"] as Label).text = s.vehicle_name
		(_right_bottom["vehicle_speed"] as Label).text = "%d km/h" % roundi(s.vehicle_speed_kmh)
		(_right_bottom["vehicle_gear"] as Label).text = s.vehicle_gear
		(_right_bottom["vehicle_hp_bar"] as ProgressBar).value = clampf(s.vehicle_hp_pct, 0.0, 100.0)
	else:
		(_right_bottom["weapon_label"] as Label).text = s.weapon_label

	HudWidgets.animate_panel_visibility(self, _panel_visible_state, _subtitle_panel, not s.subtitle_text.is_empty(), 0.0, s.reduced_motion)
	if not s.subtitle_text.is_empty():
		_subtitle_label.text = ("%s: %s" % [s.subtitle_speaker, s.subtitle_text]) if not s.subtitle_speaker.is_empty() else s.subtitle_text
	HudWidgets.animate_panel_visibility(self, _panel_visible_state, _prompt_panel, not s.nearby_prompt.is_empty(), 0.0, s.reduced_motion)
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
		_cash_label.text = HudWidgets.format_rupees(new_cash)
		return
	_cash_tween = create_tween()
	_cash_tween.tween_method(
		func(val: float) -> void:
			_displayed_cash = val
			_cash_label.text = HudWidgets.format_rupees(roundi(val)),
		_displayed_cash,
		float(new_cash),
		CASH_TWEEN_SEC
	)
