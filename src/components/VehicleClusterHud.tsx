import React, { useEffect, useRef, useState } from 'react';
import { HudSnapshot } from '../game/types';

interface VehicleClusterHudProps {
  hud: HudSnapshot;
  reducedMotion?: boolean;
  reducedFlashing?: boolean;
}

const ARC_START_DEG = 160;
const ARC_SWEEP_DEG = 220;
const GAUGE_R = 66;
const GAUGE_CX = 84;
const GAUGE_CY = 82;
const ARC_CIRCUMFERENCE = (ARC_SWEEP_DEG / 360) * 2 * Math.PI * GAUGE_R;
const TICK_COUNT = 16;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const start = polarToCartesian(cx, cy, r, startDeg);
  const end = polarToCartesian(cx, cy, r, endDeg);
  const largeArcFlag = endDeg - startDeg <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const TRACK_PATH = describeArc(GAUGE_CX, GAUGE_CY, GAUGE_R, ARC_START_DEG, ARC_START_DEG + ARC_SWEEP_DEG);

/**
 * Animated 1987 retro-modern vehicle cockpit cluster HUD:
 *  - Sweeping 220° SVG radial tachometer arc & rotating needle
 *  - Active 5-speed transmission gear badge with crisp upshift pop
 *  - Directional steer chevrons, DRIFT / HBK / BRK cockpit indicator lamps
 *  - Hull integrity bar with low-hull amber/crimson warning
 * Zero backdrop-filter (WebGL-safe), GPU-composited transforms, respects reducedMotion.
 */
