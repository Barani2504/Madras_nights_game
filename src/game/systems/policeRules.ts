/**
 * Marina Nights — Rewritten Police Penal Code, Star Escalation & Tactical Response Rules
 *
 * Pure, deterministic, zero-GC rules engine governing:
 * 1. Explicit 5-Star Penal Code & Offense Ledger:
 *    - Every crime has clear minStar, maxStar, witness requirement, and offense-count thresholds.
 *    - Petty crimes (car theft, public gunfire, witness call, civilian assault) strictly cap at 1★.
 *    - First civilian homicide is 1★; 2–3 is 2★; 4+ rampage caps at 3★ (civilians alone NEVER trigger 4★–5★).
 *    - Resisting arrest / assaulting a cop / hijacking a cruiser / repeated police ramming caps at 2★.
 *    - Killing a cop or destroying a cruiser triggers 3★; 4★ and 5★ require sustained anti-police escalation.
 * 2. Realistic Dispatch Arrival & Staggered Response Pacing:
 *    - When no police unit is already on scene, crimes enter a realistic `dispatching` window
 *      (6.5s at 1★ down to 3.5s at 4★–5★) before the first cruiser rolls in from 820–1040 wu away.
 *    - Foot officers deploy AFTER cruisers arrive (staggered timer) rather than teleporting beside the player.
 * 3. Real Line-of-Sight + Vision Cone visual detection (building occlusion + GTA V car-swap stealth).
 * 4. Evasion cooldown rate & tactical lead-pursuit / perimeter-search steering.
 */

import type { WeaponId } from '../types';

export type CrimeKind =
  | 'witness_report'
  | 'gunfire_public'
  | 'car_theft'
  | 'ram_police_vehicle'
  | 'assault_civilian'
  | 'assault_police'
  | 'steal_police_vehicle'
  | 'kill_civilian'
  | 'kill_police'
  | 'vehicle_explosion'
  | 'destroy_police_vehicle'
  | 'resist_arrest';

export type WantedPhase = 'clear' | 'dispatching' | 'pursuit' | 'searching' | 'evading';

export interface CrimeLedger {
  civilianKills: number;
  policeKills: number;
  policeVehiclesDestroyed: number;
  explosions: number;
  policeRams: number;
  pettyOffenses: number;
  /** Aggregate anti-police escalation score driving 3★ -> 4★ -> 5★ progression. */
  felonyScore: number;
}

export function createEmptyCrimeLedger(): CrimeLedger {
  return {
    civilianKills: 0,
    policeKills: 0,
    policeVehiclesDestroyed: 0,
    explosions: 0,
    policeRams: 0,
    pettyOffenses: 0,
    felonyScore: 0,
  };
}

export function resetCrimeLedger(ledger: CrimeLedger): void {
  ledger.civilianKills = 0;
  ledger.policeKills = 0;
  ledger.policeVehiclesDestroyed = 0;
  ledger.explosions = 0;
  ledger.policeRams = 0;
  ledger.pettyOffenses = 0;
  ledger.felonyScore = 0;
}

export interface CrimeRule {
  readonly kind: CrimeKind;
  /** Minimum star rating immediately triggered if witnessed/reported. */
  readonly minStar: number;
  /** Hard ceiling: this crime alone can NEVER push wanted level above `maxStar`. */
  readonly maxStar: number;
  /** Severity score added toward escalation within [minStar..maxStar]. */
  readonly severityPoints: number;
  /** Per-crime deduplication window (seconds) so rapid duplicate hits don't double-count. */
  readonly dedupCooldownSec: number;
  /** If true, crime only alerts police when a police unit or civilian witness sees/hears it. */
  readonly requiresWitnessOrPolice: boolean;
  /** If true, implies direct police contact (radio alert even without bystander witness). */
  readonly directPoliceContact: boolean;
  /** Short dispatch callout code/phrase. */
  readonly dispatchLabel: string;
}

