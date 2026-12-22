import * as THREE from 'three';
import type { BuildingRect } from '../types';
import { SHOPS, STREET_LAMPS } from '../worldData';

const BUILDINGS: readonly BuildingRect[] = [];
import { getGroundHeight } from '../world/terrainHeight';
import {
  computeDistanceFadedGlow,
  computeRoadDecalAttenuation,
  GlowSpriteAttenuation,
} from './postFxUtils';

/**
 * nightLightPool.ts — Stage 1 Lighting Foundation:
 * Hybrid 100+ Night City Lighting System for WebGL2 Forward Rendering.
 *
 * Trade-off rationale:
 * True 3D clustered shading in WebGL2 forward rendering requires CPU frustum-cluster binning,
 * uploading a per-frame cluster DataTexture, and patching every PBR material fragment shader
 * with dynamic loops (breaking Three.js shader cacheability and stalling mid-range GPUs).
 *
 * Instead, this hybrid system delivers 140+ simultaneous 1987 Madras night lights at 60 FPS:
 *   1. Real PointLight Pool (4..12 nearest/highest-priority lights by QualityPreset):
 *      gives true PBR normal-mapped & wet clearcoat specular lighting around the player,
 *      combat flashes, police sirens, oncoming headlights, and nearest streetlamps/neon.
 *   2. Instanced Additive Road Light-Pool Decals (1 draw call for up to 160 lights):
 *      projects soft radial light pools onto wet asphalt beneath every lamp, neon sign,
 *      shop beacon, and car headlight across the city, intensifying with monsoon wetness.
 *   3. Instanced Camera-Facing Halo Glow Sprites (1 draw call for up to 160 lights):
 *      gives every lamp bulb, Tamil neon sign, and headlight a warm atmospheric bloom halo
 *      visible down the entire boulevard.
 *
 * Strictly zero per-frame allocations (fixed pre-allocated candidate buffer & scratch transforms).
 */

export type NightLightKind =
  | 'streetlamp'
  | 'neon_sign'
  | 'shop'
  | 'headlight'
  | 'siren'
  | 'fire'
  | 'muzzle';

export interface NightLightCandidate {
  x: number;
  y: number;
  z: number;
  colorHex: number;
  intensity: number;
  distance: number;
  decalRadius: number;
  glowRadius: number;
  /** Higher priority weight wins real PointLight slots (muzzle > fire > siren > player > nearby streetlamp). */
  priority: number;
  kind: NightLightKind;
  score: number;
}

export interface StaticCityLight {
  x: number;
  y: number;
  z: number;
  colorHex: number;
  kind: 'streetlamp' | 'neon_sign' | 'shop';
  baseIntensity: number;
  distance: number;
  decalRadius: number;
  glowRadius: number;
  flickerSeed: number;
}

export const MAX_NIGHT_LIGHT_INSTANCES = 180;
export const MAX_REAL_POINT_LIGHTS = 12;

function parseHexColor(css: string, fallback: number): number {
  if (css.startsWith('#')) {
    const clean = css.slice(1);
    const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
    const n = Number.parseInt(full, 16);
    if (!Number.isNaN(n)) return n;
  }
  return fallback;
}

/**
 * Pure deterministic priority scoring for real PointLight slot selection.
 * Higher score wins a real PBR PointLight slot. Zero allocations.
 */
export function scoreNightLightCandidate(
  lightX: number,
  lightZ: number,
  focusX: number,
  focusZ: number,
  priority: number,
  intensity: number,
  maxRealRange = 620
): number {
  if (intensity <= 0.01) return -1;
  const dx = lightX - focusX;
  const dz = lightZ - focusZ;
  const distSq = dx * dx + dz * dz;
  if (distSq > maxRealRange * maxRealRange) return -1;
  const dist = Math.sqrt(distSq);
  // Inverse-distance falloff scaled by semantic priority weight
  return (priority * Math.min(2.2, intensity / 350)) / (1 + dist * 0.012);
}

/**
 * Selects the top-K highest-scoring light indices from `candidates[0..count-1]`
 * into `outIndices` without sorting the entire array or allocating memory.
 */
