class_name PauseTabMap
extends Control

## Pause Menu Tab: Interactive Chennai Map (drag, zoom-to-cursor, pinch, waypoint).
## Pulls all colours/fonts exclusively from `MarinaThemeLoader.theme`.

const MIN_ZOOM: float = 0.5
const MAX_ZOOM: float = 5.0

var _canvas: Control
var _zoom: float = 1.0
var _pan: Vector2 = Vector2.ZERO
var _dragging: bool = false
var _hint_label: Label
var _coords_label: Label


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme
	_build_ui()


func _build_ui() -> void:
	var vb: VBoxContainer = VBoxContainer.new()
	vb.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(vb)

	var top: HBoxContainer = HBoxContainer.new()
	var title: Label = Label.new()
	title.theme_type_variation = "TitleLabel"
	title.text = "GREATER CHENNAI MAP"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_coords_label = Label.new()
	_coords_label.theme_type_variation = "CaptionLabel"
	_coords_label.text = "Zoom: 1.0x"
	var clear_btn: Button = Button.new()
	clear_btn.text = "Clear Waypoint"
	clear_btn.focus_mode = Control.FOCUS_ALL
	clear_btn.pressed.connect(func() -> void:
		HudState.current.has_custom_waypoint = false
		HudState.mark_dirty()
		_canvas.queue_redraw()
	)
	top.add_child(title)
	top.add_child(_coords_label)
	top.add_child(clear_btn)
	vb.add_child(top)

	_canvas = Control.new()
	_canvas.size_flags_vertical = Control.SIZE_EXPAND_FILL
	_canvas.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_canvas.clip_contents = true
	_canvas.focus_mode = Control.FOCUS_ALL
	_canvas.draw.connect(_draw_map)
	_canvas.gui_input.connect(_on_map_input)
	vb.add_child(_canvas)

	_hint_label = Label.new()
	_hint_label.theme_type_variation = "CaptionLabel"
	_hint_label.text = "Drag or WASD/Arrows to pan · Scroll/Pinch to zoom · Right-click, double-click or F to set waypoint"
	vb.add_child(_hint_label)


func _process(delta: float) -> void:
	if not is_visible_in_tree():
		return
	var move: Vector2 = Input.get_vector("move_left", "move_right", "move_up", "move_down")
	if move.length_squared() > 0.01:
		_pan -= move * 420.0 * delta
		_canvas.queue_redraw()
	if Input.is_action_just_pressed("interact") and _canvas.has_focus():
		_set_waypoint_at(_canvas.size * 0.5)


func _on_map_input(event: InputEvent) -> void:
	if event is InputEventMouseButton:
		var mb: InputEventMouseButton = event as InputEventMouseButton
		if mb.button_index == MOUSE_BUTTON_LEFT:
			if mb.double_click and mb.pressed:
				_set_waypoint_at(mb.position)
			_dragging = mb.pressed
		elif mb.button_index == MOUSE_BUTTON_RIGHT and mb.pressed:
			_set_waypoint_at(mb.position)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_UP and mb.pressed:
			_zoom_at(mb.position, 1.15)
		elif mb.button_index == MOUSE_BUTTON_WHEEL_DOWN and mb.pressed:
			_zoom_at(mb.position, 1.0 / 1.15)
	elif event is InputEventMouseMotion and _dragging:
		var mm: InputEventMouseMotion = event as InputEventMouseMotion
		_pan += mm.relative
		_canvas.queue_redraw()
	elif event is InputEventMagnifyGesture:
		var mg: InputEventMagnifyGesture = event as InputEventMagnifyGesture
		_zoom_at(mg.position, mg.factor)


func _zoom_at(cursor: Vector2, factor: float) -> void:
	var old_z: float = _zoom
	_zoom = clampf(_zoom * factor, MIN_ZOOM, MAX_ZOOM)
	var center: Vector2 = _canvas.size * 0.5
	var rel: Vector2 = cursor - center - _pan
	_pan -= rel * ((_zoom / old_z) - 1.0)
	_coords_label.text = "Zoom: %.1fx" % _zoom
	_canvas.queue_redraw()


