import type { WeatherKind } from '../systems/environment';
import type { QualityTierId } from '../render/qualityPresets';
import { getGroundHeight } from '../world/terrainHeight';
import {
  chennaiLatLonToMacroWorld,
  legacyToWorldX,
  legacyToWorldY,
  REAL_CHENNAI_POIS,
} from '../world/worldCoords';

const MACRO_MARINA = chennaiLatLonToMacroWorld(
  REAL_CHENNAI_POIS.marinaBeach.lat,
  REAL_CHENNAI_POIS.marinaBeach.lon
);
const MACRO_KAPALEESHWARAR = chennaiLatLonToMacroWorld(
  REAL_CHENNAI_POIS.kapaleeshwarar.lat,
  REAL_CHENNAI_POIS.kapaleeshwarar.lon
);
const MACRO_EGMORE = chennaiLatLonToMacroWorld(
  REAL_CHENNAI_POIS.egmoreStation.lat,
  REAL_CHENNAI_POIS.egmoreStation.lon
);
const MACRO_GUINDY = chennaiLatLonToMacroWorld(
  REAL_CHENNAI_POIS.guindy.lat,
  REAL_CHENNAI_POIS.guindy.lon
);
const MACRO_OMR = chennaiLatLonToMacroWorld(
  REAL_CHENNAI_POIS.omrCorridor.lat,
  REAL_CHENNAI_POIS.omrCorridor.lon
);
const MACRO_GEORGE_TOWN = chennaiLatLonToMacroWorld(
  REAL_CHENNAI_POIS.georgeTown.lat,
  REAL_CHENNAI_POIS.georgeTown.lon
);

/**
 * benchmarkHarness.ts — Stage 0 Deterministic Benchmark Harness (?bench=1)
 *
 * Pure, deterministic, zero-GC benchmark specification, fixed camera path sampler,
 * pre-allocated frame/sim timing ring buffer, percentile math, regression checker,
 * and JSON report serializer.
 *
 * Zero Math.random() calls. Safe for both browser WebGL2 (?bench=1) and headless Node/Vitest.
 */

export type BenchmarkCameraPathId = 'foot' | 'car' | 'flyover';

export const CHENNAI_PERF_BUDGETS = {
  maxDrawCallsHigh: 800,
  maxTriangles: 2_500_000,
  maxVramMb: 1_536,
} as const;

export type BenchmarkScenarioId =
  | 'foot'
  | 'car'
  | 'flyover'
  | 'full_city_overview'
  | 'george_town_dense'
  | 'npc_50'
  | 'npc_100'
  | 'npc_200'
  | 'veh_20'
  | 'veh_40'
  | 'veh_80';

export interface BenchmarkCameraPose {
  eyeX: number;
  eyeY: number;
  eyeZ: number;
  targetX: number;
  targetY: number;
  targetZ: number;
  fov: number;
}

export interface BenchmarkScenarioSpec {
  readonly id: BenchmarkScenarioId;
  readonly label: string;
  readonly cameraPath: BenchmarkCameraPathId;
  readonly targetNpcs: number;
  readonly targetVehicles: number;
  readonly focusX: number;
  readonly focusY: number;
  readonly clockHours: number;
  readonly weather: WeatherKind;
  readonly mode?: 'core' | 'macro';
}

export type ScreenshotSpotId =
  | 'street_night'
  | 'street_noon'
  | 'beach'
  | 'alley'
  | 'car_chase'
  | 'marina_beach_real'
  | 'kapaleeshwarar'
  | 'egmore'
  | 'guindy'
  | 'OMR_corridor'
  | 'zone0_tnagar'
  | 'zone1_georgetown'
  | 'zone2_marina'
  | 'zone3_egmore_central'
  | 'zone4_annanagar'
  | 'zone5_saidapet_slum'
  | 'zone6_omr_perungudi'
  | 'zone7_orr';

