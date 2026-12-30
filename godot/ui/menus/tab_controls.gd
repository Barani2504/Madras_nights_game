class_name PauseTabControls
extends Control

## Pause Menu Tab: Live InputMap remapping for all 14 Marina Nights actions.

const ACTIONS: Array[Array] = [
	["move_up", "Move Forward"],
	["move_down", "Move Backward"],
	["move_left", "Move Left"],
	["move_right", "Move Right"],
	["interact", "Interact / Enter Vehicle"],
	["fire", "Fire / Attack"],
	["sprint", "Sprint / Boost"],
	["dodge", "Roll / Drift"],
	["handbrake", "Handbrake / Jump"],
	["weapon_next", "Weapon Wheel / Next"],
	["radio_next", "Next Radio Station"],
	["horn", "Horn"],
	["pause", "Pause / Back"],
	["map", "Open Map"],
]

var _listening_action: String = ""
var _buttons: Dictionary = {}
var _status_label: Label


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme
	_build_ui()


func _build_ui() -> void:
	var vb: VBoxContainer = VBoxContainer.new()
	vb.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(vb)

	_status_label = Label.new()
	_status_label.theme_type_variation = "CaptionLabel"
	_status_label.text = "Select any binding and press a key or gamepad button to remap (Esc cancels)."
	vb.add_child(_status_label)

	var scroll: ScrollContainer = ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var grid: GridContainer = GridContainer.new()
	grid.columns = 2
	grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(grid)
	vb.add_child(scroll)

	for pair: Array in ACTIONS:
		var act_id: String = str(pair[0])
		var lbl: Label = Label.new()
		lbl.theme_type_variation = "BodyLabel"
		lbl.text = str(pair[1])
		lbl.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var btn: Button = Button.new()
		btn.focus_mode = Control.FOCUS_ALL
		btn.custom_minimum_size = Vector2(280.0, 56.0)
		btn.text = _label_for_action(act_id)
		btn.pressed.connect(func() -> void: _start_listen(act_id))
		_buttons[act_id] = btn
		grid.add_child(lbl)
		grid.add_child(btn)


func _start_listen(act_id: String) -> void:
	_listening_action = act_id
	_status_label.text = "Listening for new input for '%s'... (Esc cancels)" % act_id
	var btn: Button = _buttons.get(act_id) as Button
	if btn != null:
		btn.text = "Press key..."


func _input(event: InputEvent) -> void:
	if _listening_action.is_empty():
		return
	if event is InputEventKey and event.pressed and not event.echo:
		var ke: InputEventKey = event as InputEventKey
		if ke.keycode == KEY_ESCAPE:
			_finish_listen(false)
		else:
			_replace_binding(_listening_action, ke)
			_finish_listen(true)
		get_viewport().set_input_as_handled()
	elif event is InputEventJoypadButton and event.pressed:
		_replace_binding(_listening_action, event)
		_finish_listen(true)
		get_viewport().set_input_as_handled()


func _replace_binding(act_id: String, ev: InputEvent) -> void:
	if not InputMap.has_action(act_id):
		return
	InputMap.action_erase_events(act_id)
	InputMap.action_add_event(act_id, ev)


func _finish_listen(saved: bool) -> void:
	var prev_id: String = _listening_action
	_listening_action = ""
	var btn: Button = _buttons.get(prev_id) as Button
	if btn != null:
		btn.text = _label_for_action(prev_id)
	_status_label.text = ("Updated binding for '%s'." % prev_id) if saved else "Remap cancelled."


func _label_for_action(act_id: String) -> String:
	if not InputMap.has_action(act_id):
		return "Unbound"
	var events: Array[InputEvent] = InputMap.action_get_events(act_id)
	if events.is_empty():
		return "Unbound"
	return events[0].as_text()
