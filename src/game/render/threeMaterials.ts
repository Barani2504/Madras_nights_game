import * as THREE from 'three';
import type { DistrictId } from '../types';

export interface FacadeMaterialPair {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
}

export interface ThreeMaterialLibrary {
  roadMatH: THREE.MeshStandardMaterial;
  roadMatV: THREE.MeshStandardMaterial;
  curbMat: THREE.MeshStandardMaterial;
  seawallMat: THREE.MeshStandardMaterial;
  oceanMat: THREE.MeshStandardMaterial;
  groundMats: Record<DistrictId, THREE.MeshStandardMaterial>;
  roofMats: Record<DistrictId, THREE.MeshStandardMaterial>;
  facadeMats: Record<DistrictId, THREE.MeshStandardMaterial>;
  skyTexture: THREE.CanvasTexture;
  contactShadowTex: THREE.CanvasTexture;
  glowSpriteTex: THREE.CanvasTexture;
  createNeonSignTexture: (text: string, subText: string | undefined, color: string) => THREE.CanvasTexture;
  updateEnvironmentMaterials: (wetness: number, nightStrength: number, worldTime: number, clockHours: number) => void;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable for procedural texture');
  return [c, ctx];
}

function finalizeTexture(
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

function createRoadTexture(horizontal: boolean, anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  // Dark monsoon asphalt base
  ctx.fillStyle = '#151d26';
  ctx.fillRect(0, 0, 256, 256);

  // Subtle asphalt grain (deterministic pattern)
  for (let i = 0; i < 650; i++) {
    const x = (i * 73) % 256;
    const y = (i * 139 + Math.floor(i / 4) * 19) % 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.14)';
    ctx.fillRect(x, y, 2, 2);
  }

  // Wet tire tracks & shoulder edge lines
  if (horizontal) {
    ctx.fillStyle = 'rgba(0, 229, 255, 0.04)';
    ctx.fillRect(0, 48, 256, 46);
    ctx.fillRect(0, 162, 256, 46);

    ctx.fillStyle = 'rgba(235, 245, 255, 0.42)';
    ctx.fillRect(0, 12, 256, 4);
    ctx.fillRect(0, 240, 256, 4);

    // Warm 1987 dashed center divider
    ctx.fillStyle = '#f2b84b';
    for (let x = 14; x < 256; x += 64) {
      ctx.fillRect(x, 124, 34, 8);
    }
  } else {
    ctx.fillStyle = 'rgba(0, 229, 255, 0.04)';
    ctx.fillRect(48, 0, 46, 256);
    ctx.fillRect(162, 0, 46, 256);

    ctx.fillStyle = 'rgba(235, 245, 255, 0.42)';
    ctx.fillRect(12, 0, 4, 256);
    ctx.fillRect(240, 0, 4, 256);

    ctx.fillStyle = '#f2b84b';
    for (let y = 14; y < 256; y += 64) {
      ctx.fillRect(124, y, 8, 34);
    }
  }

  return finalizeTexture(c, anisotropy, true, true);
}

function createGroundTexture(district: DistrictId, anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  const palettes: Record<DistrictId, { base: string; tile: string; accent: string }> = {
    harbour_row: { base: '#1a2733', tile: '#223342', accent: '#2f4558' },
    old_town: { base: '#2a2224', tile: '#362b2d', accent: '#49373a' },
    film_street: { base: '#1f1d32', tile: '#2b2744', accent: '#3e3562' },
    marina_hills: { base: '#1d2d2e', tile: '#253c3d', accent: '#355454' },
  };
  const pal = palettes[district];
  ctx.fillStyle = pal.base;
  ctx.fillRect(0, 0, 256, 256);

  const step = 32;
  for (let y = 0; y < 256; y += step) {
    for (let x = 0; x < 256; x += step) {
      ctx.fillStyle = ((x / step + y / step) % 2 === 0) ? pal.tile : pal.base;
      ctx.fillRect(x + 1, y + 1, step - 2, step - 2);
      ctx.strokeStyle = pal.accent;
      ctx.globalAlpha = 0.28;
      ctx.strokeRect(x + 1.5, y + 1.5, step - 3, step - 3);
      ctx.globalAlpha = 1;
    }
  }
  return finalizeTexture(c, anisotropy, true, true);
}

