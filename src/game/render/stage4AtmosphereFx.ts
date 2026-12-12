import * as THREE from 'three';
import { getGroundHeight } from '../world/terrainHeight';
import { EXPANDED_BAY_EAST_X, EXPANDED_SEA_START_Y } from '../world/worldCoords';

/**
 * stage4AtmosphereFx.ts — Stage 4 3D Monsoon Lightning Bolts, Ground Rain Splash Rings & Coastal Mist
 *
 * Strictly zero per-frame allocations and max 3 draw calls total:
 *  1. Forked 3D Monsoon Lightning Bolt (`LineSegments`, 1 draw call) positioned along the active
 *     storm cell's azimuth over Madras / Bay of Bengal; strictly hidden under `reducedFlashing`.
 *  2. Instanced Terrain-Conformed Rain Splash Rings (`InstancedMesh`, 1 draw call, up to 140 rings)
 *     expanding & pulsing on `getGroundHeight(x, z)` around the active focus during rain.
 *  3. Instanced Bay of Bengal Coastal Sea-Spray Mist Plumes (`InstancedMesh`, 1 draw call, 36 puffs)
 *     drifting inland from the Marina surf line driven by NE monsoon wind speed.
 *
 * Low & Software-GL disable all 3 systems cleanly (0 draw calls, 0 CPU update cost).
 */

export const MAX_RAIN_SPLASH_RINGS = 140;
export const COASTAL_MIST_PUFF_COUNT = 36;
const LIGHTNING_SEGMENTS = 18; // main jagged trunk (12) + 2 forks (6)

export interface Stage4AtmosphereFxConfig {
  rainSplashesEnabled: boolean;
  maxRainSplashes: number;
  coastalMistEnabled: boolean;
  lightningBoltsEnabled: boolean;
}

const _dummy = new THREE.Object3D();
const _mistColor = new THREE.Color();
const _mistHighlight = new THREE.Color(0xdbeaf5);

