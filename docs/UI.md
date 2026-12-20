# Marina Nights — Greater Chennai HUD, Menus & Accessibility Guide

## 1. GTA-Inspired Greater Chennai HUD Architecture

- **Throttled State Snapshot (`12.5 Hz`)**: Simulation runs on a fixed `60 Hz` accumulator while React HUD snapshots emit at `12.5 Hz`, avoiding per-frame React reconciliations over WebGL.
- **Unified Rotating Circular Radar (`/src/components/Radar.tsx`)**:
  - Single canonical `macroScale` projection (`computeRadarTransform` / `projectCorePointToRadar`) drives both the vector map `<canvas>` and SVG overlays with consistent speed-responsive zoom across all 4 cardinal directions.
  - Shows active Greater Chennai roads, coastline, rotating North (`N`) rim indicator, player arrow, police search perimeter, mission waypoint pin, and live blips (`police`, `enemy`, `vehicle`, `hideout`, `ally`, `target`, `reel`).
- **Interactive Radial Weapon Wheel (`/src/components/WeaponWheel.tsx`)**:
  - Toggle with **`Tab`** (automatically suppressed while shops/modals are open via `disableShortcuts`); supports click, hover/pointer-drag, and touch release-to-select with unique short labels and `0.25×` GTA-style slow motion.
- **Bilingual District Reveal Banner (`/src/components/DistrictBanner.tsx`)**:
  - Displays Greater Chennai district transitions with bold English display type and matching Tamil script subtitles.
- **Interactive Map & Pause Menu (`/src/components/RealChennaiMap.tsx`, `/src/components/PauseModal.tsx`)**:
  - Smooth native `{ passive: false }` wheel zoom, clamped panning inside Greater Chennai bounds + coastal margin, dynamic metadata-driven labels, memoized station search, and synced waypoint pins.
- **Combat & Vital Feedback (`/src/components/GameHud.tsx`)**:
  - Animated rupee counter, subtle low-health/impact crimson vignette (zero `backdrop-filter`), and live `F3` 3D telemetry overlay (`/src/components/DebugOverlay.tsx`).

## 2. Accessibility Checklist

- [x] **Zero `backdrop-filter` / `backdrop-blur` over WebGL**: Solid/translucent dark `#050c14` surfaces prevent software-WebGL and mobile stalls.
- [x] **Zero Pulsating Status Dots**: Clean static iconography and typography throughout HUD and menus.
- [x] **Colour-Blind Safe Blips & Palettes**: Distinct geometric shapes plus Deuteranopia / Protanopia / Tritanopia palettes.
- [x] **Reduced Flashing (`settings.reducedFlashing`)**: Disables monsoon lightning flashes, police siren strobing, neon flicker, and impact border flashes.
- [x] **Reduced Motion (`settings.screenShake === false`)**: Locks dynamic speed-FOV boosts and disables camera jitter/shake.
- [x] **Subtitles & Localization**: Configurable subtitle size, typewriter speed, and English / Tamil UI translations.
- [x] **Keyboard, Mouse, Gamepad & Touch**: Remappable controls and automatic touch overlay that cleanly releases stuck inputs on unmount or vehicle switch.
- [x] **Safe Mode Recovery (`ErrorBoundary.tsx`)**: Resets `qualityPreset: 'low'`, `crtScanlines: false`, and `graphicsEffects: {}` so a crashing GPU pass cannot cause a reload loop.
