import * as THREE from 'three';

/**
 * textureBudget.ts — Stage 3 Texture Atlas, KTX2/Basis Loader Hook & Mip-Streaming Budget Manager
 *
 * Provides:
 *  1. Deterministic GPU VRAM accounting (`estimateTextureBytes`) for procedural & KTX2 textures.
 *  2. Quality-tier memory budgets (`32 MB` Low/SoftGL .. `256 MB` Ultra) with LRU eviction for
 *     streamed textures when over budget.
 *  3. Distance-based mip streaming priority calculation (`computeMipStreamTier`).
 *  4. Lazy KTX2 / Basis Universal loader hook (`tryLoadKtx2Texture`) that ONLY fetches when an
 *     entry is explicitly flagged `available: true` in `/models/textures.json` (offline-safe:
 *     always falls back cleanly to built-in procedural Canvas/Data textures with zero 404s).
 */

export type TextureFormatKind = 'rgba8' | 'rgb8' | 'ktx2_etc1s' | 'ktx2_uastc';
export type MipStreamTier = 'full' | 'half' | 'quarter';

export interface TrackedTextureRecord {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly format: TextureFormatKind;
  readonly mipmapped: boolean;
  readonly bytes: number;
  readonly pinned: boolean;
  readonly source: 'procedural' | 'ktx2';
  lastUsedFrame: number;
  texture: THREE.Texture | null;
}

export interface TextureBudgetStats {
  readonly budgetBytes: number;
  readonly usedBytes: number;
  readonly budgetMb: number;
  readonly usedMb: number;
  readonly utilizationPct: number;
  readonly trackedCount: number;
  readonly ktx2LoadedCount: number;
  readonly evictedCount: number;
}

export interface Ktx2TextureManifestEntry {
  readonly id: string;
  readonly url: string;
  readonly width: number;
  readonly height: number;
  readonly format: 'ktx2_etc1s' | 'ktx2_uastc';
  readonly colorSpace: 'srgb' | 'linear';
  readonly available: boolean;
}

const BYTES_PER_PIXEL: Record<TextureFormatKind, number> = {
  rgba8: 4.0,
  rgb8: 3.0,
  ktx2_uastc: 1.0, // BC7 / ASTC 4x4 = 8 bpp
  ktx2_etc1s: 0.5, // ETC1S / BC1 = 4 bpp
};

/**
 * Estimates GPU texture memory in bytes, including ~1.333x full mipmap pyramid overhead.
 */
export function estimateTextureBytes(
  width: number,
  height: number,
  format: TextureFormatKind = 'rgba8',
  mipmapped = true
): number {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const base = w * h * BYTES_PER_PIXEL[format];
  return Math.ceil(mipmapped ? base * (4 / 3) : base);
}

/**
 * Computes recommended mip streaming tier based on distance from camera (world units)
 * and current budget utilization (0..1+).
 */
export function computeMipStreamTier(
  distanceWu: number,
  utilizationRatio: number
): MipStreamTier {
  const pressure = utilizationRatio > 0.85 ? 0.65 : utilizationRatio > 0.7 ? 0.82 : 1.0;
  const fullLimit = 720 * pressure;
  const halfLimit = 1600 * pressure;
  if (distanceWu <= fullLimit) return 'full';
  if (distanceWu <= halfLimit) return 'half';
  return 'quarter';
}

/**
 * Manages procedural + optional KTX2/Basis GPU texture memory budgets with LRU eviction.
 */
export class TextureBudgetManager {
  private readonly records = new Map<string, TrackedTextureRecord>();
  private budgetBytes: number;
  private usedBytes = 0;
  private evictedCount = 0;
  private frameCounter = 0;
  private ktx2LoaderPromise: Promise<unknown | null> | null = null;
  private readonly transcoderPath: string;

  constructor(budgetMb = 128, transcoderPath = '/basis/') {
    this.budgetBytes = Math.max(8, budgetMb) * 1024 * 1024;
    this.transcoderPath = transcoderPath;
  }

  public setBudgetMb(budgetMb: number): number {
    this.budgetBytes = Math.max(8, budgetMb) * 1024 * 1024;
    return this.enforceBudget();
  }

  public advanceFrame(): void {
    this.frameCounter++;
  }

