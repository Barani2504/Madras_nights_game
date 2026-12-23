import type { RoadSegment } from '../world/roadTypes';
import { SeededRng } from '../rng';
import type { OsmRoadPolyline } from '../world/chennaiGeoLoader';

export interface TrafficNode {
  id: number;
  x: number;
  y: number;
  isIntersection: boolean;
  /** Phase offset in seconds so neighboring traffic lights feel staggered across the city */
  signalOffset: number;
  outgoingEdgeIds: number[];
}

export interface TrafficLaneEdge {
  id: number;
  fromNodeId: number;
  toNodeId: number;
  /** 0 = East, 1 = South, 2 = West, 3 = North */
  dir: 0 | 1 | 2 | 3;
  orientation: 'h' | 'v';
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  length: number;
  /** Signed perpendicular lane offset from avenue centerline (wu). */
  laneOffset: number;
  roadName: string;
}

const LANE_OFFSET = 24; // Default left-hand traffic lane offset from avenue centerline
const SIGNAL_CYCLE = 16; // 16s cycle: 0..6.5 E-W green, 6.5..8 all-red, 8..14.5 N-S green, 14.5..16 all-red

/**
 * Directed two-way lane graph auto-constructed from Marina City's avenue network.
 * Provides intersection nodes, left-hand lane centerlines, traffic signal phases,
 * and turn selection for ambient traffic vehicles.
 */
export class TrafficGraph {
  public readonly nodes: TrafficNode[] = [];
  public readonly edges: TrafficLaneEdge[] = [];
  private readonly edgeMap = new Map<number, TrafficLaneEdge>();
  private readonly nodeMap = new Map<number, TrafficNode>();

  constructor(roads: readonly RoadSegment[], skipGridBuild = false) {
    if (!skipGridBuild) {
      this.build(roads);
    }
  }

  /**
   * Builds a directed left-hand traffic graph directly from real OpenStreetMap road
   * polylines (`roads.bin`): nodes = quantized intersections/endpoints, edges = segments.
   * Pedestrian paths (`footway`/`cycleway`/`path`) are excluded strictly.
   */
  public static fromOsmRoads(
    osmRoads: readonly OsmRoadPolyline[],
    wuPerMeter = 1.35
  ): TrafficGraph {
    const graph = new TrafficGraph([], true);
    const snapWu = Math.max(4, 3.0 * wuPerMeter);
    const bucketMap = new Map<string, TrafficNode>();

    const getOrCreateOsmNode = (x: number, z: number): TrafficNode => {
      const key = `${Math.round(x / snapWu)},${Math.round(z / snapWu)}`;
      const hit = bucketMap.get(key);
      if (hit) return hit;
      const id = graph.nodes.length;
      const node: TrafficNode = {
        id,
        x,
        y: z,
        isIntersection: false,
        signalOffset: ((Math.round(x / 500) + Math.round(z / 500)) * 3.5) % SIGNAL_CYCLE,
        outgoingEdgeIds: [],
      };
      graph.nodes.push(node);
      graph.nodeMap.set(id, node);
      bucketMap.set(key, node);
      return node;
    };

    const addOsmEdge = (
      from: TrafficNode,
      to: TrafficNode,
      roadName: string,
      widthMeters: number
    ) => {
      const dx = to.x - from.x;
      const dz = to.y - from.y;
      const len = Math.hypot(dx, dz);
      if (len < 1.5 * wuPerMeter) return;
      const absX = Math.abs(dx);
      const absZ = Math.abs(dz);
      const orientation: 'h' | 'v' = absX >= absZ ? 'h' : 'v';
      const dir: 0 | 1 | 2 | 3 =
        orientation === 'h' ? (dx >= 0 ? 0 : 2) : dz >= 0 ? 1 : 3;
      // Left-hand India lane offset perpendicular to travel vector
      const laneOff = Math.min(widthMeters * 0.25 * wuPerMeter, 3.2 * wuPerMeter);
      const nx = dz / len;
      const nz = -dx / len;
      const id = graph.edges.length;
      const edge: TrafficLaneEdge = {
        id,
        fromNodeId: from.id,
        toNodeId: to.id,
        dir,
        orientation,
        startX: from.x + nx * laneOff,
        startY: from.y + nz * laneOff,
        endX: to.x + nx * laneOff,
        endY: to.y + nz * laneOff,
        length: len,
        laneOffset: laneOff,
        roadName,
      };
      graph.edges.push(edge);
      graph.edgeMap.set(id, edge);
      from.outgoingEdgeIds.push(id);
    };

    for (let i = 0; i < osmRoads.length; i++) {
      const rd = osmRoads[i];
      if (rd.roadClass === 'pedestrian' || rd.pointCount < 2) continue;
      for (let k = 0; k < rd.pointCount - 1; k++) {
        const a = getOrCreateOsmNode(rd.points[k * 2], rd.points[k * 2 + 1]);
        const b = getOrCreateOsmNode(rd.points[(k + 1) * 2], rd.points[(k + 1) * 2 + 1]);
        if (a.id === b.id) continue;
        addOsmEdge(a, b, rd.name, rd.widthMeters);
        if (!rd.oneway) {
          addOsmEdge(b, a, rd.name, rd.widthMeters);
        }
      }
    }

    for (const node of graph.nodes) {
      if (node.outgoingEdgeIds.length >= 3) {
        node.isIntersection = true;
      }
    }
    return graph;
  }

