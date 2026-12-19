import { SeededRng } from '../rng';
import { NpcEntity, PlayerState, WorldCollision, normalizeAngle } from '../simTypes';
import { WEAPONS } from '../worldData';
import { NpcBulletOptions } from './combat';
import { NavGrid } from './navGrid';
import {
  type ChennaiFlowField,
  isWithinPedestrianStreamRadius,
  sampleFlowDirection,
} from './chennaiPedestrianFlow';
import {
  classifySimAiLod,
  createScheduleGoalScratch,
  propagateCivilianPanicWave,
  resolvePedestrianScheduleGoal,
} from './worldSimulation';

export interface AiHooks {
  onFireNpcBullet: (
    npc: NpcEntity,
    friendly: boolean,
    angleOffset?: number,
    opts?: NpcBulletOptions
  ) => void;
  onMeleeDamagePlayer: (damage: number) => void;
  onPedestrianReportedCrime?: (x: number, y: number) => void;
  onStealthSpotted?: (guard: NpcEntity) => void;
  onBossPhaseChange?: (boss: NpcEntity, newPhase: number) => void;
  onBossThrowMolotov?: (boss: NpcEntity, angle: number) => void;
}

export interface AiSimOptions {
  clockHours?: number;
  rainIntensity?: number;
  socialSchedulesEnabled?: boolean;
  searchZone?: { x: number; y: number; radius: number; active: boolean } | null;
  wantedLevel?: number;
  /** Optional citywide OSM flow field enabling 500-2,000 pedestrians without per-frame A*. */
  flowField?: ChennaiFlowField | null;
  /** Active camera focus used to stream ambient pedestrians within ±1 km. */
  streamFocusX?: number;
  streamFocusZ?: number;
}

const MAX_ASTAR_PER_TICK = 3;

export class AiSystem {
  public lastTickPathQueries = 0;
  private panicWaveTimer = 0;
  private readonly scheduleScratch = createScheduleGoalScratch();

  constructor(
    private readonly rng: SeededRng,
    private readonly collision: WorldCollision,
    private readonly navGrid?: NavGrid
  ) {}

  /**
   * Alerts nearby civilians to gunfire or high-speed crashes so they flee,
   * cower in place, or attempt to call the police.
   */
  public alertPedestrians(
    npcs: NpcEntity[],
    threatX: number,
    threatY: number,
    radius: number,
    kind: 'gunfire' | 'crash'
  ): number {
    let alerted = 0;
    for (const npc of npcs) {
      if (npc.role !== 'civilian') continue;
      const dist = Math.hypot(npc.x - threatX, npc.y - threatY);
      if (dist > radius) continue;

      const roll = this.rng.next();
      const fleeChance = kind === 'gunfire' ? 0.56 : 0.72;
      const cowerChance = kind === 'gunfire' ? 0.26 : 0.20;

      if (roll < fleeChance) {
        npc.pedState = 'flee';
        npc.pedStateTimer = this.rng.range(4.2, 6.8);
        npc.hasUmbrella = false;
        const away = Math.atan2(npc.y - threatY, npc.x - threatX) + this.rng.range(-0.35, 0.35);
        npc.targetX = npc.x + Math.cos(away) * 380;
        npc.targetY = npc.y + Math.sin(away) * 380;
        npc.path = undefined;
        npc.pathCooldown = 0;
      } else if (roll < fleeChance + cowerChance) {
        npc.pedState = 'cower';
        npc.pedStateTimer = this.rng.range(3.2, 5.2);
        npc.vx = 0;
        npc.vy = 0;
        npc.path = undefined;
      } else {
        npc.pedState = 'call_police';
        npc.pedStateTimer = 3.8;
        npc.callReported = false;
        npc.vx = 0;
        npc.vy = 0;
        npc.path = undefined;
      }
      alerted++;
    }
    return alerted;
  }

