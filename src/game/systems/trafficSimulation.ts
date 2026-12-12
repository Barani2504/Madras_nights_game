import { SeededRng } from '../rng';
import { VehicleEntity, normalizeAngle } from '../simTypes';
import { getBusStopPoints } from './worldSimulation';

/**
 * trafficSimulation.ts — Stage 5 Smart 1987 Madras Traffic & Emergency Responder AI
 *
 * Pure, deterministic (zero Math.random, zero per-frame allocations) behaviors layered onto
 * VehiclePhysicsSystem when `smartTrafficEnabled` is active (Medium/High/Ultra):
 *  - Lane changes & overtaking slower vehicles when the adjacent lane is clear
 *  - Authentic Bajaj RE Auto-Rickshaw weaving through slow traffic gaps
 *  - MTC Bus / Van scheduled pauses (4.5 s) at Madras bus stops
 *  - Traffic jam detection, frustrated honking escalation, and recovery lane nudge
 *  - Ambulance & Fire Engine emergency responder routing to crash / explosion sites
 */

export interface SmartTrafficDecision {
  lateralOffset: number;
  speedMultiplier: number;
  shouldHonk: boolean;
  isAtBusStop: boolean;
  isOvertaking: boolean;
}

export function createSmartTrafficScratch(): SmartTrafficDecision {
  return {
    lateralOffset: 0,
    speedMultiplier: 1.0,
    shouldHonk: false,
    isAtBusStop: false,
    isOvertaking: false,
  };
}

const BUS_STOPS = getBusStopPoints();

/**
 * Evaluates smart Madras traffic behaviors for an ambient vehicle (mutates `v` timers & `out` in-place).
 */
