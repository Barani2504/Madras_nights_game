class_name ShopScreen
extends Control

## Shop Screen — exact item catalog & rupee prices ported from `src/components/ShopModal.tsx`.
## Back (`pause` / `ui_cancel`) always closes cleanly.

signal closed

const SHOP_ITEMS: Array[Dictionary] = [
	{ "id": "pipe", "name": "Iron Dock Pipe", "desc": "Heavy close-range melee hitter", "cost": 150, "weapon": true },
	{ "id": "pistol", "name": "9mm Service Pistol", "desc": "Reliable semi-auto sidearm", "cost": 450, "weapon": true },
	{ "id": "shotgun", "name": "Dockyard Pump Shotgun", "desc": "6-pellet close-quarters street clearer", "cost": 850, "weapon": true },
	{ "id": "smg", "name": "Port SMG", "desc": "High-fire-rate rapid street sweeper", "cost": 1100, "weapon": true },
	{ "id": "molotov", "name": "Kerosene Molotov", "desc": "Thrown incendiary bottle", "cost": 350, "weapon": true },
	{ "id": "grenade", "name": "Harbour Frag Grenade", "desc": "Bouncing timed explosive", "cost": 500, "weapon": true },
	{ "id": "armour", "name": "Kevlar Street Vest", "desc": "Restores Armour to 100%", "cost": 250, "weapon": false },
	{ "id": "medkit", "name": "Monsoon Medkit", "desc": "Restores Health to 100%", "cost": 120, "weapon": false },
]

var _cash_label: Label
var _status_label: Label


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme
	_build_ui()


func _unhandled_input(event: InputEvent) -> void:
	if visible and (event.is_action_pressed("pause") or event.is_action_pressed("ui_cancel")):
		closed.emit()
		get_viewport().set_input_as_handled()


func _build_ui() -> void:
	var bg: ColorRect = ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = get_theme_color("night", "MarinaPalette")
	bg.modulate.a = 0.88
	add_child(bg)

	var margin: MarginContainer = MarginContainer.new()
	margin.set_anchors_preset(Control.PRESET_FULL_RECT)
	var m: int = MarinaThemeLoader.SCREEN_MARGIN
	margin.add_theme_constant_override("margin_left", m)
	margin.add_theme_constant_override("margin_top", m)
	margin.add_theme_constant_override("margin_right", m)
	margin.add_theme_constant_override("margin_bottom", m)
	add_child(margin)

	var panel: PanelContainer = PanelContainer.new()
	panel.theme_type_variation = "DebugPanel"
	margin.add_child(panel)

	var vb: VBoxContainer = VBoxContainer.new()
	panel.add_child(vb)

	var hdr: HBoxContainer = HBoxContainer.new()
	var title: Label = Label.new()
	title.theme_type_variation = "DisplayLabel"
	title.text = "SUPPLY & ARMS"
	title.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	_cash_label = Label.new()
	_cash_label.theme_type_variation = "AmberLabel"
	_cash_label.text = "₹ %d" % HudState.current.cash
	var back_btn: Button = Button.new()
	back_btn.text = "Back (Esc)"
	back_btn.focus_mode = Control.FOCUS_ALL
	back_btn.pressed.connect(func() -> void: closed.emit())
	hdr.add_child(title)
	hdr.add_child(_cash_label)
	hdr.add_child(back_btn)
	vb.add_child(hdr)

	_status_label = Label.new()
	_status_label.theme_type_variation = "CaptionLabel"
	_status_label.text = "Select an item to purchase with cash."
	vb.add_child(_status_label)

	var scroll: ScrollContainer = ScrollContainer.new()
	scroll.size_flags_vertical = Control.SIZE_EXPAND_FILL
	var grid: GridContainer = GridContainer.new()
	grid.columns = 2
	grid.size_flags_horizontal = Control.SIZE_EXPAND_FILL
	scroll.add_child(grid)
	vb.add_child(scroll)

	var first_btn: Button = null
	for item: Dictionary in SHOP_ITEMS:
		var card: PanelContainer = PanelContainer.new()
		card.theme_type_variation = "HudPanel"
		card.size_flags_horizontal = Control.SIZE_EXPAND_FILL
		var c_vb: VBoxContainer = VBoxContainer.new()
		var n_lbl: Label = Label.new()
		n_lbl.theme_type_variation = "TitleLabel"
		n_lbl.text = str(item["name"])
		var d_lbl: Label = Label.new()
		d_lbl.theme_type_variation = "CaptionLabel"
		d_lbl.text = str(item["desc"])
		var buy_btn: Button = Button.new()
		buy_btn.text = "Buy · ₹ %d" % int(item["cost"])
		buy_btn.focus_mode = Control.FOCUS_ALL
		var copy_item: Dictionary = item
		buy_btn.pressed.connect(func() -> void: _buy_item(copy_item))
		c_vb.add_child(n_lbl)
		c_vb.add_child(d_lbl)
		c_vb.add_child(buy_btn)
		card.add_child(c_vb)
		grid.add_child(card)
		if first_btn == null:
			first_btn = buy_btn

	if first_btn != null:
		first_btn.call_deferred("grab_focus")


func _buy_item(item: Dictionary) -> void:
	var cost: int = int(item["cost"])
	var id: String = str(item["id"])
	if HudState.current.cash < cost:
		_status_label.text = "Not enough cash for %s." % str(item["name"])
		return
	HudState.current.cash -= cost
	if id == "armour":
		HudState.current.armour = HudState.current.max_armour
	elif id == "medkit":
		HudState.current.health = HudState.current.max_health
	elif bool(item["weapon"]):
		HudState.current.weapon = id
		HudState.current.weapon_label = str(item["name"])
		if not HudState.current.unlocked_weapons.has(id):
			HudState.current.unlocked_weapons.append(id)
	_cash_label.text = "₹ %d" % HudState.current.cash
	_status_label.text = "Purchased %s." % str(item["name"])
	HudState.enqueue_toast("Bought %s" % str(item["name"]))
	HudState.mark_dirty()
