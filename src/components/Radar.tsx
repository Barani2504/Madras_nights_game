import React from 'react';
import type { AccessiblePalette } from '../game/accessibility';
import { formatMetricDistance } from '../game/scale';
import type { HudSnapshot } from '../game/types';
import {
  COOUM_CANAL,
  ELEVATED_DECKS,
  getCooumCenterY,
  getCooumHalfWidth,
} from '../game/world/terrainHeight';
import {
  ALL_RAIL_LOOP_IDS,
  RAIL_LOOPS,
  RAIL_STATIONS,
} from '../game/world/madrasRailNetwork';
import { BAY_EAST_X, BUILDINGS, ROADS, SEA_START_Y } from '../game/worldData';

interface RadarProps {
  hud: HudSnapshot;
  palette: AccessiblePalette;
}

// Precompute Cooum River shoreline polygon in world coordinates (zero per-frame allocs for geometry)
const COOUM_SAMPLES: Array<{ x: number; northY: number; southY: number }> = (() => {
  const pts: Array<{ x: number; northY: number; southY: number }> = [];
  const step = 420;
  for (let x = 0; x <= COOUM_CANAL.maxX; x += step) {
    const cy = getCooumCenterY(x);
    const hw = getCooumHalfWidth(x);
    pts.push({ x, northY: cy - hw, southY: cy + hw });
  }
  const endX = COOUM_CANAL.maxX;
  const endCy = getCooumCenterY(endX);
  const endHw = getCooumHalfWidth(endX);
  pts.push({ x: endX, northY: endCy - endHw, southY: endCy + endHw });
  return pts;
})();

/**
 * GTA Vice City / GTA V-inspired Rotating Circular Radar
 * - Rotates cleanly with the 3D chase camera yaw so "Up" is always forward!
 * - Zooms out smoothly at higher vehicle speeds so upcoming corners stay readable.
 * - Renders land, Marina Beach golden sand, Cooum River flowing into Bay of Bengal,
 *   roads, buildings, highlighted bridges/flyovers, colourblind-safe shaped blips,
 *   edge-clamped off-screen waypoint arrow, rotating North ('N') compass pip,
 *   and curved Health + Armour rim arcs right around the radar bezel.
 */
