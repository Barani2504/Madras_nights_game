class_name WantedSystem
extends RefCounted

## Phase 8 Wanted Heat System (0-5 stars, active -> cooldown -> clear).
## Mirrors HUD fields (`wanted_level`, `wanted_cooldown_pct`, `wanted_phase`).

const MAX_STARS: int = 5
const COOLDOWN_SEC_PER_STAR: float = 12.0

var level: int = 0
var phase: String = "clear"
var cooldown_remaining: float = 0.0
var cooldown_duration: float = COOLDOWN_SEC_PER_STAR


func add_heat(stars: int = 1) -> void:
	level = clampi(level + stars, 0, MAX_STARS)
	if level > 0:
		phase = "active"
		cooldown_duration = float(level) * COOLDOWN_SEC_PER_STAR
		cooldown_remaining = cooldown_duration
	sync_hud()


func begin_evasion() -> void:
	if level > 0:
		phase = "cooldown"
		cooldown_duration = float(level) * COOLDOWN_SEC_PER_STAR
		cooldown_remaining = cooldown_duration
		sync_hud()


func clear_heat() -> void:
	level = 0
	phase = "clear"
	cooldown_remaining = 0.0
	sync_hud()


func step(delta: float) -> void:
	if level <= 0 or phase != "cooldown":
		return
	cooldown_remaining = maxf(0.0, cooldown_remaining - delta)
	if cooldown_remaining <= 0.0:
		level -= 1
		if level <= 0:
			clear_heat()
		else:
			cooldown_duration = float(level) * COOLDOWN_SEC_PER_STAR
			cooldown_remaining = cooldown_duration
	sync_hud()


func cooldown_pct() -> float:
	if level <= 0 or phase != "cooldown" or cooldown_duration <= 0.0:
		return 0.0
	return clampf(cooldown_remaining / cooldown_duration, 0.0, 1.0)


func sync_hud() -> void:
	HudState.current.wanted_level = level
	HudState.current.wanted_phase = phase
	HudState.current.wanted_cooldown_pct = cooldown_pct()
	HudState.mark_dirty()
