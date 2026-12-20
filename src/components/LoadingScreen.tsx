import React from 'react';
import { AssetPreloadProgress } from '../game/assets';

interface LoadingScreenProps {
  progress: AssetPreloadProgress;
}

export const LoadingScreen: React.FC<LoadingScreenProps> = ({ progress }) => {
  const pct = Math.max(4, Math.min(100, Math.round(progress.percent)));

  return (
    <div className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#040a11] px-6 text-center">
      <div className="w-full max-w-md space-y-6">
        <div className="space-y-2">
          <p className="text-xs font-mono-num tracking-[0.28em] uppercase text-[#00e5ff]">
            GREATER CHENNAI · 3D OPEN WORLD
          </p>
          <h1 className="font-pixel text-3xl md:text-4xl tracking-wider text-[#e6f1f5]">
            MARINA <span className="text-[#ff2e88]">NIGHTS</span>
          </h1>
        </div>

        <div className="space-y-2.5 text-left">
          <div className="flex items-center justify-between text-xs font-mono-num">
            <span className="text-[#8fa6b5] truncate pr-3">{progress.stage}</span>
            <span className="text-[#00e5ff] shrink-0">{pct}%</span>
          </div>
          <div className="w-full h-2.5 bg-[#0e1e2b] border border-[#00e5ff]/30 overflow-hidden">
            <div
              className="h-full bg-[#ff2e88] transition-all duration-150"
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
