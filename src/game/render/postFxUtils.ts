import * as THREE from 'three';

/**
 * Stage 1 Artifact-Fix Utilities:
 *  - Deterministic 64x64 4-channel Blue-Noise / low-discrepancy tile texture (zero Math.random)
 *  - Per-frame R2 quasirandom golden-ratio temporal jitter
 *  - Soft HDR highlight roll-off & non-stacking distance-faded glow sprite math
 *  - Road light-pool overlap attenuation
 *  - 16-bin log-luminance histogram Eye Adaptation controller with sane [min, max] bounds
 */

export const BLUE_NOISE_SIZE = 64;

// Plastic constant (R2 2D low-discrepancy sequence) — breaks screen-aligned checker harmonics
const R2_G = 1.324717957244746;
const R2_A1 = 1 / R2_G;
const R2_A2 = 1 / (R2_G * R2_G);

export interface FrameJitter2D {
  x: number;
  y: number;
}

/**
 * Deterministic per-frame 2D golden-ratio (R2) offset in [0, 1).
 * Zero allocations when `out` is provided.
 */
export function computeFrameJitterR2(
  frameIndex: number,
  out: FrameJitter2D = { x: 0, y: 0 }
): FrameJitter2D {
  const n = (frameIndex & 0x3fff) + 1;
  out.x = (0.5 + R2_A1 * n) % 1;
  out.y = (0.5 + R2_A2 * n) % 1;
  return out;
}

function hashUint(v: number): number {
  let x = v >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

/**
 * Builds a deterministic 64x64 single-channel blue-noise-like tile in [0..255]
 * using a stratified 4096-permutation with toroidal neighbor energy relaxation
 * so adjacent texels maximize spectral separation (eliminating visible grid/checker beats).
 */
function generateBlueNoiseChannel(size: number, seed: number): Uint8Array {
  const n = size * size;
  const grid = new Float32Array(n);

  // Start from a uniform stratified permutation [0..n-1] / n
  const perm = new Uint16Array(n);
  for (let i = 0; i < n; i++) {
    perm[i] = i;
  }
  for (let i = n - 1; i > 0; i--) {
    const j = hashUint(seed + i * 2654435761) % (i + 1);
    const tmp = perm[i];
    perm[i] = perm[j];
    perm[j] = tmp;
  }
  for (let i = 0; i < n; i++) {
    grid[i] = (perm[i] + 0.5) / n;
  }

  // Toroidal isotropic blue-noise relaxation (void-and-cluster approximation):
  // Minimize low-frequency Gaussian energy (center=0.22, cardinals=0.135, diagonals=0.06; sum=1.0)
  // around 0.5 so neither clumps nor checkerboard patterns survive.
  const mask = size - 1;
  const localLowFreqOther = (x: number, y: number): number => {
    const xm = (x - 1) & mask;
    const xp = (x + 1) & mask;
    const ym = (y - 1) & mask;
    const yp = (y + 1) & mask;
    const row = y * size;
    const rowM = ym * size;
    const rowP = yp * size;
    return (
      (grid[row + xm] + grid[row + xp] + grid[rowM + x] + grid[rowP + x]) * 0.135 +
      (grid[rowM + xm] + grid[rowM + xp] + grid[rowP + xm] + grid[rowP + xp]) * 0.06
    );
  };

  for (let pass = 0; pass < 6; pass++) {
    const strideX = (13 + pass * 11) & mask;
    const strideY = (29 + pass * 7) & mask;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const x2 = (x + strideX) & mask;
        const y2 = (y + strideY) & mask;
        const i1 = y * size + x;
        const i2 = y2 * size + x2;
        if (i1 === i2) continue;

        const v1 = grid[i1];
        const v2 = grid[i2];
        const o1 = localLowFreqOther(x, y);
        const o2 = localLowFreqOther(x2, y2);

        const d1Before = o1 + v1 * 0.22 - 0.5;
        const d2Before = o2 + v2 * 0.22 - 0.5;
        const d1After = o1 + v2 * 0.22 - 0.5;
        const d2After = o2 + v1 * 0.22 - 0.5;

        if (d1After * d1After + d2After * d2After < d1Before * d1Before + d2Before * d2Before) {
          grid[i1] = v2;
          grid[i2] = v1;
        }
      }
    }
  }

  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    out[i] = Math.max(0, Math.min(255, Math.round(grid[i] * 255)));
  }
  return out;
}

/**
 * Generates a deterministic 64x64 RGBA blue-noise tile (4 independent channels:
 * R = angle/phase, G = step/ray offset, B = volumetric jitter, A = dither/grain).
 */
