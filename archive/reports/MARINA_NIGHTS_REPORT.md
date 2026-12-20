# Marina Nights — Complete Build Report & Source Code Archive

**Project Name:** Marina Nights (adapted from the *Kadalpur Nights* Game Design Document)  
**Genre:** Top-Down 2D Open-World Crime Game ("Neon Monsoon 1987")  
**Tech Stack:** React 19, TypeScript, Vite 8, Tailwind CSS v4, HTML5 Canvas 2D, Procedural Web Audio API, `localStorage`  
**Build & Verification Status:** `compile_applet` PASSED · `lint_applet` (`tsc --noEmit`) PASSED · Zero leftover references to "Kadalpur"

---

## 1. Executive Summary & Branding Adaptation

Every reference to **Kadalpur Nights**, **Kadalpur**, and **Radio Kadal 98.4** from the source PDF Game Design Document was systematically adapted to **Marina Nights**, **Marina / Marina Coast**, and **Radio Marina 98.4**, while preserving the entire 1987 Indian coastal port-city atmosphere, five-act storyline, character roster, mission structure, and mechanical architecture.

---

## 2. Implemented Features vs. Game Design Document

### A. World & "Neon Monsoon 1987" Art Direction
- **Open-World Map (`3840 × 2880`):** Four distinct, seamlessly connected coastal districts:
  1. **Harbour Row (SW):** Central Prison Gate, Gears' Garage (Safehouse), Sundari Dock & Warehouses, Harbour Fish Market, Rathnavel's Port Office, and Marina Lighthouse on the sea pier.
  2. **Old Town (NW):** Narrow bazaar lanes, swaying laundry lines, glowing tea stalls, Zafar's Spice Warehouse, Zafar's Old Town Fort, and Kovil Rival Garage.
  3. **Film Street (NE):** Regal Cinema (with hand-painted poster walls & dual-script marquee), Neon Lotus Nightclub, Radio Marina 98.4 Station, and newspaper presses.
  4. **Marina Hills (SE):** Palm-lined sea-front promenade, Marina Police Depot, Marina General Hospital, Commissioner Naidu's Villa, and Coastal Cliff Highway.
- **Visual Atmosphere:** Locked dark-teal/indigo shadow palette accented by hot pink (`#ff2e88`), electric cyan (`#00e5ff`), and warm sodium-vapor amber (`#ff9e3d`); additive light cones for vehicle headlights, streetlamps, neon sign wet-road reflections, police strobe bloom, and a sweeping lighthouse beacon; toggleable CRT scanline filter and adjustable monsoon rain intensity.

