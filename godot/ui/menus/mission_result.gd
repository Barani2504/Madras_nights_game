class_name MissionResultScreen
extends Control

## Mission Result overlay (MISSION_PASSED | MISSION_FAILED | WASTED | BUSTED).
## Back (`pause` / `ui_cancel`) always continues cleanly.

signal continue_requested
signal retry_requested

var _title_lbl: Label
var _sub_lbl: Label
var _reward_lbl: Label


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme
	_build_ui()


func _unhandled_input(event: InputEvent) -> void:
	if visible and (event.is_action_pressed("pause") or event.is_action_pressed("ui_cancel")):
		continue_requested.emit()
		get_viewport().set_input_as_handled()


func _build_ui() -> void:
	var dim: ColorRect = ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = get_theme_color("night", "MarinaPalette")
	dim.modulate.a = 0.85
	add_child(dim)

	var center: CenterContainer = CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(center)

	var panel: PanelContainer = PanelContainer.new()
	panel.theme_type_variation = "DebugPanel"
	panel.custom_minimum_size = Vector2(640.0, 0.0)
	center.add_child(panel)

	var vb: VBoxContainer = VBoxContainer.new()
	vb.alignment = BoxContainer.ALIGNMENT_CENTER
	panel.add_child(vb)

	_title_lbl = Label.new()
	_title_lbl.theme_type_variation = "DisplayLabel"
	_title_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_sub_lbl = Label.new()
	_sub_lbl.theme_type_variation = "BodyLabel"
	_sub_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_reward_lbl = Label.new()
	_reward_lbl.theme_type_variation = "AmberLabel"
	_reward_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER

	var btn_row: HBoxContainer = HBoxContainer.new()
	btn_row.alignment = BoxContainer.ALIGNMENT_CENTER
	var cont_btn: Button = Button.new()
	cont_btn.text = "Continue"
	cont_btn.focus_mode = Control.FOCUS_ALL
	cont_btn.pressed.connect(func() -> void: continue_requested.emit())
	var retry_btn: Button = Button.new()
	retry_btn.text = "Retry Checkpoint"
	retry_btn.focus_mode = Control.FOCUS_ALL
	retry_btn.pressed.connect(func() -> void: retry_requested.emit())
	btn_row.add_child(cont_btn)
	btn_row.add_child(retry_btn)

	vb.add_child(_title_lbl)
	vb.add_child(_sub_lbl)
	vb.add_child(_reward_lbl)
	vb.add_child(btn_row)

	set_result("passed", "Salt Air & Sparkplugs", 800, true)
	cont_btn.call_deferred("grab_focus")


func set_result(kind: String, mission_title: String, cash_reward: int, gold_medal: bool) -> void:
	match kind:
		"passed":
			_title_lbl.text = "MISSION PASSED"
			_reward_lbl.text = "+ ₹ %d%s" % [cash_reward, " · GOLD" if gold_medal else ""]
		"failed":
			_title_lbl.text = "MISSION FAILED"
			_reward_lbl.text = ""
		"wasted":
			_title_lbl.text = "KNOCKED OUT"
			_reward_lbl.text = "Hospital fee pending"
		_:
			_title_lbl.text = "BUSTED"
			_reward_lbl.text = "Released at precinct"
	_sub_lbl.text = mission_title
	_reward_lbl.visible = not _reward_lbl.text.is_empty()
