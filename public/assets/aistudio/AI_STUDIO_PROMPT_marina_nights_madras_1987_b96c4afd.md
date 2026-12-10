# Google AI Studio prompts — Marina Nights → Madras 1987, Vice City / GTA-style 3D

## How to use these (read first)

1. Open Google AI Studio → **Build** mode. Upload your project (zip, or paste the report/source files).
2. Paste **PART A (Master Brief)** first. Wait for the reply (it should only confirm understanding and list assumptions).
3. Then paste **PHASE 1, 2, 3, 4, 5 one at a time**. Do not combine them. After each phase, run `npm run lint && npm test && npm run build` and only continue when all pass.
4. If a phase is too large for one reply, paste: `Continue this phase from where you stopped. Output only files not yet delivered.`

Why phases: the project is about 31,000 lines. One giant "make it GTA" prompt makes the model rewrite everything, break the 73 tests and drop features.

Honest expectation: in a browser (Three.js), Vice City / GTA IV-class visuals are realistic (PBR, real sun, shadows, bloom, good models). GTA V-class (dense photogrammetry, ray-traced lighting) needs a native engine such as Unreal or Unity. These prompts push the browser version as far as it can go.

---

## PART A — Master Brief (paste first)

```text
You are a senior real-time graphics + gameplay engineer. You are upgrading an existing, working browser game called "Marina Nights" (React 19, TypeScript, Vite, Tailwind v4, Three.js 0.187, PixiJS v8, Canvas2D fallback, Vitest). Do NOT rewrite it from scratch. Evolve it in phases and keep every phase compiling, tested and playable.

GOAL
Turn it into a believable open-world crime game set in MADRAS (today's Chennai), India, in 1987, with Grand Theft Auto: Vice City / GTA IV-style presentation: real-world-scale streets and buildings, natural physically based lighting, proper 3D models and materials, fluid character/vehicle animation, and a polished 1980s-crime-game UI. The in-game name of the city stays "Marina Coast", but its geography, scale, architecture and street life must be Madras-accurate.

WHAT EXISTS TODAY (measured from the code - treat as ground truth)
- Renderers: ThreeRenderer (default, src/game/render/threeRenderer.ts, 1974 lines), PixiRenderer (2.5D fallback), Canvas2DRenderer (last fallback), shared depth25d.ts, viceCamera.ts (chase camera with building occlusion), threeModels.ts (procedural vehicles/characters/props), threeMaterials.ts (procedural PBR textures).
- Map: src/game/data/marinaMap.json, 5600 x 4160 world units, 67 axis-aligned rectangular buildings, 16 roads, 40 landmarks, 82 streetlamps, 22 palms, 4 districts (old_town, harbour_row, film_street, marina_hills). The sea is at the SOUTH edge (seaStartY 3420).
- SCALE PROBLEM: 1 world unit is roughly 1/13.5 m (the sedan is 58 units long, about 4.3 m). So the whole city is only about 415 m x 308 m (0.13 km2). Buildings are median 400 x 161 units (about 30 x 12 m), minimum 152 x 101, maximum 540 x 328. Every building is ONE BoxGeometry plus a 22-unit podium; height = 82 + heightOffset * 4.6 units (about 10-16 m). Roads are 96-132 units (7-10 m wide). Everything is a toy-sized box city. Real Madras arterials are 25-30 m wide, a beach is 300 m wide, and real buildings have wildly varying footprints, storeys and roof shapes.
- LIGHTING TODAY: ACESFilmic tone mapping (exposure 1.08), one orthographic shadow-casting DirectionalLight (2048 map, +-420 units), one HemisphereLight, one rim light, max 6 PointLights, FogExp2, a 1024x512 canvas sky dome, RoomEnvironment IBL, UnrealBloomPass. The sun arc is a simple sin/cos of clockHours, not a real solar position.
- MODELS TODAY: all procedural, in code. Vehicles about 500-1,070 triangles, characters built from capsules (about 1,846 tris). No skeletal animation. No external asset loading pipeline.
- UI TODAY: React HUD (GameHud.tsx), PauseModal.tsx, ShopModal.tsx, cutscene/dialogue overlays, HUD state throttled to 12.5 Hz.
- QUALITY GATES THAT MUST STAY GREEN: `tsc --noEmit` = 0 errors; `vitest run` = all tests pass (currently 73/73 in 11 suites); production build passes; zero Math.random() in src/game (use the seeded Mulberry32 SeededRng); software-WebGL detection (isSoftwareGl) must still disable shadows/bloom safely; all GPU resources tracked and disposed (trackGeo/trackMat/dispose); save-file compatibility (v3 slots) must not break.

NON-NEGOTIABLE RULES
1. Work in PHASES. In each reply: (a) list assumptions in at most 10 bullets, (b) output COMPLETE changed files (never "..." or "rest unchanged"), (c) list every file added/changed/deleted, (d) give the exact commands to verify, (e) list what is NOT done yet. Never silently drop an existing feature, mission, landmark id, keybinding or setting.
2. Keep all mission ids, landmark ids and save fields working. If coordinates change, resolve everything through id lookups and add tests proving every mission objective is reachable.
3. Determinism: simulation code must stay deterministic (SeededRng only). Rendering may use time-based noise but not Math.random in src/game.
4. Performance budget at 1920x1080 on an integrated GPU (Apple M1 / Intel Iris Xe) at "Medium", 60 FPS target: <= 700 draw calls, <= 2.0M visible triangles, <= 450 MB VRAM, no per-frame allocations in hot paths (pool everything), no GC spikes. Provide Low / Medium / High / Ultra quality presets plus an auto-detect, and an F3 debug overlay (FPS, ms, draw calls, triangles, VRAM estimate, active lights).
5. Assets: only (a) procedurally generated in code, or (b) original/CC0 models in /public/models/*.glb loaded through a registry that ALWAYS falls back to the procedural version if a file is missing. No copyrighted Rockstar/GTA assets, logos or fonts. No real brand logos. Use fictional shop and party names.
6. Keep the Pixi and Canvas2D fallbacks working. They must read the same new map data (they may render simplified versions).
7. Prefer small, well-named modules over growing threeRenderer.ts further (split into files such as cityBuilder.ts, vehicleFactory.ts, characterRig.ts, skyAtmosphere.ts, postFx.ts).
8. Every new subsystem gets Vitest unit tests (pure math/data parts) and documentation in docs/*.md.

Reply to this message ONLY with: (1) a 10-line summary of how you understand the project, (2) the 5 riskiest things about this upgrade, (3) any questions that would block you (max 3). Do not write code yet.
```