export const CRIME_RULES: Record<CrimeKind, CrimeRule> = {
  witness_report: {
    kind: 'witness_report',
    minStar: 1,
    maxStar: 1,
    severityPoints: 8,
    dedupCooldownSec: 6.0,
    requiresWitnessOrPolice: false,
    directPoliceContact: false,
    dispatchLabel: '10-15 · Civilian disturbance reported',
  },
  gunfire_public: {
    kind: 'gunfire_public',
    minStar: 1,
    maxStar: 1,
    severityPoints: 10,
    dedupCooldownSec: 5.0,
    requiresWitnessOrPolice: true,
    directPoliceContact: false,
    dispatchLabel: '10-71 · Shots fired in public',
  },
  car_theft: {
    kind: 'car_theft',
    minStar: 1,
    maxStar: 1,
    severityPoints: 12,
    dedupCooldownSec: 5.0,
    requiresWitnessOrPolice: true,
    directPoliceContact: false,
    dispatchLabel: '10-35 · Grand theft auto reported',
  },
  assault_civilian: {
    kind: 'assault_civilian',
    minStar: 1,
    maxStar: 1,
    severityPoints: 10,
    dedupCooldownSec: 3.5,
    requiresWitnessOrPolice: true,
    directPoliceContact: false,
    dispatchLabel: '10-10 · Civilian assault in progress',
  },
  ram_police_vehicle: {
    kind: 'ram_police_vehicle',
    minStar: 1,
    maxStar: 2,
    severityPoints: 14,
    dedupCooldownSec: 3.5,
    requiresWitnessOrPolice: false,
    directPoliceContact: true,
    dispatchLabel: '10-50 · Suspect rammed patrol cruiser',
  },
  assault_police: {
    kind: 'assault_police',
    minStar: 2,
    maxStar: 2,
    severityPoints: 20,
    dedupCooldownSec: 2.5,
    requiresWitnessOrPolice: false,
    directPoliceContact: true,
    dispatchLabel: '10-13 · Officer under attack — weapons free',
  },
  resist_arrest: {
    kind: 'resist_arrest',
    minStar: 2,
    maxStar: 2,
    severityPoints: 18,
    dedupCooldownSec: 4.0,
    requiresWitnessOrPolice: false,
    directPoliceContact: true,
    dispatchLabel: '10-15 · Armed resistance to arrest',
  },
  steal_police_vehicle: {
    kind: 'steal_police_vehicle',
    minStar: 2,
    maxStar: 2,
    severityPoints: 22,
    dedupCooldownSec: 5.0,
    requiresWitnessOrPolice: false,
    directPoliceContact: true,
    dispatchLabel: '10-35P · Patrol cruiser hijacked',
  },
  kill_civilian: {
    kind: 'kill_civilian',
    minStar: 1,
    maxStar: 3,
    severityPoints: 16,
    dedupCooldownSec: 0.75,
    requiresWitnessOrPolice: true,
    directPoliceContact: false,
    dispatchLabel: '10-31 · Civilian homicide reported',
  },
  vehicle_explosion: {
    kind: 'vehicle_explosion',
    minStar: 2,
    maxStar: 3,
    severityPoints: 22,
    dedupCooldownSec: 3.0,
    requiresWitnessOrPolice: true,
    directPoliceContact: false,
    dispatchLabel: '10-70 · Public explosion and arson',
  },
  kill_police: {
    kind: 'kill_police',
    minStar: 3,
    maxStar: 5,
    severityPoints: 34,
    dedupCooldownSec: 0.5,
    requiresWitnessOrPolice: false,
    directPoliceContact: true,
    dispatchLabel: '10-99 · Officer down — high-priority pursuit',
  },
  destroy_police_vehicle: {
    kind: 'destroy_police_vehicle',
    minStar: 3,
    maxStar: 5,
    severityPoints: 42,
    dedupCooldownSec: 2.0,
    requiresWitnessOrPolice: false,
    directPoliceContact: true,
    dispatchLabel: '10-99V · Patrol unit destroyed — heavy backup requested',
  },
};

