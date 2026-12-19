import React, { useEffect, useState } from 'react';
import { Compass, Globe, HardDrive, Play, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { PWAInstallButton } from './PWAInstallModal';
import { t } from '../game/i18n';
import {
  LocaleId,
  SaveSlotId,
  SaveSlotMetadata,
  ViceCameraPreset,
} from '../game/types';

interface TitleScreenProps {
  hasSave: boolean;
  muted: boolean;
  locale?: LocaleId;
  activeSlotId: SaveSlotId;
  saveSlots: SaveSlotMetadata[];
  rendererKind: 'webgl3d';
  cameraPreset: ViceCameraPreset;
  isSoftwareGl: boolean;
  onContinue: () => void;
  onNewGame: (slotId?: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onFreeRoam: () => void;
  onOpenRealChennai?: () => void;
  onToggleMute: () => void;
}

function formatSavedTime(iso: string | null): string {
  if (!iso) return 'Empty Slot';
  try {
    return new Date(iso).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return 'Saved';
  }
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasSave,
  muted,
  locale = 'en',
  activeSlotId,
  saveSlots,
  rendererKind,
  cameraPreset,
  isSoftwareGl,
  onContinue,
  onNewGame,
  onLoadSlot,
  onDeleteSlot,
  onFreeRoam,
  onOpenRealChennai,
  onToggleMute,
}) => {
  const [showSlots, setShowSlots] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (showSlots) {
        if (e.key === 'Escape') {
          e.preventDefault();
          setShowSlots(false);
        }
        return;
      }
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        if (hasSave) onContinue();
        else onNewGame();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasSave, showSlots, onContinue, onNewGame]);

  const activeMeta = saveSlots.find((s) => s.slotId === activeSlotId && !s.isEmpty);

  return (
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-8 md:p-14 bg-gradient-to-r from-[#05080f]/92 via-[#05080f]/48 to-transparent overflow-y-auto">
      {/* Top quiet utility row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3 text-xs tracking-[0.24em] text-slate-300/80 uppercase font-medium">
          <span>{t(locale, 'title.eyebrow')}</span>
          <span aria-hidden="true" className="text-slate-500">·</span>
          <span className="text-amber-300/90">Madras 1987</span>
        </div>
        <button
          type="button"
          onClick={onToggleMute}
          className="flex items-center gap-2 px-3.5 py-2 rounded-md bg-[#0b111b]/80 hover:bg-[#141f30] border border-white/10 text-xs font-medium text-slate-200 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? (
            <VolumeX className="w-4 h-4 text-rose-400" />
          ) : (
            <Volume2 className="w-4 h-4 text-cyan-300" />
          )}
          <span>{muted ? t(locale, 'title.soundOff') : t(locale, 'title.soundOn')}</span>
        </button>
      </div>

      {/* Modern AAA Editorial Title Lockup over left negative space (75% live 3D city visible) */}
      <div className="max-w-lg my-auto">
        <div className="w-16 h-1 bg-gradient-to-r from-[#ff2e7a] via-[#f59e0b] to-[#22d3ee] mb-6" />

        <h1 className="font-display uppercase leading-[0.88] tracking-[0.02em] select-none mb-5">
          <span className="block text-6xl sm:text-7xl md:text-[88px] font-extrabold text-white drop-shadow-[0_6px_28px_rgba(0,0,0,0.65)]">
            MARINA
          </span>
          <span className="block text-5xl sm:text-6xl md:text-[74px] font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-[#ff2e7a] via-[#fb7185] to-[#fbbf24]">
            NIGHTS
          </span>
        </h1>

        <p className="text-[15px] leading-relaxed text-slate-300 max-w-md mb-6 font-normal">
          {t(locale, 'title.blurb')}
        </p>

        {activeMeta && (
          <div className="mb-6 flex flex-wrap items-center gap-2 text-xs font-mono-num text-slate-400">
            <span className="text-white font-medium">{activeMeta.label}</span>
            <span aria-hidden="true">·</span>
            <span>{activeMeta.completedMissions}/25 Missions</span>
            <span aria-hidden="true">·</span>
            <span className="text-emerald-400">₹{activeMeta.cash.toLocaleString('en-IN')}</span>
            <span aria-hidden="true">·</span>
            <span>{activeMeta.completionPct}%</span>
          </div>
        )}

        {/* Primary CTA + sleek secondary actions */}
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={hasSave ? onContinue : () => onNewGame()}
            className="flex items-center gap-2.5 px-7 py-3.5 rounded-md bg-white hover:bg-slate-100 active:scale-[0.98] text-[#060a10] font-display text-lg uppercase tracking-[0.08em] transition-all cursor-pointer shadow-[0_8px_32px_rgba(0,0,0,0.45)] whitespace-nowrap shrink-0"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>{hasSave ? t(locale, 'title.continueStory') : t(locale, 'title.startGame')}</span>
          </button>

          <button
            type="button"
            onClick={onFreeRoam}
            className="flex items-center gap-2 px-5 py-3.5 rounded-md bg-[#0c131f]/88 hover:bg-[#162235] border border-white/15 text-white font-display text-base uppercase tracking-[0.08em] transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Compass className="w-4 h-4 text-cyan-300" />
            <span>{t(locale, 'title.freeRoam')}</span>
          </button>

          {onOpenRealChennai && (
            <button
              type="button"
              onClick={onOpenRealChennai}
              className="flex items-center gap-2 px-5 py-3.5 rounded-md bg-cyan-500/20 hover:bg-cyan-500/32 border border-cyan-400/50 text-cyan-200 font-display text-base uppercase tracking-[0.08em] transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Globe className="w-4 h-4 text-cyan-300" />
              <span>Real Chennai</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setShowSlots(true)}
            className="flex items-center gap-2 px-4 py-3.5 rounded-md bg-transparent hover:bg-white/8 text-slate-300 hover:text-white text-sm font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <HardDrive className="w-4 h-4 text-slate-400" />
            <span>Save Slots</span>
          </button>

          <PWAInstallButton />
        </div>
      </div>

      {/* Bottom control hints + live renderer diagnostic line */}
      <div className="space-y-1.5 pt-4 border-t border-white/10">
        <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-4 text-[11px] sm:text-xs text-slate-400">
          <div className="font-mono-num">
            WASD / Touch Stick Move · Drag Screen Look · F / USE Enter Car · V Camera · Tab Wheel
          </div>
          <div className="font-medium text-amber-300/95 tracking-wide">
            {t(locale, 'title.pressEnter')}
          </div>
        </div>
        <div className="text-[11px] font-mono-num text-slate-400">
          Renderer:{' '}
          <span className="text-cyan-300 font-semibold">{rendererKind}</span> · Camera Preset:{' '}
          <span className="text-slate-200">{cameraPreset}</span> · Software GL:{' '}
          <span className={isSoftwareGl ? 'text-amber-300 font-semibold' : 'text-emerald-300'}>
            {isSoftwareGl ? 'ON' : 'OFF'}
          </span>
          {' · '}
          <span className="text-slate-500">Map data © OpenStreetMap contributors</span>
        </div>
      </div>

      {/* Modern Save Slot Picker Modal */}
      {showSlots && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#03060c]/88"
          onClick={() => setShowSlots(false)}
        >
          <div
            className="w-full max-w-xl rounded-xl bg-[#0b111b] border border-white/12 p-6 space-y-5 shadow-[0_24px_64px_rgba(0,0,0,0.85)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-4">
              <div>
                <h2 className="font-display text-2xl uppercase tracking-wide text-white">
                  Save Slots
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  3 Manual Slots + Automatic Autosave
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSlots(false)}
                aria-label="Close save slots"
                className="p-2 rounded-md text-slate-400 hover:text-white hover:bg-white/8 cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {saveSlots.map((slot) => (
                <div
                  key={slot.slotId}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 rounded-lg border transition-colors ${
                    slot.slotId === activeSlotId
                      ? 'bg-[#121e30] border-cyan-400/50'
                      : 'bg-[#080d16] border-white/8 hover:border-white/15'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-sm font-semibold text-white">
                      <span>{slot.label}</span>
                      {slot.isAutosave && (
                        <span className="text-[11px] font-mono-num text-amber-300">Auto</span>
                      )}
                    </div>
                    {slot.isEmpty ? (
                      <div className="text-xs text-slate-500 mt-0.5">
                        Empty slot — start a fresh campaign
                      </div>
                    ) : (
                      <div className="text-xs font-mono-num text-slate-400 mt-0.5">
                        {slot.completedMissions}/25 Story · ₹{slot.cash.toLocaleString('en-IN')} ·{' '}
                        {slot.completionPct}% · {formatSavedTime(slot.savedAt)}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!slot.isEmpty && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowSlots(false);
                          onLoadSlot(slot.slotId);
                        }}
                        className="flex items-center gap-1.5 px-3.5 py-2 rounded-md bg-white hover:bg-slate-100 text-[#060a10] text-xs font-semibold cursor-pointer transition-colors"
                      >
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Load</span>
                      </button>
                    )}
                    {!slot.isAutosave && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowSlots(false);
                          onNewGame(slot.slotId);
                        }}
                        className="px-3.5 py-2 rounded-md bg-[#ff2e7a] hover:bg-[#ff478b] text-white text-xs font-semibold cursor-pointer transition-colors"
                      >
                        {slot.isEmpty ? 'Start' : 'New'}
                      </button>
                    )}
                    {!slot.isEmpty && (
                      <button
                        type="button"
                        onClick={() => onDeleteSlot(slot.slotId)}
                        title="Delete slot"
                        className="p-2 rounded-md border border-rose-500/30 text-rose-400 hover:bg-rose-500/15 cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
