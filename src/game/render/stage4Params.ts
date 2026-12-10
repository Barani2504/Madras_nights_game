import type { WeatherKind } from '../systems/environment';

/**
 * stage4Params.ts — Pure, Deterministic, Zero-GC Stage 4 Surface Detail & Decal Logic
 *
 * Covers:
 *   1. Window interior parallax uniform parameters (depth, night room brightness, glass Fresnel)
 *   2. Road/wall micro-detail & raindrop puddle ripple parameters
 *   3. Deterministic static Madras road wear decal generator (oil slicks, tar patches,
 *      cast-iron stormwater manholes, faded lane arrows) — zero Math.random()
 *   4. Zero-GC dynamic combat/vehicle decal ring buffer (scorch marks, oil leaks, impact pockmarks)
 */

export type StaticDecalKind = 'oil' | 'tar_patch' | 'manhole' | 'lane_arrow';
export type DynamicDecalKind = 'scorch' | 'impact' | 'oil_spill';

export interface RoadRectLike {
  x: number;
  y: number;
  w: number;
  h: number;
  orientation: 'h' | 'v';
}

export interface StaticDecalPlacement {
  kind: StaticDecalKind;
  x: number;
  z: number;
  rotY: number;
  scaleX: number;
  scaleZ: number;
  opacity: number;
}

export interface DynamicDecalEntry {
  active: boolean;
  kind: DynamicDecalKind;
  x: number;
  z: number;
  rotY: number;
  radius: number;
  createdAt: number;
  lifetime: number;
}

export interface Stage4ParallaxParams {
  enabled: boolean;
  /** Interior room blend strength [0..1]. */
  strength: number;
  /** Virtual room depth in normalized pane units [0.7..1.4]. */
  roomDepth: number;
  /** Room lighting warmth/intensity scaled by dusk & night [0.15..1.25]. */
  roomGlow: number;
  /** Exterior window glass Fresnel sheen [0.18..0.65]. */
  glassReflect: number;
  /** Street-level monsoon wall damp/grime darkening [0..0.45]. */
  baseGrimeStrength: number;
}

