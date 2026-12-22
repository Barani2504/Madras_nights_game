import { SeededRng } from '../rng';
import { NpcEntity, PlayerState, SpikeStripEntity, VehicleEntity } from '../simTypes';
import type { DistrictId, WeaponId } from '../types';
import { getDistrictAt } from '../worldData';
import {
  canPoliceUnitSeePlayer,
  computeEvadeCooldownRate,
  createEmptyCrimeLedger,
  CRIME_RULES,
  evaluateCrimeEscalation,
  getStarResponseProfile,
  resetCrimeLedger,
  type CrimeKind,
  type CrimeLedger,
  type SightCheckObserver,
  type WantedPhase,
} from './policeRules';
import {
  createHidingEvalScratch,
  evaluatePlayerHiding,
  type HidingSpot,
  type PlayerHidingEvaluation,
} from './hidingPlaces';

export interface PoliceSearchZone {
  x: number;
  y: number;
  radius: number;
  active: boolean;
  district: DistrictId;
  timeSinceVisual: number;
}

export interface ReportCrimeOptions {
  /** World location where the crime occurred (used to place LKP search zone). */
  x?: number;
  y?: number;
  /** True if a police unit or civilian witness saw/heard the crime. Defaults to true when omitted. */
  witnessed?: boolean;
  /** True if a police officer or cruiser was directly present on scene when the crime happened. */
  policeOnScene?: boolean;
  /** Current simulation clock (seconds) for crime deduplication. */
  worldTime?: number;
  /** Optional player vehicle ID at the time of the crime (compromises car-swap stealth). */
  playerVehicleId?: number | null;
}

export interface ReportCrimeResult {
  accepted: boolean;
  escalated: boolean;
  level: number;
  dispatchLabel: string;
}

export interface WantedUpdateHooks {
  lockedHeat: boolean;
  onSirenChirp: () => void;
  onHeatCleared: () => void;
  onPlayerBusted: () => void;
  onSpawnPoliceCruiser: (x: number, y: number, angle: number) => void;
  onSpawnPoliceOfficer: (x: number, y: number, weapon?: WeaponId, hp?: number) => void;
  onSpawnArmouredVan?: (x: number, y: number, angle: number) => void;
  onDeployRoadblock?: (
    playerX: number,
    playerY: number,
    playerVx: number,
    playerVy: number,
    stars?: number
  ) => void;
  onBackupDispatched?: (district: DistrictId, stars: number, label?: string) => void;
  /** Real building/wall occlusion raycast for GTA V-style line-of-sight stealth & hiding. */
  hasLineOfSight?: (x1: number, y1: number, x2: number, y2: number) => boolean;
  /** World hiding places where Kai can duck out of sight and accelerate wanted evasion. */
  hidingSpots?: readonly HidingSpot[];
  /** True while Kai is inside a walk-in interior cell (safehouse / shop refuge). */
  inInterior?: boolean;
  /** Fires once when Kai transitions into active concealment inside a hiding spot. */
  onEnteredHideout?: (hideoutName: string) => void;
}

const OBSERVER_SCRATCH: { x: number; y: number; angle: number; isVehicle: boolean } = {
  x: 0,
  y: 0,
  angle: 0,
  isVehicle: false,
};

function getDistrictResponseMul(district: DistrictId): number {
  if (district === 'marina' || district === 't_nagar' || district === 'teynampet') return 0.88;
  if (district === 'harbour' || district === 'royapuram' || district === 'george_town') return 1.12;
  return 1.0;
}

export class WantedSystem {
  public level = 0; // 0..5
  public heat = 0; // 0..100
  public cooldown = 0;
  public phase: WantedPhase = 'clear';
  /** 0..1 progress bar when a police officer is actively arresting Kai (1★ baton arrest or cornered). */
  public arrestProgress = 0;
  /** Vehicle ID last positively identified by police (swapping cars out of sight grants GTA V stealth). */
  public seenVehicleId: number | null = null;
  /** True while player is driving a different vehicle than police last saw them in. */
  public vehicleHiddenFromPolice = false;
  /** True while player is concealed inside a hiding spot or walk-in interior refuge. */
  public playerHidden = false;
  /** Display name of the hiding spot Kai is currently inside (or null). */
  public activeHideoutName: string | null = null;
  /** True if Kai ducked into cover while police had active visual (GTA V break-LOS-first rule). */
  public hideoutCompromised = false;
  /** True if Kai is in a vehicle inside a foot-only hiding spot (bush/narrow alley). */
  public hideoutVehicleTooLarge = false;
  /** Most recent police dispatch callout code/text. */
  public lastCrimeLabel = '';
  /** Remaining seconds before the initial dispatched patrol response arrives. */
  public dispatchTimer = 0;
  /** Explicit offense ledger driving logical star escalation during the current wanted spree. */
  public readonly ledger: CrimeLedger = createEmptyCrimeLedger();

