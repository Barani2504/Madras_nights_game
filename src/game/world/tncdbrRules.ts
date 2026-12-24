/**
 * tncdbrRules.ts — TNCDBR 2019 (G.O. Ms. No. 18, Municipal Administration & Water Supply)
 * Road-Width, Setback, FSI, Special-Use, Layout Street Width & Period-Aware Skyline Rules.
 *
 * Verified caveats (Phase 2 audit):
 *  - Original TNCDBR 2019 non-high-rise threshold was 18.3 m (subsequently amended to 19.5 m
 *    with setbacks for Stilt+5 / G+5 in TN notifications; `19.5 m` kept for 2026 mode).
 *  - Setbacks, FSI (2.0 / 2.5 / 3.25), and special-use widths match the project reference PDF
 *    ("Chennai District: Roads & Tall Buildings Reference"); exact sub-clause applicability to
 *    pre-2019 plots differs — see `isHeritageNonConformingZone()` for older George Town stock.
 */

export type GamePeriod = '1987' | '2026';

export const DEFAULT_GAME_PERIOD: GamePeriod = '1987';

/**
 * Historic dense bazaar wards (Zone 1: George Town / Sowcarpet / Parry's Corner) contain
 * pre-TNCDBR non-conforming buildings (> 12 m on narrow lanes). Preserve their real OSM
 * heights/levels instead of retroactively clamping them down to modern lane caps.
 */
export function isHeritageNonConformingZone(zoneId: number | undefined): boolean {
  return zoneId === 1;
}

/**
 * Maximum permitted building height (meters) for a given abutting road width and game period.
 *  - < 9 m: 12 m (non-high-rise; G+2 / Stilt+3)
 *  - 9–12 m: 12 m
 *  - 12–18 m: 15 m in 1987 (19.5 m with 2026 setbacks)
 *  - 18–30.5 m: 19.5 m non-high-rise; high-rise allowed in 2026 with NOC
 *  - > 30.5 m: high-rise allowed in 2026; capped at LIC Building (54 m) in 1987
 */
export function maxBuildingHeightMeters(
  roadWidthM: number,
  period: GamePeriod = DEFAULT_GAME_PERIOD
): number {
  const w = Math.max(0, roadWidthM);
  if (w < 9) return 12;
  if (w < 12) return 12;
  if (w < 18) return period === '2026' ? 19.5 : 15;
  if (w <= 30.5) return period === '2026' ? 172 : 19.5;
  return period === '2026' ? 172 : 54;
}

/**
 * Front setback (meters) from the abutting road edge per TNCDBR table.
 *  - < 9 m -> 1.5 m
 *  - 9–18 m -> 3.0 m
 *  - 18–30.5 m -> 4.5 m
 *  - > 30.5 m -> 6.0 m
 */
export function frontSetbackMeters(roadWidthM: number): number {
  const w = Math.max(0, roadWidthM);
  if (w < 9) return 1.5;
  if (w < 18) return 3.0;
  if (w <= 30.5) return 4.5;
  return 6.0;
}

/**
 * Side / rear all-round setback (meters) by building height per TNCDBR table.
 *  - <= 7 m: 1.0 m
 *  - 7–12 m: 1.5 m
 *  - 12–16 m: 2.5 m
 *  - 16–18.3 m: 3.0 m
 *  - 18.3–30 m: 7.0 m
 *  - > 30 m: 7 m + 1 m per 6 m above 30 m, capped at 20 m
 */
export function sideRearSetbackMeters(buildingHeightM: number): number {
  const h = Math.max(0, buildingHeightM);
  if (h <= 7) return 1.0;
  if (h <= 12) return 1.5;
  if (h <= 16) return 2.5;
  if (h <= 18.3) return 3.0;
  if (h <= 30) return 7.0;
  return Math.min(20, 7 + Math.ceil((h - 30) / 6));
}

/** Floor Space Index (FSI) threshold by abutting road width. */
export function fsiForRoadWidth(roadWidthM: number): number {
  const w = Math.max(0, roadWidthM);
  if (w >= 18) return 3.25;
  if (w >= 15) return 2.5;
  if (w >= 12) return 2.0;
  return 1.5;
}

/** Minimum abutting road width (meters) required for special-use buildings. */
export function specialUseMinRoadWidth(use: string): number {
  const u = use.trim().toLowerCase();
  if (
    u.includes('star_hotel') ||
    u.includes('star hotel') ||
    u.includes('hotel') ||
    u.includes('multiplex') ||
    u.includes('mall')
  ) {
    return 18;
  }
  if (
    u.includes('community') ||
    u.includes('kalyana') ||
    u.includes('mandapam')
  ) {
    return 15;
  }
  if (
    u.includes('conference') ||
    u.includes('parking') ||
    u.includes('cinema') ||
    u.includes('theatre') ||
    u.includes('theater')
  ) {
    return 12;
  }
  return 9;
}

/** Minimum layout street width (meters) based on street length (PDF §1.3). */
export function layoutStreetMinWidth(lengthM: number): number {
  const len = Math.max(0, lengthM);
  if (len <= 120) return 7.2;
  if (len <= 240) return 10.0;
  return 12.0;
}