  public update(
    dt: number,
    worldTime: number,
    player: PlayerState,
    npcs: NpcEntity[],
    hooks: AiHooks,
    simOptions?: AiSimOptions
  ): void {
    let astarBudget = MAX_ASTAR_PER_TICK;
    this.lastTickPathQueries = 0;

    // Throttled civilian panic propagation wave (zero per-frame allocs)
    this.panicWaveTimer -= dt;
    if (this.panicWaveTimer <= 0) {
      this.panicWaveTimer = 0.65;
      propagateCivilianPanicWave(npcs);
    }

    const clockHours = simOptions?.clockHours ?? 12;
    const rainActive = (simOptions?.rainIntensity ?? 0) > 0.15;
    const schedulesOn = Boolean(simOptions?.socialSchedulesEnabled);
    const searchZone = simOptions?.searchZone ?? null;
    const wantedLevel = simOptions?.wantedLevel ?? 0;
    const flowField = simOptions?.flowField ?? null;
    const streamFocusX = simOptions?.streamFocusX ?? player.x;
    const streamFocusZ = simOptions?.streamFocusZ ?? player.y;
    const flowOut = { x: 0, z: 0 };

    const requestPath = (
      npc: NpcEntity,
      gx: number,
      gy: number,
      preferSidewalk: boolean,
      maxExpanded = 320
    ): boolean => {
      if (!this.navGrid || astarBudget <= 0) return false;
      astarBudget--;
      this.lastTickPathQueries++;
      const path = this.navGrid.findPath(npc.x, npc.y, gx, gy, {
        preferSidewalk,
        maxExpanded,
      });
      npc.path = path.length > 0 ? path : undefined;
      npc.pathIdx = 0;
      return path.length > 0;
    };

    for (const npc of npcs) {
      npc.hitFlash = Math.max(0, npc.hitFlash - dt);
      npc.shootAnimTimer = Math.max(0, (npc.shootAnimTimer ?? 0) - dt);
      npc.fireCooldown = Math.max(0, npc.fireCooldown - dt);
      npc.aiTimer -= dt;
      npc.pathCooldown = Math.max(0, (npc.pathCooldown ?? 0) - dt);

      const dxP = npc.x - player.x;
      const dyP = npc.y - player.y;
      const lodTier = classifySimAiLod(dxP * dxP + dyP * dyP);
      npc.aiLod = lodTier === 0 ? 0 : 1;

      // Stream distant ambient civilians via precomputed OSM flow field (zero per-frame A*)
      if (
        flowField &&
        npc.role === 'civilian' &&
        !isWithinPedestrianStreamRadius(npc.x, npc.y, streamFocusX, streamFocusZ, flowField.wuPerMeter)
      ) {
        if (sampleFlowDirection(flowField, npc.x, npc.y, flowOut)) {
          npc.vx = flowOut.x * 46;
          npc.vy = flowOut.z * 46;
          npc.x += npc.vx * dt;
          npc.y += npc.vy * dt;
        }
        continue;
      }

      // Put away umbrellas automatically when monsoon rain clears
      if (npc.role === 'civilian' && npc.hasUmbrella && !rainActive) {
        npc.hasUmbrella = false;
      }

      if (npc.isFollowTarget) {
        this.stepFollowTarget(dt, npc, player, requestPath);
      } else if (npc.isVip) {
        this.stepVip(dt, npc, player);
      } else if (npc.isStealthGuard) {
        this.stepStealthGuard(dt, npc, player, hooks);
      } else if (npc.role === 'civilian') {
        this.stepCivilian(dt, npc, hooks, requestPath, clockHours, schedulesOn, lodTier === 0);
      } else if (npc.role === 'ally') {
        this.stepAlly(dt, npc, player, npcs, hooks);
      } else {
        this.stepHostile(dt, worldTime, npc, player, hooks, requestPath, searchZone, wantedLevel);
      }

      if (!(npc.isVip && player.vehicleId !== null)) {
        const nx = npc.x + npc.vx * dt;
        const ny = npc.y + npc.vy * dt;
        if (!this.collision.isBlockedForFoot(nx, npc.y, 11)) npc.x = nx;
        if (!this.collision.isBlockedForFoot(npc.x, ny, 11)) npc.y = ny;
      }

      const spd = Math.hypot(npc.vx, npc.vy);
      if (spd > 8) {
        npc.walkCycle = (npc.walkCycle ?? 0) + dt * (spd * 0.08);
      }
    }
  }