export const VehicleClusterHud: React.FC<VehicleClusterHudProps> = ({
  hud,
  reducedMotion = false,
  reducedFlashing = false,
}) => {
  const [entered, setEntered] = useState(false);
  const [gearPop, setGearPop] = useState(false);
  const prevGearRef = useRef<string>(hud.vehicleGear ?? 'N');

  const gear = hud.vehicleGear ?? (hud.vehicleSpeedKmh > 1 ? '1' : 'N');
  const rpmPct = Math.max(0.06, Math.min(1, hud.vehicleRpmPct ?? Math.min(0.95, 0.12 + hud.vehicleSpeedKmh / 160)));
  const isRedline = Boolean(hud.vehicleRedline ?? rpmPct >= 0.86);
  const steer = Math.max(-1, Math.min(1, hud.vehicleSteer ?? 0));
  const isDrifting = Boolean(hud.vehicleDrifting);
  const isHandbrake = Boolean(hud.vehicleHandbrake);
  const isBraking = Boolean(hud.vehicleBraking);
  const hpPct = Math.max(0, Math.min(100, hud.vehicleHpPct));

  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true));
    return () => cancelAnimationFrame(id);
  }, []);

  useEffect(() => {
    if (gear !== prevGearRef.current) {
      prevGearRef.current = gear;
      if (!reducedMotion) {
        setGearPop(true);
        const t = window.setTimeout(() => setGearPop(false), 160);
        return () => window.clearTimeout(t);
      }
    }
    return undefined;
  }, [gear, reducedMotion]);

  const dashOffset = ARC_CIRCUMFERENCE * (1 - rpmPct);
  const needleAngleDeg = ARC_START_DEG + rpmPct * ARC_SWEEP_DEG;
  const needleRad = (needleAngleDeg * Math.PI) / 180;
  const needleTipX = GAUGE_CX + (GAUGE_R - 7) * Math.cos(needleRad);
  const needleTipY = GAUGE_CY + (GAUGE_R - 7) * Math.sin(needleRad);
  const needleBaseX = GAUGE_CX + (GAUGE_R - 20) * Math.cos(needleRad);
  const needleBaseY = GAUGE_CY + (GAUGE_R - 20) * Math.sin(needleRad);

  const leftTurnActive = steer < -0.22;
  const rightTurnActive = steer > 0.22;
  const hullColor = hpPct < 30 ? '#fb3b5c' : hpPct < 58 ? '#fbbf24' : '#22d3ee';
  const shiftGlow = isRedline && !reducedFlashing;

  return (
    <div
      className={`rounded-2xl bg-[#060b12]/86 border px-3.5 pt-2.5 pb-2.5 w-64 select-none ${
        shiftGlow ? 'border-rose-400/55' : isDrifting ? 'border-amber-400/50' : 'border-cyan-400/20'
      } ${
        reducedMotion
          ? ''
          : 'transition-[transform,opacity,border-color] duration-200 ease-out'
      }`}
      style={{
        transform: entered || reducedMotion ? 'translate3d(0,0,0) scale(1)' : 'translate3d(18px,14px,0) scale(0.95)',
        opacity: entered || reducedMotion ? 1 : 0,
        boxShadow: shiftGlow
          ? '0 8px 24px rgba(0,0,0,0.55), inset 0 1px 0 rgba(251,113,133,0.22)'
          : '0 8px 24px rgba(0,0,0,0.55), inset 0 1px 0 rgba(34,211,238,0.14)',
      }}
    >
      {/* Top Row: Vehicle Name + Directional Steering Chevrons */}
      <div className="flex items-center justify-between gap-2 mb-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            aria-hidden="true"
            className={`text-[11px] font-bold transition-colors duration-100 ${
              leftTurnActive ? 'text-amber-300' : 'text-slate-600'
            }`}
          >
            ◀
          </span>
          <span className="font-display text-xs uppercase tracking-wider text-cyan-300 truncate">
            {hud.vehicleName}
          </span>
          <span
            aria-hidden="true"
            className={`text-[11px] font-bold transition-colors duration-100 ${
              rightTurnActive ? 'text-amber-300' : 'text-slate-600'
            }`}
          >
            ▶
          </span>
        </div>
        <span
          className="text-[10px] font-mono-num font-semibold uppercase tracking-wider"
          style={{ color: hullColor }}
        >
          {hpPct}%
        </span>
      </div>

      {/* Center SVG Radial Tachometer + Digital Speed + Active Gear */}
      <div className="relative flex items-center justify-center h-[126px] -mt-1">
        <svg
          width="168"
          height="132"
          viewBox="0 0 168 132"
          className="overflow-visible"
          aria-label={`Speed ${hud.vehicleSpeedKmh} kilometers per hour, gear ${gear}`}
        >
          <defs>
            <linearGradient id="marinaTachGrad" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#22d3ee" />
              <stop offset="68%" stopColor="#fbbf24" />
              <stop offset="100%" stopColor="#fb3b5c" />
            </linearGradient>
          </defs>

          {/* Subtle radial tick marks around tachometer perimeter */}
          {Array.from({ length: TICK_COUNT + 1 }).map((_, idx) => {
            const u = idx / TICK_COUNT;
            const deg = ARC_START_DEG + u * ARC_SWEEP_DEG;
            const isMajor = idx % 2 === 0;
            const isRedZone = u >= 0.81;
            const pOuter = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R + 6, deg);
            const pInner = polarToCartesian(GAUGE_CX, GAUGE_CY, GAUGE_R + (isMajor ? -2 : 1.5), deg);
            const lit = u <= rpmPct + 0.02;
            return (
              <line
                key={idx}
                x1={pInner.x}
                y1={pInner.y}
                x2={pOuter.x}
                y2={pOuter.y}
                stroke={
                  isRedZone
                    ? lit
                      ? '#fb3b5c'
                      : 'rgba(251, 59, 92, 0.35)'
                    : lit
                      ? '#67e8f9'
                      : 'rgba(148, 163, 184, 0.25)'
                }
                strokeWidth={isMajor ? 2 : 1.15}
                strokeLinecap="round"
              />
            );
          })}

          {/* Dim background arc */}
          <path
            d={TRACK_PATH}
            fill="none"
            stroke="rgba(255,255,255,0.1)"
            strokeWidth="7"
            strokeLinecap="round"
          />

          {/* Live animated RPM sweep arc */}
          <path
            d={TRACK_PATH}
            fill="none"
            stroke="url(#marinaTachGrad)"
            strokeWidth="7"
            strokeLinecap="round"
            strokeDasharray={ARC_CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
            style={{
              transition: reducedMotion ? 'none' : 'stroke-dashoffset 75ms linear',
            }}
          />

          {/* Crisp luminous perimeter pointer needle */}
          <line
            x1={needleBaseX}
            y1={needleBaseY}
            x2={needleTipX}
            y2={needleTipY}
            stroke={isRedline ? '#fb3b5c' : '#ffffff'}
            strokeWidth="2.4"
            strokeLinecap="round"
          />
        </svg>

        {/* Centered Digital Speedometer + Gear Readout */}
        <div className="absolute inset-0 flex flex-col items-center justify-center pt-4 pointer-events-none">
          <div className="flex items-baseline gap-1">
            <span className="font-display text-[38px] font-extrabold text-white leading-none tabular-nums tracking-tight">
              {hud.vehicleSpeedKmh}
            </span>
          </div>
          <span className="text-[9px] font-mono-num uppercase tracking-[0.2em] text-slate-400 mt-0.5">
            {hud.vehicleIsBoat ? 'KTS / KMH' : 'KM/H'}
          </span>

          {/* Active Transmission Gear Badge */}
          <div className="flex items-center gap-2 mt-1.5">
            <span className="text-[9px] font-mono-num text-slate-500 uppercase tracking-wider">
              {Math.round(rpmPct * 72) / 10}K RPM
            </span>
            <span
              className={`inline-flex items-center justify-center min-w-[24px] h-5 px-1.5 rounded text-[11px] font-mono-num font-bold border ${
                gear === 'R'
                  ? 'bg-rose-500/25 border-rose-400/70 text-rose-200'
                  : isRedline
                    ? 'bg-amber-500/25 border-rose-400/70 text-amber-200'
                    : 'bg-cyan-500/18 border-cyan-300/45 text-cyan-200'
              } ${reducedMotion ? '' : 'transition-transform duration-150'}`}
              style={{
                transform: gearPop ? 'scale(1.18)' : 'scale(1)',
              }}
            >
              {gear}
            </span>
          </div>
        </div>
      </div>

      {/* Cockpit Indicator Strip (DRIFT / HBK / BRK) */}
      <div className="flex items-center justify-between gap-1.5 mt-0.5 mb-2">
        <div className="flex items-center gap-1">
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-mono-num font-bold uppercase tracking-wider border transition-colors duration-100 ${
              isDrifting
                ? 'bg-amber-400/25 border-amber-300/70 text-amber-200'
                : 'bg-white/[0.04] border-white/10 text-slate-600'
            }`}
          >
            DRIFT
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-mono-num font-bold uppercase tracking-wider border transition-colors duration-100 ${
              isHandbrake
                ? 'bg-rose-500/25 border-rose-400/70 text-rose-200'
                : 'bg-white/[0.04] border-white/10 text-slate-600'
            }`}
          >
            HBK
          </span>
          <span
            className={`px-1.5 py-0.5 rounded text-[9px] font-mono-num font-bold uppercase tracking-wider border transition-colors duration-100 ${
              isBraking
                ? 'bg-rose-500/20 border-rose-400/50 text-rose-300'
                : 'bg-white/[0.04] border-white/10 text-slate-600'
            }`}
          >
            BRK
          </span>
        </div>
        <span className="text-[10px] font-mono-num text-slate-400 truncate">
          {hud.radioStation.freq}
        </span>
      </div>

      {/* Compact Hull Integrity Bar + Clock/Weather Footer */}
      <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
        <div
          className={reducedMotion ? 'h-full' : 'h-full transition-[width,background-color] duration-150'}
          style={{
            width: `${hpPct}%`,
            backgroundColor: hullColor,
          }}
        />
      </div>
      <div className="flex items-center justify-between text-[10px] font-mono-num text-slate-400 mt-1.5">
        <span className="truncate">{hud.radioStation.name}</span>
        <span className="shrink-0">
          {hud.clockLabel ?? ''} · {hud.weatherLabel ?? ''}
        </span>
      </div>
    </div>
  );
};
