extends Node

## Single shared Theme builder for Marina Nights (humid Madras night palette).
## NO hardcoded colours or font sizes are allowed inside HUD/menu scenes or scripts;
## every Control pulls styles, colours, spacing, and fonts exclusively from `theme`.
##
## Palette (exact Phase 1 specification):
##   Night (background)   : #0B1318
##   Panel (88% opacity)  : #12232C
##   Main text            : #EEF3F4
##   Muted text           : #9FB3BC
##   Amber (accent)       : #FFB366
##   Sea blue (info)      : #9FC1CC
##   Coral (danger/HP)    : #BB4738  (fills & icons only, never small text)

const COLOR_NIGHT: Color = Color("#0B1318")
const COLOR_PANEL: Color = Color("#12232C", 0.88)
const COLOR_PANEL_SOLID: Color = Color("#12232C", 0.96)
const COLOR_BORDER: Color = Color("#9FC1CC", 0.24)
const COLOR_BORDER_FOCUS: Color = Color("#FFB366", 0.92)
const COLOR_TEXT: Color = Color("#EEF3F4")
const COLOR_TEXT_MUTED: Color = Color("#9FB3BC")
const COLOR_AMBER: Color = Color("#FFB366")
const COLOR_SEA_BLUE: Color = Color("#9FC1CC")
const COLOR_CORAL: Color = Color("#BB4738")
const COLOR_TRACK: Color = Color("#0B1318", 0.72)

## Strict 1920×1080 base typography & spacing rules (nothing under 20 px!).
const FONT_SIZE_TITLE: int = 34
const FONT_SIZE_DISPLAY: int = 44
const FONT_SIZE_NUMBER: int = 32
const FONT_SIZE_BODY: int = 24
const FONT_SIZE_CAPTION: int = 20

const SPACING_BASE: int = 8
const SPACING_PANEL_PAD_X: int = 24
const SPACING_PANEL_PAD_Y: int = 16
const SCREEN_MARGIN: int = 48
const TOUCH_TARGET_MIN: int = 112

var theme: Theme
var font_title: Font
var font_body: Font
var font_mono: Font
var colorblind_mode: String = "none"


func apply_colorblind_mode(mode: String) -> void:
	colorblind_mode = mode
	var accent_amber: Color = COLOR_AMBER
	var accent_sea: Color = COLOR_SEA_BLUE
	var accent_coral: Color = COLOR_CORAL
	match mode:
		"deuteranopia", "protanopia":
			# High-contrast blue/gold separation for red-green deficiency
			accent_amber = Color("#FFD166")
			accent_sea = Color("#7CC4FA")
			accent_coral = Color("#E66F51")
		"tritanopia":
			# Cyan/vermilion separation for blue-yellow deficiency
			accent_amber = Color("#FF8A7A")
			accent_sea = Color("#78D5D7")
			accent_coral = Color("#D64550")
		_:
			pass
	if theme == null:
		return
	theme.set_color("amber", "MarinaPalette", accent_amber)
	theme.set_color("sea_blue", "MarinaPalette", accent_sea)
	theme.set_color("coral", "MarinaPalette", accent_coral)
	theme.set_color("font_color", "AmberLabel", accent_amber)
	theme.set_color("font_color", "SeaBlueLabel", accent_sea)
	theme.set_stylebox("fill", "AmberBar", _make_flat_bar(accent_amber, 4))
	theme.set_stylebox("fill", "SeaBlueBar", _make_flat_bar(accent_sea, 4))
	theme.set_stylebox("fill", "CoralBar", _make_flat_bar(accent_coral, 4))


func set_subtitle_scale(large: bool) -> void:
	if theme == null:
		return
	theme.set_font_size("font_size", "BodyLabel", 30 if large else FONT_SIZE_BODY)


func _ready() -> void:
	font_title = _load_font_with_fallback(
		"res://assets/fonts/BarlowCondensed-Bold.ttf",
		PackedStringArray(["Barlow Condensed", "Segoe UI Semibold", "Noto Sans Tamil", "Arial"]),
		700
	)
	font_body = _load_font_with_fallback(
		"res://assets/fonts/Outfit-Regular.ttf",
		PackedStringArray(["Outfit", "Segoe UI", "Noto Sans Tamil", "Nirmala UI", "Arial"]),
		400
	)
	font_mono = _load_font_with_fallback(
		"res://assets/fonts/JetBrainsMono-Medium.ttf",
		PackedStringArray(["JetBrains Mono", "Cascadia Mono", "Consolas", "Noto Sans Tamil"]),
		500
	)
	# Attach Tamil fallback font cleanly if present under res://assets/fonts/
	var tamil_path: String = "res://assets/fonts/NotoSansTamil-Regular.ttf"
	if ResourceLoader.exists(tamil_path):
		var tamil_font: Font = load(tamil_path) as Font
		if tamil_font != null:
			_append_fallback(font_title, tamil_font)
			_append_fallback(font_body, tamil_font)
			_append_fallback(font_mono, tamil_font)

	theme = _build_theme()


