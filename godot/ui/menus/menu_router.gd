class_name MenuRouter
extends Control

## Phase 2 Menu Router — hosts and previews every standalone Phase 2 menu scene cleanly
## (`Title`, `Pause`, `Shop`, `WeaponWheel`, `DistrictBanner`, `MissionResult`, `Loading`).
## Press `F2` to toggle the preview bar (hidden by default so Phase 1 HUD stays unobstructed).

var _overlay: Control
var _banner: DistrictBanner
var _bar: HBoxContainer


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	theme = MarinaThemeLoader.theme

	var banner_packed: PackedScene = load("res://ui/menus/district_banner.tscn") as PackedScene
	if banner_packed != null:
		_banner = banner_packed.instantiate() as DistrictBanner
		add_child(_banner)

	_bar = HBoxContainer.new()
	_bar.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_bar.grow_horizontal = Control.GROW_DIRECTION_BOTH
	_bar.position = Vector2(0.0, 20.0)
	_bar.visible = false
	add_child(_bar)

	var items: Array[Array] = [
		["Title", "title"],
		["Pause", "pause"],
		["Shop", "shop"],
		["Wheel 0.25x", "wheel"],
		["Banner", "banner"],
		["Result", "result"],
		["Loading", "loading"],
	]
	for pair: Array in items:
		var btn: Button = Button.new()
		btn.text = str(pair[0])
		btn.focus_mode = Control.FOCUS_ALL
		var mid: String = str(pair[1])
		btn.pressed.connect(func() -> void: open_menu(mid))
		_bar.add_child(btn)


func _unhandled_input(event: InputEvent) -> void:
	if event is InputEventKey and event.pressed and not event.echo:
		var ke: InputEventKey = event as InputEventKey
		if ke.keycode == KEY_F2 and _bar != null:
			_bar.visible = not _bar.visible
			get_viewport().set_input_as_handled()
			return
	if _overlay != null and (event.is_action_pressed("pause") or event.is_action_pressed("ui_cancel")):
		close_overlay()
		get_viewport().set_input_as_handled()
		return
	if _overlay == null and event.is_action_pressed("pause"):
		open_menu("pause")
		get_viewport().set_input_as_handled()
	elif _overlay == null and event.is_action_pressed("weapon_next"):
		open_menu("wheel")
		get_viewport().set_input_as_handled()


func close_overlay() -> void:
	if _overlay != null:
		_overlay.queue_free()
		_overlay = null


func open_menu(menu_id: String, initial_tab: int = 0) -> void:
	close_overlay()
	match menu_id:
		"banner":
			if _banner != null:
				_banner.show_district("T. Nagar", "தி. நகர்")
			return
		"title":
			_spawn("res://ui/menus/title_screen.tscn")
			if _overlay != null:
				_overlay.connect("start_story_requested", close_overlay)
				_overlay.connect("new_game_requested", close_overlay)
				_overlay.connect("explore_requested", close_overlay)
				_overlay.connect("saves_requested", func() -> void: open_menu("pause", 3))
				_overlay.connect("settings_requested", func() -> void: open_menu("pause", 4))
		"pause":
			_spawn("res://ui/menus/pause_menu.tscn")
			if _overlay != null:
				_overlay.connect("resume_requested", close_overlay)
				if _overlay.has_method("select_tab"):
					_overlay.call("select_tab", initial_tab)
		"shop":
			_spawn("res://ui/menus/shop_screen.tscn")
			if _overlay != null:
				_overlay.connect("closed", close_overlay)
		"wheel":
			_spawn("res://ui/menus/weapon_wheel.tscn")
			if _overlay != null:
				_overlay.connect("closed", close_overlay)
		"result":
			_spawn("res://ui/menus/mission_result.tscn")
			if _overlay != null:
				_overlay.connect("continue_requested", close_overlay)
				_overlay.connect("retry_requested", close_overlay)
		"loading":
			_spawn("res://ui/menus/loading_screen.tscn")


func _spawn(path: String) -> void:
	var packed: PackedScene = load(path) as PackedScene
	if packed == null:
		return
	_overlay = packed.instantiate() as Control
	if _overlay != null:
		add_child(_overlay)
