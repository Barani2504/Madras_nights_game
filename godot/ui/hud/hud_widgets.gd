class_name HudWidgets
extends RefCounted

## Shared builders and animation helpers for MarinaHud (keeps `hud.gd` strictly < 300 lines).
## Zero hardcoded colours or font sizes — pulls strictly from `MarinaThemeLoader.theme`.

const ANIM_DURATION_SEC: float = 0.18


static func make_panel(variation: String) -> PanelContainer:
	var p: PanelContainer = PanelContainer.new()
	p.theme_type_variation = variation
	p.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return p


static func make_label(variation: String, wrap: bool = false) -> Label:
	var l: Label = Label.new()
	l.theme_type_variation = variation
	if wrap:
		l.autowrap_mode = TextServer.AUTOWRAP_WORD_SMART
	l.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return l


static func make_bar(variation: String, h: float) -> ProgressBar:
	var b: ProgressBar = ProgressBar.new()
	b.theme_type_variation = variation
	b.show_percentage = false
	b.min_value = 0.0
	b.max_value = 100.0
	b.custom_minimum_size = Vector2(480.0, h)
	b.mouse_filter = Control.MOUSE_FILTER_IGNORE
	return b


static func format_rupees(amount: int) -> String:
	return "₹ %d" % max(0, amount)


static func animate_panel_visibility(
	host: Node,
	state: Dictionary,
	panel: Control,
	show_it: bool,
	slide_y: float,
	reduced_motion: bool
) -> void:
	var prev: bool = bool(state.get(panel.get_instance_id(), false))
	if prev == show_it and panel.visible == show_it:
		return
	state[panel.get_instance_id()] = show_it
	if reduced_motion:
		panel.visible = show_it
		panel.modulate.a = 1.0 if show_it else 0.0
		return
	if show_it:
		panel.visible = true
		panel.modulate.a = 0.0
		var tw: Tween = host.create_tween()
		tw.set_parallel(true)
		tw.tween_property(panel, "modulate:a", 1.0, ANIM_DURATION_SEC)
		if absf(slide_y) > 0.01:
			var target_y: float = panel.position.y
			panel.position.y = target_y + slide_y
			tw.tween_property(panel, "position:y", target_y, ANIM_DURATION_SEC)
	else:
		var tw_out: Tween = host.create_tween()
		tw_out.tween_property(panel, "modulate:a", 0.0, ANIM_DURATION_SEC)
		tw_out.tween_callback(func() -> void: panel.visible = false)


static func build_top_center_stack() -> Dictionary:
	var box: VBoxContainer = VBoxContainer.new()
	box.set_anchors_preset(Control.PRESET_CENTER_TOP)
	box.grow_horizontal = Control.GROW_DIRECTION_BOTH
	box.alignment = BoxContainer.ALIGNMENT_CENTER
	box.custom_minimum_size = Vector2(560.0, 0.0)
	box.mouse_filter = Control.MOUSE_FILTER_IGNORE

	var toast_panel: PanelContainer = make_panel("HudPanel")
	var toast_label: Label = make_label("BodyLabel", true)
	toast_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	toast_panel.add_child(toast_label)

	var boss_panel: PanelContainer = make_panel("HudPanel")
	var b_vb: VBoxContainer = VBoxContainer.new()
	var boss_label: Label = make_label("TitleLabel")
	boss_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var boss_bar: ProgressBar = make_bar("CoralBar", 20.0)
	b_vb.add_child(boss_label)
	b_vb.add_child(boss_bar)
	boss_panel.add_child(b_vb)

	var stealth_panel: PanelContainer = make_panel("HudPanel")
	var st_vb: VBoxContainer = VBoxContainer.new()
	var st_lbl: Label = make_label("CaptionLabel")
	st_lbl.text = "STEALTH ALERT"
	st_lbl.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var stealth_bar: ProgressBar = make_bar("AmberBar", 16.0)
	st_vb.add_child(st_lbl)
	st_vb.add_child(stealth_bar)
	stealth_panel.add_child(st_vb)

	var vip_panel: PanelContainer = make_panel("HudPanel")
	var v_vb: VBoxContainer = VBoxContainer.new()
	var vip_label: Label = make_label("CaptionLabel")
	vip_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_CENTER
	var vip_bar: ProgressBar = make_bar("SeaBlueBar", 16.0)
	v_vb.add_child(vip_label)
	v_vb.add_child(vip_bar)
	vip_panel.add_child(v_vb)

	box.add_child(toast_panel)
	box.add_child(boss_panel)
	box.add_child(stealth_panel)
	box.add_child(vip_panel)
	return {
		"root": box,
		"toast_panel": toast_panel,
		"toast_label": toast_label,
		"boss_panel": boss_panel,
		"boss_label": boss_label,
		"boss_bar": boss_bar,
		"stealth_panel": stealth_panel,
		"stealth_bar": stealth_bar,
		"vip_panel": vip_panel,
		"vip_label": vip_label,
		"vip_bar": vip_bar,
	}


static func build_bottom_right_panel() -> Dictionary:
	var panel: PanelContainer = make_panel("HudPanel")
	panel.set_anchors_preset(Control.PRESET_BOTTOM_RIGHT)
	panel.grow_horizontal = Control.GROW_DIRECTION_BEGIN
	panel.grow_vertical = Control.GROW_DIRECTION_BEGIN
	var holder: VBoxContainer = VBoxContainer.new()

	var weapon_box: VBoxContainer = VBoxContainer.new()
	var w_cap: Label = make_label("CaptionLabel")
	w_cap.text = "EQUIPPED"
	w_cap.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	var weapon_label: Label = make_label("TitleLabel")
	weapon_label.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	weapon_box.add_child(w_cap)
	weapon_box.add_child(weapon_label)

	var vehicle_box: VBoxContainer = VBoxContainer.new()
	var vehicle_name: Label = make_label("CaptionLabel")
	vehicle_name.horizontal_alignment = HORIZONTAL_ALIGNMENT_RIGHT
	var sp_row: HBoxContainer = HBoxContainer.new()
	sp_row.alignment = BoxContainer.ALIGNMENT_END
	var vehicle_speed: Label = make_label("DisplayLabel")
	var vehicle_gear: Label = make_label("AmberLabel")
	sp_row.add_child(vehicle_speed)
	sp_row.add_child(vehicle_gear)
	var vehicle_hp_bar: ProgressBar = make_bar("SeaBlueBar", 16.0)
	vehicle_hp_bar.custom_minimum_size = Vector2(260.0, 16.0)
	vehicle_box.add_child(vehicle_name)
	vehicle_box.add_child(sp_row)
	vehicle_box.add_child(vehicle_hp_bar)

	holder.add_child(weapon_box)
	holder.add_child(vehicle_box)
	panel.add_child(holder)
	return {
		"root": panel,
		"weapon_box": weapon_box,
		"weapon_label": weapon_label,
		"vehicle_box": vehicle_box,
		"vehicle_name": vehicle_name,
		"vehicle_speed": vehicle_speed,
		"vehicle_gear": vehicle_gear,
		"vehicle_hp_bar": vehicle_hp_bar,
	}
