class_name PauseTabSettings
extends Control

## Pause Menu Tab: Accessibility, subtitle size, colour-blind palettes, reduced motion,
## reduced flashing, UI scale (80–150%), and language selector.

var _scale_value: Label


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme
	_build_ui()


func _build_ui() -> void:
	var scroll: ScrollContainer = ScrollContainer.new()
	scroll.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(scroll)

	var vb: VBoxContainer = VBoxContainer.new()
	vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(vb)

	# Subtitle size
	var sub_btn: CheckButton = CheckButton.new()
	sub_btn.text = "Large Subtitles (30 px body text)"
	sub_btn.focus_mode = Control.FOCUS_ALL
	sub_btn.toggled.connect(func(on: bool) -> void: MarinaThemeLoader.set_subtitle_scale(on))
	vb.add_child(sub_btn)

	# Colour-blind palette selector
	var cb_lbl: Label = Label.new()
	cb_lbl.theme_type_variation = "TitleLabel"
	cb_lbl.text = "Colour-Blind Palette"
	vb.add_child(cb_lbl)
	var cb_row: HBoxContainer = HBoxContainer.new()
	for mode: String in ["none", "deuteranopia", "protanopia", "tritanopia"]:
		var b: Button = Button.new()
		b.text = mode.capitalize()
		b.focus_mode = Control.FOCUS_ALL
		var m_id: String = mode
		b.pressed.connect(func() -> void:
			MarinaThemeLoader.apply_colorblind_mode(m_id)
			HudState.mark_dirty()
		)
		cb_row.add_child(b)
	vb.add_child(cb_row)

	# Reduced motion & reduced flashing
	var rm_btn: CheckButton = CheckButton.new()
	rm_btn.text = "Reduced Motion (disable slide & cash count-up)"
	rm_btn.button_pressed = HudState.current.reduced_motion
	rm_btn.focus_mode = Control.FOCUS_ALL
	rm_btn.toggled.connect(func(on: bool) -> void:
		HudState.current.reduced_motion = on
		HudState.mark_dirty()
	)
	vb.add_child(rm_btn)

	var rf_btn: CheckButton = CheckButton.new()
	rf_btn.text = "Reduced Flashing"
	rf_btn.button_pressed = HudState.current.reduced_flashing
	rf_btn.focus_mode = Control.FOCUS_ALL
	rf_btn.toggled.connect(func(on: bool) -> void:
		HudState.current.reduced_flashing = on
		HudState.mark_dirty()
	)
	vb.add_child(rf_btn)

	# UI Scale slider (80% - 150%)
	var sc_row: HBoxContainer = HBoxContainer.new()
	var sc_lbl: Label = Label.new()
	sc_lbl.theme_type_variation = "BodyLabel"
	sc_lbl.text = "UI Scale"
	_scale_value = Label.new()
	_scale_value.theme_type_variation = "AmberLabel"
	_scale_value.text = "%d%%" % roundi(HudState.current.ui_scale * 100.0)
	sc_row.add_child(sc_lbl)
	sc_row.add_child(_scale_value)
	vb.add_child(sc_row)

	var sc_slider: HSlider = HSlider.new()
	sc_slider.min_value = 0.8
	sc_slider.max_value = 1.5
	sc_slider.step = 0.05
	sc_slider.value = HudState.current.ui_scale
	sc_slider.focus_mode = Control.FOCUS_ALL
	sc_slider.value_changed.connect(func(val: float) -> void:
		HudState.current.ui_scale = val
		_scale_value.text = "%d%%" % roundi(val * 100.0)
		HudState.mark_dirty()
	)
	vb.add_child(sc_slider)

	# Language switcher
	var lang_lbl: Label = Label.new()
	lang_lbl.theme_type_variation = "TitleLabel"
	lang_lbl.text = "Language / மொழி"
	vb.add_child(lang_lbl)
	var lang_row: HBoxContainer = HBoxContainer.new()
	for pair: Array in [["en", "English"], ["ta", "தமிழ்"], ["hi", "हिन्दी"]]:
		var lb: Button = Button.new()
		lb.text = str(pair[1])
		lb.focus_mode = Control.FOCUS_ALL
		var lid: String = str(pair[0])
		lb.pressed.connect(func() -> void:
			HudState.current.locale = lid
			if lid == "ta":
				HudState.apply_preset("tamil")
			elif lid == "en":
				HudState.apply_preset("on_foot")
			else:
				HudState.current.district_label = "मरीना बीच · कामराजर सालै"
				HudState.current.objective_text = "चेन्नई शहर में आगे बढ़ें"
				HudState.mark_dirty()
		)
		lang_row.add_child(lb)
	vb.add_child(lang_row)