export interface StarResponseProfile {
  readonly stars: number;
  readonly title: string;
  /** False at 1★ (batons & arrest attempt only); true at 2★–5★ (firearms authorized). */
  readonly lethalForce: boolean;
  readonly primaryWeapon: WeaponId;
  readonly secondaryWeapon: WeaponId;
  readonly officerHp: number;
  readonly maxCruisers: number;
  readonly maxArmouredVans: number;
  readonly maxOfficers: number;
  readonly roadblocksEnabled: boolean;
  readonly pitManeuverEnabled: boolean;
  /** Seconds out of ALL police line-of-sight needed to completely clear wanted level. */
  readonly evadeSeconds: number;
  readonly baseSearchRadius: number;
  /**
   * Realistic initial dispatch arrival delay (seconds) before the FIRST patrol cruiser rolls in
   * when no police unit is already on scene.
   */
  readonly dispatchDelaySec: number;
  /** Extra stagger (seconds) after cruiser dispatch before foot officers deploy. */
  readonly officerDeployStaggerSec: number;
  /** Interval between subsequent reinforcement waves. */
  readonly spawnIntervalSec: number;
  /** Minimum spawn ring distance (wu) so police arrive down the street, never popping in next to Kai. */
  readonly spawnMinDistWu: number;
  /** Maximum spawn ring distance (wu) for incoming patrol vehicles. */
  readonly spawnMaxDistWu: number;
  readonly cruiserSpeedMul: number;
  /** Sight distance (wu) inside forward vision cone when player is visible. */
  readonly sightRangeWu: number;
}

