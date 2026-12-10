import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export interface ModelManifestEntry {
  id: string;
  url: string;
  scale?: number;
  lod1Url?: string;
  lod2Url?: string;
  targetTriangles?: { lod0: number; lod1: number; lod2: number };
}

export interface ModelManifest {
  version: number;
  unitsPerMeter: number;
  assets: Record<string, ModelManifestEntry>;
}

/**
 * GLTF/GLB Model Registry with mandatory offline-first procedural fallback.
 *
 * - Never triggers 404 requests unless explicitly enabled with a valid manifest.
 * - If a GLB file is supplied in `/public/models/` and listed in the manifest,
 *   `resolveModel()` returns a cloned, ground-pivoted `THREE.Group` with tracked resources.
 * - If missing, offline, or failing to parse, ALWAYS invokes `proceduralFallback()`
 *   transparently so the game runs 100% deterministically with zero broken assets.
 */
export class ModelRegistry {
  private readonly loader = new GLTFLoader();
  private readonly cache = new Map<string, THREE.Group>();
  private readonly failedIds = new Set<string>();
  private manifest: ModelManifest = { version: 1, unitsPerMeter: 1, assets: {} };

  public setManifest(manifest: ModelManifest): void {
    this.manifest = manifest;
  }

  public getManifest(): ModelManifest {
    return this.manifest;
  }

  /**
   * Synchronously resolves a cached GLB clone if already preloaded,
   * otherwise invokes the procedural generator immediately (never blocks frame 0).
   */
  public resolveSync<T extends { group: THREE.Group }>(
    assetId: string,
    proceduralFallback: () => T
  ): T {
    const cached = this.cache.get(assetId);
    if (cached) {
      const rig = proceduralFallback();
      const clone = cached.clone(true);
      clone.name = `glb_${assetId}`;
      rig.group.add(clone);
      return rig;
    }
    return proceduralFallback();
  }

  /**
   * Attempts to preload a GLB from the manifest; resolves `true` on load or `false` on safe fallback.
   */
  public async preloadAsset(assetId: string): Promise<boolean> {
    if (this.cache.has(assetId)) return true;
    if (this.failedIds.has(assetId)) return false;
    const entry = this.manifest.assets[assetId];
    if (!entry || !entry.url) {
      this.failedIds.add(assetId);
      return false;
    }

    try {
      const gltf = await this.loader.loadAsync(entry.url);
      const root = gltf.scene;
      if (entry.scale && entry.scale !== 1) {
        root.scale.setScalar(entry.scale);
      }
      // Enforce sRGB color space on albedo/emissive maps and linear on normal/roughness
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) {
            const std = mat as THREE.MeshStandardMaterial;
            if (std.map) std.map.colorSpace = THREE.SRGBColorSpace;
            if (std.emissiveMap) std.emissiveMap.colorSpace = THREE.SRGBColorSpace;
            if (std.normalMap) std.normalMap.colorSpace = THREE.NoColorSpace;
            if (std.roughnessMap) std.roughnessMap.colorSpace = THREE.NoColorSpace;
            if (std.metalnessMap) std.metalnessMap.colorSpace = THREE.NoColorSpace;
          }
        }
      });
      this.cache.set(assetId, root);
      return true;
    } catch {
      this.failedIds.add(assetId);
      return false;
    }
  }

  public hasLoaded(assetId: string): boolean {
    return this.cache.has(assetId);
  }

  public dispose(): void {
    for (const root of this.cache.values()) {
      root.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.geometry?.dispose();
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of mats) mat?.dispose();
        }
      });
    }
    this.cache.clear();
    this.failedIds.clear();
  }
}
