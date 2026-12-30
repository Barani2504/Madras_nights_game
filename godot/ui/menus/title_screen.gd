class_name TitleScreen
extends Control

## Marina Nights Title Screen — calm humid Madras night aesthetic, full keyboard/gamepad focus.

signal start_story_requested
signal new_game_requested
signal explore_requested
signal saves_requested
signal settings_requested


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme
	_build_ui()


func _build_ui() -> void:
	var bg: ColorRect = ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = get_theme_color("night", "MarinaPalette")
	add_child(bg)

	var margin: MarginContainer = MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	var m: int = MarinaThemeLoader.SCREEN_MARGIN * 2
	margin.add_theme_constant_override("margin_left", m)
	margin.add_theme_constant_override("margin_top", m)
	margin.add_theme_constant_override("margin_right", m)
	margin.add_theme_constant_override("margin_bottom", m)
	add_child(margin)

	var vb: VBoxContainer = VBoxContainer.new()
	vb.alignment = BoxContainer.ALIGNMENT_CENTER
	margin.add_child(vb)

	var eyebrow: Label = Label.new()
	eyebrow.theme_type_variation = "SeaBlueLabel"
	eyebrow.text = "GREATER CHENNAI · 1987 MADRAS & 2026 MODERN"
	vb.add_child(eyebrow)

	var title: Label = Label.new()
	title.theme_type_variation = "DisplayLabel"
	title.text = "MARINA NIGHTS"
	vb.add_child(title)

	var sub: Label = Label.new()
	sub.theme_type_variation = "BodyLabel"
	sub.text = "An open-world drive across 444 km² of real Greater Chennai."
	vb.add_child(sub)

	var btn_col: VBoxContainer = VBoxContainer.new()
	btn_col.custom_minimum_size = Vector2(420.0, 0.0)
	var actions: Array[Array] = [
		["Continue Story", start_story_requested],
		["New Game", new_game_requested],
		["Explore Chennai (Free Roam)", explore_requested],
		["Save Slots", saves_requested],
		["Settings", settings_requested],
	]
	var first_btn: Button = null
	for pair: Array in actions:
		var b: Button = Button.new()
		b.text = str(pair[0])
		b.focus_mode = Control.FOCUS_ALL
		b.custom_minimum_size = Vector2(360.0, 64.0)
		var sig: Signal = pair[1]
		b.pressed.connect(func() -> void: sig.emit())
		btn_col.add_child(b)
		if first_btn == null:
			first_btn = b
	vb.add_child(btn_col)

	var footer: Label = Label.new()
	footer.theme_type_variation = "CaptionLabel"
	footer.text = "Map data © OpenStreetMap contributors (ODbL) · DataMeet (CC-BY-4.0)"
	vb.add_child(footer)

	if first_btn != null:
		first_btn.call_deferred("grab_focus")