export interface ScreenshotSpotSpec {
  readonly id: ScreenshotSpotId;
  readonly label: string;
  readonly pose: BenchmarkCameraPose;
  readonly focusX: number;
  readonly focusY: number;
  readonly clockHours: number;
  readonly weather: WeatherKind;
  readonly wantedLevel: number;
  readonly targetNpcs: number;
  readonly targetVehicles: number;
  readonly mode?: 'core' | 'macro';
}

export interface ScreenshotCaptureEntry {
  tier: QualityTierId;
  spotId: ScreenshotSpotId;
  label: string;
  filename: string;
  dataUrl: string | null;
  avgFrameMs: number;
  p95FrameMs: number;
  drawCalls: number;
  triangles: number;
  estVramMb: number;
  exposureInfo: string;
}

export interface BenchmarkUrlConfig {
  enabled: boolean;
  shotMode: boolean;
  tiers: QualityTierId[];
  scenarios: BenchmarkScenarioId[];
  warmupFrames: number;
  measureFrames: number;
  seed: number;
  autoRun: boolean;
}

export interface BenchmarkTimingSummary {
  avgFrameMs: number;
  p95FrameMs: number;
  fps: number;
  avgCpuSimMs: number;
  p95CpuSimMs: number;
  sampleCount: number;
}

export interface BenchmarkRowResult {
  tier: QualityTierId;
  scenario: BenchmarkScenarioId;
  cameraPath: BenchmarkCameraPathId;
  npcs: number;
  vehicles: number;
  avgFrameMs: number;
  p95FrameMs: number;
  fps: number;
  avgCpuSimMs: number;
  p95CpuSimMs: number;
  drawCalls: number;
  triangles: number;
  textures: number;
  geometries: number;
  jsHeapMb: number | null;
  estVramMb: number;
  isSoftwareGl: boolean;
}

export interface BenchmarkReport {
  schemaVersion: 1;
  app: 'Marina Nights';
  stage: string;
  generatedAtIso: string;
  seed: number;
  viewport: { width: number; height: number; dpr: number };
  isSoftwareGl: boolean;
  userAgent: string;
  rows: BenchmarkRowResult[];
}

interface CameraWaypoint {
  readonly eyeX: number;
  readonly eyeY: number;
  readonly eyeZ: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly targetZ: number;
  readonly fov: number;
}

function mkBenchWp(
  lx: number,
  eyeAbove: number,
  lz: number,
  tx: number,
  targetAbove: number,
  tz: number,
  fov: number
): CameraWaypoint {
  const eyeX = legacyToWorldX(lx);
  const eyeZ = legacyToWorldY(lz);
  const targetX = legacyToWorldX(tx);
  const targetZ = legacyToWorldY(tz);
  return {
    eyeX,
    eyeY: Math.max(0, getGroundHeight(eyeX, eyeZ)) + eyeAbove,
    eyeZ,
    targetX,
    targetY: Math.max(0, getGroundHeight(targetX, targetZ)) + targetAbove,
    targetZ,
    fov,
  };
}

/**
 * Three deterministic camera paths traversing real 1987 Madras landmarks & avenues:
 *  - foot:    Street-level walk down Film Street neon strip (Regal Cinema -> Neon Lotus)
 *  - car:     Fast coastal drive along Harbour Row -> Anna Salai -> Marina Promenade
 *  - flyover: High-altitude citywide sweep (Marina Beach Promenade -> Bay -> Anna Flyover -> Old Town)
 */
