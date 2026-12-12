export interface AabbItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Uniform spatial hash grid for O(1) broad-phase collision queries against static buildings/AABBs.
 */
export class SpatialHashGrid<T extends AabbItem> {
  private readonly cellSize: number;
  private readonly cells = new Map<string, T[]>();
  private readonly allItems: T[] = [];

  constructor(cellSize = 256) {
    if (cellSize <= 0) {
      throw new Error('SpatialHashGrid cellSize must be > 0');
    }
    this.cellSize = cellSize;
  }

  public getCellSize(): number {
    return this.cellSize;
  }

  public get size(): number {
    return this.allItems.length;
  }

  public getAll(): readonly T[] {
    return this.allItems;
  }

  public clear(): void {
    this.cells.clear();
    this.allItems.length = 0;
  }

  public insert(item: T): void {
    this.allItems.push(item);
    const minCx = this.toCell(item.x);
    const maxCx = this.toCell(item.x + item.w);
    const minCy = this.toCell(item.y);
    const maxCy = this.toCell(item.y + item.h);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = `${cx},${cy}`;
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(item);
      }
    }
  }

  public insertAll(items: readonly T[]): void {
    for (const item of items) {
      this.insert(item);
    }
  }

  /** Returns deduplicated items whose cells overlap the query rectangle. */
  public queryRect(x: number, y: number, w: number, h: number): T[] {
    const minCx = this.toCell(x);
    const maxCx = this.toCell(x + w);
    const minCy = this.toCell(y);
    const maxCy = this.toCell(y + h);

    const seen = new Set<string>();
    const result: T[] = [];

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(`${cx},${cy}`);
        if (!bucket) continue;
        for (const item of bucket) {
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          if (
            x + w > item.x &&
            x < item.x + item.w &&
            y + h > item.y &&
            y < item.y + item.h
          ) {
            result.push(item);
          }
        }
      }
    }
    return result;
  }

  /** Returns deduplicated items whose AABB overlaps a circle (expanded AABB test). */
  public queryCircle(cx: number, cy: number, r: number): T[] {
    return this.queryRect(cx - r, cy - r, r * 2, r * 2);
  }

  /** Fast circle-vs-AABB broad-phase + exact AABB intersection check (zero allocations in common miss case). */
  public collidesCircle(x: number, y: number, r: number): boolean {
    const minCx = this.toCell(x - r);
    const maxCx = this.toCell(x + r);
    const minCy = this.toCell(y - r);
    const maxCy = this.toCell(y + r);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(`${cx},${cy}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const b = bucket[i];
          if (x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + b.h) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private toCell(coord: number): number {
    return Math.floor(coord / this.cellSize);
  }
}
