import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Gamepad2,
  HardDrive,
  Lock,
  MapPin,
  Play,
  RotateCcw,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { PWAInstallButton } from './PWAInstallModal';
import {
  COLORBLIND_LABELS,
  CONTROL_ACTION_LABELS,
  CONTROL_ACTION_ORDER,
  DEFAULT_KEY_BINDINGS,
  formatKeyLabel,
  normalizeKeyName,
} from '../game/accessibility';
import { getDistrictLabel, getDistrictSubtitle, LOCALE_LABELS, t } from '../game/i18n';
import { MAIN_MISSIONS, SIDE_MISSIONS } from '../game/missions';
import { VICE_CAMERA_PRESETS, VICE_CAMERA_PRESET_LABELS } from '../game/render/viceCamera';
import { resolveQualityPreset } from '../game/render/qualityPresets';
import { computeCompletionStats, exportSlotJson } from '../game/save';
import {
  ColorblindMode,
  ControlAction,
  GameSettings,
  GraphicsEffectToggles,
  HudSnapshot,
  LocaleId,
  MissionData,
  SaveSlotId,
  SaveSlotMetadata,
  SaveState,
  TextSpeed,
  TouchControlsMode,
} from '../game/types';
import {
  COOUM_CANAL,
  ELEVATED_DECKS,
  getCooumCenterY,
  getCooumHalfWidth,
} from '../game/world/terrainHeight';
import {
  ALL_RAIL_LOOP_IDS,
  RAIL_LOOPS,
  RAIL_STATIONS,
  sampleRailLoopPolyline,
} from '../game/world/madrasRailNetwork';
import {
  BAY_EAST_X,
  BUILDINGS,
  DISTRICT_LABELS,
  DISTRICT_SPLIT_X,
  DISTRICT_SPLIT_Y,
  FILM_REELS,
  LANDMARKS,
  ROADS,
  SEA_START_Y,
  SHOPS,
  STUNT_RAMPS,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../game/worldData';

const PAUSE_MAP_COOUM_POINTS = (() => {
  const top: string[] = [];
  const bot: string[] = [];
  for (let x = 0; x <= COOUM_CANAL.maxX; x += 360) {
    const cy = getCooumCenterY(x);
    const hw = getCooumHalfWidth(x);
    top.push(`${x},${Math.round(cy - hw)}`);
    bot.push(`${x},${Math.round(cy + hw)}`);
  }
  const ex = COOUM_CANAL.maxX;
  const ecy = getCooumCenterY(ex);
  const ehw = getCooumHalfWidth(ex);
  top.push(`${ex},${Math.round(ecy - ehw)}`);
  bot.push(`${ex},${Math.round(ecy + ehw)}`);
  bot.reverse();
  return `${top.join(' ')} ${bot.join(' ')}`;
})();

export type PauseTab = 'map' | 'missions' | 'controls' | 'saves' | 'settings';

interface PauseModalProps {
  initialTab: PauseTab;
  hud: HudSnapshot;
  save: SaveState;
  settings: GameSettings;
  activeSlotId: SaveSlotId;
  saveSlots: SaveSlotMetadata[];
  onClose: () => void;
  onStartMission: (mission: MissionData) => void;
  onFreeRoam: () => void;
  onSetCustomWaypoint: (pt: { x: number; y: number } | null) => void;
  onUpdateSettings: (next: GameSettings) => void;
  onSaveToSlot: (slotId: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onImportSlot: (slotId: SaveSlotId, rawJson: string) => boolean;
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
  activeSlotId,
  saveSlots,
  onClose,
  onStartMission,
  onFreeRoam,
  onSetCustomWaypoint,
  onUpdateSettings,
  onSaveToSlot,
  onLoadSlot,
  onDeleteSlot,
  onImportSlot,
  onResetSave,
  onReturnTitle,
}) => {
  const [tab, setTab] = useState<PauseTab>(initialTab);
  const [missionFilter, setMissionFilter] = useState<'main' | 'side'>('main');
  const [listeningAction, setListeningAction] = useState<ControlAction | null>(null);
  const [saveNotice, setSaveNotice] = useState<string | null>(null);
  const [importText, setImportText] = useState('');
  const [importTargetSlot, setImportTargetSlot] = useState<SaveSlotId | null>(null);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  // Key rebinding capture or Escape to close pause modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (listeningAction) {
        e.preventDefault();
        e.stopPropagation();
        if (e.key === 'Escape') {
          setListeningAction(null);
          return;
        }
        const normalized = normalizeKeyName(e.key);
        const current = settings.keyBindings ?? DEFAULT_KEY_BINDINGS;
        onUpdateSettings({
          ...settings,
          keyBindings: {
            ...current,
            [listeningAction]: normalized,
          },
        });
        setListeningAction(null);
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listeningAction, settings, onUpdateSettings, onClose]);

  const handleMapClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const rx = (e.clientX - rect.left) / rect.width;
    const ry = (e.clientY - rect.top) / rect.height;
    const wx = Math.max(150, Math.min(BAY_EAST_X - 40, rx * WORLD_WIDTH));
    const wy = Math.max(160, Math.min(WORLD_HEIGHT - 120, ry * WORLD_HEIGHT));
    onSetCustomWaypoint({ x: wx, y: wy });
  };

  const locale = settings.locale ?? 'en';
  const completedCount = save.completedMissionIds.length;
  const goldEligibleCount = MAIN_MISSIONS.filter((m) => Boolean(m.goldCriteria)).length;
  const completion = computeCompletionStats(save, {
    storyTotal: MAIN_MISSIONS.length,
    sideTotal: SIDE_MISSIONS.length,
    reelsTotal: FILM_REELS.length,
    jumpsTotal: STUNT_RAMPS.length,
    goldTotal: goldEligibleCount,
  });

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-4 md:p-8 bg-[#030810]/85">
      <div className="w-full max-w-5xl max-h-[88vh] flex flex-col bg-[#0a1520] border border-[#00e5ff]/30 shadow-[0_0_48px_rgba(0,0,0,0.75)]">
        {/* Top Modal Header */}
        <div className="flex flex-wrap items-center justify-between gap-4 px-6 py-4 border-b border-[#00e5ff]/20">
          <div>
            <div className="font-pixel text-lg text-[#eef6f8] tracking-wide">MARINA NIGHTS</div>
            <div className="text-xs font-mono-num text-[#8aa4b5]">
              {t(locale, 'pause.complete', { pct: completion.totalPct })} · {completedCount}/25 Story · ₹{save.cash.toLocaleString('en-IN')} · {save.collectedReels.length}/{hud.totalReels} Reels
            </div>
          </div>

          {/* Functional Segmented Tab Bar */}
          <div className="flex flex-wrap items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
            <button
              type="button"
              onClick={() => setTab('missions')}
              className={`px-3 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'missions' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              {t(locale, 'pause.tabMissions')}
            </button>
            <button
              type="button"
              onClick={() => setTab('map')}
              className={`px-3 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'map' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              {t(locale, 'pause.tabMap')}
            </button>
            <button
              type="button"
              onClick={() => setTab('controls')}
              className={`px-3 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'controls' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              CONTROLS
            </button>
            <button
              type="button"
              onClick={() => setTab('saves')}
              className={`px-3 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'saves' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              SAVES
            </button>
            <button
              type="button"
              onClick={() => setTab('settings')}
              className={`px-3 py-2 text-xs font-pixel transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                tab === 'settings' ? 'bg-[#ff2e88] text-white' : 'text-[#9cb5c4] hover:text-white'
              }`}
            >
              {t(locale, 'pause.tabSettings')}
            </button>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {t(locale, 'pause.resume')}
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
                    {/* Bay of Bengal water */}
                    <rect width={WORLD_WIDTH} height={WORLD_HEIGHT} fill="#061928" />
                    {/* Madras Land mass */}
                    <rect x={0} y={0} width={BAY_EAST_X} height={SEA_START_Y} fill="#10212e" />
                    {/* Marina Beach golden sand coastline */}
                    <rect x={BAY_EAST_X - 320} y={0} width={320} height={SEA_START_Y} fill="#3c3a2b" />
                    <rect x={0} y={SEA_START_Y - 210} width={BAY_EAST_X} height={210} fill="#353629" />

                    {/* District subtle color zones */}
                    <rect x={0} y={0} width={DISTRICT_SPLIT_X} height={DISTRICT_SPLIT_Y} fill="#ff9e3d" fillOpacity="0.06" />
                    <rect x={DISTRICT_SPLIT_X} y={0} width={BAY_EAST_X - DISTRICT_SPLIT_X} height={DISTRICT_SPLIT_Y} fill="#ff2e88" fillOpacity="0.07" />
                    <rect x={0} y={DISTRICT_SPLIT_Y} width={DISTRICT_SPLIT_X} height={SEA_START_Y - DISTRICT_SPLIT_Y} fill="#00e5ff" fillOpacity="0.05" />
                    <rect x={DISTRICT_SPLIT_X} y={DISTRICT_SPLIT_Y} width={BAY_EAST_X - DISTRICT_SPLIT_X} height={SEA_START_Y - DISTRICT_SPLIT_Y} fill="#ffd166" fillOpacity="0.05" />

                    {/* Cooum River flowing all the way east into Bay of Bengal */}
                    <polygon
                      points={PAUSE_MAP_COOUM_POINTS}
                      fill="#09293f"
                      stroke="#1d5b7d"
                      strokeWidth={32}
                    />

                    {/* Surface Roads */}
                    {ROADS.map((r, i) => (
                      <rect
                        key={i}
                        x={r.x}
                        y={r.y}
                        width={r.w}
                        height={r.h}
                        fill={r.roadClass === 'arterial' ? '#325166' : '#243a4a'}
                      />
                    ))}

                    {/* Engineered Bridges & Flyovers */}
                    {ELEVATED_DECKS.map((deck) => (
                      <rect
                        key={deck.id}
                        x={deck.x}
                        y={deck.y}
                        width={deck.w}
                        height={deck.h}
                        fill={deck.bridgeStyle === 'bowstring_arch' ? '#6d94ab' : '#537388'}
                        stroke="#a9d4ea"
                        strokeOpacity={0.7}
                        strokeWidth={22}
                      />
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

                    {/* Madras Suburban & Marina MRTS Railway Polyline Corridors */}
                    {ALL_RAIL_LOOP_IDS.map((lid) => {
                      const lp = RAIL_LOOPS[lid];
                      const pts = sampleRailLoopPolyline(lid, 220)
                        .map((p) => `${p.x.toFixed(0)},${p.z.toFixed(0)}`)
                        .join(' ');
                      return (
                        <g key={lp.id}>
                          <polygon
                            points={pts}
                            fill="none"
                            stroke="#091521"
                            strokeWidth={68}
                            strokeLinejoin="round"
                          />
                          <polygon
                            points={pts}
                            fill="none"
                            stroke={lp.colorHex}
                            strokeOpacity={0.85}
                            strokeWidth={38}
                            strokeDasharray="110 42"
                            strokeLinejoin="round"
                          />
                        </g>
                      );
                    })}

                    {/* Suburban Railway Stations */}
                    {RAIL_STATIONS.map((st) => {
                      const color = RAIL_LOOPS[st.loopId].colorHex;
                      return (
                        <g key={st.id}>
                          <rect
                            x={st.platformX - 110}
                            y={st.platformZ - 64}
                            width={220}
                            height={128}
                            rx={22}
                            fill="#07111a"
                            stroke={color}
                            strokeWidth={18}
                          />
                          <text
                            x={st.platformX}
                            y={st.platformZ + 28}
                            fill={color}
                            fontSize="78"
                            fontWeight="bold"
                            fontFamily="JetBrains Mono, monospace"
                            textAnchor="middle"
                          >
                            {st.shortCode}
                          </text>
                        </g>
                      );
                    })}

                    {/* Live 4-Car Articulated Trains */}
                    {hud.trainsMini?.map((tr) =>
                      tr.cars.map((car, ci) => {
                        const deg = (-car.yaw * 180) / Math.PI;
                        return (
                          <rect
                            key={`${tr.id}-${ci}`}
                            x={car.x - 40}
                            y={car.y - 110}
                            width={80}
                            height={220}
                            rx={16}
                            transform={`rotate(${deg} ${car.x} ${car.y})`}
                            fill={ci === 0 ? '#ffffff' : tr.colorHex}
                            stroke="#04101a"
                            strokeWidth={12}
                          />
                        );
                      })
                    )}

                    {/* District & Waterway labels */}
                    <text x={(120 + DISTRICT_SPLIT_X) / 2} y={(140 + DISTRICT_SPLIT_Y) / 2} fill="#ff9e3d" fillOpacity="0.65" fontSize="128" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      OLD TOWN
                    </text>
                    <text x={(DISTRICT_SPLIT_X + BAY_EAST_X) / 2} y={(140 + DISTRICT_SPLIT_Y) / 2} fill="#ff2e88" fillOpacity="0.65" fontSize="128" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      FILM STREET
                    </text>
                    <text x={(120 + DISTRICT_SPLIT_X) / 2} y={(DISTRICT_SPLIT_Y + SEA_START_Y) / 2} fill="#00e5ff" fillOpacity="0.65" fontSize="128" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      HARBOUR ROW
                    </text>
                    <text x={(DISTRICT_SPLIT_X + BAY_EAST_X) / 2} y={(DISTRICT_SPLIT_Y + SEA_START_Y) / 2} fill="#ffd166" fillOpacity="0.65" fontSize="128" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      MARINA HILLS
                    </text>
                    <text x={8200} y={COOUM_CANAL.centerY + 40} fill="#38bdf8" fillOpacity="0.72" fontSize="180" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      COOUM RIVER
                    </text>
                    <text x={BAY_EAST_X / 2} y={SEA_START_Y + 420} fill="#38bdf8" fillOpacity="0.55" fontSize="110" fontFamily="Silkscreen, monospace" textAnchor="middle">
                      MARINA BAY
                    </text>

                    {/* Key Landmarks */}
                    {Object.values(LANDMARKS)
                      .filter((lm) => lm.icon)
                      .map((lm) => (
                        <g key={lm.id}>
                          <circle cx={lm.x} cy={lm.y} r="36" fill="#07111a" stroke="#00e5ff" strokeWidth="8" />
                          <circle cx={lm.x} cy={lm.y} r="14" fill="#eef6f8" />
                        </g>
                      ))}

                    {/* Shops & Safehouse Diamond Pins */}
                    {SHOPS.map((shop) => (
                      <g key={shop.id}>
                        <polygon
                          points={`${shop.x},${shop.y - 54} ${shop.x + 54},${shop.y} ${shop.x},${shop.y + 54} ${shop.x - 54},${shop.y}`}
                          fill="#07111a"
                          stroke={shop.accent}
                          strokeWidth="12"
                        />
                        <circle cx={shop.x} cy={shop.y} r="16" fill={shop.accent} />
                      </g>
                    ))}

                    {/* Active Objective Waypoint */}
                    {hud.waypointX !== null && hud.waypointY !== null && (
                      <g>
                        <circle
                          cx={hud.waypointX}
                          cy={hud.waypointY}
                          r="92"
                          fill={hud.activeMissionTitle ? '#00e5ff' : '#ffd166'}
                          fillOpacity="0.28"
                        />
                        <circle
                          cx={hud.waypointX}
                          cy={hud.waypointY}
                          r="42"
                          fill={hud.activeMissionTitle ? '#00e5ff' : '#ffd166'}
                        />
                      </g>
                    )}

                    {/* Player Position */}
                    <circle cx={hud.playerX} cy={hud.playerY} r="54" fill="#ff2e88" stroke="#ffffff" strokeWidth="16" />
                  </svg>
                </div>
              </div>

              {/* Right Column: District Guide & Quick Landmarks */}
              <div className="space-y-5">
                <div>
                  <h3 className="font-pixel text-xs text-[#00e5ff] mb-3">{t(locale, 'pause.fourDistricts')}</h3>
                  <div className="space-y-3 text-sm">
                    {(['harbour_row', 'old_town', 'film_street', 'marina_hills'] as const).map((d) => (
                      <div key={d} className="pb-2.5 border-b border-[#00e5ff]/10">
                        <div className="font-semibold text-[#eef6f8]">{getDistrictLabel(locale, d)}</div>
                        <div className="text-xs text-[#8aa4b5]">{getDistrictSubtitle(locale, d)}</div>
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-pixel text-xs text-[#ff2e88] mb-2">SHOPS &amp; SAFEHOUSE</h3>
                  <div className="grid grid-cols-1 gap-1.5">
                    {SHOPS.map((shop) => (
                      <button
                        key={shop.id}
                        type="button"
                        onClick={() => onSetCustomWaypoint({ x: shop.x, y: shop.y })}
                        className="flex items-center justify-between px-3 py-1.5 text-xs text-left bg-[#0d1c2b] hover:bg-[#142b40] text-[#cfe4ee] transition-colors cursor-pointer"
                      >
                        <span className="truncate">{shop.name}</span>
                        <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color: shop.accent }} />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="font-pixel text-xs text-[#38bdf8] mb-2">MADRAS SUBURBAN RAILWAY</h3>
                  <div className="grid grid-cols-1 gap-1.5">
                    {RAIL_STATIONS.map((st) => {
                      const color = RAIL_LOOPS[st.loopId].colorHex;
                      return (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => onSetCustomWaypoint({ x: st.platformX, y: st.platformZ })}
                          className="flex items-center justify-between px-3 py-1.5 text-xs text-left bg-[#0d1c2b] hover:bg-[#142b40] text-[#cfe4ee] transition-colors cursor-pointer"
                        >
                          <span className="truncate">
                            <span className="font-mono-num font-bold mr-1.5" style={{ color }}>
                              [{st.shortCode}]
                            </span>
                            {st.name}
                          </span>
                          <MapPin className="w-3.5 h-3.5 shrink-0" style={{ color }} />
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="font-pixel text-xs text-[#ffd166] mb-2">QUICK GPS PINS</h3>
                  <div className="grid grid-cols-1 gap-1.5">
                    {['marina_hospital', 'police_depot', 'radio_marina', 'regal_cinema', 'neon_lotus', 'sundari_dock', 'lighthouse', 'zafar_fort', 'commissioner_villa'].map(
                      (key) => {
                        const lm = LANDMARKS[key];
                        if (!lm) return null;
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
              <div className="mt-3 pt-2 border-t border-white/10 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-[#8aa4b5]">
                <span>Map data © OpenStreetMap contributors (ODbL) · Municipal boundaries © DataMeet (CC-BY)</span>
                <span>See LICENSES.md for full attribution</span>
              </div>
            </div>
          )}

          {/* ================= MISSION LOG (25 MAIN + SIDE ACTIVITIES) ================= */}
          {tab === 'missions' && (
            <div className="space-y-5">
              {/* City Completion Tracker */}
              <div className="bg-[#08131f] border border-[#00e5ff]/25 p-4 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <div className="font-pixel text-xs text-[#00e5ff]">MARINA COMPLETION TRACKER</div>
                    <div className="text-[11px] text-[#8aa4b5]">
                      Story 40% · Side Activities 15% · Film Reels 15% · Stunt Jumps 15% · Gold Medals 15%
                    </div>
                  </div>
                  <div className="font-mono-num text-2xl font-bold text-[#ffd166]">
                    {completion.totalPct}%
                  </div>
                </div>
                <div className="w-full h-2 bg-[#142332]">
                  <div
                    className="h-full bg-[#00e5ff] transition-all duration-300"
                    style={{ width: `${completion.totalPct}%` }}
                  />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 text-xs font-mono-num">
                  {[
                    { label: 'STORY', done: completion.storyDone, total: completion.storyTotal, color: '#ff2e88' },
                    { label: 'SIDE JOBS', done: completion.sideDone, total: completion.sideTotal, color: '#00e5ff' },
                    { label: 'FILM REELS', done: completion.reelsDone, total: completion.reelsTotal, color: '#ffd166' },
                    { label: 'STUNT JUMPS', done: completion.jumpsDone, total: completion.jumpsTotal, color: '#ff9e3d' },
                    { label: 'GOLD MEDALS', done: completion.goldDone, total: completion.goldTotal, color: '#10b981' },
                  ].map((stat) => (
                    <div key={stat.label} className="bg-[#0d1c2b] border border-white/5 px-2.5 py-2">
                      <div className="flex items-center justify-between text-[10px] text-[#8aa4b5]">
                        <span>{stat.label}</span>
                        <span className="text-[#eef6f8]">
                          {stat.done}/{stat.total}
                        </span>
                      </div>
                      <div className="w-full h-1 bg-[#18293a] mt-1.5">
                        <div
                          className="h-full"
                          style={{
                            width: `${Math.min(100, (stat.done / Math.max(1, stat.total)) * 100)}%`,
                            backgroundColor: stat.color,
                          }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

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
                            const gold = (save.goldMedalMissionIds ?? []).includes(m.id);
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
                                    {gold && (
                                      <span
                                        title="Gold Medal Earned"
                                        className="text-xs font-mono-num text-[#ffd166] shrink-0"
                                      >
                                        ★
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-xs text-[#8aa4b5] mt-0.5 truncate">
                                    {DISTRICT_LABELS[m.district]} · Reward ₹{m.rewardCash.toLocaleString('en-IN')}
                                    {m.goldCriteria && !gold ? ` · Gold: ${m.goldCriteria.description}` : ''}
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
                  {SIDE_MISSIONS.map((m) => {
                    const sideDone = (save.completedSideIds ?? []).includes(m.id);
                    return (
                      <div
                        key={m.id}
                        className="flex items-center justify-between gap-3 px-4 py-3.5 bg-[#0e1c2b] border border-[#00e5ff]/20 hover:border-[#ffd166]/55 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm font-semibold text-[#eef6f8]">
                            <span className="truncate">{m.title}</span>
                            {sideDone && <Check className="w-4 h-4 text-[#10b981] shrink-0" />}
                          </div>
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
                          <span>{sideDone ? 'Replay' : 'Start'}</span>
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* ================= CONTROLS (KEY REBINDING, GAMEPAD & TOUCH) ================= */}
          {tab === 'controls' && (
            <div className="space-y-6">
              {/* Gamepad & Touch Device Row */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-[#08131f] border border-[#00e5ff]/25 p-4 space-y-2">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-pixel text-xs text-[#00e5ff]">
                      <Gamepad2 className="w-4 h-4" />
                      <span>GAMEPAD SUPPORT</span>
                    </div>
                    <span
                      className={`text-[11px] font-mono-num ${
                        hud.gamepadConnected ? 'text-[#10b981]' : 'text-[#8aa4b5]'
                      }`}
                    >
                      {hud.gamepadConnected ? 'CONNECTED' : 'STANDBY'}
                    </span>
                  </div>
                  <div className="text-xs text-[#9cb5c4] leading-relaxed">
                    Left Stick / D-Pad: Move &amp; Steer · Right Stick: Aim · RT: Fire / Gas · LT: Brake ·
                    X: Enter / Interact · B: Roll / Drift · Y: Weapon · RB: Radio · LB: Horn · Start: Pause
                  </div>
                </div>

                <div className="bg-[#08131f] border border-[#00e5ff]/25 p-4 flex flex-col justify-between gap-3">
                  <div>
                    <div className="font-pixel text-xs text-[#00e5ff]">MOBILE TOUCH CONTROLS</div>
                    <div className="text-xs text-[#8aa4b5] mt-1">
                      Virtual thumbstick and action buttons (Auto detects touch screens)
                    </div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20 self-start">
                    {(['auto', 'on', 'off'] as TouchControlsMode[]).map((tm) => (
                      <button
                        key={tm}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, touchControls: tm })}
                        className={`px-3 py-1 text-xs uppercase cursor-pointer ${
                          (settings.touchControls ?? 'auto') === tm
                            ? 'bg-[#00e5ff] text-[#04101a] font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {tm}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Keyboard Rebinding List */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="font-pixel text-xs text-[#ffd166]">KEYBOARD REBINDING</h3>
                    <div className="text-xs text-[#8aa4b5]">
                      Click any binding and press a new key (Esc cancels). Arrow keys remain active as movement backup.
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        keyBindings: { ...DEFAULT_KEY_BINDINGS },
                      })
                    }
                    className="flex items-center gap-1.5 px-3 py-1.5 text-xs border border-[#00e5ff]/30 text-[#00e5ff] hover:bg-[#00e5ff]/10 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset Default Keys</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {CONTROL_ACTION_ORDER.map((action) => {
                    const meta = CONTROL_ACTION_LABELS[action];
                    const bindings = settings.keyBindings ?? DEFAULT_KEY_BINDINGS;
                    const isListening = listeningAction === action;
                    return (
                      <div
                        key={action}
                        className={`flex items-center justify-between gap-3 px-3.5 py-2.5 border ${
                          isListening
                            ? 'bg-[#1a132b] border-[#ff2e88]'
                            : 'bg-[#0d1c2b] border-[#00e5ff]/15'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-semibold text-[#eef6f8]">{meta.label}</div>
                          <div className="text-[11px] text-[#7e98aa] truncate">{meta.hint}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setListeningAction(isListening ? null : action)}
                          className={`px-3 py-1.5 text-xs font-mono-num min-w-[82px] text-center cursor-pointer shrink-0 ${
                            isListening
                              ? 'bg-[#ff2e88] text-white'
                              : 'bg-[#060f18] border border-[#00e5ff]/35 text-[#00e5ff] hover:border-[#00e5ff]'
                          }`}
                        >
                          {isListening ? 'PRESS KEY...' : formatKeyLabel(bindings[action])}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ================= MULTIPLE SAVE SLOTS & MIGRATIONS ================= */}
          {tab === 'saves' && (
            <div className="max-w-3xl space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-pixel text-xs text-[#00e5ff]">SAVE SLOTS &amp; AUTOSAVE</h3>
                  <div className="text-xs text-[#8aa4b5]">
                    Versioned Schema v3 with automatic legacy migration and periodic 45s autosave.
                  </div>
                </div>
                {saveNotice && (
                  <div className="text-xs font-mono-num text-[#ffd166] bg-[#08131f] border border-[#ffd166]/40 px-3 py-1">
                    {saveNotice}
                  </div>
                )}
              </div>

              <div className="space-y-2.5">
                {saveSlots.map((slot) => {
                  const isActive = slot.slotId === activeSlotId;
                  return (
                    <div
                      key={slot.slotId}
                      className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 border ${
                        isActive
                          ? 'bg-[#102336] border-[#00e5ff]/55'
                          : 'bg-[#08131f] border-[#00e5ff]/18'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs font-pixel text-[#eef6f8]">
                          <HardDrive className="w-3.5 h-3.5 text-[#00e5ff]" />
                          <span>{slot.label.toUpperCase()}</span>
                          {isActive && (
                            <span className="text-[10px] font-mono-num text-[#00e5ff]">ACTIVE</span>
                          )}
                          {slot.isAutosave && (
                            <span className="text-[10px] font-mono-num text-[#ffd166]">AUTO</span>
                          )}
                          {!slot.isEmpty && (
                            <span className="text-[10px] font-mono-num text-[#6d8a9c]">
                              v{slot.version}
                            </span>
                          )}
                        </div>
                        {slot.isEmpty ? (
                          <div className="text-xs font-mono-num text-[#6d8a9c] mt-1">
                            Empty slot
                          </div>
                        ) : (
                          <div className="text-xs font-mono-num text-[#9cb5c4] mt-1">
                            {slot.completedMissions}/25 Story · ₹{slot.cash.toLocaleString('en-IN')} ·{' '}
                            {slot.completionPct}% ·{' '}
                            {slot.savedAt ? new Date(slot.savedAt).toLocaleString() : 'Saved'}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {!slot.isAutosave && (
                          <button
                            type="button"
                            onClick={() => {
                              onSaveToSlot(slot.slotId);
                              setSaveNotice(`Saved progress to ${slot.label}.`);
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-[11px] cursor-pointer"
                          >
                            <Save className="w-3 h-3" />
                            <span>SAVE</span>
                          </button>
                        )}
                        {!slot.isEmpty && (
                          <button
                            type="button"
                            onClick={() => {
                              onLoadSlot(slot.slotId);
                              setSaveNotice(`Loaded ${slot.label}.`);
                            }}
                            className="flex items-center gap-1 px-3 py-1.5 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-[11px] cursor-pointer"
                          >
                            <Play className="w-3 h-3" />
                            <span>LOAD</span>
                          </button>
                        )}
                        {!slot.isEmpty && (
                          <button
                            type="button"
                            title="Copy JSON Backup"
                            onClick={() => {
                              const json = exportSlotJson(slot.slotId);
                              if (navigator.clipboard?.writeText) {
                                void navigator.clipboard.writeText(json);
                                setSaveNotice(`Copied ${slot.label} JSON backup to clipboard.`);
                              } else {
                                setImportTargetSlot(slot.slotId);
                                setImportText(json);
                              }
                            }}
                            className="p-1.5 border border-[#00e5ff]/30 text-[#00e5ff] hover:bg-[#00e5ff]/10 cursor-pointer"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!slot.isAutosave && (
                          <button
                            type="button"
                            title="Import JSON into Slot"
                            onClick={() => {
                              setImportTargetSlot(slot.slotId);
                              setImportText('');
                            }}
                            className="p-1.5 border border-[#ffd166]/35 text-[#ffd166] hover:bg-[#ffd166]/10 cursor-pointer"
                          >
                            <Upload className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {!slot.isEmpty && (
                          <button
                            type="button"
                            title="Delete Slot"
                            onClick={() => {
                              onDeleteSlot(slot.slotId);
                              setSaveNotice(`Deleted ${slot.label}.`);
                            }}
                            className="p-1.5 border border-[#ff3b5c]/35 text-[#ff3b5c] hover:bg-[#ff3b5c]/15 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>

              {importTargetSlot && (
                <div className="bg-[#060f18] border border-[#ffd166]/40 p-4 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-pixel text-[#ffd166]">
                    <span>IMPORT SAVE JSON INTO {importTargetSlot.toUpperCase()}</span>
                    <button
                      type="button"
                      onClick={() => setImportTargetSlot(null)}
                      className="text-[#8aa4b5] hover:text-white cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                  <textarea
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    rows={4}
                    placeholder="Paste exported Marina Nights save JSON (v1/v2/v3 supported)..."
                    className="w-full bg-[#040a11] border border-[#00e5ff]/25 p-2.5 text-xs font-mono-num text-[#eef6f8] focus:outline-none focus:border-[#00e5ff]"
                  />
                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setImportTargetSlot(null)}
                      className="px-3 py-1.5 text-xs text-[#8aa4b5] hover:text-white cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const ok = onImportSlot(importTargetSlot, importText);
                        setSaveNotice(
                          ok
                            ? `Imported and migrated save into ${importTargetSlot.toUpperCase()}.`
                            : 'Invalid save JSON — please verify the pasted backup.'
                        );
                        if (ok) {
                          setImportTargetSlot(null);
                          setImportText('');
                        }
                      }}
                      className="px-4 py-1.5 bg-[#00e5ff] text-[#04101a] font-pixel text-xs cursor-pointer"
                    >
                      IMPORT &amp; MIGRATE
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ================= SETTINGS ================= */}
          {tab === 'settings' && (
            <div className="max-w-2xl space-y-6">
              <div className="space-y-4">
                <h3 className="font-pixel text-xs text-[#00e5ff]">VISUAL &amp; ACCESSIBILITY</h3>

                <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">3D Chase Camera Angle</div>
                    <div className="text-xs text-[#8aa4b5]">
                      Press <span className="text-[#ffd166] font-mono-num">V</span> anytime in-game to cycle chase distances (RMB drag or mouse look)
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                    {VICE_CAMERA_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, cameraPreset: preset })}
                        className={`px-2.5 py-1 text-xs cursor-pointer ${
                          (settings.cameraPreset ?? 'chase_close') === preset
                            ? 'bg-[#ff2e88] text-white font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {VICE_CAMERA_PRESET_LABELS[preset]}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">On-Foot Shoulder Offset</div>
                    <div className="text-xs text-[#8aa4b5]">
                      Frames Kai cleanly beside parked cars &amp; walls while keeping sightlines open
                    </div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                    {(['left', 'center', 'right'] as const).map((side) => (
                      <button
                        key={side}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, cameraShoulderOffset: side })}
                        className={`px-2.5 py-1 text-xs cursor-pointer capitalize ${
                          (settings.cameraShoulderOffset ?? 'right') === side
                            ? 'bg-[#00e5ff] text-[#050c14] font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {side}
                      </button>
                    ))}
                  </div>
                </div>

                {/* ================= GRAPHICS (QUALITY PRESET & PER-EFFECT TOGGLES) ================= */}
                <div className="bg-[#08131f] border border-[#00e5ff]/25 p-4 space-y-3">
                  {(() => {
                    const hwCores =
                      typeof navigator !== 'undefined' ? navigator.hardwareConcurrency ?? 4 : 4;
                    const resolved = resolveQualityPreset(
                      settings.qualityPreset,
                      false,
                      hwCores,
                      settings.graphicsEffects
                    );
                    const fx = settings.graphicsEffects ?? {};
                    const hasOverrides = Object.keys(fx).length > 0;
                    const toggleEffect = (key: keyof GraphicsEffectToggles, currentVal: boolean) => {
                      onUpdateSettings({
                        ...settings,
                        graphicsEffects: {
                          ...fx,
                          [key]: !currentVal,
                        },
                      });
                    };
                    const effectRows: Array<{
                      key: keyof GraphicsEffectToggles;
                      label: string;
                      desc: string;
                      active: boolean;
                      disabled?: boolean;
                    }> = [
                      {
                        key: 'cascadedShadows',
                        label: 'Cascaded Shadows (3x CSM)',
                        desc: `Texel-snapped sun/moon shadow cascades (${resolved.shadowMapSize > 0 ? `3x${resolved.shadowMapSize}` : 'OFF'}) with smooth distance fade`,
                        active: resolved.cascadedShadowsEnabled,
                      },
                      {
                        key: 'softShadows',
                        label: 'Contact-Hardening Soft Shadows (PCSS)',
                        desc: 'Dual-ring Vogel-disk soft penumbra (High/Ultra default; requires CSM)',
                        active: resolved.softShadowsEnabled,
                        disabled: !resolved.cascadedShadowsEnabled,
                      },
                      {
                        key: 'nightCityLights',
                        label: '100+ Night City Lights',
                        desc: 'Prioritized PointLights + instanced wet-road light-pool decals & glow halos',
                        active: resolved.nightCityLightsEnabled,
                      },
                      {
                        key: 'irradianceProbes',
                        label: 'Regional Irradiance Probes',
                        desc: 'Bazaar, neon strip, harbour & beach ambient bounce so shadows stay rich',
                        active: resolved.irradianceProbesEnabled,
                      },
                      {
                        key: 'ssao',
                        label: 'Screen-Space AO (GTAO)',
                        desc: `Grounded contact darkening under tires, curbs & alleys (${resolved.ssaoEnabled ? `${Math.round(resolved.ssaoResolutionScale * 100)}% res` : 'OFF'})`,
                        active: resolved.ssaoEnabled,
                      },
                      {
                        key: 'ssr',
                        label: 'Wet-Road Reflections (SSR)',
                        desc: `Real-time neon & building reflections in monsoon puddles (${resolved.ssrEnabled ? `${resolved.ssrSteps} steps` : 'OFF'})`,
                        active: resolved.ssrEnabled,
                      },
                      {
                        key: 'volumetricFog',
                        label: 'Volumetric Height Fog',
                        desc: `Low-lying Bay of Bengal coastal mist & Mie sunset haze (${resolved.volumetricFogEnabled ? `${Math.round(resolved.volumetricResolutionScale * 100)}% res` : 'OFF'})`,
                        active: resolved.volumetricFogEnabled,
                      },
                      {
                        key: 'godRays',
                        label: 'Sun / Moon Light Shafts (God Rays)',
                        desc: `Crepuscular rays streaming around Madras skyline & palms (${resolved.godRaysEnabled ? `${resolved.godRaySteps} steps` : 'OFF'})`,
                        active: resolved.godRaysEnabled,
                      },
                      {
                        key: 'windFoliage',
                        label: 'Monsoon Wind Foliage',
                        desc: 'GPU vertex-shader palm trunk bend & frond tip flutter driven by Bay gusts',
                        active: resolved.windFoliageEnabled,
                      },
                      {
                        key: 'interiorParallax',
                        label: 'Window Interior Parallax & Micro-Detail',
                        desc: '3D perspective-shifted lit Madras apartment rooms + wet road rain ripples & wall grime',
                        active: resolved.interiorParallaxEnabled,
                      },
                      {
                        key: 'worldDecals',
                        label: 'Street Wear & Impact Decals',
                        desc: `Instanced road oil slicks, tar patches, manholes & combat scorch marks (${resolved.worldDecalsEnabled ? `${resolved.maxStaticDecals} street` : 'OFF'})`,
                        active: resolved.worldDecalsEnabled,
                      },
                      {
                        key: 'taa',
                        label: 'Temporal Anti-Aliasing (TAA)',
                        desc: '3x3 neighborhood-clamped temporal resolve to stabilize fine edges & neon shimmer',
                        active: resolved.taaEnabled,
                      },
                      {
                        key: 'motionBlur',
                        label: 'Velocity Motion Blur',
                        desc: `Camera-velocity & high-speed driving shutter blur (${resolved.motionBlurEnabled ? `${resolved.motionBlurSamples} taps` : 'OFF'})`,
                        active: resolved.motionBlurEnabled,
                      },
                      {
                        key: 'depthOfField',
                        label: 'Cinematic Depth-of-Field (DoF)',
                        desc: `Shallow bokeh in cutscenes & subtle distant horizon softening (${resolved.dofEnabled ? `${resolved.dofSamples} taps` : 'OFF'})`,
                        active: resolved.dofEnabled,
                      },
                      {
                        key: 'colorLut',
                        label: '1987 Madras 3D LUT & Anamorphic Lens',
                        desc: 'Kodak night/golden-coast/day 3D color grading + horizontal neon & headlight lens streaks',
                        active: resolved.colorLutEnabled,
                      },
                      {
                        key: 'bloom',
                        label: 'HDR Bloom & Filmic Post-FX',
                        desc: 'Thresholded neon/headlight bloom, AgX tone map & FXAA',
                        active: resolved.bloomEnabled,
                      },
                    ];

                    return (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#00e5ff]/15">
                          <div>
                            <div className="font-pixel text-xs text-[#00e5ff]">GRAPHICS</div>
                            <div className="text-xs text-[#8aa4b5] mt-0.5">
                              Preset + per-effect overrides · Press{' '}
                              <span className="text-[#ffd166] font-mono-num">F3</span> for live GPU telemetry
                            </div>
                          </div>
                          <div className="flex flex-wrap items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                            {(['auto', 'low', 'medium', 'high', 'ultra'] as const).map((tier) => (
                              <button
                                key={tier}
                                type="button"
                                onClick={() =>
                                  onUpdateSettings({
                                    ...settings,
                                    qualityPreset: tier,
                                    graphicsEffects: {},
                                  })
                                }
                                className={`px-2.5 py-1 text-xs uppercase cursor-pointer ${
                                  (settings.qualityPreset ?? 'auto') === tier
                                    ? 'bg-[#00e5ff] text-[#04101a] font-semibold'
                                    : 'text-[#8aa4b5] hover:text-white'
                                }`}
                              >
                                {tier}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="space-y-2">
                          {effectRows.map((row) => (
                            <div
                              key={row.key}
                              className="flex items-center justify-between gap-3 py-1.5 border-b border-[#00e5ff]/10 last:border-b-0"
                            >
                              <div className="min-w-0">
                                <div className="text-xs font-semibold text-[#eef6f8]">
                                  {row.label}
                                </div>
                                <div className="text-[11px] text-[#8aa4b5]">{row.desc}</div>
                              </div>
                              <button
                                type="button"
                                disabled={row.disabled}
                                onClick={() => toggleEffect(row.key, row.active)}
                                className={`px-3.5 py-1 text-xs font-pixel shrink-0 ${
                                  row.disabled
                                    ? 'bg-[#0b1622] text-[#4b6273] cursor-not-allowed'
                                    : row.active
                                      ? 'bg-[#00e5ff] text-[#04101a] cursor-pointer'
                                      : 'bg-[#122233] text-[#9cb5c4] hover:text-white cursor-pointer'
                                }`}
                              >
                                {row.active ? 'ON' : 'OFF'}
                              </button>
                            </div>
                          ))}
                        </div>

                        {hasOverrides && (
                          <div className="flex justify-end pt-1">
                            <button
                              type="button"
                              onClick={() =>
                                onUpdateSettings({ ...settings, graphicsEffects: {} })
                              }
                              className="flex items-center gap-1.5 px-2.5 py-1 text-[11px] border border-[#00e5ff]/30 text-[#00e5ff] hover:bg-[#00e5ff]/10 cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              <span>Reset Effects to Preset</span>
                            </button>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">CRT Broadcast Shader</div>
                    <div className="text-xs text-[#8aa4b5]">
                      1987 scanlines, phosphor curvature &amp; vignette overlay
                    </div>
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
                    <div className="text-sm font-semibold text-[#eef6f8]">Screen Shake</div>
                    <div className="text-xs text-[#8aa4b5]">
                      Camera impact shake on crashes, explosions, gunfire &amp; cutscenes
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        screenShake: settings.screenShake === false ? true : false,
                      })
                    }
                    className={`px-4 py-1.5 text-xs font-pixel cursor-pointer ${
                      settings.screenShake !== false
                        ? 'bg-[#00e5ff] text-[#04101a]'
                        : 'bg-[#122233] text-[#9cb5c4]'
                    }`}
                  >
                    {settings.screenShake !== false ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">Reduced Flashing (Police Strobes)</div>
                    <div className="text-xs text-[#8aa4b5]">
                      Replaces rapid red/blue siren strobes, neon flicker &amp; cutscene flashes with calm steady light
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        reducedFlashing: !settings.reducedFlashing,
                      })
                    }
                    className={`px-4 py-1.5 text-xs font-pixel cursor-pointer ${
                      settings.reducedFlashing
                        ? 'bg-[#00e5ff] text-[#04101a]'
                        : 'bg-[#122233] text-[#9cb5c4]'
                    }`}
                  >
                    {settings.reducedFlashing ? 'ON' : 'OFF'}
                  </button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">Colourblind-Safe Palette</div>
                    <div className="text-xs text-[#8aa4b5]">
                      {COLORBLIND_LABELS[settings.colorblindMode ?? 'none'].desc}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                    {(['none', 'deuteranopia', 'protanopia', 'tritanopia'] as ColorblindMode[]).map(
                      (cb) => (
                        <button
                          key={cb}
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, colorblindMode: cb })}
                          className={`px-2.5 py-1 text-xs cursor-pointer ${
                            (settings.colorblindMode ?? 'none') === cb
                              ? 'bg-[#ff2e88] text-white font-semibold'
                              : 'text-[#8aa4b5] hover:text-white'
                          }`}
                        >
                          {COLORBLIND_LABELS[cb].label}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">Monsoon Rain Intensity</div>
                    <div className="text-xs text-[#8aa4b5]">Adjusts weather cycle bias &amp; rain audio</div>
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
                <h3 className="font-pixel text-xs text-[#00e5ff]">AUDIO MIXER &amp; RADIO</h3>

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

                {/* Volume Sliders: Master, Music, SFX, Radio */}
                {(
                  [
                    { key: 'masterVolume', label: 'Master Volume', fallback: 0.85 },
                    { key: 'musicVolume', label: 'Adaptive Music Volume', fallback: 0.75 },
                    { key: 'sfxVolume', label: 'SFX & Ambience Volume', fallback: 0.9 },
                    { key: 'radioVolume', label: 'FM Radio Volume', fallback: 0.8 },
                  ] as const
                ).map((slider) => {
                  const val = Math.round(((settings[slider.key] ?? slider.fallback) as number) * 100);
                  return (
                    <div
                      key={slider.key}
                      className="flex items-center justify-between gap-4 py-1.5 border-b border-[#00e5ff]/10"
                    >
                      <span className="text-xs font-semibold text-[#cfe4ee] w-44">
                        {slider.label}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        step={5}
                        value={val}
                        aria-label={slider.label}
                        onChange={(e) =>
                          onUpdateSettings({
                            ...settings,
                            [slider.key]: Number(e.target.value) / 100,
                          })
                        }
                        className="flex-1 accent-[#00e5ff] cursor-pointer"
                      />
                      <span className="text-xs font-mono-num text-[#00e5ff] w-10 text-right">
                        {val}%
                      </span>
                    </div>
                  );
                })}

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">{t(locale, 'settings.radioMusic')}</div>
                    <div className="text-xs text-[#8aa4b5]">Press R in-game to switch stations (auto-layers calm/tension/chase)</div>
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
                    {settings.radioEnabled ? t(locale, 'settings.on') : t(locale, 'settings.off')}
                  </button>
                </div>
              </div>

              {/* STORY, SUBTITLES & LANGUAGE */}
              <div className="space-y-4">
                <h3 className="font-pixel text-xs text-[#00e5ff]">{t(locale, 'settings.storyHeader')}</h3>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">{t(locale, 'settings.subtitlesTitle')}</div>
                    <div className="text-xs text-[#8aa4b5]">{t(locale, 'settings.subtitlesDesc')}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        subtitlesEnabled: settings.subtitlesEnabled === false ? true : false,
                      })
                    }
                    className={`px-4 py-1.5 text-xs font-pixel cursor-pointer ${
                      settings.subtitlesEnabled !== false
                        ? 'bg-[#00e5ff] text-[#04101a]'
                        : 'bg-[#122233] text-[#9cb5c4]'
                    }`}
                  >
                    {settings.subtitlesEnabled !== false ? t(locale, 'settings.on') : t(locale, 'settings.off')}
                  </button>
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">{t(locale, 'settings.subtitleSizeTitle')}</div>
                    <div className="text-xs text-[#8aa4b5]">{t(locale, 'settings.subtitleSizeDesc')}</div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                    {(['normal', 'large'] as const).map((sz) => (
                      <button
                        key={sz}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, subtitleSize: sz })}
                        className={`px-3 py-1 text-xs capitalize cursor-pointer ${
                          (settings.subtitleSize ?? 'normal') === sz
                            ? 'bg-[#00e5ff] text-[#04101a] font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {sz}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">{t(locale, 'settings.textSpeedTitle')}</div>
                    <div className="text-xs text-[#8aa4b5]">{t(locale, 'settings.textSpeedDesc')}</div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20">
                    {(['slow', 'normal', 'fast', 'instant'] as TextSpeed[]).map((spd) => (
                      <button
                        key={spd}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, textSpeed: spd })}
                        className={`px-2.5 py-1 text-xs capitalize cursor-pointer ${
                          (settings.textSpeed ?? 'normal') === spd
                            ? 'bg-[#ff2e88] text-white font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {spd}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between gap-4 py-2 border-b border-[#00e5ff]/10">
                  <div>
                    <div className="text-sm font-semibold text-[#eef6f8]">{t(locale, 'settings.languageTitle')}</div>
                    <div className="text-xs text-[#8aa4b5]">{t(locale, 'settings.languageDesc')}</div>
                  </div>
                  <div className="flex items-center gap-1 bg-[#060f18] p-1 border border-[#00e5ff]/20 shrink-0">
                    {(['en', 'ta', 'hi'] as LocaleId[]).map((loc) => (
                      <button
                        key={loc}
                        type="button"
                        onClick={() => onUpdateSettings({ ...settings, locale: loc })}
                        className={`px-2.5 py-1 text-xs cursor-pointer whitespace-nowrap ${
                          locale === loc
                            ? 'bg-[#00e5ff] text-[#04101a] font-semibold'
                            : 'text-[#8aa4b5] hover:text-white'
                        }`}
                      >
                        {LOCALE_LABELS[loc].split(' ')[0]}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="pt-4 flex flex-wrap items-center justify-between gap-4 border-t border-[#00e5ff]/15">
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="px-4 py-2 text-xs font-semibold border border-[#00e5ff]/30 text-[#eef6f8] hover:bg-[#122638] cursor-pointer"
                >
                  {t(locale, 'settings.returnTitle')}
                </button>
                <button
                  type="button"
                  onClick={onResetSave}
                  className="flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#ff3b5c] hover:bg-[#ff3b5c]/10 border border-[#ff3b5c]/35 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{t(locale, 'settings.resetSave')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
