# Marina Nights — Greater Chennai Physically Based Lighting, Sky & Monsoon Architecture

## 1. Astronomical Solar & Lunar Rig (`/src/game/render/solarPosition.ts`)

- **Geographic Coordinates**: Greater Chennai, India — `13.0827° N, 80.2707° E`, IST (`UTC +5:30`), Northeast Monsoon season (`Day 288`).
- **World Orientation**: `+X = East` (Bay of Bengal sunrise), `-X = West` (inland sunset), `+Z = South` (Marina coast), `-Z = North` (George Town / Royapuram), `+Y = Up`.
- **Natural Kelvin Colour Temperature**:
  - Civil twilight / sunrise / sunset (`0°..8°`): `2100 K – 3400 K` warm amber-gold
  - Midday tropical sun (`> 35°`): `5600 K – 5900 K` crisp daylight
  - Monsoon overcast (`drizzle` / `heavy_monsoon`): `7000 K` diffused cool sky
  - Night (`< -4°`): `8500 K` cool lunar silver-blue

## 2. Physical Sky, Cloud Deck & Dynamic PMREM IBL (`/src/game/render/skyAtmosphere.ts`)

- Powered by Three.js's Preetham/Hosek-Wilkie `Sky` shader driven by the live NOAA sun vector, with weather-modulated turbidity, Rayleigh, and Mie scattering.
- Layered drifting Northeast Monsoon cloud canopy + deterministic 520-star night sky + moon disc.
- Regenerates the PMREM image-based lighting (IBL) reflection environment periodically on GPU presets (`Medium+`), keeping clearcoat vehicle paint and wet Chennai asphalt reflecting the actual sky without per-frame stalls.

## 3. AgX Tone Mapping, Ordered Post-FX & Monsoon Wetness

- **Active Tone Mapper**: `THREE.AgXToneMapping` (`threeRenderer.ts:499`, initial exposure `1.06`) with clamped dynamic eye-adaptation exposure preserves bright headlights, neon signage, and tropical sky highlights without crushing night streets.
- **Ordered Post-FX Pipeline**:
  1. Depth/Normal pre-pass & 3-cascade texel-snapped CSM shadows
  2. Opaque/Instanced world + physical sky + animated Bay of Bengal ocean
  3. Sorted transparent glass, decals, and rain/mist particles
  4. Optional GPU passes: Stage 2 GTAO & Wet SSR (`stage2PostFx.ts`), Stage 3 Volumetric Fog/God-Rays (`stage3AtmospherePostFx.ts`), HDR Bloom, Stage 5 Filmic Camera (`stage5FilmicPostFx.ts`)
  5. Single `AgX` tone mapper + `modernPostFx.ts` display-space grading/FXAA/grain
- **Wet-Surface PBR**: During `drizzle` and `heavy_monsoon`, road roughness smoothly drops (`0.69 -> 0.28`) while `envMapIntensity` rises so wet asphalt reflects streetlights, storefronts, and headlights.
- **Monsoon Lightning**: Deterministic double-stroke lightning flashes illuminate the hemisphere and key directional light during `heavy_monsoon`, strictly disabled when `reducedFlashing` is enabled.

## 4. Quality Presets & Software WebGL Safety (`/src/game/render/qualityPresets.ts`)

| Preset | Pixel Ratio Cap | Shadow Map | Bloom | Max Dynamic Lights | Dynamic Sky IBL |
| --- | --- | --- | --- | --- | --- |
| `low` | `1.0×` | Off | Off | `4` | Off |
| `medium` | `1.5×` | `2048×2048` | On (`0.85×`) | `6` | On |
| `high` | `2.0×` | `2048×2048` | On (`1.0×`) | `8` | On |
| `ultra` | `2.0×` | `4096×4096` | On (`1.12×`) | `10` | On |

Press **`F3`** in-game to inspect live FPS, frame time, draw calls, triangle count, estimated VRAM, active lights, solar altitude/azimuth, Kelvin colour temperature, and metric world coordinates.
