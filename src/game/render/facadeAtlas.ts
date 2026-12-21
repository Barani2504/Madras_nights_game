import * as THREE from 'three';

/**
 * facadeAtlas.ts — 100% Offline Procedural Facade & Road CanvasTextures for Macro Chennai
 *
 * Generates 8 architectural facade atlases (albedo + night emissive window masks)
 * tailored to 1987 Greater Chennai Corporation districts, plus road markings,
 * zebra crosswalks, and median hedge textures:
 *   1. residential      (plaster apartment blocks, grilled balconies, louvered windows)
 *   2. shophouse        (ground-floor rolling shutters, Tamil/English signboards, upper flats)
 *   3. it_office        (curtain-wall reflective glass panels, aluminum mullions, atrium band)
 *   4. temple           (Dravidian sandstone courses, ochre/vermilion/teal gopuram bands)
 *   5. warehouse        (corrugated metal bays, steel trusses, high clerestory vents)
 *   6. slum_hut         (weathered plaster, corrugated tin & blue tarpaulin patchwork)
 *   7. hospital_school  (Indo-Saracenic lime-cream arched colonnades, red-brick trim)
 *   8. cinema_hall      (art-deco pastel marquee, bold poster bays, neon cove framing)
 *
 * Safe in headless Node/Vitest (returns null textures when `document` is undefined).
 */

export type FacadeAtlasKind =
  | 'residential'
  | 'shophouse'
  | 'it_office'
  | 'temple'
  | 'warehouse'
  | 'slum_hut'
  | 'hospital_school'
  | 'cinema_hall';

export interface FacadeAtlasPair {
  map: THREE.CanvasTexture | null;
  emissiveMap: THREE.CanvasTexture | null;
}

export interface MacroTextureAtlasSet {
  facades: Record<FacadeAtlasKind, FacadeAtlasPair>;
  roadArterial: THREE.CanvasTexture | null;
  roadCrosswalk: THREE.CanvasTexture | null;
  medianHedge: THREE.CanvasTexture | null;
  groundGrain: THREE.CanvasTexture | null;
  sandBeach: THREE.CanvasTexture | null;
  sidewalkPaver: THREE.CanvasTexture | null;
  roofConcrete: THREE.CanvasTexture | null;
  dispose: () => void;
}