---

## PHASE 1 — Real Madras 1987 map at real-world scale

```text
PHASE 1: REAL-WORLD SCALE AND A MADRAS-ACCURATE MAP

Step 1 - Scale contract. Introduce 1 world unit = 1 metre everywhere (physics, camera, fog, audio distances, NavGrid, spawner radii, HUD speed). Create src/game/scale.ts exporting UNITS_PER_METER = 1 and conversion helpers, and docs/SCALE_CONTRACT.md with a before/after table for EVERY constant that depended on the old ~13.5 units/m (vehicle length/width/maxSpeed/accel, pedestrian speed, bullet speed, camera distances, shadow frustum, fog density, audio attenuation, NavGrid cellSize, SpatialHashGrid cell size, mission radii and timers, tileSize). Do not scale blindly: re-derive each from real values (a car about 4.2 x 1.7 x 1.5 m, Ambassador about 4.3 m, Bajaj auto-rickshaw about 2.6 x 1.3 x 1.7 m, bus about 10.5 x 2.5 x 3.0 m, scooter about 1.8 m, person 1.65-1.75 m, lane 3.3 m, one storey about 3.2 m). Convert old units with /13.5 only where a value is purely geometric.

Step 2 - World geography. Real Madras faces the Bay of Bengal on the EAST, and Marina Beach runs North-South (about 13 km long, about 300 m wide on average, up to about 437 m). Re-orient the map so the SEA IS ON THE EAST, with sunrise over the water. Target a playable area of about 2,400 m (N-S) x 1,800 m (E-W) plus 600 m of sea and a low-detail far skyline. Layout, west to east: film/cinema district (Kodambakkam / Mount Road-style) -> a 28-32 m wide diagonal main avenue like Anna Salai (Mount Road) -> old walled-bazaar district in the north like George Town / Parry's Corner (narrow lanes 5-7 m, dense) -> a river like the Cooum with real bridges crossing to the sea -> the beach-front dual carriageway like Kamarajar Salai (about 24 m) -> promenade -> 300 m of sand with casuarinas/palms, fishing catamarans (kattumaram), lighthouse -> sea. Keep the four districts but map them: old_town = George Town bazaar, harbour_row = port / fish-market / Royapuram-style waterfront, film_street = Mount Road cinemas + studio area, marina_hills = Mylapore/Santhome-style residential with a temple tank and gopuram. Keep fictional street names; use real-feeling Tamil + English bilingual signage.

Step 3 - Building typologies with real dimensions (replace the 67 box buildings with a generated city of roughly 600-1,000 buildings). Use these footprints, heights and shares (storey = 3.2 m):
- Row shop-houses, G+1 to G+2: 5-7 m frontage x 14-22 m deep, 7-11 m tall, shared party walls forming continuous street frontages, flat terrace roofs with parapets, shopfront with rolling shutter and hand-painted signboard (about 40% of buildings).
- Mid-rise apartments / commercial blocks, G+3 to G+5: 12-25 m x 18-35 m, 12-20 m tall, balconies, chajja sunshades, window ACs (about 25%).
- Institutional Indo-Saracenic buildings (High Court / Ripon-Building / Chepauk-Palace style): 60-120 m long x 30-50 m deep, 20-40 m tall, domes, minarets, arcades, red-and-cream stucco (about 3%).
- Cinema halls: 30 x 45 m, 14-18 m tall with a huge hand-painted film hoarding (about 3%).
- Warehouses / godowns / port sheds: 30-60 x 60-120 m, 8-12 m tall, sawtooth or sheet roofs (about 8%).
- Temple complex: a gopuram tower about 35-40 m tall (Kapaleeshwarar-style), compound wall, a temple tank about 100 x 100 m (about 1-2 instances).
- Slum / informal huts near the river banks: 3-5 m wide, 3 m tall, tarpaulin and sheet roofs.
- Skyline anchor: ONE modernist tower like the LIC Building: 54 m, about 14-15 floors, the tallest building in Madras in 1987. NOTHING else taller. No glass skyscrapers, no LED screens, no malls with atria (this is 1987).
Footprints must be polygons (L-shapes, courtyards, set-backs), not only rectangles. Collision must use the polygon footprints through the existing SpatialHashGrid (update it), and NavGrid must be rebuilt for the new size (use cell size about 4 m, keep A* allocation-free).

Step 4 - Procedural city generator. Add scripts/generateMadrasMap.ts (run with tsx) that deterministically (seeded) produces src/game/data/marinaMap.v3.json from an authored district/road specification: arterial + secondary + lane road graph with real widths, sidewalks 2-3 m, medians, intersections with turn radii, lot subdivision along roads, typology assignment by district, building heights and roof types, landmark placement, streetlamp spacing (about 30-35 m), tree lines, bus stops, tea stalls, bridges. mapLoader.ts must validate v3 and still load v2 for old saves via a one-time migration. The existing 25 missions, 40 landmarks, shops, ramps (rescale to realistic stunt-ramp sizes), film reels and vehicle spawns must be re-placed by landmark id, and a test must prove every mission objective is reachable by road or on foot with a believable travel time (keep the original intended mission durations by scaling timers, not by shrinking the map).

Step 5 - Chunk streaming. With about 4 km2 of world, add 128 m chunks with three LOD levels (full geometry / simplified boxes with baked facade texture / far silhouettes), frustum + distance culling and instancing for repeated modules. Static geometry per chunk is merged; dynamic actors stay pooled. Must not hitch: build chunks incrementally over frames (max 2 ms per frame budget).

Step 6 - Period vehicles and street life (data + spawner only in this phase): Ambassador taxi (black-and-yellow), Premier Padmini, Bajaj rear-engine auto-rickshaws, Bajaj Chetak / Vespa / Lambretta scooters, Royal Enfield Bullet, TVS moped, Ashok Leyland-style city buses, Tata lorries, police jeep and Ambassador, handcarts, cycle-rickshaws and MANY bicycles. Pedestrians in lungis, sarees, shirts + trousers; vendors, tea stalls, hawkers, stray cattle at the side of the road, crowds on the beach in the evening.

Deliver: all new/changed files, tests (scale contract, building size distribution: assert median frontage, heights, that no building is under 4 m or over 120 m except the skyline anchor; polygon collision; NavGrid connectivity; mission reachability; v2->v3 migration), and docs. The game must still run with the CURRENT models (they will look small/wrong until Phase 2: that is expected, but scale them correctly via the new contract).
```