### B. Core Gameplay Systems
- **Isolated 60fps Canvas Loop:** Decoupled from React renders via `useRef`, delta-time clamped to `0.05s`, cleanly separating continuous `held` inputs from edge-triggered actions and clearing held keys on `window.blur`.
- **Arcade Drift Vehicle Physics:** 8 distinct drivable 1987 vehicles (*Gears' Rusty Sedan*, *Auto-Rickshaw*, *Midnight Ambassador Taxi*, *Marina GT Turbo*, *Marina Police Gypsy*, *Armoured War Rig*, *Tiffin Scooter*, *Sundari Gold Convoy*) featuring lateral friction drift, handbrake skid marks, puddle water splashes, dual-tone horn, and airborne stunt jumps with slow-motion triggers.
- **Combat & Weapons:** 8-direction on-foot movement with mouse aiming reticle and 4 progressive weapons (*Fists*, *Iron Pipe*, *9mm Service Pistol*, *Port SMG*), hit flashes, 35–40ms hitstop on heavy strikes/crashes, decaying camera shake, pooled bullet & spark bursts, allied AI fighters, and a multi-phase boss encounter against Selvam Rathnavel with visible windup telegraphs.
- **5-Star Wanted System & Camera-Ring Population:** Dynamic heat escalation, flashing red-and-blue wanted stars, pursuing police cruisers & foot officers, sightline cooldown, plus camera-ring ambient traffic and umbrella-carrying pedestrians.
- **Procedural Web Audio & 3 FM Radio Stations:** Real-time synthesized monsoon rain bed, SFX (gunfire, melee, crashes, dual-tone horn, sirens, explosions, typewriter ticks, mission fanfares), and 3 live synth radio stations (*Radio Marina 98.4*, *Film Street FM 101.2*, *Harbour Bass 93.6*, plus *Radio Off*).

### C. Story Campaign, Side Activities & UI Screens
- **All 25 Main Missions (Acts 1–5):** Data-driven objective framework (`GO_TO`, `ENTER_VEHICLE`, `KILL_TARGET`, `DELIVER`, `ESCAPE_WANTED`, `SURVIVE_TIME`, `INTERACT`, `RACE_CHECKPOINTS`), complete with intro/outro cutscenes using custom 3-expression SVG portraits for all 10 cast members, including faithful adaptations of *Gate Open* (Mission 1), *Rooftop Confession* (Mission 14), and *Last Broadcast* (Mission 25).
- **7 Repeatable Side Activities + Collectibles:** *Midnight Taxi*, *Tiffin Run*, *Beat Cop*, *Ambulance Rush*, *Marina Circuit*, *Bounty Board*, *Radio Requests*, plus 12 hidden *Film Reels* and 6 *Stunt Jumps*.
- **Full Game Shell:** Animated night-city Title Screen, low-occlusion HUD with circular minimap, Pause Modal (interactive click-to-pin City Map, Mission Log with optional Chapter Select unlock, Settings), MISSION PASSED reward tally, WASTED/BUSTED screens, and canonical Sunrise Finale with epilogue choice (*Drive into the Dawn* vs. *Stay & Rebuild Marina*), auto-saved to `localStorage`.

---

## 3. Codebase Inventory (17 Files · 8,169 Lines)

| File Path | Lines | Purpose |
| :--- | ---: | :--- |
| `metadata.json` | 7 | Application metadata & branding for Marina Nights |
| `index.html` | 30 | HTML entry point with SEO meta tags and Silkscreen / Plus Jakarta Sans / JetBrains Mono fonts |
| `src/index.css` | 89 | Neon Monsoon 1987 theme variables, CRT scanline filter, vignette, and siren animations |
| `src/main.tsx` | 6 | React 19 root mount entry point |
| `src/App.tsx` | 417 | Full game shell state machine connecting isolated 60fps canvas engine to HUD, cutscenes, map, and overlays |
| `src/game/types.ts` | 255 | Core TypeScript data structures for districts, cast, weapons, vehicles, missions, HUD snapshots, and saves |
| `src/game/worldData.ts` | 998 | 3840x2880 Marina port city layout: 4 districts, road network, 31 landmarks, buildings, neon signs, stunt ramps, film reels, vehicles, weapons, and 3 FM radio stations |
| `src/game/missions.ts` | 1462 | Data-driven catalog of all 25 Main Missions across 5 Acts plus 7 repeatable Side Activities with script cutscenes |
| `src/game/audio.ts` | 333 | Procedural Web Audio synthesizer for monsoon rain ambience, 3 looping 1987 FM radio stations, and gameplay SFX |
| `src/game/save.ts` | 89 | localStorage persistence for campaign progress, collectibles, bankroll, and user settings |
| `src/game/engine.ts` | 2810 | Isolated 60fps HTML5 Canvas 2D engine with arcade drift physics, combat, AI, wanted system, dynamic lighting, rain, and mission runner |
| `src/components/TitleScreen.tsx` | 145 | Full-viewport Title Screen over live looping city night camera pan with custom SVG Marina Nights lockup |
| `src/components/GameHud.tsx` | 377 | Low-occlusion HUD featuring circular minimap, wanted stars, ticking cash counter, health/armour bars, weapon bar, radio popup, and typewriter mission banner |
| `src/components/CharacterPortrait.tsx` | 239 | Stylized 1987 SVG character portraits with neutral, tense, and warm expressions for all 10 cast members |
| `src/components/CutsceneOverlay.tsx` | 145 | Letterboxed dialogue cutscene player with portraits, stage directions, typewriter reveal, and keyboard/click advance |
| `src/components/PauseModal.tsx` | 541 | Tabbed Pause Menu with interactive Full City Map (click-to-pin GPS waypoints), 25-Mission Log + Side Activities, and Settings |
| `src/components/ResultOverlays.tsx` | 226 | MISSION PASSED ticking reward tally, WASTED/BUSTED overlays, and sunrise FINALE with canonical epilogue choice |

---

## 4. Complete Source Code

### `metadata.json`

```json
{
  "name": "Marina Nights",
  "description": "A top-down 2D Neon Monsoon 1987 open-world crime game set in the coastal port city of Marina.",
  "requestFramePermissions": [],
  "majorCapabilities": ["MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API"]
}
```

### `index.html`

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

### `src/index.css`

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

### `src/main.tsx`

```tsx
import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';

createRoot(document.getElementById('root')!).render(<App />);
```

### `src/App.tsx`

```tsx
import { useCallback, useEffect, useRef, useState } from 'react';
import { CutsceneOverlay } from './components/CutsceneOverlay';
import { GameHud } from './components/GameHud';
import { PauseModal, PauseTab } from './components/PauseModal';
import {
  FinaleOverlay,
  MissionPassedOverlay,
  PlayerDownOverlay,
} from './components/ResultOverlays';
import { TitleScreen } from './components/TitleScreen';
import { MarinaAudio } from './game/audio';
import { MarinaEngine } from './game/engine';
import { MAIN_MISSIONS } from './game/missions';
import {
  hasSavedProgress,
  loadSaveState,
  loadSettings,
  persistSaveState,
  persistSettings,
  resetSaveState,
} from './game/save';
import {
  DialogueLine,
  GameScreen,
  GameSettings,
  HudSnapshot,
  MissionData,
  SaveState,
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
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<MarinaEngine | null>(null);
  const audioRef = useRef<MarinaAudio | null>(null);

  const [screen, setScreen] = useState<GameScreen>('TITLE');
  const [pauseTab, setPauseTab] = useState<PauseTab>('missions');
  const [save, setSave] = useState<SaveState>(() => loadSaveState());
  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [hasSave, setHasSave] = useState<boolean>(() => hasSavedProgress());
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  const [activeCutscene, setActiveCutscene] = useState<ActiveCutscene | null>(null);
  const [lastMission, setLastMission] = useState<MissionData | null>(null);
  const [passedInfo, setPassedInfo] = useState<{ mission: MissionData; cash: number } | null>(null);

  // Refs for stable callbacks inside engine
  const screenRef = useRef<GameScreen>(screen);
  screenRef.current = screen;

  const launchMission = useCallback((mission: MissionData) => {
    audioRef.current?.unlock();
    setLastMission(mission);
    if (mission.introCutscene && mission.introCutscene.length > 0) {
      engineRef.current?.setMode('PAUSED');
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

  // Mount isolated Canvas 60fps Engine once
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const audio = new MarinaAudio();
    audio.setMuted(settings.muted);
    audio.setRadioEnabled(settings.radioEnabled);
    audioRef.current = audio;

    const engine = new MarinaEngine(canvas, audio, save, settings, {
      onHudUpdate: (snap) => setHud(snap),
      onMissionPassed: (mission, cashEarned) => {
        engine.setMode('PAUSED');
        if (mission.id === 'm25_last_broadcast') {
          setScreen('FINALE');
        } else {
          setPassedInfo({ mission, cash: cashEarned });
          setScreen('MISSION_PASSED');
        }
      },
      onStartOutroCutscene: (mission) => {
        engine.setMode('PAUSED');
        setActiveCutscene({
          mission,
          lines: mission.outroCutscene ?? [],
          phase: 'outro',
        });
        setScreen('CUTSCENE');
      },
      onPlayerDown: (reason) => {
        setScreen(reason);
      },
      onSaveChanged: (nextSave) => {
        setSave(nextSave);
        persistSaveState(nextSave);
        setHasSave(true);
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
    });

    engineRef.current = engine;

    return () => {
      engine.dispose();
      audio.dispose();
      engineRef.current = null;
      audioRef.current = null;
    };
    // Intentionally initialize engine once on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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

  const handleNewGame = useCallback(() => {
    audioRef.current?.unlock();
    const fresh = resetSaveState();
    setSave(fresh);
    setHasSave(false);
    engineRef.current?.updateSave(fresh);
    launchMission(MAIN_MISSIONS[0]);
  }, [launchMission]);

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

    if (phase === 'intro') {
      engineRef.current?.startMission(mission);
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    } else {
      // Outro complete -> show Finale for Mission 25, or Mission Passed tally
      if (mission.id === 'm25_last_broadcast') {
        setScreen('FINALE');
      } else {
        setPassedInfo({ mission, cash: mission.rewardCash });
        setScreen('MISSION_PASSED');
      }
    }
  }, [activeCutscene]);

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

  const handleRetryMission = useCallback(() => {
    if (lastMission) {
      engineRef.current?.startMission(lastMission);
      engineRef.current?.setMode('PLAYING');
      setScreen('PLAYING');
    } else {
      handleFreeRoam();
    }
  }, [lastMission, handleFreeRoam]);

  const handleRespawnGarage = useCallback(() => {
    setLastMission(null);
    engineRef.current?.respawnAtGarage();
    engineRef.current?.setMode('PLAYING');
    setScreen('PLAYING');
  }, []);

  const handleResetSave = useCallback(() => {
    const fresh = resetSaveState();
    setSave(fresh);
    setHasSave(false);
    engineRef.current?.updateSave(fresh);
    engineRef.current?.setMode('TITLE_DEMO');
    setScreen('TITLE');
  }, []);

  const handleReturnTitle = useCallback(() => {
    engineRef.current?.setMode('TITLE_DEMO');
    setScreen('TITLE');
  }, []);

  const handleSelectEpilogue = useCallback(
    (choice: 'drive_out' | 'stay_rebuild') => {
      const updated: SaveState = { ...save, epilogueChoice: choice };
      setSave(updated);
      persistSaveState(updated);
      engineRef.current?.updateSave(updated);
    },
    [save]
  );

  const handleSelectWeapon = useCallback((w: WeaponId) => {
    engineRef.current?.selectWeapon(w);
  }, []);

  return (
    <div className="relative w-screen h-screen overflow-hidden bg-[#060d14]">
      {/* Isolated Full-Viewport 60fps Canvas Container */}
      <div className="absolute inset-0">
        <canvas
          ref={canvasRef}
          className="block w-full h-full cursor-crosshair"
        />
      </div>

      {/* Subtle Soft Vignette */}
      <div className="fixed inset-0 pointer-events-none mn-vignette z-[5]" />

      {/* Toggleable CRT Scanlines Filter (GDD Section 2.1) */}
      {settings.crtScanlines && (
        <div className="fixed inset-0 pointer-events-none mn-scanlines z-[6]" />
      )}

      {/* Title Screen over Live Looping Night-City Scene */}
      {screen === 'TITLE' && (
        <TitleScreen
          hasSave={hasSave}
          muted={settings.muted}
          onContinue={handleContinueStory}
          onNewGame={handleNewGame}
          onFreeRoam={handleFreeRoam}
          onToggleMute={handleToggleMute}
        />
      )}

      {/* Active Gameplay HUD */}
      {screen === 'PLAYING' && (
        <GameHud
          hud={hud}
          muted={settings.muted}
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
      )}

      {/* Cinematics on a Budget (Letterbox + Expressive Cast Portraits) */}
      {screen === 'CUTSCENE' && activeCutscene && (
        <CutsceneOverlay
          missionTitle={activeCutscene.mission.title}
          missionSubtitle={activeCutscene.mission.subtitle}
          lines={activeCutscene.lines}
          onTypeTick={() => audioRef.current?.playTypeTick()}
          onComplete={handleCutsceneComplete}
        />
      )}

      {/* Pause Menu / City Map / Mission Log / Settings */}
      {screen === 'PAUSED' && (
        <PauseModal
          initialTab={pauseTab}
          hud={hud}
          save={save}
          settings={settings}
          onClose={handleResume}
          onStartMission={(m) => launchMission(m)}
          onFreeRoam={handleFreeRoam}
          onSetCustomWaypoint={(pt) => engineRef.current?.setCustomWaypoint(pt)}
          onUpdateSettings={handleUpdateSettings}
          onResetSave={handleResetSave}
          onReturnTitle={handleReturnTitle}
        />
      )}

      {/* MISSION PASSED Reward Tally */}
      {screen === 'MISSION_PASSED' && passedInfo && (
        <MissionPassedOverlay
          mission={passedInfo.mission}
          cashEarned={passedInfo.cash}
          hasNextMission={Boolean(passedInfo.mission.nextMissionId)}
          onNextMission={handleNextMission}
          onFreeRoam={() => {
            setPassedInfo(null);
            handleFreeRoam();
          }}
        />
      )}

      {/* WASTED / BUSTED */}
      {(screen === 'WASTED' || screen === 'BUSTED') && (
        <PlayerDownOverlay
          kind={screen}
          hasActiveMission={lastMission !== null}
          onRetryMission={handleRetryMission}
          onRespawnGarage={handleRespawnGarage}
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

### `src/game/types.ts`

```ts
export type GameScreen =
  | 'TITLE'
  | 'PLAYING'
  | 'CUTSCENE'
  | 'PAUSED'
  | 'MISSION_PASSED'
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

export interface DialogueLine {
  speaker: CharacterId;
  speakerName: string;
  expression: Expression;
  text: string;
  stageDirection?: string;
}

export type WeaponId = 'fists' | 'pipe' | 'pistol' | 'smg';

export interface WeaponDef {
  id: WeaponId;
  name: string;
  damage: number;
  range: number;
  cooldown: number; // seconds
  spread: number; // radians
  isMelee: boolean;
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
  | 'gold_truck';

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
}

export type ObjectiveType =
  | 'GO_TO'
  | 'ENTER_VEHICLE'
  | 'KILL_TARGET'
  | 'DELIVER'
  | 'ESCAPE_WANTED'
  | 'SURVIVE_TIME'
  | 'INTERACT'
  | 'RACE_CHECKPOINTS';

export interface ObjectiveData {
  type: ObjectiveType;
  text: string;
  targetMarker: string;
  /** Optional secondary checkpoints for races or multi-stop deliveries */
  waypoints?: string[];
  /** Number of enemies to spawn, seconds to survive, or wanted stars to trigger */
  value?: number;
  /** Optional wanted level set when objective starts */
  triggerWanted?: number;
  /** Spawn vehicle kind if mission provides one */
  spawnVehicle?: VehicleKind;
  /** Optional enemy archetype label */
  enemyGroup?: 'loan_sharks' | 'zafar_gang' | 'rathnavel_guards' | 'police' | 'boss_rathnavel';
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

export interface GameSettings {
  crtScanlines: boolean;
  rainIntensity: 'light' | 'monsoon' | 'storm';
  muted: boolean;
  radioEnabled: boolean;
  sandboxUnlockAll: boolean;
}

export interface SaveState {
  cash: number;
  completedMissionIds: string[];
  currentMissionIndex: number; // 0..24
  unlockedWeapons: WeaponId[];
  collectedReels: string[];
  completedJumps: string[];
  respect: number;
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
}
```

### `src/game/worldData.ts`

```ts
import {
  BuildingRect,
  DistrictId,
  FilmReelSpot,
  LandmarkMarker,
  LaundryLine,
  RadioStation,
  StreetLamp,
  StuntRamp,
  VehicleKind,
  VehicleSpec,
  WeaponDef,
  WeaponId,
} from './types';

export const WORLD_WIDTH = 3840;
export const WORLD_HEIGHT = 2880;
export const SEA_START_Y = 2360; // Southern coastline opens onto Marina Bay
export const BAY_EAST_X = 3420; // Eastern shoreline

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
  if (x < 1860 && y >= 1340) return 'harbour_row';
  if (x < 1860 && y < 1340) return 'old_town';
  if (x >= 1860 && y < 1420) return 'film_street';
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

// Road grid definition (horizontal and vertical avenues)
export interface RoadSegment {
  x: number;
  y: number;
  w: number;
  h: number;
  orientation: 'h' | 'v';
  name: string;
}

export const ROADS: RoadSegment[] = [
  // Horizontal Avenues
  { x: 180, y: 260, w: 3180, h: 120, orientation: 'h', name: 'North Bazaar Ring' },
  { x: 180, y: 820, w: 3180, h: 120, orientation: 'h', name: 'Film Street Boulevard' },
  { x: 180, y: 1380, w: 3180, h: 132, orientation: 'h', name: 'Central Port Causeway' },
  { x: 180, y: 1940, w: 3180, h: 120, orientation: 'h', name: 'Harbour Row & Sea-Front Drive' },
  { x: 180, y: 2240, w: 3180, h: 96, orientation: 'h', name: 'Marina Promenade' },

  // Vertical Avenues
  { x: 220, y: 260, w: 120, h: 2076, orientation: 'v', name: 'West Dock Road' },
  { x: 860, y: 260, w: 120, h: 2076, orientation: 'v', name: 'Old Town Spine' },
  { x: 1460, y: 260, w: 120, h: 2076, orientation: 'v', name: 'Market Cross' },
  { x: 1940, y: 260, w: 132, h: 2076, orientation: 'v', name: 'Regal Avenue' },
  { x: 2620, y: 260, w: 120, h: 2076, orientation: 'v', name: 'Radio Tower Way' },
  { x: 3240, y: 260, w: 120, h: 2076, orientation: 'v', name: 'Marina Cliff Highway' },

  // Pier road extending out to the Lighthouse in Marina Bay
  { x: 480, y: 2310, w: 96, h: 390, orientation: 'v', name: 'Lighthouse Pier' },
];

// Named landmarks referenced by all 25 missions and side activities
export const LANDMARKS: Record<string, LandmarkMarker> = {
  prison_gate: {
    id: 'prison_gate',
    name: 'Central Prison Gate',
    district: 'harbour_row',
    x: 520,
    y: 1620,
    icon: 'prison',
  },
  gears_garage: {
    id: 'gears_garage',
    name: "Gears' Garage (Safehouse)",
    district: 'harbour_row',
    x: 1180,
    y: 1900,
    icon: 'garage',
  },
  sundari_dock: {
    id: 'sundari_dock',
    name: 'Sundari Dock & Warehouses',
    district: 'harbour_row',
    x: 1120,
    y: 2280,
    icon: 'dock',
  },
  fish_market: {
    id: 'fish_market',
    name: 'Harbour Fish Market',
    district: 'harbour_row',
    x: 1740,
    y: 2140,
    icon: 'dock',
  },
  lighthouse: {
    id: 'lighthouse',
    name: 'Marina Lighthouse',
    district: 'harbour_row',
    x: 528,
    y: 2660,
    icon: 'lighthouse',
  },
  rathnavel_office: {
    id: 'rathnavel_office',
    name: "Rathnavel's Port Office",
    district: 'harbour_row',
    x: 680,
    y: 2180,
    icon: 'dock',
  },
  old_town_bazaar: {
    id: 'old_town_bazaar',
    name: 'Old Town Bazaar',
    district: 'old_town',
    x: 1180,
    y: 1120,
    icon: 'bazaar',
  },
  zafar_warehouse: {
    id: 'zafar_warehouse',
    name: "Zafar's Spice Warehouse",
    district: 'old_town',
    x: 600,
    y: 560,
    icon: 'bazaar',
  },
  zafar_fort: {
    id: 'zafar_fort',
    name: "Zafar's Old Town Fort",
    district: 'old_town',
    x: 1180,
    y: 560,
    icon: 'bazaar',
  },
  rival_garage: {
    id: 'rival_garage',
    name: 'Kovil Rival Garage',
    district: 'old_town',
    x: 1720,
    y: 560,
    icon: 'garage',
  },
  shop_1: {
    id: 'shop_1',
    name: 'Murugan Tea & Provisions',
    district: 'harbour_row',
    x: 1220,
    y: 1620,
    icon: 'bazaar',
  },
  shop_2: {
    id: 'shop_2',
    name: 'Lakshmi Silk Emporium',
    district: 'old_town',
    x: 1180,
    y: 1120,
    icon: 'bazaar',
  },
  shop_3: {
    id: 'shop_3',
    name: 'Star Video & Cassettes',
    district: 'film_street',
    x: 2300,
    y: 1140,
    icon: 'cinema',
  },
  regal_cinema: {
    id: 'regal_cinema',
    name: 'Regal Cinema',
    district: 'film_street',
    x: 2320,
    y: 580,
    icon: 'cinema',
  },
  neon_lotus: {
    id: 'neon_lotus',
    name: 'Neon Lotus Nightclub',
    district: 'film_street',
    x: 2940,
    y: 1120,
    icon: 'club',
  },
  radio_marina: {
    id: 'radio_marina',
    name: 'Radio Marina 98.4 Station',
    district: 'film_street',
    x: 2960,
    y: 560,
    icon: 'radio',
  },
  film_rooftops: {
    id: 'film_rooftops',
    name: 'Film Street Neon Alley',
    district: 'film_street',
    x: 2320,
    y: 1100,
    icon: 'cinema',
  },
  press_1: {
    id: 'press_1',
    name: 'Marina Chronicle Press',
    district: 'film_street',
    x: 2340,
    y: 860,
    icon: 'cinema',
  },
  press_2: {
    id: 'press_2',
    name: 'Coastal Express Gazette',
    district: 'old_town',
    x: 1480,
    y: 860,
    icon: 'bazaar',
  },
  press_3: {
    id: 'press_3',
    name: 'Port Telegraph Desk',
    district: 'harbour_row',
    x: 880,
    y: 1960,
    icon: 'dock',
  },
  police_depot: {
    id: 'police_depot',
    name: 'Marina Police Depot',
    district: 'marina_hills',
    x: 2320,
    y: 1680,
    icon: 'police',
  },
  commissioner_villa: {
    id: 'commissioner_villa',
    name: "Commissioner Naidu's Villa",
    district: 'marina_hills',
    x: 2980,
    y: 1700,
    icon: 'villa',
  },
  marina_hospital: {
    id: 'marina_hospital',
    name: 'Marina General Hospital',
    district: 'marina_hills',
    x: 2320,
    y: 2140,
    icon: 'villa',
  },
  seafront_start: {
    id: 'seafront_start',
    name: 'Marina Promenade Start',
    district: 'marina_hills',
    x: 3180,
    y: 2285,
    icon: 'villa',
  },
  highway_convoy: {
    id: 'highway_convoy',
    name: 'Cliff Highway Overpass',
    district: 'marina_hills',
    x: 3300,
    y: 1160,
    icon: 'dock',
  },
  smuggle_1: {
    id: 'smuggle_1',
    name: 'North Pier Container Yard',
    district: 'harbour_row',
    x: 520,
    y: 2180,
    icon: 'dock',
  },
  smuggle_2: {
    id: 'smuggle_2',
    name: 'East Cliff Boat Shed',
    district: 'marina_hills',
    x: 3260,
    y: 2180,
    icon: 'dock',
  },
  smuggle_3: {
    id: 'smuggle_3',
    name: 'Customs Bonded Yard',
    district: 'harbour_row',
    x: 1720,
    y: 1680,
    icon: 'dock',
  },
  race_cp1: { id: 'race_cp1', name: 'Promenade Turn', district: 'harbour_row', x: 1520, y: 2285 },
  race_cp2: { id: 'race_cp2', name: 'West Dock Straight', district: 'harbour_row', x: 280, y: 1440 },
  race_cp3: { id: 'race_cp3', name: 'Film Street Chicane', district: 'film_street', x: 2005, y: 880 },
  race_cp4: { id: 'race_cp4', name: 'Cliff Highway Sprint', district: 'marina_hills', x: 3300, y: 1440 },
  race_finish: { id: 'race_finish', name: 'Marina Sea-Front Finish', district: 'marina_hills', x: 2680, y: 2285 },
};

// City blocks placed neatly inside the road grid cells
// Horizontal road gaps: y=[380..820], [940..1380], [1512..1940], [2060..2240]
// Vertical road gaps: x=[340..860], [980..1460], [1580..1940], [2072..2620], [2740..3240]
export const BUILDINGS: BuildingRect[] = [
  // --- OLD TOWN (NW) ---
  {
    id: 'zafar_warehouse_b',
    x: 390,
    y: 420,
    w: 410,
    h: 220,
    district: 'old_town',
    roofColor: '#1f2336',
    wallColor: '#121524',
    heightOffset: 18,
    label: "ZAFAR'S WAREHOUSE",
    neonSign: { text: 'SPICE EXPORTS', subText: 'மசாலா', color: '#ff9e3d', side: 'bottom' },
    isLandmark: true,
  },
  {
    id: 'old_town_block1',
    x: 390,
    y: 680,
    w: 180,
    h: 110,
    district: 'old_town',
    roofColor: '#252134',
    wallColor: '#161321',
    heightOffset: 12,
    isTeaStall: true,
    neonSign: { text: 'CHAI 24H', color: '#ffd166', side: 'right' },
  },
  {
    id: 'old_town_block2',
    x: 620,
    y: 680,
    w: 190,
    h: 110,
    district: 'old_town',
    roofColor: '#202b36',
    wallColor: '#121922',
    heightOffset: 14,
    hasPosters: true,
  },
  {
    id: 'zafar_fort_b',
    x: 1030,
    y: 420,
    w: 380,
    h: 240,
    district: 'old_town',
    roofColor: '#2d2236',
    wallColor: '#1b1424',
    heightOffset: 24,
    label: "ZAFAR'S FORT",
    neonSign: { text: 'OLD TOWN FORT', subText: 'கோட்டை', color: '#ff5c5c', side: 'bottom' },
    isLandmark: true,
  },
  {
    id: 'old_bazaar_1',
    x: 1030,
    y: 980,
    w: 170,
    h: 150,
    district: 'old_town',
    roofColor: '#272a3d',
    wallColor: '#171926',
    heightOffset: 14,
    hasPosters: true,
    neonSign: { text: 'LAKSHMI SILKS', color: '#ff2e88', side: 'bottom' },
  },
  {
    id: 'old_bazaar_2',
    x: 1240,
    y: 980,
    w: 170,
    h: 150,
    district: 'old_town',
    roofColor: '#242f3b',
    wallColor: '#141c24',
    heightOffset: 14,
    isTeaStall: true,
  },
  {
    id: 'old_bazaar_3',
    x: 1030,
    y: 1190,
    w: 380,
    h: 145,
    district: 'old_town',
    roofColor: '#1e2836',
    wallColor: '#111722',
    heightOffset: 16,
    label: 'OLD TOWN BAZAAR',
    hasPosters: true,
    neonSign: { text: 'BAZAAR LANE', subText: 'பஜார்', color: '#ff9e3d', side: 'top' },
  },
  {
    id: 'old_west_1',
    x: 390,
    y: 980,
    w: 420,
    h: 160,
    district: 'old_town',
    roofColor: '#1c2633',
    wallColor: '#101620',
    heightOffset: 16,
    hasPosters: true,
  },
  {
    id: 'old_west_2',
    x: 390,
    y: 1190,
    w: 420,
    h: 145,
    district: 'old_town',
    roofColor: '#242034',
    wallColor: '#151220',
    heightOffset: 16,
    neonSign: { text: 'TAILORS & TEA', color: '#00e5ff', side: 'bottom' },
  },
  {
    id: 'rival_garage_b',
    x: 1620,
    y: 420,
    w: 280,
    h: 220,
    district: 'old_town',
    roofColor: '#212b38',
    wallColor: '#131922',
    heightOffset: 16,
    label: 'KOVIL MOTORS',
    neonSign: { text: 'TURBO GARAGE', color: '#00e5ff', side: 'bottom' },
    isLandmark: true,
  },
  {
    id: 'old_east_2',
    x: 1620,
    y: 980,
    w: 280,
    h: 350,
    district: 'old_town',
    roofColor: '#222437',
    wallColor: '#131522',
    heightOffset: 18,
    hasPosters: true,
    neonSign: { text: 'COASTAL PRESS', color: '#ffd166', side: 'top' },
  },

  // --- FILM STREET (NE) ---
  {
    id: 'regal_cinema_b',
    x: 2130,
    y: 420,
    w: 440,
    h: 220,
    district: 'film_street',
    roofColor: '#2a1c3b',
    wallColor: '#170f24',
    heightOffset: 24,
    label: 'REGAL CINEMA',
    hasPosters: true,
    neonSign: { text: 'REGAL 70MM', subText: 'ரீகல் சினிமா', color: '#ff2e88', side: 'bottom' },
    isLandmark: true,
  },
  {
    id: 'film_press_b',
    x: 2130,
    y: 690,
    w: 440,
    h: 95,
    district: 'film_street',
    roofColor: '#1b2838',
    wallColor: '#101824',
    heightOffset: 14,
    label: 'CHRONICLE PRESS',
    neonSign: { text: 'MARINA CHRONICLE', color: '#00e5ff', side: 'bottom' },
  },
  {
    id: 'radio_marina_b',
    x: 2790,
    y: 420,
    w: 400,
    h: 230,
    district: 'film_street',
    roofColor: '#132a3a',
    wallColor: '#0b1924',
    heightOffset: 26,
    label: 'RADIO MARINA 98.4',
    neonSign: { text: 'RADIO MARINA 98.4', subText: 'வானொலி', color: '#00e5ff', side: 'bottom' },
    isLandmark: true,
  },
  {
    id: 'film_studio_b',
    x: 2790,
    y: 700,
    w: 400,
    h: 85,
    district: 'film_street',
    roofColor: '#241e38',
    wallColor: '#141122',
    heightOffset: 14,
    hasPosters: true,
  },
  {
    id: 'film_alley_1',
    x: 2130,
    y: 980,
    w: 440,
    h: 145,
    district: 'film_street',
    roofColor: '#291f3b',
    wallColor: '#171124',
    heightOffset: 20,
    hasPosters: true,
    neonSign: { text: 'STAR VIDEO CASSETTES', color: '#ffd166', side: 'bottom' },
  },
  {
    id: 'film_alley_2',
    x: 2130,
    y: 1200,
    w: 440,
    h: 135,
    district: 'film_street',
    roofColor: '#1d273b',
    wallColor: '#111826',
    heightOffset: 18,
    hasPosters: true,
    neonSign: { text: 'MONSOON ARCADE', color: '#00e5ff', side: 'top' },
  },
  {
    id: 'neon_lotus_b',
    x: 2790,
    y: 980,
    w: 400,
    h: 230,
    district: 'film_street',
    roofColor: '#301633',
    wallColor: '#1b0c1f',
    heightOffset: 22,
    label: 'NEON LOTUS CLUB',
    neonSign: { text: 'NEON LOTUS', subText: 'நியான் லோட்டஸ்', color: '#ff2e88', side: 'bottom' },
    isLandmark: true,
  },

  // --- HARBOUR ROW (SW) ---
  {
    id: 'central_prison_b',
    x: 390,
    y: 1550,
    w: 420,
    h: 240,
    district: 'harbour_row',
    roofColor: '#1e2730',
    wallColor: '#11171d',
    heightOffset: 22,
    label: 'CENTRAL PRISON',
    neonSign: { text: 'MARINA CENTRAL JAIL', color: '#ff9e3d', side: 'bottom' },
    isLandmark: true,
  },
  {
    id: 'gears_garage_b',
    x: 1030,
    y: 1700,
    w: 370,
    h: 170,
    district: 'harbour_row',
    roofColor: '#1a2f3b',
    wallColor: '#0f1d26',
    heightOffset: 16,
    label: "GEARS' GARAGE",
    neonSign: { text: "GEARS' AUTO WORKS", subText: 'கியர்ஸ்', color: '#00e5ff', side: 'bottom' },
    isLandmark: true,
  },
  {
    id: 'harbour_shop_b',
    x: 1030,
    y: 1550,
    w: 370,
    h: 110,
    district: 'harbour_row',
    roofColor: '#252836',
    wallColor: '#151722',
    heightOffset: 14,
    isTeaStall: true,
    neonSign: { text: 'MURUGAN TEA STALL', color: '#ffd166', side: 'top' },
  },
  {
    id: 'customs_yard_b',
    x: 1620,
    y: 1550,
    w: 280,
    h: 340,
    district: 'harbour_row',
    roofColor: '#1a2430',
    wallColor: '#0e151d',
    heightOffset: 18,
    label: 'CUSTOMS BONDED YARD',
    neonSign: { text: 'PORT CUSTOMS', color: '#ff9e3d', side: 'left' },
  },
  {
    id: 'rathnavel_office_b',
    x: 390,
    y: 2090,
    w: 420,
    h: 115,
    district: 'harbour_row',
    roofColor: '#1c2b36',
    wallColor: '#0f1921',
    heightOffset: 20,
    label: 'RATHNAVEL SHIPPING',
    neonSign: { text: 'MAHARAJA PORT CORP', color: '#ffd166', side: 'bottom' },
    isLandmark: true,
  },
  {
    id: 'sundari_warehouse_b',
    x: 1030,
    y: 2090,
    w: 380,
    h: 115,
    district: 'harbour_row',
    roofColor: '#1a2430',
    wallColor: '#0f161f',
    heightOffset: 18,
    label: 'SUNDARI DOCK',
    neonSign: { text: 'SUNDARI DOCK NO.4', color: '#00e5ff', side: 'bottom' },
    isLandmark: true,
  },
  {
    id: 'fish_market_b',
    x: 1620,
    y: 2090,
    w: 280,
    h: 115,
    district: 'harbour_row',
    roofColor: '#1b2b33',
    wallColor: '#101b21',
    heightOffset: 12,
    label: 'FISH MARKET',
    neonSign: { text: 'HARBOUR FISH MARKET', color: '#ff9e3d', side: 'top' },
  },

  // --- MARINA HILLS (SE) ---
  {
    id: 'police_depot_b',
    x: 2130,
    y: 1550,
    w: 440,
    h: 220,
    district: 'marina_hills',
    roofColor: '#182438',
    wallColor: '#0e1624',
    heightOffset: 22,
    label: 'MARINA POLICE HQ',
    neonSign: { text: 'POLICE DEPOT', color: '#38bdf8', side: 'bottom' },
    isLandmark: true,
  },
  {
    id: 'commissioner_villa_b',
    x: 2790,
    y: 1550,
    w: 400,
    h: 260,
    district: 'marina_hills',
    roofColor: '#292238',
    wallColor: '#171324',
    heightOffset: 24,
    label: "COMMISSIONER'S VILLA",
    neonSign: { text: 'NAIDU RESIDENCE', color: '#ffd166', side: 'bottom' },
    isLandmark: true,
  },
  {
    id: 'marina_hospital_b',
    x: 2130,
    y: 2090,
    w: 440,
    h: 115,
    district: 'marina_hills',
    roofColor: '#1f2d3a',
    wallColor: '#121b24',
    heightOffset: 18,
    label: 'MARINA HOSPITAL',
    neonSign: { text: 'GENERAL HOSPITAL +', color: '#ef4444', side: 'top' },
    isLandmark: true,
  },
  {
    id: 'seafront_villa_b',
    x: 2790,
    y: 2090,
    w: 400,
    h: 115,
    district: 'marina_hills',
    roofColor: '#25263a',
    wallColor: '#151624',
    heightOffset: 16,
    label: 'SEA-FRONT CLUB',
    neonSign: { text: 'MARINA BAY PALMS', color: '#00e5ff', side: 'bottom' },
  },
];

// Stunt jump ramps across the port city
export const STUNT_RAMPS: StuntRamp[] = [
  { id: 'jump_1', name: 'Harbour Crane Leap', x: 920, y: 2285, angle: 0, length: 56, width: 38 },
  { id: 'jump_2', name: 'Film Street Neon Launch', x: 2005, y: 1120, angle: -Math.PI / 2, length: 56, width: 38 },
  { id: 'jump_3', name: 'Cliff Highway Overdrive', x: 3300, y: 1720, angle: Math.PI / 2, length: 56, width: 38 },
  { id: 'jump_4', name: 'Old Town Bazaar Hop', x: 1520, y: 880, angle: Math.PI, length: 56, width: 38 },
  { id: 'jump_5', name: 'Promenade Sea Spray', x: 2420, y: 2285, angle: 0, length: 56, width: 38 },
  { id: 'jump_6', name: 'Lighthouse Pier Boost', x: 528, y: 2460, angle: Math.PI / 2, length: 56, width: 38 },
];

// Hidden classic-cinema film reels scattered across the 4 districts
export const FILM_REELS: FilmReelSpot[] = [
  { id: 'reel_1', x: 528, y: 2610, district: 'harbour_row' },
  { id: 'reel_2', x: 1005, y: 1850, district: 'harbour_row' },
  { id: 'reel_3', x: 1790, y: 2210, district: 'harbour_row' },
  { id: 'reel_4', x: 420, y: 800, district: 'old_town' },
  { id: 'reel_5', x: 1210, y: 740, district: 'old_town' },
  { id: 'reel_6', x: 1610, y: 1320, district: 'old_town' },
  { id: 'reel_7', x: 2350, y: 660, district: 'film_street' },
  { id: 'reel_8', x: 2990, y: 675, district: 'film_street' },
  { id: 'reel_9', x: 3170, y: 1250, district: 'film_street' },
  { id: 'reel_10', x: 2980, y: 1840, district: 'marina_hills' },
  { id: 'reel_11', x: 2350, y: 1820, district: 'marina_hills' },
  { id: 'reel_12', x: 3200, y: 2225, district: 'marina_hills' },
];

// Laundry lines strung across Old Town alleys
export const LAUNDRY_LINES: LaundryLine[] = [
  { x1: 570, y1: 710, x2: 620, y2: 730 },
  { x1: 1200, y1: 1020, x2: 1240, y2: 1055 },
  { x1: 1200, y1: 1085, x2: 1240, y2: 1110 },
  { x1: 810, y1: 1040, x2: 1030, y2: 1060 },
  { x1: 810, y1: 1240, x2: 1030, y2: 1220 },
  { x1: 1410, y1: 600, x2: 1620, y2: 620 },
];

// Warm sodium street lamps placed along main intersections & sea-front promenade
export const STREET_LAMPS: StreetLamp[] = (() => {
  const lamps: StreetLamp[] = [];
  const xs = [210, 845, 1445, 1925, 2605, 3225];
  const ys = [250, 810, 1370, 1930, 2230];
  for (const x of xs) {
    for (const y of ys) {
      const isNeon = x >= 1925 && y <= 1370;
      lamps.push({
        x,
        y,
        color: isNeon ? (x % 2 === 0 ? '#00e5ff' : '#ff2e88') : '#ff9e3d',
      });
    }
  }
  // Beach-side warm lights along the promenade
  for (let x = 360; x <= 3240; x += 240) {
    lamps.push({ x, y: 2338, color: '#ff9e3d' });
  }
  // Pier lights leading to lighthouse
  for (let y = 2380; y <= 2620; y += 80) {
    lamps.push({ x: 472, y, color: '#ffd166' });
    lamps.push({ x: 584, y, color: '#ffd166' });
  }
  return lamps;
})();

// Palm trees along Marina Hills sea-front & Villa
export const PALM_TREES: Array<{ x: number; y: number; r: number }> = [
  { x: 2090, y: 2348, r: 22 },
  { x: 2240, y: 2348, r: 24 },
  { x: 2440, y: 2348, r: 22 },
  { x: 2660, y: 2348, r: 25 },
  { x: 2860, y: 2348, r: 23 },
  { x: 3060, y: 2348, r: 24 },
  { x: 3260, y: 2348, r: 22 },
  { x: 2770, y: 1860, r: 20 },
  { x: 3190, y: 1860, r: 20 },
  { x: 2770, y: 1540, r: 19 },
  { x: 3190, y: 1540, r: 19 },
];

// Initial parked hero & world vehicles
export const INITIAL_PARKED_VEHICLES: Array<{
  kind: VehicleKind;
  x: number;
  y: number;
  angle: number;
}> = [
  { kind: 'rusty_sedan', x: 560, y: 1835, angle: 0 },
  { kind: 'auto_rickshaw', x: 1120, y: 1975, angle: 0 },
  { kind: 'taxi', x: 1520, y: 1440, angle: Math.PI / 2 },
  { kind: 'scooter', x: 1210, y: 1365, angle: 0 },
  { kind: 'sports_coupe', x: 2880, y: 1275, angle: Math.PI },
  { kind: 'police_cruiser', x: 2320, y: 1840, angle: 0 },
  { kind: 'auto_rickshaw', x: 2280, y: 795, angle: 0 },
  { kind: 'taxi', x: 2940, y: 2285, angle: Math.PI },
  { kind: 'armoured_van', x: 2490, y: 1840, angle: 0 },
];
```

### `src/game/missions.ts`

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
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: 'Six years, and you never changed the line.',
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
      },
      {
        speaker: 'gears',
        speakerName: 'GOPAL "GEARS"',
        expression: 'warm',
        text: "It is when you think about it. Drive us back to my garage in Harbour Row.",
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
        type: 'INTERACT',
        text: 'Infiltrate the Regal Cinema box office during the premiere',
        targetMarker: 'regal_cinema',
      },
      {
        type: 'KILL_TARGET',
        text: "Fight off Zafar's security crew outside the Regal marquee",
        targetMarker: 'regal_cinema',
        value: 5,
        enemyGroup: 'zafar_gang',
        triggerWanted: 2,
      },
      {
        type: 'DELIVER',
        text: "Bring the box-office takings back to Gears' Garage",
        targetMarker: 'gears_garage',
      },
    ],
    rewardCash: 2200,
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
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: "Still owe you a favour from '81, Rosie. Stay behind the bar.",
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
        type: 'KILL_TARGET',
        text: "Repel the first wave of Zafar's raiders outside Neon Lotus",
        targetMarker: 'neon_lotus',
        value: 5,
        enemyGroup: 'zafar_gang',
      },
      {
        type: 'SURVIVE_TIME',
        text: 'Hold the Neon Lotus entrance until the police sirens scatter the rest (25s)',
        targetMarker: 'neon_lotus',
        value: 25,
        enemyGroup: 'zafar_gang',
      },
    ],
    rewardCash: 2800,
    unlocksWeapon: 'smg',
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
      },
      {
        type: 'DELIVER',
        text: 'Drive the gold truck down to Sundari Dock No. 4',
        targetMarker: 'sundari_dock',
      },
    ],
    rewardCash: 4200,
    nextMissionId: 'm12_moonlight_crossing',
  },
  {
    id: 'm12_moonlight_crossing',
    number: 12,
    act: 3,
    title: 'Moonlight Crossing',
    subtitle: 'Act 3 · Cracks · Sundari Bayfront',
    district: 'harbour_row',
    startMarker: 'sundari_dock',
    timeOfDay: 'night',
    introCutscene: [
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'neutral',
        text: 'Night cargo run along the sea-front piers to the Lighthouse drop. Keep the headlights off and beat the harbour curfew.',
      },
    ],
    objectives: [
      {
        type: 'DELIVER',
        text: 'Ferry the night crates from Sundari Dock to the Lighthouse Pier',
        targetMarker: 'lighthouse',
        timeLimit: 55,
      },
      {
        type: 'DELIVER',
        text: 'Run the manifest back along the bay to the East Cliff Boat Shed',
        targetMarker: 'smuggle_2',
        timeLimit: 70,
      },
    ],
    rewardCash: 4000,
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
      },
      {
        speaker: 'dev',
        speakerName: 'INSPECTOR DEV RAO',
        expression: 'tense',
        text: 'I wrote. I burned every letter. What would I say?',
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
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        text: 'Rathnavel.',
      },
      {
        speaker: 'dev',
        speakerName: 'INSPECTOR DEV RAO',
        expression: 'tense',
        stageDirection: 'Sirens erupt below. Dev bolts down the neon alley.',
        text: 'He owns us both, Kai. He just lets us think we are free.',
      },
    ],
    objectives: [
      {
        type: 'GO_TO',
        text: 'Pursue Dev across Film Street toward the Regal Cinema',
        targetMarker: 'regal_cinema',
        triggerWanted: 3,
      },
      {
        type: 'GO_TO',
        text: 'Cut him off at the Neon Lotus intersection',
        targetMarker: 'neon_lotus',
      },
      {
        type: 'ESCAPE_WANTED',
        text: 'Dev vanished into the rain—shake the responding squad cars',
        targetMarker: 'radio_marina',
      },
    ],
    rewardCash: 4800,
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
        type: 'KILL_TARGET',
        text: "Defend Radio Marina 98.4 from Rathnavel's hit squad",
        targetMarker: 'radio_marina',
        value: 7,
        enemyGroup: 'rathnavel_guards',
      },
      {
        type: 'SURVIVE_TIME',
        text: 'Hold the broadcast booth until Gears evacuates Meena (25s)',
        targetMarker: 'radio_marina',
        value: 25,
        enemyGroup: 'rathnavel_guards',
      },
    ],
    rewardCash: 5500,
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
    nextMissionId: 'm19_commissioners_dinner',
  },
  {
    id: 'm19_commissioners_dinner',
    number: 19,
    act: 4,
    title: "The Commissioner's Dinner",
    subtitle: 'Act 4 · War · Marina Hills',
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
        text: "Time to photograph Naidu's bribe records and shatter his alibi.",
      },
    ],
    objectives: [
      {
        type: 'GO_TO',
        text: "Slip onto the grounds of Commissioner Naidu's Villa",
        targetMarker: 'commissioner_villa',
      },
      {
        type: 'INTERACT',
        text: 'Photograph the payment records in the villa study',
        targetMarker: 'commissioner_villa',
        triggerWanted: 3,
      },
      {
        type: 'ESCAPE_WANTED',
        text: 'Escape Marina Hills with the evidence intact',
        targetMarker: 'gears_garage',
      },
    ],
    rewardCash: 8000,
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
        text: 'Retrieve the Ledger from the Regal Cinema projection room',
        targetMarker: 'regal_cinema',
      },
      {
        type: 'KILL_TARGET',
        text: "Break through Rathnavel's siege outside the Regal marquee",
        targetMarker: 'regal_cinema',
        value: 8,
        enemyGroup: 'rathnavel_guards',
        triggerWanted: 3,
      },
      {
        type: 'DELIVER',
        text: "Get the Ledger back to Gears' Garage to make copies",
        targetMarker: 'gears_garage',
      },
    ],
    rewardCash: 9000,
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
    subtitle: 'Act 5 · Last Broadcast · Citywide',
    district: 'film_street',
    startMarker: 'gears_garage',
    timeOfDay: 'monsoon_storm',
    introCutscene: [
      {
        speaker: 'meena',
        speakerName: 'MEENA DEVARAJ',
        expression: 'tense',
        text: "We copied the Ledger onto three sets of pages. Get them to all three newspaper presses before dawn so they can't bury the story!",
      },
    ],
    objectives: [
      {
        type: 'DELIVER',
        text: 'Deliver Ledger copies to Marina Chronicle Press (Film Street)',
        targetMarker: 'press_1',
        triggerWanted: 3,
        timeLimit: 110,
      },
      {
        type: 'DELIVER',
        text: 'Deliver Ledger copies to Coastal Express Gazette (Old Town)',
        targetMarker: 'press_2',
        triggerWanted: 4,
        timeLimit: 90,
      },
      {
        type: 'DELIVER',
        text: 'Deliver Ledger copies to Port Telegraph Desk (Harbour Row)',
        targetMarker: 'press_3',
        triggerWanted: 4,
        timeLimit: 90,
      },
    ],
    rewardCash: 10000,
    nextMissionId: 'm23_port_siege',
  },
  {
    id: 'm23_port_siege',
    number: 23,
    act: 5,
    title: 'Port Siege',
    subtitle: 'Act 5 · Last Broadcast · Sundari Dock',
    district: 'harbour_row',
    startMarker: 'sundari_dock',
    timeOfDay: 'monsoon_storm',
    introCutscene: [
      {
        speaker: 'zafar',
        speakerName: 'ZAFAR BHAI',
        expression: 'tense',
        text: "Rathnavel's loading the gold at Sundari Dock to flee before sunrise. My fighters are with you, Kai. End his empire!",
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: "Assault Sundari Dock alongside Zafar's crew and stop the gold shipment",
        targetMarker: 'sundari_dock',
        value: 10,
        enemyGroup: 'rathnavel_guards',
        withAllies: true,
      },
      {
        type: 'GO_TO',
        text: 'Rathnavel fled down the pier—chase him to the Marina Lighthouse!',
        targetMarker: 'lighthouse',
      },
    ],
    rewardCash: 12000,
    nextMissionId: 'm24_the_lighthouse',
  },
  {
    id: 'm24_the_lighthouse',
    number: 24,
    act: 5,
    title: 'The Lighthouse',
    subtitle: 'Act 5 · Last Broadcast · Boss Showdown',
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
      },
      {
        speaker: 'dev',
        speakerName: 'INSPECTOR DEV RAO',
        expression: 'tense',
        stageDirection: 'Dev steps between Kai and a rifle burst, taking the hit as he drops Rathnavel’s captain.',
        text: "Go, Kai... finish him! Get the Ledger to Meena's mic. Don't let my debt be for nothing...",
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        text: "Hang on, Dev. Rathnavel's reign ends right here.",
      },
    ],
    outroCutscene: [
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'tense',
        stageDirection: 'Rathnavel collapses beneath the sweeping beacon. Sirens converge from every corner of Marina.',
        text: "Rest easy, brother. I'm taking the Ledger to Radio Marina.",
      },
    ],
    objectives: [
      {
        type: 'KILL_TARGET',
        text: 'Defeat Selvam Rathnavel "The Maharaja" and his lighthouse guard',
        targetMarker: 'lighthouse',
        value: 7,
        enemyGroup: 'boss_rathnavel',
      },
    ],
    rewardCash: 15000,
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
      },
    ],
    outroCutscene: [
      {
        speaker: 'meena',
        speakerName: 'MEENA DEVARAJ',
        expression: 'warm',
        stageDirection: 'Radio tower, sunrise, the city of Marina glowing behind the glass.',
        text: 'Good morning, Marina. This is Radio Marina 98.4, and tonight there will be no song. Tonight I am going to read you the names of the people who have been selling this city. Every payment, every date, every signature.',
      },
      {
        speaker: 'kai',
        speakerName: 'KAI DEVARAJ',
        expression: 'warm',
        stageDirection: 'Kai looks out over the sunlit harbour, low to himself.',
        text: 'Say it loud.',
      },
      {
        speaker: 'meena',
        speakerName: 'MEENA DEVARAJ',
        expression: 'warm',
        stageDirection: 'The camera pulls back from the tower to the sunrise over Marina Bay. Sirens fade.',
        text: 'Let us begin.',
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
];

export const ALL_MISSIONS: MissionData[] = [...MAIN_MISSIONS, ...SIDE_MISSIONS];
```

### `src/game/audio.ts`

```ts
// Procedural Web Audio engine for Marina Nights (SFX, Monsoon Rain, and 1987 FM Radio Synth)

export class MarinaAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private rainGain: GainNode | null = null;
  private rainSource: AudioBufferSourceNode | null = null;
  private muted = false;
  private radioEnabled = true;
  private stationId = 'radio_marina';
  private stepTimer: number | null = null;
  private stepIdx = 0;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.48;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.radioEnabled && this.stationId !== 'off' ? 0.22 : 0;
      this.musicGain.connect(this.masterGain);

      this.startRainBed();
      this.startRadioSequencer();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.48, this.ctx.currentTime, 0.04);
    }
  }

  public setRadioEnabled(enabled: boolean): void {
    this.radioEnabled = enabled;
    this.updateRadioVolume();
  }

  public setStation(stationId: string): void {
    this.stationId = stationId;
    this.stepIdx = 0;
    this.updateRadioVolume();
    this.playRadioClick();
  }

  private updateRadioVolume(): void {
    if (!this.musicGain || !this.ctx) return;
    const target = this.radioEnabled && this.stationId !== 'off' ? 0.22 : 0;
    this.musicGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.08);
  }

  private startRainBed(): void {
    if (!this.ctx || !this.masterGain) return;
    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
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

    this.rainGain = this.ctx.createGain();
    this.rainGain.gain.value = 0.07;

    src.connect(filter);
    filter.connect(this.rainGain);
    this.rainGain.connect(this.masterGain);
    src.start();
    this.rainSource = src;
  }

  private startRadioSequencer(): void {
    if (this.stepTimer !== null) window.clearInterval(this.stepTimer);
    this.stepTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.muted || !this.radioEnabled || this.stationId === 'off') {
        return;
      }
      if (this.ctx.state !== 'running') return;
      this.playRadioStep(this.stepIdx++);
    }, 220);
  }

  private playRadioStep(step: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;

    if (this.stationId === 'radio_marina') {
      // Coastal 1987 synthwave + mellow Indian pentatonic motif (C minor / Bhimpalasi flavour)
      const bassNotes = [130.81, 130.81, 155.56, 174.61, 196.0, 174.61, 155.56, 116.54];
      const leadNotes = [523.25, 0, 622.25, 587.33, 523.25, 466.16, 392.0, 0, 523.25, 622.25, 698.46, 0, 622.25, 523.25, 466.16, 392.0];
      const bFreq = bassNotes[Math.floor(step / 2) % bassNotes.length];
      if (step % 2 === 0) {
        this.synthNote(bFreq, 'triangle', 0.24, 0.25, now, 520);
      }
      const lFreq = leadNotes[step % leadNotes.length];
      if (lFreq > 0) {
        this.synthNote(lFreq, 'sine', 0.16, 0.18, now, 1800);
      }
    } else if (this.stationId === 'film_street') {
      // Upbeat 1987 Film Street disco-synth
      const bass = [146.83, 293.66, 146.83, 293.66, 174.61, 349.23, 196.0, 392.0];
      const lead = [587.33, 659.25, 783.99, 659.25, 880.0, 0, 783.99, 659.25];
      this.synthNote(bass[step % bass.length], 'sawtooth', 0.15, 0.16, now, 700);
      if (step % 2 === 1) {
        const lf = lead[Math.floor(step / 2) % lead.length];
        if (lf > 0) this.synthNote(lf, 'square', 0.09, 0.13, now, 1900);
      }
    } else if (this.stationId === 'harbour_bass') {
      // Moody Harbour Noir bassline
      const bass = [98.0, 0, 98.0, 116.54, 130.81, 0, 116.54, 87.31];
      const bf = bass[step % bass.length];
      if (bf > 0) {
        this.synthNote(bf, 'sawtooth', 0.22, 0.22, now, 360);
      }
      if (step % 4 === 0) {
        this.synthNote(55, 'sine', 0.25, 0.28, now, 200);
      }
    }
  }

  private synthNote(
    freq: number,
    type: OscillatorType,
    vol: number,
    dur: number,
    startTime: number,
    cutoff: number
  ): void {
    if (!this.ctx || !this.musicGain) return;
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
    gain.connect(this.musicGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  private playRadioClick(): void {
    this.tone(920, 440, 'square', 0.06, 0.08);
  }

  public playMelee(heavy: boolean): void {
    this.tone(heavy ? 180 : 220, 62, 'triangle', heavy ? 0.16 : 0.11, 0.24);
  }

  public playGunshot(isSmg: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = isSmg ? 0.08 : 0.14;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.25));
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
    gain.connect(this.masterGain);
    src.start(now);

    this.tone(isSmg ? 240 : 185, 55, 'sawtooth', 0.08, 0.2);
  }

  public playHit(): void {
    this.tone(160, 48, 'sawtooth', 0.11, 0.26);
  }

  public playCrash(intensity = 1): void {
    const v = Math.min(0.45, 0.18 + intensity * 0.2);
    this.tone(115, 32, 'sawtooth', 0.22, v);
  }

  public playHorn(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    // Classic coastal dual-tone auto/sedan horn
    this.toneAt(420, 420, 'sawtooth', 0.14, 0.15, now);
    this.toneAt(530, 530, 'sawtooth', 0.14, 0.12, now);
    this.toneAt(420, 420, 'sawtooth', 0.16, 0.15, now + 0.18);
    this.toneAt(530, 530, 'sawtooth', 0.16, 0.12, now + 0.18);
  }

  public playSirenChirp(): void {
    this.tone(620, 1080, 'sine', 0.22, 0.11);
  }

  public playPickup(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.toneAt(587.33, 587.33, 'triangle', 0.09, 0.2, now);
    this.toneAt(880, 880, 'triangle', 0.14, 0.22, now + 0.08);
  }

  public playStuntWhoosh(): void {
    this.tone(240, 720, 'sine', 0.45, 0.18);
  }

  public playTypeTick(): void {
    this.tone(720 + Math.random() * 120, 680, 'square', 0.025, 0.04);
  }

  public playMissionPassed(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [392.0, 493.88, 587.33, 783.99];
    notes.forEach((n, idx) => {
      this.toneAt(n, n, 'triangle', 0.28, 0.22, now + idx * 0.11);
    });
  }

  public playWastedSting(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.toneAt(220, 110, 'sawtooth', 0.7, 0.24, now);
    this.toneAt(164.81, 82.41, 'triangle', 0.85, 0.26, now + 0.05);
  }

  public playExplosion(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const dur = 0.55;
    const buf = this.ctx.createBuffer(1, Math.floor(this.ctx.sampleRate * dur), this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (data.length * 0.35));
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
    gain.connect(this.masterGain);
    src.start(now);
    this.tone(95, 24, 'sine', 0.45, 0.4);
  }

  private tone(
    startFreq: number,
    endFreq: number,
    type: OscillatorType,
    dur: number,
    vol: number
  ): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.toneAt(startFreq, endFreq, type, dur, vol, this.ctx.currentTime);
  }

  private toneAt(
    startFreq: number,
    endFreq: number,
    type: OscillatorType,
    dur: number,
    vol: number,
    startTime: number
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
    gain.connect(this.masterGain);
    osc.start(startTime);
    osc.stop(startTime + dur + 0.02);
  }

  public dispose(): void {
    if (this.stepTimer !== null) window.clearInterval(this.stepTimer);
    if (this.rainSource) {
      try {
        this.rainSource.stop();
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

### `src/game/save.ts`

```ts
import { GameSettings, SaveState } from './types';

const SAVE_KEY = 'marina_nights_save_v1';
const SETTINGS_KEY = 'marina_nights_settings_v1';

export const DEFAULT_SAVE: SaveState = {
  cash: 150,
  completedMissionIds: [],
  currentMissionIndex: 0,
  unlockedWeapons: ['fists'],
  collectedReels: [],
  completedJumps: [],
  respect: 0,
};

export const DEFAULT_SETTINGS: GameSettings = {
  crtScanlines: false,
  rainIntensity: 'monsoon',
  muted: false,
  radioEnabled: true,
  sandboxUnlockAll: false,
};

export function loadSaveState(): SaveState {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return { ...DEFAULT_SAVE };
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    return {
      ...DEFAULT_SAVE,
      ...parsed,
      completedMissionIds: Array.isArray(parsed.completedMissionIds) ? parsed.completedMissionIds : [],
      unlockedWeapons: Array.isArray(parsed.unlockedWeapons) && parsed.unlockedWeapons.length > 0
        ? parsed.unlockedWeapons
        : ['fists'],
      collectedReels: Array.isArray(parsed.collectedReels) ? parsed.collectedReels : [],
      completedJumps: Array.isArray(parsed.completedJumps) ? parsed.completedJumps : [],
    };
  } catch {
    return { ...DEFAULT_SAVE };
  }
}

export function hasSavedProgress(): boolean {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw) as Partial<SaveState>;
    return (parsed.completedMissionIds?.length ?? 0) > 0 || (parsed.cash ?? 0) > 150;
  } catch {
    return false;
  }
}