  private build(roads: readonly RoadSegment[]): void {
    const hRoads = roads.filter((r) => r.orientation === 'h' && r.name !== 'Lighthouse Pier');
    const vRoads = roads.filter((r) => r.orientation === 'v' && r.name !== 'Lighthouse Pier');

    // Collect node coordinates per road so we can sort along each avenue
    const hNodes = new Map<RoadSegment, TrafficNode[]>();
    const vNodes = new Map<RoadSegment, TrafficNode[]>();
    for (const r of hRoads) hNodes.set(r, []);
    for (const r of vRoads) vNodes.set(r, []);

    const getOrCreateNode = (x: number, y: number, isIntersection: boolean): TrafficNode => {
      for (const existing of this.nodes) {
        if (Math.hypot(existing.x - x, existing.y - y) < 28) {
          if (isIntersection) existing.isIntersection = true;
          return existing;
        }
      }
      const id = this.nodes.length;
      const node: TrafficNode = {
        id,
        x,
        y,
        isIntersection,
        signalOffset: ((Math.round(x / 500) + Math.round(y / 500)) * 3.5) % SIGNAL_CYCLE,
        outgoingEdgeIds: [],
      };
      this.nodes.push(node);
      this.nodeMap.set(id, node);
      return node;
    };

    // 1. Create intersection nodes where horizontal & vertical avenues cross
    for (const hr of hRoads) {
      const hcy = hr.y + hr.h * 0.5;
      for (const vr of vRoads) {
        const vcx = vr.x + vr.w * 0.5;
        if (
          vcx >= hr.x - 16 &&
          vcx <= hr.x + hr.w + 16 &&
          hcy >= vr.y - 16 &&
          hcy <= vr.y + vr.h + 16
        ) {
          const node = getOrCreateNode(vcx, hcy, true);
          hNodes.get(hr)!.push(node);
          vNodes.get(vr)!.push(node);
        }
      }
    }

    // 2. Add endpoint nodes if a road extends meaningfully beyond its outermost intersections
    for (const hr of hRoads) {
      const list = hNodes.get(hr)!;
      list.sort((a, b) => a.x - b.x);
      const hcy = hr.y + hr.h * 0.5;
      if (list.length === 0 || list[0].x - hr.x > 160) {
        list.unshift(getOrCreateNode(hr.x + 48, hcy, false));
      }
      if (list.length === 0 || hr.x + hr.w - list[list.length - 1].x > 160) {
        list.push(getOrCreateNode(hr.x + hr.w - 48, hcy, false));
      }
    }

    for (const vr of vRoads) {
      const list = vNodes.get(vr)!;
      list.sort((a, b) => a.y - b.y);
      const vcx = vr.x + vr.w * 0.5;
      if (list.length === 0 || list[0].y - vr.y > 160) {
        list.unshift(getOrCreateNode(vcx, vr.y + 48, false));
      }
      if (list.length === 0 || vr.y + vr.h - list[list.length - 1].y > 160) {
        list.push(getOrCreateNode(vcx, vr.y + vr.h - 48, false));
      }
    }

    const addEdge = (
      from: TrafficNode,
      to: TrafficNode,
      dir: 0 | 1 | 2 | 3,
      orientation: 'h' | 'v',
      roadName: string,
      roadWidth: number
    ) => {
      // Left-hand traffic lane offset (1987 India), scaled proportionally for broadened multi-lane avenues
      const laneOffset = Math.max(LANE_OFFSET, Math.min(44, Math.round(roadWidth * 0.235)));
      let ox = 0;
      let oy = 0;
      if (dir === 0) oy = -laneOffset; // East -> North lane
      else if (dir === 2) oy = laneOffset; // West -> South lane
      else if (dir === 1) ox = laneOffset; // South -> East lane
      else if (dir === 3) ox = -laneOffset; // North -> West lane

      const startX = from.x + ox;
      const startY = from.y + oy;
      const endX = to.x + ox;
      const endY = to.y + oy;
      const length = Math.hypot(endX - startX, endY - startY);
      if (length < 40) return;

      const id = this.edges.length;
      const edge: TrafficLaneEdge = {
        id,
        fromNodeId: from.id,
        toNodeId: to.id,
        dir,
        orientation,
        startX,
        startY,
        endX,
        endY,
        length,
        laneOffset,
        roadName,
      };
      this.edges.push(edge);
      this.edgeMap.set(id, edge);
      from.outgoingEdgeIds.push(id);
    };

    // 3. Connect consecutive nodes along each horizontal avenue (East & West lanes)
    for (const hr of hRoads) {
      const list = hNodes.get(hr)!;
      for (let i = 0; i < list.length - 1; i++) {
        const a = list[i];
        const b = list[i + 1];
        if (a.id === b.id) continue;
        addEdge(a, b, 0, 'h', hr.name, hr.h);
        addEdge(b, a, 2, 'h', hr.name, hr.h);
      }
    }

    // 4. Connect consecutive nodes along each vertical avenue (South & North lanes)
    for (const vr of vRoads) {
      const list = vNodes.get(vr)!;
      for (let i = 0; i < list.length - 1; i++) {
        const a = list[i];
        const b = list[i + 1];
        if (a.id === b.id) continue;
        addEdge(a, b, 1, 'v', vr.name, vr.w);
        addEdge(b, a, 3, 'v', vr.name, vr.w);
      }
    }
  }

