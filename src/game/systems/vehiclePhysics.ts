import { SeededRng } from '../rng';
import {
  CameraState,
  NpcEntity,
  PlayerState,
  SpikeStripEntity,
  VehicleEntity,
  WorldCollision,
  normalizeAngle,
} from '../simTypes';
import { VEHICLE_SPECS } from '../worldData';
import { TrafficGraph } from './trafficGraph';
import {
  createSmartTrafficScratch,
  evaluateSmartTrafficBehavior,
  stepEmergencyResponderVehicle,
} from './trafficSimulation';

export interface VehiclePhysicsHooks {
  isKeyHeld: (key: string) => boolean;
  getDriveInput?: () => { throttle: number; steer: number; handbrake: boolean };
  onCrashAudio: (intensity: number) => void;
  onHitstop: (duration: number) => void;
  onAddSkid: (x1: number, y1: number, x2: number, y2: number) => void;
  onSpawnParticle: (
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    life: number,
    kind?: 'dot' | 'smoke' | 'spark'
  ) => void;
  onSpawnBurst: (
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    kind?: 'dot' | 'smoke' | 'spark'
  ) => void;
  onDamageNpc: (npc: NpcEntity, damage: number, byPlayer: boolean) => void;
  onAddWantedHeat: (amount: number) => void;
  onTrafficHorn?: (x: number, y: number) => void;
  onCrashAlert?: (x: number, y: number) => void;
  onSpikeStripHit?: (vehicle: VehicleEntity) => void;
}

export class VehiclePhysicsSystem {
  private readonly smartTrafficScratch = createSmartTrafficScratch();

  constructor(
    private readonly rng: SeededRng,
    private readonly collision: WorldCollision,
    private readonly trafficGraph?: TrafficGraph
  ) {}

