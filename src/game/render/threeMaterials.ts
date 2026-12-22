import * as THREE from 'three';
import type { DistrictId } from '../types';
import {
  createStage4SurfaceUniforms,
  patchFacadeInteriorParallax,
  patchRoadMicroDetail,
} from './interiorParallax';

export interface ThreeMaterialLibrary {
  roadMatH: THREE.MeshPhysicalMaterial;
  roadMatV: THREE.MeshPhysicalMaterial;
  crosswalkMat: THREE.MeshStandardMaterial;
  curbMat: THREE.MeshStandardMaterial;
  seawallMat: THREE.MeshStandardMaterial;
  sandMat: THREE.MeshStandardMaterial;
  oceanMat: THREE.MeshPhysicalMaterial;
  podiumMat: THREE.MeshStandardMaterial;
  concreteDetailMat: THREE.MeshStandardMaterial;
  groundMats: Record<DistrictId, THREE.MeshStandardMaterial>;
  roofMats: Record<DistrictId, THREE.MeshStandardMaterial>;
  facadeMats: Record<DistrictId, THREE.MeshStandardMaterial>;
  skyTexture: THREE.CanvasTexture;
  contactShadowTex: THREE.CanvasTexture;
  glowSpriteTex: THREE.CanvasTexture;
  smokeTex: THREE.CanvasTexture;
  rippleTex: THREE.CanvasTexture;
  lampPoolTex: THREE.CanvasTexture;
  clothNormalMap: THREE.DataTexture;
  carFlakeNormalMap: THREE.DataTexture;
  carWearRoughnessMap: THREE.CanvasTexture;
  tireTreadNormalMap: THREE.DataTexture;
  createNeonSignTexture: (text: string, subText: string | undefined, color: string) => THREE.CanvasTexture;
  createTnNumberPlateTexture: (plateText: string, isCommercial?: boolean) => THREE.CanvasTexture;
  updateEnvironmentMaterials: (
    wetness: number,
    nightStrength: number,
    worldTime: number,
    clockHours: number
  ) => void;
  updateOceanAtmosphere: (
    sunDirX: number,
    sunDirY: number,
    sunDirZ: number,
    sunColorHex: number,
    waveAmpScale: number,
    fresnelStrength: number,
    glitterStrength: number,
    foamStrength: number,
    whitecapStrength: number,
    shallowR: number,
    shallowG: number,
    shallowB: number,
    deepR: number,
    deepG: number,
    deepB: number
  ) => void;
  updateStage4Surfaces: (
    parallaxStrength: number,
    roomDepth: number,
    roomGlow: number,
    glassReflect: number,
    baseGrimeStrength: number,
    rainRippleStrength: number,
    puddleContrast: number,
    worldTime: number
  ) => void;
  dispose: () => void;
}