func _load_font_with_fallback(ttf_path: String, system_names: PackedStringArray, weight: int) -> Font:
	if ResourceLoader.exists(ttf_path):
		var loaded: Font = load(ttf_path) as Font
		if loaded != null:
			return loaded
	var sys: SystemFont = SystemFont.new()
	sys.font_names = system_names
	sys.font_weight = weight
	return sys


func _append_fallback(target: Font, fallback: Font) -> void:
	if target is FontFile:
		var ff: FontFile = target as FontFile
		var existing: Array[Font] = ff.fallbacks
		existing.append(fallback)
		ff.fallbacks = existing
	elif target is SystemFont:
		var sf: SystemFont = target as SystemFont
		var existing_sf: Array[Font] = sf.fallbacks
		existing_sf.append(fallback)
		sf.fallbacks = existing_sf


func _make_panel_style(bg: Color, border: Color, border_w: int = 1, radius: int = 8) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = bg
	sb.border_color = border
	sb.set_border_width_all(border_w)
	sb.set_corner_radius_all(radius)
	sb.content_margin_left = SPACING_PANEL_PAD_X
	sb.content_margin_right = SPACING_PANEL_PAD_X
	sb.content_margin_top = SPACING_PANEL_PAD_Y
	sb.content_margin_bottom = SPACING_PANEL_PAD_Y
	return sb


func _make_flat_bar(color: Color, radius: int = 4) -> StyleBoxFlat:
	var sb: StyleBoxFlat = StyleBoxFlat.new()
	sb.bg_color = color
	sb.set_corner_radius_all(radius)
	return sb


