import React, { useEffect, useState } from 'react';
import { t } from '../game/i18n';
import { LocaleId, MissionData } from '../game/types';
import { WEAPONS } from '../game/worldData';

interface MissionPassedProps {
  mission: MissionData;
  cashEarned: number;
  goldEarned?: boolean;
  locale?: LocaleId;
  hasNextMission: boolean;
  onNextMission: () => void;
  onFreeRoam: () => void;
}

export const MissionPassedOverlay: React.FC<MissionPassedProps> = ({
  mission,
  cashEarned,
  goldEarned,
  locale = 'en',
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
          {mission.isSide
            ? t(locale, 'result.sideComplete')
            : t(locale, 'result.missionOf', { num: mission.number })}
        </div>
        <h2 className="font-pixel text-2xl md:text-3xl text-[#ffd166] tracking-wider mb-1">
          {t(locale, 'result.missionPassed')}
        </h2>
        <div className="text-sm text-[#cfe4ee] mb-6">{mission.title}</div>

        <div className="py-4 my-4 border-y border-[#00e5ff]/20 space-y-2">
          <div className="text-xs font-mono-num text-[#8aa4b5]">{t(locale, 'result.rewardTally')}</div>
          <div className="font-mono-num text-3xl font-bold text-[#ffd166]">
            +₹{tally.toLocaleString('en-IN')}
          </div>
          {goldEarned ? (
            <div className="text-xs font-pixel text-[#ffd166] bg-[#ffd166]/12 border border-[#ffd166]/40 py-1.5 px-3 inline-block">
              {t(locale, 'result.goldEarned')}
            </div>
          ) : mission.goldCriteria ? (
            <div className="text-[11px] font-mono-num text-[#8aa4b5] pt-1">
              {t(locale, 'result.goldTarget', { desc: mission.goldCriteria.description })}
            </div>
          ) : null}
          {mission.unlocksWeapon && (
            <div className="text-xs font-pixel text-[#00e5ff] pt-1">
              {t(locale, 'result.weaponUnlocked', { name: WEAPONS[mission.unlocksWeapon].name })}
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
              {t(locale, 'result.nextMission')}
            </button>
          )}
          <button
            type="button"
            onClick={onFreeRoam}
            className="w-full sm:w-auto px-6 py-3 bg-[#122334] hover:bg-[#1a324a] border border-[#00e5ff]/35 text-[#eef6f8] font-pixel text-xs cursor-pointer whitespace-nowrap"
          >
            {t(locale, 'result.continueFreeRoam')}
          </button>
        </div>
      </div>
    </div>
  );
};

interface DownOverlayProps {
  kind: 'WASTED' | 'BUSTED' | 'MISSION_FAILED';
  failReason?: string | null;
  locale?: LocaleId;
  hasActiveMission: boolean;
  hasCheckpoint?: boolean;
  onRetryCheckpoint?: () => void;
  onRetryMission: () => void;
  onRespawnRecovery: () => void;
}

export const PlayerDownOverlay: React.FC<DownOverlayProps> = ({
  kind,
  failReason,
  locale = 'en',
  hasActiveMission,
  hasCheckpoint,
  onRetryCheckpoint,
  onRetryMission,
  onRespawnRecovery,
}) => {
  const accent =
    kind === 'WASTED' ? '#ff3b5c' : kind === 'BUSTED' ? '#38bdf8' : '#ff9e3d';
  const heading = kind === 'MISSION_FAILED' ? t(locale, 'result.missionFailed') : kind;

  const fallbackText =
    kind === 'WASTED'
      ? t(locale, 'result.wastedDesc')
      : kind === 'BUSTED'
        ? t(locale, 'result.bustedDesc')
        : t(locale, 'result.failedDefault');

  return (
    <div className="fixed inset-0 z-30 flex items-center justify-center p-6 bg-[#03050a]/88">
      <div
        className="w-full max-w-lg bg-[#09121c] p-8 text-center border"
        style={{ borderColor: `${accent}80` }}
      >
        <h2
          className="font-pixel text-3xl md:text-4xl tracking-widest mb-3"
          style={{ color: accent }}
        >
          {heading}
        </h2>
        <p className="text-sm text-[#dbeaf2] mb-2">
          {failReason || fallbackText}
        </p>
        {failReason && kind !== 'MISSION_FAILED' && (
          <p className="text-xs text-[#8aa4b5] mb-6">{fallbackText}</p>
        )}
        {(!failReason || kind === 'MISSION_FAILED') && <div className="mb-6" />}

        <div className="flex flex-col sm:flex-row flex-wrap items-center justify-center gap-3">
          {hasCheckpoint && onRetryCheckpoint && (
            <button
              type="button"
              onClick={onRetryCheckpoint}
              className="w-full sm:w-auto px-6 py-3 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-xs cursor-pointer whitespace-nowrap"
            >
              {t(locale, 'result.retryCheckpoint')}
            </button>
          )}
          {hasActiveMission && (
            <button
              type="button"
              onClick={onRetryMission}
              className="w-full sm:w-auto px-6 py-3 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-xs cursor-pointer whitespace-nowrap"
            >
              {hasCheckpoint ? t(locale, 'result.restartMission') : t(locale, 'result.retryMission')}
            </button>
          )}
          <button
            type="button"
            onClick={onRespawnRecovery}
            className="w-full sm:w-auto px-6 py-3 bg-[#122334] hover:bg-[#1a324a] border border-[#00e5ff]/35 text-[#eef6f8] font-pixel text-xs cursor-pointer whitespace-nowrap"
          >
            {kind === 'WASTED'
              ? t(locale, 'result.wakeHospital')
              : kind === 'BUSTED'
                ? t(locale, 'result.releasePolice')
                : t(locale, 'result.returnFreeRoam')}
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
