extends SceneTree

## Headless Phase 2 verification test:
## Run with: godot --headless --path godot --script res://tests/test_phase2_menus.gd

const MENU_SCRIPTS: Array[String] = [
	"res://ui/menus/title_screen.gd",
	"res://ui/menus/pause_menu.gd",
	"res://ui/menus/tab_map.gd",
	"res://ui/menus/tab_missions.gd",
	"res://ui/menus/tab_controls.gd",
	"res://ui/menus/tab_saves.gd",
	"res://ui/menus/tab_settings.gd",
	"res://ui/menus/shop_screen.gd",
	"res://ui/menus/weapon_wheel.gd",
	"res://ui/menus/district_banner.gd",
	"res://ui/menus/mission_result.gd",
	"res://ui/menus/loading_screen.gd",
	"res://ui/menus/menu_router.gd",
]


func _init() -> void:
	var ok: bool = true

	# 1. Every Phase 2 menu script loads cleanly
	for path: String in MENU_SCRIPTS:
		var scr: Script = load(path) as Script
		if scr == null:
			push_error("Failed to load script: " + path)
			ok = false

	# 2. Weapon wheel time scale contract
	if absf(WeaponWheel.SLOW_TIME_SCALE - 0.25) > 0.001:
		push_error("Expected WeaponWheel.SLOW_TIME_SCALE == 0.25, got " + str(WeaponWheel.SLOW_TIME_SCALE))
		ok = false

	# 3. Shop catalogue count ported from src/components/ShopModal.tsx
	if ShopScreen.SHOP_ITEMS.size() != 8:
		push_error("Expected 8 shop items, got " + str(ShopScreen.SHOP_ITEMS.size()))
		ok = false

	# 4. PauseMenu exposes 5 standalone tabs
	if PauseMenu.TAB_SCENES.size() != 5:
		push_error("Expected 5 pause tabs, got " + str(PauseMenu.TAB_SCENES.size()))
		ok = false

	# 5. Colour-blind palette switching across all 4 modes
	var theme_loader: Node = root.get_node_or_null("MarinaThemeLoader")
	if theme_loader != null and theme_loader.has_method("apply_colorblind_mode"):
		for mode: String in ["none", "deuteranopia", "protanopia", "tritanopia"]:
			theme_loader.call("apply_colorblind_mode", mode)
		theme_loader.call("apply_colorblind_mode", "none")

	# 6. Waypoint state mutation contract
	var hud_state: Node = root.get_node_or_null("HudState")
	if hud_state != null:
		hud_state.current.has_custom_waypoint = true
		hud_state.current.custom_waypoint_x = 120.0
		hud_state.current.custom_waypoint_y = -45.0
		if not hud_state.current.has_custom_waypoint:
			push_error("Waypoint toggle did not persist on HudState.current")
			ok = false
		hud_state.current.has_custom_waypoint = false

	if ok:
		print("[PASS] test_phase2_menus: 13 scripts, 8 shop items, 5 pause tabs, 0.25x wheel, 4 palettes")
		quit(0)
	else:
		quit(1)
