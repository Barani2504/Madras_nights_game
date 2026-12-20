import React from 'react';
import {
  RenderDebugStats,
  resolveQualityPreset,
} from '../game/render/qualityPresets';
import type { GameSettings, GraphicsEffectToggles, ViceCameraPreset } from '../game/types';

interface DebugOverlayProps {
  visible: boolean;
  stats: RenderDebugStats | null;
  rendererKind: 'webgl3d';
  cameraPreset: ViceCameraPreset;
  isSoftwareGl: boolean;
  settings?: GameSettings;
  onUpdateSettings?: (next: GameSettings) => void;
}

interface PassToggleItem {
  id: string;
  label: string;
  kind: 'effect' | 'crt';
  effectKey?: keyof GraphicsEffectToggles;
  readEffective: (resolved: ReturnType<typeof resolveQualityPreset>, settings?: GameSettings) => boolean;
}

const PASS_TOGGLES: readonly PassToggleItem[] = [
  { id: 'csm', label: 'CSM', kind: 'effect', effectKey: 'cascadedShadows', readEffective: (r) => r.cascadedShadowsEnabled },
  { id: 'gtao', label: 'GTAO', kind: 'effect', effectKey: 'ssao', readEffective: (r) => r.ssaoEnabled },
  { id: 'ssr', label: 'SSR', kind: 'effect', effectKey: 'ssr', readEffective: (r) => r.ssrEnabled },
  { id: 'volfog', label: 'Vol Fog', kind: 'effect', effectKey: 'volumetricFog', readEffective: (r) => r.volumetricFogEnabled },
  { id: 'godrays', label: 'God Rays', kind: 'effect', effectKey: 'godRays', readEffective: (r) => r.godRaysEnabled },
  { id: 'bloom', label: 'Bloom', kind: 'effect', effectKey: 'bloom', readEffective: (r) => r.bloomEnabled },
  { id: 'taa', label: 'TAA', kind: 'effect', effectKey: 'taa', readEffective: (r) => r.taaEnabled },
  { id: 'mb', label: 'Motion Blur', kind: 'effect', effectKey: 'motionBlur', readEffective: (r) => r.motionBlurEnabled },
  { id: 'dof', label: 'DoF', kind: 'effect', effectKey: 'depthOfField', readEffective: (r) => r.dofEnabled },
  { id: 'lut', label: 'LUT / Ana', kind: 'effect', effectKey: 'colorLut', readEffective: (r) => r.colorLutEnabled },
  { id: 'crt', label: 'CRT Scan', kind: 'crt', readEffective: (_r, s) => Boolean(s?.crtScanlines) },
  { id: 'parallax', label: 'Int Parallax', kind: 'effect', effectKey: 'interiorParallax', readEffective: (r) => r.interiorParallaxEnabled },
  { id: 'night', label: 'Night Decals', kind: 'effect', effectKey: 'nightCityLights', readEffective: (r) => r.nightCityLightsEnabled },
];

/**
 * F3 Real-Time 3D Graphics Telemetry & Per-Pass Bisect Panel (off by default).
 */
