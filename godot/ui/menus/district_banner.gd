class_name DistrictBanner
extends Control

## Bilingual English + Tamil District Banner (calm fade + 12 px slide, respects reduced motion).

const DISPLAY_SEC: float = 3.2

var _panel: PanelContainer
var _en_label: Label
var _ta_label: Label
var _timer: float = 0.0


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	mouse_filter = Control.MOUSE_FILTER_IGNORE
	theme = MarinaThemeLoader.theme

	_panel = PanelContainer.new()
	_panel.theme_type_variation = "HudPanel"
	_panel.set_anchors_preset(Control.PRESET_CENTER_TOP)
	_panel.position = Vector2(-240.0, 120.0)
	_panel.custom_minimum_size = Vector2(480.0, 0.0)
	_panel.mouse_filter = Control.MOUSE_FILTER_IGNORE
	_panel.visible = false
	add_child(_panel)

	var vb: VBoxContainer = VBoxContainer.new()
	_en_label = Label.new()
	_en_label.theme_type_variation = "DisplayLabel"
	_en_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	_ta_label = Label.new()
	_ta_label.theme_type_variation = "AmberLabel"
	_ta_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	vb.add_child(_en_label)
	vb.add_child(_ta_label)
	_panel.add_child(vb)


func show_district(name_en: String, name_ta: String) -> void:
	_en_label.text = name_en
	_ta_label.text = name_ta
	_timer = DISPLAY_SEC
	_panel.visible = true
	if HudState.current.reduced_motion:
		_panel.modulate.a = 1.0
		return
	_panel.modulate.a = 0.0
	var tw: Tween = create_tween()
	tw.tween_property(_panel, "modulate:a", 1.0, 0.18)


func _process(delta: float) -> void:
	if _timer > 0.0:
		_timer -= delta
		if _timer <= 0.0:
			if HudState.current.reduced_motion:
				_panel.visible = false
			else:
				var tw: Tween = create_tween()
				tw.tween_property(_panel, "modulate:a", 0.0, 0.18)
				tw.tween_callback(func() -> void: _panel.visible = false)
