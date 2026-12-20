import React, { useEffect, useState } from 'react';
import { getTextSpeedConfig, t } from '../game/i18n';
import { DialogueLine, LocaleId, TextSpeed } from '../game/types';
import { CharacterPortrait } from './CharacterPortrait';

interface CutsceneOverlayProps {
  missionTitle: string;
  missionSubtitle: string;
  lines: DialogueLine[];
  locale?: LocaleId;
  textSpeed?: TextSpeed;
  subtitlesEnabled?: boolean;
  subtitleSize?: 'normal' | 'large';
  reducedFlashing?: boolean;
  onLineChange?: (line: DialogueLine) => void;
  onTypeTick: () => void;
  onComplete: () => void;
}

export const CutsceneOverlay: React.FC<CutsceneOverlayProps> = ({
  missionTitle,
  missionSubtitle,
  lines,
  locale = 'en',
  textSpeed = 'normal',
  subtitlesEnabled = true,
  subtitleSize = 'normal',
  reducedFlashing = false,
  onLineChange,
  onTypeTick,
  onComplete,
}) => {
  const [idx, setIdx] = useState(0);
  const [charCount, setCharCount] = useState(0);
  const [transitionVeil, setTransitionVeil] = useState<'none' | 'fade' | 'flash'>('none');

  const line = lines[idx];
  const isFinishedTyping = !line || charCount >= line.text.length;

  const onLineChangeRef = React.useRef(onLineChange);
  onLineChangeRef.current = onLineChange;
  const onTypeTickRef = React.useRef(onTypeTick);
  onTypeTickRef.current = onTypeTick;
  const onCompleteRef = React.useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    setIdx(0);
    setCharCount(0);
  }, [lines]);

  // Trigger live camera pan, screen shake, scripted NPC choreography, and transition veil
  useEffect(() => {
    if (!line) return;
    onLineChangeRef.current?.(line);
    if (line.transition === 'fade' || line.transition === 'flash') {
      const safeVeil = reducedFlashing && line.transition === 'flash' ? 'fade' : line.transition;
      setTransitionVeil(safeVeil);
      const clearId = window.setTimeout(
        () => setTransitionVeil('none'),
        safeVeil === 'flash' ? 180 : 320
      );
      return () => window.clearTimeout(clearId);
    }
    setTransitionVeil('none');
  }, [idx, line, reducedFlashing]);

  // Typewriter reveal synced to user's textSpeed preference
  useEffect(() => {
    if (!line) return;
    const cfg = getTextSpeedConfig(textSpeed);
    if (cfg.instant || !subtitlesEnabled) {
      setCharCount(line.text.length);
      return;
    }
    setCharCount(0);
    const id = window.setInterval(() => {
      setCharCount((prev) => {
        const next = prev + cfg.charsPerTick;
        if (next % 6 < cfg.charsPerTick && next < line.text.length) {
          onTypeTickRef.current();
        }
        if (next >= line.text.length) {
          window.clearInterval(id);
          return line.text.length;
        }
        return next;
      });
    }, cfg.intervalMs);
    return () => window.clearInterval(id);
  }, [idx, line, textSpeed, subtitlesEnabled]);

  const handleAdvance = () => {
    if (!line) {
      onCompleteRef.current();
      return;
    }
    if (!isFinishedTyping) {
      setCharCount(line.text.length);
      return;
    }
    if (idx + 1 < lines.length) {
      setIdx(idx + 1);
    } else {
      onCompleteRef.current();
    }
  };

  const handleAdvanceRef = React.useRef(handleAdvance);
  handleAdvanceRef.current = handleAdvance;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === ' ' || e.key === 'Enter') {
        e.preventDefault();
        handleAdvanceRef.current();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onCompleteRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (!line) return null;

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col justify-between bg-[#03070c]/20 cursor-pointer"
      onClick={handleAdvance}
    >
      {/* Smooth Scene Transition Veil (fade or dramatic flash) */}
      <div
        className={`fixed inset-0 pointer-events-none transition-opacity duration-300 ${
          transitionVeil === 'fade'
            ? 'bg-[#03070c] opacity-85'
            : transitionVeil === 'flash'
              ? 'bg-[#00e5ff] opacity-40'
              : 'opacity-0'
        }`}
      />

      {/* Top Cinematic Letterbox Bar */}
      <div className="relative z-10 bg-[#04090f]/96 border-b border-[#00e5ff]/25 px-6 md:px-10 py-4 flex items-center justify-between">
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
          {t(locale, 'cutscene.skip')}
        </button>
      </div>

      {/* Bottom Cinematic Letterbox Dialogue Panel */}
      <div className="relative z-10 bg-[#04090f]/96 border-t border-[#ff2e88]/40 px-6 md:px-12 py-6">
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

            {subtitlesEnabled ? (
              <p
                className={`leading-relaxed text-[#eef6f8] min-h-[3.5rem] ${
                  subtitleSize === 'large'
                    ? 'text-lg md:text-xl font-medium'
                    : 'text-base md:text-lg'
                }`}
              >
                {line.text.slice(0, charCount)}
              </p>
            ) : (
              <p className="text-xs font-mono-num text-[#6e8a9c] min-h-[2.2rem] italic">
                {t(locale, 'cutscene.subtitlesOffHint')}
              </p>
            )}

            <div className="mt-3 flex items-center justify-end text-xs font-mono-num text-[#ff2e88]">
              {isFinishedTyping
                ? idx + 1 < lines.length
                  ? t(locale, 'cutscene.continue')
                  : t(locale, 'cutscene.begin')
                : t(locale, 'cutscene.reveal')}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
