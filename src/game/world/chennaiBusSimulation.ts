import type { OsmRoadPolyline } from './chennaiGeoLoader';
import { getRoadHalfWidthWu } from './urbanMorphology';

/**
 * chennaiBusSimulation.ts — Pure Real-Road Bus Route Builder & LHT Motion Simulator
 *
 * Drives the user's 3 converted GLB bus models (`veh_tn_setc_bus`, `veh_city_bus`,
 * `veh_mtc_coach_alt`) smoothly along Chennai's real arterial & BRR collector polylines:
 *   - Strict Indian Left-Hand Traffic (LHT) lane positioning derived from `getRoadHalfWidthWu()`
 *   - One-way highway enforcement (`dir = 1` only when `oneway === true`)
 *   - Continuous arc-length traversal across multi-segment curved roads (no ping-ponging)
 *   - Realistic periodic bus-stop slowdown & boarding dwell pauses
 *   - Exact real-world macro scaling so buses never clip curbs, medians, or lamps
 */

export type ChennaiBusAssetId = 'veh_tn_setc_bus' | 'veh_city_bus' | 'veh_mtc_coach_alt';

export interface ChennaiBusDimensionSpec {
  readonly assetId: ChennaiBusAssetId;
  readonly widthM: number;
  readonly heightM: number;
  readonly lengthM: number;
  readonly cruiseSpeedMps: number;
  readonly label: string;
}

export const CHENNAI_BUS_SPECS: Readonly<Record<ChennaiBusAssetId, ChennaiBusDimensionSpec>> = {
  veh_tn_setc_bus: {
    assetId: 'veh_tn_setc_bus',
    widthM: 2.65,
    heightM: 3.55,
    lengthM: 11.4,
    cruiseSpeedMps: 13.5,
    label: 'Tamil Nadu SETC Express',
  },
  veh_city_bus: {
    assetId: 'veh_city_bus',
    widthM: 2.6,
    heightM: 3.0,
    lengthM: 11.2,
    cruiseSpeedMps: 11.0,
    label: 'MTC City Low-Floor Bus',
  },
  veh_mtc_coach_alt: {
    assetId: 'veh_mtc_coach_alt',
    widthM: 2.6,
    heightM: 3.1,
    lengthM: 10.9,
    cruiseSpeedMps: 11.8,
    label: 'MTC Classic Route Coach',
  },
};

export const CHENNAI_BUS_ASSET_ORDER: readonly ChennaiBusAssetId[] = [
  'veh_tn_setc_bus',
  'veh_city_bus',
  'veh_mtc_coach_alt',
];

export interface ChennaiBusRouteAgent {
  readonly id: string;
  readonly assetId: ChennaiBusAssetId;
  readonly roadName: string;
  readonly roadClass: 'arterial' | 'collector';
  readonly oneway: boolean;
  readonly points: Float32Array;
  readonly pointCount: number;
  readonly cumDist: Float32Array;
  readonly totalLenWu: number;
  readonly roadHalfWidthWu: number;
  readonly laneOffsetMagWu: number;
  readonly speedWuPerSec: number;
  readonly phaseSec: number;
  readonly stopIntervalWu: number;
  readonly dwellSec: number;
  readonly elevY: number;
}

export interface BusPoseSample {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly speedFactor: number; // 0 when dwelling at bus stop, 1 at full cruise
  readonly dir: 1 | -1;
}

/** Computes canonical arc-length prefix sums for a polyline. */
export function computePolylineCumDist(points: Float32Array, pointCount: number): Float32Array {
  const cum = new Float32Array(pointCount);
  for (let i = 1; i < pointCount; i++) {
    const dx = points[i * 2] - points[(i - 1) * 2];
    const dz = points[i * 2 + 1] - points[(i - 1) * 2 + 1];
    cum[i] = cum[i - 1] + Math.hypot(dx, dz);
  }
  return cum;
}

/**
 * Computes the Indian Left-Hand Traffic (LHT) lateral lane offset magnitude (wu)
 * ensuring the full bus width clears both the median/centerline and outer curb.
 */
export function computeBusLaneOffsetWu(
  road: Pick<OsmRoadPolyline, 'roadClass' | 'widthMeters' | 'oneway'>,
  busWidthM: number,
  wuPerM = 1.35
): number {
  const hwWu = getRoadHalfWidthWu(road, wuPerM);
  const halfBusWu = busWidthM * 0.5 * wuPerM;
  const maxSafe = Math.max(0.25 * wuPerM, hwWu - halfBusWu - 0.55 * wuPerM);
  if (road.oneway) {
    // Stay neatly in the left kerb lane of a one-way dual carriageway
    return Math.min(maxSafe, hwWu * 0.42);
  }
  // Stay cleanly left of the double-yellow / median on two-way roads
  const minClear = Math.min(maxSafe, (halfBusWu + 0.9) * 1.0);
  return Math.max(minClear, Math.min(maxSafe, hwWu * 0.52));
}

