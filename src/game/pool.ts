/**
 * Generic object pool used to recycle high-churn simulation entities
 * (ambient traffic vehicles and pedestrians) and keep GC pressure flat.
 */
export class EntityPool<T> {
  private readonly freeList: T[] = [];
  private _allocatedCount = 0;
  private _reusedCount = 0;

  constructor(
    private readonly factory: () => T,
    private readonly maxCapacity = 128
  ) {}

  public acquire(): T {
    const recycled = this.freeList.pop();
    if (recycled !== undefined) {
      this._reusedCount++;
      return recycled;
    }
    this._allocatedCount++;
    return this.factory();
  }

  public release(item: T): void {
    if (this.freeList.length < this.maxCapacity) {
      this.freeList.push(item);
    }
  }

  public clear(): void {
    this.freeList.length = 0;
  }

  public get size(): number {
    return this.freeList.length;
  }

  public get allocatedCount(): number {
    return this._allocatedCount;
  }

  public get reusedCount(): number {
    return this._reusedCount;
  }
}
