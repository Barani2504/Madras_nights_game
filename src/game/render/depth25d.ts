/**
 * depth25d.ts — Shared "near-3D" projection & geometry for the top-down renderers.
 *
 * The simulation stays 100% 2D (collision, AI, input all use flat world X/Y).
 * Only the *drawing* is lifted into 2.5D with a true perspective projection from a
 * virtual camera hovering `camHeight` px above the screen centre:
 *
 *      screenPoint = C + (P - C) * D / (D - h)
 *
 *   C = camera ground position, P = world point, h = point height, D = camera height.
 *
 * Consequences (all physically consistent, no hand-tuned offsets):
 *   • Rooftops are scaled up and pushed *away* from the screen centre, so walls
 *     facing the camera become visible and the city "leans" as you drive past it.
 *   • Only wall faces that look toward the camera are drawn.
 *   • Cars / people / palms get a small height-based lift + a light-direction shadow.
 *
 * Pure math, zero DOM / Pixi imports, zero Math.random → deterministic & unit-testable.
 */

import type { BuildingRect } from '../types';

export interface Depth25Config {
  /** Virtual camera height above the ground plane (px). Larger = flatter. */
  camHeight: number;
  /**
   * The camera "looks" slightly north: its ground point sits `tiltY` px below the screen centre.
   * That gives the classic 3/4 look (south walls visible, objects lean north) and makes even
   * things at screen centre — like the player's car — show visible thickness.
   */
  tiltY: number;
  /** Building height = heightBase + heightOffset * heightPerOffset (px). */
  heightBase: number;
  heightPerOffset: number;
  /** Windows are generated per wall: one column roughly every `windowPitch` px. */
  windowPitch: number;
  /** Vertical window pitch in px. */
  floorPitch: number;
}

export const DEFAULT_DEPTH_CONFIG: Readonly<Depth25Config> = {
  camHeight: 1500,
  tiltY: 330,
  heightBase: 80,
  heightPerOffset: 4.5,
  windowPitch: 30,
  floorPitch: 34,
};

/** "Depth off" — practically orthographic: no leaning roofs, no visible walls. */
export const FLAT_DEPTH_CONFIG: Readonly<Depth25Config> = {
  ...DEFAULT_DEPTH_CONFIG,
  camHeight: 1e9,
  tiltY: 0,
};

/* ------------------------------------------------------------------ */
/* Colour helpers                                                      */
/* ------------------------------------------------------------------ */

export type Rgb = [number, number, number];

export function parseRgb(color: string, fallback: Rgb = [22, 34, 48]): Rgb {
  if (color.startsWith('#')) {
    let c = color.slice(1);
    if (c.length === 3) c = c.split('').map((ch) => ch + ch).join('');
    if (c.length === 6) {
      const n = Number.parseInt(c, 16);
      if (!Number.isNaN(n)) return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    }
  }
  return fallback;
}

export function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function scaleRgb(c: Rgb, k: number): Rgb {
  return [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];
}

export function rgbToHex(c: Rgb): number {
  return (
    (Math.round(Math.max(0, Math.min(255, c[0]))) << 16) |
    (Math.round(Math.max(0, Math.min(255, c[1]))) << 8) |
    Math.round(Math.max(0, Math.min(255, c[2])))
  );
}