function seededRand(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function configureTexture(
  canvas: HTMLCanvasElement,
  repeatX = 1,
  repeatY = 1,
  clampS = false,
  clampT = false,
  anisotropy = 4
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = clampS ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.wrapT = clampT ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = anisotropy;
  return tex;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] | null {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  return [c, ctx];
}

function drawWeathering(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
  alpha = 0.08
): void {
  // Monsoon moisture drip streaks from roofline & ledges
  for (let i = 0; i < 42; i++) {
    const x = Math.floor(seededRand(seed + i * 3.17) * w);
    const len = 18 + Math.floor(seededRand(seed + i * 7.31) * h * 0.42);
    const grd = ctx.createLinearGradient(x, 0, x, len);
    grd.addColorStop(0, `rgba(28, 32, 30, ${alpha})`);
    grd.addColorStop(1, 'rgba(28, 32, 30, 0)');
    ctx.fillStyle = grd;
    ctx.fillRect(x, 0, 2 + Math.floor(seededRand(seed + i * 2.11) * 5), len);
  }
}

function buildFacadePair(
  kind: FacadeAtlasKind,
  track: (t: THREE.Texture) => void,
  anisotropy: number
): FacadeAtlasPair {
  const size = 512;
  const diff = makeCanvas(size, size);
  const em = makeCanvas(size, size);
  if (!diff || !em) return { map: null, emissiveMap: null };

  const [dCanvas, dCtx] = diff;
  const [eCanvas, eCtx] = em;

  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, size, size);

  if (kind === 'residential') {
    dCtx.fillStyle = '#d9cec0';
    dCtx.fillRect(0, 0, size, size);
    const rows = 8;
    const cols = 6;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      // Floor slab ledge & overhang shadow
      dCtx.fillStyle = '#b9ad9e';
      dCtx.fillRect(0, r * rh, size, 6);
      dCtx.fillStyle = 'rgba(0,0,0,0.16)';
      dCtx.fillRect(0, r * rh + 6, size, 4);
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 10;
        const y = r * rh + 14;
        const ww = cw - 20;
        const wh = rh - 24;
        // Dark reflective window glass with subtle diagonal sky sheen
        dCtx.fillStyle = '#1b2633';
        dCtx.fillRect(x, y, ww, wh);
        dCtx.fillStyle = 'rgba(130,170,205,0.16)';
        dCtx.fillRect(x + 2, y + 2, ww * 0.45, wh * 0.55);
        // Grill / louver bars & balcony railing
        dCtx.fillStyle = '#5c6670';
        dCtx.fillRect(x, y + wh * 0.58, ww, 3);
        dCtx.fillRect(x + ww * 0.5 - 1, y, 2, wh);
        // Sunshade chajja above window
        dCtx.fillStyle = '#b8aa99';
        dCtx.fillRect(x - 4, y - 5, ww + 8, 5);
        dCtx.fillStyle = 'rgba(0,0,0,0.28)';
        dCtx.fillRect(x - 2, y, ww + 4, 4);

        // Sparse, varied interior-lit rooms (~22% lit — NOT a solid yellow grid!)
        const lit = seededRand(r * 13.3 + c * 7.7 + 1.2);
        if (lit > 0.78) {
          eCtx.fillStyle = lit > 0.92 ? '#cce5ff' : lit > 0.85 ? '#ffd494' : '#f5d9a8';
          eCtx.fillRect(x + 4, y + 4, ww - 8, wh - 10);
        }
      }
    }
    drawWeathering(dCtx, size, size, 11, 0.14);
  } else if (kind === 'shophouse') {
    // Upper residential plaster + vibrant ground-floor shuttered shops & Tamil/English fascia
    dCtx.fillStyle = '#d6c6b0';
    dCtx.fillRect(0, 0, size, size);
    const upperRows = 5;
    const shopH = 142;
    const upperH = size - shopH;
    const rh = upperH / upperRows;
    const cols = 6;
    const cw = size / cols;
    for (let r = 0; r < upperRows; r++) {
      dCtx.fillStyle = '#b6a38d';
      dCtx.fillRect(0, r * rh, size, 5);
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 12;
        const y = r * rh + 12;
        const ww = cw - 24;
        const wh = rh - 22;
        dCtx.fillStyle = '#253340';
        dCtx.fillRect(x, y, ww, wh);
        dCtx.fillStyle = '#c4a988';
        dCtx.fillRect(x - 4, y - 4, ww + 8, 4);
        const lit = seededRand(r * 21.1 + c * 9.3 + 4.4);
        if (lit > 0.76) {
          eCtx.fillStyle = lit > 0.9 ? '#c8e6ff' : '#f7d294';
          eCtx.fillRect(x + 3, y + 3, ww - 6, wh - 8);
        }
      }
    }
    // Ground-floor awning / signboard fascia + corrugated shutters
    const shopCols = 4;
    const sw = size / shopCols;
    const boardColors = ['#1d4e89', '#b5342a', '#1b6b45', '#d97706'];
    for (let c = 0; c < shopCols; c++) {
      const sx = c * sw;
      // Signboard
      dCtx.fillStyle = boardColors[c % boardColors.length];
      dCtx.fillRect(sx + 4, upperH, sw - 8, 34);
      dCtx.fillStyle = '#fef3c7';
      dCtx.fillRect(sx + 14, upperH + 10, sw - 28, 5);
      dCtx.fillStyle = 'rgba(255,255,255,0.72)';
      dCtx.fillRect(sx + 20, upperH + 20, sw - 40, 4);
      eCtx.fillStyle = '#ffe5a3';
      eCtx.fillRect(sx + 8, upperH + 4, sw - 16, 26);

      // Rolling shutter / open storefront glow
      const open = seededRand(c * 17.5 + 8.1) > 0.35;
      if (open) {
        dCtx.fillStyle = '#47362a';
        dCtx.fillRect(sx + 10, upperH + 40, sw - 20, shopH - 44);
        dCtx.fillStyle = '#eab308';
        dCtx.fillRect(sx + 16, upperH + 54, sw - 32, 18);
        eCtx.fillStyle = '#ffd580';
        eCtx.fillRect(sx + 14, upperH + 46, sw - 28, shopH - 56);
      } else {
        dCtx.fillStyle = '#4b5563';
        dCtx.fillRect(sx + 10, upperH + 40, sw - 20, shopH - 44);
        dCtx.fillStyle = '#374151';
        for (let sy = upperH + 46; sy < size - 4; sy += 8) {
          dCtx.fillRect(sx + 10, sy, sw - 20, 2);
        }
      }
    }
    drawWeathering(dCtx, size, size, 23, 0.11);
  } else if (kind === 'it_office') {
    // Sleek tinted curtain-wall glass with aluminum mullions & lit office strips
    const grad = dCtx.createLinearGradient(0, 0, size, size);
    grad.addColorStop(0, '#1e3a52');
    grad.addColorStop(0.5, '#2b5575');
    grad.addColorStop(1, '#1a3044');
    dCtx.fillStyle = grad;
    dCtx.fillRect(0, 0, size, size);
    const rows = 10;
    const cols = 8;
    const rh = size / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      dCtx.fillStyle = '#152534';
      dCtx.fillRect(0, r * rh, size, 8);
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 3;
        const y = r * rh + 9;
        const ww = cw - 6;
        const wh = rh - 11;
        const sheen = seededRand(r * 5.7 + c * 11.3);
        dCtx.fillStyle =
          sheen > 0.65 ? 'rgba(148, 210, 240, 0.25)' : 'rgba(12, 26, 40, 0.35)';
        dCtx.fillRect(x, y, ww, wh);
        if (sheen > 0.78) {
          eCtx.fillStyle = sheen > 0.91 ? '#ccebff' : '#96c4f0';
          eCtx.fillRect(x + 3, y + 6, ww - 6, wh - 12);
        }
      }
    }
    dCtx.fillStyle = '#64748b';
    for (let c = 0; c <= cols; c++) {
      dCtx.fillRect(c * cw - 1, 0, 2, size);
    }
  } else if (kind === 'temple') {
    // Dravidian carved sandstone courses + red/white Namam stripes + ochre/teal niches
    dCtx.fillStyle = '#d4b48a';
    dCtx.fillRect(0, 0, size, size);
    const bandH = 32;
    for (let y = 0; y < size; y += bandH) {
      const idx = Math.floor(y / bandH);
      if (idx % 4 === 0) {
        dCtx.fillStyle = '#c45136';
      } else if (idx % 4 === 1) {
        dCtx.fillStyle = '#e7dcc8';
      } else if (idx % 4 === 2) {
        dCtx.fillStyle = '#d99a3e';
      } else {
        dCtx.fillStyle = '#2d8b8c';
      }
      dCtx.fillRect(0, y, size, bandH - 4);
      dCtx.fillStyle = '#8b6f4e';
      dCtx.fillRect(0, y + bandH - 4, size, 4);
      // Carved pilasters/niches
      for (let x = 8; x < size; x += 32) {
        dCtx.fillStyle = 'rgba(255, 240, 200, 0.32)';
        dCtx.fillRect(x, y + 4, 10, bandH - 12);
        dCtx.fillStyle = 'rgba(40, 24, 12, 0.25)';
        dCtx.fillRect(x + 14, y + 6, 12, bandH - 14);
      }
    }
    // Warm floodlit temple glow accents
    for (let y = 40; y < size; y += 96) {
      eCtx.fillStyle = 'rgba(255, 200, 120, 0.26)';
      eCtx.fillRect(0, y, size, 18);
    }
  } else if (kind === 'warehouse') {
    // Corrugated steel cladding, vertical ribs, clerestory vents, wide bay doors
    dCtx.fillStyle = '#6c7378';
    dCtx.fillRect(0, 0, size, size);
    for (let x = 0; x < size; x += 12) {
      dCtx.fillStyle = x % 24 === 0 ? '#5c6368' : '#7b838a';
      dCtx.fillRect(x, 0, 6, size);
    }
    // Rust bands
    dCtx.fillStyle = 'rgba(138, 72, 42, 0.32)';
    dCtx.fillRect(0, 0, size, 42);
    dCtx.fillRect(0, size - 56, size, 56);
    // Clerestory windows
    for (let x = 24; x < size; x += 96) {
      dCtx.fillStyle = '#253138';
      dCtx.fillRect(x, 76, 68, 28);
      if (seededRand(x * 0.13) > 0.4) {
        eCtx.fillStyle = '#ffcf7d';
        eCtx.fillRect(x + 4, 80, 60, 20);
      }
    }
    // Steel rolling cargo doors
    dCtx.fillStyle = '#374151';
    dCtx.fillRect(48, 290, 148, 222);
    dCtx.fillRect(316, 290, 148, 222);
    drawWeathering(dCtx, size, size, 51, 0.14);
  } else if (kind === 'slum_hut') {
    // Patchwork weathered masonry, corrugated sheet accents, blue tarpaulin hints
    dCtx.fillStyle = '#9c8a78';
    dCtx.fillRect(0, 0, size, size);
    for (let i = 0; i < 16; i++) {
      const px = Math.floor(seededRand(i * 4.3 + 2) * 380);
      const py = Math.floor(seededRand(i * 8.1 + 5) * 380);
      const pw = 64 + Math.floor(seededRand(i * 2.9) * 110);
      const ph = 48 + Math.floor(seededRand(i * 6.7) * 90);
      const cPick = seededRand(i * 11.4);
      dCtx.fillStyle =
        cPick > 0.78
          ? '#2e6fa8' // blue tarpaulin patch
          : cPick > 0.46
            ? '#7c766d' // tin sheet
            : '#b59d84'; // faded lime plaster
      dCtx.fillRect(px, py, pw, ph);
    }
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        const x = c * 128 + 38;
        const y = r * 128 + 44;
        dCtx.fillStyle = '#23201e';
        dCtx.fillRect(x, y, 42, 46);
        if (seededRand(r * 7 + c * 13) > 0.6) {
          eCtx.fillStyle = '#ffbe6b';
          eCtx.fillRect(x + 6, y + 6, 30, 34);
        }
      }
    }
    drawWeathering(dCtx, size, size, 63, 0.16);
  } else if (kind === 'hospital_school') {
    // Heritage Madras lime-cream plaster with terracotta/red-brick Indo-Saracenic pilasters
    dCtx.fillStyle = '#eae1cf';
    dCtx.fillRect(0, 0, size, size);
    dCtx.fillStyle = '#a44639';
    dCtx.fillRect(0, 0, size, 26);
    dCtx.fillRect(0, size - 36, size, 36);
    const rows = 4;
    const cols = 6;
    const rh = (size - 62) / rows;
    const cw = size / cols;
    for (let r = 0; r < rows; r++) {
      const baseY = 26 + r * rh;
      dCtx.fillStyle = '#a44639';
      dCtx.fillRect(0, baseY + rh - 10, size, 10);
      for (let c = 0; c < cols; c++) {
        const x = c * cw + 14;
        const y = baseY + 14;
        const ww = cw - 28;
        const wh = rh - 34;
        dCtx.fillStyle = '#2e404d';
        dCtx.fillRect(x, y, ww, wh);
        // Arch head
        dCtx.beginPath();
        dCtx.arc(x + ww * 0.5, y + 10, ww * 0.5, Math.PI, 0);
        dCtx.fill();
        if (seededRand(r * 9.1 + c * 4.7) > 0.74) {
          eCtx.fillStyle = '#dceeff';
          eCtx.fillRect(x + 4, y + 8, ww - 8, wh - 12);
        }
      }
    }
    drawWeathering(dCtx, size, size, 77, 0.08);
  } else {
    // cinema_hall: Art-Deco 1987 Madras marquee with pink/cyan neon cove & bright posters
    dCtx.fillStyle = '#d4c3b4';
    dCtx.fillRect(0, 0, size, size);
    dCtx.fillStyle = '#be2f6c';
    dCtx.fillRect(0, 0, size, 52);
    dCtx.fillStyle = '#1fa2b8';
    dCtx.fillRect(0, 52, size, 18);
    dCtx.fillStyle = '#1f2937';
    dCtx.fillRect(24, 102, size - 48, 86);
    // Bright neon marquee strips
    eCtx.fillStyle = '#ff4da6';
    eCtx.fillRect(10, 12, size - 20, 22);
    eCtx.fillStyle = '#38e8ff';
    eCtx.fillRect(10, 54, size - 20, 12);
    eCtx.fillStyle = '#fff0b8';
    eCtx.fillRect(36, 118, size - 72, 54);
    // Poster bays along street level
    const posterColors = ['#e63946', '#f4a261', '#2a9d8f', '#e9c46a'];
    for (let i = 0; i < 4; i++) {
      dCtx.fillStyle = posterColors[i];
      dCtx.fillRect(28 + i * 118, 250, 96, 160);
      dCtx.fillStyle = '#111827';
      dCtx.fillRect(34 + i * 118, 365, 84, 34);
      eCtx.fillStyle = 'rgba(255, 232, 180, 0.45)';
      eCtx.fillRect(32 + i * 118, 254, 88, 150);
    }
    drawWeathering(dCtx, size, size, 89, 0.08);
  }

  const map = configureTexture(dCanvas, 1, 1, false, false, anisotropy);
  const emissiveMap = configureTexture(eCanvas, 1, 1, false, false, anisotropy);
  track(map);
  track(emissiveMap);
  return { map, emissiveMap };
}

