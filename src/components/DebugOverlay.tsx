import React from 'react';
import type { RenderDebugStats } from '../game/render/qualityPresets';
import type { ViceCameraPreset } from '../game/types';

interface DebugOverlayProps {
  visible: boolean;
  stats: RenderDebugStats | null;
  rendererKind: 'webgl3d';
  cameraPreset: ViceCameraPreset;
  isSoftwareGl: boolean;
}

/**
 * F3 Real-Time 3D Graphics & Solar Telemetry Overlay (off by default).
 */
export const DebugOverlay: React.FC<DebugOverlayProps> = ({
  visible,
  stats,
  rendererKind,
  cameraPreset,
  isSoftwareGl,
}) => {
  if (!visible) return null;

  const softwareActive = stats ? stats.isSoftwareGl : isSoftwareGl;

  return (
    <div className="fixed top-16 left-4 z-30 pointer-events-none bg-[#050c14]/92 border border-[#00e5ff]/35 px-3.5 py-2.5 text-[11px] font-mono-num text-[#d8e9f2] tabular-nums min-w-[272px]">
      <div className="flex items-center justify-between text-[#00e5ff] font-bold pb-1 mb-1 border-b border-[#00e5ff]/20">
        <span>MADRAS 1987 · 3D TELEMETRY (F3)</span>
        <span>{stats ? stats.preset : rendererKind.toUpperCase()}</span>
      </div>

      <div className="text-[10px] pb-1.5 mb-1.5 border-b border-white/10 text-cyan-200">
        Renderer: <span className="text-white font-semibold">{rendererKind}</span> · Preset:{' '}
        <span className="text-white font-semibold">{cameraPreset}</span> · SoftGL:{' '}
        <span className={softwareActive ? 'text-amber-300 font-semibold' : 'text-emerald-300 font-semibold'}>
          {softwareActive ? 'ON' : 'OFF'}
        </span>
      </div>

      {stats ? (
        <div className="grid grid-cols-2 gap-x-4 gap-y-0.5">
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
          <span className="text-right">{stats.worldStreamInfo ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Models / LODs</span>
          <span className="text-right">{stats.modelPipelineInfo ?? 'OFF'}</span>
          <span className="text-[#8aa4b5]">Tex Budget</span>
          <span className="text-right">{stats.textureBudgetInfo ?? 'OFF'}</span>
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
    </div>
  );
};
