import React, { useEffect, useState } from 'react';
import { HardDrive, Play, Trash2, Volume2, VolumeX, X } from 'lucide-react';
import { t } from '../game/i18n';
import { LocaleId, SaveSlotId, SaveSlotMetadata } from '../game/types';

interface TitleScreenProps {
  hasSave: boolean;
  muted: boolean;
  locale?: LocaleId;
  activeSlotId: SaveSlotId;
  saveSlots: SaveSlotMetadata[];
  onContinue: () => void;
  onNewGame: (slotId?: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onFreeRoam: () => void;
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
  onContinue,
  onNewGame,
  onLoadSlot,
  onDeleteSlot,
  onFreeRoam,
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
    <div className="fixed inset-0 z-20 flex flex-col justify-between p-8 md:p-14 bg-gradient-to-r from-[#040a11]/90 via-[#040a11]/55 to-transparent">
      {/* Top quiet utility row */}
      <div className="flex items-center justify-between">
        <div className="text-xs tracking-[0.22em] text-[#8aa4b5] font-mono-num">
          {t(locale, 'title.eyebrow')}
        </div>
        <button
          type="button"
          onClick={onToggleMute}
          className="flex items-center gap-2 px-3 py-2 text-xs font-medium text-[#cfe4ee] hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          aria-label={muted ? 'Unmute audio' : 'Mute audio'}
        >
          {muted ? (
            <VolumeX className="w-4 h-4 text-[#ff2e88]" />
          ) : (
            <Volume2 className="w-4 h-4 text-[#00e5ff]" />
          )}
          <span>{muted ? t(locale, 'title.soundOff') : t(locale, 'title.soundOn')}</span>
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
          <line x1="4" y1="154" x2="355" y2="154" stroke="#00e5ff" strokeWidth="2.5" strokeOpacity="0.85" />
          <line x1="368" y1="154" x2="430" y2="154" stroke="#ff9e3d" strokeWidth="2.5" />
        </svg>

        <p className="text-[15px] leading-relaxed text-[#b9d0dc] max-w-md mb-6">
          {t(locale, 'title.blurb')}
        </p>

        {activeMeta && (
          <div className="mb-5 text-xs font-mono-num text-[#8aa4b5]">
            ACTIVE: <span className="text-[#00e5ff]">{activeMeta.label.toUpperCase()}</span> ·{' '}
            {activeMeta.completedMissions}/25 Story · ₹{activeMeta.cash.toLocaleString('en-IN')} ·{' '}
            {activeMeta.completionPct}% Complete
          </div>
        )}

        {/* Primary CTA + clean secondary links */}
        <div className="flex flex-wrap items-center gap-3.5">
          <button
            type="button"
            onClick={hasSave ? onContinue : () => onNewGame()}
            className="px-7 py-3.5 bg-[#ff2e88] hover:bg-[#ff4796] active:scale-[0.98] text-white font-pixel text-sm tracking-wider transition-all cursor-pointer shadow-[0_0_24px_rgba(255,46,136,0.45)] whitespace-nowrap shrink-0"
          >
            {hasSave ? t(locale, 'title.continueStory') : t(locale, 'title.startGame')}
          </button>

          <button
            type="button"
            onClick={() => setShowSlots(true)}
            className="flex items-center gap-2 px-5 py-3.5 bg-[#0c1824] hover:bg-[#14273a] border border-[#00e5ff]/35 text-[#eef6f8] font-pixel text-xs tracking-wider transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <HardDrive className="w-3.5 h-3.5 text-[#00e5ff]" />
            <span>SAVE SLOTS</span>
          </button>

          <button
            type="button"
            onClick={onFreeRoam}
            className="px-4 py-3 text-sm font-semibold text-[#00e5ff] hover:text-white underline-offset-4 hover:underline transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {t(locale, 'title.freeRoam')}
          </button>
        </div>
      </div>

      {/* Single flat control-hint line */}
      <div className="flex flex-wrap items-center justify-between gap-4 text-xs text-[#9cb5c4] font-mono-num">
        <div>{t(locale, 'title.controls')}</div>
        <div className="text-[#ffd166]">{t(locale, 'title.pressEnter')}</div>
      </div>

      {/* Save Slot Picker Modal */}
      {showSlots && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#030810]/85"
          onClick={() => setShowSlots(false)}
        >
          <div
            className="w-full max-w-xl bg-[#0a1520] border border-[#00e5ff]/35 p-6 space-y-4 shadow-[0_0_48px_rgba(0,0,0,0.85)]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-[#00e5ff]/20 pb-3">
              <div>
                <div className="font-pixel text-sm text-[#eef6f8]">SELECT SAVE SLOT</div>
                <div className="text-xs font-mono-num text-[#8aa4b5]">
                  3 Manual Slots + Automatic Autosave (Schema v3)
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSlots(false)}
                aria-label="Close save slots"
                className="p-1.5 text-[#8aa4b5] hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {saveSlots.map((slot) => (
                <div
                  key={slot.slotId}
                  className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 border ${
                    slot.slotId === activeSlotId
                      ? 'bg-[#102336] border-[#00e5ff]/60'
                      : 'bg-[#08131f] border-[#00e5ff]/18'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs font-pixel text-[#eef6f8]">
                      <span>{slot.label.toUpperCase()}</span>
                      {slot.isAutosave && (
                        <span className="text-[10px] font-mono-num text-[#ffd166]">AUTO</span>
                      )}
                      {!slot.isEmpty && (
                        <span className="text-[10px] font-mono-num text-[#8aa4b5]">
                          v{slot.version}
                        </span>
                      )}
                    </div>
                    {slot.isEmpty ? (
                      <div className="text-xs font-mono-num text-[#6d8a9c] mt-0.5">
                        Empty slot — start a fresh campaign here
                      </div>
                    ) : (
                      <div className="text-xs font-mono-num text-[#9cb5c4] mt-0.5">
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
                        className="flex items-center gap-1.5 px-3 py-1.5 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-[11px] cursor-pointer"
                      >
                        <Play className="w-3 h-3" />
                        <span>LOAD</span>
                      </button>
                    )}
                    {!slot.isAutosave && (
                      <button
                        type="button"
                        onClick={() => {
                          setShowSlots(false);
                          onNewGame(slot.slotId);
                        }}
                        className="px-3 py-1.5 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-[11px] cursor-pointer"
                      >
                        {slot.isEmpty ? 'START' : 'NEW'}
                      </button>
                    )}
                    {!slot.isEmpty && (
                      <button
                        type="button"
                        onClick={() => onDeleteSlot(slot.slotId)}
                        title="Delete slot"
                        className="p-1.5 border border-[#ff3b5c]/35 text-[#ff3b5c] hover:bg-[#ff3b5c]/15 cursor-pointer"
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
