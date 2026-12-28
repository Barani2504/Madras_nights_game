import type {
  OsmMetroLine,
  OsmMetroStation,
  OsmRailRouteId,
  OsmRailStation,
  OsmRailTrack,
} from './chennaiGeoLoader';
import type { ChennaiPeriod } from './chennaiPeriodData';
import { MACRO_WU_PER_METER } from './units';

/**
 * chennaiRailGraph.ts — Phase 4 Official Gauge Specs, Track Graph, Bogie Kinematics & Boarding
 *
 * Specifications verified from official sources (with `ESTIMATE` labelled explicitly):
 *  - Suburban / MRTS (Indian Railways Broad Gauge): 1.676 m gauge, ICF 21.336 m body
 *    (22.297 m over buffers) × 3.245 m wide, 0.84 m suburban high-level platform (IRSOD).
 *  - Chennai Metro (CMRL Standard Gauge): 1.435 m gauge, 22.6 m × 2.9 m × 3.9 m coaches,
 *    25 kV AC OHE, 135 m Phase 2 optimized stations (`chennaimetrorail.org`).
 *  - Phase 2 under-construction corridors MUST NOT run trains unless an official source
 *    explicitly confirms that section has opened.
 */

export type RailSystemId = 'suburban' | 'mrts' | 'metro';

export interface RailSystemSpec {
  readonly id: RailSystemId;
  readonly name: string;
  readonly gaugeMeters: number;
  readonly coachLengthBodyM: number;
  readonly coachLengthBuffersM: number;
  readonly coachWidthM: number;
  readonly coachHeightM: number;
  readonly bogieHalfWheelbaseM: number;
  readonly platformHeightM: number;
  readonly platformLengthM: number;
  readonly viaductClearanceM: number;
  readonly maxGradePct: number;
  readonly maxCurveTurnDeg: number;
  readonly accelMps2: number;
  readonly brakeMps2: number;
  readonly maxSpeedMps: number;
  readonly traction: string;
  readonly source: string;
}

export const RAIL_SYSTEM_SPECS: Readonly<Record<RailSystemId, RailSystemSpec>> = {
  suburban: {
    id: 'suburban',
    name: 'Indian Railways Broad Gauge Suburban EMU',
    gaugeMeters: 1.676,
    coachLengthBodyM: 21.336,
    coachLengthBuffersM: 22.297,
    coachWidthM: 3.245,
    coachHeightM: 4.0,
    bogieHalfWheelbaseM: 7.45,
    platformHeightM: 0.84,
    platformLengthM: 260,
    viaductClearanceM: 5.5,
    maxGradePct: 2.5,
    maxCurveTurnDeg: 45,
    accelMps2: 0.8,
    brakeMps2: 0.9,
    maxSpeedMps: 22.2, // ~80 km/h
    traction: '25 kV AC OHE',
    source: 'IRSOD BG 1676 mm / ICF coach specs (coachHeightM, bogieHalfWheelbaseM, platformLengthM, clearance: ESTIMATE)',
  },
  mrts: {
    id: 'mrts',
    name: 'Chennai MRTS Broad Gauge Elevated EMU',
    gaugeMeters: 1.676,
    coachLengthBodyM: 21.336,
    coachLengthBuffersM: 22.297,
    coachWidthM: 3.245,
    coachHeightM: 4.0,
    bogieHalfWheelbaseM: 7.45,
    platformHeightM: 0.84,
    platformLengthM: 200,
    viaductClearanceM: 5.5,
    maxGradePct: 3.0,
    maxCurveTurnDeg: 45,
    accelMps2: 0.8,
    brakeMps2: 0.9,
    maxSpeedMps: 20.8, // ~75 km/h
    traction: '25 kV AC OHE',
    source: 'IRSOD BG 1676 mm elevated EMU (height/bogie/platformLength/clearance: ESTIMATE)',
  },
  metro: {
    id: 'metro',
    name: 'Chennai Metro (CMRL) Standard Gauge',
    gaugeMeters: 1.435,
    coachLengthBodyM: 22.6,
    coachLengthBuffersM: 22.6,
    coachWidthM: 2.9,
    coachHeightM: 3.9,
    bogieHalfWheelbaseM: 7.85,
    platformHeightM: 1.05,
    platformLengthM: 135,
    viaductClearanceM: 5.5, // Standard urban road clearance; up to 35 m at Kathipara crossing
    maxGradePct: 4.0,
    maxCurveTurnDeg: 45,
    accelMps2: 1.0,
    brakeMps2: 1.1,
    maxSpeedMps: 22.2, // ~80 km/h operational speed
    traction: '25 kV AC OHE',
    source: 'chennaimetrorail.org Phase 1/2 specs (bogieHalfWheelbaseM, platformHeightM, clearance: ESTIMATE)',
  },
};

