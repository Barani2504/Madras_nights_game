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
