# Marina Nights (1987 Madras) — Main Application Analysis Report

**Generated:** 2026-12-10  
**Stack:** React 19 · TypeScript · Vite 8 · Three.js 0.187 · Vitest 5  
**Rendering Mode:** Pure 3D WebGL (`ThreeRenderer`, `kind: 'webgl3d'`)

---

## 1. Executive Overview & Codebase Metrics

**Marina Nights** is a pure-3D open-world action-crime game set in 1987 Madras (Chennai). All legacy 2D PixiJS / Canvas2D renderers, top-down camera modes, and 2D fallback toggles have been removed so the entire application boots and runs exclusively in 3D with a GTA Vice City-style behind-the-back chase camera.

| Metric | Measured Value |
| :--- | :--- |
| **Total Application Source LOC** (`src/App.tsx`, `src/game/engine.ts`, `render/`, `systems/`, `components/`) | **22,273 lines** |
| **Rendering Pipeline** | Pure 3D WebGL (`ThreeRenderer`, `kind: 'webgl3d'`) |
| **World Scale Contract** | `13.5 world units = 1 metre` (`x3 = x2`, `z3 = y2`, `y3 = elevation`) |
| **Production JS Bundle (`dist/assets/index-*.js`)** | **3.0 MB** (single chunk; Three.js + game logic + React) |
| **Production CSS Bundle (`dist/assets/index-*.css`)** | **68 KB** |
| **Automated Test Suite (`vitest run`)** | **13 test files · 86 / 86 tests passing** (`tsc --noEmit` & `vite build` 0 errors) |
| **Determinism Hygiene** | **0** `Math.random()` calls in `src/game/` (all randomness via `SeededRng` / deterministic hashes) |

### Largest Modules by Line Count

| File | Lines | Responsibility |
| :--- | ---: | :--- |
| `src/game/render/threeRenderer.ts` | 2,442 | Main 3D scene orchestrator, lighting, chase camera, entity sync, post-FX, crowd instancing |
| `src/game/render/threeModels.ts` | 2,296 | Procedural 1987 Madras character rigs (6 outfits/hair) & 10 vehicle archetypes |
| `src/game/engine.ts` | 1,934 | Fixed-timestep simulation loop, player/vehicle/combat/AI/mission orchestration |
| `src/components/PauseModal.tsx` | 1,304 | Pause menu, missions, interactive city map, save slots, 3D settings & controls |
| `src/game/render/threeMaterials.ts` | 1,246 | Procedural PBR normal/roughness/albedo generators (asphalt, facades, cloth, flake paint, tires, `TN 01` plates) |
| `src/App.tsx` | 866 | React shell, 3D engine bootstrap, HUD/modal routing, error & WebGL handling |
| `src/game/systems/spawner.ts` | 843 | Deterministic ambient traffic & pedestrian population streaming |
| `src/game/render/cityBuilder.ts` | 744 | 1987 Madras district architecture, Marina Beach coastline, landmarks, road network |
| `src/game/systems/ai.ts` | 682 | Pedestrian, gang, police, stealth guard, and multi-phase boss behaviors |
| `src/game/systems/input.ts` | 633 | Keyboard, pointer-lock/RMB orbit, gamepad, and touch input mapping |
| `src/game/systems/missionRunner.ts` | 632 | 25 story + side mission state machine, timers, objectives, checkpoints |
| `src/game/render/modelRegistry.ts` | 607 | GLB loader, `SkeletonUtils.clone()`, LOD0/1/2 swaps, vehicle/character node bindings |
| `src/components/GameHud.tsx` | 595 | Live HUD (vitals, cash, wanted stars, weapon wheel, radio, 3D camera preset cycling) |
| `src/game/systems/vehiclePhysics.ts` | 562 | Arcade-realistic vehicle handling, drift, collisions, spike strips, traffic following |
| `src/game/render/vehicleRig.ts` | 460 | Per-vehicle spring-damper suspension kinematics, wet paint sheen, turn indicators |
| `src/game/render/characterRig.ts` | 400 | Blend-tree animation for skinned GLBs (`AnimationMixer`) & procedural 7.5-head rigs |
| `src/game/render/viceCamera.ts` | 343 | Pure deterministic chase camera framing, camera-relative movement & building pull-in |