const BENCH_CAMERA_PATHS: Record<BenchmarkCameraPathId, readonly CameraWaypoint[]> = {
  foot: [
    mkBenchWp(2520, 24, 1080, 2740, 22, 1090, 60),
    mkBenchWp(2880, 25, 1110, 3120, 26, 1165, 60),
    mkBenchWp(3180, 24, 1260, 3320, 24, 1480, 62),
    mkBenchWp(3260, 26, 1580, 3040, 22, 1740, 60),
  ],
  car: [
    mkBenchWp(780, 36, 1860, 1120, 20, 1860, 68),
    mkBenchWp(1620, 38, 1860, 2050, 22, 1860, 70),
    mkBenchWp(2560, 38, 1875, 2980, 24, 2060, 70),
    mkBenchWp(3380, 42, 2320, 3640, 22, 2640, 68),
  ],
  flyover: [
    mkBenchWp(4380, 185, 3320, 2920, 35, 2040, 56),
    mkBenchWp(3560, 165, 2740, 2380, 40, 1660, 58),
    mkBenchWp(2480, 195, 2120, 1680, 32, 1280, 58),
    mkBenchWp(1420, 175, 1540, 2680, 38, 1760, 56),
  ],
};

const FOCUS_FILM_X = legacyToWorldX(2960);
const FOCUS_FILM_Y = legacyToWorldY(1260);
const FOCUS_DRIVE_X = legacyToWorldX(2180);
const FOCUS_DRIVE_Y = legacyToWorldY(1920);
const FOCUS_CITY_X = legacyToWorldX(2680);
const FOCUS_CITY_Y = legacyToWorldY(1860);

export const BENCHMARK_SCENARIOS: readonly BenchmarkScenarioSpec[] = [
  {
    id: 'foot',
    label: 'Path: Foot (Film Street)',
    cameraPath: 'foot',
    targetNpcs: 26,
    targetVehicles: 18,
    focusX: FOCUS_FILM_X,
    focusY: FOCUS_FILM_Y,
    clockHours: 21.5,
    weather: 'drizzle',
  },
  {
    id: 'car',
    label: 'Path: Car (Marina Drive)',
    cameraPath: 'car',
    targetNpcs: 26,
    targetVehicles: 18,
    focusX: FOCUS_DRIVE_X,
    focusY: FOCUS_DRIVE_Y,
    clockHours: 22.0,
    weather: 'heavy_monsoon',
  },
  {
    id: 'flyover',
    label: 'Path: Flyover (City Sweep)',
    cameraPath: 'flyover',
    targetNpcs: 26,
    targetVehicles: 18,
    focusX: FOCUS_CITY_X,
    focusY: FOCUS_CITY_Y,
    clockHours: 17.6,
    weather: 'clear',
  },
  {
    id: 'npc_50',
    label: 'Stress: 50 NPCs',
    cameraPath: 'foot',
    targetNpcs: 50,
    targetVehicles: 12,
    focusX: FOCUS_FILM_X,
    focusY: FOCUS_FILM_Y,
    clockHours: 21.5,
    weather: 'drizzle',
  },
  {
    id: 'npc_100',
    label: 'Stress: 100 NPCs',
    cameraPath: 'foot',
    targetNpcs: 100,
    targetVehicles: 12,
    focusX: FOCUS_FILM_X,
    focusY: FOCUS_FILM_Y,
    clockHours: 21.5,
    weather: 'drizzle',
  },
  {
    id: 'npc_200',
    label: 'Stress: 200 NPCs',
    cameraPath: 'foot',
    targetNpcs: 200,
    targetVehicles: 12,
    focusX: FOCUS_FILM_X,
    focusY: FOCUS_FILM_Y,
    clockHours: 21.5,
    weather: 'drizzle',
  },
  {
    id: 'veh_20',
    label: 'Stress: 20 Vehicles',
    cameraPath: 'car',
    targetNpcs: 20,
    targetVehicles: 20,
    focusX: FOCUS_DRIVE_X,
    focusY: FOCUS_DRIVE_Y,
    clockHours: 22.0,
    weather: 'drizzle',
  },
  {
    id: 'veh_40',
    label: 'Stress: 40 Vehicles',
    cameraPath: 'car',
    targetNpcs: 20,
    targetVehicles: 40,
    focusX: FOCUS_DRIVE_X,
    focusY: FOCUS_DRIVE_Y,
    clockHours: 22.0,
    weather: 'drizzle',
  },
  {
    id: 'veh_80',
    label: 'Stress: 80 Vehicles',
    cameraPath: 'car',
    targetNpcs: 20,
    targetVehicles: 80,
    focusX: FOCUS_DRIVE_X,
    focusY: FOCUS_DRIVE_Y,
    clockHours: 22.0,
    weather: 'drizzle',
  },
  {
    id: 'full_city_overview',
    label: 'Full Chennai City Overview',
    cameraPath: 'flyover',
    targetNpcs: 500,
    targetVehicles: 60,
    focusX: 0,
    focusY: 0,
    clockHours: 16.5,
    weather: 'clear',
    mode: 'macro',
  },
  {
    id: 'george_town_dense',
    label: 'George Town Dense Street (1000 Peds)',
    cameraPath: 'foot',
    targetNpcs: 1000,
    targetVehicles: 40,
    focusX: MACRO_GEORGE_TOWN.x,
    focusY: MACRO_GEORGE_TOWN.z,
    clockHours: 19.5,
    weather: 'drizzle',
    mode: 'macro',
  },
];

