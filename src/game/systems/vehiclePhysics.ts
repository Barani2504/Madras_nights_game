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
import {
  computePoliceVehicleSteeringTarget,
  type CrimeKind,
  type PoliceSteeringTarget,
} from './policeRules';
import {
  isBlockedByLevelCrossing,
  type TrainSimState,
} from './trainSimulation';
import { SpatialHashGrid } from '../spatialGrid';

export interface ObbOverlapResult {
  nx: number;
  ny: number;
  depth: number;
}

/**
 * 2D Separating Axis Theorem (SAT) overlap test for two oriented vehicle rectangles.
 * Returns the minimum translation vector (push normal from A toward B + penetration depth)
 * or null if the vehicles do not overlap. Zero heap allocations when `out` is provided.
 */
export function resolveVehicleObbOverlap(
  ax: number,
  ay: number,
  aAngle: number,
  aLength: number,
  aWidth: number,
  bx: number,
  by: number,
  bAngle: number,
  bLength: number,
  bWidth: number,
  out?: ObbOverlapResult
): ObbOverlapResult | null {
  const ac = Math.cos(aAngle);
  const as = Math.sin(aAngle);
  const bc = Math.cos(bAngle);
  const bs = Math.sin(bAngle);
  const ahx = aLength * 0.5;
  const ahy = aWidth * 0.5;
  const bhx = bLength * 0.5;
  const bhy = bWidth * 0.5;
  const dx = bx - ax;
  const dy = by - ay;

  let minDepth = Infinity;
  let bestNx = 1;
  let bestNy = 0;

  const axes = [
    [ac, as],
    [-as, ac],
    [bc, bs],
    [-bs, bc],
  ];

  for (let i = 0; i < 4; i++) {
    const ux = axes[i][0];
    const uy = axes[i][1];
    const dist = Math.abs(dx * ux + dy * uy);
    const ra =
      ahx * Math.abs(ac * ux + as * uy) + ahy * Math.abs(-as * ux + ac * uy);
    const rb =
      bhx * Math.abs(bc * ux + bs * uy) + bhy * Math.abs(-bs * ux + bc * uy);
    const overlap = ra + rb - dist;
    if (overlap <= 0) return null;
    if (overlap < minDepth) {
      minDepth = overlap;
      const sign = dx * ux + dy * uy >= 0 ? 1 : -1;
      bestNx = ux * sign;
      bestNy = uy * sign;
    }
  }

  if (out) {
    out.nx = bestNx;
    out.ny = bestNy;
    out.depth = minDepth;
    return out;
  }
  return { nx: bestNx, ny: bestNy, depth: minDepth };
}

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
  onReportCrime?: (
    crime: CrimeKind,
    x: number,
    y: number,
    witnessed: boolean,
    policeOnScene?: boolean
  ) => void;
  onTrafficHorn?: (x: number, y: number) => void;
  onCrashAlert?: (x: number, y: number) => void;
  onSpikeStripHit?: (vehicle: VehicleEntity) => void;
  onVehicleDestroyed?: (vehicle: VehicleEntity, byPlayer: boolean) => void;
}

/**
 * Pure speed-sensitive maximum front-wheel steering lock (radians).
 * Full ~30° lock when maneuvering at low speed; gracefully tightens at high speed
 * so vehicles stay planted instead of snapping into unrealistic spins.
 */
export function computeMaxFrontSteerRad(absSpeed: number, maxSpeed: number): number {
  const safeMax = Math.max(80, maxSpeed);
  const speedRatio = Math.max(0, Math.min(1, absSpeed / safeMax));
  return 0.52 - speedRatio * 0.26; // 0.52 rad (~30°) down to 0.26 rad (~15°)
}

