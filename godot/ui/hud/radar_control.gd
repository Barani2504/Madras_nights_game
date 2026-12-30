class_name RadarControl
extends Control

## Circular radar with health (Coral) and armour (Sea blue) arcs around the rim.
## Pulls every colour from the shared Theme (`MarinaPalette`) — zero hardcoded hexes.

const RADAR_RADIUS_BASE: float = 112.0
const ARC_THICKNESS: float = 10.0
const WORLD_RANGE_M: float = 70.0

var health_pct: float = 1.0
var armour_pct: float = 0.5
var player_angle: float = 0.0
var player_x: float = 0.0
var player_y: float = 0.0
var has_waypoint: bool = false
var waypoint_x: float = 0.0
var waypoint_y: float = 0.0
var blips: Array[Dictionary] = []


func _ready() -> void:
	custom_minimum_size = Vector2(264.0, 264.0)
	mouse_filter = Control.MOUSE_FILTER_IGNORE


func apply_snapshot(s: HudSnapshot) -> void:
	health_pct = clampf(s.health / maxf(1.0, s.max_health), 0.0, 1.0)
	armour_pct = clampf(s.armour / maxf(1.0, s.max_armour), 0.0, 1.0)
	player_angle = s.player_angle
	player_x = s.player_x
	player_y = s.player_y
	has_waypoint = s.has_waypoint
	waypoint_x = s.waypoint_x
	waypoint_y = s.waypoint_y
	blips = s.minimap_blips
	queue_redraw()


func _draw() -> void:
	var c_night: Color = get_theme_color("night", "MarinaPalette")
	var c_panel: Color = get_theme_color("panel", "MarinaPalette")
	var c_text: Color = get_theme_color("text", "MarinaPalette")
	var c_amber: Color = get_theme_color("amber", "MarinaPalette")
	var c_sea: Color = get_theme_color("sea_blue", "MarinaPalette")
	var c_coral: Color = get_theme_color("coral", "MarinaPalette")
	var c_border: Color = get_theme_color("border", "MarinaPalette")
	var c_track: Color = get_theme_color("track", "MarinaPalette")

	var center: Vector2 = size * 0.5
	var outer_r: float = minf(size.x, size.y) * 0.5 - 8.0
	var inner_r: float = maxf(40.0, outer_r - 18.0)

	# 1. Background circle & subtle Chennai coastal reference rings
	draw_circle(center, inner_r, c_panel)
	draw_arc(center, inner_r * 0.55, 0.0, TAU, 48, c_border, 1.5, true)
	draw_line(center + Vector2(-inner_r * 0.85, 0.0), center + Vector2(inner_r * 0.85, 0.0), c_border, 1.0)
	draw_line(center + Vector2(0.0, -inner_r * 0.85), center + Vector2(0.0, inner_r * 0.85), c_border, 1.0)
	draw_arc(center, inner_r, 0.0, TAU, 64, c_sea, 2.0, true)

	# 2. Outer arc tracks (left half = Health / Coral, right half = Armour / Sea blue)
	var hp_start: float = PI * 0.55
	var hp_span: float = PI * 0.90
	var ar_start: float = PI * 0.45
	var ar_span: float = -PI * 0.90

	draw_arc(center, outer_r, hp_start, hp_start + hp_span, 36, c_track, ARC_THICKNESS, true)
	if health_pct > 0.005:
		draw_arc(center, outer_r, hp_start, hp_start + hp_span * health_pct, 36, c_coral, ARC_THICKNESS, true)

	draw_arc(center, outer_r, ar_start, ar_start + ar_span, 36, c_track, ARC_THICKNESS, true)
	if armour_pct > 0.005:
		draw_arc(center, outer_r, ar_start, ar_start + ar_span * armour_pct, 36, c_sea, ARC_THICKNESS, true)

	# 3. Blips clamped smoothly inside inner radius
	var scale_px_per_m: float = (inner_r - 14.0) / WORLD_RANGE_M
	for b: Dictionary in blips:
		var bx: float = float(b.get("x", 0.0)) - player_x
		var by: float = float(b.get("y", 0.0)) - player_y
		var rel: Vector2 = Vector2(bx, by).rotated(-player_angle) * scale_px_per_m
		if rel.length() > inner_r - 12.0:
			rel = rel.normalized() * (inner_r - 12.0)
		var kind: String = str(b.get("kind", "target"))
		var col: Color = c_sea
		var rad: float = 5.0
		match kind:
			"enemy":
				col = c_coral
			"police":
				col = c_coral
				rad = 6.0
			"target":
				col = c_amber
				rad = 7.0
			"hideout":
				col = c_sea
				rad = 6.0
			"ally":
				col = c_text
			_:
				col = c_sea
		draw_circle(center + rel, rad, col)

	# 4. Waypoint chevron on rim
	if has_waypoint:
		var wp_rel: Vector2 = Vector2(waypoint_x - player_x, waypoint_y - player_y).rotated(-player_angle)
		if wp_rel.length() > 1.0:
			var wp_pos: Vector2 = center + wp_rel.normalized() * (inner_r - 4.0)
			draw_circle(wp_pos, 7.0, c_amber)
			draw_arc(wp_pos, 7.0, 0.0, TAU, 16, c_night, 2.0, true)

	# 5. Player heading arrow at centre
	var tip: Vector2 = center + Vector2(0.0, -14.0)
	var left: Vector2 = center + Vector2(-9.0, 10.0)
	var right: Vector2 = center + Vector2(9.0, 10.0)
	var notch: Vector2 = center + Vector2(0.0, 5.0)
	var pts: PackedVector2Array = PackedVector2Array([tip, right, notch, left])
	draw_colored_polygon(pts, c_text)
	draw_polyline(PackedVector2Array([tip, right, notch, left, tip]), c_night, 2.0, true)

	# 6. North cardinal pip rotated inversely with player heading
	var north_dir: Vector2 = Vector2(0.0, -1.0).rotated(-player_angle)
	var north_pos: Vector2 = center + north_dir * (inner_r - 2.0)
	draw_circle(north_pos, 10.0, c_night)
	draw_arc(north_pos, 10.0, 0.0, TAU, 16, c_text, 1.5, true)
	var f_cap: Font = get_theme_font("font", "CaptionLabel")
	var f_sz: int = get_theme_font_size("font_size", "CaptionLabel")
	draw_string(f_cap, north_pos + Vector2(-6.0, 7.0), "N", HORIZONTAL_ALIGNMENT_CENTER, -1.0, f_sz, c_text)
