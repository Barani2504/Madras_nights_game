# Marina Nights (1987 Madras) — HUD, Menus & Accessibility Guide

## 1. GTA-Inspired 1987 Madras HUD Architecture

- **Throttled State Snapshot (`12.5 Hz`)**: Simulation runs on a fixed `60 Hz` accumulator while React HUD snapshots emit at `12.5 Hz`, avoiding per-frame React reconciliations over WebGL.
- **Rotating Circular Radar (`/src/components/Radar.tsx`)**:
  - Camera-aligned rotating map showing roads, buildings, coastline, speed-responsive zoom, rotating North (`N`) indicator, edge-clamped waypoint arrow with metric distance (`m` / `km`), and curved GTA-style Health & Armour rim arcs.
- **Interactive Radial Weapon Wheel (`/src/components/WeaponWheel.tsx`)**:
  - Toggle with **`Tab`** (or HUD weapon button); smoothly engages `0.25×` GTA-style slow-motion while open (`engine.setWeaponWheelOpen(true)`).
- **Bilingual District Reveal Banner (`/src/components/DistrictBanner.tsx`)**:
  - Displays 1987 Madras district transitions with bold English display type and matching Tamil script subtitles (*Harbour Row*, *Old Town*, *Film Street*, *Marina Hills*).
- **Combat & Vital Feedback (`/src/components/GameHud.tsx`)**:
  - Animated ticking rupee counter with gain/loss flash, subtle low-health & impact crimson edge vignette (no `backdrop-filter`), and live `F3` 3D telemetry overlay (`/src/components/DebugOverlay.tsx`).

## 2. Accessibility Checklist

- [x] **Zero `backdrop-filter` / `backdrop-blur` over WebGL**: All HUD cards use clean solid/translucent dark `#050c14` surfaces so GPU and software-WebGL frames never stall.
- [x] **Zero Pulsating Status Dots**: Clean static iconography and typography throughout HUD and menus.
- [x] **Colour-Blind Safe Blips & Palettes**: Radar blips use distinct geometric shapes (triangles for hostiles, diamonds for mission targets, circles for vehicles/shops) alongside selectable Deuteranopia / Protanopia / Tritanopia palettes.
- [x] **Reduced Flashing (`settings.reducedFlashing`)**: Disables monsoon storm lightning flashes, police siren strobing, neon flicker, and impact border flashes.
- [x] **Reduced Motion (`settings.screenShake === false`)**: Locks dynamic speed-FOV boosts and disables organic road/footstep camera jitter and impact shake.
- [x] **Subtitles & Localization**: Configurable subtitle size (`normal` / `large`), typewriter text speed, and English / Tamil UI translations.
- [x] **Full Keyboard, Mouse, Gamepad & Touch Support**: Remappable controls plus automatic touch overlay on touch devices.