export function getBenchmarkScenario(id: BenchmarkScenarioId): BenchmarkScenarioSpec {
  for (let i = 0; i < BENCHMARK_SCENARIOS.length; i++) {
    if (BENCHMARK_SCENARIOS[i].id === id) return BENCHMARK_SCENARIOS[i];
  }
  return BENCHMARK_SCENARIOS[0];
}

/**
 * Five fixed Stage 1 visual QA screenshot spots (?bench=1&shot=1):
 *   1. street_night — Film Street neon boulevard at 22:00 drizzle with active police siren
 *   2. street_noon  — Harbour Row arterial avenue at 12:30 clear tropical noon
 *   3. beach        — Marina Beach promenade & Bay of Bengal at 17:30 golden hour
 *   4. alley        — Old Town narrow bazaar lane at 21:15 drizzle (GTAO + parallax check)
 *   5. car_chase    — Marina Drive coastal chase at 22:30 heavy monsoon with sirens + wet SSR
 */
export const SCREENSHOT_SPOTS: readonly ScreenshotSpotSpec[] = [
  {
    id: 'street_night',
    label: 'Street at Night (Siren + Wet Road)',
    // Clear centerline of Film Street Boulevard (leg_y=1440), east of elevated Marina MRTS viaduct (leg_x=2720)
    pose: mkBenchWp(2920, 26, 1440, 3360, 24, 1440, 60),
    focusX: legacyToWorldX(3120),
    focusY: legacyToWorldY(1440),
    clockHours: 22.0,
    weather: 'drizzle',
    wantedLevel: 2,
    targetNpcs: 24,
    targetVehicles: 16,
  },
  {
    id: 'street_noon',
    label: 'Street at Noon (Daylight Exposure)',
    // Clear centerline of Central Port Causeway (leg_y=2006) — previously inside blk_1_2_c!
    pose: mkBenchWp(1120, 26, 2006, 1640, 22, 2006, 62),
    focusX: legacyToWorldX(1380),
    focusY: legacyToWorldY(2006),
    clockHours: 12.5,
    weather: 'clear',
    wantedLevel: 0,
    targetNpcs: 28,
    targetVehicles: 18,
  },
  {
    id: 'beach',
    label: 'Marina Beach (Golden Hour)',
    // Marina Promenade looking south directly out over the Bay of Bengal (seaStartY=3420) — previously inside commissioner_villa_b!
    pose: mkBenchWp(3620, 32, 3340, 3760, 14, 3760, 64),
    focusX: legacyToWorldX(3680),
    focusY: legacyToWorldY(3360),
    clockHours: 17.5,
    weather: 'clear',
    wantedLevel: 0,
    targetNpcs: 22,
    targetVehicles: 10,
  },
  {
    id: 'alley',
    label: 'Old Town Alley (GTAO + Lamps)',
    // Clear Spice Alley Avenue corridor centerline (leg_y=880)
    pose: mkBenchWp(1180, 24, 880, 1600, 20, 880, 58),
    focusX: legacyToWorldX(1380),
    focusY: legacyToWorldY(880),
    clockHours: 21.25,
    weather: 'drizzle',
    wantedLevel: 0,
    targetNpcs: 20,
    targetVehicles: 8,
  },
  {
    id: 'car_chase',
    label: 'Car Chase (Monsoon + Sirens)',
    // Wide Sea-Front Drive coastal lane centerline (leg_y=3080) — previously facing blk_3_2_c wall!
    pose: mkBenchWp(1960, 32, 3080, 2560, 20, 3080, 66),
    focusX: legacyToWorldX(2260),
    focusY: legacyToWorldY(3080),
    clockHours: 22.5,
    weather: 'heavy_monsoon',
    wantedLevel: 3,
    targetNpcs: 18,
    targetVehicles: 22,
  },
  {
    id: 'marina_beach_real',
    label: 'Marina Beach (13.0500°N, 80.2824°E)',
    pose: {
      eyeX: MACRO_MARINA.x + 950,
      eyeY: 420,
      eyeZ: MACRO_MARINA.z + 1150,
      targetX: MACRO_MARINA.x,
      targetY: 16,
      targetZ: MACRO_MARINA.z,
      fov: 62,
    },
    focusX: MACRO_MARINA.x,
    focusY: MACRO_MARINA.z,
    clockHours: 17.5,
    weather: 'clear',
    wantedLevel: 0,
    targetNpcs: 40,
    targetVehicles: 12,
    mode: 'macro',
  },
  {
    id: 'kapaleeshwarar',
    label: 'Kapaleeshwarar Temple (13.0338°N, 80.2699°E)',
    pose: {
      eyeX: MACRO_KAPALEESHWARAR.x - 680,
      eyeY: 360,
      eyeZ: MACRO_KAPALEESHWARAR.z + 820,
      targetX: MACRO_KAPALEESHWARAR.x,
      targetY: 20,
      targetZ: MACRO_KAPALEESHWARAR.z,
      fov: 58,
    },
    focusX: MACRO_KAPALEESHWARAR.x,
    focusY: MACRO_KAPALEESHWARAR.z,
    clockHours: 17.2,
    weather: 'clear',
    wantedLevel: 0,
    targetNpcs: 60,
    targetVehicles: 14,
    mode: 'macro',
  },
  {
    id: 'egmore',
    label: 'Chennai Egmore Station (13.0794°N, 80.2567°E)',
    pose: {
      eyeX: MACRO_EGMORE.x - 950,
      eyeY: 480,
      eyeZ: MACRO_EGMORE.z + 1050,
      targetX: MACRO_EGMORE.x,
      targetY: 18,
      targetZ: MACRO_EGMORE.z,
      fov: 60,
    },
    focusX: MACRO_EGMORE.x,
    focusY: MACRO_EGMORE.z,
    clockHours: 19.0,
    weather: 'drizzle',
    wantedLevel: 0,
    targetNpcs: 80,
    targetVehicles: 20,
    mode: 'macro',
  },
  {
    id: 'guindy',
    label: 'Guindy Industrial Hub (13.0067°N, 80.2206°E)',
    pose: {
      eyeX: MACRO_GUINDY.x - 1100,
      eyeY: 540,
      eyeZ: MACRO_GUINDY.z + 1200,
      targetX: MACRO_GUINDY.x,
      targetY: 18,
      targetZ: MACRO_GUINDY.z,
      fov: 62,
    },
    focusX: MACRO_GUINDY.x,
    focusY: MACRO_GUINDY.z,
    clockHours: 14.0,
    weather: 'clear',
    wantedLevel: 0,
    targetNpcs: 50,
    targetVehicles: 28,
    mode: 'macro',
  },
  {
    id: 'OMR_corridor',
    label: 'OMR IT Corridor (12.9500°N, 80.2420°E)',
    pose: {
      eyeX: MACRO_OMR.x + 1250,
      eyeY: 680,
      eyeZ: MACRO_OMR.z + 1450,
      targetX: MACRO_OMR.x,
      targetY: 18,
      targetZ: MACRO_OMR.z,
      fov: 64,
    },
    focusX: MACRO_OMR.x,
    focusY: MACRO_OMR.z,
    clockHours: 18.2,
    weather: 'clear',
    wantedLevel: 0,
    targetNpcs: 45,
    targetVehicles: 36,
    mode: 'macro',
  },
  ...([
    ['zone0_tnagar', 'Z0 · T. Nagar / Usman Road', 13.0418, 80.2341, 16.5],
    ['zone1_georgetown', 'Z1 · George Town Bazaar', 13.0955, 80.2835, 17.0],
    ['zone2_marina', 'Z2 · Marina Beach & Mylapore', 13.0500, 80.2824, 17.5],
    ['zone3_egmore_central', 'Z3 · Egmore & Central Hub', 13.0780, 80.2616, 18.5],
    ['zone4_annanagar', 'Z4 · Anna Nagar Residential', 13.0850, 80.2101, 16.0],
    ['zone5_saidapet_slum', 'Z5 · Saidapet Godhamedhu & Guindy', 13.0212, 80.2235, 15.0],
    ['zone6_omr_perungudi', 'Z6 · OMR Perungudi IT Corridor', 12.9615, 80.2435, 18.0],
    ['zone7_orr', 'Z7 · Chennai Outer Ring Road', 13.0470, 80.0750, 14.0],
  ] as const).map(([id, label, lat, lon, clockHours]): ScreenshotSpotSpec => {
    const pt = chennaiLatLonToMacroWorld(lat, lon);
    return {
      id,
      label,
      pose: {
        eyeX: pt.x + 260,
        eyeY: 160,
        eyeZ: pt.z + 320,
        targetX: pt.x,
        targetY: 12,
        targetZ: pt.z,
        fov: 60,
      },
      focusX: pt.x,
      focusY: pt.z,
      clockHours,
      weather: 'clear',
      wantedLevel: 0,
      targetNpcs: 40,
      targetVehicles: 20,
      mode: 'macro',
    };
  }),
];