function createFacadeTextures(district: DistrictId, anisotropy: number): FacadeMaterialPair {
  const [c, ctx] = makeCanvas(256, 256);
  const [ec, ectx] = makeCanvas(256, 256);

  const wallColors: Record<DistrictId, { wall: string; band: string; warm: string; cool: string }> = {
    harbour_row: { wall: '#2c3d4d', band: '#20303e', warm: '#ffbe66', cool: '#66e6ff' },
    old_town: { wall: '#4d3a36', band: '#3a2b29', warm: '#ffd166', cool: '#ff9e3d' },
    film_street: { wall: '#312c4e', band: '#231f3b', warm: '#ff5ea8', cool: '#00e5ff' },
    marina_hills: { wall: '#3a4f52', band: '#2c3d40', warm: '#ffe299', cool: '#8bf0ff' },
  };
  const pal = wallColors[district];

  // Albedo base
  ctx.fillStyle = pal.wall;
  ctx.fillRect(0, 0, 256, 256);
  // Emissive base (black = unlit)
  ectx.fillStyle = '#000000';
  ectx.fillRect(0, 0, 256, 256);

  // Horizontal floor ledges & plaster wear
  const rows = 4;
  const cols = 4;
  const rowH = 256 / rows;
  const colW = 256 / cols;

  for (let r = 0; r < rows; r++) {
    const y0 = r * rowH;
    ctx.fillStyle = pal.band;
    ctx.fillRect(0, y0, 256, 7);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, y0 + 7, 256, 2);

    for (let col = 0; col < cols; col++) {
      const x0 = col * colW;
      const wx = x0 + 12;
      const wy = y0 + 16;
      const ww = colW - 24;
      const wh = rowH - 26;

      // Window frame recess
      ctx.fillStyle = '#0e1722';
      ctx.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);

      const h = ((r * 31 + col * 17 + district.length * 13) * 2654435761) >>> 0;
      const lit = (h % 100) < 62;
      const isWarm = ((h >> 8) % 100) < 64;

      if (lit) {
        const winCol = isWarm ? pal.warm : pal.cool;
        ctx.fillStyle = winCol;
        ctx.fillRect(wx, wy, ww, wh);
        // Subtle blind slats
        ctx.fillStyle = 'rgba(10, 18, 28, 0.24)';
        ctx.fillRect(wx, wy + wh * 0.45, ww, 3);
        ctx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);

        ectx.fillStyle = winCol;
        ectx.fillRect(wx, wy, ww, wh);
        ectx.fillStyle = 'rgba(0,0,0,0.3)';
        ectx.fillRect(wx, wy + wh * 0.45, ww, 3);
        ectx.fillRect(wx + ww * 0.5 - 1, wy, 2, wh);
      } else {
        // Dark reflective glass
        ctx.fillStyle = '#182c3f';
        ctx.fillRect(wx, wy, ww, wh);
        ctx.fillStyle = 'rgba(130, 195, 230, 0.16)';
        ctx.fillRect(wx + 2, wy + 2, ww * 0.4, wh * 0.45);
      }
    }
  }

  return {
    map: finalizeTexture(c, anisotropy, true, true),
    emissiveMap: finalizeTexture(ec, anisotropy, true, true),
  };
}

function createOceanTexture(anisotropy: number): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#072233';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 16) {
    for (let x = 0; x < 256; x += 32) {
      const shift = (y / 16) % 2 === 0 ? 0 : 16;
      ctx.fillStyle = 'rgba(0, 229, 255, 0.14)';
      ctx.fillRect((x + shift) % 256, y + 4, 18, 3);
      ctx.fillStyle = 'rgba(255, 46, 136, 0.06)';
      ctx.fillRect((x + shift + 8) % 256, y + 10, 12, 2);
    }
  }
  return finalizeTexture(c, anisotropy, true, true);
}