---

## 2. System Architecture & Data Flow

The application strictly separates **React UI**, **headless deterministic simulation**, and **Three.js 3D rendering**:

```text
┌──────────────────────────────────────────────────────────────────────────┐
│ React Shell (src/App.tsx + src/components/*)                             │
│  - TitleScreen, GameHud, Radar, PauseModal, ShopModal, DebugOverlay (F3) │
│  - Receives throttled HudSnapshot callbacks (never re-renders at 60 FPS) │
└───────────────────────────────▲──────────────────────────────────────────┘
                                │ callbacks (onHudUpdate, onSaveChanged)
┌───────────────────────────────┴──────────────────────────────────────────┐
│ Simulation Engine (src/game/engine.ts)                                   │
│  - Fixed-timestep simulation + RAF loop                                  │
│  - Systems: Input, VehiclePhysics, Combat, AI, Spawner, Wanted,          │
│    MissionRunner, NavGrid, TrafficGraph, Environment, CutsceneDirector   │
│  - Deterministic SeededRng + localStorage multi-slot persistence         │
└───────────────────────────────┬──────────────────────────────────────────┘
                                │ render(RenderWorldState, alpha)
┌───────────────────────────────┴──────────────────────────────────────────┐
│ Pure 3D Renderer (src/game/render/threeRenderer.ts)                      │
│  - Vice City Chase Camera (viceCamera.ts + cameraModes.ts)               │
│  - PBR City & Coastline (cityBuilder.ts, waterMonsoon.ts, skyAtmosphere) │
│  - GLB Pipeline + Procedural Fleet/NPCs (modelRegistry, threeModels)     │
│  - Zero-GC Rigs (characterRig.ts, vehicleRig.ts) + InstancedMesh crowds  │
│  - Quality Tiers + AgX HDR Bloom/FXAA (qualityPresets.ts, modernPostFx)  │
└──────────────────────────────────────────────────────────────────────────┘
```

---

## 3. Core Subsystems & Code Implementations

### 3.1 Pure 3D Bootstrap & Engine Lifecycle (`src/App.tsx`, `src/game/engine.ts`)

`App.tsx` mounts a single persistent full-viewport `<canvas>` and initializes `ThreeRenderer` directly—without generating legacy 2D sprite atlases. If WebGL 3D fails to initialize, a clean recovery overlay is displayed instead of a 2D fallback.

```tsx
// src/App.tsx — Direct 3D WebGL initialization
const boot = () => {
  const rect = canvas.parentElement?.getBoundingClientRect();
  const w = Math.max(320, Math.floor(rect?.width ?? window.innerWidth));
  const h = Math.max(240, Math.floor(rect?.height ?? window.innerHeight));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  setThreeError(null);
  setLoadingProgress({ stage: 'Building 3D 1987 Madras coastline...', percent: 65 });

  let activeRenderer: ThreeRenderer;
  try {
    activeRenderer = new ThreeRenderer(canvas, w, h, dpr);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('[ThreeRenderer failed]', err);
    if (!cancelled) {
      setThreeError(message);
      setAssetsReady(true);
    }
    return;
  }

  if (cancelled) {
    activeRenderer.dispose();
    return;
  }

  setRendererStatus({
    kind: activeRenderer.kind, // 'webgl3d'
    isSoftwareGl: Boolean(activeRenderer.isSoftwareGl),
  });
  // ... initializes MarinaAudio & MarinaEngine(..., activeRenderer)
};
```

In `src/game/engine.ts`, locomotion, dodge-rolls, aiming, and `Q`/`E` camera orbiting are always camera-relative to the 3D chase camera yaw:

```ts
// src/game/engine.ts — 3D camera-relative movement & Vice City facing
const rawMove = this.input.getMoveVector();
const camYaw = this.renderer.getCameraYaw?.() ?? 0;
const move = cameraRelativeMove(rawMove.x, rawMove.y, camYaw);
const ix = move.x;
const iy = move.y;
const mag = Math.hypot(ix, iy);

// Optional Q/E manual keyboard orbit (strafe auto-follow handled by ThreeRenderer after idle)
const orbitLeft = this.input.isHeld('q') ? -1 : 0;
const orbitRight = this.input.isHeld('e') ? 1 : 0;
if (orbitLeft !== 0 || orbitRight !== 0) {
  this.renderer.adjustCameraOrbit?.((orbitLeft + orbitRight) * dt * 2.1, 0);
}

// Authentic GTA Vice City / GTA IV third-person facing:
// - Firing/aiming snaps down the center camera reticle (`camYaw`)
// - Walking/running faces travel direction (`atan2(iy, ix)`) so Kai never walks backwards
const padAim = this.input.getAimVector();
if (padAim) {
  const aimVec = cameraRelativeMove(padAim.x, padAim.y, camYaw);
  this.player.angle = Math.atan2(aimVec.y, aimVec.x);
} else if (this.input.isActionHeld('fire') || (this.player.shootAnimTimer ?? 0) > 0) {
  this.player.angle = camYaw;
} else if (mag > 0.1) {
  this.player.angle = Math.atan2(iy, ix);
}
```

---

### 3.2 GTA Vice City 3D Chase Camera (`src/game/render/viceCamera.ts`)

Camera framing is pure, deterministic, and allocation-free (writes into pre-allocated `_chasePose` / `_safeEye` scratch objects). The default `chase_close` preset matches classic GTA III / Vice City framing (~12.8° downward pitch, Kai centered in the lower-middle frame, 65° FOV on foot, wider and higher in vehicles with dynamic speed FOV from `cameraModes.ts`):

```ts
// src/game/render/viceCamera.ts
export const PRESET_SPECS: Record<ViceCameraPreset, PresetSpec> = {
  chase_close: {
    footDistance: 46,       // ~3.4 m behind Kai (~42.5% screen height at 65 deg FOV)
    footHeight: 32.5,       // ~2.4 m eye height — clean street-level view above head
    footLookAhead: 42,      // ~3.1 m ahead down the street (~12.8 deg downward pitch)
    footLookHeight: 12.5,   // Mid-torso / road focal plane keeping Kai in lower-middle third
    footShoulderOffset: 0,  // Centered behind Kai like classic GTA III / Vice City
    carDistance: 102,       // ~7.55 m behind vehicle center
    carHeight: 45,          // ~3.33 m elevation to clear Ambassador / truck roofs
    carLookAhead: 70,       // Avenue sightline for high-speed corner visibility
    carLookHeight: 13,      // Hood-level focal point (~10.5 deg downward pitch)
    fov: 65,                // Moderate 60-70 deg perspective FOV
  },
  chase_far: {
    footDistance: 68, footHeight: 42, footLookAhead: 48, footLookHeight: 12,
    footShoulderOffset: 0, carDistance: 138, carHeight: 56, carLookAhead: 88,
    carLookHeight: 13, fov: 66,
  },
  cinematic_low: {
    footDistance: 38, footHeight: 25, footLookAhead: 56, footLookHeight: 13,
    footShoulderOffset: 5, carDistance: 80, carHeight: 30, carLookAhead: 95,
    carLookHeight: 12, fov: 68,
  },
  tactical_high: {
    footDistance: 185, footHeight: 210, footLookAhead: 36, footLookHeight: 12,
    footShoulderOffset: 0, carDistance: 245, carHeight: 265, carLookAhead: 58,
    carLookHeight: 12, fov: 54,
  },
};
```