export function formatScreenshotFilename(tier: QualityTierId, spotId: ScreenshotSpotId): string {
  return `marina-shot-${tier}-${spotId}.png`;
}

export function createBenchmarkCameraPoseScratch(): BenchmarkCameraPose {
  const first = BENCH_CAMERA_PATHS.foot[0];
  return {
    eyeX: first.eyeX,
    eyeY: first.eyeY,
    eyeZ: first.eyeZ,
    targetX: first.targetX,
    targetY: first.targetY,
    targetZ: first.targetZ,
    fov: first.fov,
  };
}

/**
 * Samples a fixed deterministic camera path at normalized progress [0..1] into `out` (zero GC).
 */
export function sampleBenchmarkCameraPose(
  pathId: BenchmarkCameraPathId,
  progress01: number,
  out: BenchmarkCameraPose
): BenchmarkCameraPose {
  const pts = BENCH_CAMERA_PATHS[pathId];
  const clamped = progress01 <= 0 ? 0 : progress01 >= 1 ? 1 : progress01;
  const segCount = pts.length - 1;
  const scaled = clamped * segCount;
  const segIdx = Math.min(segCount - 1, Math.floor(scaled));
  const localT = scaled - segIdx;
  // Smoothstep easing across each segment for continuous camera velocity
  const s = localT * localT * (3 - 2 * localT);
  const a = pts[segIdx];
  const b = pts[segIdx + 1];

  out.eyeX = a.eyeX + (b.eyeX - a.eyeX) * s;
  out.eyeY = a.eyeY + (b.eyeY - a.eyeY) * s;
  out.eyeZ = a.eyeZ + (b.eyeZ - a.eyeZ) * s;
  out.targetX = a.targetX + (b.targetX - a.targetX) * s;
  out.targetY = a.targetY + (b.targetY - a.targetY) * s;
  out.targetZ = a.targetZ + (b.targetZ - a.targetZ) * s;
  out.fov = a.fov + (b.fov - a.fov) * s;
  return out;
}