function buildRoadArterialTexture(
  track: (t: THREE.Texture) => void,
  anisotropy: number
): THREE.CanvasTexture | null {
  const res = makeCanvas(256, 256);
  if (!res) return null;
  const [c, ctx] = res;
  // Base asphalt grain
  ctx.fillStyle = '#252930';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5500; i++) {
    const x = Math.floor(seededRand(i * 1.9) * 256);
    const y = Math.floor(seededRand(i * 3.7) * 256);
    const shade = 28 + Math.floor(seededRand(i * 6.3) * 28);
    ctx.fillStyle = `rgb(${shade},${shade + 2},${shade + 5})`;
    ctx.fillRect(x, y, 2, 2);
  }
  // Tire-track polish darken bands
  ctx.fillStyle = 'rgba(12, 14, 18, 0.25)';
  ctx.fillRect(46, 0, 32, 256);
  ctx.fillRect(178, 0, 32, 256);
  // Granite curb edges
  ctx.fillStyle = '#737c86';
  ctx.fillRect(0, 0, 12, 256);
  ctx.fillRect(244, 0, 12, 256);
  // White shoulder edge lines
  ctx.fillStyle = 'rgba(235, 240, 245, 0.65)';
  ctx.fillRect(18, 0, 4, 256);
  ctx.fillRect(234, 0, 4, 256);
  // Center golden dashed lane divider (Indian highway style)
  ctx.fillStyle = 'rgba(244, 206, 102, 0.85)';
  for (let y = 10; y < 256; y += 64) {
    ctx.fillRect(123, y, 10, 36);
  }
  const tex = configureTexture(c, 1, 1, true, false, anisotropy);
  track(tex);
  return tex;
}

