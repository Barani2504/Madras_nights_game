import * as THREE from 'three';
import { getGroundHeight } from '../world/terrainHeight';
import {
  DynamicDecalRingBuffer,
  generateStaticRoadDecals,
  RoadRectLike,
  StaticDecalKind,
} from './stage4Params';

/**
 * decalSystem.ts — Stage 4 Instanced Madras Street Wear & Dynamic Combat Scorch Decals
 *
 * Renders up to 516 world decals (420 static + 96 dynamic) in just 5 InstancedMesh draw calls
 * total, and 0 draw calls when disabled on Low / Software-GL.
 *
 * Elevation stack (zero Z-fighting):
 *   - Road asphalt plane: y = 0.92 (polygonOffsetFactor = -1)
 *   - Static road wear decals: y = 0.98 (polygonOffsetFactor = -3)
 *   - Dynamic scorch/impact decals: y = 1.02 (polygonOffsetFactor = -4)
 *   - Tire skids: y = 1.05
 */

const MAX_STATIC_CAP = 420;
const MAX_DYNAMIC_CAP = 96;

// Pre-allocated scratch helpers (zero per-frame GC)
const _decalDummy = new THREE.Object3D();
const _decalColor = new THREE.Color();

function makeDecalCanvas(size = 128): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function finalizeDecalTex(canvas: HTMLCanvasElement, maxAniso: number): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAniso);
  tex.needsUpdate = true;
  return tex;
}

function createOilSlickTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeDecalCanvas(128);
  const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 58);
  g.addColorStop(0, 'rgba(10, 12, 16, 0.85)');
  g.addColorStop(0.45, 'rgba(18, 28, 34, 0.62)');
  g.addColorStop(0.72, 'rgba(32, 22, 42, 0.34)');
  g.addColorStop(1, 'rgba(10, 12, 16, 0)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(64, 64, 56, 46, 0.3, 0, Math.PI * 2);
  ctx.fill();
  // Subtle rainbow petrol sheen edge
  const g2 = ctx.createRadialGradient(54, 58, 4, 54, 58, 32);
  g2.addColorStop(0, 'rgba(56, 189, 248, 0.22)');
  g2.addColorStop(0.6, 'rgba(232, 121, 249, 0.14)');
  g2.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g2;
  ctx.fillRect(0, 0, 128, 128);
  return finalizeDecalTex(c, maxAniso);
}

function createTarPatchTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeDecalCanvas(128);
  ctx.fillStyle = 'rgba(18, 22, 26, 0.72)';
  ctx.beginPath();
  ctx.moveTo(22, 24);
  ctx.lineTo(104, 18);
  ctx.lineTo(114, 96);
  ctx.lineTo(18, 108);
  ctx.closePath();
  ctx.fill();

  // Weathered aggregate speckles & tar seam crack
  ctx.strokeStyle = 'rgba(8, 10, 14, 0.85)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.strokeStyle = 'rgba(62, 70, 78, 0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(28, 60);
  ctx.lineTo(62, 54);
  ctx.lineTo(98, 72);
  ctx.stroke();
  return finalizeDecalTex(c, maxAniso);
}

function createManholeTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeDecalCanvas(128);
  // Outer concrete collar
  ctx.fillStyle = 'rgba(72, 78, 84, 0.9)';
  ctx.beginPath();
  ctx.arc(64, 64, 56, 0, Math.PI * 2);
  ctx.fill();
  // Cast-iron rim & plate
  ctx.fillStyle = '#2a3036';
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#14181c';
  ctx.lineWidth = 4;
  ctx.stroke();

  // Concentric ribbed drainage rings & cross bars
  ctx.strokeStyle = '#47515c';
  ctx.lineWidth = 2.5;
  for (const r of [16, 28, 39]) {
    ctx.beginPath();
    ctx.arc(64, 64, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    ctx.beginPath();
    ctx.moveTo(64 + Math.cos(a) * 14, 64 + Math.sin(a) * 14);
    ctx.lineTo(64 + Math.cos(a) * 44, 64 + Math.sin(a) * 44);
    ctx.stroke();
  }
  return finalizeDecalTex(c, maxAniso);
}

function createLaneArrowTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeDecalCanvas(128);
  ctx.fillStyle = 'rgba(218, 224, 228, 0.56)';
  // Shaft pointing along +X
  ctx.fillRect(14, 52, 68, 24);
  // Arrowhead
  ctx.beginPath();
  ctx.moveTo(76, 28);
  ctx.lineTo(118, 64);
  ctx.lineTo(76, 100);
  ctx.closePath();
  ctx.fill();
  // Tire-wear scuffs across paint
  ctx.globalCompositeOperation = 'destination-out';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.fillRect(36, 46, 12, 36);
  ctx.fillRect(82, 42, 10, 44);
  ctx.globalCompositeOperation = 'source-over';
  return finalizeDecalTex(c, maxAniso);
}

