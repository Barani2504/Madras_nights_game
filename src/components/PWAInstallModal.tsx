import React, { useState } from 'react';
import { Download, Monitor, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  compact?: boolean;
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  compact = false,
  className = '',
}) => {
  const { isInstallable, isInstalled, platform, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) return;
    } else {
      setShowGuide(true);
    }
  };

  const label =
    platform === 'android'
      ? compact
        ? 'Get Android App'
        : 'Install Android App'
      : platform === 'ios'
        ? compact
          ? 'Get iOS App'
          : 'Install on iPhone / iPad'
        : compact
          ? 'Install App'
          : 'Install Desktop / Mobile App';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`flex items-center gap-2 rounded-md bg-[#0c131f]/88 hover:bg-[#162235] border border-cyan-400/35 text-cyan-200 hover:text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          compact ? 'px-3 py-1.5 text-xs font-medium' : 'px-4 py-3 text-sm font-medium'
        } ${className}`}
      >
        <Download className="w-4 h-4 text-cyan-300 shrink-0" />
        <span>{label}</span>
      </button>

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#03060c]/88"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-md rounded-xl bg-[#0b111b] border border-cyan-400/30 p-6 space-y-4 shadow-[0_24px_64px_rgba(0,0,0,0.85)] text-left"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-white/10 pb-3">
              <div>
                <h3 className="font-display text-2xl uppercase tracking-wide text-white">
                  Download &amp; Install Marina Nights
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  Play fullscreen offline on Windows, macOS, Linux, Android, or iOS
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="Close install instructions"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {platform === 'ios' ? (
              <div className="space-y-3 text-sm text-slate-200">
                <div className="flex items-center gap-2 font-semibold text-cyan-300">
                  <Smartphone className="w-4 h-4" />
                  <span>iPhone / iPad (Safari)</span>
                </div>
                <ol className="list-decimal list-inside space-y-1.5 text-xs text-slate-300 leading-relaxed">
                  <li>
                    Tap the <strong className="text-white">Share</strong> button in Safari&apos;s toolbar.
                  </li>
                  <li>
                    Scroll down and tap <strong className="text-white">Add to Home Screen</strong>.
                  </li>
                  <li>
                    Tap <strong className="text-white">Add</strong> to launch fullscreen like a native game.
                  </li>
                </ol>
              </div>
            ) : (
              <div className="space-y-4 text-xs text-slate-300 leading-relaxed">
                <div className="rounded-lg bg-[#080d16] border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold text-emerald-300 text-sm">
                    <Smartphone className="w-4 h-4" />
                    <span>Android App Install (Chrome / Edge)</span>
                  </div>
                  <p>
                    Open the browser menu (<strong className="text-white">⋮</strong>) and tap{' '}
                    <strong className="text-white">Install app</strong> or{' '}
                    <strong className="text-white">Add to Home screen</strong> to install a native
                    standalone Android WebAPK launcher with offline caching.
                  </p>
                </div>

                <div className="rounded-lg bg-[#080d16] border border-white/10 p-3.5 space-y-1.5">
                  <div className="flex items-center gap-2 font-semibold text-cyan-300 text-sm">
                    <Monitor className="w-4 h-4" />
                    <span>Desktop App Install (Windows / Mac / Linux)</span>
                  </div>
                  <p>
                    Click the <strong className="text-white">Install</strong> icon in your browser
                    address bar (or browser menu <strong className="text-white">Save &amp; share → Install Marina Nights</strong>)
                    to add a standalone desktop shortcut &amp; window.
                  </p>
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 rounded-md bg-white hover:bg-slate-100 text-[#060a10] font-display text-sm uppercase tracking-wider cursor-pointer"
            >
              Got It
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div className="fixed bottom-3 left-3 z-50 flex items-center gap-2 rounded-md bg-amber-500/95 px-3 py-1.5 text-xs font-medium text-[#060a10] shadow-lg pointer-events-none">
      <WifiOff className="w-3.5 h-3.5 shrink-0" />
      <span>Offline Mode — Cached game data active</span>
    </div>
  );
};