---

## PHASE 2 — Proper 3D models, Blender pipeline, materials and blending

```text
PHASE 2: 3D MODEL PIPELINE (BLENDER-GRADE) AND MATERIALS

Goal: replace capsule/box art with properly modelled, UV-mapped, PBR-textured models that look correct at 1 unit = 1 m.

1. ModelRegistry (src/game/render/models/modelRegistry.ts): loads /public/models/manifest.json; for each asset id tries GLB (GLTFLoader + MeshoptDecoder, optional DRACO/KTX2) and ALWAYS falls back to the procedural generator if the file is missing or fails. Supports LOD0/1/2, instancing (InstancedMesh for anything repeated 8+ times), shared materials, texture atlases, disposal, and a loading progress callback for the loading screen. Works fully offline.

2. Blender automation. Add tools/blender/build_assets.py (run: `blender -b -P tools/blender/build_assets.py`) that procedurally builds each asset with bpy and exports glTF 2.0 .glb: Y-up, forward -Z or +Z (document it), transforms applied, 1 unit = 1 m, origin at ground-centre. Hard-surface rules: bevel modifier on all hard edges, Weighted Normal modifier, auto-smooth by angle, clean quads, proper UV unwrap with 2-4 px padding, metallic-roughness PBR materials, ambient occlusion baked into the R channel of an ORM texture (R=AO, G=roughness, B=metalness), 2K textures for hero vehicles, 512-1K for props. Include a README explaining how to run it and how to swap in hand-made models later.

3. Vehicle triangle budgets (LOD0 / LOD1 / LOD2): hero car 8-12k / 2-3k / 400; other cars 5-8k / 1.5-2.5k / 300; bus and lorry 8-12k / 2.5k / 400; auto-rickshaw 5-7k / 1.5k / 300; scooter and bike 3-5k / 1k / 200. Each vehicle: separate meshes for body, glass, wheels (rotate and steer), brake discs, headlights, taillights, indicators, door and bonnet pivot points; interior silhouette (seats, steering wheel, dashboard); damage-ready (a body shell that can be vertex-displaced on impact); material slots: car paint (clearcoat), glass (transmission faked with alpha + env reflection), chrome, rubber, plastic, emissive lamps. Period-correct shapes: Ambassador (rounded Morris Oxford shape), Padmini (Fiat 1100 shape), Bajaj auto (three wheels, canvas-and-metal hood), Chetak/Vespa, Bullet.

4. Characters: SkinnedMesh with a 20-bone humanoid skeleton, 3-5k tris, separate hair/face/clothing materials, 7+ variants (hero Kai Devaraj, thug, police, shopkeeper, fisherman, woman in saree, child). Replace capsule limbs. Provide animation clips authored in code or Blender: idle, walk, run, sprint, strafe L/R, turn-in-place, jump/roll, aim, fire pistol/rifle, melee, hit-react, enter/exit vehicle, drive pose, death. (Phase 4 wires blending.)

5. Buildings (the most important visual fix): a MODULAR KIT, not boxes. Facade modules: shopfront with rolling shutter, arcaded colonnade, balcony with railings, window with louvres/sunshade (chajja), jali screen, plaster band, cornice, AC boxes, drain pipes, electric wire bundles, painted wall advertisements, hand-painted film hoardings. Roof kit: parapet, stair-head, brick/concrete water tank, TV antennas (Doordarshan era), clothes lines, satellite-free skyline. Landmark hero models: Indo-Saracenic institutional block with domes, temple gopuram (tiered, sculpted figures via normal map), lighthouse, LIC-style tower, cinema with hoarding, fish market shed, port cranes. Assemble per building from the typology data of Phase 1 using instanced modules, with per-building variation from the seeded RNG (colour, wear, signage, floors).

6. Materials and BLENDING done right: PBR everywhere (sRGB for albedo and emissive, linear for normal/ORM); monsoon weathering (water stains, mildew, peeling paint) driven by vertex colour + triplanar noise masks; terrain/road blending via a splat map (asphalt / dirt / sand / concrete / puddles) with height-based blending; decals for road markings, manhole covers, cracks, oil stains, tyre skids; correct transparency sorting (alpha-test for foliage and fences, alpha-blend only for glass and effects, depthWrite off for blended, renderOrder rules documented); no z-fighting (polygonOffset on decals, logarithmic or reversed depth where needed); mipmaps + anisotropy; texture atlasing to keep draw calls low.

7. Vegetation and props: neem / rain tree / coconut palm / casuarina (alpha-tested billboards + a real 3D trunk, wind sway shader), garbage bins, tea stall with kettle, bus stops, cycle stands, hand carts, cows, dogs, crows (tiny animated birds), electric poles with sagging wires (catenary lines), traffic police booth, period streetlamps.

Deliver: registry, Blender script + README, procedural fallbacks for every asset id, manifest.json, material library, instancing integration into the Phase 1 chunk system, tests (registry fallback when GLB missing, triangle budgets per LOD, bounding sizes match the scale contract, material colour-space flags, disposal leaks). If the Blender output cannot be produced inside this chat, still deliver the script and the full procedural versions, and list which GLBs the user must generate locally.
```