  private stepFollowTarget(
    _dt: number,
    npc: NpcEntity,
    player: PlayerState,
    requestPath: (
      npc: NpcEntity,
      gx: number,
      gy: number,
      preferSidewalk: boolean,
      maxExpanded?: number
    ) => boolean
  ): void {
    const wps = npc.followWaypoints;
    if (!wps || wps.length === 0) {
      npc.vx = 0;
      npc.vy = 0;
      return;
    }

    let idx = npc.followIdx ?? 0;
    const goal = wps[Math.min(idx, wps.length - 1)];
    const distGoal = Math.hypot(goal.x - npc.x, goal.y - npc.y);

    if (distGoal < 36 && idx < wps.length - 1) {
      idx++;
      npc.followIdx = idx;
      npc.path = undefined;
    }

    const activeGoal = wps[Math.min(idx, wps.length - 1)];
    if (Math.hypot(activeGoal.x - npc.x, activeGoal.y - npc.y) < 34 && idx >= wps.length - 1) {
      npc.vx = 0;
      npc.vy = 0;
      npc.angle = Math.atan2(player.y - npc.y, player.x - npc.x);
      return;
    }

    // Rubber-band slightly if Kai falls far behind so the foot chase stays tense & fair
    const distToPlayer = Math.hypot(player.x - npc.x, player.y - npc.y);
    const speed = distToPlayer > 330 ? 112 : 148;

    if (!this.hasLineOfSight(npc.x, npc.y, activeGoal.x, activeGoal.y) && (npc.pathCooldown ?? 0) <= 0) {
      npc.pathCooldown = 0.85;
      requestPath(npc, activeGoal.x, activeGoal.y, false, 340);
    }
    this.steerAlongPathOrTarget(npc, activeGoal.x, activeGoal.y, speed);
  }