function createScorchTexture(maxAniso: number): THREE.CanvasTexture {
  const [c, ctx] = makeDecalCanvas(128);
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 60);
  g.addColorStop(0, 'rgba(6, 5, 5, 0.94)');
  g.addColorStop(0.38, 'rgba(18, 13, 10, 0.78)');
  g.addColorStop(0.68, 'rgba(42, 26, 16, 0.36)');
  g.addColorStop(1, 'rgba(10, 8, 8, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);

  // Radial soot rays
  ctx.strokeStyle = 'rgba(12, 10, 9, 0.55)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI * 2) / 12 + (i % 2) * 0.14;
    const len = 36 + (i % 3) * 9;
    ctx.beginPath();
    ctx.moveTo(64, 64);
    ctx.lineTo(64 + Math.cos(a) * len, 64 + Math.sin(a) * len);
    ctx.stroke();
  }
  return finalizeDecalTex(c, maxAniso);
}

export class MadrasDecalSystem {
  public readonly group = new THREE.Group();
  private readonly sharedQuadGeo: THREE.PlaneGeometry;
  private readonly textures: THREE.Texture[] = [];
  private readonly materials: THREE.Material[] = [];

  private readonly staticMeshes: Record<StaticDecalKind, THREE.InstancedMesh>;
  private readonly staticFullCounts: Record<StaticDecalKind, number> = {
    oil: 0,
    tar_patch: 0,
    manhole: 0,
    lane_arrow: 0,
  };

  private readonly dynamicMesh: THREE.InstancedMesh;
  private readonly dynamicRing = new DynamicDecalRingBuffer(MAX_DYNAMIC_CAP);
  private lastDynamicVersion = -1;
  private lastDynamicFadeBucket = -1;

  private enabled = false;
  private activeStaticBudget = 0;
  private activeDynamicBudget = 0;
  private activeStaticVisible = 0;
  private activeDynamicVisible = 0;

