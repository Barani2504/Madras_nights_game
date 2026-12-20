# Marina Nights — Greater Chennai Scale & Coordinate Contract

## 1. Coordinate Spaces & Metric Mapping

Marina Nights simulates **Contemporary Realistic Greater Chennai** (`443.94 km²` real OpenStreetMap geodata, Indian Left-Hand Traffic).

| Space | Units per Metre | Purpose |
| --- | --- | --- |
| **Real Metric (`1 wu = 1 m`)** | `1.0 wu/m` | Target canonical contract for GLB assets (`public/models/custom/`), vehicle physics specs, character heights, and UI metric displays (`m`, `km`, `km/h`). |
| **Greater Chennai Macro World** | `1.35 wu/m` | Active 3D OSM city geometry (`public/geo/*.bin`), roads, railways, Cooum/Adyar rivers, Marina coast, and `ChennaiPlayableController`. |
| **Legacy Core Sim Compatibility** | `13.5 wu/m` (`10×` macro) | Internal 2D simulation modules (`worldData.ts`, `combat.ts`, `vehiclePhysics.ts`, `trafficGraph.ts`). Bridge helpers `coreToMacroWorld()` / `macroToCoreWorld()` and `CORE_TO_MACRO_SCALE = 0.1` (`src/game/render/chennaiMap2D.ts`) keep Radar, HUD, and gameplay coordinates locked together. |

### Key Contemporary Chennai Dimensions (Metres)

| Entity | Real-World Reference | Dimensions |
| --- | --- | --- |
| Player / Pedestrian / Police | Humanoid Rig (`char_*`) | `1.74 m` tall (`2.10 m` doorway clearance) |
| Standard Storey Height | Mid-rise / Shophouse | `3.2 m` per floor |
| `veh_porsche_992` | GT Sports Coupe | `4.57 m × 1.90 m × 1.28 m` |
| `veh_alfa_stradale` | Classic Coupe | `4.00 m × 1.71 m × 1.00 m` |
| `veh_police_cruiser` | TN Police Patrol SUV/Sedan | `4.46 m × 1.80 m × 1.62 m` |
| `veh_tuktuk` | Chennai Auto-Rickshaw | `2.65 m × 1.32 m × 1.72 m` |
| `veh_city_car_1..4` | Contemporary Hatch / Sedan / Taxi | `3.95–4.45 m × 1.70–1.78 m` |
| `veh_nmax_scooter` / Motorbikes | Urban Commuter / Cruiser | `1.95–2.20 m × 0.76–0.85 m` |
| `env_electric_train` / `loco` / `coach` | Chennai Suburban / MRTS | Broad-gauge rolling stock |

## 2. GLB Asset Budget & Strict CI Gate (`tools/ci_inspect_glbs.mjs`)

- Every custom asset in `public/models/custom/` is verified by `node tools/ci_inspect_glbs.mjs --strict` against:
  - Zero NaN/Inf vertices and strict SHA-256 manifest integrity
  - Category triangle and file-size budgets
  - **Monotonic LODs**: `lod1` must never exceed `lod0` in triangles or significantly exceed `lod0` in file size
  - **Topology & non-manifold ceilings** (tightened for repaired assets)
- Note: Source files inside `3d models/` are stored via Git LFS pointers in shallow clones; `tools/process_3d_models.py` explicitly guards against pointer files and aborts with a clear message instead of crashing with `Invalid GLB header`.

## 3. Astronomical Sky, Tone Mapping & Performance Guardrails

- **Location**: Greater Chennai (`13.0827° N, 80.2707° E`, IST `UTC+5:30`).
- **Tone Mapping**: `THREE.AgXToneMapping` (`threeRenderer.ts`) with smooth eye-adaptation exposure.
- **Offline PWA**: All geometry, audio, and models are served locally with zero external runtime URLs. Workbox caches up to `240` GLB entries so all custom & core assets remain available offline.
