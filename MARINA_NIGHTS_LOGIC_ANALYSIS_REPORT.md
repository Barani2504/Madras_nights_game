# Marina Nights — Complete Game Logic & Architecture Analysis Report

> **Codebase Audited:** Marina Nights (1987 Madras / Chennai 3D Open-World Action Game)  
> **Stack:** React 19 · TypeScript · Vite 8 · Three.js 0.187 (WebGL2) · Tailwind CSS 4 · Vitest  
> **Measured Production Footprint:** 97 `.ts`/`.tsx` production files · **52,258 LOC** (excluding tests)  
> **Automated Verification:** 31 unit/integration test suites · **240 passing tests** (`vitest run`)  
> **Determinism Audit:** **0 runtime `Math.random()` calls** across all of `src/game/` (100% deterministic via `SeededRng` & pure hashes)

---

## Table of Contents

1. [Executive Summary & Codebase Architecture Inventory](#1-executive-summary--codebase-architecture-inventory)
2. [Core Simulation Loop, Engine State Machine & Input Pipeline](#2-core-simulation-loop-engine-state-machine--input-pipeline)
3. [World Geography, Analytical Terrain, Waterways, Bridges & Streaming](#3-world-geography-analytical-terrain-waterways-bridges--streaming)
4. [Police Penal Code, Wanted State Machine & Tactical Response](#4-police-penal-code-wanted-state-machine--tactical-response)
5. [Vehicle Physics, Tyre Dynamics, Drivetrain & 3D Suspension](#5-vehicle-physics-tyre-dynamics-drivetrain--3d-suspension)
6. [Traffic Graph, Smart Traffic & Emergency Responders](#6-traffic-graph-smart-traffic--emergency-responders)
7. [Navigation Grid, Pedestrian Schedules & Combat / Boss / Stealth AI](#7-navigation-grid-pedestrian-schedules--combat--boss--stealth-ai)
8. [Combat, Weapons, Ballistics & Explosives](#8-combat-weapons-ballistics--explosives)
9. [Missions, Cutscenes, Economy, Collectibles & Save Migration](#9-missions-cutscenes-economy-collectibles--save-migration)
10. [Weather, Atmospheric Physics, Lighting & 3D Rendering Pipeline](#10-weather-atmospheric-physics-lighting--3d-rendering-pipeline)
11. [Character Locomotion Kinematics, Rig Animation & Camera Occlusion](#11-character-locomotion-kinematics-rig-animation--camera-occlusion)
12. [Procedural Audio & Adaptive Soundtrack Engine](#12-procedural-audio--adaptive-soundtrack-engine)
13. [Critical Engineering Audit: Real Logic Gaps, Bugs & Prioritized Recommendations](#13-critical-engineering-audit-real-logic-gaps-bugs--prioritized-recommendations)

---

## 1. Executive Summary & Codebase Architecture Inventory

**Marina Nights** is built around a clean **separation between a 2D-plane deterministic fixed-timestep simulation (`src/game/systems/`, `src/game/engine.ts`) and a 3D analytical-elevation WebGL2 presentation layer (`src/game/world/`, `src/game/render/`)**. Every simulation coordinate uses a real-world metric calibration (`13.5 wu = 1 metre`, defined in `src/game/scale.ts` and `src/game/world/worldCoords.ts`), mapping simulation `(x, y)` to Three.js `(x3 = x, z3 = y, y3 = elevation)` where elevation is evaluated analytically from `terrainHeight.ts` (land + hills + Cooum River bed + elevated bridges/flyovers).

### Module Breakdown (Exact Measured LOC)

| Layer | Directory | Files | Production LOC | Primary Responsibilities |
|---|---|---:|---:|---|
| **Core Engine & Data** | `src/game/` (root + `assets/`, `bench/`) | 16 | 8,402 | `MarinaEngine` coordinator, 25 main + 9 side missions, audio engine, v3 save migration, map loader, spatial hash grid, object pool, seeded PRNG, benchmark harness |
| **Gameplay Systems** | `src/game/systems/` | 15 | 7,865 | Police penal code, wanted system, vehicle/tyre physics, combat, AI, nav-grid A*, traffic graph, smart traffic, living-world schedules, spawner, mission runner, cutscenes, weather, input |
| **World & Streaming** | `src/game/world/` | 8 | 5,242 | 1.536 km × 1.536 km coordinate system, analytical terrain & 10 elevated bridge/flyover decks, 8-typology Madras city generator, 6×6 chunk streamer + HLOD, modular buildings, 3D interior cells |
| **3D Rendering & Kinematics** | `src/game/render/` | 39 | 24,124 | Three.js WebGL2 renderer, 3-cascade CSM + PCSS shadows, Stage 2–5 post-FX (GTAO, Wet SSR, VolFog/GodRays, Parallax/Decals, TAA/MotionBlur/DoF/LUT), procedural & GLB rigs, 3-layer character anim + 2-bone leg IK, vehicle suspension rig, camera occlusion + Bayer dither fade, quality tier matrix |
| **UI & App Shell** | `src/components/`, `src/App.tsx`, `src/main.tsx` | 19 | 6,625 | HUD, minimap/full map, weapon wheel, shops/garage/safehouse menus, dialogue & cutscene overlays, settings, save-slot manager, benchmark overlay |
| **Total Production** | `src/` (excl. `__tests__/`) | **97** | **52,258** | — |

### Core Architectural Invariants
1. **Strict Determinism:** Verified across `src/game/` — **zero** live `Math.random()` calls exist. All stochastic simulation decisions (traffic, peds, combat spread, weather, spawning) use `SeededRng` (`src/game/rng.ts`), and procedural visuals/shaders use pure deterministic integer/trigonometric hashes.
2. **Zero-GC Hot Loops:** Pools (`EntityPool<VehicleEntity>` capacity 64, `EntityPool<NpcEntity>` capacity 96), reusable scratch structs (`VEL_SCRATCH`, `IK_SCRATCH`, `FOOT_SCRATCH`, `LEAN_SCRATCH`, `LOOK_SCRATCH`, `drivetrainScratch`, `onFootMoveScratch`), and generation-stamped A* scratch arrays eliminate per-frame heap churn.
3. **Graceful Hardware Degradation:** `resolveQualityPreset()` (`src/game/render/qualityPresets.ts`) locks Software WebGL (SwiftShader / llvmpipe) and `Low` tier to zero cascades, zero post-processing passes, and reduced entity/chunk budgets, scaling cleanly up to `Ultra` (4096px 3-cascade CSM, full-res GTAO, 24-step SSR, TAA, DoF, 120 peds / 40 traffic).

---

## 2. Core Simulation Loop, Engine State Machine & Input Pipeline

**Key Files:** `src/game/engine.ts` (2,565 LOC), `src/game/systems/input.ts` (633 LOC), `src/game/spatialGrid.ts` (128 LOC), `src/game/pool.ts` (46 LOC), `src/game/rng.ts` (63 LOC).

### Fixed-Timestep Execution Model
`MarinaEngine` runs a canonical fixed-timestep accumulator loop:
- `FIXED_DT = 1 / 60` s (16.667 ms)
- `MAX_FRAME_DT = 0.05` s (clamps tab-switch / stall spikes to 50 ms)
- `MAX_SUBSTEPS = 5` (spiral-of-death cap)
- Before each substep, `capturePreviousTransforms()` records `prevX`, `prevY`, `prevAngle` for player, camera, vehicles, NPCs, and bullets so the renderer can smoothly interpolate (`alpha = accumulator / FIXED_DT`).

### Engine Modes
| Mode | Behavior |
|---|---|
| `TITLE_DEMO` | Smooth cubic-Hermite camera flyover cycling 5 Madras landmarks (`regal_cinema`, `neon_lotus`, `commissioner_villa`, `lighthouse`, `zafar_fort`) with ambient traffic/weather active. |
| `CUTSCENE` | Gameplay AI paused; `CutsceneDirector` smoothly pans camera (`1 - exp(-3.4 * dt)`) with subtle sinusoidal drift and walks scripted actors (`npcId >= 900_000`) between offsets. |
| `PLAYING` | Full deterministic simulation tick (see pipeline order below). |
| `PAUSED` | Simulation frozen (menus, shops, map, Wasted/Busted/Mission Failed modal). |

### Time Dilation & Hitstop (`stepPlaying`, `engine.ts:1217–1236`)
- **Hitstop (`hitstopTimer > 0`):** Freezes all gameplay simulation on heavy impacts / melee finishers / boss hits while still stepping rain at `0.25×` speed.
- **Weapon Wheel Slow-Mo (`weaponWheelOpen`):** Dilates gameplay `dt` to `0.25×` (`rawDt * 0.25`).
- **Action Slow-Mo (`slowMoTimer > 0`):** Triggered on stunt jumps (`0.65 s`) and boss kills (`0.9 s`), dilating `dt` to `0.38×`.
- **HUD Throttling & Autosave:** React HUD snapshots emit at **12.5 Hz** (`hudEmitAccum >= 0.08 s`) rather than 60 Hz to prevent React reconciliation overhead. Periodic autosave fires every **45 seconds**.

### Tick Execution Order (`stepPlaying`)
```text
Environment/Weather + Audio Listener/District/Adaptive Music
  -> updatePlayer (camera-relative foot movement, dodge roll, firing)
  -> VehiclePhysicsSystem.update (player driving, traffic AI, police pursuit, collisions, spike strips)
  -> SpawnerSystem.updateAmbientTrafficAndPedestrians (ring spawn/despawn, rush-hour scaling)
  -> AiSystem.update (schedules, panic waves, stealth vision, tactical combat, bosses, VIP, follow)
  -> CombatSystem.updateBullets & updateThrownAndFire (projectiles, bounces, fire zones)
  -> Particles & Effects (skids, muzzle flashes, downed bodies, ripples)
  -> WantedSystem.update (5-phase police dispatch, LOS, vision cones, roadblocks, 1★ arrest)
  -> Collectibles (Film Reels) & Stunt Ramps
  -> MissionRunner.update (13 objective evaluators & timers)
  -> Raindrop Update -> Camera Anchor Sync -> Autosave -> Throttled HUD Emit
```

### Multi-Modal Input Pipeline (`src/game/systems/input.ts`)
- Unified abstraction across **Keyboard + Mouse**, **Standard Gamepad API** (Xbox / DualSense / Switch Pro with radial deadzones: `STICK_DEADZONE = 0.22`, `AIM_DEADZONE = 0.28`), and **Touch Virtual Stick + Action Buttons**.
- Full custom keybinding remapping via `accessibility.ts` (`sanitizeKeyBindings`), while preserving Arrow-key fallback alongside custom WASD bindings.
- Camera-relative on-foot steering via `cameraRelativeMove(ix, iy, cameraYaw)` (`viceCamera.ts:153`), with RMB-drag or Q/E manual camera orbit.

---

## 3. World Geography, Analytical Terrain, Waterways, Bridges & Streaming

**Key Files:** `src/game/world/worldCoords.ts` (214 LOC), `src/game/world/terrainHeight.ts` (571 LOC), `src/game/world/cityGenerator.ts` (837 LOC), `src/game/world/chunkStreamer.ts` (2,263 LOC), `src/game/world/modularBuildings.ts` (581 LOC), `src/game/world/interiors.ts` (398 LOC).

### Real-World Scale & Legacy Coordinate Migration
- **Total World Footprint:** `20,736 × 20,736 wu` = **1,536 m × 1,536 m** (`2.36 km²`, ~`1.68 km²` drivable land) divided into a **6 × 6 grid** of `256 m × 256 m` (`3,456 × 3,456 wu`) chunks.
- Hand-authored core city data (`marinaMap.json`) is translated cleanly onto the south-eastern coastal quadrant via an invertible offset (`LEGACY_OFFSET_X = 13,100`, `LEGACY_OFFSET_Y = 13,960`), keeping **Bay of Bengal** to the East (`EXPANDED_BAY_EAST_X = 17,960 wu`) and **Harbour Bay / South Sea** to the South (`EXPANDED_SEA_START_Y = 17,280 wu`).

### Analytical Terrain & Hydrography (`terrainHeight.ts`)
A single zero-allocation pure heightfield (`getGroundHeight(x, y)`) drives physics, spawning, terrain meshes, roads, buildings, and camera clearance:
- **Bay of Bengal & Marina Beach:** Smooth eastern coastal descent across a golden sand beach slope into ocean depth (`WATER_LEVEL = 0`).
- **Harbour Quay Seawall:** Sharp stepped masonry drop along the south harbour edge (`SEA_START_Y`).
- **St. Thomas Mount / Guindy Hills (NW):** Rolling granite hills rising up to **+84 wu** (~6.2 m) in the north-west quadrant.
- **Marina Hills Terrace (SE):** Elevated residential terrace overlooking the seafront.
- **Meandering Cooum River (`COOUM_CANAL`):** Flows West-to-East around `centerY = 6,260 wu` with sinusoidal meander and widening estuary delta emptying into the Bay of Bengal (`isWaterBlockedForLand` blocks land entities except across bridge decks; `isNavigableRiverWater` allows speedboats to sail inland from the Bay).

### Civil-Engineered Bridges & Flyovers (`ELEVATED_DECKS`)
10 named elevated structures span the Cooum River and major intersections (`getElevatedDeckHeight(x, y)`):
- **8 Cooum River Bridges:** Koyambedu, Aminjikarai, Cooum Canal, Harris / Egmore, Triplicane, Chepauk, Presidency, and the landmark **twin-bowstring-arch Napier Bridge** at the estuary mouth.
- **2 Grade-Separated Flyovers:** **Anna Salai Flyover** and **Marina Coast Viaduct**.
- Each deck specifies smooth approach ramps, clear deck elevation, masonry abutments/piers, and architectural style rendered in 3D by `chunkStreamer.ts`.

### Procedural Madras City Zoning & 8 Architectural Typologies (`cityGenerator.ts`)
Outside the migrated core city, `cityGenerator.ts` deterministically generates roads, sidewalks, streetlamps, coastal palms, beach vendor stalls, kattumaram fishing boats, coastal monuments, and **8 geographically zoned building typologies**:
1. `shophouse` (commercial corridors / Old Town)
2. `indo_saracenic` (civic & heritage landmarks with domes/arches)
3. `apartment` (mid-rise residential blocks)
4. `warehouse` (Harbour Row & industrial zones)
5. `temple_gopuram` (stepped Dravidian temple towers)
6. `cinema_hall` (Film Street marquee theaters)
7. `slum_hut` (informal canal-bank settlements)
8. `tea_stall` (street-corner chai kiosks)

### 4-Tier Chunk Streaming & 3D Walk-In Interiors (`chunkStreamer.ts`, `interiors.ts`)
- **Chunk Residency (`computeStreamedChunks`):** Loads chunks within Chebyshev radius `loadRadius` (1 on Low/Med, 2 on High, 3 on Ultra) with `+1` unload hysteresis to prevent boundary thrashing.
- **4-Tier Chunk LOD:** `LOD0 (FULL)` modular facades + bridges + props → `LOD1 (MID)` shells/roofs/roads → `LOD2 (HLOD)` 1–2 draw-call skyline proxy → `LOD3 (CULL)` disposed.
- **Walk-In Interiors:** Entering shops on foot transitions Kai into isolated 3D interior rooms (`interiors.ts`) with counter interaction, exit doorway detection, and dedicated interior wall collision (`isBlockedInsideInterior`); driving up to a garage/safehouse opens the service UI directly.

---

## 4. Police Penal Code, Wanted State Machine & Tactical Response

**Key Files:** `src/game/systems/policeRules.ts` (685 LOC), `src/game/systems/wantedSystem.ts` (669 LOC).

Rewritten after GTA Vice City & GTA V law-enforcement mechanics, the system completely replaces naive instant-star escalation with a **rule-based penal code + realistic dispatch pipeline**.

### 12-Crime Penal Code (`CRIME_RULES` in `policeRules.ts`)

| Crime Kind | Min ★ | Max ★ Cap | Severity Pts | Dedup Cooldown | Witness / Police Req | Escalation Notes |
|---|---:|---:|---:|---:|---|---|
| `witness_report` | 1 | **1** | 12 | 5.0 s | Witnessed | Civilian phone/shout report |
| `gunfire_public` | 1 | **1** | 14 | 4.5 s | Witness/Police | Never exceeds 1★ by itself |
| `car_theft` | 1 | **1** | 16 | 4.0 s | Witness/Police | Never exceeds 1★ by itself |
| `assault_civilian` | 1 | **1** | 18 | 2.5 s | Witness/Police | Non-lethal assault |
| `assault_police` | 2 | **2** | 34 | 2.0 s | Direct Police | Immediate 2★ |
| `steal_police_vehicle` | 2 | **2** | 36 | 3.0 s | Direct Police | Immediate 2★ |
| `resist_arrest` | 2 | **2** | 32 | 2.5 s | Direct Police | Firing near cop while wanted |
| `ram_police_vehicle` | 1 | **2** | 18 | 1.8 s | Direct Police | 1st ram = 1★; 2nd+ ram = 2★ |
| `kill_civilian` | 1 | **3** | 30 | 0.8 s | Witness/Police | 1st kill = 1★; 2–3 = 2★; 4+ = 3★ cap |
| `explosion_mayhem` | 2 | **3** | 40 | 3.5 s | Witness/Police | 1st = 2★; repeated = 3★ cap |
| `officer_killed` | 3 | **5** | 65 | 0.5 s | Always | Immediate 3★; escalates to 4★/5★ |
| `cruiser_destroyed` | 3 | **5** | 70 | 1.0 s | Always | *Defined in rules; see Audit Finding #1* |

**High-Star Felony Thresholds:**
- **4★ (Armed Response):** Requires `felonyScore >= 100` OR `officersKilled >= 3` OR `cruisersDestroyed >= 2`.
- **5★ (Statewide Emergency / Lockdown):** Requires `felonyScore >= 200` OR `officersKilled >= 6` OR `cruisersDestroyed >= 4`.

### 5-Phase Pursuit State Machine (`WantedSystem`)
```text
clear ──(crime accepted)──► dispatching (real travel delay) ──(unit arrives / LOS)──► pursuit
  ▲                                                                                      │
  │                                                                        (LOS lost > 2.2 s)
  │                                                                                      ▼
  └────────(evade timer expires)──────── evading ◄──(search sweep)── searching (last-known ring)
```

### Star-Tier Response Profiles (`STAR_PROFILES`)
- **Realistic Arrival & Staggering:** Instead of instant spawning on top of the player, `dispatchDelaySec` ranges from **6.5 s (1★)** down to **3.0 s (5★)**, multiplied by district response speed (`marina_hills` / `film_street` = `0.88×`, `old_town` = `1.0×`, `harbour_row` = `1.12×`). Cruisers spawn far out along road edges (`720–1,040 wu` away), and foot officers deploy on a stagger (`4.0 s` down to `1.8 s`).
- **1★ Non-Lethal Arrest Protocol:** Police at 1★ use non-lethal batons (`4` dmg) and attempt arrest (`arrestProgress` fills over **1.8 s** when an officer is within `48 wu` and player speed `< 46 wu/s` and player hasn't fired in the last `0.14 s`). Reaching 100% triggers **BUSTED** (`respawnAtPoliceStation`, `-₹150` bail). Lethal gunfire unlocks at **2★+**.
- **Real LOS, Vision Cones & Car-Swap Stealth:**
  - Raycasts through `BUILDING_GRID` (`hasBuildingLineOfSight`, 24 wu step).
  - Forward vision cones: **±55°** for cruisers, **±62°** for foot officers; 360° close-proximity detection within `104 wu` (vehicle) / `82 wu` (foot).
  - **GTA V Vehicle-Swap Stealth:** Switching to an unseen vehicle while out of LOS shrinks police sight range to **0.52×** and speeds up evasion cooldown by **+35%**.
- **3★–5★ Escalation:** Lead-intercept PIT maneuvers, ahead-of-player **Roadblocks + Spike Strips** (`findRoadblockSiteAhead`), and **Armoured Vans** + shotgun/SMG SWAT officers at 4★–5★.

---

## 5. Vehicle Physics, Tyre Dynamics, Drivetrain & 3D Suspension

**Key Files:** `src/game/systems/vehiclePhysics.ts` (754 LOC), `src/game/render/vehicleRig.ts` (778 LOC), `src/game/worldData.ts` (`VEHICLE_SPECS`, 9 vehicle classes).

### 9 Distinct Vehicle Classes (`VEHICLE_SPECS`)
`rusty_sedan`, `auto_rickshaw`, `taxi`, `sports_coupe` (max `485 wu/s`), `police_cruiser`, `armoured_van` (`340 HP`), `scooter`, `gold_truck` (`84 wu` long), and amphibious/marine `speedboat` (`isBoat: true`, low lateral grip `2.4`).

### Longitudinal & Lateral Tyre Physics (`vehiclePhysics.ts`)
1. **Local Axis Decomposition:** Velocity `(vx, vy)` is projected onto vehicle heading `(fx, fy)` and right-normal `(rx, ry)` to separate longitudinal `forwardSpeed` from lateral `sideSpeed`.
2. **Braking-Before-Reverse Hysteresis:** Pressing reverse while moving forward (`forwardSpeed > 14 wu/s`) engages braking deceleration (`1.65× accel`) rather than snapping into reverse; reverse (`0.76× accel`, capped at `0.36× maxSpeed`) only engages below the hysteresis threshold.
3. **Speed-Sensitive Front Steering Lock (`computeMaxFrontSteerRad`):** Front wheel angle tapers smoothly from **0.52 rad (~30°)** at parking speed down to **0.26 rad (~15°)** at top speed, with caster self-centering (`11.5 rad/s` turn-in vs `8.5 rad/s` return) and a high-speed yaw stability taper (up to `-28%`).
4. **Surface Grip, Drifting & Monsoon Rain:**
   - Base lateral friction `grip` drops to `driftGrip` under handbrake (initiating controlled powerslides).
   - Wet asphalt degrades grip continuously via `1 - rainIntensity * 0.22` (up to 22% grip loss in heavy monsoon).
5. **Popped Tyres (Spike Strip Damage):**
   - Punctured vehicles suffer `0.60×` max speed, `0.70×` acceleration, degraded lateral stability (`1.75` lateral grip), continuous deterministic `poppedWobblePhase` wheel-rim wobble, and metallic rim sparks against asphalt.
6. **Turbo Tuning (`turboTuned`):** Garage Stage-2 Turbo boosts top speed and acceleration (stacking cleanly on vehicle specs).

### 3D Vehicle Rig, 5-Speed Transmission & Spring-Damper Suspension (`vehicleRig.ts`)
- **Sawtooth 5-Speed Transmission (`computeVehicleGearAndRpm`):** Maps forward speed + wheel slip (`burnoutSpin`) into `R / N / 1..5` gears with live RPM percentage (`0.12..1.0`) and redline detection for the speedometer HUD and exhaust vibration.
- **Second-Order Spring-Damper Body Suspension (`SUSPENSION_PROFILES`):** Per-class pitch stiffness (squat under accel, dive under braking), roll stiffness (body lean in corners — with `scooter` using `rollSign: -1` so two-wheelers **counter-lean INTO turns**), vertical heave damping, and terrain slope pitch/roll alignment (`slopePitchRollEnabled`).
- **Animated Sub-Parts:** Independent front steering knuckles, wheel spin matched to ground distance + burnout slip, door-open swing timer (`0.65 s` on enter/exit), damage paint/glass/flickering headlight response, and police lightbar strobe phases.

---

## 6. Traffic Graph, Smart Traffic & Emergency Responders

**Key Files:** `src/game/systems/trafficGraph.ts` (343 LOC), `src/game/systems/trafficSimulation.ts` (185 LOC).

### Left-Hand-Traffic Directed Lane Graph (`trafficGraph.ts`)
- Automatically constructed from `ROADS` intersections, honoring **1987 Indian left-hand traffic** conventions.
- Each intersection node owns a deterministic **16-second traffic signal cycle** offset spatially by `signalOffset`:
  - `0.0–6.5 s`: East-West Green
  - `6.5–8.0 s`: All-Red clearance
  - `8.0–14.5 s`: North-South Green
  - `14.5–16.0 s`: All-Red clearance
- Provides `pickEdgeNearRing()` for off-screen camera-ring traffic & police spawning and `findRoadblockSiteAhead()` for projecting 3★+ barricades onto the road ahead of a fleeing player.

### Smart Traffic Behaviors (`trafficSimulation.ts`)
Enabled on `Medium / High / Ultra` tiers (`smartTrafficEnabled`):
- **MTC Bus / Van Dwell:** Stops at roadside bays for **4.2 s** before re-merging.
- **Jam Detection & Horn:** Vehicles blocked behind slow/stopped traffic accumulate `jamTimer`, emit distance-attenuated horns (globally throttled by `ambientHornCooldown = 3.2 s`), and execute **lane-change overtaking** (`targetLaneOffset`) when the adjacent lane pocket is clear.
- **Auto-Rickshaw & Scooter Weaving:** Agile two/three-wheelers apply subtle lateral weaving offsets to replicate Madras street flow.
- **Emergency Responders:** Heavy crashes and explosions dispatch **Ambulances** (`armoured_van` chassis) or **Fire Engines** (`gold_truck` chassis) (`spawnEmergencyResponder`), which navigate to the incident coordinates, dwell for `8.5 s`, and despawn once clear.

---

## 7. Navigation Grid, Pedestrian Schedules & Combat / Boss / Stealth AI

**Key Files:** `src/game/systems/navGrid.ts` (462 LOC), `src/game/systems/ai.ts` (802 LOC), `src/game/systems/worldSimulation.ts` (366 LOC), `src/game/systems/spawner.ts` (1,060 LOC).

### Zero-Alloc A* Navigation Grid (`navGrid.ts`)
- Discretizes the world into **64 wu (~4.74 m)** cells, baking building footprints, ocean shoreline, and Cooum River water (leaving bridges walkable).
- **Weighted Terrain Costs:** Sidewalks cost **1**, asphalt roads cost **4** (strongly nudging pedestrians onto pavements unless crossing).
- **Zero-GC Binary Min-Heap A*:** Uses generation-stamped typed arrays so searches never clear whole grids or allocate nodes. Throttled to `MAX_ASTAR_PER_TICK = 3` global path solves per frame, with strict diagonal corner-cutting prevention.
- **Tactical Cover Finder (`findCoverNear`):** Scans nearby walkable cells adjacent to solid building blocks that occlude line-of-sight from the threat vector.

### Living Madras 24-Hour Pedestrian Schedules & AI LOD (`worldSimulation.ts`)
- **3-Tier AI Distance LOD:**
  - `LOD 0 (< 650 wu)`: Full A* pathing, schedules, panic & witness reporting.
  - `LOD 1 (650–1,550 wu)`: Simplified kinematic drift.
  - `LOD 2 (> 1,550 wu)`: Released back into `npcPool`.
- **Rush-Hour Population Scaling (`resolveAdaptivePopulationCaps`):** Modulates ambient pedestrian and traffic caps between **62% (late night)** and **100% (rush hour / evening)**.
- **Deterministic 24-Hour Daily Routine:** Civilians dynamically switch between Dawn (tea-stall queues, morning bazaar, Marina Beach walkers), Workday (bus queues, work commute, matinee), Evening (Marina Beach promenade, cinema crowds), Nightlife (Film Street neon strip), and Late Night (`sleep_pavement` activity).
- **Witness & Panic Propagation:** Gunfire (`440 wu`), explosions (`560 wu`), and crashes (`270 wu`) panic civilians; panicked pedestrians propagate alarm in waves (`115 wu` radius, capped at 4 newly alerted per tick) and may stop to place a witness report (`onPedestrianReportedCrime`) triggering 1★ police dispatch.

### Enemy Archetypes, Tactical Squads, Stealth & Bosses (`ai.ts`, `spawner.ts`)

| Archetype | HP | Weapon | Combat Behavior |
|---|---:|---|---|
| `grunt` | 56–72 | Pistol | Standard tactical movement (`assault`, `cover`, `flank_left`, `flank_right`) |
| `enforcer` | 88 | SMG | Aggressive 2-shot bursts, flanks player |
| `bruiser` | 110 | Shotgun / Pipe | Closes range for 3-pellet spread or heavy melee |
| `sniper` | 54 | High-velocity rifle | Holds **290–460 wu** standoff, **1.15 s** laser windup charge, fires `920 wu/s` round |
| `boss_captain` | 310 | Shotgun | 2-phase port boss (Port Captain Varma), spawns reinforcements at phase transition |
| `boss_rathnavel` | 460 | SMG + Molotovs | 3-phase climax boss ("The Maharaja"), throws arcing Molotovs (`3.5 s` cooldown), summons dock guards at Phase 2 |

- **Stealth Guards (`isStealthGuard`):** Patrol fixed 2-point routes with `215 wu` vision range and `±0.54 rad` (~±31°) half-angle cones, building an `alertLevel` meter before blowing stealth (`onStealthSpotted`).
- **VIP Escort & Follow Targets:** Escort VIPs (`160 HP`) trail Kai safely while avoiding hazards; foot-chase follow targets (`240 HP`) navigate waypoint chains with distance rubber-banding so chases remain tense without unfairly failing.

---

## 8. Combat, Weapons, Ballistics & Explosives

**Key Files:** `src/game/systems/combat.ts` (544 LOC), `src/game/worldData.ts` (`WEAPONS`).

### 7-Weapon Arsenal (`WEAPONS`)

| Weapon | Category | Damage | Range (wu) | Cooldown (s) | Spread (rad) | Special Properties |
|---|---|---:|---:|---:|---:|---|
| `fists` | Melee | 18 | 42 | 0.34 | — | Fast close-range combo |
| `pipe` | Melee | 34 | 56 | 0.44 | — | Heavy melee hitstop + swing arc trail |
| `pistol` | Firearm | 32 | 420 | 0.28 | 0.05 | Crisp accuracy, slide blowback |
| `smg` | Firearm | 21 | 380 | 0.11 | 0.12 | High ROF automatic suppression |
| `shotgun` | Firearm | 16 × 6 | 270 | 0.68 | 0.34 | 6-pellet cone spread + pump cycle anim |
| `molotov` | Thrown | 28 + DoT | 320 | 0.95 | 0.04 | Shatters on impact → **5.2 s** fire zone (`68 wu` radius, `0.35 s` damage tick) |
| `grenade` | Thrown | 95 | 340 | 1.15 | 0.04 | Bounces off walls/ground → **122 wu** blast with linear distance falloff (`0.45×` self-damage) |

### Survivability & Damage Rules (`combat.ts`)
- **Dodge Roll I-Frames:** Pressing dodge grants a **0.28 s** roll at `395 wu/s` (`1.05 s` cooldown) during which Kai is completely invulnerable to bullets and melee (`dodgeTimer > 0`).
- **Armour Mitigation:** Player Kevlar armour absorbs **70%** of incoming damage while active (`armour > 0`), with the remaining 30% hitting health.
- **Boss & Finisher Feedback:** Killing a boss triggers a **0.9 s slow-mo** + hitstop burst, muzzle flashes spawn smoke wisps and ejected brass shell particles, and defeated NPCs persist as `downedBodies` for 12 s (ring-buffered at 28 max).

---

## 9. Missions, Cutscenes, Economy, Collectibles & Save Migration

**Key Files:** `src/game/systems/missionRunner.ts` (632 LOC), `src/game/missions.ts` (1,748 LOC), `src/game/systems/cutsceneDirector.ts` (216 LOC), `src/game/save.ts` (682 LOC), `src/game/i18n.ts` (257 LOC).

### Campaign & Side Content (`missions.ts`)
- **25 Story Missions** across **5 Acts** (`m01_gate_open` through `m25_last_broadcast` — the finale locks wanted heat while Kai races to broadcast the truth).
- **9 Repeatable Side Activities** (`s01_midnight_taxi`, `s02_tiffin_run`, `s03_beat_cop`, `s04_ambulance_rush`, `s05_marina_circuit`, `s06_bounty_board`, `s07_radio_requests`, `s08_bay_smuggler_run`, `s09_loan_collection`).

### 13-Type Objective State Machine (`missionRunner.ts`)
Supports `GO_TO`, `DELIVER`, `INTERACT`, `ENTER_VEHICLE`, `KILL_TARGET`, `DEFEND_WAVES`, `STEALTH`, `ESCORT`, `FOLLOW`, `RACE_CHECKPOINTS`, `TIMED_MULTI_DELIVERY`, `ESCAPE_WANTED`, and `SURVIVE_TIME`.
- **Mid-Mission Checkpoints:** Records objective index & safe spawn snapshot so `retryMissionFromCheckpoint()` lets players resume from the failed stage rather than restarting from scratch.
- **Gold Medal Criteria:** Evaluates time/health/stealth performance on completion, awarding a **+₹500 Gold Bonus** alongside base mission cash and weapon/outfit unlocks.

### Economy, Shops, Collectibles & Stunts (`engine.ts`)
- **Weapon Shop:** Pipe (`₹150`), Pistol (`₹450`), Shotgun (`₹850`), SMG (`₹1,100`), Molotov (`₹350`), Grenade (`₹500`), Kevlar Armour (`₹250`), Medkit (`₹120`).
- **Marina Custom Garage:** Full Repair & New Tyres (`₹120`), Midnight Respray (`₹300` — instantly clears all wanted stars & spike strips), Stage-2 Turbo (`₹650`).
- **Gears' Garage Safehouse:** Free save & rest (heals + clears wanted), stores up to **4 vehicles** (FIFO queue), and rolls out stored vehicles to the driveway.
- **Hospital & Bail Penalties:** Wasted → Marina General Hospital (`-₹100` cap, `25` armour); Busted → Harbour Police Depot (`-₹150` bail cap, `25` armour).
- **Open-World Collectibles:** Hidden **Film Reels** (`+₹250` each) and **Stunt Ramps** (require speed `> 220 wu/s`, trigger `0.85 s` airtime + `0.65 s` slow-mo, `+₹400` first-time completion).

### Versioned Save System (`save.ts`)
- **3 Manual Slots (`slot_1..3`) + Dedicated `autosave` Slot** with JSON Export/Import and legacy `v0/v1/v2 → v3` lossless state migration (`migrateSaveState`, `migrateSaveEnvelope`).
- Computes 100% completion percentage across story missions, side missions, film reels, stunt jumps, and unlocked gear.

---

## 10. Weather, Atmospheric Physics, Lighting & 3D Rendering Pipeline

**Key Files:** `src/game/systems/environment.ts` (257 LOC), `src/game/systems/weatherAtmosphere.ts` (250 LOC), `src/game/render/threeRenderer.ts` (3,856 LOC), `src/game/render/csmShadows.ts` (656 LOC), `src/game/render/stage2PostFx.ts` (897 LOC), `src/game/render/stage3AtmospherePostFx.ts` (527 LOC), `src/game/render/stage5FilmicPostFx.ts` (624 LOC), `src/game/render/qualityPresets.ts` (642 LOC).

### Dynamic Madras Monsoon & Solar Clock (`environment.ts`, `weatherAtmosphere.ts`)
- **24-Hour Day/Night Cycle:** Advances at **1 game hour per 26 real seconds** (unless locked by a mission like `night`/`dusk` or benchmark scenario).
- **Probabilistic Weather State Machine:** 62% clear, 24% light drizzle, 14% heavy monsoon downpour.
- **Asymmetric Surface Wetness Physics:** Roads soak rapidly during rain (`0.12–0.36/s`) but dry slowly via solar evaporation (`0.014–0.044/s`, holding a humid coastal dampness floor of `0.14`), directly feeding wet-road PBR roughness, SSR puddle reflections, and vehicle tire grip loss.
- **Physical Storm Acoustics & Sky:** 2-octave drifting cloud shadows, NE monsoon wind gusts (driving GPU palm frond vertex sway), 3D forked lightning bolts, and **speed-of-sound flash-to-bang thunder delay** (`distance / 343 m/s`).

### 5-Stage WebGL2 Rendering & Post-Processing Pipeline (`threeRenderer.ts`)
When hardware WebGL2 is active (`Medium / High / Ultra`), frames pass through a modular `EffectComposer` chain with isolated depth textures to prevent WebGL2 framebuffer feedback loops:

```text
RenderPass (3-Cascade CSM + Unrolled 8-Tap Vogel PCSS Shadows + Night Light Pool + Irradiance Probes)
  ├──► Stage 2 Pass: Depth-based Horizon GTAO + Wet-Road Screen-Space Reflections (SSR)
  ├──► Stage 3 Pass: Height-Based Volumetric Coastal Fog + Radial Sun/Moon God Rays
  ├──► UnrealBloomPass (neon signs, headlights, muzzle flashes, fire)
  ├──► OutputPass (ACES Filmic Tone Mapping + Linear-to-sRGB)
  ├──► FXAA Pass
  ├──► Stage 5 Pass: Neighborhood-Clamped TAA + Camera-Velocity Motion Blur + Bokeh DoF + 1987 Madras Color LUT
  └──► ModernCinematicShader (final grade / vignette)
```

### Quality Tier Hardware Matrix (`qualityPresets.ts`)

| Tier | Pixel Ratio | CSM Shadows | GTAO / SSR | VolFog / GodRays | TAA / DoF / MB | Chunk Load / HLOD | Ped / Traffic Caps | Draw-Call Budget |
|---|---:|---|---|---|---|---|---|---:|
| **Low / SoftGL** | 1.0× | Off | Off / Off | Off / Off | Off / Off / Off | 1 / 1 | 26 / 18 | 350 |
| **Medium** | 1.5× | 3×1024 | 0.5× (3) / 0.5× (10) | 0.5× / 12 steps | Off / Off / 5-tap | 1 / 2 | 56 / 26 | 700 |
| **High** | 2.0× | 3×2048 PCSS | 0.75× (4) / 0.5× (16) | 0.5× / 18 steps | On / 6-tap / 7-tap | 2 / 3 | 96 / 34 | 950 |
| **Ultra** | 2.0× | 3×4096 PCSS | 1.0× (5) / 0.75× (24) | 0.75× / 24 steps | On / 8-tap / 9-tap | 3 / 4 | 120 / 40 | 1,250 |

---

## 11. Character Locomotion Kinematics, Rig Animation & Camera Occlusion

**Key Files:** `src/game/render/locomotionKinematics.ts` (628 LOC), `src/game/render/characterRig.ts` (1,054 LOC), `src/game/render/viceCamera.ts` (391 LOC), `src/game/render/cameraOcclusion.ts` (809 LOC).

### 3-Layer Humanoid Animation Architecture (`characterRig.ts`, `locomotionKinematics.ts`)
Drives both skinned GLB `AnimationMixer` clips (with velocity-matched `timeScale` to eliminate foot sliding) and procedural 7.5-heads anatomical rigs:
- **Layer 0 (Lower Body & Analytical 2-Bone Leg IK):** 7-state gait machine (`idle → start → walk → jog → sprint → stop` + `turn_in_place`), stride-length matched phase integration, forward/strafe velocity decomposition, terrain slope pelvis drop, and exact 2-bone analytical leg IK (`L1 = 5.35`, `L2 = 5.24` wu).
- **Layer 1 (Spine Dynamics, Breathing & Look-At):** Acceleration pitch lean, cornering bank roll, pelvis/shoulder counter-twist, ambient breathing cycle, and anatomically clamped head/eye look-at with shoulder lead.
- **Layer 2 (Additive Upper-Body Combat & Weapon Kinematics):** Weapon-specific stances (one-handed pistol vs two-handed SMG/shotgun low-ready & aim), spring-damped recoil kickback, pistol/SMG slide blowback (`slideBlowback`), shotgun pump-action forend cycle (`0.06–0.28 s`), 0.24 s equip draw dip, 55 ms 3D muzzle flash scaling, melee swing-arc ribbon opacity, umbrella hold, police call, and 5 pedestrian idle/social styles (`breathe`, `chat_nod`, `vendor_wave`, `bus_wait`, `look_around`).

### Third-Person Camera & Occlusion Evasion (`viceCamera.ts`, `cameraOcclusion.ts`)
- **4 Camera Presets:** `chase_close` ("Vice Chase", calibrated so Kai's 26.5 wu rig frames at ~42% screen height), `chase_far`, `cinematic_low`, and `tactical_high`, plus configurable Left / Center / Right shoulder offset (`±9.5 wu`).
- **3D Occlusion Solver:** Casts rays from camera to player against building AABBs, 3D vehicle OBBs, and cylindrical street props (lamps/palms); applies smooth lift/slide/pullback avoidance while keeping minimum ground clearance (`12 wu` above bridges/terrain).
- **GPU Screen-Door Dither Fade:** Props and vehicles that still intrude between lens and player fade cleanly via an injected 4×4 Bayer screen-door dither-clip shader (`patchCameraDitherFade`) rather than hard popping or blocking visibility.

---

## 12. Procedural Audio & Adaptive Soundtrack Engine

**Key File:** `src/game/audio.ts` (915 LOC), `public/audio/manifest.json`.

- **Hybrid `.ogg` + Procedural Web Audio Synthesis:** Probes `./audio/manifest.json` once at startup (preventing console 404 spam when external audio packs aren't bundled) and seamlessly synthesizes all SFX, rain beds, district ambient drones, and FM radio music grooves using Web Audio oscillators, biquad filters, and noise buffers.
- **3-Layer Adaptive Music System (`ADAPTIVE_LAYER_GAINS`):** Continuously crossfades `calm`, `tension`, and `chase` stems based on `computeMusicIntensity()` (wanted stars, active boss, stealth alert level, nearby hostiles, or high-speed race/chase objectives).
- **4 Per-District Ambience Profiles:** Distinct filter frequencies and sub-bass drones for Harbour Row (`310 Hz / 68 Hz`), Old Town (`720 Hz / 110 Hz`), Film Street (`1220 Hz / 120 Hz`), and Marina Hills (`460 Hz / 82 Hz`).
- **4 FM Radio Stations:** Radio Marina 98.4, Film Street FM 101.2, Harbour Bass 93.6, and Radio Off.
- **2D Positional Spatialization (`computeSpatialMix`):** Distance roll-off (`(1 - d / 940)^1.55`) and stereo panning (`[-1, +1]`) relative to the player/camera listener position.

---

## 13. Critical Engineering Audit: Real Logic Gaps, Bugs & Prioritized Recommendations

Every finding below was verified directly against the current source code with exact file paths and line numbers.

### High-Priority Gameplay Logic Gaps

#### 1. Vehicles Cannot Be Shot, Exploded, or Destroyed (`cruiser_destroyed` Is Dead Code)
- **Evidence:**
  - `src/game/systems/vehiclePhysics.ts:751`: Crash damage clamps vehicle HP via `v.hp = Math.max(10, v.hp - intensity * 9);` — **vehicle HP can never reach `0`**.
  - `src/game/systems/combat.ts:363–420` & `475–520`: Neither `updateBullets()` nor `updateThrownAndFire()` checks intersections against `vehicles[]`, so bullets, grenades, and Molotovs pass straight through cars without dealing damage or popping tyres.
  - `src/game/systems/policeRules.ts`: Defines the `cruiser_destroyed` felony (`minStar: 3`, `maxStar: 5`, `severityPoints: 70`, and a 4★/5★ threshold on `cruisersDestroyed`), yet a codebase-wide search confirms `reportCrime('cruiser_destroyed', ...)` is **never invoked anywhere at runtime**.
- **Recommendation:** Pass `vehicles[]` into `CombatSystem.updateBullets()` and `detonateExplosion()`, allow gunfire/explosives/severe crashes to reduce `v.hp` to `0`, add a smoking → burning → detonation state (`hp <= 25%` engine fire, `0` → explosion + wreck), allow aimed shots at tyres to set `v.tiresPopped = true`, and emit `reportCrime('cruiser_destroyed', ...)` when a police vehicle explodes.

#### 2. Public Gunfire Police Sight Check Skips Patrolling Police Cruisers
- **Evidence:** `src/game/systems/combat.ts:147–149` computes `policeNearby` solely by scanning foot officers (`npcs.some(n => n.role === 'police' && dist < 340)`), and passes that boolean explicitly to `hooks.onReportCrime('gunfire_public', ..., policeNearby)`. Because an explicit boolean is passed, it bypasses `MarinaEngine.reportCrime()`'s fallback cruiser scan (`src/game/engine.ts:1969–1975`). As a result, firing a gun directly in front of a patrolling police cruiser with no foot cop outside relies on civilian witnesses rather than the cruiser itself.
- **Recommendation:** Pass `undefined` for `explicitPoliceOnScene` from `combat.ts` (or include `vehicles` in the check) so `MarinaEngine.reportCrime()` consistently checks both foot officers and police cruisers with full building LOS.

#### 3. Weapon `ammoPerClip` Is Defined But Never Enforced (Infinite Ammo / No Reload)
- **Evidence:** `src/game/worldData.ts:138–218` defines `ammoPerClip` for every firearm and throwable (Pistol `12`, SMG `30`, Shotgun `6`, Molotov `4`, Grenade `4`), yet `combat.ts` and `engine.ts` never track magazine count, reserve ammo, or reload timers. Players have infinite grenades, Molotovs, and bullets once unlocked.
- **Recommendation:** Add `ammoInClip` / `reserveAmmo` / `reloadTimer` to `PlayerState`, add an ammo purchase option at Harbour Armaments (and ammo drops from defeated enemies), and enforce magazine reload pauses (`R` key or auto-reload on empty) so weapon choice and economy carry real tactical weight.

### Medium-Priority Physics & AI Logic Gaps

#### 4. Vehicle-to-Vehicle Collision Uses a Single Fixed Circle (`minDist = 36 wu`)
- **Evidence:** `src/game/systems/vehiclePhysics.ts:226` resolves every vehicle-to-vehicle pair with `const minDist = 36;` regardless of vehicle geometry (`scooter` is `16 × 34 wu`, whereas `gold_truck` is `40 × 84 wu` and `armoured_van` is `38 × 74 wu`). Consequently, scooters collide with invisible air well outside their fenders, while trucks and vans clip deeply nose-to-tail into other cars before separating.
- **Recommendation:** Replace the fixed circle with a fast 2D SAT Oriented Bounding Box (OBB) or dual-circle capsule (front + rear axle circles derived from `spec.width` and `spec.length`), reusing the OBB math already implemented in `cameraOcclusion.ts`.

#### 5. Police Roadblock Centerline Offset Drift on Widened Arterial Avenues
- **Evidence:** `src/game/systems/trafficGraph.ts:130` dynamically scales `laneOffset` up to `44 wu` (`roadWidth * 0.235`) on broadened avenues, whereas `findRoadblockSiteAhead()` (`trafficGraph.ts:334–337`) shifts back to road center using the hardcoded constant `LANE_OFFSET = 24`. On wide multi-lane avenues, spawned barricades and spike strips sit up to **~20 wu off-center**, leaving an open gap along one side of the road.
- **Recommendation:** Store each edge's actual `laneOffset` on `TrafficEdge` (or read road width at edge build time) and subtract `edge.laneOffset` inside `findRoadblockSiteAhead()`.

#### 6. No Stamina System or Sprint Fatigue (Minor Balance Note)
- **Evidence:** `src/game/engine.ts:1624` allows infinite sprinting whenever `sprint` is held and `!isAiming`. While fun for arcade flow, unlimited sprint makes outrunning 1★ foot officers effortless without needing dodge rolls or vehicle escapes.
- **Recommendation:** Optional — introduce a regenerating stamina bar (or subtle speed taper after sustained sprinting) paired with a short sprint burst to reward tactical use of dodge rolls and vehicles.

### Low-Priority Performance & Scalability Observations

#### 7. `O(N²)` Pairwise Loops in Vehicle Physics & Panic Propagation
- **Evidence:** `vehiclePhysics.ts:219` (all-pairs vehicle collision) and `worldSimulation.ts:341` (panicked-to-calm pedestrian panic wave) iterate `O(N²)` over active arrays. At current caps (≤40 traffic, ≤120 peds on Ultra), CPU cost stays under ~0.3 ms, but raising caps further (e.g., 200+ entities in stress scenarios) will scale quadratically.
- **Recommendation:** Add a lightweight dynamic `SpatialHashGrid` rebuilt once per tick for NPCs and vehicles if entity budgets ever increase beyond current Ultra caps.

#### 8. Per-Tick `Array.includes` Scan on Collectibles
- **Evidence:** `src/game/engine.ts:1802–1804` loops all `FILM_REELS` every 60 Hz tick using `this.save.collectedReels.includes(reel.id)`. Trivial at current reel counts, but maintaining a cached `Set<string>` synced on save changes avoids repeated linear lookups.

---

### Overall Engineering Assessment

| Dimension | Rating | Summary |
|---|---|---|
| **Determinism & Testability** | **9.5 / 10** | Zero `Math.random()`, fixed-timestep loop, 240 passing tests across 31 suites, full headless benchmark harness. |
| **World & Rendering Engineering** | **9.0 / 10** | Unified analytical terrain + 10 bridges, 6×6 chunk HLOD streaming, 5-stage WebGL2 PBR/post-FX pipeline with clean Software-GL degradation. |
| **Police, AI & Living World** | **8.5 / 10** | Authentic GTA-style 12-crime penal code, LOS vision cones, 24h Madras schedules, 3-tier AI LOD, zero-alloc A*, multi-phase bosses. |
| **Vehicle & Combat Depth** | **7.5 / 10** | Strong tyre/drift/suspension kinematics and 7-weapon arsenal, held back primarily by missing vehicle destruction (`hp` floor = 10), no bullet-vs-vehicle hits, fixed-radius car collisions, and unenforced weapon ammo. |

Addressing **Findings #1–#5** (destructible/shootable vehicles + `cruiser_destroyed`, cruiser gunfire sight, magazine/ammo economy, OBB/capsule vehicle collisions, and dynamic roadblock lane offset) will close the last structural gaps between Marina Nights' already impressive open-world simulation and full AAA GTA-caliber gameplay fidelity.
