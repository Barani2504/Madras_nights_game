import { SpatialHashGrid } from '../spatialGrid';
import { BuildingRect } from '../types';
import type { RoadSegment } from '../world/roadTypes';
import { isInCooumRiverWater, isOnBridgeOrFlyover } from '../world/terrainHeight';

export interface NavPoint {
  x: number;
  y: number;
}

export interface NavGridConfig {
  worldWidth: number;
  worldHeight: number;
  seaStartY: number;
  bayEastX: number;
  cellSize?: number;
  roads: readonly RoadSegment[];
  buildingGrid: SpatialHashGrid<BuildingRect>;
  lighthousePier?: RoadSegment | null;
}

// Cell traversal cost codes
export const NAV_BLOCKED = 0;
export const NAV_SIDEWALK = 1;
export const NAV_ROAD = 4;

/**
 * Grid-based sidewalk-preferring navigation mesh with zero-allocation A*.
 * Sidewalks/open ground cost 1, asphalt roads cost 4 (pedestrians only cross when needed),
 * and buildings/water (sea & Cooum River except on bridges) are blocked (0).
 */
export class NavGrid {
  public readonly cellSize: number;
  public readonly cols: number;
  public readonly rows: number;
  private readonly costs: Uint8Array;

  // Scratch buffers reused across every A* query (generation-stamped to avoid clears)
  private readonly gScore: Float32Array;
  private readonly fScore: Float32Array;
  private readonly cameFrom: Int32Array;
  private readonly visitedStamp: Uint32Array;
  private readonly closedStamp: Uint32Array;
  private stamp = 1;

  // Binary min-heap for open set
  private readonly heapNodes: Int32Array;
  private readonly heapF: Float32Array;

  constructor(private readonly cfg: NavGridConfig) {
    this.cellSize = cfg.cellSize ?? 64;
    this.cols = Math.ceil(cfg.worldWidth / this.cellSize);
    this.rows = Math.ceil(cfg.worldHeight / this.cellSize);
    const total = this.cols * this.rows;

    this.costs = new Uint8Array(total);
    this.gScore = new Float32Array(total);
    this.fScore = new Float32Array(total);
    this.cameFrom = new Int32Array(total);
    this.visitedStamp = new Uint32Array(total);
    this.closedStamp = new Uint32Array(total);
    this.heapNodes = new Int32Array(total);
    this.heapF = new Float32Array(total);

    this.bake();
  }

