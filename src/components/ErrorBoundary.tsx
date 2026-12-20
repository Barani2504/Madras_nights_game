import React from 'react';
import { AlertTriangle, RotateCcw, ShieldAlert } from 'lucide-react';
import { SETTINGS_KEY } from '../game/save';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  stackPreview: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  public state: ErrorBoundaryState = {
    hasError: false,
    message: '',
    stackPreview: '',
  };

  public static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Unexpected runtime fault in Marina Nights.',
      stackPreview: (error?.stack || '').split('\n').slice(0, 5).join('\n'),
    };
  }

  public componentDidCatch(error: Error): void {
    // Preserve save data intact; log error for developer inspection
    console.error('[Marina Nights] ErrorBoundary caught crash:', error);
  }

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleRecoverSafeMode = (): void => {
    try {
      // Force low 3D graphics preset in case a heavy WebGL GPU fault caused the crash
      const raw = localStorage.getItem(SETTINGS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      localStorage.setItem(
        SETTINGS_KEY,
        JSON.stringify({
          ...parsed,
          qualityPreset: 'low',
          crtScanlines: false,
          graphicsEffects: {},
        })
      );
    } catch {
      // ignore
    }
    window.location.reload();
  };

  private handleResetSettingsOnly = (): void => {
    try {
      localStorage.removeItem(SETTINGS_KEY);
    } catch {
      // ignore
    }
    window.location.reload();
  };

  public render(): React.ReactNode {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#040a11] p-6 text-[#eef6f8]">
        <div className="w-full max-w-lg bg-[#0a1520] border border-[#ff2e88]/50 p-6 md:p-8 shadow-[0_0_48px_rgba(0,0,0,0.85)] space-y-5">
          <div className="flex items-center gap-3 text-[#ff2e88]">
            <ShieldAlert className="w-7 h-7 shrink-0" />
            <div>
              <div className="font-pixel text-base tracking-wide">SIGNAL LOST · CRASH RECOVERY</div>
              <div className="text-xs font-mono-num text-[#8aa4b5]">
                Your save slots and autosave were kept intact.
              </div>
            </div>
          </div>

          <div className="bg-[#050c14] border border-[#00e5ff]/20 p-3.5 text-xs font-mono-num text-[#cfe4ee] space-y-2">
            <div className="flex items-start gap-2 text-[#ffd166]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span className="break-words">{this.state.message}</span>
            </div>
            {this.state.stackPreview && (
              <pre className="text-[10px] text-[#6d8a9c] overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {this.state.stackPreview}
              </pre>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={this.handleReload}
              className="flex items-center gap-2 px-5 py-2.5 bg-[#00e5ff] hover:bg-[#3df0ff] text-[#04101a] font-pixel text-xs cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>RELOAD GAME</span>
            </button>
            <button
              type="button"
              onClick={this.handleRecoverSafeMode}
              className="px-4 py-2.5 bg-[#ff2e88] hover:bg-[#ff4796] text-white font-pixel text-xs cursor-pointer"
            >
              SAFE MODE (LOW 3D)
            </button>
            <button
              type="button"
              onClick={this.handleResetSettingsOnly}
              className="px-4 py-2.5 border border-[#00e5ff]/30 text-[#9cb5c4] hover:text-white text-xs font-semibold cursor-pointer"
            >
              Reset Settings Only
            </button>
          </div>
        </div>
      </div>
    );
  }
}
