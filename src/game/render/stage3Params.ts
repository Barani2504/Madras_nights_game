import type { WeatherKind } from '../systems/environment';

/**
 * stage3Params.ts — Pure, Zero-GC Stage 3 Atmosphere, Ocean & Wind Math
 *
 * Kept completely free of WebGL/DOM side effects so every calculation can be
 * deterministically verified by Vitest and called inside the hot 60 FPS loop
 * using pre-allocated scratch structs.
 */

export interface Stage3VolumetricParams {
  fogEnabled: boolean;
  godRaysEnabled: boolean;
  /** Base sea-level exponential fog density (world units^-1). */
  fogDensity: number;
  /** Vertical height decay rate (world units^-1); larger = tighter low-lying coastal mist. */
  heightFalloff: number;
  /** World Y reference plane for coastal mist concentration. */
  heightBaseY: number;
  /** Maximum optical opacity so distant landmarks & skyline remain legible. */
  fogMaxOpacity: number;
  /** Linear RGB ambient fog tint. */
  fogColorR: number;
  fogColorG: number;
  fogColorB: number;
  /** Linear RGB Mie forward-scattering / god-ray tint. */
  scatterColorR: number;
  scatterColorG: number;
  scatterColorB: number;
  /** Henyey-Greenstein forward-scatter anisotropy g in [0.55..0.82]. */
  mieG: number;
  /** Strength of solar/lunar Mie horizon halo blended into height fog. */
  mieStrength: number;
  /** Radial crepuscular shaft intensity (0 when disabled or obscured). */
  godRayIntensity: number;
  /** Per-step radial attenuation decay in [0.91..0.96]. */
  godRayDecay: number;
  /** Active radial march steps (0..24). */
  godRaySteps: number;
  /** Internal volumetric target resolution scale (0.45..0.7). */
  resolutionScale: number;
}

export interface Stage3LightScreenPos {
  /** Projected screen-space UV in [0..1] (may extend slightly outside viewport when grazing). */
  u: number;
  v: number;
  /** Smooth visibility weight [0..1] fading to 0 when light is behind the camera or far offscreen. */
  visibility: number;
}

export interface Stage3WindParams {
  enabled: boolean;
  /** Overall coastal monsoon bend amplitude [0..1.45]. */
  strength: number;
  /** Normalized horizontal wind vector X. */
  dirX: number;
  /** Normalized horizontal wind vector Z. */
  dirZ: number;
  /** High-frequency palm frond tip flutter frequency (rad/s). */
  flutterFreq: number;
  /** High-frequency palm frond tip flutter amplitude. */
  flutterAmp: number;
}

