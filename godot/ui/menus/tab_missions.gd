class_name PauseTabMissions
extends Control

## Pause Menu Tab: Mission log & active objective selector (fake data until Phase 5+).

var _detail_label: Label


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme
	_build_ui()


func _build_ui() -> void:
	var hb: HBoxContainer = HBoxContainer.new()
	hb.set_anchors_preset(Control.PRESET_FULL_RECT)
	add_child(hb)

	var list_scroll: ScrollContainer = ScrollContainer.new()
	list_scroll.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	var list_vb: VBoxContainer = VBoxContainer.new()
	list_vb.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	list_scroll.add_child(list_vb)
	hb.add_child(list_scroll)

	var missions: Array[Array] = [
		["Ch 1 · Salt Air & Sparkplugs", "Marina Beach · Active", "Pick up ignition coils and return to Mani near the Lighthouse. Reward: ₹ 800."],
		["Ch 1 · Mylapore Bell Signal", "Mylapore · Upcoming", "Blend into the evening crowd near Kapaleeshwarar and photograph the courier handover. Reward: ₹ 1,200."],
		["Ch 2 · Bazaar Lights", "T. Nagar · Locked", "Unlock after Chapter 1: Coastal Break. Reward: ₹ 2,500."],
		["Ch 3 · Iron Junction", "Egmore · Locked", "Unlock after Chapter 2: Bazaar Lights. Reward: ₹ 4,000."],
		["Ch 4 · Harbour Tide Showdown", "George Town · Locked", "Unlock after Chapter 3: Iron Junction. Reward: ₹ 10,000."],
	]

	var first_btn: Button = null
	for m: Array in missions:
		var btn: Button = Button.new()
		btn.text = "%s — %s" % [str(m[0]), str(m[1])]
		btn.focus_mode = Control.FOCUS_ALL
		btn.alignment = HORIZONTAL_ALIGNMENT_LEFT
		var desc: String = str(m[2])
		btn.pressed.connect(func() -> void: _detail_label.text = desc)
		btn.focus_entered.connect(func() -> void: _detail_label.text = desc)
		list_vb.add_child(btn)
		if first_btn == null:
			first_btn = btn

	var detail_panel: PanelContainer = PanelContainer.new()
	detail_panel.theme_type_variation = "HudPanel"
	detail_panel.custom_minimum_size = Vector2(460.0, 0.0)
	var d_vb: VBoxContainer = VBoxContainer.new()
	var d_hdr: Label = Label.new()
	d_hdr.theme_type_variation = "TitleLabel"
	d_hdr.text = "MISSION BRIEF"
	_detail_label = Label.new()
	_detail_label.theme_type_variation = "BodyLabel"
	_detail_label.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	_detail_label.text = str(missions[0][2])
	d_vb.add_child(d_hdr)
	d_vb.add_child(_detail_label)
	detail_panel.add_child(d_vb)
	hb.add_child(detail_panel)

	if first_btn != null:
		first_btn.call_deferred("grab_focus")