const PRIORITY_BUS_CORRIDOR_RX =
  /kamarajar|marina|anna salai|mount road|usman|poonamallee|gst|omr|rajiv gandhi|sardar patel|cathedral|inner ring|jawaharlal|avadi|velachery|adyar|egmore|central|nelson manickam|radhakrishnan|rk salai|thiruvottiyur/i;

/**
 * Selects real Chennai arterial/BRR polylines across the city (prioritizing Marina Beach,
 * Anna Salai, T. Nagar, Egmore, Central, Adyar, Guindy, Velachery, Anna Nagar & OMR)
 * and builds smooth multi-segment bus routes.
 */
export function buildChennaiBusRoutes(
  roads: readonly OsmRoadPolyline[],
  opts: {
    wuPerMeter?: number;
    maxBuses?: number;
    arterialY?: number;
    collectorY?: number;
    focusX?: number;
    focusZ?: number;
  } = {}
): ChennaiBusRouteAgent[] {
  const wuPerM = opts.wuPerMeter ?? 1.35;
  const maxBuses = opts.maxBuses ?? 30;
  const arterialY = opts.arterialY ?? 0.62;
  const collectorY = opts.collectorY ?? 0.46;
  const hasFocus = Number.isFinite(opts.focusX) && Number.isFinite(opts.focusZ);
  const fx = opts.focusX ?? 0;
  const fz = opts.focusZ ?? 0;

  interface Candidate {
    rd: OsmRoadPolyline;
    cum: Float32Array;
    lenWu: number;
    score: number;
  }
  const candidates: Candidate[] = [];
  for (let i = 0; i < roads.length; i++) {
    const rd = roads[i];
    if (rd.roadClass !== 'arterial' && rd.roadClass !== 'collector') continue;
    if (rd.pointCount < 3) continue;
    const cum = computePolylineCumDist(rd.points, rd.pointCount);
    const lenWu = cum[rd.pointCount - 1];
    // Require substantial real road length (>= 180 m) so buses cruise convincingly
    if (lenWu < 180 * wuPerM) continue;

    let score = Math.min(lenWu / wuPerM, 2500) * 0.4;
    if (rd.roadClass === 'arterial') score += 450;
    if (PRIORITY_BUS_CORRIDOR_RX.test(rd.name)) score += 650;
    if (hasFocus) {
      const mx = rd.points[0];
      const mz = rd.points[1];
      const distM = Math.hypot(mx - fx, mz - fz) / wuPerM;
      if (distM < 1200) score += 900 - distM * 0.4;
    }
    candidates.push({ rd, cum, lenWu, score });
  }

  candidates.sort((a, b) => b.score - a.score);

  // Pick diverse roads (avoid putting all 30 buses on the exact same named road segment)
  const chosen: Candidate[] = [];
  const usedNames = new Map<string, number>();
  for (let i = 0; i < candidates.length && chosen.length < maxBuses; i++) {
    const c = candidates[i];
    const key = (c.rd.name || `unnamed_${i}`).toLowerCase().trim();
    const prevCount = usedNames.get(key) ?? 0;
    if (prevCount >= 2 && key !== '' && !/kamarajar|anna salai/i.test(key)) continue;
    usedNames.set(key, prevCount + 1);
    chosen.push(c);
  }

  const out: ChennaiBusRouteAgent[] = [];
  for (let i = 0; i < chosen.length; i++) {
    const { rd, cum, lenWu } = chosen[i];
    const assetId = CHENNAI_BUS_ASSET_ORDER[i % CHENNAI_BUS_ASSET_ORDER.length];
    const spec = CHENNAI_BUS_SPECS[assetId];
    const hwWu = getRoadHalfWidthWu(rd, wuPerM);
    const laneOffsetMagWu = computeBusLaneOffsetWu(rd, spec.widthM, wuPerM);
    const speedWuPerSec = spec.cruiseSpeedMps * wuPerM;
    const stopIntervalWu = Math.max(200 * wuPerM, Math.min(340 * wuPerM, lenWu * 0.34));
    out.push({
      id: `bus_route_${i}_${assetId}`,
      assetId,
      roadName: rd.name || 'Chennai Bus Route',
      roadClass: rd.roadClass === 'arterial' ? 'arterial' : 'collector',
      oneway: Boolean(rd.oneway),
      points: rd.points,
      pointCount: rd.pointCount,
      cumDist: cum,
      totalLenWu: lenWu,
      roadHalfWidthWu: hwWu,
      laneOffsetMagWu,
      speedWuPerSec,
      phaseSec: i * 17.3,
      stopIntervalWu,
      dwellSec: 2.4,
      elevY: rd.roadClass === 'arterial' ? arterialY : collectorY,
    });
  }
  return out;
}