Building occlusion pull-in is handled by `resolveCameraBuildingCollision(...)`, pulling the camera forward toward the anchor and lifting `eyeY` above `MIN_CAMERA_GROUND_CLEARANCE = 12` so the view never clips inside buildings or beneath the asphalt.

---

### 3.3 Adaptive Quality Tiers & Software WebGL Guardrail (`src/game/render/qualityPresets.ts`, `threeRenderer.ts`)

`ThreeRenderer` inspects `WEBGL_debug_renderer_info` at boot to detect software rasterizers (`SwiftShader`, `llvmpipe`, `softpipe`, `WARP`). When software GL is detected, `resolveQualityPreset` automatically clamps pixel ratio to `1.0`, disables shadow maps, HDR bloom, and dynamic sky IBL so the 3D game remains smooth without altering scene content.

```ts
// src/game/render/threeRenderer.ts — Software WebGL rasterizer probe
function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2') || probe.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}
```

```ts
// src/game/render/qualityPresets.ts
export function resolveQualityPreset(
  requested: QualityPreset | undefined,
  isSoftwareGl: boolean,
  hardwareConcurrency = 4
): QualityPresetSpec {
  if (isSoftwareGl) {
    return {
      ...QUALITY_PRESET_SPECS.low,
      pixelRatioCap: 1.0,
      shadowsEnabled: false,
      bloomEnabled: false,
      dynamicSkyIbl: false,
    };
  }

  if (!requested || requested === 'auto') {
    const autoTier: Exclude<QualityPreset, 'auto'> =
      hardwareConcurrency >= 8 ? 'high' : hardwareConcurrency >= 4 ? 'medium' : 'low';
    return QUALITY_PRESET_SPECS[autoTier];
  }

  return QUALITY_PRESET_SPECS[requested] ?? QUALITY_PRESET_SPECS.medium;
}
```

| Tier | Pixel Ratio Cap | Shadow Map | HDR Bloom | Max Dynamic Lights | Draw Call Budget |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Low / SoftGL** | 1.0× | Off | Off | 4 | 350 |
| **Medium** | 1.5× | 2048² | On (0.85×) | 6 | 700 |
| **High** | 2.0× | 2048² | On (1.0×) | 8 | 900 |
| **Ultra** | 2.0× | 4096² | On (1.12×) | 10 | 1,200 |

---

### 3.4 GLB Pipeline, LOD & Zero-GC Character/Vehicle Rigs (`modelRegistry.ts`, `characterRig.ts`, `vehicleRig.ts`)

`ModelRegistry` reads `/public/models/manifest.json` offline-first (`available: false` keeps offline mode 100% free of 404 console spam until custom `.glb` files are dropped in). When a GLB is loaded, `hideProceduralMeshesOnRig()` replaces the procedural geometry cleanly while preserving gameplay attachments (`contact_shadow`, `weapon_socket`, `headlight_cones`, `siren_lightbar`, `body_pivot`):

```ts
// src/game/render/modelRegistry.ts
const PRESERVED_ATTACHMENT_NAMES = new Set([
  'contact_shadow',
  'gameplay_ring',
  'weapon_socket',
  'umbrella_group',
  'headlight_cones',
  'siren_lightbar',
  'boat_wake',
  'body_pivot',
]);

export function hideProceduralMeshesOnRig(rig: {
  group: THREE.Group;
  bodyPivot?: THREE.Group;
  bodyGroup?: THREE.Group;
  proceduralRoot?: THREE.Group;
  wheels?: THREE.Object3D[];
}): void {
  if (rig.proceduralRoot) {
    rig.proceduralRoot.visible = false;
    rig.proceduralRoot.parent?.remove(rig.proceduralRoot);
    return;
  }
  // Traverses and hides procedural meshes while leaving preserved attachments intact
}
```

