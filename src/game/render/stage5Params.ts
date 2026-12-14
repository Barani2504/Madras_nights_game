/**
 * stage5Params.ts — Pure, Deterministic, Zero-GC Stage 5 Filmic Camera & 3D LUT Math
 *
 * Covers:
 *   1. Camera-velocity Motion Blur, Cinematic Depth-of-Field (DoF), Temporal Resolve (TAA),
 *      and Anamorphic Lens Streak parameters (respecting reducedFlashing and gameplay readability)
 *   2. Deterministic 16x16x16 3D Filmic Color Grading LUT generator (256x16 RGBA strip)
 *      authored for 1987 Madras Kodak 5294 neon-night / golden-coast / tropical-day color science
 *   3. Telemetry label formatter
 */

export type MadrasLutMood = 'madras_night' | 'golden_coast' | 'tropical_day';

export const STAGE5_LUT_SIZE = 16;

export interface Stage5FilmicParams {
  taaEnabled: boolean;
  /** Temporal history blend factor [0..0.18] (lower during fast turns to prevent ghosting). */
  taaBlend: number;
  motionBlurEnabled: boolean;
  /** Camera-velocity shutter blur strength [0..1]. */
  motionBlurStrength: number;
  /** High-speed radial driving pull blur [0..0.55]. */
  radialBlurStrength: number;
  motionBlurSamples: number;
  dofEnabled: boolean;
  /** World-space focus distance in Madras units (distance from camera to Kai/car). */
  dofFocusDist: number;
  /** Depth range around focus distance that stays tack-sharp. */
  dofFocusRange: number;
  /** Maximum bokeh blur radius in pixels [0..5.5]. */
  dofMaxBlurPx: number;
  dofSamples: number;
  colorLutEnabled: boolean;
  /** 3D LUT grading blend strength [0..0.85]. */
  lutStrength: number;
  /** Smooth night-to-golden-to-day mood weights summing to 1.0. */
  lutNightWeight: number;
  lutGoldenWeight: number;
  lutDayWeight: number;
  /** Horizontal anamorphic lens streak intensity over bright headlights & neon [0..0.42]. */
  anamorphicStrength: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export function createStage5FilmicScratch(): Stage5FilmicParams {
  return {
    taaEnabled: false,
    taaBlend: 0,
    motionBlurEnabled: false,
    motionBlurStrength: 0,
    radialBlurStrength: 0,
    motionBlurSamples: 0,
    dofEnabled: false,
    dofFocusDist: 140,
    dofFocusRange: 220,
    dofMaxBlurPx: 0,
    dofSamples: 0,
    colorLutEnabled: false,
    lutStrength: 0,
    lutNightWeight: 1,
    lutGoldenWeight: 0,
    lutDayWeight: 0,
    anamorphicStrength: 0,
  };
}

/**
 * Computes Stage 5 filmic camera optics & grading parameters without allocations.
 * Keeps gameplay crisp (tight focus on Kai/vehicle, conservative motion blur) while
 * opening shallow cinematic bokeh during cutscenes and title flyovers.
 */
export function computeStage5FilmicParams(
  mode: 'TITLE_DEMO' | 'PLAYING' | 'CUTSCENE' | 'PAUSED',
  speedRatio: number,
  focusDistance: number,
  solarAltitudeDeg: number,
  daylight: number,
  nightStrength: number,
  reducedFlashing: boolean,
  reducedMotion: boolean,
  taaEnabled: boolean,
  motionBlurEnabled: boolean,
  motionBlurSamples: number,
  dofEnabled: boolean,
  dofSamples: number,
  colorLutEnabled: boolean,
  out: Stage5FilmicParams
): Stage5FilmicParams {
  const spd = clamp01(speedRatio);
  const day = clamp01(daylight);
  const night = clamp01(nightStrength);
  const alt = Number.isFinite(solarAltitudeDeg) ? solarAltitudeDeg : 18;
  const focus = Number.isFinite(focusDistance) ? Math.max(24, Math.min(900, focusDistance)) : 140;

  // 1. Temporal Resolve (TAA): conservative blend that relaxes rapidly with speed
  out.taaEnabled = taaEnabled;
  out.taaBlend = taaEnabled ? (0.11 - spd * 0.04) : 0;

  // 2. Speed-Gated Motion Blur (zero blur while walking/running on foot; engages only at high vehicle speeds)
  const mbActive = motionBlurEnabled && motionBlurSamples > 0 && !reducedMotion;
  out.motionBlurEnabled = mbActive;
  out.motionBlurSamples = mbActive ? Math.max(3, Math.min(9, Math.round(motionBlurSamples))) : 0;
  if (!mbActive) {
    out.motionBlurStrength = 0;
    out.radialBlurStrength = 0;
  } else if (mode === 'PLAYING') {
    const driveBlurT = clamp01((spd - 0.22) / 0.78);
    out.motionBlurStrength = driveBlurT * 0.52;
    out.radialBlurStrength = Math.max(0, spd - 0.42) * 0.44;
  } else {
    out.motionBlurStrength = 0.14;
    out.radialBlurStrength = 0;
  }

  // 3. Cinematic Depth-of-Field:
  //    - Cutscenes & Title Flyover: lush cinema lens shallow bokeh
  //    - Active Gameplay: wide 41m+ tack-sharp playfield so moving on foot/driving never looks soft
  const dofActive = dofEnabled && dofSamples > 0;
  out.dofEnabled = dofActive;
  out.dofSamples = dofActive ? Math.max(4, Math.min(8, Math.round(dofSamples))) : 0;
  out.dofFocusDist = focus;
  if (mode === 'CUTSCENE') {
    out.dofFocusRange = 95;
    out.dofMaxBlurPx = dofActive ? 4.4 : 0;
  } else if (mode === 'TITLE_DEMO') {
    out.dofFocusRange = 185;
    out.dofMaxBlurPx = dofActive ? 2.6 : 0;
  } else {
    out.dofFocusRange = 560 + spd * 110;
    out.dofMaxBlurPx = dofActive ? 0.95 : 0;
  }

  // 4. 1987 Madras 3D Filmic Color Grading LUT & Anamorphic Lens Streaks
  out.colorLutEnabled = colorLutEnabled;
  out.lutStrength = colorLutEnabled ? 0.72 : 0;

  // Smooth mood weights (Night / Golden Hour / Tropical Day) normalized to sum = 1
  const goldenRaw =
    alt >= -4 && alt <= 30
      ? clamp01(1 - Math.abs(alt - 9) / 19) * clamp01((alt + 4) / 7)
      : 0;
  const nightRaw = night * (1 - goldenRaw * 0.55);
  const dayRaw = day * (1 - goldenRaw * 0.65);
  const weightSum = Math.max(1e-4, nightRaw + goldenRaw + dayRaw);
  out.lutNightWeight = nightRaw / weightSum;
  out.lutGoldenWeight = goldenRaw / weightSum;
  out.lutDayWeight = dayRaw / weightSum;

  // Subtle anamorphic horizontal streaks gleam softly on night headlights/neon & sunset sun without blowing out sirens
  const streakBase = 0.035 + night * 0.075 + goldenRaw * 0.035;
  out.anamorphicStrength = colorLutEnabled
    ? streakBase * (reducedFlashing ? 0.45 : 1.0)
    : 0;

  return out;
}

/**
 * Evaluates a single RGB triplet through one of our 3 deterministic 1987 Madras film stock
 * color grading transforms (returned in [0..1] sRGB space).
 */
export function evaluateMadrasFilmGrade(
  r: number,
  g: number,
  b: number,
  mood: MadrasLutMood
): [number, number, number] {
  const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const shadowW = clamp01(1 - luma / 0.42);
  const midW = clamp01(1 - Math.abs(luma - 0.5) / 0.45);
  const highW = clamp01((luma - 0.52) / 0.48);

  // Filmic S-curve toe & shoulder (subtle Kodak print stock rolloff)
  const curve = (x: number) => {
    const c = clamp01(x);
    return clamp01(c * c * (3 - 2 * c) * 0.22 + c * 0.78);
  };

  let cr = curve(r);
  let cg = curve(g);
  let cb = curve(b);

  if (mood === 'madras_night') {
    // Deep teal-indigo shadows, warm sodium/tungsten mids, crisp magenta/amber neon highlights
    cr += shadowW * -0.025 + midW * 0.018 + highW * 0.032;
    cg += shadowW * 0.012 + midW * 0.004 + highW * 0.008;
    cb += shadowW * 0.042 + midW * -0.01 + highW * -0.012;
  } else if (mood === 'golden_coast') {
    // Saffron-gold coastal sunset highlights with cool Marina slate shadows
    cr += shadowW * -0.012 + midW * 0.032 + highW * 0.055;
    cg += shadowW * -0.004 + midW * 0.014 + highW * 0.022;
    cb += shadowW * 0.026 + midW * -0.022 + highW * -0.038;
  } else {
    // Crisp 1987 tropical Kodachrome daylight (clean turquoise bay + warm ochre plaster)
    cr += shadowW * -0.008 + midW * 0.014 + highW * 0.016;
    cg += shadowW * 0.004 + midW * 0.012 + highW * 0.01;
    cb += shadowW * 0.014 + midW * 0.006 + highW * 0.018;
  }

  // Gentle saturation vibrance boost without clipping bright neon
  const outLuma = 0.2126 * cr + 0.7152 * cg + 0.0722 * cb;
  const sat = mood === 'madras_night' ? 1.1 : mood === 'golden_coast' ? 1.12 : 1.07;
  cr = clamp01(outLuma + (cr - outLuma) * sat);
  cg = clamp01(outLuma + (cg - outLuma) * sat);
  cb = clamp01(outLuma + (cb - outLuma) * sat);

  return [cr, cg, cb];
}

/**
 * Generates a deterministic 2D horizontal strip 3D LUT (`width = size*size = 256`, `height = size = 16`,
 * RGBA Uint8Array) for a given Madras film stock mood. Zero network downloads.
 */
export function buildMadras3DLutData(
  mood: MadrasLutMood,
  size = STAGE5_LUT_SIZE
): Uint8Array {
  const width = size * size;
  const height = size;
  const data = new Uint8Array(width * height * 4);
  const invMax = 1 / Math.max(1, size - 1);

  for (let b = 0; b < size; b++) {
    const bf = b * invMax;
    for (let g = 0; g < size; g++) {
      const gf = g * invMax;
      for (let r = 0; r < size; r++) {
        const rf = r * invMax;
        const [or, og, ob] = evaluateMadrasFilmGrade(rf, gf, bf, mood);
        const x = b * size + r;
        const y = g;
        const idx = (y * width + x) * 4;
        data[idx] = Math.round(or * 255);
        data[idx + 1] = Math.round(og * 255);
        data[idx + 2] = Math.round(ob * 255);
        data[idx + 3] = 255;
      }
    }
  }

  return data;
}

export function formatStage5Label(
  taaActive: boolean,
  mbActive: boolean,
  dofActive: boolean,
  lutActive: boolean
): string {
  const parts: string[] = [];
  if (taaActive) parts.push('TAA');
  if (mbActive) parts.push('MB');
  if (dofActive) parts.push('DoF');
  if (lutActive) parts.push('LUT');
  return parts.length > 0 ? parts.join(' + ') : 'OFF';
}
