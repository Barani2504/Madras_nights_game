import React from 'react';
import type { RenderDebugStats } from '../game/render/qualityPresets';

interface DebugOverlayProps {
  visible: boolean;
  stats: RenderDebugStats | null;
}

/**
 * F3 Real-Time 3D Graphics & Solar Telemetry Overlay (off by default).
 * Displays live renderer.info metrics, active QualityPreset, solar altitude/azimuth,
 * Kelvin colour temperature, and real-world metric coordinates.
 */
export const DebugOverlay: React.FC<DebugOverlayProps> = ({ visible, stats }) => {
  if (!visible || !stats) return null;

  return (
    <div className="fixed top-16 left-4 z-30 pointer-events-none bg-[#050c14]/92 border border-[#00e5ff]/35 px-3.5 py-2.5 text-[11px] font-mono-num text-[#d8e9f2] tabular-nums min-w-[248px]">
      <div className="flex items-center justify-between text-[#00e5ff] font-bold pb-1 mb-1 border-b border-[#00e5ff]/20">
        <span>MADRAS 1987 · 3D TELEMETRY (F3)</span>
        <span>{stats.preset}</span>
      </div>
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
        <span className="text-[#8aa4b5]">Point Lights</span>
        <span className="text-right">{stats.activeLights} active</span>
        <span className="text-[#8aa4b5]">Sun Alt / Az</span>
        <span className="text-right">
          {stats.solarAltDeg.toFixed(1)}° / {stats.solarAzDeg}°
        </span>
        <span className="text-[#8aa4b5]">Color Temp</span>
        <span className="text-right">{stats.colorTempK} K</span>
        <span className="text-[#8aa4b5]">Pos (metres)</span>
        <span className="text-right">
          E {stats.worldXMeters}m · S {stats.worldZMeters}m
        </span>
        {stats.isSoftwareGl && (
          <>
            <span className="text-[#ffd166]">Backend</span>
            <span className="text-right text-[#ffd166]">Software WebGL</span>
          </>
        )}
      </div>
    </div>
  );
};