export function rgbToCss(c: Rgb): string {
  return `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
}

/* ------------------------------------------------------------------ */
/* Deterministic hashing (no Math.random in src/game)                   */
/* ------------------------------------------------------------------ */

export function hashString(s: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

/** Stateless 0..1 hash from a seed + integer lattice coordinates. */
export function hash01(seed: number, a: number, b: number): number {
  let h = (seed ^ Math.imul(a + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  h = Math.imul(h, 0x297a2d39) >>> 0;
  h ^= h >>> 15;
  return (h >>> 0) / 4294967296;
}

/* ------------------------------------------------------------------ */
/* Projection                                                          */
/* ------------------------------------------------------------------ */

export function perspectiveScale(height: number, cfg: Depth25Config = DEFAULT_DEPTH_CONFIG): number {
  const d = cfg.camHeight;
  return d / Math.max(1, d - height);
}

export function buildingHeight(
  b: Pick<BuildingRect, 'heightOffset'>,
  cfg: Depth25Config = DEFAULT_DEPTH_CONFIG
): number {
  return cfg.heightBase + b.heightOffset * cfg.heightPerOffset;
}

export interface Pt {
  x: number;
  y: number;
}

export function projectPoint(
  x: number,
  y: number,
  height: number,
  camX: number,
  camY: number,
  cfg: Depth25Config = DEFAULT_DEPTH_CONFIG,
  out: Pt = { x: 0, y: 0 }
): Pt {
  const s = perspectiveScale(height, cfg);
  out.x = camX + (x - camX) * s;
  out.y = camY + (y - camY) * s;
  return out;
}

/** Screen-space displacement of a point lifted to `height` (what you add to its ground pos). */
export function liftOffset(
  x: number,
  y: number,
  height: number,
  camX: number,
  camY: number,
  cfg: Depth25Config = DEFAULT_DEPTH_CONFIG,
  out: Pt = { x: 0, y: 0 }
): Pt {
  const k = perspectiveScale(height, cfg) - 1;
  out.x = (x - camX) * k;
  out.y = (y - camY) * k;
  return out;
}

/* ------------------------------------------------------------------ */
/* Lighting → shadow direction                                         */
/* ------------------------------------------------------------------ */

export interface SunLight {
  /** Unit direction a shadow is cast toward. */
  dx: number;
  dy: number;
  /** Shadow length per px of object height. */
  lenPerHeight: number;
  /** 0..1 opacity of cast shadows. */
  alpha: number;
  /** 0..1 how "daytime" the scene is (drives wall brightness & window glow). */
  daylight: number;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * Sun/moon model. Morning sun is east (shadow → west), evening sun is west
 * (shadow → east), noon shadows are short and point south. Night uses a weak,
 * fixed "street glow" key light so buildings still ground themselves.
 */
export function sunFromClock(
  clockHours: number,
  weather: 'clear' | 'drizzle' | 'heavy_monsoon' | string = 'clear'
): SunLight {
  const h = ((clockHours % 24) + 24) % 24;
  const daylight = smoothstep(5.2, 7.2, h) * (1 - smoothstep(17.2, 19.2, h));

  // Sun arc 6h → 18h : angle 0 → π
  const arc = Math.max(0, Math.min(1, (h - 6) / 12)) * Math.PI;
  const dayDx = -Math.cos(arc);
  const dayDy = 0.42 + 0.3 * Math.sin(arc);
  const dayLen = 0.3 + 0.9 * Math.abs(Math.cos(arc));

  // Night key light (neon spill from the south-west)
  const nightDx = 0.55;
  const nightDy = 0.84;
  const nightLen = 0.34;

  let dx = nightDx + (dayDx - nightDx) * daylight;
  let dy = nightDy + (dayDy - nightDy) * daylight;
  const norm = Math.hypot(dx, dy) || 1;
  dx /= norm;
  dy /= norm;

  const lenPerHeight = nightLen + (dayLen - nightLen) * daylight;
  const weatherK = weather === 'heavy_monsoon' ? 0.5 : weather === 'drizzle' ? 0.78 : 1;
  const alpha = (0.3 + 0.24 * daylight) * weatherK;

  return { dx, dy, lenPerHeight, alpha, daylight };
}

/* ------------------------------------------------------------------ */
/* Convex hull (for swept shadow volumes)                              */
/* ------------------------------------------------------------------ */

export function convexHull(points: number[]): number[] {
  const n = points.length / 2;
  const idx: number[] = [];
  for (let i = 0; i < n; i++) idx.push(i);
  idx.sort((a, b) => points[a * 2] - points[b * 2] || points[a * 2 + 1] - points[b * 2 + 1]);
  const cross = (o: number, a: number, b: number): number =>
    (points[a * 2] - points[o * 2]) * (points[b * 2 + 1] - points[o * 2 + 1]) -
    (points[a * 2 + 1] - points[o * 2 + 1]) * (points[b * 2] - points[o * 2]);
  const lower: number[] = [];
  for (const i of idx) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], i) <= 0) lower.pop();
    lower.push(i);
  }
  const upper: number[] = [];
  for (let k = idx.length - 1; k >= 0; k--) {
    const i = idx[k];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], i) <= 0) upper.pop();
    upper.push(i);
  }
  lower.pop();
  upper.pop();
  const hull = lower.concat(upper);
  const out: number[] = [];
  for (const i of hull) out.push(points[i * 2], points[i * 2 + 1]);
  return out;
}

/* ------------------------------------------------------------------ */
/* Building geometry                                                   */
/* ------------------------------------------------------------------ */

export type WallSide = 'n' | 's' | 'e' | 'w';

export interface WallQuad {
  side: WallSide;
  /** base0, base1, roof1, roof0 as x,y pairs (8 numbers). base = ground, roof = top edge. */
  pts: number[];
  /** Edge length on the ground (px) */
  length: number;
  /** 0.4..1.1 sun-facing brightness multiplier */
  shade: number;
}

export interface BuildingGeometry {
  height: number;
  scale: number;
  roof: { x: number; y: number; w: number; h: number };
  walls: WallQuad[];
  /** Flat x,y polygon of the cast shadow on the ground (convex hull). */
  shadow: number[];
}

const SIDE_NORMAL: Record<WallSide, Pt> = {
  n: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  e: { x: 1, y: 0 },
  w: { x: -1, y: 0 },
};

export function computeBuildingGeometry(
  b: Pick<BuildingRect, 'x' | 'y' | 'w' | 'h' | 'heightOffset'>,
  camX: number,
  camY: number,
  sun: SunLight,
  cfg: Depth25Config = DEFAULT_DEPTH_CONFIG
): BuildingGeometry {
  const height = buildingHeight(b, cfg);
  const s = perspectiveScale(height, cfg);

  const x0 = b.x;
  const y0 = b.y;
  const x1 = b.x + b.w;
  const y1 = b.y + b.h;

  const rx0 = camX + (x0 - camX) * s;
  const ry0 = camY + (y0 - camY) * s;
  const rx1 = camX + (x1 - camX) * s;
  const ry1 = camY + (y1 - camY) * s;

  const walls: WallQuad[] = [];
  const sunX = -sun.dx;
  const sunY = -sun.dy;

  const pushWall = (side: WallSide, visible: boolean, pts: number[], length: number): void => {
    if (!visible) return;
    const n = SIDE_NORMAL[side];
    const lambert = Math.max(0, n.x * sunX + n.y * sunY);
    const shade = 0.5 + 0.5 * lambert * (0.55 + 0.45 * sun.daylight) + 0.06 * (1 - sun.daylight);
    walls.push({ side, pts, length, shade });
  };

  // north wall: ground edge (x0,y0)→(x1,y0)
  pushWall('n', camY < y0, [x0, y0, x1, y0, rx1, ry0, rx0, ry0], b.w);
  // south wall: ground edge (x1,y1)→(x0,y1)
  pushWall('s', camY > y1, [x1, y1, x0, y1, rx0, ry1, rx1, ry1], b.w);
  // east wall: ground edge (x1,y0)→(x1,y1)
  pushWall('e', camX > x1, [x1, y0, x1, y1, rx1, ry1, rx1, ry0], b.h);
  // west wall: ground edge (x0,y1)→(x0,y0)
  pushWall('w', camX < x0, [x0, y1, x0, y0, rx0, ry0, rx0, ry1], b.h);

  // Shadow volume = footprint swept along the shadow vector
  const sl = height * sun.lenPerHeight;
  const sx = sun.dx * sl;
  const sy = sun.dy * sl;
  const shadow = convexHull([
    x0, y0, x1, y0, x1, y1, x0, y1,
    x0 + sx, y0 + sy, x1 + sx, y0 + sy, x1 + sx, y1 + sy, x0 + sx, y1 + sy,
  ]);

  return {
    height,
    scale: s,
    roof: { x: rx0, y: ry0, w: rx1 - rx0, h: ry1 - ry0 },
    walls,
    shadow,
  };
}

/** Bilinear point on a wall quad: u along the edge (0..1), v up the wall (0 ground … 1 roof). */
export function wallPoint(wall: WallQuad, u: number, v: number, out: Pt = { x: 0, y: 0 }): Pt {
  const p = wall.pts;
  const bx = p[0] + (p[2] - p[0]) * u;
  const by = p[1] + (p[3] - p[1]) * u;
  const tx = p[6] + (p[4] - p[6]) * u;
  const ty = p[7] + (p[5] - p[7]) * u;
  out.x = bx + (tx - bx) * v;
  out.y = by + (ty - by) * v;
  return out;
}

/** Sub-quad of a wall between (u0,v0) and (u1,v1) as 8 numbers. */
export function wallSubQuad(
  wall: WallQuad,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  out: number[] = new Array<number>(8)
): number[] {
  const a = wallPoint(wall, u0, v0);
  out[0] = a.x;
  out[1] = a.y;
  const b = wallPoint(wall, u1, v0);
  out[2] = b.x;
  out[3] = b.y;
  const c = wallPoint(wall, u1, v1);
  out[4] = c.x;
  out[5] = c.y;
  const d = wallPoint(wall, u0, v1);
  out[6] = d.x;
  out[7] = d.y;
  return out;
}

/* ------------------------------------------------------------------ */
/* Wall colours & windows                                              */
/* ------------------------------------------------------------------ */

const WALL_LIFT: Rgb = [96, 122, 148];

/** Base wall colour for a building (lifted out of the near-black palette so faces read as volume). */
export function wallBaseColor(b: Pick<BuildingRect, 'wallColor'>): Rgb {
  return mixRgb(parseRgb(b.wallColor), WALL_LIFT, 0.4);
}

export const WINDOW_GROUP_DARK = 0;
export const WINDOW_GROUP_WARM = 1;
export const WINDOW_GROUP_COOL = 2;

/**
 * Enumerates window quads on a wall belonging to one colour group.
 * Lit chance rises with darkness; lit windows alternate warm tungsten / cool fluorescent.
 */
export function forEachWindow(
  b: Pick<BuildingRect, 'id'>,
  wall: WallQuad,
  height: number,
  nightStrength: number,
  group: number,
  cb: (quad: number[]) => void,
  cfg: Depth25Config = DEFAULT_DEPTH_CONFIG
): void {
  const cols = Math.max(1, Math.min(22, Math.floor(wall.length / cfg.windowPitch)));
  const floors = Math.max(1, Math.min(7, Math.floor(height / cfg.floorPitch) - 1));
  const seed = hashString(`${b.id}:${wall.side}`);
  const litChance = 0.12 + 0.62 * Math.max(0, Math.min(1, nightStrength));
  const quad = new Array<number>(8);

  const winU = 0.46 / cols;
  const v0Base = 0.16;
  const vSpan = 0.74;

  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      const r = hash01(seed, c, f);
      const lit = r < litChance;
      const warm = hash01(seed, c + 97, f + 13) < 0.62;
      const g = lit ? (warm ? WINDOW_GROUP_WARM : WINDOW_GROUP_COOL) : WINDOW_GROUP_DARK;
      if (g !== group) continue;
      const uC = (c + 0.5) / cols;
      const vLo = v0Base + (f / floors) * vSpan + 0.02;
      const vHi = v0Base + ((f + 0.58) / floors) * vSpan;
      wallSubQuad(wall, uC - winU * 0.5, vLo, uC + winU * 0.5, vHi, quad);
      cb(quad);
    }
  }
}

/* ------------------------------------------------------------------ */
/* Entity (vehicle / character / prop) helpers                         */
/* ------------------------------------------------------------------ */

export interface Slice {
  dx: number;
  dy: number;
  /** 0..1 brightness (0 = darkest bottom layer, 1 = lit top layer) */
  tone: number;
}

/**
 * "Stacked sprite" slices that fake a solid body of `height` px using a flat sprite.
 * Slice 0 sits on the ground; the last slice is the roof. `lift` raises the whole stack (jumps).
 */
export function entitySlices(
  x: number,
  y: number,
  height: number,
  count: number,
  camX: number,
  camY: number,
  lift = 0,
  cfg: Depth25Config = DEFAULT_DEPTH_CONFIG
): Slice[] {
  const out: Slice[] = [];
  const n = Math.max(1, count);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 1 : i / (n - 1);
    const h = height * t + lift;
    const k = perspectiveScale(h, cfg) - 1;
    out.push({ dx: (x - camX) * k, dy: (y - camY) * k - lift * 0.55, tone: t });
  }
  return out;
}

/** Polygon approximating an oriented ellipse — used for contact / cast shadows. */
export function ellipsePoly(
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  angle: number,
  segments = 14,
  out: number[] = []
): number[] {
  out.length = 0;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const ex = Math.cos(a) * rx;
    const ey = Math.sin(a) * ry;
    out.push(cx + ex * ca - ey * sa, cy + ex * sa + ey * ca);
  }
  return out;
}

/** Shadow centre offset for an object of `height` under the current sun. */
export function shadowOffset(height: number, sun: SunLight, out: Pt = { x: 0, y: 0 }): Pt {
  const l = height * sun.lenPerHeight;
  out.x = sun.dx * l;
  out.y = sun.dy * l;
  return out;
}

/** True when a rect (with margin) overlaps the viewport. Roofs lean, so callers pass a generous margin. */
export function rectInView(
  x: number,
  y: number,
  w: number,
  h: number,
  viewLeft: number,
  viewTop: number,
  viewW: number,
  viewH: number,
  margin: number
): boolean {
  return !(
    x + w < viewLeft - margin ||
    x > viewLeft + viewW + margin ||
    y + h < viewTop - margin ||
    y > viewTop + viewH + margin
  );
}

/* ------------------------------------------------------------------ */
/* Per-kind body heights (world px)                                    */
/* ------------------------------------------------------------------ */

const VEHICLE_HEIGHTS: Record<string, number> = {
  rusty_sedan: 24,
  taxi: 24,
  police_cruiser: 25,
  sports_coupe: 18,
  auto_rickshaw: 28,
  scooter: 16,
  armoured_van: 36,
  gold_truck: 38,
  speedboat: 13,
};

export function vehicleBodyHeight(kind: string): number {
  return VEHICLE_HEIGHTS[kind] ?? 24;
}

export const CHARACTER_HEIGHT = 20;
