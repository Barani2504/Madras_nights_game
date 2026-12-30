class_name PauseMenu
extends Control

## Pause Menu shell hosting 5 standalone tab scenes (`tab_map`, `tab_missions`,
## `tab_controls`, `tab_saves`, `tab_settings`). Back (`pause` / `ui_cancel`) always resumes.

signal resume_requested

const TAB_SCENES: Array[Array] = [
	["Map", "res://ui/menus/tab_map.tscn"],
	["Missions", "res://ui/menus/tab_missions.tscn"],
	["Controls", "res://ui/menus/tab_controls.tscn"],
	["Saves", "res://ui/menus/tab_saves.tscn"],
	["Settings", "res://ui/menus/tab_settings.tscn"],
]

var _content_holder: Control
var _active_tab_idx: int = -1
var _tab_buttons: Array[Button] = []


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme
	_build_ui()
	select_tab(0)


func _unhandled_input(event: InputEvent) -> void:
	if not visible:
		return
	if event.is_action_pressed("pause") or event.is_action_pressed("ui_cancel"):
		resume_requested.emit()
		get_viewport().set_input_as_handled()
	elif event is InputEventKey and event.pressed and not event.echo:
		var ke: InputEventKey = event as InputEventKey
		if ke.keycode == KEY_Q:
			select_tab(posmod(_active_tab_idx - 1, TAB_SCENES.size()))
			get_viewport().set_input_as_handled()
		elif ke.keycode == KEY_E:
			select_tab(posmod(_active_tab_idx + 1, TAB_SCENES.size()))
			get_viewport().set_input_as_handled()


func _build_ui() -> void:
	var bg: ColorRect = ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = get_theme_color("night", "MarinaPalette")
	bg.modulate.a = 0.90
	add_child(bg)

	var margin: MarginContainer = MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	var m: int = MarinaThemeLoader.SCREEN_MARGIN
	margin.add_theme_constant_override("margin_left", m)
	margin.add_theme_constant_override("margin_top", m)
	margin.add_theme_constant_override("margin_right", m)
	margin.add_theme_constant_override("margin_bottom", m)
	add_child(margin)

	var root_panel: PanelContainer = PanelContainer.new()
	root_panel.theme_type_variation = "DebugPanel"
	margin.add_child(root_panel)

	var vb: VBoxContainer = VBoxContainer.new()
	root_panel.add_child(vb)

	var nav: HBoxContainer = HBoxContainer.new()
	var title: Label = Label.new()
	title.theme_type_variation = "DisplayLabel"
	title.text = "PAUSED"
	nav.add_child(title)

	for i: int in range(TAB_SCENES.size()):
		var btn: Button = Button.new()
		btn.text = str(TAB_SCENES[i][0])
		btn.focus_mode = Control.FOCUS_ALL
		var idx: int = i
		btn.pressed.connect(func() -> void: select_tab(idx))
		_tab_buttons.append(btn)
		nav.add_child(btn)

	var spacer: Control = Control.new()
	spacer.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	nav.add_child(spacer)

	var resume_btn: Button = Button.new()
	resume_btn.text = "Resume (Esc)"
	resume_btn.focus_mode = Control.FOCUS_ALL
	resume_btn.pressed.connect(func() -> void: resume_requested.emit())
	nav.add_child(resume_btn)
	vb.add_child(nav)

	_content_holder = Control.new()
	_content_holder.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_content_holder.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	vb.add_child(_content_holder)


func select_tab(idx: int) -> void:
	if idx == _active_tab_idx or idx < 0 or idx >= TAB_SCENES.size():
		return
	_active_tab_idx = idx
	for c: Node in _content_holder.get_children():
		c.queue_free()
	var packed: PackedScene = load(str(TAB_SCENES[idx][1])) as PackedScene
	if packed != null:
		var inst: Node = packed.instantiate()
		_content_holder.add_child(inst)
	if idx < _tab_buttons.size():
		_tab_buttons[idx].call_deferred("grab_focus")