export interface TrackGraphNode {
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly degree: number;
}

export interface TrackGraphEdge {
  readonly id: number;
  readonly a: number;
  readonly b: number;
  readonly lengthM: number;
  readonly routeId: string;
  readonly system: RailSystemId;
}

export interface TrackGraphAudit {
  readonly nodeCount: number;
  readonly edgeCount: number;
  readonly connectedComponents: number;
  readonly sharpKinkCount: number;
  readonly impossibleGradientCount: number;
  readonly totalLengthKm: number;
  readonly nodes: readonly TrackGraphNode[];
  readonly edges: readonly TrackGraphEdge[];
}

export interface TrackPolylineInput {
  readonly points: Float32Array;
  readonly pointCount: number;
  readonly routeId: string;
  readonly system: RailSystemId;
  readonly elevationsM?: Float32Array;
}

/** Converts `rail.bin` + optional `metro.bin` layers into unified graph audit inputs. */
export function collectTrackInputs(
  railTracks: readonly OsmRailTrack[],
  metroLines: readonly OsmMetroLine[] = [],
  period: ChennaiPeriod = '1987'
): TrackPolylineInput[] {
  const inputs: TrackPolylineInput[] = [];
  for (let i = 0; i < railTracks.length; i++) {
    const tr = railTracks[i];
    if (tr.route === 'mrts' && period === '1987') continue;
    inputs.push({
      points: tr.points,
      pointCount: tr.pointCount,
      routeId: tr.route,
      system: tr.route === 'mrts' ? 'mrts' : 'suburban',
    });
  }
  if (period === '2026') {
    for (let i = 0; i < metroLines.length; i++) {
      const ml = metroLines[i];
      inputs.push({
        points: ml.points,
        pointCount: ml.pointCount,
        routeId: ml.id,
        system: 'metro',
      });
    }
  }
  return inputs;
}

/**
 * Builds a welded track graph across rail/metro polylines and audits connectivity,
 * sharp curve kinks (> maxCurveTurnDeg), and impossible gradients (> maxGradePct).
 */