  public readonly searchZone: PoliceSearchZone = {
    x: 0,
    y: 0,
    radius: 215,
    active: false,
    district: 'marina',
    timeSinceVisual: 0,
  };

  private policeSpawnTimer = 0;
  private officerSpawnTimer = 0;
  private roadblockTimer = 0;
  private sirenTimer = 0;
  private backupTimer = 0;
  private elapsedSec = 0;
  private hasVisualContact = false;
  private firstUnitDispatched = false;
  private lastCrimeTimes = new Map<CrimeKind, number>();
  private readonly hidingScratch: PlayerHidingEvaluation = createHidingEvalScratch();

  constructor(private readonly rng: SeededRng) {}

  public reset(): void {
    this.level = 0;
    this.heat = 0;
    this.cooldown = 0;
    this.phase = 'clear';
    this.arrestProgress = 0;
    this.seenVehicleId = null;
    this.vehicleHiddenFromPolice = false;
    this.playerHidden = false;
    this.activeHideoutName = null;
    this.hideoutCompromised = false;
    this.hideoutVehicleTooLarge = false;
    this.lastCrimeLabel = '';
    this.dispatchTimer = 0;
    this.policeSpawnTimer = 0;
    this.officerSpawnTimer = 0;
    this.roadblockTimer = 0;
    this.sirenTimer = 0;
    this.backupTimer = 0;
    this.hasVisualContact = false;
    this.firstUnitDispatched = false;
    this.lastCrimeTimes.clear();
    resetCrimeLedger(this.ledger);
    this.searchZone.active = false;
    this.searchZone.timeSinceVisual = 0;
    this.searchZone.radius = 215;
  }

  public getCooldownPct(): number {
    if (this.level <= 0) return 0;
    const maxSec = Math.max(1, getStarResponseProfile(this.level).evadeSeconds);
    return Math.min(1, Math.max(0, this.cooldown / maxSec));
  }

  public getSearchZone(): PoliceSearchZone {
    return this.searchZone;
  }

  public isLethalForceAuthorized(): boolean {
    return getStarResponseProfile(this.level).lethalForce;
  }

  /**
   * Initializes realistic dispatch timers whenever a new wanted alert begins from 0★.
   */
  private armInitialDispatch(stars: number, district: DistrictId, onScenePolice: boolean): void {
    const profile = getStarResponseProfile(stars);
    const distMul = getDistrictResponseMul(district);
    const baseDelay = onScenePolice
      ? Math.max(2.2, profile.dispatchDelaySec * 0.45)
      : profile.dispatchDelaySec * distMul;

    this.dispatchTimer = baseDelay;
    this.policeSpawnTimer = baseDelay;
    this.officerSpawnTimer =
      baseDelay + (onScenePolice ? profile.officerDeployStaggerSec * 0.55 : profile.officerDeployStaggerSec);
    this.roadblockTimer = profile.roadblocksEnabled ? Math.max(6.0, baseDelay + 4.0) : 0;
    this.sirenTimer = Math.max(1.8, baseDelay * 0.6);
    this.firstUnitDispatched = false;
    this.hasVisualContact = onScenePolice;
    this.phase = onScenePolice ? 'pursuit' : 'dispatching';
  }

  public setLevel(stars: number, onEscalate?: () => void): void {
    const clamped = Math.max(0, Math.min(5, Math.round(stars)));
    const prevLevel = this.level;
    const profile = getStarResponseProfile(clamped);

    if (clamped === 0) {
      this.reset();
      return;
    }

    if (clamped > prevLevel) {
      onEscalate?.();
      this.cooldown = profile.evadeSeconds;
      if (prevLevel === 0) {
        this.armInitialDispatch(clamped, this.searchZone.district, false);
        this.searchZone.radius = profile.baseSearchRadius;
        this.searchZone.active = true;
      } else {
        this.phase = this.hasVisualContact ? 'pursuit' : this.firstUnitDispatched ? 'searching' : 'dispatching';
        if (profile.roadblocksEnabled && this.roadblockTimer > 5.0) {
          this.roadblockTimer = 5.0;
        }
      }
    }

    this.level = clamped;
    this.heat = clamped * 20;
    if (this.cooldown <= 0) {
      this.cooldown = profile.evadeSeconds;
    }
  }

