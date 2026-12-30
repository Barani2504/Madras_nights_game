import React, { useEffect, useRef, useState } from 'react';
import { Crosshair, Gamepad2, Globe, Map, Pause, Radio, Save, Video, Volume2, VolumeX } from 'lucide-react';
import {
  DEFAULT_KEY_BINDINGS,
  formatKeyLabel,
  getAccessiblePalette,
} from '../game/accessibility';
import { getTextSpeedConfig, t } from '../game/i18n';
import { VICE_CAMERA_PRESET_LABELS } from '../game/render/viceCamera';
import { GameSettings, HudSnapshot, WeaponId } from '../game/types';
import { WEAPONS } from '../game/worldData';
import { DistrictBanner } from './DistrictBanner';
import { Radar } from './Radar';
import { VehicleClusterHud } from './VehicleClusterHud';
import { WeaponWheel } from './WeaponWheel';

const WEAPON_SHORT_LABELS: Record<WeaponId, string> = {
  fists: 'Fists',
  pipe: 'Pipe',
  pistol: '9mm',
  smg: 'SMG',
  shotgun: 'Shotgun',
  molotov: 'Molotov',
  grenade: 'Grenade',
};

interface GameHudProps {
  hud: HudSnapshot;
  muted: boolean;
  settings?: GameSettings;
  onTogglePause: () => void;
  onToggleMap: () => void;
  onCycleRadio: () => void;
  onCycleCamera: () => void;
  onToggleMute: () => void;
  onSelectWeapon: (w: WeaponId) => void;
  onWeaponWheelToggle?: (open: boolean) => void;
  realChennaiActive?: boolean;
  chennaiOverview?: boolean;
  gamePeriod?: '1987' | '2026';
  focusMacroX?: number;
  focusMacroZ?: number;
  disableShortcuts?: boolean;
  onToggleRealChennai?: () => void;
}

