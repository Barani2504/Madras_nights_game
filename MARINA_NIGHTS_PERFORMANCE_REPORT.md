# Marina Nights — Performance Report & Complete Source Code Archive

**Project:** Marina Nights (Neon Monsoon 1987 — Top-Down 2D Open-World Crime Game)  
**Stack:** React 19, TypeScript, Vite 8, Tailwind CSS v4, PixiJS v8 (WebGL) + Canvas 2D Fallback, Web Audio API, Vitest 5  
**Completion Scope:** All 6 Ship-Ready Phases (Architecture, Graphics, Living World, Gameplay Depth, Audio & Story, Ship-Ready)  
**Codebase Size:** 62 project files (56 in `src/` + 6 root configs) · **25,502 lines** · **791.0 KB** raw source  

---

## 1. Executive Performance Summary

Marina Nights targets a locked **60 FPS (16.67 ms/frame)** simulation and rendering budget across a **5600 × 4160 px** open coastal city (4 districts, 67 buildings, 16 arterial roads, 40 landmarks, 194 traffic lane edges, 50 film reels, 25 stunt ramps, 25 main missions, and 9 side activities).

All core subsystems were empirically benchmarked on the live codebase alongside a full production build (`vite build`), strict TypeScript typecheck (`tsc --noEmit`), and the automated 9-suite Vitest test harness (**53/53 passing tests**).

| Quality Gate | Result | Measured Metric |
| :--- | :--- | :--- |
| **Production Build (`npm run build`)** | PASS | **1.39 s** (2,446 modules transformed) |
| **TypeScript Lint (`tsc --noEmit`)** | PASS | **0 errors**, 0 warnings |
| **Unit Test Suite (`vitest run`)** | PASS | **53 / 53 tests** across 9 files (**2.54 s** wall time, ~265 ms worker execution) |
| **Determinism Audit** | PASS | **0 `Math.random()` calls** in `src/game/` (100% seeded RNG) |
| **Originality Audit** | PASS | **0 legacy placeholder names**, 100% original code & procedural pixel-art atlas |

---

## 2. Measured Runtime Subsystem Benchmarks

Executed directly against the production TypeScript modules via `tsx` and `node:perf_hooks`:

| Subsystem Benchmark | Workload | Measured Time | Throughput / Per-Op Cost | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **SpatialHashGrid Collision** (`BUILDING_GRID`) | 50,000 circle queries vs 67 buildings | **38.94 ms** | **0.78 µs / query** (~1.28M/s) | **7.31× faster** than linear scan (284.81 ms) |
| **Linear Building Scan** (baseline) | 50,000 circle queries vs 67 buildings | **284.81 ms** | **5.70 µs / query** (~175K/s) | Replaced in Phase 1 by 256px spatial hash grid |
| **NavGrid Boot Build** | Full 5600 × 4160 sidewalk graph | **52.20 ms** | One-time startup | Runs once during boot before gameplay |
| **A* Cross-District Pathfinding** | 50 queries (Gears Garage → Regal Cinema, 33 nodes) | **0.511 ms avg** | **~1,957 paths/sec** | Staggered across frames in `AiSystem` |
| **TrafficGraph Boot Build** | 16 roads → 194 directed lane edges | **2.64 ms** | One-time startup | Supports intersection signals & turn selection |
| **TrafficGraph Edge Routing** | 100,000 `chooseNextEdge` queries | **19.14 ms** | **0.19 µs / query** | O(1) adjacency lookup per intersection |
| **Map JSON Load & Validation** | `marinaMap.json` (2,765 lines) | **0.275 ms avg** | Sub-millisecond | Strict schema validation + spatial grid indexing |
| **Save v0→v3 Migration + Stats** | 10,000 legacy migrations + completion % | **31.72 ms** | **3.17 µs / save** | Zero-drop recovery & v3 multi-slot envelopes |
| **Deterministic `SeededRng`** | 1,000,000 samples | **21.08 ms** | **47.4M calls/sec** | Mulberry32 PRNG for reproducible sim & audio |
| **Spatial Audio Mix Math** | 100,000 stereo pan + roll-off ops | **11.55 ms** | **0.12 µs / SFX** | StereoPannerNode + inverse-curve attenuation |

---

## 3. Frame Budget Analysis (60 FPS Target = 16.67 ms/frame)

| Pipeline Stage | Architectural Strategy | Estimated Budget |
| :--- | :--- | :--- |
| **Fixed-Timestep Simulation (`1/60s`)** | Accumulator loop capped at `MAX_FRAME_DT = 0.05s` & `MAX_SUBSTEPS = 5` to prevent spiral-of-death | **1.2 – 2.8 ms** |
| **Physics & Spatial Collision** | 256px `SpatialHashGrid` O(1) cell lookup for vehicles, bullets, pedestrians, and boat water bounds | **0.2 – 0.5 ms** |
| **AI & Staggered Pathfinding** | Pedestrians, gang enemies, police, and bosses stagger A* replanning across frames with distance culling | **0.4 – 1.1 ms** |
| **Object Pooling & Spawner Ring** | `ObjectPool<T>` reuses vehicles, NPCs, bullets, particles, and Pixi sprites; spawns only in camera ring | **0.2 – 0.4 ms** |
| **PixiJS v8 WebGL Renderer** | Single-atlas GPU sprite batching, pooled dynamic lights, additive neon bloom, GLSL CRT filter, viewport culling | **2.0 – 4.5 ms** |
| **Canvas 2D Fallback Renderer** | Pre-cached `CanvasPattern` tiles, frustum culling, deterministic shake, offscreen procedural atlas | **4.5 – 8.5 ms** |
| **React HUD & UI Sync** | Throttled HUD snapshot emission (`0.08s` = 12.5 Hz) decoupled from 60 Hz simulation & canvas | **0.3 – 0.8 ms** |
| **Total Estimated Frame Time (WebGL)** | Leaves **>6.5 ms headroom** on mid-range desktop/laptop GPUs | **~4.3 – 10.1 ms** |

---

## 4. Production Bundle & Asset Breakdown

Measured from `npm run build` (`vite v8.4.2`):

| Artifact | Raw Size | Gzipped Size | Role |
| :--- | ---: | ---: | :--- |
| `dist/index.html` | 1.35 kB | 0.66 kB | Entry HTML & metadata |
| `dist/assets/index-*.css` | 37.12 kB | 7.58 kB | Tailwind CSS v4 + pixel/mono typography |
| `dist/assets/index-*.js` | 1,159.49 kB | 337.08 kB | Core game engine, 25 missions, map JSON, React 19, PixiJS core |
| `dist/assets/WebGLRenderer-*.js` | 75.91 kB | 20.77 kB | PixiJS WebGL backend chunk |
| `dist/assets/WebGPURenderer-*.js` | 60.60 kB | 17.31 kB | PixiJS WebGPU lazy chunk |
| `dist/assets/RenderTargetSystem-*.js` | 53.75 kB | 14.79 kB | PixiJS render target subsystem |
| `dist/assets/browserAll-*.js` | 43.51 kB | 11.28 kB | PixiJS browser extensions |
| `dist/assets/CanvasRenderer-*.js` | 17.46 kB | 5.72 kB | PixiJS canvas module |
| `dist/assets/init-*.js` | 14.67 kB | 4.58 kB | PixiJS bootstrap |
| `dist/assets/getTexelRangeRects-*.js` | 10.24 kB | 2.71 kB | PixiJS texture helper |
| `dist/assets/webworkerAll-*.js` | 0.05 kB | 0.06 kB | Worker shim |
| **Total Production Output** | **~1,474 kB** | **~422.5 kB** | **Zero external image/audio network bloat** |

### Procedural Asset Pipeline Advantage
- **Zero External Art Payload:** At boot, `proceduralAtlas.ts` synthesizes the entire 32-color locked "Neon Monsoon 1987" pixel-art texture atlas (32×32 ground/road/water tiles, 16-angle pre-rotated sprites for all 9 vehicles including speedboat, 4-direction animated characters with walk/idle/shoot/melee/hurt/death frames and palette-swapped NPC variants, rooftops, props, and glow masks) directly into a single GPU-friendly atlas.
- **Drop-In Art Replacement:** `atlasLoader.ts` attempts to load external Aseprite PNG+JSON atlas files first and seamlessly falls back to the procedural atlas with zero code changes.
- **Adaptive Audio Pipeline:** `audio.ts` preloads optional `.ogg` SFX, music stems (`calm`, `tension`, `chase`), and district ambience files with automatic Web Audio synthesizer fallback and dedicated `masterGain`, `musicGain`, and `sfxGain` buses.

---

## 5. Automated Test Suite Performance

| Test Suite | Tests | Execution Time | Coverage Focus |
| :--- | ---: | ---: | :--- |
| `phase3LivingWorld.test.ts` | 6 | 154 ms | Expanded 2× map, NavGrid A* pathfinding, TrafficGraph signals, shops, spike strips |
| `phase4GameplayDepth.test.ts` | 9 | 25 ms | Stealth vision cones, Defend Waves, Escort, Follow, Boat water physics, Checkpoints, Gold medals, Boss phases |
| `phase6ShipReady.test.ts` | 6 | 20 ms | Custom key rebinding, Gamepad API polling, virtual touch controls, colourblind palettes, v3 multi-slot saves, volume sliders |
| `spatialGrid.test.ts` | 7 | 14 ms | SpatialHashGrid accuracy, circle/AABB collisions, map JSON validation |
| `missionRunner.test.ts` | 3 | 12 ms | Mission lifecycle, objective chaining, reward & unlock triggers |
| `phase5AudioAndStory.test.ts` | 6 | 12 ms | Spatial audio mix, adaptive music layers, OGG fallback, CutsceneDirector choreography, i18n & text speed |
| `wantedSystem.test.ts` | 5 | 10 ms | Heat escalation, 1–5 stars, cooldown decay, roadblock triggers, busted state |
| `save.test.ts` | 4 | 9 ms | Legacy v0/v1 migration, corruption resilience, SeededRng determinism |
| `phase2Graphics.test.ts` | 7 | 8 ms | 32-color palette lock, procedural atlas frames, animation state machine, day/night & weather cycle |
| **Total** | **53** | **264 ms** (2.54 s incl. worker isolation) | **100% Pass Rate** |

---

## 6. Post-Ship Optimization Opportunities

1. **Dynamic Code-Splitting for PixiJS & Story Data:** Moving `PixiRenderer` behind `await import("./game/render/pixiRenderer")` and lazy-loading `missions.ts` / `marinaMap.json` would trim the main `index-*.js` chunk well below Vite's 500 kB warning threshold and speed up First Contentful Paint on mobile connections.
2. **Offscreen Web Worker Pathfinding (Optional):** Although cross-district A* currently averages **0.511 ms**, offloading large-scale multi-agent pathfinding to a Worker would free main-thread headroom if NPC caps are later doubled.
3. **Vite Config Modernization:** Replacing `__dirname` with `import.meta.dirname` in `vite.config.ts` eliminates the Vite 8 deprecation notice during builds and test runs.
4. **Vitest Worker Pooling:** Setting `isolate: false` in Vitest config can reduce test wall time from ~2.54 s to ~1.0 s during CI runs.

---

## 7. Complete Project File Inventory (62 Files)

| File Path | Lines | Size |
| :--- | ---: | ---: |
| `package.json` | 40 | 0.9 KB |
| `metadata.json` | 7 | 0.2 KB |
| `index.html` | 30 | 1.2 KB |
| `tsconfig.json` | 30 | 0.6 KB |
| `vite.config.ts` | 45 | 1.4 KB |
| `.env.example` | 10 | 0.4 KB |
| `src/App.tsx` | 788 | 24.4 KB |
| `src/components/CharacterPortrait.tsx` | 239 | 6.4 KB |
| `src/components/CutsceneOverlay.tsx` | 204 | 6.4 KB |
| `src/components/ErrorBoundary.tsx` | 121 | 4.0 KB |
| `src/components/GameHud.tsx` | 549 | 22.3 KB |
| `src/components/LoadingScreen.tsx` | 39 | 1.4 KB |
| `src/components/PauseModal.tsx` | 1,279 | 59.6 KB |
| `src/components/ResultOverlays.tsx` | 274 | 10.4 KB |
| `src/components/ShopModal.tsx` | 469 | 20.0 KB |
| `src/components/TitleScreen.tsx` | 294 | 11.1 KB |
| `src/components/TouchControls.tsx` | 189 | 6.8 KB |
| `src/game/__tests__/missionRunner.test.ts` | 226 | 7.4 KB |
| `src/game/__tests__/phase2Graphics.test.ts` | 98 | 4.3 KB |
| `src/game/__tests__/phase3LivingWorld.test.ts` | 311 | 10.1 KB |
| `src/game/__tests__/phase4GameplayDepth.test.ts` | 666 | 21.3 KB |
| `src/game/__tests__/phase5AudioAndStory.test.ts` | 218 | 7.9 KB |
| `src/game/__tests__/phase6ShipReady.test.ts` | 292 | 9.2 KB |
| `src/game/__tests__/save.test.ts` | 113 | 3.2 KB |
| `src/game/__tests__/spatialGrid.test.ts` | 149 | 5.1 KB |
| `src/game/__tests__/wantedSystem.test.ts` | 130 | 3.5 KB |
| `src/game/accessibility.ts` | 206 | 6.3 KB |
| `src/game/assets/animation.ts` | 68 | 2.0 KB |
| `src/game/assets/atlasLoader.ts` | 86 | 2.2 KB |
| `src/game/assets/index.ts` | 40 | 1.2 KB |
| `src/game/assets/palette.ts` | 67 | 2.9 KB |
| `src/game/assets/proceduralAtlas.ts` | 811 | 26.1 KB |
| `src/game/audio.ts` | 862 | 27.9 KB |
| `src/game/data/marinaMap.json` | 2,766 | 50.8 KB |
| `src/game/engine.ts` | 1,878 | 64.0 KB |
| `src/game/i18n.ts` | 258 | 10.9 KB |
| `src/game/mapLoader.ts` | 521 | 15.5 KB |
| `src/game/missions.ts` | 1,749 | 50.8 KB |
| `src/game/pool.ts` | 47 | 1.0 KB |
| `src/game/render/canvas2dRenderer.ts` | 991 | 30.6 KB |
| `src/game/render/lighting.ts` | 214 | 6.6 KB |
| `src/game/render/pixiRenderer.ts` | 1,205 | 41.3 KB |
| `src/game/render/renderer.ts` | 22 | 0.6 KB |
| `src/game/rng.ts` | 64 | 1.6 KB |
| `src/game/save.ts` | 609 | 18.1 KB |
| `src/game/simTypes.ts` | 288 | 6.1 KB |
| `src/game/spatialGrid.ts` | 125 | 3.3 KB |
| `src/game/systems/ai.ts` | 683 | 20.8 KB |
| `src/game/systems/combat.ts` | 458 | 13.3 KB |
| `src/game/systems/cutsceneDirector.ts` | 217 | 6.1 KB |
| `src/game/systems/environment.ts` | 166 | 5.5 KB |
| `src/game/systems/input.ts` | 485 | 14.9 KB |
| `src/game/systems/missionRunner.ts` | 633 | 21.3 KB |
| `src/game/systems/navGrid.ts` | 433 | 13.3 KB |
| `src/game/systems/spawner.ts` | 829 | 23.5 KB |
| `src/game/systems/trafficGraph.ts` | 342 | 11.0 KB |
| `src/game/systems/vehiclePhysics.ts` | 563 | 17.8 KB |
| `src/game/systems/wantedSystem.ts` | 177 | 5.3 KB |
| `src/game/types.ts` | 416 | 9.4 KB |
| `src/game/worldData.ts` | 313 | 7.0 KB |
| `src/index.css` | 89 | 1.8 KB |
| `src/main.tsx` | 11 | 0.3 KB |
| **TOTAL** | **25,502** | **791.0 KB** |

---

## 8. Complete Source Code Archive

Every configuration file, game engine module, renderer, UI component, map data file, and automated unit test in the repository is included verbatim below.

### `package.json` (40 lines)

```json
{
  "name": "react-example",
  "private": true,
  "version": "0.0.0",
  "type": "module",
  "scripts": {
    "dev": "vite --port=3000 --host=0.0.0.0",
    "build": "vite build",
    "preview": "vite preview",
    "clean": "rm -rf dist server.js",
    "lint": "tsc --noEmit",
    "test": "vitest run"
  },
  "dependencies": {
    "@google/genai": "^2.4.0",
    "@tailwindcss/vite": "^4.3.3",
    "@vitejs/plugin-react": "^6.1.1",
    "dotenv": "^17.2.3",
    "express": "^4.21.2",
    "lucide-react": "^0.546.0",
    "motion": "^12.23.24",
    "pixi.js": "^8.23.0",
    "react": "^19.0.1",
    "react-dom": "^19.0.1",
    "vite": "^8.3.0"
  },
  "devDependencies": {
    "@types/express": "^4.17.21",
    "@types/node": "^22.14.0",
    "@types/react": "^19.3.0",
    "@types/react-dom": "^19.3.0",
    "autoprefixer": "^10.4.21",
    "esbuild": "^0.25.0",
    "tailwindcss": "^4.3.3",
    "tsx": "^4.21.0",
    "typescript": "^7.0.2",
    "vitest": "^5.1.2"
  }
}
```

### `metadata.json` (7 lines)

```json
{
  "name": "Marina Nights",
  "description": "A top-down 2D Neon Monsoon 1987 open-world crime game set in the coastal port city of Marina.",
  "requestFramePermissions": [],
  "majorCapabilities": ["MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API"]
}
```

### `index.html` (30 lines)

```html
<!doctype html>
<html lang="en" class="dark">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Marina Nights — 1987 Neon Monsoon Open-World Game</title>
    <meta
      name="description"
      content="Marina Nights: A top-down 2D open-world crime game set in a neon-lit 1987 Indian coastal port city."
    />
    <meta property="og:title" content="Marina Nights" />
    <meta
      property="og:description"
      content="A top-down 2D Neon Monsoon 1987 open-world crime game across four coastal districts."
    />
    <meta property="og:type" content="website" />
    <meta name="twitter:card" content="summary_large_image" />
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;700&family=Plus+Jakarta+Sans:wght@400;600;700&family=Silkscreen:wght@400;700&display=swap"
      rel="stylesheet"
    />
  </head>
  <body class="bg-[#060d14] text-[#eef6f8] antialiased overflow-hidden select-none">
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

### `tsconfig.json` (30 lines)

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "experimentalDecorators": true,
    "useDefineForClassFields": false,
    "module": "ESNext",
    "types": ["vite/client"],
    "lib": [
      "ES2022",
      "DOM",
      "DOM.Iterable"
    ],
    "skipLibCheck": true,
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "moduleDetection": "force",
    "allowJs": true,
    "jsx": "react-jsx",
    "paths": {
      "@/*": [
        "./*"
      ]
    },
    "allowImportingTsExtensions": true,
    "noEmit": true
  },
  "exclude": ["dist"]
}
```

### `vite.config.ts` (45 lines)

```ts
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
```

### `.env.example` (10 lines)

```text
# GEMINI_API_KEY: Required for Gemini AI API calls.
# AI Studio automatically injects this at runtime from user secrets.
# Users configure this via the Secrets panel in the AI Studio UI.
GEMINI_API_KEY="MY_GEMINI_API_KEY"

# APP_URL: The URL where this applet is hosted.
# AI Studio automatically injects this at runtime with the Cloud Run service URL.
# Used for self-referential links, OAuth callbacks, and API endpoints.
APP_URL="MY_APP_URL"
```

### `src/App.tsx` (788 lines)

```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import { CutsceneOverlay } from './components/CutsceneOverlay';
import { GameHud } from './components/GameHud';
import { LoadingScreen } from './components/LoadingScreen';
import { PauseModal, PauseTab } from './components/PauseModal';
import {
  FinaleOverlay,
  MissionPassedOverlay,
  PlayerDownOverlay,
} from './components/ResultOverlays';
import { ShopModal, ShopViewState } from './components/ShopModal';
import { TitleScreen } from './components/TitleScreen';
import { TouchControls } from './components/TouchControls';
import { AssetPreloadProgress, preloadMarinaAssets } from './game/assets';
import { MarinaAudio } from './game/audio';
import { MarinaEngine } from './game/engine';
import { MAIN_MISSIONS } from './game/missions';
import { Canvas2DRenderer } from './game/render/canvas2dRenderer';
import { PixiRenderer } from './game/render/pixiRenderer';
import { Renderer } from './game/render/renderer';
import {
  autosaveState,
  DEFAULT_SAVE,
  deleteSlotSave,
  getActiveSlotId,
  hasAnySavedSlot,
  importSlotJson,
  listSaveSlots,
  loadSettings,
  loadSlotSave,
  persistSettings,
  saveToSlot,
  setActiveSlotId,
} from './game/save';
import {
  ControlAction,
  DialogueLine,
  GameScreen,
  GameSettings,
  HudSnapshot,
  KaiOutfitId,
  MissionData,
  SaveSlotId,
  SaveSlotMetadata,
  SaveState,
  ShopEntrance,
  VehicleKind,
  WeaponId,
} from './game/types';
import { FILM_REELS, RADIO_STATIONS, STUNT_RAMPS } from './game/worldData';

const INITIAL_HUD: HudSnapshot = {
  health: 100,
  maxHealth: 100,
  armour: 50,
  maxArmour: 100,
  cash: 150,
  wantedLevel: 0,
  wantedCooldownPct: 0,
  weapon: 'fists',
  unlockedWeapons: ['fists'],
  district: 'harbour_row',
  districtLabel: 'Harbour Row',
  inVehicle: false,
  vehicleName: '',
  vehicleSpeedKmh: 0,
  vehicleHpPct: 100,
  nearbyPrompt: null,
  activeMissionTitle: null,
  activeMissionAct: 0,
  objectiveText: null,
  objectiveProgress: null,
  timerSeconds: null,
  radioStation: RADIO_STATIONS[0],
  radioPopupTimer: 0,
  playerX: 520,
  playerY: 1835,
  playerAngle: 0,
  waypointX: null,
  waypointY: null,
  customWaypoint: null,
  minimapBlips: [],
  reelsCount: 0,
  totalReels: FILM_REELS.length,
  jumpsCount: 0,
  totalJumps: STUNT_RAMPS.length,
  toastText: null,
  bossHpPct: null,
  bossName: null,
};

interface ActiveCutscene {
  mission: MissionData;
  lines: DialogueLine[];
  phase: 'intro' | 'outro';
  goldEarned?: boolean;
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MarinaEngine | null>(null);
  const audioRef = useRef<MarinaAudio | null>(null);

  const [screen, setScreen] = useState<GameScreen>('TITLE');
  const [pauseTab, setPauseTab] = useState<PauseTab>('missions');
  const [activeSlotId, setActiveSlot] = useState<SaveSlotId>(() => getActiveSlotId());
  const [saveSlots, setSaveSlots] = useState<SaveSlotMetadata[]>(() => listSaveSlots());
  const [save, setSave] = useState<SaveState>(() => loadSlotSave(getActiveSlotId()));
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [hasSave, setHasSave] = useState<boolean>(() => hasAnySavedSlot());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  const [activeCutscene, setActiveCutscene] = useState<ActiveCutscene | null>(null);
  const [activeShop, setActiveShop] = useState<ShopEntrance | null>(null);
  const [shopViewState, setShopViewState] = useState<ShopViewState | null>(null);
  const [lastMission, setLastMission] = useState<MissionData | null>(null);
  const [passedInfo, setPassedInfo] = useState<{
    mission: MissionData;
    cash: number;
    goldEarned?: boolean;
  } | null>(null);
  const [downInfo, setDownInfo] = useState<{
    failDetail?: string;
    hasCheckpoint: boolean;
  }>({ hasCheckpoint: false });
  const [loadingProgress, setLoadingProgress] = useState<AssetPreloadProgress>({
    stage: 'Initializing Neon Monsoon 1987...',
    percent: 4,
  });
  const [assetsReady, setAssetsReady] = useState(false);

  const rendererPref = settings.rendererPreference ?? 'webgl';

  // Refs for stable callbacks inside engine
  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;
  const saveRef = useRef<SaveState>(save);
  saveRef.current = save;
  const activeSlotRef = useRef<SaveSlotId>(activeSlotId);
  activeSlotRef.current = activeSlotId;
  const settingsRef = useRef<GameSettings>(settings);
  settingsRef.current = settings;

  const refreshSlots = useCallback(() => {
    setSaveSlots(listSaveSlots());
    setHasSave(hasAnySavedSlot());
  }, []);

  const launchMission = useCallback((mission: MissionData) => {
    audioRef.current?.unlock();
    void audioRef.current?.loadAudioManifest();
    setLastMission(mission);
    if (mission.introCutscene && mission.introCutscene.length > 0) {
      engineRef.current?.startCutscene(mission.startMarker, mission.introCutscene[0]);
      setActiveCutscene({
        mission,
        lines: mission.introCutscene,
        phase: 'intro',
      });
      setScreen('CUTSCENE');
    } else {
      engineRef.current?.startMission(mission);
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    }
  }, []);

  // Preload texture atlas + initialize PixiJS WebGL renderer (falling back gracefully to Canvas 2D)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    let cancelled = false;
    let engineInstance: MarinaEngine | null = null;
    let audioInstance: MarinaAudio | null = null;

    const boot = async () => {
      const atlas = await preloadMarinaAssets((p) => {
        if (!cancelled) setLoadingProgress(p);
      });
      if (cancelled) return;

      const rect = canvas.parentElement?.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect?.width ?? window.innerWidth));
      const h = Math.max(240, Math.floor(rect?.height ?? window.innerHeight));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);

      let activeRenderer: Renderer;
      if (rendererPref === 'webgl') {
        try {
          setLoadingProgress({ stage: 'Starting PixiJS WebGL renderer...', percent: 96 });
          activeRenderer = await PixiRenderer.create(canvas, atlas, w, h, dpr);
        } catch {
          activeRenderer = new Canvas2DRenderer(canvas, atlas);
        }
      } else {
        activeRenderer = new Canvas2DRenderer(canvas, atlas);
      }

      if (cancelled) {
        activeRenderer.dispose();
        return;
      }

      const audio = new MarinaAudio();
      audio.setMuted(settingsRef.current.muted);
      audio.setRadioEnabled(settingsRef.current.radioEnabled);
      audio.setVolumes({
        master: settingsRef.current.masterVolume,
        music: settingsRef.current.musicVolume,
        sfx: settingsRef.current.sfxVolume,
        radio: settingsRef.current.radioVolume,
      });
      audioRef.current = audio;
      audioInstance = audio;

      const engine = new MarinaEngine(
        canvas,
        audio,
        saveRef.current,
        settingsRef.current,
        {
          onHudUpdate: (snap) => setHud(snap),
          onMissionPassed: (mission, cashEarned, goldEarned) => {
            engine.setMode('PAUSED');
            if (mission.id === 'm25_last_broadcast') {
              setScreen('FINALE');
            } else {
              setPassedInfo({ mission, cash: cashEarned, goldEarned });
              setScreen('MISSION_PASSED');
            }
          },
          onStartOutroCutscene: (mission, goldEarned) => {
            const outroLines = mission.outroCutscene ?? [];
            engine.startCutscene(
              mission.objectives[mission.objectives.length - 1]?.targetMarker ?? mission.startMarker,
              outroLines[0]
            );
            setActiveCutscene({
              mission,
              lines: outroLines,
              phase: 'outro',
              goldEarned,
            });
            setScreen('CUTSCENE');
          },
          onPlayerDown: (reason, failDetail, hasCheckpoint) => {
            setDownInfo({ failDetail, hasCheckpoint: Boolean(hasCheckpoint) });
            setScreen(reason);
          },
          onSaveChanged: (nextSave) => {
            setSave(nextSave);
            const targetSlot =
              activeSlotRef.current === 'autosave' ? 'slot_1' : activeSlotRef.current;
            saveToSlot(targetSlot, nextSave);
            autosaveState(nextSave);
            engine.triggerAutosavePulse();
            setSaveSlots(listSaveSlots());
            setHasSave(true);
          },
          onAutosave: (nextSave) => {
            autosaveState(nextSave);
            setSaveSlots(listSaveSlots());
          },
          onTogglePause: () => {
            if (screenRef.current === 'PLAYING') {
              setPauseTab('missions');
              engine.setMode('PAUSED');
              setScreen('PAUSED');
            }
          },
          onToggleMap: () => {
            if (screenRef.current === 'PLAYING') {
              setPauseTab('map');
              engine.setMode('PAUSED');
              setScreen('PAUSED');
            }
          },
          onOpenShop: (shop) => {
            if (screenRef.current === 'PLAYING') {
              setActiveShop(shop);
              setShopViewState(engine.getShopViewState());
            }
          },
        },
        activeRenderer,
        atlas
      );

      // Sync mode if user switched renderer backend while paused or playing
      if (screenRef.current === 'PLAYING') {
        engine.setMode('PLAYING');
      } else if (screenRef.current !== 'TITLE') {
        engine.setMode('PAUSED');
      }

      engineRef.current = engine;
      engineInstance = engine;
      setLoadingProgress({ stage: 'Welcome to Marina', percent: 100 });
      setAssetsReady(true);
    };

    void boot();

    return () => {
      cancelled = true;
      engineInstance?.dispose();
      audioInstance?.dispose();
      engineRef.current = null;
      audioRef.current = null;
    };
  }, [rendererPref]);

  const handleUpdateSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    persistSettings(next);
    engineRef.current?.updateSettings(next);
  }, []);

  const handleToggleMute = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, muted: !prev.muted };
      persistSettings(next);
      engineRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const handleNewGame = useCallback(
    (slotId?: SaveSlotId) => {
      audioRef.current?.unlock();
      const targetSlot: SaveSlotId =
        slotId && slotId !== 'autosave'
          ? slotId
          : activeSlotRef.current === 'autosave'
            ? 'slot_1'
            : activeSlotRef.current;
      const fresh: SaveState = {
        ...DEFAULT_SAVE,
        completedMissionIds: [],
        completedSideIds: [],
        goldMedalMissionIds: [],
        unlockedWeapons: ['fists'],
        collectedReels: [],
        completedJumps: [],
        storedVehicles: ['rusty_sedan'],
        ownedOutfits: ['kai'],
      };
      setActiveSlot(targetSlot);
      setActiveSlotId(targetSlot);
      saveToSlot(targetSlot, fresh);
      autosaveState(fresh);
      setSave(fresh);
      refreshSlots();
      engineRef.current?.updateSave(fresh);
      launchMission(MAIN_MISSIONS[0]);
    },
    [launchMission, refreshSlots]
  );

  const handleLoadSlot = useCallback(
    (slotId: SaveSlotId) => {
      audioRef.current?.unlock();
      const loaded = loadSlotSave(slotId);
      setActiveSlot(slotId);
      setActiveSlotId(slotId);
      setSave(loaded);
      engineRef.current?.updateSave(loaded);
      refreshSlots();
      const idx = Math.min(MAIN_MISSIONS.length - 1, loaded.currentMissionIndex);
      launchMission(MAIN_MISSIONS[idx]);
    },
    [launchMission, refreshSlots]
  );

  const handleSaveToSlot = useCallback(
    (slotId: SaveSlotId) => {
      if (slotId === 'autosave') return;
      saveToSlot(slotId, saveRef.current);
      setActiveSlot(slotId);
      setActiveSlotId(slotId);
      engineRef.current?.triggerAutosavePulse();
      refreshSlots();
    },
    [refreshSlots]
  );

  const handleDeleteSlot = useCallback(
    (slotId: SaveSlotId) => {
      deleteSlotSave(slotId);
      refreshSlots();
    },
    [refreshSlots]
  );

  const handleImportSlot = useCallback(
    (slotId: SaveSlotId, rawJson: string): boolean => {
      const imported = importSlotJson(slotId, rawJson);
      if (!imported) return false;
      setActiveSlot(slotId);
      setActiveSlotId(slotId);
      setSave(imported);
      engineRef.current?.updateSave(imported);
      refreshSlots();
      return true;
    },
    [refreshSlots]
  );

  const handleContinueStory = useCallback(() => {
    audioRef.current?.unlock();
    const idx = Math.min(MAIN_MISSIONS.length - 1, save.currentMissionIndex);
    launchMission(MAIN_MISSIONS[idx]);
  }, [launchMission, save.currentMissionIndex]);

  const handleFreeRoam = useCallback(() => {
    audioRef.current?.unlock();
    setLastMission(null);
    engineRef.current?.startFreeRoam();
    engineRef.current?.setMode('PLAYING');
    setScreen('PLAYING');
  }, []);

  const handleCutsceneComplete = useCallback(() => {
    if (!activeCutscene) return;
    const { mission, phase } = activeCutscene;
    setActiveCutscene(null);
    engineRef.current?.endCutscene();

    if (phase === 'intro') {
      engineRef.current?.startMission(mission);
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    } else {
      engineRef.current?.setMode('PAUSED');
      // Outro complete -> show Finale for Mission 25, or Mission Passed tally
      if (mission.id === 'm25_last_broadcast') {
        setScreen('FINALE');
      } else {
        const bonus = activeCutscene.goldEarned ? 500 : 0;
        setPassedInfo({
          mission,
          cash: mission.rewardCash + bonus,
          goldEarned: activeCutscene.goldEarned,
        });
        setScreen('MISSION_PASSED');
      }
    }
  }, [activeCutscene]);

  const handleCutsceneLineChange = useCallback((line: DialogueLine) => {
    engineRef.current?.advanceCutsceneBeat(line);
  }, []);

  const handleResume = useCallback(() => {
    engineRef.current?.setMode('PLAYING');
    setScreen('PLAYING');
  }, []);

  const handleNextMission = useCallback(() => {
    const nextId = passedInfo?.mission.nextMissionId;
    setPassedInfo(null);
    const nextMission = MAIN_MISSIONS.find((m) => m.id === nextId);
    if (nextMission) {
      launchMission(nextMission);
    } else {
      handleFreeRoam();
    }
  }, [passedInfo, launchMission, handleFreeRoam]);

  const handleRetryCheckpoint = useCallback(() => {
    const resumed = engineRef.current?.retryMissionFromCheckpoint();
    if (resumed) {
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    } else if (lastMission) {
      engineRef.current?.startMission(lastMission);
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    } else {
      handleFreeRoam();
    }
  }, [lastMission, handleFreeRoam]);

  const handleRetryMission = useCallback(() => {
    if (lastMission) {
      engineRef.current?.startMission(lastMission);
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    } else {
      handleFreeRoam();
    }
  }, [lastMission, handleFreeRoam]);

  const handleRespawnRecovery = useCallback(() => {
    setLastMission(null);
    if (screenRef.current === 'BUSTED') {
      engineRef.current?.respawnAtPoliceStation();
    } else if (screenRef.current === 'WASTED') {
      engineRef.current?.respawnAtHospital();
    } else {
      engineRef.current?.startFreeRoam();
    }
    engineRef.current?.setMode('PLAYING');
    setScreen('PLAYING');
  }, []);

  const refreshShopState = useCallback(() => {
    if (engineRef.current) {
      setShopViewState(engineRef.current.getShopViewState());
    }
  }, []);

  const handleCloseShop = useCallback(() => {
    setActiveShop(null);
    setShopViewState(null);
    engineRef.current?.setMode('PLAYING');
    setScreen('PLAYING');
  }, []);

  const handleSafehouseSave = useCallback(() => {
    engineRef.current?.safehouseSaveAndRest();
    refreshShopState();
  }, [refreshShopState]);

  const handleStoreVehicle = useCallback(() => {
    engineRef.current?.safehouseStoreCurrentVehicle();
    refreshShopState();
  }, [refreshShopState]);

  const handleRetrieveVehicle = useCallback(
    (kind: VehicleKind) => {
      engineRef.current?.safehouseRetrieveVehicle(kind);
      refreshShopState();
    },
    [refreshShopState]
  );

  const handleBuyWeaponItem = useCallback(
    (
      item: 'pipe' | 'pistol' | 'smg' | 'shotgun' | 'molotov' | 'grenade' | 'armour' | 'medkit'
    ) => {
      engineRef.current?.buyWeaponShopItem(item);
      refreshShopState();
    },
    [refreshShopState]
  );

  const handleGarageService = useCallback(
    (service: 'repair' | 'respray' | 'turbo') => {
      engineRef.current?.performGarageService(service);
      refreshShopState();
    },
    [refreshShopState]
  );

  const handleSelectOutfit = useCallback(
    (outfitId: KaiOutfitId, cost: number) => {
      engineRef.current?.selectOrBuyOutfit(outfitId, cost);
      refreshShopState();
    },
    [refreshShopState]
  );

  const handleResetSave = useCallback(() => {
    const slotToClear = activeSlotRef.current;
    deleteSlotSave(slotToClear);
    const fresh: SaveState = {
      ...DEFAULT_SAVE,
      completedMissionIds: [],
      completedSideIds: [],
      goldMedalMissionIds: [],
      unlockedWeapons: ['fists'],
      collectedReels: [],
      completedJumps: [],
      storedVehicles: ['rusty_sedan'],
      ownedOutfits: ['kai'],
    };
    setSave(fresh);
    refreshSlots();
    engineRef.current?.updateSave(fresh);
    engineRef.current?.setMode('TITLE_DEMO');
    setScreen('TITLE');
  }, [refreshSlots]);

  const handleReturnTitle = useCallback(() => {
    engineRef.current?.setMode('TITLE_DEMO');
    refreshSlots();
    setScreen('TITLE');
  }, [refreshSlots]);

  const handleSelectEpilogue = useCallback(
    (choice: 'drive_out' | 'stay_rebuild') => {
      const updated: SaveState = { ...save, epilogueChoice: choice };
      setSave(updated);
      const targetSlot = activeSlotRef.current === 'autosave' ? 'slot_1' : activeSlotRef.current;
      saveToSlot(targetSlot, updated);
      autosaveState(updated);
      refreshSlots();
      engineRef.current?.updateSave(updated);
    },
    [save, refreshSlots]
  );

  const handleSelectWeapon = useCallback((w: WeaponId) => {
    engineRef.current?.selectWeapon(w);
  }, []);

  const handleTouchStick = useCallback((x: number, y: number) => {
    engineRef.current?.setVirtualStick(x, y);
  }, []);

  const handleTouchHold = useCallback((action: ControlAction, pressed: boolean) => {
    engineRef.current?.setVirtualAction(action, pressed);
  }, []);

  const handleTouchTap = useCallback((action: ControlAction) => {
    engineRef.current?.triggerVirtualAction(action);
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#060d14]">
      {/* Isolated Full-Viewport 60fps Canvas Container (fresh DOM canvas per renderer backend) */}
      <div className="absolute inset-0">
        <canvas
          key={rendererPref}
          ref={canvasRef}
          className="block w-full h-full cursor-crosshair"
        />
      </div>

      {/* Boot-time Asset Atlas Loading Screen */}
      {!assetsReady && <LoadingScreen progress={loadingProgress} />}

      {/* Subtle Soft Vignette */}
      <div className="fixed inset-0 pointer-events-none mn-vignette z-[5]" />

      {/* Toggleable CRT Scanlines CSS Fallback (WebGL uses native GLSL CRT Shader!) */}
      {settings.crtScanlines && hud.rendererKind !== 'webgl' && (
        <div className="fixed inset-0 pointer-events-none mn-scanlines z-[6]" />
      )}

      {/* Title Screen over Live Looping Night-City Scene */}
      {assetsReady && screen === 'TITLE' && (
        <TitleScreen
          hasSave={hasSave}
          muted={settings.muted}
          locale={settings.locale}
          activeSlotId={activeSlotId}
          saveSlots={saveSlots}
          onContinue={handleContinueStory}
          onNewGame={handleNewGame}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onFreeRoam={handleFreeRoam}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Active Gameplay HUD & Touch Controls */}
      {screen === 'PLAYING' && (
        <>
          <GameHud
            hud={hud}
            muted={settings.muted}
            settings={settings}
            onTogglePause={() => {
              setPauseTab('missions');
              engineRef.current?.setMode('PAUSED');
              setScreen('PAUSED');
            }}
            onToggleMap={() => {
              setPauseTab('map');
              engineRef.current?.setMode('PAUSED');
              setScreen('PAUSED');
            }}
            onCycleRadio={() => engineRef.current?.cycleRadio()}
            onToggleMute={handleToggleMute}
            onSelectWeapon={handleSelectWeapon}
          />
          <TouchControls
            mode={settings.touchControls ?? 'auto'}
            inVehicle={hud.inVehicle}
            onStickChange={handleTouchStick}
            onHoldAction={handleTouchHold}
            onTapAction={handleTouchTap}
          />
        </>
      )}

      {/* Live Cutscenes (Camera Pans, Scripted NPCs, Shake, Transitions & Skippable) */}
      {screen === 'CUTSCENE' && activeCutscene && (
        <CutsceneOverlay
          missionTitle={activeCutscene.mission.title}
          missionSubtitle={activeCutscene.mission.subtitle}
          lines={activeCutscene.lines}
          locale={settings.locale}
          textSpeed={settings.textSpeed}
          subtitlesEnabled={settings.subtitlesEnabled}
          subtitleSize={settings.subtitleSize}
          reducedFlashing={settings.reducedFlashing}
          onLineChange={handleCutsceneLineChange}
          onTypeTick={() => audioRef.current?.playTypeTick()}
          onComplete={handleCutsceneComplete}
        />
      )}

      {/* Pause Menu / City Map / Mission Log / Controls / Save Slots / Settings */}
      {screen === 'PAUSED' && (
        <PauseModal
          initialTab={pauseTab}
          hud={hud}
          save={save}
          settings={settings}
          activeSlotId={activeSlotId}
          saveSlots={saveSlots}
          onClose={handleResume}
          onStartMission={(m) => launchMission(m)}
          onFreeRoam={handleFreeRoam}
          onSetCustomWaypoint={(pt) => engineRef.current?.setCustomWaypoint(pt)}
          onUpdateSettings={handleUpdateSettings}
          onSaveToSlot={handleSaveToSlot}
          onLoadSlot={handleLoadSlot}
          onDeleteSlot={handleDeleteSlot}
          onImportSlot={handleImportSlot}
          onResetSave={handleResetSave}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {/* MISSION PASSED Reward Tally */}
      {screen === 'MISSION_PASSED' && passedInfo && (
        <MissionPassedOverlay
          mission={passedInfo.mission}
          cashEarned={passedInfo.cash}
          goldEarned={passedInfo.goldEarned}
          locale={settings.locale}
          hasNextMission={Boolean(passedInfo.mission.nextMissionId)}
          onNextMission={handleNextMission}
          onFreeRoam={() => {
            setPassedInfo(null);
            handleFreeRoam();
          }}
        />
      )}

      {/* Shop / Safehouse Modal */}
      {activeShop && shopViewState && (
        <ShopModal
          shop={activeShop}
          state={shopViewState}
          onClose={handleCloseShop}
          onSafehouseSave={handleSafehouseSave}
          onStoreVehicle={handleStoreVehicle}
          onRetrieveVehicle={handleRetrieveVehicle}
          onBuyWeaponItem={handleBuyWeaponItem}
          onGarageService={handleGarageService}
          onSelectOutfit={handleSelectOutfit}
        />
      )}

      {/* WASTED / BUSTED / MISSION FAILED */}
      {(screen === 'WASTED' || screen === 'BUSTED' || screen === 'MISSION_FAILED') && (
        <PlayerDownOverlay
          kind={screen}
          failReason={downInfo.failDetail}
          locale={settings.locale}
          hasActiveMission={lastMission !== null}
          hasCheckpoint={downInfo.hasCheckpoint}
          onRetryCheckpoint={handleRetryCheckpoint}
          onRetryMission={handleRetryMission}
          onRespawnRecovery={handleRespawnRecovery}
        />
      )}

      {/* Canonical Sunrise Finale + Epilogue Choice */}
      {screen === 'FINALE' && (
        <FinaleOverlay
          choice={save.epilogueChoice}
          totalCash={save.cash}
          onSelectChoice={handleSelectEpilogue}
          onContinueFreeRoam={handleFreeRoam}
        />
      )}
    </div>
  );
}
```

### `src/components/CharacterPortrait.tsx` (239 lines)

```tsx
import React from 'react';
import { CharacterId, Expression } from '../game/types';

interface Props {
  character: CharacterId;
  expression: Expression;
  size?: number;
}

const PALETTE: Record<
  CharacterId,
  {
    bg1: string;
    bg2: string;
    skin: string;
    hair: string;
    outfit: string;
    accent: string;
    glasses?: boolean;
    mustache?: boolean;
    beard?: boolean;
    headset?: boolean;
    cap?: boolean;
    bandana?: boolean;
    female?: boolean;
  }
> = {
  kai: {
    bg1: '#0a2533',
    bg2: '#05121a',
    skin: '#c98e68',
    hair: '#0f1117',
    outfit: '#0f7e94',
    accent: '#00e5ff',
    mustache: true,
  },
  meena: {
    bg1: '#092c38',
    bg2: '#1a112b',
    skin: '#cf9570',
    hair: '#111018',
    outfit: '#ff2e88',
    accent: '#00e5ff',
    headset: true,
    female: true,
  },
  rathnavel: {
    bg1: '#2b1912',
    bg2: '#140c14',
    skin: '#b87d59',
    hair: '#cbd5e1',
    outfit: '#e2e8f0',
    accent: '#ffd166',
    glasses: true,
    mustache: true,
  },
  dev: {
    bg1: '#0e223d',
    bg2: '#08101c',
    skin: '#c98e68',
    hair: '#14171f',
    outfit: '#a3875b',
    accent: '#38bdf8',
    mustache: true,
    cap: true,
  },
  rosie: {
    bg1: '#33102d',
    bg2: '#12081c',
    skin: '#c48966',
    hair: '#1e101c',
    outfit: '#c026d3',
    accent: '#ff2e88',
    female: true,
  },
  gears: {
    bg1: '#14292b',
    bg2: '#091418',
    skin: '#be835f',
    hair: '#17151a',
    outfit: '#d97706',
    accent: '#ffd166',
    bandana: true,
    mustache: true,
  },
  zafar: {
    bg1: '#2e1518',
    bg2: '#120912',
    skin: '#bc815d',
    hair: '#475569',
    outfit: '#334155',
    accent: '#f97316',
    beard: true,
  },
  naidu: {
    bg1: '#181f38',
    bg2: '#0a0e1a',
    skin: '#ba7f5c',
    hair: '#94a3b8',
    outfit: '#8c7248',
    accent: '#ffd166',
    cap: true,
    mustache: true,
  },
  guard: {
    bg1: '#1a242b',
    bg2: '#0c1217',
    skin: '#b87d59',
    hair: '#18181b',
    outfit: '#6b7280',
    accent: '#ff9e3d',
    cap: true,
  },
  shopkeeper: {
    bg1: '#262115',
    bg2: '#120f0a',
    skin: '#c48863',
    hair: '#334155',
    outfit: '#f59e0b',
    accent: '#ffd166',
    mustache: true,
  },
};

export const CharacterPortrait: React.FC<Props> = ({ character, expression, size = 124 }) => {
  const p = PALETTE[character];

  const browOffset = expression === 'tense' ? 3 : expression === 'warm' ? -2 : 0;
  const mouthPath =
    expression === 'warm'
      ? 'M 54 78 Q 64 85 74 78'
      : expression === 'tense'
        ? 'M 55 81 Q 64 76 73 81'
        : 'M 56 80 L 72 80';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 128 128"
      className="shrink-0 rounded-sm border border-[#00e5ff]/30"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`bg-${character}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor={p.bg1} />
          <stop offset="100%" stopColor={p.bg2} />
        </linearGradient>
      </defs>
      <rect width="128" height="128" fill={`url(#bg-${character})`} />

      {/* Subtle monsoon diagonal rain lines behind portrait */}
      <g stroke={p.accent} strokeOpacity="0.16" strokeWidth="1.5">
        <line x1="18" y1="0" x2="6" y2="42" />
        <line x1="98" y1="12" x2="86" y2="54" />
        <line x1="118" y1="44" x2="106" y2="86" />
      </g>

      {/* Neon rim halo */}
      <circle cx="64" cy="56" r="40" fill={p.accent} fillOpacity="0.09" />

      {/* Shoulders & Collar */}
      <path d="M 18 128 Q 26 94 64 94 Q 102 94 110 128 Z" fill={p.outfit} />
      <path d="M 52 94 L 64 112 L 76 94 Z" fill="#0d1720" fillOpacity="0.55" />

      {/* Neck */}
      <rect x="55" y="82" width="18" height="18" rx="4" fill={p.skin} />

      {/* Back Hair (female characters) */}
      {p.female && <path d="M 34 52 Q 30 96 42 108 L 86 108 Q 98 96 94 52 Z" fill={p.hair} />}

      {/* Head */}
      <ellipse cx="64" cy="58" rx="25" ry="30" fill={p.skin} />

      {/* Top Hair */}
      <path d="M 38 54 Q 39 24 64 24 Q 89 24 90 54 Q 82 38 64 38 Q 46 38 38 54 Z" fill={p.hair} />

      {/* Police / Guard Cap */}
      {p.cap && (
        <g>
          <path d="M 36 42 Q 64 22 92 42 L 88 46 L 40 46 Z" fill={p.outfit} />
          <rect x="38" y="42" width="52" height="5" fill="#1e293b" />
          <circle cx="64" cy="36" r="3.5" fill={p.accent} />
        </g>
      )}

      {/* Mechanic Bandana (Gears) */}
      {p.bandana && (
        <path d="M 38 40 Q 64 33 90 40 L 89 47 Q 64 40 39 47 Z" fill="#ff2e88" />
      )}

      {/* Radio Host Headphones (Meena) */}
      {p.headset && (
        <g>
          <path d="M 36 58 Q 36 20 64 20 Q 92 20 92 58" fill="none" stroke="#00e5ff" strokeWidth="4" />
          <rect x="31" y="50" width="9" height="20" rx="4" fill="#0f172a" stroke="#00e5ff" strokeWidth="1.5" />
          <rect x="88" y="50" width="9" height="20" rx="4" fill="#0f172a" stroke="#00e5ff" strokeWidth="1.5" />
        </g>
      )}

      {/* Eyebrows */}
      <line x1="48" y1={50 + browOffset} x2="59" y2={50 + (expression === 'tense' ? 3 : 0)} stroke={p.hair} strokeWidth="3" strokeLinecap="round" />
      <line x1="69" y1={50 + (expression === 'tense' ? 3 : 0)} x2="80" y2={50 + browOffset} stroke={p.hair} strokeWidth="3" strokeLinecap="round" />

      {/* Eyes */}
      <circle cx="54" cy="58" r="2.8" fill="#090d14" />
      <circle cx="74" cy="58" r="2.8" fill="#090d14" />
      <circle cx="55" cy="57" r="0.9" fill="#ffffff" />
      <circle cx="75" cy="57" r="0.9" fill="#ffffff" />

      {/* Glasses (Rathnavel) */}
      {p.glasses && (
        <g stroke="#ffd166" strokeWidth="1.8" fill="#ffd166" fillOpacity="0.14">
          <rect x="44" y="52" width="18" height="12" rx="3" />
          <rect x="66" y="52" width="18" height="12" rx="3" />
          <line x1="62" y1="58" x2="66" y2="58" />
        </g>
      )}

      {/* Nose */}
      <path d="M 64 58 L 62 68 L 67 68" fill="none" stroke="#8f5a3c" strokeWidth="1.8" strokeLinecap="round" />

      {/* Mustache / Beard */}
      {p.mustache && (
        <path d="M 52 74 Q 64 70 76 74 Q 64 77 52 74 Z" fill={p.hair} />
      )}
      {p.beard && (
        <path d="M 41 68 Q 45 90 64 91 Q 83 90 87 68 Q 76 81 64 81 Q 52 81 41 68 Z" fill={p.hair} />
      )}

      {/* Mouth */}
      <path d={mouthPath} fill="none" stroke="#3a1e16" strokeWidth="2.4" strokeLinecap="round" />

      {/* Corner Accent */}
      <rect x="0" y="124" width="128" height="4" fill={p.accent} />
    </svg>
  );
};
```

### `src/components/CutsceneOverlay.tsx` (204 lines)

```tsx
import React, { useEffect, useState } from 'react';
import { getTextSpeedConfig, t } from '../game/i18n';
import { DialogueLine, LocaleId, TextSpeed } from '../game/types';
import { CharacterPortrait } from './CharacterPortrait';

interface CutsceneOverlayProps {
  missionTitle: string;
  missionSubtitle: string;
  lines: DialogueLine[];
  locale?: LocaleId;
  textSpeed?: TextSpeed;
  subtitlesEnabled?: boolean;
  subtitleSize?: 'normal' | 'large';
  reducedFlashing?: boolean;
  onLineChange?: (line: DialogueLine) => void;
  onTypeTick: () => void;
  onComplete: () => void;
}

export const CutsceneOverlay: React.FC<CutsceneOverlayProps> = ({
  missionTitle,
  missionSubtitle,
  lines,
  locale = 'en',
  textSpeed = 'normal',
  subtitlesEnabled = true,
  subtitleSize = 'normal',
  reducedFlashing = false,
  onLineChange,
  onTypeTick,
  onComplete,
}) => {
  const [idx, setIdx] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [transitionVeil, setTransitionVeil] = useState<'none' | 'fade' | 'flash'>('none');

  const line = lines[idx];
  const isFinishedTyping = !line || charCount >= line.text.length;

  useEffect(() => {
    setIdx(0);
    setCharCount(0);
  }, [lines]);

  // Trigger live camera pan, screen shake, scripted NPC choreography, and transition veil
  useEffect(() => {
    if (!line) return;
    onLineChange?.(line);
    if (line.transition === 'fade' || line.transition === 'flash') {
      const safeVeil = reducedFlashing && line.transition === 'flash' ? 'fade' : line.transition;
      setTransitionVeil(safeVeil);
      const clearId = window.setTimeout(
        () => setTransitionVeil('none'),
        safeVeil === 'flash' ? 180 : 320
      );
      return () => window.clearTimeout(clearId);
    }
    setTransitionVeil('none');
  }, [idx, line, onLineChange, reducedFlashing]);

  // Typewriter reveal synced to user's textSpeed preference
  useEffect(() => {
    if (!line) return;
    const cfg = getTextSpeedConfig(textSpeed);
    if (cfg.instant || !subtitlesEnabled) {
      setCharCount(line.text.length);
      return;
    }
    setCharCount(0);
    const id = window.setInterval(() => {
      setCharCount((prev) => {
        const next = prev + cfg.charsPerTick;
        if (next % 6 < cfg.charsPerTick && next < line.text.length) {
          onTypeTick();
        }
        if (next >= line.text.length) {
          window.clearInterval(id);
          return line.text.length;
        }
        return next;
      });
    }, cfg.intervalMs);
    return () => window.clearInterval(id);
  }, [idx, line, textSpeed, subtitlesEnabled, onTypeTick]);

  const handleAdvance = () => {
    if (!line) {
      onComplete();
      return;
    }
    if (!isFinishedTyping) {
      setCharCount(line.text.length);
      return;
    }
    if (idx + 1 < lines.length) {
      setIdx(idx + 1);
    } else {
      onComplete();
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        handleAdvance();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onComplete();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  if (!line) return null;

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col justify-between bg-[#03070c]/20 cursor-pointer"
      onClick={handleAdvance}
    >
      {/* Smooth Scene Transition Veil (fade or dramatic flash) */}
      <div
        className={`fixed inset-0 pointer-events-none transition-opacity duration-300 ${
          transitionVeil === 'fade'
            ? 'bg-[#03070c] opacity-85'
            : transitionVeil === 'flash'
              ? 'bg-[#00e5ff] opacity-40'
              : 'opacity-0'
        }`}
      />

      {/* Top Cinematic Letterbox Bar */}
      <div className="relative z-10 bg-[#04090f]/96 border-b border-[#00e5ff]/25 px-6 md:px-10 py-4 flex items-center justify-between">
        <div>
          <div className="text-[11px] font-mono-num text-[#00e5ff] tracking-widest">
            {missionSubtitle}
          </div>
          <div className="text-lg font-pixel text-[#eef6f8]">{missionTitle}</div>
        </div>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onComplete();
          }}
          className="px-3.5 py-2 text-xs font-mono-num text-[#9cb5c4] hover:text-white border border-[#00e5ff]/25 hover:border-[#00e5ff]/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
        >
          {t(locale, 'cutscene.skip')}
        </button>
      </div>

      {/* Bottom Cinematic Letterbox Dialogue Panel */}
      <div className="relative z-10 bg-[#04090f]/96 border-t border-[#ff2e88]/40 px-6 md:px-12 py-6">
        <div className="max-w-4xl mx-auto flex items-start gap-5 md:gap-7">
          <CharacterPortrait character={line.speaker} expression={line.expression} size={116} />

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-4 mb-1.5">
              <div className="text-sm font-pixel text-[#ffd166] tracking-wide">
                {line.speakerName}
              </div>
              <div className="text-xs font-mono-num text-[#6e8a9c]">
                {idx + 1} / {lines.length}
              </div>
            </div>

            {line.stageDirection && (
              <div className="text-xs italic text-[#00e5ff]/90 mb-2">
                {line.stageDirection}
              </div>
            )}

            {subtitlesEnabled ? (
              <p
                className={`leading-relaxed text-[#eef6f8] min-h-[3.5rem] ${
                  subtitleSize === 'large'
                    ? 'text-lg md:text-xl font-medium'
                    : 'text-base md:text-lg'
                }`}
              >
                {line.text.slice(0, charCount)}
              </p>
            ) : (
              <p className="text-xs font-mono-num text-[#6e8a9c] min-h-[2.2rem] italic">
                {t(locale, 'cutscene.subtitlesOffHint')}
              </p>
            )}

            <div className="mt-3 flex items-center justify-end text-xs font-mono-num text-[#ff2e88]">
              {isFinishedTyping
                ? idx + 1 < lines.length
                  ? t(locale, 'cutscene.continue')
                  : t(locale, 'cutscene.begin')
                : t(locale, 'cutscene.reveal')}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
```

### `src/components/ErrorBoundary.tsx` (121 lines)

```tsx
import React from 'react';
import { AlertTriangle, RotateCcw, ShieldAlert } from 'lucide-react';
import { SETTINGS_KEY } from '../game/save';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  stackPreview: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
    stackPreview: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected runtime fault in Marina Nights.',
      stackPreview: (error?.stack || '').split('\n').slice(0, 5).join('\n'),
    };
  }

  public componentDidCatch(error: Error): void {
    // Preserve save data intact; log error for developer inspection
    console.error('[Marina Nights] ErrorBoundary caught crash:', error);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleRecoverSafeMode = (): void => {
    try {
      // Force Canvas 2D fallback in case a WebGL context fault caused the crash
      const raw = localStorage.getItem(SETTINGS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({ ...parsed, rendererPreference: 'canvas2d', crtScanlines: false })
      );
    } catch {
      // ignore
    }
    window.location.reload();
  };

  private handleResetSettingsOnly = (): void => {
    try {
      localStorage.removeItem(SETTINGS_KEY);
    } catch {
      // ignore
    }
    window.location.reload();
  };

  public render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040a11] p-6 text-[#eef6f8]">
        <div className="w-full max-w-lg bg-[#0a1520] border border-[#ff2e88]/50 p-6 md:p-8 shadow-[0_0_48px_rgba(0,0,0,0.85)] space-y-5">
          <div className="flex items-center gap-3 text-[#ff2e88]">
            <ShieldAlert className="w-7 h-7 shrink-0" />
            <div>
              <div className="font-pixel text-base tracking-wide">SIGNAL LOST · CRASH RECOVERY</div>
              <div className="text-xs font-mono-num text-[#8aa4b5]">
                Your save slots and autosave were kept intact.
              </div>
            </div>
          </div>

          <div className="bg-[#050c14] border border-[#00e5ff]/20 p-3.5 text-xs font-mono-num text-[#cfe4ee] space-y-2">
            <div className="flex items-start gap-2 text-[#ffd166]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{this.state.message}</span>
            </div>
            {this.state.stackPreview && (
              <pre className="text-[10px] text-[#6d8a9c] overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {this.state.stackPreview}
              </pre>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex items-center gap-2 px-5 py-2.5 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-xs cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>RELOAD GAME</span>
            </button>
            <button
              type="button"
              onClick={this.handleRecoverSafeMode}
              className="px-4 py-2.5 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-xs cursor-pointer"
            >
              SAFE MODE (CANVAS 2D)
            </button>
            <button
              type="button"
              onClick={this.handleResetSettingsOnly}
              className="px-4 py-2.5 border border-[#00e5ff]/30 text-[#9cb5c4] hover:text-white text-xs font-semibold cursor-pointer"
            >
              Reset Settings Only
            </button>
          </div>
        </div>
      </div>
    );
  }
}
```

### `src/components/GameHud.tsx` (549 lines)

```tsx
import React, { useEffect, useState } from 'react';
import { Gamepad2, Map, Pause, Radio, Save, Volume2, VolumeX } from 'lucide-react';
import {
  AccessiblePalette,
  DEFAULT_KEY_BINDINGS,
  formatKeyLabel,
  getAccessiblePalette,
} from '../game/accessibility';
import { getTextSpeedConfig, t } from '../game/i18n';
import { GameSettings, HudSnapshot, WeaponId } from '../game/types';
import { BAY_EAST_X, ROADS, SEA_START_Y, WEAPONS } from '../game/worldData';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  settings?: GameSettings;
  onTogglePause: () => void;
  onToggleMap: () => void;
  onCycleRadio: () => void;
  onToggleMute: () => void;
  onSelectWeapon: (w: WeaponId) => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  settings,
  onTogglePause,
  onToggleMap,
  onCycleRadio,
  onToggleMute,
  onSelectWeapon,
}) => {
  const locale = settings?.locale ?? 'en';
  const subtitlesEnabled = settings?.subtitlesEnabled !== false;
  const subtitleSize = settings?.subtitleSize ?? 'normal';
  const textSpeed = settings?.textSpeed ?? 'normal';
  const reducedFlashing = Boolean(settings?.reducedFlashing);
  const palette = getAccessiblePalette(settings?.colorblindMode);
  const dodgeKeyLabel = formatKeyLabel(settings?.keyBindings?.dodge ?? DEFAULT_KEY_BINDINGS.dodge);
  // Animated ticking cash counter (GDD Section 2.1)
  const [displayCash, setDisplayCash] = useState(hud.cash);
  useEffect(() => {
    if (displayCash === hud.cash) return;
    const diff = hud.cash - displayCash;
    const step = Math.sign(diff) * Math.max(1, Math.ceil(Math.abs(diff) / 8));
    const timer = window.setTimeout(() => {
      setDisplayCash((prev) => {
        const next = prev + step;
        return (step > 0 && next >= hud.cash) || (step < 0 && next <= hud.cash) ? hud.cash : next;
      });
    }, 28);
    return () => window.clearTimeout(timer);
  }, [hud.cash, displayCash]);

  // Typewriter reveal whenever objective text changes (respects textSpeed option)
  const [typedObjective, setTypedObjective] = useState('');
  useEffect(() => {
    const full = hud.objectiveText ?? '';
    setTypedObjective('');
    if (!full) return;
    const cfg = getTextSpeedConfig(textSpeed);
    if (cfg.instant) {
      setTypedObjective(full);
      return;
    }
    let i = 0;
    const id = window.setInterval(() => {
      i += cfg.charsPerTick;
      setTypedObjective(full.slice(0, i));
      if (i >= full.length) window.clearInterval(id);
    }, cfg.intervalMs);
    return () => window.clearInterval(id);
  }, [hud.objectiveText, textSpeed]);

  const weaponInfo = WEAPONS[hud.weapon];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-5">
      {/* TOP ROW */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Mission Title + Radio Station Popup */}
        <div className="flex flex-col gap-2 max-w-sm">
          {hud.activeMissionTitle ? (
            <div className="bg-[#07111a]/88 border border-[#00e5ff]/25 px-3.5 py-2">
              <div className="flex items-center gap-2 text-[11px] font-mono-num text-[#00e5ff]">
                <span>{hud.activeMissionAct > 0 ? `ACT ${hud.activeMissionAct}` : 'SIDE JOB'}</span>
                <span aria-hidden="true">·</span>
                <span className="text-[#eef6f8] font-pixel">{hud.activeMissionTitle}</span>
              </div>
              <div className="flex items-center gap-3 mt-1 text-xs font-mono-num text-[#ffd166]">
                {hud.objectiveProgress && <span>{hud.objectiveProgress}</span>}
                {hud.timerSeconds !== null && (
                  <span className={hud.timerSeconds <= 15 ? 'text-[#ff3b5c] font-bold' : 'text-[#eef6f8]'}>
                    TIME {Math.floor(hud.timerSeconds / 60)}:{String(hud.timerSeconds % 60).padStart(2, '0')}
                  </span>
                )}
              </div>
              {hud.goldHint && (
                <div className="mt-1 text-[10px] font-mono-num text-[#9cb5c4]">
                  <span className="text-[#ffd166]">★ GOLD:</span> {hud.goldHint}
                </div>
              )}
            </div>
          ) : (
            <div className="bg-[#07111a]/80 border border-[#00e5ff]/20 px-3 py-1.5 text-xs font-mono-num text-[#9cb5c4]">
              FREE ROAM · {hud.completionPct ?? 0}% · {hud.reelsCount}/{hud.totalReels} REELS · {hud.jumpsCount}/{hud.totalJumps} JUMPS
            </div>
          )}

          {/* Quiet Autosave / Gamepad indicator row */}
          {((hud.autosavePulse ?? 0) > 0 || hud.gamepadConnected) && (
            <div className="flex items-center gap-2 text-[10px] font-mono-num">
              {(hud.autosavePulse ?? 0) > 0 && (
                <div className="flex items-center gap-1.5 bg-[#07111a]/90 border border-[#00e5ff]/35 px-2.5 py-1 text-[#00e5ff]">
                  <Save className="w-3 h-3" />
                  <span>AUTOSAVED</span>
                </div>
              )}
              {hud.gamepadConnected && (
                <div className="flex items-center gap-1.5 bg-[#07111a]/88 border border-[#ffd166]/35 px-2.5 py-1 text-[#ffd166]">
                  <Gamepad2 className="w-3 h-3" />
                  <span>GAMEPAD</span>
                </div>
              )}
            </div>
          )}

          {/* Radio Station Popup with vinyl/cassette SVG art */}
          {hud.radioPopupTimer > 0 && (
            <div className="flex items-center gap-3 bg-[#091420]/94 border border-[#ff2e88]/40 px-3 py-2 transition-opacity">
              <svg width="34" height="34" viewBox="0 0 36 36" className="shrink-0" aria-hidden="true">
                <rect width="36" height="36" rx="4" fill="#122233" />
                <circle cx="18" cy="18" r="12" fill="#071018" stroke={hud.radioStation.accent} strokeWidth="2" />
                <circle cx="18" cy="18" r="4" fill={hud.radioStation.accent} />
              </svg>
              <div className="min-w-0">
                <div className="text-xs font-pixel truncate" style={{ color: hud.radioStation.accent }}>
                  {hud.radioStation.name}
                </div>
                <div className="text-[11px] text-[#b4cad6] truncate">{hud.radioStation.host}</div>
              </div>
            </div>
          )}
        </div>

        {/* Top-Center: Boss Bar, Stealth Meter, VIP Health & Toast */}
        <div className="flex flex-col items-center gap-2">
          {hud.bossHpPct !== null && hud.bossName && (
            <div className="bg-[#07111a]/92 border border-[#ffd166]/55 px-4 py-2 min-w-[260px] md:min-w-[340px]">
              <div className="flex items-center justify-between gap-3 text-[11px] font-pixel text-[#ffd166] mb-1">
                <span>
                  {hud.bossName}
                  {hud.bossPhase ? ` · PHASE ${hud.bossPhase}` : ''}
                </span>
                <span className="font-mono-num">{hud.bossHpPct}%</span>
              </div>
              <div className="w-full h-2.5 bg-[#1b2936]">
                <div
                  className="h-full bg-[#ff2e88] transition-all duration-150"
                  style={{ width: `${hud.bossHpPct}%` }}
                />
              </div>
            </div>
          )}

          {hud.stealthAlertPct !== null && hud.stealthAlertPct !== undefined && (
            <div className="bg-[#07111a]/92 border border-[#00e5ff]/45 px-4 py-1.5 min-w-[220px]">
              <div className="flex items-center justify-between text-[10px] font-pixel mb-1">
                <span
                  style={{
                    color:
                      hud.stealthAlertPct >= 65
                        ? palette.stealthAlert
                        : hud.stealthAlertPct >= 25
                          ? palette.stealthWarn
                          : palette.stealthSafe,
                  }}
                >
                  {hud.stealthAlertPct >= 65
                    ? 'GUARD ALERT!'
                    : hud.stealthAlertPct >= 25
                      ? 'SUSPICIOUS'
                      : 'STEALTH · HIDDEN'}
                </span>
                <span className="font-mono-num text-[#eef6f8]">{hud.stealthAlertPct}%</span>
              </div>
              <div className="w-full h-1.5 bg-[#1b2936]">
                <div
                  className="h-full transition-all duration-100"
                  style={{
                    width: `${hud.stealthAlertPct}%`,
                    backgroundColor:
                      hud.stealthAlertPct >= 65
                        ? palette.stealthAlert
                        : hud.stealthAlertPct >= 25
                          ? palette.stealthWarn
                          : palette.stealthSafe,
                  }}
                />
              </div>
            </div>
          )}

          {hud.vipHpPct !== null && hud.vipHpPct !== undefined && hud.vipName && (
            <div
              className="bg-[#07111a]/92 border px-4 py-1.5 min-w-[240px]"
              style={{ borderColor: `${palette.ally}88` }}
            >
              <div
                className="flex items-center justify-between text-[10px] font-pixel mb-1"
                style={{ color: palette.ally }}
              >
                <span>ESCORT · {hud.vipName}</span>
                <span className="font-mono-num">{hud.vipHpPct}%</span>
              </div>
              <div className="w-full h-2 bg-[#1b2936]">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${hud.vipHpPct}%`,
                    backgroundColor: hud.vipHpPct < 35 ? palette.healthLow : palette.ally,
                  }}
                />
              </div>
            </div>
          )}

          {hud.toastText && (
            <div className="bg-[#08131e]/92 border border-[#ffd166]/45 px-4 py-1.5 text-xs font-pixel text-[#ffd166] tracking-wide">
              {hud.toastText}
            </div>
          )}
        </div>

        {/* Top-Right: Cash, Wanted Stars, Health/Armour, Weapon & Controls */}
        <div className="flex flex-col items-end gap-2">
          {/* Cash + Quick Action Buttons */}
          <div className="flex items-center gap-2">
            <div className="bg-[#07111a]/88 border border-[#ffd166]/35 px-3 py-1.5 font-mono-num text-sm md:text-base font-bold text-[#ffd166]">
              ₹{displayCash.toLocaleString('en-IN')}
            </div>

            <div className="flex items-center gap-1 pointer-events-auto">
              <button
                type="button"
                onClick={onCycleRadio}
                title="Cycle Radio Station (R)"
                className="p-2 bg-[#07111a]/88 hover:bg-[#122638] border border-[#00e5ff]/25 text-[#00e5ff] transition-colors cursor-pointer"
              >
                <Radio className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleMap}
                title="City Map (M)"
                className="p-2 bg-[#07111a]/88 hover:bg-[#122638] border border-[#00e5ff]/25 text-[#eef6f8] transition-colors cursor-pointer"
              >
                <Map className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                title="Mute / Unmute"
                className="p-2 bg-[#07111a]/88 hover:bg-[#122638] border border-[#00e5ff]/25 text-[#eef6f8] transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4 text-[#ff2e88]" /> : <Volume2 className="w-4 h-4 text-[#00e5ff]" />}
              </button>
              <button
                type="button"
                onClick={onTogglePause}
                title="Pause / Mission Log (Esc)"
                className="p-2 bg-[#07111a]/88 hover:bg-[#122638] border border-[#00e5ff]/25 text-[#eef6f8] transition-colors cursor-pointer"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Health & Armour bars with explicit numeric readouts */}
          <div className="bg-[#07111a]/88 border border-[#00e5ff]/20 px-3 py-2 w-52 space-y-1.5">
            <div>
              <div className="flex justify-between text-[11px] font-mono-num text-[#eef6f8] mb-0.5">
                <span>HP</span>
                <span>
                  {hud.health}/{hud.maxHealth}
                </span>
              </div>
              <div className="w-full h-2 bg-[#1a2936]">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${Math.max(0, (hud.health / hud.maxHealth) * 100)}%`,
                    backgroundColor: hud.health < 30 ? palette.healthLow : palette.health,
                  }}
                />
              </div>
            </div>
            <div>
              <div className="flex justify-between text-[11px] font-mono-num text-[#9cb5c4] mb-0.5">
                <span>ARMOUR</span>
                <span>
                  {hud.armour}/{hud.maxArmour}
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#1a2936]">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${Math.max(0, (hud.armour / hud.maxArmour) * 100)}%`,
                    backgroundColor: palette.armour,
                  }}
                />
              </div>
            </div>
          </div>

          {/* Wanted Stars (flashing red & blue, or calm steady highlight when reducedFlashing is enabled) */}
          {hud.wantedLevel > 0 && (
            <div className="flex items-center gap-1.5 bg-[#07111a]/90 border border-[#ff3b5c]/45 px-2.5 py-1">
              {[1, 2, 3, 4, 5].map((star) => {
                const active = star <= hud.wantedLevel;
                return (
                  <span
                    key={star}
                    className={`text-base leading-none ${
                      active && !reducedFlashing ? 'animate-siren' : ''
                    }`}
                    style={
                      !active
                        ? { color: '#253746' }
                        : reducedFlashing
                          ? { color: palette.wantedSteady }
                          : undefined
                    }
                  >
                    ★
                  </span>
                );
              })}
            </div>
          )}

          {/* Weapon Selector OR Vehicle Speedometer */}
          {hud.inVehicle ? (
            <div className="bg-[#07111a]/88 border border-[#00e5ff]/25 px-3 py-1.5 text-right">
              <div className="text-[11px] font-pixel text-[#00e5ff]">{hud.vehicleName}</div>
              <div className="flex items-center justify-end gap-3 text-xs font-mono-num mt-0.5">
                <span className="text-[#eef6f8] font-bold">{hud.vehicleSpeedKmh} KM/H</span>
                <span className="text-[#8aa4b5]">HULL {hud.vehicleHpPct}%</span>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-end gap-1.5">
              <div className="flex flex-wrap justify-end items-center gap-1 max-w-xs pointer-events-auto bg-[#07111a]/88 border border-[#00e5ff]/20 p-1">
                {hud.unlockedWeapons.map((wid, idx) => {
                  const active = hud.weapon === wid;
                  return (
                    <button
                      key={wid}
                      type="button"
                      onClick={() => onSelectWeapon(wid)}
                      className={`px-2 py-1 text-[11px] font-mono-num transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-[#ff2e88] text-white font-bold'
                          : 'text-[#8aa4b5] hover:text-white'
                      }`}
                    >
                      {idx + 1}:{WEAPONS[wid].name.split(' ')[0]}
                    </button>
                  );
                })}
              </div>
              <div className="bg-[#07111a]/84 border border-[#00e5ff]/20 px-2.5 py-1 flex items-center gap-2 text-[10px] font-mono-num text-[#9cb5c4]">
                <span>ROLL [{dodgeKeyLabel}/RMB]</span>
                <div className="w-12 h-1.5 bg-[#1a2936]">
                  <div
                    className="h-full transition-all duration-100"
                    style={{
                      width: `${Math.round((1 - (hud.dodgeCooldownPct ?? 0)) * 100)}%`,
                      backgroundColor: (hud.dodgeCooldownPct ?? 0) <= 0.02 ? palette.armour : palette.gold,
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM ROW: Circular Minimap (left) + Typewriter Mission Banner (center) */}
      <div className="flex items-end justify-between gap-4">
        {/* Circular Minimap with District Name (GDD Section 2.1) */}
        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <div className="relative w-36 h-36 md:w-40 md:h-40 rounded-full overflow-hidden border-2 border-[#00e5ff]/60 bg-[#06131f] shadow-[0_0_24px_rgba(0,229,255,0.2)]">
            <CircularMinimap hud={hud} palette={palette} />
          </div>
          <div className="bg-[#07111a]/90 border border-[#00e5ff]/25 px-3 py-0.5 text-[11px] font-pixel text-[#00e5ff] tracking-wide">
            {hud.districtLabel}
          </div>
        </div>

        {/* Bottom-Centre Live Subtitles + Mission Text with Typewriter Effect + Prompt */}
        <div className="flex-1 flex flex-col items-center gap-2 max-w-2xl mx-auto mb-1">
          {subtitlesEnabled && hud.subtitleText && (
            <div className="w-full bg-[#040b12]/90 border-l-2 border-[#ffd166] px-4 py-2 text-center">
              {hud.subtitleSpeaker && (
                <span className="font-pixel text-[11px] text-[#ffd166] mr-2">
                  {hud.subtitleSpeaker}:
                </span>
              )}
              <span
                className={`text-[#eef6f8] ${
                  subtitleSize === 'large' ? 'text-base md:text-lg' : 'text-xs md:text-sm'
                }`}
              >
                {hud.subtitleText}
              </span>
            </div>
          )}

          {hud.nearbyPrompt && (
            <div className="bg-[#07111a]/90 border border-[#ffd166]/45 px-3.5 py-1 text-xs font-mono-num text-[#ffd166]">
              {hud.nearbyPrompt}
            </div>
          )}

          {typedObjective && (
            <div className="w-full bg-[#060f18]/92 border-t-2 border-[#00e5ff] px-5 py-2.5 text-center">
              <p className="text-sm md:text-[15px] font-medium text-[#eef6f8] tracking-wide">
                {typedObjective}
              </p>
            </div>
          )}
        </div>

        {/* Right balance spacer showing active weapon, clock, weather & radio freq quietly */}
        <div className="hidden md:flex flex-col items-end justify-end w-44 text-right text-[11px] font-mono-num text-[#8aa4b5]">
          <div style={{ color: weaponInfo.color }}>{weaponInfo.name}</div>
          <div>{hud.radioStation.freq} · {hud.radioStation.name}</div>
          {hud.clockLabel && hud.weatherLabel && (
            <div className="text-[#6d8a9c]">
              {hud.clockLabel} · {hud.weatherLabel} · {t(locale, 'hud.hp')} {hud.health}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const CircularMinimap: React.FC<{ hud: HudSnapshot; palette: AccessiblePalette }> = ({
  hud,
  palette,
}) => {
  // Zoomed local view centered on the player (radius ~950 world units)
  const scale = 0.082;
  const cx = 80;
  const cy = 80;

  const toMapX = (wx: number) => cx + (wx - hud.playerX) * scale;
  const toMapY = (wy: number) => cy + (wy - hud.playerY) * scale;

  // Clamp waypoint to rim if outside minimap circle
  let wpPin: { x: number; y: number } | null = null;
  if (hud.waypointX !== null && hud.waypointY !== null) {
    const dx = (hud.waypointX - hud.playerX) * scale;
    const dy = (hud.waypointY - hud.playerY) * scale;
    const dist = Math.hypot(dx, dy);
    const maxR = 68;
    if (dist > maxR) {
      wpPin = { x: cx + (dx / dist) * maxR, y: cy + (dy / dist) * maxR };
    } else {
      wpPin = { x: cx + dx, y: cy + dy };
    }
  }

  return (
    <svg viewBox="0 0 160 160" className="w-full h-full">
      {/* Sea background */}
      <rect width="160" height="160" fill="#071b29" />
      {/* Land mass */}
      <rect
        x={toMapX(180)}
        y={toMapY(250)}
        width={(BAY_EAST_X - 180) * scale}
        height={(SEA_START_Y - 250) * scale}
        fill="#122534"
      />
      {/* Roads */}
      {ROADS.map((r, i) => (
        <rect
          key={i}
          x={toMapX(r.x)}
          y={toMapY(r.y)}
          width={Math.max(2, r.w * scale)}
          height={Math.max(2, r.h * scale)}
          fill="#2d4759"
        />
      ))}

      {/* Blips (enemies, police, allies, reels) using accessible colourblind palette */}
      {hud.minimapBlips.map((b, idx) => {
        const bx = toMapX(b.x);
        const by = toMapY(b.y);
        if (Math.hypot(bx - cx, by - cy) > 74) return null;
        const fill =
          b.kind === 'enemy'
            ? palette.enemy
            : b.kind === 'police'
              ? palette.police
              : b.kind === 'ally'
                ? palette.ally
                : palette.target;
        return <circle key={idx} cx={bx} cy={by} r={b.kind === 'reel' ? 2.2 : 3.2} fill={fill} />;
      })}

      {/* Mission / Custom Waypoint */}
      {wpPin && (
        <g>
          <circle
            cx={wpPin.x}
            cy={wpPin.y}
            r="6.5"
            fill={hud.activeMissionTitle ? palette.waypointMission : palette.waypointCustom}
            fillOpacity="0.28"
          />
          <circle
            cx={wpPin.x}
            cy={wpPin.y}
            r="3.8"
            fill={hud.activeMissionTitle ? palette.waypointMission : palette.waypointCustom}
          />
        </g>
      )}

      {/* Player directional arrow at center */}
      <g transform={`translate(${cx}, ${cy}) rotate(${(hud.playerAngle * 180) / Math.PI})`}>
        <polygon points="7,0 -5,-4.5 -3,0 -5,4.5" fill="#ffffff" stroke="#06131f" strokeWidth="1" />
      </g>

      {/* North compass tick */}
      <text x="80" y="13" textAnchor="middle" fill="#8aa4b5" fontSize="8" fontFamily="JetBrains Mono, monospace">
        N
      </text>
    </svg>
  );
};
```

### `src/components/LoadingScreen.tsx` (39 lines)

```tsx
import React from 'react';
import { AssetPreloadProgress } from '../game/assets';

interface LoadingScreenProps {
  progress: AssetPreloadProgress;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ progress }) => {
  const pct = Math.max(4, Math.min(100, Math.round(progress.percent)));

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#040a11] px-6 text-center">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-mono-num tracking-[0.28em] uppercase text-[#00e5ff]">
            NEON MONSOON · 1987
          </p>
          <h1 className="font-pixel text-3xl md:text-4xl tracking-wider text-[#e6f1f5]">
            MARINA <span className="text-[#ff2e88]">NIGHTS</span>
          </h1>
        </div>

        <div className="space-y-2.5 text-left">
          <div className="flex items-center justify-between text-xs font-mono-num">
            <span className="text-[#8fa6b5] truncate pr-3">{progress.stage}</span>
            <span className="text-[#00e5ff] shrink-0">{pct}%</span>
          </div>
          <div className="w-full h-2.5 bg-[#0e1e2b] border border-[#00e5ff]/30 overflow-hidden">
            <div
              className="h-full bg-[#ff2e88] transition-all duration-150"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
```

### `src/components/PauseModal.tsx` (1279 lines)

```tsx
import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Gamepad2,
  HardDrive,
  Lock,
  MapPin,
  Play,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  COLORBLIND_LABELS,
  CONTROL_ACTION_LABELS,
  CONTROL_ACTION_ORDER,
  DEFAULT_KEY_BINDINGS,
  formatKeyLabel,
  normalizeKeyName,
} from '../game/accessibility';
import { getDistrictLabel, getDistrictSubtitle, LOCALE_LABELS, t } from '../game/i18n';
import { MAIN_MISSIONS, SIDE_MISSIONS } from '../game/missions';
import { computeCompletionStats, exportSlotJson } from '../game/save';
import {
  ColorblindMode,
  ControlAction,
  GameSettings,
  HudSnapshot,
  LocaleId,
  MissionData,
  SaveSlotId,
  SaveSlotMetadata,
  SaveState,
  TextSpeed,
  TouchControlsMode,
} from '../game/types';
import {
  BAY_EAST_X,
  BUILDINGS,
  DISTRICT_LABELS,
  DISTRICT_SPLIT_X,
  DISTRICT_SPLIT_Y,
  FILM_REELS,
  LANDMARKS,
  ROADS,
  SEA_START_Y,
  SHOPS,
  STUNT_RAMPS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../game/worldData';

export type PauseTab = 'map' | 'missions' | 'controls' | 'saves' | 'settings';

interface PauseModalProps {
  initialTab: PauseTab;
  hud: HudSnapshot;
  save: SaveState;
  settings: GameSettings;
  activeSlotId: SaveSlotId;
  saveSlots: SaveSlotMetadata[];
  onClose: () => void;
  onStartMission: (mission: MissionData) => void;
  onFreeRoam: () => void;
  onSetCustomWaypoint: (pt: { x: number; y: number } | null) => void;
  onUpdateSettings: (next: GameSettings) => void;
  onSaveToSlot: (slotId: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onImportSlot: (slotId: SaveSlotId, rawJson: string) => boolean;
  onResetSave: () => void;
  onReturnTitle: () => void;
}

const ACT_TITLES: Record<number, string> = {
  1: 'Act 1 — Released (Harbour Row)',
  2: 'Act 2 — Rising (Film Street & Old Town)',
  3: 'Act 3 — Cracks (Port & Industrial)',
  4: 'Act 4 — War (Old Town & Marina Hills)',
  5: 'Act 5 — Last Broadcast (Whole City)',
};

export const PauseModal: React.FC<PauseModalProps> = ({
  initialTab,
  hud,
  save,
  settings,
  activeSlotId,
  saveSlots,
  onClose,
  onStartMission,
  onFreeRoam,
  onSetCustomWaypoint,
  onUpdateSettings,
  onSaveToSlot,
  onLoadSlot,
  onDeleteSlot,
  onImportSlot,
  onResetSave,
  onReturnTitle,
}) => {
  const [tab, setTab] = useState<PauseTab>(initialTab);
  const [missionFilter, setMissionFilter] = useState<'main' | 'side'>('main');
  const [listeningAction, setListeningAction] = useState<ControlAction | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [importTargetSlot, setImportTargetSlot] = useState<SaveSlotId | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Key rebinding capture or Escape to close pause modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (listeningAction) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setListeningAction(null);
          return;
        }
        const normalized = normalizeKeyName(e.key);
        const current = settings.keyBindings ?? DEFAULT_KEY_BINDINGS;
        onUpdateSettings({
          ...settings,
          keyBindings: {
            ...current,
            [listeningAction]: normalized,
          },
        });
        setListeningAction(null);
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listeningAction, settings, onUpdateSettings, onClose]);

  const handleMapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    const wx = Math.max(150, Math.min(BAY_EAST_X - 40, rx * WORLD_WIDTH));
    const wy = Math.max(160, Math.min(WORLD_HEIGHT - 120, ry * WORLD_HEIGHT));
    onSetCustomWaypoint({ x: wx, y: wy });
  };

  const locale = settings.locale ?? 'en';
  const completedCount = save.completedMissionIds.length;
  const goldEligibleCount = MAIN_MISSIONS.filter((m) => Boolean(m.goldCriteria)).length;
  const completion = computeCompletionStats(save, {
    storyTotal: MAIN_MISSIONS.length,
    sideTotal: SIDE_MISSIONS.length,
    reelsTotal: FILM_REELS.length,
    jumpsTotal: STUNT_RAMPS.length,
    goldTotal: goldEligibleCount,
  });

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 md:p-8 bg-[#030810]/85">
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-[#0a1520] border border-[#00e5ff]/30 shadow-[0_0_48px_rgba(0,0,0,0.75)]">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-[#00e5ff]/20">
          <div>
            <div className="font-pixel text-lg text-[#eef6f8] tracking-wide">MARINA NIGHTS</div>
            <div className="text-xs font-mono-num text-[#8aa4b5]">
              {t(locale, 'pause.complete', { pct: completion.totalPct })} · {completedCount}/25 Story · ₹{save.cash.toLocaleString('en-IN')} · {save.collectedReels.length}/{hud.totalReels} Reels
            </div>
          </div>

          {/* Functional Segmented Tab Bar */}
          <div className="flex flex-wrap items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
            <button
              type="button"
              onClick={() => setTab('missions')}
              className={`px-3 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'missions' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              {t(locale, 'pause.tabMissions')}
            </button>
            <button
              type="button"
              onClick={() => setTab('map')}
              className={`px-3 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'map' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              {t(locale, 'pause.tabMap')}
            </button>
            <button
              type="button"
              onClick={() => setTab('controls')}
              className={`px-3 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'controls' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              CONTROLS
            </button>
            <button
              type="button"
              onClick={() => setTab('saves')}
              className={`px-3 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'saves' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              SAVES
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`px-3 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'settings' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              {t(locale, 'pause.tabSettings')}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {t(locale, 'pause.resume')}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close pause menu"
              className="p-2 text-[#8aa4b5] hover:text-white transition-colors cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Modal Body */}
        <div className="flex-1 overflow-y-auto mn-scroll p-6">
          {/* ================= FULL CITY MAP ================= */}
          {tab === 'map' && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <div className="lg:col-span-2 flex flex-col gap-3">
                <div className="flex items-center justify-between text-xs text-[#9cb5c4]">
                  <span>Click anywhere on the map to set a golden GPS waypoint</span>
                  {hud.customWaypoint && (
                    <button
                      type="button"
                      onClick={() => onSetCustomWaypoint(null)}
                      className="text-[#ffd166] hover:underline cursor-pointer"
                    >
                      Clear Waypoint
                    </button>
                  )}
                </div>

                <div className="border border-[#00e5ff]/30 bg-[#061521] overflow-hidden">
                  <svg
                    viewBox={`0 0 ${WORLD_WIDTH} ${WORLD_HEIGHT}`}
                    className="w-full h-auto cursor-crosshair block"
                    onClick={handleMapClick}
                  >
                    {/* Marina Bay water */}
                    <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill="#061724" />
                    {/* Land mass */}
                    <rect x={120} y={140} width={BAY_EAST_X - 120} height={SEA_START_Y - 140} fill="#10212e" />

                    {/* District subtle color zones */}
                    <rect x={120} y={140} width={DISTRICT_SPLIT_X - 120} height={DISTRICT_SPLIT_Y - 140} fill="#ff9e3d" fillOpacity="0.06" />
                    <rect x={DISTRICT_SPLIT_X} y={140} width={BAY_EAST_X - DISTRICT_SPLIT_X} height={DISTRICT_SPLIT_Y - 140} fill="#ff2e88" fillOpacity="0.07" />
                    <rect x={120} y={DISTRICT_SPLIT_Y} width={DISTRICT_SPLIT_X - 120} height={SEA_START_Y - DISTRICT_SPLIT_Y} fill="#00e5ff" fillOpacity="0.05" />
                    <rect x={DISTRICT_SPLIT_X} y={DISTRICT_SPLIT_Y} width={BAY_EAST_X - DISTRICT_SPLIT_X} height={SEA_START_Y - DISTRICT_SPLIT_Y} fill="#ffd166" fillOpacity="0.05" />

                    {/* Roads */}
                    {ROADS.map((r, i) => (
                      <rect key={i} x={r.x} y={r.y} width={r.w} height={r.h} fill="#243a4a" />
                    ))}

                    {/* Buildings */}
                    {BUILDINGS.map((b) => (
                      <rect
                        key={b.id}
                        x={b.x}
                        y={b.y}
                        width={b.w}
                        height={b.h}
                        fill={b.isLandmark ? '#2b475d' : '#182b3a'}
                        stroke={b.isLandmark ? '#00e5ff' : 'none'}
                        strokeOpacity={0.35}
                        strokeWidth={6}
                      />
                    ))}

                    {/* District watermarks */}
                    <text x={(120 + DISTRICT_SPLIT_X) / 2} y={(140 + DISTRICT_SPLIT_Y) / 2} fill="#ff9e3d" fillOpacity="0.65" fontSize="128" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      OLD TOWN
                    </text>
                    <text x={(DISTRICT_SPLIT_X + BAY_EAST_X) / 2} y={(140 + DISTRICT_SPLIT_Y) / 2} fill="#ff2e88" fillOpacity="0.65" fontSize="128" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      FILM STREET
                    </text>
                    <text x={(120 + DISTRICT_SPLIT_X) / 2} y={(DISTRICT_SPLIT_Y + SEA_START_Y) / 2} fill="#00e5ff" fillOpacity="0.65" fontSize="128" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      HARBOUR ROW
                    </text>
                    <text x={(DISTRICT_SPLIT_X + BAY_EAST_X) / 2} y={(DISTRICT_SPLIT_Y + SEA_START_Y) / 2} fill="#ffd166" fillOpacity="0.65" fontSize="128" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      MARINA HILLS
                    </text>
                    <text x={BAY_EAST_X / 2} y={SEA_START_Y + 420} fill="#38bdf8" fillOpacity="0.55" fontSize="110" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      MARINA BAY
                    </text>

                    {/* Key Landmarks */}
                    {Object.values(LANDMARKS)
                      .filter((lm) => lm.icon)
                      .map((lm) => (
                        <g key={lm.id}>
                          <circle cx={lm.x} cy={lm.y} r="36" fill="#07111a" stroke="#00e5ff" strokeWidth="8" />
                          <circle cx={lm.x} cy={lm.y} r="14" fill="#eef6f8" />
                        </g>
                      ))}

                    {/* Shops & Safehouse Diamond Pins */}
                    {SHOPS.map((shop) => (
                      <g key={shop.id}>
                        <polygon
                          points={`${shop.x},${shop.y - 54} ${shop.x + 54},${shop.y} ${shop.x},${shop.y + 54} ${shop.x - 54},${shop.y}`}
                          fill="#07111a"
                          stroke={shop.accent}
                          strokeWidth="12"
                        />
                        <circle cx={shop.x} cy={shop.y} r="16" fill={shop.accent} />
                      </g>
                    ))}

                    {/* Active Objective Waypoint */}
                    {hud.waypointX !== null && hud.waypointY !== null && (
                      <g>
                        <circle
                          cx={hud.waypointX}
                          cy={hud.waypointY}
                          r="92"
                          fill={hud.activeMissionTitle ? '#00e5ff' : '#ffd166'}
                          fillOpacity="0.28"
                        />
                        <circle
                          cx={hud.waypointX}
                          cy={hud.waypointY}
                          r="42"
                          fill={hud.activeMissionTitle ? '#00e5ff' : '#ffd166'}
                        />
                      </g>
                    )}

                    {/* Player Position */}
                    <circle cx={hud.playerX} cy={hud.playerY} r="54" fill="#ff2e88" stroke="#ffffff" strokeWidth="16" />
                  </svg>
                </div>
              </div>

              {/* Right Column: District Guide & Quick Landmarks */}
              <div className="space-y-5">
                <div>
                  <h3 className="font-pixel text-xs text-[#00e5ff] mb-3">{t(locale, 'pause.fourDistricts')}</h3>
                  <div className="space-y-3 text-sm">
                    {(['harbour_row', 'old_town', 'film_street', 'marina_hills'] as const).map((d) => (
                      <div key={d} className="pb-2.5 border-b border-[#00e5ff]/10">
                        <div className="font-semibold text-[#eef6f8]">{getDistrictLabel(locale, d)}</div>
                        <div className="text-xs text-[#8aa4b5]">{getDistrictSubtitle(locale, d)}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-pixel text-xs text-[#ff2e88] mb-2">SHOPS &amp; SAFEHOUSE</h3>
                  <div className="grid grid-cols-1 gap-1.5">
                    {SHOPS.map((shop) => (
                      <button
                        key={shop.id}
                        type="button"
                        onClick={() => onSetCustomWaypoint({ x: shop.x, y: shop.y })}
                        className="flex items-center justify-between px-3 py-1.5 text-xs text-left bg-[#0d1c2b] hover:bg-[#142b40] text-[#cfe4ee] transition-colors cursor-pointer"
                      >
                        <span className="truncate">{shop.name}</span>
                        <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: shop.accent }} />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-pixel text-xs text-[#ffd166] mb-2">QUICK GPS PINS</h3>
                  <div className="grid grid-cols-1 gap-1.5">
                    {['marina_hospital', 'police_depot', 'radio_marina', 'regal_cinema', 'neon_lotus', 'sundari_dock', 'lighthouse', 'zafar_fort', 'commissioner_villa'].map(
                      (key) => {
                        const lm = LANDMARKS[key];
                        if (!lm) return null;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => onSetCustomWaypoint({ x: lm.x, y: lm.y })}
                            className="flex items-center justify-between px-3 py-1.5 text-xs text-left bg-[#0d1c2b] hover:bg-[#142b40] text-[#cfe4ee] transition-colors cursor-pointer"
                          >
                            <span className="truncate">{lm.name}</span>
                            <MapPin className="w-3.5 h-3.5 text-[#ffd166] shrink-0" />
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ================= MISSION LOG (25 MAIN + SIDE ACTIVITIES) ================= */}
          {tab === 'missions' && (
            <div className="space-y-5">
              {/* City Completion Tracker */}
              <div className="bg-[#08131f] border border-[#00e5ff]/25 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-pixel text-xs text-[#00e5ff]">MARINA COMPLETION TRACKER</div>
                    <div className="text-[11px] text-[#8aa4b5]">
                      Story 40% · Side Activities 15% · Film Reels 15% · Stunt Jumps 15% · Gold Medals 15%
                    </div>
                  </div>
                  <div className="font-mono-num text-2xl font-bold text-[#ffd166]">
                    {completion.totalPct}%
                  </div>
                </div>
                <div className="w-full h-2 bg-[#142332]">
                  <div
                    className="h-full bg-[#00e5ff] transition-all duration-300"
                    style={{ width: `${completion.totalPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs font-mono-num">
                  {[
                    { label: 'STORY', done: completion.storyDone, total: completion.storyTotal, color: '#ff2e88' },
                    { label: 'SIDE JOBS', done: completion.sideDone, total: completion.sideTotal, color: '#00e5ff' },
                    { label: 'FILM REELS', done: completion.reelsDone, total: completion.reelsTotal, color: '#ffd166' },
                    { label: 'STUNT JUMPS', done: completion.jumpsDone, total: completion.jumpsTotal, color: '#ff9e3d' },
                    { label: 'GOLD MEDALS', done: completion.goldDone, total: completion.goldTotal, color: '#10b981' },
                  ].map((stat) => (
                    <div key={stat.label} className="bg-[#0d1c2b] border border-white/5 px-2.5 py-2">
                      <div className="flex items-center justify-between text-[10px] text-[#8aa4b5]">
                        <span>{stat.label}</span>
                        <span className="text-[#eef6f8]">
                          {stat.done}/{stat.total}
                        </span>
                      </div>
                      <div className="w-full h-1 bg-[#18293a] mt-1.5">
                        <div
                          className="h-full"
                          style={{
                            width: `${Math.min(100, (stat.done / Math.max(1, stat.total)) * 100)}%`,
                            backgroundColor: stat.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                  <button
                    type="button"
                    onClick={() => setMissionFilter('main')}
                    className={`px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      missionFilter === 'main' ? 'bg-[#00e5ff] text-[#04101a]' : 'text-[#8aa4b5] hover:text-white'
                    }`}
                  >
                    Story Campaign (25)
                  </button>
                  <button
                    type="button"
                    onClick={() => setMissionFilter('side')}
                    className={`px-3.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      missionFilter === 'side' ? 'bg-[#00e5ff] text-[#04101a]' : 'text-[#8aa4b5] hover:text-white'
                    }`}
                  >
                    Side Activities ({SIDE_MISSIONS.length})
                  </button>
                </div>

                <div className="flex items-center gap-3">
                  <label className="flex items-center gap-2 text-xs text-[#9cb5c4] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={settings.sandboxUnlockAll}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, sandboxUnlockAll: e.target.checked })
                      }
                      className="accent-[#ff2e88]"
                    />
                    <span>Unlock All 25 Chapters (Chapter Select)</span>
                  </label>
                  <button
                    type="button"
                    onClick={onFreeRoam}
                    className="px-3 py-1.5 text-xs font-semibold border border-[#00e5ff]/35 text-[#00e5ff] hover:bg-[#00e5ff]/10 transition-colors cursor-pointer"
                  >
                    Switch to Free Roam
                  </button>
                </div>
              </div>

              {missionFilter === 'main' ? (
                <div className="space-y-6">
                  {[1, 2, 3, 4, 5].map((actNum) => {
                    const actMissions = MAIN_MISSIONS.filter((m) => m.act === actNum);
                    return (
                      <div key={actNum}>
                        <h3 className="font-pixel text-xs text-[#ffd166] mb-3 pb-1.5 border-b border-[#00e5ff]/15">
                          {ACT_TITLES[actNum]}
                        </h3>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          {actMissions.map((m) => {
                            const done = save.completedMissionIds.includes(m.id);
                            const gold = (save.goldMedalMissionIds ?? []).includes(m.id);
                            const unlocked =
                              settings.sandboxUnlockAll ||
                              m.number <= save.currentMissionIndex + 1 ||
                              done;
                            return (
                              <div
                                key={m.id}
                                className={`flex items-center justify-between gap-3 px-4 py-3 border transition-colors ${
                                  unlocked
                                    ? 'bg-[#0e1c2b] border-[#00e5ff]/20 hover:border-[#00e5ff]/55'
                                    : 'bg-[#081019] border-white/5 opacity-55'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2 text-sm font-semibold text-[#eef6f8]">
                                    <span className="font-mono-num text-xs text-[#00e5ff]">
                                      {String(m.number).padStart(2, '0')}.
                                    </span>
                                    <span className="truncate">{m.title}</span>
                                    {done && <Check className="w-4 h-4 text-[#10b981] shrink-0" />}
                                    {gold && (
                                      <span
                                        title="Gold Medal Earned"
                                        className="text-xs font-mono-num text-[#ffd166] shrink-0"
                                      >
                                        ★
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-[#8aa4b5] mt-0.5 truncate">
                                    {DISTRICT_LABELS[m.district]} · Reward ₹{m.rewardCash.toLocaleString('en-IN')}
                                    {m.goldCriteria && !gold ? ` · Gold: ${m.goldCriteria.description}` : ''}
                                  </div>
                                </div>

                                {unlocked ? (
                                  <button
                                    type="button"
                                    onClick={() => onStartMission(m)}
                                    className="flex items-center gap-1.5 px-3 py-1.5 bg-[#ff2e88] hover:bg-[#ff4796] text-white text-xs font-pixel cursor-pointer shrink-0 whitespace-nowrap"
                                  >
                                    <Play className="w-3 h-3" />
                                    <span>{done ? 'Replay' : 'Play'}</span>
                                  </button>
                                ) : (
                                  <Lock className="w-4 h-4 text-[#4c6475] shrink-0" />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {SIDE_MISSIONS.map((m) => {
                    const sideDone = (save.completedSideIds ?? []).includes(m.id);
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 px-4 py-3.5 bg-[#0e1c2b] border border-[#00e5ff]/20 hover:border-[#ffd166]/55 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-semibold text-[#eef6f8]">
                            <span className="truncate">{m.title}</span>
                            {sideDone && <Check className="w-4 h-4 text-[#10b981] shrink-0" />}
                          </div>
                          <div className="text-xs text-[#8aa4b5] mt-0.5">
                            {m.subtitle} · ₹{m.rewardCash.toLocaleString('en-IN')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onStartMission(m)}
                          className="flex items-center gap-1.5 px-3.5 py-2 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] text-xs font-pixel cursor-pointer shrink-0 whitespace-nowrap"
                        >
                          <Play className="w-3 h-3" />
                          <span>{sideDone ? 'Replay' : 'Start'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= CONTROLS (KEY REBINDING, GAMEPAD & TOUCH) ================= */}
          {tab === 'controls' && (
            <div className="space-y-6">
              {/* Gamepad & Touch Device Row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#08131f] border border-[#00e5ff]/25 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-pixel text-xs text-[#00e5ff]">
                      <Gamepad2 className="w-4 h-4" />
                      <span>GAMEPAD SUPPORT</span>
                    </div>
                    <span
                      className={`text-[11px] font-mono-num ${
                        hud.gamepadConnected ? 'text-[#10b981]' : 'text-[#8aa4b5]'
                      }`}
                    >
                      {hud.gamepadConnected ? 'CONNECTED' : 'STANDBY'}
                    </span>
                  </div>
                  <div className="text-xs text-[#9cb5c4] leading-relaxed">
                    Left Stick / D-Pad: Move &amp; Steer · Right Stick: Aim · RT: Fire / Gas · LT: Brake ·
                    X: Enter / Interact · B: Roll / Drift · Y: Weapon · RB: Radio · LB: Horn · Start: Pause
                  </div>
                </div>

                <div className="bg-[#08131f] border border-[#00e5ff]/25 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="font-pixel text-xs text-[#00e5ff]">MOBILE TOUCH CONTROLS</div>
                    <div className="text-xs text-[#8aa4b5] mt-1">
                      Virtual thumbstick and action buttons (Auto detects touch screens)
                    </div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20 self-start">
                    {(['auto', 'on', 'off'] as TouchControlsMode[]).map((tm) => (
                      <button
                        key={tm}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, touchControls: tm })}
                        className={`px-3 py-1 text-xs uppercase cursor-pointer ${
                          (settings.touchControls ?? 'auto') === tm
                            ? 'bg-[#00e5ff] text-[#04101a] font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {tm}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Keyboard Rebinding List */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-pixel text-xs text-[#ffd166]">KEYBOARD REBINDING</h3>
                    <div className="text-xs text-[#8aa4b5]">
                      Click any binding and press a new key (Esc cancels). Arrow keys remain active as movement backup.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        keyBindings: { ...DEFAULT_KEY_BINDINGS },
                      })
                    }
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#00e5ff]/30 text-[#00e5ff] hover:bg-[#00e5ff]/10 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Default Keys</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {CONTROL_ACTION_ORDER.map((action) => {
                    const meta = CONTROL_ACTION_LABELS[action];
                    const bindings = settings.keyBindings ?? DEFAULT_KEY_BINDINGS;
                    const isListening = listeningAction === action;
                    return (
                      <div
                        key={action}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 border ${
                          isListening
                            ? 'bg-[#1a132b] border-[#ff2e88]'
                            : 'bg-[#0d1c2b] border-[#00e5ff]/15'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#eef6f8]">{meta.label}</div>
                          <div className="text-[11px] text-[#7e98aa] truncate">{meta.hint}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setListeningAction(isListening ? null : action)}
                          className={`px-3 py-1.5 text-xs font-mono-num min-w-[82px] text-center cursor-pointer shrink-0 ${
                            isListening
                              ? 'bg-[#ff2e88] text-white'
                              : 'bg-[#060f18] border border-[#00e5ff]/35 text-[#00e5ff] hover:border-[#00e5ff]'
                          }`}
                        >
                          {isListening ? 'PRESS KEY...' : formatKeyLabel(bindings[action])}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ================= MULTIPLE SAVE SLOTS & MIGRATIONS ================= */}
          {tab === 'saves' && (
            <div className="max-w-3xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-pixel text-xs text-[#00e5ff]">SAVE SLOTS &amp; AUTOSAVE</h3>
                  <div className="text-xs text-[#8aa4b5]">
                    Versioned Schema v3 with automatic legacy migration and periodic 45s autosave.
                  </div>
                </div>
                {saveNotice && (
                  <div className="text-xs font-mono-num text-[#ffd166] bg-[#08131f] border border-[#ffd166]/40 px-3 py-1">
                    {saveNotice}
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                {saveSlots.map((slot) => {
                  const isActive = slot.slotId === activeSlotId;
                  return (
                    <div
                      key={slot.slotId}
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 border ${
                        isActive
                          ? 'bg-[#102336] border-[#00e5ff]/55'
                          : 'bg-[#08131f] border-[#00e5ff]/18'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-pixel text-[#eef6f8]">
                          <HardDrive className="w-3.5 h-3.5 text-[#00e5ff]" />
                          <span>{slot.label.toUpperCase()}</span>
                          {isActive && (
                            <span className="text-[10px] font-mono-num text-[#00e5ff]">ACTIVE</span>
                          )}
                          {slot.isAutosave && (
                            <span className="text-[10px] font-mono-num text-[#ffd166]">AUTO</span>
                          )}
                          {!slot.isEmpty && (
                            <span className="text-[10px] font-mono-num text-[#6d8a9c]">
                              v{slot.version}
                            </span>
                          )}
                        </div>
                        {slot.isEmpty ? (
                          <div className="text-xs font-mono-num text-[#6d8a9c] mt-1">
                            Empty slot
                          </div>
                        ) : (
                          <div className="text-xs font-mono-num text-[#9cb5c4] mt-1">
                            {slot.completedMissions}/25 Story · ₹{slot.cash.toLocaleString('en-IN')} ·{' '}
                            {slot.completionPct}% ·{' '}
                            {slot.savedAt ? new Date(slot.savedAt).toLocaleString() : 'Saved'}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {!slot.isAutosave && (
                          <button
                            type="button"
                            onClick={() => {
                              onSaveToSlot(slot.slotId);
                              setSaveNotice(`Saved progress to ${slot.label}.`);
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-[11px] cursor-pointer"
                          >
                            <Save className="w-3 h-3" />
                            <span>SAVE</span>
                          </button>
                        )}
                        {!slot.isEmpty && (
                          <button
                            type="button"
                            onClick={() => {
                              onLoadSlot(slot.slotId);
                              setSaveNotice(`Loaded ${slot.label}.`);
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-[11px] cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>LOAD</span>
                          </button>
                        )}
                        {!slot.isEmpty && (
                          <button
                            type="button"
                            title="Copy JSON Backup"
                            onClick={() => {
                              const json = exportSlotJson(slot.slotId);
                              if (navigator.clipboard?.writeText) {
                                void navigator.clipboard.writeText(json);
                                setSaveNotice(`Copied ${slot.label} JSON backup to clipboard.`);
                              } else {
                                setImportTargetSlot(slot.slotId);
                                setImportText(json);
                              }
                            }}
                            className="p-1.5 border border-[#00e5ff]/30 text-[#00e5ff] hover:bg-[#00e5ff]/10 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!slot.isAutosave && (
                          <button
                            type="button"
                            title="Import JSON into Slot"
                            onClick={() => {
                              setImportTargetSlot(slot.slotId);
                              setImportText('');
                            }}
                            className="p-1.5 border border-[#ffd166]/35 text-[#ffd166] hover:bg-[#ffd166]/10 cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!slot.isEmpty && (
                          <button
                            type="button"
                            title="Delete Slot"
                            onClick={() => {
                              onDeleteSlot(slot.slotId);
                              setSaveNotice(`Deleted ${slot.label}.`);
                            }}
                            className="p-1.5 border border-[#ff3b5c]/35 text-[#ff3b5c] hover:bg-[#ff3b5c]/15 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {importTargetSlot && (
                <div className="bg-[#060f18] border border-[#ffd166]/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-pixel text-[#ffd166]">
                    <span>IMPORT SAVE JSON INTO {importTargetSlot.toUpperCase()}</span>
                    <button
                      type="button"
                      onClick={() => setImportTargetSlot(null)}
                      className="text-[#8aa4b5] hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <textarea
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    rows={4}
                    placeholder="Paste exported Marina Nights save JSON (v1/v2/v3 supported)..."
                    className="w-full bg-[#040a11] border border-[#00e5ff]/25 p-2.5 text-xs font-mono-num text-[#eef6f8] focus:outline-none focus:border-[#00e5ff]"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setImportTargetSlot(null)}
                      className="px-3 py-1.5 text-xs text-[#8aa4b5] hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const ok = onImportSlot(importTargetSlot, importText);
                        setSaveNotice(
                          ok
                            ? `Imported and migrated save into ${importTargetSlot.toUpperCase()}.`
                            : 'Invalid save JSON — please verify the pasted backup.'
                        );
                        if (ok) {
                          setImportTargetSlot(null);
                          setImportText('');
                        }
                      }}
                      className="px-4 py-1.5 bg-[#00e5ff] text-[#04101a] font-pixel text-xs cursor-pointer"
                    >
                      IMPORT &amp; MIGRATE
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= SETTINGS ================= */}
          {tab === 'settings' && (
            <div className="max-w-2xl space-y-6">
              <div className="space-y-4">
                <h3 className="font-pixel text-xs text-[#00e5ff]">VISUAL &amp; ACCESSIBILITY</h3>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">CRT Broadcast Shader</div>
                    <div className="text-xs text-[#8aa4b5]">
                      1987 scanlines, phosphor curvature &amp; vignette ({hud.rendererKind === 'webgl' ? 'WebGL GLSL' : 'CSS fallback'})
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, crtScanlines: !settings.crtScanlines })
                    }
                    className={`px-4 py-1.5 text-xs font-pixel cursor-pointer ${
                      settings.crtScanlines
                        ? 'bg-[#00e5ff] text-[#04101a]'
                        : 'bg-[#122233] text-[#9cb5c4]'
                    }`}
                  >
                    {settings.crtScanlines ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">Screen Shake</div>
                    <div className="text-xs text-[#8aa4b5]">
                      Camera impact shake on crashes, explosions, gunfire &amp; cutscenes
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        screenShake: settings.screenShake === false ? true : false,
                      })
                    }
                    className={`px-4 py-1.5 text-xs font-pixel cursor-pointer ${
                      settings.screenShake !== false
                        ? 'bg-[#00e5ff] text-[#04101a]'
                        : 'bg-[#122233] text-[#9cb5c4]'
                    }`}
                  >
                    {settings.screenShake !== false ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">Reduced Flashing (Police Strobes)</div>
                    <div className="text-xs text-[#8aa4b5]">
                      Replaces rapid red/blue siren strobes, neon flicker &amp; cutscene flashes with calm steady light
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        reducedFlashing: !settings.reducedFlashing,
                      })
                    }
                    className={`px-4 py-1.5 text-xs font-pixel cursor-pointer ${
                      settings.reducedFlashing
                        ? 'bg-[#00e5ff] text-[#04101a]'
                        : 'bg-[#122233] text-[#9cb5c4]'
                    }`}
                  >
                    {settings.reducedFlashing ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">Colourblind-Safe Palette</div>
                    <div className="text-xs text-[#8aa4b5]">
                      {COLORBLIND_LABELS[settings.colorblindMode ?? 'none'].desc}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                    {(['none', 'deuteranopia', 'protanopia', 'tritanopia'] as ColorblindMode[]).map(
                      (cb) => (
                        <button
                          key={cb}
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, colorblindMode: cb })}
                          className={`px-2.5 py-1 text-xs cursor-pointer ${
                            (settings.colorblindMode ?? 'none') === cb
                              ? 'bg-[#ff2e88] text-white font-semibold'
                              : 'text-[#8aa4b5] hover:text-white'
                          }`}
                        >
                          {COLORBLIND_LABELS[cb].label}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">Graphics Renderer</div>
                    <div className="text-xs text-[#8aa4b5]">
                      Active: {hud.rendererKind === 'webgl' ? 'PixiJS WebGL (Hardware)' : 'Canvas 2D (Fallback)'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                    {(['webgl', 'canvas2d'] as const).map((pref) => (
                      <button
                        key={pref}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, rendererPreference: pref })}
                        className={`px-3 py-1 text-xs cursor-pointer ${
                          (settings.rendererPreference ?? 'webgl') === pref
                            ? 'bg-[#00e5ff] text-[#04101a] font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {pref === 'webgl' ? 'WebGL' : 'Canvas 2D'}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">Monsoon Rain Intensity</div>
                    <div className="text-xs text-[#8aa4b5]">Adjusts weather cycle bias &amp; rain audio</div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                    {(['light', 'monsoon', 'storm'] as const).map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, rainIntensity: lvl })}
                        className={`px-3 py-1 text-xs capitalize cursor-pointer ${
                          settings.rainIntensity === lvl
                            ? 'bg-[#ff2e88] text-white font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-4">
                <h3 className="font-pixel text-xs text-[#00e5ff]">AUDIO MIXER &amp; RADIO</h3>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">Master Audio</div>
                    <div className="text-xs text-[#8aa4b5]">Rain ambience, engine, gunfire, and radio</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, muted: !settings.muted })}
                    className={`px-4 py-1.5 text-xs font-pixel cursor-pointer ${
                      !settings.muted
                        ? 'bg-[#00e5ff] text-[#04101a]'
                        : 'bg-[#122233] text-[#ff2e88]'
                    }`}
                  >
                    {settings.muted ? 'MUTED' : 'ACTIVE'}
                  </button>
                </div>

                {/* Volume Sliders: Master, Music, SFX, Radio */}
                {(
                  [
                    { key: 'masterVolume', label: 'Master Volume', fallback: 0.85 },
                    { key: 'musicVolume', label: 'Adaptive Music Volume', fallback: 0.75 },
                    { key: 'sfxVolume', label: 'SFX & Ambience Volume', fallback: 0.9 },
                    { key: 'radioVolume', label: 'FM Radio Volume', fallback: 0.8 },
                  ] as const
                ).map((slider) => {
                  const val = Math.round(((settings[slider.key] ?? slider.fallback) as number) * 100);
                  return (
                    <div
                      key={slider.key}
                      className="flex items-center justify-between gap-4 py-1.5 border-b border-[#00e5ff]/10"
                    >
                      <span className="text-xs font-semibold text-[#cfe4ee] w-44">
                        {slider.label}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={val}
                        aria-label={slider.label}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            [slider.key]: Number(e.target.value) / 100,
                          })
                        }
                        className="flex-1 accent-[#00e5ff] cursor-pointer"
                      />
                      <span className="text-xs font-mono-num text-[#00e5ff] w-10 text-right">
                        {val}%
                      </span>
                    </div>
                  );
                })}

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">{t(locale, 'settings.radioMusic')}</div>
                    <div className="text-xs text-[#8aa4b5]">Press R in-game to switch stations (auto-layers calm/tension/chase)</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({ ...settings, radioEnabled: !settings.radioEnabled })
                    }
                    className={`px-4 py-1.5 text-xs font-pixel cursor-pointer ${
                      settings.radioEnabled
                        ? 'bg-[#00e5ff] text-[#04101a]'
                        : 'bg-[#122233] text-[#9cb5c4]'
                    }`}
                  >
                    {settings.radioEnabled ? t(locale, 'settings.on') : t(locale, 'settings.off')}
                  </button>
                </div>
              </div>

              {/* STORY, SUBTITLES & LANGUAGE */}
              <div className="space-y-4">
                <h3 className="font-pixel text-xs text-[#00e5ff]">{t(locale, 'settings.storyHeader')}</h3>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">{t(locale, 'settings.subtitlesTitle')}</div>
                    <div className="text-xs text-[#8aa4b5]">{t(locale, 'settings.subtitlesDesc')}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        subtitlesEnabled: settings.subtitlesEnabled === false ? true : false,
                      })
                    }
                    className={`px-4 py-1.5 text-xs font-pixel cursor-pointer ${
                      settings.subtitlesEnabled !== false
                        ? 'bg-[#00e5ff] text-[#04101a]'
                        : 'bg-[#122233] text-[#9cb5c4]'
                    }`}
                  >
                    {settings.subtitlesEnabled !== false ? t(locale, 'settings.on') : t(locale, 'settings.off')}
                  </button>
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">{t(locale, 'settings.subtitleSizeTitle')}</div>
                    <div className="text-xs text-[#8aa4b5]">{t(locale, 'settings.subtitleSizeDesc')}</div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                    {(['normal', 'large'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, subtitleSize: sz })}
                        className={`px-3 py-1 text-xs capitalize cursor-pointer ${
                          (settings.subtitleSize ?? 'normal') === sz
                            ? 'bg-[#00e5ff] text-[#04101a] font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">{t(locale, 'settings.textSpeedTitle')}</div>
                    <div className="text-xs text-[#8aa4b5]">{t(locale, 'settings.textSpeedDesc')}</div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                    {(['slow', 'normal', 'fast', 'instant'] as TextSpeed[]).map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, textSpeed: spd })}
                        className={`px-2.5 py-1 text-xs capitalize cursor-pointer ${
                          (settings.textSpeed ?? 'normal') === spd
                            ? 'bg-[#ff2e88] text-white font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {spd}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">{t(locale, 'settings.languageTitle')}</div>
                    <div className="text-xs text-[#8aa4b5]">{t(locale, 'settings.languageDesc')}</div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20 shrink-0">
                    {(['en', 'ta', 'hi'] as LocaleId[]).map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, locale: loc })}
                        className={`px-2.5 py-1 text-xs cursor-pointer whitespace-nowrap ${
                          locale === loc
                            ? 'bg-[#00e5ff] text-[#04101a] font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {LOCALE_LABELS[loc].split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#00e5ff]/15">
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="px-4 py-2 text-xs font-semibold border border-[#00e5ff]/30 text-[#eef6f8] hover:bg-[#122638] cursor-pointer"
                >
                  {t(locale, 'settings.returnTitle')}
                </button>
                <button
                  type="button"
                  onClick={onResetSave}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#ff3b5c] hover:bg-[#ff3b5c]/10 border border-[#ff3b5c]/35 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t(locale, 'settings.resetSave')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
```

### `src/components/ResultOverlays.tsx` (274 lines)

```tsx
import React, { useEffect, useState } from 'react';
import { t } from '../game/i18n';
import { LocaleId, MissionData } from '../game/types';
import { WEAPONS } from '../game/worldData';

interface MissionPassedProps {
  mission: MissionData;
  cashEarned: number;
  goldEarned?: boolean;
  locale?: LocaleId;
  hasNextMission: boolean;
  onNextMission: () => void;
  onFreeRoam: () => void;
}

export const MissionPassedOverlay: React.FC<MissionPassedProps> = ({
  mission,
  cashEarned,
  goldEarned,
  locale = 'en',
  hasNextMission,
  onNextMission,
  onFreeRoam,
}) => {
  const [tally, setTally] = useState(0);

  useEffect(() => {
    setTally(0);
    const id = window.setInterval(() => {
      setTally((prev) => {
        const next = prev + Math.max(25, Math.ceil(cashEarned / 22));
        if (next >= cashEarned) {
          window.clearInterval(id);
          return cashEarned;
        }
        return next;
      });
    }, 30);
    return () => window.clearInterval(id);
  }, [cashEarned]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (hasNextMission) onNextMission();
        else onFreeRoam();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasNextMission, onNextMission, onFreeRoam]);

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-[#030810]/80">
      <div className="w-full max-w-md bg-[#0a1520] border border-[#ffd166]/55 p-8 text-center shadow-[0_0_50px_rgba(255,209,102,0.18)]">
        <div className="text-xs font-mono-num text-[#00e5ff] tracking-widest mb-2">
          {mission.isSide
            ? t(locale, 'result.sideComplete')
            : t(locale, 'result.missionOf', { num: mission.number })}
        </div>
        <h2 className="font-pixel text-2xl md:text-3xl text-[#ffd166] tracking-wider mb-1">
          {t(locale, 'result.missionPassed')}
        </h2>
        <div className="text-sm text-[#cfe4ee] mb-6">{mission.title}</div>

        <div className="py-4 my-4 border-y border-[#00e5ff]/20 space-y-2">
          <div className="text-xs font-mono-num text-[#8aa4b5]">{t(locale, 'result.rewardTally')}</div>
          <div className="font-mono-num text-3xl font-bold text-[#ffd166]">
            +₹{tally.toLocaleString('en-IN')}
          </div>
          {goldEarned ? (
            <div className="text-xs font-pixel text-[#ffd166] bg-[#ffd166]/12 border border-[#ffd166]/40 py-1.5 px-3 inline-block">
              {t(locale, 'result.goldEarned')}
            </div>
          ) : mission.goldCriteria ? (
            <div className="text-[11px] font-mono-num text-[#8aa4b5] pt-1">
              {t(locale, 'result.goldTarget', { desc: mission.goldCriteria.description })}
            </div>
          ) : null}
          {mission.unlocksWeapon && (
            <div className="text-xs font-pixel text-[#00e5ff] pt-1">
              {t(locale, 'result.weaponUnlocked', { name: WEAPONS[mission.unlocksWeapon].name })}
            </div>
          )}
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 mt-6">
          {hasNextMission && (
            <button
              type="button"
              onClick={onNextMission}
              className="w-full sm:w-auto px-6 py-3 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-xs cursor-pointer whitespace-nowrap"
            >
              {t(locale, 'result.nextMission')}
            </button>
          )}
          <button
            type="button"
            onClick={onFreeRoam}
            className="w-full sm:w-auto px-6 py-3 bg-[#122334] hover:bg-[#1a324a] border border-[#00e5ff]/35 text-[#eef6f8] font-pixel text-xs cursor-pointer whitespace-nowrap"
          >
            {t(locale, 'result.continueFreeRoam')}
          </button>
        </div>
      </div>
    </div>
  );
};

interface DownOverlayProps {
  kind: 'WASTED' | 'BUSTED' | 'MISSION_FAILED';
  failReason?: string | null;
  locale?: LocaleId;
  hasActiveMission: boolean;
  hasCheckpoint?: boolean;
  onRetryCheckpoint?: () => void;
  onRetryMission: () => void;
  onRespawnRecovery: () => void;
}

export const PlayerDownOverlay: React.FC<DownOverlayProps> = ({
  kind,
  failReason,
  locale = 'en',
  hasActiveMission,
  hasCheckpoint,
  onRetryCheckpoint,
  onRetryMission,
  onRespawnRecovery,
}) => {
  const accent =
    kind === 'WASTED' ? '#ff3b5c' : kind === 'BUSTED' ? '#38bdf8' : '#ff9e3d';
  const heading = kind === 'MISSION_FAILED' ? t(locale, 'result.missionFailed') : kind;

  const fallbackText =
    kind === 'WASTED'
      ? t(locale, 'result.wastedDesc')
      : kind === 'BUSTED'
        ? t(locale, 'result.bustedDesc')
        : t(locale, 'result.failedDefault');

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-[#03050a]/88">
      <div
        className="w-full max-w-lg bg-[#09121c] p-8 text-center border"
        style={{ borderColor: `${accent}80` }}
      >
        <h2
          className="font-pixel text-3xl md:text-4xl tracking-widest mb-3"
          style={{ color: accent }}
        >
          {heading}
        </h2>
        <p className="text-sm text-[#dbeaf2] mb-2">
          {failReason || fallbackText}
        </p>
        {failReason && kind !== 'MISSION_FAILED' && (
          <p className="text-xs text-[#8aa4b5] mb-6">{fallbackText}</p>
        )}
        {(!failReason || kind === 'MISSION_FAILED') && <div className="mb-6" />}

        <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3">
          {hasCheckpoint && onRetryCheckpoint && (
            <button
              type="button"
              onClick={onRetryCheckpoint}
              className="w-full sm:w-auto px-6 py-3 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-xs cursor-pointer whitespace-nowrap"
            >
              {t(locale, 'result.retryCheckpoint')}
            </button>
          )}
          {hasActiveMission && (
            <button
              type="button"
              onClick={onRetryMission}
              className="w-full sm:w-auto px-6 py-3 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-xs cursor-pointer whitespace-nowrap"
            >
              {hasCheckpoint ? t(locale, 'result.restartMission') : t(locale, 'result.retryMission')}
            </button>
          )}
          <button
            type="button"
            onClick={onRespawnRecovery}
            className="w-full sm:w-auto px-6 py-3 bg-[#122334] hover:bg-[#1a324a] border border-[#00e5ff]/35 text-[#eef6f8] font-pixel text-xs cursor-pointer whitespace-nowrap"
          >
            {kind === 'WASTED'
              ? t(locale, 'result.wakeHospital')
              : kind === 'BUSTED'
                ? t(locale, 'result.releasePolice')
                : t(locale, 'result.returnFreeRoam')}
          </button>
        </div>
      </div>
    </div>
  );
};

interface FinaleOverlayProps {
  choice: 'drive_out' | 'stay_rebuild' | undefined;
  totalCash: number;
  onSelectChoice: (choice: 'drive_out' | 'stay_rebuild') => void;
  onContinueFreeRoam: () => void;
}

export const FinaleOverlay: React.FC<FinaleOverlayProps> = ({
  choice,
  totalCash,
  onSelectChoice,
  onContinueFreeRoam,
}) => {
  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-gradient-to-b from-[#2b152d]/95 via-[#5c2a30]/92 to-[#07111a]/96">
      <div className="w-full max-w-2xl bg-[#09121c]/92 border border-[#ffd166]/50 p-8 md:p-10 text-center">
        <div className="text-xs font-mono-num text-[#ffd166] tracking-[0.22em] mb-2">
          DAWN OVER MARINA BAY · CANONICAL ENDING
        </div>
        <h2 className="font-pixel text-3xl text-[#eef6f8] mb-3">
          THE LAST BROADCAST
        </h2>
        <p className="text-sm md:text-base leading-relaxed text-[#cfe4ee] max-w-lg mx-auto mb-6">
          Meena’s voice carries across every harbour crane, tea stall, and sea-front veranda on Radio Marina 98.4. By sunrise, Commissioner Naidu is in custody and Rathnavel’s empire is gone.
        </p>

        {!choice ? (
          <div className="space-y-4">
            <div className="text-xs font-pixel text-[#00e5ff]">CHOOSE KAI&apos;S EPILOGUE</div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <button
                type="button"
                onClick={() => onSelectChoice('drive_out')}
                className="p-4 bg-[#102030] hover:bg-[#173047] border border-[#ffd166]/45 text-left transition-colors cursor-pointer"
              >
                <div className="font-pixel text-xs text-[#ffd166] mb-1">DRIVE INTO THE DAWN</div>
                <div className="text-xs text-[#b4cad6]">
                  Take the coastal highway south with Gears’ coupe and leave the docks behind for good.
                </div>
              </button>
              <button
                type="button"
                onClick={() => onSelectChoice('stay_rebuild')}
                className="p-4 bg-[#102030] hover:bg-[#173047] border border-[#00e5ff]/45 text-left transition-colors cursor-pointer"
              >
                <div className="font-pixel text-xs text-[#00e5ff] mb-1">STAY &amp; REBUILD MARINA</div>
                <div className="text-xs text-[#b4cad6]">
                  Keep the wrench turning at Gears’ Garage and protect Radio Marina as the port wakes up free.
                </div>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <div className="p-4 bg-[#0f1f2e] border border-[#00e5ff]/30 text-sm text-[#eef6f8]">
              {choice === 'drive_out'
                ? 'Kai turns onto the sunlit coast highway, Radio Marina humming softly through the speakers as the lighthouse shrinks in the mirror.'
                : 'Kai parks outside Gears’ Garage as fishermen open Harbour Row. For the first time in six years, Marina belongs to its people.'}
            </div>
            <div className="text-xs font-mono-num text-[#ffd166]">
              FINAL BANKROLL: ₹{totalCash.toLocaleString('en-IN')} · ALL 25 MISSIONS COMPLETE
            </div>
            <button
              type="button"
              onClick={onContinueFreeRoam}
              className="px-7 py-3 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-xs cursor-pointer"
            >
              Return to Marina (Free Roam)
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
```

### `src/components/ShopModal.tsx` (469 lines)

```tsx
import React, { useEffect } from 'react';
import { Car, Check, Shield, Shirt, Sparkles, Wrench, X, Save, Crosshair } from 'lucide-react';
import { KaiOutfitId, ShopEntrance, VehicleKind, WeaponId } from '../game/types';
import { VEHICLE_SPECS } from '../game/worldData';

export interface ShopViewState {
  cash: number;
  hp: number;
  maxHp: number;
  armour: number;
  maxArmour: number;
  wantedLevel: number;
  unlockedWeapons: WeaponId[];
  storedVehicles: VehicleKind[];
  ownedOutfits: KaiOutfitId[];
  equippedOutfit: KaiOutfitId;
  activeVehicle: {
    kind: VehicleKind;
    name: string;
    hpPct: number;
    tiresPopped: boolean;
    turboTuned: boolean;
  } | null;
}

interface ShopModalProps {
  shop: ShopEntrance;
  state: ShopViewState;
  onClose: () => void;
  onSafehouseSave: () => void;
  onStoreVehicle: () => void;
  onRetrieveVehicle: (kind: VehicleKind) => void;
  onBuyWeaponItem: (
    item: 'pipe' | 'pistol' | 'smg' | 'shotgun' | 'molotov' | 'grenade' | 'armour' | 'medkit'
  ) => void;
  onGarageService: (service: 'repair' | 'respray' | 'turbo') => void;
  onSelectOutfit: (outfitId: KaiOutfitId, cost: number) => void;
}

const WEAPON_CATALOG: Array<{
  id: 'pipe' | 'pistol' | 'smg' | 'shotgun' | 'molotov' | 'grenade' | 'armour' | 'medkit';
  name: string;
  desc: string;
  cost: number;
  weaponId?: WeaponId;
}> = [
  { id: 'pipe', name: 'Iron Dock Pipe', desc: 'Heavy close-range melee hitter', cost: 150, weaponId: 'pipe' },
  { id: 'pistol', name: '9mm Service Pistol', desc: 'Reliable semi-auto sidearm', cost: 450, weaponId: 'pistol' },
  { id: 'shotgun', name: 'Dockyard Pump Shotgun', desc: '6-pellet close-quarters street clearer', cost: 850, weaponId: 'shotgun' },
  { id: 'smg', name: 'Port SMG', desc: 'High-fire-rate rapid street sweeper', cost: 1100, weaponId: 'smg' },
  { id: 'molotov', name: 'Kerosene Molotov', desc: 'Thrown incendiary bottle leaving burning puddles', cost: 350, weaponId: 'molotov' },
  { id: 'grenade', name: 'Harbour Frag Grenade', desc: 'Bouncing timed explosive with wide blast radius', cost: 500, weaponId: 'grenade' },
  { id: 'armour', name: 'Kevlar Street Vest', desc: 'Restores Armour to 100%', cost: 250 },
  { id: 'medkit', name: 'Monsoon Medkit', desc: 'Restores Health to 100%', cost: 120 },
];

const OUTFIT_CATALOG: Array<{
  id: KaiOutfitId;
  name: string;
  desc: string;
  cost: number;
  swatches: [string, string, string];
}> = [
  {
    id: 'kai',
    name: 'Harbour Cyan Jacket',
    desc: 'Kai’s signature 1987 coastal windbreaker',
    cost: 0,
    swatches: ['#00e5ff', '#00a3c4', '#16283b'],
  },
  {
    id: 'kai_pink',
    name: 'Film Street Neon',
    desc: 'Hot-pink marquee jacket & midnight denim',
    cost: 300,
    swatches: ['#ff2e88', '#b81d68', '#23163b'],
  },
  {
    id: 'kai_amber',
    name: 'Sunset Monsoon Gold',
    desc: 'Warm streetlamp amber blazer for Marina Hills',
    cost: 350,
    swatches: ['#ffd166', '#ff9e3d', '#16283b'],
  },
  {
    id: 'kai_stealth',
    name: 'Midnight Dock Stealth',
    desc: 'Low-profile slate tactical coat for night runs',
    cost: 500,
    swatches: ['#506c85', '#2a4159', '#09111c'],
  },
];

export const ShopModal: React.FC<ShopModalProps> = ({
  shop,
  state,
  onClose,
  onSafehouseSave,
  onStoreVehicle,
  onRetrieveVehicle,
  onBuyWeaponItem,
  onGarageService,
  onSelectOutfit,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key.toLowerCase() === 'f') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const HeaderIcon =
    shop.kind === 'safehouse'
      ? Save
      : shop.kind === 'weapon'
        ? Crosshair
        : shop.kind === 'garage'
          ? Wrench
          : Shirt;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#030810]/85">
      <div
        className="w-full max-w-2xl bg-[#0a1520] border shadow-[0_0_50px_rgba(0,0,0,0.8)] flex flex-col max-h-[86vh]"
        style={{ borderColor: `${shop.accent}70` }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between gap-4 px-6 py-4 border-b"
          style={{ borderColor: `${shop.accent}35` }}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className="w-10 h-10 flex items-center justify-center border shrink-0"
              style={{ borderColor: shop.accent, backgroundColor: `${shop.accent}18`, color: shop.accent }}
            >
              <HeaderIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="font-pixel text-base md:text-lg text-[#eef6f8] truncate">{shop.name}</div>
              <div className="text-xs text-[#8aa4b5] truncate">{shop.subtitle}</div>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            <div className="text-right">
              <div className="text-[10px] font-mono-num text-[#8aa4b5] uppercase">Cash</div>
              <div className="font-mono-num text-base font-bold text-[#ffd166]">
                ₹{state.cash.toLocaleString('en-IN')}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Leave shop"
              className="p-2 text-[#8aa4b5] hover:text-white cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto mn-scroll space-y-5">
          {/* ================= SAFEHOUSE ================= */}
          {shop.kind === 'safehouse' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4 p-4 bg-[#0f1f2e] border border-[#00e5ff]/25">
                <div>
                  <div className="font-pixel text-xs text-[#00e5ff] mb-1">REST &amp; SAVE PROGRESS</div>
                  <div className="text-xs text-[#9cb5c4]">
                    Saves bankroll, missions, garage rides, restores Health to 100%, and cools off police heat.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onSafehouseSave}
                  className="px-5 py-2.5 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-xs cursor-pointer whitespace-nowrap"
                >
                  Save &amp; Rest
                </button>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <div className="font-pixel text-xs text-[#ffd166]">
                    GARAGE STORAGE ({state.storedVehicles.length}/4 SLOTS)
                  </div>
                  {state.activeVehicle && (
                    <button
                      type="button"
                      onClick={onStoreVehicle}
                      className="flex items-center gap-1.5 px-3.5 py-1.5 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-[11px] cursor-pointer whitespace-nowrap"
                    >
                      <Car className="w-3.5 h-3.5" />
                      <span>Store {state.activeVehicle.name}</span>
                    </button>
                  )}
                </div>

                {!state.activeVehicle && (
                  <div className="text-xs text-[#8aa4b5]">
                    Drive or park any vehicle near Gears’ Garage entrance to store it in your bay.
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {state.storedVehicles.map((kind, idx) => {
                    const spec = VEHICLE_SPECS[kind];
                    return (
                      <div
                        key={`${kind}-${idx}`}
                        className="flex items-center justify-between gap-3 p-3.5 bg-[#0e1c2b] border border-[#00e5ff]/20"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-[#eef6f8] truncate">{spec.name}</div>
                          <div className="text-[11px] font-mono-num text-[#8aa4b5]">
                            TOP {Math.round(spec.maxSpeed * 0.28)} KM/H · HP {spec.maxHp}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRetrieveVehicle(kind)}
                          className="px-3 py-1.5 bg-[#122638] hover:bg-[#1a3750] border border-[#00e5ff]/35 text-[#00e5ff] font-pixel text-[11px] cursor-pointer whitespace-nowrap"
                        >
                          Roll Out
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </>
          )}

          {/* ================= WEAPON SHOP ================= */}
          {shop.kind === 'weapon' && (
            <div className="space-y-2.5">
              <div className="text-xs text-[#9cb5c4] mb-3 flex items-center gap-4">
                <span>
                  HP: <strong className="text-[#eef6f8]">{state.hp}/{state.maxHp}</strong>
                </span>
                <span>
                  ARMOUR: <strong className="text-[#00e5ff]">{state.armour}/{state.maxArmour}</strong>
                </span>
              </div>
              {WEAPON_CATALOG.map((item) => {
                const owned = item.weaponId ? state.unlockedWeapons.includes(item.weaponId) : false;
                const fullStat =
                  (item.id === 'armour' && state.armour >= state.maxArmour) ||
                  (item.id === 'medkit' && state.hp >= state.maxHp);
                const canAfford = state.cash >= item.cost;
                const disabled = owned || fullStat || !canAfford;

                return (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-4 p-3.5 bg-[#0e1c2b] border border-[#ff2e88]/20"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#eef6f8]">{item.name}</div>
                      <div className="text-xs text-[#8aa4b5]">{item.desc}</div>
                    </div>
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => onBuyWeaponItem(item.id)}
                      className={`px-4 py-2 font-pixel text-xs whitespace-nowrap shrink-0 ${
                        owned || fullStat
                          ? 'bg-[#122334] text-[#10b981] cursor-default'
                          : canAfford
                            ? 'bg-[#ff2e88] hover:bg-[#ff4796] text-white cursor-pointer'
                            : 'bg-[#12202d] text-[#536c7d] cursor-not-allowed'
                      }`}
                    >
                      {owned ? 'OWNED' : fullStat ? 'FULL' : `₹${item.cost}`}
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* ================= GARAGE MOD SHOP ================= */}
          {shop.kind === 'garage' && (
            <div className="space-y-4">
              {!state.activeVehicle ? (
                <div className="p-6 text-center bg-[#0e1c2b] border border-[#ff9e3d]/30 text-sm text-[#9cb5c4]">
                  Drive or park a vehicle outside Marina Custom Garage to repair tires, respray plates, or install Gears’ Turbo Tune.
                </div>
              ) : (
                <>
                  <div className="p-4 bg-[#0f1f2e] border border-[#ff9e3d]/30 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="font-pixel text-xs text-[#ff9e3d]">{state.activeVehicle.name}</div>
                      <div className="text-xs text-[#9cb5c4] mt-1">
                        Body Integrity: <strong className="text-[#eef6f8]">{state.activeVehicle.hpPct}%</strong>
                        {state.activeVehicle.tiresPopped && (
                          <span className="ml-2 text-[#ff3b5c] font-semibold">· TIRES PUNCTURED</span>
                        )}
                        {state.activeVehicle.turboTuned && (
                          <span className="ml-2 text-[#00e5ff] font-semibold">· TURBO TUNED</span>
                        )}
                      </div>
                    </div>
                    {state.wantedLevel > 0 && (
                      <div className="text-xs font-mono-num text-[#ff2e88]">
                        WANTED ★{state.wantedLevel}
                      </div>
                    )}
                  </div>

                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-4 p-3.5 bg-[#0e1c2b] border border-[#ff9e3d]/20">
                      <div>
                        <div className="text-sm font-semibold text-[#eef6f8] flex items-center gap-1.5">
                          <Wrench className="w-4 h-4 text-[#ff9e3d]" />
                          <span>Full Body Repair &amp; Fresh Tires</span>
                        </div>
                        <div className="text-xs text-[#8aa4b5]">Restores 100% hull HP and replaces spike-punctured tires</div>
                      </div>
                      <button
                        type="button"
                        disabled={state.cash < 120}
                        onClick={() => onGarageService('repair')}
                        className={`px-4 py-2 font-pixel text-xs whitespace-nowrap ${
                          state.cash >= 120
                            ? 'bg-[#ff9e3d] hover:bg-[#ffb05c] text-[#04101a] cursor-pointer'
                            : 'bg-[#12202d] text-[#536c7d] cursor-not-allowed'
                        }`}
                      >
                        ₹120
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-4 p-3.5 bg-[#0e1c2b] border border-[#00e5ff]/25">
                      <div>
                        <div className="text-sm font-semibold text-[#eef6f8] flex items-center gap-1.5">
                          <Shield className="w-4 h-4 text-[#00e5ff]" />
                          <span>Midnight Respray &amp; Fake Plates</span>
                        </div>
                        <div className="text-xs text-[#8aa4b5]">Repairs vehicle + wipes all Wanted stars immediately</div>
                      </div>
                      <button
                        type="button"
                        disabled={state.cash < 300}
                        onClick={() => onGarageService('respray')}
                        className={`px-4 py-2 font-pixel text-xs whitespace-nowrap ${
                          state.cash >= 300
                            ? 'bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] cursor-pointer'
                            : 'bg-[#12202d] text-[#536c7d] cursor-not-allowed'
                        }`}
                      >
                        ₹300
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-4 p-3.5 bg-[#0e1c2b] border border-[#ff2e88]/25">
                      <div>
                        <div className="text-sm font-semibold text-[#eef6f8] flex items-center gap-1.5">
                          <Sparkles className="w-4 h-4 text-[#ff2e88]" />
                          <span>Stage-2 Turbocharger Tune</span>
                        </div>
                        <div className="text-xs text-[#8aa4b5]">+15% top speed and +18% acceleration on this vehicle</div>
                      </div>
                      <button
                        type="button"
                        disabled={state.activeVehicle.turboTuned || state.cash < 650}
                        onClick={() => onGarageService('turbo')}
                        className={`px-4 py-2 font-pixel text-xs whitespace-nowrap ${
                          state.activeVehicle.turboTuned
                            ? 'bg-[#122334] text-[#10b981] cursor-default'
                            : state.cash >= 650
                              ? 'bg-[#ff2e88] hover:bg-[#ff4796] text-white cursor-pointer'
                              : 'bg-[#12202d] text-[#536c7d] cursor-not-allowed'
                        }`}
                      >
                        {state.activeVehicle.turboTuned ? 'INSTALLED' : '₹650'}
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          )}

          {/* ================= CLOTHING SHOP ================= */}
          {shop.kind === 'clothing' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {OUTFIT_CATALOG.map((outfit) => {
                const owned = state.ownedOutfits.includes(outfit.id);
                const equipped = state.equippedOutfit === outfit.id;
                const canAfford = state.cash >= outfit.cost;

                return (
                  <div
                    key={outfit.id}
                    className={`p-4 bg-[#0e1c2b] border flex flex-col justify-between gap-3 ${
                      equipped ? 'border-[#ffd166]' : 'border-[#ffd166]/20'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="text-sm font-semibold text-[#eef6f8]">{outfit.name}</div>
                        <div className="flex items-center gap-1">
                          {outfit.swatches.map((hex, i) => (
                            <span
                              key={i}
                              className="w-3.5 h-3.5 border border-white/25 inline-block"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                        </div>
                      </div>
                      <div className="text-xs text-[#8aa4b5]">{outfit.desc}</div>
                    </div>

                    <button
                      type="button"
                      disabled={equipped || (!owned && !canAfford)}
                      onClick={() => onSelectOutfit(outfit.id, outfit.cost)}
                      className={`w-full py-2 font-pixel text-xs flex items-center justify-center gap-1.5 ${
                        equipped
                          ? 'bg-[#122334] text-[#ffd166] cursor-default'
                          : owned
                            ? 'bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] cursor-pointer'
                            : canAfford
                              ? 'bg-[#ff2e88] hover:bg-[#ff4796] text-white cursor-pointer'
                              : 'bg-[#12202d] text-[#536c7d] cursor-not-allowed'
                      }`}
                    >
                      {equipped ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>EQUIPPED</span>
                        </>
                      ) : owned ? (
                        <span>WEAR OUTFIT</span>
                      ) : (
                        <span>BUY · ₹{outfit.cost}</span>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 border-t border-[#00e5ff]/15 flex items-center justify-between text-xs text-[#8aa4b5]">
          <span>Press F or Esc to step back onto the street</span>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-[#122334] hover:bg-[#1a324a] text-[#eef6f8] font-pixel text-xs cursor-pointer"
          >
            Exit
          </button>
        </div>
      </div>
    </div>
  );
};
```

### `src/components/TitleScreen.tsx` (294 lines)

```tsx
import React, { useEffect, useState } from 'react';
import { HardDrive, Play, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { t } from '../game/i18n';
import { LocaleId, SaveSlotId, SaveSlotMetadata } from '../game/types';

interface TitleScreenProps {
  hasSave: boolean;
  muted: boolean;
  locale?: LocaleId;
  activeSlotId: SaveSlotId;
  saveSlots: SaveSlotMetadata[];
  onContinue: () => void;
  onNewGame: (slotId?: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onFreeRoam: () => void;
  onToggleMute: () => void;
}

function formatSavedTime(iso: string | null): string {
  if (!iso) return 'Empty Slot';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Saved';
  }
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasSave,
  muted,
  locale = 'en',
  activeSlotId,
  saveSlots,
  onContinue,
  onNewGame,
  onLoadSlot,
  onDeleteSlot,
  onFreeRoam,
  onToggleMute,
}) => {
  const [showSlots, setShowSlots] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showSlots) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setShowSlots(false);
        }
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (hasSave) onContinue();
        else onNewGame();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasSave, showSlots, onContinue, onNewGame]);

  const activeMeta = saveSlots.find((s) => s.slotId === activeSlotId && !s.isEmpty);

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-14 bg-gradient-to-r from-[#040a11]/90 via-[#040a11]/55 to-transparent">
      {/* Top quiet utility row */}
      <div className="flex items-center justify-between">
        <div className="text-xs tracking-[0.22em] text-[#8aa4b5] font-mono-num">
          {t(locale, 'title.eyebrow')}
        </div>
        <button
          type="button"
          onClick={onToggleMute}
          className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#cfe4ee] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? (
            <VolumeX className="w-4 h-4 text-[#ff2e88]" />
          ) : (
            <Volume2 className="w-4 h-4 text-[#00e5ff]" />
          )}
          <span>{muted ? t(locale, 'title.soundOff') : t(locale, 'title.soundOn')}</span>
        </button>
      </div>

      {/* Main Focal Title Lockup over calm left negative space */}
      <div className="max-w-xl my-auto">
        {/* Bespoke inline SVG Neon-Monsoon Title Lockup */}
        <svg
          viewBox="0 0 540 165"
          className="w-full max-w-[500px] h-auto mb-5"
          role="img"
          aria-label="Marina Nights"
        >
          <defs>
            <linearGradient id="mn-title-grad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#00e5ff" />
              <stop offset="55%" stopColor="#eef6f8" />
              <stop offset="100%" stopColor="#ff2e88" />
            </linearGradient>
            <linearGradient id="mn-horizon" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#ff2e88" />
              <stop offset="50%" stopColor="#ff9e3d" />
              <stop offset="100%" stopColor="#00e5ff" />
            </linearGradient>
          </defs>
          <rect x="2" y="8" width="142" height="3" fill="url(#mn-horizon)" />
          <text
            x="0"
            y="78"
            fill="url(#mn-title-grad)"
            fontFamily="Silkscreen, monospace"
            fontWeight="700"
            fontSize="66"
            letterSpacing="2"
          >
            MARINA
          </text>
          <text
            x="4"
            y="138"
            fill="#ff2e88"
            fontFamily="Silkscreen, monospace"
            fontWeight="700"
            fontSize="54"
            letterSpacing="6"
          >
            NIGHTS
          </text>
          <line x1="4" y1="154" x2="355" y2="154" stroke="#00e5ff" strokeWidth="2.5" strokeOpacity="0.85" />
          <line x1="368" y1="154" x2="430" y2="154" stroke="#ff9e3d" strokeWidth="2.5" />
        </svg>

        <p className="text-[15px] leading-relaxed text-[#b9d0dc] max-w-md mb-6">
          {t(locale, 'title.blurb')}
        </p>

        {activeMeta && (
          <div className="mb-5 text-xs font-mono-num text-[#8aa4b5]">
            ACTIVE: <span className="text-[#00e5ff]">{activeMeta.label.toUpperCase()}</span> ·{' '}
            {activeMeta.completedMissions}/25 Story · ₹{activeMeta.cash.toLocaleString('en-IN')} ·{' '}
            {activeMeta.completionPct}% Complete
          </div>
        )}

        {/* Primary CTA + clean secondary links */}
        <div className="flex flex-wrap items-center gap-3.5">
          <button
            type="button"
            onClick={hasSave ? onContinue : () => onNewGame()}
            className="px-7 py-3.5 bg-[#ff2e88] hover:bg-[#ff4796] active:scale-[0.98] text-white font-pixel text-sm tracking-wider transition-all cursor-pointer shadow-[0_0_24px_rgba(255,46,136,0.45)] whitespace-nowrap shrink-0"
          >
            {hasSave ? t(locale, 'title.continueStory') : t(locale, 'title.startGame')}
          </button>

          <button
            type="button"
            onClick={() => setShowSlots(true)}
            className="flex items-center gap-2 px-5 py-3.5 bg-[#0c1824] hover:bg-[#14273a] border border-[#00e5ff]/35 text-[#eef6f8] font-pixel text-xs tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <HardDrive className="w-3.5 h-3.5 text-[#00e5ff]" />
            <span>SAVE SLOTS</span>
          </button>

          <button
            type="button"
            onClick={onFreeRoam}
            className="px-4 py-3 text-sm font-semibold text-[#00e5ff] hover:text-white underline-offset-4 hover:underline transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {t(locale, 'title.freeRoam')}
          </button>
        </div>
      </div>

      {/* Single flat control-hint line */}
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#9cb5c4] font-mono-num">
        <div>{t(locale, 'title.controls')}</div>
        <div className="text-[#ffd166]">{t(locale, 'title.pressEnter')}</div>
      </div>

      {/* Save Slot Picker Modal */}
      {showSlots && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#030810]/85"
          onClick={() => setShowSlots(false)}
        >
          <div
            className="w-full max-w-xl bg-[#0a1520] border border-[#00e5ff]/35 p-6 space-y-4 shadow-[0_0_48px_rgba(0,0,0,0.85)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#00e5ff]/20 pb-3">
              <div>
                <div className="font-pixel text-sm text-[#eef6f8]">SELECT SAVE SLOT</div>
                <div className="text-xs font-mono-num text-[#8aa4b5]">
                  3 Manual Slots + Automatic Autosave (Schema v3)
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSlots(false)}
                aria-label="Close save slots"
                className="p-1.5 text-[#8aa4b5] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {saveSlots.map((slot) => (
                <div
                  key={slot.slotId}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 border ${
                    slot.slotId === activeSlotId
                      ? 'bg-[#102336] border-[#00e5ff]/60'
                      : 'bg-[#08131f] border-[#00e5ff]/18'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-pixel text-[#eef6f8]">
                      <span>{slot.label.toUpperCase()}</span>
                      {slot.isAutosave && (
                        <span className="text-[10px] font-mono-num text-[#ffd166]">AUTO</span>
                      )}
                      {!slot.isEmpty && (
                        <span className="text-[10px] font-mono-num text-[#8aa4b5]">
                          v{slot.version}
                        </span>
                      )}
                    </div>
                    {slot.isEmpty ? (
                      <div className="text-xs font-mono-num text-[#6d8a9c] mt-0.5">
                        Empty slot — start a fresh campaign here
                      </div>
                    ) : (
                      <div className="text-xs font-mono-num text-[#9cb5c4] mt-0.5">
                        {slot.completedMissions}/25 Story · ₹{slot.cash.toLocaleString('en-IN')} ·{' '}
                        {slot.completionPct}% · {formatSavedTime(slot.savedAt)}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!slot.isEmpty && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowSlots(false);
                          onLoadSlot(slot.slotId);
                        }}
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-[11px] cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>LOAD</span>
                      </button>
                    )}
                    {!slot.isAutosave && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowSlots(false);
                          onNewGame(slot.slotId);
                        }}
                        className="px-3 py-1.5 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-[11px] cursor-pointer"
                      >
                        {slot.isEmpty ? 'START' : 'NEW'}
                      </button>
                    )}
                    {!slot.isEmpty && (
                      <button
                        type="button"
                        onClick={() => onDeleteSlot(slot.slotId)}
                        title="Delete slot"
                        className="p-1.5 border border-[#ff3b5c]/35 text-[#ff3b5c] hover:bg-[#ff3b5c]/15 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
```

### `src/components/TouchControls.tsx` (189 lines)

```tsx
import React, { useEffect, useRef, useState } from 'react';
import { ControlAction, TouchControlsMode } from '../game/types';

interface TouchControlsProps {
  mode: TouchControlsMode;
  inVehicle: boolean;
  onStickChange: (x: number, y: number) => void;
  onHoldAction: (action: ControlAction, pressed: boolean) => void;
  onTapAction: (action: ControlAction) => void;
}

export function detectTouchCapableDevice(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
  const touchPts = typeof navigator !== 'undefined' && (navigator.maxTouchPoints ?? 0) > 0;
  return coarse || touchPts;
}

export const TouchControls: React.FC<TouchControlsProps> = ({
  mode,
  inVehicle,
  onStickChange,
  onHoldAction,
  onTapAction,
}) => {
  const [touchDevice, setTouchDevice] = useState<boolean>(() => detectTouchCapableDevice());
  const [knobOffset, setKnobOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const stickPointerId = useRef<number | null>(null);
  const stickOriginRef = useRef<{ cx: number; cy: number }>({ cx: 0, cy: 0 });
  const stickBaseRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const update = () => setTouchDevice(detectTouchCapableDevice());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  const visible = mode === 'on' || (mode === 'auto' && touchDevice);

  useEffect(() => {
    if (!visible) {
      onStickChange(0, 0);
      onHoldAction('fire', false);
      onHoldAction('sprint', false);
      onHoldAction('handbrake', false);
    }
  }, [visible, onStickChange, onHoldAction]);

  if (!visible) return null;

  const maxRadius = 42;

  const updateStickFromClient = (clientX: number, clientY: number) => {
    const dx = clientX - stickOriginRef.current.cx;
    const dy = clientY - stickOriginRef.current.cy;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(maxRadius, dist);
    const nx = dist > 0.01 ? (dx / dist) * (clamped / maxRadius) : 0;
    const ny = dist > 0.01 ? (dy / dist) * (clamped / maxRadius) : 0;
    setKnobOffset({ x: nx * maxRadius, y: ny * maxRadius });
    onStickChange(nx, ny);
  };

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    stickPointerId.current = e.pointerId;
    const rect = stickBaseRef.current?.getBoundingClientRect();
    if (rect) {
      stickOriginRef.current = {
        cx: rect.left + rect.width / 2,
        cy: rect.top + rect.height / 2,
      };
    }
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    updateStickFromClient(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    e.stopPropagation();
    stickPointerId.current = null;
    setKnobOffset({ x: 0, y: 0 });
    onStickChange(0, 0);
  };

  const holdProps = (action: ControlAction) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      onHoldAction(action, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      onHoldAction(action, false);
    },
    onPointerCancel: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.stopPropagation();
      onHoldAction(action, false);
    },
  });

  return (
    <div className="fixed inset-x-0 bottom-20 md:bottom-24 z-20 pointer-events-none flex items-end justify-between px-4 md:px-6 select-none">
      {/* Left Virtual Analog Thumbstick (Move / Steer) */}
      <div
        ref={stickBaseRef}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickUp}
        onPointerCancel={handleStickUp}
        style={{ touchAction: 'none' }}
        aria-label="Virtual movement joystick"
        className="pointer-events-auto relative w-28 h-28 rounded-full bg-[#07111a]/75 border-2 border-[#00e5ff]/55 flex items-center justify-center"
      >
        <div className="absolute inset-3 rounded-full border border-[#00e5ff]/20" />
        <div
          className="w-11 h-11 rounded-full bg-[#00e5ff]/85 border-2 border-white shadow-[0_0_16px_rgba(0,229,255,0.5)]"
          style={{
            transform: `translate(${knobOffset.x}px, ${knobOffset.y}px)`,
          }}
        />
      </div>

      {/* Right Tactical Action Pad */}
      <div className="pointer-events-auto flex flex-col items-end gap-2" style={{ touchAction: 'none' }}>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onTapAction('weaponNext');
            }}
            className="px-3 py-2 bg-[#07111a]/82 border border-[#00e5ff]/45 text-[#eef6f8] font-pixel text-[10px] active:bg-[#00e5ff] active:text-[#04101a]"
          >
            WEAP
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onTapAction(inVehicle ? 'horn' : 'dodge');
            }}
            className="px-3 py-2 bg-[#07111a]/82 border border-[#ffd166]/55 text-[#ffd166] font-pixel text-[10px] active:bg-[#ffd166] active:text-[#04101a]"
          >
            {inVehicle ? 'HORN' : 'ROLL'}
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.stopPropagation();
              onTapAction('interact');
            }}
            className="w-14 h-14 rounded-full bg-[#0a1a29]/85 border-2 border-[#ffd166]/75 text-[#ffd166] font-pixel text-[10px] active:bg-[#ffd166] active:text-[#04101a]"
          >
            {inVehicle ? 'EXIT' : 'USE'}
          </button>

          <button
            type="button"
            {...holdProps(inVehicle ? 'handbrake' : 'sprint')}
            className="w-14 h-14 rounded-full bg-[#0a1a29]/85 border-2 border-[#00e5ff]/75 text-[#00e5ff] font-pixel text-[10px] active:bg-[#00e5ff] active:text-[#04101a]"
          >
            {inVehicle ? 'DRIFT' : 'RUN'}
          </button>

          <button
            type="button"
            {...holdProps(inVehicle ? 'moveUp' : 'fire')}
            className="w-16 h-16 rounded-full bg-[#ff2e88]/85 border-2 border-white text-white font-pixel text-xs shadow-[0_0_20px_rgba(255,46,136,0.45)] active:scale-95"
          >
            {inVehicle ? 'GAS' : 'FIRE'}
          </button>
        </div>
      </div>
    </div>
  );
};
```

### `src/game/__tests__/missionRunner.test.ts` (226 lines)

```ts
import { describe, expect, it, vi } from 'vitest';
import { SeededRng } from '../rng';
import { NpcEntity, PlayerState } from '../simTypes';
import { MissionRunner, MissionStepHooks } from '../systems/missionRunner';
import { LandmarkMarker, MissionData, SaveState } from '../types';
import { DEFAULT_SAVE } from '../save';

const TEST_LANDMARKS: Record<string, LandmarkMarker> = {
  start: { id: 'start', name: 'Start', district: 'harbour_row', x: 100, y: 100 },
  cp1: { id: 'cp1', name: 'CP1', district: 'harbour_row', x: 300, y: 100 },
  cp2: { id: 'cp2', name: 'CP2', district: 'film_street', x: 500, y: 100 },
  gears_garage: { id: 'gears_garage', name: 'Garage', district: 'harbour_row', x: 800, y: 800 },
};

function makePlayer(x = 100, y = 100): PlayerState {
  return {
    x,
    y,
    prevX: x,
    prevY: y,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    armour: 50,
    maxArmour: 100,
    weapon: 'fists',
    attackCooldown: 0,
    meleeSwingTimer: 0,
    hitFlash: 0,
    vehicleId: null,
    walkCycle: 0,
  };
}

function makeHooks(): MissionStepHooks {
  return {
    onTriggerWanted: vi.fn(),
    onSpawnMissionVehicle: vi.fn(),
    onSpawnMissionEnemies: vi.fn(),
    onSpawnMissionAllies: vi.fn(),
    onObjectiveAudio: vi.fn(),
    onSpawnBurst: vi.fn(),
    onToast: vi.fn(),
    onTimeExpired: vi.fn(),
    onMissionFinished: vi.fn(),
  };
}

describe('MissionRunner', () => {
  it('progresses through ENTER_VEHICLE -> KILL_TARGET -> ESCAPE_WANTED -> GO_TO and awards rewards', () => {
    const runner = new MissionRunner(new SeededRng(42), TEST_LANDMARKS);
    const player = makePlayer(100, 100);
    const hooks = makeHooks();
    const save: SaveState = { ...DEFAULT_SAVE, unlockedWeapons: ['fists'] };

    const mission: MissionData = {
      id: 'm03_test',
      number: 3,
      act: 1,
      title: 'Test Heist',
      subtitle: 'Act 1',
      district: 'harbour_row',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 1200,
      unlocksWeapon: 'pistol',
      objectives: [
        { type: 'ENTER_VEHICLE', text: 'Get in sedan', targetMarker: 'start', spawnVehicle: 'rusty_sedan' },
        { type: 'KILL_TARGET', text: 'Clear enemies', targetMarker: 'cp1', value: 2, enemyGroup: 'loan_sharks', triggerWanted: 2 },
        { type: 'ESCAPE_WANTED', text: 'Lose heat', targetMarker: 'cp2' },
        { type: 'GO_TO', text: 'Reach finish', targetMarker: 'cp2' },
      ],
    };

    runner.start(mission, player, hooks);
    expect(hooks.onSpawnMissionVehicle).toHaveBeenCalledWith(156, 118, 'rusty_sedan');
    expect(runner.getCurrentObjective()?.type).toBe('ENTER_VEHICLE');

    // Wrong vehicle should not advance
    expect(runner.notifyEnteredVehicle('taxi', player, save, hooks)).toBe(false);
    // Correct vehicle advances to KILL_TARGET
    expect(runner.notifyEnteredVehicle('rusty_sedan', player, save, hooks)).toBe(true);
    expect(runner.getCurrentObjective()?.type).toBe('KILL_TARGET');
    expect(hooks.onTriggerWanted).toHaveBeenCalledWith(2);
    expect(hooks.onSpawnMissionEnemies).toHaveBeenCalledWith(300, 100, 2, 'loan_sharks');

    // While 1 mission enemy remains, objective does not finish
    const remainingEnemy: NpcEntity = {
      id: 1,
      x: 300,
      y: 100,
      prevX: 300,
      prevY: 100,
      vx: 0,
      vy: 0,
      angle: 0,
      prevAngle: 0,
      hp: 50,
      maxHp: 50,
      role: 'enemy',
      shirtColor: '#fff',
      hasUmbrella: false,
      umbrellaColor: '#000',
      weapon: 'pistol',
      fireCooldown: 1,
      aiTimer: 0,
      windupTimer: 0,
      hitFlash: 0,
      targetX: 300,
      targetY: 100,
      isMissionTarget: true,
    };
    runner.update(0.1, player, 2, [remainingEnemy], save, hooks);
    expect(runner.getCurrentObjective()?.type).toBe('KILL_TARGET');
    expect(runner.getObjectiveProgressText([remainingEnemy], 2)).toBe('1/2 Targets');

    // Once all targets eliminated -> ESCAPE_WANTED
    runner.update(0.1, player, 2, [], save, hooks);
    expect(runner.getCurrentObjective()?.type).toBe('ESCAPE_WANTED');

    // Still wanted -> stays on ESCAPE_WANTED
    runner.update(0.1, player, 1, [], save, hooks);
    expect(runner.getCurrentObjective()?.type).toBe('ESCAPE_WANTED');

    // Heat cleared -> advances to GO_TO
    runner.update(0.1, player, 0, [], save, hooks);
    expect(runner.getCurrentObjective()?.type).toBe('GO_TO');

    // Move player onto cp2 -> finishes mission
    player.x = 500;
    player.y = 100;
    runner.update(0.1, player, 0, [], save, hooks);

    expect(runner.activeMission).toBeNull();
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
    const [, updatedSave] = (hooks.onMissionFinished as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(updatedSave.cash).toBe(DEFAULT_SAVE.cash + 1200);
    expect(updatedSave.completedMissionIds).toContain('m03_test');
    expect(updatedSave.unlockedWeapons).toContain('pistol');
    expect(updatedSave.currentMissionIndex).toBe(3);
  });

  it('handles RACE_CHECKPOINTS and triggers onTimeExpired when timer hits 0', () => {
    const runner = new MissionRunner(new SeededRng(7), TEST_LANDMARKS);
    const player = makePlayer(100, 100);
    const hooks = makeHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const raceMission: MissionData = {
      id: 's05_race',
      number: 105,
      act: 0,
      isSide: true,
      title: 'Circuit',
      subtitle: 'Side',
      district: 'harbour_row',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 500,
      objectives: [
        {
          type: 'RACE_CHECKPOINTS',
          text: 'Hit checkpoints',
          targetMarker: 'cp1',
          waypoints: ['cp1', 'cp2'],
          timeLimit: 10,
        },
      ],
    };

    runner.start(raceMission, player, hooks);
    expect(runner.getCurrentWaypoint()).toEqual({ x: 300, y: 100 });

    // Hit first checkpoint
    player.x = 300;
    player.y = 100;
    runner.update(2, player, 0, [], save, hooks);
    expect(runner.raceWaypointIdx).toBe(1);
    expect(runner.getCurrentWaypoint()).toEqual({ x: 500, y: 100 });

    // Let timer expire before reaching second checkpoint
    runner.update(9, player, 0, [], save, hooks);
    expect(hooks.onTimeExpired).toHaveBeenCalledTimes(1);
  });

  it('handles INTERACT proximity check and SURVIVE_TIME countdown', () => {
    const runner = new MissionRunner(new SeededRng(99), TEST_LANDMARKS);
    const player = makePlayer(900, 900);
    const hooks = makeHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const mission: MissionData = {
      id: 'm_interact_survive',
      number: 1,
      act: 1,
      title: 'Hold Out',
      subtitle: 'Act 1',
      district: 'harbour_row',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 300,
      objectives: [
        { type: 'INTERACT', text: 'Interact at start', targetMarker: 'start' },
        { type: 'SURVIVE_TIME', text: 'Hold 5s', targetMarker: 'start', value: 5 },
      ],
    };

    runner.start(mission, player, hooks);
    // Too far to interact
    expect(runner.tryCompleteInteract(player, save, hooks)).toBe(false);

    // Move close and interact
    player.x = 120;
    player.y = 110;
    expect(runner.tryCompleteInteract(player, save, hooks)).toBe(true);
    expect(runner.getCurrentObjective()?.type).toBe('SURVIVE_TIME');

    // Advance 5.5s -> finishes mission
    runner.update(5.5, player, 0, [], save, hooks);
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
  });
});
```

### `src/game/__tests__/phase2Graphics.test.ts` (98 lines)

```ts
import { describe, expect, it } from 'vitest';
import {
  CHARACTER_PALETTES,
  NEON_MONSOON_PALETTE,
  angleToCardinal,
  angleToFrameIndex,
  resolveCharacterFrame,
  resolveVehicleFrame,
} from '../assets';
import { SeededRng } from '../rng';
import { DEFAULT_SETTINGS } from '../save';
import { EnvironmentSystem } from '../systems/environment';

describe('Phase 2 Graphics — Palette & Animation System', () => {
  it('locks the Neon Monsoon 1987 palette to 32 colors with required signature accents', () => {
    const entries = Object.values(NEON_MONSOON_PALETTE);
    expect(entries.length).toBe(32);
    expect(NEON_MONSOON_PALETTE.hotPink.toLowerCase()).toBe('#ff2e88');
    expect(NEON_MONSOON_PALETTE.electricCyan.toLowerCase()).toBe('#00e5ff');
    expect(NEON_MONSOON_PALETTE.sodiumAmber.toLowerCase()).toBe('#ff9e3d');
    expect(Object.keys(CHARACTER_PALETTES).length).toBeGreaterThanOrEqual(8);
  });

  it('maps continuous radian angles to 4 cardinal directions accurately', () => {
    expect(angleToCardinal(0)).toBe('e');
    expect(angleToCardinal(Math.PI / 2)).toBe('s');
    expect(angleToCardinal(Math.PI)).toBe('w');
    expect(angleToCardinal(-Math.PI)).toBe('w');
    expect(angleToCardinal(-Math.PI / 2)).toBe('n');
  });

  it('quantizes vehicle angles cleanly across 16 pre-rotated frames with wrap-around', () => {
    expect(angleToFrameIndex(0, 16)).toBe(0);
    expect(angleToFrameIndex(Math.PI / 2, 16)).toBe(4);
    expect(angleToFrameIndex(Math.PI, 16)).toBe(8);
    expect(angleToFrameIndex(-Math.PI / 2, 16)).toBe(12);
    expect(angleToFrameIndex(Math.PI * 2 - 0.01, 16)).toBe(0);
    expect(resolveVehicleFrame('auto_rickshaw', Math.PI / 2, 16)).toBe('veh_auto_rickshaw_04');
  });

  it('resolves all six character animation states cleanly', () => {
    expect(resolveCharacterFrame('kai', 'idle', 's', 0)).toBe('char_kai_idle_s');
    expect(resolveCharacterFrame('kai', 'walk', 'e', 0)).toBe('char_kai_walk_e_0');
    expect(resolveCharacterFrame('kai', 'walk', 'e', 0.15)).toBe('char_kai_walk_e_1');
    expect(resolveCharacterFrame('kai', 'shoot', 'n', 0)).toBe('char_kai_shoot_n');
    expect(resolveCharacterFrame('kai', 'melee', 'w', 0.1)).toBe('char_kai_melee_w_1');
    expect(resolveCharacterFrame('kai', 'hurt', 's', 0)).toBe('char_kai_hurt_s');
    expect(resolveCharacterFrame('enemy_shark', 'death', 'e', 0)).toBe('char_enemy_shark_death_0');
  });
});

describe('Phase 2 Graphics — Day/Night & Weather Cycle', () => {
  it('advances the continuous 24h clock and adjusts nightLightStrength between night and day', () => {
    const env = new EnvironmentSystem(new SeededRng(42));
    const night = env.getState();
    expect(night.phaseLabel).toBe('Night');
    expect(night.nightLightStrength).toBe(1.0);

    // Advance 14 in-world hours (14 * 26s = 364s) to reach daytime (~12:00)
    let state = night;
    for (let i = 0; i < 364; i++) {
      state = env.update(1, { ...DEFAULT_SETTINGS, rainIntensity: 'light' });
    }
    expect(state.phaseLabel).toBe('Day');
    expect(state.nightLightStrength).toBeLessThan(0.6);
  });

  it('modulates wetness, rain density, and Web Audio rain parameters per weather state', () => {
    const env = new EnvironmentSystem(new SeededRng(99));

    env.syncFromSettings({ ...DEFAULT_SETTINGS, rainIntensity: 'light' });
    const clearState = env.getState();
    expect(clearState.weather).toBe('clear');
    expect(clearState.rainDensity).toBe(0);
    expect(clearState.puddleRate).toBe(0);

    env.syncFromSettings({ ...DEFAULT_SETTINGS, rainIntensity: 'storm' });
    const stormState = env.getState();
    expect(stormState.weather).toBe('heavy_monsoon');
    expect(stormState.rainDensity).toBe(1);
    expect(stormState.rainAudioGain).toBeGreaterThan(clearState.rainAudioGain);
    expect(stormState.rainAudioFreq).toBeGreaterThan(clearState.rainAudioFreq);
  });

  it('honors mission time-of-day locks (dawn, sunrise, monsoon_storm)', () => {
    const env = new EnvironmentSystem(new SeededRng(7));
    env.setMissionTimeLock('sunrise');
    const sunrise = env.update(10, DEFAULT_SETTINGS);
    expect(sunrise.phaseLabel).toBe('Dawn');
    expect(sunrise.clockHours).toBeCloseTo(6.35, 2);

    env.setMissionTimeLock('monsoon_storm');
    const storm = env.update(5, { ...DEFAULT_SETTINGS, rainIntensity: 'light' });
    expect(storm.weather).toBe('heavy_monsoon');
    expect(storm.wetness).toBe(1);
  });
});
```

### `src/game/__tests__/phase3LivingWorld.test.ts` (311 lines)

```ts
import { describe, expect, it, vi } from 'vitest';
import { EntityPool } from '../pool';
import { SeededRng } from '../rng';
import { NpcEntity, PlayerState, SpikeStripEntity, VehicleEntity, WorldCollision } from '../simTypes';
import { AiSystem } from '../systems/ai';
import { NAV_BLOCKED, NAV_ROAD, NAV_SIDEWALK, NavGrid } from '../systems/navGrid';
import { MAX_AMBIENT_PEDESTRIANS, MAX_AMBIENT_TRAFFIC, SpawnerSystem } from '../systems/spawner';
import { TrafficGraph } from '../systems/trafficGraph';
import { VehiclePhysicsSystem } from '../systems/vehiclePhysics';
import { WantedSystem } from '../systems/wantedSystem';
import {
  BAY_EAST_X,
  BUILDING_GRID,
  BUILDINGS,
  LANDMARKS,
  LIGHTHOUSE_PIER,
  ROADS,
  SEA_START_Y,
  SHOPS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../worldData';

function makeTestCollision(): WorldCollision {
  const collidesBuilding = (x: number, y: number, r: number) => BUILDING_GRID.collidesCircle(x, y, r);
  return {
    buildingGrid: BUILDING_GRID,
    collidesBuilding,
    isBlockedForFoot: (x, y, r) =>
      x < 120 || x > BAY_EAST_X - 18 || y < 140 || y > SEA_START_Y - 12 || collidesBuilding(x, y, r),
    isBlockedForVehicle: (x, y, r) =>
      x < 130 || x > BAY_EAST_X - 24 || y < 150 || y > SEA_START_Y - 14 || collidesBuilding(x, y, r),
    findSafeSpotNear: (x, y) => ({ x, y }),
  };
}

function makePlayer(x = 1200, y = 2480): PlayerState {
  return {
    x,
    y,
    prevX: x,
    prevY: y,
    vx: 160,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    armour: 50,
    maxArmour: 100,
    weapon: 'pistol',
    attackCooldown: 0,
    meleeSwingTimer: 0,
    hitFlash: 0,
    vehicleId: null,
    walkCycle: 0,
  };
}

describe('Phase 3 Living World Systems', () => {
  it('expands Marina map to ~2x original area with zero building overlaps and all shops & respawn landmarks', () => {
    const originalArea = 3840 * 2880;
    const newArea = WORLD_WIDTH * WORLD_HEIGHT;
    expect(newArea / originalArea).toBeGreaterThanOrEqual(2.0);
    expect(BUILDINGS.length).toBeGreaterThanOrEqual(60);
    expect(SHOPS.map((s) => s.kind).sort()).toEqual(['clothing', 'garage', 'safehouse', 'weapon']);
    expect(LANDMARKS.marina_hospital).toBeDefined();
    expect(LANDMARKS.police_depot).toBeDefined();
    expect(LANDMARKS.gears_garage).toBeDefined();
    expect(LANDMARKS.lighthouse).toBeDefined();

    // Verify no building overlaps a road
    for (const b of BUILDINGS) {
      for (const r of ROADS) {
        const overlaps =
          b.x < r.x + r.w && b.x + b.w > r.x && b.y < r.y + r.h && b.y + b.h > r.y;
        expect(overlaps).toBe(false);
      }
    }
  });

  it('builds a sidewalk-preferring NavGrid and routes A* around buildings', () => {
    const grid = new NavGrid({
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      seaStartY: SEA_START_Y,
      bayEastX: BAY_EAST_X,
      roads: ROADS,
      buildingGrid: BUILDING_GRID,
      lighthousePier: LIGHTHOUSE_PIER,
    });

    // Building interior must be blocked
    const sampleB = BUILDINGS[0];
    const bCell = grid.worldToCell(sampleB.x + sampleB.w / 2, sampleB.y + sampleB.h / 2);
    expect(grid.getCellCost(bCell.col, bCell.row)).toBe(NAV_BLOCKED);

    // Road center must have higher traversal cost than sidewalk
    const sampleRoad = ROADS[0];
    const rCell = grid.worldToCell(sampleRoad.x + sampleRoad.w / 2, sampleRoad.y + sampleRoad.h / 2);
    expect(grid.getCellCost(rCell.col, rCell.row)).toBe(NAV_ROAD);

    // Path across Harbour Row must reach destination and never step inside a building cell
    const start = LANDMARKS.gears_garage;
    const goal = LANDMARKS.weapon_shop;
    const path = grid.findPath(start.x, start.y, goal.x, goal.y, {
      preferSidewalk: true,
      maxExpanded: 900,
    });
    expect(path.length).toBeGreaterThan(2);
    for (const pt of path) {
      const c = grid.worldToCell(pt.x, pt.y);
      expect(grid.getCellCost(c.col, c.row)).not.toBe(NAV_BLOCKED);
    }

    // Confirm sidewalk cost constant < road cost constant
    expect(NAV_SIDEWALK).toBeLessThan(NAV_ROAD);
  });

  it('builds a TrafficGraph with intersections, two-way lanes, and alternating signals', () => {
    const graph = new TrafficGraph(ROADS);
    expect(graph.nodes.filter((n) => n.isIntersection).length).toBeGreaterThanOrEqual(20);
    expect(graph.edges.length).toBeGreaterThanOrEqual(60);

    // Verify signals alternate over a full cycle for an intersection-bound horizontal edge
    const hEdge = graph.edges.find((e) => {
      const target = graph.getNode(e.toNodeId);
      return e.orientation === 'h' && target?.isIntersection;
    });
    expect(hEdge).toBeDefined();
    let sawGreen = false;
    let sawRed = false;
    for (let t = 0; t < 16; t += 0.5) {
      if (graph.isGreenFor(hEdge!, t)) sawGreen = true;
      else sawRed = true;
    }
    expect(sawGreen && sawRed).toBe(true);

    // Verify roadblock site finder returns a valid avenue site ahead of the player
    const site = graph.findRoadblockSiteAhead(1400, 2480, 220, 0, 560);
    expect(site).not.toBeNull();
  });

  it('recycles entities through EntityPool and raises ambient caps in SpawnerSystem', () => {
    const pool = new EntityPool(() => ({ id: 0 }), 8);
    const a = pool.acquire();
    a.id = 42;
    pool.release(a);
    const b = pool.acquire();
    expect(b).toBe(a);
    expect(pool.allocatedCount).toBe(1);
    expect(pool.reusedCount).toBe(1);

    expect(MAX_AMBIENT_TRAFFIC).toBeGreaterThanOrEqual(16);
    expect(MAX_AMBIENT_PEDESTRIANS).toBeGreaterThanOrEqual(24);
  });

  it('staggers A* queries per tick and triggers reactive pedestrian flee/cower/call_police states', () => {
    const rng = new SeededRng(99);
    const collision = makeTestCollision();
    const navGrid = new NavGrid({
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      seaStartY: SEA_START_Y,
      bayEastX: BAY_EAST_X,
      roads: ROADS,
      buildingGrid: BUILDING_GRID,
      lighthousePier: LIGHTHOUSE_PIER,
    });
    const ai = new AiSystem(rng, collision, navGrid);
    const spawner = new SpawnerSystem(rng, collision, undefined, navGrid);

    const npcs: NpcEntity[] = [];
    const base = LANDMARKS.gears_garage;
    for (let i = 0; i < 16; i++) {
      const n = spawner.npcPool.acquire();
      n.id = i + 1;
      n.role = 'civilian';
      n.x = base.x + (i % 4) * 35;
      n.y = base.y + Math.floor(i / 4) * 35;
      n.prevX = n.x;
      n.prevY = n.y;
      n.targetX = n.x + 220;
      n.targetY = n.y + 180;
      n.aiTimer = 0;
      n.pathCooldown = 0;
      n.pedState = 'wander';
      npcs.push(n);
    }

    const reported = vi.fn();
    const player = makePlayer(base.x, base.y);

    // Budget must cap A* queries at <= 3 per update tick
    ai.update(1 / 60, 1.0, player, npcs, {
      onFireNpcBullet: () => {},
      onMeleeDamagePlayer: () => {},
      onPedestrianReportedCrime: reported,
    });
    expect(ai.lastTickPathQueries).toBeLessThanOrEqual(3);

    // Gunfire alerts civilians into flee / cower / call_police states
    const alertedCount = ai.alertPedestrians(npcs, base.x, base.y, 400, 'gunfire');
    expect(alertedCount).toBe(16);
    const states = new Set(npcs.map((n) => n.pedState));
    expect(states.has('flee')).toBe(true);
    expect(states.has('cower') || states.has('call_police')).toBe(true);

    // Force one witness to finish calling police -> triggers onPedestrianReportedCrime
    npcs[0].pedState = 'call_police';
    npcs[0].pedStateTimer = 0.01;
    npcs[0].callReported = false;
    ai.update(0.05, 1.1, player, npcs, {
      onFireNpcBullet: () => {},
      onMeleeDamagePlayer: () => {},
      onPedestrianReportedCrime: reported,
    });
    expect(reported).toHaveBeenCalledTimes(1);
  });

  it('deploys police roadblocks at Wanted Level 3+ and punctures tires on spike strips', () => {
    const rng = new SeededRng(321);
    const collision = makeTestCollision();
    const graph = new TrafficGraph(ROADS);
    const spawner = new SpawnerSystem(rng, collision, graph);
    const wanted = new WantedSystem(rng);
    const physics = new VehiclePhysicsSystem(rng, collision, graph);

    const player = makePlayer(1400, 2480);
    const vehicles: VehicleEntity[] = [];
    const npcs: NpcEntity[] = [];
    const spikeStrips: SpikeStripEntity[] = [];

    wanted.setLevel(3);
    const deploySpy = vi.fn((px: number, py: number, vx: number, vy: number) => {
      const site = graph.findRoadblockSiteAhead(px, py, vx, vy, 520);
      if (site) {
        spawner.spawnRoadblock(
          vehicles,
          npcs,
          spikeStrips,
          site.x,
          site.y,
          site.roadAngle,
          site.crossAngle,
          px,
          py
        );
      }
    });

    // Advance wanted timer so roadblock deploys
    for (let step = 0; step < 30; step++) {
      wanted.update(
        0.1,
        player,
        vehicles,
        npcs,
        {
          lockedHeat: true,
          onSirenChirp: () => {},
          onHeatCleared: () => {},
          onPlayerBusted: () => {},
          onSpawnPoliceCruiser: () => {},
          onSpawnPoliceOfficer: () => {},
          onDeployRoadblock: deploySpy,
        },
        spikeStrips
      );
    }

    expect(deploySpy).toHaveBeenCalled();
    expect(spikeStrips.length).toBeGreaterThanOrEqual(1);
    expect(vehicles.filter((v) => v.isRoadblock).length).toBeGreaterThanOrEqual(2);

    // Driving player vehicle over the spike strip punctures its tires
    const strip = spikeStrips[0];
    const car = spawner.spawnVehicle(vehicles, 'sports_coupe', strip.x, strip.y, 0, false);
    car.driverIsPlayer = true;
    car.vx = 220;
    car.vy = 0;

    const hitSpy = vi.fn();
    physics.update(
      1 / 60,
      player,
      { x: strip.x, y: strip.y, prevX: strip.x, prevY: strip.y, shake: 0, demoTime: 0 },
      3,
      vehicles,
      npcs,
      {
        isKeyHeld: () => false,
        onCrashAudio: () => {},
        onHitstop: () => {},
        onAddSkid: () => {},
        onSpawnParticle: () => {},
        onSpawnBurst: () => {},
        onDamageNpc: () => {},
        onAddWantedHeat: () => {},
        onSpikeStripHit: hitSpy,
      },
      1.0,
      spikeStrips
    );

    expect(strip.triggered).toBe(true);
    expect(car.tiresPopped).toBe(true);
    expect(hitSpy).toHaveBeenCalledWith(car);
  });
});
```

### `src/game/__tests__/phase4GameplayDepth.test.ts` (666 lines)

```ts
import { describe, expect, it, vi } from 'vitest';
import { MAIN_MISSIONS, SIDE_MISSIONS } from '../missions';
import { SeededRng } from '../rng';
import { computeCompletionStats, DEFAULT_SAVE } from '../save';
import {
  BulletEntity,
  CameraState,
  FireZone,
  NpcEntity,
  PlayerState,
  SpikeStripEntity,
  ThrownProjectile,
  VehicleEntity,
  WorldCollision,
} from '../simTypes';
import { SpatialHashGrid } from '../spatialGrid';
import { AiHooks, AiSystem } from '../systems/ai';
import { CombatHooks, CombatSystem } from '../systems/combat';
import { MissionRunner, MissionStepHooks } from '../systems/missionRunner';
import { VehiclePhysicsHooks, VehiclePhysicsSystem } from '../systems/vehiclePhysics';
import { BuildingRect, LandmarkMarker, MissionData, SaveState } from '../types';
import {
  BAY_EAST_X,
  FILM_REELS,
  LANDMARKS,
  SEA_START_Y,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WEAPONS,
} from '../worldData';

const TEST_LANDMARKS: Record<string, LandmarkMarker> = {
  start: { id: 'start', name: 'Start', district: 'harbour_row', x: 200, y: 200 },
  mid: { id: 'mid', name: 'Mid', district: 'film_street', x: 450, y: 200 },
  end: { id: 'end', name: 'End', district: 'marina_hills', x: 700, y: 200 },
  drop_a: { id: 'drop_a', name: 'Drop A', district: 'harbour_row', x: 320, y: 200 },
  drop_b: { id: 'drop_b', name: 'Drop B', district: 'old_town', x: 520, y: 200 },
  drop_c: { id: 'drop_c', name: 'Drop C', district: 'film_street', x: 720, y: 200 },
};

function makePlayer(x = 200, y = 200): PlayerState {
  return {
    x,
    y,
    prevX: x,
    prevY: y,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    armour: 50,
    maxArmour: 100,
    weapon: 'fists',
    attackCooldown: 0,
    meleeSwingTimer: 0,
    hitFlash: 0,
    vehicleId: null,
    walkCycle: 0,
    dodgeTimer: 0,
    dodgeCooldown: 0,
  };
}

function makeCam(): CameraState {
  return { x: 200, y: 200, prevX: 200, prevY: 200, shake: 0, demoTime: 0 };
}

function makeNpc(overrides: Partial<NpcEntity> = {}): NpcEntity {
  return {
    id: 1,
    x: 300,
    y: 200,
    prevX: 300,
    prevY: 200,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 60,
    maxHp: 60,
    role: 'enemy',
    shirtColor: '#ff2e88',
    hasUmbrella: false,
    umbrellaColor: '#000',
    weapon: 'pistol',
    fireCooldown: 0,
    aiTimer: 0,
    windupTimer: 0,
    hitFlash: 0,
    targetX: 300,
    targetY: 200,
    isMissionTarget: true,
    ...overrides,
  };
}

function makeOpenCollision(): WorldCollision {
  return {
    buildingGrid: new SpatialHashGrid<BuildingRect>(128),
    collidesBuilding: () => false,
    isBlockedForFoot: () => false,
    isBlockedForVehicle: () => false,
    isBlockedForBoat: (x: number, y: number, r: number) =>
      x < 40 || y < 40 || (x < BAY_EAST_X - r && y < SEA_START_Y + r),
    findSafeSpotNear: (x: number, y: number) => ({ x, y }),
  };
}

function makeMissionHooks(): MissionStepHooks {
  return {
    onTriggerWanted: vi.fn(),
    onSpawnMissionVehicle: vi.fn(),
    onSpawnMissionEnemies: vi.fn(),
    onSpawnMissionAllies: vi.fn(),
    onSpawnStealthGuards: vi.fn(),
    onSpawnVip: vi.fn(),
    onSpawnFollowTarget: vi.fn(),
    onClearMissionNpcs: vi.fn(),
    onObjectiveAudio: vi.fn(),
    onSpawnBurst: vi.fn(),
    onToast: vi.fn(),
    onTimeExpired: vi.fn(),
    onMissionFailed: vi.fn(),
    onMissionFinished: vi.fn(),
  };
}

function makeCombatHooks(): CombatHooks {
  return {
    onMeleeAudio: vi.fn(),
    onGunshotAudio: vi.fn(),
    onHitAudio: vi.fn(),
    onExplosionAudio: vi.fn(),
    onWastedAudio: vi.fn(),
    onHitstop: vi.fn(),
    onSlowMo: vi.fn(),
    onSpawnBurst: vi.fn(),
    onMuzzleFlash: vi.fn(),
    onNpcKilled: vi.fn(),
    onVipKilled: vi.fn(),
    onAddWantedHeat: vi.fn(),
    onMissionTargetKilled: vi.fn(),
    onCashEarned: vi.fn(),
    onPlayerWasted: vi.fn(),
  };
}

describe('Phase 4 — Mission Objectives, Checkpoints & Gold Medals', () => {
  it('runs STEALTH objective, fails on detection when failOnSpotted=true, and awards Gold Medal when undetected', () => {
    const runner = new MissionRunner(new SeededRng(11), TEST_LANDMARKS);
    const player = makePlayer(200, 200);
    const hooks = makeMissionHooks();
    const save: SaveState = { ...DEFAULT_SAVE, completedMissionIds: [], goldMedalMissionIds: [] };

    const stealthMission: MissionData = {
      id: 'm19_stealth_test',
      number: 19,
      act: 4,
      title: 'Stealth Test',
      subtitle: 'Act 4',
      district: 'marina_hills',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 2000,
      goldCriteria: { description: 'Finish completely undetected', noSpotted: true },
      objectives: [
        {
          type: 'STEALTH',
          text: 'Slip past guards',
          targetMarker: 'end',
          value: 2,
          failOnSpotted: true,
        },
      ],
    };

    runner.start(stealthMission, player, hooks);
    expect(hooks.onSpawnStealthGuards).toHaveBeenCalledWith(700, 200, 2);

    // Getting spotted triggers mission failure with clear reason
    const guard = makeNpc({ isStealthGuard: true });
    runner.notifyStealthSpotted(guard, [guard], hooks);
    expect(hooks.onMissionFailed).toHaveBeenCalledTimes(1);
    expect(runner.lastFailReason).toMatch(/spotted/i);
    expect(runner.activeMission).toBeNull();

    // Retry from start & finish undetected -> Gold Medal + ₹500 bonus
    runner.start(stealthMission, player, hooks);
    player.x = 700;
    player.y = 200;
    runner.update(1.0, player, 0, [], save, hooks);

    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
    const [, updatedSave, goldEarned] = (hooks.onMissionFinished as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(goldEarned).toBe(true);
    expect(updatedSave.cash).toBe(DEFAULT_SAVE.cash + 2500);
    expect(updatedSave.goldMedalMissionIds).toContain('m19_stealth_test');
  });

  it('progresses DEFEND_WAVES across multiple waves with wave delay', () => {
    const runner = new MissionRunner(new SeededRng(21), TEST_LANDMARKS);
    const player = makePlayer(200, 200);
    const hooks = makeMissionHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const defendMission: MissionData = {
      id: 'm08_defend_test',
      number: 8,
      act: 2,
      title: 'Club Holdout',
      subtitle: 'Act 2',
      district: 'film_street',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 900,
      objectives: [
        {
          type: 'DEFEND_WAVES',
          text: 'Repel 2 waves',
          targetMarker: 'start',
          waves: 2,
          value: 2,
          enemyGroup: 'zafar_gang',
        },
      ],
    };

    runner.start(defendMission, player, hooks);
    expect(runner.waveCurrent).toBe(1);
    expect(runner.waveTotal).toBe(2);
    expect(hooks.onSpawnMissionEnemies).toHaveBeenCalledWith(200, 200, 2, 'zafar_gang');

    // Wave 1 cleared (no mission targets left) -> starts inter-wave delay
    runner.update(0.1, player, 0, [], save, hooks);
    expect(runner.waveDelayTimer).toBeGreaterThan(0);

    // Wait out inter-wave delay -> spawns final Wave 2 (baseCount + 1 = 3 enemies)
    runner.update(3.0, player, 0, [], save, hooks);
    expect(runner.waveCurrent).toBe(2);
    expect(hooks.onSpawnMissionEnemies).toHaveBeenCalledWith(200, 200, 3, 'zafar_gang');

    // Wave 2 cleared -> mission passes
    runner.update(0.1, player, 0, [], save, hooks);
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
  });

  it('handles ESCORT arrival and VIP elimination failure', () => {
    const runner = new MissionRunner(new SeededRng(33), TEST_LANDMARKS);
    const player = makePlayer(200, 200);
    const hooks = makeMissionHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const escortMission: MissionData = {
      id: 'm15_escort_test',
      number: 15,
      act: 3,
      title: 'Escort Meena',
      subtitle: 'Act 3',
      district: 'film_street',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 1000,
      objectives: [
        {
          type: 'ESCORT',
          text: 'Escort Meena safely',
          targetMarker: 'end',
          vipName: 'Meena',
        },
      ],
    };

    runner.start(escortMission, player, hooks);
    expect(hooks.onSpawnVip).toHaveBeenCalledWith(234, 218, 'Meena');

    const vip = makeNpc({
      role: 'ally',
      isVip: true,
      name: 'Meena',
      x: 690,
      y: 205,
      isMissionTarget: false,
    });

    // VIP killed fails the mission immediately with clear reason
    runner.notifyVipKilled(vip, hooks);
    expect(hooks.onMissionFailed).toHaveBeenCalledTimes(1);
    expect(runner.lastFailReason).toMatch(/Meena/i);

    // Restart and escort VIP to destination
    runner.start(escortMission, player, hooks);
    player.x = 700;
    player.y = 200;
    runner.update(0.1, player, 0, [vip], save, hooks);
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
  });

  it('handles FOLLOW target distance failure and final destination completion', () => {
    const runner = new MissionRunner(new SeededRng(44), TEST_LANDMARKS);
    const player = makePlayer(200, 200);
    const hooks = makeMissionHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const followMission: MissionData = {
      id: 'm14_follow_test',
      number: 14,
      act: 3,
      title: 'Tail Dev',
      subtitle: 'Act 3',
      district: 'film_street',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 800,
      objectives: [
        {
          type: 'FOLLOW',
          text: 'Keep up with Dev',
          targetMarker: 'end',
          waypoints: ['mid', 'end'],
          vipName: 'Inspector Dev',
          followMaxDist: 300,
        },
      ],
    };

    runner.start(followMission, player, hooks);
    expect(hooks.onSpawnFollowTarget).toHaveBeenCalledTimes(1);

    const target = makeNpc({
      role: 'ally',
      isFollowTarget: true,
      name: 'Inspector Dev',
      x: 650,
      y: 200,
      followWaypoints: [
        { x: 450, y: 200 },
        { x: 700, y: 200 },
      ],
      followIdx: 0,
      isMissionTarget: false,
    });

    // Player too far (>300px) for > 3.8s -> fails with clear reason
    runner.update(5.0, player, 0, [target], save, hooks);
    expect(hooks.onMissionFailed).toHaveBeenCalledTimes(1);
    expect(runner.lastFailReason).toMatch(/lost sight/i);

    // Retry and keep close as target finishes route
    runner.start(followMission, player, hooks);
    target.followIdx = 2;
    target.x = 700;
    target.y = 200;
    player.x = 670;
    player.y = 200;
    runner.update(0.2, player, 0, [target], save, hooks);
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
  });

  it('handles TIMED_MULTI_DELIVERY in any order and supports checkpoint retry after failure', () => {
    const runner = new MissionRunner(new SeededRng(55), TEST_LANDMARKS);
    const player = makePlayer(200, 200);
    const hooks = makeMissionHooks();
    const save: SaveState = { ...DEFAULT_SAVE };

    const mission: MissionData = {
      id: 'm22_delivery_test',
      number: 22,
      act: 5,
      title: 'Ink and Blood',
      subtitle: 'Act 5',
      district: 'film_street',
      startMarker: 'start',
      introCutscene: [],
      rewardCash: 1500,
      objectives: [
        { type: 'GO_TO', text: 'Reach press van', targetMarker: 'start' },
        {
          type: 'TIMED_MULTI_DELIVERY',
          text: 'Deliver Ledger copies',
          targetMarker: 'drop_a',
          waypoints: ['drop_a', 'drop_b', 'drop_c'],
          timeLimit: 15,
          checkpoint: true,
        },
      ],
    };

    runner.start(mission, player, hooks);
    // Complete objective 0 -> advances to objective 1 (marked checkpoint: true)
    runner.update(0.1, player, 0, [], save, hooks);
    expect(runner.objectiveIdx).toBe(1);
    expect(runner.checkpointIdx).toBe(1);

    // Let timer expire -> fails mission and saves checkpointIdx=1
    runner.update(16, player, 0, [], save, hooks);
    expect(hooks.onMissionFailed).toHaveBeenCalledTimes(1);
    expect(runner.hasCheckpointRetry()).toBe(true);
    expect(runner.lastCheckpointIdx).toBe(1);

    // Retry from checkpoint -> resumes directly on objective 1
    const retryRes = runner.retryFromCheckpoint(player, hooks);
    expect(retryRes).not.toBeNull();
    expect(retryRes?.mission.id).toBe('m22_delivery_test');
    expect(runner.objectiveIdx).toBe(1);

    // Visit drop_c first, then drop_a, then drop_b (any order!)
    player.x = 720;
    player.y = 200;
    runner.update(1, player, 0, [], save, hooks);
    expect(runner.deliveryVisited.size).toBe(1);

    player.x = 320;
    player.y = 200;
    runner.update(1, player, 0, [], save, hooks);
    expect(runner.deliveryVisited.size).toBe(2);

    player.x = 520;
    player.y = 200;
    runner.update(1, player, 0, [], save, hooks);
    expect(hooks.onMissionFinished).toHaveBeenCalledTimes(1);
  });
});

describe('Phase 4 — Weapons, Dodge Roll, Boat Water Physics & Enemy/Boss AI', () => {
  it('fires 6 shotgun pellets, spawns Molotov FireZone burn damage, explodes grenades, and applies dodge i-frames', () => {
    const combat = new CombatSystem(new SeededRng(77), makeOpenCollision());
    const player = makePlayer(200, 200);
    const cam = makeCam();
    const hooks = makeCombatHooks();
    const npcs: NpcEntity[] = [];
    const bullets: BulletEntity[] = [];
    const thrown: ThrownProjectile[] = [];
    const fireZones: FireZone[] = [];

    // Shotgun fires 6 pellets
    player.weapon = 'shotgun';
    combat.performPlayerAttack(player, cam, 0, npcs, bullets, hooks, thrown);
    expect(bullets.length).toBe(WEAPONS.shotgun.pellets);
    expect(bullets.length).toBe(6);

    // Molotov throws projectile -> shatters into burning FireZone -> damages enemy inside
    player.weapon = 'molotov';
    combat.performPlayerAttack(player, cam, 0, npcs, bullets, hooks, thrown);
    expect(thrown.length).toBe(1);
    expect(thrown[0].kind).toBe('molotov');

    for (let i = 0; i < 40; i++) {
      combat.updateThrownAndFire(0.05, player, cam, npcs, thrown, fireZones, hooks);
    }
    expect(fireZones.length).toBeGreaterThanOrEqual(1);

    const enemyInFire = makeNpc({ x: fireZones[0].x, y: fireZones[0].y, hp: 50, maxHp: 50 });
    npcs.push(enemyInFire);
    combat.updateThrownAndFire(0.5, player, cam, npcs, thrown, fireZones, hooks);
    expect(enemyInFire.hp).toBeLessThan(50);

    // Grenade explodes and deals AoE damage
    const grenadeTarget = makeNpc({ id: 2, x: 520, y: 200, hp: 90, maxHp: 90 });
    npcs.push(grenadeTarget);
    combat.throwProjectile('grenade', 510, 200, 0, true, thrown, 10);
    for (let i = 0; i < 35; i++) {
      combat.updateThrownAndFire(0.05, player, cam, npcs, thrown, fireZones, hooks);
    }
    expect(hooks.onExplosionAudio).toHaveBeenCalled();
    expect(grenadeTarget.hp).toBeLessThan(90);

    // Dodge roll grants i-frames against incoming damage
    const hpBefore = player.hp;
    const armourBefore = player.armour;
    player.dodgeTimer = 0.25;
    combat.damagePlayer(player, cam, 40, hooks);
    expect(player.hp).toBe(hpBefore);
    expect(player.armour).toBe(armourBefore);
  });

  it('moves speedboat on Marina Bay water with stern wake spray and ignores road spike strips', () => {
    const physics = new VehiclePhysicsSystem(new SeededRng(88), makeOpenCollision());
    const player = makePlayer(1800, SEA_START_Y + 260);
    player.vehicleId = 1;
    const cam = makeCam();

    const boat: VehicleEntity = {
      id: 1,
      kind: 'speedboat',
      x: 1800,
      y: SEA_START_Y + 260,
      prevX: 1800,
      prevY: SEA_START_Y + 260,
      vx: 0,
      vy: 0,
      angle: 0,
      prevAngle: 0,
      hp: VEHICLE_SPECS.speedboat.maxHp,
      maxHp: VEHICLE_SPECS.speedboat.maxHp,
      driverIsPlayer: true,
      isPolice: false,
      isTraffic: false,
      isMissionVehicle: true,
      sirenPhase: 0,
      hitFlash: 0,
      airTimer: 0,
      aiLaneDir: 0,
      aiTurnCooldown: 0,
    };

    const spike: SpikeStripEntity = {
      id: 1,
      x: 1825,
      y: SEA_START_Y + 260,
      angle: 0,
      length: 110,
      width: 18,
      triggered: false,
    };

    const hooks: VehiclePhysicsHooks = {
      isKeyHeld: (k) => k === 'w',
      onCrashAudio: vi.fn(),
      onHitstop: vi.fn(),
      onAddSkid: vi.fn(),
      onSpawnParticle: vi.fn(),
      onSpawnBurst: vi.fn(),
      onDamageNpc: vi.fn(),
      onAddWantedHeat: vi.fn(),
      onSpikeStripHit: vi.fn(),
    };

    for (let i = 0; i < 30; i++) {
      physics.update(1 / 60, player, cam, 0, [boat], [], hooks, i / 60, [spike]);
    }

    expect(boat.x).toBeGreaterThan(1815);
    expect(boat.tiresPopped).toBeFalsy();
    expect(hooks.onSpikeStripHit).not.toHaveBeenCalled();
    expect(hooks.onSpawnParticle).toHaveBeenCalled();
  });

  it('triggers stealth guard detection, sniper laser shot, and multi-phase boss transitions', () => {
    const ai = new AiSystem(new SeededRng(99), makeOpenCollision());
    const player = makePlayer(380, 200);
    const aiHooks: AiHooks = {
      onFireNpcBullet: vi.fn(),
      onMeleeDamagePlayer: vi.fn(),
      onStealthSpotted: vi.fn(),
      onBossPhaseChange: vi.fn(),
      onBossThrowMolotov: vi.fn(),
    };

    // Stealth guard facing right sees player directly ahead -> alert reaches 100 -> onStealthSpotted
    const guard = makeNpc({
      id: 10,
      x: 260,
      y: 200,
      angle: 0,
      isStealthGuard: true,
      visionRange: 250,
      visionHalfAngle: 0.7,
      alertLevel: 0,
      patrolPoints: [{ x: 260, y: 200 }],
      patrolIdx: 0,
    });
    for (let i = 0; i < 20; i++) {
      ai.update(0.1, i * 0.1, player, [guard], aiHooks);
    }
    expect(aiHooks.onStealthSpotted).toHaveBeenCalled();

    // Sniper charges laser then fires high-speed round
    const sniper = makeNpc({
      id: 11,
      x: 120,
      y: 200,
      archetype: 'sniper',
      sniperCharge: 0,
      fireCooldown: 0,
    });
    for (let i = 0; i < 16; i++) {
      ai.update(0.1, i * 0.1, player, [sniper], aiHooks);
    }
    expect(aiHooks.onFireNpcBullet).toHaveBeenCalled();

    // Multi-phase Rathnavel boss transitions Phase 1 -> Phase 3 and throws Molotov
    const boss = makeNpc({
      id: 12,
      x: 250,
      y: 200,
      role: 'boss',
      archetype: 'boss_rathnavel',
      name: 'Selvam Rathnavel',
      bossPhase: 1,
      bossMolotovCooldown: 0,
      hp: 120, // < 35% of 460 -> enters Phase 3
      maxHp: 460,
      weapon: 'smg',
    });
    ai.update(0.1, 1.0, player, [boss], aiHooks);
    expect(boss.bossPhase).toBe(3);
    expect(aiHooks.onBossPhaseChange).toHaveBeenCalledWith(boss, 3);
    expect(aiHooks.onBossThrowMolotov).toHaveBeenCalled();
  });
});

describe('Phase 4 — Rebuilt Missions, Content Totals & Completion Tracker', () => {
  it('rebuilt missions 6, 8, 12, 15, 19, 21, 22, 23, 24 use Phase 4 mechanics and content counts match targets', () => {
    expect(MAIN_MISSIONS.length).toBe(25);
    expect(FILM_REELS.length).toBe(50);
    expect(STUNT_RAMPS.length).toBe(25);
    expect(VEHICLE_SPECS.speedboat.isBoat).toBe(true);
    expect(LANDMARKS.sundari_pier_water).toBeDefined();

    const byId = new Map(MAIN_MISSIONS.map((m) => [m.id, m]));
    expect(byId.get('m06_premiere_night')?.objectives.some((o) => o.type === 'STEALTH')).toBe(true);
    expect(byId.get('m08_neon_lotus')?.objectives.some((o) => o.type === 'DEFEND_WAVES')).toBe(true);
    expect(
      byId.get('m12_moonlight_crossing')?.objectives.some((o) => o.spawnVehicle === 'speedboat')
    ).toBe(true);
    expect(
      byId.get('m12_moonlight_crossing')?.objectives.some((o) => o.type === 'TIMED_MULTI_DELIVERY')
    ).toBe(true);
    expect(byId.get('m14_rooftop_confession')?.objectives.some((o) => o.type === 'FOLLOW')).toBe(true);
    expect(byId.get('m15_dead_air')?.objectives.some((o) => o.type === 'DEFEND_WAVES')).toBe(true);
    expect(byId.get('m15_dead_air')?.objectives.some((o) => o.type === 'ESCORT')).toBe(true);
    expect(
      byId.get('m19_commissioners_dinner')?.objectives.some((o) => o.type === 'STEALTH' && o.failOnSpotted)
    ).toBe(true);
    expect(byId.get('m21_regals_last_show')?.objectives.some((o) => o.type === 'DEFEND_WAVES')).toBe(true);
    expect(
      byId.get('m22_ink_and_blood')?.objectives.some((o) => o.type === 'TIMED_MULTI_DELIVERY')
    ).toBe(true);
    expect(
      byId.get('m23_port_siege')?.objectives.some((o) => o.enemyGroup === 'boss_captain')
    ).toBe(true);
    expect(
      byId.get('m24_the_lighthouse')?.objectives.some((o) => o.enemyGroup === 'boss_rathnavel')
    ).toBe(true);

    // Side activities include Bay Boat Run and Loan Collection
    const sideIds = SIDE_MISSIONS.map((s) => s.id);
    expect(sideIds).toContain('s08_bay_smuggler_run');
    expect(sideIds).toContain('s09_loan_collection');

    // Completion tracker computes 0% on fresh save and 100% on fully completed save
    const emptyStats = computeCompletionStats(DEFAULT_SAVE);
    expect(emptyStats.totalPct).toBe(0);

    const goldEligible = MAIN_MISSIONS.filter((m) => Boolean(m.goldCriteria));
    const fullSave: SaveState = {
      ...DEFAULT_SAVE,
      completedMissionIds: MAIN_MISSIONS.map((m) => m.id),
      completedSideIds: SIDE_MISSIONS.map((s) => s.id),
      collectedReels: FILM_REELS.map((r) => r.id),
      completedJumps: STUNT_RAMPS.map((j) => j.id),
      goldMedalMissionIds: goldEligible.map((m) => m.id),
    };
    const fullStats = computeCompletionStats(fullSave, {
      storyTotal: MAIN_MISSIONS.length,
      sideTotal: SIDE_MISSIONS.length,
      reelsTotal: FILM_REELS.length,
      jumpsTotal: STUNT_RAMPS.length,
      goldTotal: goldEligible.length,
    });
    expect(fullStats.totalPct).toBe(100);
  });
});
```

### `src/game/__tests__/phase5AudioAndStory.test.ts` (218 lines)

```ts
import { describe, expect, it } from 'vitest';
import {
  ADAPTIVE_LAYER_GAINS,
  computeSpatialMix,
  DEFAULT_OGG_MANIFEST,
  MarinaAudio,
} from '../audio';
import {
  getDistrictLabel,
  getMissingLocaleKeys,
  getTextSpeedConfig,
  STRINGS_EN,
  t,
} from '../i18n';
import { MAIN_MISSIONS } from '../missions';
import { DEFAULT_SETTINGS, loadSettings } from '../save';
import { CameraState, NpcEntity } from '../simTypes';
import { CutsceneDirector } from '../systems/cutsceneDirector';
import { LandmarkMarker } from '../types';
import { LANDMARKS } from '../worldData';

const TEST_LANDMARKS: Record<string, LandmarkMarker> = {
  prison_gate: { id: 'prison_gate', name: 'Central Prison', district: 'harbour_row', x: 500, y: 1200 },
  gears_garage: { id: 'gears_garage', name: 'Gears Garage', district: 'harbour_row', x: 900, y: 1400 },
};

describe('Phase 5 — Audio Engine (OGG fallback, Adaptive Layers, Ambience, Spatial SFX)', () => {
  it('computes stereo pan and distance attenuation accurately', () => {
    const center = computeSpatialMix(100, 100, 100, 100, 900);
    expect(center.pan).toBe(0);
    expect(center.gain).toBeCloseTo(1, 5);

    const farRight = computeSpatialMix(600, 100, 100, 100, 900);
    expect(farRight.pan).toBeGreaterThan(0.9);
    expect(farRight.gain).toBeGreaterThan(0);
    expect(farRight.gain).toBeLessThan(0.5);

    const left = computeSpatialMix(-200, 100, 100, 100, 900);
    expect(left.pan).toBeLessThan(-0.5);
    expect(left.gain).toBeGreaterThan(0);

    const outOfRange = computeSpatialMix(1500, 100, 100, 100, 900);
    expect(outOfRange.gain).toBe(0);
  });

  it('tracks adaptive music intensity layers, district ambience, listener position, and OGG manifest fallback', async () => {
    const audio = new MarinaAudio();
    expect(audio.getMusicIntensity()).toBe('calm');
    audio.setMusicIntensity('tension');
    expect(audio.getMusicIntensity()).toBe('tension');
    audio.setMusicIntensity('chase');
    expect(audio.getMusicIntensity()).toBe('chase');

    expect(ADAPTIVE_LAYER_GAINS.calm.chase).toBe(0);
    expect(ADAPTIVE_LAYER_GAINS.tension.tension).toBeGreaterThan(0);
    expect(ADAPTIVE_LAYER_GAINS.chase.chase).toBe(1);

    audio.setDistrictAmbience('film_street');
    expect(audio.getActiveDistrict()).toBe('film_street');
    audio.setDistrictAmbience('marina_hills');
    expect(audio.getActiveDistrict()).toBe('marina_hills');

    audio.setListenerPosition(1234, 567);
    expect(audio.getListenerPosition()).toEqual({ x: 1234, y: 567 });

    // Missing .ogg files fail gracefully with 0 loaded buffers (procedural synth fallback stays active)
    const mock404Fetch = (async () =>
      ({ ok: false, status: 404, headers: new Headers() } as Response)) as typeof fetch;
    const loaded = await audio.loadAudioManifest(DEFAULT_OGG_MANIFEST, mock404Fetch);
    expect(loaded).toBe(0);
    expect(audio.hasLoadedBuffer('sfx_gunshot')).toBe(false);

    // Registering a decoded buffer marks cue as OGG-backed
    const fakeBuffer = {} as AudioBuffer;
    audio.registerBuffer('sfx_gunshot', fakeBuffer);
    expect(audio.hasLoadedBuffer('sfx_gunshot')).toBe(true);

    audio.dispose();
  });
});

describe('Phase 5 — Cutscene Director & Mission Choreography', () => {
  it('pans camera smoothly, triggers screen shake, walks scripted NPCs, and cleans up on end/skip', () => {
    const director = new CutsceneDirector(TEST_LANDMARKS);
    const cam: CameraState = { x: 400, y: 1150, prevX: 400, prevY: 1150, shake: 0, demoTime: 0 };
    const npcs: NpcEntity[] = [];

    director.startScene(
      'prison_gate',
      {
        speaker: 'guard',
        speakerName: 'PRISON GUARD',
        expression: 'neutral',
        text: 'Sign here.',
        cameraTarget: 'prison_gate',
        cameraOffset: { x: 50, y: 0 },
        screenShake: 10,
        transition: 'fade',
        actorMoves: [
          {
            actorId: 'kai_cs',
            name: 'Kai',
            role: 'ally',
            fromOffset: { x: -60, y: 0 },
            toOffset: { x: 40, y: 0 },
            speed: 100,
          },
        ],
      },
      cam,
      npcs
    );

    expect(director.active).toBe(true);
    expect(cam.shake).toBeGreaterThanOrEqual(10);
    expect(director.getActiveActorIds()).toContain('kai_cs');
    expect(npcs.length).toBe(1);
    const startX = npcs[0].x;

    // Step 1.2s of cutscene animation
    for (let i = 0; i < 24; i++) {
      director.update(0.05, cam, npcs);
    }

    // Camera moved toward targetCamX (550), shake decayed, actor walked right toward 540
    expect(cam.x).toBeGreaterThan(510);
    expect(cam.shake).toBe(0);
    expect(npcs[0].x).toBeGreaterThan(startX + 80);

    // Advancing beat to a new landmark redirects camera pan
    director.applyBeat(
      {
        speaker: 'gears',
        speakerName: 'GEARS',
        expression: 'warm',
        text: 'Back to the garage.',
        cameraTarget: 'gears_garage',
      },
      cam,
      npcs
    );
    expect(director.targetCamX).toBe(900);
    expect(director.targetCamY).toBe(1400);

    // Skipping or ending cutscene cleans up all scripted actors
    director.endScene(npcs);
    expect(director.active).toBe(false);
    expect(npcs.length).toBe(0);
    expect(director.getActiveActorIds().length).toBe(0);
  });

  it('references valid landmarks in all choreographed story cutscenes', () => {
    let choreographedLines = 0;
    for (const mission of MAIN_MISSIONS) {
      const allLines = [...mission.introCutscene, ...(mission.outroCutscene ?? [])];
      for (const line of allLines) {
        if (line.cameraTarget) {
          expect(LANDMARKS[line.cameraTarget]).toBeDefined();
          choreographedLines++;
        }
      }
    }
    expect(choreographedLines).toBeGreaterThanOrEqual(10);
  });
});

describe('Phase 5 — Subtitles, Text Speed & i18n String Tables', () => {
  it('supports text-speed presets and validates persisted subtitle/locale settings', () => {
    const slow = getTextSpeedConfig('slow');
    const normal = getTextSpeedConfig('normal');
    const fast = getTextSpeedConfig('fast');
    const instant = getTextSpeedConfig('instant');

    expect(slow.intervalMs).toBeGreaterThan(normal.intervalMs);
    expect(normal.intervalMs).toBeGreaterThan(fast.intervalMs);
    expect(instant.instant).toBe(true);

    const mockStorage = {
      getItem: () =>
        JSON.stringify({
          locale: 'ta',
          subtitlesEnabled: false,
          subtitleSize: 'large',
          textSpeed: 'fast',
        }),
    };
    const loaded = loadSettings(mockStorage);
    expect(loaded.locale).toBe('ta');
    expect(loaded.subtitlesEnabled).toBe(false);
    expect(loaded.subtitleSize).toBe('large');
    expect(loaded.textSpeed).toBe('fast');

    // Invalid locale falls back cleanly to default ('en')
    const badStorage = { getItem: () => JSON.stringify({ locale: 'xx', textSpeed: 'warp' }) };
    const fallback = loadSettings(badStorage);
    expect(fallback.locale).toBe(DEFAULT_SETTINGS.locale);
    expect(fallback.textSpeed).toBe(DEFAULT_SETTINGS.textSpeed);
  });

  it('resolves English, Tamil, and Hindi strings with parameter interpolation and clean fallback', () => {
    expect(Object.keys(STRINGS_EN).length).toBeGreaterThan(50);
    expect(getMissingLocaleKeys('en')).toEqual([]);

    expect(t('en', 'result.missionOf', { num: 14 })).toBe('MISSION 14 OF 25');
    expect(t('ta', 'result.missionPassed')).toBe('பணி வெற்றி');
    expect(t('hi', 'result.missionPassed')).toBe('मिशन सफल');

    // Untranslated key in Tamil/Hindi seamlessly falls back to English
    expect(t('ta', 'result.missionOf', { num: 5 })).toBe('MISSION 5 OF 25');
    expect(t('hi', 'result.missionOf', { num: 5 })).toBe('MISSION 5 OF 25');

    // Localized district names
    expect(getDistrictLabel('en', 'harbour_row')).toBe('Harbour Row');
    expect(getDistrictLabel('ta', 'harbour_row')).toBe('துறைமுக வீதி');
    expect(getDistrictLabel('hi', 'harbour_row')).toBe('हार्बर रो');
  });
});
```

### `src/game/__tests__/phase6ShipReady.test.ts` (292 lines)

```ts
import { describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_KEY_BINDINGS,
  formatKeyLabel,
  getAccessiblePalette,
  sanitizeKeyBindings,
} from '../accessibility';
import { MarinaAudio } from '../audio';
import {
  autosaveState,
  CURRENT_SAVE_VERSION,
  DEFAULT_SAVE,
  DEFAULT_SETTINGS,
  deleteSlotSave,
  exportSlotJson,
  getActiveSlotId,
  hasAnySavedSlot,
  importSlotJson,
  listSaveSlots,
  loadSettings,
  loadSlotSave,
  persistSettings,
  SAVE_KEY,
  saveToSlot,
  setActiveSlotId,
} from '../save';
import { InputManager } from '../systems/input';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

function createFakeCanvasAndWindow() {
  const listeners = new Map<string, Array<(e: unknown) => void>>();
  const fakeWindow = {
    addEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      list.push(fn);
      listeners.set(type, list);
    },
    removeEventListener: (type: string, fn: (e: unknown) => void) => {
      const list = listeners.get(type) ?? [];
      listeners.set(
        type,
        list.filter((f) => f !== fn)
      );
    },
    dispatch: (type: string, event: unknown) => {
      for (const fn of listeners.get(type) ?? []) fn(event);
    },
  };

  const canvas = {
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 800, height: 600 }),
  } as unknown as HTMLCanvasElement;

  return { fakeWindow, canvas };
}

describe('Phase 6 — Accessibility Palette & Key Rebinding', () => {
  it('provides distinct high-contrast palettes for deuteranopia, protanopia, and tritanopia', () => {
    const standard = getAccessiblePalette('none');
    const deut = getAccessiblePalette('deuteranopia');
    const prot = getAccessiblePalette('protanopia');
    const trit = getAccessiblePalette('tritanopia');

    expect(deut.enemy).not.toBe(standard.enemy);
    expect(deut.ally).not.toBe(deut.enemy);
    expect(prot.enemy).not.toBe(prot.ally);
    expect(trit.police).not.toBe(trit.enemy);
    expect(deut.sirenPrimaryHex).not.toBe(deut.sirenSecondaryHex);
  });

  it('sanitizes key bindings and formats key labels cleanly', () => {
    const sanitized = sanitizeKeyBindings({
      moveUp: 'I',
      fire: 'Spacebar',
      pause: 'Esc',
      dodge: 12345, // invalid -> falls back to default
    });

    expect(sanitized.moveUp).toBe('i');
    expect(sanitized.fire).toBe(' ');
    expect(sanitized.pause).toBe('escape');
    expect(sanitized.dodge).toBe(DEFAULT_KEY_BINDINGS.dodge);
    expect(formatKeyLabel(' ')).toBe('SPACE');
    expect(formatKeyLabel('arrowup')).toBe('↑');
    expect(formatKeyLabel('f')).toBe('F');
  });

  it('handles custom keybindings, virtual touch controls, and Gamepad API polling in InputManager', () => {
    const { fakeWindow, canvas } = createFakeCanvasAndWindow();
    const prevWindow = globalThis.window;
    (globalThis as unknown as { window: unknown }).window = fakeWindow;

    const onInteract = vi.fn();
    const onDodge = vi.fn();
    const onCycleRadio = vi.fn();
    const onPause = vi.fn();

    const input = new InputManager(
      canvas,
      {
        getMode: () => 'PLAYING',
        onUnlockAudio: vi.fn(),
        onTogglePause: onPause,
        onToggleMap: vi.fn(),
        onCycleRadio: onCycleRadio,
        onHorn: vi.fn(),
        onInteractOrVehicle: onInteract,
        onCycleWeapon: vi.fn(),
        onSelectWeapon: vi.fn(),
        onDodgeRoll: onDodge,
      },
      {
        ...DEFAULT_KEY_BINDINGS,
        moveUp: 'i',
        interact: 'g',
        dodge: 'v',
      }
    );

    // Custom keydown triggers rebound interact & movement
    fakeWindow.dispatch('keydown', { key: 'g', repeat: false, preventDefault: vi.fn() });
    expect(onInteract).toHaveBeenCalledTimes(1);

    fakeWindow.dispatch('keydown', { key: 'i', repeat: false, preventDefault: vi.fn() });
    expect(input.getMoveVector().y).toBe(-1);
    fakeWindow.dispatch('keyup', { key: 'i' });
    expect(input.getMoveVector().y).toBe(0);

    // Virtual touch stick + discrete pulse
    input.setVirtualStick(0.8, -0.6);
    const vMove = input.getMoveVector();
    expect(vMove.x).toBeCloseTo(0.8, 2);
    expect(vMove.y).toBeCloseTo(-0.6, 2);
    input.triggerVirtualPulse('dodge');
    expect(onDodge).toHaveBeenCalledTimes(1);
    input.setVirtualStick(0, 0);

    // Gamepad API polling (left stick, right stick aim, RT fire, RB radio)
    const buttons = Array.from({ length: 16 }, () => ({ pressed: false, touched: false, value: 0 }));
    buttons[5] = { pressed: true, touched: true, value: 1 }; // RB -> cycle radio
    buttons[7] = { pressed: true, touched: true, value: 0.9 }; // RT -> fire/throttle
    const mockPad = {
      id: 'Marina Test Controller',
      index: 0,
      connected: true,
      axes: [0.75, 0, 0, -1],
      buttons,
      mapping: 'standard',
      timestamp: 100,
    } as unknown as Gamepad;

    input.pollGamepad([mockPad]);
    expect(input.gamepadConnected).toBe(true);
    expect(input.isActionHeld('fire')).toBe(true);
    expect(input.getDriveInput().throttle).toBeGreaterThan(0.7);
    expect(input.getAimVector()?.y).toBeLessThan(-0.9);
    expect(onCycleRadio).toHaveBeenCalledTimes(1);

    // Edge-trigger debounce: holding RB on next frame should NOT double-trigger radio
    input.pollGamepad([mockPad]);
    expect(onCycleRadio).toHaveBeenCalledTimes(1);

    input.dispose();
    (globalThis as unknown as { window: unknown }).window = prevWindow;
  });
});

describe('Phase 6 — Multi-Slot Saves, Autosave, Migrations & Settings', () => {
  it('auto-migrates legacy single-key saves into slot_1 and supports 3 slots + autosave', () => {
    const storage = createMemoryStorage();
    // Pre-Phase-6 legacy save in SAVE_KEY
    storage.setItem(
      SAVE_KEY,
      JSON.stringify({
        money: 4800,
        missionsCompleted: ['m01_gate_open', 'm02_static_on_the_line'],
        unlockedWeapons: ['pistol'],
      })
    );

    const slots = listSaveSlots(storage);
    expect(slots).toHaveLength(4);
    expect(slots[0].slotId).toBe('slot_1');
    expect(slots[0].isEmpty).toBe(false);
    expect(slots[0].version).toBe(CURRENT_SAVE_VERSION);
    expect(slots[0].cash).toBe(4800);
    expect(slots[0].completedMissions).toBe(2);
    expect(slots[1].isEmpty).toBe(true);

    // Save distinct campaign to slot_2 and autosave
    saveToSlot(
      'slot_2',
      {
        ...DEFAULT_SAVE,
        cash: 12500,
        completedMissionIds: ['m01_gate_open', 'm02_static_on_the_line', 'm03_maharaja_offer'],
        currentMissionIndex: 3,
      },
      storage
    );
    autosaveState({ ...DEFAULT_SAVE, cash: 9999 }, storage);
    setActiveSlotId('slot_2', storage);

    expect(getActiveSlotId(storage)).toBe('slot_2');
    expect(loadSlotSave('slot_2', storage).cash).toBe(12500);
    expect(loadSlotSave('autosave', storage).cash).toBe(9999);
    expect(hasAnySavedSlot(storage)).toBe(true);

    // Export and import JSON into slot_3
    const exported = exportSlotJson('slot_2', storage);
    const imported = importSlotJson('slot_3', exported, storage);
    expect(imported).not.toBeNull();
    expect(imported?.cash).toBe(12500);
    expect(loadSlotSave('slot_3', storage).completedMissionIds).toHaveLength(3);

    // Reject corrupted JSON import safely
    expect(importSlotJson('slot_3', '{not valid json', storage)).toBeNull();

    // Delete slot_2 cleanly
    deleteSlotSave('slot_2', storage);
    const afterDelete = listSaveSlots(storage);
    expect(afterDelete.find((s) => s.slotId === 'slot_2')?.isEmpty).toBe(true);
  });

  it('persists and clamps Phase 6 volume sliders, accessibility flags, and keybindings', () => {
    const storage = createMemoryStorage();
    persistSettings(
      {
        ...DEFAULT_SETTINGS,
        masterVolume: 0.65,
        musicVolume: 0.4,
        sfxVolume: 1.5, // should clamp to 1.0
        radioVolume: -0.2, // should clamp to 0.0
        screenShake: false,
        reducedFlashing: true,
        colorblindMode: 'deuteranopia',
        touchControls: 'on',
        keyBindings: { ...DEFAULT_KEY_BINDINGS, interact: 'e' },
      },
      storage
    );

    const loaded = loadSettings(storage);
    expect(loaded.masterVolume).toBe(0.65);
    expect(loaded.musicVolume).toBe(0.4);
    expect(loaded.sfxVolume).toBe(1);
    expect(loaded.radioVolume).toBe(0);
    expect(loaded.screenShake).toBe(false);
    expect(loaded.reducedFlashing).toBe(true);
    expect(loaded.colorblindMode).toBe('deuteranopia');
    expect(loaded.touchControls).toBe('on');
    expect(loaded.keyBindings?.interact).toBe('e');
  });

  it('clamps and tracks master/music/sfx/radio volumes in MarinaAudio', () => {
    const audio = new MarinaAudio();
    audio.setVolumes({ master: 0.5, music: 0.25, sfx: 2.0, radio: -1 });
    expect(audio.getVolumes()).toEqual({
      master: 0.5,
      music: 0.25,
      sfx: 1,
      radio: 0,
    });
    audio.dispose();
  });
});
```

### `src/game/__tests__/save.test.ts` (113 lines)

```ts
import { describe, expect, it } from 'vitest';
import { SeededRng } from '../rng';
import {
  CURRENT_SAVE_VERSION,
  DEFAULT_SAVE,
  hasSavedProgress,
  loadSaveState,
  migrateSaveState,
  persistSaveState,
  resetSaveState,
} from '../save';

function createMemoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(key: string) {
      return map.has(key) ? map.get(key)! : null;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    removeItem(key: string) {
      map.delete(key);
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
  };
}

describe('Save & Migration System', () => {
  it('migrates legacy v0/v1 saves with aliased fields and missing version', () => {
    const legacyRaw = {
      money: 2450,
      missionsCompleted: ['m01_gate_open', 'm02_static_on_the_line', 'm01_gate_open'],
      unlockedWeapons: ['pistol', 'invalid_laser'],
      collectedReels: ['reel_1', 'reel_1'],
    };

    const migrated = migrateSaveState(legacyRaw);
    expect(migrated.version).toBe(CURRENT_SAVE_VERSION);
    expect(migrated.cash).toBe(2450);
    expect(migrated.completedMissionIds).toEqual(['m01_gate_open', 'm02_static_on_the_line']);
    expect(migrated.currentMissionIndex).toBe(2);
    expect(migrated.unlockedWeapons).toEqual(['fists', 'pistol']);
    expect(migrated.collectedReels).toEqual(['reel_1']);
    expect(migrated.respect).toBe(100);
  });

  it('recovers gracefully from corrupted or negative save values', () => {
    const corrupted = {
      cash: -999,
      currentMissionIndex: 999,
      unlockedWeapons: [],
      epilogueChoice: 'bogus_choice',
    };

    const migrated = migrateSaveState(corrupted);
    expect(migrated.cash).toBe(0);
    expect(migrated.currentMissionIndex).toBe(24);
    expect(migrated.unlockedWeapons).toEqual(['fists']);
    expect(migrated.epilogueChoice).toBeUndefined();

    expect(migrateSaveState(null)).toEqual(DEFAULT_SAVE);
  });

  it('persists, loads, detects progress, and resets via Storage interface', () => {
    const storage = createMemoryStorage();
    expect(hasSavedProgress(storage)).toBe(false);

    persistSaveState(
      {
        ...DEFAULT_SAVE,
        cash: 3200,
        completedMissionIds: ['m01_gate_open'],
        currentMissionIndex: 1,
        epilogueChoice: 'stay_rebuild',
      },
      storage
    );

    expect(hasSavedProgress(storage)).toBe(true);
    const loaded = loadSaveState(storage);
    expect(loaded.version).toBe(CURRENT_SAVE_VERSION);
    expect(loaded.cash).toBe(3200);
    expect(loaded.epilogueChoice).toBe('stay_rebuild');

    const fresh = resetSaveState(storage);
    expect(fresh).toEqual(DEFAULT_SAVE);
    expect(hasSavedProgress(storage)).toBe(false);
  });
});

describe('SeededRng', () => {
  it('produces identical deterministic sequences for identical seeds', () => {
    const a = new SeededRng(19870815);
    const b = new SeededRng(19870815);

    const seqA = Array.from({ length: 12 }, () => a.next());
    const seqB = Array.from({ length: 12 }, () => b.next());
    expect(seqA).toEqual(seqB);

    a.reset();
    expect(a.next()).toBe(seqA[0]);
  });
});
```

### `src/game/__tests__/spatialGrid.test.ts` (149 lines)

```ts
import { describe, expect, it } from 'vitest';
import rawMarinaMap from '../data/marinaMap.json';
import { loadMarinaMap, MapValidationError, validateMapJson } from '../mapLoader';
import { SpatialHashGrid } from '../spatialGrid';

describe('SpatialHashGrid', () => {
  it('detects collisions accurately for single-cell and multi-cell buildings', () => {
    const grid = new SpatialHashGrid(128);
    grid.insert({ id: 'b1', x: 100, y: 100, w: 220, h: 180 }); // spans multiple 128px cells
    grid.insert({ id: 'b2', x: 900, y: 900, w: 60, h: 60 });

    expect(grid.size).toBe(2);
    // Inside b1
    expect(grid.collidesCircle(150, 150, 10)).toBe(true);
    // Touching edge of b1
    expect(grid.collidesCircle(95, 150, 8)).toBe(true);
    // Clearly outside both
    expect(grid.collidesCircle(500, 500, 20)).toBe(false);
    // Touching b2
    expect(grid.collidesCircle(895, 920, 10)).toBe(true);
  });

  it('deduplicates multi-cell items in queryRect and queryCircle', () => {
    const grid = new SpatialHashGrid(64);
    grid.insert({ id: 'wide', x: 10, y: 10, w: 300, h: 300 });

    const rectHits = grid.queryRect(0, 0, 400, 400);
    expect(rectHits).toHaveLength(1);
    expect(rectHits[0].id).toBe('wide');

    const circleHits = grid.queryCircle(150, 150, 100);
    expect(circleHits).toHaveLength(1);
    expect(circleHits[0].id).toBe('wide');
  });

  it('clears all indexed entries cleanly', () => {
    const grid = new SpatialHashGrid(128);
    grid.insert({ id: 'a', x: 0, y: 0, w: 50, h: 50 });
    expect(grid.collidesCircle(25, 25, 5)).toBe(true);

    grid.clear();
    expect(grid.size).toBe(0);
    expect(grid.collidesCircle(25, 25, 5)).toBe(false);
  });

  it('matches linear collision results across the validated Marina JSON map', () => {
    const loaded = loadMarinaMap(rawMarinaMap, 256);
    expect(loaded.buildings.length).toBeGreaterThan(20);
    expect(loaded.buildingGrid.size).toBe(loaded.buildings.length);

    // Every building center must collide; open road center must not collide
    for (const b of loaded.buildings) {
      expect(loaded.buildingGrid.collidesCircle(b.x + b.w / 2, b.y + b.h / 2, 4)).toBe(true);
    }
    // Central Port Causeway road center (y = 1446)
    expect(loaded.buildingGrid.collidesCircle(1500, 1446, 12)).toBe(false);
  });
});

describe('MapLoader & Validator', () => {
  it('rejects malformed maps with descriptive MapValidationError', () => {
    expect(() => validateMapJson({ format: 'wrong', width: -10 })).toThrow(MapValidationError);
    expect(() =>
      validateMapJson({
        format: 'marina-map-v1',
        width: 1000,
        height: 1000,
        seaStartY: 800,
        bayEastX: 900,
        roads: [],
        buildings: [
          { id: 'dup', x: 10, y: 10, w: 50, h: 50, district: 'harbour_row' },
          { id: 'dup', x: 80, y: 10, w: 50, h: 50, district: 'harbour_row' },
        ],
        landmarks: [],
        vehicleSpawns: [],
      })
    ).toThrow(/Duplicate building id/);
  });

  it('adapts and validates Tiled JSON exports', () => {
    const tiledSample = {
      type: 'map',
      width: 40,
      height: 30,
      tilewidth: 32,
      tileheight: 32,
      layers: [
        {
          name: 'roads',
          type: 'objectgroup',
          objects: [{ id: 1, name: 'Main Ave', x: 64, y: 128, width: 640, height: 96 }],
        },
        {
          name: 'buildings',
          type: 'objectgroup',
          objects: [{ id: 2, name: 'Cinema', x: 200, y: 300, width: 160, height: 120 }],
        },
        {
          name: 'landmarks',
          type: 'objectgroup',
          objects: [{ id: 3, name: 'Regal', x: 280, y: 440 }],
        },
        {
          name: 'spawns',
          type: 'objectgroup',
          objects: [{ id: 4, x: 100, y: 150, rotation: 90 }],
        },
      ],
    };

    const map = loadMarinaMap(tiledSample);
    expect(map.width).toBe(1280);
    expect(map.roads).toHaveLength(1);
    expect(map.buildings).toHaveLength(1);
    expect(map.buildingGrid.collidesCircle(240, 340, 10)).toBe(true);
    expect(map.vehicleSpawns).toHaveLength(1);
  });

  it('adapts and validates LDtk JSON exports', () => {
    const ldtkSample = {
      levels: [
        {
          identifier: 'HarbourSlice',
          pxWid: 2048,
          pxHei: 1536,
          layerInstances: [
            {
              __identifier: 'Entities',
              __type: 'Entities',
              entityInstances: [
                { __identifier: 'Road', px: [100, 200], width: 800, height: 100, fieldInstances: [] },
                { __identifier: 'Building', iid: 'b_ldtk', px: [400, 400], width: 140, height: 140, fieldInstances: [] },
                { __identifier: 'Landmark', px: [470, 560], width: 32, height: 32, fieldInstances: [] },
                { __identifier: 'VehicleSpawn', px: [180, 240], width: 32, height: 32, fieldInstances: [] },
              ],
            },
          ],
        },
      ],
    };

    const map = loadMarinaMap(ldtkSample);
    expect(map.name).toBe('HarbourSlice');
    expect(map.buildings).toHaveLength(1);
    expect(map.buildingGrid.collidesCircle(450, 450, 8)).toBe(true);
  });
});
```

### `src/game/__tests__/wantedSystem.test.ts` (130 lines)

```ts
import { describe, expect, it, vi } from 'vitest';
import { SeededRng } from '../rng';
import { NpcEntity, PlayerState } from '../simTypes';
import { WantedSystem, WantedUpdateHooks } from '../systems/wantedSystem';

function makePlayer(overrides: Partial<PlayerState> = {}): PlayerState {
  return {
    x: 1000,
    y: 1000,
    prevX: 1000,
    prevY: 1000,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    armour: 50,
    maxArmour: 100,
    weapon: 'fists',
    attackCooldown: 0,
    meleeSwingTimer: 0,
    hitFlash: 0,
    vehicleId: null,
    walkCycle: 0,
    ...overrides,
  };
}

function makeHooks(lockedHeat = false): WantedUpdateHooks {
  return {
    lockedHeat,
    onSirenChirp: vi.fn(),
    onHeatCleared: vi.fn(),
    onPlayerBusted: vi.fn(),
    onSpawnPoliceCruiser: vi.fn(),
    onSpawnPoliceOfficer: vi.fn(),
  };
}

describe('WantedSystem', () => {
  it('escalates heat to 1-5 stars and caps at 5', () => {
    const wanted = new WantedSystem(new SeededRng(123));
    const onEscalate = vi.fn();

    wanted.addHeat(18, onEscalate);
    expect(wanted.level).toBe(1);
    expect(onEscalate).toHaveBeenCalledTimes(1);

    wanted.addHeat(30, onEscalate); // heat 48 -> 3 stars
    expect(wanted.level).toBe(3);
    expect(onEscalate).toHaveBeenCalledTimes(2);

    wanted.addHeat(500, onEscalate); // capped at 100 -> 5 stars
    expect(wanted.heat).toBe(100);
    expect(wanted.level).toBe(5);
  });

  it('cools down wanted level when police are out of sight and clears completely', () => {
    const wanted = new WantedSystem(new SeededRng(456));
    wanted.setLevel(1);
    const player = makePlayer();
    const hooks = makeHooks(false);
    const npcs: NpcEntity[] = [];

    // Advance past initial 17s cooldown with no cops nearby
    wanted.update(18, player, [], npcs, hooks);

    expect(wanted.level).toBe(0);
    expect(wanted.heat).toBe(0);
    expect(hooks.onHeatCleared).toHaveBeenCalledTimes(1);
  });

  it('prevents cooldown when lockedHeat is active (Mission 25 finale)', () => {
    const wanted = new WantedSystem(new SeededRng(456));
    wanted.setLevel(5);
    const player = makePlayer();
    const hooks = makeHooks(true);

    wanted.update(30, player, [], [], hooks);
    expect(wanted.level).toBe(5);
    expect(hooks.onHeatCleared).not.toHaveBeenCalled();
  });

  it('spawns police cruisers and officers deterministically when wanted', () => {
    const wanted = new WantedSystem(new SeededRng(789));
    wanted.setLevel(2);
    const player = makePlayer();
    const hooks = makeHooks(false);

    wanted.update(0.1, player, [], [], hooks);
    expect(hooks.onSpawnPoliceCruiser).toHaveBeenCalledTimes(1);
    expect(hooks.onSpawnPoliceOfficer).toHaveBeenCalledTimes(1);
  });

  it('triggers BUSTED when player is low HP and slow next to a police officer', () => {
    const wanted = new WantedSystem(new SeededRng(321));
    wanted.setLevel(2);
    const player = makePlayer({ hp: 18, vx: 5, vy: 0 });
    const hooks = makeHooks(false);
    const cop: NpcEntity = {
      id: 99,
      x: 1015,
      y: 1000,
      prevX: 1015,
      prevY: 1000,
      vx: 0,
      vy: 0,
      angle: 0,
      prevAngle: 0,
      hp: 55,
      maxHp: 55,
      role: 'police',
      shirtColor: '#38bdf8',
      hasUmbrella: false,
      umbrellaColor: '#000',
      weapon: 'pistol',
      fireCooldown: 1,
      aiTimer: 0,
      windupTimer: 0,
      hitFlash: 0,
      targetX: 1000,
      targetY: 1000,
    };

    wanted.update(0.1, player, [], [cop], hooks);
    expect(hooks.onPlayerBusted).toHaveBeenCalledTimes(1);
  });
});
```

### `src/game/accessibility.ts` (206 lines)

```ts
import { ColorblindMode, ControlAction, KeyBindings } from './types';

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  moveUp: 'w',
  moveDown: 's',
  moveLeft: 'a',
  moveRight: 'd',
  interact: 'f',
  fire: ' ',
  sprint: 'shift',
  dodge: 'c',
  handbrake: ' ',
  weaponNext: 'q',
  radioNext: 'r',
  horn: 'h',
  pause: 'escape',
  map: 'm',
};

export const CONTROL_ACTION_ORDER: readonly ControlAction[] = [
  'moveUp',
  'moveDown',
  'moveLeft',
  'moveRight',
  'interact',
  'fire',
  'sprint',
  'dodge',
  'handbrake',
  'weaponNext',
  'radioNext',
  'horn',
  'map',
  'pause',
];

export const CONTROL_ACTION_LABELS: Record<ControlAction, { label: string; hint: string }> = {
  moveUp: { label: 'Move Up / Accelerate', hint: 'Walk north or throttle vehicle' },
  moveDown: { label: 'Move Down / Brake', hint: 'Walk south or brake / reverse' },
  moveLeft: { label: 'Move Left / Steer Left', hint: 'Walk west or turn left' },
  moveRight: { label: 'Move Right / Steer Right', hint: 'Walk east or turn right' },
  interact: { label: 'Interact / Enter Vehicle', hint: 'Enter/exit cars, boats, shops & objectives' },
  fire: { label: 'Attack / Fire (Keyboard)', hint: 'Also Left Mouse Button' },
  sprint: { label: 'Sprint', hint: 'Run faster on foot' },
  dodge: { label: 'Dodge Roll', hint: 'Also Right Mouse Button' },
  handbrake: { label: 'Handbrake / Drift', hint: 'Tight drift turns while driving' },
  weaponNext: { label: 'Cycle Weapon', hint: 'Also Mouse Wheel / keys 1–7' },
  radioNext: { label: 'Switch Radio Station', hint: 'Cycle FM stations' },
  horn: { label: 'Vehicle Horn', hint: 'Honk while driving' },
  map: { label: 'City Map', hint: 'Open full Marina GPS map' },
  pause: { label: 'Pause / Menu', hint: 'Open pause & mission log' },
};

export function normalizeKeyName(raw: string): string {
  const lower = raw.toLowerCase();
  if (lower === 'spacebar' || lower === 'space') return ' ';
  if (lower === 'esc') return 'escape';
  return lower;
}

export function formatKeyLabel(key: string): string {
  const k = normalizeKeyName(key);
  if (k === ' ') return 'SPACE';
  if (k === 'escape') return 'ESC';
  if (k === 'shift') return 'SHIFT';
  if (k === 'control') return 'CTRL';
  if (k === 'arrowup') return '↑';
  if (k === 'arrowdown') return '↓';
  if (k === 'arrowleft') return '←';
  if (k === 'arrowright') return '→';
  if (k === 'enter') return 'ENTER';
  if (k === 'tab') return 'TAB';
  return k.length === 1 ? k.toUpperCase() : k.toUpperCase();
}

export function sanitizeKeyBindings(raw: unknown): KeyBindings {
  const result: KeyBindings = { ...DEFAULT_KEY_BINDINGS };
  if (!raw || typeof raw !== 'object') return result;
  const rec = raw as Record<string, unknown>;
  for (const action of CONTROL_ACTION_ORDER) {
    const val = rec[action];
    if (typeof val === 'string' && val.length > 0 && val.length <= 16) {
      result[action] = normalizeKeyName(val);
    }
  }
  return result;
}

export interface AccessiblePalette {
  health: string;
  healthLow: string;
  armour: string;
  enemy: string;
  police: string;
  ally: string;
  target: string;
  waypointMission: string;
  waypointCustom: string;
  gold: string;
  stealthSafe: string;
  stealthWarn: string;
  stealthAlert: string;
  sirenPrimaryHex: number;
  sirenSecondaryHex: number;
  sirenPrimaryRgba: string;
  sirenSecondaryRgba: string;
  wantedSteady: string;
}

export const COLORBLIND_LABELS: Record<ColorblindMode, { label: string; desc: string }> = {
  none: { label: 'Standard', desc: 'Original Neon Monsoon 1987 palette' },
  deuteranopia: { label: 'Deuteranopia', desc: 'Red-green safe (amber / cobalt / magenta contrast)' },
  protanopia: { label: 'Protanopia', desc: 'Red-weak safe (gold / cyan / violet contrast)' },
  tritanopia: { label: 'Tritanopia', desc: 'Blue-yellow safe (coral / teal / ivory contrast)' },
};

const PALETTES: Record<ColorblindMode, AccessiblePalette> = {
  none: {
    health: '#ff2e88',
    healthLow: '#ff3b5c',
    armour: '#00e5ff',
    enemy: '#ff2e88',
    police: '#38bdf8',
    ally: '#10b981',
    target: '#ffd166',
    waypointMission: '#00e5ff',
    waypointCustom: '#ffd166',
    gold: '#ffd166',
    stealthSafe: '#00e5ff',
    stealthWarn: '#ffd166',
    stealthAlert: '#ff2e88',
    sirenPrimaryHex: 0xff2850,
    sirenSecondaryHex: 0x1eafff,
    sirenPrimaryRgba: 'rgba(255,40,80,0.34)',
    sirenSecondaryRgba: 'rgba(30,175,255,0.34)',
    wantedSteady: '#ffd166',
  },
  deuteranopia: {
    // Okabe-Ito inspired high-contrast blue / orange / sky / white-gold (no red-green confusion)
    health: '#e69f00',
    healthLow: '#d55e00',
    armour: '#56b4e9',
    enemy: '#d55e00',
    police: '#56b4e9',
    ally: '#f0e442',
    target: '#ffffff',
    waypointMission: '#56b4e9',
    waypointCustom: '#f0e442',
    gold: '#f0e442',
    stealthSafe: '#56b4e9',
    stealthWarn: '#f0e442',
    stealthAlert: '#d55e00',
    sirenPrimaryHex: 0xe69f00,
    sirenSecondaryHex: 0x56b4e9,
    sirenPrimaryRgba: 'rgba(230,159,0,0.34)',
    sirenSecondaryRgba: 'rgba(86,180,233,0.34)',
    wantedSteady: '#f0e442',
  },
  protanopia: {
    // High-contrast gold / cyan / indigo-violet / ivory
    health: '#f5b800',
    healthLow: '#ff8c00',
    armour: '#00d4ff',
    enemy: '#ff8c00',
    police: '#38bdf8',
    ally: '#a78bfa',
    target: '#fef08a',
    waypointMission: '#00d4ff',
    waypointCustom: '#fef08a',
    gold: '#fef08a',
    stealthSafe: '#00d4ff',
    stealthWarn: '#fef08a',
    stealthAlert: '#ff8c00',
    sirenPrimaryHex: 0xf5b800,
    sirenSecondaryHex: 0x38bdf8,
    sirenPrimaryRgba: 'rgba(245,184,0,0.34)',
    sirenSecondaryRgba: 'rgba(56,189,248,0.34)',
    wantedSteady: '#fef08a',
  },
  tritanopia: {
    // High-contrast vermilion-pink / bright cyan-teal / ivory (no blue-yellow confusion)
    health: '#ff4d6d',
    healthLow: '#ff1f4b',
    armour: '#2dd4bf',
    enemy: '#ff4d6d',
    police: '#2dd4bf',
    ally: '#f8fafc',
    target: '#fda4af',
    waypointMission: '#2dd4bf',
    waypointCustom: '#fda4af',
    gold: '#f8fafc',
    stealthSafe: '#2dd4bf',
    stealthWarn: '#fda4af',
    stealthAlert: '#ff1f4b',
    sirenPrimaryHex: 0xff4d6d,
    sirenSecondaryHex: 0x2dd4bf,
    sirenPrimaryRgba: 'rgba(255,77,109,0.34)',
    sirenSecondaryRgba: 'rgba(45,212,191,0.34)',
    wantedSteady: '#fda4af',
  },
};

export function getAccessiblePalette(mode: ColorblindMode | undefined): AccessiblePalette {
  return PALETTES[mode ?? 'none'] ?? PALETTES.none;
}
```

### `src/game/assets/animation.ts` (68 lines)

```ts
export type CardinalDir = 'n' | 's' | 'e' | 'w';

export type CharacterAnimState = 'idle' | 'walk' | 'shoot' | 'melee' | 'hurt' | 'death';

export interface AnimClipDef {
  frames: readonly string[];
  fps: number;
  loop: boolean;
}

/**
 * Converts a continuous radian angle (0 = East, PI/2 = South, PI = West, -PI/2 = North)
 * into one of the four cardinal directions for top-down character sprites.
 */
export function angleToCardinal(angle: number): CardinalDir {
  let a = angle;
  while (a <= -Math.PI) a += Math.PI * 2;
  while (a > Math.PI) a -= Math.PI * 2;
  if (a >= -Math.PI / 4 && a < Math.PI / 4) return 'e';
  if (a >= Math.PI / 4 && a < (3 * Math.PI) / 4) return 's';
  if (a >= (-3 * Math.PI) / 4 && a < -Math.PI / 4) return 'n';
  return 'w';
}

/**
 * Quantizes any continuous radian angle into 0..(numAngles-1) for pre-rotated vehicle frames.
 */
export function angleToFrameIndex(angle: number, numAngles = 16): number {
  const twoPi = Math.PI * 2;
  const normalized = ((angle % twoPi) + twoPi) % twoPi;
  return Math.round((normalized / twoPi) * numAngles) % numAngles;
}

/**
 * Resolves the exact sprite frame key inside the texture atlas for a character variant,
 * animation state, facing direction, and animation timer.
 */
export function resolveCharacterFrame(
  variant: string,
  state: CharacterAnimState,
  dir: CardinalDir,
  animTime: number
): string {
  if (state === 'death') {
    return `char_${variant}_death_0`;
  }
  if (state === 'hurt') {
    return `char_${variant}_hurt_${dir}`;
  }
  if (state === 'shoot') {
    return `char_${variant}_shoot_${dir}`;
  }
  if (state === 'melee') {
    const f = Math.floor(animTime * 12) % 2;
    return `char_${variant}_melee_${dir}_${f}`;
  }
  if (state === 'walk') {
    const f = Math.floor(animTime * 8) % 2;
    return `char_${variant}_walk_${dir}_${f}`;
  }
  return `char_${variant}_idle_${dir}`;
}

export function resolveVehicleFrame(kind: string, angle: number, numAngles = 16): string {
  const idx = angleToFrameIndex(angle, numAngles);
  return `veh_${kind}_${String(idx).padStart(2, '0')}`;
}
```

### `src/game/assets/atlasLoader.ts` (86 lines)

```ts
export interface AtlasFrameRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Aseprite / PixiJS compatible Spritesheet JSON descriptor.
 * Dropping a real `atlas.png` + `atlas.json` exported from Aseprite matches this schema directly.
 */
export interface AtlasJsonDescriptor {
  frames: Record<
    string,
    {
      frame: AtlasFrameRect;
      rotated?: boolean;
      trimmed?: boolean;
      spriteSourceSize?: AtlasFrameRect;
      sourceSize: { w: number; h: number };
      pivot?: { x: number; y: number };
    }
  >;
  meta: {
    app: string;
    version: string;
    image: string;
    format: string;
    size: { w: number; h: number };
    scale: string;
  };
}

export interface LoadedAtlas {
  source: HTMLCanvasElement | HTMLImageElement;
  descriptor: AtlasJsonDescriptor;
  isExternal: boolean;
  frameCount: number;
}

export interface AssetPreloadProgress {
  stage: string;
  percent: number;
}

/**
 * Attempts to load an external Aseprite atlas (`imageUrl` + `jsonUrl`).
 * Returns null cleanly if no external files exist so the procedural atlas can take over with zero code changes.
 */
export async function tryLoadExternalAtlas(
  jsonUrl = '/assets/atlas.json',
  imageUrl = '/assets/atlas.png'
): Promise<LoadedAtlas | null> {
  try {
    const res = await fetch(jsonUrl, { cache: 'no-cache' });
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('json')) return null;

    const descriptor = (await res.json()) as AtlasJsonDescriptor;
    if (!descriptor || typeof descriptor.frames !== 'object' || !descriptor.meta?.size) {
      return null;
    }

    const img = await loadImage(imageUrl);
    return {
      source: img,
      descriptor,
      isExternal: true,
      frameCount: Object.keys(descriptor.frames).length,
    };
  } catch {
    return null;
  }
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load atlas image at ${url}`));
    img.src = url;
  });
}
```

### `src/game/assets/index.ts` (40 lines)

```ts
import {
  AssetPreloadProgress,
  LoadedAtlas,
  tryLoadExternalAtlas,
} from './atlasLoader';
import { generateProceduralAtlas } from './proceduralAtlas';

export * from './animation';
export * from './atlasLoader';
export * from './palette';
export * from './proceduralAtlas';

let cachedAtlas: LoadedAtlas | null = null;

/**
 * Unified asset preloader:
 * 1) Tries to load real Aseprite-exported `/assets/atlas.json` + `/assets/atlas.png` (zero code change swap).
 * 2) Falls back to generating the full 32-color locked pixel-art atlas at boot.
 */
export async function preloadMarinaAssets(
  onProgress?: (progress: AssetPreloadProgress) => void
): Promise<LoadedAtlas> {
  if (cachedAtlas) {
    onProgress?.({ stage: 'Atlas ready', percent: 100 });
    return cachedAtlas;
  }

  onProgress?.({ stage: 'Checking external sprite atlas...', percent: 6 });
  const external = await tryLoadExternalAtlas('/assets/atlas.json', '/assets/atlas.png');
  if (external) {
    cachedAtlas = external;
    onProgress?.({ stage: 'External atlas loaded', percent: 100 });
    return external;
  }

  const generated = await generateProceduralAtlas(onProgress);
  cachedAtlas = generated;
  return generated;
}
```

### `src/game/assets/palette.ts` (67 lines)

```ts
/**
 * Locked 32-color "Neon Monsoon 1987" palette for Marina Nights.
 * Every procedural tile, vehicle, character, building, and UI sprite draws exclusively from this palette.
 */
export const NEON_MONSOON_PALETTE = {
  // Deep shadows & night waters (0-7)
  void: '#040a11',
  abyss: '#07141f',
  deepTeal: '#0b1d2b',
  wetAsphalt: '#111d29',
  indigoShadow: '#161b30',
  slateDark: '#1c2b3a',
  harbourBlue: '#243a4d',
  steelMid: '#365268',

  // Midtones & stonework (8-15)
  concreteDark: '#2b3945',
  concreteMid: '#445869',
  concreteLight: '#6b8394',
  mistGrey: '#9cb5c4',
  chalkWhite: '#e6f1f5',
  warmStone: '#3d3028',
  rustBrown: '#78482f',
  terracotta: '#b55d3c',

  // Neon accents & lighting (16-23)
  hotPink: '#ff2e88',
  magentaDeep: '#a61c63',
  electricCyan: '#00e5ff',
  cyanDeep: '#0a7f96',
  sodiumAmber: '#ff9e3d',
  warmGold: '#ffd166',
  crimsonRed: '#ff3b5c',
  policeBlue: '#29b6f6',

  // Character skin, foliage & coastal accents (24-31)
  skinLight: '#d9a17c',
  skinMid: '#be835f',
  skinShadow: '#875439',
  hairBlack: '#0e1018',
  palmDark: '#0c3f3a',
  palmMid: '#176e60',
  allyEmerald: '#10b981',
  taxiYellow: '#f7c924',
} as const;

export type PaletteKey = keyof typeof NEON_MONSOON_PALETTE;

export const PALETTE_LIST: readonly string[] = Object.values(NEON_MONSOON_PALETTE);

export const CHARACTER_PALETTES = {
  kai: { shirt: NEON_MONSOON_PALETTE.cyanDeep, trim: NEON_MONSOON_PALETTE.electricCyan, pants: NEON_MONSOON_PALETTE.indigoShadow },
  kai_pink: { shirt: NEON_MONSOON_PALETTE.magentaDeep, trim: NEON_MONSOON_PALETTE.hotPink, pants: NEON_MONSOON_PALETTE.void },
  kai_amber: { shirt: NEON_MONSOON_PALETTE.rustBrown, trim: NEON_MONSOON_PALETTE.sodiumAmber, pants: NEON_MONSOON_PALETTE.slateDark },
  kai_stealth: { shirt: NEON_MONSOON_PALETTE.slateDark, trim: NEON_MONSOON_PALETTE.mistGrey, pants: NEON_MONSOON_PALETTE.void },
  civilian_a: { shirt: NEON_MONSOON_PALETTE.sodiumAmber, trim: NEON_MONSOON_PALETTE.warmGold, pants: NEON_MONSOON_PALETTE.slateDark },
  civilian_b: { shirt: NEON_MONSOON_PALETTE.magentaDeep, trim: NEON_MONSOON_PALETTE.hotPink, pants: NEON_MONSOON_PALETTE.deepTeal },
  enemy_shark: { shirt: '#6d28d9', trim: NEON_MONSOON_PALETTE.hotPink, pants: NEON_MONSOON_PALETTE.void },
  enemy_zafar: { shirt: NEON_MONSOON_PALETTE.terracotta, trim: NEON_MONSOON_PALETTE.sodiumAmber, pants: NEON_MONSOON_PALETTE.warmStone },
  enemy_guard: { shirt: NEON_MONSOON_PALETTE.crimsonRed, trim: NEON_MONSOON_PALETTE.warmGold, pants: NEON_MONSOON_PALETTE.void },
  police: { shirt: '#9c8359', trim: NEON_MONSOON_PALETTE.policeBlue, pants: '#5e4e34' },
  ally: { shirt: NEON_MONSOON_PALETTE.allyEmerald, trim: NEON_MONSOON_PALETTE.electricCyan, pants: NEON_MONSOON_PALETTE.deepTeal },
  boss_rathnavel: { shirt: NEON_MONSOON_PALETTE.chalkWhite, trim: NEON_MONSOON_PALETTE.warmGold, pants: NEON_MONSOON_PALETTE.indigoShadow },
} as const;

export type CharacterSpriteVariant = keyof typeof CHARACTER_PALETTES;
```

### `src/game/assets/proceduralAtlas.ts` (811 lines)

```ts
import { VehicleKind } from '../types';
import { VEHICLE_SPECS } from '../worldData';
import { CardinalDir } from './animation';
import { AssetPreloadProgress, AtlasJsonDescriptor, LoadedAtlas } from './atlasLoader';
import { CHARACTER_PALETTES, CharacterSpriteVariant, NEON_MONSOON_PALETTE as P } from './palette';

const ATLAS_SIZE = 2048;
const VEHICLE_ANGLES = 16;

class ShelfPacker {
  private x = 2;
  private y = 2;
  private shelfH = 0;

  public alloc(w: number, h: number): { x: number; y: number } {
    const pad = 2;
    if (this.x + w + pad > ATLAS_SIZE) {
      this.x = 2;
      this.y += this.shelfH + pad;
      this.shelfH = 0;
    }
    if (this.y + h + pad > ATLAS_SIZE) {
      throw new Error(`Procedural atlas overflow (${ATLAS_SIZE}x${ATLAS_SIZE})`);
    }
    const pos = { x: this.x, y: this.y };
    this.x += w + pad;
    if (h > this.shelfH) this.shelfH = h;
    return pos;
  }
}

function registerFrame(
  descriptor: AtlasJsonDescriptor,
  name: string,
  x: number,
  y: number,
  w: number,
  h: number
): void {
  descriptor.frames[name] = {
    frame: { x, y, w, h },
    rotated: false,
    trimmed: false,
    spriteSourceSize: { x: 0, y: 0, w, h },
    sourceSize: { w, h },
    pivot: { x: 0.5, y: 0.5 },
  };
}

/**
 * Generates a complete, crisp 32-color pixel-art texture atlas + Aseprite-compatible JSON descriptor at boot.
 * Designed so real Aseprite `atlas.png` + `atlas.json` drops in with zero code changes.
 */
export async function generateProceduralAtlas(
  onProgress?: (p: AssetPreloadProgress) => void
): Promise<LoadedAtlas> {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_SIZE;
  canvas.height = ATLAS_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Unable to create offscreen atlas canvas');
  ctx.imageSmoothingEnabled = false;

  const packer = new ShelfPacker();
  const descriptor: AtlasJsonDescriptor = {
    frames: {},
    meta: {
      app: 'Marina Nights Procedural Pixel Baker',
      version: '1.0',
      image: 'atlas.png',
      format: 'RGBA8888',
      size: { w: ATLAS_SIZE, h: ATLAS_SIZE },
      scale: '1',
    },
  };

  const addSprite = (
    name: string,
    w: number,
    h: number,
    drawFn: (c: CanvasRenderingContext2D, ox: number, oy: number) => void
  ) => {
    const { x, y } = packer.alloc(w, h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    drawFn(ctx, x, y);
    ctx.restore();
    registerFrame(descriptor, name, x, y, w, h);
  };

  onProgress?.({ stage: 'Baking 32x32 Neon Monsoon city tiles...', percent: 15 });
  await nextTick();
  bakeTiles(addSprite);

  onProgress?.({ stage: 'Pre-rotating 8 vehicles across 16 angles...', percent: 40 });
  await nextTick();
  bakeVehicles(addSprite);

  onProgress?.({ stage: 'Generating animated characters & NPC variants...', percent: 68 });
  await nextTick();
  bakeCharacters(addSprite);

  onProgress?.({ stage: 'Baking building props, neon signs & lighting sprites...', percent: 88 });
  await nextTick();
  bakePropsAndFx(addSprite);

  onProgress?.({ stage: 'Atlas ready', percent: 100 });

  return {
    source: canvas,
    descriptor,
    isExternal: false,
    frameCount: Object.keys(descriptor.frames).length,
  };
}

function nextTick(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

type AddSpriteFn = (
  name: string,
  w: number,
  h: number,
  drawFn: (c: CanvasRenderingContext2D, ox: number, oy: number) => void
) => void;

function bakeTiles(add: AddSpriteFn): void {
  // Animated Marina Bay Water tiles (32x32)
  for (let frame = 0; frame < 2; frame++) {
    add(`tile_water_${frame}`, 32, 32, (c, x, y) => {
      c.fillStyle = P.abyss;
      c.fillRect(x, y, 32, 32);
      c.fillStyle = P.deepTeal;
      c.fillRect(x, y + 4, 32, 6);
      c.fillRect(x, y + 18, 32, 6);
      // Shimmer wave pixels
      c.fillStyle = P.cyanDeep;
      const shift = frame * 8;
      c.fillRect(x + ((4 + shift) % 24), y + 6, 8, 2);
      c.fillRect(x + ((14 + shift) % 22), y + 20, 10, 2);
      c.fillStyle = P.electricCyan;
      c.fillRect(x + ((6 + shift) % 24), y + 6, 3, 1);
      c.fillRect(x + ((18 + shift) % 22), y + 20, 3, 1);
    });
  }

  // Wet Asphalt Road Horizontal (32x32)
  add('tile_road_h', 32, 32, (c, x, y) => {
    c.fillStyle = P.wetAsphalt;
    c.fillRect(x, y, 32, 32);
    // Subtle pixel asphalt grain + wet reflection streaks
    c.fillStyle = P.deepTeal;
    c.fillRect(x + 2, y + 3, 10, 2);
    c.fillRect(x + 18, y + 25, 12, 2);
    c.fillStyle = P.slateDark;
    c.fillRect(x + 6, y + 10, 6, 1);
    c.fillRect(x + 20, y + 21, 5, 1);
    // Center dashed amber marking
    c.fillStyle = P.sodiumAmber;
    c.fillRect(x + 4, y + 15, 14, 2);
  });

  // Wet Asphalt Road Vertical (32x32)
  add('tile_road_v', 32, 32, (c, x, y) => {
    c.fillStyle = P.wetAsphalt;
    c.fillRect(x, y, 32, 32);
    c.fillStyle = P.deepTeal;
    c.fillRect(x + 3, y + 4, 2, 10);
    c.fillRect(x + 25, y + 16, 2, 12);
    c.fillStyle = P.sodiumAmber;
    c.fillRect(x + 15, y + 4, 2, 14);
  });

  // Road intersection asphalt (no center dash)
  add('tile_road_plain', 32, 32, (c, x, y) => {
    c.fillStyle = P.wetAsphalt;
    c.fillRect(x, y, 32, 32);
    c.fillStyle = P.deepTeal;
    c.fillRect(x + 4, y + 6, 8, 2);
    c.fillRect(x + 18, y + 22, 8, 2);
    c.fillStyle = P.indigoShadow;
    c.fillRect(x + 12, y + 14, 6, 2);
  });

  // District Sidewalk Tiles (32x32)
  const districtFloors: Array<{ name: string; base: string; grid: string; accent: string }> = [
    { name: 'tile_ground_harbour_row', base: P.deepTeal, grid: P.slateDark, accent: P.harbourBlue },
    { name: 'tile_ground_old_town', base: '#1a1826', grid: P.warmStone, accent: P.rustBrown },
    { name: 'tile_ground_film_street', base: P.indigoShadow, grid: '#231c3d', accent: P.magentaDeep },
    { name: 'tile_ground_marina_hills', base: '#12222c', grid: P.harbourBlue, accent: P.steelMid },
  ];

  for (const df of districtFloors) {
    add(df.name, 32, 32, (c, x, y) => {
      c.fillStyle = df.base;
      c.fillRect(x, y, 32, 32);
      c.fillStyle = df.grid;
      c.fillRect(x, y + 15, 32, 1);
      c.fillRect(x + 15, y, 1, 32);
      c.fillStyle = df.accent;
      c.fillRect(x + 2, y + 2, 3, 2);
      c.fillRect(x + 18, y + 18, 3, 2);
    });
  }

  // Rooftop Texture Tiles (32x32)
  const roofs: Array<{ name: string; base: string; trim: string }> = [
    { name: 'tile_roof_harbour_row', base: P.slateDark, trim: P.harbourBlue },
    { name: 'tile_roof_old_town', base: '#272033', trim: P.warmStone },
    { name: 'tile_roof_film_street', base: '#251a38', trim: '#382454' },
    { name: 'tile_roof_marina_hills', base: '#1e2c3a', trim: P.steelMid },
  ];
  for (const rf of roofs) {
    add(rf.name, 32, 32, (c, x, y) => {
      c.fillStyle = rf.base;
      c.fillRect(x, y, 32, 32);
      c.fillStyle = rf.trim;
      c.fillRect(x, y, 32, 2);
      c.fillRect(x, y + 16, 32, 1);
      c.fillRect(x + 16, y, 1, 32);
    });
  }

  // Sea-wall concrete promenade edge (32x32)
  add('tile_seawall', 32, 32, (c, x, y) => {
    c.fillStyle = P.concreteDark;
    c.fillRect(x, y, 32, 32);
    c.fillStyle = P.concreteMid;
    c.fillRect(x, y, 32, 6);
    c.fillStyle = P.concreteLight;
    c.fillRect(x, y, 32, 2);
    c.fillStyle = P.void;
    c.fillRect(x + 15, y + 6, 2, 26);
  });
}

function bakeVehicles(add: AddSpriteFn): void {
  const kinds = Object.keys(VEHICLE_SPECS) as VehicleKind[];
  const frameSize = 96;

  for (const kind of kinds) {
    const spec = VEHICLE_SPECS[kind];
    for (let i = 0; i < VEHICLE_ANGLES; i++) {
      const angle = (i / VEHICLE_ANGLES) * Math.PI * 2;
      const frameName = `veh_${kind}_${String(i).padStart(2, '0')}`;

      add(frameName, frameSize, frameSize, (c, ox, oy) => {
        c.save();
        c.translate(ox + frameSize / 2, oy + frameSize / 2);
        c.rotate(angle);

        const L = spec.length;
        const W = spec.width;
        const hl = L / 2;
        const hw = W / 2;

        // Pixelated ground shadow
        c.fillStyle = 'rgba(4, 10, 17, 0.55)';
        c.fillRect(-hl + 3, -hw + 3, L, W);

        // Tires (4 corners or 3 for rickshaw/2 for scooter; none for speedboat)
        c.fillStyle = P.void;
        if (kind === 'speedboat') {
          // Twin outboard stern motors
          c.fillRect(-hl - 4, -8, 6, 5);
          c.fillRect(-hl - 4, 3, 6, 5);
        } else if (kind === 'scooter') {
          c.fillRect(-hl + 2, -3, 7, 6);
          c.fillRect(hl - 9, -3, 7, 6);
        } else if (kind === 'auto_rickshaw') {
          c.fillRect(-hl + 4, -hw - 1, 8, 4);
          c.fillRect(-hl + 4, hw - 3, 8, 4);
          c.fillRect(hl - 7, -3, 6, 6);
        } else {
          c.fillRect(-hl + 6, -hw - 1, 10, 4);
          c.fillRect(-hl + 6, hw - 3, 10, 4);
          c.fillRect(hl - 16, -hw - 1, 10, 4);
          c.fillRect(hl - 16, hw - 3, 10, 4);
        }

        // Body silhouette per vehicle archetype
        if (kind === 'speedboat') {
          // Pointed V-hull smuggler speedboat
          c.fillStyle = P.void;
          c.beginPath();
          c.moveTo(-hl - 1, -hw - 1);
          c.lineTo(hl * 0.42, -hw - 1);
          c.lineTo(hl + 2, 0);
          c.lineTo(hl * 0.42, hw + 1);
          c.lineTo(-hl - 1, hw + 1);
          c.closePath();
          c.fill();

          c.fillStyle = P.chalkWhite;
          c.beginPath();
          c.moveTo(-hl, -hw);
          c.lineTo(hl * 0.4, -hw);
          c.lineTo(hl, 0);
          c.lineTo(hl * 0.4, hw);
          c.lineTo(-hl, hw);
          c.closePath();
          c.fill();

          // Cyan & hot-pink hull racing stripes
          c.fillStyle = P.electricCyan;
          c.fillRect(-hl + 3, -hw + 2, L * 0.64, 3);
          c.fillRect(-hl + 3, hw - 5, L * 0.64, 3);
          c.fillStyle = P.hotPink;
          c.fillRect(hl * 0.25, -2, hl * 0.62, 4);

          // Recessed cockpit & tinted wraparound windshield
          c.fillStyle = P.deepTeal;
          c.fillRect(-hl + 8, -hw + 6, L * 0.44, W - 12);
          c.fillStyle = P.abyss;
          c.fillRect(hl * 0.08, -hw + 5, 7, W - 10);
          c.fillStyle = P.cyanDeep;
          c.fillRect(hl * 0.12, -hw + 7, 3, W - 14);
        } else if (kind === 'auto_rickshaw') {
          // Iconic yellow & black Indian auto-rickshaw
          c.fillStyle = P.taxiYellow;
          c.fillRect(-hl, -hw, L * 0.72, W);
          c.fillStyle = P.void;
          c.fillRect(-hl + 2, -hw + 2, L * 0.54, W - 4);
          // Canopy canvas folds
          c.fillStyle = P.concreteDark;
          c.fillRect(-hl + 5, -hw + 4, L * 0.36, W - 8);
          // Tapered front cowling
          c.fillStyle = P.taxiYellow;
          c.beginPath();
          c.moveTo(L * 0.2, -hw + 2);
          c.lineTo(hl, -4);
          c.lineTo(hl, 4);
          c.lineTo(L * 0.2, hw - 2);
          c.closePath();
          c.fill();
          // Windshield strip
          c.fillStyle = P.electricCyan;
          c.fillRect(L * 0.14, -hw + 4, 4, W - 8);
        } else if (kind === 'scooter') {
          c.fillStyle = P.electricCyan;
          c.fillRect(-hl + 2, -hw + 2, L - 4, W - 4);
          c.fillStyle = P.cyanDeep;
          c.fillRect(-hl + 6, -hw + 4, L - 12, W - 8);
          // Hot steel tiffin dabba strapped to rack
          c.fillStyle = P.warmGold;
          c.fillRect(-hl + 3, -5, 11, 10);
          c.fillStyle = P.sodiumAmber;
          c.fillRect(-hl + 5, -3, 7, 6);
          // Handlebars
          c.fillStyle = P.chalkWhite;
          c.fillRect(hl - 7, -hw, 3, W);
        } else {
          // Outer body chassis
          c.fillStyle = P.void;
          c.fillRect(-hl - 1, -hw - 1, L + 2, W + 2);
          c.fillStyle = spec.primaryColor;
          c.fillRect(-hl, -hw, L, W);

          // Subtle top pixel highlight bevel
          c.fillStyle = 'rgba(230, 241, 245, 0.16)';
          c.fillRect(-hl + 2, -hw + 1, L - 4, 3);

          // Hood detail / engine louver
          c.fillStyle = 'rgba(4, 10, 17, 0.3)';
          c.fillRect(hl * 0.36, -hw * 0.55, hl * 0.44, W * 0.55);

          // Cabin Roof
          c.fillStyle = spec.accentColor;
          c.fillRect(-hl * 0.52, -hw * 0.72, L * 0.48, W * 0.72);
          c.fillStyle = 'rgba(230, 241, 245, 0.2)';
          c.fillRect(-hl * 0.46, -hw * 0.62, L * 0.38, 3);

          // Windshield & Rear Window
          c.fillStyle = P.abyss;
          c.fillRect(hl * 0.22, -hw * 0.68, L * 0.14, W * 0.68);
          c.fillRect(-hl * 0.72, -hw * 0.62, L * 0.1, W * 0.62);
          // Glass cyan reflection glint
          c.fillStyle = P.cyanDeep;
          c.fillRect(hl * 0.28, -hw * 0.56, 3, W * 0.32);

          // Special vehicle trim details
          if (kind === 'taxi') {
            // Yellow roof taxi sign
            c.fillStyle = P.taxiYellow;
            c.fillRect(-4, -6, 8, 12);
            c.fillStyle = P.void;
            c.fillRect(-2, -4, 4, 8);
          } else if (kind === 'sports_coupe') {
            // Cyan twin racing stripes
            c.fillStyle = P.electricCyan;
            c.fillRect(-hl + 2, -4, L - 4, 3);
            c.fillRect(-hl + 2, 1, L - 4, 3);
            // Rear spoiler
            c.fillStyle = P.void;
            c.fillRect(-hl + 1, -hw + 1, 5, W - 2);
          } else if (kind === 'police_cruiser') {
            // Police roof siren bar
            c.fillStyle = P.crimsonRed;
            c.fillRect(-4, -hw * 0.65, 6, hw * 0.62);
            c.fillStyle = P.policeBlue;
            c.fillRect(-4, 1, 6, hw * 0.62);
            c.fillStyle = P.chalkWhite;
            c.fillRect(-2, -2, 3, 4);
          } else if (kind === 'armoured_van') {
            // Steel reinforcement ribs
            c.fillStyle = P.concreteLight;
            for (let rx = -hl + 10; rx < hl - 16; rx += 12) {
              c.fillRect(rx, -hw + 2, 3, W - 4);
            }
          } else if (kind === 'gold_truck') {
            // Canvas cargo bed with gold bars peeking
            c.fillStyle = P.rustBrown;
            c.fillRect(-hl + 3, -hw + 3, L * 0.62, W - 6);
            c.fillStyle = P.warmGold;
            c.fillRect(-hl + 8, -hw + 6, 12, 8);
            c.fillRect(-hl + 24, -hw + 6, 12, 8);
            c.fillRect(-hl + 8, hw - 14, 12, 8);
          } else if (kind === 'rusty_sedan') {
            // Rust patch details on Gears' battered sedan
            c.fillStyle = P.rustBrown;
            c.fillRect(hl * 0.45, -hw + 3, 8, 6);
            c.fillRect(-hl + 6, hw - 9, 10, 6);
          }
        }

        // Taillights & Headlight lenses
        c.fillStyle = P.crimsonRed;
        c.fillRect(-hl, -hw + 2, 3, 5);
        c.fillRect(-hl, hw - 7, 3, 5);
        c.fillStyle = P.warmGold;
        c.fillRect(hl - 3, -hw + 2, 3, 5);
        c.fillRect(hl - 3, hw - 7, 3, 5);

        c.restore();
      });
    }
  }
}

function bakeCharacters(add: AddSpriteFn): void {
  const variants = Object.keys(CHARACTER_PALETTES) as CharacterSpriteVariant[];
  const dirs: CardinalDir[] = ['n', 's', 'e', 'w'];

  const drawChar = (
    c: CanvasRenderingContext2D,
    ox: number,
    oy: number,
    variant: CharacterSpriteVariant,
    dir: CardinalDir,
    pose: 'idle' | 'walk0' | 'walk1' | 'shoot' | 'melee0' | 'melee1' | 'hurt' | 'death'
  ) => {
    const pal = CHARACTER_PALETTES[variant];
    const cx = ox + 12;
    const cy = oy + 16;

    if (pose === 'death') {
      // Downed horizontal silhouette
      c.fillStyle = 'rgba(4, 10, 17, 0.55)';
      c.fillRect(ox + 3, oy + 14, 18, 9);
      c.fillStyle = pal.pants;
      c.fillRect(ox + 4, oy + 15, 7, 6);
      c.fillStyle = pal.shirt;
      c.fillRect(ox + 10, oy + 14, 7, 7);
      c.fillStyle = P.skinMid;
      c.fillRect(ox + 17, oy + 15, 4, 5);
      return;
    }

    const flash = pose === 'hurt';
    const shirt = flash ? P.chalkWhite : pal.shirt;
    const trim = flash ? P.crimsonRed : pal.trim;
    const pants = flash ? P.chalkWhite : pal.pants;
    const skin = flash ? P.chalkWhite : P.skinLight;

    // Ground drop shadow
    c.fillStyle = 'rgba(4, 10, 17, 0.5)';
    c.fillRect(cx - 6, cy + 7, 12, 4);

    // Legs / stride offset
    const stride = pose === 'walk0' ? -2 : pose === 'walk1' ? 2 : 0;
    c.fillStyle = pants;
    if (dir === 'e' || dir === 'w') {
      c.fillRect(cx - 3 + stride, cy + 3, 4, 6);
      c.fillRect(cx - 1 - stride, cy + 3, 4, 6);
    } else {
      c.fillRect(cx - 5, cy + 3 + (stride > 0 ? 1 : 0), 4, 6);
      c.fillRect(cx + 1, cy + 3 + (stride < 0 ? 1 : 0), 4, 6);
    }

    // Torso / Jacket
    c.fillStyle = P.void;
    c.fillRect(cx - 7, cy - 6, 14, 11);
    c.fillStyle = shirt;
    c.fillRect(cx - 6, cy - 5, 12, 9);
    // Collar / trim stripe
    c.fillStyle = trim;
    c.fillRect(cx - 4, cy - 5, 8, 2);

    // Head
    c.fillStyle = P.void;
    c.fillRect(cx - 5, cy - 13, 10, 9);
    c.fillStyle = skin;
    c.fillRect(cx - 4, cy - 12, 8, 7);

    // Hair / Police Cap / Boss Silver Hair
    c.fillStyle =
      variant === 'boss_rathnavel'
        ? P.mistGrey
        : variant === 'police'
          ? P.steelMid
          : P.hairBlack;
    c.fillRect(cx - 4, cy - 13, 8, 3);
    if (dir === 'n') {
      c.fillRect(cx - 4, cy - 11, 8, 5);
    } else if (dir === 's') {
      // Eyes facing south
      c.fillStyle = P.void;
      c.fillRect(cx - 3, cy - 9, 2, 2);
      c.fillRect(cx + 1, cy - 9, 2, 2);
    } else if (dir === 'e') {
      c.fillStyle = P.void;
      c.fillRect(cx + 1, cy - 9, 2, 2);
    } else {
      c.fillStyle = P.void;
      c.fillRect(cx - 3, cy - 9, 2, 2);
    }

    // Shoot pose: extended weapon + bright muzzle glint
    if (pose === 'shoot') {
      c.fillStyle = P.chalkWhite;
      if (dir === 'e') {
        c.fillRect(cx + 5, cy - 2, 6, 2);
        c.fillStyle = P.warmGold;
        c.fillRect(cx + 10, cy - 3, 2, 4);
      } else if (dir === 'w') {
        c.fillRect(cx - 11, cy - 2, 6, 2);
        c.fillStyle = P.warmGold;
        c.fillRect(cx - 12, cy - 3, 2, 4);
      } else if (dir === 'n') {
        c.fillRect(cx + 3, cy - 11, 2, 6);
        c.fillStyle = P.warmGold;
        c.fillRect(cx + 2, cy - 13, 4, 2);
      } else {
        c.fillRect(cx + 3, cy + 2, 2, 6);
        c.fillStyle = P.warmGold;
        c.fillRect(cx + 2, cy + 7, 4, 2);
      }
    }

    // Melee pose: iron pipe / fist swing arc
    if (pose === 'melee0' || pose === 'melee1') {
      c.fillStyle = pose === 'melee1' ? P.warmGold : P.sodiumAmber;
      if (dir === 'e') c.fillRect(cx + 5, cy - 5 + (pose === 'melee1' ? 5 : 0), 6, 3);
      else if (dir === 'w') c.fillRect(cx - 11, cy - 5 + (pose === 'melee1' ? 5 : 0), 6, 3);
      else if (dir === 'n') c.fillRect(cx - 5 + (pose === 'melee1' ? 6 : 0), cy - 14, 5, 3);
      else c.fillRect(cx - 5 + (pose === 'melee1' ? 6 : 0), cy + 5, 5, 3);
    }
  };

  for (const variant of variants) {
    for (const dir of dirs) {
      add(`char_${variant}_idle_${dir}`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'idle'));
      add(`char_${variant}_walk_${dir}_0`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'walk0'));
      add(`char_${variant}_walk_${dir}_1`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'walk1'));
      add(`char_${variant}_shoot_${dir}`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'shoot'));
      add(`char_${variant}_melee_${dir}_0`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'melee0'));
      add(`char_${variant}_melee_${dir}_1`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'melee1'));
      add(`char_${variant}_hurt_${dir}`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, dir, 'hurt'));
    }
    add(`char_${variant}_death_0`, 24, 32, (c, x, y) => drawChar(c, x, y, variant, 's', 'death'));
  }

  // Monsoon Umbrellas (28x28)
  const umbrellaCols = [P.hotPink, P.electricCyan, P.warmGold, P.sodiumAmber, P.policeBlue, P.magentaDeep];
  umbrellaCols.forEach((col, i) => {
    add(`prop_umbrella_${i}`, 28, 28, (c, x, y) => {
      c.fillStyle = P.void;
      c.beginPath();
      c.arc(x + 14, y + 14, 13, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = col;
      c.beginPath();
      c.arc(x + 14, y + 14, 11.5, 0, Math.PI * 2);
      c.fill();
      // Canopy ribs
      c.strokeStyle = 'rgba(230, 241, 245, 0.35)';
      c.lineWidth = 1;
      for (let a = 0; a < Math.PI; a += Math.PI / 4) {
        c.beginPath();
        c.moveTo(x + 14 - Math.cos(a) * 11, y + 14 - Math.sin(a) * 11);
        c.lineTo(x + 14 + Math.cos(a) * 11, y + 14 + Math.sin(a) * 11);
        c.stroke();
      }
      c.fillStyle = P.chalkWhite;
      c.fillRect(x + 13, y + 13, 2, 2);
    });
  });
}

function bakePropsAndFx(add: AddSpriteFn): void {
  // Rooftop AC unit & Water Tank (32x32)
  add('prop_water_tank', 32, 32, (c, x, y) => {
    c.fillStyle = P.void;
    c.fillRect(x + 4, y + 4, 24, 24);
    c.fillStyle = P.concreteDark;
    c.fillRect(x + 6, y + 6, 20, 20);
    c.fillStyle = P.concreteMid;
    c.fillRect(x + 8, y + 8, 16, 16);
    c.fillStyle = P.cyanDeep;
    c.beginPath();
    c.arc(x + 16, y + 16, 6, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.chalkWhite;
    c.fillRect(x + 14, y + 14, 2, 2);
  });

  add('prop_ac_unit', 24, 24, (c, x, y) => {
    c.fillStyle = P.void;
    c.fillRect(x + 2, y + 4, 20, 16);
    c.fillStyle = P.concreteMid;
    c.fillRect(x + 3, y + 5, 18, 14);
    c.fillStyle = P.abyss;
    c.beginPath();
    c.arc(x + 10, y + 12, 5, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.concreteLight;
    c.fillRect(x + 16, y + 7, 4, 10);
  });

  // Hand-painted 1987 Film Posters strip (48x14)
  add('prop_posters', 48, 14, (c, x, y) => {
    const cols = [P.hotPink, P.warmGold, P.electricCyan];
    cols.forEach((col, idx) => {
      const px = x + 2 + idx * 15;
      c.fillStyle = P.void;
      c.fillRect(px, y + 1, 13, 12);
      c.fillStyle = col;
      c.fillRect(px + 1, y + 2, 11, 10);
      c.fillStyle = P.indigoShadow;
      c.fillRect(px + 3, y + 4, 7, 4);
      c.fillStyle = P.chalkWhite;
      c.fillRect(px + 2, y + 9, 9, 2);
    });
  });

  // Tea Stall Striped Awning (64x14)
  add('prop_awning_tea', 64, 14, (c, x, y) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 === 0 ? P.sodiumAmber : P.terracotta;
      c.fillRect(x + i * 8, y + 1, 8, 12);
    }
    c.fillStyle = P.warmGold;
    c.fillRect(x, y + 11, 64, 2);
  });

  // Coastal Palm Tree (56x56)
  add('prop_palm_tree', 56, 56, (c, x, y) => {
    c.save();
    c.translate(x + 28, y + 28);
    c.fillStyle = 'rgba(4,10,17,0.45)';
    c.beginPath();
    c.arc(4, 5, 21, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 7; i++) {
      c.rotate((Math.PI * 2) / 7);
      c.fillStyle = P.palmDark;
      c.fillRect(2, -4, 22, 8);
      c.fillStyle = P.palmMid;
      c.fillRect(4, -2, 18, 4);
    }
    c.fillStyle = P.rustBrown;
    c.fillRect(-3, -3, 6, 6);
    c.restore();
  });

  // Marina Lighthouse Tower (72x72)
  add('prop_lighthouse', 72, 72, (c, x, y) => {
    const cx = x + 36;
    const cy = y + 36;
    c.fillStyle = P.concreteDark;
    c.beginPath();
    c.arc(cx, cy, 33, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.concreteMid;
    c.beginPath();
    c.arc(cx, cy, 26, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.chalkWhite;
    c.beginPath();
    c.arc(cx, cy, 19, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.crimsonRed;
    c.beginPath();
    c.arc(cx, cy, 12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.warmGold;
    c.beginPath();
    c.arc(cx, cy, 6, 0, Math.PI * 2);
    c.fill();
  });

  // Stunt Ramp sprites (64x44)
  for (const done of [false, true]) {
    add(done ? 'prop_ramp_done' : 'prop_ramp_todo', 64, 44, (c, x, y) => {
      c.fillStyle = done ? P.deepTeal : P.warmStone;
      c.fillRect(x + 2, y + 2, 60, 40);
      c.strokeStyle = done ? P.electricCyan : P.warmGold;
      c.lineWidth = 2;
      c.strokeRect(x + 3, y + 3, 58, 38);
      for (let cx = 16; cx <= 48; cx += 14) {
        c.beginPath();
        c.moveTo(x + cx - 6, y + 12);
        c.lineTo(x + cx + 4, y + 22);
        c.lineTo(x + cx - 6, y + 32);
        c.stroke();
      }
    });
  }

  // Golden Film Reel Collectible (32x32)
  add('prop_film_reel', 32, 32, (c, x, y) => {
    const cx = x + 16;
    const cy = y + 16;
    c.fillStyle = P.void;
    c.beginPath();
    c.arc(cx, cy, 12, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.warmGold;
    c.beginPath();
    c.arc(cx, cy, 10, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = P.indigoShadow;
    c.beginPath();
    c.arc(cx, cy, 3, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      c.beginPath();
      c.arc(cx + Math.cos(a) * 6, cy + Math.sin(a) * 6, 2, 0, Math.PI * 2);
      c.fill();
    }
  });

  // Soft Additive Radial Glow Sprite (128x128) — tinted at runtime for streetlamps, neon, sirens, muzzle flashes!
  add('fx_glow_soft', 128, 128, (c, x, y) => {
    const g = c.createRadialGradient(x + 64, y + 64, 2, x + 64, y + 64, 62);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g;
    c.fillRect(x, y, 128, 128);
  });

  // Headlight Cone Sprite (176x112)
  add('fx_headlight_cone', 176, 112, (c, x, y) => {
    const g = c.createLinearGradient(x, y + 56, x + 176, y + 56);
    g.addColorStop(0, 'rgba(255, 245, 200, 0.55)');
    g.addColorStop(1, 'rgba(255, 245, 200, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x, y + 42);
    c.lineTo(x + 176, y + 4);
    c.lineTo(x + 176, y + 108);
    c.lineTo(x, y + 70);
    c.closePath();
    c.fill();
  });

  // Lighthouse Sweeping Beam Sprite (256x96)
  add('fx_lighthouse_beam', 256, 96, (c, x, y) => {
    const g = c.createLinearGradient(x, y + 48, x + 256, y + 48);
    g.addColorStop(0, 'rgba(255, 248, 210, 0.52)');
    g.addColorStop(1, 'rgba(255, 248, 210, 0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x, y + 40);
    c.lineTo(x + 256, y + 2);
    c.lineTo(x + 256, y + 94);
    c.lineTo(x, y + 56);
    c.closePath();
    c.fill();
  });

  // Particle & Ripple Sprites (16x16 / 32x32)
  add('fx_particle_dot', 16, 16, (c, x, y) => {
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.arc(x + 8, y + 8, 6, 0, Math.PI * 2);
    c.fill();
  });

  add('fx_smoke_puff', 24, 24, (c, x, y) => {
    const g = c.createRadialGradient(x + 12, y + 12, 1, x + 12, y + 12, 11);
    g.addColorStop(0, 'rgba(230,241,245,0.75)');
    g.addColorStop(1, 'rgba(230,241,245,0)');
    c.fillStyle = g;
    c.fillRect(x, y, 24, 24);
  });

  add('fx_puddle_ripple', 32, 32, (c, x, y) => {
    c.strokeStyle = 'rgba(0, 229, 255, 0.65)';
    c.lineWidth = 1.5;
    c.beginPath();
    c.arc(x + 16, y + 16, 12, 0, Math.PI * 2);
    c.stroke();
  });
}
```

### `src/game/audio.ts` (862 lines)

```ts
// Adaptive Web Audio engine for Marina Nights:
// - Real .ogg audio file loading with seamless procedural Web Audio synth fallback
// - 3 adaptive music layers (calm, tension, chase) synced to gameplay heat/combat
// - Per-district ambient soundscapes (Harbour Row, Old Town, Film Street, Marina Hills)
// - Positional stereo-panned & distance-attenuated SFX

import { SeededRng } from './rng';
import { DistrictId, MusicIntensity } from './types';

export interface AudioPosition {
  x: number;
  y: number;
}

export interface SpatialMix {
  pan: number; // -1 (left) .. +1 (right)
  gain: number; // 0 .. 1
}

export interface AudioVolumes {
  master: number; // 0 .. 1
  music: number; // 0 .. 1
  sfx: number; // 0 .. 1
  radio: number; // 0 .. 1
}

export type AudioCueId =
  | 'sfx_gunshot'
  | 'sfx_smg'
  | 'sfx_melee'
  | 'sfx_hit'
  | 'sfx_crash'
  | 'sfx_horn'
  | 'sfx_siren'
  | 'sfx_pickup'
  | 'sfx_stunt'
  | 'sfx_explosion'
  | 'sfx_mission_passed'
  | 'sfx_wasted'
  | 'music_calm'
  | 'music_tension'
  | 'music_chase'
  | 'amb_harbour_row'
  | 'amb_old_town'
  | 'amb_film_street'
  | 'amb_marina_hills';

export const DEFAULT_OGG_MANIFEST: Partial<Record<AudioCueId, string>> = {
  sfx_gunshot: '/audio/sfx_gunshot.ogg',
  sfx_smg: '/audio/sfx_smg.ogg',
  sfx_melee: '/audio/sfx_melee.ogg',
  sfx_hit: '/audio/sfx_hit.ogg',
  sfx_crash: '/audio/sfx_crash.ogg',
  sfx_horn: '/audio/sfx_horn.ogg',
  sfx_siren: '/audio/sfx_siren.ogg',
  sfx_pickup: '/audio/sfx_pickup.ogg',
  sfx_stunt: '/audio/sfx_stunt.ogg',
  sfx_explosion: '/audio/sfx_explosion.ogg',
  sfx_mission_passed: '/audio/sfx_mission_passed.ogg',
  sfx_wasted: '/audio/sfx_wasted.ogg',
  music_calm: '/audio/music_calm.ogg',
  music_tension: '/audio/music_tension.ogg',
  music_chase: '/audio/music_chase.ogg',
  amb_harbour_row: '/audio/amb_harbour_row.ogg',
  amb_old_town: '/audio/amb_old_town.ogg',
  amb_film_street: '/audio/amb_film_street.ogg',
  amb_marina_hills: '/audio/amb_marina_hills.ogg',
};

const DISTRICT_AMBIENCE_PROFILE: Record<
  DistrictId,
  { filterHz: number; q: number; gain: number; droneHz: number; droneGain: number }
> = {
  harbour_row: { filterHz: 310, q: 0.7, gain: 0.055, droneHz: 68, droneGain: 0.022 },
  old_town: { filterHz: 720, q: 1.1, gain: 0.048, droneHz: 110, droneGain: 0.012 },
  film_street: { filterHz: 1220, q: 1.3, gain: 0.044, droneHz: 120, droneGain: 0.016 },
  marina_hills: { filterHz: 460, q: 0.55, gain: 0.036, droneHz: 82, droneGain: 0.008 },
};

export const ADAPTIVE_LAYER_GAINS: Record<
  MusicIntensity,
  { calm: number; tension: number; chase: number }
> = {
  calm: { calm: 1.0, tension: 0.0, chase: 0.0 },
  tension: { calm: 0.72, tension: 0.9, chase: 0.0 },
  chase: { calm: 0.42, tension: 0.85, chase: 1.0 },
};

/**
 * Pure stereo panning & distance roll-off calculator for positional 2D SFX.
 */
export function computeSpatialMix(
  sourceX: number,
  sourceY: number,
  listenerX: number,
  listenerY: number,
  maxRange = 940
): SpatialMix {
  const dx = sourceX - listenerX;
  const dy = sourceY - listenerY;
  const dist = Math.hypot(dx, dy);
  if (dist >= maxRange) {
    return { pan: Math.max(-1, Math.min(1, dx / Math.max(1, maxRange * 0.55))), gain: 0 };
  }
  const normalizedDist = dist / maxRange;
  const gain = Math.pow(1 - normalizedDist, 1.55);
  const pan = Math.max(-1, Math.min(1, dx / (maxRange * 0.5)));
  return { pan, gain };
}

export class MarinaAudio {
  private readonly rng = new SeededRng(198705);
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private layerCalmGain: GainNode | null = null;
  private layerTensionGain: GainNode | null = null;
  private layerChaseGain: GainNode | null = null;

  private rainGain: GainNode | null = null;
  private rainFilter: BiquadFilterNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;

  private ambGain: GainNode | null = null;
  private ambFilter: BiquadFilterNode | null = null;
  private ambSource: AudioBufferSourceNode | null = null;
  private ambDroneOsc: OscillatorNode | null = null;
  private ambDroneGain: GainNode | null = null;
  private activeAmbOggSource: AudioBufferSourceNode | null = null;

  private readonly oggBuffers = new Map<AudioCueId, AudioBuffer>();
  private readonly musicStemSources = new Map<MusicIntensity, AudioBufferSourceNode>();
  private manifestLoaded = false;

  private muted = false;
  private radioEnabled = true;
  private masterVolume = 0.85;
  private musicVolume = 0.75;
  private sfxVolume = 0.9;
  private radioVolume = 0.8;
  private stationId = 'radio_marina';
  private musicIntensity: MusicIntensity = 'calm';
  private activeDistrict: DistrictId = 'harbour_row';
  private listenerX = 0;
  private listenerY = 0;

  private stepTimer: number | null = null;
  private stepIdx = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.56 * this.masterVolume;
      this.masterGain.connect(this.ctx.destination);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = this.sfxVolume;
      this.sfxGain.connect(this.masterGain);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value =
        this.radioEnabled && this.stationId !== 'off'
          ? 0.28 * this.musicVolume * this.radioVolume
          : 0;
      this.musicGain.connect(this.masterGain);

      const initialLayers = ADAPTIVE_LAYER_GAINS[this.musicIntensity];
      this.layerCalmGain = this.ctx.createGain();
      this.layerCalmGain.gain.value = initialLayers.calm;
      this.layerCalmGain.connect(this.musicGain);

      this.layerTensionGain = this.ctx.createGain();
      this.layerTensionGain.gain.value = initialLayers.tension;
      this.layerTensionGain.connect(this.musicGain);

      this.layerChaseGain = this.ctx.createGain();
      this.layerChaseGain.gain.value = initialLayers.chase;
      this.layerChaseGain.connect(this.musicGain);

      this.startRainBed();
      this.startDistrictAmbienceBed();
      this.startRadioSequencer();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  /**
   * Attempts to preload optional .ogg audio files from a manifest.
   * Missing files are silently ignored so the procedural synth acts as fallback.
   */
  public async loadAudioManifest(
    manifest: Partial<Record<AudioCueId, string>> = DEFAULT_OGG_MANIFEST,
    fetcher: typeof fetch = fetch
  ): Promise<number> {
    if (this.manifestLoaded) return this.oggBuffers.size;
    this.manifestLoaded = true;
    const entries = Object.entries(manifest) as Array<[AudioCueId, string]>;
    let loadedCount = 0;

    await Promise.all(
      entries.map(async ([cueId, url]) => {
        const ok = await this.preloadOggCue(cueId, url, fetcher);
        if (ok) loadedCount++;
      })
    );

    if (loadedCount > 0 && this.ctx) {
      this.syncOggMusicStems();
      this.applyDistrictAmbience();
    }
    return loadedCount;
  }

  public async preloadOggCue(
    cueId: AudioCueId,
    url: string,
    fetcher: typeof fetch = fetch
  ): Promise<boolean> {
    if (!this.ctx) return false;
    try {
      const res = await fetcher(url);
      if (!res.ok) return false;
      const contentType = res.headers?.get?.('content-type') ?? '';
      if (contentType && contentType.includes('text/html')) return false;
      const arrayBuf = await res.arrayBuffer();
      if (!arrayBuf || arrayBuf.byteLength === 0) return false;
      const decoded = await this.ctx.decodeAudioData(arrayBuf.slice(0));
      this.oggBuffers.set(cueId, decoded);
      return true;
    } catch {
      return false;
    }
  }

  /** Directly register a decoded AudioBuffer (useful for asset packs & unit tests). */
  public registerBuffer(cueId: AudioCueId, buffer: AudioBuffer): void {
    this.oggBuffers.set(cueId, buffer);
    if (this.ctx && (cueId === 'music_calm' || cueId === 'music_tension' || cueId === 'music_chase')) {
      this.syncOggMusicStems();
    }
  }

  public hasLoadedBuffer(cueId: AudioCueId): boolean {
    return this.oggBuffers.has(cueId);
  }

  public setListenerPosition(x: number, y: number): void {
    this.listenerX = x;
    this.listenerY = y;
  }

  public getListenerPosition(): AudioPosition {
    return { x: this.listenerX, y: this.listenerY };
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyVolumes();
  }

  public setVolumes(vols: Partial<AudioVolumes>): void {
    if (typeof vols.master === 'number' && Number.isFinite(vols.master)) {
      this.masterVolume = Math.max(0, Math.min(1, vols.master));
    }
    if (typeof vols.music === 'number' && Number.isFinite(vols.music)) {
      this.musicVolume = Math.max(0, Math.min(1, vols.music));
    }
    if (typeof vols.sfx === 'number' && Number.isFinite(vols.sfx)) {
      this.sfxVolume = Math.max(0, Math.min(1, vols.sfx));
    }
    if (typeof vols.radio === 'number' && Number.isFinite(vols.radio)) {
      this.radioVolume = Math.max(0, Math.min(1, vols.radio));
    }
    this.applyVolumes();
  }

  public getVolumes(): AudioVolumes {
    return {
      master: this.masterVolume,
      music: this.musicVolume,
      sfx: this.sfxVolume,
      radio: this.radioVolume,
    };
  }

  private applyVolumes(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    if (this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.56 * this.masterVolume, now, 0.04);
    }
    if (this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(this.sfxVolume, now, 0.04);
    }
    this.updateRadioVolume();
  }

  public setRadioEnabled(enabled: boolean): void {
    this.radioEnabled = enabled;
    this.updateRadioVolume();
  }

  public setMusicIntensity(intensity: MusicIntensity): void {
    if (this.musicIntensity === intensity) return;
    this.musicIntensity = intensity;
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    const targets = ADAPTIVE_LAYER_GAINS[intensity];
    this.layerCalmGain?.gain.setTargetAtTime(targets.calm, now, 0.45);
    this.layerTensionGain?.gain.setTargetAtTime(targets.tension, now, 0.38);
    this.layerChaseGain?.gain.setTargetAtTime(targets.chase, now, 0.32);
  }

  public getMusicIntensity(): MusicIntensity {
    return this.musicIntensity;
  }

  public setDistrictAmbience(district: DistrictId): void {
    if (this.activeDistrict === district) return;
    this.activeDistrict = district;
    this.applyDistrictAmbience();
  }

  public getActiveDistrict(): DistrictId {
    return this.activeDistrict;
  }

  public setWeatherAudio(gain: number, filterHz: number): void {
    if (!this.ctx || !this.rainGain || !this.rainFilter) return;
    this.rainGain.gain.setTargetAtTime(gain, this.ctx.currentTime, 0.4);
    this.rainFilter.frequency.setTargetAtTime(filterHz, this.ctx.currentTime, 0.4);
  }

  public setStation(stationId: string): void {
    this.stationId = stationId;
    this.stepIdx = 0;
    this.updateRadioVolume();
    this.playRadioClick();
  }

  private updateRadioVolume(): void {
    if (!this.musicGain || !this.ctx) return;
    const target =
      this.radioEnabled && this.stationId !== 'off'
        ? 0.28 * this.musicVolume * this.radioVolume
        : 0;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  private syncOggMusicStems(): void {
    if (!this.ctx) return;
    const pairs: Array<[MusicIntensity, AudioCueId, GainNode | null]> = [
      ['calm', 'music_calm', this.layerCalmGain],
      ['tension', 'music_tension', this.layerTensionGain],
      ['chase', 'music_chase', this.layerChaseGain],
    ];
    for (const [layer, cueId, targetGain] of pairs) {
      const buf = this.oggBuffers.get(cueId);
      if (!buf || !targetGain || this.musicStemSources.has(layer)) continue;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.connect(targetGain);
      src.start();
      this.musicStemSources.set(layer, src);
    }
  }

  private startRainBed(): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = this.rng.next() * 2 - 1;
      data[i] = (lastOut + 0.04 * white) / 1.04;
      lastOut = data[i];
      data[i] *= 1.8;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 1150;
    filter.Q.value = 0.6;
    this.rainFilter = filter;

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.07;

    src.connect(filter);
    filter.connect(this.rainGain);
    this.rainGain.connect(this.sfxGain ?? this.masterGain);
    src.start();
    this.rainSource = src;
  }

  private startDistrictAmbienceBed(): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let smooth = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = this.rng.next() * 2 - 1;
      smooth = smooth * 0.96 + white * 0.04;
      data[i] = smooth * 2.4;
    }

    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    this.ambFilter = filter;

    this.ambGain = this.ctx.createGain();
    src.connect(filter);
    filter.connect(this.ambGain);
    this.ambGain.connect(this.sfxGain ?? this.masterGain);
    src.start();
    this.ambSource = src;

    // Subtle tonal drone (harbour foghorn hum / Film Street neon buzz)
    const droneOsc = this.ctx.createOscillator();
    droneOsc.type = 'sine';
    const droneGain = this.ctx.createGain();
    droneOsc.connect(droneGain);
    droneGain.connect(this.sfxGain ?? this.masterGain);
    droneOsc.start();
    this.ambDroneOsc = droneOsc;
    this.ambDroneGain = droneGain;

    this.applyDistrictAmbience();
  }

  private applyDistrictAmbience(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const cueId = `amb_${this.activeDistrict}` as AudioCueId;
    const oggAmb = this.oggBuffers.get(cueId);

    if (this.activeAmbOggSource) {
      try {
        this.activeAmbOggSource.stop();
      } catch {
        // ignore
      }
      this.activeAmbOggSource = null;
    }

    if (oggAmb && this.ambGain) {
      const src = this.ctx.createBufferSource();
      src.buffer = oggAmb;
      src.loop = true;
      src.connect(this.masterGain);
      src.start();
      this.activeAmbOggSource = src;
      this.ambGain.gain.setTargetAtTime(0, now, 0.35);
      this.ambDroneGain?.gain.setTargetAtTime(0, now, 0.35);
      return;
    }

    const profile = DISTRICT_AMBIENCE_PROFILE[this.activeDistrict];
    this.ambFilter?.frequency.setTargetAtTime(profile.filterHz, now, 0.65);
    this.ambFilter?.Q.setTargetAtTime(profile.q, now, 0.65);
    this.ambGain?.gain.setTargetAtTime(profile.gain, now, 0.65);
    this.ambDroneOsc?.frequency.setTargetAtTime(profile.droneHz, now, 0.65);
    this.ambDroneGain?.gain.setTargetAtTime(profile.droneGain, now, 0.65);
  }

  private startRadioSequencer(): void {
    if (this.stepTimer !== null) window.clearInterval(this.stepTimer);
    this.stepTimer = window.setInterval(() => {
      if (
        !this.ctx ||
        !this.musicGain ||
        this.muted ||
        !this.radioEnabled ||
        this.stationId === 'off'
      ) {
        return;
      }
      if (this.ctx.state !== 'running') return;
      this.playRadioStep(this.stepIdx++);
    }, 220);
  }

  private playRadioStep(step: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;

    // Layer 1: Calm (FM Radio melodic bed — skipped if music_calm.ogg is playing)
    if (this.layerCalmGain && !this.musicStemSources.has('calm')) {
      if (this.stationId === 'radio_marina') {
        const bassNotes = [130.81, 130.81, 155.56, 174.61, 196.0, 174.61, 155.56, 116.54];
        const leadNotes = [
          523.25, 0, 622.25, 587.33, 523.25, 466.16, 392.0, 0, 523.25, 622.25, 698.46, 0,
          622.25, 523.25, 466.16, 392.0,
        ];
        const bFreq = bassNotes[Math.floor(step / 2) % bassNotes.length];
        if (step % 2 === 0) {
          this.synthNote(bFreq, 'triangle', 0.24, 0.25, now, 520, this.layerCalmGain);
        }
        const lFreq = leadNotes[step % leadNotes.length];
        if (lFreq > 0) {
          this.synthNote(lFreq, 'sine', 0.16, 0.18, now, 1800, this.layerCalmGain);
        }
      } else if (this.stationId === 'film_street') {
        const bass = [146.83, 293.66, 146.83, 293.66, 174.61, 349.23, 196.0, 392.0];
        const lead = [587.33, 659.25, 783.99, 659.25, 880.0, 0, 783.99, 659.25];
        this.synthNote(bass[step % bass.length], 'sawtooth', 0.15, 0.16, now, 700, this.layerCalmGain);
        if (step % 2 === 1) {
          const lf = lead[Math.floor(step / 2) % lead.length];
          if (lf > 0) this.synthNote(lf, 'square', 0.09, 0.13, now, 1900, this.layerCalmGain);
        }
      } else if (this.stationId === 'harbour_bass') {
        const bass = [98.0, 0, 98.0, 116.54, 130.81, 0, 116.54, 87.31];
        const bf = bass[step % bass.length];
        if (bf > 0) {
          this.synthNote(bf, 'sawtooth', 0.22, 0.22, now, 360, this.layerCalmGain);
        }
        if (step % 4 === 0) {
          this.synthNote(55, 'sine', 0.25, 0.28, now, 200, this.layerCalmGain);
        }
      }
    }

    // Layer 2: Tension (pulsing sub-bass + ominous offbeat arp)
    if (
      this.layerTensionGain &&
      !this.musicStemSources.has('tension') &&
      this.musicIntensity !== 'calm'
    ) {
      const tensionSub = [65.41, 65.41, 77.78, 73.42];
      const tensionArp = [261.63, 311.13, 392.0, 311.13, 293.66, 349.23, 415.3, 349.23];
      if (step % 2 === 0) {
        this.synthNote(
          tensionSub[Math.floor(step / 4) % tensionSub.length],
          'triangle',
          0.22,
          0.18,
          now,
          280,
          this.layerTensionGain
        );
      }
      if (step % 2 === 1) {
        this.synthNote(
          tensionArp[step % tensionArp.length],
          'sawtooth',
          0.08,
          0.12,
          now,
          960,
          this.layerTensionGain
        );
      }
    }

    // Layer 3: Chase (high-energy driving bass + rhythmic pulse)
    if (
      this.layerChaseGain &&
      !this.musicStemSources.has('chase') &&
      this.musicIntensity === 'chase'
    ) {
      const chaseBass = [130.81, 130.81, 155.56, 130.81, 174.61, 155.56, 196.0, 155.56];
      this.synthNote(
        chaseBass[step % chaseBass.length],
        'sawtooth',
        0.19,
        0.13,
        now,
        1250,
        this.layerChaseGain
      );
      if (step % 2 === 0) {
        this.synthNote(52, 'sine', 0.28, 0.11, now, 180, this.layerChaseGain);
      }
    }
  }

  private synthNote(
    freq: number,
    type: OscillatorType,
    vol: number,
    dur: number,
    startTime: number,
    cutoff: number,
    destination: GainNode
  ): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const filter = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(cutoff, startTime);
    gain.gain.setValueAtTime(0.001, startTime);
    gain.gain.exponentialRampToValueAtTime(vol, startTime + 0.018);
    gain.gain.exponentialRampToValueAtTime(0.0008, startTime + dur);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(destination);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private createSpatialOut(pos?: AudioPosition, maxRange = 940): { node: AudioNode; gainScale: number } | null {
    const destBus = this.sfxGain ?? this.masterGain;
    if (!this.ctx || !destBus) return null;
    if (!pos) return { node: destBus, gainScale: 1 };
    const mix = computeSpatialMix(pos.x, pos.y, this.listenerX, this.listenerY, maxRange);
    if (mix.gain <= 0.01) return null;

    const spatialGain = this.ctx.createGain();
    spatialGain.gain.value = mix.gain;

    if (typeof this.ctx.createStereoPanner === 'function') {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = mix.pan;
      spatialGain.connect(panner);
      panner.connect(destBus);
    } else {
      spatialGain.connect(destBus);
    }
    return { node: spatialGain, gainScale: mix.gain };
  }

  private playOggBuffer(cueId: AudioCueId, vol = 0.7, pos?: AudioPosition): boolean {
    if (!this.ctx || !this.masterGain || this.muted) return false;
    const buf = this.oggBuffers.get(cueId);
    if (!buf) return false;
    const out = this.createSpatialOut(pos);
    if (!out) return true; // out of audible range
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const gain = this.ctx.createGain();
    gain.gain.value = vol;
    src.connect(gain);
    gain.connect(out.node);
    src.start(this.ctx.currentTime);
    return true;
  }

  private playRadioClick(): void {
    this.tone(920, 440, 'square', 0.06, 0.08);
  }

  public playMelee(heavy: boolean, pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_melee', heavy ? 0.7 : 0.55, pos)) return;
    this.tone(heavy ? 180 : 220, 62, 'triangle', heavy ? 0.16 : 0.11, 0.24, pos);
  }

  public playGunshot(isSmg: boolean, pos?: AudioPosition): void {
    if (this.playOggBuffer(isSmg ? 'sfx_smg' : 'sfx_gunshot', isSmg ? 0.62 : 0.76, pos)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.createSpatialOut(pos);
    if (!out) return;
    const now = this.ctx.currentTime;
    const dur = isSmg ? 0.08 : 0.14;
    const buf = this.ctx.createBuffer(
      1,
      Math.floor(this.ctx.sampleRate * dur),
      this.ctx.sampleRate
    );
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (this.rng.next() * 2 - 1) * Math.exp(-i / (data.length * 0.25));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = isSmg ? 1500 : 950;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isSmg ? 0.28 : 0.36, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(out.node);
    src.start(now);

    this.tone(isSmg ? 240 : 185, 55, 'sawtooth', 0.08, 0.2, pos);
  }

  public playHit(pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_hit', 0.6, pos)) return;
    this.tone(160, 48, 'sawtooth', 0.11, 0.26, pos);
  }

  public playCrash(intensity = 1, pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_crash', Math.min(0.85, 0.45 + intensity * 0.3), pos)) return;
    const v = Math.min(0.45, 0.18 + intensity * 0.2);
    this.tone(115, 32, 'sawtooth', 0.22, v, pos);
  }

  public playHorn(pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_horn', 0.55, pos)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.createSpatialOut(pos, 860);
    if (!out) return;
    const now = this.ctx.currentTime;
    this.toneAt(420, 420, 'sawtooth', 0.14, 0.15, now, out.node);
    this.toneAt(530, 530, 'sawtooth', 0.14, 0.12, now, out.node);
    this.toneAt(420, 420, 'sawtooth', 0.16, 0.15, now + 0.18, out.node);
    this.toneAt(530, 530, 'sawtooth', 0.16, 0.12, now + 0.18, out.node);
  }

  public playSirenChirp(pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_siren', 0.5, pos)) return;
    this.tone(620, 1080, 'sine', 0.22, 0.11, pos);
  }

  public playPickup(): void {
    if (this.playOggBuffer('sfx_pickup', 0.65)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.toneAt(587.33, 587.33, 'triangle', 0.09, 0.2, now);
    this.toneAt(880, 880, 'triangle', 0.14, 0.22, now + 0.08);
  }

  public playStuntWhoosh(): void {
    if (this.playOggBuffer('sfx_stunt', 0.65)) return;
    this.tone(240, 720, 'sine', 0.45, 0.18);
  }

  public playTypeTick(): void {
    this.tone(720 + this.rng.next() * 120, 680, 'square', 0.025, 0.04);
  }

  public playMissionPassed(): void {
    if (this.playOggBuffer('sfx_mission_passed', 0.75)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => {
      this.toneAt(n, n, 'triangle', 0.28, 0.22, now + idx * 0.11);
    });
  }

  public playWastedSting(): void {
    if (this.playOggBuffer('sfx_wasted', 0.75)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.toneAt(220, 110, 'sawtooth', 0.7, 0.24, now);
    this.toneAt(164.81, 82.41, 'triangle', 0.85, 0.26, now + 0.05);
  }

  public playExplosion(pos?: AudioPosition): void {
    if (this.playOggBuffer('sfx_explosion', 0.85, pos)) return;
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.createSpatialOut(pos, 1200);
    if (!out) return;
    const now = this.ctx.currentTime;
    const dur = 0.55;
    const buf = this.ctx.createBuffer(
      1,
      Math.floor(this.ctx.sampleRate * dur),
      this.ctx.sampleRate
    );
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (this.rng.next() * 2 - 1) * Math.exp(-i / (data.length * 0.35));
    }
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 340;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.55, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(out.node);
    src.start(now);
    this.tone(95, 24, 'sine', 0.45, 0.4, pos);
  }

  private tone(
    startFreq: number,
    endFreq: number,
    type: OscillatorType,
    dur: number,
    vol: number,
    pos?: AudioPosition
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const out = this.createSpatialOut(pos);
    if (!out) return;
    this.toneAt(startFreq, endFreq, type, dur, vol, this.ctx.currentTime, out.node);
  }

  private toneAt(
    startFreq: number,
    endFreq: number,
    type: OscillatorType,
    dur: number,
    vol: number,
    startTime: number,
    dest?: AudioNode
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + dur);
    }
    gain.gain.setValueAtTime(vol, startTime);
    gain.gain.exponentialRampToValueAtTime(0.001, startTime + dur);
    osc.connect(gain);
    gain.connect(dest ?? this.sfxGain ?? this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  public dispose(): void {
    if (this.stepTimer !== null) window.clearInterval(this.stepTimer);
    for (const src of this.musicStemSources.values()) {
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    this.musicStemSources.clear();
    for (const src of [this.rainSource, this.ambSource, this.activeAmbOggSource, this.ambDroneOsc]) {
      if (!src) continue;
      try {
        src.stop();
      } catch {
        // ignore
      }
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
```

### `src/game/data/marinaMap.json` (2766 lines)

```json
{
  "format": "marina-map-v1",
  "version": 2,
  "name": "Marina Coast 1987 (Expanded)",
  "width": 5600,
  "height": 4160,
  "tileSize": 32,
  "seaStartY": 3420,
  "bayEastX": 5040,
  "districtSplitX": 2640,
  "districtSplitY": 1940,
  "roads": [
    {
      "x": 180,
      "y": 260,
      "w": 4820,
      "h": 120,
      "orientation": "h",
      "name": "North Bazaar Ring"
    },
    {
      "x": 180,
      "y": 820,
      "w": 4820,
      "h": 120,
      "orientation": "h",
      "name": "Spice Alley Avenue"
    },
    {
      "x": 180,
      "y": 1380,
      "w": 4820,
      "h": 120,
      "orientation": "h",
      "name": "Film Street Boulevard"
    },
    {
      "x": 180,
      "y": 1940,
      "w": 4820,
      "h": 132,
      "orientation": "h",
      "name": "Central Port Causeway"
    },
    {
      "x": 180,
      "y": 2520,
      "w": 4820,
      "h": 120,
      "orientation": "h",
      "name": "Harbour Row Avenue"
    },
    {
      "x": 180,
      "y": 3020,
      "w": 4820,
      "h": 120,
      "orientation": "h",
      "name": "Sea-Front Drive"
    },
    {
      "x": 180,
      "y": 3300,
      "w": 4820,
      "h": 96,
      "orientation": "h",
      "name": "Marina Promenade"
    },
    {
      "x": 220,
      "y": 260,
      "w": 120,
      "h": 3136,
      "orientation": "v",
      "name": "West Dock Road"
    },
    {
      "x": 860,
      "y": 260,
      "w": 120,
      "h": 3136,
      "orientation": "v",
      "name": "Old Town Spine"
    },
    {
      "x": 1480,
      "y": 260,
      "w": 120,
      "h": 3136,
      "orientation": "v",
      "name": "Market Cross"
    },
    {
      "x": 2080,
      "y": 260,
      "w": 120,
      "h": 3136,
      "orientation": "v",
      "name": "Bazaar Link Road"
    },
    {
      "x": 2640,
      "y": 260,
      "w": 132,
      "h": 3136,
      "orientation": "v",
      "name": "Regal Avenue"
    },
    {
      "x": 3340,
      "y": 260,
      "w": 120,
      "h": 3136,
      "orientation": "v",
      "name": "Cinema Parade"
    },
    {
      "x": 4040,
      "y": 260,
      "w": 120,
      "h": 3136,
      "orientation": "v",
      "name": "Radio Tower Way"
    },
    {
      "x": 4780,
      "y": 260,
      "w": 120,
      "h": 3136,
      "orientation": "v",
      "name": "Marina Cliff Highway"
    },
    {
      "x": 520,
      "y": 3380,
      "w": 96,
      "h": 520,
      "orientation": "v",
      "name": "Lighthouse Pier"
    }
  ],
  "buildings": [
    {
      "id": "zafar_warehouse_b",
      "x": 380,
      "y": 420,
      "w": 440,
      "h": 223,
      "district": "old_town",
      "roofColor": "#272033",
      "wallColor": "#161321",
      "heightOffset": 20,
      "label": "ZAFAR'S WAREHOUSE",
      "neonSign": {
        "text": "SPICE EXPORTS",
        "subText": "மசாலா",
        "color": "#ff9e3d",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "old_chai_1",
      "x": 380,
      "y": 679,
      "w": 198,
      "h": 101,
      "district": "old_town",
      "roofColor": "#272033",
      "wallColor": "#161321",
      "heightOffset": 12,
      "neonSign": {
        "text": "CHAI 24H",
        "color": "#ffd166",
        "side": "right"
      },
      "isTeaStall": true
    },
    {
      "id": "old_poster_1",
      "x": 609,
      "y": 679,
      "w": 211,
      "h": 101,
      "district": "old_town",
      "roofColor": "#272033",
      "wallColor": "#161321",
      "heightOffset": 14,
      "hasPosters": true
    },
    {
      "id": "zafar_fort_b",
      "x": 1020,
      "y": 420,
      "w": 420,
      "h": 245,
      "district": "old_town",
      "roofColor": "#272033",
      "wallColor": "#161321",
      "heightOffset": 26,
      "label": "ZAFAR'S FORT",
      "neonSign": {
        "text": "OLD TOWN FORT",
        "subText": "கோட்டை",
        "color": "#ff5c5c",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "rival_garage_b",
      "x": 1640,
      "y": 420,
      "w": 400,
      "h": 230,
      "district": "old_town",
      "roofColor": "#272033",
      "wallColor": "#161321",
      "heightOffset": 18,
      "label": "KOVIL RIVAL GARAGE",
      "neonSign": {
        "text": "KOVIL MOTORS",
        "color": "#ff9e3d",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "blk_3_0_a",
      "x": 2240,
      "y": 420,
      "w": 152,
      "h": 158,
      "district": "old_town",
      "roofColor": "#272033",
      "wallColor": "#161321",
      "heightOffset": 14,
      "hasPosters": false,
      "isTeaStall": false
    },
    {
      "id": "blk_3_0_b",
      "x": 2434,
      "y": 420,
      "w": 166,
      "h": 158,
      "district": "old_town",
      "roofColor": "#242c38",
      "wallColor": "#141a24",
      "heightOffset": 16
    },
    {
      "id": "blk_3_0_c",
      "x": 2240,
      "y": 622,
      "w": 360,
      "h": 158,
      "district": "old_town",
      "roofColor": "#2d2236",
      "wallColor": "#1b1424",
      "heightOffset": 16,
      "hasPosters": true
    },
    {
      "id": "regal_cinema_b",
      "x": 2812,
      "y": 420,
      "w": 488,
      "h": 259,
      "district": "film_street",
      "roofColor": "#261c3d",
      "wallColor": "#151026",
      "heightOffset": 28,
      "label": "REGAL CINEMA",
      "neonSign": {
        "text": "REGAL 70MM",
        "subText": "ரீகல் சினிமா",
        "color": "#ff2e88",
        "side": "bottom"
      },
      "hasPosters": true,
      "isLandmark": true
    },
    {
      "id": "radio_marina_b",
      "x": 3500,
      "y": 420,
      "w": 500,
      "h": 259,
      "district": "film_street",
      "roofColor": "#261c3d",
      "wallColor": "#151026",
      "heightOffset": 30,
      "label": "RADIO MARINA 98.4",
      "neonSign": {
        "text": "RADIO MARINA 98.4",
        "subText": "வானொலி",
        "color": "#00e5ff",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "film_studios_b",
      "x": 4200,
      "y": 420,
      "w": 540,
      "h": 266,
      "district": "film_street",
      "roofColor": "#261c3d",
      "wallColor": "#151026",
      "heightOffset": 24,
      "label": "MARINA FILM STUDIOS",
      "neonSign": {
        "text": "SUNDARAM STUDIOS",
        "subText": "ஸ்டுடியோ",
        "color": "#ffd166",
        "side": "bottom"
      },
      "hasPosters": true
    },
    {
      "id": "blk_0_1_a",
      "x": 380,
      "y": 980,
      "w": 191,
      "h": 158,
      "district": "old_town",
      "roofColor": "#242c38",
      "wallColor": "#141a24",
      "heightOffset": 17,
      "hasPosters": false,
      "isTeaStall": true
    },
    {
      "id": "blk_0_1_b",
      "x": 613,
      "y": 980,
      "w": 207,
      "h": 158,
      "district": "old_town",
      "roofColor": "#2d2236",
      "wallColor": "#1b1424",
      "heightOffset": 16
    },
    {
      "id": "blk_0_1_c",
      "x": 380,
      "y": 1182,
      "w": 440,
      "h": 158,
      "district": "old_town",
      "roofColor": "#272033",
      "wallColor": "#161321",
      "heightOffset": 16,
      "hasPosters": true
    },
    {
      "id": "clothing_shop_b",
      "x": 1020,
      "y": 980,
      "w": 202,
      "h": 173,
      "district": "old_town",
      "roofColor": "#242c38",
      "wallColor": "#141a24",
      "heightOffset": 16,
      "label": "LAKSHMI SILKS",
      "neonSign": {
        "text": "LAKSHMI CLOTHIERS",
        "subText": "ஆடைகள்",
        "color": "#ff2e88",
        "side": "bottom"
      },
      "hasPosters": true,
      "isLandmark": true
    },
    {
      "id": "old_bazaar_tea",
      "x": 1247,
      "y": 980,
      "w": 193,
      "h": 173,
      "district": "old_town",
      "roofColor": "#242c38",
      "wallColor": "#141a24",
      "heightOffset": 14,
      "isTeaStall": true
    },
    {
      "id": "old_bazaar_main",
      "x": 1020,
      "y": 1189,
      "w": 420,
      "h": 151,
      "district": "old_town",
      "roofColor": "#242c38",
      "wallColor": "#141a24",
      "heightOffset": 16,
      "label": "OLD TOWN BAZAAR",
      "neonSign": {
        "text": "BAZAAR LANE",
        "subText": "பஜார்",
        "color": "#ff9e3d",
        "side": "top"
      },
      "hasPosters": true
    },
    {
      "id": "blk_2_1_a",
      "x": 1640,
      "y": 980,
      "w": 171,
      "h": 158,
      "district": "old_town",
      "roofColor": "#242c38",
      "wallColor": "#141a24",
      "heightOffset": 14,
      "hasPosters": false,
      "isTeaStall": false
    },
    {
      "id": "blk_2_1_b",
      "x": 1853,
      "y": 980,
      "w": 187,
      "h": 158,
      "district": "old_town",
      "roofColor": "#242c38",
      "wallColor": "#141a24",
      "heightOffset": 16
    },
    {
      "id": "blk_2_1_c",
      "x": 1640,
      "y": 1182,
      "w": 400,
      "h": 158,
      "district": "old_town",
      "roofColor": "#2d2236",
      "wallColor": "#1b1424",
      "heightOffset": 16,
      "hasPosters": true
    },
    {
      "id": "blk_3_1_a",
      "x": 2240,
      "y": 980,
      "w": 152,
      "h": 158,
      "district": "old_town",
      "roofColor": "#242c38",
      "wallColor": "#141a24",
      "heightOffset": 17,
      "hasPosters": true,
      "isTeaStall": true
    },
    {
      "id": "blk_3_1_b",
      "x": 2434,
      "y": 980,
      "w": 166,
      "h": 158,
      "district": "old_town",
      "roofColor": "#2d2236",
      "wallColor": "#1b1424",
      "heightOffset": 16,
      "neonSign": {
        "text": "TAILORS & TEA",
        "color": "#00e5ff",
        "side": "bottom"
      }
    },
    {
      "id": "blk_3_1_c",
      "x": 2240,
      "y": 1182,
      "w": 360,
      "h": 158,
      "district": "old_town",
      "roofColor": "#272033",
      "wallColor": "#161321",
      "heightOffset": 16,
      "hasPosters": false
    },
    {
      "id": "weapon_shop_b",
      "x": 2812,
      "y": 980,
      "w": 254,
      "h": 187,
      "district": "film_street",
      "roofColor": "#1e233b",
      "wallColor": "#121526",
      "heightOffset": 18,
      "label": "RAJAN ARMS",
      "neonSign": {
        "text": "RAJAN ARMS & GEAR",
        "subText": "ஆயுதக் கடை",
        "color": "#ff9e3d",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "star_video_b",
      "x": 3095,
      "y": 980,
      "w": 205,
      "h": 187,
      "district": "film_street",
      "roofColor": "#1e233b",
      "wallColor": "#121526",
      "heightOffset": 14,
      "neonSign": {
        "text": "STAR VIDEO",
        "color": "#ffd166",
        "side": "bottom"
      },
      "hasPosters": true
    },
    {
      "id": "film_press_b",
      "x": 2812,
      "y": 1203,
      "w": 488,
      "h": 137,
      "district": "film_street",
      "roofColor": "#1e233b",
      "wallColor": "#121526",
      "heightOffset": 18,
      "label": "MARINA CHRONICLE",
      "neonSign": {
        "text": "CHRONICLE PRESS",
        "color": "#00e5ff",
        "side": "top"
      },
      "isLandmark": true
    },
    {
      "id": "neon_lotus_b",
      "x": 3500,
      "y": 980,
      "w": 500,
      "h": 259,
      "district": "film_street",
      "roofColor": "#1e233b",
      "wallColor": "#121526",
      "heightOffset": 24,
      "label": "NEON LOTUS CLUB",
      "neonSign": {
        "text": "NEON LOTUS",
        "subText": "நியான் லோட்டஸ்",
        "color": "#ff2e88",
        "side": "bottom"
      },
      "hasPosters": true,
      "isLandmark": true
    },
    {
      "id": "film_6_1_top",
      "x": 4200,
      "y": 980,
      "w": 540,
      "h": 162,
      "district": "film_street",
      "roofColor": "#1e233b",
      "wallColor": "#121526",
      "heightOffset": 20,
      "hasPosters": true,
      "neonSign": {
        "text": "CINE PALACE",
        "color": "#00e5ff",
        "side": "bottom"
      }
    },
    {
      "id": "film_6_1_bot",
      "x": 4200,
      "y": 1181,
      "w": 540,
      "h": 158,
      "district": "film_street",
      "roofColor": "#2b1d3d",
      "wallColor": "#181024",
      "heightOffset": 18,
      "hasPosters": true
    },
    {
      "id": "blk_0_2_a",
      "x": 380,
      "y": 1540,
      "w": 191,
      "h": 158,
      "district": "old_town",
      "roofColor": "#2d2236",
      "wallColor": "#1b1424",
      "heightOffset": 20,
      "hasPosters": true,
      "isTeaStall": false
    },
    {
      "id": "blk_0_2_b",
      "x": 613,
      "y": 1540,
      "w": 207,
      "h": 158,
      "district": "old_town",
      "roofColor": "#272033",
      "wallColor": "#161321",
      "heightOffset": 16
    },
    {
      "id": "blk_0_2_c",
      "x": 380,
      "y": 1742,
      "w": 440,
      "h": 158,
      "district": "old_town",
      "roofColor": "#242c38",
      "wallColor": "#141a24",
      "heightOffset": 16,
      "hasPosters": false
    },
    {
      "id": "blk_1_2_a",
      "x": 1020,
      "y": 1540,
      "w": 181,
      "h": 158,
      "district": "old_town",
      "roofColor": "#2d2236",
      "wallColor": "#1b1424",
      "heightOffset": 14,
      "hasPosters": false,
      "isTeaStall": false
    },
    {
      "id": "blk_1_2_b",
      "x": 1243,
      "y": 1540,
      "w": 197,
      "h": 158,
      "district": "old_town",
      "roofColor": "#242c38",
      "wallColor": "#141a24",
      "heightOffset": 16
    },
    {
      "id": "blk_1_2_c",
      "x": 1020,
      "y": 1742,
      "w": 420,
      "h": 158,
      "district": "old_town",
      "roofColor": "#2d2236",
      "wallColor": "#1b1424",
      "heightOffset": 16,
      "hasPosters": true
    },
    {
      "id": "press_2_b",
      "x": 1640,
      "y": 1540,
      "w": 400,
      "h": 223,
      "district": "old_town",
      "roofColor": "#2d2236",
      "wallColor": "#1b1424",
      "heightOffset": 18,
      "label": "COASTAL EXPRESS",
      "neonSign": {
        "text": "COASTAL GAZETTE",
        "color": "#00e5ff",
        "side": "bottom"
      },
      "hasPosters": true,
      "isLandmark": true
    },
    {
      "id": "blk_3_2_a",
      "x": 2240,
      "y": 1540,
      "w": 152,
      "h": 158,
      "district": "old_town",
      "roofColor": "#2d2236",
      "wallColor": "#1b1424",
      "heightOffset": 20,
      "hasPosters": false,
      "isTeaStall": false
    },
    {
      "id": "blk_3_2_b",
      "x": 2434,
      "y": 1540,
      "w": 166,
      "h": 158,
      "district": "old_town",
      "roofColor": "#272033",
      "wallColor": "#161321",
      "heightOffset": 16
    },
    {
      "id": "blk_3_2_c",
      "x": 2240,
      "y": 1742,
      "w": 360,
      "h": 158,
      "district": "old_town",
      "roofColor": "#242c38",
      "wallColor": "#141a24",
      "heightOffset": 16,
      "hasPosters": true
    },
    {
      "id": "film_4_2_top",
      "x": 2812,
      "y": 1540,
      "w": 488,
      "h": 162,
      "district": "film_street",
      "roofColor": "#2b1d3d",
      "wallColor": "#181024",
      "heightOffset": 20,
      "hasPosters": true,
      "neonSign": {
        "text": "CASSETTE KING",
        "color": "#ffd166",
        "side": "bottom"
      }
    },
    {
      "id": "film_4_2_bot",
      "x": 2812,
      "y": 1741,
      "w": 488,
      "h": 158,
      "district": "film_street",
      "roofColor": "#1e233b",
      "wallColor": "#121526",
      "heightOffset": 18,
      "hasPosters": true
    },
    {
      "id": "film_5_2_top",
      "x": 3500,
      "y": 1540,
      "w": 500,
      "h": 162,
      "district": "film_street",
      "roofColor": "#2b1d3d",
      "wallColor": "#181024",
      "heightOffset": 20,
      "hasPosters": true,
      "neonSign": {
        "text": "DISCO 87",
        "color": "#00e5ff",
        "side": "bottom"
      }
    },
    {
      "id": "film_5_2_bot",
      "x": 3500,
      "y": 1741,
      "w": 500,
      "h": 158,
      "district": "film_street",
      "roofColor": "#2b1d3d",
      "wallColor": "#181024",
      "heightOffset": 18,
      "hasPosters": true
    },
    {
      "id": "film_disco_b",
      "x": 4200,
      "y": 1540,
      "w": 248,
      "h": 180,
      "district": "film_street",
      "roofColor": "#2b1d3d",
      "wallColor": "#181024",
      "heightOffset": 16,
      "neonSign": {
        "text": "SYNTH RECORDS",
        "color": "#ff2e88",
        "side": "bottom"
      },
      "hasPosters": true
    },
    {
      "id": "film_tea_b",
      "x": 4492,
      "y": 1540,
      "w": 248,
      "h": 180,
      "district": "film_street",
      "roofColor": "#2b1d3d",
      "wallColor": "#181024",
      "heightOffset": 14,
      "neonSign": {
        "text": "MIDNIGHT CHAI",
        "color": "#ff9e3d",
        "side": "bottom"
      },
      "isTeaStall": true
    },
    {
      "id": "prison_b",
      "x": 380,
      "y": 2112,
      "w": 440,
      "h": 265,
      "district": "harbour_row",
      "roofColor": "#1d2a38",
      "wallColor": "#111922",
      "heightOffset": 26,
      "label": "CENTRAL PRISON",
      "neonSign": {
        "text": "MARINA CENTRAL JAIL",
        "color": "#ff5c5c",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "gears_garage_b",
      "x": 1020,
      "y": 2112,
      "w": 235,
      "h": 191,
      "district": "harbour_row",
      "roofColor": "#1d2a38",
      "wallColor": "#111922",
      "heightOffset": 18,
      "label": "GEARS' GARAGE",
      "neonSign": {
        "text": "GEARS' SAFEHOUSE",
        "subText": "கேரேஜ்",
        "color": "#00e5ff",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "murugan_tea_b",
      "x": 1280,
      "y": 2112,
      "w": 160,
      "h": 191,
      "district": "harbour_row",
      "roofColor": "#1d2a38",
      "wallColor": "#111922",
      "heightOffset": 12,
      "neonSign": {
        "text": "MURUGAN TEA",
        "color": "#ffd166",
        "side": "bottom"
      },
      "isTeaStall": true
    },
    {
      "id": "harbour_mod_b",
      "x": 1020,
      "y": 2340,
      "w": 420,
      "h": 140,
      "district": "harbour_row",
      "roofColor": "#1d2a38",
      "wallColor": "#111922",
      "heightOffset": 16,
      "label": "MARINA AUTO WORKS",
      "neonSign": {
        "text": "AUTO REPAIR & TUNE",
        "color": "#ff9e3d",
        "side": "top"
      },
      "isLandmark": true
    },
    {
      "id": "customs_yard_b",
      "x": 1640,
      "y": 2112,
      "w": 400,
      "h": 239,
      "district": "harbour_row",
      "roofColor": "#1d2a38",
      "wallColor": "#111922",
      "heightOffset": 20,
      "label": "CUSTOMS BONDED YARD",
      "neonSign": {
        "text": "PORT CUSTOMS",
        "color": "#ff9e3d",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "blk_3_3_a",
      "x": 2240,
      "y": 2112,
      "w": 152,
      "h": 161,
      "district": "harbour_row",
      "roofColor": "#1d2a38",
      "wallColor": "#111922",
      "heightOffset": 14,
      "hasPosters": true,
      "isTeaStall": false
    },
    {
      "id": "blk_3_3_b",
      "x": 2434,
      "y": 2112,
      "w": 166,
      "h": 161,
      "district": "harbour_row",
      "roofColor": "#222c38",
      "wallColor": "#131a24",
      "heightOffset": 16
    },
    {
      "id": "blk_3_3_c",
      "x": 2240,
      "y": 2317,
      "w": 360,
      "h": 163,
      "district": "harbour_row",
      "roofColor": "#192834",
      "wallColor": "#0f1821",
      "heightOffset": 16,
      "hasPosters": false
    },
    {
      "id": "police_depot_b",
      "x": 2812,
      "y": 2112,
      "w": 488,
      "h": 265,
      "district": "marina_hills",
      "roofColor": "#1f2d3b",
      "wallColor": "#121c26",
      "heightOffset": 24,
      "label": "MARINA POLICE DEPOT",
      "neonSign": {
        "text": "POLICE HQ",
        "subText": "காவல் நிலையம்",
        "color": "#29b6f6",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "commissioner_villa_b",
      "x": 3500,
      "y": 2112,
      "w": 500,
      "h": 265,
      "district": "marina_hills",
      "roofColor": "#1f2d3b",
      "wallColor": "#121c26",
      "heightOffset": 26,
      "label": "COMMISSIONER'S VILLA",
      "neonSign": {
        "text": "NAIDU RESIDENCE",
        "color": "#ffd166",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "hills_6_3",
      "x": 4224,
      "y": 2132,
      "w": 492,
      "h": 328,
      "district": "marina_hills",
      "roofColor": "#1f2d3b",
      "wallColor": "#121c26",
      "heightOffset": 20,
      "label": "CLIFFSIDE ESTATES",
      "neonSign": {
        "text": "MARINA HEIGHTS",
        "color": "#ffd166",
        "side": "bottom"
      }
    },
    {
      "id": "rathnavel_office_b",
      "x": 380,
      "y": 2680,
      "w": 440,
      "h": 198,
      "district": "harbour_row",
      "roofColor": "#222c38",
      "wallColor": "#131a24",
      "heightOffset": 24,
      "label": "RATHNAVEL'S PORT OFFICE",
      "neonSign": {
        "text": "MAHARAJA SHIPPING",
        "subText": "துறைமுகம்",
        "color": "#ffd166",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "sundari_dock_b",
      "x": 1020,
      "y": 2680,
      "w": 420,
      "h": 186,
      "district": "harbour_row",
      "roofColor": "#222c38",
      "wallColor": "#131a24",
      "heightOffset": 22,
      "label": "SUNDARI DOCK WAREHOUSE",
      "neonSign": {
        "text": "SUNDARI DOCK NO.4",
        "color": "#00e5ff",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "fish_market_b",
      "x": 1640,
      "y": 2680,
      "w": 400,
      "h": 192,
      "district": "harbour_row",
      "roofColor": "#222c38",
      "wallColor": "#131a24",
      "heightOffset": 16,
      "label": "HARBOUR FISH MARKET",
      "neonSign": {
        "text": "FISH MARKET",
        "subText": "மீன் சந்தை",
        "color": "#00e5ff",
        "side": "bottom"
      },
      "isTeaStall": true,
      "isLandmark": true
    },
    {
      "id": "press_3_b",
      "x": 2240,
      "y": 2680,
      "w": 360,
      "h": 192,
      "district": "harbour_row",
      "roofColor": "#222c38",
      "wallColor": "#131a24",
      "heightOffset": 18,
      "label": "PORT TELEGRAPH DESK",
      "neonSign": {
        "text": "PORT TELEGRAPH",
        "color": "#ffd166",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "marina_hospital_b",
      "x": 2812,
      "y": 2680,
      "w": 488,
      "h": 204,
      "district": "marina_hills",
      "roofColor": "#25273c",
      "wallColor": "#151626",
      "heightOffset": 22,
      "label": "MARINA GENERAL HOSPITAL",
      "neonSign": {
        "text": "GENERAL HOSPITAL +",
        "subText": "மருத்துவமனை",
        "color": "#ff3b5c",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "seafront_villa_b",
      "x": 3500,
      "y": 2680,
      "w": 500,
      "h": 198,
      "district": "marina_hills",
      "roofColor": "#25273c",
      "wallColor": "#151626",
      "heightOffset": 18,
      "label": "SEA-FRONT CLUB",
      "neonSign": {
        "text": "MARINA BAY PALMS",
        "color": "#00e5ff",
        "side": "bottom"
      }
    },
    {
      "id": "east_boatshed_b",
      "x": 4200,
      "y": 2680,
      "w": 540,
      "h": 192,
      "district": "marina_hills",
      "roofColor": "#25273c",
      "wallColor": "#151626",
      "heightOffset": 18,
      "label": "EAST CLIFF BOAT SHED",
      "neonSign": {
        "text": "CLIFF MARINA",
        "color": "#ff9e3d",
        "side": "bottom"
      },
      "isLandmark": true
    },
    {
      "id": "seafront_1",
      "x": 1036,
      "y": 3164,
      "w": 388,
      "h": 112,
      "district": "harbour_row",
      "roofColor": "#192834",
      "wallColor": "#0f1821",
      "heightOffset": 14,
      "isTeaStall": true,
      "hasPosters": false
    },
    {
      "id": "seafront_3",
      "x": 2256,
      "y": 3164,
      "w": 328,
      "h": 112,
      "district": "harbour_row",
      "roofColor": "#192834",
      "wallColor": "#0f1821",
      "heightOffset": 14,
      "isTeaStall": true,
      "hasPosters": false
    },
    {
      "id": "seafront_4",
      "x": 2828,
      "y": 3164,
      "w": 456,
      "h": 112,
      "district": "marina_hills",
      "roofColor": "#292238",
      "wallColor": "#171324",
      "heightOffset": 14,
      "isTeaStall": false,
      "hasPosters": true
    },
    {
      "id": "seafront_6",
      "x": 4216,
      "y": 3164,
      "w": 508,
      "h": 112,
      "district": "marina_hills",
      "roofColor": "#292238",
      "wallColor": "#171324",
      "heightOffset": 14,
      "isTeaStall": false,
      "hasPosters": false,
      "neonSign": {
        "text": "BEACH PAVILION",
        "color": "#00e5ff",
        "side": "top"
      }
    }
  ],
  "landmarks": [
    {
      "id": "prison_gate",
      "name": "Central Prison Gate",
      "district": "harbour_row",
      "x": 590,
      "y": 2450,
      "icon": "prison"
    },
    {
      "id": "gears_garage",
      "name": "Gears' Garage (Safehouse)",
      "district": "harbour_row",
      "x": 1150,
      "y": 2330,
      "icon": "garage"
    },
    {
      "id": "sundari_dock",
      "name": "Sundari Dock & Warehouses",
      "district": "harbour_row",
      "x": 1220,
      "y": 2940,
      "icon": "dock"
    },
    {
      "id": "fish_market",
      "name": "Harbour Fish Market",
      "district": "harbour_row",
      "x": 1840,
      "y": 2940,
      "icon": "dock"
    },
    {
      "id": "lighthouse",
      "name": "Marina Lighthouse",
      "district": "harbour_row",
      "x": 568,
      "y": 3820,
      "icon": "lighthouse"
    },
    {
      "id": "rathnavel_office",
      "name": "Rathnavel's Port Office",
      "district": "harbour_row",
      "x": 590,
      "y": 2940,
      "icon": "dock"
    },
    {
      "id": "old_town_bazaar",
      "name": "Old Town Bazaar",
      "district": "old_town",
      "x": 1220,
      "y": 1175,
      "icon": "bazaar"
    },
    {
      "id": "zafar_warehouse",
      "name": "Zafar's Spice Warehouse",
      "district": "old_town",
      "x": 600,
      "y": 660,
      "icon": "bazaar"
    },
    {
      "id": "zafar_fort",
      "name": "Zafar's Old Town Fort",
      "district": "old_town",
      "x": 1220,
      "y": 710,
      "icon": "bazaar"
    },
    {
      "id": "rival_garage",
      "name": "Kovil Rival Garage",
      "district": "old_town",
      "x": 1840,
      "y": 710,
      "icon": "garage"
    },
    {
      "id": "shop_1",
      "name": "Murugan Tea & Provisions",
      "district": "harbour_row",
      "x": 1360,
      "y": 2330,
      "icon": "bazaar"
    },
    {
      "id": "shop_2",
      "name": "Lakshmi Silk & Jackets",
      "district": "old_town",
      "x": 1120,
      "y": 1175,
      "icon": "bazaar"
    },
    {
      "id": "shop_3",
      "name": "Star Video & Cassettes",
      "district": "film_street",
      "x": 3200,
      "y": 1190,
      "icon": "cinema"
    },
    {
      "id": "regal_cinema",
      "name": "Regal Cinema",
      "district": "film_street",
      "x": 3050,
      "y": 720,
      "icon": "cinema"
    },
    {
      "id": "neon_lotus",
      "name": "Neon Lotus Nightclub",
      "district": "film_street",
      "x": 3750,
      "y": 1290,
      "icon": "club"
    },
    {
      "id": "radio_marina",
      "name": "Radio Marina 98.4 Station",
      "district": "film_street",
      "x": 3750,
      "y": 720,
      "icon": "radio"
    },
    {
      "id": "film_rooftops",
      "name": "Film Street Neon Alley",
      "district": "film_street",
      "x": 3050,
      "y": 1190,
      "icon": "cinema"
    },
    {
      "id": "press_1",
      "name": "Marina Chronicle Press",
      "district": "film_street",
      "x": 3050,
      "y": 1360,
      "icon": "cinema"
    },
    {
      "id": "press_2",
      "name": "Coastal Express Gazette",
      "district": "old_town",
      "x": 1840,
      "y": 1820,
      "icon": "bazaar"
    },
    {
      "id": "press_3",
      "name": "Port Telegraph Desk",
      "district": "harbour_row",
      "x": 2420,
      "y": 2940,
      "icon": "dock"
    },
    {
      "id": "police_depot",
      "name": "Marina Police Depot",
      "district": "marina_hills",
      "x": 3050,
      "y": 2450,
      "icon": "police"
    },
    {
      "id": "commissioner_villa",
      "name": "Commissioner Naidu's Villa",
      "district": "marina_hills",
      "x": 3750,
      "y": 2450,
      "icon": "villa"
    },
    {
      "id": "marina_hospital",
      "name": "Marina General Hospital",
      "district": "marina_hills",
      "x": 3050,
      "y": 2950,
      "icon": "villa"
    },
    {
      "id": "seafront_start",
      "name": "Marina Promenade Start",
      "district": "marina_hills",
      "x": 4620,
      "y": 3348,
      "icon": "villa"
    },
    {
      "id": "highway_convoy",
      "name": "Cliff Highway Overpass",
      "district": "marina_hills",
      "x": 4840,
      "y": 1680,
      "icon": "dock"
    },
    {
      "id": "smuggle_1",
      "name": "North Pier Container Yard",
      "district": "harbour_row",
      "x": 560,
      "y": 3180,
      "icon": "dock"
    },
    {
      "id": "smuggle_2",
      "name": "East Cliff Boat Shed",
      "district": "marina_hills",
      "x": 4460,
      "y": 2950,
      "icon": "dock"
    },
    {
      "id": "smuggle_3",
      "name": "Customs Bonded Yard",
      "district": "harbour_row",
      "x": 1840,
      "y": 2410,
      "icon": "dock"
    },
    {
      "id": "race_cp1",
      "name": "Promenade Turn",
      "district": "harbour_row",
      "x": 2140,
      "y": 3348
    },
    {
      "id": "race_cp2",
      "name": "West Dock Straight",
      "district": "harbour_row",
      "x": 280,
      "y": 2000
    },
    {
      "id": "race_cp3",
      "name": "Film Street Chicane",
      "district": "film_street",
      "x": 2706,
      "y": 1440
    },
    {
      "id": "race_cp4",
      "name": "Cliff Highway Sprint",
      "district": "marina_hills",
      "x": 4840,
      "y": 2000
    },
    {
      "id": "race_finish",
      "name": "Marina Sea-Front Finish",
      "district": "marina_hills",
      "x": 3400,
      "y": 3348
    },
    {
      "id": "weapon_shop",
      "name": "Rajan Arms & Surplus",
      "district": "film_street",
      "x": 2940,
      "y": 1190,
      "icon": "bazaar"
    },
    {
      "id": "garage_mod",
      "name": "Marina Auto Works",
      "district": "harbour_row",
      "x": 1220,
      "y": 2500,
      "icon": "garage"
    },
    {
      "id": "sundari_pier_water",
      "name": "Sundari Pier Mooring",
      "district": "harbour_row",
      "x": 1340,
      "y": 3478,
      "icon": "dock"
    },
    {
      "id": "bay_buoy_1",
      "name": "South Bay Marker Buoy",
      "district": "harbour_row",
      "x": 2050,
      "y": 3740,
      "icon": "dock"
    },
    {
      "id": "lighthouse_dock_water",
      "name": "Lighthouse Breakwater Buoy",
      "district": "harbour_row",
      "x": 760,
      "y": 3880,
      "icon": "lighthouse"
    },
    {
      "id": "bay_buoy_2",
      "name": "Promenade Deep-Water Buoy",
      "district": "marina_hills",
      "x": 3580,
      "y": 3760,
      "icon": "dock"
    },
    {
      "id": "bay_east_cove",
      "name": "East Cliff Smuggler Cove",
      "district": "marina_hills",
      "x": 5260,
      "y": 2680,
      "icon": "dock"
    }
  ],
  "shops": [
    {
      "id": "safehouse_garage",
      "kind": "safehouse",
      "name": "Gears' Garage (Safehouse)",
      "subtitle": "Save Progress · Vehicle Storage · Rest & Clear Heat",
      "district": "harbour_row",
      "x": 1150,
      "y": 2330,
      "color": "#00e5ff"
    },
    {
      "id": "weapon_shop",
      "kind": "weapon",
      "name": "Rajan Arms & Surplus",
      "subtitle": "Weapons · Kevlar Armour · Medkits",
      "district": "film_street",
      "x": 2940,
      "y": 1190,
      "color": "#ff9e3d"
    },
    {
      "id": "garage_mod",
      "kind": "garage",
      "name": "Marina Auto Works",
      "subtitle": "Repair Hull & Tires · Respray · Turbo Engine Tune",
      "district": "harbour_row",
      "x": 1220,
      "y": 2500,
      "color": "#ffd166"
    },
    {
      "id": "clothing_shop",
      "kind": "clothing",
      "name": "Lakshmi Silk & Jackets",
      "subtitle": "1987 Marina Streetwear & Outfits",
      "district": "old_town",
      "x": 1120,
      "y": 1175,
      "color": "#ff2e88"
    }
  ],
  "stuntRamps": [
    {
      "id": "jump_1",
      "name": "Harbour Crane Leap",
      "x": 1180,
      "y": 3348,
      "angle": 0,
      "length": 56,
      "width": 38
    },
    {
      "id": "jump_2",
      "name": "Film Street Neon Launch",
      "x": 2706,
      "y": 1680,
      "angle": -1.5707963267948966,
      "length": 56,
      "width": 38
    },
    {
      "id": "jump_3",
      "name": "Cliff Highway Overdrive",
      "x": 4840,
      "y": 2320,
      "angle": 1.5707963267948966,
      "length": 56,
      "width": 38
    },
    {
      "id": "jump_4",
      "name": "Old Town Bazaar Hop",
      "x": 1840,
      "y": 880,
      "angle": 3.141592653589793,
      "length": 56,
      "width": 38
    },
    {
      "id": "jump_5",
      "name": "Promenade Sea Spray",
      "x": 3560,
      "y": 3348,
      "angle": 0,
      "length": 56,
      "width": 38
    },
    {
      "id": "jump_6",
      "name": "Lighthouse Pier Boost",
      "x": 568,
      "y": 3580,
      "angle": 1.5707963267948966,
      "length": 56,
      "width": 38
    },
    {
      "id": "jump_7",
      "name": "Causeway Express Leap",
      "x": 3740,
      "y": 2006,
      "angle": 0,
      "length": 56,
      "width": 38
    },
    {
      "id": "jump_8",
      "name": "Studio Gate Jump",
      "x": 4100,
      "y": 880,
      "angle": -1.5707963267948966,
      "length": 56,
      "width": 38
    },
    {
      "id": "ramp_09",
      "name": "Cliffside Overpass Jump",
      "x": 920,
      "y": 1843,
      "angle": 1.571,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_10",
      "name": "Pier Approach Launch",
      "x": 3400,
      "y": 2945,
      "angle": 1.571,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_11",
      "name": "Monsoon Canal Leap",
      "x": 920,
      "y": 2733,
      "angle": -1.571,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_12",
      "name": "Lotus Plaza Ramp",
      "x": 2706,
      "y": 2343,
      "angle": -1.571,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_13",
      "name": "Radio Tower Sprint",
      "x": 992,
      "y": 1440,
      "angle": 0,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_14",
      "name": "Spice Market Flyover",
      "x": 3400,
      "y": 2330,
      "angle": 1.571,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_15",
      "name": "Depot Exit Boost",
      "x": 4100,
      "y": 2458,
      "angle": 1.571,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_16",
      "name": "Coastal Boulevard Jump",
      "x": 3212,
      "y": 880,
      "angle": 3.142,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_17",
      "name": "Lighthouse Approach Leap",
      "x": 4279,
      "y": 1440,
      "angle": 3.142,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_18",
      "name": "East Cove Launch",
      "x": 4293,
      "y": 2006,
      "angle": 3.142,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_19",
      "name": "Dockside Container Hop",
      "x": 472,
      "y": 2580,
      "angle": 3.142,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_20",
      "name": "Hilltop Villa Crest",
      "x": 2706,
      "y": 569,
      "angle": 1.571,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_21",
      "name": "Midnight Expressway Jump",
      "x": 4840,
      "y": 3079,
      "angle": 1.571,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_22",
      "name": "Regal Alley Catapult",
      "x": 3400,
      "y": 1314,
      "angle": -1.571,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_23",
      "name": "Fish Market Ramp",
      "x": 1529,
      "y": 2580,
      "angle": 0,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_24",
      "name": "Grand Seawall Vault",
      "x": 2484,
      "y": 3080,
      "angle": 0,
      "length": 74,
      "width": 34
    },
    {
      "id": "ramp_25",
      "name": "Dawn Horizon Leap",
      "x": 1035,
      "y": 880,
      "angle": 3.142,
      "length": 74,
      "width": 34
    }
  ],
  "filmReels": [
    {
      "id": "reel_1",
      "x": 568,
      "y": 3740,
      "district": "harbour_row"
    },
    {
      "id": "reel_2",
      "x": 1000,
      "y": 2450,
      "district": "harbour_row"
    },
    {
      "id": "reel_3",
      "x": 2040,
      "y": 3200,
      "district": "harbour_row"
    },
    {
      "id": "reel_4",
      "x": 600,
      "y": 760,
      "district": "old_town"
    },
    {
      "id": "reel_5",
      "x": 1220,
      "y": 760,
      "district": "old_town"
    },
    {
      "id": "reel_6",
      "x": 1840,
      "y": 1880,
      "district": "old_town"
    },
    {
      "id": "reel_7",
      "x": 3050,
      "y": 760,
      "district": "film_street"
    },
    {
      "id": "reel_8",
      "x": 3750,
      "y": 760,
      "district": "film_street"
    },
    {
      "id": "reel_9",
      "x": 4460,
      "y": 1320,
      "district": "film_street"
    },
    {
      "id": "reel_10",
      "x": 3750,
      "y": 2480,
      "district": "marina_hills"
    },
    {
      "id": "reel_11",
      "x": 3050,
      "y": 2480,
      "district": "marina_hills"
    },
    {
      "id": "reel_12",
      "x": 4460,
      "y": 3220,
      "district": "marina_hills"
    },
    {
      "id": "reel_13",
      "x": 4928,
      "y": 2587,
      "district": "marina_hills"
    },
    {
      "id": "reel_14",
      "x": 1550,
      "y": 2100,
      "district": "harbour_row"
    },
    {
      "id": "reel_15",
      "x": 4012,
      "y": 945,
      "district": "film_street"
    },
    {
      "id": "reel_16",
      "x": 4928,
      "y": 1978,
      "district": "marina_hills"
    },
    {
      "id": "reel_17",
      "x": 4642,
      "y": 2492,
      "district": "marina_hills"
    },
    {
      "id": "reel_18",
      "x": 3912,
      "y": 1352,
      "district": "film_street"
    },
    {
      "id": "reel_19",
      "x": 1513,
      "y": 232,
      "district": "old_town"
    },
    {
      "id": "reel_20",
      "x": 832,
      "y": 3104,
      "district": "harbour_row"
    },
    {
      "id": "reel_21",
      "x": 4437,
      "y": 232,
      "district": "film_street"
    },
    {
      "id": "reel_22",
      "x": 4158,
      "y": 2992,
      "district": "marina_hills"
    },
    {
      "id": "reel_23",
      "x": 1041,
      "y": 232,
      "district": "old_town"
    },
    {
      "id": "reel_24",
      "x": 3341,
      "y": 792,
      "district": "film_street"
    },
    {
      "id": "reel_25",
      "x": 2800,
      "y": 2940,
      "district": "marina_hills"
    },
    {
      "id": "reel_26",
      "x": 4012,
      "y": 3263,
      "district": "marina_hills"
    },
    {
      "id": "reel_27",
      "x": 368,
      "y": 2462,
      "district": "harbour_row"
    },
    {
      "id": "reel_28",
      "x": 2723,
      "y": 408,
      "district": "film_street"
    },
    {
      "id": "reel_29",
      "x": 2357,
      "y": 2992,
      "district": "harbour_row"
    },
    {
      "id": "reel_30",
      "x": 4188,
      "y": 1920,
      "district": "film_street"
    },
    {
      "id": "reel_31",
      "x": 2052,
      "y": 2577,
      "district": "harbour_row"
    },
    {
      "id": "reel_32",
      "x": 1452,
      "y": 2944,
      "district": "harbour_row"
    },
    {
      "id": "reel_33",
      "x": 2154,
      "y": 2100,
      "district": "harbour_row"
    },
    {
      "id": "reel_34",
      "x": 2698,
      "y": 2100,
      "district": "marina_hills"
    },
    {
      "id": "reel_35",
      "x": 1628,
      "y": 929,
      "district": "old_town"
    },
    {
      "id": "reel_36",
      "x": 3766,
      "y": 2992,
      "district": "marina_hills"
    },
    {
      "id": "reel_37",
      "x": 4846,
      "y": 968,
      "district": "film_street"
    },
    {
      "id": "reel_38",
      "x": 1628,
      "y": 3242,
      "district": "harbour_row"
    },
    {
      "id": "reel_39",
      "x": 309,
      "y": 1912,
      "district": "old_town"
    },
    {
      "id": "reel_40",
      "x": 3488,
      "y": 2040,
      "district": "marina_hills"
    },
    {
      "id": "reel_41",
      "x": 635,
      "y": 232,
      "district": "old_town"
    },
    {
      "id": "reel_42",
      "x": 4928,
      "y": 2880,
      "district": "marina_hills"
    },
    {
      "id": "reel_43",
      "x": 989,
      "y": 1352,
      "district": "old_town"
    },
    {
      "id": "reel_44",
      "x": 3454,
      "y": 408,
      "district": "film_street"
    },
    {
      "id": "reel_45",
      "x": 4928,
      "y": 1531,
      "district": "film_street"
    },
    {
      "id": "reel_46",
      "x": 4752,
      "y": 3112,
      "district": "marina_hills"
    },
    {
      "id": "reel_47",
      "x": 368,
      "y": 1413,
      "district": "old_town"
    },
    {
      "id": "reel_48",
      "x": 4928,
      "y": 473,
      "district": "film_street"
    },
    {
      "id": "reel_49",
      "x": 2612,
      "y": 2572,
      "district": "harbour_row"
    },
    {
      "id": "reel_50",
      "x": 3312,
      "y": 3001,
      "district": "marina_hills"
    }
  ],
  "laundryLines": [
    {
      "x1": 2392,
      "y1": 462,
      "x2": 2434,
      "y2": 472
    },
    {
      "x1": 2392,
      "y1": 524,
      "x2": 2434,
      "y2": 512
    },
    {
      "x1": 571,
      "y1": 1022,
      "x2": 613,
      "y2": 1032
    },
    {
      "x1": 571,
      "y1": 1084,
      "x2": 613,
      "y2": 1072
    },
    {
      "x1": 1811,
      "y1": 1022,
      "x2": 1853,
      "y2": 1032
    },
    {
      "x1": 1811,
      "y1": 1084,
      "x2": 1853,
      "y2": 1072
    },
    {
      "x1": 2392,
      "y1": 1022,
      "x2": 2434,
      "y2": 1032
    },
    {
      "x1": 2392,
      "y1": 1084,
      "x2": 2434,
      "y2": 1072
    },
    {
      "x1": 571,
      "y1": 1582,
      "x2": 613,
      "y2": 1592
    },
    {
      "x1": 571,
      "y1": 1644,
      "x2": 613,
      "y2": 1632
    },
    {
      "x1": 1201,
      "y1": 1582,
      "x2": 1243,
      "y2": 1592
    },
    {
      "x1": 1201,
      "y1": 1644,
      "x2": 1243,
      "y2": 1632
    },
    {
      "x1": 2392,
      "y1": 1582,
      "x2": 2434,
      "y2": 1592
    },
    {
      "x1": 2392,
      "y1": 1644,
      "x2": 2434,
      "y2": 1632
    },
    {
      "x1": 2392,
      "y1": 2154,
      "x2": 2434,
      "y2": 2164
    },
    {
      "x1": 2392,
      "y1": 2216,
      "x2": 2434,
      "y2": 2204
    }
  ],
  "streetLamps": [
    {
      "x": 206,
      "y": 248,
      "color": "#ff9e3d"
    },
    {
      "x": 206,
      "y": 808,
      "color": "#ff9e3d"
    },
    {
      "x": 206,
      "y": 1368,
      "color": "#ff9e3d"
    },
    {
      "x": 206,
      "y": 1928,
      "color": "#ff9e3d"
    },
    {
      "x": 206,
      "y": 2508,
      "color": "#ff9e3d"
    },
    {
      "x": 206,
      "y": 3008,
      "color": "#ff9e3d"
    },
    {
      "x": 206,
      "y": 3288,
      "color": "#ff9e3d"
    },
    {
      "x": 846,
      "y": 248,
      "color": "#ff9e3d"
    },
    {
      "x": 846,
      "y": 808,
      "color": "#ff9e3d"
    },
    {
      "x": 846,
      "y": 1368,
      "color": "#ff9e3d"
    },
    {
      "x": 846,
      "y": 1928,
      "color": "#ff9e3d"
    },
    {
      "x": 846,
      "y": 2508,
      "color": "#ff9e3d"
    },
    {
      "x": 846,
      "y": 3008,
      "color": "#ff9e3d"
    },
    {
      "x": 846,
      "y": 3288,
      "color": "#ff9e3d"
    },
    {
      "x": 1466,
      "y": 248,
      "color": "#ff9e3d"
    },
    {
      "x": 1466,
      "y": 808,
      "color": "#ff9e3d"
    },
    {
      "x": 1466,
      "y": 1368,
      "color": "#ff9e3d"
    },
    {
      "x": 1466,
      "y": 1928,
      "color": "#ff9e3d"
    },
    {
      "x": 1466,
      "y": 2508,
      "color": "#ff9e3d"
    },
    {
      "x": 1466,
      "y": 3008,
      "color": "#ff9e3d"
    },
    {
      "x": 1466,
      "y": 3288,
      "color": "#ff9e3d"
    },
    {
      "x": 2066,
      "y": 248,
      "color": "#ff9e3d"
    },
    {
      "x": 2066,
      "y": 808,
      "color": "#ff9e3d"
    },
    {
      "x": 2066,
      "y": 1368,
      "color": "#ff9e3d"
    },
    {
      "x": 2066,
      "y": 1928,
      "color": "#ff9e3d"
    },
    {
      "x": 2066,
      "y": 2508,
      "color": "#ff9e3d"
    },
    {
      "x": 2066,
      "y": 3008,
      "color": "#ff9e3d"
    },
    {
      "x": 2066,
      "y": 3288,
      "color": "#ff9e3d"
    },
    {
      "x": 2626,
      "y": 248,
      "color": "#ff2e88"
    },
    {
      "x": 2626,
      "y": 808,
      "color": "#ff2e88"
    },
    {
      "x": 2626,
      "y": 1368,
      "color": "#ff2e88"
    },
    {
      "x": 2626,
      "y": 1928,
      "color": "#ff9e3d"
    },
    {
      "x": 2626,
      "y": 2508,
      "color": "#ff9e3d"
    },
    {
      "x": 2626,
      "y": 3008,
      "color": "#ff9e3d"
    },
    {
      "x": 2626,
      "y": 3288,
      "color": "#ff9e3d"
    },
    {
      "x": 3326,
      "y": 248,
      "color": "#ff2e88"
    },
    {
      "x": 3326,
      "y": 808,
      "color": "#ff2e88"
    },
    {
      "x": 3326,
      "y": 1368,
      "color": "#ff2e88"
    },
    {
      "x": 3326,
      "y": 1928,
      "color": "#ff9e3d"
    },
    {
      "x": 3326,
      "y": 2508,
      "color": "#ff9e3d"
    },
    {
      "x": 3326,
      "y": 3008,
      "color": "#ff9e3d"
    },
    {
      "x": 3326,
      "y": 3288,
      "color": "#ff9e3d"
    },
    {
      "x": 4026,
      "y": 248,
      "color": "#ff2e88"
    },
    {
      "x": 4026,
      "y": 808,
      "color": "#ff2e88"
    },
    {
      "x": 4026,
      "y": 1368,
      "color": "#ff2e88"
    },
    {
      "x": 4026,
      "y": 1928,
      "color": "#ff9e3d"
    },
    {
      "x": 4026,
      "y": 2508,
      "color": "#ff9e3d"
    },
    {
      "x": 4026,
      "y": 3008,
      "color": "#ff9e3d"
    },
    {
      "x": 4026,
      "y": 3288,
      "color": "#ff9e3d"
    },
    {
      "x": 4766,
      "y": 248,
      "color": "#ff2e88"
    },
    {
      "x": 4766,
      "y": 808,
      "color": "#ff2e88"
    },
    {
      "x": 4766,
      "y": 1368,
      "color": "#ff2e88"
    },
    {
      "x": 4766,
      "y": 1928,
      "color": "#ff9e3d"
    },
    {
      "x": 4766,
      "y": 2508,
      "color": "#ff9e3d"
    },
    {
      "x": 4766,
      "y": 3008,
      "color": "#ff9e3d"
    },
    {
      "x": 4766,
      "y": 3288,
      "color": "#ff9e3d"
    },
    {
      "x": 360,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 660,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 960,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 1260,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 1560,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 1860,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 2160,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 2460,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 2760,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 3060,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 3360,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 3660,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 3960,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 4260,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 4560,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 4860,
      "y": 3404,
      "color": "#ff9e3d"
    },
    {
      "x": 512,
      "y": 3440,
      "color": "#ffd166"
    },
    {
      "x": 624,
      "y": 3440,
      "color": "#ffd166"
    },
    {
      "x": 512,
      "y": 3530,
      "color": "#ffd166"
    },
    {
      "x": 624,
      "y": 3530,
      "color": "#ffd166"
    },
    {
      "x": 512,
      "y": 3620,
      "color": "#ffd166"
    },
    {
      "x": 624,
      "y": 3620,
      "color": "#ffd166"
    },
    {
      "x": 512,
      "y": 3710,
      "color": "#ffd166"
    },
    {
      "x": 624,
      "y": 3710,
      "color": "#ffd166"
    },
    {
      "x": 512,
      "y": 3800,
      "color": "#ffd166"
    },
    {
      "x": 624,
      "y": 3800,
      "color": "#ffd166"
    }
  ],
  "palmTrees": [
    {
      "x": 2160,
      "y": 3408,
      "r": 22
    },
    {
      "x": 2360,
      "y": 3408,
      "r": 22
    },
    {
      "x": 2560,
      "y": 3408,
      "r": 22
    },
    {
      "x": 2760,
      "y": 3408,
      "r": 22
    },
    {
      "x": 2960,
      "y": 3408,
      "r": 22
    },
    {
      "x": 3160,
      "y": 3408,
      "r": 22
    },
    {
      "x": 3360,
      "y": 3408,
      "r": 22
    },
    {
      "x": 3560,
      "y": 3408,
      "r": 22
    },
    {
      "x": 3760,
      "y": 3408,
      "r": 22
    },
    {
      "x": 3960,
      "y": 3408,
      "r": 22
    },
    {
      "x": 4160,
      "y": 3408,
      "r": 22
    },
    {
      "x": 4360,
      "y": 3408,
      "r": 22
    },
    {
      "x": 4560,
      "y": 3408,
      "r": 22
    },
    {
      "x": 4760,
      "y": 3408,
      "r": 22
    },
    {
      "x": 3510,
      "y": 2460,
      "r": 21
    },
    {
      "x": 3980,
      "y": 2460,
      "r": 21
    },
    {
      "x": 3510,
      "y": 2120,
      "r": 21
    },
    {
      "x": 3980,
      "y": 2120,
      "r": 21
    },
    {
      "x": 4210,
      "y": 2460,
      "r": 21
    },
    {
      "x": 4720,
      "y": 2460,
      "r": 21
    },
    {
      "x": 4210,
      "y": 2960,
      "r": 21
    },
    {
      "x": 4720,
      "y": 2960,
      "r": 21
    }
  ],
  "vehicleSpawns": [
    {
      "kind": "rusty_sedan",
      "x": 620,
      "y": 2480,
      "angle": 0
    },
    {
      "kind": "auto_rickshaw",
      "x": 1120,
      "y": 2560,
      "angle": 0
    },
    {
      "kind": "taxi",
      "x": 1540,
      "y": 2006,
      "angle": 1.5707963267948966
    },
    {
      "kind": "scooter",
      "x": 1220,
      "y": 1420,
      "angle": 0
    },
    {
      "kind": "sports_coupe",
      "x": 3750,
      "y": 1420,
      "angle": 3.141592653589793
    },
    {
      "kind": "police_cruiser",
      "x": 3050,
      "y": 2550,
      "angle": 0
    },
    {
      "kind": "auto_rickshaw",
      "x": 3050,
      "y": 880,
      "angle": 0
    },
    {
      "kind": "taxi",
      "x": 4100,
      "y": 3348,
      "angle": 3.141592653589793
    },
    {
      "kind": "armoured_van",
      "x": 3250,
      "y": 2550,
      "angle": 0
    },
    {
      "kind": "sports_coupe",
      "x": 4460,
      "y": 2560,
      "angle": 0
    },
    {
      "kind": "scooter",
      "x": 2140,
      "y": 880,
      "angle": 1.5707963267948966
    },
    {
      "kind": "rusty_sedan",
      "x": 1840,
      "y": 2980,
      "angle": 0
    },
    {
      "kind": "speedboat",
      "x": 1340,
      "y": 3478,
      "angle": 0
    }
  ]
}
```

### `src/game/engine.ts` (1878 lines)

```ts
import { LoadedAtlas } from './assets';
import { MarinaAudio } from './audio';
import { MAIN_MISSIONS, SIDE_MISSIONS } from './missions';
import { Canvas2DRenderer } from './render/canvas2dRenderer';
import { Renderer } from './render/renderer';
import { SeededRng } from './rng';
import { computeCompletionStats } from './save';
import {
  BulletEntity,
  CameraState,
  DownedBody,
  EngineMode,
  FireZone,
  MuzzleFlashLight,
  NpcEntity,
  ParticleEntity,
  PlayerState,
  PuddleRipple,
  RainDrop,
  RenderWorldState,
  SkidMark,
  SpikeStripEntity,
  ThrownProjectile,
  TimeOfDay,
  VehicleEntity,
  WorldCollision,
} from './simTypes';
import { AiSystem } from './systems/ai';
import { CombatHooks, CombatSystem } from './systems/combat';
import { CutsceneDirector } from './systems/cutsceneDirector';
import { EnvironmentState, EnvironmentSystem } from './systems/environment';
import { InputManager } from './systems/input';
import { MissionRunner, MissionStepHooks } from './systems/missionRunner';
import { NavGrid } from './systems/navGrid';
import { SpawnerSystem } from './systems/spawner';
import { TrafficGraph } from './systems/trafficGraph';
import { VehiclePhysicsSystem } from './systems/vehiclePhysics';
import { WantedSystem } from './systems/wantedSystem';
import { getDistrictLabel, I18nKey, t } from './i18n';
import {
  ControlAction,
  DialogueLine,
  GameSettings,
  HudSnapshot,
  KaiOutfitId,
  MissionData,
  MusicIntensity,
  SaveState,
  ShopEntrance,
  VehicleKind,
  WeaponId,
} from './types';
import {
  BAY_EAST_X,
  BUILDING_GRID,
  DISTRICT_LABELS,
  FILM_REELS,
  getDistrictAt,
  LANDMARKS,
  LIGHTHOUSE_PIER,
  RADIO_STATIONS,
  ROADS,
  SEA_START_Y,
  SHOPS,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WEAPONS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './worldData';

export const FIXED_DT = 1 / 60;
const MAX_FRAME_DT = 0.05;
const MAX_SUBSTEPS = 5;

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMissionPassed: (mission: MissionData, cashEarned: number, goldEarned?: boolean) => void;
  onPlayerDown: (
    reason: 'WASTED' | 'BUSTED' | 'MISSION_FAILED',
    failDetail?: string,
    hasCheckpoint?: boolean
  ) => void;
  onSaveChanged: (save: SaveState) => void;
  onAutosave?: (save: SaveState) => void;
  onTogglePause: () => void;
  onToggleMap: () => void;
  onOpenShop?: (shop: ShopEntrance) => void;
  onStartOutroCutscene: (mission: MissionData, goldEarned?: boolean) => void;
}

/**
 * Thin fixed-timestep coordinator wiring Input, Spawner, VehiclePhysics, Combat,
 * AI, WantedSystem, MissionRunner, SpatialHashGrid collision, SeededRng, and Renderer.
 */
export class MarinaEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly audio: MarinaAudio;
  private readonly callbacks: EngineCallbacks;
  private readonly rng: SeededRng;
  private readonly renderer: Renderer;
  private readonly collision: WorldCollision;

  private readonly input: InputManager;
  private readonly navGrid: NavGrid;
  private readonly trafficGraph: TrafficGraph;
  private readonly spawner: SpawnerSystem;
  private readonly vehiclePhysics: VehiclePhysicsSystem;
  private readonly combat: CombatSystem;
  private readonly ai: AiSystem;
  private readonly wanted: WantedSystem;
  private readonly missionRunner: MissionRunner;
  private readonly environment: EnvironmentSystem;
  private readonly cutsceneDirector: CutsceneDirector;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private accumulator = 0;
  private hudEmitAccum = 0;
  private puddleSpawnAccum = 0;
  private ambientHornCooldown = 0;

  private mode: EngineMode = 'TITLE_DEMO';
  private settings: GameSettings;
  private save: SaveState;
  private envState: EnvironmentState;

  private readonly player: PlayerState = {
    x: LANDMARKS.prison_gate?.x ?? 520,
    y: LANDMARKS.prison_gate?.y ?? 2680,
    prevX: LANDMARKS.prison_gate?.x ?? 520,
    prevY: LANDMARKS.prison_gate?.y ?? 2680,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    armour: 50,
    maxArmour: 100,
    weapon: 'fists',
    attackCooldown: 0,
    meleeSwingTimer: 0,
    shootAnimTimer: 0,
    hitFlash: 0,
    vehicleId: null,
    walkCycle: 0,
    dodgeTimer: 0,
    dodgeCooldown: 0,
    dodgeDirX: 1,
    dodgeDirY: 0,
  };

  private readonly cam: CameraState = {
    x: LANDMARKS.regal_cinema?.x ?? 3500,
    y: LANDMARKS.regal_cinema?.y ?? 1000,
    prevX: LANDMARKS.regal_cinema?.x ?? 3500,
    prevY: LANDMARKS.regal_cinema?.y ?? 1000,
    shake: 0,
    demoTime: 0,
  };

  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private worldTime = 0;
  private timeOfDay: TimeOfDay = 'night';

  private radioIndex = 0;
  private radioPopupTimer = 0;
  private toastText: string | null = null;
  private toastTimer = 0;
  private subtitleSpeaker: string | null = null;
  private subtitleText: string | null = null;
  private subtitleTimer = 0;
  private autosaveAccum = 0;
  private autosavePulse = 0;
  private customWaypoint: { x: number; y: number } | null = null;

  private readonly vehicles: VehicleEntity[] = [];
  private readonly npcs: NpcEntity[] = [];
  private readonly spikeStrips: SpikeStripEntity[] = [];
  private readonly downedBodies: DownedBody[] = [];
  private readonly muzzleFlashes: MuzzleFlashLight[] = [];
  private readonly puddleRipples: PuddleRipple[] = [];
  private readonly bullets: BulletEntity[] = [];
  private readonly thrownProjectiles: ThrownProjectile[] = [];
  private readonly fireZones: FireZone[] = [];
  private readonly particles: ParticleEntity[] = [];
  private readonly skids: SkidMark[] = [];
  private raindrops: RainDrop[] = [];

  private readonly boundResize: () => void;

  constructor(
    canvas: HTMLCanvasElement,
    audio: MarinaAudio,
    initialSave: SaveState,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks,
    renderer?: Renderer,
    atlas?: LoadedAtlas,
    seed = 19870815
  ) {
    this.canvas = canvas;
    this.audio = audio;
    this.callbacks = callbacks;
    this.save = { ...initialSave };
    this.settings = { ...initialSettings };

    this.rng = new SeededRng(seed);
    this.renderer = renderer ?? new Canvas2DRenderer(canvas, atlas);
    this.collision = this.createWorldCollision();

    this.navGrid = new NavGrid({
      worldWidth: WORLD_WIDTH,
      worldHeight: WORLD_HEIGHT,
      seaStartY: SEA_START_Y,
      bayEastX: BAY_EAST_X,
      roads: ROADS,
      buildingGrid: BUILDING_GRID,
      lighthousePier: LIGHTHOUSE_PIER,
    });
    this.trafficGraph = new TrafficGraph(ROADS);

    this.spawner = new SpawnerSystem(this.rng, this.collision, this.trafficGraph, this.navGrid);
    this.vehiclePhysics = new VehiclePhysicsSystem(this.rng, this.collision, this.trafficGraph);
    this.combat = new CombatSystem(this.rng, this.collision);
    this.ai = new AiSystem(this.rng, this.collision, this.navGrid);
    this.wanted = new WantedSystem(this.rng);
    this.missionRunner = new MissionRunner(this.rng, LANDMARKS);
    this.cutsceneDirector = new CutsceneDirector(LANDMARKS);
    this.environment = new EnvironmentSystem(this.rng);
    this.environment.syncFromSettings(this.settings);
    this.envState = this.environment.getState();

    this.input = new InputManager(
      canvas,
      {
        getMode: () => this.mode,
        onUnlockAudio: () => {
          this.audio.unlock();
          void this.audio.loadAudioManifest();
        },
        onTogglePause: () => this.callbacks.onTogglePause(),
        onToggleMap: () => this.callbacks.onToggleMap(),
        onCycleRadio: () => this.cycleRadio(),
        onHorn: () => {
          if (this.player.vehicleId !== null) {
            this.audio.playHorn();
            this.spawnBurst(this.player.x, this.player.y, '#ffd166', 5, 70);
          }
        },
        onInteractOrVehicle: () => this.handleInteractOrVehicle(),
        onCycleWeapon: (dir) => {
          const list = this.save.unlockedWeapons;
          if (list.length <= 1) return;
          const idx = list.indexOf(this.player.weapon);
          const next = list[(idx + dir + list.length) % list.length];
          if (next) this.selectWeapon(next);
        },
        onSelectWeapon: (w) => this.selectWeapon(w),
        onDodgeRoll: () => this.triggerDodgeRoll(),
      },
      this.settings.keyBindings
    );

    this.initRaindrops();
    this.spawner.seedInitialVehicles(this.vehicles);

    this.boundResize = this.handleResize.bind(this);
    window.addEventListener('resize', this.boundResize);
    this.handleResize();

    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.boundResize);
    this.input.dispose();
    this.renderer.dispose();
  }

  public setMode(mode: EngineMode): void {
    this.mode = mode;
    if (mode !== 'PLAYING') {
      this.input.clearHeld();
    }
    if (mode !== 'CUTSCENE' && this.cutsceneDirector.active) {
      this.cutsceneDirector.endScene(this.npcs);
    }
    this.emitHud();
  }

  public startCutscene(defaultMarkerId: string, firstLine: DialogueLine | undefined): void {
    this.mode = 'CUTSCENE';
    this.input.clearHeld();
    this.audio.setMusicIntensity('calm');
    this.cutsceneDirector.startScene(defaultMarkerId, firstLine, this.cam, this.npcs);
    this.emitHud();
  }

  public advanceCutsceneBeat(line: DialogueLine): void {
    this.cutsceneDirector.applyBeat(line, this.cam, this.npcs, false);
  }

  public endCutscene(): void {
    this.cutsceneDirector.endScene(this.npcs);
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = { ...settings };
    this.input.setKeyBindings(settings.keyBindings);
    this.audio.setMuted(settings.muted);
    this.audio.setRadioEnabled(settings.radioEnabled);
    this.audio.setVolumes({
      master: settings.masterVolume,
      music: settings.musicVolume,
      sfx: settings.sfxVolume,
      radio: settings.radioVolume,
    });
    if (settings.screenShake === false) {
      this.cam.shake = 0;
    }
    this.environment.syncFromSettings(settings);
    this.envState = this.environment.getState();
    this.audio.setWeatherAudio(this.envState.rainAudioGain, this.envState.rainAudioFreq);
    this.emitHud();
  }

  public setVirtualStick(x: number, y: number): void {
    this.input.setVirtualStick(x, y);
  }

  public setVirtualAction(action: ControlAction, pressed: boolean): void {
    this.input.setVirtualAction(action, pressed);
  }

  public triggerVirtualAction(action: ControlAction): void {
    this.input.triggerVirtualPulse(action);
  }

  public triggerAutosavePulse(): void {
    this.autosavePulse = 2.6;
    this.emitHud();
  }

  public updateSave(save: SaveState): void {
    this.save = { ...save };
    if (!this.save.unlockedWeapons.includes(this.player.weapon)) {
      this.player.weapon = this.save.unlockedWeapons[0] || 'fists';
    }
    this.emitHud();
  }

  public setCustomWaypoint(pt: { x: number; y: number } | null): void {
    this.customWaypoint = pt;
    this.emitHud();
  }

  public cycleRadio(): void {
    this.audio.unlock();
    void this.audio.loadAudioManifest();
    this.radioIndex = (this.radioIndex + 1) % RADIO_STATIONS.length;
    const station = RADIO_STATIONS[this.radioIndex];
    this.audio.setStation(station.id);
    this.radioPopupTimer = 4.0;
    const subKey = `radio.sub.${station.id}` as I18nKey;
    this.showSubtitle(station.name, t(this.settings.locale, subKey), 5.2);
    this.emitHud();
  }

  private showSubtitle(speaker: string, text: string, duration = 4.4): void {
    this.subtitleSpeaker = speaker;
    this.subtitleText = text;
    this.subtitleTimer = duration;
  }

  public selectWeapon(w: WeaponId): void {
    if (this.save.unlockedWeapons.includes(w)) {
      this.player.weapon = w;
      this.emitHud();
    }
  }

  public respawnAtGarage(): void {
    const garage = LANDMARKS.gears_garage;
    this.teleportPlayer(garage.x, garage.y);
    this.snapCamera(garage.x, garage.y);
    this.player.hp = this.player.maxHp;
    this.player.armour = 50;
    this.player.vehicleId = null;
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.bullets.length = 0;
    this.thrownProjectiles.length = 0;
    this.fireZones.length = 0;
    this.downedBodies.length = 0;
    this.clearNonCivilians();
    this.missionRunner.clear();
    this.timeOfDay = 'night';
    this.environment.setMissionTimeLock(null);
    this.envState = this.environment.getState();
    this.spawner.ensureNearbyVehicle(this.vehicles, garage.x - 55, garage.y + 45, 'rusty_sedan');
    this.showToast("Back at Gears' Garage · Free Roam");
    this.emitHud();
  }

  public respawnAtHospital(): void {
    const hospital = LANDMARKS.marina_hospital ?? LANDMARKS.gears_garage;
    const spot = this.collision.findSafeSpotNear(hospital.x, hospital.y + 40);
    this.teleportPlayer(spot.x, spot.y);
    this.snapCamera(spot.x, spot.y);
    this.player.hp = this.player.maxHp;
    this.player.armour = 25;
    this.player.vehicleId = null;
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.bullets.length = 0;
    this.thrownProjectiles.length = 0;
    this.fireZones.length = 0;
    this.downedBodies.length = 0;
    this.clearNonCivilians();
    this.missionRunner.clear();
    this.timeOfDay = 'night';
    this.environment.setMissionTimeLock(null);
    this.envState = this.environment.getState();
    const medicalFee = Math.min(this.save.cash, 100);
    this.save = { ...this.save, cash: this.save.cash - medicalFee };
    this.callbacks.onSaveChanged({ ...this.save });
    this.spawner.ensureNearbyVehicle(this.vehicles, spot.x + 65, spot.y + 20, 'taxi');
    this.showToast(`Discharged from Marina General Hospital (-₹${medicalFee})`);
    this.emitHud();
  }

  public respawnAtPoliceStation(): void {
    const depot = LANDMARKS.police_depot ?? LANDMARKS.gears_garage;
    const spot = this.collision.findSafeSpotNear(depot.x, depot.y + 40);
    this.teleportPlayer(spot.x, spot.y);
    this.snapCamera(spot.x, spot.y);
    this.player.hp = this.player.maxHp;
    this.player.armour = 25;
    this.player.vehicleId = null;
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.bullets.length = 0;
    this.thrownProjectiles.length = 0;
    this.fireZones.length = 0;
    this.downedBodies.length = 0;
    this.clearNonCivilians();
    this.missionRunner.clear();
    this.timeOfDay = 'night';
    this.environment.setMissionTimeLock(null);
    this.envState = this.environment.getState();
    const bailFee = Math.min(this.save.cash, 150);
    this.save = { ...this.save, cash: this.save.cash - bailFee };
    this.callbacks.onSaveChanged({ ...this.save });
    this.spawner.ensureNearbyVehicle(this.vehicles, spot.x - 65, spot.y + 20, 'rusty_sedan');
    this.showToast(`Released from Harbour Police Depot (-₹${bailFee} bail)`);
    this.emitHud();
  }

  public getShopViewState(): {
    cash: number;
    hp: number;
    maxHp: number;
    armour: number;
    maxArmour: number;
    wantedLevel: number;
    unlockedWeapons: WeaponId[];
    storedVehicles: VehicleKind[];
    ownedOutfits: KaiOutfitId[];
    equippedOutfit: KaiOutfitId;
    activeVehicle: {
      kind: VehicleKind;
      name: string;
      hpPct: number;
      tiresPopped: boolean;
      turboTuned: boolean;
    } | null;
  } {
    const veh = this.getActiveOrNearbyVehicle();
    return {
      cash: this.save.cash,
      hp: Math.round(this.player.hp),
      maxHp: this.player.maxHp,
      armour: Math.round(this.player.armour),
      maxArmour: this.player.maxArmour,
      wantedLevel: this.wanted.level,
      unlockedWeapons: [...this.save.unlockedWeapons],
      storedVehicles: [...(this.save.storedVehicles ?? ['rusty_sedan'])],
      ownedOutfits: [...(this.save.ownedOutfits ?? ['kai'])],
      equippedOutfit: this.save.equippedOutfit ?? 'kai',
      activeVehicle: veh
        ? {
            kind: veh.kind,
            name: VEHICLE_SPECS[veh.kind].name,
            hpPct: Math.round((veh.hp / veh.maxHp) * 100),
            tiresPopped: Boolean(veh.tiresPopped),
            turboTuned: Boolean(veh.turboTuned),
          }
        : null,
    };
  }

  public safehouseSaveAndRest(): void {
    this.player.hp = this.player.maxHp;
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.audio.playPickup();
    this.callbacks.onSaveChanged({ ...this.save });
    this.showToast("Game Saved & Rested at Gears' Garage");
    this.emitHud();
  }

  public safehouseStoreCurrentVehicle(): void {
    const veh = this.getActiveOrNearbyVehicle();
    if (!veh) return;
    const current = [...(this.save.storedVehicles ?? ['rusty_sedan'])];
    if (current.length >= 4) {
      current.shift();
    }
    current.push(veh.kind);
    this.save = { ...this.save, storedVehicles: current };
    this.audio.playPickup();
    this.callbacks.onSaveChanged({ ...this.save });
    this.showToast(`Stored ${VEHICLE_SPECS[veh.kind].name} in Gears' Garage`);
    this.emitHud();
  }

  public safehouseRetrieveVehicle(kind: VehicleKind): void {
    const garage = LANDMARKS.gears_garage;
    const spawnPt = this.collision.findSafeSpotNear(garage.x + 76, garage.y + 30);
    const v = this.spawner.spawnVehicle(this.vehicles, kind, spawnPt.x, spawnPt.y, 0, false, false);
    this.audio.playPickup();
    this.spawnBurst(v.x, v.y, '#00e5ff', 10, 90);
    this.showToast(`${VEHICLE_SPECS[kind].name} rolled out to driveway`);
    this.emitHud();
  }

  public buyWeaponShopItem(
    item: 'pipe' | 'pistol' | 'smg' | 'shotgun' | 'molotov' | 'grenade' | 'armour' | 'medkit'
  ): void {
    const costs: Record<typeof item, number> = {
      pipe: 150,
      pistol: 450,
      smg: 1100,
      shotgun: 850,
      molotov: 350,
      grenade: 500,
      armour: 250,
      medkit: 120,
    };
    const cost = costs[item];
    if (this.save.cash < cost) return;

    if (item === 'armour') {
      if (this.player.armour >= this.player.maxArmour) return;
      this.player.armour = this.player.maxArmour;
      this.save = { ...this.save, cash: this.save.cash - cost };
      this.showToast('Kevlar Vest Equipped · Armour 100%');
    } else if (item === 'medkit') {
      if (this.player.hp >= this.player.maxHp) return;
      this.player.hp = this.player.maxHp;
      this.save = { ...this.save, cash: this.save.cash - cost };
      this.showToast('Monsoon Medkit Applied · Health 100%');
    } else {
      if (this.save.unlockedWeapons.includes(item)) return;
      this.save = {
        ...this.save,
        cash: this.save.cash - cost,
        unlockedWeapons: [...this.save.unlockedWeapons, item],
      };
      this.player.weapon = item;
      this.showToast(`Purchased ${WEAPONS[item].name}`);
    }

    this.audio.playPickup();
    this.callbacks.onSaveChanged({ ...this.save });
    this.emitHud();
  }

  public performGarageService(service: 'repair' | 'respray' | 'turbo'): void {
    const veh = this.getActiveOrNearbyVehicle();
    if (!veh) return;
    const costs: Record<typeof service, number> = { repair: 120, respray: 300, turbo: 650 };
    const cost = costs[service];
    if (this.save.cash < cost) return;
    if (service === 'turbo' && veh.turboTuned) return;

    this.save = { ...this.save, cash: this.save.cash - cost };
    veh.hp = veh.maxHp;
    veh.tiresPopped = false;

    if (service === 'respray') {
      this.wanted.reset();
      this.spikeStrips.length = 0;
      this.showToast('Midnight Respray Complete · Wanted Heat Cleared!');
    } else if (service === 'turbo') {
      veh.turboTuned = true;
      this.showToast(`Stage-2 Turbo Installed on ${VEHICLE_SPECS[veh.kind].name}!`);
    } else {
      this.showToast(`${VEHICLE_SPECS[veh.kind].name} Repaired & Fresh Tires Fitted`);
    }

    this.audio.playPickup();
    this.spawnBurst(veh.x, veh.y, '#ff9e3d', 12, 110);
    this.callbacks.onSaveChanged({ ...this.save });
    this.emitHud();
  }

  public selectOrBuyOutfit(outfitId: KaiOutfitId, cost: number): void {
    const owned = [...(this.save.ownedOutfits ?? ['kai'])];
    let nextCash = this.save.cash;
    if (!owned.includes(outfitId)) {
      if (nextCash < cost) return;
      nextCash -= cost;
      owned.push(outfitId);
    }
    this.save = {
      ...this.save,
      cash: nextCash,
      ownedOutfits: owned,
      equippedOutfit: outfitId,
    };
    this.audio.playPickup();
    this.callbacks.onSaveChanged({ ...this.save });
    this.showToast('New Street Look Equipped!');
    this.emitHud();
  }

  private getActiveOrNearbyVehicle(): VehicleEntity | null {
    if (this.player.vehicleId !== null) {
      return this.vehicles.find((v) => v.id === this.player.vehicleId) ?? null;
    }
    let best: VehicleEntity | null = null;
    let bestD = 185;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.player.x, v.y - this.player.y);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private findNearbyShop(): ShopEntrance | null {
    const inVeh = this.player.vehicleId !== null;
    for (const shop of SHOPS) {
      if (inVeh && shop.kind !== 'garage' && shop.kind !== 'safehouse') continue;
      if (Math.hypot(this.player.x - shop.x, this.player.y - shop.y) <= shop.radius) {
        return shop;
      }
    }
    return null;
  }

  public startMission(mission: MissionData): void {
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.bullets.length = 0;
    this.thrownProjectiles.length = 0;
    this.fireZones.length = 0;
    this.downedBodies.length = 0;
    this.timeOfDay = mission.timeOfDay ?? 'night';
    this.environment.setMissionTimeLock(mission.timeOfDay ?? null);
    this.envState = this.environment.getState();
    this.player.hp = this.player.maxHp;
    this.player.armour = Math.max(this.player.armour, 65);
    this.player.vehicleId = null;
    this.player.dodgeTimer = 0;
    this.player.dodgeCooldown = 0;
    this.clearNonCivilians();

    const startLm = LANDMARKS[mission.startMarker] ?? LANDMARKS.gears_garage;
    const safeStart = this.collision.findSafeSpotNear(startLm.x, startLm.y);
    this.teleportPlayer(safeStart.x, safeStart.y);
    this.snapCamera(safeStart.x, safeStart.y);

    if (mission.id !== 'm01_gate_open') {
      const defaultRide: VehicleKind =
        mission.act >= 4 ? 'armoured_van' : mission.act >= 2 ? 'sports_coupe' : 'rusty_sedan';
      this.spawner.ensureNearbyVehicle(
        this.vehicles,
        safeStart.x + 72,
        safeStart.y + 24,
        defaultRide
      );
    }

    if (mission.id === 'm02_static_on_the_line' && !this.save.unlockedWeapons.includes('pipe')) {
      this.grantWeapon('pipe');
    }
    if (mission.number >= 3 && !this.save.unlockedWeapons.includes('pistol')) {
      this.grantWeapon('pistol');
    }
    if (mission.number >= 8 && !this.save.unlockedWeapons.includes('smg')) {
      this.grantWeapon('smg');
    }
    if (mission.number >= 11 && !this.save.unlockedWeapons.includes('molotov')) {
      this.grantWeapon('molotov');
    }
    if (mission.number >= 12 && !this.save.unlockedWeapons.includes('shotgun')) {
      this.grantWeapon('shotgun');
    }
    if (mission.number >= 19 && !this.save.unlockedWeapons.includes('grenade')) {
      this.grantWeapon('grenade');
    }

    this.missionRunner.start(mission, this.player, this.getMissionHooks());
    this.emitHud();
  }

  public retryMissionFromCheckpoint(): boolean {
    if (!this.missionRunner.hasCheckpointRetry()) return false;
    this.wanted.reset();
    this.spikeStrips.length = 0;
    this.bullets.length = 0;
    this.thrownProjectiles.length = 0;
    this.fireZones.length = 0;
    this.downedBodies.length = 0;
    this.player.hp = this.player.maxHp;
    this.player.armour = Math.max(this.player.armour, 65);
    this.player.vehicleId = null;
    this.player.dodgeTimer = 0;
    this.player.dodgeCooldown = 0;
    this.clearNonCivilians();

    const result = this.missionRunner.retryFromCheckpoint(this.player, this.getMissionHooks());
    if (!result) return false;

    const cpLm = LANDMARKS[result.checkpointMarker] ?? LANDMARKS[result.mission.startMarker] ?? LANDMARKS.gears_garage;
    const safePt = this.collision.findSafeSpotNear(cpLm.x, cpLm.y);
    this.teleportPlayer(safePt.x, safePt.y);
    this.snapCamera(safePt.x, safePt.y);
    const defaultRide: VehicleKind =
      result.mission.act >= 4
        ? 'armoured_van'
        : result.mission.act >= 2
          ? 'sports_coupe'
          : 'rusty_sedan';
    this.spawner.ensureNearbyVehicle(this.vehicles, safePt.x + 70, safePt.y + 24, defaultRide);
    this.timeOfDay = result.mission.timeOfDay ?? 'night';
    this.environment.setMissionTimeLock(result.mission.timeOfDay ?? null);
    this.envState = this.environment.getState();
    this.mode = 'PLAYING';
    this.showToast(`Resumed ${result.mission.title} from Checkpoint`);
    this.emitHud();
    return true;
  }

  public startFreeRoam(): void {
    this.missionRunner.clear();
    this.timeOfDay = 'night';
    this.environment.setMissionTimeLock(null);
    this.envState = this.environment.getState();
    const garage = LANDMARKS.gears_garage;
    const spot = this.collision.findSafeSpotNear(garage.x, garage.y);
    this.teleportPlayer(spot.x, spot.y);
    this.snapCamera(spot.x, spot.y);
    this.player.hp = this.player.maxHp;
    this.player.armour = Math.max(this.player.armour, 60);
    this.player.vehicleId = null;
    this.spawner.ensureNearbyVehicle(this.vehicles, spot.x - 65, spot.y + 28, 'sports_coupe');
    this.showToast('Free Roam in Marina · Open Mission Log (Esc) anytime');
    this.emitHud();
  }

  // =========================================================
  // FIXED-TIMESTEP LOOP + INTERPOLATED RENDER
  // =========================================================
  private loop = (timestamp: number): void => {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const frameDt = Math.min(Math.max(rawDt, 0), MAX_FRAME_DT);

    // Poll Gamepad API every frame (including PAUSED for Start/Select resume)
    this.input.pollGamepad();

    if (this.mode === 'TITLE_DEMO' || this.mode === 'PLAYING' || this.mode === 'CUTSCENE') {
      this.accumulator += frameDt;
      let steps = 0;
      while (this.accumulator >= FIXED_DT && steps < MAX_SUBSTEPS) {
        this.capturePreviousTransforms();
        if (this.mode === 'TITLE_DEMO') {
          this.stepTitleDemo(FIXED_DT);
        } else if (this.mode === 'CUTSCENE') {
          this.stepCutscene(FIXED_DT);
        } else {
          this.stepPlaying(FIXED_DT);
        }
        this.accumulator -= FIXED_DT;
        steps++;
      }
      if (steps >= MAX_SUBSTEPS) {
        this.accumulator = 0;
      }

      const alpha = this.accumulator / FIXED_DT;
      this.renderer.render(this.buildRenderState(), alpha);
    } else {
      // PAUSED: render cleanly at exact current state (alpha = 1)
      this.renderer.render(this.buildRenderState(), 1);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private capturePreviousTransforms(): void {
    this.player.prevX = this.player.x;
    this.player.prevY = this.player.y;
    this.player.prevAngle = this.player.angle;
    this.cam.prevX = this.cam.x;
    this.cam.prevY = this.cam.y;

    for (const v of this.vehicles) {
      v.prevX = v.x;
      v.prevY = v.y;
      v.prevAngle = v.angle;
    }
    for (const n of this.npcs) {
      n.prevX = n.x;
      n.prevY = n.y;
      n.prevAngle = n.angle;
    }
    for (const b of this.bullets) {
      b.prevX = b.x;
      b.prevY = b.y;
    }
  }

  private stepTitleDemo(dt: number): void {
    this.worldTime += dt;
    this.cam.demoTime += dt;
    const t = this.cam.demoTime * 0.12;
    const stops = [
      LANDMARKS.regal_cinema ?? { x: 3500, y: 1000 },
      LANDMARKS.neon_lotus ?? { x: 4200, y: 1400 },
      LANDMARKS.commissioner_villa ?? { x: 4300, y: 2700 },
      LANDMARKS.lighthouse ?? { x: 568, y: 3650 },
      LANDMARKS.zafar_fort ?? { x: 1180, y: 820 },
    ];
    const seg = Math.floor(t) % stops.length;
    const next = (seg + 1) % stops.length;
    const frac = t - Math.floor(t);
    const smooth = frac * frac * (3 - 2 * frac);
    this.cam.x = stops[seg].x + (stops[next].x - stops[seg].x) * smooth;
    this.cam.y = stops[seg].y + (stops[next].y - stops[seg].y) * smooth;

    this.spawner.updateAmbientTrafficAndPedestrians(dt, this.cam, this.vehicles, this.npcs);
    this.envState = this.environment.update(dt * 0.2, this.settings);
    this.updateRain(dt);
    this.updateEffects(dt);
  }

  private stepCutscene(dt: number): void {
    this.worldTime += dt;
    this.cutsceneDirector.update(dt, this.cam, this.npcs);
    if (this.settings.screenShake === false) {
      this.cam.shake = 0;
    }
    this.audio.setListenerPosition(this.cam.x, this.cam.y);
    this.audio.setDistrictAmbience(getDistrictAt(this.cam.x, this.cam.y));
    this.envState = this.environment.update(dt * 0.15, this.settings);
    this.audio.setWeatherAudio(this.envState.rainAudioGain, this.envState.rainAudioFreq);
    this.updateRain(dt);
    this.updateEffects(dt);
  }

  private computeMusicIntensity(): MusicIntensity {
    const obj = this.missionRunner.getCurrentObjective();
    const hasBoss = this.npcs.some((n) => n.role === 'boss');
    if (
      this.wanted.level >= 3 ||
      hasBoss ||
      obj?.type === 'RACE_CHECKPOINTS' ||
      obj?.type === 'TIMED_MULTI_DELIVERY' ||
      obj?.type === 'FOLLOW'
    ) {
      return 'chase';
    }
    const stealthAlert = this.npcs.some((n) => n.isStealthGuard && (n.alertLevel ?? 0) >= 20);
    const nearbyHostile = this.npcs.some(
      (n) =>
        (n.role === 'enemy' || (n.role === 'police' && this.wanted.level > 0)) &&
        Math.hypot(n.x - this.player.x, n.y - this.player.y) < 520
    );
    if (
      this.wanted.level >= 1 ||
      stealthAlert ||
      nearbyHostile ||
      obj?.type === 'DEFEND_WAVES' ||
      obj?.type === 'ESCORT'
    ) {
      return 'tension';
    }
    return 'calm';
  }

  private stepPlaying(rawDt: number): void {
    this.worldTime += rawDt;
    if (this.ambientHornCooldown > 0) {
      this.ambientHornCooldown = Math.max(0, this.ambientHornCooldown - rawDt);
    }

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= rawDt;
      this.updateRain(rawDt * 0.25);
      return;
    }

    let dt = rawDt;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer -= rawDt;
      dt = rawDt * 0.38;
    }

    if (this.radioPopupTimer > 0) this.radioPopupTimer = Math.max(0, this.radioPopupTimer - rawDt);
    if (this.toastTimer > 0) {
      this.toastTimer -= rawDt;
      if (this.toastTimer <= 0) this.toastText = null;
    }
    if (this.subtitleTimer > 0) {
      this.subtitleTimer -= rawDt;
      if (this.subtitleTimer <= 0) {
        this.subtitleText = null;
        this.subtitleSpeaker = null;
      }
    }

    this.envState = this.environment.update(rawDt, this.settings);
    this.audio.setListenerPosition(this.player.x, this.player.y);
    this.audio.setDistrictAmbience(getDistrictAt(this.player.x, this.player.y));
    this.audio.setMusicIntensity(this.computeMusicIntensity());
    this.audio.setWeatherAudio(this.envState.rainAudioGain, this.envState.rainAudioFreq);

    const combatHooks = this.getCombatHooks();

    this.updatePlayer(dt, combatHooks);
    this.vehiclePhysics.update(
      dt,
      this.player,
      this.cam,
      this.wanted.level,
      this.vehicles,
      this.npcs,
      {
        isKeyHeld: (k) => this.input.isHeld(k),
        getDriveInput: () => this.input.getDriveInput(),
        onCrashAudio: (i) => this.audio.playCrash(i, { x: this.player.x, y: this.player.y }),
        onHitstop: (d) => {
          this.hitstopTimer = Math.max(this.hitstopTimer, d);
        },
        onAddSkid: (x1, y1, x2, y2) => this.addSkid(x1, y1, x2, y2),
        onSpawnParticle: (x, y, vx, vy, sz, col, life, kind) =>
          this.spawnParticle(x, y, vx, vy, sz, col, life, kind),
        onSpawnBurst: (x, y, col, cnt, spd, kind) => this.spawnBurst(x, y, col, cnt, spd, kind),
        onDamageNpc: (npc, dmg, byPlayer) =>
          this.combat.damageNpc(npc, dmg, byPlayer, this.cam, this.npcs, combatHooks),
        onAddWantedHeat: (amt) => this.wanted.addHeat(amt, () => this.audio.playSirenChirp()),
        onTrafficHorn: (hx, hy) => {
          if (this.ambientHornCooldown <= 0) {
            this.ambientHornCooldown = 3.2;
            this.audio.playHorn({ x: hx, y: hy });
          }
        },
        onCrashAlert: (x, y) => {
          this.ai.alertPedestrians(this.npcs, x, y, 270, 'crash');
        },
        onSpikeStripHit: (veh) => {
          if (veh.driverIsPlayer) {
            this.showToast('SPIKE STRIP! Tires Punctured — Visit Marina Custom Garage');
            this.showSubtitle('POLICE DISPATCH', 'Target tires spiked! Move in for the arrest.', 4.0);
          }
        },
      },
      this.worldTime,
      this.spikeStrips
    );
    this.spawner.updateAmbientTrafficAndPedestrians(dt, this.cam, this.vehicles, this.npcs);
    this.ai.update(dt, this.worldTime, this.player, this.npcs, {
      onFireNpcBullet: (npc, friendly, offset, opts) =>
        this.combat.fireNpcBullet(npc, friendly, this.bullets, combatHooks, offset, opts),
      onMeleeDamagePlayer: (dmg) => this.combat.damagePlayer(this.player, this.cam, dmg, combatHooks),
      onPedestrianReportedCrime: (rx, ry) => {
        this.wanted.addHeat(14, () => this.audio.playSirenChirp({ x: rx, y: ry }));
        this.showToast('Witness Reported Crime to Marina Police!');
        this.showSubtitle('POLICE DISPATCH', 'All units, civilian caller reports armed disturbance.', 3.8);
      },
      onStealthSpotted: (guard) => {
        this.missionRunner.notifyStealthSpotted(guard, this.npcs, this.getMissionHooks());
      },
      onBossPhaseChange: (boss, newPhase) => {
        this.cam.shake = Math.max(this.cam.shake, 10);
        this.spawnBurst(boss.x, boss.y, '#ffd166', 20, 170, 'spark');
        this.audio.playExplosion({ x: boss.x, y: boss.y });
        this.showToast(`${boss.name ?? 'BOSS'} · PHASE ${newPhase}!`);
        const line =
          boss.archetype === 'boss_rathnavel'
            ? newPhase === 2
              ? 'Send the dock guards! Burn the pier if you have to!'
              : 'You think you can bury the Maharaja, Karthik?!'
            : 'Lock down the crates! Box Devaraj against the water!';
        this.showSubtitle(boss.name ?? 'BOSS', line, 4.5);
        if (newPhase === 2) {
          this.spawner.spawnMissionEnemies(this.npcs, boss.x, boss.y, 2, 'rathnavel_guards');
        }
      },
      onBossThrowMolotov: (boss, angle) => {
        this.combat.throwProjectile(
          'molotov',
          boss.x,
          boss.y,
          angle,
          false,
          this.thrownProjectiles,
          310
        );
      },
    });
    this.combat.updateBullets(dt, this.player, this.cam, this.npcs, this.bullets, combatHooks);
    this.combat.updateThrownAndFire(
      dt,
      this.player,
      this.cam,
      this.npcs,
      this.thrownProjectiles,
      this.fireZones,
      combatHooks
    );
    this.updateParticles(dt);
    this.updateEffects(rawDt);

    this.wanted.update(
      dt,
      this.player,
      this.vehicles,
      this.npcs,
      {
        lockedHeat: this.missionRunner.activeMission?.id === 'm25_last_broadcast',
        onSirenChirp: () => this.audio.playSirenChirp(),
        onHeatCleared: () => this.showToast('Heat Cleared · Police Lost Visual'),
        onPlayerBusted: () => {
          this.audio.playWastedSting();
          this.input.clearHeld();
          this.mode = 'PAUSED';
          if (this.missionRunner.activeMission) {
            this.missionRunner.failCurrentMission('Arrested by Marina Police.');
          }
          this.callbacks.onPlayerDown(
            'BUSTED',
            'Arrested by Marina Police.',
            this.missionRunner.hasCheckpointRetry()
          );
        },
        onSpawnPoliceCruiser: (x, y, angle) => {
          this.spawner.spawnVehicle(this.vehicles, 'police_cruiser', x, y, angle, false);
        },
        onSpawnPoliceOfficer: (x, y) => {
          this.spawner.spawnPoliceOfficer(this.npcs, x, y, this.player.x, this.player.y);
        },
        onDeployRoadblock: (px, py, pvx, pvy) => {
          const site = this.trafficGraph.findRoadblockSiteAhead(px, py, pvx, pvy, 560);
          if (site) {
            this.spawner.spawnRoadblock(
              this.vehicles,
              this.npcs,
              this.spikeStrips,
              site.x,
              site.y,
              site.roadAngle,
              site.crossAngle,
              px,
              py
            );
            this.showToast('POLICE ROADBLOCK & SPIKE STRIP AHEAD!');
          }
        },
      },
      this.spikeStrips
    );

    this.updateCollectiblesAndStunts();
    this.missionRunner.update(
      dt,
      this.player,
      this.wanted.level,
      this.npcs,
      this.save,
      this.getMissionHooks()
    );
    this.updateRain(rawDt);

    // Smooth camera follow + look-ahead
    const vp = this.renderer.getViewportSize();
    const lookAheadX = this.player.vehicleId !== null ? this.player.vx * 0.28 : 0;
    const lookAheadY = this.player.vehicleId !== null ? this.player.vy * 0.28 : 0;
    const targetCamX = Math.max(
      vp.width * 0.35,
      Math.min(WORLD_WIDTH - vp.width * 0.35, this.player.x + lookAheadX)
    );
    const targetCamY = Math.max(
      vp.height * 0.35,
      Math.min(WORLD_HEIGHT - vp.height * 0.35, this.player.y + lookAheadY)
    );
    this.cam.x += (targetCamX - this.cam.x) * Math.min(1, dt * 7.5);
    this.cam.y += (targetCamY - this.cam.y) * Math.min(1, dt * 7.5);
    this.cam.shake =
      this.settings.screenShake === false ? 0 : Math.max(0, this.cam.shake - rawDt * 28);

    if (this.autosavePulse > 0) {
      this.autosavePulse = Math.max(0, this.autosavePulse - rawDt);
    }
    this.autosaveAccum += rawDt;
    if (this.autosaveAccum >= 45) {
      this.autosaveAccum = 0;
      this.autosavePulse = 2.6;
      this.callbacks.onAutosave?.({ ...this.save });
    }

    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private triggerDodgeRoll(): void {
    if (this.player.vehicleId !== null) return;
    if ((this.player.dodgeCooldown ?? 0) > 0) return;

    const move = this.input.getMoveVector();
    let dx = move.x;
    let dy = move.y;

    const mag = Math.hypot(dx, dy);
    if (mag > 0.1) {
      dx /= mag;
      dy /= mag;
    } else {
      dx = Math.cos(this.player.angle);
      dy = Math.sin(this.player.angle);
    }

    this.player.dodgeDirX = dx;
    this.player.dodgeDirY = dy;
    this.player.dodgeTimer = 0.28;
    this.player.dodgeCooldown = 1.05;
    this.audio.playStuntWhoosh();
    this.spawnBurst(this.player.x, this.player.y, '#00e5ff', 9, 130, 'spark');
  }

  private updatePlayer(dt: number, combatHooks: CombatHooks): void {
    this.player.attackCooldown = Math.max(0, this.player.attackCooldown - dt);
    this.player.meleeSwingTimer = Math.max(0, this.player.meleeSwingTimer - dt);
    this.player.shootAnimTimer = Math.max(0, (this.player.shootAnimTimer ?? 0) - dt);
    this.player.hitFlash = Math.max(0, this.player.hitFlash - dt);
    this.player.dodgeTimer = Math.max(0, (this.player.dodgeTimer ?? 0) - dt);
    this.player.dodgeCooldown = Math.max(0, (this.player.dodgeCooldown ?? 0) - dt);

    if (this.player.vehicleId !== null) {
      const v = this.vehicles.find((veh) => veh.id === this.player.vehicleId);
      if (!v) {
        this.player.vehicleId = null;
      } else {
        this.player.x = v.x;
        this.player.y = v.y;
        this.player.vx = v.vx;
        this.player.vy = v.vy;
        this.player.angle = v.angle;
        return;
      }
    }

    const move = this.input.getMoveVector();
    const ix = move.x;
    const iy = move.y;
    const mag = Math.hypot(ix, iy);
    if ((this.player.dodgeTimer ?? 0) > 0) {
      this.player.vx = (this.player.dodgeDirX ?? Math.cos(this.player.angle)) * 395;
      this.player.vy = (this.player.dodgeDirY ?? Math.sin(this.player.angle)) * 395;
      this.player.walkCycle += dt * 18;
    } else {
      const sprinting = this.input.isActionHeld('sprint');
      const speed = sprinting ? 215 : 148;
      if (mag > 0.05) {
        this.player.vx = ix * speed;
        this.player.vy = iy * speed;
        this.player.walkCycle += dt * (sprinting ? 14 : 9);
      } else {
        this.player.vx = 0;
        this.player.vy = 0;
      }
    }

    const nextX = this.player.x + this.player.vx * dt;
    const nextY = this.player.y + this.player.vy * dt;
    if (!this.collision.isBlockedForFoot(nextX, this.player.y, 12)) this.player.x = nextX;
    if (!this.collision.isBlockedForFoot(this.player.x, nextY, 12)) this.player.y = nextY;

    const padAim = this.input.getAimVector();
    if (padAim) {
      this.player.angle = Math.atan2(padAim.y, padAim.x);
    } else if (this.input.shouldUseMouseAim()) {
      const vp = this.renderer.getViewportSize();
      const worldMouseX = this.cam.x - vp.width / 2 + this.input.mouseScreenX;
      const worldMouseY = this.cam.y - vp.height / 2 + this.input.mouseScreenY;
      this.player.angle = Math.atan2(worldMouseY - this.player.y, worldMouseX - this.player.x);
    } else if (mag > 0.12) {
      this.player.angle = Math.atan2(iy, ix);
    }

    if (
      this.input.isActionHeld('fire') &&
      this.player.attackCooldown <= 0 &&
      (this.player.dodgeTimer ?? 0) <= 0
    ) {
      this.combat.performPlayerAttack(
        this.player,
        this.cam,
        this.wanted.level,
        this.npcs,
        this.bullets,
        combatHooks,
        this.thrownProjectiles
      );
    }
  }

  private handleInteractOrVehicle(): void {
    const missionHooks = this.getMissionHooks();
    if (this.missionRunner.tryCompleteInteract(this.player, this.save, missionHooks)) {
      this.emitHud();
      return;
    }

    const nearbyShop = this.findNearbyShop();
    if (nearbyShop && this.callbacks.onOpenShop) {
      this.input.clearHeld();
      this.mode = 'PAUSED';
      this.callbacks.onOpenShop(nearbyShop);
      this.emitHud();
      return;
    }

    if (this.player.vehicleId !== null) {
      const v = this.vehicles.find((veh) => veh.id === this.player.vehicleId);
      if (v) {
        v.driverIsPlayer = false;
        const spec = VEHICLE_SPECS[v.kind];
        const exitX = spec.isBoat ? Math.min(v.x, BAY_EAST_X - 45) : v.x + Math.cos(v.angle - Math.PI / 2) * 34;
        const exitY = spec.isBoat ? Math.min(v.y, SEA_START_Y - 38) : v.y + Math.sin(v.angle - Math.PI / 2) * 34;
        const spot = this.collision.findSafeSpotNear(exitX, exitY);
        this.teleportPlayer(spot.x, spot.y);
      }
      this.player.vehicleId = null;
      this.emitHud();
      return;
    }

    let closest: VehicleEntity | null = null;
    let bestDist = Infinity;
    for (const v of this.vehicles) {
      const limit = VEHICLE_SPECS[v.kind].isBoat ? 124 : 78;
      const d = Math.hypot(v.x - this.player.x, v.y - this.player.y);
      if (d < limit && d < bestDist) {
        bestDist = d;
        closest = v;
      }
    }
    if (closest) {
      closest.driverIsPlayer = true;
      closest.isTraffic = false;
      this.player.vehicleId = closest.id;
      this.audio.playPickup();
      if (closest.isPolice) {
        this.wanted.addHeat(15, () => this.audio.playSirenChirp());
      }
      this.missionRunner.notifyEnteredVehicle(closest.kind, this.player, this.save, missionHooks);
      this.emitHud();
    }
  }

  private updateCollectiblesAndStunts(): void {
    for (const reel of FILM_REELS) {
      if (this.save.collectedReels.includes(reel.id)) continue;
      if (Math.hypot(this.player.x - reel.x, this.player.y - reel.y) < 34) {
        this.save = {
          ...this.save,
          collectedReels: [...this.save.collectedReels, reel.id],
          cash: this.save.cash + 250,
        };
        this.audio.playPickup();
        this.spawnBurst(reel.x, reel.y, '#ffd166', 14, 130);
        this.showToast(
          `Film Reel Found (${this.save.collectedReels.length}/${FILM_REELS.length}) · +₹250`
        );
        this.callbacks.onSaveChanged({ ...this.save });
      }
    }

    if (this.player.vehicleId !== null) {
      const v = this.vehicles.find((veh) => veh.id === this.player.vehicleId);
      if (v && v.airTimer <= 0 && Math.hypot(v.vx, v.vy) > 220) {
        for (const ramp of STUNT_RAMPS) {
          if (Math.hypot(v.x - ramp.x, v.y - ramp.y) < 36) {
            v.airTimer = 0.85;
            this.slowMoTimer = 0.65;
            this.audio.playStuntWhoosh();
            this.spawnBurst(v.x, v.y, '#00e5ff', 16, 160);
            const firstTime = !this.save.completedJumps.includes(ramp.id);
            if (firstTime) {
              this.save = {
                ...this.save,
                completedJumps: [...this.save.completedJumps, ramp.id],
                cash: this.save.cash + 400,
              };
              this.callbacks.onSaveChanged({ ...this.save });
            }
            this.showToast(
              firstTime ? `STUNT JUMP: ${ramp.name} · +₹400` : `AIRTIME: ${ramp.name}!`
            );
            break;
          }
        }
      }
    }
  }

  // =========================================================
  // HELPERS, COLLISION, PARTICLES & HOOK FACTORIES
  // =========================================================
  private createWorldCollision(): WorldCollision {
    const collidesBuilding = (x: number, y: number, r: number): boolean =>
      BUILDING_GRID.collidesCircle(x, y, r);

    const pier = LIGHTHOUSE_PIER;
    const pierMaxY = pier ? pier.y + pier.h - 12 : SEA_START_Y + 460;

    const isInLighthousePier = (x: number, y: number): boolean => {
      if (!pier) return false;
      return x >= pier.x - 8 && x <= pier.x + pier.w + 8 && y >= SEA_START_Y - 30 && y <= pierMaxY;
    };

    const isBlockedForFoot = (x: number, y: number, r: number): boolean => {
      if (x < 120 || x > BAY_EAST_X - 18 || y < 140) return true;
      if (y > SEA_START_Y - 12 && !isInLighthousePier(x, y)) return true;
      if (y > pierMaxY) return true;
      return collidesBuilding(x, y, r);
    };

    const isBlockedForVehicle = (x: number, y: number, r: number): boolean => {
      if (x < 130 || x > BAY_EAST_X - 24 || y < 150) return true;
      if (y > SEA_START_Y - 14 && !isInLighthousePier(x, y)) return true;
      if (y > pierMaxY - 15) return true;
      return collidesBuilding(x, y, r);
    };

    const isBlockedForBoat = (x: number, y: number, r: number): boolean => {
      if (x < 60 || x > WORLD_WIDTH - 60 || y < 140 || y > WORLD_HEIGHT - 60) return true;
      // Boats may only navigate open Marina Bay water (south of seawall or east of coastal edge)
      const inWater = y >= SEA_START_Y + r || x >= BAY_EAST_X + r;
      if (!inWater) return true;
      // Avoid clipping through the solid Lighthouse Pier structure
      if (
        pier &&
        x >= pier.x - r &&
        x <= pier.x + pier.w + r &&
        y >= pier.y - r &&
        y <= pier.y + pier.h + r
      ) {
        return true;
      }
      return false;
    };

    const findSafeSpotNear = (x: number, y: number): { x: number; y: number } => {
      const clampedX = Math.max(160, Math.min(BAY_EAST_X - 40, x));
      const clampedY = Math.max(180, Math.min(WORLD_HEIGHT - 80, y));
      if (!collidesBuilding(clampedX, clampedY, 22)) {
        return { x: clampedX, y: clampedY };
      }
      for (let r = 36; r <= 280; r += 36) {
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
          const tx = clampedX + Math.cos(a) * r;
          const ty = clampedY + Math.sin(a) * r;
          if (
            tx > 150 &&
            tx < BAY_EAST_X - 30 &&
            ty > 170 &&
            ty < SEA_START_Y - 20 &&
            !collidesBuilding(tx, ty, 24)
          ) {
            return { x: tx, y: ty };
          }
        }
      }
      const fallback = LANDMARKS.gears_garage;
      return fallback ? { x: fallback.x, y: fallback.y } : { x: 1180, y: 2480 };
    };

    return {
      buildingGrid: BUILDING_GRID,
      collidesBuilding,
      isBlockedForFoot,
      isBlockedForVehicle,
      isBlockedForBoat,
      findSafeSpotNear,
    };
  }

  private getCombatHooks(): CombatHooks {
    return {
      onMeleeAudio: (heavy) => this.audio.playMelee(heavy),
      onGunshotAudio: (isSmg) => {
        this.audio.playGunshot(isSmg);
        this.ai.alertPedestrians(this.npcs, this.player.x, this.player.y, 440, 'gunfire');
      },
      onHitAudio: () => this.audio.playHit(),
      onExplosionAudio: () => {
        this.audio.playExplosion();
        this.ai.alertPedestrians(this.npcs, this.player.x, this.player.y, 560, 'gunfire');
      },
      onWastedAudio: () => this.audio.playWastedSting(),
      onHitstop: (d) => {
        this.hitstopTimer = Math.max(this.hitstopTimer, d);
      },
      onSlowMo: (d) => {
        this.slowMoTimer = Math.max(this.slowMoTimer, d);
      },
      onSpawnBurst: (x, y, col, cnt, spd, kind) => this.spawnBurst(x, y, col, cnt, spd, kind),
      onMuzzleFlash: (x, y, color, radius = 78) => {
        if (this.muzzleFlashes.length > 24) this.muzzleFlashes.shift();
        this.muzzleFlashes.push({ x, y, color, radius, life: 0.085, maxLife: 0.085 });
      },
      onNpcKilled: (npc) => {
        if (this.downedBodies.length > 28) this.downedBodies.shift();
        const variant =
          npc.spriteVariant ??
          (npc.role === 'boss'
            ? 'boss_rathnavel'
            : npc.role === 'police'
              ? 'police'
              : npc.role === 'ally'
                ? 'ally'
                : npc.role === 'enemy'
                  ? 'enemy_guard'
                  : 'civilian_a');
        this.downedBodies.push({ x: npc.x, y: npc.y, variant, life: 12, maxLife: 12 });
        this.spawner.releaseNpc(npc);
      },
      onVipKilled: (vip) => {
        this.missionRunner.notifyVipKilled(vip, this.getMissionHooks());
      },
      onAddWantedHeat: (amt) => this.wanted.addHeat(amt, () => this.audio.playSirenChirp()),
      onMissionTargetKilled: () => this.missionRunner.notifyTargetKilled(),
      onCashEarned: (amt) => {
        this.save.cash += amt;
      },
      onPlayerWasted: () => {
        this.input.clearHeld();
        this.mode = 'PAUSED';
        if (this.missionRunner.activeMission) {
          this.missionRunner.failCurrentMission('Kai was Wasted in action.');
        }
        this.callbacks.onPlayerDown(
          'WASTED',
          'Kai was Wasted in action.',
          this.missionRunner.hasCheckpointRetry()
        );
      },
    };
  }

  private getMissionHooks(): MissionStepHooks {
    return {
      onTriggerWanted: (stars) => {
        if (stars > this.wanted.level) {
          this.wanted.setLevel(stars, () => this.audio.playSirenChirp());
        }
      },
      onSpawnMissionVehicle: (x, y, kind) => {
        this.spawner.ensureNearbyVehicle(this.vehicles, x, y, kind);
      },
      onSpawnMissionEnemies: (x, y, count, group) => {
        this.spawner.spawnMissionEnemies(this.npcs, x, y, count, group);
      },
      onSpawnMissionAllies: (x, y, count) => {
        this.spawner.spawnMissionAllies(this.npcs, x, y, count);
      },
      onSpawnStealthGuards: (x, y, count) => {
        this.spawner.spawnStealthGuards(this.npcs, x, y, count);
      },
      onSpawnVip: (x, y, name) => {
        this.spawner.spawnVip(this.npcs, x, y, name);
      },
      onSpawnFollowTarget: (sx, sy, wps, name) => {
        this.spawner.spawnFollowTarget(this.npcs, sx, sy, wps, name);
      },
      onClearMissionNpcs: () => {
        this.clearNonCivilians();
      },
      onObjectiveAudio: () => this.audio.playPickup(),
      onSpawnBurst: (x, y, col, cnt, spd) => this.spawnBurst(x, y, col, cnt, spd),
      onToast: (t) => this.showToast(t),
      onTimeExpired: () => {
        // Handled through onMissionFailed so fail reason & checkpoint retry are preserved
      },
      onMissionFailed: (reason) => {
        this.audio.playWastedSting();
        this.input.clearHeld();
        this.mode = 'PAUSED';
        this.callbacks.onPlayerDown(
          'MISSION_FAILED',
          reason,
          this.missionRunner.hasCheckpointRetry()
        );
      },
      onMissionFinished: (completed, updatedSave, goldEarned = false) => {
        this.wanted.reset();
        this.clearNonCivilians();
        if (completed.unlocksWeapon) {
          this.player.weapon = completed.unlocksWeapon;
        }
        if (completed.id === 's03_beat_cop') {
          this.player.armour = this.player.maxArmour;
        }
        this.save = updatedSave;
        this.callbacks.onSaveChanged({ ...this.save });
        this.audio.playMissionPassed();

        const totalReward = completed.rewardCash + (goldEarned ? 500 : 0);
        if (completed.outroCutscene && completed.outroCutscene.length > 0) {
          this.callbacks.onStartOutroCutscene(completed, goldEarned);
        } else {
          this.callbacks.onMissionPassed(completed, totalReward, goldEarned);
        }
        this.emitHud();
      },
    };
  }

  private handleResize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect?.width ?? window.innerWidth));
    const h = Math.max(240, Math.floor(rect?.height ?? window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.resize(w, h, dpr);
  }

  private teleportPlayer(x: number, y: number): void {
    this.player.x = x;
    this.player.y = y;
    this.player.prevX = x;
    this.player.prevY = y;
    this.player.vx = 0;
    this.player.vy = 0;
  }

  private snapCamera(x: number, y: number): void {
    this.cam.x = x;
    this.cam.y = y;
    this.cam.prevX = x;
    this.cam.prevY = y;
  }

  private clearNonCivilians(): void {
    for (let i = this.npcs.length - 1; i >= 0; i--) {
      if (this.npcs[i].role !== 'civilian') {
        const [removed] = this.npcs.splice(i, 1);
        this.spawner.releaseNpc(removed);
      }
    }
  }

  private grantWeapon(w: WeaponId): void {
    if (!this.save.unlockedWeapons.includes(w)) {
      this.save = {
        ...this.save,
        unlockedWeapons: [...this.save.unlockedWeapons, w],
      };
      this.player.weapon = w;
      this.callbacks.onSaveChanged({ ...this.save });
      this.showToast(`Unlocked: ${WEAPONS[w].name}`);
    }
  }

  private showToast(text: string): void {
    this.toastText = text;
    this.toastTimer = 3.6;
  }

  private initRaindrops(): void {
    // Keep a full pool of 190 raindrops so dynamic weather changes scale smoothly via envState.rainDensity
    this.raindrops = [];
    for (let i = 0; i < 190; i++) {
      this.raindrops.push({
        x: this.rng.range(0, 1920),
        y: this.rng.range(0, 1080),
        len: this.rng.range(12, 30),
        speed: this.rng.range(520, 820),
      });
    }
  }

  private updateRain(dt: number): void {
    const vp = this.renderer.getViewportSize();
    const windX = this.envState.rainWindX;
    for (const r of this.raindrops) {
      r.x += windX * dt;
      r.y += r.speed * dt;
      if (r.y > vp.height + 30) {
        r.y = -20;
        r.x = this.rng.range(0, vp.width + 200);
      }
      if (r.x < -40) r.x = vp.width + 40;
    }
  }

  private updateEffects(dt: number): void {
    for (let i = this.muzzleFlashes.length - 1; i >= 0; i--) {
      this.muzzleFlashes[i].life -= dt;
      if (this.muzzleFlashes[i].life <= 0) this.muzzleFlashes.splice(i, 1);
    }

    for (let i = this.downedBodies.length - 1; i >= 0; i--) {
      this.downedBodies[i].life -= dt;
      if (this.downedBodies[i].life <= 0) this.downedBodies.splice(i, 1);
    }

    for (let i = this.puddleRipples.length - 1; i >= 0; i--) {
      this.puddleRipples[i].life -= dt;
      if (this.puddleRipples[i].life <= 0) this.puddleRipples.splice(i, 1);
    }

    // Spawn rain puddle ripples across the visible street viewport
    if (this.envState.puddleRate > 0) {
      this.puddleSpawnAccum += dt * this.envState.puddleRate;
      const vp = this.renderer.getViewportSize();
      while (this.puddleSpawnAccum >= 1) {
        this.puddleSpawnAccum -= 1;
        if (this.puddleRipples.length < 48) {
          const rx = this.cam.x + this.rng.range(-vp.width * 0.55, vp.width * 0.55);
          const ry = this.cam.y + this.rng.range(-vp.height * 0.55, vp.height * 0.55);
          if (!this.collision.collidesBuilding(rx, ry, 8)) {
            this.puddleRipples.push({ x: rx, y: ry, life: 0.65, maxLife: 0.65 });
          }
        }
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.skids.length - 1; i >= 0; i--) {
      this.skids[i].alpha -= dt * 0.08;
      if (this.skids[i].alpha <= 0.02) this.skids.splice(i, 1);
    }
  }

  private addSkid(x1: number, y1: number, x2: number, y2: number): void {
    if (this.skids.length > 260) this.skids.shift();
    this.skids.push({ x1, y1, x2, y2, alpha: 0.48 });
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    life: number,
    kind: 'dot' | 'smoke' | 'spark' = 'dot'
  ): void {
    if (this.particles.length > 260) this.particles.shift();
    this.particles.push({ x, y, vx, vy, size, color, life, maxLife: life, kind });
  }

  private spawnBurst(
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    kind: 'dot' | 'smoke' | 'spark' = 'dot'
  ): void {
    for (let i = 0; i < count; i++) {
      const a = this.rng.range(0, Math.PI * 2);
      const spd = this.rng.range(0.3, 1.0) * speed;
      const sz = kind === 'smoke' ? this.rng.range(7, 12) : this.rng.range(2, 5.5);
      const life = kind === 'smoke' ? this.rng.range(0.4, 0.72) : this.rng.range(0.22, 0.55);
      this.spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, sz, color, life, kind);
    }
  }

  private getCurrentWaypoint(): { x: number; y: number } | null {
    return this.missionRunner.getCurrentWaypoint(this.player, this.npcs) ?? this.customWaypoint;
  }

  private buildRenderState(): RenderWorldState {
    return {
      mode: this.mode,
      worldTime: this.worldTime,
      timeOfDay: this.timeOfDay,
      environment: this.envState,
      settings: this.settings,
      save: this.save,
      player: this.player,
      playerOutfit: this.save.equippedOutfit ?? 'kai',
      cam: this.cam,
      wantedLevel: this.wanted.level,
      hasActiveMission: this.missionRunner.activeMission !== null,
      waypoint: this.getCurrentWaypoint(),
      hasCustomWaypoint: this.customWaypoint !== null,
      mouseScreenX: this.input.mouseScreenX,
      mouseScreenY: this.input.mouseScreenY,
      vehicles: this.vehicles,
      npcs: this.npcs,
      spikeStrips: this.spikeStrips,
      shops: SHOPS,
      downedBodies: this.downedBodies,
      muzzleFlashes: this.muzzleFlashes,
      puddleRipples: this.puddleRipples,
      bullets: this.bullets,
      thrownProjectiles: this.thrownProjectiles,
      fireZones: this.fireZones,
      particles: this.particles,
      skids: this.skids,
      raindrops: this.raindrops,
    };
  }

  private emitHud(): void {
    const distId = getDistrictAt(this.player.x, this.player.y);
    const activeVeh =
      this.player.vehicleId !== null
        ? this.vehicles.find((v) => v.id === this.player.vehicleId) ?? null
        : null;

    const obj = this.missionRunner.getCurrentObjective();
    let nearbyPrompt: string | null = null;
    if (obj && (obj.type === 'INTERACT' || obj.type === 'STEALTH')) {
      const lm = LANDMARKS[obj.targetMarker];
      if (lm && Math.hypot(this.player.x - lm.x, this.player.y - lm.y) < 110) {
        nearbyPrompt = `Press F to interact · ${lm.name}`;
      }
    }
    if (!nearbyPrompt) {
      const nearShop = this.findNearbyShop();
      if (nearShop) {
        nearbyPrompt = activeVeh
          ? `Press F · Drive into ${nearShop.name}`
          : `Press F · Enter ${nearShop.name}`;
      }
    }
    if (!nearbyPrompt && this.player.vehicleId === null) {
      const nearVeh = this.vehicles.find((v) => {
        const limit = VEHICLE_SPECS[v.kind].isBoat ? 120 : 76;
        return Math.hypot(v.x - this.player.x, v.y - this.player.y) < limit;
      });
      if (nearVeh) {
        const action = VEHICLE_SPECS[nearVeh.kind].isBoat ? 'board' : 'drive';
        nearbyPrompt = `Press F to ${action} ${VEHICLE_SPECS[nearVeh.kind].name}`;
      }
    } else if (!nearbyPrompt && activeVeh) {
      nearbyPrompt = VEHICLE_SPECS[activeVeh.kind].isBoat
        ? 'WASD Pilot Boat · Space Brake · F Dock & Exit'
        : 'Space Drift · H Horn · F Exit Vehicle';
    }

    const wp = this.getCurrentWaypoint();
    const blips: HudSnapshot['minimapBlips'] = [];
    for (const n of this.npcs) {
      if (n.role === 'enemy' || n.role === 'boss') blips.push({ x: n.x, y: n.y, kind: 'enemy' });
      else if (n.role === 'police') blips.push({ x: n.x, y: n.y, kind: 'police' });
      else if (n.isFollowTarget) blips.push({ x: n.x, y: n.y, kind: 'target' });
      else if (n.role === 'ally') blips.push({ x: n.x, y: n.y, kind: 'ally' });
    }
    for (const v of this.vehicles) {
      if (v.isPolice && !v.driverIsPlayer && this.wanted.level > 0) {
        blips.push({ x: v.x, y: v.y, kind: 'police' });
      }
    }
    for (const r of FILM_REELS) {
      if (!this.save.collectedReels.includes(r.id)) {
        blips.push({ x: r.x, y: r.y, kind: 'reel' });
      }
    }

    const boss = this.npcs.find((n) => n.role === 'boss');
    const vip = this.npcs.find((n) => n.isVip);
    const hasStealthGuards = this.npcs.some((n) => n.isStealthGuard);
    const stealthAlertPct = hasStealthGuards
      ? Math.round(
          this.npcs.reduce((m, n) => (n.isStealthGuard ? Math.max(m, n.alertLevel ?? 0) : m), 0)
        )
      : null;

    const completion = computeCompletionStats(this.save, {
      storyTotal: MAIN_MISSIONS.length,
      sideTotal: SIDE_MISSIONS.length,
      reelsTotal: FILM_REELS.length,
      jumpsTotal: STUNT_RAMPS.length,
      goldTotal: [...MAIN_MISSIONS, ...SIDE_MISSIONS].filter((m) => Boolean(m.goldCriteria)).length,
    });

    this.callbacks.onHudUpdate({
      health: Math.round(this.player.hp),
      maxHealth: this.player.maxHp,
      armour: Math.round(this.player.armour),
      maxArmour: this.player.maxArmour,
      cash: this.save.cash,
      wantedLevel: this.wanted.level,
      wantedCooldownPct: this.wanted.getCooldownPct(),
      weapon: this.player.weapon,
      unlockedWeapons: this.save.unlockedWeapons,
      district: distId,
      districtLabel: getDistrictLabel(this.settings.locale, distId),
      inVehicle: activeVeh !== null,
      vehicleName: activeVeh ? VEHICLE_SPECS[activeVeh.kind].name : '',
      vehicleSpeedKmh: activeVeh ? Math.round(Math.hypot(activeVeh.vx, activeVeh.vy) * 0.28) : 0,
      vehicleHpPct: activeVeh ? Math.round((activeVeh.hp / activeVeh.maxHp) * 100) : 100,
      nearbyPrompt,
      activeMissionTitle: this.missionRunner.activeMission?.title ?? null,
      activeMissionAct: this.missionRunner.activeMission?.act ?? 0,
      objectiveText: obj?.text ?? null,
      objectiveProgress: this.missionRunner.getObjectiveProgressText(this.npcs, this.wanted.level),
      timerSeconds:
        this.missionRunner.missionTimer !== null
          ? Math.ceil(Math.max(0, this.missionRunner.missionTimer))
          : null,
      radioStation: RADIO_STATIONS[this.radioIndex],
      radioPopupTimer: this.radioPopupTimer,
      playerX: this.player.x,
      playerY: this.player.y,
      playerAngle: this.player.angle,
      waypointX: wp?.x ?? null,
      waypointY: wp?.y ?? null,
      customWaypoint: this.customWaypoint,
      minimapBlips: blips,
      reelsCount: this.save.collectedReels.length,
      totalReels: FILM_REELS.length,
      jumpsCount: this.save.completedJumps.length,
      totalJumps: STUNT_RAMPS.length,
      toastText: this.toastText,
      bossHpPct: boss ? Math.max(0, Math.round((boss.hp / boss.maxHp) * 100)) : null,
      bossName: boss?.name ?? null,
      bossPhase: boss?.bossPhase ?? null,
      stealthAlertPct,
      vipHpPct: vip ? Math.max(0, Math.round((vip.hp / vip.maxHp) * 100)) : null,
      vipName: vip?.name ?? null,
      dodgeCooldownPct: Math.min(1, (this.player.dodgeCooldown ?? 0) / 1.05),
      goldHint: this.missionRunner.activeMission?.goldCriteria?.description ?? null,
      completionPct: completion.totalPct,
      clockLabel: this.envState.clockLabel,
      weatherLabel: this.envState.weatherLabel,
      rendererKind: this.renderer.kind,
      subtitleText: this.subtitleText,
      subtitleSpeaker: this.subtitleSpeaker,
      musicIntensity: this.audio.getMusicIntensity(),
      gamepadConnected: this.input.gamepadConnected,
      autosavePulse: this.autosavePulse,
    });
  }
}
```

### `src/game/i18n.ts` (258 lines)

```ts
import { DistrictId, LocaleId, TextSpeed } from './types';

export const LOCALE_LABELS: Record<LocaleId, string> = {
  en: 'English',
  ta: 'தமிழ் (Tamil)',
  hi: 'हिन्दी (Hindi)',
};

export interface TextSpeedConfig {
  intervalMs: number;
  charsPerTick: number;
  instant: boolean;
}

export function getTextSpeedConfig(speed: TextSpeed = 'normal'): TextSpeedConfig {
  switch (speed) {
    case 'slow':
      return { intervalMs: 38, charsPerTick: 1, instant: false };
    case 'fast':
      return { intervalMs: 14, charsPerTick: 4, instant: false };
    case 'instant':
      return { intervalMs: 0, charsPerTick: 9999, instant: true };
    case 'normal':
    default:
      return { intervalMs: 22, charsPerTick: 2, instant: false };
  }
}

export const STRINGS_EN = {
  // Title Screen
  'title.eyebrow': 'MARINA COAST · 1987 · NEON MONSOON',
  'title.soundOn': 'Sound On',
  'title.soundOff': 'Sound Off',
  'title.blurb':
    'Six years after the Sundari Dock ambush, getaway driver Kai Devaraj walks out into a rain-soaked port city owned by The Maharaja. Five acts, 25 missions, four neon districts.',
  'title.continueStory': 'Continue Story',
  'title.startGame': 'Start Game',
  'title.newGame': 'New Game',
  'title.freeRoam': 'Free Roam',
  'title.controls':
    'WASD Move / Drive · Mouse Aim & Fire · C / RMB Dodge Roll · Space Drift · F Vehicle / Shop · R Radio · M Map · Esc Pause',
  'title.pressEnter': 'Press Enter to Start',

  // Districts
  'district.harbour_row': 'Harbour Row',
  'district.old_town': 'Old Town',
  'district.film_street': 'Film Street',
  'district.marina_hills': 'Marina Hills',
  'district.harbour_row.sub': 'Docks, warehouses, the lighthouse, fish market',
  'district.old_town.sub': "Narrow lanes, bazaars, Zafar's territory",
  'district.film_street.sub': 'Cinemas, nightclubs, Radio Marina — the neon heart',
  'district.marina_hills.sub': "Wealthy residences, Commissioner's villa, sea-front",

  // HUD
  'hud.sideJob': 'SIDE JOB',
  'hud.act': 'ACT {act}',
  'hud.freeRoam': 'FREE ROAM',
  'hud.reels': 'REELS',
  'hud.jumps': 'JUMPS',
  'hud.hp': 'HP',
  'hud.armour': 'ARMOUR',
  'hud.goldPrefix': '★ GOLD:',
  'hud.stealthHidden': 'STEALTH · HIDDEN',
  'hud.stealthSuspicious': 'SUSPICIOUS',
  'hud.stealthAlert': 'GUARD ALERT!',
  'hud.escortPrefix': 'ESCORT · {name}',
  'hud.rollLabel': 'ROLL [C/RMB]',
  'hud.hull': 'HULL {pct}%',
  'hud.time': 'TIME {time}',

  // Cutscenes
  'cutscene.skip': 'Skip Scene (Esc)',
  'cutscene.continue': 'Click or press Space to continue',
  'cutscene.begin': 'Click or press Space to begin',
  'cutscene.reveal': 'Click to reveal full line',
  'cutscene.subtitlesOffHint': 'Subtitles hidden — enable in Settings to view dialogue captions',

  // Pause Modal
  'pause.tabMissions': 'Mission Log',
  'pause.tabMap': 'City Map',
  'pause.tabSettings': 'Settings',
  'pause.resume': 'Resume',
  'pause.complete': '{pct}% Complete',
  'pause.trackerTitle': 'MARINA COMPLETION TRACKER',
  'pause.trackerBreakdown':
    'Story 40% · Side Activities 15% · Film Reels 15% · Stunt Jumps 15% · Gold Medals 15%',
  'pause.storyCampaign': 'Story Campaign (25)',
  'pause.sideActivities': 'Side Activities ({count})',
  'pause.unlockAll': 'Unlock All 25 Chapters (Chapter Select)',
  'pause.switchFreeRoam': 'Switch to Free Roam',
  'pause.play': 'Play',
  'pause.replay': 'Replay',
  'pause.start': 'Start',
  'pause.mapHint': 'Click anywhere on the map to set a golden GPS waypoint',
  'pause.clearWaypoint': 'Clear Waypoint',
  'pause.fourDistricts': 'FOUR DISTRICTS OF MARINA',
  'pause.shopsSafehouse': 'SHOPS & SAFEHOUSE',
  'pause.quickPins': 'QUICK GPS PINS',

  // Settings
  'settings.visualHeader': 'VISUAL & WEATHER',
  'settings.crtTitle': 'CRT Broadcast Shader',
  'settings.rendererTitle': 'Graphics Renderer',
  'settings.rainTitle': 'Monsoon Rain Intensity',
  'settings.audioHeader': 'AUDIO & RADIO',
  'settings.masterAudio': 'Master Audio',
  'settings.radioMusic': 'FM Radio & Adaptive Score',
  'settings.storyHeader': 'STORY, SUBTITLES & LANGUAGE',
  'settings.subtitlesTitle': 'Gameplay & Cutscene Subtitles',
  'settings.subtitlesDesc': 'Show live radio callouts, boss taunts, and cutscene dialogue text',
  'settings.subtitleSizeTitle': 'Subtitle Size',
  'settings.subtitleSizeDesc': 'Adjust readability for live captions and story dialogue',
  'settings.textSpeedTitle': 'Dialogue Text Speed',
  'settings.textSpeedDesc': 'Typewriter reveal pace during story cutscenes',
  'settings.languageTitle': 'Display Language (i18n)',
  'settings.languageDesc': 'English complete; Tamil & Hindi UI tables ready for localization',
  'settings.returnTitle': 'Return to Title Screen',
  'settings.resetSave': 'Reset Save Data',
  'settings.on': 'ON',
  'settings.off': 'OFF',
  'settings.active': 'ACTIVE',
  'settings.muted': 'MUTED',

  // Result Overlays
  'result.missionPassed': 'MISSION PASSED',
  'result.missionFailed': 'MISSION FAILED',
  'result.sideComplete': 'SIDE ACTIVITY COMPLETE',
  'result.missionOf': 'MISSION {num} OF 25',
  'result.rewardTally': 'REWARD TALLY',
  'result.goldEarned': '★ GOLD MEDAL EARNED · +₹500 BONUS',
  'result.goldTarget': 'GOLD TARGET: {desc}',
  'result.weaponUnlocked': 'WEAPON UNLOCKED: {name}',
  'result.nextMission': 'Next Mission',
  'result.continueFreeRoam': 'Continue Free Roam',
  'result.retryCheckpoint': 'Retry Checkpoint',
  'result.restartMission': 'Restart Mission',
  'result.retryMission': 'Retry Mission',
  'result.wakeHospital': 'Wake at Hospital',
  'result.releasePolice': 'Release at Police Station',
  'result.returnFreeRoam': 'Return to Free Roam',
  'result.wastedDesc':
    'Marina General Hospital patched you up before the monsoon washed out the streets (₹100 medical bill).',
  'result.bustedDesc':
    "Inspector Rao's squad booked you at Harbour Police Depot. Gears posted ₹150 bail at the front desk.",
  'result.failedDefault': 'Mission objective failed before completion.',

  // Finale
  'finale.eyebrow': 'DAWN OVER MARINA BAY · CANONICAL ENDING',
  'finale.title': 'THE LAST BROADCAST',
  'finale.chooseEpilogue': "CHOOSE KAI'S EPILOGUE",
  'finale.driveOut': 'DRIVE INTO THE DAWN',
  'finale.stayRebuild': 'STAY & REBUILD MARINA',
  'finale.returnRoam': 'Return to Marina (Free Roam)',

  // Ambient Radio Subtitles
  'radio.sub.radio_marina':
    'Meena (Radio Marina 98.4): "Rain is rolling past Sundari Pier tonight, Marina. Stay dry, stay sharp."',
  'radio.sub.film_street':
    'DJ Prakash (Film Street FM 101.2): "Neon is burning bright down Regal Cinema — spinning 1987 synth disco!"',
  'radio.sub.harbour_bass':
    'DJ Kaveri (Harbour Bass 93.5): "Heavy monsoon swells on the docks. Watch your mirrors on Coastal Road."',
  'radio.sub.off': 'Radio switched off — coastal monsoon ambience active.',
} as const;

export type I18nKey = keyof typeof STRINGS_EN;

/**
 * Tamil (தமிழ்) localization table — ready for full translation pass.
 * Any missing key gracefully falls back to English.
 */
export const STRINGS_TA: Partial<Record<I18nKey, string>> = {
  'title.eyebrow': 'மரீனா கடற்கரை · 1987 · நியான் பருவமழை',
  'title.soundOn': 'ஒலி இயக்கம்',
  'title.soundOff': 'ஒலி நிறுத்தம்',
  'title.continueStory': 'கதையைத் தொடரவும்',
  'title.startGame': 'விளையாட்டைத் தொடங்கு',
  'title.newGame': 'புதிய விளையாட்டு',
  'title.freeRoam': 'சுதந்திரப் பயணம்',
  'title.pressEnter': 'தொடங்க Enter அழுத்தவும்',
  'district.harbour_row': 'துறைமுக வீதி',
  'district.old_town': 'பழைய நகரம்',
  'district.film_street': 'திரைப்பட வீதி',
  'district.marina_hills': 'மரீனா மலைப்பகுதி',
  'cutscene.skip': 'காட்சியைத் தவிர் (Esc)',
  'pause.tabMissions': 'பணிகள்',
  'pause.tabMap': 'நகர வரைபடம்',
  'pause.tabSettings': 'அமைப்புகள்',
  'pause.resume': 'தொடரவும்',
  'result.missionPassed': 'பணி வெற்றி',
  'result.missionFailed': 'பணி தோல்வி',
  'result.nextMission': 'அடுத்த பணி',
  'result.retryCheckpoint': 'சோதனைச்சாவடியில் தொடரு',
  'settings.storyHeader': 'கதை, துணைத்தலைப்பு & மொழி',
};

/**
 * Hindi (हिन्दी) localization table — ready for full translation pass.
 * Any missing key gracefully falls back to English.
 */
export const STRINGS_HI: Partial<Record<I18nKey, string>> = {
  'title.eyebrow': 'मरीना तट · 1987 · नियॉन मानसून',
  'title.soundOn': 'ध्वनि चालू',
  'title.soundOff': 'ध्वनि बंद',
  'title.continueStory': 'कहानी जारी रखें',
  'title.startGame': 'खेल शुरू करें',
  'title.newGame': 'नया खेल',
  'title.freeRoam': 'फ्री रोम',
  'title.pressEnter': 'शुरू करने के लिए Enter दबाएँ',
  'district.harbour_row': 'हार्बर रो',
  'district.old_town': 'ओल्ड टाउन',
  'district.film_street': 'फिल्म स्ट्रीट',
  'district.marina_hills': 'मरीना हिल्स',
  'cutscene.skip': 'दृश्य छोड़ें (Esc)',
  'pause.tabMissions': 'मिशन लॉग',
  'pause.tabMap': 'शहर का नक्शा',
  'pause.tabSettings': 'सेटिंग्स',
  'pause.resume': 'जारी रखें',
  'result.missionPassed': 'मिशन सफल',
  'result.missionFailed': 'मिशन विफल',
  'result.nextMission': 'अगला मिशन',
  'result.retryCheckpoint': 'चेकपॉइंट से फिर कोशिश करें',
  'settings.storyHeader': 'कहानी, उपशीर्षक और भाषा',
};

const TABLES: Record<LocaleId, Partial<Record<I18nKey, string>>> = {
  en: STRINGS_EN,
  ta: STRINGS_TA,
  hi: STRINGS_HI,
};

export function t(
  locale: LocaleId | undefined,
  key: I18nKey,
  params?: Record<string, string | number>
): string {
  const activeLocale = locale ?? 'en';
  let str = TABLES[activeLocale]?.[key] ?? STRINGS_EN[key];
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      str = str.replaceAll(`{${k}}`, String(v));
    }
  }
  return str;
}

export function getDistrictLabel(locale: LocaleId | undefined, district: DistrictId): string {
  return t(locale, `district.${district}` as I18nKey);
}

export function getDistrictSubtitle(locale: LocaleId | undefined, district: DistrictId): string {
  return t(locale, `district.${district}.sub` as I18nKey);
}

export function getMissingLocaleKeys(locale: LocaleId): I18nKey[] {
  const table = TABLES[locale];
  return (Object.keys(STRINGS_EN) as I18nKey[]).filter((k) => !table[k]);
}
```

### `src/game/mapLoader.ts` (521 lines)

```ts
import {
  BuildingRect,
  DistrictId,
  FilmReelSpot,
  LandmarkMarker,
  LaundryLine,
  ShopEntrance,
  StreetLamp,
  StuntRamp,
  VehicleKind,
} from './types';
import { SpatialHashGrid } from './spatialGrid';

export interface RoadSegment {
  x: number;
  y: number;
  w: number;
  h: number;
  orientation: 'h' | 'v';
  name: string;
}

export interface VehicleSpawnPoint {
  kind: VehicleKind;
  x: number;
  y: number;
  angle: number;
}

export interface PalmTreeSpot {
  x: number;
  y: number;
  r: number;
}

export interface MarinaMapData {
  format: 'marina-map-v1';
  version: number;
  name: string;
  width: number;
  height: number;
  tileSize: number;
  seaStartY: number;
  bayEastX: number;
  districtSplitX: number;
  districtSplitY: number;
  roads: RoadSegment[];
  buildings: BuildingRect[];
  landmarks: LandmarkMarker[];
  shops: ShopEntrance[];
  stuntRamps: StuntRamp[];
  filmReels: FilmReelSpot[];
  laundryLines: LaundryLine[];
  streetLamps: StreetLamp[];
  palmTrees: PalmTreeSpot[];
  vehicleSpawns: VehicleSpawnPoint[];
}

export interface LoadedMarinaMap extends MarinaMapData {
  landmarksById: Record<string, LandmarkMarker>;
  buildingGrid: SpatialHashGrid<BuildingRect>;
}

export class MapValidationError extends Error {
  public readonly issues: string[];

  constructor(issues: string[]) {
    super(`Invalid Marina map data:\n- ${issues.join('\n- ')}`);
    this.name = 'MapValidationError';
    this.issues = issues;
  }
}

const VALID_DISTRICTS: readonly DistrictId[] = [
  'harbour_row',
  'old_town',
  'film_street',
  'marina_hills',
];

const VALID_VEHICLE_KINDS: readonly VehicleKind[] = [
  'rusty_sedan',
  'auto_rickshaw',
  'taxi',
  'sports_coupe',
  'police_cruiser',
  'armoured_van',
  'scooter',
  'gold_truck',
  'speedboat',
];

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

function isDistrict(v: unknown): v is DistrictId {
  return typeof v === 'string' && VALID_DISTRICTS.includes(v as DistrictId);
}

function isVehicleKind(v: unknown): v is VehicleKind {
  return typeof v === 'string' && VALID_VEHICLE_KINDS.includes(v as VehicleKind);
}

// =========================================================================
// TILED & LDTK EXPORT ADAPTERS
// Allows maps authored in Tiled (JSON) or LDtk (JSON) to load into Marina
// =========================================================================

interface TiledProperty {
  name: string;
  value: unknown;
}

interface TiledObject {
  id: number;
  name?: string;
  type?: string;
  class?: string;
  x: number;
  y: number;
  width?: number;
  height?: number;
  rotation?: number;
  properties?: TiledProperty[];
}

interface TiledLayer {
  name: string;
  type: string;
  objects?: TiledObject[];
}

interface TiledMapJson {
  type: 'map';
  width: number;
  height: number;
  tilewidth: number;
  tileheight: number;
  properties?: TiledProperty[];
  layers: TiledLayer[];
}

function getTiledProp(props: TiledProperty[] | undefined, key: string): unknown {
  return props?.find((p) => p.name === key)?.value;
}

function convertTiledToMarina(tiled: TiledMapJson): Record<string, unknown> {
  const tileSize = tiled.tilewidth || 32;
  const width = tiled.width * tileSize;
  const height = tiled.height * tileSize;
  const seaStartY = Number(getTiledProp(tiled.properties, 'seaStartY') ?? height * 0.82);
  const bayEastX = Number(getTiledProp(tiled.properties, 'bayEastX') ?? width * 0.9);

  const findObjects = (layerName: string): TiledObject[] =>
    tiled.layers.find((l) => l.type === 'objectgroup' && l.name.toLowerCase() === layerName)?.objects ?? [];

  const roads = findObjects('roads').map((o) => {
    const w = o.width ?? 120;
    const h = o.height ?? 120;
    const orientationProp = getTiledProp(o.properties, 'orientation');
    const orientation = orientationProp === 'h' || orientationProp === 'v' ? orientationProp : w >= h ? 'h' : 'v';
    return { x: o.x, y: o.y, w, h, orientation, name: o.name || `Road ${o.id}` };
  });

  const buildings = findObjects('buildings').map((o) => ({
    id: String(getTiledProp(o.properties, 'id') ?? (o.name || `b_${o.id}`)),
    x: o.x,
    y: o.y,
    w: o.width ?? 128,
    h: o.height ?? 128,
    district: (getTiledProp(o.properties, 'district') as DistrictId) ?? 'harbour_row',
    roofColor: String(getTiledProp(o.properties, 'roofColor') ?? '#1e2730'),
    wallColor: String(getTiledProp(o.properties, 'wallColor') ?? '#11171d'),
    heightOffset: Number(getTiledProp(o.properties, 'heightOffset') ?? 16),
    label: o.name || undefined,
    isLandmark: Boolean(getTiledProp(o.properties, 'isLandmark')),
    hasPosters: Boolean(getTiledProp(o.properties, 'hasPosters')),
    isTeaStall: Boolean(getTiledProp(o.properties, 'isTeaStall')),
  }));

  const landmarks = findObjects('landmarks').map((o) => ({
    id: String(getTiledProp(o.properties, 'id') ?? (o.name || `lm_${o.id}`)),
    name: o.name || `Landmark ${o.id}`,
    district: (getTiledProp(o.properties, 'district') as DistrictId) ?? 'harbour_row',
    x: o.x,
    y: o.y,
    icon: getTiledProp(o.properties, 'icon') as LandmarkMarker['icon'],
  }));

  const vehicleSpawns = findObjects('spawns').map((o) => ({
    kind: (getTiledProp(o.properties, 'kind') as VehicleKind) ?? 'rusty_sedan',
    x: o.x,
    y: o.y,
    angle: ((o.rotation ?? 0) * Math.PI) / 180,
  }));

  return {
    format: 'marina-map-v1',
    version: 1,
    name: String(getTiledProp(tiled.properties, 'name') ?? 'Tiled Marina Map'),
    width,
    height,
    tileSize,
    seaStartY,
    bayEastX,
    roads,
    buildings,
    landmarks,
    stuntRamps: [],
    filmReels: [],
    laundryLines: [],
    streetLamps: [],
    palmTrees: [],
    vehicleSpawns,
  };
}

interface LdtkField {
  __identifier: string;
  __value: unknown;
}

interface LdtkEntity {
  __identifier: string;
  iid?: string;
  px: [number, number];
  width: number;
  height: number;
  fieldInstances: LdtkField[];
}

interface LdtkLayerInstance {
  __identifier: string;
  __type: string;
  entityInstances?: LdtkEntity[];
}

interface LdtkProjectJson {
  __header__?: { fileType?: string };
  levels: Array<{
    identifier: string;
    pxWid: number;
    pxHei: number;
    layerInstances?: LdtkLayerInstance[];
  }>;
}

function getLdtkField(fields: LdtkField[], name: string): unknown {
  return fields.find((f) => f.__identifier === name)?.__value;
}

function convertLdtkToMarina(ldtk: LdtkProjectJson): Record<string, unknown> {
  const level = ldtk.levels[0];
  const width = level?.pxWid ?? 3840;
  const height = level?.pxHei ?? 2880;
  const layers = level?.layerInstances ?? [];
  const allEntities = layers.flatMap((l) => l.entityInstances ?? []);

  const roads = allEntities
    .filter((e) => e.__identifier === 'Road')
    .map((e, i) => ({
      x: e.px[0],
      y: e.px[1],
      w: e.width,
      h: e.height,
      orientation: e.width >= e.height ? 'h' : 'v',
      name: String(getLdtkField(e.fieldInstances, 'name') ?? `Road ${i + 1}`),
    }));

  const buildings = allEntities
    .filter((e) => e.__identifier === 'Building')
    .map((e, i) => ({
      id: String(getLdtkField(e.fieldInstances, 'id') ?? e.iid ?? `ldtk_b_${i}`),
      x: e.px[0],
      y: e.px[1],
      w: e.width,
      h: e.height,
      district: (getLdtkField(e.fieldInstances, 'district') as DistrictId) ?? 'harbour_row',
      roofColor: String(getLdtkField(e.fieldInstances, 'roofColor') ?? '#1e2730'),
      wallColor: String(getLdtkField(e.fieldInstances, 'wallColor') ?? '#11171d'),
      heightOffset: Number(getLdtkField(e.fieldInstances, 'heightOffset') ?? 16),
      label: getLdtkField(e.fieldInstances, 'label') as string | undefined,
    }));

  const landmarks = allEntities
    .filter((e) => e.__identifier === 'Landmark')
    .map((e, i) => ({
      id: String(getLdtkField(e.fieldInstances, 'id') ?? `ldtk_lm_${i}`),
      name: String(getLdtkField(e.fieldInstances, 'name') ?? `Landmark ${i + 1}`),
      district: (getLdtkField(e.fieldInstances, 'district') as DistrictId) ?? 'harbour_row',
      x: e.px[0],
      y: e.px[1],
    }));

  const vehicleSpawns = allEntities
    .filter((e) => e.__identifier === 'VehicleSpawn')
    .map((e) => ({
      kind: (getLdtkField(e.fieldInstances, 'kind') as VehicleKind) ?? 'rusty_sedan',
      x: e.px[0],
      y: e.px[1],
      angle: Number(getLdtkField(e.fieldInstances, 'angle') ?? 0),
    }));

  return {
    format: 'marina-map-v1',
    version: 1,
    name: level?.identifier || 'LDtk Marina Map',
    width,
    height,
    tileSize: 32,
    seaStartY: Math.round(height * 0.82),
    bayEastX: Math.round(width * 0.89),
    roads,
    buildings,
    landmarks,
    stuntRamps: [],
    filmReels: [],
    laundryLines: [],
    streetLamps: [],
    palmTrees: [],
    vehicleSpawns,
  };
}

// =========================================================================
// VALIDATION & LOADER
// =========================================================================

export function validateMapJson(raw: unknown): MarinaMapData {
  const issues: string[] = [];

  if (!raw || typeof raw !== 'object') {
    throw new MapValidationError(['Map JSON must be a non-null object']);
  }

  let candidate = raw as Record<string, unknown>;

  // Auto-adapt Tiled or LDtk exports into MarinaMapData before validation
  if (candidate.type === 'map' && Array.isArray(candidate.layers)) {
    candidate = convertTiledToMarina(candidate as unknown as TiledMapJson);
  } else if (Array.isArray(candidate.levels) && candidate.format !== 'marina-map-v1') {
    candidate = convertLdtkToMarina(candidate as unknown as LdtkProjectJson);
  }

  if (candidate.format !== 'marina-map-v1') {
    issues.push(`Unsupported map format: ${String(candidate.format)}`);
  }
  if (!isFiniteNum(candidate.width) || candidate.width <= 0) {
    issues.push('width must be a positive number');
  }
  if (!isFiniteNum(candidate.height) || candidate.height <= 0) {
    issues.push('height must be a positive number');
  }
  if (!isFiniteNum(candidate.seaStartY) || candidate.seaStartY <= 0) {
    issues.push('seaStartY must be a positive number');
  }
  if (!isFiniteNum(candidate.bayEastX) || candidate.bayEastX <= 0) {
    issues.push('bayEastX must be a positive number');
  }

  if (!Array.isArray(candidate.roads)) {
    issues.push('roads must be an array');
  } else {
    candidate.roads.forEach((r, idx) => {
      const road = r as Record<string, unknown>;
      if (
        !road ||
        !isFiniteNum(road.x) ||
        !isFiniteNum(road.y) ||
        !isFiniteNum(road.w) ||
        road.w <= 0 ||
        !isFiniteNum(road.h) ||
        road.h <= 0 ||
        (road.orientation !== 'h' && road.orientation !== 'v')
      ) {
        issues.push(`roads[${idx}] has invalid geometry or orientation`);
      }
    });
  }

  const buildingIds = new Set<string>();
  if (!Array.isArray(candidate.buildings)) {
    issues.push('buildings must be an array');
  } else {
    candidate.buildings.forEach((b, idx) => {
      const bld = b as Record<string, unknown>;
      if (
        !bld ||
        typeof bld.id !== 'string' ||
        bld.id.length === 0 ||
        !isFiniteNum(bld.x) ||
        !isFiniteNum(bld.y) ||
        !isFiniteNum(bld.w) ||
        bld.w <= 0 ||
        !isFiniteNum(bld.h) ||
        bld.h <= 0 ||
        !isDistrict(bld.district)
      ) {
        issues.push(`buildings[${idx}] has invalid id, dimensions, or district`);
      } else {
        if (buildingIds.has(bld.id)) {
          issues.push(`Duplicate building id "${bld.id}"`);
        }
        buildingIds.add(bld.id);
      }
    });
  }

  const landmarkIds = new Set<string>();
  if (!Array.isArray(candidate.landmarks)) {
    issues.push('landmarks must be an array');
  } else {
    candidate.landmarks.forEach((lm, idx) => {
      const marker = lm as Record<string, unknown>;
      if (
        !marker ||
        typeof marker.id !== 'string' ||
        marker.id.length === 0 ||
        typeof marker.name !== 'string' ||
        !isFiniteNum(marker.x) ||
        !isFiniteNum(marker.y) ||
        !isDistrict(marker.district)
      ) {
        issues.push(`landmarks[${idx}] has invalid fields`);
      } else {
        if (landmarkIds.has(marker.id)) {
          issues.push(`Duplicate landmark id "${marker.id}"`);
        }
        landmarkIds.add(marker.id);
      }
    });
  }

  if (!Array.isArray(candidate.vehicleSpawns)) {
    issues.push('vehicleSpawns must be an array');
  } else {
    candidate.vehicleSpawns.forEach((sp, idx) => {
      const spawn = sp as Record<string, unknown>;
      if (
        !spawn ||
        !isVehicleKind(spawn.kind) ||
        !isFiniteNum(spawn.x) ||
        !isFiniteNum(spawn.y) ||
        !isFiniteNum(spawn.angle)
      ) {
        issues.push(`vehicleSpawns[${idx}] has invalid vehicle kind or coordinates`);
      }
    });
  }

  if (issues.length > 0) {
    throw new MapValidationError(issues);
  }

  return {
    format: 'marina-map-v1',
    version: isFiniteNum(candidate.version) ? candidate.version : 1,
    name: typeof candidate.name === 'string' ? candidate.name : 'Marina Coast',
    width: candidate.width as number,
    height: candidate.height as number,
    tileSize: isFiniteNum(candidate.tileSize) ? candidate.tileSize : 32,
    seaStartY: candidate.seaStartY as number,
    bayEastX: candidate.bayEastX as number,
    districtSplitX: isFiniteNum(candidate.districtSplitX)
      ? candidate.districtSplitX
      : Math.round((candidate.width as number) * 0.48),
    districtSplitY: isFiniteNum(candidate.districtSplitY)
      ? candidate.districtSplitY
      : Math.round((candidate.height as number) * 0.47),
    roads: candidate.roads as RoadSegment[],
    buildings: candidate.buildings as BuildingRect[],
    landmarks: candidate.landmarks as LandmarkMarker[],
    shops: Array.isArray(candidate.shops)
      ? (candidate.shops as Array<Partial<ShopEntrance> & Record<string, unknown>>).map((s) => {
          const color = typeof s.color === 'string' ? s.color : typeof s.accent === 'string' ? s.accent : '#00e5ff';
          const accent = typeof s.accent === 'string' ? s.accent : color;
          const radius = typeof s.radius === 'number' && Number.isFinite(s.radius) ? s.radius : 86;
          return {
            id: String(s.id ?? 'shop'),
            kind: (s.kind as ShopEntrance['kind']) ?? 'safehouse',
            name: String(s.name ?? 'Shop'),
            subtitle: String(s.subtitle ?? ''),
            district: (s.district as DistrictId) ?? 'harbour_row',
            x: Number(s.x ?? 0),
            y: Number(s.y ?? 0),
            color,
            accent,
            radius,
          };
        })
      : [],
    stuntRamps: Array.isArray(candidate.stuntRamps) ? (candidate.stuntRamps as StuntRamp[]) : [],
    filmReels: Array.isArray(candidate.filmReels) ? (candidate.filmReels as FilmReelSpot[]) : [],
    laundryLines: Array.isArray(candidate.laundryLines) ? (candidate.laundryLines as LaundryLine[]) : [],
    streetLamps: Array.isArray(candidate.streetLamps) ? (candidate.streetLamps as StreetLamp[]) : [],
    palmTrees: Array.isArray(candidate.palmTrees) ? (candidate.palmTrees as PalmTreeSpot[]) : [],
    vehicleSpawns: candidate.vehicleSpawns as VehicleSpawnPoint[],
  };
}

/**
 * Loads, validates, and indexes a Marina map JSON (native, Tiled, or LDtk) into a SpatialHashGrid.
 */
export function loadMarinaMap(raw: unknown, gridCellSize = 256): LoadedMarinaMap {
  const data = validateMapJson(raw);
  const landmarksById: Record<string, LandmarkMarker> = {};
  for (const lm of data.landmarks) {
    landmarksById[lm.id] = lm;
  }

  const buildingGrid = new SpatialHashGrid<BuildingRect>(gridCellSize);
  buildingGrid.insertAll(data.buildings);

  return {
    ...data,
    landmarksById,
    buildingGrid,
  };
}
```

### `src/game/missions.ts` (1749 lines)

```ts
import { MissionData } from './types';

export const MAIN_MISSIONS: MissionData[] = [
  // =========================================================
  // ACT 1 – RELEASED (Harbour Row)
  // =========================================================
  {
    id: 'm01_gate_open',
    number: 1,
    act: 1,
    title: 'Gate Open',
    subtitle: 'Act 1 · Released · Harbour Row',
    district: 'harbour_row',
    startMarker: 'prison_gate',
    timeOfDay: 'dawn',
    introCutscene: [
      {
        speaker: 'guard',
        speakerName: 'PRISON GUARD',
        expression: 'neutral',
        stageDirection: 'Central Prison, dawn. Monsoon rain is just starting.',
        text: 'Devaraj. Sign here. Try not to come back.',
        cameraTarget: 'prison_gate',
        transition: 'fade',
        actorMoves: [
          {
            actorId: 'guard',
            name: 'Prison Guard',
            role: 'police',
            shirtColor: '#38bdf8',
            fromOffset: { x: -45, y: -12 },
            toOffset: { x: -24, y: -12 },
            speed: 55,
          },
          {
            actorId: 'kai_cs',
            name: 'Kai Devaraj',
            role: 'ally',
            shirtColor: '#00e5ff',
            fromOffset: { x: -72, y: 14 },
            toOffset: { x: -8, y: 14 },
            speed: 75,
          },
        ],
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: 'Six years, and you never changed the line.',
        cameraTarget: 'prison_gate',
        cameraOffset: { x: 18, y: 6 },
      },
      {
        speaker: 'guard',
        speakerName: 'PRISON GUARD',
        expression: 'warm',
        text: 'Why would I? It still works.',
      },
      {
        speaker: 'gears',
        speakerName: 'GOPAL "GEARS"',
        expression: 'warm',
        stageDirection: 'The gate opens. A car horn blares. Gears leans out of a rusty sedan.',
        text: "Kai! You got thin, machan. Don't worry, I have food and a car.",
        cameraTarget: 'prison_gate',
        cameraOffset: { x: 64, y: 20 },
        screenShake: 5,
        actorMoves: [
          {
            actorId: 'gears_cs',
            name: 'Gopal "Gears"',
            role: 'ally',
            shirtColor: '#ff9e3d',
            fromOffset: { x: 145, y: 24 },
            toOffset: { x: 68, y: 22 },
            speed: 120,
          },
          {
            actorId: 'kai_cs',
            toOffset: { x: 34, y: 18 },
            speed: 85,
          },
        ],
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: 'Does the car work?',
      },
      {
        speaker: 'gears',
        speakerName: 'GOPAL "GEARS"',
        expression: 'warm',
        text: 'Mostly. The brakes are a state of mind.',
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        stageDirection: 'Kai opens the door and slides behind the wheel.',
        text: 'That is not comforting.',
        cameraOffset: { x: 56, y: 16 },
      },
      {
        speaker: 'gears',
        speakerName: 'GOPAL "GEARS"',
        expression: 'warm',
        text: "It is when you think about it. Drive us back to my garage in Harbour Row.",
        cameraTarget: 'gears_garage',
        transition: 'fade',
      },
    ],
    objectives: [
      {
        type: 'ENTER_VEHICLE',
        text: "Walk to Gears' Rusty Sedan and press F to get in",
        targetMarker: 'prison_gate',
        spawnVehicle: 'rusty_sedan',
      },
      {
        type: 'GO_TO',
        text: "Drive carefully to Gears' Garage safehouse in Harbour Row",
        targetMarker: 'gears_garage',
      },
    ],
    rewardCash: 450,
    goldCriteria: {
      description: 'Drive cleanly to the garage in under 90s',
      maxTimeSec: 90,
    },
    nextMissionId: 'm02_static_on_the_line',
  },
  {
    id: 'm02_static_on_the_line',
    number: 2,
    act: 1,
    title: 'Static on the Line',
    subtitle: 'Act 1 · Released · Film Street',
    district: 'film_street',
    startMarker: 'gears_garage',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'gears',
        speakerName: 'GOPAL "GEARS"',
        expression: 'tense',
        text: "Kai, bad news. Meena took a loan to keep Radio Marina 98.4 on air while you were inside. Sharks are at her booth right now.",
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        text: 'Grab me an iron pipe from the bench. Nobody touches my sister.',
      },
    ],
    outroCutscene: [
      {
        speaker: 'meena',
        speakerName: 'MEENA DEVARAJ',
        expression: 'warm',
        text: "Kai... you're really out. I told them I'd pay every rupee, I didn't want you fighting on your first night.",
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: "I took their pistol too. Stay on air, Meena. I'll clear the debt.",
      },
    ],
    objectives: [
      {
        type: 'GO_TO',
        text: 'Race to Radio Marina 98.4 on Film Street',
        targetMarker: 'radio_marina',
      },
      {
        type: 'KILL_TARGET',
        text: 'Clear out the loan sharks harassing Meena outside the station',
        targetMarker: 'radio_marina',
        value: 4,
        enemyGroup: 'loan_sharks',
      },
    ],
    rewardCash: 800,
    unlocksWeapon: 'pipe',
    nextMissionId: 'm03_maharajas_offer',
  },
  {
    id: 'm03_maharajas_offer',
    number: 3,
    act: 1,
    title: "The Maharaja's Offer",
    subtitle: 'Act 1 · Released · Harbour Row',
    district: 'harbour_row',
    startMarker: 'rathnavel_office',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'rathnavel',
        speakerName: 'SELVAM RATHNAVEL',
        expression: 'warm',
        stageDirection: 'The Maharaja sips hot cardamom tea, humming an old 1960s film tune.',
        text: "Karthik. Six years of silence is rare in Marina. Your sister's debt is settled—if you prove your hands still remember the wheel.",
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: "One job to clear Meena's books. What's the cargo?",
      },
      {
        speaker: 'rathnavel',
        speakerName: 'SELVAM RATHNAVEL',
        expression: 'neutral',
        text: 'A hot coupe parked near the Customs Yard. Bring it to Sundari Dock without losing the paint—or the police.',
      },
    ],
    objectives: [
      {
        type: 'ENTER_VEHICLE',
        text: 'Steal the hot Marina GT Turbo near Customs Yard',
        targetMarker: 'smuggle_3',
        spawnVehicle: 'sports_coupe',
        triggerWanted: 2,
      },
      {
        type: 'ESCAPE_WANTED',
        text: 'Shake the Marina Police patrol and cool down your heat',
        targetMarker: 'sundari_dock',
      },
      {
        type: 'DELIVER',
        text: 'Deliver the coupe safely to Sundari Dock No. 4',
        targetMarker: 'sundari_dock',
      },
    ],
    rewardCash: 1200,
    unlocksWeapon: 'pistol',
    nextMissionId: 'm04_protection_chai',
  },
  {
    id: 'm04_protection_chai',
    number: 4,
    act: 1,
    title: 'Protection Chai',
    subtitle: 'Act 1 · Released · Harbour & Bazaar',
    district: 'harbour_row',
    startMarker: 'rathnavel_office',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'rathnavel',
        speakerName: 'SELVAM RATHNAVEL',
        expression: 'neutral',
        text: 'Three shopkeepers are behind on port fees. Visit them, have a cup of chai, and collect what Marina owes.',
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        text: "I'm a driver, not a collector. Keep it civil and I'll bring your envelopes.",
      },
    ],
    objectives: [
      {
        type: 'INTERACT',
        text: 'Collect port dues at Murugan Tea & Provisions (Harbour Row)',
        targetMarker: 'shop_1',
      },
      {
        type: 'INTERACT',
        text: 'Collect port dues at Lakshmi Silk Emporium (Old Town)',
        targetMarker: 'shop_2',
      },
      {
        type: 'INTERACT',
        text: 'Collect port dues at Star Video & Cassettes (Film Street)',
        targetMarker: 'shop_3',
      },
      {
        type: 'DELIVER',
        text: "Return the collection ledger to Rathnavel's Port Office",
        targetMarker: 'rathnavel_office',
      },
    ],
    rewardCash: 1500,
    nextMissionId: 'm05_chai_and_chase',
  },
  {
    id: 'm05_chai_and_chase',
    number: 5,
    act: 1,
    title: 'Chai and Chase',
    subtitle: 'Act 1 · Released · Harbour Row',
    district: 'harbour_row',
    startMarker: 'fish_market',
    timeOfDay: 'monsoon_storm',
    introCutscene: [
      {
        speaker: 'dev',
        speakerName: 'INSPECTOR DEV RAO',
        expression: 'tense',
        stageDirection: 'Blue and red strobe lights slash across the wet fish market awnings.',
        text: "Kai? I heard you were out. Drop the envelope—don't make me cuff my oldest friend in the rain.",
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        text: "Inspector Rao now. Fancy badge, Dev. Catch me if your jeep can keep up.",
      },
    ],
    objectives: [
      {
        type: 'ESCAPE_WANTED',
        text: "Evade Inspector Dev's police dragnet across Harbour Row",
        targetMarker: 'gears_garage',
        triggerWanted: 3,
      },
      {
        type: 'GO_TO',
        text: "Lay low back at Gears' Garage safehouse",
        targetMarker: 'gears_garage',
      },
    ],
    rewardCash: 1800,
    nextMissionId: 'm06_premiere_night',
  },

  // =========================================================
  // ACT 2 – RISING (Film Street, Old Town)
  // =========================================================
  {
    id: 'm06_premiere_night',
    number: 6,
    act: 2,
    title: 'Premiere Night',
    subtitle: 'Act 2 · Rising · Film Street',
    district: 'film_street',
    startMarker: 'regal_cinema',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'rathnavel',
        speakerName: 'SELVAM RATHNAVEL',
        expression: 'warm',
        text: "Zafar's men are laundering ticket receipts at the Regal Cinema premiere. Empty their box office—and remember the projection room layout.",
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: 'Neon crowds and a quick exit. My kind of show.',
      },
    ],
    objectives: [
      {
        type: 'STEALTH',
        text: "Sneak past Zafar's ushers to the Regal Cinema box office",
        targetMarker: 'regal_cinema',
        value: 3,
        failOnSpotted: false,
        triggerWanted: 2,
      },
      {
        type: 'KILL_TARGET',
        text: "Fight off Zafar's security crew outside the Regal marquee",
        targetMarker: 'regal_cinema',
        value: 5,
        enemyGroup: 'zafar_gang',
        triggerWanted: 2,
        checkpoint: true,
      },
      {
        type: 'DELIVER',
        text: "Bring the box-office takings back to Gears' Garage",
        targetMarker: 'gears_garage',
      },
    ],
    rewardCash: 2200,
    goldCriteria: {
      description: 'Infiltrate undetected & escape under 140s',
      noSpotted: true,
      maxTimeSec: 140,
    },
    nextMissionId: 'm07_gears_masterpiece',
  },
  {
    id: 'm07_gears_masterpiece',
    number: 7,
    act: 2,
    title: "Gears' Masterpiece",
    subtitle: 'Act 2 · Rising · Old Town',
    district: 'old_town',
    startMarker: 'gears_garage',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'gears',
        speakerName: 'GOPAL "GEARS"',
        expression: 'warm',
        text: "Listen to her engine, Kai—she whispers to me! Kovil's rival garage stole a Japanese twin-turbo manifold. Bring it here and I'll build you a rocket.",
      },
    ],
    objectives: [
      {
        type: 'GO_TO',
        text: 'Head to Kovil Rival Garage in east Old Town',
        targetMarker: 'rival_garage',
      },
      {
        type: 'KILL_TARGET',
        text: 'Clear the rival mechanics guarding the turbo prototype',
        targetMarker: 'rival_garage',
        value: 4,
        enemyGroup: 'zafar_gang',
      },
      {
        type: 'ENTER_VEHICLE',
        text: 'Take the tuned Marina GT Turbo out of the bay',
        targetMarker: 'rival_garage',
        spawnVehicle: 'sports_coupe',
      },
      {
        type: 'DELIVER',
        text: "Deliver the prototype vehicle to Gears' Garage",
        targetMarker: 'gears_garage',
      },
    ],
    rewardCash: 2500,
    nextMissionId: 'm08_neon_lotus',
  },
  {
    id: 'm08_neon_lotus',
    number: 8,
    act: 2,
    title: 'Neon Lotus',
    subtitle: 'Act 2 · Rising · Film Street',
    district: 'film_street',
    startMarker: 'neon_lotus',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'rosie',
        speakerName: "ROSIE D'SOUZA",
        expression: 'tense',
        stageDirection: 'Hot pink strobe lights flicker over rain-slicked steps at the Neon Lotus.',
        text: "Well, look what the tide washed out of Central Prison. Kai Devaraj. You picked a lousy night for a drink—Zafar's boys are hitting my club.",
        cameraTarget: 'neon_lotus',
        transition: 'fade',
        screenShake: 7,
        actorMoves: [
          {
            actorId: 'rosie_cs',
            name: "Rosie D'Souza",
            role: 'ally',
            shirtColor: '#ff2e88',
            fromOffset: { x: -30, y: -20 },
            toOffset: { x: 8, y: -12 },
            speed: 80,
          },
          {
            actorId: 'raider_cs',
            name: 'Zafar Raider',
            role: 'enemy',
            shirtColor: '#ff9e3d',
            fromOffset: { x: 180, y: 40 },
            toOffset: { x: 96, y: 20 },
            speed: 130,
          },
        ],
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: "Still owe you a favour from '81, Rosie. Stay behind the bar.",
        cameraTarget: 'neon_lotus',
        cameraOffset: { x: 35, y: 12 },
      },
    ],
    outroCutscene: [
      {
        speaker: 'rosie',
        speakerName: "ROSIE D'SOUZA",
        expression: 'warm',
        text: "You haven't lost a step, Kai. Just watch your back around Rathnavel. Not everyone who drinks tea is a saint.",
      },
    ],
    objectives: [
      {
        type: 'DEFEND_WAVES',
        text: "Hold Neon Lotus against 3 waves of Zafar's raiders & bruisers",
        targetMarker: 'neon_lotus',
        waves: 3,
        value: 3,
        enemyGroup: 'zafar_gang',
      },
    ],
    rewardCash: 2800,
    unlocksWeapon: 'smg',
    goldCriteria: {
      description: 'Repel all 3 waves with 60%+ HP remaining',
      minHpPct: 0.6,
    },
    nextMissionId: 'm09_marina_midnight',
  },
  {
    id: 'm09_marina_midnight',
    number: 9,
    act: 2,
    title: 'Marina Midnight',
    subtitle: 'Act 2 · Rising · Sea-Front Circuit',
    district: 'marina_hills',
    startMarker: 'seafront_start',
    timeOfDay: 'monsoon_storm',
    introCutscene: [
      {
        speaker: 'gears',
        speakerName: 'GOPAL "GEARS"',
        expression: 'warm',
        text: "Midnight street race along the Marina Promenade! Rain's pouring, neon's blinding, and half of Film Street bet against us. Show them why you're king of the drift.",
      },
    ],
    objectives: [
      {
        type: 'ENTER_VEHICLE',
        text: 'Get into your tuned Marina GT Turbo at the sea-front grid',
        targetMarker: 'seafront_start',
        spawnVehicle: 'sports_coupe',
      },
      {
        type: 'RACE_CHECKPOINTS',
        text: 'Complete the Marina Midnight street race before the timer expires',
        targetMarker: 'race_cp1',
        waypoints: ['race_cp1', 'race_cp2', 'race_cp3', 'race_cp4', 'race_finish'],
        timeLimit: 95,
      },
    ],
    rewardCash: 3200,
    nextMissionId: 'm10_smoke_over_old_town',
  },
  {
    id: 'm10_smoke_over_old_town',
    number: 10,
    act: 2,
    title: 'Smoke Over Old Town',
    subtitle: 'Act 2 · Rising · Old Town',
    district: 'old_town',
    startMarker: 'zafar_warehouse',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'rathnavel',
        speakerName: 'SELVAM RATHNAVEL',
        expression: 'neutral',
        text: 'Zafar thinks the bazaar belongs to him. Torch his spice warehouse in Old Town and escape before the district erupts.',
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: "Neutralize Zafar's guards outside the Old Town warehouse",
        targetMarker: 'zafar_warehouse',
        value: 5,
        enemyGroup: 'zafar_gang',
      },
      {
        type: 'INTERACT',
        text: 'Plant incendiary charges at the smuggled crates',
        targetMarker: 'zafar_warehouse',
        triggerWanted: 3,
      },
      {
        type: 'ESCAPE_WANTED',
        text: 'Escape the burning Old Town district and lose the heat',
        targetMarker: 'gears_garage',
      },
    ],
    rewardCash: 3600,
    unlocksWeapon: 'molotov',
    goldCriteria: {
      description: 'Torch the warehouse & lose heat under 130s',
      maxTimeSec: 130,
    },
    nextMissionId: 'm11_gold_convoy',
  },

  // =========================================================
  // ACT 3 – CRACKS (Port, Industrial)
  // =========================================================
  {
    id: 'm11_gold_convoy',
    number: 11,
    act: 3,
    title: 'The Gold Convoy',
    subtitle: 'Act 3 · Cracks · Marina Cliff Highway',
    district: 'marina_hills',
    startMarker: 'highway_convoy',
    timeOfDay: 'monsoon_storm',
    introCutscene: [
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        stageDirection: 'Rain pounds the windshield. Flashbacks of 1981 Sundari Dock strobe in his mind.',
        text: 'Another gold shipment. Same route, same rain, same setup as six years ago. Something feels wrong.',
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: 'Ambush the escort crew at the Cliff Highway Overpass',
        targetMarker: 'highway_convoy',
        value: 5,
        enemyGroup: 'rathnavel_guards',
      },
      {
        type: 'ENTER_VEHICLE',
        text: 'Hijack the Sundari Gold Convoy truck',
        targetMarker: 'highway_convoy',
        spawnVehicle: 'gold_truck',
        triggerWanted: 3,
        checkpoint: true,
      },
      {
        type: 'DELIVER',
        text: 'Drive the gold truck down to Sundari Dock No. 4',
        targetMarker: 'sundari_dock',
      },
    ],
    rewardCash: 4200,
    unlocksWeapon: 'shotgun',
    goldCriteria: {
      description: 'Deliver the gold convoy with 55%+ HP',
      minHpPct: 0.55,
    },
    nextMissionId: 'm12_moonlight_crossing',
  },
  {
    id: 'm12_moonlight_crossing',
    number: 12,
    act: 3,
    title: 'Moonlight Crossing',
    subtitle: 'Act 3 · Cracks · Marina Bay Speedboat Run',
    district: 'harbour_row',
    startMarker: 'sundari_dock',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: 'Smuggler speedboat is moored off the Sundari seawall. Ferry the night crates across all three bay buoys before the coast guard curfew.',
      },
    ],
    objectives: [
      {
        type: 'ENTER_VEHICLE',
        text: 'Step to the Sundari Dock edge and press F to board the Speedboat',
        targetMarker: 'sundari_pier_water',
        spawnVehicle: 'speedboat',
      },
      {
        type: 'TIMED_MULTI_DELIVERY',
        text: 'Ferry cargo across all 3 Marina Bay buoys before the timer runs out',
        targetMarker: 'bay_buoy_1',
        waypoints: ['bay_buoy_1', 'lighthouse_dock_water', 'bay_east_cove'],
        timeLimit: 95,
        checkpoint: true,
      },
    ],
    rewardCash: 4000,
    goldCriteria: {
      description: 'Complete the bay speedboat crossing under 70s',
      maxTimeSec: 70,
    },
    nextMissionId: 'm13_the_photograph',
  },
  {
    id: 'm13_the_photograph',
    number: 13,
    act: 3,
    title: 'The Photograph',
    subtitle: 'Act 3 · Cracks · Harbour Row',
    district: 'harbour_row',
    startMarker: 'rathnavel_office',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'rosie',
        speakerName: "ROSIE D'SOUZA",
        expression: 'tense',
        text: "You want to know who really sold out the '81 heist? Break into Rathnavel's port office while he's dining with Naidu.",
      },
    ],
    outroCutscene: [
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        stageDirection: 'Kai stares at a faded Polaroid: Inspector Dev and Rathnavel shaking hands, dated one week before the 1981 ambush.',
        text: 'Dev... before Sundari Dock. Six years in a cell, and it was you.',
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: "Take out the watchmen guarding Rathnavel's Port Office",
        targetMarker: 'rathnavel_office',
        value: 4,
        enemyGroup: 'rathnavel_guards',
      },
      {
        type: 'INTERACT',
        text: "Search Rathnavel's desk safe for the 1981 files",
        targetMarker: 'rathnavel_office',
        triggerWanted: 2,
      },
      {
        type: 'ESCAPE_WANTED',
        text: 'Slip out of Harbour Row before security locks the docks',
        targetMarker: 'film_rooftops',
      },
    ],
    rewardCash: 4500,
    nextMissionId: 'm14_rooftop_confession',
  },
  {
    id: 'm14_rooftop_confession',
    number: 14,
    act: 3,
    title: 'Rooftop Confession',
    subtitle: 'Act 3 · Cracks · Film Street',
    district: 'film_street',
    startMarker: 'film_rooftops',
    timeOfDay: 'monsoon_storm',
    introCutscene: [
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        stageDirection: 'Film Street neon alley, night, rain sizzling on buzzing signs.',
        text: "Six years, Dev. You couldn't write once?",
        cameraTarget: 'film_rooftops',
        transition: 'fade',
        actorMoves: [
          {
            actorId: 'kai_r',
            name: 'Kai Devaraj',
            role: 'ally',
            shirtColor: '#00e5ff',
            fromOffset: { x: -90, y: 0 },
            toOffset: { x: -22, y: 0 },
            speed: 95,
          },
          {
            actorId: 'dev_r',
            name: 'Inspector Dev',
            role: 'police',
            shirtColor: '#38bdf8',
            fromOffset: { x: 42, y: 0 },
            toOffset: { x: 36, y: 0 },
            speed: 60,
          },
        ],
      },
      {
        speaker: 'dev',
        speakerName: 'INSPECTOR DEV RAO',
        expression: 'tense',
        text: 'I wrote. I burned every letter. What would I say?',
        cameraOffset: { x: 26, y: -8 },
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        text: 'The truth, for a start.',
      },
      {
        speaker: 'dev',
        speakerName: 'INSPECTOR DEV RAO',
        expression: 'tense',
        stageDirection: 'A beat. Sirens echo in the distance.',
        text: 'The truth would have killed you faster than prison. You think this started with me? It started with a cup of tea.',
        screenShake: 5,
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        text: 'Rathnavel.',
        transition: 'flash',
      },
      {
        speaker: 'dev',
        speakerName: 'INSPECTOR DEV RAO',
        expression: 'tense',
        stageDirection: 'Sirens erupt below. Dev bolts down the neon alley.',
        text: 'He owns us both, Kai. He just lets us think we are free.',
        cameraTarget: 'regal_cinema',
        screenShake: 8,
        actorMoves: [
          {
            actorId: 'dev_r',
            toOffset: { x: 185, y: 24 },
            speed: 175,
          },
        ],
      },
    ],
    objectives: [
      {
        type: 'FOLLOW',
        text: 'Tail Inspector Dev across Film Street—do not lose him in the rain!',
        targetMarker: 'neon_lotus',
        waypoints: ['regal_cinema', 'neon_lotus'],
        vipName: 'Inspector Dev',
        followMaxDist: 580,
        triggerWanted: 2,
      },
      {
        type: 'ESCAPE_WANTED',
        text: 'Dev vanished into the rain—shake the responding squad cars',
        targetMarker: 'radio_marina',
        checkpoint: true,
      },
    ],
    rewardCash: 4800,
    goldCriteria: {
      description: 'Keep up with Dev & clear police heat under 125s',
      maxTimeSec: 125,
    },
    nextMissionId: 'm15_dead_air',
  },
  {
    id: 'm15_dead_air',
    number: 15,
    act: 3,
    title: 'Dead Air',
    subtitle: 'Act 3 · Cracks · Radio Marina 98.4',
    district: 'film_street',
    startMarker: 'radio_marina',
    timeOfDay: 'monsoon_storm',
    introCutscene: [
      {
        speaker: 'meena',
        speakerName: 'MEENA DEVARAJ',
        expression: 'tense',
        stageDirection: 'Static cracks across Radio Marina 98.4. Glass shatters in the booth.',
        text: "Kai! If you're listening—Rathnavel's men are storming the station! They're shutting down the transmitter!",
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        text: 'Lock the studio door, Meena! Five seconds!',
      },
    ],
    outroCutscene: [
      {
        speaker: 'gears',
        speakerName: 'GOPAL "GEARS"',
        expression: 'tense',
        text: "Meena's hurt, Kai—grazed shoulder, nothing fatal. I'm taking her into hiding by the old coast road. Rathnavel crossed the line.",
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        text: "Then it's war. Tell Zafar Bhai I want to talk.",
      },
    ],
    objectives: [
      {
        type: 'DEFEND_WAVES',
        text: "Defend Radio Marina 98.4 against 3 waves of Rathnavel's hit squad",
        targetMarker: 'radio_marina',
        waves: 3,
        value: 3,
        enemyGroup: 'rathnavel_guards',
      },
      {
        type: 'ESCORT',
        text: "Escort injured Meena safely out to Gears' Garage safehouse",
        targetMarker: 'gears_garage',
        vipName: 'Meena Devaraj',
        value: 3,
        enemyGroup: 'rathnavel_guards',
        checkpoint: true,
      },
    ],
    rewardCash: 5500,
    goldCriteria: {
      description: 'Defend Radio Marina & escort Meena with 55%+ HP',
      minHpPct: 0.55,
    },
    nextMissionId: 'm16_strange_bedfellows',
  },

  // =========================================================
  // ACT 4 – WAR (Old Town, Marina Hills)
  // =========================================================
  {
    id: 'm16_strange_bedfellows',
    number: 16,
    act: 4,
    title: 'Strange Bedfellows',
    subtitle: 'Act 4 · War · Old Town',
    district: 'old_town',
    startMarker: 'zafar_fort',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'zafar',
        speakerName: 'ZAFAR BHAI',
        expression: 'tense',
        text: 'You burned my spice warehouse, Devaraj, and now you walk into my fort asking for a truce. Give me one reason.',
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: "Rathnavel's buying the whole port. Smash his smuggling lines with me, and Old Town stays yours.",
      },
      {
        speaker: 'zafar',
        speakerName: 'ZAFAR BHAI',
        expression: 'warm',
        text: 'Bold. Prove you mean it—clear the Maharaja’s scouts outside my gates first.',
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: "Eliminate Rathnavel's ambush squad outside Zafar's Fort",
        targetMarker: 'zafar_fort',
        value: 6,
        enemyGroup: 'rathnavel_guards',
        withAllies: true,
      },
      {
        type: 'INTERACT',
        text: 'Seal the truce with Zafar Bhai at the fort courtyard',
        targetMarker: 'zafar_fort',
      },
    ],
    rewardCash: 6000,
    nextMissionId: 'm17_armoured_hearts',
  },
  {
    id: 'm17_armoured_hearts',
    number: 17,
    act: 4,
    title: 'Armoured Hearts',
    subtitle: 'Act 4 · War · Marina Hills',
    district: 'marina_hills',
    startMarker: 'police_depot',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'gears',
        speakerName: 'GOPAL "GEARS"',
        expression: 'warm',
        text: "If we're hitting Rathnavel's docks, a sedan won't cut it. Steal the armoured rig from Naidu's police depot and bring it to my lift!",
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: 'Breach the Marina Police Depot perimeter',
        targetMarker: 'police_depot',
        value: 5,
        enemyGroup: 'police',
        triggerWanted: 3,
      },
      {
        type: 'ENTER_VEHICLE',
        text: 'Board the Armoured War Rig inside the depot',
        targetMarker: 'police_depot',
        spawnVehicle: 'armoured_van',
      },
      {
        type: 'DELIVER',
        text: "Smash through roadblocks and deliver the rig to Gears' Garage",
        targetMarker: 'gears_garage',
      },
    ],
    rewardCash: 6500,
    nextMissionId: 'm18_cutting_the_lines',
  },
  {
    id: 'm18_cutting_the_lines',
    number: 18,
    act: 4,
    title: 'Cutting the Lines',
    subtitle: 'Act 4 · War · Harbour & Coast',
    district: 'harbour_row',
    startMarker: 'smuggle_1',
    timeOfDay: 'monsoon_storm',
    introCutscene: [
      {
        speaker: 'zafar',
        speakerName: 'ZAFAR BHAI',
        expression: 'neutral',
        text: 'Three smuggling yards keep Rathnavel rich. Hit all three tonight. Expect the Maharaja to throw every gun he owns at you.',
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: 'Wreck Smuggling Yard 1 at North Pier Container Yard',
        targetMarker: 'smuggle_1',
        value: 4,
        enemyGroup: 'rathnavel_guards',
        triggerWanted: 2,
      },
      {
        type: 'KILL_TARGET',
        text: 'Wreck Smuggling Yard 2 at Customs Bonded Yard',
        targetMarker: 'smuggle_3',
        value: 4,
        enemyGroup: 'rathnavel_guards',
        triggerWanted: 3,
      },
      {
        type: 'KILL_TARGET',
        text: 'Wreck Smuggling Yard 3 at East Cliff Boat Shed',
        targetMarker: 'smuggle_2',
        value: 5,
        enemyGroup: 'rathnavel_guards',
        triggerWanted: 4,
      },
    ],
    rewardCash: 7500,
    unlocksWeapon: 'grenade',
    goldCriteria: {
      description: 'Sabotage all 3 yards with 50%+ HP',
      minHpPct: 0.5,
    },
    nextMissionId: 'm19_commissioners_dinner',
  },
  {
    id: 'm19_commissioners_dinner',
    number: 19,
    act: 4,
    title: "The Commissioner's Dinner",
    subtitle: 'Act 4 · War · Marina Hills Stealth',
    district: 'marina_hills',
    startMarker: 'commissioner_villa',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'naidu',
        speakerName: 'COMMISSIONER NAIDU',
        expression: 'warm',
        stageDirection: "Chandeliers glow inside Naidu's hilltop villa overlooking Marina Bay.",
        text: 'Tell the officers to double the gate watch. Tonight we toast ten years of peace in Marina.',
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: "Time to slip past Naidu's guards, photograph his bribe records, and shatter his alibi.",
      },
    ],
    objectives: [
      {
        type: 'STEALTH',
        text: "Infiltrate Commissioner Naidu's gala unseen—stay out of guard vision cones!",
        targetMarker: 'commissioner_villa',
        value: 4,
        failOnSpotted: true,
      },
      {
        type: 'INTERACT',
        text: 'Photograph the payment records in the villa study (Press F)',
        targetMarker: 'commissioner_villa',
        triggerWanted: 3,
        checkpoint: true,
      },
      {
        type: 'ESCAPE_WANTED',
        text: 'Escape Marina Hills with the evidence intact',
        targetMarker: 'gears_garage',
      },
    ],
    rewardCash: 8000,
    goldCriteria: {
      description: 'Ghost the gala undetected & escape under 140s',
      noSpotted: true,
      maxTimeSec: 140,
    },
    nextMissionId: 'm20_devs_choice',
  },
  {
    id: 'm20_devs_choice',
    number: 20,
    act: 4,
    title: "Dev's Choice",
    subtitle: 'Act 4 · War · Marina Lighthouse',
    district: 'harbour_row',
    startMarker: 'lighthouse',
    timeOfDay: 'monsoon_storm',
    introCutscene: [
      {
        speaker: 'dev',
        speakerName: 'INSPECTOR DEV RAO',
        expression: 'tense',
        stageDirection: 'The lighthouse beam sweeps through sheets of monsoon rain. Gunmen emerge on the pier.',
        text: "Kai—wait! Naidu tapped my line, I didn't bring them! Take cover, I'll hold the pier with you!",
      },
      {
        speaker: 'dev',
        speakerName: 'INSPECTOR DEV RAO',
        expression: 'warm',
        text: 'Listen to me! Rosie escaped in ’81 with the real Ledger—every bribe, every minister, every date. She hid it in the Regal Cinema!',
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: "Fight alongside Dev to survive Rathnavel's lighthouse ambush",
        targetMarker: 'lighthouse',
        value: 7,
        enemyGroup: 'rathnavel_guards',
        withAllies: true,
      },
      {
        type: 'GO_TO',
        text: 'Break out off the pier and head toward Film Street',
        targetMarker: 'gears_garage',
      },
    ],
    rewardCash: 8500,
    nextMissionId: 'm21_regals_last_show',
  },
  {
    id: 'm21_regals_last_show',
    number: 21,
    act: 4,
    title: "The Regal's Last Show",
    subtitle: 'Act 4 · War · Film Street',
    district: 'film_street',
    startMarker: 'regal_cinema',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'rosie',
        speakerName: "ROSIE D'SOUZA",
        expression: 'tense',
        text: "It's in the Regal projection room behind reel four! Rathnavel knows we're coming—grab the Ledger before they burn the cinema down!",
      },
    ],
    objectives: [
      {
        type: 'INTERACT',
        text: 'Retrieve the Ledger from the Regal Cinema projection room (Press F)',
        targetMarker: 'regal_cinema',
      },
      {
        type: 'DEFEND_WAVES',
        text: "Survive 2 siege waves of Rathnavel's enforcers & snipers at the Regal",
        targetMarker: 'regal_cinema',
        waves: 2,
        value: 4,
        enemyGroup: 'rathnavel_guards',
        triggerWanted: 3,
        checkpoint: true,
      },
      {
        type: 'ESCORT',
        text: "Escort Rosie and the Ledger back to Gears' Garage",
        targetMarker: 'gears_garage',
        vipName: "Rosie D'Souza",
        checkpoint: true,
      },
    ],
    rewardCash: 9000,
    goldCriteria: {
      description: 'Survive the Regal siege & escort Rosie with 50%+ HP',
      minHpPct: 0.5,
    },
    nextMissionId: 'm22_ink_and_blood',
  },

  // =========================================================
  // ACT 5 – LAST BROADCAST (Whole City)
  // =========================================================
  {
    id: 'm22_ink_and_blood',
    number: 22,
    act: 5,
    title: 'Ink and Blood',
    subtitle: 'Act 5 · Last Broadcast · Timed Citywide Run',
    district: 'film_street',
    startMarker: 'gears_garage',
    timeOfDay: 'monsoon_storm',
    introCutscene: [
      {
        speaker: 'meena',
        speakerName: 'MEENA DEVARAJ',
        expression: 'tense',
        text: "We copied the Ledger onto three sets of pages. Hit all three newspaper presses in any order before dawn so they can't bury the story!",
      },
    ],
    objectives: [
      {
        type: 'TIMED_MULTI_DELIVERY',
        text: 'Deliver Ledger copies to all 3 newspaper presses before dawn',
        targetMarker: 'press_1',
        waypoints: ['press_1', 'press_2', 'press_3'],
        triggerWanted: 3,
        timeLimit: 145,
      },
    ],
    rewardCash: 10000,
    goldCriteria: {
      description: 'Deliver all 3 Ledger drops in under 95s',
      maxTimeSec: 95,
    },
    nextMissionId: 'm23_port_siege',
  },
  {
    id: 'm23_port_siege',
    number: 23,
    act: 5,
    title: 'Port Siege',
    subtitle: 'Act 5 · Last Broadcast · Sundari Dock Boss',
    district: 'harbour_row',
    startMarker: 'sundari_dock',
    timeOfDay: 'monsoon_storm',
    introCutscene: [
      {
        speaker: 'zafar',
        speakerName: 'ZAFAR BHAI',
        expression: 'tense',
        text: "Rathnavel's Port Captain Varma is loading the gold at Sundari Dock. My fighters are with you, Kai. Break his line!",
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: "Defeat Port Captain Varma and his dock guard alongside Zafar's crew",
        targetMarker: 'sundari_dock',
        value: 8,
        enemyGroup: 'boss_captain',
        withAllies: true,
      },
      {
        type: 'GO_TO',
        text: 'Rathnavel fled down the pier—chase him to the Marina Lighthouse!',
        targetMarker: 'lighthouse',
        checkpoint: true,
      },
    ],
    rewardCash: 12000,
    goldCriteria: {
      description: 'Topple Port Captain Varma with 50%+ HP',
      minHpPct: 0.5,
    },
    nextMissionId: 'm24_the_lighthouse',
  },
  {
    id: 'm24_the_lighthouse',
    number: 24,
    act: 5,
    title: 'The Lighthouse',
    subtitle: 'Act 5 · Last Broadcast · 3-Phase Boss Showdown',
    district: 'harbour_row',
    startMarker: 'lighthouse',
    timeOfDay: 'dawn',
    introCutscene: [
      {
        speaker: 'rathnavel',
        speakerName: 'SELVAM RATHNAVEL',
        expression: 'tense',
        stageDirection: 'First violet light of dawn breaks behind the Lighthouse tower. Waves crash over the pier.',
        text: 'All of Marina fed from my hand, Karthik! You think a pile of paper washes away ten years of power?',
        cameraTarget: 'lighthouse',
        transition: 'fade',
        screenShake: 9,
        actorMoves: [
          {
            actorId: 'rathnavel_cs',
            name: 'Selvam Rathnavel',
            role: 'boss',
            shirtColor: '#ffd166',
            fromOffset: { x: 80, y: -30 },
            toOffset: { x: 40, y: -14 },
            speed: 80,
          },
          {
            actorId: 'dev_cs',
            name: 'Inspector Dev',
            role: 'ally',
            shirtColor: '#38bdf8',
            fromOffset: { x: -75, y: 12 },
            toOffset: { x: -12, y: 4 },
            speed: 140,
          },
        ],
      },
      {
        speaker: 'dev',
        speakerName: 'INSPECTOR DEV RAO',
        expression: 'tense',
        stageDirection: 'Dev steps between Kai and a rifle burst, taking the hit as he drops Rathnavel’s captain.',
        text: "Go, Kai... finish him! Get the Ledger to Meena's mic. Don't let my debt be for nothing...",
        transition: 'flash',
        screenShake: 14,
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        text: "Hang on, Dev. Rathnavel's reign ends right here.",
        cameraTarget: 'lighthouse',
        cameraOffset: { x: 18, y: -6 },
      },
    ],
    outroCutscene: [
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        stageDirection: 'Rathnavel collapses beneath the sweeping beacon. Sirens converge from every corner of Marina.',
        text: "Rest easy, brother. I'm taking the Ledger to Radio Marina.",
        cameraTarget: 'lighthouse',
        transition: 'fade',
        screenShake: 6,
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: 'Defeat Selvam Rathnavel "The Maharaja" across all 3 phases',
        targetMarker: 'lighthouse',
        value: 7,
        enemyGroup: 'boss_rathnavel',
      },
    ],
    rewardCash: 15000,
    goldCriteria: {
      description: 'Defeat The Maharaja in under 125s with 40%+ HP',
      maxTimeSec: 125,
      minHpPct: 0.4,
    },
    nextMissionId: 'm25_last_broadcast',
  },
  {
    id: 'm25_last_broadcast',
    number: 25,
    act: 5,
    title: 'Last Broadcast',
    subtitle: 'Act 5 · Grand Finale · Whole City',
    district: 'film_street',
    startMarker: 'lighthouse',
    timeOfDay: 'sunrise',
    introCutscene: [
      {
        speaker: 'meena',
        speakerName: 'MEENA DEVARAJ',
        expression: 'tense',
        stageDirection: 'Golden sunrise bleeds over Marina Bay. Every police cruiser in the city locks onto Kai.',
        text: "Kai, I'm back at the Radio Marina tower! The transmitter is hot—bring the Ledger before Naidu cuts the power!",
        cameraTarget: 'radio_marina',
        transition: 'fade',
        screenShake: 7,
      },
    ],
    outroCutscene: [
      {
        speaker: 'meena',
        speakerName: 'MEENA DEVARAJ',
        expression: 'warm',
        stageDirection: 'Radio tower, sunrise, the city of Marina glowing behind the glass.',
        text: 'Good morning, Marina. This is Radio Marina 98.4, and tonight there will be no song. Tonight I am going to read you the names of the people who have been selling this city. Every payment, every date, every signature.',
        cameraTarget: 'radio_marina',
        transition: 'fade',
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'warm',
        stageDirection: 'Kai looks out over the sunlit harbour, low to himself.',
        text: 'Say it loud.',
        cameraTarget: 'sundari_dock',
      },
      {
        speaker: 'meena',
        speakerName: 'MEENA DEVARAJ',
        expression: 'warm',
        stageDirection: 'The camera pulls back from the tower to the sunrise over Marina Bay. Sirens fade.',
        text: 'Let us begin.',
        cameraTarget: 'lighthouse',
        transition: 'fade',
      },
    ],
    objectives: [
      {
        type: 'ENTER_VEHICLE',
        text: 'Jump into the Marina GT Turbo waiting on the Lighthouse Pier',
        targetMarker: 'lighthouse',
        spawnVehicle: 'sports_coupe',
        triggerWanted: 5,
      },
      {
        type: 'DELIVER',
        text: 'Survive maximum heat and race across the city to Radio Marina 98.4!',
        targetMarker: 'radio_marina',
        triggerWanted: 5,
      },
    ],
    rewardCash: 25000,
  },
];

// Repeatable Side Activities from GDD Section 6
export const SIDE_MISSIONS: MissionData[] = [
  {
    id: 's01_midnight_taxi',
    number: 101,
    act: 0,
    isSide: true,
    title: 'Midnight Taxi',
    subtitle: 'Side Activity · Pick up & drop off passengers',
    district: 'film_street',
    startMarker: 'neon_lotus',
    introCutscene: [
      {
        speaker: 'gears',
        speakerName: 'DISPATCH RADIO',
        expression: 'warm',
        text: 'Fare waiting outside Neon Lotus: "Just drive me to the docks, bhai—my ship sails before the monsoon hits."',
      },
    ],
    objectives: [
      {
        type: 'ENTER_VEHICLE',
        text: 'Hop into the Midnight Ambassador Taxi',
        targetMarker: 'neon_lotus',
        spawnVehicle: 'taxi',
      },
      {
        type: 'DELIVER',
        text: 'Drop the sailor off at Sundari Dock',
        targetMarker: 'sundari_dock',
        timeLimit: 70,
      },
      {
        type: 'DELIVER',
        text: 'Next fare: Rush a film star from the dock to Regal Cinema',
        targetMarker: 'regal_cinema',
        timeLimit: 75,
      },
    ],
    rewardCash: 900,
  },
  {
    id: 's02_tiffin_run',
    number: 102,
    act: 0,
    isSide: true,
    title: 'Tiffin Run',
    subtitle: 'Side Activity · Timed scooter lunchbox run',
    district: 'old_town',
    startMarker: 'old_town_bazaar',
    introCutscene: [
      {
        speaker: 'shopkeeper',
        speakerName: 'MURUGAN DABBAWALA',
        expression: 'warm',
        text: 'Three hot tiffins ready! Weave through Old Town before the sambar goes cold!',
      },
    ],
    objectives: [
      {
        type: 'ENTER_VEHICLE',
        text: 'Mount the Tiffin Scooter at Old Town Bazaar',
        targetMarker: 'old_town_bazaar',
        spawnVehicle: 'scooter',
      },
      {
        type: 'DELIVER',
        text: 'Deliver hot tiffin #1 to Radio Marina 98.4',
        targetMarker: 'radio_marina',
        timeLimit: 55,
      },
      {
        type: 'DELIVER',
        text: 'Deliver hot tiffin #2 to Gears at Harbour Row',
        targetMarker: 'gears_garage',
        timeLimit: 65,
      },
    ],
    rewardCash: 850,
  },
  {
    id: 's03_beat_cop',
    number: 103,
    act: 0,
    isSide: true,
    title: 'Beat Cop',
    subtitle: 'Side Activity · Vigilante pursuit (+Armour)',
    district: 'marina_hills',
    startMarker: 'police_depot',
    introCutscene: [
      {
        speaker: 'dev',
        speakerName: 'POLICE DISPATCH',
        expression: 'neutral',
        text: 'All units: armed smugglers spotted near Harbour Fish Market. Intercept and neutralize.',
      },
    ],
    objectives: [
      {
        type: 'ENTER_VEHICLE',
        text: 'Take a Marina Police Gypsy from the depot',
        targetMarker: 'police_depot',
        spawnVehicle: 'police_cruiser',
      },
      {
        type: 'KILL_TARGET',
        text: 'Stop the armed smuggling ring at Harbour Fish Market',
        targetMarker: 'fish_market',
        value: 5,
        enemyGroup: 'loan_sharks',
      },
    ],
    rewardCash: 1200,
  },
  {
    id: 's04_ambulance_rush',
    number: 104,
    act: 0,
    isSide: true,
    title: 'Ambulance Rush',
    subtitle: 'Side Activity · Medical rescue against the clock',
    district: 'marina_hills',
    startMarker: 'marina_hospital',
    introCutscene: [
      {
        speaker: 'meena',
        speakerName: 'EMERGENCY DISPATCH',
        expression: 'tense',
        text: 'Dockworker injured at Sundari Dock! Pick him up and get him back to Marina General Hospital fast!',
      },
    ],
    objectives: [
      {
        type: 'GO_TO',
        text: 'Reach the injured dockworker at Sundari Dock',
        targetMarker: 'sundari_dock',
        timeLimit: 50,
      },
      {
        type: 'DELIVER',
        text: 'Rush the patient back to Marina General Hospital',
        targetMarker: 'marina_hospital',
        timeLimit: 55,
      },
    ],
    rewardCash: 1000,
  },
  {
    id: 's05_marina_circuit',
    number: 105,
    act: 0,
    isSide: true,
    title: 'Marina Circuit',
    subtitle: 'Side Activity · Checkpoint time trial',
    district: 'marina_hills',
    startMarker: 'seafront_start',
    introCutscene: [
      {
        speaker: 'gears',
        speakerName: 'GOPAL "GEARS"',
        expression: 'warm',
        text: 'Marina Circuit time trial is open! Five checkpoints across the city—floor it!',
      },
    ],
    objectives: [
      {
        type: 'ENTER_VEHICLE',
        text: 'Take the Marina GT Turbo at the sea-front starting line',
        targetMarker: 'seafront_start',
        spawnVehicle: 'sports_coupe',
      },
      {
        type: 'RACE_CHECKPOINTS',
        text: 'Clear all 5 Marina Circuit checkpoints under 85 seconds',
        targetMarker: 'race_cp1',
        waypoints: ['race_cp1', 'race_cp2', 'race_cp3', 'race_cp4', 'race_finish'],
        timeLimit: 85,
      },
    ],
    rewardCash: 1600,
  },
  {
    id: 's06_bounty_board',
    number: 106,
    act: 0,
    isSide: true,
    title: 'Bounty Board',
    subtitle: 'Side Activity · Hunt marked syndicate targets',
    district: 'old_town',
    startMarker: 'old_town_bazaar',
    introCutscene: [
      {
        speaker: 'rosie',
        speakerName: "ROSIE D'SOUZA",
        expression: 'neutral',
        text: 'A bounty just posted on a syndicate enforcer hiding behind Kovil Garage. Collect it before someone else does.',
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: 'Eliminate the marked enforcer crew near Kovil Garage',
        targetMarker: 'rival_garage',
        value: 5,
        enemyGroup: 'zafar_gang',
      },
    ],
    rewardCash: 1500,
  },
  {
    id: 's07_radio_requests',
    number: 107,
    act: 0,
    isSide: true,
    title: 'Radio Requests',
    subtitle: "Side Activity · Deliver Meena's listener tapes",
    district: 'film_street',
    startMarker: 'radio_marina',
    introCutscene: [
      {
        speaker: 'meena',
        speakerName: 'MEENA DEVARAJ',
        expression: 'warm',
        text: "A listener at Star Video dropped off a rare 1987 dedication cassette for tonight's midnight show. Pick it up for me?",
      },
    ],
    objectives: [
      {
        type: 'INTERACT',
        text: 'Pick up the dedication tape at Star Video & Cassettes',
        targetMarker: 'shop_3',
      },
      {
        type: 'DELIVER',
        text: 'Deliver the tape back to Radio Marina 98.4',
        targetMarker: 'radio_marina',
      },
    ],
    rewardCash: 750,
  },
  {
    id: 's08_bay_smuggler_run',
    number: 108,
    act: 0,
    isSide: true,
    title: 'Marina Bay Boat Run',
    subtitle: 'Side Activity · High-speed speedboat buoy circuit',
    district: 'harbour_row',
    startMarker: 'sundari_dock',
    introCutscene: [
      {
        speaker: 'gears',
        speakerName: 'GOPAL "GEARS"',
        expression: 'warm',
        text: "Tuned the twin outboards on the smuggler speedboat off Sundari Pier! Hit all five Marina Bay buoys before the tide shifts!",
      },
    ],
    objectives: [
      {
        type: 'ENTER_VEHICLE',
        text: 'Board the Sundari Smuggler Speedboat off the dock edge (Press F)',
        targetMarker: 'sundari_pier_water',
        spawnVehicle: 'speedboat',
      },
      {
        type: 'RACE_CHECKPOINTS',
        text: 'Hit all 5 Marina Bay water buoys under 95 seconds',
        targetMarker: 'bay_buoy_1',
        waypoints: [
          'bay_buoy_1',
          'lighthouse_dock_water',
          'bay_buoy_2',
          'bay_east_cove',
          'sundari_pier_water',
        ],
        timeLimit: 95,
      },
    ],
    rewardCash: 1750,
    goldCriteria: {
      description: 'Finish the bay circuit under 65 seconds',
      maxTimeSec: 65,
    },
  },
  {
    id: 's09_loan_collection',
    number: 109,
    act: 0,
    isSide: true,
    title: 'Loan Collection',
    subtitle: "Side Activity · Collect overdue tabs for Gears & Rosie",
    district: 'harbour_row',
    startMarker: 'gears_garage',
    introCutscene: [
      {
        speaker: 'rosie',
        speakerName: "ROSIE D'SOUZA",
        expression: 'neutral',
        text: "Three slow payers owe Gears and me on repair tabs and Neon Lotus credit. Collect all three envelopes before closing—and expect trouble at the fish market.",
      },
    ],
    objectives: [
      {
        type: 'TIMED_MULTI_DELIVERY',
        text: 'Collect all 3 overdue loan envelopes across Marina before closing',
        targetMarker: 'shop_1',
        waypoints: ['shop_1', 'shop_2', 'shop_3'],
        timeLimit: 120,
      },
      {
        type: 'KILL_TARGET',
        text: 'Rough up the rival bruisers trying to jump your collection at Fish Market',
        targetMarker: 'fish_market',
        value: 4,
        enemyGroup: 'loan_sharks',
        checkpoint: true,
      },
    ],
    rewardCash: 1850,
    goldCriteria: {
      description: 'Finish collections & clear the ambush under 105s',
      maxTimeSec: 105,
    },
  },
];

export const ALL_MISSIONS: MissionData[] = [...MAIN_MISSIONS, ...SIDE_MISSIONS];
```

### `src/game/pool.ts` (47 lines)

```ts
/**
 * Generic object pool used to recycle high-churn simulation entities
 * (ambient traffic vehicles and pedestrians) and keep GC pressure flat.
 */
export class EntityPool<T> {
  private readonly freeList: T[] = [];
  private _allocatedCount = 0;
  private _reusedCount = 0;

  constructor(
    private readonly factory: () => T,
    private readonly maxCapacity = 128
  ) {}

  public acquire(): T {
    const recycled = this.freeList.pop();
    if (recycled !== undefined) {
      this._reusedCount++;
      return recycled;
    }
    this._allocatedCount++;
    return this.factory();
  }

  public release(item: T): void {
    if (this.freeList.length < this.maxCapacity) {
      this.freeList.push(item);
    }
  }

  public clear(): void {
    this.freeList.length = 0;
  }

  public get size(): number {
    return this.freeList.length;
  }

  public get allocatedCount(): number {
    return this._allocatedCount;
  }

  public get reusedCount(): number {
    return this._reusedCount;
  }
}
```

### `src/game/render/canvas2dRenderer.ts` (991 lines)

```ts
import {
  LoadedAtlas,
  angleToCardinal,
  resolveCharacterFrame,
  resolveVehicleFrame,
} from '../assets';
import {
  NpcEntity,
  RenderWorldState,
  VehicleEntity,
  lerp,
  lerpAngle,
} from '../simTypes';
import { BuildingRect, DistrictId } from '../types';
import {
  BAY_EAST_X,
  BUILDINGS,
  DISTRICT_SPLIT_X,
  DISTRICT_SPLIT_Y,
  FILM_REELS,
  LANDMARKS,
  LAUNDRY_LINES,
  PALM_TREES,
  ROADS,
  SEA_START_Y,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../worldData';
import { renderEnvironmentAmbient, renderLightingLayer } from './lighting';
import { Renderer, ViewportSize } from './renderer';

export class Canvas2DRenderer implements Renderer {
  public readonly kind = 'canvas2d' as const;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly atlas: LoadedAtlas | null;
  private readonly patterns = new Map<string, CanvasPattern | null>();
  private viewW = 1280;
  private viewH = 720;

  constructor(canvas: HTMLCanvasElement, atlas?: LoadedAtlas) {
    this.canvas = canvas;
    this.atlas = atlas ?? null;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not initialize Canvas 2D context');
    }
    this.ctx = context;
    this.ctx.imageSmoothingEnabled = false;
    if (this.atlas) {
      this.prebakeTilePatterns();
    }
  }

  private prebakeTilePatterns(): void {
    if (!this.atlas) return;
    const tileKeys = [
      'tile_water_0',
      'tile_water_1',
      'tile_road_h',
      'tile_road_v',
      'tile_road_plain',
      'tile_ground_harbour_row',
      'tile_ground_old_town',
      'tile_ground_film_street',
      'tile_ground_marina_hills',
      'tile_roof_harbour_row',
      'tile_roof_old_town',
      'tile_roof_film_street',
      'tile_roof_marina_hills',
      'tile_seawall',
    ];
    for (const key of tileKeys) {
      const entry = this.atlas.descriptor.frames[key];
      if (!entry) continue;
      const tileCanvas = document.createElement('canvas');
      tileCanvas.width = entry.frame.w;
      tileCanvas.height = entry.frame.h;
      const tctx = tileCanvas.getContext('2d');
      if (!tctx) continue;
      tctx.imageSmoothingEnabled = false;
      tctx.drawImage(
        this.atlas.source,
        entry.frame.x,
        entry.frame.y,
        entry.frame.w,
        entry.frame.h,
        0,
        0,
        entry.frame.w,
        entry.frame.h
      );
      this.patterns.set(key, this.ctx.createPattern(tileCanvas, 'repeat'));
    }
  }

  private drawSprite(
    ctx: CanvasRenderingContext2D,
    frameName: string,
    cx: number,
    cy: number,
    scaleX = 1,
    scaleY = 1,
    rotation = 0
  ): boolean {
    if (!this.atlas) return false;
    const entry = this.atlas.descriptor.frames[frameName];
    if (!entry) return false;
    const { x, y, w, h } = entry.frame;
    ctx.save();
    ctx.translate(cx, cy);
    if (rotation !== 0) ctx.rotate(rotation);
    if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.atlas.source, x, y, w, h, -w / 2, -h / 2, w, h);
    ctx.restore();
    return true;
  }

  public resize(width: number, height: number, dpr: number): void {
    this.viewW = Math.max(320, Math.floor(width));
    this.viewH = Math.max(240, Math.floor(height));
    this.canvas.width = Math.floor(this.viewW * dpr);
    this.canvas.height = Math.floor(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.ctx.imageSmoothingEnabled = false;
  }

  public getViewportSize(): ViewportSize {
    return { width: this.viewW, height: this.viewH };
  }

  public dispose(): void {
    this.patterns.clear();
  }

  public render(state: RenderWorldState, alpha: number): void {
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;
    const t = Math.max(0, Math.min(1, alpha));

    ctx.fillStyle = '#040a11';
    ctx.fillRect(0, 0, w, h);

    // Deterministic sinusoidal camera shake jitter (zero Math.random)
    const camX = lerp(state.cam.prevX, state.cam.x, t);
    const camY = lerp(state.cam.prevY, state.cam.y, t);
    const shakeAmt = state.settings.screenShake === false ? 0 : state.cam.shake;
    const shakeX = shakeAmt > 0 ? Math.sin(state.worldTime * 97.3) * shakeAmt : 0;
    const shakeY = shakeAmt > 0 ? Math.cos(state.worldTime * 83.7) * shakeAmt : 0;

    const camLeft = camX - w / 2 + shakeX;
    const camTop = camY - h / 2 + shakeY;

    ctx.save();
    ctx.translate(-camLeft, -camTop);

    // 1. Marina Bay Water Tiles & Seawall
    this.renderBayAndCoast(ctx, state.worldTime);

    // 2. District Ground Tiles (32x32 pixel-art pavements)
    this.renderDistrictGrounds(ctx);

    // 3. Wet Asphalt Roads (32x32 road tiles + wet sheen)
    this.renderRoads(ctx, state.environment.wetness, camLeft, camTop, w, h);

    // 4. Puddle Ripples & Skid Marks
    this.renderPuddleRipples(ctx, state, camLeft, camTop, w, h);
    ctx.lineWidth = 3;
    for (const s of state.skids) {
      ctx.strokeStyle = `rgba(4, 10, 17, ${s.alpha})`;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }

    // 5. Stunt Ramps, Shop Entrances, Police Spike Strips & Hidden Film Reels
    this.renderStuntRampsAndReels(ctx, state);
    this.renderShopEntrances(ctx, state, camLeft, camTop, w, h);
    this.renderSpikeStrips(ctx, state, camLeft, camTop, w, h);

    // 6. Active Objective Beacon
    this.renderObjectiveMarker(ctx, state);

    // 7. Downed Bodies (death animation sprites)
    for (const body of state.downedBodies) {
      if (
        body.x < camLeft - 48 ||
        body.x > camLeft + w + 48 ||
        body.y < camTop - 48 ||
        body.y > camTop + h + 48
      ) {
        continue;
      }
      ctx.globalAlpha = Math.min(1, body.life / 1.5);
      this.drawSprite(ctx, `char_${body.variant}_death_0`, body.x, body.y, 1.15, 1.15);
    }
    ctx.globalAlpha = 1;

    // 8. Interpolated Pre-Rotated 16-Angle Vehicles
    for (const v of state.vehicles) {
      const vx = lerp(v.prevX, v.x, t);
      const vy = lerp(v.prevY, v.y, t);
      if (
        vx < camLeft - 120 ||
        vx > camLeft + w + 120 ||
        vy < camTop - 120 ||
        vy > camTop + h + 120
      ) {
        continue;
      }
      this.renderVehicle(ctx, v, vx, vy, lerpAngle(v.prevAngle, v.angle, t));
    }

    // 9. Interpolated Animated NPCs & Player (when on foot)
    for (const npc of state.npcs) {
      const nx = lerp(npc.prevX, npc.x, t);
      const ny = lerp(npc.prevY, npc.y, t);
      if (nx < camLeft - 60 || nx > camLeft + w + 60 || ny < camTop - 60 || ny > camTop + h + 60) {
        continue;
      }
      this.renderNpc(ctx, npc, nx, ny, lerpAngle(npc.prevAngle, npc.angle, t));
    }

    if (state.mode !== 'TITLE_DEMO' && state.player.vehicleId === null) {
      this.renderPlayer(ctx, state, t);
    }

    // 10. Molotov Fire Zones, Thrown Projectiles, Interpolated Bullets & Sprite Particles
    if (state.fireZones) {
      for (const fz of state.fireZones) {
        const lifeRatio = Math.max(0, Math.min(1, fz.life / fz.maxLife));
        const flicker = 0.88 + Math.sin(state.worldTime * 19 + fz.x) * 0.12;
        ctx.save();
        ctx.globalAlpha = 0.42 * lifeRatio * flicker;
        ctx.fillStyle = '#ff6b35';
        ctx.beginPath();
        ctx.arc(fz.x, fz.y, fz.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 0.65 * lifeRatio * flicker;
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(fz.x, fz.y, fz.radius * 0.56, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    if (state.thrownProjectiles) {
      for (const pr of state.thrownProjectiles) {
        const py = pr.y - pr.z * 0.55;
        ctx.save();
        ctx.fillStyle = 'rgba(4, 10, 17, 0.45)';
        ctx.beginPath();
        ctx.ellipse(pr.x, pr.y + 4, 6, 3, 0, 0, Math.PI * 2);
        ctx.fill();
        if (pr.kind === 'molotov') {
          ctx.fillStyle = '#ff9e3d';
          ctx.beginPath();
          ctx.arc(pr.x, py, 5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ffd166';
          ctx.beginPath();
          ctx.arc(pr.x + 2, py - 4, 3, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.fillStyle = '#10b981';
          ctx.beginPath();
          ctx.arc(pr.x, py, 5, 0, Math.PI * 2);
          ctx.fill();
          if (Math.sin(state.worldTime * 22) > 0) {
            ctx.fillStyle = '#ff3b5c';
            ctx.beginPath();
            ctx.arc(pr.x, py, 2.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }
    }

    for (const b of state.bullets) {
      const bx = lerp(b.prevX, b.x, t);
      const by = lerp(b.prevY, b.y, t);
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(bx, by);
      ctx.lineTo(bx - b.vx * 0.025, by - b.vy * 0.025);
      ctx.stroke();
    }
    this.renderParticles(ctx, state);

    // 11. Layered Building Facades, Rooftops, Props & Dual-Script Neon Signs
    for (const b of BUILDINGS) {
      if (
        b.x + b.w < camLeft - 120 ||
        b.x > camLeft + w + 120 ||
        b.y + b.h < camTop - 120 ||
        b.y > camTop + h + 120
      ) {
        continue;
      }
      this.renderBuilding(ctx, b);
    }

    // 12. Laundry Lines, Coastal Palm Trees & Marina Lighthouse
    this.renderCityDetails(ctx, state.worldTime);

    // 13. Dynamic Lighting Layer (streetlamps, neon bloom, wet reflections, headlights, sirens, muzzle flashes, lighthouse beam)
    renderLightingLayer(ctx, state, t, camLeft, camTop, w, h);

    // 14. Player Waypoint Arrow
    if (state.mode === 'PLAYING') {
      this.renderWaypointArrow(ctx, state, t);
    }

    ctx.restore();

    // 15. Continuous Day/Night & Weather Ambient Tint
    renderEnvironmentAmbient(ctx, state.environment, w, h);

    // 16. Screen-space Monsoon Rain
    this.renderRain(ctx, state);

    // 17. Aim Reticle
    if (
      state.mode === 'PLAYING' &&
      state.player.vehicleId === null &&
      (state.mouseScreenX > 0 || state.mouseScreenY > 0)
    ) {
      this.renderReticle(ctx, state.mouseScreenX, state.mouseScreenY);
    }
  }

  private renderBayAndCoast(ctx: CanvasRenderingContext2D, worldTime: number): void {
    const waterKey = Math.floor(worldTime * 2) % 2 === 0 ? 'tile_water_0' : 'tile_water_1';
    const waterPat = this.patterns.get(waterKey);
    ctx.fillStyle = waterPat ?? '#092230';
    ctx.fillRect(0, SEA_START_Y - 12, WORLD_WIDTH, WORLD_HEIGHT - SEA_START_Y + 200);
    ctx.fillRect(BAY_EAST_X, 0, WORLD_WIDTH - BAY_EAST_X + 200, WORLD_HEIGHT);

    const seawallPat = this.patterns.get('tile_seawall');
    ctx.fillStyle = seawallPat ?? '#253947';
    ctx.fillRect(120, SEA_START_Y - 16, BAY_EAST_X - 120, 22);
  }

  private renderDistrictGrounds(ctx: CanvasRenderingContext2D): void {
    const drawZone = (district: DistrictId, x: number, y: number, w: number, h: number) => {
      const pat = this.patterns.get(`tile_ground_${district}`);
      ctx.fillStyle = pat ?? '#0e1924';
      ctx.fillRect(x, y, w, h);
    };
    // Old Town (NW), Film Street (NE), Harbour Row (SW), Marina Hills (SE)
    drawZone('old_town', 120, 140, DISTRICT_SPLIT_X - 120, DISTRICT_SPLIT_Y - 140);
    drawZone('film_street', DISTRICT_SPLIT_X, 140, BAY_EAST_X - DISTRICT_SPLIT_X, DISTRICT_SPLIT_Y - 140);
    drawZone('harbour_row', 120, DISTRICT_SPLIT_Y, DISTRICT_SPLIT_X - 120, SEA_START_Y - DISTRICT_SPLIT_Y);
    drawZone('marina_hills', DISTRICT_SPLIT_X, DISTRICT_SPLIT_Y, BAY_EAST_X - DISTRICT_SPLIT_X, SEA_START_Y - DISTRICT_SPLIT_Y);
  }

  private renderRoads(
    ctx: CanvasRenderingContext2D,
    wetness: number,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    const patH = this.patterns.get('tile_road_h');
    const patV = this.patterns.get('tile_road_v');

    for (const r of ROADS) {
      if (
        r.x + r.w < camLeft - 40 ||
        r.x > camLeft + w + 40 ||
        r.y + r.h < camTop - 40 ||
        r.y > camTop + h + 40
      ) {
        continue;
      }
      // Raised sidewalk curb border
      ctx.fillStyle = '#253848';
      ctx.fillRect(r.x - 10, r.y - 10, r.w + 20, r.h + 20);
      ctx.fillStyle = (r.orientation === 'h' ? patH : patV) ?? '#101822';
      ctx.fillRect(r.x, r.y, r.w, r.h);

      // Wet-road specular sheen modulated by monsoon wetness
      if (wetness > 0.1) {
        ctx.fillStyle = `rgba(0, 229, 255, ${(0.045 * wetness).toFixed(3)})`;
        ctx.fillRect(r.x + 8, r.y + 8, r.w - 16, r.h - 16);
      }
    }
  }

  private renderPuddleRipples(
    ctx: CanvasRenderingContext2D,
    state: RenderWorldState,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (const rp of state.puddleRipples) {
      if (rp.x < camLeft - 32 || rp.x > camLeft + w + 32 || rp.y < camTop - 32 || rp.y > camTop + h + 32) {
        continue;
      }
      const prog = 1 - rp.life / rp.maxLife;
      const scale = 0.25 + prog * 1.1;
      ctx.globalAlpha = (1 - prog) * 0.65 * state.environment.wetness;
      if (!this.drawSprite(ctx, 'fx_puddle_ripple', rp.x, rp.y, scale, scale)) {
        ctx.strokeStyle = '#00e5ff';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(rp.x, rp.y, 12 * scale, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  private renderStuntRampsAndReels(ctx: CanvasRenderingContext2D, state: RenderWorldState): void {
    for (const ramp of STUNT_RAMPS) {
      const done = state.save.completedJumps.includes(ramp.id);
      const frame = done ? 'prop_ramp_done' : 'prop_ramp_todo';
      if (!this.drawSprite(ctx, frame, ramp.x, ramp.y, ramp.length / 64, ramp.width / 44, ramp.angle)) {
        ctx.save();
        ctx.translate(ramp.x, ramp.y);
        ctx.rotate(ramp.angle);
        ctx.fillStyle = done ? '#1a3a45' : '#2c2218';
        ctx.fillRect(-ramp.length / 2, -ramp.width / 2, ramp.length, ramp.width);
        ctx.restore();
      }
    }

    for (const reel of FILM_REELS) {
      if (state.save.collectedReels.includes(reel.id)) continue;
      const pulse = 1 + Math.sin(state.worldTime * 5 + reel.x) * 0.14;
      if (!this.drawSprite(ctx, 'prop_film_reel', reel.x, reel.y, pulse, pulse)) {
        ctx.fillStyle = '#ffd166';
        ctx.beginPath();
        ctx.arc(reel.x, reel.y, 9 * pulse, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  private renderShopEntrances(
    ctx: CanvasRenderingContext2D,
    state: RenderWorldState,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (const shop of state.shops) {
      if (shop.x < camLeft - 90 || shop.x > camLeft + w + 90 || shop.y < camTop - 90 || shop.y > camTop + h + 90) {
        continue;
      }
      const pulse = 0.72 + Math.sin(state.worldTime * 3.4 + shop.x * 0.02) * 0.24;
      ctx.save();
      ctx.translate(shop.x, shop.y);
      ctx.fillStyle = shop.accent;
      ctx.globalAlpha = 0.16 * pulse;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = shop.accent;
      ctx.globalAlpha = 0.85;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = shop.accent;
      ctx.font = '700 8px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(shop.kind.toUpperCase(), 0, -28);
      ctx.restore();
    }
  }

  private renderSpikeStrips(
    ctx: CanvasRenderingContext2D,
    state: RenderWorldState,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    for (const strip of state.spikeStrips) {
      if (
        strip.x < camLeft - 120 ||
        strip.x > camLeft + w + 120 ||
        strip.y < camTop - 120 ||
        strip.y > camTop + h + 120
      ) {
        continue;
      }
      ctx.save();
      ctx.translate(strip.x, strip.y);
      ctx.rotate(strip.angle);
      ctx.globalAlpha = strip.triggered ? 0.42 : 0.95;

      // Dark metallic bar
      ctx.fillStyle = '#1b2733';
      ctx.fillRect(-strip.length / 2, -strip.width / 2, strip.length, strip.width);
      ctx.strokeStyle = strip.triggered ? '#546b7d' : '#ff9e3d';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-strip.length / 2, -strip.width / 2, strip.length, strip.width);

      // Steel tire-shredding teeth
      ctx.fillStyle = '#e6f1f5';
      for (let sx = -strip.length / 2 + 6; sx < strip.length / 2 - 4; sx += 10) {
        ctx.fillRect(sx, -4, 4, 8);
      }

      // Blinking hazard end beacons
      if (!strip.triggered && Math.sin(state.worldTime * 12) > 0) {
        ctx.fillStyle = '#ff3b5c';
        ctx.fillRect(-strip.length / 2 - 4, -5, 5, 10);
        ctx.fillRect(strip.length / 2 - 1, -5, 5, 10);
      }
      ctx.restore();
    }
  }

  private renderObjectiveMarker(ctx: CanvasRenderingContext2D, state: RenderWorldState): void {
    const wp = state.waypoint;
    if (!wp) return;
    const isCustom = !state.hasActiveMission && state.hasCustomWaypoint;
    const pulse = (state.worldTime * 2.2) % 1;
    const color = isCustom ? '#ffd166' : '#00e5ff';

    ctx.save();
    ctx.translate(wp.x, wp.y);

    ctx.strokeStyle = color;
    ctx.globalAlpha = 1 - pulse;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 22 + pulse * 42, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 0.25;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(0, 0, 34, 0, Math.PI * 2);
    ctx.fill();

    ctx.globalAlpha = 0.95;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  private renderVehicle(
    ctx: CanvasRenderingContext2D,
    v: VehicleEntity,
    vx: number,
    vy: number,
    angle: number
  ): void {
    const spec = VEHICLE_SPECS[v.kind];
    const scale = v.airTimer > 0 ? 1 + Math.sin((v.airTimer / 0.85) * Math.PI) * 0.34 : 1;
    const frameKey = resolveVehicleFrame(v.kind, angle, 16);

    if (v.airTimer > 0) {
      ctx.fillStyle = 'rgba(2, 6, 12, 0.42)';
      ctx.beginPath();
      ctx.ellipse(vx + 12, vy + 14, spec.length * 0.45, spec.width * 0.45, angle, 0, Math.PI * 2);
      ctx.fill();
    }

    const drawn = this.drawSprite(ctx, frameKey, vx, vy, scale, scale, 0);
    if (!drawn) {
      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(angle);
      ctx.fillStyle = spec.primaryColor;
      ctx.fillRect(-spec.length / 2, -spec.width / 2, spec.length, spec.width);
      ctx.restore();
    }

    if (v.hitFlash > 0) {
      ctx.save();
      ctx.translate(vx, vy);
      ctx.rotate(angle);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(-spec.length / 2, -spec.width / 2, spec.length, spec.width);
      ctx.restore();
    }
  }

  private renderNpc(
    ctx: CanvasRenderingContext2D,
    npc: NpcEntity,
    nx: number,
    ny: number,
    angle: number
  ): void {
    ctx.save();
    ctx.translate(nx, ny);

    // Stealth Guard Vision Cone
    if (npc.isStealthGuard) {
      const range = npc.visionRange ?? 215;
      const halfAngle = npc.visionHalfAngle ?? 0.54;
      const alert = npc.alertLevel ?? 0;
      const coneColor =
        alert > 60
          ? 'rgba(255, 46, 136, 0.28)'
          : alert > 10
            ? 'rgba(255, 158, 61, 0.26)'
            : 'rgba(0, 229, 255, 0.17)';
      const strokeColor =
        alert > 60 ? '#ff2e88' : alert > 10 ? '#ff9e3d' : 'rgba(0, 229, 255, 0.55)';
      ctx.fillStyle = coneColor;
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.arc(0, 0, range, angle - halfAngle, angle + halfAngle);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Sniper Laser Telegraph Sight
    if (npc.archetype === 'sniper' && (npc.sniperCharge ?? 0) > 0.05) {
      const charge = Math.min(1, (npc.sniperCharge ?? 0) / 1.15);
      ctx.strokeStyle = `rgba(255, 46, 136, ${(0.35 + charge * 0.6).toFixed(2)})`;
      ctx.lineWidth = 1.2 + charge * 1.4;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(angle) * 440, Math.sin(angle) * 440);
      ctx.stroke();
    }

    if (npc.role === 'boss' && npc.windupTimer > 0) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 22 + npc.windupTimer * 24, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (npc.isVip) {
      ctx.strokeStyle = '#00e5ff';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.stroke();
    } else if (npc.isFollowTarget) {
      ctx.strokeStyle = '#ff2e88';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(0, 0, 18, 0, Math.PI * 2);
      ctx.stroke();
    } else if (npc.role === 'enemy' || npc.role === 'boss') {
      ctx.strokeStyle = npc.role === 'boss' ? '#ffd166' : 'rgba(255, 59, 92, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, npc.role === 'boss' ? 20 : 14, 0, Math.PI * 2);
      ctx.stroke();
    } else if (npc.role === 'ally') {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();
    } else if (npc.role === 'civilian' && npc.pedState === 'call_police') {
      ctx.strokeStyle = '#ff3b5c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 15, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#ff3b5c';
      ctx.font = '700 10px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      ctx.fillText('!', 0, -20);
    } else if (npc.role === 'civilian' && npc.pedState === 'cower') {
      ctx.strokeStyle = 'rgba(255, 209, 102, 0.65)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(0, 0, 12, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();

    const variant =
      npc.spriteVariant ??
      (npc.role === 'boss'
        ? 'boss_rathnavel'
        : npc.role === 'police'
          ? 'police'
          : npc.role === 'ally'
            ? 'ally'
            : npc.role === 'enemy'
              ? 'enemy_guard'
              : 'civilian_a');
    const dir = angleToCardinal(angle);
    const moving = Math.hypot(npc.vx, npc.vy) > 12;
    const animState =
      npc.hitFlash > 0
        ? 'hurt'
        : (npc.shootAnimTimer ?? 0) > 0
          ? 'shoot'
          : moving
            ? 'walk'
            : 'idle';
    const frameKey = resolveCharacterFrame(variant, animState, dir, npc.walkCycle ?? 0);
    const scale = npc.role === 'boss' ? 1.35 : 1.15;

    this.drawSprite(ctx, frameKey, nx, ny - 4, scale, scale);

    if (npc.hasUmbrella) {
      const idx = (npc.umbrellaIndex ?? 0) % 6;
      this.drawSprite(ctx, `prop_umbrella_${idx}`, nx, ny - 6, 1.05, 1.05);
    }
  }

  private renderPlayer(ctx: CanvasRenderingContext2D, state: RenderWorldState, alpha: number): void {
    const p = state.player;
    const px = lerp(p.prevX, p.x, alpha);
    const py = lerp(p.prevY, p.y, alpha);
    const pAngle = lerpAngle(p.prevAngle, p.angle, alpha);

    ctx.save();
    ctx.translate(px, py);
    const dodging = (p.dodgeTimer ?? 0) > 0;
    ctx.strokeStyle = dodging ? '#00e5ff' : 'rgba(0, 229, 255, 0.55)';
    ctx.lineWidth = dodging ? 3.2 : 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, dodging ? 19 : 15, 0, Math.PI * 2);
    ctx.stroke();
    if (dodging) {
      ctx.fillStyle = 'rgba(0, 229, 255, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 19, 0, Math.PI * 2);
      ctx.fill();
    }

    if (p.meleeSwingTimer > 0) {
      ctx.rotate(pAngle);
      ctx.strokeStyle = p.weapon === 'pipe' ? '#ff9e3d' : '#ffd166';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(6, 0, p.weapon === 'pipe' ? 32 : 22, -0.85, 0.85);
      ctx.stroke();
    }
    ctx.restore();

    const dir = angleToCardinal(pAngle);
    const moving = Math.hypot(p.vx, p.vy) > 10;
    const animState =
      p.hitFlash > 0
        ? 'hurt'
        : p.meleeSwingTimer > 0
          ? 'melee'
          : (p.shootAnimTimer ?? 0) > 0
            ? 'shoot'
            : moving
              ? 'walk'
              : 'idle';
    const frameKey = resolveCharacterFrame(state.playerOutfit ?? 'kai', animState, dir, p.walkCycle);
    this.drawSprite(ctx, frameKey, px, py - 4, 1.2, 1.2);
  }

  private renderParticles(ctx: CanvasRenderingContext2D, state: RenderWorldState): void {
    for (const p of state.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      if (p.kind === 'smoke') {
        const growth = 1 + (1 - a) * 0.9;
        const scale = (p.size / 10) * growth;
        if (!this.drawSprite(ctx, 'fx_smoke_puff', p.x, p.y, scale, scale)) {
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * growth, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (p.kind === 'spark') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035);
        ctx.stroke();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }

  private renderBuilding(ctx: CanvasRenderingContext2D, b: BuildingRect): void {
    ctx.fillStyle = 'rgba(4, 10, 17, 0.58)';
    ctx.fillRect(b.x + 10, b.y + 12, b.w, b.h);

    // Lower front facade wall
    ctx.fillStyle = b.wallColor;
    ctx.fillRect(b.x, b.y, b.w, b.h);

    // Elevated tiled rooftop
    const off = b.heightOffset * 0.45;
    const roofH = b.h - off * 0.4;
    const roofPat = this.patterns.get(`tile_roof_${b.district}`);
    ctx.fillStyle = roofPat ?? b.roofColor;
    ctx.fillRect(b.x, b.y - off, b.w, roofH);

    // Rooftop parapet trim
    ctx.strokeStyle = 'rgba(130, 175, 200, 0.22)';
    ctx.lineWidth = 2;
    ctx.strokeRect(b.x + 2, b.y - off + 2, b.w - 4, roofH - 4);

    // Rooftop sprite props (AC unit & water tank)
    if (b.w >= 110 && roofH >= 72) {
      this.drawSprite(ctx, 'prop_ac_unit', b.x + 28, b.y - off + 26, 1.1, 1.1);
      this.drawSprite(ctx, 'prop_water_tank', b.x + b.w - 30, b.y - off + 28, 1.05, 1.05);
    }

    // Hand-painted 1987 film posters along front facade
    if (b.hasPosters) {
      for (let px = b.x + 36; px < b.x + b.w - 30; px += 58) {
        this.drawSprite(ctx, 'prop_posters', px, b.y + b.h - 7, 1, 1);
      }
    }

    // Tea stall striped awning
    if (b.isTeaStall) {
      this.drawSprite(ctx, 'prop_awning_tea', b.x + Math.min(48, b.w * 0.4), b.y + b.h - 4, 1, 1);
    }

    if (b.label) {
      ctx.fillStyle = 'rgba(230, 241, 245, 0.46)';
      ctx.font = '700 11px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + b.w / 2, b.y - off + roofH * 0.56);
    }

    if (b.neonSign) {
      const sign = b.neonSign;
      const sx =
        sign.side === 'left'
          ? b.x - 6
          : sign.side === 'right'
            ? b.x + b.w + 6
            : b.x + b.w / 2;
      const sy =
        sign.side === 'top'
          ? b.y - off - 6
          : sign.side === 'bottom'
            ? b.y + b.h + 4
            : b.y + b.h / 2;

      ctx.save();
      ctx.font = '700 10px "Silkscreen", monospace';
      const tw = ctx.measureText(sign.text).width + 18;
      ctx.fillStyle = '#040a11';
      ctx.strokeStyle = sign.color;
      ctx.lineWidth = 1.8;
      ctx.fillRect(sx - tw / 2, sy - 11, tw, sign.subText ? 26 : 18);
      ctx.strokeRect(sx - tw / 2, sy - 11, tw, sign.subText ? 26 : 18);

      ctx.fillStyle = sign.color;
      ctx.textAlign = 'center';
      ctx.fillText(sign.text, sx, sy + 1);
      if (sign.subText) {
        ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#e6f1f5';
        ctx.fillText(sign.subText, sx, sy + 12);
      }
      ctx.restore();
    }
  }

  private renderCityDetails(ctx: CanvasRenderingContext2D, worldTime: number): void {
    ctx.strokeStyle = 'rgba(200, 220, 230, 0.35)';
    ctx.lineWidth = 1;
    const clothColors = ['#ff2e88', '#ffd166', '#00e5ff', '#e6f1f5', '#ff9e3d'];
    for (const line of LAUNDRY_LINES) {
      ctx.beginPath();
      ctx.moveTo(line.x1, line.y1);
      ctx.lineTo(line.x2, line.y2);
      ctx.stroke();
      for (let t = 0.2; t <= 0.8; t += 0.2) {
        const cx = line.x1 + (line.x2 - line.x1) * t;
        const cy = line.y1 + (line.y2 - line.y1) * t + Math.sin(worldTime * 4 + cx) * 2;
        ctx.fillStyle = clothColors[Math.floor((cx + cy) * 0.1) % clothColors.length];
        ctx.fillRect(cx - 4, cy, 8, 9);
      }
    }

    for (const palm of PALM_TREES) {
      const sway = Math.sin(worldTime * 2.2 + palm.x * 0.02) * 3;
      const scale = palm.r / 24;
      this.drawSprite(ctx, 'prop_palm_tree', palm.x + sway, palm.y, scale, scale);
    }

    const lh = LANDMARKS.lighthouse;
    if (lh) {
      this.drawSprite(ctx, 'prop_lighthouse', lh.x, lh.y + 38, 1.05, 1.05);
    }
  }

  private renderWaypointArrow(
    ctx: CanvasRenderingContext2D,
    state: RenderWorldState,
    alpha: number
  ): void {
    const wp = state.waypoint;
    if (!wp) return;
    const px = lerp(state.player.prevX, state.player.x, alpha);
    const py = lerp(state.player.prevY, state.player.y, alpha);
    const dx = wp.x - px;
    const dy = wp.y - py;
    if (Math.hypot(dx, dy) < 110) return;

    const a = Math.atan2(dy, dx);
    const radius = state.player.vehicleId !== null ? 58 : 42;
    const ax = px + Math.cos(a) * radius;
    const ay = py + Math.sin(a) * radius;

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(a);
    ctx.fillStyle = state.hasActiveMission ? '#00e5ff' : '#ffd166';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-7, -6);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private renderRain(ctx: CanvasRenderingContext2D, state: RenderWorldState): void {
    const density = state.environment.rainDensity;
    if (density <= 0.01) return;
    const activeCount = Math.floor(state.raindrops.length * density);
    ctx.strokeStyle =
      state.environment.weather === 'heavy_monsoon'
        ? 'rgba(175, 232, 255, 0.34)'
        : 'rgba(175, 230, 255, 0.22)';
    ctx.lineWidth = state.environment.weather === 'heavy_monsoon' ? 1.4 : 1.1;
    const dx = state.environment.rainWindX * 0.03;
    ctx.beginPath();
    for (let i = 0; i < activeCount; i++) {
      const r = state.raindrops[i];
      ctx.moveTo(r.x, r.y);
      ctx.lineTo(r.x + dx, r.y + r.len);
    }
    ctx.stroke();
  }

  private renderReticle(ctx: CanvasRenderingContext2D, mx: number, my: number): void {
    ctx.save();
    ctx.translate(mx, my);
    ctx.strokeStyle = '#00e5ff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-13, 0);
    ctx.lineTo(-5, 0);
    ctx.moveTo(5, 0);
    ctx.lineTo(13, 0);
    ctx.moveTo(0, -13);
    ctx.lineTo(0, -5);
    ctx.moveTo(0, 5);
    ctx.lineTo(0, 13);
    ctx.stroke();
    ctx.restore();
  }
}
```

### `src/game/render/lighting.ts` (214 lines)

```ts
import { getAccessiblePalette } from '../accessibility';
import { RenderWorldState, lerp, lerpAngle } from '../simTypes';
import { EnvironmentState } from '../systems/environment';
import { BUILDINGS, LANDMARKS, STREET_LAMPS, VEHICLE_SPECS } from '../worldData';

function hexToRgba(hex: number, alpha: number): string {
  const r = (hex >> 16) & 255;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

export function renderLightingLayer(
  ctx: CanvasRenderingContext2D,
  state: RenderWorldState,
  alpha: number,
  camLeft: number,
  camTop: number,
  viewW: number,
  viewH: number
): void {
  const lightStrength = state.environment.nightLightStrength;
  const wetness = state.environment.wetness;
  const reducedFlashing = Boolean(state.settings.reducedFlashing);
  const cbPalette = getAccessiblePalette(state.settings.colorblindMode);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  // 1. Warm sodium-vapor street lamps & Film Street neon street pools
  if (lightStrength > 0.08) {
    for (const lamp of STREET_LAMPS) {
      if (
        lamp.x < camLeft - 140 ||
        lamp.x > camLeft + viewW + 140 ||
        lamp.y < camTop - 140 ||
        lamp.y > camTop + viewH + 140
      ) {
        continue;
      }
      ctx.globalAlpha = lightStrength;
      const g = ctx.createRadialGradient(lamp.x, lamp.y, 2, lamp.x, lamp.y, 118);
      g.addColorStop(0, `${lamp.color}48`);
      g.addColorStop(0.45, `${lamp.color}1a`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 118, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Building neon sign bloom + wet-road reflection shimmer
    for (const b of BUILDINGS) {
      if (!b.neonSign) continue;
      if (
        b.x + b.w < camLeft - 160 ||
        b.x > camLeft + viewW + 160 ||
        b.y + b.h < camTop - 160 ||
        b.y > camTop + viewH + 160
      ) {
        continue;
      }
      const sign = b.neonSign;
      const off = b.heightOffset * 0.45;
      const sx =
        sign.side === 'left'
          ? b.x - 6
          : sign.side === 'right'
            ? b.x + b.w + 6
            : b.x + b.w / 2;
      const sy =
        sign.side === 'top'
          ? b.y - off - 6
          : sign.side === 'bottom'
            ? b.y + b.h + 4
            : b.y + b.h / 2;

      const flicker = reducedFlashing
        ? 0.94
        : 0.88 + Math.sin(state.worldTime * 7.5 + sx * 0.1) * 0.12;
      ctx.globalAlpha = lightStrength * flicker;
      const halo = ctx.createRadialGradient(sx, sy, 4, sx, sy, 82);
      halo.addColorStop(0, `${sign.color}44`);
      halo.addColorStop(0.5, `${sign.color}18`);
      halo.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(sx, sy, 82, 0, Math.PI * 2);
      ctx.fill();

      // Elongated wet-road neon reflection below sign
      if (wetness > 0.15) {
        ctx.globalAlpha = lightStrength * wetness * 0.72 * flicker;
        const refl = ctx.createRadialGradient(sx, sy + 36, 4, sx, sy + 36, 76);
        refl.addColorStop(0, `${sign.color}42`);
        refl.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = refl;
        ctx.beginPath();
        ctx.ellipse(sx, sy + 36, 56, 36, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  // 3. Interpolated vehicle headlight cones & police strobes
  for (const v of state.vehicles) {
    const vx = lerp(v.prevX, v.x, alpha);
    const vy = lerp(v.prevY, v.y, alpha);
    if (
      vx < camLeft - 240 ||
      vx > camLeft + viewW + 240 ||
      vy < camTop - 240 ||
      vy > camTop + viewH + 240
    ) {
      continue;
    }
    const vAngle = lerpAngle(v.prevAngle, v.angle, alpha);
    const spec = VEHICLE_SPECS[v.kind];

    ctx.save();
    ctx.translate(vx, vy);
    ctx.rotate(vAngle);

    if (lightStrength > 0.15) {
      ctx.globalAlpha = lightStrength;
      const cone = ctx.createLinearGradient(spec.length / 2, 0, spec.length / 2 + 172, 0);
      cone.addColorStop(0, 'rgba(255, 240, 185, 0.28)');
      cone.addColorStop(1, 'rgba(255, 240, 185, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(spec.length / 2, -spec.width * 0.35);
      ctx.lineTo(spec.length / 2 + 172, -54);
      ctx.lineTo(spec.length / 2 + 172, 54);
      ctx.lineTo(spec.length / 2, spec.width * 0.35);
      ctx.closePath();
      ctx.fill();
    }

    if (v.isPolice && (state.wantedLevel > 0 || v.driverIsPlayer)) {
      ctx.globalAlpha = reducedFlashing ? 0.65 : 0.95;
      const sirenCol = reducedFlashing
        ? cbPalette.sirenSecondaryRgba
        : Math.sin(v.sirenPhase) > 0
          ? cbPalette.sirenPrimaryRgba
          : cbPalette.sirenSecondaryRgba;
      const sg = ctx.createRadialGradient(0, 0, 4, 0, 0, 108);
      sg.addColorStop(0, sirenCol);
      sg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.arc(0, 0, 108, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // 4. Dynamic Muzzle Flash Point Lights
  for (const mf of state.muzzleFlashes) {
    const t = Math.max(0, mf.life / mf.maxLife);
    ctx.globalAlpha = t * 0.95;
    const g = ctx.createRadialGradient(mf.x, mf.y, 2, mf.x, mf.y, mf.radius);
    g.addColorStop(0, mf.color);
    g.addColorStop(0.45, `${mf.color}55`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(mf.x, mf.y, mf.radius, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Sweeping Marina Lighthouse Beam
  const lh = LANDMARKS.lighthouse;
  if (lh && lightStrength > 0.15) {
    const beamAngle = state.worldTime * 0.65;
    ctx.save();
    ctx.globalAlpha = lightStrength;
    ctx.translate(lh.x, lh.y + 38);
    ctx.rotate(beamAngle);
    const beamGrad = ctx.createLinearGradient(0, 0, 580, 0);
    beamGrad.addColorStop(0, 'rgba(255, 245, 200, 0.36)');
    beamGrad.addColorStop(1, 'rgba(255, 245, 200, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(580, -98);
    ctx.lineTo(580, 98);
    ctx.lineTo(0, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  ctx.globalAlpha = 1;
  ctx.restore();
}

export function renderEnvironmentAmbient(
  ctx: CanvasRenderingContext2D,
  env: EnvironmentState,
  viewW: number,
  viewH: number
): void {
  if (env.ambientAlpha <= 0.005) return;
  if (env.phaseLabel === 'Dawn' && env.clockHours > 6.1) {
    const grad = ctx.createLinearGradient(0, 0, 0, viewH);
    grad.addColorStop(0, hexToRgba(env.ambientColor, env.ambientAlpha));
    grad.addColorStop(1, 'rgba(255, 209, 102, 0.10)');
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = hexToRgba(env.ambientColor, env.ambientAlpha);
  }
  ctx.fillRect(0, 0, viewW, viewH);
}
```

### `src/game/render/pixiRenderer.ts` (1205 lines)

```ts
import {
  Application,
  Container,
  Filter,
  GlProgram,
  Graphics,
  Rectangle,
  Sprite,
  Text,
  Texture,
  TilingSprite,
  defaultFilterVert,
} from 'pixi.js';
import { getAccessiblePalette } from '../accessibility';
import {
  LoadedAtlas,
  angleToCardinal,
  resolveCharacterFrame,
  resolveVehicleFrame,
} from '../assets';
import { RenderWorldState, lerp, lerpAngle } from '../simTypes';
import {
  BAY_EAST_X,
  BUILDINGS,
  DISTRICT_SPLIT_X,
  DISTRICT_SPLIT_Y,
  FILM_REELS,
  LANDMARKS,
  LAUNDRY_LINES,
  PALM_TREES,
  ROADS,
  SEA_START_Y,
  STREET_LAMPS,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../worldData';
import { Renderer, ViewportSize } from './renderer';

const CRT_FRAGMENT_SHADER = `
in vec2 vTextureCoord;
out vec4 finalColor;

uniform sampler2D uTexture;
uniform vec4 uInputSize;
uniform float uTime;

void main(void) {
  vec2 uv = vTextureCoord;
  vec2 centered = uv * 2.0 - 1.0;

  // Subtle 1987 broadcast CRT barrel curve
  vec2 offset = centered.yx / 7.2;
  vec2 curved = centered + centered * offset * offset;
  vec2 sampleUv = curved * 0.5 + 0.5;

  if (sampleUv.x < 0.0 || sampleUv.x > 1.0 || sampleUv.y < 0.0 || sampleUv.y > 1.0) {
    finalColor = vec4(0.015, 0.035, 0.06, 1.0);
    return;
  }

  // Slight chromatic phosphor convergence offset
  float chroma = 0.0011;
  float r = texture(uTexture, vec2(sampleUv.x + chroma, sampleUv.y)).r;
  float g = texture(uTexture, sampleUv).g;
  float b = texture(uTexture, vec2(sampleUv.x - chroma, sampleUv.y)).b;
  vec3 col = vec3(r, g, b);

  // Horizontal scanlines
  float scan = sin(sampleUv.y * uInputSize.y * 1.45 + uTime * 2.0) * 0.055;
  col -= scan;

  // Soft CRT phosphor vignette
  float vig = clamp(1.0 - dot(centered, centered) * 0.24, 0.45, 1.0);
  col *= vig * 1.04;

  finalColor = vec4(col, 1.0);
}
`;

function parseCssColorToHex(color: string, fallback = 0xffffff): number {
  if (color.startsWith('#')) {
    const clean = color.slice(1);
    if (clean.length === 6) {
      const parsed = Number.parseInt(clean, 16);
      if (!Number.isNaN(parsed)) return parsed;
    } else if (clean.length === 3) {
      const expanded = clean
        .split('')
        .map((c) => c + c)
        .join('');
      const parsed = Number.parseInt(expanded, 16);
      if (!Number.isNaN(parsed)) return parsed;
    }
  }
  return fallback;
}

class SpritePool {
  private readonly pool: Sprite[] = [];
  private active = 0;

  constructor(
    private readonly parent: Container,
    private readonly defaultTexture: Texture
  ) {}

  public beginFrame(): void {
    this.active = 0;
  }

  public acquire(tex: Texture): Sprite {
    let spr: Sprite;
    if (this.active < this.pool.length) {
      spr = this.pool[this.active];
      spr.texture = tex;
      spr.visible = true;
    } else {
      spr = new Sprite(tex ?? this.defaultTexture);
      spr.anchor.set(0.5);
      this.parent.addChild(spr);
      this.pool.push(spr);
    }
    this.active++;
    return spr;
  }

  public endFrame(): void {
    for (let i = this.active; i < this.pool.length; i++) {
      this.pool[i].visible = false;
    }
  }
}

interface NeonLightRef {
  halo: Sprite;
  reflection: Sprite;
  seed: number;
}

/**
 * Hardware-accelerated PixiJS v8 WebGL renderer behind the swappable Renderer interface.
 * Uses single-atlas sprite batching, additive neon/headlight/strobe/muzzle lighting,
 * wet-road reflections, puddle ripples, day/night tinting, and a toggleable GLSL CRT shader.
 */
export class PixiRenderer implements Renderer {
  public readonly kind = 'webgl' as const;
  private readonly app: Application;
  private readonly textures = new Map<string, Texture>();
  private readonly fallbackTexture: Texture;
  private viewW = 1280;
  private viewH = 720;

  private readonly worldContainer = new Container();
  private readonly waterTiles: TilingSprite[] = [];
  private readonly wetReflectionLayer = new Container();
  private readonly decalGraphics = new Graphics();
  private readonly puddleLayer = new Container();
  private readonly rampLayer = new Container();
  private readonly reelLayer = new Container();
  private readonly bodyLayer = new Container();
  private readonly vehicleLayer = new Container();
  private readonly npcRingGraphics = new Graphics();
  private readonly characterLayer = new Container();
  private readonly bulletGraphics = new Graphics();
  private readonly particleLayer = new Container();
  private readonly buildingLayer = new Container();
  private readonly laundryGraphics = new Graphics();
  private readonly lightingLayer = new Container();
  private readonly waypointGraphics = new Graphics();

  // Screen-space HUD/weather overlays
  private readonly ambientOverlay = new Graphics();
  private readonly rainGraphics = new Graphics();
  private readonly reticleGraphics = new Graphics();

  // Sprite pools (zero per-frame allocations)
  private readonly puddlePool: SpritePool;
  private readonly bodyPool: SpritePool;
  private readonly vehiclePool: SpritePool;
  private readonly charPool: SpritePool;
  private readonly umbrellaPool: SpritePool;
  private readonly particlePool: SpritePool;
  private readonly dynamicLightPool: SpritePool;

  // Static/animated world refs
  private readonly rampSprites: Array<{ id: string; spr: Sprite }> = [];
  private readonly reelSprites: Array<{ id: string; x: number; y: number; spr: Sprite }> = [];
  private readonly palmSprites: Array<{ baseX: number; y: number; spr: Sprite }> = [];
  private readonly lampSprites: Sprite[] = [];
  private readonly neonLightRefs: NeonLightRef[] = [];
  private readonly playerSprite: Sprite;
  private readonly lighthouseBeam: Sprite;

  private crtFilter: Filter | null = null;
  private disposed = false;

  private constructor(app: Application, atlas: LoadedAtlas) {
    this.app = app;

    // Upload the single 2048x2048 atlas to GPU once with nearest-neighbor crisp pixel filtering
    const baseTex = Texture.from(atlas.source);
    baseTex.source.scaleMode = 'nearest';
    this.fallbackTexture = baseTex;

    for (const [key, entry] of Object.entries(atlas.descriptor.frames)) {
      const f = entry.frame;
      const sub = new Texture({
        source: baseTex.source,
        frame: new Rectangle(f.x, f.y, f.w, f.h),
      });
      this.textures.set(key, sub);
    }

    // Configure blend modes
    this.wetReflectionLayer.blendMode = 'add';
    this.lightingLayer.blendMode = 'add';

    // Assemble world scene graph in draw order
    const waterContainer = new Container();
    const groundContainer = new Container();
    this.worldContainer.addChild(
      waterContainer,
      groundContainer,
      this.wetReflectionLayer,
      this.decalGraphics,
      this.puddleLayer,
      this.rampLayer,
      this.reelLayer,
      this.bodyLayer,
      this.vehicleLayer,
      this.npcRingGraphics,
      this.characterLayer,
      this.bulletGraphics,
      this.particleLayer,
      this.buildingLayer,
      this.laundryGraphics,
      this.lightingLayer,
      this.waypointGraphics
    );

    this.app.stage.addChild(
      this.worldContainer,
      this.ambientOverlay,
      this.rainGraphics,
      this.reticleGraphics
    );

    // Initialize pools
    const glowTex = this.tex('fx_glow_soft');
    this.puddlePool = new SpritePool(this.puddleLayer, this.tex('fx_puddle_ripple'));
    this.bodyPool = new SpritePool(this.bodyLayer, this.tex('char_civilian_a_death_0'));
    this.vehiclePool = new SpritePool(this.vehicleLayer, this.tex('veh_rusty_sedan_00'));
    this.charPool = new SpritePool(this.characterLayer, this.tex('char_kai_idle_s'));
    this.umbrellaPool = new SpritePool(this.characterLayer, this.tex('prop_umbrella_0'));
    this.particlePool = new SpritePool(this.particleLayer, this.tex('fx_particle_dot'));
    this.dynamicLightPool = new SpritePool(this.lightingLayer, glowTex);

    this.playerSprite = new Sprite(this.tex('char_kai_idle_s'));
    this.playerSprite.anchor.set(0.5);
    this.playerSprite.scale.set(1.2);
    this.characterLayer.addChild(this.playerSprite);

    this.lighthouseBeam = new Sprite(this.tex('fx_lighthouse_beam'));
    this.lighthouseBeam.anchor.set(0, 0.5);
    this.lighthouseBeam.scale.set(2.3, 2.0);
    const lh = LANDMARKS.lighthouse;
    if (lh) {
      this.lighthouseBeam.position.set(lh.x, lh.y + 38);
    } else {
      this.lighthouseBeam.visible = false;
    }
    this.lightingLayer.addChild(this.lighthouseBeam);

    // Build static city geometry, tiled roads, buildings, props & static lights once
    this.buildStaticWorld(waterContainer, groundContainer);
    this.initCrtFilter();
  }

  public static async create(
    canvas: HTMLCanvasElement,
    atlas: LoadedAtlas,
    width: number,
    height: number,
    dpr: number
  ): Promise<PixiRenderer> {
    const app = new Application();
    await app.init({
      canvas,
      width: Math.max(320, Math.floor(width)),
      height: Math.max(240, Math.floor(height)),
      resolution: dpr,
      autoDensity: false,
      antialias: false,
      preference: 'webgl',
      backgroundColor: 0x040a11,
      autoStart: false,
    });
    const renderer = new PixiRenderer(app, atlas);
    renderer.viewW = Math.max(320, Math.floor(width));
    renderer.viewH = Math.max(240, Math.floor(height));
    return renderer;
  }

  private tex(name: string): Texture {
    return this.textures.get(name) ?? this.fallbackTexture;
  }

  private initCrtFilter(): void {
    try {
      const glProgram = GlProgram.from({
        vertex: defaultFilterVert,
        fragment: CRT_FRAGMENT_SHADER,
      });
      this.crtFilter = new Filter({
        glProgram,
        resources: {
          crtUniforms: {
            uTime: { value: 0.0, type: 'f32' },
          },
        },
      });
    } catch {
      this.crtFilter = null;
    }
  }

  private buildStaticWorld(waterContainer: Container, groundContainer: Container): void {
    // 1. Marina Bay Water & Seawall
    const southWater = new TilingSprite({
      texture: this.tex('tile_water_0'),
      width: WORLD_WIDTH + 200,
      height: WORLD_HEIGHT - SEA_START_Y + 260,
    });
    southWater.position.set(0, SEA_START_Y - 12);
    waterContainer.addChild(southWater);
    this.waterTiles.push(southWater);

    const eastWater = new TilingSprite({
      texture: this.tex('tile_water_0'),
      width: WORLD_WIDTH - BAY_EAST_X + 260,
      height: WORLD_HEIGHT + 200,
    });
    eastWater.position.set(BAY_EAST_X, 0);
    waterContainer.addChild(eastWater);
    this.waterTiles.push(eastWater);

    const seawall = new TilingSprite({
      texture: this.tex('tile_seawall'),
      width: BAY_EAST_X - 120,
      height: 24,
    });
    seawall.position.set(120, SEA_START_Y - 16);
    waterContainer.addChild(seawall);

    // 2. Four District Ground Pavements
    const addGround = (key: string, x: number, y: number, w: number, h: number) => {
      const ts = new TilingSprite({ texture: this.tex(key), width: w, height: h });
      ts.position.set(x, y);
      groundContainer.addChild(ts);
    };
    addGround('tile_ground_old_town', 120, 140, DISTRICT_SPLIT_X - 120, DISTRICT_SPLIT_Y - 140);
    addGround('tile_ground_film_street', DISTRICT_SPLIT_X, 140, BAY_EAST_X - DISTRICT_SPLIT_X, DISTRICT_SPLIT_Y - 140);
    addGround('tile_ground_harbour_row', 120, DISTRICT_SPLIT_Y, DISTRICT_SPLIT_X - 120, SEA_START_Y - DISTRICT_SPLIT_Y);
    addGround('tile_ground_marina_hills', DISTRICT_SPLIT_X, DISTRICT_SPLIT_Y, BAY_EAST_X - DISTRICT_SPLIT_X, SEA_START_Y - DISTRICT_SPLIT_Y);

    // 3. Curbs & Tiled Roads
    const curbs = new Graphics();
    for (const r of ROADS) {
      curbs.rect(r.x - 10, r.y - 10, r.w + 20, r.h + 20).fill(0x253848);
    }
    groundContainer.addChild(curbs);

    for (const r of ROADS) {
      const roadTile = new TilingSprite({
        texture: this.tex(r.orientation === 'h' ? 'tile_road_h' : 'tile_road_v'),
        width: r.w,
        height: r.h,
      });
      roadTile.position.set(r.x, r.y);
      groundContainer.addChild(roadTile);
    }

    // 4. Stunt Ramps & Film Reels
    for (const ramp of STUNT_RAMPS) {
      const spr = new Sprite(this.tex('prop_ramp_todo'));
      spr.anchor.set(0.5);
      spr.position.set(ramp.x, ramp.y);
      spr.rotation = ramp.angle;
      spr.scale.set(ramp.length / 64, ramp.width / 44);
      this.rampLayer.addChild(spr);
      this.rampSprites.push({ id: ramp.id, spr });
    }

    for (const reel of FILM_REELS) {
      const spr = new Sprite(this.tex('prop_film_reel'));
      spr.anchor.set(0.5);
      spr.position.set(reel.x, reel.y);
      this.reelLayer.addChild(spr);
      this.reelSprites.push({ id: reel.id, x: reel.x, y: reel.y, spr });
    }

    // 5. Layered Building Facades, Tiled Rooftops, Rooftop Props, Posters, Awnings & Dual-Script Neon Signs
    const wallAndShadowGfx = new Graphics();
    this.buildingLayer.addChild(wallAndShadowGfx);

    const roofContainer = new Container();
    const detailContainer = new Container();
    const signContainer = new Container();
    this.buildingLayer.addChild(roofContainer, detailContainer, signContainer);

    const glowTex = this.tex('fx_glow_soft');

    for (const b of BUILDINGS) {
      const off = b.heightOffset * 0.45;
      const roofH = b.h - off * 0.4;

      // Drop shadow & front extruded wall
      wallAndShadowGfx.rect(b.x + 10, b.y + 12, b.w, b.h).fill({ color: 0x040a11, alpha: 0.56 });
      wallAndShadowGfx.rect(b.x, b.y, b.w, b.h).fill(parseCssColorToHex(b.wallColor, 0x162230));

      // Tiled Rooftop
      const roof = new TilingSprite({
        texture: this.tex(`tile_roof_${b.district}`),
        width: b.w,
        height: roofH,
      });
      roof.position.set(b.x, b.y - off);
      roofContainer.addChild(roof);

      // Rooftop parapet trim
      const trim = new Graphics();
      trim
        .rect(b.x + 2, b.y - off + 2, b.w - 4, roofH - 4)
        .stroke({ color: 0x82afc8, alpha: 0.22, width: 2 });
      detailContainer.addChild(trim);

      // Rooftop AC unit & Water Tank sprites
      if (b.w >= 110 && roofH >= 72) {
        const ac = new Sprite(this.tex('prop_ac_unit'));
        ac.anchor.set(0.5);
        ac.position.set(b.x + 28, b.y - off + 26);
        ac.scale.set(1.1);
        detailContainer.addChild(ac);

        const tank = new Sprite(this.tex('prop_water_tank'));
        tank.anchor.set(0.5);
        tank.position.set(b.x + b.w - 30, b.y - off + 28);
        tank.scale.set(1.05);
        detailContainer.addChild(tank);
      }

      // 1987 Hand-Painted Film Posters
      if (b.hasPosters) {
        for (let px = b.x + 36; px < b.x + b.w - 30; px += 58) {
          const poster = new Sprite(this.tex('prop_posters'));
          poster.anchor.set(0.5);
          poster.position.set(px, b.y + b.h - 7);
          detailContainer.addChild(poster);
        }
      }

      // Tea Stall Striped Awning
      if (b.isTeaStall) {
        const awning = new Sprite(this.tex('prop_awning_tea'));
        awning.anchor.set(0.5);
        awning.position.set(b.x + Math.min(48, b.w * 0.4), b.y + b.h - 4);
        detailContainer.addChild(awning);
      }

      // Rooftop Landmark Label
      if (b.label) {
        const lbl = new Text({
          text: b.label,
          style: {
            fontFamily: 'Silkscreen, monospace',
            fontSize: 11,
            fontWeight: '700',
            fill: 0xdceef8,
          },
        });
        lbl.alpha = 0.46;
        lbl.anchor.set(0.5);
        lbl.position.set(b.x + b.w / 2, b.y - off + roofH * 0.54);
        detailContainer.addChild(lbl);
      }

      // Hanging Dual-Script Neon Sign + Bloom Halo + Wet-Road Reflection
      if (b.neonSign) {
        const sign = b.neonSign;
        const signHex = parseCssColorToHex(sign.color, 0xff2e88);
        const sx =
          sign.side === 'left'
            ? b.x - 6
            : sign.side === 'right'
              ? b.x + b.w + 6
              : b.x + b.w / 2;
        const sy =
          sign.side === 'top'
            ? b.y - off - 6
            : sign.side === 'bottom'
              ? b.y + b.h + 4
              : b.y + b.h / 2;

        const mainTxt = new Text({
          text: sign.text,
          style: {
            fontFamily: 'Silkscreen, monospace',
            fontSize: 10,
            fontWeight: '700',
            fill: signHex,
          },
        });
        mainTxt.anchor.set(0.5);
        const boxW = Math.max(54, mainTxt.width + 18);
        const boxH = sign.subText ? 26 : 18;

        const frame = new Graphics();
        frame
          .rect(sx - boxW / 2, sy - 11, boxW, boxH)
          .fill(0x040a11)
          .stroke({ color: signHex, width: 1.8 });
        signContainer.addChild(frame);

        mainTxt.position.set(sx, sy - 2);
        signContainer.addChild(mainTxt);

        if (sign.subText) {
          const subTxt = new Text({
            text: sign.subText,
            style: {
              fontFamily: 'Plus Jakarta Sans, sans-serif',
              fontSize: 9,
              fontWeight: '600',
              fill: 0xe6f1f5,
            },
          });
          subTxt.anchor.set(0.5);
          subTxt.position.set(sx, sy + 9);
          signContainer.addChild(subTxt);
        }

        // Additive Neon Bloom Halo
        const halo = new Sprite(glowTex);
        halo.anchor.set(0.5);
        halo.position.set(sx, sy);
        halo.tint = signHex;
        halo.scale.set(1.5);
        halo.alpha = 0.45;
        this.lightingLayer.addChild(halo);

        // Wet-Road Elongated Neon Reflection
        const reflection = new Sprite(glowTex);
        reflection.anchor.set(0.5);
        reflection.position.set(sx, sy + 42);
        reflection.tint = signHex;
        reflection.scale.set(1.35, 0.85);
        reflection.alpha = 0.36;
        this.wetReflectionLayer.addChild(reflection);

        this.neonLightRefs.push({ halo, reflection, seed: sx * 0.13 + sy * 0.07 });
      }
    }

    // 6. Coastal Palms & Marina Lighthouse
    for (const palm of PALM_TREES) {
      const spr = new Sprite(this.tex('prop_palm_tree'));
      spr.anchor.set(0.5);
      spr.position.set(palm.x, palm.y);
      const sc = palm.r / 24;
      spr.scale.set(sc);
      detailContainer.addChild(spr);
      this.palmSprites.push({ baseX: palm.x, y: palm.y, spr });
    }

    const lh = LANDMARKS.lighthouse;
    if (lh) {
      const lhSpr = new Sprite(this.tex('prop_lighthouse'));
      lhSpr.anchor.set(0.5);
      lhSpr.position.set(lh.x, lh.y + 38);
      lhSpr.scale.set(1.05);
      detailContainer.addChild(lhSpr);
    }

    // 7. Static Streetlamp Glow Pools (Sodium Amber / Neon Film Street)
    for (const lamp of STREET_LAMPS) {
      const spr = new Sprite(glowTex);
      spr.anchor.set(0.5);
      spr.position.set(lamp.x, lamp.y);
      spr.tint = parseCssColorToHex(lamp.color, 0xff9e3d);
      spr.scale.set(1.85);
      spr.alpha = 0.36;
      this.lightingLayer.addChild(spr);
      this.lampSprites.push(spr);
    }
  }

  public resize(width: number, height: number, dpr: number): void {
    if (this.disposed) return;
    this.viewW = Math.max(320, Math.floor(width));
    this.viewH = Math.max(240, Math.floor(height));
    this.app.renderer.resolution = dpr;
    this.app.renderer.resize(this.viewW, this.viewH);
  }

  public getViewportSize(): ViewportSize {
    return { width: this.viewW, height: this.viewH };
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    try {
      this.app.stage.filters = null;
      this.crtFilter?.destroy();
      for (const tex of this.textures.values()) {
        tex.destroy(false);
      }
      this.textures.clear();
      this.fallbackTexture.destroy(true);
      this.app.destroy(false, { children: true });
    } catch {
      // ignore teardown issues if WebGL context already lost
    }
  }

  public render(state: RenderWorldState, alpha: number): void {
    if (this.disposed) return;

    const w = this.viewW;
    const h = this.viewH;
    const t = Math.max(0, Math.min(1, alpha));
    const env = state.environment;

    const reducedFlashing = Boolean(state.settings.reducedFlashing);
    const cbPalette = getAccessiblePalette(state.settings.colorblindMode);

    // 1. Camera Transform with Deterministic Shake
    const camX = lerp(state.cam.prevX, state.cam.x, t);
    const camY = lerp(state.cam.prevY, state.cam.y, t);
    const shakeAmt = state.settings.screenShake === false ? 0 : state.cam.shake;
    const shakeX = shakeAmt > 0 ? Math.sin(state.worldTime * 97.3) * shakeAmt : 0;
    const shakeY = shakeAmt > 0 ? Math.cos(state.worldTime * 83.7) * shakeAmt : 0;
    const camLeft = camX - w / 2 + shakeX;
    const camTop = camY - h / 2 + shakeY;

    this.worldContainer.position.set(-camLeft, -camTop);

    // 2. Animated Marina Bay Water Tiles
    const waterTex = this.tex(Math.floor(state.worldTime * 2) % 2 === 0 ? 'tile_water_0' : 'tile_water_1');
    for (const wt of this.waterTiles) {
      wt.texture = waterTex;
      wt.tilePosition.x = Math.sin(state.worldTime * 0.8) * 6;
    }

    // 3. Static Lighting Modulation (Day/Night + Wet-Road Reflections)
    const lightStr = env.nightLightStrength;
    for (const lamp of this.lampSprites) {
      lamp.visible = lightStr > 0.08;
      lamp.alpha = 0.36 * lightStr;
    }
    for (const ref of this.neonLightRefs) {
      const flicker = reducedFlashing
        ? 0.94
        : 0.88 + Math.sin(state.worldTime * 7.5 + ref.seed) * 0.12;
      ref.halo.visible = lightStr > 0.08;
      ref.halo.alpha = 0.44 * lightStr * flicker;
      ref.reflection.visible = lightStr > 0.08 && env.wetness > 0.12;
      ref.reflection.alpha = 0.38 * lightStr * env.wetness * flicker;
    }

    // Sweeping Lighthouse Beam
    this.lighthouseBeam.visible = lightStr > 0.15 && Boolean(LANDMARKS.lighthouse);
    this.lighthouseBeam.rotation = state.worldTime * 0.65;
    this.lighthouseBeam.alpha = 0.55 * lightStr;

    // 4. Skid Marks, Shop Entrances, Police Spike Strips & Active Objective Beacon
    this.decalGraphics.clear();
    for (const s of state.skids) {
      this.decalGraphics
        .moveTo(s.x1, s.y1)
        .lineTo(s.x2, s.y2)
        .stroke({ color: 0x040a11, alpha: s.alpha, width: 3 });
    }

    // Shop / Safehouse entrance zones
    for (const shop of state.shops) {
      if (shop.x < camLeft - 90 || shop.x > camLeft + w + 90 || shop.y < camTop - 90 || shop.y > camTop + h + 90) {
        continue;
      }
      const hex = parseCssColorToHex(shop.accent, 0x00e5ff);
      const pulse = 0.72 + Math.sin(state.worldTime * 3.4 + shop.x * 0.02) * 0.24;
      this.decalGraphics.circle(shop.x, shop.y, 28).fill({ color: hex, alpha: 0.16 * pulse });
      this.decalGraphics.circle(shop.x, shop.y, 22).stroke({ color: hex, alpha: 0.85, width: 2 });
    }

    // Deployable police spike strips
    for (const strip of state.spikeStrips) {
      if (
        strip.x < camLeft - 120 ||
        strip.x > camLeft + w + 120 ||
        strip.y < camTop - 120 ||
        strip.y > camTop + h + 120
      ) {
        continue;
      }
      const cos = Math.cos(strip.angle);
      const sin = Math.sin(strip.angle);
      const halfL = strip.length * 0.5;
      const halfW = strip.width * 0.5;
      const alphaStrip = strip.triggered ? 0.42 : 0.95;
      const corners = [
        strip.x - cos * halfL - sin * halfW,
        strip.y - sin * halfL + cos * halfW,
        strip.x + cos * halfL - sin * halfW,
        strip.y + sin * halfL + cos * halfW,
        strip.x + cos * halfL + sin * halfW,
        strip.y + sin * halfL - cos * halfW,
        strip.x - cos * halfL + sin * halfW,
        strip.y - sin * halfL - cos * halfW,
      ];
      this.decalGraphics
        .poly(corners)
        .fill({ color: 0x1b2733, alpha: alphaStrip })
        .stroke({ color: strip.triggered ? 0x546b7d : 0xff9e3d, alpha: alphaStrip, width: 1.8 });
      // Metallic spike teeth ticks along the strip
      for (let d = -halfL + 8; d < halfL - 6; d += 12) {
        const tx = strip.x + cos * d;
        const ty = strip.y + sin * d;
        this.decalGraphics
          .moveTo(tx - sin * 4, ty + cos * 4)
          .lineTo(tx + sin * 4, ty - cos * 4)
          .stroke({ color: 0xe6f1f5, alpha: alphaStrip, width: 2.5 });
      }
      if (!strip.triggered && (reducedFlashing || Math.sin(state.worldTime * 12) > 0)) {
        this.decalGraphics
          .circle(strip.x - cos * halfL, strip.y - sin * halfL, 4)
          .fill(cbPalette.sirenPrimaryHex);
        this.decalGraphics
          .circle(strip.x + cos * halfL, strip.y + sin * halfL, 4)
          .fill(cbPalette.sirenPrimaryHex);
      }
    }

    if (state.waypoint) {
      const wp = state.waypoint;
      const isCustom = !state.hasActiveMission && state.hasCustomWaypoint;
      const col = isCustom ? 0xffd166 : 0x00e5ff;
      const pulse = (state.worldTime * 2.2) % 1;
      this.decalGraphics
        .circle(wp.x, wp.y, 22 + pulse * 42)
        .stroke({ color: col, alpha: 1 - pulse, width: 3 });
      this.decalGraphics.circle(wp.x, wp.y, 34).fill({ color: col, alpha: 0.24 });
      this.decalGraphics.circle(wp.x, wp.y, 26).stroke({ color: col, alpha: 0.95, width: 2.5 });
    }

    // 5. Puddle Ripples
    this.puddlePool.beginFrame();
    const rippleTex = this.tex('fx_puddle_ripple');
    for (const rp of state.puddleRipples) {
      if (rp.x < camLeft - 40 || rp.x > camLeft + w + 40 || rp.y < camTop - 40 || rp.y > camTop + h + 40) {
        continue;
      }
      const prog = 1 - rp.life / rp.maxLife;
      const spr = this.puddlePool.acquire(rippleTex);
      spr.position.set(rp.x, rp.y);
      const sc = 0.25 + prog * 1.1;
      spr.scale.set(sc);
      spr.alpha = (1 - prog) * 0.68 * env.wetness;
    }
    this.puddlePool.endFrame();

    // 6. Ramps & Film Reels State Sync
    const rampDoneTex = this.tex('prop_ramp_done');
    const rampTodoTex = this.tex('prop_ramp_todo');
    for (const rs of this.rampSprites) {
      rs.spr.texture = state.save.completedJumps.includes(rs.id) ? rampDoneTex : rampTodoTex;
    }
    for (const rl of this.reelSprites) {
      const collected = state.save.collectedReels.includes(rl.id);
      rl.spr.visible = !collected;
      if (!collected) {
        const pulse = 1 + Math.sin(state.worldTime * 5 + rl.x) * 0.14;
        rl.spr.scale.set(pulse);
      }
    }

    // 7. Downed Bodies
    this.bodyPool.beginFrame();
    for (const body of state.downedBodies) {
      if (
        body.x < camLeft - 50 ||
        body.x > camLeft + w + 50 ||
        body.y < camTop - 50 ||
        body.y > camTop + h + 50
      ) {
        continue;
      }
      const spr = this.bodyPool.acquire(this.tex(`char_${body.variant}_death_0`));
      spr.position.set(body.x, body.y);
      spr.scale.set(1.15);
      spr.alpha = Math.min(1, body.life / 1.5);
    }
    this.bodyPool.endFrame();

    // 8. Pre-Rotated 16-Angle Vehicles + Dynamic Headlights & Police Strobes
    this.vehiclePool.beginFrame();
    this.dynamicLightPool.beginFrame();
    const headlightTex = this.tex('fx_headlight_cone');
    const glowTex = this.tex('fx_glow_soft');

    for (const v of state.vehicles) {
      const vx = lerp(v.prevX, v.x, t);
      const vy = lerp(v.prevY, v.y, t);
      if (vx < camLeft - 220 || vx > camLeft + w + 220 || vy < camTop - 220 || vy > camTop + h + 220) {
        continue;
      }
      const vAngle = lerpAngle(v.prevAngle, v.angle, t);
      const spec = VEHICLE_SPECS[v.kind];
      const scale = v.airTimer > 0 ? 1 + Math.sin((v.airTimer / 0.85) * Math.PI) * 0.34 : 1;

      const spr = this.vehiclePool.acquire(this.tex(resolveVehicleFrame(v.kind, vAngle, 16)));
      spr.position.set(vx, vy);
      spr.scale.set(scale);
      spr.tint = v.hitFlash > 0 ? 0xffffff : 0xffffff;
      spr.alpha = v.hitFlash > 0 ? 0.72 : 1;

      // Dynamic Headlight Cone
      if (lightStr > 0.14) {
        const hl = this.dynamicLightPool.acquire(headlightTex);
        hl.anchor.set(0, 0.5);
        hl.position.set(
          vx + Math.cos(vAngle) * (spec.length * 0.45),
          vy + Math.sin(vAngle) * (spec.length * 0.45)
        );
        hl.rotation = vAngle;
        hl.scale.set(1.0, 0.92);
        hl.tint = 0xfff0b8;
        hl.alpha = 0.55 * lightStr;
      }

      // Police Strobe (or calm steady beacon when reducedFlashing is active)
      if (v.isPolice && (state.wantedLevel > 0 || v.driverIsPlayer)) {
        const strobe = this.dynamicLightPool.acquire(glowTex);
        strobe.anchor.set(0.5);
        strobe.position.set(vx, vy);
        strobe.rotation = 0;
        strobe.scale.set(1.75);
        strobe.tint = reducedFlashing
          ? cbPalette.sirenSecondaryHex
          : Math.sin(v.sirenPhase) > 0
            ? cbPalette.sirenPrimaryHex
            : cbPalette.sirenSecondaryHex;
        strobe.alpha = reducedFlashing ? 0.3 : 0.48;
      }
    }
    this.vehiclePool.endFrame();

    // Dynamic Muzzle Flash & Fire Zone Point Lights
    for (const mf of state.muzzleFlashes) {
      const ratio = Math.max(0, mf.life / mf.maxLife);
      const flash = this.dynamicLightPool.acquire(glowTex);
      flash.anchor.set(0.5);
      flash.position.set(mf.x, mf.y);
      flash.rotation = 0;
      const sc = (mf.radius / 60) * (0.7 + ratio * 0.4);
      flash.scale.set(sc);
      flash.tint = parseCssColorToHex(mf.color, 0xffd166);
      flash.alpha = ratio * 0.92;
    }
    if (state.fireZones) {
      for (const fz of state.fireZones) {
        const ratio = Math.max(0, Math.min(1, fz.life / fz.maxLife));
        const glow = this.dynamicLightPool.acquire(glowTex);
        glow.anchor.set(0.5);
        glow.position.set(fz.x, fz.y);
        glow.rotation = 0;
        glow.scale.set((fz.radius / 38) * (0.9 + Math.sin(state.worldTime * 17 + fz.x) * 0.1));
        glow.tint = 0xff6b35;
        glow.alpha = 0.65 * ratio;
      }
    }
    this.dynamicLightPool.endFrame();

    // 9. Animated Characters (NPCs + Player) & Umbrellas
    this.charPool.beginFrame();
    this.umbrellaPool.beginFrame();
    this.npcRingGraphics.clear();

    for (const npc of state.npcs) {
      const nx = lerp(npc.prevX, npc.x, t);
      const ny = lerp(npc.prevY, npc.y, t);
      if (nx < camLeft - 60 || nx > camLeft + w + 60 || ny < camTop - 60 || ny > camTop + h + 60) {
        continue;
      }
      const nAngle = lerpAngle(npc.prevAngle, npc.angle, t);

      // Stealth Guard Vision Cone
      if (npc.isStealthGuard) {
        const range = npc.visionRange ?? 215;
        const halfAngle = npc.visionHalfAngle ?? 0.54;
        const alert = npc.alertLevel ?? 0;
        const coneHex = alert > 60 ? 0xff2e88 : alert > 10 ? 0xff9e3d : 0x00e5ff;
        const coneAlpha = alert > 60 ? 0.28 : alert > 10 ? 0.24 : 0.16;
        const pts: number[] = [nx, ny];
        const steps = 8;
        for (let si = 0; si <= steps; si++) {
          const a = nAngle - halfAngle + (si / steps) * halfAngle * 2;
          pts.push(nx + Math.cos(a) * range, ny + Math.sin(a) * range);
        }
        this.npcRingGraphics
          .poly(pts)
          .fill({ color: coneHex, alpha: coneAlpha })
          .stroke({ color: coneHex, alpha: 0.6, width: 1.4 });
      }

      // Sniper Laser Telegraph Sight
      if (npc.archetype === 'sniper' && (npc.sniperCharge ?? 0) > 0.05) {
        const charge = Math.min(1, (npc.sniperCharge ?? 0) / 1.15);
        this.npcRingGraphics
          .moveTo(nx, ny)
          .lineTo(nx + Math.cos(nAngle) * 440, ny + Math.sin(nAngle) * 440)
          .stroke({ color: 0xff2e88, alpha: 0.35 + charge * 0.6, width: 1.2 + charge * 1.4 });
      }

      if (npc.role === 'boss' && npc.windupTimer > 0) {
        this.npcRingGraphics
          .circle(nx, ny, 22 + npc.windupTimer * 24)
          .stroke({ color: 0xffd166, width: 3 });
      }
      if (npc.isVip) {
        this.npcRingGraphics.circle(nx, ny, 17).stroke({ color: 0x00e5ff, alpha: 0.92, width: 2.4 });
      } else if (npc.isFollowTarget) {
        this.npcRingGraphics.circle(nx, ny, 18).stroke({ color: 0xff2e88, alpha: 0.92, width: 2.4 });
      } else if (npc.role === 'enemy' || npc.role === 'boss') {
        this.npcRingGraphics
          .circle(nx, ny, npc.role === 'boss' ? 20 : 14)
          .stroke({ color: npc.role === 'boss' ? 0xffd166 : 0xff3b5c, alpha: 0.78, width: 2 });
      } else if (npc.role === 'ally') {
        this.npcRingGraphics.circle(nx, ny, 14).stroke({ color: 0x10b981, alpha: 0.8, width: 2 });
      } else if (npc.role === 'civilian' && npc.pedState === 'call_police') {
        this.npcRingGraphics.circle(nx, ny, 15).stroke({ color: 0xff3b5c, alpha: 0.9, width: 2.2 });
        this.npcRingGraphics.circle(nx, ny - 22, 3.5).fill(0xff3b5c);
      } else if (npc.role === 'civilian' && npc.pedState === 'cower') {
        this.npcRingGraphics.circle(nx, ny, 12).stroke({ color: 0xffd166, alpha: 0.65, width: 1.5 });
      }

      const variant =
        npc.spriteVariant ??
        (npc.role === 'boss'
          ? 'boss_rathnavel'
          : npc.role === 'police'
            ? 'police'
            : npc.role === 'ally'
              ? 'ally'
              : npc.role === 'enemy'
                ? 'enemy_guard'
                : 'civilian_a');
      const dir = angleToCardinal(nAngle);
      const moving = Math.hypot(npc.vx, npc.vy) > 12;
      const animState =
        npc.hitFlash > 0
          ? 'hurt'
          : (npc.shootAnimTimer ?? 0) > 0
            ? 'shoot'
            : moving
              ? 'walk'
              : 'idle';
      const spr = this.charPool.acquire(
        this.tex(resolveCharacterFrame(variant, animState, dir, npc.walkCycle ?? 0))
      );
      spr.position.set(nx, ny - 4);
      spr.scale.set(npc.role === 'boss' ? 1.35 : 1.15);

      if (npc.hasUmbrella) {
        const umb = this.umbrellaPool.acquire(
          this.tex(`prop_umbrella_${(npc.umbrellaIndex ?? 0) % 6}`)
        );
        umb.position.set(nx, ny - 6);
        umb.scale.set(1.05);
      }
    }
    this.charPool.endFrame();
    this.umbrellaPool.endFrame();

    // Player Character Sprite
    if (state.mode !== 'TITLE_DEMO' && state.player.vehicleId === null) {
      const p = state.player;
      const px = lerp(p.prevX, p.x, t);
      const py = lerp(p.prevY, p.y, t);
      const pAngle = lerpAngle(p.prevAngle, p.angle, t);

      const dodging = (p.dodgeTimer ?? 0) > 0;
      this.npcRingGraphics
        .circle(px, py, dodging ? 19 : 15)
        .stroke({ color: 0x00e5ff, alpha: dodging ? 0.95 : 0.58, width: dodging ? 3.2 : 1.8 });
      if (dodging) {
        this.npcRingGraphics.circle(px, py, 19).fill({ color: 0x00e5ff, alpha: 0.2 });
      }
      if (p.meleeSwingTimer > 0) {
        const r = p.weapon === 'pipe' ? 32 : 22;
        this.npcRingGraphics
          .arc(px + Math.cos(pAngle) * 6, py + Math.sin(pAngle) * 6, r, pAngle - 0.85, pAngle + 0.85)
          .stroke({ color: p.weapon === 'pipe' ? 0xff9e3d : 0xffd166, width: 4 });
      }

      const dir = angleToCardinal(pAngle);
      const moving = Math.hypot(p.vx, p.vy) > 10;
      const animState =
        p.hitFlash > 0
          ? 'hurt'
          : p.meleeSwingTimer > 0
            ? 'melee'
            : (p.shootAnimTimer ?? 0) > 0
              ? 'shoot'
              : moving
                ? 'walk'
                : 'idle';
      this.playerSprite.visible = true;
      this.playerSprite.texture = this.tex(
        resolveCharacterFrame(state.playerOutfit ?? 'kai', animState, dir, p.walkCycle)
      );
      this.playerSprite.position.set(px, py - 4);
    } else {
      this.playerSprite.visible = false;
    }

    // 10. Molotov Fire Zones, Thrown Projectiles, Bullets & Sprite Particles
    this.bulletGraphics.clear();
    if (state.fireZones) {
      for (const fz of state.fireZones) {
        const lifeRatio = Math.max(0, Math.min(1, fz.life / fz.maxLife));
        const flicker = 0.88 + Math.sin(state.worldTime * 19 + fz.x) * 0.12;
        this.bulletGraphics
          .circle(fz.x, fz.y, fz.radius)
          .fill({ color: 0xff6b35, alpha: 0.36 * lifeRatio * flicker });
        this.bulletGraphics
          .circle(fz.x, fz.y, fz.radius * 0.56)
          .fill({ color: 0xffd166, alpha: 0.55 * lifeRatio * flicker });
      }
    }
    if (state.thrownProjectiles) {
      for (const pr of state.thrownProjectiles) {
        const py = pr.y - pr.z * 0.55;
        this.bulletGraphics.circle(pr.x, pr.y + 4, 4.5).fill({ color: 0x040a11, alpha: 0.45 });
        if (pr.kind === 'molotov') {
          this.bulletGraphics.circle(pr.x, py, 5).fill(0xff9e3d);
          this.bulletGraphics.circle(pr.x + 2, py - 4, 3).fill(0xffd166);
        } else {
          this.bulletGraphics.circle(pr.x, py, 5).fill(0x10b981);
          if (Math.sin(state.worldTime * 22) > 0) {
            this.bulletGraphics.circle(pr.x, py, 2.5).fill(0xff3b5c);
          }
        }
      }
    }
    for (const b of state.bullets) {
      const bx = lerp(b.prevX, b.x, t);
      const by = lerp(b.prevY, b.y, t);
      this.bulletGraphics
        .moveTo(bx, by)
        .lineTo(bx - b.vx * 0.025, by - b.vy * 0.025)
        .stroke({ color: parseCssColorToHex(b.color, 0xffd166), width: 2.5 });
    }

    this.particlePool.beginFrame();
    const smokeTex = this.tex('fx_smoke_puff');
    const dotTex = this.tex('fx_particle_dot');
    for (const p of state.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      if (p.kind === 'spark') {
        this.bulletGraphics
          .moveTo(p.x, p.y)
          .lineTo(p.x - p.vx * 0.035, p.y - p.vy * 0.035)
          .stroke({ color: parseCssColorToHex(p.color, 0xff9e3d), alpha: a, width: 2 });
      } else if (p.kind === 'smoke') {
        const growth = 1 + (1 - a) * 0.9;
        const spr = this.particlePool.acquire(smokeTex);
        spr.position.set(p.x, p.y);
        spr.scale.set((p.size / 10) * growth);
        spr.tint = 0xdbeeff;
        spr.alpha = a * 0.58;
      } else {
        const spr = this.particlePool.acquire(dotTex);
        spr.position.set(p.x, p.y);
        spr.scale.set(Math.max(0.25, p.size / 6));
        spr.tint = parseCssColorToHex(p.color, 0x00e5ff);
        spr.alpha = a;
      }
    }
    this.particlePool.endFrame();

    // 11. Animated Coastal Palms & Hanging Laundry Lines
    for (const palm of this.palmSprites) {
      palm.spr.x = palm.baseX + Math.sin(state.worldTime * 2.2 + palm.baseX * 0.02) * 3;
    }

    this.laundryGraphics.clear();
    const clothPalette = [0xff2e88, 0xffd166, 0x00e5ff, 0xe6f1f5, 0xff9e3d];
    for (const line of LAUNDRY_LINES) {
      this.laundryGraphics
        .moveTo(line.x1, line.y1)
        .lineTo(line.x2, line.y2)
        .stroke({ color: 0xc8dce6, alpha: 0.35, width: 1 });
      for (let lt = 0.2; lt <= 0.8; lt += 0.2) {
        const cx = line.x1 + (line.x2 - line.x1) * lt;
        const cy = line.y1 + (line.y2 - line.y1) * lt + Math.sin(state.worldTime * 4 + cx) * 2;
        const col = clothPalette[Math.floor((cx + cy) * 0.1) % clothPalette.length];
        this.laundryGraphics.rect(cx - 4, cy, 8, 9).fill(col);
      }
    }

    // 12. Player Waypoint Arrow
    this.waypointGraphics.clear();
    if (state.mode === 'PLAYING' && state.waypoint) {
      const px = lerp(state.player.prevX, state.player.x, t);
      const py = lerp(state.player.prevY, state.player.y, t);
      const dx = state.waypoint.x - px;
      const dy = state.waypoint.y - py;
      if (Math.hypot(dx, dy) >= 110) {
        const a = Math.atan2(dy, dx);
        const radius = state.player.vehicleId !== null ? 58 : 42;
        const ax = px + Math.cos(a) * radius;
        const ay = py + Math.sin(a) * radius;
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        const pts = [
          ax + cos * 10,
          ay + sin * 10,
          ax + cos * -7 - sin * -6,
          ay + sin * -7 + cos * -6,
          ax + cos * -4,
          ay + sin * -4,
          ax + cos * -7 - sin * 6,
          ay + sin * -7 + cos * 6,
        ];
        this.waypointGraphics
          .poly(pts)
          .fill(state.hasActiveMission ? 0x00e5ff : 0xffd166);
      }
    }

    // 13. Continuous Day/Night & Weather Ambient Tint
    this.ambientOverlay.clear();
    if (env.ambientAlpha > 0.005) {
      this.ambientOverlay.rect(0, 0, w, h).fill({ color: env.ambientColor, alpha: env.ambientAlpha });
    }

    // 14. Screen-space Monsoon Rain
    this.rainGraphics.clear();
    if (env.rainDensity > 0.01) {
      const count = Math.floor(state.raindrops.length * env.rainDensity);
      const dx = env.rainWindX * 0.03;
      const rainAlpha = env.weather === 'heavy_monsoon' ? 0.34 : 0.22;
      const rainWidth = env.weather === 'heavy_monsoon' ? 1.4 : 1.1;
      for (let i = 0; i < count; i++) {
        const r = state.raindrops[i];
        this.rainGraphics.moveTo(r.x, r.y).lineTo(r.x + dx, r.y + r.len);
      }
      this.rainGraphics.stroke({ color: 0xafe6ff, alpha: rainAlpha, width: rainWidth });
    }

    // 15. Aim Reticle
    this.reticleGraphics.clear();
    if (
      state.mode === 'PLAYING' &&
      state.player.vehicleId === null &&
      (state.mouseScreenX > 0 || state.mouseScreenY > 0)
    ) {
      const mx = state.mouseScreenX;
      const my = state.mouseScreenY;
      this.reticleGraphics.circle(mx, my, 8).stroke({ color: 0x00e5ff, width: 1.6 });
      this.reticleGraphics
        .moveTo(mx - 13, my)
        .lineTo(mx - 5, my)
        .moveTo(mx + 5, my)
        .lineTo(mx + 13, my)
        .moveTo(mx, my - 13)
        .lineTo(mx, my - 5)
        .moveTo(mx, my + 5)
        .lineTo(mx, my + 13)
        .stroke({ color: 0x00e5ff, width: 1.6 });
    }

    // 16. Toggleable WebGL CRT Shader Filter
    if (this.crtFilter) {
      if (state.settings.crtScanlines) {
        const uniforms = (this.crtFilter.resources as { crtUniforms?: { uniforms: { uTime: number } } })
          .crtUniforms?.uniforms;
        if (uniforms) uniforms.uTime = state.worldTime;
        if (!this.app.stage.filters || this.app.stage.filters.length === 0) {
          this.app.stage.filterArea = this.app.screen;
          this.app.stage.filters = [this.crtFilter];
        }
      } else if (this.app.stage.filters && this.app.stage.filters.length > 0) {
        this.app.stage.filters = null;
      }
    }

    // Submit batched WebGL draw calls
    this.app.render();
  }
}
```

### `src/game/render/renderer.ts` (22 lines)

```ts
import { RenderWorldState } from '../simTypes';

export interface ViewportSize {
  width: number;
  height: number;
}

/**
 * Swappable rendering backend interface.
 * Canvas2DRenderer is the default/fallback implementation; Phase 2 plugs in PixiJS WebGL here.
 */
export interface Renderer {
  readonly kind: 'canvas2d' | 'webgl';
  resize(width: number, height: number, dpr: number): void;
  getViewportSize(): ViewportSize;
  /**
   * Draws a single frame using `alpha` in [0, 1] to interpolate between previous and current fixed steps.
   */
  render(state: RenderWorldState, alpha: number): void;
  dispose(): void;
}
```

### `src/game/rng.ts` (64 lines)

```ts
/**
 * Deterministic seeded PRNG (Mulberry32) for gameplay simulation.
 * Guarantees reproducible AI, spawning, spread, weather, and loot rolls.
 */
export class SeededRng {
  private initialSeed: number;
  private state: number;

  constructor(seed: number = 19870815) {
    this.initialSeed = seed >>> 0;
    this.state = this.initialSeed;
  }

  public getSeed(): number {
    return this.initialSeed;
  }

  public getState(): number {
    return this.state;
  }

  public setSeed(seed: number): void {
    this.initialSeed = seed >>> 0;
    this.state = this.initialSeed;
  }

  public reset(): void {
    this.state = this.initialSeed;
  }

  /** Returns a deterministic float in [0, 1). */
  public next(): number {
    let t = (this.state += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns a float in [min, max). */
  public range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Returns an integer in [min, max] inclusive. */
  public int(min: number, max: number): number {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    return Math.floor(this.next() * (hi - lo + 1)) + lo;
  }

  /** Returns true with probability p in [0, 1]. */
  public chance(p: number): boolean {
    return this.next() < p;
  }

  /** Picks a deterministic element from a non-empty array. */
  public pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('SeededRng.pick called with an empty array');
    }
    return items[Math.floor(this.next() * items.length)];
  }
}
```

### `src/game/save.ts` (609 lines)

```ts
import { DEFAULT_KEY_BINDINGS, sanitizeKeyBindings } from './accessibility';
import {
  ColorblindMode,
  GameSettings,
  KaiOutfitId,
  SaveSlotId,
  SaveSlotMetadata,
  SaveState,
  TouchControlsMode,
  VehicleKind,
  WeaponId,
} from './types';

export const SAVE_KEY = 'marina_nights_save_v1';
export const SAVE_SLOT_PREFIX = 'marina_nights_slot_v3_';
export const ACTIVE_SLOT_KEY = 'marina_nights_active_slot_v3';
export const SETTINGS_KEY = 'marina_nights_settings_v1';
export const CURRENT_SAVE_VERSION = 3;

export const SAVE_SLOTS: readonly SaveSlotId[] = ['slot_1', 'slot_2', 'slot_3', 'autosave'];
export const MANUAL_SAVE_SLOTS: readonly SaveSlotId[] = ['slot_1', 'slot_2', 'slot_3'];

export const SAVE_SLOT_LABELS: Record<SaveSlotId, string> = {
  slot_1: 'Slot 1',
  slot_2: 'Slot 2',
  slot_3: 'Slot 3',
  autosave: 'Autosave',
};

export interface SaveEnvelope {
  version: number;
  slotId: SaveSlotId;
  savedAt: string;
  label: string;
  data: SaveState;
}

const VALID_WEAPONS: readonly WeaponId[] = [
  'fists',
  'pipe',
  'pistol',
  'smg',
  'shotgun',
  'molotov',
  'grenade',
];
const VALID_OUTFITS: readonly KaiOutfitId[] = ['kai', 'kai_pink', 'kai_amber', 'kai_stealth'];
const VALID_VEHICLES: readonly VehicleKind[] = [
  'rusty_sedan',
  'auto_rickshaw',
  'taxi',
  'sports_coupe',
  'police_cruiser',
  'armoured_van',
  'scooter',
  'gold_truck',
  'speedboat',
];

export const DEFAULT_SAVE: SaveState = {
  version: CURRENT_SAVE_VERSION,
  cash: 150,
  completedMissionIds: [],
  completedSideIds: [],
  goldMedalMissionIds: [],
  currentMissionIndex: 0,
  unlockedWeapons: ['fists'],
  collectedReels: [],
  completedJumps: [],
  respect: 0,
  storedVehicles: ['rusty_sedan'],
  ownedOutfits: ['kai'],
  equippedOutfit: 'kai',
};

export const DEFAULT_SETTINGS: GameSettings = {
  crtScanlines: false,
  rainIntensity: 'monsoon',
  muted: false,
  radioEnabled: true,
  sandboxUnlockAll: false,
  rendererPreference: 'webgl',
  locale: 'en',
  subtitlesEnabled: true,
  subtitleSize: 'normal',
  textSpeed: 'normal',
  masterVolume: 0.85,
  musicVolume: 0.75,
  sfxVolume: 0.9,
  radioVolume: 0.8,
  screenShake: true,
  colorblindMode: 'none',
  reducedFlashing: false,
  touchControls: 'auto',
  keyBindings: { ...DEFAULT_KEY_BINDINGS },
};

function sanitizeWeapons(raw: unknown): WeaponId[] {
  if (!Array.isArray(raw)) return ['fists'];
  const valid = raw.filter(
    (w): w is WeaponId => typeof w === 'string' && VALID_WEAPONS.includes(w as WeaponId)
  );
  if (!valid.includes('fists')) valid.unshift('fists');
  return Array.from(new Set(valid));
}

function sanitizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(new Set(raw.filter((item): item is string => typeof item === 'string')));
}

function clampUnit(val: unknown, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(0, Math.min(1, Math.round(val * 100) / 100));
}

/**
 * Migrates legacy (v0/v1/v2/unversioned) or partially corrupted save objects to CURRENT_SAVE_VERSION (v3).
 * Also unwraps SaveEnvelope objects seamlessly if passed directly.
 */
export function migrateSaveState(raw: unknown): SaveState {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_SAVE, unlockedWeapons: [...DEFAULT_SAVE.unlockedWeapons] };
  }

  let record = raw as Record<string, unknown>;
  // Unwrap v3 SaveEnvelope if provided directly
  if (record.data && typeof record.data === 'object' && 'slotId' in record) {
    record = record.data as Record<string, unknown>;
  }

  const rawVersion = typeof record.version === 'number' ? record.version : 1;

  // Legacy v0/v1 compatibility: support old field aliases like `money` or `missionsCompleted`
  const cashSource =
    typeof record.cash === 'number'
      ? record.cash
      : typeof record.money === 'number'
        ? record.money
        : DEFAULT_SAVE.cash;
  const cash = Number.isFinite(cashSource) ? Math.max(0, Math.floor(cashSource)) : DEFAULT_SAVE.cash;

  const completedMissionIds = sanitizeStringArray(
    record.completedMissionIds ?? record.missionsCompleted
  );
  const completedSideIds = sanitizeStringArray(record.completedSideIds);
  const goldMedalMissionIds = sanitizeStringArray(record.goldMedalMissionIds);

  // Clamp mission index within 0..24 and sync forward if legacy save has completed missions
  const rawIndex =
    typeof record.currentMissionIndex === 'number' && Number.isFinite(record.currentMissionIndex)
      ? Math.floor(record.currentMissionIndex)
      : completedMissionIds.length;
  const currentMissionIndex = Math.max(0, Math.min(24, rawIndex));

  const unlockedWeapons = sanitizeWeapons(record.unlockedWeapons);
  const collectedReels = sanitizeStringArray(record.collectedReels);
  const completedJumps = sanitizeStringArray(record.completedJumps);

  const respectSource =
    typeof record.respect === 'number' && Number.isFinite(record.respect)
      ? Math.max(0, Math.floor(record.respect))
      : rawVersion < 2
        ? completedMissionIds.length * 50
        : 0;

  const storedVehicles: VehicleKind[] = Array.isArray(record.storedVehicles)
    ? record.storedVehicles
        .filter((v): v is VehicleKind => typeof v === 'string' && VALID_VEHICLES.includes(v as VehicleKind))
        .slice(0, 4)
    : ['rusty_sedan'];

  const ownedOutfitsRaw: KaiOutfitId[] = Array.isArray(record.ownedOutfits)
    ? record.ownedOutfits.filter(
        (o): o is KaiOutfitId => typeof o === 'string' && VALID_OUTFITS.includes(o as KaiOutfitId)
      )
    : ['kai'];
  if (!ownedOutfitsRaw.includes('kai')) ownedOutfitsRaw.unshift('kai');
  const ownedOutfits = Array.from(new Set(ownedOutfitsRaw));

  const equippedOutfit: KaiOutfitId =
    typeof record.equippedOutfit === 'string' && ownedOutfits.includes(record.equippedOutfit as KaiOutfitId)
      ? (record.equippedOutfit as KaiOutfitId)
      : 'kai';

  const epilogueChoice =
    record.epilogueChoice === 'drive_out' || record.epilogueChoice === 'stay_rebuild'
      ? record.epilogueChoice
      : undefined;

  return {
    version: CURRENT_SAVE_VERSION,
    cash,
    completedMissionIds,
    completedSideIds,
    goldMedalMissionIds,
    currentMissionIndex,
    unlockedWeapons,
    collectedReels,
    completedJumps,
    respect: respectSource,
    storedVehicles,
    ownedOutfits,
    equippedOutfit,
    ...(epilogueChoice ? { epilogueChoice } : {}),
  };
}

export function migrateSaveEnvelope(raw: unknown, slotId: SaveSlotId): SaveEnvelope | null {
  if (!raw || typeof raw !== 'object') return null;
  const rec = raw as Record<string, unknown>;
  const data = migrateSaveState('data' in rec && rec.data ? rec.data : rec);
  const savedAt =
    typeof rec.savedAt === 'string' && !Number.isNaN(Date.parse(rec.savedAt))
      ? rec.savedAt
      : new Date().toISOString();
  const label =
    typeof rec.label === 'string' && rec.label.trim().length > 0
      ? rec.label.trim().slice(0, 40)
      : SAVE_SLOT_LABELS[slotId];

  return {
    version: CURRENT_SAVE_VERSION,
    slotId,
    savedAt,
    label,
    data,
  };
}

export interface CompletionStats {
  totalPct: number;
  storyDone: number;
  storyTotal: number;
  sideDone: number;
  sideTotal: number;
  reelsDone: number;
  reelsTotal: number;
  jumpsDone: number;
  jumpsTotal: number;
  goldDone: number;
  goldTotal: number;
}

export function computeCompletionStats(
  save: SaveState,
  totals?: {
    storyTotal?: number;
    sideTotal?: number;
    reelsTotal?: number;
    jumpsTotal?: number;
    goldTotal?: number;
  }
): CompletionStats {
  const storyTotal = totals?.storyTotal ?? 25;
  const sideTotal = totals?.sideTotal ?? 9;
  const reelsTotal = totals?.reelsTotal ?? 50;
  const jumpsTotal = totals?.jumpsTotal ?? 25;
  const goldTotal = totals?.goldTotal ?? 12;

  const storyDone = Math.min(storyTotal, save.completedMissionIds.length);
  const sideDone = Math.min(sideTotal, (save.completedSideIds ?? []).length);
  const reelsDone = Math.min(reelsTotal, save.collectedReels.length);
  const jumpsDone = Math.min(jumpsTotal, save.completedJumps.length);
  const goldDone = Math.min(goldTotal, (save.goldMedalMissionIds ?? []).length);

  const weighted =
    (storyDone / Math.max(1, storyTotal)) * 40 +
    (sideDone / Math.max(1, sideTotal)) * 15 +
    (reelsDone / Math.max(1, reelsTotal)) * 15 +
    (jumpsDone / Math.max(1, jumpsTotal)) * 15 +
    (goldDone / Math.max(1, goldTotal)) * 15;

  return {
    totalPct: Math.min(100, Math.round(weighted * 10) / 10),
    storyDone,
    storyTotal,
    sideDone,
    sideTotal,
    reelsDone,
    reelsTotal,
    jumpsDone,
    jumpsTotal,
    goldDone,
    goldTotal,
  };
}

function slotKey(slotId: SaveSlotId): string {
  return `${SAVE_SLOT_PREFIX}${slotId}`;
}

export function getActiveSlotId(storage: Pick<Storage, 'getItem'> = localStorage): SaveSlotId {
  try {
    const raw = storage.getItem(ACTIVE_SLOT_KEY);
    if (raw === 'slot_1' || raw === 'slot_2' || raw === 'slot_3' || raw === 'autosave') {
      return raw;
    }
  } catch {
    // ignore
  }
  return 'slot_1';
}

export function setActiveSlotId(
  slotId: SaveSlotId,
  storage: Pick<Storage, 'setItem'> = localStorage
): void {
  try {
    storage.setItem(ACTIVE_SLOT_KEY, slotId);
  } catch {
    // ignore
  }
}

/**
 * Automatically migrates a pre-Phase-6 single-key save (`marina_nights_save_v1`) into `slot_1`
 * if `slot_1` has not yet been created.
 */
export function ensureLegacySaveMigrated(
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): void {
  try {
    if (storage.getItem(slotKey('slot_1'))) return;
    const legacyRaw = storage.getItem(SAVE_KEY);
    if (!legacyRaw) return;
    const parsed = JSON.parse(legacyRaw);
    const migrated = migrateSaveState(parsed);
    const hasProgress =
      migrated.completedMissionIds.length > 0 ||
      migrated.cash > DEFAULT_SAVE.cash ||
      migrated.collectedReels.length > 0 ||
      migrated.completedJumps.length > 0;
    if (!hasProgress) return;
    const envelope: SaveEnvelope = {
      version: CURRENT_SAVE_VERSION,
      slotId: 'slot_1',
      savedAt: new Date().toISOString(),
      label: SAVE_SLOT_LABELS.slot_1,
      data: migrated,
    };
    storage.setItem(slotKey('slot_1'), JSON.stringify(envelope));
  } catch {
    // ignore corrupted legacy data
  }
}

function buildSlotMetadata(slotId: SaveSlotId, env: SaveEnvelope | null): SaveSlotMetadata {
  if (!env) {
    return {
      slotId,
      version: CURRENT_SAVE_VERSION,
      savedAt: null,
      label: SAVE_SLOT_LABELS[slotId],
      isEmpty: true,
      isAutosave: slotId === 'autosave',
      cash: DEFAULT_SAVE.cash,
      completedMissions: 0,
      currentMissionIndex: 0,
      completionPct: 0,
    };
  }
  const stats = computeCompletionStats(env.data);
  return {
    slotId,
    version: env.version,
    savedAt: env.savedAt,
    label: env.label,
    isEmpty: false,
    isAutosave: slotId === 'autosave',
    cash: env.data.cash,
    completedMissions: env.data.completedMissionIds.length,
    currentMissionIndex: env.data.currentMissionIndex,
    completionPct: stats.totalPct,
  };
}

export function listSaveSlots(
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): SaveSlotMetadata[] {
  ensureLegacySaveMigrated(storage);
  return SAVE_SLOTS.map((slotId) => {
    try {
      const raw = storage.getItem(slotKey(slotId));
      if (!raw) return buildSlotMetadata(slotId, null);
      const env = migrateSaveEnvelope(JSON.parse(raw), slotId);
      return buildSlotMetadata(slotId, env);
    } catch {
      return buildSlotMetadata(slotId, null);
    }
  });
}

export function loadSlotSave(
  slotId: SaveSlotId,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): SaveState {
  ensureLegacySaveMigrated(storage);
  try {
    const raw = storage.getItem(slotKey(slotId));
    if (!raw) return migrateSaveState(null);
    const env = migrateSaveEnvelope(JSON.parse(raw), slotId);
    return env ? env.data : migrateSaveState(null);
  } catch {
    return migrateSaveState(null);
  }
}

export function saveToSlot(
  slotId: SaveSlotId,
  state: SaveState,
  storage: Pick<Storage, 'setItem'> = localStorage,
  label?: string
): SaveSlotMetadata {
  const normalized = migrateSaveState(state);
  const envelope: SaveEnvelope = {
    version: CURRENT_SAVE_VERSION,
    slotId,
    savedAt: new Date().toISOString(),
    label: label?.trim() || SAVE_SLOT_LABELS[slotId],
    data: normalized,
  };
  try {
    storage.setItem(slotKey(slotId), JSON.stringify(envelope));
    // Also keep legacy key mirrored for single-key tools
    if (slotId !== 'autosave') {
      storage.setItem(SAVE_KEY, JSON.stringify(normalized));
    }
  } catch {
    // ignore storage quota errors
  }
  return buildSlotMetadata(slotId, envelope);
}

export function autosaveState(
  state: SaveState,
  storage: Pick<Storage, 'setItem'> = localStorage
): SaveSlotMetadata {
  return saveToSlot('autosave', state, storage, 'Autosave');
}

export function deleteSlotSave(
  slotId: SaveSlotId,
  storage: Pick<Storage, 'removeItem'> = localStorage
): void {
  try {
    storage.removeItem(slotKey(slotId));
  } catch {
    // ignore
  }
}

export function hasAnySavedSlot(
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): boolean {
  return listSaveSlots(storage).some((s) => !s.isEmpty);
}

export function exportSlotJson(
  slotId: SaveSlotId,
  storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage
): string {
  const data = loadSlotSave(slotId, storage);
  const envelope: SaveEnvelope = {
    version: CURRENT_SAVE_VERSION,
    slotId,
    savedAt: new Date().toISOString(),
    label: SAVE_SLOT_LABELS[slotId],
    data,
  };
  return JSON.stringify(envelope, null, 2);
}

export function importSlotJson(
  slotId: SaveSlotId,
  rawJson: string,
  storage: Pick<Storage, 'setItem'> = localStorage
): SaveState | null {
  try {
    const parsed = JSON.parse(rawJson);
    const env = migrateSaveEnvelope(parsed, slotId);
    if (!env) return null;
    saveToSlot(slotId, env.data, storage, env.label);
    return env.data;
  } catch {
    return null;
  }
}

export function loadSaveState(storage: Pick<Storage, 'getItem'> = localStorage): SaveState {
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return migrateSaveState(null);
    return migrateSaveState(JSON.parse(raw));
  } catch {
    return migrateSaveState(null);
  }
}

export function hasSavedProgress(storage: Pick<Storage, 'getItem'> = localStorage): boolean {
  try {
    const raw = storage.getItem(SAVE_KEY);
    if (!raw) return false;
    const parsed = migrateSaveState(JSON.parse(raw));
    return parsed.completedMissionIds.length > 0 || parsed.cash > DEFAULT_SAVE.cash;
  } catch {
    return false;
  }
}

export function persistSaveState(
  state: SaveState,
  storage: Pick<Storage, 'setItem'> = localStorage
): void {
  try {
    const normalized = migrateSaveState(state);
    storage.setItem(SAVE_KEY, JSON.stringify(normalized));
  } catch {
    // ignore storage quota errors
  }
}

export function resetSaveState(storage: Pick<Storage, 'removeItem'> = localStorage): SaveState {
  try {
    storage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
  return migrateSaveState(null);
}

export function loadSettings(storage: Pick<Storage, 'getItem'> = localStorage): GameSettings {
  try {
    const raw = storage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } };
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    const cbModes: readonly ColorblindMode[] = ['none', 'deuteranopia', 'protanopia', 'tritanopia'];
    const touchModes: readonly TouchControlsMode[] = ['auto', 'on', 'off'];
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      rainIntensity:
        parsed.rainIntensity === 'light' ||
        parsed.rainIntensity === 'monsoon' ||
        parsed.rainIntensity === 'storm'
          ? parsed.rainIntensity
          : DEFAULT_SETTINGS.rainIntensity,
      rendererPreference:
        parsed.rendererPreference === 'canvas2d' || parsed.rendererPreference === 'webgl'
          ? parsed.rendererPreference
          : DEFAULT_SETTINGS.rendererPreference,
      locale:
        parsed.locale === 'en' || parsed.locale === 'ta' || parsed.locale === 'hi'
          ? parsed.locale
          : DEFAULT_SETTINGS.locale,
      subtitlesEnabled:
        typeof parsed.subtitlesEnabled === 'boolean'
          ? parsed.subtitlesEnabled
          : DEFAULT_SETTINGS.subtitlesEnabled,
      subtitleSize:
        parsed.subtitleSize === 'normal' || parsed.subtitleSize === 'large'
          ? parsed.subtitleSize
          : DEFAULT_SETTINGS.subtitleSize,
      textSpeed:
        parsed.textSpeed === 'slow' ||
        parsed.textSpeed === 'normal' ||
        parsed.textSpeed === 'fast' ||
        parsed.textSpeed === 'instant'
          ? parsed.textSpeed
          : DEFAULT_SETTINGS.textSpeed,
      masterVolume: clampUnit(parsed.masterVolume, DEFAULT_SETTINGS.masterVolume ?? 0.85),
      musicVolume: clampUnit(parsed.musicVolume, DEFAULT_SETTINGS.musicVolume ?? 0.75),
      sfxVolume: clampUnit(parsed.sfxVolume, DEFAULT_SETTINGS.sfxVolume ?? 0.9),
      radioVolume: clampUnit(parsed.radioVolume, DEFAULT_SETTINGS.radioVolume ?? 0.8),
      screenShake:
        typeof parsed.screenShake === 'boolean' ? parsed.screenShake : DEFAULT_SETTINGS.screenShake,
      colorblindMode:
        typeof parsed.colorblindMode === 'string' &&
        cbModes.includes(parsed.colorblindMode as ColorblindMode)
          ? (parsed.colorblindMode as ColorblindMode)
          : DEFAULT_SETTINGS.colorblindMode,
      reducedFlashing:
        typeof parsed.reducedFlashing === 'boolean'
          ? parsed.reducedFlashing
          : DEFAULT_SETTINGS.reducedFlashing,
      touchControls:
        typeof parsed.touchControls === 'string' &&
        touchModes.includes(parsed.touchControls as TouchControlsMode)
          ? (parsed.touchControls as TouchControlsMode)
          : DEFAULT_SETTINGS.touchControls,
      keyBindings: sanitizeKeyBindings(parsed.keyBindings),
    };
  } catch {
    return { ...DEFAULT_SETTINGS, keyBindings: { ...DEFAULT_KEY_BINDINGS } };
  }
}

export function persistSettings(
  settings: GameSettings,
  storage: Pick<Storage, 'setItem'> = localStorage
): void {
  try {
    storage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}

```

### `src/game/simTypes.ts` (288 lines)

```ts
import { CharacterSpriteVariant } from './assets/palette';
import { SpatialHashGrid } from './spatialGrid';
import { EnvironmentState } from './systems/environment';
import {
  BuildingRect,
  EnemyArchetype,
  GameSettings,
  KaiOutfitId,
  SaveState,
  ShopEntrance,
  VehicleKind,
  WeaponId,
} from './types';

export type EngineMode = 'TITLE_DEMO' | 'PLAYING' | 'PAUSED' | 'CUTSCENE';
export type TimeOfDay = 'night' | 'dawn' | 'monsoon_storm' | 'sunrise';
export type PedestrianState = 'wander' | 'flee' | 'cower' | 'call_police';
export type TacticalRole = 'assault' | 'flank_left' | 'flank_right' | 'cover';

export interface PlayerState {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  angle: number;
  prevAngle: number;
  hp: number;
  maxHp: number;
  armour: number;
  maxArmour: number;
  weapon: WeaponId;
  attackCooldown: number;
  meleeSwingTimer: number;
  shootAnimTimer?: number;
  hitFlash: number;
  vehicleId: number | null;
  walkCycle: number;
  dodgeTimer?: number;
  dodgeCooldown?: number;
  dodgeDirX?: number;
  dodgeDirY?: number;
}

export interface CameraState {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  shake: number;
  demoTime: number;
}

export interface VehicleEntity {
  id: number;
  kind: VehicleKind;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  angle: number;
  prevAngle: number;
  hp: number;
  maxHp: number;
  isTraffic: boolean;
  isPolice: boolean;
  isMissionVehicle?: boolean;
  isRoadblock?: boolean;
  driverIsPlayer: boolean;
  airTimer: number;
  sirenPhase: number;
  aiLaneDir: number; // 0:E, 1:S, 2:W, 3:N
  aiTurnCooldown: number;
  laneEdgeId?: number;
  laneProgress?: number;
  hornCooldown?: number;
  tiresPopped?: boolean;
  turboTuned?: boolean;
  hitFlash: number;
}

export interface NpcEntity {
  id: number;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  angle: number;
  prevAngle: number;
  hp: number;
  maxHp: number;
  role: 'civilian' | 'enemy' | 'police' | 'ally' | 'boss';
  spriteVariant?: CharacterSpriteVariant;
  name?: string;
  shirtColor: string;
  hasUmbrella: boolean;
  umbrellaColor: string;
  umbrellaIndex?: number;
  weapon: WeaponId;
  fireCooldown: number;
  aiTimer: number;
  windupTimer: number;
  hitFlash: number;
  shootAnimTimer?: number;
  walkCycle?: number;
  targetX: number;
  targetY: number;
  isMissionTarget?: boolean;
  pedState?: PedestrianState;
  pedStateTimer?: number;
  callReported?: boolean;
  path?: Array<{ x: number; y: number }>;
  pathIdx?: number;
  pathCooldown?: number;
  tacticalRole?: TacticalRole;
  inCover?: boolean;
  archetype?: EnemyArchetype;
  bossPhase?: number;
  bossMolotovCooldown?: number;
  sniperCharge?: number;
  isStealthGuard?: boolean;
  visionRange?: number;
  visionHalfAngle?: number;
  alertLevel?: number;
  patrolPoints?: Array<{ x: number; y: number }>;
  patrolIdx?: number;
  isVip?: boolean;
  isFollowTarget?: boolean;
  followWaypoints?: Array<{ x: number; y: number }>;
  followIdx?: number;
}

export interface SpikeStripEntity {
  id: number;
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
  triggered: boolean;
}

export interface DownedBody {
  x: number;
  y: number;
  variant: CharacterSpriteVariant;
  life: number;
  maxLife: number;
}

export interface MuzzleFlashLight {
  x: number;
  y: number;
  color: string;
  radius: number;
  life: number;
  maxLife: number;
}

export interface PuddleRipple {
  x: number;
  y: number;
  life: number;
  maxLife: number;
}

export interface BulletEntity {
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  damage: number;
  fromPlayerOrAlly: boolean;
  life: number;
  color: string;
}

export interface ThrownProjectile {
  id: number;
  kind: 'molotov' | 'grenade';
  x: number;
  y: number;
  vx: number;
  vy: number;
  z: number;
  vz: number;
  fuse: number;
  fromPlayer: boolean;
}

export interface FireZone {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  damageTick: number;
  fromPlayer: boolean;
}

export interface ParticleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  kind?: 'dot' | 'smoke' | 'spark';
}

export interface SkidMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

export interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
}

export interface WorldCollision {
  buildingGrid: SpatialHashGrid<BuildingRect>;
  collidesBuilding: (x: number, y: number, r: number) => boolean;
  isBlockedForFoot: (x: number, y: number, r: number) => boolean;
  isBlockedForVehicle: (x: number, y: number, r: number) => boolean;
  isBlockedForBoat?: (x: number, y: number, r: number) => boolean;
  findSafeSpotNear: (x: number, y: number) => { x: number; y: number };
}

export interface RenderWorldState {
  mode: EngineMode;
  worldTime: number;
  timeOfDay: TimeOfDay;
  environment: EnvironmentState;
  settings: GameSettings;
  save: SaveState;
  player: PlayerState;
  playerOutfit: KaiOutfitId;
  cam: CameraState;
  wantedLevel: number;
  hasActiveMission: boolean;
  waypoint: { x: number; y: number } | null;
  hasCustomWaypoint: boolean;
  mouseScreenX: number;
  mouseScreenY: number;
  vehicles: readonly VehicleEntity[];
  npcs: readonly NpcEntity[];
  spikeStrips: readonly SpikeStripEntity[];
  shops: readonly ShopEntrance[];
  downedBodies: readonly DownedBody[];
  muzzleFlashes: readonly MuzzleFlashLight[];
  puddleRipples: readonly PuddleRipple[];
  bullets: readonly BulletEntity[];
  thrownProjectiles?: readonly ThrownProjectile[];
  fireZones?: readonly FireZone[];
  particles: readonly ParticleEntity[];
  skids: readonly SkidMark[];
  raindrops: readonly RainDrop[];
}

export function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function lerpAngle(a: number, b: number, t: number): number {
  return a + normalizeAngle(b - a) * t;
}
```

### `src/game/spatialGrid.ts` (125 lines)

```ts
export interface AabbItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Uniform spatial hash grid for O(1) broad-phase collision queries against static buildings/AABBs.
 */
export class SpatialHashGrid<T extends AabbItem> {
  private readonly cellSize: number;
  private readonly cells = new Map<string, T[]>();
  private readonly allItems: T[] = [];

  constructor(cellSize = 256) {
    if (cellSize <= 0) {
      throw new Error('SpatialHashGrid cellSize must be > 0');
    }
    this.cellSize = cellSize;
  }

  public getCellSize(): number {
    return this.cellSize;
  }

  public get size(): number {
    return this.allItems.length;
  }

  public clear(): void {
    this.cells.clear();
    this.allItems.length = 0;
  }

  public insert(item: T): void {
    this.allItems.push(item);
    const minCx = this.toCell(item.x);
    const maxCx = this.toCell(item.x + item.w);
    const minCy = this.toCell(item.y);
    const maxCy = this.toCell(item.y + item.h);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const key = `${cx},${cy}`;
        let bucket = this.cells.get(key);
        if (!bucket) {
          bucket = [];
          this.cells.set(key, bucket);
        }
        bucket.push(item);
      }
    }
  }

  public insertAll(items: readonly T[]): void {
    for (const item of items) {
      this.insert(item);
    }
  }

  /** Returns deduplicated items whose cells overlap the query rectangle. */
  public queryRect(x: number, y: number, w: number, h: number): T[] {
    const minCx = this.toCell(x);
    const maxCx = this.toCell(x + w);
    const minCy = this.toCell(y);
    const maxCy = this.toCell(y + h);

    const seen = new Set<string>();
    const result: T[] = [];

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(`${cx},${cy}`);
        if (!bucket) continue;
        for (const item of bucket) {
          if (seen.has(item.id)) continue;
          seen.add(item.id);
          if (
            x + w > item.x &&
            x < item.x + item.w &&
            y + h > item.y &&
            y < item.y + item.h
          ) {
            result.push(item);
          }
        }
      }
    }
    return result;
  }

  /** Returns deduplicated items whose AABB overlaps a circle (expanded AABB test). */
  public queryCircle(cx: number, cy: number, r: number): T[] {
    return this.queryRect(cx - r, cy - r, r * 2, r * 2);
  }

  /** Fast circle-vs-AABB broad-phase + exact AABB intersection check (zero allocations in common miss case). */
  public collidesCircle(x: number, y: number, r: number): boolean {
    const minCx = this.toCell(x - r);
    const maxCx = this.toCell(x + r);
    const minCy = this.toCell(y - r);
    const maxCy = this.toCell(y + r);

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const bucket = this.cells.get(`${cx},${cy}`);
        if (!bucket) continue;
        for (let i = 0; i < bucket.length; i++) {
          const b = bucket[i];
          if (x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + b.h) {
            return true;
          }
        }
      }
    }
    return false;
  }

  private toCell(coord: number): number {
    return Math.floor(coord / this.cellSize);
  }
}
```

### `src/game/systems/ai.ts` (683 lines)

```ts
import { SeededRng } from '../rng';
import { NpcEntity, PlayerState, WorldCollision, normalizeAngle } from '../simTypes';
import { WEAPONS } from '../worldData';
import { NpcBulletOptions } from './combat';
import { NavGrid } from './navGrid';

export interface AiHooks {
  onFireNpcBullet: (
    npc: NpcEntity,
    friendly: boolean,
    angleOffset?: number,
    opts?: NpcBulletOptions
  ) => void;
  onMeleeDamagePlayer: (damage: number) => void;
  onPedestrianReportedCrime?: (x: number, y: number) => void;
  onStealthSpotted?: (guard: NpcEntity) => void;
  onBossPhaseChange?: (boss: NpcEntity, newPhase: number) => void;
  onBossThrowMolotov?: (boss: NpcEntity, angle: number) => void;
}

const MAX_ASTAR_PER_TICK = 3;

export class AiSystem {
  public lastTickPathQueries = 0;

  constructor(
    private readonly rng: SeededRng,
    private readonly collision: WorldCollision,
    private readonly navGrid?: NavGrid
  ) {}

  /**
   * Alerts nearby civilians to gunfire or high-speed crashes so they flee,
   * cower in place, or attempt to call the police.
   */
  public alertPedestrians(
    npcs: NpcEntity[],
    threatX: number,
    threatY: number,
    radius: number,
    kind: 'gunfire' | 'crash'
  ): number {
    let alerted = 0;
    for (const npc of npcs) {
      if (npc.role !== 'civilian') continue;
      const dist = Math.hypot(npc.x - threatX, npc.y - threatY);
      if (dist > radius) continue;

      const roll = this.rng.next();
      const fleeChance = kind === 'gunfire' ? 0.52 : 0.62;
      const cowerChance = kind === 'gunfire' ? 0.24 : 0.22;

      if (roll < fleeChance) {
        npc.pedState = 'flee';
        npc.pedStateTimer = this.rng.range(4.2, 6.8);
        npc.hasUmbrella = false;
        const away = Math.atan2(npc.y - threatY, npc.x - threatX) + this.rng.range(-0.35, 0.35);
        npc.targetX = npc.x + Math.cos(away) * 380;
        npc.targetY = npc.y + Math.sin(away) * 380;
        npc.path = undefined;
        npc.pathCooldown = 0;
      } else if (roll < fleeChance + cowerChance) {
        npc.pedState = 'cower';
        npc.pedStateTimer = this.rng.range(3.2, 5.2);
        npc.vx = 0;
        npc.vy = 0;
        npc.path = undefined;
      } else {
        npc.pedState = 'call_police';
        npc.pedStateTimer = 2.6;
        npc.callReported = false;
        npc.vx = 0;
        npc.vy = 0;
        npc.path = undefined;
      }
      alerted++;
    }
    return alerted;
  }

  public update(
    dt: number,
    worldTime: number,
    player: PlayerState,
    npcs: NpcEntity[],
    hooks: AiHooks
  ): void {
    let astarBudget = MAX_ASTAR_PER_TICK;
    this.lastTickPathQueries = 0;

    const requestPath = (
      npc: NpcEntity,
      gx: number,
      gy: number,
      preferSidewalk: boolean,
      maxExpanded = 320
    ): boolean => {
      if (!this.navGrid || astarBudget <= 0) return false;
      astarBudget--;
      this.lastTickPathQueries++;
      const path = this.navGrid.findPath(npc.x, npc.y, gx, gy, {
        preferSidewalk,
        maxExpanded,
      });
      npc.path = path.length > 0 ? path : undefined;
      npc.pathIdx = 0;
      return path.length > 0;
    };

    for (const npc of npcs) {
      npc.hitFlash = Math.max(0, npc.hitFlash - dt);
      npc.shootAnimTimer = Math.max(0, (npc.shootAnimTimer ?? 0) - dt);
      npc.fireCooldown = Math.max(0, npc.fireCooldown - dt);
      npc.aiTimer -= dt;
      npc.pathCooldown = Math.max(0, (npc.pathCooldown ?? 0) - dt);

      if (npc.isFollowTarget) {
        this.stepFollowTarget(dt, npc, player, requestPath);
      } else if (npc.isVip) {
        this.stepVip(dt, npc, player);
      } else if (npc.isStealthGuard) {
        this.stepStealthGuard(dt, npc, player, hooks);
      } else if (npc.role === 'civilian') {
        this.stepCivilian(dt, npc, hooks, requestPath);
      } else if (npc.role === 'ally') {
        this.stepAlly(dt, npc, player, npcs, hooks);
      } else {
        this.stepHostile(dt, worldTime, npc, player, hooks, requestPath);
      }

      if (!(npc.isVip && player.vehicleId !== null)) {
        const nx = npc.x + npc.vx * dt;
        const ny = npc.y + npc.vy * dt;
        if (!this.collision.isBlockedForFoot(nx, npc.y, 11)) npc.x = nx;
        if (!this.collision.isBlockedForFoot(npc.x, ny, 11)) npc.y = ny;
      }

      const spd = Math.hypot(npc.vx, npc.vy);
      if (spd > 8) {
        npc.walkCycle = (npc.walkCycle ?? 0) + dt * (spd * 0.08);
      }
    }
  }

  private stepFollowTarget(
    _dt: number,
    npc: NpcEntity,
    player: PlayerState,
    requestPath: (
      npc: NpcEntity,
      gx: number,
      gy: number,
      preferSidewalk: boolean,
      maxExpanded?: number
    ) => boolean
  ): void {
    const wps = npc.followWaypoints;
    if (!wps || wps.length === 0) {
      npc.vx = 0;
      npc.vy = 0;
      return;
    }

    let idx = npc.followIdx ?? 0;
    const goal = wps[Math.min(idx, wps.length - 1)];
    const distGoal = Math.hypot(goal.x - npc.x, goal.y - npc.y);

    if (distGoal < 36 && idx < wps.length - 1) {
      idx++;
      npc.followIdx = idx;
      npc.path = undefined;
    }

    const activeGoal = wps[Math.min(idx, wps.length - 1)];
    if (Math.hypot(activeGoal.x - npc.x, activeGoal.y - npc.y) < 34 && idx >= wps.length - 1) {
      npc.vx = 0;
      npc.vy = 0;
      npc.angle = Math.atan2(player.y - npc.y, player.x - npc.x);
      return;
    }

    // Rubber-band slightly if Kai falls far behind so the foot chase stays tense & fair
    const distToPlayer = Math.hypot(player.x - npc.x, player.y - npc.y);
    const speed = distToPlayer > 330 ? 112 : 148;

    if (!this.hasLineOfSight(npc.x, npc.y, activeGoal.x, activeGoal.y) && (npc.pathCooldown ?? 0) <= 0) {
      npc.pathCooldown = 0.85;
      requestPath(npc, activeGoal.x, activeGoal.y, false, 340);
    }
    this.steerAlongPathOrTarget(npc, activeGoal.x, activeGoal.y, speed);
  }

  private stepVip(_dt: number, npc: NpcEntity, player: PlayerState): void {
    // Ride inside Kai's vehicle seamlessly when Kai drives
    if (player.vehicleId !== null) {
      npc.x = player.x - Math.cos(player.angle) * 14;
      npc.y = player.y - Math.sin(player.angle) * 14;
      npc.vx = player.vx;
      npc.vy = player.vy;
      npc.angle = player.angle;
      return;
    }

    const dx = player.x - npc.x;
    const dy = player.y - npc.y;
    const dist = Math.hypot(dx, dy);
    if (dist > 52) {
      npc.angle = Math.atan2(dy, dx);
      const spd = dist > 180 ? 168 : 134;
      npc.vx = (dx / dist) * spd;
      npc.vy = (dy / dist) * spd;
    } else {
      npc.vx *= 0.7;
      npc.vy *= 0.7;
    }
  }

  private stepStealthGuard(
    dt: number,
    npc: NpcEntity,
    player: PlayerState,
    hooks: AiHooks
  ): void {
    const pts = npc.patrolPoints;
    if (pts && pts.length >= 2) {
      const idx = npc.patrolIdx ?? 0;
      const wp = pts[idx % pts.length];
      const d = Math.hypot(wp.x - npc.x, wp.y - npc.y);
      if (d < 20) {
        npc.patrolIdx = (idx + 1) % pts.length;
      } else {
        const a = Math.atan2(wp.y - npc.y, wp.x - npc.x);
        const diff = normalizeAngle(a - npc.angle);
        npc.angle += Math.max(-2.6 * dt, Math.min(2.6 * dt, diff));
        npc.vx = Math.cos(npc.angle) * 58;
        npc.vy = Math.sin(npc.angle) * 58;
      }
    } else {
      npc.vx = 0;
      npc.vy = 0;
      npc.angle += dt * 0.55;
    }

    // Vision cone check with LOS occlusion
    const dx = player.x - npc.x;
    const dy = player.y - npc.y;
    const dist = Math.hypot(dx, dy);
    const range = npc.visionRange ?? 215;
    const halfAngle = npc.visionHalfAngle ?? 0.54;
    const angleToPlayer = Math.atan2(dy, dx);
    const angleDiff = Math.abs(normalizeAngle(angleToPlayer - npc.angle));

    const inCone =
      (dist < range && angleDiff <= halfAngle && this.hasLineOfSight(npc.x, npc.y, player.x, player.y)) ||
      (dist < 42 && this.hasLineOfSight(npc.x, npc.y, player.x, player.y));

    if (inCone) {
      const rate = dist < 95 ? 165 : 95;
      npc.alertLevel = Math.min(100, (npc.alertLevel ?? 0) + rate * dt);
      npc.vx *= 0.35;
      npc.vy *= 0.35;
      npc.angle = angleToPlayer;
      if (npc.alertLevel >= 100) {
        hooks.onStealthSpotted?.(npc);
      }
    } else {
      npc.alertLevel = Math.max(0, (npc.alertLevel ?? 0) - 34 * dt);
    }
  }

  private stepCivilian(
    dt: number,
    npc: NpcEntity,
    hooks: AiHooks,
    requestPath: (
      npc: NpcEntity,
      gx: number,
      gy: number,
      preferSidewalk: boolean,
      maxExpanded?: number
    ) => boolean
  ): void {
    const state = npc.pedState ?? 'wander';

    if (state === 'cower') {
      npc.vx *= 0.8;
      npc.vy *= 0.8;
      npc.pedStateTimer = (npc.pedStateTimer ?? 0) - dt;
      if (npc.pedStateTimer <= 0) {
        npc.pedState = 'wander';
      }
      return;
    }

    if (state === 'call_police') {
      npc.vx *= 0.8;
      npc.vy *= 0.8;
      npc.pedStateTimer = (npc.pedStateTimer ?? 0) - dt;
      if (npc.pedStateTimer <= 0) {
        if (!npc.callReported) {
          npc.callReported = true;
          hooks.onPedestrianReportedCrime?.(npc.x, npc.y);
        }
        npc.pedState = 'flee';
        npc.pedStateTimer = 3.5;
        npc.targetX = npc.x + this.rng.range(-260, 260);
        npc.targetY = npc.y + this.rng.range(-260, 260);
      }
      return;
    }

    if (state === 'flee') {
      npc.pedStateTimer = (npc.pedStateTimer ?? 0) - dt;
      if (npc.pedStateTimer <= 0) {
        npc.pedState = 'wander';
        npc.path = undefined;
      } else {
        if ((!npc.path || npc.path.length === 0) && (npc.pathCooldown ?? 0) <= 0) {
          npc.pathCooldown = 0.9;
          requestPath(npc, npc.targetX, npc.targetY, false, 240);
        }
        this.steerAlongPathOrTarget(npc, npc.targetX, npc.targetY, 108);
        return;
      }
    }

    // Standard sidewalk wandering via staggered A*
    if (npc.aiTimer <= 0) {
      npc.aiTimer = this.rng.range(0.45, 0.9);
      const distToGoal = Math.hypot(npc.targetX - npc.x, npc.targetY - npc.y);
      if (distToGoal < 30 || (!npc.path && (npc.pathCooldown ?? 0) <= 0)) {
        if (distToGoal < 30) {
          npc.targetX = npc.x + this.rng.range(-260, 260);
          npc.targetY = npc.y + this.rng.range(-260, 260);
        }
        if ((npc.pathCooldown ?? 0) <= 0) {
          npc.pathCooldown = this.rng.range(1.2, 2.4);
          requestPath(npc, npc.targetX, npc.targetY, true, 260);
        }
      }
    }
    this.steerAlongPathOrTarget(npc, npc.targetX, npc.targetY, 46);
  }

  private stepAlly(
    _dt: number,
    npc: NpcEntity,
    player: PlayerState,
    npcs: readonly NpcEntity[],
    hooks: AiHooks
  ): void {
    const nearestEnemy = this.findNearestHostile(npcs, npc.x, npc.y, 460);
    if (nearestEnemy) {
      const dx = nearestEnemy.x - npc.x;
      const dy = nearestEnemy.y - npc.y;
      const dist = Math.hypot(dx, dy);
      npc.angle = Math.atan2(dy, dx);
      if (dist > 170) {
        npc.vx = (dx / dist) * 108;
        npc.vy = (dy / dist) * 108;
      } else {
        npc.vx = 0;
        npc.vy = 0;
      }
      if (npc.fireCooldown <= 0 && dist < 360) {
        npc.fireCooldown = 0.55;
        hooks.onFireNpcBullet(npc, true);
      }
    } else {
      const dx = player.x - npc.x;
      const dy = player.y - npc.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 85) {
        npc.angle = Math.atan2(dy, dx);
        npc.vx = (dx / dist) * 122;
        npc.vy = (dy / dist) * 122;
      } else {
        npc.vx = 0;
        npc.vy = 0;
      }
    }
  }

  private stepHostile(
    dt: number,
    worldTime: number,
    npc: NpcEntity,
    player: PlayerState,
    hooks: AiHooks,
    requestPath: (
      npc: NpcEntity,
      gx: number,
      gy: number,
      preferSidewalk: boolean,
      maxExpanded?: number
    ) => boolean
  ): void {
    const dx = player.x - npc.x;
    const dy = player.y - npc.y;
    const dist = Math.hypot(dx, dy);
    const archetype = npc.archetype ?? (npc.role === 'boss' ? 'boss_rathnavel' : 'grunt');
    const engageRange =
      npc.role === 'boss' ? 600 : archetype === 'sniper' ? 580 : 480;

    if (dist >= engageRange) {
      npc.vx *= 0.85;
      npc.vy *= 0.85;
      npc.inCover = false;
      npc.sniperCharge = 0;
      return;
    }

    // Multi-phase boss progression for Mission 23 (Port Captain) & Mission 24 (Rathnavel)
    if (npc.role === 'boss') {
      const hpRatio = npc.hp / Math.max(1, npc.maxHp);
      const currentPhase = npc.bossPhase ?? 1;
      if (archetype === 'boss_captain') {
        const nextPhase = hpRatio <= 0.5 ? 2 : 1;
        if (nextPhase > currentPhase) {
          npc.bossPhase = nextPhase;
          hooks.onBossPhaseChange?.(npc, nextPhase);
        }
      } else {
        const nextPhase = hpRatio <= 0.34 ? 3 : hpRatio <= 0.67 ? 2 : 1;
        if (nextPhase > currentPhase) {
          npc.bossPhase = nextPhase;
          hooks.onBossPhaseChange?.(npc, nextPhase);
        }
      }
    }

    const angleToPlayer = Math.atan2(dy, dx);
    const isMelee = WEAPONS[npc.weapon].isMelee;
    const hasLOS = this.hasLineOfSight(npc.x, npc.y, player.x, player.y);
    const bossPhase = npc.bossPhase ?? 1;

    const baseSpd =
      npc.role === 'boss'
        ? 122 + (bossPhase - 1) * 18
        : archetype === 'bruiser'
          ? 126
          : archetype === 'sniper'
            ? 84
            : npc.role === 'police'
              ? 120
              : 106;
    const role = npc.tacticalRole ?? 'assault';

    let moveTargetX = player.x;
    let moveTargetY = player.y;
    npc.inCover = false;

    if (archetype === 'sniper') {
      // Snipers hold long standoff range (290..460px) and paint a laser sight before firing
      if (hasLOS && dist < 240) {
        npc.vx = -Math.cos(angleToPlayer) * baseSpd;
        npc.vy = -Math.sin(angleToPlayer) * baseSpd;
      } else if (hasLOS && dist <= 470) {
        npc.vx *= 0.65;
        npc.vy *= 0.65;
      } else {
        if (!hasLOS && (npc.pathCooldown ?? 0) <= 0) {
          npc.pathCooldown = 0.8;
          requestPath(npc, player.x, player.y, false, 340);
        }
        this.steerAlongPathOrTarget(npc, player.x, player.y, baseSpd);
      }

      if (hasLOS) {
        npc.angle = angleToPlayer;
        if (npc.fireCooldown <= 0) {
          npc.sniperCharge = (npc.sniperCharge ?? 0) + dt;
          if (npc.sniperCharge >= 1.15) {
            npc.sniperCharge = 0;
            npc.fireCooldown = 1.9;
            hooks.onFireNpcBullet(npc, false, 0, {
              speed: 920,
              damage: 22,
              color: '#ff2e88',
              life: 0.7,
            });
          }
        }
      } else {
        npc.sniperCharge = Math.max(0, (npc.sniperCharge ?? 0) - dt * 1.5);
      }
      return;
    }

    if (!isMelee && role === 'cover' && this.navGrid && dist > 110 && dist < 420) {
      if (npc.aiTimer <= 0) {
        npc.aiTimer = 1.4;
        const cover = this.navGrid.findCoverNear(npc.x, npc.y, player.x, player.y);
        if (cover) {
          npc.targetX = cover.x;
          npc.targetY = cover.y;
        }
      }
      const coverDist = Math.hypot(npc.targetX - npc.x, npc.targetY - npc.y);
      if (coverDist < 28 && npc.fireCooldown > 0.32) {
        npc.inCover = true;
        npc.vx *= 0.7;
        npc.vy *= 0.7;
      } else if (coverDist >= 28 && coverDist < 260) {
        moveTargetX = npc.targetX;
        moveTargetY = npc.targetY;
      }
    } else if (!isMelee && (role === 'flank_left' || role === 'flank_right') && dist > 120) {
      const flankOffset = role === 'flank_left' ? 0.92 : -0.92;
      const flankAngle = angleToPlayer + Math.PI + flankOffset;
      moveTargetX = player.x + Math.cos(flankAngle) * 165;
      moveTargetY = player.y + Math.sin(flankAngle) * 165;
    }

    if (!npc.inCover) {
      const desiredDist =
        isMelee ? 28 : archetype === 'bruiser' ? 95 : npc.role === 'boss' ? 165 : 155;
      if (!hasLOS) {
        if ((npc.pathCooldown ?? 0) <= 0) {
          npc.pathCooldown = 0.75;
          requestPath(npc, moveTargetX, moveTargetY, false, 360);
        }
        this.steerAlongPathOrTarget(npc, moveTargetX, moveTargetY, baseSpd);
      } else if (dist > desiredDist || role === 'flank_left' || role === 'flank_right') {
        const toTargetDist = Math.hypot(moveTargetX - npc.x, moveTargetY - npc.y);
        if (toTargetDist > 26) {
          const a = Math.atan2(moveTargetY - npc.y, moveTargetX - npc.x);
          npc.vx = Math.cos(a) * baseSpd;
          npc.vy = Math.sin(a) * baseSpd;
        } else {
          const strafe = Math.sin(worldTime * 2.5 + npc.id) * 58;
          npc.vx = -Math.sin(angleToPlayer) * strafe;
          npc.vy = Math.cos(angleToPlayer) * strafe;
        }
      } else {
        const strafe = Math.sin(worldTime * 2.4 + npc.id) * 55;
        npc.vx = -Math.sin(angleToPlayer) * strafe;
        npc.vy = Math.cos(angleToPlayer) * strafe;
      }
    }

    if (hasLOS) {
      npc.angle = angleToPlayer;
    }

    // Rathnavel Phase 2 & 3 Molotov tosses
    if (archetype === 'boss_rathnavel' && bossPhase >= 2 && hasLOS && dist < 380) {
      npc.bossMolotovCooldown = Math.max(0, (npc.bossMolotovCooldown ?? 4.5) - dt);
      if (npc.bossMolotovCooldown <= 0) {
        npc.bossMolotovCooldown = bossPhase >= 3 ? 4.2 : 6.2;
        hooks.onBossThrowMolotov?.(npc, angleToPlayer);
      }
    }

    // Combat firing
    if (npc.fireCooldown <= 0 && hasLOS) {
      if (npc.role === 'boss' && npc.windupTimer <= 0) {
        npc.windupTimer = bossPhase >= 3 ? 0.32 : 0.44;
      } else if (npc.windupTimer > 0) {
        npc.windupTimer -= dt;
        if (npc.windupTimer <= 0) {
          if (archetype === 'boss_captain') {
            const offsets =
              bossPhase >= 2 ? [-0.24, -0.12, 0, 0.12, 0.24] : [-0.16, 0, 0.16];
            for (const offset of offsets) {
              hooks.onFireNpcBullet(npc, false, offset, {
                speed: 560,
                damage: 11,
                color: '#ff9e3d',
              });
            }
            npc.fireCooldown = bossPhase >= 2 ? 0.92 : 1.18;
          } else {
            const offsets =
              bossPhase >= 3
                ? [-0.26, -0.13, 0, 0.13, 0.26]
                : bossPhase === 2
                  ? [-0.21, -0.07, 0.07, 0.21]
                  : [-0.18, 0, 0.18];
            for (const offset of offsets) {
              hooks.onFireNpcBullet(npc, false, offset, {
                speed: bossPhase >= 3 ? 600 : 540,
                damage: 12,
                color: '#ffd166',
              });
            }
            npc.fireCooldown = bossPhase >= 3 ? 0.78 : bossPhase === 2 ? 0.92 : 1.05;
          }
        }
      } else if (isMelee && dist < 44) {
        npc.fireCooldown = 0.85;
        hooks.onMeleeDamagePlayer(archetype === 'bruiser' ? 14 : 10);
      } else if (archetype === 'bruiser' && !isMelee && dist < 240) {
        npc.fireCooldown = 1.25;
        for (const offset of [-0.14, 0, 0.14]) {
          hooks.onFireNpcBullet(npc, false, offset, { speed: 510, damage: 7, color: '#ff9e3d' });
        }
      } else if (archetype === 'enforcer' && dist < 380) {
        npc.fireCooldown = 0.78;
        hooks.onFireNpcBullet(npc, false, -0.04);
        hooks.onFireNpcBullet(npc, false, 0.04);
      } else if (!isMelee && dist < 370) {
        npc.fireCooldown = npc.role === 'police' ? 0.88 : 1.02;
        hooks.onFireNpcBullet(npc, false);
      }
    }
  }

  private steerAlongPathOrTarget(
    npc: NpcEntity,
    fallbackX: number,
    fallbackY: number,
    speed: number
  ): void {
    let wx = fallbackX;
    let wy = fallbackY;

    if (npc.path && npc.path.length > 0) {
      let idx = npc.pathIdx ?? 0;
      while (
        idx < npc.path.length &&
        Math.hypot(npc.path[idx].x - npc.x, npc.path[idx].y - npc.y) < 24
      ) {
        idx++;
      }
      npc.pathIdx = idx;
      if (idx < npc.path.length) {
        wx = npc.path[idx].x;
        wy = npc.path[idx].y;
      } else {
        npc.path = undefined;
      }
    }

    const dx = wx - npc.x;
    const dy = wy - npc.y;
    const d = Math.hypot(dx, dy);
    if (d > 8) {
      const a = Math.atan2(dy, dx);
      npc.angle = a;
      npc.vx = (dx / d) * speed;
      npc.vy = (dy / d) * speed;
    } else {
      npc.vx *= 0.8;
      npc.vy *= 0.8;
    }
  }

  private hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    const dist = Math.hypot(x2 - x1, y2 - y1);
    const steps = Math.max(1, Math.min(12, Math.floor(dist / 36)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const sx = x1 + (x2 - x1) * t;
      const sy = y1 + (y2 - y1) * t;
      if (this.collision.collidesBuilding(sx, sy, 6)) {
        return false;
      }
    }
    return true;
  }

  private findNearestHostile(
    npcs: readonly NpcEntity[],
    x: number,
    y: number,
    maxRange: number
  ): NpcEntity | null {
    let best: NpcEntity | null = null;
    let bestD = maxRange;
    for (const n of npcs) {
      if ((n.role === 'enemy' || n.role === 'boss') && !n.isStealthGuard) {
        const d = Math.hypot(n.x - x, n.y - y);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
    }
    return best;
  }
}
```

### `src/game/systems/combat.ts` (458 lines)

```ts
import { SeededRng } from '../rng';
import {
  BulletEntity,
  CameraState,
  FireZone,
  NpcEntity,
  PlayerState,
  ThrownProjectile,
  WorldCollision,
} from '../simTypes';
import { WEAPONS } from '../worldData';

export interface CombatHooks {
  onMeleeAudio: (heavy: boolean) => void;
  onGunshotAudio: (isSmg: boolean) => void;
  onHitAudio: () => void;
  onExplosionAudio: () => void;
  onWastedAudio: () => void;
  onHitstop: (duration: number) => void;
  onSlowMo: (duration: number) => void;
  onSpawnBurst: (
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    kind?: 'dot' | 'smoke' | 'spark'
  ) => void;
  onMuzzleFlash?: (x: number, y: number, color: string, radius?: number) => void;
  onNpcKilled?: (npc: NpcEntity) => void;
  onVipKilled?: (vip: NpcEntity) => void;
  onAddWantedHeat: (amount: number) => void;
  onMissionTargetKilled: () => void;
  onCashEarned: (amount: number) => void;
  onPlayerWasted: () => void;
}

export interface NpcBulletOptions {
  speed?: number;
  damage?: number;
  color?: string;
  life?: number;
}

export class CombatSystem {
  private nextThrownId = 1;

  constructor(
    private readonly rng: SeededRng,
    private readonly collision: WorldCollision
  ) {}

  public performPlayerAttack(
    player: PlayerState,
    cam: CameraState,
    wantedLevel: number,
    npcs: NpcEntity[],
    bullets: BulletEntity[],
    hooks: CombatHooks,
    thrownProjectiles?: ThrownProjectile[]
  ): void {
    const spec = WEAPONS[player.weapon];
    player.attackCooldown = spec.cooldown;

    if (spec.isMelee) {
      player.meleeSwingTimer = 0.16;
      hooks.onMeleeAudio(spec.id === 'pipe');
      const reachX = player.x + Math.cos(player.angle) * (spec.range * 0.65);
      const reachY = player.y + Math.sin(player.angle) * (spec.range * 0.65);
      let hitSomeone = false;
      for (let i = npcs.length - 1; i >= 0; i--) {
        const npc = npcs[i];
        if (npc.role === 'ally' || npc.isVip) continue;
        if (Math.hypot(npc.x - reachX, npc.y - reachY) < spec.range * 0.72) {
          this.damageNpc(npc, spec.damage, true, cam, npcs, hooks);
          hitSomeone = true;
        }
      }
      if (hitSomeone) {
        hooks.onHitstop(0.04);
        cam.shake = Math.max(cam.shake, 5);
      }
      return;
    }

    if (spec.isThrown && thrownProjectiles) {
      player.meleeSwingTimer = 0.14;
      hooks.onMeleeAudio(false);
      this.throwProjectile(
        spec.id === 'molotov' ? 'molotov' : 'grenade',
        player.x,
        player.y,
        player.angle,
        true,
        thrownProjectiles,
        355
      );
      return;
    }

    player.shootAnimTimer = 0.14;
    hooks.onGunshotAudio(spec.id === 'smg');
    const pellets = spec.pellets ?? 1;
    const speed = spec.id === 'shotgun' ? 680 : 760;

    for (let p = 0; p < pellets; p++) {
      const spread =
        pellets > 1
          ? ((p / (pellets - 1)) - 0.5) * spec.spread + this.rng.range(-0.04, 0.04)
          : this.rng.range(-0.5, 0.5) * spec.spread;
      const angle = player.angle + spread;
      const muzzleX = player.x + Math.cos(angle) * 18;
      const muzzleY = player.y + Math.sin(angle) * 18;
      bullets.push({
        x: muzzleX,
        y: muzzleY,
        prevX: muzzleX,
        prevY: muzzleY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        damage: spec.damage,
        fromPlayerOrAlly: true,
        life: spec.range / speed,
        color: spec.color,
      });
    }

    const flashX = player.x + Math.cos(player.angle) * 18;
    const flashY = player.y + Math.sin(player.angle) * 18;
    hooks.onMuzzleFlash?.(
      flashX,
      flashY,
      spec.id === 'shotgun' ? '#ff9e3d' : '#ffd166',
      spec.id === 'shotgun' ? 124 : spec.id === 'smg' ? 78 : 96
    );
    hooks.onSpawnBurst(flashX, flashY, '#ffd166', pellets > 1 ? 8 : 4, 130, 'spark');
    cam.shake = Math.max(cam.shake, spec.id === 'shotgun' ? 6.4 : spec.id === 'smg' ? 2.8 : 4.2);

    if (wantedLevel === 0) {
      const nearbyCop = npcs.some(
        (n) => n.role === 'police' && Math.hypot(n.x - player.x, n.y - player.y) < 340
      );
      if (nearbyCop) hooks.onAddWantedHeat(20);
    }
  }

  public throwProjectile(
    kind: 'molotov' | 'grenade',
    x: number,
    y: number,
    angle: number,
    fromPlayer: boolean,
    thrownProjectiles: ThrownProjectile[],
    speed = 340
  ): ThrownProjectile {
    const proj: ThrownProjectile = {
      id: this.nextThrownId++,
      kind,
      x: x + Math.cos(angle) * 16,
      y: y + Math.sin(angle) * 16,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      z: 14,
      vz: 115,
      fuse: kind === 'molotov' ? 0.85 : 1.35,
      fromPlayer,
    };
    thrownProjectiles.push(proj);
    return proj;
  }

  public updateThrownAndFire(
    dt: number,
    player: PlayerState,
    cam: CameraState,
    npcs: NpcEntity[],
    thrownProjectiles: ThrownProjectile[],
    fireZones: FireZone[],
    hooks: CombatHooks
  ): void {
    // 1. Update airborne / bouncing thrown projectiles
    for (let i = thrownProjectiles.length - 1; i >= 0; i--) {
      const pr = thrownProjectiles[i];
      const nx = pr.x + pr.vx * dt;
      const ny = pr.y + pr.vy * dt;

      let hitWall = false;
      if (this.collision.collidesBuilding(nx, pr.y, 6)) {
        pr.vx *= -0.45;
        hitWall = true;
      } else {
        pr.x = nx;
      }
      if (this.collision.collidesBuilding(pr.x, ny, 6)) {
        pr.vy *= -0.45;
        hitWall = true;
      } else {
        pr.y = ny;
      }

      pr.vz -= 340 * dt;
      pr.z += pr.vz * dt;
      if (pr.z <= 0) {
        pr.z = 0;
        if (pr.kind === 'molotov') {
          pr.fuse = 0; // Shatter on impact
        } else {
          pr.vz = Math.abs(pr.vz) * 0.42;
          pr.vx *= 0.65;
          pr.vy *= 0.65;
        }
      }
      if (pr.kind === 'molotov' && hitWall) {
        pr.fuse = 0;
      }

      pr.fuse -= dt;
      if (pr.fuse <= 0) {
        thrownProjectiles.splice(i, 1);
        if (pr.kind === 'molotov') {
          hooks.onExplosionAudio();
          hooks.onMuzzleFlash?.(pr.x, pr.y, '#ff6b35', 140);
          hooks.onSpawnBurst(pr.x, pr.y, '#ff9e3d', 16, 160, 'spark');
          hooks.onSpawnBurst(pr.x, pr.y, '#ff2e88', 8, 90, 'smoke');
          cam.shake = Math.max(cam.shake, 5.5);
          fireZones.push({
            x: pr.x,
            y: pr.y,
            radius: 68,
            life: 5.2,
            maxLife: 5.2,
            damageTick: 0.05,
            fromPlayer: pr.fromPlayer,
          });
        } else {
          // Frag grenade detonation
          const blastRadius = 122;
          hooks.onExplosionAudio();
          hooks.onHitstop(0.055);
          hooks.onMuzzleFlash?.(pr.x, pr.y, '#ffd166', 180);
          hooks.onSpawnBurst(pr.x, pr.y, '#ffd166', 24, 230, 'spark');
          hooks.onSpawnBurst(pr.x, pr.y, '#ff6b35', 14, 150, 'smoke');
          cam.shake = Math.max(cam.shake, 11);

          for (let j = npcs.length - 1; j >= 0; j--) {
            const npc = npcs[j];
            if (pr.fromPlayer && (npc.role === 'ally' || npc.isVip)) continue;
            const d = Math.hypot(npc.x - pr.x, npc.y - pr.y);
            if (d <= blastRadius) {
              const falloff = 1 - (d / blastRadius) * 0.55;
              this.damageNpc(npc, Math.round(WEAPONS.grenade.damage * falloff), pr.fromPlayer, cam, npcs, hooks);
            }
          }
          const playerDist = Math.hypot(player.x - pr.x, player.y - pr.y);
          if (playerDist <= blastRadius) {
            const selfScale = pr.fromPlayer ? 0.45 : 0.75;
            const falloff = 1 - (playerDist / blastRadius) * 0.5;
            this.damagePlayer(player, cam, Math.round(52 * falloff * selfScale), hooks);
          }
        }
      }
    }

    // 2. Update active Molotov fire pools
    for (let i = fireZones.length - 1; i >= 0; i--) {
      const fz = fireZones[i];
      fz.life -= dt;
      fz.damageTick -= dt;
      if (fz.life <= 0) {
        fireZones.splice(i, 1);
        continue;
      }

      if (this.rng.chance(dt * 12)) {
        const a = this.rng.range(0, Math.PI * 2);
        const r = this.rng.range(0, fz.radius * 0.85);
        hooks.onSpawnBurst(fz.x + Math.cos(a) * r, fz.y + Math.sin(a) * r, '#ff9e3d', 1, 45, 'spark');
      }

      if (fz.damageTick <= 0) {
        fz.damageTick = 0.35;
        for (let j = npcs.length - 1; j >= 0; j--) {
          const npc = npcs[j];
          if (fz.fromPlayer && (npc.role === 'ally' || npc.isVip)) continue;
          if (Math.hypot(npc.x - fz.x, npc.y - fz.y) <= fz.radius) {
            this.damageNpc(npc, 14, fz.fromPlayer, cam, npcs, hooks);
          }
        }
        if (Math.hypot(player.x - fz.x, player.y - fz.y) <= fz.radius) {
          this.damagePlayer(player, cam, fz.fromPlayer ? 6 : 11, hooks);
        }
      }
    }
  }

  public fireNpcBullet(
    npc: NpcEntity,
    friendly: boolean,
    bullets: BulletEntity[],
    hooks: Pick<CombatHooks, 'onGunshotAudio' | 'onMuzzleFlash'>,
    angleOffset = 0,
    opts?: NpcBulletOptions
  ): void {
    npc.shootAnimTimer = 0.16;
    const jitter = opts?.speed && opts.speed > 800 ? 0.015 : 0.06;
    const a = npc.angle + angleOffset + this.rng.range(-jitter, jitter);
    const speed = opts?.speed ?? 520;
    const sx = npc.x + Math.cos(a) * 14;
    const sy = npc.y + Math.sin(a) * 14;
    bullets.push({
      x: sx,
      y: sy,
      prevX: sx,
      prevY: sy,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      damage: opts?.damage ?? (npc.role === 'boss' ? 12 : 8),
      fromPlayerOrAlly: friendly,
      life: opts?.life ?? 0.72,
      color: opts?.color ?? (friendly ? '#10b981' : npc.role === 'boss' ? '#ffd166' : '#ff3b5c'),
    });
    hooks.onMuzzleFlash?.(sx, sy, opts?.color ?? '#ff9e3d', 74);
    hooks.onGunshotAudio(npc.weapon === 'smg');
  }

  public updateBullets(
    dt: number,
    player: PlayerState,
    cam: CameraState,
    npcs: NpcEntity[],
    bullets: BulletEntity[],
    hooks: CombatHooks
  ): void {
    for (let i = bullets.length - 1; i >= 0; i--) {
      const b = bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) {
        bullets.splice(i, 1);
        continue;
      }

      if (this.collision.collidesBuilding(b.x, b.y, 3)) {
        hooks.onSpawnBurst(b.x, b.y, '#ff9e3d', 5, 95, 'spark');
        bullets.splice(i, 1);
        continue;
      }

      let hit = false;
      if (b.fromPlayerOrAlly) {
        for (let j = npcs.length - 1; j >= 0; j--) {
          const npc = npcs[j];
          if (npc.role === 'ally' || npc.isVip) continue;
          if (Math.hypot(npc.x - b.x, npc.y - b.y) < 16) {
            this.damageNpc(npc, b.damage, true, cam, npcs, hooks);
            hit = true;
            break;
          }
        }
      } else {
        const playerRadius = player.vehicleId !== null ? 24 : 15;
        if (Math.hypot(player.x - b.x, player.y - b.y) < playerRadius) {
          const dmg = player.vehicleId !== null ? b.damage * 0.55 : b.damage;
          this.damagePlayer(player, cam, dmg, hooks);
          hit = true;
        } else {
          // Hostile bullets can also injure an escorted VIP
          for (let j = npcs.length - 1; j >= 0; j--) {
            const npc = npcs[j];
            if (!npc.isVip) continue;
            if (Math.hypot(npc.x - b.x, npc.y - b.y) < 16) {
              this.damageNpc(npc, b.damage * 0.8, false, cam, npcs, hooks);
              hit = true;
              break;
            }
          }
        }
      }

      if (hit) bullets.splice(i, 1);
    }
  }

  public damageNpc(
    npc: NpcEntity,
    dmg: number,
    byPlayer: boolean,
    cam: CameraState,
    npcs: NpcEntity[],
    hooks: CombatHooks
  ): void {
    npc.hp -= dmg;
    npc.hitFlash = 0.14;
    hooks.onHitAudio();
    hooks.onSpawnBurst(npc.x, npc.y, '#ff2e88', 6, 120, 'spark');

    if (npc.hp <= 0) {
      hooks.onSpawnBurst(
        npc.x,
        npc.y,
        npc.role === 'boss' ? '#ffd166' : '#ff9e3d',
        npc.role === 'boss' ? 28 : 12,
        175,
        'spark'
      );
      hooks.onNpcKilled?.(npc);
      if (npc.isVip) {
        hooks.onVipKilled?.(npc);
      }
      if (npc.role === 'boss') {
        hooks.onExplosionAudio();
        hooks.onSlowMo(0.9);
        cam.shake = 14;
      }
      if (npc.isMissionTarget) {
        hooks.onMissionTargetKilled();
      }
      if (byPlayer && (npc.role === 'civilian' || npc.role === 'police')) {
        hooks.onAddWantedHeat(24);
      }
      if (byPlayer && (npc.role === 'enemy' || npc.role === 'boss')) {
        hooks.onCashEarned(npc.role === 'boss' ? 500 : 35);
      }
      const idx = npcs.findIndex((n) => n.id === npc.id);
      if (idx !== -1) npcs.splice(idx, 1);
    }
  }

  public damagePlayer(
    player: PlayerState,
    cam: CameraState,
    dmg: number,
    hooks: Pick<CombatHooks, 'onHitAudio' | 'onWastedAudio' | 'onPlayerWasted'>
  ): void {
    // Dodge-roll invulnerability frames
    if ((player.dodgeTimer ?? 0) > 0) {
      return;
    }

    player.hitFlash = 0.16;
    cam.shake = Math.max(cam.shake, 4.5);
    hooks.onHitAudio();
    let remaining = dmg;
    if (player.armour > 0) {
      const absorbed = Math.min(player.armour, remaining * 0.7);
      player.armour -= absorbed;
      remaining -= absorbed;
    }
    player.hp = Math.max(0, player.hp - remaining);

    if (player.hp <= 0) {
      hooks.onWastedAudio();
      hooks.onPlayerWasted();
    }
  }
}
```

### `src/game/systems/cutsceneDirector.ts` (217 lines)

```ts
import { CameraState, NpcEntity } from '../simTypes';
import { CutsceneActorMove, DialogueLine, LandmarkMarker } from '../types';

interface ScriptedActorEntry {
  actorId: string;
  npcId: number;
  targetX: number;
  targetY: number;
  speed: number;
}

/**
 * Live-world cutscene choreographer.
 * Smoothly pans the camera to story landmarks, applies screen shake impulses,
 * and moves scripted NPCs across the world while gameplay AI is paused.
 */
export class CutsceneDirector {
  public active = false;
  public targetCamX = 0;
  public targetCamY = 0;
  private baseAnchorX = 0;
  private baseAnchorY = 0;
  private elapsed = 0;
  private nextNpcId = 900_000;
  private readonly actors = new Map<string, ScriptedActorEntry>();

  constructor(private readonly landmarks: Record<string, LandmarkMarker>) {}

  public startScene(
    defaultMarkerId: string,
    firstLine: DialogueLine | undefined,
    cam: CameraState,
    npcs: NpcEntity[]
  ): void {
    this.endScene(npcs);
    this.active = true;
    this.elapsed = 0;

    const anchor = this.landmarks[defaultMarkerId];
    this.baseAnchorX = anchor ? anchor.x : cam.x;
    this.baseAnchorY = anchor ? anchor.y : cam.y;
    this.targetCamX = this.baseAnchorX;
    this.targetCamY = this.baseAnchorY;

    if (firstLine) {
      this.applyBeat(firstLine, cam, npcs, true);
    }
  }

  public applyBeat(
    line: DialogueLine,
    cam: CameraState,
    npcs: NpcEntity[],
    snapIfFar = false
  ): void {
    if (!this.active) this.active = true;

    const lm = line.cameraTarget ? this.landmarks[line.cameraTarget] : undefined;
    const anchorX = lm ? lm.x : this.baseAnchorX;
    const anchorY = lm ? lm.y : this.baseAnchorY;
    this.baseAnchorX = anchorX;
    this.baseAnchorY = anchorY;

    const offX = line.cameraOffset?.x ?? 0;
    const offY = line.cameraOffset?.y ?? 0;
    this.targetCamX = anchorX + offX;
    this.targetCamY = anchorY + offY;

    // If starting a scene far from current camera, snap close so pan is crisp and legible
    if (snapIfFar && Math.hypot(this.targetCamX - cam.x, this.targetCamY - cam.y) > 750) {
      cam.x = this.targetCamX - 90;
      cam.y = this.targetCamY - 40;
      cam.prevX = cam.x;
      cam.prevY = cam.y;
    }

    if (line.screenShake && line.screenShake > 0) {
      cam.shake = Math.max(cam.shake, line.screenShake);
    }

    if (line.actorMoves && line.actorMoves.length > 0) {
      for (const move of line.actorMoves) {
        this.applyActorMove(move, anchorX, anchorY, npcs);
      }
    }
  }

  private applyActorMove(
    move: CutsceneActorMove,
    anchorX: number,
    anchorY: number,
    npcs: NpcEntity[]
  ): void {
    const destX = anchorX + move.toOffset.x;
    const destY = anchorY + move.toOffset.y;
    const speed = move.speed ?? 105;

    const existing = this.actors.get(move.actorId);
    if (existing) {
      const npc = npcs.find((n) => n.id === existing.npcId);
      if (npc) {
        if (move.fromOffset) {
          npc.x = anchorX + move.fromOffset.x;
          npc.y = anchorY + move.fromOffset.y;
          npc.prevX = npc.x;
          npc.prevY = npc.y;
        }
        existing.targetX = destX;
        existing.targetY = destY;
        existing.speed = speed;
        return;
      }
    }

    const startX = anchorX + (move.fromOffset?.x ?? move.toOffset.x - 48);
    const startY = anchorY + (move.fromOffset?.y ?? move.toOffset.y);
    const npcId = this.nextNpcId++;
    const role = move.role ?? 'ally';
    const npc: NpcEntity = {
      id: npcId,
      x: startX,
      y: startY,
      prevX: startX,
      prevY: startY,
      vx: 0,
      vy: 0,
      angle: Math.atan2(destY - startY, destX - startX),
      prevAngle: Math.atan2(destY - startY, destX - startX),
      hp: 100,
      maxHp: 100,
      role,
      name: move.name ?? move.actorId,
      shirtColor: move.shirtColor ?? (role === 'enemy' || role === 'boss' ? '#ff2e88' : '#00e5ff'),
      hasUmbrella: false,
      umbrellaColor: '#00e5ff',
      weapon: 'fists',
      fireCooldown: 0,
      aiTimer: 0,
      windupTimer: 0,
      hitFlash: 0,
      walkCycle: 0,
      targetX: destX,
      targetY: destY,
    };
    npcs.push(npc);
    this.actors.set(move.actorId, {
      actorId: move.actorId,
      npcId,
      targetX: destX,
      targetY: destY,
      speed,
    });
  }

  public update(dt: number, cam: CameraState, npcs: NpcEntity[]): void {
    if (!this.active) return;
    this.elapsed += dt;

    // Gentle cinematic drift around the target landmark so every beat feels alive
    const driftX = Math.sin(this.elapsed * 0.55) * 18;
    const driftY = Math.cos(this.elapsed * 0.42) * 10;
    const goalX = this.targetCamX + driftX;
    const goalY = this.targetCamY + driftY;

    const blend = 1 - Math.exp(-3.4 * dt);
    cam.prevX = cam.x;
    cam.prevY = cam.y;
    cam.x += (goalX - cam.x) * blend;
    cam.y += (goalY - cam.y) * blend;

    if (cam.shake > 0) {
      cam.shake = Math.max(0, cam.shake - dt * 26);
    }

    for (const entry of this.actors.values()) {
      const npc = npcs.find((n) => n.id === entry.npcId);
      if (!npc) continue;
      npc.prevX = npc.x;
      npc.prevY = npc.y;
      npc.prevAngle = npc.angle;

      const dx = entry.targetX - npc.x;
      const dy = entry.targetY - npc.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 3) {
        const step = Math.min(dist, entry.speed * dt);
        npc.vx = (dx / dist) * entry.speed;
        npc.vy = (dy / dist) * entry.speed;
        npc.x += (dx / dist) * step;
        npc.y += (dy / dist) * step;
        npc.angle = Math.atan2(dy, dx);
        npc.walkCycle = (npc.walkCycle ?? 0) + dt * (entry.speed * 0.08);
      } else {
        npc.vx = 0;
        npc.vy = 0;
      }
    }
  }

  public getActiveActorIds(): string[] {
    return Array.from(this.actors.keys());
  }

  public endScene(npcs: NpcEntity[]): void {
    if (this.actors.size > 0) {
      const idsToRemove = new Set(Array.from(this.actors.values()).map((a) => a.npcId));
      for (let i = npcs.length - 1; i >= 0; i--) {
        if (idsToRemove.has(npcs[i].id)) {
          npcs.splice(i, 1);
        }
      }
      this.actors.clear();
    }
    this.active = false;
  }
}
```

### `src/game/systems/environment.ts` (166 lines)

```ts
import { SeededRng } from '../rng';
import { TimeOfDay } from '../simTypes';
import { GameSettings } from '../types';

export type WeatherKind = 'clear' | 'drizzle' | 'heavy_monsoon';

export interface EnvironmentState {
  /** 0..24 continuous in-world hour clock */
  clockHours: number;
  clockLabel: string;
  phaseLabel: 'Night' | 'Dawn' | 'Day' | 'Dusk';
  weather: WeatherKind;
  weatherLabel: string;
  /** 0..1 wetness controlling wet-road neon reflections & puddle ripples */
  wetness: number;
  /** 0.25..1.0 multiplier for streetlamps, headlights, and neon bloom */
  nightLightStrength: number;
  /** Screen-space ambient overlay color (hex + alpha) */
  ambientColor: number;
  ambientAlpha: number;
  /** Target Web Audio rain gain & bandpass filter frequency */
  rainAudioGain: number;
  rainAudioFreq: number;
  /** Active rain drop fraction (0..1) and wind slant */
  rainDensity: number;
  rainWindX: number;
  puddleRate: number;
}

const WEATHER_ORDER: readonly WeatherKind[] = ['clear', 'drizzle', 'heavy_monsoon'];

export class EnvironmentSystem {
  private clockHours = 22.0; // Start in atmospheric 10:00 PM Neon Monsoon
  private weather: WeatherKind = 'drizzle';
  private weatherTimer = 45;
  private wetness = 0.78;
  private missionTimeLock: TimeOfDay | null = null;

  constructor(private readonly rng: SeededRng) {}

  public setMissionTimeLock(tod: TimeOfDay | null): void {
    this.missionTimeLock = tod;
    if (tod === 'night') this.clockHours = 22.5;
    else if (tod === 'dawn') this.clockHours = 5.4;
    else if (tod === 'sunrise') this.clockHours = 6.35;
    else if (tod === 'monsoon_storm') {
      this.clockHours = 23.2;
      this.weather = 'heavy_monsoon';
      this.wetness = 1;
    }
  }

  public syncFromSettings(settings: GameSettings): void {
    if (settings.rainIntensity === 'storm') {
      this.weather = 'heavy_monsoon';
    } else if (settings.rainIntensity === 'light') {
      this.weather = 'clear';
    } else {
      this.weather = 'drizzle';
    }
  }

  public update(dt: number, settings: GameSettings): EnvironmentState {
    // Advance day/night clock gradually when not locked to a story mission beat (1 game hr per 26s)
    if (!this.missionTimeLock) {
      this.clockHours = (this.clockHours + dt / 26) % 24;
    }

    // Dynamic weather cycle (drifts naturally unless storm mission locks it)
    if (this.missionTimeLock === 'monsoon_storm') {
      this.weather = 'heavy_monsoon';
    } else {
      this.weatherTimer -= dt;
      if (this.weatherTimer <= 0) {
        this.weatherTimer = this.rng.range(38, 72);
        // Bias toward monsoon drizzle/storm when user selected storm/monsoon
        if (settings.rainIntensity === 'storm') {
          this.weather = this.rng.chance(0.75) ? 'heavy_monsoon' : 'drizzle';
        } else if (settings.rainIntensity === 'light') {
          this.weather = this.rng.chance(0.65) ? 'clear' : 'drizzle';
        } else {
          this.weather = this.rng.pick(WEATHER_ORDER);
        }
      }
    }

    const targetWet =
      this.weather === 'heavy_monsoon' ? 1.0 : this.weather === 'drizzle' ? 0.72 : 0.28;
    this.wetness += (targetWet - this.wetness) * Math.min(1, dt * 0.35);

    return this.getState();
  }

  public getState(): EnvironmentState {
    const h = this.clockHours;
    let phaseLabel: EnvironmentState['phaseLabel'] = 'Night';
    let ambientColor = 0x050e1c;
    let ambientAlpha = 0.22;
    let nightLightStrength = 1.0;

    if (h >= 5 && h < 7.2) {
      phaseLabel = 'Dawn';
      const f = (h - 5) / 2.2;
      ambientColor = f > 0.55 ? 0xff7b42 : 0x562863;
      ambientAlpha = 0.19;
      nightLightStrength = 1.0 - f * 0.45;
    } else if (h >= 7.2 && h < 17.5) {
      phaseLabel = 'Day';
      ambientColor = 0x99d6f0;
      ambientAlpha = this.weather === 'heavy_monsoon' ? 0.14 : 0.06;
      nightLightStrength = this.weather === 'heavy_monsoon' ? 0.52 : 0.28;
    } else if (h >= 17.5 && h < 20) {
      phaseLabel = 'Dusk';
      const f = (h - 17.5) / 2.5;
      ambientColor = 0x8f2d56;
      ambientAlpha = 0.15 + f * 0.07;
      nightLightStrength = 0.45 + f * 0.55;
    } else {
      phaseLabel = 'Night';
      ambientColor = this.weather === 'heavy_monsoon' ? 0x041224 : 0x06101e;
      ambientAlpha = this.weather === 'heavy_monsoon' ? 0.28 : 0.2;
      nightLightStrength = 1.0;
    }

    const weatherLabel =
      this.weather === 'heavy_monsoon'
        ? 'Heavy Monsoon'
        : this.weather === 'drizzle'
          ? 'Monsoon Drizzle'
          : 'Clear Coast';

    const rainDensity =
      this.weather === 'heavy_monsoon' ? 1.0 : this.weather === 'drizzle' ? 0.5 : 0.0;
    const rainWindX =
      this.weather === 'heavy_monsoon' ? -240 : this.weather === 'drizzle' ? -115 : -40;
    const puddleRate =
      this.weather === 'heavy_monsoon' ? 22 : this.weather === 'drizzle' ? 9 : 0;

    const rainAudioGain =
      this.weather === 'heavy_monsoon' ? 0.12 : this.weather === 'drizzle' ? 0.06 : 0.012;
    const rainAudioFreq =
      this.weather === 'heavy_monsoon' ? 1450 : this.weather === 'drizzle' ? 1050 : 620;

    const hh = Math.floor(h);
    const mm = Math.floor((h - hh) * 60);
    const clockLabel = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;

    return {
      clockHours: h,
      clockLabel,
      phaseLabel,
      weather: this.weather,
      weatherLabel,
      wetness: this.wetness,
      nightLightStrength,
      ambientColor,
      ambientAlpha,
      rainAudioGain,
      rainAudioFreq,
      rainDensity,
      rainWindX,
      puddleRate,
    };
  }
}
```

### `src/game/systems/input.ts` (485 lines)

```ts
import { DEFAULT_KEY_BINDINGS, normalizeKeyName, sanitizeKeyBindings } from '../accessibility';
import { EngineMode } from '../simTypes';
import { ControlAction, KeyBindings, WeaponId } from '../types';

export interface InputCallbacks {
  getMode: () => EngineMode;
  onUnlockAudio: () => void;
  onTogglePause: () => void;
  onToggleMap: () => void;
  onCycleRadio: () => void;
  onHorn: () => void;
  onInteractOrVehicle: () => void;
  onCycleWeapon: (dir: 1 | -1) => void;
  onSelectWeapon: (weapon: WeaponId) => void;
  onDodgeRoll?: () => void;
}

export interface DriveInput {
  throttle: number; // -1 .. +1
  steer: number; // -1 .. +1
  handbrake: boolean;
}

const STICK_DEADZONE = 0.22;
const AIM_DEADZONE = 0.28;

function applyDeadzone(v: number, deadzone = STICK_DEADZONE): number {
  if (Math.abs(v) < deadzone) return 0;
  return Math.sign(v) * ((Math.abs(v) - deadzone) / (1 - deadzone));
}

export class InputManager {
  public readonly heldKeys = new Set<string>();
  public mouseScreenX = 0;
  public mouseScreenY = 0;
  public mouseDown = false;
  public gamepadConnected = false;
  public gamepadName: string | null = null;

  private bindings: KeyBindings;
  private readonly virtualHeldActions = new Set<ControlAction>();
  private virtualStickX = 0;
  private virtualStickY = 0;

  private gamepadMoveX = 0;
  private gamepadMoveY = 0;
  private gamepadAimX = 0;
  private gamepadAimY = 0;
  private gamepadThrottle = 0;
  private gamepadFire = false;
  private gamepadSprint = false;
  private gamepadHandbrake = false;
  private readonly prevGamepadButtons = new Map<number, boolean>();
  private lastAimSource: 'mouse' | 'gamepad' | 'move' = 'mouse';

  private readonly canvas: HTMLCanvasElement;
  private readonly callbacks: InputCallbacks;
  private readonly boundKeyDown: (e: KeyboardEvent) => void;
  private readonly boundKeyUp: (e: KeyboardEvent) => void;
  private readonly boundBlur: () => void;
  private readonly boundMouseMove: (e: MouseEvent) => void;
  private readonly boundMouseDown: (e: MouseEvent) => void;
  private readonly boundMouseUp: () => void;
  private readonly boundWheel: (e: WheelEvent) => void;
  private readonly boundContextMenu: (e: MouseEvent) => void;

  constructor(
    canvas: HTMLCanvasElement,
    callbacks: InputCallbacks,
    initialBindings?: KeyBindings
  ) {
    this.canvas = canvas;
    this.callbacks = callbacks;
    this.bindings = sanitizeKeyBindings(initialBindings ?? DEFAULT_KEY_BINDINGS);

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundBlur = this.handleBlur.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundContextMenu = this.handleContextMenu.bind(this);

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    canvas.addEventListener('mousemove', this.boundMouseMove);
    canvas.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    canvas.addEventListener('wheel', this.boundWheel, { passive: true });
    canvas.addEventListener('contextmenu', this.boundContextMenu);
  }

  public setKeyBindings(next: KeyBindings | undefined): void {
    this.bindings = sanitizeKeyBindings(next);
  }

  public getKeyBindings(): KeyBindings {
    return { ...this.bindings };
  }

  public clearHeld(): void {
    this.heldKeys.clear();
    this.virtualHeldActions.clear();
    this.virtualStickX = 0;
    this.virtualStickY = 0;
    this.mouseDown = false;
    this.gamepadFire = false;
    this.gamepadSprint = false;
    this.gamepadHandbrake = false;
  }

  public isHeld(key: string): boolean {
    return this.heldKeys.has(normalizeKeyName(key));
  }

  public setVirtualStick(x: number, y: number): void {
    const mag = Math.hypot(x, y);
    if (mag > 1) {
      this.virtualStickX = x / mag;
      this.virtualStickY = y / mag;
    } else {
      this.virtualStickX = x;
      this.virtualStickY = y;
    }
    if (mag > 0.15) {
      this.lastAimSource = 'move';
    }
  }

  public setVirtualAction(action: ControlAction, pressed: boolean): void {
    if (pressed) {
      this.callbacks.onUnlockAudio();
      this.virtualHeldActions.add(action);
    } else {
      this.virtualHeldActions.delete(action);
    }
  }

  public triggerVirtualPulse(action: ControlAction): void {
    if (this.callbacks.getMode() !== 'PLAYING' && action !== 'pause' && action !== 'map') return;
    this.callbacks.onUnlockAudio();
    this.dispatchDiscreteAction(action);
  }

  public isActionHeld(action: ControlAction): boolean {
    if (this.virtualHeldActions.has(action)) return true;

    const bound = this.bindings[action];
    if (bound && this.heldKeys.has(bound)) return true;

    // Preserve arrow-key convenience alongside custom WASD bindings
    if (action === 'moveUp' && this.heldKeys.has('arrowup')) return true;
    if (action === 'moveDown' && this.heldKeys.has('arrowdown')) return true;
    if (action === 'moveLeft' && this.heldKeys.has('arrowleft')) return true;
    if (action === 'moveRight' && this.heldKeys.has('arrowright')) return true;

    if (action === 'fire') {
      return this.mouseDown || this.gamepadFire;
    }
    if (action === 'sprint') {
      return this.gamepadSprint;
    }
    if (action === 'handbrake') {
      return this.gamepadHandbrake;
    }
    return false;
  }

  public getMoveVector(): { x: number; y: number } {
    let x = 0;
    let y = 0;
    if (this.isActionHeld('moveUp')) y -= 1;
    if (this.isActionHeld('moveDown')) y += 1;
    if (this.isActionHeld('moveLeft')) x -= 1;
    if (this.isActionHeld('moveRight')) x += 1;

    x += this.gamepadMoveX + this.virtualStickX;
    y += this.gamepadMoveY + this.virtualStickY;

    const mag = Math.hypot(x, y);
    if (mag > 1) {
      x /= mag;
      y /= mag;
    }
    return { x, y };
  }

  public getDriveInput(): DriveInput {
    const keyThrottle =
      (this.isActionHeld('moveUp') ? 1 : 0) - (this.isActionHeld('moveDown') ? 1 : 0);
    const keySteer =
      (this.isActionHeld('moveRight') ? 1 : 0) - (this.isActionHeld('moveLeft') ? 1 : 0);

    // Virtual stick Y up (-1) = forward throttle, X = steer
    const touchThrottle = Math.abs(this.virtualStickY) > 0.12 ? -this.virtualStickY : 0;
    const touchSteer = Math.abs(this.virtualStickX) > 0.12 ? this.virtualStickX : 0;

    // Gamepad triggers (RT/LT) take priority over left-stick Y if pressed
    const padThrottle =
      Math.abs(this.gamepadThrottle) > 0.08
        ? this.gamepadThrottle
        : Math.abs(this.gamepadMoveY) > 0.12
          ? -this.gamepadMoveY
          : 0;

    const throttle = Math.max(-1, Math.min(1, keyThrottle + padThrottle + touchThrottle));
    const steer = Math.max(-1, Math.min(1, keySteer + this.gamepadMoveX + touchSteer));
    const handbrake = this.isActionHeld('handbrake');

    return { throttle, steer, handbrake };
  }

  public getAimVector(): { x: number; y: number } | null {
    if (this.lastAimSource === 'gamepad' && Math.hypot(this.gamepadAimX, this.gamepadAimY) > 0.1) {
      return { x: this.gamepadAimX, y: this.gamepadAimY };
    }
    return null;
  }

  public shouldUseMouseAim(): boolean {
    return this.lastAimSource === 'mouse' && (this.mouseScreenX !== 0 || this.mouseScreenY !== 0);
  }

  /**
   * Polls the browser Gamepad API (Standard Gamepad mapping: Xbox/DualSense/Switch Pro).
   * Accepts an optional gamepad list override for deterministic unit testing.
   */
  public pollGamepad(padsOverride?: readonly (Gamepad | null)[]): void {
    const pads =
      padsOverride ??
      (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function'
        ? navigator.getGamepads()
        : null);

    let active: Gamepad | null = null;
    if (pads) {
      for (let i = 0; i < pads.length; i++) {
        const gp = pads[i];
        if (gp && gp.connected) {
          active = gp;
          break;
        }
      }
    }

    if (!active) {
      this.gamepadConnected = false;
      this.gamepadName = null;
      this.gamepadMoveX = 0;
      this.gamepadMoveY = 0;
      this.gamepadAimX = 0;
      this.gamepadAimY = 0;
      this.gamepadThrottle = 0;
      this.gamepadFire = false;
      this.gamepadSprint = false;
      this.gamepadHandbrake = false;
      return;
    }

    this.gamepadConnected = true;
    this.gamepadName = active.id || 'Standard Gamepad';

    const btn = (index: number): boolean => {
      const b = active!.buttons[index];
      return Boolean(b && (b.pressed || b.value > 0.45));
    };
    const btnVal = (index: number): number => active!.buttons[index]?.value ?? 0;

    // Left stick + D-Pad movement
    let lx = applyDeadzone(active.axes[0] ?? 0);
    let ly = applyDeadzone(active.axes[1] ?? 0);
    if (btn(12)) ly -= 1; // D-pad Up
    if (btn(13)) ly += 1; // D-pad Down
    if (btn(14)) lx -= 1; // D-pad Left
    if (btn(15)) lx += 1; // D-pad Right
    const lMag = Math.hypot(lx, ly);
    if (lMag > 1) {
      lx /= lMag;
      ly /= lMag;
    }
    this.gamepadMoveX = lx;
    this.gamepadMoveY = ly;

    // Right stick aim
    const rx = applyDeadzone(active.axes[2] ?? 0, AIM_DEADZONE);
    const ry = applyDeadzone(active.axes[3] ?? 0, AIM_DEADZONE);
    if (Math.hypot(rx, ry) > 0.1) {
      this.gamepadAimX = rx;
      this.gamepadAimY = ry;
      this.lastAimSource = 'gamepad';
    } else if (lMag > 0.25 && this.lastAimSource === 'gamepad') {
      this.gamepadAimX = lx;
      this.gamepadAimY = ly;
    }

    // Triggers & held buttons (RT=7 fire/gas, LT=6 brake/reverse, A=0 sprint, B=1/LB=4 handbrake)
    const rt = btnVal(7);
    const lt = btnVal(6);
    this.gamepadThrottle = rt - lt;
    this.gamepadFire = rt > 0.35;
    this.gamepadSprint = btn(0) || btn(10);
    this.gamepadHandbrake = btn(1) || btn(4);

    // Edge-triggered discrete actions
    const edge = (index: number): boolean => {
      const now = btn(index);
      const prev = this.prevGamepadButtons.get(index) ?? false;
      this.prevGamepadButtons.set(index, now);
      return now && !prev;
    };

    const isPlaying = this.callbacks.getMode() === 'PLAYING';
    if (edge(9)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onTogglePause();
      return;
    }
    if (edge(8)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onToggleMap();
      return;
    }

    if (!isPlaying) {
      // Still update previous button states so returning to gameplay doesn't misfire
      for (const idx of [1, 2, 3, 4, 5]) edge(idx);
      return;
    }

    if (edge(2)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onInteractOrVehicle();
    }
    if (edge(3)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onCycleWeapon(1);
    }
    if (edge(1)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onDodgeRoll?.();
    }
    if (edge(5)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onCycleRadio();
    }
    if (edge(4)) {
      this.callbacks.onUnlockAudio();
      this.callbacks.onHorn();
    }
  }

  public dispose(): void {
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    this.canvas.removeEventListener('mousemove', this.boundMouseMove);
    this.canvas.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    this.canvas.removeEventListener('wheel', this.boundWheel);
    this.canvas.removeEventListener('contextmenu', this.boundContextMenu);
  }

  private dispatchDiscreteAction(action: ControlAction): void {
    switch (action) {
      case 'pause':
        this.callbacks.onTogglePause();
        break;
      case 'map':
        this.callbacks.onToggleMap();
        break;
      case 'radioNext':
        this.callbacks.onCycleRadio();
        break;
      case 'horn':
        this.callbacks.onHorn();
        break;
      case 'interact':
        this.callbacks.onInteractOrVehicle();
        break;
      case 'weaponNext':
        this.callbacks.onCycleWeapon(1);
        break;
      case 'dodge':
        this.callbacks.onDodgeRoll?.();
        break;
      default:
        break;
    }
  }

  private handleBlur(): void {
    this.clearHeld();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.callbacks.getMode() !== 'PLAYING') return;
    const key = normalizeKeyName(e.key);

    this.callbacks.onUnlockAudio();

    if (key === this.bindings.pause || key === 'escape') {
      e.preventDefault();
      this.callbacks.onTogglePause();
      return;
    }
    if (key === this.bindings.map && !e.repeat) {
      e.preventDefault();
      this.callbacks.onToggleMap();
      return;
    }
    if (key === this.bindings.radioNext && !e.repeat) {
      this.callbacks.onCycleRadio();
      return;
    }
    if (key === this.bindings.horn && !e.repeat) {
      this.callbacks.onHorn();
      return;
    }
    if ((key === this.bindings.interact || (this.bindings.interact === 'f' && key === 'e')) && !e.repeat) {
      this.callbacks.onInteractOrVehicle();
      return;
    }
    if (key === this.bindings.weaponNext && !e.repeat) {
      this.callbacks.onCycleWeapon(1);
      return;
    }
    if (key === this.bindings.dodge && !e.repeat) {
      this.callbacks.onDodgeRoll?.();
      return;
    }
    if (key === '1') this.callbacks.onSelectWeapon('fists');
    if (key === '2') this.callbacks.onSelectWeapon('pipe');
    if (key === '3') this.callbacks.onSelectWeapon('pistol');
    if (key === '4') this.callbacks.onSelectWeapon('smg');
    if (key === '5') this.callbacks.onSelectWeapon('shotgun');
    if (key === '6') this.callbacks.onSelectWeapon('molotov');
    if (key === '7') this.callbacks.onSelectWeapon('grenade');

    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
      e.preventDefault();
    }
    this.heldKeys.add(key);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(normalizeKeyName(e.key));
  }

  private handleMouseMove(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
    this.lastAimSource = 'mouse';
  }

  private handleMouseDown(e: MouseEvent): void {
    if (this.callbacks.getMode() !== 'PLAYING') return;
    this.callbacks.onUnlockAudio();
    this.lastAimSource = 'mouse';
    if (e.button === 2) {
      this.callbacks.onDodgeRoll?.();
      return;
    }
    if (e.button !== 0) return;
    this.mouseDown = true;
  }

  private handleContextMenu(e: MouseEvent): void {
    if (this.callbacks.getMode() === 'PLAYING') {
      e.preventDefault();
    }
  }

  private handleMouseUp(): void {
    this.mouseDown = false;
  }

  private handleWheel(e: WheelEvent): void {
    if (this.callbacks.getMode() !== 'PLAYING') return;
    this.callbacks.onCycleWeapon(e.deltaY > 0 ? 1 : -1);
  }
}
```

### `src/game/systems/missionRunner.ts` (633 lines)

```ts
import { MAIN_MISSIONS } from '../missions';
import { SeededRng } from '../rng';
import { NpcEntity, PlayerState } from '../simTypes';
import {
  LandmarkMarker,
  MissionData,
  ObjectiveData,
  SaveState,
  VehicleKind,
} from '../types';

export interface MissionActivationHooks {
  onTriggerWanted: (stars: number) => void;
  onSpawnMissionVehicle: (x: number, y: number, kind: VehicleKind) => void;
  onSpawnMissionEnemies: (
    x: number,
    y: number,
    count: number,
    group: NonNullable<ObjectiveData['enemyGroup']>
  ) => void;
  onSpawnMissionAllies: (x: number, y: number, count: number) => void;
  onSpawnStealthGuards?: (x: number, y: number, count: number) => void;
  onSpawnVip?: (x: number, y: number, name: string) => void;
  onSpawnFollowTarget?: (
    startX: number,
    startY: number,
    waypoints: Array<{ x: number; y: number }>,
    name: string
  ) => void;
  onClearMissionNpcs?: () => void;
}

export interface MissionStepHooks extends MissionActivationHooks {
  onObjectiveAudio: () => void;
  onSpawnBurst: (x: number, y: number, color: string, count: number, speed: number) => void;
  onToast: (text: string) => void;
  onTimeExpired: () => void;
  onMissionFailed?: (reason: string) => void;
  onMissionFinished: (mission: MissionData, updatedSave: SaveState, goldEarned?: boolean) => void;
}

export class MissionRunner {
  public activeMission: MissionData | null = null;
  public objectiveIdx = 0;
  public checkpointIdx = 0;
  public lastFailedMission: MissionData | null = null;
  public lastCheckpointIdx = 0;
  public lastFailReason: string | null = null;

  public raceWaypointIdx = 0;
  public surviveTimer = 0;
  public missionTimer: number | null = null;
  public targetKillTotal = 0;
  public targetKilled = 0;

  // Phase 4 state
  public waveCurrent = 0;
  public waveTotal = 0;
  public waveDelayTimer = 0;
  public deliveryVisited = new Set<number>();
  public followLostTimer = 0;
  public stealthSpottedCount = 0;
  public missionElapsedSec = 0;
  public minHpPctDuringMission = 1;
  public maxWantedDuringMission = 0;
  public lastGoldEarned = false;

  constructor(
    private readonly rng: SeededRng,
    private readonly landmarks: Record<string, LandmarkMarker>
  ) {}

  public clear(): void {
    this.activeMission = null;
    this.objectiveIdx = 0;
    this.checkpointIdx = 0;
    this.raceWaypointIdx = 0;
    this.surviveTimer = 0;
    this.missionTimer = null;
    this.targetKillTotal = 0;
    this.targetKilled = 0;
    this.waveCurrent = 0;
    this.waveTotal = 0;
    this.waveDelayTimer = 0;
    this.deliveryVisited.clear();
    this.followLostTimer = 0;
    this.stealthSpottedCount = 0;
    this.missionElapsedSec = 0;
    this.minHpPctDuringMission = 1;
    this.maxWantedDuringMission = 0;
  }

  public hasCheckpointRetry(): boolean {
    return this.lastFailedMission !== null;
  }

  public getCurrentObjective(): ObjectiveData | null {
    if (!this.activeMission) return null;
    return this.activeMission.objectives[this.objectiveIdx] ?? null;
  }

  public getCurrentWaypoint(
    player?: Pick<PlayerState, 'x' | 'y'>,
    npcs?: readonly NpcEntity[]
  ): { x: number; y: number } | null {
    const obj = this.getCurrentObjective();
    if (!obj) return null;

    if (obj.type === 'RACE_CHECKPOINTS' && obj.waypoints) {
      const lm = this.landmarks[obj.waypoints[this.raceWaypointIdx]];
      if (lm) return { x: lm.x, y: lm.y };
    }

    if (obj.type === 'TIMED_MULTI_DELIVERY' && obj.waypoints && obj.waypoints.length > 0) {
      let best: { x: number; y: number } | null = null;
      let bestD = Infinity;
      for (let i = 0; i < obj.waypoints.length; i++) {
        if (this.deliveryVisited.has(i)) continue;
        const lm = this.landmarks[obj.waypoints[i]];
        if (!lm) continue;
        const d = player ? Math.hypot(lm.x - player.x, lm.y - player.y) : i;
        if (d < bestD) {
          bestD = d;
          best = { x: lm.x, y: lm.y };
        }
      }
      if (best) return best;
    }

    if (obj.type === 'FOLLOW' && npcs) {
      const target = npcs.find((n) => n.isFollowTarget);
      if (target) return { x: target.x, y: target.y };
    }

    const lm = this.landmarks[obj.targetMarker];
    return lm ? { x: lm.x, y: lm.y } : null;
  }

  public getObjectiveProgressText(
    npcs: readonly NpcEntity[],
    wantedLevel: number
  ): string | null {
    const obj = this.getCurrentObjective();
    if (!obj) return null;

    if (obj.type === 'KILL_TARGET') {
      const left = npcs.filter((n) => n.isMissionTarget).length;
      const done = Math.max(0, this.targetKillTotal - left);
      return `${done}/${this.targetKillTotal} Targets`;
    }
    if (obj.type === 'DEFEND_WAVES') {
      const left = npcs.filter((n) => n.isMissionTarget).length;
      if (this.waveDelayTimer > 0) {
        return `Wave ${this.waveCurrent}/${this.waveTotal} Clear · Next Wave Incoming`;
      }
      return `Wave ${this.waveCurrent}/${this.waveTotal} · ${left} Hostiles`;
    }
    if (obj.type === 'STEALTH') {
      const maxAlert = npcs.reduce(
        (m, n) => (n.isStealthGuard ? Math.max(m, n.alertLevel ?? 0) : m),
        0
      );
      return maxAlert > 5
        ? `Caution ${Math.round(maxAlert)}% · Stay Unseen`
        : 'Undetected · Avoid Vision Cones';
    }
    if (obj.type === 'ESCORT') {
      const vip = npcs.find((n) => n.isVip);
      const hpPct = vip ? Math.max(0, Math.round((vip.hp / vip.maxHp) * 100)) : 0;
      return `${obj.vipName ?? 'VIP'} ${hpPct}% HP`;
    }
    if (obj.type === 'FOLLOW') {
      const target = npcs.find((n) => n.isFollowTarget);
      if (!target) return 'Tail Target';
      return this.followLostTimer > 0.2
        ? `CLOSING IN — Catch Up (${Math.max(0, Math.ceil(3.8 - this.followLostTimer))}s)`
        : `Tailing ${obj.vipName ?? 'Target'}`;
    }
    if (obj.type === 'TIMED_MULTI_DELIVERY') {
      const total = obj.waypoints?.length ?? 1;
      return `${this.deliveryVisited.size}/${total} Drops Delivered`;
    }
    if (obj.type === 'SURVIVE_TIME') {
      return `${Math.ceil(Math.max(0, this.surviveTimer))}s remaining`;
    }
    if (obj.type === 'RACE_CHECKPOINTS' && obj.waypoints) {
      return `Checkpoint ${this.raceWaypointIdx + 1}/${obj.waypoints.length}`;
    }
    if (obj.type === 'ESCAPE_WANTED') {
      return wantedLevel > 0 ? `Lose ${wantedLevel}★ Heat` : 'Clear!';
    }
    return null;
  }

  public start(
    mission: MissionData,
    player: PlayerState,
    hooks: MissionActivationHooks,
    startObjectiveIndex = 0
  ): void {
    this.activeMission = mission;
    this.objectiveIdx = Math.max(0, Math.min(mission.objectives.length - 1, startObjectiveIndex));
    this.checkpointIdx = this.objectiveIdx;
    this.lastFailedMission = null;
    this.lastFailReason = null;
    this.raceWaypointIdx = 0;
    this.surviveTimer = 0;
    this.missionTimer = null;
    this.targetKillTotal = 0;
    this.targetKilled = 0;
    this.waveCurrent = 0;
    this.waveTotal = 0;
    this.waveDelayTimer = 0;
    this.deliveryVisited.clear();
    this.followLostTimer = 0;
    this.stealthSpottedCount = 0;
    this.missionElapsedSec = 0;
    this.minHpPctDuringMission = player.hp / Math.max(1, player.maxHp);
    this.maxWantedDuringMission = 0;
    this.lastGoldEarned = false;
    this.activateCurrentObjective(player, hooks);
  }

  public failCurrentMission(reason: string, hooks?: Pick<MissionStepHooks, 'onToast' | 'onMissionFailed'>): void {
    if (!this.activeMission) return;
    this.lastFailedMission = this.activeMission;
    this.lastCheckpointIdx = this.checkpointIdx;
    this.lastFailReason = reason;
    this.clear();
    hooks?.onToast(reason);
    hooks?.onMissionFailed?.(reason);
  }

  public retryFromCheckpoint(
    player: PlayerState,
    hooks: MissionActivationHooks
  ): { mission: MissionData; checkpointMarker: string } | null {
    const mission = this.lastFailedMission;
    if (!mission) return null;
    const cpIdx = Math.max(0, Math.min(mission.objectives.length - 1, this.lastCheckpointIdx));
    hooks.onClearMissionNpcs?.();
    this.start(mission, player, hooks, cpIdx);
    const prevObj = cpIdx > 0 ? mission.objectives[cpIdx - 1] : null;
    const checkpointMarker = prevObj?.targetMarker ?? mission.startMarker;
    return { mission, checkpointMarker };
  }

  public notifyTargetKilled(): void {
    this.targetKilled++;
  }

  public notifyStealthSpotted(
    guard: NpcEntity,
    npcs: NpcEntity[],
    hooks: MissionStepHooks
  ): void {
    const obj = this.getCurrentObjective();
    if (!obj || obj.type !== 'STEALTH') return;
    this.stealthSpottedCount++;

    if (obj.failOnSpotted) {
      this.failCurrentMission('Spotted by Security — Cover Blown!', hooks);
      return;
    }

    // Escalate to live combat when stealth is optional/soft
    for (const n of npcs) {
      if (n.isStealthGuard) {
        n.isStealthGuard = false;
        n.alertLevel = 100;
      }
    }
    guard.isStealthGuard = false;
    hooks.onTriggerWanted(Math.max(1, obj.triggerWanted ?? 2));
    hooks.onToast('Spotted! Push through to the objective!');
  }

  public notifyVipKilled(vip: NpcEntity, hooks: MissionStepHooks): void {
    const obj = this.getCurrentObjective();
    if (!obj || obj.type !== 'ESCORT') return;
    this.failCurrentMission(`${vip.name ?? obj.vipName ?? 'VIP'} Eliminated!`, hooks);
  }

  public tryCompleteInteract(
    player: PlayerState,
    save: SaveState,
    hooks: MissionStepHooks
  ): boolean {
    const obj = this.getCurrentObjective();
    if (!obj || (obj.type !== 'INTERACT' && obj.type !== 'STEALTH')) return false;
    const lm = this.landmarks[obj.targetMarker];
    if (!lm || Math.hypot(player.x - lm.x, player.y - lm.y) >= 115) return false;
    hooks.onSpawnBurst(lm.x, lm.y, '#00e5ff', 14, 130);
    this.completeObjective(player, save, hooks);
    return true;
  }

  public notifyEnteredVehicle(
    kind: VehicleKind,
    player: PlayerState,
    save: SaveState,
    hooks: MissionStepHooks
  ): boolean {
    const obj = this.getCurrentObjective();
    if (!obj || obj.type !== 'ENTER_VEHICLE') return false;
    if (!obj.spawnVehicle || kind === obj.spawnVehicle) {
      this.completeObjective(player, save, hooks);
      return true;
    }
    return false;
  }

  public update(
    dt: number,
    player: PlayerState,
    wantedLevel: number,
    npcs: readonly NpcEntity[],
    save: SaveState,
    hooks: MissionStepHooks
  ): void {
    const obj = this.getCurrentObjective();
    if (!obj) return;

    this.missionElapsedSec += dt;
    this.minHpPctDuringMission = Math.min(
      this.minHpPctDuringMission,
      player.hp / Math.max(1, player.maxHp)
    );
    this.maxWantedDuringMission = Math.max(this.maxWantedDuringMission, wantedLevel);

    if (this.missionTimer !== null) {
      this.missionTimer -= dt;
      if (this.missionTimer <= 0) {
        this.missionTimer = null;
        this.failCurrentMission('Time Expired!', hooks);
        hooks.onTimeExpired();
        return;
      }
    }

    const lm = this.landmarks[obj.targetMarker];

    if (obj.type === 'GO_TO' || obj.type === 'DELIVER') {
      if (lm && Math.hypot(player.x - lm.x, player.y - lm.y) < 82) {
        hooks.onSpawnBurst(lm.x, lm.y, '#00e5ff', 14, 120);
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'STEALTH') {
      if (lm && Math.hypot(player.x - lm.x, player.y - lm.y) < 86) {
        hooks.onSpawnBurst(lm.x, lm.y, '#00e5ff', 18, 135);
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'RACE_CHECKPOINTS') {
      const list = obj.waypoints ?? [obj.targetMarker];
      const cpLm = this.landmarks[list[this.raceWaypointIdx]];
      if (cpLm && Math.hypot(player.x - cpLm.x, player.y - cpLm.y) < 92) {
        hooks.onObjectiveAudio();
        hooks.onSpawnBurst(cpLm.x, cpLm.y, '#ff2e88', 14, 140);
        this.raceWaypointIdx++;
        if (this.raceWaypointIdx >= list.length) {
          this.completeObjective(player, save, hooks);
        } else {
          hooks.onToast(`Checkpoint ${this.raceWaypointIdx}/${list.length}`);
        }
      }
    } else if (obj.type === 'TIMED_MULTI_DELIVERY') {
      const list = obj.waypoints ?? [obj.targetMarker];
      for (let i = 0; i < list.length; i++) {
        if (this.deliveryVisited.has(i)) continue;
        const dropLm = this.landmarks[list[i]];
        if (dropLm && Math.hypot(player.x - dropLm.x, player.y - dropLm.y) < 96) {
          this.deliveryVisited.add(i);
          hooks.onObjectiveAudio();
          hooks.onSpawnBurst(dropLm.x, dropLm.y, '#00e5ff', 16, 150);
          hooks.onToast(`Drop ${this.deliveryVisited.size}/${list.length} Delivered!`);
          if (obj.triggerWanted && obj.triggerWanted > 0) {
            hooks.onTriggerWanted(Math.min(5, obj.triggerWanted + this.deliveryVisited.size - 1));
          }
          break;
        }
      }
      if (this.deliveryVisited.size >= list.length) {
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'KILL_TARGET') {
      const remaining = npcs.filter((n) => n.isMissionTarget).length;
      if (remaining === 0) {
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'DEFEND_WAVES') {
      const remaining = npcs.filter((n) => n.isMissionTarget).length;
      if (this.waveDelayTimer > 0) {
        this.waveDelayTimer -= dt;
        if (this.waveDelayTimer <= 0 && lm) {
          this.waveCurrent++;
          const baseCount = obj.value ?? 3;
          const spawnCount = this.waveCurrent === this.waveTotal ? baseCount + 1 : baseCount;
          hooks.onSpawnMissionEnemies(
            lm.x,
            lm.y,
            spawnCount,
            obj.enemyGroup ?? 'zafar_gang'
          );
          hooks.onToast(`Wave ${this.waveCurrent}/${this.waveTotal} Incoming!`);
        }
      } else if (remaining === 0) {
        if (this.waveCurrent >= this.waveTotal) {
          this.completeObjective(player, save, hooks);
        } else {
          this.waveDelayTimer = 2.0;
          hooks.onObjectiveAudio();
          hooks.onToast(`Wave ${this.waveCurrent}/${this.waveTotal} Cleared!`);
        }
      }
    } else if (obj.type === 'ESCORT') {
      const vip = npcs.find((n) => n.isVip);
      if (!vip) {
        this.failCurrentMission(`${obj.vipName ?? 'VIP'} Eliminated!`, hooks);
        return;
      }
      if (
        lm &&
        Math.hypot(player.x - lm.x, player.y - lm.y) < 95 &&
        Math.hypot(vip.x - lm.x, vip.y - lm.y) < 185
      ) {
        hooks.onSpawnBurst(lm.x, lm.y, '#00e5ff', 18, 140);
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'FOLLOW') {
      const target = npcs.find((n) => n.isFollowTarget);
      if (!target) {
        this.failCurrentMission(`Lost ${obj.vipName ?? 'the target'}!`, hooks);
        return;
      }
      const maxDist = obj.followMaxDist ?? 560;
      const dist = Math.hypot(target.x - player.x, target.y - player.y);
      if (dist > maxDist) {
        this.followLostTimer += dt;
        if (this.followLostTimer >= 3.8) {
          this.failCurrentMission(`Lost sight of ${obj.vipName ?? 'the target'}!`, hooks);
          return;
        }
      } else {
        this.followLostTimer = Math.max(0, this.followLostTimer - dt * 1.5);
      }
      const wps = target.followWaypoints ?? [];
      const finalWp = wps[wps.length - 1] ?? lm;
      if (
        finalWp &&
        Math.hypot(target.x - finalWp.x, target.y - finalWp.y) < 55 &&
        dist < 260
      ) {
        hooks.onSpawnBurst(target.x, target.y, '#ff2e88', 16, 130);
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'ESCAPE_WANTED') {
      if (wantedLevel === 0) {
        this.completeObjective(player, save, hooks);
      }
    } else if (obj.type === 'SURVIVE_TIME') {
      this.surviveTimer -= dt;
      if (this.surviveTimer <= 0) {
        this.completeObjective(player, save, hooks);
      } else if (
        this.rng.chance(dt * 0.45) &&
        npcs.filter((n) => n.role === 'enemy').length < 4 &&
        lm
      ) {
        hooks.onSpawnMissionEnemies(lm.x, lm.y, 1, obj.enemyGroup ?? 'zafar_gang');
      }
    }
  }

  public completeObjective(
    player: PlayerState,
    save: SaveState,
    hooks: MissionStepHooks
  ): void {
    if (!this.activeMission) return;
    hooks.onObjectiveAudio();
    this.objectiveIdx++;
    if (this.objectiveIdx >= this.activeMission.objectives.length) {
      const completed = this.activeMission;
      const goldEarned = this.evaluateGoldMedal(completed);
      this.lastGoldEarned = goldEarned;
      const updatedSave = this.computeCompletionSave(completed, save, goldEarned);
      this.lastFailedMission = null;
      this.lastFailReason = null;
      this.clear();
      hooks.onMissionFinished(completed, updatedSave, goldEarned);
    } else {
      const nextObj = this.activeMission.objectives[this.objectiveIdx];
      if (nextObj?.checkpoint || this.objectiveIdx >= 1) {
        this.checkpointIdx = this.objectiveIdx;
        hooks.onToast('Checkpoint Reached');
      } else {
        hooks.onToast('Objective Complete');
      }
      this.activateCurrentObjective(player, hooks);
    }
  }

  public evaluateGoldMedal(mission: MissionData): boolean {
    const criteria = mission.goldCriteria;
    if (!criteria) return false;
    if (criteria.maxTimeSec !== undefined && this.missionElapsedSec > criteria.maxTimeSec) {
      return false;
    }
    if (criteria.minHpPct !== undefined && this.minHpPctDuringMission < criteria.minHpPct) {
      return false;
    }
    if (criteria.noSpotted && this.stealthSpottedCount > 0) {
      return false;
    }
    if (criteria.maxWanted !== undefined && this.maxWantedDuringMission > criteria.maxWanted) {
      return false;
    }
    return true;
  }

  private activateCurrentObjective(
    player: PlayerState,
    hooks: MissionActivationHooks
  ): void {
    const obj = this.getCurrentObjective();
    if (!obj) return;

    this.surviveTimer = obj.type === 'SURVIVE_TIME' ? obj.value ?? 20 : 0;
    this.raceWaypointIdx = 0;
    this.missionTimer = obj.timeLimit ?? null;
    this.targetKillTotal = 0;
    this.targetKilled = 0;
    this.waveCurrent = 0;
    this.waveTotal = 0;
    this.waveDelayTimer = 0;
    this.deliveryVisited.clear();
    this.followLostTimer = 0;

    if (obj.triggerWanted && obj.triggerWanted > 0) {
      hooks.onTriggerWanted(obj.triggerWanted);
    }

    const lm = this.landmarks[obj.targetMarker] ?? this.landmarks.gears_garage;
    if (!lm) return;

    if (obj.spawnVehicle) {
      const offsetX = obj.spawnVehicle === 'speedboat' ? 0 : 56;
      const offsetY = obj.spawnVehicle === 'speedboat' ? 0 : 18;
      hooks.onSpawnMissionVehicle(lm.x + offsetX, lm.y + offsetY, obj.spawnVehicle);
    }
    if (obj.type === 'KILL_TARGET') {
      const count = obj.value ?? 4;
      hooks.onSpawnMissionEnemies(lm.x, lm.y, count, obj.enemyGroup ?? 'loan_sharks');
      this.targetKillTotal = count;
    }
    if (obj.type === 'DEFEND_WAVES') {
      this.waveTotal = Math.max(1, obj.waves ?? 3);
      this.waveCurrent = 1;
      const count = obj.value ?? 3;
      hooks.onSpawnMissionEnemies(lm.x, lm.y, count, obj.enemyGroup ?? 'zafar_gang');
      this.targetKillTotal = count;
    }
    if (obj.type === 'STEALTH') {
      hooks.onSpawnStealthGuards?.(lm.x, lm.y, obj.value ?? 3);
    }
    if (obj.type === 'ESCORT') {
      hooks.onSpawnVip?.(player.x + 34, player.y + 18, obj.vipName ?? 'VIP');
      if (obj.value && obj.value > 0) {
        hooks.onSpawnMissionEnemies(lm.x, lm.y, obj.value, obj.enemyGroup ?? 'rathnavel_guards');
      }
    }
    if (obj.type === 'FOLLOW') {
      const ids = obj.waypoints && obj.waypoints.length > 0 ? obj.waypoints : [obj.targetMarker];
      const wps = ids
        .map((id) => this.landmarks[id])
        .filter((m): m is LandmarkMarker => Boolean(m))
        .map((m) => ({ x: m.x, y: m.y }));
      const startX = player.x + 120;
      const startY = player.y + 20;
      hooks.onSpawnFollowTarget?.(startX, startY, wps, obj.vipName ?? 'Suspect');
    }
    if (obj.type === 'SURVIVE_TIME') {
      hooks.onSpawnMissionEnemies(lm.x, lm.y, 4, obj.enemyGroup ?? 'zafar_gang');
    }
    if (obj.withAllies) {
      hooks.onSpawnMissionAllies(player.x, player.y, 3);
    }
  }

  private computeCompletionSave(
    completed: MissionData,
    save: SaveState,
    goldEarned: boolean
  ): SaveState {
    const completedMissionIds = completed.isSide
      ? save.completedMissionIds
      : Array.from(new Set([...save.completedMissionIds, completed.id]));

    const completedSideIds = completed.isSide
      ? Array.from(new Set([...(save.completedSideIds ?? []), completed.id]))
      : [...(save.completedSideIds ?? [])];

    const goldMedalMissionIds = goldEarned
      ? Array.from(new Set([...(save.goldMedalMissionIds ?? []), completed.id]))
      : [...(save.goldMedalMissionIds ?? [])];

    const currentMissionIndex = completed.isSide
      ? save.currentMissionIndex
      : Math.min(
          MAIN_MISSIONS.length - 1,
          Math.max(save.currentMissionIndex, completed.number)
        );

    const unlockedWeapons = [...save.unlockedWeapons];
    if (completed.unlocksWeapon && !unlockedWeapons.includes(completed.unlocksWeapon)) {
      unlockedWeapons.push(completed.unlocksWeapon);
    }

    const goldBonus = goldEarned ? 500 : 0;

    return {
      ...save,
      cash: save.cash + completed.rewardCash + goldBonus,
      completedMissionIds,
      completedSideIds,
      goldMedalMissionIds,
      currentMissionIndex,
      unlockedWeapons,
      respect: save.respect + (completed.isSide ? 15 : 50) + (goldEarned ? 25 : 0),
    };
  }
}
```

### `src/game/systems/navGrid.ts` (433 lines)

```ts
import { SpatialHashGrid } from '../spatialGrid';
import { BuildingRect } from '../types';
import { RoadSegment } from '../mapLoader';

export interface NavPoint {
  x: number;
  y: number;
}

export interface NavGridConfig {
  worldWidth: number;
  worldHeight: number;
  seaStartY: number;
  bayEastX: number;
  cellSize?: number;
  roads: readonly RoadSegment[];
  buildingGrid: SpatialHashGrid<BuildingRect>;
  lighthousePier?: RoadSegment | null;
}

// Cell traversal cost codes
export const NAV_BLOCKED = 0;
export const NAV_SIDEWALK = 1;
export const NAV_ROAD = 4;

/**
 * Grid-based sidewalk-preferring navigation mesh with zero-allocation A*.
 * Sidewalks/open ground cost 1, asphalt roads cost 4 (pedestrians only cross when needed),
 * and buildings/water are blocked (0).
 */
export class NavGrid {
  public readonly cellSize: number;
  public readonly cols: number;
  public readonly rows: number;
  private readonly costs: Uint8Array;

  // Scratch buffers reused across every A* query (generation-stamped to avoid clears)
  private readonly gScore: Float32Array;
  private readonly fScore: Float32Array;
  private readonly cameFrom: Int32Array;
  private readonly visitedStamp: Uint32Array;
  private readonly closedStamp: Uint32Array;
  private stamp = 1;

  // Binary min-heap for open set
  private readonly heapNodes: Int32Array;
  private readonly heapF: Float32Array;

  constructor(private readonly cfg: NavGridConfig) {
    this.cellSize = cfg.cellSize ?? 64;
    this.cols = Math.ceil(cfg.worldWidth / this.cellSize);
    this.rows = Math.ceil(cfg.worldHeight / this.cellSize);
    const total = this.cols * this.rows;

    this.costs = new Uint8Array(total);
    this.gScore = new Float32Array(total);
    this.fScore = new Float32Array(total);
    this.cameFrom = new Int32Array(total);
    this.visitedStamp = new Uint32Array(total);
    this.closedStamp = new Uint32Array(total);
    this.heapNodes = new Int32Array(total);
    this.heapF = new Float32Array(total);

    this.bake();
  }

  private bake(): void {
    const {
      worldWidth,
      worldHeight,
      seaStartY,
      bayEastX,
      roads,
      buildingGrid,
      lighthousePier,
    } = this.cfg;
    const half = this.cellSize * 0.5;
    const queryPad = 14;

    for (let r = 0; r < this.rows; r++) {
      const cy = r * this.cellSize + half;
      for (let c = 0; c < this.cols; c++) {
        const cx = c * this.cellSize + half;
        const idx = r * this.cols + c;

        // World bounds
        if (cx < 60 || cx > worldWidth - 60 || cy < 60 || cy > worldHeight - 60) {
          this.costs[idx] = NAV_BLOCKED;
          continue;
        }

        // Lighthouse pier overrides sea check
        const onPier =
          lighthousePier != null &&
          cx >= lighthousePier.x - 4 &&
          cx <= lighthousePier.x + lighthousePier.w + 4 &&
          cy >= lighthousePier.y - 4 &&
          cy <= lighthousePier.y + lighthousePier.h + 4;

        if (!onPier && (cy > seaStartY - 8 || cx > bayEastX - 8)) {
          this.costs[idx] = NAV_BLOCKED;
          continue;
        }

        // Building footprint check via spatial hash grid
        const nearbyBuildings = buildingGrid.queryRect(
          cx - queryPad,
          cy - queryPad,
          cx + queryPad,
          cy + queryPad
        );
        let hitsBuilding = false;
        for (const b of nearbyBuildings) {
          if (
            cx + queryPad > b.x &&
            cx - queryPad < b.x + b.w &&
            cy + queryPad > b.y &&
            cy - queryPad < b.y + b.h
          ) {
            hitsBuilding = true;
            break;
          }
        }
        if (hitsBuilding) {
          this.costs[idx] = NAV_BLOCKED;
          continue;
        }

        // Check whether cell center falls inside an asphalt road carriageway
        let onRoad = false;
        for (const rd of roads) {
          if (rd === lighthousePier) continue;
          const margin = 12; // keep sidewalk strip around road edge as cost 1
          if (
            cx >= rd.x + margin &&
            cx <= rd.x + rd.w - margin &&
            cy >= rd.y + margin &&
            cy <= rd.y + rd.h - margin
          ) {
            onRoad = true;
            break;
          }
        }
        this.costs[idx] = onRoad ? NAV_ROAD : NAV_SIDEWALK;
      }
    }
  }

  public worldToCell(x: number, y: number): { col: number; row: number } {
    return {
      col: Math.max(0, Math.min(this.cols - 1, Math.floor(x / this.cellSize))),
      row: Math.max(0, Math.min(this.rows - 1, Math.floor(y / this.cellSize))),
    };
  }

  public cellToWorld(col: number, row: number): NavPoint {
    return {
      x: (col + 0.5) * this.cellSize,
      y: (row + 0.5) * this.cellSize,
    };
  }

  public getCellCost(col: number, row: number): number {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return NAV_BLOCKED;
    return this.costs[row * this.cols + col];
  }

  public isWalkableWorld(x: number, y: number): boolean {
    const { col, row } = this.worldToCell(x, y);
    return this.getCellCost(col, row) !== NAV_BLOCKED;
  }

  public findNearestWalkableCell(
    col: number,
    row: number,
    preferSidewalk = false
  ): { col: number; row: number } | null {
    const startCost = this.getCellCost(col, row);
    if (startCost !== NAV_BLOCKED && (!preferSidewalk || startCost === NAV_SIDEWALK)) {
      return { col, row };
    }
    let fallback: { col: number; row: number } | null =
      startCost !== NAV_BLOCKED ? { col, row } : null;

    for (let rad = 1; rad <= 5; rad++) {
      for (let dr = -rad; dr <= rad; dr++) {
        for (let dc = -rad; dc <= rad; dc++) {
          if (Math.abs(dr) !== rad && Math.abs(dc) !== rad) continue;
          const nc = col + dc;
          const nr = row + dr;
          const cost = this.getCellCost(nc, nr);
          if (cost === NAV_BLOCKED) continue;
          if (!preferSidewalk || cost === NAV_SIDEWALK) {
            return { col: nc, row: nr };
          }
          if (!fallback) fallback = { col: nc, row: nr };
        }
      }
    }
    return fallback;
  }

  /**
   * Computes a waypoint path from (sx, sy) to (gx, gy).
   * When `preferSidewalk` is true (civilians), asphalt road cells cost 4x sidewalk cells.
   * When false (combat/police), road and sidewalk cost equally for direct pursuit.
   */
  public findPath(
    sx: number,
    sy: number,
    gx: number,
    gy: number,
    options?: { preferSidewalk?: boolean; maxExpanded?: number }
  ): NavPoint[] {
    const preferSidewalk = options?.preferSidewalk ?? true;
    const maxExpanded = options?.maxExpanded ?? 450;

    const rawStart = this.worldToCell(sx, sy);
    const rawGoal = this.worldToCell(gx, gy);
    const start = this.findNearestWalkableCell(rawStart.col, rawStart.row, false);
    const goal = this.findNearestWalkableCell(rawGoal.col, rawGoal.row, false);
    if (!start || !goal) return [];
    if (start.col === goal.col && start.row === goal.row) {
      return [{ x: gx, y: gy }];
    }

    // Advance generation stamp
    this.stamp++;
    if (this.stamp >= 0xfffffffe) {
      this.visitedStamp.fill(0);
      this.closedStamp.fill(0);
      this.stamp = 1;
    }
    const stamp = this.stamp;

    const startIdx = start.row * this.cols + start.col;
    const goalIdx = goal.row * this.cols + goal.col;

    this.visitedStamp[startIdx] = stamp;
    this.gScore[startIdx] = 0;
    this.cameFrom[startIdx] = -1;
    const startH = this.heuristic(start.col, start.row, goal.col, goal.row);
    this.fScore[startIdx] = startH;

    let heapSize = 0;
    heapSize = this.heapPush(heapSize, startIdx, startH);

    // 8-connected directions (cardinal + diagonal)
    const dirs = [
      [1, 0, 1.0],
      [-1, 0, 1.0],
      [0, 1, 1.0],
      [0, -1, 1.0],
      [1, 1, 1.414],
      [1, -1, 1.414],
      [-1, 1, 1.414],
      [-1, -1, 1.414],
    ] as const;

    let expanded = 0;
    let bestNode = startIdx;
    let bestDistToGoal = startH;

    while (heapSize > 0 && expanded < maxExpanded) {
      const current = this.heapNodes[0];
      heapSize = this.heapPop(heapSize);

      if (this.closedStamp[current] === stamp) continue;
      this.closedStamp[current] = stamp;
      expanded++;

      if (current === goalIdx) {
        bestNode = goalIdx;
        break;
      }

      const curRow = Math.floor(current / this.cols);
      const curCol = current - curRow * this.cols;
      const curH = this.heuristic(curCol, curRow, goal.col, goal.row);
      if (curH < bestDistToGoal) {
        bestDistToGoal = curH;
        bestNode = current;
      }

      const curG = this.gScore[current];

      for (let d = 0; d < dirs.length; d++) {
        const dc = dirs[d][0];
        const dr = dirs[d][1];
        const stepLen = dirs[d][2];
        const nc = curCol + dc;
        const nr = curRow + dr;
        if (nc < 0 || nc >= this.cols || nr < 0 || nr >= this.rows) continue;

        const nIdx = nr * this.cols + nc;
        const rawCost = this.costs[nIdx];
        if (rawCost === NAV_BLOCKED || this.closedStamp[nIdx] === stamp) continue;

        // Prevent corner cutting across diagonal buildings
        if (dc !== 0 && dr !== 0) {
          if (
            this.costs[curRow * this.cols + nc] === NAV_BLOCKED ||
            this.costs[nr * this.cols + curCol] === NAV_BLOCKED
          ) {
            continue;
          }
        }

        const tileWeight = preferSidewalk ? rawCost : 1;
        const tentativeG = curG + stepLen * tileWeight;

        if (this.visitedStamp[nIdx] !== stamp || tentativeG < this.gScore[nIdx]) {
          this.visitedStamp[nIdx] = stamp;
          this.cameFrom[nIdx] = current;
          this.gScore[nIdx] = tentativeG;
          const f = tentativeG + this.heuristic(nc, nr, goal.col, goal.row);
          this.fScore[nIdx] = f;
          heapSize = this.heapPush(heapSize, nIdx, f);
        }
      }
    }

    // Reconstruct path from bestNode back to startIdx
    const reversed: NavPoint[] = [];
    let node = bestNode;
    let guard = 0;
    while (node !== -1 && node !== startIdx && guard < 256) {
      const r = Math.floor(node / this.cols);
      const c = node - r * this.cols;
      reversed.push(this.cellToWorld(c, r));
      node = this.cameFrom[node];
      guard++;
    }
    reversed.reverse();

    // Replace final cell center with exact goal if goal was reached
    if (bestNode === goalIdx && reversed.length > 0) {
      reversed[reversed.length - 1] = { x: gx, y: gy };
    }
    return reversed;
  }

  /**
   * Finds a nearby walkable cell adjacent to a blocked building cell whose wall
   * sits between the cover cell and the threat (used by tactical police/enemy AI).
   */
  public findCoverNear(x: number, y: number, threatX: number, threatY: number): NavPoint | null {
    const origin = this.worldToCell(x, y);
    const tdx = threatX - x;
    const tdy = threatY - y;
    const tLen = Math.hypot(tdx, tdy) || 1;
    const dirX = tdx / tLen;
    const dirY = tdy / tLen;

    let best: NavPoint | null = null;
    let bestScore = Infinity;

    for (let dr = -4; dr <= 4; dr++) {
      for (let dc = -4; dc <= 4; dc++) {
        const nc = origin.col + dc;
        const nr = origin.row + dr;
        if (this.getCellCost(nc, nr) === NAV_BLOCKED) continue;

        // Check if the cell one step toward the threat is blocked (building wall provides cover)
        const shieldCol = nc + Math.round(dirX);
        const shieldRow = nr + Math.round(dirY);
        if (this.getCellCost(shieldCol, shieldRow) !== NAV_BLOCKED) continue;

        const pt = this.cellToWorld(nc, nr);
        const distFromSelf = Math.hypot(pt.x - x, pt.y - y);
        const distFromThreat = Math.hypot(pt.x - threatX, pt.y - threatY);
        if (distFromThreat < 110 || distFromThreat > 440) continue;

        const score = distFromSelf + Math.abs(distFromThreat - 220) * 0.4;
        if (score < bestScore) {
          bestScore = score;
          best = pt;
        }
      }
    }
    return best;
  }

  private heuristic(c1: number, r1: number, c2: number, r2: number): number {
    const dc = Math.abs(c1 - c2);
    const dr = Math.abs(r1 - r2);
    // Octile distance
    return dc + dr + (1.414 - 2) * Math.min(dc, dr);
  }

  private heapPush(size: number, node: number, f: number): number {
    let i = size;
    this.heapNodes[i] = node;
    this.heapF[i] = f;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (this.heapF[parent] <= this.heapF[i]) break;
      const tn = this.heapNodes[parent];
      const tf = this.heapF[parent];
      this.heapNodes[parent] = this.heapNodes[i];
      this.heapF[parent] = this.heapF[i];
      this.heapNodes[i] = tn;
      this.heapF[i] = tf;
      i = parent;
    }
    return size + 1;
  }

  private heapPop(size: number): number {
    const newSize = size - 1;
    if (newSize <= 0) return 0;
    this.heapNodes[0] = this.heapNodes[newSize];
    this.heapF[0] = this.heapF[newSize];
    let i = 0;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;
      if (left < newSize && this.heapF[left] < this.heapF[smallest]) smallest = left;
      if (right < newSize && this.heapF[right] < this.heapF[smallest]) smallest = right;
      if (smallest === i) break;
      const tn = this.heapNodes[i];
      const tf = this.heapF[i];
      this.heapNodes[i] = this.heapNodes[smallest];
      this.heapF[i] = this.heapF[smallest];
      this.heapNodes[smallest] = tn;
      this.heapF[smallest] = tf;
      i = smallest;
    }
    return newSize;
  }
}
```

### `src/game/systems/spawner.ts` (829 lines)

```ts
import { EntityPool } from '../pool';
import { SeededRng } from '../rng';
import {
  CameraState,
  NpcEntity,
  SpikeStripEntity,
  TacticalRole,
  VehicleEntity,
  WorldCollision,
} from '../simTypes';
import { EnemyArchetype, ObjectiveData, VehicleKind, WeaponId } from '../types';
import {
  BAY_EAST_X,
  INITIAL_PARKED_VEHICLES,
  ROADS,
  SEA_START_Y,
  VEHICLE_SPECS,
} from '../worldData';
import { NavGrid } from './navGrid';
import { TrafficGraph } from './trafficGraph';

const TRAFFIC_POOL_KINDS: readonly VehicleKind[] = [
  'auto_rickshaw',
  'auto_rickshaw',
  'taxi',
  'rusty_sedan',
  'scooter',
  'sports_coupe',
];

const UMBRELLA_COLORS = ['#ff2e88', '#00e5ff', '#ffd166', '#ff9e3d', '#a855f7', '#38bdf8'] as const;
const SHIRT_COLORS = ['#94a3b8', '#cbd5e1', '#f59e0b', '#ec4899', '#22d3ee'] as const;
const TACTICAL_ROLES: readonly TacticalRole[] = ['assault', 'flank_left', 'flank_right', 'cover'];

export const MAX_AMBIENT_TRAFFIC = 18;
export const MAX_AMBIENT_PEDESTRIANS = 26;

function createBlankVehicle(): VehicleEntity {
  return {
    id: 0,
    kind: 'rusty_sedan',
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 100,
    maxHp: 100,
    isTraffic: false,
    isPolice: false,
    isMissionVehicle: false,
    isRoadblock: false,
    driverIsPlayer: false,
    airTimer: 0,
    sirenPhase: 0,
    aiLaneDir: 0,
    aiTurnCooldown: 0,
    laneEdgeId: undefined,
    laneProgress: undefined,
    hornCooldown: 0,
    tiresPopped: false,
    turboTuned: false,
    hitFlash: 0,
  };
}

function createBlankNpc(): NpcEntity {
  return {
    id: 0,
    x: 0,
    y: 0,
    prevX: 0,
    prevY: 0,
    vx: 0,
    vy: 0,
    angle: 0,
    prevAngle: 0,
    hp: 30,
    maxHp: 30,
    role: 'civilian',
    spriteVariant: 'civilian_a',
    name: undefined,
    shirtColor: '#94a3b8',
    hasUmbrella: false,
    umbrellaColor: '#00e5ff',
    umbrellaIndex: 0,
    weapon: 'fists',
    fireCooldown: 1,
    aiTimer: 0,
    windupTimer: 0,
    hitFlash: 0,
    shootAnimTimer: 0,
    walkCycle: 0,
    targetX: 0,
    targetY: 0,
    isMissionTarget: false,
    pedState: 'wander',
    pedStateTimer: 0,
    callReported: false,
    path: undefined,
    pathIdx: 0,
    pathCooldown: 0,
    tacticalRole: 'assault',
    inCover: false,
    archetype: undefined,
    bossPhase: undefined,
    bossMolotovCooldown: 0,
    sniperCharge: 0,
    isStealthGuard: false,
    visionRange: undefined,
    visionHalfAngle: undefined,
    alertLevel: 0,
    patrolPoints: undefined,
    patrolIdx: 0,
    isVip: false,
    isFollowTarget: false,
    followWaypoints: undefined,
    followIdx: 0,
  };
}

export class SpawnerSystem {
  private nextEntityId = 1;
  private trafficSpawnTimer = 0;
  public readonly vehiclePool = new EntityPool<VehicleEntity>(createBlankVehicle, 64);
  public readonly npcPool = new EntityPool<NpcEntity>(createBlankNpc, 96);

  constructor(
    private readonly rng: SeededRng,
    private readonly collision: WorldCollision,
    private readonly trafficGraph?: TrafficGraph,
    private readonly navGrid?: NavGrid
  ) {}

  public allocateId(): number {
    return this.nextEntityId++;
  }

  public releaseVehicle(v: VehicleEntity): void {
    v.driverIsPlayer = false;
    v.isMissionVehicle = false;
    v.isRoadblock = false;
    v.laneEdgeId = undefined;
    v.laneProgress = undefined;
    v.tiresPopped = false;
    v.turboTuned = false;
    this.vehiclePool.release(v);
  }

  public releaseNpc(n: NpcEntity): void {
    n.path = undefined;
    n.pathIdx = 0;
    n.isMissionTarget = false;
    n.name = undefined;
    n.archetype = undefined;
    n.bossPhase = undefined;
    n.bossMolotovCooldown = 0;
    n.sniperCharge = 0;
    n.isStealthGuard = false;
    n.alertLevel = 0;
    n.patrolPoints = undefined;
    n.patrolIdx = 0;
    n.isVip = false;
    n.isFollowTarget = false;
    n.followWaypoints = undefined;
    n.followIdx = 0;
    this.npcPool.release(n);
  }

  public seedInitialVehicles(vehicles: VehicleEntity[]): void {
    for (const v of vehicles) this.releaseVehicle(v);
    vehicles.length = 0;
    for (const v of INITIAL_PARKED_VEHICLES) {
      this.spawnVehicle(vehicles, v.kind, v.x, v.y, v.angle, false);
    }
  }

  public spawnVehicle(
    vehicles: VehicleEntity[],
    kind: VehicleKind,
    x: number,
    y: number,
    angle: number,
    isTraffic: boolean,
    isMissionVehicle = false
  ): VehicleEntity {
    const spec = VEHICLE_SPECS[kind];
    const safe = spec.isBoat ? { x, y } : this.collision.findSafeSpotNear(x, y);
    const ent = this.vehiclePool.acquire();
    ent.id = this.allocateId();
    ent.kind = kind;
    ent.x = safe.x;
    ent.y = safe.y;
    ent.prevX = safe.x;
    ent.prevY = safe.y;
    ent.vx = 0;
    ent.vy = 0;
    ent.angle = angle;
    ent.prevAngle = angle;
    ent.hp = spec.maxHp;
    ent.maxHp = spec.maxHp;
    ent.isTraffic = isTraffic;
    ent.isPolice = kind === 'police_cruiser';
    ent.isMissionVehicle = isMissionVehicle;
    ent.isRoadblock = false;
    ent.driverIsPlayer = false;
    ent.airTimer = 0;
    ent.sirenPhase = this.rng.range(0, 6);
    ent.aiLaneDir = this.rng.int(0, 3);
    ent.aiTurnCooldown = this.rng.range(1, 3);
    ent.laneEdgeId = undefined;
    ent.laneProgress = undefined;
    ent.hornCooldown = this.rng.range(2.5, 6);
    ent.tiresPopped = false;
    ent.turboTuned = false;
    ent.hitFlash = 0;
    vehicles.push(ent);
    return ent;
  }

  public ensureNearbyVehicle(
    vehicles: VehicleEntity[],
    x: number,
    y: number,
    kind: VehicleKind
  ): VehicleEntity {
    const existing = vehicles.find(
      (v) => !v.driverIsPlayer && Math.hypot(v.x - x, v.y - y) < 160 && v.kind === kind
    );
    if (existing) return existing;
    return this.spawnVehicle(vehicles, kind, x, y, 0, false, true);
  }

  public spawnMissionEnemies(
    npcs: NpcEntity[],
    cx: number,
    cy: number,
    count: number,
    group: NonNullable<ObjectiveData['enemyGroup']>
  ): void {
    for (let i = 0; i < count; i++) {
      const isRathnavel = group === 'boss_rathnavel' && i === 0;
      const isCaptain = group === 'boss_captain' && i === 0;
      const isBoss = isRathnavel || isCaptain;

      let archetype: EnemyArchetype = 'grunt';
      if (isRathnavel) archetype = 'boss_rathnavel';
      else if (isCaptain) archetype = 'boss_captain';
      else if (group === 'rathnavel_guards' || group === 'boss_rathnavel' || group === 'boss_captain') {
        archetype = i % 4 === 1 ? 'sniper' : i % 4 === 2 ? 'bruiser' : i % 4 === 3 ? 'enforcer' : 'grunt';
      } else if (group === 'zafar_gang') {
        archetype = i % 3 === 1 ? 'bruiser' : i % 3 === 2 ? 'enforcer' : 'grunt';
      } else if (group === 'police') {
        archetype = i % 3 === 1 ? 'enforcer' : 'grunt';
      } else {
        archetype = i % 3 === 0 ? 'bruiser' : 'grunt';
      }

      const angle = (i / Math.max(1, count)) * Math.PI * 2;
      const dist = isBoss ? 125 : archetype === 'sniper' ? 230 : this.rng.range(95, 185);
      const pos = this.collision.findSafeSpotNear(
        cx + Math.cos(angle) * dist,
        cy + Math.sin(angle) * dist
      );
      const shirtColor = isBoss
        ? '#ffd166'
        : group === 'police'
          ? '#38bdf8'
          : group === 'zafar_gang'
            ? '#f97316'
            : group === 'rathnavel_guards' || group === 'boss_captain' || group === 'boss_rathnavel'
              ? '#e11d48'
              : '#a855f7';

      const weapon: WeaponId = isRathnavel
        ? 'smg'
        : isCaptain
          ? 'shotgun'
          : archetype === 'bruiser'
            ? group === 'loan_sharks'
              ? 'pipe'
              : 'shotgun'
            : archetype === 'enforcer'
              ? 'smg'
              : 'pistol';

      const hp = isRathnavel
        ? 460
        : isCaptain
          ? 310
          : archetype === 'bruiser'
            ? 110
            : archetype === 'enforcer'
              ? 88
              : archetype === 'sniper'
                ? 54
                : group === 'rathnavel_guards'
                  ? 72
                  : 56;

      const spriteVariant = isBoss
        ? 'boss_rathnavel'
        : group === 'police'
          ? 'police'
          : group === 'zafar_gang'
            ? 'enemy_zafar'
            : group === 'rathnavel_guards' || group === 'boss_captain' || group === 'boss_rathnavel'
              ? 'enemy_guard'
              : 'enemy_shark';

      const initialAngle = this.rng.range(0, Math.PI * 2);
      const ent = this.npcPool.acquire();
      ent.id = this.allocateId();
      ent.x = pos.x;
      ent.y = pos.y;
      ent.prevX = pos.x;
      ent.prevY = pos.y;
      ent.vx = 0;
      ent.vy = 0;
      ent.angle = initialAngle;
      ent.prevAngle = initialAngle;
      ent.hp = hp;
      ent.maxHp = hp;
      ent.role = isBoss ? 'boss' : 'enemy';
      ent.spriteVariant = spriteVariant;
      ent.name = isRathnavel
        ? 'SELVAM RATHNAVEL "THE MAHARAJA"'
        : isCaptain
          ? 'PORT CAPTAIN VARMA'
          : undefined;
      ent.shirtColor = shirtColor;
      ent.hasUmbrella = false;
      ent.umbrellaColor = '#000';
      ent.umbrellaIndex = 0;
      ent.weapon = weapon;
      ent.fireCooldown = this.rng.range(0.6, 1.2);
      ent.aiTimer = this.rng.range(0, 0.3);
      ent.windupTimer = 0;
      ent.hitFlash = 0;
      ent.shootAnimTimer = 0;
      ent.walkCycle = 0;
      ent.targetX = pos.x;
      ent.targetY = pos.y;
      ent.isMissionTarget = true;
      ent.pedState = undefined;
      ent.pedStateTimer = 0;
      ent.callReported = false;
      ent.path = undefined;
      ent.pathIdx = 0;
      ent.pathCooldown = this.rng.range(0.1, 0.5);
      ent.tacticalRole = isBoss
        ? 'assault'
        : archetype === 'sniper'
          ? 'cover'
          : TACTICAL_ROLES[i % TACTICAL_ROLES.length];
      ent.inCover = false;
      ent.archetype = archetype;
      ent.bossPhase = isBoss ? 1 : undefined;
      ent.bossMolotovCooldown = isRathnavel ? 3.5 : 0;
      ent.sniperCharge = 0;
      ent.isStealthGuard = false;
      ent.alertLevel = 0;
      ent.patrolPoints = undefined;
      ent.isVip = false;
      ent.isFollowTarget = false;
      npcs.push(ent);
    }
  }

  public spawnStealthGuards(npcs: NpcEntity[], cx: number, cy: number, count: number): NpcEntity[] {
    const spawned: NpcEntity[] = [];
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2 + 0.35;
      const dist = 110 + (i % 2) * 58;
      const p1 = this.collision.findSafeSpotNear(cx + Math.cos(a) * dist, cy + Math.sin(a) * dist);
      const p2 = this.collision.findSafeSpotNear(
        cx + Math.cos(a + 0.9) * dist,
        cy + Math.sin(a + 0.9) * dist
      );
      const ent = this.npcPool.acquire();
      ent.id = this.allocateId();
      ent.x = p1.x;
      ent.y = p1.y;
      ent.prevX = p1.x;
      ent.prevY = p1.y;
      ent.vx = 0;
      ent.vy = 0;
      ent.angle = Math.atan2(p2.y - p1.y, p2.x - p1.x);
      ent.prevAngle = ent.angle;
      ent.hp = 60;
      ent.maxHp = 60;
      ent.role = 'enemy';
      ent.spriteVariant = 'enemy_guard';
      ent.name = 'Security Patrol';
      ent.shirtColor = '#e11d48';
      ent.hasUmbrella = false;
      ent.umbrellaColor = '#000';
      ent.umbrellaIndex = 0;
      ent.weapon = 'pistol';
      ent.fireCooldown = 0.8;
      ent.aiTimer = 0.2;
      ent.windupTimer = 0;
      ent.hitFlash = 0;
      ent.shootAnimTimer = 0;
      ent.walkCycle = 0;
      ent.targetX = p2.x;
      ent.targetY = p2.y;
      ent.isMissionTarget = false;
      ent.archetype = 'grunt';
      ent.isStealthGuard = true;
      ent.visionRange = 215;
      ent.visionHalfAngle = 0.54;
      ent.alertLevel = 0;
      ent.patrolPoints = [p1, p2];
      ent.patrolIdx = 1;
      ent.isVip = false;
      ent.isFollowTarget = false;
      npcs.push(ent);
      spawned.push(ent);
    }
    return spawned;
  }

  public spawnVip(npcs: NpcEntity[], x: number, y: number, name: string): NpcEntity {
    const pos = this.collision.findSafeSpotNear(x, y);
    const ent = this.npcPool.acquire();
    ent.id = this.allocateId();
    ent.x = pos.x;
    ent.y = pos.y;
    ent.prevX = pos.x;
    ent.prevY = pos.y;
    ent.vx = 0;
    ent.vy = 0;
    ent.angle = 0;
    ent.prevAngle = 0;
    ent.hp = 160;
    ent.maxHp = 160;
    ent.role = 'ally';
    ent.spriteVariant = 'ally';
    ent.name = name;
    ent.shirtColor = '#00e5ff';
    ent.hasUmbrella = false;
    ent.umbrellaColor = '#00e5ff';
    ent.umbrellaIndex = 1;
    ent.weapon = 'fists';
    ent.fireCooldown = 1;
    ent.aiTimer = 0.1;
    ent.windupTimer = 0;
    ent.hitFlash = 0;
    ent.shootAnimTimer = 0;
    ent.walkCycle = 0;
    ent.targetX = pos.x;
    ent.targetY = pos.y;
    ent.isMissionTarget = false;
    ent.isVip = true;
    ent.isStealthGuard = false;
    ent.isFollowTarget = false;
    npcs.push(ent);
    return ent;
  }

  public spawnFollowTarget(
    npcs: NpcEntity[],
    startX: number,
    startY: number,
    waypoints: Array<{ x: number; y: number }>,
    name: string
  ): NpcEntity {
    const pos = this.collision.findSafeSpotNear(startX, startY);
    const ent = this.npcPool.acquire();
    ent.id = this.allocateId();
    ent.x = pos.x;
    ent.y = pos.y;
    ent.prevX = pos.x;
    ent.prevY = pos.y;
    ent.vx = 0;
    ent.vy = 0;
    ent.angle = 0;
    ent.prevAngle = 0;
    ent.hp = 240;
    ent.maxHp = 240;
    ent.role = 'ally';
    ent.spriteVariant = 'police';
    ent.name = name;
    ent.shirtColor = '#ff2e88';
    ent.hasUmbrella = false;
    ent.umbrellaColor = '#ff2e88';
    ent.umbrellaIndex = 0;
    ent.weapon = 'fists';
    ent.fireCooldown = 1;
    ent.aiTimer = 0.1;
    ent.windupTimer = 0;
    ent.hitFlash = 0;
    ent.shootAnimTimer = 0;
    ent.walkCycle = 0;
    ent.targetX = waypoints[0]?.x ?? pos.x;
    ent.targetY = waypoints[0]?.y ?? pos.y;
    ent.isMissionTarget = false;
    ent.isVip = false;
    ent.isStealthGuard = false;
    ent.isFollowTarget = true;
    ent.followWaypoints = waypoints.length > 0 ? waypoints : [{ x: pos.x + 200, y: pos.y }];
    ent.followIdx = 0;
    npcs.push(ent);
    return ent;
  }

  public spawnMissionAllies(npcs: NpcEntity[], cx: number, cy: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / Math.max(1, count)) * Math.PI * 2;
      const pos = this.collision.findSafeSpotNear(cx + Math.cos(a) * 65, cy + Math.sin(a) * 65);
      const ent = this.npcPool.acquire();
      ent.id = this.allocateId();
      ent.x = pos.x;
      ent.y = pos.y;
      ent.prevX = pos.x;
      ent.prevY = pos.y;
      ent.vx = 0;
      ent.vy = 0;
      ent.angle = 0;
      ent.prevAngle = 0;
      ent.hp = 140;
      ent.maxHp = 140;
      ent.role = 'ally';
      ent.spriteVariant = 'ally';
      ent.name = undefined;
      ent.shirtColor = '#10b981';
      ent.hasUmbrella = false;
      ent.umbrellaColor = '#000';
      ent.umbrellaIndex = 0;
      ent.weapon = 'pistol';
      ent.fireCooldown = 0.4;
      ent.aiTimer = 0.1;
      ent.windupTimer = 0;
      ent.hitFlash = 0;
      ent.shootAnimTimer = 0;
      ent.walkCycle = 0;
      ent.targetX = pos.x;
      ent.targetY = pos.y;
      ent.isMissionTarget = false;
      ent.pedState = undefined;
      ent.path = undefined;
      ent.pathIdx = 0;
      ent.pathCooldown = 0;
      ent.tacticalRole = 'assault';
      ent.inCover = false;
      npcs.push(ent);
    }
  }

  public spawnPoliceOfficer(
    npcs: NpcEntity[],
    x: number,
    y: number,
    targetX: number,
    targetY: number,
    tacticalRole?: TacticalRole
  ): NpcEntity {
    const pos = this.collision.findSafeSpotNear(x, y);
    const officer = this.npcPool.acquire();
    officer.id = this.allocateId();
    officer.x = pos.x;
    officer.y = pos.y;
    officer.prevX = pos.x;
    officer.prevY = pos.y;
    officer.vx = 0;
    officer.vy = 0;
    officer.angle = 0;
    officer.prevAngle = 0;
    officer.hp = 58;
    officer.maxHp = 58;
    officer.role = 'police';
    officer.spriteVariant = 'police';
    officer.name = undefined;
    officer.shirtColor = '#38bdf8';
    officer.hasUmbrella = false;
    officer.umbrellaColor = '#000';
    officer.umbrellaIndex = 0;
    officer.weapon = 'pistol';
    officer.fireCooldown = 0.85;
    officer.aiTimer = 0.2;
    officer.windupTimer = 0;
    officer.hitFlash = 0;
    officer.shootAnimTimer = 0;
    officer.walkCycle = 0;
    officer.targetX = targetX;
    officer.targetY = targetY;
    officer.isMissionTarget = false;
    officer.pedState = undefined;
    officer.path = undefined;
    officer.pathIdx = 0;
    officer.pathCooldown = this.rng.range(0.1, 0.45);
    officer.tacticalRole = tacticalRole ?? this.rng.pick(TACTICAL_ROLES);
    officer.inCover = false;
    npcs.push(officer);
    return officer;
  }

  /**
   * Deploys a high-wanted police roadblock: two angled police cruisers flanking the road,
   * two tactical officers taking cover behind them, and a deployable spike strip spanning the gap.
   */
  public spawnRoadblock(
    vehicles: VehicleEntity[],
    npcs: NpcEntity[],
    spikeStrips: SpikeStripEntity[],
    cx: number,
    cy: number,
    roadAngle: number,
    crossAngle: number,
    playerX: number,
    playerY: number
  ): SpikeStripEntity {
    const crossX = Math.cos(crossAngle);
    const crossY = Math.sin(crossAngle);
    const alongX = Math.cos(roadAngle);
    const alongY = Math.sin(roadAngle);

    // Two cruisers positioned left & right of center, angled across the lanes
    const c1 = this.spawnVehicle(
      vehicles,
      'police_cruiser',
      cx - crossX * 42,
      cy - crossY * 42,
      crossAngle + 0.24,
      false
    );
    c1.isRoadblock = true;

    const c2 = this.spawnVehicle(
      vehicles,
      'police_cruiser',
      cx + crossX * 42,
      cy + crossY * 42,
      crossAngle - 0.24,
      false
    );
    c2.isRoadblock = true;

    // Two officers taking cover behind the barricade
    this.spawnPoliceOfficer(
      npcs,
      cx - crossX * 46 - alongX * 36,
      cy - crossY * 46 - alongY * 36,
      playerX,
      playerY,
      'cover'
    );
    this.spawnPoliceOfficer(
      npcs,
      cx + crossX * 46 - alongX * 36,
      cy + crossY * 46 - alongY * 36,
      playerX,
      playerY,
      'flank_left'
    );

    // Deploy spike strip right across the center lane opening
    const strip: SpikeStripEntity = {
      id: this.allocateId(),
      x: cx,
      y: cy,
      angle: crossAngle,
      length: 92,
      width: 14,
      triggered: false,
    };
    spikeStrips.push(strip);
    return strip;
  }

  public updateAmbientTrafficAndPedestrians(
    dt: number,
    cam: CameraState,
    vehicles: VehicleEntity[],
    npcs: NpcEntity[]
  ): void {
    this.trafficSpawnTimer -= dt;

    // Despawn & pool far-away ambient traffic & civilians in-place
    for (let i = vehicles.length - 1; i >= 0; i--) {
      const v = vehicles[i];
      if (v.isTraffic && Math.hypot(v.x - cam.x, v.y - cam.y) >= 1450) {
        vehicles.splice(i, 1);
        this.releaseVehicle(v);
      }
    }
    for (let i = npcs.length - 1; i >= 0; i--) {
      const n = npcs[i];
      if (n.role === 'civilian' && Math.hypot(n.x - cam.x, n.y - cam.y) >= 1220) {
        npcs.splice(i, 1);
        this.releaseNpc(n);
      }
    }

    if (this.trafficSpawnTimer > 0) return;
    this.trafficSpawnTimer = 0.55;

    // Maintain up to MAX_AMBIENT_TRAFFIC vehicles along the lane graph near the camera ring
    let trafficCount = 0;
    for (const v of vehicles) if (v.isTraffic) trafficCount++;

    const carsToSpawn = Math.min(2, MAX_AMBIENT_TRAFFIC - trafficCount);
    for (let s = 0; s < carsToSpawn; s++) {
      this.trySpawnTrafficVehicle(cam, vehicles);
    }

    // Maintain up to MAX_AMBIENT_PEDESTRIANS pedestrians on sidewalks near the camera ring
    let civCount = 0;
    for (const n of npcs) if (n.role === 'civilian') civCount++;

    const pedsToSpawn = Math.min(3, MAX_AMBIENT_PEDESTRIANS - civCount);
    for (let s = 0; s < pedsToSpawn; s++) {
      this.trySpawnPedestrian(cam, npcs);
    }
  }

  private trySpawnTrafficVehicle(cam: CameraState, vehicles: VehicleEntity[]): void {
    if (this.trafficGraph && this.trafficGraph.edges.length > 0) {
      const spot = this.trafficGraph.pickEdgeNearRing(cam.x, cam.y, 500, 960, this.rng);
      if (spot) {
        // Ensure no existing vehicle is right on top of the spawn point
        const tooClose = vehicles.some((v) => Math.hypot(v.x - spot.x, v.y - spot.y) < 105);
        if (!tooClose) {
          const kind = this.rng.pick(TRAFFIC_POOL_KINDS);
          const v = this.spawnVehicle(vehicles, kind, spot.x, spot.y, spot.angle, true);
          v.laneEdgeId = spot.edge.id;
          v.laneProgress = spot.progress;
          v.aiLaneDir = spot.edge.dir;
          return;
        }
      }
    }

    // Fallback road spawning if graph has no matching ring edge
    if (ROADS.length <= 1) return;
    const road = ROADS[this.rng.int(0, ROADS.length - 2)];
    const rx =
      road.orientation === 'h'
        ? cam.x + (this.rng.chance(0.5) ? -680 : 680)
        : road.x + road.w * 0.5 + (this.rng.chance(0.5) ? -24 : 24);
    const ry =
      road.orientation === 'v'
        ? cam.y + (this.rng.chance(0.5) ? -540 : 540)
        : road.y + road.h * 0.5 + (this.rng.chance(0.5) ? -24 : 24);

    if (rx > 200 && rx < BAY_EAST_X - 80 && ry > 220 && ry < SEA_START_Y - 40) {
      if (vehicles.some((v) => Math.hypot(v.x - rx, v.y - ry) < 105)) return;
      const kind = this.rng.pick(TRAFFIC_POOL_KINDS);
      const dir =
        road.orientation === 'h'
          ? this.rng.chance(0.5)
            ? 0
            : 2
          : this.rng.chance(0.5)
            ? 1
            : 3;
      const dirAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
      const v = this.spawnVehicle(vehicles, kind, rx, ry, dirAngles[dir], true);
      v.aiLaneDir = dir;
    }
  }

  private trySpawnPedestrian(cam: CameraState, npcs: NpcEntity[]): void {
    const a = this.rng.range(0, Math.PI * 2);
    const dist = this.rng.range(430, 820);
    let px = cam.x + Math.cos(a) * dist;
    let py = cam.y + Math.sin(a) * dist;

    if (px <= 180 || px >= BAY_EAST_X - 60 || py <= 180 || py >= SEA_START_Y - 40) return;

    // Snap onto a nearby sidewalk cell when NavGrid is available
    if (this.navGrid) {
      const cell = this.navGrid.worldToCell(px, py);
      const sidewalk = this.navGrid.findNearestWalkableCell(cell.col, cell.row, true);
      if (!sidewalk) return;
      const worldPt = this.navGrid.cellToWorld(sidewalk.col, sidewalk.row);
      px = worldPt.x + this.rng.range(-16, 16);
      py = worldPt.y + this.rng.range(-16, 16);
    }

    if (this.collision.collidesBuilding(px, py, 16)) return;

    const initAngle = this.rng.range(0, Math.PI * 2);
    const umbIdx = this.rng.int(0, UMBRELLA_COLORS.length - 1);
    const ent = this.npcPool.acquire();
    ent.id = this.allocateId();
    ent.x = px;
    ent.y = py;
    ent.prevX = px;
    ent.prevY = py;
    ent.vx = 0;
    ent.vy = 0;
    ent.angle = initAngle;
    ent.prevAngle = initAngle;
    ent.hp = 30;
    ent.maxHp = 30;
    ent.role = 'civilian';
    ent.spriteVariant = this.rng.chance(0.5) ? 'civilian_a' : 'civilian_b';
    ent.name = undefined;
    ent.shirtColor = this.rng.pick(SHIRT_COLORS);
    ent.hasUmbrella = this.rng.chance(0.72);
    ent.umbrellaColor = UMBRELLA_COLORS[umbIdx];
    ent.umbrellaIndex = umbIdx;
    ent.weapon = 'fists';
    ent.fireCooldown = 1;
    ent.aiTimer = this.rng.range(0.1, 0.7);
    ent.windupTimer = 0;
    ent.hitFlash = 0;
    ent.shootAnimTimer = 0;
    ent.walkCycle = 0;
    ent.targetX = px + this.rng.range(-180, 180);
    ent.targetY = py + this.rng.range(-180, 180);
    ent.isMissionTarget = false;
    ent.pedState = 'wander';
    ent.pedStateTimer = 0;
    ent.callReported = false;
    ent.path = undefined;
    ent.pathIdx = 0;
    ent.pathCooldown = this.rng.range(0.2, 1.2);
    ent.tacticalRole = undefined;
    ent.inCover = false;
    npcs.push(ent);
  }
}
```

### `src/game/systems/trafficGraph.ts` (342 lines)

```ts
import { RoadSegment } from '../mapLoader';
import { SeededRng } from '../rng';

export interface TrafficNode {
  id: number;
  x: number;
  y: number;
  isIntersection: boolean;
  /** Phase offset in seconds so neighboring traffic lights feel staggered across the city */
  signalOffset: number;
  outgoingEdgeIds: number[];
}

export interface TrafficLaneEdge {
  id: number;
  fromNodeId: number;
  toNodeId: number;
  /** 0 = East, 1 = South, 2 = West, 3 = North */
  dir: 0 | 1 | 2 | 3;
  orientation: 'h' | 'v';
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  length: number;
  roadName: string;
}

const LANE_OFFSET = 24; // 1987 India left-hand traffic lane offset from avenue centerline
const SIGNAL_CYCLE = 16; // 16s cycle: 0..6.5 E-W green, 6.5..8 all-red, 8..14.5 N-S green, 14.5..16 all-red

/**
 * Directed two-way lane graph auto-constructed from Marina City's avenue network.
 * Provides intersection nodes, left-hand lane centerlines, traffic signal phases,
 * and turn selection for ambient traffic vehicles.
 */
export class TrafficGraph {
  public readonly nodes: TrafficNode[] = [];
  public readonly edges: TrafficLaneEdge[] = [];
  private readonly edgeMap = new Map<number, TrafficLaneEdge>();
  private readonly nodeMap = new Map<number, TrafficNode>();

  constructor(roads: readonly RoadSegment[]) {
    this.build(roads);
  }

  private build(roads: readonly RoadSegment[]): void {
    const hRoads = roads.filter((r) => r.orientation === 'h' && r.name !== 'Lighthouse Pier');
    const vRoads = roads.filter((r) => r.orientation === 'v' && r.name !== 'Lighthouse Pier');

    // Collect node coordinates per road so we can sort along each avenue
    const hNodes = new Map<RoadSegment, TrafficNode[]>();
    const vNodes = new Map<RoadSegment, TrafficNode[]>();
    for (const r of hRoads) hNodes.set(r, []);
    for (const r of vRoads) vNodes.set(r, []);

    const getOrCreateNode = (x: number, y: number, isIntersection: boolean): TrafficNode => {
      for (const existing of this.nodes) {
        if (Math.hypot(existing.x - x, existing.y - y) < 28) {
          if (isIntersection) existing.isIntersection = true;
          return existing;
        }
      }
      const id = this.nodes.length;
      const node: TrafficNode = {
        id,
        x,
        y,
        isIntersection,
        signalOffset: ((Math.round(x / 500) + Math.round(y / 500)) * 3.5) % SIGNAL_CYCLE,
        outgoingEdgeIds: [],
      };
      this.nodes.push(node);
      this.nodeMap.set(id, node);
      return node;
    };

    // 1. Create intersection nodes where horizontal & vertical avenues cross
    for (const hr of hRoads) {
      const hcy = hr.y + hr.h * 0.5;
      for (const vr of vRoads) {
        const vcx = vr.x + vr.w * 0.5;
        if (
          vcx >= hr.x - 16 &&
          vcx <= hr.x + hr.w + 16 &&
          hcy >= vr.y - 16 &&
          hcy <= vr.y + vr.h + 16
        ) {
          const node = getOrCreateNode(vcx, hcy, true);
          hNodes.get(hr)!.push(node);
          vNodes.get(vr)!.push(node);
        }
      }
    }

    // 2. Add endpoint nodes if a road extends meaningfully beyond its outermost intersections
    for (const hr of hRoads) {
      const list = hNodes.get(hr)!;
      list.sort((a, b) => a.x - b.x);
      const hcy = hr.y + hr.h * 0.5;
      if (list.length === 0 || list[0].x - hr.x > 160) {
        list.unshift(getOrCreateNode(hr.x + 48, hcy, false));
      }
      if (list.length === 0 || hr.x + hr.w - list[list.length - 1].x > 160) {
        list.push(getOrCreateNode(hr.x + hr.w - 48, hcy, false));
      }
    }

    for (const vr of vRoads) {
      const list = vNodes.get(vr)!;
      list.sort((a, b) => a.y - b.y);
      const vcx = vr.x + vr.w * 0.5;
      if (list.length === 0 || list[0].y - vr.y > 160) {
        list.unshift(getOrCreateNode(vcx, vr.y + 48, false));
      }
      if (list.length === 0 || vr.y + vr.h - list[list.length - 1].y > 160) {
        list.push(getOrCreateNode(vcx, vr.y + vr.h - 48, false));
      }
    }

    const addEdge = (
      from: TrafficNode,
      to: TrafficNode,
      dir: 0 | 1 | 2 | 3,
      orientation: 'h' | 'v',
      roadName: string
    ) => {
      // Left-hand traffic lane offset (1987 India)
      let ox = 0;
      let oy = 0;
      if (dir === 0) oy = -LANE_OFFSET; // East -> North lane
      else if (dir === 2) oy = LANE_OFFSET; // West -> South lane
      else if (dir === 1) ox = LANE_OFFSET; // South -> East lane
      else if (dir === 3) ox = -LANE_OFFSET; // North -> West lane

      const startX = from.x + ox;
      const startY = from.y + oy;
      const endX = to.x + ox;
      const endY = to.y + oy;
      const length = Math.hypot(endX - startX, endY - startY);
      if (length < 40) return;

      const id = this.edges.length;
      const edge: TrafficLaneEdge = {
        id,
        fromNodeId: from.id,
        toNodeId: to.id,
        dir,
        orientation,
        startX,
        startY,
        endX,
        endY,
        length,
        roadName,
      };
      this.edges.push(edge);
      this.edgeMap.set(id, edge);
      from.outgoingEdgeIds.push(id);
    };

    // 3. Connect consecutive nodes along each horizontal avenue (East & West lanes)
    for (const hr of hRoads) {
      const list = hNodes.get(hr)!;
      for (let i = 0; i < list.length - 1; i++) {
        const a = list[i];
        const b = list[i + 1];
        if (a.id === b.id) continue;
        addEdge(a, b, 0, 'h', hr.name);
        addEdge(b, a, 2, 'h', hr.name);
      }
    }

    // 4. Connect consecutive nodes along each vertical avenue (South & North lanes)
    for (const vr of vRoads) {
      const list = vNodes.get(vr)!;
      for (let i = 0; i < list.length - 1; i++) {
        const a = list[i];
        const b = list[i + 1];
        if (a.id === b.id) continue;
        addEdge(a, b, 1, 'v', vr.name);
        addEdge(b, a, 3, 'v', vr.name);
      }
    }
  }

  public getEdge(id: number | undefined): TrafficLaneEdge | undefined {
    return id !== undefined ? this.edgeMap.get(id) : undefined;
  }

  public getNode(id: number): TrafficNode | undefined {
    return this.nodeMap.get(id);
  }

  public getPositionOnEdge(edge: TrafficLaneEdge, progress: number): { x: number; y: number } {
    const t = Math.max(0, Math.min(1, progress));
    return {
      x: edge.startX + (edge.endX - edge.startX) * t,
      y: edge.startY + (edge.endY - edge.startY) * t,
    };
  }

  /**
   * Returns true if the traffic signal at the destination node of `edge` permits
   * vehicles along `edge.orientation` to enter the intersection.
   */
  public isGreenFor(edge: TrafficLaneEdge, worldTime: number): boolean {
    const node = this.nodeMap.get(edge.toNodeId);
    if (!node || !node.isIntersection) return true;
    const t = (worldTime + node.signalOffset) % SIGNAL_CYCLE;
    if (edge.orientation === 'h') {
      return t < 6.5;
    }
    return t >= 8.0 && t < 14.5;
  }

  /**
   * Picks the next lane edge leaving `edge.toNodeId`, strongly preferring straight-ahead,
   * then left/right turns, and only U-turning at dead ends.
   */
  public chooseNextEdge(edge: TrafficLaneEdge, rng: SeededRng): TrafficLaneEdge | null {
    const node = this.nodeMap.get(edge.toNodeId);
    if (!node || node.outgoingEdgeIds.length === 0) return null;

    const oppositeDir = (edge.dir + 2) % 4;
    const candidates: TrafficLaneEdge[] = [];
    let straight: TrafficLaneEdge | null = null;
    let uturn: TrafficLaneEdge | null = null;

    for (const eid of node.outgoingEdgeIds) {
      const next = this.edgeMap.get(eid);
      if (!next) continue;
      if (next.dir === edge.dir) {
        straight = next;
      } else if (next.dir === oppositeDir) {
        uturn = next;
      } else {
        candidates.push(next);
      }
    }

    if (straight && (candidates.length === 0 || rng.chance(0.62))) {
      return straight;
    }
    if (candidates.length > 0) {
      return rng.pick(candidates);
    }
    return straight ?? uturn;
  }

  /**
   * Finds a lane edge whose midpoint or projection sits inside [minDist, maxDist] of (cx, cy).
   */
  public pickEdgeNearRing(
    cx: number,
    cy: number,
    minDist: number,
    maxDist: number,
    rng: SeededRng
  ): { edge: TrafficLaneEdge; progress: number; x: number; y: number; angle: number } | null {
    const matches: Array<{ edge: TrafficLaneEdge; progress: number; x: number; y: number }> = [];
    for (const edge of this.edges) {
      // Project (cx, cy) onto segment [start, end]
      const vx = edge.endX - edge.startX;
      const vy = edge.endY - edge.startY;
      const lenSq = vx * vx + vy * vy || 1;
      const rawT = ((cx - edge.startX) * vx + (cy - edge.startY) * vy) / lenSq;

      // Try 2 candidate progress samples along the edge
      const samples = [Math.max(0.15, Math.min(0.85, rawT)), 0.5];
      for (const t of samples) {
        const px = edge.startX + vx * t;
        const py = edge.startY + vy * t;
        const d = Math.hypot(px - cx, py - cy);
        if (d >= minDist && d <= maxDist) {
          matches.push({ edge, progress: t, x: px, y: py });
          break;
        }
      }
    }

    if (matches.length === 0) return null;
    const picked = rng.pick(matches);
    const angle = Math.atan2(
      picked.edge.endY - picked.edge.startY,
      picked.edge.endX - picked.edge.startX
    );
    return { ...picked, angle };
  }

  /**
   * Finds the nearest lane edge ahead of (x, y) along a movement direction (vx, vy),
   * useful for deploying police roadblocks in front of a fleeing player.
   */
  public findRoadblockSiteAhead(
    x: number,
    y: number,
    vx: number,
    vy: number,
    aheadDist = 560
  ): { x: number; y: number; roadAngle: number; crossAngle: number } | null {
    const spd = Math.hypot(vx, vy);
    const dirX = spd > 20 ? vx / spd : 1;
    const dirY = spd > 20 ? vy / spd : 0;
    const targetX = x + dirX * aheadDist;
    const targetY = y + dirY * aheadDist;

    let bestEdge: TrafficLaneEdge | null = null;
    let bestPt = { x: targetX, y: targetY };
    let bestDist = 420;

    for (const edge of this.edges) {
      const ex = edge.endX - edge.startX;
      const ey = edge.endY - edge.startY;
      const lenSq = ex * ex + ey * ey || 1;
      const t = Math.max(0.25, Math.min(0.75, ((targetX - edge.startX) * ex + (targetY - edge.startY) * ey) / lenSq));
      const px = edge.startX + ex * t;
      const py = edge.startY + ey * t;
      const d = Math.hypot(px - targetX, py - targetY);
      const distToPlayer = Math.hypot(px - x, py - y);
      if (d < bestDist && distToPlayer > 320 && distToPlayer < 900) {
        bestDist = d;
        bestEdge = edge;
        bestPt = { x: px, y: py };
      }
    }

    if (!bestEdge) return null;
    // Shift back from lane centerline to avenue centerline so the roadblock spans both lanes
    let cx = bestPt.x;
    let cy = bestPt.y;
    if (bestEdge.dir === 0) cy += LANE_OFFSET;
    else if (bestEdge.dir === 2) cy -= LANE_OFFSET;
    else if (bestEdge.dir === 1) cx -= LANE_OFFSET;
    else if (bestEdge.dir === 3) cx += LANE_OFFSET;

    const roadAngle = bestEdge.orientation === 'h' ? 0 : Math.PI / 2;
    const crossAngle = roadAngle + Math.PI / 2;
    return { x: cx, y: cy, roadAngle, crossAngle };
  }
}
```

### `src/game/systems/vehiclePhysics.ts` (563 lines)

```ts
import { SeededRng } from '../rng';
import {
  CameraState,
  NpcEntity,
  PlayerState,
  SpikeStripEntity,
  VehicleEntity,
  WorldCollision,
  normalizeAngle,
} from '../simTypes';
import { VEHICLE_SPECS } from '../worldData';
import { TrafficGraph } from './trafficGraph';

export interface VehiclePhysicsHooks {
  isKeyHeld: (key: string) => boolean;
  getDriveInput?: () => { throttle: number; steer: number; handbrake: boolean };
  onCrashAudio: (intensity: number) => void;
  onHitstop: (duration: number) => void;
  onAddSkid: (x1: number, y1: number, x2: number, y2: number) => void;
  onSpawnParticle: (
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    life: number,
    kind?: 'dot' | 'smoke' | 'spark'
  ) => void;
  onSpawnBurst: (
    x: number,
    y: number,
    color: string,
    count: number,
    speed: number,
    kind?: 'dot' | 'smoke' | 'spark'
  ) => void;
  onDamageNpc: (npc: NpcEntity, damage: number, byPlayer: boolean) => void;
  onAddWantedHeat: (amount: number) => void;
  onTrafficHorn?: (x: number, y: number) => void;
  onCrashAlert?: (x: number, y: number) => void;
  onSpikeStripHit?: (vehicle: VehicleEntity) => void;
}

export class VehiclePhysicsSystem {
  constructor(
    private readonly rng: SeededRng,
    private readonly collision: WorldCollision,
    private readonly trafficGraph?: TrafficGraph
  ) {}

  public update(
    dt: number,
    player: PlayerState,
    cam: CameraState,
    wantedLevel: number,
    vehicles: VehicleEntity[],
    npcs: NpcEntity[],
    hooks: VehiclePhysicsHooks,
    worldTime = 0,
    spikeStrips: SpikeStripEntity[] = []
  ): void {
    for (const v of vehicles) {
      const spec = VEHICLE_SPECS[v.kind];
      v.hitFlash = Math.max(0, v.hitFlash - dt);
      if (v.hornCooldown !== undefined && v.hornCooldown > 0) {
        v.hornCooldown = Math.max(0, v.hornCooldown - dt);
      }
      if (v.isPolice) v.sirenPhase += dt * 11;
      if (v.airTimer > 0) v.airTimer = Math.max(0, v.airTimer - dt);

      if (v.driverIsPlayer) {
        this.stepPlayerVehicle(dt, v, spec, hooks);
      } else if (v.isPolice && wantedLevel > 0) {
        this.stepPoliceVehicle(dt, v, spec, player, wantedLevel);
      } else if (v.isTraffic) {
        this.stepTrafficVehicle(dt, v, player, cam, vehicles, npcs, hooks, worldTime);
      } else {
        v.vx *= Math.exp(-4.5 * dt);
        v.vy *= Math.exp(-4.5 * dt);
      }

      // Apply movement & check collisions via spatial hash grid
      const nx = v.x + v.vx * dt;
      const ny = v.y + v.vy * dt;
      const radius = spec.width * 0.55;

      const blockedX =
        spec.isBoat && this.collision.isBlockedForBoat
          ? this.collision.isBlockedForBoat(nx, v.y, radius)
          : this.collision.isBlockedForVehicle(nx, v.y, radius);
      const blockedY =
        spec.isBoat && this.collision.isBlockedForBoat
          ? this.collision.isBlockedForBoat(v.x, ny, radius)
          : this.collision.isBlockedForVehicle(v.x, ny, radius);

      if (!blockedX) {
        v.x = nx;
      } else {
        const impact = Math.abs(v.vx);
        if (v.driverIsPlayer && impact > 110) {
          this.handleCrash(v, impact, cam, hooks);
        }
        v.vx *= -0.25;
        if (v.isTraffic && v.laneEdgeId === undefined) v.aiLaneDir = (v.aiLaneDir + 2) % 4;
      }

      if (!blockedY) {
        v.y = ny;
      } else {
        const impact = Math.abs(v.vy);
        if (v.driverIsPlayer && impact > 110) {
          this.handleCrash(v, impact, cam, hooks);
        }
        v.vy *= -0.25;
        if (v.isTraffic && v.laneEdgeId === undefined) v.aiLaneDir = (v.aiLaneDir + 2) % 4;
      }

      // Check police spike strips (land vehicles only, while on ground)
      if (!spec.isBoat && spikeStrips.length > 0 && !v.isRoadblock && !v.tiresPopped && v.airTimer <= 0) {
        const speedNow = Math.hypot(v.vx, v.vy);
        if (speedNow > 30) {
          for (const strip of spikeStrips) {
            if (strip.triggered) continue;
            if (this.pointHitsSpikeStrip(v.x, v.y, strip, radius * 0.7)) {
              strip.triggered = true;
              v.tiresPopped = true;
              v.vx *= 0.62;
              v.vy *= 0.62;
              v.hitFlash = 0.2;
              hooks.onSpawnBurst(v.x, v.y, '#00e5ff', 14, 180, 'spark');
              hooks.onSpawnBurst(v.x, v.y, '#cbd5e1', 8, 90, 'smoke');
              if (v.driverIsPlayer) {
                cam.shake = Math.max(cam.shake, 10);
                hooks.onCrashAudio(1.1);
                hooks.onHitstop(0.04);
              }
              hooks.onSpikeStripHit?.(v);
              break;
            }
          }
        }
      }

      // Vehicle-to-NPC ramming at high speed
      const speed = Math.hypot(v.vx, v.vy);
      if (v.driverIsPlayer && speed > 135 && v.airTimer <= 0) {
        for (let i = npcs.length - 1; i >= 0; i--) {
          const npc = npcs[i];
          if (npc.role === 'ally') continue;
          if (Math.hypot(npc.x - v.x, npc.y - v.y) < radius + 14) {
            const wasCivOrCop = npc.role === 'civilian' || npc.role === 'police';
            hooks.onDamageNpc(npc, 75, true);
            cam.shake = Math.max(cam.shake, 4.5);
            hooks.onCrashAlert?.(v.x, v.y);
            if (wasCivOrCop) {
              hooks.onAddWantedHeat(22);
            }
          }
        }
      }
    }

    // Vehicle-to-vehicle soft separation
    for (let i = 0; i < vehicles.length; i++) {
      for (let j = i + 1; j < vehicles.length; j++) {
        const a = vehicles[i];
        const b = vehicles[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy);
        const minDist = 36;
        if (dist > 0.01 && dist < minDist) {
          const push = (minDist - dist) * 0.5;
          const ux = dx / dist;
          const uy = dy / dist;
          a.x -= ux * push;
          a.y -= uy * push;
          b.x += ux * push;
          b.y += uy * push;

          const relSpeed = Math.hypot(a.vx - b.vx, a.vy - b.vy);
          if ((a.driverIsPlayer || b.driverIsPlayer) && relSpeed > 130) {
            this.handleCrash(a.driverIsPlayer ? a : b, relSpeed * 0.7, cam, hooks);
            if (a.isPolice || b.isPolice) {
              hooks.onAddWantedHeat(24);
            }
          }
          a.vx *= 0.65;
          a.vy *= 0.65;
          b.vx *= 0.65;
          b.vy *= 0.65;
        }
      }
    }
  }

  private stepPlayerVehicle(
    dt: number,
    v: VehicleEntity,
    spec: (typeof VEHICLE_SPECS)[VehicleEntity['kind']],
    hooks: VehiclePhysicsHooks
  ): void {
    const drive = hooks.getDriveInput
      ? hooks.getDriveInput()
      : {
          throttle:
            (hooks.isKeyHeld('w') || hooks.isKeyHeld('arrowup') ? 1 : 0) -
            (hooks.isKeyHeld('s') || hooks.isKeyHeld('arrowdown') ? 1 : 0),
          steer:
            (hooks.isKeyHeld('d') || hooks.isKeyHeld('arrowright') ? 1 : 0) -
            (hooks.isKeyHeld('a') || hooks.isKeyHeld('arrowleft') ? 1 : 0),
          handbrake: hooks.isKeyHeld(' '),
        };
    const throttle = drive.throttle;
    const steer = drive.steer;
    const handbrake = drive.handbrake;

    const fx = Math.cos(v.angle);
    const fy = Math.sin(v.angle);
    const rx = -fy;
    const ry = fx;

    let forwardVel = v.vx * fx + v.vy * fy;
    let lateralVel = v.vx * rx + v.vy * ry;

    const turboSpeedMul = v.turboTuned ? 1.15 : 1.0;
    const turboAccelMul = v.turboTuned ? 1.18 : 1.0;
    const poppedMul = v.tiresPopped ? 0.62 : 1.0;
    const maxSpd = spec.maxSpeed * turboSpeedMul * poppedMul;
    const accel = spec.accel * turboAccelMul * (v.tiresPopped ? 0.72 : 1.0);

    const coastDrag = spec.isBoat ? 1.15 : 2.1;
    if (throttle > 0.05) {
      forwardVel += accel * throttle * dt;
    } else if (throttle < -0.05) {
      forwardVel += accel * 0.72 * throttle * dt;
    } else {
      forwardVel *= Math.exp(-coastDrag * dt);
    }

    if (handbrake) {
      forwardVel *= Math.exp(-(spec.isBoat ? 2.4 : 3.4) * dt);
    }

    forwardVel = Math.max(-maxSpd * 0.42, Math.min(maxSpd, forwardVel));

    const speedFactor = spec.isBoat
      ? Math.max(0.28, Math.min(1, Math.abs(forwardVel) / 85))
      : Math.min(1, Math.abs(forwardVel) / 115);
    const reverseSign = forwardVel >= -10 ? 1 : -1;
    const turnBoost = handbrake ? 1.32 : v.tiresPopped ? 0.85 : 1.0;
    v.angle += steer * spec.turnRate * turnBoost * speedFactor * reverseSign * dt;

    // Lateral friction (boats glide smoothly on water; cars use arcade drift physics)
    const grip = spec.isBoat
      ? handbrake
        ? spec.driftGrip
        : spec.grip
      : v.tiresPopped
        ? 1.7
        : handbrake
          ? spec.driftGrip
          : spec.grip;
    lateralVel *= Math.exp(-grip * dt);
    if (!spec.isBoat && v.tiresPopped && Math.abs(forwardVel) > 75) {
      lateralVel += Math.sin(v.sirenPhase * 2 + v.x * 0.05) * 38 * dt;
    }

    const nfx = Math.cos(v.angle);
    const nfy = Math.sin(v.angle);
    const nrx = -nfy;
    const nry = nfx;
    v.vx = nfx * forwardVel + nrx * lateralVel;
    v.vy = nfy * forwardVel + nry * lateralVel;

    // Speedboat twin outboard wake foam & spray
    if (spec.isBoat) {
      const spd = Math.hypot(v.vx, v.vy);
      if (spd > 45 && this.rng.chance(0.75)) {
        const sternX = v.x - nfx * (spec.length * 0.46);
        const sternY = v.y - nfy * (spec.length * 0.46);
        for (const side of [-1, 1]) {
          hooks.onSpawnParticle(
            sternX + nrx * side * 8,
            sternY + nry * side * 8,
            -nfx * 42 + nrx * side * 36 + this.rng.range(-12, 12),
            -nfy * 42 + nry * side * 36 + this.rng.range(-12, 12),
            this.rng.range(4, 8),
            side === 1 ? '#e6f1f5' : '#00e5ff',
            this.rng.range(0.32, 0.56),
            'smoke'
          );
        }
      }
      return;
    }

    // Rim sparks when driving on popped tires
    if (v.tiresPopped && Math.abs(forwardVel) > 70 && v.airTimer <= 0 && this.rng.chance(0.55)) {
      const rearX = v.x - nfx * (spec.length * 0.34);
      const rearY = v.y - nfy * (spec.length * 0.34);
      hooks.onSpawnParticle(
        rearX + this.rng.range(-8, 8),
        rearY + this.rng.range(-8, 8),
        -v.vx * 0.25 + this.rng.range(-45, 45),
        -v.vy * 0.25 + this.rng.range(-45, 45),
        2.5,
        '#ff9e3d',
        0.24,
        'spark'
      );
    }

    // Skid marks & wet monsoon spray when drifting or speeding
    if ((Math.abs(lateralVel) > 65 || (handbrake && Math.abs(forwardVel) > 120)) && v.airTimer <= 0) {
      const rearX = v.x - nfx * (spec.length * 0.36);
      const rearY = v.y - nfy * (spec.length * 0.36);
      hooks.onAddSkid(
        rearX - nrx * 9,
        rearY - nry * 9,
        rearX - nrx * 9 - v.vx * dt,
        rearY - nry * 9 - v.vy * dt
      );
      hooks.onAddSkid(
        rearX + nrx * 9,
        rearY + nry * 9,
        rearX + nrx * 9 - v.vx * dt,
        rearY + nry * 9 - v.vy * dt
      );
      if (this.rng.chance(0.55)) {
        hooks.onSpawnParticle(
          rearX + this.rng.range(-6, 6),
          rearY + this.rng.range(-6, 6),
          -v.vx * 0.16 + this.rng.range(-26, 26),
          -v.vy * 0.16 + this.rng.range(-26, 26),
          this.rng.range(6, 11),
          'rgba(205, 228, 240, 0.55)',
          this.rng.range(0.38, 0.62),
          'smoke'
        );
      }
      if (this.rng.chance(0.4)) {
        hooks.onSpawnParticle(
          rearX,
          rearY,
          -v.vx * 0.25 + this.rng.range(-24, 24),
          -v.vy * 0.25 + this.rng.range(-24, 24),
          3,
          '#00e5ff',
          0.28,
          'dot'
        );
      }
    } else if (Math.abs(forwardVel) > 150 && this.rng.chance(0.25) && v.airTimer <= 0) {
      const rearX = v.x - nfx * (spec.length * 0.3);
      const rearY = v.y - nfy * (spec.length * 0.3);
      hooks.onSpawnParticle(
        rearX,
        rearY,
        this.rng.range(-30, 30),
        this.rng.range(-30, 30),
        2.5,
        '#00e5ff',
        0.22,
        'dot'
      );
    }
  }

  private stepPoliceVehicle(
    dt: number,
    v: VehicleEntity,
    spec: (typeof VEHICLE_SPECS)[VehicleEntity['kind']],
    player: PlayerState,
    wantedLevel: number
  ): void {
    const dx = player.x - v.x;
    const dy = player.y - v.y;
    const dist = Math.hypot(dx, dy);

    // Roadblock cruisers hold their barricade until the player breaches within 190px
    if (v.isRoadblock) {
      if (dist < 190 || v.hp < v.maxHp - 10) {
        v.isRoadblock = false;
      } else {
        v.vx *= Math.exp(-5 * dt);
        v.vy *= Math.exp(-5 * dt);
        return;
      }
    }

    if (dist > 60 && dist < 1150) {
      const desiredAngle = Math.atan2(dy, dx);
      const diff = normalizeAngle(desiredAngle - v.angle);
      v.angle += Math.max(-2.9 * dt, Math.min(2.9 * dt, diff));
      const poppedMul = v.tiresPopped ? 0.62 : 1.0;
      const chaseSpeed = Math.min(spec.maxSpeed * 0.8, 195 + wantedLevel * 28) * poppedMul;
      v.vx = Math.cos(v.angle) * chaseSpeed;
      v.vy = Math.sin(v.angle) * chaseSpeed;
    } else {
      v.vx *= Math.exp(-4 * dt);
      v.vy *= Math.exp(-4 * dt);
    }
  }

  private stepTrafficVehicle(
    dt: number,
    v: VehicleEntity,
    player: PlayerState,
    cam: CameraState,
    vehicles: readonly VehicleEntity[],
    npcs: readonly NpcEntity[],
    hooks: VehiclePhysicsHooks,
    worldTime: number
  ): void {
    const cruiseSpeed = v.kind === 'scooter' ? 140 : v.kind === 'sports_coupe' ? 158 : 128;
    const edge = this.trafficGraph?.getEdge(v.laneEdgeId);

    let desiredX = v.x + Math.cos(v.angle) * 100;
    let desiredY = v.y + Math.sin(v.angle) * 100;
    let mustYieldForSignal = false;

    if (edge && this.trafficGraph) {
      // Advance along lane edge & check intersection traffic signal
      const ex = edge.endX - edge.startX;
      const ey = edge.endY - edge.startY;
      const lenSq = ex * ex + ey * ey || 1;
      const projT = ((v.x - edge.startX) * ex + (v.y - edge.startY) * ey) / lenSq;
      const clampedT = Math.max(0, Math.min(1, projT));
      v.laneProgress = clampedT;

      const distToEnd = (1 - clampedT) * edge.length;
      if (distToEnd < 92 && distToEnd > 18 && !this.trafficGraph.isGreenFor(edge, worldTime)) {
        mustYieldForSignal = true;
      }

      if (distToEnd <= 26) {
        const nextEdge = this.trafficGraph.chooseNextEdge(edge, this.rng);
        if (nextEdge) {
          v.laneEdgeId = nextEdge.id;
          v.laneProgress = 0.05;
          v.aiLaneDir = nextEdge.dir;
        }
      }

      const lookT = Math.min(1, clampedT + 70 / Math.max(70, edge.length));
      desiredX = edge.startX + ex * lookT;
      desiredY = edge.startY + ey * lookT;
    } else {
      const dirAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
      const a = dirAngles[v.aiLaneDir % 4];
      desiredX = v.x + Math.cos(a) * 100;
      desiredY = v.y + Math.sin(a) * 100;
    }

    const desiredAngle = Math.atan2(desiredY - v.y, desiredX - v.x);
    const angleDiff = normalizeAngle(desiredAngle - v.angle);
    v.angle += Math.max(-4.2 * dt, Math.min(4.2 * dt, angleDiff));

    // Lookahead obstacle avoidance: check cars, player, and pedestrians in front cone
    const fx = Math.cos(v.angle);
    const fy = Math.sin(v.angle);
    let obstacleAhead = false;
    let blockedByPlayerOrCar = false;

    for (const other of vehicles) {
      if (other.id === v.id) continue;
      const ox = other.x - v.x;
      const oy = other.y - v.y;
      const forward = ox * fx + oy * fy;
      if (forward > 12 && forward < 118) {
        const lateral = Math.abs(-ox * fy + oy * fx);
        if (lateral < 30) {
          obstacleAhead = true;
          blockedByPlayerOrCar = true;
          break;
        }
      }
    }

    if (!obstacleAhead && player.vehicleId === null) {
      const px = player.x - v.x;
      const py = player.y - v.y;
      const forward = px * fx + py * fy;
      if (forward > 10 && forward < 105 && Math.abs(-px * fy + py * fx) < 26) {
        obstacleAhead = true;
        blockedByPlayerOrCar = true;
      }
    }

    if (!obstacleAhead) {
      for (const npc of npcs) {
        const nx = npc.x - v.x;
        const ny = npc.y - v.y;
        const forward = nx * fx + ny * fy;
        if (forward > 10 && forward < 88 && Math.abs(-nx * fy + ny * fx) < 22) {
          obstacleAhead = true;
          break;
        }
      }
    }

    if (mustYieldForSignal || obstacleAhead) {
      v.vx *= Math.exp(-7.5 * dt);
      v.vy *= Math.exp(-7.5 * dt);

      // Honk politely if stuck behind player or stopped vehicle near the camera
      if (
        blockedByPlayerOrCar &&
        !mustYieldForSignal &&
        (v.hornCooldown ?? 0) <= 0 &&
        Math.hypot(v.x - cam.x, v.y - cam.y) < 560
      ) {
        v.hornCooldown = this.rng.range(4.5, 8.0);
        hooks.onTrafficHorn?.(v.x, v.y);
      }
    } else {
      const targetVx = fx * cruiseSpeed;
      const targetVy = fy * cruiseSpeed;
      v.vx += (targetVx - v.vx) * Math.min(1, dt * 4.5);
      v.vy += (targetVy - v.vy) * Math.min(1, dt * 4.5);
    }
  }

  private pointHitsSpikeStrip(
    px: number,
    py: number,
    strip: SpikeStripEntity,
    pad: number
  ): boolean {
    const dx = px - strip.x;
    const dy = py - strip.y;
    const cos = Math.cos(-strip.angle);
    const sin = Math.sin(-strip.angle);
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;
    return (
      Math.abs(localX) <= strip.length * 0.5 + pad &&
      Math.abs(localY) <= strip.width * 0.5 + pad
    );
  }

  private handleCrash(
    v: VehicleEntity,
    impactSpeed: number,
    cam: CameraState,
    hooks: VehiclePhysicsHooks
  ): void {
    const intensity = Math.min(1.5, impactSpeed / 260);
    hooks.onCrashAudio(intensity);
    hooks.onCrashAlert?.(v.x, v.y);
    cam.shake = Math.max(cam.shake, 5 + intensity * 7);
    if (impactSpeed > 250) {
      hooks.onHitstop(0.035);
    }
    hooks.onSpawnBurst(v.x, v.y, '#ff9e3d', 10, 165, 'spark');
    hooks.onSpawnBurst(v.x, v.y, '#8fa6b5', 5, 75, 'smoke');
    v.hp = Math.max(10, v.hp - intensity * 9);
    v.hitFlash = 0.12;
  }
}
```

### `src/game/systems/wantedSystem.ts` (177 lines)

```ts
import { SeededRng } from '../rng';
import { NpcEntity, PlayerState, SpikeStripEntity, VehicleEntity } from '../simTypes';

export interface WantedUpdateHooks {
  lockedHeat: boolean;
  onSirenChirp: () => void;
  onHeatCleared: () => void;
  onPlayerBusted: () => void;
  onSpawnPoliceCruiser: (x: number, y: number, angle: number) => void;
  onSpawnPoliceOfficer: (x: number, y: number) => void;
  onDeployRoadblock?: (playerX: number, playerY: number, playerVx: number, playerVy: number) => void;
}

export class WantedSystem {
  public level = 0; // 0..5
  public heat = 0; // 0..100
  public cooldown = 0;
  private policeSpawnTimer = 0;
  private roadblockTimer = 0;
  private sirenTimer = 0;

  constructor(private readonly rng: SeededRng) {}

  public reset(): void {
    this.level = 0;
    this.heat = 0;
    this.cooldown = 0;
    this.policeSpawnTimer = 0;
    this.roadblockTimer = 0;
    this.sirenTimer = 0;
  }

  public getCooldownPct(): number {
    return this.level > 0 ? Math.min(1, Math.max(0, this.cooldown / 18)) : 0;
  }

  public setLevel(stars: number, onEscalate?: () => void): void {
    const clamped = Math.max(0, Math.min(5, Math.round(stars)));
    if (clamped > this.level) {
      onEscalate?.();
      this.cooldown = 14 + clamped * 3;
      if (clamped >= 3 && this.roadblockTimer > 2) {
        this.roadblockTimer = 2;
      }
    }
    this.level = clamped;
    this.heat = clamped * 20;
    if (clamped === 0) {
      this.cooldown = 0;
      this.roadblockTimer = 0;
    }
  }

  public addHeat(amount: number, onEscalate?: () => void): void {
    if (amount <= 0) return;
    this.heat = Math.min(100, this.heat + amount);
    const newLevel = Math.min(5, Math.ceil(this.heat / 20));
    if (newLevel > this.level) {
      this.level = newLevel;
      onEscalate?.();
      if (newLevel >= 3 && this.roadblockTimer > 2.5) {
        this.roadblockTimer = 2.5;
      }
    }
    this.cooldown = Math.max(this.cooldown, 12 + this.level * 3);
  }

  public update(
    dt: number,
    player: PlayerState,
    vehicles: readonly VehicleEntity[],
    npcs: NpcEntity[],
    hooks: WantedUpdateHooks,
    spikeStrips?: SpikeStripEntity[]
  ): void {
    if (this.level <= 0) {
      for (let i = npcs.length - 1; i >= 0; i--) {
        if (npcs[i].role === 'police' && !npcs[i].isMissionTarget) {
          npcs.splice(i, 1);
        }
      }
      if (spikeStrips && spikeStrips.length > 0) {
        spikeStrips.length = 0;
      }
      return;
    }

    // Clean up distant or already-triggered spike strips
    if (spikeStrips) {
      for (let i = spikeStrips.length - 1; i >= 0; i--) {
        const s = spikeStrips[i];
        if (Math.hypot(s.x - player.x, s.y - player.y) > 1350) {
          spikeStrips.splice(i, 1);
        }
      }
    }

    this.sirenTimer -= dt;
    if (this.sirenTimer <= 0) {
      this.sirenTimer = 2.6;
      hooks.onSirenChirp();
    }

    const copClose =
      vehicles.some(
        (v) => v.isPolice && !v.driverIsPlayer && Math.hypot(v.x - player.x, v.y - player.y) < 340
      ) ||
      npcs.some(
        (n) => n.role === 'police' && Math.hypot(n.x - player.x, n.y - player.y) < 320
      );

    // Check BUSTED condition (low HP, slow/stopped right next to a police officer)
    const playerSpeed = Math.hypot(player.vx, player.vy);
    const closestCopOfficer = npcs.find(
      (n) => n.role === 'police' && Math.hypot(n.x - player.x, n.y - player.y) < 34
    );
    if (closestCopOfficer && playerSpeed < 22 && player.hp < 25) {
      hooks.onPlayerBusted();
      return;
    }

    if (!copClose && !hooks.lockedHeat) {
      this.cooldown -= dt;
      if (this.cooldown <= 0) {
        this.level = Math.max(0, this.level - 1);
        this.heat = this.level * 20;
        this.cooldown = this.level > 0 ? 9 : 0;
        if (this.level === 0) {
          hooks.onHeatCleared();
        }
      }
    } else {
      this.cooldown = Math.min(18, this.cooldown + dt * 0.45);
    }

    this.policeSpawnTimer -= dt;
    if (this.policeSpawnTimer <= 0) {
      this.policeSpawnTimer = Math.max(3.2, 7.5 - this.level * 0.9);

      const activePoliceCars = vehicles.filter(
        (v) =>
          v.isPolice &&
          !v.driverIsPlayer &&
          !v.isRoadblock &&
          Math.hypot(v.x - player.x, v.y - player.y) < 950
      ).length;
      if (activePoliceCars < Math.min(4, this.level)) {
        const angle = this.rng.range(0, Math.PI * 2);
        hooks.onSpawnPoliceCruiser(
          player.x + Math.cos(angle) * 580,
          player.y + Math.sin(angle) * 480,
          angle + Math.PI
        );
      }

      const activeCops = npcs.filter((n) => n.role === 'police').length;
      if (activeCops < Math.min(6, this.level + 1)) {
        const angle = this.rng.range(0, Math.PI * 2);
        hooks.onSpawnPoliceOfficer(
          player.x + Math.cos(angle) * 430,
          player.y + Math.sin(angle) * 380
        );
      }
    }

    // Deploy tactical police roadblocks & spike strips ahead of the player at Wanted Level 3+
    if (this.level >= 3 && hooks.onDeployRoadblock) {
      this.roadblockTimer -= dt;
      const activeStrips = spikeStrips ? spikeStrips.filter((s) => !s.triggered).length : 0;
      if (this.roadblockTimer <= 0 && activeStrips < 2) {
        this.roadblockTimer = Math.max(8, 16 - this.level * 1.6);
        hooks.onDeployRoadblock(player.x, player.y, player.vx, player.vy);
      }
    }
  }
}
```

### `src/game/types.ts` (416 lines)

```ts
export type GameScreen =
  | 'TITLE'
  | 'PLAYING'
  | 'CUTSCENE'
  | 'PAUSED'
  | 'MISSION_PASSED'
  | 'MISSION_FAILED'
  | 'WASTED'
  | 'BUSTED'
  | 'FINALE';

export type DistrictId = 'harbour_row' | 'old_town' | 'film_street' | 'marina_hills';

export type CharacterId =
  | 'kai'
  | 'meena'
  | 'rathnavel'
  | 'dev'
  | 'rosie'
  | 'gears'
  | 'zafar'
  | 'naidu'
  | 'guard'
  | 'shopkeeper';

export type Expression = 'neutral' | 'tense' | 'warm';
export type LocaleId = 'en' | 'ta' | 'hi';
export type TextSpeed = 'slow' | 'normal' | 'fast' | 'instant';
export type MusicIntensity = 'calm' | 'tension' | 'chase';

export interface CutsceneActorMove {
  actorId: string;
  name?: string;
  role?: 'ally' | 'enemy' | 'police' | 'boss' | 'civilian';
  shirtColor?: string;
  fromOffset?: { x: number; y: number };
  toOffset: { x: number; y: number };
  speed?: number;
}

export interface DialogueLine {
  speaker: CharacterId;
  speakerName: string;
  expression: Expression;
  text: string;
  stageDirection?: string;
  /** Optional landmark ID for live cutscene camera pan */
  cameraTarget?: string;
  /** Optional offset from camera target */
  cameraOffset?: { x: number; y: number };
  /** Optional screen shake impulse when line begins */
  screenShake?: number;
  /** Optional visual transition when entering this line */
  transition?: 'cut' | 'fade' | 'flash';
  /** Optional scripted NPC movements in live world during this beat */
  actorMoves?: CutsceneActorMove[];
}

export type WeaponId =
  | 'fists'
  | 'pipe'
  | 'pistol'
  | 'smg'
  | 'shotgun'
  | 'molotov'
  | 'grenade';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  damage: number;
  range: number;
  cooldown: number; // seconds
  spread: number; // radians
  isMelee: boolean;
  isThrown?: boolean;
  pellets?: number;
  ammoPerClip: number;
  color: string;
}

export type VehicleKind =
  | 'rusty_sedan'
  | 'auto_rickshaw'
  | 'taxi'
  | 'sports_coupe'
  | 'police_cruiser'
  | 'armoured_van'
  | 'scooter'
  | 'gold_truck'
  | 'speedboat';

export interface VehicleSpec {
  kind: VehicleKind;
  name: string;
  width: number;
  length: number;
  maxSpeed: number;
  accel: number;
  turnRate: number;
  grip: number;
  driftGrip: number;
  maxHp: number;
  primaryColor: string;
  accentColor: string;
  hasSiren?: boolean;
  isBoat?: boolean;
}

export type EnemyArchetype =
  | 'grunt'
  | 'bruiser'
  | 'sniper'
  | 'enforcer'
  | 'boss_captain'
  | 'boss_rathnavel';

export type ObjectiveType =
  | 'GO_TO'
  | 'ENTER_VEHICLE'
  | 'KILL_TARGET'
  | 'DELIVER'
  | 'ESCAPE_WANTED'
  | 'SURVIVE_TIME'
  | 'INTERACT'
  | 'RACE_CHECKPOINTS'
  | 'STEALTH'
  | 'DEFEND_WAVES'
  | 'ESCORT'
  | 'FOLLOW'
  | 'TIMED_MULTI_DELIVERY';

export interface GoldMedalCriteria {
  description: string;
  maxTimeSec?: number;
  minHpPct?: number;
  noSpotted?: boolean;
  maxWanted?: number;
}

export interface ObjectiveData {
  type: ObjectiveType;
  text: string;
  targetMarker: string;
  /** Optional secondary checkpoints for races or multi-stop deliveries */
  waypoints?: string[];
  /** Number of enemies to spawn, seconds to survive, or wanted stars to trigger */
  value?: number;
  /** Number of waves for DEFEND_WAVES */
  waves?: number;
  /** Marks this objective as a mission checkpoint */
  checkpoint?: boolean;
  /** If true, getting spotted during STEALTH immediately fails the mission */
  failOnSpotted?: boolean;
  /** VIP / follow target display name */
  vipName?: string;
  /** Max allowed distance before losing the FOLLOW target */
  followMaxDist?: number;
  /** Optional wanted level set when objective starts */
  triggerWanted?: number;
  /** Spawn vehicle kind if mission provides one */
  spawnVehicle?: VehicleKind;
  /** Optional enemy archetype label */
  enemyGroup?:
    | 'loan_sharks'
    | 'zafar_gang'
    | 'rathnavel_guards'
    | 'police'
    | 'boss_captain'
    | 'boss_rathnavel';
  /** Optional ally assistance (e.g., Zafar's men in Port Siege) */
  withAllies?: boolean;
  /** Optional time limit in seconds */
  timeLimit?: number;
}

export interface MissionData {
  id: string;
  number: number; // 1..25 for main, 101+ for side
  act: 1 | 2 | 3 | 4 | 5 | 0; // 0 = side activity
  title: string;
  subtitle: string;
  district: DistrictId;
  startMarker: string;
  isSide?: boolean;
  timeOfDay?: 'night' | 'dawn' | 'monsoon_storm' | 'sunrise';
  introCutscene: DialogueLine[];
  outroCutscene?: DialogueLine[];
  objectives: ObjectiveData[];
  rewardCash: number;
  unlocksWeapon?: WeaponId;
  goldCriteria?: GoldMedalCriteria;
  nextMissionId?: string;
}

export interface BuildingRect {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  district: DistrictId;
  roofColor: string;
  wallColor: string;
  heightOffset: number;
  label?: string;
  neonSign?: {
    text: string;
    subText?: string; // second script decorative detail
    color: string;
    side: 'top' | 'bottom' | 'left' | 'right';
  };
  hasPosters?: boolean;
  isTeaStall?: boolean;
  isLandmark?: boolean;
}

export interface LandmarkMarker {
  id: string;
  name: string;
  district: DistrictId;
  x: number;
  y: number;
  icon?: 'garage' | 'radio' | 'cinema' | 'club' | 'dock' | 'lighthouse' | 'villa' | 'bazaar' | 'prison' | 'police';
}

export type ShopKind = 'safehouse' | 'weapon' | 'garage' | 'clothing';

export interface ShopEntrance {
  id: string;
  kind: ShopKind;
  name: string;
  subtitle: string;
  district: DistrictId;
  x: number;
  y: number;
  color: string;
  accent: string;
  radius: number;
}

export type KaiOutfitId = 'kai' | 'kai_pink' | 'kai_amber' | 'kai_stealth';

export interface StuntRamp {
  id: string;
  name: string;
  x: number;
  y: number;
  angle: number;
  length: number;
  width: number;
}

export interface FilmReelSpot {
  id: string;
  x: number;
  y: number;
  district: DistrictId;
}

export interface StreetLamp {
  x: number;
  y: number;
  color: string;
}

export interface LaundryLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface RadioStation {
  id: string;
  name: string;
  freq: string;
  host: string;
  genre: string;
  accent: string;
}

export type ControlAction =
  | 'moveUp'
  | 'moveDown'
  | 'moveLeft'
  | 'moveRight'
  | 'interact'
  | 'fire'
  | 'sprint'
  | 'dodge'
  | 'handbrake'
  | 'weaponNext'
  | 'radioNext'
  | 'horn'
  | 'pause'
  | 'map';

export type KeyBindings = Record<ControlAction, string>;

export type ColorblindMode = 'none' | 'deuteranopia' | 'protanopia' | 'tritanopia';
export type TouchControlsMode = 'auto' | 'on' | 'off';
export type SaveSlotId = 'slot_1' | 'slot_2' | 'slot_3' | 'autosave';

export interface SaveSlotMetadata {
  slotId: SaveSlotId;
  version: number;
  savedAt: string | null;
  label: string;
  isEmpty: boolean;
  isAutosave: boolean;
  cash: number;
  completedMissions: number;
  currentMissionIndex: number;
  completionPct: number;
}

export interface GameSettings {
  crtScanlines: boolean;
  rainIntensity: 'light' | 'monsoon' | 'storm';
  muted: boolean;
  radioEnabled: boolean;
  sandboxUnlockAll: boolean;
  rendererPreference?: 'webgl' | 'canvas2d';
  locale?: LocaleId;
  subtitlesEnabled?: boolean;
  subtitleSize?: 'normal' | 'large';
  textSpeed?: TextSpeed;
  masterVolume?: number; // 0..1
  musicVolume?: number; // 0..1
  sfxVolume?: number; // 0..1
  radioVolume?: number; // 0..1
  screenShake?: boolean;
  colorblindMode?: ColorblindMode;
  reducedFlashing?: boolean;
  touchControls?: TouchControlsMode;
  keyBindings?: KeyBindings;
}

export interface SaveState {
  version?: number;
  cash: number;
  completedMissionIds: string[];
  completedSideIds?: string[];
  goldMedalMissionIds?: string[];
  currentMissionIndex: number; // 0..24
  unlockedWeapons: WeaponId[];
  collectedReels: string[];
  completedJumps: string[];
  respect: number;
  storedVehicles?: VehicleKind[];
  ownedOutfits?: KaiOutfitId[];
  equippedOutfit?: KaiOutfitId;
  epilogueChoice?: 'drive_out' | 'stay_rebuild';
}

export interface HudSnapshot {
  health: number;
  maxHealth: number;
  armour: number;
  maxArmour: number;
  cash: number;
  wantedLevel: number; // 0..5
  wantedCooldownPct: number; // 0..1
  weapon: WeaponId;
  unlockedWeapons: WeaponId[];
  district: DistrictId;
  districtLabel: string;
  inVehicle: boolean;
  vehicleName: string;
  vehicleSpeedKmh: number;
  vehicleHpPct: number;
  nearbyPrompt: string | null;
  activeMissionTitle: string | null;
  activeMissionAct: number;
  objectiveText: string | null;
  objectiveProgress: string | null;
  timerSeconds: number | null;
  radioStation: RadioStation;
  radioPopupTimer: number;
  playerX: number;
  playerY: number;
  playerAngle: number;
  waypointX: number | null;
  waypointY: number | null;
  customWaypoint: { x: number; y: number } | null;
  minimapBlips: Array<{
    x: number;
    y: number;
    kind: 'enemy' | 'police' | 'ally' | 'target' | 'vehicle' | 'reel';
  }>;
  reelsCount: number;
  totalReels: number;
  jumpsCount: number;
  totalJumps: number;
  toastText: string | null;
  bossHpPct: number | null;
  bossName: string | null;
  bossPhase?: number | null;
  stealthAlertPct?: number | null;
  vipHpPct?: number | null;
  vipName?: string | null;
  dodgeCooldownPct?: number;
  goldHint?: string | null;
  completionPct?: number;
  clockLabel?: string;
  weatherLabel?: string;
  rendererKind?: 'webgl' | 'canvas2d';
  subtitleText?: string | null;
  subtitleSpeaker?: string | null;
  musicIntensity?: MusicIntensity;
  gamepadConnected?: boolean;
  autosavePulse?: number;
  activeSlotId?: SaveSlotId;
}
```

### `src/game/worldData.ts` (313 lines)

```ts
import rawMarinaMap from './data/marinaMap.json';
import { loadMarinaMap, RoadSegment, VehicleSpawnPoint } from './mapLoader';
import {
  BuildingRect,
  DistrictId,
  FilmReelSpot,
  LandmarkMarker,
  LaundryLine,
  RadioStation,
  ShopEntrance,
  StreetLamp,
  StuntRamp,
  VehicleKind,
  VehicleSpec,
  WeaponDef,
  WeaponId,
} from './types';

export type { RoadSegment, VehicleSpawnPoint };

// Validate and index the external JSON map at module load
export const MARINA_MAP = loadMarinaMap(rawMarinaMap, 256);

export const WORLD_WIDTH = MARINA_MAP.width;
export const WORLD_HEIGHT = MARINA_MAP.height;
export const SEA_START_Y = MARINA_MAP.seaStartY;
export const BAY_EAST_X = MARINA_MAP.bayEastX;
export const DISTRICT_SPLIT_X = MARINA_MAP.districtSplitX;
export const DISTRICT_SPLIT_Y = MARINA_MAP.districtSplitY;

export const ROADS: RoadSegment[] = MARINA_MAP.roads;
export const BUILDINGS: BuildingRect[] = MARINA_MAP.buildings;
export const BUILDING_GRID = MARINA_MAP.buildingGrid;
export const LANDMARKS: Record<string, LandmarkMarker> = MARINA_MAP.landmarksById;
export const SHOPS: ShopEntrance[] = MARINA_MAP.shops;
export const LIGHTHOUSE_PIER = ROADS.find((r) => r.name === 'Lighthouse Pier') ?? null;
export const STUNT_RAMPS: StuntRamp[] = MARINA_MAP.stuntRamps;
export const FILM_REELS: FilmReelSpot[] = MARINA_MAP.filmReels;
export const LAUNDRY_LINES: LaundryLine[] = MARINA_MAP.laundryLines;
export const STREET_LAMPS: StreetLamp[] = MARINA_MAP.streetLamps;
export const PALM_TREES = MARINA_MAP.palmTrees;
export const INITIAL_PARKED_VEHICLES: VehicleSpawnPoint[] = MARINA_MAP.vehicleSpawns;

export const DISTRICT_LABELS: Record<DistrictId, string> = {
  harbour_row: 'Harbour Row',
  old_town: 'Old Town',
  film_street: 'Film Street',
  marina_hills: 'Marina Hills',
};

export const DISTRICT_SUBTITLES: Record<DistrictId, string> = {
  harbour_row: 'Docks, Warehouses & The Lighthouse',
  old_town: 'Narrow Lanes, Bazaars & Zafar’s Territory',
  film_street: 'Cinemas, Nightclubs & Radio Marina 98.4',
  marina_hills: 'Sea-Front Boulevards & Commissioner’s Villa',
};

export function getDistrictAt(x: number, y: number): DistrictId {
  if (x < DISTRICT_SPLIT_X && y >= DISTRICT_SPLIT_Y) return 'harbour_row';
  if (x < DISTRICT_SPLIT_X && y < DISTRICT_SPLIT_Y) return 'old_town';
  if (x >= DISTRICT_SPLIT_X && y < DISTRICT_SPLIT_Y) return 'film_street';
  return 'marina_hills';
}

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  fists: {
    id: 'fists',
    name: 'Fists',
    damage: 18,
    range: 42,
    cooldown: 0.34,
    spread: 0,
    isMelee: true,
    ammoPerClip: 0,
    color: '#ffd166',
  },
  pipe: {
    id: 'pipe',
    name: 'Iron Pipe',
    damage: 34,
    range: 56,
    cooldown: 0.44,
    spread: 0,
    isMelee: true,
    ammoPerClip: 0,
    color: '#ff9e3d',
  },
  pistol: {
    id: 'pistol',
    name: '9mm Service Pistol',
    damage: 32,
    range: 420,
    cooldown: 0.28,
    spread: 0.05,
    isMelee: false,
    ammoPerClip: 12,
    color: '#00e5ff',
  },
  smg: {
    id: 'smg',
    name: 'Port SMG',
    damage: 21,
    range: 380,
    cooldown: 0.11,
    spread: 0.12,
    isMelee: false,
    ammoPerClip: 30,
    color: '#ff2e88',
  },
  shotgun: {
    id: 'shotgun',
    name: 'Harbour Pump Shotgun',
    damage: 16,
    range: 270,
    cooldown: 0.68,
    spread: 0.34,
    pellets: 6,
    isMelee: false,
    ammoPerClip: 6,
    color: '#ff9e3d',
  },
  molotov: {
    id: 'molotov',
    name: 'Monsoon Molotov',
    damage: 28,
    range: 320,
    cooldown: 0.95,
    spread: 0.04,
    isMelee: false,
    isThrown: true,
    ammoPerClip: 4,
    color: '#ff6b35',
  },
  grenade: {
    id: 'grenade',
    name: 'Port Frag Grenade',
    damage: 95,
    range: 340,
    cooldown: 1.15,
    spread: 0.04,
    isMelee: false,
    isThrown: true,
    ammoPerClip: 4,
    color: '#10b981',
  },
};

export const VEHICLE_SPECS: Record<VehicleKind, VehicleSpec> = {
  rusty_sedan: {
    kind: 'rusty_sedan',
    name: "Gears' Rusty Sedan",
    width: 30,
    length: 58,
    maxSpeed: 360,
    accel: 340,
    turnRate: 3.1,
    grip: 6.2,
    driftGrip: 2.1,
    maxHp: 130,
    primaryColor: '#4c707d',
    accentColor: '#d48c46',
  },
  auto_rickshaw: {
    kind: 'auto_rickshaw',
    name: 'Auto-Rickshaw',
    width: 24,
    length: 42,
    maxSpeed: 295,
    accel: 390,
    turnRate: 4.1,
    grip: 7.4,
    driftGrip: 2.8,
    maxHp: 85,
    primaryColor: '#1a2029',
    accentColor: '#f7c924',
  },
  taxi: {
    kind: 'taxi',
    name: 'Midnight Ambassador Taxi',
    width: 32,
    length: 60,
    maxSpeed: 375,
    accel: 350,
    turnRate: 3.0,
    grip: 6.5,
    driftGrip: 2.2,
    maxHp: 145,
    primaryColor: '#19212a',
    accentColor: '#ffbf2e',
  },
  sports_coupe: {
    kind: 'sports_coupe',
    name: 'Marina GT Turbo',
    width: 30,
    length: 62,
    maxSpeed: 485,
    accel: 490,
    turnRate: 3.3,
    grip: 6.8,
    driftGrip: 2.0,
    maxHp: 135,
    primaryColor: '#ff2e88',
    accentColor: '#00e5ff',
  },
  police_cruiser: {
    kind: 'police_cruiser',
    name: 'Marina Police Gypsy',
    width: 31,
    length: 60,
    maxSpeed: 420,
    accel: 410,
    turnRate: 3.3,
    grip: 6.8,
    driftGrip: 2.3,
    maxHp: 160,
    primaryColor: '#eef3f7',
    accentColor: '#1d4d8f',
    hasSiren: true,
  },
  armoured_van: {
    kind: 'armoured_van',
    name: 'Armoured War Rig',
    width: 38,
    length: 74,
    maxSpeed: 365,
    accel: 310,
    turnRate: 2.4,
    grip: 7.0,
    driftGrip: 2.8,
    maxHp: 340,
    primaryColor: '#2c3d4f',
    accentColor: '#ff9e3d',
  },
  scooter: {
    kind: 'scooter',
    name: 'Tiffin Scooter',
    width: 16,
    length: 34,
    maxSpeed: 335,
    accel: 450,
    turnRate: 4.4,
    grip: 8.2,
    driftGrip: 3.2,
    maxHp: 65,
    primaryColor: '#00c4d4',
    accentColor: '#ffe082',
  },
  gold_truck: {
    kind: 'gold_truck',
    name: 'Sundari Gold Convoy',
    width: 40,
    length: 84,
    maxSpeed: 315,
    accel: 245,
    turnRate: 2.1,
    grip: 6.8,
    driftGrip: 3.0,
    maxHp: 280,
    primaryColor: '#3d3024',
    accentColor: '#ffd166',
  },
  speedboat: {
    kind: 'speedboat',
    name: 'Smuggler Twin-Outboard',
    width: 28,
    length: 66,
    maxSpeed: 455,
    accel: 375,
    turnRate: 2.9,
    grip: 2.4,
    driftGrip: 1.35,
    maxHp: 175,
    primaryColor: '#e6f1f5',
    accentColor: '#00e5ff',
    isBoat: true,
  },
};

export const RADIO_STATIONS: RadioStation[] = [
  {
    id: 'radio_marina',
    name: 'Radio Marina 98.4',
    freq: '98.4 FM',
    host: 'Meena Devaraj · Voice of the Sea',
    genre: 'Monsoon Synth & Coastal Melodies',
    accent: '#00e5ff',
  },
  {
    id: 'film_street',
    name: 'Film Street FM',
    freq: '101.2 FM',
    host: 'DJ Vikram · Midnight Marquee',
    genre: '1987 Retro Cinema Disco',
    accent: '#ff2e88',
  },
  {
    id: 'harbour_bass',
    name: 'Harbour Bass',
    freq: '93.6 FM',
    host: 'Late Shift Automatic',
    genre: 'Noir Port Grooves',
    accent: '#ff9e3d',
  },
  {
    id: 'off',
    name: 'Radio Off',
    freq: '---',
    host: 'Monsoon Rain Only',
    genre: 'Ambient City',
    accent: '#8aa4b5',
  },
];
```

### `src/index.css` (89 lines)

```css
@import "tailwindcss";

@layer base {
  :root {
    --mn-bg: #060d14;
    --mn-surface: #0c1824;
    --mn-surface-elev: #122233;
    --mn-border: rgba(0, 229, 255, 0.16);
    --mn-pink: #ff2e88;
    --mn-cyan: #00e5ff;
    --mn-amber: #ff9e3d;
    --mn-gold: #ffd166;
    --mn-text: #eef6f8;
    --mn-muted: #8aa4b5;
  }

  html,
  body,
  #root {
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    overflow: hidden;
    background-color: var(--mn-bg);
    color: var(--mn-text);
    font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
  }
}

.font-pixel {
  font-family: 'Silkscreen', monospace;
}

.font-mono-num {
  font-family: 'JetBrains Mono', monospace;
  font-variant-numeric: tabular-nums;
}

/* Optional subtle CRT scanline overlay (toggleable in Settings) */
.mn-scanlines {
  background: repeating-linear-gradient(
    to bottom,
    rgba(0, 0, 0, 0) 0px,
    rgba(0, 0, 0, 0) 2px,
    rgba(0, 0, 0, 0.18) 3px,
    rgba(0, 0, 0, 0.18) 4px
  );
}

/* Soft screen vignette */
.mn-vignette {
  background: radial-gradient(
    ellipse at center,
    rgba(6, 13, 20, 0) 58%,
    rgba(3, 8, 14, 0.68) 100%
  );
}

@keyframes siren-flash {
  0%, 49% {
    color: #ff3b5c;
    filter: drop-shadow(0 0 6px rgba(255, 59, 92, 0.85));
  }
  50%, 100% {
    color: #29b6f6;
    filter: drop-shadow(0 0 6px rgba(41, 182, 246, 0.85));
  }
}

.animate-siren {
  animation: siren-flash 0.55s steps(2, end) infinite;
}

/* Custom sleek scrollbars for Mission Log / Settings */
.mn-scroll::-webkit-scrollbar {
  width: 6px;
}
.mn-scroll::-webkit-scrollbar-track {
  background: rgba(6, 13, 20, 0.5);
}
.mn-scroll::-webkit-scrollbar-thumb {
  background: rgba(0, 229, 255, 0.28);
  border-radius: 3px;
}
.mn-scroll::-webkit-scrollbar-thumb:hover {
  background: rgba(255, 46, 136, 0.55);
}
```

### `src/main.tsx` (11 lines)

```tsx
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
```