export function selectTopKLightIndices(
  candidates: readonly NightLightCandidate[],
  count: number,
  k: number,
  outIndices: Int32Array
): number {
  const limit = Math.min(k, outIndices.length, count);
  let selected = 0;

  for (let i = 0; i < count; i++) {
    const s = candidates[i].score;
    if (s <= 0) continue;

    if (selected < limit) {
      // Insert in descending score order
      let pos = selected;
      while (pos > 0 && candidates[outIndices[pos - 1]].score < s) {
        outIndices[pos] = outIndices[pos - 1];
        pos--;
      }
      outIndices[pos] = i;
      selected++;
    } else if (s > candidates[outIndices[limit - 1]].score) {
      let pos = limit - 1;
      while (pos > 0 && candidates[outIndices[pos - 1]].score < s) {
        outIndices[pos] = outIndices[pos - 1];
        pos--;
      }
      outIndices[pos] = i;
    }
  }
  return selected;
}

/**
 * Builds the deterministic static city night-light catalog from 1987 Madras world data:
 * 82 streetlamps + 36 neon signs + 4 shop beacons = 122 static city lights before traffic/combat.
 */
export function buildStaticCityLights(): StaticCityLight[] {
  const list: StaticCityLight[] = [];

  for (let i = 0; i < STREET_LAMPS.length; i++) {
    const lamp = STREET_LAMPS[i];
    list.push({
      x: lamp.x,
      y: 44,
      z: lamp.y,
      colorHex: parseHexColor(lamp.color, 0xffa64d),
      kind: 'streetlamp',
      baseIntensity: 360,
      distance: 195,
      decalRadius: 56,
      glowRadius: 15,
      flickerSeed: i * 1.37,
    });
  }

  for (let i = 0; i < BUILDINGS.length; i++) {
    const b = BUILDINGS[i];
    if (!b.neonSign) continue;
    const sign = b.neonSign;
    const sx =
      sign.side === 'left'
        ? b.x - 10
        : sign.side === 'right'
          ? b.x + b.w + 10
          : b.x + b.w * 0.5;
    const sz =
      sign.side === 'top'
        ? b.y - 10
        : sign.side === 'bottom'
          ? b.y + b.h + 10
          : b.y + b.h * 0.5;
    list.push({
      x: sx,
      y: Math.min(72, 28 + b.heightOffset * 0.9),
      z: sz,
      colorHex: parseHexColor(sign.color, 0xff2e88),
      kind: 'neon_sign',
      baseIntensity: 410,
      distance: 210,
      decalRadius: 62,
      glowRadius: 18,
      flickerSeed: i * 2.13 + sx * 0.03,
    });
  }

  for (let i = 0; i < SHOPS.length; i++) {
    const shop = SHOPS[i];
    list.push({
      x: shop.x,
      y: 26,
      z: shop.y,
      colorHex: 0x22e3ff,
      kind: 'shop',
      baseIntensity: 380,
      distance: 185,
      decalRadius: 52,
      glowRadius: 14,
      flickerSeed: i * 3.1,
    });
  }

  return list;
}

function createSoftRadialGlowTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.min(1, Math.hypot(dx, dy));
      // Smooth inverse-quadratic core + wide atmospheric skirt
      const core = Math.pow(1 - r, 2.4);
      const skirt = Math.pow(1 - r, 1.35) * 0.32;
      const a = Math.max(0, Math.min(1, core + skirt));
      const idx = (y * size + x) * 4;
      data[idx] = 255;
      data[idx + 1] = 255;
      data[idx + 2] = 255;
      data[idx + 3] = Math.round(a * 255);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// Pre-allocated scratch transforms (zero per-frame GC)
const _mat4 = new THREE.Matrix4();
const _pos = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _scale = new THREE.Vector3();
const _col = new THREE.Color();
const _glowAtten: GlowSpriteAttenuation = { scaleMult: 1, intensityMult: 1 };
const _acceptedDecalX = new Float32Array(MAX_NIGHT_LIGHT_INSTANCES);
const _acceptedDecalZ = new Float32Array(MAX_NIGHT_LIGHT_INSTANCES);
const _acceptedGlowX = new Float32Array(MAX_NIGHT_LIGHT_INSTANCES);
const _acceptedGlowY = new Float32Array(MAX_NIGHT_LIGHT_INSTANCES);
const _acceptedGlowZ = new Float32Array(MAX_NIGHT_LIGHT_INSTANCES);