function createSoftMistTexture(): THREE.DataTexture {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  const half = (size - 1) * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.hypot(dx, dy);
      const a = Math.max(0, 1 - r);
      const soft = a * a * (3 - 2 * a);
      const idx = (y * size + x) * 4;
      data[idx] = 225;
      data[idx + 1] = 238;
      data[idx + 2] = 248;
      data[idx + 3] = Math.round(soft * 110);
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

export class Stage4AtmosphereFx {
  public readonly group = new THREE.Group();

  // 1. Forked 3D Lightning Bolt
  private readonly boltLines: THREE.LineSegments;
  private readonly boltPositions: Float32Array;
  private readonly boltMat: THREE.LineBasicMaterial;
  private lastBoltCycle = -1;

  // 2. Terrain-Conformed Rain Splash Rings
  private readonly splashMesh: THREE.InstancedMesh;
  private readonly splashMat: THREE.MeshBasicMaterial;
  private readonly splashOffsetsX: Float32Array;
  private readonly splashOffsetsZ: Float32Array;
  private readonly splashPhases: Float32Array;

  // 3. Marina Beach Coastal Sea-Spray Mist
  private readonly mistMesh: THREE.InstancedMesh;
  private readonly mistMat: THREE.MeshBasicMaterial;
  private readonly mistTex: THREE.DataTexture;
  private readonly mistBaseX: Float32Array;
  private readonly mistBaseZ: Float32Array;
  private readonly mistSeeds: Float32Array;

  private config: Stage4AtmosphereFxConfig;

  constructor(config: Stage4AtmosphereFxConfig) {
    this.config = { ...config };

    // --- 1. 3D Forked Lightning Bolt ---
    this.boltPositions = new Float32Array(LIGHTNING_SEGMENTS * 6);
    const boltGeo = new THREE.BufferGeometry();
    boltGeo.setAttribute('position', new THREE.BufferAttribute(this.boltPositions, 3));
    this.boltMat = new THREE.LineBasicMaterial({
      color: 0xe6f4ff,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: false,
    });
    this.boltLines = new THREE.LineSegments(boltGeo, this.boltMat);
    this.boltLines.visible = false;
    this.boltLines.frustumCulled = false;
    this.group.add(this.boltLines);

    // --- 2. Terrain-Conformed Rain Splash Rings ---
    const ringGeo = new THREE.RingGeometry(0.65, 1.0, 12);
    ringGeo.rotateX(-Math.PI / 2);
    this.splashMat = new THREE.MeshBasicMaterial({
      color: 0xc2ddf5,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.splashMesh = new THREE.InstancedMesh(ringGeo, this.splashMat, MAX_RAIN_SPLASH_RINGS);
    this.splashMesh.count = 0;
    this.splashMesh.visible = false;
    this.splashMesh.frustumCulled = false;
    this.group.add(this.splashMesh);

    this.splashOffsetsX = new Float32Array(MAX_RAIN_SPLASH_RINGS);
    this.splashOffsetsZ = new Float32Array(MAX_RAIN_SPLASH_RINGS);
    this.splashPhases = new Float32Array(MAX_RAIN_SPLASH_RINGS);
    for (let i = 0; i < MAX_RAIN_SPLASH_RINGS; i++) {
      // Golden-angle spiral around focus (45 wu .. 440 wu radius)
      const angle = i * 2.39996323;
      const frac = Math.sqrt((i + 0.5) / MAX_RAIN_SPLASH_RINGS);
      const r = 45 + frac * 395;
      this.splashOffsetsX[i] = Math.cos(angle) * r;
      this.splashOffsetsZ[i] = Math.sin(angle) * r;
      this.splashPhases[i] = ((i * 0.6180339) % 1);
    }

    // --- 3. Bay of Bengal Coastal Sea-Spray Mist Plumes ---
    this.mistTex = createSoftMistTexture();
    const mistGeo = new THREE.PlaneGeometry(1, 1);
    this.mistMat = new THREE.MeshBasicMaterial({
      map: this.mistTex,
      color: 0xb8d4e8,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.mistMesh = new THREE.InstancedMesh(mistGeo, this.mistMat, COASTAL_MIST_PUFF_COUNT);
    this.mistMesh.count = COASTAL_MIST_PUFF_COUNT;
    this.mistMesh.visible = false;
    this.mistMesh.frustumCulled = false;
    this.group.add(this.mistMesh);

    this.mistBaseX = new Float32Array(COASTAL_MIST_PUFF_COUNT);
    this.mistBaseZ = new Float32Array(COASTAL_MIST_PUFF_COUNT);
    this.mistSeeds = new Float32Array(COASTAL_MIST_PUFF_COUNT);
    for (let i = 0; i < COASTAL_MIST_PUFF_COUNT; i++) {
      this.mistSeeds[i] = ((i * 197 + 31) % 997) / 997;
      if (i < 24) {
        // East Marina shoreline surf strip
        const frac = i / 24;
        this.mistBaseX[i] = EXPANDED_BAY_EAST_X - 40 - this.mistSeeds[i] * 140;
        this.mistBaseZ[i] = 1800 + frac * (EXPANDED_SEA_START_Y - 2200);
      } else {
        // South Marina Beach & Harbour mouth surf strip
        const frac = (i - 24) / 12;
        this.mistBaseX[i] = 4200 + frac * (EXPANDED_BAY_EAST_X - 4400);
        this.mistBaseZ[i] = EXPANDED_SEA_START_Y - 40 - this.mistSeeds[i] * 130;
      }
    }
  }

  public setConfig(config: Stage4AtmosphereFxConfig): void {
    this.config = { ...config };
    if (!this.config.lightningBoltsEnabled) {
      this.boltLines.visible = false;
    }
    if (!this.config.rainSplashesEnabled || this.config.maxRainSplashes <= 0) {
      this.splashMesh.visible = false;
      this.splashMesh.count = 0;
    }
    if (!this.config.coastalMistEnabled) {
      this.mistMesh.visible = false;
    }
  }

  private rebuildLightningGeometry(
    focusX: number,
    focusZ: number,
    azimuthRad: number,
    cycle: number
  ): void {
    const dist = 1480;
    const baseX = focusX + Math.cos(azimuthRad) * dist;
    const baseZ = focusZ + Math.sin(azimuthRad) * dist;
    const topY = 640;
    const groundY = 10;

    let x = baseX;
    let y = topY;
    let z = baseZ;
    let seg = 0;
    const mainSteps = 12;
    const dy = (topY - groundY) / mainSteps;

    let forkX = baseX;
    let forkY = topY * 0.6;
    let forkZ = baseZ;

    for (let i = 0; i < mainSteps; i++) {
      const h1 = Math.sin((cycle * 31 + i * 17) * 12.9898) * 43758.5453;
      const jx = (h1 - Math.floor(h1) - 0.5) * 95;
      const h2 = Math.sin((cycle * 59 + i * 29) * 78.233) * 19341.123;
      const jz = (h2 - Math.floor(h2) - 0.5) * 95;
      const nx = x + jx;
      const ny = y - dy;
      const nz = z + jz;

      const idx = seg * 6;
      this.boltPositions[idx] = x;
      this.boltPositions[idx + 1] = y;
      this.boltPositions[idx + 2] = z;
      this.boltPositions[idx + 3] = nx;
      this.boltPositions[idx + 4] = ny;
      this.boltPositions[idx + 5] = nz;
      seg++;

      if (i === 4) {
        forkX = nx;
        forkY = ny;
        forkZ = nz;
      }
      x = nx;
      y = ny;
      z = nz;
    }

    // Two secondary lightning branches
    let bx = forkX;
    let by = forkY;
    let bz = forkZ;
    for (let b = 0; b < 6 && seg < LIGHTNING_SEGMENTS; b++) {
      const side = b < 3 ? 1 : -1;
      if (b === 3) {
        bx = forkX;
        by = forkY - 40;
        bz = forkZ;
      }
      const nx = bx + side * (55 + b * 14);
      const ny = by - 58;
      const nz = bz + side * 26;
      const idx = seg * 6;
      this.boltPositions[idx] = bx;
      this.boltPositions[idx + 1] = by;
      this.boltPositions[idx + 2] = bz;
      this.boltPositions[idx + 3] = nx;
      this.boltPositions[idx + 4] = ny;
      this.boltPositions[idx + 5] = nz;
      seg++;
      bx = nx;
      by = ny;
      bz = nz;
    }

    const attr = this.boltLines.geometry.getAttribute('position') as THREE.BufferAttribute;
    attr.needsUpdate = true;
  }

  public update(params: {
    focusX: number;
    focusZ: number;
    cameraX: number;
    cameraZ: number;
    worldTime: number;
    rainDensity: number;
    windSpeedKmh: number;
    windAngleRad: number;
    lightningIntensity: number;
    stormCellAzimuthRad: number;
    fogColorHex: number;
    daylight: number;
    reducedFlashing: boolean;
  }): void {
    // 1. 3D Forked Monsoon Lightning Bolt
    const boltVis =
      this.config.lightningBoltsEnabled &&
      !params.reducedFlashing &&
      params.lightningIntensity > 0.08;
    this.boltLines.visible = boltVis;
    if (boltVis) {
      const cycle = Math.floor(params.worldTime / 11.5);
      if (cycle !== this.lastBoltCycle) {
        this.lastBoltCycle = cycle;
        this.rebuildLightningGeometry(
          params.focusX,
          params.focusZ,
          params.stormCellAzimuthRad,
          cycle
        );
      }
      this.boltMat.opacity = Math.min(0.95, params.lightningIntensity * 1.15);
    }

    // 2. Terrain-Conformed Rain Splash Rings
    const activeSplashes =
      this.config.rainSplashesEnabled && params.rainDensity > 0.06
        ? Math.min(
            MAX_RAIN_SPLASH_RINGS,
            Math.floor(this.config.maxRainSplashes * Math.min(1, params.rainDensity * 1.1))
          )
        : 0;
    this.splashMesh.visible = activeSplashes > 0;
    if (activeSplashes > 0) {
      // Snap splash grid origin in 64 wu steps so rings stay grounded while camera moves
      const snapX = Math.floor(params.focusX / 64) * 64;
      const snapZ = Math.floor(params.focusZ / 64) * 64;
      this.splashMesh.count = activeSplashes;
      this.splashMat.opacity = 0.18 + params.rainDensity * 0.28;

      for (let i = 0; i < activeSplashes; i++) {
        const life = (params.worldTime * 2.1 + this.splashPhases[i]) % 1;
        const wx = snapX + this.splashOffsetsX[i];
        const wz = snapZ + this.splashOffsetsZ[i];
        const wy = getGroundHeight(wx, wz) + 0.35;
        const radius = 0.7 + life * 4.4;
        const fade = Math.sin(life * Math.PI);
        const s = radius * Math.max(0.05, fade);
        _dummy.position.set(wx, wy, wz);
        _dummy.rotation.set(0, 0, 0);
        _dummy.scale.set(s, 1, s);
        _dummy.updateMatrix();
        this.splashMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.splashMesh.instanceMatrix.needsUpdate = true;
    }

    // 3. Coastal Sea-Spray Mist Plumes along Bay of Bengal / Marina Beach
    this.mistMesh.visible = this.config.coastalMistEnabled;
    if (this.config.coastalMistEnabled) {
      const windPush = Math.max(8, params.windSpeedKmh);
      const driftX = Math.cos(params.windAngleRad) * windPush * 0.65;
      const driftZ = Math.sin(params.windAngleRad) * windPush * 0.65;
      const yawToCam = Math.atan2(params.cameraX - params.focusX, params.cameraZ - params.focusZ);

      _mistColor.setHex(params.fogColorHex).lerp(_mistHighlight, 0.35 + params.daylight * 0.25);
      this.mistMat.color.copy(_mistColor);
      this.mistMat.opacity = 0.14 + Math.min(0.24, (windPush / 65) * 0.18 + params.rainDensity * 0.08);

      for (let i = 0; i < COASTAL_MIST_PUFF_COUNT; i++) {
        const seed = this.mistSeeds[i];
        const cycleT = (params.worldTime * 0.075 + seed) % 1;
        const mx = this.mistBaseX[i] + driftX * cycleT * 14;
        const mz = this.mistBaseZ[i] + driftZ * cycleT * 14;
        const my = Math.max(12, getGroundHeight(mx, mz) + 18 + cycleT * 26);
        const size = (115 + seed * 95) * (0.65 + Math.sin(cycleT * Math.PI) * 0.65);

        _dummy.position.set(mx, my, mz);
        _dummy.rotation.set(0, yawToCam, 0);
        _dummy.scale.set(size * 1.45, size * 0.62, 1);
        _dummy.updateMatrix();
        this.mistMesh.setMatrixAt(i, _dummy.matrix);
      }
      this.mistMesh.instanceMatrix.needsUpdate = true;
    }
  }

  public dispose(): void {
    this.boltLines.geometry.dispose();
    this.boltMat.dispose();
    this.splashMesh.geometry.dispose();
    this.splashMat.dispose();
    this.mistMesh.geometry.dispose();
    this.mistMat.dispose();
    this.mistTex.dispose();
  }
}