/**
 * Evaluates a smooth arc-length position, LHT lane offset, tangent heading (`+Z` forward),
 * and realistic periodic bus-stop dwell state at `worldTime`.
 */
export function sampleBusPoseAtTime(agent: ChennaiBusRouteAgent, worldTimeSec: number): BusPoseSample {
  const total = Math.max(1, agent.totalLenWu);
  const segCount = agent.pointCount - 1;
  const tEff = Math.max(0, worldTimeSec + agent.phaseSec);

  // Periodic stop-and-go cycle along the corridor (~2.4 s dwell every stopIntervalWu)
  const travelPerStopSec = agent.stopIntervalWu / Math.max(1, agent.speedWuPerSec);
  const cycleSec = travelPerStopSec + agent.dwellSec;
  const fullCycles = Math.floor(tEff / cycleSec);
  const inCycle = tEff - fullCycles * cycleSec;

  let distInCycle: number;
  let speedFactor = 1;
  if (inCycle < travelPerStopSec) {
    // Gentle ease-out approaching stop & ease-in departing stop
    const u = inCycle / Math.max(0.01, travelPerStopSec);
    if (u < 0.12) {
      const k = u / 0.12;
      distInCycle = 0.06 * k * k * agent.stopIntervalWu;
      speedFactor = k;
    } else if (u > 0.88) {
      const k = (1 - u) / 0.12;
      distInCycle = (1 - 0.06 * k * k) * agent.stopIntervalWu;
      speedFactor = k;
    } else {
      distInCycle = (0.06 + ((u - 0.12) / 0.76) * 0.88) * agent.stopIntervalWu;
      speedFactor = 1;
    }
  } else {
    distInCycle = agent.stopIntervalWu;
    speedFactor = 0;
  }

  const rawDist = fullCycles * agent.stopIntervalWu + distInCycle;
  let dir: 1 | -1 = 1;
  let targetDist: number;
  if (agent.oneway) {
    // Strict one-way compliance: wrap cleanly from end back to start
    targetDist = ((rawDist % total) + total) % total;
    dir = 1;
  } else {
    // Two-way shuttle: drive end-to-end in LHT lane, turn cleanly into opposite LHT lane
    const lap = rawDist / total;
    const pass = Math.floor(lap);
    const frac = lap - pass;
    if (pass % 2 === 0) {
      dir = 1;
      targetDist = frac * total;
    } else {
      dir = -1;
      targetDist = (1 - frac) * total;
    }
  }

  const sampleAt = (dist: number): [number, number] => {
    const clamped = Math.max(0, Math.min(total, dist));
    let si = 0;
    while (si < segCount - 1 && agent.cumDist[si + 1] < clamped) si++;
    const d0 = agent.cumDist[si];
    const d1 = agent.cumDist[si + 1];
    const lt = d1 > d0 + 0.001 ? (clamped - d0) / (d1 - d0) : 0;
    return [
      agent.points[si * 2] + (agent.points[(si + 1) * 2] - agent.points[si * 2]) * lt,
      agent.points[si * 2 + 1] + (agent.points[(si + 1) * 2 + 1] - agent.points[si * 2 + 1]) * lt,
    ];
  };

  const lookAhead = Math.min(18, total * 0.05);
  const [cx, cz] = sampleAt(targetDist);
  const [ax, az] = sampleAt(targetDist + dir * lookAhead);
  const [bx, bz] = sampleAt(targetDist - dir * lookAhead);
  let tx = ax - bx;
  let tz = az - bz;
  const tLen = Math.hypot(tx, tz) || 1;
  tx /= tLen;
  tz /= tLen;

  // For (tx, tz) pointing along direction of travel (with +Y up):
  // Left-hand side normal (Indian LHT!) is (tz, -tx)
  const lx = tz;
  const lz = -tx;
  const x = cx + lx * agent.laneOffsetMagWu;
  const z = cz + lz * agent.laneOffsetMagWu;
  const yaw = Math.atan2(tx, tz);

  return { x, y: agent.elevY, z, yaw, speedFactor, dir };
}
