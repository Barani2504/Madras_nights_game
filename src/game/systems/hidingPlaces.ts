import type { DistrictId } from '../types';
import { getDistrictAt } from '../worldData';

export type HideoutKind =
  | 'alley_alcove'
  | 'under_bridge'
  | 'bush_grove'
  | 'crate_yard'
  | 'parking_nook';

export interface HidingSpot {
  readonly id: string;
  readonly name: string;
  readonly kind: HideoutKind;
  readonly x: number;
  readonly y: number;
  readonly radius: number;
  /** True when cars/bikes can pull inside (under-bridges, parking bays, crate yards). False for tight bushes/alleys. */
  readonly allowsVehicle: boolean;
  readonly district: DistrictId;
}

export interface PlayerHidingEvaluation {
  /** True when player is actively concealed from police inside a hideout or interior. */
  isHidden: boolean;
  /** True when player is physically inside a hiding zone (even if currently spotted). */
  inHideoutZone: boolean;
  /** True when police saw the player enter cover — player must break LOS first (GTA V rule). */
  compromised: boolean;
  /** True when inside a foot-only hideout (bush/tight alley) while still sitting in a vehicle. */
  vehicleTooLarge: boolean;
  /** Active hiding spot if inside one. */
  hideout: HidingSpot | null;
  /** Friendly status label for HUD (e.g. "Sundari Dock Crate Yard" or "Interior Refuge"). */
  label: string | null;
  /** Police sight distance multiplier when concealed (0.28 in hideout, 0.20 in interior, 1.0 exposed). */
  sightMultiplier: number;
  /** Additive evasion cooldown speed bonus when hidden (+0.95 in hideout, +1.10 in interior). */
  evadeBonusRate: number;
}

/**
 * 16 hand-placed 1987 Madras hiding spots spanning Harbour Row, Old Town, Film Street,
 * Marina Hills / Beach, and the Cooum River / Anna Salai bridge underpasses.
 * Coordinates use expanded world units (13.5 wu = 1 m) and are snapped safely clear
 * of building footprints & water at engine boot via `resolveSafeHidingSpots()`.
 */
export const RAW_HIDING_SPOTS: readonly Omit<HidingSpot, 'district'>[] = [
  // --- Harbour Row ---
  {
    id: 'hide_harbour_crates',
    name: 'Sundari Dock Crate Yard',
    kind: 'crate_yard',
    x: 14190,
    y: 16840,
    radius: 62,
    allowsVehicle: true,
  },
  {
    id: 'hide_fishmarket_alley',
    name: 'Fish Market Back Alley',
    kind: 'alley_alcove',
    x: 15030,
    y: 16815,
    radius: 52,
    allowsVehicle: false,
  },
  {
    id: 'hide_gears_yard',
    name: "Gears' Scrapyard Bay",
    kind: 'parking_nook',
    x: 14155,
    y: 16245,
    radius: 64,
    allowsVehicle: true,
  },
  {
    id: 'hide_prison_lane',
    name: 'Prison Wall Shadow Lane',
    kind: 'alley_alcove',
    x: 13585,
    y: 16475,
    radius: 54,
    allowsVehicle: false,
  },

  // --- Old Town ---
  {
    id: 'hide_bazaar_courtyard',
    name: 'Triplicane Bazaar Courtyard',
    kind: 'alley_alcove',
    x: 14415,
    y: 15060,
    radius: 54,
    allowsVehicle: false,
  },
  {
    id: 'hide_zafar_crates',
    name: 'Godown Cargo Stacks',
    kind: 'crate_yard',
    x: 13615,
    y: 14555,
    radius: 64,
    allowsVehicle: true,
  },
  {
    id: 'hide_press_alley',
    name: 'Mount Road Press Garage',
    kind: 'parking_nook',
    x: 15040,
    y: 15715,
    radius: 60,
    allowsVehicle: true,
  },

  // --- Film Street ---
  {
    id: 'hide_regal_backstage',
    name: 'Regal Cinema Backstage Bay',
    kind: 'parking_nook',
    x: 16045,
    y: 14595,
    radius: 64,
    allowsVehicle: true,
  },
  {
    id: 'hide_lotus_lane',
    name: 'Neon Lotus Service Alley',
    kind: 'alley_alcove',
    x: 16945,
    y: 15175,
    radius: 52,
    allowsVehicle: false,
  },
  {
    id: 'hide_radio_grove',
    name: 'Studio Casuarina Grove',
    kind: 'bush_grove',
    x: 16955,
    y: 14610,
    radius: 56,
    allowsVehicle: false,
  },

  // --- Marina Hills & Beach ---
  {
    id: 'hide_marina_palms_north',
    name: 'Marina Beach Palm Thicket',
    kind: 'bush_grove',
    x: 17615,
    y: 15840,
    radius: 60,
    allowsVehicle: false,
  },
  {
    id: 'hide_marina_palms_south',
    name: 'Lighthouse Casuarina Bushes',
    kind: 'bush_grove',
    x: 16260,
    y: 17025,
    radius: 58,
    allowsVehicle: false,
  },
  {
    id: 'hide_villa_hedge',
    name: 'Marina Hills Hedge Alcove',
    kind: 'bush_grove',
    x: 16950,
    y: 16330,
    radius: 56,
    allowsVehicle: false,
  },

  // --- Expanded Madras Bridge & Flyover Underpasses ---
  {
    id: 'hide_napier_underpass',
    name: 'Napier Bridge Underpass',
    kind: 'under_bridge',
    x: 16720,
    y: 5940,
    radius: 74,
    allowsVehicle: true,
  },
  {
    id: 'hide_anna_flyover',
    name: 'Anna Salai Flyover Pillars',
    kind: 'under_bridge',
    x: 10940,
    y: 11260,
    radius: 76,
    allowsVehicle: true,
  },
  {
    id: 'hide_chepauk_underpass',
    name: 'Chepauk Bridge Shadow',
    kind: 'under_bridge',
    x: 13960,
    y: 5960,
    radius: 72,
    allowsVehicle: true,
  },
];