  private bake(): void {
    const {
      worldWidth,
      worldHeight,
      seaStartY,
      bayEastX,
      roads,
      buildingGrid,
      lighthousePier,
    } = this.cfg;
    const cs = this.cellSize;
    const half = cs * 0.5;
    const queryPad = 14;
    const cols = this.cols;
    const rows = this.rows;
    const costs = this.costs;

    // Pass 1: Land, coastal boundary, and Cooum River water classification (bridges stay walkable!)
    for (let r = 0; r < rows; r++) {
      const cy = r * cs + half;
      const rowOff = r * cols;
      if (cy < 60 || cy > worldHeight - 60 || cy > seaStartY - 8) {
        costs.fill(NAV_BLOCKED, rowOff, rowOff + cols);
        continue;
      }
      for (let c = 0; c < cols; c++) {
        const cx = c * cs + half;
        if (cx < 60 || cx > worldWidth - 60 || cx > bayEastX - 8) {
          costs[rowOff + c] = NAV_BLOCKED;
        } else if (isInCooumRiverWater(cx, cy, 4) && !isOnBridgeOrFlyover(cx, cy, 6)) {
          costs[rowOff + c] = NAV_BLOCKED;
        } else {
          costs[rowOff + c] = NAV_SIDEWALK;
        }
      }
    }

    // Pass 2: Lighthouse pier overrides sea check
    if (lighthousePier != null) {
      const cMin = Math.max(0, Math.floor((lighthousePier.x - 4 - half) / cs));
      const cMax = Math.min(cols - 1, Math.ceil((lighthousePier.x + lighthousePier.w + 4 - half) / cs));
      const rMin = Math.max(0, Math.floor((lighthousePier.y - 4 - half) / cs));
      const rMax = Math.min(rows - 1, Math.ceil((lighthousePier.y + lighthousePier.h + 4 - half) / cs));
      for (let r = rMin; r <= rMax; r++) {
        const cy = r * cs + half;
        if (cy < 60 || cy > worldHeight - 60) continue;
        if (cy < lighthousePier.y - 4 || cy > lighthousePier.y + lighthousePier.h + 4) continue;
        const rowOff = r * cols;
        for (let c = cMin; c <= cMax; c++) {
          const cx = c * cs + half;
          if (cx < 60 || cx > worldWidth - 60) continue;
          if (cx >= lighthousePier.x - 4 && cx <= lighthousePier.x + lighthousePier.w + 4) {
            costs[rowOff + c] = NAV_SIDEWALK;
          }
        }
      }
    }

    // Pass 3: Rasterize asphalt road carriageways (cost 4, leaving 12 wu sidewalk margin)
    const roadMargin = 12;
    for (let i = 0; i < roads.length; i++) {
      const rd = roads[i];
      if (rd === lighthousePier) continue;
      const x0 = rd.x + roadMargin;
      const x1 = rd.x + rd.w - roadMargin;
      const y0 = rd.y + roadMargin;
      const y1 = rd.y + rd.h - roadMargin;
      if (x1 < x0 || y1 < y0) continue;
      const cMin = Math.max(0, Math.floor((x0 - half) / cs));
      const cMax = Math.min(cols - 1, Math.ceil((x1 - half) / cs));
      const rMin = Math.max(0, Math.floor((y0 - half) / cs));
      const rMax = Math.min(rows - 1, Math.ceil((y1 - half) / cs));
      for (let r = rMin; r <= rMax; r++) {
        const cy = r * cs + half;
        if (cy < y0 || cy > y1) continue;
        const rowOff = r * cols;
        for (let c = cMin; c <= cMax; c++) {
          const cx = c * cs + half;
          if (cx >= x0 && cx <= x1 && costs[rowOff + c] !== NAV_BLOCKED) {
            costs[rowOff + c] = NAV_ROAD;
          }
        }
      }
    }

    // Pass 4: Rasterize static building footprints (cost 0, padded by queryPad)
    const buildings = buildingGrid.getAll();
    for (let i = 0; i < buildings.length; i++) {
      const b = buildings[i];
      const bx0 = b.x - queryPad;
      const bx1 = b.x + b.w + queryPad;
      const by0 = b.y - queryPad;
      const by1 = b.y + b.h + queryPad;
      const cMin = Math.max(0, Math.floor((bx0 - half) / cs));
      const cMax = Math.min(cols - 1, Math.ceil((bx1 - half) / cs));
      const rMin = Math.max(0, Math.floor((by0 - half) / cs));
      const rMax = Math.min(rows - 1, Math.ceil((by1 - half) / cs));
      for (let r = rMin; r <= rMax; r++) {
        const cy = r * cs + half;
        if (!(cy + queryPad > b.y && cy - queryPad < b.y + b.h)) continue;
        const rowOff = r * cols;
        for (let c = cMin; c <= cMax; c++) {
          const cx = c * cs + half;
          if (cx + queryPad > b.x && cx - queryPad < b.x + b.w) {
            costs[rowOff + c] = NAV_BLOCKED;
          }
        }
      }
    }
  }