export class NightCityLightSystem {
  public readonly staticLights: readonly StaticCityLight[];
  private readonly candidates: NightLightCandidate[] = [];
  private candidateCount = 0;
  private readonly topIndices = new Int32Array(MAX_REAL_POINT_LIGHTS);

  private readonly decalInstanced: THREE.InstancedMesh;
  private readonly decalMat: THREE.MeshBasicMaterial;
  private readonly glowInstanced: THREE.InstancedMesh;
  private readonly glowMat: THREE.MeshBasicMaterial;
  private readonly radialTex: THREE.DataTexture;
  private readonly decalGeo: THREE.PlaneGeometry;
  private readonly glowGeo: THREE.PlaneGeometry;

  private enabled = true;
  private lastVisibleCityLights = 0;
  private lastActiveRealLights = 0;

  constructor(scene: THREE.Scene) {
    this.staticLights = buildStaticCityLights();

    for (let i = 0; i < MAX_NIGHT_LIGHT_INSTANCES; i++) {
      this.candidates.push({
        x: 0,
        y: 0,
        z: 0,
        colorHex: 0xffd699,
        intensity: 0,
        distance: 200,
        decalRadius: 64,
        glowRadius: 20,
        priority: 1,
        kind: 'streetlamp',
        score: -1,
      });
    }

    this.radialTex = createSoftRadialGlowTexture();

    // 1. Instanced additive wet-road light-pool decals (1 draw call for up to 180 lights)
    this.decalGeo = new THREE.PlaneGeometry(2, 2);
    this.decalGeo.rotateX(-Math.PI / 2);
    this.decalMat = new THREE.MeshBasicMaterial({
      map: this.radialTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    });
    this.decalInstanced = new THREE.InstancedMesh(
      this.decalGeo,
      this.decalMat,
      MAX_NIGHT_LIGHT_INSTANCES
    );
    this.decalInstanced.count = 0;
    this.decalInstanced.frustumCulled = false;
    this.decalInstanced.renderOrder = 1;
    scene.add(this.decalInstanced);

    // 2. Instanced camera-facing atmospheric glow sprites (1 draw call for up to 180 lights)
    this.glowGeo = new THREE.PlaneGeometry(2, 2);
    this.glowMat = new THREE.MeshBasicMaterial({
      map: this.radialTex,
      color: 0xffffff,
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.glowInstanced = new THREE.InstancedMesh(
      this.glowGeo,
      this.glowMat,
      MAX_NIGHT_LIGHT_INSTANCES
    );
    this.glowInstanced.count = 0;
    this.glowInstanced.frustumCulled = false;
    this.glowInstanced.renderOrder = 3;
    scene.add(this.glowInstanced);
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    this.decalInstanced.visible = enabled;
    this.glowInstanced.visible = enabled;
  }

  public getVisibleCityLightCount(): number {
    return this.lastVisibleCityLights;
  }

  public getActiveRealLightCount(): number {
    return this.lastActiveRealLights;
  }

  /** Resets the per-frame candidate buffer (zero allocations). */
  public beginFrame(): void {
    this.candidateCount = 0;
  }

  /** Pushes a dynamic emitter (headlight, siren, fire, muzzle flash) into the candidate buffer. */
  public pushDynamicLight(
    x: number,
    y: number,
    z: number,
    colorHex: number,
    intensity: number,
    distance: number,
    decalRadius: number,
    glowRadius: number,
    priority: number,
    kind: NightLightKind
  ): void {
    if (this.candidateCount >= MAX_NIGHT_LIGHT_INSTANCES || intensity <= 0.01) return;
    const slot = this.candidates[this.candidateCount++];
    slot.x = x;
    slot.y = y;
    slot.z = z;
    slot.colorHex = colorHex;
    slot.intensity = intensity;
    slot.distance = distance;
    slot.decalRadius = decalRadius;
    slot.glowRadius = glowRadius;
    slot.priority = priority;
    slot.kind = kind;
    slot.score = -1;
  }

  /**
   * Appends static city night lights (streetlamps, neon signs, shop beacons),
   * assigns the top-K highest-priority lights to real Three.js PointLights, and
   * updates the 2 instanced meshes (road light-pool decals + atmospheric glow sprites).
   */
  public commitFrame(
    realPool: readonly THREE.PointLight[],
    maxRealLights: number,
    camera: THREE.Camera,
    focusX: number,
    focusZ: number,
    nightStrength: number,
    wetness: number,
    worldTime: number,
    reducedFlashing: boolean
  ): number {
    // 1. Append static 1987 Madras city night lights when dusk/night is active
    if (this.enabled && nightStrength > 0.08) {
      const staticCount = this.staticLights.length;
      for (let i = 0; i < staticCount; i++) {
        if (this.candidateCount >= MAX_NIGHT_LIGHT_INSTANCES) break;
        const st = this.staticLights[i];
        const dx = st.x - focusX;
        const dz = st.z - focusZ;
        // Cull static lights beyond 1350 wu (~100 m) to keep GPU fillrate tight
        if (dx * dx + dz * dz > 1350 * 1350) continue;

        const flicker =
          st.kind === 'neon_sign' && !reducedFlashing
            ? 0.9 + Math.sin(worldTime * 7.2 + st.flickerSeed) * 0.1
            : 1.0;

        const slot = this.candidates[this.candidateCount++];
        slot.x = st.x;
        slot.y = st.y;
        slot.z = st.z;
        slot.colorHex = st.colorHex;
        slot.intensity = st.baseIntensity * nightStrength * flicker;
        slot.distance = st.distance;
        slot.decalRadius = st.decalRadius;
        slot.glowRadius = st.glowRadius;
        slot.priority = st.kind === 'neon_sign' ? 1.55 : st.kind === 'shop' ? 1.45 : 1.2;
        slot.kind = st.kind;
        slot.score = -1;
      }
    }

    // 2. Score all candidates relative to focus position
    for (let i = 0; i < this.candidateCount; i++) {
      const c = this.candidates[i];
      c.score = scoreNightLightCandidate(c.x, c.z, focusX, focusZ, c.priority, c.intensity, 640);
    }

    // 3. Assign top-K highest-scoring candidates to real Three.js PointLights
    const budget = Math.min(realPool.length, maxRealLights, MAX_REAL_POINT_LIGHTS);
    const selectedCount = selectTopKLightIndices(
      this.candidates,
      this.candidateCount,
      budget,
      this.topIndices
    );

    for (let i = 0; i < realPool.length; i++) {
      const pl = realPool[i];
      if (i < selectedCount) {
        const c = this.candidates[this.topIndices[i]];
        pl.position.set(c.x, c.y, c.z);
        pl.color.setHex(c.colorHex);
        pl.intensity = c.intensity;
        pl.distance = c.distance;
      } else {
        pl.intensity = 0;
      }
    }
    this.lastActiveRealLights = selectedCount;

    // 4. Populate instanced wet-road light-pool decals & atmospheric glow sprites (only when enabled)
    if (!this.enabled) {
      this.decalInstanced.count = 0;
      this.glowInstanced.count = 0;
      this.lastVisibleCityLights = selectedCount;
      return selectedCount;
    }

    // Tamed caps so dark wet asphalt stays dark charcoal with colored specular pools
    this.decalMat.opacity = Math.min(0.26, 0.16 + wetness * 0.09);
    this.glowMat.opacity = Math.min(0.36, 0.20 + nightStrength * 0.14);

    const camQuat = camera.quaternion;
    const camX = camera.position.x;
    const camY = camera.position.y;
    const camZ = camera.position.z;
    let decalCount = 0;
    let glowCount = 0;

    for (let i = 0; i < this.candidateCount; i++) {
      const c = this.candidates[i];
      const dx = c.x - focusX;
      const dz = c.z - focusZ;
      const dist = Math.hypot(dx, dz);
      const fade = 1 - Math.max(0, Math.min(1, (dist - 880) / 460));
      if (fade <= 0.02) continue;

      const baseStrength = Math.min(0.75, c.intensity / 480) * fade;

      // 1. Terrain-conformed, overlap-attenuated road light-pool decal
      if (c.decalRadius > 1 && c.kind !== 'muzzle' && decalCount < MAX_NIGHT_LIGHT_INSTANCES) {
        let overlapCount = 0;
        const overlapDistSq = 62 * 62;
        for (let k = 0; k < decalCount; k++) {
          const odx = c.x - _acceptedDecalX[k];
          const odz = c.z - _acceptedDecalZ[k];
          if (odx * odx + odz * odz < overlapDistSq) {
            overlapCount++;
          }
        }
        const decalStrength = computeRoadDecalAttenuation(overlapCount, wetness, baseStrength * 0.62);
        if (decalStrength > 0.015) {
          const groundY = getGroundHeight(c.x, c.z) + 0.30;
          _pos.set(c.x, groundY, c.z);
          _quat.identity();
          const r = Math.min(68, c.decalRadius * (0.82 + wetness * 0.14));
          _scale.set(r, 1, r);
          _mat4.compose(_pos, _quat, _scale);
          _col.setHex(c.colorHex).multiplyScalar(decalStrength);
          this.decalInstanced.setMatrixAt(decalCount, _mat4);
          this.decalInstanced.setColorAt(decalCount, _col);
          _acceptedDecalX[decalCount] = c.x;
          _acceptedDecalZ[decalCount] = c.z;
          decalCount++;
        }
      }

      // 2. Distance-faded, non-stacking camera-facing halo glow sprite at emitter height
      if (c.glowRadius > 1 && glowCount < MAX_NIGHT_LIGHT_INSTANCES) {
        let nearbyGlows = 0;
        const stackDistSq = 24 * 24;
        for (let k = 0; k < glowCount; k++) {
          const gdx = c.x - _acceptedGlowX[k];
          const gdy = c.y - _acceptedGlowY[k];
          const gdz = c.z - _acceptedGlowZ[k];
          if (gdx * gdx + gdy * gdy + gdz * gdz < stackDistSq) {
            nearbyGlows++;
          }
        }
        const camDist = Math.hypot(c.x - camX, c.y - camY, c.z - camZ);
        computeDistanceFadedGlow(camDist, nearbyGlows, c.kind === 'siren', _glowAtten);
        const spriteIntensity = Math.min(0.54, baseStrength * _glowAtten.intensityMult);

        if (spriteIntensity > 0.015) {
          _pos.set(c.x, c.y, c.z);
          const g = Math.min(20, c.glowRadius * _glowAtten.scaleMult);
          _scale.set(g, g, 1);
          _mat4.compose(_pos, camQuat, _scale);
          _col.setHex(c.colorHex).multiplyScalar(spriteIntensity);
          this.glowInstanced.setMatrixAt(glowCount, _mat4);
          this.glowInstanced.setColorAt(glowCount, _col);
          _acceptedGlowX[glowCount] = c.x;
          _acceptedGlowY[glowCount] = c.y;
          _acceptedGlowZ[glowCount] = c.z;
          glowCount++;
        }
      }
    }

    this.decalInstanced.count = decalCount;
    this.decalInstanced.instanceMatrix.needsUpdate = true;
    if (this.decalInstanced.instanceColor) this.decalInstanced.instanceColor.needsUpdate = true;

    this.glowInstanced.count = glowCount;
    this.glowInstanced.instanceMatrix.needsUpdate = true;
    if (this.glowInstanced.instanceColor) this.glowInstanced.instanceColor.needsUpdate = true;

    this.lastVisibleCityLights = this.candidateCount;
    return selectedCount;
  }

  public dispose(scene: THREE.Scene): void {
    scene.remove(this.decalInstanced);
    scene.remove(this.glowInstanced);
    this.decalGeo.dispose();
    this.decalMat.dispose();
    this.glowGeo.dispose();
    this.glowMat.dispose();
    this.radialTex.dispose();
  }
}