export function createDefaultHidingSpots(): HidingSpot[] {
  return RAW_HIDING_SPOTS.map((spot) => ({
    ...spot,
    district: getDistrictAt(spot.x, spot.y),
  }));
}

/**
 * Snaps every hiding spot onto verified collision-free, non-water ground using the engine's
 * WorldCollision solver so no hideout ever sits inside a wall or river channel.
 */
export function resolveSafeHidingSpots(
  findSafeSpotNear: (x: number, y: number) => { x: number; y: number }
): HidingSpot[] {
  return RAW_HIDING_SPOTS.map((raw) => {
    const safe = findSafeSpotNear(raw.x, raw.y);
    return {
      ...raw,
      x: safe.x,
      y: safe.y,
      district: getDistrictAt(safe.x, safe.y),
    };
  });
}

export function createHidingEvalScratch(): PlayerHidingEvaluation {
  return {
    isHidden: false,
    inHideoutZone: false,
    compromised: false,
    vehicleTooLarge: false,
    hideout: null,
    label: null,
    sightMultiplier: 1.0,
    evadeBonusRate: 0,
  };
}

/**
 * Finds the hiding spot containing (x, y), if any (zero allocations).
 */
export function findHidingSpotAt(
  x: number,
  y: number,
  spots: readonly HidingSpot[]
): HidingSpot | null {
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    const dx = x - s.x;
    const dy = y - s.y;
    if (dx * dx + dy * dy <= s.radius * s.radius) {
      return s;
    }
  }
  return null;
}

/**
 * Finds the nearest usable hiding spot to guide a wanted player (zero allocations).
 */
export function findNearestHidingSpot(
  x: number,
  y: number,
  inVehicle: boolean,
  spots: readonly HidingSpot[]
): { spot: HidingSpot; dist: number } | null {
  let best: HidingSpot | null = null;
  let bestDistSq = Infinity;
  for (let i = 0; i < spots.length; i++) {
    const s = spots[i];
    if (inVehicle && !s.allowsVehicle) continue;
    const dx = s.x - x;
    const dy = s.y - y;
    const dSq = dx * dx + dy * dy;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      best = s;
    }
  }
  // Fall back to any hiding spot if player is in a car far from vehicle bays
  if (!best) {
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i];
      const dx = s.x - x;
      const dy = s.y - y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestDistSq) {
        bestDistSq = dSq;
        best = s;
      }
    }
  }
  return best ? { spot: best, dist: Math.sqrt(bestDistSq) } : null;
}

/**
 * GTA V-authentic hiding evaluation (mutates `out`, zero GC):
 * - Walk-in shop/safehouse interior while unseen conceals Kai completely.
 * - Entering a hiding spot while unseen (`!hadPoliceVisual`) & not firing shrinks police
 *   vision distance to 0.28x and speeds up evasion by +0.95x.
 * - Ducking into a hiding spot WHILE police actively watch you (`hadPoliceVisual === true`)
 *   marks cover as `compromised` — you must break LOS first!
 * - Tight bushes & narrow alleys cannot hide a car (`vehicleTooLarge = true` — step out on foot!).
 */
export function evaluatePlayerHiding(
  x: number,
  y: number,
  inVehicle: boolean,
  speed: number,
  hadPoliceVisual: boolean,
  recentlyFired: boolean,
  inInterior: boolean,
  spots: readonly HidingSpot[],
  out: PlayerHidingEvaluation
): PlayerHidingEvaluation {
  out.isHidden = false;
  out.inHideoutZone = false;
  out.compromised = false;
  out.vehicleTooLarge = false;
  out.hideout = null;
  out.label = null;
  out.sightMultiplier = 1.0;
  out.evadeBonusRate = 0;

  if (inInterior) {
    out.inHideoutZone = true;
    out.label = 'Interior Refuge';
    if (hadPoliceVisual || recentlyFired) {
      out.compromised = true;
      return out;
    }
    out.isHidden = true;
    out.sightMultiplier = 0.2;
    out.evadeBonusRate = 1.1;
    return out;
  }

  const spot = findHidingSpotAt(x, y, spots);
  if (!spot) {
    return out;
  }

  out.inHideoutZone = true;
  out.hideout = spot;
  out.label = spot.name;

  if (inVehicle && !spot.allowsVehicle) {
    out.vehicleTooLarge = true;
    return out;
  }

  // Must slow down / lay low rather than blasting through at full speed, and cannot shoot
  if (recentlyFired || hadPoliceVisual) {
    out.compromised = true;
    return out;
  }

  const maxHideSpeed = inVehicle ? 46 : 72;
  if (speed > maxHideSpeed) {
    return out;
  }

  out.isHidden = true;
  out.sightMultiplier = 0.28;
  out.evadeBonusRate = 0.95;
  return out;
}