func _set_waypoint_at(screen_pos: Vector2) -> void:
	var world: Vector2 = _screen_to_world(screen_pos)
	HudState.current.has_custom_waypoint = true
	HudState.current.custom_waypoint_x = world.x
	HudState.current.custom_waypoint_y = world.y
	HudState.mark_dirty()
	_coords_label.text = "Waypoint: (%.0f, %.0f)" % [world.x, world.y]
	_canvas.queue_redraw()


func _screen_to_world(pos: Vector2) -> Vector2:
	var center: Vector2 = _canvas.size * 0.5
	return (pos - center - _pan) / (_zoom * 2.0)


func _world_to_screen(w: Vector2) -> Vector2:
	var center: Vector2 = _canvas.size * 0.5
	return center + _pan + w * (_zoom * 2.0)


func _draw_map() -> void:
	var c_night: Color = get_theme_color("night", "MarinaPalette")
	var c_panel: Color = get_theme_color("panel", "MarinaPalette")
	var c_border: Color = get_theme_color("border", "MarinaPalette")
	var c_sea: Color = get_theme_color("sea_blue", "MarinaPalette")
	var c_amber: Color = get_theme_color("amber", "MarinaPalette")
	var c_text: Color = get_theme_color("text", "MarinaPalette")
	var f_cap: Font = get_theme_font("font", "CaptionLabel")
	var f_sz: int = get_theme_font_size("font_size", "CaptionLabel")

	_canvas.draw_rect(Rect2(Vector2.ZERO, _canvas.size), c_night, true)

	# Faint Chennai grid lines (real MNG1 roads/water/rail connect in Phase 3!)
	var step_m: float = 40.0
	for gx: int in range(-4, 5):
		var a: Vector2 = _world_to_screen(Vector2(gx * step_m, -180.0))
		var b: Vector2 = _world_to_screen(Vector2(gx * step_m, 180.0))
		_canvas.draw_line(a, b, c_border, 1.0)
	for gy: int in range(-4, 5):
		var a2: Vector2 = _world_to_screen(Vector2(-180.0, gy * step_m))
		var b2: Vector2 = _world_to_screen(Vector2(180.0, gy * step_m))
		_canvas.draw_line(a2, b2, c_border, 1.0)

	# Sample district pins until Phase 3 feeds real MNG1 layers
	var pins: Array[Array] = [
		["Marina Beach", Vector2(72.0, 22.0)],
		["T. Nagar", Vector2(-18.0, 28.0)],
		["George Town", Vector2(68.0, -76.0)],
		["Anna Nagar", Vector2(-58.0, -52.0)],
		["Guindy", Vector2(-28.0, 86.0)],
	]
	for p: Array in pins:
		var sp: Vector2 = _world_to_screen(p[1] as Vector2)
		_canvas.draw_circle(sp, 6.0, c_sea)
		_canvas.draw_string(f_cap, sp + Vector2(10.0, 6.0), str(p[0]), HORIZONTAL_ALIGNMENT_LEFT, -1.0, f_sz, c_text)

	var player_sp: Vector2 = _world_to_screen(Vector2(HudState.current.player_x, HudState.current.player_y))
	_canvas.draw_circle(player_sp, 9.0, c_text)
	_canvas.draw_arc(player_sp, 9.0, 0.0, TAU, 16, c_panel, 2.0, true)

	if HudState.current.has_custom_waypoint:
		var wp_sp: Vector2 = _world_to_screen(Vector2(HudState.current.custom_waypoint_x, HudState.current.custom_waypoint_y))
		_canvas.draw_circle(wp_sp, 10.0, c_amber)
		_canvas.draw_arc(wp_sp, 14.0, 0.0, TAU, 24, c_amber, 2.0, true)