  public getEdge(id: number | undefined): TrafficLaneEdge | undefined {
    return id !== undefined ? this.edgeMap.get(id) : undefined;
  }

  public getNode(id: number): TrafficNode | undefined {
    return this.nodeMap.get(id);
  }

  /**
   * Returns all intersection nodes with at least `minDegree` outgoing lane edges.
   * Useful for placing zebra crosswalks, traffic signals, and macro traffic police.
   */
  public getIntersectionNodes(minDegree = 3): TrafficNode[] {
    const out: TrafficNode[] = [];
    for (let i = 0; i < this.nodes.length; i++) {
      const node = this.nodes[i];
      if (node.outgoingEdgeIds.length >= minDegree) {
        out.push(node);
      }
    }
    return out;
  }

  public getPositionOnEdge(edge: TrafficLaneEdge, progress: number): { x: number; y: number } {
    const t = Math.max(0, Math.min(1, progress));
    return {
      x: edge.startX + (edge.endX - edge.startX) * t,
      y: edge.startY + (edge.endY - edge.startY) * t,
    };
  }

  /**
   * Returns true if the traffic signal at the destination node of `edge` permits
   * vehicles along `edge.orientation` to enter the intersection.
   */
  public isGreenFor(edge: TrafficLaneEdge, worldTime: number): boolean {
    const node = this.nodeMap.get(edge.toNodeId);
    if (!node || !node.isIntersection) return true;
    const t = (worldTime + node.signalOffset) % SIGNAL_CYCLE;
    if (edge.orientation === 'h') {
      return t < 6.5;
    }
    return t >= 8.0 && t < 14.5;
  }

  /**
   * Picks the next lane edge leaving `edge.toNodeId`, strongly preferring straight-ahead,
   * then left/right turns, and only U-turning at dead ends.
   */
  public chooseNextEdge(edge: TrafficLaneEdge, rng: SeededRng): TrafficLaneEdge | null {
    const node = this.nodeMap.get(edge.toNodeId);
    if (!node || node.outgoingEdgeIds.length === 0) return null;

    const oppositeDir = (edge.dir + 2) % 4;
    const candidates: TrafficLaneEdge[] = [];
    let straight: TrafficLaneEdge | null = null;
    let uturn: TrafficLaneEdge | null = null;

    for (const eid of node.outgoingEdgeIds) {
      const next = this.edgeMap.get(eid);
      if (!next) continue;
      if (next.dir === edge.dir) {
        straight = next;
      } else if (next.dir === oppositeDir) {
        uturn = next;
      } else {
        candidates.push(next);
      }
    }

    if (straight && (candidates.length === 0 || rng.chance(0.62))) {
      return straight;
    }
    if (candidates.length > 0) {
      return rng.pick(candidates);
    }
    return straight ?? uturn;
  }