export class VehiclePhysicsSystem {
  private readonly smartTrafficScratch = createSmartTrafficScratch();
  private readonly policeSteerScratch: PoliceSteeringTarget = {
    targetX: 0,
    targetY: 0,
    speedMul: 0.72,
    isIntercept: false,
  };
  private readonly vehicleGrid = new SpatialHashGrid<{ id: string; x: number; y: number; w: number; h: number; idx: number }>(128);
  private readonly npcGrid = new SpatialHashGrid<{ id: string; x: number; y: number; w: number; h: number; idx: number }>(96);
  private readonly obbScratch: ObbOverlapResult = { nx: 1, ny: 0, depth: 0 };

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
      rainIntensity?: number;
      trains?: readonly TrainSimState[];
    }
  ): void {
    const smartTraffic = Boolean(simOptions?.smartTrafficEnabled);
    const searchZone = simOptions?.searchZone ?? null;
    const rainIntensity = Math.max(0, Math.min(1, simOptions?.rainIntensity ?? 0));
    const trains = simOptions?.trains;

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

      if (v.isWrecked) {
        v.vx *= Math.exp(-6.0 * dt);
        v.vy *= Math.exp(-6.0 * dt);
        v.driverIsPlayer = false;
        v.handbrakeActive = true;
        v.wheelSlip = 0;
        v.burnoutSpin = 0;
        continue;
      }

      if (v.driverIsPlayer) {
        this.stepPlayerVehicle(dt, v, spec, hooks, rainIntensity);
      } else if (v.responderKind) {
        v.handbrakeActive = false;
        v.wheelSlip = 0;
        v.burnoutSpin = 1;
        stepEmergencyResponderVehicle(dt, v);
      } else if (v.isPolice && wantedLevel > 0) {
        this.stepPoliceVehicle(dt, v, spec, player, wantedLevel, worldTime, searchZone);
      } else if (v.isTraffic) {
        this.stepTrafficVehicle(
          dt,
          v,
          player,
          cam,
          vehicles,
          npcs,
          hooks,
          worldTime,
          smartTraffic,
          trains
        );
      } else {
        v.vx *= Math.exp(-4.5 * dt);
        v.vy *= Math.exp(-4.5 * dt);
        v.steerAngle = (v.steerAngle ?? 0) * Math.exp(-6 * dt);
        v.handbrakeActive = false;
        v.wheelSlip = 0;
        v.burnoutSpin = 1;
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
    }

    // Build O(N) spatial hash grids once per tick for vehicle-to-NPC & vehicle-to-vehicle checks
    this.npcGrid.clear();
    for (let i = 0; i < npcs.length; i++) {
      const npc = npcs[i];
      this.npcGrid.insert({ id: String(npc.id), x: npc.x - 14, y: npc.y - 14, w: 28, h: 28, idx: i });
    }
    this.vehicleGrid.clear();
    for (let i = 0; i < vehicles.length; i++) {
      const veh = vehicles[i];
      const sp = VEHICLE_SPECS[veh.kind];
      const half = Math.max(sp.length, sp.width) * 0.55;
      this.vehicleGrid.insert({ id: String(veh.id), x: veh.x - half, y: veh.y - half, w: half * 2, h: half * 2, idx: i });
    }

    // Vehicle-to-NPC ramming via spatial grid (player vehicles only, reverse index-safe)
    const hitNpcIds = new Set<number>();
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v.isWrecked || !v.driverIsPlayer || v.airTimer > 0) continue;
      const speed = Math.hypot(v.vx, v.vy);
      if (speed <= 135) continue;
      const sp = VEHICLE_SPECS[v.kind];
      const half = Math.max(sp.length, sp.width) * 0.55 + 16;
      const nearNpcs = this.npcGrid.queryRect(v.x - half, v.y - half, half * 2, half * 2);
      for (let k = 0; k < nearNpcs.length; k++) {
        const npc = npcs[nearNpcs[k].idx];
        if (!npc || npc.role === 'ally' || hitNpcIds.has(npc.id)) continue;
        if (Math.hypot(npc.x - v.x, npc.y - v.y) < sp.width * 0.55 + 14) {
          hitNpcIds.add(npc.id);
          hooks.onDamageNpc(npc, 75, true);
          cam.shake = Math.max(cam.shake, 4.5);
          hooks.onCrashAlert?.(v.x, v.y);
        }
      }
    }

    // Vehicle-to-vehicle 2D SAT OBB separation via spatial hash grid (O(N))
    for (let i = 0; i < vehicles.length; i++) {
      const a = vehicles[i];
      const spA = VEHICLE_SPECS[a.kind];
      const halfA = Math.max(spA.length, spA.width) * 0.55 + 24;
      const neighbors = this.vehicleGrid.queryRect(a.x - halfA, a.y - halfA, halfA * 2, halfA * 2);
      for (let k = 0; k < neighbors.length; k++) {
        const j = neighbors[k].idx;
        if (j <= i) continue;
        const b = vehicles[j];
        const spB = VEHICLE_SPECS[b.kind];
        const hit = resolveVehicleObbOverlap(
          a.x,
          a.y,
          a.angle,
          spA.length,
          spA.width,
          b.x,
          b.y,
          b.angle,
          spB.length,
          spB.width,
          this.obbScratch
        );
        if (!hit) continue;
        const push = hit.depth * 0.5;
        if (!a.isWrecked) {
          a.x -= hit.nx * push;
          a.y -= hit.ny * push;
        }
        if (!b.isWrecked) {
          b.x += hit.nx * push;
          b.y += hit.ny * push;
        }

        const relSpeed = Math.hypot(a.vx - b.vx, a.vy - b.vy);
        if ((a.driverIsPlayer || b.driverIsPlayer) && relSpeed > 130) {
          this.handleCrash(a.driverIsPlayer ? a : b, relSpeed * 0.7, cam, hooks);
          if ((a.isPolice || b.isPolice) && !a.isWrecked && !b.isWrecked) {
            if (hooks.onReportCrime) {
              hooks.onReportCrime('ram_police_vehicle', player.x, player.y, true, true);
            } else {
              hooks.onAddWantedHeat(24);
            }
          }
        }
        if (!a.isWrecked) {
          a.vx *= 0.65;
          a.vy *= 0.65;
        }
        if (!b.isWrecked) {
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
    hooks: VehiclePhysicsHooks,
    rainIntensity = 0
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
    const poppedMul = v.tiresPopped ? 0.6 : 1.0;
    const maxSpd = spec.maxSpeed * turboSpeedMul * poppedMul;
    const accel = spec.accel * turboAccelMul * (v.tiresPopped ? 0.7 : 1.0);

    // Proper braking vs reverse gear: pressing S while moving forward applies hydraulic brakes first
    const coastDrag = spec.isBoat ? 1.15 : v.tiresPopped ? 2.95 : 2.05;
    let isHardLaunch = false;
    if (throttle > 0.05) {
      if (forwardVel < -14) {
        // Braking from reverse before moving forward
        forwardVel = Math.min(0, forwardVel + accel * 1.65 * throttle * dt);
      } else {
        isHardLaunch = !spec.isBoat && forwardVel < 85 && throttle > 0.75;
        forwardVel += accel * throttle * dt;
      }
    } else if (throttle < -0.05) {
      if (forwardVel > 14) {
        // Hydraulic service brake while moving forward
        forwardVel = Math.max(0, forwardVel + accel * 1.65 * throttle * dt);
      } else {
        // Engage reverse gear cleanly
        forwardVel += accel * 0.76 * throttle * dt;
      }
    } else {
      forwardVel *= Math.exp(-coastDrag * dt);
    }

    if (handbrake) {
      forwardVel *= Math.exp(-(spec.isBoat ? 2.4 : 3.5) * dt);
    }

    forwardVel = Math.max(-maxSpd * 0.42, Math.min(maxSpd, forwardVel));

    // Speed-sensitive rack-and-pinion front tyre steering (works at 0 speed, forward, AND reverse!)
    const absFwd = Math.abs(forwardVel);
    const maxLock = computeMaxFrontSteerRad(absFwd, maxSpd);
    const targetSteerAngle = steer * maxLock;
    const steerRate = Math.abs(steer) > 0.05 ? 11.5 : 8.5; // crisp turn-in + natural caster self-centering
    const curSteer = v.steerAngle ?? 0;
    v.steerAngle = curSteer + (targetSteerAngle - curSteer) * (1 - Math.exp(-steerRate * dt));

    // Yaw rate derives from actual front-wheel steerAngle (normalized to maxLock) & ground contact speed
    const normalizedSteer = maxLock > 0.01 ? v.steerAngle / maxLock : 0;
    const speedFactor = spec.isBoat
      ? Math.max(0.28, Math.min(1, absFwd / 85))
      : Math.min(1, absFwd / 95);
    const reverseSign = forwardVel >= -6 ? 1 : -1;
    const turnBoost = handbrake ? 1.32 : v.tiresPopped ? 0.82 : 1.0;
    // Slight high-speed steering authority taper prevents twitchy spinouts while preserving responsive drifts
    const highSpeedStability = spec.isBoat ? 1.0 : 1.0 - Math.min(0.28, (absFwd / Math.max(100, maxSpd)) * 0.28);
    v.angle +=
      normalizedSteer * spec.turnRate * turnBoost * speedFactor * highSpeedStability * reverseSign * dt;

    // Lateral tyre grip: dry tarmac vs wet monsoon asphalt vs handbrake drift vs popped rim
    const wetGripMul = spec.isBoat ? 1.0 : 1.0 - rainIntensity * 0.22;
    const baseGrip = spec.isBoat
      ? handbrake
        ? spec.driftGrip
        : spec.grip
      : v.tiresPopped
        ? 1.75
        : handbrake
          ? spec.driftGrip
          : spec.grip;
    const grip = baseGrip * wetGripMul;
    lateralVel *= Math.exp(-grip * dt);

    // Independent deterministic popped-tyre rim wobble (works on ALL vehicles, not just police!)
    if (!spec.isBoat && v.tiresPopped && absFwd > 40) {
      v.poppedWobblePhase = (v.poppedWobblePhase ?? 0) + dt * (absFwd * 0.14);
      lateralVel += Math.sin(v.poppedWobblePhase) * 44 * dt;
    }

    const nfx = Math.cos(v.angle);
    const nfy = Math.sin(v.angle);
    const nrx = -nfy;
    const nry = nfx;
    v.vx = nfx * forwardVel + nrx * lateralVel;
    v.vy = nfy * forwardVel + nry * lateralVel;

    // Update wheel slip & rear-wheel lock/burnout telemetry for 3D tyre visuals
    v.handbrakeActive = !spec.isBoat && handbrake;
    const latSlip = Math.min(1, Math.abs(lateralVel) / 115);
    const brakeSlip = !spec.isBoat && handbrake && absFwd > 60 ? 0.85 : 0;
    const launchSlip = isHardLaunch && (rainIntensity > 0.15 || v.turboTuned || Math.abs(steer) > 0.4) ? 0.55 : 0;
    v.wheelSlip = Math.max(latSlip, brakeSlip, launchSlip);
    v.burnoutSpin = isHardLaunch ? 1.45 + rainIntensity * 0.3 : 1.0;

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

    // Rim sparks when driving on popped tyres
    if (v.tiresPopped && absFwd > 65 && v.airTimer <= 0 && this.rng.chance(0.55)) {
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

    const isWetRoad = rainIntensity > 0.15;
    const isSkidding =
      (Math.abs(lateralVel) > 60 || (handbrake && absFwd > 105) || (isHardLaunch && v.wheelSlip > 0.45)) &&
      v.airTimer <= 0;

    // Skid marks & rubber smoke (dry) or water spray (wet monsoon ONLY when raining!)
    if (isSkidding) {
      const rearX = v.x - nfx * (spec.length * 0.34);
      const rearY = v.y - nfy * (spec.length * 0.34);
      const trackHalf = Math.max(4, spec.width * 0.38);
      if (spec.kind !== 'scooter') {
        hooks.onAddSkid(
          rearX - nrx * trackHalf,
          rearY - nry * trackHalf,
          rearX - nrx * trackHalf - v.vx * dt,
          rearY - nry * trackHalf - v.vy * dt
        );
        hooks.onAddSkid(
          rearX + nrx * trackHalf,
          rearY + nry * trackHalf,
          rearX + nrx * trackHalf - v.vx * dt,
          rearY + nry * trackHalf - v.vy * dt
        );
      } else {
        hooks.onAddSkid(rearX, rearY, rearX - v.vx * dt, rearY - v.vy * dt);
      }

      if (this.rng.chance(0.55)) {
        hooks.onSpawnParticle(
          rearX + this.rng.range(-6, 6),
          rearY + this.rng.range(-6, 6),
          -v.vx * 0.16 + this.rng.range(-24, 24),
          -v.vy * 0.16 + this.rng.range(-24, 24),
          this.rng.range(6, 11),
          isWetRoad ? 'rgba(205, 228, 240, 0.45)' : 'rgba(220, 224, 230, 0.48)',
          this.rng.range(0.36, 0.58),
          'smoke'
        );
      }
      if (isWetRoad && this.rng.chance(0.45)) {
        hooks.onSpawnParticle(
          rearX,
          rearY,
          -v.vx * 0.24 + this.rng.range(-22, 22),
          -v.vy * 0.24 + this.rng.range(-22, 22),
          2.6,
          '#9be7ff',
          0.26,
          'dot'
        );
      }
    } else if (isWetRoad && absFwd > 145 && this.rng.chance(0.28) && v.airTimer <= 0) {
      // Wet-road spray mist behind fast-rolling tyres ONLY during monsoon rain
      const rearX = v.x - nfx * (spec.length * 0.32);
      const rearY = v.y - nfy * (spec.length * 0.32);
      hooks.onSpawnParticle(
        rearX,
        rearY,
        -v.vx * 0.18 + this.rng.range(-24, 24),
        -v.vy * 0.18 + this.rng.range(-24, 24),
        2.4,
        '#9be7ff',
        0.22,
        'dot'
      );
    }

    // Subtle 1987 exhaust tailpipe puff on hard throttle launch / high-torque pull
    if (throttle > 0.6 && absFwd < spec.maxSpeed * 0.55 && v.airTimer <= 0 && this.rng.chance(0.22)) {
      const pipeX = v.x - nfx * (spec.length * 0.48) - nrx * (spec.width * 0.24);
      const pipeY = v.y - nfy * (spec.length * 0.48) - nry * (spec.width * 0.24);
      hooks.onSpawnParticle(
        pipeX,
        pipeY,
        -nfx * 34 + this.rng.range(-8, 8),
        -nfy * 34 + this.rng.range(-8, 8),
        this.rng.range(3.2, 5.8),
        'rgba(190, 200, 212, 0.36)',
        this.rng.range(0.28, 0.46),
        'smoke'
      );
    }
  }

  private stepPoliceVehicle(
    dt: number,
    v: VehicleEntity,
    spec: (typeof VEHICLE_SPECS)[VehicleEntity['kind']],
    player: PlayerState,
    wantedLevel: number,
    worldTime: number,
    searchZone: { x: number; y: number; radius: number; active: boolean } | null
  ): void {
    v.handbrakeActive = false;
    v.wheelSlip = 0;
    v.burnoutSpin = 1;

    // Roadblock cruisers hold their barricade until the player breaches within 190px
    if (v.isRoadblock) {
      const distPlayer = Math.hypot(player.x - v.x, player.y - v.y);
      if (distPlayer < 190 || v.hp < v.maxHp - 10) {
        v.isRoadblock = false;
      } else {
        v.vx *= Math.exp(-5 * dt);
        v.vy *= Math.exp(-5 * dt);
        v.steerAngle = (v.steerAngle ?? 0) * Math.exp(-6 * dt);
        return;
      }
    }

    const steer = computePoliceVehicleSteeringTarget(
      v.id,
      v.x,
      v.y,
      player.x,
      player.y,
      player.vx,
      player.vy,
      wantedLevel,
      worldTime,
      searchZone,
      this.policeSteerScratch
    );

    const dx = steer.targetX - v.x;
    const dy = steer.targetY - v.y;
    const dist = Math.hypot(dx, dy);
    const stopRadius = steer.isIntercept ? 45 : 64;

    if (dist > stopRadius && dist < 1450) {
      const desiredAngle = Math.atan2(dy, dx);
      const diff = normalizeAngle(desiredAngle - v.angle);
      const turnRate = steer.isIntercept ? 3.25 : 2.75;
      const stepYaw = Math.max(-turnRate * dt, Math.min(turnRate * dt, diff));
      v.angle += stepYaw;
      const targetWheelSteer = Math.max(-0.46, Math.min(0.46, diff * 0.85));
      v.steerAngle = (v.steerAngle ?? 0) + (targetWheelSteer - (v.steerAngle ?? 0)) * (1 - Math.exp(-10 * dt));
      const poppedMul = v.tiresPopped ? 0.6 : 1.0;
      const chaseSpeed = spec.maxSpeed * steer.speedMul * poppedMul;
      v.vx = Math.cos(v.angle) * chaseSpeed;
      v.vy = Math.sin(v.angle) * chaseSpeed;
    } else {
      v.vx *= Math.exp(-4 * dt);
      v.vy *= Math.exp(-4 * dt);
      v.steerAngle = (v.steerAngle ?? 0) * Math.exp(-7 * dt);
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
    smartTraffic: boolean,
    trains?: readonly TrainSimState[]
  ): void {
    const cruiseSpeed = v.kind === 'scooter' ? 140 : v.kind === 'sports_coupe' ? 158 : 128;
    const edge = this.trafficGraph?.getEdge(v.laneEdgeId);

    let desiredX = v.x + Math.cos(v.angle) * 100;
    let desiredY = v.y + Math.sin(v.angle) * 100;
    let mustYieldForSignal = false;

    if (trains && trains.length > 0 && !VEHICLE_SPECS[v.kind].isBoat) {
      if (isBlockedByLevelCrossing(v.x, v.y, Math.cos(v.angle), Math.sin(v.angle), trains)) {
        mustYieldForSignal = true;
      }
    }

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
    const targetTrafficSteer = Math.max(-0.44, Math.min(0.44, angleDiff * 0.85));
    v.steerAngle = (v.steerAngle ?? 0) + (targetTrafficSteer - (v.steerAngle ?? 0)) * (1 - Math.exp(-10 * dt));
    v.handbrakeActive = false;
    v.wheelSlip = 0;
    v.burnoutSpin = 1;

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
    v.hp = Math.max(0, v.hp - intensity * 9);
    v.hitFlash = 0.12;
    if (v.hp <= 0 && !v.isWrecked) {
      v.isWrecked = true;
      v.driverIsPlayer = false;
      hooks.onVehicleDestroyed?.(v, true);
    }
  }
}