const VALID_TIERS: readonly QualityTierId[] = ['low', 'medium', 'high', 'ultra'];
const VALID_SCENARIO_IDS = new Set<string>(BENCHMARK_SCENARIOS.map((s) => s.id));

/**
 * Parses URL search parameters for deterministic benchmark mode (?bench=1).
 * Examples:
 *   ?bench=1
 *   ?bench=1&tier=high&frames=120&seed=1987
 *   ?bench=1&tier=low,medium,high&scenarios=foot,car,flyover,npc_200,veh_80
 */
export function parseBenchmarkConfig(search: string): BenchmarkUrlConfig {
  const params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
  const rawBench = params.get('bench');
  const enabled = rawBench === '1' || rawBench === 'true';

  const tierParam = (params.get('tiers') ?? params.get('tier') ?? 'low,medium,high')
    .toLowerCase()
    .trim();
  let tiers: QualityTierId[];
  if (tierParam === 'all') {
    tiers = ['low', 'medium', 'high', 'ultra'];
  } else {
    const parsed = tierParam
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is QualityTierId => (VALID_TIERS as readonly string[]).includes(s));
    tiers = parsed.length > 0 ? parsed : ['low', 'medium', 'high'];
  }

  const scenParam = (params.get('scenarios') ?? 'all').toLowerCase().trim();
  let scenarios: BenchmarkScenarioId[];
  if (scenParam === 'paths') {
    scenarios = ['foot', 'car', 'flyover'];
  } else if (scenParam === 'stress') {
    scenarios = ['npc_50', 'npc_100', 'npc_200', 'veh_20', 'veh_40', 'veh_80'];
  } else if (scenParam === 'all') {
    scenarios = BENCHMARK_SCENARIOS.map((s) => s.id);
  } else {
    const parsed = scenParam
      .split(',')
      .map((s) => s.trim())
      .filter((s): s is BenchmarkScenarioId => VALID_SCENARIO_IDS.has(s));
    scenarios = parsed.length > 0 ? parsed : BENCHMARK_SCENARIOS.map((s) => s.id);
  }

  const parseClampedInt = (raw: string | null, fallback: number, min: number, max: number) => {
    if (!raw) return fallback;
    const n = Number.parseInt(raw, 10);
    if (!Number.isFinite(n)) return fallback;
    return Math.max(min, Math.min(max, n));
  };

  const rawShot = params.get('shot');
  const shotMode = rawShot === '1' || rawShot === 'true';

  return {
    enabled,
    shotMode,
    tiers,
    scenarios,
    warmupFrames: parseClampedInt(params.get('warmup'), 15, 0, 120),
    measureFrames: parseClampedInt(params.get('frames'), 75, 10, 600),
    seed: parseClampedInt(params.get('seed'), 1987, 1, 999999),
    autoRun: params.get('autorun') !== '0',
  };
}

