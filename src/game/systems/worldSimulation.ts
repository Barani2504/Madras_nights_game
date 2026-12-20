import type { EmergencyResponderKind, NpcEntity, SocialActivity, VehicleEntity } from '../simTypes';
import { SpatialHashGrid } from '../spatialGrid';
import { BAY_EAST_X, LANDMARKS, SEA_START_Y } from '../worldData';

/**
 * worldSimulation.ts — Living Contemporary Greater Chennai World Simulation
 *
 * Pure, deterministic (zero Math.random, zero per-frame allocations) modules for:
 *  1. Adaptive population budgets & distance-based AI LOD classification:
 *     - LOD 0 (Full AI):       dist < 650 wu
 *     - LOD 1 (Simplified AI): 650 wu <= dist <= 1450 wu
 *     - LOD 2 (Despawn):       dist > 1550 wu
 *  2. 24-hour Madras daily civilian schedules & social behaviors:
 *     - Dawn (05:30–09:30):       Tea stall patrons, bazaar vendors setting up stalls, morning walkers
 *     - Workday (09:30–16:30):    Office/harbour commutes, MTC bus-stop queues, sidewalk chat circles
 *     - Evening (16:30–20:30):    Marina Beach sunset promenade crowds & Regal Cinema showtimes
 *     - Nightlife (20:30–22:30):  Film Street neon crowds, late tea stalls & cinema exits
 *     - Late Night (22:30–05:30): Return home & Madras pavement night sleepers
 *  3. Crime/crash panic wave propagation & emergency responder dispatch (Ambulance / Fire Engine).
 */

export const AI_LOD_FULL_MAX_DIST = 650;
export const AI_LOD_SIMPLIFIED_MAX_DIST = 1450;
export const AI_LOD_DESPAWN_DIST = 1550;

export type SimAiLodTier = 0 | 1 | 2;

export function classifySimAiLod(distSq: number): SimAiLodTier {
  if (distSq <= AI_LOD_FULL_MAX_DIST * AI_LOD_FULL_MAX_DIST) return 0;
  if (distSq <= AI_LOD_DESPAWN_DIST * AI_LOD_DESPAWN_DIST) return 1;
  return 2;
}

export interface SchedulePoint {
  id: string;
  x: number;
  y: number;
  kind: 'tea_stall' | 'bazaar' | 'bus_stop' | 'cinema' | 'beach' | 'work';
}

export interface ScheduleGoalResult {
  x: number;
  y: number;
  activity: SocialActivity;
  phaseLabel: string;
  desiredSpeed: number;
}

export function createScheduleGoalScratch(): ScheduleGoalResult {
  return {
    x: 0,
    y: 0,
    activity: 'none',
    phaseLabel: 'Day',
    desiredSpeed: 46,
  };
}

