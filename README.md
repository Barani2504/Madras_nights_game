# Marina Nights (1987 Madras)

Open-world 3D coastal crime game set in 1987 Madras (Chennai), built with React 19, TypeScript, Vite, and Three.js (`0.187`), with a 2D PixiJS/Canvas2D fallback.

## 3D GLB Asset Pipeline

Marina Nights runs 100% offline using high-detail procedural 1987 Madras characters and vehicles, and automatically upgrades any asset to an exported `.glb` (with LOD0/LOD1/LOD2) when placed in `/public/models/` and enabled in `/public/models/manifest.json`.

### 1. Where to Drop GLB Files
Place your glTF 2.0 binary files in `/public/models/` (or export them directly using Blender 4.x via `blender --background --python tools/blender/build_assets.py`):

```
public/models/
├── manifest.json
├── char_kai.glb (+ _lod1.glb, _lod2.glb)
├── char_madras_citizen.glb
├── char_tn_police.glb
├── vehicle_ambassador_1987.glb
├── vehicle_padmini_1987.glb
├── vehicle_maruti800_1987.glb
├── vehicle_bajaj_auto_1987.glb
├── vehicle_chetak_scooter_1987.glb
├── vehicle_enfield_bullet_1987.glb
├── vehicle_contessa_1987.glb
├── vehicle_police_jeep_1987.glb
├── vehicle_mtc_bus_1987.glb
└── vehicle_tata_lorry_1987.glb
```

Then set `"available": true` on each exported entry in `/public/models/manifest.json`. Entries left `"available": false` are skipped with zero network 404 requests and transparently use the procedural fallback.

### 2. Scale & Orientation Contract (`docs/SCALE_CONTRACT.md`)
- **World Scale:** `1.0 meter = 13.5 world units` (`manifest.json` applies `"scale": 13.5` automatically, so author your Blender/glTF assets in **1:1 real-world meters**).
  - Adult character height: `~1.74 m` (`23.5 wu`), 7.5-heads anatomical proportion.
  - Hindustan Ambassador: `4.32 m × 1.68 m × 1.60 m`.
  - Bajaj RE Auto-Rickshaw: `2.63 m × 1.30 m × 1.71 m`.
- **Orientation:** **Y-up, `+Z` forward, ground-pivoted at `y = 0`** (standard glTF 2.0 convention). `ModelRegistry` automatically rotates GLB clones onto Marina Nights' internal `+X` forward entity axis.

### 3. Node & Material Naming Rules
When a GLB loads, `ModelRegistry.resolveSync()` removes procedural geometry while preserving gameplay attachments (`contact_shadow`, `gameplay_ring`, `weapon_socket`, `umbrella_group`, `headlight_cones`, `siren_lightbar`, `boat_wake`, `body_pivot`).

**Vehicles:**
- Wheels (auto-reparented to spin & steer while `body_pivot` handles suspension pitch/roll): `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR` (or `wheel_front*` / `wheel_rear*`).
- Lights (auto-bound to dynamic emissive controllers): nodes/meshes containing `headlight`, `brakelight` (or `taillight`), `indicator` (or `blinker`).
- Glass (auto-upgraded to translucent reflective clearcoat glass): nodes containing `glass`, `windshield`, or `window`.
- Paint/Chassis: nodes containing `body`, `chassis`, or `paint`.

**Characters (Skinned GLB):**
- Cloned per instance via `SkeletonUtils.clone()` with an independent `THREE.AnimationMixer`.
- Recommended animation clip names (matched case-insensitively): `idle`, `walk`, `run`, `drive_sit`, `aim`, `punch`, `fall`. Playback speed (`timeScale`) is matched to actual movement speed to prevent foot sliding.
- Outfit material slots tinted deterministically per NPC: materials containing `shirt`/`top`/`kurta`/`blouse`, `pants`/`lungi`/`veshti`/`saree`/`trouser`, `skin`/`face`, and `hair`.
- Weapon socket bone/node: `hand_R`, `RightHand`, or `weapon_socket`.

### 4. Triangle & LOD Budgets
- **Characters:** LOD0 `~2,500 tris` (`0 m`), LOD1 `~1,200 tris` (`~20 m`), LOD2 `~500 tris` (`~44 m`).
- **Vehicles:** LOD0 `~12,000 tris` (`0 m`), LOD1 `~5,000 tris` (`~28 m`), LOD2 `~1,800 tris` (`~62 m`).