  /**
   * Finds a lane edge whose midpoint or projection sits inside [minDist, maxDist] of (cx, cy).
   */
  public pickEdgeNearRing(
    cx: number,
    cy: number,
    minDist: number,
    maxDist: number,
    rng: SeededRng
  ): { edge: TrafficLaneEdge; progress: number; x: number; y: number; angle: number } | null {
    const matches: Array<{ edge: TrafficLaneEdge; progress: number; x: number; y: number }> = [];
    for (const edge of this.edges) {
      // Project (cx, cy) onto segment [start, end]
      const vx = edge.endX - edge.startX;
      const vy = edge.endY - edge.startY;
      const lenSq = vx * vx + vy * vy || 1;
      const rawT = ((cx - edge.startX) * vx + (cy - edge.startY) * vy) / lenSq;

      // Try 2 candidate progress samples along the edge
      const samples = [Math.max(0.15, Math.min(0.85, rawT)), 0.5];
      for (const t of samples) {
        const px = edge.startX + vx * t;
        const py = edge.startY + vy * t;
        const d = Math.hypot(px - cx, py - cy);
        if (d >= minDist && d <= maxDist) {
          matches.push({ edge, progress: t, x: px, y: py });
          break;
        }
      }
    }

    if (matches.length === 0) return null;
    const picked = rng.pick(matches);
    const angle = Math.atan2(
      picked.edge.endY - picked.edge.startY,
      picked.edge.endX - picked.edge.startX
    );
    return { ...picked, angle };
  }

  /**
   * Finds the nearest lane edge ahead of (x, y) along a movement direction (vx, vy),
   * useful for deploying police roadblocks in front of a fleeing player.
   */
  public findRoadblockSiteAhead(
    x: number,
    y: number,
    vx: number,
    vy: number,
    aheadDist = 560
  ): { x: number; y: number; roadAngle: number; crossAngle: number } | null {
    const spd = Math.hypot(vx, vy);
    const dirX = spd > 20 ? vx / spd : 1;
    const dirY = spd > 20 ? vy / spd : 0;
    const targetX = x + dirX * aheadDist;
    const targetY = y + dirY * aheadDist;

    let bestEdge: TrafficLaneEdge | null = null;
    let bestPt = { x: targetX, y: targetY };
    let bestDist = 420;

    for (const edge of this.edges) {
      const ex = edge.endX - edge.startX;
      const ey = edge.endY - edge.startY;
      const lenSq = ex * ex + ey * ey || 1;
      const t = Math.max(0.25, Math.min(0.75, ((targetX - edge.startX) * ex + (targetY - edge.startY) * ey) / lenSq));
      const px = edge.startX + ex * t;
      const py = edge.startY + ey * t;
      const d = Math.hypot(px - targetX, py - targetY);
      const distToPlayer = Math.hypot(px - x, py - y);
      if (d < bestDist && distToPlayer > 320 && distToPlayer < 900) {
        bestDist = d;
        bestEdge = edge;
        bestPt = { x: px, y: py };
      }
    }

    if (!bestEdge) return null;
    // Shift back from lane centerline to avenue centerline using actual per-edge laneOffset
    const ex = bestEdge.endX - bestEdge.startX;
    const ey = bestEdge.endY - bestEdge.startY;
    const len = Math.hypot(ex, ey) || 1;
    const edgeOff = bestEdge.laneOffset ?? LANE_OFFSET;
    // Left-hand offset normal matches addEdge / addOsmEdge: (+ey/len, -ex/len)
    const cx = bestPt.x - (ey / len) * edgeOff;
    const cy = bestPt.y + (ex / len) * edgeOff;

    const roadAngle = bestEdge.orientation === 'h' ? 0 : Math.PI / 2;
    const crossAngle = roadAngle + Math.PI / 2;
    return { x: cx, y: cy, roadAngle, crossAngle };
  }
}
