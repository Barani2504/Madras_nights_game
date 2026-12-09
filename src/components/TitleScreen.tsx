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
