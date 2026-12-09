/**
 * Deterministic seeded PRNG (Mulberry32) for gameplay simulation.
 * Guarantees reproducible AI, spawning, spread, weather, and loot rolls.
 */
export class SeededRng {
  private initialSeed: number;
  private state: number;

  constructor(seed: number = 19870815) {
    this.initialSeed = seed >>> 0;
    this.state = this.initialSeed;
  }

  public getSeed(): number {
    return this.initialSeed;
  }

  public getState(): number {
    return this.state;
  }

  public setSeed(seed: number): void {
    this.initialSeed = seed >>> 0;
    this.state = this.initialSeed;
  }

  public reset(): void {
    this.state = this.initialSeed;
  }

  /** Returns a deterministic float in [0, 1). */
  public next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a float in [min, max). */
  public range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Returns an integer in [min, max] inclusive. */
  public int(min: number, max: number): number {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    return Math.floor(this.next() * (hi - lo + 1)) + lo;
  }

  /** Returns true with probability p in [0, 1]. */
  public chance(p: number): boolean {
    return this.next() < p;
  }

  /** Picks a deterministic element from a non-empty array. */
  public pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('SeededRng.pick called with an empty array');
    }
    return items[Math.floor(this.next() * items.length)];
  }
}