export const GameHud: React.FC<GameHudProps> = ({
  hud,
  muted,
  settings,
  onTogglePause,
  onToggleMap,
  onCycleRadio,
  onCycleCamera,
  onToggleMute,
  onSelectWeapon,
  onWeaponWheelToggle,
  realChennaiActive = true,
  chennaiOverview = false,
  gamePeriod = '1987',
  focusMacroX,
  focusMacroZ,
  disableShortcuts = false,
  onToggleRealChennai,
}) => {
  const locale = settings?.locale ?? 'en';
  const subtitlesEnabled = settings?.subtitlesEnabled !== false;
  const subtitleSize = settings?.subtitleSize ?? 'normal';
  const textSpeed = settings?.textSpeed ?? 'normal';
  const reducedFlashing = Boolean(settings?.reducedFlashing);
  const palette = getAccessiblePalette(settings?.colorblindMode);
  const dodgeKeyLabel = formatKeyLabel(settings?.keyBindings?.dodge ?? DEFAULT_KEY_BINDINGS.dodge);

  // Animated ticking cash counter with gain/loss colour flash
  const [displayCash, setDisplayCash] = useState(hud.cash);
  const [cashFlash, setCashFlash] = useState<'none' | 'gain' | 'loss'>('none');
  const prevCashRef = useRef(hud.cash);
  useEffect(() => {
    if (hud.cash !== prevCashRef.current) {
      setCashFlash(hud.cash > prevCashRef.current ? 'gain' : 'loss');
      prevCashRef.current = hud.cash;
      const ft = window.setTimeout(() => setCashFlash('none'), 520);
      return () => window.clearTimeout(ft);
    }
  }, [hud.cash]);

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

  // Interactive GTA Weapon Wheel (Tab key or HUD button) with slow-motion time dilation
  const [wheelOpen, setWheelOpen] = useState(false);
  useEffect(() => {
    onWeaponWheelToggle?.(wheelOpen);
    return () => {
      if (wheelOpen) onWeaponWheelToggle?.(false);
    };
  }, [wheelOpen, onWeaponWheelToggle]);

  useEffect(() => {
    if (disableShortcuts) {
      setWheelOpen(false);
      return;
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Tab' && !e.repeat) {
        e.preventDefault();
        setWheelOpen((prev) => !prev);
      } else if (e.code === 'Escape' && wheelOpen) {
        setWheelOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [wheelOpen, disableShortcuts]);

  // Brief damage border flash when player takes health/armour damage
  const [damageFlash, setDamageFlash] = useState(false);
  const prevVitalRef = useRef(hud.health + hud.armour);
  useEffect(() => {
    const total = hud.health + hud.armour;
    if (total < prevVitalRef.current) {
      prevVitalRef.current = total;
      if (!reducedFlashing) {
        setDamageFlash(true);
        const dt = window.setTimeout(() => setDamageFlash(false), 220);
        return () => window.clearTimeout(dt);
      }
    } else {
      prevVitalRef.current = total;
    }
  }, [hud.health, hud.armour, reducedFlashing]);

  // Typewriter reveal whenever objective text changes (respects textSpeed option)
  const [typedObjective, setTypedObjective] = useState('');
  useEffect(() => {
    const full = hud.objectiveText ?? '';
    setTypedObjective('');
    if (!full) return;
    const cfg = getTextSpeedConfig(textSpeed);
    if (cfg.instant) {
      setTypedObjective(full);
      return;
    }
    let i = 0;
    const id = window.setInterval(() => {
      i += cfg.charsPerTick;
      setTypedObjective(full.slice(0, i));
      if (i >= full.length) window.clearInterval(id);
    }, cfg.intervalMs);
    return () => window.clearInterval(id);
  }, [hud.objectiveText, textSpeed]);

  const weaponInfo = WEAPONS[hud.weapon];

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-4 md:p-6">
      {/* CENTER THIRD-PERSON AIMING RETICLE (on foot in 3D mode, clean & unobtrusive) */}
      {hud.rendererKind === 'webgl3d' && !hud.inVehicle && !wheelOpen && (
        <div
          aria-hidden="true"
          className="fixed inset-0 flex items-center justify-center pointer-events-none z-10"
        >
          <svg width="26" height="26" viewBox="0 0 26 26" className="opacity-75">
            <circle
              cx="13"
              cy="13"
              r="1.6"
              fill={hud.weapon === 'fists' ? '#ffffff' : '#ff2e7a'}
            />
            {hud.weapon !== 'fists' && (
              <g stroke="#ffffff" strokeWidth="1.2" strokeOpacity="0.85">
                <line x1="13" y1="3" x2="13" y2="8" />
                <line x1="13" y1="18" x2="13" y2="23" />
                <line x1="3" y1="13" x2="8" y2="13" />
                <line x1="18" y1="13" x2="23" y2="13" />
              </g>
            )}
          </svg>
        </div>
      )}

      {/* TOP ROW */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left: Modern Minimal Mission Tracker + Radio Toast */}
        <div className="flex flex-col gap-2 max-w-sm">
          {hud.activeMissionTitle ? (
            <div className="rounded-lg bg-[#070b12]/82 border border-white/10 px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs">
                <span className="font-mono-num uppercase text-amber-300 font-semibold">
                  {hud.activeMissionAct > 0 ? `Act ${hud.activeMissionAct}` : 'Side Job'}
                </span>
                <span aria-hidden="true" className="text-slate-500">·</span>
                <span className="font-display text-base uppercase tracking-wide text-white">
                  {hud.activeMissionTitle}
                </span>
              </div>
              {(hud.objectiveProgress || hud.timerSeconds !== null) && (
                <div className="flex items-center gap-3 mt-1 text-xs font-mono-num">
                  {hud.objectiveProgress && (
                    <span className="text-slate-200">{hud.objectiveProgress}</span>
                  )}
                  {hud.timerSeconds !== null && (
                    <span
                      className={
                        hud.timerSeconds <= 15
                          ? 'text-rose-400 font-bold'
                          : 'text-amber-300 font-semibold'
                      }
                    >
                      {Math.floor(hud.timerSeconds / 60)}:
                      {String(hud.timerSeconds % 60).padStart(2, '0')}
                    </span>
                  )}
                </div>
              )}
              {hud.goldHint && (
                <div className="mt-1 text-[11px] text-slate-400">
                  <span className="text-amber-300 font-medium">Gold:</span> {hud.goldHint}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-lg bg-[#070b12]/72 border border-white/8 px-3 py-1.5 text-[11px] sm:text-xs font-mono-num text-slate-300 max-w-[260px] sm:max-w-none truncate">
              {realChennaiActive
                ? `Free Roam · ${hud.districtLabel || 'Greater Chennai'}`
                : `Free Roam · ${hud.completionPct ?? 0}% · ${hud.reelsCount}/${hud.totalReels} Reels · ${hud.jumpsCount}/${hud.totalJumps} Jumps`}
            </div>
          )}

          {/* Quiet Autosave / Gamepad status row */}
          {((hud.autosavePulse ?? 0) > 0 || hud.gamepadConnected) && (
            <div className="flex items-center gap-3 text-[11px] font-mono-num text-slate-300 px-1">
              {(hud.autosavePulse ?? 0) > 0 && (
                <span className="flex items-center gap-1.5 text-cyan-300">
                  <Save className="w-3.5 h-3.5" />
                  <span>Autosaved</span>
                </span>
              )}
              {hud.gamepadConnected && (
                <span className="flex items-center gap-1.5 text-amber-300">
                  <Gamepad2 className="w-3.5 h-3.5" />
                  <span>Gamepad</span>
                </span>
              )}
            </div>
          )}

          {/* Radio Station Toast */}
          {hud.radioPopupTimer > 0 && (
            <div className="flex items-center gap-3 rounded-lg bg-[#080d16]/90 border border-white/12 px-3.5 py-2.5 transition-opacity">
              <svg width="32" height="32" viewBox="0 0 36 36" className="shrink-0" aria-hidden="true">
                <rect width="36" height="36" rx="8" fill="#111a28" />
                <circle cx="18" cy="18" r="11" fill="#060a10" stroke={hud.radioStation.accent} strokeWidth="2" />
                <circle cx="18" cy="18" r="3.5" fill={hud.radioStation.accent} />
              </svg>
              <div className="min-w-0">
                <div
                  className="font-display text-base uppercase tracking-wide truncate leading-tight"
                  style={{ color: hud.radioStation.accent }}
                >
                  {hud.radioStation.name}
                </div>
                <div className="text-[11px] text-slate-400 truncate">
                  {hud.radioStation.freq} · {hud.radioStation.host}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Top-Center: Boss Bar, Stealth Meter, VIP Health & Toast */}
        <div className="flex flex-col items-center gap-2">
          {hud.bossHpPct !== null && hud.bossName && (
            <div className="rounded-lg bg-[#070b12]/88 border border-amber-400/35 px-4 py-2.5 min-w-[260px] md:min-w-[340px]">
              <div className="flex items-center justify-between gap-3 font-display text-base uppercase tracking-wide text-amber-300 mb-1.5">
                <span>
                  {hud.bossName}
                  {hud.bossPhase ? ` · Phase ${hud.bossPhase}` : ''}
                </span>
                <span className="font-mono-num text-xs text-white">{hud.bossHpPct}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full bg-gradient-to-r from-[#ff2e7a] to-[#f43f5e] transition-all duration-150"
                  style={{ width: `${hud.bossHpPct}%` }}
                />
              </div>
            </div>
          )}

          {hud.stealthAlertPct !== null && hud.stealthAlertPct !== undefined && (
            <div className="rounded-lg bg-[#070b12]/88 border border-white/12 px-4 py-2 min-w-[220px]">
              <div className="flex items-center justify-between text-xs font-medium mb-1.5">
                <span
                  style={{
                    color:
                      hud.stealthAlertPct >= 65
                        ? palette.stealthAlert
                        : hud.stealthAlertPct >= 25
                          ? palette.stealthWarn
                          : palette.stealthSafe,
                  }}
                >
                  {hud.stealthAlertPct >= 65
                    ? 'Guard Alert'
                    : hud.stealthAlertPct >= 25
                      ? 'Suspicious'
                      : 'Hidden'}
                </span>
                <span className="font-mono-num text-white">{hud.stealthAlertPct}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full transition-all duration-100"
                  style={{
                    width: `${hud.stealthAlertPct}%`,
                    backgroundColor:
                      hud.stealthAlertPct >= 65
                        ? palette.stealthAlert
                        : hud.stealthAlertPct >= 25
                          ? palette.stealthWarn
                          : palette.stealthSafe,
                  }}
                />
              </div>
            </div>
          )}

          {hud.vipHpPct !== null && hud.vipHpPct !== undefined && hud.vipName && (
            <div className="rounded-lg bg-[#070b12]/88 border border-white/12 px-4 py-2 min-w-[240px]">
              <div
                className="flex items-center justify-between text-xs font-semibold mb-1.5"
                style={{ color: palette.ally }}
              >
                <span>Escort · {hud.vipName}</span>
                <span className="font-mono-num">{hud.vipHpPct}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/12 overflow-hidden">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${hud.vipHpPct}%`,
                    backgroundColor: hud.vipHpPct < 35 ? palette.healthLow : palette.ally,
                  }}
                />
              </div>
            </div>
          )}

          {hud.toastText && (
            <div className="fixed top-16 left-1/2 -translate-x-1/2 z-20 rounded-lg bg-[#070b12]/90 border border-amber-400/35 px-3.5 py-1.5 text-[11px] sm:text-xs font-medium text-amber-200 tracking-wide whitespace-nowrap max-w-[90vw] truncate pointer-events-none">
              {hud.toastText}
            </div>
          )}
        </div>

        {/* Top-Right: Modern Clean Cash, Wanted Stars, Action Bar & Compact Vitals */}
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2.5">
            {/* Crisp unboxed GTA-style cash readout with drop shadow */}
            <div
              className={`font-display text-2xl md:text-3xl font-extrabold tracking-wide tabular-nums drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] transition-colors ${
                cashFlash === 'loss'
                  ? 'text-rose-400'
                  : cashFlash === 'gain'
                    ? 'text-emerald-400'
                    : 'text-emerald-300'
              }`}
            >
              ₹{displayCash.toLocaleString('en-IN')}
            </div>

            {/* Clean grouped modern utility bar */}
            <div className="flex items-center gap-0.5 rounded-lg bg-[#070b12]/82 border border-white/10 p-1 pointer-events-auto">
              <button
                type="button"
                onClick={() => setWheelOpen((v) => !v)}
                title="Weapon Wheel (Tab)"
                className="p-2 rounded-md hover:bg-white/10 text-rose-400 transition-colors cursor-pointer"
              >
                <Crosshair className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onCycleCamera}
                title={`Camera Angle (V) · ${VICE_CAMERA_PRESET_LABELS[hud.cameraPreset ?? 'chase_close']}`}
                className="p-2 rounded-md hover:bg-white/10 text-amber-300 transition-colors cursor-pointer"
              >
                <Video className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onCycleRadio}
                title="Radio Station (R)"
                className="p-2 rounded-md hover:bg-white/10 text-cyan-300 transition-colors cursor-pointer"
              >
                <Radio className="w-4 h-4" />
              </button>
              {onToggleRealChennai && (
                <button
                  type="button"
                  onClick={onToggleRealChennai}
                  title={chennaiOverview ? 'Street Cam (Chennai)' : 'City Overview (444 km²)'}
                  className={`p-2 rounded-md transition-colors cursor-pointer ${
                    chennaiOverview
                      ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-400/50'
                      : 'hover:bg-white/10 text-cyan-300'
                  }`}
                >
                  <Globe className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onToggleMap}
                title="City Map (M)"
                className="p-2 rounded-md hover:bg-white/10 text-slate-200 transition-colors cursor-pointer"
              >
                <Map className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                title="Mute / Unmute"
                className="p-2 rounded-md hover:bg-white/10 text-slate-200 transition-colors cursor-pointer"
              >
                {muted ? <VolumeX className="w-4 h-4 text-rose-400" /> : <Volume2 className="w-4 h-4 text-cyan-300" />}
              </button>
              <button
                type="button"
                onClick={onTogglePause}
                title="Pause / Missions (Esc)"
                className="p-2 rounded-md hover:bg-white/10 text-slate-200 transition-colors cursor-pointer"
              >
                <Pause className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Wanted Stars (GTA V / Vice City Pursuit vs Searching/Evading feedback) */}
          {hud.wantedLevel > 0 && (
            <div className="flex flex-col items-end gap-1">
              <div
                className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-[#070b12]/86 border ${
                  hud.wantedPhase === 'searching' || hud.wantedPhase === 'evading'
                    ? 'border-cyan-400/45'
                    : hud.wantedPhase === 'dispatching'
                      ? 'border-amber-400/55'
                      : 'border-rose-500/45'
                }`}
              >
                {[1, 2, 3, 4, 5].map((star) => {
                  const active = star <= hud.wantedLevel;
                  const isEvading =
                    hud.wantedPhase === 'searching' || hud.wantedPhase === 'evading';
                  const isDispatching = hud.wantedPhase === 'dispatching';
                  return (
                    <span
                      key={star}
                      className={`text-lg leading-none ${
                        active && !reducedFlashing
                          ? isEvading
                            ? 'animate-pulse text-slate-200'
                            : isDispatching
                              ? 'text-amber-300'
                              : 'animate-siren'
                          : ''
                      }`}
                      style={
                        !active
                          ? { color: 'rgba(255,255,255,0.16)' }
                          : reducedFlashing
                            ? {
                                color: isEvading
                                  ? '#cbd5e1'
                                  : isDispatching
                                    ? '#fcd34d'
                                    : palette.wantedSteady,
                              }
                            : undefined
                      }
                    >
                      ★
                    </span>
                  );
                })}
                <span className="ml-1 text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                  {hud.wantedPhase === 'evading'
                    ? 'Evading'
                    : hud.wantedPhase === 'dispatching'
                      ? 'Dispatching'
                      : hud.wantedPhase === 'searching'
                        ? 'Searching'
                        : hud.wantedLevel === 1
                          ? 'Arrest'
                          : hud.wantedLevel === 2
                            ? 'Pursuit'
                            : hud.wantedLevel === 3
                              ? 'Roadblocks'
                              : hud.wantedLevel === 4
                                ? 'Armoured'
                                : 'Lockdown'}
                </span>
              </div>

              {(hud.wantedPhase === 'searching' ||
                hud.wantedPhase === 'evading' ||
                hud.wantedPhase === 'dispatching') && (
                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#070b12]/80 border border-white/10">
                  {hud.playerHidden ? (
                    <span className="text-[10px] font-semibold text-emerald-300">
                      Hidden ·
                    </span>
                  ) : hud.vehicleHiddenFromPolice ? (
                    <span className="text-[10px] font-medium text-cyan-300">Hidden Car ·</span>
                  ) : null}
                  <div className="w-20 h-1 rounded-full bg-white/15 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-100 ${
                        hud.playerHidden
                          ? 'bg-emerald-400'
                          : hud.wantedPhase === 'dispatching'
                            ? 'bg-amber-300'
                            : 'bg-cyan-300'
                      }`}
                      style={{ width: `${Math.round(hud.wantedCooldownPct * 100)}%` }}
                    />
                  </div>
                </div>
              )}

              {hud.playerHidden && hud.activeHideoutName ? (
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-emerald-950/90 border border-emerald-400/60 text-[10px] font-semibold text-emerald-200 tracking-wide">
                  <span>HIDDEN · {hud.activeHideoutName}</span>
                </div>
              ) : hud.hideoutCompromised ? (
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-amber-950/90 border border-amber-400/60 text-[10px] font-semibold text-amber-200 tracking-wide">
                  <span>SPOTTED · Break Sight First</span>
                </div>
              ) : hud.hideoutVehicleTooLarge ? (
                <div className="flex items-center gap-1.5 px-2.5 py-0.5 rounded bg-cyan-950/90 border border-cyan-400/60 text-[10px] font-medium text-cyan-200 tracking-wide">
                  <span>Exit Vehicle to Hide Here</span>
                </div>
              ) : hud.nearestHideout ? (
                <div className="flex items-center gap-1.5 px-2 py-0.5 rounded bg-[#070b12]/78 border border-emerald-400/25 text-[10px] font-mono-num text-emerald-300/90">
                  <span>Hide: {hud.nearestHideout.name} · {hud.nearestHideout.distMeters}m</span>
                </div>
              ) : null}

              {(hud.arrestProgress ?? 0) > 0.05 && (
                <div className="flex items-center gap-2 px-2.5 py-1 rounded bg-rose-950/90 border border-rose-400/70">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-rose-200">
                    Arresting · Move!
                  </span>
                  <div className="w-16 h-1.5 rounded-full bg-black/50 overflow-hidden">
                    <div
                      className="h-full bg-rose-400 transition-all duration-75"
                      style={{ width: `${Math.round((hud.arrestProgress ?? 0) * 100)}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Compact Mobile Vehicle / Train Speed Chip (visible on < md phones) */}
          {(hud.trainStatus || hud.inVehicle) && (
            <div className="md:hidden flex items-center gap-2 rounded-md bg-[#070b12]/88 border border-cyan-400/35 px-2.5 py-1 text-right">
              {hud.trainStatus ? (
                <>
                  <span className="text-[10px] font-mono-num uppercase text-sky-300">
                    {hud.trainStatus.nextStationCode}
                  </span>
                  <span className="font-mono-num text-sm font-bold text-white tabular-nums">
                    {hud.trainStatus.speedKmh} km/h
                  </span>
                </>
              ) : (
                <>
                  <span className="text-[10px] font-mono-num uppercase text-amber-300 max-w-[96px] truncate">
                    {hud.vehicleName}
                  </span>
                  <span className="font-mono-num text-sm font-bold text-white tabular-nums">
                    {hud.vehicleSpeedKmh} km/h
                  </span>
                </>
              )}
            </div>
          )}

          {/* Compact Modern Vitals & Active Weapon (on foot) */}
          {!hud.inVehicle && (
            <div className="flex flex-col items-end gap-1.5">
              <div className="hidden sm:flex flex-wrap justify-end items-center gap-1 max-w-xs pointer-events-auto rounded-lg bg-[#070b12]/78 border border-white/10 p-1">
                {hud.unlockedWeapons.map((wid, idx) => {
                  const active = hud.weapon === wid;
                  return (
                    <button
                      key={wid}
                      type="button"
                      onClick={() => onSelectWeapon(wid)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                        active
                          ? 'bg-white text-[#060a10] font-semibold'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      {idx + 1} · {WEAPON_SHORT_LABELS[wid] ?? WEAPONS[wid].name}
                    </button>
                  );
                })}
              </div>

              <div className="hidden sm:flex items-center gap-2 text-[11px] font-mono-num text-slate-400 pr-0.5">
                <span>Roll [{dodgeKeyLabel}]</span>
                <div className="w-16 h-1.5 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full transition-all duration-75"
                    style={{
                      width: `${Math.round((1 - (hud.dodgeCooldownPct ?? 0)) * 100)}%`,
                      backgroundColor: (hud.dodgeCooldownPct ?? 0) <= 0.02 ? palette.armour : palette.gold,
                    }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BOTTOM ROW: Rotating GTA Radar (left) + Objective & Subtitles (center) + Modern Speedo / Status (right) */}
      <div className="flex items-end justify-between gap-4">
        <Radar
          hud={hud}
          palette={palette}
          realChennaiActive={realChennaiActive}
          chennaiOverview={chennaiOverview}
          gamePeriod={gamePeriod}
          focusMacroX={focusMacroX}
          focusMacroZ={focusMacroZ}
        />

        {/* Bottom-Centre Live Subtitles + Mission Prompt + Objective */}
        <div className="flex-1 flex flex-col items-center gap-2 max-w-2xl mx-auto mb-1">
          {subtitlesEnabled && hud.subtitleText && (
            <div className="w-full rounded-lg bg-[#05080f]/88 border border-white/10 px-4 py-2 text-center">
              {hud.subtitleSpeaker && (
                <span className="font-display text-sm uppercase tracking-wider text-amber-300 mr-2">
                  {hud.subtitleSpeaker}:
                </span>
              )}
              <span
                className={`text-slate-100 ${
                  subtitleSize === 'large' ? 'text-base md:text-lg' : 'text-xs md:text-sm'
                }`}
              >
                {hud.subtitleText}
              </span>
            </div>
          )}

          {hud.nearbyPrompt && (
            <div className="fixed bottom-12 left-1/2 -translate-x-1/2 z-20 rounded-md bg-[#070b12]/92 border border-amber-400/45 px-4 py-1.5 text-xs font-medium text-amber-200 tracking-wide whitespace-normal sm:whitespace-nowrap max-w-[90vw] sm:max-w-[560px] text-center shadow-[0_6px_20px_rgba(0,0,0,0.6)]">
              {hud.nearbyPrompt}
            </div>
          )}

          {typedObjective && (
            <div className="w-full rounded-lg bg-[#060a12]/88 border-t border-white/15 px-5 py-2.5 text-center">
              <p className="text-sm md:text-[15px] font-medium text-white tracking-wide">
                {typedObjective}
              </p>
            </div>
          )}
        </div>

        {/* Bottom-Right: Chennai Railways Console / Car Cockpit Cluster / Status Readout */}
        <div className="hidden md:flex flex-col items-end justify-end min-w-[256px] text-right">
          {hud.trainStatus ? (
            <div
              className={`rounded-lg bg-[#070d16]/90 border px-4 py-3 min-w-[268px] space-y-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.6)] ${
                hud.trainStatus.overspeed || hud.trainStatus.derailed
                  ? 'border-rose-500/80'
                  : 'border-sky-400/45'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <span className="text-[10px] font-mono-num uppercase tracking-wider text-sky-300 font-semibold">
                  {hud.trainStatus.mode === 'driver' ? 'LOCOMOTIVE CAB' : 'PASSENGER COACH'}
                </span>
                <span className="text-[11px] font-mono-num text-amber-300 font-bold">
                  {hud.trainStatus.nextStationCode}
                </span>
              </div>
              <div className="font-display text-sm uppercase tracking-wide text-white truncate">
                {hud.trainStatus.lineName}
              </div>
              <div className="flex items-baseline justify-between gap-3 pt-0.5 border-t border-white/10">
                <div className="text-left">
                  <div className="text-[10px] uppercase tracking-wider text-slate-400">
                    {hud.trainStatus.stationName ? 'At Platform' : 'Next Station'}
                  </div>
                  <div className="text-xs font-medium text-emerald-300 truncate max-w-[165px]">
                    {hud.trainStatus.stationName ?? hud.trainStatus.nextStationName}
                  </div>
                </div>
                <div className="font-mono-num text-2xl font-bold tabular-nums text-white">
                  {hud.trainStatus.speedKmh}
                  <span className="text-[10px] font-normal text-slate-400 ml-1">km/h</span>
                </div>
              </div>
              {hud.trainStatus.overspeed && (
                <div className="text-[10px] font-mono-num font-bold uppercase tracking-wider text-rose-300 bg-rose-950/80 border border-rose-500/50 px-2 py-0.5 text-center">
                  OVERSPEED — CURVE AHEAD!
                </div>
              )}
              {hud.trainStatus.derailed && (
                <div className="text-[10px] font-mono-num font-bold uppercase tracking-wider text-rose-200 bg-rose-950 border border-rose-400 px-2 py-0.5 text-center">
                  DERAILED
                </div>
              )}
              <div className="text-[10px] text-slate-400 pt-0.5">
                {hud.trainStatus.mode === 'driver'
                  ? 'W/S Throttle · SPACE E-Brake · H Horn · F Exit'
                  : 'SPACE Skip Next Station · E / F Exit'}
              </div>
            </div>
          ) : hud.inVehicle ? (
            <VehicleClusterHud
              hud={hud}
              reducedMotion={settings?.screenShake === false}
              reducedFlashing={reducedFlashing}
            />
          ) : (
            <div className="space-y-0.5 text-xs font-mono-num text-slate-300 drop-shadow-[0_1px_6px_rgba(0,0,0,0.85)]">
              <div className="font-display text-base uppercase tracking-wide" style={{ color: weaponInfo.color }}>
                {weaponInfo.name}
              </div>
              <div className="text-[11px] text-slate-300">
                {hud.radioStation.freq} · {hud.radioStation.name}
              </div>
              {hud.clockLabel && hud.weatherLabel && (
                <div className="text-[11px] text-slate-400">
                  {hud.clockLabel} · {hud.weatherLabel} · {t(locale, 'hud.hp')} {hud.health}
                </div>
              )}
              {hud.rendererKind === 'webgl3d' && (
                <div className="text-[10px] text-cyan-300/80">
                  {realChennaiActive
                    ? chennaiOverview
                      ? 'WASD Pan · Scroll Zoom · O Street Cam'
                      : 'WASD Move/Drive · F Car · Shift Boost · Space Drift · H Horn · O Overview'
                    : `Mouse / Q·E Look · V ${VICE_CAMERA_PRESET_LABELS[hud.cameraPreset ?? 'chase_close']} · Tab Wheel`}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Low-health & impact crimson edge vignette (no backdrop-filter, respects reducedFlashing) */}
      {(hud.health <= 30 || damageFlash) && hud.health > 0 && (
        <div
          aria-hidden="true"
          className="fixed inset-0 pointer-events-none z-0 transition-opacity duration-200"
          style={{
            boxShadow: damageFlash
              ? 'inset 0 0 95px rgba(255, 42, 75, 0.45)'
              : `inset 0 0 110px rgba(200, 18, 42, ${Math.min(0.42, ((32 - hud.health) / 32) * 0.42).toFixed(2)})`,
          }}
        />
      )}

      {/* Bilingual Chennai District Reveal Banner */}
      <DistrictBanner district={hud.district} districtLabel={hud.districtLabel} />

      {/* Interactive Radial Weapon Wheel */}
      <WeaponWheel
        open={wheelOpen}
        activeWeapon={hud.weapon}
        unlockedWeapons={hud.unlockedWeapons}
        onSelectWeapon={onSelectWeapon}
        onClose={() => setWheelOpen(false)}
      />
    </div>
  );
};