  /**
   * Authoritative crime reporting using the Marina Nights Penal Code & Offense Ledger:
   * - Strict witness gating (even while wanted if currently out of police sight!)
   * - Per-crime deduplication cooldowns
   * - Logical star caps & offense count thresholds
   * - Realistic dispatch delay when no police unit is already on scene
   */
  public reportCrime(
    crime: CrimeKind,
    opts?: ReportCrimeOptions,
    onEscalate?: () => void
  ): ReportCrimeResult {
    const rule = CRIME_RULES[crime];
    const now = opts?.worldTime ?? this.elapsedSec;
    const witnessed = opts?.witnessed ?? true;
    const policeOnScene = opts?.policeOnScene ?? (rule.directPoliceContact || this.hasVisualContact);

    // Witness-required crimes committed with nobody around & out of police sight NEVER magically alert cops!
    if (rule.requiresWitnessOrPolice && !witnessed && !policeOnScene) {
      return { accepted: false, escalated: false, level: this.level, dispatchLabel: '' };
    }

    // Deduplicate rapid double-triggers (e.g. multi-pellet shotgun or crash damage + death same frame)
    const prevTime = this.lastCrimeTimes.get(crime);
    if (prevTime !== undefined && now - prevTime < rule.dedupCooldownSec) {
      return { accepted: false, escalated: false, level: this.level, dispatchLabel: '' };
    }
    this.lastCrimeTimes.set(crime, now);

    // A civilian witness phone call while already wanted only updates LKP without inflating stars
    if (crime === 'witness_report' && this.level >= 1) {
      if (opts?.x !== undefined && opts?.y !== undefined) {
        this.searchZone.x = opts.x;
        this.searchZone.y = opts.y;
        this.searchZone.district = getDistrictAt(opts.x, opts.y);
        if (!this.hasVisualContact) {
          this.searchZone.active = true;
        }
      }
      this.cooldown = Math.max(
        this.cooldown,
        getStarResponseProfile(this.level).evadeSeconds * 0.72
      );
      this.lastCrimeLabel = rule.dispatchLabel;
      return {
        accepted: true,
        escalated: false,
        level: this.level,
        dispatchLabel: rule.dispatchLabel,
      };
    }

    const prevLevel = this.level;
    const res = evaluateCrimeEscalation(this.level, this.heat, crime, this.ledger);
    this.level = res.nextLevel;
    this.heat = res.nextHeat;
    this.lastCrimeLabel = rule.dispatchLabel;

    const profile = getStarResponseProfile(this.level);
    const district =
      opts?.x !== undefined && opts?.y !== undefined
        ? getDistrictAt(opts.x, opts.y)
        : this.searchZone.district;

    if (opts?.x !== undefined && opts?.y !== undefined) {
      this.searchZone.x = opts.x;
      this.searchZone.y = opts.y;
      this.searchZone.radius = profile.baseSearchRadius;
      this.searchZone.district = district;
    }

    this.cooldown = Math.max(this.cooldown, profile.evadeSeconds);

    if (prevLevel === 0 && this.level > 0) {
      // Fresh incident: arm realistic dispatch delay before units arrive down the street
      this.armInitialDispatch(this.level, district, policeOnScene);
      this.searchZone.active = !policeOnScene;
      this.searchZone.timeSinceVisual = policeOnScene ? 0 : 1.5;
    } else if (policeOnScene) {
      // Direct police contact during ongoing chase refreshes visual pursuit lock
      this.hasVisualContact = true;
      this.phase = 'pursuit';
      this.searchZone.active = false;
      this.searchZone.timeSinceVisual = 0;
      this.vehicleHiddenFromPolice = false;
      if (opts?.playerVehicleId !== undefined) {
        this.seenVehicleId = opts.playerVehicleId;
      }
    } else {
      // Witnessed remote crime while wanted: updates LKP search zone without giving cops instant GPS lock
      this.searchZone.active = true;
      if (this.firstUnitDispatched) {
        this.phase = 'searching';
      }
    }

    // Record player vehicle ID if directly seen by police (car-swap stealth applies once LOS breaks)
    if (policeOnScene && opts?.playerVehicleId !== undefined) {
      this.seenVehicleId = opts.playerVehicleId;
      this.vehicleHiddenFromPolice = false;
    }

    if (res.escalated) {
      onEscalate?.();
      if (profile.roadblocksEnabled && this.roadblockTimer > 4.5) {
        this.roadblockTimer = 4.5;
      }
      // If escalating while still waiting on a slow 1★ dispatch, trim remaining dispatch to the higher tier's faster response
      if (!this.firstUnitDispatched) {
        const fasterDelay = policeOnScene
          ? Math.max(2.0, profile.dispatchDelaySec * 0.45)
          : profile.dispatchDelaySec * getDistrictResponseMul(district);
        this.policeSpawnTimer = Math.min(this.policeSpawnTimer, fasterDelay);
        this.dispatchTimer = Math.min(this.dispatchTimer, fasterDelay);
        this.officerSpawnTimer = Math.min(
          this.officerSpawnTimer,
          this.policeSpawnTimer + profile.officerDeployStaggerSec
        );
      }
    }

    return {
      accepted: true,
      escalated: res.escalated,
      level: this.level,
      dispatchLabel: rule.dispatchLabel,
    };
  }

