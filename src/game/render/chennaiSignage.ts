import * as THREE from 'three';
import { CHENNAI_STOREFRONT_NAMES } from '../world/chennaiBuildings';

/**
 * chennaiSignage.ts — Offline Bilingual Tamil/English Shopfront Signboard Texture Atlas
 *
 * Renders all 60 `CHENNAI_STOREFRONT_NAMES` into ONE `1536×1280` CanvasTexture atlas
 * (6 columns × 10 rows = 60 cells, < 8 MB GPU RGBA) so every arterial & collector
 * shophouse signboard draws in 1 single merged draw call.
 */

export const SIGNBOARD_ATLAS_COLS = 6;
export const SIGNBOARD_ATLAS_ROWS = 10;
export const SIGNBOARD_ATLAS_WIDTH = 1536;
export const SIGNBOARD_ATLAS_HEIGHT = 1280;

export interface SignboardUvRect {
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
}

const BOARD_PALETTES: readonly [string, string, string][] = [
  ['#1d4ed8', '#fef08a', '#ffffff'],
  ['#b91c1c', '#fde047', '#fff7ed'],
  ['#0f766e', '#fef9c3', '#f0fdfa'],
  ['#7e22ce', '#fed7aa', '#faf5ff'],
  ['#92400e', '#fef3c7', '#fffbeb'],
  ['#1e293b', '#38bdf8', '#f8fafc'],
];

let cachedAtlas: THREE.CanvasTexture | null = null;
let cachedMtcTexture: THREE.CanvasTexture | null = null;
let cachedDirSignTextures: THREE.CanvasTexture[] | null = null;

/** Generates 5 bilingual green highway gantry direction-sign textures (English + Tamil). */
export function getDirectionSignTextures(
  signs: readonly { labelEn: string; labelTa: string }[]
): THREE.CanvasTexture[] {
  if (cachedDirSignTextures) return cachedDirSignTextures;
  if (typeof document === 'undefined') return [];
  const list: THREE.CanvasTexture[] = [];
  for (const s of signs) {
    const canvas = document.createElement('canvas');
    canvas.width = 512;
    canvas.height = 192;
    const ctx = canvas.getContext('2d');
    if (!ctx) continue;
    ctx.fillStyle = '#065f46';
    ctx.fillRect(0, 0, 512, 192);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 10;
    ctx.strokeRect(10, 10, 492, 172);
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 44px "Barlow Condensed", sans-serif';
    ctx.fillText(s.labelEn, 256, 70);
    ctx.fillStyle = '#fef08a';
    ctx.font = '700 38px "Noto Sans Tamil", sans-serif';
    ctx.fillText(s.labelTa, 256, 134);
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    list.push(tex);
  }
  cachedDirSignTextures = list;
  return list;
}

/** Maps a storefront index `0..59` to its non-overlapping `[0, 1]` UV tile rect. */
export function getSignboardUvRect(storefrontIndex: number): SignboardUvRect {
  const total = SIGNBOARD_ATLAS_COLS * SIGNBOARD_ATLAS_ROWS;
  const idx = ((Math.floor(storefrontIndex) % total) + total) % total;
  const col = idx % SIGNBOARD_ATLAS_COLS;
  const row = Math.floor(idx / SIGNBOARD_ATLAS_COLS);
  const padU = 0.002;
  const padV = 0.0015;
  const u0 = col / SIGNBOARD_ATLAS_COLS + padU;
  const u1 = (col + 1) / SIGNBOARD_ATLAS_COLS - padU;
  // Flip V because CanvasTexture has flipY = true (row 0 at top -> v=1)
  const v1 = 1 - row / SIGNBOARD_ATLAS_ROWS - padV;
  const v0 = 1 - (row + 1) / SIGNBOARD_ATLAS_ROWS + padV;
  return { u0, v0, u1, v1 };
}

/** Builds (or returns cached) singleton bilingual signboard CanvasTexture atlas. */
export function getShopSignboardAtlas(): THREE.CanvasTexture | null {
  if (cachedAtlas) return cachedAtlas;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = SIGNBOARD_ATLAS_WIDTH;
  canvas.height = SIGNBOARD_ATLAS_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const cellW = SIGNBOARD_ATLAS_WIDTH / SIGNBOARD_ATLAS_COLS;
  const cellH = SIGNBOARD_ATLAS_HEIGHT / SIGNBOARD_ATLAS_ROWS;

  for (let i = 0; i < CHENNAI_STOREFRONT_NAMES.length && i < 60; i++) {
    const col = i % SIGNBOARD_ATLAS_COLS;
    const row = Math.floor(i / SIGNBOARD_ATLAS_COLS);
    const x = col * cellW;
    const y = row * cellH;
    const [bg, accent, fg] = BOARD_PALETTES[i % BOARD_PALETTES.length];
    const parts = CHENNAI_STOREFRONT_NAMES[i].split(' · ');
    const english = parts[0] ?? CHENNAI_STOREFRONT_NAMES[i];
    const tamil = parts[1] ?? '';

    ctx.fillStyle = bg;
    ctx.fillRect(x, y, cellW, cellH);

    // Top painted border band & subtle weathered border frame
    ctx.fillStyle = accent;
    ctx.fillRect(x, y, cellW, 12);
    ctx.strokeStyle = 'rgba(255,255,255,0.42)';
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 4, y + 4, cellW - 8, cellH - 8);

    // Subtle rain-streak weathering overlay
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    for (let s = 0; s < 5; s++) {
      ctx.fillRect(x + 18 + s * 48, y + 12, 8, cellH - 16);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = fg;
    ctx.font = '700 22px "Barlow Condensed", "Outfit", sans-serif';
    ctx.fillText(english.slice(0, 24), x + cellW * 0.5, y + cellH * 0.43, cellW - 20);

    if (tamil) {
      ctx.fillStyle = accent;
      ctx.font = '700 20px "Noto Sans Tamil", sans-serif';
      ctx.fillText(tamil.slice(0, 22), x + cellW * 0.5, y + cellH * 0.74, cellW - 20);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  cachedAtlas = tex;
  return tex;
}

/** Shared 256×256 bilingual MTC bus shelter route board texture. */
export function getMtcBusShelterTexture(): THREE.CanvasTexture | null {
  if (cachedMtcTexture) return cachedMtcTexture;
  if (typeof document === 'undefined') return null;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#0f2744';
  ctx.fillRect(0, 0, 256, 256);
  ctx.fillStyle = '#facc15';
  ctx.fillRect(0, 0, 256, 56);
  ctx.fillStyle = '#0f172a';
  ctx.font = '800 30px "Barlow Condensed", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('MTC · CHENNAI', 128, 28);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 26px "JetBrains Mono", monospace';
  ctx.fillText('27B · 21G · 5A', 128, 112);
  ctx.fillText('154 · 47A · 102', 128, 152);

  ctx.fillStyle = '#7dd3fc';
  ctx.font = '700 24px "Noto Sans Tamil", sans-serif';
  ctx.fillText('அண்ணா சாலை', 128, 206);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  cachedMtcTexture = tex;
  return tex;
}