---

## PHASE 3 — Natural lighting, sky, weather, post-processing

```text
PHASE 3: NATURAL, PHYSICALLY BASED LIGHTING AND ATMOSPHERE

1. Real sun and moon. Replace the sin/cos arc with an astronomical solar position (NOAA / Meeus algorithm) for latitude 13.0827 N, longitude 80.2707 E, time zone IST (UTC+5:30), default date 15 October 1987 (north-east monsoon season), user-selectable. Because the sea is now EAST, the sun must rise out of the water and set behind the city. Compute moon phase and position for nights. Unit-test the math with known values (for example solar altitude at local solar noon near the equinox at 13 N is about 77 degrees).

2. Physical sky. Use a Preetham/Hosek-Wilkie style sky shader (three/addons Sky or custom) driven by the sun vector, turbidity and Rayleigh/Mie by weather. Render the sky to a cube map and regenerate PMREM image-based lighting every ~10 in-game minutes (not every frame). Add stars + moon at night, layered moving cumulus / monsoon cloud decks with soft cloud shadows crossing the city, distant haze, humid horizon glow, and sun disc glare.

3. Colour temperature and exposure: sunrise/sunset 2000-3000 K, midday 5500-6500 K, overcast 7000 K, moonlight cool blue. Keep scene lights in physical units, add auto-exposure / eye adaptation, and switch tone mapping from ACES to AgX or Neutral (choose the one that keeps saturated neon without crushing blacks) with a colour-grading LUT per time of day (warm 1980s film look; optional Vice-City-style pink/teal at dusk as a setting).

4. Shadows: replace the single 2048 ortho map with Cascaded Shadow Maps (3-4 cascades, stable texel snapping, bias tuned), plus contact shadows / AO (GTAO or SAO pass) for grounding, and cheap blob shadows for far pedestrians. Preset-scaled (Low = 1 cascade 1024, Ultra = 4 cascades 4096).

5. Artificial lights - period correct and cheap: high-pressure sodium streetlamps (about 2100 K orange), mercury-vapour lamps (cool white-blue), flickering tube lights in shops, incandescent bulbs at stalls and tea shops, colourful neon signs, vehicle headlights and tail lights with proper cones and lens flare. Budget: no more than 8-12 real shadowless dynamic lights near the camera; everything else is instanced emissive geometry + light-pool decals + additive sprites. Windows are emissive with per-floor interior colours and random on/off schedules (seeded) that change through the evening.

6. Monsoon and weather: wet-surface PBR (darker albedo, lower roughness, puddle masks, ripple normals), road reflections via a cheap approach (blurred sky/probe reflection + screen-space reflection only on High/Ultra), rain streaks in camera space + splash particles + water on the lens, wind, thunder with lightning flashes that light the whole scene, fog/mist at dawn, heat haze at noon, drizzle and heavy-monsoon states that also change sky, exposure and cloud cover.

7. Water: Gerstner-wave Bay of Bengal with foam on the shore break, depth-based colour (turquoise shallows to deep green-blue), sun glitter, reflection of the sky, wet-sand darkening where waves reach, boat wakes.

8. Post-processing stack (presets): HDR bloom (threshold tuned for emissives), SSAO/GTAO, subtle vignette, film grain, mild chromatic aberration, optional motion blur and depth of field (cutscenes only), FXAA/SMAA or MSAA. Everything must degrade gracefully and be fully disabled on software WebGL.

Deliver: skyAtmosphere.ts, solarPosition.ts (pure + tested), lightingRig.ts, postFx.ts, weather/water modules, quality presets, F3 overlay, tests for solar position, colour-temperature curve, light budget enforcement and preset switching, plus docs/LIGHTING.md with before/after screenshots instructions.
```