  public update(
    dt: number,
    player: PlayerState,
    cam: CameraState,
    wantedLevel: number,
    vehicles: VehicleEntity[],
    npcs: NpcEntity[],
    hooks: VehiclePhysicsHooks,
    worldTime = 0,
    spikeStrips: SpikeStripEntity[] = [],
    simOptions?: {
      smartTrafficEnabled?: boolean;
      searchZone?: { x: number; y: number; radius: number; active: boolean } | null;
    }
  ): void {
    const smartTraffic = Boolean(simOptions?.smartTrafficEnabled);
    const searchZone = simOptions?.searchZone ?? null;

    for (const v of vehicles) {
      const spec = VEHICLE_SPECS[v.kind];
      v.hitFlash = Math.max(0, v.hitFlash - dt);
      if (v.hornCooldown !== undefined && v.hornCooldown > 0) {
        v.hornCooldown = Math.max(0, v.hornCooldown - dt);
      }
      if (v.doorOpenTimer !== undefined && v.doorOpenTimer > 0) {
        v.doorOpenTimer = Math.max(0, v.doorOpenTimer - dt);
      }
      if (v.isPolice) v.sirenPhase += dt * 11;
      if (v.airTimer > 0) v.airTimer = Math.max(0, v.airTimer - dt);

      if (v.driverIsPlayer) {
        this.stepPlayerVehicle(dt, v, spec, hooks);
      } else if (v.responderKind) {
        stepEmergencyResponderVehicle(dt, v);
      } else if (v.isPolice && wantedLevel > 0) {
        this.stepPoliceVehicle(dt, v, spec, player, wantedLevel, searchZone);
      } else if (v.isTraffic) {
        this.stepTrafficVehicle(dt, v, player, cam, vehicles, npcs, hooks, worldTime, smartTraffic);
      } else {
        v.vx *= Math.exp(-4.5 * dt);
        v.vy *= Math.exp(-4.5 * dt);
      }

      // Apply movement & check collisions via spatial hash grid
      const nx = v.x + v.vx * dt;
      const ny = v.y + v.vy * dt;
      const radius = spec.width * 0.55;

      const blockedX =
        spec.isBoat && this.collision.isBlockedForBoat
          ? this.collision.isBlockedForBoat(nx, v.y, radius)
          : this.collision.isBlockedForVehicle(nx, v.y, radius);
      const blockedY =
        spec.isBoat && this.collision.isBlockedForBoat
          ? this.collision.isBlockedForBoat(v.x, ny, radius)
          : this.collision.isBlockedForVehicle(v.x, ny, radius);

      if (!blockedX) {
        v.x = nx;
      } else {
        const impact = Math.abs(v.vx);
        if (v.driverIsPlayer && impact > 110) {
          this.handleCrash(v, impact, cam, hooks);
        }
        v.vx *= -0.25;
        if (v.isTraffic && v.laneEdgeId === undefined) v.aiLaneDir = (v.aiLaneDir + 2) % 4;
      }

      if (!blockedY) {
        v.y = ny;
      } else {
        const impact = Math.abs(v.vy);
        if (v.driverIsPlayer && impact > 110) {
          this.handleCrash(v, impact, cam, hooks);
        }
        v.vy *= -0.25;
        if (v.isTraffic && v.laneEdgeId === undefined) v.aiLaneDir = (v.aiLaneDir + 2) % 4;
      }

      // Check police spike strips (land vehicles only, while on ground)
      if (!spec.isBoat && spikeStrips.length > 0 && !v.isRoadblock && !v.tiresPopped && v.airTimer <= 0) {
        const speedNow = Math.hypot(v.vx, v.vy);
        if (speedNow > 30) {
          for (const strip of spikeStrips) {
            if (strip.triggered) continue;
            if (this.pointHitsSpikeStrip(v.x, v.y, strip, radius * 0.7)) {
              strip.triggered = true;
              v.tiresPopped = true;
              v.vx *= 0.62;
              v.vy *= 0.62;
              v.hitFlash = 0.2;
              hooks.onSpawnBurst(v.x, v.y, '#00e5ff', 14, 180, 'spark');
              hooks.onSpawnBurst(v.x, v.y, '#cbd5e1', 8, 90, 'smoke');
              if (v.driverIsPlayer) {
                cam.shake = Math.max(cam.shake, 10);
                hooks.onCrashAudio(1.1);
                hooks.onHitstop(0.04);
              }
              hooks.onSpikeStripHit?.(v);
              break;
            }
          }
        }
      }

      // Vehicle-to-NPC ramming at high speed
      const speed = Math.hypot(v.vx, v.vy);
      if (v.driverIsPlayer && speed > 135 && v.airTimer <= 0) {
        for (let i = npcs.length - 1; i >= 0; i--) {
          const npc = npcs[i];
          if (npc.role === 'ally') continue;
          if (Math.hypot(npc.x - v.x, npc.y - v.y) < radius + 14) {
            const wasCivOrCop = npc.role === 'civilian' || npc.role === 'police';
            hooks.onDamageNpc(npc, 75, true);
            cam.shake = Math.max(cam.shake, 4.5);
            hooks.onCrashAlert?.(v.x, v.y);
            if (wasCivOrCop) {
              hooks.onAddWantedHeat(22);
            }
          }
        }
      }
    }

    // Vehicle-to-vehicle soft separation
    for (let i = 0; i < vehicles.length; i++) {
      for (let j = i + 1; j < vehicles.length; j++) {
        const a = vehicles[i];
        const b = vehicles[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = 36;
        if (dist > 0.01 && dist < minDist) {
          const push = (minDist - dist) * 0.5;
          const ux = dx / dist;
          const uy = dy / dist;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;

          const relSpeed = Math.hypot(a.vx - b.vx, a.vy - b.vy);
          if ((a.driverIsPlayer || b.driverIsPlayer) && relSpeed > 130) {
            this.handleCrash(a.driverIsPlayer ? a : b, relSpeed * 0.7, cam, hooks);
            if (a.isPolice || b.isPolice) {
              hooks.onAddWantedHeat(24);
            }
          }
          a.vx *= 0.65;
          a.vy *= 0.65;
          b.vx *= 0.65;
          b.vy *= 0.65;
        }
      }
    }
  }

  private stepPlayerVehicle(
    dt: number,
    v: VehicleEntity,
    spec: (typeof VEHICLE_SPECS)[VehicleEntity['kind']],
    hooks: VehiclePhysicsHooks
  ): void {
    const drive = hooks.getDriveInput
      ? hooks.getDriveInput()
      : {
          throttle:
            (hooks.isKeyHeld('w') || hooks.isKeyHeld('arrowup') ? 1 : 0) -
            (hooks.isKeyHeld('s') || hooks.isKeyHeld('arrowdown') ? 1 : 0),
          steer:
            (hooks.isKeyHeld('d') || hooks.isKeyHeld('arrowright') ? 1 : 0) -
            (hooks.isKeyHeld('a') || hooks.isKeyHeld('arrowleft') ? 1 : 0),
          handbrake: hooks.isKeyHeld(' '),
        };
    const throttle = drive.throttle;
    const steer = drive.steer;
    const handbrake = drive.handbrake;

    const fx = Math.cos(v.angle);
    const fy = Math.sin(v.angle);
    const rx = -fy;
    const ry = fx;

    let forwardVel = v.vx * fx + v.vy * fy;
    let lateralVel = v.vx * rx + v.vy * ry;

    const turboSpeedMul = v.turboTuned ? 1.15 : 1.0;
    const turboAccelMul = v.turboTuned ? 1.18 : 1.0;
    const poppedMul = v.tiresPopped ? 0.62 : 1.0;
    const maxSpd = spec.maxSpeed * turboSpeedMul * poppedMul;
    const accel = spec.accel * turboAccelMul * (v.tiresPopped ? 0.72 : 1.0);

    const coastDrag = spec.isBoat ? 1.15 : 2.1;
    if (throttle > 0.05) {
      forwardVel += accel * throttle * dt;
    } else if (throttle < -0.05) {
      forwardVel += accel * 0.72 * throttle * dt;
    } else {
      forwardVel *= Math.exp(-coastDrag * dt);
    }

    if (handbrake) {
      forwardVel *= Math.exp(-(spec.isBoat ? 2.4 : 3.4) * dt);
    }

    forwardVel = Math.max(-maxSpd * 0.42, Math.min(maxSpd, forwardVel));

    const speedFactor = spec.isBoat
      ? Math.max(0.28, Math.min(1, Math.abs(forwardVel) / 85))
      : Math.min(1, Math.abs(forwardVel) / 115);
    const reverseSign = forwardVel >= -10 ? 1 : -1;
    const turnBoost = handbrake ? 1.32 : v.tiresPopped ? 0.85 : 1.0;
    v.angle += steer * spec.turnRate * turnBoost * speedFactor * reverseSign * dt;

    // Lateral friction (boats glide smoothly on water; cars use arcade drift physics)
    const grip = spec.isBoat
      ? handbrake
        ? spec.driftGrip
        : spec.grip
      : v.tiresPopped
        ? 1.7
        : handbrake
          ? spec.driftGrip
          : spec.grip;
    lateralVel *= Math.exp(-grip * dt);
    if (!spec.isBoat && v.tiresPopped && Math.abs(forwardVel) > 75) {
      lateralVel += Math.sin(v.sirenPhase * 2 + v.x * 0.05) * 38 * dt;
    }

    const nfx = Math.cos(v.angle);
    const nfy = Math.sin(v.angle);
    const nrx = -nfy;
    const nry = nfx;
    v.vx = nfx * forwardVel + nrx * lateralVel;
    v.vy = nfy * forwardVel + nry * lateralVel;

    // Speedboat twin outboard wake foam & spray
    if (spec.isBoat) {
      const spd = Math.hypot(v.vx, v.vy);
      if (spd > 45 && this.rng.chance(0.75)) {
        const sternX = v.x - nfx * (spec.length * 0.46);
        const sternY = v.y - nfy * (spec.length * 0.46);
        for (const side of [-1, 1]) {
          hooks.onSpawnParticle(
            sternX + nrx * side * 8,
            sternY + nry * side * 8,
            -nfx * 42 + nrx * side * 36 + this.rng.range(-12, 12),
            -nfy * 42 + nry * side * 36 + this.rng.range(-12, 12),
            this.rng.range(4, 8),
            side === 1 ? '#e6f1f5' : '#00e5ff',
            this.rng.range(0.32, 0.56),
            'smoke'
          );
        }
      }
      return;
    }

    // Rim sparks when driving on popped tires
    if (v.tiresPopped && Math.abs(forwardVel) > 70 && v.airTimer <= 0 && this.rng.chance(0.55)) {
      const rearX = v.x - nfx * (spec.length * 0.34);
      const rearY = v.y - nfy * (spec.length * 0.34);
      hooks.onSpawnParticle(
        rearX + this.rng.range(-8, 8),
        rearY + this.rng.range(-8, 8),
        -v.vx * 0.25 + this.rng.range(-45, 45),
        -v.vy * 0.25 + this.rng.range(-45, 45),
        2.5,
        '#ff9e3d',
        0.24,
        'spark'
      );
    }

    // Skid marks & wet monsoon spray when drifting or speeding
    if ((Math.abs(lateralVel) > 65 || (handbrake && Math.abs(forwardVel) > 120)) && v.airTimer <= 0) {
      const rearX = v.x - nfx * (spec.length * 0.36);
      const rearY = v.y - nfy * (spec.length * 0.36);
      hooks.onAddSkid(
        rearX - nrx * 9,
        rearY - nry * 9,
        rearX - nrx * 9 - v.vx * dt,
        rearY - nry * 9 - v.vy * dt
      );
      hooks.onAddSkid(
        rearX + nrx * 9,
        rearY + nry * 9,
        rearX + nrx * 9 - v.vx * dt,
        rearY + nry * 9 - v.vy * dt
      );
      if (this.rng.chance(0.55)) {
        hooks.onSpawnParticle(
          rearX + this.rng.range(-6, 6),
          rearY + this.rng.range(-6, 6),
          -v.vx * 0.16 + this.rng.range(-26, 26),
          -v.vy * 0.16 + this.rng.range(-26, 26),
          this.rng.range(6, 11),
          'rgba(205, 228, 240, 0.55)',
          this.rng.range(0.38, 0.62),
          'smoke'
        );
      }
      if (this.rng.chance(0.4)) {
        hooks.onSpawnParticle(
          rearX,
          rearY,
          -v.vx * 0.25 + this.rng.range(-24, 24),
          -v.vy * 0.25 + this.rng.range(-24, 24),
          3,
          '#00e5ff',
          0.28,
          'dot'
        );
      }
    } else if (Math.abs(forwardVel) > 150 && this.rng.chance(0.25) && v.airTimer <= 0) {
      const rearX = v.x - nfx * (spec.length * 0.3);
      const rearY = v.y - nfy * (spec.length * 0.3);
      hooks.onSpawnParticle(
        rearX,
        rearY,
        this.rng.range(-30, 30),
        this.rng.range(-30, 30),
        2.5,
        '#00e5ff',
        0.22,
        'dot'
      );
    }
  }

  private stepPoliceVehicle(
    dt: number,
    v: VehicleEntity,
    spec: (typeof VEHICLE_SPECS)[VehicleEntity['kind']],
    player: PlayerState,
    wantedLevel: number,
    searchZone: { x: number; y: number; radius: number; active: boolean } | null
  ): void {
    const useSearch = Boolean(searchZone && searchZone.active);
    const targetX = useSearch && searchZone ? searchZone.x : player.x;
    const targetY = useSearch && searchZone ? searchZone.y : player.y;
    const dx = targetX - v.x;
    const dy = targetY - v.y;
    const dist = Math.hypot(dx, dy);

    // Roadblock cruisers hold their barricade until the player breaches within 190px
    if (v.isRoadblock) {
      const distPlayer = Math.hypot(player.x - v.x, player.y - v.y);
      if (distPlayer < 190 || v.hp < v.maxHp - 10) {
        v.isRoadblock = false;
      } else {
        v.vx *= Math.exp(-5 * dt);
        v.vy *= Math.exp(-5 * dt);
        return;
      }
    }

    if (dist > 60 && dist < 1150) {
      const desiredAngle = Math.atan2(dy, dx);
      const diff = normalizeAngle(desiredAngle - v.angle);
      v.angle += Math.max(-2.9 * dt, Math.min(2.9 * dt, diff));
      const poppedMul = v.tiresPopped ? 0.62 : 1.0;
      const baseChase = useSearch ? 155 + wantedLevel * 18 : 195 + wantedLevel * 28;
      const chaseSpeed = Math.min(spec.maxSpeed * 0.8, baseChase) * poppedMul;
      v.vx = Math.cos(v.angle) * chaseSpeed;
      v.vy = Math.sin(v.angle) * chaseSpeed;
    } else {
      v.vx *= Math.exp(-4 * dt);
      v.vy *= Math.exp(-4 * dt);
    }
  }

  private stepTrafficVehicle(
    dt: number,
    v: VehicleEntity,
    player: PlayerState,
    cam: CameraState,
    vehicles: readonly VehicleEntity[],
    npcs: readonly NpcEntity[],
    hooks: VehiclePhysicsHooks,
    worldTime: number,
    smartTraffic: boolean
  ): void {
    const cruiseSpeed = v.kind === 'scooter' ? 140 : v.kind === 'sports_coupe' ? 158 : 128;
    const edge = this.trafficGraph?.getEdge(v.laneEdgeId);

    let desiredX = v.x + Math.cos(v.angle) * 100;
    let desiredY = v.y + Math.sin(v.angle) * 100;
    let mustYieldForSignal = false;

    if (edge && this.trafficGraph) {
      // Advance along lane edge & check intersection traffic signal
      const ex = edge.endX - edge.startX;
      const ey = edge.endY - edge.startY;
      const lenSq = ex * ex + ey * ey || 1;
      const projT = ((v.x - edge.startX) * ex + (v.y - edge.startY) * ey) / lenSq;
      const clampedT = Math.max(0, Math.min(1, projT));
      v.laneProgress = clampedT;

      const distToEnd = (1 - clampedT) * edge.length;
      if (distToEnd < 92 && distToEnd > 18 && !this.trafficGraph.isGreenFor(edge, worldTime)) {
        mustYieldForSignal = true;
      }

      if (distToEnd <= 26) {
        const nextEdge = this.trafficGraph.chooseNextEdge(edge, this.rng);
        if (nextEdge) {
          v.laneEdgeId = nextEdge.id;
          v.laneProgress = 0.05;
          v.aiLaneDir = nextEdge.dir;
        }
      }

      const lookT = Math.min(1, clampedT + 70 / Math.max(70, edge.length));
      desiredX = edge.startX + ex * lookT;
      desiredY = edge.startY + ey * lookT;
    } else {
      const dirAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
      const a = dirAngles[v.aiLaneDir % 4];
      desiredX = v.x + Math.cos(a) * 100;
      desiredY = v.y + Math.sin(a) * 100;
    }

    const desiredAngle = Math.atan2(desiredY - v.y, desiredX - v.x);
    const angleDiff = normalizeAngle(desiredAngle - v.angle);
    v.angle += Math.max(-4.2 * dt, Math.min(4.2 * dt, angleDiff));

    // Lookahead obstacle avoidance: check cars, player, and pedestrians in front cone
    const fx = Math.cos(v.angle);
    const fy = Math.sin(v.angle);
    let obstacleAhead = false;
    let blockedByPlayerOrCar = false;
    let blockingVehicle: VehicleEntity | null = null;

    for (const other of vehicles) {
      if (other.id === v.id) continue;
      const ox = other.x - v.x;
      const oy = other.y - v.y;
      const forward = ox * fx + oy * fy;
      if (forward > 12 && forward < 118) {
        const lateral = Math.abs(-ox * fy + oy * fx);
        if (lateral < 30) {
          obstacleAhead = true;
          blockedByPlayerOrCar = true;
          blockingVehicle = other;
          break;
        }
      }
    }

    if (!obstacleAhead && player.vehicleId === null) {
      const px = player.x - v.x;
      const py = player.y - v.y;
      const forward = px * fx + py * fy;
      if (forward > 10 && forward < 105 && Math.abs(-px * fy + py * fx) < 26) {
        obstacleAhead = true;
        blockedByPlayerOrCar = true;
      }
    }

    if (!obstacleAhead) {
      for (const npc of npcs) {
        const nx = npc.x - v.x;
        const ny = npc.y - v.y;
        const forward = nx * fx + ny * fy;
        if (forward > 10 && forward < 88 && Math.abs(-nx * fy + ny * fx) < 22) {
          obstacleAhead = true;
          break;
        }
      }
    }

    let speedMul = 1.0;
    let lateralNudge = 0;
    let smartBypass = false;
    if (smartTraffic) {
      const dec = evaluateSmartTrafficBehavior(
        dt,
        v,
        vehicles,
        obstacleAhead,
        mustYieldForSignal,
        blockingVehicle,
        worldTime,
        this.rng,
        this.smartTrafficScratch
      );
      speedMul = dec.speedMultiplier;
      lateralNudge = dec.lateralOffset;
      smartBypass = dec.isOvertaking && !mustYieldForSignal && blockingVehicle !== null;
      if (dec.isAtBusStop) {
        obstacleAhead = true;
      }
      if (dec.shouldHonk && Math.hypot(v.x - cam.x, v.y - cam.y) < 580) {
        hooks.onTrafficHorn?.(v.x, v.y);
      }
    }

    if (mustYieldForSignal || (obstacleAhead && !smartBypass)) {
      v.vx *= Math.exp(-7.5 * dt);
      v.vy *= Math.exp(-7.5 * dt);

      // Honk politely if stuck behind player or stopped vehicle near the camera
      if (
        blockedByPlayerOrCar &&
        !mustYieldForSignal &&
        (v.hornCooldown ?? 0) <= 0 &&
        Math.hypot(v.x - cam.x, v.y - cam.y) < 560
      ) {
        v.hornCooldown = this.rng.range(4.5, 8.0);
        hooks.onTrafficHorn?.(v.x, v.y);
      }
    } else {
      const rx = -fy;
      const ry = fx;
      const latVel = lateralNudge * 1.4;
      const targetVx = fx * cruiseSpeed * speedMul + rx * latVel;
      const targetVy = fy * cruiseSpeed * speedMul + ry * latVel;
      v.vx += (targetVx - v.vx) * Math.min(1, dt * 4.5);
      v.vy += (targetVy - v.vy) * Math.min(1, dt * 4.5);
    }
  }

  private pointHitsSpikeStrip(
    px: number,
    py: number,
    strip: SpikeStripEntity,
    pad: number
  ): boolean {
    const dx = px - strip.x;
    const dy = py - strip.y;
    const cos = Math.cos(-strip.angle);
    const sin = Math.sin(-strip.angle);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;
    return (
      Math.abs(localX) <= strip.length * 0.5 + pad &&
      Math.abs(localY) <= strip.width * 0.5 + pad
    );
  }

  private handleCrash(
    v: VehicleEntity,
    impactSpeed: number,
    cam: CameraState,
    hooks: VehiclePhysicsHooks
  ): void {
    const intensity = Math.min(1.5, impactSpeed / 260);
    hooks.onCrashAudio(intensity);
    hooks.onCrashAlert?.(v.x, v.y);
    cam.shake = Math.max(cam.shake, 5 + intensity * 7);
    if (impactSpeed > 250) {
      hooks.onHitstop(0.035);
    }
    hooks.onSpawnBurst(v.x, v.y, '#ff9e3d', 10, 165, 'spark');
    hooks.onSpawnBurst(v.x, v.y, '#8fa6b5', 5, 75, 'smoke');
    v.hp = Math.max(10, v.hp - intensity * 9);
    v.hitFlash = 0.12;
  }
}