  /**
   * Legacy raw heat accumulator (kept for backward compatibility with direct tests & mission triggers).
   */
  public addHeat(amount: number, onEscalate?: () => void): void {
    if (amount <= 0) return;
    const prevLevel = this.level;
    this.heat = Math.min(100, this.heat + amount);
    const newLevel = Math.min(5, Math.ceil(this.heat / 20));
    const profile = getStarResponseProfile(newLevel);

    if (newLevel > prevLevel) {
      this.level = newLevel;
      onEscalate?.();
      if (prevLevel === 0) {
        this.armInitialDispatch(newLevel, this.searchZone.district, false);
        this.searchZone.radius = profile.baseSearchRadius;
        this.searchZone.active = true;
      } else if (newLevel >= 3 && this.roadblockTimer > 4.5) {
        this.roadblockTimer = 4.5;
      }
    }

    this.cooldown = Math.max(this.cooldown, profile.evadeSeconds);
    if (this.hasVisualContact) {
      this.phase = 'pursuit';
    }
  }

  public update(
    dt: number,
    player: PlayerState,
    vehicles: readonly VehicleEntity[],
    npcs: NpcEntity[],
    hooks: WantedUpdateHooks,
    spikeStrips?: SpikeStripEntity[]
  ): void {
    this.elapsedSec += dt;

    if (this.level <= 0) {
      this.phase = 'clear';
      this.arrestProgress = 0;
      this.vehicleHiddenFromPolice = false;
      this.playerHidden = false;
      this.activeHideoutName = null;
      this.hideoutCompromised = false;
      this.hideoutVehicleTooLarge = false;
      player.isHidden = false;
      this.hasVisualContact = false;
      this.dispatchTimer = 0;
      this.searchZone.active = false;
      this.searchZone.timeSinceVisual = 0;
      for (let i = npcs.length - 1; i >= 0; i--) {
        if (npcs[i].role === 'police' && !npcs[i].isMissionTarget) {
          npcs.splice(i, 1);
        }
      }
      if (spikeStrips && spikeStrips.length > 0) {
        spikeStrips.length = 0;
      }
      return;
    }

    const profile = getStarResponseProfile(this.level);

    // Clean up distant spike strips
    if (spikeStrips) {
      for (let i = spikeStrips.length - 1; i >= 0; i--) {
        const s = spikeStrips[i];
        if (Math.hypot(s.x - player.x, s.y - player.y) > 1350) {
          spikeStrips.splice(i, 1);
        }
      }
    }

    // GTA V Car-Swap Stealth: if police lost visual and player switched to an unseen car, shrink police sight range
    if (
      this.searchZone.active &&
      player.vehicleId !== null &&
      this.seenVehicleId !== null &&
      player.vehicleId !== this.seenVehicleId
    ) {
      this.vehicleHiddenFromPolice = true;
    } else if (player.vehicleId === null) {
      this.vehicleHiddenFromPolice = false;
    }

    const playerSpeed = Math.hypot(player.vx, player.vy);
    const recentlyFired = (player.shootAnimTimer ?? 0) > 0;
    const prevHidden = this.playerHidden;

    // Evaluate GTA-style hiding cover BEFORE police sight checks (uses previous frame's visual lock so
    // entering a hiding spot WHILE a cop is watching marks it compromised until LOS is broken!).
    evaluatePlayerHiding(
      player.x,
      player.y,
      player.vehicleId !== null,
      playerSpeed,
      this.hasVisualContact,
      recentlyFired,
      Boolean(hooks.inInterior),
      hooks.hidingSpots ?? [],
      this.hidingScratch
    );

    const sightOpts = {
      sightRangeWu: profile.sightRangeWu,
      inUnseenVehicle: this.vehicleHiddenFromPolice,
      recentlyFired,
      hidingSightMul: this.hidingScratch.sightMultiplier,
      hasLineOfSight: hooks.hasLineOfSight,
    };

    // Real Line-of-Sight + Vision Cone visual check across all active police units
    let copHasVisual = false;
    if (!hooks.inInterior || !this.hidingScratch.isHidden) {
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        if (!v.isPolice || v.driverIsPlayer) continue;
        OBSERVER_SCRATCH.x = v.x;
        OBSERVER_SCRATCH.y = v.y;
        OBSERVER_SCRATCH.angle = v.angle;
        OBSERVER_SCRATCH.isVehicle = true;
        if (canPoliceUnitSeePlayer(OBSERVER_SCRATCH as SightCheckObserver, player.x, player.y, sightOpts)) {
          copHasVisual = true;
          break;
        }
      }
      if (!copHasVisual) {
        for (let i = 0; i < npcs.length; i++) {
          const n = npcs[i];
          if (n.role !== 'police') continue;
          OBSERVER_SCRATCH.x = n.x;
          OBSERVER_SCRATCH.y = n.y;
          OBSERVER_SCRATCH.angle = n.angle;
          OBSERVER_SCRATCH.isVehicle = false;
          if (canPoliceUnitSeePlayer(OBSERVER_SCRATCH as SightCheckObserver, player.x, player.y, sightOpts)) {
            copHasVisual = true;
            break;
          }
        }
      }
    }
    this.hasVisualContact = copHasVisual;

