import React, { useEffect, useRef, useState } from 'react';
import type { AccessiblePalette } from '../game/accessibility';
import {
  type RealChennaiMapData,
  CORE_TO_MACRO_SCALE,
  coreToMacroWorld,
  drawRealChennaiVectorLayer,
  getNearestRealChennaiArea,
  loadRealChennaiMapData,
} from '../game/render/chennaiMap2D';
import { formatMetricDistance } from '../game/scale';
import type { HudSnapshot } from '../game/types';
import { getNearestMajorRoadName } from '../game/world/chennaiStreetInfill';

interface RadarProps {
  hud: HudSnapshot;
  palette: AccessiblePalette;
  realChennaiActive?: boolean;
  chennaiOverview?: boolean;
  gamePeriod?: '1987' | '2026';
  focusMacroX?: number;
  focusMacroZ?: number;
}

/**
 * GTA Vice City / GTA V-inspired Rotating Circular Radar powered by real Greater Chennai geodata.
 * - Renders the real coastline, Bay of Bengal, Cooum & Adyar rivers, lakes/temple tanks,
 *   real OSM road hierarchy, real OSM suburban/MRTS rail lines, and stations on a clipped canvas.
 * - Rotates cleanly with the 3D chase camera yaw so "Up" is always forward.
 * - Preserves colourblind-safe shaped blips, police cones & search perimeter,
 *   edge-clamped waypoint arrow, North compass pip, and curved Health + Armour rim arcs.
 */
export interface RadarTransform {
  macroScale: number;
  coreScale: number;
  mapRotateDeg: number;
  mapRotateRad: number;
  cosR: number;
  sinR: number;
}

/**
 * Computes a single unified projection transform shared by the vector map canvas
 * and ALL SVG overlays (player arrow, blips, search perimeter, waypoint pin, North rim pip).
 * Guarantees zero scale drift at any driving speed and exact alignment across all 4 cardinal directions.
 */
export function computeRadarTransform(params: {
  is3d: boolean;
  chennaiOverview: boolean;
  inVehicle: boolean;
  vehicleSpeedKmh: number;
  cameraYaw: number;
}): RadarTransform {
  const { is3d, chennaiOverview, inVehicle, vehicleSpeedKmh, cameraYaw } = params;
  const speedFactor = inVehicle ? Math.min(1, Math.max(0, vehicleSpeedKmh) / 110) : 0;
  // Single canonical macro scale (macro wu -> radar logical px) applied to canvas AND overlays
  const macroScale = chennaiOverview ? 0.028 : 0.24 - speedFactor * 0.068;
  const coreScale = macroScale * CORE_TO_MACRO_SCALE;
  // Rotate map so the camera's forward look vector points straight UP (-90 deg)
  const mapRotateDeg = chennaiOverview ? 0 : is3d ? -((cameraYaw * 180) / Math.PI) - 90 : 0;
  const mapRotateRad = (mapRotateDeg * Math.PI) / 180;
  return {
    macroScale,
    coreScale,
    mapRotateDeg,
    mapRotateRad,
    cosR: Math.cos(mapRotateRad),
    sinR: Math.sin(mapRotateRad),
  };
}

export function projectCorePointToRadar(
  wx: number,
  wy: number,
  centerMacroX: number,
  centerMacroZ: number,
  transform: RadarTransform
): { x: number; y: number; distMacroWu: number } {
  const m = coreToMacroWorld(wx, wy);
  const dmx = m.x - centerMacroX;
  const dmz = m.z - centerMacroZ;
  const dx = dmx * transform.macroScale;
  const dz = dmz * transform.macroScale;
  return {
    x: dx * transform.cosR - dz * transform.sinR,
    y: dx * transform.sinR + dz * transform.cosR,
    distMacroWu: Math.hypot(dmx, dmz),
  };
}