export const STAR_RESPONSE_PROFILES: Record<number, StarResponseProfile> = {
  0: {
    stars: 0,
    title: 'Clear',
    lethalForce: false,
    primaryWeapon: 'pipe',
    secondaryWeapon: 'pipe',
    officerHp: 52,
    maxCruisers: 0,
    maxArmouredVans: 0,
    maxOfficers: 0,
    roadblocksEnabled: false,
    pitManeuverEnabled: false,
    evadeSeconds: 0,
    baseSearchRadius: 0,
    dispatchDelaySec: 8.0,
    officerDeployStaggerSec: 5.0,
    spawnIntervalSec: 12.0,
    spawnMinDistWu: 860,
    spawnMaxDistWu: 1060,
    cruiserSpeedMul: 0.7,
    sightRangeWu: 260,
  },
  1: {
    stars: 1,
    title: 'Misdemeanor · Arrest Only',
    lethalForce: false,
    primaryWeapon: 'pipe',
    secondaryWeapon: 'pipe',
    officerHp: 52,
    maxCruisers: 1,
    maxArmouredVans: 0,
    maxOfficers: 2,
    roadblocksEnabled: false,
    pitManeuverEnabled: false,
    evadeSeconds: 15,
    baseSearchRadius: 215,
    dispatchDelaySec: 6.5,
    officerDeployStaggerSec: 4.0,
    spawnIntervalSec: 9.5,
    spawnMinDistWu: 840,
    spawnMaxDistWu: 1040,
    cruiserSpeedMul: 0.72,
    sightRangeWu: 310,
  },
  2: {
    stars: 2,
    title: 'Felony · Weapons Free',
    lethalForce: true,
    primaryWeapon: 'pistol',
    secondaryWeapon: 'pistol',
    officerHp: 62,
    maxCruisers: 2,
    maxArmouredVans: 0,
    maxOfficers: 4,
    roadblocksEnabled: false,
    pitManeuverEnabled: false,
    evadeSeconds: 22,
    baseSearchRadius: 265,
    dispatchDelaySec: 5.0,
    officerDeployStaggerSec: 3.2,
    spawnIntervalSec: 8.0,
    spawnMinDistWu: 800,
    spawnMaxDistWu: 1000,
    cruiserSpeedMul: 0.82,
    sightRangeWu: 350,
  },
  3: {
    stars: 3,
    title: 'High Pursuit · Roadblocks',
    lethalForce: true,
    primaryWeapon: 'smg',
    secondaryWeapon: 'pistol',
    officerHp: 74,
    maxCruisers: 3,
    maxArmouredVans: 0,
    maxOfficers: 5,
    roadblocksEnabled: true,
    pitManeuverEnabled: true,
    evadeSeconds: 30,
    baseSearchRadius: 315,
    dispatchDelaySec: 4.0,
    officerDeployStaggerSec: 2.6,
    spawnIntervalSec: 6.8,
    spawnMinDistWu: 760,
    spawnMaxDistWu: 960,
    cruiserSpeedMul: 0.9,
    sightRangeWu: 385,
  },
  4: {
    stars: 4,
    title: 'Tactical Strike · Armoured Unit',
    lethalForce: true,
    primaryWeapon: 'shotgun',
    secondaryWeapon: 'smg',
    officerHp: 92,
    maxCruisers: 3,
    maxArmouredVans: 1,
    maxOfficers: 7,
    roadblocksEnabled: true,
    pitManeuverEnabled: true,
    evadeSeconds: 40,
    baseSearchRadius: 370,
    dispatchDelaySec: 3.5,
    officerDeployStaggerSec: 2.2,
    spawnIntervalSec: 5.8,
    spawnMinDistWu: 740,
    spawnMaxDistWu: 940,
    cruiserSpeedMul: 0.96,
    sightRangeWu: 415,
  },
  5: {
    stars: 5,
    title: 'City Lockdown · All Units',
    lethalForce: true,
    primaryWeapon: 'shotgun',
    secondaryWeapon: 'smg',
    officerHp: 108,
    maxCruisers: 4,
    maxArmouredVans: 2,
    maxOfficers: 8,
    roadblocksEnabled: true,
    pitManeuverEnabled: true,
    evadeSeconds: 50,
    baseSearchRadius: 430,
    dispatchDelaySec: 3.0,
    officerDeployStaggerSec: 1.8,
    spawnIntervalSec: 5.0,
    spawnMinDistWu: 720,
    spawnMaxDistWu: 920,
    cruiserSpeedMul: 1.0,
    sightRangeWu: 445,
  },
};

export function getStarResponseProfile(stars: number): StarResponseProfile {
  const clamped = Math.max(0, Math.min(5, Math.round(stars)));
  return STAR_RESPONSE_PROFILES[clamped] ?? STAR_RESPONSE_PROFILES[0];
}

/**
 * Pure, deterministic offense-ledger star evaluator.
 *
 * Logical rules:
 * - Petty offenses (`witness_report`, `gunfire_public`, `car_theft`, `assault_civilian`)
 *   ALWAYS cap at 1★ regardless of repetition.
 * - `ram_police_vehicle`: 1st ram = 1★ (warning); 2nd+ ram = 2★ (capped at 2★).
 * - `assault_police`, `resist_arrest`, `steal_police_vehicle`: immediate 2★ (capped at 2★).
 * - `kill_civilian`: 1st homicide = 1★; 2nd–3rd = 2★; 4th+ = 3★ (strictly capped at 3★).
 * - `vehicle_explosion`: 1st explosion = 2★; 2nd+ = 3★ (capped at 3★).
 * - `kill_police` / `destroy_police_vehicle`:
 *     - 1st cop killed or 1st cruiser destroyed -> 3★
 *     - Sustained anti-police escalation (felonyScore >= 100: e.g. 3 cops killed OR 1 cop + 2 cruisers
 *       OR 2 cops + 1 cruiser) -> 4★
 *     - Extreme siege (felonyScore >= 200: e.g. 6 cops killed OR 3 cops + 3 cruisers) -> 5★
 * - Never advances more than +1 star above `max(currentLevel, rule.minStar)` on a single event.
 */