    // Finalize concealment state after resolving whether any close cop spotted Kai inside cover
    if (copHasVisual) {
      this.playerHidden = false;
      this.activeHideoutName = this.hidingScratch.label;
      this.hideoutCompromised = this.hidingScratch.inHideoutZone;
      this.hideoutVehicleTooLarge = this.hidingScratch.vehicleTooLarge;
      player.isHidden = false;
    } else {
      this.playerHidden = this.hidingScratch.isHidden;
      this.activeHideoutName = this.hidingScratch.label;
      this.hideoutCompromised = this.hidingScratch.compromised;
      this.hideoutVehicleTooLarge = this.hidingScratch.vehicleTooLarge;
      player.isHidden = this.hidingScratch.isHidden;
      if (!prevHidden && this.playerHidden && this.activeHideoutName) {
        hooks.onEnteredHideout?.(this.activeHideoutName);
      }
    }

    // Siren cadence (quiet during initial remote dispatch, calmer during search, urgent during active pursuit)
    if (copHasVisual || this.firstUnitDispatched) {
      this.sirenTimer -= dt;
      if (this.sirenTimer <= 0) {
        this.sirenTimer = copHasVisual ? 2.6 : 4.8;
        hooks.onSirenChirp();
      }
    }

    // Last-Known-Position (LKP) search zone & phase transitions
    const currentDistrict = getDistrictAt(player.x, player.y);
    if (copHasVisual) {
      this.searchZone.x = player.x;
      this.searchZone.y = player.y;
      this.searchZone.radius = profile.baseSearchRadius;
      this.searchZone.active = false;
      this.searchZone.district = currentDistrict;
      this.searchZone.timeSinceVisual = 0;
      this.seenVehicleId = player.vehicleId;
      this.vehicleHiddenFromPolice = false;
      this.dispatchTimer = 0;
      this.phase = 'pursuit';
    } else {
      if (this.searchZone.x === 0 && this.searchZone.y === 0) {
        this.searchZone.x = player.x;
        this.searchZone.y = player.y;
        this.searchZone.district = currentDistrict;
      }
      this.searchZone.timeSinceVisual += dt;
      this.searchZone.active = this.searchZone.timeSinceVisual >= 1.5;
      this.searchZone.radius = Math.min(
        520,
        profile.baseSearchRadius + this.searchZone.timeSinceVisual * 10
      );
    }