function detHash(seed: number): number {
  let x = (seed | 0) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

/**
 * Deterministic 1987 Madras civic schedule anchors derived from migrated core landmarks.
 */
export function getMadrasScheduleAnchors(): readonly SchedulePoint[] {
  const regal = LANDMARKS.regal_cinema ?? { x: 3500, y: 1000 };
  const garage = LANDMARKS.gears_garage ?? { x: 1180, y: 2480 };
  const zafar = LANDMARKS.zafar_fort ?? { x: 1180, y: 820 };
  const lotus = LANDMARKS.neon_lotus ?? { x: 4200, y: 1400 };
  const villa = LANDMARKS.commissioner_villa ?? { x: 4300, y: 2700 };
  const harbour = LANDMARKS.prison_gate ?? { x: 520, y: 2680 };

  return [
    { id: 'tea_harbour', x: garage.x + 120, y: garage.y - 60, kind: 'tea_stall' },
    { id: 'tea_oldtown', x: zafar.x + 180, y: zafar.y + 140, kind: 'tea_stall' },
    { id: 'tea_film', x: regal.x - 160, y: regal.y + 120, kind: 'tea_stall' },
    { id: 'bazaar_oldtown', x: zafar.x + 90, y: zafar.y + 240, kind: 'bazaar' },
    { id: 'bazaar_harbour', x: harbour.x + 260, y: harbour.y - 120, kind: 'bazaar' },
    { id: 'bus_mount_rd', x: regal.x - 240, y: regal.y + 60, kind: 'bus_stop' },
    { id: 'bus_harbour', x: garage.x - 120, y: garage.y + 90, kind: 'bus_stop' },
    { id: 'bus_hills', x: villa.x - 260, y: villa.y - 120, kind: 'bus_stop' },
    { id: 'cinema_regal', x: regal.x, y: regal.y + 42, kind: 'cinema' },
    { id: 'cinema_lotus', x: lotus.x - 40, y: lotus.y + 35, kind: 'cinema' },
    { id: 'beach_north', x: Math.min(BAY_EAST_X - 160, villa.x + 180), y: SEA_START_Y - 190, kind: 'beach' },
    { id: 'beach_mid', x: Math.min(BAY_EAST_X - 240, regal.x + 320), y: SEA_START_Y - 170, kind: 'beach' },
    { id: 'work_docks', x: harbour.x + 380, y: harbour.y + 120, kind: 'work' },
    { id: 'work_film', x: lotus.x - 180, y: lotus.y - 140, kind: 'work' },
  ];
}

const CACHED_ANCHORS = getMadrasScheduleAnchors();

export function getBusStopPoints(): ReadonlyArray<{ x: number; y: number }> {
  return CACHED_ANCHORS.filter((a) => a.kind === 'bus_stop');
}

function pickNearestAnchorOfKind(
  refX: number,
  refY: number,
  kind: SchedulePoint['kind'],
  entityId: number
): SchedulePoint {
  let best: SchedulePoint | null = null;
  let bestScore = Infinity;
  for (let i = 0; i < CACHED_ANCHORS.length; i++) {
    const a = CACHED_ANCHORS[i];
    if (a.kind !== kind) continue;
    const d = Math.hypot(a.x - refX, a.y - refY);
    // Slight per-entity bias so crowds distribute across multiple stalls/stops
    const bias = detHash(entityId * 31 + i * 17) * 320;
    const score = d + bias;
    if (score < bestScore) {
      bestScore = score;
      best = a;
    }
  }
  return best ?? CACHED_ANCHORS[0];
}

/**
 * Pure deterministic 24-hour Madras daily schedule resolver (mutates `out` for zero GC).
 */
export function resolvePedestrianScheduleGoal(
  entityId: number,
  clockHours: number,
  homeX: number,
  homeY: number,
  out: ScheduleGoalResult
): ScheduleGoalResult {
  const h = ((clockHours % 24) + 24) % 24;
  const r1 = detHash(entityId * 13 + 7);
  const r2 = detHash(entityId * 29 + 3);
  const clusterSlot = entityId % 5; // 0..4 for queues & 2-4 person chat circles

  // Cinema showtime windows: 14:00, 18:00, 21:00 (±45 min gathering)
  const nearShowtime =
    Math.abs(h - 14.0) < 0.75 || Math.abs(h - 18.0) < 0.85 || Math.abs(h - 21.0) < 0.85;

  if (h >= 22.5 || h < 5.5) {
    // Late Night: ~32% curl up along shaded verandas/pavements, rest walk slowly home
    if (r1 < 0.34) {
      out.x = homeX + (r2 - 0.5) * 48;
      out.y = homeY + (r1 - 0.17) * 48;
      out.activity = 'sleep';
      out.phaseLabel = 'Late Night Pavement';
      out.desiredSpeed = 24;
      return out;
    }
    const tea = pickNearestAnchorOfKind(homeX, homeY, 'tea_stall', entityId);
    if (r1 < 0.56) {
      out.x = tea.x + Math.cos(clusterSlot * 1.25) * 24;
      out.y = tea.y + Math.sin(clusterSlot * 1.25) * 24;
      out.activity = 'tea_sip';
      out.phaseLabel = 'Night Tea Stall';
      out.desiredSpeed = 36;
      return out;
    }
    out.x = homeX;
    out.y = homeY;
    out.activity = 'none';
    out.phaseLabel = 'Heading Home';
    out.desiredSpeed = 38;
    return out;
  }

  if (h >= 5.5 && h < 9.5) {
    // Dawn: Bazaar vendors set up stalls, locals queue for filter coffee / tea
    if (r1 < 0.38) {
      const tea = pickNearestAnchorOfKind(homeX, homeY, 'tea_stall', entityId);
      // Crisp 1D queue formation along sidewalk
      out.x = tea.x + (clusterSlot - 2) * 18;
      out.y = tea.y + 14;
      out.activity = clusterSlot <= 1 ? 'tea_sip' : 'queue';
      out.phaseLabel = 'Dawn Tea Queue';
      out.desiredSpeed = 42;
      return out;
    }
    if (r1 < 0.68) {
      const baz = pickNearestAnchorOfKind(homeX, homeY, 'bazaar', entityId);
      out.x = baz.x + (r2 - 0.5) * 120;
      out.y = baz.y + (r1 - 0.5) * 100;
      out.activity = 'vendor';
      out.phaseLabel = 'Dawn Bazaar Setup';
      out.desiredSpeed = 40;
      return out;
    }
    const beach = pickNearestAnchorOfKind(homeX, homeY, 'beach', entityId);
    out.x = beach.x + (r2 - 0.5) * 240;
    out.y = beach.y + (r1 - 0.5) * 60;
    out.activity = 'none';
    out.phaseLabel = 'Morning Beach Walk';
    out.desiredSpeed = 48;
    return out;
  }

  if (h >= 16.5 && h < 20.5) {
    // Evening: Marina Beach sunset promenade crowds & Regal Cinema showtime rush
    if (nearShowtime && r1 < 0.36) {
      const cin = pickNearestAnchorOfKind(homeX, homeY, 'cinema', entityId);
      out.x = cin.x + (clusterSlot - 2) * 20;
      out.y = cin.y + 18 + (entityId % 2) * 16;
      out.activity = clusterSlot % 2 === 0 ? 'queue' : 'chat';
      out.phaseLabel = 'Cinema Showtime';
      out.desiredSpeed = 52;
      return out;
    }
    if (r1 < 0.72) {
      const beach = pickNearestAnchorOfKind(homeX, homeY, 'beach', entityId);
      const circleAng = clusterSlot * ((Math.PI * 2) / 5);
      out.x = beach.x + (r2 - 0.5) * 220 + Math.cos(circleAng) * 22;
      out.y = beach.y + Math.sin(circleAng) * 22;
      out.activity = r2 < 0.45 ? 'chat' : 'none';
      out.phaseLabel = 'Evening Marina Beach';
      out.desiredSpeed = 44;
      return out;
    }
    const tea = pickNearestAnchorOfKind(homeX, homeY, 'tea_stall', entityId);
    out.x = tea.x + Math.cos(clusterSlot * 1.2) * 26;
    out.y = tea.y + Math.sin(clusterSlot * 1.2) * 26;
    out.activity = 'tea_sip';
    out.phaseLabel = 'Evening Chai';
    out.desiredSpeed = 42;
    return out;
  }

  if (h >= 20.5 && h < 22.5) {
    // Nightlife: Film Street & cinema exit crowds
    const cin = pickNearestAnchorOfKind(homeX, homeY, 'cinema', entityId);
    if (r1 < 0.55) {
      const ang = clusterSlot * 1.25;
      out.x = cin.x + Math.cos(ang) * 34 + (r2 - 0.5) * 90;
      out.y = cin.y + Math.sin(ang) * 34 + 20;
      out.activity = 'chat';
      out.phaseLabel = 'Film Street Night';
      out.desiredSpeed = 46;
      return out;
    }
    const tea = pickNearestAnchorOfKind(homeX, homeY, 'tea_stall', entityId);
    out.x = tea.x + (clusterSlot - 2) * 18;
    out.y = tea.y + 12;
    out.activity = 'tea_sip';
    out.phaseLabel = 'Late Chai';
    out.desiredSpeed = 40;
    return out;
  }

  // Midday Workday (09:30–16:30): MTC bus-stop queues, work commutes, cinema matinee, chat groups
  if (nearShowtime && r1 < 0.25) {
    const cin = pickNearestAnchorOfKind(homeX, homeY, 'cinema', entityId);
    out.x = cin.x + (clusterSlot - 2) * 18;
    out.y = cin.y + 20;
    out.activity = 'queue';
    out.phaseLabel = 'Matinee Showtime';
    out.desiredSpeed = 48;
    return out;
  }
  if (r1 < 0.34) {
    const stop = pickNearestAnchorOfKind(homeX, homeY, 'bus_stop', entityId);
    out.x = stop.x + (clusterSlot - 2) * 16;
    out.y = stop.y + 8;
    out.activity = 'queue';
    out.phaseLabel = 'MTC Bus Queue';
    out.desiredSpeed = 46;
    return out;
  }
  if (r1 < 0.62) {
    const work = pickNearestAnchorOfKind(homeX, homeY, 'work', entityId);
    const ang = clusterSlot * 1.25;
    out.x = work.x + Math.cos(ang) * 24 + (r2 - 0.5) * 160;
    out.y = work.y + Math.sin(ang) * 24 + (r1 - 0.5) * 120;
    out.activity = r2 < 0.38 ? 'chat' : 'none';
    out.phaseLabel = 'Workday District';
    out.desiredSpeed = 48;
    return out;
  }
  const baz = pickNearestAnchorOfKind(homeX, homeY, 'bazaar', entityId);
  out.x = baz.x + (r2 - 0.5) * 160;
  out.y = baz.y + (r1 - 0.5) * 140;
  out.activity = r2 < 0.35 ? 'vendor' : 'chat';
  out.phaseLabel = 'Midday Bazaar';
  out.desiredSpeed = 44;
  return out;
}

/**
 * Resolves the active population caps for a given quality preset & distance.
 * Low and Software-GL stay strictly at 26 pedestrians / 18 vehicles.
 */
export function resolveAdaptivePopulationCaps(
  maxPedestrians: number,
  maxTraffic: number,
  clockHours: number
): { targetPedestrians: number; targetTraffic: number } {
  const h = ((clockHours % 24) + 24) % 24;
  // Rush hours (07:30–10:30, 17:00–21:00) hit 100% of tier cap; late night (00:00–04:30) tapers gently to 62%
  let timeMul = 0.88;
  if ((h >= 7.5 && h <= 10.5) || (h >= 17.0 && h <= 21.0)) {
    timeMul = 1.0;
  } else if (h >= 0.0 && h < 4.8) {
    timeMul = 0.62;
  }
  return {
    targetPedestrians: Math.max(12, Math.round(maxPedestrians * timeMul)),
    targetTraffic: Math.max(8, Math.round(maxTraffic * timeMul)),
  };
}

/**
 * Counts active emergency responder vehicles currently dispatched in the world.
 */
export function countEmergencyResponders(vehicles: readonly VehicleEntity[]): number {
  let count = 0;
  for (let i = 0; i < vehicles.length; i++) {
    if (vehicles[i].responderKind) count++;
  }
  return count;
}

/**
 * Determines which emergency responder (Ambulance vs Fire Engine) should dispatch to an incident.
 */
export function selectEmergencyResponderKind(
  incidentKind: 'crash' | 'explosion' | 'gunfire'
): EmergencyResponderKind {
  return incidentKind === 'explosion' ? 'fire_engine' : 'ambulance';
}

const panicGrid = new SpatialHashGrid<{ id: string; x: number; y: number; w: number; h: number; idx: number }>(128);

/**
 * Propagates a secondary panic wave from fleeing civilians to nearby calm onlookers
 * using an O(N) SpatialHashGrid broadphase. Runs on a throttled cadence.
 */
export function propagateCivilianPanicWave(
  npcs: NpcEntity[],
  panicSpreadRadius = 115
): number {
  let newlyPanicked = 0;
  const rSq = panicSpreadRadius * panicSpreadRadius;
  let hasFleeing = false;
  for (let i = 0; i < npcs.length; i++) {
    const n = npcs[i];
    if (n.role === 'civilian' && n.pedState === 'flee') {
      hasFleeing = true;
      break;
    }
  }
  if (!hasFleeing) return 0;

  panicGrid.clear();
  for (let i = 0; i < npcs.length; i++) {
    const n = npcs[i];
    if (n.role !== 'civilian') continue;
    if (n.pedState && n.pedState !== 'wander') continue;
    panicGrid.insert({ id: String(n.id), x: n.x - 1, y: n.y - 1, w: 2, h: 2, idx: i });
  }

  for (let i = 0; i < npcs.length; i++) {
    const src = npcs[i];
    if (src.role !== 'civilian' || src.pedState !== 'flee') continue;
    const candidates = panicGrid.queryRect(
      src.x - panicSpreadRadius,
      src.y - panicSpreadRadius,
      panicSpreadRadius * 2,
      panicSpreadRadius * 2
    );
    for (let c = 0; c < candidates.length; c++) {
      const dstIdx = candidates[c].idx;
      if (dstIdx === i) continue;
      const dst = npcs[dstIdx];
      if (dst.pedState && dst.pedState !== 'wander') continue;
      const dx = dst.x - src.x;
      const dy = dst.y - src.y;
      if (dx * dx + dy * dy <= rSq) {
        dst.pedState = 'flee';
        dst.pedStateTimer = 3.8;
        dst.socialActivity = 'none';
        dst.hasUmbrella = false;
        const len = Math.hypot(src.vx, src.vy) || 1;
        dst.targetX = dst.x + (src.vx / len) * 280;
        dst.targetY = dst.y + (src.vy / len) * 280;
        dst.path = undefined;
        newlyPanicked++;
        if (newlyPanicked >= 4) return newlyPanicked;
      }
    }
  }
  return newlyPanicked;
}
