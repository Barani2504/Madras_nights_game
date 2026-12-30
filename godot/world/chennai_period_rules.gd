class_name ChennaiPeriodRules
extends RefCounted

## Phase 7 Period-Aware Rules & Official Rail Gauges (1 Godot unit = 1 metre).
## Ported from `src/game/world/chennaiPeriodData.ts` and `src/game/world/chennaiRailGraph.ts`.

const PERIOD_1987: String = "1987"
const PERIOD_2026: String = "2026"
const DEFAULT_PERIOD: String = PERIOD_1987

## Official rail gauges (m)
const BG_GAUGE_M: float = 1.676
const CMRL_GAUGE_M: float = 1.435
const METRO_VIADUCT_Y_M: float = 6.2
const WATER_SURFACE_Y_M: float = -0.15

## Period skyline caps (m)
const MAX_HEIGHT_1987_M: float = 54.0   # LIC Building (1959)
const MAX_HEIGHT_2026_M: float = 172.0  # Highliving District Tower-H


static func is_metro_visible(period: String) -> bool:
	return period == PERIOD_2026


static func is_mrts_visible(period: String) -> bool:
	return period == PERIOD_2026


static func max_skyline_m(period: String) -> float:
	return MAX_HEIGHT_2026_M if period == PERIOD_2026 else MAX_HEIGHT_1987_M


static func cap_building_height_m(raw_h_m: float, road_width_m: float, period: String) -> float:
	var h: float = maxf(3.5, raw_h_m)
	if period == PERIOD_2026:
		return clampf(h, 3.5, MAX_HEIGHT_2026_M)
	if road_width_m < 12.0:
		return clampf(h, 3.5, 12.0)
	if road_width_m < 18.0:
		return clampf(h, 3.5, 15.0)
	return clampf(h, 3.5, MAX_HEIGHT_1987_M)


static func toggle_period(current: String) -> String:
	return PERIOD_2026 if current == PERIOD_1987 else PERIOD_1987