export const Radar: React.FC<RadarProps> = ({
  hud,
  palette,
  realChennaiActive = true,
  chennaiOverview = false,
  gamePeriod = '1987',
  focusMacroX,
  focusMacroZ,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [chennaiData, setChennaiData] = useState<RealChennaiMapData | null>(null);

  useEffect(() => {
    let alive = true;
    loadRealChennaiMapData('./geo')
      .then((data) => {
        if (alive && data) setChennaiData(data);
      })
      .catch(() => {
        // Offline fallback handled inside chennaiMap2D
      });
    return () => {
      alive = false;
    };
  }, []);

  const is3d = hud.rendererKind === 'webgl3d';
  const cx = 80;
  const cy = 80;
  const camYaw = is3d ? (hud.cameraYaw ?? hud.playerAngle) : -Math.PI / 2;
  const xform = computeRadarTransform({
    is3d,
    chennaiOverview,
    inVehicle: hud.inVehicle,
    vehicleSpeedKmh: hud.vehicleSpeedKmh,
    cameraYaw: camYaw,
  });
  const { macroScale, coreScale, mapRotateDeg, mapRotateRad } = xform;

  const playerMacro = coreToMacroWorld(hud.playerX, hud.playerY);
  const centerMacroX = chennaiOverview
    ? 0
    : typeof focusMacroX === 'number'
      ? focusMacroX
      : playerMacro.x;
  const centerMacroZ = chennaiOverview
    ? 0
    : typeof focusMacroZ === 'number'
      ? focusMacroZ
      : playerMacro.z;

  // Draw the live rotating real Greater Chennai vector map on the clipped circular canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !chennaiData) return;
    const size = 160;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    if (canvas.width !== Math.round(size * dpr) || canvas.height !== Math.round(size * dpr)) {
      canvas.width = Math.round(size * dpr);
      canvas.height = Math.round(size * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawRealChennaiVectorLayer(
      ctx,
      chennaiData,
      {
        centerX: centerMacroX,
        centerZ: centerMacroZ,
        scale: macroScale,
        rotationRad: mapRotateRad,
        canvasWidth: size,
        canvasHeight: size,
      },
      {
        showLabels: false,
        showStationDots: true,
        showLandmarks: false,
        showBoundaryOutline: true,
        showLocalRoads: !chennaiOverview,
        radarStyle: true,
        showMetro: gamePeriod === '2026',
        showPhase2Metro: gamePeriod === '2026',
      }
    );
    ctx.restore();
  }, [chennaiData, centerMacroX, centerMacroZ, macroScale, mapRotateRad, chennaiOverview, realChennaiActive, gamePeriod]);

  // Project a core world coordinate into rotated radar SVG coordinates using the exact same macroScale
  const projectPoint = (wx: number, wy: number) =>
    projectCorePointToRadar(wx, wy, centerMacroX, centerMacroZ, xform);

  // Edge-clamped mission or custom waypoint
  let wpPin: { x: number; y: number; distWu: number; clamped: boolean; angleDeg: number } | null = null;
  if (hud.waypointX !== null && hud.waypointY !== null) {
    const d = projectPoint(hud.waypointX, hud.waypointY);
    const distPx = Math.hypot(d.x, d.y);
    const distWu = Math.hypot(hud.waypointX - hud.playerX, hud.waypointY - hud.playerY);
    const maxR = 64;
    const angleDeg = (Math.atan2(d.y, d.x) * 180) / Math.PI;
    if (distPx > maxR) {
      wpPin = {
        x: cx + (d.x / distPx) * maxR,
        y: cy + (d.y / distPx) * maxR,
        distWu,
        clamped: true,
        angleDeg,
      };
    } else {
      wpPin = { x: cx + d.x, y: cy + d.y, distWu, clamped: false, angleDeg };
    }
  }

  // Rotating North compass indicator on radar rim
  const northRad = -Math.PI / 2 + mapRotateRad;
  const northX = cx + Math.cos(northRad) * 69;
  const northY = cy + Math.sin(northRad) * 69;

  // Curved GTA V-style Health (left half) & Armour (right half) rim arcs
  const hpPct = Math.max(0, Math.min(1, hud.health / Math.max(1, hud.maxHealth)));
  const armPct = Math.max(0, Math.min(1, hud.armour / Math.max(1, hud.maxArmour)));
  const arcRadius = 77;
  const halfCircumference = Math.PI * arcRadius * 0.44;

  // Player arrow heading relative to rotated radar
  const playerArrowDeg = (hud.playerAngle * 180) / Math.PI + mapRotateDeg;
  const majorRoadName = !chennaiOverview ? getNearestMajorRoadName(centerMacroX, centerMacroZ, 450) : null;
  const baseAreaLabel = chennaiOverview
    ? 'Greater Chennai'
    : hud.districtLabel && hud.districtLabel.trim().length > 0
      ? hud.districtLabel
      : getNearestRealChennaiArea(centerMacroX, centerMacroZ);
  const areaLabel = majorRoadName ? `${baseAreaLabel} · ${majorRoadName}` : baseAreaLabel;

  return (
    <div className="flex flex-col items-center gap-1.5 shrink-0">
      <div className="relative w-36 h-36 md:w-44 md:h-44 rounded-full overflow-hidden border-2 border-[#00e5ff]/55 bg-[#06131f] shadow-[0_8px_28px_rgba(0,0,0,0.65)]">
        {/* Live Rotating Real Greater Chennai Vector Map Canvas — full-bleed 1:1 with SVG viewBox 160x160 */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full rounded-full pointer-events-none"
          style={{ clipPath: 'circle(45% at 50% 50%)' }}
        />

        {/* Crisp SVG Overlays: Blips, Police Cones, Waypoint, Player Arrow, Rim Arcs & North Pip */}
        <svg viewBox="0 0 160 160" className="relative w-full h-full">
          <defs>
            <clipPath id="radar-inner-clip">
              <circle cx="80" cy="80" r="72" />
            </clipPath>
          </defs>

          <g clipPath="url(#radar-inner-clip)">
            {/* Subtle circular vignette tint to anchor overlays cleanly over real streets */}
            <circle cx="80" cy="80" r="72" fill="none" stroke="rgba(0,229,255,0.22)" strokeWidth="1" />

            {/* GTA V-style Last-Known-Position Police Search Perimeter Ring */}
            {hud.wantedLevel > 0 && hud.policeSearchZone?.active && (() => {
              const sz = projectPoint(hud.policeSearchZone.x, hud.policeSearchZone.y);
              const rPx = hud.policeSearchZone.radius * coreScale;
              return (
                <circle
                  cx={cx + sz.x}
                  cy={cy + sz.y}
                  r={Math.max(8, rPx)}
                  fill="rgba(56, 189, 248, 0.08)"
                  stroke="#38bdf8"
                  strokeOpacity="0.65"
                  strokeWidth="1.1"
                  strokeDasharray="3 3"
                />
              );
            })()}

            {/* Colourblind-safe Shaped Blips (enabled in Real Greater Chennai mode) */}
            {hud.minimapBlips.map((b, idx) => {
              const p = projectPoint(b.x, b.y);
              if (Math.hypot(p.x, p.y) > 68) return null;
              const bx = cx + p.x;
              const by = cy + p.y;
              if (b.kind === 'police') {
                const coneRad = (b.angle ?? 0) + mapRotateRad;
                const coneLen = 22;
                const halfSpread = 0.88;
                const lx = bx + Math.cos(coneRad - halfSpread) * coneLen;
                const ly = by + Math.sin(coneRad - halfSpread) * coneLen;
                const rx = bx + Math.cos(coneRad + halfSpread) * coneLen;
                const ry = by + Math.sin(coneRad + halfSpread) * coneLen;
                return (
                  <g key={idx}>
                    {hud.wantedLevel > 0 && b.angle !== undefined && (
                      <polygon
                        points={`${bx},${by} ${lx},${ly} ${rx},${ry}`}
                        fill={
                          hud.wantedPhase === 'pursuit'
                            ? 'rgba(244, 63, 94, 0.24)'
                            : hud.wantedPhase === 'dispatching'
                              ? 'rgba(251, 191, 36, 0.22)'
                              : 'rgba(56, 189, 248, 0.26)'
                        }
                      />
                    )}
                    <polygon
                      points={`${bx},${by - 4} ${bx + 3.6},${by + 3} ${bx - 3.6},${by + 3}`}
                      fill={palette.police}
                      stroke="#06131f"
                      strokeWidth="0.8"
                    />
                  </g>
                );
              }
              if (b.kind === 'enemy') {
                return (
                  <rect
                    key={idx}
                    x={bx - 2.6}
                    y={by - 2.6}
                    width="5.2"
                    height="5.2"
                    transform={`rotate(45 ${bx} ${by})`}
                    fill={palette.enemy}
                    stroke="#06131f"
                    strokeWidth="0.8"
                  />
                );
              }
              if (b.kind === 'vehicle') {
                return (
                  <rect
                    key={idx}
                    x={bx - 2.1}
                    y={by - 2.1}
                    width="4.2"
                    height="4.2"
                    rx="1"
                    fill="#93c5fd"
                    fillOpacity="0.9"
                    stroke="#06131f"
                    strokeWidth="0.7"
                  />
                );
              }
              if (b.kind === 'hideout') {
                return (
                  <g key={idx}>
                    <circle
                      cx={bx}
                      cy={by}
                      r="4.2"
                      fill="#064e3b"
                      stroke="#34d399"
                      strokeWidth="1.05"
                    />
                    <text
                      x={bx}
                      y={by + 2.1}
                      textAnchor="middle"
                      fill="#a7f3d0"
                      fontSize="5.8"
                      fontWeight="bold"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      H
                    </text>
                  </g>
                );
              }
              const fill = b.kind === 'ally' ? palette.ally : palette.target;
              return (
                <circle
                  key={idx}
                  cx={bx}
                  cy={by}
                  r={b.kind === 'reel' ? 2.2 : 3.2}
                  fill={fill}
                  stroke="#06131f"
                  strokeWidth="0.7"
                />
              );
            })}

            {/* Mission / Waypoint Pin with Off-Screen Arrow */}
            {wpPin && (
              <g>
                {wpPin.clamped ? (
                  <g transform={`translate(${wpPin.x}, ${wpPin.y}) rotate(${wpPin.angleDeg})`}>
                    <polygon
                      points="5.5,0 -4,-4 -2,0 -4,4"
                      fill={hud.activeMissionTitle ? palette.waypointMission : palette.waypointCustom}
                      stroke="#06131f"
                      strokeWidth="0.9"
                    />
                  </g>
                ) : (
                  <>
                    <circle
                      cx={wpPin.x}
                      cy={wpPin.y}
                      r="6.2"
                      fill={hud.activeMissionTitle ? palette.waypointMission : palette.waypointCustom}
                      fillOpacity="0.28"
                    />
                    <circle
                      cx={wpPin.x}
                      cy={wpPin.y}
                      r="3.6"
                      fill={hud.activeMissionTitle ? palette.waypointMission : palette.waypointCustom}
                    />
                  </>
                )}
              </g>
            )}

            {/* Player Arrow */}
            {!chennaiOverview && (
              <g transform={`translate(${cx}, ${cy}) rotate(${playerArrowDeg})`}>
                <polygon
                  points="7.5,0 -5,-4.6 -2.8,0 -5,4.6"
                  fill={hud.playerHidden ? '#34d399' : '#ffffff'}
                  stroke={hud.playerHidden ? '#064e3b' : '#06131f'}
                  strokeWidth="1.1"
                />
              </g>
            )}
          </g>

          {/* Curved Rim Arcs: Health (bottom-left) & Armour (bottom-right) */}
          <circle
            cx="80"
            cy="80"
            r={arcRadius}
            fill="none"
            stroke="#0b1b29"
            strokeWidth="4.2"
          />
          <circle
            cx="80"
            cy="80"
            r={arcRadius}
            fill="none"
            stroke={hud.health < 30 ? palette.healthLow : palette.health}
            strokeWidth="3.8"
            strokeDasharray={`${halfCircumference * hpPct} ${arcRadius * 2 * Math.PI}`}
            transform="rotate(96 80 80)"
            strokeLinecap="butt"
          />
          <circle
            cx="80"
            cy="80"
            r={arcRadius}
            fill="none"
            stroke={palette.armour}
            strokeWidth="3.8"
            strokeDasharray={`${halfCircumference * armPct} ${arcRadius * 2 * Math.PI}`}
            transform="rotate(84 80 80) scale(-1 1) translate(-160 0)"
            strokeLinecap="butt"
          />

          {/* Rotating North Compass Marker */}
          <g transform={`translate(${northX}, ${northY})`}>
            <circle r="6.5" fill="#06131f" stroke="#ffd166" strokeWidth="1" />
            <text
              y="2.7"
              textAnchor="middle"
              fill="#ffd166"
              fontSize="8"
              fontWeight="bold"
              fontFamily="JetBrains Mono, monospace"
            >
              N
            </text>
          </g>
        </svg>
      </div>

      {/* Unboxed clean real Chennai area & waypoint distance readout */}
      <div className="bg-[#07111a]/90 border border-[#00e5ff]/25 px-3 py-0.5 flex items-center gap-2 text-[11px] font-mono-num">
        <span className="font-pixel text-[#00e5ff] tracking-wide">{areaLabel}</span>
        {wpPin && (
          <>
            <span className="text-[#4a6678]" aria-hidden="true">·</span>
            <span className="text-[#ffd166] tabular-nums">{formatMetricDistance(wpPin.distWu)}</span>
          </>
        )}
      </div>
    </div>
  );
};