export function evaluateCrimeEscalation(
  currentLevel: number,
  currentHeat: number,
  crime: CrimeKind,
  ledger?: CrimeLedger
): { nextLevel: number; nextHeat: number; escalated: boolean; rule: CrimeRule } {
  const rule = CRIME_RULES[crime];
  const level = Math.max(0, Math.min(5, Math.round(currentLevel)));
  const heat = Math.max(0, Math.min(100, currentHeat));

  // Mutate optional caller ledger in-place (zero allocation in hot loops)
  let civKills = ledger?.civilianKills ?? 0;
  let copKills = ledger?.policeKills ?? 0;
  let copVehs = ledger?.policeVehiclesDestroyed ?? 0;
  let explosions = ledger?.explosions ?? 0;
  let policeRams = ledger?.policeRams ?? 0;
  let felonyScore = ledger?.felonyScore ?? Math.max(0, (level - 2) * 50);

  switch (crime) {
    case 'kill_civilian':
      civKills += 1;
      break;
    case 'kill_police':
      copKills += 1;
      felonyScore += rule.severityPoints;
      break;
    case 'destroy_police_vehicle':
      copVehs += 1;
      felonyScore += rule.severityPoints;
      break;
    case 'vehicle_explosion':
      explosions += 1;
      if (level >= 2) felonyScore += 12;
      break;
    case 'ram_police_vehicle':
      policeRams += 1;
      break;
    default:
      break;
  }

  if (ledger) {
    ledger.civilianKills = civKills;
    ledger.policeKills = copKills;
    ledger.policeVehiclesDestroyed = copVehs;
    ledger.explosions = explosions;
    ledger.policeRams = policeRams;
    if (rule.maxStar <= 1) ledger.pettyOffenses += 1;
    ledger.felonyScore = felonyScore;
  }

  // If already at or above this crime's hard cap, NEVER escalate stars!
  if (level >= rule.maxStar) {
    return {
      nextLevel: level,
      nextHeat: Math.max(heat, level * 20),
      escalated: false,
      rule,
    };
  }

  // Compute the earned target star level strictly from logical offense rules
  let earnedStar = rule.minStar;

  switch (crime) {
    case 'witness_report':
    case 'gunfire_public':
    case 'car_theft':
    case 'assault_civilian':
      earnedStar = 1;
      break;

    case 'ram_police_vehicle':
      // First bump is a 1★ misdemeanor warning; second deliberate ram escalates to 2★
      earnedStar = policeRams >= 2 || level >= 1 ? 2 : 1;
      break;

    case 'assault_police':
    case 'resist_arrest':
    case 'steal_police_vehicle':
      earnedStar = 2;
      break;

    case 'kill_civilian':
      // 1st homicide = 1★; 2–3 homicides = 2★; 4+ mass rampage = 3★ (hard cap 3★)
      if (civKills >= 4) earnedStar = 3;
      else if (civKills >= 2) earnedStar = 2;
      else earnedStar = 1;
      break;

    case 'vehicle_explosion':
      // 1st explosion = 2★; repeated explosions = 3★ (hard cap 3★)
      earnedStar = explosions >= 2 ? 3 : 2;
      break;

    case 'kill_police':
    case 'destroy_police_vehicle': {
      // 1st officer down / cruiser destroyed = 3★
      // Sustained heavy anti-police casualties (felonyScore >= 100) = 4★
      // Extreme all-out siege against police (felonyScore >= 200) = 5★
      if (felonyScore >= 200 || copKills >= 6 || copVehs >= 4) {
        earnedStar = 5;
      } else if (felonyScore >= 100 || copKills >= 3 || copVehs >= 2) {
        earnedStar = 4;
      } else {
        earnedStar = 3;
      }
      break;
    }
  }

  // Respect hard ceiling & prevent jumping more than +1 star above existing level (except rule.minStar floor)
  const stepCap = Math.min(rule.maxStar, Math.max(rule.minStar, level + 1));
  const nextLevel = Math.max(level, Math.min(stepCap, earnedStar));

  // Keep heat neatly synchronized with [ (nextLevel-1)*20 .. nextLevel*20 ] for UI/save compatibility
  const bandMin = nextLevel > 0 ? (nextLevel - 1) * 20 + 5 : 0;
  const bandMax = nextLevel * 20;
  const nextHeat =
    nextLevel > level
      ? Math.min(bandMax, Math.max(bandMin, bandMax - 6))
      : Math.min(bandMax, Math.max(heat, bandMin));

  return {
    nextLevel,
    nextHeat,
    escalated: nextLevel > level,
    rule,
  };
}