// Deterministic tileable 2D value noise (zero Math.random)
function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function tileNoise(u: number, v: number, period: number, seed: number): number {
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

  const n00 = hash2(ix0, iy0, seed);
  const n10 = hash2(ix1, iy0, seed);
  const n01 = hash2(ix0, iy1, seed);
  const n11 = hash2(ix1, iy1, seed);
  const nx0 = n00 + (n10 - n00) * sx;
  const nx1 = n01 + (n11 - n01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

function tileFbm(u: number, v: number, basePeriod: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let p = basePeriod;
  for (let o = 0; o < octaves; o++) {
    sum += tileNoise(u, v, p, seed + o * 31) * amp;
    norm += amp;
    amp *= 0.5;
    p *= 2;
  }
  return sum / norm;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable for procedural texture');
  return [c, ctx];
}

function finalizeCanvasTexture(
  canvas: HTMLCanvasElement,
  anisotropy: number,
  repeat = true,
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = Math.max(1, anisotropy);
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a scalar heightfield (0..1) into a seamless linear-space tangent Normal Map DataTexture.
 */
function buildNormalTexture(
  height: Float32Array,
  size: number,
  strength: number,
  anisotropy: number
): THREE.DataTexture {
  const data = new Uint8Array(size * size * 4);
  const sample = (x: number, y: number): number => {
    const sx = ((x % size) + size) % size;
    const sy = ((y % size) + size) % size;
    return height[sy * size + sx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const hL = sample(x - 1, y);
      const hR = sample(x + 1, y);
      const hD = sample(x, y - 1);
      const hU = sample(x, y + 1);
      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      const idx = (y * size + x) * 4;
      data[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = Math.max(1, anisotropy);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

interface RoadPbrSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
}

function createRealisticRoadTextures(horizontal: boolean, anisotropy: number): RoadPbrSet {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const [rc, rctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);

  const nSize = 256;
  const heightField = new Float32Array(nSize * nSize);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Coordinate across the road width (0..1) and along the road length
      const across = horizontal ? v : u;
      const along = horizontal ? u : v;

      const grain = tileFbm(u, v, 32, 3, 17);
      const macro = tileFbm(u, v, 6, 3, 41);
      const puddleField = tileFbm(u, v, 4, 3, 93);

      // Tire wear corridors at ~0.28 and ~0.72 across road width
      const wearL = Math.exp(-Math.pow((across - 0.28) / 0.11, 2));
      const wearR = Math.exp(-Math.pow((across - 0.72) / 0.11, 2));
      const tireWear = Math.max(wearL, wearR);

      // Rainwater puddles pool near shoulders & subtle low dips
      const shoulderBias = across < 0.16 || across > 0.84 ? 0.1 : 0;
      const puddleMask = Math.max(0, Math.min(1, (puddleField + shoulderBias - 0.56) * 5.2));

      // Realistic dark wet charcoal asphalt tone
      let lum = 26 + grain * 18 + (macro - 0.5) * 10 - tireWear * 6 - puddleMask * 9;
      // Hairline tar crack
      const crackNoise = Math.abs(tileNoise(along, across, 10, 77) - 0.5);
      if (crackNoise < 0.009) {
        lum -= 10;
      }

      const rCol = Math.max(10, Math.min(255, Math.round(lum * 0.94)));
      const gCol = Math.max(12, Math.min(255, Math.round(lum * 1.0)));
      const bCol = Math.max(15, Math.min(255, Math.round(lum * 1.1)));

      const idx = (y * size + x) * 4;
      img.data[idx] = rCol;
      img.data[idx + 1] = gCol;
      img.data[idx + 2] = bCol;
      img.data[idx + 3] = 255;

      // Roughness: puddles = 0.06 mirror gloss, tire wear = 0.44, aggregate asphalt = 0.78
      const baseRough = 0.78 - tireWear * 0.26 + (grain - 0.5) * 0.14;
      const rough = baseRough * (1 - puddleMask) + 0.06 * puddleMask;
      const rByte = Math.max(12, Math.min(245, Math.round(rough * 255)));
      rimg.data[idx] = rByte;
      rimg.data[idx + 1] = rByte;
      rimg.data[idx + 2] = rByte;
      rimg.data[idx + 3] = 255;

      // Downsample height for normal map (flatten inside puddles so puddles act as smooth water mirrors)
      if ((x & 1) === 0 && (y & 1) === 0) {
        const hIdx = (y >> 1) * nSize + (x >> 1);
        heightField[hIdx] = grain * (1 - puddleMask * 0.92);
      }
    }
  }

  ctx.putImageData(img, 0, 0);
  rctx.putImageData(rimg, 0, 0);

  // Realistic faded thermoplastic road markings (weathered slightly by monsoon traffic)
  const paintLine = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    // Painted lines are slightly smoother than bare stone aggregate
    rctx.fillStyle = '#888888';
    rctx.fillRect(x, y, w, h);
  };

  if (horizontal) {
    // Crisp weathered white shoulder lines
    paintLine(0, 22, size, 7, 'rgba(218, 226, 232, 0.72)');
    paintLine(0, size - 29, size, 7, 'rgba(218, 226, 232, 0.72)');
    // Double coastal amber center divider (broken dash)
    for (let x = 20; x < size; x += 128) {
      paintLine(x, size * 0.5 - 10, 68, 6, 'rgba(232, 174, 72, 0.85)');
      paintLine(x, size * 0.5 + 4, 68, 6, 'rgba(232, 174, 72, 0.85)');
    }
    // Subtle dark oil drip staining along lane centers
    ctx.fillStyle = 'rgba(6, 9, 14, 0.16)';
    ctx.fillRect(0, size * 0.25, size, 28);
    ctx.fillRect(0, size * 0.75 - 28, size, 28);
  } else {
    paintLine(22, 0, 7, size, 'rgba(218, 226, 232, 0.72)');
    paintLine(size - 29, 0, 7, size, 'rgba(218, 226, 232, 0.72)');
    for (let y = 20; y < size; y += 128) {
      paintLine(size * 0.5 - 10, y, 6, 68, 'rgba(232, 174, 72, 0.85)');
      paintLine(size * 0.5 + 4, y, 6, 68, 'rgba(232, 174, 72, 0.85)');
    }
    ctx.fillStyle = 'rgba(6, 9, 14, 0.16)';
    ctx.fillRect(size * 0.25, 0, 28, size);
    ctx.fillRect(size * 0.75 - 28, 0, 28, size);
  }

  return {
    map: finalizeCanvasTexture(c, anisotropy, true, true),
    roughnessMap: finalizeCanvasTexture(rc, anisotropy, true, false),
    normalMap: buildNormalTexture(heightField, nSize, 2.8, anisotropy),
  };
}

interface GroundPbrSet {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
}

function createGroundPbr(district: DistrictId, anisotropy: number): GroundPbrSet {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const [rc, rctx] = makeCanvas(size, size);
  const height = new Float32Array(size * size);

  const basePal = {
    coastal: { base: [104, 108, 96] as [number, number, number], alt: [92, 96, 86] as [number, number, number] },
    port: { base: [78, 84, 88] as [number, number, number], alt: [68, 74, 79] as [number, number, number] },
    bazaar: { base: [112, 92, 78] as [number, number, number], alt: [98, 80, 68] as [number, number, number] },
    urban: { base: [86, 82, 94] as [number, number, number], alt: [76, 72, 84] as [number, number, number] },
  };
  const palettes: Record<DistrictId, { base: [number, number, number]; alt: [number, number, number] }> = {
    george_town: basePal.bazaar,
    egmore: basePal.urban,
    nungambakkam: basePal.urban,
    mylapore: basePal.bazaar,
    santhome: basePal.coastal,
    marina: basePal.coastal,
    t_nagar: basePal.urban,
    teynampet: basePal.urban,
    anna_nagar: basePal.coastal,
    adyar: basePal.coastal,
    guindy: basePal.port,
    velachery: basePal.urban,
    omr: basePal.port,
    royapuram: basePal.port,
    harbour: basePal.port,
  };
  const pal = palettes[district];

  const img = ctx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);
  const tilePx = 32;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const tx = Math.floor(x / tilePx);
      const ty = Math.floor(y / tilePx);
      const lx = x % tilePx;
      const ly = y % tilePx;
      const isSeam = lx <= 1 || ly <= 1;

      const noise = tileFbm(u, v, 16, 3, 21 + district.length * 7);
      const damp = tileFbm(u, v, 4, 2, 53);
      const col = (tx + ty) % 2 === 0 ? pal.base : pal.alt;
      const shade = isSeam ? 0.56 : 0.86 + noise * 0.26 - (damp > 0.62 ? 0.14 : 0);

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.min(255, Math.round(col[0] * shade));
      img.data[idx + 1] = Math.min(255, Math.round(col[1] * shade));
      img.data[idx + 2] = Math.min(255, Math.round(col[2] * shade));
      img.data[idx + 3] = 255;

      const rough = isSeam ? 0.96 : damp > 0.62 ? 0.34 : 0.8 + (noise - 0.5) * 0.14;
      const rb = Math.round(Math.max(0.14, Math.min(0.98, rough)) * 255);
      rimg.data[idx] = rb;
      rimg.data[idx + 1] = rb;
      rimg.data[idx + 2] = rb;
      rimg.data[idx + 3] = 255;

      height[y * size + x] = isSeam ? 0.08 : 0.65 + noise * 0.35;
    }
  }

  ctx.putImageData(img, 0, 0);
  rctx.putImageData(rimg, 0, 0);

  return {
    map: finalizeCanvasTexture(c, anisotropy, true, true),
    roughnessMap: finalizeCanvasTexture(rc, anisotropy, true, false),
    normalMap: buildNormalTexture(height, size, 3.4, anisotropy),
  };
}

/**
 * 1987 Madras municipal flagstone sidewalk + weathered ochre/granite slabs & kerb trim.
 * Replaces sterile flat-grey sidewalks with crisp paving slab relief and tactile surface grit.
 */
function createSidewalkCurbPbr(anisotropy: number): GroundPbrSet {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const [rc, rctx] = makeCanvas(size, size);
  const height = new Float32Array(size * size);
  const img = ctx.createImageData(size, size);
  const rimg = rctx.createImageData(size, size);

  const slabW = 64;
  const slabH = 64;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const row = Math.floor(y / slabH);
    const offset = (row & 1) * (slabW >> 1);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const sx = (x + offset) % slabW;
      const sy = y % slabH;
      const colIdx = Math.floor((x + offset) / slabW);
      const isJoint = sx <= 2 || sy <= 2;
      const isBevel = !isJoint && (sx <= 4 || sy <= 4 || sx >= slabW - 2 || sy >= slabH - 2);

      const grain = tileFbm(u, v, 24, 3, 131);
      const stain = tileFbm(u, v, 6, 2, 197);
      const slabVar = ((colIdx * 17 + row * 31) % 5) * 4 - 8;

      // Warm weathered Madras concrete stone (never sterile clinical white)
      let rCol = 114 + slabVar + (grain - 0.5) * 20 - stain * 14;
      let gCol = 109 + slabVar + (grain - 0.5) * 19 - stain * 14;
      let bCol = 101 + slabVar + (grain - 0.5) * 18 - stain * 12;

      if (isJoint) {
        rCol *= 0.48;
        gCol *= 0.48;
        bCol *= 0.48;
      } else if (isBevel) {
        rCol *= 0.9;
        gCol *= 0.9;
        bCol *= 0.9;
      }

      const idx = (y * size + x) * 4;
      img.data[idx] = Math.max(24, Math.min(220, Math.round(rCol)));
      img.data[idx + 1] = Math.max(24, Math.min(220, Math.round(gCol)));
      img.data[idx + 2] = Math.max(24, Math.min(220, Math.round(bCol)));
      img.data[idx + 3] = 255;

      const rough = isJoint ? 0.96 : 0.84 + (grain - 0.5) * 0.12 - stain * 0.12;
      const rb = Math.round(Math.max(0.42, Math.min(0.98, rough)) * 255);
      rimg.data[idx] = rb;
      rimg.data[idx + 1] = rb;
      rimg.data[idx + 2] = rb;
      rimg.data[idx + 3] = 255;

      height[y * size + x] = isJoint ? 0.08 : isBevel ? 0.55 : 0.78 + grain * 0.22;
    }
  }

  ctx.putImageData(img, 0, 0);
  rctx.putImageData(rimg, 0, 0);

  return {
    map: finalizeCanvasTexture(c, anisotropy, true, true),
    roughnessMap: finalizeCanvasTexture(rc, anisotropy, true, false),
    normalMap: buildNormalTexture(height, size, 3.2, anisotropy),
  };
}