function buildCrosswalkTexture(
  track: (t: THREE.Texture) => void,
  anisotropy: number
): THREE.CanvasTexture | null {
  const res = makeCanvas(256, 128);
  if (!res) return null;
  const [c, ctx] = res;
  ctx.clearRect(0, 0, 256, 128);
  ctx.fillStyle = 'rgba(238, 240, 242, 0.84)';
  for (let x = 14; x < 244; x += 36) {
    ctx.fillRect(x, 12, 20, 104);
  }
  const tex = configureTexture(c, 1, 1, true, true, anisotropy);
  track(tex);
  return tex;
}

function buildMedianHedgeTexture(
  track: (t: THREE.Texture) => void,
  anisotropy: number
): THREE.CanvasTexture | null {
  const res = makeCanvas(128, 128);
  if (!res) return null;
  const [c, ctx] = res;
  ctx.fillStyle = '#2d5730';
  ctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 1600; i++) {
    const x = Math.floor(seededRand(i * 4.1) * 128);
    const y = Math.floor(seededRand(i * 7.9) * 128);
    const g = seededRand(i * 2.3);
    ctx.fillStyle =
      g > 0.72 ? '#4d8242' : g > 0.35 ? '#356834' : '#214222';
    ctx.fillRect(x, y, 3, 3);
  }
  const tex = configureTexture(c, 1, 1, false, false, anisotropy);
  track(tex);
  return tex;
}