export interface SightCheckObserver {
  readonly x: number;
  readonly y: number;
  readonly angle: number;
  readonly isVehicle: boolean;
}

export interface PoliceSightOptions {
  /** Base sight distance from STAR_RESPONSE_PROFILES (wu). */
  sightRangeWu: number;
  /** True when the player swapped to an unseen vehicle after breaking LOS (GTA V stealth). */
  inUnseenVehicle: boolean;
  /** True when player fired a gun in the last ~1.5s (temporarily expands detection). */
  recentlyFired: boolean;
  /** Optional hiding-spot / bush / alley concealment sight multiplier (e.g. 0.28 when hidden). */
  hidingSightMul?: number;
  /** Optional building/wall occlusion raycast callback; defaults to clear sight when omitted. */
  hasLineOfSight?: (x1: number, y1: number, x2: number, y2: number) => boolean;
}

function wrapAngle(a: number): number {
  let r = a;
  while (r > Math.PI) r -= Math.PI * 2;
  while (r < -Math.PI) r += Math.PI * 2;
  return r;
}

/**
 * Determines whether a single police officer or cruiser has visual detection of the player.
 * Uses:
 *  - Close 360-degree proximity awareness (smaller if hiding inside an unseen swapped vehicle or hideout)
 *  - Forward directional vision cone (±62° officer, ±56° cruiser)
 *  - Real building line-of-sight occlusion raycast
 */
export function canPoliceUnitSeePlayer(
  observer: SightCheckObserver,
  playerX: number,
  playerY: number,
  options: PoliceSightOptions
): boolean {
  const dx = playerX - observer.x;
  const dy = playerY - observer.y;
  const distSq = dx * dx + dy * dy;

  const hideMul = options.hidingSightMul !== undefined ? options.hidingSightMul : 1.0;
  const stealthMul = (options.inUnseenVehicle ? 0.52 : 1.0) * hideMul;
  const gunfireBonus = options.recentlyFired ? 1.2 : 1.0;
  const maxRange = options.sightRangeWu * stealthMul * gunfireBonus;
  if (distSq > maxRange * maxRange) return false;

  const dist = Math.sqrt(distSq);
  const closeRadius = Math.max(22, (observer.isVehicle ? 104 : 82) * stealthMul);

  // Outside close proximity, target must be inside the unit's forward vision cone
  if (dist > closeRadius) {
    const halfCone = observer.isVehicle ? 0.96 : 1.08; // ~55 deg / ~62 deg
    const angleToPlayer = Math.atan2(dy, dx);
    const diff = Math.abs(wrapAngle(angleToPlayer - observer.angle));
    if (diff > halfCone) return false;
  }

  // Building / wall occlusion check
  if (options.hasLineOfSight && !options.hasLineOfSight(observer.x, observer.y, playerX, playerY)) {
    return false;
  }

  return true;
}

