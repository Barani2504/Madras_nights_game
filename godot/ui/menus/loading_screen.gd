class_name LoadingScreen
extends Control

## Calm Night Loading Screen with progress bar and Chennai tip line.

var _bar: ProgressBar
var _tip_lbl: Label


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme

	var bg: ColorRect = ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = get_theme_color("night", "MarinaPalette")
	add_child(bg)

	var center: CenterContainer = CenterContainer.new()
	center.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(center)

	var vb: VBoxContainer = VBoxContainer.new()
	vb.alignment = BoxContainer.ALIGNMENT_CENTER
	vb.custom_minimum_size = Vector2(640.0, 0.0)
	center.add_child(vb)

	var title: Label = Label.new()
	title.theme_type_variation = "DisplayLabel"
	title.text = "LOADING GREATER CHENNAI"
	title.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_bar = ProgressBar.new()
	_bar.theme_type_variation = "AmberBar"
	_bar.show_percentage = false
	_bar.custom_minimum_size = Vector2(640.0, 20.0)
	_bar.value = 65.0
	_tip_lbl = Label.new()
	_tip_lbl.theme_type_variation = "CaptionLabel"
	_tip_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_tip_lbl.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_tip_lbl.text = "Tip: Traffic keeps left across all 15 Greater Chennai Corporation zones."
	vb.add_child(title)
	vb.add_child(_bar)
	vb.add_child(_tip_lbl)


func set_progress(pct: float, tip: String = "") -> void:
	_bar.value = clampf(pct, 0.0, 100.0)
	if not tip.is_empty():
		_tip_lbl.text = tip