/**
 * Computes exact percentile `p` in [0..100] from an ascending sorted numeric array/TypedArray.
 */
export function computePercentile(
  sortedAsc: ArrayLike<number>,
  count: number,
  percentile: number
): number {
  if (count <= 0) return 0;
  if (count === 1) return sortedAsc[0];
  const p = Math.max(0, Math.min(100, percentile)) / 100;
  const idx = p * (count - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(count - 1, Math.ceil(idx));
  const frac = idx - lo;
  return sortedAsc[lo] + (sortedAsc[hi] - sortedAsc[lo]) * frac;
}

/**
 * Summarizes raw frameMs and cpuSimMs sample buffers with zero allocations when `scratchSort` is provided.
 */
export function summarizeBenchmarkSamples(
  frameMsSamples: ArrayLike<number>,
  cpuSimMsSamples: ArrayLike<number>,
  count: number,
  scratchSort?: Float64Array
): BenchmarkTimingSummary {
  const n = Math.max(0, Math.min(count, frameMsSamples.length, cpuSimMsSamples.length));
  if (n === 0) {
    return { avgFrameMs: 0, p95FrameMs: 0, fps: 0, avgCpuSimMs: 0, p95CpuSimMs: 0, sampleCount: 0 };
  }

  const buf = scratchSort && scratchSort.length >= n ? scratchSort : new Float64Array(n);

  let frameSum = 0;
  for (let i = 0; i < n; i++) {
    const v = frameMsSamples[i];
    frameSum += v;
    buf[i] = v;
  }
  buf.subarray(0, n).sort();
  const avgFrameMs = frameSum / n;
  const p95FrameMs = computePercentile(buf, n, 95);

  let simSum = 0;
  for (let i = 0; i < n; i++) {
    const v = cpuSimMsSamples[i];
    simSum += v;
    buf[i] = v;
  }
  buf.subarray(0, n).sort();
  const avgCpuSimMs = simSum / n;
  const p95CpuSimMs = computePercentile(buf, n, 95);

  const round2 = (x: number) => Math.round(x * 100) / 100;
  return {
    avgFrameMs: round2(avgFrameMs),
    p95FrameMs: round2(p95FrameMs),
    fps: avgFrameMs > 0.001 ? Math.round((1000 / avgFrameMs) * 10) / 10 : 0,
    avgCpuSimMs: round2(avgCpuSimMs),
    p95CpuSimMs: round2(p95CpuSimMs),
    sampleCount: n,
  };
}

/**
 * Pre-allocated timing collector for hot benchmark loops (zero per-frame heap allocations).
 */
export class BenchmarkSampleBuffer {
  public readonly frameMs: Float64Array;
  public readonly cpuSimMs: Float64Array;
  private readonly sortScratch: Float64Array;
  public count = 0;

  constructor(capacity: number) {
    const cap = Math.max(1, Math.floor(capacity));
    this.frameMs = new Float64Array(cap);
    this.cpuSimMs = new Float64Array(cap);
    this.sortScratch = new Float64Array(cap);
  }

  public reset(): void {
    this.count = 0;
  }

  public push(frameMs: number, cpuSimMs: number): void {
    if (this.count >= this.frameMs.length) return;
    this.frameMs[this.count] = Number.isFinite(frameMs) ? Math.max(0, frameMs) : 0;
    this.cpuSimMs[this.count] = Number.isFinite(cpuSimMs) ? Math.max(0, cpuSimMs) : 0;
    this.count++;
  }

  public summarize(): BenchmarkTimingSummary {
    return summarizeBenchmarkSamples(this.frameMs, this.cpuSimMs, this.count, this.sortScratch);
  }
}

/**
 * Reads Chromium's JS heap usage in MB when exposed, or returns null on browsers without it.
 */
export function readJsHeapMb(): number | null {
  const perf = typeof performance !== 'undefined' ? (performance as Performance & { memory?: { usedJSHeapSize?: number } }) : null;
  const bytes = perf?.memory?.usedJSHeapSize;
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes <= 0) return null;
  return Math.round((bytes / (1024 * 1024)) * 10) / 10;
}

/**
 * Computes percentage change from `beforeMs` to `afterMs` (positive = slower/regression).
 */
export function computeRegressionPct(beforeMs: number, afterMs: number): number {
  if (!Number.isFinite(beforeMs) || beforeMs <= 1e-6) return 0;
  return Math.round(((afterMs - beforeMs) / beforeMs) * 1000) / 10;
}

export function isRegressionOverThreshold(
  beforeMs: number,
  afterMs: number,
  thresholdPct = 10
): boolean {
  return computeRegressionPct(beforeMs, afterMs) > thresholdPct;
}

export function serializeBenchmarkReport(report: BenchmarkReport): string {
  return JSON.stringify(report, null, 2);
}
