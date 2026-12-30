extends Control

## Phase 1 Main Scene — Night background (#0B1318 from MarinaThemeLoader), HUD & Debug Panel.
## No 3D world yet (Phase 4 starts the playable T. Nagar 3D slice).


func _ready() -> void:
	set_anchors_preset(Control.PRESET_FULL_RECT)
	theme = MarinaThemeLoader.theme

	var bg: ColorRect = ColorRect.new()
	bg.set_anchors_preset(Control.PRESET_FULL_RECT)
	bg.color = MarinaThemeLoader.COLOR_NIGHT
	bg.mouse_filter = Control.MOUSE_FILTER_IGNORE
	add_child(bg)

	var hud: MarinaHud = MarinaHud.new()
	add_child(hud)

	var debug_panel: HudDebugPanel = HudDebugPanel.new()
	add_child(debug_panel)

	var menu_router: MenuRouter = MenuRouter.new()
	add_child(menu_router)