    // Check BUSTED / Arrest progression (GTA Vice City + GTA V rules)
    let closestCopDist = Infinity;
    for (let i = 0; i < npcs.length; i++) {
      const n = npcs[i];
      if (n.role !== 'police') continue;
      const d = Math.hypot(n.x - player.x, n.y - player.y);
      if (d < closestCopDist) closestCopDist = d;
    }

    // 1) Immediate bust if critically injured (< 25 HP) and cornered slow right next to a cop
    if (closestCopDist < 36 && playerSpeed < 22 && player.hp < 25) {
      this.arrestProgress = 1;
      hooks.onPlayerBusted();
      return;
    }

    // 2) Authentic 1★ non-lethal baton arrest (or cornered inside a stopped car at any star)
    const arrestRadius = this.level === 1 ? 48 : 40;
    const maxArrestSpeed = player.vehicleId !== null ? 28 : this.level === 1 ? 46 : 22;
    const isBeingArrested =
      closestCopDist < arrestRadius &&
      playerSpeed < maxArrestSpeed &&
      (player.dodgeTimer ?? 0) <= 0 &&
      !recentlyFired;

    if (isBeingArrested) {
      const arrestDuration = this.level === 1 ? 1.8 : 2.2;
      this.arrestProgress = Math.min(1, this.arrestProgress + dt / arrestDuration);
      if (this.arrestProgress >= 1) {
        hooks.onPlayerBusted();
        return;
      }
    } else {
      this.arrestProgress = Math.max(0, this.arrestProgress - dt * 1.4);
    }

    // GTA V Evasion Cooldown: outside sightline cools down; clearing cooldown clears ALL stars!
    const distFromLkp = Math.hypot(player.x - this.searchZone.x, player.y - this.searchZone.y);
    const outsideSearch = this.searchZone.active && distFromLkp > this.searchZone.radius;

    if (!copHasVisual && !hooks.lockedHeat) {
      if (this.playerHidden) {
        this.phase = 'evading';
      } else if (this.dispatchTimer > 0 && !this.firstUnitDispatched) {
        this.phase = outsideSearch ? 'evading' : 'dispatching';
      } else {
        this.phase = outsideSearch || this.vehicleHiddenFromPolice ? 'evading' : 'searching';
      }
      const hideoutBonus = this.playerHidden ? this.hidingScratch.evadeBonusRate : 0;
      const rate = computeEvadeCooldownRate(
        outsideSearch,
        playerSpeed,
        this.vehicleHiddenFromPolice,
        hideoutBonus
      );
      this.cooldown -= dt * rate;
      if (this.cooldown <= 0) {
        this.reset();
        player.isHidden = false;
        hooks.onHeatCleared();
        return;
      }
    } else if (copHasVisual) {
      // Visual contact refreshes evasion timer smoothly back to full tier duration
      this.cooldown = Math.min(profile.evadeSeconds, this.cooldown + dt * 4.0);
    }

    // =========================================================================
    // REALISTIC STAGGERED POLICE DISPATCH & ARRIVAL PACING
    // =========================================================================
    const districtMul = getDistrictResponseMul(currentDistrict);
    const anchorX = this.searchZone.active ? this.searchZone.x : player.x;
    const anchorY = this.searchZone.active ? this.searchZone.y : player.y;

    if (this.dispatchTimer > 0) {
      this.dispatchTimer = Math.max(0, this.dispatchTimer - dt);
    }