  constructor(roads: readonly RoadRectLike[], maxAnisotropy: number) {
    this.group.name = 'MadrasDecalSystem';
    this.sharedQuadGeo = new THREE.PlaneGeometry(1, 1);
    this.sharedQuadGeo.rotateX(-Math.PI / 2);

    const makeMat = (
      tex: THREE.CanvasTexture,
      roughness: number,
      metalness: number,
      polyOffset: number
    ): THREE.MeshStandardMaterial => {
      this.textures.push(tex);
      const mat = new THREE.MeshStandardMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        roughness,
        metalness,
        polygonOffset: true,
        polygonOffsetFactor: polyOffset,
        polygonOffsetUnits: polyOffset,
      });
      this.materials.push(mat);
      return mat;
    };

    const oilMat = makeMat(createOilSlickTexture(maxAnisotropy), 0.14, 0.25, -3);
    const tarMat = makeMat(createTarPatchTexture(maxAnisotropy), 0.88, 0.04, -3);
    const manholeMat = makeMat(createManholeTexture(maxAnisotropy), 0.45, 0.72, -3);
    const arrowMat = makeMat(createLaneArrowTexture(maxAnisotropy), 0.78, 0.02, -3);
    const scorchMat = makeMat(createScorchTexture(maxAnisotropy), 0.94, 0.02, -4);

    // Pre-generate deterministic placements at Ultra cap (420) and bucket by decal kind
    const allStatic = generateStaticRoadDecals(roads, MAX_STATIC_CAP, 198704);
    const buckets: Record<StaticDecalKind, typeof allStatic> = {
      oil: [],
      tar_patch: [],
      manhole: [],
      lane_arrow: [],
    };
    for (let i = 0; i < allStatic.length; i++) {
      buckets[allStatic[i].kind].push(allStatic[i]);
    }

    const buildStaticMesh = (
      kind: StaticDecalKind,
      mat: THREE.MeshStandardMaterial
    ): THREE.InstancedMesh => {
      const list = buckets[kind];
      const count = Math.max(1, list.length);
      const mesh = new THREE.InstancedMesh(this.sharedQuadGeo, mat, count);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      for (let i = 0; i < list.length; i++) {
        const d = list[i];
        _decalDummy.position.set(d.x, getGroundHeight(d.x, d.z) + 0.98, d.z);
        _decalDummy.rotation.set(0, d.rotY, 0);
        _decalDummy.scale.set(d.scaleX, 1, d.scaleZ);
        _decalDummy.updateMatrix();
        mesh.setMatrixAt(i, _decalDummy.matrix);
        const tint = 0.78 + d.opacity * 0.22;
        _decalColor.setRGB(tint, tint, tint);
        mesh.setColorAt(i, _decalColor);
      }
      mesh.count = 0;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      this.staticFullCounts[kind] = list.length;
      this.group.add(mesh);
      return mesh;
    };

    this.staticMeshes = {
      oil: buildStaticMesh('oil', oilMat),
      tar_patch: buildStaticMesh('tar_patch', tarMat),
      manhole: buildStaticMesh('manhole', manholeMat),
      lane_arrow: buildStaticMesh('lane_arrow', arrowMat),
    };

    this.dynamicMesh = new THREE.InstancedMesh(this.sharedQuadGeo, scorchMat, MAX_DYNAMIC_CAP);
    this.dynamicMesh.receiveShadow = true;
    this.dynamicMesh.frustumCulled = false;
    this.dynamicMesh.count = 0;
    this.group.add(this.dynamicMesh);
    this.group.visible = false;
  }

  public configure(enabled: boolean, maxStatic: number, maxDynamic: number): void {
    this.enabled = enabled && (maxStatic > 0 || maxDynamic > 0);
    this.activeStaticBudget = this.enabled ? Math.max(0, maxStatic) : 0;
    this.activeDynamicBudget = this.enabled ? Math.max(0, maxDynamic) : 0;
    this.group.visible = this.enabled;

    if (!this.enabled) {
      this.activeStaticVisible = 0;
      this.activeDynamicVisible = 0;
      this.staticMeshes.oil.count = 0;
      this.staticMeshes.tar_patch.count = 0;
      this.staticMeshes.manhole.count = 0;
      this.staticMeshes.lane_arrow.count = 0;
      this.dynamicMesh.count = 0;
      return;
    }

    const totalAvail =
      this.staticFullCounts.oil +
      this.staticFullCounts.tar_patch +
      this.staticFullCounts.manhole +
      this.staticFullCounts.lane_arrow;
    const ratio = totalAvail > 0 ? Math.min(1, this.activeStaticBudget / totalAvail) : 0;

    let visibleSum = 0;
    const kinds: readonly StaticDecalKind[] = ['oil', 'tar_patch', 'manhole', 'lane_arrow'];
    for (let i = 0; i < kinds.length; i++) {
      const k = kinds[i];
      const n = Math.min(this.staticFullCounts[k], Math.round(this.staticFullCounts[k] * ratio));
      this.staticMeshes[k].count = n;
      this.staticMeshes[k].visible = n > 0;
      visibleSum += n;
    }
    this.activeStaticVisible = visibleSum;
    this.lastDynamicVersion = -1; // force sync on next frame
  }

  public stampScorch(x: number, z: number, radius: number, worldTime: number): void {
    if (!this.enabled || this.activeDynamicBudget <= 0) return;
    const rotY = ((x * 0.13 + z * 0.07) % 6.28318);
    this.dynamicRing.stamp('scorch', x, z, radius, rotY, worldTime, 55, Math.max(16, radius * 0.72));
  }

  public stampImpact(x: number, z: number, worldTime: number): void {
    if (!this.enabled || this.activeDynamicBudget <= 0) return;
    const rotY = ((x * 0.21 - z * 0.17) % 6.28318);
    this.dynamicRing.stamp('impact', x, z, 7.5, rotY, worldTime, 28, 12);
  }

  /** Synchronizes dynamic combat scorch decals to GPU only when new decals arrive or fade bucket ticks. */
  public syncDynamicDecals(worldTime: number): void {
    if (!this.enabled || this.activeDynamicBudget <= 0) {
      this.dynamicMesh.count = 0;
      this.activeDynamicVisible = 0;
      return;
    }

    const ver = this.dynamicRing.getVersion();
    const fadeBucket = Math.floor(worldTime * 0.5);
    if (ver === this.lastDynamicVersion && fadeBucket === this.lastDynamicFadeBucket) {
      return;
    }
    this.lastDynamicVersion = ver;
    this.lastDynamicFadeBucket = fadeBucket;

    const entries = this.dynamicRing.entries;
    const cap = Math.min(entries.length, this.activeDynamicBudget);
    let idx = 0;
    for (let i = 0; i < cap; i++) {
      const e = entries[i];
      if (!e.active) continue;
      const age = worldTime - e.createdAt;
      if (age < 0 || age >= e.lifetime) {
        e.active = false;
        continue;
      }
      const lifeRatio = 1 - age / e.lifetime;
      const sizeScale = e.radius * 2 * (0.85 + 0.15 * Math.min(1, lifeRatio * 3));
      _decalDummy.position.set(e.x, getGroundHeight(e.x, e.z) + 1.02, e.z);
      _decalDummy.rotation.set(0, e.rotY, 0);
      _decalDummy.scale.set(sizeScale, 1, sizeScale);
      _decalDummy.updateMatrix();
      this.dynamicMesh.setMatrixAt(idx, _decalDummy.matrix);

      const shade = e.kind === 'impact' ? 0.55 : 1.0;
      const fade = Math.min(1, lifeRatio * 2.5) * shade;
      _decalColor.setRGB(fade, fade, fade);
      this.dynamicMesh.setColorAt(idx, _decalColor);
      idx++;
    }

    this.dynamicMesh.count = idx;
    this.dynamicMesh.visible = idx > 0;
    this.activeDynamicVisible = idx;
    if (idx > 0) {
      this.dynamicMesh.instanceMatrix.needsUpdate = true;
      if (this.dynamicMesh.instanceColor) this.dynamicMesh.instanceColor.needsUpdate = true;
    }
  }

  public getStaticVisibleCount(): number {
    return this.activeStaticVisible;
  }

  public getDynamicVisibleCount(): number {
    return this.activeDynamicVisible;
  }

  public dispose(): void {
    this.sharedQuadGeo.dispose();
    for (let i = 0; i < this.textures.length; i++) this.textures[i].dispose();
    for (let i = 0; i < this.materials.length; i++) this.materials[i].dispose();
  }
}