function createRadialTexture(innerColor: string, outerColor: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(128, 128);
  const grad = ctx.createRadialGradient(64, 64, 4, 64, 64, 62);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.55, innerColor.replace(/[\d.]+\)$/, '0.45)'));
  grad.addColorStop(1, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function paintViceSky(canvas: HTMLCanvasElement, clockHours: number): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const h = ((clockHours % 24) + 24) % 24;

  // Classic 1987 Vice City coastal palette shifts across the 24-hour cycle
  let top = '#070b1a';
  let mid = '#191638';
  let horizon = '#5a214a';
  let lower = '#0b1828';

  if (h >= 5.2 && h < 8.0) {
    // Tropical sunrise (pink-amber horizon)
    top = '#18244a';
    mid = '#5c3163';
    horizon = '#ff7b54';
    lower = '#26243d';
  } else if (h >= 8.0 && h < 16.5) {
    // Monsoon coastal afternoon
    top = '#1a4c7a';
    mid = '#3b7fa6';
    horizon = '#8bc4d4';
    lower = '#18374a';
  } else if (h >= 16.5 && h < 19.8) {
    // Iconic Vice City sunset (hot magenta -> tangerine -> purple)
    top = '#1a1442';
    mid = '#6f2461';
    horizon = '#ff5e7e';
    lower = '#2a183b';
  } else {
    // Neon Monsoon 1987 Night (deep indigo -> electric plum horizon glow)
    top = '#050914';
    mid = '#101830';
    horizon = '#2b1b42';
    lower = '#071220';
  }

  const grad = ctx.createLinearGradient(0, 0, 0, canvas.height);
  grad.addColorStop(0.0, top);
  grad.addColorStop(0.42, mid);
  grad.addColorStop(0.56, horizon);
  grad.addColorStop(0.66, lower);
  grad.addColorStop(1.0, '#040a12');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle horizon neon coastal glow band + stars at night
  if (h < 6.0 || h >= 19.5) {
    ctx.fillStyle = 'rgba(220, 240, 255, 0.55)';
    for (let i = 0; i < 90; i++) {
      const sx = (i * 97 + 13) % canvas.width;
      const sy = (i * 53 + 7) % Math.floor(canvas.height * 0.42);
      ctx.fillRect(sx, sy, 2, 2);
    }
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

  const roadTexH = trackTex(createRoadTexture(true, maxAnisotropy));
  const roadTexV = trackTex(createRoadTexture(false, maxAnisotropy));
  const oceanTex = trackTex(createOceanTexture(maxAnisotropy));
  oceanTex.repeat.set(90, 90);

  const roadMatH = trackMat(
    new THREE.MeshStandardMaterial({
      map: roadTexH,
      roughness: 0.28,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const roadMatV = trackMat(
    new THREE.MeshStandardMaterial({
      map: roadTexV,
      roughness: 0.28,
      metalness: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const curbMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x33495c,
      roughness: 0.78,
      metalness: 0.08,
    })
  );
  const seawallMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: 0x3e5668,
      roughness: 0.82,
      metalness: 0.06,
    })
  );
  const oceanMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: oceanTex,
      color: 0x0b3a52,
      roughness: 0.16,
      metalness: 0.55,
      emissive: 0x041a2b,
      emissiveIntensity: 0.35,
    })
  );

  const districts: DistrictId[] = ['harbour_row', 'old_town', 'film_street', 'marina_hills'];
  const groundMats = {} as Record<DistrictId, THREE.MeshStandardMaterial>;
  const roofMats = {} as Record<DistrictId, THREE.MeshStandardMaterial>;
  const facadeMats = {} as Record<DistrictId, THREE.MeshStandardMaterial>;

  const roofHex: Record<DistrictId, number> = {
    harbour_row: 0x243442,
    old_town: 0x3d2e2b,
    film_street: 0x2a2444,
    marina_hills: 0x2b3f42,
  };

  for (const d of districts) {
    const gTex = trackTex(createGroundTexture(d, maxAnisotropy));
    gTex.repeat.set(22, 22);
    groundMats[d] = trackMat(
      new THREE.MeshStandardMaterial({
        map: gTex,
        roughness: 0.62,
        metalness: 0.08,
      })
    );

    roofMats[d] = trackMat(
      new THREE.MeshStandardMaterial({
        color: roofHex[d],
        roughness: 0.85,
        metalness: 0.06,
      })
    );

    const fac = createFacadeTextures(d, maxAnisotropy);
    trackTex(fac.map);
    trackTex(fac.emissiveMap);
    facadeMats[d] = trackMat(
      new THREE.MeshStandardMaterial({
        map: fac.map,
        emissive: 0xffffff,
        emissiveMap: fac.emissiveMap,
        emissiveIntensity: 1.0,
        roughness: 0.68,
        metalness: 0.15,
      })
    );
  }

  const [skyCanvas] = makeCanvas(512, 256);
  paintViceSky(skyCanvas, 22);
  const skyTexture = trackTex(new THREE.CanvasTexture(skyCanvas));
  skyTexture.colorSpace = THREE.SRGBColorSpace;
  skyTexture.needsUpdate = true;

  const contactShadowTex = trackTex(createRadialTexture('rgba(2, 6, 12, 0.72)', 'rgba(2, 6, 12, 0)'));
  const glowSpriteTex = trackTex(createRadialTexture('rgba(255, 255, 255, 0.95)', 'rgba(255, 255, 255, 0)'));

  const createNeonSignTexture = (
    text: string,
    subText: string | undefined,
    color: string
  ): THREE.CanvasTexture => {
    const [c, ctx] = makeCanvas(512, 128);
    ctx.fillStyle = '#060d18';
    ctx.fillRect(0, 0, 512, 128);

    ctx.strokeStyle = color;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 112);

    ctx.fillStyle = color;
    ctx.font = '700 38px "Silkscreen", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, subText ? 48 : 64, 468);

    if (subText) {
      ctx.fillStyle = '#eef6f8';
      ctx.font = '600 24px "Plus Jakarta Sans", sans-serif';
      ctx.fillText(subText, 256, 94, 468);
    }

    const tex = trackTex(finalizeTexture(c, maxAnisotropy, false, true));
    return tex;
  };

  let lastSkyBucket = -1;

  const updateEnvironmentMaterials = (
    wetness: number,
    nightStrength: number,
    worldTime: number,
    clockHours: number
  ): void => {
    // Wet monsoon roads turn glossy and reflective
    const roadRough = 0.62 - Math.max(0, Math.min(1, wetness)) * 0.44;
    roadMatH.roughness = roadRough;
    roadMatV.roughness = roadRough;
    roadMatH.metalness = 0.08 + wetness * 0.28;
    roadMatV.metalness = 0.08 + wetness * 0.28;

    // Gentle ocean wave scroll
    oceanTex.offset.x = (worldTime * 0.015) % 1;
    oceanTex.offset.y = Math.sin(worldTime * 0.35) * 0.02;

    // Window emissive glow ramps up dramatically at sunset & night
    const winGlow = 0.18 + Math.max(0, Math.min(1, nightStrength)) * 1.15;
    for (const d of districts) {
      facadeMats[d].emissiveIntensity = winGlow;
    }

    // Repaint sky dome gradient only when time-of-day bucket changes
    const bucket = Math.floor((((clockHours % 24) + 24) % 24) * 2);
    if (bucket !== lastSkyBucket) {
      lastSkyBucket = bucket;
      paintViceSky(skyCanvas, clockHours);
      skyTexture.needsUpdate = true;
    }
  };

  const dispose = (): void => {
    for (const t of disposableTextures) t.dispose();
    for (const m of disposableMaterials) m.dispose();
  };

  return {
    roadMatH,
    roadMatV,
    curbMat,
    seawallMat,
    oceanMat,
    groundMats,
    roofMats,
    facadeMats,
    skyTexture,
    contactShadowTex,
    glowSpriteTex,
    createNeonSignTexture,
    updateEnvironmentMaterials,
    dispose,
  };
}