/**
 * 1987 Madras ground-floor commercial shopfront podium texture:
 * Plastered masonry pilasters, corrugated steel rolling shutters, wooden transom beams & weathered plinth.
 */
function createShopfrontPodiumPbr(anisotropy: number): GroundPbrSet {
  const size = 256;
  const [c, ctx] = makeCanvas(size, size);
  const [rc, rctx] = makeCanvas(size, size);
  const height = new Float32Array(size * size);

  // Base warm plastered masonry wall
  ctx.fillStyle = '#4a4642';
  ctx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#d4d4d4';
  rctx.fillRect(0, 0, size, size);
  height.fill(0.75);

  // Lower damp granite street plinth (bottom 22% of facade)
  ctx.fillStyle = '#2d3136';
  ctx.fillRect(0, 206, size, 50);
  // Upper lintel beam & terracotta signage frieze
  ctx.fillStyle = '#5c4e43';
  ctx.fillRect(0, 0, size, 34);
  ctx.fillStyle = '#24292e';
  ctx.fillRect(0, 34, size, 8);

  // Two commercial shop bays with corrugated steel rolling shutters & framed display doorways
  const bays = [16, 140];
  for (let b = 0; b < bays.length; b++) {
    const bx = bays[b];
    const bw = 100;
    const by = 48;
    const bh = 166;
    // Recessed dark frame
    ctx.fillStyle = '#1b2026';
    ctx.fillRect(bx - 4, by - 4, bw + 8, bh + 4);
    // Corrugated steel shutter (painted faded teal-grey or dusty blue-slate)
    ctx.fillStyle = b === 0 ? '#394c54' : '#4a433b';
    ctx.fillRect(bx, by, bw, bh);
    rctx.fillStyle = '#929292';
    rctx.fillRect(bx, by, bw, bh);

    // Horizontal corrugated shutter ribs
    for (let ry = by + 4; ry < by + bh; ry += 8) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(bx, ry, bw, 3);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.fillRect(bx, ry + 3, bw, 2);
      for (let py = ry; py < Math.min(size, ry + 8); py++) {
        const hv = py - ry < 3 ? 0.28 : 0.62;
        for (let px = bx; px < Math.min(size, bx + bw); px++) {
          height[py * size + px] = hv;
        }
      }
    }

    // Small glowing shop transom glass panel above shutter
    ctx.fillStyle = '#38464f';
    ctx.fillRect(bx + 6, by + 6, bw - 12, 16);
    ctx.fillStyle = '#6c7c85';
    ctx.fillRect(bx + 10, by + 10, bw - 20, 8);
  }

  return {
    map: finalizeCanvasTexture(c, anisotropy, true, true),
    roughnessMap: finalizeCanvasTexture(rc, anisotropy, true, false),
    normalMap: buildNormalTexture(height, size, 3.0, anisotropy),
  };
}

interface FacadePbrSet {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
}

function createRealisticFacadePbr(district: DistrictId, anisotropy: number): FacadePbrSet {
  const size = 512;
  const [c, ctx] = makeCanvas(size, size);
  const [ec, ectx] = makeCanvas(size, size);
  const [rc, rctx] = makeCanvas(size, size);
  const nSize = 256;
  const height = new Float32Array(nSize * nSize);

  const fp = {
    port: {
      wall: [72, 82, 90] as [number, number, number],
      ledge: '#333d45',
      frame: '#1a232b',
      warm: ['#ffcf86', '#f2a65a', '#ffe3a8'],
      cool: ['#8ee4f5', '#a9d6e5'],
    },
    bazaar: {
      wall: [132, 98, 84] as [number, number, number],
      ledge: '#5e453b',
      frame: '#2d211d',
      warm: ['#ffd27d', '#ffaf5f', '#ffe8ad'],
      cool: ['#e0c097', '#9fd3c7'],
    },
    urban: {
      wall: [84, 82, 102] as [number, number, number],
      ledge: '#3e3b52',
      frame: '#1d1c2b',
      warm: ['#ffd199', '#ff9ebc', '#ffe4b5'],
      cool: ['#70e4ff', '#b5d6ff'],
    },
    coastal: {
      wall: [152, 156, 150] as [number, number, number],
      ledge: '#757d7b',
      frame: '#2a373b',
      warm: ['#ffe0a3', '#ffd085', '#fff0c7'],
      cool: ['#b0e8f0', '#c7e3ed'],
    },
  };
  const palettes: Record<
    DistrictId,
    {
      wall: [number, number, number];
      ledge: string;
      frame: string;
      warm: string[];
      cool: string[];
    }
  > = {
    george_town: fp.bazaar,
    egmore: fp.urban,
    nungambakkam: fp.urban,
    mylapore: fp.bazaar,
    santhome: fp.coastal,
    marina: fp.coastal,
    t_nagar: fp.urban,
    teynampet: fp.urban,
    anna_nagar: fp.coastal,
    adyar: fp.coastal,
    guindy: fp.port,
    velachery: fp.urban,
    omr: fp.port,
    royapuram: fp.port,
    harbour: fp.port,
  };
  const pal = palettes[district];

  // Plaster / weathered concrete base with vertical monsoon rain streaks
  const baseImg = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const v = y / size;
      const plaster = tileFbm(u, v, 14, 3, 11 + district.length);
      const streak = tileNoise(u, v * 0.25, 24, 67);
      const grime = (v * 0.16) + (streak - 0.5) * 0.12;
      const mult = 0.86 + plaster * 0.22 - grime;
      const idx = (y * size + x) * 4;
      baseImg.data[idx] = Math.max(16, Math.min(240, Math.round(pal.wall[0] * mult)));
      baseImg.data[idx + 1] = Math.max(16, Math.min(240, Math.round(pal.wall[1] * mult)));
      baseImg.data[idx + 2] = Math.max(16, Math.min(240, Math.round(pal.wall[2] * mult)));
      baseImg.data[idx + 3] = 255;

      if ((x & 1) === 0 && (y & 1) === 0) {
        height[(y >> 1) * nSize + (x >> 1)] = 0.68 + plaster * 0.16;
      }
    }
  }
  ctx.putImageData(baseImg, 0, 0);

  // Emissive default black, roughness default matte concrete/plaster (~0.84)
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, size, size);
  rctx.fillStyle = '#d6d6d6';
  rctx.fillRect(0, 0, size, size);

  const rows = 4;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;

  const setHeightRect = (rx: number, ry: number, rw: number, rh: number, val: number) => {
    const x0 = Math.max(0, Math.floor(rx * 0.5));
    const y0 = Math.max(0, Math.floor(ry * 0.5));
    const x1 = Math.min(nSize, Math.ceil((rx + rw) * 0.5));
    const y1 = Math.min(nSize, Math.ceil((ry + rh) * 0.5));
    for (let py = y0; py < y1; py++) {
      for (let px = x0; px < x1; px++) {
        height[py * nSize + px] = val;
      }
    }
  };

  for (let r = 0; r < rows; r++) {
    const y0 = r * rowH;
    // Projecting concrete floor slab cornice + drop shadow under ledge
    ctx.fillStyle = pal.ledge;
    ctx.fillRect(0, y0, size, 12);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, y0, size, 3);
    ctx.fillStyle = 'rgba(0,0,0,0.28)';
    ctx.fillRect(0, y0 + 12, size, 7);
    setHeightRect(0, y0, size, 12, 0.98);

    for (let col = 0; col < cols; col++) {
      const x0 = col * colW;
      const wx = x0 + 22;
      const wy = y0 + 28;
      const ww = colW - 44;
      const wh = rowH - 48;

      // Exterior window concrete sill + lintel
      ctx.fillStyle = pal.ledge;
      ctx.fillRect(wx - 6, wy + wh + 2, ww + 12, 8);
      ctx.fillStyle = 'rgba(0,0,0,0.32)';
      ctx.fillRect(wx - 4, wy + wh + 10, ww + 8, 6);
      setHeightRect(wx - 6, wy + wh + 2, ww + 12, 8, 0.96);

      // Deep recessed window surround
      ctx.fillStyle = pal.frame;
      ctx.fillRect(wx - 4, wy - 4, ww + 8, wh + 8);
      setHeightRect(wx, wy, ww, wh, 0.14);

      // Glossy glass roughness
      rctx.fillStyle = '#181818';
      rctx.fillRect(wx, wy, ww, wh);

      const h = Math.imul(r * 37 + col * 19 + district.length * 29, 2654435761) >>> 0;
      const lit = (h % 100) < 56;
      const isWarm = ((h >>> 8) % 100) < 70;

      if (lit) {
        const list = isWarm ? pal.warm : pal.cool;
        const winCol = list[(h >>> 12) % list.length] ?? '#ffcf86';
        // Interior room vertical light gradient (ceiling lamp brighter at top)
        const g = ctx.createLinearGradient(wx, wy, wx, wy + wh);
        g.addColorStop(0, winCol);
        g.addColorStop(0.7, winCol);
        g.addColorStop(1, '#3b2c20');
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);

        ectx.fillStyle = g;
        ectx.fillRect(wx, wy, ww, wh);

        // Curtains / Venetian blinds silhouette
        const blindRatio = ((h >>> 16) % 4) * 0.12;
        if (blindRatio > 0) {
          ctx.fillStyle = 'rgba(12, 16, 22, 0.55)';
          ctx.fillRect(wx, wy, ww, wh * blindRatio);
          ectx.fillStyle = 'rgba(0, 0, 0, 0.65)';
          ectx.fillRect(wx, wy, ww, wh * blindRatio);
        }
      } else {
        // Reflective dark interior glass catching coastal sky tint
        const g = ctx.createLinearGradient(wx, wy, wx + ww, wy + wh);
        g.addColorStop(0, '#203242');
        g.addColorStop(0.45, '#13202b');
        g.addColorStop(1, '#0b121a');
        ctx.fillStyle = g;
        ctx.fillRect(wx, wy, ww, wh);
        // Subtle specular reflection diagonal
        ctx.fillStyle = 'rgba(170, 210, 235, 0.12)';
        ctx.beginPath();
        ctx.moveTo(wx + 4, wy + 4);
        ctx.lineTo(wx + ww * 0.58, wy + 4);
        ctx.lineTo(wx + 4, wy + wh * 0.55);
        ctx.closePath();
        ctx.fill();
      }

      // Window cross mullions
      ctx.fillStyle = pal.frame;
      ctx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
      ctx.fillRect(wx, wy + wh * 0.52, ww, 4);
      ectx.fillStyle = '#000000';
      ectx.fillRect(wx + ww * 0.5 - 2, wy, 4, wh);
      ectx.fillRect(wx, wy + wh * 0.52, ww, 4);
      setHeightRect(wx + ww * 0.5 - 2, wy, 4, wh, 0.42);
      setHeightRect(wx, wy + wh * 0.52, ww, 4, 0.42);
    }
  }

  return {
    map: finalizeCanvasTexture(c, anisotropy, true, true),
    emissiveMap: finalizeCanvasTexture(ec, anisotropy, true, true),
    roughnessMap: finalizeCanvasTexture(rc, anisotropy, true, false),
    normalMap: buildNormalTexture(height, nSize, 3.6, anisotropy),
  };
}

