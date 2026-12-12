/**
 * faceTextures.ts — Deterministic Procedural 3D Character Head Face Texture Generator
 *
 * Extracted from the removed legacy 2D procedural sprite atlas so the 3D character factory
 * retains crisp, deterministic 128x128 UV-mapped human faces (eyes, brows, nose, lips,
 * 1987 Madras moustache variants, bindi, age lines, and aviator sunglasses) with zero
 * network dependencies and zero Math.random() calls.
 */

export interface CharacterFaceOptions {
  moustache?: 'none' | 'thin' | 'bushy';
  sunglasses?: boolean;
  bindi?: boolean;
  browHex?: string;
  lipHex?: string;
  ageLines?: boolean;
}

export function hexToRgbTuple(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const expanded =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = Number.parseInt(expanded, 16);
  if (!Number.isFinite(n)) return [184, 130, 94];
  return [(n >>> 16) & 255, (n >>> 8) & 255, n & 255];
}

export function scaleRgbCss(rgb: [number, number, number], factor: number, alpha = 1): string {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * factor)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * factor)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * factor)));
  return alpha >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha.toFixed(2)})`;
}

/**
 * Generates a deterministic 128x128 UV-mapped human face texture for 3D character heads.
 * Centered at u = 0.5 (x = 64) so it aligns directly onto the +X forward hemisphere of a SphereGeometry.
 * Zero Math.random() calls; all shading is derived from skinHex and CharacterFaceOptions.
 */
export function generateCharacterFaceCanvas(
  skinHex: string,
  opts: CharacterFaceOptions = {}
): HTMLCanvasElement {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const baseRgb = hexToRgbTuple(skinHex || '#b8825e');
  const browCol = opts.browHex || '#161214';
  const lipCol = opts.lipHex || scaleRgbCss(baseRgb, 0.68);
  const cx = 64;
  const cy = 66;

  // Base skin fill across full head UV
  ctx.fillStyle = scaleRgbCss(baseRgb, 1.0);
  ctx.fillRect(0, 0, size, size);

  // Subtle top-to-chin vertical warmth & under-jaw ambient occlusion
  const faceShade = ctx.createLinearGradient(0, 18, 0, 112);
  faceShade.addColorStop(0.0, scaleRgbCss(baseRgb, 0.88));
  faceShade.addColorStop(0.32, scaleRgbCss(baseRgb, 1.06));
  faceShade.addColorStop(0.68, scaleRgbCss(baseRgb, 0.97));
  faceShade.addColorStop(1.0, scaleRgbCss(baseRgb, 0.72));
  ctx.fillStyle = faceShade;
  ctx.fillRect(0, 0, size, size);

  // Warm cheek & forehead highlight plane
  const cheekGlow = ctx.createRadialGradient(cx, cy - 6, 3, cx, cy, 34);
  cheekGlow.addColorStop(0, scaleRgbCss(baseRgb, 1.1, 0.45));
  cheekGlow.addColorStop(1, scaleRgbCss(baseRgb, 0.95, 0));
  ctx.fillStyle = cheekGlow;
  ctx.fillRect(cx - 34, cy - 34, 68, 68);

  // Subtle cheekbone & temple contour shading
  ctx.fillStyle = scaleRgbCss(baseRgb, 0.8, 0.35);
  ctx.beginPath();
  ctx.ellipse(cx - 17, cy + 8, 7, 11, 0.25, 0, Math.PI * 2);
  ctx.ellipse(cx + 17, cy + 8, 7, 11, -0.25, 0, Math.PI * 2);
  ctx.fill();

  // Orbital eye socket shadows
  const eyeY = cy - 6;
  const eyeOffsetX = 9.5;
  ctx.fillStyle = scaleRgbCss(baseRgb, 0.74, 0.55);
  ctx.beginPath();
  ctx.ellipse(cx - eyeOffsetX, eyeY, 6.2, 4.2, 0, 0, Math.PI * 2);
  ctx.ellipse(cx + eyeOffsetX, eyeY, 6.2, 4.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Eyes (sclera, deep brown iris, pupil, specular catchlight, upper lash line)
  for (const side of [-1, 1]) {
    const ex = cx + side * eyeOffsetX;
    ctx.fillStyle = '#ece8e2';
    ctx.beginPath();
    ctx.ellipse(ex, eyeY, 4.3, 2.3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#241610';
    ctx.beginPath();
    ctx.arc(ex, eyeY, 2.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#080608';
    ctx.beginPath();
    ctx.arc(ex, eyeY, 1.0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(ex - 0.9, eyeY - 1.1, 1.0, 1.0);

    ctx.strokeStyle = '#140f12';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(ex - 4.4, eyeY - 0.4);
    ctx.quadraticCurveTo(ex, eyeY - 3.3, ex + 4.4, eyeY - 0.4);
    ctx.stroke();
  }

  // Expressive eyebrows
  ctx.strokeStyle = browCol;
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 14.5, eyeY - 4.8);
  ctx.quadraticCurveTo(cx - 9.5, eyeY - 6.8, cx - 4.5, eyeY - 4.6);
  ctx.moveTo(cx + 4.5, eyeY - 4.6);
  ctx.quadraticCurveTo(cx + 9.5, eyeY - 6.8, cx + 14.5, eyeY - 4.8);
  ctx.stroke();

  // Optional bindi on forehead
  if (opts.bindi) {
    ctx.fillStyle = '#c81e32';
    ctx.beginPath();
    ctx.arc(cx, eyeY - 6.8, 1.7, 0, Math.PI * 2);
    ctx.fill();
  }

  // Nose bridge highlight + nostrils shadow
  ctx.fillStyle = scaleRgbCss(baseRgb, 1.12, 0.55);
  ctx.fillRect(cx - 1.2, eyeY + 0.5, 2.4, 9.5);
  ctx.fillStyle = scaleRgbCss(baseRgb, 0.68, 0.55);
  ctx.beginPath();
  ctx.ellipse(cx, eyeY + 11.2, 3.8, 1.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = scaleRgbCss(baseRgb, 0.45, 0.72);
  ctx.beginPath();
  ctx.arc(cx - 2.1, eyeY + 11.4, 1.05, 0, Math.PI * 2);
  ctx.arc(cx + 2.1, eyeY + 11.4, 1.05, 0, Math.PI * 2);
  ctx.fill();

  // Optional age/laugh lines
  if (opts.ageLines) {
    ctx.strokeStyle = scaleRgbCss(baseRgb, 0.68, 0.45);
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(cx - 7, eyeY + 11);
    ctx.quadraticCurveTo(cx - 9, eyeY + 16, cx - 7, eyeY + 20);
    ctx.moveTo(cx + 7, eyeY + 11);
    ctx.quadraticCurveTo(cx + 9, eyeY + 16, cx + 7, eyeY + 20);
    ctx.stroke();
  }

  // Lips (upper darker shade + fuller lower lip + parting line)
  const mouthY = cy + 12.2;
  ctx.fillStyle = lipCol;
  ctx.beginPath();
  ctx.moveTo(cx - 6.5, mouthY);
  ctx.quadraticCurveTo(cx - 2.5, mouthY - 2.2, cx, mouthY - 1.1);
  ctx.quadraticCurveTo(cx + 2.5, mouthY - 2.2, cx + 6.5, mouthY);
  ctx.quadraticCurveTo(cx, mouthY + 3.4, cx - 6.5, mouthY);
  ctx.fill();

  ctx.strokeStyle = scaleRgbCss(baseRgb, 0.36, 0.72);
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  ctx.moveTo(cx - 6.2, mouthY + 0.1);
  ctx.quadraticCurveTo(cx, mouthY + 0.8, cx + 6.2, mouthY + 0.1);
  ctx.stroke();

  // Classic 1987 Madras moustache variants
  if (opts.moustache && opts.moustache !== 'none') {
    ctx.fillStyle = browCol;
    const thick = opts.moustache === 'bushy' ? 3.2 : 1.9;
    const span = opts.moustache === 'bushy' ? 9.5 : 7.8;
    ctx.beginPath();
    ctx.moveTo(cx - span, mouthY - 0.5);
    ctx.quadraticCurveTo(cx - span * 0.45, mouthY - 2.6 - thick * 0.6, cx, mouthY - 1.8);
    ctx.quadraticCurveTo(cx + span * 0.45, mouthY - 2.6 - thick * 0.6, cx + span, mouthY - 0.5);
    ctx.quadraticCurveTo(cx + span * 0.45, mouthY - 0.6, cx, mouthY - 0.9);
    ctx.quadraticCurveTo(cx - span * 0.45, mouthY - 0.6, cx - span, mouthY - 0.5);
    ctx.fill();
  }

  // Optional 1987 retro aviator sunglasses
  if (opts.sunglasses) {
    ctx.fillStyle = '#091118';
    ctx.strokeStyle = '#c8b482';
    ctx.lineWidth = 1.2;
    for (const side of [-1, 1]) {
      const lx = cx + side * eyeOffsetX;
      ctx.beginPath();
      ctx.ellipse(lx, eyeY + 0.8, 6.2, 4.4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'rgba(120, 220, 240, 0.32)';
      ctx.fillRect(lx - 3.2, eyeY - 1.8, 3.2, 1.4);
      ctx.fillStyle = '#091118';
    }
    ctx.beginPath();
    ctx.moveTo(cx - 3.3, eyeY - 0.4);
    ctx.lineTo(cx + 3.3, eyeY - 0.4);
    ctx.stroke();
  }

  // Hairline back-of-head dark fill (helps blend with sculpted 3D hair mesh)
  ctx.fillStyle = browCol;
  ctx.fillRect(0, 0, size, 24);
  ctx.fillRect(0, 24, 24, 62);
  ctx.fillRect(size - 24, 24, 24, 62);

  return canvas;
}