function buildGroundGrainTexture(
  track: (t: THREE.Texture) => void,
  anisotropy: number
): THREE.CanvasTexture | null {
  const res = makeCanvas(512, 512);
  if (!res) return null;
  const [c, ctx] = res;
  ctx.fillStyle = '#474f48';
  ctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 12000; i++) {
    const x = Math.floor(seededRand(i * 1.37) * 512);
    const y = Math.floor(seededRand(i * 2.91) * 512);
    const v = seededRand(i * 4.13);
    ctx.fillStyle =
      v > 0.68
        ? 'rgba(138, 124, 102, 0.22)'
        : v > 0.34
          ? 'rgba(72, 96, 68, 0.24)'
          : 'rgba(42, 48, 50, 0.26)';
    ctx.fillRect(x, y, 3, 3);
  }
  const tex = configureTexture(c, 42, 42, false, false, anisotropy);
  track(tex);
  return tex;
}

function buildSandBeachTexture(
  track: (t: THREE.Texture) => void,
  anisotropy: number
): THREE.CanvasTexture | null {
  const res = makeCanvas(256, 256);
  if (!res) return null;
  const [c, ctx] = res;
  ctx.fillStyle = '#c8af84';
  ctx.fillRect(0, 0, 256, 256);
  // Soft coastal wind ripples across Marina sand
  for (let y = 0; y < 256; y += 16) {
    ctx.fillStyle = 'rgba(155, 126, 86, 0.22)';
    ctx.fillRect(0, y, 256, 5);
    ctx.fillStyle = 'rgba(228, 206, 168, 0.18)';
    ctx.fillRect(0, y + 6, 256, 4);
  }
  for (let i = 0; i < 6500; i++) {
    const x = Math.floor(seededRand(i * 2.13) * 256);
    const y = Math.floor(seededRand(i * 5.71) * 256);
    const v = seededRand(i * 8.39);
    ctx.fillStyle =
      v > 0.72
        ? 'rgba(238, 220, 184, 0.36)'
        : v > 0.38
          ? 'rgba(168, 138, 96, 0.30)'
          : 'rgba(118, 96, 68, 0.24)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = configureTexture(c, 28, 28, false, false, anisotropy);
  track(tex);
  return tex;
}

function buildSidewalkPaverTexture(
  track: (t: THREE.Texture) => void,
  anisotropy: number
): THREE.CanvasTexture | null {
  const res = makeCanvas(256, 256);
  if (!res) return null;
  const [c, ctx] = res;
  ctx.fillStyle = '#9aa19c';
  ctx.fillRect(0, 0, 256, 256);
  const rows = 8;
  const cols = 4;
  const rh = 256 / rows;
  const cw = 256 / cols;
  for (let r = 0; r < rows; r++) {
    const offset = r % 2 === 0 ? 0 : cw * 0.5;
    for (let col = -1; col <= cols; col++) {
      const px = col * cw + offset;
      const py = r * rh;
      const tint = 138 + Math.floor(seededRand(r * 7.3 + col * 3.1) * 28);
      ctx.fillStyle = `rgb(${tint + 4},${tint + 3},${tint})`;
      ctx.fillRect(px + 2, py + 2, cw - 4, rh - 4);
      ctx.strokeStyle = 'rgba(48, 52, 50, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(px + 1, py + 1, cw - 2, rh - 2);
    }
  }
  for (let i = 0; i < 2400; i++) {
    const x = Math.floor(seededRand(i * 3.31) * 256);
    const y = Math.floor(seededRand(i * 6.17) * 256);
    ctx.fillStyle = i % 2 === 0 ? 'rgba(60,64,62,0.16)' : 'rgba(220,224,220,0.12)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = configureTexture(c, 1, 1, false, false, anisotropy);
  track(tex);
  return tex;
}

function buildRoofConcreteTexture(
  track: (t: THREE.Texture) => void,
  anisotropy: number
): THREE.CanvasTexture | null {
  const res = makeCanvas(256, 256);
  if (!res) return null;
  const [c, ctx] = res;
  ctx.fillStyle = '#6f6c66';
  ctx.fillRect(0, 0, 256, 256);
  // Subtle concrete parapet rim + damp monsoon patches (ZERO window grids!)
  ctx.strokeStyle = '#8b877f';
  ctx.lineWidth = 14;
  ctx.strokeRect(7, 7, 242, 242);
  for (let i = 0; i < 3200; i++) {
    const x = Math.floor(seededRand(i * 4.91) * 256);
    const y = Math.floor(seededRand(i * 2.77) * 256);
    const v = seededRand(i * 7.13);
    ctx.fillStyle = v > 0.65 ? 'rgba(148,144,136,0.22)' : 'rgba(54,52,48,0.26)';
    ctx.fillRect(x, y, 3, 3);
  }
  const tex = configureTexture(c, 1, 1, false, false, anisotropy);
  track(tex);
  return tex;
}

export function createMacroTextureAtlases(anisotropy = 4): MacroTextureAtlasSet {
  const owned: THREE.Texture[] = [];
  const track = (t: THREE.Texture) => {
    owned.push(t);
  };

  const facades: Record<FacadeAtlasKind, FacadeAtlasPair> = {
    residential: buildFacadePair('residential', track, anisotropy),
    shophouse: buildFacadePair('shophouse', track, anisotropy),
    it_office: buildFacadePair('it_office', track, anisotropy),
    temple: buildFacadePair('temple', track, anisotropy),
    warehouse: buildFacadePair('warehouse', track, anisotropy),
    slum_hut: buildFacadePair('slum_hut', track, anisotropy),
    hospital_school: buildFacadePair('hospital_school', track, anisotropy),
    cinema_hall: buildFacadePair('cinema_hall', track, anisotropy),
  };

  const roadArterial = buildRoadArterialTexture(track, anisotropy);
  const roadCrosswalk = buildCrosswalkTexture(track, anisotropy);
  const medianHedge = buildMedianHedgeTexture(track, anisotropy);
  const groundGrain = buildGroundGrainTexture(track, anisotropy);
  const sandBeach = buildSandBeachTexture(track, anisotropy);
  const sidewalkPaver = buildSidewalkPaverTexture(track, anisotropy);
  const roofConcrete = buildRoofConcreteTexture(track, anisotropy);

  return {
    facades,
    roadArterial,
    roadCrosswalk,
    medianHedge,
    groundGrain,
    sandBeach,
    sidewalkPaver,
    roofConcrete,
    dispose: () => {
      for (let i = 0; i < owned.length; i++) {
        owned[i].dispose();
      }
      owned.length = 0;
    },
  };
}