export interface Stage3OceanParams {
  /** Wave height multiplier driven by monsoon wind [0.65..1.65]. */
  waveAmpScale: number;
  /** Grazing-angle Fresnel sky sheen strength [0.25..0.9]. */
  fresnelStrength: number;
  /** Animated sun/moon specular glitter path intensity [0.1..1.15]. */
  glitterStrength: number;
  /** Breaking shoreline surf foam intensity [0.25..0.85]. */
  foamStrength: number;
  /** Offshore monsoon crest whitecap intensity [0..0.65]. */
  whitecapStrength: number;
  /** Shallow Marina Beach emerald-turquoise linear RGB. */
  shallowR: number;
  shallowG: number;
  shallowB: number;
  /** Deep Bay of Bengal offshore indigo-sapphire linear RGB. */
  deepR: number;
  deepG: number;
  deepB: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function createStage3VolumetricScratch(): Stage3VolumetricParams {
  return {
    fogEnabled: false,
    godRaysEnabled: false,
    fogDensity: 0.00045,
    heightFalloff: 0.014,
    heightBaseY: 0,
    fogMaxOpacity: 0.58,
    fogColorR: 0.14,
    fogColorG: 0.2,
    fogColorB: 0.3,
    scatterColorR: 0.9,
    scatterColorG: 0.65,
    scatterColorB: 0.42,
    mieG: 0.72,
    mieStrength: 0.35,
    godRayIntensity: 0,
    godRayDecay: 0.94,
    godRaySteps: 0,
    resolutionScale: 0,
  };
}

export function createStage3LightScreenScratch(): Stage3LightScreenPos {
  return { u: 0.5, v: 0.5, visibility: 0 };
}

export function createStage3WindScratch(): Stage3WindParams {
  return {
    enabled: false,
    strength: 0,
    dirX: -0.78,
    dirZ: 0.62,
    flutterFreq: 3.4,
    flutterAmp: 0,
  };
}

export function createStage3OceanScratch(): Stage3OceanParams {
  return {
    waveAmpScale: 1.0,
    fresnelStrength: 0.55,
    glitterStrength: 0.55,
    foamStrength: 0.48,
    whitecapStrength: 0.12,
    shallowR: 0.04,
    shallowG: 0.24,
    shallowB: 0.28,
    deepR: 0.015,
    deepG: 0.065,
    deepB: 0.135,
  };
}

/**
 * Computes physically motivated Stage 3 height-fog and crepuscular god-ray parameters
 * tuned specifically for 1987 coastal Madras (Bay of Bengal humidity, golden-hour saffron haze,
 * neon-blue monsoon nights).
 */
export function computeVolumetricAtmosphereParams(
  weather: WeatherKind,
  solarAltitudeDeg: number,
  daylight: number,
  nightStrength: number,
  fogEnabled: boolean,
  godRaysEnabled: boolean,
  godRaySteps: number,
  resolutionScale: number,
  reducedFlashing: boolean,
  out: Stage3VolumetricParams
): Stage3VolumetricParams {
  const day = clamp01(daylight);
  const night = clamp01(nightStrength);
  const alt = Number.isFinite(solarAltitudeDeg) ? solarAltitudeDeg : 18;

  // Golden hour bell curve peaks strongly around 2°..18° solar elevation
  const goldenHour =
    alt >= -4 && alt <= 32
      ? clamp01(1 - Math.abs(alt - 9.5) / 20.5) * clamp01((alt + 4) / 7)
      : 0;

  const isMonsoon = weather === 'heavy_monsoon';
  const isDrizzle = weather === 'drizzle';

  // Height-based sea-level mist density & falloff
  const baseDensity = isMonsoon ? 0.00092 : isDrizzle ? 0.00066 : 0.00044;
  // Humid coastal nights keep mist closer to Marina roads & harbour alleys
  out.fogDensity = baseDensity * (1 + night * 0.18 + goldenHour * 0.12);
  out.heightFalloff = isMonsoon ? 0.0115 : isDrizzle ? 0.0135 : 0.0165;
  out.heightBaseY = -2.0;
  out.fogMaxOpacity = isMonsoon ? 0.68 : isDrizzle ? 0.56 : 0.46;

  // Ambient coastal haze linear RGB:
  // Deep indigo-teal at night -> warm golden-peach at dawn/dusk -> humid coastal azure at noon
  const nightFogR = isMonsoon ? 0.045 : 0.04;
  const nightFogG = isMonsoon ? 0.075 : 0.085;
  const nightFogB = isMonsoon ? 0.135 : 0.165;

  const dayFogR = isMonsoon ? 0.24 : 0.36;
  const dayFogG = isMonsoon ? 0.29 : 0.48;
  const dayFogB = isMonsoon ? 0.36 : 0.62;

  let fr = mix(nightFogR, dayFogR, day);
  let fg = mix(nightFogG, dayFogG, day);
  let fb = mix(nightFogB, dayFogB, day);

  // Blend golden-hour warm coastal humidity into ambient fog
  fr = mix(fr, 0.62, goldenHour * 0.52);
  fg = mix(fg, 0.38, goldenHour * 0.48);
  fb = mix(fb, 0.26, goldenHour * 0.4);

  out.fogColorR = fr;
  out.fogColorG = fg;
  out.fogColorB = fb;

  // Mie forward-scattering & crepuscular shaft tint
  const useMoon = day < 0.14;
  if (useMoon) {
    // Crisp silvery-cyan Bay of Bengal moonlight shafts
    out.scatterColorR = 0.42;
    out.scatterColorG = 0.68;
    out.scatterColorB = 0.96;
  } else {
    // Saffron-gold dawn/dusk transitioning to warm tropical sunlight at noon
    out.scatterColorR = mix(0.96, 1.0, goldenHour);
    out.scatterColorG = mix(0.84, 0.64, goldenHour);
    out.scatterColorB = mix(0.68, 0.34, goldenHour);
  }

  out.mieG = isMonsoon ? 0.64 : mix(0.72, 0.78, goldenHour);
  out.mieStrength = fogEnabled
    ? (isMonsoon ? 0.22 : 0.36) + goldenHour * 0.28 + (useMoon ? 0.12 : 0)
    : 0;

  // God-ray strength: strongest at low sun (dawn/dusk), subtle crisp beams at high sun or clear moonlit night
  const weatherAtten = isMonsoon ? 0.32 : isDrizzle ? 0.62 : 1.0;
  const flashCap = reducedFlashing ? 0.68 : 1.0;
  const rawShafts = useMoon
    ? 0.28 * weatherAtten
    : (0.24 + goldenHour * 0.38) * weatherAtten;

  out.fogEnabled = fogEnabled;
  out.godRaysEnabled = godRaysEnabled && godRaySteps > 0;
  out.godRaySteps = out.godRaysEnabled ? Math.max(8, Math.min(24, Math.round(godRaySteps))) : 0;
  out.godRayIntensity = out.godRaysEnabled ? clamp01(rawShafts * flashCap) : 0;
  out.godRayDecay = isMonsoon ? 0.925 : 0.948;
  out.resolutionScale =
    fogEnabled || out.godRaysEnabled ? Math.max(0.35, Math.min(0.85, resolutionScale || 0.45)) : 0;

  return out;
}

/**
 * Projects a distant directional light (sun or moon) into screen-space UV [0..1]
 * using a column-major 4x4 view-projection matrix (Three.js Matrix4.elements layout).
 * Zero allocations; gracefully fades visibility to 0 when the light is behind the camera
 * or far outside the frame so radial crepuscular shafts never invert or pop.
 */
export function projectLightToScreenUv(
  camX: number,
  camY: number,
  camZ: number,
  dirX: number,
  dirY: number,
  dirZ: number,
  viewProjElements: ArrayLike<number>,
  out: Stage3LightScreenPos
): Stage3LightScreenPos {
  const px = camX + dirX * 2600;
  const py = camY + dirY * 2600;
  const pz = camZ + dirZ * 2600;

  const m = viewProjElements;
  const cx = m[0] * px + m[4] * py + m[8] * pz + m[12];
  const cy = m[1] * px + m[5] * py + m[9] * pz + m[13];
  const cw = m[3] * px + m[7] * py + m[11] * pz + m[15];

  if (!Number.isFinite(cw) || cw <= 1e-4) {
    out.u = 0.5;
    out.v = 0.5;
    out.visibility = 0;
    return out;
  }

  const ndcX = cx / cw;
  const ndcY = cy / cw;
  const u = ndcX * 0.5 + 0.5;
  const v = ndcY * 0.5 + 0.5;

  // Smooth radial falloff when the sun/moon sits near or slightly past the screen border
  const dx = u - 0.5;
  const dy = v - 0.5;
  const distFromCenter = Math.hypot(dx, dy);
  const edgeFade = clamp01(1 - Math.max(0, distFromCenter - 0.62) / 0.78);
  // Also fade smoothly as light approaches the horizon below 0
  const elevFade = clamp01((dirY + 0.04) / 0.16);

  out.u = Math.max(-0.6, Math.min(1.6, u));
  out.v = Math.max(-0.6, Math.min(1.6, v));
  out.visibility = edgeFade * elevFade;
  return out;
}

/**
 * Computes deterministic Bay of Bengal NE monsoon wind sway & frond flutter parameters.
 * Zero Math.random() — smoothly modulated by deterministic multi-harmonic gusts.
 */
export function computeWindFoliageParams(
  weather: WeatherKind,
  worldTime: number,
  enabled: boolean,
  out: Stage3WindParams
): Stage3WindParams {
  out.enabled = enabled;
  if (!enabled) {
    out.strength = 0;
    out.dirX = -0.78;
    out.dirZ = 0.62;
    out.flutterFreq = 0;
    out.flutterAmp = 0;
    return out;
  }

  const t = Number.isFinite(worldTime) ? worldTime : 0;
  // NE Bay of Bengal trade wind blowing inland from east-northeast (-X, +Z) with gentle swirl
  const angle = 2.46 + Math.sin(t * 0.19) * 0.24 + Math.cos(t * 0.083) * 0.12;
  out.dirX = Math.cos(angle);
  out.dirZ = Math.sin(angle);

  // Deterministic gust wave
  const gust = 0.85 + 0.22 * Math.sin(t * 0.55) + 0.12 * Math.sin(t * 1.37 + 1.1);

  if (weather === 'heavy_monsoon') {
    out.strength = 1.15 * gust;
    out.flutterFreq = 5.6;
    out.flutterAmp = 1.18;
  } else if (weather === 'drizzle') {
    out.strength = 0.66 * gust;
    out.flutterFreq = 4.2;
    out.flutterAmp = 0.72;
  } else {
    out.strength = 0.34 * gust;
    out.flutterFreq = 3.1;
    out.flutterAmp = 0.38;
  }

  return out;
}

/**
 * Computes coastal Bay of Bengal ocean shader parameters (shallow turquoise shoals vs.
 * deep offshore indigo, Fresnel grazing reflection, sun/moon specular glitter, and monsoon whitecaps).
 */
export function computeOceanShaderParams(
  weather: WeatherKind,
  daylight: number,
  solarAltitudeDeg: number,
  out: Stage3OceanParams
): Stage3OceanParams {
  const day = clamp01(daylight);
  const alt = Number.isFinite(solarAltitudeDeg) ? solarAltitudeDeg : 18;
  const lowSun =
    alt >= -2 && alt <= 28
      ? clamp01(1 - Math.abs(alt - 10) / 18) * clamp01((alt + 2) / 6)
      : 0;

  const isMonsoon = weather === 'heavy_monsoon';
  const isDrizzle = weather === 'drizzle';

  out.waveAmpScale = isMonsoon ? 1.52 : isDrizzle ? 1.08 : 0.78;
  out.fresnelStrength = isMonsoon ? 0.48 : mix(0.68, 0.54, day);
  // Glitter path sparkles strongly under low sunset/sunrise sun and clear moonlight
  out.glitterStrength = (isMonsoon ? 0.28 : isDrizzle ? 0.52 : 0.88) * (0.68 + lowSun * 0.45);
  out.foamStrength = isMonsoon ? 0.78 : isDrizzle ? 0.58 : 0.46;
  out.whitecapStrength = isMonsoon ? 0.54 : isDrizzle ? 0.22 : 0.06;

  // Shallow Bay of Bengal coastal emerald-turquoise (darkens gracefully at night)
  out.shallowR = mix(0.018, isMonsoon ? 0.055 : 0.045, day);
  out.shallowG = mix(0.075, isMonsoon ? 0.175 : 0.245, day);
  out.shallowB = mix(0.115, isMonsoon ? 0.215 : 0.275, day);

  // Deep offshore indigo-navy
  out.deepR = mix(0.008, isMonsoon ? 0.025 : 0.016, day);
  out.deepG = mix(0.026, isMonsoon ? 0.065 : 0.068, day);
  out.deepB = mix(0.062, isMonsoon ? 0.118 : 0.155, day);

  return out;
}

export function formatStage3Label(volFogActive: boolean, godRaysActive: boolean): string {
  if (volFogActive && godRaysActive) return 'VolFog + GodRays';
  if (volFogActive) return 'VolFog';
  if (godRaysActive) return 'GodRays';
  return 'OFF';
}