  private stepVip(_dt: number, npc: NpcEntity, player: PlayerState): void {
    // Ride inside Kai's vehicle seamlessly when Kai drives
    if (player.vehicleId !== null) {
      npc.x = player.x - Math.cos(player.angle) * 14;
      npc.y = player.y - Math.sin(player.angle) * 14;
      npc.vx = player.vx;
      npc.vy = player.vy;
      npc.angle = player.angle;
      return;
    }

    const dx = player.x - npc.x;
    const dy = player.y - npc.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 52) {
      npc.angle = Math.atan2(dy, dx);
      const spd = dist > 180 ? 168 : 134;
      npc.vx = (dx / dist) * spd;
      npc.vy = (dy / dist) * spd;
    } else {
      npc.vx *= 0.7;
      npc.vy *= 0.7;
    }
  }

  private stepStealthGuard(
    dt: number,
    npc: NpcEntity,
    player: PlayerState,
    hooks: AiHooks
  ): void {
    const pts = npc.patrolPoints;
    if (pts && pts.length >= 2) {
      const idx = npc.patrolIdx ?? 0;
      const wp = pts[idx % pts.length];
      const d = Math.hypot(wp.x - npc.x, wp.y - npc.y);
      if (d < 20) {
        npc.patrolIdx = (idx + 1) % pts.length;
      } else {
        const a = Math.atan2(wp.y - npc.y, wp.x - npc.x);
        const diff = normalizeAngle(a - npc.angle);
        npc.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));
        npc.vx = Math.cos(npc.angle) * 58;
        npc.vy = Math.sin(npc.angle) * 58;
      }
    } else {
      npc.vx = 0;
      npc.vy = 0;
      npc.angle += dt * 0.55;
    }

    // Vision cone check with LOS occlusion
    const dx = player.x - npc.x;
    const dy = player.y - npc.y;
    const dist = Math.hypot(dx, dy);
    const range = npc.visionRange ?? 215;
    const halfAngle = npc.visionHalfAngle ?? 0.54;
    const angleToPlayer = Math.atan2(dy, dx);
    const angleDiff = Math.abs(normalizeAngle(angleToPlayer - npc.angle));

    const inCone =
      (dist < range && angleDiff <= halfAngle && this.hasLineOfSight(npc.x, npc.y, player.x, player.y)) ||
      (dist < 42 && this.hasLineOfSight(npc.x, npc.y, player.x, player.y));

    if (inCone) {
      const rate = dist < 95 ? 165 : 95;
      npc.alertLevel = Math.min(100, (npc.alertLevel ?? 0) + rate * dt);
      npc.vx *= 0.35;
      npc.vy *= 0.35;
      npc.angle = angleToPlayer;
      if (npc.alertLevel >= 100) {
        hooks.onStealthSpotted?.(npc);
      }
    } else {
      npc.alertLevel = Math.max(0, (npc.alertLevel ?? 0) - 34 * dt);
    }
  }

  private stepCivilian(
    dt: number,
    npc: NpcEntity,
    hooks: AiHooks,
    requestPath: (
      npc: NpcEntity,
      gx: number,
      gy: number,
      preferSidewalk: boolean,
      maxExpanded?: number
    ) => boolean,
    clockHours: number,
    schedulesOn: boolean,
    fullAiLod: boolean
  ): void {
    const state = npc.pedState ?? 'wander';

    if (state === 'cower') {
      npc.socialActivity = 'none';
      npc.vx *= 0.8;
      npc.vy *= 0.8;
      npc.pedStateTimer = (npc.pedStateTimer ?? 0) - dt;
      if (npc.pedStateTimer <= 0) {
        npc.pedState = 'wander';
      }
      return;
    }

    if (state === 'call_police') {
      npc.socialActivity = 'none';
      npc.vx *= 0.8;
      npc.vy *= 0.8;
      npc.pedStateTimer = (npc.pedStateTimer ?? 0) - dt;
      if (npc.pedStateTimer <= 0) {
        if (!npc.callReported) {
          npc.callReported = true;
          hooks.onPedestrianReportedCrime?.(npc.x, npc.y);
        }
        npc.pedState = 'flee';
        npc.pedStateTimer = 3.5;
        npc.targetX = npc.x + this.rng.range(-260, 260);
        npc.targetY = npc.y + this.rng.range(-260, 260);
      }
      return;
    }

    if (state === 'flee') {
      npc.socialActivity = 'none';
      npc.pedStateTimer = (npc.pedStateTimer ?? 0) - dt;
      if (npc.pedStateTimer <= 0) {
        npc.pedState = 'wander';
        npc.path = undefined;
      } else {
        if (fullAiLod && (!npc.path || npc.path.length === 0) && (npc.pathCooldown ?? 0) <= 0) {
          npc.pathCooldown = 0.9;
          requestPath(npc, npc.targetX, npc.targetY, false, 240);
        }
        this.steerAlongPathOrTarget(npc, npc.targetX, npc.targetY, 108);
        return;
      }
    }

    // Stage 5: 24-hour Madras daily schedule & social behaviors (chat, tea_sip, queue, vendor, sleep)
    if (schedulesOn) {
      const homeX = npc.scheduleHomeX ?? npc.x;
      const homeY = npc.scheduleHomeY ?? npc.y;
      const goal = resolvePedestrianScheduleGoal(
        npc.id,
        clockHours,
        homeX,
        homeY,
        this.scheduleScratch
      );
      const distToSched = Math.hypot(goal.x - npc.x, goal.y - npc.y);

      if (distToSched < 34 && goal.activity !== 'none') {
        // Arrived at scheduled civic hub: perform authentic social pose
        npc.socialActivity = goal.activity;
        npc.vx *= 0.72;
        npc.vy *= 0.72;
        return;
      }

      npc.socialActivity = 'none';
      if (npc.aiTimer <= 0) {
        npc.aiTimer = fullAiLod ? this.rng.range(0.6, 1.1) : this.rng.range(1.4, 2.2);
        // Clamp travel step to nearby ring so pedestrians stroll naturally rather than sprinting across the map
        const dxG = goal.x - npc.x;
        const dyG = goal.y - npc.y;
        const stepDist = Math.min(distToSched, 320);
        const invD = distToSched > 1 ? 1 / distToSched : 0;
        npc.targetX = npc.x + dxG * invD * stepDist;
        npc.targetY = npc.y + dyG * invD * stepDist;
        if (fullAiLod && (npc.pathCooldown ?? 0) <= 0) {
          npc.pathCooldown = this.rng.range(1.6, 3.0);
          requestPath(npc, npc.targetX, npc.targetY, true, 220);
        }
      }
      this.steerAlongPathOrTarget(npc, npc.targetX, npc.targetY, goal.desiredSpeed);
      return;
    }

    // Standard lightweight sidewalk wandering (Low / Software-GL)
    npc.socialActivity = 'none';
    if (npc.aiTimer <= 0) {
      npc.aiTimer = fullAiLod ? this.rng.range(0.45, 0.9) : this.rng.range(1.2, 1.8);
      const distToGoal = Math.hypot(npc.targetX - npc.x, npc.targetY - npc.y);
      if (distToGoal < 30 || (fullAiLod && !npc.path && (npc.pathCooldown ?? 0) <= 0)) {
        if (distToGoal < 30) {
          npc.targetX = npc.x + this.rng.range(-260, 260);
          npc.targetY = npc.y + this.rng.range(-260, 260);
        }
        if (fullAiLod && (npc.pathCooldown ?? 0) <= 0) {
          npc.pathCooldown = this.rng.range(1.2, 2.4);
          requestPath(npc, npc.targetX, npc.targetY, true, 260);
        }
      }
    }
    this.steerAlongPathOrTarget(npc, npc.targetX, npc.targetY, 46);
  }

  private stepAlly(
    _dt: number,
    npc: NpcEntity,
    player: PlayerState,
    npcs: readonly NpcEntity[],
    hooks: AiHooks
  ): void {
    const nearestEnemy = this.findNearestHostile(npcs, npc.x, npc.y, 460);
    if (nearestEnemy) {
      const dx = nearestEnemy.x - npc.x;
      const dy = nearestEnemy.y - npc.y;
      const dist = Math.hypot(dx, dy);
      npc.angle = Math.atan2(dy, dx);
      if (dist > 170) {
        npc.vx = (dx / dist) * 108;
        npc.vy = (dy / dist) * 108;
      } else {
        npc.vx = 0;
        npc.vy = 0;
      }
      if (npc.fireCooldown <= 0 && dist < 360) {
        npc.fireCooldown = 0.55;
        hooks.onFireNpcBullet(npc, true);
      }
    } else {
      const dx = player.x - npc.x;
      const dy = player.y - npc.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 85) {
        npc.angle = Math.atan2(dy, dx);
        npc.vx = (dx / dist) * 122;
        npc.vy = (dy / dist) * 122;
      } else {
        npc.vx = 0;
        npc.vy = 0;
      }
    }
  }

  private stepHostile(
    dt: number,
    worldTime: number,
    npc: NpcEntity,
    player: PlayerState,
    hooks: AiHooks,
    requestPath: (
      npc: NpcEntity,
      gx: number,
      gy: number,
      preferSidewalk: boolean,
      maxExpanded?: number
    ) => boolean,
    searchZone: { x: number; y: number; radius: number; active: boolean } | null,
    wantedLevel = 2
  ): void {
    const dx = player.x - npc.x;
    const dy = player.y - npc.y;
    const dist = Math.hypot(dx, dy);
    const archetype = npc.archetype ?? (npc.role === 'boss' ? 'boss_rathnavel' : 'grunt');
    const engageRange =
      npc.role === 'boss' ? 600 : archetype === 'sniper' ? 580 : 480;

    // GTA 1-star rule: baton/arrest only; auto-draw sidearm if escalated to 2+ stars!
    const policeNonLethalArrest = npc.role === 'police' && wantedLevel === 1;
    if (npc.role === 'police' && wantedLevel >= 2 && npc.weapon === 'pipe') {
      npc.weapon = 'pistol';
    }

    // Stage 5: Ground police sweep the Last-Known-Position search zone when sightline is lost
    if (npc.role === 'police' && searchZone && searchZone.active) {
      const hasPlayerSight = dist < 340 && this.hasLineOfSight(npc.x, npc.y, player.x, player.y);
      if (!hasPlayerSight) {
        const sweepAng = worldTime * 0.6 + npc.id * 1.9;
        const sweepR = Math.min(searchZone.radius * 0.72, 180);
        const sx = searchZone.x + Math.cos(sweepAng) * sweepR;
        const sy = searchZone.y + Math.sin(sweepAng) * sweepR;
        this.steerAlongPathOrTarget(npc, sx, sy, 98);
        return;
      }
    }

    if (dist >= engageRange) {
      npc.vx *= 0.85;
      npc.vy *= 0.85;
      npc.inCover = false;
      npc.sniperCharge = 0;
      return;
    }

    // Multi-phase boss progression for Mission 23 (Port Captain) & Mission 24 (Rathnavel)
    if (npc.role === 'boss') {
      const hpRatio = npc.hp / Math.max(1, npc.maxHp);
      const currentPhase = npc.bossPhase ?? 1;
      if (archetype === 'boss_captain') {
        const nextPhase = hpRatio <= 0.5 ? 2 : 1;
        if (nextPhase > currentPhase) {
          npc.bossPhase = nextPhase;
          hooks.onBossPhaseChange?.(npc, nextPhase);
        }
      } else {
        const nextPhase = hpRatio <= 0.34 ? 3 : hpRatio <= 0.67 ? 2 : 1;
        if (nextPhase > currentPhase) {
          npc.bossPhase = nextPhase;
          hooks.onBossPhaseChange?.(npc, nextPhase);
        }
      }
    }

    const angleToPlayer = Math.atan2(dy, dx);
    const isMelee = WEAPONS[npc.weapon].isMelee;
    const hasLOS = this.hasLineOfSight(npc.x, npc.y, player.x, player.y);
    const bossPhase = npc.bossPhase ?? 1;

    const baseSpd =
      npc.role === 'boss'
        ? 122 + (bossPhase - 1) * 18
        : archetype === 'bruiser'
          ? 126
          : archetype === 'sniper'
            ? 84
            : npc.role === 'police'
              ? 120
              : 106;
    const role = npc.tacticalRole ?? 'assault';

    let moveTargetX = player.x;
    let moveTargetY = player.y;
    npc.inCover = false;

    if (archetype === 'sniper') {
      // Snipers hold long standoff range (290..460px) and paint a laser sight before firing
      if (hasLOS && dist < 240) {
        npc.vx = -Math.cos(angleToPlayer) * baseSpd;
        npc.vy = -Math.sin(angleToPlayer) * baseSpd;
      } else if (hasLOS && dist <= 470) {
        npc.vx *= 0.65;
        npc.vy *= 0.65;
      } else {
        if (!hasLOS && (npc.pathCooldown ?? 0) <= 0) {
          npc.pathCooldown = 0.8;
          requestPath(npc, player.x, player.y, false, 340);
        }
        this.steerAlongPathOrTarget(npc, player.x, player.y, baseSpd);
      }

      if (hasLOS) {
        npc.angle = angleToPlayer;
        if (npc.fireCooldown <= 0) {
          npc.sniperCharge = (npc.sniperCharge ?? 0) + dt;
          if (npc.sniperCharge >= 1.15) {
            npc.sniperCharge = 0;
            npc.fireCooldown = 1.9;
            hooks.onFireNpcBullet(npc, false, 0, {
              speed: 920,
              damage: 22,
              color: '#ff2e88',
              life: 0.7,
            });
          }
        }
      } else {
        npc.sniperCharge = Math.max(0, (npc.sniperCharge ?? 0) - dt * 1.5);
      }
      return;
    }

    if (!isMelee && role === 'cover' && this.navGrid && dist > 110 && dist < 420) {
      if (npc.aiTimer <= 0) {
        npc.aiTimer = 1.4;
        const cover = this.navGrid.findCoverNear(npc.x, npc.y, player.x, player.y);
        if (cover) {
          npc.targetX = cover.x;
          npc.targetY = cover.y;
        }
      }
      const coverDist = Math.hypot(npc.targetX - npc.x, npc.targetY - npc.y);
      if (coverDist < 28 && npc.fireCooldown > 0.32) {
        npc.inCover = true;
        npc.vx *= 0.7;
        npc.vy *= 0.7;
      } else if (coverDist >= 28 && coverDist < 260) {
        moveTargetX = npc.targetX;
        moveTargetY = npc.targetY;
      }
    } else if (!isMelee && (role === 'flank_left' || role === 'flank_right') && dist > 120) {
      const flankOffset = role === 'flank_left' ? 0.92 : -0.92;
      const flankAngle = angleToPlayer + Math.PI + flankOffset;
      moveTargetX = player.x + Math.cos(flankAngle) * 165;
      moveTargetY = player.y + Math.sin(flankAngle) * 165;
    }

    if (!npc.inCover) {
      const desiredDist =
        isMelee ? 28 : archetype === 'bruiser' ? 95 : npc.role === 'boss' ? 165 : 155;
      if (!hasLOS) {
        if ((npc.pathCooldown ?? 0) <= 0) {
          npc.pathCooldown = 0.75;
          requestPath(npc, moveTargetX, moveTargetY, false, 360);
        }
        this.steerAlongPathOrTarget(npc, moveTargetX, moveTargetY, baseSpd);
      } else if (dist > desiredDist || role === 'flank_left' || role === 'flank_right') {
        const toTargetDist = Math.hypot(moveTargetX - npc.x, moveTargetY - npc.y);
        if (toTargetDist > 26) {
          const a = Math.atan2(moveTargetY - npc.y, moveTargetX - npc.x);
          npc.vx = Math.cos(a) * baseSpd;
          npc.vy = Math.sin(a) * baseSpd;
        } else {
          const strafe = Math.sin(worldTime * 2.5 + npc.id) * 58;
          npc.vx = -Math.sin(angleToPlayer) * strafe;
          npc.vy = Math.cos(angleToPlayer) * strafe;
        }
      } else {
        const strafe = Math.sin(worldTime * 2.4 + npc.id) * 55;
        npc.vx = -Math.sin(angleToPlayer) * strafe;
        npc.vy = Math.cos(angleToPlayer) * strafe;
      }
    }

    if (hasLOS) {
      npc.angle = angleToPlayer;
    }

    // Rathnavel Phase 2 & 3 Molotov tosses
    if (archetype === 'boss_rathnavel' && bossPhase >= 2 && hasLOS && dist < 380) {
      npc.bossMolotovCooldown = Math.max(0, (npc.bossMolotovCooldown ?? 4.5) - dt);
      if (npc.bossMolotovCooldown <= 0) {
        npc.bossMolotovCooldown = bossPhase >= 3 ? 4.2 : 6.2;
        hooks.onBossThrowMolotov?.(npc, angleToPlayer);
      }
    }

    // Combat firing
    if (npc.fireCooldown <= 0 && hasLOS) {
      if (npc.role === 'boss' && npc.windupTimer <= 0) {
        npc.windupTimer = bossPhase >= 3 ? 0.32 : 0.44;
      } else if (npc.windupTimer > 0) {
        npc.windupTimer -= dt;
        if (npc.windupTimer <= 0) {
          if (archetype === 'boss_captain') {
            const offsets =
              bossPhase >= 2 ? [-0.24, -0.12, 0, 0.12, 0.24] : [-0.16, 0, 0.16];
            for (const offset of offsets) {
              hooks.onFireNpcBullet(npc, false, offset, {
                speed: 560,
                damage: 11,
                color: '#ff9e3d',
              });
            }
            npc.fireCooldown = bossPhase >= 2 ? 0.92 : 1.18;
          } else {
            const offsets =
              bossPhase >= 3
                ? [-0.26, -0.13, 0, 0.13, 0.26]
                : bossPhase === 2
                  ? [-0.21, -0.07, 0.07, 0.21]
                  : [-0.18, 0, 0.18];
            for (const offset of offsets) {
              hooks.onFireNpcBullet(npc, false, offset, {
                speed: bossPhase >= 3 ? 600 : 540,
                damage: 12,
                color: '#ffd166',
              });
            }
            npc.fireCooldown = bossPhase >= 3 ? 0.78 : bossPhase === 2 ? 0.92 : 1.05;
          }
        }
      } else if (policeNonLethalArrest) {
        // 1★ Misdemeanor rule: attempt close-range arrest & light baton warning, never lethal gunfire!
        if (dist < 42) {
          npc.fireCooldown = 1.25;
          hooks.onMeleeDamagePlayer(4);
        }
      } else if (isMelee && dist < 44) {
        npc.fireCooldown = 0.85;
        hooks.onMeleeDamagePlayer(archetype === 'bruiser' ? 14 : 10);
      } else if (archetype === 'bruiser' && !isMelee && dist < 240) {
        npc.fireCooldown = 1.25;
        for (const offset of [-0.14, 0, 0.14]) {
          hooks.onFireNpcBullet(npc, false, offset, { speed: 510, damage: 7, color: '#ff9e3d' });
        }
      } else if (archetype === 'enforcer' && dist < 380) {
        npc.fireCooldown = 0.78;
        hooks.onFireNpcBullet(npc, false, -0.04);
        hooks.onFireNpcBullet(npc, false, 0.04);
      } else if (!isMelee && dist < 370) {
        const isHeavyPolice = npc.role === 'police' && (npc.weapon === 'smg' || npc.weapon === 'shotgun');
        npc.fireCooldown = isHeavyPolice ? 0.72 : npc.role === 'police' ? 0.88 : 1.02;
        if (npc.role === 'police' && npc.weapon === 'shotgun' && dist < 240) {
          hooks.onFireNpcBullet(npc, false, -0.08, { speed: 520, damage: 6, color: '#ff9e3d' });
          hooks.onFireNpcBullet(npc, false, 0.08, { speed: 520, damage: 6, color: '#ff9e3d' });
        } else {
          hooks.onFireNpcBullet(npc, false);
        }
      }
    }
  }

  private steerAlongPathOrTarget(
    npc: NpcEntity,
    fallbackX: number,
    fallbackY: number,
    speed: number
  ): void {
    let wx = fallbackX;
    let wy = fallbackY;

    if (npc.path && npc.path.length > 0) {
      let idx = npc.pathIdx ?? 0;
      while (
        idx < npc.path.length &&
        Math.hypot(npc.path[idx].x - npc.x, npc.path[idx].y - npc.y) < 24
      ) {
        idx++;
      }
      npc.pathIdx = idx;
      if (idx < npc.path.length) {
        wx = npc.path[idx].x;
        wy = npc.path[idx].y;
      } else {
        npc.path = undefined;
      }
    }

    const dx = wx - npc.x;
    const dy = wy - npc.y;
    const d = Math.hypot(dx, dy);
    if (d > 8) {
      const a = Math.atan2(dy, dx);
      npc.angle = a;
      npc.vx = (dx / d) * speed;
      npc.vy = (dy / d) * speed;
    } else {
      npc.vx *= 0.8;
      npc.vy *= 0.8;
    }
  }

  private hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.min(12, Math.floor(dist / 36)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = x1 + (x2 - x1) * t;
      const sy = y1 + (y2 - y1) * t;
      if (this.collision.collidesBuilding(sx, sy, 6)) {
        return false;
      }
    }
    return true;
  }

  private findNearestHostile(
    npcs: readonly NpcEntity[],
    x: number,
    y: number,
    maxRange: number
  ): NpcEntity | null {
    let best: NpcEntity | null = null;
    let bestD = maxRange;
    for (const n of npcs) {
      if ((n.role === 'enemy' || n.role === 'boss') && !n.isStealthGuard) {
        const d = Math.hypot(n.x - x, n.y - y);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
    }
    return best;
  }
}