export function persistSaveState(state: SaveState): void {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(state));
  } catch {
    // ignore storage quota errors
  }
}

export function resetSaveState(): SaveState {
  try {
    localStorage.removeItem(SAVE_KEY);
  } catch {
    // ignore
  }
  return { ...DEFAULT_SAVE };
}

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<GameSettings>) };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function persistSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore
  }
}
```

### `src/game/engine.ts`

```ts
import { MarinaAudio } from './audio';
import { MAIN_MISSIONS } from './missions';
import {
  BuildingRect,
  GameSettings,
  HudSnapshot,
  MissionData,
  ObjectiveData,
  SaveState,
  VehicleKind,
  WeaponId,
} from './types';
import {
  BAY_EAST_X,
  BUILDINGS,
  DISTRICT_LABELS,
  FILM_REELS,
  getDistrictAt,
  INITIAL_PARKED_VEHICLES,
  LANDMARKS,
  LAUNDRY_LINES,
  PALM_TREES,
  RADIO_STATIONS,
  ROADS,
  SEA_START_Y,
  STREET_LAMPS,
  STUNT_RAMPS,
  VEHICLE_SPECS,
  WEAPONS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './worldData';

interface VehicleEntity {
  id: number;
  kind: VehicleKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  isTraffic: boolean;
  isPolice: boolean;
  isMissionVehicle?: boolean;
  driverIsPlayer: boolean;
  airTimer: number; // for stunt jumps!
  sirenPhase: number;
  aiLaneDir: number; // 0:E,1:S,2:W,3:N
  aiTurnCooldown: number;
  hitFlash: number;
}

interface NpcEntity {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  hp: number;
  maxHp: number;
  role: 'civilian' | 'enemy' | 'police' | 'ally' | 'boss';
  name?: string;
  shirtColor: string;
  hasUmbrella: boolean;
  umbrellaColor: string;
  weapon: WeaponId;
  fireCooldown: number;
  aiTimer: number;
  windupTimer: number; // visible telegraph before boss/heavy burst
  hitFlash: number;
  targetX: number;
  targetY: number;
  isMissionTarget?: boolean;
}

interface BulletEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  damage: number;
  fromPlayerOrAlly: boolean;
  life: number;
  color: string;
}

interface ParticleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface SkidMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  alpha: number;
}

interface RainDrop {
  x: number;
  y: number;
  len: number;
  speed: number;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMissionPassed: (mission: MissionData, cashEarned: number) => void;
  onPlayerDown: (reason: 'WASTED' | 'BUSTED') => void;
  onSaveChanged: (save: SaveState) => void;
  onTogglePause: () => void;
  onToggleMap: () => void;
  onStartOutroCutscene: (mission: MissionData) => void;
}