export function generateBlueNoiseTile64(seed = 1987): Uint8Array {
  const size = BLUE_NOISE_SIZE;
  const r = generateBlueNoiseChannel(size, seed ^ 0x13579bdf);
  const g = generateBlueNoiseChannel(size, seed ^ 0x2468ace0);
  const b = generateBlueNoiseChannel(size, seed ^ 0x369cf258);
  const a = generateBlueNoiseChannel(size, seed ^ 0x5a5a9696);

  const rgba = new Uint8Array(size * size * 4);
  const count = size * size;
  for (let i = 0; i < count; i++) {
    const o = i * 4;
    rgba[o] = r[i];
    rgba[o + 1] = g[i];
    rgba[o + 2] = b[i];
    rgba[o + 3] = a[i];
  }
  return rgba;
}

let cachedBlueNoiseTex: THREE.DataTexture | null = null;

/**
 * Shared GPU 64x64 RGBA Blue-Noise DataTexture (NearestFilter + RepeatWrapping).
 */
export function getSharedBlueNoiseTexture(): THREE.DataTexture {
  if (cachedBlueNoiseTex) return cachedBlueNoiseTex;
  const data = generateBlueNoiseTile64(1987);
  const tex = new THREE.DataTexture(data, BLUE_NOISE_SIZE, BLUE_NOISE_SIZE, THREE.RGBAFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedBlueNoiseTex = tex;
  return tex;
}

/**
 * Soft-shoulder HDR highlight roll-off (smoothly compresses luminance above `knee`
 * asymptotically toward `maxOut` so bright emissives & speculars never blow out to white).
 */
export function applySoftHighlightRolloff(
  luminance: number,
  knee = 1.05,
  maxOut = 2.15
): number {
  if (luminance <= 0) return 0;
  if (luminance <= knee) return luminance;
  const headroom = Math.max(0.05, maxOut - knee);
  const excess = luminance - knee;
  return knee + (headroom * excess) / (excess + headroom);
}

export interface GlowSpriteAttenuation {
  scaleMult: number;
  intensityMult: number;
}

/**
 * Computes camera-distance-faded, non-stacking glow sprite attenuation.
 * - Close to the camera (< 45 wu), glow halos pull back strongly so police sirens & headlights
 *   read as crisp coloured lamp housings with a soft rim instead of a blown-out white blob.
 * - Nearby overlapping sprites attenuate smoothly via `nearbyCount` so additive sprites never stack to white.
 */
export function computeDistanceFadedGlow(
  camDist: number,
  nearbyCount: number,
  isSiren: boolean,
  out: GlowSpriteAttenuation = { scaleMult: 1, intensityMult: 1 }
): GlowSpriteAttenuation {
  // Smoothstep fade-in from close camera distance (prevents giant billboard blobs next to player/car)
  const nearMin = isSiren ? 36 : 28;
  const nearMax = isSiren ? 185 : 140;
  const nearT = Math.max(0, Math.min(1, (camDist - nearMin) / (nearMax - nearMin)));
  const nearFade = nearT * nearT * (3 - 2 * nearT);

  // Far horizon gentle fade-out
  const farT = Math.max(0, Math.min(1, (camDist - 420) / 360));
  const farFade = 1 - farT * farT * (3 - 2 * farT);

  // Non-stacking suppression for overlapping glow sprites
  const stackDamp = 1 / (1 + Math.max(0, nearbyCount) * (isSiren ? 0.95 : 0.72));

  // Keep a small crisp halo even up close (min 0.24 for sirens, 0.28 for headlights/lamps)
  const closeFloor = isSiren ? 0.22 : 0.26;
  const distFactor = (closeFloor + (1 - closeFloor) * nearFade) * farFade;

  out.scaleMult = (isSiren ? 0.52 : 0.68) + nearFade * (isSiren ? 0.34 : 0.28);
  out.intensityMult = Math.max(0, Math.min(0.62, distFactor * stackDamp * (isSiren ? 0.54 : 0.62)));
  return out;
}

/**
 * Computes overlap-attenuated road light-pool decal intensity so busy intersections
 * with multiple streetlamps + headlights + sirens stay dark charcoal asphalt with crisp colored pools.
 */
export function computeRoadDecalAttenuation(
  overlapCount: number,
  wetness: number,
  baseIntensity: number
): number {
  const wet = Math.max(0, Math.min(1, wetness));
  const stackDamp = 1 / (1 + Math.max(0, overlapCount) * 0.68);
  const wetGain = 0.85 + wet * 0.22;
  return Math.max(0, Math.min(0.42, baseIntensity * wetGain * stackDamp));
}

// ---------------------------------------------------------------------------
// 16-bin Log-Luminance Histogram Eye Adaptation Controller (Zero GC)
// ---------------------------------------------------------------------------

export const EYE_ADAPT_HISTOGRAM_BINS = 16;
export const EYE_ADAPT_MIN_LOG_LUM = -4.5;
export const EYE_ADAPT_MAX_LOG_LUM = 2.5;
export const EYE_ADAPT_DEFAULT_MIN_EXPOSURE = 0.68;
export const EYE_ADAPT_DEFAULT_MAX_EXPOSURE = 1.14;

export interface EyeAdaptationConfig {
  minExposure: number;
  maxExposure: number;
  keyValue: number;
  lowPercentile: number;
  highPercentile: number;
  adaptDownSpeed: number;
  adaptUpSpeed: number;
}

export const DEFAULT_EYE_ADAPT_CONFIG: EyeAdaptationConfig = {
  minExposure: EYE_ADAPT_DEFAULT_MIN_EXPOSURE,
  maxExposure: EYE_ADAPT_DEFAULT_MAX_EXPOSURE,
  keyValue: 0.28,
  lowPercentile: 0.24,
  highPercentile: 0.88,
  adaptDownSpeed: 3.4,
  adaptUpSpeed: 1.45,
};

export interface EyeAdaptationState {
  currentExposure: number;
  targetExposure: number;
  avgLuminance: number;
  clippedRatio: number;
}

/**
 * Evaluates a 16-bin log-luminance histogram (trimmed between lowPercentile and highPercentile)
 * and returns a clamped target exposure in [config.minExposure, config.maxExposure].
 * Pure, deterministic, zero allocations.
 */
export function computeHistogramExposure(
  bins: Float32Array,
  totalWeight: number,
  skyTargetExposure: number,
  config: EyeAdaptationConfig = DEFAULT_EYE_ADAPT_CONFIG,
  outState?: EyeAdaptationState
): number {
  const clampedSky = Math.max(config.minExposure, Math.min(config.maxExposure, skyTargetExposure));
  if (totalWeight <= 1e-5) {
    if (outState) {
      outState.targetExposure = clampedSky;
      outState.avgLuminance = config.keyValue / Math.max(0.1, clampedSky);
      outState.clippedRatio = 0;
    }
    return clampedSky;
  }

  const lowCut = totalWeight * config.lowPercentile;
  const highCut = totalWeight * config.highPercentile;
  const binCount = bins.length;
  const logRange = EYE_ADAPT_MAX_LOG_LUM - EYE_ADAPT_MIN_LOG_LUM;

  let accum = 0;
  let weightedLogSum = 0;
  let keptWeight = 0;
  let topBinsWeight = 0;

  for (let i = 0; i < binCount; i++) {
    const w = bins[i];
    if (w <= 0) continue;
    if (i >= binCount - 2) {
      topBinsWeight += w;
    }
    const prev = accum;
    accum += w;
    const lo = Math.max(prev, lowCut);
    const hi = Math.min(accum, highCut);
    const overlap = hi - lo;
    if (overlap > 0) {
      const binLogLum = EYE_ADAPT_MIN_LOG_LUM + ((i + 0.5) / binCount) * logRange;
      weightedLogSum += binLogLum * overlap;
      keptWeight += overlap;
    }
  }

  const meanLogLum = keptWeight > 1e-5 ? weightedLogSum / keptWeight : -1.2;
  const avgLum = Math.max(0.025, Math.min(8.0, Math.exp(meanLogLum)));
  const clippedRatio = Math.max(0, Math.min(1, topBinsWeight / totalWeight));

  // Highlight protection: if >12% of pixels sit in top 2 bright bins, pull exposure gently downward
  const clipProtect = clippedRatio > 0.12 ? Math.max(0.76, 1 - (clippedRatio - 0.12) * 0.72) : 1.0;

  const rawHistExposure = (config.keyValue / (avgLum + 0.08)) * clipProtect;
  // Blend 60% measured histogram with 40% physical sky anchor to avoid dark-alley pumping
  const blended = rawHistExposure * 0.60 + clampedSky * 0.40;
  const targetExposure = Math.max(config.minExposure, Math.min(config.maxExposure, blended));

  if (outState) {
    outState.targetExposure = targetExposure;
    outState.avgLuminance = avgLum;
    outState.clippedRatio = clippedRatio;
  }
  return targetExposure;
}

/**
 * Stateful, zero-GC histogram eye-adaptation tracker for WebGL2 frames.
 * Supports both GPU RGBA pixel buffers (from a 16x16 downsample render target)
 * and analytical fallback estimates when GPU readback is unavailable (Low / Software-GL).
 */
export class EyeAdaptationController {
  public readonly bins = new Float32Array(EYE_ADAPT_HISTOGRAM_BINS);
  public readonly state: EyeAdaptationState = {
    currentExposure: 0.96,
    targetExposure: 0.96,
    avgLuminance: 0.28,
    clippedRatio: 0,
  };
  private readonly config: EyeAdaptationConfig;

  constructor(config: Partial<EyeAdaptationConfig> = {}) {
    this.config = { ...DEFAULT_EYE_ADAPT_CONFIG, ...config };
  }

  /**
   * Feeds a tiny RGBA8 pixel grid (e.g. 16x16 = 256 center-weighted pixels) into the 16-bin histogram.
   */
  public ingestRgba8Grid(pixels: Uint8Array, width: number, height: number, skyTargetExposure: number): number {
    this.bins.fill(0);
    const binCount = this.bins.length;
    const invRange = 1 / (EYE_ADAPT_MAX_LOG_LUM - EYE_ADAPT_MIN_LOG_LUM);
    let totalWeight = 0;

    const invW = 1 / Math.max(1, width);
    const invH = 1 / Math.max(1, height);

    for (let y = 0; y < height; y++) {
      const ny = (y + 0.5) * invH * 2 - 1;
      for (let x = 0; x < width; x++) {
        const nx = (x + 0.5) * invW * 2 - 1;
        // Center-weighted metering (gives road/player center 2.2x weight vs corners)
        const r2 = nx * nx + ny * ny;
        const w = 0.45 + 0.85 * Math.exp(-r2 * 1.4);

        const idx = (y * width + x) * 4;
        // Approximate sRGB->linear luminance (Rec.709)
        const sr = pixels[idx] / 255;
        const sg = pixels[idx + 1] / 255;
        const sb = pixels[idx + 2] / 255;
        const lum = Math.max(1e-4, 0.2126 * sr * sr + 0.7152 * sg * sg + 0.0722 * sb * sb);

        // Undo current exposure to recover pre-exposure scene luminance estimate
        const sceneLum = lum / Math.max(0.25, this.state.currentExposure);
        const logLum = Math.log(Math.max(1e-4, sceneLum));
        const t = (logLum - EYE_ADAPT_MIN_LOG_LUM) * invRange;
        const binIdx = Math.max(0, Math.min(binCount - 1, Math.floor(t * binCount)));
        this.bins[binIdx] += w;
        totalWeight += w;
      }
    }

    return computeHistogramExposure(this.bins, totalWeight, skyTargetExposure, this.config, this.state);
  }

  /**
   * Analytical fallback when GPU readback is skipped (Low / Software-GL / headless).
   */
  public ingestAnalytical(
    daylight: number,
    wetness: number,
    nearbyLightSum: number,
    skyTargetExposure: number
  ): number {
    this.bins.fill(0);
    // Estimate effective scene luminance from daylight + wet-road bounce + active local lights
    const estLum = Math.max(
      0.04,
      0.09 + daylight * 0.48 + wetness * daylight * 0.14 + Math.min(0.45, nearbyLightSum * 0.08)
    );
    const invRange = 1 / (EYE_ADAPT_MAX_LOG_LUM - EYE_ADAPT_MIN_LOG_LUM);
    const centerT = (Math.log(estLum) - EYE_ADAPT_MIN_LOG_LUM) * invRange;
    const centerBin = Math.max(0, Math.min(this.bins.length - 1, Math.floor(centerT * this.bins.length)));
    this.bins[centerBin] = 1.0;
    if (centerBin > 0) this.bins[centerBin - 1] = 0.45;
    if (centerBin < this.bins.length - 1) this.bins[centerBin + 1] = 0.45;
    return computeHistogramExposure(this.bins, 1.9, skyTargetExposure, this.config, this.state);
  }

  /**
   * Smoothly damps currentExposure toward targetExposure using asymmetric light/dark speeds.
   */
  public step(dt: number): number {
    const safeDt = Math.max(0, Math.min(0.1, dt));
    const target = Math.max(
      this.config.minExposure,
      Math.min(this.config.maxExposure, this.state.targetExposure)
    );
    const speed =
      target < this.state.currentExposure
        ? this.config.adaptDownSpeed
        : this.config.adaptUpSpeed;
    const alpha = 1 - Math.exp(-speed * safeDt);
    this.state.currentExposure += (target - this.state.currentExposure) * alpha;
    this.state.currentExposure = Math.max(
      this.config.minExposure,
      Math.min(this.config.maxExposure, this.state.currentExposure)
    );
    return this.state.currentExposure;
  }

  public reset(initialExposure = 0.94): void {
    const clamped = Math.max(
      this.config.minExposure,
      Math.min(this.config.maxExposure, initialExposure)
    );
    this.state.currentExposure = clamped;
    this.state.targetExposure = clamped;
    this.state.clippedRatio = 0;
  }
}