function createOceanNormalMap(anisotropy: number): THREE.DataTexture {
  const size = 256;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Overlapping ocean capillary wave swells
      const swell1 = Math.sin((u * 4 + v * 2) * Math.PI * 2) * 0.25;
      const swell2 = Math.sin((u * -3 + v * 5) * Math.PI * 2) * 0.2;
      const chop = tileFbm(u, v, 8, 4, 307) * 0.55;
      height[y * size + x] = 0.5 + swell1 + swell2 + (chop - 0.5);
    }
  }
  return buildNormalTexture(height, size, 2.4, anisotropy);
}

function createCrosswalkTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = 'rgba(226, 232, 238, 0.72)';
  for (let y = 18; y < 240; y += 44) {
    ctx.fillRect(28, y, 200, 24);
  }
  return finalizeCanvasTexture(c, anisotropy, false, true);
}

function createRadialTexture(
  innerColor: string,
  midColor: string,
  outerColor: string,
  size = 128
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(size, size);
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, size * 0.04, half, half, half - 2);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.5, midColor);
  grad.addColorStop(1, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createRippleRingTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  ctx.clearRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(200, 235, 255, 0.75)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(64, 64, 48, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(200, 235, 255, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(64, 64, 30, 0, Math.PI * 2);
  ctx.stroke();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Woven cotton/linen fabric folds & subtle micro-weave normal map for Madras outfits
 * (shirts, lungis, sarees, bush-shirts, khaki uniforms). Linear space (NoColorSpace).
 */
export function createClothNormalMap(anisotropy = 4): THREE.DataTexture {
  const size = 128;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Fine warp/weft linen weave + broader draped fabric creases
      const warp = Math.sin(u * Math.PI * 2 * 32) * 0.14;
      const weft = Math.sin(v * Math.PI * 2 * 32) * 0.14;
      const drape = Math.sin((u * 3 + Math.sin(v * Math.PI * 2) * 0.35) * Math.PI * 2) * 0.28;
      const noise = (tileFbm(u, v, 8, 3, 419) - 0.5) * 0.32;
      height[y * size + x] = 0.5 + warp + weft + drape + noise;
    }
  }
  const tex = buildNormalTexture(height, size, 1.85, anisotropy);
  tex.colorSpace = THREE.NoColorSpace;
  tex.repeat.set(2.5, 2.5);
  return tex;
}

/**
 * Subtle automotive metallic clearcoat paint flake micro-normal map.
 */
export function createCarFlakeNormalMap(anisotropy = 4): THREE.DataTexture {
  const size = 128;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Deterministic fine metallic flake sparkle
      const flake = hash2(x, y, 881);
      const smooth = tileNoise(x / size, y / size, 16, 211);
      height[y * size + x] = 0.5 + (flake - 0.5) * 0.22 + (smooth - 0.5) * 0.14;
    }
  }
  const tex = buildNormalTexture(height, size, 0.42, anisotropy);
  tex.colorSpace = THREE.NoColorSpace;
  tex.repeat.set(6, 6);
  return tex;
}

/**
 * Car wear & monsoon road-grime roughness map: glossy upper panels (low roughness),
 * slightly dusty/weathered lower sills & wheel arches (higher roughness).
 */
