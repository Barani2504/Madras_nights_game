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