export const Radar: React.FC<RadarProps> = ({ hud, palette }) => {
  const is3d = hud.rendererKind === 'webgl3d';
  // Dynamic speed zoom: tight on foot, wider when driving fast
  const speedFactor = hud.inVehicle ? Math.min(1, hud.vehicleSpeedKmh / 110) : 0;
  const scale = 0.088 - speedFactor * 0.026;
  const cx = 80;
  const cy = 80;

  // In 3D mode, rotate the map so the camera's forward look vector points straight UP (-90 deg)
  const camYaw = is3d ? (hud.cameraYaw ?? hud.playerAngle) : -Math.PI / 2;
  const mapRotateDeg = is3d ? -((camYaw * 180) / Math.PI) - 90 : 0;
  const mapRotateRad = (mapRotateDeg * Math.PI) / 180;
  const cosR = Math.cos(mapRotateRad);
  const sinR = Math.sin(mapRotateRad);

  // Project a world delta into rotated radar SVG coordinates
  const projectDelta = (wx: number, wy: number) => {
    const dx = (wx - hud.playerX) * scale;
    const dy = (wy - hud.playerY) * scale;
    return {
      x: dx * cosR - dy * sinR,
      y: dx * sinR + dy * cosR,
    };
  };

  // Build Cooum River SVG polygon points in unrotated radar-local space
  const riverPolygonPoints = (() => {
    const topParts: string[] = [];
    const botParts: string[] = [];
    for (let i = 0; i < COOUM_SAMPLES.length; i++) {
      const s = COOUM_SAMPLES[i];
      const rx = (cx + (s.x - hud.playerX) * scale).toFixed(1);
      const ryN = (cy + (s.northY - hud.playerY) * scale).toFixed(1);
      const ryS = (cy + (s.southY - hud.playerY) * scale).toFixed(1);
      topParts.push(`${rx},${ryN}`);
      botParts.push(`${rx},${ryS}`);
    }
    botParts.reverse();
    return `${topParts.join(' ')} ${botParts.join(' ')}`;
  })();

  // Edge-clamped mission or custom waypoint
  let wpPin: { x: number; y: number; distWu: number; clamped: boolean; angleDeg: number } | null = null;
  if (hud.waypointX !== null && hud.waypointY !== null) {
    const d = projectDelta(hud.waypointX, hud.waypointY);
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
  const playerArrowDeg = ((hud.playerAngle * 180) / Math.PI) + mapRotateDeg;

  return (
    <div className="flex flex-col items-center gap-1.5 shrink-0">
      <div className="relative w-36 h-36 md:w-44 md:h-44 rounded-full overflow-hidden border-2 border-[#00e5ff]/55 bg-[#06131f] shadow-[0_8px_28px_rgba(0,0,0,0.65)]">
        <svg viewBox="0 0 160 160" className="w-full h-full">
          <defs>
            <clipPath id="radar-inner-clip">
              <circle cx="80" cy="80" r="72" />
            </clipPath>
          </defs>

          {/* Clipped Rotating City Map Layer */}
          <g clipPath="url(#radar-inner-clip)">
            {/* Bay of Bengal deep water */}
            <rect width="160" height="160" fill="#071d2e" />

            <g transform={`translate(${cx}, ${cy}) rotate(${mapRotateDeg}) translate(${-cx}, ${-cy})`}>
              {/* Madras urban land mass */}
              <rect
                x={cx + (0 - hud.playerX) * scale}
                y={cy + (0 - hud.playerY) * scale}
                width={BAY_EAST_X * scale}
                height={SEA_START_Y * scale}
                fill="#112230"
              />
              {/* Marina Beach golden sand strip (East shore & South shore) */}
              <rect
                x={cx + (BAY_EAST_X - 310 - hud.playerX) * scale}
                y={cy + (0 - hud.playerY) * scale}
                width={310 * scale}
                height={SEA_START_Y * scale}
                fill="#3c3a2b"
              />
              <rect
                x={cx + (0 - hud.playerX) * scale}
                y={cy + (SEA_START_Y - 190 - hud.playerY) * scale}
                width={BAY_EAST_X * scale}
                height={190 * scale}
                fill="#353629"
              />

              {/* Cooum River meandering all the way east into Bay of Bengal */}
              <polygon
                points={riverPolygonPoints}
                fill="#09293f"
                stroke="#184b68"
                strokeWidth="0.9"
              />

              {/* Building footprints */}
              {BUILDINGS.map((b) => (
                <rect
                  key={b.id}
                  x={cx + (b.x - hud.playerX) * scale}
                  y={cy + (b.y - hud.playerY) * scale}
                  width={Math.max(1.5, b.w * scale)}
                  height={Math.max(1.5, b.h * scale)}
                  fill="#192e40"
                />
              ))}

              {/* Surface Roads */}
              {ROADS.map((r, i) => (
                <rect
                  key={i}
                  x={cx + (r.x - hud.playerX) * scale}
                  y={cy + (r.y - hud.playerY) * scale}
                  width={Math.max(2.2, r.w * scale)}
                  height={Math.max(2.2, r.h * scale)}
                  fill={r.roadClass === 'arterial' ? '#3d5e75' : '#2c4659'}
                />
              ))}

              {/* Engineered Bridges & Flyovers spanning cleanly over the Cooum River & arterials */}
              {ELEVATED_DECKS.map((deck) => (
                <rect
                  key={deck.id}
                  x={cx + (deck.x - hud.playerX) * scale}
                  y={cy + (deck.y - hud.playerY) * scale}
                  width={Math.max(3.2, deck.w * scale)}
                  height={Math.max(3.2, deck.h * scale)}
                  fill={deck.bridgeStyle === 'bowstring_arch' ? '#6d94ab' : '#58788d'}
                  stroke="#9bc2d6"
                  strokeOpacity="0.65"
                  strokeWidth="0.7"
                />
              ))}

              {/* Madras Suburban Railway Twin Closed Loops */}
              {ALL_RAIL_LOOP_IDS.map((lid) => {
                const lp = RAIL_LOOPS[lid];
                return (
                  <rect
                    key={lp.id}
                    x={cx + (lp.minX - hud.playerX) * scale}
                    y={cy + (lp.minZ - hud.playerY) * scale}
                    width={(lp.maxX - lp.minX) * scale}
                    height={(lp.maxZ - lp.minZ) * scale}
                    rx={lp.cornerRadius * scale}
                    ry={lp.cornerRadius * scale}
                    fill="none"
                    stroke={lp.colorHex}
                    strokeOpacity="0.72"
                    strokeWidth="1.7"
                    strokeDasharray="3 1.5"
                  />
                );
              })}

              {/* Railway Station Badges */}
              {RAIL_STATIONS.map((st) => {
                const sx = cx + (st.platformX - hud.playerX) * scale;
                const sy = cy + (st.platformZ - hud.playerY) * scale;
                const color = RAIL_LOOPS[st.loopId].colorHex;
                return (
                  <g key={st.id}>
                    <rect
                      x={sx - 3.2}
                      y={sy - 3.2}
                      width="6.4"
                      height="6.4"
                      rx="1"
                      fill="#07111a"
                      stroke={color}
                      strokeWidth="1"
                    />
                    <circle cx={sx} cy={sy} r="1.4" fill={color} />
                  </g>
                );
              })}

              {/* Live Moving 4-Car Suburban Trains */}
              {hud.trainsMini?.map((tr) =>
                tr.cars.map((car, ci) => {
                  const rx = cx + (car.x - hud.playerX) * scale;
                  const ry = cy + (car.y - hud.playerY) * scale;
                  const deg = (-car.yaw * 180) / Math.PI;
                  const carLen = Math.max(4.5, 220 * scale);
                  const carWid = Math.max(2.6, 52 * scale);
                  return (
                    <rect
                      key={`${tr.id}-${ci}`}
                      x={rx - carWid * 0.5}
                      y={ry - carLen * 0.5}
                      width={carWid}
                      height={carLen}
                      rx="1"
                      transform={`rotate(${deg} ${rx} ${ry})`}
                      fill={ci === 0 ? '#ffffff' : tr.colorHex}
                      stroke="#04101a"
                      strokeWidth="0.6"
                    />
                  );
                })
              )}
            </g>

            {/* GTA V-style Last-Known-Position Police Search Perimeter Ring */}
            {hud.wantedLevel > 0 && hud.policeSearchZone?.active && (() => {
              const sz = projectDelta(hud.policeSearchZone.x, hud.policeSearchZone.y);
              const rPx = hud.policeSearchZone.radius * scale;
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

            {/* Colourblind-safe Shaped Blips (Circles / Triangles / Diamonds) */}
            {hud.minimapBlips.map((b, idx) => {
              const p = projectDelta(b.x, b.y);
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
            <g transform={`translate(${cx}, ${cy}) rotate(${playerArrowDeg})`}>
              <polygon
                points="7.5,0 -5,-4.6 -2.8,0 -5,4.6"
                fill={hud.playerHidden ? '#34d399' : '#ffffff'}
                stroke={hud.playerHidden ? '#064e3b' : '#06131f'}
                strokeWidth="1.1"
              />
            </g>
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
          {/* Health Arc */}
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
          {/* Armour Arc */}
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

      {/* Unboxed clean district & waypoint distance readout */}
      <div className="bg-[#07111a]/90 border border-[#00e5ff]/25 px-3 py-0.5 flex items-center gap-2 text-[11px] font-mono-num">
        <span className="font-pixel text-[#00e5ff] tracking-wide">{hud.districtLabel}</span>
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
