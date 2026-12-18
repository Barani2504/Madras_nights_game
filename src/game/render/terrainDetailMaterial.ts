import * as THREE from 'three';
import { isInChennaiPark, type TerrainSurfaceKind } from '../world/terrainHeight';

/**
 * terrainDetailMaterial.ts — Stage 3 Blended Terrain Splat Colors & Procedural Detail Normal Maps
 *
 * Upgrades streamed 256 m terrain tiles from flat vertex colors to:
 *  - Blended multi-material vertex splatting (golden sand, sandstone promenade, harbour cobble,
 *    urban asphalt/courtyard, coastal dirt, monsoon hill grass, brackish canal, seabed)
 *    with deterministic multi-octave micro-variation (zero Math.random()).
 *  - Tileable linear-space procedural tangent normal map (`DataTexture`, `NoColorSpace`) and
 *    granular micro-roughness map (`DataTexture`, `NoColorSpace`) so terrain catches grazing
 *    Madras sunlight and streetlamp speculars without external texture files or 404s.
 */

export interface RgbTuple {
  r: number;
  g: number;
  b: number;
}

export interface TerrainDetailMaps {
  readonly normalMap: THREE.DataTexture;
  readonly roughnessMap: THREE.DataTexture;
  dispose: () => void;
}

function hash2d(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function periodicNoise(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const ix0 = ((x0 % period) + period) % period;
  const iy0 = ((y0 % period) + period) % period;
  const ix1 = (ix0 + 1) % period;
  const iy1 = (iy0 + 1) % period;

  const n00 = hash2d(ix0, iy0, seed);
  const n10 = hash2d(ix1, iy0, seed);
  const n01 = hash2d(ix0, iy1, seed);
  const n11 = hash2d(ix1, iy1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/**
 * Pure deterministic terrain vertex splat color evaluator (writes into caller-owned `out`).
 * Blends base surface palette with organic dirt/cobble/moisture noise so chunk tiles show
 * natural ground transitions across sand, promenade, harbour concrete, hills, and urban lots.
 */
export function computeTerrainVertexSplatColor(
  wx: number,
  wz: number,
  wy: number,
  surface: TerrainSurfaceKind,
  out: RgbTuple
): RgbTuple {
  // Deterministic low + mid frequency surface variation (zero Math.random())
  const macro =
    Math.sin(wx * 0.0042 + wz * 0.0031) * 0.5 +
    Math.cos(wx * 0.0087 - wz * 0.0063) * 0.5;
  const grit = Math.sin(wx * 0.031 + wz * 0.027) * 0.04;

  let r = 0.27;
  let g = 0.29;
  let b = 0.32;

  if (surface === 'sand') {
    // Golden Marina sand darkening slightly near wet shoreline (low wy)
    const dryT = clamp01((wy - 1.5) / 14);
    const wetScale = 0.72 + dryT * 0.28;
    const ripple = 0.94 + macro * 0.05 + grit;
    r = 0.78 * wetScale * ripple;
    g = 0.66 * wetScale * ripple;
    b = 0.45 * wetScale * ripple;
  } else if (surface === 'promenade') {
    // Warm sandstone slab with weathered dust joints
    const slab = 0.94 + macro * 0.06;
    r = 0.57 * slab;
    g = 0.52 * slab;
    b = 0.44 * slab;
  } else if (surface === 'harbour') {
    // Port concrete & weathered cobble apron
    const cobble = 0.92 + macro * 0.07 + grit;
    r = 0.35 * cobble;
    g = 0.38 * cobble;
    b = 0.40 * cobble;
  } else if (surface === 'hill_grass') {
    // Monsoon hill grass blended with laterite red-brown Madras earth on steeper patches
    const lush = clamp01((wy - 18) / 52);
    const dirtBlend = clamp01(0.32 - macro * 0.28);
    const grR = 0.21 - lush * 0.04;
    const grG = 0.36 + lush * 0.11;
    const grB = 0.19 - lush * 0.03;
    const dirtR = 0.44;
    const dirtG = 0.33;
    const dirtB = 0.22;
    r = grR * (1 - dirtBlend) + dirtR * dirtBlend + grit * 0.5;
    g = grG * (1 - dirtBlend) + dirtG * dirtBlend + grit * 0.5;
    b = grB * (1 - dirtBlend) + dirtB * dirtBlend;
  } else if (surface === 'canal') {
    // Cooum Canal dark brackish bank & silt
    r = 0.09 + grit * 0.2;
    g = 0.17 + grit * 0.2;
    b = 0.19 + grit * 0.2;
  } else if (surface === 'water') {
    // Bay of Bengal shallow sandy seabed
    r = 0.12;
    g = 0.24;
    b = 0.30;
  } else if (isInChennaiPark(wx, wz)) {
    // Lush tropical Chennai maidan lawn with dappled red-laterite walking trail ribbons
    const trailPattern = Math.abs(Math.sin(wx * 0.0065) * Math.cos(wz * 0.0065));
    const pathT = clamp01((0.18 - trailPattern) * 5.0);
    const lawnShade = 0.88 + macro * 0.10 + grit * 0.4;
    const grR = 0.18 * lawnShade;
    const grG = 0.36 * lawnShade;
    const grB = 0.17 * lawnShade;
    r = grR * (1 - pathT) + 0.48 * pathT;
    g = grG * (1 - pathT) + 0.35 * pathT;
    b = grB * (1 - pathT) + 0.25 * pathT;
  } else {
    // Urban Madras mix: asphalt apron blended with ochre-red dust & grey stone courtyard
    const dustT = clamp01(0.28 + macro * 0.22);
    r = 0.24 * (1 - dustT) + 0.39 * dustT + grit * 0.6;
    g = 0.26 * (1 - dustT) + 0.34 * dustT + grit * 0.6;
    b = 0.29 * (1 - dustT) + 0.28 * dustT + grit * 0.4;
  }

  out.r = clamp01(r);
  out.g = clamp01(g);
  out.b = clamp01(b);
  return out;
}

/**
 * Generates deterministic tileable tangent-space detail normal & roughness DataTextures
 * for streamed chunk terrain surfaces. Runs identically in browser & headless Node.
 */
export function createTerrainDetailMaps(size = 128, repeat = 26, anisotropy = 4): TerrainDetailMaps {
  const s = Math.max(32, Math.min(256, size));
  const heights = new Float32Array(s * s);
  const normalData = new Uint8Array(s * s * 4);
  const roughData = new Uint8Array(s * s * 4);

  for (let y = 0; y < s; y++) {
    const v = y / s;
    for (let x = 0; x < s; x++) {
      const u = x / s;
      const n1 = periodicNoise(u, v, 8, 1987);
      const n2 = periodicNoise(u, v, 16, 2021);
      const n3 = periodicNoise(u, v, 32, 4093);
      heights[y * s + x] = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;
    }
  }

  const strength = 2.6;
  for (let y = 0; y < s; y++) {
    const ym = (y - 1 + s) % s;
    const yp = (y + 1) % s;
    for (let x = 0; x < s; x++) {
      const xm = (x - 1 + s) % s;
      const xp = (x + 1) % s;
      const hL = heights[y * s + xm];
      const hR = heights[y * s + xp];
      const hD = heights[ym * s + x];
      const hU = heights[yp * s + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);

      const idx = (y * s + x) * 4;
      normalData[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      normalData[idx + 3] = 255;

      // Micro roughness variation (0.70 .. 0.96) for sandy/cobble specular breakup
      const rVal = Math.round((0.72 + heights[y * s + x] * 0.24) * 255);
      roughData[idx] = rVal;
      roughData[idx + 1] = rVal;
      roughData[idx + 2] = rVal;
      roughData[idx + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(normalData, s, s, THREE.RGBAFormat);
  normalMap.colorSpace = THREE.NoColorSpace;
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(repeat, repeat);
  normalMap.anisotropy = Math.max(1, anisotropy);
  normalMap.generateMipmaps = true;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.DataTexture(roughData, s, s, THREE.RGBAFormat);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeat, repeat);
  roughnessMap.anisotropy = Math.max(1, anisotropy);
  roughnessMap.generateMipmaps = true;
  roughnessMap.needsUpdate = true;

  return {
    normalMap,
    roughnessMap,
    dispose() {
      normalMap.dispose();
      roughnessMap.dispose();
    },
  };
}