  public worldToCell(x: number, y: number): { col: number; row: number } {
    return {
      col: Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cellSize))),
      row: Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cellSize))),
    };
  }

  public cellToWorld(col: number, row: number): NavPoint {
    return {
      x: (col + 0.5) * this.cellSize,
      y: (row + 0.5) * this.cellSize,
    };
  }

  public getCellCost(col: number, row: number): number {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return NAV_BLOCKED;
    return this.costs[row * this.cols + col];
  }

  public isWalkableWorld(x: number, y: number): boolean {
    const { col, row } = this.worldToCell(x, y);
    return this.getCellCost(col, row) !== NAV_BLOCKED;
  }

  public findNearestWalkableCell(
    col: number,
    row: number,
    preferSidewalk = false
  ): { col: number; row: number } | null {
    const startCost = this.getCellCost(col, row);
    if (startCost !== NAV_BLOCKED && (!preferSidewalk || startCost === NAV_SIDEWALK)) {
      return { col, row };
    }
    let fallback: { col: number; row: number } | null =
      startCost !== NAV_BLOCKED ? { col, row } : null;

    for (let rad = 1; rad <= 5; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          const nc = col + dc;
          const nr = row + dr;
          const cost = this.getCellCost(nc, nr);
          if (cost === NAV_BLOCKED) continue;
          if (!preferSidewalk || cost === NAV_SIDEWALK) {
            return { col: nc, row: nr };
          }
          if (!fallback) fallback = { col: nc, row: nr };
        }
      }
    }
    return fallback;
  }

  /**
   * Computes a waypoint path from (sx, sy) to (gx, gy).
   * When `preferSidewalk` is true (civilians), asphalt road cells cost 4x sidewalk cells.
   * When false (combat/police), road and sidewalk cost equally for direct pursuit.
   */
  public findPath(
    sx: number,
    sy: number,
    gx: number,
    gy: number,
    options?: { preferSidewalk?: boolean; maxExpanded?: number }
  ): NavPoint[] {
    const preferSidewalk = options?.preferSidewalk ?? true;
    const maxExpanded = options?.maxExpanded ?? 450;

    const rawStart = this.worldToCell(sx, sy);
    const rawGoal = this.worldToCell(gx, gy);
    const start = this.findNearestWalkableCell(rawStart.col, rawStart.row, false);
    const goal = this.findNearestWalkableCell(rawGoal.col, rawGoal.row, false);
    if (!start || !goal) return [];
    if (start.col === goal.col && start.row === goal.row) {
      return [{ x: gx, y: gy }];
    }

    // Advance generation stamp
    this.stamp++;
    if (this.stamp >= 0xfffffffe) {
      this.visitedStamp.fill(0);
      this.closedStamp.fill(0);
      this.stamp = 1;
    }
    const stamp = this.stamp;

    const startIdx = start.row * this.cols + start.col;
    const goalIdx = goal.row * this.cols + goal.col;

    this.visitedStamp[startIdx] = stamp;
    this.gScore[startIdx] = 0;
    this.cameFrom[startIdx] = -1;
    const startH = this.heuristic(start.col, start.row, goal.col, goal.row);
    this.fScore[startIdx] = startH;

    let heapSize = 0;
    heapSize = this.heapPush(heapSize, startIdx, startH);

    // 8-connected directions (cardinal + diagonal)
    const dirs = [
      [1, 0, 1.0],
      [-1, 0, 1.0],
      [0, 1, 1.0],
      [0, -1, 1.0],
      [1, 1, 1.414],
      [1, -1, 1.414],
      [-1, 1, 1.414],
      [-1, -1, 1.414],
    ] as const;

    let expanded = 0;
    let bestNode = startIdx;
    let bestDistToGoal = startH;

    while (heapSize > 0 && expanded < maxExpanded) {
      const current = this.heapNodes[0];
      heapSize = this.heapPop(heapSize);

      if (this.closedStamp[current] === stamp) continue;
      this.closedStamp[current] = stamp;
      expanded++;

      if (current === goalIdx) {
        bestNode = goalIdx;
        break;
      }

      const curRow = Math.floor(current / this.cols);
      const curCol = current - curRow * this.cols;
      const curH = this.heuristic(curCol, curRow, goal.col, goal.row);
      if (curH < bestDistToGoal) {
        bestDistToGoal = curH;
        bestNode = current;
      }

      const curG = this.gScore[current];

      for (let d = 0; d < dirs.length; d++) {
        const dc = dirs[d][0];
        const dr = dirs[d][1];
        const stepLen = dirs[d][2];
        const nc = curCol + dc;
        const nr = curRow + dr;
        if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;

        const nIdx = nr * this.cols + nc;
        const rawCost = this.costs[nIdx];
        if (rawCost === NAV_BLOCKED || this.closedStamp[nIdx] === stamp) continue;

        // Prevent corner cutting across diagonal buildings
        if (dc !== 0 && dr !== 0) {
          if (
            this.costs[curRow * this.cols + nc] === NAV_BLOCKED ||
            this.costs[nr * this.cols + curCol] === NAV_BLOCKED
          ) {
            continue;
          }
        }

        const tileWeight = preferSidewalk ? rawCost : 1;
        const tentativeG = curG + stepLen * tileWeight;

        if (this.visitedStamp[nIdx] !== stamp || tentativeG < this.gScore[nIdx]) {
          this.visitedStamp[nIdx] = stamp;
          this.cameFrom[nIdx] = current;
          this.gScore[nIdx] = tentativeG;
          const f = tentativeG + this.heuristic(nc, nr, goal.col, goal.row);
          this.fScore[nIdx] = f;
          heapSize = this.heapPush(heapSize, nIdx, f);
        }
      }
    }

    // Reconstruct path from bestNode back to startIdx
    const reversed: NavPoint[] = [];
    let node = bestNode;
    let guard = 0;
    while (node !== -1 && node !== startIdx && guard < 256) {
      const r = Math.floor(node / this.cols);
      const c = node - r * this.cols;
      reversed.push(this.cellToWorld(c, r));
      node = this.cameFrom[node];
      guard++;
    }
    reversed.reverse();

    // Replace final cell center with exact goal if goal was reached
    if (bestNode === goalIdx && reversed.length > 0) {
      reversed[reversed.length - 1] = { x: gx, y: gy };
    }
    return reversed;
  }

  /**
   * Finds a nearby walkable cell adjacent to a blocked building cell whose wall
   * sits between the cover cell and the threat (used by tactical police/enemy AI).
   */
  public findCoverNear(x: number, y: number, threatX: number, threatY: number): NavPoint | null {
    const origin = this.worldToCell(x, y);
    const tdx = threatX - x;
    const tdy = threatY - y;
    const tLen = Math.hypot(tdx, tdy) || 1;
    const dirX = tdx / tLen;
    const dirY = tdy / tLen;

    let best: NavPoint | null = null;
    let bestScore = Infinity;

    for (let dr = -4; dr <= 4; dr++) {
      for (let dc = -4; dc <= 4; dc++) {
        const nc = origin.col + dc;
        const nr = origin.row + dr;
        if (this.getCellCost(nc, nr) === NAV_BLOCKED) continue;

        // Check if the cell one step toward the threat is blocked (building wall provides cover)
        const shieldCol = nc + Math.round(dirX);
        const shieldRow = nr + Math.round(dirY);
        if (this.getCellCost(shieldCol, shieldRow) !== NAV_BLOCKED) continue;

        const pt = this.cellToWorld(nc, nr);
        const distFromSelf = Math.hypot(pt.x - x, pt.y - y);
        const distFromThreat = Math.hypot(pt.x - threatX, pt.y - threatY);
        if (distFromThreat < 110 || distFromThreat > 440) continue;

        const score = distFromSelf + Math.abs(distFromThreat - 220) * 0.4;
        if (score < bestScore) {
          bestScore = score;
          best = pt;
        }
      }
    }
    return best;
  }

  private heuristic(c1: number, r1: number, c2: number, r2: number): number {
    const dc = Math.abs(c1 - c2);
    const dr = Math.abs(r1 - r2);
    // Octile distance
    return dc + dr + (1.414 - 2) * Math.min(dc, dr);
  }

  private heapPush(size: number, node: number, f: number): number {
    let i = size;
    this.heapNodes[i] = node;
    this.heapF[i] = f;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heapF[parent] <= this.heapF[i]) break;
      const tn = this.heapNodes[parent];
      const tf = this.heapF[parent];
      this.heapNodes[parent] = this.heapNodes[i];
      this.heapF[parent] = this.heapF[i];
      this.heapNodes[i] = tn;
      this.heapF[i] = tf;
      i = parent;
    }
    return size + 1;
  }

  private heapPop(size: number): number {
    const newSize = size - 1;
    if (newSize <= 0) return 0;
    this.heapNodes[0] = this.heapNodes[newSize];
    this.heapF[0] = this.heapF[newSize];
    let i = 0;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;
      if (left < newSize && this.heapF[left] < this.heapF[smallest]) smallest = left;
      if (right < newSize && this.heapF[right] < this.heapF[smallest]) smallest = right;
      if (smallest === i) break;
      const tn = this.heapNodes[i];
      const tf = this.heapF[i];
      this.heapNodes[i] = this.heapNodes[smallest];
      this.heapF[i] = this.heapF[smallest];
      this.heapNodes[smallest] = tn;
      this.heapF[smallest] = tf;
      i = smallest;
    }
    return newSize;
  }
}