  public registerTexture(params: {
    id: string;
    texture: THREE.Texture | null;
    width: number;
    height: number;
    format?: TextureFormatKind;
    mipmapped?: boolean;
    pinned?: boolean;
    source?: 'procedural' | 'ktx2';
  }): TrackedTextureRecord {
    const existing = this.records.get(params.id);
    if (existing) {
      this.usedBytes -= existing.bytes;
    }

    const format = params.format ?? 'rgba8';
    const mipmapped = params.mipmapped ?? true;
    const bytes = estimateTextureBytes(params.width, params.height, format, mipmapped);
    const rec: TrackedTextureRecord = {
      id: params.id,
      width: params.width,
      height: params.height,
      format,
      mipmapped,
      bytes,
      pinned: params.pinned ?? true,
      source: params.source ?? 'procedural',
      lastUsedFrame: this.frameCounter,
      texture: params.texture,
    };

    this.records.set(params.id, rec);
    this.usedBytes += bytes;
    this.enforceBudget();
    return rec;
  }

  public touch(id: string): void {
    const rec = this.records.get(id);
    if (rec) rec.lastUsedFrame = this.frameCounter;
  }

  public unregisterTexture(id: string, disposeTexture = false): boolean {
    const rec = this.records.get(id);
    if (!rec) return false;
    this.usedBytes = Math.max(0, this.usedBytes - rec.bytes);
    if (disposeTexture && rec.texture) {
      rec.texture.dispose();
    }
    this.records.delete(id);
    return true;
  }

  /**
   * Evicts least-recently-used unpinned (streamed) textures until within budget.
   * Pinned core procedural textures are never evicted.
   */
  public enforceBudget(): number {
    if (this.usedBytes <= this.budgetBytes) return 0;

    const candidates: TrackedTextureRecord[] = [];
    for (const rec of this.records.values()) {
      if (!rec.pinned) candidates.push(rec);
    }
    candidates.sort((a, b) => a.lastUsedFrame - b.lastUsedFrame);

    let removed = 0;
    for (let i = 0; i < candidates.length && this.usedBytes > this.budgetBytes; i++) {
      const victim = candidates[i];
      if (this.unregisterTexture(victim.id, true)) {
        removed++;
        this.evictedCount++;
      }
    }
    return removed;
  }

  /**
   * Optional KTX2 / Basis Universal loader hook.
   * Never issues a network fetch unless `entry.available === true`; returns `fallback` offline.
   */
  public async tryLoadKtx2Texture(
    entry: Ktx2TextureManifestEntry,
    renderer: THREE.WebGLRenderer,
    fallback: THREE.Texture
  ): Promise<THREE.Texture> {
    if (!entry.available) {
      return fallback;
    }

    try {
      if (!this.ktx2LoaderPromise) {
        this.ktx2LoaderPromise = import('three/addons/loaders/KTX2Loader.js')
          .then(({ KTX2Loader }) => {
            const loader = new KTX2Loader();
            loader.setTranscoderPath(this.transcoderPath);
            loader.detectSupport(renderer);
            return loader;
          })
          .catch(() => null);
      }

      const loader = (await this.ktx2LoaderPromise) as {
        loadAsync: (url: string) => Promise<THREE.CompressedTexture>;
      } | null;
      if (!loader) return fallback;

      const compressed = await loader.loadAsync(entry.url);
      compressed.colorSpace =
        entry.colorSpace === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      compressed.wrapS = THREE.RepeatWrapping;
      compressed.wrapT = THREE.RepeatWrapping;
      compressed.needsUpdate = true;

      this.registerTexture({
        id: entry.id,
        texture: compressed,
        width: entry.width,
        height: entry.height,
        format: entry.format,
        mipmapped: true,
        pinned: false,
        source: 'ktx2',
      });
      return compressed;
    } catch {
      return fallback;
    }
  }

  public getStats(): TextureBudgetStats {
    let ktx2LoadedCount = 0;
    for (const rec of this.records.values()) {
      if (rec.source === 'ktx2') ktx2LoadedCount++;
    }
    const usedMb = Math.round((this.usedBytes / (1024 * 1024)) * 10) / 10;
    const budgetMb = Math.round((this.budgetBytes / (1024 * 1024)) * 10) / 10;
    const utilizationPct =
      this.budgetBytes > 0 ? Math.round((this.usedBytes / this.budgetBytes) * 100) : 0;

    return {
      budgetBytes: this.budgetBytes,
      usedBytes: this.usedBytes,
      budgetMb,
      usedMb,
      utilizationPct,
      trackedCount: this.records.size,
      ktx2LoadedCount,
      evictedCount: this.evictedCount,
    };
  }

  public formatTelemetryLabel(): string {
    const s = this.getStats();
    return `${s.usedMb.toFixed(1)}/${s.budgetMb.toFixed(0)}MB (${s.trackedCount} tex${s.ktx2LoadedCount > 0 ? ` · ${s.ktx2LoadedCount} KTX2` : ''})`;
  }

  public dispose(): void {
    for (const rec of this.records.values()) {
      if (!rec.pinned && rec.texture) {
        rec.texture.dispose();
      }
    }
    this.records.clear();
    this.usedBytes = 0;
  }
}