export function buildRailTrackGraph(
  polylines: readonly TrackPolylineInput[],
  wuPerMeter: number = MACRO_WU_PER_METER,
  weldToleranceMeters = 8.0
): TrackGraphAudit {
  const cellWu = Math.max(1, weldToleranceMeters * wuPerMeter);
  const nodeBuckets = new Map<string, number[]>();
  const nodesMut: Array<{ id: number; x: number; z: number; adj: Array<{ to: number; edgeId: number; dx: number; dz: number; maxTurnDeg: number }> }> = [];
  const edges: TrackGraphEdge[] = [];

  const getOrCreateNode = (x: number, z: number): number => {
    const gx = Math.floor(x / cellWu);
    const gz = Math.floor(z / cellWu);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oz = -1; oz <= 1; oz++) {
        const list = nodeBuckets.get(`${gx + ox},${gz + oz}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const n = nodesMut[list[i]];
          if (Math.hypot(n.x - x, n.z - z) <= cellWu) return n.id;
        }
      }
    }
    const id = nodesMut.length;
    nodesMut.push({ id, x, z, adj: [] });
    const key = `${gx},${gz}`;
    let list = nodeBuckets.get(key);
    if (!list) {
      list = [];
      nodeBuckets.set(key, list);
    }
    list.push(id);
    return id;
  };

  let impossibleGradientCount = 0;
  let totalLengthM = 0;

  for (let p = 0; p < polylines.length; p++) {
    const pl = polylines[p];
    const spec = RAIL_SYSTEM_SPECS[pl.system];
    for (let k = 0; k < pl.pointCount - 1; k++) {
      const ax = pl.points[k * 2];
      const az = pl.points[k * 2 + 1];
      const bx = pl.points[(k + 1) * 2];
      const bz = pl.points[(k + 1) * 2 + 1];
      const lenWu = Math.hypot(bx - ax, bz - az);
      if (lenWu < 0.01) continue;
      const lenM = lenWu / wuPerMeter;
      const a = getOrCreateNode(ax, az);
      const b = getOrCreateNode(bx, bz);
      if (a === b) continue;

      if (pl.elevationsM && k + 1 < pl.elevationsM.length) {
        const gradePct = (Math.abs(pl.elevationsM[k + 1] - pl.elevationsM[k]) / Math.max(0.1, lenM)) * 100;
        if (gradePct > spec.maxGradePct) impossibleGradientCount++;
      }

      const eid = edges.length;
      edges.push({ id: eid, a, b, lengthM: lenM, routeId: pl.routeId, system: pl.system });
      totalLengthM += lenM;
      const dx = (bx - ax) / lenWu;
      const dz = (bz - az) / lenWu;
      nodesMut[a].adj.push({ to: b, edgeId: eid, dx, dz, maxTurnDeg: spec.maxCurveTurnDeg });
      nodesMut[b].adj.push({ to: a, edgeId: eid, dx: -dx, dz: -dz, maxTurnDeg: spec.maxCurveTurnDeg });
    }
  }

  // Count sharp kinks at degree-2 pass-through nodes
  let sharpKinkCount = 0;
  for (let i = 0; i < nodesMut.length; i++) {
    const adj = nodesMut[i].adj;
    if (adj.length !== 2) continue;
    // Smooth straight track has opposite outgoing vectors (dot ≈ -1)
    const dot = Math.max(-1, Math.min(1, adj[0].dx * adj[1].dx + adj[0].dz * adj[1].dz));
    const bendDeg = Math.abs(180 - (Math.acos(dot) * 180) / Math.PI);
    if (bendDeg > Math.min(adj[0].maxTurnDeg, adj[1].maxTurnDeg)) {
      sharpKinkCount++;
    }
  }

  // Connected components via BFS
  const visited = new Uint8Array(nodesMut.length);
  let connectedComponents = 0;
  const queue: number[] = [];
  for (let i = 0; i < nodesMut.length; i++) {
    if (visited[i]) continue;
    connectedComponents++;
    visited[i] = 1;
    queue.length = 0;
    queue.push(i);
    let head = 0;
    while (head < queue.length) {
      const u = queue[head++];
      const adj = nodesMut[u].adj;
      for (let k = 0; k < adj.length; k++) {
        const v = adj[k].to;
        if (!visited[v]) {
          visited[v] = 1;
          queue.push(v);
        }
      }
    }
  }

  return {
    nodeCount: nodesMut.length,
    edgeCount: edges.length,
    connectedComponents,
    sharpKinkCount,
    impossibleGradientCount,
    totalLengthKm: Number((totalLengthM / 1000).toFixed(3)),
    nodes: nodesMut.map((n) => ({ id: n.id, x: n.x, z: n.z, degree: n.adj.length })),
    edges,
  };
}

export interface OpenedMetroSectionOverride {
  readonly lineId: string;
  readonly officialSourceUrl: string;
  readonly openedDate: string;
}

/**
 * Enforces Phase 4 operational gating:
 *  - `1987`: only broad-gauge `suburban` (no MRTS, no Metro).
 *  - `2026`: `suburban`, `mrts`, and operational Phase 1 Metro (`status === 'operational'`).
 *  - Phase 2 under-construction Metro corridors NEVER run trains unless explicitly listed
 *    in `openedOverrides` with a non-empty official source URL.
 */
export function isRailServiceOperational(params: {
  system: RailSystemId;
  period: ChennaiPeriod;
  metroLineId?: string;
  metroStatus?: 'operational' | 'under_construction';
  route?: OsmRailRouteId;
  openedOverrides?: readonly OpenedMetroSectionOverride[];
}): boolean {
  if (params.system === 'suburban' || (params.route && params.route !== 'mrts')) {
    return true;
  }
  if (params.system === 'mrts' || params.route === 'mrts') {
    return params.period === '2026';
  }
  if (params.period === '1987') return false;
  if (params.metroStatus === 'operational') return true;
  if (params.metroStatus === 'under_construction' && params.metroLineId && params.openedOverrides) {
    return params.openedOverrides.some(
      (o) => o.lineId === params.metroLineId && o.officialSourceUrl.trim().startsWith('https://')
    );
  }
  return false;
}

export interface TrainStationStop {
  readonly name: string;
  readonly distanceAlongM: number;
  readonly platformSide: 'left' | 'right';
}

export interface BogiePose {
  readonly frontX: number;
  readonly frontZ: number;
  readonly rearX: number;
  readonly rearZ: number;
  readonly centerX: number;
  readonly centerZ: number;
  readonly yawRad: number;
}

export type TrainMotionState = 'accelerating' | 'cruising' | 'braking' | 'dwelling';

export function samplePointAlongPath(
  pts: Float32Array,
  pointCount: number,
  distM: number,
  wuPerMeter: number = MACRO_WU_PER_METER
): { x: number; z: number; tx: number; tz: number } {
  if (pointCount <= 1) {
    return { x: pts[0] ?? 0, z: pts[1] ?? 0, tx: 1, tz: 0 };
  }
  let remWu = Math.max(0, distM * wuPerMeter);
  for (let i = 0; i < pointCount - 1; i++) {
    const ax = pts[i * 2];
    const az = pts[i * 2 + 1];
    const bx = pts[(i + 1) * 2];
    const bz = pts[(i + 1) * 2 + 1];
    const segLen = Math.hypot(bx - ax, bz - az);
    if (segLen < 1e-5) continue;
    if (remWu <= segLen || i === pointCount - 2) {
      const t = Math.max(0, Math.min(1, remWu / segLen));
      return {
        x: ax + (bx - ax) * t,
        z: az + (bz - az) * t,
        tx: (bx - ax) / segLen,
        tz: (bz - az) / segLen,
      };
    }
    remWu -= segLen;
  }
  const n = pointCount - 1;
  return { x: pts[n * 2], z: pts[n * 2 + 1], tx: 1, tz: 0 };
}

/** Computes platform side (`left` vs `right`) relative to train travel tangent. */
export function resolvePlatformSide(
  tangentX: number,
  tangentZ: number,
  stationOffsetX: number,
  stationOffsetZ: number
): 'left' | 'right' {
  // In +X east, +Z south right-handed XZ ground plane, cross = tx * oz - tz * ox
  const cross = tangentX * stationOffsetZ - tangentZ * stationOffsetX;
  return cross >= 0 ? 'right' : 'left';
}

export class RailTrainSimulationUnit {
  public readonly system: RailSystemId;
  public readonly spec: RailSystemSpec;
  public readonly pathPts: Float32Array;
  public readonly pathCount: number;
  public readonly pathLengthM: number;
  public readonly stops: readonly TrainStationStop[];
  public readonly wuPerMeter: number;

  public distanceM = 0;
  public speedMps = 0;
  public state: TrainMotionState = 'accelerating';
  public doorsOpen = false;
  public openDoorSide: 'left' | 'right' | null = null;
  public currentStopIndex = 0;
  public dwellTimerS = 0;
  public headwayBlocked = false;

  constructor(params: {
    system: RailSystemId;
    pathPts: Float32Array;
    pathCount: number;
    stops: readonly TrainStationStop[];
    wuPerMeter?: number;
    initialDistanceM?: number;
  }) {
    this.system = params.system;
    this.spec = RAIL_SYSTEM_SPECS[params.system];
    this.pathPts = params.pathPts;
    this.pathCount = params.pathCount;
    this.wuPerMeter = params.wuPerMeter ?? MACRO_WU_PER_METER;
    this.stops = params.stops;
    let totalWu = 0;
    for (let i = 0; i < params.pathCount - 1; i++) {
      totalWu += Math.hypot(
        params.pathPts[(i + 1) * 2] - params.pathPts[i * 2],
        params.pathPts[(i + 1) * 2 + 1] - params.pathPts[i * 2 + 1]
      );
    }
    this.pathLengthM = totalWu / this.wuPerMeter;
    this.distanceM = Math.max(0, Math.min(this.pathLengthM, params.initialDistanceM ?? 0));
  }

  public getBogiePose(): BogiePose {
    const hw = this.spec.bogieHalfWheelbaseM;
    const front = samplePointAlongPath(this.pathPts, this.pathCount, this.distanceM + hw, this.wuPerMeter);
    const rear = samplePointAlongPath(this.pathPts, this.pathCount, this.distanceM - hw, this.wuPerMeter);
    return {
      frontX: front.x,
      frontZ: front.z,
      rearX: rear.x,
      rearZ: rear.z,
      centerX: (front.x + rear.x) * 0.5,
      centerZ: (front.z + rear.z) * 0.5,
      yawRad: Math.atan2(front.x - rear.x, front.z - rear.z),
    };
  }

  public step(dtS: number, aheadDistanceM?: number, minHeadwayM = 120): void {
    const dt = Math.max(0, Math.min(0.25, dtS));
    if (this.state === 'dwelling') {
      this.speedMps = 0;
      this.dwellTimerS -= dt;
      if (this.dwellTimerS <= 0) {
        this.doorsOpen = false;
        this.openDoorSide = null;
        this.state = 'accelerating';
        this.currentStopIndex = (this.currentStopIndex + 1) % Math.max(1, this.stops.length);
        if (this.distanceM >= this.pathLengthM - 1) {
          this.distanceM = 0;
          this.currentStopIndex = 0;
        }
      }
      return;
    }

    // Safe headway spacing check
    this.headwayBlocked =
      aheadDistanceM !== undefined &&
      aheadDistanceM > this.distanceM &&
      aheadDistanceM - this.distanceM < minHeadwayM;

    const nextStop = this.stops[this.currentStopIndex];
    const distToStop = nextStop ? nextStop.distanceAlongM - this.distanceM : this.pathLengthM - this.distanceM;
    const stoppingDist = (this.speedMps * this.speedMps) / (2 * this.spec.brakeMps2);

    if (this.headwayBlocked || (distToStop <= stoppingDist + 0.5 && distToStop >= -1.0)) {
      this.state = 'braking';
      this.speedMps = Math.max(0, this.speedMps - this.spec.brakeMps2 * dt);
    } else if (this.speedMps < this.spec.maxSpeedMps) {
      this.state = 'accelerating';
      this.speedMps = Math.min(this.spec.maxSpeedMps, this.speedMps + this.spec.accelMps2 * dt);
    } else {
      this.state = 'cruising';
    }

    this.distanceM = Math.min(this.pathLengthM, this.distanceM + this.speedMps * dt);

    if (nextStop && Math.abs(this.distanceM - nextStop.distanceAlongM) <= 1.2 && this.speedMps <= 0.6) {
      this.distanceM = nextStop.distanceAlongM;
      this.speedMps = 0;
      this.state = 'dwelling';
      this.doorsOpen = true;
      this.openDoorSide = nextStop.platformSide;
      this.dwellTimerS = 4.0;
    }
  }
}

export type RailBoardingState = 'on_foot' | 'in_station' | 'on_platform' | 'riding_train';

/** Deterministic player station-entry, boarding, riding, and alighting state machine. */
export class RailBoardingController {
  public state: RailBoardingState = 'on_foot';
  public activeStationName: string | null = null;
  public activeLineId: string | null = null;

  public enterStation(stationName: string): boolean {
    if (this.state !== 'on_foot') return false;
    this.state = 'in_station';
    this.activeStationName = stationName;
    return true;
  }

  public reachPlatform(): boolean {
    if (this.state !== 'in_station') return false;
    this.state = 'on_platform';
    return true;
  }

  public boardTrain(train: RailTrainSimulationUnit, lineId: string): boolean {
    if (this.state !== 'on_platform') return false;
    if (train.state !== 'dwelling' || !train.doorsOpen) return false;
    this.state = 'riding_train';
    this.activeLineId = lineId;
    return true;
  }

  public alightTrain(train: RailTrainSimulationUnit): boolean {
    if (this.state !== 'riding_train') return false;
    if (train.state !== 'dwelling' || !train.doorsOpen) return false;
    const stop = train.stops[train.currentStopIndex];
    this.activeStationName = stop?.name ?? this.activeStationName;
    this.activeLineId = null;
    this.state = 'on_platform';
    return true;
  }

  public exitStation(): boolean {
    if (this.state !== 'on_platform' && this.state !== 'in_station') return false;
    this.state = 'on_foot';
    this.activeStationName = null;
    this.activeLineId = null;
    return true;
  }
}

export type { OsmMetroStation, OsmRailStation };