func _build_theme() -> Theme:
	var t: Theme = Theme.new()
	t.default_font = font_body
	t.default_font_size = FONT_SIZE_BODY

	# Named palette colours available cleanly via Control.get_theme_color(name, "MarinaPalette")
	t.set_color("night", "MarinaPalette", COLOR_NIGHT)
	t.set_color("panel", "MarinaPalette", COLOR_PANEL)
	t.set_color("text", "MarinaPalette", COLOR_TEXT)
	t.set_color("muted", "MarinaPalette", COLOR_TEXT_MUTED)
	t.set_color("amber", "MarinaPalette", COLOR_AMBER)
	t.set_color("sea_blue", "MarinaPalette", COLOR_SEA_BLUE)
	t.set_color("coral", "MarinaPalette", COLOR_CORAL)
	t.set_color("border", "MarinaPalette", COLOR_BORDER)
	t.set_color("track", "MarinaPalette", COLOR_TRACK)

	# Base Label defaults (body >= 24 px, crisp main text)
	t.set_font("font", "Label", font_body)
	t.set_font_size("font_size", "Label", FONT_SIZE_BODY)
	t.set_color("font_color", "Label", COLOR_TEXT)

	# Theme type variations
	t.set_type_variation("TitleLabel", "Label")
	t.set_font("font", "TitleLabel", font_title)
	t.set_font_size("font_size", "TitleLabel", FONT_SIZE_TITLE)
	t.set_color("font_color", "TitleLabel", COLOR_TEXT)

	t.set_type_variation("DisplayLabel", "Label")
	t.set_font("font", "DisplayLabel", font_title)
	t.set_font_size("font_size", "DisplayLabel", FONT_SIZE_DISPLAY)
	t.set_color("font_color", "DisplayLabel", COLOR_TEXT)

	t.set_type_variation("BodyLabel", "Label")
	t.set_font("font", "BodyLabel", font_body)
	t.set_font_size("font_size", "BodyLabel", FONT_SIZE_BODY)
	t.set_color("font_color", "BodyLabel", COLOR_TEXT)

	t.set_type_variation("CaptionLabel", "Label")
	t.set_font("font", "CaptionLabel", font_body)
	t.set_font_size("font_size", "CaptionLabel", FONT_SIZE_CAPTION)
	t.set_color("font_color", "CaptionLabel", COLOR_TEXT_MUTED)

	t.set_type_variation("AmberLabel", "Label")
	t.set_font("font", "AmberLabel", font_mono)
	t.set_font_size("font_size", "AmberLabel", FONT_SIZE_NUMBER)
	t.set_color("font_color", "AmberLabel", COLOR_AMBER)

	t.set_type_variation("SeaBlueLabel", "Label")
	t.set_font("font", "SeaBlueLabel", font_body)
	t.set_font_size("font_size", "SeaBlueLabel", FONT_SIZE_CAPTION)
	t.set_color("font_color", "SeaBlueLabel", COLOR_SEA_BLUE)

	t.set_type_variation("MonoNumber", "Label")
	t.set_font("font", "MonoNumber", font_mono)
	t.set_font_size("font_size", "MonoNumber", FONT_SIZE_NUMBER)
	t.set_color("font_color", "MonoNumber", COLOR_TEXT)

	t.set_type_variation("OutlineLabel", "Label")
	t.set_font("font", "OutlineLabel", font_body)
	t.set_font_size("font_size", "OutlineLabel", FONT_SIZE_BODY)
	t.set_color("font_color", "OutlineLabel", COLOR_TEXT)
	t.set_color("font_outline_color", "OutlineLabel", COLOR_NIGHT)
	t.set_constant("outline_size", "OutlineLabel", 6)

	# Panels
	var panel_sb: StyleBoxFlat = _make_panel_style(COLOR_PANEL, COLOR_BORDER, 1, 8)
	t.set_stylebox("panel", "PanelContainer", panel_sb)
	t.set_type_variation("HudPanel", "PanelContainer")
	t.set_stylebox("panel", "HudPanel", panel_sb)

	t.set_type_variation("DebugPanel", "PanelContainer")
	t.set_stylebox("panel", "DebugPanel", _make_panel_style(COLOR_PANEL_SOLID, COLOR_BORDER, 1, 8))

	# Buttons (visible Amber focus ring for keyboard/gamepad!)
	t.set_font("font", "Button", font_body)
	t.set_font_size("font_size", "Button", FONT_SIZE_CAPTION)
	t.set_color("font_color", "Button", COLOR_TEXT)
	t.set_color("font_hover_color", "Button", COLOR_AMBER)
	t.set_color("font_focus_color", "Button", COLOR_AMBER)
	t.set_stylebox("normal", "Button", _make_panel_style(COLOR_PANEL, COLOR_BORDER, 1, 8))
	t.set_stylebox("hover", "Button", _make_panel_style(COLOR_PANEL_SOLID, COLOR_SEA_BLUE, 2, 8))
	t.set_stylebox("focus", "Button", _make_panel_style(COLOR_PANEL_SOLID, COLOR_BORDER_FOCUS, 3, 8))
	t.set_stylebox("pressed", "Button", _make_panel_style(COLOR_AMBER, COLOR_AMBER, 2, 8))

	t.set_type_variation("TouchButton", "Button")
	var touch_norm: StyleBoxFlat = _make_panel_style(COLOR_PANEL, COLOR_BORDER, 2, 16)
	touch_norm.content_margin_left = 24
	touch_norm.content_margin_right = 24
	touch_norm.content_margin_top = 24
	touch_norm.content_margin_bottom = 24
	t.set_stylebox("normal", "TouchButton", touch_norm)
	t.set_font_size("font_size", "TouchButton", FONT_SIZE_BODY)

	# ProgressBars (one accent per bar/panel!)
	t.set_stylebox("background", "ProgressBar", _make_flat_bar(COLOR_TRACK, 4))
	t.set_stylebox("fill", "ProgressBar", _make_flat_bar(COLOR_SEA_BLUE, 4))

	t.set_type_variation("AmberBar", "ProgressBar")
	t.set_stylebox("background", "AmberBar", _make_flat_bar(COLOR_TRACK, 4))
	t.set_stylebox("fill", "AmberBar", _make_flat_bar(COLOR_AMBER, 4))

	t.set_type_variation("CoralBar", "ProgressBar")
	t.set_stylebox("background", "CoralBar", _make_flat_bar(COLOR_TRACK, 4))
	t.set_stylebox("fill", "CoralBar", _make_flat_bar(COLOR_CORAL, 4))

	t.set_type_variation("SeaBlueBar", "ProgressBar")
	t.set_stylebox("background", "SeaBlueBar", _make_flat_bar(COLOR_TRACK, 4))
	t.set_stylebox("fill", "SeaBlueBar", _make_flat_bar(COLOR_SEA_BLUE, 4))

	# Containers (8 px grid!)
	t.set_constant("separation", "VBoxContainer", SPACING_BASE)
	t.set_constant("separation", "HBoxContainer", SPACING_BASE * 2)

	return t