---

## PHASE 4 — Animation, camera, driving and world life

```text
PHASE 4: ANIMATION AND GAME FEEL

1. Character animation: AnimationMixer + a blend-tree/state machine (idle <-> walk <-> run <-> sprint with speed-based blending, strafing, turn-in-place, lean into turns, foot planting with simple 2-bone IK on slopes/stairs), additive layers for aiming and hit reactions, vehicle enter/exit with the door opening, a drive pose with hands IK on the steering wheel, melee, roll, death with a light ragdoll (verlet capsule chain) when killed by a vehicle or explosion. Pedestrians have at least 8 behaviours: walking, chatting in pairs, waiting at bus stops, vendors calling out, tea-stall customers, fishermen mending nets on the beach, panicking/fleeing, looking at the player.

2. Vehicles: spring-damper suspension (pitch/roll/heave) tied to the existing physics, wheel spin + steering angle, brake lights, indicators, reversing lights, headlights, engine-load idle shake, door/bonnet/bumper damage (vertex displacement + detached parts), tyre smoke and skid decals, rain spray, dust, sparks. Auto-rickshaw wobble, scooter lean, bus body roll. Traffic reads the lane graph and behaves like Indian city traffic (dense, honking, weaving) without breaking determinism.

3. Camera: keep viceCamera.ts as the "Vice City" mode and add a "GTA V / IV" over-the-shoulder spring-arm mode with collision, aim zoom, speed-based FOV, subtle handheld shake, look-ahead while driving, camera shake from impacts, smooth cutscene rails (Catmull-Rom/Bezier paths with letterbox and optional depth of field), slow motion in big events, and a cinematic loading/title shot: a slow sunrise fly-over of the Marina beach and city. All modes selectable in settings; respect the existing reduced-motion and reduced-flashing options.

4. World life: the evening crowd on the beach, kites, horse-cart rides, ice-cream and sundal vendors, fishing catamarans launching, buses stopping and loading, street dogs, crows, stray cows, temple procession event at festival times, cinema crowd outside the film hall when a show ends, newspaper boys, cycle commuters. All instanced / pooled / animated with vertex-shader animation where possible so 150+ visible actors still hold 60 FPS.

5. Audio hooks: 3D positional audio with correct distances in metres, reverb zones (narrow bazaar lanes vs open beach), Doppler for passing vehicles, period radio (existing), Tamil film-music-style generated stingers (original, no copyrighted music), auto-rickshaw horn, temple bells, sea waves, crows, monsoon rain on different surfaces.

Deliver: characterRig.ts, animationController.ts, vehicleRig.ts (suspension/damage), cameraModes.ts, crowd system, audio updates, tests for animation state transitions, suspension math, camera collision, determinism of crowd spawning, and a perf test proving pooled actors do not allocate per frame.
```

