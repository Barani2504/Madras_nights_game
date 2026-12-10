# Marina Nights (1987 Madras) — Physically Based Lighting, Sky & Monsoon Architecture

## 1. Astronomical Solar & Lunar Rig (`/src/game/render/solarPosition.ts`)

- **Geographic Coordinates**: Madras (Chennai), India — `13.0827° N, 80.2707° E`, IST (`UTC +5:30`), default `Day 288` (15 October 1987, Northeast Monsoon).
- **World Orientation**: `+X = East` (Bay of Bengal sunrise), `-X = West` (inland sunset), `+Z = South` (Marina sea), `-Z = North` (George Town), `+Y = Up`.
- **Natural Kelvin Colour Temperature**:
  - Civil twilight / sunrise / sunset (`0°..8°`): `2100 K – 3400 K` warm amber-gold
  - Midday tropical sun (`> 35°`): `5600 K – 5900 K` crisp daylight
  - Monsoon overcast (`drizzle` / `heavy_monsoon`): `7000 K` diffused cool sky
  - Night (`< -4°`): `8500 K` cool lunar silver-blue

## 2. Physical Sky, Cloud Deck & Dynamic PMREM IBL (`/src/game/render/skyAtmosphere.ts`)

- Powered by Three.js's Preetham/Hosek-Wilkie `Sky` shader driven by the live NOAA sun vector, with weather-modulated turbidity, Rayleigh, and Mie scattering.
- Layered drifting Northeast Monsoon cloud canopy + deterministic 520-star night sky + moon disc.
- Regenerates the PMREM image-based lighting (IBL) reflection environment periodically (~every 12–15 in-game minutes) on GPU presets (`Medium+`), keeping clearcoat Ambassador paint and wet roads reflecting the actual sky without per-frame stalls.

## 3. AgX Tone Mapping, Monsoon Wetness & Bay of Bengal Ocean (`/src/game/render/waterMonsoon.ts`)

- **Tone Mapping**: `THREE.AgXToneMapping` with smooth eye-adaptation exposure damping preserves vibrant 1987 neon signage, sodium streetlights, and headlight beams without clipping highlights or crushing shadows.
- **Wet-Surface PBR**: During `drizzle` and `heavy_monsoon`, road roughness smoothly drops (`0.69 → 0.28`) while `envMapIntensity` rises so wet asphalt reflects neon signs, sodium lamps, and car headlights.
- **Monsoon Lightning**: Deterministic double-stroke lightning flashes illuminate the hemisphere and key directional light during `heavy_monsoon` storms, strictly disabled when `reducedFlashing` is enabled.
- **Bay of Bengal Ocean**: Subdivided Gerstner-wave coastal ocean with shoreline foam whitecaps and depth/time-of-day colour shifts, synchronized with speedboat buoyancy via `evaluateGerstnerWave()`.

## 4. Quality Presets & Software WebGL Safety (`/src/game/render/qualityPresets.ts`)

| Preset | Pixel Ratio Cap | Shadow Map | Bloom | Max Dynamic Lights | Dynamic Sky IBL |
| --- | --- | --- | --- | --- | --- |
| `low` | `1.0×` | Off | Off | `4` | Off |
| `medium` | `1.5×` | `2048×2048` | On (`0.85×`) | `6` | On |
| `high` | `2.0×` | `2048×2048` | On (`1.0×`) | `8` | On |
| `ultra` | `2.0×` | `4096×4096` | On (`1.12×`) | `10` | On |

Press **`F3`** in-game to inspect live FPS, frame time, draw calls, triangle count, estimated VRAM, active lights, solar altitude/azimuth, Kelvin colour temperature, and metric world coordinates.
