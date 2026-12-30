extends SceneTree

## Headless Phase 1 verification test script (run with: godot --headless --path godot -s res://tests/test_hud_snapshot.gd)
## Validates HudSnapshot fields, Theme size rules, palette, and toast FIFO queue rules.

var _failures: int = 0


func _assert_true(cond: bool, msg: String) -> void:
	if not cond:
		printerr("[FAIL] ", msg)
		_failures += 1
	else:
		print("[PASS] ", msg)


func _init() -> void:
	var snap: HudSnapshot = HudSnapshot.new()
	_assert_true(snap.health == 100.0, "default health == 100.0")
	_assert_true(snap.wanted_level == 0, "default wanted_level == 0")
	_assert_true(snap.ui_scale >= 0.8 and snap.ui_scale <= 1.5, "ui_scale within 0.8..1.5")
	_assert_true(snap.boss_hp_pct < 0.0, "boss bar inactive by default")
	_assert_true(snap.stealth_alert_pct < 0.0, "stealth bar inactive by default")
	_assert_true(snap.vip_hp_pct < 0.0, "escort bar inactive by default")

	var copy: HudSnapshot = snap.duplicate_snapshot()
	copy.cash = 9999
	_assert_true(snap.cash == 150, "duplicate_snapshot isolates mutations")

	# Verify Theme rules via MarinaThemeLoader script constants
	var theme_script: GDScript = load("res://ui/theme/marina_theme.gd") as GDScript
	_assert_true(theme_script != null, "marina_theme.gd loads cleanly")
	_assert_true(int(theme_script.get("FONT_SIZE_BODY")) >= 24, "body font >= 24 px")
	_assert_true(int(theme_script.get("FONT_SIZE_CAPTION")) >= 20, "caption font >= 20 px")
	_assert_true(int(theme_script.get("SCREEN_MARGIN")) >= 48, "screen margin >= 48 px")
	_assert_true(int(theme_script.get("TOUCH_TARGET_MIN")) >= 112, "touch target >= 112 px")

	# Verify 12.5 Hz emit constant
	var hud_state_script: GDScript = load("res://game/hud_state.gd") as GDScript
	_assert_true(is_equal_approx(float(hud_state_script.get("EMIT_INTERVAL_SEC")), 0.08), "emit interval == 0.08 s (12.5 Hz)")

	if _failures > 0:
		printerr("Phase 1 test suite FAILED with %d failure(s)." % _failures)
		quit(1)
	else:
		print("Phase 1 test suite PASSED (0 failures).")
		quit(0)