- **Skinned GLB Characters (`modelRegistry.ts` + `characterRig.ts`)**: Instantiated via `SkeletonUtils.clone()` with per-NPC `AnimationMixer` blending (`idle`, `walk`, `run`, `drive_sit`, `aim`, `punch`, `fall`), velocity-matched `timeScale` to eliminate foot sliding, deterministic outfit/skin/hair material tinting, and ±6% height scaling.
- **Procedural 1987 Madras Characters (`threeModels.ts` + `characterRig.ts`)**: 7.5-head proportions (`~1.74 m = 23.5 wu`), sculpted heads with 128×128 deterministic UV-mapped face textures (`generateCharacterFaceCanvas`), cloth weave normal maps, 6 Madras outfits (shirt, lungi/veshti, saree, bush-shirt, TN khaki police, auto-driver khaki), 6 hair/headgear styles, pelvis & shoulder counter-rotation, knee/elbow flexion, head bob, and subtle idle chest breathing.
- **1987 Madras Vehicle Fleet (`threeModels.ts` + `vehicleRig.ts`)**: All 10 authentic silhouettes (Hindustan Ambassador, Premier Padmini, Maruti 800, Bajaj RE auto-rickshaw, Bajaj Chetak scooter, Royal Enfield Bullet, Hindustan Contessa, TN Police Jeep, MTC/Pallavan city bus, Tata 1210 lorry + SWAT van & speedboat), curved profiles, `TN 01` plates, translucent reflective clearcoat windows revealing RHD interiors & driver silhouettes, metallic-flake paint with wear roughness maps, monsoon wet sheen (`applyVehicleWetPaint`), blinking amber turn indicators, and per-class spring-damper suspension:

```ts
// src/game/render/vehicleRig.ts
export const SUSPENSION_PROFILES: Record<VehicleKind, SuspensionProfile> = {
  rusty_sedan: {
    pitchStiffness: 54, pitchDamping: 8.5, rollStiffness: 46, rollDamping: 7.8,
    heaveStiffness: 72, heaveDamping: 10.5, maxPitchRad: 0.095, maxRollRad: 0.13,
    rollSign: 1, pitchAccelScale: 0.00024, rollYawScale: 0.056,
    idleRumbleAmp: 0.22, idleRumbleHz: 26, roadBumpAmp: 0.55,
  },
  sports_coupe: {
    pitchStiffness: 96, pitchDamping: 14.0, rollStiffness: 92, rollDamping: 13.5,
    heaveStiffness: 115, heaveDamping: 15.0, maxPitchRad: 0.068, maxRollRad: 0.085,
    rollSign: 1, pitchAccelScale: 0.00016, rollYawScale: 0.038,
    idleRumbleAmp: 0.12, idleRumbleHz: 34, roadBumpAmp: 0.34,
  },
  // + taxi, auto_rickshaw, police_cruiser, armoured_van, scooter (rollSign: -1 leans into turns),
  //   gold_truck, speedboat
};
```

---

### 3.5 Persistence & Settings Migration (`src/game/save.ts`)

`save.ts` provides 3 manual save slots + automatic autosave, JSON export/import, and schema sanitization. `loadSettings()` unconditionally migrates any legacy stored `top_down` value to `cameraMode: 'third_person'`:

```ts
// src/game/save.ts
const rawCameraMode = (parsed as { cameraMode?: unknown }).cameraMode;
const needsMigration =
  storedVersion < CURRENT_SETTINGS_VERSION || rawCameraMode !== 'third_person';

const normalized: GameSettings = {
  ...DEFAULT_SETTINGS,
  ...parsed,
  settingsVersion: CURRENT_SETTINGS_VERSION,
  cameraMode: 'third_person',
  // ... sanitized cameraPreset, qualityPreset, audio volumes, colorblindMode, keyBindings
};

if (needsMigration && typeof storage.setItem === 'function') {
  storage.setItem(SETTINGS_KEY, JSON.stringify(normalized));
}
```

---

## 4. Performance, Memory & Bundle Analysis