export function createCarWearRoughnessMap(anisotropy = 4): THREE.CanvasTexture {
  const size = 128;
  const [c, ctx] = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    const v = y / size; // 0 = top, 1 = bottom road splash zone
    const lowerSplash = Math.max(0, (v - 0.52) / 0.48);
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const grime = tileFbm(u, v, 10, 3, 557);
      const rough = Math.min(0.96, 0.26 + lowerSplash * (0.34 + grime * 0.28) + (grime - 0.5) * 0.08);
      const byte = Math.max(18, Math.min(248, Math.round(rough * 255)));
      const idx = (y * size + x) * 4;
      img.data[idx] = byte;
      img.data[idx + 1] = byte;
      img.data[idx + 2] = byte;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = finalizeCanvasTexture(c, anisotropy, true, false);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

/**
 * Radial tire rubber tread normal map with circumferential rain grooves and angled sipes.
 */
export function createTireTreadNormalMap(anisotropy = 4): THREE.DataTexture {
  const size = 128;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // 3 deep rain channels + chevron tread lugs
      const channel1 = Math.abs(v - 0.28) < 0.045 ? -0.42 : 0;
      const channel2 = Math.abs(v - 0.5) < 0.045 ? -0.45 : 0;
      const channel3 = Math.abs(v - 0.72) < 0.045 ? -0.42 : 0;
      const lug = Math.sin((u * 20 + Math.abs(v - 0.5) * 8) * Math.PI * 2) > 0.15 ? 0.24 : -0.18;
      const grain = (hash2(x, y, 733) - 0.5) * 0.08;
      height[y * size + x] = 0.5 + channel1 + channel2 + channel3 + lug + grain;
    }
  }
  const tex = buildNormalTexture(height, size, 2.4, anisotropy);
  tex.colorSpace = THREE.NoColorSpace;
  tex.repeat.set(3, 1);
  return tex;
}

/**
 * Generates an authentic 1987 Tamil Nadu / Madras number plate canvas texture
 * (white-on-black / black-on-white private or black-on-yellow commercial).
 */
export function createTnNumberPlateTexture(
  plateText: string,
  isCommercial = false,
  anisotropy = 4
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(160, 40);
  // Plate backing
  ctx.fillStyle = isCommercial ? '#e6b422' : '#eef2f5';
  ctx.fillRect(0, 0, 160, 40);
  // Pressed aluminum dark border
  ctx.strokeStyle = '#181c22';
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, 156, 36);
  // Subtle corner bolts
  ctx.fillStyle = '#4c545c';
  ctx.fillRect(8, 18, 4, 4);
  ctx.fillRect(148, 18, 4, 4);
  // Crisp embossed plate lettering (e.g. "TN 01 A 1987")
  ctx.fillStyle = '#111418';
  ctx.font = '700 21px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(plateText, 80, 21, 134);
  return finalizeCanvasTexture(c, anisotropy, false, true);
}