/**
 * Computes GTA V-style evasion cooldown multiplier:
 * - Faster when outside the Last-Known-Position search perimeter (or fleeing before cruisers arrive!)
 * - Faster when hidden calmly inside a hiding spot (bush/alley/under-bridge) or driving an unseen car
 */
export function computeEvadeCooldownRate(
  outsideSearchZone: boolean,
  playerSpeed: number,
  inUnseenVehicle: boolean,
  hideoutEvadeBonus = 0
): number {
  let rate = 1.0;
  if (outsideSearchZone) rate += 0.45;
  if (inUnseenVehicle) rate += 0.35;
  else if (playerSpeed < 24) rate += 0.28; // laying low behind cover / alley
  if (hideoutEvadeBonus > 0) rate += hideoutEvadeBonus;
  return rate;
}

export interface PoliceSteeringTarget {
  targetX: number;
  targetY: number;
  speedMul: number;
  isIntercept: boolean;
}

/**
 * Pure tactical police vehicle steering target solver (mutates `out`, zero GC):
 * - During active pursuit at 3★+: leads ahead of player's velocity vector for PIT / corner cutoff.
 * - During active pursuit at 1★–2★: tracks directly toward player to box in without suicidal ramming.
 * - During `DISPATCHING` / `SEARCHING`: converges toward the crime LKP and patrols its perimeter!
 */
export function computePoliceVehicleSteeringTarget(
  vehicleId: number,
  vx: number,
  vy: number,
  playerX: number,
  playerY: number,
  playerVx: number,
  playerVy: number,
  wantedLevel: number,
  worldTime: number,
  searchZone: { x: number; y: number; radius: number; active: boolean } | null,
  out: PoliceSteeringTarget
): PoliceSteeringTarget {
  const profile = getStarResponseProfile(wantedLevel);

  if (searchZone && searchZone.active) {
    const distToLkp = Math.hypot(searchZone.x - vx, searchZone.y - vy);
    // If cruiser is still far away rolling in on dispatch, drive straight toward the crime scene LKP first
    if (distToLkp > searchZone.radius * 0.9) {
      out.targetX = searchZone.x;
      out.targetY = searchZone.y;
      out.speedMul = Math.min(0.84, profile.cruiserSpeedMul);
      out.isIntercept = false;
      return out;
    }
    // Once inside the neighborhood, fan out around the LKP perimeter instead of clustering on one point
    const dir = vehicleId % 2 === 0 ? 1 : -1;
    const patrolAngle = worldTime * 0.34 * dir + vehicleId * 2.15;
    const patrolRadius = Math.max(115, Math.min(searchZone.radius * 0.78, 280));
    out.targetX = searchZone.x + Math.cos(patrolAngle) * patrolRadius;
    out.targetY = searchZone.y + Math.sin(patrolAngle) * patrolRadius;
    out.speedMul = 0.62;
    out.isIntercept = false;
    return out;
  }

  const dist = Math.hypot(playerX - vx, playerY - vy);
  const playerSpeed = Math.hypot(playerVx, playerVy);

  if (profile.pitManeuverEnabled && playerSpeed > 90 && dist > 95 && dist < 680) {
    // Lead-pursuit intercept: aim ahead of player's trajectory to cut off & PIT
    const leadSec = Math.min(0.85, dist / 460);
    const sideOffset = (vehicleId % 2 === 0 ? 1 : -1) * (dist < 220 ? 18 : 0);
    const pAngle = Math.atan2(playerVy, playerVx);
    out.targetX = playerX + playerVx * leadSec - Math.sin(pAngle) * sideOffset;
    out.targetY = playerY + playerVy * leadSec + Math.cos(pAngle) * sideOffset;
    out.speedMul = profile.cruiserSpeedMul;
    out.isIntercept = true;
    return out;
  }

  out.targetX = playerX;
  out.targetY = playerY;
  out.speedMul = profile.cruiserSpeedMul;
  out.isIntercept = false;
  return out;
}