export class MarinaEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private audio: MarinaAudio;
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;

  private mode: 'TITLE_DEMO' | 'PLAYING' | 'PAUSED' = 'TITLE_DEMO';
  private settings: GameSettings;
  private save: SaveState;

  // Player state
  private player = {
    x: 520,
    y: 1835,
    vx: 0,
    vy: 0,
    angle: 0,
    hp: 100,
    maxHp: 100,
    armour: 50,
    maxArmour: 100,
    weapon: 'fists' as WeaponId,
    attackCooldown: 0,
    meleeSwingTimer: 0,
    hitFlash: 0,
    vehicleId: null as number | null,
    walkCycle: 0,
  };

  // Camera
  private cam = {
    x: 2320,
    y: 720,
    shake: 0,
    demoTime: 0,
  };

  // Juice timers
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private worldTime = 0;
  private timeOfDay: 'night' | 'dawn' | 'monsoon_storm' | 'sunrise' = 'night';

  // Wanted System
  private wantedLevel = 0;
  private wantedHeat = 0;
  private wantedCooldown = 0;
  private policeSpawnTimer = 0;
  private sirenTimer = 0;

  // Radio
  private radioIndex = 0;
  private radioPopupTimer = 0;

  // Toast
  private toastText: string | null = null;
  private toastTimer = 0;

  // Active Mission State
  private activeMission: MissionData | null = null;
  private objectiveIdx = 0;
  private raceWaypointIdx = 0;
  private surviveTimer = 0;
  private missionTimer: number | null = null;
  private missionTargetKillCount = 0;
  private missionTargetKilled = 0;
  private customWaypoint: { x: number; y: number } | null = null;

  // Entities (pooled/capped)
  private nextEntityId = 1;
  private vehicles: VehicleEntity[] = [];
  private npcs: NpcEntity[] = [];
  private bullets: BulletEntity[] = [];
  private particles: ParticleEntity[] = [];
  private skids: SkidMark[] = [];
  private raindrops: RainDrop[] = [];
  private trafficSpawnTimer = 0;

  // Input state
  private heldKeys = new Set<string>();
  private mouseScreenX = 0;
  private mouseScreenY = 0;
  private mouseDown = false;
  private boundKeyDown: (e: KeyboardEvent) => void;
  private boundKeyUp: (e: KeyboardEvent) => void;
  private boundBlur: () => void;
  private boundMouseMove: (e: MouseEvent) => void;
  private boundMouseDown: (e: MouseEvent) => void;
  private boundMouseUp: (e: MouseEvent) => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundResize: () => void;

  private viewW = 1280;
  private viewH = 720;

  constructor(
    canvas: HTMLCanvasElement,
    audio: MarinaAudio,
    initialSave: SaveState,
    initialSettings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not initialize 2D context');
    this.ctx = context;
    this.audio = audio;
    this.save = { ...initialSave };
    this.settings = { ...initialSettings };
    this.callbacks = callbacks;

    this.initRaindrops();
    this.seedInitialWorld();

    this.boundKeyDown = this.handleKeyDown.bind(this);
    this.boundKeyUp = this.handleKeyUp.bind(this);
    this.boundBlur = this.handleBlur.bind(this);
    this.boundMouseMove = this.handleMouseMove.bind(this);
    this.boundMouseDown = this.handleMouseDown.bind(this);
    this.boundMouseUp = this.handleMouseUp.bind(this);
    this.boundWheel = this.handleWheel.bind(this);
    this.boundResize = this.handleResize.bind(this);

    window.addEventListener('keydown', this.boundKeyDown);
    window.addEventListener('keyup', this.boundKeyUp);
    window.addEventListener('blur', this.boundBlur);
    canvas.addEventListener('mousemove', this.boundMouseMove);
    canvas.addEventListener('mousedown', this.boundMouseDown);
    window.addEventListener('mouseup', this.boundMouseUp);
    canvas.addEventListener('wheel', this.boundWheel, { passive: true });
    window.addEventListener('resize', this.boundResize);

    this.handleResize();
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public dispose(): void {
    if (this.rafId !== null) cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this.boundKeyDown);
    window.removeEventListener('keyup', this.boundKeyUp);
    window.removeEventListener('blur', this.boundBlur);
    this.canvas.removeEventListener('mousemove', this.boundMouseMove);
    this.canvas.removeEventListener('mousedown', this.boundMouseDown);
    window.removeEventListener('mouseup', this.boundMouseUp);
    this.canvas.removeEventListener('wheel', this.boundWheel);
    window.removeEventListener('resize', this.boundResize);
  }

  public setMode(mode: 'TITLE_DEMO' | 'PLAYING' | 'PAUSED'): void {
    this.mode = mode;
    if (mode !== 'PLAYING') {
      this.heldKeys.clear();
      this.mouseDown = false;
    }
    this.emitHud();
  }

  public updateSettings(settings: GameSettings): void {
    this.settings = { ...settings };
    this.audio.setMuted(settings.muted);
    this.audio.setRadioEnabled(settings.radioEnabled);
    this.initRaindrops();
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
    this.radioIndex = (this.radioIndex + 1) % RADIO_STATIONS.length;
    const st = RADIO_STATIONS[this.radioIndex];
    this.audio.setStation(st.id);
    this.radioPopupTimer = 4.0;
    this.emitHud();
  }

  public selectWeapon(w: WeaponId): void {
    if (this.save.unlockedWeapons.includes(w)) {
      this.player.weapon = w;
      this.emitHud();
    }
  }

  public respawnAtGarage(): void {
    const garage = LANDMARKS.gears_garage;
    this.player.x = garage.x;
    this.player.y = garage.y;
    this.player.hp = this.player.maxHp;
    this.player.armour = 50;
    this.player.vehicleId = null;
    this.wantedLevel = 0;
    this.wantedHeat = 0;
    this.wantedCooldown = 0;
    this.bullets = [];
    this.npcs = this.npcs.filter((n) => n.role === 'civilian');
    this.activeMission = null;
    this.missionTimer = null;
    this.timeOfDay = 'night';
    this.ensureNearbyVehicle(garage.x - 55, garage.y + 45, 'rusty_sedan');
    this.showToast("Back at Gears' Garage · Free Roam");
    this.emitHud();
  }

  public startMission(mission: MissionData): void {
    this.activeMission = mission;
    this.objectiveIdx = 0;
    this.raceWaypointIdx = 0;
    this.surviveTimer = 0;
    this.missionTimer = null;
    this.wantedLevel = 0;
    this.wantedHeat = 0;
    this.wantedCooldown = 0;
    this.bullets = [];
    this.timeOfDay = mission.timeOfDay ?? 'night';

    // Heal player slightly and restore partial armour for crisp mission pacing
    this.player.hp = this.player.maxHp;
    this.player.armour = Math.max(this.player.armour, 65);
    this.player.vehicleId = null;

    // Clear previous mission NPCs
    this.npcs = this.npcs.filter((n) => n.role === 'civilian');

    // Place player at mission start landmark (on the street safely outside buildings)
    const startLm = LANDMARKS[mission.startMarker] ?? LANDMARKS.gears_garage;
    const safeStart = this.findSafeSpotNear(startLm.x, startLm.y);
    this.player.x = safeStart.x;
    this.player.y = safeStart.y;
    this.cam.x = this.player.x;
    this.cam.y = this.player.y;

    // Ensure a reliable vehicle is nearby if mission starts on foot
    if (mission.id !== 'm01_gate_open') {
      const defaultRide: VehicleKind =
        mission.act >= 4 ? 'armoured_van' : mission.act >= 2 ? 'sports_coupe' : 'rusty_sedan';
      this.ensureNearbyVehicle(safeStart.x + 72, safeStart.y + 24, defaultRide);
    }

    // Unlock weapon early if mission gives pipe/pistol on start
    if (mission.id === 'm02_static_on_the_line' && !this.save.unlockedWeapons.includes('pipe')) {
      this.grantWeapon('pipe');
    }
    if (mission.number >= 3 && !this.save.unlockedWeapons.includes('pistol')) {
      this.grantWeapon('pistol');
    }
    if (mission.number >= 8 && !this.save.unlockedWeapons.includes('smg')) {
      this.grantWeapon('smg');
    }

    this.activateCurrentObjective();
    this.emitHud();
  }

  public startFreeRoam(): void {
    this.activeMission = null;
    this.missionTimer = null;
    this.timeOfDay = 'night';
    const garage = LANDMARKS.gears_garage;
    const spot = this.findSafeSpotNear(garage.x, garage.y);
    this.player.x = spot.x;
    this.player.y = spot.y;
    this.player.hp = this.player.maxHp;
    this.player.armour = Math.max(this.player.armour, 60);
    this.player.vehicleId = null;
    this.cam.x = this.player.x;
    this.cam.y = this.player.y;
    this.ensureNearbyVehicle(spot.x - 65, spot.y + 28, 'sports_coupe');
    this.showToast('Free Roam in Marina · Open Mission Log (Esc) anytime');
    this.emitHud();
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
    const count =
      this.settings.rainIntensity === 'storm'
        ? 180
        : this.settings.rainIntensity === 'light'
          ? 55
          : 110;
    this.raindrops = [];
    for (let i = 0; i < count; i++) {
      this.raindrops.push({
        x: Math.random() * 1920,
        y: Math.random() * 1080,
        len: 12 + Math.random() * 18,
        speed: 520 + Math.random() * 280,
      });
    }
  }

  private seedInitialWorld(): void {
    this.vehicles = [];
    for (const v of INITIAL_PARKED_VEHICLES) {
      this.spawnVehicle(v.kind, v.x, v.y, v.angle, false);
    }
  }

  private spawnVehicle(
    kind: VehicleKind,
    x: number,
    y: number,
    angle: number,
    isTraffic: boolean,
    isMissionVehicle = false
  ): VehicleEntity {
    const spec = VEHICLE_SPECS[kind];
    const safe = this.findSafeSpotNear(x, y);
    const ent: VehicleEntity = {
      id: this.nextEntityId++,
      kind,
      x: safe.x,
      y: safe.y,
      vx: 0,
      vy: 0,
      angle,
      hp: spec.maxHp,
      maxHp: spec.maxHp,
      isTraffic,
      isPolice: kind === 'police_cruiser',
      isMissionVehicle,
      driverIsPlayer: false,
      airTimer: 0,
      sirenPhase: Math.random() * 6,
      aiLaneDir: Math.floor(Math.random() * 4),
      aiTurnCooldown: 1 + Math.random() * 2,
      hitFlash: 0,
    };
    this.vehicles.push(ent);
    return ent;
  }

  private ensureNearbyVehicle(x: number, y: number, kind: VehicleKind): VehicleEntity {
    const existing = this.vehicles.find(
      (v) => !v.driverIsPlayer && Math.hypot(v.x - x, v.y - y) < 160 && v.kind === kind
    );
    if (existing) return existing;
    return this.spawnVehicle(kind, x, y, 0, false, true);
  }

  private findSafeSpotNear(x: number, y: number): { x: number; y: number } {
    const clampedX = Math.max(240, Math.min(BAY_EAST_X - 40, x));
    const clampedY = Math.max(280, Math.min(WORLD_HEIGHT - 80, y));
    if (!this.collidesBuilding(clampedX, clampedY, 22)) {
      return { x: clampedX, y: clampedY };
    }
    for (let r = 36; r <= 240; r += 36) {
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
        const tx = clampedX + Math.cos(a) * r;
        const ty = clampedY + Math.sin(a) * r;
        if (
          tx > 220 &&
          tx < BAY_EAST_X - 30 &&
          ty > 260 &&
          ty < SEA_START_Y - 20 &&
          !this.collidesBuilding(tx, ty, 24)
        ) {
          return { x: tx, y: ty };
        }
      }
    }
    return { x: 1180, y: 1960 };
  }

  private activateCurrentObjective(): void {
    if (!this.activeMission) return;
    const obj = this.activeMission.objectives[this.objectiveIdx];
    if (!obj) return;

    this.surviveTimer = obj.type === 'SURVIVE_TIME' ? obj.value ?? 20 : 0;
    this.raceWaypointIdx = 0;
    this.missionTimer = obj.timeLimit ?? null;
    this.missionTargetKillCount = 0;
    this.missionTargetKilled = 0;

    if (obj.triggerWanted && obj.triggerWanted > this.wantedLevel) {
      this.setWantedLevel(obj.triggerWanted);
    }

    const lm = LANDMARKS[obj.targetMarker] ?? LANDMARKS.gears_garage;

    if (obj.spawnVehicle) {
      this.ensureNearbyVehicle(lm.x + 56, lm.y + 18, obj.spawnVehicle);
    }

    if (obj.type === 'KILL_TARGET') {
      const count = obj.value ?? 4;
      this.spawnMissionEnemies(lm.x, lm.y, count, obj.enemyGroup ?? 'loan_sharks');
      this.missionTargetKillCount = count;
    }

    if (obj.type === 'SURVIVE_TIME') {
      this.spawnMissionEnemies(lm.x, lm.y, 4, obj.enemyGroup ?? 'zafar_gang');
    }

    if (obj.withAllies) {
      this.spawnMissionAllies(this.player.x, this.player.y, 3);
    }
  }

  private spawnMissionEnemies(
    cx: number,
    cy: number,
    count: number,
    group: NonNullable<ObjectiveData['enemyGroup']>
  ): void {
    for (let i = 0; i < count; i++) {
      const isBoss = group === 'boss_rathnavel' && i === 0;
      const angle = (i / Math.max(1, count)) * Math.PI * 2;
      const dist = isBoss ? 120 : 95 + Math.random() * 90;
      const pos = this.findSafeSpotNear(cx + Math.cos(angle) * dist, cy + Math.sin(angle) * dist);
      const shirtColor = isBoss
        ? '#ffd166'
        : group === 'police'
          ? '#38bdf8'
          : group === 'zafar_gang'
            ? '#f97316'
            : group === 'rathnavel_guards'
              ? '#e11d48'
              : '#a855f7';
      const weapon: WeaponId = isBoss
        ? 'smg'
        : group === 'loan_sharks'
          ? i % 2 === 0
            ? 'pipe'
            : 'pistol'
          : group === 'rathnavel_guards'
            ? 'smg'
            : 'pistol';
      this.npcs.push({
        id: this.nextEntityId++,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        angle: Math.random() * Math.PI * 2,
        hp: isBoss ? 420 : group === 'rathnavel_guards' ? 75 : 55,
        maxHp: isBoss ? 420 : group === 'rathnavel_guards' ? 75 : 55,
        role: isBoss ? 'boss' : 'enemy',
        name: isBoss ? 'SELVAM RATHNAVEL "THE MAHARAJA"' : undefined,
        shirtColor,
        hasUmbrella: false,
        umbrellaColor: '#000',
        weapon,
        fireCooldown: 0.6 + Math.random() * 0.6,
        aiTimer: Math.random() * 0.3,
        windupTimer: 0,
        hitFlash: 0,
        targetX: pos.x,
        targetY: pos.y,
        isMissionTarget: true,
      });
    }
  }

  private spawnMissionAllies(cx: number, cy: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const pos = this.findSafeSpotNear(cx + Math.cos(a) * 65, cy + Math.sin(a) * 65);
      this.npcs.push({
        id: this.nextEntityId++,
        x: pos.x,
        y: pos.y,
        vx: 0,
        vy: 0,
        angle: 0,
        hp: 140,
        maxHp: 140,
        role: 'ally',
        shirtColor: '#10b981',
        hasUmbrella: false,
        umbrellaColor: '#000',
        weapon: 'pistol',
        fireCooldown: 0.4,
        aiTimer: 0.1,
        windupTimer: 0,
        hitFlash: 0,
        targetX: pos.x,
        targetY: pos.y,
      });
    }
  }

  private completeObjective(): void {
    if (!this.activeMission) return;
    this.audio.playPickup();
    this.objectiveIdx++;
    if (this.objectiveIdx >= this.activeMission.objectives.length) {
      this.finishMission();
    } else {
      this.showToast('Objective Complete');
      this.activateCurrentObjective();
      this.emitHud();
    }
  }

  private finishMission(): void {
    const completed = this.activeMission;
    if (!completed) return;
    this.activeMission = null;
    this.missionTimer = null;
    this.wantedLevel = 0;
    this.wantedHeat = 0;
    this.wantedCooldown = 0;

    // Clear mission hostiles & allies cleanly
    this.npcs = this.npcs.filter((n) => n.role === 'civilian');

    // Apply rewards
    const newCompletedIds = completed.isSide
      ? this.save.completedMissionIds
      : Array.from(new Set([...this.save.completedMissionIds, completed.id]));

    const nextIdx = completed.isSide
      ? this.save.currentMissionIndex
      : Math.min(
          MAIN_MISSIONS.length - 1,
          Math.max(this.save.currentMissionIndex, completed.number)
        );

    const unlockedWeapons = [...this.save.unlockedWeapons];
    if (completed.unlocksWeapon && !unlockedWeapons.includes(completed.unlocksWeapon)) {
      unlockedWeapons.push(completed.unlocksWeapon);
      this.player.weapon = completed.unlocksWeapon;
    }

    // Side Beat Cop rewards armour
    if (completed.id === 's03_beat_cop') {
      this.player.armour = this.player.maxArmour;
    }

    this.save = {
      ...this.save,
      cash: this.save.cash + completed.rewardCash,
      completedMissionIds: newCompletedIds,
      currentMissionIndex: nextIdx,
      unlockedWeapons,
      respect: this.save.respect + (completed.isSide ? 15 : 50),
    };

    this.callbacks.onSaveChanged({ ...this.save });
    this.audio.playMissionPassed();

    if (completed.outroCutscene && completed.outroCutscene.length > 0) {
      this.callbacks.onStartOutroCutscene(completed);
    } else {
      this.callbacks.onMissionPassed(completed, completed.rewardCash);
    }
    this.emitHud();
  }

  private setWantedLevel(stars: number): void {
    const clamped = Math.max(0, Math.min(5, Math.round(stars)));
    if (clamped > this.wantedLevel) {
      this.audio.playSirenChirp();
      this.wantedCooldown = 14 + clamped * 3;
    }
    this.wantedLevel = clamped;
    this.wantedHeat = clamped * 20;
  }

  private addWantedHeat(amount: number): void {
    this.wantedHeat = Math.min(100, this.wantedHeat + amount);
    const newLevel = Math.min(5, Math.ceil(this.wantedHeat / 20));
    if (newLevel > this.wantedLevel) {
      this.wantedLevel = newLevel;
      this.audio.playSirenChirp();
    }
    this.wantedCooldown = Math.max(this.wantedCooldown, 12 + this.wantedLevel * 3);
  }

  // =========================================================
  // INPUT HANDLERS
  // =========================================================
  private handleResize(): void {
    const rect = this.canvas.parentElement?.getBoundingClientRect();
    const w = Math.max(320, Math.floor(rect?.width ?? window.innerWidth));
    const h = Math.max(240, Math.floor(rect?.height ?? window.innerHeight));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.viewW = w;
    this.viewH = h;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  private handleBlur(): void {
    this.heldKeys.clear();
    this.mouseDown = false;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const key = e.key.toLowerCase();
    if (this.mode !== 'PLAYING') return;

    this.audio.unlock();

    if (key === 'escape') {
      e.preventDefault();
      this.callbacks.onTogglePause();
      return;
    }
    if (key === 'm') {
      e.preventDefault();
      this.callbacks.onToggleMap();
      return;
    }
    if (key === 'r' && !e.repeat) {
      this.cycleRadio();
      return;
    }
    if (key === 'h' && !e.repeat && this.player.vehicleId !== null) {
      this.audio.playHorn();
      this.spawnBurst(this.player.x, this.player.y, '#ffd166', 5, 70);
      return;
    }
    if ((key === 'f' || key === 'e') && !e.repeat) {
      this.handleInteractOrVehicle();
      return;
    }
    if (key === 'q' && !e.repeat) {
      const idx = this.save.unlockedWeapons.indexOf(this.player.weapon);
      const next = this.save.unlockedWeapons[(idx + 1) % this.save.unlockedWeapons.length];
      if (next) this.selectWeapon(next);
      return;
    }
    if (key === '1') this.selectWeapon('fists');
    if (key === '2') this.selectWeapon('pipe');
    if (key === '3') this.selectWeapon('pistol');
    if (key === '4') this.selectWeapon('smg');

    if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(key)) {
      e.preventDefault();
    }
    this.heldKeys.add(key);
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.heldKeys.delete(e.key.toLowerCase());
  }

  private handleMouseMove(e: MouseEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
  }

  private handleMouseDown(e: MouseEvent): void {
    if (e.button !== 0 || this.mode !== 'PLAYING') return;
    this.audio.unlock();
    this.mouseDown = true;
  }

  private handleMouseUp(): void {
    this.mouseDown = false;
  }

  private handleWheel(e: WheelEvent): void {
    if (this.mode !== 'PLAYING') return;
    const list = this.save.unlockedWeapons;
    if (list.length <= 1) return;
    const idx = list.indexOf(this.player.weapon);
    const dir = e.deltaY > 0 ? 1 : -1;
    this.player.weapon = list[(idx + dir + list.length) % list.length];
    this.emitHud();
  }

  private handleInteractOrVehicle(): void {
    // 1. Check active INTERACT objective nearby first
    if (this.activeMission) {
      const obj = this.activeMission.objectives[this.objectiveIdx];
      if (obj && obj.type === 'INTERACT') {
        const lm = LANDMARKS[obj.targetMarker];
        if (lm && Math.hypot(this.player.x - lm.x, this.player.y - lm.y) < 110) {
          this.spawnBurst(lm.x, lm.y, '#00e5ff', 14, 130);
          this.completeObjective();
          return;
        }
      }
    }

    // 2. Exit current vehicle
    if (this.player.vehicleId !== null) {
      const v = this.vehicles.find((veh) => veh.id === this.player.vehicleId);
      if (v) {
        v.driverIsPlayer = false;
        const exitAngle = v.angle - Math.PI / 2;
        const spot = this.findSafeSpotNear(
          v.x + Math.cos(exitAngle) * 34,
          v.y + Math.sin(exitAngle) * 34
        );
        this.player.x = spot.x;
        this.player.y = spot.y;
      }
      this.player.vehicleId = null;
      this.emitHud();
      return;
    }

    // 3. Enter nearest vehicle
    let closest: VehicleEntity | null = null;
    let bestDist = 78;
    for (const v of this.vehicles) {
      const d = Math.hypot(v.x - this.player.x, v.y - this.player.y);
      if (d < bestDist) {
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
        this.addWantedHeat(15);
      }
      // Check ENTER_VEHICLE objective
      if (this.activeMission) {
        const obj = this.activeMission.objectives[this.objectiveIdx];
        if (obj && obj.type === 'ENTER_VEHICLE') {
          if (!obj.spawnVehicle || closest.kind === obj.spawnVehicle) {
            this.completeObjective();
          }
        }
      }
      this.emitHud();
    }
  }

  // =========================================================
  // MAIN SIMULATION LOOP
  // =========================================================
  private loop = (timestamp: number): void => {
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const clampedDt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (this.mode === 'TITLE_DEMO') {
      this.updateTitleDemo(clampedDt);
      this.render();
    } else if (this.mode === 'PLAYING') {
      this.updatePlaying(clampedDt);
      this.render();
    } else {
      // PAUSED: keep rendering static frame cleanly
      this.render();
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private updateTitleDemo(dt: number): void {
    this.worldTime += dt;
    this.cam.demoTime += dt;
    // Smooth atmospheric night-city sweep through Film Street, Neon Lotus, Marina Promenade, Lighthouse
    const t = this.cam.demoTime * 0.14;
    const stops = [
      { x: 2350, y: 780 }, // Film Street & Regal Cinema
      { x: 2940, y: 1080 }, // Neon Lotus
      { x: 2400, y: 2150 }, // Marina Promenade
      { x: 860, y: 2320 }, // Sundari Dock & Lighthouse
      { x: 1200, y: 1200 }, // Old Town Bazaar
    ];
    const seg = Math.floor(t) % stops.length;
    const next = (seg + 1) % stops.length;
    const frac = t - Math.floor(t);
    const smooth = frac * frac * (3 - 2 * frac);
    this.cam.x = stops[seg].x + (stops[next].x - stops[seg].x) * smooth;
    this.cam.y = stops[seg].y + (stops[next].y - stops[seg].y) * smooth;

    this.updateAmbientTraffic(dt);
    this.updateRain(dt);
  }

  private updatePlaying(rawDt: number): void {
    this.worldTime += rawDt;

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

    this.updatePlayer(dt);
    this.updateVehicles(dt);
    this.updateAmbientTraffic(dt);
    this.updateNpcs(dt);
    this.updateBullets(dt);
    this.updateParticles(dt);
    this.updateWantedSystem(dt);
    this.updateCollectiblesAndStunts(dt);
    this.updateMissionProgress(dt);
    this.updateRain(rawDt);

    // Smooth camera follow + slight look-ahead
    const lookAheadX = this.player.vehicleId !== null ? this.player.vx * 0.28 : 0;
    const lookAheadY = this.player.vehicleId !== null ? this.player.vy * 0.28 : 0;
    const targetCamX = Math.max(
      this.viewW * 0.35,
      Math.min(WORLD_WIDTH - this.viewW * 0.35, this.player.x + lookAheadX)
    );
    const targetCamY = Math.max(
      this.viewH * 0.35,
      Math.min(WORLD_HEIGHT - this.viewH * 0.35, this.player.y + lookAheadY)
    );
    this.cam.x += (targetCamX - this.cam.x) * Math.min(1, dt * 7.5);
    this.cam.y += (targetCamY - this.cam.y) * Math.min(1, dt * 7.5);
    this.cam.shake = Math.max(0, this.cam.shake - rawDt * 28);

    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.08) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updatePlayer(dt: number): void {
    this.player.attackCooldown = Math.max(0, this.player.attackCooldown - dt);
    this.player.meleeSwingTimer = Math.max(0, this.player.meleeSwingTimer - dt);
    this.player.hitFlash = Math.max(0, this.player.hitFlash - dt);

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

    // On-foot 8-direction movement
    let ix = 0;
    let iy = 0;
    if (this.heldKeys.has('w') || this.heldKeys.has('arrowup')) iy -= 1;
    if (this.heldKeys.has('s') || this.heldKeys.has('arrowdown')) iy += 1;
    if (this.heldKeys.has('a') || this.heldKeys.has('arrowleft')) ix -= 1;
    if (this.heldKeys.has('d') || this.heldKeys.has('arrowright')) ix += 1;

    const mag = Math.hypot(ix, iy);
    const sprinting = this.heldKeys.has('shift');
    const speed = sprinting ? 215 : 148;
    if (mag > 0) {
      ix /= mag;
      iy /= mag;
      this.player.vx = ix * speed;
      this.player.vy = iy * speed;
      this.player.walkCycle += dt * (sprinting ? 14 : 9);
    } else {
      this.player.vx = 0;
      this.player.vy = 0;
    }

    // Move with smooth wall sliding
    const nextX = this.player.x + this.player.vx * dt;
    const nextY = this.player.y + this.player.vy * dt;
    if (!this.isBlockedForFoot(nextX, this.player.y, 12)) this.player.x = nextX;
    if (!this.isBlockedForFoot(this.player.x, nextY, 12)) this.player.y = nextY;

    // Aim toward mouse cursor (or movement direction if mouse hasn't moved)
    const worldMouseX = this.cam.x - this.viewW / 2 + this.mouseScreenX;
    const worldMouseY = this.cam.y - this.viewH / 2 + this.mouseScreenY;
    if (this.mouseScreenX !== 0 || this.mouseScreenY !== 0) {
      this.player.angle = Math.atan2(worldMouseY - this.player.y, worldMouseX - this.player.x);
    } else if (mag > 0) {
      this.player.angle = Math.atan2(iy, ix);
    }

    // Attack / Fire on Left Click or Spacebar on foot
    if ((this.mouseDown || this.heldKeys.has(' ')) && this.player.attackCooldown <= 0) {
      this.performPlayerAttack();
    }
  }

  private performPlayerAttack(): void {
    const spec = WEAPONS[this.player.weapon];
    this.player.attackCooldown = spec.cooldown;

    if (spec.isMelee) {
      this.player.meleeSwingTimer = 0.16;
      this.audio.playMelee(spec.id === 'pipe');
      const reachX = this.player.x + Math.cos(this.player.angle) * (spec.range * 0.65);
      const reachY = this.player.y + Math.sin(this.player.angle) * (spec.range * 0.65);
      let hitSomeone = false;
      for (const npc of this.npcs) {
        if (npc.role === 'ally') continue;
        if (Math.hypot(npc.x - reachX, npc.y - reachY) < spec.range * 0.72) {
          this.damageNpc(npc, spec.damage, true);
          hitSomeone = true;
        }
      }
      if (hitSomeone) {
        this.hitstopTimer = 0.04;
        this.cam.shake = Math.max(this.cam.shake, 5);
      }
      return;
    }

    // Firearms (Pistol / SMG)
    this.audio.playGunshot(spec.id === 'smg');
    const spread = (Math.random() - 0.5) * spec.spread;
    const angle = this.player.angle + spread;
    const speed = 760;
    const muzzleX = this.player.x + Math.cos(angle) * 18;
    const muzzleY = this.player.y + Math.sin(angle) * 18;
    this.bullets.push({
      x: muzzleX,
      y: muzzleY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      damage: spec.damage,
      fromPlayerOrAlly: true,
      life: spec.range / speed,
      color: spec.color,
    });
    this.spawnBurst(muzzleX, muzzleY, '#ffe082', 4, 110);
    this.cam.shake = Math.max(this.cam.shake, spec.id === 'smg' ? 2.8 : 4.2);

    // Firing near civilians or police raises minor heat
    if (this.wantedLevel === 0) {
      const nearbyCop = this.npcs.some(
        (n) => n.role === 'police' && Math.hypot(n.x - this.player.x, n.y - this.player.y) < 340
      );
      if (nearbyCop) this.addWantedHeat(20);
    }
  }

  private updateVehicles(dt: number): void {
    for (const v of this.vehicles) {
      const spec = VEHICLE_SPECS[v.kind];
      v.hitFlash = Math.max(0, v.hitFlash - dt);
      if (v.isPolice) v.sirenPhase += dt * 11;
      if (v.airTimer > 0) v.airTimer = Math.max(0, v.airTimer - dt);

      if (v.driverIsPlayer) {
        const throttle =
          (this.heldKeys.has('w') || this.heldKeys.has('arrowup') ? 1 : 0) -
          (this.heldKeys.has('s') || this.heldKeys.has('arrowdown') ? 1 : 0);
        const steer =
          (this.heldKeys.has('d') || this.heldKeys.has('arrowright') ? 1 : 0) -
          (this.heldKeys.has('a') || this.heldKeys.has('arrowleft') ? 1 : 0);
        const handbrake = this.heldKeys.has(' ');

        const fx = Math.cos(v.angle);
        const fy = Math.sin(v.angle);
        const rx = -fy;
        const ry = fx;

        let forwardVel = v.vx * fx + v.vy * fy;
        let lateralVel = v.vx * rx + v.vy * ry;

        if (throttle > 0) {
          forwardVel += spec.accel * dt;
        } else if (throttle < 0) {
          forwardVel -= spec.accel * 0.72 * dt;
        } else {
          forwardVel *= Math.exp(-2.1 * dt);
        }

        if (handbrake) {
          forwardVel *= Math.exp(-3.4 * dt);
        }

        forwardVel = Math.max(-spec.maxSpeed * 0.42, Math.min(spec.maxSpeed, forwardVel));

        const speedFactor = Math.min(1, Math.abs(forwardVel) / 115);
        const reverseSign = forwardVel >= -10 ? 1 : -1;
        const turnBoost = handbrake ? 1.32 : 1.0;
        v.angle += steer * spec.turnRate * turnBoost * speedFactor * reverseSign * dt;

        // Lateral friction (arcade drift physics from GDD Rule 5!)
        const grip = handbrake ? spec.driftGrip : spec.grip;
        lateralVel *= Math.exp(-grip * dt);

        const nfx = Math.cos(v.angle);
        const nfy = Math.sin(v.angle);
        const nrx = -nfy;
        const nry = nfx;
        v.vx = nfx * forwardVel + nrx * lateralVel;
        v.vy = nfy * forwardVel + nry * lateralVel;

        // Skid marks & wet spray when drifting or fast
        if ((Math.abs(lateralVel) > 65 || (handbrake && Math.abs(forwardVel) > 120)) && v.airTimer <= 0) {
          const rearX = v.x - nfx * (spec.length * 0.36);
          const rearY = v.y - nfy * (spec.length * 0.36);
          this.addSkid(rearX - nrx * 9, rearY - nry * 9, rearX - nrx * 9 - v.vx * dt, rearY - nry * 9 - v.vy * dt);
          this.addSkid(rearX + nrx * 9, rearY + nry * 9, rearX + nrx * 9 - v.vx * dt, rearY + nry * 9 - v.vy * dt);
          if (Math.random() < 0.45) {
            this.spawnParticle(rearX, rearY, -v.vx * 0.25 + (Math.random() - 0.5) * 40, -v.vy * 0.25 + (Math.random() - 0.5) * 40, 3, 'rgba(180,235,255,0.65)', 0.28);
          }
        } else if (Math.abs(forwardVel) > 150 && Math.random() < 0.25 && v.airTimer <= 0) {
          // Monsoon puddle water splash under tires
          const rearX = v.x - nfx * (spec.length * 0.3);
          const rearY = v.y - nfy * (spec.length * 0.3);
          this.spawnParticle(rearX, rearY, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 60, 2.5, 'rgba(130,220,255,0.55)', 0.22);
        }
      } else if (v.isPolice && this.wantedLevel > 0) {
        // Police chase AI
        const dx = this.player.x - v.x;
        const dy = this.player.y - v.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 60 && dist < 1100) {
          const desiredAngle = Math.atan2(dy, dx);
          const diff = normalizeAngle(desiredAngle - v.angle);
          v.angle += Math.max(-2.8 * dt, Math.min(2.8 * dt, diff));
          const chaseSpeed = Math.min(spec.maxSpeed * 0.78, 195 + this.wantedLevel * 28);
          v.vx = Math.cos(v.angle) * chaseSpeed;
          v.vy = Math.sin(v.angle) * chaseSpeed;
        } else {
          v.vx *= Math.exp(-4 * dt);
          v.vy *= Math.exp(-4 * dt);
        }
      } else if (v.isTraffic) {
        // Simple lane cruiser
        const dirAngles = [0, Math.PI / 2, Math.PI, -Math.PI / 2];
        v.angle = dirAngles[v.aiLaneDir % 4];
        const cruiseSpeed = 125;
        v.vx = Math.cos(v.angle) * cruiseSpeed;
        v.vy = Math.sin(v.angle) * cruiseSpeed;
        v.aiTurnCooldown -= dt;
      } else {
        // Parked vehicle friction
        v.vx *= Math.exp(-4.5 * dt);
        v.vy *= Math.exp(-4.5 * dt);
      }

      // Apply movement & check collisions
      const nx = v.x + v.vx * dt;
      const ny = v.y + v.vy * dt;
      const radius = spec.width * 0.55;

      const blockedX = this.isBlockedForVehicle(nx, v.y, radius);
      const blockedY = this.isBlockedForVehicle(v.x, ny, radius);

      if (!blockedX) {
        v.x = nx;
      } else {
        const impact = Math.abs(v.vx);
        if (v.driverIsPlayer && impact > 110) {
          this.handleVehicleCrash(v, impact);
        }
        v.vx *= -0.25;
        if (v.isTraffic) v.aiLaneDir = (v.aiLaneDir + 2) % 4;
      }

      if (!blockedY) {
        v.y = ny;
      } else {
        const impact = Math.abs(v.vy);
        if (v.driverIsPlayer && impact > 110) {
          this.handleVehicleCrash(v, impact);
        }
        v.vy *= -0.25;
        if (v.isTraffic) v.aiLaneDir = (v.aiLaneDir + 2) % 4;
      }

      // Vehicle-to-NPC ramming (when moving fast)
      const speed = Math.hypot(v.vx, v.vy);
      if (v.driverIsPlayer && speed > 135 && v.airTimer <= 0) {
        for (const npc of this.npcs) {
          if (npc.role === 'ally') continue;
          if (Math.hypot(npc.x - v.x, npc.y - v.y) < radius + 14) {
            this.damageNpc(npc, 75, true);
            this.cam.shake = Math.max(this.cam.shake, 4.5);
            if (npc.role === 'civilian' || npc.role === 'police') {
              this.addWantedHeat(22);
            }
          }
        }
      }
    }

    // Vehicle-to-vehicle soft separation
    for (let i = 0; i < this.vehicles.length; i++) {
      for (let j = i + 1; j < this.vehicles.length; j++) {
        const a = this.vehicles[i];
        const b = this.vehicles[j];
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
            this.handleVehicleCrash(a.driverIsPlayer ? a : b, relSpeed * 0.7);
            if (a.isPolice || b.isPolice) {
              this.addWantedHeat(24);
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

  private handleVehicleCrash(v: VehicleEntity, impactSpeed: number): void {
    const intensity = Math.min(1.5, impactSpeed / 260);
    this.audio.playCrash(intensity);
    this.cam.shake = Math.max(this.cam.shake, 5 + intensity * 7);
    if (impactSpeed > 250) {
      this.hitstopTimer = 0.035;
    }
    this.spawnBurst(v.x, v.y, '#ff9e3d', 8, 140);
    v.hp = Math.max(10, v.hp - intensity * 9);
    v.hitFlash = 0.12;
  }

  private updateAmbientTraffic(dt: number): void {
    this.trafficSpawnTimer -= dt;
    // Despawn far-away ambient traffic & civilians (GDD Rule 2: camera ring)
    this.vehicles = this.vehicles.filter((v) => {
      if (!v.isTraffic) return true;
      return Math.hypot(v.x - this.cam.x, v.y - this.cam.y) < 1350;
    });
    this.npcs = this.npcs.filter((n) => {
      if (n.role !== 'civilian') return true;
      return Math.hypot(n.x - this.cam.x, n.y - this.cam.y) < 1150;
    });

    if (this.trafficSpawnTimer > 0) return;
    this.trafficSpawnTimer = 0.9;

    // Maintain ~9 ambient vehicles near camera ring
    const trafficCount = this.vehicles.filter((v) => v.isTraffic).length;
    if (trafficCount < 9) {
      const road = ROADS[Math.floor(Math.random() * (ROADS.length - 1))];
      const rx = road.orientation === 'h'
        ? this.cam.x + (Math.random() < 0.5 ? -680 : 680)
        : road.x + road.w * 0.5 + (Math.random() < 0.5 ? -22 : 22);
      const ry = road.orientation === 'v'
        ? this.cam.y + (Math.random() < 0.5 ? -520 : 520)
        : road.y + road.h * 0.5 + (Math.random() < 0.5 ? -22 : 22);

      if (rx > 240 && rx < BAY_EAST_X - 80 && ry > 280 && ry < SEA_START_Y - 40) {
        const pool: VehicleKind[] = ['auto_rickshaw', 'auto_rickshaw', 'taxi', 'rusty_sedan', 'scooter', 'sports_coupe'];
        const kind = pool[Math.floor(Math.random() * pool.length)];
        const v = this.spawnVehicle(kind, rx, ry, 0, true);
        v.aiLaneDir = road.orientation === 'h' ? (Math.random() < 0.5 ? 0 : 2) : Math.random() < 0.5 ? 1 : 3;
      }
    }

    // Maintain ~14 pedestrians with colourful monsoon umbrellas on sidewalks near camera
    const civCount = this.npcs.filter((n) => n.role === 'civilian').length;
    if (civCount < 14) {
      const a = Math.random() * Math.PI * 2;
      const dist = 420 + Math.random() * 280;
      const px = this.cam.x + Math.cos(a) * dist;
      const py = this.cam.y + Math.sin(a) * dist;
      if (
        px > 260 &&
        px < BAY_EAST_X - 60 &&
        py > 280 &&
        py < SEA_START_Y - 40 &&
        !this.collidesBuilding(px, py, 16)
      ) {
        const umbrellaColors = ['#ff2e88', '#00e5ff', '#ffd166', '#ff9e3d', '#a855f7', '#38bdf8'];
        const shirtColors = ['#94a3b8', '#cbd5e1', '#f59e0b', '#ec4899', '#22d3ee'];
        this.npcs.push({
          id: this.nextEntityId++,
          x: px,
          y: py,
          vx: 0,
          vy: 0,
          angle: Math.random() * Math.PI * 2,
          hp: 30,
          maxHp: 30,
          role: 'civilian',
          shirtColor: shirtColors[Math.floor(Math.random() * shirtColors.length)],
          hasUmbrella: Math.random() < 0.72,
          umbrellaColor: umbrellaColors[Math.floor(Math.random() * umbrellaColors.length)],
          weapon: 'fists',
          fireCooldown: 1,
          aiTimer: Math.random() * 0.5,
          windupTimer: 0,
          hitFlash: 0,
          targetX: px + (Math.random() - 0.5) * 260,
          targetY: py + (Math.random() - 0.5) * 260,
        });
      }
    }
  }

  private updateNpcs(dt: number): void {
    for (const npc of this.npcs) {
      npc.hitFlash = Math.max(0, npc.hitFlash - dt);
      npc.fireCooldown = Math.max(0, npc.fireCooldown - dt);
      npc.aiTimer -= dt;

      if (npc.role === 'civilian') {
        if (npc.aiTimer <= 0) {
          npc.aiTimer = 0.4 + Math.random() * 0.4;
          const dx = npc.targetX - npc.x;
          const dy = npc.targetY - npc.y;
          if (Math.hypot(dx, dy) < 24) {
            npc.targetX = npc.x + (Math.random() - 0.5) * 260;
            npc.targetY = npc.y + (Math.random() - 0.5) * 260;
          }
          const a = Math.atan2(npc.targetY - npc.y, npc.targetX - npc.x);
          npc.angle = a;
          npc.vx = Math.cos(a) * 44;
          npc.vy = Math.sin(a) * 44;
        }
      } else if (npc.role === 'ally') {
        // Follow player & shoot nearest hostile
        const nearestEnemy = this.findNearestHostile(npc.x, npc.y, 440);
        if (nearestEnemy) {
          const dx = nearestEnemy.x - npc.x;
          const dy = nearestEnemy.y - npc.y;
          const dist = Math.hypot(dx, dy);
          npc.angle = Math.atan2(dy, dx);
          if (dist > 170) {
            npc.vx = (dx / dist) * 105;
            npc.vy = (dy / dist) * 105;
          } else {
            npc.vx = 0;
            npc.vy = 0;
          }
          if (npc.fireCooldown <= 0 && dist < 360) {
            npc.fireCooldown = 0.55;
            this.fireNpcBullet(npc, true);
          }
        } else {
          const dx = this.player.x - npc.x;
          const dy = this.player.y - npc.y;
          const dist = Math.hypot(dx, dy);
          if (dist > 85) {
            npc.angle = Math.atan2(dy, dx);
            npc.vx = (dx / dist) * 120;
            npc.vy = (dy / dist) * 120;
          } else {
            npc.vx = 0;
            npc.vy = 0;
          }
        }
      } else {
        // Hostile: enemy, police, or boss
        const dx = this.player.x - npc.x;
        const dy = this.player.y - npc.y;
        const dist = Math.hypot(dx, dy);
        const engageRange = npc.role === 'boss' ? 520 : 420;

        if (dist < engageRange) {
          npc.angle = Math.atan2(dy, dx);
          const isMelee = WEAPONS[npc.weapon].isMelee;
          const desiredDist = isMelee ? 28 : npc.role === 'boss' ? 165 : 155;

          if (dist > desiredDist) {
            const spd = npc.role === 'boss' ? 128 : npc.role === 'police' ? 118 : 102;
            npc.vx = (dx / dist) * spd;
            npc.vy = (dy / dist) * spd;
          } else {
            // Subtle strafing
            const strafe = Math.sin(this.worldTime * 2.4 + npc.id) * 55;
            npc.vx = -Math.sin(npc.angle) * strafe;
            npc.vy = Math.cos(npc.angle) * strafe;
          }

          // Visible windup telegraph for Boss & Police bursts
          if (npc.fireCooldown <= 0) {
            if (npc.role === 'boss' && npc.windupTimer <= 0) {
              npc.windupTimer = 0.45; // golden telegraph ring before 3-shot fan!
            } else if (npc.windupTimer > 0) {
              npc.windupTimer -= dt;
              if (npc.windupTimer <= 0) {
                // Fire 3-round fan
                for (const offset of [-0.18, 0, 0.18]) {
                  this.fireNpcBullet(npc, false, offset);
                }
                npc.fireCooldown = 1.05;
              }
            } else if (isMelee && dist < 44) {
              npc.fireCooldown = 0.85;
              this.damagePlayer(10);
            } else if (!isMelee && dist < 360) {
              npc.fireCooldown = npc.role === 'police' ? 0.9 : 1.05;
              this.fireNpcBullet(npc, false);
            }
          }
        } else {
          npc.vx *= 0.85;
          npc.vy *= 0.85;
        }
      }

      const nx = npc.x + npc.vx * dt;
      const ny = npc.y + npc.vy * dt;
      if (!this.isBlockedForFoot(nx, npc.y, 11)) npc.x = nx;
      if (!this.isBlockedForFoot(npc.x, ny, 11)) npc.y = ny;
    }
  }

  private findNearestHostile(x: number, y: number, maxRange: number): NpcEntity | null {
    let best: NpcEntity | null = null;
    let bestD = maxRange;
    for (const n of this.npcs) {
      if (n.role === 'enemy' || n.role === 'boss') {
        const d = Math.hypot(n.x - x, n.y - y);
        if (d < bestD) {
          bestD = d;
          best = n;
        }
      }
    }
    return best;
  }

  private fireNpcBullet(npc: NpcEntity, friendly: boolean, angleOffset = 0): void {
    const a = npc.angle + angleOffset + (Math.random() - 0.5) * 0.12;
    const speed = 520;
    this.bullets.push({
      x: npc.x + Math.cos(a) * 14,
      y: npc.y + Math.sin(a) * 14,
      vx: Math.cos(a) * speed,
      vy: Math.sin(a) * speed,
      damage: npc.role === 'boss' ? 12 : 8,
      fromPlayerOrAlly: friendly,
      life: 0.72,
      color: friendly ? '#10b981' : npc.role === 'boss' ? '#ffd166' : '#ff3b5c',
    });
    this.audio.playGunshot(npc.weapon === 'smg');
  }

  private updateBullets(dt: number): void {
    const surviving: BulletEntity[] = [];
    for (const b of this.bullets) {
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.life -= dt;
      if (b.life <= 0) continue;

      if (this.collidesBuilding(b.x, b.y, 3)) {
        this.spawnBurst(b.x, b.y, '#ff9e3d', 4, 80);
        continue;
      }

      let hit = false;
      if (b.fromPlayerOrAlly) {
        for (const npc of this.npcs) {
          if (npc.role === 'ally') continue;
          if (Math.hypot(npc.x - b.x, npc.y - b.y) < 16) {
            this.damageNpc(npc, b.damage, true);
            hit = true;
            break;
          }
        }
      } else {
        if (Math.hypot(this.player.x - b.x, this.player.y - b.y) < (this.player.vehicleId !== null ? 24 : 15)) {
          const dmg = this.player.vehicleId !== null ? b.damage * 0.55 : b.damage;
          this.damagePlayer(dmg);
          hit = true;
        }
      }

      if (!hit) surviving.push(b);
    }
    this.bullets = surviving;
  }

  private damageNpc(npc: NpcEntity, dmg: number, byPlayer: boolean): void {
    npc.hp -= dmg;
    npc.hitFlash = 0.14;
    this.audio.playHit();
    this.spawnBurst(npc.x, npc.y, '#ff2e88', 6, 120);

    if (npc.hp <= 0) {
      this.spawnBurst(npc.x, npc.y, npc.role === 'boss' ? '#ffd166' : '#ff9e3d', npc.role === 'boss' ? 28 : 12, 175);
      if (npc.role === 'boss') {
        this.audio.playExplosion();
        this.slowMoTimer = 0.9;
        this.cam.shake = 14;
      }
      if (npc.isMissionTarget) {
        this.missionTargetKilled++;
      }
      if (byPlayer && (npc.role === 'civilian' || npc.role === 'police')) {
        this.addWantedHeat(24);
      }
      if (byPlayer && (npc.role === 'enemy' || npc.role === 'boss')) {
        this.save.cash += npc.role === 'boss' ? 500 : 35;
      }
      this.npcs = this.npcs.filter((n) => n.id !== npc.id);
    }
  }

  private damagePlayer(dmg: number): void {
    this.player.hitFlash = 0.16;
    this.cam.shake = Math.max(this.cam.shake, 4.5);
    this.audio.playHit();
    let remaining = dmg;
    if (this.player.armour > 0) {
      const absorbed = Math.min(this.player.armour, remaining * 0.7);
      this.player.armour -= absorbed;
      remaining -= absorbed;
    }
    this.player.hp = Math.max(0, this.player.hp - remaining);

    if (this.player.hp <= 0) {
      this.audio.playWastedSting();
      this.heldKeys.clear();
      this.mouseDown = false;
      this.mode = 'PAUSED';
      this.callbacks.onPlayerDown('WASTED');
    }
  }

  private updateWantedSystem(dt: number): void {
    if (this.wantedLevel <= 0) {
      // Despawn leftover pursuing police when heat clears
      this.npcs = this.npcs.filter((n) => n.role !== 'police' || n.isMissionTarget);
      return;
    }

    this.sirenTimer -= dt;
    if (this.sirenTimer <= 0) {
      this.sirenTimer = 2.6;
      this.audio.playSirenChirp();
    }

    // Check if any police unit has close visual proximity
    const copClose =
      this.vehicles.some(
        (v) => v.isPolice && !v.driverIsPlayer && Math.hypot(v.x - this.player.x, v.y - this.player.y) < 340
      ) ||
      this.npcs.some(
        (n) => n.role === 'police' && Math.hypot(n.x - this.player.x, n.y - this.player.y) < 320
      );

    // Check if player gets busted (stopped on foot/car right next to a cop for too long)
    const playerSpeed = Math.hypot(this.player.vx, this.player.vy);
    const closestCopOfficer = this.npcs.find(
      (n) => n.role === 'police' && Math.hypot(n.x - this.player.x, n.y - this.player.y) < 34
    );
    if (closestCopOfficer && playerSpeed < 22 && this.player.hp < 25) {
      this.audio.playWastedSting();
      this.mode = 'PAUSED';
      this.callbacks.onPlayerDown('BUSTED');
      return;
    }

    // Cool down when out of immediate sight (unless Mission 25 finale locks heat)
    const lockedFinaleHeat = this.activeMission?.id === 'm25_last_broadcast';
    if (!copClose && !lockedFinaleHeat) {
      this.wantedCooldown -= dt;
      if (this.wantedCooldown <= 0) {
        this.wantedLevel = Math.max(0, this.wantedLevel - 1);
        this.wantedHeat = this.wantedLevel * 20;
        this.wantedCooldown = this.wantedLevel > 0 ? 9 : 0;
        if (this.wantedLevel === 0) {
          this.showToast('Heat Cleared · Police Lost Visual');
        }
      }
    } else {
      this.wantedCooldown = Math.min(18, this.wantedCooldown + dt * 0.45);
    }

    // Spawn pursuing police cruisers & foot officers scaled to wantedLevel
    this.policeSpawnTimer -= dt;
    if (this.policeSpawnTimer <= 0) {
      this.policeSpawnTimer = Math.max(3.2, 7.5 - this.wantedLevel * 0.9);
      const activePoliceCars = this.vehicles.filter(
        (v) => v.isPolice && !v.driverIsPlayer && Math.hypot(v.x - this.player.x, v.y - this.player.y) < 950
      ).length;
      if (activePoliceCars < Math.min(4, this.wantedLevel)) {
        const angle = Math.random() * Math.PI * 2;
        const pos = this.findSafeSpotNear(
          this.player.x + Math.cos(angle) * 580,
          this.player.y + Math.sin(angle) * 480
        );
        this.spawnVehicle('police_cruiser', pos.x, pos.y, angle + Math.PI, false);
      }

      const activeCops = this.npcs.filter((n) => n.role === 'police').length;
      if (activeCops < Math.min(5, this.wantedLevel + 1)) {
        const angle = Math.random() * Math.PI * 2;
        const pos = this.findSafeSpotNear(
          this.player.x + Math.cos(angle) * 430,
          this.player.y + Math.sin(angle) * 380
        );
        this.npcs.push({
          id: this.nextEntityId++,
          x: pos.x,
          y: pos.y,
          vx: 0,
          vy: 0,
          angle: 0,
          hp: 55,
          maxHp: 55,
          role: 'police',
          shirtColor: '#38bdf8',
          hasUmbrella: false,
          umbrellaColor: '#000',
          weapon: 'pistol',
          fireCooldown: 0.9,
          aiTimer: 0.2,
          windupTimer: 0,
          hitFlash: 0,
          targetX: this.player.x,
          targetY: this.player.y,
        });
      }
    }
  }

  private updateCollectiblesAndStunts(_dt: number): void {
    // Film Reels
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
        this.showToast(`Film Reel Found (${this.save.collectedReels.length}/${FILM_REELS.length}) · +₹250`);
        this.callbacks.onSaveChanged({ ...this.save });
      }
    }

    // Stunt Jumps (in a fast vehicle)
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
              firstTime
                ? `STUNT JUMP: ${ramp.name} · +₹400`
                : `AIRTIME: ${ramp.name}!`
            );
            break;
          }
        }
      }
    }
  }

  private updateMissionProgress(dt: number): void {
    if (!this.activeMission) return;
    const obj = this.activeMission.objectives[this.objectiveIdx];
    if (!obj) return;

    if (this.missionTimer !== null) {
      this.missionTimer -= dt;
      if (this.missionTimer <= 0) {
        this.missionTimer = null;
        this.audio.playWastedSting();
        this.mode = 'PAUSED';
        this.showToast('Time Expired!');
        this.callbacks.onPlayerDown('WASTED');
        return;
      }
    }

    const lm = LANDMARKS[obj.targetMarker];

    if (obj.type === 'GO_TO' || obj.type === 'DELIVER') {
      if (lm && Math.hypot(this.player.x - lm.x, this.player.y - lm.y) < 78) {
        this.spawnBurst(lm.x, lm.y, '#00e5ff', 14, 120);
        this.completeObjective();
      }
    } else if (obj.type === 'RACE_CHECKPOINTS') {
      const list = obj.waypoints ?? [obj.targetMarker];
      const cpKey = list[this.raceWaypointIdx];
      const cpLm = LANDMARKS[cpKey];
      if (cpLm && Math.hypot(this.player.x - cpLm.x, this.player.y - cpLm.y) < 88) {
        this.audio.playPickup();
        this.spawnBurst(cpLm.x, cpLm.y, '#ff2e88', 14, 140);
        this.raceWaypointIdx++;
        if (this.raceWaypointIdx >= list.length) {
          this.completeObjective();
        } else {
          this.showToast(`Checkpoint ${this.raceWaypointIdx}/${list.length}`);
        }
      }
    } else if (obj.type === 'KILL_TARGET') {
      const remaining = this.npcs.filter((n) => n.isMissionTarget).length;
      if (remaining === 0) {
        this.completeObjective();
      }
    } else if (obj.type === 'ESCAPE_WANTED') {
      if (this.wantedLevel === 0) {
        this.completeObjective();
      }
    } else if (obj.type === 'SURVIVE_TIME') {
      this.surviveTimer -= dt;
      if (this.surviveTimer <= 0) {
        this.completeObjective();
      } else if (Math.random() < dt * 0.45 && this.npcs.filter((n) => n.role === 'enemy').length < 4 && lm) {
        this.spawnMissionEnemies(lm.x, lm.y, 1, obj.enemyGroup ?? 'zafar_gang');
      }
    }
  }

  private updateParticles(dt: number): void {
    const alive: ParticleEntity[] = [];
    for (const p of this.particles) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life > 0) alive.push(p);
    }
    this.particles = alive;

    // Fade skid marks
    for (const s of this.skids) s.alpha -= dt * 0.08;
    this.skids = this.skids.filter((s) => s.alpha > 0.02);
  }

  private updateRain(dt: number): void {
    const windX = this.settings.rainIntensity === 'storm' ? -220 : -110;
    for (const r of this.raindrops) {
      r.x += windX * dt;
      r.y += r.speed * dt;
      if (r.y > this.viewH + 30) {
        r.y = -20;
        r.x = Math.random() * (this.viewW + 200);
      }
      if (r.x < -40) r.x = this.viewW + 40;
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
    life: number
  ): void {
    if (this.particles.length > 220) this.particles.shift();
    this.particles.push({ x, y, vx, vy, size, color, life, maxLife: life });
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.3 + Math.random() * 0.7) * speed;
      this.spawnParticle(x, y, Math.cos(a) * spd, Math.sin(a) * spd, 2 + Math.random() * 3.5, color, 0.25 + Math.random() * 0.35);
    }
  }

  // =========================================================
  // COLLISION HELPERS
  // =========================================================
  private collidesBuilding(x: number, y: number, r: number): boolean {
    for (const b of BUILDINGS) {
      if (x + r > b.x && x - r < b.x + b.w && y + r > b.y && y - r < b.y + b.h) {
        return true;
      }
    }
    return false;
  }

  private isInLighthousePier(x: number, y: number): boolean {
    return x >= 476 && x <= 580 && y >= SEA_START_Y - 30 && y <= 2705;
  }

  private isBlockedForFoot(x: number, y: number, r: number): boolean {
    if (x < 190 || x > BAY_EAST_X - 18 || y < 260) return true;
    if (y > SEA_START_Y - 12 && !this.isInLighthousePier(x, y)) return true;
    if (y > 2700) return true;
    return this.collidesBuilding(x, y, r);
  }

  private isBlockedForVehicle(x: number, y: number, r: number): boolean {
    if (x < 200 || x > BAY_EAST_X - 24 || y < 265) return true;
    if (y > SEA_START_Y - 14 && !this.isInLighthousePier(x, y)) return true;
    if (y > 2685) return true;
    return this.collidesBuilding(x, y, r);
  }

  // =========================================================
  // HUD SNAPSHOT
  // =========================================================
  private getCurrentWaypoint(): { x: number; y: number } | null {
    if (this.activeMission) {
      const obj = this.activeMission.objectives[this.objectiveIdx];
      if (obj) {
        if (obj.type === 'RACE_CHECKPOINTS' && obj.waypoints) {
          const lm = LANDMARKS[obj.waypoints[this.raceWaypointIdx]];
          if (lm) return { x: lm.x, y: lm.y };
        }
        const lm = LANDMARKS[obj.targetMarker];
        if (lm) return { x: lm.x, y: lm.y };
      }
    }
    return this.customWaypoint;
  }

  private emitHud(): void {
    const distId = getDistrictAt(this.player.x, this.player.y);
    const activeVeh =
      this.player.vehicleId !== null
        ? this.vehicles.find((v) => v.id === this.player.vehicleId) ?? null
        : null;

    // Context prompt (Enter car or Interact)
    let nearbyPrompt: string | null = null;
    if (this.activeMission) {
      const obj = this.activeMission.objectives[this.objectiveIdx];
      if (obj && obj.type === 'INTERACT') {
        const lm = LANDMARKS[obj.targetMarker];
        if (lm && Math.hypot(this.player.x - lm.x, this.player.y - lm.y) < 110) {
          nearbyPrompt = `Press F to interact · ${lm.name}`;
        }
      }
    }
    if (!nearbyPrompt && this.player.vehicleId === null) {
      const nearVeh = this.vehicles.find((v) => Math.hypot(v.x - this.player.x, v.y - this.player.y) < 76);
      if (nearVeh) {
        nearbyPrompt = `Press F to drive ${VEHICLE_SPECS[nearVeh.kind].name}`;
      }
    } else if (!nearbyPrompt && activeVeh) {
      nearbyPrompt = 'Space Drift · H Horn · F Exit Vehicle';
    }

    const obj = this.activeMission?.objectives[this.objectiveIdx] ?? null;
    let objProgress: string | null = null;
    if (obj) {
      if (obj.type === 'KILL_TARGET') {
        const left = this.npcs.filter((n) => n.isMissionTarget).length;
        objProgress = `${this.missionTargetKillCount - left}/${this.missionTargetKillCount} Targets`;
      } else if (obj.type === 'SURVIVE_TIME') {
        objProgress = `${Math.ceil(Math.max(0, this.surviveTimer))}s remaining`;
      } else if (obj.type === 'RACE_CHECKPOINTS' && obj.waypoints) {
        objProgress = `Checkpoint ${this.raceWaypointIdx + 1}/${obj.waypoints.length}`;
      } else if (obj.type === 'ESCAPE_WANTED') {
        objProgress = this.wantedLevel > 0 ? `Lose ${this.wantedLevel}★ Heat` : 'Clear!';
      }
    }

    const wp = this.getCurrentWaypoint();
    const blips: HudSnapshot['minimapBlips'] = [];
    for (const n of this.npcs) {
      if (n.role === 'enemy' || n.role === 'boss') blips.push({ x: n.x, y: n.y, kind: 'enemy' });
      else if (n.role === 'police') blips.push({ x: n.x, y: n.y, kind: 'police' });
      else if (n.role === 'ally') blips.push({ x: n.x, y: n.y, kind: 'ally' });
    }
    for (const v of this.vehicles) {
      if (v.isPolice && !v.driverIsPlayer && this.wantedLevel > 0) {
        blips.push({ x: v.x, y: v.y, kind: 'police' });
      }
    }
    for (const r of FILM_REELS) {
      if (!this.save.collectedReels.includes(r.id)) {
        blips.push({ x: r.x, y: r.y, kind: 'reel' });
      }
    }

    const boss = this.npcs.find((n) => n.role === 'boss');

    this.callbacks.onHudUpdate({
      health: Math.round(this.player.hp),
      maxHealth: this.player.maxHp,
      armour: Math.round(this.player.armour),
      maxArmour: this.player.maxArmour,
      cash: this.save.cash,
      wantedLevel: this.wantedLevel,
      wantedCooldownPct: this.wantedLevel > 0 ? Math.min(1, this.wantedCooldown / 18) : 0,
      weapon: this.player.weapon,
      unlockedWeapons: this.save.unlockedWeapons,
      district: distId,
      districtLabel: DISTRICT_LABELS[distId],
      inVehicle: activeVeh !== null,
      vehicleName: activeVeh ? VEHICLE_SPECS[activeVeh.kind].name : '',
      vehicleSpeedKmh: activeVeh ? Math.round(Math.hypot(activeVeh.vx, activeVeh.vy) * 0.28) : 0,
      vehicleHpPct: activeVeh ? Math.round((activeVeh.hp / activeVeh.maxHp) * 100) : 100,
      nearbyPrompt,
      activeMissionTitle: this.activeMission ? this.activeMission.title : null,
      activeMissionAct: this.activeMission ? this.activeMission.act : 0,
      objectiveText: obj ? obj.text : null,
      objectiveProgress: objProgress,
      timerSeconds: this.missionTimer !== null ? Math.ceil(Math.max(0, this.missionTimer)) : null,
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
    });
  }

  // =========================================================
  // RENDERER — "NEON MONSOON 1987"
  // =========================================================
  private render(): void {
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;

    // Base sea/ground fill
    ctx.fillStyle = '#07141f';
    ctx.fillRect(0, 0, w, h);

    const shakeX = this.cam.shake > 0 ? (Math.random() - 0.5) * this.cam.shake * 2 : 0;
    const shakeY = this.cam.shake > 0 ? (Math.random() - 0.5) * this.cam.shake * 2 : 0;
    const camLeft = this.cam.x - w / 2 + shakeX;
    const camTop = this.cam.y - h / 2 + shakeY;

    ctx.save();
    ctx.translate(-camLeft, -camTop);

    // 1. Marina Bay Water & Animated Monsoon Waves
    this.renderBayAndCoast(ctx, camLeft, camTop, w, h);

    // 2. City Pavement & District Ground Tint
    ctx.fillStyle = '#0e1924';
    ctx.fillRect(180, 250, BAY_EAST_X - 180, SEA_START_Y - 250);

    // Subtle district ground accents
    ctx.fillStyle = 'rgba(255, 46, 136, 0.04)';
    ctx.fillRect(1940, 250, 1480, 1140); // Film Street neon glow tint
    ctx.fillStyle = 'rgba(255, 158, 61, 0.035)';
    ctx.fillRect(180, 250, 1760, 1140); // Old Town warm tint

    // 3. Wet Asphalt Roads, Lane Markings & Specular Puddle Reflections
    this.renderRoads(ctx, camLeft, camTop, w, h);

    // 4. Skid Marks
    ctx.lineWidth = 3;
    for (const s of this.skids) {
      ctx.strokeStyle = `rgba(4, 8, 12, ${s.alpha})`;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.stroke();
    }

    // 5. Stunt Ramps & Hidden Film Reels
    this.renderStuntRampsAndReels(ctx);

    // 6. Active Objective Beacon Zone
    this.renderObjectiveMarker(ctx);

    // 7. Vehicles
    for (const v of this.vehicles) {
      if (v.x < camLeft - 120 || v.x > camLeft + w + 120 || v.y < camTop - 120 || v.y > camTop + h + 120) {
        continue;
      }
      this.renderVehicle(ctx, v);
    }

    // 8. NPCs & Player (when on foot)
    for (const npc of this.npcs) {
      if (npc.x < camLeft - 60 || npc.x > camLeft + w + 60 || npc.y < camTop - 60 || npc.y > camTop + h + 60) {
        continue;
      }
      this.renderNpc(ctx, npc);
    }
    if (this.mode !== 'TITLE_DEMO' && this.player.vehicleId === null) {
      this.renderPlayer(ctx);
    }

    // 9. Bullets & Particles
    for (const b of this.bullets) {
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - b.vx * 0.025, b.y - b.vy * 0.025);
      ctx.stroke();
    }
    for (const p of this.particles) {
      const a = Math.max(0, p.life / p.maxLife);
      ctx.globalAlpha = a;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // 10. Buildings (with extruded walls, neon signs, film posters, tea stalls)
    for (const b of BUILDINGS) {
      if (b.x + b.w < camLeft - 80 || b.x > camLeft + w + 80 || b.y + b.h < camTop - 80 || b.y > camTop + h + 80) {
        continue;
      }
      this.renderBuilding(ctx, b);
    }

    // 11. Laundry Lines (Old Town) & Coastal Palm Trees (Marina Hills) & Lighthouse Tower
    this.renderCityDetails(ctx);

    // 12. Dynamic Lighting Pools (Street Lamps, Neon Bloom, Car Headlights, Lighthouse Sweeping Beam)
    this.renderLightingLayer(ctx, camLeft, camTop, w, h);

    // 13. Player Waypoint Arrow (floating ring around player)
    if (this.mode === 'PLAYING') {
      this.renderWaypointArrow(ctx);
    }

    ctx.restore();

    // 14. Time-of-Day CanvasModulate Tint (Night / Dawn / Storm / Sunrise)
    if (this.timeOfDay === 'dawn') {
      ctx.fillStyle = 'rgba(72, 34, 88, 0.16)';
      ctx.fillRect(0, 0, w, h);
    } else if (this.timeOfDay === 'monsoon_storm') {
      ctx.fillStyle = 'rgba(4, 18, 32, 0.24)';
      ctx.fillRect(0, 0, w, h);
    } else if (this.timeOfDay === 'sunrise') {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, 'rgba(255, 110, 64, 0.22)');
      grad.addColorStop(1, 'rgba(255, 209, 102, 0.12)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }

    // 15. Screen-space Monsoon Rain Streaks
    this.renderRain(ctx);

    // 16. Aim Reticle (when playing on foot)
    if (this.mode === 'PLAYING' && this.player.vehicleId === null && (this.mouseScreenX > 0 || this.mouseScreenY > 0)) {
      this.renderReticle(ctx, this.mouseScreenX, this.mouseScreenY);
    }
  }

  private renderBayAndCoast(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    // Deep teal Marina Bay water
    const waterGrad = ctx.createLinearGradient(0, SEA_START_Y, 0, WORLD_HEIGHT);
    waterGrad.addColorStop(0, '#092230');
    waterGrad.addColorStop(1, '#04101a');
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, SEA_START_Y - 12, WORLD_WIDTH, WORLD_HEIGHT - SEA_START_Y + 200);
    ctx.fillRect(BAY_EAST_X, 0, WORLD_WIDTH - BAY_EAST_X + 200, WORLD_HEIGHT);

    // Animated moonlit/neon wave shimmer lines
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.14)';
    ctx.lineWidth = 2;
    const startY = Math.max(SEA_START_Y + 20, Math.floor(camTop / 42) * 42);
    const endY = Math.min(WORLD_HEIGHT, camTop + h + 40);
    for (let y = startY; y < endY; y += 42) {
      const startX = Math.max(100, Math.floor(camLeft / 140) * 140);
      const endX = Math.min(WORLD_WIDTH, camLeft + w + 140);
      for (let x = startX; x < endX; x += 140) {
        const wave = Math.sin(this.worldTime * 1.8 + x * 0.015 + y * 0.02) * 12;
        ctx.beginPath();
        ctx.moveTo(x + wave, y);
        ctx.lineTo(x + 48 + wave, y);
        ctx.stroke();
      }
    }

    // Sea-wall concrete promenade edge
    ctx.fillStyle = '#253947';
    ctx.fillRect(180, SEA_START_Y - 14, BAY_EAST_X - 180, 18);
    ctx.fillStyle = '#385263';
    ctx.fillRect(180, SEA_START_Y - 14, BAY_EAST_X - 180, 4);
  }

  private renderRoads(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    // Wet asphalt base
    for (const r of ROADS) {
      if (r.x + r.w < camLeft - 40 || r.x > camLeft + w + 40 || r.y + r.h < camTop - 40 || r.y > camTop + h + 40) {
        continue;
      }
      // Sidewalk border
      ctx.fillStyle = '#1b2a36';
      ctx.fillRect(r.x - 10, r.y - 10, r.w + 20, r.h + 20);
      // Wet road surface
      ctx.fillStyle = '#101822';
      ctx.fillRect(r.x, r.y, r.w, r.h);

      // Subtle wet monsoon sheen strips
      ctx.fillStyle = 'rgba(0, 229, 255, 0.035)';
      ctx.fillRect(r.x + 8, r.y + 8, r.w - 16, r.h - 16);

      // Dashed amber center lane lines
      ctx.strokeStyle = 'rgba(255, 190, 85, 0.34)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([20, 24]);
      ctx.beginPath();
      if (r.orientation === 'h') {
        ctx.moveTo(r.x + 12, r.y + r.h / 2);
        ctx.lineTo(r.x + r.w - 12, r.y + r.h / 2);
      } else {
        ctx.moveTo(r.x + r.w / 2, r.y + 12);
        ctx.lineTo(r.x + r.w / 2, r.y + r.h - 12);
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  private renderStuntRampsAndReels(ctx: CanvasRenderingContext2D): void {
    // Stunt ramps with chevron stripes
    for (const ramp of STUNT_RAMPS) {
      const done = this.save.completedJumps.includes(ramp.id);
      ctx.save();
      ctx.translate(ramp.x, ramp.y);
      ctx.rotate(ramp.angle);
      ctx.fillStyle = done ? '#1a3a45' : '#2c2218';
      ctx.fillRect(-ramp.length / 2, -ramp.width / 2, ramp.length, ramp.width);
      ctx.strokeStyle = done ? '#00e5ff' : '#ffd166';
      ctx.lineWidth = 2;
      ctx.strokeRect(-ramp.length / 2, -ramp.width / 2, ramp.length, ramp.width);
      // Directional chevrons
      for (let x = -14; x <= 14; x += 14) {
        ctx.beginPath();
        ctx.moveTo(x - 5, -10);
        ctx.lineTo(x + 4, 0);
        ctx.lineTo(x - 5, 10);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Collectible Golden Film Reels
    for (const reel of FILM_REELS) {
      if (this.save.collectedReels.includes(reel.id)) continue;
      const pulse = 1 + Math.sin(this.worldTime * 5 + reel.x) * 0.14;
      ctx.save();
      ctx.translate(reel.x, reel.y);
      ctx.scale(pulse, pulse);
      ctx.fillStyle = 'rgba(255, 209, 102, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffd166';
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#0c1824';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderObjectiveMarker(ctx: CanvasRenderingContext2D): void {
    const wp = this.getCurrentWaypoint();
    if (!wp) return;
    const isCustom = !this.activeMission && this.customWaypoint !== null;
    const pulse = (this.worldTime * 2.2) % 1;
    const color = isCustom ? '#ffd166' : '#00e5ff';

    ctx.save();
    ctx.translate(wp.x, wp.y);

    // Expanding radar ring
    ctx.strokeStyle = color;
    ctx.globalAlpha = 1 - pulse;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 22 + pulse * 42, 0, Math.PI * 2);
    ctx.stroke();

    // Solid glowing target circle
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

  private renderVehicle(ctx: CanvasRenderingContext2D, v: VehicleEntity): void {
    const spec = VEHICLE_SPECS[v.kind];
    const scale = v.airTimer > 0 ? 1 + Math.sin((v.airTimer / 0.85) * Math.PI) * 0.34 : 1;

    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.angle);

    // Drop shadow (offset further when airborne on stunt jump)
    const shadowOff = v.airTimer > 0 ? 14 : 4;
    ctx.fillStyle = 'rgba(2, 6, 12, 0.55)';
    ctx.fillRect(-spec.length / 2 + shadowOff, -spec.width / 2 + shadowOff, spec.length, spec.width);

    ctx.scale(scale, scale);

    // Auto-rickshaw distinctive 3-wheel triangular nose + yellow/black livery
    if (v.kind === 'auto_rickshaw') {
      ctx.fillStyle = v.hitFlash > 0 ? '#ffffff' : spec.accentColor;
      ctx.beginPath();
      ctx.roundRect(-spec.length / 2, -spec.width / 2, spec.length * 0.72, spec.width, 4);
      ctx.fill();
      ctx.fillStyle = spec.primaryColor;
      ctx.fillRect(-spec.length / 2 + 2, -spec.width / 2 + 2, spec.length * 0.52, spec.width - 4);
      // Tapered nose
      ctx.fillStyle = spec.accentColor;
      ctx.beginPath();
      ctx.moveTo(spec.length * 0.2, -spec.width / 2 + 3);
      ctx.lineTo(spec.length / 2, -4);
      ctx.lineTo(spec.length / 2, 4);
      ctx.lineTo(spec.length * 0.2, spec.width / 2 - 3);
      ctx.closePath();
      ctx.fill();
    } else if (v.kind === 'scooter') {
      ctx.fillStyle = v.hitFlash > 0 ? '#ffffff' : spec.primaryColor;
      ctx.beginPath();
      ctx.roundRect(-spec.length / 2, -spec.width / 2, spec.length, spec.width, 6);
      ctx.fill();
      ctx.fillStyle = spec.accentColor;
      ctx.fillRect(-10, -5, 12, 10); // hot tiffin box on back!
    } else {
      // Cars, Taxis, Police, Sports Coupe, Gold Truck, Armoured Van
      ctx.fillStyle = v.hitFlash > 0 ? '#ffffff' : spec.primaryColor;
      ctx.beginPath();
      ctx.roundRect(-spec.length / 2, -spec.width / 2, spec.length, spec.width, 5);
      ctx.fill();

      // Cabin / Roof
      ctx.fillStyle = spec.accentColor;
      ctx.beginPath();
      ctx.roundRect(-spec.length * 0.26, -spec.width * 0.36, spec.length * 0.48, spec.width * 0.72, 3);
      ctx.fill();

      // Windshield
      ctx.fillStyle = '#091826';
      ctx.fillRect(spec.length * 0.14, -spec.width * 0.34, spec.length * 0.14, spec.width * 0.68);
      // Rear glass
      ctx.fillRect(-spec.length * 0.34, -spec.width * 0.32, spec.length * 0.1, spec.width * 0.64);

      // Police roof lightbar flashing red & blue
      if (v.isPolice) {
        const redOn = Math.sin(v.sirenPhase) > 0;
        ctx.fillStyle = redOn ? '#ff2a55' : '#29b6f6';
        ctx.fillRect(-4, -spec.width * 0.32, 6, spec.width * 0.3);
        ctx.fillStyle = redOn ? '#29b6f6' : '#ff2a55';
        ctx.fillRect(-4, 2, 6, spec.width * 0.3);
      }

      // Sports coupe neon racing stripes
      if (v.kind === 'sports_coupe') {
        ctx.fillStyle = '#00e5ff';
        ctx.fillRect(-spec.length / 2 + 4, -2.5, spec.length - 8, 5);
      }
    }

    // Taillights
    ctx.fillStyle = '#ff2a4b';
    ctx.fillRect(-spec.length / 2, -spec.width * 0.36, 3, 5);
    ctx.fillRect(-spec.length / 2, spec.width * 0.36 - 5, 3, 5);

    // Headlight bulbs
    ctx.fillStyle = '#fff5cc';
    ctx.fillRect(spec.length / 2 - 3, -spec.width * 0.34, 3, 5);
    ctx.fillRect(spec.length / 2 - 3, spec.width * 0.34 - 5, 3, 5);

    ctx.restore();
  }

  private renderNpc(ctx: CanvasRenderingContext2D, npc: NpcEntity): void {
    ctx.save();
    ctx.translate(npc.x, npc.y);

    // Boss telegraph windup ring
    if (npc.role === 'boss' && npc.windupTimer > 0) {
      ctx.strokeStyle = '#ffd166';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(0, 0, 22 + npc.windupTimer * 24, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ally/Hostile subtle ground indicator ring
    if (npc.role === 'enemy' || npc.role === 'boss') {
      ctx.strokeStyle = npc.role === 'boss' ? '#ffd166' : 'rgba(255, 59, 92, 0.7)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, npc.role === 'boss' ? 18 : 13, 0, Math.PI * 2);
      ctx.stroke();
    } else if (npc.role === 'ally') {
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.8)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.rotate(npc.angle);

    // Shoulders
    ctx.fillStyle = npc.hitFlash > 0 ? '#ffffff' : npc.shirtColor;
    ctx.beginPath();
    ctx.roundRect(-7, -10, 14, 20, 5);
    ctx.fill();

    // Head
    ctx.fillStyle = '#d9a17c';
    ctx.beginPath();
    ctx.arc(1, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#141118';
    ctx.beginPath();
    ctx.arc(-1, 0, 5.5, Math.PI * 0.5, Math.PI * 1.5);
    ctx.fill();

    // Weapon in hand for hostiles/allies
    if (npc.role !== 'civilian') {
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(5, 3, 10, 3);
    }

    // Monsoon umbrella for pedestrians
    if (npc.hasUmbrella) {
      ctx.fillStyle = npc.umbrellaColor;
      ctx.globalAlpha = 0.86;
      ctx.beginPath();
      ctx.arc(0, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.28)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  private renderPlayer(ctx: CanvasRenderingContext2D): void {
    const p = this.player;
    ctx.save();
    ctx.translate(p.x, p.y);

    // Subtle cyan player locator ring
    ctx.strokeStyle = 'rgba(0, 229, 255, 0.55)';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(0, 0, 15, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(p.angle);

    // Melee swing arc visual
    if (p.meleeSwingTimer > 0) {
      ctx.strokeStyle = p.weapon === 'pipe' ? '#ff9e3d' : '#ffd166';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(6, 0, p.weapon === 'pipe' ? 32 : 22, -0.85, 0.85);
      ctx.stroke();
    }

    // Kai's signature 1987 teal-charcoal jacket
    ctx.fillStyle = p.hitFlash > 0 ? '#ffffff' : '#0f9bb5';
    ctx.beginPath();
    ctx.roundRect(-8, -11, 16, 22, 6);
    ctx.fill();
    ctx.strokeStyle = '#07222b';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Head & hair
    ctx.fillStyle = '#d49a74';
    ctx.beginPath();
    ctx.arc(1, 0, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#0b0e14';
    ctx.beginPath();
    ctx.arc(-1, 0, 5.8, Math.PI * 0.48, Math.PI * 1.52);
    ctx.fill();

    // Equipped weapon sprite
    if (p.weapon === 'pipe') {
      ctx.fillStyle = '#ff9e3d';
      ctx.fillRect(5, 5, 16, 3.5);
    } else if (p.weapon === 'pistol') {
      ctx.fillStyle = '#e2e8f0';
      ctx.fillRect(6, 4, 11, 3.2);
    } else if (p.weapon === 'smg') {
      ctx.fillStyle = '#ff2e88';
      ctx.fillRect(5, 3, 16, 4.2);
    }

    ctx.restore();
  }

  private renderBuilding(ctx: CanvasRenderingContext2D, b: BuildingRect): void {
    // 2.5D south-facing facade shadow
    ctx.fillStyle = 'rgba(2, 6, 12, 0.55)';
    ctx.fillRect(b.x + 10, b.y + 12, b.w, b.h);

    // Wall base
    ctx.fillStyle = b.wallColor;
    ctx.fillRect(b.x, b.y, b.w, b.h);

    // Raised roof plate
    const off = b.heightOffset * 0.45;
    ctx.fillStyle = b.roofColor;
    ctx.fillRect(b.x, b.y - off, b.w, b.h - off * 0.4);

    // Roof parapet trim
    ctx.strokeStyle = 'rgba(130, 175, 200, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(b.x + 2, b.y - off + 2, b.w - 4, b.h - off * 0.4 - 4);

    // Rooftop details (water tank + AC units)
    ctx.fillStyle = 'rgba(12, 24, 36, 0.72)';
    ctx.fillRect(b.x + 16, b.y - off + 14, 34, 24);
    ctx.fillStyle = 'rgba(0, 229, 255, 0.12)';
    ctx.beginPath();
    ctx.arc(b.x + b.w - 28, b.y - off + 28, 12, 0, Math.PI * 2);
    ctx.fill();

    // Hand-painted 1987 Indian film posters along bottom wall (Film Street & Old Town)
    if (b.hasPosters) {
      const posterColors = ['#ff2e88', '#ffd166', '#00e5ff', '#ff6b35'];
      for (let px = b.x + 18; px < b.x + b.w - 36; px += 46) {
        ctx.fillStyle = posterColors[Math.floor(px) % posterColors.length];
        ctx.fillRect(px, b.y + b.h - 9, 28, 8);
      }
    }

    // Tea stall warm glowing awning
    if (b.isTeaStall) {
      ctx.fillStyle = '#ff9e3d';
      ctx.fillRect(b.x + 12, b.y + b.h - 6, Math.min(72, b.w - 24), 6);
    }

    // Roof landmark label
    if (b.label) {
      ctx.fillStyle = 'rgba(220, 240, 250, 0.42)';
      ctx.font = '700 11px "Silkscreen", monospace';
      ctx.textAlign = 'center';
      ctx.fillText(b.label, b.x + b.w / 2, b.y - off + b.h * 0.48);
    }

    // Dual-script hanging neon sign + wet-asphalt reflection underneath!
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

      // Wet-road shimmer reflection below sign
      const reflGrad = ctx.createRadialGradient(sx, sy + 24, 4, sx, sy + 24, 72);
      reflGrad.addColorStop(0, `${sign.color}36`);
      reflGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = reflGrad;
      ctx.beginPath();
      ctx.arc(sx, sy + 24, 72, 0, Math.PI * 2);
      ctx.fill();

      // Sign plaque
      ctx.save();
      ctx.font = '700 10px "Silkscreen", monospace';
      const tw = ctx.measureText(sign.text).width + 18;
      ctx.fillStyle = '#08111a';
      ctx.strokeStyle = sign.color;
      ctx.lineWidth = 1.6;
      ctx.fillRect(sx - tw / 2, sy - 11, tw, sign.subText ? 26 : 18);
      ctx.strokeRect(sx - tw / 2, sy - 11, tw, sign.subText ? 26 : 18);

      ctx.fillStyle = sign.color;
      ctx.textAlign = 'center';
      ctx.fillText(sign.text, sx, sy + 1);
      if (sign.subText) {
        ctx.font = '600 9px "Plus Jakarta Sans", sans-serif';
        ctx.fillStyle = '#eef6f8';
        ctx.fillText(sign.subText, sx, sy + 12);
      }
      ctx.restore();
    }
  }

  private renderCityDetails(ctx: CanvasRenderingContext2D): void {
    // Old Town laundry lines swaying gently in monsoon wind
    ctx.strokeStyle = 'rgba(200, 220, 230, 0.35)';
    ctx.lineWidth = 1;
    const clothColors = ['#ff2e88', '#ffd166', '#00e5ff', '#f8fafc', '#ff9e3d'];
    for (const line of LAUNDRY_LINES) {
      ctx.beginPath();
      ctx.moveTo(line.x1, line.y1);
      ctx.lineTo(line.x2, line.y2);
      ctx.stroke();
      for (let t = 0.2; t <= 0.8; t += 0.2) {
        const cx = line.x1 + (line.x2 - line.x1) * t;
        const cy = line.y1 + (line.y2 - line.y1) * t + Math.sin(this.worldTime * 4 + cx) * 2;
        ctx.fillStyle = clothColors[Math.floor((cx + cy) * 0.1) % clothColors.length];
        ctx.fillRect(cx - 4, cy, 8, 9);
      }
    }

    // Coastal palm trees along Marina Hills promenade
    for (const palm of PALM_TREES) {
      const sway = Math.sin(this.worldTime * 2.2 + palm.x * 0.02) * 3;
      ctx.save();
      ctx.translate(palm.x + sway, palm.y);
      ctx.fillStyle = '#0e4d45';
      for (let i = 0; i < 6; i++) {
        ctx.rotate(Math.PI / 3);
        ctx.beginPath();
        ctx.ellipse(palm.r * 0.55, 0, palm.r * 0.65, 5, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#1b7a68';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Marina Lighthouse Tower at the end of the Pier
    const lh = LANDMARKS.lighthouse;
    ctx.save();
    ctx.translate(lh.x, lh.y + 38);
    ctx.fillStyle = '#1e2c38';
    ctx.beginPath();
    ctx.arc(0, 0, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e6eef2';
    ctx.beginPath();
    ctx.arc(0, 0, 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ff2e55';
    ctx.beginPath();
    ctx.arc(0, 0, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff5cc';
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private renderLightingLayer(
    ctx: CanvasRenderingContext2D,
    camLeft: number,
    camTop: number,
    w: number,
    h: number
  ): void {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // Warm sodium-vapor street lamps & Film Street neon street pools
    for (const lamp of STREET_LAMPS) {
      if (lamp.x < camLeft - 140 || lamp.x > camLeft + w + 140 || lamp.y < camTop - 140 || lamp.y > camTop + h + 140) {
        continue;
      }
      const g = ctx.createRadialGradient(lamp.x, lamp.y, 2, lamp.x, lamp.y, 110);
      g.addColorStop(0, `${lamp.color}40`);
      g.addColorStop(0.45, `${lamp.color}16`);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(lamp.x, lamp.y, 110, 0, Math.PI * 2);
      ctx.fill();
    }

    // Vehicle headlight cones & police siren bloom
    for (const v of this.vehicles) {
      if (v.x < camLeft - 240 || v.x > camLeft + w + 240 || v.y < camTop - 240 || v.y > camTop + h + 240) {
        continue;
      }
      const spec = VEHICLE_SPECS[v.kind];
      ctx.save();
      ctx.translate(v.x, v.y);
      ctx.rotate(v.angle);
      const cone = ctx.createLinearGradient(spec.length / 2, 0, spec.length / 2 + 165, 0);
      cone.addColorStop(0, 'rgba(255, 240, 185, 0.24)');
      cone.addColorStop(1, 'rgba(255, 240, 185, 0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(spec.length / 2, -spec.width * 0.35);
      ctx.lineTo(spec.length / 2 + 165, -52);
      ctx.lineTo(spec.length / 2 + 165, 52);
      ctx.lineTo(spec.length / 2, spec.width * 0.35);
      ctx.closePath();
      ctx.fill();

      if (v.isPolice && (this.wantedLevel > 0 || v.driverIsPlayer)) {
        const sirenCol = Math.sin(v.sirenPhase) > 0 ? 'rgba(255,40,80,0.28)' : 'rgba(30,175,255,0.28)';
        const sg = ctx.createRadialGradient(0, 0, 4, 0, 0, 95);
        sg.addColorStop(0, sirenCol);
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(0, 0, 95, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Sweeping Marina Lighthouse Beam
    const lh = LANDMARKS.lighthouse;
    const beamAngle = this.worldTime * 0.65;
    ctx.save();
    ctx.translate(lh.x, lh.y + 38);
    ctx.rotate(beamAngle);
    const beamGrad = ctx.createLinearGradient(0, 0, 560, 0);
    beamGrad.addColorStop(0, 'rgba(255, 245, 200, 0.34)');
    beamGrad.addColorStop(1, 'rgba(255, 245, 200, 0)');
    ctx.fillStyle = beamGrad;
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.lineTo(560, -95);
    ctx.lineTo(560, 95);
    ctx.lineTo(0, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    ctx.restore();
  }

  private renderWaypointArrow(ctx: CanvasRenderingContext2D): void {
    const wp = this.getCurrentWaypoint();
    if (!wp) return;
    const dx = wp.x - this.player.x;
    const dy = wp.y - this.player.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 110) return;

    const a = Math.atan2(dy, dx);
    const radius = this.player.vehicleId !== null ? 58 : 42;
    const ax = this.player.x + Math.cos(a) * radius;
    const ay = this.player.y + Math.sin(a) * radius;

    ctx.save();
    ctx.translate(ax, ay);
    ctx.rotate(a);
    ctx.fillStyle = this.activeMission ? '#00e5ff' : '#ffd166';
    ctx.beginPath();
    ctx.moveTo(10, 0);
    ctx.lineTo(-7, -6);
    ctx.lineTo(-4, 0);
    ctx.lineTo(-7, 6);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private renderRain(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = 'rgba(175, 230, 255, 0.25)';
    ctx.lineWidth = 1.2;
    const dx = this.settings.rainIntensity === 'storm' ? -7 : -3.5;
    ctx.beginPath();
    for (const r of this.raindrops) {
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

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}
```

### `src/components/TitleScreen.tsx`

```tsx
import React, { useEffect } from 'react';
import { Volume2, VolumeX } from 'lucide-react';

interface TitleScreenProps {
  hasSave: boolean;
  muted: boolean;
  onContinue: () => void;
  onNewGame: () => void;
  onFreeRoam: () => void;
  onToggleMute: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasSave,
  muted,
  onContinue,
  onNewGame,
  onFreeRoam,
  onToggleMute,
}) => {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (hasSave) onContinue();
        else onNewGame();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasSave, onContinue, onNewGame]);

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-14 bg-gradient-to-r from-[#040a11]/90 via-[#040a11]/55 to-transparent">
      {/* Top quiet utility row */}
      <div className="flex items-center justify-between">
        <div className="text-xs tracking-[0.22em] text-[#8aa4b5] font-mono-num">
          MARINA COAST · 1987 · NEON MONSOON
        </div>
        <button
          type="button"
          onClick={onToggleMute}
          className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#cfe4ee] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? <VolumeX className="w-4 h-4 text-[#ff2e88]" /> : <Volume2 className="w-4 h-4 text-[#00e5ff]" />}
          <span>{muted ? 'Sound Off' : 'Sound On'}</span>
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
          {/* Decorative coastal lighthouse beam & horizon rule */}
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
          {/* Monsoon rain underline streaks */}
          <line x1="4" y1="154" x2="355" y2="154" stroke="#00e5ff" strokeWidth="2.5" strokeOpacity="0.85" />
          <line x1="368" y1="154" x2="430" y2="154" stroke="#ff9e3d" strokeWidth="2.5" />
        </svg>

        <p className="text-[15px] leading-relaxed text-[#b9d0dc] max-w-md mb-8">
          Six years after the Sundari Dock ambush, getaway driver Kai Devaraj walks out into a rain-soaked port city owned by The Maharaja. Five acts, 25 missions, four neon districts.
        </p>

        {/* Primary CTA + clean secondary links */}
        <div className="flex flex-wrap items-center gap-4">
          <button
            type="button"
            onClick={hasSave ? onContinue : onNewGame}
            className="px-7 py-3.5 bg-[#ff2e88] hover:bg-[#ff4796] active:scale-[0.98] text-white font-pixel text-sm tracking-wider transition-all cursor-pointer shadow-[0_0_24px_rgba(255,46,136,0.45)] whitespace-nowrap shrink-0"
          >
            {hasSave ? 'Continue Story' : 'Start Game'}
          </button>

          {hasSave && (
            <button
              type="button"
              onClick={onNewGame}
              className="px-5 py-3.5 bg-[#0c1824] hover:bg-[#14273a] border border-[#00e5ff]/35 text-[#eef6f8] font-pixel text-xs tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              New Game
            </button>
          )}

          <button
            type="button"
            onClick={onFreeRoam}
            className="px-4 py-3 text-sm font-semibold text-[#00e5ff] hover:text-white underline-offset-4 hover:underline transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Free Roam
          </button>
        </div>
      </div>

      {/* Single flat control-hint line */}
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#9cb5c4] font-mono-num">
        <div>
          WASD Move / Drive · Mouse Aim &amp; Fire · Space Drift / Attack · F Enter Vehicle · R Radio · M Map · Esc Pause
        </div>
        <div className="text-[#ffd166]">Press Enter to Start</div>
      </div>
    </div>
  );
};
```

### `src/components/GameHud.tsx`

```tsx
import React, { useEffect, useState } from 'react';
import { Map, Pause, Radio, Volume2, VolumeX } from 'lucide-react';
import { HudSnapshot, WeaponId } from '../game/types';
import { BAY_EAST_X, ROADS, SEA_START_Y, WEAPONS } from '../game/worldData';

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  onTogglePause: () => void;
  onToggleMap: () => void;
  onCycleRadio: () => void;
  onToggleMute: () => void;
  onSelectWeapon: (w: WeaponId) => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  onTogglePause,
  onToggleMap,
  onCycleRadio,
  onToggleMute,
  onSelectWeapon,
}) => {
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

  // Typewriter reveal whenever objective text changes
  const [typedObjective, setTypedObjective] = useState('');
  useEffect(() => {
    const full = hud.objectiveText ?? '';
    setTypedObjective('');
    if (!full) return;
    let i = 0;
    const id = window.setInterval(() => {
      i += 2;
      setTypedObjective(full.slice(0, i));
      if (i >= full.length) window.clearInterval(id);
    }, 20);
    return () => window.clearInterval(id);
  }, [hud.objectiveText]);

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
            </div>
          ) : (
            <div className="bg-[#07111a]/80 border border-[#00e5ff]/20 px-3 py-1.5 text-xs font-mono-num text-[#9cb5c4]">
              FREE ROAM · {hud.reelsCount}/{hud.totalReels} REELS · {hud.jumpsCount}/{hud.totalJumps} JUMPS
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

        {/* Top-Center: Boss Bar OR Toast Notification */}
        <div className="flex flex-col items-center gap-2">
          {hud.bossHpPct !== null && hud.bossName && (
            <div className="bg-[#07111a]/92 border border-[#ffd166]/55 px-4 py-2 min-w-[260px] md:min-w-[340px]">
              <div className="flex items-center justify-between text-[11px] font-pixel text-[#ffd166] mb-1">
                <span>{hud.bossName}</span>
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
                    backgroundColor: hud.health < 30 ? '#ff3b5c' : '#ff2e88',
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
                  className="h-full bg-[#00e5ff] transition-all duration-150"
                  style={{ width: `${Math.max(0, (hud.armour / hud.maxArmour) * 100)}%` }}
                />
              </div>
            </div>
          </div>

          {/* Wanted Stars (flashing red & blue when active!) */}
          {hud.wantedLevel > 0 && (
            <div className="flex items-center gap-1.5 bg-[#07111a]/90 border border-[#ff3b5c]/45 px-2.5 py-1">
              {[1, 2, 3, 4, 5].map((star) => (
                <span
                  key={star}
                  className={`text-base leading-none ${
                    star <= hud.wantedLevel ? 'animate-siren' : 'text-[#253746]'
                  }`}
                >
                  ★
                </span>
              ))}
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
            <div className="flex items-center gap-1 pointer-events-auto bg-[#07111a]/88 border border-[#00e5ff]/20 p-1">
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
          )}
        </div>
      </div>

      {/* BOTTOM ROW: Circular Minimap (left) + Typewriter Mission Banner (center) */}
      <div className="flex items-end justify-between gap-4">
        {/* Circular Minimap with District Name (GDD Section 2.1) */}
        <div className="flex flex-col items-center gap-1.5 shrink-0">
          <div className="relative w-36 h-36 md:w-40 md:h-40 rounded-full overflow-hidden border-2 border-[#00e5ff]/60 bg-[#06131f] shadow-[0_0_24px_rgba(0,229,255,0.2)]">
            <CircularMinimap hud={hud} />
          </div>
          <div className="bg-[#07111a]/90 border border-[#00e5ff]/25 px-3 py-0.5 text-[11px] font-pixel text-[#00e5ff] tracking-wide">
            {hud.districtLabel}
          </div>
        </div>

        {/* Bottom-Centre Mission Text with Typewriter Effect + Prompt */}
        <div className="flex-1 flex flex-col items-center gap-2 max-w-2xl mx-auto mb-1">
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

        {/* Right balance spacer showing active weapon or radio freq quietly */}
        <div className="hidden md:flex flex-col items-end justify-end w-36 text-right text-[11px] font-mono-num text-[#8aa4b5]">
          <div style={{ color: weaponInfo.color }}>{weaponInfo.name}</div>
          <div>{hud.radioStation.freq} · {hud.radioStation.name}</div>
        </div>
      </div>
    </div>
  );
};

const CircularMinimap: React.FC<{ hud: HudSnapshot }> = ({ hud }) => {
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

      {/* Blips (enemies, police, allies, reels) */}
      {hud.minimapBlips.map((b, idx) => {
        const bx = toMapX(b.x);
        const by = toMapY(b.y);
        if (Math.hypot(bx - cx, by - cy) > 74) return null;
        const fill =
          b.kind === 'enemy'
            ? '#ff2e88'
            : b.kind === 'police'
              ? '#38bdf8'
              : b.kind === 'ally'
                ? '#10b981'
                : '#ffd166';
        return <circle key={idx} cx={bx} cy={by} r={b.kind === 'reel' ? 2.2 : 3.2} fill={fill} />;
      })}

      {/* Mission / Custom Waypoint */}
      {wpPin && (
        <g>
          <circle cx={wpPin.x} cy={wpPin.y} r="6.5" fill={hud.activeMissionTitle ? '#00e5ff' : '#ffd166'} fillOpacity="0.28" />
          <circle cx={wpPin.x} cy={wpPin.y} r="3.8" fill={hud.activeMissionTitle ? '#00e5ff' : '#ffd166'} />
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

### `src/components/CharacterPortrait.tsx`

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

### `src/components/CutsceneOverlay.tsx`

```tsx
import React, { useEffect, useState } from 'react';
import { DialogueLine } from '../game/types';
import { CharacterPortrait } from './CharacterPortrait';

interface CutsceneOverlayProps {
  missionTitle: string;
  missionSubtitle: string;
  lines: DialogueLine[];
  onTypeTick: () => void;
  onComplete: () => void;
}

export const CutsceneOverlay: React.FC<CutsceneOverlayProps> = ({
  missionTitle,
  missionSubtitle,
  lines,
  onTypeTick,
  onComplete,
}) => {
  const [idx, setIdx] = useState(0);
  const [charCount, setCharCount] = useState(0);

  const line = lines[idx];
  const isFinishedTyping = !line || charCount >= line.text.length;

  useEffect(() => {
    setIdx(0);
    setCharCount(0);
  }, [lines]);

  useEffect(() => {
    if (!line) return;
    setCharCount(0);
    const id = window.setInterval(() => {
      setCharCount((prev) => {
        const next = prev + 2;
        if (next % 6 === 0 && next < line.text.length) {
          onTypeTick();
        }
        if (next >= line.text.length) {
          window.clearInterval(id);
          return line.text.length;
        }
        return next;
      });
    }, 22);
    return () => window.clearInterval(id);
  }, [idx, line, onTypeTick]);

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
      className="fixed inset-0 z-30 flex flex-col justify-between bg-[#03070c]/55 cursor-pointer"
      onClick={handleAdvance}
    >
      {/* Top Cinematic Letterbox Bar */}
      <div className="bg-[#04090f] border-b border-[#00e5ff]/25 px-6 md:px-10 py-4 flex items-center justify-between">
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
          Skip Scene (Esc)
        </button>
      </div>

      {/* Bottom Cinematic Letterbox Dialogue Panel */}
      <div className="bg-[#04090f] border-t border-[#ff2e88]/40 px-6 md:px-12 py-6">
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

            <p className="text-base md:text-lg leading-relaxed text-[#eef6f8] min-h-[3.5rem]">
              {line.text.slice(0, charCount)}
            </p>

            <div className="mt-3 flex items-center justify-end text-xs font-mono-num text-[#ff2e88]">
              {isFinishedTyping
                ? idx + 1 < lines.length
                  ? 'Click or press Space to continue'
                  : 'Click or press Space to begin'
                : 'Click to reveal full line'}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
```

### `src/components/PauseModal.tsx`

```tsx
import React, { useEffect, useState } from 'react';
import { Check, Lock, MapPin, Play, RotateCcw, X } from 'lucide-react';
import { MAIN_MISSIONS, SIDE_MISSIONS } from '../game/missions';
import { GameSettings, HudSnapshot, MissionData, SaveState } from '../game/types';
import {
  BAY_EAST_X,
  BUILDINGS,
  DISTRICT_LABELS,
  DISTRICT_SUBTITLES,
  LANDMARKS,
  ROADS,
  SEA_START_Y,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../game/worldData';

export type PauseTab = 'map' | 'missions' | 'settings';

interface PauseModalProps {
  initialTab: PauseTab;
  hud: HudSnapshot;
  save: SaveState;
  settings: GameSettings;
  onClose: () => void;
  onStartMission: (mission: MissionData) => void;
  onFreeRoam: () => void;
  onSetCustomWaypoint: (pt: { x: number; y: number } | null) => void;
  onUpdateSettings: (next: GameSettings) => void;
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
  onClose,
  onStartMission,
  onFreeRoam,
  onSetCustomWaypoint,
  onUpdateSettings,
  onResetSave,
  onReturnTitle,
}) => {
  const [tab, setTab] = useState<PauseTab>(initialTab);
  const [missionFilter, setMissionFilter] = useState<'main' | 'side'>('main');

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const handleMapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    const wx = Math.max(220, Math.min(BAY_EAST_X - 40, rx * WORLD_WIDTH));
    const wy = Math.max(260, Math.min(2660, ry * WORLD_HEIGHT));
    onSetCustomWaypoint({ x: wx, y: wy });
  };

  const completedCount = save.completedMissionIds.length;

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 md:p-8 bg-[#030810]/85">
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-[#0a1520] border border-[#00e5ff]/30 shadow-[0_0_48px_rgba(0,0,0,0.75)]">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-[#00e5ff]/20">
          <div>
            <div className="font-pixel text-lg text-[#eef6f8] tracking-wide">MARINA NIGHTS</div>
            <div className="text-xs font-mono-num text-[#8aa4b5]">
              {completedCount}/25 Story Missions · ₹{save.cash.toLocaleString('en-IN')} · {save.collectedReels.length}/{hud.totalReels} Film Reels
            </div>
          </div>

          {/* Functional Segmented Tab Bar */}
          <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
            <button
              type="button"
              onClick={() => setTab('missions')}
              className={`px-4 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'missions' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              Mission Log
            </button>
            <button
              type="button"
              onClick={() => setTab('map')}
              className={`px-4 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'map' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              City Map
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`px-4 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'settings' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              Settings
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              Resume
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
                    <rect x={180} y={250} width={BAY_EAST_X - 180} height={SEA_START_Y - 250} fill="#10212e" />

                    {/* District subtle color zones */}
                    <rect x={180} y={250} width={1680} height={1090} fill="#ff9e3d" fillOpacity="0.06" />
                    <rect x={1860} y={250} width={1560} height={1170} fill="#ff2e88" fillOpacity="0.07" />
                    <rect x={180} y={1340} width={1680} height={1020} fill="#00e5ff" fillOpacity="0.05" />
                    <rect x={1860} y={1420} width={1560} height={940} fill="#ffd166" fillOpacity="0.05" />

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
                    <text x={820} y={760} fill="#ff9e3d" fillOpacity="0.65" fontSize="96" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      OLD TOWN
                    </text>
                    <text x={2640} y={760} fill="#ff2e88" fillOpacity="0.65" fontSize="96" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      FILM STREET
                    </text>
                    <text x={960} y={1820} fill="#00e5ff" fillOpacity="0.65" fontSize="96" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      HARBOUR ROW
                    </text>
                    <text x={2700} y={1840} fill="#ffd166" fillOpacity="0.65" fontSize="96" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      MARINA HILLS
                    </text>
                    <text x={1820} y={2660} fill="#38bdf8" fillOpacity="0.55" fontSize="82" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      MARINA BAY
                    </text>

                    {/* Key Landmarks */}
                    {Object.values(LANDMARKS)
                      .filter((lm) => lm.icon)
                      .map((lm) => (
                        <g key={lm.id}>
                          <circle cx={lm.x} cy={lm.y} r="32" fill="#07111a" stroke="#00e5ff" strokeWidth="8" />
                          <circle cx={lm.x} cy={lm.y} r="12" fill="#eef6f8" />
                        </g>
                      ))}

                    {/* Active Objective Waypoint */}
                    {hud.waypointX !== null && hud.waypointY !== null && (
                      <g>
                        <circle
                          cx={hud.waypointX}
                          cy={hud.waypointY}
                          r="78"
                          fill={hud.activeMissionTitle ? '#00e5ff' : '#ffd166'}
                          fillOpacity="0.28"
                        />
                        <circle
                          cx={hud.waypointX}
                          cy={hud.waypointY}
                          r="36"
                          fill={hud.activeMissionTitle ? '#00e5ff' : '#ffd166'}
                        />
                      </g>
                    )}

                    {/* Player Position */}
                    <circle cx={hud.playerX} cy={hud.playerY} r="44" fill="#ff2e88" stroke="#ffffff" strokeWidth="14" />
                  </svg>
                </div>
              </div>

              {/* Right Column: District Guide & Quick Landmarks */}
              <div className="space-y-5">
                <div>
                  <h3 className="font-pixel text-xs text-[#00e5ff] mb-3">FOUR DISTRICTS OF MARINA</h3>
                  <div className="space-y-3 text-sm">
                    {(['harbour_row', 'old_town', 'film_street', 'marina_hills'] as const).map((d) => (
                      <div key={d} className="pb-2.5 border-b border-[#00e5ff]/10">
                        <div className="font-semibold text-[#eef6f8]">{DISTRICT_LABELS[d]}</div>
                        <div className="text-xs text-[#8aa4b5]">{DISTRICT_SUBTITLES[d]}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-pixel text-xs text-[#ffd166] mb-2">QUICK GPS PINS</h3>
                  <div className="grid grid-cols-1 gap-1.5">
                    {['gears_garage', 'radio_marina', 'regal_cinema', 'neon_lotus', 'sundari_dock', 'lighthouse', 'zafar_fort', 'commissioner_villa'].map(
                      (key) => {
                        const lm = LANDMARKS[key];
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
                                  </div>
                                  <div className="text-xs text-[#8aa4b5] mt-0.5 truncate">
                                    {DISTRICT_LABELS[m.district]} · Reward ₹{m.rewardCash.toLocaleString('en-IN')}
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
                  {SIDE_MISSIONS.map((m) => (
                    <div
                      key={m.id}
                      className="flex items-center justify-between gap-3 px-4 py-3.5 bg-[#0e1c2b] border border-[#00e5ff]/20 hover:border-[#ffd166]/55 transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-semibold text-[#eef6f8]">{m.title}</div>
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
                        <span>Start</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* ================= SETTINGS ================= */}
          {tab === 'settings' && (
            <div className="max-w-xl space-y-6">
              <div className="space-y-4">
                <h3 className="font-pixel text-xs text-[#00e5ff]">VISUAL &amp; WEATHER</h3>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">CRT Scanline Filter</div>
                    <div className="text-xs text-[#8aa4b5]">1987 broadcast monitor scanline overlay</div>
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
                    <div className="text-sm font-semibold text-[#eef6f8]">Monsoon Rain Intensity</div>
                    <div className="text-xs text-[#8aa4b5]">Adjust falling rain particle density</div>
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
                <h3 className="font-pixel text-xs text-[#00e5ff]">AUDIO &amp; RADIO</h3>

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

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">FM Radio Music</div>
                    <div className="text-xs text-[#8aa4b5]">Press R in-game to switch stations</div>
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
                    {settings.radioEnabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              <div className="pt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#00e5ff]/15">
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="px-4 py-2 text-xs font-semibold border border-[#00e5ff]/30 text-[#eef6f8] hover:bg-[#122638] cursor-pointer"
                >
                  Return to Title Screen
                </button>
                <button
                  type="button"
                  onClick={onResetSave}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#ff3b5c] hover:bg-[#ff3b5c]/10 border border-[#ff3b5c]/35 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Save Data</span>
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

### `src/components/ResultOverlays.tsx`

```tsx
import React, { useEffect, useState } from 'react';
import { MissionData } from '../game/types';
import { WEAPONS } from '../game/worldData';

interface MissionPassedProps {
  mission: MissionData;
  cashEarned: number;
  hasNextMission: boolean;
  onNextMission: () => void;
  onFreeRoam: () => void;
}

export const MissionPassedOverlay: React.FC<MissionPassedProps> = ({
  mission,
  cashEarned,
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
          {mission.isSide ? 'SIDE ACTIVITY COMPLETE' : `MISSION ${mission.number} OF 25`}
        </div>
        <h2 className="font-pixel text-2xl md:text-3xl text-[#ffd166] tracking-wider mb-1">
          MISSION PASSED
        </h2>
        <div className="text-sm text-[#cfe4ee] mb-6">{mission.title}</div>

        <div className="py-4 my-4 border-y border-[#00e5ff]/20 space-y-2">
          <div className="text-xs font-mono-num text-[#8aa4b5]">REWARD TALLY</div>
          <div className="font-mono-num text-3xl font-bold text-[#ffd166]">
            +₹{tally.toLocaleString('en-IN')}
          </div>
          {mission.unlocksWeapon && (
            <div className="text-xs font-pixel text-[#00e5ff] pt-1">
              WEAPON UNLOCKED: {WEAPONS[mission.unlocksWeapon].name}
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
              Next Mission
            </button>
          )}
          <button
            type="button"
            onClick={onFreeRoam}
            className="w-full sm:w-auto px-6 py-3 bg-[#122334] hover:bg-[#1a324a] border border-[#00e5ff]/35 text-[#eef6f8] font-pixel text-xs cursor-pointer whitespace-nowrap"
          >
            Continue Free Roam
          </button>
        </div>
      </div>
    </div>
  );
};

interface DownOverlayProps {
  kind: 'WASTED' | 'BUSTED';
  hasActiveMission: boolean;
  onRetryMission: () => void;
  onRespawnGarage: () => void;
}

export const PlayerDownOverlay: React.FC<DownOverlayProps> = ({
  kind,
  hasActiveMission,
  onRetryMission,
  onRespawnGarage,
}) => {
  const accent = kind === 'WASTED' ? '#ff3b5c' : '#38bdf8';

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-[#03050a]/88">
      <div
        className="w-full max-w-md bg-[#09121c] p-8 text-center border"
        style={{ borderColor: `${accent}80` }}
      >
        <h2
          className="font-pixel text-4xl tracking-widest mb-3"
          style={{ color: accent }}
        >
          {kind}
        </h2>
        <p className="text-sm text-[#9cb5c4] mb-7">
          {kind === 'WASTED'
            ? "Marina General patched you up before the monsoon washed out the streets."
            : "Inspector Rao's squad brought you in. Gears paid your bail at the Harbour Row desk."}
        </p>

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          {hasActiveMission && (
            <button
              type="button"
              onClick={onRetryMission}
              className="w-full sm:w-auto px-6 py-3 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-xs cursor-pointer whitespace-nowrap"
            >
              Retry Mission
            </button>
          )}
          <button
            type="button"
            onClick={onRespawnGarage}
            className="w-full sm:w-auto px-6 py-3 bg-[#122334] hover:bg-[#1a324a] border border-[#00e5ff]/35 text-[#eef6f8] font-pixel text-xs cursor-pointer whitespace-nowrap"
          >
            Respawn at Garage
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