function paintRealisticSky(canvas: HTMLCanvasElement, clockHours: number, wetness: number): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const hPx = canvas.height;
  const h = ((clockHours % 24) + 24) % 24;

  // Physically grounded atmospheric scattering gradients for tropical Bay of Bengal coast
  let zenith = '#040812';
  let upper = '#0c1629';
  let horizon = '#222b44';
  let haze = '#121c2c';
  let cloudLit = 'rgba(130, 118, 150, 0.24)';
  let cloudDark = 'rgba(12, 18, 30, 0.52)';
  let sunColor = '#fff0d4';
  let sunGlow = 'rgba(255, 195, 120, 0.45)';
  let sunAlt = 0.24; // vertical normalized height (0.5 = horizon, 0.0 = zenith)
  let isNight = false;

  if (h >= 5.2 && h < 7.8) {
    // Golden coastal dawn
    zenith = '#162747';
    upper = '#4a4a6e';
    horizon = '#f08b5c';
    haze = '#4a3742';
    cloudLit = 'rgba(255, 168, 115, 0.42)';
    cloudDark = 'rgba(46, 38, 62, 0.48)';
    sunColor = '#ffe4ad';
    sunGlow = 'rgba(255, 148, 86, 0.58)';
    sunAlt = 0.46 - ((h - 5.2) / 2.6) * 0.14;
  } else if (h >= 7.8 && h < 16.5) {
    // Humid tropical monsoon day
    const overcast = Math.max(0, Math.min(1, wetness));
    zenith = overcast > 0.6 ? '#2a4157' : '#1b5891';
    upper = overcast > 0.6 ? '#536c82' : '#4a8ec2';
    horizon = overcast > 0.6 ? '#8ea5b5' : '#b7d7e6';
    haze = '#556e7f';
    cloudLit = 'rgba(235, 244, 250, 0.52)';
    cloudDark = 'rgba(72, 92, 112, 0.45)';
    sunColor = '#fff9e6';
    sunGlow = 'rgba(255, 245, 210, 0.4)';
    sunAlt = 0.22 + Math.abs((h - 12.2) / 5) * 0.14;
  } else if (h >= 16.5 && h < 19.6) {
    // Cinematic tropical sunset (burnt amber, rose-violet, deep slate)
    zenith = '#131b38';
    upper = '#4d3257';
    horizon = '#e86f58';
    haze = '#3d2538';
    cloudLit = 'rgba(255, 134, 96, 0.48)';
    cloudDark = 'rgba(35, 26, 48, 0.55)';
    sunColor = '#ffd08a';
    sunGlow = 'rgba(255, 102, 74, 0.62)';
    sunAlt = 0.34 + ((h - 16.5) / 3.1) * 0.15;
  } else {
    // Realistic humid coastal night with faint city sodium skyglow on horizon
    isNight = true;
    zenith = '#03060e';
    upper = '#091224';
    horizon = '#1d273d';
    haze = '#0b1422';
    cloudLit = 'rgba(78, 92, 125, 0.22)';
    cloudDark = 'rgba(6, 10, 18, 0.65)';
    sunColor = '#dcecff';
    sunGlow = 'rgba(155, 198, 255, 0.28)';
    sunAlt = 0.28;
  }

  const grad = ctx.createLinearGradient(0, 0, 0, hPx);
  grad.addColorStop(0.0, zenith);
  grad.addColorStop(0.36, upper);
  grad.addColorStop(0.51, horizon);
  grad.addColorStop(0.60, haze);
  grad.addColorStop(1.0, '#040912');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, hPx);

  // Subtle realistic stars at night
  if (isNight) {
    for (let i = 0; i < 220; i++) {
      const sx = (i * 197 + 41) % w;
      const sy = (i * 89 + 17) % Math.floor(hPx * 0.44);
      const bright = 0.25 + ((i * 37) % 10) * 0.065;
      ctx.fillStyle = `rgba(225, 240, 255, ${bright.toFixed(2)})`;
      const sz = i % 7 === 0 ? 2 : 1.2;
      ctx.fillRect(sx, sy, sz, sz);
    }
  }

  // Sun / Moon disc & Mie atmospheric scattering glow
  const sunX = w * (isNight ? 0.28 : 0.72);
  const sunY = hPx * sunAlt;
  const glowR = isNight ? 95 : 175;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, glowR);
  halo.addColorStop(0, sunColor);
  halo.addColorStop(0.16, sunGlow);
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.fillRect(sunX - glowR, sunY - glowR, glowR * 2, glowR * 2);

  ctx.fillStyle = sunColor;
  ctx.beginPath();
  ctx.arc(sunX, sunY, isNight ? 11 : 16, 0, Math.PI * 2);
  ctx.fill();

  // Layered realistic coastal monsoon cloud deck
  for (let i = 0; i < 42; i++) {
    const cx = ((i * 173 + 50) % (w + 160)) - 80;
    const cy = hPx * (0.14 + ((i * 47) % 34) * 0.01);
    const cw = 90 + ((i * 59) % 160);
    const ch = 16 + ((i * 23) % 24);
    ctx.fillStyle = cloudDark;
    ctx.beginPath();
    ctx.ellipse(cx, cy, cw, ch, 0, 0, Math.PI * 2);
    ctx.fill();
    // Lit underside edge from horizon / sunset / city glow
    ctx.fillStyle = cloudLit;
    ctx.beginPath();
    ctx.ellipse(cx + 6, cy + ch * 0.35, cw * 0.84, ch * 0.45, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

export function createThreeMaterialLibrary(maxAnisotropy: number): ThreeMaterialLibrary {
  const disposableTextures: THREE.Texture[] = [];
  const disposableMaterials: THREE.Material[] = [];

  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposableTextures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposableMaterials.push(m);
    return m;
  };

  // 1. Wet Monsoon Roads (Albedo + Roughness/Puddle Map + Normal Map + Clearcoat)
  const roadH = createRealisticRoadTextures(true, maxAnisotropy);
  const roadV = createRealisticRoadTextures(false, maxAnisotropy);
  trackTex(roadH.map);
  trackTex(roadH.roughnessMap);
  trackTex(roadH.normalMap);
  trackTex(roadV.map);
  trackTex(roadV.roughnessMap);
  trackTex(roadV.normalMap);

  const stage4Uniforms = createStage4SurfaceUniforms();

  const roadMatH = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: roadH.map,
      roughnessMap: roadH.roughnessMap,
      normalMap: roadH.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.72,
      metalness: 0.08,
      clearcoat: 0.20,
      clearcoatRoughness: 0.34,
      clearcoatRoughnessMap: roadH.roughnessMap,
      envMapIntensity: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  patchRoadMicroDetail(roadMatH, stage4Uniforms);

  const roadMatV = trackMat(
    new THREE.MeshPhysicalMaterial({
      map: roadV.map,
      roughnessMap: roadV.roughnessMap,
      normalMap: roadV.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.72,
      metalness: 0.08,
      clearcoat: 0.20,
      clearcoatRoughness: 0.34,
      clearcoatRoughnessMap: roadV.roughnessMap,
      envMapIntensity: 0.45,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  patchRoadMicroDetail(roadMatV, stage4Uniforms);

  const crosswalkTex = trackTex(createCrosswalkTexture(maxAnisotropy));
  const crosswalkMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: crosswalkTex,
      transparent: true,
      opacity: 0.86,
      roughness: 0.6,
      metalness: 0.05,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );

  const sidewalkPbr = createSidewalkCurbPbr(maxAnisotropy);
  trackTex(sidewalkPbr.map);
  trackTex(sidewalkPbr.roughnessMap);
  trackTex(sidewalkPbr.normalMap);
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: sidewalkPbr.map,
      roughnessMap: sidewalkPbr.roughnessMap,
      normalMap: sidewalkPbr.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.45,
    })
  );
  const seawallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x525d66,
      roughness: 0.88,
      metalness: 0.05,
    })
  );
  const sandMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x8f7d63,
      roughness: 0.92,
      metalness: 0.02,
    })
  );
  const podiumPbr = createShopfrontPodiumPbr(maxAnisotropy);
  trackTex(podiumPbr.map);
  trackTex(podiumPbr.roughnessMap);
  trackTex(podiumPbr.normalMap);
  const podiumMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: podiumPbr.map,
      roughnessMap: podiumPbr.roughnessMap,
      normalMap: podiumPbr.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.78,
      metalness: 0.12,
      envMapIntensity: 0.55,
    })
  );
  const concreteDetailMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x67727c,
      roughness: 0.84,
      metalness: 0.06,
      envMapIntensity: 0.45,
    })
  );

  // 2. Realistic Coastal Ocean (Stage 3: Bay of Bengal depth tinting, Fresnel sheen, sun/moon glitter & monsoon surf)
  const oceanNormal = trackTex(createOceanNormalMap(maxAnisotropy));
  oceanNormal.repeat.set(95, 95);
  const oceanTimeUniform = { value: 0 };
  const oceanWindUniform = { value: 1.0 };
  const oceanSunDirUniform = { value: new THREE.Vector3(0.4, 0.65, 0.55) };
  const oceanSunColorUniform = { value: new THREE.Color(0xffe7c4) };
  const oceanShallowColorUniform = { value: new THREE.Color(0.045, 0.24, 0.27) };
  const oceanDeepColorUniform = { value: new THREE.Color(0.015, 0.065, 0.14) };
  // x: fresnelStrength, y: glitterStrength, z: foamStrength, w: whitecapStrength
  const oceanFxUniform = { value: new THREE.Vector4(0.55, 0.65, 0.52, 0.14) };

  const oceanMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      normalMap: oceanNormal,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.12,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      reflectivity: 0.92,
      envMapIntensity: 1.65,
    })
  );
  oceanMat.onBeforeCompile = (shader) => {
    shader.uniforms.uOceanTime = oceanTimeUniform;
    shader.uniforms.uOceanWind = oceanWindUniform;
    shader.uniforms.uOceanSunDir = oceanSunDirUniform;
    shader.uniforms.uOceanSunColor = oceanSunColorUniform;
    shader.uniforms.uOceanShallowColor = oceanShallowColorUniform;
    shader.uniforms.uOceanDeepColor = oceanDeepColorUniform;
    shader.uniforms.uOceanFx = oceanFxUniform;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uOceanTime;
         uniform float uOceanWind;
         varying vec3 vOceanWorldPos;
         varying float vOceanWaveHeight;`
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wpOcean = modelMatrix * vec4(transformed, 1.0);
         float dEastV = max(0.0, wpOcean.x - 4148.0);
         float dSouthV = max(0.0, wpOcean.z - 3310.0);
         float cDistV = min(
           mix(999.0, dSouthV, step(wpOcean.x, 4210.0)),
           mix(999.0, dEastV, step(wpOcean.z, 3380.0))
         );
         float shoreDamp = mix(0.28, 1.0, smoothstep(0.0, 140.0, cDistV));
         float wave = (
           sin(wpOcean.x * 0.014 + uOceanTime * 1.45) * 1.15
           + cos(wpOcean.z * 0.018 - uOceanTime * 1.15) * 0.95
           + sin((wpOcean.x * 0.72 + wpOcean.z * 0.69) * 0.011 + uOceanTime * 0.92) * 0.78
           + cos((wpOcean.x * 0.55 - wpOcean.z * 0.83) * 0.026 + uOceanTime * 2.05) * 0.34
         ) * uOceanWind * shoreDamp;
         transformed.y += wave;
         vOceanWaveHeight = wave;
         vOceanWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uOceanTime;
         uniform float uOceanWind;
         uniform vec3 uOceanSunDir;
         uniform vec3 uOceanSunColor;
         uniform vec3 uOceanShallowColor;
         uniform vec3 uOceanDeepColor;
         uniform vec4 uOceanFx;
         varying vec3 vOceanWorldPos;
         varying float vOceanWaveHeight;`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         float oDistEast = max(0.0, vOceanWorldPos.x - 4148.0);
         float oDistSouth = max(0.0, vOceanWorldPos.z - 3310.0);
         float oInLandX = step(vOceanWorldPos.x, 4210.0);
         float oInLandZ = step(vOceanWorldPos.z, 3380.0);
         float oCoastDist = min(
           mix(999.0, oDistSouth, oInLandX),
           mix(999.0, oDistEast, oInLandZ)
         );
         float oDepthT = smoothstep(14.0, 210.0, oCoastDist);
         diffuseColor.rgb = mix(uOceanShallowColor, uOceanDeepColor, oDepthT);`
      )
      .replace(
        '#include <dithering_fragment>',
        `// Stage 3 Bay of Bengal Fresnel sheen, animated sun/moon glitter & multi-band shoreline surf
         vec3 oRawView = cameraPosition - vOceanWorldPos;
         float oViewLen = length(oRawView);
         vec3 oViewVec = oViewLen > 1e-4 ? (oRawView / oViewLen) : vec3(0.0, 1.0, 0.0);
         float oRipX = sin(vOceanWorldPos.x * 0.085 + uOceanTime * 2.2) * cos(vOceanWorldPos.z * 0.07 - uOceanTime * 1.6);
         float oRipZ = cos(vOceanWorldPos.x * 0.065 - uOceanTime * 1.8) * sin(vOceanWorldPos.z * 0.095 + uOceanTime * 2.4);
         vec3 oMicroN = normalize(vec3(oRipX * 0.09 * uOceanWind, 1.0, oRipZ * 0.09 * uOceanWind));

         // Grazing-angle Schlick Fresnel horizon reflection tint
         float oFresnelTerm = max(1e-4, 1.0 - max(0.0, dot(oViewVec, oMicroN)));
         float oFresnel = pow(oFresnelTerm, 4.0) * uOceanFx.x;
         vec3 oHorizonGlow = mix(vec3(0.12, 0.24, 0.36), uOceanSunColor * 0.85, 0.45);
         gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb + oHorizonGlow * 0.42, clamp(oFresnel, 0.0, 0.78));

         // Sun / Moon specular glitter path across capillary ripples
         float oSunLen = length(uOceanSunDir);
         vec3 oSunN = oSunLen > 1e-4 ? (uOceanSunDir / oSunLen) : vec3(0.0, 1.0, 0.0);
         vec3 oHalfRaw = oSunN + oViewVec;
         float oHalfLen = length(oHalfRaw);
         vec3 oHalfVec = oHalfLen > 1e-4 ? (oHalfRaw / oHalfLen) : vec3(0.0, 1.0, 0.0);
         float oSpecCore = pow(max(1e-4, dot(oMicroN, oHalfVec)), 72.0);
         float oSparkle = 0.65 + 0.35 * sin(vOceanWorldPos.x * 0.16 + uOceanTime * 3.8 + oRipZ * 4.0);
         gl_FragColor.rgb += uOceanSunColor * oSpecCore * oSparkle * uOceanFx.y * 1.35;

         // Multi-layered breaking shoreline surf foam along Marina Beach & Harbour Row
         float oSurf1 = sin(oCoastDist * 0.25 - uOceanTime * 2.75 + sin(vOceanWorldPos.x * 0.032) * 2.1);
         float oSurf2 = sin(oCoastDist * 0.46 - uOceanTime * 3.6 + cos(vOceanWorldPos.z * 0.04) * 1.6);
         float oShoreFoam = smoothstep(64.0, 0.0, oCoastDist)
           * (smoothstep(0.18, 0.86, oSurf1) * 0.7 + smoothstep(0.35, 0.92, oSurf2) * 0.35)
           * uOceanFx.z;
         // Offshore monsoon wind whitecaps on high wave crests
         float oWhitecap = smoothstep(1.35, 2.55, vOceanWaveHeight)
           * smoothstep(0.15, 0.85, oRipX * 0.5 + 0.5)
           * uOceanFx.w;
         float oTotalFoam = clamp(oShoreFoam + oWhitecap, 0.0, 0.82);
         vec3 oFoamCol = mix(vec3(0.52, 0.68, 0.76), vec3(0.84, 0.92, 0.95), 0.55);
         gl_FragColor.rgb = mix(gl_FragColor.rgb, oFoamCol, oTotalFoam);
         if (!(gl_FragColor.r >= -64000.0 && gl_FragColor.r <= 64000.0) || !(gl_FragColor.g >= -64000.0 && gl_FragColor.g <= 64000.0) || !(gl_FragColor.b >= -64000.0 && gl_FragColor.b <= 64000.0)) {
           gl_FragColor.rgb = vec3(0.03, 0.08, 0.14);
         }
         #include <dithering_fragment>`
      );
  };

  // 3. District Sidewalks, Rooftops, and Multi-Map Architectural Facades
  const districts: DistrictId[] = [
    'george_town', 'egmore', 'nungambakkam', 'mylapore', 'santhome',
    'marina', 't_nagar', 'teynampet', 'anna_nagar', 'adyar',
    'guindy', 'velachery', 'omr', 'royapuram', 'harbour',
  ];
  const groundMats = {} as Record<DistrictId, THREE.MeshStandardMaterial>;
  const roofMats = {} as Record<DistrictId, THREE.MeshStandardMaterial>;
  const facadeMats = {} as Record<DistrictId, THREE.MeshStandardMaterial>;

  const roofHex: Record<DistrictId, number> = {
    george_town: 0x544540,
    egmore: 0x3b3a4a,
    nungambakkam: 0x3b3a4a,
    mylapore: 0x544540,
    santhome: 0x4b5452,
    marina: 0x4b5452,
    t_nagar: 0x3b3a4a,
    teynampet: 0x3b3a4a,
    anna_nagar: 0x4b5452,
    adyar: 0x4b5452,
    guindy: 0x38414a,
    velachery: 0x3b3a4a,
    omr: 0x38414a,
    royapuram: 0x38414a,
    harbour: 0x38414a,
  };

  for (const d of districts) {
    const gSet = createGroundPbr(d, maxAnisotropy);
    trackTex(gSet.map);
    trackTex(gSet.roughnessMap);
    trackTex(gSet.normalMap);
    gSet.map.repeat.set(28, 28);
    gSet.roughnessMap.repeat.set(28, 28);
    gSet.normalMap.repeat.set(28, 28);

    groundMats[d] = trackMat(
      new THREE.MeshStandardMaterial({
        map: gSet.map,
        roughnessMap: gSet.roughnessMap,
        normalMap: gSet.normalMap,
        normalScale: new THREE.Vector2(0.75, 0.75),
        roughness: 0.82,
        metalness: 0.05,
      })
    );

    roofMats[d] = trackMat(
      new THREE.MeshStandardMaterial({
        color: roofHex[d],
        normalMap: gSet.normalMap,
        normalScale: new THREE.Vector2(0.4, 0.4),
        roughness: 0.88,
        metalness: 0.05,
      })
    );

    const fac = createRealisticFacadePbr(d, maxAnisotropy);
    trackTex(fac.map);
    trackTex(fac.emissiveMap);
    trackTex(fac.roughnessMap);
    trackTex(fac.normalMap);
    facadeMats[d] = trackMat(
      new THREE.MeshStandardMaterial({
        map: fac.map,
        emissive: 0xffffff,
        emissiveMap: fac.emissiveMap,
        emissiveIntensity: 0.9,
        roughnessMap: fac.roughnessMap,
        normalMap: fac.normalMap,
        normalScale: new THREE.Vector2(1.0, 1.0),
        roughness: 0.85,
        metalness: 0.14,
      })
    );
    patchFacadeInteriorParallax(facadeMats[d], stage4Uniforms);
  }

  const [skyCanvas] = makeCanvas(1024, 512);
  paintRealisticSky(skyCanvas, 22, 0.65);
  const skyTexture = trackTex(new THREE.CanvasTexture(skyCanvas));
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  skyTexture.needsUpdate = true;

  const contactShadowTex = trackTex(
    createRadialTexture('rgba(2, 4, 8, 0.82)', 'rgba(2, 4, 8, 0.42)', 'rgba(2, 4, 8, 0)')
  );
  const glowSpriteTex = trackTex(
    createRadialTexture('rgba(255, 255, 255, 0.95)', 'rgba(255, 240, 210, 0.35)', 'rgba(255, 240, 210, 0)')
  );
  const smokeTex = trackTex(
    createRadialTexture('rgba(200, 206, 214, 0.75)', 'rgba(130, 138, 148, 0.38)', 'rgba(90, 96, 104, 0)')
  );
  const lampPoolTex = trackTex(
    createRadialTexture('rgba(255, 215, 145, 0.62)', 'rgba(255, 178, 92, 0.22)', 'rgba(255, 150, 60, 0)')
  );
  const rippleTex = trackTex(createRippleRingTexture());
  const clothNormalMap = trackTex(createClothNormalMap(maxAnisotropy));
  const carFlakeNormalMap = trackTex(createCarFlakeNormalMap(maxAnisotropy));
  const carWearRoughnessMap = trackTex(createCarWearRoughnessMap(maxAnisotropy));
  const tireTreadNormalMap = trackTex(createTireTreadNormalMap(maxAnisotropy));
  const plateTexCache = new Map<string, THREE.CanvasTexture>();

  const getOrCreateTnPlate = (plateText: string, isCommercial = false): THREE.CanvasTexture => {
    const key = `${isCommercial ? 'C' : 'P'}_${plateText}`;
    const existing = plateTexCache.get(key);
    if (existing) return existing;
    const created = trackTex(createTnNumberPlateTexture(plateText, isCommercial, maxAnisotropy));
    plateTexCache.set(key, created);
    return created;
  };

  const createNeonSignTexture = (
    text: string,
    subText: string | undefined,
    color: string
  ): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(512, 128);
    // Dark weathered metal lightbox cabinet
    ctx.fillStyle = '#090e14';
    ctx.fillRect(0, 0, 512, 128);

    // Subtle horizontal louver grille lines
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let y = 10; y < 120; y += 8) {
      ctx.fillRect(8, y, 496, 2);
    }

    // Outer glowing neon glass tube border with realistic core bloom
    ctx.shadowColor = color;
    ctx.shadowBlur = 18;
    ctx.strokeStyle = color;
    ctx.lineWidth = 6;
    ctx.strokeRect(10, 10, 492, 108);

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(10, 10, 492, 108);

    // Main title lettering with luminous hot center
    ctx.font = '700 36px "Silkscreen", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    ctx.fillText(text, 256, subText ? 48 : 64, 460);

    ctx.shadowBlur = 4;
    ctx.fillStyle = 'rgba(255, 252, 245, 0.78)';
    ctx.fillText(text, 256, subText ? 48 : 64, 460);

    if (subText) {
      ctx.shadowBlur = 8;
      ctx.fillStyle = '#e8f1f5';
      ctx.font = '600 22px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(subText, 256, 94, 460);
    }
    ctx.shadowBlur = 0;

    return trackTex(finalizeCanvasTexture(c, maxAnisotropy, false, true));
  };

  let lastSkyKey = '';

  const updateEnvironmentMaterials = (
    wetness: number,
    nightStrength: number,
    worldTime: number,
    clockHours: number
  ): void => {
    const wet = Math.max(0, Math.min(1, wetness));
    // Wet monsoon roads turn slick inside puddles while staying dark charcoal under sky & lamps
    const roadRough = 0.86 - wet * 0.40;
    roadMatH.roughness = roadRough;
    roadMatV.roughness = roadRough;
    roadMatH.clearcoat = 0.06 + wet * 0.46;
    roadMatV.clearcoat = 0.06 + wet * 0.46;
    roadMatH.envMapIntensity = 0.28 + wet * 0.40;
    roadMatV.envMapIntensity = 0.28 + wet * 0.40;

    // Animated coastal ocean waves & normal drift
    oceanTimeUniform.value = worldTime;
    oceanNormal.offset.x = (worldTime * 0.018) % 1;
    oceanNormal.offset.y = (worldTime * 0.011 + Math.sin(worldTime * 0.3) * 0.015) % 1;

    // Window emissive glow stays practically off in daylight and ramps smoothly at dusk & night without clipping white
    const nightNorm = Math.max(0, Math.min(1, (nightStrength - 0.22) / 0.78));
    const winGlow = 0.015 + nightNorm * nightNorm * 0.86;
    for (const d of districts) {
      facadeMats[d].emissiveIntensity = winGlow;
    }

    // Repaint atmospheric sky when time-of-day or wetness bucket changes
    const hourBucket = Math.floor((((clockHours % 24) + 24) % 24) * 3);
    const wetBucket = wet > 0.55 ? 1 : 0;
    const key = `${hourBucket}_${wetBucket}`;
    if (key !== lastSkyKey) {
      lastSkyKey = key;
      paintRealisticSky(skyCanvas, clockHours, wet);
      skyTexture.needsUpdate = true;
    }
  };

  const updateOceanAtmosphere = (
    sunDirX: number,
    sunDirY: number,
    sunDirZ: number,
    sunColorHex: number,
    waveAmpScale: number,
    fresnelStrength: number,
    glitterStrength: number,
    foamStrength: number,
    whitecapStrength: number,
    shallowR: number,
    shallowG: number,
    shallowB: number,
    deepR: number,
    deepG: number,
    deepB: number
  ): void => {
    oceanWindUniform.value = waveAmpScale;
    oceanSunDirUniform.value.set(sunDirX, sunDirY, sunDirZ).normalize();
    oceanSunColorUniform.value.setHex(sunColorHex);
    oceanShallowColorUniform.value.setRGB(shallowR, shallowG, shallowB);
    oceanDeepColorUniform.value.setRGB(deepR, deepG, deepB);
    oceanFxUniform.value.set(fresnelStrength, glitterStrength, foamStrength, whitecapStrength);
  };

  const updateStage4Surfaces = (
    parallaxStrength: number,
    roomDepth: number,
    roomGlow: number,
    glassReflect: number,
    baseGrimeStrength: number,
    rainRippleStrength: number,
    puddleContrast: number,
    worldTime: number
  ): void => {
    stage4Uniforms.uParParams.value.set(parallaxStrength, roomDepth, roomGlow, glassReflect);
    stage4Uniforms.uParGrime.value = baseGrimeStrength;
    stage4Uniforms.uMicroRoad.value.set(rainRippleStrength, puddleContrast, worldTime);
  };

  const dispose = (): void => {
    for (const t of disposableTextures) t.dispose();
    for (const m of disposableMaterials) m.dispose();
  };

  return {
    roadMatH,
    roadMatV,
    crosswalkMat,
    curbMat,
    seawallMat,
    sandMat,
    oceanMat,
    podiumMat,
    concreteDetailMat,
    groundMats,
    roofMats,
    facadeMats,
    skyTexture,
    contactShadowTex,
    glowSpriteTex,
    smokeTex,
    rippleTex,
    lampPoolTex,
    clothNormalMap,
    carFlakeNormalMap,
    carWearRoughnessMap,
    tireTreadNormalMap,
    createNeonSignTexture,
    createTnNumberPlateTexture: getOrCreateTnPlate,
    updateEnvironmentMaterials,
    updateOceanAtmosphere,
    updateStage4Surfaces,
    dispose,
  };
}