export interface Stage4MicroDetailParams {
  enabled: boolean;
  /** Procedural raindrop ripple & puddle shimmer strength on wet roads [0..1]. */
  rainRippleStrength: number;
  /** Wet puddle specular contrast multiplier [0..1]. */
  puddleContrast: number;
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Deterministic mulberry32 PRNG for reproducible Madras street wear placement. */
function mulberry32(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createStage4ParallaxScratch(): Stage4ParallaxParams {
  return {
    enabled: false,
    strength: 0,
    roomDepth: 1.12,
    roomGlow: 0.4,
    glassReflect: 0.32,
    baseGrimeStrength: 0,
  };
}

export function createStage4MicroDetailScratch(): Stage4MicroDetailParams {
  return {
    enabled: false,
    rainRippleStrength: 0,
    puddleContrast: 0,
  };
}

export function computeInteriorParallaxParams(
  daylight: number,
  nightStrength: number,
  wetness: number,
  enabled: boolean,
  out: Stage4ParallaxParams
): Stage4ParallaxParams {
  out.enabled = enabled;
  if (!enabled) {
    out.strength = 0;
    out.roomDepth = 1.12;
    out.roomGlow = 0;
    out.glassReflect = 0;
    out.baseGrimeStrength = 0;
    return out;
  }

  const day = clamp01(daylight);
  const night = clamp01(nightStrength);
  const wet = clamp01(wetness);

  out.strength = 1.0;
  out.roomDepth = 1.15;
  // Lit rooms read clearly at dusk/night while retaining subtle daytime shaded depth
  out.roomGlow = 0.24 + night * 0.96;
  // Glass reflections catch bright coastal sky during the day and cool sheen at night
  out.glassReflect = 0.24 + day * 0.34;
  // Monsoon dampness darkens the plaster/concrete street-level contact band
  out.baseGrimeStrength = 0.22 + wet * 0.24;
  return out;
}

export function computeMicroSurfaceParams(
  weather: WeatherKind,
  wetness: number,
  enabled: boolean,
  out: Stage4MicroDetailParams
): Stage4MicroDetailParams {
  out.enabled = enabled;
  if (!enabled) {
    out.rainRippleStrength = 0;
    out.puddleContrast = 0;
    return out;
  }

  const wet = clamp01(wetness);
  const rainFactor =
    weather === 'heavy_monsoon' ? 1.0 : weather === 'drizzle' ? 0.58 : 0.0;
  out.rainRippleStrength = rainFactor * (0.35 + wet * 0.65);
  out.puddleContrast = 0.18 + wet * 0.82;
  return out;
}

/**
 * Generates deterministic Madras road surface wear decals (oil slicks, asphalt tar patches,
 * cast-iron stormwater manholes near curbs, and faded painted lane arrows) from road rects.
 * Returns up to `maxCount` placements — identical across every run for the same seed.
 */
export function generateStaticRoadDecals(
  roads: readonly RoadRectLike[],
  maxCount: number,
  seed = 198704
): StaticDecalPlacement[] {
  const cap = Math.max(0, Math.floor(maxCount));
  if (cap === 0 || roads.length === 0) return [];

  const rng = mulberry32(seed);
  const out: StaticDecalPlacement[] = [];

  // Compute proportional weight per road based on surface area
  let totalArea = 0;
  for (let i = 0; i < roads.length; i++) {
    totalArea += Math.max(1, roads[i].w * roads[i].h);
  }

  for (let i = 0; i < roads.length && out.length < cap; i++) {
    const r = roads[i];
    const area = Math.max(1, r.w * r.h);
    const roadQuota = Math.max(1, Math.round((area / totalArea) * cap));

    const marginX = Math.min(18, r.w * 0.14);
    const marginY = Math.min(18, r.h * 0.14);
    const usableW = Math.max(8, r.w - marginX * 2);
    const usableH = Math.max(8, r.h - marginY * 2);

    for (let j = 0; j < roadQuota && out.length < cap; j++) {
      const roll = rng();
      let kind: StaticDecalKind;
      if (roll < 0.38) {
        kind = 'oil';
      } else if (roll < 0.72) {
        kind = 'tar_patch';
      } else if (roll < 0.88) {
        kind = 'manhole';
      } else {
        kind = 'lane_arrow';
      }

      let x = r.x + marginX + rng() * usableW;
      let z = r.y + marginY + rng() * usableH;
      let rotY = rng() * Math.PI * 2;
      let scaleX = 16;
      let scaleZ = 16;
      let opacity = 0.65;

      if (kind === 'oil') {
        scaleX = 12 + rng() * 14;
        scaleZ = 10 + rng() * 12;
        opacity = 0.42 + rng() * 0.28;
      } else if (kind === 'tar_patch') {
        scaleX = 18 + rng() * 26;
        scaleZ = 14 + rng() * 20;
        rotY = (r.orientation === 'h' ? 0 : Math.PI * 0.5) + (rng() - 0.5) * 0.22;
        opacity = 0.48 + rng() * 0.26;
      } else if (kind === 'manhole') {
        // Place cast-iron stormwater grates close to the curb edge
        const edgeSide = rng() < 0.5 ? 0.14 : 0.86;
        if (r.orientation === 'h') {
          z = r.y + r.h * edgeSide;
        } else {
          x = r.x + r.w * edgeSide;
        }
        scaleX = 9.5;
        scaleZ = 9.5;
        opacity = 0.88;
      } else {
        // Faded painted road arrows aligned with traffic lanes
        const laneSide = rng() < 0.5 ? 0.3 : 0.7;
        if (r.orientation === 'h') {
          z = r.y + r.h * laneSide;
          rotY = laneSide < 0.5 ? 0 : Math.PI;
        } else {
          x = r.x + r.w * laneSide;
          rotY = laneSide < 0.5 ? Math.PI * 0.5 : -Math.PI * 0.5;
        }
        scaleX = 24;
        scaleZ = 12;
        opacity = 0.52;
      }

      out.push({ kind, x, z, rotY, scaleX, scaleZ, opacity });
    }
  }

  return out;
}

/**
 * Zero-GC ring buffer for persistent combat & vehicle street decals (explosion scorch marks,
 * fire char rings, gunshot pockmarks, oil leaks). Enforces spatial deduplication so repeated
 * frames of the same fire/explosion never waste ring slots.
 */
export class DynamicDecalRingBuffer {
  public readonly entries: DynamicDecalEntry[];
  private cursor = 0;
  private version = 0;

  constructor(public readonly capacity: number) {
    const cap = Math.max(1, Math.floor(capacity));
    this.entries = new Array<DynamicDecalEntry>(cap);
    for (let i = 0; i < cap; i++) {
      this.entries[i] = {
        active: false,
        kind: 'scorch',
        x: 0,
        z: 0,
        rotY: 0,
        radius: 14,
        createdAt: 0,
        lifetime: 45,
      };
    }
  }

  public getVersion(): number {
    return this.version;
  }

  public getActiveCount(worldTime: number, maxAllowed: number): number {
    const limit = Math.min(this.entries.length, Math.max(0, maxAllowed));
    let count = 0;
    for (let i = 0; i < limit; i++) {
      const e = this.entries[i];
      if (e.active && worldTime - e.createdAt < e.lifetime) {
        count++;
      }
    }
    return count;
  }

  /**
   * Stamps a dynamic decal if no active decal of the same kind already sits within `minSpacing`.
   * Returns true if a slot was written.
   */
  public stamp(
    kind: DynamicDecalKind,
    x: number,
    z: number,
    radius: number,
    rotY: number,
    worldTime: number,
    lifetime = 48,
    minSpacing = 18
  ): boolean {
    const minSq = minSpacing * minSpacing;
    for (let i = 0; i < this.entries.length; i++) {
      const e = this.entries[i];
      if (!e.active || e.kind !== kind) continue;
      if (worldTime - e.createdAt >= e.lifetime) {
        e.active = false;
        continue;
      }
      const dx = e.x - x;
      const dz = e.z - z;
      if (dx * dx + dz * dz < minSq) {
        return false;
      }
    }

    const slot = this.entries[this.cursor];
    slot.active = true;
    slot.kind = kind;
    slot.x = x;
    slot.z = z;
    slot.rotY = rotY;
    slot.radius = radius;
    slot.createdAt = worldTime;
    slot.lifetime = lifetime;
    this.cursor = (this.cursor + 1) % this.entries.length;
    this.version++;
    return true;
  }

  public clear(): void {
    for (let i = 0; i < this.entries.length; i++) {
      this.entries[i].active = false;
    }
    this.cursor = 0;
    this.version++;
  }
}

export function formatStage4Label(
  parallaxActive: boolean,
  staticDecalsCount: number,
  dynamicDecalsCount: number
): string {
  const totalDecals = staticDecalsCount + dynamicDecalsCount;
  if (parallaxActive && totalDecals > 0) return `Parallax + ${totalDecals} Decals`;
  if (parallaxActive) return 'Parallax';
  if (totalDecals > 0) return `${totalDecals} Decals`;
  return 'OFF';
}