### Architectural Strengths
1. **Zero-GC Hot Render & Physics Loops**: Pre-allocated scratch vectors/matrices (`_v1`, `_v2`, `_ndc`, `_dummy`, `_chasePose`, `_safeEye`, `_camJitter` in `threeRenderer.ts`) and pooled animation/suspension state maps avoid garbage-collection spikes during high-speed chases.
2. **GPU Instancing for Dense Scene Elements**: Rain streaks (`620`), particles (`180`), bullets (`80`), skid marks (`120`), puddle ripples (`36`), palms/streetlamps, and the 48-person Marina Beach & bazaar crowd render via `THREE.InstancedMesh` (only 3 draw calls for the static beach crowd).
3. **Fast Pure-3D Startup**: Removing the 2D pixel-art sprite atlas preload eliminated boot-time canvas blocking; `/models/manifest.json` loads asynchronously and silently.
4. **Skin-Safe AgX Exposure & Adaptive Lighting**: `skyAtmosphere.ts` constrains AgX eye-adaptation exposure to `0.94` (noon) – `1.05` (night) so South Indian skin tones never blow out under bloom, while nearby night traffic projects real road headlight pools.

### Identified Bottlenecks & Technical Debt

| Area | Current State | Impact |
| :--- | :--- | :--- |
| **Bundle Size (Code Splitting)** | Single `3.0 MB` JS bundle (`dist/assets/index-CXinQ30r.js`) | Slower initial download/parse on mobile & mid-tier networks (`three` + addons + React UI bundled together). |
| **Monolithic Render/Model Modules** | `threeRenderer.ts` (2,442 LOC) & `threeModels.ts` (2,296 LOC) | Higher maintenance cost when tuning lighting, entity syncing, or vehicle silhouettes independently. |
| **Synchronous Procedural PBR Canvas Creation** | `createThreeMaterialLibrary()` generates multiple normal/roughness/albedo canvases synchronously at construction | Brief main-thread spike during `new ThreeRenderer()` startup. |
| **Legacy `src/game/assets/` Utilities** | `proceduralAtlas.ts` retains unused 2D sprite-sheet routines alongside `generateCharacterFaceCanvas()` (used by 3D) | Extra dead code in the repository/bundle (currently exercised by `phase2Graphics.test.ts`). |
| **Unshipped GLB Assets** | `/public/models/manifest.json` defaults all entries to `"available": false` | Runs 100% on procedural 3D meshes until artist `.glb` files are exported via `tools/blender/build_assets.py`. |

---

## 5. Prioritized Optimization Roadmap

1. **Add Vite `manualChunks` Splitting (`vite.config.ts`)**: Separate `three` + `three/addons/*` into a dedicated `vendor-three` chunk and lazy-load `PauseModal` and `ShopModal` to cut initial title-screen JS parse time and improve browser caching.
2. **Extract `generateCharacterFaceCanvas` & Remove Dead 2D Sprite Atlas Code**: Move the 128×128 UV face texture generator into `src/game/render/faceTextures.ts` and prune the unused 2D sprite-sheet generator from `src/game/assets/proceduralAtlas.ts`.
3. **Modularize `threeRenderer.ts` & `threeModels.ts`**: Split `threeModels.ts` into `characterModels.ts` and `vehicleModels.ts`, and extract entity sync (`entitySync.ts`) and post-FX/lighting orchestration out of `threeRenderer.ts` to keep modules under ~600 LOC.
4. **Export First-Wave Hero GLB Assets**: Run `tools/blender/build_assets.py` to export `char_kai.glb`, `veh_ambassador.glb`, `veh_auto_rickshaw.glb`, and `veh_police_jeep.glb` into `/public/models/` and set `"available": true` in `/public/models/manifest.json`—the LOD, `SkeletonUtils`, wheel, glass, and suspension bindings are already wired and verified by `phase11RealisticModels.test.ts`.
