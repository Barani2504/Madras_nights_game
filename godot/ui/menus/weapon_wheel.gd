class_name WeaponWheel
extends Control

## Radial Weapon Wheel — slows simulation (`Engine.time_scale = 0.25`) while open
## and restores `1.0` cleanly on close. Full keyboard/gamepad/mouse support.

signal weapon_selected(weapon_id: String, display_name: String)
signal closed

const SLOW_TIME_SCALE: float = 0.25
const WEAPONS: Array[Array] = [
	["fists", "Fists"],
	["pipe", "Iron Pipe"],
	["pistol", "9mm Pistol"],
	["smg", "Port SMG"],
	["shotgun", "Pump Shotgun"],
	["molotov", "Molotov"],
	["grenade", "Frag Grenade"],
]

var _selected_idx: int = 0
var _wheel: Control
var _title_lbl: Label


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme
	Engine.time_scale = SLOW_TIME_SCALE
	_build_ui()


func _exit_tree() -> void:
	Engine.time_scale = 1.0


func _unhandled_input(event: InputEvent) -> void:
	if event.is_action_pressed("pause") or event.is_action_pressed("ui_cancel"):
		_close()
		get_viewport().set_input_as_handled()
	elif event.is_action_pressed("move_right") or event.is_action_pressed("weapon_next"):
		_selected_idx = (_selected_idx + 1) % WEAPONS.size()
		_refresh()
		get_viewport().set_input_as_handled()
	elif event.is_action_pressed("move_left"):
		_selected_idx = (_selected_idx - 1 + WEAPONS.size()) % WEAPONS.size()
		_refresh()
		get_viewport().set_input_as_handled()
	elif event.is_action_pressed("interact") or event.is_action_pressed("ui_accept"):
		_confirm()
		get_viewport().set_input_as_handled()


func _build_ui() -> void:
	var dim: ColorRect = ColorRect.new()
	dim.set_anchors_preset(Control.PRESET_FULL_RECT)
	dim.color = get_theme_color("night", "MarinaPalette")
	dim.modulate.a = 0.72
	add_child(dim)

	_wheel = Control.new()
	_wheel.set_anchors_preset(Control.PRESET_FULL_RECT)
	_wheel.draw.connect(_draw_wheel)
	_wheel.gui_input.connect(_on_wheel_input)
	add_child(_wheel)

	_title_lbl = Label.new()
	_title_lbl.theme_type_variation = "TitleLabel"
	_title_lbl.set_anchors_preset(Control.PRESET_CENTER)
	_title_lbl.position = Vector2(-180.0, -24.0)
	_title_lbl.custom_minimum_size = Vector2(360.0, 0.0)
	_title_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	add_child(_title_lbl)

	var hint: Label = Label.new()
	hint.theme_type_variation = "CaptionLabel"
	hint.set_anchors_preset(Control.PRESET_CENTER_BOTTOM)
	hint.position = Vector2(-260.0, -96.0)
	hint.custom_minimum_size = Vector2(520.0, 0.0)
	hint.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	hint.text = "0.25x SLOW-MO · Arrows / Click to select · Enter equip · Esc cancel"
	add_child(hint)
	_refresh()


func _on_wheel_input(event: InputEvent) -> void:
	if event is InputEventMouseMotion:
		var mm: InputEventMouseMotion = event as InputEventMouseMotion
		_pick_by_pos(mm.position)
	elif event is InputEventMouseButton and event.pressed:
		var mb: InputEventMouseButton = event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			_pick_by_pos(mb.position)
			_confirm()


func _pick_by_pos(pos: Vector2) -> void:
	var rel: Vector2 = pos - size * 0.5
	if rel.length() < 40.0:
		return
	var ang: float = fposmod(atan2(rel.y, rel.x) + PI * 0.5, TAU)
	_selected_idx = clampi(int((ang / TAU) * WEAPONS.size()), 0, WEAPONS.size() - 1)
	_refresh()


func _refresh() -> void:
	_title_lbl.text = str(WEAPONS[_selected_idx][1])
	_wheel.queue_redraw()


func _confirm() -> void:
	var pair: Array = WEAPONS[_selected_idx]
	HudState.current.weapon = str(pair[0])
	HudState.current.weapon_label = str(pair[1])
	HudState.mark_dirty()
	weapon_selected.emit(str(pair[0]), str(pair[1]))
	_close()


func _close() -> void:
	Engine.time_scale = 1.0
	closed.emit()


func _draw_wheel() -> void:
	var center: Vector2 = size * 0.5
	var outer_r: float = 290.0
	var inner_r: float = 140.0
	var c_panel: Color = get_theme_color("panel", "MarinaPalette")
	var c_amber: Color = get_theme_color("amber", "MarinaPalette")
	var c_border: Color = get_theme_color("border", "MarinaPalette")
	var c_text: Color = get_theme_color("text", "MarinaPalette")
	var f_body: Font = get_theme_font("font", "BodyLabel")
	var f_sz: int = get_theme_font_size("font_size", "CaptionLabel")

	_wheel.draw_circle(center, outer_r, c_panel)
	_wheel.draw_arc(center, outer_r, 0.0, TAU, 64, c_border, 2.0, true)
	_wheel.draw_arc(center, inner_r, 0.0, TAU, 48, c_border, 2.0, true)

	var step: float = TAU / WEAPONS.size()
	for i: int in range(WEAPONS.size()):
		var mid: float = -PI * 0.5 + (i + 0.5) * step
		var pos: Vector2 = center + Vector2(cos(mid), sin(mid)) * ((outer_r + inner_r) * 0.5)
		var is_sel: bool = i == _selected_idx
		if is_sel:
			_wheel.draw_arc(center, (outer_r + inner_r) * 0.5, mid - step * 0.45, mid + step * 0.45, 24, c_amber, 10.0, true)
		_wheel.draw_string(f_body, pos + Vector2(-56.0, 8.0), str(WEAPONS[i][1]), HORIZONTAL_ALIGNMENT_CENTER, 112.0, f_sz, c_amber if is_sel else c_text)
