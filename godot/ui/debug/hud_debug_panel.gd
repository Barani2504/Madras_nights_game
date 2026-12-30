class_name HudDebugPanel
extends Control

## Phase 1 Debug Panel — lets you toggle EVERY `HudSnapshot` test state (On Foot,
## Driving, Wanted 5, Boss Fight, Tamil, Longest Title, UI Scale 150%) and tweak live values.
## Toggle with F1 (`ui_debug_toggle`) or the 112 px touch-friendly button.

var _panel: PanelContainer
var _toggle_btn: Button
var _hp_slider: HSlider
var _armour_slider: HSlider
var _cash_slider: HSlider
var _wanted_slider: HSlider
var _speed_slider: HSlider
var _scale_slider: HSlider
var _vehicle_check: CheckButton
var _motion_check: CheckButton
var _flash_check: CheckButton


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	theme = MarinaThemeLoader.theme
	_build_ui()


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("ui_debug_toggle"):
		_panel.visible = not _panel.visible


func _build_ui() -> void:
	# 112 px minimum touch target toggle button (tucked left-middle edge outside core play reticle)
	_toggle_btn = Button.new()
	_toggle_btn.theme_type_variation = "TouchButton"
	_toggle_btn.text = "DEBUG"
	_toggle_btn.custom_minimum_size = Vector2(MarinaThemeLoader.TOUCH_TARGET_MIN, MarinaThemeLoader.TOUCH_TARGET_MIN)
	_toggle_btn.set_anchors_preset(Control.PRESET_CENTER_LEFT)
	_toggle_btn.position = Vector2(MarinaThemeLoader.SCREEN_MARGIN, -56.0)
	_toggle_btn.pressed.connect(func() -> void: _panel.visible = not _panel.visible)
	add_child(_toggle_btn)

	_panel = PanelContainer.new()
	_panel.theme_type_variation = "DebugPanel"
	_panel.set_anchors_preset(Control.PRESET_CENTER_RIGHT)
	_panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	_panel.custom_minimum_size = Vector2(440.0, 0.0)
	_panel.visible = false
	add_child(_panel)

	var scroll: ScrollContainer = ScrollContainer.new()
	scroll.custom_minimum_size = Vector2(392.0, 620.0)
	_panel.add_child(scroll)

	var vb: VBoxContainer = VBoxContainer.new()
	vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(vb)

	var hdr: Label = Label.new()
	hdr.theme_type_variation = "TitleLabel"
	hdr.text = "HUD SNAPSHOT TEST PANEL"
	vb.add_child(hdr)

	var presets: Array[Array] = [
		["On Foot", "on_foot"],
		["Driving", "driving"],
		["Wanted Level 5", "wanted_5"],
		["Boss Fight", "boss_fight"],
		["Tamil (தமிழ்)", "tamil"],
		["Longest Title", "longest_title"],
		["UI Scale 150%", "ui_scale_150"],
	]
	for i: int in range(presets.size()):
		var pair: Array = presets[i]
		var btn: Button = Button.new()
		btn.text = str(pair[0])
		btn.focus_mode = Control.FOCUS_ALL
		var pid: String = str(pair[1])
		btn.pressed.connect(func() -> void:
			HudState.apply_preset(pid)
			_sync_controls_from_state()
		)
		vb.add_child(btn)

	var toast_btn: Button = Button.new()
	toast_btn.text = "Queue 2 Toasts (FIFO Test)"
	toast_btn.pressed.connect(func() -> void:
		HudState.enqueue_toast("First toast · Auto-Rickshaw ready")
		HudState.enqueue_toast("Second toast · Queued cleanly (never stacked)")
	)
	vb.add_child(toast_btn)

	_hp_slider = _add_slider(vb, "Health", 0.0, 100.0, 1.0, func(v: float) -> void:
		HudState.current.health = v
		HudState.mark_dirty()
	)
	_armour_slider = _add_slider(vb, "Armour", 0.0, 100.0, 1.0, func(v: float) -> void:
		HudState.current.armour = v
		HudState.mark_dirty()
	)
	_cash_slider = _add_slider(vb, "Cash (₹)", 0.0, 100000.0, 500.0, func(v: float) -> void:
		HudState.current.cash = roundi(v)
		HudState.mark_dirty()
	)
	_wanted_slider = _add_slider(vb, "Wanted Stars", 0.0, 5.0, 1.0, func(v: float) -> void:
		HudState.current.wanted_level = roundi(v)
		HudState.mark_dirty()
	)
	_speed_slider = _add_slider(vb, "Speed (km/h)", 0.0, 220.0, 2.0, func(v: float) -> void:
		HudState.current.vehicle_speed_kmh = v
		HudState.mark_dirty()
	)
	_scale_slider = _add_slider(vb, "UI Scale", 0.8, 1.5, 0.05, func(v: float) -> void:
		HudState.current.ui_scale = v
		HudState.mark_dirty()
	)

	_vehicle_check = CheckButton.new()
	_vehicle_check.text = "In Vehicle"
	_vehicle_check.toggled.connect(func(on: bool) -> void:
		HudState.current.in_vehicle = on
		HudState.mark_dirty()
	)
	vb.add_child(_vehicle_check)

	_motion_check = CheckButton.new()
	_motion_check.text = "Reduced Motion"
	_motion_check.toggled.connect(func(on: bool) -> void:
		HudState.current.reduced_motion = on
		HudState.mark_dirty()
	)
	vb.add_child(_motion_check)

	_flash_check = CheckButton.new()
	_flash_check.text = "Reduced Flashing"
	_flash_check.toggled.connect(func(on: bool) -> void:
		HudState.current.reduced_flashing = on
		HudState.mark_dirty()
	)
	vb.add_child(_flash_check)

	_sync_controls_from_state()


func _add_slider(
	parent: VBoxContainer,
	title: String,
	min_v: float,
	max_v: float,
	step_v: float,
	on_change: Callable
) -> HSlider:
	var lbl: Label = Label.new()
	lbl.theme_type_variation = "CaptionLabel"
	lbl.text = title
	parent.add_child(lbl)
	var sl: HSlider = HSlider.new()
	sl.min_value = min_v
	sl.max_value = max_v
	sl.step = step_v
	sl.value_changed.connect(on_change)
	parent.add_child(sl)
	return sl


func _sync_controls_from_state() -> void:
	var s: HudSnapshot = HudState.current
	_hp_slider.set_value_no_signal(s.health)
	_armour_slider.set_value_no_signal(s.armour)
	_cash_slider.set_value_no_signal(float(s.cash))
	_wanted_slider.set_value_no_signal(float(s.wanted_level))
	_speed_slider.set_value_no_signal(s.vehicle_speed_kmh)
	_scale_slider.set_value_no_signal(s.ui_scale)
	_vehicle_check.set_pressed_no_signal(s.in_vehicle)
	_motion_check.set_pressed_no_signal(s.reduced_motion)
	_flash_check.set_pressed_no_signal(s.reduced_flashing)
