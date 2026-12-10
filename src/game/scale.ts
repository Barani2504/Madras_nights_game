/**
 * Marina Nights — Real-World Scale Contract (Madras 1987)
 *
 * Bridges the legacy Marina Coast world coordinate space (where a standard
 * 4.3 m Ambassador sedan spans 58 world units => 13.5 world units = 1 metre)
 * with exact real-world metric measurements for:
 *  - HUD telemetry (km/h speed, distance in metres, altitude)
 *  - Astronomical solar & atmospheric fog scale
 *  - Period-authentic 1987 Madras vehicle & architectural proportions
 *  - Future 1:1 metre GLB asset scaling via ModelRegistry
 */

/** Native world units per 1 real-world metre in the active Marina Coast map. */
export const WORLD_UNITS_PER_METER = 13.5;

/** Metres per 1 world unit. */
export const METERS_PER_WORLD_UNIT = 1 / WORLD_UNITS_PER_METER;

/** Standard 1987 Madras architectural floor height in metres and world units. */
export const STOREY_HEIGHT_M = 3.2;
export const STOREY_HEIGHT_WU = STOREY_HEIGHT_M * WORLD_UNITS_PER_METER; // 43.2 wu

/** Tallest building in Madras in 1987: LIC Building on Mount Road (54 m roof). */
export const MADRAS_1987_MAX_SKYLINE_M = 54;

/** Real-world 1987 Madras vehicle dimensions (metres) for model proportion audits. */
export const MADRAS_1987_VEHICLE_DIMENSIONS_M = {
  rusty_sedan: { label: 'Hindustan Ambassador Mark 4', lengthM: 4.32, widthM: 1.68, heightM: 1.60 },
  taxi: { label: 'Madras Black-Yellow Ambassador Taxi', lengthM: 4.32, widthM: 1.68, heightM: 1.64 },
  sports_coupe: { label: 'Contessa GT Fastback', lengthM: 4.55, widthM: 1.72, heightM: 1.38 },
  police_cruiser: { label: 'Madras Police Patrol', lengthM: 4.38, widthM: 1.70, heightM: 1.72 },
  armoured_van: { label: 'Treasury Armoured Van', lengthM: 5.45, widthM: 2.15, heightM: 2.45 },
  gold_truck: { label: 'Tata 1210 Gold Lorry', lengthM: 6.40, widthM: 2.35, heightM: 2.85 },
  auto_rickshaw: { label: 'Bajaj RE Auto-Rickshaw', lengthM: 2.63, widthM: 1.30, heightM: 1.71 },
  scooter: { label: 'Bajaj Chetak Scooter', lengthM: 1.78, widthM: 0.72, heightM: 1.12 },
  speedboat: { label: 'Bay Smuggler Launch', lengthM: 6.80, widthM: 2.30, heightM: 1.45 },
} as const;

/** Convert real-world metres to active Marina Coast world units. */
export function metersToWorld(meters: number): number {
  return meters * WORLD_UNITS_PER_METER;
}

/** Convert active Marina Coast world units to real-world metres. */
export function worldToMeters(worldUnits: number): number {
  return worldUnits * METERS_PER_WORLD_UNIT;
}

/** Convert world-units/second velocity to real-world km/h. */
export function worldSpeedToKmh(worldUnitsPerSec: number): number {
  const metersPerSec = Math.abs(worldUnitsPerSec) * METERS_PER_WORLD_UNIT;
  return Math.round(metersPerSec * 3.6);
}

/** Convert world-units/second velocity to metres/second. */
export function worldSpeedToMps(worldUnitsPerSec: number): number {
  return Math.abs(worldUnitsPerSec) * METERS_PER_WORLD_UNIT;
}

/** Format a world distance as a clean metric string (e.g. "145 m" or "1.2 km"). */
export function formatMetricDistance(worldUnits: number): string {
  const m = Math.max(0, worldToMeters(worldUnits));
  if (m >= 1000) {
    return `${(m / 1000).toFixed(2)} km`;
  }
  return `${Math.round(m)} m`;
}
