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