---

## PHASE 5 — UI / HUD / menus (Vice City 1987 meets GTA V)

```text
PHASE 5: UI AND UX OVERHAUL

Style: 1980s crime-game attitude (neon pink/cyan/amber on dark, scanline-free but crisp, bold display type, subtle paper/film texture) combined with GTA V clarity. Use the already installed `motion` library for transitions. All UI animates with CSS transforms/opacity only (no layout thrash) and must not re-render React per frame (keep the 12.5 Hz HUD snapshot; animate between snapshots with CSS/motion).

1. Radar / minimap: round GTA-style radar bottom-left that ROTATES with the camera, rendered from the real map data to an offscreen canvas (roads, buildings, water, parks), zoom that widens with speed, blips (mission, shop, police, enemies, waypoint), edge-clamped off-screen blips with direction arrows, north marker, health + armour arcs wrapped around it (GTA V style). Fully accessible colour-blind-safe blips (use shapes as well as colours).

2. HUD: money counter (rupee, count-up animation, red flash on loss), wanted stars with a police-search cone animation, weapon icon with ammo and weapon-wheel (hold a key; slow-motion while open), vehicle name + speed (km/h computed from metres per second) + damage bar, clock + weather icon, a district-name reveal when entering an area ("MYLAPORE" in big type with a smaller Tamil subtitle), mission title card with objective ticks, context prompts (press F to drive), floating damage numbers off by default, subtitle bar with speaker names and colours, hit markers, low-health vignette + heartbeat pulse, screen-edge damage direction indicators.

3. Menus: title screen over the live 3D sunrise fly-over, animated logo, save slots with thumbnail screenshots taken from the canvas, loading screen with real streaming progress + rotating tips, pause menu with tabs (Map, Missions, Stats, Brief, Settings), a full-screen interactive map (pan, zoom, set waypoint, legend, fast-travel hints, district shading), graphics settings (quality preset, shadow quality, render distance, bloom, SSAO, motion blur, FOV, resolution scale, FPS cap, camera mode), accessibility (reduced motion, reduced flashing, colour-blind modes, UI scale, subtitles size), full keyboard + gamepad navigation, remappable keys.

4. Fonts and assets: free fonts only (for example Google Fonts "Bowlby One", "Black Ops One", "Rubik Mono One" for display; "Noto Sans Tamil" for Tamil; a clean sans for body). Do NOT copy Rockstar's logo, Pricedown or other proprietary assets. Original icons as inline SVG.

5. Polish: haptics/gamepad rumble hooks, tasteful screen transitions, button hover/press feedback, toast notifications queue, mission-complete "passed" card with score/medal, wasted/busted screens, safe-area aware layout for phones/tablets, and performance guard (disable heavy blur/backdrop-filter on Low preset).

Deliver: updated GameHud.tsx, PauseModal.tsx, ShopModal.tsx, App.tsx, new components (Radar.tsx, WeaponWheel.tsx, DistrictBanner.tsx, FullMap.tsx, LoadingScreen.tsx, SettingsPanels), CSS/Tailwind tokens, tests for HUD snapshot mapping, radar projection math, settings persistence/migration, and an a11y checklist in docs/UI.md.
```