export function evaluateSmartTrafficBehavior(
  dt: number,
  v: VehicleEntity,
  vehicles: readonly VehicleEntity[],
  obstacleAhead: boolean,
  mustYieldForSignal: boolean,
  blockingVehicle: VehicleEntity | null,
  worldTime: number,
  rng: SeededRng,
  out: SmartTrafficDecision
): SmartTrafficDecision {
  out.lateralOffset = v.laneOffset ?? 0;
  out.speedMultiplier = 1.0;
  out.shouldHonk = false;
  out.isAtBusStop = false;
  out.isOvertaking = false;

  // 1. MTC Bus / Heavy Van stops at designated Madras bus stops
  const isBusLike = v.kind === 'armoured_van' || v.kind === 'gold_truck';
  if (isBusLike) {
    if ((v.busStopTimer ?? 0) > 0) {
      const next = (v.busStopTimer ?? 0) - dt;
      v.busStopTimer = next <= 0 ? -18.0 : next;
      out.isAtBusStop = true;
      out.speedMultiplier = 0;
      out.lateralOffset = 14; // Pull gently toward curb
      v.laneOffset = out.lateralOffset;
      return out;
    }
    // Check if passing a bus stop (cooldown stored as negative busStopTimer up to -18s)
    if ((v.busStopTimer ?? 0) < 0) {
      v.busStopTimer = Math.min(0, (v.busStopTimer ?? 0) + dt);
    } else {
      for (let i = 0; i < BUS_STOPS.length; i++) {
        const stop = BUS_STOPS[i];
        const dx = stop.x - v.x;
        const dy = stop.y - v.y;
        if (dx * dx + dy * dy < 58 * 58) {
          v.busStopTimer = 4.2;
          out.isAtBusStop = true;
          out.speedMultiplier = 0;
          return out;
        }
      }
    }
  }

  // 2. Traffic jam detection & frustrated honk escalation
  const spd = Math.hypot(v.vx, v.vy);
  if (obstacleAhead && !mustYieldForSignal && spd < 18) {
    v.jamTimer = (v.jamTimer ?? 0) + dt;
    if (v.jamTimer > 2.2 && (v.hornCooldown ?? 0) <= 0) {
      out.shouldHonk = true;
      v.hornCooldown = rng.range(3.2, 6.2);
    }
  } else {
    v.jamTimer = Math.max(0, (v.jamTimer ?? 0) - dt * 1.5);
  }

  // 3. Overtaking slower vehicles & Bajaj RE Auto-Rickshaw weaving
  const isAgileWeaver = v.kind === 'auto_rickshaw' || v.kind === 'scooter' || v.kind === 'sports_coupe';
  if ((v.overtakeTimer ?? 0) > 0) {
    v.overtakeTimer = Math.max(0, (v.overtakeTimer ?? 0) - dt);
    out.isOvertaking = true;
    out.speedMultiplier = isAgileWeaver ? 1.18 : 1.12;
    if (v.overtakeTimer <= 0) {
      v.targetLaneOffset = 0;
    }
  } else if (blockingVehicle && !mustYieldForSignal) {
    const otherSpd = Math.hypot(blockingVehicle.vx, blockingVehicle.vy);
    const wantsOvertake = otherSpd < 75 || (isAgileWeaver && otherSpd < 115) || (v.jamTimer ?? 0) > 2.6;
    if (wantsOvertake) {
      // Test adjacent passing pocket (±24 wu lateral offset) excluding the slower vehicle being overtaken
      const side = (v.id & 1) === 0 ? -24 : 24;
      const fx = Math.cos(v.angle);
      const fy = Math.sin(v.angle);
      const rx = -fy;
      const ry = fx;
      let laneClear = true;
      for (let i = 0; i < vehicles.length; i++) {
        const o = vehicles[i];
        if (o.id === v.id || o.id === blockingVehicle.id) continue;
        const ox = o.x - (v.x + rx * side);
        const oy = o.y - (v.y + ry * side);
        const fwd = ox * fx + oy * fy;
        const lat = Math.abs(-ox * fy + oy * fx);
        if (fwd > -42 && fwd < 110 && lat < 22) {
          laneClear = false;
          break;
        }
      }
      if (laneClear) {
        v.targetLaneOffset = side;
        v.overtakeTimer = isAgileWeaver ? 2.4 : 3.2;
        out.isOvertaking = true;
        out.speedMultiplier = isAgileWeaver ? 1.2 : 1.12;
      }
    }
  } else if (isAgileWeaver) {
    // Subtle authentic Madras auto-rickshaw / scooter lane rhythm
    const weave = Math.sin(worldTime * 0.9 + v.id * 1.7) * 5.5;
    v.targetLaneOffset = weave;
  } else {
    v.targetLaneOffset = 0;
  }

  // Smooth lateral lane offset interpolation
  const curLat = v.laneOffset ?? 0;
  const tgtLat = v.targetLaneOffset ?? 0;
  const nextLat = curLat + (tgtLat - curLat) * Math.min(1, dt * 3.8);
  v.laneOffset = nextLat;
  out.lateralOffset = nextLat;

  return out;
}

/**
 * Steps an Ambulance or Fire Engine responder vehicle toward its incident target,
 * holds briefly on scene with lights flashing, then returns to normal traffic flow.
 */
export function stepEmergencyResponderVehicle(dt: number, v: VehicleEntity): void {
  v.sirenPhase += dt * 13;
  const tx = v.responderTargetX ?? v.x;
  const ty = v.responderTargetY ?? v.y;
  const dx = tx - v.x;
  const dy = ty - v.y;
  const dist = Math.hypot(dx, dy);

  if (dist > 95) {
    const desiredAngle = Math.atan2(dy, dx);
    const diff = normalizeAngle(desiredAngle - v.angle);
    v.angle += Math.max(-2.8 * dt, Math.min(2.8 * dt, diff));
    const speed = v.responderKind === 'fire_engine' ? 168 : 196;
    v.vx = Math.cos(v.angle) * speed;
    v.vy = Math.sin(v.angle) * speed;
  } else {
    // Arrived at incident scene: pause & attend before departing
    v.vx *= Math.exp(-6 * dt);
    v.vy *= Math.exp(-6 * dt);
    v.responderDwellTimer = Math.max(0, (v.responderDwellTimer ?? 6) - dt);
    if (v.responderDwellTimer <= 0) {
      v.responderKind = undefined;
      v.isTraffic = true;
    }
  }
}