export const DebugOverlay: React.FC<DebugOverlayProps> = ({
  visible,
  stats,
  rendererKind,
  cameraPreset,
  isSoftwareGl,
  settings,
  onUpdateSettings,
}) => {
  if (!visible) return null;

  const softwareActive = stats ? stats.isSoftwareGl : isSoftwareGl;
  const hwCores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const resolved = resolveQualityPreset(
    settings?.qualityPreset,
    softwareActive,
    hwCores,
    settings?.graphicsEffects
  );

  const handleTogglePass = (item: PassToggleItem) => {
    if (!onUpdateSettings || !settings) return;
    if (item.kind === 'crt') {
      onUpdateSettings({ ...settings, crtScanlines: !settings.crtScanlines });
      return;
    }
    if (!item.effectKey) return;
    const currentVal = item.readEffective(resolved, settings);
    onUpdateSettings({
      ...settings,
      graphicsEffects: {
        ...(settings.graphicsEffects ?? {}),
        [item.effectKey]: !currentVal,
      },
    });
  };

  const handleResetPasses = () => {
    if (!onUpdateSettings || !settings) return;
    onUpdateSettings({ ...settings, graphicsEffects: {}, crtScanlines: false });
  };

  return (
    <div className="fixed top-14 left-3 z-40 pointer-events-auto bg-[#050c14]/92 border border-[#00e5ff]/35 px-3 py-2 text-[11px] font-mono-num text-[#d8e9f2] tabular-nums w-[316px] max-h-[84vh] overflow-y-auto shadow-xl">
      <div className="flex items-center justify-between text-[#00e5ff] font-bold pb-1 mb-1 border-b border-[#00e5ff]/20">
        <span>GREATER CHENNAI · 3D TELEMETRY (F3)</span>
        <span>{stats ? stats.preset : rendererKind.toUpperCase()}</span>
      </div>

      <div className="text-[10px] pb-1.5 mb-1.5 border-b border-white/10 text-cyan-200">
        Renderer: <span className="text-white font-semibold">{rendererKind}</span> · Cam:{' '}
        <span className="text-white font-semibold">{cameraPreset}</span> · SoftGL:{' '}
        <span className={softwareActive ? 'text-amber-300 font-semibold' : 'text-emerald-300 font-semibold'}>
          {softwareActive ? 'ON' : 'OFF'}
        </span>
      </div>

      {stats ? (
        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10.5px]">
          <span className="text-[#8aa4b5]">FPS / Frame</span>
          <span className="text-right">
            {stats.fps} fps ({stats.frameMs.toFixed(1)} ms)
          </span>
          <span className="text-[#8aa4b5]">Draw Calls</span>
          <span className="text-right">{stats.drawCalls}</span>
          <span className="text-[#8aa4b5]">Triangles</span>
          <span className="text-right">{stats.triangles.toLocaleString('en-US')}</span>
          <span className="text-[#8aa4b5]">Geo / Textures</span>
          <span className="text-right">
            {stats.geometries} / {stats.textures}
          </span>
          <span className="text-[#8aa4b5]">Est. VRAM</span>
          <span className="text-right">{stats.estVramMb.toFixed(1)} MB</span>
          <span className="text-[#8aa4b5]">Exposure</span>
          <span className="text-right text-amber-200 truncate">{stats.exposureInfo ?? 'N/A'}</span>
          <span className="text-[#8aa4b5]">Shadows (CSM)</span>
          <span className="text-right">{stats.shadowInfo ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Screen-Space</span>
          <span className="text-right">{stats.stage2Info ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Atmosphere</span>
          <span className="text-right">{stats.stage3Info ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Surface / Decals</span>
          <span className="text-right">{stats.stage4Info ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Filmic Camera</span>
          <span className="text-right">{stats.stage5Info ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Night Lights</span>
          <span className="text-right">
            {stats.activeLights} real / {stats.visibleCityLights ?? stats.activeLights} city
          </span>
          <span className="text-[#8aa4b5]">Probe Zone</span>
          <span className="text-right truncate">{stats.probeZone ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Sun Alt / Az</span>
          <span className="text-right">
            {stats.solarAltDeg.toFixed(1)}° / {stats.solarAzDeg}°
          </span>
          <span className="text-[#8aa4b5]">Color Temp</span>
          <span className="text-right">{stats.colorTempK} K</span>
          <span className="text-[#8aa4b5]">World / Chunks</span>
          <span className="text-right truncate">{stats.worldStreamInfo ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Models / LODs</span>
          <span className="text-right truncate">{stats.modelPipelineInfo ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Tex Budget</span>
          <span className="text-right truncate">{stats.textureBudgetInfo ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Weather / Wind</span>
          <span className="text-right truncate">{stats.weatherInfo ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Pos (metres)</span>
          <span className="text-right">
            E {stats.worldXMeters}m · S {stats.worldZMeters}m
          </span>
        </div>
      ) : (
        <div className="text-[11px] text-slate-400">Sampling 3D GPU telemetry...</div>
      )}

      {/* Stage 1 Per-Pass Render Bisect Toggles (13 Passes) */}
      {settings && onUpdateSettings && (
        <div className="mt-2 pt-2 border-t border-[#00e5ff]/25">
          <div className="flex items-center justify-between mb-1.5">
            <span className="text-[10px] font-bold text-[#00e5ff] uppercase tracking-wider">
              PASS BISECT TOGGLES (13)
            </span>
            <button
              type="button"
              onClick={handleResetPasses}
              className="px-1.5 py-0.5 text-[9.5px] border border-white/25 text-slate-200 hover:bg-white/10 cursor-pointer"
            >
              RESET
            </button>
          </div>
          {softwareActive && (
            <div className="text-[9.5px] text-amber-300/90 mb-1">
              Software-GL active: GPU post-passes stay off.
            </div>
          )}
          <div className="grid grid-cols-3 gap-1">
            {PASS_TOGGLES.map((item) => {
              const active = item.readEffective(resolved, settings);
              const disabled = softwareActive && item.kind === 'effect';
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleTogglePass(item)}
                  className={`px-1.5 py-1 text-[9.5px] text-left border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                    active
                      ? 'bg-[#00e5ff]/20 border-[#00e5ff]/60 text-white font-semibold'
                      : 'bg-black/40 border-white/15 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <span className="inline-block w-1.5 h-1.5 mr-1 align-middle bg-current" />
                  {item.label}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