---

## FINAL REVIEW PROMPT (paste after Phase 5)

```text
FINAL AUDIT. Re-read the entire current codebase and verify against the Master Brief: run (mentally and by listing the commands) lint, tests and build; check the scale contract (vehicle sizes, building sizes, road widths, skyline = one 54 m tower), that sunrise happens over the sea in the east, that every mission is reachable, that all GPU resources are disposed, that Low/Medium/High/Ultra presets and the software-WebGL path work, that Pixi and Canvas2D fallbacks still run, and that save files from the old version still load. Output: (1) a pass/fail table, (2) the 10 highest-impact remaining issues, (3) a prioritised next-steps list. Do not add new features in this reply.
```

---

## Reference facts used in the prompts (verified / approximate)

| Fact | Value | Status |
| :-- | :-- | :-- |
| LIC Building (Anna Salai / Mount Road) height | 54 m roof, about 14-15 floors, completed 1959 | Verified (multiple sources). Tallest in Madras until the mid-1990s, so in 1987 it is the skyline maximum |
| Marina Beach | about 13 km long, average width about 300 m, max about 437 m, runs North-South on the Bay of Bengal (east coast), promenade road = Kamarajar Salai | Verified |
| Madras renamed Chennai | 1996, so 1987 = "Madras" | Well known |
| Anna Salai = Mount Road | the city's most important arterial | Verified |
| Real lane width, storey height, vehicle sizes | 3.3 m lane, about 3.2 m storey, Ambassador about 4.3 m | General engineering values; adjust if you want |
| Typology shares and footprints in Phase 1 | design targets for gameplay variety, not survey data | Assumption; tweak freely |
| Current game scale | 1 unit about 1/13.5 m; whole city about 415 x 308 m | Measured from your files (sedan = 58 units) |