    // 1. Patrol Cruisers & Tactical Armoured Vans (spawn far out along the response ring!)
    this.policeSpawnTimer -= dt;
    if (this.policeSpawnTimer <= 0) {
      this.policeSpawnTimer = Math.max(4.0, profile.spawnIntervalSec * districtMul);
      this.firstUnitDispatched = true;

      let activeCruisers = 0;
      let activeVans = 0;
      for (let i = 0; i < vehicles.length; i++) {
        const v = vehicles[i];
        if (!v.isPolice || v.driverIsPlayer || v.isRoadblock) continue;
        if (Math.hypot(v.x - anchorX, v.y - anchorY) < 1350) {
          if (v.kind === 'armoured_van') activeVans++;
          else activeCruisers++;
        }
      }

      const spawnRadius = this.rng.range(profile.spawnMinDistWu, profile.spawnMaxDistWu);
      if (activeCruisers < profile.maxCruisers) {
        const angle = this.rng.range(0, Math.PI * 2);
        const sx = anchorX + Math.cos(angle) * spawnRadius;
        const sy = anchorY + Math.sin(angle) * spawnRadius;
        const heading = Math.atan2(anchorY - sy, anchorX - sx);
        hooks.onSpawnPoliceCruiser(sx, sy, heading);
      } else if (
        profile.maxArmouredVans > 0 &&
        activeVans < profile.maxArmouredVans &&
        hooks.onSpawnArmouredVan
      ) {
        const angle = this.rng.range(0, Math.PI * 2);
        const sx = anchorX + Math.cos(angle) * (spawnRadius + 60);
        const sy = anchorY + Math.sin(angle) * (spawnRadius + 60);
        const heading = Math.atan2(anchorY - sy, anchorX - sx);
        hooks.onSpawnArmouredVan(sx, sy, heading);
      }
    }

    // 2. Foot Officers (staggered AFTER cruiser dispatch; prefer deploying from arriving cruisers!)
    this.officerSpawnTimer -= dt;
    if (this.officerSpawnTimer <= 0) {
      this.officerSpawnTimer = Math.max(4.5, profile.spawnIntervalSec * 1.05 * districtMul);

      let activeCops = 0;
      for (let i = 0; i < npcs.length; i++) {
        if (npcs[i].role === 'police') activeCops++;
      }

      if (activeCops < profile.maxOfficers) {
        // Prefer deploying an officer beside a responding cruiser that is within medium range (but not right on Kai's face!)
        let deployX = 0;
        let deployY = 0;
        let deployedFromCruiser = false;

        for (let i = 0; i < vehicles.length; i++) {
          const v = vehicles[i];
          if (!v.isPolice || v.driverIsPlayer || v.isRoadblock) continue;
          const distToPlayer = Math.hypot(v.x - player.x, v.y - player.y);
          if (distToPlayer >= 190 && distToPlayer <= 680) {
            const sideAng = v.angle + (activeCops % 2 === 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
            deployX = v.x + Math.cos(sideAng) * 34;
            deployY = v.y + Math.sin(sideAng) * 34;
            deployedFromCruiser = true;
            break;
          }
        }

        if (!deployedFromCruiser) {
          const angle = this.rng.range(0, Math.PI * 2);
          const footDist = this.rng.range(640, 790);
          deployX = anchorX + Math.cos(angle) * footDist;
          deployY = anchorY + Math.sin(angle) * footDist;
        }

        const officerWeapon =
          activeCops % 2 === 0 ? profile.primaryWeapon : profile.secondaryWeapon;
        hooks.onSpawnPoliceOfficer(deployX, deployY, officerWeapon, profile.officerHp);
      }
    }

    // Periodic radio backup call toast/dispatch when level >= 2 and cops have visual
    if (this.level >= 2 && copHasVisual && hooks.onBackupDispatched) {
      this.backupTimer -= dt;
      if (this.backupTimer <= 0) {
        this.backupTimer = Math.max(15, 26 - this.level * 2);
        hooks.onBackupDispatched(currentDistrict, this.level, profile.title);
      }
    }

    // Deploy tactical police roadblocks & spike strips ahead ONLY at Wanted Level 3+ and after initial dispatch
    if (profile.roadblocksEnabled && this.firstUnitDispatched && hooks.onDeployRoadblock) {
      this.roadblockTimer -= dt;
      let activeStrips = 0;
      if (spikeStrips) {
        for (let i = 0; i < spikeStrips.length; i++) {
          if (!spikeStrips[i].triggered) activeStrips++;
        }
      }
      if (this.roadblockTimer <= 0 && activeStrips < (this.level >= 4 ? 3 : 2)) {
        this.roadblockTimer = Math.max(11, 19 - this.level * 1.5);
        hooks.onDeployRoadblock(player.x, player.y, player.vx, player.vy, this.level);
      }
    }
  }
}
